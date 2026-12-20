import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openDatabase } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';
import { issueSession } from '../src/auth.mjs';
import { validateGuide } from '../src/raid-guides.mjs';

// The real guides are not in the repository (it is public): the leader uploads them.
// These tests use a made-up guide with the same shape.
const env = { APP_ORIGIN: 'http://localhost:3013' };
const id = (n) => String(1560000000000000000n + BigInt(n));
const ranks = { member: id(1), raider: id(2), loot: id(3), officer: id(4), leader: id(5) };
const roleOf = {
	member: 'member',
	raider: 'raider',
	loot: 'loot_officer',
	officer: 'officer',
	leader: 'leader',
};
const sample = (over = {}) => ({
	id: 'jefe-de-prueba',
	raid: 'hyjal',
	order: 2,
	name: 'Jefe de prueba',
	npc: 123456,
	summary: 'Un jefe inventado para los tests.',
	intro: 'Texto de introducción.',
	facts: [['Fases', 'Una']],
	quick: { all: ['Separados.'], tank: ['Cambio de tanque.'] },
	map: {
		room: 'ellipse',
		labels: [{ x: 50, y: 4, text: 'Norte' }],
		steps: [
			{ title: 'Paso', text: 'Qué pasa.', tokens: [{ id: 'boss', kind: 'boss', x: 50, y: 20 }] },
			{
				title: 'Otro',
				text: 'Y luego.',
				call: '¡Ya!',
				tokens: [{ id: 'cone', kind: 'cone', x: 50, y: 20, a: -90, r: 14, spread: 40 }],
			},
		],
	},
	abilities: [{ name: 'Golpe', kind: 'tank', text: 'Pega.', roles: { tank: ['Aguanta.'] } }],
	pull: ['Comida.'],
	sources: [{ name: 'Method', url: 'https://www.method.gg/wow-forever/raids' }],
	...over,
});
const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(64, 1)]).toString('base64');

