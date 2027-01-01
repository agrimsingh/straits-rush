// Capture and measure race spectators on every track in the build. Run from the repo root:
//   node src/world/crowds/sim/capture-race.mjs --out out/race-crowds [--only shots,clips,perf] [--track id,id] [--quality ultra] [--first 1] [--reactions 1] [--url http://127.0.0.1:5173]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { FIXED } from './capture-fixed.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', 'out/race-crowds'), only = arg('only', 'shots,clips,perf').split(',');
let url = arg('url');
mkdirSync(`${out}/shots`, { recursive: true }); mkdirSync(`${out}/clips`, { recursive: true });
let server;
if (!url) {
  const port = 5300 + Math.floor(Math.random() * 200);
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
const M = { tracks: {}, shots: {}, clips: {}, perf: {} };

async function open(query, w = 1600, h = 900) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('pageerror', e.message));
  await p.goto(`${url}/?hud=0&seed=11&manual=1&${query}`);
  await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
  await p.evaluate(async () => { await __game.ready; await __game.settle(); });
  return p;
}

const shot = async (p, name, query) => {
  await p.evaluate(() => __game.render(8));
  await p.screenshot({ path: `${out}/shots/${name}.jpg`, quality: 88 });
  M.shots[name] = { query, ...(await p.evaluate(() => __crowds.stats())) };
  console.log(name, M.shots[name].people, M.shots[name].visible);
};
// [track, [[metres along the route or [x, z], hour]]]
const TRACKS = [
  ['marina-night', [[[690, -743], 20], [2733, 16]]],
  ['river-run', [[[-653, -266], 17.8], [1252, 16]]],
  ['chinatown-sprint', [[460, 15], [1380, 16]]],
  ['supertree-loop', [[[1343, 29], 19.6], [659, 16]]],
  ['skyline-glide', [[135, 18.5], [898, 16]]],
].filter(([id]) => existsSync(`src/tracks/${id}/track.ts`) && (!arg('track') || arg('track').split(',').includes(id)));
const tier = arg('quality', 'medium');
const query = (id, t, q = tier) => `mode=race&track=${id}&autoplay=1&countdown=0&time=${t}&quality=${q}`;
const along = (p, at) => p.evaluate((at) => {
  if (typeof at === 'number') return at;
  const L = __game.outline(2)[0]; let b = 0, d = 1e9;
  L.center.forEach((q, i) => { const e = Math.hypot(q.x - at[0], q.z - at[1]); if (e < d) { d = e; b = i; } });
  return Math.round(L.s[b]);
}, at);
const drive = (p, s, sec = 1) => p.evaluate(async ([s, sec]) => {
  __game.clearCamera(); await __game.teleport({ s }); __game.step(1 / 30); await __game.settle();
  for (let i = 0; i < sec * 30; i++) __game.step(1 / 30);
  await __game.settle(); __game.step(1 / 30);
}, [s, sec]);
/** Look from the track at a well-filled group of standing spectators ahead. */
const closeUp = (p) => p.evaluate(async () => {
  const S = __crowds.sim, F = S.fans, rt = __game.ctx.race.track;
  let best = null, bs = -1e9;
  for (const set of F.sets.values()) for (const c of set.chunks) {
    if (!c.on || set.kind[c.a] || !set.id.startsWith('crowds:')) continue;
    const d = Math.hypot(c.x - S.fx, c.z - S.fz);
    if (d > 140) continue;
    const q = rt.project(c), m = rt.sampleAt(q.s).center, off = Math.hypot(m.x - c.x, m.z - c.z);
    const score = Math.min(30, c.b - c.a) - off * 0.5 - Math.abs(m.y - c.y) * 3;
    if (score > bs) { bs = score; best = { c, s: q.s }; }
  }
  if (!best) return null;
  const { c, s } = best, q = rt.sampleAt(rt.loop || s > 16 ? s - 10 : s + 10), e = q.center, l = Math.hypot(c.x - e.x, c.z - e.z), k = Math.min(q.halfWidth * 0.8, Math.max(0, l - 14)) / (l || 1);
  const cam = [e.x + (c.x - e.x) * k, Math.max(e.y, c.y) + 2.8, e.z + (c.z - e.z) * k, c.x, c.y + 0.8, c.z].map((v) => +v.toFixed(1));
  await __game.setCamera(cam, true, 45); __game.step(1 / 30); await __game.settle();
  window.__at = [c.x, c.z];
  F.excite(c.x, c.z, 0.8, 60, 6);
  for (let i = 0; i < 45; i++) S.update(1 / 30);
  __game.step(1 / 30);
  return cam;
});
/** Placement checks over the standing spectators around the camera. */
const audit = (p) => p.evaluate(async () => {
  const S = __crowds.sim, F = S.fans, H = __crowds.host, { CLIPS } = await import('/src/world/crowds/shared/contract.ts');
  const P = await import('/src/world/crowds/sim/planting.ts');
  const r = { spectators: F.shown, ambient: S.ambientN, onTrack: 0, inPlanting: 0, checked: 0, floorChecked: 0, floorWithin8cm: 0, clips: {} };
  for (let i = 0; i < S.buf.count; i++) if (S.corridor?.onSurface(S.buf.x[i], S.buf.y[i], S.buf.z[i])) r.onTrack++;
  const weed = P.plantedIn && S.city.src.plants ? P.plantedIn(S.city.src.plants, S.fx - 200, S.fz - 200, S.fx + 200, S.fz + 200) : null;
  const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /deps\/three\.js/.test(n));
  let T = null, meshes = [];
  if (u) { T = await import(u); __game.ctx.cityRoot.getObjectByName('roads')?.traverse((m) => { if (m.isMesh && /^roads:(solid|ground|structures)/.test(m.name) && !/pits/.test(m.name)) meshes.push(m); }); }
  const rc = T && new T.Raycaster();
  for (const set of F.sets.values()) {
    const area = F.kit?.find((a) => `tracks:${a.id}` === set.id), line = set.id.startsWith('crowds:') || area?.kind === 'line';
    for (let i = 0; i < set.n; i++) {
      if (set.live[i] !== 1) continue;
      const k = CLIPS[set.clip[i]]; r.clips[k] = (r.clips[k] ?? 0) + 1;
      if (!line || set.kind[i] & 3 || Math.hypot(set.x[i] - S.fx, set.z[i] - S.fz) > 150) continue;
      r.checked++;
      if (weed?.(set.x[i], set.y[i], set.z[i])) r.inPlanting++;
      if (rc && r.checked % 4 === 0 && r.floorChecked < 60) {
        rc.set(new T.Vector3(set.x[i], set.y[i] + 0.6, set.z[i]), new T.Vector3(0, -1, 0)); rc.far = 2;
        const h = rc.intersectObjects(meshes, false)[0];
        if (h) { r.floorChecked++; if (Math.abs(h.point.y - set.y[i]) < 0.08) r.floorWithin8cm++; }
      }
    }
  }
  r.removedFromPlanting = F.weeded ?? 0;
  r.measureMs = Math.round(H.scene?.stats.ms ?? 0);
  return r;
});
/** Drive on and count spectators that appear or vanish at once in front of the camera. */
const cruise = (p, sec) => p.evaluate((sec) => {
  const h = __crowds.host, S = h.sim, F = S.fans, u = h.update.bind(h), t = [];
  h.update = (f) => { const a = performance.now(); u(f); t.push(performance.now() - a); };
  const ctx = __game.ctx, pipe = ctx.services.get('pipeline');
  if (pipe) { const q = Object.create(pipe); q.render = () => {}; ctx.services.provide('pipeline', q); }
  let prev = new Map(), pops = 0, fans = 0, amb = 0, top = 0;
  const N = sec * 60;
  for (let k = 0; k < N; k++) {
    __game.step(1 / 60);
    const now = new Map();
    for (const set of F.sets.values()) for (let i = 0; i < set.n; i++) if (set.live[i]) now.set(set.uid[i], [set.x[i], set.z[i], set.fade[i]]);
    const seen = ([x, z, f]) => { const dx = x - S.fx, dz = z - S.fz, d = Math.hypot(dx, dz); return f > 0.5 && d < 120 && dx * S.dirX + dz * S.dirZ > d * 0.6; };
    if (k > 100) { for (const [id, v] of prev) if (!now.has(id) && seen(v)) pops++; for (const [id, v] of now) if (!prev.has(id) && seen(v)) pops++; }
    prev = now; fans += F.shown; amb += S.ambientN;
    const me = ctx.race.sim.karts[ctx.race.focus]; top = Math.max(top, Math.hypot(me.vel.x, me.vel.z));
  }
  if (pipe) ctx.services.provide('pipeline', pipe);
  h.update = u;
  const avg = t.reduce((a, b) => a + b, 0) / t.length; t.sort((a, b) => a - b);
  return { avgMs: +avg.toFixed(3), p95Ms: +t[Math.floor(t.length * 0.95)].toFixed(2), p99Ms: +t[Math.floor(t.length * 0.99)].toFixed(2), maxMs: +t[t.length - 1].toFixed(1), spectators: Math.round(fans / N), ambient: Math.round(amb / N), popsInView: pops, topSpeed: Math.round(top) };
}, sec);
async function clip(p, name, setup, sec, each) {
  const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-preset', 'fast', '-movflags', '+faststart', `${out}/clips/${name}.mp4`]);
  const done = new Promise((r) => ff.on('close', r));
  for (let i = 0; i < sec * 30; i++) {
    const b64 = await p.evaluate(([e, i]) => { if (e) (0, eval)(`(${e})`)(i); __game.step(1 / 30); return __game.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23); }, [each ? each.toString() : null, i]);
    if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await done;
  M.clips[name] = { setup, ...(await p.evaluate(() => __crowds.stats())) };
  console.log('clip', name);
}

