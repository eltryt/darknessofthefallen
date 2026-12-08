// «/grupo»: a raider creates a group run for the Buscar grupo channel by answering the bot
// step by step (dungeon, day, time, level, places). The bot reads no messages, so every
// answer is a menu or a button; the progress travels in the custom_id of the next question.
import { createHash } from 'node:crypto';
import { HttpError } from './domain.mjs';
import { madridInstant } from './raid-time.mjs';
import { raiderRoleIds } from './raid-lineup.mjs';
import { queueEvent } from './raid-events.mjs';
import { botActive, botChannel, botRest, botState, GROUP_COMMAND } from './raid-bot.mjs';

// esES names of the dungeons; the event takes the label as its title.
export const DUNGEONS = [
	'Sima Ígnea',
	'Cuevas de los Lamentos',
	'Minas de la Muerte',
	'Castillo de Colmillo Oscuro',
	'Cavernas de Brazanegra',
	'Las Mazmorras',
	'Gnomeregan',
	'Horado Rajacieno',
	'Monasterio Escarlata',
	'Zahúrda Rajacieno',
	'Uldaman',
	"Zul'Farrak",
	'Maraudon',
	"Templo de Atal'Hakkar",
	'Profundidades de Roca Negra (BRD)',
	'Cumbre de Roca Negra inferior (LBRS)',
	'Cumbre de Roca Negra superior (UBRS)',
	'LBRS + UBRS',
	'La Masacre',
	'Scholomance',
	'Stratholme',
];
// The guild's raid of 10, ready-made: level 60, 10 places, 2 tanks and 2 healers, and the
// call-up shows whether the group can slow, remove curses and cure poisons.
export const RAID10 = 'r10';
const RAID10_TITLE = 'Raid de 10 · Barrow Deeps';
const RAID10_COMP = { tanks: 2, healers: 2, utility: true };
const isRaid10 = (s) => s.d === RAID10;
const LEVELS = [15, 20, 25, 30, 35, 40, 45, 50, 52, 54, 55, 56, 57, 58, 59, 60];
const PLACES = [5, 10, 20, 40];
// Lower and Upper are runs of 10 at most: whoever comes after signs up as a substitute.
const placesFor = (s) =>
	isRaid10(s)
		? [10]
		: /Roca Negra (inferior|superior)|LBRS|UBRS/.test(titleOf(s.d))
			? PLACES.filter((n) => n <= 10)
			: PLACES;
// Discord menus take 25 options: every hour from 12:00 and every half hour from 16:00 to
// 02:00. Times before 06:00 are the small hours of that day's night.
const HOURS = [
	'1200',
	'1300',
	'1400',
	'1500',
	...Array.from({ length: 21 }, (_, i) => {
		const h = (16 + Math.floor(i / 2)) % 24;
		return `${String(h).padStart(2, '0')}${i % 2 ? '30' : '00'}`;
	}),
];
const smallHours = (hhmm) => Number(hhmm.slice(0, 2)) < 6;
// Open group runs one raider may have at once.
export const MAX_OPEN_GROUPS = 2;
const LENGTH_MINUTES = 120;

const STEPS = 5;
// Raid leaders and officers also choose where it goes: the groups forum or the raids channel.
const LEADS = ['raid_leader', 'officer', 'leader'];
const reply = (content, components = []) => ({
	type: 4,
	data: { content, components, flags: 64, allowed_mentions: { parse: [] } },
});
const update = (content, components = []) => ({
	type: 7,
	data: { content, components, allowed_mentions: { parse: [] } },
});
const row = (...components) => ({ type: 1, components });
const button = (custom_id, label, style = 2) => ({ type: 2, style, custom_id, label });
const select = (custom_id, placeholder, options) => ({
	type: 1,
	components: [{ type: 3, custom_id, placeholder, options }],
});
const cancelRow = () => row(button('rg:q', 'Cancelar', 4));

// Progress: when (day-hhmm), level, places, where (t: «-» a raider, «x» a raid leader who
// has not chosen yet, «g» the groups forum, «r» the raids channel), the composition (c: a
// raid leader's choice, see COMPS) and the dungeon (index or «~free text»), last because
// a free title may hold colons.
const pack = (step, s) =>
	`rg:${step}:${s.w || '-'}:${s.l || 0}:${s.n || 0}:${s.t || '-'}:${s.c || '-'}:${s.d ?? ''}`;
