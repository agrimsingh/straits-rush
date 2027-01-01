// Captures for the crowd people sandbox.
// node src/world/crowds/people/capture.mjs --url http://127.0.0.1:5173 --out out/people [--only name,name] [--shot 'name=query']
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/people');
const only = arg('only', '') ? arg('only').split(',') : null;
const day = 'time=15.5&weather=clear';

const STILLS = {
  lineup: `${day}&layout=lineup`,
  'lineup-close': `${day}&layout=lineup&cam=close`,
  'lineup-random': `${day}&layout=lineup&rand=1&n=12`,
  street: `${day}&layout=street`,
  styles: `${day}&layout=styles&cam=left`,
  night: 'time=21&weather=clear&layout=street&style=nightlife',
  rain: 'time=15&weather=rain&layout=street',
  indoor: `${day}&layout=room`,
  stand: 'time=20&weather=clear&layout=stand',
  'stand-day': 'time=15&weather=clear&layout=stand&cam=near',
  stress: `${day}&layout=stress&n=600`,
};
const CLIPV = {
  'walk-side': [`${day}&layout=motion&cam=side`, 7],
  'street-move': [`${day}&layout=street&n=150&drift=1`, 8],
  'idle-move': [`${day}&layout=idle`, 10],
  'idle-15m': [`${day}&layout=idle&cam=mid`, 8],
  'walk-15m': [`${day}&layout=motion&cam=mid`, 7],
  'stand-pass': ['time=15&weather=clear&layout=stand&cam=pass&pan=4.5', 8],
};

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
async function open(q, w = 1600, h = 900) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /crowd|THREE|shader/i.test(m.text()))) console.error('[page]', m.text().slice(0, 3000)); });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await p.goto(`${base}/?sandbox=crowds-people&manual=1&hud=0&lock=1&water=0&${q}`);
  await p.waitForFunction(() => window.ready && window.__crowdPeople || window.__game?.getState().errors.length, null, { timeout: 90000 });
  await p.evaluate(() => { const g = window.__game; if (g.getState().errors.length) console.error(g.getState().errors); g.setHud(false); for (let i = 0; i < 20; i++) g.step(1 / 30); });
  return p;
}
const metrics = {};
const want = (n) => !only || only.includes(n);
try {
  mkdirSync(join(out, 'shots'), { recursive: true }); mkdirSync(join(out, 'clips'), { recursive: true });
  const adhoc = process.argv.flatMap((a, i) => (a === '--shot' ? [process.argv[i + 1]] : []));
  if (adhoc.length) {
    for (const s of adhoc) {
      const k = s.indexOf('='); const n = s.slice(0, k);
      const p = await open(s.slice(k + 1));
      const ev = arg('eval'); // applies to every shot
      console.log(n, JSON.stringify(await p.evaluate((e) => (e ? eval(e) : window.__crowdPeople.stats()), ev)));
      await p.screenshot({ path: join(out, `${n}.jpg`), quality: 88 });
      await p.close();
    }
  } else {
    for (const [n, q] of Object.entries(STILLS)) {
      if (!want(n)) continue;
      const p = await open(q);
      metrics[n] = await p.evaluate(() => window.__crowdPeople.stats());
      await p.screenshot({ path: join(out, 'shots', `${n}.jpg`), quality: 90 });
      await p.close(); console.log('shot', n, JSON.stringify(metrics[n]));
    }
    if (want('poses')) {
      const clips = ['stand', 'walk', 'run', 'stairsUp', 'stairsDown', 'ride', 'queue', 'wait', 'phone', 'photo', 'selfie', 'look', 'lean', 'talk', 'work', 'cheer', 'clap', 'pray', 'browse', 'hold', 'sit', 'eat', 'drink', 'drinkStand', 'sitphone', 'kneel', 'sidestep', 'sitCheer', 'watch'];
      const p = await open(`${day}&layout=single`, 600, 600);
      await p.evaluate(async (clips) => {
        const sheet = document.createElement('canvas'); sheet.width = 1600; sheet.height = 900;
        const c = sheet.getContext('2d'); c.fillStyle = '#222'; c.fillRect(0, 0, 1600, 900);
        const cols = 10, h = 300, w = 1600 / cols;
        clips.forEach((cl, i) => {
          const P = window.__crowdPeople, g = window.__game;
          P.pose(cl);
          g.render(3);
          const src = g.renderer.domElement; g.render(1);
          const sw = src.height * (w / h);
          c.drawImage(src, (src.width - sw) / 2, 0, sw, src.height, (i % cols) * w, Math.floor(i / cols) * h, w - 1, h - 1);
          c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect((i % cols) * w, Math.floor(i / cols) * h + h - 22, w, 21);
          c.fillStyle = '#fff'; c.font = '14px sans-serif'; c.fillText(cl, (i % cols) * w + 6, Math.floor(i / cols) * h + h - 7);
        });
        window.__sheet = sheet.toDataURL('image/jpeg', 0.9);
      }, clips);
      const url = await p.evaluate(() => window.__sheet);
      writeFileSync(join(out, 'shots', 'poses.jpg'), Buffer.from(url.split(',')[1], 'base64'));
      await p.close(); console.log('shot poses');
    }
    if (want('faces')) {
      const p = await open(`${day}&layout=single`, 400, 300);
      const url = await p.evaluate(() => {
        const sheet = document.createElement('canvas'); sheet.width = 1600; sheet.height = 900;
        const c = sheet.getContext('2d'), g = window.__game, names = ['Short crop', 'Side part', 'Longer men', 'Bob', 'Long straight', 'Long wavy', 'Ponytail', 'Bun', 'Grey bob', 'Grey side part', 'Tudung', 'Tudung'];
        names.forEach((n, i) => {
          window.__crowdPeople.face(i, i % 2 ? -0.4 : 0.4); g.render(3);
          const x = (i % 4) * 400, y = Math.floor(i / 4) * 300;
          c.drawImage(g.renderer.domElement, x, y, 399, 299);
          c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x, y + 276, 399, 23); c.fillStyle = '#fff'; c.font = '15px sans-serif'; c.fillText(n, x + 8, y + 293);
        });
        return sheet.toDataURL('image/jpeg', 0.92);
      });
      writeFileSync(join(out, 'shots', 'faces.jpg'), Buffer.from(url.split(',')[1], 'base64'));
      await p.close(); console.log('shot faces');
    }
    if (want('metrics')) {
      let p = await open(`${day}&layout=stress&n=600`, 1280, 720);
      metrics.stressBench = await p.evaluate(() => window.__crowdPeople.bench());
      await p.evaluate(() => window.__crowdPeople.view('eye'));
      metrics.stressBenchEye = await p.evaluate(() => window.__crowdPeople.bench());
      metrics.renderer = await p.evaluate(() => { const gl = window.__game.renderer.getContext(); return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); });
      await p.close();
      p = await open(`${day}&layout=motion`, 640, 360);
      metrics.footSlide = await p.evaluate(() => window.__crowdPeople.measureSlide());
      metrics.transitionDriftMmPerFrame = await p.evaluate(() => ({ unlocked: window.__crowdPeople.measureTransitions(false), locked: window.__crowdPeople.measureTransitions(true) }));
      await p.close();
      p = await open('time=15&weather=clear&layout=stand&n=1100', 1280, 720);
      metrics.standBench = await p.evaluate(() => window.__crowdPeople.bench());
      await p.close();
      console.log(JSON.stringify(metrics, null, 1));
      writeFileSync(join(out, 'metrics.json'), JSON.stringify(metrics, null, 1));
    }
    for (const [n, [q, sec]] of Object.entries(CLIPV)) {
      if (!want(n)) continue;
      const p = await open(q, 1280, 720);
      const dir = join(tmpdir(), 'cp-' + n); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
      for (let i = 0; i < sec * 30; i++) {
        await p.evaluate(() => window.__game.step(1 / 30));
        await p.screenshot({ path: join(dir, `${String(i).padStart(4, '0')}.jpg`), quality: 92 });
      }
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', join(dir, '%04d.jpg'), '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, 'clips', `${n}.mp4`)]);
      rmSync(dir, { recursive: true, force: true });
      await p.close(); console.log('clip', n);
    }
  }
} finally { await browser.close(); }
