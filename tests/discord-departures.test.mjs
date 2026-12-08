import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db.mjs';
import { issueSession } from '../src/auth.mjs';
import { syncDiscordDepartures, nextDeparturesAt } from '../src/discord-departures.mjs';
import { publicRoster, raiderListUsers } from '../src/raider-list.mjs';

// Test-only values: a fake bot token of the right shape and made-up Discord ids.
const env = { DISCORD_BOT_TOKEN: 'x'.repeat(60), DISCORD_GUILD_ID: '100000000000000001' };
const id = (n) => String(200000000000000000n + BigInt(n));
const [ANA, LEO, EVA] = [id(1), id(2), id(3)];

function fixture() {
	const db = openDatabase(':memory:');
	for (const [uid, name, rank] of [
		[ANA, 'Ana', 'raider'],
		[LEO, 'Leo', 'raider'],
		[EVA, 'Eva', 'member'],
		['manual:1', 'A mano', 'visitor'],
	])
		db.prepare('INSERT INTO users VALUES(?,?,?,?)').run(uid, name, rank, '2026-12-01');
	db.prepare(
		`INSERT INTO characters(id,user_id,name,class,role,is_main,source,created_at) VALUES
		('a1',?,'Anaroca','Guerrero','Tanque',1,'battlenet','2026-12-01'),
		('a2',?,'Analter','Mago','DPS distancia',0,'battlenet','2026-12-02'),
		('l1',?,'Leoluz','Paladín','Sanador',1,'battlenet','2026-12-01'),
		('e1',?,'Evasombra','Pícaro','DPS melee',1,'battlenet','2026-12-01'),
		('m1','manual:1','Amano','Brujo','DPS distancia',1,'staff','2026-12-01')`,
	).run(ANA, ANA, LEO, EVA);
	const raw = {
		classes: [
			{ name: 'Tank', type: 'class' },
			{ name: 'Absence', type: 'default' },
		],
		signUps: [
			{ id: 11, userId: ANA, name: 'Anaroca', className: 'Tank', status: 'primary' },
			{ id: 12, userId: LEO, name: 'Leoluz', className: 'Tank', status: 'primary' },
			{ id: 13, userId: EVA, name: 'Evasombra', className: 'Absence', status: 'primary' },
		],
	};
	db.prepare(
		"INSERT INTO raid_events(id,external_id,channel_id,organizer_id,title,starts_at,state,raw,updated_at) VALUES('lr','900','ch','gm','Lista de Raiders','2030-01-01T22:00:00Z','Abierta',?,'2026-12-01')",
	).run(JSON.stringify(raw));
	return db;
}
// Discord's member list, one page: whoever is still on the server plus some others.
const members = (ids) => async () =>
	new Response(
		JSON.stringify(
			[...ids, ...Array.from({ length: 20 }, (_, i) => id(100 + i))].map((u) => ({
				user: { id: u },
				roles: [],
			})),
		),
	);

test('whoever left Discord is archived, demoted and taken off open call-ups', async () => {
	const db = fixture();
	issueSession(db, LEO);
	const removed = await syncDiscordDepartures(db, env, members([ANA, EVA]));
	assert.deepEqual(
		removed.map((r) => [r.name, r.archived, r.events]),
		[['Leo', 1, ['Lista de Raiders']]],
	);
	assert.equal(db.prepare('SELECT rank FROM users WHERE id=?').get(LEO).rank, 'visitor');
	assert.equal(db.prepare('SELECT count(*) n FROM sessions WHERE user_id=?').get(LEO).n, 0);
	assert.ok(db.prepare("SELECT archived_at FROM characters WHERE id='l1'").get().archived_at);
	const job = db.prepare('SELECT * FROM raid_jobs').get();
	assert.deepEqual(
		[job.actor_id, job.kind, JSON.parse(job.payload)],
		['system', 'remove_signup', { signupId: '12', userId: LEO }],
	);
	// Players still on the server and manual entries without Discord stay as they were.
	assert.equal(
		db.prepare('SELECT count(*) n FROM characters WHERE archived_at IS NULL').get().n,
		4,
	);
	assert.ok(db.prepare("SELECT 1 FROM audit WHERE action='member.left_discord'").get());
	// Once a day: the next run waits about 24 hours.
	assert.ok(nextDeparturesAt(db) > Date.now() + 23 * 3600 * 1000);
	assert.equal(await syncDiscordDepartures(db, env, members([])), null);
});

test('a Discord failure or a suspicious member list touches nobody', async () => {
	const db = fixture();
	assert.equal(
		await syncDiscordDepartures(db, env, async () => new Response('{}', { status: 403 })),
		null,
	);
	// Everyone gone at once looks like an outage, not departures.
	assert.equal(await syncDiscordDepartures(db, env, members([]), { force: true }), null);
	assert.equal(
		db.prepare('SELECT count(*) n FROM characters WHERE archived_at IS NULL').get().n,
		5,
	);
	assert.equal(
		db.prepare("SELECT count(*) n FROM audit WHERE action='discord.departures.skipped'").get().n,
		2,
	);
	// Without a bot configured nothing runs.
	assert.equal(await syncDiscordDepartures(db, {}, members([])), null);
});

test('the roster shows the Lista de Raiders, one card per player with alts folded', () => {
	const db = fixture();
	// Eva answered «Ausente»: she is not on the list.
	assert.deepEqual([...raiderListUsers(db)].sort(), [ANA, LEO].sort());
	assert.deepEqual(publicRoster(db), [
		{
			id: 'a1',
			name: 'Anaroca',
			class: 'Guerrero',
			role: 'Tanque',
			alts: [{ id: 'a2', name: 'Analter', class: 'Mago', role: 'DPS distancia' }],
		},
		{ id: 'l1', name: 'Leoluz', class: 'Paladín', role: 'Sanador', alts: [] },
	]);
	// Without the call-up, every player counts.
	db.prepare("UPDATE raid_events SET state='Eliminada'").run();
	assert.equal(raiderListUsers(db), null);
	assert.deepEqual(
		publicRoster(db).map((p) => p.name),
		['Amano', 'Anaroca', 'Evasombra', 'Leoluz'],
	);
});