// Raid leaders choose how many tanks and healers fit (the rest are DPS), and whether the
// two tanks must be of different classes. Code: tanks, healers and «d» for different.
const COMPS = [
	['n', 'Sin límites de tanques ni sanadores'],
	['11', '1 tanque · 1 sanador'],
	['12', '1 tanque · 2 sanadores'],
	['13', '1 tanque · 3 sanadores'],
	['22', '2 tanques · 2 sanadores'],
	['23', '2 tanques · 3 sanadores'],
	['22d', '2 tanques de clases distintas · 2 sanadores'],
	['23d', '2 tanques de clases distintas · 3 sanadores'],
];
const compLabel = (c) => COMPS.find(([code]) => code === c)?.[1] || '';
const compOf = (c) =>
	!c || c === 'n'
		? null
		: { tanks: Number(c[0]), healers: Number(c[1]), distinctTanks: c.endsWith('d') };
function unpack(id) {
	const [, step, w, l, n, t, c, ...rest] = id.split(':');
	return {
		step,
		s: {
			w: w === '-' ? '' : w,
			l: Number(l) || 0,
			n: Number(n) || 0,
			t: ['x', 'g', 'r'].includes(t) ? t : '',
			c: compLabel(c) ? c : '',
			d: rest.join(':'),
		},
	};
}
const titleOf = (d = '') =>
	d === RAID10
		? RAID10_TITLE
		: d.startsWith('~')
			? d.slice(1)
			: /^\d+$/.test(d)
				? DUNGEONS[Number(d)] || ''
				: '';
const cleanTitle = (value) =>
	String(value || '')
		.replace(/[\r\n]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 50);

// Dates in Madrid: today and tomorrow, as YYYY-MM-DD.
const madridDate = (time) =>
	new Intl.DateTimeFormat('sv-SE', {
		timeZone: 'Europe/Madrid',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
	}).format(time);
function dayOf(offset, now = Date.now()) {
	const today = madridDate(now),
		d = new Date(today + 'T12:00:00Z');
	d.setUTCDate(d.getUTCDate() + offset);
	return d.toISOString().slice(0, 10);
}
const madridHour = (time) =>
	Number(
		new Intl.DateTimeFormat('en-GB', {
			timeZone: 'Europe/Madrid',
			hour: '2-digit',
			hourCycle: 'h23',
		}).format(time),
	);
// «Hoy a la 01:00» is tonight, after midnight; past midnight it is the night already running.
export const startOf = (w, now) => {
	const [day, hhmm] = w.split('-');
	const offset = Number(day) + (smallHours(hhmm) && !(day === '0' && madridHour(now) < 6) ? 1 : 0);
	return madridInstant(`${dayOf(offset, now)}T${hhmm.slice(0, 2)}:${hhmm.slice(2)}`);
};
const dayName = (day) => (day === '0' ? 'hoy' : 'mañana');
const clock = (hhmm) =>
	`${hhmm.slice(0, 2)}:${hhmm.slice(2)}${smallHours(hhmm) ? ' (de madrugada)' : ''}`;

