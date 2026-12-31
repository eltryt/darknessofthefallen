// Panel → Botín → Historial: what each player took, readable at a glance by the officers.
// «Por noche» groups the loot by raid night (a night runs past midnight) with one line per
// item; «Por jugador» shows how much each player already got. Anular/Borrar stay in a small
// menu so the list reads clean.
import { wishClass } from './wish-states.js';
import { loadItemNames, itemLink, itemKey, loadTooltips } from './wowhead.js';
import { loadRaidCatalog, itemIconUrl, raidName, sideRaid, isSideRaid } from './raid-catalog.js';

const markIcon = { BiS: '★', 'Mejora mayor': '▲', 'Mejora menor': '△', Offspec: '◇' };
const fold = (s) =>
	String(s || '')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase();
// A raid night ends around 01:00: anything before 06:00 belongs to the night before.
const nightKey = (iso) => {
	const d = new Date(Date.parse(iso) - 6 * 3600000);
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(d);
};
const nightLabel = (key) =>
	new Intl.DateTimeFormat('es-ES', {
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		timeZone: 'UTC',
	}).format(new Date(key + 'T12:00:00Z'));

export async function mountLootHistory(host, ctx, rows, { onChange }) {
	const { api, esc, toast, permitted } = ctx;
	const canVoid = permitted('loot.manage'),
		canDelete = permitted('loot.delete');
	const [ids, catalog, roster, passes] = await Promise.all([
		loadItemNames(),
		loadRaidCatalog().catch(() => ({ raids: [] })),
		api('/api/roster').catch(() => []),
		canVoid ? api('/api/loot/pases').catch(() => []) : [],
	]);
	const info = new Map();
	for (const raid of catalog.raids)
		for (const boss of raid.bosses)
			for (const item of boss.items) info.set(itemKey(item.name), item);
	const quality = (name) => 'quality-' + (info.get(itemKey(name))?.quality || 'common');
	// Items outside the catalogue (old raid loot) get a quiet empty slot, not the red «?».
	const icon = (name, size) => {
		const found = info.get(itemKey(name))?.icon;
		return found
			? `<span class="loot-icon wb-icon is-${size}"><img src="${itemIconUrl(found)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async"></span>`
			: `<span class="loot-icon wb-icon is-${size} is-blank" aria-hidden="true"></span>`;
	};
	// Class colour of the winner: by character id when the API gives it, else by name.
	const classOf = new Map();
	for (const c of roster) {
		classOf.set(c.id, c.class);
		classOf.set(fold(c.name), c.class);
	}
	const winnerClass = (d) =>
		classOf.get(d.recipientCharacterId) ||
		classOf.get(fold(String(d.recipientName).split(' ')[0])) ||
		'';
	const firstName = (d) => String(d.recipientName || '').split(' ')[0];
	const state = { view: 'night', q: '', raid: '' };
	const raidsIn = [...new Set(rows.map((r) => raidName(r.data.raidTitle)).filter(Boolean))].sort();
	// The general view joins the 20 and 40 player raids; the 10-player one is only seen by itself.
	const visible = (raid = state.raid) =>
		rows.filter((r) => {
			const d = r.data;
			if (raid ? raidName(d.raidTitle) !== raid : isSideRaid(d)) return false;
			if (!state.q) return true;
			return fold(`${d.item} ${d.recipientName} ${d.boss}`).includes(fold(state.q));
		});

	const mark = (type) =>
		type
			? `<span class="lh-mark ${wishClass(type)}" title="${esc(type)}">${markIcon[type] || '·'} ${esc(type)}</span>`
			: '<span class="lh-mark is-none">Sin pedir</span>';
	const people = roster
		.map((c) => [c.id, [c.name, c.surname].filter(Boolean).join(' ')])
		.sort((a, b) => a[1].localeCompare(b[1], 'es'))
		.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`)
		.join('');
	const menu = (r) =>
		(canVoid && r.data.status !== 'Anulado') || canDelete
			? /* HTML */ `<details class="lh-menu">
					<summary aria-label="Opciones de ${esc(r.data.item)}">⋯</summary>
					<div>
						${
							canVoid && r.data.status !== 'Anulado'
								? `<label>Se lo llevó como<select data-type="${esc(r.id)}">${['', 'BiS', 'Mejora mayor', 'Mejora menor', 'Offspec'].map((t) => `<option value="${t}" ${t === (r.data.requestType || '') ? 'selected' : ''}>${t || 'Sin pedir'}</option>`).join('')}</select></label>`
								: ''
						}
						${
							canVoid && r.data.status !== 'Anulado'
								? `<label>Se lo pasó a<select data-hand="${esc(r.id)}"><option value="">Elige personaje</option>${people}</select></label>`
								: ''
						}
						${canVoid && r.data.status !== 'Anulado' ? `<button type="button" class="secondary" data-void="${esc(r.id)}">Anular entrega</button>` : ''}
						${canDelete ? `<button type="button" class="secondary danger" data-delete-loot="${esc(r.id)}">Borrar del historial</button>` : ''}
					</div>
				</details>`
			: '';
	const votes = (n) => `${n} ${n === 1 ? 'voto' : 'votos'}`;
	// Who asked for it in the council vote, winner first and then by votes.
	const opened = new Set();
	const answers = (r) => {
		const d = r.data,
			others = d.rcAnswers || [];
		if (!others.length) return '';
		const list = [
			{
				name: d.recipientName,
				requestType: d.requestType,
				response: d.rcResponse,
				votes: d.rcVotes || 0,
				note: String(d.notes || '').replace(/^Nota del jugador: /, ''),
				winner: true,
			},
			...[...others].sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name, 'es')),
		];
		return /* HTML */ `<details
			class="lh-answers"
			data-answers="${esc(r.id)}"
			${opened.has(r.id) ? 'open' : ''}
		>
			<summary>Lo pidieron ${list.length}</summary>
			<ul>
				${list
					.map(
						(a) =>
							/* HTML */ `<li class="${a.winner ? 'is-winner' : ''}">
								<span
									class="lh-who"
									data-class="${esc((a.winner ? winnerClass(d) : classOf.get(fold(a.name.split(' ')[0]))) || '')}"
									>${esc(a.name.split(' ')[0])}${a.winner ? ' <small>se lo llevó</small>' : ''}</span
								>
								${a.requestType ? mark(a.requestType) : `<span class="lh-mark is-none">${esc(a.response || 'Sin pedir')}</span>`}
								<span class="lh-votes">${votes(a.votes)}</span>
								${a.note ? `<i>“${esc(a.note)}”</i>` : ''}
							</li>`,
					)
					.join('')}
			</ul>
		</details>`;
	};
	const line = (r) => {
		const d = r.data,
			note = String(d.notes || '').replace(/^Nota del jugador: /, '');
		return /* HTML */ `<li
			class="lh-row ${quality(d.item)} ${d.status === 'Anulado' ? 'is-void' : ''}"
		>
			${icon(d.item, 32)}
			<span class="lh-item">
				<span class="wb-name">${itemLink(d.item, ids, esc)}</span>
				<small
					>${esc(d.boss)}${note ? ` · <i>“${esc(note)}”</i>` : ''}${d.rcVotes ? ` · ${votes(d.rcVotes)}` : ''}</small
				>
			</span>
			<span class="lh-who" data-class="${esc(winnerClass(d))}">${esc(firstName(d))}</span>
			${d.status === 'Anulado' ? '<span class="lh-mark is-void">Anulado</span>' : mark(d.requestType)}
			${menu(r)} ${answers(r)}
		</li>`;
	};

	const nightView = (list) => {
		const nights = new Map();
		for (const r of list) {
			const key = nightKey(r.data.date) + '|' + raidName(r.data.raidTitle);
			if (!nights.has(key)) nights.set(key, []);
			nights.get(key).push(r);
		}
		return [...nights.entries()]
			.sort((a, b) => (a[0] < b[0] ? 1 : -1))
			.map(([key, items]) => {
				const [day, raid] = key.split('|');
				items.sort((a, b) => (a.data.date < b.data.date ? -1 : 1));
				return /* HTML */ `<section class="lh-night${raid === sideRaid ? ' is-side' : ''}">
					<h4>
						<span>${esc(nightLabel(day))}</span> ${esc(raid)}
						<small>${items.length} ${items.length === 1 ? 'objeto' : 'objetos'}</small>
					</h4>
					<ul>
						${items.map(line).join('')}
					</ul>
				</section>`;
			})
			.join('');
	};

	const playerView = (list) => {
		const players = new Map();
		for (const r of list) {
			if (r.data.status === 'Anulado') continue;
			const key = fold(r.data.recipientName);
			if (!players.has(key)) players.set(key, { d: r.data, items: [] });
			players.get(key).items.push(r);
		}
		return /* HTML */ `<div class="lh-players">
			${[...players.values()]
				.sort(
					(a, b) =>
						b.items.length - a.items.length || firstName(a.d).localeCompare(firstName(b.d), 'es'),
				)
				.map(
					(p) =>
						/* HTML */ `<article class="lh-player" data-class="${esc(winnerClass(p.d))}">
							<h4>
								<span class="lh-who">${esc(firstName(p.d))}</span>
								<small
									>${p.items.length} ${p.items.length === 1 ? 'objeto' : 'objetos'} ·
									${p.items.filter((r) => r.data.requestType === 'BiS').length} BiS</small
								>
							</h4>
							<ul>
								${p.items
									.sort((a, b) => (a.data.date < b.data.date ? 1 : -1))
									.map(
										(r) =>
											`<li class="${quality(r.data.item)}">${icon(r.data.item, 22)}<span class="wb-name">${itemLink(r.data.item, ids, esc)}</span>${r.data.requestType ? `<span class="lh-glyph ${wishClass(r.data.requestType)}" title="${esc(r.data.requestType)}">${markIcon[r.data.requestType] || ''}</span>` : ''}</li>`,
									)
									.join('')}
							</ul>
						</article>`,
				)
				.join('')}
		</div>`;
	};

	// Trades the DotFSync addon saw: whoever has the item in the history gave it to somebody else.
	const when = (iso) =>
		new Intl.DateTimeFormat('es-ES', {
			weekday: 'short',
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit',
			timeZone: 'Europe/Madrid',
		}).format(new Date(iso));
	const who = (name) => {
		const first = name.split(' ')[0];
		return `<span class="lh-who" data-class="${esc(classOf.get(fold(first)) || '')}">${esc(name)}</span>`;
	};
	const passesView = () =>
		passes.length
			? /* HTML */ `<section class="lh-passes" aria-labelledby="lh-passes-title">
					<h4 id="lh-passes-title">Cambios de manos por confirmar</h4>
					<p>
						Los ha visto el addon DotFSync o los ha apuntado quien ganó el objeto. Al confirmar, el
						objeto pasa al historial de quien lo tiene ahora y se corrigen las wishlists.
					</p>
					<ul>
						${passes
							.map(
								(p) =>
									/* HTML */ `<li class="${quality(p.item)}">
										${icon(p.item, 32)}
										<span class="lh-item">
											<span class="wb-name">${itemLink(p.item, ids, esc)}</span>
											<small
												>${esc(when(p.tradedAt))} · lo apuntó el addon de ${esc(p.toldBy)}</small
											>
										</span>
										<span class="lh-hands"
											>${who(p.from)} se lo pasó a
											${p.to ? who(p.to) : 'otra persona'}${
												p.already
													? `. A ${who(p.to)} ya le consta esa noche: solo se quita a ${who(p.from)}`
													: p.to
														? ''
														: ': no sabe a quién o no está en la web. Solo se le quita'
											}</span
										>
										<span class="lh-pass-buttons">
											<button type="button" data-pass="${esc(p.id)}" data-action="confirmar">
												Confirmar
											</button>
											<button
												type="button"
												class="secondary"
												data-pass="${esc(p.id)}"
												data-action="descartar"
											>
												Descartar
											</button>
										</span>
									</li>`,
							)
							.join('')}
					</ul>
				</section>`
			: '';

	// Where the 10-player loot went: a strip to jump to it, and the way back once inside.
	const sideNote = () => {
		const inside = state.raid === sideRaid;
		const n = !state.raid && visible(sideRaid).length;
		return inside || n
			? /* HTML */ `<p class="lh-side">
					<span
						><strong>${sideRaid}, raid de 10.</strong> ${
							inside
								? 'Este botín no cuenta para el council.'
								: `${n} ${n === 1 ? 'objeto va' : 'objetos van'} aparte y no ${n === 1 ? 'cuenta' : 'cuentan'} para el council.`
						}</span
					>
					<button type="button" class="secondary" data-side="${inside ? '' : esc(sideRaid)}">
						${inside ? 'Volver a las de 20 y 40' : 'Ver la raid de 10'}
					</button>
				</p>`
			: '';
	};

	const render = () => {
		const list = visible();
		host.innerHTML = /* HTML */ `<div class="lh">
			${passesView()}
			<div class="lh-tools">
				<div class="wb-views" role="group" aria-label="Cómo ver el historial">
					<button
						type="button"
						class="${state.view === 'night' ? '' : 'secondary'}"
						data-view="night"
						aria-pressed="${state.view === 'night'}"
					>
						Por noche
					</button>
					<button
						type="button"
						class="${state.view === 'player' ? '' : 'secondary'}"
						data-view="player"
						aria-pressed="${state.view === 'player'}"
					>
						Por jugador
					</button>
				</div>
				<input
					type="search"
					data-q
					placeholder="Buscar jugador u objeto…"
					value="${esc(state.q)}"
					aria-label="Buscar jugador u objeto"
				/>
				<select data-raid aria-label="Raid">
					<option value="">Todas (raids de 20 y 40)</option>
					${raidsIn.map((r) => `<option value="${esc(r)}" ${r === state.raid ? 'selected' : ''}>${esc(r)}${r === sideRaid ? ' (raid de 10, aparte)' : ''}</option>`).join('')}
				</select>
			</div>
			${sideNote()}
			${
				list.length
					? state.view === 'night'
						? nightView(list)
						: playerView(list)
					: `<p class="lh-empty">${rows.length ? 'Nada coincide con la búsqueda.' : 'Aún no hay botín repartido. Sube el historial del RC Loot Council o reparte desde arriba.'}</p>`
			}
		</div>`;
		loadTooltips();
		host
			.querySelectorAll('[data-answers]')
			.forEach(
				(el) => (el.ontoggle = () => opened[el.open ? 'add' : 'delete'](el.dataset.answers)),
			);
		host
			.querySelectorAll('[data-view]')
			.forEach((b) => (b.onclick = () => ((state.view = b.dataset.view), render())));
		const side = host.querySelector('[data-side]');
		if (side) side.onclick = () => ((state.raid = side.dataset.side), render());
		const q = host.querySelector('[data-q]');
		q.oninput = () => {
			state.q = q.value;
			const pos = q.selectionStart;
			render();
			const again = host.querySelector('[data-q]');
			again.focus();
			again.setSelectionRange(pos, pos);
		};
		host.querySelector('[data-raid]').onchange = (e) => ((state.raid = e.target.value), render());
	};
	host.onchange = async (e) => {
		const hand = e.target.closest('[data-hand]');
		const select = hand || e.target.closest('[data-type]');
		if (!select) return;
		if (hand) {
			if (!hand.value) return;
			const row = rows.find((r) => r.id === hand.dataset.hand),
				to = hand.selectedOptions[0].textContent;
			if (!confirm(`¿Pasar «${row.data.item}» de ${row.data.recipientName} a ${to}?`)) {
				hand.value = '';
				return;
			}
			hand.disabled = true;
			try {
				await api('/api/loot/' + row.id + '/pasar', 'POST', { characterId: hand.value });
				toast(`${row.data.item}: ahora consta como de ${to}`);
				await onChange();
			} catch (error) {
				hand.disabled = false;
				toast(error.message);
			}
			return;
		}
		select.disabled = true;
		try {
			await api('/api/loot/' + select.dataset.type + '/type', 'POST', {
				requestType: select.value,
			});
			toast('Tipo cambiado');
			await onChange();
		} catch (error) {
			select.disabled = false;
			toast(error.message);
		}
	};
	host.onclick = async (e) => {
		const pass = e.target.closest('[data-pass]');
		if (pass) {
			const p = passes.find((x) => x.id === pass.dataset.pass),
				buttons = [...pass.parentElement.querySelectorAll('button')];
			buttons.forEach((b) => (b.disabled = true));
			try {
				await api('/api/loot/pases/' + p.id, 'POST', { action: pass.dataset.action });
				toast(
					pass.dataset.action === 'confirmar'
						? p.to
							? `${p.item}: ahora consta como de ${p.to}`
							: `${p.item}: ya no consta como de ${p.from}`
						: 'Descartado: el historial no cambia',
				);
				await onChange();
			} catch (error) {
				buttons.forEach((b) => (b.disabled = false));
				toast(error.message);
			}
			return;
		}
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
				toast('Entrega borrada');
			} else {
				const reason = prompt('¿Por qué se anula? La entrega seguirá en el historial, tachada:');
				if (reason === null) return;
				button.disabled = true;
				await api('/api/loot/' + voidButton.dataset.void + '/void', 'POST', { reason });
			}
			await onChange();
		} catch (error) {
			button.disabled = false;
			toast(error.message);
		}
	};
	render();
}
