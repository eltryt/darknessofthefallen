import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAddonExport } from '../public/addon-export.js';
import { parseGuide, rankOf } from '../scripts/build-dotfsync-bis.mjs';

const now = new Date('2026-12-18T20:00:00Z');

const catalog = {
	raids: [
		{
			name: 'Cima Hyjal',
			bosses: [
				{
					name: 'Kathris the Haunted',
					items: [{ id: 278450, name: 'Phantomspeaker Mask' }],
				},
			],
		},
	],
};
const roster = [
	{ id: 'c1', user_id: 'u1', name: 'Velmora', class: 'Brujo' },
	{ id: 'c2', user_id: 'u2', name: 'Nyssa', surname: 'Lunargenta', class: 'Mago' },
];
const wish = (characterId, characterName, item, status, extra = {}) => ({
	data: { characterId, characterName, item, status, priority: 2, ...extra },
});

test('addon export: raiders, wishes and items in the line format the addon reads', () => {
	const now = new Date('2026-12-18T20:00:00Z');
	const { text, wishes, raiders, items, missing } = buildAddonExport({
		catalog,
		roster,
		now,
		attendance: { metrics: { monthly: [{ userId: 'u1', month: '2026-12', percentage: 95.6 }] } },
		loot: [
			{ data: { recipientUserId: 'u1', date: '2026-12-10', status: 'Entregado' } },
			{ data: { recipientUserId: 'u1', date: '2026-12-11', status: 'Anulado' } },
			{ data: { recipientUserId: 'u1', date: '2026-11-30', status: 'Entregado' } },
			{ data: { recipientUserId: 'u1', date: '2026-12-12', rcResponse: 'Pass' } },
			{ data: { recipientUserId: 'u2', date: '2026-12-12', rcResponse: 'Autopass' } },
		],
		wishes: [
			wish('c1', 'Velmora', 'Phantomspeaker Mask', 'BiS', { notes: 'para; el\nset | ya' }),
			wish('c2', 'Nyssa', 'phantomspeaker  mask', 'Me interesa', { obtained: true, priority: 9 }),
			wish('c2', 'Nyssa', 'Objeto viejo', 'BiS'),
			wish('c2', 'Nyssa', 'Phantomspeaker Mask', 'Pasar'),
		],
	});
	const lines = text.split('\n');
	assert.match(lines[0], /^DWISH;1;[^;]+;1797624000$/);
	assert.ok(lines.includes('R;Velmora;WARLOCK;96;1;Velmora'));
	assert.ok(lines.includes('R;Nyssa;MAGE;;0;Nyssa Lunargenta'));
	assert.ok(lines.includes('W;278450;Velmora;B;2;0;para el set ya;Velmora'));
	assert.ok(lines.includes('W;278450;Nyssa;m;5;1;;Nyssa Lunargenta'));
	assert.ok(lines.includes('I;278450;Phantomspeaker Mask;Kathris the Haunted'));
	assert.deepEqual(
		{ wishes, raiders, items, missing },
		{ wishes: 2, raiders: 2, items: 1, missing: ['Objeto viejo'] },
	);
});

test('addon export: the specialization travels only when it belongs to the class', () => {
	const line = (cls, spec) =>
		buildAddonExport({
			now,
			catalog,
			roster: [{ id: 'c1', user_id: 'u1', name: 'Velmora', surname: '', class: cls, spec }],
			wishes: [wish('c1', 'Velmora', 'Phantomspeaker Mask', 'BiS')],
		})
			.text.split('\n')
			.find((l) => l.startsWith('R;'));
	assert.equal(line('Brujo', 'affliction'), 'R;Velmora;WARLOCK;;0;Velmora;affliction');
	assert.equal(line('Guerrero', 'Armas'), 'R;Velmora;WARRIOR;;0;Velmora;arms');
	assert.equal(line('Brujo', 'fury'), 'R;Velmora;WARLOCK;;0;Velmora');
});

test('Wowhead BiS guides: general ratings only, the main raid build, never the pre-raid one', () => {
	assert.deepEqual(
		[
			'BiS',
			'BiS\n[small]Raid BiS[/small]',
			'[color=q5]Near BiS[/color]',
			'Great - Hit',
			'Good Alternative',
			'BiS against Beasts',
			'Pre-BiS',
			'Optional\nBiS vs Dragonkin',
			'Rank',
		].map(rankOf),
		[1, 1, 2, 2, 3, null, null, null, null],
	);
	const row = (rank, id, source = '') =>
		`[tr][td]${rank}[/td][td][item=${id}][/td][td]${source}[/td][/tr]`;
	const html = `WH.markup.printHtml("[h2]Set[/h2]${row('BiS', 1)}[h3 toc=\\"Head\\"]Best in Slot Head Armor for X[\\/h3][tab name=\\"Pre-BiS\\"]${row('BiS', 2)}[\\/tab][tab name=\\"Phase 1 BiS\\"]\\r\\n${row('BiS', 3, '[item=9]')}${row('Good', 4)}[\\/tab][tab name=\\"Shockadin\\"]${row('BiS', 5)}[\\/tab][h3]Situational Items[\\/h3]${row('BiS', 6)}`;
	assert.deepEqual(parseGuide(html), [
		{ id: 3, rank: 1, source: [9] },
		{ id: 4, rank: 3, source: [] },
	]);
});

test('addon export: an old BiS row keeps its own item id', () => {
	const { text } = buildAddonExport({
		roster,
		wishes: [
			wish('c1', 'Velmora', 'Fuera del catálogo', 'BiS', { itemId: 19019, boss: 'Ragnaros' }),
		],
	});
	assert.match(text, /\nW;19019;Velmora;B;2;0;;Velmora\n/);
	assert.match(text, /\nI;19019;Fuera del catálogo;Ragnaros$/);
});

