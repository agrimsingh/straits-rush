// Drive drift and boost cases in a real race and save labelled sheets.
//   node tools/vehicles/fxdrive/ingame.mjs [--url=http://127.0.0.1:5173] [--times=15:00,19:24] [--only=boost-pad,drift2] [--out=out/drive] [--prefix=new-] [--groups=boost,drift,moves] [--video=4] [--moves=1]
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/drive')), prefix = arg('prefix', '');
mkdirSync(out, { recursive: true });
let url = arg('url'), server;
if (!url) {
  const port = 5700 + Math.floor(Math.random() * 300); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ff = (...a) => spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
const save = (f, d) => writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 1500)); code = 1; } });
  await page.goto(`${url}/?manual=1&countdown=0&hud=0&karts=1&quality=medium&time=15:00&${arg('query', '')}`);
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 240000 });
  await page.evaluate(() => {
    const g = window.__game, r = g.ctx.race, sim = g.sim, tr = sim.track, k = sim.karts[r.focus];
    g.setHud(false);
    let bend = 500, best = 0, dir = 1;
    for (let s = 300; s < 1200; s += 5) { const m = tr.sampleAt(s); if (m.surface === 'asphalt' && Math.abs(m.curvature) > best) { best = Math.abs(m.curvature); bend = s; dir = Math.sign(m.curvature); } }
    const H = () => k.ext.handling;
    const run = (sec, inp = { throttle: 1 }) => { g.setInput(inp); for (let i = 0; i < Math.round(sec * 30); i++) g.step(1 / 30); };
    const go = async (s, l = 0) => {
      g.clearCamera();
      const p = tr.pointAt(s, l);
      await g.teleport({ x: p.x, y: p.y + 0.05, z: p.z, heading: tr.sampleAt(s).heading });
      k.speed = 26; run(0.2);
    };
    const boost = (source, level = 0) => sim.controller.applyBoost(k, { source, level, duration: 2, power: 1 }, r.api);
    const TH = [0, 0.85, 1.8, 2.75], steer = { throttle: 1, steer: 0.25 * dir, drift: true };
    const drift = async (l, after = 0.5) => {
      await go(bend - 30, -dir * 3);
      for (let i = 0; i < 30 && !k.drift.active; i++) run(1 / 30, { throttle: 1, steer: 0.8 * dir, drift: true });
      H().charge = TH[l] - 0.02; run(after, steer);
    };
    const side = async () => {
      const c = Math.cos(k.heading), s = Math.sin(k.heading), p = k.pos;
      const at = (x, y, z) => ({ x: p.x + c * x + s * z, y: p.y + y, z: p.z - s * x + c * z });
      await g.setCamera({ pos: at(3.6, 0.9, 3.2), target: at(0, 0.35, 1.2), fov: 40 }, false);
    };
    const road = bend - 110;
    // First ramp on the main line that opens a trick window.
    const ramps = (tr.def.ramps ?? []).filter((q) => !q.glide && (q.shape.route ?? 'main') === 'main').map((q) => q.shape);
    let ramp = null;
    const launch = async (z) => {
      await go(z.sEnd - 35, ((z.lateralMin ?? 0) + (z.lateralMax ?? 0)) / 2);
      k.speed = 30;
      for (let i = 0; i < 60 && !(H().trickWindow > 0); i++) run(1 / 30);
      return H().trickWindow > 0;
    };
    const trick = async () => {
      if (!ramp) for (const z of ramps) if (await launch(z)) { ramp ??= z; if (!(k.boost.time > 0)) { ramp = z; break; } }
      if (!ramp || !(await launch(ramp))) throw new Error(`no trick ramp among ${JSON.stringify(tr.def.ramps)}`);
      run(1 / 30, { throttle: 1, drift: true });
    };
    window.__case = async (c) => {
      const [kind, v] = c.split('-');
      if (c.startsWith('drift')) await drift(Number(c[5]));
      else if (kind === 'trick') { await trick(); run(Number(v)); }
      else if (kind === 'slipstream') {
        await go(road);
        // Pin the drafting flag, which the sim clears with no kart ahead.
        const h = H(); Object.defineProperty(h, 'drafting', { get: () => true, set: () => {}, configurable: true });
        for (let i = 0; i < 24; i++) { h.draftCharge = k.slipstream = 0.8; run(1 / 30); }
        Object.defineProperty(h, 'drafting', { value: false, writable: true, enumerable: true, configurable: true });
      }
      else if (kind === 'start') { await go(road); r.api.emit('rocketStart', { kart: k.id, quality: 'perfect' }); boost('start'); run(Number(v)); }
      else if (kind === 'up') await drift(Number(v), 0.12);
      else if (kind === 'release') { await drift(3); run(Number(v), { throttle: 1 }); }
      else {
        await go(kind === 'strip' ? 80 : road);
        if (kind === 'strip') run(0.8);
        else if (kind === 'side') { boost(v === 'pad' || v === 'item' ? v : 'drift', Number(v) || 0); run(0.6); await side(); }
        else { boost(v === 'pad' || v === 'item' || v === 'slipstream' ? v : 'drift', Number(v) || 0); run(0.6); }
      }
      return { c, level: k.drift.level, mode: k.mode, trick: k.trick, slip: k.slipstream, boost: k.boost.time > 0 && k.boost.source, err: g.getState().errors };
    };
    window.__clip = async (name) => {
      window.__cn = name; window.__ct = 0;
      if (name === 'trick') await trick();
      else if (name === 'streaks') { await go(road); boost('item'); }
      else { await drift(1, 0.3); H().charge = 1.5; }
    };
    window.__next = () => {
      const t = (window.__ct += 1 / 30);
      if (window.__cn !== 'clip') { run(1 / 30); return g.screenshot('image/jpeg'); }
      if (Math.abs(t - 1.2) < 0.01 && k.drift.active) H().charge = 2.7;
      run(1 / 30, t < 2.6 ? steer : { throttle: 1 });
      return g.screenshot('image/jpeg');
    };
    window.__grab = async (label, crop) => {
      const im = new Image(); im.src = g.screenshot('image/jpeg'); await im.decode();
      const cv = document.createElement('canvas'), [x0, y0, w, h] = crop ? [320, crop === 2 ? 250 : 300, 640, 360] : [0, 0, 1280, 720];
      cv.width = 640; cv.height = 360;
      const x = cv.getContext('2d'); x.drawImage(im, x0, y0, w, h, 0, 0, 640, 360);
      const fs = 18; x.font = `600 ${fs}px sans-serif`;
      x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, x.measureText(label).width + fs, fs * 1.6); x.fillStyle = '#fff'; x.fillText(label, fs / 2, fs * 1.15);
      return cv.toDataURL('image/jpeg', 0.92);
    };
  });
  const groups = { boost: 'boost-pad,boost-item,boost-2,boost-3,side-pad,side-item', drift: 'drift1,drift2,drift3,up-2,release-0.07,release-0.2', moves: 'full-pad,full-item,slipstream-1,trick-0.17,trick-0.27,trick-0.37,trick-0.47,start-0.1,release-0.13' };
  if (arg('groups')) for (const k in groups) if (!arg('groups').split(',').includes(k)) delete groups[k];
  if (arg('only')) { for (const k in groups) delete groups[k]; groups.pick = arg('only'); }
  for (const time of arg('times', '15:00,19:24').split(',')) {
    await page.evaluate((t) => window.__game.setEnv({ time: t, weather: 'clear' }), time);
    const tag = time.replace(':', ''), tmp = join(out, 'tmp'); mkdirSync(tmp, { recursive: true });
    for (const [name, list] of Object.entries(groups)) {
      const cs = list.split(',');
      for (const [i, c] of cs.entries()) {
        const info = await page.evaluate((c) => window.__case(c), c);
        console.log(time, JSON.stringify(info));
        if (info.err.length) code = 1;
        save(join(tmp, `f${String(i).padStart(3, '0')}.jpg`), await page.evaluate(([c, crop]) => window.__grab(c, crop), [c, c.startsWith('side') || c.startsWith('full') || arg('full') ? 0 : c.startsWith('trick') ? 2 : 1]));
      }
      const cols = Math.min(3, cs.length);
      ff('-i', join(tmp, 'f%03d.jpg'), '-vf', `tile=${cols}x${Math.ceil(cs.length / cols)}`, '-frames:v', '1', '-q:v', '3', join(out, `${prefix}${name}-${tag}.jpg`));
      rmSync(tmp, { recursive: true }); mkdirSync(tmp);
    }
    const clips = [...(arg('video') ? [['clip', Number(arg('video'))]] : []), ...(arg('moves') ? [['trick', 1.2], ['streaks', 2]] : [])];
    for (const [name, sec] of clips) {
      await page.evaluate((n) => window.__clip(n), name);
      for (let i = 0; i < sec * 30; i++) save(join(tmp, `f${String(i).padStart(3, '0')}.jpg`), await page.evaluate(() => window.__next()));
      ff('-framerate', '30', '-i', join(tmp, 'f%03d.jpg'), '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart', join(out, `${prefix}${name}-${tag}.mp4`));
      rmSync(tmp, { recursive: true }); mkdirSync(tmp);
    }
    rmSync(tmp, { recursive: true });
  }
} finally { await browser.close(); server?.kill(); }
process.exit(code);
