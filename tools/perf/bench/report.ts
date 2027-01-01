import { frameTarget, subsystemBudget, tierBudget, type BudgetTier } from '../../../src/perf/budgets';

const k = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n)));
const table = (head: string[], rows: (string | number)[][]) => [`| ${head.join(' | ')} |`, `|${head.map((_, i) => (i ? '--:' : '---')).join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const f1 = (v: number) => v.toFixed(1);

export function report(res: any): string {
  const T = tierBudget(res.tier as BudgetTier), B = frameTarget(res.tier), { vmGpu, vmCpu } = res.conversion;
  const ok = res.routes.filter((r: any) => !r.error);
  const tz = res.tz ?? 'UTC';
  const when = `${new Date(res.date).toLocaleString('sv-SE', { timeZone: tz }).slice(0, 16)} ${tz === 'Asia/Singapore' ? 'SGT' : tz}`;
  const o: string[] = [`# Performance on ${res.ref ?? 'main'} @ ${res.commit}`, ''];
  o.push(`Measured ${when}, \`${res.tier}\` tier, ${res.size?.join('×')}. Milliseconds are estimates for ${T.work === 1 ? 'the reference laptop' : `the tier's device class (${T.device})`} (GPU ×${vmGpu}, CPU ×${vmCpu}) unless marked VM. Budgets: \`perf-budgets.md\`.`, '');
  const v = res.verdict;
  o.push(v.holds ? `**Target holds** on ${ok.length === 1 ? 'the route' : `all ${ok.length} routes`}.` : `**Target missed.** ${v.over.length ? `Over budget: ${v.over.join(', ')}.` : ''} ${v.failed.length ? `Failed to run: ${v.failed.join(', ')}.` : ''}`);
  if (v.broken?.length) o.push('', `**Shaders failed to compile** on ${v.broken.join(', ')}, so content is missing and these times read low. First error: \`${ok.find((r: any) => r.shaderErrors).shaderErrors.first}\`.`);
  if (res.previous) o.push('', res.previous);
  o.push(`\nContent: ${res.content.systems} active systems (${res.content.ids.join(', ') || 'none'}), ${res.content.landmarks} landmarks, render parts: ${res.content.renderSystems.join(', ') || 'none'}${res.content.post ? ', post' : ''}.`, '');

  o.push('## Routes', table(['Route', 'p50', 'p95', 'p99', 'max', 'VM p50', 'CPU p50', 'GPU p50', 'Hitches', 'Draws main/all', 'Tris main/all', 'GPU MB'],
    ok.map((r: any) => [r.id, f1(r.est.p50), f1(r.est.p95), f1(r.est.p99), f1(r.est.max), f1(r.frame.p50), f1(r.cpu.p50 * vmCpu), f1(r.gpu.p50 * vmGpu), r.hitchCount, `${r.mainDraws.p95}/${r.draws.p95}`, `${k(r.mainTris.p95)}/${k(r.tris.p95)}`, Math.round(r.gl.totalMB)])));
  o.push(`\nLimits: p50 ${B.frameMs}, p95 ${B.p95Ms}, p99 ${B.p99Ms} ms; draws ${T.draws}/${T.allPassDraws}; tris ${k(T.trisK * 1000)}/${k(T.allPassTrisK * 1000)}; GPU ${T.gpuMB} MB.`);
  const refs = ok.map((r: any) => r.refMs).filter(Boolean);
  if (refs.length) { const base = Math.min(...refs, res.refBase || Infinity); const noisy = ok.filter((r: any) => r.refMs > base * 1.25 || r.spread > 1.3).map((r: any) => r.id);
    o.push(`\nHost GPU reference ${base.toFixed(2)} ms quiet.${noisy.length ? ` Contended while measuring ${noisy.join(', ')}; those times read high.` : ' No contention detected.'}`); }
  const hot = ok.filter((r: any) => !r.perSegment).flatMap((r: any) => (r.segments ?? []).map((g: any) => ({ ...g, route: r.id }))).filter((g: any) => g.p95 > B.p95Ms).sort((x: any, y: any) => y.p95 - x.p95).slice(0, 10);
  if (hot.length) o.push('', '## Hot spots', 'Slowest sampled stretches and the layers drawing most there.', '', table(['Route', 'Position', 'p50', 'p95', 'Draws', 'Tris', 'Heaviest layers'],
    hot.map((g: any) => [g.route, (g.pos ?? []).join(','), f1(g.p50), f1(g.p95), g.draws, k(g.tris), Object.entries(g.layers as Record<string, number[]>).sort((x, y) => y[1][1] + y[1][0] * 3000 - x[1][1] - x[1][0] * 3000).slice(0, 3).map(([n, [d, t]]) => `${n} ${d}/${k(t)}`).join(', ')])));
  const segs = ok.filter((r: any) => r.perSegment).flatMap((r: any) => (r.segments ?? []).map((g: any) => [`${r.id} / ${g.id}`, f1(g.p50), f1(g.p95), g.draws, k(g.tris)]));
  if (segs.length) o.push('', '## Segments and views', table(['Segment', 'p50', 'p95', 'Draws', 'Tris'], segs));
  for (const r of res.routes.filter((x: any) => x.error)) o.push(`- ${r.id} failed: ${String(r.error).slice(0, 200)}`);

  o.push('', '## Over budget');
  if (!res.violations.length) o.push('Nothing over budget.');
  else o.push(table(['Team', 'Metric', 'Measured', 'Budget', '×', 'Route', 'Evidence'], res.violations.slice(0, 30).map((x: any) => [x.team === x.layer ? x.layer : `${x.team}/${x.layer}`, x.metric, x.measured, x.budget, x.ratio, x.route ?? '', x.evidence ?? ''])));

  o.push('', '## Cost by layer', 'Worst route per column (second worst for GPU ms over five or more routes); budget in brackets. GPU ms comes from hiding the layer (shadow and reflection updates paused for content layers); values under ~0.5 ms are noise.', '');
  const lay = Object.entries<any>(res.layers).filter(([, l]) => l.draws || l.cpuMs >= 0.05 || l.gpuMs >= 0.05 || l.gpuMB >= 1).sort((a, b) => b[1].gpuMs + b[1].cpuMs - a[1].gpuMs - a[1].cpuMs);
  o.push(table(['Layer', 'Draws', 'Tris', 'Extra-pass draws', 'Extra-pass tris', 'GPU ms', 'CPU ms', 'Tex MB', 'GPU MB'], lay.map(([id, l]) => {
    const b = subsystemBudget(id, res.tier); const c = (x: string, y?: number | string) => (b && y ? `${x} (${y})` : x);
    return [id, c(String(l.draws), b?.draws), c(k(l.tris), b?.trisK ? k(b.trisK * 1000) : 0), l.otherDraws, k(l.otherTris), c(f1(l.gpuMs * vmGpu), b?.gpuMs), c((l.cpuMs * vmCpu).toFixed(2), b?.cpuMs), c(String(Math.round(l.texMB ?? 0)), b?.texMB), c(String(Math.round(l.gpuMB ?? 0)), b?.gpuMB)];
  })));

  const top = (key: string, score: (x: any) => number, n: number) => { const m = new Map<string, any>(); for (const r of ok) for (const x of r[key]) { const id = x.id ?? x.name; if (!m.has(id) || score(x) > score(m.get(id))) m.set(id, { ...x, route: r.id }); } return [...m.values()].sort((a, b) => score(b) - score(a)).slice(0, n); };
  const parts = top('parts', (x) => x.tris + x.draws * 3000, 8), heavy = top('heavy', (x) => x.tris, 6).filter((h) => h.tris >= 1000), sys = top('systems', (x) => x.ms, 6).filter((s) => s.ms >= 0.02);
  if (parts.length) o.push('', '## Heaviest content', table(['Part', 'Draws', 'Tris', 'Route'], parts.map((p) => [p.id, p.draws, k(p.tris), p.route])));
  if (heavy.length) o.push('', `Largest single meshes: ${heavy.map((h) => `${h.name} ${k(h.tris)}${h.instances > 1 ? ` (${h.instances} inst)` : ''}`).join('; ')}.`);
  if (sys.length) o.push('', `Costliest updates (laptop ms): ${sys.map((s) => `${s.id} ${(s.ms * vmCpu).toFixed(2)}`).join('; ')}.`);

  const hit = ok.flatMap((r: any) => r.hitches.map((h: any) => ({ ...h, route: r.id }))).sort((a: any, b: any) => b.ms - a.ms).slice(0, 6);
  o.push('', '## Hitches');
  o.push(hit.length ? table(['Route', 'Position', 'ms', 'Likely cause'], hit.map((h: any) => [h.route, h.pos.join(','), Math.round(h.ms), h.cause])) : 'None detected.');
  const lates = [...new Set(ok.flatMap((r: any) => r.late ?? []))].slice(0, 8);
  o.push(`\nShaders compiled after each route started (including background prewarming): ${ok.reduce((s: number, r: any) => s + r.latePrograms, 0)}.${lates.length ? ` Including ${lates.join(', ')}.` : ''}`);
  for (const r of ok.filter((x: any) => x.live)) o.push(`Real-time pass on ${r.id} (vsync-capped, VM): ${r.live.fps} fps, p99 ${r.live.p99} ms, max ${r.live.max} ms, ${r.live.over33}/${r.live.frames} frames over 34 ms, ${r.live.longTasks} long tasks.`);

  const peak = ok.reduce((w: any, r: any) => (!w || r.gl.totalMB > w.gl.totalMB ? r : w), null);
  o.push('', '## Memory, loading and size');
  if (peak) o.push(`- GPU memory ${Math.round(peak.gl.totalMB)} MB (buffers ${Math.round(peak.gl.bufferMB)}, textures and targets ${Math.round(peak.gl.textureMB)}, renderbuffers ${Math.round(peak.gl.rbMB)}). JS heap ${Math.round(Math.max(...ok.map((r: any) => r.heapMB)))} MB. ${Math.max(...ok.map((r: any) => r.info.geometries))} geometries, ${Math.max(...ok.map((r: any) => r.info.textures))} textures, ${Math.max(...ok.map((r: any) => r.info.programs))} programs.`);
  if (peak?.glTop?.length) o.push(`- Largest GPU allocations: ${peak.glTop.slice(0, 6).join(', ')}.`);
  if (res.load) o.push(`- Load ${f1(res.load.ms / 1000)} s (${res.load.route}, local server). Downloaded ${res.load.transfer.totalMB} MB in ${res.load.transfer.requests} requests (uncompressed): ${Object.entries<number>(res.load.transfer.groups).sort((a, b) => b[1] - a[1]).map(([g, v]) => `${g} ${v}`).join(', ')}.`);
  if (res.bundle) o.push(`- Built JS/CSS ${res.bundle.rawMB} MB raw, ${res.bundle.gzMB} MB gzipped.`);
  if (res.repo) o.push(`- Repository ${res.repo.gzMB} MB gzipped (${res.repo.rawMB} MB raw, ${res.repo.files} files; git objects ${res.repo.gitObjectsMB} MB). Largest groups, gzipped KB: ${Object.entries<any>(res.repo.groups).sort((a, b) => b[1].gzKB - a[1].gzKB).slice(0, 10).map(([g, v]) => `${g} ${v.gzKB}`).join(', ')}.`);
  if (res.assets) o.push(`- Assets ${res.assets.totalMB} MB in ${res.assets.files} files${res.assets.files ? `: ${Object.entries<any>(res.assets.groups).sort((a, b) => b[1].mb - a[1].mb).map(([g, v]) => `${g} ${v.mb} MB/${v.files}`).join(', ')}. Largest: ${res.assets.largest.slice(0, 3).map((f: any) => `${f.file} ${f.mb} MB`).join(', ')}` : ''}.`);
  const errs = [...new Set(ok.flatMap((r: any) => r.errors.map((e: any) => `${e.source}: ${e.message}`.slice(0, 160))))].slice(0, 5);
  if (errs.length) o.push(`- Runtime errors: ${errs.join(' | ')}`);
  o.push('', `Method: fixed 1/60 s steps on a production build, GPU time by ${res.timer === 'query' ? 'timer query' : 'synchronous readback'}; each route samples several segments. Run took ${Math.round(res.durationS)} s. \`node tools/perf/bench.mjs\`.`);
  return o.join('\n') + '\n';
}

/** Runs in the page. */
export const CHART = `function (res) {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const g = c.getContext('2d');
  g.fillStyle = '#11151c'; g.fillRect(0, 0, 1600, 900);
  const text = (t, x, y, s = 18, col = '#e6e9ef', w = 400) => { g.font = w + ' ' + s + 'px -apple-system, Helvetica, sans-serif'; g.fillStyle = col; g.fillText(t, x, y); };
  const ok = res.routes.filter((r) => !r.error);
  text('Estimated frame time on a typical laptop', 50, 60, 34, '#fff', 600);
  text(res.commit + ' · ' + res.tier + ' · 1920×1080 · ' + (res.verdict.holds ? 'target holds' : 'target missed'), 50, 95, 20, res.verdict.holds ? '#6fd49a' : '#ff8a7a');
  const X = 110, Y = 130, Wd = 1440, H = 330;
  const top = Math.max(25, Math.ceil(Math.max(...ok.map((r) => r.est.p99)) * 1.3 / 5) * 5);
  const y = (v) => Y + H - Math.min(v, top) / top * H;
  for (let v = 0; v <= top; v += top > 60 ? 20 : 10) { g.fillStyle = '#262c36'; g.fillRect(X, y(v), Wd, 1); text(v + ' ms', 40, y(v) + 6, 15, '#8b94a3'); }
  const sw = Wd / Math.max(1, ok.length);
  ok.forEach((r, i) => {
    const x0 = X + i * sw; if (i % 2) { g.fillStyle = 'rgba(255,255,255,0.03)'; g.fillRect(x0, Y, sw, H); }
    const n = r.seriesMed.length;
    r.series.forEach((v, j) => { g.fillStyle = 'rgba(120,170,255,0.25)'; g.fillRect(x0 + j / n * sw, y(v), Math.max(1, sw / n), Y + H - y(v)); });
    r.seriesMed.forEach((v, j) => { g.fillStyle = v > 16.7 ? '#ff7a6a' : '#5b9cff'; g.fillRect(x0 + j / n * sw, y(v), Math.max(1.2, sw / n), Y + H - y(v)); });
    text(r.id.slice(0, Math.floor(sw / 10)), x0 + 6, Y + H + 24, 16); text('p50 ' + r.est.p50 + '  p95 ' + r.est.p95, x0 + 6, Y + H + 46, 14, '#8b94a3');
  });
  g.fillStyle = '#f2c14e'; g.fillRect(X, y(16.7), Wd, 2); text('60 fps', X + Wd - 60, y(16.7) - 8, 15, '#f2c14e');
  const cols = [['Triangles (main pass)', (l) => l.tris, (v) => v < 1000 ? '' + v : v < 10000 ? (v / 1000).toFixed(1) + 'k' : (v / 1000).toFixed(0) + 'k'], ['Draw calls (main pass)', (l) => l.draws, (v) => '' + v], ['CPU ms', (l) => l.cpuMs * res.conversion.vmCpu, (v) => v.toFixed(2)]];
  cols.forEach(([title, f, fmt], i) => {
    const x0 = 50 + i * 510; text(title, x0, 560, 22, '#fff', 600);
    const rows = Object.entries(res.layers).map(([k, l]) => [k, f(l)]).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 9);
    rows.forEach(([k, v], j) => { const yy = 585 + j * 33; text(k, x0, yy + 17, 16); g.fillStyle = '#4fb3a5'; g.fillRect(x0 + 130, yy + 3, Math.max(2, v / rows[0][1] * 260), 18); text(fmt(v), x0 + 400, yy + 17, 16, '#b8c0cc'); });
  });
  return c.toDataURL('image/jpeg', 0.9);
}`;
