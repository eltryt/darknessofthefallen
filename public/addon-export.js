// The text the loot officers paste in the game for the Darkness Wishlist addon (/dw importar).
// One record per line, fields joined by «;» (addons/DarknessWishlist/Datos.lua reads it):
//   DWISH;1;<readable date>;<unix time>;<«mia»: only the reader's own wishes; «pasa»: may relay other members' data>
//   R;<character>;<WoW class token>;<attendance this month 0-100 or empty>;<loot this month, without what they passed on nor the 10-player raid>;<full name>[;<specialization id of specs.js>]
//   W;<item id>;<character>;<B|M|m>;<priority 1-5>;<1 if obtained>;<notes>;<full name>
//   H;<item id>;<full name>;<P|S: main or off hand>;<B|M|m>;<priority>;<1 if obtained>;<the raider's own note>
//     (one per hand, only for one-handed weapons wanted for the off hand or for both)
//   L;<full name>;<item id or 0>;<B|M|m|O: offspec|empty: not said>;<unix time>;<item name>;<boss>[;10: from the 10-player raid, doesn't count for the council]
//     (one per item received, newest first; the ones that don't count as loot are left out)
//   I;<item id>;<item name>;<boss>
// Rows only keep the item's name, so the id comes from the raid catalogue (or the row's own
// itemId, for old BiS rows); items without one can't be matched in the game and are counted.
import { itemKey } from './wowhead.js';
import { isValidSpecForClass, normalizeSpecValue } from './specs.js';
import { isSideRaid } from './raid-catalog.js';
import {
	wishLabel,
	isWanted,
	countsAsLoot,
	countsForCouncil,
	mainWish,
	handsText,
	handOf,
	isOneHanded,
} from './wish-states.js';

export const ADDON_EXPORT_VERSION = 1;
const classTokens = {
	Guerrero: 'WARRIOR',
	Paladín: 'PALADIN',
	Cazador: 'HUNTER',
	Pícaro: 'ROGUE',
	Sacerdote: 'PRIEST',
	Chamán: 'SHAMAN',
	Mago: 'MAGE',
	Brujo: 'WARLOCK',
	Druida: 'DRUID',
};
// The class ids of specs.js are the tokens in lower case.
const specOf = (c) => {
	const spec = normalizeSpecValue(c?.spec || '');
	return isValidSpecForClass(spec, (classTokens[c?.class] || '').toLowerCase()) ? spec : '';
};
const marks = { BiS: 'B', 'Mejora mayor': 'M', 'Mejora menor': 'm' };
const lootMarks = { ...marks, Offspec: 'O' };
// «;» splits fields, new lines split records and «|» starts an escape code in the game.
const clean = (value, max = 120) =>
	String(value ?? '')
		.replace(/[;\r\n|]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, max);

const prio = (d) => Math.min(5, Math.max(1, Number(d.priority) || 5));
// The addon lets a raider edit a note only when it has it whole: a cut one ends in «…».
const NOTE_MAX = 200;
const cutNote = (value) => {
	const whole = clean(value, 1000);
	return whole.length > NOTE_MAX ? whole.slice(0, NOTE_MAX - 1) + '…' : whole;
};

