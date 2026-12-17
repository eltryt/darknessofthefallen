-- Forever moved Dreamless Sky Epaulets from Gharalis the Abyssal to Nythus the Dreambound
-- (loot list of 14 Dec 2026). Wishes store the boss by name: move the ones already saved,
-- leaving a trace in the audit log.
INSERT INTO audit(actor_id, action, target, changes, created_at)
SELECT 'system', 'wishlist.boss_moved', id,
	json_object('before', json_object('boss', json_extract(data, '$.boss')),
		'after', json_object('boss', 'Nythus the Dreambound')),
	strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM wishlists
WHERE json_extract(data, '$.item') = 'Dreamless Sky Epaulets'
	AND json_extract(data, '$.boss') = 'Gharalis the Abyssal';
UPDATE wishlists SET data = json_set(data, '$.boss', 'Nythus the Dreambound')
WHERE json_extract(data, '$.item') = 'Dreamless Sky Epaulets'
	AND json_extract(data, '$.boss') = 'Gharalis the Abyssal';
INSERT INTO schema_migrations(version) VALUES(34);
