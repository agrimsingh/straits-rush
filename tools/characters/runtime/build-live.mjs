#!/usr/bin/env node
// Rebuilds the live character set from the approved roster.
//
//   node tools/characters/runtime/build-live.mjs [--roster=FILE] [--out=live.pack.bin] [--r2]
//
// The roster has one line per delivery: `- cast-r4: office_m*, casual_m*`. A `*` marks generated textures.
// Assets come from deliveries/<round>/assets beside the roster, props from staging/motion-props.
// --r2 rebuilds the set shipped with runtime r2. Other options pass through to combine.mjs.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from '../../../scripts/assets/util.mjs';

const { opt } = parseArgs(process.argv.slice(2));
const home = process.env.CHARACTERS_DIR ?? '.cache/studio/internal/characters';
const roster = resolve(opt.roster ?? join(home, 'ROSTER.md'));
const root = opt.roster ? dirname(roster) : home;
const out = resolve(opt.out ?? 'public/__cursor/assets/characters/live.pack.bin');
const R2 = '- cast-r3: office_m*\n- cast-r1: senior_m\n- cast-r2: casual_m, malay_m\n- kit-r3: casual-f*, skirt-f*\n- kit-r2: modest-f, office-f, senior-f';
const text = opt.r2 ? R2 : readFileSync(roster, 'utf8');

const rows = [];
for (const line of text.split('\n')) {
  const m = /^\s*[-*]\s+`?([\w.-]+)`?\s*:\s*(.+)$/.exec(line);
  if (!m) continue;
  const ids = m[2].replace(/`/g, '').split(',').map((s) => s.trim()).filter(Boolean);
  if (ids.length) rows.push({ round: m[1], ids: ids.map((s) => s.replace(/\*$/, '')), photo: ids.filter((s) => s.endsWith('*')).map((s) => s.slice(0, -1)) });
}
if (!rows.length) { console.error(`no roster lines in ${roster}`); process.exit(1); }

const tmp = mkdtempSync(join(tmpdir(), 'live-'));
try {
  const args = [];
  for (const r of rows) {
    const src = join(root, 'deliveries', r.round, 'assets');
    const have = new Set(JSON.parse(readFileSync(join(src, 'set.json'), 'utf8')).characters.map((c) => c.id));
    const miss = r.ids.filter((i) => !have.has(i));
    if (miss.length) throw new Error(`${r.round} has no ${miss.join(', ')}`);
    // Shared storage is slow to read piecemeal.
    cpSync(src, join(tmp, r.round), { recursive: true });
    args.push(`${join(tmp, r.round)}@id=${r.ids.join('|')}`);
  }
  const props = join(root, 'staging', 'motion-props');
  if (existsSync(join(props, 'set.json'))) { cpSync(props, join(tmp, 'motion-props'), { recursive: true }); args.push(join(tmp, 'motion-props')); }
  const photo = rows.flatMap((r) => r.photo);
  const extra = Object.entries(opt).filter(([k]) => !['roster', 'out', 'r2'].includes(k)).map(([k, v]) => (v === true ? `--${k}` : `--${k}=${v}`));
  const combine = join(dirname(fileURLToPath(import.meta.url)), '../common/combine.mjs');
  const res = spawnSync(process.execPath, [combine, out, ...args, '--id=live', '--lods=hero,near,mid', '--dye=auto', '--auto-tags', ...(photo.length ? [`--photo-ids=${photo.join('|')}`] : []), ...extra], { stdio: 'inherit' });
  process.exitCode = res.status ?? 1;
} finally { rmSync(tmp, { recursive: true, force: true }); }
