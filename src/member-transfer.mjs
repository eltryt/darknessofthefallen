import { audit, transaction } from './database-core.mjs';
import { HttpError, ranks } from './domain.mjs';
import { eventRaw, signupFingerprint } from './raid-events.mjs';
import { saveDoc } from './raid-bot.mjs';

// Someone who lost their Discord account comes back with another one. Accounts are keyed
// by Discord id, so everything that belongs to the person moves to the new id: characters,
// wishes, attendance, loot, achievements, sign-ups. What they did as an author (audit,
// notes, decisions) stays under the old account, which is kept as a visitor.
const OWNED = [
	['characters', 'user_id'],
	['wishlists', 'user_id'],
	['wishlist_changes', 'owner_id'],
	['wishlist_requests', 'user_id'],
	['attendance', 'user_id'],
	['attendance_archive', 'user_id'],
	['council_members', 'user_id'],
	['user_achievements', 'user_id'],
	['push_subscriptions', 'user_id'],
	['gm_messages', 'user_id'],
	['application_tracking', 'discord_id'],
	['dotfsync_keys', 'user_id'],
	['dotfsync_characters', 'user_id'],
	['roulette_players', 'user_id'],
	['roulette_spins', 'user_id'],
	['roulette_chat', 'user_id'],
	['roulette_tables', 'winner_id'],
	['roulette_tables', 'loser_id'],
];
const PER_EVENT = [
	'raid_signup_cancellations',
	'raid_lineup_slots',
	'raid_callups',
	'raid_boss_assignments',
	'raid_reminders',
];

// The event with the sign-up under the new account. Someone already signed up with the
// new one keeps that answer and the old one goes.
function moveSignup(doc, from, to) {
	const already = (doc.signUps || []).some((s) => String(s.userId) === to);
	doc.signUps = (doc.signUps || [])
		.filter((s) => !(already && String(s.userId) === from))
		.map((s) => (String(s.userId) === from ? { ...s, userId: to } : s));
	if (String(doc.leaderId) === from) doc.leaderId = to;
	return doc;
}

// The new account may have imported the same Battle.net characters again. The old sheet is
// the one with the history, so it stays; whatever hangs from the copy moves to it and the
// copy is archived. It gives up its Battle.net id: a later import must find the kept one.
function mergeCopies(db, from, to, at) {
	const copies = db
		.prepare(
			`SELECT o.id AS kept,n.id AS copy,n.name FROM characters o
			JOIN characters n ON n.external_id=o.external_id AND n.user_id=? AND n.archived_at IS NULL
			WHERE o.user_id=? AND o.archived_at IS NULL AND o.external_id IS NOT NULL`,
		)
		.all(to, from);
	for (const { kept, copy } of copies) {
		for (const table of [
			'attendance',
			'raid_character_links',
			'wishlist_changes',
			'wishlist_requests',
		])
			db.prepare(`UPDATE ${table} SET character_id=? WHERE character_id=?`).run(kept, copy);
		for (const [table, key] of [
			['wishlists', '$.characterId'],
			['loot', '$.recipientCharacterId'],
		])
			db.prepare(
				`UPDATE ${table} SET data=json_set(data,'${key}',?) WHERE json_extract(data,'${key}')=?`,
			).run(kept, copy);
		for (const [table, column] of [
			['roster_plans', 'data'],
			['planner_callups', 'entries'],
		])
			db.prepare(
				`UPDATE ${table} SET ${column}=replace(${column},?,?) WHERE instr(${column},?)>0`,
			).run(JSON.stringify(copy), JSON.stringify(kept), JSON.stringify(copy));
		db.prepare(
			'UPDATE characters SET archived_at=?,is_main=0,external_id=NULL,updated_at=? WHERE id=?',
		).run(at, at, copy);
	}
	return copies.map((c) => ({ name: c.name, kept: c.kept, copy: c.copy }));
}

