import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openDatabase } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';
import { issueSession } from '../src/auth.mjs';
import { cleanAwards, cleanUpload } from '../src/dotfsync-api.mjs';
import { importAwards, recordWishChange } from '../src/loot-rules.mjs';
import { applyMarks, cleanMarks } from '../src/wish-marks.mjs';
import { buildLua, OUTPUT } from '../scripts/build-dotfsync-loot.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const ORIGIN = 'http://localhost:3000';
const KEY = 'k'.repeat(48);
const LINK = '|cffa335ee|Hitem:19337::::::::60:::::|h[The Black Book]|h|r';

const upload = (overrides = {}) => ({
	formato: 1,
	addon: '1.0.0',
	personajes: {
		'PvP-Tryt Urador': {
			nombre: 'Tryt Urador',
			reino: 'PvP',
			clase: 'WARLOCK',
			claseNombre: 'Brujo',
			nivel: 60,
			oro: 12843700,
			capturado: 1797600000,
			profesiones: [{ id: 197, nombre: 'Sastrería', nivel: 300, max: 300 }],
			equipo: [
				{
					hueco: 13,
					huecoNombre: 'Abalorio 1',
					id: 19337,
					nombre: 'The Black Book',
					cantidad: 1,
					calidad: 4,
					ilvl: 76,
					icono: 133229,
					enlace: LINK,
				},
			],
			bolsas: [
				{
					id: 6265,
					nombre: 'Fragmento de alma',
					cantidad: 28,
					calidad: 1,
					enlace: '<img src=x onerror=alert(1)>',
				},
				{ id: 'nope' },
			],
			bolsasFecha: 1797600000,
			banco: [{ id: 14047, nombre: 'Paño rúnico', cantidad: 40, calidad: 1 }],
			bancoFecha: 1797500000,
			extra: 'ignored',
			...overrides,
		},
		'PvP-Otro': { nombre: 'Otro', reino: 'PvP', capturado: 1797600000, nivel: 20 },
	},
});

test('cleaning keeps only known fields and drops unsafe links', () => {
	const [c] = cleanUpload(upload());
	assert.equal(c.key, 'PvP-Tryt Urador');
	assert.equal(c.copper, 12843700);
	assert.equal(c.gear[0].link, LINK);
	assert.equal(c.gear[0].icon, 133229);
	assert.equal(c.bags[0].icon, null);
	assert.equal(c.bags.length, 1);
	assert.equal(c.bags[0].link, '');
	assert.equal(c.bank[0].count, 40);
	assert.equal('extra' in c, false);
	assert.throws(() => cleanUpload({}), /personajes/);
	assert.throws(() => cleanUpload({ personajes: { a: { nombre: 'x' } } }), /válido/);
});

test('upload needs the key; owners read their own characters, nobody else does', async () => {
	const db = openDatabase(':memory:');
	for (const id of ['tryt', 'ana'])
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, id, 'member', '2026-10-01');
	db.prepare(
		'INSERT INTO characters(id,user_id,name,surname,class,role,created_at) VALUES(?,?,?,?,?,?,?)',
	).run('c1', 'tryt', 'Tryt', 'Urador', 'Brujo', 'DPS distancia', '2026-10-01');
	const server = createServer(createApp(db, { APP_ORIGIN: ORIGIN, DOTFSYNC_KEY: KEY }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const url = `http://127.0.0.1:${server.address().port}/api/dotfsync`;
	const post = (body, key = KEY) =>
		fetch(url, {
			method: 'POST',
			headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		});
	const read = async (who) => {
		const s = issueSession(db, who);
		const r = await fetch(url, { headers: { Cookie: `session=${s.raw}` } });
		return { status: r.status, headers: r.headers, body: await r.json() };
	};
	try {
		assert.equal((await post(upload(), 'mala-clave')).status, 401);
		assert.equal((await post(upload(), '')).status, 401);
		const ok = await post(upload());
		assert.equal(ok.status, 200);
		assert.deepEqual((await ok.json()).saved, ['PvP-Tryt Urador', 'PvP-Otro']);

		// An older copy sent late never overwrites a newer one.
		const late = await (await post(upload({ capturado: 1797000000, nivel: 59 }))).json();
		assert.deepEqual(late.older, ['PvP-Tryt Urador']);

		const mine = await read('tryt');
		assert.equal(mine.status, 200);
		assert.equal(mine.headers.get('access-control-allow-origin'), ORIGIN);
		assert.equal(mine.body.characters.length, 1);
		assert.equal(mine.body.characters[0].level, 60);
		assert.equal(mine.body.characters[0].bags[0].name, 'Fragmento de alma');

		assert.deepEqual((await read('ana')).body.characters, []);
		assert.equal((await fetch(url)).status, 401);

		// Too big is refused before it is read.
		const big = await fetch(url, {
			method: 'POST',
			headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({ personajes: {}, pad: 'x'.repeat(2.1 * 1024 * 1024) }),
		});
		assert.equal(big.status, 413);
	} finally {
		server.close();
	}
});

test('personal keys: own characters only, wishlist for the ranks that read it', async () => {
	const db = openDatabase(':memory:');
	for (const [id, rank] of [
		['tryt', 'leader'],
		['ana', 'member'],
		['adrios', 'loot_officer'],
	])
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, id, rank, '2026-10-01');
	for (const [id, user, name, surname] of [
		['c1', 'tryt', 'Tryt', 'Urador'],
		['c2', 'ana', 'Ana', ''],
	])
		db.prepare(
			'INSERT INTO characters(id,user_id,name,surname,class,role,created_at) VALUES(?,?,?,?,?,?,?)',
		).run(id, user, name, surname, 'Brujo', 'DPS distancia', '2026-10-01');
	db.prepare('INSERT INTO wishlists(id,user_id,data) VALUES(?,?,?)').run(
		'w1',
		'ana',
		JSON.stringify({
			characterId: 'c2',
			characterName: 'Ana',
			item: 'The Black Book',
			itemId: 19337,
			boss: 'Nefarian',
			priority: 1,
			status: 'BiS',
		}),
	);
	const app = createApp(
		db,
		{ APP_ORIGIN: ORIGIN },
		{ readAsset: async () => Buffer.from('{"raids":[]}') },
	);
	const server = createServer(app);
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const base = `http://127.0.0.1:${server.address().port}`;
	const keyFor = async (who) => {
		const s = issueSession(db, who);
		const r = await fetch(`${base}/api/dotfsync/key`, {
			method: 'POST',
			headers: {
				Origin: ORIGIN,
				'Content-Type': 'application/json',
				Cookie: `session=${s.raw}`,
				'X-CSRF-Token': s.csrf,
			},
			body: '{}',
		});
		assert.equal(r.status, 200);
		return (await r.json()).key;
	};
	const wishlist = (key) =>
		fetch(`${base}/api/dotfsync/wishlist`, { headers: { Authorization: `Bearer ${key}` } });
	try {
		const tryt = await keyFor('tryt');
		assert.match(tryt, /^dotf_/);
		assert.equal(
			db.prepare('SELECT key_hash FROM dotfsync_keys WHERE user_id=?').get('tryt').key_hash.length,
			64,
		);
		// Ana's character in the same file is refused: a key only uploads its owner's.
		const up = await fetch(`${base}/api/dotfsync`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${tryt}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({
				personajes: {
					a: { nombre: 'Tryt Urador', reino: 'PvP', capturado: 1797600000, nivel: 60 },
					b: { nombre: 'Ana', reino: 'PvP', capturado: 1797600000, nivel: 60 },
				},
			}),
		});
		const answer = await up.json();
		assert.deepEqual([answer.saved, answer.others], [['PvP-Tryt Urador'], ['PvP-Ana']]);

		const list = await wishlist(tryt);
		assert.equal(list.status, 200);
		const { text, wishes } = await list.json();
		assert.equal(wishes, 1);
		assert.match(text, /^DWISH;1;/);
		assert.match(text, /\nW;19337;Ana;B;1;0;/);

		// A member who can't read everyone's wishlist gets only their own.
		db.prepare('INSERT INTO wishlists(id,user_id,data) VALUES(?,?,?)').run(
			'w2',
			'tryt',
			JSON.stringify({ characterId: 'c1', item: 'X', itemId: 5, priority: 1, status: 'BiS' }),
		);
		// Nor what the others received.
		for (const [id, name] of [
			['tryt', 'Espada'],
			['ana', 'Capa'],
		]) {
			const { id: character } = db.prepare('SELECT id FROM characters WHERE user_id=?').get(id);
			db.prepare("INSERT INTO loot(id,data,created_at) VALUES(?,?,'')").run(
				id,
				JSON.stringify({
					item: name,
					recipientUserId: id,
					recipientCharacterId: character,
					date: '2026-12-16T22:00:00.000Z',
				}),
			);
		}
		const received = (t) => t.match(/^L;.*$/gm)?.map((l) => l.split(';')[5]);
		assert.deepEqual(received((await (await wishlist(tryt)).json()).text).sort(), [
			'Capa',
			'Espada',
		]);
		const own = await wishlist(await keyFor('ana'));
		assert.equal(own.status, 200);
		const mine = await own.json();
		assert.equal(mine.wishes, 1);
		assert.match(mine.text, /^DWISH;1;[^\n]+;mia\n/);
		assert.doesNotMatch(mine.text, /Tryt/);
		assert.deepEqual(received(mine.text), ['Capa']);
		assert.equal((await wishlist(await keyFor('adrios'))).status, 200);
		assert.equal((await wishlist('x'.repeat(40))).status, 401);

		// A new key replaces the old one.
		const again = await keyFor('tryt');
		assert.notEqual(again, tryt);
		assert.equal((await wishlist(tryt)).status, 401);
	} finally {
		server.close();
	}
});

