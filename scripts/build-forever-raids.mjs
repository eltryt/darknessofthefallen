// Builds the wishlist's raid catalogue with WoW Forever's raids: Guarida de Onyxia,
// Cima Hyjal and Cavernas del Túmulo, each boss with what it drops.
//
// Loot per boss: Method's phase 1 loot tables (the most complete list), checked against
// Wowhead Forever's raid guides; items only Wowhead lists are added. Item data (quality,
// icon, slot) comes from Wowhead's Forever tooltips. Items Forever reuses from Classic keep
// their Spanish name; new ones have no Spanish name yet and stay in English, like the
// bosses in Progress. Bosses whose loot nobody has published yet are left out.
//
// Boss portraits: Wowhead Forever's model render of each boss (its NPC page), cropped to
// head and shoulders → public/assets/bosses/<npc>.webp.
//
// Run: node scripts/build-forever-raids.mjs   → writes public/catalog/raids.json and portraits
//      node scripts/build-forever-raids.mjs --portraits   → only the portraits
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { slotOf } from './build-raid-loot.mjs';

const METHOD =
	'https://www.method.gg/wow-forever/all-wow-forever-phase-1-raid-loot-hyjal-summit-the-barrow-deeps-and-onyxias-lair';
const WOWHEAD = (path) => `https://www.wowhead.com/forever/guide/raids/${path}`;
const FOREVER = (id, locale) =>
	`https://nether.wowhead.com/tooltip/item/${id}?dataEnv=16&locale=${locale}`;
const CLASSIC_ES = (id) => `https://nether.wowhead.com/tooltip/item/${id}?dataEnv=4&locale=6`;
const OUT = new URL('../public/catalog/raids.json', import.meta.url);
const UA = { 'user-agent': 'Mozilla/5.0 (guild-raid-catalog)' };

// Release order, with the Spanish client's raid names (Blizzard, article 24303009).
export const foreverRaids = [
	{
		id: 'onyxia',
		method: 'onyxias-lair',
		wowhead: 'onyxias-lair-overview',
		name: 'Guarida de Onyxia',
		size: 40,
	},
	{
		id: 'hyjal',
		method: 'hyjal-summit',
		wowhead: 'hyjal-summit/rewards-loot-item-levels',
		name: 'Cima Hyjal',
		size: 20,
		// Bandalar opens the raid, then the three wings, and The Wild King closes it (Method,
		// Warcraft Tavern and PlayHub). Progress and the guides follow it: migration 043.
		order: [
			'Bandalar',
			'Ancient of Decay',
			'Time-Lost Battalion',
			'Sylvestris Dusksong',
			'Old Gloomlurker',
			'Gharalis the Abyssal',
			'Kathris the Haunted',
			'Anara Chillwind',
			'Elder Minderel',
			'Tracker Stillwind',
			'Council of Thorns',
			'Nythus the Dreambound',
			'The Wild King',
		],
	},
	{
		id: 'barrow',
		method: 'the-barrow-deeps',
		wowhead: 'barrow-deeps/rewards-loot-item-levels',
		name: 'Cavernas del Túmulo',
		size: 10,
		// The five open bosses; the three behind the Watchers' door have no published loot yet.
		order: [
			'Chillhowl',
			'Khalith the Dreadspinner',
			'Amethrax',
			'Elder Tangleclaw',
			'Well of Sorrow',
		],
		// Drops neither guide lists yet: 278685 from the «Dropped by» of Wowhead's item page; the
		// other three from the drop tables of the lewt addon and Forever Stacks (27 Dec 2026).
		extra: { Umbrinoth: [278685, 278972, 278948, 278974] },
		// Loot of the last four bosses that drops already but nobody has tied to its boss yet
		// (Wowhead news 384265, 16 Dec 2026). Listed apart until Method or Wowhead place it.
		unplaced: [
			278944, 278665, 278671, 278670, 278957, 278980, 279499, 278945, 278940, 278976, 278971,
			278556, 279503, 278608, 278978, 278979,
		],
	},
];
const UNPLACED = 'Últimos jefes (jefe por confirmar)';
const TRASH = 'Bichos de la banda';
// Bosses that keep their Classic portrait (public/assets/bosses/<npc>.webp).
const portraits = { Onyxia: 10184 };
// Forever bosses: Wowhead NPC id and the display id of its 3D model (from the NPC page; the
// item pages' «Dropped by» give the NPC). The Council of Thorns shows Lady Starsong.
export const foreverModels = {
	// A third and fourth value, when there: the square [left, top, side] of the 300×300 render to
	// keep, for models whose antlers, glow or crouch fool the automatic crop.
	Bandalar: [249790, 136071, [85, 55, 135]],
	'Time-Lost Battalion': [250081, 136165],
	'Old Gloomlurker': [250070, 140148],
	'Kathris the Haunted': [250077, 136184, [75, 55, 115]],
	'Elder Minderel': [253861, 138023],
	'Council of Thorns': [250083, 136169],
	'The Wild King': [256466, 139660],
	'Ancient of Decay': [250076, 137771],
	'Sylvestris Dusksong': [257638, 140306],
	'Gharalis the Abyssal': [250075, 138177, [92, 85, 130]],
	'Anara Chillwind': [249787, 136065],
	'Tracker Stillwind': [250074, 136167],
	'Nythus the Dreambound': [250078, 137726],
	Chillhowl: [259867, 141938],
	'Khalith the Dreadspinner': [259902, 144154],
	Amethrax: [259907, 144670],
	'Elder Tangleclaw': [259904, 145087],
	'Well of Sorrow': [259866, 144287],
	"Del'lynar Songwood": [259911, 142070],
	'Ravus and Darlissa': [259905, 105317],
	'Sonya Darkhallow': [259912, 142071],
	Umbrinoth: [259913, 144614],
};
const MODEL = (display) =>
	`https://wow.zamimg.com/modelviewer/classicplus/webthumbs/npc/${display % 256}/${display}.webp`;