function header(n, s) {
	const done = [
		titleOf(s.d) && `🏰 ${titleOf(s.d)}`,
		s.w && `📅 ${dayName(s.w[0])}${s.w.includes('-') ? ' a las ' + clock(s.w.split('-')[1]) : ''}`,
		s.l && `⬆️ nivel ${s.l}+`,
	].filter(Boolean);
	// The raid of 10 skips the level, the places and the composition.
	const total = isRaid10(s) ? (s.t ? 4 : 3) : s.t ? STEPS + 2 : STEPS;
	return `**Nuevo grupo** · paso ${n} de ${total}${done.length ? '\n' + done.join('  ·  ') : ''}\n\n`;
}
function askDungeon(s) {
	return [
		header(1, s) + '¿Qué mazmorra?',
		[
			select(pack('d', s), 'Elige la mazmorra', [
				{ label: `⚔️ ${RAID10_TITLE}`, value: RAID10 },
				...DUNGEONS.map((name, i) => ({ label: name, value: String(i) })),
				{ label: 'Otra (la escribo yo)', value: 'o' },
			]),
			cancelRow(),
		],
	];
}
const askDay = (s) => [
	header(2, s) + '¿Qué día?',
	[
		row(
			button(pack('a', { ...s, w: '0' }), 'Hoy', 1),
			button(pack('a', { ...s, w: '1' }), 'Mañana', 1),
		),
		cancelRow(),
	],
];
function askHour(s, now) {
	// Today only offers times far enough ahead for people to sign up.
	const hours = HOURS.filter(
		(h) => s.w !== '0' || Date.parse(startOf(`0-${h}`, now)) > now + 15 * 60000,
	);
	if (!hours.length)
		return [
			header(3, s) + 'Hoy ya es tarde para montar un grupo. Prueba con **mañana**.',
			[row(button(pack('a', { ...s, w: '1' }), 'Mañana', 1)), cancelRow()],
		];
	return [
		header(3, s) + '¿A qué hora? (hora de España)',
		[
			select(
				pack('h', s),
				'Elige la hora',
				hours.map((h) => ({ label: clock(h), value: h })),
			),
			cancelRow(),
		],
	];
}
const askLevel = (s) => [
	header(4, s) + '¿Nivel mínimo? Quien esté por debajo no podrá apuntarse.',
	[
		select(pack('l', s), 'Elige el nivel mínimo', [
			{ label: 'Cualquier nivel', value: '0' },
			...LEVELS.map((l) => ({ label: `Nivel ${l} o más`, value: String(l) })),
		]),
		cancelRow(),
	],
];
const askPlaces = (s) => [
	header(5, s) + '¿Cuántas plazas?',
	[
		select(
			pack('n', s),
			'Elige las plazas',
			placesFor(s).map((n) => ({ label: `${n} jugadores`, value: String(n) })),
		),
		cancelRow(),
	],
];
// «ten»: the groups channel is Busco grupo 10 (a raid of 10 with that channel set).
const askWhere = (s, groups, raids, ten = false) => [
	header(isRaid10(s) ? 4 : 6, s) +
		(ten
			? `¿Dónde se publica?\n🔟 <#${groups}>: grupos de la raid de 10.`
			: `¿Dónde se publica?\n🧭 <#${groups}>: grupos de la comunidad.`) +
		`\n📅 <#${raids}>: convocatorias de raid de la hermandad.`,
	[
		row(
			button(pack('t', { ...s, t: 'g' }), ten ? '🔟 Busco grupo 10' : '🧭 Foro de grupos', 1),
			button(pack('t', { ...s, t: 'r' }), '📅 Convocatorias', 1),
		),
		cancelRow(),
	],
];
const askComp = (s) => [
	header(7, s) +
		'¿Composición? Cuando se llenen los tanques o los sanadores, el bot no dejará apuntarse a más con ese rol (sí como suplente). El resto de plazas son DPS.',
	[
		select(
			pack('c', s),
			'Elige la composición',
			COMPS.map(([value, label]) => ({ label, value })),
		),
		cancelRow(),
	],
];
function summary(s, channel) {
	return [
		`**Revisa tu grupo**\n🏰 ${titleOf(s.d)}\n📅 ${dayName(s.w[0])} a las ${clock(s.w.split('-')[1])}\n` +
			`⬆️ ${s.l ? `nivel ${s.l} o más` : 'cualquier nivel'}\n👥 ${s.n} plazas\n` +
			(isRaid10(s)
				? '🛡️ 2 tanques · 2 sanadores · 6 DPS\n🧪 La convocatoria mostrará si el grupo puede ralentizar, quitar maldiciones y curar venenos, y si algún DPS puede curar.\n'
				: s.c && s.c !== 'n'
					? `🛡️ ${compLabel(s.c)}\n`
					: '') +
			`\nSe publicará en <#${channel}>${s.t === 'r' ? ' como convocatoria oficial' : ' sin mencionar a nadie'}. Para cancelarlo después, avisa a un oficial.`,
		[
			row(
				button(pack('p', s), 'Publicar', 3),
				button('rg:r', 'Empezar de nuevo'),
				button('rg:q', 'Cancelar', 4),
			),
		],
	];
}

// Only members of the server with a Raider role (raid leaders and officers too). In the
// private chat Discord does not send the roles, so they are read from the server.
// Returns «lead» for raid leaders and officers, true for raiders, false otherwise.
async function isRaider(env, interaction, transport) {
	const roles = new Set(raiderRoleIds(env));
	let map = {};
	try {
		map = JSON.parse(env.DISCORD_ROLE_MAP || '{}');
	} catch {
		map = {};
	}
	const id = (interaction.member?.user || interaction.user)?.id;
	let mine = interaction.member?.roles;
	if (interaction.guild_id !== env.DISCORD_GUILD_ID || !Array.isArray(mine)) {
		try {
			mine = (await botRest(env, transport, 'GET', `/guilds/${env.DISCORD_GUILD_ID}/members/${id}`))
				.roles;
		} catch (e) {
			if (e.status === 404) return false;
			throw e;
		}
	}
	mine = mine || [];
	if (
		(env.DISCORD_LEADER_ID && id === env.DISCORD_LEADER_ID) ||
		mine.some((r) => LEADS.includes(map[r]))
	)
		return 'lead';
	return mine.some((r) => roles.has(r));
}
const notRaider = 'Solo los **Raiders** de Darkness of the Fallen pueden crear grupos con el bot.';
const groupChannel = (db) => botState(db).config.groupChannelId;
const raidChannel = (db, env) => botChannel(botState(db).config, env);

