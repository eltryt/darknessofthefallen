import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openDatabase } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';
import { issueSession } from '../src/auth.mjs';
import { deliverCallups, callupMessage } from '../src/raid-lineup.mjs';
import { deliverLineupPosts, nextLineupPostAt } from '../src/lineup-post.mjs';

const bot = { DISCORD_DM_ENABLED: 'true', DISCORD_BOT_TOKEN: 'x'.repeat(60) };
const signup = (id, userId, name, roleName) => ({
	id,
	userId,
	name,
	className: 'Mage',
	specName: 'Frost',
	roleName,
	status: 'primary',
});

async function fixture(extraEnv = {}, appOptions = {}) {
	const db = openDatabase(':memory:'),
		sessions = {};
	for (const [id, rank] of [
		['leader', 'leader'],
		['rl', 'raid_leader'],
		['other-rl', 'raid_leader'],
		['m1', 'member'],
		['m2', 'member'],
	]) {
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(id, 'Usuario ' + id, rank, '2026-10-15');
		sessions[id] = issueSession(db, id);
	}
	db.prepare(
		"INSERT INTO characters(id,user_id,name,class,role,is_main,created_at) VALUES('c1','m1','Uno','Mago','DPS distancia',1,'2026-10-15')",
	).run();
	const signups = [
		signup('s1', 'm1', 'Uno', 'Ranged'),
		signup('s2', 'm2', 'Dos', 'Tank'),
		signup('s3', 'discord-only', 'Tres', 'Healer'),
		...Array.from({ length: 4 }, (_, i) => signup('x' + i, 'extra' + i, 'Extra ' + i, 'Melee')),
	];
	db.prepare(
		"INSERT INTO raid_events(id,channel_id,organizer_id,title,starts_at,capacity,state,raw,updated_at) VALUES('e1','ch','rl','Guarida de prueba','2030-01-01T22:00:00Z',20,'Abierta',?,'2026-10-15')",
	).run(JSON.stringify({ signUps: signups }));
	db.prepare(
		"INSERT INTO raids(id,title,starts_at,source) VALUES('e1','Guarida de prueba','2030-01-01T22:00:00Z','raid-helper')",
	).run();
	const env = { APP_ORIGIN: 'http://localhost:3000', ...extraEnv };
	const server = createServer(createApp(db, env, appOptions));
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	const request = async (path, who, method = 'GET', value) => {
		const session = sessions[who];
		const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
			method,
			headers: {
				Origin: 'http://localhost:3000',
				'Content-Type': 'application/json',
				...(session ? { Cookie: `session=${session.raw}`, 'X-CSRF-Token': session.csrf } : {}),
			},
			...(value === undefined ? {} : { body: JSON.stringify(value) }),
		});
		return { status: r.status, body: await r.json() };
	};
	return {
		db,
		env,
		request,
		close: async () => {
			await new Promise((resolve) => server.close(resolve));
			db.close();
		},
	};
}
// Fake Discord: records calls and answers each request with the next scripted response.
function fakeDiscord(script) {
	const calls = [];
	const transport = async (url, options) => {
		calls.push({ url, body: JSON.parse(options.body), auth: options.headers.Authorization });
		const next = script.shift() || { status: 200, data: { id: 'msg' } };
		if (next.throw) throw new Error('network');
		return { status: next.status, json: async () => next.data };
	};
	return { calls, transport };
}

test('only the event organiser, officers and the leader manage a lineup', async () => {
	const f = await fixture();
	try {
		assert.equal((await f.request('/api/events/e1/lineup')).status, 401);
		assert.equal((await f.request('/api/events/e1/lineup', 'm1')).status, 403);
		assert.equal((await f.request('/api/events/e1/lineup', 'other-rl')).status, 403);
		const view = await f.request('/api/events/e1/lineup', 'rl');
		assert.equal(view.status, 200);
		assert.equal(view.body.event.groups, 4);
		assert.equal(view.body.signups.length, 7);
		assert.equal(view.body.signups.find((s) => s.id === 's1').characterId, 'c1');
		assert.equal(view.body.signups.find((s) => s.id === 's3').registered, false);
		assert.equal((await f.request('/api/events/e1/lineup', 'leader')).status, 200);
	} finally {
		await f.close();
	}
});

