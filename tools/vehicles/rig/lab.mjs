// Capture a labelled sheet of clips or a motion reel from the rig lab exhibit.
//   node tools/vehicles/rig/lab.mjs --racer=nadia --shots='left@1,cheer@0.8' --out=out/s.jpg [--cam=30,10,3,0,0.8,0] [--size=480x360] [--cols=4]
//   shots may carry their own camera: 'idle@1|90;5;2;0;0.8;0'
//   node tools/vehicles/rig/lab.mjs --racer=nadia --video=15 --out=out/reel.mp4
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const racer = arg('racer', 'nadia'), kart = arg('kart', '');
const out = resolve(arg('out', 'out/lab.jpg'));
const video = Number(arg('video', 0)), fps = Number(arg('fps', 30));
const shots = (arg('shots', 'idle@1')).split(',');
const cols = Number(arg('cols', Math.min(4, shots.length)));
const [W, H] = arg('size', video ? '1280x720' : '480x360').split('x').map(Number);
const cam = arg('cam', '30,10,3.0,0,0.78,0');
mkdirSync(dirname(out), { recursive: true });
let url = arg('url'), server;
if (!url) {
  const port = 5300 + Math.floor(Math.random() * 400); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const tmp = mkdtempSync(join(tmpdir(), 'lab-'));
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text()); code = 1; } });
  await page.goto(`${url}/?standalone=garage&manual=1&show=riglab&t=0&racer=${racer}&kart=${kart}&cam=${cam}&lod=${arg('lod', 0)}${video ? '&seq=1' : ''}&${arg('q', '')}`);
  await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 120000 });
  if (!(await page.evaluate(() => !!window.ready))) throw new Error(await page.evaluate(() => document.getElementById('ui').textContent));
  const save = (file, d) => writeFileSync(file, Buffer.from(d.split(',')[1], 'base64'));
  if (video) {
    for (let i = 0; i < video * fps; i++) save(join(tmp, `f${String(i).padStart(4, '0')}.jpg`), await page.evaluate((dt) => { window.garage.step(dt); return window.garage.renderer.domElement.toDataURL('image/jpeg', 0.92); }, 1 / fps));
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(tmp, 'f%04d.jpg'), '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
  } else {
    save(out, await page.evaluate(({ shots, cols, W, H, cam }) => {
      const sheet = document.createElement('canvas'); sheet.width = W * cols; sheet.height = H * Math.ceil(shots.length / cols);
      const g = sheet.getContext('2d'); g.fillStyle = '#222'; g.fillRect(0, 0, sheet.width, sheet.height);
      shots.forEach((sh, i) => {
        const [c, own] = sh.split('|'); const [clip, t] = c.split('@');
        window.riglab.cam((own ? own.replaceAll(';', ',') : cam).split(',').map(Number));
        window.riglab.play(clip, Number(t ?? 1));
        const x = (i % cols) * W, y = Math.floor(i / cols) * H;
        g.drawImage(window.garage.renderer.domElement, x, y);
        g.font = `600 ${Math.round(H / 22)}px sans-serif`; const w = g.measureText(c).width;
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x + 6, y + 6, w + 12, H / 14);
        g.fillStyle = '#fff'; g.fillText(c, x + 12, y + 8 + H / 22);
      });
      return sheet.toDataURL('image/jpeg', 0.9);
    }, { shots, cols, W, H, cam }));
  }
  console.log(out);
} finally { await browser.close(); server?.kill(); rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
