#!/usr/bin/env node
// Review captures of a character set in engine lighting.
//
// node tools/characters/common/capture.mjs --set cast --out out/cast [options]
//   --from DIR        copy this folder to public/__cursor/assets/characters/<set>/ first
//   --chars a,b       characters to shoot (default: first --max, 4)
//   --views list      face,front,profile,bust,body,side,back,lineup,mid,poses,walk (default face,bust,body,side,back,lineup,mid,walk)
//   --light list      day,night,indoor,rain,golden (default day)
//   --before          also shoot the old crowd figures into <out>/before and the set into <out>/after
//   --lod L  --clip C  --query 'k=v'  --size 1600x900  --seconds 8  --url http://127.0.0.1:5173
//   --pairs FILE      matched cameras (see pairs.mjs): writes pairs/<name>.jpg, matched.txt and pair-stats.json
//   --match FILE      matched.txt-style lines or JSON { "<file or view or light>": "/abs/photo.jpg" } pairing the standard views
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { installSignals } from '../../../scripts/qa/lib/common.mjs';
import { composePair, readPairs } from './pairs.mjs';
import { isMac, isSoftware, launchBrowser, serveDev } from '../../../scripts/qa/lib/browser.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.findIndex((a) => a === `--${k}` || a.startsWith(`--${k}=`)); if (i < 0) return d; const a = argv[i]; if (a.includes('=')) return a.slice(a.indexOf('=') + 1); const n = argv[i + 1]; return n === undefined || n.startsWith('--') ? true : n; };
if (arg('help') || !arg('set')) { console.log('usage: node tools/characters/common/capture.mjs --set NAME --out DIR [--from DIR] [--chars a,b] [--max 4] [--views face,bust,body,side,back,lineup,mid,poses,walk] [--light day,night,indoor,rain] [--before] [--lod near] [--clip talk] [--query k=v] [--seconds 8] [--url URL] [--pairs FILE] [--match FILE]'); process.exit(arg('help') ? 0 : 1); }

const set = arg('set'), out = resolve(arg('out', `out/characters-${set}`));
const pairs = arg('pairs') ? readPairs(arg('pairs')) : [];
const views = String(arg('views', pairs.length ? '' : 'face,bust,body,side,back,lineup,mid,walk')).split(',').filter(Boolean);
const match = {};
if (arg('match')) {
  const t = readFileSync(arg('match'), 'utf8').trim();
  if (t.startsWith('{')) Object.assign(match, JSON.parse(t));
  else for (const l of t.split('\n')) { const m = /^(\S+)\s+(.+)$/.exec(l.trim()); if (m) match[m[1]] = m[2]; }
}
const matched = [], pairStats = {};
let comp = null;
const pair = async (name, photo, jpg, o) => {
  comp ??= await browser.newPage();
  const r = await composePair(comp, photo, jpg, { name, ...o });
  mkdirSync(join(out, 'pairs'), { recursive: true });
  writeFileSync(join(out, 'pairs', `${name}.jpg`), r.jpg); pairStats[name] = r.stats;
  console.log(join(out, 'pairs', `${name}.jpg`), JSON.stringify(r.stats));
};
const lights = String(arg('light', 'day')).split(',');
const [W, H] = String(arg('size', '1600x900')).split('x').map(Number);
const seconds = Number(arg('seconds', 8)), before = !!arg('before'), clip = arg('clip', '');
const chars0 = () => (arg('chars') ? String(arg('chars')).split(',')[0] : undefined);
const LIGHT = { day: 'time=15.5&weather=clear', overcast: 'time=13&weather=overcast', shade: 'time=15.5&weather=clear&sun=2.6', golden: 'time=18.3&weather=clear', night: 'time=21&weather=clear', indoor: 'time=15.5&weather=clear&light=indoor', rain: 'time=15&weather=rain' };
const POSES = ['stand', 'walk', 'run', 'phone', 'talk', 'cheer', 'sit', 'eat', 'drinkStand', 'photo'];

installSignals();
const root = resolve('.');
if (arg('from')) { const dst = join(root, 'public/__cursor/assets/characters', set); rmSync(dst, { recursive: true, force: true }); cpSync(resolve(arg('from')), dst, { recursive: true }); }
if (!arg('url') && !existsSync(join(root, 'public/__cursor/assets/characters', set, 'set.json')) && !existsSync(join(root, `public/__cursor/assets/characters/${set}.pack.bin`))) { console.error(`no set at public/__cursor/assets/characters/${set}/set.json (pass --from DIR)`); process.exit(1); }

const server = arg('url') ? { url: arg('url'), close() {} } : await serveDev(root);
const browser = await launchBrowser(root, { args: ['--disable-gpu-watchdog'] });
const metrics = {};
let failed = false;

async function open(light, w, h, extra, name = set) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || /\[characters\]|Shader Error/.test(t)) { if (!/404|Failed to load resource/.test(t)) console.error('[page]', t.slice(0, 4000)); if (/Shader Error/.test(t)) failed = true; } });
  p.on('pageerror', (e) => { console.error('[pageerror]', e.message); failed = true; });
  const q = [`sandbox=characters&set=${name}&manual=1&hud=0&water=0&view=body`, LIGHT[light] ?? LIGHT.day, arg('lod') && `lod=${arg('lod')}`, arg('query'), extra].filter(Boolean).join('&');
  await p.goto(`${server.url}/?${q}`);
  await p.waitForFunction(() => (window.ready && window.__charPreview) || window.__game?.getState().errors.length, null, { timeout: 180000 });
  const info = await p.evaluate(() => {
    const g = window.__game, e = g.getState().errors;
    if (e.length) return { error: JSON.stringify(e) };
    if (window.__charPreview.error) return { error: window.__charPreview.error };
    g.setHud(false); for (let i = 0; i < 10; i++) g.step(1 / 30);
    const gl = g.renderer.getContext();
    return { chars: window.__charPreview.chars, gl: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) };
  });
  if (info.error) throw new Error(info.error);
  if (isMac && isSoftware(info.gl)) throw new Error(`software renderer: ${info.gl}`);
  return { p, ...info };
}
const show = (p, o) => p.evaluate((o) => { window.__charPreview.show(o); for (let i = 0; i < 4; i++) window.__game.step(0); return window.__charPreview.stats(); }, o);

