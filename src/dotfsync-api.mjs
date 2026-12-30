import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpError, can } from './domain.mjs';
import { transaction } from './database-core.mjs';
import { attendance } from './operations.mjs';
import { importAwards } from './loot-rules.mjs';
import { cleanPasses, savePasses } from './loot-passes.mjs';
import { applyMarks, cleanMarks } from './wish-marks.mjs';
import { markWorn } from './worn-gear.mjs';
import { buildAddonExport } from '../public/addon-export.js';

// DotFSync: the desktop program uploads what the in-game addon saved (gear, bags, bank, gold
// and professions of each character) and, for ranks that read every wishlist, downloads the
// wishlist for the addon. It signs with a key: a member's personal key (Mi perfil ›
// Inventario, only its SHA-256 is stored) or the guild's shared DOTFSYNC_KEY secret. Those
// routes run before cookie sessions and the browser-origin check, like the backup feed.
// Reading the inventory is for the signed-in owner: gold, bags and bank are private, so
// nobody else sees them, officers included.
export const PATH = '/api/dotfsync';
export const WISHLIST_PATH = '/api/dotfsync/wishlist';
export const LOOT_PATH = '/api/dotfsync/loot';
export const KEY_PATH = '/api/dotfsync/key';
export const MAX_BODY = 2 * 1024 * 1024;
const MAX_CHARACTERS = 50;
const MAX_ITEMS = 800;
const MAX_PROFESSIONS = 20;
const MAX_AWARDS = 1500;

const digest = (value) => createHash('sha256').update(String(value)).digest();
const hashKey = (key) => digest(key).toString('hex');
const sharedKeyReady = (env) =>
	typeof env.DOTFSYNC_KEY === 'string' && env.DOTFSYNC_KEY.length >= 32;
// Who signs the request: { shared: true }, { user } for a personal key, or null.
function signer(db, req, env) {
	const header = req.headers.authorization || '';
	const key = header.startsWith('Bearer ') ? header.slice(7) : req.headers['x-api-key'] || '';
	if (!key || key.length < 32 || key.length > 200) return null;
	if (sharedKeyReady(env) && timingSafeEqual(digest(key), digest(env.DOTFSYNC_KEY)))
		return { shared: true };
	const row = db
		.prepare('SELECT u.* FROM dotfsync_keys k JOIN users u ON u.id=k.user_id WHERE k.key_hash=?')
		.get(hashKey(key));
	if (!row) return null;
	db.prepare('UPDATE dotfsync_keys SET last_used_at=? WHERE user_id=?').run(
		new Date().toISOString(),
		row.id,
	);
	return { user: row };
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
		// Off in the addon's settings: what they wear never marks a wish as obtained.
		...(raw.sinPuesto === true && { worn: false }),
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

// The RCLootCouncil history of a loot officer, with the field names of its own CSV export.
export function cleanAwards(payload) {
	const list = payload?.entregas;
	if (!Array.isArray(list)) throw new HttpError(400, 'Falta la lista de entregas.');
	if (list.length > MAX_AWARDS)
		throw new HttpError(413, `Como mucho ${MAX_AWARDS} entregas por envío.`);
	return list
		.filter((e) => e && typeof e === 'object' && /^1\d{9}-\d{1,6}$/.test(e.id))
		.map((e) => ({
			id: e.id,
			player: text(e.jugador, 60),
			item: text(e.objeto, 120),
			// The name comes in the language of whoever hands out; the id doesn't (program 1.7.0).
			itemId: int(e.idObjeto, 1, 10_000_000) ?? 0,
			response: text(e.respuesta, 80),
			instance: text(e.banda, 80),
			boss: text(e.jefe, 80),
			note: text(e.nota, 300),
			owner: text(e.reparte, 60),
			isAwardReason: String(e.motivo === true),
			// Announced by Gargul and noted by the addon (program 1.9.0); empty for RCLootCouncil.
			source: e.fuente === 'gargul' ? 'gargul' : '',
			votes: Number.isInteger(e.votos) ? String(e.votos) : '',
			// What everyone else asked for (program 1.6.0): empty unless who hands out sends it.
			answers: (Array.isArray(e.respuestas) ? e.respuestas : [])
				.slice(0, 40)
				.filter((a) => a && typeof a === 'object' && text(a.jugador, 60))
				.map((a) => ({
					name: text(a.jugador, 60),
					response: text(a.respuesta, 80),
					votes: int(a.votos, 0, 40) ?? 0,
					note: text(a.nota, 300),
				})),
		}));
}

export function saveUpload(db, chars, now = new Date(), userId = null) {
	const found = db.prepare('SELECT captured_at FROM dotfsync_characters WHERE key=?');
	const upsert = db.prepare(
		'INSERT INTO dotfsync_characters(key,name,realm,class,level,captured_at,received_at,data,user_id) VALUES(?,?,?,?,?,?,?,?,?) ' +
			'ON CONFLICT(key) DO UPDATE SET name=excluded.name,realm=excluded.realm,class=excluded.class,level=excluded.level,' +
			'captured_at=excluded.captured_at,received_at=excluded.received_at,data=excluded.data,user_id=excluded.user_id',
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
				userId,
			);
			saved.push(c.key);
		}
	});
	return { saved, older };
}

