#!/usr/bin/env node
// Attributes hitches and memory growth on the flight route to systems.
// npx vite build --outDir out/prof --minify false
// node src/world/engine/bench/profile.mjs --dist=out/prof --out=out/prof.json [--laps=2] [--query=without=x] [--cpu] [--heap] [--light] [--hops=12]
// --hops visits points on the route and settles at each, for a quick memory-only comparison.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const flag = (k) => process.argv.includes(`--${k}`);
const dist = arg('dist', 'out/prof'), out = arg('out', 'out/prof.json'), laps = +arg('laps', 1), speed = +arg('speed', 125), query = arg('query', '');
const light = flag('light');
const path = [[-300, 300], [-900, -100], [-700, -900], [200, -1300], [900, -900], [1300, 0], [1500, 900], [600, 1300], [-400, 1500], [-1500, 1700], [-1900, 600], [-300, 300]];
const total = path.slice(1).reduce((a, b, i) => a + Math.hypot(b[0] - path[i][0], b[1] - path[i][1]), 0);
const lapS = total / speed;

// Map bundle lines back to source files using the comments an unminified build keeps.
const maps = new Map();
function srcOf(url, line) {
  const f = url?.split('/').pop();
  if (!f || !f.endsWith('.js')) return '?';
  let m = maps.get(f);
  if (!m) {
    m = [];
    const p = join(dist, 'assets', f);
    if (existsSync(p)) readFileSync(p, 'utf8').split('\n').forEach((l, i) => { const r = /^\/\/(?:#region)? ((?:src|node_modules)\/\S+)/.exec(l); if (r) m.push([i, r[1]]); });
    maps.set(f, m);
  }
  let lo = 0, hi = m.length - 1, r = f;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (m[mid][0] <= line) { r = m[mid][1]; lo = mid + 1; } else hi = mid - 1; }
  return r;
}
const teamOf = (s) => (s.match(/^src\/world\/([^/]+)/) ?? s.match(/^src\/([^/]+)/) ?? s.match(/node_modules\/([^/]+)/))?.[1] ?? s;
const plumbing = (s) => !s.startsWith('src/') || /^src\/(core|app|perf)\//.test(s) || /^src\/world\/engine\/(assets|stream)/.test(s);
function ownerOfStack(stack) {
  const fr = [...(stack ?? '').matchAll(/(https?:\/\/[^\s)]+\.js):(\d+):\d+/g)].map((m) => srcOf(m[1], +m[2] - 1));
  return fr.find((s) => !plumbing(s)) ?? fr.find((s) => s.startsWith('src/')) ?? fr[0] ?? '?';
}

const port = 5400 + Math.floor(Math.random() * 500);
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', dist, '--port', String(port), '--strictPort', '--bypass-lock'], { stdio: 'ignore' });
const url = `http://127.0.0.1:${port}`;
for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
const mac = process.platform === 'darwin';
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, args: [...(mac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });

function install({ light }) {
  const T = window.__glmem, P = WebGL2RenderingContext.prototype, MB = 1048576;
  const st = (window.__prof = { on: false, cur: null, who: null, acc: {}, live: new Map(), frame: {}, slow: [], loaf: [], links: [] });
  Error.stackTraceLimit = 30;
  const owner = () => {
    if (st.cur) {
      let o = st.cur, top = o;
      while (o.parent && !o.parent.isScene && o.parent !== st.cityRoot) { o = o.parent; top = o; if (o.parent.name === 'landmarks' || o.parent === st.streamRoot) break; }
      const n = (top.name || top.type) + (top === st.streamRoot ? '' : '');
      return 'obj:' + (top.parent === st.streamRoot ? 'tiles/' + n.split(':')[0] : top.parent?.name === 'landmarks' ? 'landmarks/' + n : n);
    }
    if (st.who) return 'sys:' + st.who;
    return st.armed ? 'stack:' + new Error().stack : 'boot';
  };
  const cache = new Map();
  const key = () => { const k = owner(); let c = cache.get(k); if (!c) cache.set(k, (c = k)); return c; };
  const held = new WeakMap();
  const sum = () => T.buffer + T.texture + T.renderbuffer;
  const bound = { buf: {}, unit: 0, tex: {}, rb: null };
  const wrap = (n, f) => { const o = P[n]; if (o) P[n] = function (...a) { return f.call(this, o, a); }; };
  wrap('bindBuffer', function (o, a) { bound.buf[a[0]] = a[1]; return o.apply(this, a); });
  wrap('bindBufferBase', function (o, a) { bound.buf[a[0]] = a[2]; return o.apply(this, a); });
  wrap('bindBufferRange', function (o, a) { bound.buf[a[0]] = a[2]; return o.apply(this, a); });
  wrap('activeTexture', function (o, a) { bound.unit = a[0]; return o.apply(this, a); });
  wrap('bindTexture', function (o, a) { bound.tex[bound.unit + ':' + a[0]] = a[1]; return o.apply(this, a); });
  wrap('bindRenderbuffer', function (o, a) { bound.rb = a[1]; return o.apply(this, a); });
  const tex = (t) => bound.tex[bound.unit + ':' + (t >= 0x8515 && t <= 0x851a ? 0x8513 : t)];
  const charge = (obj, d, desc) => {
    if (!obj || !d) return;
    let h = held.get(obj);
    if (!h) { h = { k: light ? '' : key(), b: 0, desc, late: st.on }; held.set(obj, h); if (!light) st.live.set(obj, h); }
    h.b += d;
    st.acc[h.k] = (st.acc[h.k] ?? 0) + d;
    if (st.on && d > 0) { st.frame.alloc = (st.frame.alloc ?? 0) + d; const u = (st.frame.up ??= {}); u[h.k] = (u[h.k] ?? 0) + d; }
  };
  const alloc = (n, pick, desc) => wrap(n, function (o, a) {
    const b = sum(), t = performance.now(); const r = o.apply(this, a);
    if (st.on) st.frame.gl = (st.frame.gl ?? 0) + performance.now() - t;
    charge(pick(a), sum() - b, desc(a)); return r;
  });
  alloc('bufferData', (a) => bound.buf[a[0]], () => 'buffer');
  for (const n of ['texStorage2D', 'texStorage3D']) alloc(n, (a) => tex(a[0]), (a) => `tex ${a[3]}x${a[4]}${a[5] ? 'x' + a[5] : ''}`);
  for (const n of ['texImage2D', 'texImage3D', 'compressedTexImage2D', 'compressedTexImage3D', 'generateMipmap']) alloc(n, (a) => tex(a[0]), (a) => `tex ${a.length >= 8 ? a[3] + 'x' + a[4] : (a[5]?.width ?? '') + 'x' + (a[5]?.height ?? '')}`);
  alloc('renderbufferStorage', () => bound.rb, (a) => `rb ${a[2]}x${a[3]}`);
  alloc('renderbufferStorageMultisample', () => bound.rb, (a) => `rb ${a[3]}x${a[4]}x${a[1]}`);
  for (const n of ['deleteBuffer', 'deleteTexture', 'deleteRenderbuffer']) wrap(n, function (o, a) { const b = sum(); const r = o.apply(this, a); const h = a[0] && held.get(a[0]); if (h) { st.acc[h.k] -= b - sum(); held.delete(a[0]); st.live.delete(a[0]); } return r; });
  for (const n of ['bufferSubData', 'texSubImage2D', 'texSubImage3D', 'getProgramParameter', 'getProgramInfoLog', 'getShaderParameter', 'getUniformLocation', 'readPixels', 'getError', 'getParameter', 'finish', 'compileShader', 'getActiveUniform', 'checkFramebufferStatus'])
    wrap(n, function (o, a) { if (!st.on) return o.apply(this, a); const t = performance.now(); const r = o.apply(this, a); const d = performance.now() - t; st.frame.gl = (st.frame.gl ?? 0) + d; if (d > 8) { const u = (st.frame.stall ??= {}); const k = n + ' ' + key(); u[k] = (u[k] ?? 0) + d; } return r; });
  wrap('linkProgram', function (o, a) { if (st.on) { st.frame.links = (st.frame.links ?? 0) + 1; st.links.push({ t: performance.now(), k: light ? '' : key() }); } return o.apply(this, a); });
  // Slow callbacks outside the frame.
  const cb = (fn, kind) => (typeof fn !== 'function' ? fn : function (...a) {
    if (!st.on) return fn.apply(this, a);
    const t = performance.now();
    try { return fn.apply(this, a); } finally { const d = performance.now() - t; if (d > 12 && !st.inFrame) st.slow.push({ t, d, kind, src: String(fn).slice(0, 160) }); }
  });
  if (!light) {
    const sT = window.setTimeout, rI = window.requestIdleCallback;
    window.setTimeout = (f, ...a) => sT(cb(f, 'timeout'), ...a);
    if (rI) window.requestIdleCallback = (f, ...a) => rI(cb(f, 'idle'), ...a);
    const d = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
    Object.defineProperty(MessagePort.prototype, 'onmessage', { ...d, set(f) { d.set.call(this, cb(f, 'port')); } });
    const w = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage');
    Object.defineProperty(Worker.prototype, 'onmessage', { ...w, set(f) { w.set.call(this, cb(f, 'worker')); } });
  }
  try { new PerformanceObserver((l) => { if (st.on) for (const e of l.getEntries()) st.loaf.push({ t: e.startTime, d: e.duration, render: e.renderStart ? e.startTime + e.duration - e.renderStart : 0, style: e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0, scripts: e.scripts.map((s) => ({ d: Math.round(s.duration), inv: s.invoker, fn: s.sourceFunctionName, url: s.sourceURL, pos: s.sourceCharPosition })) }); }).observe({ type: 'long-animation-frame' }); } catch {}
  st.mb = (b) => +(b / MB).toFixed(1);
}

function setup({ path, light }) {
  const g = window.__game, app = g.app, st = window.__prof, r = g.ctx.renderer;
  st.cityRoot = g.ctx.cityRoot; st.streamRoot = app.streamer.root;
  const seg = path.slice(1).map((b, i) => Math.hypot(b[0] - path[i][0], b[1] - path[i][1])), total = seg.reduce((a, b) => a + b, 0);
  const at = (s) => { s = ((s % total) + total) % total; let i = 0; while (s > seg[i]) s -= seg[i++]; const a = path[i], b = path[i + 1], t = s / seg[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  const pose = { pos: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } };
  st.place = (s) => {
    const [x, z] = at(s), [tx, tz] = at(s + 250), gy = Math.max(4, g.ctx.world.groundHeight(x, z) || 4);
    pose.pos.x = x; pose.pos.z = z; pose.pos.y = gy + 50; pose.target.x = tx; pose.target.z = tz; pose.target.y = gy + 10;
    app.camOverride = pose;
  };
  st.tot = {};
  const time = (o, k, name) => {
    const f = o[k]; if (typeof f !== 'function') return;
    const t = (st.tot[name] ??= { ms: 0, max: 0, over10: 0, over25: 0 });
    o[k] = function (...a) {
      const prev = st.who, t0 = performance.now(); st.who = name;
      try { return f.apply(this, a); } finally {
        st.who = prev; const d = performance.now() - t0;
        if (st.on) { t.ms += d; if (d > t.max) t.max = d; if (d > 10) t.over10++; if (d > 25) t.over25++; if (d > 4) (st.frame.sys ??= {})[name] = +d.toFixed(1); }
      }
    };
  };
  for (const s of app.systems) { time(s, 'update', s.id); time(s, 'lateUpdate', s.id); }
  time(app.streamer, 'update', 'engine:streamer'); time(app.landmarks, 'update', 'engine:landmarks');
  const pipe = g.ctx.services.get('pipeline');
  const pr = pipe.render.bind(pipe);
  pipe.render = (...a) => { const t0 = performance.now(); try { return pr(...a); } finally { st.frame.render = performance.now() - t0; } };
  if (!light) {
    const rb = r.renderBufferDirect;
    r.renderBufferDirect = function (c, s, geo, m, o, gr) {
      st.cur = o; const t0 = performance.now();
      try { return rb.call(this, c, s, geo, m, o, gr); } finally {
        const d = performance.now() - t0;
        if (st.on && d > 8) { let p = o; while (p.parent && p.parent !== st.cityRoot && !p.parent.isScene && p.parent !== st.streamRoot && p.parent.name !== 'landmarks') p = p.parent; (st.frame.draw ??= []).push(`${d.toFixed(0)}ms ${p.name || p.type}/${o.name || o.type} [${m.name || m.type}]`); }
        st.cur = null;
      }
    };
  }
  st.frames = []; st.hitches = [];
  const step = app.stepFrame.bind(app);
  let last = 0, prev = null;
  app.stepFrame = (...a) => {
    if (!st.on) return step(...a);
    const t0 = performance.now();
    if (last) {
      const gap = t0 - last; st.frames.push(gap);
      if (gap > 50 && prev) st.hitches.push({ ...prev, gap: +gap.toFixed(0), outside: +(gap - prev.cpu).toFixed(0) });
    }
    last = t0;
    st.frame = {}; st.inFrame = true;
    const h0 = performance.memory.usedJSHeapSize;
    step(...a);
    st.inFrame = false;
    const cpu = performance.now() - t0;
    prev = { ...st.frame, t: t0, lap: st.lap, at: [Math.round(pose.pos.x), Math.round(pose.pos.z)], cpu: +cpu.toFixed(0), render: +(st.frame.render ?? 0).toFixed(0), heapD: st.mb(performance.memory.usedJSHeapSize - h0) };
    st.reset = () => { last = 0; prev = null; };
  };
  st.snap = () => {
    window.gc(); window.gc();
    const m = window.__glmem;
    const groups = {};
    const seen = new Set();
    const walk = (root, name) => {
      const o = (groups[name] ??= { geo: 0, tex: 0, n: 0 });
      const addT = (t) => { if (!t?.isTexture || seen.has(t.source)) return; seen.add(t.source); const i = Array.isArray(t.image) ? t.image[0] : t.image; if (!i) return; o.tex += t.mipmaps?.[0]?.data ? t.mipmaps.reduce((s, x) => s + (x.data?.byteLength ?? 0), 0) : (i.data?.byteLength ?? (i.width ?? 0) * (i.height ?? 0) * 4 * (i.depth ?? 1)) * (t.generateMipmaps ? 1.33 : 1); };
      root.traverse((x) => {
        o.n++;
        if (x.instanceMatrix) o.geo += x.instanceMatrix.array.byteLength;
        const geo = x.geometry;
        if (geo && !seen.has(geo)) { seen.add(geo); for (const k in geo.attributes) { const a = geo.attributes[k], d = a.isInterleavedBufferAttribute ? a.data : a; if (!seen.has(d)) { seen.add(d); o.geo += d.array?.byteLength ?? 0; } } o.geo += geo.index?.array?.byteLength ?? 0; }
        for (const mt of x.material ? [].concat(x.material) : []) { if (seen.has(mt)) continue; seen.add(mt); for (const k in mt) addT(mt[k]); if (mt.uniforms) for (const k in mt.uniforms) addT(mt.uniforms[k]?.value); }
      });
    };
    for (const c of g.ctx.scene.children) {
      if (c === st.cityRoot) for (const d of c.children) walk(d, d === st.streamRoot ? 'tiles' : d.name || d.type);
      else walk(c, c.name || c.type);
    }
    for (const k in groups) groups[k] = { geo: st.mb(groups[k].geo), tex: st.mb(groups[k].tex), n: groups[k].n };
    let assets = null; try { assets = g.ctx.assets.stats?.(); } catch {}
    return { heapMB: st.mb(performance.memory.usedJSHeapSize), gpuMB: st.mb(m.buffer + m.texture + m.renderbuffer), bufMB: st.mb(m.buffer), texMB: st.mb(m.texture), rbMB: st.mb(m.renderbuffer), programs: r.info.programs.length, geometries: r.info.memory.geometries, textures: r.info.memory.textures, assets, acc: { ...st.acc }, groups };
  };
  st.run = (lap, lapS, speed) => new Promise((done) => {
    st.lap = lap; st.frames = []; st.on = true; st.reset?.();
    let first = 0;
    const tick = (now) => {
      if (!first) first = now;
      const t = (now - first) / 1000;
      st.place(Math.min(t, lapS) * speed);
      if (t < lapS) requestAnimationFrame(tick); else { st.on = false; done(st.frames); }
    };
    requestAnimationFrame(tick);
  });
  st.extra = () => { const o = {}; const lm = g.ctx.services.get('landmarks'); if (lm?.instances) { o.landmarks = {}; for (const [id, i] of lm.instances) o.landmarks[id] = i.levels.map((l) => l ? `${l.stats.buildMs}ms/${Math.round(l.stats.tris / 1000)}k` : '-').join(' '); } try { o.prewarm = g.ctx.services.get('perfPrewarm')?.stats(); } catch {} return o; };
  return { systems: app.systems.map((s) => s.id + (s.slot && s.slot !== s.id ? `(${s.slot})` : '')), roots: [...g.ctx.scene.children, ...g.ctx.cityRoot.children].map((c) => c.name || c.type) };
}

const add = (o, k, v) => (o[k] = (o[k] ?? 0) + v);
const top = (o, n = 20, f = 1) => Object.fromEntries(Object.entries(o).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, n).map(([k, v]) => [k, +(v / f).toFixed(1)]));

function cpuSummary(p, hitches) {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  for (const n of p.nodes) for (const c of n.children ?? []) byId.get(c).parent = n;
  const info = new Map();
  const of = (n) => {
    let i = info.get(n.id); if (i) return i;
    const chain = []; for (let x = n; x; x = x.parent) { const c = x.callFrame; chain.push({ fn: c.functionName || '(anon)', s: c.url ? srcOf(c.url, c.lineNumber) : c.functionName }); }
    const own = chain.find((c) => !plumbing(c.s)) ?? chain.find((c) => c.s.startsWith('src/')) ?? chain[0];
    i = { team: own.s.startsWith('(') ? own.s : teamOf(own.s), file: own.s, fn: `${chain[0].fn} < ${own.fn} @ ${own.s}` };
    info.set(n.id, i); return i;
  };
  const team = {}, file = {}, fn = {}, hTeam = {}, hFn = {};
  // Profiler time is monotonic microseconds; align with the page clock through the offset measured at start.
  let t = p.startTime;
  const hs = hitches.map((h) => [h.t, h.t + h.gap]);
  let j = 0;
  p.samples.forEach((id, k) => {
    t += p.timeDeltas[k];
    const d = (p.timeDeltas[k + 1] ?? 0) / 1000, i = of(byId.get(id));
    if (i.team === '(idle)') return;
    add(team, i.team, d); add(file, i.file, d); add(fn, i.fn, d);
    const ms = t / 1000 - p.offset;
    while (j < hs.length && hs[j][1] < ms) j++;
    if (j < hs.length && ms >= hs[j][0]) { add(hTeam, i.team, d); add(hFn, i.fn, d); }
  });
  return { team: top(team), file: top(file, 25), fn: top(fn, 30), hitchTeam: top(hTeam), hitchFn: top(hFn, 30) };
}
function heapSummary(p) {
  const team = {}, file = {}, fn = {};
  const walk = (n, own) => {
    const c = n.callFrame, s = c.url ? srcOf(c.url, c.lineNumber) : null;
    let o = own;
    if (s && s.startsWith('src/') && (!plumbing(s) || !own || plumbing(own.s))) o = { s, fn: c.functionName };
    if (n.selfSize) { const src = o?.s ?? s ?? '(native)'; add(team, teamOf(src), n.selfSize); add(file, src, n.selfSize); add(fn, `${o?.fn ?? c.functionName} @ ${src}`, n.selfSize); }
    for (const k of n.children) walk(k, o);
  };
  walk(p.head, null);
  return { team: top(team, 20, 1048576), file: top(file, 25, 1048576), fn: top(fn, 30, 1048576) };
}

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.addInitScript({ path: resolve('tools/perf/bench/glmem.js') });
  await page.addInitScript(install, { light });
  await page.goto(`${url}/?mode=spectate&quality=medium&time=15&hud=0&cam=${path[0][0]},60,${path[0][1]},${path[1][0]},20,${path[1][1]}${query ? '&' + query : ''}`);
  await page.waitForFunction(() => window.__game, null, { timeout: 90000 });
  await page.evaluate(() => window.__game.ready);
  const res = { query, ...(await page.evaluate(setup, { path, light })), laps: [] };
  await page.evaluate(async () => { window.__prof.place(0); await window.__game.app.settle(30000); await new Promise((r) => setTimeout(r, 1000)); });
  const cdp = await page.context().newCDPSession(page);
  const norm = (k) => (k.startsWith('stack:') ? 'src:' + ownerOfStack(k) : k);
  const fold = (acc) => { const o = {}; for (const k in acc) add(o, norm(k), acc[k]); return o; };
  let base = await page.evaluate(() => { window.__prof.armed = true; return window.__prof.snap(); });
  const baseAcc = fold(base.acc);
  delete base.acc; res.start = base;
  if (flag('heap')) { await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.startSampling', { samplingInterval: 65536 }); }
  for (let l = 0; l < laps; l++) {
    let offset = 0;
    const prof = flag('cpu') && l === 0;
    if (prof) {
      await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start');
      // Align clocks: busy-wait in a named function at a known page time.
      offset = await page.evaluate(() => { const t = performance.now(); (function __align() { while (performance.now() - t < 60); })(); return t; });
    }
    const n0 = await page.evaluate(() => window.__prof.hitches.length);
    const hops = +arg('hops', 0);
    const frames = hops ? await page.evaluate(async ([n, total]) => {
      const app = window.__game.app;
      for (let i = 1; i <= n; i++) { window.__prof.place((i / n) * total); await app.settle(8000); await new Promise((r) => setTimeout(r, 300)); }
      return [0];
    }, [hops, total]) : await page.evaluate(([l, s, v]) => window.__prof.run(l, s, v), [l, lapS, speed]);
    const lap = {};
    if (prof) {
      const { profile } = await cdp.send('Profiler.stop');
      const ids = new Set(profile.nodes.filter((n) => n.callFrame.functionName === '__align').map((n) => n.id));
      let t = profile.startTime, at = profile.startTime;
      for (let i = 0; i < profile.samples.length; i++) { t += profile.timeDeltas[i]; if (ids.has(profile.samples[i])) { at = t; break; } }
      profile.offset = at / 1000 - offset;
      lap.cpu = cpuSummary(profile, await page.evaluate((n) => window.__prof.hitches.slice(n), n0));
    }
    await page.evaluate(() => window.__game.app.settle(15000));
    const s = await page.evaluate(() => window.__prof.snap());
    const acc = fold(s.acc); delete s.acc;
    const d = {}; for (const k of new Set([...Object.keys(acc), ...Object.keys(baseAcc)])) d[k] = (acc[k] ?? 0) - (baseAcc[k] ?? 0);
    if (!light) lap.gpuGrowth = top(d, 25, 1048576);
    if (flag('heap')) lap.heapGrowth = heapSummary((await cdp.send('HeapProfiler.getSamplingProfile')).profile);
    const q = [...frames].sort((a, b) => a - b), pc = (p) => +q[Math.min(q.length - 1, Math.floor(q.length * p))].toFixed(1);
    res.laps.push({ frames: q.length, p95: pc(0.95), p99: pc(0.99), max: pc(1), hitches: q.filter((x) => x > 50).length, over100: q.filter((x) => x > 100).length, ...s, ...lap });
    console.log(JSON.stringify({ query, lap: l, hitches: q.filter((x) => x > 50).length, over100: q.filter((x) => x > 100).length, p99: pc(0.99), heap: [base.heapMB, s.heapMB], gpu: [base.gpuMB, s.gpuMB], programs: [base.programs, s.programs] }));
  }
  const raw = await page.evaluate(() => { const s = window.__prof; return { tot: s.tot, hitches: s.hitches, slow: s.slow, loaf: s.loaf, links: s.links, extra: s.extra(), live: [...s.live.values()].filter((h) => h.late && h.b > 1e6).sort((a, b) => b.b - a.b).slice(0, 25), errors: window.__game.getState().errors.slice(0, 5) }; });
  const fix = (o, pre) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => { if (pre) { const i = k.indexOf(' '); return [k.slice(0, i + 1) + norm(k.slice(i + 1)), Math.round(v)]; } return [norm(k), +(v / 1048576).toFixed(1)]; }));
  res.systemsMs = Object.fromEntries(Object.entries(raw.tot).filter(([, v]) => v.ms > 20).sort((a, b) => b[1].ms - a[1].ms).map(([k, v]) => [k, { ...v, ms: Math.round(v.ms), max: +v.max.toFixed(1) }]));
  res.hitches = raw.hitches.map((h) => ({ ...h, t: Math.round(h.t), gl: h.gl && Math.round(h.gl), alloc: h.alloc && +(h.alloc / 1048576).toFixed(1), up: fix(h.up), stall: fix(h.stall, true) }));
  res.slow = raw.slow.map((s) => ({ ...s, t: Math.round(s.t), d: Math.round(s.d) }));
  const texts = new Map();
  const at = (u, pos) => { const f = u?.split('/').pop(); if (!f || pos < 0) return u; if (!texts.has(f)) texts.set(f, existsSync(join(dist, 'assets', f)) ? readFileSync(join(dist, 'assets', f), 'utf8') : ''); return srcOf(u, texts.get(f).slice(0, pos).split('\n').length - 1); };
  res.loaf = raw.loaf.map((e) => ({ ...e, t: Math.round(e.t), d: Math.round(e.d), render: Math.round(e.render), style: Math.round(e.style), scripts: e.scripts.map((s) => `${s.d}ms ${s.inv} ${s.fn} @ ${at(s.url, s.pos)}`) }));
  const links = {}; for (const l of raw.links) add(links, norm(l.k), 1);
  res.links = top(links, 30);
  res.bigLate = raw.live.map((h) => `${(h.b / 1048576).toFixed(1)}MB ${h.desc} ${norm(h.k)}`);
  res.errors = raw.errors; res.extra = raw.extra;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(res, null, 1));
} finally { await browser.close(); server.kill(); }
