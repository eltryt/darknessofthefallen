import { isSideRaid } from './raid-catalog.js';

// Wishlist marks: the same request types the loot council uses. Rows saved before keep
// their old marks: «Me interesa» reads as «Mejora menor» and «Pasar» is hidden.
export const wishMarks = [
	['BiS', 'BiS', '★'],
	['Mejora mayor', 'Mejora mayor', '▲'],
	['Mejora menor', 'Mejora menor', '△'],
];
export const wishLabel = (status) =>
	!status || status === 'Me interesa' ? 'Mejora menor' : status;
export const isWanted = (status) => status !== 'Pasar';
// Loot that breaks ties («Botín del mes»): not a voided award, nor an item its receiver had
// passed on in RCLootCouncil (handed over to disenchant or keep). The history shows them all.
export const countsAsLoot = (data) =>
	data?.status !== 'Anulado' && !/^(auto\s*)?pass$/i.test(String(data?.rcResponse || '').trim());
// What the loot council weighs when it compares players: the 20 and 40 player raids only.
export const countsForCouncil = (data) => countsAsLoot(data) && !isSideRaid(data);
// A one-handed weapon fits either hand, so a class that carries two can ask for it once per
// hand, the same weapon twice included: one row per hand, told apart by its slot.
const dualWielders = new Set(['Guerrero', 'Pícaro', 'Cazador', 'Chamán']);
export const isOneHanded = (item) => /^una mano/i.test(item?.type || '');
export const fitsBothHands = (item, className) => isOneHanded(item) && dualWielders.has(className);
export const handOf = (data) => (data?.slot === 'off_hand' ? 'off_hand' : 'main_hand');
export const hasBothHands = (rows) => new Set(rows.map((r) => handOf(r.data))).size > 1;
// The row that speaks for one character and item: what is still missing first, then the
// strongest mark, the priority and the main hand.
const markOrder = { BiS: 0, 'Mejora mayor': 1, 'Mejora menor': 2 };
export const mainWish = (rows) =>
	[...rows].sort(
		(a, b) =>
			(a.data.obtained ? 1 : 0) - (b.data.obtained ? 1 : 0) ||
			(markOrder[wishLabel(a.data.status)] ?? 3) - (markOrder[wishLabel(b.data.status)] ?? 3) ||
			(Number(a.data.priority) || 5) - (Number(b.data.priority) || 5) ||
			handOf(a.data).localeCompare(handOf(b.data)),
	)[0];
// Which hands one character still wants it for; empty for the usual case (the main hand).
export function handsText(rows, item) {
	if (!isOneHanded(item)) return '';
	const pending = rows.filter((r) => !r.data.obtained);
	if (hasBothHands(pending)) return 'Para las dos manos';
	return pending.length && handOf(pending[0].data) === 'off_hand' ? 'Para la mano secundaria' : '';
}
export const wishClass = (status) =>
	'is-' +
	wishLabel(status)
		.toLowerCase()
		.replace(/[^a-z]+/g, '-');
