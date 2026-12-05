import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpError } from './domain.mjs';
import { eventRaw, signupStatus, signupFingerprint } from './raid-events.mjs';
import { signupLevels } from './raid-bot.mjs';

// Read-only feed of the raids for a friend's app: dates, state and who signed up.
// It answers only with the key installed as the RAIDS_API_KEY secret, and never shows
// Discord IDs or anything private.
const digest = (value) => createHash('sha256').update(String(value)).digest();
const PATH = '/api/v1/raids';
const PAST_DAYS = 30;

export const raidsFeedReady = (env) =>
	typeof env.RAIDS_API_KEY === 'string' && env.RAIDS_API_KEY.length >= 32;

function keyOf(req) {
	const header = req.headers.authorization || '';
	if (header.startsWith('Bearer ')) return header.slice(7);
	return req.headers['x-api-key'] || '';
}
export function raidsFeedAuthorized(req, env) {
	const key = keyOf(req);
	return (
		raidsFeedReady(env) && Boolean(key) && timingSafeEqual(digest(key), digest(env.RAIDS_API_KEY))
	);
}

const CORS = {
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Methods': 'GET, OPTIONS',
	'Access-Control-Allow-Headers': 'Authorization, X-API-Key',
	'Access-Control-Max-Age': '86400',
	'Cache-Control': 'no-store',
};

export function raidsFeed(db, time = Date.now()) {
	const since = new Date(time - PAST_DAYS * 86400000).toISOString();
	const link = db.prepare(
		'SELECT l.user_id,l.fingerprint,c.name,c.surname,c.class,c.archived_at FROM raid_character_links l JOIN characters c ON c.id=l.character_id WHERE event_id=? AND signup_id=?',
	);
	const raids = db
		.prepare(
			"SELECT * FROM raid_events WHERE state!='Eliminada' AND starts_at>=? ORDER BY starts_at",
		)
		.all(since)
		.map((row) => {
			const raw = eventRaw(row),
				classes = signupLevels(db, raw).classes || new Map(),
				template = new Map((raw.classes || []).map((c) => [c.name, c]));
			return {
				id: row.id,
				title: row.title,
				category: row.category || null,
				state: row.state,
				startsAt: row.starts_at,
				endsAt: row.ends_at,
				capacity: row.capacity,
				signups: (raw.signUps || []).map((s) => {
					const l = link.get(row.id, String(s.id)),
						linked =
							l &&
							!l.archived_at &&
							l.user_id === s.userId &&
							l.fingerprint === signupFingerprint(s),
						// «Suplente», «Ausente»… are answers, not classes: the character's class is used.
						playable = template.get(s.className)?.type !== 'default';
					return {
						character: linked ? [l.name, l.surname].filter(Boolean).join(' ') : s.name,
						class:
							(playable ? s.className : null) ||
							(linked ? l.class : null) ||
							classes.get(s.userId) ||
							null,
						spec: s.specName || null,
						role: s.roleName || null,
						response: signupStatus(s, raw),
					};
				}),
			};
		});
	return { generatedAt: new Date(time).toISOString(), timezone: 'UTC', raids };
}

export async function raidsFeedApi({ db, req, path, method, env, send, throttle }) {
	if (path !== PATH) return false;
	if (!raidsFeedReady(env)) throw new HttpError(404, 'Endpoint no encontrado.');
	if (method === 'OPTIONS') {
		send(204, null, CORS);
		return true;
	}
	if (method !== 'GET') {
		send(405, { error: 'Solo lectura: usa GET.' }, { ...CORS, Allow: 'GET, OPTIONS' });
		return true;
	}
	throttle(req, 'raids-feed', 60);
	if (!raidsFeedAuthorized(req, env)) {
		send(401, { error: 'Clave no válida.' }, CORS);
		return true;
	}
	send(200, raidsFeed(db), CORS);
	return true;
}