async function fixture() {
	const db = openDatabase(':memory:'),
		now = new Date().toISOString();
	const sessions = {};
	for (const [who, user] of Object.entries(ranks)) {
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(user, who, roleOf[who], now);
		sessions[who] = issueSession(db, user);
	}
	const reads = [];
	const readAsset = async (file) => {
		reads.push(file);
		throw Object.assign(new Error('missing'), { code: 'ENOENT' });
	};
	const server = createServer(createApp(db, env, { readAsset }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const address = `http://127.0.0.1:${server.address().port}`;
	const request = (path, who, method = 'GET', body) => {
		const s = sessions[who];
		return fetch(address + path, {
			method,
			headers: {
				Origin: env.APP_ORIGIN,
				'Content-Type': 'application/json',
				...(s ? { Cookie: 'session=' + s.raw, 'X-CSRF-Token': s.csrf } : {}),
			},
			...(body ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
		});
	};
	return {
		db,
		reads,
		request,
		sessions,
		address,
		close: async () => {
			await new Promise((r) => server.close(r));
			db.close();
		},
	};
}

test('raid guides: only the leader uploads, only raiders and up read', async () => {
	const f = await fixture();
	try {
		const put = (who, body = { guide: sample(), audio: mp3, audioLength: '30 s' }) =>
			f.request('/api/raid-guides/jefe-de-prueba', who, 'PUT', body);
		assert.equal((await put()).status, 401);
		for (const who of ['member', 'raider', 'loot', 'officer'])
			assert.equal((await put(who)).status, 403, who);
		assert.equal(f.db.prepare('SELECT COUNT(*) n FROM raid_guides').get().n, 0);
		const r = await put('leader');
		assert.equal(r.status, 200);
		assert.deepEqual(await r.json(), { ok: true, id: 'jefe-de-prueba', audio: true });
		assert.equal(
			f.db.prepare("SELECT action FROM audit WHERE target='jefe-de-prueba'").get().action,
			'guide.create',
		);

		assert.equal((await f.request('/api/raid-guides')).status, 401);
		assert.equal((await f.request('/api/raid-guides/jefe-de-prueba', 'member')).status, 403);
		for (const who of ['raider', 'loot', 'officer', 'leader']) {
			const index = await f.request('/api/raid-guides', who);
			assert.equal(index.status, 200, who);
			const { raids, canManage } = await index.json();
			assert.equal(canManage, who === 'leader');
			assert.deepEqual(
				raids.map((x) => x.id),
				['onyxia', 'hyjal', 'barrow'],
			);
			const [boss] = raids[1].bosses;
			assert.equal(boss.name, 'Jefe de prueba');
			assert.equal(boss.audio, true);
			assert.equal(boss.abilities, undefined, 'the index carries no guide text');
		}
		const { guide } = await (await f.request('/api/raid-guides/jefe-de-prueba', 'raider')).json();
		assert.equal(guide.raidName, 'Cima Hyjal');
		assert.equal(guide.audioLength, '30 s');
		assert.equal(guide.abilities[0].name, 'Golpe');
		assert.equal((await f.request('/api/raid-guides/no-existe', 'raider')).status, 404);

		// Re-uploading without audio keeps the audio already stored.
		assert.equal((await put('leader', { guide: sample({ summary: 'Nuevo.' }) })).status, 200);
		const again = await (await f.request('/api/raid-guides', 'raider')).json();
		assert.equal(again.raids[1].bosses[0].summary, 'Nuevo.');
		assert.equal(again.raids[1].bosses[0].audio, true);
	} finally {
		await f.close();
	}
});

test('raid guides: the audio comes from the database after the rank check', async () => {
	const f = await fixture();
	try {
		await f.request('/api/raid-guides/jefe-de-prueba', 'leader', 'PUT', {
			guide: sample(),
			audio: mp3,
		});
		const path = '/api/raid-guides/jefe-de-prueba/audio';
		assert.equal((await f.request(path)).status, 401);
		assert.equal((await f.request(path, 'member')).status, 403);
		const r = await f.request(path, 'raider');
		assert.equal(r.status, 200);
		assert.equal(r.headers.get('content-type'), 'audio/mpeg');
		assert.match(r.headers.get('cache-control'), /private/);
		assert.deepEqual(Buffer.from(await r.arrayBuffer()), Buffer.from(mp3, 'base64'));
		assert.equal(r.headers.get('accept-ranges'), 'bytes');
		// The player asks for a byte range to jump to the step a raider picks.
		const s = f.sessions.raider;
		const part = await fetch(f.address + path, {
			headers: { Cookie: 'session=' + s.raw, Range: 'bytes=3-9' },
		});
		assert.equal(part.status, 206);
		assert.equal(
			part.headers.get('content-range'),
			`bytes 3-9/${Buffer.from(mp3, 'base64').length}`,
		);
		assert.deepEqual(
			Buffer.from(await part.arrayBuffer()),
			Buffer.from(mp3, 'base64').subarray(3, 10),
		);
		const past = await fetch(f.address + path, {
			headers: { Cookie: 'session=' + s.raw, Range: 'bytes=9999-' },
		});
		assert.equal(past.status, 416);
		const direct = await f.request('/guias-audio/jefe-de-prueba.mp3', 'raider');
		assert.notEqual(direct.headers.get('content-type'), 'audio/mpeg');
	} finally {
		await f.close();
	}
});

test('raid guides: uploads are checked before they are stored', async () => {
	const f = await fixture();
	try {
		const put = (body, path = '/api/raid-guides/jefe-de-prueba') =>
			f.request(path, 'leader', 'PUT', body);
		assert.equal((await put({ guide: sample() }, '/api/raid-guides/otro')).status, 400);
		assert.equal((await put({ guide: sample({ raid: 'naxx' }) })).status, 400);
		assert.equal((await put({ guide: sample(), audio: 'no es audio' })).status, 400);
		const notMp3 = Buffer.from('<html>').toString('base64');
		assert.equal((await put({ guide: sample(), audio: notMp3 })).status, 400);
		const bad = sample();
		bad.map.steps[0].tokens[0].kind = 'script';
		assert.equal((await put({ guide: bad })).status, 400);
		const js = sample({ sources: [{ name: 'X', url: 'javascript:alert(1)' }] });
		assert.equal((await put({ guide: js })).status, 400);
		const huge = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(1_600_000)]).toString('base64');
		assert.equal((await put({ guide: sample(), audio: huge })).status, 413);
		assert.equal(f.db.prepare('SELECT COUNT(*) n FROM raid_guides').get().n, 0);
	} finally {
		await f.close();
	}
});

test('raid guides: validation keeps only the known fields', () => {
	const guide = validateGuide({ ...sample(), extra: '<script>', audio: true });
	assert.equal(guide.extra, undefined);
	assert.equal(guide.audio, undefined);
	assert.throws(() => validateGuide(sample({ npc: '1" onerror="x' })));
	assert.throws(() => validateGuide(sample({ name: '' })));
});

test('a guide keeps its narration: when each sentence starts and which map step it explains', () => {
	const narration = [
		{ at: 0, text: 'Empieza.', step: 0 },
		{ at: 4.5, text: 'Y luego.', step: 1 },
	];
	assert.deepEqual(validateGuide(sample({ narration })).narration, narration);
	assert.deepEqual(validateGuide(sample()).narration, []);
	assert.throws(
		() => validateGuide(sample({ narration: [{ at: 1, text: 'Fuera.', step: 5 }] })),
		/narración/,
	);
	assert.throws(
		() => validateGuide(sample({ narration: [{ at: -1, text: 'Antes.', step: 0 }] })),
		/narración/,
	);
});

test('a guide keeps its 3D walkthrough, checked field by field', () => {
	const walk = {
		arena: { radius: 30, theme: 'hyjal' },
		actors: [
			{ id: 'boss', kind: 'boss', x: 0, y: -6, face: -90 },
			{ id: 'A', kind: 'tank', x: 0, y: -12, label: 'MT' },
			{ id: 't0', kind: 'add', x: -27, y: 6, from: 20, until: 40 },
			{ id: 'Ba', kind: 'boss', x: 14, y: -12, face: 0, name: 'Basaltus', shape: 'rock', from: 30 },
			{ id: 'V', kind: 'boss', x: 0, y: -10, name: 'Vaelorian', npc: 250081 },
			{ id: 's0', kind: 'add', x: -24, y: 16, shape: 'soldier' },
		],
		steps: [{ at: 0, title: 'Colocación' }],
		lines: [{ at: 0, end: 6.2, text: 'El tanque gira al jefe.' }],
		cams: [{ at: 0, x: 0, y: -4, dist: 40, tilt: 55, yaw: 0, dur: 2 }],
		moves: [{ at: 1, id: 'A', x: 0, y: -14, dur: 1.5 }],
		fx: [
			{ at: 2, until: 4, kind: 'cone', id: 'boss', a: -90, r: 15, spread: 90, tone: 'danger' },
			{ at: 3, until: 5, kind: 'beam', from: 'A', to: 'boss', tone: 'info' },
			{ at: 3, until: 5, kind: 'path', from: [0, 0], to: [10, -10] },
			{ at: 4, until: 6, kind: 'tag', x: 0, y: 30, text: '10 m entre cada uno', tone: 'safe' },
		],
	};
	assert.deepEqual(validateGuide(sample({ walk })).walk, walk);
	assert.equal(validateGuide(sample()).walk, undefined);
	const broken = (patch) => () => validateGuide(sample({ walk: { ...walk, ...patch } }));
	assert.throws(broken({ moves: [{ at: 1, id: 'nadie', x: 0, y: 0 }] }), /recorrido 3D/);
	assert.throws(broken({ fx: [{ at: 4, until: 2, kind: 'ring', r: 5 }] }), /recorrido 3D/);
	assert.throws(broken({ fx: [{ at: 1, until: 2, kind: 'script' }] }), /recorrido 3D/);
	assert.throws(
		broken({ actors: [...walk.actors, { id: 'A', kind: 'melee', x: 0, y: 0 }] }),
		/recorrido 3D/,
	);
	assert.throws(broken({ lines: [] }), /recorrido 3D/);
	assert.throws(
		broken({ actors: [{ id: 'x', kind: 'boss', x: 0, y: 0, shape: 'dragon' }] }),
		/recorrido 3D/,
	);
	const extra = validateGuide(
		sample({
			walk: { ...walk, actors: [{ ...walk.actors[0], onclick: 'x' }, ...walk.actors.slice(1)] },
		}),
	);
	assert.equal('onclick' in extra.walk.actors[0], false);
});

test('raid guides: the real room of a walkthrough is its own upload, read after the rank check', async () => {
	const f = await fixture();
	const b64 = (T, values) => Buffer.from(new T(values).buffer).toString('base64');
	const room = {
		v: 1,
		R: 40,
		ground: {
			p: b64(Int16Array, [0, 0, 0, 100, 0, 0, 0, 0, 100]),
			i: { b: 16, d: b64(Uint16Array, [0, 1, 2, 0]) },
			tex: 'data:image/webp;base64,UklGRg==',
		},
		meshes: [
			{
				t: 0,
				a: 1,
				p: b64(Int16Array, [0, 0, 0, 1, 1, 1, 2, 0, 2]),
				u: b64(Int16Array, [0, 0, 1000, 0, 0, 1000]),
				i: { b: 16, d: b64(Uint16Array, [0, 1, 2, 0]) },
				extra: 'fuera',
			},
		],
		tex: ['data:image/webp;base64,UklGRg=='],
	};
	try {
		const path = '/api/raid-guides/jefe-de-prueba/room';
		// Only after its guide, and only the leader.
		assert.equal((await f.request(path, 'leader', 'PUT', { room })).status, 404);
		await f.request('/api/raid-guides/jefe-de-prueba', 'leader', 'PUT', { guide: sample() });
		let guide = (await (await f.request('/api/raid-guides/jefe-de-prueba', 'raider')).json()).guide;
		assert.equal(guide.room, false);
		assert.equal((await f.request(path, 'officer', 'PUT', { room })).status, 403);
		assert.equal((await f.request(path, 'leader', 'PUT', { room: { ...room, v: 2 } })).status, 400);
		const bad = { ...room, tex: ['https://example.com/x.webp'] };
		assert.equal((await f.request(path, 'leader', 'PUT', { room: bad })).status, 400);
		assert.equal((await f.request(path, 'leader', 'PUT', { room })).status, 200);
		guide = (await (await f.request('/api/raid-guides/jefe-de-prueba', 'raider')).json()).guide;
		assert.equal(guide.room, true);
		assert.equal((await f.request(path)).status, 401);
		assert.equal((await f.request(path, 'member')).status, 403);
		const got = (await (await f.request(path, 'raider')).json()).room;
		assert.equal(got.meshes[0].extra, undefined);
		assert.deepEqual(got.ground, room.ground);
	} finally {
		await f.close();
	}
});

test('the boss model is a .glb the leader uploads with its guide and raiders download', async () => {
	const f = await fixture();
	// The smallest valid header: «glTF», version 2, the file's length.
	const header = Buffer.alloc(12);
	header.write('glTF', 0, 'latin1');
	header.writeUInt32LE(2, 4);
	header.writeUInt32LE(12, 8);
	const glb = header.toString('base64');
	try {
		const path = '/api/raid-guides/jefe-de-prueba/model/boss';
		assert.equal((await f.request(path, 'leader', 'PUT', { glb })).status, 404);
		await f.request('/api/raid-guides/jefe-de-prueba', 'leader', 'PUT', { guide: sample() });
		let guide = (await (await f.request('/api/raid-guides/jefe-de-prueba', 'raider')).json()).guide;
		assert.deepEqual(guide.models, {});
		assert.equal((await f.request(path, 'officer', 'PUT', { glb })).status, 403);
		const notGlb = Buffer.from('no es un modelo').toString('base64');
		assert.equal((await f.request(path, 'leader', 'PUT', { glb: notGlb })).status, 400);
		assert.equal((await f.request(path, 'leader', 'PUT', { glb, height: 99 })).status, 400);
		assert.equal((await f.request(path, 'leader', 'PUT', { glb, height: 9, yaw: 15 })).status, 200);
		guide = (await (await f.request('/api/raid-guides/jefe-de-prueba', 'raider')).json()).guide;
		assert.equal(guide.models.boss.height, 9);
		assert.equal(guide.models.boss.yaw, 15);
		assert.ok(guide.models.boss.v);
		assert.equal((await f.request(path)).status, 401);
		assert.equal((await f.request(path, 'member')).status, 403);
		const res = await f.request(path, 'raider');
		assert.equal(res.headers.get('content-type'), 'model/gltf-binary');
		assert.deepEqual(Buffer.from(await res.arrayBuffer()), header);
		assert.equal(
			(await f.request('/api/raid-guides/jefe-de-prueba/model/otro', 'raider')).status,
			404,
		);
	} finally {
		await f.close();
	}
});

test('raid guides: each boss of a fight finds its model by its name', async () => {
	globalThis.matchMedia ??= () => ({ matches: false });
	const { modelName } = await import('../public/guide-walk.js');
	assert.equal(modelName('Broodweaver Arrax'), 'broodweaver-arrax');
	assert.equal(modelName("Del'lynar"), 'dellynar');
	assert.equal(modelName('Avatar of Vengeance'), 'avatar-of-vengeance');
	assert.equal(modelName(), '');
	// The name it gives is one the server takes for a model.
	assert.match(modelName('The Wild King'), /^[a-z0-9-]{1,32}$/);
});
