// «Inventario» in Mi perfil: what the DotFSync addon saved for each of your characters
// (gear, bags, bank, gold and professions), uploaded by the desktop program. Only the owner
// sees it: the server answers with the characters whose name matches yours.
import { wowheadItemUrl, loadTooltips } from './wowhead.js';
import { foreverIconUrl, foreverIconFallback } from './armory-catalog.js';

const QUALITY = ['poor', 'common', 'uncommon', 'rare', 'epic', 'legendary', 'artifact', 'heirloom'];
const QUALITY_FILTERS = [
	['all', 'Todas las calidades', -1],
	['epic', 'Épico o mejor', 4],
	['rare', 'Raro o mejor', 3],
	['uncommon', 'Poco común o mejor', 2],
];
const PLACES = [
	['bags', 'Bolsas'],
	['bank', 'Banco'],
	['gear', 'Equipo'],
];
const CLASS_NAMES = {
	WARRIOR: 'Guerrero',
	PALADIN: 'Paladín',
	HUNTER: 'Cazador',
	ROGUE: 'Pícaro',
	PRIEST: 'Sacerdote',
	SHAMAN: 'Chamán',
	MAGE: 'Mago',
	WARLOCK: 'Brujo',
	DRUID: 'Druida',
};

const CLASS_COLORS = {
	WARRIOR: '#c69b6d',
	PALADIN: '#f48cba',
	HUNTER: '#aad372',
	ROGUE: '#fff468',
	PRIEST: '#ffffff',
	SHAMAN: '#3d9bff',
	MAGE: '#3fc7eb',
	WARLOCK: '#8788ee',
	DRUID: '#ff7c0a',
};

const stamp = (seconds) => {
	if (!seconds) return 'nunca';
	const d = new Date(seconds * 1000),
		today = new Date();
	const time = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
	if (d.toDateString() === today.toDateString()) return `hoy, ${time}`;
	const yesterday = new Date(today);
	yesterday.setDate(today.getDate() - 1);
	if (d.toDateString() === yesterday.toDateString()) return `ayer, ${time}`;
	return `${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}, ${time}`;
};
export const goldParts = (copper) => ({
	gold: Math.floor(copper / 10000),
	silver: Math.floor((copper % 10000) / 100),
	copper: copper % 100,
});
// The game's icon when the addon saved it (a texture file id), else the name's initials.
// A failed Forever icon swaps to its retail copy through paperdoll.js's listener.
const iconHtml = (i, esc, size = 40) => {
	if (i.icon) {
		const key = `forever:${i.icon}`;
		return `<img src="${esc(foreverIconUrl(key))}" data-icon-fallback="${esc(foreverIconFallback(key))}" alt="" width="${size}" height="${size}" loading="lazy">`;
	}
	return esc(
		i.name
			.split(/\s+/)
			.map((w) => w[0])
			.join('')
			.slice(0, 2),
	);
};
const count = (list) => (list || []).reduce((n, i) => n + (i.count || 1), 0);
const avgItemLevel = (gear) => {
	const lv = (gear || []).filter((i) => i.ilvl && ![4, 19].includes(i.slot)).map((i) => i.ilvl);
	return lv.length ? Math.round(lv.reduce((a, b) => a + b, 0) / lv.length) : '—';
};

// Items of a place, filtered and sorted: best quality first, then name.
export function visibleItems(char, place, { query = '', minQuality = -1 } = {}) {
	const list = place === 'gear' ? char.gear : place === 'bank' ? char.bank || [] : char.bags;
	const q = query.trim().toLowerCase();
	return (list || [])
		.filter((i) => (i.quality ?? 1) >= minQuality && (!q || i.name.toLowerCase().includes(q)))
		.sort((a, b) =>
			place === 'gear'
				? (a.slot || 0) - (b.slot || 0)
				: (b.quality ?? 1) - (a.quality ?? 1) || a.name.localeCompare(b.name, 'es'),
		);
}

