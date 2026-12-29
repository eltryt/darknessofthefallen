-- Loot that changed hands in a trade, told by the DotFSync addon of either side. It only shows in
-- Panel › Botín while the giver still has that item in the loot history; an officer confirms it.
CREATE TABLE IF NOT EXISTS loot_passes(
	id TEXT PRIMARY KEY,
	item_id INTEGER NOT NULL,
	item TEXT NOT NULL,
	from_id TEXT NOT NULL,
	to_id TEXT NOT NULL,
	traded_at INTEGER NOT NULL,
	told_by TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'pending',
	decided_by TEXT,
	decided_at TEXT,
	created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS loot_passes_status ON loot_passes(status, traded_at);
INSERT INTO schema_migrations(version) VALUES(42);
