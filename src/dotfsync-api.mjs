import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpError } from './domain.mjs';
import { transaction } from './database-core.mjs';

// DotFSync: the desktop program uploads what the in-game addon saved (gear, bags, bank, gold
// and professions of each character). The upload is signed with the DOTFSYNC_KEY secret, so it
// runs before cookie sessions and the browser-origin check, like the backup and raids feeds.
// Reading is for the signed-in member who owns a character of the same name: gold, bags and
// bank are private, so nobody else sees them, officers included.
export const PATH = '/api/dotfsync';
export const MAX_BODY = 2 * 1024 * 1024;
const MAX_CHARACTERS = 50;
const MAX_ITEMS = 800;
const MAX_PROFESSIONS = 20;

const digest = (value) => createHash('sha256').update(String(value)).digest();
export const dotfsyncReady = (env) =>
	typeof env.DOTFSYNC_KEY === 'string' && env.DOTFSYNC_KEY.length >= 32;
function authorized(req, env) {
	const header = req.headers.authorization || '';
	const key = header.startsWith('Bearer ') ? header.slice(7) : req.headers['x-api-key'] || '';
	return (
		dotfsyncReady(env) && Boolean(key) && timingSafeEqual(digest(key), digest(env.DOTFSYNC_KEY))
	);
}

// --- Cleaning: only known fields, bounded sizes; anything else in the file is dropped. ---
const text = (value, max) =>
	typeof value === 'string'
		? value
				.replace(/[\u0000-\u001f\u007f]/g, '')
				.trim()
				.slice(0, max)
		: '';