test('lineups validate groups, size, duplicates and concurrent edits', async () => {
	const f = await fixture();
	try {
		const save = (slots, revision = 0) =>
			f.request('/api/events/e1/lineup', 'rl', 'PUT', { revision, slots });
		assert.equal((await save([{ signupId: 's1', slot: 'group:9' }])).status, 400);
		assert.equal((await save([{ signupId: 'missing', slot: 'group:1' }])).status, 400);
		assert.equal(
			(
				await save([
					{ signupId: 's1', slot: 'group:1' },
					{ signupId: 's1', slot: 'bench' },
				])
			).status,
			400,
		);
		const six = ['s1', 's2', 's3', 'x0', 'x1', 'x2'].map((signupId) => ({
			signupId,
			slot: 'group:1',
		}));
		assert.equal((await save(six)).status, 400);
		const ok = await save([
			{ signupId: 's1', slot: 'group:1' },
			{ signupId: 's2', slot: 'group:1' },
			{ signupId: 's3', slot: 'bench' },
		]);
		assert.equal(ok.status, 200);
		assert.equal(ok.body.lineup.revision, 1);
		assert.deepEqual(ok.body.slots, { s1: 'group:1', s2: 'group:1', s3: 'bench' });
		// A stale revision is rejected instead of overwriting someone else's work.
		assert.equal((await save([], 0)).status, 409);
	} finally {
		await f.close();
	}
});

test('sending without a bot records call-ups for profiles but sends no messages', async () => {
	const f = await fixture();
	try {
		await f.request('/api/events/e1/lineup', 'rl', 'PUT', {
			revision: 0,
			slots: [{ signupId: 's1', slot: 'bench' }],
		});
		assert.equal(
			(await f.request('/api/events/e1/lineup/send', 'rl', 'POST', { revision: 1 })).status,
			400,
		);
		await f.request('/api/events/e1/lineup', 'rl', 'PUT', {
			revision: 1,
			slots: [
				{ signupId: 's1', slot: 'group:2' },
				{ signupId: 's3', slot: 'bench' },
			],
		});
		const sent = await f.request('/api/events/e1/lineup/send', 'rl', 'POST', { revision: 2 });
		assert.equal(sent.status, 200);
		assert.equal(sent.body.dmReady, false);
		assert.equal(sent.body.notified, 2);
		assert.deepEqual(
			f.db
				.prepare('SELECT DISTINCT dm_status FROM raid_callups')
				.all()
				.map((r) => r.dm_status),
			['skipped'],
		);
		const mine = await f.request('/api/callups/mine', 'm1');
		assert.equal(mine.body.length, 1);
		assert.equal(mine.body[0].slotLabel, 'Grupo 2');
		assert.equal((await f.request('/api/callups/mine', 'm2')).body.length, 0);
		assert.equal((await f.request('/api/events/e1/lineup/retry', 'rl', 'POST', {})).status, 503);
	} finally {
		await f.close();
	}
});

test('call-up messages are delivered, retried, and never replayed when uncertain', async () => {
	const f = await fixture(bot);
	try {
		await f.request('/api/events/e1/lineup', 'rl', 'PUT', {
			revision: 0,
			slots: [
				{ signupId: 's1', slot: 'group:1' },
				{ signupId: 's2', slot: 'group:1' },
				{ signupId: 's3', slot: 'bench' },
				{ signupId: 'x0', slot: 'group:2' },
			],
		});
		await f.request('/api/events/e1/lineup/send', 'rl', 'POST', { revision: 1 });
		const status = () =>
			Object.fromEntries(
				f.db
					.prepare('SELECT user_id,dm_status FROM raid_callups')
					.all()
					.map((r) => [r.user_id, r.dm_status]),
			);
		const discord = fakeDiscord([
			{ status: 200, data: { id: 'dm-1' } },
			{ status: 200, data: { id: 'msg-1' } },
			{ status: 200, data: { id: 'dm-2' } },
			{ status: 403, data: { code: 50007 } },
			{ status: 200, data: { id: 'dm-3' } },
			{ throw: true },
			{ status: 429, data: { retry_after: 2 } },
		]);
		await deliverCallups(f.db, f.env, discord.transport);
		const result = status();
		assert.equal(Object.values(result).filter((s) => s === 'sent').length, 1);
		assert.equal(Object.values(result).filter((s) => s === 'failed').length, 1);
		assert.equal(Object.values(result).filter((s) => s === 'uncertain').length, 1);
		assert.equal(Object.values(result).filter((s) => s === 'pending').length, 1);
		assert.ok(discord.calls.every((c) => c.auth === 'Bot ' + bot.DISCORD_BOT_TOKEN));
		assert.equal(discord.calls[0].url, 'https://discord.com/api/v10/users/@me/channels');
		assert.match(discord.calls[1].body.content, /Guarida de prueba/);
		assert.deepEqual(discord.calls[1].body.allowed_mentions, { parse: [] });
		assert.match(
			f.db.prepare("SELECT dm_error FROM raid_callups WHERE dm_status='failed'").get().dm_error,
			/mensajes privados/,
		);
		// Uncertain deliveries are not retried by a new run; rate limits wait for retry_after.
		const again = fakeDiscord([]);
		await deliverCallups(f.db, f.env, again.transport);
		assert.equal(again.calls.length, 0);
		// Re-sending only notifies players whose place changed, and tells removed players once.
		await f.request('/api/events/e1/lineup', 'rl', 'PUT', {
			revision: 1,
			slots: [
				{ signupId: 's1', slot: 'group:1' },
				{ signupId: 's2', slot: 'group:2' },
			],
		});
		const resent = await f.request('/api/events/e1/lineup/send', 'rl', 'POST', { revision: 2 });
		assert.equal(resent.body.unchanged, 1);
		assert.equal(resent.body.removed, 2);
		assert.equal(
			f.db.prepare("SELECT COUNT(*) n FROM raid_callups WHERE slot='removed'").get().n,
			2,
		);
		const retry = await f.request('/api/events/e1/lineup/retry', 'rl', 'POST', {});
		assert.equal(retry.status, 200);
	} finally {
		await f.close();
	}
});

