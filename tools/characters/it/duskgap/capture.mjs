// Captures pedestrians between day and night, with the dusk handover off (main) and on in the same frame.
//   node tools/characters/it/duskgap/capture.mjs --url http://127.0.0.1:5173 --out DIR --pick a@19.2,b [--hours 19,19.3]
//     [--looks 'base={}'] [--attach http://127.0.0.1:9333] [--cost N] [--clip VIEW --secs 6 --sweep 19.1,19.4]
// Each view is reached from night, so main shows what a player starting at that hour sees. `--from 18` reaches it from day.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/duskgap'), attach = arg('attach');
const all = JSON.parse(readFileSync(arg('views', new URL('./views.json', import.meta.url).pathname), 'utf8'));
const hours = arg('hours').split(',').filter(Boolean).map(Number);
let views = arg('pick').split(',').filter(Boolean).map((s) => {
  const [id, t] = s.split('@'), v = all.find((q) => q.id === id);
  if (!v) throw new Error('no view ' + id);
  return { ...v, time: +(t ?? arg('time', '19.2')) };
});
if (hours.length) views = views.flatMap((v) => hours.map((t) => ({ ...v, id: `${v.id}-${t}`, time: t })));
const looks = [...(arg('nomain') ? [] : [['main', null]]), ...arg('looks').split(';').filter(Boolean).map((l) => { const i = l.indexOf('='); return i < 0 ? [l, {}] : [l.slice(0, i), JSON.parse(l.slice(i + 1))]; })];
for (const [l] of looks) mkdirSync(`${out}/${l}`, { recursive: true });
const save = (f, d) => writeFileSync(f, Buffer.from(d, 'base64'));

const browser = attach ? await chromium.connectOverCDP(attach)
  : await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const ctx = attach ? browser.contexts()[0] : await browser.newContext();
