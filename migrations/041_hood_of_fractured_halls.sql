-- Hood of Fractured Halls drops from Umbrinoth (27 Dec 2026). Wishes store the boss by name:
-- move the ones saved without a boss, leaving a trace in the audit log.
INSERT INTO audit(actor_id, action, target, changes, created_at)
SELECT 'system', 'wishlist.boss_moved', id,
	json_object('before', json_object('boss', json_extract(data, '$.boss'), 'raid', json_extract(data, '$.raid')),
		'after', json_object('boss', 'Umbrinoth', 'raid', json_extract(data, '$.raid'))),
	strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM wishlists
WHERE json_extract(data, '$.item') = 'Hood of Fractured Halls'
	AND json_extract(data, '$.boss') = 'Últimos jefes (jefe por confirmar)';
UPDATE wishlists SET data = json_set(data, '$.boss', 'Umbrinoth')
WHERE json_extract(data, '$.item') = 'Hood of Fractured Halls'
	AND json_extract(data, '$.boss') = 'Últimos jefes (jefe por confirmar)';
INSERT INTO schema_migrations(version) VALUES(41);
