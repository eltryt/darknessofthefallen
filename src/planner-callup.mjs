import { randomUUID } from 'node:crypto';
import { HttpError, can, classKeys, text } from './domain.mjs';
import { audit, transaction } from './database-core.mjs';
import { specs } from '../public/specs.js';
import { canPlan, plannedRoster, PLANNER_ROSTERS, PLANNER_SLOTS } from './roster-planner.mjs';
import { queueEvent, signupFingerprint } from './raid-events.mjs';
import { madridInstant } from './raid-time.mjs';
import {
	applySignup,
	botActive,
	botChannel,
	botEvent,
	botState,
	composition,
	saveDoc,
} from './raid-bot.mjs';
import { ingestRaidEvent } from './raid-sync.mjs';

// Simulador de rosters → «Crear convocatoria»: the bot publishes a normal call-up in the
// raids channel with the roster already signed up (titulares with their main's class and
// spec, the bench as «Suplente»). Everyone keeps the usual buttons to change or mark an
// absence, and 30 minutes before the start the bot reminds each of them in private.
export const REMIND_BEFORE_MS = 30 * 60000;
// A call-up whose message never reached Discord stops waiting after this long.
const GIVE_UP_MS = 30 * 60000;

// The template's spec for a character: the one it has, else the first of its role.
export function specFor(character, cls) {
	const names = (cls?.specs || []).map((s) => s.name);
	if (!names.length) return '';
	const own = specs[classKeys[character.class]] || {};
	const given = own[character.spec]?.name || character.spec || '';
	const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
	const exact = names.find((n) => fold(n) === fold(given));
	if (exact) return exact;
	const byRole = (cls.specs || []).find((s) => s.roleName === character.role);
	return byRole?.name || names[0];
}

export async function plannerCallupApi({ db, user, path, method, body, send, env }) {
	if (path !== '/api/roster-planner/callup') return false;
	if (method !== 'POST') throw new HttpError(405, 'Método no permitido.');
	if (!user || !canPlan(db, user) || !can(user, 'attendance.manage'))
		throw new HttpError(
			403,
			'Crear convocatorias es de raid leaders, oficiales y el Líder con acceso al simulador.',
		);
	if (!botActive(db, env))
		throw new HttpError(409, 'El bot de convocatorias no está conectado a Discord.');
	const { config } = botState(db),
		channel = botChannel(config, env);
	if (!/^\d{17,20}$/.test(channel))
		throw new HttpError(409, 'Falta indicar el canal de Discord de las convocatorias.');
	const v = (await body()) || {};
	const prior = db.prepare('SELECT * FROM raid_jobs WHERE id=?').get(String(v.requestId || ''));
	if (prior) {
		if (prior.actor_id !== user.id || prior.kind !== 'create')
			throw new HttpError(409, 'Referencia ya utilizada.');
		send(202, { id: prior.event_id });
		return true;
	}
	if (!v.requestId) throw new HttpError(400, 'Falta la referencia única de la operación.');
	const index = Number(v.roster);
	if (!Number.isInteger(index) || index < 0 || index >= PLANNER_ROSTERS)
		throw new HttpError(400, 'Roster no válido.');
	const roster = plannedRoster(db, index);
	const title = text(v.title || roster.name, 'nombre', 120),
		start = madridInstant(v.start),
		end = madridInstant(v.end);
	if (Date.parse(end) <= Date.parse(start))
		throw new HttpError(400, 'El fin debe ser posterior al inicio.');
	if (Date.parse(start) < Date.now() + 5 * 60000)
		throw new HttpError(400, 'La hora de inicio ya ha pasado o es inminente.');
	const classes = new Map(config.classes.map((c) => [c.name, c]));
	const entry = (c, bench) => ({
		userId: c.user_id,
		characterId: c.id,
		name: c.name,
		className: c.class,
		specName: specFor(c, classes.get(c.class)),
		bench,
	});
	const entries = [
		...roster.slots.filter(Boolean).map((c) => entry(c, false)),
		...roster.bench.filter(Boolean).map((c) => entry(c, true)),
	];
	if (!entries.some((e) => !e.bench))
		throw new HttpError(400, 'Pon al menos un titular en el roster antes de convocar.');
	// Room for every tank and healer the roster has, so none of them is left queued.
	const roleOf = (e) =>
		classes.get(e.className)?.specs?.find((s) => s.name === e.specName)?.roleName || '';
	const count = (role) => entries.filter((e) => !e.bench && roleOf(e) === role).length;
	const id = queueEvent(db, env, user, {
		own: true,
		channel,
		organizer: user.id,
		title,
		start,
		end,
		category: 'Oficial',
		roster: roster.name,
		public: false,
		size: PLANNER_SLOTS,
		description: config.description,
		minLevel: null,
		composition: composition({
			tanks: Math.min(10, count('Tanque')) || null,
			healers: Math.min(15, count('Sanador')) || null,
		}),
		requestId: v.requestId,
	});
	transaction(db, () => {
		db.prepare(
			'INSERT INTO planner_callups(event_id,roster,entries,created_by,created_at) VALUES(?,?,?,?,?)',
		).run(id, index, JSON.stringify(entries), user.id, new Date().toISOString());
		audit(db, user.id, 'planner.callup.created', id, {
			title,
			roster: roster.name,
			start,
			players: entries.filter((e) => !e.bench).length,
			bench: entries.filter((e) => e.bench).length,
		});
	});
	send(202, { id, players: entries.length });
	return true;
}

