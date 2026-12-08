import { eventRaw, signupStatus } from './raid-events.mjs';
import { publicCharacter } from './domain.mjs';

// The roster shows the players of the «Lista de Raiders» call-up: whoever answered it,
// except those who said they will not come. Without that call-up, everyone counts.
export function raiderListUsers(db) {
	const row = db
		.prepare(
			"SELECT * FROM raid_events WHERE lower(title) LIKE '%lista de raiders%' AND state NOT IN ('Eliminada','Cancelada') ORDER BY starts_at DESC LIMIT 1",
		)
		.get();
	if (!row) return null;
	const raw = eventRaw(row);
	return new Set(
		(raw.signUps || [])
			.filter((s) => s.userId && signupStatus(s, raw) !== 'Ausente')
			.map((s) => String(s.userId)),
	);
}

// Public roster: one entry per player with the main and the alts folded under it.
// Only public data (name, class, role); the id opens the armory sheet.
export function publicRoster(db) {
	const list = raiderListUsers(db);
	const players = new Map();
	for (const c of db
		.prepare(
			'SELECT id,user_id,name,surname,class,role,is_main FROM characters WHERE archived_at IS NULL ORDER BY is_main DESC,created_at,name',
		)
		.all()) {
		if (list && !list.has(c.user_id)) continue;
		if (!players.has(c.user_id)) players.set(c.user_id, []);
		players.get(c.user_id).push(c);
	}
	const pick = (c) => ({ id: c.id, ...publicCharacter(c) });
	return [...players.values()]
		.map(([main, ...alts]) => ({
			...pick(main),
			alts: alts.map(pick).sort((a, b) => a.name.localeCompare(b.name, 'es')),
		}))
		.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}
