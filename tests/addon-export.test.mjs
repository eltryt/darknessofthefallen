import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAddonExport } from '../public/addon-export.js';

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
