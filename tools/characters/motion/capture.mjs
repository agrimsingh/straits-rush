// Captures motion scenes from ?sandbox=characters-motion.
// node tools/characters/motion/capture.mjs --url http://127.0.0.1:5173 --out out/motion --clips walk-side,idle --stills hip --sheet walk-side --metrics 1
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const list = (k) => arg(k).split(',').filter(Boolean);
const base = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/motion'), secs = Number(arg('secs', '8'));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /crowd|THREE|shader/i.test(m.text()))) console.error('[page]', m.text().slice(0, 1500)); });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await p.goto(`${base}/?sandbox=characters-motion&manual=1&hud=0&water=0&time=15.5&weather=clear${arg('query') ? '&' + arg('query') : ''}`);
  await p.waitForFunction(() => (window.ready && window.__motion) || window.__game?.getState().errors.length, null, { timeout: 120000 });
  console.log(await p.evaluate(() => {
    const g = window.__game; g.setHud(false); for (let i = 0; i < 20; i++) g.step(1 / 30);
    const gl = g.renderer.getContext(); return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
  }));
  const cdp = await p.context().newCDPSession(p);
  const grab = async () => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, optimizeForSpeed: true })).data, 'base64');
  const open = (n) => p.evaluate((n) => { window.__motion.setup(n, n === 'street' ? 1 : 0); window.__game.step(1 / 30); window.__game.step(1 / 30); }, n);

  for (const n of list('stills')) {
    await open(n); await p.evaluate(() => { window.__motion.advance(1); window.__game.step(1 / 30); });
    writeFileSync(join(out, n + '.jpg'), await grab()); console.log('still', n);
  }
  // Contact strip: 8 frames across `span` seconds, centre crop.
  for (const n of list('sheet')) {
    await open(n);
    const span = Number(arg('span', n.startsWith('walk') ? '1.1' : n.startsWith('run') ? '0.7' : '6')), crop = Number(arg('crop', '0.5'));
    const url = await p.evaluate(([span, crop]) => {
      const g = window.__game, src = g.renderer.domElement, sw = src.width * crop, sh = src.height, cols = crop > 0.6 ? 2 : 4, rows = 8 / cols;
      const c = document.createElement('canvas'); c.width = 1600; const w = 1600 / cols, h = (w * sh) / sw; c.height = h * rows;
      const x = c.getContext('2d');
      for (let i = 0; i < 8; i++) {
        g.step(1 / 30);
        x.drawImage(src, (src.width - sw) / 2, 0, sw, sh, (i % cols) * w, Math.floor(i / cols) * h, w - 2, h - 2);
        window.__motion.advance(Math.max(1 / 30, span / 8 - 1 / 30));
      }
      return c.toDataURL('image/jpeg', 0.9);
    }, [span, crop]);
    writeFileSync(join(out, n + '-sheet.jpg'), Buffer.from(url.split(',')[1], 'base64')); console.log('sheet', n);
  }
  // Gait strip: `n` phases of one cycle.
  for (const n of list('cycle')) {
    await open(n);
    const cnt = Number(arg('n', '12')), crop = Number(arg('crop', '0.36'));
    const url = await p.evaluate(([cnt, crop]) => {
      const g = window.__game, src = g.renderer.domElement, sw = src.width * crop, sh = src.height, cols = cnt > 8 ? 6 : 4, rows = Math.ceil(cnt / cols);
      const c = document.createElement('canvas'); c.width = 1800; const w = 1800 / cols, h = (w * sh) / sw; c.height = h * rows;
      const x = c.getContext('2d');
      for (let i = 0; i < cnt; i++) {
        window.__motion.stride(i / cnt); g.render(2); window.__motion.stride(i / cnt); g.render(2);
        x.drawImage(src, (src.width - sw) / 2, 0, sw, sh, (i % cols) * w, Math.floor(i / cols) * h, w - 2, h - 2);
      }
      return c.toDataURL('image/jpeg', 0.9);
    }, [cnt, crop]);
    writeFileSync(join(out, n + '-cycle.jpg'), Buffer.from(url.split(',')[1], 'base64')); console.log('cycle', n);
  }
  // --eval 'name=js' may repeat.
  for (const e of process.argv.flatMap((a, i) => (a === '--eval' ? [process.argv[i + 1]] : []))) {
    const k = e.indexOf('='), r = await p.evaluate(e.slice(k + 1)); if (r !== undefined) console.log(JSON.stringify(r));
    await p.evaluate(() => window.__game.step(1 / 30)); writeFileSync(join(out, e.slice(0, k) + '.jpg'), await grab());
  }
  if (arg('metrics')) {
    const m = await p.evaluate(() => {
      const M = window.__motion, r = { genMs: M.stats().genMs, gpuMB: M.stats().gpuMB };
      for (const s of ['walk-side', 'gaits']) for (const lock of [true, false]) { M.setup(s); r[`${s}-${lock ? 'locked' : 'unlocked'}`] = M.slide(4, lock); }
      return r;
    });
    writeFileSync(join(out, 'slide.json'), JSON.stringify(m, null, 1)); console.log(JSON.stringify(m));
  }
  for (const n of list('clips')) {
    await open(n);
    // Solo views play at half speed so single strides can be read.
    const rate = Number(arg('rate', n.endsWith('-solo') ? '0.5' : '1'));
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-i', '-', '-c:v', 'libx264', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, n + '.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((r) => ff.on('close', r));
    for (let i = 0; i < secs * 30; i++) {
      await p.evaluate((dt) => window.__game.step(dt), rate / 30);
      ff.stdin.write(await grab());
    }
    ff.stdin.end(); await done; console.log('clip', n);
  }
} finally { await browser.close(); }
