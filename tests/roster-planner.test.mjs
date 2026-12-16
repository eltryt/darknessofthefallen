import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openDatabase } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';
import { issueSession } from '../src/auth.mjs';

const ORIGIN = 'http://localhost:3000';
const empty = () => Array(20).fill(null);
async function fixture() {
	const db = openDatabase(':memory:'),
		sessions = {};
	for (const [id, name, rank] of [
		['gm', 'GM', 'leader'],
		['off', 'Oficial', 'officer'],
		['ana', 'Ana', 'raider'],
		['leo', 'Leo', 'raider'],
		['vis', 'Visita', 'visitor'],
	]) {
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, name, rank, '2026-12-01');
		sessions[id] = issueSession(db, id);
	}
	db.exec(`INSERT INTO characters(id,user_id,name,class,role,is_main,created_at) VALUES
		('a1','ana','Anaroca','Guerrero','Tanque',1,'2026-12-01'),
		('a2','ana','Analter','Mago','DPS distancia',0,'2026-12-01'),
		('l1','leo','Leoluz','Paladín','Sanador',1,'2026-12-01'),
		('v1','vis','Visitante','Pícaro','DPS melee',1,'2026-12-01');`);
	const server = createServer(createApp(db, { APP_ORIGIN: ORIGIN }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const call = async (who, method = 'GET', value, path = '/api/roster-planner') => {
		const s = sessions[who];
		const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
			method,
			headers: {
				Origin: ORIGIN,
				'Content-Type': 'application/json',
				Cookie: `session=${s.raw}`,
				'X-CSRF-Token': s.csrf,
			},
			...(value === undefined ? {} : { body: JSON.stringify(value) }),
		});
		return { status: r.status, body: await r.json() };
	};
	return { db, call, close: () => new Promise((r) => server.close(r)) };
}

test('the GM and the officers open the roster simulator, nobody else', async () => {
	const f = await fixture();
	try {
		assert.equal((await f.call('off')).status, 200);
		assert.equal((await f.call('ana')).status, 403);
		const r = await f.call('gm');
		assert.equal(r.status, 200);
		// Mains of members only: no alts, no visitors.
		assert.deepEqual(
			r.body.players.map((p) => p.id),
			['a1', 'l1'],
		);
		// A visitor counts once they are on the «Lista de Raiders» (added from the armory).
		f.db
			.prepare(
				"INSERT INTO raid_events(id,external_id,channel_id,organizer_id,title,starts_at,state,raw,updated_at) VALUES('lr','900','ch','gm','Lista de Raiders','2030-01-01T22:00:00Z','Abierta',?,'2026-12-01')",
			)
			.run(
				JSON.stringify({
					classes: [{ name: 'Pícaro', type: 'primary', specs: [] }],
					signUps: [
						{ id: 1, userId: 'vis', name: 'Visitante', className: 'Pícaro', status: 'primary' },
					],
				}),
			);
		assert.deepEqual(
			(await f.call('gm')).body.players.map((p) => p.id),
			['a1', 'l1', 'v1'],
		);
		assert.deepEqual(
			r.body.plan.rosters.map((x) => [x.name, x.slots.length]),
			[
				['Roster 1', 20],
				['Roster 2', 20],
				['Raid de 40', 40],
			],
		);
	} finally {
		await f.close();
	}
});

test('the GM saves two rosters and the same person may be in both', async () => {
	const f = await fixture();
	try {
		const one = empty(),
			two = empty();
		one[0] = 'a1';
		one[1] = 'l1';
		two[0] = 'a1';
		const saved = await f.call('gm', 'PUT', {
			rosters: [
				{ name: 'Zul', slots: one },
				{ name: '', slots: two },
			],
		});
		assert.equal(saved.status, 200);
		const r = await f.call('gm');
		assert.deepEqual(
			r.body.plan.rosters.map((x) => [x.name, x.slots.filter(Boolean)]),
			[
				['Zul', ['a1', 'l1']],
				['Roster 2', ['a1']],
				['Raid de 40', []],
			],
		);
		assert.ok(r.body.plan.updatedAt);
		// Nobody else may change it.
		assert.equal((await f.call('ana', 'PUT', { rosters: [] })).status, 403);
	} finally {
		await f.close();
	}
});

test('the simulator refuses alts, repeated players and wrong sizes', async () => {
	const f = await fixture();
	try {
		const bad = async (rosters) => (await f.call('gm', 'PUT', { rosters })).status;
		const withIds = (...ids) => ids.concat(Array(20 - ids.length).fill(null));
		assert.equal(await bad([{ slots: withIds('a2') }, { slots: empty() }]), 400);
		assert.equal(await bad([{ slots: withIds('a1', 'a1') }, { slots: empty() }]), 400);
		assert.equal(await bad([{ slots: withIds('v1') }, { slots: empty() }]), 400);
		assert.equal(await bad([{ slots: Array(21).fill(null) }, { slots: empty() }]), 400);
		assert.equal(await bad([{ slots: empty() }]), 400);
	} finally {
		await f.close();
	}
});

