import { mountManualRoster } from './manual-roster-ui.js';
import { loadItemNames, itemLink, loadTooltips } from './wowhead.js';
import { wishLabel } from './wish-states.js';
import { tutorialButton } from './tutorials.js';
import { rosterCards, characterLink } from './roster-ui.js';
import { mountAttendanceSheet } from './attendance-sheet.js';
import { mountWishlistAdmin } from './wishlist-rules-ui.js';
import { mountWishlistBoard } from './wishlist-board.js';
import { mountLootDistribution } from './loot-distribute.js';
import { editCharacterRole } from './roster-planner.js';
const rankLabel = (rank) =>
	({
		visitor: 'Visitante',
		member: 'Miembro',
		raider: 'Raider',
		raid_leader: 'Raid Leader',
		loot_officer: 'Oficial de botín',
		recruitment_officer: 'Oficial de Reclutamiento',
		officer: 'Oficial',
		leader: 'Líder',
	})[rank] || rank;
const states = ['No intentado', 'En progreso', 'Derrotado'];
const lootMethods = ['Loot Council', 'Roll', 'Soft Reserve', 'DKP', 'Híbrido'];
// What the winner asked for (RCLootCouncil), in priority order.
const requestTypes = ['BiS', 'Mejora mayor', 'Mejora menor', 'Offspec'];
const monthName = (month) =>
	new Date(month + '-15T12:00:00Z').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