let p = ctx.pages()[0] ?? await ctx.newPage();
await p.setViewportSize({ width: 1280, height: 720 });
p.on('pageerror', (e) => console.error('[pageerror]', e.message));
p.on('console', (m) => { if (/\[characters|\[tw\]|Shader Error|VALIDATE_STATUS/.test(m.text())) console.error('[page]', m.text().slice(0, 4000)); });
const key = `${url}|${arg('query')}`;
if (!attach || arg('reload') || await p.evaluate(() => window.__twKey ?? (window.__game ? 'open' : '')).catch(() => '') === '') {
  await p.goto(`${url}/?hud=0&seed=11&manual=1&mode=spectate&crowdAt=promenade&time=18.5&weather=clear&quality=${arg('quality', 'medium')}${arg('query') ? '&' + arg('query') : ''}`);
}
await p.waitForFunction(() => window.__game && window.__crowds?.host?.renderer && window.__crowds.sim.city, null, { timeout: 300000 });

await p.evaluate(async (key) => {
  const w = window, g = w.__game, C = w.__crowds, H = C.host, sv = g.ctx.services;
  await g.ready; g.setHud(false);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const cap = (pr, ms, what) => { let t; return Promise.race([pr, new Promise((r) => { t = setTimeout(() => { console.log('[tw] gave up on ' + what); r(); }, ms); })]).finally(() => clearTimeout(t)); };
  const quiet = (n) => {
    const pipe = sv.get('pipeline');
    if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
    try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
  };
  const redraw = (dt = 0) => H.draw(H.frame.time, dt);
  const hour = async (t) => { await g.setEnv({ timeScale: 0, timeOfDay: t, weather: 'clear' }); quiet(1); };
  const shot = () => { g.render(1); return g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23); };
  const set = (look) => { if (w.__duskgap) w.__duskgap.set(look); };
  const settleLayers = async () => {
    const F = w.__pedfit;
    if (F) {
      await cap(F.fallback(), 15000, 'fallback');
      for (let i = 0; i < 40 && !F.stats().proven && !F.stats().broken; i++) { redraw(); g.render(1); await sleep(100); }
    }
    const K = w.__characters;
    if (K?.idle) {
      await cap(K.ready, 10000, 'stock');
      for (let i = 0; i < 3; i++) { K.snap = true; redraw(); g.render(1); await cap(K.idle(), 8000, 'stock idle'); }
    }
  };
  const stats = () => {
    const r = H.renderer.stats(), F = w.__pedfit, P = w.__promenade?.stats(), N = w.__nightwalk?.stats(), s = F?.active ? F.stats() : null;
    return { night: +g.ctx.env.night.toFixed(3), visible: r.visible, draws: r.draws, tris: r.triangles, pedfit: s ? s.figures : 0, extra: s?.extra ?? 0,
      promenade: P?.visible ?? -1, nightwalk: N?.visible ?? -1, stock: F?.active ? 0 : w.__characters?.stats?.().figures, acts: s?.acts, tw: w.__duskgap?.stats?.() };
  };
  const boxes = [[-470, -680, -200, -290], [-940, -900, -560, -700], [-1160, -230, -800, 230], [1000, -300, 1650, 650], [-400, 170, -170, 370]];
  const arrive = async ({ v, look, from, warm }) => {
    const R = Math.PI / 180, b = v.bearing * R, pi = v.pitch * R;
    const fx = Math.sin(b) * Math.cos(pi), fy = Math.sin(pi), fz = -Math.cos(b) * Math.cos(pi);
    const fov = (2 * Math.atan(Math.tan((v.hfov * R) / 2) / (16 / 9))) / R;
    let y = v.y ?? 6;
    const cam = (back = 0) => g.setCamera([v.x - fx * back, y, v.z - fz * back, v.x + fx * (50 - back), y + fy * 50, v.z + fz * (50 - back)], true, fov);
    set(look);
    await hour(from);
    await cap(H.stream.ensure(v.x, v.z, 170), 4000, 'stream');
    await cam(8); quiet(3); await g.settle(8000);
    await cap(H.warmAt(v.x, v.z), 20000, 'warm'); quiet(3); await g.settle(8000);
    if (v.eye !== undefined) {
      const B = C.sim.buf, ys = [];
      for (let i = 0; i < B.count; i++) if (Math.hypot(B.x[i] - v.x, B.z[i] - v.z) < 12) ys.push(B.y[i]);
      ys.sort((m, n) => m - n);
      y = (ys.length ? ys[ys.length >> 1] : C.sim.city.floor(v.x, v.z)) + v.eye;
    }
    // Layers that load near this place or after dark arrive now.
    if (!w.__nightwalk && boxes.some(([x0, z0, x1, z1]) => v.x > x0 - 100 && v.x < x1 + 100 && v.z > z0 - 100 && v.z < z1 + 100)) {
      await hour(21);
      for (let i = 0; i < 100 && !w.__nightwalk; i++) { quiet(16); await sleep(200); }
      await hour(from);
    }
    await cam(8); quiet(3);
    await hour(v.time);
    C.sim.rng = new C.sim.rng.constructor(11 * 7919); H.syncEye();
    C.rewarm(); quiet(10);
    await cam(); quiet(warm); await g.settle(8000);
    // Night layers lay out their added people around the final eye, as for a player who starts here.
    for (const L of [w.__promenade, w.__nightwalk]) if (L) { L.set({ extra: 0.001 }); L.set({}); }
    w.__pedfit?.reset(); w.__duskgap?.reset?.();
    quiet(6);
    await settleLayers();
  };
  const show = async (look, fresh) => {
    set(look);
    if (fresh) { w.__pedfit?.reset(); w.__duskgap?.reset?.(); }
    redraw();
    if (fresh) quiet(4);
    await settleLayers();
    redraw();
    try { sv.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
    g.render(10);
    return stats();
  };
  const cost = (n, look) => {
    const gl = g.ctx.renderer.getContext(), px = new Uint8Array(4);
    const sync = () => { const fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); };
    const use = (on) => { set(on ? look : null); redraw(); };
    const frame = (on) => { use(on); g.render(2); sync(); const t = performance.now(); for (let i = 0; i < 8; i++) g.render(1); sync(); return (performance.now() - t) / 8; };
    const cpu = (on) => { use(on); redraw(); const t = performance.now(); for (let i = 0; i < 30; i++) redraw(1 / 60); return (performance.now() - t) / 30; };
    const gpu = (on) => { use(on); g.render(2); return H.renderer.debug.gpuMs(); };
    const med = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(3);
    const d = [], ga = [], gb = [], ca = [], cb = [];
    frame(false); frame(true);
    for (let r = 0; r < n; r++) { const a = frame(r % 2 === 0), b = frame(r % 2 === 1); d.push(r % 2 ? a - b : b - a); }
    for (let r = 0; r < 3; r++) { ga.push(gpu(false)); gb.push(gpu(true)); ca.push(cpu(false)); cb.push(cpu(true)); }
    return { frameDeltaMs: med(d), crowdGpuMain: med(ga), crowdGpuNew: med(gb), cpuMain: med(ca), cpuNew: med(cb) };
  };
  w.TW = { quiet, redraw, hour, shot, set, arrive, show, stats, cost };
  w.__twKey = key;
}, key);

