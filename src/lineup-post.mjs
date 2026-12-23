// The sent lineup, posted by the guild's bot in the same channel (or forum post) as the raid's
// call-up. Sending the lineup again edits that message instead of adding another one.
import { botError, botReady, botRest, plain } from './raid-bot.mjs';

const now = () => new Date().toISOString();
const snowflake = (value) => /^\d{17,20}$/.test(String(value || ''));
const MAX_ATTEMPTS = 8;

// Where the call-up lives: the forum post for group runs, otherwise the event's channel.
function channelOf(db, event) {
	const bot = db.prepare('SELECT channel_id FROM raid_bot_events WHERE event_id=?').get(event.id);
	return [bot?.channel_id, event.channel_id].find(snowflake) || null;
}
const open = (event) =>
	!['Eliminada', 'Cancelada'].includes(event.state) &&
	Date.parse(event.ends_at || event.starts_at) > Date.now();

// Called when a lineup is sent (inside its transaction). True if the bot will post it.
export function queueLineupPost(db, event, env) {
	if (!botReady(env) || !open(event) || !channelOf(db, event)) return false;
	db.prepare(
		`INSERT INTO raid_lineup_posts(event_id,updated_at) VALUES(?,?)
		 ON CONFLICT(event_id) DO UPDATE SET version=version+1,status='pending',error='',attempts=0,next_at=0,updated_at=excluded.updated_at`,
	).run(event.id, now());
	return true;
}
export const lineupPost = (db, eventId) =>
	db.prepare('SELECT status,error FROM raid_lineup_posts WHERE event_id=?').get(eventId) || null;

export function lineupPostMessage(event, players) {
	const line = (label, slot) => {
		const names = players.filter((p) => p.slot === slot).map((p) => plain(p.name));
		return names.length ? `**${label}:** ${names.join(', ')}` : null;
	};
	const groups = Array.from({ length: 8 }, (_, i) => line(`Grupo ${i + 1}`, `group:${i + 1}`)),
		bench = line('Banquillo', 'bench');
	const content = [
		`⚔️ **Alineación · ${plain(event.title)}**`,
		`<t:${Math.floor(Date.parse(event.starts_at) / 1000)}:F>`,
		'',
		...groups.filter(Boolean),
		...(bench ? ['', bench] : []),
	].join('\n');
	return { content: content.slice(0, 2000), allowed_mentions: { parse: [] } };
}

export const nextLineupPostAt = (db) =>
	db.prepare("SELECT MIN(next_at) due FROM raid_lineup_posts WHERE status='pending'").get().due ??
	null;

const posting = new WeakSet();
export async function deliverLineupPosts(db, env, transport = fetch, limit = 5) {
	if (!botReady(env) || posting.has(db)) return 0;
	posting.add(db);
	let done = 0;
	try {
		const rows = db
			.prepare(
				"SELECT * FROM raid_lineup_posts WHERE status='pending' AND next_at<=? ORDER BY next_at LIMIT ?",
			)
			.all(Date.now(), limit);
		for (const row of rows) {
			const event = db.prepare('SELECT * FROM raid_events WHERE id=?').get(row.event_id);
			// Only this version's outcome is written: a newer send keeps the row pending.
			const finish = (status, error, attempts = 0, nextAt = 0) =>
				db
					.prepare(
						'UPDATE raid_lineup_posts SET status=?,error=?,attempts=?,next_at=?,updated_at=? WHERE event_id=? AND version=?',
					)
					.run(status, error, attempts, nextAt, now(), row.event_id, row.version);
			const channel = event && channelOf(db, event);
			if (!event || !open(event) || !channel) {
				finish('failed', 'La raid ya no está abierta: la alineación no se publica.');
				continue;
			}
			const message = lineupPostMessage(
				event,
				db
					.prepare(
						"SELECT name,slot FROM raid_callups WHERE event_id=? AND slot!='removed' ORDER BY name",
					)
					.all(row.event_id),
			);
			try {
				let edited = false;
				if (row.message_id)
					try {
						await botRest(
							env,
							transport,
							'PATCH',
							`/channels/${row.channel_id}/messages/${row.message_id}`,
							message,
						);
						edited = true;
					} catch (e) {
						// Deleted by hand in Discord: this send posts it again.
						if (e.status !== 404) throw e;
					}
				if (!edited) {
					// The nonce stops a retry after a lost answer from posting it twice.
					const sent = await botRest(env, transport, 'POST', `/channels/${channel}/messages`, {
						...message,
						nonce: 'l' + row.event_id.replace(/-/g, '').slice(0, 24),
						enforce_nonce: true,
					});
					db.prepare('UPDATE raid_lineup_posts SET channel_id=?,message_id=? WHERE event_id=?').run(
						channel,
						String(sent.id || ''),
						row.event_id,
					);
				}
				finish('sent', '');
				done++;
			} catch (e) {
				const attempts = row.attempts + 1,
					refused = e.status >= 400 && e.status < 500 && e.status !== 429;
				if (refused || attempts >= MAX_ATTEMPTS) finish('failed', botError(e), attempts);
				else
					finish(
						'pending',
						botError(e),
						attempts,
						Date.now() + (e.status === 429 ? e.retryAfter : 60) * 1000,
					);
				if (e.status === 429 || e.status === 401) break;
			}
		}
	} finally {
		posting.delete(db);
	}
	return done;
}
