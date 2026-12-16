import { randomUUID } from 'node:crypto';
import { HttpError, can, classKeys, combatRoles } from './domain.mjs';
import { audit } from './database-core.mjs';
import { raiderListUsers } from './raider-list.mjs';
import { specs } from '../public/specs.js';

// Panel → Simulador de rosters: the GM drafts two 20-player rosters and one of 40 (its own
// tab, «Raid de 40») from the guild's mains. A draft that messages no one by itself;
// «Crear convocatoria» turns a roster into the bot's call-up (see planner-callup.mjs). Each
// roster keeps its slots in order (null = empty slot).
export const PLANNER_SIZES = [20, 20, 40];
export const PLANNER_ROSTERS = PLANNER_SIZES.length;
export const PLANNER_SLOTS = 20;
const defaultName = (i) => (PLANNER_SIZES[i] === 40 ? 'Raid de 40' : `Roster ${i + 1}`);
// Each roster also keeps a bench (banquillo) of substitutes.
export const PLANNER_BENCH = 10;
const NAME_LENGTH = 40;

const emptyPlan = () => ({
	rosters: PLANNER_SIZES.map((size, i) => ({
		name: defaultName(i),
		slots: Array(size).fill(null),
		bench: Array(PLANNER_BENCH).fill(null),
	})),
	updatedAt: null,
});

// Mains of everyone with a web account, archived characters left out. Visitors only if they
// are on the «Lista de Raiders» (an officer added them from the armory before they signed in).
function players(db) {
	const list = raiderListUsers(db) || new Set();
	return db
		.prepare(
			`SELECT c.id,c.name,c.surname,c.class,c.spec,c.role,c.level,c.user_id,u.display_name,u.rank
			FROM characters c JOIN users u ON u.id=c.user_id
			WHERE c.archived_at IS NULL AND c.is_main=1
			ORDER BY c.name`,
		)
		.all()
		.filter((p) => p.rank !== 'visitor' || list.has(p.user_id));
}

