-- DotFSync personal keys: each member generates one in Mi perfil › Inventario and pastes it in
-- the desktop program. Only the SHA-256 of the key is kept. With it the program uploads that
-- member's characters and, for ranks that read every wishlist, downloads it for the addon.
CREATE TABLE IF NOT EXISTS dotfsync_keys(
	user_id TEXT PRIMARY KEY REFERENCES users(id),
	key_hash TEXT NOT NULL UNIQUE,
	created_at TEXT NOT NULL,
	last_used_at TEXT
);
-- Who uploaded each character with a personal key (NULL: the guild's shared key, matched by name).
ALTER TABLE dotfsync_characters ADD COLUMN user_id TEXT;
INSERT INTO schema_migrations(version) VALUES(38);
