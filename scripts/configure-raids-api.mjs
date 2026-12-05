import { spawnSync } from 'node:child_process';
import { raidsFeedReady } from '../src/raids-feed-api.mjs';

// Installs the key of the read-only raids API (/api/v1/raids) in the existing Worker.
if (!raidsFeedReady(process.env)) throw new Error('RAIDS_API_KEY must be at least 32 characters.');
for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'])
	if (!process.env[name]) throw new Error(`Missing ${name}.`);
const result = spawnSync(
	process.execPath,
	['node_modules/wrangler/bin/wrangler.js', 'secret', 'bulk'],
	{
		input: JSON.stringify({ RAIDS_API_KEY: process.env.RAIDS_API_KEY }),
		encoding: 'utf8',
		env: process.env,
		timeout: 120000,
	},
);
if (result.error || result.status !== 0)
	throw new Error('Could not install the raids API key in the existing Worker.');
console.log('Raids API key installed; other Worker secrets are unchanged.');