// What the addons of members without the desktop program passed to a loot officer's addon. Only
// characters registered on the web are kept, and what they chose not to share (bags, bank, gold)
// stays as it was. A bad entry never stops the officer's own upload.
function saveRelayed(db, relayed, now) {
	const list = relayed?.personajes;
	if (!list || typeof list !== 'object' || !Object.keys(list).length) return [];
	let chars;
	try {
		chars = cleanUpload(relayed);
	} catch (error) {
		if (!error.status) throw error;
		return [];
	}
	const known = new Set(
		db
			.prepare('SELECT name,surname FROM characters WHERE archived_at IS NULL')
			.all()
			.flatMap((c) => (c.surname ? [fullName(c)] : [c.name.toLowerCase()])),
	);
	const withGold = new Set(
		Object.values(list)
			.filter((raw) => raw?.oro !== undefined)
			.map((raw) => `${text(raw.reino, 48)}-${text(raw.nombre, 48)}`),
	);
	const saved = [];
	for (const c of chars) {
		const name = c.name.toLowerCase();
		if (!known.has(name) && !known.has(name.split(' ')[0])) continue;
		const row = db.prepare('SELECT data,user_id FROM dotfsync_characters WHERE key=?').get(c.key);
		if (row) {
			const before = JSON.parse(row.data);
			if (!c.bagsAt) Object.assign(c, { bags: before.bags, bagsAt: before.bagsAt });
			if (!c.bankAt) Object.assign(c, { bank: before.bank, bankAt: before.bankAt });
			if (!withGold.has(c.key)) c.copper = before.copper;
		}
		saved.push(...saveUpload(db, [c], now, row?.user_id ?? null).saved);
	}
	return saved;
}

// The member's characters on the web, as «Nombre Apellido» like the game shows them.
const fullName = (c) => [c.name, c.surname].filter(Boolean).join(' ').toLowerCase();
const ownNames = (db, userId) =>
	new Set(
		db
			.prepare('SELECT name,surname FROM characters WHERE user_id=? AND archived_at IS NULL')
			.all(userId)
			.flatMap((c) => [fullName(c), c.name.toLowerCase()]),
	);
// Characters sent with your personal key, plus those sent with the shared key under one of
// your characters' names.
export function charactersFor(db, userId) {
	const mine = ownNames(db, userId);
	return db
		.prepare(
			'SELECT name,received_at,data,user_id FROM dotfsync_characters ORDER BY level DESC, name',
		)
		.all()
		.filter((row) => (row.user_id ? row.user_id === userId : mine.has(row.name.toLowerCase())))
		.map((row) => ({ ...JSON.parse(row.data), receivedAt: row.received_at }));
}

// The wishlist text the addon reads (the same as «Copiar para el addon» on the board). Ranks
// that can't read everyone's get only their own wishes, for «Mi wishlist» in the game.
export async function wishlistExport(db, user, readCatalog, now = new Date()) {
	const own = !can(user, 'wishlists.read');
	const parse = (row) => ({ ...row, data: JSON.parse(row.data) });
	const list = db
		.prepare('SELECT * FROM wishlists ORDER BY rowid DESC')
		.all()
		.filter((row) => !own || row.user_id === user.id)
		.map(parse);
	const roster = db
		.prepare(
			'SELECT c.id,c.user_id,c.name,c.surname,c.class,c.spec FROM characters c WHERE c.archived_at IS NULL',
		)
		.all();
	const loot = db
		.prepare('SELECT * FROM loot ORDER BY created_at DESC LIMIT 3000')
		.all()
		.map(parse)
		.filter((row) => !own || row.data.recipientUserId === user.id);
	const catalog = await readCatalog().catch(() => ({ raids: [] }));
	const out = buildAddonExport({
		wishes: list,
		roster,
		catalog,
		attendance: attendance(db, user, new URL('http://localhost/')),
		loot,
		own,
		relay: can(user, 'loot.manage'),
		now,
	});
	return { text: out.text, wishes: out.wishes, raiders: out.raiders, missing: out.missing };
}

