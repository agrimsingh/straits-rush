#!/usr/bin/env node
// Write the asset index into the assets folder, where the game fetches it at runtime.
// node scripts/assets/index.mjs [--dir=...] [--json] [--dry]
// The production build writes the same index into its output folder (vite-plugin.mjs).
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ASSET_DIR, MB, ROOT, fmt, isMain, parseArgs, safeExists, walkFiles } from './util.mjs';
import { PACK_EXT, readPack, readToc } from './pack.mjs';
import { RANGED_BYTES, fileCountWarning, hasReleasePacks, isReleasePack, isReusable, looseWins } from './release-layout.mjs';

const tocCache = new Map();
const add = (u, n) => { u.files++; u.bytes += n; };

export const INDEX_NAME = 'asset-index.json';

/** Per-team published-asset budgets (MB) from src/perf/budgets.json, when present. */
export function teamBudgets() {
  const out = {};
  try {
    for (const s of JSON.parse(readFileSync(join(ROOT, 'src/perf/budgets.json'), 'utf8')).subsystems ?? []) if (s.team && s.assetsMB) out[s.team] = (out[s.team] ?? 0) + s.assetsMB;
  } catch { /* optional */ }
  return out;
}

/** How `packs` describes a mounted pack, or null. */
export function mountOf(rel, { toc, tocEnd }, bytes) {
  if (toc.mount === null) return null;
  const names = Object.keys(toc.entries).sort((a, b) => (a < b ? -1 : 1));
  if (!names.length) return null;
  const sub = (toc.mount ?? '').replace(/^\/+|\/+$/g, '');
  return {
    path: rel, prefix: rel.slice(0, rel.lastIndexOf('/') + 1) + (sub ? sub + '/' : ''), entries: names.length,
    rawBytes: names.reduce((s, n) => s + toc.entries[n][2], 0), bytes, tocEnd,
    min: names[0], max: names.at(-1), ...(toc.mode ? { mode: toc.mode } : {}),
  };
}

/** Whether the file at `rel` holds a release pack. */
export function holdsRelease(dir, rel) {
  if (isReleasePack(rel)) return true;
  if (!isReusable(rel)) return false;
  try { return !!readToc(join(dir, rel))?.toc.meta?.release; } catch { return false; }
}

export function buildIndex(dir = ASSET_DIR, { budgetBytes } = {}) {
  const total = Object.values(teamBudgets()).reduce((a, b) => a + b, 0) || 500;
  budgetBytes ??= (Number(process.env.ASSET_BUDGET_MB) || total) * MB;
  const idx = { format: 'asset-index', version: 1, total: { files: 0, bytes: 0 }, budgetBytes, teams: {}, files: {}, packs: [] };
  const times = new Map(), release = [];
  for (const rel of walkFiles(dir).sort()) {
    if (rel === INDEX_NAME) continue;
    const f = join(dir, rel);
    let st;
    try { st = statSync(f); } catch { continue; }
    if (isReusable(rel) && holdsRelease(dir, rel)) {
      add(idx.total, st.size);
      add((idx.teams['release-packs'] ??= { files: 0, bytes: 0 }), st.size);
      release.push([rel, readToc(f), st.size]);
      continue;
    }
    idx.files[rel] = st.size;
    times.set(rel, st.mtimeMs);
    add(idx.total, st.size);
    const team = rel.includes('/') ? rel.split('/')[0] : '(root)';
    add((idx.teams[team] ??= { files: 0, bytes: 0 }), st.size);
    if (!rel.endsWith(PACK_EXT)) continue;
    try {
      let c = tocCache.get(f);
      if (!c || c.m !== st.mtimeMs || c.s !== st.size) tocCache.set(f, (c = { m: st.mtimeMs, s: st.size, t: readToc(f) }));
      if (c.t?.toc.meta?.release && isReleasePack(rel)) { release.push([rel, c.t, st.size]); continue; }
      const m = c.t && mountOf(rel, c.t, st.size);
      if (m) idx.packs.push(m);
    } catch (err) { console.warn(`[assets] unreadable pack ${rel}: ${err.message}`); }
  }
  // Files packed for release appear in `files` under their original paths; `total` counts files on disk.
  for (const [rel, { toc, tocEnd }, bytes] of release) {
    const paths = [];
    for (const n of Object.keys(toc.entries).sort()) {
      if (times.has(n) && looseWins(times.get(n), toc.meta.mtimes?.[n])) continue;
      idx.files[n] = toc.entries[n][2];
      paths.push(n);
    }
    if (!paths.length) continue;
    (idx.packed ??= {})[rel] = { v: toc.meta.hash, paths, ...(bytes > RANGED_BYTES ? { toc: tocEnd, bytes } : {}) };
    for (const m of toc.meta.mounts ?? []) if (paths.includes(m.path)) idx.packs.push(m);
  }
  return idx;
}

/** Store the index beside the assets. With no assets no index is left behind, so the game probes normally. */
export function saveIndex(idx, dir = ASSET_DIR) {
  const file = join(dir, INDEX_NAME);
  if (!idx.total.files) { rmSync(file, { force: true }); return false; }
  const text = JSON.stringify(idx);
  if (!safeExists(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
  return true;
}

export function summarize(idx, { hosting = true } = {}) {
  const pct = ((idx.total.bytes / idx.budgetBytes) * 100).toFixed(1);
  const lines = [`assets: ${idx.total.files} files, ${fmt(idx.total.bytes)} of ${fmt(idx.budgetBytes)} budget (${pct}%)`];
  for (const [t, u] of Object.entries(idx.teams).sort((a, b) => b[1].bytes - a[1].bytes)) {
    const pk = idx.packs.filter((p) => p.path.startsWith(t + '/'));
    const extra = pk.length ? `  (${pk.length} packs, ${pk.reduce((s, p) => s + p.entries, 0)} entries)` : '';
    lines.push(`  ${t.padEnd(14)} ${String(u.files).padStart(6)} files ${fmt(u.bytes).padStart(11)}${extra}`);
  }
  if (idx.total.bytes > idx.budgetBytes) lines.push('  WARNING: over the asset budget (ASSET_BUDGET_MB)');
  const packed = Object.values(idx.packed ?? {});
  if (packed.length) lines.push(`  ${packed.reduce((s, p) => s + p.paths.length, 0)} files inside ${packed.length} release packs`);
  const many = hosting && fileCountWarning(idx.total.files);
  if (many) lines.push(`  WARNING: ${many}`);
  return lines.join('\n');
}

if (isMain(import.meta.url)) {
  const { opt } = parseArgs(process.argv.slice(2));
  const dir = opt.dir ? resolve(opt.dir) : ASSET_DIR;
  const idx = buildIndex(dir);
  if (!opt.dry) console.error(saveIndex(idx, dir) ? `wrote ${join(dir, INDEX_NAME)}` : 'no assets: no index written');
  console.log(opt.json ? JSON.stringify(idx, null, 2) : summarize(idx));
}

/** For Node readers without an index: serve files from release packs when the loose file is gone. */
export function withReleasePacks(dir, read) {
  if (!hasReleasePacks(dir)) return read;
  const where = new Map(), open = new Map();
  for (const [file, m] of Object.entries(buildIndex(dir).packed ?? {})) for (const p of m.paths) where.set(p, file);
  return async (p) => {
    const k = p.replace(/^\/?__cursor\/assets\//, ''), file = where.get(k);
    if (!file) return read(p);
    if (!open.has(file)) open.set(file, readPack(readFileSync(join(dir, file))));
    return new Uint8Array(open.get(file).get(k)).buffer;
  };
}
