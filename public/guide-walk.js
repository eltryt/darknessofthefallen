import * as THREE from './vendor/three-lite.js';

// The guides' 3D walkthrough: the boss's room seen from above, with the raid as role
// tokens, while the guild leader's voice explains the fight. Everything is a function of
// one clock (the audio's currentTime), so seeking, pausing and jumping to a step simply
// redraw the scene at that second. The walk comes with the guide (src/raid-guides.mjs,
// validateWalk) and is never in a public file:
//   arena  { radius (yards), theme }
//   actors [{ id, kind, x, y, label?, face?, from?, until? }]   x east, y south, yards
//   steps  [{ at, title }]             lines [{ at, end, text }]   (subtitles)
//   cams   [{ at, x, y, dist, tilt, yaw, dur }]
//   moves  [{ at, id, x, y, dur }]
//   fx     [{ at, until, kind, tone?, id?, x?, y?, r?, a?, spread?, text?, from?, to? }]
// The room is either drawn here (an island with a stone platform) or, when the guide has one,
// the real boss room extracted from the game client (salas/construir-sala.mjs, uploaded with
// the guide and fetched from /api/raid-guides/<id>/room): terrain, buildings and props.
// The boss is its picture standing in the room or, when the guide has one, its animated model
// from the game client (modelos/empaquetar-modelo.mjs, /api/raid-guides/<id>/model/boss), which
// walks when it moves, attacks its tank, and casts at each of its cones and bursts.

