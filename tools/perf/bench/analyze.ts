import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { BUDGETS, frameTarget, subsystemBudget, tierBudget, type BudgetTier } from '../../../src/perf/budgets';
import { layerFromAsset, layerFromPath } from '../../../src/perf/probe/layers';

const MB = 1048576;
const r2 = (v: number) => Math.round(v * 100) / 100;

type Group = { files: number; raw: number; gz: number };
export function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.isFile()) out.push(p);
  }
  return out;
}

export function repoInventory(root: string) {
  let files: string[];
  try { files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * MB }).split('\0').filter((f) => f && !f.startsWith('public/__cursor/assets/') && !f.startsWith('docs/media/')); }
  catch { files = walk(path.join(root, 'src')).map((f) => path.relative(root, f)); }
  const bufs = new Map<string, Buffer[]>(); const big: { file: string; kb: number }[] = [];
  for (const f of files) {
    const abs = path.join(root, f); if (!fs.existsSync(abs)) continue;
    const b = fs.readFileSync(abs);
    const g = /^(src|tools)\//.test(f) ? layerFromPath(f) ?? 'other' : 'other';
    (bufs.get(g) ?? bufs.set(g, []).get(g)!).push(b);
    big.push({ file: f, kb: Math.round(b.length / 1024) });
  }
  const groups: Record<string, { files: number; rawKB: number; gzKB: number }> = {};
  let raw = 0;
  for (const [g, list] of bufs) { const all = Buffer.concat(list); raw += all.length; groups[g] = { files: list.length, rawKB: Math.round(all.length / 1024), gzKB: Math.round(zlib.gzipSync(all).length / 1024) }; }
  const gz = zlib.gzipSync(Buffer.concat([...bufs.values()].flat())).length;
  let pack = 0;
  try { const o = execFileSync('git', ['count-objects', '-v'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); for (const k of ['size', 'size-pack']) pack += Number(o.match(new RegExp(`^${k}: (\\d+)`, 'm'))?.[1] ?? 0) * 1024; } catch { /* not a repo */ }
  return { files: files.length, rawMB: r2(raw / MB), gzMB: r2(gz / MB), gitObjectsMB: r2(pack / MB), groups, largest: big.sort((a, b) => b.kb - a.kb).slice(0, 8) };
}

export function assetInventory(root: string) {
  const dir = path.join(root, 'public/__cursor/assets');
  const g: Record<string, Group> = {}; const big: { file: string; mb: number }[] = []; let total = 0, n = 0;
  for (const f of walk(dir)) {
    const rel = path.relative(dir, f), s = fs.statSync(f).size, k = rel.split(path.sep)[0];
    const e = (g[k] ??= { files: 0, raw: 0, gz: 0 }); e.files++; e.raw += s; total += s; n++;
    big.push({ file: rel, mb: r2(s / MB) });
  }
  return { files: n, totalMB: r2(total / MB), groups: Object.fromEntries(Object.entries(g).map(([k, v]) => [k, { layer: layerFromAsset(k), files: v.files, mb: r2(v.raw / MB) }])), largest: big.sort((a, b) => b.mb - a.mb).slice(0, 8) };
}

export function bundleInventory(dist: string) {
  let js = 0, gz = 0;
  for (const f of walk(path.join(dist, 'assets'))) if (/\.(js|css|wasm)$/.test(f)) { const b = fs.readFileSync(f); js += b.length; gz += zlib.gzipSync(b).length; }
  return { rawMB: r2(js / MB), gzMB: r2(gz / MB) };
}

