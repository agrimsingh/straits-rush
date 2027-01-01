// GPU browser matrix.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { finding, ownerOf, round, withTimeout } from './common.mjs';
import { findChrome, isMac, isSoftware, launchBrowser, serveDev, serveStatic } from './browser.mjs';
import { FRAME_CAP_MS, sampleFrames } from './frames.mjs';
import { frameStats, frameVerdict, leakVerdict, menuSystem, timingStats, timingVerdict } from './rules.mjs';

const TIERS = ['low', 'medium', 'high', 'ultra'];
const W = 192, H = 108;
const IGNORE = [/Download the React DevTools/, /favicon\.ico/, /GPU stall due to ReadPixels/, /AudioContext was not allowed to start/];

/** Runs in the page before any game code. */
function instrument() {
  const qa = (window.__qa = { listeners: 0, longTasks: [] });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) qa.longTasks.push(e.duration); }).observe({ type: 'longtask', buffered: true }); } catch {}
  // Count live listeners on long-lived targets.
  const live = new Map();
  const global = (t) => t === window || t === document || t === document.body || (t instanceof HTMLElement && t.id === 'app');
  const cap = (o) => (typeof o === 'boolean' ? o : !!o?.capture);
  const key = (t, type, o) => `${t === window ? 'w' : t === document ? 'd' : 'e'}:${type}:${cap(o)}`;
  const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    if (fn && global(this) && !o?.once) {
      const k = key(this, type, o); let s = live.get(k); if (!s) live.set(k, (s = new Set()));
      if (!s.has(fn)) { s.add(fn); qa.listeners++; if (o?.signal) add.call(o.signal, 'abort', () => { if (s.delete(fn)) qa.listeners--; }); }
    }
    return add.call(this, type, fn, o);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, o) {
    if (fn && global(this) && live.get(key(this, type, o))?.delete(fn)) qa.listeners--;
    return rem.call(this, type, fn, o);
  };
  qa.pixels = (src) => {
    const c = (qa.c ??= Object.assign(document.createElement('canvas'), { width: 192, height: 108 }));
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#000'; x.fillRect(0, 0, 192, 108); x.drawImage(src, 0, 0, 192, 108);
    const d = x.getImageData(0, 0, 192, 108).data;
    let s = ''; for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode.apply(null, d.subarray(i, i + 8192));
    return btoa(s);
  };
  qa.frames = (o) => window.__qaSample(o, () => { qa.longTasks.length = 0; });
}

