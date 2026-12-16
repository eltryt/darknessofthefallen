import { classKey, characterLink } from './roster-ui.js';
import { ClassIcon } from './components.js';
import { specs } from './specs.js';
import { buffCoverage } from './raid-buffs.js';
import { roleKind } from './lineup-board.js';

// Panel → Simulador de rosters (GM only). The guild's mains on the left and two rosters of
// 20 on the right, filled by dragging cards or with the R1 / R2 buttons on a phone. The
// «Raid de 40» tab holds a third roster, of 40, that works the same way.
// It saves the draft by itself; «Crear convocatoria» publishes a roster as the bot's call-up
// with everyone already signed up. The same person may be in both rosters; their card then
// says so.
const SLOTS = 20;
const defaultName = (size, i) => (size === 40 ? 'Raid de 40' : `Roster ${i + 1}`);
const BENCH = 10;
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

const combatRoles = ['Tanque', 'Sanador', 'DPS melee', 'DPS distancia'];

// GM only: corrects a character's spec and role. Picking a spec also picks its usual role;
// the role can still be changed (e.g. a feral druid who tanks). Resolves with the saved
// { role, spec }, or null if the dialog is closed without saving.
export function editCharacterRole(c, { api, esc, toast }) {
	const list = Object.entries(specs[classKey(c.class)] || {});
	const dialog = document.createElement('dialog');
	dialog.className = 'rp-dialog';
	dialog.setAttribute('aria-label', `Cambiar el rol de ${c.name}`);
	dialog.innerHTML = `<form method="dialog" class="rp-dialog-box">
		<div class="rp-dialog-head class-${classKey(c.class)}">
			<span class="rp-avatar">${ClassIcon({ className: c.class, size: 'small' })}</span>
			<div><p class="eyebrow">Cambiar rol</p><h4>${esc(c.name)}</h4><small>${esc(c.class)}${c.display_name ? ` · ${esc(c.display_name)}` : ''}</small></div>
		</div>
		${
			list.length
				? `<fieldset class="rp-specs"><legend>Rama</legend>${list
						.map(
							([key, s]) =>
								`<label><input type="radio" name="spec" value="${esc(key)}" data-category="${esc(s.category)}" ${c.spec === key ? 'checked' : ''} /><span><b>${esc(s.name)}</b><small>${esc(s.category)}</small></span></label>`,
						)
						.join('')}</fieldset>`
				: ''
		}
		<label class="rp-role-select">Rol en la hermandad<select name="role">${combatRoles
			.map((r) => `<option ${r === c.role ? 'selected' : ''}>${r}</option>`)
			.join('')}</select></label>
		<p class="rp-dialog-note">El jugador puede volver a cambiarlo desde su perfil.</p>
		<div class="rp-dialog-foot"><button type="button" class="secondary" value="cancel" data-cancel>Cancelar</button><button type="submit" value="save">Guardar</button></div>
	</form>`;
	document.body.append(dialog);
	const form = dialog.querySelector('form');
	form.querySelectorAll('input[name=spec]').forEach((input) => {
		input.onchange = () => (form.role.value = input.dataset.category);
	});
	return new Promise((resolve) => {
		let result = null;
		dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
		form.onsubmit = async (e) => {
			e.preventDefault();
			const body = {
				role: form.role.value,
				spec: form.querySelector('input[name=spec]:checked')?.value || '',
			};
			const button = form.querySelector('[type=submit]');
			button.disabled = true;
			try {
				result = await api(`/api/roster/${encodeURIComponent(c.id)}/role`, 'PATCH', body);
				toast(`${c.name}: ${result.role}`);
				dialog.close();
			} catch (err) {
				toast(err.message);
				button.disabled = false;
			}
		};
		dialog.onclose = () => {
			dialog.remove();
			resolve(result);
		};
		dialog.showModal();
	});
}

