// In-page helpers for comparing distant pedestrians on the same people and camera.
const g = window.__game, ctx = g.ctx, C = window.__crowds, H = C.host, buf = C.sim.buf, sv = ctx.services;

export function quiet(n) {
  const pipe = sv.get('pipeline');
  if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
  try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
}
export const redraw = () => H.draw(H.frame.time, 0);

export async function settleNear() {
  const L = window.__characters;
  for (let i = 0; i < 4; i++) { if (L) L.snap = true; redraw(); g.render(1); await L?.idle?.(); }
  if (L) L.snap = false;
}

/** `v`: { at, cam: [x, y, z, tx, ty, tz], fov, seed }. */
export async function place(v) {
  if (v.time !== undefined) await g.setEnv({ timeScale: 0, timeOfDay: v.time, weather: 'clear' });
  if (v.at) { g.clearCamera(); await H.goto(v.at); }
  else await H.stream.ensure(v.cam[0], v.cam[2], 230);
  quiet(5); await g.settle();
  const c = [...v.cam];
  if (!v.at) { await g.setCamera(c, true, v.fov); quiet(3); await g.settle(); await H.warmAt(c[0], c[2]); quiet(3); await g.settle(); }
  if (v.eye) {
    await H.warmAt(c[0], c[2]);
    const fl = C.sim.city?.floor(c[0], c[2]) ?? ctx.world.groundHeight(c[0], c[2]), d = fl + v.eye - c[1];
    c[1] += d; c[4] += d;
  }
  const l = Math.hypot(c[3] - c[0], c[5] - c[2]), bx = ((c[3] - c[0]) / l) * 8, bz = ((c[5] - c[2]) / l) * 8;
  await g.setCamera([c[0] - bx, c[1], c[2] - bz, c[3] - bx, c[4], c[5] - bz], true, v.fov);
  quiet(3); await g.settle();
  C.sim.rng = new C.sim.rng.constructor((v.seed ?? 11) * 7919); H.syncEye();
  C.rewarm(); quiet(10);
  await g.setCamera(c, true, v.fov);
  quiet(45); await g.settle();
  window.__pedfit?.reset?.(); quiet(5);
  await settleNear();
  window.__cam = c;
  return c;
}

/** People in view by distance band. */
export function census() {
  const cam = ctx.camera, p = cam.position.clone(), bands = [0, 0, 0, 0, 0];
  for (let i = 0; i < buf.count; i++) {
    if (buf.fade[i] < 0.3) continue;
    p.set(buf.x[i], buf.y[i] + 1, buf.z[i]);
    const d = p.distanceTo(cam.position); p.project(cam);
    if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1) continue;
    bands[d < 30 ? 0 : d < 55 ? 1 : d < 90 ? 2 : d < 120 ? 3 : 4]++;
  }
  const s = H.renderer.stats();
  return { bands, visible: s.visible, tris: s.triangles, draws: s.draws, lod: [...s.perLod], total: buf.count, pedfit: window.__pedfit?.stats?.().figures, kept: window.__keepbody?.stats?.() };
}

export const use = (look, over) => window.__keepbody.set(look !== 'main', over);
export async function show(look) {
  use(look);
  await settleNear();
  redraw();
  try { sv.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
  g.render(10);
  last = ctx.renderer.domElement.toDataURL('image/jpeg', 0.93).slice(23);
  return census();
}
let last = '';
export const shot = () => last;
export const gpu = () => [0, 1, 2].map(() => H.renderer.debug.gpuMs()).sort((a, b) => a - b)[1];
/** CPU ms per draw with the kept bodies off and on, taken in turns. */
export function pair(rounds = 8, n = 60, turn = 0) {
  const r = { main: [], base: [] };
  for (let k = 0; k < rounds; k++) for (const l of k % 2 ? ['base', 'main'] : ['main', 'base']) { use(l); r[l].push(cpu(n, turn)); }
  const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  return { main: mid(r.main), base: mid(r.base) };
}
export function cpu(n = 60, turn = 0) {
  const cam = H.frame.camera, q = cam.quaternion.clone(), p = cam.position.clone();
  for (let i = 0; i < 10; i++) H.draw(H.frame.time, 1 / 60);
  const t = performance.now();
  for (let i = 0; i < n; i++) {
    if (turn) { cam.rotateY(turn / 60); cam.translateZ(-3 / 60); cam.updateMatrixWorld(); }
    H.draw(H.frame.time, 1 / 60);
  }
  const ms = (performance.now() - t) / n;
  if (turn) { cam.quaternion.copy(q); cam.position.copy(p); cam.updateMatrixWorld(); H.draw(H.frame.time, 1 / 60); }
  return +ms.toFixed(3);
}

/** Steps the simulation with the camera moving forward at `push` m/s and returns the frames. */
export async function frames(i0, n, c, fov, push) {
  const l = Math.hypot(c[3] - c[0], c[5] - c[2]), out = [];
  for (let k = 0; k < n; k++) {
    const s = ((i0 + k) * push) / 30 / l, dx = (c[3] - c[0]) * s, dz = (c[5] - c[2]) * s;
    if (push) await g.setCamera([c[0] + dx, c[1], c[2] + dz, c[3] + dx, c[4], c[5] + dz], true, fov);
    g.step(1 / 30);
    out.push(ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23));
  }
  return out;
}

/**
 * Walks the camera forward and counts people in view who change between a fitted and a stock body or change body.
 */
export async function switches(c, fov, secs = 10, push = 3, within = 120) {
  const l = Math.hypot(c[3] - c[0], c[5] - c[2]), cam = ctx.camera, p = cam.position.clone();
  const out = { frames: 0, swapped: 0, recast: 0, samples: 0, stock: 0, ms: 0 };
  let prev = null;
  for (let k = 0; k < secs * 30; k++) {
    const s = (k * push) / 30 / l, dx = (c[3] - c[0]) * s, dz = (c[5] - c[2]) * s;
    await g.setCamera([c[0] + dx, c[1], c[2] + dz, c[3] + dx, c[4], c[5] + dz], true, fov);
    quiet(1);
    const fit = new Map();
    for (const q of window.__pedfit.list()) if (q.uid >= 0) fit.set(q.uid, q.id);
    const now = new Map();
    for (let i = 0; i < buf.count; i++) {
      if (buf.fade[i] < 0.5) continue;
      p.set(buf.x[i], buf.y[i] + 1, buf.z[i]);
      const d = p.distanceTo(cam.position); p.project(cam);
      if (Math.abs(p.x) > 0.9 || Math.abs(p.y) > 0.9 || p.z > 1 || d > within) continue;
      now.set(buf.uid[i], fit.get(buf.uid[i]) ?? '');
    }
    if (prev && k > 5) {
      out.frames++;
      for (const [uid, a] of now) {
        out.samples++; if (!a) out.stock++;
        const b = prev.get(uid);
        if (b === undefined) continue;
        if (!a !== !b) out.swapped++; else if (a !== b) out.recast++;
      }
    }
    prev = now;
  }
  delete out.ms;
  return out;
}
