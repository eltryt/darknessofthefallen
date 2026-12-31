import { randomUUID } from 'node:crypto';
import { audit, transaction } from './database-core.mjs';
import { HttpError, choice } from './domain.mjs';
import { countsAsLoot } from '../public/wish-states.js';
import { itemKey } from '../public/wowhead.js';
import { markWishObtained, unmarkWishObtained } from './loot-rules.mjs';

// Loot that changes hands after being handed out. Gargul and RCLootCouncil only say who won an
// item; when the winner trades it to somebody else, the DotFSync addon of either side notes the
// trade and the program uploads it inside that character («pases»). Here it is compared with the
// loot history: only a trade made by whoever has the item in the history shows, and nothing
// changes until a loot officer confirms it.
//
// For what was handed over before (or out of the addon's sight) the winner says it by hand in
// «Recibido»: those carry `botin`, the time of the award they talk about, and may not know to
// whom it went («?»).
const PATH = '/api/loot/pases';
const MAX_PER_CHARACTER = 60;
const HOUR = 3600;
// A soulbound item can be traded for a couple of hours; the margin covers clocks and long raids.
const AFTER_LOOT = 12 * HOUR;
const BEFORE_LOOT = 10 * 60;
// Both sides note the same trade, each with its own addon.
const SAME_TRADE = 120;
const KEEP = 30 * 24 * HOUR;

const norm = (value) =>
	String(value || '')
		.trim()
		.toLocaleLowerCase('es');
const clean = (value, max) =>
	typeof value === 'string'
		? value
				.replace(/[\u0000-\u001f\u007f]/g, '')
				.trim()
				.slice(0, max)
		: '';
const fullName = (c) => [c.name, c.surname].filter(Boolean).join(' ');
const seconds = (iso) => Math.floor(Date.parse(iso) / 1000);

// Trades told by each character of an upload: { name: who tells it, from, to, itemId, item, at,
// told, byHand }. at: when it was traded or, told by hand, when it was awarded.
const UNKNOWN = '?';
export function cleanPasses(payload) {
	const list = payload?.personajes;
	if (!list || typeof list !== 'object') return [];
	const out = [];
	for (const raw of Object.values(list)) {
		const name = clean(raw?.nombre, 48);
		if (!name || !Array.isArray(raw.pases)) continue;
		for (const p of raw.pases.slice(-MAX_PER_CHARACTER)) {
			const other = clean(p?.otro, 60).replace(/-[^-\s]+$/, '');
			const itemId = Number(p?.id),
				told = Number(p?.t),
				item = clean(p?.nombre, 120),
				byHand = p?.dio === true && Number.isInteger(p.botin) && p.botin >= 1500000000;
			if (!other || !Number.isInteger(itemId) || itemId < 0 || itemId > 99999999) continue;
			// Old awards have no item id: there the name says which one it is.
			if (!itemId && !(byHand && item)) continue;
			if (!Number.isInteger(told) || told < 1500000000) continue;
			out.push({
				name,
				from: p.dio === true ? name : other,
				to: p.dio === true ? other : name,
				itemId,
				item,
				at: byHand ? p.botin : told,
				told,
				byHand,
			});
		}
	}
	return out;
}

export function savePasses(db, passes, catalog = { raids: [] }, now = new Date()) {
	const today = Math.floor(now.getTime() / 1000);
	const names = new Map();
	for (const raid of catalog.raids || [])
		for (const boss of raid.bosses || [])
			for (const item of boss.items || []) names.set(Number(item.id), item.name);
	const characters = db
		.prepare('SELECT id,name,surname FROM characters WHERE archived_at IS NULL')
		.all();
	const find = (name) => characters.find((c) => norm(fullName(c)) === norm(name));
	const known = db.prepare(
		`SELECT 1 FROM loot_passes WHERE item_id=? AND (item_id>0 OR item=?) AND from_id=? AND to_id=?
		 AND ABS(traded_at-?)<=?`,
	);
	// Said again with another name: only the last one counts.
	const replaced = db.prepare(
		`DELETE FROM loot_passes WHERE status='pending' AND item_id=? AND item=? AND from_id=?
		 AND to_id<>? AND traded_at=?`,
	);
	let saved = 0;
	transaction(db, () => {
		for (const p of passes) {
			if (p.told > today + HOUR || p.told < today - KEEP || p.at > today + HOUR) continue;
			const from = find(p.from),
				to = find(p.to),
				item = names.get(p.itemId) || p.item;
			if (!from || (!to && !p.byHand) || from.id === to?.id || !item) continue;
			// Told by hand, the new owner may be unknown or not be on the web: it is kept empty.
			const toId = to?.id ?? '';
			if (known.get(p.itemId, item, from.id, toId, p.at, SAME_TRADE)) continue;
			if (p.byHand) replaced.run(p.itemId, item, from.id, toId, p.at);
			db.prepare(
				'INSERT INTO loot_passes(id,item_id,item,from_id,to_id,traded_at,told_by,created_at) VALUES(?,?,?,?,?,?,?,?)',
			).run(randomUUID(), p.itemId, item, from.id, toId, p.at, p.name, now.toISOString());
			saved++;
		}
	});
	return saved;
}

