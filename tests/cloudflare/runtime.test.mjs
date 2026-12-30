import { openDatabase } from '../../src/db.mjs';
import { restoreRecovery } from '../../src/recovery.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

test(
	'Cloudflare SQLite: permissions, writes, rollback, assets and persistence after restart',
	{ timeout: 120000 },
	async () => {
		const directory = await mkdtemp(join(tmpdir(), 'darkness-worker-'));
		let runtime;
		try {
			execFileSync(
				process.execPath,
				[
					'node_modules/wrangler/bin/wrangler.js',
					'deploy',
					'tests/cloudflare/fixture.mjs',
					'--dry-run',
					'--outdir',
					join(directory, 'bundle'),
				],
				{
					env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
					stdio: 'pipe',
				},
			);
			const options = {
				modulesRoot: join(directory, 'bundle'),
				modules: [
					{ type: 'ESModule', path: join(directory, 'bundle/fixture.js') },
					...(await readdir(join(directory, 'bundle')))
						.filter((file) => file.endsWith('.sql'))
						.map((file) => ({ type: 'Text', path: join(directory, 'bundle', file) })),
				],
				compatibilityDate: '2026-10-08',
				compatibilityFlags: ['nodejs_compat'],
				durableObjects: { GUILD: { className: 'Guild', useSQLite: true } },
				resourcePersistencePath: join(directory, 'storage'),
				isolatedResourcePersistencePath: join(directory, 'storage'),
				name: 'darkness-integration',
				bindings: {
					APP_ORIGIN: 'https://guild.example',
					GM_NOTIFICATIONS_ENABLED: 'true',
					DISCORD_GM_WEBHOOK_URL:
						'https://discord.com/api/webhooks/1550997172982382723/runtime-token',
					DISCORD_CLIENT_ID: 'test-id',
					DISCORD_CLIENT_SECRET: 'test-secret',
					DISCORD_GUILD_ID: 'test-guild',
				},
				outboundService: async (request) => {
					if (new URL(request.url).hostname === 'discord.com') {
						const payload = await request.json();
						assert.match(payload.content, /Nueva solicitud de reclutamiento/);
						assert.match(payload.content, /panel\?tab=applications&record=/);
						assert.ok(!payload.content.includes('private-discord-handle'));
						return Response.json({ id: '1550997172982382724' });
					}
					assert.equal(new URL(request.url).hostname, 'raid-helper.xyz');
					return Response.json({ pages: 0, postedEvents: [] });
				},
				serviceBindings: {
					ASSETS: async (request) => {
						const path = new URL(request.url).pathname;
						return new Response(
							await readFile(resolve('public', path === '/' ? 'index.html' : path.slice(1))),
						);
					},
				},
			};
			runtime = new Miniflare(convertV4MiniflareOptions(options));
			const request = (path, options) =>
				runtime.dispatchFetch('https://guild.example' + path, options);
			assert.equal((await request('/api/health')).status, 200);
			const oldAddress = await runtime.dispatchFetch('https://old.example/raids?view=next', {
				redirect: 'manual',
			});
			assert.equal(oldAddress.status, 301);
			assert.equal(oldAddress.headers.get('location'), 'https://guild.example/raids?view=next');
			assert.equal(
				(
					await runtime.dispatchFetch('https://old.example/api/settings', {
						method: 'PUT',
						body: '{}',
					})
				).status,
				409,
			);
			const sync = await (await request('/__test/raid-sync')).json();
			assert.equal(sync.error, '');
			assert.ok(sync.last_success);
			assert.equal((await request('/panel')).status, 401);
			assert.equal((await request('/perfil')).status, 401);
			assert.equal((await request('/api/export')).status, 401);
			for (const path of [
				'/',
				'/reclutamiento',
				'/app.js',
				'/home-events.js',
				'/components.js',
				'/specs.js',
				'/roster-ui.js',
				'/assets/icons/mage.webp',
				'/assets/icons/spec/spec_frost.webp',
				'/public-views.js',
				'/public-layout.js',
				'/profile-view.js',
				'/panel-view.js',
				'/assets/guild-logo.webp',
			])
				assert.equal((await request(path)).status, 200);
			// Static files skip the Durable Object but keep the app's headers and cache policy.
			const script = await request('/app.js');
			assert.equal(script.headers.get('content-type'), 'text/javascript; charset=utf-8');
			assert.equal(script.headers.get('cache-control'), 'no-cache');
			assert.match(script.headers.get('content-security-policy'), /default-src 'self'/);
			assert.equal(script.headers.get('x-frame-options'), 'DENY');
			assert.match(await script.text(), /serviceWorker/);
			const image = await request('/assets/guild-logo.webp', { method: 'HEAD' });
			assert.equal(image.headers.get('content-type'), 'image/webp');
			assert.match(image.headers.get('cache-control'), /max-age=86400/);
			assert.equal((await request('/missing-file.js')).status, 404);
			const homepage = await request('/');
			assert.equal(homepage.headers.get('x-robots-tag'), 'index, follow');
			assert.match(await homepage.text(), /rel="canonical"/);
			const map = await request('/sitemap.xml');
			assert.equal(map.status, 200);
			assert.match(await map.text(), /guild.example\/reclutamiento/);
			assert.match(await (await request('/robots.txt')).text(), /Sitemap:/);
			assert.match((await request('/api/public')).headers.get('x-robots-tag'), /noindex/);
			const sessions = await (await request('/__test/seed')).json();
			const headers = (rank) => ({
				cookie: 'session=' + sessions[rank].raw,
				origin: 'https://guild.example',
				'content-type': 'application/json',
				'x-csrf-token': sessions[rank].csrf,
			});
			assert.equal((await (await request('/api/events')).json()).events.length, 0);
			const eventList = await (await request('/api/events', { headers: headers('leader') })).json();
			assert.equal(eventList.events[0].title, 'Private runtime raid');
			assert.equal(
				(
					await request('/api/events/runtime-event/metadata', {
						method: 'PATCH',
						headers: headers('member'),
						body: JSON.stringify({
							category: 'Oficial',
							roster: 'Grupo 1',
							public: true,
							revision: eventList.events[0].revision,
						}),
					})
				).status,
				403,
			);
			const candidate = {
				name: 'Applicant',
				discord: 'private-discord-handle',
				character: 'Test character',
				class: 'Mago',
				role: 'DPS distancia',
				availability: 'Noches',
				experience: 'Classic',
				reason: 'Jugar en equipo',
				additional: 'private-detail',
				consent: true,
			};
			const submit = (value) => ({
				method: 'POST',
				headers: { origin: 'https://guild.example', 'content-type': 'application/json' },
				body: JSON.stringify(value),
			});
			assert.equal(
				(await request('/api/applications', submit({ ...candidate, consent: false }))).status,
				400,
			);
			const sent = await request('/api/applications', submit(candidate));
			assert.equal(sent.status, 201);
			const application = await sent.json();
			const notices = await (
				await request('/api/gm-notifications', { headers: headers('leader') })
			).json();
			assert.equal(notices.rows[0].target_id, application.id);
			assert.equal(notices.rows[0].status, 'pending');
			const delivery = await (await request('/__test/gm-deliver')).json();
			assert.equal(delivery[0].status, 'delivered', JSON.stringify(delivery));
			assert.equal((await request('/api/applications')).status, 401);
			assert.equal(
				(await request('/api/applications', { headers: headers('member') })).status,
				403,
			);
			assert.equal(
				(
					await request('/api/applications/' + application.id, {
						method: 'PATCH',
						headers: headers('leader'),
						body: JSON.stringify({ status: 'Contactado', notes: 'private-review' }),
					})
				).status,
				200,
			);
			const projection = await (await request('/api/public')).text();
			assert.ok(!projection.includes('private-'));
			await request('/api/settings', {
				method: 'PUT',
				headers: headers('leader'),
				body: JSON.stringify({ recruitmentOpen: false }),
			});
			assert.equal((await request('/api/applications', submit(candidate))).status, 409);
			assert.equal((await request('/api/export', { headers: headers('member') })).status, 403);
			const update = {
				method: 'PUT',
				headers: headers('leader'),
				body: JSON.stringify({ server: 'Persistence test' }),
			};
			assert.equal(
				(
					await request('/api/settings', {
						...update,
						headers: { ...update.headers, origin: 'https://attacker.example' },
					})
				).status,
				403,
			);
			assert.equal(
				(
					await request('/api/settings', {
						...update,
						headers: { ...update.headers, 'x-csrf-token': 'wrong' },
					})
				).status,
				403,
			);
			assert.equal((await request('/api/settings', update)).status, 200);
			assert.equal((await (await request('/__test/rollback')).json()).display_name, 'leader');
			const order = await (await request('/__test/rerun-hyjal-order-migration')).json();
			assert.deepEqual(
				order.map((b) => [b.id, b.name, b.status]),
				[
					['b2', 'Bandalar', 'Derrotado'],
					['b1', 'Nythus the Dreambound', 'Derrotado'],
					['b0', 'The Wild King', 'Derrotado'],
				],
			);
			const migrated = await (await request('/__test/rerun-loot-officer-migration')).json();
			assert.ok(migrated.before > 0);
			assert.equal(migrated.after, migrated.before);
			assert.equal(migrated.organizer, 'leader');
			assert.equal(migrated.rank, 'loot_officer');
			assert.equal(migrated.orphanRejected, true);
			const oauth = await request('/auth/discord', { redirect: 'manual' });
			assert.equal(oauth.status, 302);
			assert.match(oauth.headers.get('set-cookie'), /HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
			assert.equal(
				new URL(oauth.headers.get('location')).searchParams.get('redirect_uri'),
				'https://guild.example/auth/discord/callback',
			);
			assert.equal(
				(
					await request('/api/settings', {
						...update,
						body: JSON.stringify({ about: 'x'.repeat(33000) }),
					})
				).status,
				413,
			);
			await runtime.dispose();
			runtime = new Miniflare(convertV4MiniflareOptions(options));
			assert.equal(
				(await (await request('/api/public')).json()).settings.server,
				'Persistence test',
			);
			assert.equal(
				(await (await request('/api/me', { headers: headers('leader') })).json()).user.rank,
				'leader',
			);
			const persisted = await (
				await request('/api/applications', { headers: headers('leader') })
			).json();
			assert.equal(persisted.length, 1);
			assert.equal(persisted[0].id, application.id);
			assert.equal(persisted[0].status, 'Contactado');
			assert.equal(persisted[0].notes, 'private-review');
			assert.equal(persisted[0].data.discord, candidate.discord);
			assert.equal((await (await request('/api/public')).json()).settings.recruitmentOpen, false);
			const snapshotResponse = await request('/api/export', { headers: headers('leader') });
			assert.equal(snapshotResponse.status, 200);
			const restored = openDatabase(':memory:');
			try {
				const report = restoreRecovery(restored, await snapshotResponse.json());
				assert.equal(report.verified, true);
				assert.ok(report.counts.applications > 0);
				assert.ok(report.counts.raid_events > 0);
				assert.equal(report.counts.guide_providers, 3);
			} finally {
				restored.close();
			}
			// Migration 007 runs inside the Durable Object: armory routes answer on its SQLite.
			assert.equal((await request('/api/armory/characters')).status, 401);
			const armory = await request('/api/armory/characters', { headers: headers('member') });
			assert.equal(armory.status, 200);
			assert.deepEqual(await armory.json(), []);
			assert.equal(
				(await request('/api/armory/guides', { headers: headers('member') })).status,
				403,
			);
			assert.equal(
				(await (await request('/api/armory/guides', { headers: headers('leader') })).json())
					.providers.length,
				3,
			);
		} finally {
			await runtime?.dispose();
			await rm(directory, { recursive: true, force: true });
		}
	},
);
