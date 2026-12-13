import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';
import { issueSession } from '../src/auth.mjs';
import { syncRaidEvents, ingestRaidEvent } from '../src/raid-sync.mjs';
import { applySignup, botEvent, saveDoc } from '../src/raid-bot.mjs';
import { deliverCallups } from '../src/raid-lineup.mjs';
import {
	applyPlannerCallups,
	nextPlannerCallupAt,
	specFor,
	REMIND_BEFORE_MS,
} from '../src/planner-callup.mjs';
import { eventRaw } from '../src/raid-events.mjs';

const env = {
	APP_ORIGIN: 'http://localhost:3012',
	DISCORD_GUILD_ID: '1560000000000000001',
	RAID_HELPER_CHANNEL_ID: '1560997172982382723',
	DISCORD_BOT_TOKEN: 'test.' + 'x'.repeat(60),
	DISCORD_DM_ENABLED: 'true',
};
const id = (n) => String(1560000000000000000n + BigInt(n));
const LEAD = id(10),
	MEMBER = id(11);
// Mains of the roster: [user, character, name, class, role, spec].
const mains = [
	[id(21), 'c-tank', 'Escudo', 'Guerrero', 'Tanque', 'protection'],
	[id(22), 'c-heal', 'Luz', 'Sacerdote', 'Sanador', 'Sagrado'],
	[id(23), 'c-shadow', 'Maka', 'Sacerdote', 'DPS distancia', 'Sombras'],
	[id(24), 'c-mage', 'Chispa', 'Mago', 'DPS distancia', ''],
];