const sameItem = (pass, d) =>
	(pass.item_id > 0 && Number(d.itemId) === pass.item_id) || itemKey(d.item) === itemKey(pass.item);

// The award a trade refers to: the giver has that item in the history, from shortly before.
function awardOf(pass, loot) {
	const away = ({ data: d }) => Math.abs(seconds(d.date) - pass.traded_at);
	return loot
		.filter(
			({ data: d }) =>
				d.recipientCharacterId === pass.from_id &&
				countsAsLoot(d) &&
				sameItem(pass, d) &&
				seconds(d.date) <= pass.traded_at + BEFORE_LOOT &&
				seconds(d.date) >= pass.traded_at - AFTER_LOOT,
		)
		.sort((a, b) => away(a) - away(b))[0];
}

// The new owner already has it in the history from that same night: the item was awarded again
// in the game and both awards were uploaded, so only the giver's is left over.
const alreadyTheirs = (pass, award, loot) =>
	loot.some(
		({ id, data: d }) =>
			id !== award.id &&
			d.recipientCharacterId === pass.to_id &&
			countsAsLoot(d) &&
			sameItem(pass, d) &&
			Math.abs(seconds(d.date) - seconds(award.data.date)) <= AFTER_LOOT,
	);

const activeCharacter = (db, id) =>
	db
		.prepare('SELECT id,user_id,name,surname FROM characters WHERE id=? AND archived_at IS NULL')
		.get(id);

function pending(db) {
	const rows = db
		.prepare("SELECT * FROM loot_passes WHERE status='pending' ORDER BY traded_at DESC LIMIT 200")
		.all();
	if (!rows.length) return [];
	const loot = db
		.prepare('SELECT id,data FROM loot ORDER BY created_at DESC LIMIT 1000')
		.all()
		.map((row) => ({ id: row.id, data: JSON.parse(row.data) }));
	return rows
		.map((pass) => {
			const award = awardOf(pass, loot);
			return {
				pass,
				award,
				from: activeCharacter(db, pass.from_id),
				to: pass.to_id ? activeCharacter(db, pass.to_id) : null,
				already: !!(award && pass.to_id) && alreadyTheirs(pass, award, loot),
			};
		})
		.filter((p) => p.award && p.from && (p.to || !p.pass.to_id));
}

