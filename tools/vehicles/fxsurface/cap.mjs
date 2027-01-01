// Capture surface effects. Each shot is one scenario (`q`, `t`) or a labelled sheet of `cells`.
//   node tools/vehicles/fxsurface/cap.mjs [--url=http://127.0.0.1:5173] --shots=shots.json  (or --json='[...]')
// shots.json: [{ cells: [{ beat, t, cam?, label? }], only, light, ... }, { q: 'fx=drift', t: [1, 2], out: 'out/a.jpg', cols, size, cam: 'chase'|'rear34'|'side', video: sec, fps, crop }]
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
    const cells = s.cells?.map((c, i) => ({ q: `show=surfacefx&beat=${c.beat}&light=${c.light ?? s.light ?? 'day'}&only=${s.only ?? 'surface'}${s.extra ?? ''}`, t: [c.t], cam: c.cam ?? s.cam, label: c.label ?? c.beat })) ?? [{ q: s.q, t: s.t ?? [2], cam: s.cam, js: s.js, label: s.label }];
    const n = cells.reduce((a, c) => a + c.t.length, 0), cols = s.cols ?? Math.min(n, 4);
    const [W, H] = (s.size ?? (s.video ? '1280x720' : n > 1 ? '640x360' : '1280x720')).split('x').map(Number);
    const out = resolve(s.out); mkdirSync(dirname(out), { recursive: true });
    const tmp = mkdtempSync(join(tmpdir(), 'fxcap-'));
    let fi = 0;
    for (const cell of cells) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
    page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text()); code = 1; } });
    await page.goto(`${url}/?standalone=garage&manual=1&view=chase&t=0&${cell.q}`);
    await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 120000 });
    if (!(await page.evaluate(() => !!window.ready))) throw new Error(await page.evaluate(() => document.getElementById('ui').textContent));
    await page.evaluate(({ cam, js }) => {
      const g = window.garage, v = g.vehicles[0], fx = g.fx;
      if (js) eval(js);
      if (v && cam !== 'stock') {
        const late = fx.lateUpdate.bind(fx);
        let h = null;
        fx.lateUpdate = (dt, t) => {
          const k = v.state.kart, p = v.basePos, want = k.heading;
          h = h === null ? want : h + (want - h) * (1 - Math.exp(-8 * dt));
          const c = g.camera, y0 = k.mode === 'glide' || k.mode === 'wall' || k.mode === 'rail' ? p.y : p.y * 0.6, bx = Math.sin(h), bz = Math.cos(h);
          if (cam === 'chase' || !cam) {
            c.fov = 55; const side = k.mode === 'wall' ? 1.2 : 0, far = k.mode === 'glide' ? 1.5 : 1;
            c.position.set(p.x + bx * 4.85 * far + side, y0 + 2.15, p.z + bz * 4.85 * far); c.lookAt(p.x - bx * 6, y0 + 1.1 - (p.y - y0), p.z - bz * 6);
          } else {
            const [az, el, d, fov, back = 0.8] = Array.isArray(cam) ? cam : { rear34: [140, 16, 6.5, 45], side: [90, 8, 8, 40], front34: [40, 12, 7, 40], top: [180, 40, 10, 50, 2.5], far: [180, 14, 12, 50] }[cam];
            const a = h + (az * Math.PI) / 180, e = (el * Math.PI) / 180, tx = p.x + bx * back, tz = p.z + bz * back, ty = (k.mode === 'air' ? y0 : p.y) + 0.6;
            c.fov = fov; c.position.set(tx + Math.sin(a) * Math.cos(e) * d, ty + Math.sin(e) * d, tz - Math.cos(a) * Math.cos(e) * d); c.lookAt(tx, ty, tz);
          }
          c.updateProjectionMatrix(); c.updateMatrixWorld();
          late(dt, t);
        };
      }
    }, { cam: cell.cam ?? 'chase', js: cell.js ?? '' });
    const grab = async (label) => {
      const i = fi++;
      const d = await page.evaluate((label) => {
        const src = window.garage.renderer.domElement;
        if (!label) return src.toDataURL('image/jpeg', 0.92);
        const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
        const x = c.getContext('2d'); x.drawImage(src, 0, 0);
        const f = Math.round(c.height / 18); x.font = `600 ${f}px sans-serif`;
        x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, x.measureText(label).width + f, f * 1.6);
        x.fillStyle = '#fff'; x.fillText(label, f / 2, f * 1.15);
        return c.toDataURL('image/jpeg', 0.92);
      }, label ?? '');
      writeFileSync(join(tmp, `f${String(i).padStart(4, '0')}.jpg`), Buffer.from(d.split(',')[1], 'base64'));
    };
    if (s.video) {
      const fps = s.fps ?? 30;
      if (s.start) await page.evaluate((t) => window.garage.seek(t), s.start);
      for (let i = 0; i < s.video * fps; i++) { await page.evaluate((dt) => window.garage.step(dt), 1 / fps); await grab(); }
    } else for (const t of cell.t) { await page.evaluate((t) => window.garage.seek(t), t); await grab(cell.label ?? (s.timed ? `${t.toFixed(2)} s` : '')); }
    const st = await page.evaluate((ev) => {
      const g = window.garage, r = g.fx.world.root;
      let draws = 0; const inst = {};
      for (const m of r.children) if (m.visible) { draws++; inst[m.name] = m.geometry.isInstancedBufferGeometry ? m.geometry.instanceCount : m.geometry.drawRange.count / 6; }
      const res = { draws, inst, programs: g.renderer.info.programs.filter((p) => p.name?.startsWith('fx-')).length };
      if (ev) { const t0 = performance.now(); for (let i = 0; i < 300; i++) { g.fx.update(1 / 60, g.time); g.fx.lateUpdate(1 / 60, g.time); } res.cpuMs = +((performance.now() - t0) / 300).toFixed(3); }
      return res;
    }, !!s.perf);
    console.log(cell.label ?? out, JSON.stringify(st));
    await page.close();
    }
    if (s.video) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(s.fps ?? 30), '-i', join(tmp, 'f%04d.jpg'), '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '23', '-movflags', '+faststart', out], { stdio: 'inherit' });
    else {
      const vf = [...(s.crop ? [`crop=${s.crop}`] : []), ...(n > 1 ? [`tile=${cols}x${Math.ceil(n / cols)}`] : [])];
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(tmp, 'f%04d.jpg'), ...(vf.length ? ['-vf', vf.join(',')] : []), '-frames:v', '1', '-q:v', '3', out], { stdio: 'inherit' });
    }
    rmSync(tmp, { recursive: true, force: true });
  }
} finally { await browser.close(); server?.kill(); }
process.exit(code);
