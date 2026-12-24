-- Method and Wowhead (23 Dec 2026) placed or corrected the boss of six items. Wishes store
-- the boss and raid by name: move the ones saved under the old boss, leaving a trace in the
-- audit log. Nothing else of the wish changes.
INSERT INTO audit(actor_id, action, target, changes, created_at)
WITH moves(item, old, boss, raid) AS (VALUES
	('Buriza-Do Kyanon', 'Últimos jefes (jefe por confirmar)', 'Sonya Darkhallow', 'Cavernas del Túmulo'),
	('Band of Fallen Ambition', 'Últimos jefes (jefe por confirmar)', 'The Wild King', 'Cima Hyjal'),
	('Bracers of Elsewhere', 'Sonya Darkhallow', 'Del''lynar Songwood', 'Cavernas del Túmulo'),
	('Legplates of Predatory Instinct', 'Tracker Stillwind', 'Council of Thorns', 'Cima Hyjal'),
	('Wild God''s Blessing', 'Council of Thorns', 'The Wild King', 'Cima Hyjal'),
	('Final Bloom Spaulders', 'Council of Thorns', 'The Wild King', 'Cima Hyjal')
)
SELECT 'system', 'wishlist.boss_moved', w.id,
	json_object('before', json_object('boss', json_extract(w.data, '$.boss'), 'raid', json_extract(w.data, '$.raid')),
		'after', json_object('boss', m.boss, 'raid', m.raid)),
	strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM wishlists w JOIN moves m
	ON m.item = json_extract(w.data, '$.item') AND m.old = json_extract(w.data, '$.boss');
WITH moves(item, old, boss, raid) AS (VALUES
	('Buriza-Do Kyanon', 'Últimos jefes (jefe por confirmar)', 'Sonya Darkhallow', 'Cavernas del Túmulo'),
	('Band of Fallen Ambition', 'Últimos jefes (jefe por confirmar)', 'The Wild King', 'Cima Hyjal'),
	('Bracers of Elsewhere', 'Sonya Darkhallow', 'Del''lynar Songwood', 'Cavernas del Túmulo'),
	('Legplates of Predatory Instinct', 'Tracker Stillwind', 'Council of Thorns', 'Cima Hyjal'),
	('Wild God''s Blessing', 'Council of Thorns', 'The Wild King', 'Cima Hyjal'),
	('Final Bloom Spaulders', 'Council of Thorns', 'The Wild King', 'Cima Hyjal')
)
UPDATE wishlists SET data = json_set(data,
	'$.boss', (SELECT boss FROM moves WHERE item = json_extract(wishlists.data, '$.item')),
	'$.raid', (SELECT raid FROM moves WHERE item = json_extract(wishlists.data, '$.item')))
WHERE EXISTS (SELECT 1 FROM moves WHERE item = json_extract(wishlists.data, '$.item')
	AND old = json_extract(wishlists.data, '$.boss'));
INSERT INTO schema_migrations(version) VALUES(40);
