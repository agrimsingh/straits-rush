// Capture and measure indoor crowds and on-foot avoidance. Run from the root of any checkout (main or a branch):
//   node <path>/capture-indoor.mjs --out out/indoor-crowds [--only shots,clips,avoid,perf] [--pick id,id] [--place id,id]
//        [--size 1600x900] [--quality medium] [--url http://127.0.0.1:5173] [--query k=v]
// Shots use the lookdev indoor views in tools/lookdev/indoor.json, staged as tools/lookdev/run.ts stages them.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const { chromium } = createRequire(resolve('package.json'))('playwright-core');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', 'out/indoor-crowds'), only = arg('only', 'shots,clips,avoid,perf').split(','), extra = arg('query', ''), tier = arg('quality', 'medium');
const [W, H] = arg('size', '1600x900').split('x').map(Number), pick = arg('pick')?.split(','), places = arg('place')?.split(',');
// One closer look at a bench, which the lookdev views only show from afar.
const MORE = [{ id: 'dome-bench', kind: 'indoor', place: 'flower-dome', time: 13, eye: [1345.2, 5.8, -152.6], at: [1339.8, 5.0, -150.6], fov: 60, ref: 'commons-148559434' }];
const VIEWS = [...JSON.parse(readFileSync('tools/lookdev/indoor.json', 'utf8')).shots, ...MORE].filter((v) => v.kind === 'indoor' && (!pick || pick.includes(v.id)) && (!places || places.includes(v.place)));
const CLIPS = ['maxwell-aisle', 'dome-path'];
mkdirSync(`${out}/shots`, { recursive: true }); mkdirSync(`${out}/clips`, { recursive: true });

let url = arg('url'), server;
if (!url) {
  const port = 5300 + Math.floor(Math.random() * 200);
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const launch = () => chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb'].filter((a) => process.platform === 'darwin' || a !== '--use-angle=metal') });
let browser = await launch();
const M = { quality: tier, shots: {}, venues: {}, clips: {}, avoid: {}, perf: {} };
const query = (v) => `mode=freeroam&walk=${v.place}&bob=0&time=${v.time}&weather=clear&quality=${tier}`;

async function load(q, w, h) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.error('pageerror', e.message));
  await p.goto(`${url}/?hud=0&seed=11&manual=1&${q}${extra ? '&' + extra : ''}`);
  await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
  await p.evaluate(async () => { await __game.ready; await __game.settle(); });
  return p;
}
// The game carries on without a system whose module failed to load, which leaves out lighting and interiors.
const fault = (p) => p.evaluate(() => __game.ctx.renderer.getContext().isContextLost() ? 'WebGL context lost' : __game.app?.errors?.find((e) => /dynamically imported module/.test(e.message))?.message);
const intact = async (p) => { const bad = await fault(p); if (bad) throw new Error(bad); };
async function open(q, w = W, h = H) {
  for (let t = 0; ; t++) {
    const p = await load(q, w, h);
    const bad = await fault(p);
    if (!bad) return p;
    if (t > 2) throw new Error(bad);
    // A cold GPU can time out on the first heavy frame; a lighter venue in the same browser warms it up.
    console.error(bad + ', retrying', q);
    await browser.close(); browser = await launch();
    await (await load(`mode=freeroam&walk=maxwell&bob=0&time=12.5&weather=clear&quality=${tier}`, 1280, 720)).close();
  }
}
const quiet = (p, n) => p.evaluate((n) => {
  const ctx = __game.ctx, pipe = ctx.services.get('pipeline');
  if (pipe) { const q = Object.create(pipe); q.render = () => {}; ctx.services.provide('pipeline', q); }
  try { for (let i = 0; i < n; i++) __game.step(1 / 30); } finally { if (pipe) ctx.services.provide('pipeline', pipe); }
}, n);

