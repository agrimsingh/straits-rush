#!/usr/bin/env node
// Menu start on the high tier: time from launch until the race is visible, with blocking WebGL calls by caller.
// node src/world/engine/bench/glcost.mjs --dist=dist[,other] [--runs=1] [--track=marina-night] [--query=...] [--cold] [--menu=2] [--trace] [--shot=prefix] [--out=file.json]
// Several --dist folders run interleaved. --menu is the seconds spent in the menu before launching. --cold makes every program miss the GPU driver's shader cache.
// --trace attributes calls to source lines (needs a sourcemapped build) and adds some overhead.
import { chromium } from 'playwright-core';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const trace = process.argv.includes('--trace'), runs = +arg('runs', 1), cold = process.argv.includes('--cold'), dists = arg('dist', 'dist').split(',').map((d) => resolve(d));
let dist = dists[0];
const query = 'menu=1&quality=high&dynres=1&shadercheck=0' + (arg('query') ? '&' + arg('query') : '');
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

function init([trace, cold]) {
  const G = (window.__gl = { trace, on: false, calls: {}, links: 0, contexts: 0, hits: [], reads: new WeakMap() });
  Error.stackTraceLimit = 60;
  const wrap = (P, k) => {
    const f = P[k]; if (!f) return;
    P[k] = function (...a) {
      if (!G.on) return f.apply(this, a);
      const t = performance.now(), r = f.apply(this, a), d = performance.now() - t;
      if (k === 'linkProgram') G.links++;
      if (k === 'getContext') { if (!/webgl/.test(a[0])) return r; G.contexts++; }
      const c = (G.calls[k] ??= { n: 0, ms: 0 }); c.n++; c.ms += d;
      if (trace && (d > 15 || k === 'getContext' || k === 'linkProgram')) G.hits.push({ k, d, s: (k === 'getBufferSubData' && G.reads.get(a[2])) || new Error().stack });
      return r;
    };
  };
  for (const k of ['getProgramInfoLog', 'getShaderInfoLog', 'getParameter', 'getBufferSubData', 'readPixels', 'getProgramParameter', 'getShaderParameter', 'getError', 'getExtension', 'getUniformLocation', 'getActiveUniform', 'clientWaitSync', 'getQueryParameter', 'finish', 'linkProgram']) wrap(WebGL2RenderingContext.prototype, k);
  if (cold) {
    const P = WebGL2RenderingContext.prototype, src = P.shaderSource, kind = P.createShader, frag = new WeakSet();
    P.createShader = function (t) { const s = kind.call(this, t); if (t === this.FRAGMENT_SHADER) frag.add(s); return s; };
    P.shaderSource = function (s, code) {
      const i = code.lastIndexOf('}');
      if (frag.has(s) && i > 0 && /out highp vec4 pc_fragColor;/.test(code.slice(0, 200))) code = `${code.slice(0, i)}\npc_fragColor.rgb *= ${cold};\n${code.slice(i)}`;
      return src.call(this, s, code);
    };
  }
  wrap(HTMLCanvasElement.prototype, 'getContext'); wrap(OffscreenCanvas.prototype, 'getContext');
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
const add = (o, k, v) => (o[k] = (o[k] ?? 0) + v);
const top = (o, n = 25) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]));