const int = (value, min, max) => {
	const n = Number(value);
	return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
// An item link keeps its colour and hyperlink codes: the page never renders it as HTML,
// it only reads the item id and the bonus ids from it.
const link = (value) => {
	const v = text(value, 600);
	return v.startsWith('|c') && v.includes('|Hitem:') && !/[<>"]/.test(v) ? v : '';
};
function item(raw) {
	if (!raw || typeof raw !== 'object') return null;
	const id = int(raw.id, 1, 99999999);
	if (!id) return null;
	const out = {
		id,
		name: text(raw.nombre, 120) || `Objeto ${id}`,
		count: int(raw.cantidad, 1, 1000000) ?? 1,
		quality: int(raw.calidad, 0, 8),
		ilvl: int(raw.ilvl, 0, 2000),
		// Texture file id: the page asks Blizzard's image host for it.
		icon: int(raw.icono, 1, 99999999),
		link: link(raw.enlace),
	};
	const slot = int(raw.hueco, 0, 30);
	if (slot !== null) {
		out.slot = slot;
		out.slotName = text(raw.huecoNombre, 30);
	}
	return out;
}
const items = (list) =>
	Array.isArray(list) ? list.slice(0, MAX_ITEMS).map(item).filter(Boolean) : [];
const when = (value) => int(value, 1500000000, 4102444800); // 2017 to 2100, in seconds
function character(raw) {
	if (!raw || typeof raw !== 'object') return null;
	const name = text(raw.nombre, 48),
		realm = text(raw.reino, 48),
		capturedAt = when(raw.capturado);
	if (!name || !realm || !capturedAt) return null;
	return {
		key: `${realm}-${name}`,
		name,
		realm,
		class: text(raw.clase, 20).toUpperCase(),
		className: text(raw.claseNombre, 30),
		race: text(raw.raza, 30),
		faction: text(raw.faccion, 20),
		level: int(raw.nivel, 1, 200) ?? 0,
		copper: int(raw.oro, 0, 1e13) ?? 0,
		capturedAt,
		professions: Array.isArray(raw.profesiones)
			? raw.profesiones
					.slice(0, MAX_PROFESSIONS)
					.filter((p) => p && typeof p === 'object' && text(p.nombre, 40))
					.map((p) => ({
						id: int(p.id, 1, 100000),
						name: text(p.nombre, 40),
						rank: int(p.nivel, 0, 1000) ?? 0,
						max: int(p.max, 0, 1000) ?? 0,
					}))
			: [],
		gear: items(raw.equipo),
		bags: items(raw.bolsas),
		bagsAt: when(raw.bolsasFecha),
		bank: raw.bancoFecha ? items(raw.banco) : null,
		bankAt: when(raw.bancoFecha),
	};
}
export function cleanUpload(payload) {
	const list = payload?.personajes;
	if (!list || typeof list !== 'object' || Array.isArray(list))
		throw new HttpError(400, 'Falta la lista de personajes.');
	const entries = Object.values(list);
	if (entries.length > MAX_CHARACTERS)
		throw new HttpError(413, `Como mucho ${MAX_CHARACTERS} personajes por envío.`);
	const chars = entries.map(character).filter(Boolean);
	if (!chars.length) throw new HttpError(400, 'Ningún personaje válido en el envío.');
	return chars;
}

export function saveUpload(db, chars, now = new Date()) {
	const found = db.prepare('SELECT captured_at FROM dotfsync_characters WHERE key=?');
	const upsert = db.prepare(
		'INSERT INTO dotfsync_characters(key,name,realm,class,level,captured_at,received_at,data) VALUES(?,?,?,?,?,?,?,?) ' +
			'ON CONFLICT(key) DO UPDATE SET name=excluded.name,realm=excluded.realm,class=excluded.class,level=excluded.level,' +
			'captured_at=excluded.captured_at,received_at=excluded.received_at,data=excluded.data',
	);
	const saved = [],
		older = [];
	transaction(db, () => {
		for (const c of chars) {
			const before = found.get(c.key);
			// A copy older than the one stored (an old file sent late) never overwrites it.
			if (before && before.captured_at > c.capturedAt) {
				older.push(c.key);
				continue;
			}
			upsert.run(
				c.key,
				c.name,
				c.realm,
				c.class,
				c.level,
				c.capturedAt,
				now.toISOString(),
				JSON.stringify(c),
			);
			saved.push(c.key);
		}
	});
	return { saved, older };
}

// The member's characters on the web, as «Nombre Apellido» like the game shows them.
const fullName = (c) => [c.name, c.surname].filter(Boolean).join(' ').toLowerCase();
export function charactersFor(db, userId) {
	const mine = new Set(
		db
			.prepare('SELECT name,surname FROM characters WHERE user_id=? AND archived_at IS NULL')
			.all(userId)
			.flatMap((c) => [fullName(c), c.name.toLowerCase()]),
	);
	if (!mine.size) return [];
	return db
		.prepare('SELECT name,received_at,data FROM dotfsync_characters ORDER BY level DESC, name')
		.all()
		.filter((row) => mine.has(row.name.toLowerCase()))
		.map((row) => ({ ...JSON.parse(row.data), receivedAt: row.received_at }));
}

// Upload, before sessions: the desktop program has no cookie and no Origin.
export async function dotfsyncUpload({ db, req, path, method, env, send, throttle, readBody }) {
	if (path !== PATH) return false;
	// The site reads it from its own origin; a preflight from anywhere else gets no permission.
	if (method === 'OPTIONS') {
		send(204, null, readHeaders(env));
		return true;
	}
	if (!['POST', 'PUT'].includes(method)) return false;
	if (!dotfsyncReady(env)) throw new HttpError(404, 'Endpoint no encontrado.');
	throttle(req, 'dotfsync-upload', 20);
	if (!authorized(req, env)) {
		send(401, { error: 'Clave no válida.' }, { 'Cache-Control': 'no-store' });
		return true;
	}
	if (!req.headers['content-type']?.startsWith('application/json'))
		throw new HttpError(415, 'Se requiere JSON.');
	if (Number(req.headers['content-length']) > MAX_BODY)
		throw new HttpError(413, 'El envío es demasiado grande.');
	const { saved, older } = saveUpload(db, cleanUpload(await readBody(MAX_BODY)));
	send(200, { ok: true, saved, older }, { 'Cache-Control': 'no-store' });
	return true;
}

// Reading, after sessions: only for the signed-in owner, only from the site itself.
const readHeaders = (env) => ({
	'Access-Control-Allow-Origin': env.APP_ORIGIN,
	'Access-Control-Allow-Credentials': 'true',
	'Access-Control-Allow-Methods': 'GET, OPTIONS',
	Vary: 'Origin',
	'Cache-Control': 'private, no-store',
});
export function dotfsyncRead({ db, user, path, method, env, send }) {
	if (path !== PATH || method !== 'GET') return false;
	if (!user) throw new HttpError(401, 'Entra con Discord para ver tus personajes.');
	send(200, { characters: charactersFor(db, user.id) }, readHeaders(env));
	return true;
}
