#!/usr/bin/env node
// In-game before/after of the live character set. Both sides come from the same frame, so only the people differ.
// node tools/characters/runtime/ingame.mjs --url http://127.0.0.1:5173 --out out/ingame [--at merlion,maxwell] [--seconds 7] [--quality medium] [--size 1280x720] [--handover] [--near 2]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { installSignals } from '../../../scripts/qa/lib/common.mjs';
import { launchBrowser } from '../../../scripts/qa/lib/browser.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = resolve(arg('out', 'out/ingame'));
const seconds = Number(arg('seconds', 7)), quality = arg('quality', 'medium'), handover = argv.includes('--handover');
const WHERE = { merlion: 'mode=spectate&crowdAt=merlion&time=15', maxwell: 'mode=freeroam&walk=maxwell&bob=0&time=12.5' };
const CAM = { merlion: [150, 6, -400, 152, 5.2, -429], maxwell: [-941.71, 5.9, 268.8, -915.31, 6.3, 298.85] };
installSignals();
for (const d of ['before', 'after']) mkdirSync(join(out, d), { recursive: true });
const browser = await launchBrowser(resolve('.'), { args: ['--disable-gpu-watchdog'] });
const metrics = {};

const side = (p, on, hold = false) => p.evaluate(async ([on, hold]) => {
  const c = window.__characters, h = window.__crowds.host;
  if (on) await window.__stream();
  c.enabled = on; c.hold = hold; c.snap = true; h.draw(h.frame.time, 0); c.snap = false;
  window.__game.render(4);
  if (window.__game.renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
}, [on, hold]);

/** Wait for streamed characters and show them at once. */
const installer = () => { window.__stream = async () => {
  const c = window.__characters, h = window.__crowds.host;
  for (let i = 0; i < 6; i++) { c.enabled = true; c.hold = false; c.snap = true; h.draw(h.frame.time, 0); c.snap = false; window.__game.render(1); await c.idle(); }
}; };

async function still(p, name) {
  await side(p, false); await p.screenshot({ path: join(out, 'before', `${name}.jpg`), quality: 90 });
  if (handover) { await side(p, true, true); await p.screenshot({ path: join(out, `${name}-held.jpg`), quality: 90 }); }
  await side(p, true); await p.screenshot({ path: join(out, 'after', `${name}.jpg`), quality: 90 });
  metrics[name] = await p.evaluate(() => ({ crowd: window.__crowds.host.renderer.debug.detail(), layer: window.__characters.stats(), figures: window.__characters.list().map((f) => f.id), camera: window.__cam }));
  console.log(name, JSON.stringify(metrics[name].figures), JSON.stringify(metrics[name].layer));
}

/** Frame one baked figure from `dist` metres, preferring its front and a clear line. */
const frameOn = (p, k, dist, fov, stay = false, walking = false, aim = 0.95) => p.evaluate(async ([k, dist, fov, stay, walking, aim]) => {
  const g = window.__game, c = window.__crowds, b = c.sim.buf, cam = g.ctx.camera.position;
  const slot = (f) => { let i = 0; while (i < b.count && b.uid[i] !== f.uid) i++; return i; };
  const rank = (f) => { const i = slot(f), d = Math.hypot(f.x - cam.x, f.z - cam.z); return Math.abs(d - 5) + (d < 3 ? 20 : 0) + (walking && b.clip[i] !== 1 ? 30 : 0) + ([20, 21, 22, 24, 25].includes(b.clip[i]) ? 8 : 0) + (aim > 1 ? (Math.abs(b.speed[i]) > 0.2 ? 10 : 0) + (['office_m', 'casual-f', 'skirt-f'].includes(f.id) ? -4 : 0) : 0); };
  const list = window.__characters.list().sort((a, q) => rank(a) - rank(q));
  // Successive picks prefer different characters.
  const kinds = list.filter((q, j) => list.findIndex((o) => o.id === q.id) === j);
  const f = kinds[k] ?? list[k % Math.max(1, list.length)];
  if (!f) return false;
  let i = 0; while (i < b.count && b.uid[i] !== f.uid) i++;
  if (stay) {
    // Indoors stay where the player stands and close in with a longer lens.
    const d = Math.hypot(f.x - cam.x, f.z - cam.z), lens = Math.max(aim > 1 ? 18 : 20, Math.min(60, (2 * Math.atan(dist / 3 / d) * 180) / Math.PI));
    window.__cam = [cam.x, cam.y, cam.z, f.x, f.y + (aim > 1 ? ([20, 21, 22, 24, 25, 27].includes(b.clip[i]) ? 0.95 : 1.3) : 1.0), f.z].map((v) => +v.toFixed(2));
    await g.setCamera(window.__cam, false, lens);
    for (let n = 0; n < 3; n++) g.step(1 / 30);
    await g.settle();
    return true;
  }
  const h = b.heading[i], toCam = Math.atan2(cam.x - f.x, cam.z - f.z);
  if (walking && b.clip[i] === 1) {
    // Stand ahead and to one side so the walker comes toward the camera.
    const fx = -Math.sin(h), fz = -Math.cos(h), ahead = Math.min(9, Math.abs(b.speed[i]) * 6 + 2);
    for (const s of [1, -1]) {
      const x = f.x + fx * ahead + fz * 2.2 * s, z = f.z + fz * ahead - fx * 2.2 * s;
      let clear = true;
      for (let j = 0; j < b.count; j++) if (Math.hypot(b.x[j] - x, b.z[j] - z) < 1.5) clear = false;
      if (!clear && s === 1) continue;
      window.__cam = [x, f.y + 1.6, z, f.x + fx * ahead * 0.4, f.y + 1.0, f.z + fz * ahead * 0.4].map((v) => +v.toFixed(2));
      break;
    }
    await g.setCamera(window.__cam, false, fov);
    for (let n = 0; n < 3; n++) g.step(1 / 30);
    return true;
  }
  let best = null, top = -1e9;
  for (let s = 0; s < 16; s++) {
    const a = toCam + (s / 16) * Math.PI * 2, x = f.x + Math.sin(a) * dist, z = f.z + Math.cos(a) * dist;
    const front = Math.cos(a - (h + Math.PI));
    let score = front * (aim > 1 ? 2 : 1) - Math.abs(Math.atan2(Math.sin(a - toCam), Math.cos(a - toCam))) * (aim > 1 ? 0.4 : 0.8);
    for (let j = 0; j < b.count; j++) {
      if (j === i) continue;
      const ux = b.x[j] - x, uz = b.z[j] - z, t = ((ux * (f.x - x)) + (uz * (f.z - z))) / (dist * dist);
      if (t > -0.3 && t < 0.95 && Math.hypot(ux - (f.x - x) * t, uz - (f.z - z) * t) < 0.7) score -= 3;
    }
    if (score > top) { top = score; best = [x, f.y + 1.55, z, f.x, f.y + aim, f.z]; }
  }
  window.__cam = best.map((v) => +v.toFixed(2));
  await g.setCamera(best, false, fov);
  for (let n = 0; n < 3; n++) g.step(1 / 30);
  await g.settle();
  if (aim > 1) {
    // Settling lets people move on; aim again.
    i = slot(f); best[3] = b.x[i]; best[5] = b.z[i]; window.__cam = best.map((v) => +v.toFixed(2));
    await g.setCamera(best, false, fov); g.step(1 / 30);
  }
  return true;
}, [k, dist, fov, stay, walking, aim]);

const encoder = (file) => {
  const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=1280:720', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', file]);
  const done = new Promise((r) => ff.on('close', r));
  return { async put(b64) { if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r)); }, async end() { ff.stdin.end(); await done; } };
};

