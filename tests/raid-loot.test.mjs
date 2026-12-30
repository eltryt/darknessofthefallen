import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { parseRaid, slotOf } from '../scripts/build-raid-loot.mjs';
import { foreverRaids, parseMethod, parseWowhead } from '../scripts/build-forever-raids.mjs';
import { bossPortraits } from '../public/boss-portraits.js';
import { wishLabel, isWanted } from '../public/wish-states.js';
import { openDatabase } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';
import { issueSession } from '../src/auth.mjs';

// The wishlist's raid catalogue: WoW Forever's raids with their bosses and their loot.
const catalog = JSON.parse(
	readFileSync(new URL('../public/catalog/raids.json', import.meta.url), 'utf8'),
);

test('AtlasLoot blocks become bosses with their item ids; trash and extra lists are skipped', () => {
	const src = `data["MoltenCore"] = {
	items = {
		{	--MCLucifron
			name = AL["Lucifron"],
			npcID = 12118,
			[NORMAL_DIFF] = {
				{ 1, 16800 },	-- Arcanist Boots
				{ 16, 18870 },	-- Helm of the Lifegiver
				{ 17, 16800 },
			},
		},
		{	--MCTwins
			name = AL["Twin Emperors"],
			npcID = {15275, 15276},
			[NORMAL_DIFF] = {
				{ 1, 20726, [PRICE_EXTRA_ITTYPE] = "x" },
			},
		},
		{	--MCTrash
			name = AL["Trash"],
			ExtraList = true,
			[NORMAL_DIFF] = {
				{ 1, 16802 },
			},
		},
	},
}
data["Onyxia"] = {}`;
	assert.deepEqual(parseRaid(src, 'MoltenCore'), [
		{ name: 'Lucifron', npcs: [12118], items: [16800, 18870] },
		{ name: 'Twin Emperors', npcs: [15275, 15276], items: [20726] },
	]);
});

test('the slot and type of an item come from its Spanish tooltip', () => {
	assert.deepEqual(
		slotOf('<table width="100%"><tr><td>Pies</td><th><!--x--><span>Tela</span></th>'),
		{
			slot: 'feet',
			type: 'Pies · Tela',
		},
	);
	assert.deepEqual(slotOf('<table width="100%"><tr><td>Espalda</td></tr></table>'), {
		slot: 'back',
		type: 'Espalda',
	});
	assert.equal(slotOf('<table width="100%"><tr><td>Alhaja</td><th></th>').slot, 'trinket1');
	assert.equal(
		slotOf('<table width="100%"><tr><td>Mano secundaria</td><th>Escudo</th>').slot,
		'off_hand',
	);
	assert.deepEqual(slotOf('<b>Cabeza de Onyxia</b>'), { slot: '', type: '' });
});

test('the catalogue has the three Forever raids, every boss with loot', () => {
	assert.deepEqual(
		catalog.raids.map((r) => [r.id, r.name, r.size, r.bosses.length]),
		[
			['onyxia', 'Guarida de Onyxia', 40, 1],
			['hyjal', 'Cima Hyjal', 20, 14],
			['barrow', 'Cavernas del Túmulo', 10, 10],
		],
	);
	assert.deepEqual(
		catalog.raids.map((r) => r.id),
		foreverRaids.map((r) => r.id),
	);
	const ids = new Set();
	for (const raid of catalog.raids)
		for (const boss of raid.bosses) {
			assert.ok(!ids.has(boss.id), `boss repeated: ${boss.id}`);
			ids.add(boss.id);
			assert.ok(boss.name && boss.items.length, `${boss.id} has a name and loot`);
			for (const item of boss.items) {
				assert.ok(Number.isInteger(item.id) && item.name && item.icon, `${item.id} complete`);
				assert.ok(['uncommon', 'rare', 'epic', 'legendary'].includes(item.quality));
			}
			assert.equal(boss.portrait, bossPortraits.includes(boss.npc), boss.name);
		}
	// Hyjal in kill order, from Bandalar to The Wild King, trash last.
	const hyjal = catalog.raids[1].bosses.map((b) => b.name);
	assert.deepEqual(hyjal.slice(0, -1), foreverRaids[1].order);
	assert.deepEqual([hyjal[0], hyjal.at(-2)], ['Bandalar', 'The Wild King']);
	assert.equal(hyjal.at(-1), 'Bichos de la banda');
	// Items Forever reuses from Classic keep their Spanish name; new ones are in English.
	const onyxia = catalog.raids[0].bosses[0];
	assert.ok(onyxia.portrait);
	assert.ok(onyxia.items.some((i) => i.name === 'Cabeza de Onyxia'));
	const bandalar = catalog.raids[1].bosses[0].items;
	assert.ok(bandalar.some((i) => i.id === 278496 && i.name === 'Starbreaker Gauntlets'));
});