// Besides the GM, the members the GM lets in (stored with the plan). They open and edit
// the simulator; giving or taking that access stays with the GM.
function savedData(db) {
	const row = db.prepare('SELECT data FROM roster_plans WHERE id=1').get();
	return row ? JSON.parse(row.data) : null;
}
export function plannerAccess(db) {
	const ids = savedData(db)?.access;
	return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
}
export function canPlan(db, user) {
	if (!user) return false;
	if (can(user, 'planner.use')) return true;
	return user.rank !== 'visitor' && plannerAccess(db).includes(user.id);
}
function writeData(db, data, user) {
	const now = new Date().toISOString();
	db.prepare(
		`INSERT INTO roster_plans(id,data,updated_at,updated_by) VALUES(1,?,?,?)
		ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
	).run(JSON.stringify(data), now, user.id);
	return now;
}
// Members who could be let in: anyone with a web account above visitor, officers and GM aside
// (they open it by rank).
function candidates(db) {
	return db
		.prepare(
			"SELECT id,display_name AS name,rank FROM users WHERE rank<>'visitor' ORDER BY display_name",
		)
		.all()
		.filter((u) => !can(u, 'planner.use'));
}

// The saved plan; characters archived or no longer main since then show as empty slots.
function readPlan(db, valid) {
	const row = db.prepare('SELECT data,updated_at FROM roster_plans WHERE id=1').get();
	if (!row) return emptyPlan();
	const saved = JSON.parse(row.data);
	const plan = emptyPlan();
	plan.updatedAt = row.updated_at;
	plan.rosters.forEach((r, i) => {
		const s = saved.rosters?.[i];
		if (!s) return;
		r.name = typeof s.name === 'string' && s.name.trim() ? s.name : r.name;
		r.slots = r.slots.map((_, j) => (valid.has(s.slots?.[j]) ? s.slots[j] : null));
		r.bench = r.bench.map((_, j) => (valid.has(s.bench?.[j]) ? s.bench[j] : null));
	});
	return plan;
}

// One saved roster with its characters, for «Crear convocatoria».
export function plannedRoster(db, index) {
	const list = players(db),
		byId = new Map(list.map((p) => [p.id, p])),
		r = readPlan(db, new Set(byId.keys())).rosters[index];
	return {
		name: r.name,
		slots: r.slots.map((id) => byId.get(id) || null),
		bench: r.bench.map((id) => byId.get(id) || null),
	};
}

// «Guardados»: named copies of a roster (starters and bench) to load again later. Kept
// with the plan; an archived one is hidden, not erased.
export const SAVED_MAX = 30;
function savedRosters(db) {
	const list = savedData(db)?.saved;
	return Array.isArray(list) ? list : [];
}
// The active ones, with characters no longer mains left out.
function savedView(db, valid) {
	const keep = (ids) => (Array.isArray(ids) ? ids.map((id) => (valid.has(id) ? id : null)) : []);
	return savedRosters(db)
		.filter((r) => !r.archived)
		.map((r) => ({
			id: r.id,
			name: r.name,
			// Rosters kept before the raid of 40 existed are all of 20.
			size: r.size || PLANNER_SLOTS,
			slots: keep(r.slots),
			bench: keep(r.bench),
			savedAt: r.savedAt,
			savedBy: r.savedBy,
		}));
}

// `current` fills in the rosters a page opened before the raid of 40 existed doesn't send.
export function validatePlan(input, list, current = emptyPlan()) {
	const byId = new Map(list.map((p) => [p.id, p]));
	if (
		!input ||
		!Array.isArray(input.rosters) ||
		input.rosters.length < 2 ||
		input.rosters.length > PLANNER_ROSTERS
	)
		throw new HttpError(400, `El simulador tiene ${PLANNER_ROSTERS} rosters.`);
	const rosters = PLANNER_SIZES.map((_, i) => input.rosters[i] ?? current.rosters[i]);
	return {
		rosters: rosters.map((r, i) => {
			const name = typeof r?.name === 'string' ? r.name.trim().slice(0, NAME_LENGTH) : '';
			if (!Array.isArray(r?.slots) || r.slots.length !== PLANNER_SIZES[i])
				throw new HttpError(400, `Ese roster tiene ${PLANNER_SIZES[i]} huecos.`);
			// Plans saved before the bench existed have none: an empty bench.
			const bench = r.bench ?? Array(PLANNER_BENCH).fill(null);
			if (!Array.isArray(bench) || bench.length !== PLANNER_BENCH)
				throw new HttpError(400, `Cada banquillo tiene ${PLANNER_BENCH} huecos.`);
			// A person is once per roster, counting its bench.
			const seen = new Set();
			const check = (id) => {
				if (id === null) return null;
				const p = byId.get(id);
				if (!p) throw new HttpError(400, 'Ese personaje ya no está en el roster de la web.');
				if (seen.has(p.user_id))
					throw new HttpError(400, `${p.name} está dos veces en el mismo roster.`);
				seen.add(p.user_id);
				return id;
			};
			const slots = r.slots.map(check);
			return { name: name || defaultName(i), slots, bench: bench.map(check) };
		}),
	};
}

// The GM corrects the role and spec of any member's character (e.g. a paladin who signed
// up as healer but tanks for the guild). The owner can still edit it from their profile.
export function changeRole(db, actor, id, input) {
	const c = db.prepare('SELECT * FROM characters WHERE id=? AND archived_at IS NULL').get(id);
	if (!c) throw new HttpError(404, 'Personaje no encontrado.');
	if (!combatRoles.includes(input?.role)) throw new HttpError(400, 'Rol no válido.');
	const spec = typeof input.spec === 'string' ? input.spec : '';
	if (spec && !Object.hasOwn(specs[classKeys[c.class]] || {}, spec))
		throw new HttpError(400, `Esa rama no es de ${c.class}.`);
	if (c.role === input.role && (c.spec || '') === spec) return c;
	db.prepare('UPDATE characters SET role=?,spec=?,updated_at=? WHERE id=?').run(
		input.role,
		spec,
		new Date().toISOString(),
		id,
	);
	audit(db, actor.id, 'character.role', id, {
		name: c.name,
		before: { role: c.role, spec: c.spec },
		after: { role: input.role, spec },
	});
	return { ...c, role: input.role, spec };
}

export async function rosterPlannerApi({ db, path, method, user, body, send, requirePermission }) {
	const role = /^\/api\/roster\/([^/]+)\/role$/.exec(path);
	if (role && method === 'PATCH') {
		requirePermission('character.role');
		const c = changeRole(db, user, decodeURIComponent(role[1]), await body());
		send(200, { id: c.id, role: c.role, spec: c.spec });
		return true;
	}
	if (path === '/api/roster-planner/access' && method === 'PUT') {
		requirePermission('planner.manage');
		const ids = (await body())?.access;
		if (!Array.isArray(ids) || ids.length > 30) throw new HttpError(400, 'Lista no válida.');
		const allowed = new Map(candidates(db).map((u) => [u.id, u]));
		const access = [...new Set(ids)].filter((id) => allowed.has(id));
		const before = plannerAccess(db);
		writeData(db, { ...(savedData(db) || emptyPlan()), access }, user);
		audit(db, user.id, 'planner.access', 'roster_plans', {
			before: before.map((id) => allowed.get(id)?.name || id),
			after: access.map((id) => allowed.get(id).name),
		});
		send(200, { access });
		return true;
	}
	const saved = /^\/api\/roster-planner\/saved(?:\/([\w-]+))?$/.exec(path);
	if (saved) {
		requirePermission('community.read');
		if (!canPlan(db, user)) throw new HttpError(403, 'Tu rango no permite esta acción.');
		const list = players(db),
			valid = new Set(list.map((p) => p.id)),
			data = savedData(db) || emptyPlan(),
			all = savedRosters(db);
		if (!saved[1] && method === 'POST') {
			const v = (await body()) || {},
				index = Number(v.roster);
			if (!Number.isInteger(index) || index < 0 || index >= PLANNER_ROSTERS)
				throw new HttpError(400, 'Roster no válido.');
			const r = readPlan(db, valid).rosters[index];
			if (![...r.slots, ...r.bench].some(Boolean))
				throw new HttpError(400, 'Ese roster está vacío.');
			if (all.filter((x) => !x.archived).length >= SAVED_MAX)
				throw new HttpError(400, `Ya hay ${SAVED_MAX} rosters guardados: archiva alguno antes.`);
			const name =
				(typeof v.name === 'string' ? v.name.trim().slice(0, NAME_LENGTH) : '') || r.name;
			const entry = {
				id: randomUUID(),
				name,
				size: r.slots.length,
				slots: r.slots,
				bench: r.bench,
				savedAt: new Date().toISOString(),
				savedBy: user.display_name || '',
			};
			writeData(db, { ...data, saved: [...all, entry] }, user);
			audit(db, user.id, 'planner.saved', entry.id, {
				name,
				players: r.slots.filter(Boolean).length,
				bench: r.bench.filter(Boolean).length,
			});
			send(201, { saved: savedView(db, valid) });
			return true;
		}
		if (saved[1] && method === 'DELETE') {
			const entry = all.find((x) => x.id === saved[1] && !x.archived);
			if (!entry) throw new HttpError(404, 'Roster guardado no encontrado.');
			writeData(
				db,
				{ ...data, saved: all.map((x) => (x === entry ? { ...x, archived: true } : x)) },
				user,
			);
			audit(db, user.id, 'planner.saved.archived', entry.id, { name: entry.name });
			send(200, { saved: savedView(db, valid) });
			return true;
		}
		throw new HttpError(405, 'Método no permitido.');
	}
	if (path !== '/api/roster-planner') return false;
	const requirePlanner = () => {
		requirePermission('community.read');
		if (!canPlan(db, user)) throw new HttpError(403, 'Tu rango no permite esta acción.');
	};
	if (method === 'GET') {
		requirePlanner();
		const list = players(db),
			gm = can(user, 'planner.manage');
		send(200, {
			players: list,
			plan: readPlan(db, new Set(list.map((p) => p.id))),
			saved: savedView(db, new Set(list.map((p) => p.id))),
			canEditRoles: can(user, 'character.role'),
			// Raid leaders, officers and the GM turn a roster into the bot's call-up.
			canCallup: can(user, 'attendance.manage'),
			// Only the GM sees and changes who else may open the simulator.
			...(gm ? { access: plannerAccess(db), candidates: candidates(db) } : {}),
		});
		return true;
	}
	if (method === 'PUT') {
		requirePlanner();
		const list = players(db);
		const plan = validatePlan(await body(), list, readPlan(db, new Set(list.map((p) => p.id))));
		const now = writeData(
			db,
			{ ...plan, access: plannerAccess(db), saved: savedRosters(db) },
			user,
		);
		send(200, { plan: { ...plan, updatedAt: now } });
		return true;
	}
	return false;
}
