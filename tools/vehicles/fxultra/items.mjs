// Stages item moments in the real race and captures labelled timed sheets or a clip.
//   node tools/vehicles/fxultra/items.mjs [--track=marina-night] [--quality=ultra] --time=15 --out=out/fx/day [--only=ice,toll] [--video=out/fx.mp4] [--url=...] [--crop=0.75]
// Writes <out>-<sheet>.jpg (one row per moment) and prints the events each moment produced.
import { chromium } from 'playwright-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const out = resolve(arg('out', 'out/fxitems/sheet')), video = arg('video'), time = arg('time', '15');
const [W, H] = arg('size', '1280x720').split('x').map(Number), crop = Number(arg('crop', 0.75));
mkdirSync(dirname(out), { recursive: true });
let url = arg('url'), server;
if (!url) {
  const port = 5700 + Math.floor(Math.random() * 300); url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const tmp = mkdtempSync(join(tmpdir(), 'fxitems-'));
const save = (f, d) => writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));

// Runs inside the page.
function stage() {
  const g = window.__game, sim = g.sim, tr = sim.track, it = sim.services.items, race = sim.services.race;
  const DT = 1 / 30, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const S = (window.S = { ev: [], log: [], ctl: [], t: 0, frames: null, peak: 0 });
  g.ctx.race.on((e) => {
    if (e.type === 'item:event' && !/threat|rollStart|granted|slotMoved|effectEnding/.test(e.kind)) { S.ev.push(e); S.log.push(`${e.kind}:${e.item ?? ''}${e.phase ? '/' + e.phase : ''}${e.tier ? '/' + e.tier : ''}${e.by ? '/' + e.by : ''}${e.reason ? '/' + e.reason : ''}${e.effect ? '/' + e.effect : ''}@${e.racer}`); }
    if (e.type === 'coin' && e.delta > 0 && S.wantCoin) { S.ev.push({ kind: 'coin', racer: e.kart }); S.log.push(`coin@${e.kart}`); }
  });
  const steer = (k, lane) => { const p = tr.pointAt(k.s + 12, lane); return Math.max(-1, Math.min(1, wrap(Math.atan2(-(p.x - k.pos.x), -(p.z - k.pos.z)) - k.heading) * 2.5)); };
  const put = (i, s, l, turn = 0) => { const p = tr.pointAt(s, l); g.teleport({ x: p.x, y: p.y, z: p.z, heading: tr.sampleAt(s).heading + turn }, i, false); };
  const root = g.ctx.race.root.getObjectByName('fx');
  const count = () => root.children.reduce((n, m) => n + (m.visible && m.geometry?.isInstancedBufferGeometry ? m.geometry.instanceCount : 0), 0);
  const frame = (dt = DT) => {
    for (let i = 0; i < 4; i++) {
      const k = sim.karts[i], c = S.ctl[i];
      let th = c.th ?? 1;
      if (c.gap !== undefined && i) { const gap = tr.deltaS(sim.karts[0].s, k.s); th = gap < c.gap - 1 ? 1 : gap > c.gap + 3 ? 0.3 : 0.75; }
      g.setInput({ throttle: th, brake: c.brake ?? 0, steer: c.steer ?? steer(k, c.l), item: c.press > 0, itemAim: c.aim ?? 0 }, i);
      if (c.press > 0) c.press--;
    }
    S.hook?.();
    g.step(dt); S.t += dt;
    S.peak = Math.max(S.peak, count());
    if (S.frames && S.rec) S.frames.push(g.screenshot('image/jpeg'));
  };
  const run = (sec) => { for (let i = 0; i < Math.round(sec / DT); i++) frame(); };
  const use = (i, item, aim = 0) => { if (item) { it.clear(i); it.give(i, item); } S.ctl[i].press = 3; S.ctl[i].aim = aim; };
  const until = (fn, max = 6) => { for (let i = 0; i < max / DT; i++) { const e = S.ev.find(fn); if (e) return e; frame(); } S.log.push('TIMEOUT ' + JSON.stringify(it.entities.map((e) => [e.kind, e.phase, e.target, Math.round(dist(e.pos))]))); return null; };
  const ev = (kind, o = {}) => (e) => e.kind === kind && Object.entries(o).every(([a, b]) => e[a] === b);
  const ent = (kind) => it.entities.find((e) => e.kind === kind);
  const dist = (p) => Math.hypot(p.x - sim.karts[0].pos.x, p.z - sim.karts[0].pos.z);
  const coins = (n) => { for (const r of race.racers) r.kart.coins = n; };
  // The straightest stretch near a lookdev anchor that is free of pads and pickups.
  const busy = [...race.course.features.filter((f) => !f.route && f.kind !== 'noOvertake').map((f) => { const q = race.course.poseAt(0, (f.s0 + f.s1) / 2, 0); return { x: q.x, z: q.z, r: (f.s1 - f.s0) / 2 + 5 }; }),
    ...it.pickups.map((q) => ({ x: q.pos.x, z: q.pos.z, r: 8 }))];
  const near = (x, z) => {
    const s0 = tr.project({ x, y: 4, z }).s; let best = 1e9, at = s0;
    for (let d = -1200; d <= 1200; d += 20) {
      if (s0 + d < 150 || s0 + d > tr.length - 300) continue;
      let c = Math.abs(d) * 0.0006;
      for (let j = 0; j < 240; j += 20) {
        const m = tr.sampleAt(s0 + d + j), q = tr.pointAt(s0 + d + j, 0);
        c += Math.abs(wrap(tr.sampleAt(s0 + d + j + 20).heading - m.heading)) * 2;
        if (m.traversal && m.traversal !== 'road') c += 9;
        for (const b of busy) if (Math.hypot(b.x - q.x, b.z - q.z) < b.r + 10) { c += 0.5; break; }
      }
      if (c < best) { best = c; at = s0 + d; }
    }
    return at;
  };
  S.home = near(...(window.ANCHOR ?? (tr.def.id === 'marina-night' ? [690, -743] : [sim.karts[0].pos.x, sim.karts[0].pos.z])));
  const reset = (o = {}) => {
    g.clearCamera(); S.hook = null; S.rec = false;
    for (let i = 0; i < 4; i++) it.clear(i);
    for (const e of it.entities) { e.life = 0; if (e.x) { e.x.t = e.x.len; } }
    const s = o.s ?? S.home, l = o.l ?? 0, gap = o.gap ?? 14, rl = o.rl ?? 0;
    S.ctl = [{ l }, { l: rl, gap: o.free ? undefined : gap }, { l: 4, th: 0 }, { l: -4, th: 0 }];
    put(0, s, l); put(1, s + gap, rl); put(2, s - 70, 4); put(3, s - 80, -4);
    if (o.third) { put(2, s + o.third[0], o.third[1]); S.ctl[2] = { l: o.third[1], gap: o.third[0] }; }
    run(0.1);
    race.racers.forEach((r, i) => { r.dist = 600 + tr.deltaS(s, sim.karts[i].s); });
    run(1.2);
    for (let i = 0; i < 4; i++) it.clear(i);
    S.wantCoin = !!o.wantCoin;
    coins(o.coins ?? 5);
    S.ev = []; S.log = [`s=${Math.round(s)} places=${race.racers.map((r) => r.place + ':' + Math.round(r.dist))}`]; S.peak = 0; S.rec = true;
  };
  const pickup = (kind) => {
    const list = g.services.get('itemViews').pickups.filter((q) => q.kind === kind);
    if (kind === 'tingkat') { const row = it.pickups.filter((q) => q.row === it.pickups[0].row); const q = row[row.length >> 1]; return { q, m: tr.project(q.pos) }; }
    const ok = list.map((q) => ({ q, m: tr.project(q.pos) })).filter(({ q, m }) => Math.abs(m.lateral) < 5 && Math.abs(m.center.y - q.groundY) < 1.5 && Math.abs(wrap(tr.sampleAt(m.s - 70).heading - tr.sampleAt(m.s).heading)) < 0.3);
    return ok[Math.min(ok.length - 1, 2)] ?? { q: list[0], m: tr.project(list[0].pos) };
  };
  const approach = (e, d) => { for (let i = 0; i < 150 && dist(e.pos) > d; i++) frame(); };
  const lobIce = (fuse) => { use(0, 'ice_kacang', 1); until(ev('spawned')); const e = ent('blast'); S.ctl[0].th = 0.2; S.ctl[0].brake = 0.6; until(ev('phase', { phase: 'windup' })); S.ctl[0].brake = 0; S.ctl[0].th = 0; S.hook = () => { const far = dist(e.pos) > 11; S.ctl[0].th = far ? 0.6 : 0; S.ctl[0].brake = !far && sim.karts[0].speed > 1 ? 0.5 : 0; }; if (fuse) e.x.t = e.x.len - fuse; return e; };

  // Each returns after reaching t = 0. `t` are capture offsets.
  const T4 = [0.03, 0.13, 0.33, 0.7];
  S.cases = {
    ice: { sheet: 'blasts', label: 'Ice Kacang blast', t: [0.07, 0.2, 0.4, 0.8], go() { reset({ gap: -50, free: true }); S.ctl[1].th = 0; S.ctl[0].th = 0.5; S.rec = false; run(0.8); S.rec = true; lobIce(0.6); until(ev('expired')); } },
    fuse: { sheet: 'blasts', label: 'Ice Kacang fuse', t: [0.4, 0.9, 1.4, 1.8], go() { reset({ gap: -50, free: true }); S.ctl[1].th = 0; S.ctl[0].th = 0.5; S.rec = false; run(0.8); lobIce(0); } },
    toll: { sheet: 'blasts', label: 'Sky Toll strike', t: [0.07, 0.2, 0.4, 0.8], go() { reset({ gap: 12, rl: 2.5, third: [-25, 0] }); use(2, 'sky_toll'); run(0.1); S.ctl[2] = { l: -5, th: 0, brake: 1 }; until(ev('phase', { phase: 'windup' })); S.ctl[0].th = 0.7; S.ctl[1].th = 0.7; S.ctl[1].gap = undefined; until(ev('phase', { phase: 'strike' })); } },
    tollme: { sheet: 'blasts', label: 'Sky Toll on player', t: [0.07, 0.2, 0.4, 0.8], go() { reset({ gap: -25, rl: 3 }); use(1, 'sky_toll'); until(ev('phase', { phase: 'strike' })); } },
    windup: { sheet: 'blasts', label: 'Sky Toll windup', t: [0.2, 0.7, 1.2, 1.6, 1.9], go() { reset({ gap: 18, rl: 2 }); use(0, 'sky_toll'); until(ev('phase', { phase: 'windup' })); } },
    track: { sheet: 'blasts', label: 'Sky Toll in flight (side camera)', t: [0.6, 0.7, 0.8, 0.9, 1.0], go() { reset({ gap: 260, free: true }); use(0, 'sky_toll'); until(ev('spawned')); const e = it.entities.find((q) => q.kind === 'hunter' && q.owner === 0 && q.phase === 'track'); S.hook = () => { const { pos: p, vel: v } = e, sp = Math.hypot(v.x, v.z) || 1, fx = v.x / sp, fz = v.z / sp, lead = sp * DT; const at = (f, r, y) => ({ x: p.x + fx * (f + lead) - fz * r, y: p.y + y, z: p.z + fz * (f + lead) + fx * r }); g.setCamera({ pos: at(-9, 5, 1), target: at(-3.5, 0, 0), fov: 60 }, false); }; } },

    nudge: { sheet: 'hits', label: 'Nudge (Showtime)', t: T4, go() { reset({ gap: 7, rl: 0.8 }); use(0, 'showtime'); S.ctl[1].gap = undefined; S.ctl[1].th = 0.5; until(ev('hit')); } },
    spin: { sheet: 'hits', label: 'Spin (Durian)', t: T4, go() { reset({ gap: 22, rl: 3, third: [6, 3] }); use(1, 'durian_trap', -1); S.ctl[2].gap = undefined; S.ctl[1].l = 7; until(ev('hit')); } },
    crash: { sheet: 'hits', label: 'Crash (Takraw)', t: T4, go() { reset({ gap: 8, rl: 0.6 }); use(0, 'takraw_ball', 1); until(ev('hit')); } },
    kite: { sheet: 'hits', label: 'Crash (Kite)', t: T4, go() { reset({ gap: 13, rl: 4 }); use(0, 'homing_kite', 1); until(ev('hit')); } },
    frost: { sheet: 'hits', label: 'Ice hit on rival', t: T4, go() { reset({ gap: 36, rl: 3, free: true, third: [10, 3] }); use(1, 'ice_kacang', -1); S.ctl[2].gap = undefined; S.ctl[1].l = 8; S.ctl[0].l = -1.5; S.hook = () => { S.ctl[0].th = tr.deltaS(sim.karts[0].s, sim.karts[2].s) > 9 ? 1 : 0; }; until(ev('hit')); } },
    me: { sheet: 'hits', label: 'Player hit (Kite)', t: T4, go() { reset({ gap: -16, rl: 3 }); use(1, 'homing_kite', 1); until(ev('hit')); } },

    kopi: { sheet: 'items', label: 'Kopi boost', t: [0.07, 0.2, 0.5, 1.0], go() { reset({ gap: 25, rl: 4 }); use(0, 'kopi_boost'); until(ev('used')); } },
    takraw: { sheet: 'items', label: 'Takraw in flight', t: [0.07, 0.2, 0.35, 0.5], go() { reset({ gap: -20 }); use(0, 'takraw_ball', 1); until(ev('used')); } },
    chase: { sheet: 'items', label: 'Kite chase', t: [0.1, 0.25, 0.4, 0.55], go() { reset({ gap: 28, rl: 6, l: -3 }); use(0, 'homing_kite', 1); until(ev('used')); } },
    durian: { sheet: 'items', label: 'Durian odour', t: [0.3, 0.7, 1.1, 1.5], go() { reset({ gap: 40, rl: 3, l: -1, free: true }); use(1, 'durian_trap', -1); until(ev('phase', { phase: 'rest' })); S.ctl[1].l = -6; const e = ent('trap'), s = tr.project(e.pos).s; S.hook = () => { const d = tr.deltaS(sim.karts[0].s, s), v = sim.karts[0].speed, want = Math.max(1.5, (d - 6) * 0.9); S.ctl[0].th = v < want ? 1 : 0; S.ctl[0].brake = v > want + 1 ? 1 : 0; }; for (let i = 0; i < 150 && tr.deltaS(sim.karts[0].s, s) > 14; i++) frame(); } },
    tow: { sheet: 'items', label: 'Tow Line', t: [0.05, 0.3, 0.6, 0.9], go() { reset({ gap: 30, rl: 6, l: -3 }); use(0, 'tow_line'); until(ev('phase', { phase: 'chase' })); } },
    tin: { sheet: 'items', label: 'Guli Tin', t: [0.03, 0.2, 0.35, 0.5], go() { reset({ gap: 25, rl: 4, coins: 2 }); use(0, 'guli_tin'); until(ev('coins')); } },

    block: { sheet: 'defence', label: 'Chope absorbs', t: T4, go() { reset({ gap: -14, rl: 2 }); use(0, 'chope_lane'); run(0.3); use(1, 'homing_kite', 1); until(ev('blocked')); } },
    block2: { sheet: 'defence', label: 'Rival Chope absorbs', t: T4, go() { reset({ gap: 14, rl: 2 }); use(1, 'chope_lane'); run(0.3); use(0, 'homing_kite', 1); until(ev('blocked')); } },
    tissue: { sheet: 'defence', label: 'Chope ends', t: [0.1, 0.3, 0.6, 1.0], go() { reset({ gap: 30, rl: 4 }); use(0, 'chope_lane'); until(ev('effectStart')); it.effect(0, 'guard').time = 0.3; until(ev('effectEnd', { effect: 'guard' })); } },
    guard: { sheet: 'defence', label: 'Trailed guard', t: T4, go() { reset({ gap: 11 }); it.give(1, 'durian_trap'); use(0, 'takraw_ball', 1); until(ev('blocked')); } },
    guli: { sheet: 'defence', label: 'Guli pickup', t: [0.03, 0.1, 0.2, 0.35], go() { const { m } = pickup('guli'); reset({ s: m.s - 75, l: m.lateral, gap: -20, rl: 4, coins: 0, wantCoin: true }); until(ev('coin', { racer: 0 })); } },
    tingkat: { sheet: 'defence', label: 'Tingkat pickup', t: [0.07, 0.2, 0.4, 0.6], go() { const { m } = pickup('tingkat'); reset({ s: m.s - 75, l: m.lateral, gap: -20, rl: 4 }); until(ev('pickup', { racer: 0 })); } },
  };
  S.spot = (name) => (name === 'guli' || name === 'tingkat' ? pickup(name).q.pos : null);
  const cv = document.createElement('canvas'), x = cv.getContext('2d');
  S.grab = async (label, crop) => {
    const im = new Image(); im.src = g.screenshot('image/jpeg'); await im.decode();
    const w = Math.round(im.width * crop), h = Math.round(im.height * crop);
    cv.width = 640; cv.height = 360;
    x.drawImage(im, (im.width - w) / 2, (im.height - h) * (/Sky Toll (strike|windup)/.test(label) ? 0.1 : /side camera/.test(label) ? 0.5 : 0.85), w, h, 0, 0, 640, 360);
    x.font = '600 20px sans-serif'; x.fillStyle = 'rgba(0,0,0,0.65)'; x.fillRect(0, 0, x.measureText(label).width + 20, 32);
    x.fillStyle = '#fff'; x.fillText(label, 10, 23);
    return cv.toDataURL('image/jpeg', 0.92);
  };
  S.go = (n) => { S.cases[n].go(); S.t0 = S.t; };
  S.to = (t) => { while (S.t - S.t0 < t - DT / 2) frame(); return S.t - S.t0; };
  S.clip = (n, before, after) => {
    S.frames = []; S.cases[n].go(); run(after);
    const f = S.frames.slice(-(Math.round((before + after) / DT))); S.frames = null; S.rec = false; return f;
  };
  return Object.fromEntries(Object.entries(S.cases).map(([k, c]) => [k, { sheet: c.sheet, label: c.label, t: c.t }]));
}