async function fixture() {
	const db = openDatabase(':memory:'),
		now = new Date().toISOString();
	db.prepare("INSERT INTO users VALUES(?,'Líder','leader',?)").run(LEAD, now);
	db.prepare("INSERT INTO users VALUES(?,'Socio','member',?)").run(MEMBER, now);
	for (const [user, character, name, cls, role, spec] of mains) {
		db.prepare("INSERT INTO users VALUES(?,?,'raider',?)").run(user, name, now);
		db.prepare(
			'INSERT INTO characters(id,user_id,name,class,role,spec,is_main,created_at) VALUES(?,?,?,?,?,?,1,?)',
		).run(character, user, name, cls, role, spec, now);
	}
	const sessions = { lead: issueSession(db, LEAD), member: issueSession(db, MEMBER) };
	const discord = { messages: new Map(), dms: [], next: 1 };
	const transport = async (url, options) => {
		const path = new URL(url).pathname,
			method = options.method,
			v = options.body ? JSON.parse(options.body) : null;
		if (path.endsWith('/users/@me/channels'))
			return Response.json({ id: 'dm-' + v.recipient_id.slice(-2) });
		if (path.endsWith('/users/@me')) return Response.json({ id: id(501) });
		if (/\/guilds\/\d+\/roles$/.test(path)) return Response.json([]);
		if (/\/applications\/\d+\/commands$/.test(path)) return Response.json(v);
		if (path.endsWith('/applications/@me'))
			return Response.json({ id: id(500), name: 'Bot QA', verify_key: '00'.repeat(32) });
		if (path.endsWith('/emojis'))
			return method === 'GET'
				? Response.json({ items: [] })
				: Response.json({ id: id(1000 + discord.next++), name: v.name });
		const dm = path.match(/\/channels\/(dm-\d+)\/messages$/);
		if (dm) {
			discord.dms.push({ channel: dm[1], content: v.content });
			return Response.json({ id: 'm' + discord.next++ });
		}
		const message = path.match(/\/channels\/(\d+)\/messages(?:\/(\d+))?$/);
		if (message) {
			if (method === 'POST') {
				const mid = String(1560000000000002000n + BigInt(discord.next++));
				discord.messages.set(mid, v);
				return Response.json({ id: mid });
			}
			if (method === 'GET')
				return Response.json([...discord.messages].map(([k, m]) => ({ id: k, ...m })));
			discord.messages.set(message[2], v);
			return Response.json({ id: message[2] });
		}
		const channel = path.match(/\/channels\/(\d+)$/);
		if (channel) return Response.json({ id: channel[1], permission_overwrites: [] });
		return Response.json({}, { status: 404 });
	};
	const server = createServer(createApp(db, env, { discordFetch: transport }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const address = `http://127.0.0.1:${server.address().port}`;
	const request = async (path, who, method = 'GET', body) => {
		const s = sessions[who];
		const r = await fetch(address + path, {
			method,
			headers: {
				Origin: env.APP_ORIGIN,
				'Content-Type': 'application/json',
				Cookie: 'session=' + s.raw,
				'X-CSRF-Token': s.csrf,
			},
			...(body ? { body: JSON.stringify(body) } : {}),
		});
		return { status: r.status, body: await r.json() };
	};
	return {
		db,
		discord,
		transport,
		request,
		close: async () => {
			await new Promise((r) => server.close(r));
			db.close();
		},
	};
}
const day = () => new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

test('a roster from the simulator becomes the bot call-up with everyone signed up', async () => {
	const f = await fixture();
	try {
		const connected = await f.request('/api/raid-bot/connect', 'lead', 'POST', {});
		assert.equal(connected.status, 200);
		const config = { ...connected.body.config, enabled: true };
		assert.equal((await f.request('/api/raid-bot', 'lead', 'PUT', { config })).status, 200);
		// Roster 1: tank, healer and shadow priest as starters, the mage on the bench.
		const slots = Array(20).fill(null),
			bench = Array(10).fill(null);
		slots.splice(0, 3, 'c-tank', 'c-heal', 'c-shadow');
		bench[0] = 'c-mage';
		const empty = { name: 'Roster 2', slots: Array(20).fill(null), bench: Array(10).fill(null) };
		assert.equal(
			(
				await f.request('/api/roster-planner', 'lead', 'PUT', {
					rosters: [{ name: 'Roster A', slots, bench }, empty],
				})
			).status,
			200,
		);
		const planner = await f.request('/api/roster-planner', 'lead');
		assert.equal(planner.body.canCallup, true);
		const call = {
			roster: 0,
			title: 'Hyjal · Roster A',
			start: `${day()}T23:00`,
			end: `${day()}T23:59`,
			requestId: randomUUID(),
		};
		// Members without call-up rights cannot; an empty roster cannot.
		assert.equal(
			(await f.request('/api/roster-planner/callup', 'member', 'POST', call)).status,
			403,
		);
		assert.equal(
			(
				await f.request('/api/roster-planner/callup', 'lead', 'POST', {
					...call,
					roster: 1,
					requestId: randomUUID(),
				})
			).status,
			400,
		);
		const created = await f.request('/api/roster-planner/callup', 'lead', 'POST', call);
		assert.equal(created.status, 202);
		const eventId = created.body.id;
		// The same request twice is one call-up.
		assert.equal(
			(await f.request('/api/roster-planner/callup', 'lead', 'POST', call)).body.id,
			eventId,
		);
		// Before the message exists in Discord the plan waits.
		assert.equal(applyPlannerCallups(f.db, env), 0);
		assert.ok(nextPlannerCallupAt(f.db) <= Date.now());
		await syncRaidEvents(f.db, env, f.transport, { force: true });
		assert.ok(botEvent(f.db, eventId));
		assert.equal(applyPlannerCallups(f.db, env), 1);
		assert.equal(nextPlannerCallupAt(f.db), null);
		const row = f.db.prepare('SELECT * FROM raid_events WHERE id=?').get(eventId);
		const raw = eventRaw(row);
		assert.deepEqual(
			raw.signUps.map((s) => [s.name, s.className, s.specName]),
			[
				['Escudo', 'Guerrero', 'Protección'],
				['Luz', 'Sacerdote', 'Sagrado'],
				['Maka', 'Sacerdote', 'Sombras'],
				['Chispa', 'Suplente', ''],
			],
		);
		assert.equal(row.roster, 'Roster A');
		assert.equal(
			f.db.prepare('SELECT count(*) AS n FROM raid_character_links WHERE event_id=?').get(eventId)
				.n,
			4,
		);
		// One private reminder each, due 30 minutes before the start.
		const reminders = f.db
			.prepare("SELECT * FROM raid_reminders WHERE event_id=? AND kind='planner'")
			.all(eventId);
		assert.equal(reminders.length, 4);
		assert.ok(reminders.every((r) => r.next_at === Date.parse(row.starts_at) - REMIND_BEFORE_MS));
		assert.equal(await deliverCallups(f.db, env, f.transport), 0);
		// The healer marks an absence in Discord before the reminder goes out.
		const bot = botEvent(f.db, eventId);
		applySignup(bot.doc, { userId: mains[1][0], name: 'Luz', className: 'Ausente', specName: '' });
		saveDoc(f.db, eventId, bot.doc, true);
		ingestRaidEvent(f.db, bot.doc, { ...env, RAID_HELPER_CHANNEL_ID: bot.doc.channelId }, eventId);
		f.db.prepare('UPDATE raid_reminders SET next_at=0 WHERE event_id=?').run(eventId);
		assert.equal(await deliverCallups(f.db, env, f.transport), 3);
		const status = Object.fromEntries(
			f.db
				.prepare('SELECT name,dm_status FROM raid_reminders WHERE event_id=?')
				.all(eventId)
				.map((r) => [r.name, r.dm_status]),
		);
		assert.deepEqual(status, { Escudo: 'sent', Luz: 'skipped', Maka: 'sent', Chispa: 'sent' });
		const text = f.discord.dms.map((d) => d.content).join('\n');
		assert.match(text, /Hyjal · Roster A\*\* a las \*\*23:00/);
		assert.match(text, /Sacerdote · Sombras/);
		assert.match(text, /Vas de \*\*suplente\*\*/);
		// The officers' «remind who hasn't signed up» list leaves these out.
		assert.equal(
			f.db.prepare("SELECT count(*) AS n FROM raid_reminders WHERE kind='signup'").get().n,
			0,
		);
	} finally {
		await f.close();
	}
});

test('each main goes with its spec in the template, or the first of its role', () => {
	const cls = {
		specs: [
			{ name: 'Disciplina', roleName: 'Sanador' },
			{ name: 'Sagrado', roleName: 'Sanador' },
			{ name: 'Sombras', roleName: 'DPS distancia' },
		],
	};
	const priest = (spec, role) => ({ class: 'Sacerdote', spec, role });
	assert.equal(specFor(priest('shadow', 'DPS distancia'), cls), 'Sombras');
	assert.equal(specFor(priest('sombras', 'Sanador'), cls), 'Sombras');
	assert.equal(specFor(priest('', 'DPS distancia'), cls), 'Sombras');
	assert.equal(specFor(priest('', 'Sanador'), cls), 'Disciplina');
	assert.equal(specFor(priest('', ''), { specs: [] }), '');
});