test('without any key, uploads are refused', async () => {
	const db = openDatabase(':memory:');
	const server = createServer(createApp(db, { APP_ORIGIN: ORIGIN }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	try {
		const r = await fetch(`http://127.0.0.1:${server.address().port}/api/dotfsync`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
			body: '{}',
		});
		assert.equal(r.status, 401);
	} finally {
		server.close();
	}
});

const catalog = {
	raids: [
		{
			name: 'Cavernas del Túmulo',
			bosses: [
				{
					id: 'barrow-chillhowl',
					name: 'Chillhowl',
					items: [{ id: 278615, name: 'Crown of the Hollow Queen', slot: 'head' }],
				},
			],
		},
	],
};
const NOW = Math.floor(Date.now() / 1000);
const mark = (extra = {}) => ({
	clave: 'PvP-Tryt Urador',
	personaje: 'Tryt Urador',
	id: 278615,
	e: 'M',
	p: 2,
	jefe: 'barrow-chillhowl',
	t: NOW,
	...extra,
});
function marksDb() {
	const db = openDatabase(':memory:');
	for (const id of ['tryt', 'ana'])
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, id, 'member', '2026-10-01');
	db.prepare(
		'INSERT INTO characters(id,user_id,name,surname,class,role,created_at) VALUES(?,?,?,?,?,?,?)',
	).run('c1', 'tryt', 'Tryt', 'Urador', 'Brujo', 'DPS distancia', '2026-10-01');
	return {
		db,
		send: (extra, user = 'tryt') => applyMarks(db, cleanMarks([mark(extra)]), catalog, user)[0],
		wishes: () =>
			db
				.prepare('SELECT data FROM wishlists')
				.all()
				.map((r) => JSON.parse(r.data)),
	};
}

test('marks from the game: added, changed and removed with the rules of the web', () => {
	const { db, send, wishes } = marksDb();
	assert.equal(send().r, 'ok');
	assert.deepEqual(wishes(), [
		{
			characterName: 'Tryt',
			characterId: 'c1',
			item: 'Crown of the Hollow Queen',
			raid: 'Cavernas del Túmulo',
			boss: 'Chillhowl',
			slot: 'head',
			notes: '',
			status: 'Mejora mayor',
			priority: 2,
			obtained: false,
		},
	]);
	// A BiS is always priority 1, whatever the file says.
	assert.equal(send({ e: 'B', p: 4 }).r, 'ok');
	assert.deepEqual([wishes()[0].status, wishes()[0].priority], ['BiS', 1]);
	// Sent twice: nothing new in the history.
	assert.equal(send({ e: 'B' }).r, 'ok');
	assert.equal(db.prepare('SELECT COUNT(*) AS n FROM wishlist_changes').get().n, 2);
	// A mark older than the last change on the web never overwrites it.
	assert.equal(send({ e: 'm', t: NOW - 3600 }).r, 'error');
	assert.equal(wishes()[0].status, 'BiS');
	// Somebody else's key can't touch this character.
	assert.equal(send({ e: 'X' }, 'ana').r, 'error');
	assert.equal(send({ e: 'X' }).r, 'ok');
	assert.deepEqual(wishes(), []);
	assert.equal(send({ id: 1 }).r, 'error');
	assert.deepEqual(cleanMarks([mark({ e: 'Z' }), mark({ t: 5 }), null, 'x']), []);
	assert.deepEqual(cleanMarks(undefined), []);
});

