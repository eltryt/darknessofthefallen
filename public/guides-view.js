import { loadRaidCatalog } from './raid-catalog.js';
import { bossBodies } from './boss-bodies.js';

// Guías de raid (/guias), only for raiders and up: the server checks the rank on every
// request, the text and the audio never sit in a public file (they live in the guild's
// database; the leader uploads them here with «Subir guías», from a file kept off the
// public repository). The index shows each raid's bosses as cards; ?jefe=<id> opens one
// guide: a banner with the boss, «En 30 segundos» by role, a map of the fight step by step,
// a card per ability with what each role does, «Antes del pull» and the sources.
const roleLabels = {
	all: 'Todos',
	tank: 'Tanques',
	healer: 'Healers',
	melee: 'Melee',
	ranged: 'Ranged',
};
const roleOrder = ['all', 'tank', 'healer', 'melee', 'ranged'];
const tokenLabels = {
	boss: 'Jefe',
	tank: 'Tanque',
	healer: 'Healers',
	melee: 'Melee',
	ranged: 'Ranged',
	add: 'Adds',
	mark: 'Hace daño',
	cone: 'Frontal',
	safe: 'Zona segura',
};
const kindLabels = {
	tank: 'Tanques',
	add: 'Adds',
	heal: 'Sanación',
	danger: 'Peligro',
	raid: 'Toda la raid',
};
// Line icons (24×24, stroke only), shared by the role bar, the map tokens and the cards.
const iconPaths = {
	all: 'M12 4v4M12 16v4M4 12h4M16 12h4M12 12h.01',
	tank: 'M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z',
	healer: 'M12 5v14M5 12h14',
	melee: 'M19 5 9 15M19 5h-4.5M19 5v4.5M7 13l4 4M5.5 18.5l2.5-2.5',
	ranged: 'M5 19 19 5M19 5h-5M19 5v5M5 19l.8-4M5 19l4-.8',
	add: 'M12 4a6 6 0 0 0-6 6v3l2 2v3h8v-3l2-2v-3a6 6 0 0 0-6-6zM9.5 11h.01M14.5 11h.01',
	heal: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
	danger: 'M12 4 3 20h18zM12 10v4M12 17h.01',
	raid: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2.2-5 5-5s5 2 5 5M11 19c0-3 2.2-5 5-5s5 2 5 5',
	play: 'M8 5v14l11-7z',
	pause: 'M8 5v14M16 5v14',
	lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',
	copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
	map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
	clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
};
const icon = (name, cls = 'gd-ico') =>
	`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPaths[name] || iconPaths.all}"/></svg>`;
const portrait = (npc) => `/assets/bosses/${npc}.webp`;
const hasBody = (npc) => bossBodies.includes(Number(npc));
const body = (npc) => (hasBody(npc) ? `/assets/bosses/full/${npc}.webp` : portrait(npc));
const two = (n) => String(n).padStart(2, '0');

