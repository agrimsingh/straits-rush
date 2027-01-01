#!/usr/bin/env node
// Measures the colour step at the hand-over between the crowd renderer and each baked character.
// node tools/characters/runtime/handover.mjs --url http://127.0.0.1:5173 --out out/handover [--set live] [--time 15] [--dist 12]
// Writes <id>.jpg (original crowd figure | matched crowd figure | mid crossfade | baked) and handover.json with mean CIE76 dE over body bands.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { installSignals } from '../../../scripts/qa/lib/common.mjs';
import { launchBrowser } from '../../../scripts/qa/lib/browser.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = resolve(arg('out', 'out/handover'));
const set = arg('set', 'live'), dist = Number(arg('dist', 12)), time = arg('time', 15);
installSignals();
mkdirSync(out, { recursive: true });
const browser = await launchBrowser(resolve('.'));
const res = {};
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await p.goto(`${base}/?sandbox=crowds-people&layout=street&manual=1&hud=0&water=0&time=${time}&weather=clear&quality=medium&charset=${set}`);
  await p.waitForFunction(() => window.ready && window.__characters, null, { timeout: 120000 });
  const want = await p.evaluate(async () => { await window.__characters.ready; await window.__characters.preload(); return window.__characters.stats().loaded; });
  for (let seed = 1; seed < 12 && Object.keys(res).length < want; seed++) {
    const shots = await p.evaluate(async ([seed, dist, done]) => {
      const g = window.__game, s = window.__crowdPeople, c = window.__characters, B = s.buffer, cv = g.renderer.domElement;
      s.layout('street', { seed: String(seed) });
      for (let i = 0; i < 100; i++) g.step(1 / 30);
      const list = c.list().filter((f) => !done.includes(f.id));
      const upd = s.crowd.update.bind(s.crowd), out = {};
      const W = 300, H = 600, cv2 = Object.assign(document.createElement('canvas'), { width: W, height: H }), x2 = cv2.getContext('2d', { willReadFrequently: true });
      const grab = () => { g.render(3); x2.drawImage(cv, (cv.width - W) / 2, (cv.height - H) / 2, W, H, 0, 0, W, H); return x2.getImageData(0, 0, W, H); };
      const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const lab = ([r, gg, b]) => {
        const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
        const X = f((0.4124 * r + 0.3576 * gg + 0.1805 * b) / 0.9505), Y = f(0.2126 * r + 0.7152 * gg + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * gg + 0.9505 * b) / 1.089);
        return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
      };
      const bands = (im, bg) => {
        const A = im.data, Z = bg.data, rows = [];
        let y0 = H, y1 = 0;
        const on = (i) => Math.abs(A[i] - Z[i]) + Math.abs(A[i + 1] - Z[i + 1]) + Math.abs(A[i + 2] - Z[i + 2]) > 45;
        for (let y = 0; y < H; y++) { let n = 0; for (let x = 60; x < W - 60; x++) if (on((y * W + x) * 4)) n++; if (n > 8) { y0 = Math.min(y0, y); y1 = y; } }
        for (let k = 0; k < 8; k++) {
          const sum = [0, 0, 0]; let n = 0;
          for (let y = Math.floor(y0 + ((y1 - y0) * k) / 8); y < y0 + ((y1 - y0) * (k + 1)) / 8; y++) for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4; if (!on(i)) continue;
            for (let j = 0; j < 3; j++) sum[j] += lin(A[i + j]); n++;
          }
          rows.push(n > 50 ? lab(sum.map((v) => v / n)) : null);
        }
        return rows;
      };
      const dE = (a, b) => { let e = 0, n = 0; a.forEach((u, i) => { const v = b[i]; if (u && v) { e += Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]); n++; } }); return n ? +(e / n).toFixed(1) : null; };
      for (const f of list) {
        let i = 0; while (i < B.count && B.uid[i] !== f.uid) i++;
        if (i === B.count) continue;
        const keep = B.fade.slice(0, B.count), a = B.heading[i] + Math.PI + 0.5;
        const pos = { x: f.x + Math.sin(a) * dist, y: f.y + 1.6, z: f.z + Math.cos(a) * dist }, target = { x: f.x, y: f.y + 0.9, z: f.z }, fov = (2 * Math.atan(1.5 / dist) * 180) / Math.PI;
        let dt = 0;
        s.crowd.update = (b, fr) => {
          const cam = fr.camera; cam.position.set(pos.x, pos.y, pos.z); cam.lookAt(target.x, target.y, target.z); cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
          g.app.camOverride = { pos, target, fov };
          for (let j = 0; j < b.count; j++) b.fade[j] = j === i ? 1 : 0;
          upd(b, { ...fr, dt });
        };
        const shot = (on, hold) => { c.enabled = on; c.hold = hold; c.snap = true; g.step(0); return grab(); };
        const baked = shot(true, false), orig = shot(false, false), matched = shot(true, true);
        c.hold = false; c.snap = false; dt = 1 / 30;
        for (let k = 0; k < 8; k++) g.step(0);
        dt = 0; const mid = grab();
        s.crowd.object.visible = false; const bg = grab(); s.crowd.object.visible = true;
        s.crowd.update = upd; B.fade.set(keep); c.snap = false;
        const ref = bands(baked, bg);
        const sheet = Object.assign(document.createElement('canvas'), { width: W * 4, height: H }), sx = sheet.getContext('2d');
        [orig, matched, mid, baked].forEach((im, k) => sx.putImageData(im, k * W, 0));
        out[f.id] = { original: dE(bands(orig, bg), ref), matched: dE(bands(matched, bg), ref), jpg: sheet.toDataURL('image/jpeg', 0.9).slice(23) };
      }
      return out;
    }, [seed, dist, Object.keys(res)]);
    for (const [id, { jpg, ...m }] of Object.entries(shots)) { writeFileSync(join(out, `${id}.jpg`), Buffer.from(jpg, 'base64')); res[id] = m; console.log(id, JSON.stringify(m)); }
  }
  writeFileSync(join(out, 'handover.json'), JSON.stringify(res, null, 1));
} finally { await browser.close(); }