// The full-body render, trimmed and cut to its top square (head and shoulders) for the
// round portrait; the transparent background lets the portrait's own backdrop show.
async function modelPortrait(npc, display, box) {
	const res = await fetch(MODEL(display), { headers: UA });
	if (!res.ok) return false;
	const render = Buffer.from(await res.arrayBuffer());
	let image, area;
	if (box) {
		image = render;
		area = { left: box[0], top: box[1], width: box[2], height: box[2] };
	} else {
		const trimmed = await sharp(render).trim().toBuffer({ resolveWithObject: true });
		const { width: w, height: h } = trimmed.info;
		const side = Math.round(Math.min(w, h * 0.6));
		image = trimmed.data;
		area = { left: Math.round((w - side) / 2), top: 0, width: side, height: Math.min(side, h) };
	}
	await sharp(image)
		.extract(area)
		.resize(160, 160, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
		.webp({ quality: 82 })
		.toFile(fileURLToPath(new URL(`../public/assets/bosses/${npc}.webp`, import.meta.url)));
	await modelBody(npc, render);
	return true;
}
// The whole model, trimmed, for the banner of each raid guide (public/guides-view.js):
// public/assets/bosses/full/<npc>.webp, listed in public/boss-bodies.js.
const bodies = new Set();
async function modelBody(npc, render) {
	await mkdir(new URL('../public/assets/bosses/full/', import.meta.url), { recursive: true });
	await sharp(render)
		.trim()
		.webp({ quality: 88, alphaQuality: 100 })
		.toFile(fileURLToPath(new URL(`../public/assets/bosses/full/${npc}.webp`, import.meta.url)));
	bodies.add(npc);
}
// Onyxia keeps her Classic portrait; her body comes from the same model viewer.
const extraBodies = { 10184: 8570 };
async function writeBodies() {
	for (const [npc, display] of Object.entries(extraBodies)) {
		const res = await fetch(MODEL(display), { headers: UA });
		if (res.ok) await modelBody(Number(npc), Buffer.from(await res.arrayBuffer()));
	}
	await writeFile(
		new URL('../public/boss-bodies.js', import.meta.url),
		`// Bosses with a full-body render in /assets/bosses/full/<npc>.webp (scripts/build-forever-raids.mjs).\nexport const bossBodies = ${JSON.stringify([...bodies].sort((a, b) => a - b))};\n`,
	);
}
// Writes every Forever portrait and marks those bosses in the catalogue.
async function addPortraits(catalog) {
	for (const raid of catalog.raids)
		for (const boss of raid.bosses) {
			const model = foreverModels[boss.name];
			if (!model || !(await modelPortrait(...model))) continue;
			boss.npc = model[0];
			boss.portrait = true;
			console.log(`  retrato: ${boss.name} (${model[0]})`);
		}
	await writeBodies();
	return catalog;
}
const slug = (s) =>
	s
		.toLowerCase()
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
const unescape = (s) =>
	s
		.replace(/&#039;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/&quot;/g, '"');
const bossName = (s) => {
	const name = unescape(s)
		.replace(/ Loot Table$/, '')
		.trim();
	return /^(raid trash|trash drops)$/i.test(name) ? TRASH : name;
};

// Method: one table per boss → {raid, boss, items: [{id, en}]}, in the page's order.
export function parseMethod(html) {
	const out = [];
	const re =
		/<h3 id="forever-raid-loot-([a-z0-9-]+?)-\d+-[^"]*-heading">([^<]+?)<\/h3>([\s\S]*?)<\/table>/g;
	for (const m of html.matchAll(re)) {
		const items = [...m[3].matchAll(/item=(\d+)"[^>]*>([^<]+)<\/a>/g)].map((x) => ({
			id: Number(x[1]),
			en: unescape(x[2]).trim(),
		}));
		out.push({ raid: m[1], boss: bossName(m[2]), items });
	}
	return out;
}
// Wowhead guide markup: "[h3 …]Boss[/h3]" followed by "[tr][td][item=123]…" rows.
export function parseWowhead(html) {
	const s = html
		.replace(/\\r\\n/g, '\n')
		.replace(/\\\//g, '/')
		.replace(/\\"/g, '"');
	const bosses = [];
	let current = null;
	for (const line of s.split('\n')) {
		const h = /\[h3[^\]]*\](.*?)\[\/h3\]/.exec(line);
		if (h) {
			current = { boss: bossName(h[1]), items: [] };
			bosses.push(current);
			continue;
		}
		if (/\[h2/.test(line)) current = null;
		const row = current && /^\[tr\]\[td\](.*?)\[\/td\]/.exec(line);
		if (row) for (const it of row[1].matchAll(/\[item=(\d+)/g)) current.items.push(Number(it[1]));
	}
	return bosses.filter((b) => b.items.length);
}

async function get(url, as = 'text') {
	for (let tries = 0; ; tries++) {
		const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) }).catch(() => ({
			ok: false,
			status: 'timeout',
		}));
		if (res.ok) return as === 'json' ? res.json() : res.text();
		if (tries >= 3) throw new Error(`${res.status} ${url}`);
		await new Promise((r) => setTimeout(r, 1000 * (tries + 1)));
	}
}