test('marks from the game after the deadline become one request', () => {
	const { db, send, wishes } = marksDb();
	send();
	db.prepare(
		"INSERT INTO wishlist_windows(id,opened_at,closes_at,opened_by) VALUES('v','2026-12-01','2026-12-02','tryt')",
	).run();
	const requests = () => db.prepare('SELECT * FROM wishlist_requests').all();
	assert.equal(send({ e: 'B' }).r, 'peticion');
	assert.equal(wishes()[0].status, 'Mejora mayor');
	assert.deepEqual(JSON.parse(requests()[0].payload), { status: 'BiS', priority: 1 });
	// Sent again after an officer said no: it does not ask twice.
	db.prepare("UPDATE wishlist_requests SET status='rejected'").run();
	assert.equal(send({ e: 'B' }).r, 'peticion');
	assert.equal(requests().length, 1);
	// Removing stays allowed.
	assert.equal(send({ e: 'X' }).r, 'ok');
	assert.deepEqual(wishes(), []);
});

test('notes from the game: saved, kept, cleared and never blocked by the deadline', () => {
	const { db, send, wishes } = marksDb();
	send({ nota: '  Me sustituye\nel verde  ' });
	assert.equal(wishes()[0].notes, 'Me sustituye el verde');
	// Older addons say nothing about the note: it stays.
	send({ e: 'B' });
	assert.deepEqual([wishes()[0].status, wishes()[0].notes], ['BiS', 'Me sustituye el verde']);
	send({ e: 'B', nota: '' });
	assert.equal(wishes()[0].notes, '');
	send({ e: 'B', nota: 'x'.repeat(300) });
	assert.equal(wishes()[0].notes.length, 200);
	db.prepare(
		"INSERT INTO wishlist_windows(id,opened_at,closes_at,opened_by) VALUES('v','2026-12-01','2026-12-02','tryt')",
	).run();
	const requests = () => db.prepare('SELECT * FROM wishlist_requests').all();
	assert.equal(send({ e: 'B', nota: 'Tarde' }).r, 'ok');
	assert.equal(requests().length, 0);
	assert.equal(send({ e: 'm', nota: 'Más tarde' }).r, 'peticion');
	assert.deepEqual([wishes()[0].status, wishes()[0].notes], ['BiS', 'Más tarde']);
	assert.equal(requests().length, 1);
});

test('one-handed weapons are marked hand by hand from the game', () => {
	const { db, wishes } = marksDb();
	const weapon = { id: 7, name: 'Espada', slot: 'main_hand', type: 'Una mano · Espada' };
	const weapons = { raids: [{ name: 'R', bosses: [{ id: 'j', name: 'J', items: [weapon] }] }] };
	const send = (...extra) =>
		applyMarks(
			db,
			cleanMarks(extra.map((x) => mark({ id: 7, jefe: 'j', ...x }))),
			weapons,
			'tryt',
		).map((a) => a.r);
	const bySlot = () =>
		Object.fromEntries(wishes().map((w) => [w.slot, [w.status, w.priority, w.notes]]));
	// A warlock has one hand for weapons: the hand is ignored.
	send({ mano: 'S' });
	assert.deepEqual(Object.keys(bySlot()), ['main_hand']);
	send({ mano: 'S', e: 'X' });
	db.prepare('DELETE FROM wishlist_changes').run();
	db.prepare("UPDATE characters SET class='Guerrero'").run();
	// Both hands in one upload, one of them marked a while ago.
	assert.deepEqual(
		send({ mano: 'P', e: 'B', nota: 'Primero' }, { mano: 'S', p: 4, nota: 'Luego', t: NOW - 600 }),
		['ok', 'ok'],
	);
	const both = { main_hand: ['BiS', 1, 'Primero'], off_hand: ['Mejora mayor', 4, 'Luego'] };
	assert.deepEqual(bySlot(), both);
	send({ mano: 'S', e: 'X' });
	assert.deepEqual(Object.keys(bySlot()), ['main_hand']);
	// After the deadline, one request per hand.
	db.prepare('DELETE FROM wishlists').run();
	db.prepare(
		"INSERT INTO wishlist_windows(id,opened_at,closes_at,opened_by) VALUES('v','2026-12-01','2026-12-02','tryt')",
	).run();
	const twice = [
		{ mano: 'P', e: 'B' },
		{ mano: 'S', e: 'B' },
	];
	assert.deepEqual(send(...twice), ['peticion', 'peticion']);
	assert.deepEqual(send(...twice), ['peticion', 'peticion']);
	assert.deepEqual(
		db
			.prepare("SELECT json_extract(payload,'$.slot') AS s FROM wishlist_requests ORDER BY s")
			.all()
			.map((r) => r.s),
		['main_hand', 'off_hand'],
	);
});

test('the boss loot inside the addon matches the raid catalogue', () => {
	const raids = JSON.parse(readFileSync(new URL('../public/catalog/raids.json', import.meta.url)));
	assert.equal(
		readFileSync(OUTPUT, 'utf8').replace(/\r/g, ''),
		buildLua(raids),
		'Ejecuta node scripts/build-dotfsync-loot.mjs y sube la versión del addon.',
	);
});