// Openings of the wizard: the command, and its menus, buttons and the free-title form.
export async function groupInteraction(db, env, interaction, transport, now = Date.now()) {
	const user = interaction.member?.user || interaction.user;
	if (!/^\d{17,20}$/.test(user?.id || '')) return reply('Acción no reconocida.');
	const channel = groupChannel(db);
	if (!botActive(db, env) || !/^\d{17,20}$/.test(channel || ''))
		return reply('Los grupos con el bot aún no están activados. Avisa a un oficial.');
	const raids = raidChannel(db, env),
		// The choice of channel only when the raids channel exists and is another one.
		chooses = async () =>
			/^\d{17,20}$/.test(raids || '') &&
			raids !== channel &&
			(await isRaider(env, interaction, transport)) === 'lead';
	if (interaction.type === 2) {
		const who = await isRaider(env, interaction, transport);
		if (!who) return reply(notRaider);
		return reply(...askDungeon({ t: who === 'lead' && (await chooses()) ? 'x' : '' }));
	}
	const id = String(interaction.data?.custom_id || '');
	if (id === 'rg:q') return update('Grupo descartado. Usa `/grupo` cuando quieras empezar otro.');
	if (id === 'rg:r') return update(...askDungeon({ t: (await chooses()) ? 'x' : '' }));
	const { step, s } = unpack(id),
		value = String(interaction.data?.values?.[0] || '');
	// The free title comes back from the form.
	const restart = { t: s.t ? 'x' : '' };
	if (interaction.type === 5 && step === 'm') {
		const title = cleanTitle(interaction.data.components?.[0]?.components?.[0]?.value);
		if (title.length < 2) return update(...askDungeon(restart));
		return update(...askDay({ ...s, d: '~' + title }));
	}
	if (step === 'd') {
		if (value === 'o')
			return {
				type: 9,
				data: {
					custom_id: pack('m', s),
					title: 'Nombre del grupo',
					components: [
						row({
							type: 4,
							custom_id: 'title',
							label: 'Mazmorra o actividad',
							style: 1,
							min_length: 2,
							max_length: 50,
							placeholder: 'Ej.: Llaves de Scholo',
							required: true,
						}),
					],
				},
			};
		if (value === RAID10) return update(...askDay({ ...s, d: RAID10 }));
		if (!DUNGEONS[Number(value)]) return update(...askDungeon(restart));
		return update(...askDay({ ...s, d: value }));
	}
	if (!titleOf(s.d)) return update(...askDungeon(restart));
	// The raid of 10 goes to Busco grupo 10 when that channel is set; the rest to Buscar grupo.
	const raid10 = botState(db).config.raid10ChannelId,
		groups = isRaid10(s) && /^\d{17,20}$/.test(raid10 || '') ? raid10 : channel;
	if (step === 'a') return update(...askHour(s, now));
	if (step === 'h') {
		if (!HOURS.includes(value)) return update(...askHour(s, now));
		const timed = { ...s, w: `${s.w[0]}-${value}` };
		// The raid of 10 comes with its level and places: next, where or the review.
		if (isRaid10(s)) {
			const ready = { ...timed, l: 60, n: 10 };
			if (s.t) return update(...askWhere({ ...ready, t: 'x' }, groups, raids, groups !== channel));
			return update(...summary(ready, groups));
		}
		return update(...askLevel(timed));
	}
	if (!/^[01]-\d{4}$/.test(s.w)) return update(...askDay(s));
	if (step === 'l') {
		const level = Number(value);
		if (level && !LEVELS.includes(level)) return update(...askLevel(s));
		return update(...askPlaces({ ...s, l: level }));
	}
	if (step === 'n') {
		const places = Number(value);
		if (!placesFor(s).includes(places)) return update(...askPlaces(s));
		if (s.t === 'x')
			return update(...askWhere({ ...s, n: places }, groups, raids, groups !== channel));
		return update(...summary({ ...s, n: places }, s.t === 'r' ? raids : groups));
	}
	if (!placesFor(s).includes(s.n)) return update(...askPlaces(s));
	if (step === 't') {
		if (!['g', 'r'].includes(s.t))
			return update(...askWhere({ ...s, t: 'x' }, groups, raids, groups !== channel));
		if (isRaid10(s)) return update(...summary(s, s.t === 'r' ? raids : groups));
		return update(...askComp(s));
	}
	if (step === 'c') {
		if (!['g', 'r'].includes(s.t))
			return update(...askWhere({ ...s, t: 'x' }, groups, raids, groups !== channel));
		if (!compLabel(value)) return update(...askComp(s));
		return update(...summary({ ...s, c: value }, s.t === 'r' ? raids : groups));
	}
	if (step === 'p') {
		// The raids channel only for raid leaders and officers, checked again on publishing.
		if (s.t === 'r' && !(await chooses())) return update(notRaider);
		if (s.t === 'x') return update(...askWhere(s, groups, raids, groups !== channel));
		if (s.t && !s.c && !isRaid10(s)) return update(...askComp(s));
		return publish(db, env, interaction, transport, user, s, s.t === 'r' ? raids : groups, now);
	}
	return update('Acción no reconocida.');
}

