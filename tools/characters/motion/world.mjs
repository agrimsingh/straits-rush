// Captures character motion in the live world: a street, Maxwell's diners and a Bayfront platform.
// node tools/characters/motion/world.mjs --url http://127.0.0.1:5173 --out out/world [--only city,maxwell,station] [--secs 8]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/world'), secs = Number(arg('secs', '8'));
const only = arg('only', 'city,maxwell,station').split(',');
mkdirSync(out, { recursive: true });

const VIEWS = {
  city: { q: 'mode=spectate&crowdAt=merlion&time=15', cam: [150, 6, -400, 152, 5.2, -429], fov: 55 },
  maxwell: { q: 'mode=freeroam&walk=maxwell&bob=0&time=12.5', place: 'maxwell', cam: [-941.71, 5.9, 268.8, -915.31, 6.3, 298.85], fov: 50 },
  station: { q: 'mode=freeroam&walk=bayfront&bob=0&time=13', place: 'bayfront', view: 'stairs', fov: 50 },
};

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
try {
  for (const n of only) {
    const v = VIEWS[n];
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('[pageerror]', e.message));
    await p.goto(`${base}/?hud=0&seed=11&manual=1&weather=clear&charset=${arg('cast', 'live')}&${v.q}`);
    await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
    await p.evaluate(async (v) => {
      const g = window.__game, c = window.__crowds, sv = g.ctx.services;
      await g.ready; await g.settle(); await window.__characters?.ready;
      let cam = v.cam;
      if (v.place) {
        const ex = sv.get('explore'), tr = window.__transit;
        ex?.debug?.hints?.(false);
        await sv.get('interiors')?.preload?.(v.place);
        if (v.view) {
          await tr.load(v.place);
          const { pos, target } = await tr.view(v.view, 64, v.place);
          for (let i = 0; i < 4; i++) tr.summon(i, -8, v.place);
          cam = [pos.x, pos.y, pos.z, target.x, target.y, target.z];
        }
        const dx = cam[3] - cam[0], dz = cam[5] - cam[2], l = Math.hypot(dx, dz) || 1;
        await ex?.walk?.({ pos: { x: cam[0] - (dx / l) * 0.6, y: cam[1] - 1.6, z: cam[2] - (dz / l) * 0.6 }, heading: Math.atan2(-dx, -dz) }, { fade: false });
      }
      await g.setCamera(cam, true, v.fov); g.step(1 / 30); await g.settle();
      if (!v.place) c.rewarm();
      for (let i = 0; i < 90; i++) g.step(1 / 30);
      await g.settle();
      for (let i = 0; i < 30; i++) g.step(1 / 30);
    }, v);
    const cdp = await p.context().newCDPSession(p);
    const grab = async () => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, optimizeForSpeed: true })).data, 'base64');
    writeFileSync(join(out, `world-${n}.jpg`), await grab());
    console.log('still', n);
    if (secs > 0) {
      const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-i', '-', '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, `world-${n}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
      const done = new Promise((r) => ff.on('close', r));
      for (let i = 0; i < secs * 30; i++) { await p.evaluate(() => window.__game.step(1 / 30)); ff.stdin.write(await grab()); }
      ff.stdin.end(); await done; console.log('clip', n);
    }
    await p.close();
  }
} finally { await browser.close(); }
