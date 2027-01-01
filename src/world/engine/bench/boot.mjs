#!/usr/bin/env node
// Cold boot breakdown: time to __game.ready per phase and per system.
// node src/world/engine/bench/boot.mjs [--dist=dist] [--runs=3] [--query=...] [--out=out/boot.json] [--cpu] [--compare=old.json]
// Without --dist it builds into out/boot/dist. --cpu adds one profiled run and needs a sourcemapped build.
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const flag = (k) => process.argv.includes(`--${k}`);
const cpu = flag('cpu'), runs = +arg('runs', 1), out = arg('out', 'out/boot.json');
const query = arg('query', 'autoplay=1&countdown=0&seed=1&menu=0') + (arg('extra') ? '&' + arg('extra') : '');
const dist = resolve(arg('dist', 'out/boot/dist'));
if (!arg('dist')) {
  const r = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error', ...(cpu ? ['--sourcemap', 'hidden'] : [])], { stdio: 'inherit' });
  if (r.status) process.exit(r.status);
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = join(dist, p);
  const ok = (x) => { try { return statSync(x).isFile(); } catch { return false; } };
  if (!ok(f)) f = extname(p) ? null : join(dist, 'index.html');
  if (!f) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' });
  createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/?${query}`;
const mac = process.platform === 'darwin';
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
const launch = () => chromium.launch({ executablePath: exe, args: [...(mac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio'] });

async function boot(profile) {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.addInitScript(() => {
      performance.setResourceTimingBufferSize(5000);
      const B = (window.__boot = { long: 0, links: 0 });
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) B.long += e.duration; }).observe({ entryTypes: ['longtask'] }); } catch {}
      const P = WebGL2RenderingContext.prototype, link = P.linkProgram;
      P.linkProgram = function (p) { B.links++; return link.call(this, p); };
    });
    let cdp;
    if (profile) { cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start'); }
    const t0 = Date.now();
    await page.goto(url, { timeout: 120000 });
    await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
    await page.evaluate(() => window.__game.ready);
    const wall = Date.now() - t0;
    let align = 0;
    if (profile) align = await page.evaluate(() => { const t = performance.now(); (function __align() { while (performance.now() - t < 50); })(); return t; });
    const prof = profile ? (await cdp.send('Profiler.stop')).profile : null;
    const r = await page.evaluate(() => {
      const g = window.__game, app = g.app, tr = app.bootTrace ?? { spans: [], live: {} };
      const res = performance.getEntriesByType('resource'), by = {};
      for (const e of res) { const k = e.name.match(/__cursor\/assets\/([^/]+)/)?.[1] ?? 'bundle'; const o = (by[k] ??= { n: 0, mb: 0 }); o.n++; o.mb += e.encodedBodySize / 1048576; }
      for (const k in by) by[k].mb = +by[k].mb.toFixed(1);
      const p = g.perf();
      let prewarm = null; try { const s = g.ctx.services.get('perfPrewarm')?.stats(); if (s) prewarm = { enabled: s.enabled, loadWaitMs: Math.round(s.loadWaitMs ?? 0), timeouts: s.timeouts, programs: s.programs }; } catch {}
      return { spans: tr.spans, live: { frames: tr.live.frames, ms: Math.round(tr.live.ms ?? 0) }, longMs: Math.round(window.__boot.long), links: window.__boot.links, resources: by, prewarm,
        scene: { track: g.ctx.race?.track.def.id, tiles: p.stream.loaded, pending: p.stream.pending, loads: p.stream.loads, cancels: p.stream.cancels, landmarks: app.landmarks.loaded.length, draws: p.drawCalls, ktris: Math.round(p.triangles / 1000), geometries: p.geometries, textures: p.textures },
        errors: app.errors.slice(0, 10) };
    });
    const first = r.spans[0]?.start ?? 0, last = r.spans.at(-1);
    r.readyMs = last ? last.start + last.ms : wall; r.wallMs = wall;
    r.spans.unshift({ name: 'modules:entry', start: 0, ms: first });
    if (prof) r.cpu = summarize(prof, align, r.spans);
    return r;
  } finally { await browser.close(); }
}

// Minimal sourcemap lookup.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', VAL = Object.fromEntries([...B64].map((c, i) => [c, i]));
const maps = new Map();
function loadMap(file) {
  const f = join(dist, 'assets', file + '.map');
  if (!existsSync(f)) return null;
  const m = JSON.parse(readFileSync(f, 'utf8')), lines = [];
  const src = m.sources.map((s) => s.replace(/^(\.\.\/)+/, '').replace(/^.*?((?:src|node_modules)\/)/, '$1'));
  let si = 0, ol = 0;
  for (const line of m.mappings.split(';')) {
    const segs = []; let col = 0;
    if (line) for (const seg of line.split(',')) {
      const v = []; let acc = 0, sh = 0;
      for (const ch of seg) { const d = VAL[ch]; acc += (d & 31) << sh; if (d & 32) sh += 5; else { v.push(acc & 1 ? -(acc >> 1) : acc >> 1); acc = 0; sh = 0; } }
      col += v[0];
      if (v.length > 1) { si += v[1]; ol += v[2]; segs.push(col, si, ol); }
    }
    lines.push(segs);
  }
  return { src, lines };
}
function where(c) {
  const file = c.url.split('/').pop();
  if (!maps.has(file)) maps.set(file, loadMap(file));
  const m = maps.get(file), s = m?.lines[c.lineNumber];
  if (!s?.length) return { file: file || '?', line: c.lineNumber + 1 };
  let i = 0; while (i + 3 < s.length && s[i + 3] <= c.columnNumber) i += 3;
  return { file: m.src[s[i + 1]], line: s[i + 2] + 1 };
}
const teamOf = (s) => (s.match(/^src\/world\/([^/]+)/) ?? s.match(/^src\/sim\/([^/]+)\//) ?? s.match(/^src\/([^/]+)/) ?? s.match(/node_modules\/([^/]+)/))?.[1] ?? s;
const add = (o, k, v) => (o[k] = (o[k] ?? 0) + v);
const top = (o, n = 25) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]));

function summarize(p, align, spans) {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  for (const n of p.nodes) for (const c of n.children ?? []) byId.get(c).parent = n;
  let t = p.startTime, at = 0;
  for (let i = 0; i < p.samples.length; i++) { t += p.timeDeltas[i]; if (byId.get(p.samples[i]).callFrame.functionName === '__align') { at = t; break; } }
  const off = at / 1000 - align;
  const info = (n) => {
    if (n.info) return n.info;
    const chain = [];
    for (let x = n; x?.parent; x = x.parent) { x.loc ??= x.callFrame.url ? where(x.callFrame) : { file: x.callFrame.functionName, line: 0 }; chain.push(x); }
    const own = chain.find((x) => x.loc.file.startsWith('src/')) ?? chain[0];
    const leaf = chain[0];
    return (n.info = { team: teamOf(own.loc.file), file: own.loc.file, fn: `${own.loc.file}:${own.loc.line}`, leaf: leaf.loc.file.startsWith('src/') ? null : leaf.callFrame.functionName, chain: [...new Set(chain.filter((x) => x.loc.file.startsWith('src/')).map((x) => `${x.loc.file}:${x.loc.line}`))] });
  };
  const team = {}, file = {}, fn = {}, leaf = {}, incl = {}, phase = {};
  const inner = spans.filter((s) => !/^(init|raceStart|settle|world|settle:.*|job:.*|landmark:.*)$/.test(s.name));
  t = p.startTime;
  p.samples.forEach((id, k) => {
    t += p.timeDeltas[k];
    const n = byId.get(id), d = (p.timeDeltas[k + 1] ?? 0) / 1000;
    if (!n.parent || n.callFrame.functionName === '(idle)') return;
    const i = info(n), ms = t / 1000 - off;
    add(team, i.team, d); add(file, i.file, d); add(fn, i.fn, d);
    if (i.leaf) add(leaf, i.leaf, d);
    for (const c of i.chain) add(incl, c, d);
    const s = inner.find((s) => ms >= s.start && ms < s.start + s.ms)?.name ?? 'settle';
    add((phase[s] ??= {}), i.file, d);
  });
  const phases = {};
  for (const [k, v] of Object.entries(phase)) if (Object.values(v).reduce((a, b) => a + b, 0) > 300) phases[k] = top(v, 8);
  return { team: top(team), file: top(file, 40), self: top(fn, 40), native: top(leaf, 20), inclusive: top(incl, 80), phases };
}

try {
  const all = [];
  for (let i = 0; i < runs; i++) { const r = await boot(false); all.push(r); console.log(`run ${i + 1}: ${(r.readyMs / 1000).toFixed(1)} s`); }
  all.sort((a, b) => a.readyMs - b.readyMs);
  const med = all[all.length >> 1];
  const res = { query, runs: all.map((r) => r.readyMs), ...med };
  if (cpu) { const r = await boot(true); res.profiled = { readyMs: r.readyMs, spans: r.spans, ...r.cpu }; }
  const agg = (r) => { const o = {}; for (const s of r.spans) add(o, s.name, s.ms); return o; };
  const old = arg('compare') ? agg(JSON.parse(readFileSync(arg('compare'), 'utf8'))) : null;
  const cur = agg(res);
  for (const s of res.spans) if (s.ms >= 100 && !/^(job|landmark):/.test(s.name)) console.log(`${String(s.start).padStart(6)} ${String(s.ms).padStart(6)} ms ${s.sync !== undefined ? `(sync ${s.sync})`.padEnd(12) : ''.padEnd(12)} ${s.name}${old && old[s.name] !== undefined ? `  was ${old[s.name]}` : ''}`);
  const longest = {}; for (const s of res.spans) if (/^(job|landmark):/.test(s.name)) longest[s.name] = Math.max(longest[s.name] ?? 0, s.ms);
  console.log('longest jobs and landmarks:', JSON.stringify(top(longest, 10)));
  console.log(JSON.stringify({ live: res.live, longMs: res.longMs, links: res.links, prewarm: res.prewarm, scene: res.scene, errors: res.errors }));
  if (res.profiled) console.log('cpu by team:', JSON.stringify(res.profiled.team));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(res, null, 1));
} finally { server.closeAllConnections(); server.close(); }
