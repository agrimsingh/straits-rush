#!/usr/bin/env node
// Record review scenarios from a running greybox build.
//   node tools/handling/review/record.mjs --base http://127.0.0.1:5173 --out out/review [--only wall,bump]
//        [--no-hud] [--verify-only] [--crf 20] [--allow-software]
//        [--pin OTHER_DIR|results.json] [--strict-pin]
// Writes <id>.mp4 (1280x720, 30 fps, H.264), <id>.jpg and results.json. Exits 1 if any check fails.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values: o } = parseArgs({
  options: {
    base: { type: 'string' },
    out: { type: 'string' },
    only: { type: 'string' },
    crf: { type: 'string', default: '20' },
    pin: { type: 'string' },
    'strict-pin': { type: 'boolean' },
    'no-hud': { type: 'boolean' },
    'verify-only': { type: 'boolean' },
    'allow-software': { type: 'boolean' },
  },
});
if (!o.base || !o.out) {
  console.error('usage: record.mjs --base URL --out DIR [--only a,b] [--pin DIR|FILE] [--strict-pin] [--no-hud] [--verify-only] [--crf N] [--allow-software]');
  process.exit(2);
}
// Pins from an earlier run: its output folder, its results.json, or a { id: pin } map.
const pins = {};
if (o.pin) {
  const f = statSync(o.pin).isDirectory() ? join(o.pin, 'results.json') : o.pin;
  const j = JSON.parse(readFileSync(f, 'utf8'));
  if (Array.isArray(j)) for (const r of j) if (r.pin) pins[r.id] = r.pin;
  else Object.assign(pins, j);
}
const out = resolve(o.out);
mkdirSync(out, { recursive: true });
const W = 1280, H = 720, FPS = 30;

const url = new URL(o.base);
if (!url.pathname.endsWith('.html') && !url.searchParams.has('standalone')) url.searchParams.set('standalone', 'greybox');
url.searchParams.set('manual', '1');
url.searchParams.set('mute', '1');
if (o['no-hud']) url.searchParams.set('hud', '0');

const mac = process.platform === 'darwin';
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
const args = mac
  ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--enable-gpu', '--ignore-gpu-blocklist', ...(o['allow-software'] ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];

function encoder(file) {
  const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', [
    '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-',
    '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', o.crf, '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', file,
  ], { stdio: ['pipe', 'ignore', 'inherit'] });
  const closed = new Promise((res, rej) => {
    ff.on('error', rej);
    ff.on('close', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exited ${code}`))));
  });
  closed.catch(() => {});
  ff.stdin.on('error', () => {});
  return {
    async write(buf) {
      if (!ff.stdin.write(buf)) await Promise.race([once(ff.stdin, 'drain'), closed]);
    },
    async end() {
      ff.stdin.end();
      await closed;
    },
    kill: () => ff.kill(),
  };
}

const browser = await chromium.launch({ executablePath: exe, headless: true, args: [...args, '--force-color-profile=srgb', '--disable-gpu-watchdog', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const results = [];
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  let errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url.href, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__greybox?.reviewScenarios, null, { timeout: 120000 });
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
  });
  if (!gpu || (!o['allow-software'] && /swiftshader|llvmpipe|software/i.test(gpu))) throw new Error(`No GPU renderer (${gpu || 'none'}). Pass --allow-software to override.`);
  console.log(`renderer: ${gpu}`);

  const cdp = await page.context().newCDPSession(page);
  const grab = async (quality = 94) => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true })).data, 'base64');
  const known = await page.evaluate(() => window.__greybox.reviewScenarios);
  const ids = o.only ? o.only.split(',').map((s) => s.trim()).filter(Boolean) : known;

  for (const id of ids) {
    errors = [];
    let enc;
    try {
      if (!known.includes(id)) throw new Error(`unknown scenario (known: ${known.join(', ')})`);
      if (o.pin && !pins[id]) console.warn('      no pin for ' + id);
      const { duration, stillAt } = await page.evaluate(([id, pin, strict]) => {
        const r = window.__greybox.installReview(id, pin, strict);
        return { duration: r.duration, stillAt: r.expected.stillAt };
      }, [id, pins[id] ?? null, !!o['strict-pin']]);
      let res;
      if (o['verify-only']) res = await page.evaluate(() => window.__review.run());
      else {
        enc = encoder(join(out, `${id}.mp4`));
        const n = Math.round(duration * FPS);
        const stillFrame = Math.min(n - 1, Math.round(stillAt * FPS));
        let pending = Promise.resolve();
        pending.catch(() => {});
        for (let i = 0; i < n; i++) {
          await page.evaluate((dt) => window.__review.step(dt), 1 / FPS);
          const buf = await grab();
          if (i === stillFrame) writeFileSync(join(out, `${id}.jpg`), await grab(90));
          await pending;
          pending = enc.write(buf);
        }
        await pending;
        await enc.end();
        enc = null;
        res = await page.evaluate(() => window.__review.run());
      }
      if (errors.length) res.ok = false;
      results.push({ ...res, errors });
      const miss = res.checks.filter((c) => c.at === null).map((c) => c.name);
      console.log(`${res.ok ? 'ok  ' : 'FAIL'} ${id} @ ${res.where} (${res.duration}s)${res.pinStatus ? " pin:" + res.pinStatus : ""}${miss.length ? ` missing: ${miss.join(', ')}` : ''}${errors.length ? ` errors: ${errors.join('; ')}` : ''}`);
      if (!res.ok) failed = true;
    } catch (e) {
      enc?.kill();
      failed = true;
      console.error(`FAIL ${id}: ${e.message}`);
      results.push({ id, ok: false, errors: [e.message] });
    }
  }
} finally {
  await browser.close();
}
writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 1));
process.exit(failed ? 1 : 0);
