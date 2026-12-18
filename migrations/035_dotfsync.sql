-- DotFSync: one row per in-game character, sent by the desktop program from the addon's
-- SavedVariables. `data` is the cleaned JSON (gear, bags, bank, gold, professions); it is
-- only shown to the web member who owns a character of that name.
CREATE TABLE IF NOT EXISTS dotfsync_characters(
	key TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	realm TEXT NOT NULL,
	class TEXT NOT NULL DEFAULT '',
	level INTEGER NOT NULL DEFAULT 0,
	captured_at INTEGER NOT NULL,
	received_at TEXT NOT NULL,
	data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS dotfsync_characters_name ON dotfsync_characters(name COLLATE NOCASE);
INSERT INTO schema_migrations(version) VALUES(35);
