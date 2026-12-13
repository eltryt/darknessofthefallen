import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/db.mjs';
import { createApp } from '../src/app.mjs';
import { issueSession } from '../src/auth.mjs';
import { syncRaidEvents } from '../src/raid-sync.mjs';
import { raidsFeedReady } from '../src/raids-feed-api.mjs';
import { startOf } from '../src/raid-group-wizard.mjs';
import {
	applySignup,
	botIcons,
	defaultConfig,
	deliverBotRenders,
	botProvider,
	nextBotRenderAt,
	renderMessage,
	signupLevels,
	settle,
} from '../src/raid-bot.mjs';

const env = {
	APP_ORIGIN: 'http://localhost:3011',
	DISCORD_GUILD_ID: '1550000000000000001',
	RAID_HELPER_CHANNEL_ID: '1550997172982382723',
	DISCORD_BOT_TOKEN: 'test.' + 'x'.repeat(60),
	DISCORD_ROLE_MAP: JSON.stringify({
		'1550000000000000900': 'raider',
		'1550000000000000902': 'raid_leader',
	}),
};
const RAIDER_ROLE = '1550000000000000900',
	LEADER_ROLE = '1550000000000000902';
const ids = {
	member: '1550000000000000011',
	raid_leader: '1550000000000000013',
	officer: '1550000000000000014',
	guest: '1550000000000000019',
};
const hex = (buffer) => Buffer.from(buffer).toString('hex');
const start = () => {
	const d = new Date(Date.now() + 3 * 86400000);
	return `${d.toISOString().slice(0, 10)}T23:00`;
};

async function fixture() {
	const db = openDatabase(':memory:'),
		sessions = {},
		keys = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']),
		verifyKey = hex(await crypto.subtle.exportKey('raw', keys.publicKey));
	for (const [rank, id] of Object.entries(ids)) {
		if (rank === 'guest') continue;
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(
			id,
			'QA ' + rank,
			rank,
			new Date().toISOString(),
		);
		sessions[rank] = issueSession(db, id);
	}
	db.prepare(
		"INSERT INTO characters(id,user_id,name,class,role,spec,is_main,source,synced_at,created_at) VALUES('char1',?,'Merlina','Mago','DPS distancia','Escarcha',1,'battlenet',?,?)",
	).run(ids.member, new Date().toISOString(), new Date().toISOString());
	// Registered by hand, never validated with Battle.net: cannot sign up.
	db.prepare("INSERT INTO users VALUES(?,'QA guest','member',?)").run(
		ids.guest,
		new Date().toISOString(),
	);
	db.prepare(
		"INSERT INTO characters(id,user_id,name,class,role,spec,created_at) VALUES('manual1',?,'Manual','Guerrero','DPS melee','Armas',?)",
	).run(ids.guest, new Date().toISOString());
	// A stand-in for Discord's API: the application, its emojis and the channel's messages.
	const discord = {
		messages: new Map(),
		emojis: [],
		calls: [],
		fail: null,
		next: 1,
		// Roles of each member in the server, read by «/grupo» in the private chat.
		members: {},
		// Forum channels by id, with their tags; and the posts the bot opened.
		forums: {},
		threads: {},
		// Channel permission overwrites set by hand in Discord.
		overwrites: {},
	};
	const transport = async (url, options) => {
		const path = new URL(url).pathname,
			method = options.method,
			v = options.body ? JSON.parse(options.body) : null;
		assert.equal(new URL(url).hostname, 'discord.com');
		assert.equal(options.headers.Authorization, `Bot ${env.DISCORD_BOT_TOKEN}`);
		discord.calls.push({ method, path, body: v });
		if (discord.fail) {
			const { status, code } =
				typeof discord.fail === 'object' ? discord.fail : { status: discord.fail };
			discord.fail = null;
			return Response.json({ retry_after: 1, ...(code ? { code } : {}) }, { status });
		}
		if (path.endsWith('/users/@me')) return Response.json({ id: '1550000000000000501' });
		if (/\/guilds\/\d+\/roles$/.test(path))
			return Response.json([
				{ id: '1550000000000005001', name: 'Raider', mentionable: true },
				{ id: '1550000000000005002', name: 'Aspirante', mentionable: false },
			]);
		if (/\/applications\/\d+\/commands$/.test(path)) return Response.json(v);
		const member = path.match(/\/guilds\/\d+\/members\/(\d+)$/);
		if (member)
			return discord.members[member[1]]
				? Response.json({ roles: discord.members[member[1]] })
				: Response.json({ code: 0 }, { status: 404 });
		if (/\/channels\/\d+\/permissions\/\d+$/.test(path)) return new Response(null, { status: 204 });
		if (path.endsWith('/applications/@me'))
			return Response.json({ id: '1550000000000000500', name: 'Bot QA', verify_key: verifyKey });
		if (path.endsWith('/emojis')) {
			if (method === 'GET') return Response.json({ items: discord.emojis });
			assert.match(v.image, /^data:image\/webp;base64,/);
			const emoji = {
				id: String(1550000000000001000n + BigInt(discord.emojis.length)),
				name: v.name,
			};
			discord.emojis.push(emoji);
			return Response.json(emoji);
		}
		const message = path.match(/\/channels\/(\d+)\/messages(?:\/(\d+))?$/);
		if (message) {
			if (method === 'POST') {
				const id = String(1550000000000002000n + BigInt(discord.next++));
				discord.messages.set(id, v);
				return Response.json({ id });
			}
			if (method === 'GET')
				return Response.json([...discord.messages].map(([id, m]) => ({ id, ...m })));
			if (!discord.messages.has(message[2])) return Response.json({ code: 10008 }, { status: 404 });
			if (method === 'DELETE') {
				discord.messages.delete(message[2]);
				return new Response(null, { status: 204 });
			}
			discord.messages.set(message[2], v);
			return Response.json({ id: message[2] });
		}
		const threads = path.match(/\/channels\/(\d+)\/threads$/);
		if (threads && method === 'POST') {
			const id = String(1550000000000003000n + BigInt(discord.next++));
			discord.messages.set(id, v.message);
			discord.threads[id] = { parent_id: threads[1], name: v.name, applied_tags: v.applied_tags };
			return Response.json({ id, message: { id } });
		}
		if (/\/guilds\/\d+\/threads\/active$/.test(path))
			return Response.json({
				threads: Object.entries(discord.threads).map(([id, t]) => ({ id, ...t })),
			});
		const channel = path.match(/\/channels\/(\d+)$/);
		if (channel && discord.threads[channel[1]]) {
			if (method === 'DELETE') delete discord.threads[channel[1]];
			else Object.assign(discord.threads[channel[1]], v || {});
			return Response.json({ id: channel[1] });
		}
		if (channel && discord.forums[channel[1]])
			return Response.json({
				id: channel[1],
				type: 15,
				available_tags: discord.forums[channel[1]],
			});
		if (channel)
			return Response.json({
				id: channel[1],
				permission_overwrites: discord.overwrites[channel[1]] || [],
			});
		return Response.json({}, { status: 404 });
	};
	const server = createServer(createApp(db, env, { discordFetch: transport }));
	await new Promise((r) => server.listen(0, '127.0.0.1', r));
	const address = `http://127.0.0.1:${server.address().port}`;
	const request = async (path, rank, method = 'GET', body) => {
		const s = sessions[rank],
			r = await fetch(address + path, {
				method,
				headers: {
					Origin: env.APP_ORIGIN,
					'Content-Type': 'application/json',
					...(s ? { Cookie: 'session=' + s.raw, 'X-CSRF-Token': s.csrf } : {}),
				},
				...(body ? { body: JSON.stringify(body) } : {}),
			});
		return { status: r.status, body: await r.json() };
	};
	// An interaction the way Discord sends it: signed, with no browser origin.
	const interact = async (body, forge = false) => {
		const raw = JSON.stringify(body),
			timestamp = String(Math.floor(Date.now() / 1000)),
			signature = hex(
				await crypto.subtle.sign(
					'Ed25519',
					keys.privateKey,
					new TextEncoder().encode(timestamp + (forge ? 'x' : '') + raw),
				),
			);
		const r = await fetch(address + '/api/discord/interactions', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'X-Signature-Ed25519': signature,
				'X-Signature-Timestamp': timestamp,
			},
			body: raw,
		});
		return { status: r.status, body: await r.json() };
	};
	const press = (userId, custom_id, values, { nick = 'Invitado', forge = false } = {}) =>
		interact(
			{
				type: 3,
				guild_id: env.DISCORD_GUILD_ID,
				member: { nick, user: { id: userId, username: 'user' } },
				data: { custom_id, ...(values ? { values } : {}) },
			},
			forge,
		);
	const sync = () => syncRaidEvents(db, env, transport, { force: true });
	return {
		db,
		address,
		discord,
		transport,
		request,
		press,
		interact,
		sync,
		close: async () => {
			await new Promise((r) => server.close(r));
			db.close();
		},
	};
}
// Connects the bot, switches it on and publishes one event.
async function published(f, capacity = 20) {
	const connected = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
	assert.equal(connected.status, 200);
	const config = { ...connected.body.config, enabled: true };
	assert.equal((await f.request('/api/raid-bot', 'officer', 'PUT', { config })).status, 200);
	const begin = start();
	const created = await f.request('/api/events', 'raid_leader', 'POST', {
		title: 'Núcleo de Magma',
		start: begin,
		end: begin.replace('T23:00', 'T23:59'),
		category: 'Oficial',
		roster: 'Roster de 20',
		capacity,
		description: 'Traed pociones.',
		requestId: randomUUID(),
	});
	assert.equal(created.status, 202);
	await f.sync();
	return { id: created.body.id, config, connected: connected.body };
}

