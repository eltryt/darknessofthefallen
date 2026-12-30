// Panel → Botín → Wishlists: every raider's wishlist at a glance, to decide who gets an item.
// Two views: «Por raider» (one card per raider of the Lista de Raiders, with what they asked
// for, boss by boss) and «Por objeto» (each item with everyone who wants it, BiS first).
// Read-only: the loot officers and the recruitment officers see it; nobody edits from here.
import { wishLabel, wishClass, handOf, hasBothHands, isOneHanded } from './wish-states.js';
import { characterLink } from './roster-ui.js';
import { loadItemNames, itemLink, itemKey, loadTooltips } from './wowhead.js';
import { loadRaidCatalog, itemIconUrl } from './raid-catalog.js';
import { buildAddonExport } from './addon-export.js';

const markOrder = { BiS: 0, 'Mejora mayor': 1, 'Mejora menor': 2 };
const markIcon = { BiS: '★', 'Mejora mayor': '▲', 'Mejora menor': '△' };
const roleIcon = { Tanque: '🛡', Sanador: '✚', 'DPS melee': '⚔', 'DPS distancia': '➶' };
const fold = (s) =>
	String(s || '')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase();

export async function mountWishlistBoard(host, ctx, rows) {
	const { api, esc, toast } = ctx;
	const [roster, ids, catalog] = await Promise.all([
		api('/api/roster').catch(() => []),
		loadItemNames(),
		loadRaidCatalog().catch(() => ({ raids: [] })),
	]);
	loadTooltips();
	// Icon and quality of every raid item, by name: the wishlist rows only keep the name.
	const info = new Map();
	for (const raid of catalog.raids)
		for (const boss of raid.bosses)
			for (const item of boss.items) info.set(itemKey(item.name), item);
	// Raids and bosses in the order they are killed, the catalogue's; anything else, last.
	const places = new Map();
	for (const raid of catalog.raids)
		for (const boss of raid.bosses) places.set(`${raid.name}|${itemKey(boss.name)}`, places.size);
	const place = (raid, boss) => places.get(`${raid}|${itemKey(boss)}`) ?? places.size;
	const quality = (name) => 'quality-' + (info.get(itemKey(name))?.quality || 'common');
	// Items outside the catalogue (old raid loot) get a quiet empty slot, not the red «?».
	const icon = (name, size) => {
		const found = info.get(itemKey(name))?.icon;
		return found
			? `<span class="loot-icon wb-icon is-${size}"><img src="${itemIconUrl(found)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async"></span>`
			: `<span class="loot-icon wb-icon is-${size} is-blank" aria-hidden="true"></span>`;
	};
	const byChar = new Map();
	for (const r of rows.filter((r) => r.data.status !== 'Pasar')) {
		const list = byChar.get(r.data.characterId) || [];
		list.push(r);
		byChar.set(r.data.characterId, list);
	}
	// The raiders: each player's lead character in the Lista de Raiders (the main, or the
	// first one), plus any other character of theirs that has a wishlist.
	const listed = roster.filter((r) => r.in_list !== false && !r.archived_at);
	const lead = new Map();
	for (const r of [...listed].sort((a, b) => b.is_main - a.is_main))
		if (!lead.has(r.user_id)) lead.set(r.user_id, r);
	const chars = new Map();
	for (const r of lead.values()) chars.set(r.id, r);
	for (const id of byChar.keys()) {
		const r = roster.find((c) => c.id === id);
		if (r) chars.set(id, r);
	}
	// Wishlists of characters no longer in the roster still show, with what the row knows.
	for (const [id, list] of byChar)
		if (!chars.has(id))
			chars.set(id, { id, name: list[0].data.characterName, class: '', role: '', spec: '' });
	const raids = [...new Set(rows.map((r) => r.data.raid || 'Sin raid'))].sort((a, b) =>
		a.localeCompare(b, 'es'),
	);
	const state = { view: 'raider', q: '', raid: '', role: '', show: 'all', open: new Set() };

	const wantsOf = (id) =>
		(byChar.get(id) || [])
			.filter((r) => !state.raid || (r.data.raid || 'Sin raid') === state.raid)
			.sort(
				(a, b) =>
					(a.data.obtained ? 1 : 0) - (b.data.obtained ? 1 : 0) ||
					(markOrder[wishLabel(a.data.status)] ?? 3) - (markOrder[wishLabel(b.data.status)] ?? 3) ||
					Number(a.data.priority) - Number(b.data.priority),
			);
	// Which hand a one-handed weapon is for, when it isn't just the main one.
	const hand = (r) => {
		const key = itemKey(r.data.item);
		if (!isOneHanded(info.get(key))) return '';
		const same = (byChar.get(r.data.characterId) || []).filter((x) => itemKey(x.data.item) === key);
		if (handOf(r.data) === 'main_hand' && !hasBothHands(same)) return '';
		return `<span class="wb-prio">${handOf(r.data) === 'off_hand' ? 'Mano secundaria' : 'Mano principal'}</span>`;
	};
	const mark = (status) =>
		`<span class="wb-mark ${wishClass(status)}" title="${esc(wishLabel(status))}">${markIcon[wishLabel(status)] || '·'} ${esc(wishLabel(status))}</span>`;
	const classTag = (c) =>
		c.class ? `<span class="wb-class" data-class="${esc(c.class)}">${esc(c.class)}</span>` : '';
	const who = (c) =>
		`<span class="wb-who" data-class="${esc(c.class || '')}">${characterLink(c.id, esc(c.name))}</span>`;

	const itemRow = (r) =>
		// One line per item (the open card spreads its bosses over columns): icon, mark, name,
		// priority; the note, when there is one, goes under it.
		/* HTML */ `<li class="wb-item ${quality(r.data.item)} ${r.data.obtained ? 'is-got' : ''}">
			${icon(r.data.item, 26)}
			<span class="wb-line">
				<span class="wb-row">
					<span
						class="wb-glyph ${wishClass(r.data.status)}"
						title="${esc(wishLabel(r.data.status))}"
						>${markIcon[wishLabel(r.data.status)] || '·'}</span
					>
					<span class="wb-name">${itemLink(r.data.item, ids, esc)}</span>
					${hand(r)}
					<span class="wb-prio" title="Prioridad (1 es la más alta)">P${esc(r.data.priority)}</span>
					${r.data.obtained ? '<span class="wb-gotmark" title="Conseguido">✓</span>' : ''}
				</span>
				${r.data.notes ? `<small class="wb-note">“${esc(r.data.notes)}”</small>` : ''}
			</span>
		</li>`;

	const raiderCard = (c) => {
		const list = wantsOf(c.id);
		const open = state.open.has(c.id);
		const count = (s) =>
			list.filter((r) => !r.data.obtained && wishLabel(r.data.status) === s).length;
		const got = list.filter((r) => r.data.obtained).length;
		// The strip on the folded card: what they still want, BiS first, readable at a glance.
		const pending = list.filter((r) => !r.data.obtained);
		const strip =
			pending.length && !open
				? `<span class="wb-strip">${pending
						.slice(0, 9)
						.map(
							(r) =>
								`<span class="${quality(r.data.item)} ${wishClass(r.data.status)}" title="${esc(r.data.item)} · ${esc(wishLabel(r.data.status))}">${icon(r.data.item, 26)}</span>`,
						)
						.join(
							'',
						)}${pending.length > 9 ? `<span class="wb-more">+${pending.length - 9}</span>` : ''}</span>`
				: '';
		// Grouped by boss, in raid order.
		const bosses = new Map();
		for (const r of [...list].sort(
			(a, b) => place(a.data.raid, a.data.boss) - place(b.data.raid, b.data.boss),
		)) {
			const k = `${r.data.raid || 'Sin raid'} · ${r.data.boss || 'Sin jefe'}`;
			bosses.set(k, [...(bosses.get(k) || []), r]);
		}
		return /* HTML */ `<article
			class="wb-card ${list.length ? '' : 'is-empty'} ${open ? 'is-open' : ''}"
			data-class="${esc(c.class || '')}"
		>
			<button
				type="button"
				class="wb-head"
				data-toggle="${esc(c.id)}"
				aria-expanded="${open}"
				${list.length ? '' : 'disabled'}
			>
				<span class="wb-title">
					<strong>${esc(c.name)}</strong>
					<small
						>${roleIcon[c.role] || ''} ${esc([c.class, c.role].filter(Boolean).join(' · '))}</small
					>
				</span>
				${
					list.length
						? `<span class="wb-counts"><span class="is-bis" title="BiS">★ ${count('BiS')}</span><span class="is-mejora-mayor" title="Mejora mayor">▲ ${count('Mejora mayor')}</span><span class="is-mejora-menor" title="Mejora menor">△ ${count('Mejora menor')}</span>${got ? `<span class="is-got" title="Conseguidos">✓ ${got}</span>` : ''}</span><span class="wb-caret" aria-hidden="true">${open ? '▾' : '▸'}</span>`
						: '<span class="wb-none">Sin wishlist</span>'
				}
				${strip}
			</button>
			${
				open
					? `<div class="wb-body">${[...bosses]
							.map(
								([boss, items]) =>
									`<section><h4>${esc(boss)}</h4><ul>${items.map(itemRow).join('')}</ul></section>`,
							)
							.join('')}<p class="wb-link">${characterLink(c.id, 'Ver ficha completa →')}</p></div>`
					: ''
			}
		</article>`;
	};

	const raiderView = () => {
		const cards = [...chars.values()]
			.filter((c) => !state.role || c.role === state.role)
			.filter((c) => !state.q || fold(c.name).includes(fold(state.q)))
			.map((c) => ({ c, n: wantsOf(c.id).length }))
			.filter(({ n }) => (state.show === 'with' ? n : state.show === 'without' ? !n : true))
			.sort((a, b) => !a.n - !b.n || a.c.name.localeCompare(b.c.name, 'es'));
		return cards.length
			? `<div class="wb-grid">${cards.map(({ c }) => raiderCard(c)).join('')}</div>`
			: '<p class="wb-empty">Nadie coincide con el filtro.</p>';
	};

	const itemView = () => {
		const items = new Map();
		for (const [id, list] of byChar) {
			const c = chars.get(id);
			if (state.role && c.role !== state.role) continue;
			for (const r of list) {
				if (state.raid && (r.data.raid || 'Sin raid') !== state.raid) continue;
				const k = r.data.item;
				if (!items.has(k))
					items.set(k, { name: k, boss: r.data.boss, raid: r.data.raid, wants: [] });
				items.get(k).wants.push({ c, r });
			}
		}
		const q = fold(state.q);
		const list = [...items.values()]
			.filter(
				(i) =>
					!q ||
					fold(i.name).includes(q) ||
					fold(i.boss).includes(q) ||
					i.wants.some((w) => fold(w.c.name).includes(q)),
			)
			.sort(
				(a, b) =>
					place(a.raid, a.boss) - place(b.raid, b.boss) ||
					(a.raid || '').localeCompare(b.raid || '', 'es') ||
					(a.boss || '').localeCompare(b.boss || '', 'es') ||
					a.name.localeCompare(b.name, 'es'),
			);
		if (!list.length) return '<p class="wb-empty">Nadie coincide con el filtro.</p>';
		const bosses = new Map();
		for (const i of list) {
			const k = `${i.raid || 'Sin raid'} · ${i.boss || 'Sin jefe'}`;
			bosses.set(k, [...(bosses.get(k) || []), i]);
		}
		return [...bosses]
			.map(
				([boss, items]) =>
					/* HTML */ `<section class="wb-boss">
						<h3>${esc(boss)}</h3>
						<div class="wb-items">
							${items
								.map((i) => {
									const wants = i.wants.sort(
										(a, b) =>
											(a.r.data.obtained ? 1 : 0) - (b.r.data.obtained ? 1 : 0) ||
											(markOrder[wishLabel(a.r.data.status)] ?? 3) -
												(markOrder[wishLabel(b.r.data.status)] ?? 3) ||
											Number(a.r.data.priority) - Number(b.r.data.priority),
									);
									return /* HTML */ `<article class="wb-icard ${quality(i.name)}">
										<h4>
											${icon(i.name, 40)}
											<span class="wb-name">${itemLink(i.name, ids, esc)}</span>
											<small
												>${new Set(wants.filter((w) => !w.r.data.obtained).map((w) => w.c.id)).size}
												lo quieren</small
											>
										</h4>
										<ul>
											${wants
												.map(
													({ c, r }) =>
														`<li class="${r.data.obtained ? 'is-got' : ''}">${mark(r.data.status)} ${who(c)} ${hand(r)} <span class="wb-prio">P${esc(r.data.priority)}</span>${r.data.obtained ? ' <small>Conseguido</small>' : ''}${r.data.notes ? `<small class="wb-note">“${esc(r.data.notes)}”</small>` : ''}</li>`,
												)
												.join('')}
										</ul>
									</article>`;
								})
								.join('')}
						</div>
					</section>`,
			)
			.join('');
	};

	const withList = [...chars.keys()].filter((id) => byChar.has(id)).length;
	// Raiders still without a wishlist: one per player (any of their characters counts), with
	// when the bot last reminded them. Manual roster entries have no Discord to write to.
	const usersWith = new Set(rows.map((r) => r.user_id));
	const missing = [...lead.values()]
		.filter((c) => !usersWith.has(c.user_id))
		.sort((a, b) => a.name.localeCompare(b.name, 'es'));
	const reminders = await api('/api/wishlist-reminders').catch(() => ({ ready: false, sent: {} }));
	const discordId = (c) => /^\d{5,25}$/.test(String(c.user_id || ''));
	const ago = (iso) => {
		const h = Math.floor((Date.now() - Date.parse(iso)) / 3600000);
		return h < 1 ? 'hace un rato' : h < 24 ? `hace ${h} h` : `hace ${Math.floor(h / 24)} d`;
	};
	const recent = (c) => {
		const at = reminders.sent[c.user_id];
		return at && Date.now() - Date.parse(at) < 86400000;
	};
	const remindable = () => missing.filter((c) => discordId(c) && !recent(c));
	const alertBox = () => {
		if (!missing.length)
			return '<p class="wb-alert is-done">✓ Todos los raiders tienen su wishlist.</p>';
		const todo = remindable();
		return /* HTML */ `<section class="wb-alert" aria-labelledby="wb-alert-title">
			<div class="wb-alert-head">
				<h3 id="wb-alert-title">
					${missing.length} ${missing.length === 1 ? 'raider sin wishlist' : 'raiders sin wishlist'}
				</h3>
				${
					reminders.ready
						? `<button type="button" data-remind-all ${todo.length ? '' : 'disabled'}>${todo.length ? `Avisar por Discord a ${todo.length === 1 ? '1 raider' : todo.length + ' raiders'}` : 'Todos avisados hoy'}</button>`
						: '<small>Los mensajes privados del bot no están activados.</small>'
				}
			</div>
			<ul class="wb-missing">
				${missing
					.map((c) => {
						const at = reminders.sent[c.user_id];
						return `<li data-class="${esc(c.class || '')}"><span class="wb-who">${characterLink(c.id, esc(c.name))}</span><small>${!discordId(c) ? 'Sin Discord' : at ? `Avisado ${ago(at)}` : 'Sin avisar'}</small>${reminders.ready && discordId(c) ? `<button type="button" class="secondary wb-remind" data-remind="${esc(c.user_id)}" title="Mandarle el aviso por Discord">${at ? 'Repetir' : 'Avisar'}</button>` : ''}</li>`;
					})
					.join('')}
			</ul>
			<p class="wb-alert-note">
				El bot le escribe por privado con el enlace a su wishlist en la web. Quien ya ha recibido el
				aviso hoy no entra en el aviso a todos.
			</p>
		</section>`;
	};
	const remind = async (ids, button) => {
		const names = missing.filter((c) => ids.includes(c.user_id)).map((c) => c.name);
		if (
			!confirm(
				`¿Mandar por Discord el aviso de la wishlist a ${names.length === 1 ? names[0] : names.length + ' raiders'}?`,
			)
		)
			return;
		button.disabled = true;
		try {
			const { results } = await api('/api/wishlist-reminders', 'POST', { userIds: ids });
			const now = new Date().toISOString();
			for (const r of results) if (r.ok) reminders.sent[r.id] = now;
			const failed = results.filter((r) => !r.ok);
			toast(
				failed.length
					? `Avisados ${results.length - failed.length}. Sin entregar ${failed.length}: ${failed
							.map((r) => `${missing.find((c) => c.user_id === r.id)?.name || r.id} (${r.error})`)
							.join(', ')}`
					: `Aviso enviado a ${results.length === 1 ? names[0] : results.length + ' raiders'}.`,
			);
		} catch (error) {
			toast(error.message);
		}
		render();
	};
	// The whole wishlist as text for the Darkness Wishlist addon, with this month's attendance
	// and loot so the game shows the same order as the loot distribution.
	const copyForAddon = async (button) => {
		button.disabled = true;
		try {
			const [attendance, loot] = await Promise.all([
				api('/api/attendance').catch(() => null),
				api('/api/loot').catch(() => []),
			]);
			const out = buildAddonExport({ wishes: rows, roster, catalog, attendance, loot });
			const box = host.querySelector('[data-addon-out]');
			let copied = false;
			try {
				await navigator.clipboard.writeText(out.text);
				copied = true;
			} catch {
				box.hidden = false;
				box.querySelector('textarea').value = out.text;
				box.querySelector('textarea').select();
			}
			if (copied) box.hidden = true;
			toast(
				`${copied ? 'Copiado' : 'Listo'}: ${out.wishes} objetos pedidos de ${out.raiders} raiders. En el juego, /dw importar y Ctrl+V.` +
					(out.missing.length
						? ` Sin id de objeto, no van: ${out.missing.slice(0, 5).join(', ')}${out.missing.length > 5 ? '…' : ''}.`
						: ''),
			);
		} catch (error) {
			toast(error.message);
		} finally {
			button.disabled = false;
		}
	};
	const render = () => {
		host.innerHTML = /* HTML */ `<div class="wb">
			${alertBox()}
			<div class="wb-summary">
				<span><b>${withList}</b> con wishlist</span>
				<span><b>${chars.size - withList}</b> sin wishlist</span>
				<span><b>${rows.length}</b> objetos pedidos</span>
				<button
					type="button"
					class="secondary wb-addon"
					data-addon
					title="Texto para pegar en el juego con /dw importar (addon Darkness Wishlist)"
				>
					Copiar para el addon
				</button>
			</div>
			<div class="wb-addon-out" data-addon-out hidden>
				<p>
					No se ha podido copiar solo: selecciona el texto, cópialo con Ctrl+C y pégalo en el juego
					con <code>/dw importar</code>.
				</p>
				<textarea readonly rows="6" aria-label="Texto para el addon"></textarea>
			</div>
			<div class="wb-tools">
				<div class="wb-views" role="group" aria-label="Vista">
					<button
						type="button"
						class="chip"
						data-view="raider"
						aria-pressed="${state.view === 'raider'}"
					>
						Por raider
					</button>
					<button
						type="button"
						class="chip"
						data-view="item"
						aria-pressed="${state.view === 'item'}"
					>
						Por objeto
					</button>
				</div>
				<input
					type="search"
					data-q
					placeholder="${state.view === 'raider' ? 'Buscar raider…' : 'Buscar objeto, jefe o raider…'}"
					value="${esc(state.q)}"
					aria-label="Buscar"
				/>
				<select data-raid aria-label="Raid">
					<option value="">Todas las raids</option>
					${raids.map((r) => `<option ${r === state.raid ? 'selected' : ''}>${esc(r)}</option>`).join('')}
				</select>
				<select data-role aria-label="Rol">
					<option value="">Todos los roles</option>
					${Object.keys(roleIcon)
						.map((r) => `<option ${r === state.role ? 'selected' : ''}>${esc(r)}</option>`)
						.join('')}
				</select>
				${
					state.view === 'raider'
						? `<select data-show aria-label="Mostrar"><option value="all" ${state.show === 'all' ? 'selected' : ''}>Todos</option><option value="with" ${state.show === 'with' ? 'selected' : ''}>Con wishlist</option><option value="without" ${state.show === 'without' ? 'selected' : ''}>Sin wishlist</option></select><button type="button" class="secondary" data-all>${state.open.size ? 'Plegar todo' : 'Desplegar todo'}</button>`
						: ''
				}
			</div>
			<div data-out>${state.view === 'raider' ? raiderView() : itemView()}</div>
		</div>`;
		const out = host.querySelector('[data-out]');
		const redraw = () => (out.innerHTML = state.view === 'raider' ? raiderView() : itemView());
		host.querySelector('[data-addon]').onclick = (e) => copyForAddon(e.currentTarget);
		const remindAll = host.querySelector('[data-remind-all]');
		if (remindAll)
			remindAll.onclick = () =>
				remind(
					remindable().map((c) => c.user_id),
					remindAll,
				);
		host
			.querySelectorAll('[data-remind]')
			.forEach((b) => (b.onclick = () => remind([b.dataset.remind], b)));
		host.querySelectorAll('[data-view]').forEach(
			(b) =>
				(b.onclick = () => {
					state.view = b.dataset.view;
					render();
				}),
		);
		const q = host.querySelector('[data-q]');
		q.oninput = () => {
			state.q = q.value;
			redraw();
		};
		host.querySelector('[data-raid]').onchange = (e) => {
			state.raid = e.target.value;
			redraw();
		};
		host.querySelector('[data-role]').onchange = (e) => {
			state.role = e.target.value;
			redraw();
		};
		const show = host.querySelector('[data-show]');
		if (show)
			show.onchange = () => {
				state.show = show.value;
				redraw();
			};
		const all = host.querySelector('[data-all]');
		if (all)
			all.onclick = () => {
				if (state.open.size) state.open.clear();
				else for (const id of byChar.keys()) state.open.add(id);
				render();
			};
		out.onclick = (e) => {
			const b = e.target.closest('[data-toggle]');
			if (!b) return;
			const id = b.dataset.toggle;
			if (state.open.has(id)) state.open.delete(id);
			else state.open.add(id);
			redraw();
		};
	};
	render();
}