test('addon export: a weapon wanted for both hands is one line with its hands in the note', () => {
	const weapons = {
		raids: [
			{
				bosses: [
					{ name: 'Bandalar', items: [{ id: 7, name: 'Espada', type: 'Una mano · Espada' }] },
				],
			},
		],
	};
	const line = (...hands) =>
		buildAddonExport({
			catalog: weapons,
			roster,
			wishes: hands.map(([slot, status, obtained]) =>
				wish('c1', 'Velmora', 'Espada', status, { slot, obtained }),
			),
		})
			.text.split('\n')
			.filter((l) => l.startsWith('W;'));
	assert.deepEqual(line(['off_hand', 'Mejora mayor'], ['main_hand', 'BiS']), [
		'W;7;Velmora;B;2;0;Para las dos manos;Velmora',
	]);
	assert.deepEqual(line(['main_hand', 'BiS', true], ['off_hand', 'Mejora mayor']), [
		'W;7;Velmora;M;2;0;Para la mano secundaria;Velmora',
	]);
	assert.deepEqual(line(['main_hand', 'BiS']), ['W;7;Velmora;B;2;0;;Velmora']);
});

test('addon export: each hand travels with its own note, and a long note arrives marked as cut', () => {
	const weapons = {
		raids: [
			{ bosses: [{ name: 'J', items: [{ id: 7, name: 'Espada', type: 'Una mano · Espada' }] }] },
		],
	};
	const text = (...wishes) => buildAddonExport({ catalog: weapons, roster, wishes }).text;
	const both = text(
		wish('c1', 'Velmora', 'Espada', 'Mejora mayor', { slot: 'off_hand', notes: 'la; segunda' }),
		wish('c1', 'Velmora', 'Espada', 'BiS', { slot: 'main_hand', notes: 'la primera', priority: 1 }),
	);
	assert.match(both, /\nW;7;Velmora;B;1;0;Para las dos manos. la primera;Velmora\n/);
	assert.match(both, /\nH;7;Velmora;P;B;1;0;la primera\nH;7;Velmora;S;M;2;0;la segunda\n/);
	const one = text(wish('c1', 'Velmora', 'Espada', 'BiS', { notes: 'x'.repeat(300) }));
	assert.doesNotMatch(one, /\nH;/);
	assert.match(one, /;x{199}…;Velmora\n/);
});

test('addon export: the 10-player raid is told apart and does not count for the council', () => {
	const got = (item, raidTitle) => ({
		data: {
			recipientCharacterId: 'c2',
			recipientUserId: 'u2',
			item,
			raidTitle,
			date: '2026-12-16T22:00:00.000Z',
		},
	});
	const { text } = buildAddonExport({
		catalog,
		roster,
		now: new Date('2026-12-18T20:00:00Z'),
		loot: [got('Anillo', 'The Barrow Deeps'), got('Capa', 'Cima Hyjal-20 jugadores')],
	});
	assert.match(text, /\nL;Nyssa Lunargenta;0;;1797458400;Anillo;;10(\n|$)/);
	assert.match(text, /\nL;Nyssa Lunargenta;0;;1797458400;Capa;(\n|$)/);
	assert.match(text, /\nR;Nyssa;MAGE;;1;Nyssa Lunargenta\n/);
});

test('addon export: what each character received, newest first, without voids or passes', () => {
	const got = (item, date, extra = {}) => ({
		data: { recipientCharacterId: 'c2', recipientUserId: 'u2', item, date, ...extra },
	});
	const { text, raiders } = buildAddonExport({
		catalog,
		roster,
		now: new Date('2026-12-18T20:00:00Z'),
		wishes: [wish('c1', 'Velmora', 'Phantomspeaker Mask', 'BiS')],
		loot: [
			got('Objeto; viejo', '2026-11-30T22:00:00.000Z', {
				requestType: 'Offspec',
				boss: 'Ragnaros',
			}),
			got('phantomspeaker mask', '2026-12-16T22:00:00.000Z', { requestType: 'BiS' }),
			got('Anillo', '2026-12-10T22:00:00.000Z', { requestType: '' }),
			got('Máscara', '2026-12-09T22:00:00.000Z', { itemId: 278450, boss: 'Jefe' }),
			got('Mochila', '2026-12-08T22:00:00.000Z', { itemId: 55 }),
			got('Capa', '2026-12-16T22:00:00.000Z', { status: 'Anulado' }),
			got('Botas', '2026-12-16T22:00:00.000Z', { rcResponse: 'Autopass' }),
			got('Casco', '2026-12-16T22:00:00.000Z', { recipientCharacterId: 'archivado' }),
		],
	});
	assert.deepEqual(
		text.split('\n').filter((l) => l.startsWith('L;')),
		[
			'L;Nyssa Lunargenta;278450;B;1797458400;Phantomspeaker Mask;Kathris the Haunted',
			'L;Nyssa Lunargenta;0;;1796940000;Anillo;',
			'L;Nyssa Lunargenta;278450;;1796853600;Phantomspeaker Mask;Jefe',
			'L;Nyssa Lunargenta;55;;1796767200;Mochila;',
			'L;Nyssa Lunargenta;0;O;1796076000;Objeto viejo;Ragnaros',
		],
	);
	// She has no wishlist, but the table needs her; the count of raiders is still of wishlists.
	assert.match(text, /\nR;Nyssa;MAGE;;5;Nyssa Lunargenta\n/);
	assert.equal(raiders, 1);
});
