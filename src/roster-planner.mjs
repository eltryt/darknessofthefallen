import { HttpError } from './domain.mjs';

// Panel → Simulador de rosters: the GM drafts two 20-player rosters from the guild's mains.
// A scratch plan only: it never messages anyone, never creates call-ups and only the GM
// (planner.manage) sees it. Each roster keeps its 20 slots in order (null = empty slot).
export const PLANNER_ROSTERS = 2;
export const PLANNER_SLOTS = 20;
const NAME_LENGTH = 40;

const emptyPlan = () => ({
	rosters: Array.from({ length: PLANNER_ROSTERS }, (_, i) => ({
		name: `Roster ${i + 1}`,
		slots: Array(PLANNER_SLOTS).fill(null),
	})),
	updatedAt: null,
});

// Mains of everyone with a web account, archived characters left out.
function players(db) {
	return db
		.prepare(
			`SELECT c.id,c.name,c.surname,c.class,c.spec,c.role,c.level,c.user_id,u.display_name,u.rank
			FROM characters c JOIN users u ON u.id=c.user_id
			WHERE c.archived_at IS NULL AND c.is_main=1 AND u.rank<>'visitor'
			ORDER BY c.name`,
		)
		.all();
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
	});
	return plan;
}

export function validatePlan(input, list) {
	const byId = new Map(list.map((p) => [p.id, p]));
	if (!input || !Array.isArray(input.rosters) || input.rosters.length !== PLANNER_ROSTERS)
		throw new HttpError(400, `El simulador tiene ${PLANNER_ROSTERS} rosters.`);
	return {
		rosters: input.rosters.map((r, i) => {
			const name = typeof r?.name === 'string' ? r.name.trim().slice(0, NAME_LENGTH) : '';
			if (!Array.isArray(r?.slots) || r.slots.length !== PLANNER_SLOTS)
				throw new HttpError(400, `Cada roster tiene ${PLANNER_SLOTS} huecos.`);
			const seen = new Set();
			const slots = r.slots.map((id) => {
				if (id === null) return null;
				const p = byId.get(id);
				if (!p) throw new HttpError(400, 'Ese personaje ya no está en el roster de la web.');
				if (seen.has(p.user_id))
					throw new HttpError(400, `${p.name} está dos veces en el mismo roster.`);
				seen.add(p.user_id);
				return id;
			});
			return { name: name || `Roster ${i + 1}`, slots };
		}),
	};
}

export async function rosterPlannerApi({ db, path, method, user, body, send, requirePermission }) {
	if (path !== '/api/roster-planner') return false;
	if (method === 'GET') {
		requirePermission('planner.manage');
		const list = players(db);
		send(200, { players: list, plan: readPlan(db, new Set(list.map((p) => p.id))) });
		return true;
	}
	if (method === 'PUT') {
		requirePermission('planner.manage');
		const list = players(db);
		const plan = validatePlan(await body(), list);
		const now = new Date().toISOString();
		db.prepare(
			`INSERT INTO roster_plans(id,data,updated_at,updated_by) VALUES(1,?,?,?)
			ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
		).run(JSON.stringify(plan), now, user.id);
		send(200, { plan: { ...plan, updatedAt: now } });
		return true;
	}
	return false;
}