test('connecting uploads the class icons and reports what is ready', async () => {
	const f = await fixture();
	try {
		assert.equal((await f.request('/api/raid-bot', 'raid_leader')).status, 403);
		const first = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		assert.equal(first.body.report.created, botIcons.length);
		assert.deepEqual(first.body.report.failed, []);
		assert.equal(first.body.report.channel, 'ok');
		assert.equal(first.body.connected, true);
		assert.ok(first.body.icons.every((icon) => icon.uploaded));
		assert.ok(first.body.icons.some((icon) => icon.name === 'warrior'));
		// A second press uploads nothing again.
		const again = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		assert.equal(again.body.report.created, 0);
		assert.equal(f.discord.emojis.length, botIcons.length);
	} finally {
		await f.close();
	}
});

test('with the bot installed, events wait until it is connected (no Raid-Helper)', async () => {
	const f = await fixture();
	try {
		const begin = start();
		const r = await f.request('/api/events', 'raid_leader', 'POST', {
			title: 'Sin conectar',
			start: begin,
			end: begin.replace('T23:00', 'T23:59'),
			category: 'Oficial',
			capacity: 20,
			requestId: randomUUID(),
		});
		assert.equal(r.status, 409);
		assert.match(r.body.error, /Conecta primero el bot/);
	} finally {
		await f.close();
	}
});

test('an event is published with one sign-up button and sign-ups arrive from Discord', async () => {
	const f = await fixture();
	try {
		const { id } = await published(f);
		const event = (await f.request('/api/events/' + id, 'member')).body;
		assert.equal(event.state, 'Abierta');
		assert.equal(event.provider, 'bot');
		const [messageId, message] = [...f.discord.messages][0];
		assert.equal(event.externalId, messageId);
		assert.equal(message.embeds[0].title, '⚔️ Núcleo de Magma');
		assert.match(message.embeds[0].description, /Traed pociones/);
		const buttons = message.components.flatMap((row) => row.components);
		assert.ok(buttons.some((b) => b.custom_id === `rs:a:${id}` && b.label === 'Apuntarme'));
		assert.ok(buttons.some((b) => b.custom_id === `rs:x:${id}`));
		assert.ok(!buttons.some((b) => b.custom_id === `rs:c:${id}:Mago`));
		// The how-to goes in the footer, next to the guild's crest.
		assert.match(message.embeds[0].footer.text, /Actualizar desde Battle\.net/);
		assert.match(message.embeds[0].description, /<:role_tank:\d+> Tanque/);

		// Unsigned or forged calls never get in.
		assert.equal((await f.press(ids.member, `rs:a:${id}`, null, { forge: true })).status, 401);

		// Not validated with Battle.net: refused privately, with the steps.
		const refused = await f.press(ids.guest, `rs:a:${id}`);
		assert.equal(refused.body.data.flags, 64);
		assert.match(refused.body.data.content, /Battle\.net/);
		assert.match((await f.press(ids.guest, `rs:c:${id}:Ausente`)).body.data.content, /Battle\.net/);

		// «Apuntarme»: the only validated character, with the spec saved on the web.
		const done = await f.press(ids.member, `rs:a:${id}`);
		assert.equal(done.body.type, 4);
		assert.equal(done.body.data.flags, 64);
		assert.ok(done.body.data.content.includes('**Merlina** · Mago · Escarcha'));
		// It ends there: no menu after signing up.
		assert.equal(done.body.data.components, undefined);
		// Pressing «Apuntarme» again offers the spec change; picking one closes the menu.
		const change = await f.press(ids.member, `rs:a:${id}`);
		assert.match(change.body.data.content, /Ya estás apuntado/);
		const select = change.body.data.components[0].components[0];
		assert.deepEqual(
			select.options.map((o) => o.label),
			['Arcano', 'Fuego', 'Escarcha'],
		);
		const picked = await f.press(ids.member, select.custom_id, ['Arcano']);
		assert.equal(picked.body.type, 7);
		assert.deepEqual(picked.body.data.components, []);
		assert.match(picked.body.data.content, /Mago · Arcano/);
		await f.press(ids.member, select.custom_id, ['Escarcha']);

		const after = (await f.request('/api/events/' + id, 'member')).body;
		assert.equal(after.signups.length, 1);
		// The registered character of that class gives its name and is linked.
		assert.equal(after.signups[0].name, 'Merlina');
		assert.equal(after.signups[0].registeredCharacter, true);
		assert.equal(after.signups[0].status, 'Confirmado');
		assert.equal(after.signups[0].role, 'DPS distancia');

		// The message in Discord is edited with the new sign-up.
		assert.ok(nextBotRenderAt(f.db) <= Date.now());
		assert.equal(await deliverBotRenders(f.db, env, f.transport), 1);
		const edited = f.discord.messages.get(messageId);
		assert.match(JSON.stringify(edited.embeds[0].fields), /Merlina/);
		assert.ok(edited.embeds[0].fields.some((x) => /<:mage:\d+> Mago \(1\)/.test(x.name)));
		// The nine classes always show, three per row: the grid stays square.
		assert.equal(edited.embeds[0].fields.filter((x) => /\(\d+\)$/.test(x.name)).length, 9);
		assert.equal(edited.embeds[0].fields.length % 3, 0);
		assert.equal(await deliverBotRenders(f.db, env, f.transport), 0);
		// Every 8 hours the open call-up is drawn again, so the levels shown stay current.
		const drawn = f.db
			.prepare('SELECT next_at FROM raid_bot_events WHERE event_id=?')
			.get(id).next_at;
		assert.ok(Date.now() - drawn < 60000, 'next_at says when it was drawn');
		assert.ok(nextBotRenderAt(f.db) <= drawn + 8 * 3600000);
		f.db
			.prepare('UPDATE raid_bot_events SET next_at=? WHERE event_id=?')
			.run(drawn - 8 * 3600000, id);
		const calls = f.discord.calls.length;
		assert.equal(await deliverBotRenders(f.db, env, f.transport), 1);
		assert.ok(f.discord.calls.slice(calls).some((c) => c.method === 'PATCH'));
		assert.equal(await deliverBotRenders(f.db, env, f.transport), 0);

		// «Ausente» needs no menu and answers by updating the message itself.
		const absent = await f.press(ids.member, `rs:c:${id}:Ausente`);
		assert.match(absent.body.data.content, /Ausente/);
		assert.equal(
			(await f.request('/api/events/' + id, 'member')).body.signups[0].status,
			'Ausente',
		);
		const left = await f.press(ids.member, `rs:x:${id}`);
		assert.match(left.body.data.content, /retirado/);
		assert.equal((await f.request('/api/events/' + id, 'member')).body.signups.length, 0);
		assert.match((await f.press(ids.member, `rs:x:${id}`)).body.data.content, /No estabas/);
	} finally {
		await f.close();
	}
});

