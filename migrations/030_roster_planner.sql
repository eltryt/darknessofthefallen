-- Panel → Simulador de rosters: the GM's draft of two 20-player rosters. A scratch plan,
-- one row only; it never messages anyone nor creates call-ups.
CREATE TABLE IF NOT EXISTS roster_plans(
	id INTEGER PRIMARY KEY CHECK(id=1),
	data TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	updated_by TEXT
);
INSERT INTO schema_migrations(version) VALUES(30);
