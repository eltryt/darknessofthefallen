-- Guías de raid (/guias): the guide of each boss and its audio (mp3 in base64), uploaded
-- by the leader. They live only here, never in the public repository.
CREATE TABLE IF NOT EXISTS raid_guides(
	id TEXT PRIMARY KEY,
	raid TEXT NOT NULL,
	ord INTEGER NOT NULL,
	data TEXT NOT NULL,
	audio TEXT NOT NULL DEFAULT '',
	audio_length TEXT NOT NULL DEFAULT '',
	updated_by TEXT NOT NULL,
	updated_at TEXT NOT NULL
);
INSERT INTO schema_migrations(version) VALUES(32);