async function stage(p, v) {
  const cam = await p.evaluate(async (o) => {
    const sv = __game.ctx.services, ex = sv.get('explore'), tr = window.__transit;
    ex?.debug?.hints?.(false);
    __game.clearCamera?.();
    await sv.get('interiors')?.preload?.(o.place);
    let pose;
    if (o.stationView) {
      await tr.load(o.place);
      pose = await tr.view(o.stationView, o.fov, o.place);
      for (let i = 0; i < 4; i++) tr.summon(i, -8, o.place);
    }
    if (!o.stationView || (o.eye && o.at)) { const [x, y, z] = o.eye, [tx, ty, tz] = o.at; pose = { pos: { x, y, z }, target: { x: tx, y: ty, z: tz }, fov: o.fov ?? 64 }; }
    const { pos, target } = pose, dx = target.x - pos.x, dz = target.z - pos.z, l = Math.hypot(dx, dz) || 1;
    await ex?.walk?.({ pos: { x: pos.x - (dx / l) * 0.6, y: pos.y - 1.6, z: pos.z - (dz / l) * 0.6 }, heading: Math.atan2(-dx, -dz) }, { fade: false });
    const c = [pos.x, pos.y, pos.z, target.x, target.y, target.z, pose.fov];
    await __game.setCamera(c.slice(0, 6), true, c[6]);
    __game.step(1 / 30); await __game.settle();
    return c;
  }, v);
  await quiet(p, 30);
  await p.evaluate(async () => { await __game.settle(); __game.render(10); });
  await intact(p);
  return cam.map((c) => +c.toFixed(2));
}

/** Grouping of the placed people of a venue, or of those in view within 30 m (walls are ignored). */
const measure = (p, place, inView) => p.evaluate(async ([place, inView]) => {
  const S = __crowds.sim, cam = __game.ctx.camera, { CLIPS, BODY } = await import('/src/world/crowds/shared/contract.ts');
  const SIT = new Set(['sit', 'eat', 'drink', 'sitphone', 'kneel']), P = [], v = cam.position.clone();
  const groups = {};
  for (const g of S.groups) {
    if (!g?.active || g.parented || !g.def.id.includes(place)) continue;
    groups[g.def.id] = g.live;
    for (const i of g.agents) {
      const c = CLIPS[S.idle[i]], m = S.mode[i];
      if (m === 1 && (c === 'work' || c === 'hold')) continue;
      v.set(S.x[i], S.y[i] + 1, S.z[i]);
      const far = v.distanceTo(cam.position);
      if (inView) {
        if (far > 30) continue;
        v.project(cam);
        if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1) continue;
      }
      P.push({ x: S.x[i], y: S.y[i], z: S.z[i], h: S.h[i], far, k: m === 1 ? (SIT.has(c) ? 'sit' : 'stand') : 'walk', child: S.body[i] === BODY.child });
    }
  }
  const n = P.length, lab = P.map((_, i) => i), nn = P.map(() => 99), find = (i) => (lab[i] === i ? i : (lab[i] = find(lab[i])));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = P[i], b = P[j];
    if (Math.abs(a.y - b.y) > 1.2) continue;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    nn[i] = Math.min(nn[i], d); nn[j] = Math.min(nn[j], d);
    if ((a.k === 'walk') === (b.k === 'walk') && d < (a.k === 'sit' || b.k === 'sit' ? 1.9 : 1.6)) lab[find(i)] = find(j);
  }
  const size = {}; for (let i = 0; i < n; i++) { const r = find(i); size[r] = (size[r] ?? 0) + 1; }
  const r2 = (x) => (Number.isFinite(x) ? +x.toFixed(2) : null), of = (k) => P.map((q, i) => i).filter((i) => !k || P[i].k === k);
  const share = (l, f) => r2(l.filter(f).length / l.length), sz = (i) => size[find(i)];
  const cells = {}; for (const q of P) { const k = `${Math.floor(q.x / 8)},${Math.floor(q.z / 8)},${Math.round(q.y / 3)}`; cells[k] = (cells[k] ?? 0) + 1; }
  const cv = Object.values(cells), mean = n / cv.length;
  // Diners per table: seats whose gazes meet at one point.
  const T = [];
  for (const i of of('sit')) {
    const q = P[i], fx = -Math.sin(q.h), fz = -Math.cos(q.h), x = q.x + fx * 0.8, z = q.z + fz * 0.8;
    const t = T.find((t) => Math.hypot(t.x - x, t.z - z) < 0.5 && Math.abs(t.y - q.y) < 1);
    if (t) t.n++; else T.push({ x, y: q.y, z, n: 1 });
  }
  const near = P.filter((q) => q.far < 15);
  return {
    people: n, seated: of('sit').length, standing: of('stand').length, walking: of('walk').length,
    inCompany: share(of(), (i) => sz(i) > 1), walkingInCompany: share(of('walk'), (i) => sz(i) > 1),
    seatedInCompany: share(of('sit'), (i) => sz(i) > 1), seatedIn3Plus: share(of('sit'), (i) => sz(i) > 2),
    nearest: n > 1 && nn[0] < 99 ? r2(nn.slice().sort((a, b) => a - b)[n >> 1]) : null,
    unevenness: cv.length > 1 ? r2(Math.sqrt(cv.reduce((t, c) => t + (c - mean) ** 2, 0) / cv.length) / mean) : null,
    meanParty: r2(n / Object.keys(size).length),
    perTable: r2(of('sit').length / T.length),
    loneChildren: of().filter((i) => P[i].child && sz(i) === 1).length,
    ...(inView ? { onFootWithin15m: near.filter((q) => q.k !== 'sit').length, seatedWithin15m: near.filter((q) => q.k === 'sit').length } : { groups }),
  };
}, [place, inView]);

