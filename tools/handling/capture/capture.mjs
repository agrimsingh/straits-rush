#!/usr/bin/env node
// Thin wrapper that drives the greybox stage through the shared GPU capture tool.
//   CAPTURE_TOOL=/path/to/capture.mjs node tools/handling/capture/capture.mjs \
//     --url http://127.0.0.1:5173/src/tracks/greybox/stage/dev.html --out clip.mp4 \
//     --warmup 2 --duration 8 --fps 60 --feature <id> --no-hud
// An .mp4 output records video; anything else is a still. Unknown flags pass through.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const o = {};
const rest = [];
const own = new Set(['url', 'out', 'warmup', 'duration', 'fps', 'feature', 'tool', 'before']);
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const k = argv[i].replace(/^--/, '');
  if (argv[i] === '--no-hud') o.noHud = true;
  else if (own.has(k)) o[k] = argv[++i];
  else rest.push(argv[i]);
}
const local = fileURLToPath(new URL('../../eval/capture.mjs', import.meta.url));
const tool = o.tool ?? process.env.CAPTURE_TOOL ?? (existsSync(local) ? local : null);
if (!tool || !o.url || !o.out) {
  console.error('usage: CAPTURE_TOOL=<shared capture.mjs> capture.mjs --url URL --out file.(mp4|jpg|png) [--warmup s] [--duration s] [--fps n] [--feature id] [--no-hud]');
  process.exit(2);
}

const url = new URL(o.url);
const q = url.searchParams;
for (const [k, v] of Object.entries({ manual: '1', autodrive: '1', skipintro: '1' })) if (!q.has(k)) q.set(k, v);
if (o.feature) q.set('feature', o.feature);
if (o.noHud) q.set('hud', '0');

const video = /\.mp4$/i.test(o.out);
const warm = Number(o.warmup ?? 1);
const before = `(async () => { const g = window.__greybox; ${o.before ? `await (${o.before});` : ''} g.advance(${warm}, false); ${video ? '' : 'g.advance(0, true);'} })()`;
const args = [tool, video ? 'video' : 'still', '--url', url.href, '--out', o.out, '--wait', '!!window.__greybox', '--before', before];
if (video) args.push('--fps', o.fps ?? '60', '--seconds', o.duration ?? '8', '--step', 'window.__greybox.advance(dt)');
else args.push('--wait-ms', '200');
process.exit(spawnSync(process.execPath, [...args, ...rest], { stdio: 'inherit' }).status ?? 1);