test('a group run goes to its own channel, calls nobody and keeps out low levels', async () => {
	const f = await fixture();
	try {
		const connected = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		const group = '1550997172982382999';
		const config = {
			...connected.body.config,
			enabled: true,
			mentionRoleId: '1550000000000000777',
			groupChannelId: group,
		};
		assert.equal((await f.request('/api/raid-bot', 'officer', 'PUT', { config })).status, 200);
		assert.equal((await f.request('/api/events', 'member')).body.groupChannel, true);
		const begin = start(),
			base = {
				title: 'Lower + UBRS',
				start: begin,
				end: begin.replace('T23:00', 'T23:59'),
				category: 'Voluntaria',
				capacity: 5,
				target: 'group',
			};
		const wrong = await f.request('/api/events', 'raid_leader', 'POST', {
			...base,
			minLevel: 70,
			requestId: randomUUID(),
		});
		assert.equal(wrong.status, 400);
		const created = await f.request('/api/events', 'raid_leader', 'POST', {
			...base,
			minLevel: '55',
			requestId: randomUUID(),
		});
		assert.equal(created.status, 202);
		await f.sync();
		const id = created.body.id;
		const post = f.discord.calls.find((c) => c.method === 'POST' && /\/messages$/.test(c.path));
		assert.ok(post.path.endsWith(`/channels/${group}/messages`));
		assert.equal(post.body.content, undefined);
		assert.deepEqual(post.body.allowed_mentions, { parse: [] });
		assert.match(post.body.embeds[0].description, /Nivel mínimo \*\*55\*\*/);

		// Level 50: refused privately with the level; no sign-up from Discord or the web.
		f.db.prepare("UPDATE characters SET level=50 WHERE id='char1'").run();
		const low = await f.press(ids.member, `rs:a:${id}`);
		assert.equal(low.body.data.flags, 64);
		assert.match(low.body.data.content, /nivel 55 o más\*\*\. \*\*Merlina\*\* está en nivel 50/);
		const web = await f.request(`/api/events/${id}/signup`, 'member', 'POST', {
			characterId: 'char1',
			className: 'Mago',
			specName: 'Escarcha',
		});
		assert.equal(web.status, 400);
		assert.match(web.body.error, /nivel 55/);
		assert.equal((await f.request('/api/events/' + id, 'member')).body.signups.length, 0);

		// Once levelled, the same button lets them in.
		f.db.prepare("UPDATE characters SET level=58 WHERE id='char1'").run();
		assert.match(
			(await f.press(ids.member, `rs:a:${id}`)).body.data.content,
			/Apuntado con \*\*Merlina\*\*/,
		);

		// A normal raid still goes to the raid channel and calls the raid role.
		const raid = await f.request('/api/events', 'raid_leader', 'POST', {
			...base,
			title: 'Núcleo de Magma',
			target: 'raid',
			requestId: randomUUID(),
		});
		await f.sync();
		const second = f.discord.calls.filter(
			(c) => c.method === 'POST' && /\/messages$/.test(c.path),
		)[1];
		assert.ok(second.path.endsWith(`/channels/${env.RAID_HELPER_CHANNEL_ID}/messages`));
		assert.equal(second.body.content, '<@&1550000000000000777>');
		assert.ok(raid.body.id);
	} finally {
		await f.close();
	}
});

test('«/grupo»: a raider builds a group run step by step in the private chat', async () => {
	const f = await fixture();
	try {
		const connected = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		const group = '1550997172982382999';
		f.discord.members[ids.member] = [RAIDER_ROLE];
		const config = { ...connected.body.config, enabled: true, groupChannelId: group };
		assert.equal((await f.request('/api/raid-bot', 'officer', 'PUT', { config })).status, 200);
		// Connecting again registers the command and opens the group channel to the bot.
		const again = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		assert.equal(again.body.report.command, 'ok');
		assert.equal(again.body.report.groupChannel, 'ok');
		const command = f.discord.calls.find((c) => c.method === 'PUT' && /\/commands$/.test(c.path));
		assert.equal(command.body[0].name, 'grupo');
		assert.deepEqual(command.body[0].contexts, [0, 1]);

		// In the private chat Discord sends the user, not the member.
		const dm = (userId, data, type = 3) => f.interact({ type, user: { id: userId }, data });
		const pick = (answer, values) =>
			dm(ids.member, {
				custom_id: answer.body.data.components[0].components[0].custom_id,
				...(values ? { values } : {}),
			});

		// Not a raider (in the server or in private): refused.
		const outsider = await f.interact({
			type: 2,
			guild_id: env.DISCORD_GUILD_ID,
			member: { roles: [], user: { id: ids.officer } },
			data: { name: 'grupo' },
		});
		assert.match(outsider.body.data.content, /Solo los \*\*Raiders\*\*/);
		assert.match((await dm(ids.guest, { name: 'grupo' }, 2)).body.data.content, /Solo los/);

		const start = await dm(ids.member, { name: 'grupo' }, 2);
		assert.equal(start.body.type, 4);
		assert.equal(start.body.data.flags, 64);
		assert.match(start.body.data.content, /paso 1 de 5[\s\S]*¿Qué mazmorra\?/);
		const options = start.body.data.components[0].components[0].options;
		assert.ok(options.length <= 25);
		const lbrs = options.find((o) => o.label === 'LBRS + UBRS').value;

		const day = await pick(start, [lbrs]);
		assert.equal(day.body.type, 7);
		assert.match(day.body.data.content, /🏰 LBRS \+ UBRS/);
		const tomorrow = day.body.data.components[0].components.find((b) => b.label === 'Mañana');
		const hour = await dm(ids.member, { custom_id: tomorrow.custom_id });
		assert.match(hour.body.data.content, /¿A qué hora\?/);
		// Late groups too: up to 02:00, marked as the small hours.
		const hourOptions = hour.body.data.components[0].components[0].options;
		assert.equal(hourOptions.length, 25);
		assert.equal(hourOptions.at(-1).label, '02:00 (de madrugada)');
		assert.ok(hourOptions.some((o) => o.value === '0100'));
		const level = await pick(hour, ['2230']);
		assert.match(level.body.data.content, /mañana a las 22:30/);
		const places = await pick(level, ['55']);
		// Lower and Upper: 10 places at most.
		assert.deepEqual(
			places.body.data.components[0].components[0].options.map((o) => o.value),
			['5', '10'],
		);
		assert.match((await pick(places, ['20'])).body.data.content, /¿Cuántas plazas\?/);
		const review = await pick(places, ['5']);
		assert.match(
			review.body.data.content,
			/LBRS \+ UBRS[\s\S]*mañana a las 22:30[\s\S]*nivel 55 o más[\s\S]*5 plazas/,
		);
		const publish = review.body.data.components[0].components.find((b) => b.label === 'Publicar');
		const done = await dm(ids.member, { custom_id: publish.custom_id });
		assert.match(done.body.data.content, /✅ \*\*Publicado/);
		// A second press publishes nothing more.
		assert.match(
			(await dm(ids.member, { custom_id: publish.custom_id })).body.data.content,
			/ya está publicado/,
		);
		await f.sync();
		const posts = f.discord.calls.filter((c) => c.method === 'POST' && /\/messages$/.test(c.path));
		assert.equal(posts.length, 1);
		assert.ok(posts[0].path.endsWith(`/channels/${group}/messages`));
		assert.equal(posts[0].body.content, undefined);
		assert.equal(posts[0].body.embeds[0].title, '⚔️ LBRS + UBRS');
		assert.match(posts[0].body.embeds[0].description, /Nivel mínimo \*\*55\*\*/);
		const event = f.db.prepare("SELECT * FROM raid_events WHERE title='LBRS + UBRS'").get();
		assert.equal(event.organizer_id, ids.member);
		assert.equal(event.category, 'Voluntaria');
		assert.equal(event.capacity, 5);
		const botDoc = JSON.parse(
			f.db.prepare('SELECT data FROM raid_bot_events WHERE event_id=?').get(event.id).data,
		);
		assert.equal(botDoc.group, true);

		// «Otra»: a form asks for the name, then the steps go on.
		const other = await pick(start, ['o']);
		assert.equal(other.body.type, 9);
		const named = await dm(
			ids.member,
			{
				custom_id: other.body.data.custom_id,
				components: [
					{ type: 1, components: [{ type: 4, custom_id: 'title', value: ' Llaves de\nScholo ' }] },
				],
			},
			5,
		);
		assert.match(named.body.data.content, /🏰 Llaves de Scholo[\s\S]*¿Qué día\?/);
		assert.match((await dm(ids.member, { custom_id: 'rg:q' })).body.data.content, /descartado/);

		// At most two open groups per raider.
		const build = async (time) => {
			let a = await dm(ids.member, { name: 'grupo' }, 2);
			a = await pick(a, ['20']);
			a = await dm(ids.member, {
				custom_id: a.body.data.components[0].components.find((b) => b.label === 'Mañana').custom_id,
			});
			a = await pick(a, [time]);
			a = await pick(a, ['0']);
			a = await pick(a, ['5']);
			return dm(ids.member, {
				custom_id: a.body.data.components[0].components.find((b) => b.label === 'Publicar')
					.custom_id,
			});
		};
		assert.match((await build('1800')).body.data.content, /Publicado/);
		assert.match((await build('1900')).body.data.content, /Ya tienes 2 grupos abiertos/);
	} finally {
		await f.close();
	}
});

