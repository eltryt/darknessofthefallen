-- The animated models of a guide's 3D walkthrough (the boss and, later, its adds): a .glb
-- extracted from the game client, uploaded by the leader with the guide. Like the rooms, only
-- here and never in the public repository. meta holds how to stand it in the room.
CREATE TABLE IF NOT EXISTS raid_models(
	guide_id TEXT NOT NULL,
	name TEXT NOT NULL,
	data TEXT NOT NULL,
	meta TEXT NOT NULL DEFAULT '{}',
	updated_by TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	PRIMARY KEY(guide_id, name)
);
INSERT INTO schema_migrations(version) VALUES(37);