export async function runMatrix({ root, out, quick, inventory = {}, modules = [], budgetMs, only, hasAssets }) {
  const cfg = quick
    ? { size: [960, 540], boot: 180000, step: 20000, sample: 800, races: 4, views: 6, boxes: 2, restarts: 3, drive: 4, freshTiers: ['low'] }
    : { size: [1280, 720], boot: 90000, step: 45000, sample: 2000, races: 99, views: 999, boxes: 6, restarts: 6, drive: 10, freshTiers: TIERS };
  const findings = [], cases = [], info = {};
  const deadline = Date.now() + budgetMs;
  const add = (sev, rule, msg, extra = {}) => findings.push(finding('browser', sev, rule, msg, extra));
  if (!findChrome()) { add('warn', 'no-browser', 'no Chrome found; browser matrix skipped (set CHROME_PATH)'); return { skipped: true, findings, cases }; }
  mkdirSync(join(out, 'shots'), { recursive: true });

  const modFile = (kind, id) => modules.find((m) => (kind ? m.kind === kind : true) && (m.id === id || m.slot === id) && !m.stub)?.file;
  const where = (src) => {
    const s = String(src ?? '');
    if (/^\.\.\/|^\/?src\//.test(s)) return { file: s.replace(/^\.\.\//, 'src/').replace(/^\//, '') };
    const f = modFile(null, s);
    if (f) return { file: f };
    return { owner: ownerOf(s) };
  };
  const errorsSeen = new Set();
  const report = (sev, rule, msg, extra) => {
    const k = rule + msg.replace(/[\d.]+/g, '#').slice(0, 160);
    if (errorsSeen.has(k)) return;
    errorsSeen.add(k); add(sev, rule, msg, extra);
  };

  const prod = existsSync(join(root, 'dist', 'index.html')) && inventory.prod !== false;
  const server = prod ? await serveStatic(join(root, 'dist')) : await serveDev(root);
  info.server = prod ? 'production build' : 'vite dev';
  let browser;
  try {
    browser = await launchBrowser(root, { args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] });
    const context = await browser.newContext({ viewport: { width: cfg.size[0], height: cfg.size[1] }, deviceScaleFactor: 1 });
    await context.addInitScript(instrument);
    await context.addInitScript(`window.__qaSample = ${sampleFrames};`);

    let page, log;
    const close = async () => { if (page) await withTimeout(page.close(), 5000, 'close').catch(() => {}); page = null; };
    const ev = (fn, arg, ms = cfg.step, what = 'page call') => withTimeout(page.evaluate(fn, arg), ms, what);

    async function open(query, { standalone = false } = {}) {
      await close();
      page = await context.newPage();
      log = { errors: [], appErrors: 0, streamErrors: 0 };
      const L = log;
      page.on('pageerror', (e) => L.errors.push(['fail', 'page-error', String(e.message ?? e)]));
      page.on('crash', () => L.errors.push(['fail', 'crash', 'browser tab crashed']));
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const t = m.text(), u = m.location()?.url ?? '';
        if (IGNORE.some((r) => r.test(t) || r.test(u))) return;
        if (/^Failed to load resource/.test(t)) {
          const p = u.replace(server.url, '');
          L.errors.push(p.startsWith('/__cursor/assets/') ? [hasAssets ? 'warn' : 'info', 'asset-404', `asset missing: ${p}`] : ['fail', 'http-error', `${t}: ${p}`]);
          return;
        }
        L.errors.push(['fail', 'console-error', t, t.match(/^\[([^\]]+)\]/)?.[1]]);
      });
      page.on('response', (r) => { if (r.status() >= 400 && !(r.request().resourceType() === 'fetch' || r.request().resourceType() === 'xhr')) { const p = r.url().replace(server.url, ''); if (!p.startsWith('/__cursor/assets/') && !/favicon/.test(p)) L.errors.push(['fail', 'http-error', `${r.status()} ${p}`]); } });
      const t0 = Date.now();
      await page.goto(`${server.url}/?${query}`, { timeout: cfg.boot, waitUntil: 'load' });
      if (standalone) { await page.waitForTimeout(2000); return Date.now() - t0; }
      await page.waitForFunction(() => window.__game || /could not start/.test(document.getElementById('ui')?.textContent ?? ''), null, { timeout: cfg.boot });
      const r = await ev(async () => {
        const g = window.__game;
        if (!g) return { fatal: document.getElementById('ui').textContent };
        await g.ready;
        const gl = g.renderer?.getContext?.() ?? document.createElement('canvas').getContext('webgl2');
        const x = gl?.getExtension('WEBGL_debug_renderer_info');
        return { renderer: gl ? String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'unknown' };
      }, null, cfg.boot, 'game boot');
      if (r.fatal) throw new Error(r.fatal);
      if (!info.renderer) {
        info.renderer = r.renderer;
        if (isSoftware(r.renderer)) add(isMac ? 'fail' : 'info', 'software-gpu', `software renderer in use: ${r.renderer}`);
      }
      return Date.now() - t0;
    }

    async function drain(c) {
      const L = log;
      let st = { errors: [], stream: 0 };
      if (!c.standalone && page && !page.isClosed()) st = await ev(() => ({ errors: window.__game?.app?.errors ?? [], stream: window.__game?.perf?.().stream?.errors ?? 0 }), null, 5000).catch(() => st);
      const fresh = st.errors.slice(L.appErrors); L.appErrors = st.errors.length;
      const consoleErrs = L.errors.splice(0);
      for (const e of fresh) {
        if (e.source === 'shader' && consoleErrs.some((x) => /Shader Error/.test(x[2]))) continue;
        const detail = consoleErrs.find((x) => x[3] === e.source)?.[2] ?? `[${e.source}] ${e.message}`;
        report('fail', 'app-error', detail.slice(0, 600), { case: c.name, ...where(e.source) });
      }
      const covered = new Set(fresh.map((e) => e.source));
      for (const [sev, rule, msg, src] of consoleErrs) if (!(src && covered.has(src))) report(sev, rule, msg.slice(0, 600), { case: c.name, ...(src ? where(src) : attr(msg, c)) });
      if (st.stream > L.streamErrors) { add('fail', 'stream-error', `${st.stream - L.streamErrors} tile streaming errors`, { case: c.name, owner: c.owner ?? 'engine', file: c.file }); L.streamErrors = st.stream; }
      c.errors = fresh.length + consoleErrs.filter((x) => x[0] === 'fail' && !(x[3] && covered.has(x[3]))).length;
    }
    const attr = (msg, c) => { const a = msg.match(/__cursor\/assets\/[^ ]+/); return a ? { file: 'public/' + a[0] } : { file: c.file, owner: c.owner }; };

    async function capture(c, { live = true } = {}) {
      const L = (v, extra = {}) => v.forEach(([sev, rule, msg]) => add(sev, rule, `${c.name}: ${msg}`, { case: c.name, file: c.file, owner: c.owner, ...extra }));
      if (!c.standalone) {
        if (live && !c.quickShot) {
          // The slack covers a main thread still blocked when the cap runs out.
          const ms = await ev(async (o) => { const g = window.__game; const m = g.app?.manual; g.setManual(false); const { frames, waitMs } = await window.__qa.frames(o); const lt = window.__qa.longTasks.length; if (m) g.setManual(true); return { f: frames, lt, waitMs }; }, { ms: cfg.sample, cap: FRAME_CAP_MS }, FRAME_CAP_MS + cfg.step, 'frame sampling');
          c.timing = { ...timingStats(ms.f), longTasks: ms.lt, waitMs: ms.waitMs };
          L(timingVerdict(c.timing, { software: isSoftware(info.renderer), tier: c.tier }), { owner: c.owner ?? 'perf' });
        }
        const r = await ev(() => {
          const g = window.__game, a = g.app, cv = a ? document.querySelector('#app canvas') : null;
          g.render(2);
          const p = g.perf(), env = g.ctx?.env ?? {};
          const k = g.sim?.karts?.[a?.session?.focus ?? 0];
          const cam = g.camera?.position;
          return { px: cv ? window.__qa.pixels(cv) : null, perf: { drawCalls: p.drawCalls, triangles: p.triangles, geometries: p.geometries, textures: p.textures, heapMB: Math.round(p.heapMB), tiles: p.stream?.loaded }, night: (env.night ?? 0) > 0.5, rain: env.rain, tier: g.ctx?.quality?.tier, track: g.sim?.track?.def?.id,
            camDist: k && cam && !a?.camOverride && !a?.traversal ? Math.hypot(cam.x - k.pos.x, cam.y - k.pos.y, cam.z - k.pos.z) : null,
            bad: (k && !Number.isFinite(k.pos.x + k.pos.y + k.pos.z)) || (cam && !Number.isFinite(cam.x + cam.y + cam.z)) };
        });
        if (r.px) c.frame = frameStats(Buffer.from(r.px, 'base64'), W, H);
        Object.assign(c, { perf: r.perf, track: r.track, quality: r.tier });
        if (r.camDist !== null && (c.name.startsWith('race:') || c.name === 'freeroam') && r.camDist < 1.5) L([['warn', 'camera-clipped', `chase camera ${r.camDist.toFixed(1)} m from the kart`]]);
        if (r.bad) L([['fail', 'nan', 'non-finite kart or camera position']]);
        c._night = r.night; c._rain = r.rain;
      }
      c.shot = `shots/${String(cases.length - 1).padStart(3, '0')}-${c.name.replace(/[^\w.-]+/g, '_')}.jpg`;
      const buf = await page.screenshot({ type: 'jpeg', quality: 80, timeout: cfg.step });
      writeFileSync(join(out, c.shot), buf);
      const opts = { night: c._night || c.night, drawCalls: c.perf?.drawCalls || undefined };
      let v = c.frame && c.name !== 'menu' ? frameVerdict(c.frame, opts) : null;
      if (!v || v.some((x) => x[0] === 'fail')) {
        // Something other than the main canvas may be drawing; confirm against the composited page.
        const px = await ev(async (b64) => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + b64; await i.decode(); return window.__qa.pixels(i); }, buf.toString('base64'));
        c.frame = frameStats(Buffer.from(px, 'base64'), W, H);
        v = frameVerdict(c.frame, opts);
      }
      L(v);
    }

    async function runCase(name, meta, fn) {
      if (only && !name.includes(only) && !meta.required) return null;
      const c = { name, ...meta, status: 'pass' };
      delete c.required;
      cases.push(c);
      if (Date.now() > deadline && !meta.required) { c.status = 'skipped'; return c; }
      const t0 = Date.now(), before = findings.length;
      try { await fn(c); } catch (e) {
        c.status = 'fail'; c.error = String(e.message ?? e).split('\n')[0].slice(0, 400);
        add('fail', 'case-failed', `${name}: ${c.error}`, { case: name, file: c.file, owner: c.owner });
        if (page) { try { await withTimeout(page.screenshot({ path: join(out, (c.shot = `shots/${String(cases.length - 1).padStart(3, '0')}-${name.replace(/[^\w.-]+/g, '_')}-err.jpg`)), type: 'jpeg', quality: 70 }), 5000, 'shot'); } catch { delete c.shot; } }
      }
      if (log) await drain(c);
      if (c.error) await close();
      const mine = findings.slice(before);
      if (mine.some((f) => f.severity === 'fail')) c.status = 'fail';
      else if (c.status === 'pass' && mine.some((f) => f.severity === 'warn')) c.status = 'warn';
      c.ms = Date.now() - t0;
      c.night ??= c._night;
      console.log(`  ${c.status.padEnd(7)} ${name} (${round(c.ms / 1000)}s${c.timing ? `, ${c.timing.fps} fps` : ''}${c.error ? `: ${c.error}` : ''})`);
      return c;
    }
    const own = (file, owner) => ({ file, owner: owner ?? (file ? ownerOf(file) : undefined) });

    // ---- Boot and inventory ----
    const BASE = 'autoplay=1&countdown=0&seed=1&menu=0';
    const ensure = async () => { if (!page || !mainLive) { await open(`${BASE}&manual=1`); mainLive = true; } };
    let mainLive = false;
    let listing = { tracks: [], landmarks: [], sandboxes: [] }, liveSystems = [];
    const boot = await runCase('boot', { required: true, ...own('src/app/app.ts') }, async (c) => {
      c.bootMs = await open(`${BASE}&manual=1`);
      mainLive = true;
      listing = await ev(() => window.__game.list());
      liveSystems = await ev(() => window.__game.getState().systems);
      info.systems = liveSystems.map((s) => (s.stub ? `${s.id} (stub)` : s.id));
      if (c.bootMs > 20000) add('warn', 'slow-boot', `boot took ${round(c.bootMs / 1000)}s`, { case: c.name, owner: 'perf' });
      await capture(c, { live: false });
    });
    // The boot frame duplicates the first race, so keep it only when something went wrong.
    if (boot.status === 'pass') cases.pop();
    info.bootMs = boot.bootMs;

    if (!boot.error) {
      const inv = inventory.tracks?.length ? inventory.tracks : await ev(() => (window.__game.ctx?.game?.tracks ?? []).map((t) => ({ id: t.id, layout: t.layout, stub: !!t.stub }))).catch(() => []);
      const known = new Map(inv.map((t) => [t.id, t]));
      let tracks = listing.tracks.filter((t) => known.get(t)?.layout !== 'open');
      const realTracks = tracks.filter((t) => !known.get(t)?.stub);
      if (realTracks.length) tracks = realTracks;
      const first = inventory.defaultTrack && tracks.includes(inventory.defaultTrack) ? inventory.defaultTrack : tracks[0];
      const trackMeta = (t) => own(modFile('track', t) ?? (known.get(t)?.stub ? 'src/sim/fallback/greybox.ts' : `src/tracks/${t}/track.ts`));
      const start = (o, sec = cfg.drive) => ev(async ([o, sec]) => {
        const g = window.__game;
        g.clearCamera(); g.setManual(true);
        await g.start({ skipCountdown: true, seed: 1, ...o, options: { autoplay: true, ...o.options } });
        const k = g.sim?.karts[0], d0 = k?.progress?.distance ?? 0;
        for (let t = 0; t < sec; t += 0.5) g.step(0.5, o.drive);
        g.setInput(null);
        return { moved: (g.sim?.karts[0]?.progress?.distance ?? 0) - d0, phase: g.sim?.status?.phase };
      }, [o, sec], cfg.boot, 'start race');

      for (const t of [first, ...tracks.filter((x) => x !== first)].filter(Boolean).slice(0, cfg.races)) {
        await runCase(`race:${t}`, trackMeta(t), async (c) => {
          await ensure();
          const r = await start({ track: t });
          c.movedM = round(r.moved, 0);
          if (c.movedM < cfg.drive * 2) add('fail', 'no-progress', `${c.name}: lead kart moved ${c.movedM} m in ${cfg.drive}s (phase ${r.phase})`, { case: c.name, ...trackMeta(t) });
          await capture(c);
        });
      }
      const openTrack = (inventory.tracks ?? []).find((t) => t.layout === 'open')?.id;
      const roamMeta = openTrack ? trackMeta(openTrack) : own('src/app/app.ts');
      await runCase('freeroam', roamMeta, async (c) => {
        await ensure();
        await start({ mode: 'freeroam', timeOfDay: 15, weather: 'clear', options: { autoplay: false }, drive: { throttle: 0.7 } }, 1.5);
        await ev(() => { for (let i = 0; i < 15; i++) window.__game.step(1 / 30); });
        const moved = await ev(() => Math.abs(window.__game.sim?.karts[0]?.speed ?? 0));
        if (moved < 2) add('warn', 'no-progress', `freeroam: kart speed ${moved.toFixed(1)} m/s after driving from spawn`, { case: c.name, ...roamMeta });
        await capture(c);
      });

      // Environment: same chase view in each condition.
      const means = {};
      for (const [name, timeOfDay, weather] of [['env:day', 12.5, 'clear'], ['env:night', 22, 'clear'], ['env:rain', 15, 'rain'], ...(quick ? [] : [['env:golden', 18.3, 'clear'], ['env:storm-night', 22, 'storm']])]) {
        await runCase(name, { ...own(modFile('system', weather === 'clear' ? 'lighting' : 'weather'), 'render'), night: timeOfDay > 20 }, async (c) => {
          await ensure();
          await start({ track: first, timeOfDay, weather }, 3);
          await ev(async () => { const g = window.__game; for (let i = 0; i < 20; i++) g.step(1 / 30); });
          await capture(c);
          means[name] = c.frame?.mean;
          if (weather === 'rain' && !(c._rain > 0)) add('warn', 'env-ignored', `weather=rain left env.rain at ${c._rain}`, { case: c.name, owner: 'render' });
        });
      }
      if (means['env:day'] !== undefined && means['env:night'] !== undefined && Math.abs(means['env:day'] - means['env:night']) < 1) add('warn', 'env-ignored', 'day and night frames have the same brightness', { case: 'env:night', owner: 'render' });

      // Restart leaks.
      if (first) await runCase('restart-leaks', { ...trackMeta(first), owner: 'engine' }, async (c) => {
        await ensure();
        const once = () => ev(async (track) => {
          const g = window.__game; g.setManual(true);
          await g.start({ track, skipCountdown: true, seed: 1, timeOfDay: 15, weather: 'clear', options: { autoplay: true } });
          for (let i = 0; i < 8; i++) g.step(0.4);
          await g.settle(10000);
          window.gc?.();
          const p = g.perf();
          let objects = 0; const city = g.ctx.cityRoot;
          const count = (o) => { if (o === city) return; objects++; for (const ch of o.children) count(ch); };
          count(g.scene);
          let busListeners = 0; const m = g.ctx.events?.map; if (m instanceof Map) for (const s of m.values()) busListeners += s.size ?? 0;
          return { geometries: p.geometries, textures: p.textures, programs: p.programs, objects, listeners: window.__qa.listeners, busListeners, domNodes: document.getElementsByTagName('*').length, heapMB: Math.round(p.heapMB * 10) / 10 };
        }, first, cfg.boot, 'restart');
        await once();
        const samples = [];
        for (let i = 0; i < cfg.restarts; i++) samples.push(await once());
        c.leak = samples;
        for (const [sev, rule, msg] of leakVerdict(samples)) add(sev, rule, msg, { case: c.name, owner: 'engine' });
        await capture(c, { live: false });
      });

      // Tiers switched live from one fixed viewpoint so counts are comparable.
      const tierDraws = {};
      if (first) for (const tier of TIERS.filter((t) => !cfg.freshTiers.includes(t))) {
        await runCase(`quality:${tier}`, { tier, owner: 'render' }, async (c) => {
          await ensure();
          await ev(async ([track, tier]) => { const g = window.__game; if (g.sim?.track?.def?.id !== track) await g.start({ track, skipCountdown: true, options: { autoplay: true } }); await g.setQuality(tier);
            const t = g.sim.track, p = t.pointAt(40), q = t.pointAt(120);
            await g.setCamera([p.x, p.y + 3, p.z, q.x, q.y + 2, q.z], true, 60); }, [first, tier], cfg.boot);
          await capture(c);
          tierDraws[tier] = c.perf?.drawCalls;
        });
      }
      if (first) {
        const ts = TIERS.filter((t) => tierDraws[t]);
        for (let i = 1; i < ts.length; i++) if (tierDraws[ts[i]] < tierDraws[ts[i - 1]] * 0.85) add('warn', 'tier-inverted', `${ts[i]} uses ${tierDraws[ts[i]]} draws, fewer than ${ts[i - 1]} (${tierDraws[ts[i - 1]]})`, { owner: 'render' });
        if (page) await ev(() => window.__game.clearCamera()).catch(() => {});
      }

      // Keyboard driving in real time.
      await runCase('keyboard', own('src/app/input.ts', 'handling'), async (c) => {
        await ensure();
        const read = () => ev(() => { const g = window.__game, a = g.app, i = a.session.focus, k = g.sim.karts[i]; return { kind: k.kind, x: k.pos.x, z: k.pos.z, h: k.heading, speed: k.speed, t: g.sim.time, throttle: g.sim.inputs[i].throttle, steer: g.sim.inputs[i].steer, phase: g.sim.status.phase }; });
        const hold = async (sec) => { const t = (await read()).t; await page.waitForFunction((end) => window.__game.sim.time >= end, t + sec, { timeout: cfg.step, polling: 50 }); return read(); };
        await ev(async (track) => { const g = window.__game; g.clearCamera(); if (g.ctx.quality.tier !== 'medium') await g.setQuality('low'); await g.start({ track, skipCountdown: true, seed: 1, kartCount: 1, items: false, timeOfDay: 15, weather: 'clear', options: { autoplay: false } }); g.setInput(null); g.setManual(false); }, first, cfg.boot);
        const fail = (sev, rule, msg) => add(sev, rule, `${c.name}: ${msg}`, { case: c.name, owner: 'handling' });
        await page.waitForFunction(() => window.__game.sim.status.phase === 'racing', null, { timeout: 15000, polling: 100 });
        const a = await read();
        if (a.kind !== 'player') fail('fail', 'no-player', `focused kart is '${a.kind}'`);
        const b = await hold(0.4);
        await page.keyboard.down('KeyW');
        const d = await hold(1.5);
        c.movedM = round(Math.hypot(d.x - b.x, d.z - b.z));
        if (!(d.throttle > 0)) fail('fail', 'input-dead', 'holding W gave no throttle');
        else if (c.movedM < 3) fail('fail', 'drive-stuck', `holding W for 1.5s moved ${c.movedM} m`);
        await page.keyboard.down('KeyA');
        const e = await hold(0.5);
        await page.keyboard.up('KeyA');
        await page.keyboard.up('KeyW');
        c.turn = round(Math.atan2(Math.sin(e.h - d.h), Math.cos(e.h - d.h)), 3);
        if (!(e.steer > 0)) fail('fail', 'input-dead', `holding A gave steer ${e.steer} (expected > 0)`);
        else if (c.turn <= 0.005) fail('warn', 'steer', `holding A changed heading by ${c.turn} rad`);
        const f = await hold(0.3);
        if (f.throttle > 0) fail('fail', 'input-stuck', 'throttle stayed on after W was released');
        if (!quick) {
          await page.keyboard.down('ArrowUp'); const g2 = await hold(0.3); await page.keyboard.up('ArrowUp');
          if (!(g2.throttle > 0)) fail('warn', 'input-dead', 'ArrowUp gave no throttle');
          const ownsPause = await ev(() => window.__game.app.systems.some((s) => s.slot === 'ui' && s.ownsPause));
          if (!ownsPause) {
            await page.keyboard.down('Escape'); await page.waitForTimeout(200); await page.keyboard.up('Escape');
            if (!(await ev(() => window.__game.app.paused))) fail('warn', 'pause', 'Escape did not pause');
            await ev(() => { window.__game.pause(false); });
          }
        }
        await capture(c, { live: false });
      });

      // Landmarks.
      const stubLm = new Set(modules.filter((m) => m.kind === 'landmark' && m.stub).map((m) => m.id));
      let lms = listing.landmarks.filter((l) => !stubLm.has(l.id));
      if (!lms.length) lms = listing.landmarks;
      const views = lms.flatMap((l) => (l.views.length ? l.views : [null]).map((v) => ({ id: l.id, view: v ? `${l.id}:${v}` : l.id })));
      info.landmarkViews = views.length;
      mainLive = false;
      let cityLive = false;
      for (const { id, view } of views.slice(0, cfg.views)) {
        await runCase(`view:${view}`, own(modFile('landmark', id), 'landmarks'), async (c) => {
          if (!page || !cityLive) { await open(`view=${encodeURIComponent(view).replace(/%3A/g, ':')}&time=15&manual=1&menu=0`); cityLive = true; }
          const ok = await ev(async (v) => { const g = window.__game; const ok = await g.setView(v); for (let i = 0; i < 6; i++) g.step(1 / 30); return ok; }, view, cfg.boot);
          if (!ok) throw new Error(`setView('${view}') failed`);
          c.quickShot = !quick && views.length > 20;
          await capture(c);
        });
      }

      // The front door: what a player sees at the bare URL, menu included.
      const uiSys = menuSystem(modules, liveSystems), uiOwn = uiSys && own(uiSys.file, uiSys.file ? undefined : 'ui');
      if (uiSys) await runCase('menu', uiOwn, async (c) => {
        c.bootMs = await open('menu=1');
        await page.waitForTimeout(800);
        c.dom = await ev(() => document.querySelectorAll('#ui *').length);
        if (!c.dom && !(await ev(() => !!window.__game.sim))) add('warn', 'empty-menu', 'no menu DOM and no race after boot with menu=1', { case: c.name, ...uiOwn });
        await capture(c);
      });

      // Sandboxes, spread across folders.
      const boxes = [...listing.sandboxes].sort((a, b) => (a === 'sample-kart') - (b === 'sample-kart'));
      const seen = new Set(), spread = [], rest = [];
      for (const id of boxes) { const o = ownerOf(modFile('sandbox', id)); (seen.has(o) ? rest : spread).push(id); seen.add(o); }
      const picked = [...spread, ...rest].slice(0, cfg.boxes).map((id) => [id, own(modFile('sandbox', id))]);
      if (!picked.length && lms[0]) picked.push([`landmark:${lms[0].id}`, own(modFile('landmark', lms[0].id), 'landmarks')]);
      for (const [id, meta] of picked) await runCase(`sandbox:${id}`, meta, async (c) => { c.bootMs = await open(`sandbox=${encodeURIComponent(id)}`); await capture(c); });

      for (const tier of cfg.freshTiers) {
        await runCase(`quality:${tier}`, { tier, owner: 'render' }, async (c) => {
          c.bootMs = await open(`${BASE}&quality=${tier}`);
          await ev((s) => window.__game.step(s), 3);
          await capture(c);
          if (c.quality && c.quality !== tier) add('warn', 'quality-ignored', `?quality=${tier} gave '${c.quality}'`, { case: c.name });
        });
      }
    }
    // Standalone shells.
    for (const m of modules.filter((x) => x.kind === 'standalone' && typeof x.id === 'string').slice(0, quick ? 1 : 4)) {
      await runCase(`standalone:${m.id}`, { ...own(m.file), standalone: true }, async (c) => { await open(`standalone=${encodeURIComponent(m.id)}`, { standalone: true }); await capture(c); });
    }
    await close();
    const missing = findings.filter((f) => f.rule === 'asset-404');
    if (!hasAssets && missing.length) add('warn', 'no-assets', `no assets in public/__cursor/assets; ${missing.length} requested asset(s) missing, so asset-backed content is untested (${missing.slice(0, 3).map((f) => f.file.replace('public/__cursor/assets/', '')).join(', ')})`, { file: missing[0].file });
    else if (missing.length > 5) { for (const f of missing.slice(5)) findings.splice(findings.indexOf(f), 1); add('warn', 'asset-404', `${missing.length - 5} more assets missing`, { file: missing[5].file }); }
    const skipped = cases.filter((c) => c.status === 'skipped');
    if (skipped.length) add('warn', 'budget', `${skipped.length} browser cases skipped after the ${round(budgetMs / 1000)}s budget: ${skipped.slice(0, 8).map((c) => c.name).join(', ')}`);
    info.sheet = await contactSheet(context, out, cases, ['QA ' + (quick ? 'quick' : 'full'), inventory.label, info.renderer].filter(Boolean).join(' · ')).catch((e) => { add('warn', 'contact-sheet', String(e.message)); return null; });
  } catch (e) {
    add('fail', 'browser', `browser stage failed: ${String(e.message ?? e).split('\n')[0]}`);
  } finally {
    await withTimeout(browser?.close() ?? Promise.resolve(), 10000, 'close').catch(() => {});
    server.close();
  }
  for (const c of cases) { delete c._night; delete c._rain; delete c.quickShot; }
  return { ...info, findings, cases };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
