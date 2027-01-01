// Close clips of pedestrians' feet, recorded the same way on main and on a branch. Run from the root of a checkout:
//   node src/world/crowds/sim/capture-slip.mjs --before <main checkout or url> [--after <checkout or url>] --out out/slip-capture
//        [--only turn,meet,ledge,stairs,around,pairs] [--secs 8] [--stills]
// Writes clips/<scene>-before.mp4, clips/<scene>-after.mp4, shots/, compare/ (side by side) and capture.json.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const { chromium } = createRequire(resolve('package.json'))('playwright-core');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('out', 'out/slip-capture')), secs = Number(arg('secs', '8')), stills = process.argv.includes('--stills');
const only = arg('only', 'turn,meet,ledge,stairs,around,pairs').split(',');
const ffmpeg = process.env.FFMPEG_PATH ?? 'ffmpeg';
for (const d of ['shots', 'clips', 'compare']) mkdirSync(`${out}/${d}`, { recursive: true });

const servers = [];
async function serve(where) {
  if (/^https?:/.test(where)) return where;
  const port = 5400 + Math.floor(Math.random() * 400), url = `http://127.0.0.1:${port}`;
  servers.push(spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort', '--bypass-lock', '--host', '127.0.0.1'], { cwd: resolve(where), stdio: 'ignore' }));
  for (let i = 0; i < 150; i++) { try { await fetch(url); return url; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  throw new Error(`no dev server in ${where}`);
}

const city = (id) => `mode=spectate&crowdAt=${id}&time=15&weather=clear&quality=medium`;
const dome = JSON.parse(readFileSync('tools/lookdev/indoor.json', 'utf8')).shots.find((s) => s.id === 'dome-path');
const indoor = `mode=freeroam&walk=${dome.place}&bob=0&time=${dome.time}&weather=clear&quality=medium`;
// `at` is where the action happens; `edge` names a real walkway, otherwise a straight one is laid along `dir`.
const SCENES = {
  turn: { q: city('event-plaza'), at: [598, -98], dir: [0.5, -0.866], parties: [[-2, 1, 2]], back: true, width: 3, cam: [0.8, 2.8, 0.6] },
  meet: { q: city('event-plaza'), at: [598, -98], dir: [0.5, -0.866], parties: [[-4.5, 1, 3], [4.5, -1, 3]], width: 3, cam: [2.5, 3.4, 0.8] },
  ledge: { q: city('merlion'), at: [100.3, -330.3], edge: 'lm:fullerton:one-fullerton-passage', parties: [[-4, 1, 2]], cam: [2.2, 1.6, 0.8], follow: true },
  stairs: { q: city('helix'), at: [794, -363], edge: 'lm:helix-bridge:helix-walk', parties: [[-4.5, 1, 2], [4.5, -1, 1]], cam: [-2.6, 1.0, 1.1], follow: true },
  around: { q: indoor, indoor: 'around' },
  pairs: { q: indoor, indoor: 'pairs' },
};

const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const launch = () => chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'].filter((a) => process.platform === 'darwin' || a !== '--use-angle=metal') });

let browser;
// The game carries on without a system whose module failed to load, so treat that as a failed capture too.
const alive = async (p) => {
  const bad = await p.evaluate(() => __game.ctx.renderer.getContext().isContextLost() ? 'WebGL context lost' : __game.app?.errors?.find((e) => /dynamically imported module/.test(e.message))?.message);
  if (bad) throw new Error(bad);
};
async function open(url, q) {
  for (let t = 0; ; t++) {
    if (!warm) { await browser?.close(); browser = await launch(); }
    warm = false;
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => console.error('pageerror', e.message));
    try {
      await p.goto(`${url}/?hud=0&seed=11&manual=1&${q}`);
      await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 120000 });
      await p.evaluate(async () => { await __game.ready; await __game.settle(); });
      await alive(p);
      return p;
    } catch (e) {
      if (t > 1) throw e;
      console.error('retrying', q);
      // A cold GPU can time out on the first heavy indoor frame; a lighter venue in the same browser warms it up.
      await p.close();
      await browser.close();
      browser = await launch();
      const w = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await w.goto(`${url}/?hud=0&seed=11&manual=1&mode=freeroam&walk=maxwell&bob=0&time=12.5&weather=clear&quality=medium`);
      await w.waitForFunction(() => window.__game, null, { timeout: 120000 });
      await w.evaluate(async () => { await __game.ready; await __game.settle(); });
      await w.close();
      warm = true;
    }
  }
}
let warm = false;

