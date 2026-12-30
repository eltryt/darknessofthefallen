import { audit, transaction } from './database-core.mjs';
import { recordWishChange } from './loot-rules.mjs';
import { findCharacter } from './wish-marks.mjs';
import { itemKey } from '../public/wowhead.js';
import { handOf, hasBothHands } from '../public/wish-states.js';
import { tierPieces } from './tier-pieces.mjs';

// What a character wears, it has: each DotFSync upload marks as obtained the wishes for the items
// the character has equipped. A tier piece counts for the token it was traded for. Nothing is
// added to the loot history (it only holds what was handed out in the guild), and a wish never
// goes back to pending because the item was taken off.
const tokenOf = new Map(tierPieces.flatMap(([token, ids]) => ids.map((id) => [id, token])));

function wornItems(gear) {
	const copies = new Map();
	for (const item of gear || []) {
		if (!item.slot || item.slot > 19) continue;
		const id = tokenOf.get(item.id) ?? item.id;
		copies.set(id, (copies.get(id) || 0) + 1);
	}
	return copies;
}

// Somebody (the owner or an officer) set it back to pending after this gear was read.
const undoneSince = (db, wishId, capturedAt) =>
	db
		.prepare(
			`SELECT 1 FROM wishlist_changes WHERE wishlist_id=? AND created_at>?
			 AND json_extract(before,'$.obtained')=1 AND json_extract(after,'$.obtained')=0 LIMIT 1`,
		)
		.get(wishId, new Date(capturedAt * 1000).toISOString());

// keys: characters just saved in dotfsync_characters. userId limits them to that member's own.
export function markWorn(db, keys, catalog, userId, relayedBy) {
	const names = new Map();
	for (const raid of catalog.raids || [])
		for (const boss of raid.bosses || [])
			for (const item of boss.items || []) names.set(item.id, itemKey(item.name));
	let marked = 0;
	for (const key of keys) {
		const row = db.prepare('SELECT data FROM dotfsync_characters WHERE key=?').get(key);
		const data = row && JSON.parse(row.data);
		if (!data || data.worn === false) continue;
		const c = findCharacter(db, { character: data.name }, userId);
		if (!c) continue;
		const copies = new Map();
		for (const [id, n] of wornItems(data.gear)) if (names.has(id)) copies.set(names.get(id), n);
		if (!copies.size) continue;
		const wishes = db
			.prepare("SELECT * FROM wishlists WHERE json_extract(data,'$.characterId')=?")
			.all(c.id)
			.map((r) => ({ ...r, data: JSON.parse(r.data) }));
		for (const [name, n] of copies) {
			const rows = wishes.filter((r) => itemKey(r.data.item) === name);
			let pending = rows.filter((r) => !r.data.obtained);
			// Wanted for both hands: each copy worn counts for one, the main hand first.
			if (hasBothHands(rows))
				pending = pending
					.sort((a, b) => handOf(a.data).localeCompare(handOf(b.data)))
					.slice(0, Math.max(0, n - (rows.length - pending.length)));
			for (const wish of pending) {
				if (undoneSince(db, wish.id, data.capturedAt)) continue;
				const before = wish.data,
					after = { ...before, obtained: true };
				transaction(db, () => {
					db.prepare('UPDATE wishlists SET data=? WHERE id=?').run(JSON.stringify(after), wish.id);
					audit(db, wish.user_id, 'wishlist.obtained', wish.id, {
						before,
						after,
						source: 'dotfsync-equipo',
						relayedBy,
					});
					recordWishChange(db, {
						actorId: wish.user_id,
						entryId: wish.id,
						ownerId: wish.user_id,
						before,
						after,
					});
				});
				marked++;
			}
		}
	}
	return marked;
}
