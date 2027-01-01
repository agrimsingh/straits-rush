#!/usr/bin/env node
// Contact sheets of every character in a set: heads from four sides, or seated figures from the side.
// node tools/characters/runtime/inspect.mjs --url http://127.0.0.1:5173 --set live --out out/inspect [--lod near] [--mode heads|seats|props] [--chars a,b]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchBrowser } from '../../../scripts/qa/lib/browser.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = resolve(arg('out', 'out/inspect'));
const set = arg('set', 'live'), lod = arg('lod', 'near'), mode = arg('mode', 'heads');
mkdirSync(out, { recursive: true });
const browser = await launchBrowser(resolve('.'));
try {
  const p = await browser.newPage({ viewport: { width: 640, height: 640 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('[pageerror]', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.error('[page]', m.text().slice(0, 1500)); });
  await p.goto(`${base}/?sandbox=characters&set=${set}&lod=${lod}&manual=1&hud=0&water=0&time=15&weather=clear&${arg('query', '')}`);
  await p.waitForFunction(() => window.ready && window.__charPreview, null, { timeout: 120000 });
  const jpg = await p.evaluate(([mode, only]) => {
    const v = window.__charPreview, g = window.__game, cv = g.renderer.domElement;
    g.setHud(false);
    const chars = only ? only.split(',') : v.chars;
    const rows = mode === 'props' ? ['eat', 'eat2', 'work', 'work2', 'work3'].map((clip) => ({ char: chars[0], clip })) : chars.map((char) => ({ char }));
    const cols = mode === 'heads' ? [0.5, 1.57, 2.8, -1.2].map((turn) => ({ view: 'face', turn }))
      : mode === 'seats' ? [1.57, 2.5, -1.57].map((turn) => ({ view: 'side', clip: 'sit', turn, cam: [0, 0.75, 3.4, 0, 0.62, 0, 26] }))
      : mode === 'props' ? [0.5, 1.57].map((turn) => ({ view: 'bust', turn, cam: [0, 1.1, 2.6, 0, 0.9, 0, 30] }))
      : [0.35, 2.8].map((turn) => ({ view: 'body', turn }));
    const S = 300, c = Object.assign(document.createElement('canvas'), { width: S * cols.length, height: S * rows.length }), x = c.getContext('2d');
    rows.forEach((r, i) => cols.forEach((o, j) => {
      v.show({ clip: '', ...o, ...r });
      x.drawImage(cv, j * S, i * S, S, S);
      if (!j) { x.font = '16px sans-serif'; x.fillStyle = '#000'; x.fillRect(0, i * S, 130, 22); x.fillStyle = '#fff'; x.fillText(r.clip ?? r.char, 4, i * S + 16); }
    }));
    return c.toDataURL('image/jpeg', 0.88).slice(23);
  }, [mode, arg('chars', '')]);
  const f = join(out, `${mode}-${lod}.jpg`);
  writeFileSync(f, Buffer.from(jpg, 'base64'));
  console.log(f);
} finally { await browser.close(); }
