-- The sent lineup of each raid, posted by the bot where its call-up is. One message per raid:
-- sending the lineup again edits it. version grows with each send, so a send that arrives
-- while Discord is answering stays pending.
CREATE TABLE IF NOT EXISTS raid_lineup_posts(
	event_id TEXT PRIMARY KEY,
	channel_id TEXT NOT NULL DEFAULT '',
	message_id TEXT NOT NULL DEFAULT '',
	version INTEGER NOT NULL DEFAULT 1,
	status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sent','failed')),
	error TEXT NOT NULL DEFAULT '',
	attempts INTEGER NOT NULL DEFAULT 0,
	next_at INTEGER NOT NULL DEFAULT 0,
	updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS raid_lineup_posts_queue ON raid_lineup_posts(status, next_at);
INSERT INTO schema_migrations(version) VALUES(39);