/** Stage the same walkers on either build and install the per-frame recorder. Runs in the page. */
async function stage(S0) {
  const S = __crowds.sim, H = __crowds.host;
  // Load the very module the page uses, whose shared `AT` the simulation reads.
  const code = await (await fetch('/src/world/crowds/sim/crowd.ts')).text();
  const { Edge, AT } = await import(code.match(/["'](\/src\/world\/crowds\/sim\/network\.ts[^"']*)["']/)?.[1] ?? '/src/world/crowds/sim/network.ts');
  const { Rng } = await import('/src/core/rng.ts');
  const [ax, az] = S0.at;
  if (!S.staged) { S.staged = true; S.eyeOn = () => false; const eye = S.setEye.bind(S); S.setEye = (x, y, z) => eye(x, y, z, false); }
  const gy = S.ground(ax, az);
  H.focusOverride = { x: ax, y: gy, z: az };
  await __game.setCamera([ax + 3, gy + 12, az + 3, ax, gy, az], true, 60);
  __game.step(1 / 30); await __game.settle();
  for (let i = 0; i < 10; i++) { __game.step(1 / 30); await new Promise((r) => setTimeout(r, 100)); }
  await __game.settle();
  S.service.setAmbientScale(0); S.rewarm(); S.update(0);
  for (const g of S.groups) if (g) g.handle.setVisible(false);
  S.rng = new Rng(21);
  let e;
  if (S0.edge) e = S.city.edges.find((q) => q && S.city.src.graph.edges[q.src]?.id === S0.edge);
  else {
    const [ux, uz] = S0.dir, pts = [];
    for (let d = -30; d <= 30; d += 5) pts.push(ax + ux * d, S.city.floor(ax + ux * d, az + uz * d), az + uz * d);
    e = new Edge(pts, (S0.width ?? 6) / 2);
  }
  if (!e) return null;
  e.project(ax, az, 0, e.n);
  const s0 = AT.s;
  e.at(s0);
  const cx = AT.x, cy = AT.y, cz = AT.z, ux = AT.tx, uz = AT.tz;
  const who = [];
  for (const [off, dir, n] of S0.parties) {
    const made = S.spawnParty(e, true, 1e9, s0 + off, dir, n, 3);
    for (let i = 0; i < S.cap; i++) if (S.mode[i] && !who.includes(i)) { who.push(i); S.timer[i] = 1e3; }
    if (!made) return null;
  }
  S.update(0);
  const L = who[0], [along, side, up] = S0.cam, first = who.slice(0, S0.parties[0][2]);
  const mid = (A, l = first) => l.reduce((t, i) => t + A[i], 0) / l.length;
  const W = (window.__cap = { who, x: mid(S.x), y: mid(S.y), z: mid(S.z) });
  // A fixed camera keeps the ground still, so sliding feet show; the aim drifts gently after the walkers.
  const ox = (cx + mid(S.x, who)) / 2, oz = (cz + mid(S.z, who)) / 2;
  if (!S0.follow) { W.x = mid(S.x, who); W.z = mid(S.z, who); W.y = cy; }
  const cam = () => {
    const x = S0.follow ? W.x : ox, y = S0.follow ? W.y : cy, z = S0.follow ? W.z : oz;
    return [x + ux * along + uz * side, y + up, z + uz * along - ux * side, W.x, W.y + 0.5, W.z];
  };
  W.each = (f) => {
    if (S0.back && (f === 60 || f === 165)) S.reverse(L);
    const l = S0.follow ? first : who, k = S0.follow ? 0.08 : 0.04;
    W.x += (mid(S.x, l) - W.x) * k; W.z += (mid(S.z, l) - W.z) * k; W.y += (mid(S.y, l) - W.y) * 0.04;
    const c = cam(), o = __game.app.camOverride;
    Object.assign(o.pos, { x: c[0], y: c[1], z: c[2] }); Object.assign(o.target, { x: c[3], y: c[4], z: c[5] });
  };
  await __game.setCamera(cam(), true, 50);
  return { camera: cam().map((v) => +v.toFixed(2)), fov: 50 };
}

