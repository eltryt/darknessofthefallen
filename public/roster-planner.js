import { classKey, characterLink } from './roster-ui.js';
import { ClassIcon } from './components.js';
import { specs } from './specs.js';
import { buffCoverage } from './raid-buffs.js';
import { roleKind, roleLabels } from './lineup-board.js';

// Panel → Simulador de rosters (GM only). The guild's mains on the left and two rosters of
// 20 on the right, filled by dragging cards or with the +1 / +2 buttons on a phone.
// It only saves the draft: no messages, no call-ups. The same person may be in both
// rosters; their card then says so.
const SLOTS = 20;
const roleOrder = { tank: 0, healer: 1, melee: 2, ranged: 3 };
const classOrder = [
	'Guerrero',
	'Paladín',
	'Cazador',
	'Pícaro',
	'Sacerdote',
	'Chamán',
	'Mago',
	'Brujo',
	'Druida',
];

export async function mountRosterPlanner(target, { api, esc, toast }) {
	const data = await api('/api/roster-planner');
	const players = new Map(data.players.map((p) => [p.id, p]));
	// Each roster is kept as a list of character ids (no gaps), sorted by role then class.
	const rosters = data.plan.rosters.map((r) => ({
		name: r.name,
		ids: r.slots.filter((id) => id && players.has(id)),
	}));
	const filter = { text: '', role: 'all', cls: '', hideFull: false };
	let saving = null,
		pending = false,
		savedAt = data.plan.updatedAt,
		drag = null;

	const kind = (p) => roleKind({ characterClass: p.class, role: p.role });
	const specName = (p) => specs[classKey(p.class)]?.[p.spec]?.name || '';
	const sortIds = (ids) =>
		ids.sort((a, b) => {
			const x = players.get(a),
				y = players.get(b);
			return (
				roleOrder[kind(x)] - roleOrder[kind(y)] ||
				classOrder.indexOf(x.class) - classOrder.indexOf(y.class) ||
				x.name.localeCompare(y.name, 'es')
			);
		});
	rosters.forEach((r) => sortIds(r.ids));
	const inRoster = (i, userId) => rosters[i].ids.some((id) => players.get(id).user_id === userId);
	const placedIn = (p) => rosters.map((_, i) => inRoster(i, p.user_id));

	// Saves a moment after the last change; a change during a save is sent right after it.
	let timer = null;
	function schedule() {
		clearTimeout(timer);
		status('Sin guardar…');
		timer = setTimeout(save, 700);
	}
	async function save() {
		if (saving) {
			pending = true;
			return;
		}
		saving = true;
		status('Guardando…');
		try {
			const body = {
				rosters: rosters.map((r) => ({
					name: r.name,
					slots: Array.from({ length: SLOTS }, (_, j) => r.ids[j] ?? null),
				})),
			};
			const res = await api('/api/roster-planner', 'PUT', body);
			savedAt = res.plan.updatedAt;
			status();
		} catch (e) {
			status('No se pudo guardar');
			toast(e.message);
		} finally {
			saving = false;
			if (pending) {
				pending = false;
				void save();
			}
		}
	}
	function status(text) {
		const el = target.querySelector('[data-planner-status]');
		if (!el) return;
		el.textContent =
			text ||
			(savedAt
				? `Guardado ${new Date(savedAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}`
				: 'Sin cambios todavía');
	}

	function add(i, id) {
		const p = players.get(id);
		if (!p) return;
		const r = rosters[i];
		if (r.ids.includes(id)) return;
		if (inRoster(i, p.user_id)) return toast(`${p.name} ya está en ${r.name} con otro personaje.`);
		if (r.ids.length >= SLOTS) return toast(`${r.name} ya tiene ${SLOTS} jugadores.`);
		r.ids.push(id);
		sortIds(r.ids);
		changed();
	}
	function remove(i, id) {
		rosters[i].ids = rosters[i].ids.filter((x) => x !== id);
		changed();
	}
	function changed() {
		render();
		schedule();
	}

	function card(p, where) {
		const k = classKey(p.class),
			placed = placedIn(p),
			other = where === null ? -1 : where === 0 ? 1 : 0;
		const badges = [];
		if (where === null)
			placed.forEach(
				(on, i) => on && badges.push(`<span class="lineup-flag rp-in">R${i + 1}</span>`),
			);
		else if (placed[other])
			badges.push(
				`<span class="lineup-flag rp-twice" title="Esta persona también está en ${esc(rosters[other].name)}">También en ${esc(rosters[other].name)}</span>`,
			);
		if (p.level && p.level < 60)
			badges.push(`<span class="lineup-flag is-muted">Nivel ${p.level}</span>`);
		const actions =
			where === null
				? rosters
						.map(
							(r, i) =>
								`<button type="button" class="rp-btn" data-add="${i}" data-id="${esc(p.id)}" ${placed[i] ? 'disabled' : ''} title="Añadir a ${esc(r.name)}" aria-label="Añadir a ${esc(p.name)} a ${esc(r.name)}">+${i + 1}</button>`,
						)
						.join('')
				: `<button type="button" class="rp-btn" data-swap="${where}" data-id="${esc(p.id)}" title="Pasar a ${esc(rosters[other].name)}" aria-label="Pasar a ${esc(p.name)} a ${esc(rosters[other].name)}">⇄</button><button type="button" class="rp-btn" data-remove="${where}" data-id="${esc(p.id)}" title="Quitar de ${esc(rosters[where].name)}" aria-label="Quitar a ${esc(p.name)} de ${esc(rosters[where].name)}">✕</button>`;
		return `<article class="lineup-card rp-card class-${k}" data-card="${esc(p.id)}" data-from="${where === null ? 'pool' : 'r' + where}">
			<span class="lineup-handle" data-handle aria-hidden="true">⠿</span>
			${k !== 'unknown' ? ClassIcon({ className: p.class, size: 'small' }) : '<span class="lineup-noicon">?</span>'}
			<span class="lineup-who"><strong>${characterLink(p.id, esc(p.name))}</strong><small>${esc([specName(p) || p.class, p.display_name].filter(Boolean).join(' · '))}</small></span>
			<span class="rp-actions">${actions}</span>
			<span class="lineup-flags"><span class="lineup-role role-${kind(p)}">${roleLabels[kind(p)]}</span>${badges.join('')}</span>
		</article>`;
	}

	function summary(list) {
		const roles = { tank: 0, healer: 0, melee: 0, ranged: 0 };
		const classes = {};
		for (const p of list) {
			roles[kind(p)]++;
			classes[p.class] = (classes[p.class] || 0) + 1;
		}
		const coverage = buffCoverage(
			list,
			(p) => classKey(p.class),
			(p) => (p.spec === 'archery' ? 'marksmanship' : p.spec),
		);
		return `<div class="rp-summary">
			<p class="lineup-count">${Object.entries(roleLabels)
				.map(([key, label]) => `${label} <b>${roles[key]}</b>`)
				.join(' · ')}</p>
			<div class="rp-classes">${classOrder
				.filter((c) => classes[c])
				.map(
					(c) =>
						`<span class="class-${classKey(c)}" title="${esc(c)}">${ClassIcon({ className: c, size: 'small' })}<b>${classes[c]}</b></span>`,
				)
				.join('')}</div>
			<div class="rp-buffs">${coverage.raid
				.map(
					(b) =>
						`<span class="buff-chip ${b.covered ? 'is-on' : 'is-off'} class-${b.classKey}" title="${esc(b.name + (b.covered ? (b.detail ? ' · ' + b.detail : ' · cubierto') : ' · falta'))}">${esc(b.name)}</span>`,
				)
				.join('')}</div>
		</div>`;
	}

	function rosterZone(i) {
		const r = rosters[i],
			list = r.ids.map((id) => players.get(id));
		return `<section class="lineup-zone rp-roster ${list.length >= SLOTS ? 'is-full' : ''}" data-zone="r${i}">
			<header>
				<label class="rp-name"><span class="visually-hidden">Nombre del roster ${i + 1}</span><input data-name="${i}" value="${esc(r.name)}" maxlength="40" /></label>
				<span>${list.length} / ${SLOTS}</span>
			</header>
			${summary(list)}
			<div class="lineup-cards">${list.map((p) => card(p, i)).join('')}${'<span class="lineup-free">Hueco libre</span>'.repeat(Math.max(0, SLOTS - list.length))}</div>
			<footer class="rp-foot"><button type="button" class="secondary" data-clear="${i}" ${list.length ? '' : 'disabled'}>Vaciar ${esc(r.name)}</button></footer>
		</section>`;
	}

	function poolList() {
		const q = filter.text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
		const plain = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
		return [...players.values()]
			.filter(
				(p) =>
					(!q || plain(p.name).includes(q) || plain(p.display_name).includes(q)) &&
					(filter.role === 'all' || kind(p) === filter.role) &&
					(!filter.cls || p.class === filter.cls) &&
					!(filter.hideFull && placedIn(p).every(Boolean)),
			)
			.sort(
				(a, b) =>
					roleOrder[kind(a)] - roleOrder[kind(b)] ||
					classOrder.indexOf(a.class) - classOrder.indexOf(b.class) ||
					a.name.localeCompare(b.name, 'es'),
			);
	}

	function renderPool() {
		const list = poolList();
		const el = target.querySelector('[data-pool-cards]');
		el.innerHTML = list.length
			? list.map((p) => card(p, null)).join('')
			: '<p class="lineup-empty">Nadie con estos filtros</p>';
		target.querySelector('[data-pool-count]').textContent = `${list.length} / ${players.size}`;
		bindCards(el);
	}

	function render() {
		const board = target.querySelector('[data-rosters]');
		board.innerHTML = rosters.map((_, i) => rosterZone(i)).join('');
		bindCards(board);
		board.querySelectorAll('[data-name]').forEach((input) => {
			input.onchange = () => {
				const i = Number(input.dataset.name);
				rosters[i].name = input.value.trim().slice(0, 40) || `Roster ${i + 1}`;
				changed();
			};
		});
		board.querySelectorAll('[data-clear]').forEach((b) => {
			b.onclick = () => {
				const r = rosters[Number(b.dataset.clear)];
				if (!confirm(`¿Vaciar ${r.name}? Se quitan sus ${r.ids.length} jugadores.`)) return;
				r.ids = [];
				changed();
			};
		});
		renderPool();
	}

	function bindCards(root) {
		root
			.querySelectorAll('[data-add]')
			.forEach((b) => (b.onclick = () => add(Number(b.dataset.add), b.dataset.id)));
		root
			.querySelectorAll('[data-remove]')
			.forEach((b) => (b.onclick = () => remove(Number(b.dataset.remove), b.dataset.id)));
		root.querySelectorAll('[data-swap]').forEach((b) => {
			b.onclick = () =>
				moveTo(b.dataset.id, `r${b.dataset.swap}`, `r${b.dataset.swap === '0' ? 1 : 0}`);
		});
		root.querySelectorAll('[data-card]').forEach((el) => el.addEventListener('pointerdown', start));
	}

	// Moves a card between the list of players and the rosters.
	function moveTo(id, from, to) {
		if (from === to) return;
		const p = players.get(id);
		if (to === 'pool') return from !== 'pool' && remove(Number(from.slice(1)), id);
		const i = Number(to.slice(1));
		if (rosters[i].ids.includes(id)) return;
		if (inRoster(i, p.user_id))
			return toast(`${p.name} ya está en ${rosters[i].name} con otro personaje.`);
		if (rosters[i].ids.length >= SLOTS)
			return toast(`${rosters[i].name} ya tiene ${SLOTS} jugadores.`);
		if (from !== 'pool')
			rosters[Number(from.slice(1))].ids = rosters[Number(from.slice(1))].ids.filter(
				(x) => x !== id,
			);
		add(i, id);
	}

	// Pointer-based drag as in the raid lineup: the mouse drags the whole card, touch uses
	// the handle so the page still scrolls.
	function start(e) {
		if (e.button > 0 || e.target.closest('button, a, input')) return;
		if (e.pointerType !== 'mouse' && !e.target.closest('[data-handle]')) return;
		e.preventDefault();
		const el = e.currentTarget;
		drag = {
			id: el.dataset.card,
			from: el.dataset.from,
			el,
			x: e.clientX,
			y: e.clientY,
			ghost: null,
			over: null,
		};
		el.setPointerCapture(e.pointerId);
		el.addEventListener('pointermove', moveDrag);
		el.addEventListener('pointerup', endDrag);
		el.addEventListener('pointercancel', endDrag);
	}
	function moveDrag(e) {
		if (!drag) return;
		if (!drag.ghost) {
			if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
			const rect = drag.el.getBoundingClientRect();
			drag.ghost = drag.el.cloneNode(true);
			drag.ghost.classList.add('lineup-ghost');
			drag.ghost.style.width = rect.width + 'px';
			drag.dx = e.clientX - rect.left;
			drag.dy = e.clientY - rect.top;
			document.body.append(drag.ghost);
			drag.el.classList.add('is-dragging');
		}
		e.preventDefault();
		drag.ghost.style.transform = `translate(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px)`;
		const zoneEl = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-zone]');
		if (zoneEl !== drag.over) {
			drag.over?.classList.remove('is-over');
			zoneEl?.classList.add('is-over');
			drag.over = zoneEl;
		}
	}
	function endDrag(e) {
		if (!drag) return;
		const { el, ghost, over, id, from } = drag;
		drag = null;
		el.removeEventListener('pointermove', moveDrag);
		el.removeEventListener('pointerup', endDrag);
		el.removeEventListener('pointercancel', endDrag);
		ghost?.remove();
		el.classList.remove('is-dragging');
		over?.classList.remove('is-over');
		if (ghost && over && e.type === 'pointerup') moveTo(id, from, over.dataset.zone);
	}

	const classes = [...new Set([...players.values()].map((p) => p.class))].sort(
		(a, b) => classOrder.indexOf(a) - classOrder.indexOf(b),
	);
	target.innerHTML = `<div class="lineup rp">
		<div class="lineup-head">
			<div>
				<p class="eyebrow">Solo para el GM</p>
				<h3>Simulador de rosters</h3>
				<p>Arrastra a los jugadores a cada roster, o usa +1 y +2. Es solo un borrador: no avisa a nadie ni crea convocatorias.</p>
			</div>
			<span class="lineup-bot is-ready" data-planner-status role="status"></span>
		</div>
		<div class="lineup-board rp-board">
			<section class="lineup-zone is-pool rp-pool" data-zone="pool">
				<header><h4>Jugadores · mains</h4><span data-pool-count></span></header>
				<div class="rp-filters">
					<label><span class="visually-hidden">Buscar</span><input type="search" data-filter-text placeholder="Buscar personaje o jugador" /></label>
					<div class="rp-roles" role="group" aria-label="Rol">
						${[['all', 'Todos'], ...Object.entries(roleLabels)]
							.map(
								([k, l]) =>
									`<button type="button" class="secondary" data-filter-role="${k}" aria-pressed="${k === 'all'}">${l}</button>`,
							)
							.join('')}
					</div>
					<label><span class="visually-hidden">Clase</span><select data-filter-class><option value="">Todas las clases</option>${classes
						.map((c) => `<option>${esc(c)}</option>`)
						.join('')}</select></label>
					<label class="rp-check"><input type="checkbox" data-filter-full /> Ocultar quien ya está en los dos</label>
				</div>
				<div class="lineup-cards rp-pool-cards" data-pool-cards></div>
			</section>
			<div class="rp-rosters" data-rosters></div>
		</div>
	</div>`;
	target.querySelector('[data-filter-text]').oninput = (e) => {
		filter.text = e.target.value;
		renderPool();
	};
	target.querySelectorAll('[data-filter-role]').forEach((b) => {
		b.onclick = () => {
			filter.role = b.dataset.filterRole;
			target
				.querySelectorAll('[data-filter-role]')
				.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
			renderPool();
		};
	});
	target.querySelector('[data-filter-class]').onchange = (e) => {
		filter.cls = e.target.value;
		renderPool();
	};
	target.querySelector('[data-filter-full]').onchange = (e) => {
		filter.hideFull = e.target.checked;
		renderPool();
	};
	target.querySelector('.rp-board').addEventListener('dragstart', (e) => e.preventDefault());
	render();
	status();
}