test('Method and Wowhead Forever loot pages are read boss by boss', () => {
	const method = `<h3 id="forever-raid-loot-hyjal-summit-1-bandalar-heading">Bandalar Loot Table</h3>
		<table><tr><td><a href="https://www.wowhead.com/forever/item=278202" target="_blank">Dreampiercer</a></td><td>Polearm</td></tr>
		<tr><td><a href="https://www.wowhead.com/forever/item=18202" target="_blank">Eskhandar&#039;s Left Claw</a></td></tr></table>
		<h3 id="forever-raid-loot-the-barrow-deeps-2-raid-trash-heading">Raid Trash Loot Table</h3>
		<table><tr><td><a href="https://www.wowhead.com/forever/item=18291" target="_blank">Schematic</a></td></tr></table>`;
	assert.deepEqual(parseMethod(method), [
		{
			raid: 'hyjal-summit',
			boss: 'Bandalar',
			items: [
				{ id: 278202, en: 'Dreampiercer' },
				{ id: 18202, en: "Eskhandar's Left Claw" },
			],
		},
		{
			raid: 'the-barrow-deeps',
			boss: 'Bichos de la banda',
			items: [{ id: 18291, en: 'Schematic' }],
		},
	]);
	const wowhead = String.raw`[h2 type=bar]Loot[/h2]

[center][h3 toc="Chillhowl"]Chillhowl[/h3]

[tr][td][item=278555][/td][td]Mace[/td][/tr]

[tr][td][span class="fa fa-star"][/span][item=279493][/td][/tr]

[h3]Trash Drops[/h3]

[tr][td][item=18291][/td][/tr]`;
	assert.deepEqual(parseWowhead(wowhead), [
		{ boss: 'Chillhowl', items: [278555, 279493] },
		{ boss: 'Bichos de la banda', items: [18291] },
	]);
});

test('old wishlist marks read as the new ones', () => {
	assert.equal(wishLabel('Me interesa'), 'Mejora menor');
	assert.equal(wishLabel(undefined), 'Mejora menor');
	assert.equal(wishLabel('Mejora mayor'), 'Mejora mayor');
	assert.equal(isWanted('Pasar'), false);
	assert.equal(isWanted('BiS'), true);
});

test('the wishlist saves BiS, Mejora mayor and Mejora menor with priority and notes', async () => {
	const db = openDatabase(':memory:');
	db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(
		'r',
		'Raider',
		'raider',
		new Date().toISOString(),
	);
	const session = issueSession(db, 'r');
	const server = createServer(createApp(db, { APP_ORIGIN: 'http://localhost:3000' }));
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	const request = async (path, method = 'GET', value) => {
		const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
			method,
			headers: {
				Origin: 'http://localhost:3000',
				'Content-Type': 'application/json',
				Cookie: `session=${session.raw}`,
				'X-CSRF-Token': session.csrf,
			},
			...(value === undefined ? {} : { body: JSON.stringify(value) }),
		});
		return { status: r.status, body: await r.json().catch(() => null) };
	};
	try {
		const c = await request('/api/characters', 'POST', {
			name: 'Tryt',
			class: 'Brujo',
			role: 'DPS distancia',
		});
		const base = { characterId: c.body.id, raid: 'Guarida Alanegra', boss: 'Nefarian' };
		const major = await request('/api/wishlists', 'POST', {
			...base,
			item: 'Lágrima de Neltharion',
			status: 'Mejora mayor',
			priority: 2,
			notes: 'Para PvE de sombras',
		});
		assert.equal(major.status, 201);
		const plain = await request('/api/wishlists', 'POST', {
			...base,
			item: 'Capa tejida con elementium',
			priority: 3,
		});
		assert.equal(plain.status, 201);
		assert.equal(
			(await request('/api/wishlists', 'POST', { ...base, item: 'X', status: 'Lo quiero' })).status,
			400,
		);
		const path = '/api/wishlists/' + major.body.id;
		assert.equal((await request(path, 'PATCH', { status: 'BiS', priority: 1 })).status, 200);
		const rows = Object.fromEntries(
			(await request('/api/wishlists')).body.map((w) => [w.id, w.data]),
		);
		assert.equal(rows[major.body.id].status, 'BiS');
		assert.equal(rows[major.body.id].priority, 1);
		assert.equal(rows[major.body.id].notes, 'Para PvE de sombras');
		assert.equal(rows[plain.body.id].status, 'Mejora menor');
	} finally {
		await new Promise((resolve) => server.close(resolve));
		db.close();
	}
});