const qualities = ['poor', 'common', 'uncommon', 'rare', 'epic', 'legendary'];
async function item(id, english) {
	const t = await get(FOREVER(id, 6), 'json');
	// Classic items keep their Spanish name; Forever's new ones only have the English one.
	let name = english || t.name.replace(/^\[|\]$/g, '');
	const es = await get(CLASSIC_ES(id), 'json').catch(() => null);
	if (es?.name && !/^\[/.test(es.name)) name = es.name;
	return {
		id,
		name,
		quality: qualities[t.quality] || 'common',
		icon: String(t.icon),
		...slotOf(t.tooltip || ''),
		ilvl: Number(/<!--ilvl-->(\d+)/.exec(t.tooltip || '')?.[1]) || null,
	};
}

async function main() {
	const method = parseMethod(await get(METHOD));
	const raids = [];
	for (const raid of foreverRaids) {
		const fromMethod = method.filter((b) => b.raid === raid.method);
		const fromWowhead = parseWowhead(await get(WOWHEAD(raid.wowhead)));
		const order = [...fromMethod.map((b) => b.boss)];
		for (const b of fromWowhead)
			if (!order.includes(b.boss) && b.boss !== 'Onyxia Loot Table') order.push(b.boss);
		const bosses = [];
		for (const name of order) {
			const listed = fromMethod.find((b) => b.boss === name)?.items || [];
			// Onyxia's Wowhead table is titled «Onyxia Loot Table»: it is her one boss.
			const extra =
				fromWowhead.find((b) => b.boss === name || (raid.id === 'onyxia' && b.boss === 'Onyxia'))
					?.items || [];
			const ids = [
				...new Set([...listed.map((i) => i.id), ...extra, ...(raid.extra?.[name] || [])]),
			];
			const english = new Map(listed.map((i) => [i.id, i.en]));
			// A few at a time: Wowhead answers each tooltip on its own.
			const items = [];
			for (let i = 0; i < ids.length; i += 6)
				items.push(
					...(await Promise.all(ids.slice(i, i + 6).map((id) => item(id, english.get(id))))),
				);
			const npc = portraits[name] || null;
			bosses.push({ id: `${raid.id}-${slug(name)}`, npc, name, portrait: Boolean(npc), items });
			console.log(`  ${raid.name} · ${name}: ${items.length} objetos`);
		}
		const placed = new Set(bosses.flatMap((b) => b.items.map((i) => i.id)));
		const unplaced = (raid.unplaced || []).filter((id) => !placed.has(id));
		if (unplaced.length) {
			const items = [];
			for (let i = 0; i < unplaced.length; i += 6)
				items.push(...(await Promise.all(unplaced.slice(i, i + 6).map((id) => item(id)))));
			bosses.push({ id: `${raid.id}-sin-jefe`, npc: null, name: UNPLACED, portrait: false, items });
			console.log(`  ${raid.name} · ${UNPLACED}: ${items.length} objetos`);
		}
		// Progress order, unknown bosses after them and trash last.
		const rank = (b) =>
			b.name === TRASH
				? 1e4
				: b.name === UNPLACED
					? 9e3
					: (raid.order || []).indexOf(b.name) + 1 || 1e3;
		bosses.sort((a, b) => rank(a) - rank(b));
		raids.push({ id: raid.id, name: raid.name, size: raid.size, bosses });
	}
	const catalog = {
		source:
			'Method (tablas de botín de la fase 1) contrastado con las guías de Wowhead Forever; datos de objetos de Wowhead Forever',
		game: 'WoW Forever · fase 1',
		generatedAt: new Date().toISOString(),
		raids,
	};
	await writeFile(OUT, JSON.stringify(await addPortraits(catalog)));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	if (process.argv.includes('--portraits'))
		await writeFile(
			OUT,
			JSON.stringify(await addPortraits(JSON.parse(await readFile(OUT, 'utf8')))),
		);
	else await main();
}
