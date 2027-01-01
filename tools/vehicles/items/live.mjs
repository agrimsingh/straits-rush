// Matched in-game captures of the items seen during play.
//   node tools/vehicles/items/live.mjs --url=http://127.0.0.1:5400 --track=chinatown-sprint --s=240 --query='quality=medium&time=16' \
//     --shots='held-takraw,durian,close-durian' --out=out/live-
// Each shot places the kart at `--s` and stages items in the item feed, so two builds frame them identically.
// `held-*`, `lane` and `show` are taken while driving; the rest with the kart parked.
// `close-<item>` frames one staged item with a fixed camera; every other shot uses the chase camera.
// `--clip=out.mp4` instead records the kart driving and using real items.
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/live-')) + (arg('out', '').endsWith('/') ? '/' : '');
const track = arg('track', 'chinatown-sprint'), clip = arg('clip');
const [W, H] = arg('size', '1280x720').split('x').map(Number);
mkdirSync(dirname(out + 'x'), { recursive: true });
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let code = 0;

async function setup({ track, s0, staged }) {
  const g = window.__game;
  await g.start({ track, mode: 'race', seed: 3, skipCountdown: true, items: true, options: { rules: { extras: true, allow: ['kopi_boost'] } },
    racers: [{ racerId: 'nadia', kartId: 'quayside', kind: 'player' }, { racerId: 'vela', kartId: 'quayside', kind: 'ai' }] });
  g.step(1 / 30);
  const sim = g.sim, tr = sim.track, it = sim.services.items;
  const L = (window.L = { ents: [], held: [null, null], fx: [[], []], drive: [0, 0], press: [0, 0], lane: [0, 0], id: 900 });
  if (staged) {
    const { itemFeed } = await import('/src/vehicles/core/items.ts');
    const feed = itemFeed(g.ctx.race);
    const karts = [0, 1].map(() => ({ held: null, heldCount: 0, effects: [] }));
    Object.defineProperty(feed, 'entities', { get: () => L.ents });
    Object.defineProperty(feed, 'karts', { get: () => karts.map((k, i) => Object.assign(k, { held: L.held[i]?.[0] ?? null, heldCount: L.held[i]?.[1] ?? 0, effects: L.fx[i] })) });
  }
  const at = (ds, l, h = 0) => { const p = tr.pointAt(s0 + ds, l); return { x: p.x, y: p.y + h, z: p.z }; };
  const put = (i, ds, l) => { L.lane[i] = l; return g.teleport({ ...at(ds, l), heading: tr.sampleAt(s0 + ds).heading }, i, false); };
  L.frame = () => {
    for (let i = 0; i < 2; i++) {
      const k = sim.karts[i], p = tr.pointAt(k.s + 12, L.lane[i]), a = Math.atan2(-(p.x - k.pos.x), -(p.z - k.pos.z)) - k.heading;
      g.setInput({ throttle: L.drive[i], brake: 0, steer: Math.max(-1, Math.min(1, Math.atan2(Math.sin(a), Math.cos(a)) * 2.5)), item: L.press[i] > 0, itemAim: 0 }, i);
      if (L.press[i] > 0) L.press[i]--;
    }
    g.step(1 / 30);
  };
  L.run = (n) => { for (let i = 0; i < n; i++) L.frame(); };
  const KIND = { takraw_ball: ['shot', 'fly', 0.45, 0.6], homing_kite: ['seeker', 'track', 1.0, 0.7], durian_trap: ['trap', 'rest', 0.45, 0.8], ice_kacang: ['blast', 'windup', 0.5, 0.8], sky_toll: ['hunter', 'windup', 6, 1.25], tow_line: ['tether', 'chase', 0.8, 0.5] };
  const spawn = (item, ds, l, o = {}) => {
    const [kind, phase, h, radius] = KIND[item], pos = at(ds, l, o.h ?? h);
    const e = { id: L.id++, item, kind, phase, owner: 1, target: -1, pos, vel: { x: 0, y: 0, z: 0 }, heading: tr.sampleAt(s0 + ds).heading, radius, age: 2, life: 20, phaseT: 0.3, landing: at(ds, l), anchor: null, bounces: 0, inner: 3.5, reach: 6, ...o };
    L.ents.push(e); return e;
  };
  const fx = (kind, item) => ({ kind, item, time: 3, total: 4, tier: null, count: 3, other: -1 });
  const CLOSE = { takraw: ['takraw_ball', 2.6], durian: ['durian_trap', 3.2], kite: ['homing_kite', 3.4], ice: ['ice_kacang', 3.6] };
  const SHOTS = {
    'held-takraw': () => { L.held[0] = ['takraw_ball', 1]; },
    'held-takraws': () => { L.held[0] = ['takraw_ball', 3]; },
    'held-durian': () => { L.held[0] = ['durian_trap', 1]; },
    'held-kite': () => { L.held[0] = ['homing_kite', 1]; },
    'held-kites': () => { L.held[0] = ['homing_kite', 3]; },
    durian: () => { spawn('durian_trap', 5, 2.2); spawn('durian_trap', 12, -2.5); spawn('durian_trap', 28, 1); },
    takraw: () => { spawn('takraw_ball', 4.5, 1.8); spawn('takraw_ball', 11, -1.5); },
    kite: () => { spawn('homing_kite', 5, 2); spawn('homing_kite', 12, -2); },
    ice: () => { spawn('ice_kacang', 8, 2.6); },
    lane: () => { L.fx[0] = [fx('guard', 'chope_lane')]; },
    show: () => { L.fx[0] = [fx('invincible', 'showtime')]; },
    toll: () => { put(1, 20, 1.5); spawn('sky_toll', 20, 1.5, { owner: 0, target: 1, phaseT: 0.6 }); },
    tow: () => { put(1, 14, 4); const k = sim.karts[1].pos; spawn('tow_line', 13, 4, { owner: 0, target: 1, pos: { x: k.x, y: k.y + 0.8, z: k.z } }); },
    rival: () => { put(1, 8, 2.5); L.held[1] = ['durian_trap', 2]; },
  };
  L.shot = async (name) => {
    L.ents = []; L.held = [null, null]; L.fx = [[], []]; L.id = 900; L.drive = [0, 0];
    g.setCamera(null);
    // Items carried by the kart are framed at speed, where the chase camera pulls back.
    const moving = /^(held|lane|show)/.test(name);
    await put(0, moving ? -40 : 0, 0); put(1, -90, 0);
    if (moving) { L.run(20); await g.settle(); L.run(20); L.drive[0] = 1; }
    L.run(45);
    if (name.startsWith('close-')) {
      const [item, D] = CLOSE[name.slice(6)], e = spawn(item, 10, 0), c = at(10, 0), a = 0.6;
      const eye = at(10 - Math.cos(a) * D, Math.sin(a) * D, D * 0.4);
      g.setCamera({ pos: eye, target: { x: c.x, y: c.y + Math.max(0.4, e.pos.y - c.y - 0.1), z: c.z }, fov: 40 }, false);
    } else SHOTS[name]();
    L.run(10);
    if (!moving) await g.settle();
    L.run(40);
    return { s: Math.round(sim.karts[0].s * 10) / 10, img: g.screenshot('image/jpeg'), stats: g.services.get('itemViews').stats(), errors: g.getState().errors };
  };
  L.beat = async (item, gap) => {
    for (let i = 0; i < 2; i++) it.clear(i);
    for (const e of it.entities) { e.life = 0; if (e.x) e.x.t = e.x.len; }
    L.drive = [1, 1]; L.press = [0, 0];
    await put(0, 0, -1.5); put(1, gap, 2.5);
    await g.settle();
    L.run(40);
    it.give(0, item);
  };
  L.use = () => { L.press[0] = 3; };
}

