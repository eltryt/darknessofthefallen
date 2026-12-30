// Which raid token each tier set piece comes from, read from Wowhead Forever. The bosses drop the
// token («Corrupted Helm of the Sentinel») and the player wears the piece it is traded for, so the
// addon and the web need both to know that a wished token is already obtained.
// Usage: node scripts/build-tier-pieces.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { CLASSES, TOKENS } from './build-dotfsync-bis.mjs';

const root = new URL('../', import.meta.url);
const FIRST = 280400,
	LAST = 281003;
const ENGLISH = Object.fromEntries(
	Object.values(CLASSES).map(([, key, group]) => [key[0].toUpperCase() + key.slice(1), group]),
);

async function piece(id) {
	for (let i = 0; ; i++) {
		const res = await fetch(`https://nether.wowhead.com/tooltip/item/${id}?dataEnv=16&locale=0`, {
			headers: { 'user-agent': 'Mozilla/5.0 (guild-raid-catalog)' },
			signal: AbortSignal.timeout(20000),
		}).catch(() => null);
		if (res?.status === 404) return null;
		if (res?.ok) {
			const { tooltip = '' } = await res.json();
			const t = tooltip.replace(/<[^>]*>/g, ' ');
			const slot = /\b(Head|Shoulder|Chest|Hands|Legs|Feet)\b/.exec(t),
				group = ENGLISH[/Classes:\s*(\w+)/.exec(t)?.[1]];
			return /\(0\/6\)/.test(t) && slot && group
				? `Corrupted ${TOKENS[slot[1]]} of the ${group}`
				: null;
		}
		if (i === 2) throw new Error(`Objeto ${id}: ${res?.status ?? 'sin respuesta'}`);
	}
}

const catalog = JSON.parse(readFileSync(new URL('public/catalog/raids.json', root), 'utf8'));
const byName = new Map(
	catalog.raids.flatMap((r) => r.bosses.flatMap((b) => b.items)).map((i) => [i.name, i.id]),
);
const tokens = new Map();
let next = FIRST;
await Promise.all(
	Array.from({ length: 10 }, async () => {
		while (next <= LAST) {
			const id = next++,
				name = await piece(id);
			if (!name) continue;
			if (!byName.has(name)) throw new Error(`${name} no está en el catálogo.`);
			const token = byName.get(name);
			tokens.set(token, [...(tokens.get(token) || []), id]);
		}
	}),
);
const list = [...tokens].sort((a, b) => a[0] - b[0]).map(([t, ids]) => [t, ids.sort()]);
const note = 'Generado por scripts/build-tier-pieces.mjs desde Wowhead Forever. No lo edites.';
writeFileSync(
	new URL('src/tier-pieces.mjs', root),
	`// ${note}\n// [token that drops, set pieces it is traded for]\nexport const tierPieces = [\n${list
		.map(([t, ids]) => `\t[${t}, [${ids.join(', ')}]],\n`)
		.join('')}];\n`,
);
writeFileSync(
	new URL('addons/DotFSync/Piezas.lua', root),
	`-- ${note}\n-- [ficha que cae del jefe] = { piezas de conjunto por las que se cambia }\nlocal _, ns = ...\nns.PIEZAS = {\n${list
		.map(([t, ids]) => `\t[${t}] = { ${ids.join(', ')} },\n`)
		.join('')}}\n`,
);
console.log(`${list.length} fichas, ${list.reduce((n, [, ids]) => n + ids.length, 0)} piezas`);
