// Builds the wishlist's raid catalogue with WoW Forever's raids: Guarida de Onyxia,
// Cima Hyjal and Cavernas del Túmulo, each boss with what it drops.
//
// Loot per boss: Method's phase 1 loot tables (the most complete list), checked against
// Wowhead Forever's raid guides; items only Wowhead lists are added. Item data (quality,
// icon, slot) comes from Wowhead's Forever tooltips. Items Forever reuses from Classic keep
// their Spanish name; new ones have no Spanish name yet and stay in English, like the
// bosses in Progress. Bosses whose loot nobody has published yet are left out.
//
// Run: node scripts/build-forever-raids.mjs   → writes public/catalog/raids.json
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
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
		// The guild's Progress order (Warcraft Tavern and Warcraft Wiki).
		order: [
			'Bandalar',
			'Time-Lost Battalion',
			'Old Gloomlurker',
			'Kathris the Haunted',
			'Elder Minderel',
			'Council of Thorns',
			'The Wild King',
			'Ancient of Decay',
			'Sylvestris Dusksong',
			'Gharalis the Abyssal',
			'Anara Chillwind',
			'Tracker Stillwind',
			'Nythus the Dreambound',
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
	},
];
const TRASH = 'Bichos de la banda';
// Bosses that keep their Classic portrait (public/assets/bosses/<npc>.webp).
const portraits = { Onyxia: 10184 };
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
			const ids = [...new Set([...listed.map((i) => i.id), ...extra])];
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
		// Progress order, unknown bosses after them and trash last.
		const rank = (b) => (b.name === TRASH ? 1e4 : (raid.order || []).indexOf(b.name) + 1 || 1e3);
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
	await writeFile(OUT, JSON.stringify(catalog));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
