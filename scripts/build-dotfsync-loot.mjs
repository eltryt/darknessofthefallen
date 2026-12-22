// public/catalog/raids.json → addons/DotFSync/Botin.lua: every boss's loot, so the in-game
// addon can show each boss's pool and let players mark items without asking the web.
// Run it after the raid catalogue changes: node scripts/build-dotfsync-loot.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
export const OUTPUT = new URL('addons/DotFSync/Botin.lua', root);
// ENCOUNTER_END ids, as BigWigs_Forever declares them (SetEncounterID).
const ENCOUNTERS = {
	'onyxia-onyxia': 1084,
	'hyjal-bandalar': 3337,
	'hyjal-old-gloomlurker': 3338,
	'hyjal-time-lost-battalion': 3339,
	'hyjal-sylvestris-dusksong': 3340,
	'hyjal-anara-chillwind': 3341,
	'hyjal-elder-minderel': 3342,
	'hyjal-tracker-stillwind': 3343,
	'hyjal-ancient-of-decay': 3344,
	'hyjal-gharalis-the-abyssal': 3345,
	'hyjal-kathris-the-haunted': 3346,
	'hyjal-council-of-thorns': 3347,
	'hyjal-nythus-the-dreambound': 3348,
	'hyjal-the-wild-king': 3349,
	'barrow-well-of-sorrow': 3483,
	'barrow-amethrax': 3484,
	'barrow-ravus-and-darlissa': 3485,
	'barrow-elder-tangleclaw': 3486,
	'barrow-del-lynar-songwood': 3487,
	'barrow-umbrinoth': 3488,
	'barrow-khalith-the-dreadspinner': 3489,
	'barrow-sonya-darkhallow': 3490,
	'barrow-chillhowl': 3491,
};
const SHORT = { barrow: 'Barrow Deeps', hyjal: 'Hyjal Summit', onyxia: 'Onyxia' };
const ORDER = ['barrow', 'hyjal', 'onyxia'];
const QUALITY = { poor: 0, common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5 };
const str = (value) =>
	'"' +
	String(value ?? '')
		.replace(/[\r\n|]+/g, ' ')
		.replace(/[\\"]/g, '\\$&') +
	'"';

export function buildLua(catalog) {
	const place = (raid) => ORDER.indexOf(raid.id) + 1 || 99;
	const raids = [...catalog.raids].sort((a, b) => place(a) - place(b));
	const out = [
		'-- Generado por scripts/build-dotfsync-loot.mjs desde public/catalog/raids.json. No lo edites.',
		'-- objetos: { id, nombre, calidad, tipo }; enc: identificador de ENCOUNTER_END; npc: retrato en Media/Jefes.',
		'local _, ns = ...',
		'ns.BOTIN = {',
	];
	for (const raid of raids) {
		out.push(
			`\t{ id = ${str(raid.id)}, nombre = ${str(raid.name)}, corto = ${str(SHORT[raid.id] || raid.name)}, jefes = {`,
		);
		for (const boss of raid.bosses) {
			const enc = ENCOUNTERS[boss.id];
			out.push(
				`\t\t{ id = ${str(boss.id)}, nombre = ${str(boss.name)}${enc ? `, enc = ${enc}` : ''}${boss.portrait ? `, npc = ${boss.npc}` : ''}, objetos = {`,
			);
			for (const i of boss.items)
				out.push(`\t\t\t{ ${i.id}, ${str(i.name)}, ${QUALITY[i.quality] ?? 1}, ${str(i.type)} },`);
			out.push('\t\t} },');
		}
		out.push('\t} },');
	}
	out.push('}', '');
	return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const catalog = JSON.parse(readFileSync(new URL('public/catalog/raids.json', root), 'utf8'));
	writeFileSync(OUTPUT, buildLua(catalog));
}