export async function mountRosterPlanner(target, { api, esc, toast }) {
	const data = await api('/api/roster-planner');
	const players = new Map(data.players.map((p) => [p.id, p]));
	// Each roster keeps its starters (ids) and its bench as lists of character ids with no
	// gaps, sorted by role then class. Zones: 'pool', 'r0'/'r1' (starters), 'b0'/'b1' (bench).
	const rosters = data.plan.rosters.map((r) => ({
		name: r.name,
		size: r.slots.length,
		ids: r.slots.filter((id) => id && players.has(id)),
		bench: (r.bench || []).filter((id) => id && players.has(id)),
	}));
	const filter = { text: '', role: 'all', cls: '', hideFull: false };
	// 'board' shows the two rosters of 20, 'raid40' the one of 40, 'saved' the kept ones.
	let view = 'board';
	const shown = () =>
		rosters.map((_, i) => i).filter((i) => (view === 'raid40') === (rosters[i].size === 40));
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
	const sortAll = () =>
		rosters.forEach((r) => {
			sortIds(r.ids);
			sortIds(r.bench);
		});
	sortAll();
	const zoneList = (zone) => rosters[Number(zone.slice(1))][zone[0] === 'r' ? 'ids' : 'bench'];
	const zoneLimit = (zone) => (zone[0] === 'r' ? rosters[Number(zone.slice(1))].size : BENCH);
	const has = (list, userId) => list.some((id) => players.get(id).user_id === userId);
	// Where this person is in roster i: 'starter', 'bench' or null.
	const spot = (i, userId) =>
		has(rosters[i].ids, userId) ? 'starter' : has(rosters[i].bench, userId) ? 'bench' : null;
	const placedIn = (p) => rosters.map((_, i) => spot(i, p.user_id));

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
					slots: Array.from({ length: r.size }, (_, j) => r.ids[j] ?? null),
					bench: Array.from({ length: BENCH }, (_, j) => r.bench[j] ?? null),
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

	// Moves a card between the list of players, the rosters and their benches.
	function moveTo(id, from, to) {
		if (from === to) return;
		const p = players.get(id);
		if (!p) return;
		if (to !== 'pool') {
			const i = Number(to.slice(1)),
				r = rosters[i],
				list = zoneList(to),
				sameRoster = from !== 'pool' && Number(from.slice(1)) === i;
			if (list.includes(id)) return;
			if (!sameRoster && spot(i, p.user_id)) return toast(`${p.name} ya está en ${r.name}.`);
			if (list.length >= zoneLimit(to))
				return toast(
					to[0] === 'r'
						? `${r.name} ya tiene ${r.size} jugadores.`
						: `El banquillo de ${r.name} ya tiene ${BENCH} jugadores.`,
				);
		}
		if (from !== 'pool') {
			const i = Number(from.slice(1)),
				key = from[0] === 'r' ? 'ids' : 'bench';
			rosters[i][key] = rosters[i][key].filter((x) => x !== id);
		}
		if (to !== 'pool') zoneList(to).push(id);
		sortAll();
		changed();
	}
	// Takes this person out of roster i, starters or bench.
	function leave(i, p) {
		const r = rosters[i];
		r.ids = r.ids.filter((x) => players.get(x).user_id !== p.user_id);
		r.bench = r.bench.filter((x) => players.get(x).user_id !== p.user_id);
		changed();
	}
	function changed() {
		render();
		schedule();
	}

	// Waits for any pending save, so the server reads the roster as it is on screen.
	async function flush() {
		clearTimeout(timer);
		while (saving) await new Promise((r) => setTimeout(r, 150));
		await save();
	}
	// The next raid day (Tuesday, Wednesday or Thursday) as YYYY-MM-DD in Madrid.
	function nextRaidDay() {
		const day = new Date();
		for (let i = 0; i < 8; i++, day.setDate(day.getDate() + 1))
			if ([2, 3, 4].includes(day.getDay())) break;
		return day.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
	}
	// «Crear convocatoria»: day and hours, then the bot publishes it with the roster signed up.
	function createCallup(i) {
		const r = rosters[i];
		const dialog = document.createElement('dialog');
		dialog.className = 'rp-dialog';
		dialog.setAttribute('aria-label', `Crear convocatoria con ${r.name}`);
		dialog.innerHTML = `<form method="dialog" class="rp-dialog-box rp-callup">
			<div class="rp-dialog-head"><h4>📣 Crear convocatoria · ${esc(r.name)}</h4></div>
			<label>Nombre<input name="title" value="${esc(r.name)}" maxlength="120" required /></label>
			<div class="rp-callup-time">
				<label>Día<input name="day" type="date" value="${nextRaidDay()}" required /></label>
				<label>Empieza<input name="start" type="time" value="23:00" required /></label>
				<label>Termina<input name="end" type="time" value="01:00" required /></label>
			</div>
			<p class="rp-dialog-note">Se publica en el canal de raids de Discord con <b>${r.ids.length} titulares</b>${r.bench.length ? ` y <b>${r.bench.length} suplentes</b>` : ''} ya apuntados, con la clase y la rama de su main. Cada uno puede cambiarse o marcarse Ausente con los botones de siempre. <b>30 minutos antes</b>, el bot les manda un privado recordándoles la raid (a los suplentes, que van de suplente). Hora de Madrid.</p>
			<p class="rp-dialog-note" data-callup-status role="status"></p>
			<div class="rp-dialog-foot"><button type="button" class="secondary" data-cancel>Cancelar</button><button type="submit">Publicar convocatoria</button></div>
		</form>`;
		document.body.append(dialog);
		const form = dialog.querySelector('form'),
			note = dialog.querySelector('[data-callup-status]');
		dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
		dialog.onclose = () => dialog.remove();
		form.onsubmit = async (e) => {
			e.preventDefault();
			const f = form.elements,
				button = form.querySelector('[type=submit]');
			// Past midnight, the raid ends the next day.
			const end = new Date(`${f.day.value}T00:00:00Z`);
			if (f.end.value <= f.start.value) end.setUTCDate(end.getUTCDate() + 1);
			button.disabled = true;
			note.textContent = 'Publicando…';
			try {
				await flush();
				await api('/api/roster-planner/callup', 'POST', {
					roster: i,
					title: f.title.value,
					start: `${f.day.value}T${f.start.value}`,
					end: `${end.toISOString().slice(0, 10)}T${f.end.value}`,
					requestId: (form.dataset.requestId ||= crypto.randomUUID()),
				});
				toast('Convocatoria creada: sale en Discord en un minuto con todos apuntados.');
				dialog.close();
			} catch (err) {
				note.textContent = err.message;
				button.disabled = false;
			}
		};
		dialog.showModal();
	}

	// «Guardados»: named copies of a roster to load again into R1 or R2.
	let saved = data.saved || [];
	async function keepRoster(i) {
		const name = prompt('Nombre con el que guardarlo', rosters[i].name);
		if (name === null) return;
		try {
			await flush();
			saved = (await api('/api/roster-planner/saved', 'POST', { roster: i, name })).saved;
			renderSaved();
			toast(`Guardado en «Guardados»: ${name.trim() || rosters[i].name}`);
		} catch (e) {
			toast(e.message);
		}
	}
	function loadSaved(entry, i) {
		const r = rosters[i];
		if (
			(r.ids.length || r.bench.length) &&
			!confirm(`¿Cargar «${entry.name}» en ${r.name}? Se sustituye lo que tiene ahora.`)
		)
			return;
		const ids = (list) => list.filter((id) => id && players.has(id));
		if ((entry.size || SLOTS) !== r.size)
			return toast(`«${entry.name}» es de ${entry.size || SLOTS} y ${r.name} de ${r.size}.`);
		r.name = entry.name;
		r.ids = ids(entry.slots);
		r.bench = ids(entry.bench).filter((id) => !r.ids.includes(id));
		sortAll();
		changed();
		showView(r.size === 40 ? 'raid40' : 'board');
		toast(`«${entry.name}» cargado en ${r.name}`);
	}
	async function archiveSaved(entry) {
		if (!confirm(`¿Archivar «${entry.name}»? Deja de salir en Guardados.`)) return;
		try {
			saved = (await api('/api/roster-planner/saved/' + entry.id, 'DELETE', {})).saved;
			renderSaved();
		} catch (e) {
			toast(e.message);
		}
	}
	function renderSaved() {
		const tab = target.querySelector('[data-view="saved"]');
		if (tab) tab.textContent = `Guardados (${saved.length})`;
		const box = target.querySelector('[data-saved]');
		if (!box) return;
		box.innerHTML = saved.length
			? `<div class="rp-saved-list">${saved
					.map((entry) => {
						const starters = entry.slots
								.filter((id) => players.has(id))
								.map((id) => players.get(id)),
							bench = entry.bench.filter((id) => players.has(id));
						const roles = Object.keys(groupLabels)
							.map((k) => [k, starters.filter((p) => kind(p) === k).length])
							.filter(([, n]) => n);
						return `<article class="rp-saved-card">
							<header><h4>${esc(entry.name)}</h4><span>${starters.length}/${entry.size || SLOTS}${bench.length ? ` · ${bench.length} suplentes` : ''}</span></header>
							<div>${roles.map(([k, n]) => `<span class="rp-chip rp-r-${k}">${n} ${groupLabels[k]}</span>`).join('')}</div>
							<p class="rp-dialog-note">${esc(starters.map((p) => p.name).join(', ') || 'Sin titulares')}</p>
							<small>${entry.savedAt ? new Date(entry.savedAt).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : ''}${entry.savedBy ? ' · ' + esc(entry.savedBy) : ''}</small>
							<footer>${rosters
								.map((r, i) =>
									r.size === (entry.size || SLOTS)
										? `<button type="button" data-load="${esc(entry.id)}" data-into="${i}">Cargar en ${short(i)}</button>`
										: '',
								)
								.join(
									'',
								)}<button type="button" class="secondary" data-archive-saved="${esc(entry.id)}">Archivar</button></footer>
						</article>`;
					})
					.join('')}</div>`
			: '<p class="rp-empty">Aún no hay rosters guardados. Pulsa <b>💾 Guardar</b> debajo de un roster para guardarlo aquí con un nombre.</p>';
		box.querySelectorAll('[data-load]').forEach((b) => {
			b.onclick = () =>
				loadSaved(
					saved.find((x) => x.id === b.dataset.load),
					Number(b.dataset.into),
				);
		});
		box.querySelectorAll('[data-archive-saved]').forEach((b) => {
			b.onclick = () => archiveSaved(saved.find((x) => x.id === b.dataset.archiveSaved));
		});
	}
	function showView(next) {
		view = next;
		target.querySelectorAll('[data-view]').forEach((b) => {
			b.setAttribute('aria-selected', String(b.dataset.view === view));
		});
		target.querySelector('.rp-board').hidden = view === 'saved';
		target.querySelector('[data-saved]').hidden = view !== 'saved';
		if (view !== 'saved') render();
	}

	const groupLabels = { tank: 'Tanques', healer: 'Sanadores', melee: 'Melee', ranged: 'Distancia' };
	const short = (i) => (rosters[i].size === 40 ? '40' : `R${i + 1}`);
	const benchShort = (i) => (rosters[i].size === 40 ? 'B40' : `B${i + 1}`);

	// One player tile. In the list of players it carries an R1 / R2 switch per roster (B1 / B2
	// when on that bench); in a roster it moves to the bench, to the other roster or out.
	function card(p, zone) {
		const k = classKey(p.class),
			placed = placedIn(p),
			i = zone === null ? -1 : Number(zone.slice(1)),
			// The other roster of 20; the raid of 40 has none.
			other = i === 0 ? 1 : i === 1 ? 0 : -1,
			onBench = zone?.[0] === 'b';
		const notes = [];
		if (zone !== null && other >= 0 && placed[other])
			notes.push(
				`<span class="rp-note is-twice" title="También está en ${esc(rosters[other].name)}${placed[other] === 'bench' ? ' (banquillo)' : ''}">${placed[other] === 'bench' ? `Banquillo ${short(other)}` : `También en ${short(other)}`}</span>`,
			);
		if (p.level && p.level < 60) notes.push(`<span class="rp-note">Nv ${p.level}</span>`);
		const button = (attrs, label, title, cls = '') =>
			`<button type="button" class="rp-icon${cls}" ${attrs} data-id="${esc(p.id)}" title="${esc(title)}" aria-label="${esc(title)}: ${esc(p.name)}">${label}</button>`;
		const edit = !data.canEditRoles
			? ''
			: `<button type="button" class="rp-icon" data-edit="${esc(p.id)}" title="Cambiar rol o rama" aria-label="Cambiar el rol de ${esc(p.name)}">✎</button>`;
		let actions;
		if (zone === null)
			actions =
				edit +
				shown()
					.map((j) => {
						const r = rosters[j],
							at = placed[j];
						const title = at
							? `Quitar de ${r.name}${at === 'bench' ? ' (banquillo)' : ''}`
							: `Añadir a ${r.name}`;
						return `<button type="button" class="rp-pick${at === 'starter' ? ' is-on' : at === 'bench' ? ' is-bench' : ''}" data-toggle="${j}" data-id="${esc(p.id)}" aria-pressed="${!!at}" title="${esc(title)}">${at === 'bench' ? benchShort(j) : short(j)}</button>`;
					})
					.join('');
		else
			actions =
				edit +
				(onBench
					? button(
							`data-move="r${i}" data-from="${zone}"`,
							'⤒',
							`Subir a titulares de ${rosters[i].name}`,
						)
					: button(
							`data-move="b${i}" data-from="${zone}"`,
							'⤓',
							`Bajar al banquillo de ${rosters[i].name}`,
						) +
						(other < 0
							? ''
							: button(
									`data-move="r${other}" data-from="${zone}"`,
									'⇄',
									`Pasar a ${rosters[other].name}`,
								))) +
				button(
					`data-move="pool" data-from="${zone}"`,
					'✕',
					`Quitar de ${rosters[i].name}`,
					' is-remove',
				);
		return `<article class="rp-tile class-${k}${zone === null && shown().some((j) => placed[j]) ? ' is-placed' : ''}" data-card="${esc(p.id)}" data-from="${zone === null ? 'pool' : zone}">
			<span class="rp-grip" data-handle aria-hidden="true">⠿</span>
			<span class="rp-avatar">${k !== 'unknown' ? ClassIcon({ className: p.class, size: 'small' }) : '?'}</span>
			<span class="rp-who"><strong>${characterLink(p.id, esc(p.name))}</strong><small>${esc(specName(p) || p.class)}${zone === null && p.display_name ? ` · ${esc(p.display_name)}` : ''}</small>${notes.length ? `<span class="rp-notes">${notes.join('')}</span>` : ''}</span>
			<span class="rp-actions">${actions}</span>
		</article>`;
	}

	// Players of a list grouped under Tanques / Sanadores / Melee / Distancia.
	function grouped(list, zone) {
		return Object.keys(groupLabels)
			.map((key) => {
				const g = list.filter((p) => kind(p) === key);
				if (!g.length) return '';
				return `<div class="rp-group rp-r-${key}"><h5><span>${groupLabels[key]}</span><b>${g.length}</b></h5><div class="rp-grid">${g.map((p) => card(p, zone)).join('')}</div></div>`;
			})
			.join('');
	}

	function summary(list) {
		const roles = { tank: 0, healer: 0, melee: 0, ranged: 0 };
		const classes = {};
		for (const p of list) {
			roles[kind(p)]++;
			classes[p.class] = (classes[p.class] || 0) + 1;
		}
		const raid = buffCoverage(
			list,
			(p) => classKey(p.class),
			(p) => (p.spec === 'archery' ? 'marksmanship' : p.spec),
		).raid;
		const missing = raid.filter((b) => !b.covered);
		return `<div class="rp-stats">${Object.keys(groupLabels)
			.map(
				(key) => `<span class="rp-stat rp-r-${key}"><b>${roles[key]}</b>${groupLabels[key]}</span>`,
			)
			.join('')}</div>
			<div class="rp-classes">${classOrder
				.map(
					(c) =>
						`<span class="class-${classKey(c)}${classes[c] ? '' : ' is-zero'}" title="${esc(c)}: ${classes[c] || 0}">${ClassIcon({ className: c, size: 'small' })}<b>${classes[c] || 0}</b></span>`,
				)
				.join('')}</div>
			<p class="rp-buffline ${missing.length ? 'is-missing' : 'is-ok'}">${
				missing.length
					? `<span>Faltan buffs:</span> ${missing.map((b) => `<span class="rp-buff class-${b.classKey}" title="${esc(b.name)}">${esc(b.name)}</span>`).join('')}`
					: `<span>✓ Todos los buffs de banda (${raid.length})</span>`
			}</p>`;
	}

	// The bench: substitutes by role, outside the 20 and the counts above.
	function benchZone(i) {
		const list = rosters[i].bench.map((id) => players.get(id)),
			roles = Object.keys(groupLabels)
				.map((key) => [key, list.filter((p) => kind(p) === key).length])
				.filter(([, n]) => n);
		return `<section class="rp-bench${list.length >= BENCH ? ' is-full' : ''}" data-zone="b${i}">
			<header><h5>Banquillo</h5>${roles.map(([key, n]) => `<span class="rp-chip rp-r-${key}">${n} ${groupLabels[key]}</span>`).join('')}<span class="rp-bench-count">${list.length}/${BENCH}</span></header>
			${list.length ? `<div class="rp-grid">${list.map((p) => card(p, `b${i}`)).join('')}</div>` : ''}
			<div class="rp-drop is-bench">${list.length ? (list.length < BENCH ? 'Arrastra aquí más suplentes' : 'Banquillo completo') : 'Arrastra aquí a los suplentes, o pulsa ⤓ en un titular'}</div>
		</section>`;
	}

	function rosterZone(i) {
		const r = rosters[i],
			list = r.ids.map((id) => players.get(id)),
			free = r.size - list.length;
		return `<section class="rp-roster${free <= 0 ? ' is-full' : ''}" data-zone="r${i}">
			<header class="rp-rhead">
				<span class="rp-tag">${short(i)}</span>
				<label class="rp-name"><span class="visually-hidden">Nombre del roster ${i + 1}</span><input data-name="${i}" value="${esc(r.name)}" maxlength="40" /></label>
				<span class="rp-count"><b>${list.length}</b>/${r.size}</span>
				<span class="rp-meter" aria-hidden="true"><span style="width:${(list.length / r.size) * 100}%"></span></span>
			</header>
			${summary(list)}
			<div class="rp-groups">${grouped(list, `r${i}`)}</div>
			<div class="rp-drop">${free > 0 ? `<b>+ ${free}</b> ${free === 1 ? 'hueco libre' : 'huecos libres'} · arrastra aquí` : 'Roster completo'}</div>
			${benchZone(i)}
			<footer class="rp-foot"><button type="button" class="secondary" data-keep="${i}" ${list.length || r.bench.length ? '' : 'disabled'}>💾 Guardar</button>${data.canCallup ? `<button type="button" data-callup="${i}" ${list.length ? '' : 'disabled'}>📣 Crear convocatoria</button>` : ''}<button type="button" class="secondary" data-clear="${i}" ${list.length || r.bench.length ? '' : 'disabled'}>Vaciar</button></footer>
		</section>`;
	}

	function poolList() {
		const plain = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
		const q = plain(filter.text);
		return [...players.values()]
			.filter(
				(p) =>
					(!q || plain(p.name).includes(q) || plain(p.display_name).includes(q)) &&
					(filter.role === 'all' || kind(p) === filter.role) &&
					(!filter.cls || p.class === filter.cls) &&
					!(filter.hideFull && shown().every((i) => placedIn(p)[i])),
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
			? grouped(list, null)
			: '<p class="rp-empty">Nadie con estos filtros</p>';
		target.querySelector('[data-pool-count]').textContent = `${list.length} de ${players.size}`;
		bindCards(el);
	}

	function render() {
		const board = target.querySelector('[data-rosters]');
		board.innerHTML = shown()
			.map((i) => rosterZone(i))
			.join('');
		const full = target.querySelector('[data-full-label]');
		if (full)
			full.textContent =
				view === 'raid40'
					? 'Ocultar los que ya están en la de 40'
					: 'Ocultar los que están en los dos';
		bindCards(board);
		board.querySelectorAll('[data-name]').forEach((input) => {
			input.onchange = () => {
				const i = Number(input.dataset.name);
				rosters[i].name = input.value.trim().slice(0, 40) || defaultName(rosters[i].size, i);
				changed();
			};
		});
		board.querySelectorAll('[data-keep]').forEach((b) => {
			b.onclick = () => keepRoster(Number(b.dataset.keep));
		});
		board.querySelectorAll('[data-callup]').forEach((b) => {
			b.onclick = () => createCallup(Number(b.dataset.callup));
		});
		board.querySelectorAll('[data-clear]').forEach((b) => {
			b.onclick = () => {
				const r = rosters[Number(b.dataset.clear)];
				const n = r.ids.length + r.bench.length;
				if (!confirm(`¿Vaciar ${r.name}? Se quitan sus ${n} jugadores, banquillo incluido.`))
					return;
				r.ids = [];
				r.bench = [];
				changed();
			};
		});
		renderPool();
	}

	function bindCards(root) {
		root.querySelectorAll('[data-toggle]').forEach((b) => {
			b.onclick = () => {
				const i = Number(b.dataset.toggle),
					p = players.get(b.dataset.id);
				if (spot(i, p.user_id)) leave(i, p);
				else moveTo(p.id, 'pool', `r${i}`);
			};
		});
		root.querySelectorAll('[data-move]').forEach((b) => {
			b.onclick = () => moveTo(b.dataset.id, b.dataset.from, b.dataset.move);
		});
		root.querySelectorAll('[data-edit]').forEach((b) => {
			b.onclick = async () => {
				const p = players.get(b.dataset.edit);
				const saved = await editCharacterRole(p, { api, esc, toast });
				if (!saved) return;
				Object.assign(p, { role: saved.role, spec: saved.spec });
				sortAll();
				render();
			};
		});
		root.querySelectorAll('[data-card]').forEach((el) => el.addEventListener('pointerdown', start));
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
	target.innerHTML = `<div class="rp">
		<header class="rp-top">
			<div>
				<p class="eyebrow">${data.access ? 'Solo para el GM' : 'Acceso dado por el GM'} · borrador</p>
				<h3>Simulador de rosters</h3>
				<p>Arrastra jugadores a un roster o a su banquillo, o pulsa <b>R1</b> / <b>R2</b> en su tarjeta. Todo se guarda solo y sigue ahí cuando vuelvas. No avisa a nadie hasta que pulses <b>📣 Crear convocatoria</b>.</p>
			</div>
			<span class="rp-status" data-planner-status role="status"></span>
		</header>
		${data.access ? '<details class="rp-access" data-access></details>' : ''}
		<div class="rp-tabs" role="tablist">
			<button type="button" role="tab" data-view="board" aria-selected="true">Simulador</button>
			<button type="button" role="tab" data-view="raid40" aria-selected="false">Raid de 40</button>
			<button type="button" role="tab" data-view="saved" aria-selected="false">Guardados</button>
		</div>
		<section class="rp-saved" data-saved hidden></section>
		<div class="rp-board">
			<section class="rp-pool" data-zone="pool">
				<header class="rp-phead"><h4>Jugadores</h4><span data-pool-count></span></header>
				<div class="rp-filters">
					<label class="rp-search"><span class="visually-hidden">Buscar</span><input type="search" data-filter-text placeholder="Buscar personaje o jugador" /></label>
					<div class="rp-roles" role="group" aria-label="Rol">
						${[['all', 'Todos'], ...Object.entries(groupLabels)]
							.map(
								([k, l]) =>
									`<button type="button" class="rp-seg rp-r-${k}" data-filter-role="${k}" aria-pressed="${k === 'all'}">${l}</button>`,
							)
							.join('')}
					</div>
					<div class="rp-filter-row">
						<label><span class="visually-hidden">Clase</span><select data-filter-class><option value="">Todas las clases</option>${classes
							.map((c) => `<option>${esc(c)}</option>`)
							.join('')}</select></label>
						<label class="rp-check"><input type="checkbox" data-filter-full /> <span data-full-label>Ocultar los que están en los dos</span></label>
					</div>
				</div>
				<div class="rp-pool-cards" data-pool-cards></div>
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
	target
		.querySelectorAll('[data-view]')
		.forEach((b) => (b.onclick = () => showView(b.dataset.view)));
	renderSaved();
	// GM only: who else may open the simulator (they see and edit the same plan).
	const accessBox = target.querySelector('[data-access]');
	function renderAccess() {
		if (!accessBox) return;
		const names = new Map(data.candidates.map((u) => [u.id, u.name]));
		const inside = data.access.filter((id) => names.has(id));
		accessBox.innerHTML = `<summary>Quién más puede abrirlo <b>${inside.length}</b></summary>
			<p>Los oficiales ya entran por su rango. Aquí das acceso a alguien más: verá y moverá los rosters como tú. Solo tú das o quitas este acceso.</p>
			<ul class="rp-access-list">${
				inside
					.map(
						(id) =>
							`<li><span>${esc(names.get(id))}</span><button type="button" class="rp-icon" data-access-remove="${esc(id)}" title="Quitar acceso" aria-label="Quitar acceso a ${esc(names.get(id))}">✕</button></li>`,
					)
					.join('') || '<li class="rp-access-empty">Nadie más, solo tú.</li>'
			}</ul>
			<label class="rp-access-add"><span class="visually-hidden">Dar acceso a</span><select data-access-add><option value="">Dar acceso a…</option>${data.candidates
				.filter((u) => !inside.includes(u.id))
				.map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`)
				.join('')}</select></label>`;
		accessBox.querySelector('[data-access-add]').onchange = (e) =>
			e.target.value && setAccess([...inside, e.target.value]);
		accessBox.querySelectorAll('[data-access-remove]').forEach((b) => {
			b.onclick = () => setAccess(inside.filter((id) => id !== b.dataset.accessRemove));
		});
	}
	async function setAccess(ids) {
		try {
			const r = await api('/api/roster-planner/access', 'PUT', { access: ids });
			data.access = r.access;
			toast('Acceso al simulador actualizado.');
		} catch (e) {
			toast(e.message || 'No se pudo cambiar el acceso.');
		}
		renderAccess();
		accessBox.open = true;
	}
	renderAccess();
	render();
	status();
}
