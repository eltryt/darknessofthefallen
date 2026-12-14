import { loadRaidCatalog } from './raid-catalog.js';

// Guías de raid (/guias), only for raiders and up: the server checks the rank on every
// request, the text and the audio never sit in a public file (they live in the guild's
// database; the leader uploads them here with «Subir guías», from a file kept off the
// public repository). The index lists each raid's
// bosses; ?jefe=<id> opens one guide: «En 30 segundos» by role, a map of the fight step by
// step, a card per ability with what each role does, «Antes del pull» and the sources.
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
	mark: 'Peligro',
	cone: 'Frontal',
	safe: 'Zona segura',
};
const portrait = (npc) => `/assets/bosses/${npc}.webp`;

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
			const byName = new Map(raid.bosses.map((b) => [b.name, b]));
			const list = fromCatalog.map((b) => byName.get(b.name) || { ...b, soon: true });
			const listed = new Set(fromCatalog.map((b) => b.name));
			return [...list, ...raid.bosses.filter((b) => !listed.has(b.name))];
		};
		root.innerHTML = `<div class="gd">
			<header class="gd-top">
				<p class="eyebrow">Solo para raiders · Darkness of the Fallen</p>
				<h1>Guías de raid</h1>
				<p>Cada jefe, explicado para tu rol: lo justo en 30 segundos, el mapa paso a paso y qué hacer en cada habilidad. Basadas en las guías de Method para WoW Forever.</p>
			</header>
			${raids
				.map(
					(raid) => `<section class="gd-raid" id="${esc(raid.id)}">
				<header><h2>${esc(raid.name)}</h2><span>${raid.size} jugadores · ${raid.bosses.length} ${raid.bosses.length === 1 ? 'guía' : 'guías'}</span></header>
				<div class="gd-bosses">
					${ordered(raid)
						.map((b) =>
							!b.soon
								? `<a class="gd-boss" href="/guias?jefe=${encodeURIComponent(b.id)}">
						<img src="${portrait(b.npc)}" alt="" width="72" height="72" loading="lazy" decoding="async">
						<span><small>Jefe ${b.order}</small><strong>${esc(b.name)}</strong><em>${esc(b.summary)}</em>${b.audio ? '<b class="gd-has-audio">🔊 Con audio</b>' : ''}</span>
					</a>`
								: `<div class="gd-boss is-soon" aria-disabled="true">
						${b.portrait ? `<img src="${portrait(b.npc)}" alt="" width="72" height="72" loading="lazy" decoding="async">` : '<span class="gd-initial" aria-hidden="true">?</span>'}
						<span><small>Pronto</small><strong>${esc(b.name)}</strong><em>Guía en preparación.</em></span>
					</div>`,
						)
						.join('')}
				</div>
			</section>`,
				)
				.join('')}
			${canManage ? uploadBox() : ''}
		</div>`;
		if (canManage) bindUpload(root);
	}

	// The leader's upload: a .json with { guides: [{ guide, audio?, audioLength? }] },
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
					state.textContent = `Subiendo ${item.guide?.name || 'guía'} (${done + 1} de ${items.length})…`;
					await api('/api/raid-guides/' + encodeURIComponent(item.guide?.id || ''), 'PUT', item);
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
		const bullets = (roles) =>
			roleOrder
				.filter((r) => roles?.[r]?.length)
				.map(
					(r) =>
						`<div class="gd-role gd-r-${r}" data-role="${r}"><h4>${roleLabels[r]}</h4><ul>${roles[r].map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`,
				)
				.join('');
		root.innerHTML = `<article class="gd gd-guide">
			<nav class="gd-crumbs" aria-label="Migas"><a href="/guias">Guías</a> / <a href="/guias#${esc(g.raid)}">${esc(g.raidName)}</a></nav>
			<header class="gd-hero">
				<img src="${portrait(g.npc)}" alt="" width="120" height="120">
				<div>
					<p class="eyebrow">${esc(g.raidName)} · Jefe ${g.order} de ${g.total}</p>
					<h1>${esc(g.name)}</h1>
					<p>${esc(g.intro)}</p>
					<ul class="gd-facts">${g.facts.map(([k, v]) => `<li><small>${esc(k)}</small>${esc(v)}</li>`).join('')}</ul>
					<div class="gd-actions">
						${g.audio ? `<button type="button" class="gd-play" data-play aria-pressed="false">▶ Escúchalo${g.audioLength ? ` en ${esc(g.audioLength)}` : ''}</button><audio data-audio preload="none" src="/api/raid-guides/${encodeURIComponent(g.id)}/audio"></audio>` : ''}
						<a class="button secondary" href="#rapido">En 30 segundos</a>
						<a class="button secondary" href="#mapa">Ver el mapa</a>
					</div>
				</div>
			</header>
			<div class="gd-rolebar" role="group" aria-label="Voy de">
				<span>Voy de</span>
				${roleOrder.map((r) => `<button type="button" data-pick="${r}" aria-pressed="${r === role}">${r === 'all' ? 'Ver todo' : roleLabels[r]}</button>`).join('')}
			</div>
			<section class="gd-section" id="rapido">
				<header><h2>En 30 segundos</h2><p>Lo justo para no morir. Elige arriba tu rol y quédate con lo tuyo.</p></header>
				<div class="gd-quick">${bullets(g.quick)}</div>
			</section>
			<section class="gd-section" id="mapa">
				<header><h2>El combate, paso a paso</h2><p>${esc(g.map.note || 'Posiciones aproximadas: cada ficha es un grupo de jugadores.')}</p></header>
				${mapBlock(g)}
			</section>
			<section class="gd-section">
				<header><h2>Habilidades</h2><p>Qué hace cada una y qué te toca a ti.</p></header>
				<div class="gd-abilities">
					${g.abilities
						.map(
							(a, i) => `<article class="gd-ability gd-k-${esc(a.kind || 'raid')}">
						<header><h3>${esc(a.name)}</h3>${a.timing ? `<span class="gd-timing">${esc(a.timing)}</span>` : ''}</header>
						<p>${esc(a.text)}</p>
						${a.call ? `<p class="gd-call">${esc(a.call)}</p>` : ''}
						<div class="gd-roles">${bullets(a.roles)}</div>
						<button type="button" class="gd-copy" data-copy="${i}">Copiar para #raids</button>
					</article>`,
						)
						.join('')}
				</div>
			</section>
			${
				g.pull?.length
					? `<section class="gd-section"><header><h2>Antes del pull</h2></header><ul class="gd-pull">${g.pull.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>`
					: ''
			}
			<footer class="gd-sources">
				<h2>De dónde sale</h2>
				<p>${g.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>`).join(' · ')}</p>
				<p>Guía de Darkness of the Fallen, solo para la hermandad. ${g.audio ? 'El audio es una voz generada con IA.' : ''}</p>
			</footer>
		</article>`;

		const applyRole = () => {
			root
				.querySelectorAll('[data-pick]')
				.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pick === role)));
			root.querySelectorAll('[data-role]').forEach((el) => {
				el.hidden = role !== 'all' && el.dataset.role !== 'all' && el.dataset.role !== role;
			});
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
		const play = root.querySelector('[data-play]'),
			audio = root.querySelector('[data-audio]');
		if (play && audio) {
			const label = play.textContent;
			play.onclick = () => (audio.paused ? audio.play() : audio.pause());
			audio.onplay = () => {
				play.textContent = '❚❚ Pausa';
				play.setAttribute('aria-pressed', 'true');
			};
			audio.onpause = audio.onended = () => {
				play.textContent = label;
				play.setAttribute('aria-pressed', 'false');
			};
			audio.onerror = () => toast('No se pudo cargar el audio');
		}
		bindMap(root, g);
	}

	// The map: one SVG whose pieces move from step to step (CSS transitions on transform).
	function mapBlock(g) {
		const steps = g.map.steps;
		const ids = [...new Set(steps.flatMap((s) => s.tokens.map((t) => t.id)))];
		const first = new Map(steps.flatMap((s) => s.tokens.map((t) => [t.id, t])).reverse());
		const room =
			g.map.room === 'rect'
				? '<rect class="gd-room" x="4" y="4" width="92" height="56" rx="6"/>'
				: '<ellipse class="gd-room" cx="50" cy="32" rx="46" ry="28"/>';
		const kinds = [...new Set(steps.flatMap((s) => s.tokens.map((t) => t.kind)))];
		return `<div class="gd-map" data-map>
			<div class="gd-steps" role="tablist">${steps.map((s, i) => `<button type="button" role="tab" data-step="${i}" aria-selected="${i === 0}">${esc(s.title)}</button>`).join('')}</div>
			<div class="gd-map-body">
				<svg viewBox="0 0 100 64" role="img" aria-label="Mapa del combate contra ${esc(g.name)}">
					<defs><clipPath id="gd-clip"><circle r="5.2"/></clipPath></defs>
					${room}
					${(g.map.labels || []).map((l) => `<text class="gd-place" x="${l.x}" y="${l.y}">${esc(l.text)}</text>`).join('')}
					${ids.map((id) => token(first.get(id), g)).join('')}
				</svg>
				<div class="gd-step-text" aria-live="polite"></div>
			</div>
			<div class="gd-map-foot">
				<button type="button" class="secondary" data-prev>← Anterior</button>
				<button type="button" class="secondary" data-auto aria-pressed="false">▶ Reproducir</button>
				<button type="button" class="secondary" data-next>Siguiente →</button>
			</div>
			<ul class="gd-legend">${kinds.map((k) => `<li class="gd-t-${k}"><i></i>${tokenLabels[k] || k}</li>`).join('')}</ul>
		</div>`;
	}
	function token(t, g) {
		const label = t.label ? `<text y="0.9">${esc(t.label)}</text>` : '';
		let shape;
		if (t.kind === 'boss')
			shape = `<circle r="5.6" class="gd-ring"/><image href="${portrait(g.npc)}" x="-5.2" y="-5.2" width="10.4" height="10.4" clip-path="url(#gd-clip)"/>`;
		else if (t.kind === 'cone')
			shape = `<path d="M0 0 L${(t.r || 16) * Math.cos(((t.spread || 50) * Math.PI) / 360)} ${-(t.r || 16) * Math.sin(((t.spread || 50) * Math.PI) / 360)} A${t.r || 16} ${t.r || 16} 0 0 1 ${(t.r || 16) * Math.cos(((t.spread || 50) * Math.PI) / 360)} ${(t.r || 16) * Math.sin(((t.spread || 50) * Math.PI) / 360)} Z"/>`;
		else if (t.kind === 'mark' || t.kind === 'safe') shape = `<circle r="${t.r || 5}"/>`;
		else shape = `<circle r="${t.kind === 'add' ? 1.9 : 2.7}"/>`;
		return `<g class="gd-tok gd-t-${t.kind}" data-tok="${esc(t.id)}">${shape}${label}</g>`;
	}
	function bindMap(root, g) {
		const box = root.querySelector('[data-map]');
		if (!box) return;
		const steps = g.map.steps;
		let at = 0,
			timer = null;
		const show = (i) => {
			at = (i + steps.length) % steps.length;
			const s = steps[at],
				placed = new Map(s.tokens.map((t) => [t.id, t]));
			box.querySelectorAll('[data-tok]').forEach((el) => {
				const t = placed.get(el.dataset.tok);
				if (t) {
					el.setAttribute('transform', `translate(${t.x} ${t.y}) rotate(${t.a || 0})`);
					el.style.opacity = '';
					el.querySelector('text')?.setAttribute('transform', `rotate(${-(t.a || 0)})`);
				} else el.style.opacity = '0';
			});
			box
				.querySelectorAll('[data-step]')
				.forEach((b) => b.setAttribute('aria-selected', String(Number(b.dataset.step) === at)));
			box.querySelector('.gd-step-text').innerHTML =
				`<h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>${s.role ? `<p class="gd-call"><b>${esc(roleLabels[s.role] || '')}</b> ${esc(s.call || '')}</p>` : s.call ? `<p class="gd-call">${esc(s.call)}</p>` : ''}`;
		};
		const stop = () => {
			clearInterval(timer);
			timer = null;
			box.querySelector('[data-auto]').textContent = '▶ Reproducir';
			box.querySelector('[data-auto]').setAttribute('aria-pressed', 'false');
		};
		box.querySelectorAll('[data-step]').forEach((b) => {
			b.onclick = () => {
				stop();
				show(Number(b.dataset.step));
			};
		});
		box.querySelector('[data-prev]').onclick = () => {
			stop();
			show(at - 1);
		};
		box.querySelector('[data-next]').onclick = () => {
			stop();
			show(at + 1);
		};
		box.querySelector('[data-auto]').onclick = (e) => {
			if (timer) return stop();
			e.currentTarget.textContent = '❚❚ Parar';
			e.currentTarget.setAttribute('aria-pressed', 'true');
			timer = setInterval(() => show(at + 1), 4500);
		};
		show(0);
	}

	return { render };
}
