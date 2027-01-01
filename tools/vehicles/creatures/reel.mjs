// Fixed-camera emote reel from the rig lab.
//   node tools/vehicles/creatures/reel.mjs --url=http://127.0.0.1:5173 --racer=boro --clips='select:0:3,hit:0:1.5' --cam=35,10,2.2,0,0.8,0 --out=out/reel.mp4
// Each clip is name:start:seconds. A clip may end with @az;el;dist;x;y;z to use its own camera.
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const url = arg('url', 'http://127.0.0.1:5173'), out = resolve(arg('out', 'out/reel.mp4'));
const cam = arg('cam', '35,10,2.4,0,0.8,0'), fps = 30;
const [width, height] = arg('size', '1280x720').split('x').map(Number);
mkdirSync(dirname(out), { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'reel-'));
const mac = process.platform === 'darwin';
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, args: mac ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  let n = 0;
  for (const spec of arg('clips', 'select:0:3,win:0:4,hit:0:1.5').split(',')) {
    const [c, own] = spec.split('@');
    const [name, start, len] = c.split(':');
    const view = (own ? own.replaceAll(';', ',') : cam).split(',').map(Number);
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(`${url}/?standalone=garage&manual=1&show=riglab&t=0&racer=${arg('racer', 'mika')}&play=${name}&cam=${view.join(',')}`);
    await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
    await page.evaluate((s) => { for (let i = 0; i < s * 30; i++) window.garage.step(1 / 30); }, Number(start));
    for (let i = 0; i < Number(len) * fps; i++) {
      const d = await page.evaluate(([label, view]) => {
        window.garage.step(1 / 30);
        window.riglab.cam(view); // the studio resets the camera after each step
        const src = window.garage.renderer.domElement, cv = window.__reel ??= Object.assign(document.createElement('canvas'), { width: src.width, height: src.height });
        const g = cv.getContext('2d');
        g.drawImage(src, 0, 0);
        g.font = '600 26px sans-serif'; g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(16, 16, g.measureText(label).width + 24, 42);
        g.fillStyle = '#fff'; g.fillText(label, 28, 46);
        return cv.toDataURL('image/jpeg', 0.92);
      }, [name, view]);
      writeFileSync(join(tmp, `f${String(n++).padStart(4, '0')}.jpg`), Buffer.from(d.split(',')[1], 'base64'));
    }
    await page.close();
  }
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(tmp, 'f%04d.jpg'), '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
  console.log(out);
} finally { await browser.close(); rmSync(tmp, { recursive: true, force: true }); }