const M = {}, from = +arg('from', '21'), warm = +arg('warm', '30');
const first = looks.at(-1)[1];
let code = 0;
try {
  for (const v of views) {
    if (arg('cliponly')) break;
    await p.evaluate((o) => window.TW.arrive(o), { v, look: first, from, warm });
    M[v.id] = {};
    for (const [l, look] of looks) {
      M[v.id][l] = await p.evaluate(([look, fresh]) => window.TW.show(look, fresh), [look, looks.length > 1]);
      save(`${out}/${l}/${v.id}.jpg`, await p.evaluate(() => window.TW.shot()));
      console.log(v.id, l, JSON.stringify(M[v.id][l]));
    }
    if (arg('cost')) { M[v.id].cost = await p.evaluate(([n, l]) => window.TW.cost(n, l), [+arg('cost'), first]); console.log(v.id, 'cost', JSON.stringify(M[v.id].cost)); }
    writeFileSync(`${out}/metrics.json`, JSON.stringify(M, null, 1));
  }
  const cv = views.find((v) => v.id === arg('clip'));
  if (cv) {
    mkdirSync(`${out}/motion`, { recursive: true });
    const sweep = arg('sweep').split(',').filter(Boolean).map(Number), n = +arg('secs', '6') * 30;
    for (const [l, look] of looks) {
      await p.evaluate(async ([o, look]) => { await window.TW.arrive(o); await window.TW.show(look, false); }, [{ v: sweep.length ? { ...cv, time: sweep[0] } : cv, look, from: sweep[0] ?? from, warm }, look]);
      const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', `${out}/motion/${l}.mp4`]);
      const done = new Promise((r) => ff.on('close', r));
      for (let i = 0; i < n; i += 10) {
        const fr = await p.evaluate(async ([i, n, sweep]) => {
          const g = window.__game, o = [];
          for (let k = i; k < Math.min(n, i + 10); k++) {
            if (sweep.length) await g.setEnv({ timeScale: 0, timeOfDay: sweep[0] + ((sweep[1] - sweep[0]) * k) / n });
            g.step(1 / 30); o.push(window.TW.shot());
          }
          return o;
        }, [i, n, sweep]);
        for (const f of fr) ff.stdin.write(Buffer.from(f, 'base64'));
      }
      ff.stdin.end(); await done;
      console.log('clip', l, JSON.stringify(await p.evaluate(() => window.TW.stats())));
    }
  }
} catch (e) { console.error(e); code = 1; }
if (arg('cliponly')) { if (!attach) await browser.close(); process.exit(code); }
const shots = views.map((v) => ({ id: v.id, title: v.title, track: v.track ?? 'marina-night', time: v.time, weather: 'clear', kind: 'view' }));
writeFileSync(`${out}/shots.json`, JSON.stringify(shots));
for (const [l] of looks) writeFileSync(`${out}/${l}/shots.json`, JSON.stringify({ shots }));
if (!attach) await browser.close();
process.exit(code);