const when = (iso) =>
	iso
		? new Date(iso).toLocaleString('es-ES', {
				day: 'numeric',
				month: 'short',
				hour: '2-digit',
				minute: '2-digit',
			})
		: 'nunca';

// «Tu clave para el programa»: made here, shown once, pasted in DotFSync. It uploads only your
// characters and, for the ranks that read every wishlist, brings the wishlist into the game.
// `st` ({ key, fresh }) lives across re-renders of the page, so a key just made stays shown.
function mountKeyCard(card, ctx, st, canWishlist) {
	const { api, esc, toast } = ctx;
	const draw = () => {
		const { key, fresh } = st;
		card.innerHTML = `<h3>Tu clave para el programa DotFSync</h3>
			${
				fresh
					? `<p class="inv-key-once"><strong>Cópiala ahora: no se vuelve a enseñar.</strong> En el programa, pulsa «Clave…» y pégala.</p>
				<div class="inv-key-row"><input type="text" readonly value="${esc(fresh)}" aria-label="Tu clave" data-key-value><button type="button" class="button" data-key-copy>Copiar</button></div>`
					: key
						? `<p class="inv-muted">Creada el ${esc(when(key.createdAt))} · último uso: ${esc(when(key.lastUsedAt))}.</p>`
						: '<p class="inv-muted">Todavía no tienes clave. Genérala y pégala en el programa DotFSync para subir tus personajes.</p>'
			}
			<p class="inv-muted">${
				canWishlist
					? 'Con tu rango, el programa también baja la wishlist de la hermandad al addon: la verás en el juego.'
					: 'Solo sube tus personajes: los que no estén a tu nombre en Personajes se ignoran.'
			}</p>
			<div class="inv-key-actions">
				<button type="button" class="button ${key ? 'secondary' : ''}" data-key-new>${key ? 'Generar otra' : 'Generar clave'}</button>
				${key ? '<button type="button" class="button secondary" data-key-revoke>Anular</button>' : ''}
			</div>
			${key ? '<p class="inv-muted">Generar otra anula la anterior: tendrás que pegar la nueva en el programa.</p>' : ''}`;
		card.querySelector('[data-key-new]').onclick = async () => {
			const made = await api('/api/dotfsync/key', 'POST', {});
			st.key = { createdAt: made.createdAt, lastUsedAt: null };
			st.fresh = made.key;
			draw();
			card.querySelector('[data-key-value]')?.select();
		};
		const revoke = card.querySelector('[data-key-revoke]');
		if (revoke)
			revoke.onclick = async () => {
				if (
					!confirm(
						'¿Anular tu clave? El programa dejará de subir datos hasta que pegues una nueva.',
					)
				)
					return;
				await api('/api/dotfsync/key', 'DELETE');
				st.key = null;
				st.fresh = '';
				draw();
			};
		const copy = card.querySelector('[data-key-copy]');
		if (copy)
			copy.onclick = async () => {
				try {
					await navigator.clipboard.writeText(st.fresh);
					toast?.('Clave copiada.');
				} catch {
					card.querySelector('[data-key-value]').select();
				}
			};
	};
	draw();
}