export function transferByGroup(res: { url: string; bytes: number }[]) {
  const g: Record<string, number> = {}; let total = 0;
  for (const r of res) {
    const m = r.url.match(/\/__cursor\/assets\/([^/]+)\//);
    const k = m ? layerFromAsset(m[1]) : 'bundle';
    g[k] = (g[k] ?? 0) + r.bytes; total += r.bytes;
  }
  return { requests: res.length, totalMB: r2(total / MB), groups: Object.fromEntries(Object.entries(g).map(([k, v]) => [k, r2(v / MB)])) };
}

export interface Violation { team: string; layer: string; metric: string; measured: number; budget: number; ratio: number; route: string; evidence: string }

/** Worst route per layer and metric. */
export function aggregate(routes: any[]) {
  const L: Record<string, any> = {};
  for (const r of routes) {
    if (r.error) continue;
    for (const [k, l] of Object.entries<any>(r.layers)) {
      const a = (L[k] ??= { draws: 0, tris: 0, otherDraws: 0, otherTris: 0, cpuMs: 0, gpuMs: 0, where: {} });
      for (const m of ['draws', 'tris', 'otherDraws', 'otherTris', 'cpuMs', 'gpuMs']) if ((l[m] ?? 0) > a[m]) { a[m] = l[m]; a.where[m] = r.id; }
      if (l.gpuMs != null) (a.samples ??= []).push(l.gpuMs);
    }
    for (const [k, v] of Object.entries<any>(r.mem)) {
      const a = (L[k] ??= { draws: 0, tris: 0, otherDraws: 0, otherTris: 0, cpuMs: 0, gpuMs: 0, where: {} });
      if (v.texMB > (a.texMB ?? 0)) { a.texMB = v.texMB; a.where.texMB = r.id; }
      if (v.texMB + v.geoMB > (a.gpuMB ?? 0)) { a.gpuMB = r2(v.texMB + v.geoMB); a.where.gpuMB = r.id; }
    }
  }
  // One noisy route shouldn't convict a layer: with enough samples use the second highest.
  for (const a of Object.values(L)) { if (a.samples?.length >= 5) a.gpuMs = [...a.samples].sort((x: number, y: number) => y - x)[1]; delete a.samples; }
  return L;
}

export function violations(res: any): Violation[] {
  const tier = res.tier as BudgetTier, T = tierBudget(tier), B = frameTarget(tier), { vmGpu, vmCpu } = res.conversion;
  const out: Violation[] = [];
  const check = (layer: string, metric: string, measured: number, budget: number, route = '', evidence = '', slack = 1) => {
    if (budget > 0 && measured > budget * slack) out.push({ team: BUDGETS.subsystems.find((s) => s.id === layer)?.team ?? layer, layer, metric, measured: r2(measured), budget: r2(budget), ratio: r2(measured / budget), route, evidence });
  };
  const routes = res.routes.filter((r: any) => !r.error);
  const worst = (f: (r: any) => number) => routes.reduce((w: any, r: any) => (!w || f(r) > f(w) ? r : w), null);
  const frame = (metric: string, f: (r: any) => number, budget: number) => { const w = worst(f); if (w) check('frame', metric, f(w), budget, w.id); };
  frame('frame p50 ms', (r) => r.est.p50, B.frameMs);
  frame('frame p95 ms', (r) => r.est.p95, B.p95Ms);
  frame('frame p99 ms', (r) => r.est.p99, B.p99Ms);
  frame('main-pass draws', (r) => r.mainDraws.p95, T.draws);
  frame('main-pass ktris', (r) => r.mainTris.p95 / 1000, T.trisK);
  frame('all-pass draws', (r) => r.draws.p95, T.allPassDraws);
  frame('all-pass ktris', (r) => r.tris.p95 / 1000, T.allPassTrisK);
  frame('GPU MB', (r) => r.gl.totalMB, T.gpuMB);
  frame('shader programs', (r) => r.info.programs, T.programs);
  // Single hitches in short routes say little; judge the rate over the whole run.
  const frames = routes.reduce((s: number, r: any) => s + r.frames, 0), hits = routes.reduce((s: number, r: any) => s + r.hitchCount, 0);
  if (hits > 1) check('frame', 'hitches/min', (hits * 3600) / Math.max(3600, frames), B.hitchesPerMin, worst((r) => r.hitchCount).id);
  if (res.load) { check('frame', 'load s', res.load.ms / 1000, B.loadS, res.load.route); check('frame', 'download MB', res.load.transfer.totalMB, T.downloadMB, res.load.route); }

  const ev = (k: string, id: string, kind: string) => {
    const r = routes.find((x: any) => x.id === id); if (!r) return '';
    if (kind === 'cpu') return r.systems.filter((s: any) => s.id.startsWith(k + '/')).slice(0, 2).map((s: any) => `${s.id} ${s.ms} ms VM`).join(', ');
    const p = r.parts.filter((s: any) => s.id.startsWith(k + '/')).sort((x: any, y: any) => (kind === 'draws' ? y.draws - x.draws : y.tris - x.tris))[0];
    const h = r.heavy.find((s: any) => s.layer === k);
    return [p && `${p.id}: ${p.draws} draws, ${Math.round(p.tris / 1000)}k tris`, h && kind !== 'draws' && `heaviest ${h.name} ${Math.round(h.tris / 1000)}k`].filter(Boolean).join('; ');
  };
  for (const [k, a] of Object.entries<any>(res.layers)) {
    const b = subsystemBudget(k, tier); if (!b || res.content?.placeholders?.includes(k)) continue;
    check(k, 'draws', a.draws, b.draws, a.where.draws, ev(k, a.where.draws, 'draws'));
    check(k, 'ktris', Math.round(a.tris / 1000), b.trisK, a.where.tris, ev(k, a.where.tris, 'tris'));
    check(k, 'cpu ms', a.cpuMs * vmCpu, b.cpuMs, a.where.cpuMs, ev(k, a.where.cpuMs, 'cpu'), 1.15);
    if (k !== 'render' && a.gpuMs * vmGpu - b.gpuMs > 0.5) check(k, 'gpu ms', a.gpuMs * vmGpu, b.gpuMs, a.where.gpuMs, ev(k, a.where.gpuMs, 'gpu'), 1.3);
    // A venue is loaded before the player walks in, so its memory follows the indoor row.
    const pre = k === 'interiors' ? BUDGETS.indoor.find((x) => x.id === k) : undefined, M = BUDGETS.tiers.medium;
    const texCap = pre ? Math.round((pre.texMB * T.texMB) / M.texMB) : b.texMB, gpuCap = pre ? Math.round((pre.gpuMB * T.gpuMB) / M.gpuMB) : b.gpuMB;
    if (k !== 'render') { check(k, 'texture MB', a.texMB ?? 0, texCap, a.where.texMB, '', pre ? 1.1 : 1); check(k, 'GPU MB', a.gpuMB ?? 0, gpuCap, a.where.gpuMB); }
  }
  // Render total: the sum of measured parts on the worst route.
  if (routes.length) {
    const rend = (r: any) => Object.entries<any>(r.layers).filter(([k]) => k.startsWith('render')).reduce((s, [, l]) => s + (l.gpuMs ?? 0), 0) * vmGpu;
    const rs = [...routes].sort((x: any, y: any) => rend(y) - rend(x)), w = rs[rs.length >= 5 ? 1 : 0]; const rb = subsystemBudget('render', tier)!;
    check('render', 'gpu ms (measured parts)', rend(w), rb.gpuMs, w.id, Object.entries<any>(w.layers).filter(([k, l]) => k.startsWith('render:') && l.gpuMs).map(([k, l]) => `${k.slice(7)} ${r2(l.gpuMs * vmGpu)}`).join(', '), 1.15);
  }
  for (const s of BUDGETS.subsystems) {
    const b = subsystemBudget(s.id, tier)!;
    check(s.id, 'download MB', res.load?.transfer.groups[s.id] ?? 0, b.downloadMB, res.load?.route);
    check(s.id, 'repo gz KB', res.repo?.groups[s.id]?.gzKB ?? 0, b.repoKB);
    const assets = Object.entries<any>(res.assets?.groups ?? {}).filter(([, v]) => v.layer === s.id);
    check(s.id, 'assets MB', assets.reduce((x, [, v]) => x + v.mb, 0), b.assetsMB, '', assets.length ? (res.assets.largest.find((f: any) => f.file.startsWith(assets[0][0] + '/'))?.file ?? '') : '');
  }
  check('frame', 'repo gz MB', res.repo?.gzMB ?? 0, BUDGETS.repoGzipMB);
  return out.sort((a, b) => b.ratio - a.ratio);
}

export function verdict(res: any) {
  const B = frameTarget(res.tier ?? 'medium'); const ok = res.routes.filter((r: any) => !r.error);
  const failed = res.routes.filter((r: any) => r.error).map((r: any) => r.id);
  const over = ok.filter((r: any) => r.est.p50 > B.frameMs || r.est.p95 > B.p95Ms || r.est.p99 > B.p99Ms).map((r: any) => r.id);
  const broken = ok.filter((r: any) => r.shaderErrors).map((r: any) => r.id);
  return { holds: ok.length > 0 && !over.length && !failed.length && !broken.length, over, failed, broken };
}