test('a loot officer relays what members without the program passed to their addon', async () => {
	const db = openDatabase(':memory:');
	for (const [id, rank] of [
		['adrios', 'loot_officer'],
		['ana', 'member'],
		['mishuko', 'member'],
	])
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, id, rank, '2026-10-01');
	for (const [id, user, name, surname] of [
		['c1', 'adrios', 'Adrios', ''],
		['c2', 'ana', 'Ana', ''],
		['c3', 'mishuko', 'Mishuko', 'Uchiha'],
	])
		db.prepare(
			'INSERT INTO characters(id,user_id,name,surname,class,role,created_at) VALUES(?,?,?,?,?,?,?)',
		).run(id, user, name, surname, 'Brujo', 'DPS distancia', '2026-10-01');
	const keys = { adrios: 'dotf_' + 'a'.repeat(40), ana: 'dotf_' + 'b'.repeat(40) };
	for (const [user, key] of Object.entries(keys))
		db.prepare(
			'INSERT INTO dotfsync_keys(user_id,key_hash,created_at,last_used_at) VALUES(?,?,?,NULL)',
		).run(user, createHash('sha256').update(key).digest('hex'), '2026-10-01');
	const server = createServer(
		createApp(
			db,
			{ APP_ORIGIN: ORIGIN, DOTFSYNC_KEY: KEY },
			{ readAsset: async () => Buffer.from(JSON.stringify(catalog)) },
		),
	);
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const url = `http://127.0.0.1:${server.address().port}/api/dotfsync`;
	const send = async (key, body) =>
		(
			await fetch(url, {
				method: 'POST',
				headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
				body: JSON.stringify(body),
			})
		).json();
	const char = (nombre, extra = {}) => ({
		nombre,
		reino: 'PvP',
		nivel: 60,
		capturado: NOW,
		...extra,
	});
	const relay = (name) => ({
		personajes: { a: char(name) },
		recibidos: {
			personajes: { m: char('Mishuko Uchiha'), x: char('Desconocido') },
			marcas: [mark({ clave: 'PvP-Mishuko Uchiha', personaje: 'Mishuko Uchiha', e: 'B' })],
		},
	});
	const stored = () =>
		JSON.parse(
			db.prepare("SELECT data FROM dotfsync_characters WHERE key='PvP-Mishuko Uchiha'").get().data,
		);
	try {
		// Mishuko once used the program: their bags and gold are on the web.
		await send(KEY, {
			personajes: {
				m: char('Mishuko Uchiha', {
					capturado: NOW - 100,
					oro: 500,
					bolsas: [{ id: 6265, nombre: 'Fragmento de alma' }],
					bolsasFecha: NOW - 100,
				}),
			},
		});
		// A plain member can't write for others.
		const no = await send(keys.ana, relay('Ana'));
		assert.deepEqual([no.saved, no.relayed, no.marcas], [['PvP-Ana'], [], []]);
		assert.equal(db.prepare('SELECT COUNT(*) AS n FROM wishlists').get().n, 0);

		const yes = await send(keys.adrios, relay('Adrios'));
		assert.deepEqual([yes.saved, yes.relayed], [['PvP-Adrios'], ['PvP-Mishuko Uchiha']]);
		assert.equal(yes.marcas[0].r, 'ok');
		const wish = db.prepare('SELECT user_id,data FROM wishlists').get();
		assert.deepEqual([wish.user_id, JSON.parse(wish.data).status], ['mishuko', 'BiS']);
		// What they did not share stays as it was.
		assert.deepEqual([stored().capturedAt, stored().copper, stored().bags.length], [NOW, 500, 1]);
		// A broken relayed list never stops the officer's own upload.
		const bad = await send(keys.adrios, {
			personajes: { a: char('Adrios') },
			recibidos: { personajes: { m: { nombre: 'x' } } },
		});
		assert.deepEqual([bad.ok, bad.relayed], [true, []]);

		const list = async (key) =>
			(
				await (
					await fetch(url + '/wishlist', { headers: { Authorization: `Bearer ${key}` } })
				).json()
			).text.split('\n')[0];
		assert.match(await list(keys.adrios), /;pasa$/);
		assert.match(await list(keys.ana), /;mia$/);
	} finally {
		server.close();
	}
});

test('el zip de CurseForge lleva todos los archivos que carga el addon', async () => {
	const { readFile, readdir } = await import('node:fs/promises');
	const raiz = new URL('../', import.meta.url);
	const leer = (ruta) => readFile(new URL(ruta, raiz), 'utf8');
	const [toc, flujo, botin] = await Promise.all([
		leer('addons/DotFSync/DotFSync.toc'),
		leer('.github/workflows/curseforge.yml'),
		leer('addons/DotFSync/Botin.lua'),
	]);
	// El zip lo hace scripts/build-dotfsync-zip.py con los .lua del .toc (lo prueba desktop/DotFSync/tests)
	assert.match(flujo, /python3 scripts\/build-dotfsync-zip\.py out/);
	for (const archivo of toc.match(/^\w+\.lua/gm).filter((f) => f !== 'Wishlist.lua'))
		assert.ok((await leer(`addons/DotFSync/${archivo}`)).length, archivo);
	const retratos = await readdir(new URL('addons/DotFSync/Media/Jefes/', raiz));
	for (const [, npc] of botin.matchAll(/npc = (\d+)/g))
		assert.ok(retratos.includes(`${npc}.tga`), npc);
});

