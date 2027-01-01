// Browser rig for the touch controls: serves a build, emulates a landscape phone and sends real CDP touches.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };

export async function serve(dir) {
  const D = path.resolve(dir);
  const srv = http.createServer((q, s) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(D, p === '/' ? 'index.html' : p);
    fs.stat(f, (e, st) => {
      if (e || !st.isFile()) { s.writeHead(404); return s.end(); }
      s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'content-length': st.size });
      fs.createReadStream(f).pipe(s);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}/`, close: () => srv.close() };
}

const UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

export async function open({ width = 844, height = 390, scale = 2, headless = false } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless, args: ['--disable-blink-features=AutomationControlled', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required', '--window-size=1100,700'] });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: true, hasTouch: true, userAgent: UA });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  const cdp = await context.newCDPSession(page);
  const fingers = new Map();
  const pts = () => [...fingers].map(([id, [x, y]]) => ({ id, x, y, radiusX: 8, radiusY: 8, force: 1 }));
  const touch = {
    async down(id, x, y) { fingers.set(id, [x, y]); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts() }); },
    async move(id, x, y) { fingers.set(id, [x, y]); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts() }); },
    async glide(id, x, y, ms = 150) {
      const [x0, y0] = fingers.get(id), n = Math.max(2, Math.round(ms / 16));
      for (let i = 1; i <= n; i++) { await touch.move(id, x0 + ((x - x0) * i) / n, y0 + ((y - y0) * i) / n); await sleep(ms / n); }
    },
    async up(id) {
      const [x, y] = fingers.get(id); fingers.delete(id);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: fingers.size ? [{ id, x, y }] : [] });
    },
    async cancel() { fingers.clear(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); },
    async tap(x, y, ms = 60) { await touch.down(9, x, y); await sleep(ms); await touch.up(9); },
    at: (id) => fingers.get(id),
    clear: () => fingers.clear(),
  };
  const rect = (k) => page.evaluate((k) => { const e = document.querySelector(`[data-touch="${k}"]`); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; }, k);
  const state = () => page.evaluate(() => {
    const g = window.__game, r = g.app.session, t = g.services.get('phoneTouch');
    const o = { visible: !!t?.visible, auto: t?.autoAccel, top: window.__ui?.top ?? null, paused: g.app.paused, down: [...document.querySelectorAll('.pt .is-down')].map((e) => e.dataset.touch) };
    if (!r) return o;
    const s = r.sim, k = s.karts[r.focus], n = k.ext.handling || {};
    return { ...o, phase: s.status.phase, countdown: s.status.countdown, clock: s.status.clock, speed: k.speed, heading: k.heading, steer: k.steer, mode: n.mode || k.mode, drift: n.driftDir || 0, level: k.drift.level, hopping: !!n.hopping, trick: !!n.trickActive, assist: k.assist, s: k.s, lateral: k.lateral, input: { ...s.inputs[r.focus] }, item: s.services.items?.racers?.[r.focus]?.slots?.[0]?.id ?? null, events: window.__ev || [] };
  });
  const watch = () => page.evaluate(() => { const r = window.__game.app.session; window.__ev = []; r.on((e) => { if (e.kart === r.focus && !/coin|surface|overtake|checkpoint|bump/.test(e.type)) window.__ev.push(e.type + (e.backward ? ':back' : '') + (e.type === 'itemUse' ? ':' + e.item : '')); }); });
  const until = async (f, ms = 15000, what = 'condition') => { const end = Date.now() + ms; let s; while (Date.now() < end) { s = await state().catch(() => null); if (s && f(s)) return s; await sleep(50); } throw new Error(`timeout: ${what} ${JSON.stringify(s)}`); };
  const give = (id) => page.evaluate((id) => { const r = window.__game.app.session; r.sim.services.items.clear(r.focus); return r.sim.services.items.give(r.focus, id); }, id);
  const shot = (file) => page.screenshot({ path: file, type: 'jpeg', quality: 85 });
  return { browser, context, page, cdp, touch, rect, state, watch, until, give, shot, errors, close: () => browser.close() };
}

/** Draws a dot under every finger, for recordings. */
export const DOTS = `(() => {
  const dots = new Map();
  const put = (e) => { let d = dots.get(e.pointerId); if (!d) { d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;background:rgba(255,255,255,.45);border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.5);z-index:2147483647;pointer-events:none;box-sizing:border-box'; document.documentElement.appendChild(d); dots.set(e.pointerId, d); } d.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)'; };
  const del = (e) => { dots.get(e.pointerId)?.remove(); dots.delete(e.pointerId); };
  addEventListener('pointerdown', put, true); addEventListener('pointermove', (e) => dots.has(e.pointerId) && put(e), true);
  addEventListener('pointerup', del, true); addEventListener('pointercancel', del, true);
})()`;

export function encode(frames, out, fps = 30) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-'));
  const list = [];
  frames.forEach((f, i) => { const n = path.join(dir, `${i}.jpg`); fs.writeFileSync(n, f.data); list.push(`file '${n}'`, `duration ${Math.max(0.01, (frames[i + 1]?.t ?? f.t + 0.05) - f.t).toFixed(4)}`); });
  list.push(`file '${path.join(dir, `${frames.length - 1}.jpg`)}'`);
  fs.writeFileSync(path.join(dir, 'l.txt'), list.join('\n'));
  return new Promise((res, rej) => {
    const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'l.txt'), '-vf', `fps=${fps},scale=trunc(iw/2)*2:trunc(ih/2)*2`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-movflags', '+faststart', out], { stdio: 'inherit' });
    p.on('exit', (c) => { fs.rmSync(dir, { recursive: true, force: true }); c ? rej(new Error('ffmpeg ' + c)) : res(); });
  });
}

/** Steering a thumb would apply to follow the road: + left, with the bend ahead. */
export const road = (page, ahead = 22) => page.evaluate((ahead) => {
  const r = window.__game.app.session, k = r.sim.karts[r.focus], t = r.track;
  const look = Math.max(10, Math.min(40, ahead * (0.5 + Math.abs(k.speed) / 40)));
  const p = t.pointAt(k.s + look, 0), want = Math.atan2(-(p.x - k.pos.x), -(p.z - k.pos.z));
  const err = Math.atan2(Math.sin(want - k.heading), Math.cos(want - k.heading));
  let bend = 0; for (let d = 10; d <= 70; d += 10) bend += t.sampleAt(k.s + d).curvature * 10;
  return { steer: Math.max(-1, Math.min(1, err * 2.6 - k.yawRate * 0.25)), err, bend, speed: k.speed, s: k.s, drift: k.ext.handling?.driftDir || 0, level: k.drift.level, mode: k.ext.handling?.mode, half: t.sampleAt(k.s).halfWidth };
}, ahead);

/** Thumb offset in px that gives roughly this steer. */
export const offsetFor = (steer) => (Math.abs(steer) < 0.03 ? 0 : -Math.sign(steer) * (5 + 53 * Math.pow(Math.min(1, Math.abs(steer)), 0.8)));

/** First spot after `from` with a bend of at least `min` radians over 80 m. */
export const findBend = (page, from = 60, min = 0.9) => page.evaluate(([from, min]) => {
  const t = window.__game.app.session.track;
  for (let s = from; s < t.length - 150; s += 10) {
    let b = 0; for (let d = 0; d < 80; d += 5) b += t.sampleAt(s + d).curvature * 5;
    if (Math.abs(b) > min) return { s, dir: Math.sign(b), bend: b };
  }
  return null;
}, [from, min]);