let code = 0;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => { console.error(String(e)); code = 1; });
  page.on('console', (m) => { if (m.type() === 'error') { console.error(m.text().slice(0, 2000)); code = 1; } });
  await page.goto(`${url}/?manual=1&hud=0&mode=race&track=${arg('track', 'marina-night')}&quality=${arg('quality', 'ultra')}&time=${time}&${arg('query', '')}`);
  await page.waitForFunction(() => window.__game?.isReady, null, { timeout: 240000 });
  await page.evaluate(async ({ time, anchor, track }) => {
    const g = window.__game;
    const racers = ['nadia', 'vela', 'dev', 'shufen'].map((racerId, i) => ({ racerId, kartId: 'quayside', kind: i ? 'ai' : 'player' }));
    await g.start({ track, mode: 'race', seed: 3, skipCountdown: true, items: true, racers, options: { rules: { extras: true, allow: ['kopi_boost'] } } });
    await g.setEnv({ time: Number(time), weather: 'clear' });
    g.setHud(false);
    window.ANCHOR = anchor;
  }, { time, track: arg('track', 'marina-night'), anchor: arg('anchor')?.split(',').map(Number) ?? null });
  const cases = await page.evaluate(stage);
  const clock = `${Math.floor(+time)}:${String(Math.round((+time % 1) * 60)).padStart(2, '0')}`;
  if (video) {
    let n = 0;
    for (const c of arg('only', 'kopi,crash,kite,ice,toll').split(',')) {
      const [b, a] = { kopi: [0.2, 1.0], ice: [1.2, 1.4], toll: [1.0, 1.6], tollme: [1, 1.8] }[c] ?? [0.5, 0.9];
      const fr = await page.evaluate(([c, b, a]) => window.S.clip(c, b, a), [c, b, a]);
      for (const f of fr) save(join(tmp, `v${String(n++).padStart(4, '0')}.jpg`), f);
      console.log(c, (await page.evaluate(() => window.S.log)).join(' '));
    }
    mkdirSync(dirname(resolve(video)), { recursive: true });
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', join(tmp, 'v%04d.jpg'), '-vf', 'scale=1280:720:in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '22', '-movflags', '+faststart', resolve(video)], { stdio: 'inherit' });
    console.log(resolve(video));
  } else {
    const only = arg('only')?.split(','), sheets = {};
    for (const [name, c] of Object.entries(cases)) {
      if (only && !only.includes(name) && !only.includes(c.sheet)) continue;
      await page.evaluate(async (name) => { const p = window.S.spot(name); if (p) { await window.__game.teleport({ x: p.x, y: p.y, z: p.z }, 0, true); } window.S.go(name); }, name);
      const key = c.sheet, list = (sheets[key] ??= { n: 0, cols: c.t.length });
      for (const t of c.t) {
        const img = await page.evaluate(([t, label, crop]) => { const r = window.S.to(t); return window.S.grab(`${label}  ${r.toFixed(2)} s`, crop); }, [t, `${c.label} · ${clock} ·`, crop]);
        save(join(tmp, `${key}${String(list.n++).padStart(3, '0')}.jpg`), img);
      }
      console.log(name, await page.evaluate(() => `peak ${window.S.peak} | ${window.S.log.join(' ')}`));
    }
    for (const [k, { n, cols }] of Object.entries(sheets)) {
      const f = `${out}-${k}.jpg`;
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(tmp, `${k}%03d.jpg`), '-vf', `tile=${cols}x${Math.ceil(n / cols)}`, '-frames:v', '1', '-q:v', '3', f], { stdio: 'inherit' });
      console.log(f);
    }
  }
  const errors = await page.evaluate(() => window.__game.getState().errors);
  if (errors.length) { console.error(errors); code = 1; }
} finally { await browser.close(); server?.kill(); rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