test('call-up messages describe the place without mentions', () => {
	const event = { title: 'Raid de 40', starts_at: '2030-01-02T22:00:00Z' };
	assert.match(callupMessage({ slot: 'group:3' }, event, 'https://x').content, /Grupo 3/);
	assert.match(callupMessage({ slot: 'bench' }, event, 'https://x').content, /Banquillo/);
	assert.match(
		callupMessage({ slot: 'bench' }, event, 'https://x').content,
		/\n-# Mensaje automático/,
	);
	assert.match(callupMessage({ slot: 'removed' }, event, 'https://x').content, /Ya no figuras/);
	assert.equal(
		callupMessage({ slot: 'group:1' }, event, 'https://x').content.includes('@everyone'),
		false,
	);
});

test('members see only a sent lineup; drafts stay with the organisers', async () => {
	const f = await fixture();
	try {
		await f.request('/api/events/e1/lineup', 'rl', 'PUT', {
			revision: 0,
			slots: [
				{ signupId: 's1', slot: 'group:1' },
				{ signupId: 's2', slot: 'bench' },
			],
		});
		assert.equal((await f.request('/api/events/e1', 'm1')).body.lineup, undefined);
		await f.request('/api/events/e1/lineup/send', 'rl', 'POST', { revision: 1 });
		const event = (await f.request('/api/events/e1', 'm1')).body;
		assert.equal(event.lineup.players.length, 2);
		assert.equal(event.lineup.players.find((p) => p.own).slot, 'group:1');
		assert.equal(event.lineup.pendingChanges, false);
		assert.equal((await f.request('/api/events/e1')).body.lineup, undefined);
	} finally {
		await f.close();
	}
});

test('per-boss plans are managed by organisers; unassigned players stay pending', async () => {
	const f = await fixture();
	try {
		const save = (who, bosses) => f.request('/api/events/e1/lineup/bosses', who, 'PUT', { bosses });
		assert.equal((await save('m1', [{ boss: 'Onyxia' }])).status, 403);
		assert.equal((await save('other-rl', [{ boss: 'Onyxia' }])).status, 403);
		assert.equal((await save('rl', [{ boss: 'Onyxia' }, { boss: 'onyxia' }])).status, 400);
		assert.equal(
			(await save('rl', [{ boss: 'Onyxia', assignments: { stranger: 'in' } }])).status,
			400,
		);
		assert.equal((await save('rl', [{ boss: 'Onyxia', assignments: { m1: 'out' } }])).status, 400);
		// An old event without a plan keeps working and reports no bosses.
		assert.deepEqual((await f.request('/api/events/e1', 'm1')).body.bossPlan, []);
		const ok = await save('rl', [
			{ boss: 'Onyxia', assignments: { m1: 'in', m2: 'bench' } },
			{ boss: 'Segundo jefe', assignments: { m2: 'in' } },
		]);
		assert.equal(ok.status, 200);
		assert.deepEqual(ok.body.bosses[0].assignments, { m1: 'in', m2: 'bench' });
		const plan = (await f.request('/api/events/e1', 'm1')).body.bossPlan;
		assert.deepEqual(
			plan.map((b) => [b.boss, b.mine]),
			[
				['Onyxia', 'in'],
				['Segundo jefe', 'pending'],
			],
		);
		assert.equal(plan[0].bench, 1);
	} finally {
		await f.close();
	}
});