test('the RCLootCouncil history uploads by itself, once, and only for loot ranks', async () => {
	const db = openDatabase(':memory:');
	const keys = { adrios: 'dotf_' + 'a'.repeat(40), ana: 'dotf_' + 'b'.repeat(40) };
	for (const [id, rank, name, surname] of [
		['adrios', 'loot_officer', 'Adrios', ''],
		['ana', 'member', 'Ana', 'Luz'],
	]) {
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, id, rank, '2026-10-01');
		db.prepare(
			'INSERT INTO characters(id,user_id,name,surname,class,role,created_at) VALUES(?,?,?,?,?,?,?)',
		).run(`c-${id}`, id, name, surname, 'Brujo', 'DPS distancia', '2026-10-01');
		db.prepare(
			'INSERT INTO dotfsync_keys(user_id,key_hash,created_at,last_used_at) VALUES(?,?,?,NULL)',
		).run(id, createHash('sha256').update(keys[id]).digest('hex'), '2026-10-01');
	}
	const wish = (id, item) =>
		db
			.prepare('INSERT INTO wishlists(id,user_id,data) VALUES(?,?,?)')
			.run(id, 'ana', JSON.stringify({ characterId: 'c-ana', item, status: 'BiS' }));
	wish('w1', 'Serathil');
	wish('w2', 'Deceit');
	const byHand = (id, item, date) =>
		db
			.prepare('INSERT INTO loot(id,data,created_at) VALUES(?,?,?)')
			.run(
				id,
				JSON.stringify({ item, date, recipientCharacterId: 'c-ana', recipientUserId: 'ana' }),
				date,
			);
	byHand('mano', "Master's Belt", new Date(1797546500 * 1000 + 3600e3).toISOString());
	const server = createServer(createApp(db, { APP_ORIGIN: ORIGIN, DOTFSYNC_KEY: KEY }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const send = async (key, entregas) => {
		const res = await fetch(`http://127.0.0.1:${server.address().port}/api/dotfsync/loot`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({ entregas }),
		});
		return { status: res.status, body: await res.json() };
	};
	const award = (id, jugador, objeto, respuesta, extra = {}) => ({
		id,
		jugador,
		objeto,
		respuesta,
		banda: "Onyxia's Lair-40 Player",
		jefe: 'Onyxia',
		nota: '',
		reparte: 'Adrios',
		motivo: false,
		...extra,
	});
	const history = [
		award('1797546434-3', 'Ana Luz', 'Serathil', 'Bis'),
		award('1797546440-4', 'Ana Luz', 'Deceit', 'Pass'),
		award('1797546500-5', 'Ana Luz', "Master's Belt", 'Bis'),
		award('1797546510-6', 'Ana Otra', 'Serathil', 'Bis'),
		award('1797546520-7', 'Adrios', 'Vis', 'Disenchant', { motivo: true }),
		award('roto', 'Ana Luz', 'Vis', 'Bis'),
	];
	const obtained = () =>
		db
			.prepare('SELECT id,data FROM wishlists ORDER BY id')
			.all()
			.map((r) => !!JSON.parse(r.data).obtained);
	try {
		assert.equal((await send(keys.ana, history)).status, 403);
		const first = (await send(keys.adrios, history)).body;
		assert.deepEqual(first, {
			ok: true,
			imported: 2,
			repeated: 1,
			skipped: 1,
			marked: 1,
			unknown: ['Ana Otra'],
		});
		assert.deepEqual(obtained(), [true, false]);
		// Votes and everyone's answers complete an award that was already on the web, once.
		const stored = () =>
			JSON.parse(db.prepare("SELECT data FROM loot WHERE data LIKE '%Serathil%'").get().data);
		assert.equal('rcVotes' in stored(), false);
		const voted = history.map((e, i) =>
			i
				? e
				: {
						...e,
						votos: 2,
						idObjeto: 19364,
						respuestas: [
							{ jugador: 'Aka Bigboss-PvP', respuesta: 'Major upgrade', votos: 1, nota: 'x' },
							{ jugador: 'Pop Khaos', respuesta: 'Tirada', votos: 'no' },
							{ respuesta: 'Bis' },
						],
					},
		);
		assert.deepEqual((await send(keys.adrios, voted)).body.repeated, 3);
		assert.equal(stored().rcVotes, 2);
		assert.equal(stored().itemId, 19364);
		assert.deepEqual(stored().rcAnswers, [
			{
				name: 'Aka Bigboss',
				requestType: 'Mejora mayor',
				response: 'Major upgrade',
				votes: 1,
				note: 'x',
			},
			{ name: 'Pop Khaos', requestType: '', response: 'Tirada', votes: 0, note: '' },
		]);
		await send(keys.adrios, [{ ...voted[0], votos: 5, respuestas: [] }]);
		assert.equal(stored().rcVotes, 2);
		assert.equal(stored().rcAnswers.length, 2);
		// An officer corrects the web: the next upload of the same history respects it.
		const row = db.prepare("SELECT id,data FROM loot WHERE data LIKE '%Serathil%'").get();
		db.prepare('DELETE FROM loot WHERE id=?').run(row.id);
		db.prepare(
			"INSERT INTO audit(actor_id,action,target,changes,created_at) VALUES('adrios','loot.deleted',?,?,'2026-12-18')",
		).run(row.id, JSON.stringify({ before: JSON.parse(row.data), after: null }));
		db.prepare("UPDATE wishlists SET data=json_set(data,'$.obtained',json('false'))").run();
		const again = (await send(KEY, history)).body;
		assert.deepEqual([again.imported, again.repeated, again.marked], [0, 3, 0]);
		assert.deepEqual(obtained(), [false, false]);
		// The guild's shared key also brings what is new.
		const more = [...history, award('1797546600-8', 'Ana Luz', 'Serathil', 'Bis')];
		assert.equal((await send(KEY, more)).body.imported, 1);
		assert.deepEqual(obtained(), [true, false]);
	} finally {
		server.close();
	}
});

test('an award in another game language lands on the catalogue item and its wishlist, once', () => {
	const db = openDatabase(':memory:');
	db.prepare('INSERT INTO users VALUES(?,?,?,?)').run('ana', 'ana', 'member', '2026-10-01');
	db.prepare(
		'INSERT INTO characters(id,user_id,name,surname,class,role,created_at) VALUES(?,?,?,?,?,?,?)',
	).run('c-ana', 'ana', 'Ana', 'Luz', 'Brujo', 'DPS distancia', '2026-10-01');
	for (const item of ["Nordrassil's Ward", 'Beastbreaker'])
		db.prepare('INSERT INTO wishlists(id,user_id,data) VALUES(?,?,?)').run(
			item,
			'ana',
			JSON.stringify({ characterId: 'c-ana', item, status: 'BiS' }),
		);
	const catalog = {
		raids: [
			{
				bosses: [
					{
						items: [
							{ id: 279518, name: "Nordrassil's Ward" },
							{ id: 278222, name: 'Beastbreaker' },
						],
					},
				],
			},
		],
	};
	const entrega = (id, objeto, idObjeto, respuesta = 'Bis') => ({
		id,
		jugador: 'Ana Luz-PvP',
		objeto,
		idObjeto,
		respuesta,
	});
	const send = (...entregas) =>
		importAwards(db, 'ana', cleanAwards({ entregas }), { automatic: true, catalog });
	const obtained = () =>
		db
			.prepare('SELECT data FROM wishlists ORDER BY id')
			.all()
			.map((r) => !!JSON.parse(r.data).obtained);
	const items = () =>
		db
			.prepare('SELECT data FROM loot ORDER BY rowid')
			.all()
			.map((r) => JSON.parse(r.data).item);
	// The program before 1.7.0 sent no id: the name stays as it came and nothing is marked.
	assert.equal(send(entrega('1797546434-1', 'Resguardo de Nordrassil')).marked, 0);
	assert.deepEqual([items(), obtained()], [['Resguardo de Nordrassil'], [false, false]]);
	// With the id, the stored award is put right and marked; a new one, from the start.
	const both = [
		entrega('1797546434-1', 'Resguardo de Nordrassil', 279518),
		entrega('1797546500-2', 'Rompebestias', 278222),
	];
	const second = send(...both);
	assert.deepEqual([second.imported, second.repeated, second.marked], [1, 1, 2]);
	assert.deepEqual(
		[items(), obtained()],
		[
			["Nordrassil's Ward", 'Beastbreaker'],
			[true, true],
		],
	);
	// Only once: what an officer unmarks later stays unmarked.
	db.prepare("UPDATE wishlists SET data=json_set(data,'$.obtained',json('false'))").run();
	assert.equal(send(...both).marked, 0);
	assert.deepEqual(obtained(), [false, false]);
	// What was passed on marks nothing.
	assert.equal(send(entrega('1797546600-3', 'Rompebestias', 278222, 'Pass')).marked, 0);
});