test('«/grupo»: times after midnight belong to that night', () => {
	// Saturday 5 Dec, 23:00 in Madrid: «hoy a la 01:00» is Sunday 01:00, «mañana» Monday 01:00.
	const evening = Date.parse('2026-12-05T22:00:00Z');
	assert.equal(startOf('0-0100', evening), '2026-12-06T00:00:00.000Z');
	assert.equal(startOf('1-0100', evening), '2026-12-07T00:00:00.000Z');
	assert.equal(startOf('0-2230', evening), '2026-12-05T21:30:00.000Z');
	// Already past midnight (00:12): «hoy a la 01:00» is the night still running.
	const late = Date.parse('2026-12-05T23:12:00Z');
	assert.equal(startOf('0-0100', late), '2026-12-06T00:00:00.000Z');
	assert.equal(startOf('0-1200', late), '2026-12-06T11:00:00.000Z');
});

test('a full raid queues sign-ups and promotes them when a place frees up', async () => {
	const f = await fixture();
	try {
		const { id } = await published(f, 1);
		// Two validated characters: the player picks one, then its spec (none saved on the web).
		for (const [cid, name, cls] of [
			['char2', 'Thrall', 'Guerrero'],
			['char3', 'Garrosh', 'Brujo'],
		])
			f.db
				.prepare(
					"INSERT INTO characters(id,user_id,name,class,role,spec,source,synced_at,created_at) VALUES(?,?,?,?,'DPS melee','','battlenet',?,?)",
				)
				.run(cid, ids.officer, name, cls, new Date().toISOString(), new Date().toISOString());
		await f.press(ids.member, `rs:a:${id}`);
		const pick = await f.press(ids.officer, `rs:a:${id}`);
		assert.deepEqual(
			pick.body.data.components[0].components[0].options.map((o) => o.label),
			['Thrall', 'Garrosh'],
		);
		const spec = await f.press(ids.officer, `rs:p:${id}`, ['char2']);
		assert.match(spec.body.data.content, /elige tu especialización/);
		const queued = await f.press(
			ids.officer,
			spec.body.data.components[0].components[0].custom_id,
			['Armas'],
		);
		assert.match(queued.body.data.content, /en cola/);
		let event = (await f.request('/api/events/' + id, 'raid_leader')).body;
		assert.deepEqual(event.signups.map((s) => s.status).sort(), ['Confirmado', 'Suplente']);
		assert.equal(event.signups.find((s) => s.name === 'Thrall').registeredCharacter, true);
		assert.equal((await f.request('/api/events/' + id, 'raid_leader')).body.signups.length, 2);
		await f.press(ids.member, `rs:x:${id}`);
		event = (await f.request('/api/events/' + id, 'raid_leader')).body;
		assert.deepEqual(
			event.signups.map((s) => [s.name, s.status]),
			[['Thrall', 'Confirmado']],
		);
	} finally {
		await f.close();
	}
});

test('edits on the website reach the Discord message', async () => {
	const f = await fixture();
	try {
		const { id, config } = await published(f);
		const [messageId] = [...f.discord.messages][0];
		await deliverBotRenders(f.db, env, f.transport);

		// A character not validated with Battle.net cannot sign up from the website either.
		f.db.prepare("UPDATE characters SET source='manual' WHERE id='char1'").run();
		const manual = await f.request(`/api/events/${id}/signup`, 'member', 'POST', {
			characterId: 'char1',
			className: 'Mago',
			specName: 'Arcano',
			requestId: randomUUID(),
		});
		assert.equal(manual.status, 400);
		assert.match(manual.body.error, /Battle\.net/);
		f.db.prepare("UPDATE characters SET source='battlenet' WHERE id='char1'").run();
		// A sign-up made on the website.
		const signup = await f.request(`/api/events/${id}/signup`, 'member', 'POST', {
			characterId: 'char1',
			className: 'Mago',
			specName: 'Arcano',
			requestId: randomUUID(),
		});
		assert.equal(signup.status, 202);
		await f.sync();
		let event = (await f.request('/api/events/' + id, 'raid_leader')).body;
		assert.equal(event.signups[0].specName, 'Arcano');
		assert.equal(event.job, null);

		// Title and capacity.
		const begin = start();
		const edit = await f.request('/api/events/' + id, 'raid_leader', 'PATCH', {
			title: 'Guarida de Onyxia',
			start: begin,
			end: begin.replace('T23:00', 'T23:30'),
			capacity: 40,
			description: 'Capa de escamas obligatoria.',
			revision: event.revision,
			requestId: randomUUID(),
		});
		assert.equal(edit.status, 202);
		await f.sync();
		event = (await f.request('/api/events/' + id, 'raid_leader')).body;
		assert.equal(event.title, 'Guarida de Onyxia');
		assert.equal(event.capacity, 40);
		assert.equal(event.job, null);

		// The template: a renamed option, a new look and a role limit, applied to open events.
		const classes = config.classes.map((c) =>
			c.name === 'Suplente' ? { ...c, name: 'Banquillo', icon: '🛋️' } : c,
		);
		const roles = config.roles.map((r) => (r.name === 'Tanque' ? { ...r, limit: 2 } : r));
		const saved = await f.request('/api/raid-bot', 'officer', 'PUT', {
			config: { ...config, classes, roles, color: '#112233', groupBy: 'role' },
		});
		assert.equal(saved.status, 200);
		assert.equal(saved.body.updated, 1);

		assert.equal(await deliverBotRenders(f.db, env, f.transport), 1);
		const message = f.discord.messages.get(messageId);
		assert.equal(message.embeds[0].title, '⚔️ Guarida de Onyxia');
		assert.equal(message.embeds[0].color, 0x112233);
		assert.match(message.embeds[0].description, /Capa de escamas/);
		assert.match(message.embeds[0].description, /Tanque \*\*0\/2\*\*/);
		assert.match(message.embeds[0].description, /\*\*1\/40\*\* inscritos/);
		const labels = message.components.flatMap((row) => row.components).map((b) => b.label);
		assert.ok(labels.includes('Banquillo') && !labels.includes('Suplente'));
		event = (await f.request('/api/events/' + id, 'raid_leader')).body;
		assert.ok(event.classes.some((c) => c.name === 'Banquillo'));

		// An invalid template is refused whole.
		const broken = await f.request('/api/raid-bot', 'officer', 'PUT', {
			config: { ...config, classes: [...classes, { ...classes[0] }] },
		});
		assert.equal(broken.status, 400);

		// Cancelling deletes the message.
		const cancel = await f.request(`/api/events/${id}/cancel`, 'raid_leader', 'POST', {
			revision: event.revision,
			requestId: randomUUID(),
		});
		assert.equal(cancel.status, 202);
		await f.sync();
		assert.equal(f.discord.messages.size, 0);
		assert.equal(
			f.db.prepare('SELECT state FROM raid_events WHERE id=?').get(id).state,
			'Cancelada',
		);
		assert.match((await f.press(ids.member, `rs:a:${id}`)).body.data.content, /ya no existe/);
	} finally {
		await f.close();
	}
});

