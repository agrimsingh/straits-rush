// Capture drive effects with the in-game chase framing (4.8 m back, 2.15 m up, 55° fov).
//   node tools/vehicles/fxdrive/cap.mjs [--url=http://127.0.0.1:5173] --shots=shots.json  (or --json='[...]')
// shots.json: [{ q: 'fx=drift', t: [1, 2], out: 'out/a.jpg', cols, size, cam: 'chase'|'rear34'|'side', video: sec, fps, crop }]
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, mkdtempSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const shots = arg('shots') ? JSON.parse(readFileSync(arg('shots'), 'utf8')) : JSON.parse(arg('json'));
let url = arg('url'), server;
if (!url) {
  const port = 5700 + Math.floor(Math.random() * 300); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let code = 0;
try {
  for (const s of shots) {
    const frames = s.t ?? [2], n = frames.length, cols = s.cols ?? Math.min(n, 2);
    const [W, H] = (s.size ?? (s.video ? '1280x720' : n > 1 ? '800x450' : '1600x900')).split('x').map(Number);
    const out = resolve(s.out); mkdirSync(dirname(out), { recursive: true });
    const tmp = mkdtempSync(join(tmpdir(), 'fxcap-'));
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
    page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text()); code = 1; } });
    await page.goto(`${url}/?standalone=garage&manual=1&view=chase&t=0&${s.q}`);
    await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 120000 });
    if (!(await page.evaluate(() => !!window.ready))) throw new Error(await page.evaluate(() => document.getElementById('ui').textContent));
    await page.evaluate(({ cam, js }) => {
      const g = window.garage, v = g.vehicles[0], fx = g.fx;
      if (js) eval(js);
      if (v && cam !== 'stock') {
        const late = fx.lateUpdate.bind(fx);
        let h = null;
        fx.lateUpdate = (dt, t) => {
          const k = v.state.kart, p = v.basePos, want = k.heading + (k.yawRate || 0) * 0.1;
          h = h === null ? want : h + (want - h) * (1 - Math.exp(-8 * dt));
          const c = g.camera, y0 = p.y * 0.75, bx = Math.sin(h), bz = Math.cos(h);
          if (cam === 'chase' || !cam) {
            c.fov = 55 + v.state.boost * 5;
            c.position.set(p.x + bx * 4.85, y0 + 2.15, p.z + bz * 4.85); c.lookAt(p.x - bx * 6, y0 + 1.1 - p.y * 0.6, p.z - bz * 6);
          } else {
            const [az, el, d, fov] = Array.isArray(cam) ? cam : { rear34: [150, 14, 5.2, 40], side: [90, 6, 6.5, 40], front34: [40, 12, 6, 40], top: [180, 45, 7, 45], far: [180, 8, 14, 55] }[cam];
            const a = h + (az * Math.PI) / 180, e = (el * Math.PI) / 180, tx = p.x + bx * 0.6, tz = p.z + bz * 0.6;
            c.fov = fov; c.position.set(tx + Math.sin(a) * Math.cos(e) * d, p.y + 0.6 + Math.sin(e) * d, tz - Math.cos(a) * Math.cos(e) * d); c.lookAt(tx, p.y + 0.6, tz);
          }
          c.updateProjectionMatrix(); c.updateMatrixWorld();
          late(dt, t);
        };
      }
    }, { cam: s.cam ?? 'chase', js: s.js ?? '' });
    const grab = async (i) => {
      const d = await page.evaluate(() => window.garage.renderer.domElement.toDataURL('image/jpeg', 0.92));
      writeFileSync(join(tmp, `f${String(i).padStart(4, '0')}.jpg`), Buffer.from(d.split(',')[1], 'base64'));
    };
    if (s.video) {
      const fps = s.fps ?? 30;
      if (s.start) await page.evaluate((t) => window.garage.seek(t), s.start);
      for (let i = 0; i < s.video * fps; i++) { await page.evaluate((dt) => window.garage.step(dt), 1 / fps); await grab(i); }
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(tmp, 'f%04d.jpg'), '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
    } else {
      for (let i = 0; i < n; i++) { await page.evaluate((t) => window.garage.seek(t), frames[i]); await grab(i); }
      const vf = [...(s.crop ? [`crop=${s.crop}`] : []), ...(n > 1 ? [`tile=${cols}x${Math.ceil(n / cols)}`] : [])];
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(tmp, 'f%04d.jpg'), ...(vf.length ? ['-vf', vf.join(',')] : []), '-frames:v', '1', '-q:v', '3', out], { stdio: 'inherit' });
    }
    const st = await page.evaluate((ev) => {
      const g = window.garage, r = g.fx.world.root;
      let draws = 0, inst = {};
      for (const m of r.children) if (m.visible) { draws++; inst[m.name] = m.geometry.isInstancedBufferGeometry ? m.geometry.instanceCount : m.geometry.drawRange.count / 6; }
      const res = { draws, inst, programs: g.renderer.info.programs.filter((p) => p.name?.startsWith('fx-')).length };
      if (ev) { const t0 = performance.now(); for (let i = 0; i < 300; i++) { g.fx.update(1 / 60, g.time); g.fx.lateUpdate(1 / 60, g.time); } res.cpuMs = +((performance.now() - t0) / 300).toFixed(3); }
      return res;
    }, !!s.perf);
    console.log(out, JSON.stringify(st));
    await page.close(); rmSync(tmp, { recursive: true, force: true });
  }
} finally { await browser.close(); server?.kill(); }
process.exit(code);