test('what Gargul handed out is stored once, whoever of the raid uploads it', () => {
	const db = openDatabase(':memory:');
	db.prepare('INSERT INTO users VALUES(?,?,?,?)').run('ana', 'ana', 'member', '2026-10-01');
	db.prepare(
		'INSERT INTO characters(id,user_id,name,surname,class,role,created_at) VALUES(?,?,?,?,?,?,?)',
	).run('c-ana', 'ana', 'Ana', 'Luz', 'Brujo', 'DPS distancia', '2026-10-01');
	db.prepare('INSERT INTO wishlists(id,user_id,data) VALUES(?,?,?)').run(
		'w',
		'ana',
		JSON.stringify({ characterId: 'c-ana', item: 'Sash', status: 'BiS' }),
	);
	const catalog = {
		raids: [
			{
				name: 'Guarida de Onyxia',
				bosses: [{ name: 'Onyxia', items: [{ id: 278548, name: 'Sash' }] }],
			},
		],
	};
	const award = (t, jugador = 'Ana Luz') => ({
		id: `${t}-278548`,
		jugador,
		objeto: 'Faja',
		idObjeto: 278548,
		banda: 'x',
		reparte: 'Adrios',
		fuente: 'gargul',
	});
	const send = (...entregas) => {
		const r = importAwards(db, 'ana', cleanAwards({ entregas }), { automatic: true, catalog });
		return [r.imported, r.repeated, r.marked];
	};
	const rows = () => db.prepare('SELECT id,data FROM loot').all();
	assert.deepEqual(send(award(1798241173), award(1798241174, 'Uno Defuera')), [1, 0, 1]);
	const d = JSON.parse(rows()[0].data);
	assert.deepEqual(
		[d.item, d.boss, d.raidTitle, d.method, d.requestType, d.reason],
		['Sash', 'Onyxia', 'Guarida de Onyxia', 'Gargul', '', 'Repartido con Gargul (Adrios).'],
	);
	// The same award from another witness, and again from the first one.
	assert.deepEqual(send(award(1798241175)), [0, 1, 0]);
	assert.deepEqual(send(award(1798241173)), [0, 1, 0]);
	// A second copy for the same character, noted by the same addon, is another award.
	assert.deepEqual(send(award(1798241173), award(1798241233)), [1, 1, 0]);
	assert.deepEqual(send(award(1798241175), award(1798241235)), [0, 2, 0]);
	// Deleted by an officer: it does not come back from anyone.
	for (const row of rows()) {
		db.prepare('DELETE FROM loot WHERE id=?').run(row.id);
		db.prepare(
			"INSERT INTO audit(actor_id,action,target,changes,created_at) VALUES('ana','loot.deleted',?,?,'2026-12-26')",
		).run(row.id, JSON.stringify({ before: JSON.parse(row.data), after: null }));
	}
	assert.deepEqual(send(award(1798241175), award(1798241235)), [0, 2, 0]);
	assert.equal(rows().length, 0);
});

