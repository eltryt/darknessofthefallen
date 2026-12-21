import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openDatabase } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';
import { issueSession } from '../src/auth.mjs';
import { cleanUpload } from '../src/dotfsync-api.mjs';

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

test('without the secret the upload endpoint does not exist', async () => {
	const db = openDatabase(':memory:');
	const server = createServer(createApp(db, { APP_ORIGIN: ORIGIN }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	try {
		const r = await fetch(`http://127.0.0.1:${server.address().port}/api/dotfsync`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
			body: '{}',
		});
		assert.equal(r.status, 404);
	} finally {
		server.close();
	}
});