// Upload and wishlist download, before sessions: the desktop program has no cookie and no Origin.
const noStore = { 'Cache-Control': 'no-store' };
export async function dotfsyncTokenApi({
	db,
	req,
	path,
	method,
	env,
	send,
	throttle,
	readBody,
	readCatalog,
}) {
	if (path === PATH && method === 'OPTIONS') {
		// The site reads it from its own origin; a preflight from anywhere else gets no permission.
		send(204, null, readHeaders(env));
		return true;
	}
	const upload = path === PATH && ['POST', 'PUT'].includes(method);
	const wishlist = path === WISHLIST_PATH && method === 'GET';
	const awards = path === LOOT_PATH && method === 'POST';
	if (!upload && !wishlist && !awards) return false;
	throttle(req, awards ? 'dotfsync-loot' : upload ? 'dotfsync-upload' : 'dotfsync-wishlist', 20);
	const who = signer(db, req, env);
	if (!who) {
		send(401, { error: 'Clave no válida.' }, noStore);
		return true;
	}
	if (wishlist) {
		const reader = who.user || { id: 'system:dotfsync', rank: 'leader' };
		send(200, await wishlistExport(db, reader, readCatalog), noStore);
		return true;
	}
	if (!req.headers['content-type']?.startsWith('application/json'))
		throw new HttpError(415, 'Se requiere JSON.');
	if (Number(req.headers['content-length']) > MAX_BODY)
		throw new HttpError(413, 'El envío es demasiado grande.');
	const mayImport = !who.user || can(who.user, 'loot.import');
	if (awards && !mayImport) throw new HttpError(403, 'Tu rango no puede subir el botín.');
	const payload = await readBody(MAX_BODY);
	if (awards) {
		const result = importAwards(db, who.user?.id ?? 'shared-key', cleanAwards(payload), {
			automatic: true,
			catalog: await readCatalog().catch(() => ({ raids: [] })),
		});
		send(200, { ok: true, ...result }, noStore);
		return true;
	}
	let chars = cleanUpload(payload);
	const marks = cleanMarks(payload.marcas);
	// A personal key only uploads the member's own characters (by name, as on the web).
	let others = [];
	if (who.user) {
		const mine = ownNames(db, who.user.id);
		others = chars.filter((c) => !mine.has(c.name.toLowerCase())).map((c) => c.key);
		chars = chars.filter((c) => mine.has(c.name.toLowerCase()));
	}
	const { saved, older } = saveUpload(db, chars, new Date(), who.user?.id ?? null);
	const mayRelay = !who.user || can(who.user, 'loot.manage');
	const relayed = mayRelay ? saveRelayed(db, payload.recibidos, new Date()) : [];
	const relayedMarks = mayRelay ? cleanMarks(payload.recibidos?.marcas) : [];
	const marcas = [];
	if (marks.length || relayedMarks.length) {
		const catalog = await readCatalog();
		marcas.push(
			...applyMarks(db, marks, catalog, who.user?.id ?? null),
			...applyMarks(db, relayedMarks, catalog, null, who.user?.id ?? 'shared-key'),
		);
	}
	// After the marks: a wish just made for something already worn is obtained too.
	if (saved.length || relayed.length) {
		const catalog = await readCatalog().catch(() => ({ raids: [] }));
		markWorn(db, saved, catalog, who.user?.id ?? null);
		markWorn(db, relayed, catalog, null, who.user?.id ?? 'shared-key');
	}
	// Loot traded to somebody else (addon 1.15.0). Each side tells only its own trades.
	const mine = who.user && ownNames(db, who.user.id);
	const passes = [
		...cleanPasses(payload).filter((p) => !mine || mine.has(p.name.toLowerCase())),
		...(mayRelay ? cleanPasses(payload.recibidos) : []),
	];
	if (passes.length) savePasses(db, passes, await readCatalog().catch(() => ({ raids: [] })));
	// repartos: the program may send the RCLootCouncil history too (LOOT_PATH).
	send(200, { ok: true, saved, older, others, marcas, relayed, repartos: mayImport }, noStore);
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
	if (path === KEY_PATH) return personalKey({ db, user, method, send });
	if (path !== PATH || method !== 'GET') return false;
	if (!user) throw new HttpError(401, 'Entra con Discord para ver tus personajes.');
	const key = db
		.prepare('SELECT created_at,last_used_at FROM dotfsync_keys WHERE user_id=?')
		.get(user.id);
	send(
		200,
		{
			characters: charactersFor(db, user.id),
			key: key ? { createdAt: key.created_at, lastUsedAt: key.last_used_at } : null,
			wishlist: can(user, 'wishlists.read'),
		},
		readHeaders(env),
	);
	return true;
}

// Mi perfil › Inventario: make (or replace) the member's key, shown once; or revoke it.
function personalKey({ db, user, method, send }) {
	if (!user) throw new HttpError(401, 'Entra con Discord para continuar.');
	if (method === 'POST') {
		const key = 'dotf_' + randomBytes(30).toString('base64url');
		const now = new Date().toISOString();
		db.prepare(
			'INSERT INTO dotfsync_keys(user_id,key_hash,created_at,last_used_at) VALUES(?,?,?,NULL) ' +
				'ON CONFLICT(user_id) DO UPDATE SET key_hash=excluded.key_hash,created_at=excluded.created_at,last_used_at=NULL',
		).run(user.id, hashKey(key), now);
		send(200, { key, createdAt: now }, { 'Cache-Control': 'no-store' });
		return true;
	}
	if (method === 'DELETE') {
		db.prepare('DELETE FROM dotfsync_keys WHERE user_id=?').run(user.id);
		send(200, { ok: true });
		return true;
	}
	return false;
}
