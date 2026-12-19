-- Forever published the loot of the last Barrow bosses (Method, 19 Dec 2026): the 15 items
-- that waited under «Últimos jefes (jefe por confirmar)» now have their boss. Wishes store the
-- boss by name: move the ones already saved, leaving a trace in the audit log.
INSERT INTO audit(actor_id, action, target, changes, created_at)
WITH moves(item, boss) AS (VALUES
	('Circlet of Preserved Moments', 'Del''lynar Songwood'),
	('Gloves of Distant Self', 'Del''lynar Songwood'),
	('Paradox Band', 'Del''lynar Songwood'),
	('The Uncertain Circle', 'Del''lynar Songwood'),
	('Parallax', 'Del''lynar Songwood'),
	('Riftbite', 'Del''lynar Songwood'),
	('Sayaadstep Sandals', 'Ravus and Darlissa'),
	('Edge of Obsession', 'Ravus and Darlissa'),
	('Hunter''s Trophy', 'Sonya Darkhallow'),
	('Warden''s Resolve', 'Sonya Darkhallow'),
	('Bracers of Unending Watch', 'Sonya Darkhallow'),
	('Talons of the Iron Raven', 'Sonya Darkhallow'),
	('Waistguard of the Inexorable', 'Sonya Darkhallow'),
	('Footpads of Final Judgment', 'Sonya Darkhallow'),
	('Demonhide Harness', 'Umbrinoth')
)
SELECT 'system', 'wishlist.boss_moved', w.id,
	json_object('before', json_object('boss', json_extract(w.data, '$.boss')),
		'after', json_object('boss', m.boss)),
	strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM wishlists w JOIN moves m ON m.item = json_extract(w.data, '$.item')
WHERE json_extract(w.data, '$.boss') = 'Últimos jefes (jefe por confirmar)';
WITH moves(item, boss) AS (VALUES
	('Circlet of Preserved Moments', 'Del''lynar Songwood'),
	('Gloves of Distant Self', 'Del''lynar Songwood'),
	('Paradox Band', 'Del''lynar Songwood'),
	('The Uncertain Circle', 'Del''lynar Songwood'),
	('Parallax', 'Del''lynar Songwood'),
	('Riftbite', 'Del''lynar Songwood'),
	('Sayaadstep Sandals', 'Ravus and Darlissa'),
	('Edge of Obsession', 'Ravus and Darlissa'),
	('Hunter''s Trophy', 'Sonya Darkhallow'),
	('Warden''s Resolve', 'Sonya Darkhallow'),
	('Bracers of Unending Watch', 'Sonya Darkhallow'),
	('Talons of the Iron Raven', 'Sonya Darkhallow'),
	('Waistguard of the Inexorable', 'Sonya Darkhallow'),
	('Footpads of Final Judgment', 'Sonya Darkhallow'),
	('Demonhide Harness', 'Umbrinoth')
)
UPDATE wishlists SET data = json_set(data, '$.boss',
	(SELECT boss FROM moves WHERE item = json_extract(wishlists.data, '$.item')))
WHERE json_extract(data, '$.boss') = 'Últimos jefes (jefe por confirmar)'
	AND json_extract(data, '$.item') IN (SELECT item FROM moves);
INSERT INTO schema_migrations(version) VALUES(36);
