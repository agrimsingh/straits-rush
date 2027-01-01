// Captures Lumi in the rig lab.
//   node tools/vehicles/lumi/capture.mjs --shots='drive@1|30;10;3;0;0.8;0,glide@1.5' --out=out/a.jpg [--cols=3] [--labels]
//   node tools/vehicles/lumi/capture.mjs --reel --out=out/reel.mp4
//   node tools/vehicles/lumi/capture.mjs --eval=probe.js
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const flag = (k) => process.argv.includes(`--${k}`);
const reel = flag('reel'), fps = Number(arg('fps', 30));
const out = resolve(arg('out', reel ? 'out/lumi.mp4' : 'out/lumi.jpg'));
const [W, H] = arg('size', reel ? '1280x720' : '640x480').split('x').map(Number);
const shots = arg('shots', 'drive@1').split(',');
const cols = Number(arg('cols', Math.min(3, shots.length)));
mkdirSync(dirname(out), { recursive: true });

let url = arg('url'), server;
if (!url) {
  const port = 5300 + Math.floor(Math.random() * 400); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const tmp = mkdtempSync(join(tmpdir(), 'lumi-'));
const save = (file, d) => writeFileSync(file, Buffer.from(d.split(',')[1], 'base64'));
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text()); code = 1; } });
  await page.goto(`${url}/?standalone=garage&manual=1&show=riglab&t=0&racer=lumi&kart=${arg('kart', 'quayside')}&lod=${arg('lod', 0)}&${arg('q', '')}`);
  await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 120000 });
  if (!(await page.evaluate(() => !!window.ready))) throw new Error(await page.evaluate(() => document.getElementById('ui').textContent));

  if (arg('eval')) console.log(await page.evaluate(readFileSync(arg('eval'), 'utf8')));
  else if (reel) {
    const total = await page.evaluate(() => {
      const lab = window.riglab, v = lab.vehicle, d = v.drive, i = d.input;
      lab.play('idle', 0);
      const base = { ...i };
      // [start, clip, camera az, el, dist, y]
      const plan = [[0, 'select', 25, 10, 3.3, 0.85], [2.6, 'drift', 25, 10, 3.3, 0.85], [3.6, 'hit', 25, 10, 3.3, 0.85],
        [5.0, 'glide', 30, 6, 4.4, 0.9], [7.4, 'win', 20, 10, 3.6, 0.92]];
      let clock = 0, cur = -1;
      window.lumiStep = (dt) => {
        const prev = clock; clock += dt;
        let k = 0; while (k + 1 < plan.length && clock >= plan[k + 1][0]) k++;
        const [t0, clip, az, el, dist, y] = plan[k], t = clock - t0, p = k !== cur ? -1 : prev - t0; cur = k;
        const at = (x) => p < x && t >= x;
        Object.assign(i, base);
        i.speed = clip === 'select' ? 0 : clip === 'win' ? 10 : 22; i.throttle = clip === 'select' ? 0 : 1;
        if (clip === 'drive') { i.steer = 0.7 * Math.sin(t * 4); i.yawRate = i.steer; }
        if (clip.startsWith('drift')) { const s = clip === 'drift' ? 1 : -1; Object.assign(i, { drifting: true, driftDir: s, driftLevel: 3, steer: 0.6 * s, yawRate: 0.9 * s }); }
        if (clip === 'glide') { i.airborne = true; i.mode = 'glide'; i.steer = 0.6 * Math.sin(t * 2); }
        if (at(0.1) && ['select', 'hit', 'cheer', 'win'].includes(clip)) { d.trigger('none'); d.trigger(clip); }
        v.step(dt);
        lab.cam([az, el, dist, 0, y, 0.05]);
        return window.garage.renderer.domElement.toDataURL('image/jpeg', 0.92);
      };
      return 10;
    });
    for (let f = 0; f < total * fps; f++) save(join(tmp, `f${String(f).padStart(4, '0')}.jpg`), await page.evaluate((dt) => window.lumiStep(dt), 1 / fps));
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(tmp, 'f%04d.jpg'), '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
    console.log(out);
  } else {
    save(out, await page.evaluate(({ shots, cols, W, H, cam, labels }) => {
      const sheet = document.createElement('canvas'); sheet.width = W * cols; sheet.height = H * Math.ceil(shots.length / cols);
      const g = sheet.getContext('2d'); g.fillStyle = '#222'; g.fillRect(0, 0, sheet.width, sheet.height);
      shots.forEach((sh, n) => {
        const [c, own] = sh.split('|'); const [clip, t] = c.split('@');
        window.riglab.cam((own ? own.replaceAll(';', ',') : cam).split(',').map(Number));
        window.riglab.play(clip, Number(t ?? 1));
        // Hold blinks off for stills.
        const m = window.riglab.vehicle.racer.rig.root.userData.lumi;
        if (m.blinkT < 0.3) { m.blinkT = 1; window.riglab.vehicle.step(0); window.riglab.cam((own ? own.replaceAll(';', ',') : cam).split(',').map(Number)); }
        const x = (n % cols) * W, y = Math.floor(n / cols) * H;
        g.drawImage(window.garage.renderer.domElement, x, y);
        if (!labels) return;
        g.font = `600 ${Math.round(H / 22)}px sans-serif`;
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x + 6, y + 6, g.measureText(c).width + 12, H / 14);
        g.fillStyle = '#fff'; g.fillText(c, x + 12, y + 8 + H / 22);
      });
      return sheet.toDataURL('image/jpeg', 0.92);
    }, { shots, cols, W, H, cam: arg('cam', '30,10,3.0,0,0.8,0'), labels: flag('labels') }));
    console.log(out);
  }
} finally { await browser.close(); server?.kill(); rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