const ROLE = {
	tank: { color: '#3d8ee6', name: 'Tanque' },
	healer: { color: '#3cc46f', name: 'Healer' },
	melee: { color: '#e5543c', name: 'Melee' },
	ranged: { color: '#a36ce6', name: 'Ranged' },
};
const TONE = {
	danger: 0xff4b3a,
	warn: 0xffc145,
	safe: 0x63e38f,
	info: 0x86c8ff,
	nature: 0x9be04f,
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const rad = (d) => (d * Math.PI) / 180;
function random(seed) {
	return () => {
		seed |= 0;
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
function canvasTexture(size, draw, repeat = 0) {
	const c = document.createElement('canvas');
	c.width = c.height = size;
	draw(c.getContext('2d'), size);
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	t.anisotropy = 4;
	if (repeat) {
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.repeat.set(repeat, repeat);
	}
	return t;
}

// Flagstones on a round platform, a carved border and moss creeping in from the edge.
function stoneTexture() {
	return canvasTexture(1024, (g, s) => {
		const rnd = random(7);
		g.fillStyle = '#4b463d';
		g.fillRect(0, 0, s, s);
		const cell = s / 14;
		for (let i = 0; i < 14; i++)
			for (let j = 0; j < 14; j++) {
				const jx = (rnd() - 0.5) * cell * 0.25,
					jy = (rnd() - 0.5) * cell * 0.25,
					w = cell * (0.86 + rnd() * 0.1),
					h = cell * (0.86 + rnd() * 0.1);
				const l = 52 + rnd() * 16;
				g.fillStyle = `hsl(${36 + rnd() * 10} ${10 + rnd() * 8}% ${l}%)`;
				g.beginPath();
				g.roundRect(i * cell + jx + 3, j * cell + jy + 3, w, h, 10);
				g.fill();
				g.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.08})`;
				g.beginPath();
				g.roundRect(i * cell + jx + 3, j * cell + jy + h * 0.55, w, h * 0.45, 10);
				g.fill();
			}
		const c = s / 2;
		const ring = (r, w, color) => {
			g.lineWidth = w;
			g.strokeStyle = color;
			g.beginPath();
			g.arc(c, c, r, 0, Math.PI * 2);
			g.stroke();
		};
		ring(c * 0.86, c * 0.13, '#3f4a44');
		ring(c * 0.86, c * 0.1, '#6d7f77');
		for (let k = 0; k < 40; k++) {
			const a = (k / 40) * Math.PI * 2;
			g.save();
			g.translate(c + Math.cos(a) * c * 0.86, c + Math.sin(a) * c * 0.86);
			g.rotate(a);
			g.fillStyle = '#9fb7a8';
			g.beginPath();
			g.ellipse(0, 0, c * 0.03, c * 0.012, 0, 0, Math.PI * 2);
			g.fill();
			g.restore();
		}
		ring(c * 0.36, c * 0.03, '#5c6a63');
		ring(c * 0.36, c * 0.015, '#8fa79a');
		const moss = g.createRadialGradient(c, c, c * 0.6, c, c, c);
		moss.addColorStop(0, 'rgba(60,90,40,0)');
		moss.addColorStop(1, 'rgba(60,90,40,0.55)');
		g.fillStyle = moss;
		g.fillRect(0, 0, s, s);
		const shade = g.createRadialGradient(c, c, 0, c, c, c);
		shade.addColorStop(0, 'rgba(255,240,210,0.10)');
		shade.addColorStop(1, 'rgba(0,0,0,0.25)');
		g.fillStyle = shade;
		g.fillRect(0, 0, s, s);
	});
}
function grassTexture() {
	return canvasTexture(
		512,
		(g, s) => {
			const rnd = random(11);
			g.fillStyle = '#34502a';
			g.fillRect(0, 0, s, s);
			for (let i = 0; i < 900; i++) {
				const x = rnd() * s,
					y = rnd() * s,
					r = 4 + rnd() * 22;
				g.fillStyle = `hsla(${78 + rnd() * 30} ${30 + rnd() * 20}% ${18 + rnd() * 16}% / ${0.25 + rnd() * 0.3})`;
				g.beginPath();
				g.arc(x, y, r, 0, Math.PI * 2);
				g.fill();
			}
			for (let i = 0; i < 40; i++) {
				g.fillStyle = `rgba(92,74,48,${0.15 + rnd() * 0.2})`;
				g.beginPath();
				g.arc(rnd() * s, rnd() * s, 10 + rnd() * 30, 0, Math.PI * 2);
				g.fill();
			}
		},
		6,
	);
}
// The top of a role token: its colour, a light rim and the role's sign.
function tokenTexture(kind) {
	const { color } = ROLE[kind];
	return canvasTexture(128, (g, s) => {
		const c = s / 2;
		g.fillStyle = color;
		g.beginPath();
		g.arc(c, c, c, 0, Math.PI * 2);
		g.fill();
		g.lineWidth = 9;
		g.strokeStyle = 'rgba(255,255,255,0.85)';
		g.beginPath();
		g.arc(c, c, c - 6, 0, Math.PI * 2);
		g.stroke();
		g.fillStyle = '#fff';
		g.strokeStyle = '#fff';
		g.lineWidth = 10;
		g.lineCap = 'round';
		g.lineJoin = 'round';
		g.beginPath();
		if (kind === 'tank') {
			g.moveTo(c, 30);
			g.lineTo(c + 30, 42);
			g.lineTo(c + 26, 74);
			g.quadraticCurveTo(c + 18, 94, c, 102);
			g.quadraticCurveTo(c - 18, 94, c - 26, 74);
			g.lineTo(c - 30, 42);
			g.closePath();
			g.fill();
		} else if (kind === 'healer') {
			g.fillRect(c - 10, 30, 20, 68);
			g.fillRect(c - 34, c - 10, 68, 20);
		} else if (kind === 'melee') {
			g.moveTo(38, 90);
			g.lineTo(92, 36);
			g.moveTo(90, 90);
			g.lineTo(36, 36);
			g.stroke();
		} else {
			g.arc(c - 8, c, 34, -1.2, 1.2);
			g.stroke();
			g.beginPath();
			g.moveTo(36, c);
			g.lineTo(98, c);
			g.stroke();
			g.beginPath();
			g.moveTo(98, c);
			g.lineTo(84, c - 12);
			g.moveTo(98, c);
			g.lineTo(84, c + 12);
			g.stroke();
		}
	});
}

// The name a boss's model is uploaded under: «Broodweaver Arrax» → broodweaver-arrax.
export const modelName = (name = '') =>
	name
		.normalize('NFD')
		.replace(/[\u0300-\u036f']/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 32);

// The real room: decode its quantized meshes into three.js geometry and a height lookup, so
// the raid stands on the terrain instead of a flat floor.
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
const scaled = (b64, k) => Float32Array.from(new Int16Array(bytes(b64)), (n) => n / k);
const indices = ({ b, d }) => (b === 16 ? new Uint16Array(bytes(d)) : new Uint32Array(bytes(d)));
export function buildRoom(room, loader) {
	const group = new THREE.Group();
	const R = room.R;
	const texture = (src, repeat = true) => {
		const t = loader.load(src);
		t.colorSpace = THREE.SRGBColorSpace;
		if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.anisotropy = 4;
		return t;
	};
	const pos = scaled(room.ground.p, 100),
		idx = indices(room.ground.i);
	const uv = new Float32Array((pos.length / 3) * 2);
	for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
		uv[j] = (pos[i] + R) / (2 * R);
		uv[j + 1] = 1 - (pos[i + 2] + R) / (2 * R);
	}
	const ground = new THREE.BufferGeometry();
	ground.setAttribute('position', new THREE.BufferAttribute(pos, 3));
	ground.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
	ground.setIndex(new THREE.BufferAttribute(idx, 1));
	ground.computeVertexNormals();
	const groundTex = texture(room.ground.tex, false);
	const groundMesh = new THREE.Mesh(
		ground,
		new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 }),
	);
	groundMesh.receiveShadow = true;
	group.add(groundMesh);
	const maps = room.tex.map((src) => texture(src));
	for (const m of room.meshes) {
		const g = new THREE.BufferGeometry();
		g.setAttribute('position', new THREE.BufferAttribute(scaled(m.p, 100), 3));
		g.setAttribute('uv', new THREE.BufferAttribute(scaled(m.u, 1000), 2));
		g.setIndex(new THREE.BufferAttribute(indices(m.i), 1));
		g.computeVertexNormals();
		const mesh = new THREE.Mesh(
			g,
			new THREE.MeshStandardMaterial({
				map: maps[m.t],
				roughness: 0.95,
				side: THREE.DoubleSide,
				alphaTest: m.a ? 0.5 : 0,
				transparent: false,
			}),
		);
		mesh.castShadow = mesh.receiveShadow = true;
		group.add(mesh);
	}
	// Height of the terrain on a half-yard grid (the highest triangle over each cell).
	const N = Math.ceil(R * 4),
		cell = (2 * R) / N;
	const height = new Float32Array(N * N).fill(-1e9);
	for (let k = 0; k < idx.length; k += 3) {
		const [a, b, c] = [idx[k], idx[k + 1], idx[k + 2]].map((n) => [
			pos[n * 3],
			pos[n * 3 + 1],
			pos[n * 3 + 2],
		]);
		const gx = (v) => (v + R) / cell;
		const x0 = Math.max(0, Math.floor(gx(Math.min(a[0], b[0], c[0])))),
			x1 = Math.min(N - 1, Math.ceil(gx(Math.max(a[0], b[0], c[0])))),
			z0 = Math.max(0, Math.floor(gx(Math.min(a[2], b[2], c[2])))),
			z1 = Math.min(N - 1, Math.ceil(gx(Math.max(a[2], b[2], c[2]))));
		const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
		if (!det) continue;
		for (let zi = z0; zi <= z1; zi++)
			for (let xi = x0; xi <= x1; xi++) {
				const x = xi * cell - R + cell / 2,
					z = zi * cell - R + cell / 2;
				const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / det;
				const l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / det;
				const l3 = 1 - l1 - l2;
				if (l1 < -0.05 || l2 < -0.05 || l3 < -0.05) continue;
				const y = l1 * a[1] + l2 * b[1] + l3 * c[1];
				const n = zi * N + xi;
				if (y > height[n]) height[n] = y;
			}
	}
	const heightAt = (x, z) => {
		const xi = Math.floor((x + R) / cell),
			zi = Math.floor((z + R) / cell);
		if (xi < 0 || zi < 0 || xi >= N || zi >= N) return 0;
		const h = height[zi * N + xi];
		return h > -1e8 ? h : 0;
	};
	return { group, heightAt };
}

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function mountWalk(
	host,
	walk,
	{ audio, bodyUrl, bodyFor, bossName, total, room, models = {} },
) {
	const R = walk.arena.radius;
	host.classList.add('gw');
	// A video player: the scene with its controls under it and, beside it, the steps (each
	// with its time; the current one opens to its script, sentence by sentence).
	const stepEnd = (i) => walk.steps[i + 1]?.at ?? total;
	const svg = (d, cls = '') =>
		`<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ''}><path d="${d}"/></svg>`;
	const ICON = {
		play: 'M8 5v14l11-7z',
		pause: 'M8 5v14M16 5v14',
		prev: 'M6 5v14M19 5 9 12l10 7z',
		next: 'M18 5v14M5 5l10 7-10 7z',
		cc: 'M3 6h18v12H3zM10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3',
		vol: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11',
		mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6',
		full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
		plus: 'M12 5v14M5 12h14',
		minus: 'M5 12h14',
		turnLeft: 'M9 4 4 9l5 5M4 9h10a6 6 0 0 1 0 12h-3',
		turnRight: 'M15 4l5 5-5 5M20 9H10a6 6 0 0 0 0 12h3',
	};
	host.innerHTML = `<div class="gw-main">
	<div class="gw-stage">
		<canvas class="gw-canvas" aria-hidden="true"></canvas>
		<div class="gw-labels" aria-hidden="true"></div>
		<div class="gw-head" hidden><small></small><strong></strong></div>
		<p class="gw-sub" aria-live="polite" hidden></p>
		<div class="gw-cam" role="group" aria-label="Cámara">
			<button type="button" class="gw-btn is-flat" data-cam-zoom="0.8" aria-label="Acercar" title="Acercar (+)">${svg(ICON.plus, 'is-line')}</button>
			<button type="button" class="gw-btn is-flat" data-cam-zoom="1.25" aria-label="Alejar" title="Alejar (−)">${svg(ICON.minus, 'is-line')}</button>
			<button type="button" class="gw-btn is-flat" data-cam-turn="-30" aria-label="Girar a la izquierda" title="Girar a la izquierda (Q)">${svg(ICON.turnLeft, 'is-line')}</button>
			<button type="button" class="gw-btn is-flat" data-cam-turn="30" aria-label="Girar a la derecha" title="Girar a la derecha (E)">${svg(ICON.turnRight, 'is-line')}</button>
			<button type="button" class="gw-cam-reset" data-cam-reset hidden>Cámara de la guía</button>
		</div>
		<p class="gw-cam-hint" aria-hidden="true">Arrastra para girar · rueda o pellizca para el zoom</p>
		<div class="gw-cover">
			<img alt="" decoding="async">
			<strong></strong>
			<button type="button" class="gw-start" data-walk-play>${svg(ICON.play)}Ver el recorrido</button>
			<button type="button" class="gw-summary" data-walk-step="${walk.steps.length - 1}">Ver el resumen</button>
			<small>${walk.steps.length} pasos · ${Math.round(total / 60)} min · con voz</small>
		</div>
	</div>
	<div class="gw-bar">
		<button type="button" class="gw-btn" data-walk-prev aria-label="Paso anterior" title="Paso anterior (←)">${svg(ICON.prev)}</button>
		<button type="button" class="gw-btn gw-toggle" data-walk-play aria-label="Reproducir" title="Reproducir (espacio)">${svg(ICON.play)}</button>
		<button type="button" class="gw-btn" data-walk-next aria-label="Paso siguiente" title="Paso siguiente (→)">${svg(ICON.next)}</button>
		<div class="gw-track">
			<div class="gw-segs" aria-hidden="true">${walk.steps.map(() => '<i><b></b></i>').join('')}</div>
			<input type="range" class="gw-seek" min="0" max="${Math.ceil(total * 10)}" value="0" aria-label="Momento del recorrido">
		</div>
		<span class="gw-time"><b>0:00</b> / ${fmtTime(total)}</span>
		<button type="button" class="gw-btn is-flat" data-walk-cc aria-pressed="true" aria-label="Subtítulos" title="Subtítulos (C)">${svg(ICON.cc)}</button>
		<button type="button" class="gw-btn is-flat gw-rate" data-walk-rate aria-label="Velocidad" title="Velocidad">1×</button>
		<span class="gw-vol">
			<button type="button" class="gw-btn is-flat" data-walk-mute aria-label="Silenciar" title="Silenciar (M)">${svg(ICON.vol)}</button>
			<input type="range" class="gw-volume" min="0" max="100" value="100" aria-label="Volumen">
		</span>
		<button type="button" class="gw-btn is-flat gw-full" aria-label="Pantalla completa" title="Pantalla completa (F)">${svg(ICON.full)}</button>
	</div>
</div>
<aside class="gw-side" aria-label="Pasos">
	<header><strong>Pasos</strong><small>Pulsa un paso para saltar a él. Las flechas pasan de paso y el espacio pausa. Arrastra la sala para girarla y usa la rueda para el zoom.</small></header>
	<ol class="gw-steps">${walk.steps
		.map(
			(s, i) =>
				`<li><button type="button" data-walk-step="${i}"><small>${i + 1}</small><span></span><time>${fmtTime(s.at)}</time><i class="gw-prog" aria-hidden="true"></i></button><ol class="gw-script" hidden></ol></li>`,
		)
		.join('')}</ol>
</aside>`;
	// Each step's piece of the timeline, as long as the step (set here: the CSP blocks inline styles).
	host.querySelectorAll('.gw-segs i').forEach((el, i) => {
		el.style.flex = `${Math.max(0.5, stepEnd(i) - walk.steps[i].at)} 1 0`;
	});
	walk.steps.forEach((s, i) => {
		host.querySelector(`.gw-steps [data-walk-step="${i}"] span`).textContent = s.title;
		// Its script: the sentences the voice says during this step; one click goes there.
		const script = host.querySelectorAll('.gw-script')[i];
		walk.lines.forEach((l, n) => {
			if (l.at < s.at - 0.05 || l.at >= stepEnd(i) - 0.05) return;
			const li = document.createElement('li');
			const b = document.createElement('button');
			b.type = 'button';
			b.dataset.walkLine = String(n);
			b.textContent = l.text;
			li.append(b);
			script.append(li);
		});
	});
	host.querySelector('.gw-cover img').src = bodyUrl;
	host.querySelector('.gw-cover strong').textContent = bossName;
	const stage = host.querySelector('.gw-stage'),
		canvas = host.querySelector('canvas'),
		labelLayer = host.querySelector('.gw-labels'),
		head = host.querySelector('.gw-head'),
		sub = host.querySelector('.gw-sub'),
		cover = host.querySelector('.gw-cover'),
		seek = host.querySelector('.gw-seek'),
		timeOut = host.querySelector('.gw-time');

	let renderer;
	try {
		renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	} catch {
		host.innerHTML = '';
		return null;
	}
	renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.05;
	const scene = new THREE.Scene();
	scene.background = new THREE.Color(0x0b121b);
	scene.fog = new THREE.Fog(0x0b121b, 90, 190);
	const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 400);

	scene.add(new THREE.HemisphereLight(0xbcd2ff, 0x2a2416, 1.25));
	const sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
	sun.position.set(-30, 60, 25);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	Object.assign(sun.shadow.camera, { left: -R - 8, right: R + 8, top: R + 8, bottom: -R - 8 });
	sun.shadow.bias = -0.0005;
	scene.add(sun);

	const flames = [];
	let fl = () => 0.62;
	// Shared with the actors (the treant adds), so it lives outside the drawn arena.
	const barkMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1 });
	if (room) {
		const built = buildRoom(room, new THREE.TextureLoader());
		scene.add(built.group);
		fl = (x, y) => built.heightAt(x, y) + 0.05;
		scene.fog = new THREE.Fog(0x0b121b, room.R * 1.4, room.R * 3);
	} else {
		// The island: grass with an earthen side, the stone platform and its carved rim.
		const island = new THREE.Mesh(new THREE.CylinderGeometry(R + 24, R + 17, 7, 72, 1), [
			new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }),
			new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 }),
			new THREE.MeshStandardMaterial({ color: 0x2b2016 }),
		]);
		island.position.y = -3.5;
		island.receiveShadow = true;
		scene.add(island);
		const platform = new THREE.Mesh(new THREE.CylinderGeometry(R, R + 0.6, 0.6, 96, 1), [
			new THREE.MeshStandardMaterial({ color: 0x5d5a52, roughness: 0.95 }),
			new THREE.MeshStandardMaterial({ map: stoneTexture(), roughness: 0.92 }),
			new THREE.MeshStandardMaterial({ color: 0x3a3731 }),
		]);
		platform.position.y = 0.3;
		platform.receiveShadow = true;
		scene.add(platform);
		const rim = new THREE.Mesh(
			new THREE.TorusGeometry(R, 0.55, 10, 120),
			new THREE.MeshStandardMaterial({ color: 0x7c8a80, roughness: 0.8 }),
		);
		rim.rotation.x = -Math.PI / 2;
		rim.position.y = 0.6;
		rim.castShadow = rim.receiveShadow = true;
		scene.add(rim);

		// Scenery: pines and rocks around (none on the camera's side, so they never hide the
		// fight), broken columns at the edge and two braziers at the entrance.
		const rnd = random(3);
		const pineMat = new THREE.MeshStandardMaterial({
			color: 0x24402c,
			roughness: 1,
			flatShading: true,
		});
		const rockMat = new THREE.MeshStandardMaterial({
			color: 0x6b6a66,
			roughness: 1,
			flatShading: true,
		});
		for (let i = 0; i < 46; i++) {
			const a = rad(200 + rnd() * 140);
			const d = R + 7 + rnd() * 15;
			const h = 7 + rnd() * 9;
			const tree = new THREE.Group();
			const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.5, 6), barkMat);
			trunk.position.y = 1.2;
			tree.add(trunk);
			for (let k = 0; k < 3; k++) {
				const cone = new THREE.Mesh(
					new THREE.ConeGeometry(h * (0.32 - k * 0.07), h * 0.45, 7),
					pineMat,
				);
				cone.position.y = 2.3 + k * h * 0.22 + h * 0.2;
				cone.castShadow = true;
				tree.add(cone);
			}
			tree.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
			scene.add(tree);
		}
		for (let i = 0; i < 22; i++) {
			const a = rnd() * Math.PI * 2;
			if (Math.sin(a) > 0.55) continue;
			const d = R + 3 + rnd() * 18;
			const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 + rnd() * 1.8, 0), rockMat);
			rock.position.set(Math.cos(a) * d, 0.3, Math.sin(a) * d);
			rock.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
			rock.scale.y = 0.6;
			rock.castShadow = true;
			scene.add(rock);
		}
		const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8b8a80, roughness: 0.9 });
		for (const deg of [-135, -45, -100, -80]) {
			const h = deg === -100 || deg === -80 ? 6 : 3 + rnd() * 3;
			const col = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.15, h, 10), stoneMat);
			col.position.set(Math.cos(rad(deg)) * (R + 2.2), h / 2, Math.sin(rad(deg)) * (R + 2.2));
			col.castShadow = true;
			scene.add(col);
		}
		for (const x of [-7, 7]) {
			const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.4, 1.6, 10), barkMat);
			bowl.position.set(x, 1.2, R - 1.2);
			bowl.castShadow = true;
			scene.add(bowl);
			const flame = new THREE.Mesh(
				new THREE.ConeGeometry(0.6, 1.8, 8),
				new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9 }),
			);
			flame.position.set(x, 2.8, R - 1.2);
			scene.add(flame);
			const light = new THREE.PointLight(0xff9a3c, 30, 18, 1.6);
			light.position.set(x, 3.5, R - 1.2);
			scene.add(light);
			flames.push({ flame, light });
		}
	}

	// HTML labels that follow a point of the scene.
	const labels = [];
	function label(cls, text) {
		const el = document.createElement('span');
		el.className = 'gw-label ' + cls;
		el.textContent = text;
		labelLayer.append(el);
		const l = { el, pos: new THREE.Vector3(), on: false };
		labels.push(l);
		return l;
	}

	// Actors.
	const tokenMats = {};
	const sideMats = {};
	const roleMat = (kind) => {
		tokenMats[kind] ||= new THREE.MeshStandardMaterial({
			map: tokenTexture(kind),
			roughness: 0.6,
			transparent: true,
		});
		sideMats[kind] ||= new THREE.MeshStandardMaterial({
			color: new THREE.Color(ROLE[kind].color).multiplyScalar(0.55),
			roughness: 0.6,
			transparent: true,
		});
		return [sideMats[kind], tokenMats[kind], sideMats[kind]];
	};
	// A boss with no picture: a stone colossus or a glowing crystal, drawn from primitives.
	function bossShape(shape) {
		const g = new THREE.Group();
		if (shape === 'crystal') {
			const glow = new THREE.MeshStandardMaterial({
				color: 0xb48cff,
				emissive: 0x6a3fd0,
				emissiveIntensity: 0.9,
				roughness: 0.25,
				metalness: 0.1,
				flatShading: true,
				transparent: true,
				opacity: 0.92,
			});
			const core = new THREE.Mesh(new THREE.ConeGeometry(1.8, 6, 6), glow);
			core.position.y = 6.5;
			const tip = new THREE.Mesh(new THREE.ConeGeometry(1.8, 3, 6), glow);
			tip.rotation.x = Math.PI;
			tip.position.y = 2;
			const wings = [-1, 1].map((side) => {
				const w = new THREE.Mesh(new THREE.ConeGeometry(0.9, 5, 4), glow);
				w.rotation.z = side * 1.05;
				w.position.set(side * 2.6, 6.2, 0);
				return w;
			});
			g.add(core, tip, ...wings);
		} else {
			const stone = new THREE.MeshStandardMaterial({
				color: 0x6d625a,
				roughness: 0.95,
				flatShading: true,
			});
			const lava = new THREE.MeshStandardMaterial({
				color: 0x3a2a22,
				emissive: 0xff5a1a,
				emissiveIntensity: 0.55,
				roughness: 0.8,
				flatShading: true,
			});
			const part = (geo, mat, x, y, z, s = 1) => {
				const m = new THREE.Mesh(geo, mat);
				m.position.set(x, y, z);
				m.scale.setScalar(s);
				m.castShadow = true;
				g.add(m);
			};
			part(new THREE.DodecahedronGeometry(2.6, 0), stone, 0, 6.2, 0);
			part(new THREE.DodecahedronGeometry(1.4, 0), lava, 0, 9.3, 0.2);
			part(new THREE.DodecahedronGeometry(1.5, 0), stone, -3.2, 6.8, 0);
			part(new THREE.DodecahedronGeometry(1.5, 0), stone, 3.2, 6.8, 0);
			part(new THREE.DodecahedronGeometry(1.3, 0), lava, -3.6, 4.2, 0.3);
			part(new THREE.DodecahedronGeometry(1.3, 0), lava, 3.6, 4.2, 0.3);
			part(new THREE.DodecahedronGeometry(1.4, 0), stone, -1.3, 2.2, 0);
			part(new THREE.DodecahedronGeometry(1.4, 0), stone, 1.3, 2.2, 0);
		}
		return g;
	}
	const loader = new THREE.TextureLoader();
	const gltf = new THREE.GLTFLoader().setMeshoptDecoder(THREE.MeshoptDecoder);
	// The model stands «height» yards tall on its feet, turned «yaw» degrees so that it looks
	// where the boss's arrow points; once it is in, the picture goes.
	function loadModel(actor, model, facing) {
		gltf.load(
			model.url,
			({ scene, animations }) => {
				scene.traverse((o) => {
					if (o.isMesh) {
						o.castShadow = true;
						o.frustumCulled = false;
						if (o.material) o.material.side = THREE.FrontSide;
					}
				});
				const box = new THREE.Box3().setFromObject(scene);
				const tall = box.max.y - box.min.y || 1;
				const k = (model.height || 6) / tall;
				const holder = new THREE.Group();
				scene.scale.setScalar(k);
				scene.position.set(
					(-(box.min.x + box.max.x) / 2) * k,
					-box.min.y * k,
					(-(box.min.z + box.max.z) / 2) * k,
				);
				holder.add(scene);
				// glTF models look towards +z, the boss's arrow towards -z.
				holder.rotation.y = Math.PI + rad(model.yaw || 0);
				facing.add(holder);
				const mixer = new THREE.AnimationMixer(scene);
				const clips = {};
				for (const clip of animations) {
					const action = mixer.clipAction(clip);
					action.play();
					action.weight = 0;
					clips[clip.name] = { action, dur: clip.duration || 1 };
				}
				actor.anim = { mixer, clips, last: null };
				if (actor.sprite) actor.sprite.visible = false;
				if (actor.placeholder) actor.placeholder.visible = false;
				actor.sprite = null;
				actor.tagY = Math.max(actor.tagY, (model.height || 6) + 1.5);
			},
			undefined,
			() => {},
		);
	}
	// The boss's casts: every cone or burst that comes from it (or is anchored on it).
	const castsOf = (id) =>
		walk.fx
			.filter((f) => (f.kind === 'cone' || f.kind === 'burst') && (f.from === id || f.id === id))
			.map((f) => ({ at: f.at, clip: f.kind === 'cone' ? 'cast' : 'castOmni' }))
			.sort((x, y) => x.at - y.at);
	// Which clip it plays at second t of the walk, and how far into it: a function of t, so
	// seeking shows the right pose. Paused, it only breathes.
	function poseModel(a, t, p, now, playing) {
		const { clips, mixer } = a.anim;
		const has = (n) => clips[n];
		let name = 'idle',
			local = now / 1000;
		a.casts ??= castsOf(a.id);
		const cast = [...a.casts]
			.reverse()
			.find((c) => c.at <= t && t < c.at + (has(c.clip)?.dur ?? 0));
		if (!playing && !p.moving) name = 'idle';
		else if (cast && has(cast.clip)) {
			name = cast.clip;
			local = t - cast.at;
		} else if (p.moving) {
			name = has('walk') ? 'walk' : 'run';
			local = t;
		} else if (has('attack')) {
			// It swings at its tank every 2.5 s.
			const k = t % 2.5;
			if (k < clips.attack.dur) {
				name = 'attack';
				local = k;
			}
		}
		if (!has(name)) name = Object.keys(clips)[0];
		for (const [n, c] of Object.entries(clips)) c.action.weight = n === name ? 1 : 0;
		const c = clips[name];
		c.action.time =
			name === 'cast' || name === 'castOmni' ? Math.min(local, c.dur - 0.01) : local % c.dur;
		mixer.update(0);
	}
	const bossCount = walk.actors.filter((a) => a.kind === 'boss').length;
	const actors = walk.actors.map((a) => {
		const group = new THREE.Group();
		const actor = { ...a, group, moves: [], role: a.kind };
		if (a.kind === 'boss') {
			const shadow = new THREE.Mesh(
				new THREE.CircleGeometry(3.4, 40),
				new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45 }),
			);
			shadow.rotation.x = -Math.PI / 2;
			shadow.position.y = 0.02;
			group.add(shadow);
			const ring = new THREE.Mesh(
				new THREE.RingGeometry(3.3, 3.7, 48),
				new THREE.MeshBasicMaterial({ color: 0xff7040, transparent: true, opacity: 0.8 }),
			);
			ring.rotation.x = -Math.PI / 2;
			ring.position.y = 0.03;
			group.add(ring);
			const arrow = new THREE.Mesh(
				new THREE.ConeGeometry(0.9, 2.2, 3),
				new THREE.MeshBasicMaterial({ color: 0xff7040 }),
			);
			arrow.rotation.set(-Math.PI / 2, 0, 0);
			const facing = new THREE.Group();
			arrow.position.set(0, 0.1, -4.8);
			facing.add(arrow);
			group.add(facing);
			actor.facing = facing;
			// Its picture: the guide's boss, or this actor's own NPC; with no picture, a shape.
			const url = a.npc ? bodyFor?.(a.npc) : a.shape ? null : bodyUrl;
			if (url) {
				const sprite = new THREE.Mesh(
					new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
					new THREE.MeshBasicMaterial({
						transparent: true,
						alphaTest: 0.35,
						side: THREE.DoubleSide,
					}),
				);
				sprite.visible = false;
				loader.load(url, (tex) => {
					tex.colorSpace = THREE.SRGBColorSpace;
					sprite.material.map = tex;
					sprite.material.needsUpdate = true;
					const h = 11;
					sprite.scale.set((h * tex.image.width) / tex.image.height, h, 1);
					sprite.position.y = -0.1;
					sprite.visible = true;
				});
				group.add(sprite);
				actor.sprite = sprite;
			} else {
				// With no picture, a shape that its model replaces once loaded.
				const shape = bossShape(a.shape);
				group.add(shape);
				actor.placeholder = shape;
			}
			// Its animated model: the one named by the actor, the one named after it
			// («Broodweaver Arrax» → broodweaver-arrax) or «boss» when the fight has only one.
			const model =
				models[a.model] || models[modelName(a.name)] || (bossCount === 1 ? models.boss : undefined);
			if (model?.url) loadModel(actor, model, facing);
			actor.tag = label('is-boss', a.name || bossName);
			actor.tagY = 12;
		} else if (a.kind === 'add') {
			// A treant by default; «soldier» for armed adds.
			const soldier = a.shape === 'soldier';
			const body = soldier
				? new THREE.Mesh(
						new THREE.CylinderGeometry(0.45, 0.65, 2, 8),
						new THREE.MeshStandardMaterial({ color: 0x5b4f6e, roughness: 0.7, flatShading: true }),
					)
				: new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 2, 7), barkMat);
			body.position.y = 1;
			const head = soldier
				? new THREE.Mesh(
						new THREE.SphereGeometry(0.55, 10, 8),
						new THREE.MeshStandardMaterial({ color: 0x9a8fb0, roughness: 0.5, metalness: 0.3 }),
					)
				: new THREE.Mesh(
						new THREE.IcosahedronGeometry(1.2, 0),
						new THREE.MeshStandardMaterial({ color: 0x5f8f3a, roughness: 1, flatShading: true }),
					);
			head.position.y = soldier ? 2.5 : 2.6;
			for (const m of [body, head]) m.castShadow = true;
			const base = new THREE.Mesh(
				new THREE.RingGeometry(0.9, 1.25, 24),
				new THREE.MeshBasicMaterial({
					color: soldier ? 0xe0604f : 0x9be04f,
					transparent: true,
					opacity: 0.8,
				}),
			);
			base.rotation.x = -Math.PI / 2;
			base.position.y = 0.04;
			// Its animated model, as for the boss: the one it names or the one named after it
			// («Lair Guard» → lair-guard). The shape stands in until it arrives.
			const model = models[a.model] || models[modelName(a.name)];
			if (model?.url) {
				const shape = new THREE.Group();
				shape.add(body, head);
				const facing = new THREE.Group();
				group.add(shape, facing, base);
				actor.placeholder = shape;
				actor.facing = facing;
				loadModel(actor, model, facing);
				actor.tagY = 3;
			} else group.add(body, head, base);
		} else {
			const disc = new THREE.Mesh(
				new THREE.CylinderGeometry(1.15, 1.15, 0.45, 32),
				roleMat(a.kind),
			);
			disc.position.y = 0.3;
			disc.castShadow = true;
			group.add(disc);
			actor.disc = disc;
			if (a.label) {
				actor.tag = label('is-' + a.kind, a.label);
				actor.tagY = 2.1;
			}
		}
		group.position.set(a.x, fl(a.x, a.y), a.y);
		scene.add(group);
		return actor;
	});
	const byId = new Map(actors.map((a) => [a.id, a]));
	for (const m of walk.moves) byId.get(m.id)?.moves.push(m);
	for (const a of actors) a.moves.sort((p, q) => p.at - q.at);
	const where = (a, t) => {
		let x = a.x,
			y = a.y,
			moving = false;
		for (const m of a.moves) {
			if (t <= m.at) break;
			const k = clamp((t - m.at) / (m.dur || 1.5));
			if (k < 1) moving = true;
			x += (m.x - x) * ease(k);
			y += (m.y - y) * ease(k);
		}
		return { x, y, moving };
	};

	// Effects, created when first needed.
	const fxObjects = new Map();
	const fxMat = (tone, opacity) =>
		new THREE.MeshBasicMaterial({
			color: TONE[tone] ?? TONE.danger,
			transparent: true,
			opacity,
			depthWrite: false,
			side: THREE.DoubleSide,
		});
	function makeFx(f) {
		const g = new THREE.Group();
		const o = { group: g };
		const flat = (mesh, y = 0.05) => {
			mesh.rotation.x = -Math.PI / 2;
			mesh.position.y = y;
			g.add(mesh);
			return mesh;
		};
		if (f.kind === 'ring') {
			o.edge = flat(
				new THREE.Mesh(new THREE.RingGeometry(f.r - 0.3, f.r, 72), fxMat(f.tone, 0.9)),
				0.07,
			);
			o.fill = flat(new THREE.Mesh(new THREE.CircleGeometry(f.r, 72), fxMat(f.tone, 0.14)), 0.06);
		} else if (f.kind === 'cone') {
			const spread = rad(f.spread || 90);
			const start = -rad(f.a ?? -90) - spread / 2;
			o.fill = flat(
				new THREE.Mesh(new THREE.CircleGeometry(f.r, 40, start, spread), fxMat(f.tone, 0.3)),
				0.08,
			);
			o.edge = flat(
				new THREE.Mesh(
					new THREE.RingGeometry(f.r - 0.35, f.r, 40, 1, start, spread),
					fxMat(f.tone, 0.95),
				),
				0.09,
			);
		} else if (f.kind === 'burst') {
			const m = fxMat(f.tone, 0.5);
			m.blending = THREE.AdditiveBlending;
			o.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m);
			g.add(o.ball);
			o.edge = flat(new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 64), fxMat(f.tone, 0.9)), 0.08);
		} else if (f.kind === 'root') {
			const m = new THREE.MeshStandardMaterial({
				color: 0x5c8a2e,
				roughness: 1,
				flatShading: true,
			});
			const torus = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.2, 6, 18), m);
			torus.rotation.x = -Math.PI / 2;
			torus.position.y = 0.4;
			g.add(torus);
			for (let i = 0; i < 7; i++) {
				const spike = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.6, 5), m);
				const a = (i / 7) * Math.PI * 2;
				spike.position.set(Math.cos(a) * 1.4, 0.9, Math.sin(a) * 1.4);
				spike.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
				g.add(spike);
			}
			o.spin = torus;
		} else if (f.kind === 'mark') {
			const m = fxMat(f.tone || 'warn', 0.35);
			m.blending = THREE.AdditiveBlending;
			o.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 9, 24, 1, true), m);
			o.beam.position.y = 4.5;
			o.halo = new THREE.Mesh(
				new THREE.TorusGeometry(1.1, 0.14, 8, 32),
				fxMat(f.tone || 'warn', 1),
			);
			o.halo.rotation.x = -Math.PI / 2;
			o.halo.position.y = 3.4;
			g.add(o.beam, o.halo);
		} else if (f.kind === 'beam') {
			const m = fxMat(f.tone || 'info', 0.85);
			m.blending = THREE.AdditiveBlending;
			o.line = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1, 8, 1, true), m);
			g.add(o.line);
		} else if (f.kind === 'path') {
			const [x0, y0] = f.from,
				[x1, y1] = f.to;
			const len = Math.hypot(x1 - x0, y1 - y0);
			const ang = Math.atan2(y1 - y0, x1 - x0);
			const body = flat(
				new THREE.Mesh(
					new THREE.PlaneGeometry(Math.max(0.1, len - 1.6), 0.55),
					fxMat(f.tone || 'safe', 0.75),
				),
				0.1,
			);
			body.position.set((Math.cos(ang) * (len - 1.6)) / 2, 0.1, (Math.sin(ang) * (len - 1.6)) / 2);
			body.rotation.z = -ang;
			const tip = flat(
				new THREE.Mesh(new THREE.CircleGeometry(1, 3), fxMat(f.tone || 'safe', 0.9)),
				0.1,
			);
			tip.position.set(Math.cos(ang) * (len - 0.9), 0.1, Math.sin(ang) * (len - 0.9));
			tip.rotation.z = -ang;
			g.position.set(x0, fl(x0, y0), y0);
			o.fixed = true;
		}
		if (f.kind === 'count' || f.kind === 'tag')
			o.label = label(`is-${f.kind} is-${f.tone || 'info'}`, f.text || '');
		scene.add(g);
		return o;
	}

	// Camera: holds each keyframe and glides to the next over its «dur».
	const cams = [...walk.cams].sort((a, b) => a.at - b.at);
	const pose = (c) => ({ x: c.x, y: c.y, dist: c.dist, tilt: c.tilt, yaw: c.yaw });
	function cameraAt(t) {
		let k = 0;
		for (let i = 0; i < cams.length; i++) if (cams[i].at <= t) k = i;
		const to = pose(cams[k]);
		if (k === 0 || t >= cams[k].at + (cams[k].dur ?? 2.5)) return to;
		const from = pose(cams[k - 1]);
		const e = ease(clamp((t - cams[k].at) / (cams[k].dur ?? 2.5)));
		const mix = {};
		for (const key of Object.keys(to)) mix[key] = from[key] + (to[key] - from[key]) * e;
		return mix;
	}
	const target = new THREE.Vector3();
	let viewYaw = 0;
	// The viewer's own camera, on top of the guide's: dragging turns the room, the wheel or a
	// pinch zooms. It follows the guide's shots while it lasts, and «Cámara de la guía» drops it.
	const view = { yaw: 0, tilt: 0, zoom: 1 };
	const own = () => view.yaw !== 0 || view.tilt !== 0 || view.zoom !== 1;
	function placeCamera(t, now) {
		const c = cameraAt(t);
		const drift = reduced || own() ? 0 : Math.sin(now / 9000) * 2.5;
		const tilt = rad(clamp(c.tilt + view.tilt, 15, 88)),
			yaw = rad(c.yaw + view.yaw + drift);
		// The shots are framed for a wide stage; a tall one (a phone) sees less across, so it
		// stands a little farther back to keep the raid in the picture.
		const dist = c.dist * view.zoom * (camera.aspect < 1 ? 1.3 : 1);
		target.set(c.x, 0, c.y);
		camera.position.set(
			c.x + Math.sin(yaw) * Math.cos(tilt) * dist,
			Math.sin(tilt) * dist,
			c.y + Math.cos(yaw) * Math.cos(tilt) * dist,
		);
		camera.lookAt(target);
		viewYaw = yaw;
	}

	// Who is highlighted («Voy de»): the other roles fade a little.
	let role = 'all';
	function paintRole() {
		for (const kind of Object.keys(ROLE)) {
			const on = role === 'all' || role === kind;
			if (tokenMats[kind]) tokenMats[kind].opacity = sideMats[kind].opacity = on ? 1 : 0.35;
		}
		for (const a of actors)
			if (a.tag && ROLE[a.kind])
				a.tag.el.classList.toggle('is-dim', role !== 'all' && role !== a.kind);
	}

	const project = new THREE.Vector3(),
		UP = new THREE.Vector3(0, 1, 0),
		dir = new THREE.Vector3();
	function draw(t, now) {
		placeCamera(t, now);
		for (const a of actors) {
			// An add with a model dies where it stood instead of vanishing (unless it «leaves»).
			const death = a.kind === 'add' && !a.leaves ? a.anim?.clips.death : null;
			const dying = death && a.until != null && t >= a.until && t < a.until + death.dur + 0.6;
			const alive = dying || ((a.from ?? -1) <= t && t < (a.until ?? Infinity));
			a.group.visible = alive;
			if (!alive) {
				if (a.tag) a.tag.on = false;
				continue;
			}
			const p = where(a, t);
			const born = clamp((t - (a.from ?? -10)) / 0.5);
			a.group.scale.setScalar(0.2 + 0.8 * ease(born));
			const hop = p.moving && !reduced && !a.anim ? Math.abs(Math.sin(now / 110)) * 0.35 : 0;
			a.group.position.set(p.x, fl(p.x, p.y) + hop, p.y);
			a.now = p;
			// The sign on each token reads upright from wherever the camera is.
			if (a.disc) a.disc.rotation.y = Math.PI / 2 + viewYaw;
			if (a.facing) {
				// Walking, it looks where it goes; standing, where the guide turns it.
				let face = a.face ?? -90;
				// One the guide does not turn looks at the nearest player: a boss, at its tank.
				if (a.face == null) {
					let best = Infinity;
					for (const b of actors) {
						if (a.kind === 'boss' ? b.kind !== 'tank' : !ROLE[b.kind]) continue;
						if ((b.from ?? -1) > t || t >= (b.until ?? Infinity)) continue;
						const q = where(b, t);
						const d = Math.hypot(q.x - p.x, q.y - p.y);
						if (d < best && d > 0.1) {
							best = d;
							face = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
						}
					}
				}
				if (p.moving && a.anim) {
					const q = where(a, t - 0.2);
					if (Math.hypot(p.x - q.x, p.y - q.y) > 0.01)
						face = (Math.atan2(p.y - q.y, p.x - q.x) * 180) / Math.PI;
				}
				a.facing.rotation.y = -rad(face + 90);
			}
			if (dying) {
				for (const [n, c] of Object.entries(a.anim.clips)) c.action.weight = n === 'death' ? 1 : 0;
				death.action.time = Math.min(t - a.until, death.dur - 0.01);
				a.anim.mixer.update(0);
			} else if (a.anim) poseModel(a, t, p, now, clock.playing);
			// The boss is a standee that always faces the camera, standing on its feet.
			if (a.sprite) a.sprite.quaternion.copy(camera.quaternion);
			if (a.tag) {
				a.tag.on = true;
				a.tag.pos.set(p.x, fl(p.x, p.y) + a.tagY, p.y);
			}
		}
		walk.fx.forEach((f, i) => {
			const live = f.at <= t && t < f.until;
			let o = fxObjects.get(i);
			if (!live) {
				if (o) {
					o.group.visible = false;
					if (o.label) o.label.on = false;
				}
				return;
			}
			if (!o) fxObjects.set(i, (o = makeFx(f)));
			const u = clamp((t - f.at) / (f.until - f.at));
			const fade = Math.min(1, (t - f.at) / 0.25, (f.until - t) / 0.3);
			o.group.visible = true;
			const anchor = f.id ? byId.get(f.id)?.now : null;
			const x = anchor ? anchor.x : (f.x ?? 0),
				y = anchor ? anchor.y : (f.y ?? 0);
			if (!o.fixed) o.group.position.set(x, fl(x, y), y);
			const pulse = reduced ? 1 : 0.75 + 0.25 * Math.sin(now / 160);
			if (f.kind === 'ring') {
				o.edge.material.opacity = 0.9 * fade * pulse;
				o.fill.material.opacity = 0.16 * fade;
			} else if (f.kind === 'cone') {
				const strike = u > 0.82;
				o.fill.material.opacity = (strike ? 0.55 : 0.12 + 0.2 * u) * fade;
				o.edge.material.opacity = 0.95 * fade;
			} else if (f.kind === 'burst') {
				const r = (f.r || 10) * ease(clamp(u * 1.6));
				o.ball.scale.set(r, r * 0.45, r);
				o.ball.material.opacity = 0.55 * (1 - u);
				o.edge.scale.setScalar(Math.max(0.01, r));
				o.edge.material.opacity = 0.9 * (1 - u);
			} else if (f.kind === 'root') {
				o.group.scale.setScalar(0.4 + 0.6 * ease(clamp(u * 6)));
			} else if (f.kind === 'mark') {
				o.halo.rotation.z = now / 400;
				o.beam.material.opacity = 0.25 * fade * pulse;
				o.halo.material.opacity = fade;
			} else if (f.kind === 'beam') {
				const a = byId.get(f.from)?.now,
					b = byId.get(f.to)?.now;
				if (a && b) {
					const len = Math.hypot(b.x - a.x, b.y - a.y);
					o.group.position.set(a.x, fl(a.x, a.y) + 1.2, a.y);
					o.line.scale.set(1, Math.max(0.01, len), 1);
					o.line.position.set((b.x - a.x) / 2, 0, (b.y - a.y) / 2);
					if (len > 0.01)
						o.line.quaternion.setFromUnitVectors(UP, dir.set(b.x - a.x, 0, b.y - a.y).normalize());
					o.line.material.opacity = 0.85 * fade * pulse;
				}
			} else if (f.kind === 'path') {
				o.group.children.forEach((m) => (m.material.opacity = 0.8 * fade));
			}
			if (o.label) {
				o.label.on = true;
				o.label.pos.set(x, fl(x, y) + (f.kind === 'count' ? 4.6 : f.id ? 3.6 : 1.5), y);
				o.label.el.style.opacity = String(fade);
				if (f.kind === 'count')
					o.label.el.textContent = String(Math.max(0, Math.ceil(f.until - t)));
			}
		});
		flames.forEach(({ flame, light }, i) => {
			const k = reduced ? 1 : 0.85 + 0.15 * Math.sin(now / 90 + i * 2) * Math.sin(now / 37 + i);
			flame.scale.set(1, k, 1);
			light.intensity = 26 * k;
		});
		renderer.render(scene, camera);
		const w = canvas.clientWidth,
			h = canvas.clientHeight;
		for (const l of labels) {
			if (!l.on) {
				l.el.hidden = true;
				continue;
			}
			project.copy(l.pos).project(camera);
			l.el.hidden = project.z > 1;
			l.el.style.transform = `translate(${((project.x + 1) / 2) * w}px, ${((1 - project.y) / 2) * h}px) translate(-50%, -100%)`;
		}
	}

	// The clock: the audio when there is one; otherwise a timer (at the chosen speed).
	let fake = 0,
		fakeStart = 0,
		fakePlaying = false,
		rate = 1;
	const clock = audio
		? {
				get t() {
					return audio.currentTime;
				},
				set t(v) {
					audio.currentTime = v;
				},
				get playing() {
					return !audio.paused;
				},
				play: () => audio.play(),
				pause: () => audio.pause(),
			}
		: {
				get t() {
					return fakePlaying
						? Math.min(total, fake + ((performance.now() - fakeStart) / 1000) * rate)
						: fake;
				},
				set t(v) {
					fake = v;
					fakeStart = performance.now();
				},
				get playing() {
					return fakePlaying;
				},
				play() {
					fakeStart = performance.now();
					fakePlaying = true;
					paint();
				},
				pause() {
					fake = this.t;
					fakePlaying = false;
					paint();
				},
			};

	let shownStep = -2,
		shownLine = -2,
		started = false;
	const stepButtons = [...host.querySelectorAll('.gw-steps [data-walk-step]')],
		scripts = [...host.querySelectorAll('.gw-script')],
		segs = [...host.querySelectorAll('.gw-segs b')],
		timeNow = timeOut.querySelector('b'),
		stepList = host.querySelector('.gw-steps');
	// What the viewer chose (subtitles, speed, volume) stays for the next guide.
	const saved = (k, d) => {
		try {
			return localStorage.getItem('guide-walk-' + k) ?? d;
		} catch {
			return d;
		}
	};
	const save = (k, v) => {
		try {
			localStorage.setItem('guide-walk-' + k, String(v));
		} catch {
			/* private mode: just this time */
		}
	};
	let captions = saved('cc', '1') === '1';
	function paint() {
		const playing = clock.playing;
		host.classList.toggle('is-playing', playing);
		host.querySelectorAll('.gw-toggle').forEach((b) => {
			b.setAttribute('aria-label', playing ? 'Pausa' : 'Reproducir');
			b.querySelector('path').setAttribute('d', playing ? ICON.pause : ICON.play);
		});
	}
	const stepAt = (t) => {
		let step = -1;
		walk.steps.forEach((s, i) => {
			if (s.at <= t + 0.05) step = i;
		});
		return step;
	};
	function hud(t) {
		const step = stepAt(t);
		if (step !== shownStep) {
			shownStep = step;
			head.hidden = step < 0 || !started;
			if (step >= 0) {
				head.querySelector('small').textContent = `Paso ${step + 1} de ${walk.steps.length}`;
				head.querySelector('strong').textContent = walk.steps[step].title;
			}
			stepButtons.forEach((b, i) => {
				b.setAttribute('aria-current', i === step ? 'step' : 'false');
				b.classList.toggle('is-done', i < step);
				scripts[i].hidden = i !== Math.max(0, step);
			});
			// Keep the current step in sight inside the list, without moving the page.
			const li = stepButtons[Math.max(0, step)]?.parentElement;
			if (li && started)
				stepList.scrollTo({
					top: li.offsetTop - stepList.offsetTop - 8,
					behavior: 'smooth',
				});
		}
		const line = walk.lines.findIndex((l) => l.at <= t && t < l.end);
		if (line !== shownLine) {
			shownLine = line;
			sub.hidden = line < 0 || !started || !captions;
			if (line >= 0) sub.textContent = walk.lines[line].text;
			host.querySelectorAll('[data-walk-line]').forEach((b) => {
				b.classList.toggle('is-now', Number(b.dataset.walkLine) === line);
			});
		}
		// How far each step has gone, on the timeline and in the list.
		walk.steps.forEach((s, i) => {
			const p = Math.min(1, Math.max(0, (t - s.at) / (stepEnd(i) - s.at || 1)));
			segs[i].style.transform = `scaleX(${p})`;
			stepButtons[i].style.setProperty('--p', String(p));
		});
		if (document.activeElement !== seek) seek.value = String(Math.round(t * 10));
		timeNow.textContent = fmtTime(t);
	}
	function start() {
		started = true;
		cover.hidden = true;
		labelLayer.hidden = false;
		shownStep = shownLine = -2;
	}
	function toggle() {
		start();
		if (clock.playing) clock.pause();
		else {
			if (clock.t >= total - 0.2) clock.t = 0;
			clock.play();
		}
	}
	// Choosing a step in the list plays it; the arrows and the buttons keep it paused if it was.
	function goStep(i, play = true) {
		const wasStarted = started;
		start();
		const n = Math.max(0, Math.min(walk.steps.length - 1, i));
		clock.t = walk.steps[n].at + 0.05;
		if (!clock.playing && (play || !wasStarted)) clock.play();
	}
	// Back: to the start of this step, or to the one before if it has just begun.
	const prevStep = () => {
		const t = clock.t,
			i = stepAt(t);
		goStep(i > 0 && t - walk.steps[i].at < 2 ? i - 1 : i, false);
	};
	const nextStep = () => goStep(stepAt(clock.t) + 1, false);
	host.querySelectorAll('[data-walk-play]').forEach((b) => (b.onclick = toggle));
	host.querySelector('[data-walk-prev]').onclick = prevStep;
	host.querySelector('[data-walk-next]').onclick = nextStep;
	seek.oninput = () => {
		start();
		clock.t = Number(seek.value) / 10;
	};
	host.querySelectorAll('[data-walk-step]').forEach((b) => {
		b.onclick = () => {
			goStep(Number(b.dataset.walkStep));
			stage.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
		};
	});
	host.querySelectorAll('[data-walk-line]').forEach((b) => {
		b.onclick = () => {
			start();
			clock.t = walk.lines[Number(b.dataset.walkLine)].at + 0.05;
			if (!clock.playing) clock.play();
		};
	});
	// Subtitles on or off.
	const ccButton = host.querySelector('[data-walk-cc]');
	const setCaptions = (on) => {
		captions = on;
		save('cc', on ? 1 : 0);
		ccButton.setAttribute('aria-pressed', String(on));
		shownLine = -2;
	};
	ccButton.onclick = () => setCaptions(!captions);
	setCaptions(captions);
	// Speed: 1×, 1.25×, 1.5×, 2×, 0.75×, and round again.
	const RATES = [1, 1.25, 1.5, 2, 0.75];
	const rateButton = host.querySelector('[data-walk-rate]');
	const setRate = (r) => {
		const t = clock.t;
		rate = RATES.includes(r) ? r : 1;
		if (audio) {
			audio.playbackRate = rate;
			audio.preservesPitch = true;
		} else clock.t = t;
		rateButton.textContent = `${rate}×`.replace('.', ',');
		save('rate', rate);
	};
	rateButton.onclick = () => setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length]);
	setRate(Number(saved('rate', 1)));
	// Volume and mute (only with a voice).
	const vol = host.querySelector('.gw-volume'),
		muteButton = host.querySelector('[data-walk-mute]');
	const paintVolume = () => {
		const off = !audio || audio.muted || audio.volume === 0;
		muteButton.setAttribute('aria-label', off ? 'Activar el sonido' : 'Silenciar');
		muteButton.querySelector('path').setAttribute('d', off ? ICON.mute : ICON.vol);
		vol.value = String(Math.round((audio && !audio.muted ? audio.volume : 0) * 100));
		vol.style.setProperty('--v', `${vol.value}%`);
	};
	if (audio) {
		audio.volume = Math.min(1, Math.max(0, Number(saved('volume', 1)) || 0));
		audio.muted = saved('muted', '0') === '1';
		vol.oninput = () => {
			audio.volume = Number(vol.value) / 100;
			audio.muted = audio.volume === 0;
			save('volume', audio.volume);
			save('muted', audio.muted ? 1 : 0);
		};
		muteButton.onclick = () => {
			audio.muted = !audio.muted;
			if (!audio.muted && audio.volume === 0) audio.volume = 0.6;
			save('muted', audio.muted ? 1 : 0);
			save('volume', audio.volume);
		};
		audio.addEventListener('volumechange', paintVolume);
	} else host.querySelector('.gw-vol').hidden = true;
	paintVolume();
	const fullscreen = () => {
		if (document.fullscreenElement) document.exitFullscreen();
		else host.requestFullscreen?.();
	};
	host.querySelector('.gw-full').onclick = fullscreen;
	// The viewer's camera: drag to turn (and tilt, with the mouse), wheel or pinch to zoom.
	const camReset = host.querySelector('[data-cam-reset]');
	const setView = (yaw, tilt, zoom) => {
		view.yaw = ((yaw + 540) % 360) - 180;
		view.tilt = clamp(tilt, -60, 60);
		view.zoom = clamp(zoom, 0.35, 1.8);
		if (Math.abs(view.yaw) < 0.5 && Math.abs(view.tilt) < 0.5 && Math.abs(view.zoom - 1) < 0.01) {
			view.yaw = view.tilt = 0;
			view.zoom = 1;
		}
		camReset.hidden = !own();
		stage.classList.add('is-touched');
	};
	host.querySelectorAll('[data-cam-zoom]').forEach((b) => {
		b.onclick = () => setView(view.yaw, view.tilt, view.zoom * Number(b.dataset.camZoom));
	});
	host.querySelectorAll('[data-cam-turn]').forEach((b) => {
		b.onclick = () => setView(view.yaw + Number(b.dataset.camTurn), view.tilt, view.zoom);
	});
	camReset.onclick = () => setView(0, 0, 1);
	const pointers = new Map();
	let pinch = 0;
	canvas.addEventListener('pointerdown', (e) => {
		if (e.button !== 0 && e.pointerType === 'mouse') return;
		canvas.setPointerCapture(e.pointerId);
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		pinch = 0;
		canvas.classList.add('is-dragging');
	});
	canvas.addEventListener('pointermove', (e) => {
		const p = pointers.get(e.pointerId);
		if (!p) return;
		if (pointers.size >= 2) {
			const [a, b] = [...pointers.values()];
			p.x = e.clientX;
			p.y = e.clientY;
			const d = Math.hypot(a.x - b.x, a.y - b.y);
			if (pinch) setView(view.yaw, view.tilt, view.zoom * (pinch / d));
			pinch = d;
			return;
		}
		const dx = e.clientX - p.x,
			dy = e.clientY - p.y;
		p.x = e.clientX;
		p.y = e.clientY;
		const deg = 300 / Math.max(300, stage.clientWidth);
		// On a phone a vertical drag scrolls the page (touch-action: pan-y), so only mice tilt.
		setView(
			view.yaw - dx * deg * 0.9,
			view.tilt + (e.pointerType === 'mouse' ? dy * deg * 0.6 : 0),
			view.zoom,
		);
	});
	const lift = (e) => {
		pointers.delete(e.pointerId);
		pinch = 0;
		if (!pointers.size) canvas.classList.remove('is-dragging');
	};
	canvas.addEventListener('pointerup', lift);
	canvas.addEventListener('pointercancel', lift);
	canvas.addEventListener(
		'wheel',
		(e) => {
			e.preventDefault();
			setView(view.yaw, view.tilt, view.zoom * Math.exp(clamp(e.deltaY, -120, 120) / 600));
		},
		{ passive: false },
	);
	canvas.addEventListener('dblclick', () => setView(0, 0, 1));
	// The keyboard, like a video player, while the walkthrough is on screen: space pauses,
	// the arrows move between steps, M mutes, C subtitles, F full screen; + and − zoom, Q and E
	// turn the room and R goes back to the guide's camera.
	const onKey = (e) => {
		if (!host.isConnected) return document.removeEventListener('keydown', onKey);
		if (e.ctrlKey || e.metaKey || e.altKey || !visible) return;
		const el = e.target;
		if (el instanceof HTMLElement && el.closest('input, textarea, select, [contenteditable]'))
			if (!(el === seek && (e.key === ' ' || e.key === 'k'))) return;
		if (
			el instanceof HTMLElement &&
			el.closest('button, a') &&
			(e.key === ' ' || e.key === 'Enter')
		)
			if (!host.contains(el)) return;
		const k = e.key.toLowerCase();
		if (k === ' ' || k === 'k') toggle();
		else if (k === 'arrowright') nextStep();
		else if (k === 'arrowleft') prevStep();
		else if (k === 'm' && audio) muteButton.click();
		else if (k === 'c') setCaptions(!captions);
		else if (k === 'f') fullscreen();
		else if (k === '+' || k === '=') setView(view.yaw, view.tilt, view.zoom * 0.8);
		else if (k === '-') setView(view.yaw, view.tilt, view.zoom * 1.25);
		else if (k === 'q') setView(view.yaw - 30, view.tilt, view.zoom);
		else if (k === 'e') setView(view.yaw + 30, view.tilt, view.zoom);
		else if (k === 'r') setView(0, 0, 1);
		else return;
		e.preventDefault();
	};
	document.addEventListener('keydown', onKey);
	if (audio) {
		audio.addEventListener('play', paint);
		audio.addEventListener('pause', paint);
		audio.addEventListener('ended', paint);
	}

	// Size and the drawing loop, only while the stage is on screen.
	function resize() {
		const w = stage.clientWidth,
			h = stage.clientHeight;
		if (!w || !h) return;
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.fov = w / h < 1 ? 62 : 42;
		camera.updateProjectionMatrix();
	}
	const sizer = new ResizeObserver(resize);
	sizer.observe(stage);
	let visible = true,
		raf = 0;
	const seen = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
	seen.observe(stage);
	function loop(now) {
		raf = requestAnimationFrame(loop);
		if (!visible || !host.isConnected) return;
		const t = clock.t;
		draw(started ? t : 0, now);
		hud(t);
	}
	labelLayer.hidden = true;
	resize();
	paintRole();
	raf = requestAnimationFrame(loop);

	return {
		start() {
			start();
			stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
			if (!clock.playing) {
				if (clock.t >= total - 0.2) clock.t = 0;
				clock.play();
			}
		},
		setRole(r) {
			role = r;
			paintRole();
		},
		destroy() {
			document.removeEventListener('keydown', onKey);
			cancelAnimationFrame(raf);
			sizer.disconnect();
			seen.disconnect();
			renderer.dispose();
		},
	};
}
