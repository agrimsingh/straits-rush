// Capture the crowd review set. Run from the repo root:
//   node src/world/crowds/sim/capture.mjs --out out/crowds [--only race,tracks,shots,check,map,clips,perf] [--track id:s,s] [--clip name,...] [--url http://127.0.0.1:5173] [--query crowdDebug=1]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', 'out/crowds'), only = arg('only', 'race,tracks,shots,check,clips,perf').split(','), extra = arg('query', '');
let url = arg('url');
mkdirSync(`${out}/shots`, { recursive: true }); mkdirSync(`${out}/clips`, { recursive: true });

const HOT = [['merlion', 15], ['event-plaza', 16], ['event-plaza', 20, 'event-plaza-show'], ['helix', 20], ['promenade', 15], ['esplanade', 18.5], ['artscience', 15], ['one-fullerton', 15]];
// Fixed cameras used for review, so rounds stay comparable.
const FIXED = [
  ['pair01-merlion-b', 15, [170, 6.2, -404, 158, 5, -430]],
  ['pair03-plaza-evening', 18.5, [622, 9, -150, 590, 5.5, -122]],
  ['pair04-plaza-day', 16, [600, 9, -100, 600, 5, -140]],
  ['pair08-merlion-rain', 17, [140, 6, -410, 165, 5.4, -425], 'rain'],
  ['pair12-merlion', 17.5, [150, 6, -400, 165, 5.2, -425]],
  ['promenade-fixed', 15, [512, 5.8, 10, 560, 5.2, -45]],
  ['pair20-esplanade-drive', 15, [187.5, 6, -813.4, 159.7, -0.3, -717.6], 'clear', 78],
];
const race = (t) => `mode=race&track=marina-night&autoplay=1&countdown=0&time=${t}`;
// Chase views along the route: [name, metres along the lap].
const LAP = [['start', 20], ['bend', 270], ['chicane', 560], ['esplanade', 690], ['fullerton', 1130], ['stand', 2150], ['bayfront', 2300], ['final', 2830]];
// Other tracks: [id, metres along the route]. Tracks missing from this build are skipped.
const TRACKS = arg('track') ? [[arg('track').split(':')[0], arg('track').split(':')[1].split(',').map(Number)]] : [['river-run', [450, 1060, 1300]], ['chinatown-sprint', [250, 900, 1400]], ['supertree-loop', [350, 850, 1200]], ['skyline-glide', [1000, 1700, 2200]]];
const q = (id, t, more = '') => `mode=spectate&crowdAt=${id}&time=${t}${more ? '&' + more : ''}`;

let server;
if (!url) {
  const port = 5300 + Math.floor(Math.random() * 200);
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-vsync'].filter((a) => process.platform === 'darwin' || a !== '--use-angle=metal') });
const metrics = { shots: {}, clips: {} };

async function open(query, w = 1600, h = 900, manual = true) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('pageerror', e.message));
  await p.goto(`${url}/?hud=0&seed=11${manual ? '&manual=1' : ''}&${query}${extra ? '&' + extra : ''}`);
  await p.waitForFunction(() => window.__game);
  await p.evaluate(async () => { await __game.ready; await __game.settle(); });
  return p;
}
const run = (p, sec) => p.evaluate((s) => { for (let i = 0; i < Math.round(s * 30) - 1; i++) __crowds.sim.update(1 / 30); __game.step(1 / 30); }, sec);
const shot = async (p, name, query) => {
  await p.evaluate(() => __game.render(8));
  await p.screenshot({ path: `${out}/shots/${name}.jpg`, quality: 88 });
  metrics.shots[name] = { query, ...(await p.evaluate(() => __crowds.stats())) };
  console.log(name, metrics.shots[name].people, metrics.shots[name].visible);
};

const drive = (p, s, sec = 1.2) => p.evaluate(async ([s, sec]) => {
  __game.clearCamera(); await __game.teleport({ s }); __game.step(1 / 30); await __game.settle();
  for (let i = 0; i < sec * 30; i++) __game.step(1 / 30);
  await __game.settle(); __game.step(1 / 30);
}, [s, sec]);

