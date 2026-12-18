import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openDatabase } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';
import { issueSession } from '../src/auth.mjs';

const ORIGIN = 'http://localhost:3000';

test('officers remove lower ranks: characters archived, visitor rank, sessions closed', async () => {
	const db = openDatabase(':memory:');
	const sessions = {};
	for (const [id, rank] of [
		['gm', 'leader'],
		['ofi', 'officer'],
		['ofi2', 'officer'],
		['raider', 'raider'],
		['ana', 'member'],
	]) {
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, 'Jugador ' + id, rank, '2026-10-01');
		sessions[id] = issueSession(db, id);
	}
	for (const [id, owner, main] of [
		['c1', 'raider', 1],
		['c2', 'raider', 0],
		['c3', 'ana', 1],
	])
		db.prepare(
			'INSERT INTO characters(id,user_id,name,class,role,is_main,created_at) VALUES(?,?,?,?,?,?,?)',
		).run(id, owner, 'Pj' + id, 'Mago', 'DPS distancia', main, '2026-10-01');
	db.prepare('INSERT INTO council_members VALUES(?,1,?)').run('raider', '2026-10-01');
	const server = createServer(createApp(db, { APP_ORIGIN: ORIGIN }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const remove = async (who, target) => {
		const s = sessions[who];
		const r = await fetch(
			`http://127.0.0.1:${server.address().port}/api/members/${target}/remove`,
			{
				method: 'POST',
				headers: {
					Origin: ORIGIN,
					'Content-Type': 'application/json',
					Cookie: `session=${s.raw}`,
					'X-CSRF-Token': s.csrf,
				},
				body: '{}',
			},
		);
		return { status: r.status, body: await r.json() };
	};
	try {
		assert.equal((await remove('ana', 'raider')).status, 403);
		assert.equal((await remove('ofi', 'ofi')).status, 400);
		assert.equal((await remove('ofi', 'ofi2')).status, 403);
		assert.equal((await remove('ofi', 'gm')).status, 403);
		const done = await remove('ofi', 'raider');
		assert.equal(done.status, 200);
		assert.deepEqual([done.body.archived, done.body.sessions], [2, 1]);
		assert.equal(db.prepare('SELECT rank FROM users WHERE id=?').get('raider').rank, 'visitor');
		assert.equal(
			db
				.prepare('SELECT COUNT(*) n FROM characters WHERE user_id=? AND archived_at IS NULL')
				.get('raider').n,
			0,
		);
		assert.equal(
			db.prepare('SELECT active FROM council_members WHERE user_id=?').get('raider').active,
			0,
		);
		// Other members are untouched and the action is audited.
		assert.equal(db.prepare('SELECT rank FROM users WHERE id=?').get('ana').rank, 'member');
		assert.ok(
			db.prepare("SELECT 1 FROM audit WHERE action='member.removed' AND target='raider'").get(),
		);
		assert.equal((await remove('gm', 'ofi2')).status, 200);
	} finally {
		server.close();
	}
});
