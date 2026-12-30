import { randomUUID } from 'node:crypto';
import { audit, transaction } from './database-core.mjs';
import { createWishRequest, recordWishChange, wishlistWindow } from './loot-rules.mjs';
import { itemKey } from '../public/wowhead.js';
import { fitsBothHands, handOf, hasBothHands, mainWish, wishLabel } from '../public/wish-states.js';

// Wishlist marks made in the game with the DotFSync addon («Mi wishlist»). They follow the
// web's rules: only your own characters, and after the deadline adding or changing becomes a
// request for the loot officers (a note alone is always saved, as on the web). A BiS is
// always priority 1 (guild rule of 21/12/2026).
const MAX_MARKS = 500;
const states = { B: 'BiS', M: 'Mejora mayor', m: 'Mejora menor' };
const oneLine = (value, max) =>
	typeof value === 'string'
		? value
				.replace(/[\u0000-\u001f\u007f]+/g, ' ')
				.trim()
				.slice(0, max)
		: '';

export function cleanMarks(list) {
	if (!Array.isArray(list)) return [];
	return list
		.slice(0, MAX_MARKS)
		.map((raw) => {
			if (!raw || typeof raw !== 'object') return null;
			const character = oneLine(raw.personaje, 48),
				itemId = Number(raw.id),
				at = Number(raw.t);
			if (!character || !Number.isInteger(itemId) || itemId <= 0) return null;
			if (!Number.isInteger(at) || at < 1500000000 || at > 4102444800) return null;
			const remove = raw.e === 'X';
			if (!remove && !Object.hasOwn(states, raw.e)) return null;
			const priority = Number(raw.p);
			return {
				key: oneLine(raw.clave, 100),
				character,
				itemId,
				at,
				remove,
				status: remove ? null : states[raw.e],
				priority:
					raw.e === 'B'
						? 1
						: Number.isInteger(priority) && priority >= 1 && priority <= 5
							? priority
							: 3,
				boss: oneLine(raw.jefe, 80),
				// Which hand, for a weapon marked hand by hand (null: the game did not say).
				hand: raw.mano === 'S' ? 'off_hand' : raw.mano === 'P' ? 'main_hand' : null,
				// null: this mark says nothing about the note (older addons never do).
				note: typeof raw.nota === 'string' ? oneLine(raw.nota, 200) : null,
			};
		})
		.filter(Boolean);
}

export function findCharacter(db, mark, userId) {
	const wanted = mark.character.toLowerCase();
	const rows = db
		.prepare('SELECT * FROM characters WHERE archived_at IS NULL')
		.all()
		.filter((c) => !userId || c.user_id === userId);
	const full = rows.filter(
		(c) => [c.name, c.surname].filter(Boolean).join(' ').toLowerCase() === wanted,
	);
	// A character registered without its surname still matches, unless another shares the name.
	const short = rows.filter((c) => !c.surname && c.name.toLowerCase() === wanted.split(' ')[0]);
	const found = full.length ? full : short;
	return found.length === 1 ? found[0] : null;
}

function findItem(catalog, mark) {
	let found = null;
	for (const raid of catalog.raids || [])
		for (const boss of raid.bosses || [])
			for (const item of boss.items || [])
				if (item.id === mark.itemId && (!found || boss.id === mark.boss))
					found = { raid, boss, item };
	return found;
}

