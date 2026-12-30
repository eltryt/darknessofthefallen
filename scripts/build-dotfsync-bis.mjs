// Wowhead Forever BiS guides → addons/DotFSync/Bis.lua: how Wowhead rates each raid drop for each
// class and specialization, so the addon can recommend (it never marks anything by itself).
// Run it when Wowhead updates its guides: node scripts/build-dotfsync-bis.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { guideCatalog } from '../src/guide-catalog.mjs';
import { specs } from '../public/specs.js';

const root = new URL('../', import.meta.url);
const OUTPUT = new URL('addons/DotFSync/Bis.lua', root);
const UA = { 'user-agent': 'Mozilla/5.0 (guild-raid-catalog)' };
const TOOLTIP = (id) => `https://nether.wowhead.com/tooltip/item/${id}?dataEnv=16&locale=0`;
export const CLASSES = {
	Brujo: ['WARLOCK', 'warlock', 'Harbinger'],
	Cazador: ['HUNTER', 'hunter', 'Warden'],
	Chamán: ['SHAMAN', 'shaman', 'Harbinger'],
	Druida: ['DRUID', 'druid', 'Warden'],
	Guerrero: ['WARRIOR', 'warrior', 'Harbinger'],
	Mago: ['MAGE', 'mage', 'Warden'],
	Paladín: ['PALADIN', 'paladin', 'Sentinel'],
	Pícaro: ['ROGUE', 'rogue', 'Sentinel'],
	Sacerdote: ['PRIEST', 'priest', 'Sentinel'],
};
export const TOKENS = {
	Head: 'Helm',
	Shoulder: 'Pauldrons',
	Chest: 'Chestguard',
	Hands: 'Gloves',
	Legs: 'Leggings',
	Feet: 'Boots',
};
const plain = (s) => s.replace(/\[[^\]]*\]/g, '').trim();

// 1 BiS, 2 «Great», 3 «Good»; null: anything else, and what is only best against one kind of
// enemy or in one zone (the guild counts general BiS only).
export function rankOf(cell) {
	const r = plain(cell).split('\n')[0].trim().toLowerCase();
	if (/against|\bvs\b|situational|undead|areas?\b|^pre|budget/.test(r)) return null;
	if (/^bis\b/.test(r)) return 1;
	if (/great|amazing|^near bis|^alternative bis/.test(r)) return 2;
	if (/^good/.test(r)) return 3;
	return null;
}