/** The staged crowd around a standing third-person player used by capture-indoor.mjs, and a variant with companions. */
async function stageIndoor([kind, v]) {
  const ctx = __game.ctx, sv = ctx.services, ex = sv.get('explore'), svc = sv.get('crowds'), S = __crowds.sim;
  const { Rng } = await import('/src/core/rng.ts');
  let best = window.__line;
  if (!best) {
    ex?.debug?.hints?.(false);
    await sv.get('interiors')?.preload?.(v.place);
    const [x, y, z] = v.eye, [tx, ty, tz] = v.at;
    await ex.walk({ pos: { x, y: y - 1.6, z }, heading: Math.atan2(x - tx, z - tz) }, { fade: false });
    await __game.setCamera([x, y, z, tx, ty, tz], true, 64); __game.step(1 / 30); await __game.settle();
    for (const g of S.groups) if (g?.active && !g.parented) for (const q of g.def.paths ?? []) {
      if ((q.kind ?? 'walk') !== 'walk' || q.loop) continue;
      const at = [0];
      for (let i = 1; i < q.points.length; i++) at.push(at[i - 1] + Math.hypot(q.points[i].x - q.points[i - 1].x, q.points[i].z - q.points[i - 1].z));
      const l = at.at(-1);
      if (l < 26 || q.points.some((p) => Math.abs(p.y - q.points[0].y) > 0.3)) continue;
      const sc = (q.width ?? 2) * 10 + Math.min(l, 40) * 0.1;
      if (!best || sc > best.sc) best = { pts: q.points.map((p) => ({ ...p })), at, l: Math.min(l, 40), sc, w: q.width ?? 2, light: g.def.lighting };
    }
    if (!best) return null;
    for (const g of S.groups) if (g) g.handle.setVisible(false);
    const T = await import('/node_modules/.vite/deps/three.js').catch(() => null);
    let body = null;
    if (T) { body = new T.Mesh(new T.CapsuleGeometry(0.25, 1.2, 6, 16), new T.MeshBasicMaterial({ color: 0x2a5caa })); ctx.scene.add(body); }
    if (!ex.rig) ex.setViewRig((pl) => { body?.position.set(pl.pos.x, pl.pos.y + 0.87, pl.pos.z); }); else body?.removeFromParent();
    ex.setView('third');
    window.__line = best;
  }
  for (const h of window.__staged ?? []) h.release();
  S.rng = new Rng(21);
  const put = (d) => window.__staged.push(svc.place(d));
  window.__staged = [];
  const { pts, at: cum, w, light } = best, a = pts[0];
  const seg = (s) => { let i = 0; while (i < pts.length - 2 && cum[i + 1] < s) i++; return i; };
  const dir = (s) => { const i = seg(s), d = cum[i + 1] - cum[i]; return [(pts[i + 1].x - pts[i].x) / d, (pts[i + 1].z - pts[i].z) / d]; };
  const at = (s, o = 0) => { const i = seg(s), [ux, uz] = dir(s), t = s - cum[i]; return { x: pts[i].x + ux * t - uz * o, y: a.y, z: pts[i].z + uz * t + ux * o }; };
  const base = { owner: 'capture', indoor: true, style: 'visitor', lighting: light, radius: 200 };
  __game.clearCamera?.(); ex.debug.input(null);
  const s0 = 12, [ux, uz] = dir(s0), yaw = Math.atan2(-ux, -uz);
  await ex.walk({ pos: at(s0), heading: yaw }, { fade: false });
  ex.debug.view(yaw, -0.12);
  __game.step(1 / 30);
  if (kind === 'around') {
    put({ ...base, fixedCount: true, id: 'capture:behind', count: 3, seed: 6, spots: [[s0 - 1.0, 0.15], [s0 - 1.9, -0.2], [s0 + 5, 1]].map(([s, o]) => ({ pos: at(s, o), heading: yaw + 1.2, pose: 'stand' })) });
    const ss = [s0 - 6, s0 - 3.5, s0 - 1, s0 + 1.5, s0 + 4], hw = Math.min(2.2, w / 2 - 0.2);
    const c = [...ss.map((s) => at(s, -hw)), ...ss.reverse().map((s) => at(s, hw))].map((q) => [q.x, q.z]);
    put({ ...base, fixedCount: true, id: 'capture:roam', count: 8, seed: 7, areas: [{ ring: c, y: a.y, roam: 1 }] });
  } else {
    put({ ...base, style: 'tourist', id: 'capture:pairs', count: 10, seed: 7, paths: [{ points: Array.from({ length: 11 }, (_, k) => at(2 + k * 2)), width: w, both: true }] });
  }
  S.update(0);
  const who = S.groups.filter((g) => g?.active && g.def.owner === 'capture').flatMap((g) => g.agents);
  window.__cap = { who, each: () => {}, player: true };
  return { camera: 'third-person follow camera', width: w };
}