try {
  for (const [id, views] of TRACKS) {
    if (only.includes('shots')) {
      const p = await open(query(id, views[0][1]));
      const R = (M.tracks[id] = { views: [], branches: {} });
      for (const [i, [at, t]] of views.entries()) {
        if (arg('first') && i) break;
        await p.evaluate((t) => __game.setEnv({ time: t, weather: 'clear' }), t);
        const s = await along(p, at);
        await drive(p, s);
        await shot(p, `${id}-${s}`, `${query(id, t)} (teleport s=${s}, +1 s)`);
        R.views.push({ s, ...(await audit(p)) });
        if (i === 1) { const cam = await closeUp(p); if (cam) await shot(p, `${id}-close`, `${query(id, t)} (teleport s=${s}, camera ${cam.join(',')})`); }
      }
      const br = arg('first') ? [] : await p.evaluate(async () => ((await import('/src/world/crowds/sim/routehints.ts')).branchesOf?.(__game.ctx.race.track) ?? []).map((b) => ({ id: b.id, mid: b.main(b.length / 2) })));
      let shown = false;
      for (const b of br) {
        await drive(p, b.mid, 0.2);
        const n = await p.evaluate(async ([id, show]) => {
          const H = __crowds.host, { onlookers } = await import('/src/world/crowds/sim/onlookers.ts');
          if (!H.site) return 0;
          const site = { ...H.site, hints: () => ({ share: 0, wanted: false, hushed: true }), branches: H.site.branches.filter((q) => q.b.id === id) };
          const spots = [...H.sim.city.tiles.values()].flatMap((t) => onlookers(site, t));
          if (spots.length < 60 || !show) return spots.length;
          const c = spots[spots.length >> 1].pos, rt = __game.ctx.race.track, br = site.branches[0].b;
          let best = 1e9, at = 0;
          for (let s = 0; s < br.length; s += 2) { const q = rt.sampleAt(br.main(s), id).center, d = Math.hypot(q.x - c.x, q.z - c.z); if (d < best) { best = d; at = s; } }
          const e = rt.sampleAt(br.main(Math.max(2, at - 12)), id).center;
          await __game.setCamera([e.x, Math.max(e.y, c.y) + 3, e.z, c.x, c.y + 1, c.z], true, 50); __game.step(1 / 30); await __game.settle(); __crowds.rewarm(); __game.step(1 / 30);
          return spots.length;
        }, [b.id, !shown]);
        R.branches[b.id] = n;
        if (n >= 60 && !shown) { shown = true; await shot(p, `${id}-branch-${b.id}`, `${query(id, views[1][1])} (camera on branch ${b.id})`); }
      }
      console.log(id, JSON.stringify(R));
      await p.close();
    }
    if (only.includes('perf')) {
      const p = await open(query(id, 16), 640, 360);
      await drive(p, 30, 0.5);
      const still = await p.evaluate(() => { const s = __crowds.sim; for (let i = 0; i < 120; i++) s.update(1 / 60); const a = performance.now(); for (let i = 0; i < 600; i++) s.update(1 / 60); return { spectators: s.fans.shown, ms: +((performance.now() - a) / 600).toFixed(3) }; });
      M.perf[id] = { still, driving: await cruise(p, 12) };
      console.log(id, JSON.stringify(M.perf[id]));
      await p.close();
    }
  }
  if (only.includes('clips')) {
    const has = (id) => TRACKS.some(([t]) => t === id);
    const other = has('chinatown-sprint') ? 'chinatown-sprint' : 'marina-night';
    if (has('marina-night') && !arg('reactions')) {
      const p = await open(query('marina-night', 16), 1280, 720);
      await drive(p, 440, 0.7);
      await clip(p, 'drive-marina-night', `${query('marina-night', 16)} from s=440`, 8);
      await p.close();
    }
    if (has(other) && (other !== 'marina-night' || !existsSync('src/tracks/chinatown-sprint/track.ts'))) {
      const p = await open(query(other, 16), 1280, 720), s = other === 'marina-night' ? 2733 : 1380;
      if (!arg('reactions')) { await drive(p, s, 0.7); await clip(p, `drive-${other}-${s}`, `${query(other, 16)} from s=${s}`, 7); }
      const fixed = FIXED.find((v) => v[1] === other && v[0].startsWith('close-hotspot'));
      await drive(p, fixed ? fixed[2] : s, 0.3);
      const cam = fixed ? await p.evaluate(async (cam) => {
        await __game.setCamera(cam, true, 50); __game.step(1 / 30); await __game.settle();
        window.__at = [cam[3], cam[5]];
        __crowds.sim.fans.excite(cam[3], cam[5], 0.8, 60, 6);
        for (let i = 0; i < 45; i++) __crowds.sim.update(1 / 30);
        __game.step(1 / 30);
        return cam;
      }, fixed[4]) : await closeUp(p);
      if (cam) await clip(p, `reactions-${other}`, `${query(other, 16)} camera ${cam.join(',')}; a cheer every 4 s`, 8, (i) => { if (i % 120 === 60) __crowds.sim.fans.excite(window.__at[0], window.__at[1], 1, 60, 2.5); });
      await p.close();
    }
  }
} finally {
  writeFileSync(`${out}/race-crowds-${arg('track', 'all')}-${only.join('-')}-${tier}.json`, JSON.stringify(M, null, 1));
  await browser.close(); server?.kill();
}