export function transferMember(db, actor, from, to) {
	const find = (id) => db.prepare('SELECT id,display_name,rank FROM users WHERE id=?').get(id);
	if (!/^\d{17,20}$/.test(to))
		throw new HttpError(400, 'El ID de Discord nuevo son 17 a 20 cifras.');
	if (from === to) throw new HttpError(400, 'Las dos cuentas son la misma.');
	const old = find(from),
		next = find(to);
	if (!old) throw new HttpError(404, 'Miembro no encontrado.');
	if (!next)
		throw new HttpError(
			404,
			'Esa cuenta aún no ha entrado en la web. Pídele que entre una vez con el Discord nuevo.',
		);
	if ([old, next].some((u) => ranks.indexOf(u.rank) >= ranks.indexOf(actor.rank)))
		throw new HttpError(403, 'Solo puedes traspasar cuentas de rangos inferiores al tuyo.');
	const quoted = JSON.stringify(from);
	return transaction(db, () => {
		if (
			db
				.prepare(
					"SELECT 1 FROM raid_jobs WHERE status IN ('pending','running','uncertain') AND instr(payload,?)>0",
				)
				.get(quoted)
		)
			throw new HttpError(
				409,
				'Hay un cambio suyo en una convocatoria a medias. Prueba en un minuto.',
			);
		const at = new Date().toISOString(),
			moved = {},
			pending = [],
			skip = [];
		const merged = mergeCopies(db, from, to, at);
		// Only one main per account: the one the new account already has wins.
		if (db.prepare('SELECT 1 FROM characters WHERE user_id=? AND is_main=1').get(to))
			db.prepare('UPDATE characters SET is_main=0 WHERE user_id=?').run(from);
		// OR IGNORE: where the new account already has its own row (same raid, same
		// achievement) that one stays and the old one is left where it was.
		for (const [table, column] of OWNED) {
			const n = db
				.prepare(`UPDATE OR IGNORE ${table} SET ${column}=? WHERE ${column}=?`)
				.run(to, from).changes;
			if (n) moved[table] = (moved[table] || 0) + Number(n);
		}
		for (const row of db
			.prepare('SELECT * FROM raid_events WHERE organizer_id=? OR instr(raw,?)>0')
			.all(from, quoted)) {
			const open = row.state === 'Abierta' && Date.parse(row.starts_at) > Date.now();
			// Raid-Helper owns its sign-ups: the next sync would bring the old one back.
			if (open && row.provider !== 'bot') {
				skip.push(row.id);
				pending.push(row.title);
				continue;
			}
			let raw = moveSignup(eventRaw(row), from, to);
			const bot = db.prepare('SELECT data FROM raid_bot_events WHERE event_id=?').get(row.id);
			if (bot) {
				const doc = moveSignup(JSON.parse(bot.data), from, to);
				// Saving an open one also refreshes its Discord message.
				if (open) raw = saveDoc(db, row.id, doc);
				else
					db.prepare('UPDATE raid_bot_events SET data=? WHERE event_id=?').run(
						JSON.stringify(doc),
						row.id,
					);
			}
			db.prepare('UPDATE raid_events SET raw=?,organizer_id=?,updated_at=? WHERE id=?').run(
				JSON.stringify(raw),
				row.organizer_id === from ? to : row.organizer_id,
				open ? at : row.updated_at,
				row.id,
			);
			for (const s of raw.signUps.filter((s) => String(s.userId) === to))
				db.prepare(
					'UPDATE raid_character_links SET user_id=?,fingerprint=? WHERE event_id=? AND signup_id=? AND user_id=?',
				).run(to, signupFingerprint(s), row.id, String(s.id), from);
			moved.raid_events = (moved.raid_events || 0) + 1;
		}
		const except = skip.length ? ` AND event_id NOT IN (${skip.map(() => '?').join(',')})` : '';
		for (const table of PER_EVENT) {
			const n = db
				.prepare(`UPDATE OR IGNORE ${table} SET user_id=? WHERE user_id=?${except}`)
				.run(to, from, ...skip).changes;
			if (n) moved[table] = Number(n);
		}
		const loot = db
			.prepare(
				"UPDATE loot SET data=json_set(data,'$.recipientUserId',?) WHERE json_extract(data,'$.recipientUserId')=?",
			)
			.run(to, from).changes;
		if (loot) moved.loot = Number(loot);
		// Saved plans keep ids inside their JSON.
		const replacement = JSON.stringify(to);
		db.prepare('UPDATE roster_plans SET data=replace(data,?,?) WHERE instr(data,?)>0').run(
			quoted,
			replacement,
			quoted,
		);
		db.prepare(
			"UPDATE planner_callups SET entries=replace(entries,?,?) WHERE status='pending' AND instr(entries,?)>0",
		).run(quoted, replacement, quoted);
		db.prepare('DELETE FROM sessions WHERE user_id=?').run(from);
		db.prepare("UPDATE users SET rank='visitor',updated_at=? WHERE id=?").run(at, from);
		audit(db, actor.id, 'member.transferred', to, {
			from,
			fromName: old.display_name,
			toName: find(to).display_name,
			rank: old.rank,
			moved,
			merged,
			pending,
		});
		return {
			from: old.display_name,
			to: find(to).display_name,
			characters: moved.characters || 0,
			wishes: moved.wishlists || 0,
			attendance: moved.attendance || 0,
			moved,
			merged: merged.map((c) => c.name),
			pending,
		};
	});
}
