#!/usr/bin/env node
// Publish locally baked hero sites into the game's asset folder, one folder per site.
// node src/world/buildings/hero/tools/publish.mjs <site ...> [--to=dir] [--from=dir] [--remove]
// Without site names it only rebuilds the shared catalogue.
// Several publishers may run at once: files are replaced whole, and catalogue writes take turns.
import { randomBytes } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const from = resolve(opt('from', 'public/__cursor/assets/buildings/hero'));
const to = resolve(opt('to', 'public/__cursor/assets/buildings/hero'));
const settleMs = Number(opt('settle', 1500));
const sites = args.filter((a) => !a.startsWith('--'));
const MAPS = ['albedo', 'normal', 'orm'];
const files = (s) => s.buildings.flatMap((e) => [...e.lods.map((l) => l.file), ...(e.shadow ? [e.shadow] : []), ...(e.photoGlaze?.file ? [e.photoGlaze.file] : []), ...MAPS.filter((k) => e.atlas?.[k]).map((k) => e.atlas[k]), ...Object.values(e.baked?.maps ?? {})]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = randomBytes(6).toString('hex');
const fail = (msg) => { console.error(`[hero] ${msg}`); process.exit(1); };

const plain = (f) => { try { return readFileSync(f, 'utf8'); } catch { return null; } };
const text = plain;
const manifest = (f, data) => put(f, Buffer.from(data));
const size = (f) => { try { return statSync(f).size; } catch { return -1; } };
const parse = (t) => { try { const c = JSON.parse(t); return Array.isArray(c?.buildings) ? c : null; } catch { return null; } };
/** Reads a catalogue, waiting out a writer that is part way through. */
async function read(f, tries = 5) {
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(200 * i);
    const c = parse(text(f));
    if (c) return c;
  }
  return null;
}

/** Replaces `f` in one step, so readers see the old content or the new and never a part of it. */
function put(f, data) {
  // dot files stay out of asset syncs
  const tmp = join(dirname(f), `.${basename(f)}.${id}.tmp`), want = Buffer.byteLength(data);
  try {
    const fd = openSync(tmp, 'w');
    try { writeFileSync(fd, data); try { fsyncSync(fd); } catch { /* not every store syncs */ } } finally { closeSync(fd); }
    if (size(tmp) !== want) throw new Error(`short write to ${f}`);
    // the shared store can refuse to rename over a file that has conflict copies
    try { renameSync(tmp, f); } catch (e) {
      if (e.code !== 'ENOENT' && e.code !== 'EPERM' && e.code !== 'EXDEV') throw e;
      writeFileSync(f, data);
      if (size(f) !== want) throw new Error(`short write to ${f}`);
    }
  } finally { rmSync(tmp, { force: true }); }
}

// Best-effort turn taking. Correctness rests on whole-file replacement and re-checking, in case the store ignores exclusive creates.
const LOCK = join(to, '.index.lock'), STALE = 60000;
async function locked(fn) {
  let mine = false;
  for (const t0 = Date.now(); Date.now() - t0 < STALE * 1.5;) {
    try { writeFileSync(LOCK, id, { flag: 'wx' }); mine = true; break; } catch (e) {
      if (e.code !== 'EEXIST') break;
      try { if (Date.now() - statSync(LOCK).mtimeMs > STALE) { rmSync(LOCK, { force: true }); continue; } } catch { continue; }
      await sleep(100 + Math.random() * 300);
    }
  }
  try { return await fn(); } finally { if (mine && text(LOCK) === id) rmSync(LOCK, { force: true }); }
}

mkdirSync(join(to, 'sites'), { recursive: true });
for (const site of sites) {
  const dst = join(to, 'sites', site);
  if (args.includes('--remove')) { rmSync(dst, { recursive: true, force: true }); console.log(`[hero] removed ${site}`); continue; }
  const src = await read(join(from, 'local', site, 'site.json'), 1);
  if (!src) fail(`no local bake for ${site} in ${from}`);
  for (const f of files(src)) if (size(join(from, f)) < 0) fail(`${site}: ${f} is missing`);
  mkdirSync(dst, { recursive: true });
  const move = (f) => {
    const n = basename(f), a = join(from, f), b = join(dst, n);
    if (size(b) !== size(a)) put(b, readFileSync(a));
    return `sites/${site}/${n}`;
  };
  for (const e of src.buildings) { for (const l of e.lods) l.file = move(l.file); if (e.shadow) e.shadow = move(e.shadow); if (e.photoGlaze?.file) e.photoGlaze.file = move(e.photoGlaze.file); for (const k of MAPS) if (e.atlas?.[k]) e.atlas[k] = move(e.atlas[k]); for (const k in e.baked?.maps ?? {}) e.baked.maps[k] = move(e.baked.maps[k]); }
  manifest(join(dst, 'site.json'), JSON.stringify(src));
  const live = new Set(files(src).map((f) => basename(f)));
  for (const f of readdirSync(dst)) if (/\.(bin|ktx2|webp|png)$/.test(f) && !live.has(f)) rmSync(join(dst, f), { force: true });
  console.log(`[hero] published ${site} (${src.buildings.length} building(s))`);
}

// The catalogue is a cache of every site.json; concurrent publishers converge by re-checking.
const INDEX = join(to, 'index.json');
const scan = async () => {
  const all = [];
  for (const s of readdirSync(join(to, 'sites')).sort()) {
    const f = join(to, 'sites', s, 'site.json');
    if (s.startsWith('.') || size(f) < 0) continue;
    const c = await read(f);
    // leaving a site out would drop it from the game
    if (!c) { if (size(f) < 0) continue; throw new Error(`${f} is unreadable; ${INDEX} was left as it was`); }
    all.push(c);
  }
  return JSON.stringify({ version: all[0]?.version ?? 1, buildings: all.flatMap((s) => s.buildings) });
};
let done = null;
try {
  for (let i = 0; i < 8 && !done; i++) {
    const c = await locked(async () => { const c = await scan(); if (text(INDEX) !== c) manifest(INDEX, c); return c; });
    await sleep(settleMs * (1 + Math.random() * 0.5));
    if ((await scan()) === c && text(INDEX) === c) done = c;
  }
} catch (e) { fail(e.message); }
if (!done) fail(`the catalogue kept changing; run publish.mjs again without site names`);
console.log(`[hero] catalogue: ${parse(done).buildings.length} building(s)`);