async function clip(p, name, sec, each, setup, still = -1) {
  const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-preset', 'fast', '-movflags', '+faststart', `${out}/clips/${name}.mp4`]);
  const done = new Promise((r) => ff.on('close', r));
  for (let i = 0; i < sec * 30; i++) {
    const b64 = await p.evaluate(([e, i]) => { if (e) (0, eval)(`(${e})`)(i); __game.step(1 / 30); return __game.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23); }, [each ? each.toString() : null, i]);
    const jpg = Buffer.from(b64, 'base64');
    if (i === still) writeFileSync(`${out}/shots/${name}.jpg`, jpg);
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await done;
  await intact(p);
  M.clips[name] = setup; console.log('clip', name);
}

/** An identical staged crowd along the widest path of a venue, met by the on-foot player. */
const avoidSetup = (p, kind) => p.evaluate(async (kind) => {
  const ctx = __game.ctx, sv = ctx.services, ex = sv.get('explore'), svc = sv.get('crowds'), S = __crowds.sim;
  const A = (window.__avoid ??= {});
  if (!A.line) {
    let best = null;
    for (const g of S.groups) if (g?.active && !g.parented) for (const q of g.def.paths ?? []) {
      if ((q.kind ?? 'walk') !== 'walk' || q.loop) continue;
      const at = [0];
      for (let i = 1; i < q.points.length; i++) at.push(at[i - 1] + Math.hypot(q.points[i].x - q.points[i - 1].x, q.points[i].z - q.points[i - 1].z));
      const l = at.at(-1);
      if (l < 26 || q.points.some((v) => Math.abs(v.y - q.points[0].y) > 0.3)) continue;
      const sc = (q.width ?? 2) * 10 + Math.min(l, 40) * 0.1;
      if (!best || sc > best.sc) best = { pts: q.points.map((v) => ({ ...v })), at, l: Math.min(l, 40), sc, w: q.width ?? 2, light: g.def.lighting };
    }
    if (!best) return null;
    A.line = best;
    // The run carries on through wide paths that meet end to end, so it lasts the whole clip.
    const flat = [];
    for (const g of S.groups) if (g?.active && !g.parented) for (const q of g.def.paths ?? []) {
      if ((q.kind ?? 'walk') === 'walk' && !q.loop && (q.width ?? 2) >= 3 && q.points.length > 1 && q.points.every((v) => Math.abs(v.y - best.pts[0].y) < 0.3)) flat.push(q.points.map((v) => ({ ...v })));
    }
    const meets = (u, v) => Math.hypot(u.x - v.x, u.z - v.z) < 1.5;
    let run = best.pts;
    const before = flat.find((q) => meets(q.at(-1), run[0]) && !meets(q[0], run.at(-1)));
    if (before) run = [...before, ...run.slice(1)];
    const after = flat.find((q) => meets(q[0], run.at(-1)) && !meets(q.at(-1), run[0]));
    if (after) run = [...run, ...after.slice(1)];
    const cum = [0];
    for (let i = 1; i < run.length; i++) cum.push(cum[i - 1] + Math.hypot(run[i].x - run[i - 1].x, run[i].z - run[i - 1].z));
    A.runLine = { ...best, pts: run, at: cum, l: Math.min(cum.at(-1), 75) };
    for (const g of S.groups) if (g) g.handle.setVisible(false);
    // Stand-in for the avatar, which the game does not draw yet.
    const T = await import('/node_modules/.vite/deps/three.js').catch(() => null);
    let body = null;
    if (T) {
      body = new T.Mesh(new T.CapsuleGeometry(0.25, 1.2, 6, 16), new T.MeshBasicMaterial({ color: 0x2a5caa }));
      ctx.scene.add(body);
    }
    if (!ex.rig) ex.setViewRig((pl) => { body?.position.set(pl.pos.x, pl.pos.y + 0.87, pl.pos.z); });
    else body?.removeFromParent();
    ex.setView('third');
  }
  for (const h of A.h ?? []) h.release();
  A.h = [];
  const { pts, at: cum, l, w, light } = kind === 'run' ? A.runLine : A.line, a = pts[0];
  const seg = (s) => { let i = 0; while (i < pts.length - 2 && cum[i + 1] < s) i++; return i; };
  const dir = (s) => { const i = seg(s), d = cum[i + 1] - cum[i]; return [(pts[i + 1].x - pts[i].x) / d, (pts[i + 1].z - pts[i].z) / d]; };
  const at = (s, o = 0) => { const i = seg(s), [ux, uz] = dir(s), t = s - cum[i]; return { x: pts[i].x + ux * t - uz * o, y: a.y, z: pts[i].z + uz * t + ux * o }; };
  const along = (p) => {
    let best = 1e9, s = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ux, uz] = dir(cum[i]), rx = p.x - pts[i].x, rz = p.z - pts[i].z, t = Math.max(0, Math.min(cum[i + 1] - cum[i], rx * ux + rz * uz)), d = Math.hypot(rx - ux * t, rz - uz * t);
      if (d < best) { best = d; s = cum[i] + t; }
    }
    return s;
  };
  const base = { owner: 'capture', fixedCount: true, indoor: true, style: 'visitor', lighting: light, radius: 200 };
  __game.clearCamera?.(); ex.debug.input(null);
  const s0 = kind === 'run' ? 2 : 12, [ux, uz] = dir(s0), yaw = Math.atan2(-ux, -uz);
  let face = yaw, going = kind === 'run';
  await ex.walk({ pos: at(s0), heading: yaw }, { fade: false });
  ex.debug.view(yaw, -0.12);
  __game.step(1 / 30);
  if (kind === 'run') {
    const half = Math.min(1.2, w / 2 - 0.3);
    // Walkers in successive stretches and bystanders spaced out, so encounters last to the end of the run.
    const parts = Math.max(2, Math.round(l / 16));
    for (let k = 0; k < parts; k++) {
      const s1 = (l * (k + 1)) / parts, s2 = (l * k) / parts, n = Math.ceil((s1 - s2) / 2);
      A.h.push(svc.place({ ...base, id: `capture:run${k}`, count: 4, seed: 4 + k * 3, paths: [{ points: Array.from({ length: n + 1 }, (_, q) => at(s1 - ((s1 - s2) * q) / n)), width: Math.min(w, 4), both: true, recycle: true }] }));
    }
    const still = [];
    for (let s = 9, k = 0; s < l - 2; s += 6.5, k++) still.push({ pos: at(s, [0.1, -0.3, 0.3, 0][k & 3] * half), heading: yaw + 2, pose: 'stand' });
    A.h.push(svc.place({ ...base, id: 'capture:still', count: still.length, seed: 5, spots: still }));
  } else {
    A.h.push(svc.place({ ...base, id: 'capture:behind', count: 3, seed: 6, spots: [[s0 - 1.0, 0.15], [s0 - 1.9, -0.2], [s0 + 5, 1]].map(([s, o]) => ({ pos: at(s, o), heading: yaw + 1.2, pose: 'stand' })) }));
    const ss = [s0 - 6, s0 - 3.5, s0 - 1, s0 + 1.5, s0 + 4], hw = Math.min(2.2, w / 2 - 0.2);
    const c = [...ss.map((s) => at(s, -hw)), ...ss.reverse().map((s) => at(s, hw))].map((q) => [q.x, q.z]);
    A.h.push(svc.place({ ...base, id: 'capture:roam', count: 8, seed: 7, areas: [{ ring: c, y: a.y, roam: 1 }] }));
  }
  A.m = { min: 99, early: 0, blocked: 0, frames: 0, close: 0, top: 0 };
  A.tick = () => {
    const pl = ex.player(), c = ctx.camera.position, m = A.m, cx = c.x - pl.pos.x, cz = c.z - pl.pos.z, cl = Math.hypot(cx, cz) || 1;
    m.frames++; m.top = Math.max(m.top, Math.hypot(pl.vel.x, pl.vel.z));
    if (going) {
      const s = along(pl.pos);
      if (s > l - 3) { going = false; ex.debug.input(null); }
      else { const t = at(Math.min(l, s + 6)), want = Math.atan2(pl.pos.x - t.x, pl.pos.z - t.z); face += Math.atan2(Math.sin(want - face), Math.cos(want - face)) * 0.2; ex.debug.view(face, -0.12); }
    }
    let hit = false;
    for (const g of S.groups) if (g?.active && g.def.owner === 'capture') for (const i of g.agents) {
      const rx = S.x[i] - pl.pos.x, rz = S.z[i] - pl.pos.z, d = Math.hypot(rx, rz);
      m.min = Math.min(m.min, d); if (d < 0.8) m.close++;
      if (S.sub[i] === 3) m.early = Math.max(m.early, d);
      const al = (rx * cx + rz * cz) / cl, lat = Math.abs((rx * cz - rz * cx) / cl);
      if (al > 0 && al < cl + 0.3 && lat < 0.6) hit = true;
    }
    if (hit) m.blocked++;
  };
  if (kind === 'run') ex.debug.input({ forward: 1, run: true });
  return { view: ex.view, width: w, from: [a.x, a.y, a.z].map((q) => +q.toFixed(1)) };
}, kind);
const avoidResult = (p) => p.evaluate(() => {
  const m = window.__avoid.m, r = (v) => +v.toFixed(2);
  __game.ctx.services.get('explore').debug.input(null);
  return { nearest: r(m.min), firstDodgeAt: r(m.early), secondsWithin0_8m: r(m.close / 30), viewBlockedShare: r(m.blocked / m.frames), topSpeed: r(m.top) };
});