try {
  for (const at of arg('at', 'merlion,maxwell').split(',')) {
    const [w, h] = arg('size', '1280x720').split('x').map(Number);
    const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    p.on('console', (m) => { if (m.type() === 'error' && /crowd|THREE|shader|characters/i.test(m.text())) console.error('[page]', m.text().slice(0, 2000)); });
    // Boot in real time and then freeze: booting straight into manual capture can lose the GPU context on some VMs.
    await p.addInitScript(installer);
    await p.goto(`${base}/?hud=0&seed=11&${WHERE[at] ?? `mode=spectate&crowdAt=${at}&time=15`}&weather=clear&quality=${quality}`);
    await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
    const info = await p.evaluate(async ([cam0, place]) => {
      const g = window.__game, c = window.__crowds;
      await g.ready; await g.settle();
      await new Promise((r) => setTimeout(r, 1500));
      g.setManual(true);
      const ex = g.ctx.services.get('explore');
      ex?.debug?.hints?.(false);
      if (cam0) {
        if (place) {
          await g.ctx.services.get('interiors')?.preload?.(place);
          const dx = cam0[3] - cam0[0], dz = cam0[5] - cam0[2], l = Math.hypot(dx, dz) || 1;
          await ex?.walk?.({ pos: { x: cam0[0] - (dx / l) * 0.6, y: cam0[1] - 1.6, z: cam0[2] - (dz / l) * 0.6 }, heading: Math.atan2(-dx, -dz) }, { fade: false });
        }
        await g.setCamera(cam0, false, 50); g.step(1 / 30); await g.settle();
        if (!place) c.rewarm();
      }
      for (let i = 0; i < 100 && !window.__characters; i++) await new Promise((r) => setTimeout(r, 50));
      await window.__characters?.ready;
      for (let i = 0; i < 60; i++) g.step(1 / 30);
      await g.settle(); await window.__stream();
      for (let i = 0; i < 20; i++) g.step(1 / 30);
      // Give a few characters time to walk into range.
      for (let i = 0; i < 300 && window.__characters && window.__characters.list().length < 3; i++) g.step(1 / 30);
      await g.settle();
      const cam = g.ctx.camera, d = cam.getWorldDirection(cam.position.clone()), o = cam.position;
      window.__home = window.__cam = [o.x, o.y, o.z, o.x + d.x * 10, o.y + d.y * 10, o.z + d.z * 10].map((v) => +v.toFixed(2));
      window.__fov = cam.fov;
      return window.__characters?.stats();
    }, [CAM[at] ?? null, /walk=/.test(WHERE[at] ?? '') ? at : null]);
    console.log(at, JSON.stringify(info));
    await still(p, `game-${at}`);
    const inside = /walk=/.test(WHERE[at] ?? '');
    if (await frameOn(p, 0, 4.5, 40, inside)) await still(p, `game-${at}-close`);
    for (let k = 0; k < Number(arg('near', 2)); k++) {
      await p.evaluate(async () => { await window.__game.setCamera(window.__home, false, window.__fov); window.__game.step(1 / 30); await window.__stream(); });
      if (await frameOn(p, k, 2.6, 30, inside, false, 1.3)) await still(p, `game-${at}-near${k + 1}`);
    }
    if (seconds > 0) {
      await p.evaluate(async () => { window.__cam = window.__home; await window.__game.setCamera(window.__home, false, window.__fov); window.__game.step(1 / 30); });
      if (!inside) for (let i = 0; i < 20; i++) {
        const ok = await p.evaluate(() => { const b = window.__crowds.sim.buf; const w = window.__characters.list().some((f) => { for (let j = 0; j < b.count; j++) if (b.uid[j] === f.uid) return b.clip[j] === 1; return false; }); if (!w) for (let n = 0; n < 15; n++) window.__game.step(1 / 30); return w; });
        if (ok) break;
      }
      await frameOn(p, 0, 6, 55, inside, !inside);
      await p.evaluate(() => window.__stream());
      let least = 99;
      const A = encoder(join(out, 'before', `game-${at}.mp4`)), B = encoder(join(out, 'after', `game-${at}.mp4`));
      for (let i = 0; i < seconds * 30; i++) {
        const [a, b, shown] = await p.evaluate(async () => {
          const g = window.__game, c = window.__characters, h = window.__crowds.host, cv = g.ctx.renderer.domElement;
          if (c.stats().pending) await c.idle();
          g.step(1 / 30); const after = cv.toDataURL('image/jpeg', 0.9).slice(23), st = c.stats();
          if (!st.drawable || g.renderer.getContext().isContextLost()) throw new Error('characters are not being drawn');
          c.enabled = false; h.draw(h.frame.time, 0); g.render(1); const before = cv.toDataURL('image/jpeg', 0.9).slice(23);
          c.enabled = true; h.draw(h.frame.time, 0);
          return [before, after, st.figures];
        });
        least = Math.min(least, shown);
        await A.put(a); await B.put(b);
      }
      await A.end(); await B.end();
      metrics[`game-${at}.mp4`] = { fewestFigures: least, camera: await p.evaluate(() => window.__cam) };
      console.log(`game-${at}.mp4`, JSON.stringify(metrics[`game-${at}.mp4`]));
    }
    await p.close();
  }
  writeFileSync(join(out, 'ingame.json'), JSON.stringify(metrics, null, 1));
} finally { await browser.close(); }