function applyMark(db, mark, catalog, userId, relayedBy) {
	const c = findCharacter(db, mark, userId);
	if (!c) return ['error', 'Ese personaje no está dado de alta en la web.'];
	const place = findItem(catalog, mark);
	if (!place) return ['error', 'Ese objeto no está en las tablas de botín de la web.'];
	const { raid, boss, item } = place;
	const rows = db
		.prepare("SELECT * FROM wishlists WHERE user_id=? AND json_extract(data,'$.characterId')=?")
		.all(c.user_id, c.id)
		.map((r) => ({ ...r, data: JSON.parse(r.data) }))
		.filter((r) => itemKey(r.data.item) === itemKey(item.name));
	// A weapon wanted for both hands has two rows. Addons before 1.6.0 do not say the hand:
	// their mark changes the row they show (addon-export.js).
	const hand = fitsBothHands(item, c.class) || hasBothHands(rows) ? mark.hand : null;
	const off = hand && Number(hand === 'off_hand');
	const row = mainWish(hand ? rows.filter((r) => handOf(r.data) === hand) : rows);
	const before = row?.data ?? null;
	if (mark.remove && !before) return ['ok', ''];
	const same =
		!mark.remove &&
		before &&
		wishLabel(before.status) === mark.status &&
		Number(before.priority) === mark.priority;
	const newNote = !mark.remove && mark.note !== null && mark.note !== (before?.notes || '');
	if (same && !newNote) return ['ok', ''];
	// Something newer was saved on the web (or by an officer) after this mark was made.
	const last = db
		.prepare(
			`SELECT MAX(created_at) AS at FROM wishlist_changes
			 WHERE character_id=? AND item=? AND (? IS NULL OR (slot='off_hand')=?)`,
		)
		.get(c.id, before?.item || item.name, off, off);
	if (last?.at && Date.parse(last.at) > (mark.at + 60) * 1000)
		return ['error', 'En la web hay un cambio más reciente de este objeto: se queda el de la web.'];

	const save = (after, action) =>
		transaction(db, () => {
			const id = row?.id || randomUUID();
			if (!after) db.prepare('DELETE FROM wishlists WHERE id=?').run(id);
			else if (row)
				db.prepare('UPDATE wishlists SET data=? WHERE id=?').run(JSON.stringify(after), id);
			else
				db.prepare('INSERT INTO wishlists(id,user_id,data) VALUES(?,?,?)').run(
					id,
					c.user_id,
					JSON.stringify(after),
				);
			audit(db, c.user_id, action, id, { before, after, source: 'dotfsync', relayedBy });
			recordWishChange(db, {
				actorId: c.user_id,
				entryId: id,
				ownerId: c.user_id,
				before,
				after,
			});
		});

	if (mark.remove) {
		save(null, 'wishlist.deleted');
		return ['ok', ''];
	}
	const wanted = { status: mark.status, priority: mark.priority };
	const entry = {
		characterId: c.id,
		item: item.name,
		raid: raid.name,
		boss: boss.name,
		slot: hand || item.slot || '',
		notes: mark.note ?? '',
		...wanted,
	};
	const noted = newNote ? { notes: mark.note } : {};
	if (wishlistWindow(db).state === 'closed') {
		if (before && newNote) save({ ...before, ...noted }, 'wishlist.updated');
		if (same) return ['ok', ''];
		// The same mark sent again (its answer got lost) must not ask twice, not even when an
		// officer already turned it down.
		const asked = db
			.prepare(
				`SELECT 1 FROM wishlist_requests WHERE character_id=? AND created_at>=?
				 AND (wishlist_id=? OR (json_extract(payload,'$.item')=?
				  AND (? IS NULL OR (json_extract(payload,'$.slot') IS 'off_hand')=?)))`,
			)
			.get(c.id, new Date(mark.at * 1000).toISOString(), row?.id ?? '', item.name, off, off);
		if (!asked)
			createWishRequest(
				db,
				{ id: c.user_id },
				{
					reason: 'Pedido desde el juego.',
					...(before
						? { kind: 'change', wishlistId: row.id, ...wanted }
						: { kind: 'add', ...entry }),
				},
			);
		return ['peticion', 'El plazo está cerrado: queda como petición para un oficial de botín.'];
	}
	if (before) save({ ...before, ...wanted, ...noted }, 'wishlist.updated');
	else save({ characterName: c.name, ...entry, obtained: false }, 'wishlist.created');
	return ['ok', ''];
}

// Applies each mark on its own, so one that fails never stops the rest. userId limits them to
// that member's characters; null is the guild's shared key, or marks another member's addon passed
// to a loot officer's (relayedBy, kept in the audit log).
export function applyMarks(db, marks, catalog, userId, relayedBy) {
	return marks.map((mark) => {
		let result;
		try {
			result = applyMark(db, mark, catalog, userId, relayedBy);
		} catch (error) {
			if (!error.status) throw error;
			result = ['error', error.message];
		}
		return { clave: mark.key, id: mark.itemId, t: mark.at, r: result[0], texto: result[1] };
	});
}