test('a publication Discord did not answer is retried without posting twice', async () => {
	const f = await fixture();
	try {
		const connected = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		await f.request('/api/raid-bot', 'officer', 'PUT', {
			config: { ...connected.body.config, enabled: true },
		});
		const begin = start();
		const created = await f.request('/api/events', 'raid_leader', 'POST', {
			title: 'Zul Gurub',
			start: begin,
			end: begin.replace('T23:00', 'T23:59'),
			category: 'Voluntaria',
			capacity: 20,
			requestId: randomUUID(),
		});
		// No permission in the channel: blocked with an explanation, nothing posted.
		f.discord.fail = 403;
		await f.sync();
		let event = (await f.request('/api/events/' + created.body.id, 'raid_leader')).body;
		assert.equal(event.job.status, 'blocked');
		assert.match(event.job.error, /permiso/);
		assert.equal(f.discord.messages.size, 0);
		// «Conectar» gives the bot its permission in the channel and queues the event again.
		const again = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		assert.equal(again.body.report.channel, 'ok');
		assert.equal(again.body.report.retried, 1);
		const grant = f.discord.calls.find((c) => c.method === 'PUT' && /\/permissions\//.test(c.path));
		assert.match(grant.path, /\/channels\/1550997172982382723\/permissions\/1550000000000000501$/);
		assert.equal(grant.body.type, 1);
		assert.equal(BigInt(grant.body.allow) & 2048n, 2048n);
		await f.sync();
		event = (await f.request('/api/events/' + created.body.id, 'raid_leader')).body;
		assert.equal(event.state, 'Abierta');
		assert.equal(f.discord.messages.size, 1);
	} finally {
		await f.close();
	}
});

test('grouped by role: tanks and healers first, DPS on a new row, long lists continue', () => {
	const config = defaultConfig();
	const doc = {
		title: 'Raid',
		startTime: 1796850000,
		classes: config.classes,
		roles: config.roles,
		look: { groupBy: 'role' },
		advancedSettings: { limit: 50 },
		signUps: [],
		nextSignup: 1,
	};
	const add = (name, className, specName) =>
		applySignup(doc, { userId: name, name, className, specName });
	add('Muro', 'Guerrero', 'Protección');
	add('Luz', 'Sacerdote', 'Sagrado');
	// 16 ranged DPS: more than one field holds with two custom emojis per line.
	for (let i = 0; i < 8; i++) add('Mago' + i, 'Mago', 'Escarcha');
	for (let i = 0; i < 8; i++) add('Cazador' + i, 'Cazador', 'Puntería');
	add('Furia', 'Guerrero', 'Furia');
	settle(doc);
	const emojis = new Proxy(
		{},
		{ get: (_, k) => (typeof k === 'string' ? '1572722630736347328' : undefined) },
	);
	const { fields } = renderMessage(doc, 'e1', emojis, '').embeds[0];
	const names = fields.map((f) => f.name.replace(/<:\w+:\d+>\s*/g, ''));
	const blank = '​';
	assert.deepEqual(names.slice(0, 3), ['Tanque (1)', 'Sanador (1)', blank]);
	// The first row closes with a full-width blank field, so the two lists get half the width each.
	assert.equal(fields[2].inline, false);
	assert.equal(names[3], 'DPS melee (1)');
	assert.equal(names[4], 'DPS distancia (16)');
	// One icon per line: the 16 ranged fit one field, so melee and ranged share the row at
	// half width (closed by a full-width blank) instead of wrapping in three narrow columns.
	const ranged = fields[4].value;
	assert.equal(fields.length, 5, 'no continuation column');
	for (const line of ranged.split('\n')) assert.equal(line.match(/<:\w+:\d+>/g).length, 1);
	assert.doesNotMatch(ranged, /más/);
	// Each member with a known level shows it next to the name, and a line explains it.
	const marked = renderMessage(
		doc,
		'e1',
		emojis,
		'',
		false,
		new Map([
			['Mago0', 38],
			['Mago1', 60],
		]),
	).embeds[0];
	assert.match(marked.fields[4].value, /Mago0 · 38\n/);
	assert.match(marked.fields[4].value, /Mago1 · 60$/m);
	assert.match(marked.fields[4].value, /Mago2$/m, 'no level, no mark');
	assert.doesNotMatch(marked.fields[4].value, /[⚠✅]/);
	assert.match(
		marked.description,
		/-# Al lado de cada nombre, su nivel \(se actualiza cada 8 horas\)/,
	);
	assert.doesNotMatch(renderMessage(doc, 'e1', emojis, '').embeds[0].description, /su nivel/);
	for (let i = 0; i < 8; i++) assert.match(ranged, new RegExp(`Mago${i}$`, 'm'));
	assert.ok(ranged.indexOf('Cazador0') < ranged.indexOf('Mago0'), 'template class order');
	for (const f of fields) assert.ok(f.value.length <= 1024);
	// A substitute shows their character's class and level.
	add('Banca', 'Suplente', '');
	const levels = new Map([['Banca', 45]]);
	levels.classes = new Map([['Banca', 'Guerrero']]);
	const bench = renderMessage(doc, 'e1', emojis, '', false, levels).embeds[0].fields.find((f) =>
		/Suplente/.test(f.name),
	);
	assert.match(bench.value, /^<:\w+:\d+> Banca · 45$/);
});

test('levels: same-name copies lose to the highest, and a level change redraws the call-up', () => {
	const db = openDatabase(':memory:'),
		now = new Date().toISOString();
	db.prepare(
		"INSERT INTO users(id,display_name,rank,updated_at) VALUES('u1','Zalgo','member',?)",
	).run(now);
	const char = db.prepare(
		"INSERT INTO characters(id,user_id,name,class,role,is_main,level,created_at) VALUES(?,'u1',?,'Sacerdote','Sanador',?,?,?)",
	);
	char.run('c1', 'Zalgo', 1, 40, now);
	char.run('c2', 'Zalgo', 0, 1, now);
	const doc = { signUps: [{ userId: 'u1', name: 'Zalgo Curas' }] };
	assert.equal(signupLevels(db, doc).get('u1'), 40);
	db.prepare(
		"INSERT INTO raid_events(id,channel_id,organizer_id,title,starts_at,state,updated_at) VALUES('e1','9','u1','Raid',?,'Abierta',?)",
	).run(now, now);
	db.prepare(
		"INSERT INTO raid_bot_events(event_id,message_id,channel_id,data) VALUES('e1','123','9',?)",
	).run(JSON.stringify(doc));
	const dirty = () =>
		db.prepare("SELECT dirty FROM raid_bot_events WHERE event_id='e1'").get().dirty;
	db.prepare("UPDATE characters SET level=60 WHERE id='c1'").run();
	assert.equal(dirty(), 1, 'crossing 45 redraws');
	db.prepare('UPDATE raid_bot_events SET dirty=0').run();
	db.prepare("UPDATE characters SET level=59 WHERE id='c1'").run();
	assert.equal(dirty(), 0, 'changes above 45 do not');
});

test('in a forum, each group run is its own post: tagged, renamed and archived at the end', async () => {
	const f = await fixture();
	try {
		const connected = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		const group = '1550997172982382999';
		f.discord.forums[group] = [
			{ id: '1550000000000004001', name: '🟢 Abierta' },
			{ id: '1550000000000004002', name: 'Llena' },
			{ id: '1550000000000004003', name: 'Cerrada' },
		];
		const general = '1550995679911092307';
		const config = {
			...connected.body.config,
			enabled: true,
			groupChannelId: group,
			groupNoticeChannelId: general,
			groupNoticeRoles: '1550000000000005001, 1550000000000005002',
		};
		assert.equal((await f.request('/api/raid-bot', 'officer', 'PUT', { config })).status, 200);
		const again = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		assert.equal(again.body.report.groupChannel, 'ok');
		// The bot may write in General, and the report names the role nobody can mention.
		assert.ok(
			f.discord.calls.some(
				(c) => c.method === 'PUT' && c.path.includes(`/channels/${general}/permissions/`),
			),
		);
		assert.deepEqual(again.body.report.groupNotice, ['Aspirante']);
		// Given «Mencionar todos los roles» by hand in General, the bot reaches both roles,
		// and syncing again keeps that permission instead of overwriting it.
		f.discord.overwrites[general] = [
			{
				id: '1550000000000000501',
				type: 1,
				allow: String(1024 + 2048 + 16384 + 65536 + 262144 + 131072),
			},
		];
		const before = f.discord.calls.length;
		const third = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		assert.deepEqual(third.body.report.groupNotice, []);
		assert.ok(
			!f.discord.calls
				.slice(before)
				.some((c) => c.method === 'PUT' && c.path.includes(`/channels/${general}/permissions/`)),
			'the hand-given permission stays',
		);
		assert.deepEqual(again.body.report.groupForum, []);
		const grant = f.discord.calls.find(
			(c) => c.method === 'PUT' && c.path.includes(`/channels/${group}/permissions/`),
		);
		assert.ok(BigInt(grant.body.allow) & 274877906944n, 'can write in the posts');

		const begin = start();
		const created = await f.request('/api/events', 'raid_leader', 'POST', {
			title: 'Lower + UBRS',
			start: begin,
			end: begin.replace('T23:00', 'T23:59'),
			category: 'Voluntaria',
			capacity: 1,
			target: 'group',
			minLevel: 55,
			requestId: randomUUID(),
		});
		assert.equal(created.status, 202);
		await f.sync();
		const id = created.body.id;
		const [threadId, post] = Object.entries(f.discord.threads)[0];
		assert.equal(post.parent_id, group);
		assert.match(post.name, /^Lower \+ UBRS · nivel 55\+ · \S+ \d+ \S+ 23:00$/);
		assert.deepEqual(post.applied_tags, ['1550000000000004001']);
		// General hears about it once, calling Raider and Aspirante, with a link to the post.
		const notices = f.discord.calls.filter(
			(c) => c.method === 'POST' && c.path.endsWith(`/channels/${general}/messages`),
		);
		assert.equal(notices.length, 1);
		assert.match(notices[0].body.content, /Nuevo grupo/);
		assert.match(notices[0].body.content, new RegExp(`<#${threadId}>`));
		assert.match(notices[0].body.content, /<@&1550000000000005001> <@&1550000000000005002>$/);
		assert.deepEqual(notices[0].body.allowed_mentions, {
			parse: [],
			roles: ['1550000000000005001', '1550000000000005002'],
		});
		assert.match(f.discord.messages.get(threadId).embeds[0].description, /Nivel mínimo/);
		// The website links to the post, not to the forum.
		const shown = (await f.request('/api/events/' + id, 'member')).body;
		assert.ok(shown.discordUrl.endsWith(`/${threadId}/${threadId}`));

		// «📣 Aviso»: only the organizer (or a raid leader) writes in the post, through a form.
		const noticeButton = f.discord.messages
			.get(threadId)
			.components.flatMap((r) => r.components)
			.find((b) => b.custom_id === `rs:n:${id}`);
		assert.ok(noticeButton && !noticeButton.disabled);
		assert.match(
			(await f.press(ids.member, `rs:n:${id}`)).body.data.content,
			/Solo quien creó el grupo/,
		);
		const form = await f.press(ids.raid_leader, `rs:n:${id}`);
		assert.equal(form.body.type, 9);
		const submit = (userId, text, roles = []) =>
			f.interact({
				type: 5,
				guild_id: env.DISCORD_GUILD_ID,
				member: { nick: 'Organizador', roles, user: { id: userId, username: 'user' } },
				data: {
					custom_id: form.body.data.custom_id,
					components: [{ type: 1, components: [{ type: 4, custom_id: 'text', value: text }] }],
				},
			});
		const posted = () =>
			f.discord.calls.filter(
				(c) => c.method === 'POST' && c.path.endsWith(`/channels/${threadId}/messages`),
			);
		const sentBefore = posted().length;
		// A forged form from someone else is refused as well.
		assert.match((await submit(ids.member, 'Hola @everyone')).body.data.content, /Solo quien/);
		assert.equal(posted().length, sentBefore);
		assert.match(
			(await submit(ids.raid_leader, 'Empezamos a las 22:30 @everyone')).body.data.content,
			/Aviso publicado/,
		);
		const sent = posted().at(-1).body;
		assert.equal(sent.content, '📣 **Aviso de Organizador:**\nEmpezamos a las 22:30 @everyone');
		assert.deepEqual(sent.allowed_mentions, { parse: [] });
		// A raid leader may write in any group's post.
		assert.match(
			(await submit(ids.member, 'Cambio de sitio', [LEADER_ROLE])).body.data.content,
			/Aviso publicado/,
		);

		// One place: the first sign-up fills it and the post shows «Llena».
		f.db.prepare("UPDATE characters SET level=58 WHERE id='char1'").run();
		assert.match((await f.press(ids.member, `rs:a:${id}`)).body.data.content, /Apuntado/);
		assert.equal(await deliverBotRenders(f.db, env, f.transport), 1);
		assert.deepEqual(post.applied_tags, ['1550000000000004002']);
		assert.ok(f.discord.messages.get(threadId).embeds[0].description);

		// Sign-ups close: «Cerrada», but the chat stays open until the run ends.
		const now = Math.floor(Date.now() / 1000);
		const shift = (startTime, endTime) =>
			f.db
				.prepare(
					"UPDATE raid_bot_events SET data=json_set(data,'$.startTime',?,'$.endTime',?),closes_at=0 WHERE event_id=?",
				)
				.run(startTime, endTime, id);
		shift(now - 60, now + 3600);
		assert.equal(await deliverBotRenders(f.db, env, f.transport), 1);
		assert.deepEqual(post.applied_tags, ['1550000000000004003']);
		assert.notEqual(post.archived, true);
		const row = f.db
			.prepare('SELECT closed,closes_at FROM raid_bot_events WHERE event_id=?')
			.get(id);
		assert.equal(row.closed, 0);
		assert.equal(row.closes_at, (now + 3600) * 1000);

		// The run is over: the post is archived and locked, and nothing wakes for it again.
		shift(now - 7200, now - 60);
		assert.equal(await deliverBotRenders(f.db, env, f.transport), 1);
		assert.equal(post.archived, true);
		assert.equal(post.locked, true);
		assert.equal(
			f.db.prepare('SELECT closed FROM raid_bot_events WHERE event_id=?').get(id).closed,
			1,
		);
		assert.equal(await deliverBotRenders(f.db, env, f.transport), 0);

		// Moved to a future date, the finished run opens again: same post, same sign-ups.
		const ago = (s) => new Date((now + s) * 1000).toISOString();
		f.db
			.prepare("UPDATE raid_events SET state='Finalizada',starts_at=?,ends_at=? WHERE id=?")
			.run(ago(-7200), ago(-60), id);
		let ended = (await f.request('/api/events/' + id, 'raid_leader')).body;
		const move = (when) =>
			f.request('/api/events/' + id, 'raid_leader', 'PATCH', {
				title: 'Lower + UBRS',
				start: when,
				end: when.replace('T23:00', 'T23:59'),
				capacity: 1,
				revision: ended.revision,
				requestId: randomUUID(),
			});
		assert.equal((await move('2020-01-01T23:00')).status, 400, 'a past date is refused');
		const later = start();
		assert.equal((await move(later)).status, 202);
		await f.sync();
		ended = (await f.request('/api/events/' + id, 'raid_leader')).body;
		assert.equal(ended.state, 'Abierta');
		assert.equal(ended.job, null);
		assert.equal(ended.signups.length, 1);
		assert.ok(await deliverBotRenders(f.db, env, f.transport));
		assert.equal(post.archived, false);
		assert.equal(post.locked, false);
		assert.ok(
			f.discord.messages.get(threadId).components[0].components.some((b) => !b.disabled),
			'the buttons work again',
		);
		assert.doesNotMatch(
			f.discord.messages.get(threadId).embeds[0].description,
			/Inscripciones cerradas/,
		);

		// Without «Gestionar hilos» the post cannot be deleted: it is marked cancelled instead.
		f.discord.fail = 403;
		await botProvider(f.db, env, f.transport).remove(threadId);
		assert.match(post.name, /^Cancelada · /);
		assert.equal(post.archived, true);
		const last = f.discord.messages.get(threadId);
		assert.match(last.content, /cancelada/);
		assert.ok(last.components[0].components.every((b) => b.disabled));
		assert.equal(
			f.db.prepare('SELECT removed FROM raid_bot_events WHERE event_id=?').get(id).removed,
			1,
		);
	} finally {
		await f.close();
	}
});

test('a message Discord keeps refusing waits a minute instead of waking the alarm every second', async () => {
	const f = await fixture();
	try {
		const { id } = await published(f);
		const row = () => f.db.prepare('SELECT * FROM raid_bot_events WHERE event_id=?').get(id);
		// Sign-ups have just closed, and Discord cannot find the channel.
		f.db
			.prepare('UPDATE raid_bot_events SET dirty=0,closed=0,closes_at=? WHERE event_id=?')
			.run(Date.now() - 1000, id);
		f.discord.fail = { status: 404, code: 10003 };
		assert.equal(await deliverBotRenders(f.db, env, f.transport), 0);
		assert.equal(row().removed, 0);
		assert.ok(nextBotRenderAt(f.db) > Date.now() + 50000, 'next try in a minute');
		assert.equal(await deliverBotRenders(f.db, env, f.transport), 0, 'nothing due meanwhile');

		// An event deleted on the website whose message is gone stops for good.
		f.db.prepare("UPDATE raid_events SET state='Eliminada' WHERE id=?").run(id);
		f.db
			.prepare('UPDATE raid_bot_events SET closes_at=? WHERE event_id=?')
			.run(Date.now() - 1000, id);
		f.discord.fail = { status: 404, code: 10003 };
		await deliverBotRenders(f.db, env, f.transport);
		assert.equal(row().removed, 1);
		assert.equal(nextBotRenderAt(f.db), null);
	} finally {
		await f.close();
	}
});

test('«/grupo»: a raid leader chooses between the groups forum and the raids channel', async () => {
	const f = await fixture();
	try {
		const connected = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		const group = '1550997172982382999';
		const config = { ...connected.body.config, enabled: true, groupChannelId: group };
		assert.equal((await f.request('/api/raid-bot', 'officer', 'PUT', { config })).status, 200);
		f.discord.members[ids.raid_leader] = [LEADER_ROLE];
		f.discord.members[ids.member] = [RAIDER_ROLE];
		const now = new Date().toISOString();
		f.db
			.prepare(
				"INSERT INTO characters(id,user_id,name,class,role,spec,level,source,synced_at,created_at) VALUES('lead1',?,'Lider','Guerrero','Tanque','Protección',60,'battlenet',?,?)",
			)
			.run(ids.raid_leader, now, now);
		const dm = (userId, data, type = 3) => f.interact({ type, user: { id: userId }, data });
		const pick = (who, answer, values) =>
			dm(who, {
				custom_id: answer.body.data.components[0].components[0].custom_id,
				...(values ? { values } : {}),
			});
		const press = (who, answer, label) =>
			dm(who, {
				custom_id: answer.body.data.components[0].components.find((b) => b.label === label)
					.custom_id,
			});
		const upTo = async (who) => {
			let a = await dm(who, { name: 'grupo' }, 2);
			const first = a.body.data.content;
			a = await pick(who, a, ['20']);
			a = await press(who, a, 'Mañana');
			a = await pick(who, a, ['2300']);
			a = await pick(who, a, ['60']);
			return [first, await pick(who, a, ['40'])];
		};

		// A raider goes straight to the review, in the forum.
		const [plain, review] = await upTo(ids.member);
		assert.match(plain, /paso 1 de 5/);
		assert.match(review.body.data.content, new RegExp(`Revisa tu grupo[\\s\\S]*<#${group}>`));

		// A raid leader gets a sixth step with both channels, and a seventh for the composition.
		const [first, where] = await upTo(ids.raid_leader);
		assert.match(first, /paso 1 de 7/);
		assert.match(where.body.data.content, /paso 6 de 7[\s\S]*¿Dónde se publica\?/);
		const labels = where.body.data.components[0].components.map((b) => b.label);
		assert.deepEqual(labels, ['🧭 Foro de grupos', '📅 Convocatorias']);
		const comp = await press(ids.raid_leader, where, '📅 Convocatorias');
		assert.match(comp.body.data.content, /paso 7 de 7[\s\S]*¿Composición\?/);
		const raidReview = await pick(ids.raid_leader, comp, ['23d']);
		assert.match(raidReview.body.data.content, /🛡️ 2 tanques de clases distintas · 3 sanadores/);
		assert.match(
			raidReview.body.data.content,
			new RegExp(`<#${env.RAID_HELPER_CHANNEL_ID}> como convocatoria oficial`),
		);
		const done = await press(ids.raid_leader, raidReview, 'Publicar');
		assert.match(done.body.data.content, /Publicado/);
		await f.sync();
		const event = f.db
			.prepare('SELECT * FROM raid_events WHERE organizer_id=?')
			.get(ids.raid_leader);
		assert.equal(event.channel_id, env.RAID_HELPER_CHANNEL_ID);
		assert.equal(event.category, 'Oficial');
		assert.equal(event.capacity, 40);
		const sent = f.discord.calls.find(
			(c) =>
				c.method === 'POST' && c.path.endsWith(`/channels/${env.RAID_HELPER_CHANNEL_ID}/messages`),
		);
		// The message shows the limits and that tanks must differ.
		assert.match(sent.body.embeds[0].description, /Tanque \*\*0\/2\*\*/);
		assert.match(sent.body.embeds[0].description, /Sanador \*\*0\/3\*\*/);
		assert.match(sent.body.embeds[0].description, /Tanque: de clases distintas/);

		// A raider cannot reach the raids channel by replaying a raid leader's button.
		const forged = await dm(ids.member, {
			custom_id: raidReview.body.data.components[0].components.find((b) => b.label === 'Publicar')
				.custom_id,
		});
		assert.match(forged.body.data.content, /Solo los/);
	} finally {
		await f.close();
	}
});

test('composition: full tank and healer roles and repeated tank classes are refused', async () => {
	const { defaultConfig, applyComposition, applySignup, composition, settle } =
		await import('../src/raid-bot.mjs');
	const config = defaultConfig();
	const c = composition({ tanks: 2, healers: 2, distinctTanks: true });
	const { roles, distinct } = applyComposition(config.roles, c);
	assert.deepEqual(distinct, ['Tanque']);
	const doc = settle({
		advancedSettings: { limit: 10 },
		classes: config.classes,
		roles,
		distinctRoles: distinct,
		signUps: [],
		nextSignup: 1,
	});
	const tankSpec = (cls) =>
		config.classes.find((x) => x.name === cls).specs.find((s) => s.roleName === 'Tanque').name;
	const healSpec = (cls) =>
		config.classes.find((x) => x.name === cls).specs.find((s) => s.roleName === 'Sanador').name;
	const sign = (userId, className, specName) => {
		applySignup(doc, { userId, name: userId, className, specName });
		settle(doc);
	};
	sign('u1', 'Paladín', tankSpec('Paladín'));
	// A second paladin tank: refused, the tanks must be of different classes.
	assert.throws(() => sign('u2', 'Paladín', tankSpec('Paladín')), /clases distintas/);
	sign('u2', 'Guerrero', tankSpec('Guerrero'));
	// Two tanks: the role is full.
	assert.throws(
		() => sign('u3', 'Druida', tankSpec('Druida')),
		/Ya no quedan plazas de \*\*Tanque\*\* \(2\/2\)/,
	);
	sign('u4', 'Sacerdote', healSpec('Sacerdote'));
	sign('u5', 'Paladín', healSpec('Paladín'));
	assert.throws(() => sign('u6', 'Druida', healSpec('Druida')), /Sanador/);
	// DPS fill the rest; and as a bench option anyone may still sign up.
	sign('u6', 'Mago', config.classes.find((x) => x.name === 'Mago').specs[0].name);
	sign('u7', 'Suplente', '');
	assert.equal(doc.signUps.length, 6);
	// A tank changing spec keeps the place: their own sign-up does not count against them.
	sign('u1', 'Paladín', tankSpec('Paladín'));
	// When a tank leaves, the place opens again.
	doc.signUps = doc.signUps.filter((s) => s.userId !== 'u2');
	settle(doc);
	sign('u3', 'Druida', tankSpec('Druida'));
	assert.equal(
		doc.signUps.filter((s) => s.roleName === 'Tanque' && s.status === 'primary').length,
		2,
	);
	assert.equal(composition({}), null);
	assert.throws(() => composition({ tanks: 50 }), /tanques/);
});

test('a full group run sends newcomers to «Suplente»; official raids keep their queue', () => {
	const config = defaultConfig();
	const mage = config.classes.find((x) => x.name === 'Mago').specs[0].name;
	const make = (extra) =>
		settle({
			advancedSettings: { limit: 2 },
			classes: config.classes,
			roles: config.roles,
			signUps: [],
			nextSignup: 1,
			...extra,
		});
	const sign = (doc, userId, className = 'Mago', specName = mage) => {
		applySignup(doc, { userId, name: userId, className, specName });
		settle(doc);
	};
	const group = make({ group: true });
	sign(group, 'u1');
	sign(group, 'u2');
	assert.throws(() => sign(group, 'u3'), /El grupo está completo \(2\/2\)[\s\S]*Suplente/);
	// As a substitute, no limit; and those inside may still change spec.
	sign(group, 'u3', 'Suplente', '');
	sign(group, 'u4', 'Suplente', '');
	sign(group, 'u1');
	assert.equal(group.signUps.length, 4);
	// Someone leaves: the place is free for whoever presses «Apuntarme» first.
	group.signUps = group.signUps.filter((s) => s.userId !== 'u2');
	settle(group);
	sign(group, 'u5');
	assert.equal(group.signUps.find((s) => s.userId === 'u3').className, 'Suplente');
	// Older group runs are known by their forum post.
	const old = make({ forum: { state: 'open' } });
	sign(old, 'u1');
	sign(old, 'u2');
	assert.throws(() => sign(old, 'u3'), /completo/);
	// An official raid still queues.
	const raid = make({});
	sign(raid, 'u1');
	sign(raid, 'u2');
	sign(raid, 'u3');
	assert.equal(raid.signUps.find((s) => s.userId === 'u3').status, 'queued');
});

test('the read-only raids API answers only with its key and shows no Discord IDs', async () => {
	const key = 'k'.repeat(40);
	env.RAIDS_API_KEY = key;
	const f = await fixture();
	try {
		const { id } = await published(f);
		assert.match((await f.press(ids.member, `rs:a:${id}`)).body.data.content, /Apuntado/);
		const get = (headers = {}, method = 'GET') =>
			fetch(f.address + '/api/v1/raids', { method, headers });
		// Without the secret installed the route does not exist.
		assert.equal(raidsFeedReady({}), false);
		assert.equal((await get()).status, 401);
		assert.equal((await get({ Authorization: 'Bearer ' + 'x'.repeat(40) })).status, 401);
		assert.equal((await get({ Authorization: 'Bearer ' + key }, 'POST')).status, 405);
		const ok = await get({ 'X-API-Key': key });
		assert.equal(ok.status, 200);
		assert.equal(ok.headers.get('access-control-allow-origin'), '*');
		const data = await ok.json();
		const raid = data.raids.find((r) => r.id === id);
		assert.equal(raid.title, 'Núcleo de Magma');
		assert.equal(raid.state, 'Abierta');
		assert.ok(raid.startsAt && raid.endsAt);
		assert.deepEqual(raid.signups, [
			{
				character: 'Merlina',
				class: 'Mago',
				spec: 'Escarcha',
				role: 'DPS distancia',
				response: 'Confirmado',
			},
		]);
		assert.doesNotMatch(JSON.stringify(data), new RegExp(ids.member));
	} finally {
		delete env.RAIDS_API_KEY;
		await f.close();
	}
});

test('«/grupo»: the raid of 10 comes ready-made and the call-up shows what the group covers', async () => {
	const f = await fixture();
	try {
		const connected = await f.request('/api/raid-bot/connect', 'officer', 'POST', {});
		const group = '1550997172982382999';
		const ten = '1550997172982383010';
		f.discord.members[ids.member] = [RAIDER_ROLE];
		const config = {
			...connected.body.config,
			enabled: true,
			groupChannelId: group,
			raid10ChannelId: ten,
		};
		assert.equal((await f.request('/api/raid-bot', 'officer', 'PUT', { config })).status, 200);
		assert.equal(
			(await f.request('/api/raid-bot/connect', 'officer', 'POST', {})).body.report.raid10Channel,
			'ok',
		);
		const dm = (data, type = 3) => f.interact({ type, user: { id: ids.member }, data });
		const pick = (answer, values) =>
			dm({ custom_id: answer.body.data.components[0].components[0].custom_id, values });
		const start = await dm({ name: 'grupo' }, 2);
		const options = start.body.data.components[0].components[0].options;
		assert.ok(options.length <= 25);
		assert.equal(options[0].label, '⚔️ Raid de 10 · Barrow Deeps');
		const day = await pick(start, [options[0].value]);
		assert.match(day.body.data.content, /paso 2 de 3[\s\S]*¿Qué día\?/);
		const hour = await dm({
			custom_id: day.body.data.components[0].components.find((b) => b.label === 'Mañana').custom_id,
		});
		// After the time, straight to the review: level 60, 10 places, 2 tanks and 2 healers.
		const review = await pick(hour, ['2300']);
		assert.match(
			review.body.data.content,
			/Revisa tu grupo[\s\S]*Raid de 10 · Barrow Deeps[\s\S]*nivel 60 o más[\s\S]*10 plazas[\s\S]*2 tanques · 2 sanadores · 6 DPS[\s\S]*ralentizar/,
		);
		const done = await dm({
			custom_id: review.body.data.components[0].components.find((b) => b.label === 'Publicar')
				.custom_id,
		});
		assert.match(done.body.data.content, /Publicado/);
		await f.sync();
		const event = f.db.prepare("SELECT * FROM raid_events WHERE title LIKE 'Raid de 10%'").get();
		assert.equal(event.capacity, 10);
		const doc = JSON.parse(
			f.db.prepare('SELECT data FROM raid_bot_events WHERE event_id=?').get(event.id).data,
		);
		assert.equal(doc.utility, true);
		assert.equal(doc.minLevel, 60);
		assert.equal(doc.group, true);
		assert.equal(doc.roles.find((r) => r.name === 'Tanque').limit, 2);
		assert.equal(doc.roles.find((r) => r.name === 'Sanador').limit, 2);
		const post = f.discord.calls.find(
			(c) => c.method === 'POST' && c.path.endsWith(`/channels/${ten}/messages`),
		);
		assert.match(post.body.embeds[0].description, /🧊 Ralentizar ❌[\s\S]*Falta: ralentizar/);

		// A raid leader chooses between Busco grupo 10 and the raids channel, then the review.
		f.discord.members[ids.raid_leader] = [LEADER_ROLE];
		const lead = (data, type = 3) => f.interact({ type, user: { id: ids.raid_leader }, data });
		let a = await lead({ name: 'grupo' }, 2);
		a = await lead({
			custom_id: a.body.data.components[0].components[0].custom_id,
			values: ['r10'],
		});
		assert.match(a.body.data.content, /paso 2 de 4/);
		a = await lead({
			custom_id: a.body.data.components[0].components.find((b) => b.label === 'Mañana').custom_id,
		});
		a = await lead({
			custom_id: a.body.data.components[0].components[0].custom_id,
			values: ['2330'],
		});
		assert.match(a.body.data.content, new RegExp(`paso 4 de 4[\\s\\S]*🔟 <#${ten}>`));
		const where = a.body.data.components[0].components.map((b) => b.label);
		assert.deepEqual(where, ['🔟 Busco grupo 10', '📅 Convocatorias']);
		a = await lead({
			custom_id: a.body.data.components[0].components.find((b) => b.label === '🔟 Busco grupo 10')
				.custom_id,
		});
		assert.match(
			a.body.data.content,
			new RegExp(`Revisa tu grupo[\\s\\S]*2 tanques · 2 sanadores[\\s\\S]*<#${ten}>`),
		);
	} finally {
		await f.close();
	}
});

test('raid of 10: the call-up marks slow, curses, poisons and a DPS who can heal', () => {
	const config = defaultConfig();
	const doc = {
		title: 'Raid de 10',
		startTime: 1796850000,
		classes: config.classes,
		roles: config.roles,
		look: {},
		utility: true,
		advancedSettings: { limit: 10 },
		signUps: [],
		nextSignup: 1,
	};
	const add = (name, className, specName) =>
		applySignup(doc, { userId: name, name, className, specName });
	const text = () => renderMessage(settle(doc), 'e1', {}, '').embeds[0].description;
	add('Muro', 'Guerrero', 'Protección');
	add('Luz', 'Sacerdote', 'Sagrado');
	// A warrior slows (Hamstring); a holy priest is a healer, not a DPS who heals.
	assert.match(
		text(),
		/🧊 Ralentizar ✅ {2}· {2}🧿 Maldiciones ❌ {2}· {2}🧪 Venenos ❌ {2}· {2}💚 DPS que cura ❌/,
	);
	assert.match(
		text(),
		/Falta: maldiciones \(mago o druida\); venenos \(druida, chamán o paladín\)/,
	);
	add('Rayo', 'Chamán', 'Elemental');
	add('Hielo', 'Mago', 'Escarcha');
	assert.match(text(), /Maldiciones ✅[\s\S]*Venenos ✅[\s\S]*DPS que cura ✅/);
	assert.doesNotMatch(text(), /Falta:/);
	// Substitutes bring nothing until they take a place.
	doc.signUps = doc.signUps.filter((s) => s.userId === 'Muro');
	add('Banco', 'Suplente', '');
	assert.match(text(), /Maldiciones ❌/);
});