async function publish(db, env, interaction, transport, user, s, channel, now) {
	const raid = s.t === 'r';
	if (!placesFor(s).includes(s.n) || (s.l && !LEVELS.includes(s.l)))
		return update(...askDungeon({ t: s.t ? 'x' : '' }));
	if (!(await isRaider(env, interaction, transport))) return update(notRaider);
	const member = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
	const validated = db
		.prepare(
			"SELECT 1 FROM characters WHERE user_id=? AND archived_at IS NULL AND source='battlenet' AND synced_at IS NOT NULL",
		)
		.get(user.id);
	if (!member || !validated)
		return update(
			'Para crear grupos necesitas **entrar en la web con Discord** y tener tu personaje actualizado desde Battle.net (**Mi perfil → Personajes**).',
		);
	// The same choices pressed twice are the same group: it is published once.
	const requestId =
		'grupo-' +
		createHash('sha256')
			.update(`${user.id}|${s.w}|${titleOf(s.d)}|${dayOf(0, now)}`)
			.digest('hex')
			.slice(0, 40);
	const prior = db.prepare('SELECT event_id FROM raid_jobs WHERE id=?').get(requestId);
	if (prior) return update(`✅ Ese grupo ya está publicado en <#${channel}>.`);
	// The limit of open groups is for the forum; raid call-ups have none.
	const open = raid
		? 0
		: db
				.prepare(
					"SELECT COUNT(*) n FROM raid_events WHERE organizer_id=? AND channel_id=? AND state IN ('Abierta','Pendiente de publicación') AND starts_at>?",
				)
				.get(user.id, channel, new Date(now).toISOString()).n;
	if (open >= MAX_OPEN_GROUPS)
		return update(
			`Ya tienes ${open} grupos abiertos en <#${channel}>. Cuando pase alguno podrás crear otro.`,
		);
	let start;
	try {
		start = startOf(s.w, now);
	} catch {
		return update(...askDay(s));
	}
	if (Date.parse(start) < now + 5 * 60000) return update(...askHour({ ...s, w: s.w[0] }, now));
	queueEvent(db, env, member, {
		own: true,
		channel,
		organizer: user.id,
		title: titleOf(s.d),
		start,
		end: new Date(Date.parse(start) + LENGTH_MINUTES * 60000).toISOString(),
		// In the raids channel it is one of the guild's raids.
		category: raid ? 'Oficial' : 'Voluntaria',
		roster: '',
		public: false,
		size: s.n,
		description: '',
		minLevel: s.l || null,
		composition: isRaid10(s) ? RAID10_COMP : compOf(s.c),
		requestId,
	});
	return update(
		`✅ **Publicado.** En unos segundos aparece en <#${channel}> y la gente ya puede apuntarse.` +
			(s.l ? `\nSolo podrán apuntarse personajes de nivel ${s.l} o más.` : ''),
	);
}
// The wizard's own pieces: its command and anything whose custom_id starts with «rg:».
export const isGroupInteraction = (interaction) =>
	(interaction.type === 2 && interaction.data?.name === GROUP_COMMAND.name) ||
	([3, 5].includes(interaction.type) &&
		String(interaction.data?.custom_id || '').startsWith('rg:'));
export const groupError = (e) =>
	reply(e instanceof HttpError ? e.message : 'No se pudo completar. Inténtalo de nuevo.');