export function createGuidesView({ $, api, esc, toast, me }) {
	const params = new URLSearchParams(location.search);

	async function render() {
		const root = $('#content');
		if (!me.user) {
			root.innerHTML = gate(
				'Entra con Discord',
				'Las guías de raid son solo para la hermandad. Entra con tu cuenta de Discord para verlas.',
				'<a class="button" href="/login">Entrar con Discord</a>',
			);
			return;
		}
		if (!me.permissions.includes('guides.read')) {
			root.innerHTML = gate(
				'Solo para raiders',
				'Las guías de raid son para los raiders de la hermandad. Si raideas con nosotros y no las ves, pídele a un oficial que revise tu rango.',
				'<a class="button" href="/perfil">Ir a mi perfil</a>',
			);
			return;
		}
		const id = params.get('jefe');
		if (id) await guidePage(root, id);
		else await indexPage(root);
	}

	function gate(title, text, action) {
		return `<section class="page-title gd-gate"><p class="eyebrow">Guías de raid</p><h1>${esc(title)}</h1><p>${esc(text)}</p>${action}</section>`;
	}

	async function indexPage(root) {
		const [{ raids, canManage }, catalog] = await Promise.all([
			api('/api/raid-guides'),
			loadRaidCatalog().catch(() => null),
		]);
		// Guides and «Pronto» cards in the catalog's boss order.
		const ordered = (raid) => {
			const fromCatalog = (catalog?.raids?.find((r) => r.id === raid.id)?.bosses || []).filter(
				(b) => b.name !== 'Bichos de la banda',
			);
			// By name, or by NPC when the guide spells it another way («Ravus y Darlissa»).
			const byName = new Map(raid.bosses.map((b) => [b.name, b]));
			const byNpc = new Map(raid.bosses.filter((b) => b.npc).map((b) => [b.npc, b]));
			const list = fromCatalog.map(
				(b) => byName.get(b.name) || (b.npc && byNpc.get(b.npc)) || { ...b, soon: true },
			);
			const listed = new Set(list.filter((b) => !b.soon));
			return [...list, ...raid.bosses.filter((b) => !listed.has(b))];
		};
		const total = raids.reduce((n, r) => n + r.bosses.length, 0),
			withAudio = raids.reduce((n, r) => n + r.bosses.filter((b) => b.audio).length, 0);
		const card = (raid, b, i) => {
			const n = two(b.order || i + 1);
			const figure =
				b.npc && (hasBody(b.npc) || b.portrait !== false)
					? `<img class="gd-card-body" src="${body(b.npc)}" alt="" loading="lazy" decoding="async">`
					: '';
			if (b.soon)
				return `<div class="gd-card is-soon gd-art-${esc(raid.id)}" aria-disabled="true">
					<span class="gd-card-num">${n}</span>${figure}
					<span class="gd-card-lock">${icon('lock')}</span>
					<span class="gd-card-text"><strong>${esc(b.name)}</strong><em>Guía en preparación</em></span>
				</div>`;
			return `<a class="gd-card gd-art-${esc(raid.id)}" href="/guias?jefe=${encodeURIComponent(b.id)}">
				<span class="gd-card-num">${n}</span>${figure}
				${b.audio ? `<span class="gd-card-audio" title="Con audio">${icon('play')}</span>` : ''}
				<span class="gd-card-text"><strong>${esc(b.name)}</strong><em>${esc(b.summary)}</em></span>
			</a>`;
		};
		// The cover's carousel: every boss with a 3D model, in raid and boss order (with a guide
		// or not), the one in front lit and named; it turns by itself and with the arrows.
		const castList = raids.flatMap((raid) =>
			ordered(raid)
				.filter((b) => b.npc && hasBody(b.npc))
				.map((b) => ({ ...b, raidName: raid.name })),
		);
		const cast = castList
			.map(
				(b, i) =>
					`<a class="gd-cast-boss${b.soon ? ' is-soon' : ''}" data-cast="${i}" ${b.soon ? 'aria-disabled="true"' : `href="/guias?jefe=${encodeURIComponent(b.id)}"`} title="${esc(b.name)}"><img src="${body(b.npc)}" alt="${esc(b.name)}" decoding="async" loading="${i < 6 ? 'eager' : 'lazy'}"></a>`,
			)
			.join('');
		root.innerHTML = `<div class="gd gd-index">
			<header class="gd-cover gd-art-hyjal">
				<div class="gd-cover-in">
					<p class="gd-kicker">Solo para raiders · Darkness of the Fallen</p>
					<h1 class="gd-display">Guías de raid</h1>
					<p class="gd-lead">Cada jefe con su mapa, su audio y qué te toca a ti. Elige tu rol, escucha la guía en un minuto y llega a la raid sabiendo dónde ponerte.</p>
					<ul class="gd-stats">
						<li><b>${total}</b> guías</li>
						<li><b>${withAudio}</b> con audio</li>
						<li><b>${raids.length}</b> bandas</li>
						<li>Basadas en <b>Method</b></li>
					</ul>
					<nav class="gd-jump" aria-label="Bandas">${raids.map((r) => `<a href="#${esc(r.id)}">${esc(r.name)} <small>${r.bosses.length}</small></a>`).join('')}</nav>
				</div>
				${
					cast
						? `<div class="gd-cast" data-carousel>
					<div class="gd-cast-track">${cast}</div>
					<button type="button" class="gd-cast-nav is-prev" data-cast-prev aria-label="Jefe anterior">←</button>
					<button type="button" class="gd-cast-nav is-next" data-cast-next aria-label="Jefe siguiente">→</button>
				</div>
				<p class="gd-cast-info" aria-live="polite"><small></small><strong></strong><span></span></p>`
						: ''
				}
			</header>
			${raids
				.map((raid) => {
					const list = ordered(raid);
					return `<section class="gd-raid" id="${esc(raid.id)}">
					<header class="gd-raid-head">
						<h2>${esc(raid.name)}</h2>
						<span class="gd-tag">${raid.size} jugadores</span>
						<span class="gd-raid-count">${raid.bosses.length} de ${list.length} guías</span>
					</header>
					<div class="gd-cards">${list.map((b, i) => card(raid, b, i)).join('')}</div>
				</section>`;
				})
				.join('')}
			${canManage ? uploadBox() : ''}
		</div>`;
		bindCarousel(root, castList);
		if (canManage) bindUpload(root);
	}

	function bindCarousel(root, list) {
		const box = root.querySelector('[data-carousel]');
		if (!box || !list.length) return;
		const items = [...box.querySelectorAll('[data-cast]')],
			info = root.querySelector('.gd-cast-info'),
			n = items.length,
			still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let at = Math.max(
				0,
				list.findIndex((b) => b.raid === 'onyxia' || b.name === 'Onyxia'),
			),
			timer = null;
		const place = () => {
			const gap = Math.min(190, box.clientWidth / 6.2);
			items.forEach((el, i) => {
				let d = (((i - at) % n) + n) % n;
				if (d > n / 2) d -= n;
				const far = Math.abs(d);
				el.style.transform = `translateX(calc(-50% + ${d * gap}px)) scale(${Math.max(0.42, 1 - far * 0.17)})`;
				el.style.opacity = far > 3 ? '0' : String(1 - far * 0.2);
				el.style.zIndex = String(10 - far);
				el.style.filter = far
					? `brightness(${1 - far * 0.18}) drop-shadow(0 10px 14px #000)`
					: 'drop-shadow(0 0 34px #d9b56f50) drop-shadow(0 12px 16px #000)';
				el.classList.toggle('is-front', far === 0);
				el.tabIndex = far === 0 && !list[i].soon ? 0 : -1;
			});
			const b = list[at];
			info.querySelector('small').textContent = `${b.raidName} · Jefe ${b.order || at + 1}`;
			info.querySelector('strong').textContent = b.name;
			info.querySelector('span').textContent = b.soon ? 'Guía en preparación' : 'Ver la guía →';
		};
		const go = (i) => {
			at = (i + n) % n;
			place();
		};
		const play = () => {
			clearInterval(timer);
			if (!still) timer = setInterval(() => go(at + 1), 3200);
		};
		items.forEach((el, i) =>
			el.addEventListener('click', (e) => {
				if (i === at && !list[i].soon) return;
				e.preventDefault();
				go(i);
				play();
			}),
		);
		box.querySelector('[data-cast-prev]').onclick = () => (go(at - 1), play());
		box.querySelector('[data-cast-next]').onclick = () => (go(at + 1), play());
		box.onmouseenter = () => clearInterval(timer);
		box.onmouseleave = play;
		info.onclick = () => !list[at].soon && (location.href = items[at].href);
		addEventListener('resize', place);
		place();
		play();
	}

	// The leader's upload: a .json with
	// { guides: [{ guide, audio?, audioLength?, room?, models?: { boss: { glb, height, yaw } } }] },
	// one request per boss so each stays small.
	function uploadBox() {
		return `<section class="gd-upload">
			<h2>Subir guías</h2>
			<p>Solo lo ves tú. Elige el archivo de guías (.json) que tienes guardado fuera del repositorio: se sube una guía por jefe con su audio y sustituye a la que hubiera.</p>
			<label class="button secondary">Elegir archivo<input type="file" accept="application/json,.json" data-upload hidden></label>
			<p class="gd-upload-state" aria-live="polite"></p>
		</section>`;
	}
	function bindUpload(root) {
		const input = root.querySelector('[data-upload]');
		const state = root.querySelector('.gd-upload-state');
		if (!input) return;
		input.onchange = async () => {
			const file = input.files?.[0];
			if (!file) return;
			input.disabled = true;
			try {
				const bundle = JSON.parse(await file.text());
				const items = Array.isArray(bundle?.guides) ? bundle.guides : [];
				if (!items.length) throw new Error('El archivo no tiene guías.');
				let done = 0;
				for (const item of items) {
					state.textContent = `Subiendo ${item.guide?.name || item.id || 'guía'} (${done + 1} de ${items.length})…`;
					const url = '/api/raid-guides/' + encodeURIComponent(item.guide?.id || item.id || '');
					const { room, models, id, ...guide } = item;
					// An item with only { id, room?, models? } adds them to a guide already up.
					if (item.guide) await api(url, 'PUT', guide);
					// The real room goes in its own request: it is almost as big as the audio.
					if (room) await api(url + '/room', 'PUT', { room });
					// And each animated model in another.
					for (const [name, model] of Object.entries(models || {}))
						await api(url + '/model/' + encodeURIComponent(name), 'PUT', model);
					done++;
				}
				toast(`${done} guías subidas`);
				await indexPage(root);
			} catch (error) {
				state.textContent = error.message || 'No se pudo subir el archivo.';
				input.disabled = false;
			}
		};
	}

	async function guidePage(root, id) {
		const { guide: g } = await api('/api/raid-guides/' + encodeURIComponent(id));
		document.title = `${g.name} · Guías de raid`;
		let role = localStorage.getItem('guide-role') || 'all';
		if (!roleLabels[role]) role = 'all';
		const bullets = (roles, cls = 'gd-role') =>
			roleOrder
				.filter((r) => roles?.[r]?.length)
				.map(
					(r) =>
						`<div class="${cls} gd-r-${r}" data-role="${r}"><h4>${icon(r)}${roleLabels[r]}</h4><ul>${roles[r].map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`,
				)
				.join('');
		// «Rayo envolvente (Shrouding Bolt)»: the Spanish name as the title, the in-game name under it.
		const abilityTitle = (name) => {
			const m = /^(.+?) \(([^()]+)\)$/.exec(name);
			return m
				? `<h3>${esc(m[1])}<span class="gd-ability-en" lang="en">${esc(m[2])}</span></h3>`
				: `<h3>${esc(name)}</h3>`;
		};
		const listen = g.audio ? `Escúchala${g.audioLength ? ` en ${esc(g.audioLength)}` : ''}` : '';
		root.innerHTML = `<article class="gd gd-guide">
			<header class="gd-banner gd-art-${esc(g.raid)}">
				<div class="gd-banner-in">
					<div class="gd-banner-text">
						<nav class="gd-crumbs" aria-label="Migas"><a href="/guias">Guías</a><span>/</span><a href="/guias#${esc(g.raid)}">${esc(g.raidName)}</a></nav>
						<p class="gd-kicker">${esc(g.raidName)} · Jefe ${g.order} de ${g.total}</p>
						<h1 class="gd-display">${esc(g.name)}</h1>
						<p class="gd-lead">${esc(g.intro)}</p>
						<ul class="gd-facts">${g.facts.map(([k, v]) => `<li><small>${esc(k)}</small><span>${esc(v)}</span></li>`).join('')}</ul>
						<div class="gd-actions">
							${g.audio ? `<button type="button" class="gd-btn is-primary" data-play>${icon('play')}<span>${listen}</span></button>` : ''}
							<a class="gd-btn" href="#rapido">${icon('clock')}<span>En 30 segundos</span></a>
							<a class="gd-btn is-link" href="#mapa">${icon('map')}<span>${g.walk ? 'Ver en 3D' : 'Ver el mapa'}</span></a>
						</div>
					</div>
					<figure class="gd-banner-boss${hasBody(g.npc) ? '' : ' is-portrait'}">
						<img src="${body(g.npc)}" alt="${esc(g.name)}" decoding="async">
					</figure>
				</div>
			</header>
			${g.audio ? `<audio data-audio preload="none" src="/api/raid-guides/${encodeURIComponent(g.id)}/audio"></audio>` : ''}
			<div class="gd-rolebar">
				<div class="gd-rolebar-in">
					<span class="gd-rolebar-label">Voy de</span>
					<div class="gd-pills" role="group" aria-label="Voy de">
						${roleOrder.map((r) => `<button type="button" data-pick="${r}" aria-pressed="${r === role}">${icon(r)}<span>${r === 'all' ? 'Ver todo' : roleLabels[r]}</span></button>`).join('')}
					</div>
					${g.audio ? `<button type="button" class="gd-bar-play" data-play>${icon('play')}<span>Escuchar</span><i class="gd-audio-progress" aria-hidden="true"></i></button>` : ''}
				</div>
			</div>
			<section class="gd-section gd-quick-wrap" id="rapido">
				<header class="gd-section-head"><h2>En 30 segundos</h2><p>Lo justo para no morir. Elige arriba tu rol y quédate con lo tuyo.</p></header>
				<div class="gd-quick">${bullets(g.quick, 'gd-quick-col')}</div>
			</section>
			${
				g.walk
					? `<section class="gd-section gd-fight" id="mapa">
				<header class="gd-section-head"><h2>El combate en 3D</h2><p>Dale al play y la voz te lleva paso a paso por la sala. Puedes saltar a cualquier paso, y con «Voy de» se resalta tu rol.</p></header>
				<div class="gd-walk" data-walk></div>
				<details class="gd-flat"><summary>${icon('map')}Ver el mapa en 2D</summary>${mapBlock(g)}</details>
			</section>`
					: `<section class="gd-section gd-fight" id="mapa">
				<header class="gd-section-head"><h2>El combate, paso a paso</h2><p>${esc(g.map.note || 'Posiciones aproximadas: cada ficha es un grupo de jugadores.')}</p></header>
				${mapBlock(g)}
			</section>`
			}
			<section class="gd-section">
				<header class="gd-section-head"><h2>Habilidades</h2><p>Qué hace cada una y qué te toca a ti.</p></header>
				<div class="gd-abilities">
					${g.abilities
						.map(
							(a, i) => `<article class="gd-ability gd-k-${esc(a.kind || 'raid')}">
						<header>
							<span class="gd-ability-ico">${icon(a.kind || 'raid')}</span>
							<div><small>${esc(kindLabels[a.kind] || kindLabels.raid)}</small>${abilityTitle(a.name)}</div>
							${a.timing ? `<span class="gd-timing">${esc(a.timing)}</span>` : ''}
						</header>
						<p>${esc(a.text)}</p>
						${a.call ? `<p class="gd-call">${esc(a.call)}</p>` : ''}
						<div class="gd-roles">${bullets(a.roles)}</div>
						<button type="button" class="gd-copy" data-copy="${i}">${icon('copy')}Copiar para #raids</button>
					</article>`,
						)
						.join('')}
				</div>
			</section>
			${
				g.pull?.length
					? `<section class="gd-section"><header class="gd-section-head"><h2>Antes del pull</h2><p>La lista para repasar en el grupo antes de empezar.</p></header><ol class="gd-pull">${g.pull.map((t) => `<li><span>${esc(t)}</span></li>`).join('')}</ol></section>`
					: ''
			}
			<footer class="gd-sources">
				<p><b>De dónde sale:</b> ${g.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>`).join(' · ')}</p>
				<p>Guía de Darkness of the Fallen, solo para la hermandad. ${g.audio ? 'El audio es una voz generada con IA.' : ''} Modelos de los jefes: Wowhead.</p>
			</footer>
		</article>`;

		const hooks = {};
		const map = bindMap(root, g, () => role, hooks);
		// The 3D walkthrough (public/guide-walk.js and three.js, loaded only here). Without
		// WebGL the 2D map opens instead.
		let walk = null;
		const walkHost = root.querySelector('[data-walk]');
		if (walkHost) {
			try {
				const [{ mountWalk }, room] = await Promise.all([
					import('./guide-walk.js'),
					g.room
						? api('/api/raid-guides/' + encodeURIComponent(g.id) + '/room')
								.then((r) => r.room)
								.catch(() => null)
						: null,
				]);
				walk = mountWalk(walkHost, g.walk, {
					room,
					audio: root.querySelector('[data-audio]'),
					bodyUrl: body(g.npc),
					bodyFor: (npc) => (hasBody(npc) ? `/assets/bosses/full/${npc}.webp` : null),
					bossName: g.name,
					// The animated models (the boss's, from the game client) and how they stand.
					models: Object.fromEntries(
						Object.entries(g.models || {}).map(([name, m]) => [
							name,
							{
								...m,
								url: `/api/raid-guides/${encodeURIComponent(g.id)}/model/${encodeURIComponent(name)}?v=${encodeURIComponent(m.v || '')}`,
							},
						]),
					),
					total: Math.max(...g.walk.lines.map((l) => l.end)),
				});
			} catch {
				walk = null;
			}
			if (!walk) {
				walkHost.hidden = true;
				root.querySelector('.gd-flat').open = true;
			}
		}
		const applyRole = () => {
			root
				.querySelectorAll('[data-pick]')
				.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pick === role)));
			root.querySelectorAll('[data-role]').forEach((el) => {
				el.hidden = role !== 'all' && el.dataset.role !== 'all' && el.dataset.role !== role;
			});
			map?.refresh();
			walk?.setRole(role);
		};
		root.querySelectorAll('[data-pick]').forEach((b) => {
			b.onclick = () => {
				role = b.dataset.pick;
				localStorage.setItem('guide-role', role);
				applyRole();
			};
		});
		applyRole();
		root.querySelectorAll('[data-copy]').forEach((b) => {
			b.onclick = async () => {
				const a = g.abilities[Number(b.dataset.copy)];
				const lines = [
					`**${g.name} · ${a.name}**${a.timing ? ` (${a.timing})` : ''}`,
					a.call || a.text,
				];
				for (const r of roleOrder)
					if (a.roles?.[r]?.length) lines.push(`${roleLabels[r]}: ${a.roles[r].join(' ')}`);
				try {
					await navigator.clipboard.writeText(lines.join('\n'));
					toast('Copiado: pégalo en #raids');
				} catch {
					toast('No se pudo copiar');
				}
			};
		});
		bindAudio(root, g, map, hooks);
		// With the walkthrough, «Escúchala» plays it: the voice and the scene go together.
		if (walk) {
			const audio = root.querySelector('[data-audio]');
			root.querySelectorAll('[data-play]').forEach((b) => {
				b.onclick = () => (audio && !audio.paused ? audio.pause() : walk.start());
			});
		}
	}

	// Both «Escúchala» buttons (banner and sticky bar) and the map's «Reproducir» drive the one
	// <audio>. With the guide's narration (when each sentence starts and which step it explains)
	// listening becomes a guided tour: the page goes to the map, each step comes in as the voice
	// reaches it, the sentence shows as a subtitle, and choosing a step jumps the audio there.
	function bindAudio(root, g, map, hooks) {
		const audio = root.querySelector('[data-audio]'),
			buttons = [...root.querySelectorAll('[data-play]')];
		if (!audio || !buttons.length) return;
		const cues = map ? g.narration || [] : [];
		const guided = cues.length > 0;
		const labels = buttons.map((b) => b.querySelector('span').textContent);
		const caption = root.querySelector('.gd-caption');
		let cue = -1;
		const paint = (playing) => {
			buttons.forEach((b, i) => {
				b.classList.toggle('is-playing', playing);
				b.setAttribute('aria-pressed', String(playing));
				b.querySelector('svg path').setAttribute('d', iconPaths[playing ? 'pause' : 'play']);
				b.querySelector('span').textContent = playing ? 'Pausa' : labels[i];
			});
			if (guided) map.setAuto(playing);
		};
		const toMap = () =>
			map.box.closest('.gd-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
		const toggle = (fromBanner) => {
			if (!audio.paused) return audio.pause();
			if (guided && (fromBanner || audio.ended || audio.currentTime < 0.3)) toMap();
			if (audio.ended) audio.currentTime = 0;
			audio.play();
		};
		buttons.forEach((b) => {
			b.onclick = () => toggle(!b.closest('.gd-rolebar'));
		});
		if (guided) {
			hooks.auto = () => (toggle(false), true);
			hooks.pick = (step) => {
				if (audio.paused) return false;
				const first =
					cues.find((c) => c.step === step && c.at > audio.currentTime) ||
					cues.find((c) => c.step === step);
				if (!first) return false;
				audio.currentTime = first.at + 0.05;
				return true;
			};
		}
		const say = (i) => {
			cue = i;
			const c = cues[i];
			root.classList.toggle('is-guided', i >= 0);
			if (!caption) return;
			caption.hidden = i < 0;
			if (i < 0) return;
			caption.querySelector('p').textContent = c.text;
			caption.querySelector('small').textContent = `${i + 1} / ${cues.length}`;
			caption.classList.remove('is-new');
			void caption.offsetWidth;
			caption.classList.add('is-new');
			map.show(c.step);
		};
		const bar = root.querySelector('.gd-audio-progress');
		audio.ontimeupdate = () => {
			if (bar && audio.duration)
				bar.style.transform = `scaleX(${audio.currentTime / audio.duration})`;
			if (!guided || audio.paused) return;
			let i = -1;
			cues.forEach((c, n) => {
				if (audio.currentTime + 0.05 >= c.at) i = n;
			});
			if (i !== cue) say(i);
			const c = cues[i];
			if (caption && c) {
				const end = cues[i + 1]?.at ?? audio.duration;
				caption.style.setProperty(
					'--cue',
					String(Math.min(1, (audio.currentTime - c.at) / (end - c.at || 1))),
				);
			}
		};
		audio.onplay = () => {
			paint(true);
			if (guided && cue < 0) say(0);
		};
		audio.onpause = () => paint(false);
		audio.onended = () => {
			paint(false);
			say(-1);
		};
		audio.onerror = () => toast('No se pudo cargar el audio');
	}

	// The map: one SVG whose pieces move from step to step (CSS transitions on transform),
	// on a stone floor drawn in the SVG itself.
	function mapBlock(g) {
		const steps = g.map.steps;
		const ids = [...new Set(steps.flatMap((s) => s.tokens.map((t) => t.id)))];
		const first = new Map(steps.flatMap((s) => s.tokens.map((t) => [t.id, t])).reverse());
		const rect = g.map.room === 'rect';
		const shape = rect
			? (cls, extra = '') =>
					`<rect class="${cls}" x="4" y="4" width="92" height="56" rx="7" ${extra}/>`
			: (cls, extra = '') => `<ellipse class="${cls}" cx="50" cy="32" rx="46" ry="28" ${extra}/>`;
		const kinds = [...new Set(steps.flatMap((s) => s.tokens.map((t) => t.kind)))];
		return `<div class="gd-map" data-map>
			<div class="gd-steps" role="tablist" aria-label="Fases del combate">${steps.map((s, i) => `<button type="button" role="tab" data-step="${i}" aria-selected="${i === 0}"><i></i><span>${esc(s.title)}</span></button>`).join('')}</div>
			<p class="gd-headline" aria-live="polite"></p>
			<div class="gd-map-body">
				<div class="gd-map-stage">
					<div class="gd-caption" hidden aria-live="polite"><span class="gd-caption-head">${icon('play')}<small></small></span><p></p><i aria-hidden="true"></i></div>
					<svg viewBox="-2 -2 104 68" role="img" aria-label="Mapa del combate contra ${esc(g.name)}">
						<defs>
							<clipPath id="gd-clip"><circle r="5.2"/></clipPath>
							<clipPath id="gd-room-clip">${shape('')}</clipPath>
							<radialGradient id="gd-floor" cx="50%" cy="45%" r="60%">
								<stop offset="0" stop-color="#5a524c"/>
								<stop offset=".55" stop-color="#3a3431"/>
								<stop offset="1" stop-color="#171413"/>
							</radialGradient>
							<filter id="gd-stone" x="0" y="0" width="100%" height="100%">
								<feTurbulence type="fractalNoise" baseFrequency=".18" numOctaves="5" seed="7"/>
								<feColorMatrix values="0 0 0 0 .1  0 0 0 0 .09  0 0 0 0 .08  0 0 0 -1.6 1.15"/>
							</filter>
							<filter id="gd-cracks" x="0" y="0" width="100%" height="100%">
								<feTurbulence type="turbulence" baseFrequency=".035 .05" numOctaves="2" seed="3"/>
								<feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 2.2"/>
							</filter>
							<radialGradient id="gd-vignette" cx="50%" cy="50%" r="55%">
								<stop offset=".6" stop-color="#000" stop-opacity="0"/>
								<stop offset="1" stop-color="#000" stop-opacity=".75"/>
							</radialGradient>
							<radialGradient id="gd-mark" r=".5"><stop offset="0" stop-color="#e2492f" stop-opacity=".55"/><stop offset="1" stop-color="#e2492f" stop-opacity=".12"/></radialGradient>
							<radialGradient id="gd-safe" r=".5"><stop offset="0" stop-color="#58c98a" stop-opacity=".4"/><stop offset="1" stop-color="#58c98a" stop-opacity=".08"/></radialGradient>
							${['tank', 'healer', 'melee', 'ranged', 'add'].map((k) => `<symbol id="gd-i-${k}" viewBox="0 0 24 24"><path d="${iconPaths[k]}"/></symbol>`).join('')}
						</defs>
						${shape('gd-room-shadow')}
						${shape('gd-room', 'fill="url(#gd-floor)"')}
						<g clip-path="url(#gd-room-clip)">
							<rect x="0" y="0" width="100" height="64" filter="url(#gd-stone)"/>
							<rect x="0" y="0" width="100" height="64" filter="url(#gd-cracks)" opacity=".35"/>
							<rect x="0" y="0" width="100" height="64" fill="url(#gd-vignette)"/>
						</g>
						${shape('gd-room-rim', 'fill="none"')}
						${(g.map.labels || []).map((l) => `<text class="gd-place" x="${l.x}" y="${l.y}">${esc(l.text)}</text>`).join('')}
						${ids.map((id) => token(first.get(id), g)).join('')}
						<g class="gd-scale" transform="translate(84 61)"><path d="M0 0v-1.2M0 -.6h10M10 0v-1.2"/><text x="5" y="-1.8">10 m</text></g>
					</svg>
				</div>
				<aside class="gd-step-card">
					<p class="gd-step-count"></p>
					<h3 class="gd-step-title"></h3>
					<p class="gd-step-text"></p>
					<div class="gd-todo" hidden><small></small><strong></strong></div>
					<div class="gd-map-foot">
						<button type="button" class="gd-btn is-small" data-prev aria-label="Paso anterior">←</button>
						<button type="button" class="gd-btn is-small is-primary" data-auto aria-pressed="false">${icon('play')}<span>${g.audio && g.narration?.length ? 'Escuchar paso a paso' : 'Reproducir'}</span></button>
						<button type="button" class="gd-btn is-small" data-next aria-label="Paso siguiente">→</button>
					</div>
				</aside>
			</div>
			<ul class="gd-legend">${kinds.map((k) => `<li class="gd-t-${k}"><i></i>${k === 'boss' ? esc(g.name) : tokenLabels[k] || k}</li>`).join('')}</ul>
		</div>`;
	}
	function token(t, g) {
		const label = t.label ? `<text class="gd-tok-label" y="-3.6">${esc(t.label)}</text>` : '';
		let shape;
		if (t.kind === 'boss')
			shape = `<circle r="6.4" class="gd-glow"/><circle r="5.7" class="gd-ring"/><image href="${portrait(g.npc)}" x="-5.2" y="-5.2" width="10.4" height="10.4" clip-path="url(#gd-clip)"/>`;
		else if (t.kind === 'cone') {
			const r = t.r || 16,
				h = ((t.spread || 50) * Math.PI) / 360;
			shape = `<path d="M0 0 L${r * Math.cos(h)} ${-r * Math.sin(h)} A${r} ${r} 0 0 1 ${r * Math.cos(h)} ${r * Math.sin(h)} Z"/>`;
		} else if (t.kind === 'mark')
			shape = `<circle r="${t.r || 5}" fill="url(#gd-mark)"/><circle r="${t.r || 5}" class="gd-edge"/>`;
		else if (t.kind === 'safe')
			shape = `<circle r="${t.r || 5}" fill="url(#gd-safe)"/><circle r="${t.r || 5}" class="gd-edge"/>`;
		else {
			const r = t.kind === 'add' ? 2.1 : 2.8;
			shape = `<circle r="${r}" class="gd-disc"/><use href="#gd-i-${t.kind}" x="${-r * 0.62}" y="${-r * 0.62}" width="${r * 1.24}" height="${r * 1.24}"/>`;
		}
		return `<g class="gd-tok gd-t-${t.kind}" data-tok="${esc(t.id)}" data-kind="${esc(t.kind)}"><g class="gd-tok-in">${shape}${label}</g></g>`;
	}
	function bindMap(root, g, currentRole, hooks = {}) {
		const box = root.querySelector('[data-map]');
		if (!box) return null;
		const steps = g.map.steps,
			STEP_MS = 6000;
		let at = 0,
			timer = null;
		const auto = box.querySelector('[data-auto]'),
			autoLabel = auto.querySelector('span').textContent;
		const show = (i) => {
			at = (i + steps.length) % steps.length;
			const s = steps[at],
				role = currentRole(),
				placed = new Map(s.tokens.map((t) => [t.id, t]));
			box.querySelectorAll('[data-tok]').forEach((el) => {
				const t = placed.get(el.dataset.tok);
				if (t) {
					el.setAttribute('transform', `translate(${t.x} ${t.y})`);
					el.querySelector('.gd-tok-in').setAttribute('transform', `rotate(${t.a || 0})`);
					el.querySelector('text')?.setAttribute('transform', `rotate(${-(t.a || 0)})`);
					el.style.opacity = '';
				} else el.style.opacity = '0';
				const mine = ['tank', 'healer', 'melee', 'ranged'].includes(el.dataset.kind);
				el.classList.toggle('is-mine', role !== 'all' && el.dataset.kind === role);
				el.classList.toggle('is-other', role !== 'all' && mine && el.dataset.kind !== role);
			});
			box.querySelectorAll('[data-step]').forEach((b) => {
				const n = Number(b.dataset.step);
				b.setAttribute('aria-selected', String(n === at));
				b.classList.toggle('is-done', n < at);
				b.classList.toggle('is-running', Boolean(timer) && n === at);
			});
			const who = s.role ? roleLabels[s.role] : 'Todos';
			box.querySelector('.gd-headline').innerHTML = s.call
				? `<span class="gd-tag is-solid">${esc(who)}</span><b>${esc(s.call)}</b>`
				: '';
			box.querySelector('.gd-step-count').textContent = `Paso ${at + 1} de ${steps.length}`;
			box.querySelector('.gd-step-title').textContent = s.title;
			box.querySelector('.gd-step-text').textContent = s.text;
			const todo = box.querySelector('.gd-todo');
			todo.hidden = !s.call;
			todo.querySelector('small').textContent = `Qué hacer · ${who}`;
			todo.querySelector('strong').textContent = s.call || '';
		};
		const setAuto = (on) => {
			auto.classList.toggle('is-playing', on);
			auto.setAttribute('aria-pressed', String(on));
			auto.querySelector('span').textContent = on ? 'Parar' : autoLabel;
			auto.querySelector('svg path').setAttribute('d', iconPaths[on ? 'pause' : 'play']);
		};
		const stop = () => {
			clearInterval(timer);
			timer = null;
			setAuto(false);
			show(at);
		};
		// While the narrated audio plays, a step chosen by hand moves the audio there instead.
		const go = (i) => {
			if (hooks.pick?.((i + steps.length) % steps.length)) return;
			if (timer) stop();
			show(i);
		};
		box.querySelectorAll('[data-step]').forEach((b) => {
			b.onclick = () => go(Number(b.dataset.step));
		});
		box.querySelector('[data-prev]').onclick = () => go(at - 1);
		box.querySelector('[data-next]').onclick = () => go(at + 1);
		auto.onclick = () => {
			if (hooks.auto?.()) return;
			if (timer) return stop();
			timer = setInterval(() => show(at + 1), STEP_MS);
			setAuto(true);
			box.style.setProperty('--step-ms', `${STEP_MS}ms`);
			show(at);
		};
		show(0);
		return {
			box,
			refresh: () => show(at),
			show: (i) => {
				if (timer) stop();
				if (i !== at) show(i);
			},
			setAuto,
		};
	}

	return { render };
}
