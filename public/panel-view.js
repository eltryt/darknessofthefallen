import { gmInbox } from './gm-ui.js';
import { mountRaidEvents } from './raid-events-ui.js';
import { operationTab } from './operations-ui.js';
import { applicationInbox } from './recruitment-ui.js';
import { guideAdmin } from './armory-admin-ui.js';
import { recruitmentSpecs } from './guild-showcase.js';
import { auditTab } from './audit-view.js';
import { panelAreas, mountPanelHome } from './panel-home.js';
import { mountRosterPlanner } from './roster-planner.js';
export function createPanelView(context) {
	const {
		$,
		api,
		esc,
		empty,
		title,
		table,
		field,
		select,
		formHandler,
		toast,
		me,
		data,
		roles,
		classes,
		recruitmentChoices,
	} = context;
	const operationsContext = () => context;
	async function panel() {
		// Sections grouped by area (panel-home.js), with a home of pending work first. The
		// open section is kept in ?tab= so it can be linked and survives a reload.
		// «Miembros» appears only in builds that include its section (membersTab below).
		const hasSection = (id) => id !== 'members' || typeof membersTab === 'function';
		const areas = panelAreas
			.map((a) => ({
				...a,
				tabs: a.tabs.filter((t) => me.permissions.includes(t[0]) && hasSection(t[1])),
			}))
			.filter((a) => a.tabs.length);
		const tabs = areas.flatMap((a) => a.tabs);
		if (tabs.length) tabs.unshift(['', 'home', 'Inicio']);
		$('#content').innerHTML =
			title(
				'Centro de mando',
				'Panel de la hermandad',
				'Organización, datos y seguimiento. Cada herramienta respeta los permisos de tu rango.',
			) +
			/* HTML */ `<div class="panel-shell">
				<nav class="panel-nav" aria-label="Secciones del panel">
					${
						tabs.length
							? `<button type="button" data-tab="home" class="panel-home-link"><span aria-hidden="true">⌂</span>Inicio</button>`
							: ''
					}
					${areas
						.map(
							(a) =>
								`<div class="panel-area"><h2><span aria-hidden="true">${a.icon}</span>${esc(a.label)}</h2>${a.tabs
									.map((t) => `<button type="button" data-tab="${t[1]}">${esc(t[2])}</button>`)
									.join('')}</div>`,
						)
						.join('')}
				</nav>
				<section id="panel-body"></section>
			</div>`;
		const show = (id, push = true) => {
			document.querySelectorAll('[data-tab]').forEach((b) => {
				b.classList.toggle('active', b.dataset.tab === id);
				b.setAttribute('aria-current', b.dataset.tab === id ? 'page' : 'false');
			});
			if (push) {
				const url = new URL(location.href);
				url.searchParams.set('tab', id);
				history.replaceState(history.state, '', url);
			}
			void panelTab(id);
		};
		document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => show(b.dataset.tab)));
		const selected = new URLSearchParams(location.search).get('tab');
		const active = tabs.find((t) => t[1] === selected) || tabs[0];
		if (active) show(active[1], false);
		panelOpen = show;
	}
	let panelOpen = () => {};

	// Guild members with a web account. "Dar de baja" archives their characters,
	// drops them to visitor and closes their sessions; it never touches Discord.
	async function membersTab(el) {
		const order = [
			'visitor',
			'member',
			'raider',
			'raid_leader',
			'loot_officer',
			'recruitment_officer',
			'officer',
			'leader',
		];
		const label = {
			visitor: 'Visitante',
			member: 'Miembro',
			raider: 'Raider',
			raid_leader: 'Raid Leader',
			loot_officer: 'Oficial de Loot',
			recruitment_officer: 'Oficial de Reclutamiento',
			officer: 'Oficial',
			leader: 'GM',
		};
		const [members, roster] = await Promise.all([api('/api/members'), api('/api/roster')]);
		const count = {};
		for (const c of roster) count[c.user_id] = (count[c.user_id] || 0) + 1;
		const mine = order.indexOf(me.user.rank);
		const rows = members.filter((m) => !m.id.startsWith('manual:'));
		el.innerHTML = /* HTML */ `<h2>Miembros de la web</h2>
			<p class="notice">
				Dar de baja archiva sus personajes (dejan de salir en el roster), le pasa a Visitante y
				cierra sus sesiones. No cambia sus roles de Discord: si vuelve a entrar, la web solo le da
				lo que permitan esos roles.
			</p>
			<p class="notice">
				«Cambiar de Discord» es para quien ha perdido su cuenta y entra con otra: sus personajes,
				wishlist, asistencia, botín y logros pasan a la nueva, y la vieja se queda en Visitante.
			</p>
			${table(
				['Nombre', 'Rango', 'Personajes', ''],
				rows.map(
					(m) =>
						/* HTML */ `<tr>
							<td>${esc(m.display_name)}</td>
							<td>${esc(label[m.rank] || m.rank)}</td>
							<td>${count[m.id] || 0}</td>
							<td>
								${
									m.id !== me.user.id &&
									order.indexOf(m.rank) < mine &&
									(m.rank !== 'visitor' || count[m.id])
										? `<button type="button" class="secondary" data-remove="${esc(m.id)}" data-name="${esc(m.display_name)}">Dar de baja</button>
											<button type="button" class="secondary" data-transfer="${esc(m.id)}" data-name="${esc(m.display_name)}">Cambiar de Discord</button>`
										: ''
								}
							</td>
						</tr>`,
				),
			)}`;
		el.querySelectorAll('[data-transfer]').forEach(
			(b) =>
				(b.onclick = async () => {
					const to = prompt(
						`ID de Discord de la cuenta nueva de ${b.dataset.name} (antes tiene que haber entrado una vez en la web con ella):`,
					)?.trim();
					if (!to) return;
					const target = rows.find((m) => m.id === to);
					if (!target) {
						toast('Esa cuenta aún no ha entrado en la web, o el ID no es correcto.');
						return;
					}
					if (
						!confirm(
							`¿Pasar todo lo de ${b.dataset.name} a la cuenta ${target.display_name}? La cuenta vieja se queda en Visitante, sin personajes.`,
						)
					)
						return;
					b.disabled = true;
					try {
						const r = await api(
							`/api/members/${encodeURIComponent(b.dataset.transfer)}/transfer`,
							'POST',
							{ to },
						);
						toast(
							`Hecho: ${r.characters} personajes, ${r.wishes} deseos y ${r.attendance} asistencias pasan a ${r.to}.` +
								(r.merged.length ? ` Repetidos unidos: ${r.merged.join(', ')}.` : '') +
								(r.pending.length
									? ` Tiene que volver a apuntarse en: ${r.pending.join(', ')}.`
									: ''),
						);
						await membersTab(el);
					} catch (e) {
						b.disabled = false;
						toast(e.message);
					}
				}),
		);
		el.querySelectorAll('[data-remove]').forEach(
			(b) =>
				(b.onclick = async () => {
					if (
						!confirm(
							`¿Dar de baja a ${b.dataset.name}? Se archivarán sus personajes, pasará a Visitante y se cerrarán sus sesiones.`,
						)
					)
						return;
					b.disabled = true;
					try {
						const r = await api(
							`/api/members/${encodeURIComponent(b.dataset.remove)}/remove`,
							'POST',
							{},
						);
						toast(`${r.name} dado de baja: ${r.archived} personajes archivados.`);
						await membersTab(el);
					} catch (e) {
						b.disabled = false;
						toast(e.message);
					}
				}),
		);
	}
	async function panelTab(tab) {
		// A new host disconnects the previous tab's polling and isolates late responses.
		const el = document.createElement('section');
		el.id = 'panel-body';
		el.dataset.panelTab = tab;
		el.innerHTML = '<p role="status">Cargando…</p>';
		$('#panel-body').replaceWith(el);
		try {
			await renderPanelTab(tab, el);
		} catch (e) {
			if (!el.isConnected) return;
			el.innerHTML = empty('No se pudo cargar esta sección', e.message);
			toast(e.message);
		}
	}
	async function renderPanelTab(tab, el) {
		if (tab === 'home') {
			await mountPanelHome(el, context, (id) => panelOpen(id));
			return;
		}
		if (tab === 'messages') {
			await gmInbox(el, context);
			return;
		}
		if (tab === 'raids') {
			await mountRaidEvents(el, operationsContext(), { manage: true });
			return;
		}
		if (tab === 'planner') {
			await mountRosterPlanner(el, { api, esc, toast });
			return;
		}
		if (tab === 'guides') {
			await guideAdmin(el, context);
			return;
		}
		if (tab === 'members') {
			await membersTab(el);
			return;
		}
		if (await operationTab(tab, el, operationsContext())) return;
		if (tab === 'roster') {
			const rows = await api('/api/roster'),
				mains = rows.filter((c) => c.is_main),
				t = data.settings.rosterTargets;
			el.innerHTML = /* HTML */ `<div class="grid">
					${[
						['Tanques', mains.filter((c) => c.role === 'Tanque').length, t.tanks],
						['Sanadores', mains.filter((c) => c.role === 'Sanador').length, t.healers],
						['DPS', mains.filter((c) => c.role.startsWith('DPS')).length, t.dps],
					]
						.map(
							([n, v, max]) =>
								/* HTML */ `<div class="card">
									<span class="label">${n} · Mains registrados</span
									><span class="metric">${v} / ${max}</span>
								</div>`,
						)
						.join('')}
				</div>
				<p class="notice">
					Composición por personajes Main; no representa confirmaciones de asistencia a una raid.
				</p>
				${table(
					['Personaje', 'Clase', 'Rol', 'Disponibilidad', 'Rango'],
					rows.map(
						(c) =>
							/* HTML */ `<tr>
								<td>${esc(c.name)}</td>
								<td>${esc(c.class)}</td>
								<td>${esc(c.role)}</td>
								<td>${esc(c.availability) || 'Sin indicar'}</td>
								<td>${esc(c.rank)}</td>
							</tr>`,
					),
				)}`;
		}
		if (tab === 'applications') {
			await applicationInbox(el, { api, esc, toast });
			return;
		}
		if (tab === 'attendance') {
			const a = await api('/api/attendance');
			el.innerHTML = a.rows.length
				? table(
						['Raid', 'Miembro', 'Estado'],
						a.rows.map(
							(r) =>
								`<tr><td>${esc(r.raid_id)}</td><td>${esc(r.user_id)}</td><td>${esc(r.status)}</td></tr>`,
						),
					)
				: empty(
						'Sin asistencias registradas',
						'La edición de raids y asistencia se implementará en la siguiente fase.',
					);
		}
		if (tab === 'audit') await auditTab(el, { api, esc, table });
		if (tab === 'export')
			el.innerHTML = /* HTML */ `<div class="card">
				<h2>Copia de los datos de la hermandad</h2>
				<p>
					JSON con roster, personajes, candidaturas, raids, asistencia, loot, wishlist, progreso,
					configuración y auditoría. Contiene datos privados: guárdalo en un lugar seguro.
				</p>
				<a class="button" href="/api/export" download>Descargar exportación JSON</a>
				<p class="notice">
					Copia manual con comprobación de integridad. Incluye convocatorias e inscripciones. No
					incluye sesiones ni secretos. Guarda varias copias fuera de la web, en un lugar privado.
				</p>
				<div class="actions">
					${['characters', 'attendance', 'loot', 'applications', 'settings'].map((name, i) => /* HTML */ `<a class="button secondary" href="/api/export/csv?dataset=${name}" download>CSV · ${['Personajes', 'Asistencia', 'Loot', 'Candidaturas', 'Configuración'][i]}</a>`).join('')}
				</div>
			</div>`;
		if (tab === 'settings') {
			const s = data.settings;
			el.innerHTML = /* HTML */ `<form id="settings" class="card form">
				<div class="form-grid">
					${field('Nombre', 'name', 'text', s.name)}${field('Descripción', 'description', 'text', s.description)}<label
						class="wide"
						>Sobre la hermandad<textarea name="about" maxlength="4000" required>
${esc(s.about)}</textarea></label
					>${field('Facción', 'faction', 'text', s.faction)}${field('Región', 'region', 'text', s.region)}${field('Servidor', 'server', 'text', s.server)}${select('Ruleset', 'ruleset', ['Por confirmar', 'PvP', 'PvE'])}${field('Inicio de raid', 'raidStart', 'time', s.raidStart)}${field('Fin de raid', 'raidEnd', 'time', s.raidEnd)}${field('Invitación de Discord', 'discordUrl', 'url', s.discordUrl, false)}${select('Método de loot', 'lootMethod', ['Loot Council', 'Roll', 'Soft Reserve', 'DKP', 'Híbrido'])}
					<fieldset class="wide">
						<legend>Días de raid</legend>
						${['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((d) => /* HTML */ `<label><input name="days" type="checkbox" value="${d}" ${s.raidDays.includes(d) ? 'checked' : ''} />${d}</label>`).join('')}
					</fieldset>
					${field('Objetivo tanques', 'tanks', 'number', s.rosterTargets.tanks)}${field('Objetivo sanadores', 'healers', 'number', s.rosterTargets.healers)}${field('Objetivo DPS', 'dps', 'number', s.rosterTargets.dps)}
				</div>
				<p>
					Marca las clases y roles que buscáis. Son prioridades informativas: otras clases también
					pueden presentar candidatura. Si no marcas ninguna opción, no se anunciará una prioridad.
				</p>
				<fieldset>
					<legend>Prioridades por especialización</legend>
					<p>
						Informativas: no impiden presentar candidatura. Abierta mantiene el reclutamiento sin
						preferencias. «Cerrada» oculta esa especialización en Reclutamiento, y «Cerrar clase»
						oculta la clase entera.
					</p>
					<div class="spec-priority-grid">
						${classes
							.map((name) => {
								const closed = s.classPriorities?.[name] === 'cerrada',
									inherited =
										s.classPriorities?.[name] && !closed ? s.classPriorities[name] : 'abierta';
								return `<div class="spec-priority-class${closed ? ' is-closed' : ''}"><h4>${esc(name)}<label class="spec-close"><input type="checkbox" name="closed_${esc(name)}" ${closed ? 'checked' : ''} />Cerrar clase</label></h4>${recruitmentSpecs(
									s,
								)
									.filter((x) => x.className === name)
									.map((x) => {
										const own = s.specPriorities?.[`${name}:${x.id}`] || inherited;
										return `<label>${esc(x.name)}<select name="spec_${esc(name)}:${esc(x.id)}" ${closed ? 'disabled' : ''}>${['abierta', 'alta', 'media', 'baja', 'cerrada'].map((o) => `<option value="${o}" ${o === own ? 'selected' : ''}>${o[0].toUpperCase() + o.slice(1)}</option>`).join('')}</select></label>`;
									})
									.join('')}</div>`;
							})
							.join('')}
					</div>
				</fieldset>
				${recruitmentChoices('Clases buscadas', 'soughtClasses', classes, s.soughtClasses || [])}${recruitmentChoices('Roles buscados', 'soughtRoles', roles, s.soughtRoles || [])}<label
					><input
						name="recruitmentOpen"
						type="checkbox"
						${s.recruitmentOpen ? 'checked' : ''}
					/>Reclutamiento abierto</label
				><button type="submit">Guardar configuración</button>
			</form>`;
			$('#settings').elements.ruleset.value = s.ruleset;
			$('#settings').elements.lootMethod.value = s.lootMethod;
			// "Cerrar clase" greys out its specializations at once; they keep their own values.
			$('#settings').addEventListener('change', (e) => {
				if (!e.target.name?.startsWith('closed_')) return;
				const card = e.target.closest('.spec-priority-class');
				card.classList.toggle('is-closed', e.target.checked);
				card.querySelectorAll('select').forEach((x) => (x.disabled = e.target.checked));
			});
			formHandler('#settings', async (v, f) => {
				const fields = Object.fromEntries(
					Object.entries(v).filter(([k]) => !k.startsWith('spec_') && !k.startsWith('closed_')),
				);
				// A closed class is stored as its class priority; reopening it restores the rest.
				const classPriorities = { ...(s.classPriorities || {}) };
				for (const name of classes) {
					if (f.elements[`closed_${name}`]?.checked) classPriorities[name] = 'cerrada';
					else if (classPriorities[name] === 'cerrada') delete classPriorities[name];
				}
				// Disabled selects are not in the form data: keep their stored values.
				const specPriorities = { ...(s.specPriorities || {}) };
				for (const [k, value] of Object.entries(v))
					if (k.startsWith('spec_')) specPriorities[k.slice(5)] = value;
				data.settings = await api('/api/settings', 'PUT', {
					...fields,
					raidDays: new FormData(f).getAll('days'),
					classPriorities,
					specPriorities,
					soughtClasses: new FormData(f).getAll('soughtClasses'),
					soughtRoles: new FormData(f).getAll('soughtRoles'),
					recruitmentOpen: !!v.recruitmentOpen,
					rosterTargets: { tanks: Number(v.tanks), healers: Number(v.healers), dps: Number(v.dps) },
				});
				toast('Configuración guardada');
			});
		}
	}
	return { panel };
}