try {
  const sides = before ? [[true, join(out, 'before')], [false, join(out, 'after')]] : [[false, out]];
  for (const [, d] of sides) mkdirSync(d, { recursive: true });
  for (const light of lights) {
    const sfx = lights.length > 1 || light !== 'day' ? `-${light}` : '';
    const stills = views.filter((v) => v !== 'walk');
    let chars = arg('chars') ? String(arg('chars')).split(',') : null;
    if (stills.length) {
      const { p, chars: all, gl } = await open(light, W, H);
      metrics.renderer = gl;
      chars ??= all.slice(0, Number(arg('max', 4)));
      for (const v of stills) {
        const group = v === 'lineup' || v === 'mid';
        for (const c of group ? [chars[0]] : chars) for (const [old, dir] of sides) {
          const name = `${group ? v : `${c}-${v}`}${sfx}.jpg`;
          if (v === 'poses') {
            const url = await p.evaluate(({ c, old, POSES }) => {
              const s = document.createElement('canvas'); s.width = 1600; s.height = 900; const x = s.getContext('2d'), g = window.__game;
              POSES.forEach((cl, i) => {
                window.__charPreview.show({ char: c, view: 'body', clip: cl, old, turn: 0.6, cam: [0, 1.2, 4.6, 0, 0.95, 0, 30] }); g.render(2);
                const src = g.renderer.domElement, w = 320, h = 450, sw = src.height * (w / h), X = (i % 5) * w, Y = Math.floor(i / 5) * h;
                x.drawImage(src, (src.width - sw) / 2, 0, sw, src.height, X, Y, w - 1, h - 1);
                x.fillStyle = '#000a'; x.fillRect(X, Y + h - 24, w - 1, 23); x.fillStyle = '#fff'; x.font = '15px sans-serif'; x.fillText(cl, X + 6, Y + h - 7);
              });
              return s.toDataURL('image/jpeg', 0.9);
            }, { c, old, POSES });
            writeFileSync(join(dir, name), Buffer.from(url.split(',')[1], 'base64'));
          } else {
            const st = await show(p, { char: c, view: v, clip, old });
            if (!old) metrics[name] = st;
            const jpg = await p.screenshot({ path: join(dir, name), quality: 90 });
            const ref = !old && (match[name] ?? match[`${v}-${light}`] ?? match[`${c}-${v}`] ?? (light === 'day' ? match[v] : undefined) ?? match[light]);
            if (ref) { matched.push(`${name} ${resolve(ref)}`); await pair(name.replace(/\.jpg$/, ''), resolve(ref), jpg, {}); }
          }
          console.log(join(dir, name));
        }
      }
      await p.close();
    }
    if (views.includes('walk')) {
      const { p, chars: all } = await open(light, 1280, 720);
      const c = (chars ?? all)[0];
      for (const [old, dir] of sides) {
        await show(p, { char: c, view: 'walk', clip, old });
        const tmp = mkdtempSync(join(tmpdir(), 'charclip-'));
        for (let i = 0; i < seconds * 30; i++) {
          await p.evaluate(() => window.__game.step(1 / 30));
          await p.screenshot({ path: join(tmp, `${String(i).padStart(4, '0')}.jpg`), quality: 92 });
        }
        const f = join(dir, `${c}-walk${sfx}.mp4`);
        execFileSync(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', join(tmp, '%04d.jpg'), '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', f]);
        rmSync(tmp, { recursive: true, force: true });
        console.log(f);
        const ref = !old && (match[`${c}-walk${sfx}.mp4`] ?? match.walk ?? match[light]);
        if (ref) matched.push(`${c}-walk${sfx}.mp4 ${resolve(ref)}`);
      }
      await p.close();
    }
  }
  const groups = new Map();
  for (const q of pairs) { const k = JSON.stringify([q.light ?? 'day', q.query ?? '', q.size ?? `${W}x${H}`, q.set ?? set]); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(q); }
  for (const [k, list] of groups) {
    const [light, extra, size, which] = JSON.parse(k), [w, h] = size.split('x').map(Number);
    const { p, chars: all } = await open(light, w, h, extra, which);
    for (const q of list) for (const [old, dir] of sides) {
      await show(p, { char: String(q.char ?? (which === set && chars0()) ?? all[0]), view: q.view ?? 'body', clip: q.clip ?? '', turn: q.turn ?? null, cam: q.cam ?? null, tint: q.tint ?? null, old });
      const jpg = await p.screenshot({ path: join(dir, `${q.name}.jpg`), quality: 90 });
      if (!old) { matched.push(`${q.name}.jpg ${q.photo}`); await pair(q.name, q.photo, jpg, q); }
    }
    await p.close();
  }
  if (matched.length) { writeFileSync(join(out, 'matched.txt'), matched.join('\n') + '\n'); writeFileSync(join(out, 'pair-stats.json'), JSON.stringify(pairStats, null, 1)); }
  writeFileSync(join(out, 'capture.json'), JSON.stringify(metrics, null, 1));
} catch (e) { console.error(e); failed = true; } finally { await browser.close(); server.close(); }
process.exit(failed ? 1 : 0);