function recorder() {
  const S = __crowds.sim, W = window.__cap, was = new Map(), last = new Map();
  const M = (W.m = { walk: 0, crab: 0, idle: 0, drift: 0, maxDy: 0, near: 99, slow: 0, n: 0, rev: 0, gap: 0, clips: {}, f: 0, stranger: 99, held: 0, all: 0, dslope: 0, pivot: 0 });
  const sl = new Map();
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  W.rec = () => {
    M.f++;
    if (!W.player) for (let k = 0; k < S.buf.count; k++) {
      const i = S.out[k];
      if (!W.who.includes(i)) continue;
      const q = S.buf.slope[k];
      if (sl.has(i)) M.dslope = Math.max(M.dslope, Math.abs(q - sl.get(i)));
      sl.set(i, q);
      M.all++; if (S.spd[i] < 0.4) M.held++;
      if (S.spd[i] < 0.2 && Math.abs(S.turn[i]) > 1) M.pivot++;
      for (const j of W.who) if (j > i && S.party[i] !== S.party[j]) M.stranger = Math.min(M.stranger, Math.hypot(S.x[i] - S.x[j], S.z[i] - S.z[j]));
    }
    for (const i of W.who) {
      if (!S.mode[i]) continue;
      const o = was.get(S.uid[i]), x = S.x[i], y = S.y[i], z = S.z[i], c = S.clip[i];
      was.set(S.uid[i], [x, y, z]);
      if (!o) continue;
      const dx = x - o[0], dz = z - o[2], v = Math.hypot(dx, dz) * 30;
      M.clips[c] = (M.clips[c] ?? 0) + 1;
      if (c >= 1 && c <= 4) { M.walk++; if (v > 0.3 && Math.abs(wrap(Math.atan2(-dx, -dz) - S.h[i])) > 0.5) M.crab++; M.maxDy = Math.max(M.maxDy, Math.abs(y - o[1])); }
      else if (S.bl[i] >= 1 && c !== 26) { M.idle++; if (v > 0.05) M.drift++; }
      if (!W.player || S.mode[i] === 1) continue;
      const d = Math.hypot(x - S.walker.x, z - S.walker.z);
      if (M.f > 30) M.near = Math.min(M.near, d);
      if (d > 5 || S.sub[i] === 1) continue;
      M.n++; if (S.spd[i] < 0.4) M.slow++;
      const L = S.lead[i]; if (L >= 0) M.gap = Math.max(M.gap, Math.hypot(x - S.x[L], z - S.z[L]));
      if (M.f % 15 === 0) {
        const p = last.get(i), q = [x, z, p?.[2], p?.[3]];
        if (p) { const l = Math.hypot(x - p[0], z - p[1]); if (l > 0.1) { q[2] = (x - p[0]) / l; q[3] = (z - p[1]) / l; if (p[2] !== undefined && q[2] * p[2] + q[3] * p[3] < -0.3) M.rev++; } }
        last.set(i, q);
      }
    }
  };
}

