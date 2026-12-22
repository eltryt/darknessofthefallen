import { loadItemNames, itemKey, itemLink, wowheadItemUrl, loadTooltips } from './wowhead.js';
import { windowNotice, ownRequests } from './wishlist-rules-ui.js';
import {
	wishMarks,
	wishLabel,
	isWanted,
	wishClass,
	fitsBothHands,
	handOf,
	hasBothHands,
	isOneHanded,
	mainWish,
} from './wish-states.js';
import {
	loadRaidCatalog,
	itemIconUrl as iconUrl,
	bossPortrait as portrait,
} from './raid-catalog.js';

// One wishlist per character. Every raid of the game, its bosses as portraits and, for
// the boss you open, its loot as a grid of icons: click one to mark it as BiS, Mejora
// mayor or Mejora menor with a priority and notes for the officers. The loot tables
// come from public/catalog/raids.json (scripts/build-forever-raids.mjs): WoW Forever's
// phase 1 raids, Guarida de Onyxia, Cima Hyjal and Cavernas del Túmulo.
const filters = [
	['all', 'Todo'],
	['marked', 'Marcados'],
	['BiS', 'Solo BiS'],
];
const PRIORITIES = [1, 2, 3, 4, 5];
// Which raid, boss and item were open: saving reloads the section, and it reopens here.
const memory = { raid: null, boss: null, item: null, hand: 'main_hand', view: 'boss' };
// The «Mi lista» view: every marked item of the character, by equipment slot in the
// paperdoll's order, so nobody has to open each boss to see what they asked for.
const SLOTS = [
	['head', 'Cabeza'],
	['neck', 'Cuello'],
	['shoulders', 'Hombros'],
	['back', 'Espalda'],
	['chest', 'Pecho'],
	['wrist', 'Muñecas'],
	['hands', 'Manos'],
	['waist', 'Cintura'],
	['legs', 'Piernas'],
	['feet', 'Pies'],
	['finger', 'Anillos'],
	['trinket', 'Abalorios'],
	['main_hand', 'Mano principal y dos manos'],
	['off_hand', 'Mano secundaria'],
	['ranged', 'A distancia y reliquias'],
	['other', 'Fichas, libros y otros'],
];
const HANDS = [
	['main_hand', 'Mano principal'],
	['off_hand', 'Mano secundaria'],
];
// Tier tokens carry no slot in the loot tables: their icon tells which piece they are.
const TOKEN_ICONS = [
	['inv_helmet', 'head'],
	['inv_shoulder', 'shoulders'],
	['inv_chest', 'chest'],
	['inv_boots', 'feet'],
	['inv_gauntlets', 'hands'],
	['inv_pants', 'legs'],
	['inv_belt', 'waist'],
	['inv_bracer', 'wrist'],
];
export function slotOf(item) {
	const slot = String(item?.slot || '').replace(/\d+$/, '');
	if (SLOTS.some(([id]) => id === slot)) return slot;
	if (/arrojadiza/i.test(item?.type || '')) return 'ranged';
	const icon = String(item?.icon || '');
	return TOKEN_ICONS.find(([prefix]) => icon.startsWith(prefix))?.[1] || 'other';
}
function savedRaid() {
	try {
		return localStorage.getItem('wishlist-raid-id');
	} catch {
		return null;
	}
}
function rememberRaid(id) {
	try {
		localStorage.setItem('wishlist-raid-id', id);
	} catch {
		/* storage unavailable */
	}
}

