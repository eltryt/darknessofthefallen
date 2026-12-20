import { HttpError, can } from './domain.mjs';
import { audit } from './database-core.mjs';

// Guías de raid (/guias): one guide per boss, only for raiders and up (guides.read).
// The repository is public, so neither the guides' text nor their audio (the guild
// leader's voice) is in it: the leader uploads them from /guias (guides.manage) and they
// live only in the guild's database, table raid_guides. They reach the browser through
// /api/raid-guides after the rank check, never as a static file.
const raidNames = {
	onyxia: 'Guarida de Onyxia',
	hyjal: 'Cima Hyjal',
	barrow: 'Cavernas del Túmulo',
};
export const guideRaids = [
	{ id: 'onyxia', size: 40 },
	{ id: 'hyjal', size: 20 },
	{ id: 'barrow', size: 10 },
];
// One upload carries a guide and its mp3 in base64: under 1,5 MB of audio per boss.
export const MAX_AUDIO_BYTES = 1_500_000;
export const MAX_UPLOAD_BYTES = 2_600_000;
const MAX_GUIDE_CHARS = 120_000;
// A walkthrough's real room (salas/construir-sala.mjs): its own row, under the 2 MB a row holds.
export const MAX_ROOM_CHARS = 1_900_000;
// An animated model (empaquetar-modelo.mjs): a .glb, in base64 in its own row.
export const MAX_MODEL_BYTES = 1_300_000;
const MODEL_NAME = /^[a-z0-9-]{1,32}$/;

// { glb (base64), height (yards the model stands), yaw (degrees to face south) }.
export function validateModel(value) {
	const bad = () => {
		throw new HttpError(400, 'El modelo no tiene el formato esperado.');
	};
	if (typeof value?.glb !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.glb)) bad();
	const bytes = Buffer.from(value.glb, 'base64');
	if (bytes.length > MAX_MODEL_BYTES) throw new HttpError(413, 'El modelo pesa demasiado.');
	if (bytes.subarray(0, 4).toString('latin1') !== 'glTF' || bytes.readUInt32LE(4) !== 2) bad();
	const height = value.height ?? 6;
	const yaw = value.yaw ?? 0;
	if (!Number.isFinite(height) || height < 0.5 || height > 40) bad();
	if (!Number.isFinite(yaw) || yaw < -360 || yaw > 360) bad();
	return { data: bytes.toString('base64'), meta: { height, yaw } };
}
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
const WEBP = /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/;

// { v: 1, R, ground: { p, i: { b, d }, tex }, meshes: [{ t, a, p, u, i: { b, d } }], tex: [] }:
// positions and UVs as base64 Int16 (×100 and ×1000), indices as base64 Uint16/Uint32.
export function validateRoom(room) {
	const bad = () => {
		throw new HttpError(400, 'La sala no tiene el formato esperado.');
	};
	if (!room || typeof room !== 'object' || room.v !== 1) bad();
	if (JSON.stringify(room).length > MAX_ROOM_CHARS)
		throw new HttpError(413, 'La sala pesa demasiado.');
	const b64 = (v) => (typeof v === 'string' && v.length % 4 === 0 && B64.test(v) ? v : bad());
	const index = (v) => ({ b: v?.b === 16 || v?.b === 32 ? v.b : bad(), d: b64(v.d) });
	const webp = (v) => (typeof v === 'string' && WEBP.test(v) ? v : bad());
	if (!Number.isFinite(room.R) || room.R < 10 || room.R > 200) bad();
	if (!Array.isArray(room.tex) || room.tex.length > 300) bad();
	if (!Array.isArray(room.meshes) || room.meshes.length > 300) bad();
	const tex = room.tex.map(webp);
	return {
		v: 1,
		R: room.R,
		ground: { p: b64(room.ground?.p), i: index(room.ground?.i), tex: webp(room.ground?.tex) },
		meshes: room.meshes.map((m) => ({
			t: Number.isInteger(m?.t) && m.t >= 0 && m.t < tex.length ? m.t : bad(),
			a: m.a ? 1 : 0,
			p: b64(m.p),
			u: b64(m.u),
			i: index(m.i),
		})),
		tex,
	};
}

const rows = (db) => db.prepare('SELECT id, raid, ord, data, audio_length FROM raid_guides').all();
const parse = (row) => ({
	...JSON.parse(row.data),
	audio: Boolean(row.audio_length),
	audioLength: row.audio_length || '',
});

