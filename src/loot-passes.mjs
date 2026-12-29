import { randomUUID } from 'node:crypto';
import { audit, transaction } from './database-core.mjs';
import { HttpError, choice } from './domain.mjs';
import { countsAsLoot } from '../public/wish-states.js';
import { markWishObtained, unmarkWishObtained } from './loot-rules.mjs';

// Loot that changes hands after being handed out. Gargul and RCLootCouncil only say who won an
// item; when the winner trades it to somebody else, the DotFSync addon of either side notes the
// trade and the program uploads it inside that character («pases»). Here it is compared with the
// loot history: only a trade made by whoever has the item in the history shows, and nothing
// changes until a loot officer confirms it.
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

// Trades told by each character of an upload: { name: who tells it, from, to, itemId, item, at }.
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
				at = Number(p?.t);
			if (!other || !Number.isInteger(itemId) || itemId < 1 || itemId > 99999999) continue;
			if (!Number.isInteger(at) || at < 1500000000) continue;
			out.push({
				name,
				from: p.dio === true ? name : other,
				to: p.dio === true ? other : name,
				itemId,
				item: clean(p.nombre, 120),
				at,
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
		'SELECT 1 FROM loot_passes WHERE item_id=? AND from_id=? AND to_id=? AND ABS(traded_at-?)<=?',
	);
	let saved = 0;
	transaction(db, () => {
		for (const p of passes) {
			if (p.at > today + HOUR || p.at < today - KEEP) continue;
			const from = find(p.from),
				to = find(p.to),
				item = names.get(p.itemId) || p.item;
			if (!from || !to || from.id === to.id || !item) continue;
			if (known.get(p.itemId, from.id, to.id, p.at, SAME_TRADE)) continue;
			db.prepare(
				'INSERT INTO loot_passes(id,item_id,item,from_id,to_id,traded_at,told_by,created_at) VALUES(?,?,?,?,?,?,?,?)',
			).run(randomUUID(), p.itemId, item, from.id, to.id, p.at, p.name, now.toISOString());
			saved++;
		}
	});
	return saved;
}

// The award a trade refers to: the giver has that item in the history, from shortly before.
function awardOf(pass, loot) {
	return loot
		.filter(
			({ data: d }) =>
				d.recipientCharacterId === pass.from_id &&
				countsAsLoot(d) &&
				(Number(d.itemId) === pass.item_id || norm(d.item) === norm(pass.item)) &&
				seconds(d.date) <= pass.traded_at + BEFORE_LOOT &&
				seconds(d.date) >= pass.traded_at - AFTER_LOOT,
		)
		.sort((a, b) => seconds(b.data.date) - seconds(a.data.date))[0];
}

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
		.map((pass) => ({
			pass,
			award: awardOf(pass, loot),
			from: activeCharacter(db, pass.from_id),
			to: activeCharacter(db, pass.to_id),
		}))
		.filter((p) => p.award && p.from && p.to);
}

export async function passesApi({ db, user, path, method, body, send, requirePermission }) {
	if (path !== PATH && !path.startsWith(PATH + '/')) return false;
	if (path === PATH && method === 'GET') {
		requirePermission('loot.manage');
		send(
			200,
			pending(db).map(({ pass, award, from, to }) => ({
				id: pass.id,
				item: award.data.item,
				boss: award.data.boss,
				from: fullName(from),
				to: fullName(to),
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
	const { award, from, to } = found,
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
	const old = award.data,
		recipientName = fullName(to);
	const voided = { ...old, status: 'Anulado', voidReason: `Se lo pasó a ${recipientName}.` };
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
		decide('confirmed');
		db.prepare('UPDATE loot SET data=? WHERE id=?').run(JSON.stringify(voided), award.id);
		audit(db, user.id, 'loot.voided', award.id, { before: old, after: voided });
		db.prepare('INSERT INTO loot(id,data,created_at) VALUES(?,?,?)').run(
			lootId,
			JSON.stringify(record),
			at,
		);
		audit(db, user.id, 'loot.assigned', lootId, { before: null, after: record });
		unmarkWishObtained(db, user.id, from.id, old.item);
		markWishObtained(db, user.id, to.id, old.item);
	});
	send(200, { ok: true, id: lootId });
	return true;
}
