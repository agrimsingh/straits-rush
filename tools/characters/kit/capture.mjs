// node tools/characters/kit/capture.mjs --out DIR [--before] [--only a,b] [--clip name] [--q extra]
import { chromium } from 'playwright-core';
import { mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const out = arg('out', 'out/kit'), only = arg('only')?.split(','), clip = arg('clip');
const q = `sandbox=characters-kit&manual=1&hud=0&lock=1&water=0&time=15.5&weather=clear${process.argv.includes('--before') ? '&before=1' : ''}&${arg('q', '')}`;
mkdirSync(out, { recursive: true });

const four = (o = {}) => [0, 1, 2, 3].map((i) => ({ who: i, x: (i - 1.5) * 0.85, turn: [0.3, 0.15, -0.15, -0.3][i], slot: [0, 1, 0, 5][i], u: 0.2 + i * 0.17, ...o }));
const S = {};
for (let i = 0; i < 4; i++) {
  S[`face-${i + 1}`] = (s) => [[{ who: i, turn: 0.35, slot: 5, u: 0.1 }], [0, 1.6 * s(i), 1.3, 0, 1.56 * s(i), 0, 16]];
  S[`upper-${i + 1}`] = (s) => [[{ who: i, turn: -0.4, slot: 0, u: 0.3 }], [0, 1.4 * s(i), 2.2, 0, 1.3 * s(i), 0, 24]];
  S[`full-${i + 1}`] = (s) => [[{ who: i, turn: 0.4, slot: [0, 1, 0, 5][i], u: 0.4 }], [0, 1.2, 4.2, 0, 0.9 * s(i), 0, 30]];
}
S.group = () => [four(), [0, 1.4, 4.6, 0, 0.95, 0, 32]];
S.back = () => [four({ turn: 2.6 }), [0, 1.4, 4.6, 0, 0.95, 0, 32]];
S.mid = () => [four({ lod: 'mid' }), [2, 1.7, 14, 0, 1.0, 0, 40]];
S['mid-near'] = () => [four({ lod: 'near' }), [0, 1.4, 4.6, 0, 0.95, 0, 32]];
S['mid-lod'] = () => [four({ lod: 'mid' }), [0, 1.4, 4.6, 0, 0.95, 0, 32]];
S.walk = () => [four({ clip: 'walk', turn: 0.9 }), [0, 1.4, 4.8, 0, 0.95, 0, 32]];
S.sit = () => [four({ clip: 'sit', turn: 0.7 }).map((p, i) => ({ ...p, x: (i - 1.5) * 1.0, slot: 0 })), [0, 1.3, 4.8, 0, 0.7, 0, 32]];
S.cheer = () => [four({ clip: 'cheer', u: 0.3 }).map((p, i) => ({ ...p, x: (i - 1.5) * 1.0 })), [0, 1.4, 5.2, 0, 1.1, 0, 34]];
S.crowd = (_, n) => [Array.from({ length: Math.min(n, 24) }, (_, i) => ({ who: i, x: ((i % 8) - 3.5) * 0.8 + (Math.floor(i / 8) % 2) * 0.4, z: -Math.floor(i / 8) * 1.1 + 1, turn: Math.sin(i * 7) * 0.5, slot: [0, 1, 5, 3, 9][i % 5], u: (i * 0.37) % 1, lod: i < 8 ? 'hero' : 'near' })), [0, 2.2, 7.5, 0, 1.0, 0, 36]];

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
const [w, h] = (arg('size', clip ? '1280x720' : '1280x720')).split('x').map(Number);
const page = await browser.newPage({ viewport: { width: w, height: h } });
page.on('console', (m) => { if (m.type() === 'error') console.error('[page]', m.text().slice(0, 1500)); });
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
await page.goto(`http://127.0.0.1:${arg('port', 5173)}/?${q}`);
await page.waitForFunction(() => (window.ready && window.__kit) || window.__game?.getState().errors.length, null, { timeout: 120000 });
const scales = await page.evaluate(() => { const g = window.__game; if (g.getState().errors.length) console.error(JSON.stringify(g.getState().errors)); g.setHud(false); return window.__kit.set.characters.map((_, i) => window.__kit.scale(i)); });
const show = async ([list, cam]) => page.evaluate(async ([l, c]) => { await window.__kit.show(l, c); for (let i = 0; i < 4; i++) window.__game.step(1 / 30); window.__game.render(6); }, [list, cam]);

if (clip) {
  const dir = `/tmp/kitclip-${Date.now()}`; mkdirSync(dir);
  const list = [0, 1, 2, 3].map((i) => ({ who: i, x: -4.2 - i * 1.1 + (i % 2) * 0.3, z: i % 2 ? -0.9 : 0.2, turn: Math.PI / 2, clip: 'walk', speed: 1.25, u: i * 0.27 }));
  await show([list, [0, 1.4, 5.5, 0, 0.95, 0, 34]]);
  const n = Number(arg('sec', 8)) * 30;
  for (let f = 0; f < n; f++) {
    await page.evaluate((t) => { const a = -0.5 + t * 0.12; window.__kit.view([Math.sin(a) * 5.5 - 1 + t * 0.3, 1.4, Math.cos(a) * 5.5, -1 + t * 0.3, 0.95, 0, 34]); window.__game.step(1 / 30); }, f / 30);
    await page.screenshot({ path: `${dir}/${String(f).padStart(4, '0')}.jpg`, quality: 92 });
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${dir}/%04d.jpg`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', join(out, `${clip}.mp4`)]);
  rmSync(dir, { recursive: true });
} else {
  for (const [k, f] of Object.entries(S)) {
    if (only ? !only.some((o) => k === o || (o.endsWith('*') && k.startsWith(o.slice(0, -1)))) : ['mid-near', 'mid-lod', 'crowd'].includes(k)) continue;
    await show(f((i) => scales[i], scales.length));
    await page.screenshot({ path: join(out, `${k}.jpg`), quality: 90 });
  }
}
await browser.close();