async function record(p, name) {
  await p.evaluate(recorder);
  await p.evaluate(async () => {
    for (let i = 0; i < 100 && !window.__characters; i++) await new Promise((r) => setTimeout(r, 50));
    const ch = window.__characters; await ch?.ready; await __game.settle();
    for (let i = 0; i < 4; i++) { __crowds.host.draw(__crowds.host.frame.time, 0); __game.render(2); await ch?.preload?.(); await ch?.idle?.(); }
  });
  const frame = (f, grab) => p.evaluate(([f, grab]) => { window.__cap.each(f); __game.step(1 / 30); window.__cap.rec(); return grab ? __game.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23) : ''; }, [f, grab]);
  const N = secs * 30, mid = Math.round(N * 0.4);
  let ff, done;
  if (!stills) {
    ff = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', '-preset', 'fast', '-movflags', '+faststart', `${out}/clips/${name}.mp4`]);
    done = new Promise((r) => ff.on('close', r));
  }
  for (let f = 0; f < N; f++) {
    const b64 = await frame(f, !stills);
    if (ff && !ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    if (f === mid) {
      await p.setViewportSize({ width: 1600, height: 900 });
      const shot = await p.evaluate(async () => { await new Promise((r) => setTimeout(r, 300)); __game.render(8); return __game.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23); });
      writeFileSync(`${out}/shots/${name}.jpg`, Buffer.from(shot, 'base64'));
      await p.setViewportSize({ width: 1280, height: 720 });
      await p.evaluate(async () => { await new Promise((r) => setTimeout(r, 300)); __game.render(4); });
    }
  }
  if (ff) { ff.stdin.end(); await done; }
  return p.evaluate(async () => {
    const M = window.__cap.m, { CLIPS } = await import('/src/world/crowds/shared/contract.ts'), r = (v, k = 2) => +v.toFixed(k);
    const o = { walkingFrames: M.walk, sidewaysPct: r((100 * M.crab) / Math.max(1, M.walk)), idleDriftPct: r((100 * M.drift) / Math.max(1, M.idle)), maxHeightStepM: r(M.maxDy, 3), clips: Object.fromEntries(Object.entries(M.clips).map(([k, v]) => [CLIPS[k], v])) };
    return window.__cap.player ? { ...o, nearestToPlayerM: r(M.near), slowPct: r((100 * M.slow) / Math.max(1, M.n), 1), reversals: M.rev, maxCompanionGapM: r(M.gap) } : { ...o, slowPct: r((100 * M.held) / Math.max(1, M.all), 1), pivotInPlaceFrames: M.pivot, maxSlopeStep: r(M.dslope, 3), ...(M.stranger < 99 ? { nearestStrangerM: r(M.stranger) } : {}) };
  });
}

const file = `${out}/capture.json`, M = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
try {
  const sides = [['before', arg('before')], ['after', arg('after', '.')]].filter(([, w]) => w);
  for (const [tag, where] of sides) {
    const url = await serve(where);
    // Scenes of one kind share a page.
    let p = null, kind = null;
    for (const id of only) {
      const sc = SCENES[id];
      if (kind !== !!sc.indoor) { p = await open(url, sc.q); kind = !!sc.indoor; }
      const setup = sc.indoor ? await p.evaluate(stageIndoor, [sc.indoor, dome]) : await p.evaluate(stage, sc);
      if (!setup) { console.error('could not stage', id); continue; }
      const m = await record(p, `${id}-${tag}`);
      await alive(p);
      (M[id] ??= { query: sc.q })[tag] = { ...setup, ...m };
      console.log(id, tag, JSON.stringify(m));
      writeFileSync(file, JSON.stringify(M, null, 1));
    }
  }
  // Labels are drawn by the browser, since not every ffmpeg has drawtext.
  browser ??= await launch();
  const lp = await browser.newPage({ viewport: { width: 1600, height: 40 } });
  await lp.setContent(`<body style="margin:0;font:600 18px sans-serif;color:#fff">${['before', 'after'].map((t, k) => `<span style="position:absolute;left:${k * 800 + 10}px;top:8px;padding:3px 8px;background:rgba(0,0,0,.65)">${t}</span>`).join('')}</body>`);
  const tag = `${out}/compare/labels.png`;
  await lp.screenshot({ path: tag, omitBackground: true });
  for (const id of only) for (const [d, ext] of [['shots', 'jpg'], ['clips', 'mp4']]) {
    const a = `${out}/${d}/${id}-before.${ext}`, b = `${out}/${d}/${id}-after.${ext}`;
    if (!existsSync(a) || !existsSync(b)) continue;
    const enc = ext === 'mp4' ? ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-preset', 'fast'] : ['-q:v', '3'];
    spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', a, '-i', b, '-i', tag, '-filter_complex', '[0]scale=800:450[l];[1]scale=800:450[r];[l][r]hstack[s];[s][2]overlay=0:0', ...enc, `${out}/compare/${id}.${ext}`], { stdio: 'inherit' });
  }
  rmSync(tag);
} finally { await browser?.close(); for (const s of servers) s.kill(); }