test('the addon never calls the old game functions that some clients do not have', () => {
	for (const file of ['Datos', 'Marcas', 'Ventana', 'Ajustes', 'Compartir', 'Minimapa', 'Estilo']) {
		const code = readFileSync(new URL(`../addons/DotFSync/${file}.lua`, import.meta.url), 'utf8');
		const old = code.match(/(?<![.\w])(GetItemInfo|SendChatMessage|ChatEdit_InsertLink)\(/g);
		assert.equal(old, null, `${file}.lua: ${old}`);
	}
});

test('loot traded to somebody else waits for an officer, who moves it and fixes both wishlists', async () => {
	const db = openDatabase(':memory:');
	const addUser = db.prepare('INSERT INTO users VALUES(?,?,?,?)');
	const addChar = db.prepare(
		'INSERT INTO characters(id,user_id,name,surname,class,role,created_at) VALUES(?,?,?,?,?,?,?)',
	);
	for (const [id, name, surname, rank] of [
		['dots', 'Dots', 'Glad', 'raider'],
		['zeri', 'Zeríze', 'Uchiha', 'raider'],
		['tryt', 'Tryt', 'Urador', 'leader'],
	]) {
		addUser.run(id, id, rank, '2026-10-01');
		addChar.run(`c-${id}`, id, name, surname, 'Pícaro', 'DPS', '2026-10-01');
		db.prepare('INSERT INTO wishlists(id,user_id,data) VALUES(?,?,?)').run(
			`w-${id}`,
			id,
			JSON.stringify({ characterId: `c-${id}`, item: 'Casco', status: 'BiS', slot: 'head' }),
		);
	}
	const T = Math.floor(Date.now() / 1000) - 3600;
	const award = {
		id: `${T}-279032`,
		jugador: 'Dots Glad',
		objeto: 'Casco',
		idObjeto: 279032,
		banda: 'x',
		jefe: 'Onyxia',
		reparte: 'Tryt Urador',
		fuente: 'gargul',
	};
	const importIt = () =>
		importAwards(db, 'tryt', cleanAwards({ entregas: [award] }), { automatic: true });
	assert.equal(importIt().imported, 1);
	const server = createServer(createApp(db, { APP_ORIGIN: ORIGIN, DOTFSYNC_KEY: KEY }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const base = `http://127.0.0.1:${server.address().port}`;
	const char = (nombre, pases) => ({ nombre, reino: 'PvP', capturado: T, pases });
	const pase = (over) => ({
		id: 279032,
		nombre: 'Helm',
		otro: 'Zeríze Uchiha',
		dio: true,
		t: T + 300,
		...over,
	});
	const send = async (body, key = KEY) =>
		(
			await fetch(`${base}/api/dotfsync`, {
				method: 'POST',
				headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
				body: JSON.stringify(body),
			})
		).status;
	const as = (id) => {
		const s = issueSession(db, id);
		return { Cookie: `session=${s.raw}`, csrf: s.csrf };
	};
	const call = async (who, path = '', action) => {
		const res = await fetch(`${base}/api/loot/pases${path}`, {
			method: action ? 'POST' : 'GET',
			headers: {
				Cookie: who.Cookie,
				Origin: ORIGIN,
				'X-CSRF-Token': who.csrf || '',
				'Content-Type': 'application/json',
			},
			...(action ? { body: JSON.stringify({ action }) } : {}),
		});
		return { status: res.status, body: await res.json() };
	};
	const wishes = () =>
		db
			.prepare('SELECT id,data FROM wishlists ORDER BY id')
			.all()
			.map((r) => !!JSON.parse(r.data).obtained);
	const history = () =>
		db
			.prepare('SELECT data FROM loot ORDER BY rowid')
			.all()
			.map((r) => JSON.parse(r.data))
			.map((d) => `${d.recipientName}:${d.status}`);
	try {
		assert.deepEqual(wishes(), [true, false, false]);
		// The giver's addon passed it to an officer's; the receiver's own program tells it too.
		// Trades of something they never had in the history, or too late, never show.
		assert.equal(
			await send({
				personajes: {
					z: char('Zeríze Uchiha', [pase({ otro: 'Dots Glad', dio: false, t: T + 302 })]),
				},
				recibidos: {
					personajes: {
						d: char('Dots Glad', [
							pase(),
							pase({ id: 1, nombre: 'Otra cosa' }),
							pase({ otro: 'Tryt Urador', t: T - 7200 }),
							pase({ otro: 'Alguien Fuera' }),
							{ basura: true },
						]),
					},
				},
			}),
			200,
		);
		const tryt = as('tryt');
		assert.equal((await call(as('zeri'))).status, 403);
		const list = (await call(tryt)).body;
		assert.equal(list.length, 1);
		assert.deepEqual(
			[list[0].item, list[0].from, list[0].to],
			['Casco', 'Dots Glad', 'Zeríze Uchiha'],
		);
		assert.equal((await call(as('zeri'), `/${list[0].id}`, 'confirmar')).status, 403);
		assert.equal((await call(tryt, `/${list[0].id}`, 'otra')).status, 400);
		assert.equal((await call(tryt, `/${list[0].id}`, 'confirmar')).status, 200);
		assert.deepEqual(history(), ['Dots Glad:Anulado', 'Zeríze Uchiha:Asignado']);
		assert.deepEqual(wishes(), [false, false, true]);
		assert.equal((await call(tryt, `/${list[0].id}`, 'confirmar')).status, 409);
		// The same uploads again change nothing.
		assert.equal(importIt().imported, 0);
		await send({ personajes: { d: char('Dots Glad', [pase()]) } });
		assert.deepEqual((await call(tryt)).body, []);
		assert.deepEqual(wishes(), [false, false, true]);
		// Discarded: the history stays and it doesn't ask again.
		const next = pase({ otro: 'Tryt Urador', t: T + 900 });
		await send({ personajes: { z: char('Zeríze Uchiha', [next]) } });
		const again = (await call(tryt)).body;
		assert.equal(again.length, 1);
		await call(tryt, `/${again[0].id}`, 'descartar');
		await send({ personajes: { z: char('Zeríze Uchiha', [next]) } });
		assert.deepEqual((await call(tryt)).body, []);
		assert.deepEqual(history(), ['Dots Glad:Anulado', 'Zeríze Uchiha:Asignado']);
		// An officer moves it from the history itself, with nobody's addon telling it.
		const held = db.prepare('SELECT id FROM loot ORDER BY rowid DESC').get().id;
		const move = async (who, characterId, id = held) => {
			const res = await fetch(`${base}/api/loot/${id}/pasar`, {
				method: 'POST',
				headers: {
					Cookie: who.Cookie,
					Origin: ORIGIN,
					'X-CSRF-Token': who.csrf,
					'Content-Type': 'application/json',
				},
				body: JSON.stringify({ characterId }),
			});
			return res.status;
		};
		assert.equal(await move(as('zeri'), 'c-tryt'), 403);
		assert.equal(await move(tryt, 'nadie'), 400);
		assert.equal(await move(tryt, 'c-zeri'), 400);
		assert.equal(await move(tryt, 'c-tryt', 'no-existe'), 404);
		assert.equal(await move(tryt, 'c-tryt'), 200);
		assert.deepEqual(history(), [
			'Dots Glad:Anulado',
			'Zeríze Uchiha:Anulado',
			'Tryt Urador:Asignado',
		]);
		assert.deepEqual(wishes(), [false, true, false]);
		assert.equal(await move(tryt, 'c-dots'), 409);
	} finally {
		server.close();
	}
});

test('loot passed on earlier is told by hand, even without knowing to whom', async () => {
	const db = openDatabase(':memory:');
	for (const [id, name, surname, rank] of [
		['dots', 'Dots', 'Glad', 'raider'],
		['koi', 'Drieeh', 'Koi', 'raider'],
		['tryt', 'Tryt', 'Urador', 'leader'],
	]) {
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, id, rank, '2026-10-01');
		db.prepare(
			'INSERT INTO characters(id,user_id,name,surname,class,role,created_at) VALUES(?,?,?,?,?,?,?)',
		).run(`c-${id}`, id, name, surname, 'Sacerdote', 'DPS', '2026-10-01');
	}
	const now = Math.floor(Date.now() / 1000),
		T = now - 40 * 86400;
	const give = (id, who, item, at, extra = {}) =>
		db.prepare('INSERT INTO loot(id,data,created_at) VALUES(?,?,?)').run(
			id,
			JSON.stringify({
				item,
				recipientCharacterId: `c-${who}`,
				recipientName: who,
				date: new Date(at * 1000).toISOString(),
				status: 'Asignado',
				method: 'RCLootCouncil',
				...extra,
			}),
			id,
		);
	// The same gloves awarded twice in the game: first to one, minutes later to the other.
	give('gloves', 'dots', 'Manijas del último vidente', T);
	give('gloves-koi', 'koi', 'Manijas del último vidente', T + 215);
	give('wand', 'dots', 'Varita', T + 9000);
	give('robe', 'dots', 'Toga', T + 9000);
	db.prepare('INSERT INTO wishlists(id,user_id,data) VALUES(?,?,?)').run(
		'w',
		'dots',
		JSON.stringify({ characterId: 'c-dots', item: 'Varita', status: 'BiS', obtained: true }),
	);
	const server = createServer(createApp(db, { APP_ORIGIN: ORIGIN, DOTFSYNC_KEY: KEY }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const base = `http://127.0.0.1:${server.address().port}`;
	const said = (nombre, otro, botin, over) => ({
		id: 0,
		nombre,
		otro,
		dio: true,
		t: now,
		botin,
		...over,
	});
	const send = async (...pases) =>
		assert.equal(
			(
				await fetch(`${base}/api/dotfsync`, {
					method: 'POST',
					headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
					body: JSON.stringify({
						personajes: { d: { nombre: 'Dots Glad', reino: 'PvP', capturado: now, pases } },
					}),
				})
			).status,
			200,
		);
	const s = issueSession(db, 'tryt');
	const call = async (path = '', action) => {
		const res = await fetch(`${base}/api/loot/pases${path}`, {
			method: action ? 'POST' : 'GET',
			headers: {
				Cookie: `session=${s.raw}`,
				Origin: ORIGIN,
				'X-CSRF-Token': s.csrf,
				'Content-Type': 'application/json',
			},
			...(action ? { body: JSON.stringify({ action }) } : {}),
		});
		return res.json();
	};
	const status = () =>
		db
			.prepare('SELECT id,data FROM loot ORDER BY rowid')
			.all()
			.map((r) => JSON.parse(r.data))
			.map((d) => `${d.item.split(' ')[0]}:${d.recipientName}:${d.status}`);
	try {
		await send(
			said('Manijas del último vidente', 'Tryt Urador', T),
			said('Varita', '?', T + 9000),
			said('Toga', 'Tryt Urador', T + 9000),
			said('Sin fecha', 'Drieeh Koi', undefined),
			said('Nunca lo tuvo', 'Drieeh Koi', T),
			said('Varita', 'Drieeh Koi', T + 9000, { dio: false }),
		);
		// Said again with the right name: only the last one waits.
		await send(said('Manijas del último vidente', 'Drieeh Koi', T));
		const list = await call();
		const of = (item) => list.find((p) => p.item.startsWith(item));
		assert.equal(list.length, 3);
		assert.deepEqual([of('Manijas').to, of('Manijas').already], ['Drieeh Koi', true]);
		assert.deepEqual([of('Varita').to, of('Varita').already], ['', false]);
		for (const p of list) await call(`/${p.id}`, 'confirmar');
		assert.deepEqual(status(), [
			'Manijas:dots:Anulado',
			'Manijas:koi:Asignado',
			'Varita:dots:Anulado',
			'Toga:dots:Anulado',
			'Toga:Tryt Urador:Asignado',
		]);
		assert.equal(
			JSON.parse(db.prepare("SELECT data FROM wishlists WHERE id='w'").get().data).obtained,
			false,
		);
		await send(said('Manijas del último vidente', 'Drieeh Koi', T), said('Varita', '?', T + 9000));
		assert.deepEqual(await call(), []);
	} finally {
		server.close();
	}
});

test('what a character wears is marked as obtained in its wishlist, tier pieces included', async () => {
	const items = JSON.parse(readFileSync('public/catalog/raids.json', 'utf8')).raids.flatMap((r) =>
		r.bosses.flatMap((b) => b.items),
	);
	const nameOf = (id) => items.find((i) => i.id === id).name;
	const HELM = 279032, // token; 280877 is the rogue's helm it is traded for
		LEGS = 278934,
		DAGGER = 228162,
		BOOTS = 278556;
	const db = openDatabase(':memory:');
	const wish = (id, user, item, slot) =>
		db.prepare('INSERT INTO wishlists(id,user_id,data) VALUES(?,?,?)').run(
			id,
			user,
			JSON.stringify({
				characterId: `c-${user}`,
				item: nameOf(item),
				status: 'BiS',
				slot,
				obtained: false,
			}),
		);
	for (const [id, name, surname] of [
		['zeri', 'Zeríze', 'Uchiha'],
		['otra', 'Zeríze', 'Brisaveloz'],
	]) {
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, id, 'raider', '2026-10-01');
		db.prepare(
			'INSERT INTO characters(id,user_id,name,surname,class,role,created_at) VALUES(?,?,?,?,?,?,?)',
		).run(`c-${id}`, id, name, surname, 'Pícaro', 'DPS', '2026-10-01');
		wish(`helm-${id}`, id, HELM, 'head');
	}
	wish('legs', 'zeri', LEGS, 'legs');
	wish('boots', 'zeri', BOOTS, 'feet');
	wish('main', 'zeri', DAGGER, 'main_hand');
	wish('off', 'zeri', DAGGER, 'off_hand');
	const server = createServer(createApp(db, { APP_ORIGIN: ORIGIN, DOTFSYNC_KEY: KEY }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const T = Math.floor(Date.now() / 1000) - 600;
	const send = async (gear, extra = {}, relayed = false) => {
		const personajes = {
			a: {
				nombre: 'Zeríze Uchiha',
				reino: 'PvP',
				capturado: T,
				equipo: gear.map(([hueco, id]) => ({ hueco, id, nombre: 'x' })),
				bolsas: [{ id: BOOTS, nombre: 'x' }],
				...extra,
			},
		};
		const me = { nombre: 'Tryt Urador', reino: 'PvP', capturado: T };
		const res = await fetch(`http://127.0.0.1:${server.address().port}/api/dotfsync`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
			body: JSON.stringify(
				relayed ? { personajes: { me }, recibidos: { personajes } } : { personajes },
			),
		});
		assert.equal(res.status, 200);
	};
	const got = () =>
		db
			.prepare("SELECT id FROM wishlists WHERE json_extract(data,'$.obtained')=1 ORDER BY id")
			.all()
			.map((r) => r.id);
	try {
		await send([[1, 280877]], { sinPuesto: true });
		assert.deepEqual(got(), [], 'switched off in the addon');
		await send([
			[1, 280877],
			[16, DAGGER],
		]);
		// Neither what is in the bags, nor the off hand with one copy, nor the namesake.
		assert.deepEqual(got(), ['helm-zeri', 'main']);
		assert.equal(db.prepare('SELECT COUNT(*) n FROM loot').get().n, 0);
		const changes = () => db.prepare('SELECT COUNT(*) n FROM wishlist_changes').get().n;
		assert.equal(changes(), 2);
		await send([[1, 280877]]);
		assert.equal(changes(), 2, 'the same gear again changes nothing');
		assert.deepEqual(got(), ['helm-zeri', 'main'], 'taking it off does not undo it');
		await send(
			[
				[1, 280877],
				[7, LEGS],
				[16, DAGGER],
				[17, DAGGER],
			],
			{},
			true,
		);
		assert.deepEqual(got(), ['helm-zeri', 'legs', 'main', 'off'], 'relayed by an officer');
		// Set back to pending after that gear was read: it stays so until newer gear says otherwise.
		const legs = JSON.parse(db.prepare("SELECT data FROM wishlists WHERE id='legs'").get().data);
		const undone = { ...legs, obtained: false };
		db.prepare("UPDATE wishlists SET data=? WHERE id='legs'").run(JSON.stringify(undone));
		recordWishChange(db, {
			actorId: 'zeri',
			entryId: 'legs',
			ownerId: 'zeri',
			before: legs,
			after: undone,
		});
		await send([[7, LEGS]]);
		assert.deepEqual(got(), ['helm-zeri', 'main', 'off']);
		await send([[7, LEGS]], { capturado: Math.floor(Date.now() / 1000) + 5 });
		assert.deepEqual(got(), ['helm-zeri', 'legs', 'main', 'off']);
	} finally {
		server.close();
	}
});
