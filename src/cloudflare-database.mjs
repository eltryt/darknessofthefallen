import { defaults } from './database-core.mjs';

// The existing domain code uses synchronous prepared statements. Durable
// Objects' SQLite API provides the same model, with platform transactions.
export function durableDatabase(
	storage,
	initialSchema,
	operationsSchema,
	invitationSchema,
	recruitmentSchema,
	raidEventsSchema,
	gmSchema,
	armorySchema,
	statsSchema,
	lineupSchema,
	wishlistSchema,
	achievementsSchema,
	pushSchema,
	lootOfficerSchema,
	levelCapSchema,
	rouletteSchema,
	rouletteDeleteSchema,
	rouletteDmSchema,
	rouletteLoserDmSchema,
	rouletteRematchSchema,
	rouletteChatSchema,
	battlenetSyncSchema,
	applicationTrackingSchema,
	gmCasesSchema,
	raidBotSchema,
	recruitmentOfficerSchema,
	wishlistRulesSchema,
	pvpRankSchema,
	raidRemindersSchema,
	raidBotLevelsSchema,
	rosterPlannerSchema,
	plannerCallupsSchema,
	raidGuidesSchema,
	raidRoomsSchema,
	wishlistBossMovesSchema,
	dotfsyncSchema,
	barrowBossMovesSchema,
	raidModelsSchema,
	dotfsyncKeysSchema,
	lineupPostsSchema,
	wishlistBossMoves2Schema,
	hoodBossSchema,
	lootPassesSchema,
	hyjalOrderSchema,
) {
	const execute = (sql, parameters = []) => storage.sql.exec(sql, ...parameters);
	// Rows read so far (Cloudflare bills Durable Objects by rows read): the worker measures
	// each request and each alarm job with it.
	const read = (cursor) => {
		const rows = cursor.toArray();
		db.rowsRead += cursor.rowsRead || 0;
		return rows;
	};
	const db = {
		rowsRead: 0,
		exec(sql) {
			read(execute(sql));
		},
		prepare(sql) {
			return {
				all(...parameters) {
					return read(execute(sql, parameters));
				},
				// Row by row, for reads too big to hold in memory
				*iterate(...parameters) {
					const cursor = execute(sql, parameters);
					yield* cursor;
					db.rowsRead += cursor.rowsRead || 0;
				},
				get(...parameters) {
					return read(execute(sql, parameters))[0];
				},
				run(...parameters) {
					const cursor = execute(sql, parameters);
					read(cursor);
					return { changes: cursor.rowsWritten };
				},
			};
		},
		transactionSync(callback) {
			return storage.transactionSync(callback);
		},
	};
	storage.transactionSync(() => {
		db.exec(initialSchema);
		if (!db.prepare('SELECT version FROM schema_migrations WHERE version=2').get())
			db.exec(operationsSchema);
		db.prepare('INSERT OR IGNORE INTO settings(id,data) VALUES(1,?)').run(JSON.stringify(defaults));
		if (!db.prepare('SELECT version FROM schema_migrations WHERE version=3').get())
			db.exec(invitationSchema);
		if (!db.prepare('SELECT version FROM schema_migrations WHERE version=4').get())
			db.exec(recruitmentSchema);
		if (!db.prepare('SELECT version FROM schema_migrations WHERE version=5').get())
			db.exec(raidEventsSchema);
		if (!db.prepare('SELECT version FROM schema_migrations WHERE version=6').get())
			db.exec(gmSchema);
		if (!db.prepare('SELECT version FROM schema_migrations WHERE version=7').get())
			db.exec(armorySchema);
		if (!db.prepare('SELECT version FROM schema_migrations WHERE version=8').get())
			db.exec(statsSchema);
		if (!db.prepare('SELECT version FROM schema_migrations WHERE version=9').get())
			db.exec(lineupSchema);
		if (!db.prepare('SELECT version FROM schema_migrations WHERE version=10').get())
			db.exec(wishlistSchema);
		if (!db.prepare('SELECT version FROM schema_migrations WHERE version=11').get())
			db.exec(achievementsSchema);
		if (pushSchema && !db.prepare('SELECT version FROM schema_migrations WHERE version=12').get())
			db.exec(pushSchema);
		if (
			lootOfficerSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=13').get()
		)
			db.exec(lootOfficerSchema);
		if (
			levelCapSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=14').get()
		)
			db.exec(levelCapSchema);
		if (
			rouletteSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=15').get()
		)
			db.exec(rouletteSchema);
		if (
			rouletteDeleteSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=16').get()
		)
			db.exec(rouletteDeleteSchema);
		if (
			rouletteDmSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=17').get()
		)
			db.exec(rouletteDmSchema);
		if (
			rouletteLoserDmSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=18').get()
		)
			db.exec(rouletteLoserDmSchema);
		if (
			rouletteRematchSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=19').get()
		)
			db.exec(rouletteRematchSchema);
		if (
			rouletteChatSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=20').get()
		)
			db.exec(rouletteChatSchema);
		if (
			battlenetSyncSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=21').get()
		)
			db.exec(battlenetSyncSchema);
		if (
			applicationTrackingSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=22').get()
		)
			db.exec(applicationTrackingSchema);
		if (
			gmCasesSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=23').get()
		)
			db.exec(gmCasesSchema);
		if (
			raidBotSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=24').get()
		)
			db.exec(raidBotSchema);
		if (
			recruitmentOfficerSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=25').get()
		)
			db.exec(recruitmentOfficerSchema);
		if (
			wishlistRulesSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=26').get()
		)
			db.exec(wishlistRulesSchema);
		if (
			pvpRankSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=27').get()
		)
			db.exec(pvpRankSchema);
		if (
			raidRemindersSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=28').get()
		)
			db.exec(raidRemindersSchema);
		if (
			raidBotLevelsSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=29').get()
		)
			db.exec(raidBotLevelsSchema);
		if (
			rosterPlannerSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=30').get()
		)
			db.exec(rosterPlannerSchema);
		if (
			plannerCallupsSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=31').get()
		)
			db.exec(plannerCallupsSchema);
		if (
			raidGuidesSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=32').get()
		)
			db.exec(raidGuidesSchema);
		if (
			raidRoomsSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=33').get()
		)
			db.exec(raidRoomsSchema);
		if (
			wishlistBossMovesSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=34').get()
		)
			db.exec(wishlistBossMovesSchema);
		if (
			dotfsyncSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=35').get()
		)
			db.exec(dotfsyncSchema);
		if (
			barrowBossMovesSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=36').get()
		)
			db.exec(barrowBossMovesSchema);
		if (
			raidModelsSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=37').get()
		)
			db.exec(raidModelsSchema);
		if (
			dotfsyncKeysSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=38').get()
		)
			db.exec(dotfsyncKeysSchema);
		if (
			lineupPostsSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=39').get()
		)
			db.exec(lineupPostsSchema);
		if (
			wishlistBossMoves2Schema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=40').get()
		)
			db.exec(wishlistBossMoves2Schema);
		if (
			hoodBossSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=41').get()
		)
			db.exec(hoodBossSchema);
		if (
			lootPassesSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=42').get()
		)
			db.exec(lootPassesSchema);
		if (
			hyjalOrderSchema &&
			!db.prepare('SELECT version FROM schema_migrations WHERE version=43').get()
		)
			db.exec(hyjalOrderSchema);
	});
	return db;
}
