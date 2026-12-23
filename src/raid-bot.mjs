// Raid sign-ups published by the guild's own Discord bot. The website owns each event
// (same shape Raid-Helper returns, so line-ups, attendance and profiles work unchanged)
// and the Discord message is a rendering of it: every change marks the message dirty and
// deliverBotRenders() edits it.
import { Buffer } from 'node:buffer';
import { specs as specCatalog } from '../public/specs.js';
import { iconAssets } from '../public/icon-assets.js';
import { HttpError } from './domain.mjs';
import { ProviderError } from './raid-helper.mjs';

const API = 'https://discord.com/api/v10';
const snowflake = (value) => /^\d{17,20}$/.test(String(value || ''));
// View channel, send messages, embed links, read message history, use external emojis.
const CHANNEL_PERMISSIONS = 1024 + 2048 + 16384 + 65536 + 262144;
const MENTION_EVERYONE = 131072n;
export const botReady = (env) =>
	typeof env.DISCORD_BOT_TOKEN === 'string' &&
	/^[\w.-]{50,120}$/.test(env.DISCORD_BOT_TOKEN) &&
	snowflake(env.DISCORD_GUILD_ID);

// Class and specialization icons of the website, uploaded as emojis of the bot's
// application (they do not use the server's emoji slots).
export const botIcons = iconAssets
	.filter((file) => /^assets\/icons\/((spec|role)\/)?\w+\.webp$/.test(file))
	.map((file) => ({ name: file.match(/(\w+)\.webp$/)[1], file }));
const iconNames = new Set(botIcons.map((icon) => icon.name));

export const classKeys = {
	warrior: 'Guerrero',
	paladin: 'Paladín',
	hunter: 'Cazador',
	rogue: 'Pícaro',
	priest: 'Sacerdote',
	shaman: 'Chamán',
	mage: 'Mago',
	warlock: 'Brujo',
	druid: 'Druida',
};
export const optionKinds = ['bench', 'tentative', 'absence'];
export function defaultConfig() {
	return {
		enabled: false,
		channelId: '',
		// Channel of the group runs (Buscar grupo), chosen per event when creating it.
		groupChannelId: '',
		// Channel of the raids of 10 (Busco grupo 10): «/grupo» publishes them there.
		raid10ChannelId: '',
		// A new group run is announced here, calling these roles.
		groupNoticeChannelId: '',
		groupNoticeRoles: [],
		mentionRoleId: '',
		color: '#8b1e2d',
		description: '',
		imageUrl: '',
		footer: 'Darkness of the Fallen',
		closeMinutes: 0,
		groupBy: 'class',
		buttonLabels: true,
		showWebLink: true,
		classes: [
			...Object.entries(classKeys).map(([key, name]) => ({
				name,
				icon: key,
				type: 'primary',
				limit: null,
				specs: Object.entries(specCatalog[key]).map(([id, spec]) => ({
					name: spec.name,
					icon: 'spec_' + (spec.icon || id),
					roleName: spec.category,
				})),
			})),
			{ name: 'Suplente', icon: '🪑', type: 'default', kind: 'bench', limit: null, specs: [] },
			{ name: 'Tentativo', icon: '❔', type: 'default', kind: 'tentative', limit: null, specs: [] },
			{ name: 'Ausente', icon: '🚫', type: 'default', kind: 'absence', limit: null, specs: [] },
		],
		roles: [
			{ name: 'Tanque', icon: 'role_tank', limit: null },
			{ name: 'Sanador', icon: 'role_healer', limit: null },
			{ name: 'DPS melee', icon: 'role_dps', limit: null },
			{ name: 'DPS distancia', icon: 'role_dps', limit: null },
		],
	};
}

