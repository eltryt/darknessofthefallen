-- Simulador de rosters → «Crear convocatoria»: the bot's call-up is published with the
-- roster already signed up. The plan waits here until the message exists in Discord, and
-- then each player gets a private reminder 30 minutes before the start, through the
-- reminder queue (kind 'planner'; the earlier reminders to sign up are kind 'signup').
ALTER TABLE raid_reminders ADD COLUMN kind TEXT NOT NULL DEFAULT 'signup';
CREATE TABLE IF NOT EXISTS planner_callups(
	event_id TEXT PRIMARY KEY REFERENCES raid_events(id) ON DELETE CASCADE,
	roster INTEGER NOT NULL,
	entries TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','applied','failed')),
	result TEXT NOT NULL DEFAULT '',
	created_by TEXT NOT NULL,
	created_at TEXT NOT NULL,
	applied_at TEXT
);
INSERT INTO schema_migrations(version) VALUES(31);
