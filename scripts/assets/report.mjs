#!/usr/bin/env node
// Size report: node scripts/assets/report.mjs [--dir=assets] [--warn-mb=35] [--warn-files=16000] [--json] [--strict]
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { buildIndex, teamBudgets } from './index.mjs';
import { FILE_LIMIT, FILE_WARN, fileCountWarning, isReleasePack } from './release-layout.mjs';
import { ASSET_DIR, KNOWN, MB, ROOT, fmt, isBlocked, isMain, parseArgs, walkFiles } from './util.mjs';

const SKIP = new Set(['node_modules', 'dist', 'out', 'public/__cursor/assets']);
const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * MB, stdio: ['ignore', 'pipe', 'ignore'] });

export function repoFiles(root = ROOT) {
  try {
    const tracked = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter((f) => f && !f.startsWith('public/__cursor/assets/') && !f.startsWith('docs/media/'));
    // In hosted or copied checkouts git may answer for a parent repository.
    if (git(root, ['rev-parse', '--show-prefix']).trim() === '' && tracked.length) return { files: [...new Set(tracked)], git: true };
  } catch { /* no git */ }
  return { files: walkFiles(root, (rel, e) => e.isDirectory() && (SKIP.has(rel) || e.name === 'node_modules' || e.name === '__pycache__')), git: false };
}

const group = (f) => {
  const p = f.split('/');
  if (p[0] === 'src' && ['world', 'sim', 'render'].includes(p[1]) && p.length > 3) return `src/${p[1]}/${p[2]}`;
  if (['src', 'tools'].includes(p[0]) && p.length > 2) return `${p[0]}/${p[1]}`;
  return p.length > 1 ? p[0] : '(root)';
};

export function sizeReport({ root = ROOT, dir = ASSET_DIR, warnMB = 35, warnFiles = FILE_WARN } = {}) {
  const { files, git: hasGit } = repoFiles(root);
  const all = [], groups = new Map(), big = [], warnings = [];
  for (const f of files) {
    let b;
    try { if (!statSync(join(root, f)).isFile()) continue; b = readFileSync(join(root, f)); } catch { continue; }
    all.push(b);
    const k = group(f);
    (groups.get(k) ?? groups.set(k, []).get(k)).push(b);
    if (b.length > 64 * 1024) big.push({ file: f, bytes: b.length });
  }
  const cat = Buffer.concat(all);
  const repo = { files: all.length, bytes: cat.length, gzipBytes: gzipSync(cat).length, historyBytes: null, source: hasGit ? 'git' : 'walk' };
  if (hasGit) try {
    const o = git(root, ['count-objects', '-v']);
    repo.historyBytes = 1024 * ['size', 'size-pack'].reduce((s, k) => s + Number(new RegExp(`^${k}: (\\d+)`, 'm').exec(o)?.[1] ?? 0), 0);
  } catch { /* ignore */ }
  repo.groups = [...groups].map(([name, bs]) => { const c = Buffer.concat(bs); return { name, files: bs.length, bytes: c.length, gzipBytes: gzipSync(c).length }; }).sort((a, b) => b.gzipBytes - a.gzipBytes);
  repo.largest = big.sort((a, b) => b.bytes - a.bytes).slice(0, 10);
  if (repo.gzipBytes >= warnMB * MB) warnings.push(`source is ${fmt(repo.gzipBytes)} gzipped (warn at ${warnMB} MB)`);

  const idx = buildIndex(dir), budgets = teamBudgets();
  const assets = { ...idx.total, budgetBytes: idx.budgetBytes, fileLimit: FILE_LIMIT, warnFiles, packed: Object.values(idx.packed ?? {}).reduce((s, p) => s + p.paths.length, 0), teams: [] };
  for (const [team, u] of Object.entries(idx.teams)) {
    const pk = idx.packs.filter((p) => p.path.startsWith(team + '/')), budget = budgets[team] ? budgets[team] * MB : null;
    assets.teams.push({ team, ...u, budgetBytes: budget, packs: pk.length, packedEntries: pk.reduce((s, p) => s + p.entries, 0) });
    if (budget && u.bytes > budget) warnings.push(`${team}: ${fmt(u.bytes)} of assets exceeds its ${fmt(budget)} budget`);
  }
  assets.teams.sort((a, b) => b.bytes - a.bytes);
  const many = fileCountWarning(assets.files, warnFiles);
  if (many) warnings.push(many);
  const entries = Object.entries(idx.files).filter(([f]) => !isReleasePack(f));
  assets.largest = entries.sort((a, b) => b[1] - a[1]).slice(0, 10).map(([file, bytes]) => ({ file, bytes }));
  if (assets.bytes > assets.budgetBytes) warnings.push(`assets total ${fmt(assets.bytes)} exceeds ${fmt(assets.budgetBytes)}`);
  const bad = entries.filter(([f]) => isBlocked(f)).map(([f]) => f);
  if (bad.length) warnings.push(`forbidden asset types: ${bad.slice(0, 5).join(', ')}`);
  assets.unusual = entries.filter(([f]) => !isBlocked(f) && !KNOWN.has(extname(f).toLowerCase())).map(([f]) => f).slice(0, 20);
  return { repo, assets, warnings };
}

if (isMain(import.meta.url)) {
  const { opt } = parseArgs(process.argv.slice(2));
  const r = sizeReport({ dir: opt.dir ? resolve(opt.dir) : ASSET_DIR, warnMB: Number(opt['warn-mb']) || 35, warnFiles: Number(opt['warn-files']) || FILE_WARN });
  if (opt.json) console.log(JSON.stringify(r, null, 2));
  else {
    const f = (n) => (n == null ? '-' : fmt(n)).padStart(11);
    console.log(`Repository (${r.repo.source}): ${r.repo.files} files, ${fmt(r.repo.bytes)} raw, ${fmt(r.repo.gzipBytes)} gzipped${r.repo.historyBytes != null ? `, ${fmt(r.repo.historyBytes)} git history` : ''}`);
    for (const g of r.repo.groups.slice(0, 15)) console.log(`  ${g.name.padEnd(28)} ${String(g.files).padStart(5)} ${f(g.bytes)} ${f(g.gzipBytes)} gz`);
    console.log(`\nAssets: ${r.assets.files} of ${r.assets.fileLimit} files${r.assets.packed ? ` (${r.assets.packed} more inside release packs)` : ''}, ${fmt(r.assets.bytes)} of ${fmt(r.assets.budgetBytes)}`);
    for (const t of r.assets.teams) console.log(`  ${t.team.padEnd(16)} ${String(t.files).padStart(5)} files ${f(t.bytes)} / ${f(t.budgetBytes)}${t.packs ? `  ${t.packedEntries} entries in ${t.packs} packs` : ''}`);
    for (const a of r.assets.largest.slice(0, 5)) console.log(`    ${f(a.bytes)}  ${a.file}`);
    for (const w of r.warnings) console.warn(`WARNING: ${w}`);
  }
  if (opt.strict && r.warnings.length) process.exit(1);
}