const bad = (message) => new HttpError(400, message);
function label(value, what) {
	const name = typeof value === 'string' ? value.trim() : '';
	if (!name || name.length > 32 || /[:\n\r`]/.test(name))
		throw bad(`Nombre no válido en ${what} (1–32 caracteres, sin «:» ni saltos de línea).`);
	return name;
}
// An icon is one of the website's icons (by name), a server emoji written as
// <:name:id>, a standard emoji, or nothing.
function iconValue(value) {
	const icon = typeof value === 'string' ? value.trim() : '';
	if (!icon) return '';
	if (/^<a?:\w{2,32}:\d{17,20}>$/.test(icon) || iconNames.has(icon)) return icon;
	if (icon.length <= 16 && !/[\w<>:\s]/.test(icon)) return icon;
	throw bad(`Icono no válido: «${icon.slice(0, 40)}».`);
}
function limitValue(value) {
	if (value === null || value === undefined || value === '') return null;
	if (!Number.isInteger(value) || value < 1 || value > 1000)
		throw bad('Los límites deben ser un número entre 1 y 1000, o quedar vacíos.');
	return value;
}
const unique = (names, what) => {
	if (new Set(names.map((n) => n.toLowerCase())).size !== names.length)
		throw bad(`Hay ${what} con el nombre repetido.`);
};
export function cleanConfig(v) {
	if (!v || typeof v !== 'object') throw bad('Configuración no válida.');
	const base = defaultConfig();
	const id = (value, what) => {
		if (value === '' || value === undefined || value === null) return '';
		if (!snowflake(value)) throw bad(`El ID de ${what} debe ser el número que copia Discord.`);
		return String(value);
	};
	const line = (value, max) => {
		if (typeof (value ?? '') !== 'string' || (value ?? '').length > max)
			throw bad('Texto demasiado largo.');
		return (value ?? '').trim();
	};
	if (!Array.isArray(v.roles) || v.roles.length > 8) throw bad('Roles no válidos (máximo 8).');
	const roles = v.roles.map((r) => ({
		name: label(r?.name, 'un rol'),
		icon: iconValue(r?.icon),
		limit: limitValue(r?.limit),
	}));
	unique(
		roles.map((r) => r.name),
		'roles',
	);
	if (!Array.isArray(v.classes)) throw bad('Clases no válidas.');
	const classes = v.classes.map((c) => {
		const type = c?.type === 'default' ? 'default' : 'primary',
			name = label(c?.name, 'una clase u opción');
		if (!Array.isArray(c.specs ?? []) || (c.specs ?? []).length > 25)
			throw bad(`Especializaciones no válidas en ${name} (máximo 25).`);
		const specs =
			type === 'default'
				? []
				: (c.specs ?? []).map((s) => {
						const roleName = typeof s?.roleName === 'string' ? s.roleName.trim() : '';
						if (roleName && !roles.some((r) => r.name === roleName))
							throw bad(`El rol «${roleName.slice(0, 40)}» de ${name} no existe en la lista.`);
						return { name: label(s?.name, name), icon: iconValue(s?.icon), roleName };
					});
		unique(
			specs.map((s) => s.name),
			`especializaciones de ${name}`,
		);
		return {
			name,
			icon: iconValue(c.icon),
			type,
			...(type === 'default' ? { kind: optionKinds.includes(c.kind) ? c.kind : 'tentative' } : {}),
			limit: limitValue(c.limit),
			specs,
		};
	});
	unique(
		classes.map((c) => c.name),
		'clases u opciones',
	);
	const primary = classes.filter((c) => c.type === 'primary').length;
	if (primary < 1 || primary > 15) throw bad('Tiene que haber entre 1 y 15 clases.');
	if (classes.length - primary > 3)
		throw bad('Como máximo 3 opciones extra (suplente, tentativo, ausente).');
	const imageUrl = line(v.imageUrl, 300);
	if (imageUrl && !/^https:\/\/[^\s<>"]+$/.test(imageUrl))
		throw bad('La imagen debe ser una dirección https://.');
	const color = v.color ?? base.color;
	if (!/^#[0-9a-f]{6}$/i.test(color)) throw bad('Color no válido.');
	const closeMinutes = v.closeMinutes ?? 0;
	if (!Number.isInteger(closeMinutes) || closeMinutes < 0 || closeMinutes > 10080)
		throw bad('El cierre de inscripciones debe estar entre 0 y 10080 minutos.');
	return {
		enabled: v.enabled === true,
		channelId: id(v.channelId, 'canal'),
		groupChannelId: id(v.groupChannelId, 'canal de grupos'),
		raid10ChannelId: id(v.raid10ChannelId, 'canal de la raid de 10'),
		groupNoticeChannelId: id(v.groupNoticeChannelId, 'canal del aviso de grupos'),
		groupNoticeRoles: [
			...new Set(
				(Array.isArray(v.groupNoticeRoles)
					? v.groupNoticeRoles
					: String(v.groupNoticeRoles ?? '').split(/[\s,]+/)
				)
					.filter((r) => r !== '')
					.map((r) => id(r, 'rol del aviso de grupos')),
			),
		].slice(0, 5),
		mentionRoleId: id(v.mentionRoleId, 'rol'),
		color: color.toLowerCase(),
		description: line(v.description, 1500),
		imageUrl,
		footer: line(v.footer, 200),
		closeMinutes,
		groupBy: v.groupBy === 'role' ? 'role' : 'class',
		buttonLabels: v.buttonLabels !== false,
		showWebLink: v.showWebLink !== false,
		classes,
		roles,
	};
}

export function botState(db) {
	const row = db.prepare('SELECT data,app,emojis FROM raid_bot_config WHERE id=1').get();
	return {
		config: { ...defaultConfig(), ...JSON.parse(row.data) },
		app: JSON.parse(row.app),
		emojis: JSON.parse(row.emojis),
	};
}
// New events go out through the bot once it is connected and switched on.
export function botActive(db, env) {
	return botReady(env) && snowflake(botState(db).app.id);
}
export const botChannel = (config, env) => config.channelId || env.RAID_HELPER_CHANNEL_ID || '';
// ingestRaidEvent() checks the channel against the configured one; the bot's channel
// is chosen on the website.
export const botEnv = (env, doc) => ({ ...env, RAID_HELPER_CHANNEL_ID: doc.channelId });
const lookOf = (config) => ({
	color: config.color,
	imageUrl: config.imageUrl,
	footer: config.footer,
	groupBy: config.groupBy,
	buttonLabels: config.buttonLabels,
	showWebLink: config.showWebLink,
});

export async function botRest(env, transport, method, path, payload) {
	if (!botReady(env)) {
		const error = new ProviderError(401);
		error.service = 'bot';
		throw error;
	}
	const response = await transport(API + path, {
		method,
		redirect: 'manual',
		headers: {
			Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
			'Content-Type': 'application/json',
			'User-Agent': 'DarknessOfTheFallen (https://darknessofthefallen.com, 1)',
		},
		...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
		signal: AbortSignal.timeout(10000),
	});
	let data = {};
	try {
		if (response.status !== 204) data = await response.json();
	} catch {
		/* Empty or non-JSON bodies keep the HTTP status. */
	}
	if (response.ok) return data;
	const wait = Number(data.retry_after) || Number(response.headers?.get?.('retry-after')) || 60;
	const error = new ProviderError(response.status, Math.max(1, Math.min(Math.ceil(wait), 3600)));
	error.service = 'bot';
	error.code = Number(data.code) || 0;
	throw error;
}
export function botError(e) {
	if (e instanceof HttpError) return e.message;
	if (!(e instanceof ProviderError))
		return 'No se pudo confirmar la respuesta de Discord. Se volverá a intentar.';
	if (e.status === 401) return 'Falta el token del bot o no es válido (secreto DISCORD_BOT_TOKEN).';
	if (e.status === 403 || [50001, 50013].includes(e.code))
		return 'El bot no tiene permiso en el canal de convocatorias. Dale «Ver canal», «Enviar mensajes», «Insertar enlaces» y «Usar emojis externos».';
	if (e.status === 404)
		return 'Discord no encuentra el canal o el mensaje de la convocatoria. Revisa el canal configurado.';
	if (e.status === 429) return 'Discord pide esperar un momento. Se volverá a intentar solo.';
	return `Discord respondió HTTP ${e.status}.`;
}

export function emojiOf(icon, emojis) {
	if (!icon) return null;
	const custom = /^<(a?):(\w{2,32}):(\d{17,20})>$/.exec(icon);
	if (custom) return { name: custom[2], id: custom[3], ...(custom[1] ? { animated: true } : {}) };
	if (/^\w+$/.test(icon)) return emojis[icon] ? { name: icon, id: emojis[icon] } : null;
	return { name: icon };
}
const emojiText = (e) => (!e ? '' : e.id ? `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>` : e.name);
export const plain = (value) => String(value ?? '').replace(/([\\*_~`|>#[\]()@:])/g, '\\$1');

// Group runs in a forum channel: one post per call-up, its replies are the chat, and the
// forum tags «Abierta», «Llena» and «Cerrada» say how it stands.
const FORUM = 15,
	SEND_IN_THREADS = 274877906944,
	MANAGE_THREADS = 17179869184,
	FORUM_TAGS = { open: 'abierta', full: 'llena', closed: 'cerrada' };
const tagKey = (name) =>
	String(name || '')
		.toLowerCase()
		.normalize('NFD')
		.replace(/[^a-z]/g, '');
const postDate = new Intl.DateTimeFormat('es-ES', {
	timeZone: 'Europe/Madrid',
	weekday: 'short',
	day: 'numeric',
	month: 'short',
	hour: '2-digit',
	minute: '2-digit',
});
export const threadName = (doc) =>
	[
		String(doc.title || '').trim(),
		minLevel(doc.minLevel) ? `nivel ${doc.minLevel}+` : '',
		postDate
			.format(new Date(doc.startTime * 1000))
			.replace(/,/g, '')
			.replace(/\./g, ''),
	]
		.filter(Boolean)
		.join(' · ')
		.slice(0, 100);
const isFull = (doc) => {
	const limit = Number(doc.advancedSettings?.limit) || 0,
		active = doc.signUps.filter(
			(s) => s.status === 'primary' && classOf(doc, s.className)?.type !== 'default',
		).length;
	return limit > 0 && active >= limit;
};
const tagsFor = (forum, state) => (forum.tags?.[state] ? [forum.tags[state]] : []);
export const forumTagIds = (channel) =>
	Object.fromEntries(
		Object.entries(FORUM_TAGS).map(([k, n]) => [
			k,
			(channel.available_tags || []).find((t) => tagKey(t.name) === n)?.id || null,
		]),
	);

export const closesAt = (doc) =>
	(doc.startTime - (Number(doc.advancedSettings?.closeMinutes) || 0) * 60) * 1000;
export const signupsOpen = (doc) => Date.now() < closesAt(doc);
const classOf = (doc, name) => doc.classes.find((c) => c.name === name);
const ordered = (doc) =>
	[...doc.signUps].sort((a, b) => a.entryTime - b.entryTime || Number(a.id) - Number(b.id));

// Composition of a call-up, chosen when creating it: at most so many tanks and healers
// (the rest are DPS), and optionally tanks of different classes. The roles are told apart
// by their icon, so a renamed role in the template still counts.
const TANK = 'role_tank',
	HEALER = 'role_healer';
export function composition(v) {
	if (!v || typeof v !== 'object') return null;
	const count = (value, max, what) => {
		if (value === null || value === undefined || value === '' || value === 0) return null;
		const n = Number(value);
		if (!Number.isInteger(n) || n < 1 || n > max)
			throw new HttpError(400, `El máximo de ${what} debe estar entre 1 y ${max}.`);
		return n;
	};
	const c = {
		tanks: count(v.tanks, 10, 'tanques'),
		healers: count(v.healers, 15, 'sanadores'),
		distinctTanks: v.distinctTanks === true,
		// The raid of 10: the call-up shows whether the group covers its needs (see UTILITIES).
		...(v.utility === true ? { utility: true } : {}),
	};
	return c.tanks || c.healers || c.distinctTanks || c.utility ? c : null;
}
// What the raid of 10 asks of a group (WoW Forever raid podcast, Dec 2026): slow, remove
// curses and cure poisons, and a DPS who can heal for the hard bosses. Classes as in Classic:
// Frostbolt, Frost Shock, Concussive Shot, Hamstring, Crippling Poison, Mind Flay (shadow);
// Remove Curse; Cure Poison and Purify. The spec decides only for the shadow priest.
export const UTILITIES = [
	{
		icon: '🧊',
		name: 'Ralentizar',
		classes: ['Mago', 'Chamán', 'Cazador', 'Guerrero', 'Pícaro'],
		specs: ['Sacerdote|Sombras'],
		who: 'mago, chamán, cazador, guerrero, pícaro o sacerdote sombra',
	},
	{ icon: '🧿', name: 'Maldiciones', classes: ['Mago', 'Druida'], who: 'mago o druida' },
	{
		icon: '🧪',
		name: 'Venenos',
		classes: ['Druida', 'Chamán', 'Paladín'],
		who: 'druida, chamán o paladín',
	},
	{
		icon: '💚',
		name: 'DPS que cura',
		dps: ['Sacerdote', 'Druida', 'Chamán', 'Paladín'],
		who: 'sacerdote, druida, chamán o paladín de DPS',
	},
];
// Which of them the placed sign-ups cover.
export function utilityCover(signUps) {
	return UTILITIES.map((u) => ({
		...u,
		ok: signUps.some((s) =>
			u.dps
				? u.dps.includes(s.className) && /^DPS/i.test(s.roleName || '')
				: u.classes.includes(s.className) ||
					(u.specs || []).includes(`${s.className}|${s.specName}`),
		),
	}));
}
// The template's roles with the call-up's limits, and the roles whose classes may not repeat.
export function applyComposition(roles, c) {
	if (!c) return { roles, distinct: [] };
	const out = roles.map((r) =>
		r.icon === TANK && c.tanks
			? { ...r, limit: c.tanks }
			: r.icon === HEALER && c.healers
				? { ...r, limit: c.healers }
				: r,
	);
	return {
		roles: out,
		distinct: c.distinctTanks ? out.filter((r) => r.icon === TANK).map((r) => r.name) : [],
	};
}
const distinctRoles = (doc) => doc.distinctRoles || [];
// Published in the groups channel (older ones are known by their forum post).
export const isGroupRun = (doc) => Boolean(doc.group || doc.forum);
// The channels of group runs: Buscar grupo and, if set, Busco grupo 10.
export const groupChannels = (config) =>
	[config.groupChannelId, config.raid10ChannelId].filter(snowflake);
// Why a sign-up may not take a place in this role: the role is full, or one of its classes
// is already there and the role asks for different classes. Null when it may.
export function signupBlock(doc, userId, className, specName) {
	const cls = classOf(doc, className);
	if (!cls || cls.type === 'default') return null;
	// A full group run takes no one else: there is no queue, only «Suplente».
	const limit = Number(doc.advancedSettings?.limit) || 0;
	if (isGroupRun(doc) && limit) {
		const placed = (doc.signUps || []).filter(
			(s) =>
				s.userId !== userId &&
				s.status === 'primary' &&
				classOf(doc, s.className)?.type !== 'default',
		).length;
		if (placed >= limit)
			return `El grupo está completo (${placed}/${limit}). Puedes apuntarte como **Suplente**.`;
	}
	const role = (cls.specs || []).find((s) => s.name === specName)?.roleName || '',
		r = doc.roles.find((x) => x.name === role);
	if (!r) return null;
	const others = (doc.signUps || []).filter(
		(s) =>
			s.userId !== userId &&
			s.status === 'primary' &&
			s.roleName === role &&
			classOf(doc, s.className)?.type !== 'default',
	);
	if (r.limit && others.length >= r.limit)
		return `Ya no quedan plazas de **${r.name}** (${others.length}/${r.limit}). Puedes apuntarte con otra especialización o como suplente.`;
	if (distinctRoles(doc).includes(role) && others.some((s) => s.className === cls.name))
		return `Ya hay un **${cls.name}** como ${r.name.toLowerCase()} y en esta convocatoria tienen que ser de clases distintas. Puedes apuntarte con otra especialización o como suplente.`;
	return null;
}

// Places go in order of arrival: over the event, class or role limit (or a class repeated
// in a role that asks for different ones), a sign-up waits in the queue and moves up by
// itself when someone leaves.
export function settle(doc) {
	const limit = Number(doc.advancedSettings?.limit) || Infinity,
		distinct = distinctRoles(doc),
		perRole = {},
		perRoleClass = {},
		perClass = {};
	let total = 0;
	for (const signup of ordered(doc)) {
		const cls = classOf(doc, signup.className);
		const target = doc.signUps.find((s) => s.id === signup.id);
		if (cls?.type === 'default') {
			target.status = 'primary';
			continue;
		}
		const roleLimit = doc.roles.find((r) => r.name === signup.roleName)?.limit || Infinity,
			classLimit = cls?.limit || Infinity,
			role = signup.roleName || '',
			fits =
				total < limit &&
				(perRole[role] || 0) < roleLimit &&
				(perClass[signup.className] || 0) < classLimit &&
				!(distinct.includes(role) && perRoleClass[`${role}|${signup.className}`]);
		target.status = fits ? 'primary' : 'queued';
		if (fits) {
			total++;
			perRole[role] = (perRole[role] || 0) + 1;
			perRoleClass[`${role}|${signup.className}`] = 1;
			perClass[signup.className] = (perClass[signup.className] || 0) + 1;
		}
	}
	return doc;
}
export function applySignup(doc, { userId, name, className, specName }) {
	const cls = classOf(doc, className);
	if (!cls) throw new HttpError(400, 'Esa opción ya no está en la plantilla de la convocatoria.');
	const spec = (cls.specs || []).find((s) => s.name === specName),
		previous = doc.signUps.find((s) => s.userId === userId),
		wasPlaced = previous && classOf(doc, previous.className)?.type !== 'default';
	if (cls.type !== 'default' && cls.specs?.length && !spec)
		throw new HttpError(400, 'Elige una especialización de la plantilla.');
	// A full role (or a repeated class where they must differ) is refused, not queued.
	const blocked = signupBlock(doc, userId, cls.name, spec?.name || '');
	if (blocked) throw new HttpError(409, blocked);
	const signup = {
		id: previous?.id ?? String(doc.nextSignup++),
		userId,
		name: String(name).slice(0, 60),
		className: cls.name,
		specName: spec?.name || '',
		roleName: spec?.roleName || '',
		status: 'primary',
		// Changing class keeps the place; coming back from «ausente» goes to the end.
		entryTime: wasPlaced ? previous.entryTime : Date.now(),
	};
	doc.signUps = [...doc.signUps.filter((s) => s.userId !== userId), signup];
	return signup;
}

function clip(lines) {
	const kept = [];
	let size = 0;
	for (const text of lines) {
		if (size + text.length + 1 > 980) break;
		kept.push(text);
		size += text.length + 1;
	}
	if (kept.length < lines.length) kept.push(`… y ${lines.length - kept.length} más`);
	return kept.join('\n') || '—';
}
// The Discord message of an event: embed with the sign-ups and the sign-up buttons.
// Below this level a raider is marked in the list (with their level) so the leader sees
// who still has to finish levelling before the raid.
export const GROUP_COMMAND = {
	name: 'grupo',
	type: 1,
	description: 'Crea un grupo en Buscar-grupo: el bot te pregunta paso a paso',
	// In the server and in the private chat with the bot.
	contexts: [0, 1],
	integration_types: [0],
};
export const RAID_MIN_LEVEL = 45;
// How often an open call-up is drawn again so the levels shown stay current.
export const LEVELS_EVERY_MS = 8 * 3600000;
// An event may ask for a minimum level (group runs: 55 for Lower, 59 for Upper): below it
// the bot does not let a character sign up.
export const minLevel = (value) => {
	const n = Number(value);
	return Number.isInteger(n) && n >= 1 && n <= 60 ? n : null;
};
export const underLevel = (doc, character) =>
	Boolean(minLevel(doc.minLevel)) && !(Number(character?.level) >= doc.minLevel);
// Level of each signed-up member, from their character on the web: the one whose name the
// sign-up starts with, else the main, else the highest. Members without one are not marked.
export function signupLevels(db, doc) {
	const levels = new Map(),
		pick = db.prepare(
			'SELECT name,level,is_main,class FROM characters WHERE user_id=? AND archived_at IS NULL AND level IS NOT NULL',
		);
	// The character's class too: a substitute shows what they would bring.
	levels.classes = new Map();
	for (const s of doc.signUps || []) {
		const chars = pick.all(s.userId);
		if (!chars.length) continue;
		const first = String(s.name || '')
			.trim()
			.split(/\s+/)[0]
			.toLowerCase();
		// Several characters can share the name (a level-1 copy from an import): the highest wins.
		const named = chars.filter((c) => c.name.toLowerCase() === first),
			pool = named.length
				? named
				: chars.filter((c) => c.is_main).length
					? chars.filter((c) => c.is_main)
					: chars,
			char = pool.reduce((a, b) => (b.level > a.level ? b : a));
		levels.set(s.userId, char.level);
		if (char.class) levels.classes.set(s.userId, char.class);
	}
	return levels;
}
export function renderMessage(doc, eventId, emojis, origin, closed = false, levels = new Map()) {
	const look = doc.look || {},
		icon = (value) => emojiText(emojiOf(value, emojis)),
		all = ordered(doc),
		placed = all.filter((s) => classOf(doc, s.className)?.type !== 'default'),
		active = placed.filter((s) => s.status === 'primary'),
		queued = placed.filter((s) => s.status !== 'primary'),
		limit = Number(doc.advancedSettings?.limit) || null,
		position = new Map(active.map((s, i) => [s.id, String(i + 1).padStart(2, '0')]));
	const specIcon = (s) =>
			icon(classOf(doc, s.className)?.specs?.find((x) => x.name === s.specName)?.icon),
		classIcon = (s) => icon(classOf(doc, s.className)?.icon),
		// Each sign-up shows its character's level next to the name.
		known = (s) => Number.isInteger(levels.get(s.userId)),
		mark = (s) => (known(s) ? ` · ${levels.get(s.userId)}` : '');
	// Header: when, who leads, how full; then a rule and the sign-ups below.
	const lines = [];
	const when = Number.isFinite(doc.endTime)
		? `<t:${doc.startTime}:F> → <t:${doc.endTime}:t>`
		: `<t:${doc.startTime}:F>`;
	lines.push(`📅 **${when}** · <t:${doc.startTime}:R>`);
	const tags = [doc.roster, doc.leaderName ? `👑 ${plain(doc.leaderName)}` : '']
		.filter(Boolean)
		.map((t) => (t.startsWith('👑') ? t : plain(t)));
	if (tags.length) lines.push(tags.join('  ·  '));
	if (minLevel(doc.minLevel)) lines.push(`⬆️ Nivel mínimo **${doc.minLevel}**`);
	const filled = limit ? Math.min(10, Math.ceil((active.length / limit) * 10)) : 0;
	lines.push(
		'',
		`👥 **${active.length}${limit ? '/' + limit : ''}** inscritos` +
			(limit ? `  \`${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)}\`` : '') +
			(queued.length ? `  ·  ⏳ ${queued.length} en cola` : ''),
	);
	const roleLine = doc.roles
		.map((r) => {
			const count = active.filter((s) => s.roleName === r.name).length;
			return `${icon(r.icon)} ${plain(r.name)} **${count}${r.limit ? '/' + r.limit : ''}**`.trim();
		})
		.join('  ·  ');
	if (roleLine) lines.push(roleLine);
	// The raid of 10: what the group covers, and who could bring what is missing.
	if (doc.utility) {
		const cover = utilityCover(active);
		lines.push(cover.map((u) => `${u.icon} ${u.name} ${u.ok ? '✅' : '❌'}`).join('  ·  '));
		const missing = cover.filter((u) => !u.ok);
		if (missing.length)
			lines.push(
				`-# Falta: ${missing.map((u) => `${u.name.toLowerCase()} (${u.who})`).join('; ')}.`,
			);
	}
	if (distinctRoles(doc).length)
		lines.push(
			`-# ${distinctRoles(doc).map(plain).join(', ')}: de clases distintas (no se repite clase).`,
		);
	if (all.some(known))
		lines.push(
			`-# Al lado de cada nombre, su nivel (se actualiza cada ${LEVELS_EVERY_MS / 3600000} horas)`,
		);
	if (doc.description)
		lines.push(
			'',
			...String(doc.description)
				.split('\n')
				.map((l) => `> ${l}`),
		);
	if (closed) lines.push('', '🔒 **Inscripciones cerradas**');
	lines.push('', '━━━━━━━━━━━━━━━━━━━━');
	const fields = [];
	// Discord lays inline fields out up to three per row. The classes (or roles) always show,
	// empty ones with «—», and every block starts a new row.
	// A field holds 1024 characters (about 11 people with two custom emojis each): a long
	// list continues in the next column instead of ending in «… y N más».
	const group = (title, members, line, always = false) => {
		if (!(members.length || always) || fields.length >= 24) return;
		const name = `${title} (${members.length})`.slice(0, 256);
		if (!members.length) return void fields.push({ name, value: '—', inline: true });
		let rest = members.map(line);
		for (let part = 0; rest.length && fields.length < 24; part++) {
			let size = 0,
				take = 0;
			while (take < rest.length && size + rest[take].length + 1 <= 980)
				size += rest[take++].length + 1;
			// The third column, or the last free field, keeps the «… y N más» of clip().
			const last = part === 2 || fields.length === 23;
			fields.push({
				name: part ? '​' : name,
				value: last ? clip(rest) : rest.slice(0, Math.max(take, 1)).join('\n'),
				inline: true,
			});
			rest = last ? [] : rest.slice(Math.max(take, 1));
		}
	};
	// A row of one or two lists closes with a non-inline blank field rather than empty columns:
	// Discord then gives each list half (or all) of the width, so long names stay on one line,
	// and the blank field leaves a little air between blocks.
	const newRow = () => {
		let open = 0;
		for (let i = fields.length - 1; i >= 0 && fields[i].inline; i--) open++;
		if (open % 3 && fields.length < 25)
			fields.push({ name: '\u200b', value: '\u200b', inline: false });
	};
	if (look.groupBy === 'role') {
		// Inside each role, players of the same class sit together (template order),
		// then by sign-up order. Tanks and healers share the first row; DPS start a new one.
		const classRank = new Map(doc.classes.map((c, i) => [c.name, i]));
		const byClass = (a, b) =>
			(classRank.get(a.className) ?? 99) - (classRank.get(b.className) ?? 99) ||
			position.get(a.id).localeCompare(position.get(b.id));
		let dps = false;
		for (const role of doc.roles) {
			if (/^DPS/i.test(role.name) && !dps) {
				dps = true;
				newRow();
			}
			group(
				`${icon(role.icon)} ${role.name}`.trim(),
				active.filter((s) => s.roleName === role.name).sort(byClass),
				// One icon per line (the spec says the class too): lines stay short, so a role
				// of up to ~20 people fits one field and two lists share the row at half width
				// instead of spilling into a narrow third column where names wrap.
				(s) =>
					`${specIcon(s) || classIcon(s)} \`${position.get(s.id)}\` ${plain(s.name)}${mark(s)}`,
				true,
			);
		}
		group(
			'Sin rol',
			active.filter((s) => !doc.roles.some((r) => r.name === s.roleName)),
			(s) => `${classIcon(s)} \`${position.get(s.id)}\` ${plain(s.name)}${mark(s)}`,
		);
	} else {
		for (const cls of doc.classes.filter((c) => c.type !== 'default'))
			group(
				`${icon(cls.icon)} ${cls.name}`.trim(),
				active.filter((s) => s.className === cls.name),
				(s) => `${specIcon(s)} \`${position.get(s.id)}\` ${plain(s.name)}${mark(s)}`.trim(),
				true,
			);
		group(
			'Otros',
			active.filter((s) => !classOf(doc, s.className)),
			(s) => `\`${position.get(s.id)}\` ${plain(s.name)} · ${plain(s.className)}${mark(s)}`,
		);
	}
	newRow();
	group('⏳ En cola', queued, (s) =>
		`${classIcon(s)}${specIcon(s)} ${plain(s.name)}${mark(s)}`.trim(),
	);
	newRow();
	for (const cls of doc.classes.filter((c) => c.type === 'default'))
		group(
			`${icon(cls.icon)} ${cls.name}`.trim(),
			all.filter((s) => s.className === cls.name),
			// Substitutes and maybes show their character's class and level.
			(s) =>
				`${icon(classOf(doc, levels.classes?.get(s.userId))?.icon)} ${plain(s.name)}${mark(s)}`.trim(),
		);
	newRow();
	// No trailing blank field (a list's continuation column has a name of '\u200b' too, but people).
	while (fields.length && fields.at(-1).name === '\u200b' && fields.at(-1).value === '\u200b')
		fields.pop();
	const web = /^https:\/\//.test(origin || ''),
		logo = web ? `${origin}/assets/app-icon-192.png` : null;
	// The how-to stays in the footer, small, next to the guild's crest.
	const footer = [
		look.footer,
		closed
			? ''
			: 'Para apuntarte: entra en la web con Discord → Mi perfil → Personajes → Actualizar desde Battle.net',
	]
		.filter(Boolean)
		.join('  ·  ');
	const embed = {
		...(doc.category
			? {
					author: {
						name: `Convocatoria ${doc.category}`.slice(0, 256),
						...(logo ? { icon_url: logo } : {}),
					},
				}
			: {}),
		title: `⚔️ ${doc.title}`.slice(0, 256),
		// No thumbnail: it narrows the header and the crest already shows in the author and footer.
		...(web ? { url: `${origin}/raids` } : {}),
		description: lines.join('\n').slice(0, 4000),
		color: parseInt((look.color || '#8b1e2d').slice(1), 16),
		fields,
		...(footer
			? { footer: { text: footer.slice(0, 2048), ...(logo ? { icon_url: logo } : {}) } }
			: {}),
		...(look.imageUrl ? { image: { url: look.imageUrl } } : {}),
	};
	// One button signs up with the player's own character: its class comes from the web.
	const button = (cls) => {
		const emoji = emojiOf(cls.icon, emojis);
		return {
			type: 2,
			style: 2,
			custom_id: `rs:c:${eventId}:${cls.name}`,
			disabled: closed,
			label: cls.name,
			...(emoji ? { emoji } : {}),
		};
	};
	const main = [
		{
			type: 2,
			style: 3,
			custom_id: `rs:a:${eventId}`,
			label: 'Apuntarme',
			emoji: { name: '✅' },
			disabled: closed,
		},
		...doc.classes.filter((c) => c.type === 'default').map(button),
		{ type: 2, style: 4, custom_id: `rs:x:${eventId}`, label: 'Retirarme', disabled: closed },
	].slice(0, 5);
	const rows = [{ type: 1, components: main }];
	const second = [];
	// In a group run's forum post only its organizer writes, through this button.
	if (doc.forum)
		second.push({
			type: 2,
			style: 1,
			custom_id: `rs:n:${eventId}`,
			label: 'Aviso del organizador',
			emoji: { name: '📣' },
			disabled: Date.now() >= doc.endTime * 1000,
		});
	if (look.showWebLink !== false && /^https:\/\//.test(origin || ''))
		second.push(
			{ type: 2, style: 5, label: 'Mi perfil (Battle.net)', url: `${origin}/perfil` },
			{ type: 2, style: 5, label: 'Ver en la web', url: `${origin}/raids` },
		);
	if (second.length) rows.push({ type: 1, components: second });
	return { embeds: [embed], components: rows, allowed_mentions: { parse: [] } };
}

// Saves the event and queues the edit of its Discord message. `bump` marks an edit of the
// event itself (not a sign-up), which is what a concurrent website edit checks against.
export function saveDoc(db, eventId, doc, bump = false) {
	settle(doc);
	if (bump) doc.lastUpdated = Math.max(Math.floor(Date.now() / 1000), (doc.lastUpdated || 0) + 1);
	const closes = closesAt(doc),
		time = Date.now();
	db.prepare(
		'UPDATE raid_bot_events SET data=?,dirty=1,next_at=?,closes_at=?,closed=CASE WHEN ?>? THEN 0 ELSE closed END WHERE event_id=?',
	).run(JSON.stringify(doc), time, closes, closes, time, eventId);
	return doc;
}
export function botEvent(db, eventId) {
	const row = db
		.prepare(
			'SELECT * FROM raid_bot_events WHERE event_id=? AND removed=0 AND message_id IS NOT NULL',
		)
		.get(eventId);
	return row ? { row, doc: JSON.parse(row.data) } : null;
}

// Same interface as raidHelper(): the sync job runner drives both the same way.
export function botProvider(db, env, transport = fetch) {
	const load = (messageId) => {
		const row = db
			.prepare('SELECT * FROM raid_bot_events WHERE message_id=? AND removed=0')
			.get(String(messageId));
		if (!row) {
			const error = new ProviderError(404);
			error.service = 'bot';
			throw error;
		}
		return row;
	};
	const change = (messageId, bump, fn) => {
		const row = load(messageId),
			doc = JSON.parse(row.data);
		fn(doc);
		return saveDoc(db, row.event_id, doc, bump);
	};
	return {
		list: async () => [],
		get: async (messageId) => JSON.parse(load(messageId).data),
		async create(payload, eventId, retry = false) {
			const existing = db.prepare('SELECT * FROM raid_bot_events WHERE event_id=?').get(eventId);
			if (existing?.message_id) return JSON.parse(existing.data);
			const { config, emojis } = botState(db),
				event = db
					.prepare('SELECT category,roster,channel_id FROM raid_events WHERE id=?')
					.get(eventId),
				// The channel was chosen when the event was created (raids or group runs).
				channel = snowflake(event?.channel_id) ? event.channel_id : botChannel(config, env),
				group = groupChannels(config).includes(channel) && channel !== botChannel(config, env);
			if (!snowflake(channel))
				throw new HttpError(409, 'Falta indicar el canal de Discord de las convocatorias.');
			let forum = null;
			if (group) {
				const info = await botRest(env, transport, 'GET', `/channels/${channel}`);
				if (info?.type === FORUM) forum = { tags: forumTagIds(info), state: 'open' };
			}
			const start = Number(payload.date);
			const doc = settle({
				id: null,
				serverId: env.DISCORD_GUILD_ID,
				channelId: channel,
				leaderId: payload.leaderId,
				leaderName:
					db.prepare('SELECT display_name FROM users WHERE id=?').get(payload.leaderId)
						?.display_name || '',
				title: payload.title,
				description: String(payload.description || ''),
				category: event?.category || '',
				roster: event?.roster || '',
				startTime: start,
				endTime: start + Number(payload.advancedSettings.duration) * 60,
				lastUpdated: Math.floor(Date.now() / 1000),
				advancedSettings: {
					limit: payload.advancedSettings.limit,
					closeMinutes: config.closeMinutes,
				},
				classes: config.classes,
				...(() => {
					// The composition chosen when creating it: tank and healer limits.
					const { roles, distinct } = applyComposition(config.roles, payload.composition);
					return { roles, ...(distinct.length ? { distinctRoles: distinct } : {}) };
				})(),
				look: lookOf(config),
				...(payload.composition?.utility ? { utility: true } : {}),
				...(minLevel(payload.minLevel) ? { minLevel: minLevel(payload.minLevel) } : {}),
				...(group ? { group: true } : {}),
				signUps: [],
				nextSignup: 1,
			});
			if (forum) doc.forum = { ...forum, name: threadName(doc) };
			let messageId = null,
				threadId = null;
			// A repeated attempt first looks for the message a lost answer may have left.
			if (retry && forum) {
				// The post may exist already: its first message carries the event's buttons.
				const active = await botRest(
					env,
					transport,
					'GET',
					`/guilds/${env.DISCORD_GUILD_ID}/threads/active`,
				);
				for (const t of (active?.threads || []).filter((t) => t.parent_id === channel)) {
					const first = await botRest(
						env,
						transport,
						'GET',
						`/channels/${t.id}/messages/${t.id}`,
					).catch(() => null);
					if (JSON.stringify(first?.components || []).includes(`rs:x:${eventId}`)) {
						threadId = t.id;
						messageId = first.id;
						break;
					}
				}
			} else if (retry) {
				const recent = await botRest(
					env,
					transport,
					'GET',
					`/channels/${channel}/messages?limit=50`,
				);
				messageId =
					(Array.isArray(recent) ? recent : []).find((m) =>
						JSON.stringify(m.components || []).includes(`rs:x:${eventId}`),
					)?.id || null;
			}
			if (!messageId && forum) {
				const post = await botRest(env, transport, 'POST', `/channels/${channel}/threads`, {
					name: doc.forum.name,
					auto_archive_duration: 10080,
					applied_tags: tagsFor(forum, 'open'),
					message: renderMessage(
						doc,
						eventId,
						emojis,
						env.APP_ORIGIN,
						false,
						signupLevels(db, doc),
					),
				});
				threadId = post?.id;
				messageId = post?.message?.id || post?.id;
				if (snowflake(threadId)) await announceGroup(env, transport, config, doc, threadId);
			} else if (!messageId) {
				// Group runs do not call the raid role.
				const mention = !group && snowflake(config.mentionRoleId) ? config.mentionRoleId : null;
				const message = await botRest(env, transport, 'POST', `/channels/${channel}/messages`, {
					...renderMessage(doc, eventId, emojis, env.APP_ORIGIN, false, signupLevels(db, doc)),
					...(mention ? { content: `<@&${mention}>` } : {}),
					allowed_mentions: mention ? { roles: [mention] } : { parse: [] },
					nonce: eventId.replace(/-/g, '').slice(0, 25),
					enforce_nonce: true,
				});
				messageId = message.id;
			}
			if (!snowflake(messageId)) throw new ProviderError(502);
			doc.id = messageId;
			if (forum) {
				if (!snowflake(threadId)) throw new ProviderError(502);
				doc.threadId = threadId;
			}
			// The message lives in the post's thread when the channel is a forum.
			db.prepare(
				'INSERT OR REPLACE INTO raid_bot_events(event_id,message_id,channel_id,data,closes_at) VALUES(?,?,?,?,?)',
			).run(eventId, messageId, threadId || channel, JSON.stringify(doc), closesAt(doc));
			return doc;
		},
		update: async (messageId, payload) =>
			change(messageId, true, (doc) => {
				doc.title = payload.title;
				doc.startTime = payload.startTime;
				doc.endTime = payload.endTime;
				doc.advancedSettings.limit = payload.advancedSettings.limit;
				if (typeof payload.description === 'string') doc.description = payload.description;
				for (const role of payload.roles || []) {
					const target = doc.roles.find((r) => r.name === role.name);
					if (target) target.limit = role.limit;
				}
			}),
		async remove(messageId) {
			const row = load(messageId),
				post = JSON.parse(row.data).threadId;
			try {
				await botRest(
					env,
					transport,
					'DELETE',
					// A forum post goes away whole.
					post ? `/channels/${post}` : `/channels/${row.channel_id}/messages/${row.message_id}`,
				);
			} catch (e) {
				if (e.status !== 404 && !(post && e.status === 403)) throw e;
				// Without «Gestionar hilos» the bot cannot delete a post: it marks it cancelled,
				// switches its buttons off and archives it instead (a post's author may do that).
				if (e.status === 403)
					await cancelPost(env, transport, row, JSON.parse(row.data), botState(db).emojis);
			}
			db.prepare('UPDATE raid_bot_events SET removed=1,dirty=0 WHERE event_id=?').run(row.event_id);
		},
		signup: async (messageId, value) => change(messageId, false, (doc) => applySignup(doc, value)),
		editSignup: async (messageId, _signup, value) =>
			change(messageId, false, (doc) => applySignup(doc, value)),
		removeSignup: async (messageId, signupId) =>
			change(messageId, false, (doc) => {
				doc.signUps = doc.signUps.filter((s) => String(s.id) !== String(signupId));
			}),
	};
}

// Category and roster live on the website; the message shows them.
export function botMeta(db, eventId, meta) {
	const event = botEvent(db, eventId);
	if (!event) return;
	saveDoc(db, eventId, { ...event.doc, category: meta.category, roster: meta.roster });
}
// A template saved on the website reaches the open events and their Discord messages.
export function applyTemplate(db, config) {
	const rows = db
		.prepare(
			"SELECT b.event_id,b.data FROM raid_bot_events b JOIN raid_events e ON e.id=b.event_id WHERE b.removed=0 AND b.message_id IS NOT NULL AND e.state='Abierta' AND e.starts_at>?",
		)
		.all(new Date().toISOString());
	for (const row of rows) {
		const doc = JSON.parse(row.data);
		doc.classes = config.classes;
		// The call-up keeps its own tank and healer limits (its composition).
		doc.roles = config.roles.map((r) => {
			const own = doc.roles?.find((x) => x.name === r.name)?.limit;
			return own ? { ...r, limit: own } : r;
		});
		doc.look = lookOf(config);
		doc.advancedSettings.closeMinutes = config.closeMinutes;
		saveDoc(db, row.event_id, doc, true);
	}
	return rows.map((row) => row.event_id);
}

// A new group run is announced in the chosen channel (General), calling the chosen roles,
// with a link to its post. Only when the post is created, so a retry never calls twice;
// a failed announcement does not stop the run.
export const groupNotice = (doc, threadId, roles) =>
	[
		`🧭 **Nuevo grupo${doc.leaderName ? ` de ${plain(doc.leaderName)}` : ''}:** ${plain(doc.forum?.name || threadName(doc))}`,
		`Apuntaos aquí → <#${threadId}>`,
		roles.map((r) => `<@&${r}>`).join(' '),
	]
		.filter(Boolean)
		.join('\n');
async function announceGroup(env, transport, config, doc, threadId) {
	const channel = config.groupNoticeChannelId,
		roles = (config.groupNoticeRoles || []).filter(snowflake);
	if (!snowflake(channel)) return;
	try {
		await botRest(env, transport, 'POST', `/channels/${channel}/messages`, {
			content: groupNotice(doc, threadId, roles),
			allowed_mentions: { parse: [], roles },
		});
	} catch (e) {
		console.warn('Group run announcement failed:', e.status || '', e.message);
	}
}

// Brings a forum post in line with its call-up: the tag, the title and, once the run has
// ended, archived and locked. Returns when to look again, or null.
async function updatePost(env, transport, row, doc, closed) {
	const forum = doc.forum;
	const ended =
		Date.now() >= doc.endTime * 1000 ||
		!['Abierta', 'Pendiente de publicación'].includes(row.state);
	if (forum.archived && ended) return null;
	const state = closed ? 'closed' : isFull(doc) ? 'full' : 'open',
		name = threadName(doc),
		patch = {};
	if (state !== forum.state && forum.tags?.[state]) patch.applied_tags = tagsFor(forum, state);
	if (name !== forum.name) patch.name = name;
	if (ended) Object.assign(patch, { archived: true, locked: true });
	// An ended event moved to a future date: its post opens again.
	else if (forum.archived) Object.assign(patch, { archived: false, locked: false });
	if (Object.keys(patch).length)
		try {
			await botRest(env, transport, 'PATCH', `/channels/${row.channel_id}`, patch);
		} catch (e) {
			// Without «Gestionar hilos» the post is archived (or opened) but its lock stays.
			if (e.status !== 403 || !('locked' in patch)) throw e;
			const { locked, ...rest } = patch;
			await botRest(env, transport, 'PATCH', `/channels/${row.channel_id}`, rest);
		}
	doc.forum = { ...forum, state, name, archived: ended };
	return closed && !ended ? doc.endTime * 1000 : null;
}

async function cancelPost(env, transport, row, doc, emojis) {
	await botRest(env, transport, 'PATCH', `/channels/${row.channel_id}/messages/${row.message_id}`, {
		...renderMessage(doc, row.event_id, emojis, env.APP_ORIGIN, true),
		content: '❌ **Convocatoria cancelada.**',
		allowed_mentions: { parse: [] },
	});
	const forum = doc.forum || {},
		patch = {
			name: `Cancelada · ${forum.name || doc.title || ''}`.slice(0, 100),
			...(forum.tags?.closed ? { applied_tags: tagsFor(forum, 'closed') } : {}),
			archived: true,
		};
	await botRest(env, transport, 'PATCH', `/channels/${row.channel_id}`, {
		...patch,
		locked: true,
	}).catch((e) => {
		if (e.status !== 403) throw e;
		return botRest(env, transport, 'PATCH', `/channels/${row.channel_id}`, patch);
	});
}

export function nextBotRenderAt(db) {
	return (
		db
			.prepare(
				'SELECT MIN(CASE WHEN dirty=1 THEN next_at ELSE MIN(closes_at,next_at+?) END) due FROM raid_bot_events WHERE removed=0 AND message_id IS NOT NULL AND (dirty=1 OR closed=0)',
			)
			.get(LEVELS_EVERY_MS).due ?? null
	);
}
const rendering = new WeakSet();
// Brings the Discord messages up to date: changed events, and events whose sign-ups
// have just closed (their buttons switch off).
export async function deliverBotRenders(db, env, transport = fetch, limit = 5) {
	if (!botReady(env) || rendering.has(db)) return 0;
	rendering.add(db);
	let done = 0;
	try {
		const time = Date.now(),
			{ emojis } = botState(db);
		const rows = db
			.prepare(
				'SELECT b.*,e.state FROM raid_bot_events b JOIN raid_events e ON e.id=b.event_id WHERE b.removed=0 AND b.message_id IS NOT NULL AND ((b.dirty=1 AND b.next_at<=?) OR (b.closed=0 AND (b.closes_at<=? OR b.next_at<=?))) ORDER BY b.next_at LIMIT ?',
			)
			.all(time, time, time - LEVELS_EVERY_MS, limit);
		for (const row of rows) {
			const doc = JSON.parse(row.data),
				closed = row.state !== 'Abierta' || !signupsOpen(doc);
			try {
				await botRest(
					env,
					transport,
					'PATCH',
					`/channels/${row.channel_id}/messages/${row.message_id}`,
					renderMessage(doc, row.event_id, emojis, env.APP_ORIGIN, closed, signupLevels(db, doc)),
				);
				const wake = doc.forum ? await updatePost(env, transport, row, doc, closed) : null;
				// A sign-up that arrived meanwhile keeps the message pending. A forum post still
				// to be archived wakes again when the run ends. next_at of a message shown as it
				// is says when it was drawn: the levels are drawn again 8 hours later.
				db.prepare(
					"UPDATE raid_bot_events SET dirty=CASE WHEN data=? THEN 0 ELSE 1 END,next_at=CASE WHEN data=? THEN ? ELSE next_at END,closed=?,closes_at=COALESCE(?,closes_at),error='' WHERE event_id=?",
				).run(row.data, row.data, time, Number(closed && !wake), wake, row.event_id);
				if (doc.forum)
					db.prepare(
						"UPDATE raid_bot_events SET data=json_set(data,'$.forum',json(?)) WHERE event_id=?",
					).run(JSON.stringify(doc.forum), row.event_id);
				done++;
			} catch (e) {
				// The message was deleted in Discord (or, for a forum post, its whole thread; or the
				// event is gone from the website): the next sync cancels the event.
				if (e.status === 404 && (e.code !== 10003 || doc.threadId || row.state === 'Eliminada')) {
					db.prepare(
						"UPDATE raid_bot_events SET removed=1,dirty=0,error='Mensaje borrado en Discord.' WHERE event_id=?",
					).run(row.event_id);
					continue;
				}
				// The retry waits whatever made the row due, or the alarm would fire again at once.
				const retry = Date.now() + (e.status === 429 ? e.retryAfter : 60) * 1000;
				db.prepare(
					'UPDATE raid_bot_events SET next_at=?,closes_at=CASE WHEN closed=0 AND closes_at<? THEN ? ELSE closes_at END,error=? WHERE event_id=?',
				).run(retry, retry, retry, botError(e), row.event_id);
				if (e.status === 429) break;
			}
		}
	} finally {
		rendering.delete(db);
	}
	return done;
}

// One press on the website: reads the application, uploads the class and specialization
// icons as its emojis, points Discord's button presses at the website and checks the channel.
export async function connectBot(db, env, { transport = fetch, readAsset }) {
	const app = await botRest(env, transport, 'GET', '/applications/@me');
	if (!snowflake(app.id) || !/^[0-9a-f]{64}$/i.test(app.verify_key || ''))
		throw new ProviderError(502);
	db.prepare('UPDATE raid_bot_config SET app=?,updated_at=? WHERE id=1').run(
		JSON.stringify({ id: app.id, name: String(app.name || ''), verifyKey: app.verify_key }),
		new Date().toISOString(),
	);
	const report = { app: String(app.name || ''), created: 0, failed: [], endpoint: '', channel: '' };
	const listed = await botRest(env, transport, 'GET', `/applications/${app.id}/emojis`),
		have = Object.fromEntries((listed.items || []).map((e) => [e.name, e.id]));
	for (const icon of botIcons) {
		if (have[icon.name]) continue;
		try {
			const bytes = await readAsset(icon.file);
			const created = await botRest(env, transport, 'POST', `/applications/${app.id}/emojis`, {
				name: icon.name,
				image: `data:image/webp;base64,${Buffer.from(bytes).toString('base64')}`,
			});
			have[icon.name] = created.id;
			report.created++;
		} catch (e) {
			report.failed.push(icon.name);
			if (e.status === 429 || e.status === 401) break;
		}
	}
	db.prepare('UPDATE raid_bot_config SET emojis=? WHERE id=1').run(JSON.stringify(have));
	const endpoint = `${env.APP_ORIGIN}/api/discord/interactions`;
	if (!endpoint.startsWith('https://'))
		report.endpoint = 'Solo se puede activar en la web publicada (https).';
	else if (app.interactions_endpoint_url === endpoint) report.endpoint = 'ok';
	else
		try {
			// Discord calls the address before accepting it; the verify key is already saved.
			await botRest(env, transport, 'PATCH', '/applications/@me', {
				interactions_endpoint_url: endpoint,
			});
			report.endpoint = 'ok';
		} catch (e) {
			report.endpoint = `Discord no aceptó la dirección de los botones (${botError(e)})`;
		}
	const channel = botChannel(botState(db).config, env);
	if (!snowflake(channel)) report.channel = 'Falta indicar el canal de las convocatorias.';
	else
		try {
			await botRest(env, transport, 'GET', `/channels/${channel}`);
			// The calls channel is read-only for players: the bot gives itself, in that channel
			// only, what it needs to publish (it can, holding «Gestionar roles»).
			const me = await botRest(env, transport, 'GET', '/users/@me');
			await botRest(env, transport, 'PUT', `/channels/${channel}/permissions/${me.id}`, {
				type: 1,
				allow: String(CHANNEL_PERMISSIONS),
				deny: '0',
			});
			report.channel = 'ok';
		} catch (e) {
			report.channel =
				e.status === 403
					? 'El bot no puede escribir en el canal. En Discord: ajustes del canal → Permisos → añade «Convocatorias» y permite Ver canal, Enviar mensajes, Insertar enlaces, Leer el historial y Usar emojis externos.'
					: botError(e);
		}
	// Events that could not be published for lack of permission go out again by themselves.
	if (report.channel === 'ok')
		report.retried = db
			.prepare(
				"UPDATE raid_jobs SET status='pending',next_at=0,error='' WHERE status='blocked' AND kind='create' AND event_id IN (SELECT id FROM raid_events WHERE provider='bot' AND external_id IS NULL AND starts_at>?)",
			)
			.run(new Date().toISOString()).changes;
	// The group runs channel gets the same permissions for the bot.
	const group = botState(db).config.groupChannelId;
	if (snowflake(group))
		try {
			const me = await botRest(env, transport, 'GET', '/users/@me');
			const info = await botRest(env, transport, 'GET', `/channels/${group}`),
				forum = info?.type === FORUM,
				grant = (extra) =>
					botRest(env, transport, 'PUT', `/channels/${group}/permissions/${me.id}`, {
						type: 1,
						allow: String(BigInt(CHANNEL_PERMISSIONS) + BigInt(extra)),
						deny: '0',
					});
			// In a forum the bot also writes in the posts and, if it may, locks finished ones.
			if (!forum) await grant(0);
			else
				await grant(SEND_IN_THREADS + MANAGE_THREADS).catch((e) => {
					if (e.status !== 403) throw e;
					return grant(SEND_IN_THREADS);
				});
			report.groupChannel = 'ok';
			if (forum) {
				const tags = forumTagIds(info);
				report.groupForum = Object.keys(FORUM_TAGS)
					.filter((k) => !tags[k])
					.map((k) => FORUM_TAGS[k]);
			}
		} catch (e) {
			report.groupChannel = botError(e);
		}
	// Busco grupo 10: the bot may publish there too (and write in its posts if it is a forum).
	const raid10 = botState(db).config.raid10ChannelId;
	if (snowflake(raid10))
		try {
			const me = await botRest(env, transport, 'GET', '/users/@me');
			const info = await botRest(env, transport, 'GET', `/channels/${raid10}`);
			await botRest(env, transport, 'PUT', `/channels/${raid10}/permissions/${me.id}`, {
				type: 1,
				allow: String(
					BigInt(CHANNEL_PERMISSIONS) + BigInt(info?.type === FORUM ? SEND_IN_THREADS : 0),
				),
				deny: '0',
			});
			report.raid10Channel = 'ok';
		} catch (e) {
			report.raid10Channel = botError(e);
		}
	// Where new group runs are announced: the bot may write there, and the roles it calls
	// must be mentionable (otherwise Discord shows the name without notifying anyone).
	const { groupNoticeChannelId: notice, groupNoticeRoles: called = [] } = botState(db).config;
	if (snowflake(notice))
		try {
			const me = await botRest(env, transport, 'GET', '/users/@me'),
				info = await botRest(env, transport, 'GET', `/channels/${notice}`),
				// What the server gave the bot by hand there (such as «Mencionar todos los roles»)
				// is kept: the grant only adds what it lacks.
				had = BigInt((info?.permission_overwrites || []).find((o) => o.id === me.id)?.allow || 0),
				need = BigInt(CHANNEL_PERMISSIONS);
			if ((had & need) !== need)
				await botRest(env, transport, 'PUT', `/channels/${notice}/permissions/${me.id}`, {
					type: 1,
					allow: String(had | need),
					deny: '0',
				});
			const roles = await botRest(env, transport, 'GET', `/guilds/${env.DISCORD_GUILD_ID}/roles`);
			// With «Mencionar @everyone, @here y todos los roles» in that channel, the bot
			// reaches any role; without it, only the mentionable ones.
			report.groupNotice =
				had & MENTION_EVERYONE
					? []
					: called
							.map((r) => (Array.isArray(roles) ? roles : []).find((x) => x.id === r) || { id: r })
							.filter((r) => !r.mentionable)
							.map((r) => r.name || r.id);
		} catch (e) {
			report.groupNotice = botError(e);
		}
	// «/grupo»: raiders create group runs answering the bot step by step.
	try {
		await botRest(env, transport, 'PUT', `/applications/${app.id}/commands`, [GROUP_COMMAND]);
		report.command = 'ok';
	} catch (e) {
		report.command = botError(e);
	}
	return report;
}
