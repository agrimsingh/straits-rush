// node tools/characters/avatar/capture.mjs --url http://127.0.0.1:5173 --q 'sandbox=characters-avatar' --plan plan.json --out out/
// plan: [{ name, js, clip: seconds, each: 'js using t' , eval: 'js returning json' }]
// --pair also writes before/ (avatar hidden, same camera) beside after/.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/avatar');
const [w, h] = arg('size', '1280x720').split('x').map(Number);
const plan = JSON.parse(readFileSync(arg('plan'), 'utf8'));
const pair = process.argv.includes('--pair');
const A = pair ? join(out, 'after') : out, Bf = join(out, 'before');
mkdirSync(A, { recursive: true }); if (pair) mkdirSync(Bf, { recursive: true });
const hide = (p, on) => p.evaluate((on) => { window.__avatar.avatar.object.visible = !on; window.__game.render(2); }, on);
const enc = (dir, file) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${dir}/%04d.jpg`, '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file]);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
try {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  p.on('console', (m) => { if (m.type() === 'error' || /avatar/.test(m.text())) console.error('[page]', m.text().slice(0, 1500)); });
  await p.goto(`${base}/?hud=0&manual=1&${arg('q', 'sandbox=characters-avatar')}`);
  await p.waitForFunction(() => window.__game, null, { timeout: 180000 });
  await p.evaluate(async () => { await window.__game.ready; await window.__game.settle(); });
  const res = {};
  for (const s of plan) {
    if (s.js) await p.evaluate(`(async()=>{${s.js}})()`);
    if (s.eval) { res[s.name] = await p.evaluate(`(async()=>{${s.eval}})()`); console.log(s.name, JSON.stringify(res[s.name])); continue; }
    if (s.clip) {
      const dir = `/tmp/avcap-${s.name}`, bdir = dir + '-b';
      for (const d of [dir, bdir]) { rmSync(d, { recursive: true, force: true }); mkdirSync(d); }
      for (let i = 0; i < s.clip * 30; i++) {
        const n = `${String(i).padStart(4, '0')}.jpg`;
        await p.evaluate(`((t)=>{${s.each ?? ''}; __game.step(1/30)})(${i / 30})`);
        await p.screenshot({ path: `${dir}/${n}`, quality: 90 });
        if (pair) { await hide(p, true); await p.screenshot({ path: `${bdir}/${n}`, quality: 85 }); await hide(p, false); }
      }
      enc(dir, join(A, s.name + '.mp4')); if (pair) enc(bdir, join(Bf, s.name + '.mp4'));
    } else {
      await p.evaluate(() => window.__game.render(6));
      await p.screenshot({ path: join(A, s.name + '.jpg'), quality: 90 });
      if (pair) { await hide(p, true); await p.evaluate(() => window.__game.render(6)); await p.screenshot({ path: join(Bf, s.name + '.jpg'), quality: 90 }); await hide(p, false); }
    }
    console.log('done', s.name);
  }
  if (Object.keys(res).length) writeFileSync(join(out, 'eval.json'), JSON.stringify(res, null, 1));
} finally { await browser.close(); }