test('characters archived after saving leave an empty slot', async () => {
	const f = await fixture();
	try {
		const one = empty();
		one[0] = 'a1';
		one[1] = 'l1';
		await f.call('gm', 'PUT', { rosters: [{ slots: one }, { slots: empty() }] });
		f.db.prepare("UPDATE characters SET archived_at='2026-12-02' WHERE id='l1'").run();
		const r = await f.call('gm');
		assert.deepEqual(r.body.plan.rosters[0].slots.filter(Boolean), ['a1']);
	} finally {
		await f.close();
	}
});

test('the GM changes the role and spec of any member, nobody else can', async () => {
	const f = await fixture();
	const role = (who, value) => f.call(who, 'PATCH', value, '/api/roster/l1/role');
	try {
		assert.equal((await role('off', { role: 'Tanque', spec: 'protection' })).status, 403);
		assert.equal((await role('leo', { role: 'Tanque', spec: 'protection' })).status, 403);
		assert.equal((await role('gm', { role: 'Tanque', spec: 'feral' })).status, 400);
		assert.equal((await role('gm', { role: 'Bardo', spec: '' })).status, 400);
		const r = await role('gm', { role: 'Tanque', spec: 'protection' });
		assert.equal(r.status, 200);
		assert.deepEqual(
			{ ...f.db.prepare("SELECT role,spec FROM characters WHERE id='l1'").get() },
			{ role: 'Tanque', spec: 'protection' },
		);
		const log = f.db.prepare("SELECT action,actor_id FROM audit WHERE target='l1'").get();
		assert.equal(log.action, 'character.role');
		assert.equal(
			(await f.call('gm', 'PATCH', { role: 'Tanque' }, '/api/roster/nadie/role')).status,
			404,
		);
	} finally {
		await f.close();
	}
});

test('each roster keeps a bench; nobody is a starter and a substitute of the same roster', async () => {
	const f = await fixture();
	try {
		const slots = empty(),
			bench = Array(10).fill(null),
			twoBench = Array(10).fill(null);
		slots[0] = 'a1';
		bench[0] = 'l1';
		twoBench[0] = 'a1';
		const ok = await f.call('gm', 'PUT', {
			rosters: [
				{ name: 'A', slots, bench },
				{ name: 'B', slots: empty(), bench: twoBench },
			],
		});
		assert.equal(ok.status, 200);
		const r = await f.call('gm');
		assert.deepEqual(
			r.body.plan.rosters.map((x) => [x.slots.filter(Boolean), x.bench.filter(Boolean)]),
			[
				[['a1'], ['l1']],
				[[], ['a1']],
				[[], []],
			],
		);
		// Starter and substitute in the same roster, or a bench of the wrong size: refused.
		const clash = Array(10).fill(null);
		clash[0] = 'a1';
		const bad = async (b) =>
			(
				await f.call('gm', 'PUT', {
					rosters: [
						{ slots, bench: b },
						{ slots: empty(), bench: Array(10).fill(null) },
					],
				})
			).status;
		assert.equal(await bad(clash), 400);
		assert.equal(await bad(Array(11).fill(null)), 400);
		// A plan sent without benches (saved before they existed) still saves, benches empty.
		const old = await f.call('gm', 'PUT', {
			rosters: [{ slots }, { slots: empty() }],
		});
		assert.equal(old.status, 200);
		assert.deepEqual(old.body.plan.rosters[0].bench, Array(10).fill(null));
	} finally {
		await f.close();
	}
});

test('the GM lets a member open the simulator; only the GM changes who', async () => {
	const f = await fixture();
	try {
		assert.equal((await f.call('ana')).status, 403);
		// Officers open it by rank (and send call-ups from it), without being on the list.
		const off = await f.call('off');
		assert.equal(off.status, 200);
		assert.equal(off.body.canCallup, true);
		assert.equal(off.body.access, undefined);
		// Only the GM sees and changes the access list; officers are not offered on it.
		const gm = await f.call('gm');
		assert.deepEqual(gm.body.access, []);
		assert.ok(gm.body.candidates.some((u) => u.id === 'ana'));
		assert.ok(!gm.body.candidates.some((u) => u.id === 'off'));
		assert.equal(
			(await f.call('off', 'PUT', { access: ['off'] }, '/api/roster-planner/access')).status,
			403,
		);
		const r = await f.call(
			'gm',
			'PUT',
			{ access: ['ana', 'vis', 'gm'] },
			'/api/roster-planner/access',
		);
		// Visitors and the GM themself are not on the list.
		assert.deepEqual(r.body.access, ['ana']);
		const me = await f.call('ana', 'GET', undefined, '/api/me');
		assert.ok(me.body.permissions.includes('planner.manage'));
		assert.ok(!me.body.permissions.includes('character.role'));
		const ana = await f.call('ana');
		assert.equal(ana.status, 200);
		assert.equal(ana.body.canEditRoles, false);
		assert.equal(ana.body.access, undefined);
		// She edits the shared plan; saving keeps the access list.
		const plan = ana.body.plan;
		plan.rosters[0].slots[0] = 'l1';
		assert.equal((await f.call('ana', 'PUT', plan)).status, 200);
		assert.deepEqual((await f.call('gm')).body.access, ['ana']);
		assert.equal((await f.call('gm')).body.plan.rosters[0].slots[0], 'l1');
		assert.equal(
			(await f.call('ana', 'PUT', { access: [] }, '/api/roster-planner/access')).status,
			403,
		);
		// Taken away again.
		await f.call('gm', 'PUT', { access: [] }, '/api/roster-planner/access');
		assert.equal((await f.call('ana')).status, 403);
		assert.ok(f.db.prepare("SELECT 1 FROM audit WHERE action='planner.access'").get());
	} finally {
		await f.close();
	}
});

