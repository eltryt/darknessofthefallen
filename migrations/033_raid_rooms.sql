-- The real boss room of a guide's 3D walkthrough: terrain, buildings and props extracted from
-- the game client (compact JSON), uploaded by the leader like the guides. Only here, never in
-- the public repository.
CREATE TABLE IF NOT EXISTS raid_rooms(
	id TEXT PRIMARY KEY,
	data TEXT NOT NULL,
	updated_by TEXT NOT NULL,
	updated_at TEXT NOT NULL
);
INSERT INTO schema_migrations(version) VALUES(33);