// When the alarm should look again: now while a plan waits for its message.
export function nextPlannerCallupAt(db) {
	const row = db.prepare("SELECT 1 FROM planner_callups WHERE status='pending' LIMIT 1").get();
	return row ? Date.now() : null;
}

// Once the bot's message exists, signs the roster up in it and queues the reminders.
export function applyPlannerCallups(db, env) {
	const rows = db
		.prepare(
			"SELECT p.*,e.state,e.starts_at FROM planner_callups p JOIN raid_events e ON e.id=p.event_id WHERE p.status='pending'",
		)
		.all();
	let applied = 0;
	const finish = (eventId, status, result) =>
		db
			.prepare('UPDATE planner_callups SET status=?,result=?,applied_at=? WHERE event_id=?')
			.run(status, JSON.stringify(result), new Date().toISOString(), eventId);
	for (const p of rows) {
		if (['Eliminada', 'Cancelada'].includes(p.state)) {
			finish(p.event_id, 'failed', { error: 'La convocatoria se borró antes de publicarse.' });
			continue;
		}
		const bot = botEvent(db, p.event_id);
		if (!bot) {
			if (Date.now() - Date.parse(p.created_at) > GIVE_UP_MS)
				finish(p.event_id, 'failed', {
					error: 'La convocatoria no llegó a publicarse en Discord.',
				});
			continue;
		}
		const doc = bot.doc,
			entries = JSON.parse(p.entries),
			failed = [];
		for (const e of entries)
			try {
				applySignup(doc, {
					userId: e.userId,
					name: e.name,
					className: e.bench ? 'Suplente' : e.className,
					specName: e.bench ? '' : e.specName,
				});
			} catch (err) {
				failed.push(`${e.name}: ${err.message}`);
			}
		saveDoc(db, p.event_id, doc, true);
		const row = ingestRaidEvent(
			db,
			doc,
			{ ...env, RAID_HELPER_CHANNEL_ID: doc.channelId },
			p.event_id,
		);
		const signed = new Map((doc.signUps || []).map((s) => [s.userId, s]));
		const remindAt = Math.max(Date.now(), Date.parse(row.starts_at) - REMIND_BEFORE_MS),
			now = new Date().toISOString();
		transaction(db, () => {
			for (const e of entries) {
				const s = signed.get(e.userId);
				if (!s) continue;
				db.prepare('INSERT OR REPLACE INTO raid_character_links VALUES(?,?,?,?,?)').run(
					p.event_id,
					String(s.id),
					e.userId,
					e.characterId,
					signupFingerprint(s),
				);
				db.prepare(
					`INSERT INTO raid_reminders(id,event_id,user_id,name,kind,next_at,created_by,created_at,updated_at)
					VALUES(?,?,?,?,'planner',?,?,?,?)
					ON CONFLICT(event_id,user_id) DO UPDATE SET kind='planner',name=excluded.name,dm_status='pending',dm_error='',attempts=0,next_at=excluded.next_at,updated_at=excluded.updated_at`,
				).run(randomUUID(), p.event_id, e.userId, e.name, remindAt, p.created_by, now, now);
			}
			finish(p.event_id, 'applied', {
				signed: entries.filter((e) => signed.has(e.userId)).length,
				failed,
			});
		});
		applied++;
	}
	return applied;
}