test('the wishes of Dreamless Sky Epaulets move from Gharalis to Nythus, like the loot', () => {
	const db = openDatabase(':memory:'),
		wish = (id, item, boss) =>
			db
				.prepare('INSERT INTO wishlists VALUES(?,?,?)')
				.run(id, 'u1', JSON.stringify({ item, raid: 'Cima Hyjal', boss, priority: 1 }));
	db.prepare("INSERT INTO users VALUES('u1','Zalgo','raider','2026-12-01')").run();
	wish('w1', 'Dreamless Sky Epaulets', 'Gharalis the Abyssal');
	wish('w2', 'Another Item', 'Gharalis the Abyssal');
	db.prepare('DELETE FROM schema_migrations WHERE version=34').run();
	db.exec(
		readFileSync(new URL('../migrations/034_wishlist_boss_moves.sql', import.meta.url), 'utf8'),
	);
	const boss = (id) =>
		JSON.parse(db.prepare('SELECT data FROM wishlists WHERE id=?').get(id).data).boss;
	assert.equal(boss('w1'), 'Nythus the Dreambound');
	assert.equal(boss('w2'), 'Gharalis the Abyssal');
	assert.equal(
		catalog.raids
			.flatMap((r) => r.bosses)
			.find((b) => b.items.some((i) => i.name === 'Dreamless Sky Epaulets'))?.name,
		'Nythus the Dreambound',
	);
	const trace = db.prepare("SELECT * FROM audit WHERE action='wishlist.boss_moved'").all();
	assert.deepEqual(
		trace.map((a) => [a.target, JSON.parse(a.changes).after.boss]),
		[['w1', 'Nythus the Dreambound']],
	);
});

test('the wishes of the last Barrow bosses move from «jefe por confirmar» to their boss', () => {
	const db = openDatabase(':memory:'),
		wish = (id, item, boss) =>
			db
				.prepare('INSERT INTO wishlists VALUES(?,?,?)')
				.run(id, 'u1', JSON.stringify({ item, raid: 'Cavernas del Túmulo', boss, priority: 1 }));
	db.prepare("INSERT INTO users VALUES('u1','Zalgo','raider','2026-12-01')").run();
	wish('w1', 'Paradox Band', 'Últimos jefes (jefe por confirmar)');
	wish('w2', 'Demonhide Harness', 'Últimos jefes (jefe por confirmar)');
	wish('w3', "Hunter's Trophy", 'Últimos jefes (jefe por confirmar)');
	wish('w4', 'Another Item', 'Últimos jefes (jefe por confirmar)');
	db.prepare('DELETE FROM schema_migrations WHERE version=36').run();
	db.exec(
		readFileSync(new URL('../migrations/036_barrow_boss_moves.sql', import.meta.url), 'utf8'),
	);
	const boss = (id) =>
		JSON.parse(db.prepare('SELECT data FROM wishlists WHERE id=?').get(id).data).boss;
	assert.equal(boss('w1'), "Del'lynar Songwood");
	assert.equal(boss('w2'), 'Umbrinoth');
	assert.equal(boss('w3'), 'Sonya Darkhallow');
	assert.equal(boss('w4'), 'Últimos jefes (jefe por confirmar)');
	// Every moved item sits under that boss in the catalogue too.
	const where = new Map(
		catalog.raids.flatMap((r) => r.bosses.flatMap((b) => b.items.map((i) => [i.name, b.name]))),
	);
	assert.equal(where.get('Paradox Band'), "Del'lynar Songwood");
	assert.equal(where.get('Demonhide Harness'), 'Umbrinoth');
	assert.equal(
		db.prepare("SELECT COUNT(*) n FROM audit WHERE action='wishlist.boss_moved'").get().n,
		3,
	);
});

