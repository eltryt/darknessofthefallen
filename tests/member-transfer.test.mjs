import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openDatabase } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';
import { issueSession } from '../src/auth.mjs';
import { signupFingerprint } from '../src/raid-events.mjs';

const ORIGIN = 'http://localhost:3000';
const OLD = '100000000000000001',
	NEW = '100000000000000002',
	MSG = '100000000000000009',
	GONE = '100000000000000404';

test('a member who changes Discord account keeps everything', async () => {
	const db = openDatabase(':memory:');
	const sessions = {};
	for (const [id, name, rank] of [
		['gm', 'GM', 'leader'],
		['ofi', 'Oficial', 'officer'],
		['200000000000000001', 'Otro oficial', 'officer'],
		[OLD, 'Pepe', 'raider'],
		[NEW, 'Pepe2', 'raider'],
	]) {
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, name, rank, '2026-12-01');
		sessions[id] = issueSession(db, id);
	}
	db.prepare(
		'INSERT INTO characters(id,user_id,name,class,role,is_main,created_at) VALUES(?,?,?,?,?,?,?)',
	).run('c1', OLD, 'Pepe', 'Mago', 'DPS distancia', 1, '2026-12-01');
	// The new account imported the same character again, plus another one.
	const copy = db.prepare(
		'INSERT INTO characters(id,user_id,name,class,role,is_main,created_at,external_id) VALUES(?,?,?,?,?,?,?,?)',
	);
	copy.run('c2', NEW, 'Pepe', 'Mago', 'DPS distancia', 1, '2026-12-20', 'forever-eu:1');
	copy.run('c3', NEW, 'Alter', 'Druida', 'Tanque', 0, '2026-12-20', 'forever-eu:2');
	db.prepare("UPDATE characters SET external_id='forever-eu:1' WHERE id='c1'").run();
	db.prepare('INSERT INTO wishlists VALUES(?,?,?)').run(
		'w2',
		NEW,
		'{"item":"Y","characterId":"c2"}',
	);
	db.prepare('INSERT INTO wishlists VALUES(?,?,?)').run('w1', OLD, '{"item":"X"}');
	for (const id of ['r1', 'r2'])
		db.prepare('INSERT INTO raids(id,title,starts_at) VALUES(?,?,?)').run(id, id, '2026-12-13');
	const attend = db.prepare(
		'INSERT INTO attendance(id,raid_id,user_id,character_id,status) VALUES(?,?,?,?,?)',
	);
	attend.run('a1', 'r1', OLD, 'c1', 'Asistió');
	attend.run('a2', 'r2', OLD, 'c1', 'Ausente');
	attend.run('a3', 'r2', NEW, 'c2', 'Asistió');
	db.prepare('INSERT INTO loot VALUES(?,?,?)').run(
		'l1',
		JSON.stringify({ item: 'X', recipientUserId: OLD }),
		'2026-12-14',
	);
	const start = Math.floor(Date.now() / 1000) + 86400 * 5;
	const event = (id, provider, message) => {
		const signup = { id: 1, userId: OLD, name: 'Pepe', className: 'Mago', status: 'primary' };
		const raw = JSON.stringify({
			id: message,
			title: id,
			leaderId: 'gm',
			startTime: start,
			endTime: start + 7200,
			advancedSettings: { limit: 40 },
			classes: [{ name: 'Mago', type: 'primary', limit: 40, specs: [] }],
			roles: [],
			signUps: [signup],
		});
		db.prepare(
			"INSERT INTO raid_events(id,external_id,channel_id,organizer_id,title,starts_at,state,raw,updated_at,provider) VALUES(?,?,'1','gm',?,?,'Abierta',?,?,?)",
		).run(id, message, id, new Date(start * 1000).toISOString(), raw, '2026-12-01', provider);
		if (provider === 'bot')
			db.prepare(
				"INSERT INTO raid_bot_events(event_id,message_id,channel_id,data) VALUES(?,?,'1',?)",
			).run(id, message, raw);
		db.prepare('INSERT INTO raid_character_links VALUES(?,?,?,?,?)').run(
			id,
			'1',
			OLD,
			'c1',
			signupFingerprint(signup),
		);
	};
	event('bot', 'bot', MSG);
	event('helper', 'raid-helper', '100000000000000010');

	const server = createServer(createApp(db, { APP_ORIGIN: ORIGIN }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const transfer = async (who, from, to) => {
		const s = sessions[who];
		const r = await fetch(
			`http://127.0.0.1:${server.address().port}/api/members/${from}/transfer`,
			{
				method: 'POST',
				headers: {
					Origin: ORIGIN,
					'Content-Type': 'application/json',
					Cookie: `session=${s.raw}`,
					'X-CSRF-Token': s.csrf,
				},
				body: JSON.stringify({ to }),
			},
		);
		return { status: r.status, body: await r.json() };
	};
	const one = (sql, ...args) => db.prepare(sql).get(...args);
	try {
		assert.equal((await transfer(NEW, OLD, NEW)).status, 403);
		assert.equal((await transfer('ofi', OLD, OLD)).status, 400);
		assert.equal((await transfer('ofi', OLD, 'abc')).status, 400);
		assert.equal((await transfer('ofi', OLD, GONE)).status, 404);
		assert.equal((await transfer('ofi', OLD, '200000000000000001')).status, 403);
		assert.equal(one("SELECT user_id FROM characters WHERE id='c1'").user_id, OLD);
		assert.equal(one("SELECT archived_at FROM characters WHERE id='c2'").archived_at, null);

		const done = await transfer('ofi', OLD, NEW);
		assert.equal(done.status, 200, JSON.stringify(done.body));
		assert.deepEqual(
			[done.body.characters, done.body.wishes, done.body.attendance, done.body.pending],
			[1, 1, 1, ['helper']],
		);
		const c = one("SELECT user_id,is_main,external_id FROM characters WHERE id='c1'");
		assert.deepEqual([c.user_id, c.is_main, c.external_id], [NEW, 1, 'forever-eu:1']);
		assert.equal(one("SELECT user_id FROM wishlists WHERE id='w1'").user_id, NEW);
		// The repeated character is archived and what it had goes to the one that stays.
		assert.deepEqual(done.body.merged, ['Pepe']);
		const gone = one("SELECT archived_at,is_main,external_id FROM characters WHERE id='c2'");
		assert.ok(gone.archived_at);
		assert.deepEqual([gone.is_main, gone.external_id], [0, null]);
		assert.equal(one("SELECT archived_at FROM characters WHERE id='c3'").archived_at, null);
		assert.equal(
			JSON.parse(one("SELECT data FROM wishlists WHERE id='w2'").data).characterId,
			'c1',
		);
		assert.equal(one("SELECT character_id FROM attendance WHERE id='a3'").character_id, 'c1');
		assert.equal(one("SELECT user_id FROM attendance WHERE id='a1'").user_id, NEW);
		// Both accounts had a mark for the same raid: the new one stays, nothing is deleted.
		assert.equal(one("SELECT status FROM attendance WHERE id='a3'").status, 'Asistió');
		assert.equal(one("SELECT user_id FROM attendance WHERE id='a2'").user_id, OLD);
		assert.equal(JSON.parse(one('SELECT data FROM loot').data).recipientUserId, NEW);

		// The bot's event moves, link included, and its message is queued for refresh.
		const bot = one("SELECT data,dirty FROM raid_bot_events WHERE event_id='bot'");
		assert.equal(JSON.parse(bot.data).signUps[0].userId, NEW);
		assert.equal(bot.dirty, 1);
		const raw = JSON.parse(one("SELECT raw FROM raid_events WHERE id='bot'").raw);
		assert.equal(raw.signUps[0].userId, NEW);
		const link = one("SELECT * FROM raid_character_links WHERE event_id='bot'");
		assert.deepEqual([link.user_id, link.fingerprint], [NEW, signupFingerprint(raw.signUps[0])]);
		// Raid-Helper's own list is not ours to edit.
		assert.ok(one("SELECT raw FROM raid_events WHERE id='helper'").raw.includes(OLD));

		assert.equal(one('SELECT rank FROM users WHERE id=?', OLD).rank, 'visitor');
		assert.equal(one('SELECT rank FROM users WHERE id=?', NEW).rank, 'raider');
		assert.equal(one('SELECT count(*) n FROM sessions WHERE user_id=?', OLD).n, 0);
		assert.equal(one('SELECT count(*) n FROM sessions WHERE user_id=?', NEW).n, 1);
		assert.ok(one("SELECT 1 FROM audit WHERE action='member.transferred' AND target=?", NEW));
	} finally {
		server.close();
	}
});
