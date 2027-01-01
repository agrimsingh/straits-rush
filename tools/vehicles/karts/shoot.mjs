// Batch capture in one browser session, with custom cameras and staged drive state.
//   node tools/vehicles/karts/shoot.mjs --url=http://127.0.0.1:5477 --query='racer=none' --shots='[[35,12,4,0.4],[140,20,4,0.4],{"v":"chase","s":{"glide":1}}]' --out=out/x.jpg
// A view is a studio name, 'glidechase' (in-game glide camera) or [azimuth, elevation, distance, targetY, fov?, targetX?, targetZ?].
// `s` overrides DriveState for that shot (glide, water, brake, steer...). `--video=8` records a demo clip (use scenario=still).
// `--video=6 --orbit=1` instead sweeps slowly behind the kart at chase distance while it rolls, to check fine detail for shimmer.
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/x.jpg'));
const video = Number(arg('video', 0));
const shots = JSON.parse(arg('shots', '["front34"]')).map((s) => (s && !Array.isArray(s) && typeof s === 'object' ? s : { v: s }));
const cols = Number(arg('cols', shots.length > 1 ? 2 : 1));
const [W, H] = arg('size', video ? '1280x720' : shots.length > 1 ? '800x500' : '1600x1000').split('x').map(Number);
mkdirSync(dirname(out), { recursive: true });
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const tmp = mkdtempSync(join(tmpdir(), 'kart-'));
const grab = async (page, file) => {
  const d = await page.evaluate(() => window.garage.renderer.domElement.toDataURL('image/jpeg', 0.92));
  writeFileSync(file, Buffer.from(d.split(',')[1], 'base64'));
};
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => console.error(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 3000)); });
  await page.goto(`${arg('url', 'http://127.0.0.1:5477')}/?standalone=garage&manual=1&${arg('query', 'scenario=still')}`);
  await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 120000 });
  await page.evaluate(() => {
    const g = window.garage, v = g.vehicles[0];
    const base = { ...v.state };
    const draw = () => { v.root.updateMatrixWorld(true); g.render(); };
    window.kshot = ({ v: view, s }) => {
      const st = { ...base, ...(s ?? {}) };
      if (s?.steer !== undefined) st.wheelTurn = s.steer * 0.85;
      // Reset afterwards too, so a staged pose doesn't leak into the next shot.
      if (s || window.kstaged) for (let i = 0; i < 60; i++) v.kart.update(1 / 60, st);
      window.kstaged = !!s;
      if (view === 'glidechase') {
        // Approximate in-game glide camera (tuning: distance 4.7+1.7, height 2.15+0.9, 6 deg extra look-down).
        const p = v.root.position;
        g.camera.position.set(p.x, p.y + 3.05, p.z + 6.4);
        g.camera.fov = 55; g.camera.updateProjectionMatrix();
        g.camera.lookAt(p.x, p.y + 1.1, p.z - 6); g.camera.rotateX((-6 * Math.PI) / 180); g.camera.updateMatrixWorld();
        draw(); return;
      }
      if (Array.isArray(view)) g.setView('front34');
      g.setView(Array.isArray(view) ? [view[0], view[1], view[2], view[3], view[4] || 32] : view);
      if (Array.isArray(view) && (view[5] || view[6])) {
        g.camera.position.x += view[5] ?? 0; g.camera.position.z += view[6] ?? 0; g.camera.updateMatrixWorld();
      }
      draw();
    };
  });
  if (video) {
    const fps = 30;
    await page.evaluate((orbit) => {
      const v = window.garage.vehicles[0], base = { ...v.state };
      let spin = 0;
      const c = (x) => Math.max(0, Math.min(1, x)), sm = (a, b, x) => { const t = c((x - a) / (b - a)); return t * t * (3 - 2 * t); };
      window.kdemo = (t, T) => {
        const u = (t / T) * 10, dt = 1 / 30;
        if (orbit) {
          const k = t / T, speed = 3 + 9 * sm(0.3, 0.8, k);
          spin += (speed / 0.24) * dt;
          v.kart.update(dt, { ...base, time: t, speed, speed01: speed / 28, wheelSpin: spin, brake: k > 0.8 ? 1 : 0, heave: 0.006 * Math.sin(t * 11) });
          v.root.updateMatrixWorld(true);
          window.garage.setView([140 + 80 * k, 20, 5.2 - 2.4 * Math.sin(k * Math.PI), 0.4]);
          return;
        }
        const glide = sm(3.6, 4.1, u) - sm(5.6, 6.1, u), water = sm(6.6, 7.1, u) - sm(8.4, 8.9, u);
        const speed = 22 * (sm(1.2, 2.4, u) - sm(9, 9.8, u));
        spin += (speed / 0.24) * dt * (1 - 0.8 * water);
        const steer = Math.sin(u * 2.6) * 0.9 * (u < 3.6 ? 1 : 0.5);
        const air = sm(3.5, 4, u) - sm(5.7, 6.1, u);
        const land = u > 6 ? Math.exp(-(u - 6) * 5) * Math.cos((u - 6) * 18) : 0;
        const st = { ...base, time: t, speed, speed01: speed / 28, wheelSpin: spin, steer, wheelTurn: steer * 0.85, glide: c(glide), water: c(water), air: c(air),
          roll: -steer * 0.05 * (1 - air) + steer * 0.2 * air, heave: -0.05 * land + 0.02 * Math.sin(u * 9) * sm(2.4, 3, u) * (1 - sm(3.2, 3.5, u)), pitch: (u > 9 ? -0.04 : 0) - 0.03 * land,
          brake: u > 9 && u < 9.8 ? 1 : 0, boost: sm(2.6, 2.8, u) - sm(3.3, 3.5, u) };
        v.basePos.y = 0.5 * c(air); v.root.position.y = v.basePos.y;
        v.kart.update(dt, st); v.root.updateMatrixWorld(true);
        window.garage.setView([60 + (t / T) * 300, 13, 4.6 + 2.2 * c(glide), 0.45 + 0.5 * c(air)]);
      };
    }, !!arg('orbit', ''));
    for (let i = 0; i < video * fps; i++) { await page.evaluate(([t, T]) => window.kdemo(t, T), [i / fps, video]); await grab(page, join(tmp, `f${String(i).padStart(4, '0')}.jpg`)); }
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(tmp, 'f%04d.jpg'), '-c:v', 'libx264', '-crf', arg('orbit', '') ? '16' : '22', '-pix_fmt', 'yuv420p', out], { stdio: 'inherit' });
  } else {
    for (let i = 0; i < shots.length; i++) { await page.evaluate((s) => window.kshot(s), shots[i]); await grab(page, shots.length === 1 ? out : join(tmp, `f${String(i).padStart(3, '0')}.jpg`)); }
    if (shots.length > 1) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(tmp, 'f%03d.jpg'), '-vf', `tile=${cols}x${Math.ceil(shots.length / cols)}`, '-frames:v', '1', '-q:v', '3', out], { stdio: 'inherit' });
  }
  console.log(out, JSON.stringify(await page.evaluate(() => window.garage.stats())));
} finally { await browser.close(); rmSync(tmp, { recursive: true, force: true }); }