export function buildAddonExport({
	wishes = [],
	roster = [],
	catalog = { raids: [] },
	attendance = null,
	loot = [],
	own = false,
	relay = false,
	now = new Date(),
}) {
	const items = new Map(),
		itemsById = new Map();
	for (const raid of catalog.raids || [])
		for (const boss of raid.bosses || [])
			for (const item of boss.items || [])
				if (!items.has(itemKey(item.name))) {
					items.set(itemKey(item.name), { ...item, boss: boss.name });
					itemsById.set(Number(item.id), items.get(itemKey(item.name)));
				}
	const chars = new Map(roster.map((c) => [c.id, c]));
	const month = now.toISOString().slice(0, 7);
	const monthly = new Map(
		(attendance?.metrics?.monthly || [])
			.filter((m) => m.month === month)
			.map((m) => [m.userId, m.percentage]),
	);
	const got = new Map();
	for (const r of loot)
		if (countsForCouncil(r.data) && String(r.data?.date || '').startsWith(month))
			got.set(r.data.recipientUserId, (got.get(r.data.recipientUserId) || 0) + 1);

	const lines = [],
		handLines = [],
		lootLines = [],
		raiders = new Map(),
		used = new Map(),
		missing = new Set();
	// Two characters can share the first name: the surname tells them apart in the game.
	const fullName = (c) => clean([c.name, c.surname].filter(Boolean).join(' '), 60);
	const addRaider = (full, name, c) => {
		if (raiders.has(full)) return;
		const pct = c ? monthly.get(c.user_id) : undefined;
		raiders.set(
			full,
			`R;${name};${classTokens[c?.class] || ''};${pct == null ? '' : Math.round(pct)};${c ? got.get(c.user_id) || 0 : ''};${full}${specOf(c) && `;${specOf(c)}`}`,
		);
	};
	// The addon knows one wish per character and item: a weapon wanted for both hands goes as
	// one line, with the hands in its note.
	const groups = new Map();
	for (const w of wishes) {
		if (!isWanted(w.data?.status)) continue;
		const key = `${w.data?.characterId || w.data?.characterName}|${itemKey(w.data?.item)}`;
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key).push(w);
	}
	for (const group of groups.values()) {
		const d = mainWish(group).data || {};
		const mark = marks[wishLabel(d.status)];
		if (!mark || !d.characterName) continue;
		const found = items.get(itemKey(d.item));
		const id = Number(found?.id || d.itemId);
		if (!Number.isInteger(id) || id <= 0) {
			missing.add(d.item);
			continue;
		}
		const c = chars.get(d.characterId);
		const name = clean(c?.name || d.characterName, 40);
		const full = c ? fullName(c) : clean(d.characterName, 60);
		addRaider(full, name, c);
		const hands = clean(handsText(group, found)),
			own = cutNote(d.notes);
		const notes = [hands, own].filter(Boolean).join('. ');
		lines.push(`W;${id};${name};${mark};${prio(d)};${d.obtained ? 1 : 0};${notes};${full}`);
		if (isOneHanded(found) && group.some((w) => handOf(w.data) === 'off_hand'))
			for (const [letter, hand] of [
				['P', 'main_hand'],
				['S', 'off_hand'],
			]) {
				const h = mainWish(group.filter((w) => handOf(w.data) === hand))?.data;
				if (h)
					handLines.push(
						`H;${id};${full};${letter};${marks[wishLabel(h.status)]};${prio(h)};${h.obtained ? 1 : 0};${cutNote(h.notes)}`,
					);
			}
		if (!used.has(id))
			used.set(id, `I;${id};${clean(found?.name || d.item)};${clean(found?.boss || d.boss)}`);
	}
	const wishers = raiders.size;
	for (const { data: d } of [...loot].sort((a, b) =>
		String(b.data?.date || '').localeCompare(String(a.data?.date || '')),
	)) {
		const c = chars.get(d?.recipientCharacterId);
		if (!c || !countsAsLoot(d)) continue;
		const found = items.get(itemKey(d.item)) || itemsById.get(Number(d.itemId));
		addRaider(fullName(c), clean(c.name, 40), c);
		lootLines.push(
			`L;${fullName(c)};${Number(found?.id || d.itemId) || 0};${lootMarks[d.requestType] || ''};${Math.floor(Date.parse(d.date) / 1000) || 0};${clean(found?.name || d.item)};${clean(d.boss || found?.boss)}${isSideRaid(d) ? ';10' : ''}`,
		);
	}
	const readable = now.toLocaleString('es-ES', {
		timeZone: 'Europe/Madrid',
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit',
	});
	const text = [
		`DWISH;${ADDON_EXPORT_VERSION};${clean(readable, 40)};${Math.floor(now.getTime() / 1000)}${own ? ';mia' : relay ? ';pasa' : ''}`,
		...raiders.values(),
		...lines,
		...handLines,
		...lootLines,
		...used.values(),
	].join('\n');
	return {
		text,
		wishes: lines.length,
		raiders: wishers,
		items: used.size,
		missing: [...missing],
	};
}