// The award stops counting for the giver and becomes the new owner's, wishlists included.
// Returns the id of the new award, or '' when nothing had to be created.
function handOver(db, actorId, { award, from, to, already }, decided = () => {}) {
	const at = new Date().toISOString();
	const old = award.data,
		recipientName = to ? fullName(to) : '';
	const voided = {
		...old,
		status: 'Anulado',
		voidReason: `Se lo pasó a ${recipientName || 'otra persona'}.`,
	};
	const voidOld = () => {
		decided();
		db.prepare('UPDATE loot SET data=? WHERE id=?').run(JSON.stringify(voided), award.id);
		audit(db, actorId, 'loot.voided', award.id, { before: old, after: voided });
	};
	if (!to || already) {
		transaction(db, () => {
			voidOld();
			unmarkWishObtained(db, actorId, from.id, old.item);
			if (to) markWishObtained(db, actorId, to.id, old.item);
		});
		return '';
	}
	// The same award, now theirs. Its import id stays on the voided one, so the next upload of
	// the same history doesn't bring it back.
	const record = {
		item: old.item,
		...(old.itemId ? { itemId: old.itemId } : {}),
		raidId: old.raidId || '',
		raidTitle: old.raidTitle,
		boss: old.boss || '',
		recipientCharacterId: to.id,
		recipientUserId: to.user_id,
		recipientName,
		date: old.date,
		reason: `Se lo pasó ${fullName(from)}, a quien se le había asignado.`,
		notes: '',
		method: old.method,
		requestType: '',
		candidates: [{ id: to.id, name: recipientName }],
		council: [],
		status: 'Asignado',
	};
	const lootId = randomUUID();
	transaction(db, () => {
		voidOld();
		db.prepare('INSERT INTO loot(id,data,created_at) VALUES(?,?,?)').run(
			lootId,
			JSON.stringify(record),
			at,
		);
		audit(db, actorId, 'loot.assigned', lootId, { before: null, after: record });
		unmarkWishObtained(db, actorId, from.id, old.item);
		markWishObtained(db, actorId, to.id, old.item);
	});
	return lootId;
}

export async function passesApi({ db, user, path, method, body, send, requirePermission }) {
	// An officer says it from the history, without waiting for anybody's addon.
	const direct = path.match(/^\/api\/loot\/([^/]+)\/pasar$/);
	if (direct && method === 'POST') {
		requirePermission('loot.manage');
		const row = db.prepare('SELECT id,data FROM loot WHERE id=?').get(direct[1]);
		if (!row) throw new HttpError(404, 'Esa entrega ya no está en el historial.');
		const award = { id: row.id, data: JSON.parse(row.data) },
			from = activeCharacter(db, award.data.recipientCharacterId),
			to = activeCharacter(db, String((await body()).characterId || ''));
		if (award.data.status === 'Anulado')
			throw new HttpError(409, 'Esa entrega está anulada: no se puede pasar.');
		if (!from || !to) throw new HttpError(400, 'Ese personaje no está en la web.');
		if (from.id === to.id) throw new HttpError(400, 'Ya consta como suyo.');
		const loot = db
			.prepare("SELECT id,data FROM loot WHERE json_extract(data,'$.recipientCharacterId')=?")
			.all(to.id)
			.map((r) => ({ id: r.id, data: JSON.parse(r.data) }));
		const pass = { to_id: to.id, item_id: Number(award.data.itemId) || 0, item: award.data.item };
		const id = handOver(db, user.id, {
			award,
			from,
			to,
			already: alreadyTheirs(pass, award, loot),
		});
		send(200, { ok: true, ...(id ? { id } : {}) });
		return true;
	}
	if (path !== PATH && !path.startsWith(PATH + '/')) return false;
	if (path === PATH && method === 'GET') {
		requirePermission('loot.manage');
		send(
			200,
			pending(db).map(({ pass, award, from, to, already }) => ({
				id: pass.id,
				item: award.data.item,
				boss: award.data.boss,
				from: fullName(from),
				to: to ? fullName(to) : '',
				already,
				tradedAt: new Date(pass.traded_at * 1000).toISOString(),
				toldBy: pass.told_by,
			})),
		);
		return true;
	}
	if (method !== 'POST') return false;
	requirePermission('loot.manage');
	const id = path.slice(PATH.length + 1);
	const action = choice((await body()).action, ['confirmar', 'descartar'], 'acción');
	const found = pending(db).find((p) => p.pass.id === id);
	if (!found) throw new HttpError(409, 'Ese pase ya no está pendiente.');
	const { award, from, to, already } = found,
		at = new Date().toISOString();
	const decide = (status) =>
		db
			.prepare('UPDATE loot_passes SET status=?,decided_by=?,decided_at=? WHERE id=?')
			.run(status, user.id, at, id);
	if (action === 'descartar') {
		transaction(db, () => {
			decide('dismissed');
			audit(db, user.id, 'loot.pass-dismissed', id, { before: found.pass, after: null });
		});
		send(200, { ok: true });
		return true;
	}
	const lootId = handOver(db, user.id, { award, from, to, already }, () => decide('confirmed'));
	send(200, { ok: true, ...(lootId ? { id: lootId } : {}) });
	return true;
}