try {
  for (const place of new Set(VIEWS.map((v) => v.place))) {
    const views = VIEWS.filter((v) => v.place === place), q = query(views[0]);
    if (only.includes('shots') || only.includes('perf')) {
      const p = await open(q);
      for (const v of views) {
        const cam = await stage(p, v);
        if (only.includes('shots')) {
          await p.screenshot({ path: `${out}/shots/${v.id}.jpg`, quality: 88 });
          const r = (M.shots[v.id] = { query: q, ref: v.ref, camera: cam.slice(0, 6), fov: cam[6], ...(await measure(p, place, true)) });
          console.log(v.id, JSON.stringify(r).replace(/.*"people"/, '"people"'));
        } else break;
      }
      M.venues[place] = await measure(p, place, false);
      console.log(place, JSON.stringify(M.venues[place]));
      if (only.includes('perf')) M.perf[place] = await p.evaluate(() => {
        const S = __crowds.sim, t = [];
        for (let i = 0; i < 60; i++) S.update(1 / 60);
        for (let i = 0; i < 600; i++) { const a = performance.now(); S.update(1 / 60); t.push(performance.now() - a); }
        const avg = t.reduce((x, y) => x + y, 0) / t.length; t.sort((x, y) => x - y);
        return { people: S.n, avgMs: +avg.toFixed(3), p99Ms: +t[594].toFixed(2), maxMs: +t[599].toFixed(2) };
      });
      if (M.perf[place]) console.log('perf', place, JSON.stringify(M.perf[place]));
      await p.close();
    }
    const cv = views.filter((v) => CLIPS.includes(v.id));
    if (only.includes('clips') && cv.length) {
      const p = await open(q, 1280, 720);
      for (const v of cv) await clip(p, v.id, 8, null, `${q} camera ${(await stage(p, v)).join(',')}`);
      await p.close();
    }
  }
  if (only.includes('avoid')) {
    const v = JSON.parse(readFileSync('tools/lookdev/indoor.json', 'utf8')).shots.find((s) => s.id === 'dome-path'), q = query(v);
    const p = await open(q, 1280, 720);
    await stage(p, v);
    for (const [kind, sec] of [['run', 6], ['stand', 8]]) {
      const setup = await avoidSetup(p, kind);
      if (!setup) { console.log('no path for avoidance'); break; }
      await p.evaluate(async () => { await __game.settle(); __game.render(6); });
      const still = kind === 'run' ? 40 : 120;
      if (only.includes('clips')) await clip(p, `avoid-${kind}`, sec, (i) => { window.__avoid.tick(); }, `${q} staged crowd, third-person view`, still);
      else for (const [n, shot] of [[still, true], [sec * 30 - still, false]]) { await p.evaluate((n) => {
        const ctx = __game.ctx, pipe = ctx.services.get('pipeline'), qq = Object.create(pipe); qq.render = () => {}; ctx.services.provide('pipeline', qq);
        for (let i = 0; i < n; i++) { window.__avoid.tick(); __game.step(1 / 30); }
        ctx.services.provide('pipeline', pipe); __game.render(6);
      }, n);
      if (shot) await p.screenshot({ path: `${out}/shots/avoid-${kind}.jpg`, quality: 88 }); }
      M.avoid[kind] = { ...setup, ...(await avoidResult(p)) };
      console.log('avoid', kind, JSON.stringify(M.avoid[kind]));
    }
    await p.close();
  }
} finally {
  writeFileSync(`${out}/indoor-metrics.json`, JSON.stringify(M, null, 1));
  await browser.close(); server?.kill();
}