const caller = (s) => {
  const out = [];
  for (const m of s.matchAll(/(https?:[^)]+):(\d+):(\d+)/g)) {
    const w = where({ url: m[1], lineNumber: m[2] - 1, columnNumber: m[3] - 1 });
    if (w.file.startsWith('src/') && !/app\/app\.ts|core\/bootTrace|app\/startProgress/.test(w.file)) out.push(`${w.file.replace('src/', '')}:${w.line}`);
  }
  return out.slice(0, 5).join(' < ') || '(async/three)';
};
async function once() {
  const b = await chromium.launch({ executablePath: exe, args: [...(mac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--mute-audio'] });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    await p.addInitScript(init, [trace, cold ? (1 + Math.random() * 0.001).toFixed(7) : '']);
    await p.goto(url, { timeout: 120000 });
    await p.waitForFunction(() => window.__game, null, { timeout: 120000 });
    await p.evaluate(() => window.__game.ready);
    const menu = await p.evaluate(async (ms) => {
      const t0 = performance.now(); let last = t0, worst = 0, frames = 0, slow = 0;
      await new Promise((ok) => { const tick = () => { const n = performance.now(), d = n - last; last = n; frames++; worst = Math.max(worst, d); if (d > 100) slow++; if (n - t0 < ms) requestAnimationFrame(tick); else ok(); }; requestAnimationFrame(tick); });
      return { fps: Math.round((frames * 1000) / (last - t0)), worst: Math.round(worst), slow, warm: window.__game.app.ctx.services.get('menuWarm')?.stats() };
    }, +arg('menu', 2) * 1000);
    const r = await p.evaluate(async (track) => {
      const app = window.__game.app, flow = window.__ui.flow, G = window.__gl, ph = {};
      const opts = flow.options; flow.options = function (...a) { const d = Date.now; Date.now = () => 1798000123456; try { return opts.apply(this, a); } finally { Date.now = d; } };
      const time = (o, k, n) => { const f = o[k]; o[k] = async (...a) => { const t = performance.now(); try { return await f.apply(o, a); } finally { const d = performance.now() - t; if (d > 150) ph[n] = Math.round(d); } }; };
      time(app, 'start', 'start'); time(app, 'settle', 'settle');
      for (const s of app.systems) if (s.onRaceStart) time(s, 'onRaceStart', s.id);
      if (G.trace) { const R = app.ctx.renderer, f = R.readRenderTargetPixelsAsync; R.readRenderTargetPixelsAsync = (...a) => { G.reads.set(a[5], new Error().stack); return f.apply(R, a); }; }
      G.on = true;
      const t0 = performance.now();
      await flow.launch({ mode: 'race', trackId: track });
      const t1 = performance.now();
      await new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q)));
      ph.reveal = Math.round(performance.now() - t1);
      const visible = performance.now() - t0;
      G.on = false;
      const sum = () => Object.fromEntries(Object.entries(G.calls).filter(([, c]) => c.ms > 20).sort((a, b) => b[1].ms - a[1].ms).map(([k, c]) => [k, `${Math.round(c.ms)}ms/${c.n}`]));
      const calls = sum();
      const race = app.session;
      const links0 = G.links, t2 = performance.now();
      let worst = 0, last = t2, frames = 0, live = true;
      const tick = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; frames++; if (live) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      G.on = true; G.calls = {};
      while (race.sim.status.phase === 'countdown') await new Promise((q) => setTimeout(q, 20));
      G.on = false; live = false;
      const cb = app.ctx.services.get('compileBatch');
      const countdown = { ms: Math.round(performance.now() - t2), frames, worst: Math.round(worst), links: G.links - links0, glMs: Math.round(Object.values(G.calls).reduce((n, c) => n + c.ms, 0)) };
      const w = app.ctx.services.get('perfPrewarm')?.stats?.() ?? {};
      return { visible: Math.round(visible), drivable: Math.round(performance.now() - t0), ph, links: links0, countdown, batch: cb && { batches: cb.batches, programs: cb.programs }, contexts: G.contexts, warm: { programs: w.programs, variants: w.variants, draws: w.warmDraws, timeouts: w.timeouts },
        calls, hits: G.hits, errors: app.errors, late: app.progress?.timedOut };
    }, arg('track', 'marina-night'));
    if (arg('shot')) await p.screenshot({ path: `${arg('shot')}-${dist.split('/').pop()}.jpg`, quality: 80 });
    const by = {}, lk = {};
    for (const h of r.hits) { const c = caller(h.s); if (h.k === 'linkProgram') add(lk, c.split(' < ').slice(0, 3).join(' < '), 1); else add(by, `${h.k} ${c}`, h.d); }
    delete r.hits;
    r.menu = menu;
    if (trace) { r.byCaller = top(by, 30); r.linksBy = top(lk, 15); }
    return r;
  } finally { await b.close(); }
}
const all = [];
const save = () => { if (arg('out')) { mkdirSync(dirname(resolve(arg('out'))), { recursive: true }); writeFileSync(arg('out'), JSON.stringify(all, null, 1)); } };
for (let i = 0; i < runs; i++) for (const d of i % 2 ? [...dists].reverse() : dists) { dist = d; const r = { dist: d.split('/').pop(), ...(await once()) }; all.push(r); save(); console.log(JSON.stringify(r)); }
for (const d of dists) for (const k of ['visible', 'drivable']) {
  const v = all.filter((r) => r.dist === d.split('/').pop()).map((r) => r[k]).sort((a, b) => a - b);
  console.log(d.split('/').pop(), k, 'ms', v.join(' '), 'median', v[v.length >> 1]);
}
server.close(); server.closeAllConnections();