// The list of raids and their bosses, without the guides' text.
export function guideIndex(db) {
	const list = rows(db).map(parse);
	return guideRaids.map((r) => ({
		id: r.id,
		name: raidNames[r.id],
		size: r.size,
		bosses: list
			.filter((g) => g.raid === r.id)
			.sort((a, b) => a.order - b.order)
			.map((g) => ({
				id: g.id,
				name: g.name,
				npc: g.npc,
				order: g.order,
				summary: g.summary,
				audio: g.audio,
			})),
	}));
}

// What an uploaded guide may hold: plain text, numbers and the known shapes, so a
// mistake in the file cannot break the page or slip markup into it.
const ROLES = ['all', 'tank', 'healer', 'melee', 'ranged'];
const TOKENS = ['boss', 'tank', 'healer', 'melee', 'ranged', 'add', 'mark', 'safe', 'cone'];
const ABILITY_KINDS = ['tank', 'add', 'heal', 'danger', 'raid'];
function fail(where) {
	throw new HttpError(400, `La guía no es válida: revisa ${where}.`);
}
const text = (v, where, max = 2000, optional = false) => {
	if (optional && (v === undefined || v === '')) return '';
	if (typeof v !== 'string' || !v.trim() || v.length > max) fail(where);
	return v;
};
const num = (v, where, min, max) => {
	if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(where);
	return v;
};
const list = (v, where, max = 40) => {
	if (!Array.isArray(v) || v.length > max) fail(where);
	return v;
};
const texts = (v, where) => list(v, where).map((t) => text(t, where));
const roleTexts = (v, where) => {
	if (!v || typeof v !== 'object' || Array.isArray(v)) fail(where);
	return Object.fromEntries(
		Object.entries(v).map(([k, t]) => {
			if (!ROLES.includes(k)) fail(where);
			return [k, texts(t, where)];
		}),
	);
};
// The 3D walkthrough (public/guide-walk.js): who is in the room, when each sentence of the
// voice starts, where the camera looks and what moves or lights up at each second.
const WALK_ACTORS = ['boss', 'tank', 'healer', 'melee', 'ranged', 'add'];
const WALK_FX = ['ring', 'cone', 'burst', 'count', 'tag', 'root', 'mark', 'beam', 'path'];
const WALK_TONES = ['danger', 'warn', 'safe', 'info', 'nature'];
const WALK_SHAPES = ['rock', 'crystal', 'soldier'];
const WALK_THEMES = ['hyjal', 'barrow', 'onyxia'];
function validateWalk(w) {
	const where = 'el recorrido 3D';
	if (!w || typeof w !== 'object' || Array.isArray(w)) fail(where);
	const time = (v) => num(v, where, 0, 600);
	const coord = (v) => num(v, where, -90, 90);
	const id = (v) => {
		if (typeof v !== 'string' || !/^[a-zA-Z0-9_-]{1,20}$/.test(v)) fail(where);
		return v;
	};
	const optional = (o, key, check) => (o[key] === undefined ? {} : { [key]: check(o[key]) });
	const actors = list(w.actors, where, 60).map((a) => {
		if (!WALK_ACTORS.includes(a?.kind)) fail(where);
		return {
			id: id(a.id),
			kind: a.kind,
			x: coord(a.x),
			y: coord(a.y),
			...optional(a, 'label', (v) => text(v, where, 12)),
			...optional(a, 'face', (v) => num(v, where, -360, 360)),
			// Fights with several bosses: each one's name, its NPC (for its picture) and, when
			// there is no picture, the shape drawn in its place.
			...optional(a, 'name', (v) => text(v, where, 40)),
			...optional(a, 'npc', (v) => num(v, where, 1, 99999999)),
			...optional(a, 'shape', (v) => (WALK_SHAPES.includes(v) ? v : fail(where))),
			// Its animated model, when it is not the one named after it; and an add that walks
			// out instead of dying when it goes.
			...optional(a, 'model', (v) =>
				typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : fail(where),
			),
			...optional(a, 'leaves', (v) => (v === true ? v : fail(where))),
			...optional(a, 'from', time),
			...optional(a, 'until', time),
		};
	});
	const ids = new Set(actors.map((a) => a.id));
	if (ids.size !== actors.length) fail(where);
	const actor = (v) => {
		if (!ids.has(v)) fail(where);
		return v;
	};
	const point = (v) => {
		if (!Array.isArray(v) || v.length !== 2) fail(where);
		return [coord(v[0]), coord(v[1])];
	};
	const walk = {
		arena: {
			radius: num(w.arena?.radius, where, 10, 60),
			theme: WALK_THEMES.includes(w.arena?.theme) ? w.arena.theme : 'hyjal',
		},
		actors,
		steps: list(w.steps, where, 20).map((s) => ({
			at: time(s?.at),
			title: text(s?.title, where, 80),
		})),
		lines: list(w.lines, where, 80).map((l) => ({
			at: time(l?.at),
			end: time(l?.end),
			text: text(l?.text, where, 600),
		})),
		cams: list(w.cams, where, 80).map((c) => ({
			at: time(c?.at),
			x: coord(c.x),
			y: coord(c.y),
			dist: num(c.dist, where, 5, 200),
			tilt: num(c.tilt, where, 10, 90),
			yaw: num(c.yaw, where, -720, 720),
			...optional(c, 'dur', (v) => num(v, where, 0, 20)),
		})),
		moves: list(w.moves, where, 600).map((m) => ({
			at: time(m?.at),
			id: actor(m.id),
			x: coord(m.x),
			y: coord(m.y),
			...optional(m, 'dur', (v) => num(v, where, 0, 30)),
		})),
		fx: list(w.fx, where, 400).map((f) => {
			if (!WALK_FX.includes(f?.kind)) fail(where);
			const fx = { at: time(f.at), until: time(f.until), kind: f.kind };
			if (fx.until <= fx.at) fail(where);
			if (f.tone !== undefined) {
				if (!WALK_TONES.includes(f.tone)) fail(where);
				fx.tone = f.tone;
			}
			Object.assign(
				fx,
				optional(f, 'id', actor),
				optional(f, 'x', coord),
				optional(f, 'y', coord),
				optional(f, 'r', (v) => num(v, where, 0, 60)),
				optional(f, 'a', (v) => num(v, where, -360, 360)),
				optional(f, 'spread', (v) => num(v, where, 0, 360)),
				optional(f, 'text', (v) => text(v, where, 60)),
			);
			if (f.kind === 'beam') Object.assign(fx, { from: actor(f.from), to: actor(f.to) });
			if (f.kind === 'path') Object.assign(fx, { from: point(f.from), to: point(f.to) });
			return fx;
		}),
	};
	if (!walk.steps.length || !walk.lines.length || !walk.cams.length) fail(where);
	return walk;
}
export function validateGuide(g) {
	if (!g || typeof g !== 'object' || Array.isArray(g)) fail('el archivo');
	if (typeof g.id !== 'string' || !/^[a-z0-9-]{2,60}$/.test(g.id)) fail('el id');
	if (!guideRaids.some((r) => r.id === g.raid)) fail('la raid');
	const guide = {
		id: g.id,
		raid: g.raid,
		order: num(g.order, 'el orden', 1, 40),
		name: text(g.name, 'el nombre', 80),
		npc: num(g.npc, 'el npc', 1, 10_000_000),
		summary: text(g.summary, 'el resumen', 300),
		intro: text(g.intro, 'la introducción', 2000),
		facts: list(g.facts, 'los datos', 12).map((f) => {
			if (!Array.isArray(f) || f.length !== 2) fail('los datos');
			return [text(f[0], 'los datos', 40), text(f[1], 'los datos', 200)];
		}),
		quick: roleTexts(g.quick, 'el resumen por rol'),
		map: {
			room: g.map?.room === 'rect' ? 'rect' : 'ellipse',
			note: text(g.map?.note, 'la nota del mapa', 300, true),
			labels: list(g.map?.labels || [], 'las etiquetas del mapa', 20).map((l) => ({
				x: num(l?.x, 'las etiquetas del mapa', 0, 100),
				y: num(l?.y, 'las etiquetas del mapa', 0, 64),
				text: text(l?.text, 'las etiquetas del mapa', 40),
			})),
			steps: list(g.map?.steps, 'los pasos del mapa', 12).map((s) => ({
				title: text(s?.title, 'los pasos del mapa', 80),
				text: text(s?.text, 'los pasos del mapa', 1000),
				call: text(s?.call, 'los pasos del mapa', 200, true),
				tokens: list(s?.tokens, 'las fichas del mapa', 40).map((t) => {
					if (!TOKENS.includes(t?.kind)) fail('las fichas del mapa');
					if (typeof t.id !== 'string' || !/^[a-zA-Z0-9_-]{1,20}$/.test(t.id))
						fail('las fichas del mapa');
					const token = {
						id: t.id,
						kind: t.kind,
						x: num(t.x, 'las fichas del mapa', 0, 100),
						y: num(t.y, 'las fichas del mapa', 0, 64),
					};
					if (t.label !== undefined) token.label = text(t.label, 'las fichas del mapa', 4);
					for (const key of ['r', 'a', 'spread'])
						if (t[key] !== undefined) token[key] = num(t[key], 'las fichas del mapa', -360, 360);
					return token;
				}),
			})),
		},
		abilities: list(g.abilities, 'las habilidades', 20).map((a) => {
			if (!ABILITY_KINDS.includes(a?.kind)) fail('las habilidades');
			return {
				name: text(a.name, 'las habilidades', 80),
				kind: a.kind,
				timing: text(a.timing, 'las habilidades', 120, true),
				text: text(a.text, 'las habilidades', 1000),
				call: text(a.call, 'las habilidades', 200, true),
				roles: roleTexts(a.roles, 'las habilidades'),
			};
		}),
		pull: texts(g.pull || [], 'antes del pull'),
		sources: list(g.sources, 'las fuentes', 6).map((s) => {
			if (typeof s?.url !== 'string' || !/^https:\/\/[^\s"'<>]+$/.test(s.url)) fail('las fuentes');
			return { name: text(s.name, 'las fuentes', 60), url: s.url };
		}),
	};
	if (!guide.map.steps.length || !guide.abilities.length) fail('el mapa y las habilidades');
	// The audio's script: when each sentence starts (seconds) and which map step it explains,
	// so «Escúchala» walks the map along with the voice.
	guide.narration = list(g.narration || [], 'la narración', 30).map((n) => ({
		at: num(n?.at, 'la narración', 0, 600),
		text: text(n?.text, 'la narración', 600),
		step: Math.round(num(n?.step, 'la narración', 0, guide.map.steps.length - 1)),
	}));
	if (g.walk !== undefined) guide.walk = validateWalk(g.walk);
	if (JSON.stringify(guide).length > MAX_GUIDE_CHARS) fail('su tamaño');
	return guide;
}
// An mp3 in base64: either with an ID3 header or starting with an MPEG frame.
export function decodeAudio(base64) {
	if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
		throw new HttpError(400, 'El audio no es válido.');
	const bytes = Buffer.from(base64, 'base64');
	if (bytes.length > MAX_AUDIO_BYTES) throw new HttpError(413, 'El audio es demasiado grande.');
	const id3 = bytes.subarray(0, 3).toString('latin1') === 'ID3';
	const frame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
	if (!id3 && !frame) throw new HttpError(400, 'El audio tiene que ser un mp3.');
	return bytes;
}

// GET /api/raid-guides, GET /api/raid-guides/<id>, GET /api/raid-guides/<id>/audio and,
// for the leader, PUT /api/raid-guides/<id> with { guide, audio?, audioLength? }.
export async function raidGuidesApi({ db, path, method, user, send, sendBinary, upload }) {
	const m = /^\/api\/raid-guides(?:\/([a-z0-9-]+))?(\/audio|\/room|\/model\/([a-z0-9-]+))?$/.exec(
		path,
	);
	if (!m) return false;
	if (!user) throw new HttpError(401, 'Entra con Discord para ver las guías.');
	if (m[3] && !MODEL_NAME.test(m[3])) throw new HttpError(404, 'Modelo no encontrado.');
	if (method === 'PUT' && m[1] && m[3]) {
		if (!can(user, 'guides.manage')) throw new HttpError(403, 'Solo el líder sube las guías.');
		if (!db.prepare('SELECT 1 FROM raid_guides WHERE id=?').get(m[1]))
			throw new HttpError(404, 'Sube antes la guía de este jefe.');
		const { data, meta } = validateModel(await upload());
		const old = db.prepare('SELECT 1 FROM raid_models WHERE guide_id=? AND name=?').get(m[1], m[3]);
		db.prepare(
			`INSERT INTO raid_models(guide_id, name, data, meta, updated_by, updated_at)
			VALUES(?,?,?,?,?,?)
			ON CONFLICT(guide_id, name) DO UPDATE SET data=excluded.data, meta=excluded.meta,
				updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
		).run(m[1], m[3], data, JSON.stringify(meta), user.id, new Date().toISOString());
		audit(db, user.id, old ? 'guide.model.update' : 'guide.model.create', m[1], { name: m[3] });
		send(200, { ok: true, id: m[1], name: m[3] });
		return true;
	}
	if (method === 'PUT' && m[1] && m[2] === '/room') {
		if (!can(user, 'guides.manage')) throw new HttpError(403, 'Solo el líder sube las guías.');
		if (!db.prepare('SELECT 1 FROM raid_guides WHERE id=?').get(m[1]))
			throw new HttpError(404, 'Sube antes la guía de este jefe.');
		const room = validateRoom((await upload())?.room);
		const old = db.prepare('SELECT 1 FROM raid_rooms WHERE id=?').get(m[1]);
		db.prepare(
			`INSERT INTO raid_rooms(id, data, updated_by, updated_at) VALUES(?,?,?,?)
			ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_by=excluded.updated_by,
				updated_at=excluded.updated_at`,
		).run(m[1], JSON.stringify(room), user.id, new Date().toISOString());
		audit(db, user.id, old ? 'guide.room.update' : 'guide.room.create', m[1], {});
		send(200, { ok: true, id: m[1] });
		return true;
	}
	if (method === 'PUT' && m[1] && !m[2]) {
		if (!can(user, 'guides.manage')) throw new HttpError(403, 'Solo el líder sube las guías.');
		const value = await upload();
		const guide = validateGuide(value.guide);
		if (guide.id !== m[1]) throw new HttpError(400, 'El id de la guía no coincide.');
		const old = db.prepare('SELECT audio, audio_length FROM raid_guides WHERE id=?').get(guide.id);
		let audio = old?.audio || '',
			audioLength = old?.audio_length || '';
		if (value.audio !== undefined) {
			audio = decodeAudio(value.audio).toString('base64');
			audioLength = text(value.audioLength, 'la duración del audio', 12, true) || 'unos segundos';
		}
		const now = new Date().toISOString();
		db.prepare(
			`INSERT INTO raid_guides(id, raid, ord, data, audio, audio_length, updated_by, updated_at)
			VALUES(?,?,?,?,?,?,?,?)
			ON CONFLICT(id) DO UPDATE SET raid=excluded.raid, ord=excluded.ord, data=excluded.data,
				audio=excluded.audio, audio_length=excluded.audio_length,
				updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
		).run(
			guide.id,
			guide.raid,
			guide.order,
			JSON.stringify(guide),
			audio,
			audioLength,
			user.id,
			now,
		);
		audit(db, user.id, old ? 'guide.update' : 'guide.create', guide.id, {
			name: guide.name,
			audio: Boolean(audio),
		});
		send(200, { ok: true, id: guide.id, audio: Boolean(audio) });
		return true;
	}
	if (method !== 'GET') throw new HttpError(405, 'Método no permitido.');
	if (!can(user, 'guides.read'))
		throw new HttpError(403, 'Las guías de raid son solo para los raiders de la hermandad.');
	if (!m[1]) {
		send(200, { raids: guideIndex(db), canManage: can(user, 'guides.manage') });
		return true;
	}
	if (m[3]) {
		const row = db
			.prepare('SELECT data FROM raid_models WHERE guide_id=? AND name=?')
			.get(m[1], m[3]);
		if (!row) throw new HttpError(404, 'Modelo no encontrado.');
		sendBinary(Buffer.from(row.data, 'base64'), 'model/gltf-binary');
		return true;
	}
	if (m[2] === '/room') {
		const row = db.prepare('SELECT data FROM raid_rooms WHERE id=?').get(m[1]);
		if (!row) throw new HttpError(404, 'Esta guía no tiene sala.');
		send(200, { room: JSON.parse(row.data) });
		return true;
	}
	if (m[2]) {
		const row = db.prepare('SELECT audio FROM raid_guides WHERE id=?').get(m[1]);
		if (!row) throw new HttpError(404, 'Guía no encontrada.');
		if (!row.audio) throw new HttpError(404, 'Esta guía aún no tiene audio.');
		sendBinary(Buffer.from(row.audio, 'base64'), 'audio/mpeg');
		return true;
	}
	const row = db
		.prepare('SELECT id, raid, ord, data, audio_length FROM raid_guides WHERE id=?')
		.get(m[1]);
	if (!row) throw new HttpError(404, 'Guía no encontrada.');
	const guide = {
		...parse(row),
		room: Boolean(db.prepare('SELECT 1 FROM raid_rooms WHERE id=?').get(m[1])),
		models: Object.fromEntries(
			db
				.prepare('SELECT name, meta, updated_at FROM raid_models WHERE guide_id=? ORDER BY name')
				.all(m[1])
				// v: the browser keeps a model a day, so a new upload needs a new address.
				.map((r) => [r.name, { ...JSON.parse(r.meta), v: r.updated_at }]),
		),
	};
	const raid = guideIndex(db).find((r) => r.id === guide.raid);
	send(200, {
		guide: { ...guide, raidName: raid.name, raidSize: raid.size, total: raid.bosses.length },
	});
	return true;
}