async function clip(name, query, setup, each, sec = 8) {
  if (arg('clip') && !arg('clip').split(',').includes(name)) return;
  const p = await open(query, 1280, 720);
  if (setup) await p.evaluate(setup);
  await p.evaluate(() => { __crowds.resetMetrics(); __game.render(4); });
  const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-preset', 'fast', '-movflags', '+faststart', `${out}/clips/${name}.mp4`]);
  const done = new Promise((r) => ff.on('close', r));
  let ov = 0, n = 0;
  for (let i = 0; i < sec * 30; i++) {
    const b64 = await p.evaluate(([e, t]) => { if (e) (0, eval)(`(${e})`)(t); __game.step(1 / 30); return __game.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23); }, [each ? each.toString() : null, i / 30]);
    if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % 15 === 0) { const c = await p.evaluate(() => __crowds.sim.census()); ov += c.overlaps; n++; }
  }
  ff.stdin.end(); await done;
  metrics.clips[name] = { query, avgOverlaps: +(ov / n).toFixed(2), ...(await p.evaluate(() => __crowds.stats())) };
  console.log('clip', name, metrics.clips[name].minKartClearance ?? '');
  await p.close();
}

try {
  if (only.includes('race')) for (const [t, tag] of [[20, 'night'], [15, 'day']]) {
    const p = await open(race(t));
    for (const [name, s] of LAP) { await drive(p, s); await shot(p, `race-${tag}-${name}`, `${race(t)} (teleport s=${s}, +1.2 s)`); }
    // Close look at the first stand from the track.
    await drive(p, 40, 0.5);
    await p.evaluate(async () => {
      const rt = __game.ctx.race.track, a = [...__crowds.sim.fans.sets.values()].filter((q) => q.id.startsWith('tracks:')).sort((m, n) => n.shown - m.shown)[0];
      if (!a) return;
      const c = a.chunks[a.chunks.length >> 1], s = rt.project(c).s, e = rt.sampleAt(s - 22).center;
      await __game.setCamera([e.x, e.y + 2.2, e.z, c.x, c.y + 1, c.z], true, 50);
      __crowds.sim.fans.excite(c.x, c.z, 1.2, 80, 5);
      for (let i = 0; i < 40; i++) __crowds.sim.update(1 / 30);
      __game.step(1 / 30);
    });
    await shot(p, `race-${tag}-stand-close`, `${race(t)} (camera on the track facing the main stand)`);
    await p.close();
  }
  if (only.includes('tracks')) {
    metrics.tracks = {};
    for (const [id, list] of TRACKS) {
      if (!existsSync(`src/tracks/${id}/track.ts`)) continue;
      const query = `mode=race&track=${id}&autoplay=1&countdown=0&time=16`, p = await open(query);
      metrics.tracks[id] = [];
      for (const s of list) {
        await drive(p, s); await shot(p, `${id}-${s}`, `${query} (teleport s=${s}, +1.2 s)`);
        metrics.tracks[id].push(await p.evaluate((s) => {
          const S = __crowds.sim; let onTrack = 0;
          for (let i = 0; i < S.buf.count; i++) if (S.corridor?.onSurface(S.buf.x[i], S.buf.y[i], S.buf.z[i])) onTrack++;
          return { s, clearing: !!S.corridor, spectators: S.fans.shown, ambient: S.ambientN, onTrack };
        }, s));
      }
      console.log(id, JSON.stringify(metrics.tracks[id]));
      await p.close();
    }
  }
  if (only.includes('check')) {
    metrics.checks = {};
    // Real free-roam kart through Event Plaza.
    let p = await open('mode=freeroam&time=18.5&crowdScale=1.5');
    await p.evaluate(async () => { await __game.teleport({ x: 600, y: 4.2, z: -79, heading: -0.53 }); __game.step(1 / 30); await __game.settle(); __crowds.rewarm(); __crowds.resetMetrics(); });
    metrics.checks.freeroam = await p.evaluate(() => {
      const r = __game.ctx.race, k = r.sim.karts[r.focus], a = { ...k.pos }; let top = 0;
      for (let i = 0; i < 75; i++) { __game.step(1 / 30, { throttle: 0.7 }); top = Math.max(top, Math.hypot(k.vel.x, k.vel.z)); }
      return { topSpeed: +top.toFixed(1), metres: +Math.hypot(k.pos.x - a.x, k.pos.z - a.z).toFixed(1) };
    });
    await shot(p, 'freeroam-kart', 'mode=freeroam&time=18.5&crowdScale=1.5 (teleport 600,-79)');
    Object.assign(metrics.checks.freeroam, await p.evaluate(() => {
      for (let i = 0; i < 60; i++) __game.step(1 / 30, { throttle: 0.7 });
      const c = __crowds.sim.census(); return { people: c.people, dodges: c.dodges, lastResortSteps: c.lastResortSteps, minKartClearance: c.minKartClearance };
    }));
    await p.close();
    // On foot through the Merlion plaza.
    p = await open('mode=freeroam&walk=150,-405,60&time=17.5');
    await p.evaluate(async () => { for (let i = 0; i < 10; i++) __game.step(1 / 30); await __game.settle(); __crowds.rewarm(); });
    metrics.checks.onFoot = await p.evaluate(() => {
      const s = __crowds.sim, ex = __game.ctx.services.get('explore'), a = { ...ex.player().pos }; let near = 99;
      __game.setRawInput({ keys: ['KeyW'] });
      for (let i = 0; i < 90; i++) { __game.step(1 / 30); const q = ex.player().pos; for (let j = 0; j < s.buf.count; j++) near = Math.min(near, Math.hypot(s.buf.x[j] - q.x, s.buf.z[j] - q.z)); }
      const b = ex.player().pos; return { mode: ex.mode, tracked: s.hasWalker, metres: +Math.hypot(b.x - a.x, b.z - a.z).toFixed(1), nearest: +near.toFixed(2), people: s.n };
    });
    await shot(p, 'on-foot', 'mode=freeroam&walk=150,-405,60&time=17.5');
    await p.close();
    // Crossings shared with live traffic.
    p = await open('mode=spectate&time=17.5&crowdScale=2&cam=-180,40,-70,-180,4,-100', 640, 360);
    metrics.checks.traffic = await p.evaluate(async () => {
      const s = __crowds.sim, T = __game.ctx.services.get('traffic'), pipe = __game.ctx.services.get('pipeline');
      if (!T) return { live: false };
      const r = { live: !!s.traffic, cars: 0, crossers: 0, samples: 0, yieldSamples: 0, insideVehicle: 0, cases: [] };
      for (const [x, z] of [[-180, -100], [330, -760]]) {
        await __game.setCamera([x, 40, z + 30, x, 4, z], true, 55); __game.step(1 / 30); await __game.settle(); __crowds.rewarm();
        const C = [...new Set([...s.city.tiles.values()].flatMap((t) => t.edges))].filter((e) => e.cross), who = new Set();
        if (pipe) { const quiet = Object.create(pipe); quiet.render = () => {}; __game.ctx.services.provide('pipeline', quiet); }
        for (let k = 0; k < 450; k++) {
          __game.step(0.1);
          if (k % 3) continue;
          const V = T.near(x, z, 140).filter((v) => v.kind !== 'boat'); r.cars = Math.max(r.cars, V.length);
          for (const e of C) if (e.cross.release) r.yieldSamples++;
          for (let i = 0; i < s.hi; i++) {
            if (!s.mode[i]) continue;
            if (s.committed[i]) { r.samples++; who.add(s.uid[i]); }
            for (const v of V) {
              const dx = s.x[i] - v.pos.x, dz = s.z[i] - v.pos.z, fx = -Math.sin(v.heading), fz = -Math.cos(v.heading);
              if (Math.abs(s.y[i] - v.pos.y) < 2.5 && Math.abs(dx * fx + dz * fz) < v.length / 2 && Math.abs(dx * fz - dz * fx) < v.width / 2) {
                r.insideVehicle++;
                const e = s.edge[i];
                if (r.cases.length < 5) r.cases.push({ x: Math.round(s.x[i]), z: Math.round(s.z[i]), kind: v.kind, speed: +v.speed.toFixed(1), crossing: !!e?.cross, signal: !!e?.cross?.shared, group: s.groups[s.grp[i]]?.def.id ?? null });
              }
            }
          }
        }
        if (pipe) __game.ctx.services.provide('pipeline', pipe);
        r.crossers += who.size;
      }
      return r;
    });
    await p.close();
    console.log(metrics.checks);
  }
  if (only.includes('map')) {
    const p = await open(q('merlion', 12, 'crowdDebug=1'), 640, 360);
    const hours = [8.5, 13, 20];
    const r = await p.evaluate(async (hours) => (await import('/src/world/crowds/sim/densitymap.ts')).densityMap(__crowds.host, [-280, -1150, 900, 560], hours), hours);
    writeFileSync(`${out}/shots/density-map.jpg`, Buffer.from(r.url.split(',')[1], 'base64'));
    metrics.densityMap = Object.fromEntries(hours.map((h, i) => [h, r.counts[i]]));
    const z = await p.evaluate(async () => (await import('/src/world/crowds/sim/densitymap.ts')).densityMap(__crowds.host, [110, -480, 215, -320], [8.5, 13, 18.5]));
    writeFileSync(`${out}/shots/density-merlion.jpg`, Buffer.from(z.url.split(',')[1], 'base64'));
    console.log('map', r.counts);
    await p.close();
  }
  if (only.includes('shots')) {
    const first = q(HOT[0][0], HOT[0][1]);
    const p = await open(first);
    const pick = arg('shot') ? new RegExp(arg('shot')) : null;
    for (const [id, t, name] of HOT) {
      if (pick && !pick.test(name ?? id)) continue;
      await p.evaluate(async ([id, t]) => { __game.clearCamera(); await __game.setEnv({ time: t, weather: 'clear' }); await __crowds.goto(id); await __game.settle(); }, [id, t]);
      await run(p, 2); await shot(p, name ?? id, q(id, t));
    }
    for (const [name, t, cam, w = 'clear', fov = 55] of FIXED) {
      if (pick && !pick.test(name)) continue;
      await p.evaluate(async ([t, cam, w, fov]) => { await __game.setEnv({ time: t, weather: w }); await __game.setCamera(cam, true, fov); __game.step(1 / 30); await __game.settle(); __crowds.rewarm(); }, [t, cam, w, fov]);
      await run(p, 1); await shot(p, name, `mode=spectate&time=${t}&weather=${w}&cam=${cam.join(',')}`);
    }
    if (pick) { await p.close(); } else {
    // Nearest bus shelter to the last view, seen from across the kerb.
    const stop = await p.evaluate(async () => {
      const c = __crowds.sim.city; let best = null, bd = 1e9;
      for (const t of c.tiles.values()) for (const h of t.haunts) if (h.stop && h.slots.length) { const d = Math.hypot(h.x - 180, h.z - 790); if (d < bd) { bd = d; best = h; } }
      if (!best) return null;
      const q = best.slots[0], a = q.party[0].h, fx = -Math.sin(a), fz = -Math.cos(a);
      const cam = [best.x + fx * 7 - fz * 6, q.y + 2, best.z + fz * 7 + fx * 6, best.x, q.y + 1, best.z].map((v) => +v.toFixed(1));
      await __game.setEnv({ time: 8.5, weather: 'clear' }); await __game.setCamera(cam, true, 55); __game.step(1 / 30); await __game.settle(); __crowds.rewarm();
      return cam;
    });
    if (stop) { await run(p, 1); await shot(p, 'bus-stop', `mode=spectate&time=8.5&cam=${stop.join(',')}`); }
    await p.evaluate(() => __game.clearCamera());
    await p.evaluate(async () => { await __game.setEnv({ time: 15, weather: 'rain' }); await __crowds.goto('merlion'); await __game.settle(); });
    await run(p, 2); await shot(p, 'merlion-rain', q('merlion', 15, 'weather=rain'));
    await p.evaluate(async () => { await __game.setEnv({ time: 17.5, weather: 'clear' }); await __crowds.goto('merlion'); await __game.setCamera([205, 45, -375, 160, 4, -422]); });
    await shot(p, 'merlion-aerial', q('merlion', 17.5, 'cam=205,45,-375,160,4,-422'));
    await p.close();
    }
  }
  if (only.includes('clips')) {
    await clip('race-start', 'mode=race&track=marina-night&autoplay=1&time=20', null, null, 9);
    await clip('race-lap', race(15), async () => { await __game.teleport({ s: 440 }); __game.step(1 / 30); await __game.settle(); for (let i = 0; i < 20; i++) __game.step(1 / 30); }, null, 8);
    await clip('flow-helix', q('helix', 18.3), async () => { const f = { ...__game.ctx.game.traversal.focus }; await __game.setCamera([f.x + 0.6, f.y + 2.6, f.z + 6, 846.5, f.y + 1, -505], true, 55); });
    await clip('plaza-flow', q('event-plaza', 18), async () => { await __game.setCamera([600, 9, -100, 600, 5, -140], true, 55); __game.step(1 / 30); await __game.settle(); __crowds.rewarm(); }, null, 8);
    // Side-on view of walkers stepping out of a kart's way.
    await clip('kart-pass', q('merlion', 14), async () => {
      const c = __crowds, y = 4.1, A = [128, -405], B = [170, -405];
      const P = (d, o = 0) => [A[0] + d, A[1] + o];
      await __game.setCamera([146, y + 3.4, -397, 153, y + 0.3, -406], true, 50);
      __game.step(1 / 30); await __game.settle();
      for (let d = 0; d <= 44; d += 4) c.clearNear(A[0] + d, A[1], 7);
      c.clearNear(147, -398, 7);
      c.spawnParty([P(22, -0.8), P(60, -0.8)], 2, 4, 'tourist');
      c.spawnParty([P(30, 0.6), P(-10, 0.6)], 2, 4, 'family');
      c.spawnParty([P(27, -4.5), P(27, 20)], 1, 4, 'mixed');
      c.kartPass(A, B, 6, { y, delay: 0.3 });
    }, null, 7);
    if (arg('clip')) await clip('sandbox', 'sandbox=crowds-service&time=16', async () => { __crowds.kartPass([-40, 0.2], [40, 0.2], 8, { y: 0, delay: 0.5 }); await __game.setCamera([-1, 7.5, 13.5, 1, 0, -7], false, 60); }, (t) => { if (Math.abs(t - 3) < 0.01) __crowds.handles[2].setCount(16); if (Math.abs(t - 6) < 0.01) __crowds.handles[2].setCount(36); }, 10);
  }
  if (only.includes('perf')) {
    const p = await open(q('event-plaza', 20, 'crowdScale=1.6'), 1280, 720);
    metrics.inBrowser = await p.evaluate(() => {
      const s = __crowds.sim, t = [];
      for (let i = 0; i < 200; i++) s.update(1 / 60);
      for (let i = 0; i < 600; i++) { const a = performance.now(); s.update(1 / 60); t.push(performance.now() - a); }
      t.sort((a, b) => a - b);
      return { people: s.n, avgMs: +(t.reduce((a, b) => a + b, 0) / t.length).toFixed(3), p95Ms: +t[570].toFixed(3), p99Ms: +t[594].toFixed(2), maxMs: +t[599].toFixed(2) };
    });
    console.log(metrics.inBrowser);
    await p.close();
    const rp = await open(race(20), 1280, 720);
    await drive(rp, 30, 0.5);
    metrics.raceInBrowser = await rp.evaluate(() => {
      const s = __crowds.sim, avg = (fn) => { const a = performance.now(); for (let i = 0; i < 600; i++) fn(); return +((performance.now() - a) / 600).toFixed(3); };
      const spectatorsMs = avg(() => { s.fans.update(1 / 60, s.fx, s.fy, s.fz, s.dirX, s.dirZ, 1900); s.fans.write(s.buf, s.n, s.out, 1 / 60); });
      return { spectators: s.fans.shown, spectatorsMs, totalMs: avg(() => s.update(1 / 60)) };
    });
    // Cost while driving, including streaming and onlooker placement.
    metrics.raceInBrowser.driving = await rp.evaluate(() => {
      const h = __crowds.host, u = h.update.bind(h); let t = 0, n = 0, fans = 0;
      h.update = (f) => { const a = performance.now(); u(f); t += performance.now() - a; n++; fans += h.sim.fans.shown; };
      const pipe = __game.ctx.services.get('pipeline');
      if (pipe) { const quiet = Object.create(pipe); quiet.render = () => {}; __game.ctx.services.provide('pipeline', quiet); }
      for (let i = 0; i < 600; i++) __game.step(1 / 60);
      if (pipe) __game.ctx.services.provide('pipeline', pipe);
      h.update = u;
      return { ms: +(t / n).toFixed(3), spectators: Math.round(fans / n) };
    });
    console.log(metrics.raceInBrowser); await rp.close();
    // Frame cost with and without crowds in the same view.
    metrics.withWithout = {};
    for (const [k, more] of [['with', ''], ['without', '&without=crowds']]) {
      const r = await open(`mode=spectate&time=17.8&cam=146,5.7,-424,172,5,-420${more}`, 1280, 720, false);
      await new Promise((res) => setTimeout(res, 4000));
      // perf() reports the last frame, and shadow passes vary between frames, so average over time.
      metrics.withWithout[k] = await r.evaluate(async () => {
        const acc = { fps: 0, updateMs: 0, renderMs: 0, draws: 0, triangles: 0 }, N = 240;
        for (let i = 0; i < N; i++) {
          await new Promise(requestAnimationFrame);
          const f = __game.perf();
          acc.fps += f.fps / N; acc.updateMs += f.updateMs / N; acc.renderMs += f.renderMs / N; acc.draws += f.drawCalls / N; acc.triangles += f.triangles / N;
        }
        return { fps: Math.round(acc.fps), updateMs: +acc.updateMs.toFixed(2), renderMs: +acc.renderMs.toFixed(2), draws: Math.round(acc.draws), triangles: Math.round(acc.triangles), crowdTriangles: window.__crowds?.stats().triangles ?? 0 };
      });
      await r.close();
    }
    console.log(metrics.withWithout);
  }
} finally {
  writeFileSync(`${out}/capture-metrics.json`, JSON.stringify(metrics, null, 1));
  await browser.close(); server?.kill();
}
