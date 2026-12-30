-- Cima Hyjal in the order Method, Warcraft Tavern and PlayHub give (30 Dec 2026): Bandalar
-- opens the raid, the three wings follow and The Wild King closes it. Only the order changes:
-- in Progress every boss keeps its id, state and first kill.
WITH place(boss, n) AS (VALUES
	('Bandalar', 1), ('Ancient of Decay', 2), ('Time-Lost Battalion', 3),
	('Sylvestris Dusksong', 4), ('Old Gloomlurker', 5), ('Gharalis the Abyssal', 6),
	('Kathris the Haunted', 7), ('Anara Chillwind', 8), ('Elder Minderel', 9),
	('Tracker Stillwind', 10), ('Council of Thorns', 11), ('Nythus the Dreambound', 12),
	('The Wild King', 13)
)
-- json() around the subquery: some SQLite versions hand its result over as plain text.
UPDATE progress SET data = json_set(data, '$.bosses', json((
	SELECT json_group_array(json(value)) FROM (
		SELECT b.value AS value FROM json_each(progress.data, '$.bosses') b
		LEFT JOIN place ON place.boss = json_extract(b.value, '$.name')
		ORDER BY COALESCE(place.n, 99), b.key
	)
)))
WHERE json_extract(data, '$.name') = 'Cima Hyjal' AND json_array_length(data, '$.bosses') > 1;
WITH place(boss, n) AS (VALUES
	('Bandalar', 1), ('Ancient of Decay', 2), ('Time-Lost Battalion', 3),
	('Sylvestris Dusksong', 4), ('Old Gloomlurker', 5), ('Gharalis the Abyssal', 6),
	('Kathris the Haunted', 7), ('Anara Chillwind', 8), ('Elder Minderel', 9),
	('Tracker Stillwind', 10), ('Council of Thorns', 11), ('Nythus the Dreambound', 12),
	('The Wild King', 13)
)
UPDATE raid_guides SET
	ord = (SELECT n FROM place WHERE boss = json_extract(raid_guides.data, '$.name')),
	data = json_set(data, '$.order', (SELECT n FROM place WHERE boss = json_extract(raid_guides.data, '$.name')))
WHERE raid = 'hyjal' AND json_extract(data, '$.name') IN (SELECT boss FROM place);
INSERT INTO schema_migrations(version) VALUES(43);