test('raiders without a sign-up get one private reminder, never twice in a day', async () => {
	const guild = '1'.repeat(18);
	const members = [
		{ user: { id: 'm1', username: 'uno' }, roles: ['raider-role'] },
		{ user: { id: 'r-a', username: 'ana', global_name: 'Ana' }, roles: ['raider-role'] },
		{ user: { id: 'r-b', username: 'bea' }, nick: 'Bea', roles: ['raider-role', 'x'] },
		{ user: { id: 'only-member', username: 'mem' }, roles: ['member-role'] },
		{ user: { id: 'a-bot', username: 'bot', bot: true }, roles: ['raider-role'] },
	];
	let listStatus = 200;
	const lists = [];
	const discordFetch = async (url) => {
		lists.push(url);
		return { ok: listStatus === 200, status: listStatus, json: async () => members };
	};
	const env = {
		...bot,
		DISCORD_GUILD_ID: guild,
		DISCORD_ROLE_MAP: JSON.stringify({ 'raider-role': 'raider', 'member-role': 'member' }),
	};
	const f = await fixture(env, { discordFetch });
	try {
		assert.equal((await f.request('/api/events/e1/reminders', 'm1')).status, 403);
		const preview = await f.request('/api/events/e1/reminders', 'rl');
		assert.equal(preview.status, 200);
		// m1 is signed up; the member without the Raider role and the bot are left out.
		assert.deepEqual(
			preview.body.missing.map((r) => r.name),
			['Ana', 'Bea'],
		);
		assert.ok(lists[0].endsWith(`/guilds/${guild}/members?limit=1000&after=0`));
		const sent = await f.request('/api/events/e1/reminders', 'rl', 'POST', {});
		assert.equal(sent.body.queued, 2);
		const twice = await f.request('/api/events/e1/reminders', 'rl', 'POST', {});
		assert.deepEqual([twice.body.queued, twice.body.skipped], [0, 2]);
		const discord = fakeDiscord([]);
		await deliverCallups(f.db, f.env, discord.transport);
		const messages = discord.calls.filter((c) => c.url.endsWith('/messages'));
		assert.equal(messages.length, 2);
		assert.match(messages[0].body.content, /rango \*\*Raider\*\*/);
		assert.match(messages[0].body.content, /Guarida de prueba del 1 de enero/);
		assert.match(messages[0].body.content, /localhost:3000\/raids\n— Usuario rl\n/);
		assert.match(messages[0].body.content, /el bot no lee las respuestas/);
		assert.deepEqual(messages[0].body.allowed_mentions, { parse: [] });
		assert.deepEqual(
			f.db
				.prepare('SELECT DISTINCT dm_status FROM raid_reminders')
				.all()
				.map((r) => r.dm_status),
			['sent'],
		);
		// Already reminded today: pressing again sends nothing.
		const after = await f.request('/api/events/e1/reminders', 'rl', 'POST', {});
		assert.deepEqual([after.body.queued, after.body.skipped], [0, 2]);
		// Without the members intent Discord answers 403: the officer gets the reason.
		listStatus = 403;
		const refused = await f.request('/api/events/e1/reminders', 'rl');
		assert.equal(refused.status, 502);
		assert.match(refused.body.error, /Server Members Intent/);
	} finally {
		await f.close();
	}
});

// Fake Discord for the channel post: answers by method, keeps every call.
function fakeChannel(answers = {}) {
	const calls = [];
	return {
		calls,
		transport: async (url, options) => {
			calls.push({ method: options.method, url, body: JSON.parse(options.body) });
			const next = answers[options.method]?.shift() || {
				status: 200,
				data: { id: '9'.repeat(18) },
			};
			if (next.before) await next.before();
			if (next.throw) throw new Error('network');
			return { ok: next.status < 300, status: next.status, json: async () => next.data || {} };
		},
	};
}
const postEnv = { ...bot, DISCORD_GUILD_ID: '1'.repeat(18) };
async function postFixture() {
	const f = await fixture(postEnv);
	f.db.prepare("UPDATE raid_events SET channel_id=? WHERE id='e1'").run('5'.repeat(18));
	let revision = 0;
	f.sendLineup = async (slots) => {
		const saved = await f.request('/api/events/e1/lineup', 'rl', 'PUT', { revision, slots });
		revision = saved.body.lineup.revision;
		return f.request('/api/events/e1/lineup/send', 'rl', 'POST', { revision });
	};
	f.post = () => f.db.prepare("SELECT * FROM raid_lineup_posts WHERE event_id='e1'").get();
	return f;
}
const first = [
	{ signupId: 's1', slot: 'group:1' },
	{ signupId: 's2', slot: 'group:2' },
	{ signupId: 's3', slot: 'bench' },
];