export async function mountWishlist(host, character, refresh, ctx) {
	const { api, esc, toast, data } = ctx;
	if (!character) {
		host.innerHTML =
			'<div class="hub-empty"><h2>Elige o registra un personaje</h2><p>La wishlist se guarda por personaje.</p><a class="button" href="#personajes">Añadir personaje</a></div>';
		return;
	}
	const [catalog, allWishes, itemIds, win, requests] = await Promise.all([
		loadRaidCatalog(),
		api('/api/wishlists'),
		loadItemNames(),
		api('/api/wishlist-window').catch(() => ({ state: 'free' })),
		api('/api/wishlist-requests').catch(() => []),
	]);
	if (!host.isConnected) return;
	// After the tier deadline only removals and notes are direct; the rest is a request.
	const locked = win.state === 'closed';
	const raids = catalog.raids;
	const wishes = allWishes.filter(
		(w) => w.data.characterId === character.id && isWanted(w.data.status),
	);

	// Each wish finds its item in the catalogue by name; the boss it was saved under wins
	// when an item drops from several bosses. Wishes for items outside the catalogue are
	// listed apart.
	const bossesByItem = new Map();
	for (const raid of raids)
		for (const boss of raid.bosses)
			for (const item of boss.items) {
				const key = itemKey(item.name);
				if (!bossesByItem.has(key)) bossesByItem.set(key, []);
				bossesByItem.get(key).push({ raid, boss, item });
			}
	const wishByItem = new Map();
	const others = [];
	for (const w of wishes) {
		const key = itemKey(w.data.item);
		if (!bossesByItem.has(key)) others.push(w);
		else if (wishByItem.has(key)) wishByItem.get(key).push(w);
		else wishByItem.set(key, [w]);
	}
	const wishesOf = (item) => wishByItem.get(itemKey(item.name)) || [];
	const wishOf = (item) => mainWish(wishesOf(item));
	// One-handed weapons are marked hand by hand; everything else has a single mark.
	const byHand = (item) =>
		fitsBothHands(item, character.class) || (isOneHanded(item) && hasBothHands(wishesOf(item)));
	const wishIn = (item, hand) => wishesOf(item).find((w) => handOf(w.data) === hand);
	const editedWish = (item) => (byHand(item) ? wishIn(item, state.hand) : wishOf(item));
	// The hand an item opens on: the one already marked, or the main one.
	const firstHand = (item) => {
		const w = item && wishOf(item);
		return w && byHand(item) ? handOf(w.data) : 'main_hand';
	};
	const homeOf = (w) => {
		const places = bossesByItem.get(itemKey(w.data.item)) || [];
		return places.find((p) => itemKey(p.boss.name) === itemKey(w.data.boss)) || places[0];
	};
	const markedIn = (boss) => boss.items.filter((i) => wishOf(i)).length;
	const raidMarks = (raid) =>
		wishes.filter((w) => wishByItem.has(itemKey(w.data.item)) && homeOf(w)?.raid === raid).length;

	// Open the raid you were on, else the raid the guild is progressing, else the first.
	const progressRaid = raids.find((r) =>
		(data.progress || []).some((p) =>
			p.bosses?.some((b) => r.bosses.some((x) => itemKey(x.name) === itemKey(b.name))),
		),
	);
	const state = {
		raid:
			[memory.raid, savedRaid()].find((id) => raids.some((r) => r.id === id)) ||
			progressRaid?.id ||
			raids[0].id,
		boss: memory.boss,
		item: memory.item,
		hand: memory.hand,
		filter: 'all',
		view: memory.view,
		query: '',
		draft: null,
	};
	// Every item of every raid, for the search box.
	const fold = (text) =>
		String(text || '')
			.normalize('NFD')
			.replace(/[\u0300-\u036f]/g, '')
			.toLowerCase();
	// What people type for each slot: «anillo» finds Dedo, «capa» finds Espalda…
	const slotAliases = {
		dedo: 'anillo',
		espalda: 'capa',
		cuello: 'collar amuleto',
		alhaja: 'abalorio trinket',
		cabeza: 'casco yelmo',
		hombro: 'hombreras',
		manos: 'guantes',
		cintura: 'cinturon',
		pies: 'botas',
		piernas: 'pantalones',
		muneca: 'brazales',
		pecho: 'pechera',
		'mano izquierda': 'escudo',
	};
	const kindWords = (type) => {
		const text = fold(type);
		return [
			text,
			...Object.entries(slotAliases)
				.filter(([k]) => text.includes(k))
				.map(([, v]) => v),
		].join(' ');
	};
	const everyItem = raids.flatMap((raid) =>
		raid.bosses.flatMap((boss) =>
			boss.items.map((item) => ({
				raid,
				boss,
				item,
				key: fold(item.name),
				kind: kindWords(item.type),
			})),
		),
	);
	const currentRaid = () => raids.find((r) => r.id === state.raid);
	const currentBoss = () => currentRaid().bosses.find((b) => b.id === state.boss);
	const currentItem = () => currentBoss()?.items.find((i) => i.id === state.item);
	const shows = (item) => {
		const w = wishOf(item);
		if (state.filter === 'marked') return Boolean(w);
		if (state.filter === 'BiS') return wishesOf(item).some((x) => x.data.status === 'BiS');
		return true;
	};
	function newDraft(item) {
		const w = item && editedWish(item);
		return w
			? {
					status: wishLabel(w.data.status),
					priority: Number(w.data.priority) || 3,
					notes: w.data.notes || '',
				}
			: { status: '', priority: 3, notes: '' };
	}

	function raidPicker() {
		return `<div class="raid-picker" role="tablist" aria-label="Raids">${raids
			.map((r) => {
				const marks = raidMarks(r);
				return `<button type="button" role="tab" class="raid-pick" data-raid="${esc(r.id)}" aria-selected="${r.id === state.raid}"><strong>${esc(r.name)}</strong><small>${r.size} jugadores · ${r.bosses.length} ${r.bosses.length === 1 ? 'jefe' : 'jefes'}</small>${marks ? `<span class="raid-pick-count" title="Objetos marcados">${marks}</span>` : ''}</button>`;
			})
			.join('')}</div>`;
	}

	function bossRoster(raid) {
		const bosses = raid.bosses.filter((b) => state.filter === 'all' || b.items.some(shows));
		if (!bosses.length)
			return '<p class="muted wish-none">Nada marcado en esta raid con este filtro.</p>';
		return `<ol class="boss-roster">${bosses
			.map((b) => {
				const marks = markedIn(b);
				const open = b.id === state.boss;
				return `<li><button type="button" class="boss-pick${open ? ' is-open' : ''}${marks ? ' has-marks' : ''}" data-boss="${esc(b.id)}" aria-expanded="${open}" aria-controls="loot-panel"><span class="boss-portrait">${portrait(b, esc)}${marks ? `<span class="boss-marks" title="${marks} marcados">${marks}</span>` : ''}</span><strong>${esc(b.name)}</strong><small>${b.items.length} objetos</small></button></li>`;
			})
			.join('')}</ol>`;
	}

	function itemTile(item) {
		const w = wishOf(item);
		const selected = item.id === state.item;
		const mark = w && wishMarks.find(([v]) => v === wishLabel(w.data.status));
		const both = hasBothHands(wishesOf(item)) ? ' ×2' : '';
		return `<li><a href="${wowheadItemUrl(item.id)}" class="loot-item quality-${esc(item.quality)}${w ? ' is-marked ' + wishClass(w.data.status) : ''}${selected ? ' is-selected' : ''}${w?.data.obtained ? ' is-obtained' : ''}" data-item="${item.id}" role="button" aria-pressed="${selected}"><span class="loot-icon"><img src="${iconUrl(item.icon)}" alt="" width="56" height="56" loading="lazy" decoding="async">${mark ? `<span class="loot-mark" title="${esc(mark[1])}${both ? ', en las dos manos' : ''}">${mark[2]}${both}</span>` : ''}${w ? `<span class="loot-prio" title="Prioridad ${Number(w.data.priority)}">${Number(w.data.priority)}</span>` : ''}</span><span class="loot-name">${esc(item.name)}</span></a></li>`;
	}

	function handPicker(item) {
		return `<fieldset class="mark-pick hand-pick"><legend>¿Para qué mano? <small>puedes marcar las dos</small></legend><div>${HANDS.map(
			([hand, label]) => {
				const w = wishIn(item, hand);
				return `<button type="button" data-hand="${hand}" aria-pressed="${state.hand === hand}">${label}<small>${w ? `${esc(wishLabel(w.data.status))}${w.data.obtained ? ' · conseguido' : ''}` : 'Sin marcar'}</small></button>`;
			},
		).join('')}</div></fieldset>`;
	}

	function editor(boss) {
		const item = currentItem();
		if (!item)
			return `<div class="loot-editor-empty"><span class="boss-portrait is-small">${portrait(boss, esc)}</span><p><strong>Elige un objeto</strong>Haz clic en un icono para marcarlo como BiS o mejora, darle prioridad y dejar una nota a los oficiales.</p></div>`;
		const w = editedWish(item);
		const d = state.draft;
		return `<form class="loot-editor-form" data-editor>
			<div class="loot-editor-head quality-${esc(item.quality)}"><span class="loot-icon is-big"><img src="${iconUrl(item.icon)}" alt="" width="56" height="56"></span><div><strong>${itemLink(item.name, new Map([[itemKey(item.name), item.id]]), esc)}</strong><small>${esc(item.type || 'Ficha u objeto de misión')}</small>${w?.data.obtained ? '<span class="pill">Conseguido</span>' : ''}</div></div>
			${byHand(item) ? handPicker(item) : ''}
			<fieldset class="mark-pick"><legend>¿Qué es para ti?</legend><div>${wishMarks
				.map(
					([value, label, sign]) =>
						`<button type="button" class="${wishClass(value)}" data-mark="${esc(value)}" aria-pressed="${d.status === value}"><span aria-hidden="true">${sign}</span>${label}</button>`,
				)
				.join('')}</div></fieldset>
			<fieldset class="prio-pick"><legend>Prioridad <small>1 es lo que más quieres</small></legend><div>${PRIORITIES.map(
				(n) =>
					`<button type="button" data-prio="${n}" aria-pressed="${d.priority === n}" aria-label="Prioridad ${n}">${n}</button>`,
			).join('')}</div></fieldset>
			<label class="loot-notes">Notas para los oficiales<textarea name="notes" maxlength="1000" rows="3" placeholder="Por qué lo necesitas, qué te sustituye, si es para otra especialización…">${esc(d.notes)}</textarea></label>
			${w ? `<label class="armory-check"><input type="checkbox" data-obtained ${w.data.obtained ? 'checked' : ''}>Ya lo tengo</label>` : ''}
			<div class="loot-editor-actions"><button type="submit" ${d.status ? '' : 'disabled'}>${w ? (locked ? 'Pedir el cambio' : 'Guardar cambios') : locked ? 'Pedir que lo añadan' : 'Añadir a mi wishlist'}</button>${w ? '<button type="button" class="secondary" data-remove>Quitar</button>' : ''}</div>
			${d.status ? '' : '<p class="muted loot-hint">Elige BiS, Mejora mayor o Mejora menor para guardarlo.</p>'}
		</form>`;
	}

	function lootPanel(raid) {
		const boss = currentBoss();
		if (!boss) return '';
		const items = boss.items.filter(shows);
		return `<section class="loot-panel" id="loot-panel" aria-label="Botín de ${esc(boss.name)}">
			<header><span class="boss-portrait is-small">${portrait(boss, esc)}</span><div><h3>${esc(boss.name)}</h3><small>${esc(raid.name)} · ${boss.items.length} objetos · ${markedIn(boss)} marcados</small></div><button type="button" class="loot-close" data-close aria-label="Cerrar el botín de ${esc(boss.name)}">✕</button></header>
			<div class="loot-layout">
				${items.length ? `<ul class="loot-grid">${items.map(itemTile).join('')}</ul>` : '<p class="muted wish-none">Nada de este jefe con este filtro.</p>'}
				<aside class="loot-editor">${editor(boss)}</aside>
			</div>
		</section>`;
	}

	function searchHits() {
		const words = fold(state.query).split(/\s+/).filter(Boolean);
		if (!words.length || state.query.trim().length < 2) return [];
		// Name first, then the type (Espada, Dedo, Placas…) so «espada» or «anillo» also work.
		const byName = everyItem.filter((hit) => words.every((w) => hit.key.includes(w)));
		const byType = everyItem.filter(
			(hit) =>
				!byName.includes(hit) && words.every((w) => hit.key.includes(w) || hit.kind.includes(w)),
		);
		return [...byName, ...byType].slice(0, 20);
	}
	function searchResults() {
		const q = state.query.trim();
		if (q.length < 2) return '';
		const hits = searchHits();
		if (!hits.length) return `<li class="wish-hit-none">Ningún objeto con «${esc(q)}».</li>`;
		return hits
			.map(({ raid, boss, item }) => {
				const w = wishOf(item);
				return `<li><button type="button" class="wish-hit quality-${esc(item.quality)}" data-hit="${everyItem.findIndex((h) => h.item === item && h.boss === boss)}"><img src="${iconUrl(item.icon)}" alt="" width="36" height="36" loading="lazy" decoding="async"><span><strong>${esc(item.name)}</strong><small>${esc(boss.name)} · ${esc(raid.name)}${item.type ? ' · ' + esc(item.type) : ''}</small></span>${w ? `<span class="pill ${wishClass(w.data.status)}">${esc(wishLabel(w.data.status))}</span>` : ''}</button></li>`;
			})
			.join('');
	}
	function searchBox() {
		return `<div class="wish-search" role="search">
			<label for="wish-q" class="visually-hidden">Buscar un objeto</label>
			<input id="wish-q" type="search" placeholder="Buscar un objeto por su nombre…" autocomplete="off" spellcheck="false" value="${esc(state.query)}" aria-controls="wish-hits">
			<ul id="wish-hits" class="wish-hits" aria-live="polite">${searchResults()}</ul>
		</div>`;
	}

	function othersList() {
		if (!others.length) return '';
		return `<section class="card wish-others"><h3>Otros objetos de tu wishlist</h3><p class="muted">No están en las tablas de botín de las raids.</p><ul>${others
			.map(
				(w) =>
					`<li><strong>${itemLink(w.data.item, itemIds, esc)}</strong><small>${esc([w.data.boss, w.data.raid].filter(Boolean).join(' · '))}</small><span class="pill ${wishClass(w.data.status)}">${esc(wishLabel(w.data.status))} · ${Number(w.data.priority)}</span><button type="button" class="secondary" data-remove-other="${esc(w.id)}">Quitar</button></li>`,
			)
			.join('')}</ul></section>`;
	}

	// Every wish of the character, grouped by slot: BiS first, then by priority; what is
	// already obtained goes last in its slot.
	function slotList() {
		if (!wishes.length)
			return '<p class="muted wish-none">Aún no has marcado nada. Abre un jefe en «Por jefe» y haz clic en el botín que quieras.</p>';
		const rank = (w) => [
			w.data.obtained ? 1 : 0,
			w.data.status === 'BiS' ? 0 : 1,
			Number(w.data.priority) || 9,
		];
		const byRank = (a, b) => {
			const x = rank(a.w),
				y = rank(b.w);
			return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
		};
		const groups = new Map(SLOTS.map(([id]) => [id, []]));
		for (const w of wishes) {
			const home = wishByItem.has(itemKey(w.data.item)) ? homeOf(w) : null;
			const slot = !home ? 'other' : isOneHanded(home.item) ? handOf(w.data) : slotOf(home.item);
			groups.get(slot).push({ w, home });
		}
		const got = wishes.filter((w) => w.data.obtained).length;
		const row = ({ w, home }) => {
			const item = home?.item;
			const where = home
				? `${home.boss.name} · ${home.raid.name}`
				: [w.data.boss, w.data.raid].filter(Boolean).join(' · ');
			const icon = item
				? `<img src="${iconUrl(item.icon)}" alt="" width="36" height="36" loading="lazy" decoding="async">`
				: '<span class="slot-noicon" aria-hidden="true">?</span>';
			const name = item
				? `<a href="${wowheadItemUrl(item.id)}">${esc(item.name)}</a>`
				: itemLink(w.data.item, itemIds, esc);
			const open = home
				? `<button type="button" class="secondary slot-open" data-open-wish="${esc(w.id)}">Ver</button>`
				: '';
			return `<li class="slot-row quality-${esc(item?.quality || 'common')}${w.data.obtained ? ' is-obtained' : ''}">${icon}<span class="slot-what"><strong>${name}</strong><small>${esc(where)}</small></span><span class="pill ${wishClass(w.data.status)}">${esc(wishLabel(w.data.status))} · ${Number(w.data.priority)}</span><label class="slot-got" title="Márcalo cuando ya lo tengas"><input type="checkbox" data-got="${esc(w.id)}" ${w.data.obtained ? 'checked' : ''}><span>Conseguido</span></label>${open}</li>`;
		};
		return `<p class="slot-summary"><strong>${wishes.length}</strong> marcados · <strong>${got}</strong> conseguidos · <strong>${wishes.length - got}</strong> por conseguir</p>
			<div class="slot-groups">${SLOTS.filter(([id]) => groups.get(id).length)
				.map(([id, label]) => {
					const list = groups.get(id).sort(byRank);
					const done = list.filter((x) => x.w.data.obtained).length;
					return `<section class="slot-group" aria-label="${esc(label)}"><h3>${esc(label)}<small>${done}/${list.length}</small></h3><ul>${list.map(row).join('')}</ul></section>`;
				})
				.join('')}</div>`;
	}
	function viewSwitch() {
		const views = [
			['boss', 'Por jefe'],
			['slots', `Mi lista por ranura (${wishes.length})`],
		];
		return `<div class="wish-views" role="tablist" aria-label="Cómo ver la wishlist">${views
			.map(
				([id, label]) =>
					`<button type="button" role="tab" data-view="${id}" aria-selected="${state.view === id}">${label}</button>`,
			)
			.join('')}</div>`;
	}

	function render() {
		const raid = currentRaid();
		const bis = wishes.filter((w) => w.data.status === 'BiS').length;
		const upgrades = wishes.length - bis;
		host.innerHTML = /* HTML */ `<div class="wishlist-heading">
				<div>
					<span class="eyebrow">Wishlist y BiS de ${esc(character.name)}</span>
					<h2>¿Qué quieres de cada jefe?</h2>
					<p>
						Elige una raid, abre un jefe y haz clic en el botín que quieras. Es tu prioridad
						personal para el consejo, no una asignación de botín.
					</p>
				</div>
				<dl class="wish-counts">
					<div>
						<dt>BiS</dt>
						<dd>${bis}</dd>
					</div>
					<div>
						<dt>Mejoras</dt>
						<dd>${upgrades}</dd>
					</div>
				</dl>
			</div>
			${windowNotice(win, esc)}${ownRequests(requests, character, esc)} ${searchBox()}
			${viewSwitch()}
			${
				state.view === 'slots'
					? slotList()
					: `${raidPicker()}
					<div class="wish-filters" role="group" aria-label="Filtrar objetos">
						${filters
							.map(
								([id, label]) =>
									`<button type="button" class="chip" data-filter="${id}" aria-pressed="${state.filter === id}">${label}</button>`,
							)
							.join('')}
					</div>
					${bossRoster(raid)} ${lootPanel(raid)} ${othersList()}`
			}
			<details class="catalog-note">
				<summary>¿De dónde sale el botín de cada jefe?</summary>
				<p>
					De las tablas de botín de la fase 1 de WoW Forever publicadas por Method, contrastadas con
					las guías de Wowhead Forever. Los objetos que Forever recupera de Classic salen con su
					nombre en español; los nuevos aún no tienen nombre en español y salen en inglés. Blizzard
					va retocando el botín: si algo no cuadra, avisa a un oficial.
				</p>
			</details>`;
		bind();
		loadTooltips();
	}

	function renderEditor() {
		const aside = host.querySelector('.loot-editor');
		const boss = currentBoss();
		if (!aside || !boss) return render();
		aside.innerHTML = editor(boss);
		bindEditor();
	}
	function select(patch) {
		Object.assign(state, patch);
		Object.assign(memory, {
			raid: state.raid,
			boss: state.boss,
			item: state.item,
			hand: state.hand,
			view: state.view,
		});
	}
	// Open an item in the boss view, with its editor ready.
	function openItem(raid, boss, item, hand = firstHand(item)) {
		select({ view: 'boss', raid: raid.id, boss: boss.id, item: item.id, hand });
		rememberRaid(state.raid);
		if (!shows(item)) state.filter = 'all';
		state.query = '';
		state.draft = newDraft(item);
		render();
		host.querySelector('#loot-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	// Outside the deadline the change goes to the loot officers with a short reason.
	const ask = async (value) => {
		const reason = prompt(
			'El plazo de la wishlist está cerrado. Cuéntale al oficial de loot por qué necesitas este cambio:',
		);
		if (reason === null) return false;
		await api('/api/wishlist-requests', 'POST', { ...value, reason });
		toast('Petición enviada: la revisará un oficial de loot');
		return true;
	};
	async function run(task, message) {
		try {
			const done = await task();
			if (done === false) return;
			if (message) toast(message);
			await refresh();
		} catch (error) {
			toast(error.message);
		}
	}
	async function save() {
		const item = currentItem(),
			boss = currentBoss(),
			raid = currentRaid(),
			d = state.draft;
		const w = editedWish(item);
		if (!w) {
			const entry = {
				characterId: character.id,
				item: item.name,
				raid: raid.name,
				boss: boss.name,
				slot: byHand(item) ? state.hand : item.slot || '',
				status: d.status,
				priority: d.priority,
				notes: d.notes,
			};
			return locked
				? ask({ kind: 'add', ...entry })
				: api('/api/wishlists', 'POST', entry).then(() => toast('Añadido a tu wishlist'));
		}
		const path = '/api/wishlists/' + encodeURIComponent(w.id);
		const changes = {};
		if (d.status !== w.data.status) changes.status = d.status;
		if (d.priority !== Number(w.data.priority)) changes.priority = d.priority;
		if (d.notes !== (w.data.notes || '')) await api(path, 'PATCH', { notes: d.notes });
		if (!Object.keys(changes).length) return toast('Guardado');
		if (locked) return ask({ kind: 'change', wishlistId: w.id, ...changes });
		await api(path, 'PATCH', changes);
		toast('Guardado');
	}

	function bindEditor() {
		const form = host.querySelector('[data-editor]');
		if (!form) return;
		const keepNotes = () => (state.draft.notes = form.elements.notes.value);
		form.querySelectorAll('[data-hand]').forEach(
			(b) =>
				(b.onclick = () => {
					keepNotes();
					const item = currentItem();
					const unsaved = !editedWish(item);
					select({ hand: b.dataset.hand });
					// Picking the mark first and the hand after must not lose the mark.
					if (!unsaved || editedWish(item)) state.draft = newDraft(item);
					renderEditor();
				}),
		);
		form.querySelectorAll('[data-mark]').forEach(
			(b) =>
				(b.onclick = () => {
					keepNotes();
					state.draft.status = b.dataset.mark;
					if (b.dataset.mark === 'BiS' && !editedWish(currentItem())) state.draft.priority = 1;
					renderEditor();
				}),
		);
		form.querySelectorAll('[data-prio]').forEach(
			(b) =>
				(b.onclick = () => {
					keepNotes();
					state.draft.priority = Number(b.dataset.prio);
					renderEditor();
				}),
		);
		form.onsubmit = (e) => {
			e.preventDefault();
			keepNotes();
			form.querySelector('[type=submit]').disabled = true;
			void run(save);
		};
		const w = editedWish(currentItem());
		const obtained = form.querySelector('[data-obtained]');
		if (obtained && w)
			obtained.onchange = () =>
				void run(() =>
					api('/api/wishlists/' + encodeURIComponent(w.id), 'PATCH', {
						obtained: obtained.checked,
					}),
				);
		const remove = form.querySelector('[data-remove]');
		if (remove && w)
			remove.onclick = () => {
				if (confirm('¿Quitar este objeto de tu wishlist?'))
					void run(
						() => api('/api/wishlists/' + encodeURIComponent(w.id), 'DELETE', {}),
						'Objeto quitado',
					);
			};
	}

	function bindHits() {
		host.querySelectorAll('[data-hit]').forEach(
			(b) =>
				(b.onclick = () => {
					const hit = everyItem[Number(b.dataset.hit)];
					if (hit) openItem(hit.raid, hit.boss, hit.item);
				}),
		);
	}
	function bindSearch() {
		const input = host.querySelector('#wish-q');
		const list = host.querySelector('#wish-hits');
		if (!input || !list) return;
		input.oninput = () => {
			state.query = input.value;
			list.innerHTML = searchResults();
			bindHits();
		};
		input.onkeydown = (e) => {
			if (e.key === 'Escape' && input.value) {
				e.preventDefault();
				input.value = '';
				input.oninput();
			} else if (e.key === 'Enter') {
				e.preventDefault();
				list.querySelector('[data-hit]')?.click();
			}
		};
		bindHits();
	}

	function bind() {
		bindSearch();
		host.querySelectorAll('[data-view]').forEach(
			(b) =>
				(b.onclick = () => {
					select({ view: b.dataset.view });
					render();
				}),
		);
		host.querySelectorAll('[data-open-wish]').forEach(
			(b) =>
				(b.onclick = () => {
					const w = wishes.find((x) => x.id === b.dataset.openWish);
					const home = w && homeOf(w);
					if (home) openItem(home.raid, home.boss, home.item, handOf(w.data));
				}),
		);
		host.querySelectorAll('[data-got]').forEach(
			(box) =>
				(box.onchange = () =>
					void run(
						() =>
							api('/api/wishlists/' + encodeURIComponent(box.dataset.got), 'PATCH', {
								obtained: box.checked,
							}),
						box.checked ? 'Marcado como conseguido' : 'Marcado como pendiente',
					)),
		);
		host.querySelectorAll('[data-raid]').forEach(
			(b) =>
				(b.onclick = () => {
					select({ raid: b.dataset.raid, boss: null, item: null });
					rememberRaid(state.raid);
					render();
				}),
		);
		host.querySelectorAll('[data-filter]').forEach(
			(b) =>
				(b.onclick = () => {
					state.filter = b.dataset.filter;
					render();
				}),
		);
		host.querySelectorAll('[data-boss]').forEach(
			(b) =>
				(b.onclick = () => {
					const closing = state.boss === b.dataset.boss;
					select({ boss: closing ? null : b.dataset.boss, item: null });
					state.draft = null;
					render();
					if (!closing)
						host
							.querySelector('#loot-panel')
							?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
				}),
		);
		const close = host.querySelector('[data-close]');
		if (close)
			close.onclick = () => {
				select({ boss: null, item: null });
				render();
			};
		host.querySelectorAll('[data-item]').forEach(
			(a) =>
				(a.onclick = (e) => {
					e.preventDefault();
					const id = Number(a.dataset.item);
					select({ item: state.item === id ? null : id });
					select({ hand: firstHand(currentItem()) });
					state.draft = newDraft(currentItem());
					host.querySelectorAll('[data-item]').forEach((x) => {
						const on = Number(x.dataset.item) === state.item;
						x.classList.toggle('is-selected', on);
						x.setAttribute('aria-pressed', String(on));
					});
					renderEditor();
					if (matchMedia('(max-width: 760px)').matches && state.item)
						host
							.querySelector('.loot-editor')
							?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
				}),
		);
		host.querySelectorAll('[data-remove-other]').forEach(
			(b) =>
				(b.onclick = () => {
					if (confirm('¿Quitar este objeto de tu wishlist?'))
						void run(
							() =>
								api('/api/wishlists/' + encodeURIComponent(b.dataset.removeOther), 'DELETE', {}),
							'Objeto quitado',
						);
				}),
		);
		bindEditor();
	}

	if (!currentBoss()) select({ boss: null, item: null });
	state.draft = newDraft(currentItem());
	render();
}