const markup = (html) => {
	const at = html.indexOf('WH.markup.printHtml');
	return html
		.slice(Math.max(0, at))
		.replace(/\\r\\n|\\n/g, '\n')
		.replace(/\\\//g, '/')
		.replace(/\\"/g, '"')
		.replace(/\\'/g, "'");
};
const rows = (s) =>
	[...s.matchAll(/\[tr[^\]]*\]([\s\S]*?)\[\/tr\]/g)].map((m) =>
		[...m[1].matchAll(/\[td[^\]]*\]([\s\S]*?)\[\/td\]/g)].map((x) => x[1]),
	);
const itemIds = (s) => [...(s || '').matchAll(/\[item=(\d+)/g)].map((m) => Number(m[1]));
const otherTab = (name) => /pre|target|zone|enchant/i.test(name);

// The ranked tables, one section per slot → [{id, rank, source: ids named in the source cell}]
export function parseGuide(html) {
	const s = markup(html),
		out = [];
	const heads = [...s.matchAll(/\[h3[^\]]*\](.*?)\[\/h3\]/g)];
	heads.forEach((h, i) => {
		if (!/^Best in Slot /i.test(plain(h[1]))) return;
		let part = s.slice(h.index, heads[i + 1]?.index ?? s.length);
		// Two builds in tabs: the guide's first raid one is its main one.
		const tabs = [...part.matchAll(/\[tab name=(?:"([^"]*)"|([^\] ]*))[^\]]*\]/g)];
		if (tabs.length) {
			const k = tabs.findIndex((t) => !otherTab(t[1] ?? t[2]));
			if (k < 0) return;
			part = part.slice(tabs[k].index, tabs[k + 1]?.index ?? part.length);
		}
		for (const cells of rows(part)) {
			const rank = cells.length > 1 ? rankOf(cells[0]) : null;
			if (rank)
				for (const id of itemIds(cells[1])) out.push({ id, rank, source: itemIds(cells[2]) });
		}
	});
	return out;
}
// Guides whose ranked tables are still pre-raid but show the raid set in a «Gear» table.
export function parseSet(html) {
	const s = markup(html);
	const at = s.search(/\[tab name="?(Phase 1 BiS|True BiS)/);
	if (at < 0) return [];
	const from = s.slice(at),
		gear = from.search(/\[tab name="?Gear/);
	if (gear < 0) return [];
	const table = from.slice(gear, gear + from.slice(gear).indexOf('[/table]'));
	return rows(table)
		.filter((c) => c.length > 1 && !/^alternative/i.test(plain(c[0])))
		.flatMap((c) => itemIds(c[1]).map((id) => ({ id, rank: 1, source: itemIds(c[2]) })));
}

export function buildLua(list, date) {
	const out = [
		'-- Generado por scripts/build-dotfsync-bis.mjs desde las guías de BiS de Wowhead Forever. No lo edites.',
		'-- bis: { [id del objeto] = 1 BiS, 2 «Great», 3 «Good» }; vacía: su guía aún no valora el botín de raid.',
		'local _, ns = ...',
		`ns.BIS_FECHA = "${date}"`,
		'ns.BIS = {',
	];
	for (const [token, specList] of list) {
		out.push(`\t${token} = {`);
		for (const s of specList)
			out.push(
				`\t\t{ id = "${s.id}", nombre = "${s.name}", bis = { ${[...s.items]
					.sort((a, b) => a[1] - b[1] || a[0] - b[0])
					.map(([id, r]) => `[${id}] = ${r}`)
					.join(', ')} } },`,
			);
		out.push('\t},');
	}
	out.push('}', '');
	return out.join('\n');
}

async function get(url) {
	for (let i = 0; ; i++) {
		const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) }).catch(
			() => null,
		);
		if (res?.ok) return res.text();
		if (i === 2) throw new Error(`${url}: ${res?.status ?? 'sin respuesta'}`);
	}
}

async function main() {
	const catalog = JSON.parse(readFileSync(new URL('public/catalog/raids.json', root), 'utf8'));
	const items = catalog.raids.flatMap((r) => r.bosses.flatMap((b) => b.items));
	const known = new Set(items.map((i) => i.id));
	const byName = new Map(items.map((i) => [i.name, i.id]));
	const tiers = new Map();
	// A tier piece is not in the loot: its token is.
	async function token(id, group) {
		if (!tiers.has(id)) {
			const t = JSON.parse(await get(TOOLTIP(id))).tooltip.replace(/<[^>]*>/g, ' ');
			const slot =
				/\(0\/\d\)/.test(t) &&
				/Classes:/.test(t) &&
				/\b(Head|Shoulder|Chest|Hands|Legs|Feet)\b/.exec(t);
			tiers.set(id, slot ? TOKENS[slot[1]] : null);
		}
		return tiers.get(id) && byName.get(`Corrupted ${tiers.get(id)} of the ${group}`);
	}
	const list = [];
	for (const [name, [classToken, key, group]] of Object.entries(CLASSES)) {
		const specList = [];
		for (const [id, spec] of Object.entries(specs[key])) {
			const guide = guideCatalog.find(
				(g) =>
					g.provider_id === 'wowhead' &&
					g.content_type === 'bis' &&
					g.class === name &&
					g.spec === id,
			);
			const html = await get(guide.url);
			const found = new Map();
			const add = async (entries) => {
				for (const e of entries) {
					let raid = known.has(e.id) ? e.id : e.source.find((x) => known.has(x));
					if (!raid && e.id >= 280400 && e.id < 281000) raid = await token(e.id, group);
					if (raid) found.set(raid, Math.min(e.rank, found.get(raid) ?? 9));
				}
			};
			await add(parseGuide(html));
			if (![...found.values()].includes(1)) await add(parseSet(html));
			const count = [1, 2, 3].map((r) => [...found.values()].filter((x) => x === r).length);
			console.log(classToken, spec.name, `BiS ${count[0]}, Great ${count[1]}, Good ${count[2]}`);
			specList.push({ id, name: spec.name, items: found });
		}
		list.push([classToken, specList]);
	}
	const date = new Date().toLocaleDateString('es-ES', {
		day: 'numeric',
		month: 'short',
		timeZone: 'Europe/Madrid',
	});
	writeFileSync(OUTPUT, buildLua(list, date));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