const localDate = (value) => {
	const d = new Date(value || Date.now());
	return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const iso = (value) => new Date(value).toISOString();
const dateLabel = (value) =>
	value ? new Date(value).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' }) : '—';

export function renderProgress(rows, { esc, empty }) {
	if (!rows.length)
		return empty(
			'La aventura está por escribirse',
			'Los encuentros aparecerán aquí cuando el equipo registre las primeras raids.',
		);
	return rows
		.map(
			(p) =>
				/* HTML */ `<article class="card progress-card">
					<div class="section-head">
						<div>
							<span class="eyebrow">${esc(p.difficulty || 'Progreso de hermandad')}</span>
							<h2>${esc(p.name)}</h2>
						</div>
						<strong>${p.defeated} / ${p.total}</strong>
					</div>
					<progress
						value="${p.defeated}"
						max="${p.total || 1}"
						aria-label="Progreso de ${esc(p.name)}"
					>
						${p.percentage}%
					</progress>
					<ul class="boss-list">
						${p.bosses.map((b) => /* HTML */ `<li><span>${esc(b.name)}</span><span class="pill ${b.status === 'Derrotado' ? 'gold' : ''}">${esc(b.status)}</span>${b.firstKill ? `<small>Primera victoria · ${esc(dateLabel(b.firstKill))}</small>` : ''}</li>`).join('')}
					</ul>
					${
						p.history.length
							? /* HTML */ `<details>
									<summary>Historial de progreso</summary>
									<ul>
										${p.history
											.slice(0, 12)
											.map(
												(h) =>
													`<li>${esc(dateLabel(h.date))} · ${esc(h.boss)} · ${esc(h.status)}</li>`,
											)
											.join('')}
									</ul>
								</details>`
							: ''
					}
				</article>`,
		)
		.join('');
}

// emptyState [title, text] explains a list with no records at all, instead of an empty search.
function paginated(el, heads, rows, render, ctx, emptyState) {
	const { esc, table, empty } = ctx;
	if (!rows.length && emptyState) {
		el.innerHTML = /* HTML */ `<div class="empty-note" role="status">
			<strong>${esc(emptyState[0])}</strong>
			<p>${esc(emptyState[1])}</p>
		</div>`;
		return;
	}
	let page = 0,
		query = (ctx.initialQuery || '').toLocaleLowerCase('es');
	const pageSize = ctx.pageSize || 20;
	el.innerHTML = /* HTML */ `<label class="table-search"
			>Buscar en esta lista<input type="search" data-search placeholder="Escribe para filtrar…"
		/></label>
		<div data-rows></div>
		<div class="pagination">
			<button type="button" class="secondary" data-prev>Anterior</button
			><span data-count role="status"></span
			><button type="button" class="secondary" data-next>Siguiente</button>
		</div>`;
	const refresh = () => {
		const filtered = rows.filter((r) => JSON.stringify(r).toLocaleLowerCase('es').includes(query));
		const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
		page = Math.min(page, pages - 1);
		el.querySelector('[data-rows]').innerHTML = filtered.length
			? ctx.renderRows
				? ctx.renderRows(filtered.slice(page * pageSize, (page + 1) * pageSize))
				: table(heads, filtered.slice(page * pageSize, (page + 1) * pageSize).map(render))
			: empty('Sin resultados', 'No hay registros que coincidan con esta búsqueda.');
		el.querySelector('[data-count]').textContent = filtered.length
			? `${filtered.length} ${filtered.length === 1 ? 'registro' : 'registros'} · ${page + 1} / ${pages}`
			: 'Sin registros';
		el.querySelector('[data-prev]').disabled = page === 0;
		el.querySelector('[data-next]').disabled = page >= pages - 1;
	};
	el.querySelector('[data-search]').value = query;
	el.querySelector('[data-search]').oninput = (e) => {
		query = e.target.value.toLocaleLowerCase('es');
		page = 0;
		refresh();
	};
	el.querySelector('[data-prev]').onclick = () => {
		page--;
		refresh();
	};
	el.querySelector('[data-next]').onclick = () => {
		page++;
		refresh();
	};
	refresh();
}

export async function operationTab(tab, el, ctx) {
	const { api, esc, empty, table, field, select, area, formHandler, toast, me, data } = ctx;
	const permitted = (p) => me.permissions.includes(p);
	const option = (id, label) => `<option value="${esc(id)}">${esc(label)}</option>`;
	const namedSelect = (label, name, rows, selected = '') =>
		/* HTML */ `<label
			>${esc(label)}<select name="${name}" required>
				${rows.map((r) => `<option value="${esc(r.id)}" ${r.id === selected ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
			</select></label
		>`;
	const refresh = () => operationTab(tab, el, ctx);
	// One boss in «Editar raid»: name, move up/down, and remove when never attempted.
	const bossEditRow = (b) =>
		`<li data-id="${esc(b.id)}"><input aria-label="Nombre del jefe" value="${esc(b.name)}" maxlength="100" required><button type="button" class="secondary" data-up aria-label="Subir">↑</button><button type="button" class="secondary" data-down aria-label="Bajar">↓</button>${b.status === 'No intentado' ? '<button type="button" class="secondary danger" data-drop aria-label="Quitar jefe">✕</button>' : `<span class="pill" title="Tiene progreso: no se puede quitar">${esc(b.status)}</span>`}</li>`;
	const bind = () =>
		formHandler('#operation-form', async (v, f) => {
			await handlers[tab](v, f);
			toast('Cambios guardados');
			await refresh();
		});
	const handlers = {};
	if (tab === 'raids') {
		const rows = await api('/api/raids');
		el.innerHTML = /* HTML */ `<div class="section-head">
				<h2>Convocatorias de raid</h2>
				<span class="pill">Europe/Madrid</span>
			</div>
			<p>
				Discord y Raid-Helper siguen siendo el punto de inscripción. Registra aquí las convocatorias
				para gestionar asistencia y loot.
			</p>
			<div id="raid-list"></div>
			<section class="section">
				<h3 id="raid-form-heading">Registrar convocatoria</h3>
				<form id="operation-form" class="card form">
					<input type="hidden" name="id" />
					<div class="form-grid">
						${field('Nombre de la raid', 'title')}${field('Inicio (hora local de este dispositivo)', 'starts_at', 'datetime-local', localDate())}
					</div>
					<div class="actions">
						<button type="submit">Guardar convocatoria</button
						><button type="reset" class="secondary">Limpiar</button>
					</div>
				</form>
			</section>`;
		paginated(
			el.querySelector('#raid-list'),
			['Raid', 'Fecha · Madrid', 'Fuente', 'Acciones'],
			rows,
			(r) =>
				/* HTML */ `<tr>
					<td>${esc(r.title)}</td>
					<td>${esc(dateLabel(r.starts_at))}</td>
					<td>${r.source === 'manual' ? 'Registro manual' : esc(r.source)}</td>
					<td>
						<button class="secondary" data-edit-raid="${esc(r.id)}">Editar</button>
						<button class="secondary danger" data-delete-raid="${esc(r.id)}">Eliminar</button>
					</td>
				</tr>`,
			ctx,
		);
		el.querySelector('#raid-list').onclick = async (e) => {
			const edit = e.target.closest('[data-edit-raid]'),
				del = e.target.closest('[data-delete-raid]');
			try {
				if (edit) {
					const r = rows.find((x) => x.id === edit.dataset.editRaid),
						f = el.querySelector('#operation-form');
					f.elements.id.value = r.id;
					f.elements.title.value = r.title;
					f.elements.starts_at.value = localDate(r.starts_at);
					f.elements.title.focus();
				}
				if (
					del &&
					confirm('¿Eliminar esta convocatoria? Solo se permite si no tiene asistencia ni loot.')
				) {
					await api('/api/raids/' + del.dataset.deleteRaid, 'DELETE', {});
					await refresh();
				}
			} catch (error) {
				toast(error.message);
			}
		};
		handlers.raids = (v) =>
			api('/api/raids' + (v.id ? '/' + v.id : ''), v.id ? 'PATCH' : 'POST', {
				title: v.title,
				starts_at: iso(v.starts_at),
			});
		bind();
		return true;
	}
	if (tab === 'attendance') {
		const [raids, roster] = await Promise.all([api('/api/raids'), api('/api/roster')]);
		el.innerHTML = /* HTML */ `<h2>Asistencia</h2>
			<p>
				Un registro por miembro y raid. Las reservas y las tardanzas quedan diferenciadas. Para
				recibir botín en las raids de 20 y 40 hace falta un 75 % de asistencia al mes; una ausencia
				justificada (vacaciones, trabajo, avisada con antelación) no cuenta.
			</p>
			<section class="section att-pick">
				<h3>Pasar lista</h3>
				${
					raids.length
						? /* HTML */ `<label
									>Raid<select id="attendance-raid">
										<option value="">Elige una raid…</option>
										${raids.map((r) => option(r.id, r.title + ' · ' + dateLabel(r.starts_at))).join('')}
									</select></label
								>
								<div id="attendance-sheet"></div>`
						: empty('Todavía no hay raids', 'Crea la convocatoria y aparecerá aquí.')
				}
			</section>
			<h3 class="att-history-title">Historial de asistencia</h3>
			<form id="attendance-filter" class="filters">
				<label
					>Raid<select name="raidId">
						<option value="">Todas</option>
						${raids.map((r) => option(r.id, r.title + ' · ' + dateLabel(r.starts_at))).join('')}
					</select></label
				><label
					>Miembro<select name="userId">
						<option value="">Todos</option>
						${[...new Map(roster.map((c) => [c.user_id, c])).values()].map((c) => option(c.user_id, c.display_name)).join('')}
					</select></label
				><label
					>Personaje<select name="characterId">
						<option value="">Todos</option>
						${roster.map((c) => option(c.id, c.name)).join('')}
					</select></label
				><label>Desde<input type="date" name="from" /></label
				><label>Hasta<input type="date" name="to" /></label
				><label
					>Estado<select name="status">
						<option value="">Todos</option>
						${data.settings.attendanceStates.map((s) => option(s, s)).join('')}
					</select></label
				><button type="submit">Filtrar</button>
			</form>
			<div id="attendance-summary"></div>
			<div id="attendance-list"></div>

			<details class="section">
				<summary>Añadir o corregir a una persona concreta</summary>
				${
					raids.length && roster.length
						? /* HTML */ `<form id="operation-form" class="card form">
								<div class="form-grid">
									${namedSelect(
										'Raid',
										'raidId',
										raids.map((r) => ({
											id: r.id,
											label: r.title + ' · ' + dateLabel(r.starts_at),
										})),
									)}${namedSelect(
										'Personaje participante',
										'characterId',
										roster.map((c) => ({
											id: c.id,
											label: `${c.name} · ${c.display_name}${c.is_main ? ' · Main' : ''}`,
										})),
									)}${select('Estado', 'status', data.settings.attendanceStates)}
								</div>
								<button type="submit">Guardar asistencia</button>
							</form>`
						: empty(
								'Necesitas una raid y personajes',
								'Registra la convocatoria y espera a que los miembros añadan sus personajes.',
							)
				}
			</details>`;
		const load = async (values) => {
			const q = new URLSearchParams();
			for (const [key, value] of Object.entries(values || {})) {
				if (value)
					q.set(
						key,
						['from', 'to'].includes(key)
							? new Date(value + (key === 'to' ? 'T23:59:59' : 'T00:00:00')).toISOString()
							: value,
					);
			}
			const a = await api('/api/attendance?' + q);
			const month = a.metrics.monthly[0]?.month;
			const monthRows = a.metrics.monthly.filter((m) => m.month === month);
			el.querySelector('#attendance-summary').innerHTML = /* HTML */ `<p class="notice">
					${a.metrics.raids} registros · ${a.metrics.attended} asistencias · ${a.metrics.absent}
					ausencias${a.metrics.excused ? ` (${a.metrics.excused} justificadas)` : ''} ·
					${a.metrics.reserve} reservas · ${a.metrics.late} tardanzas · ${a.metrics.percentage}%
				</p>
				${
					monthRows.length
						? `<details class="section" open><summary>Asistencia de ${esc(monthName(month))} por miembro</summary>${table(
								[
									'Miembro',
									'Registros',
									'Justificadas',
									'Asistencia',
									`Mínimo ${a.metrics.minimum}%`,
								],
								monthRows.map(
									(m) =>
										`<tr><td>${esc(m.name)}</td><td>${m.raids}</td><td>${m.excused}</td><td>${m.percentage}%</td><td>${m.eligible === null ? '—' : m.eligible ? 'Cumple' : '<span class="error">No llega</span>'}</td></tr>`,
								),
							)}</details>`
						: ''
				}`;
			paginated(
				el.querySelector('#attendance-list'),
				['Raid', 'Miembro', 'Personaje', 'Estado', ''],
				a.rows,
				(r) =>
					/* HTML */ `<tr>
						<td>
							${esc(r.raid_title)}<small class="cell-detail">${esc(dateLabel(r.starts_at))}</small>
						</td>
						<td>${esc(r.display_name)}</td>
						<td>${characterLink(r.character_id, esc(r.character_name || '—'))}</td>
						<td>
							${esc(r.status)}${r.excused ? `<small class="cell-detail">Justificada · ${esc(r.excuse_reason)}</small>` : ''}
						</td>
						<td>
							${r.status === 'Ausente' ? (r.excused ? `<button class="secondary" data-unexcuse="${esc(r.id)}">Quitar justificación</button>` : `<button class="secondary" data-excuse="${esc(r.id)}">Justificar</button>`) : ''}
							<button class="secondary danger" data-remove-attendance="${esc(r.id)}">
								Retirar
							</button>
						</td>
					</tr>`,
				ctx,
				Object.values(values || {}).some(Boolean)
					? null
					: [
							'Aún no hay asistencias registradas',
							'Elige una raid en «Pasar lista» y marca a cada jugador con un toque. Todavía no hay conexión automática con registros de combate.',
						],
			);
		};
		// Filters apply as soon as one changes; «Filtrar» stays for keyboards.
		el.querySelector('#attendance-filter').onchange = (e) => e.currentTarget.requestSubmit();
		el.querySelector('#attendance-filter').onsubmit = async (e) => {
			e.preventDefault();
			try {
				filters = Object.fromEntries(new FormData(e.target));
				await load(filters);
			} catch (error) {
				toast(error.message);
			}
		};
		el.querySelector('#attendance-list').onclick = async (e) => {
			const excuse = e.target.closest('[data-excuse],[data-unexcuse]');
			if (excuse) {
				const id = excuse.dataset.excuse || excuse.dataset.unexcuse;
				const reason = excuse.dataset.excuse
					? prompt(
							'Motivo de la ausencia justificada (vacaciones, trabajo, avisó con antelación…):',
						)
					: '';
				if (reason === null || (excuse.dataset.excuse && !reason.trim())) return;
				try {
					await api('/api/attendance/' + encodeURIComponent(id) + '/excuse', 'PUT', {
						excused: Boolean(excuse.dataset.excuse),
						reason,
					});
					toast(excuse.dataset.excuse ? 'Ausencia justificada' : 'Justificación retirada');
					await load(filters);
				} catch (error) {
					toast(error.message);
				}
				return;
			}
			const b = e.target.closest('[data-remove-attendance]');
			if (b && confirm('¿Retirar este registro de asistencia? La acción quedará auditada.'))
				try {
					await api('/api/attendance/' + b.dataset.removeAttendance, 'DELETE', {});
					await load();
				} catch (error) {
					toast(error.message);
				}
		};
		let filters = {},
			sheet = null,
			shownRaid = '';
		el.querySelector('#attendance-raid')?.addEventListener('change', async (e) => {
			if (
				sheet?.dirty() &&
				!confirm('Hay cambios sin guardar en la lista. ¿Cambiar de raid y perderlos?')
			) {
				e.target.value = shownRaid;
				return;
			}
			const box = el.querySelector('#attendance-sheet');
			box.innerHTML = '';
			sheet = null;
			shownRaid = e.target.value;
			if (!e.target.value) return;
			try {
				sheet = await mountAttendanceSheet(box, e.target.value, ctx, () =>
					load(filters).catch(() => {}),
				);
			} catch (error) {
				toast(error.message);
			}
		});
		// Open the raid to take: the one in the link (?raid=, from the panel home), else the
		// latest of the last two weeks with nothing recorded yet.
		const raidSelect = el.querySelector('#attendance-raid');
		if (raidSelect) {
			const asked = new URLSearchParams(location.search).get('raid');
			const recorded = new Set(
				(await api('/api/attendance').catch(() => ({ rows: [] }))).rows.map((r) => r.raid_id),
			);
			const due = raids
				.filter(
					(r) =>
						Date.parse(r.starts_at) < Date.now() &&
						Date.parse(r.starts_at) > Date.now() - 14 * 86400000 &&
						!recorded.has(r.id),
				)
				.sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at))[0];
			const pick = raids.find((r) => r.id === asked) || due;
			if (pick) {
				raidSelect.value = pick.id;
				raidSelect.dispatchEvent(new Event('change'));
			}
		}
		handlers.attendance = (v) =>
			api('/api/raids/' + v.raidId + '/attendance', 'PUT', {
				entries: [{ characterId: v.characterId, status: v.status }],
			});
		bind();
		await load();
		return true;
	}
	if (tab === 'loot') {
		const [rows, itemIds] = await Promise.all([api('/api/loot'), loadItemNames()]);
		// Officers first see the quick distribution; the history follows. Embedded in the
		// member profile («Botín»), the section has its own heading.
		el.innerHTML = /* HTML */ `${
				ctx.embedded
					? ''
					: `<div class="section-head"><h2>Botín</h2>${tutorialButton('botin', 'Ver tutorial')}</div>`
			}
			<div id="loot-form"></div>
			${
				permitted('loot.manage')
					? /* HTML */ `<details class="rc-import">
							<summary>Subir el historial del RCLootCouncil</summary>
							<p>
								En el juego, abre el historial del RCLootCouncil (<code>/rc history</code>), elige
								<b>CSV</b> en «Exportar», copia todo el texto y pégalo aquí. Cada entrega pasa al
								historial de botín y se marca como conseguida en la wishlist de quien se la llevó.
								Lo que ya se subió no se duplica, así que puedes pegar el historial entero cada vez.
							</p>
							<textarea
								id="rc-text"
								rows="6"
								spellcheck="false"
								placeholder="player,date,time,id,item,…"
							></textarea>
							<button type="button" id="rc-send">Subir al historial</button>
							<p id="rc-result" class="rc-result" role="status"></p>
						</details>`
					: ''
			}
			${ctx.embedded ? '' : '<h3 class="loot-history-title">Historial de botín</h3>'}
			<p class="muted">
				Ganadores, candidatos, método y motivo de cada decisión. Las anulaciones conservan su
				trazabilidad.
			</p>
			<div id="loot-list"></div>`;
		paginated(
			el.querySelector('#loot-list'),
			['Objeto / encuentro', 'Ganador', 'Decisión', 'Consejo', 'Estado'],
			rows,
			(r) =>
				/* HTML */ `<tr>
					<td>
						${itemLink(r.data.item, itemIds, esc)}<small class="cell-detail"
							>${esc(r.data.raidTitle)} · ${esc(r.data.boss)}<br />${esc(dateLabel(r.data.date))}</small
						>
					</td>
					<td>
						${characterLink(r.data.recipientCharacterId, esc(r.data.recipientName))}
						<details>
							<summary>Candidatos</summary>
							${r.data.candidates.map((c) => esc(c.name)).join(', ')}
						</details>
					</td>
					<td>
						${esc(r.data.method)}${r.data.requestType ? ' · ' + esc(r.data.requestType) : ''}<small
							class="cell-detail"
							>${esc(r.data.reason)}</small
						>${r.data.notes ? `<details><summary>Notas internas</summary>${esc(r.data.notes)}</details>` : ''}
					</td>
					<td>${r.data.council.map((c) => esc(c.name)).join(', ') || 'No aplica'}</td>
					<td>
						${esc(r.data.status)}${permitted('loot.delete') ? /* HTML */ `<button type="button" class="secondary danger" data-delete-loot="${esc(r.id)}" aria-label="Borrar ${esc(r.data.item)}">Borrar</button>` : ''}${permitted('loot.manage') && r.data.status !== 'Anulado' ? `<button class="secondary danger" data-void="${esc(r.id)}">Anular</button>` : ''}
					</td>
				</tr>`,
			ctx,
			[
				'Aún no hay botín asignado',
				'Cada reparto que registren los oficiales de botín aparecerá aquí, con su ganador, los candidatos y el motivo.',
			],
		);
		loadTooltips();
		const rcSend = el.querySelector('#rc-send');
		if (rcSend)
			rcSend.onclick = async () => {
				const textArea = el.querySelector('#rc-text'),
					out = el.querySelector('#rc-result');
				if (!textArea.value.trim()) return (out.textContent = 'Pega primero el texto exportado.');
				rcSend.disabled = true;
				out.textContent = 'Subiendo…';
				try {
					const r = await api('/api/loot/rc-import', 'POST', { text: textArea.value });
					out.textContent =
						`Nuevas entregas: ${r.imported}. Ya estaban: ${r.repeated}. Wishlists marcadas como conseguidas: ${r.marked}.` +
						(r.skipped ? ` Desencantado o banco (no se suben): ${r.skipped}.` : '') +
						(r.unknown.length ? ` Sin personaje en la web: ${r.unknown.join(', ')}.` : '');
					textArea.value = '';
					if (r.imported) setTimeout(refresh, 2500);
				} catch (error) {
					out.textContent = error.message;
				}
				rcSend.disabled = false;
			};
		el.querySelector('#loot-list').onclick = async (e) => {
			const del = e.target.closest('[data-delete-loot]'),
				voidButton = e.target.closest('[data-void]'),
				button = del || voidButton;
			if (!button || button.disabled) return;
			try {
				if (del) {
					const row = rows.find((r) => r.id === del.dataset.deleteLoot);
					if (
						!confirm(
							`¿Borrar «${row.data.item}» del historial de botín? No se puede deshacer desde el panel. Quedará constancia en Auditoría.`,
						)
					)
						return;
					button.disabled = true;
					await api('/api/loot/' + del.dataset.deleteLoot, 'DELETE', {});
					toast('Reparto borrado');
				} else {
					const reason = prompt(
						'Motivo de anulación. La asignación original seguirá en el historial:',
					);
					if (reason === null) return;
					button.disabled = true;
					await api('/api/loot/' + voidButton.dataset.void + '/void', 'POST', { reason });
				}
				await refresh();
			} catch (error) {
				button.disabled = false;
				toast(error.message);
			}
		};
		if (!permitted('loot.manage')) return true;
		const [raids, roster, council] = await Promise.all([
			api('/api/raids'),
			api('/api/roster'),
			api('/api/council'),
		]);
		if (!raids.length || !roster.length) {
			el.querySelector('#loot-form').innerHTML = empty(
				'Todavía no se puede registrar un reparto',
				'Añade una convocatoria y personajes al roster.',
			);
			return true;
		}
		el.querySelector('#loot-form').innerHTML = /* HTML */ `<div id="loot-quick"></div>
			<details class="section loot-classic">
				<summary>Formulario completo · objetos fuera del catálogo o repartos a mano</summary>
				<form id="operation-form" class="card form">
					<div class="form-grid">
						${field('Objeto', 'item')}${namedSelect(
							'Raid',
							'raidId',
							raids.map((r) => ({ id: r.id, label: r.title })),
						)}${field('Boss', 'boss')}${namedSelect(
							'Ganador',
							'recipientCharacterId',
							roster.map((c) => ({ id: c.id, label: c.name + ' · ' + c.display_name })),
						)}${select('Método', 'method', lootMethods)}<label
							>Tipo de petición<select name="requestType">
								<option value="">Sin indicar</option>
								${requestTypes.map((t) => option(t, t)).join('')}
							</select></label
						>${field('Fecha (hora local del dispositivo)', 'date', 'datetime-local', localDate())}${area('Motivo de asignación', 'reason')}${area('Observaciones internas', 'notes', false)}
						<fieldset class="wide">
							<legend>Otros candidatos (el ganador se incluye automáticamente)</legend>
							<div class="check-grid">
								${roster.map((c) => `<label><input type="checkbox" name="candidateIds" value="${esc(c.id)}">${esc(c.name)}</label>`).join('')}
							</div>
						</fieldset>
						<fieldset class="wide" id="council-participants">
							<legend>Consejo participante · obligatorio para Loot Council</legend>
							${council.length ? council.map((c) => /* HTML */ `<label><input type="checkbox" name="councilIds" value="${esc(c.user_id)}" />${esc(c.display_name)}</label>`).join('') : '<p>El Líder debe configurar el consejo antes de registrar una decisión de Loot Council.</p>'}
						</fieldset>
					</div>
					<button type="submit">Registrar reparto</button>
				</form>
			</details>`;
		const form = el.querySelector('#operation-form');
		form.elements.method.value = data.settings.lootMethod;
		const showCouncil = () => {
			el.querySelector('#council-participants').hidden =
				form.elements.method.value !== 'Loot Council';
		};
		form.elements.method.onchange = showCouncil;
		showCouncil();
		await mountLootDistribution(el.querySelector('#loot-quick'), ctx, {
			raids,
			roster,
			council,
			methods: lootMethods,
			defaultMethod: data.settings.lootMethod,
			onDone: refresh,
		}).catch((error) => {
			el.querySelector('#loot-quick').innerHTML = `<p class="notice">${esc(error.message)}</p>`;
		});
		handlers.loot = (v, f) => {
			const fd = new FormData(f);
			return api('/api/loot', 'POST', {
				...v,
				date: iso(v.date),
				candidateIds: [...new Set([v.recipientCharacterId, ...fd.getAll('candidateIds')])],
				councilIds: fd.getAll('councilIds'),
			});
		};
		bind();
		return true;
	}
	if (tab === 'council') {
		const rows = await api('/api/council');
		el.innerHTML = /* HTML */ `<h2>Consejo de botín</h2>
			<p>
				El consejo actual es visible para los miembros. Cada reparto conserva una copia de los
				participantes de aquella decisión.
			</p>
			${
				rows.length
					? /* HTML */ `<div class="grid">
							${rows
								.map(
									(c) =>
										/* HTML */ `<article class="card">
											<span class="label">Consejero activo</span>
											<h3>${esc(c.display_name)}</h3>
											<span class="pill">${esc(rankLabel(c.rank))}</span>
										</article>`,
								)
								.join('')}
						</div>`
					: empty(
							'Consejo pendiente de configurar',
							'El Líder puede seleccionar y rotar a los miembros del consejo.',
						)
			}`;
		if (permitted('settings.manage')) {
			const members = await api('/api/members');
			el.insertAdjacentHTML(
				'beforeend',
				/* HTML */ `<section class="section">
					<form id="operation-form" class="card form">
						<fieldset>
							<legend>Composición activa del consejo</legend>
							${members
								.filter((m) => m.rank !== 'visitor')
								.map(
									(m) =>
										/* HTML */ `<label
											><input
												type="checkbox"
												name="userIds"
												value="${esc(m.id)}"
												${rows.some((c) => c.user_id === m.id) ? 'checked' : ''}
											/>${esc(m.display_name)} · ${esc(rankLabel(m.rank))}</label
										>`,
								)
								.join('')}
						</fieldset>
						<button type="submit">Guardar composición</button>
					</form>
				</section>`,
			);
			handlers.council = (v, f) =>
				api('/api/council', 'PUT', { userIds: new FormData(f).getAll('userIds') });
			bind();
		}
		return true;
	}
	if (tab === 'progress') {
		const rows = await api('/api/progress');
		el.innerHTML = /* HTML */ `<h2>Progreso PvE</h2>
			<p>
				Registra los encuentros reales de la hermandad. Solo la información de progreso será
				pública; las notas internas se conservan en el panel.
			</p>
			${rows
				.map(
					(p) =>
						/* HTML */ `<article class="card progress-card">
							<h3>${esc(p.data.name)}</h3>
							${p.data.bosses
								.map(
									(b) =>
										/* HTML */ `<form
											class="boss-editor"
											data-progress="${esc(p.id)}"
											data-boss="${esc(b.id)}"
										>
											<h4>${esc(b.name)}</h4>
											<label
												>Estado<select name="status">
													${states.map((s) => `<option ${s === b.status ? 'selected' : ''}>${s}</option>`).join('')}
												</select></label
											>${field('Primera victoria (hora local)', 'firstKill', 'datetime-local', b.firstKill ? localDate(b.firstKill) : '', false)}${field('Nota interna', 'note', 'text', '', false)}<button
												type="submit"
											>
												Guardar
											</button>
										</form>`,
								)
								.join('')}
							<details class="progress-edit">
								<summary>Editar raid</summary>
								<form data-edit-progress="${esc(p.id)}" class="form">
									<div class="form-grid">
										<label
											>Nombre de la raid<input
												name="name"
												required
												maxlength="120"
												value="${esc(p.data.name)}" /></label
										><label
											>Dificultad o modalidad<input
												name="difficulty"
												maxlength="80"
												value="${esc(p.data.difficulty || '')}"
										/></label>
									</div>
									<ol class="progress-boss-list">
										${p.data.bosses.map((b) => bossEditRow(b)).join('')}
									</ol>
									<div class="actions">
										<button type="button" class="secondary" data-add-boss>Añadir jefe</button>
										<button type="submit">Guardar cambios</button>
									</div>
									<p class="muted">
										Renombrar o reordenar no borra el progreso. Solo se pueden quitar jefes que no
										se han intentado.
									</p>
								</form>
							</details>
						</article>`,
				)
				.join('')}
			<section class="section">
				<h3>Añadir raid de progreso</h3>
				<form id="operation-form" class="card form">
					<div class="form-grid">
						${field('Nombre de la raid', 'name')}${field('Dificultad o modalidad', 'difficulty', 'text', '', false)}${area('Bosses · uno por línea', 'bosses')}
					</div>
					<button type="submit">Crear seguimiento</button>
				</form>
			</section>`;
		el.querySelectorAll('.boss-editor').forEach((f) => {
			f.onsubmit = async (e) => {
				e.preventDefault();
				const b = f.querySelector('button');
				b.disabled = true;
				try {
					const v = Object.fromEntries(new FormData(f));
					await api(`/api/progress/${f.dataset.progress}/bosses/${f.dataset.boss}`, 'PATCH', {
						...v,
						firstKill: v.firstKill ? iso(v.firstKill) : null,
					});
					toast('Progreso actualizado');
					await refresh();
				} catch (error) {
					toast(error.message);
				} finally {
					b.disabled = false;
				}
			};
		});
		el.querySelectorAll('[data-edit-progress]').forEach((form) => {
			const list = form.querySelector('.progress-boss-list');
			form.querySelector('[data-add-boss]').onclick = () => {
				list.insertAdjacentHTML(
					'beforeend',
					bossEditRow({ id: '', name: '', status: 'No intentado' }),
				);
				list.lastElementChild.querySelector('input').focus();
			};
			list.onclick = (e) => {
				const li = e.target.closest('li');
				if (!li) return;
				if (e.target.closest('[data-up]') && li.previousElementSibling)
					li.previousElementSibling.before(li);
				if (e.target.closest('[data-down]') && li.nextElementSibling)
					li.nextElementSibling.after(li);
				if (e.target.closest('[data-drop]')) li.remove();
			};
			form.onsubmit = async (e) => {
				e.preventDefault();
				const b = form.querySelector('[type=submit]');
				b.disabled = true;
				try {
					await api('/api/progress/' + encodeURIComponent(form.dataset.editProgress), 'PATCH', {
						name: form.elements.name.value,
						difficulty: form.elements.difficulty.value,
						bosses: [...list.children]
							.map((li) => ({
								...(li.dataset.id ? { id: li.dataset.id } : {}),
								name: li.querySelector('input').value.trim(),
							}))
							.filter((x) => x.name),
					});
					toast('Raid actualizada');
					await refresh();
				} catch (error) {
					toast(error.message);
					b.disabled = false;
				}
			};
		});
		handlers.progress = (v) =>
			api('/api/progress', 'POST', {
				...v,
				bosses: v.bosses
					.split('\n')
					.map((s) => s.trim())
					.filter(Boolean),
			});
		bind();
		return true;
	}
	if (tab === 'wishlists') {
		const rows = await api('/api/wishlists?all=true');
		const admin = permitted('loot.manage');
		// Wishlist change requests wait here: the section opens by itself when there are some.
		const pending = admin
			? (await api('/api/wishlist-requests?all=true').catch(() => [])).filter(
					(r) => r.status === 'pending',
				).length
			: 0;
		el.innerHTML = /* HTML */ `<div class="section-head"><h2>Wishlists de los raiders</h2></div>
			<p>
				Lo que ha pedido cada raider: ★ BiS, ▲ Mejora mayor, △ Mejora menor, y su prioridad del 1
				(más alta) al 5. Ábrelo por raider o mira cada objeto con quién lo quiere. No asigna nada
				por sí solo.
			</p>
			<div id="wishlist-board"></div>
			${admin ? `<details class="wb-admin" ${pending ? 'open' : ''}><summary>Plazo, peticiones e historial${pending ? ` · <b>${pending} pendiente${pending === 1 ? '' : 's'}</b>` : ''}</summary><div id="wishlist-admin"></div></details>` : ''}`;
		await mountWishlistBoard(el.querySelector('#wishlist-board'), ctx, rows);
		if (admin) await mountWishlistAdmin(el.querySelector('#wishlist-admin'), ctx, refresh);
		return true;
	}
	if (tab === 'roster') {
		const rows = await api('/api/roster'),
			listed = rows.filter((r) => r.in_list !== false),
			mains = listed.filter((r) => r.is_main),
			t = data.settings.rosterTargets;
		// Each player's lead character: the main, or the first one if none is marked.
		const leads = new Set(),
			seen = new Set();
		for (const r of [...rows].sort((a, b) => b.is_main - a.is_main))
			if (!seen.has(r.user_id)) {
				seen.add(r.user_id);
				leads.add(r.id);
			}
		const altsOf = (row) => rows.filter((r) => r.user_id === row.user_id && r.id !== row.id);
		el.innerHTML = /* HTML */ `<div class="grid">
				${[
					['Tanques', 'Tanque', t.tanks],
					['Sanadores', 'Sanador', t.healers],
					['DPS', 'DPS', t.dps],
				]
					.map(
						([label, role, target]) =>
							/* HTML */ `<article class="card">
								<span class="label">${label} · Mains</span
								><span class="metric"
									>${mains.filter((r) => r.role.startsWith(role)).length} / ${target}</span
								>
							</article>`,
					)
					.join('')}
			</div>
			<p class="notice">
				Se ven los apuntados a la Lista de Raiders, cada uno con su main y los alters plegados. La
				composición cuenta sus mains. Quien sale del Discord se archiva solo cada día.
			</p>
			<div class="filters">
				<label
					>Jugadores<select id="roster-list">
						<option value="1">Lista de Raiders</option>
						<option value="">Todos</option>
					</select></label
				><label
					>Tipo<select id="roster-main">
						<option value="fold">Mains (alters plegados)</option>
						<option value="">Todos sueltos</option>
						<option value="1">Main</option>
						<option value="0">Alter</option>
					</select></label
				><label
					>Rol<select id="roster-role">
						<option value="">Todos</option>
						${['Tanque', 'Sanador', 'DPS melee', 'DPS distancia'].map((r) => option(r, r)).join('')}
					</select></label
				><label
					>Rango<select id="roster-rank">
						<option value="">Todos</option>
						${[...new Set(rows.map((r) => r.rank))].map((r) => option(r, r === 'manual' ? 'Registro manual' : rankLabel(r))).join('')}
					</select></label
				><label
					>Clase<select id="roster-class">
						<option value="">Todas</option>
						${[...new Set(rows.map((r) => r.class))]
							.sort()
							.map((c) => option(c, c))
							.join('')}
					</select></label
				><label
					>Disponibilidad<input
						id="roster-availability"
						type="search"
						placeholder="Buscar en disponibilidad…"
				/></label>
			</div>
			<div class="roster-quick-filters" role="group" aria-label="Filtrar por rol">
				${['', 'Tanque', 'Sanador', 'DPS melee', 'DPS distancia'].map((role) => `<button type="button" class="secondary" data-roster-role="${esc(role)}" aria-pressed="${!role}">${esc(role || 'Todos')} <span>${mains.filter((r) => !role || r.role === role).length}</span></button>`).join('')}
			</div>
			<div id="roster-table"></div>`;
		const filter = () => {
			const initialQuery = el.querySelector('#roster-table [data-search]')?.value || '';
			const onList = el.querySelector('#roster-list').value,
				main = el.querySelector('#roster-main').value,
				role = el.querySelector('#roster-role').value,
				rank = el.querySelector('#roster-rank').value,
				klass = el.querySelector('#roster-class').value,
				availability = el
					.querySelector('#roster-availability')
					.value.trim()
					.toLocaleLowerCase('es');
			paginated(
				el.querySelector('#roster-table'),
				['Personaje', 'Clase / rol', 'Main / Alter', 'Disponibilidad', 'Miembro / rango'],
				rows.filter(
					(r) =>
						(!onList || r.in_list !== false) &&
						(main === 'fold' ? leads.has(r.id) : !main || String(r.is_main) === main) &&
						(!role || r.role === role) &&
						(!rank || r.rank === rank) &&
						(!klass || r.class === klass) &&
						(!availability ||
							(r.availability || '').toLocaleLowerCase('es').includes(availability)),
				),
				(r) =>
					/* HTML */ `<tr>
						<td>${characterLink(r.id, `${esc(r.name)} ${esc(r.surname)}`)}</td>
						<td>${esc(r.class)}<small class="cell-detail">${esc(r.role)}</small></td>
						<td>${r.is_main ? 'Main' : 'Alter'}</td>
						<td>${esc(r.availability || 'Sin indicar')}</td>
						<td>
							${esc(r.display_name)}<small class="cell-detail">${esc(rankLabel(r.rank))}</small>
						</td>
					</tr>`,
				{
					...ctx,
					pageSize: 100,
					initialQuery,
					renderRows: (rows) =>
						rosterCards(rows, esc, {
							privateDetails: true,
							rankLabel,
							editable: permitted('roster.manage'),
							sheetLinks: permitted('armory.read'),
							roleEdit: permitted('character.role'),
							altsOf: main === 'fold' ? altsOf : null,
						}),
				},
			);
		};
		el.querySelectorAll('[data-roster-role]').forEach((button) => {
			button.onclick = () => {
				el.querySelector('#roster-role').value = button.dataset.rosterRole;
				el.querySelector('#roster-role').dispatchEvent(new Event('change'));
			};
		});
		el.querySelector('#roster-table').addEventListener('click', async (event) => {
			// GM: change the role and spec in a small window, then reload the roster.
			const roleButton = event.target.closest('[data-roster-role-edit]');
			if (roleButton) {
				const c = rows.find((r) => r.id === roleButton.dataset.rosterRoleEdit);
				if (c && (await editCharacterRole(c, ctx))) await refresh();
				return;
			}
			const button = event.target.closest('[data-roster-edit]');
			if (!button) return;
			const picker = el.querySelector('[data-manual-pick]');
			if (!picker) return;
			picker.closest('details').open = true;
			picker.value = button.dataset.rosterEdit;
			picker.dispatchEvent(new Event('change'));
			picker.scrollIntoView({ block: 'center' });
			picker.focus();
		});
		el.querySelector('#roster-role').addEventListener('change', () => {
			el.querySelectorAll('[data-roster-role]').forEach((b) =>
				b.setAttribute(
					'aria-pressed',
					String(b.dataset.rosterRole === el.querySelector('#roster-role').value),
				),
			);
		});
		el.querySelectorAll('.filters select').forEach((s) => (s.onchange = filter));
		el.querySelector('#roster-availability').oninput = filter;
		filter();
		if (permitted('roster.manage')) mountManualRoster(el, rows, ctx, refresh);
		return true;
	}
	return false;
}
