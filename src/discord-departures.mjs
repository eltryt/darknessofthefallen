import { randomUUID } from 'node:crypto';
import { audit, transaction } from './database-core.mjs';
import { memberCheckReady } from './auth.mjs';
import { eventRaw } from './raid-events.mjs';

// Once a day the bot reads who is still on the guild's Discord server. Accounts that
// left get their characters archived (restorable from the roster editor), drop to
// visitor, lose their sessions and leave every open call-up, «Lista de Raiders» included.
const DISCORD_API = 'https://discord.com/api/v10';
export const DEPARTURES_EVERY_MS = 24 * 3600 * 1000;
const CHECKED = 'discord.departures.checked';
// A Discord hiccup must never empty the roster: below this many members, or when more
// than this share of the active accounts would go at once, nothing is touched.
const MIN_MEMBERS = 10;
const MAX_SHARE = 0.25;

export const departuresReady = memberCheckReady;

export function nextDeparturesAt(db) {
	const last = db
		.prepare('SELECT MAX(created_at) AS at FROM audit WHERE action IN (?,?)')
		.get(CHECKED, 'discord.departures.skipped').at;
	return last ? Date.parse(last) + DEPARTURES_EVERY_MS : Date.now();
}

async function guildMemberIds(env, transport) {
	const ids = new Set();
	let after = '0';
	for (let page = 0; page < 20; page++) {
		const response = await transport(
			`${DISCORD_API}/guilds/${env.DISCORD_GUILD_ID}/members?limit=1000&after=${after}`,
			{
				headers: {
					Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
					'User-Agent': 'DarknessOfTheFallen (https://darknessofthefallen.com, 1)',
				},
				redirect: 'manual',
			},
		);
		if (!response.ok) throw new Error(`Discord member list HTTP ${response.status}`);
		const members = await response.json();
		if (!Array.isArray(members)) throw new Error('Discord member list malformed');
		for (const m of members) if (m.user?.id) ids.add(String(m.user.id));
		if (members.length < 1000) return ids;
		after = members.at(-1).user.id;
	}
	throw new Error('Discord member list too long');
}

// Sign-ups of the account in call-ups that are still open; removed through the same
// queue the website uses, so the Discord message is updated too.
function leaveOpenEvents(db, userId) {
	const events = db
		.prepare(
			"SELECT * FROM raid_events WHERE state='Abierta' AND external_id IS NOT NULL AND starts_at>?",
		)
		.all(new Date().toISOString());
	const left = [];
	for (const row of events) {
		const mine = (eventRaw(row).signUps || []).filter((s) => String(s.userId) === userId);
		if (mine.length !== 1) continue;
		// One job per event at a time: a busy event is retried on the next daily run.
		if (
			db
				.prepare(
					"SELECT 1 FROM raid_jobs WHERE event_id=? AND status IN ('pending','running','uncertain')",
				)
				.get(row.id)
		)
			continue;
		const id = randomUUID();
		db.prepare(
			"INSERT INTO raid_jobs(id,event_id,actor_id,kind,payload,created_at) VALUES(?,?,'system','remove_signup',?,?)",
		).run(
			id,
			row.id,
			JSON.stringify({ signupId: String(mine[0].id), userId }),
			new Date().toISOString(),
		);
		audit(db, 'system', 'raid.sync.queued', row.id, { kind: 'remove_signup', jobId: id });
		left.push(row.title);
	}
	return left;
}

export async function syncDiscordDepartures(db, env, transport = fetch, { force = false } = {}) {
	if (!departuresReady(env)) return null;
	if (!force && nextDeparturesAt(db) > Date.now()) return null;
	let members;
	try {
		members = await guildMemberIds(env, transport);
	} catch (e) {
		audit(db, 'system', 'discord.departures.skipped', 'discord', {
			reason: String(e?.message || e),
		});
		return null;
	}
	// Discord accounts with a place on the website (manual roster entries have no Discord).
	const accounts = db
		.prepare(
			`SELECT u.id,u.display_name,u.rank,
				(SELECT count(*) FROM characters c WHERE c.user_id=u.id AND c.archived_at IS NULL) AS chars
			 FROM users u`,
		)
		.all()
		.filter((u) => /^\d{17,20}$/.test(u.id) && (u.rank !== 'visitor' || u.chars > 0));
	const gone = accounts.filter((u) => !members.has(u.id));
	if (
		members.size < MIN_MEMBERS ||
		(gone.length && gone.length === accounts.length) ||
		gone.length > Math.max(3, accounts.length * MAX_SHARE)
	) {
		audit(db, 'system', 'discord.departures.skipped', 'discord', {
			reason: 'too_many',
			members: members.size,
			accounts: accounts.length,
			gone: gone.length,
		});
		return null;
	}
	const at = new Date().toISOString(),
		removed = [];
	for (const u of gone)
		transaction(db, () => {
			const archived = db
				.prepare(
					'UPDATE characters SET archived_at=?,is_main=0 WHERE user_id=? AND archived_at IS NULL',
				)
				.run(at, u.id).changes;
			db.prepare("UPDATE users SET rank='visitor',updated_at=? WHERE id=?").run(at, u.id);
			const sessions = db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id).changes;
			const events = leaveOpenEvents(db, u.id);
			audit(db, 'system', 'member.left_discord', u.id, {
				name: u.display_name,
				rank: u.rank,
				archived,
				sessions,
				events,
			});
			removed.push({ id: u.id, name: u.display_name, archived, events });
		});
	audit(db, 'system', CHECKED, 'discord', { members: members.size, removed: removed.length });
	return removed;
}