test('the wishes of the items whose boss changed on 23 December follow the catalogue', () => {
	const db = openDatabase(':memory:'),
		unplaced = 'Últimos jefes (jefe por confirmar)',
		wishes = [
			['Buriza-Do Kyanon', 'Cavernas del Túmulo', unplaced],
			['Band of Fallen Ambition', 'Cavernas del Túmulo', unplaced],
			['Bracers of Elsewhere', 'Cavernas del Túmulo', 'Sonya Darkhallow'],
			['Legplates of Predatory Instinct', 'Cima Hyjal', 'Tracker Stillwind'],
			["Wild God's Blessing", 'Cima Hyjal', 'Council of Thorns'],
			['Final Bloom Spaulders', 'Cima Hyjal', 'Council of Thorns'],
			// Moved by the next migration (27 December).
			['Hood of Fractured Halls', 'Cavernas del Túmulo', unplaced],
			// Already right: untouched.
			['Final Bloom Spaulders', 'Cima Hyjal', 'The Wild King'],
		];
	db.prepare("INSERT INTO users VALUES('u1','Zalgo','raider','2026-12-01')").run();
	wishes.forEach(([item, raid, boss], i) =>
		db
			.prepare('INSERT INTO wishlists VALUES(?,?,?)')
			.run('w' + i, 'u1', JSON.stringify({ item, raid, boss, priority: 2, notes: 'n' + i })),
	);
	db.prepare('DELETE FROM schema_migrations WHERE version>=40').run();
	for (const file of ['040_wishlist_boss_moves', '041_hood_of_fractured_halls'])
		db.exec(readFileSync(new URL(`../migrations/${file}.sql`, import.meta.url), 'utf8'));
	wishes.forEach(([item], i) => {
		const data = JSON.parse(db.prepare('SELECT data FROM wishlists WHERE id=?').get('w' + i).data);
		const raid = catalog.raids.find((r) => r.name === data.raid);
		const boss = raid.bosses.find((b) => b.name === data.boss);
		assert.ok(
			boss?.items.some((x) => x.name === item),
			`${item} is in ${data.boss}`,
		);
		assert.equal(data.priority, 2);
		assert.equal(data.notes, 'n' + i);
	});
	assert.equal(
		db.prepare("SELECT COUNT(*) n FROM audit WHERE action='wishlist.boss_moved'").get().n,
		7,
	);
});

test('Progress and the guides follow the kill order of Hyjal without losing anything', () => {
	const db = openDatabase(':memory:');
	const old = [...foreverRaids[1].order].sort();
	const bosses = old.map((name, i) => ({
		id: 'b' + i,
		name,
		status: i === 2 ? 'Derrotado' : 'No intentado',
		firstKill: i === 2 ? '2026-12-13T23:00:00.000Z' : null,
	}));
	bosses.push({ id: 'extra', name: 'Otro', status: 'No intentado', firstKill: null });
	db.prepare('INSERT INTO progress(id,data) VALUES(?,?)').run(
		'p1',
		JSON.stringify({ name: 'Cima Hyjal', difficulty: 'Normal', bosses }),
	);
	const other = JSON.stringify({ name: 'Otra raid', bosses: bosses.slice(0, 3) });
	db.prepare('INSERT INTO progress(id,data) VALUES(?,?)').run('p2', other);
	const guide = db.prepare(
		"INSERT INTO raid_guides(id,raid,ord,data,updated_by,updated_at) VALUES(?,?,?,?,'gm','2026-12-20')",
	);
	guide.run('w', 'hyjal', 7, JSON.stringify({ name: 'The Wild King', order: 7, steps: ['a'] }));
	guide.run('c', 'barrow', 1, JSON.stringify({ name: 'Chillhowl', order: 1 }));
	db.prepare('DELETE FROM schema_migrations WHERE version=43').run();
	db.exec(readFileSync(new URL('../migrations/043_hyjal_boss_order.sql', import.meta.url), 'utf8'));
	const read = (id) => db.prepare('SELECT data FROM progress WHERE id=?').get(id).data;
	const after = JSON.parse(read('p1'));
	assert.deepEqual(
		after.bosses.map((b) => b.name),
		[...foreverRaids[1].order, 'Otro'],
	);
	const byId = (list) => [...list].sort((a, b) => a.id.localeCompare(b.id));
	assert.deepEqual(byId(after.bosses), byId(bosses));
	assert.equal(after.difficulty, 'Normal');
	assert.equal(read('p2'), other);
	const w = db.prepare("SELECT ord,data FROM raid_guides WHERE id='w'").get();
	assert.equal(w.ord, 13);
	assert.deepEqual(JSON.parse(w.data), { name: 'The Wild King', order: 13, steps: ['a'] });
	assert.equal(db.prepare("SELECT ord FROM raid_guides WHERE id='c'").get().ord, 1);
});