test('rosters are kept by name in «Guardados», survive edits and are archived, not erased', async () => {
	const f = await fixture();
	try {
		const one = empty();
		one[0] = 'a1';
		one[1] = 'l1';
		const plan = (slots) => ({
			rosters: [
				{ name: 'Hyjal', slots },
				{ name: '', slots: empty() },
			],
		});
		assert.equal((await f.call('gm', 'PUT', plan(one))).status, 200);
		const path = '/api/roster-planner/saved';
		// An empty roster is not kept; only those who open the simulator keep rosters.
		assert.equal((await f.call('gm', 'POST', { roster: 1 }, path)).status, 400);
		assert.equal((await f.call('ana', 'POST', { roster: 0 }, path)).status, 403);
		const kept = await f.call('gm', 'POST', { roster: 0, name: 'Hyjal miércoles' }, path);
		assert.equal(kept.status, 201);
		assert.deepEqual(
			kept.body.saved.map((s) => [s.name, s.slots.filter(Boolean), s.savedBy]),
			[['Hyjal miércoles', ['a1', 'l1'], 'GM']],
		);
		// Changing the board, or who may open it, keeps the saved rosters.
		assert.equal((await f.call('gm', 'PUT', plan(empty()))).status, 200);
		await f.call('gm', 'PUT', { access: ['ana'] }, '/api/roster-planner/access');
		const r = await f.call('gm');
		assert.deepEqual(r.body.plan.rosters[0].slots.filter(Boolean), []);
		assert.equal(r.body.saved.length, 1);
		// Archived: gone from the list, still stored.
		const id = r.body.saved[0].id;
		assert.deepEqual((await f.call('gm', 'DELETE', {}, `${path}/${id}`)).body.saved, []);
		assert.equal((await f.call('gm', 'DELETE', {}, `${path}/${id}`)).status, 404);
		const data = JSON.parse(f.db.prepare('SELECT data FROM roster_plans').get().data);
		assert.deepEqual(
			data.saved.map((s) => [s.name, s.archived]),
			[['Hyjal miércoles', true]],
		);
	} finally {
		await f.close();
	}
});

test('the raid of 40 is a third roster, kept when an older page saves only the two of 20', async () => {
	const f = await fixture();
	try {
		const forty = Array(40).fill(null);
		forty[0] = 'a1';
		forty[39] = 'l1';
		const put = (rosters) => f.call('gm', 'PUT', { rosters });
		assert.equal(
			(await put([{ slots: empty() }, { slots: empty() }, { name: 'Onyxia', slots: forty }]))
				.status,
			200,
		);
		// A page opened before this change sends two rosters: the raid of 40 stays.
		const one = empty();
		one[0] = 'a1';
		assert.equal((await put([{ slots: one }, { slots: empty() }])).status, 200);
		const r = await f.call('gm');
		assert.deepEqual(
			r.body.plan.rosters.map((x) => [x.name, x.slots.filter(Boolean), x.slots.length]),
			[
				['Roster 1', ['a1'], 20],
				['Roster 2', [], 20],
				['Onyxia', ['a1', 'l1'], 40],
			],
		);
		// 40 slots in the third, no more and no fewer.
		assert.equal(
			(await put([{ slots: empty() }, { slots: empty() }, { slots: empty() }])).status,
			400,
		);
		// Kept in «Guardados» with its size.
		const saved = await f.call(
			'gm',
			'POST',
			{ roster: 2, name: 'Ony' },
			'/api/roster-planner/saved',
		);
		assert.equal(saved.status, 201);
		assert.deepEqual(
			saved.body.saved.map((x) => [x.name, x.size, x.slots.length]),
			[['Ony', 40, 40]],
		);
	} finally {
		await f.close();
	}
});
