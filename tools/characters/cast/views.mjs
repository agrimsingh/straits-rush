#!/usr/bin/env node
// Shoot fixed cameras in the characters preview.
// node tools/characters/cast/views.mjs views.json OUTDIR [--url http://127.0.0.1:5180] [--before] [--set cast]
// views.json: [{ name, char, view, clip, turn, cam, light, size: [w, h], tint }]
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchBrowser } from '../../../scripts/qa/lib/browser.mjs';

const [file, out, ...rest] = process.argv.slice(2);
const url = rest.includes('--url') ? rest[rest.indexOf('--url') + 1] : 'http://127.0.0.1:5180';
const set = rest.includes('--set') ? rest[rest.indexOf('--set') + 1] : 'cast';
const views = JSON.parse(readFileSync(file, 'utf8'));
const LIGHT = { day: 'time=15.5&weather=clear', indoor: 'time=15.5&weather=clear&light=indoor' };
const sides = rest.includes('--before') ? [[true, join(out, 'before')], [false, join(out, 'after')]] : [[false, out]];
for (const [, d] of sides) mkdirSync(d, { recursive: true });
const browser = await launchBrowser(resolve('.'), { args: ['--disable-gpu-watchdog'] });
try {
  for (const light of new Set(views.map((v) => v.light ?? 'day'))) {
    const p = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1 });
    await p.goto(`${url}/?sandbox=characters&set=${set}&manual=1&hud=0&water=0&view=body&${LIGHT[light]}`);
    await p.waitForFunction(() => window.ready && window.__charPreview, null, { timeout: 180000 });
    await p.evaluate(() => { const g = window.__game; g.setHud(false); for (let i = 0; i < 10; i++) g.step(1 / 30); });
    for (const v of views.filter((v) => (v.light ?? 'day') === light)) {
      const [width, height] = v.size ?? [900, 900];
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(300);
      for (const [old, d] of sides) {
        await p.evaluate((o) => { window.__charPreview.show(o); for (let i = 0; i < 4; i++) window.__game.step(0); },
          { char: v.char, view: v.view ?? 'body', clip: v.clip ?? '', turn: v.turn ?? null, cam: v.cam ?? null, tint: v.tint ?? null, old });
        await p.screenshot({ path: join(d, `${v.name}.jpg`), quality: 90 });
      }
      console.log(v.name);
    }
    await p.close();
  }
} finally { await browser.close(); }
