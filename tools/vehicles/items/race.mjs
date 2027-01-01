// Drives the real race with forced items and captures the game's chase camera.
//   node tools/vehicles/items/race.mjs [--url=...] [--query=time=dusk] [--out=out/race.jpg] [--only=kite,tow] [--video=out/race.mp4]
// The race starts with config.options.loadout and rules; later beats hand items over with ItemSystem.give.
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/race.jpg')), video = arg('video'), only = arg('only')?.split(',');
const [W, H] = arg('size', '960x540').split('x').map(Number);
mkdirSync(dirname(out), { recursive: true });
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const tmp = mkdtempSync(join(tmpdir(), 'race-'));
let code = 0, shots = 0, frames = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 2000)); code = 1; } });
  await page.goto(`${arg('url', 'http://127.0.0.1:5400')}/?manual=1&hud=0&mode=race&${arg('query','')?.includes('time=') ? '' : 'time=afternoon&'}${arg('query', '')}`);
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 180000 });
  const info = await page.evaluate(async () => {
    const g = window.__game, track = g.sim.track.def.id;
    const racers = ['nadia', 'vela', 'dev', 'shufen'].map((racerId, i) => ({ racerId, kartId: 'quayside', kind: i ? 'ai' : 'player' }));
    await g.start({ track, mode: 'race', seed: 3, skipCountdown: true, items: true, racers, options: { loadout: ['homing_kite'], rules: { extras: true, allow: ['kopi_boost'], hitScale: 0.5 } } });
    const sim = g.sim, tr = sim.track, it = sim.services.items;
    const R = (window.R = { lane: 0, rivalGap: 18, rivalLane: -2.5, item: false, aim: 0, stop: false });
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const steerTo = (k, lane) => { const p = tr.pointAt(k.s + 12, lane); return Math.max(-1, Math.min(1, wrap(Math.atan2(-(p.x - k.pos.x), -(p.z - k.pos.z)) - k.heading) * 2.5)); };
    R.put = (i, s, lane) => { const p = tr.pointAt(s, lane); g.teleport({ x: p.x, y: p.y, z: p.z, heading: tr.sampleAt(s).heading }, i, false); };
    R.frame = (dt) => {
      const [a, b] = sim.karts;
      g.setInput({ throttle: R.stop ? 0 : 1, brake: R.stop ? 1 : 0, steer: steerTo(a, R.lane), item: R.item, itemAim: R.aim }, 0);
      const gap = tr.deltaS(a.s, b.s), go = !R.stop && (gap < R.rivalGap || a.speed < 8);
      g.setInput({ throttle: go ? 1 : 0.4, steer: steerTo(b, R.rivalLane), item: !!R.item1 }, 1);
      for (let i = 2; i < 4; i++) g.setInput({ throttle: 0 }, i);
      g.step(dt);
    };
    R.clear = () => { for (let i = 0; i < 4; i++) it.clear(i); // Leftover traps and shots expire on the next tick.
      for (const e of it.entities) { e.life = 0; if (e.x) e.x.t = e.x.len; }
    };
    R.reset = (gap = 18) => {
      R.clear();
      const s = R.s0;
      R.rivalGap = gap; R.rivalLane = R.side ?? -3; R.lane = R.side ? -3 : 0; R.item = false; R.aim = 0; R.stop = false;
      R.put(0, s, R.lane); R.put(1, s + gap, R.rivalLane); R.put(2, s - 40, 3); R.put(3, s - 46, -3);
      for (let i = 0; i < 45; i++) R.frame(1 / 30);
    };
    R.s0 = sim.karts[0].s + 20;
    // Pick the straightest stretch near the start.
    let best = 1e9;
    for (let d = 0; d < tr.length * 0.6; d += 20) {
      const s = sim.karts[0].s + 60 + d; let c = 0;
      for (let j = 0; j < 160; j += 20) c += Math.abs(wrap(tr.sampleAt(s + j + 20).heading - tr.sampleAt(s + j).heading)) + (tr.sampleAt(s + j).traversal && tr.sampleAt(s + j).traversal !== 'road' ? 9 : 0);
      if (c < best) { best = c; R.s0 = s; }
    }
    R.cam = () => { const k = sim.karts[0], c = g.camera; return { back: Math.hypot(c.position.x - k.pos.x, c.position.z - k.pos.z).toFixed(2), up: (c.position.y - k.pos.y).toFixed(2), fov: c.fov.toFixed(1), speed: sim.karts[0].speed.toFixed(1) }; };
    R.state = () => ({ slot: it.racers[0].slots[0].id,  held: it.racers[0].held, fx: it.racers[0].effects.map((e) => e.kind), ents: it.entities.map((e) => `${e.item}:${e.phase}`), stats: g.services.get('itemViews')?.stats() });
    return { track, s0: R.s0, held: it.racers[0].held, pickups: it.pickups.length, mode: tr.sampleAt(R.s0).traversal };
  });
  console.log(JSON.stringify(info));
  console.log(JSON.stringify(await page.evaluate(async () => { window.R.reset(); await window.__game.settle(); return window.R.cam(); })));

  const save = (f, d) => writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
  const BEATS = {
    kite: { item: 'homing_kite', t: [0.8] },
    kites: { item: 'kite_x3', t: [0.8] },
    takraw: { item: 'takraw_ball', t: [0.8] },
    takraws: { item: 'takraw_x3', t: [0.8] },
    durian: { item: 'durian_trap', rival: true, gap: 45, use: 0.1, aim: -1, swerve: 3, chase: true, t: [-20, -8], end: 4 },
    tow: { item: 'tow_line', gap: 22, side: 7, use: 0.1, t: [0.3, 0.45], end: 1.0 },
    show: { item: 'showtime', use: 0.05, t: [1.2] },
    lane: { item: 'chope_lane', use: 0.05, t: [0.8] },
    chase: { item: 'homing_kite', gap: 16, side: 5, use: 0.1, t: [0.3], until: 'gone', end: 4 },
    ice: { item: 'ice_kacang', use: 0.1, aim: 1, stop: 0.3, t: [1.6] },
    pickup: { pickup: true, t: [-12, 1.5, 3] },
    toll: { item: 'sky_toll', gap: -20, use: 0.05, rival: true, t: [1.6] },
  };
  for (const [name, b] of Object.entries(BEATS)) {
    if (only ? !only.includes(name) : video && ['kites', 'takraw', 'ice', 'toll', 'pickup', 'chase'].includes(name)) continue;
    await page.evaluate((b) => {
      const g = window.__game, R = window.R, sim = g.sim, it = sim.services.items;
      const keep = R.s0;
      if (b.pickup) {
        const cp = sim.services.race.course.pickups, row = it.pickups.filter((q) => q.row === it.pickups[0].row && !cp[q.id].route);
        const list = row.length ? row : it.pickups, p = list[list.length >> 1], m = sim.track.project(p.pos);
        R.s0 = m.s - 75; R.pp = p.pos; R.ps = m.s; R.pl = m.lateral;
      }
      R.side = b.side;
      R.reset(b.pickup ? -20 : b.gap ?? 30);
      if (b.pickup) { R.lane = R.pl; R.rivalLane = R.pl + 6; R.put(1, R.s0 - 15, 3); }
      R.s0 = keep;
      if (b.item) it.give(b.rival ? 1 : 0, b.item);
    }, b);
    if (b.pickup) await page.evaluate(() => window.__game.settle());
    const end = b.end ?? (typeof b.t.at(-1) === 'number' && !b.pickup ? b.t.at(-1) + (video ? 0.6 : 0) : 4);
    const pending = [...b.t];
    let gone = null;
    for (let i = 0; i / 30 <= end + 1e-6; i++) {
      const t = i / 30;
      const r = await page.evaluate(([b, t, want, video]) => {
        const g = window.__game, R = window.R, sim = g.sim, me = sim.karts[0];
        const press = b.use !== undefined && t >= b.use && t < b.use + 0.1; R.item = press && !b.rival; R.item1 = press && !!b.rival; R.aim = b.aim ?? 0;
        if (b.stop !== undefined) R.stop = t > b.stop;
        R.frame(1 / 30);
        const te = b.chase ? sim.services.items.entities.find((e) => e.kind === 'trap' && e.phase === 'rest') : null, tm = te && sim.track.project(te.pos);
        const trap = tm && { l: tm.lateral, d: sim.track.deltaS(tm.s, me.s) }; if (trap && t > 0.4) R.lane = trap.l + b.swerve;
        const x = b.chase ? (trap ? trap.d : -1e9) : b.pickup ? (Math.hypot(me.pos.x - R.pp.x, me.pos.z - R.pp.z)) * ((R.pp.x - me.pos.x) * -Math.sin(me.heading) + (R.pp.z - me.pos.z) * -Math.cos(me.heading) > 0 ? -1 : 1) : t;
        let shoot = want[0] !== undefined && x >= want[0];
        if (b.until && !shoot) { const e = sim.services.items.entities.find((e) => e.kind === 'seeker'); if (e) R.seen = e.id; }
        const goneNow = b.until && R.seen !== undefined && !sim.services.items.entities.some((e) => e.id === R.seen);
        return { shoot, goneNow, img: shoot || video || goneNow ? g.screenshot('image/jpeg') : null, st: shoot ? R.state() : null };
      }, [b, t, pending, !!video]);
      if (video && r.img) save(join(tmp, `v${String(frames++).padStart(4, '0')}.jpg`), r.img);
      if (r.shoot) { pending.shift(); save(join(tmp, `f${String(shots++).padStart(3, '0')}.jpg`), r.img); console.log(name, t.toFixed(2), JSON.stringify(r.st)); }
      if (r.goneNow && !gone) gone = i + 5;
      if (gone === i && r.img) save(join(tmp, `f${String(shots++).padStart(3, '0')}.jpg`), r.img);
      if (gone && i >= gone) break;
      if ((b.chase || b.pickup) && !pending.length) break;
    }
    if (b.until && !gone) console.log(name, 'entity did not end');
    await page.evaluate(() => { window.R.seen = undefined; window.R.stop = false; });
  }
  const errors = await page.evaluate(() => window.__game.getState().errors);
  if (errors.length) { console.error(errors); code = 1; }
  const cols = Math.min(shots, Number(arg('cols', 3)));
  if (shots) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(tmp, 'f%03d.jpg'), '-vf', `tile=${cols}x${Math.ceil(shots / cols)}`, '-frames:v', '1', '-q:v', '3', out], { stdio: 'inherit' });
  if (video && frames) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', join(tmp, 'v%04d.jpg'), '-c:v', 'libx264', '-crf', '23', '-pix_fmt', 'yuv420p', resolve(video)], { stdio: 'inherit' });
  console.log(out);
} finally { await browser.close(); rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
