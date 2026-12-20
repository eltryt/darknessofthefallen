// Builds public/vendor/three-lite.js: only the parts of three.js (MIT, devDependency
// «three»), and its GLTFLoader, that the guides' 3D walkthrough uses (public/guide-walk.js), minified with the
// esbuild that comes with wrangler. Run after changing the list or updating three:
//   node scripts/build-three.mjs
import { build } from 'esbuild';
import { readFileSync, mkdirSync } from 'node:fs';

const names = [
	'ACESFilmicToneMapping',
	'AdditiveBlending',
	'AnimationMixer',
	'Box3',
	'BufferAttribute',
	'BufferGeometry',
	'CanvasTexture',
	'CircleGeometry',
	'Color',
	'ConeGeometry',
	'CylinderGeometry',
	'DirectionalLight',
	'DodecahedronGeometry',
	'DoubleSide',
	'Float32BufferAttribute',
	'Fog',
	'Group',
	'HemisphereLight',
	'IcosahedronGeometry',
	'LoopOnce',
	'LoopRepeat',
	'MathUtils',
	'Mesh',
	'MeshBasicMaterial',
	'MeshStandardMaterial',
	'PCFSoftShadowMap',
	'PerspectiveCamera',
	'PlaneGeometry',
	'PointLight',
	'RepeatWrapping',
	'RingGeometry',
	'SRGBColorSpace',
	'Scene',
	'SphereGeometry',
	'TextureLoader',
	'TorusGeometry',
	'Vector3',
	'WebGLRenderer',
];
const { version } = JSON.parse(readFileSync('node_modules/three/package.json', 'utf8'));
mkdirSync('public/vendor', { recursive: true });
await build({
	stdin: {
		// GLTFLoader: the bosses' animated models (empaquetar-modelo.mjs, uploaded with the guide),
		// whose geometry and keyframes come meshopt-compressed.
		contents: `export { ${names.join(', ')} } from 'three';
export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
export { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';`,
		resolveDir: process.cwd(),
		loader: 'js',
	},
	bundle: true,
	minify: true,
	format: 'esm',
	target: 'es2020',
	legalComments: 'none',
	banner: {
		js: `/* three.js r${version.split('.')[1]} (subset) · MIT License · Copyright © 2010-2026 three.js authors · https://threejs.org */`,
	},
	outfile: 'public/vendor/three-lite.js',
});
console.log('public/vendor/three-lite.js', version);