test('a sent lineup is posted in the call-up channel and later sends edit it', async () => {
	const f = await postFixture();
	try {
		f.db.prepare("UPDATE raid_events SET title='Hyjal *20*' WHERE id='e1'").run();
		assert.equal(nextLineupPostAt(f.db), null);
		const sent = await f.sendLineup(first);
		assert.equal(sent.body.posted, true);
		assert.equal(sent.body.view.post.status, 'pending');
		const d = fakeChannel();
		assert.equal(await deliverLineupPosts(f.db, f.env, d.transport), 1);
		assert.equal(d.calls[0].method, 'POST');
		assert.ok(d.calls[0].url.endsWith(`/channels/${'5'.repeat(18)}/messages`));
		const { content, allowed_mentions } = d.calls[0].body;
		assert.match(content, /Hyjal \\\*20\\\*/);
		assert.match(content, /\*\*Grupo 1:\*\* Uno\n\*\*Grupo 2:\*\* Dos\n\n\*\*Banquillo:\*\* Tres$/);
		assert.deepEqual(allowed_mentions, { parse: [] });
		// Saving a draft changes nothing in Discord; sending it edits the same message.
		assert.equal(await deliverLineupPosts(f.db, f.env, d.transport), 0);
		await f.sendLineup([{ signupId: 's3', slot: 'group:1' }]);
		assert.equal(await deliverLineupPosts(f.db, f.env, d.transport), 1);
		assert.equal(d.calls.length, 2);
		assert.equal(d.calls[1].method, 'PATCH');
		assert.ok(d.calls[1].url.endsWith('/messages/' + '9'.repeat(18)));
		assert.match(d.calls[1].body.content, /\*\*Grupo 1:\*\* Tres$/);
		assert.equal(nextLineupPostAt(f.db), null);
	} finally {
		await f.close();
	}
});

test('a lineup post deleted by hand is posted again and errors are retried or shown', async () => {
	const f = await postFixture();
	try {
		await f.sendLineup(first);
		const lost = fakeChannel({ POST: [{ throw: true }] });
		assert.equal(await deliverLineupPosts(f.db, f.env, lost.transport), 0);
		assert.equal(f.post().status, 'pending');
		assert.ok(f.post().next_at > Date.now());
		f.db.prepare('UPDATE raid_lineup_posts SET next_at=0').run();
		assert.equal(await deliverLineupPosts(f.db, f.env, lost.transport), 1);
		assert.equal(lost.calls[0].body.nonce, lost.calls[1].body.nonce);
		await f.sendLineup(first);
		const gone = fakeChannel({ PATCH: [{ status: 404 }] });
		assert.equal(await deliverLineupPosts(f.db, f.env, gone.transport), 1);
		assert.deepEqual(
			gone.calls.map((c) => c.method),
			['PATCH', 'POST'],
		);
		await f.sendLineup(first);
		await deliverLineupPosts(f.db, f.env, fakeChannel({ PATCH: [{ status: 403 }] }).transport);
		const view = await f.request('/api/events/e1/lineup', 'rl');
		assert.equal(view.body.post.status, 'failed');
		assert.match(view.body.post.error, /permiso/);
	} finally {
		await f.close();
	}
});

test('a lineup sent while Discord answers stays pending; finished raids are not posted', async () => {
	const f = await postFixture();
	try {
		await f.sendLineup(first);
		const d = fakeChannel({
			POST: [
				{
					status: 200,
					data: { id: '9'.repeat(18) },
					before: () => f.sendLineup([{ signupId: 's3', slot: 'group:1' }]),
				},
			],
		});
		await deliverLineupPosts(f.db, f.env, d.transport);
		assert.equal(f.post().status, 'pending');
		await deliverLineupPosts(f.db, f.env, d.transport);
		assert.equal(d.calls[1].method, 'PATCH');
		assert.equal(f.post().status, 'sent');
		f.db.prepare("UPDATE raid_events SET starts_at='2026-01-01T22:00:00Z' WHERE id='e1'").run();
		assert.equal((await f.sendLineup(first)).body.posted, false);
	} finally {
		await f.close();
	}
});
