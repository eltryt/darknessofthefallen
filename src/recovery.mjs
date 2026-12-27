import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { transaction } from './database-core.mjs';

// Ordered by foreign-key dependencies. Authentication material is never exported.
export const recoveryTables = [
	'users',
	'characters',
	'character_equipment',
	'bis_lists',
	'bis_entries',
	'guide_providers',
	'guide_links',
	'character_reviews',
	'character_officer_notes',
	'applications',
	'application_tracking',
	'raids',
	'attendance',
	'loot',
	'wishlists',
	'progress',
	'council_members',
	'audit',
	'raid_events',
	'raid_character_links',
	'raid_signup_cancellations',
	'raid_jobs',
	'raid_sync',
	'raid_bot_config',
	'raid_bot_events',
	'outbox',
	'gm_messages',
	'gm_notifications',
	'gm_cases',
	'gm_case_notes',
	'attendance_archive',
	'raid_lineups',
	'raid_lineup_slots',
	'raid_callups',
	'raid_boss_plans',
	'raid_boss_assignments',
	'user_achievements',
	'guild_achievements',
	'roulette_tables',
	'roulette_players',
	'roulette_spins',
	'roulette_chat',
	'wishlist_windows',
	'wishlist_changes',
	'wishlist_requests',
	'attendance_excuses',
];
// Raid rules of migration 026: wishlist deadline, history, requests and excused absences.
const rulesTables = [
	'wishlist_windows',
	'wishlist_changes',
	'wishlist_requests',
	'attendance_excuses',
];
const armoryTables = [
	'character_equipment',
	'bis_lists',
	'bis_entries',
	'guide_providers',
	'guide_links',
	'character_reviews',
	'character_officer_notes',
];
// Columns added by migrations 007 and 008; older snapshots restore them with their defaults.
const characterDefaults = {
	game_version: 'forever',
	realm: '',
	region: '',
	faction: '',
	race: '',
	secondary_spec: '',
	level: null,
	avatar_url: '',
	updated_at: null,
	synced_at: null,
	stats: '{}',
};
const lineupTables = ['raid_lineups', 'raid_lineup_slots', 'raid_callups'];
// Columns added by migrations 017 to 019; older copies restore them as "never messaged".
const rouletteDmDefaults = {
	dm_status: 'skipped',
	dm_error: '',
	dm_attempts: 0,
	dm_next_at: 0,
	dm_sent_at: null,
	loser_dm_status: 'skipped',
	loser_dm_error: '',
	loser_dm_attempts: 0,
	loser_dm_next_at: 0,
	loser_dm_sent_at: null,
	rematch_of: null,
};
const tablesFor = (version) =>
	recoveryTables.filter(
		(t) =>
			(version >= 6 || !t.startsWith('gm_')) &&
			(version >= 7 || !armoryTables.includes(t)) &&
			(version >= 9 || !lineupTables.includes(t)) &&
			(version >= 10 || !t.startsWith('raid_boss_')) &&
			(version >= 11 || !t.endsWith('_achievements')) &&
			(version >= 15 || !t.startsWith('roulette_')) &&
			(version >= 20 || t !== 'roulette_chat') &&
			(version >= 22 || t !== 'application_tracking') &&
			(version >= 23 || !(t.startsWith('gm_case') || t === 'attendance_archive')) &&
			(version >= 24 || !t.startsWith('raid_bot_')) &&
			(version >= 26 || !rulesTables.includes(t)),
	);
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const content = (s) => ({
	schemaVersion: s.schemaVersion,
	databaseVersion: s.databaseVersion,
	exportedAt: s.exportedAt,
	settings: s.settings,
	...Object.fromEntries(tablesFor(s.databaseVersion).map((t) => [t, s[t]])),
});
// The copy as JSON text, piece by piece and never all at once: the integrity digest covers
// exactly the text of content(), so it is computed on the way.
const PIECE = 256 * 1024;
function* recoveryText(db) {
	const hash = createHash('sha256');
	const head = JSON.stringify({
		schemaVersion: 2,
		databaseVersion: 27,
		exportedAt: new Date().toISOString(),
		settings: JSON.parse(db.prepare('SELECT data FROM settings WHERE id=1').get().data),
	});
	let piece = head.slice(0, -1);
	for (const table of recoveryTables) {
		piece += `,${JSON.stringify(table)}:[`;
		let first = true;
		for (const row of db.prepare(`SELECT * FROM ${table}`).iterate()) {
			piece += (first ? '' : ',') + JSON.stringify(row);
			first = false;
			if (piece.length >= PIECE) {
				hash.update(piece);
				yield piece;
				piece = '';
			}
		}
		piece += ']';
	}
	hash.update(piece + '}');
	const integrity = { algorithm: 'sha256', digest: hash.digest('hex') };
	yield `${piece},"integrity":${JSON.stringify(integrity)}}`;
}
export function exportRecovery(db) {
	return JSON.parse(transaction(db, () => [...recoveryText(db)].join('')));
}
// For the web: the Durable Object has 128 MB, and the whole copy no longer fits as rows plus
// text (it stopped the daily copy on 2026-12-23). It is read at one moment, kept compressed,
// and each piece is only expanded when it is about to be sent.
export function recoveryPieces(db) {
	const pieces = transaction(db, () => {
		const list = [];
		for (const piece of recoveryText(db)) list.push(gzipSync(piece));
		return list;
	});
	return (function* () {
		while (pieces.length) yield gunzipSync(pieces.shift());
	})();
}
export function validateRecovery(snapshot) {
	if (
		!snapshot ||
		snapshot.schemaVersion !== 2 ||
		![5, 6, 7, 8, 9, 10, 11, 15, 16, 17, 18, 19, 20, 22, 23, 24, 26, 27].includes(
			snapshot.databaseVersion,
		)
	)
		throw new Error('Formato no compatible: descarga una nueva exportación JSON desde el panel.');
	if (
		!snapshot.settings ||
		typeof snapshot.settings !== 'object' ||
		Array.isArray(snapshot.settings)
	)
		throw new Error('Configuración inválida.');
	for (const table of tablesFor(snapshot.databaseVersion))
		if (!Array.isArray(snapshot[table])) throw new Error(`Falta la tabla ${table}.`);
	if (
		snapshot.integrity?.algorithm !== 'sha256' ||
		snapshot.integrity.digest !== digest(content(snapshot))
	)
		throw new Error('La copia está incompleta o ha cambiado: checksum incorrecto.');
}
export function restoreRecovery(db, snapshot) {
	validateRecovery(snapshot);
	// Refuse to merge into an existing database, even one containing only sessions.
	for (const table of [...recoveryTables, 'sessions', 'oauth_states']) {
		// Both start with migration-seeded rows that the snapshot replaces.
		if (['raid_sync', 'guide_providers', 'raid_bot_config'].includes(table)) continue;
		if (
			db
				.prepare(
					// Migrations and the Durable Object's startup repair audit themselves.
					`SELECT COUNT(*) AS n FROM ${table}${table === 'audit' ? " WHERE actor_id NOT IN ('migration:003','migration:004') AND action<>'notification.redirect_runtime_repair'" : ''}`,
				)
				.get().n
		)
			throw new Error('La base de destino debe estar vacía.');
	}
	return transaction(db, () => {
		db.prepare('UPDATE settings SET data=? WHERE id=1').run(JSON.stringify(snapshot.settings));
		db.exec('DELETE FROM raid_sync; DELETE FROM audit;');
		// Older snapshots keep the providers seeded by migration 007.
		if (snapshot.databaseVersion >= 7) db.exec('DELETE FROM guide_providers;');
		// Older snapshots keep the empty bot configuration seeded by migration 024.
		if (snapshot.databaseVersion >= 24) db.exec('DELETE FROM raid_bot_config;');
		for (const table of recoveryTables) {
			if (!tablesFor(snapshot.databaseVersion).includes(table)) continue;
			const columns = db
				.prepare(`PRAGMA table_info(${table})`)
				.all()
				.map((c) => c.name);
			const insert = db.prepare(
				`INSERT INTO ${table} (${columns.map((c) => `"${c}"`).join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
			);
			for (const stored of snapshot[table] || []) {
				const original =
					table === 'characters' &&
					snapshot.databaseVersion < 27 &&
					stored &&
					typeof stored === 'object'
						? {
								...(snapshot.databaseVersion < 8 ? characterDefaults : {}),
								// Migration 027: the PvP summary arrives with the next refresh.
								pvp_rank: null,
								honorable_kills: null,
								...stored,
							}
						: // Before migration 024 every event was published by Raid-Helper.
							table === 'raid_events' &&
							  snapshot.databaseVersion < 24 &&
							  stored &&
							  typeof stored === 'object'
							? { provider: 'raid-helper', ...stored }
							: // Version 15 copies predate the soft delete of migration 016.
								table === 'roulette_tables' &&
								  snapshot.databaseVersion < 19 &&
								  stored &&
								  typeof stored === 'object'
								? {
										deleted_at: null,
										deleted_by: null,
										...rouletteDmDefaults,
										...stored,
									}
								: stored;
				if (
					!original ||
					typeof original !== 'object' ||
					Object.keys(original).length !== columns.length ||
					columns.some((c) => !Object.hasOwn(original, c))
				)
					throw new Error(`Columnas incompatibles en ${table}.`);
				const row = { ...original };
				// Restoring a backup must never replay side effects against Discord.
				if (table === 'gm_notifications' && row.status !== 'delivered') {
					row.status = 'uncertain';
					row.last_error = 'Copia restaurada: revisa el canal antes de reintentar.';
				}
				if (table === 'raid_jobs' && row.status !== 'done') {
					row.status = 'blocked';
					row.error = 'Recuperado de copia: revisar en Discord antes de reintentar.';
				}
				// A restored roulette win is never messaged again.
				if (table === 'roulette_tables')
					for (const c of ['dm', 'loser_dm'])
						if (!['sent', 'failed', 'skipped'].includes(row[`${c}_status`])) {
							row[`${c}_status`] = 'skipped';
							row[`${c}_error`] = 'Copia restaurada: no se reenvía el privado.';
						}
				if (table === 'outbox' && !row.delivered_at) row.attempts = Math.max(5, row.attempts);
				if (table === 'raid_callups' && !['sent', 'failed'].includes(row.dm_status)) {
					row.dm_status = 'uncertain';
					row.dm_error = 'Copia restaurada: comprueba con el jugador antes de reenviar.';
				}
				// Restored messages are not edited again until someone changes the event.
				if (table === 'raid_bot_events') {
					row.dirty = 0;
					row.closed = 1;
				}
				if (table === 'raid_sync') {
					row.next_at = 0;
					row.busy_until = 0;
					row.cursor = 0;
					row.last_success = null;
					row.error = 'Copia restaurada: sincronización pendiente de revisión.';
				}
				insert.run(...columns.map((c) => row[c]));
			}
		}
		if (db.prepare('PRAGMA foreign_key_check').all().length)
			throw new Error('Referencias inválidas en la copia.');
		// quick_check: Durable Object SQLite does not authorize integrity_check.
		if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok')
			throw new Error('Integridad SQLite incorrecta.');
		return {
			verified: true,
			counts: Object.fromEntries(
				recoveryTables.map((t) => [t, db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n]),
			),
			sessionsRestored: 0,
			pendingWritesPaused: true,
		};
	});
}