try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 2500)); code = 1; } });
  await page.goto(`${arg('url', 'http://127.0.0.1:5400')}/?manual=1&hud=0&mode=race&track=${track}&${arg('query', '')}`);
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 180000 });
  await page.evaluate(setup, { track, s0: Number(arg('s', 240)), staged: !clip });
  if (clip) {
    const tmp = mkdtempSync(join(tmpdir(), 'live-'));
    let n = 0;
    for (const [item, gap] of [['takraw_x3', 40], ['kite_x3', 35], ['durian_trap', 40]]) {
      await page.evaluate(([i, d]) => window.L.beat(i, d), [item, gap]);
      for (let i = 0; i < 66; i++) {
        const img = await page.evaluate((u) => { if (u) window.L.use(); window.L.frame(); return window.__game.screenshot('image/jpeg'); }, i === 30);
        writeFileSync(join(tmp, `v${String(n++).padStart(4, '0')}.jpg`), Buffer.from(img.split(',')[1], 'base64'));
      }
    }
    if (spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', join(tmp, 'v%04d.jpg'), '-c:v', 'libx264', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', resolve(clip)], { stdio: 'inherit' }).status) code = 1;
    rmSync(tmp, { recursive: true, force: true });
  } else for (const shot of arg('shots', 'held-takraw,durian').split(',')) {
    const r = await page.evaluate((s) => window.L.shot(s), shot);
    writeFileSync(`${out}${shot}.jpg`, Buffer.from(r.img.split(',')[1], 'base64'));
    delete r.img; console.log(shot, JSON.stringify(r));
    if (r.errors.length) code = 1;
  }
} finally { await browser.close(); }
process.exit(code);