export async function contactSheet(context, out, cases, title) {
  let shots = cases.filter((c) => c.shot && existsSync(join(out, c.shot)));
  if (!shots.length) return null;
  const MAX = 48;
  if (shots.length > MAX) { const bad = shots.filter((c) => c.status !== 'pass').slice(0, MAX), good = shots.filter((c) => c.status === 'pass'); const room = MAX - bad.length; const keep = new Set([...bad, ...Array.from({ length: Math.max(0, room) }, (_, i) => good[Math.floor((i * good.length) / room)])]); shots = shots.filter((c) => keep.has(c)); }
  const cols = shots.length <= 4 ? 2 : shots.length <= 9 ? 3 : shots.length <= 20 ? 4 : 6;
  const color = { pass: '#3fb950', warn: '#d29922', fail: '#f85149' };
  const cells = shots.map((c) => `<figure style="border-color:${c.status === 'pass' ? '#222' : color[c.status]}"><img src="data:image/jpeg;base64,${readFileSync(join(out, c.shot)).toString('base64')}"><figcaption><b style="color:${color[c.status]}">${c.status.toUpperCase()}</b> ${esc(c.name)}<span>${c.timing ? `${c.timing.fps} fps · ` : ''}${c.perf ? `${c.perf.drawCalls} dc · ${round(c.perf.triangles / 1000, 0)}k tri` : esc(c.error ?? '').slice(0, 50)}</span></figcaption></figure>`).join('');
  const page = await context.newPage();
  await page.setViewportSize({ width: 1600, height: 400 });
  await page.setContent(`<style>body{margin:0;padding:12px;background:#111;color:#ddd;font:13px system-ui,sans-serif}h1{font-size:15px;margin:2px 4px 10px;font-weight:600}main{display:grid;grid-template-columns:repeat(${cols},1fr);gap:8px}figure{margin:0;border:2px solid;background:#1b1b1b;overflow:hidden}img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}figcaption{padding:4px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}span{float:right;color:#999}</style><h1>${esc(title)}</h1><main>${cells}</main>`);
  await page.screenshot({ path: join(out, 'contact-sheet.jpg'), type: 'jpeg', quality: 82, fullPage: true });
  await page.close();
  return 'contact-sheet.jpg';
}
