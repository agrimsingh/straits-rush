#!/usr/bin/env node
// Checks on-demand loading in real time: bytes read before play, frame times around the first draw,
// and that each person's assignment holds while the camera moves.
// node tools/characters/runtime/stream.mjs --url http://127.0.0.1:5173 [--set live] [--quality medium] [--out out/stream.json]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { launchBrowser } from '../../../scripts/qa/lib/browser.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), set = arg('set', 'live'), quality = arg('quality', 'medium'), out = resolve(arg('out', 'out/stream.json'));
const browser = await launchBrowser(resolve('.'));
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && /THREE|shader|characters|crowd/i.test(m.text())) errors.push(m.text().slice(0, 500)); });
  await p.addInitScript(() => {
    window.__ft = []; window.__reads = [];
    const f0 = window.fetch;
    window.fetch = async (u, o) => {
      const r = await f0(u, o);
      if (String(u).includes('/characters/')) { const n = (await r.clone().arrayBuffer()).byteLength; window.__reads.push({ t: performance.now(), n, ready: !!window.ready }); }
      return r;
    };
    let last = performance.now();
    const f = (t) => { const s = window.__characters?.stats(); window.__ft.push([t, t - last, s?.drawable ?? 0, s?.figures ?? 0, window.__game?.renderer?.info.programs.length ?? 0]); last = t; requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  await p.goto(`${base}/?sandbox=crowds-people&layout=street&hud=0&water=0&time=15&weather=clear&quality=${quality}&charset=${set}${arg('query', '') ? '&' + arg('query') : ''}`);
  await p.waitForFunction(() => window.ready && window.__characters, null, { timeout: 120000 });
  const res = await p.evaluate(async () => {
    const c = window.__characters, g = window.__game, s = window.__crowdPeople, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = performance.now();
    await c.ready;
    const first = c.stats();
    for (let i = 0; i < 100 && !c.stats().figures; i++) await wait(100);
    await wait(2500); await c.idle();
    const settled = c.stats();
    const F = window.__ft, d = F.findIndex((f) => f[2] === 1);
    const after = F.filter((f) => f[0] > t0).map((f) => f[1]).sort((a, b) => a - b);
    const around = d < 0 ? [] : F.slice(Math.max(0, d - 3), d + 4).map((f) => Math.round(f[1]));
    // Hold every assignment seen and compare later.
    const seen = new Map(); let changed = 0;
    const note = () => { for (const f of c.list()) { if (seen.has(f.uid) && seen.get(f.uid) !== f.id) changed++; seen.set(f.uid, f.id); } };
    note();
    const cam = g.ctx.camera.position.clone(), dir = g.ctx.camera.getWorldDirection(cam.clone());
    for (let k = 1; k <= 6; k++) {
      const x = cam.x + dir.x * k * 6, z = cam.z + dir.z * k * 6;
      await g.setCamera([x, cam.y, z, x + dir.x * 10, cam.y + dir.y * 10, z + dir.z * 10], false, 60);
      await wait(700); note();
    }
    await c.idle();
    const pre = g.ctx.services.get('perfPrewarm')?.stats();
    return {
      first, settled, moved: c.stats(), people: seen.size, changed, kinds: [...new Set(seen.values())],
      reads: window.__reads.length, firstReadKB: Math.round((window.__reads[0]?.n ?? 0) / 1024), readKB: Math.round(window.__reads.reduce((a, r) => a + r.n, 0) / 1024),
      frame: { p50: +after[after.length >> 1].toFixed(1), p99: +after[Math.floor(after.length * 0.99)].toFixed(1), max: +after[after.length - 1].toFixed(1), aroundFirstDraw: around, firstDrawAfterReadyMs: d < 0 ? null : Math.round(F[d][0] - t0) },
      lateCompiles: (pre?.recent ?? []).filter((r) => /characters/.test(r.name)), crowd: s?.crowd?.stats?.().triangles,
    };
  });
  res.errors = errors;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(res, null, 1));
  console.log(JSON.stringify(res));
  if (arg('shot')) await p.screenshot({ path: arg('shot'), quality: 88 });
} finally { await browser.close(); }
