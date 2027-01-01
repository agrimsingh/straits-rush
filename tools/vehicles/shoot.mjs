// Capture studio stills or a clip.
//   node tools/vehicles/shoot.mjs --query='racer=nadia&kart=quayside' --views=front34,rear34,side,chase --out=out/sheet.jpg
//   node tools/vehicles/shoot.mjs --query='fx=drift' --times=1,2,3,4.6 --cols=2 --out=out/fx.jpg
//   node tools/vehicles/shoot.mjs --query='scenario=drift' --video=6 --out=out/clip.mp4
// Several views or times are tiled into one contact sheet.
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const query = arg('query', '');
const out = resolve(arg('out', 'out/shot.jpg'));
const views = arg('views')?.split(',') ?? [null];
const times = arg('times')?.split(',').map(Number) ?? [null];
const video = Number(arg('video', 0));
const n = views.length * times.length;
const cols = Number(arg('cols', n > 1 ? 2 : 1));
const [W, H] = arg('size', n > 1 ? '800x500' : video ? '1280x720' : '1600x900').split('x').map(Number);
const fps = Number(arg('fps', 30));
mkdirSync(dirname(out), { recursive: true });
let url = arg('url'), server;
if (!url) spawnSync(process.execPath, ['scripts/sync-assets.mjs'], { stdio: 'inherit' });
if (!url) {
  const port = 5300 + Math.floor(Math.random() * 400); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--bypass-lock'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const mac = process.platform === 'darwin';
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: mac ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const tmp = mkdtempSync(join(tmpdir(), 'shoot-'));
let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text()); code = 1; } });
  const extra = times[0] !== null ? `&t=${times[0]}` : '';
  await page.goto(`${url}/?standalone=garage&manual=1&${query}${extra}`);
  await page.waitForFunction(() => window.ready || document.getElementById('ui').textContent, null, { timeout: 240000 });
  if (!(await page.evaluate(() => !!window.ready))) throw new Error(await page.evaluate(() => document.getElementById('ui').textContent));
  const png = out.endsWith('.png');
  const grab = async (file) => {
    const d = await page.evaluate((t) => window.garage.renderer.domElement.toDataURL(t, 0.92), png ? 'image/png' : 'image/jpeg');
    writeFileSync(file, Buffer.from(d.split(',')[1], 'base64'));
  };
  if (video) {
    if (views[0]) await page.evaluate((v) => window.garage.setView(v), views[0]);
    const turn = Number(arg('orbit', 0));
    for (let i = 0; i < video * fps; i++) {
      await page.evaluate(([dt, o]) => { window.garage.step(dt); if (o) window.garage.orbit(o); }, [1 / fps, turn / fps]);
      await grab(join(tmp, `f${String(i).padStart(4, '0')}.jpg`));
    }
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(tmp, 'f%04d.jpg'), '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', out], { stdio: 'inherit' });
  } else if (n === 1) {
    if (views[0]) await page.evaluate((v) => window.garage.setView(v), views[0]);
    await grab(out);
  } else {
    let i = 0;
    for (const t of times) for (const v of views) {
      await page.evaluate(([t, v]) => { if (t !== null) window.garage.seek(t); if (v) window.garage.setView(v); }, [t, v]);
      await grab(join(tmp, `f${String(i++).padStart(3, '0')}.${png ? 'png' : 'jpg'}`));
    }
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(tmp, `f%03d.${png ? 'png' : 'jpg'}`), '-vf', `tile=${cols}x${Math.ceil(n / cols)}`, '-frames:v', '1', ...(png ? [] : ['-q:v', '3']), out], { stdio: 'inherit' });
  }
  console.log(out, JSON.stringify(await page.evaluate(() => window.garage.stats())));
} finally { await browser.close(); server?.kill(); rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