export async function mountInventory(host, ctx) {
	const { api, esc } = ctx;
	const { characters, key, wishlist } = await api('/api/dotfsync');
	if (!characters.length) {
		host.innerHTML = `<div class="inv">
			<div class="empty-note inv-empty">
				<strong>Todavía no hay datos de tus personajes</strong>
				<p>Instala el addon <b>DotFSync</b> en el juego y abre el programa DotFSync con tu clave (abajo). Haz <code>/reload</code> en el juego y el programa lo sube solo. Aquí verás el equipo, las bolsas, el banco y el oro de cada personaje.</p>
				<p>Se enlazan por nombre: el personaje tiene que estar dado de alta en <a href="#personajes">Personajes</a> con el mismo nombre que en el juego.</p>
			</div>
			<section class="inv-card inv-key" data-key-card></section>
		</div>`;
		mountKeyCard(host.querySelector('[data-key-card]'), ctx, { key, fresh: '' }, wishlist);
		return;
	}
	const keyState = { key, fresh: '' };
	const state = { index: 0, place: 'bags', query: '', quality: 'all' };
	loadTooltips();

	const itemTile = (i) => {
		const quality = QUALITY[i.quality ?? 1] || 'common';
		const meta =
			i.slotName && state.place === 'gear'
				? `${i.slotName}${i.ilvl ? ` · nivel ${i.ilvl}` : ''}`
				: i.ilvl && (i.quality ?? 1) >= 2
					? `Nivel de objeto ${i.ilvl}`
					: '';
		return `<li><a class="inv-item quality-${quality}" href="${wowheadItemUrl(i.id)}" target="_blank" rel="noopener">
			<span class="inv-icon" aria-hidden="true">${iconHtml(i, esc)}${i.count > 1 ? `<b>${i.count}</b>` : ''}</span>
			<span class="inv-text"><strong>${esc(i.name)}</strong>${meta ? `<small>${esc(meta)}</small>` : ''}${
				i.count > 1 ? `<span class="visually-hidden">, ${i.count} unidades</span>` : ''
			}</span>
		</a></li>`;
	};

	function render() {
		const c = characters[state.index];
		const g = goldParts(c.copper || 0);
		const min = QUALITY_FILTERS.find(([k]) => k === state.quality)[2];
		const items = visibleItems(c, state.place, { query: state.query, minQuality: min });
		const totals = { bags: count(c.bags), bank: c.bank ? count(c.bank) : 0, gear: c.gear.length };
		const placeNote =
			state.place === 'bank'
				? c.bankAt
					? `El banco solo se lee con su ventana abierta en el juego: esta es la copia del ${stamp(c.bankAt)}.`
					: 'Todavía no se ha leído el banco de este personaje: visita a un banquero en el juego y haz /reload.'
				: state.place === 'gear'
					? 'Lo que llevaba puesto al capturarlo.'
					: `Bolsas al capturarlo, ${stamp(c.bagsAt || c.capturedAt)}.`;
		host.innerHTML = `<div class="inv">
			<header class="inv-head">
				<div>
					<h2>Inventario de tus personajes</h2>
					<p>Lo que lleva cada personaje, sus bolsas y su banco, tal como lo guardó DotFSync. Solo lo ves tú.</p>
				</div>
				<p class="inv-sent">Último envío: ${esc(
					new Date(c.receivedAt).toLocaleString('es-ES', {
						day: 'numeric',
						month: 'short',
						hour: '2-digit',
						minute: '2-digit',
					}),
				)}</p>
			</header>
			<div class="inv-chars" role="tablist" aria-label="Personaje">${characters
				.map(
					(
						ch,
						i,
					) => `<button type="button" role="tab" class="inv-char" data-class-color="${CLASS_COLORS[ch.class] || '#f1f3f8'}" aria-selected="${i === state.index}" data-char="${i}">
						<span class="inv-char-initial" aria-hidden="true">${esc(ch.name[0] || '?')}</span>
						<span><strong>${esc(ch.name)}</strong><small>${esc(ch.className || CLASS_NAMES[ch.class] || '')} ${ch.level} · ${esc(ch.realm)}</small></span>
					</button>`,
				)
				.join('')}</div>
			<dl class="inv-stats">
				<div><dt>Nivel</dt><dd>${c.level}</dd></div>
				<div><dt>Oro</dt><dd><span class="inv-gold">${g.gold.toLocaleString('es-ES')} o</span> <span class="inv-silver">${g.silver} p ${g.copper} c</span></dd></div>
				<div><dt>Nivel de objeto medio</dt><dd>${avgItemLevel(c.gear)}</dd></div>
				<div><dt>Capturado</dt><dd class="inv-small">${esc(stamp(c.capturedAt))}<small>Banco: ${esc(c.bankAt ? `leído ${stamp(c.bankAt)}` : 'sin leer')}</small></dd></div>
			</dl>
			<div class="inv-layout">
				<aside class="inv-side">
					<section class="inv-card">
						<h3>Profesiones</h3>
						${
							c.professions.length
								? c.professions
										.map(
											(p) => `<div class="inv-prof">
							<div><span>${esc(p.name)}</span><span>${p.rank} / ${p.max}</span></div>
							<meter min="0" max="${p.max || 1}" value="${p.rank}" aria-label="${esc(p.name)}: ${p.rank} de ${p.max}"></meter>
						</div>`,
										)
										.join('')
								: '<p class="inv-muted">Sin profesiones guardadas.</p>'
						}
					</section>
					<section class="inv-card">
						<h3>Equipo puesto</h3>
						<ul class="inv-gear">${c.gear
							.slice()
							.sort((a, b) => (a.slot || 0) - (b.slot || 0))
							.map(
								(i) =>
									`<li class="quality-${QUALITY[i.quality ?? 1] || 'common'}"><span>${esc(i.slotName || '')}</span>${i.icon ? `<span class="inv-gear-icon" aria-hidden="true">${iconHtml(i, esc, 22)}</span>` : ''}<a href="${wowheadItemUrl(i.id)}" target="_blank" rel="noopener">${esc(i.name)}</a><small>${i.ilvl || ''}</small></li>`,
							)
							.join('')}</ul>
					</section>
				</aside>
				<section class="inv-card inv-main">
					<div class="inv-tools">
						<div class="inv-places" role="tablist" aria-label="Dónde">${PLACES.map(
							([k, label]) =>
								`<button type="button" role="tab" aria-selected="${state.place === k}" data-place="${k}">${label} · ${totals[k]}</button>`,
						).join('')}</div>
						<input type="search" aria-label="Buscar objeto" placeholder="Buscar objeto…" value="${esc(state.query)}" data-query>
						<select aria-label="Calidad" data-quality>${QUALITY_FILTERS.map(
							([k, label]) =>
								`<option value="${k}"${state.quality === k ? ' selected' : ''}>${label}</option>`,
						).join('')}</select>
					</div>
					<p class="inv-muted">${esc(placeNote)}</p>
					${
						items.length
							? `<ul class="inv-items">${items.map(itemTile).join('')}</ul>`
							: `<p class="inv-none">${state.query || min > -1 ? 'Ningún objeto con ese filtro.' : 'Aquí no hay nada.'}</p>`
					}
				</section>
			</div>
			<section class="inv-card inv-key" data-key-card></section>
		</div>`;
		mountKeyCard(host.querySelector('[data-key-card]'), ctx, keyState, wishlist);
		// The site's CSP forbids style attributes; the CSSOM is allowed.
		host
			.querySelectorAll('[data-class-color]')
			.forEach((b) => b.style.setProperty('--class-color', b.dataset.classColor));
		host.querySelectorAll('[data-char]').forEach(
			(b) =>
				(b.onclick = () => {
					state.index = Number(b.dataset.char);
					render();
				}),
		);
		host.querySelectorAll('[data-place]').forEach(
			(b) =>
				(b.onclick = () => {
					state.place = b.dataset.place;
					render();
				}),
		);
		const search = host.querySelector('[data-query]');
		search.oninput = () => {
			state.query = search.value;
			const pos = search.selectionStart;
			render();
			const again = host.querySelector('[data-query]');
			again.focus();
			again.setSelectionRange(pos, pos);
		};
		host.querySelector('[data-quality]').onchange = (e) => {
			state.quality = e.target.value;
			render();
		};
	}
	render();
}
