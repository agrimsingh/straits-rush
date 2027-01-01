/** Everything a driver must see: ramps, pads, rails, glide rings, launchers, hazards, cut entrances and paint. */
import { rampHeight, rampProfile } from '../../sim/track/ramp';
import { makeFrame } from '../../sim/track/surface';
import type { Glide, Hazard, Ramp, Transfer } from '../../sim/track/types';
import { flightAt, routeAt, skyPlan } from '../../tracks/skyline-glide/sky-routes';
import { T } from './atlas';
import { buoy, RIDE } from './barriers';
import { edge, normalAt, pe, px, v3, walled, type Ctx } from './ctx';
import { add, cross, DECAL, dist, Fr, hex, M, Mesh, mix, mul, norm, sub, UP, up, type V } from './mesh';
import { LIFT } from './road';
import { SIGNALS } from './style';

export interface Mover { h: Hazard; mesh: Mesh; heading: number }

const WHITE = 0xd8d6d0;

export function buildFeatures(c: Ctx): Mover[] {
  const d = c.d;
  for (const r of d.ramps) ramp(c, r);
  for (const p of d.pads) {
    const st = c.t.strips[p.path];
    if (d.ramps.some((r) => r.path === p.path && Math.abs(st.delta(r.s - r.length / 2, p.s)) < r.length / 2 + p.length / 2 && (r.id === p.id || r.width >= st.hw[st.seg(r.s - 0.1)] * 2 - 0.5 || Math.abs(r.offset - p.offset) < (r.width + p.width) / 2))) continue;
    pad(c, p.path, p.s - p.length / 2, p.s + p.length / 2, p.offset, p.width / 2, p.kind === 'glidePad' ? SIGNALS.glide : SIGNALS.boost);
    c.count('pads');
  }
  for (const b of d.boostStrips) {
    const g = c.g(b.path, b.s0), L = b.s1 - b.s0;
    if (!b.full && L <= 40) { pad(c, b.path, b.s0, b.s1, b.offset, b.width / 2, SIGNALS.boost); c.count('strips'); continue; }
    const mid = b.full ? 0 : b.offset, half = (hw: number) => (b.full ? hw - 1 : b.width / 2);
    for (const sg of [-1, 1]) {
      g.mat(M.paint + DECAL, SIGNALS.boost, 0, 1);
      c.drape(g, b.path, b.s0, b.s1, (f) => mid + sg * half(f.hw) - 0.15, (f) => mid + sg * half(f.hw) + 0.15, { h: LIFT + 0.02, step: 5 });
    }
    for (let s = b.s0 + 5; s < b.s1 - 1; s += L > 150 ? 24 : 10) c.arrow(g, b.path, s, mid, Math.min(3.5, half(c.f(b.path, s).hw) * 0.7), SIGNALS.boost, 1, 0.8, LIFT + 0.02);
    c.count('strips');
  }
  rails(c);
  for (const gl of d.glides) glide(c, gl);
  for (const tr of d.transfers) transfer(c, tr);
  paint(c);
  cuts(c);

  const movers: Mover[] = [];
  for (const h of d.hazards) {
    const f = c.f(h.path, h.s), wet = c.sample(h.path, h.s).kind === 'water';
    if (h.motion) {
      const m = new Mesh(); m.light = 0.8;
      // Crossing movers face across the road.
      const across = Math.abs(h.motion.sweep) >= Math.abs(h.motion.travel);
      hazard(m, Fr.at([0, 0, 0], across ? 1 : 0, across ? 0 : -1), h, wet);
      movers.push({ h, mesh: m, heading: Math.atan2(-f.fx, -f.fz) });
      if (!wet) {
        const g = c.g(h.path, h.s); g.mat(M.hazard + DECAL, 0xc89a20);
        c.drape(g, h.path, h.s - h.radius - h.motion.travel, h.s + h.radius + h.motion.travel, h.offset - h.motion.sweep - h.radius, h.offset + h.motion.sweep + h.radius, { h: LIFT + 0.01 });
      }
    } else hazard(c.g(h.path, h.s), Fr.at(v3(h.pos), f.fx, f.fz), h, wet);
    c.count('hazards');
  }
  return movers;
}

function pad(c: Ctx, p: number, s0: number, s1: number, d: number, hw: number, col: number) {
  const g = c.g(p, s0), wet = c.sample(p, s0).kind === 'water', h = LIFT + (wet ? 0.08 : 0.02);
  g.mat(M.boost + DECAL, col, 0, 1);
  c.drape(g, p, s0, s1, d + hw, d - hw, { h, uv: 'mid', step: 2.5, ext: () => { g.e0 = hw; g.e1 = s1 - s0; } });
  g.use(0x3a3d42);
  for (const sg of [-1, 1]) c.drape(g, p, s0, s1, d + sg * hw, d + sg * (hw + 0.2), { h: (_u, x) => (Math.abs(x - d) > hw + 0.1 ? 0 : h), step: 3 });
  c.lamp(c.at(p, (s0 + s1) / 2, d, 2), 8, 0.3);
}

function ramp(c: Ctx, r: Ramp) {
  const st = c.t.strips[r.path], g = c.g(r.path, r.s - 1), f = makeFrame();
  const full = r.width >= st.hw[st.seg(r.s - 0.1)] * 2 - 0.5;
  const wet = st.kind[st.seg(r.s - 0.5)] === 'water', wake = wet && !full && /wake/.test(r.id);
  const sig = r.glide ? SIGNALS.glide : r.boost ? SIGNALS.boost : r.auto || /starter/.test(r.id) ? RIDE : 0xd8a030;
  const lit = r.glide || r.boost || r.auto;
  const s0 = r.s - r.length, N = 8, mid = full ? 0 : r.offset;
  st.frame(r.s - 0.1, f);
  const hw = full ? f.hw : r.width / 2;
  // Columns across, as offsets from the ramp centre.
  const xs: number[] = [];
  const bl = full ? 0 : r.bevelL, br = full ? 0 : r.bevelR;
  if (br > 0) for (let k = 4; k > 0; k--) xs.push(-hw - (br * k) / 4);
  const nc = Math.max(1, Math.ceil(hw / 3));
  for (let k = 0; k <= nc; k++) xs.push(-hw + (2 * hw * k) / nc);
  if (bl > 0) for (let k = 1; k <= 4; k++) xs.push(hw + (bl * k) / 4);
  const rise = (u: number, x: number) => (r.height <= 0 ? 0 : full ? rampProfile(r.height, u) : rampHeight(r, u, x));
  const at = (u: number, x: number, extra = 0): V => {
    const d = full ? (x / hw) * (x > 0 ? f.L : f.R) : clampD(mid + x, f);
    return px(f, d, LIFT + 0.012 + rise(u, x) + extra);
  };
  if (wake) { g.mat(M.foam, c.kit.water); } else g.mat(r.height > 0.05 ? M.ramp : M.ramp + DECAL, sig, 0, lit ? 1 : 0.3, wet ? 1 : 0);
  g.e0 = hw; g.e1 = r.length;
  const base = g.n;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    st.frame(s0 + u * r.length - (i === N ? 0.001 : 0), f);
    const n = normalAt(st, f), k = (1.5 * r.height * Math.sqrt(u)) / r.length, nn = norm([n[0] - f.fx * k, n[1], n[2] - f.fz * k]);
    for (const x of xs) g.vert(at(u, x), nn, x, u * r.length);
  }
  g.grid(base, N + 1, xs.length);
  if (r.height > 0.05) {
    // Lip face and closed sides.
    if (wake) { g.mat(M.foam, c.kit.water); g.e0 = hw; g.e1 = r.length; } else g.use(wet ? 0x3e5262 : 0x34373c, wet ? T.plain : T.truss, 0, 1);
    st.frame(r.s - 0.001, f);
    const fwd: V = [f.fx, 0, f.fz];
    for (let k = 0; k + 1 < xs.length; k++) {
      const a = at(1, xs[k]), b = at(1, xs[k + 1]);
      g.quad(up(a, -rise(1, xs[k]) - 0.3), up(b, -rise(1, xs[k + 1]) - 0.3), b, a, fwd);
    }
    for (const [x, sg, open] of [[xs[0], -1, br > 0], [xs[xs.length - 1], 1, bl > 0]] as [number, number, boolean][]) {
      if (open) continue;
      if (!wake) g.mat(M.hazard, 0xd8a020);
      for (let i = 0; i < N; i++) {
        st.frame(s0 + (i / N) * r.length, f); const a = at(i / N, x);
        st.frame(s0 + ((i + 1) / N) * r.length - 0.001, f); const b = at((i + 1) / N, x);
        g.quad(up(a, -rise(i / N, x) - 0.2), up(b, -rise((i + 1) / N, x) - 0.2), b, a, [f.fz * sg, 0, -f.fx * sg]);
      }
    }
  }
  if (wake) for (const sg of [-1, 1]) {
    const p = c.at(r.path, r.s - 1, mid + sg * (hw + 0.6));
    if (!c.under(p[0], p[1], p[2], 2)) buoy(g, p, 0xf0c020, c.night, 1.2);
  }
  // Marker posts at the lip of full-width ramps.
  if (full) for (const sg of [-1, 1]) {
    const q = c.f(r.path, r.s - 0.5), p = pe(q, sg * (edge(q, sg) + 0.7));
    if (c.busy(p[0], p[1], p[2], 0.3)) continue;
    g.use(c.kit.dark).tube(up(p, -1), up(p, r.height + 3), 0.12, 0.1, 6);
    g.glow(sig, 1, 1).tube(up(p, r.height + 1.6), up(p, r.height + 3.1), 0.17, 0.17, 6, true);
  }
  if (!wet && !lit && r.height > 0.05 && c.dry(r.path, s0 - 3)) {
    g.mat(M.hazard + DECAL, 0xc89a30);
    c.drape(g, r.path, s0 - 2.2, s0 - 1.0, mid - hw, mid + hw, { h: LIFT + 0.01 });
  }
  if (r.glide) for (let k = 1; k <= 3; k++) if (c.dry(r.path, s0 - k * 8)) c.arrow(g, r.path, s0 - k * 8, mid, Math.min(2.2, hw * 0.5), 0xd8a020, 0.5, 0.5, LIFT + 0.015);
  c.lamp(c.at(r.path, r.s - 4, mid, 5), 16, 0.5);
  c.count(r.glide ? 'glideRamps' : 'ramps');
}
const clampD = (d: number, f: { L: number; R: number }) => Math.max(-f.R, Math.min(f.L, d));

function rails(c: Ctx) {
  for (const r of c.d.rails) {
    if (r.points.length < 2 || r.name === 'skyway-grind') continue;
    const g = c.g(r.path, r.s0), all = r.points.map(v3), pts: V[] = [all[0]];
    for (let i = 1; i < all.length; i++) if (i === all.length - 1 || dist(all[i], pts[pts.length - 1]) > 4) pts.push(all[i]);
    // Brushed steel on bolted feet, with one slim line of light along the top.
    const low = pts.map((p) => up(p, -0.05));
    g.use(0x74767e, T.plain, 0.06).sweep(low, 0.065, 8);
    g.mat(M.glow, 0x9c78ff, 3, 0.3);
    const base = g.n; let acc = 0;
    pts.forEach((p, i) => {
      if (i) acc += dist(p, pts[i - 1]);
      const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])), s: V = norm([t[2], 0, -t[0]]);
      g.vert(add(up(p, 0.02), s, 0.035), UP, acc, 0); g.vert(add(up(p, 0.02), s, -0.035), UP, acc, 1);
    });
    g.grid(base, pts.length, 2);
    for (let i = 0; i < pts.length; i++) {
      const s = r.s0 + ((r.s1 - r.s0) * i) / (pts.length - 1);
      if (!c.solid(r.path, s)) continue;
      const foot = c.at(r.path, s, r.offset, 0), q: V = [pts[i][0], foot[1], pts[i][2]];
      g.use(c.kit.dark).tube(up(q, -0.3), low[i], 0.035, 0.035, 5);
      g.tube(q, up(q, 0.06), 0.14, 0.11, 6, true);
    }
    g.glow(RIDE, 0.8, 1).blob(pts[0], 0.16, 0.16, 0.16, 6, 4);
    for (let k = 1; k <= 3; k++) { const s = r.s0 - k * 6; if (c.dry(r.path, s)) c.arrow(g, r.path, s, r.offset, 0.8, RIDE, 0.4, 0.35, LIFT + 0.015); }
    c.count('rails');
  }
}

/** Hoop around centre o facing dir. */
export function hoop(g: Mesh, o: V, dir: V, R: number, col: number, th = 0.3, n = 24, shell = 0x2c3036) {
  const t = norm(dir), s = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : UP)), u = cross(s, t);
  const ring = (r: number, z = 0, a0 = 0, a1 = Math.PI * 2, m = n) => Array.from({ length: m + 1 }, (_, i): V => { const a = a0 + ((a1 - a0) * i) / m; return add(add(add(o, s, Math.cos(a) * r), u, Math.sin(a) * r), t, z); });
  g.use(shell).sweep(ring(R + th * 1.3), th, 5);
  g.glow(col, 1).sweep(ring(R + th * 0.2), th * 0.6, 4);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, [p, q] = [ring(R + th, 0, a, a, 1)[0], ring(R + th + 1.1, 0, a, a, 1)[0]];
    g.use(0xd8d8d4).beam(p, q, 0.7, 0.7, true);
    g.glow(col, 1, 1).sweep(ring(R + th * 2.8, 0, a - 0.3, a + 0.3, 4), th * 0.4, 3);
  }
  return { s, u, t };
}

function glide(c: Ctx, gl: Glide) {
  const plan = skyPlan(c.d);
  const routeCol = (id: string, route?: string) => {
    const fr = gl.fork?.routes.find((q) => q.id === route);
    if (fr) return hex(fr.color);
    const sr = plan && plan.glide === gl ? plan.routes.find((q) => id.startsWith(`${q.id}-`)) : undefined;
    return sr ? hex(sr.color) : SIGNALS.glide;
  };
  for (const r of gl.rings) { hoop(c.g(r.path, r.s), v3(r.pos), v3(r.dir), r.radius, routeCol(r.id, r.route), 0.35); c.count('rings'); }
  for (const u of gl.updrafts) {
    const m = c.g(u.path, u.s), H = u.top - u.bottom;
    hoop(m, [u.x, u.bottom, u.z], UP, u.radius, SIGNALS.glide, 0.35, 20);
    // Streamers standing up in the blast.
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * 6.283, rr = u.radius * (k % 2 ? 0.95 : 0.6), y0 = u.bottom + ((k * 7) % 10) / 10 * H * 0.4, L = H * 0.45;
      m.mat(M.glow, 0xffe8c0, 4, 0.6);
      const b = m.n, tx = -Math.sin(a) * 0.25, tz = Math.cos(a) * 0.25;
      for (let i = 0; i <= 6; i++) {
        const q = a + i * 0.08, x = u.x + Math.cos(q) * rr, y = y0 + (L * i) / 6, z = u.z + Math.sin(q) * rr, w = Math.sin((i / 6) * 3.14);
        m.v(x - tx * w, y, z - tz * w, 0, 1, 0, i * 2, 0); m.v(x + tx * w, y, z + tz * w, 0, 1, 0, i * 2, 1);
        if (i) { const o = b + i * 2 - 2; m.tri(o, o + 1, o + 3); m.tri(o, o + 3, o + 2); m.tri(o, o + 3, o + 1); m.tri(o, o + 2, o + 3); }
      }
    }
    c.count('updrafts');
  }
  // Guide lights down both sides of the corridor.
  for (let s = gl.s0 + 25; s < gl.s1 - 10; s += 30) {
    const m = c.g(gl.path, s), f = c.f(gl.path, s);
    for (const sg of [-1, 1]) { const p = px(f, sg * Math.min(gl.halfWidth, 24)); p[1] = flightAt(gl, s); m.glow(SIGNALS.glide, 1, 1).blob(p, 0.6, 0.6, 0.6, 6, 3); }
  }
  // Route arrows under each branch of a forked glide.
  const guide = (pts: V[], col: number, s: (i: number) => number) => pts.forEach((p, i) => {
    if (i + 1 >= pts.length) return;
    const t = norm(sub(pts[i + 1], p)), sd = norm(cross(t, UP)), m = c.g(gl.path, s(i));
    m.glow(col, 0.9);
    for (const sg of [-1, 1]) m.quad2(add(p, t, 1.5), add(add(p, t, -1.5), sd, sg * 2.6), add(add(p, t, -2.6), sd, sg * 2.6), add(p, t, 0.4));
  });
  if (plan && plan.glide === gl) for (const r of plan.routes) {
    const pts: V[] = [], ss: number[] = [];
    for (let q = plan.fork + 0.04; q < plan.join - 0.03; q += 18 / plan.length) {
      const s = gl.s0 + q * plan.length, a = routeAt(r, q), p = c.at(gl.path, s, a.off); p[1] = flightAt(gl, s) + a.dy - 6; pts.push(p); ss.push(s);
    }
    guide(pts, hex(r.color), (i) => ss[i]);
  }
  if (gl.fork) for (const r of gl.fork.routes) {
    const step = Math.max(1, Math.round(18 / gl.fork.spacing)), pts = r.points.filter((_, i) => i % step === 0).map((p) => up(v3(p), -6));
    guide(pts, hex(r.color), (i) => gl.fork!.s0 + i * 18);
  }
  // Landing zone.
  const L = Math.min(80, gl.landing1 - gl.landing0), m = c.g(gl.path, gl.landing0 + 1);
  if (L > 10 && c.solid(gl.path, gl.landing0 + 2)) {
    for (const sg of [-1, 1]) {
      const p = c.beside(gl.path, gl.landing0 + 3, sg, 1.2);
      m.use(c.kit.metal, T.truss).beam(up(p, -1), up(p, 7), 0.7);
      m.glow(SIGNALS.glide, 1, 1).blob(up(p, 7.6), 0.8, 0.8, 0.8, 8, 4);
      m.glow(SIGNALS.glide, 0.5).tube(up(p, 8), up(p, 30), 0.2, 0.04, 5);
      if (c.dry(gl.path, gl.landing0 + 2)) {
        m.mat(M.paint + DECAL, 0xd8a020, 0, 0.5);
        c.drape(m, gl.path, gl.landing0 + 2, gl.landing0 + L, (f) => sg * (f.hw - 1.2), (f) => sg * (f.hw - 1.6), { h: LIFT + 0.02, step: 5 });
      } else for (let s = gl.landing0 + 10; s < gl.landing0 + L; s += 12) buoy(m, c.beside(gl.path, s, sg, 2.5), SIGNALS.glide, c.night, 0.8);
    }
    if (c.dry(gl.path, gl.landing0 + 10)) for (let s = gl.landing0 + 10; s < gl.landing0 + L; s += 14) c.arrow(m, gl.path, s, 0, 3, 0xd8a020, 0.5, 0.8, LIFT + 0.02);
  }
}

function transfer(c: Ctx, tr: Transfer) {
  if (tr.points.length < 3) return;
  const g = c.g(tr.path, tr.s0 - 1), pts = tr.points.map(v3), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i], pts[i - 1]));
  const total = cum[cum.length - 1], R = Math.max(6, Math.min(9, tr.halfWidth + 1));
  const at = (d: number) => {
    let i = 1; while (i < pts.length - 1 && cum[i] < d) i++;
    const dir = norm(sub(pts[i], pts[i - 1])), u = norm(cross(cross(dir, UP), dir));
    return { dir, u, c: add(mix(pts[i - 1], pts[i], (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)), u, R * 0.6) };
  };
  if (c.dry(tr.path, tr.s0 - 8)) pad(c, tr.path, tr.s0 - 16, tr.s0 - 0.1, 0, Math.min(5, c.f(tr.path, tr.s0 - 5).hw - 1), SIGNALS.boost);
  let prev: ReturnType<typeof at> | null = null;
  for (const d of [3, 10, 17, 24]) {
    if (d > total / 2) break;
    const h = at(d), { s, u } = hoop(g, h.c, h.dir, R, SIGNALS.boost, 0.5, 20, 0x8a9098);
    const rim = (q: ReturnType<typeof at>, a: number) => add(add(q.c, s, Math.cos(a) * (R + 0.8)), u, Math.sin(a) * (R + 0.8));
    if (prev) for (let k = 0; k <= 8; k++) { const a = (k / 8) * Math.PI; g.use(0x8a9098).beam(rim(prev, a), rim(h, a), 0.3); }
    for (const sg of [-1, 1]) {
      const top = add(h.c, s, sg * (R + 0.8)), foot = add([top[0], pts[0][1] - 4, top[2]], [s[0], 0, s[2]], sg * 3);
      g.use(c.kit.metal, T.truss).beam(foot, top, 0.9);
    }
    prev = h;
  }
  for (let d = 60; d < total - 25; d += 45) { const h = at(d); hoop(c.g(tr.path, tr.s0 + ((tr.s1 - tr.s0) * d) / total), h.c, h.dir, R, SIGNALS.boost, 0.3, 18); }
  c.claim(tr.path, 0, tr.s0 - 20, tr.s0 + 5);
  c.lamp(up(pts[0], 8), 30, 1);
  c.count('launchers');
}

function paint(c: Ctx) {
  const d = c.d, st = c.t.strips[0];
  for (const s of d.closed ? [d.startS] : [d.startS, d.finishS]) {
    if (!c.dry(0, s)) continue;
    const g = c.g(0, s), hw = c.f(0, s).hw - 0.4;
    g.mat(M.chequer + DECAL, 0xe8e6e0);
    c.drape(g, 0, s - 1.35, s + 1.35, -hw, hw, { h: LIFT + 0.012, cols: 4 });
  }
  for (const q of d.grid) {
    const l = c.t.locateOn(0, q.x, q.y, q.z, st.wrap(d.startS - 30));
    if (!c.dry(0, l.s)) continue;
    const g = c.g(0, l.s), s = l.s + 1.6, x = l.offset;
    g.mat(M.paint + DECAL, WHITE);
    const o = { h: LIFT + 0.01 };
    c.drape(g, 0, s, s + 0.25, x - 1.3, x + 1.3, o);
    for (const sg of [-1, 1]) c.drape(g, 0, s - 1.4, s, x + sg * 1.3 - 0.1, x + sg * 1.3 + 0.1, o);
  }
  for (const h of d.hazards) for (let k = 0; k < 3; k++) {
    const s = h.s - 22 - k * 6 - (h.motion?.travel ?? 0);
    if (c.dry(h.path, s)) c.arrow(c.g(h.path, s), h.path, s, h.offset, 1.4, SIGNALS.caution, 0.4, 0.6, LIFT + 0.012);
  }
}

/** Arrows into each shortcut and a pair of lit posts at its mouth. */
function cuts(c: Ctx) {
  for (const P of c.d.paths) {
    const b = P.branch;
    if (!b || b.hidden || (c.d.id === 'supertree-loop' && P.id === 'skyway')) continue;
    const boost = b.kind === 'boost' || b.needsBoost > 0, col = boost ? SIGNALS.boost : b.traversal === 'rail' ? RIDE : 0xe0a830;
    const g = c.g(b.parent, b.splitS);
    if (boost) for (let i = 0; i < 3; i++) {
      const s = b.splitS - 26 + i * 9;
      if (c.dry(b.parent, s)) c.arrow(g, b.parent, s, b.side * Math.max(0, c.f(b.parent, s).hw - 3), 1.5, col, 0.7, 0.6, LIFT + 0.02);
    }
    let gate = -1;
    for (let s = 4; s < P.length * 0.6; s += 2.5) {
      const m = c.sample(P.index, s);
      if (m.solid && walled(m, 1) && walled(m, -1)) { gate = s + 2; break; }
    }
    if (gate < 0) continue;
    const afloat = !c.dry(b.parent, b.splitS);
    if (c.dry(P.index, gate)) for (let s = afloat ? gate + 4 : Math.max(6, gate - 18); s <= gate + (afloat ? 12 : 8); s += 7) if (c.dry(P.index, s)) c.arrow(g, P.index, s, 0, Math.min(1.8, c.f(P.index, s).hw * 0.5), col, 0.7, 0.6, LIFT + 0.03);
    for (const sg of [-1, 1]) {
      if (afloat) break;
      const p = c.beside(P.index, gate, sg, 0.8);
      if (c.busy(p[0], p[1], p[2], 0.2)) continue;
      g.use(c.kit.dark).tube(up(p, -1), up(p, 3.4), 0.13, 0.11, 6, true);
      g.glow(col, 1, 1).tube(up(p, 2), up(p, 3.3), 0.17, 0.17, 6);
    }
    c.lamp(c.at(P.index, gate, 0, 4), 14, 0.6);
    c.count('cutGates');
  }
}

function hazard(g: Mesh, f: Fr, h: Hazard, wet: boolean) {
  const r = Math.max(0.5, h.radius), k = h.kind.toLowerCase();
  const beacon = (y: number) => g.glow(SIGNALS.caution, 1, 2).blob(f.p(0, y, 0), 0.25, 0.25, 0.25, 6, 3);
  if (/boat|ship|ferry|tug|tender/.test(k)) {
    boat(g, f, Math.max(5, r * 3), Math.max(2, r * 1.2), 0xb83a2a);
    beacon(3.0);
  } else if (wet || /buoy/.test(k)) buoy(g, f.o, 0xe0602a, true, r / 0.6);
  else if (/tyre|tire/.test(k)) {
    g.use(0x3a3a3c, T.tyres, 0, 1).lathe(f.o, [[r, -0.1], [r, 1.1], [r * 0.7, 1.15], [r * 0.6, 0.9]], 12);
    g.use(0xc83a2a).lathe(f.o, [[r + 0.03, 0.35], [r + 0.03, 0.6]], 12);
    g.use(0xe8e8e8).lathe(f.o, [[r + 0.03, 0.6], [r + 0.03, 0.85]], 12);
    g.use(0x222222).tube(f.o, f.p(0, 1.6, 0), 0.06, 0.06, 4);
    beacon(1.75);
  } else {
    g.mat(M.hazard, 0xf0b020).lathe(f.o, [[r, -0.1], [r, 1.3], [r * 0.85, 1.5], [0, 1.5]], 12);
    beacon(1.8);
  }
}

/** Bumboat along the frame's z axis. */
export function boat(g: Mesh, f: Fr, L: number, W: number, band = 0xb83a2a) {
  const hl = L / 2, hw = W / 2, H = Math.min(1.1, 0.5 + W * 0.18);
  const sec: [number, number, number][] = [[-hl, 0.7, 0.1], [-hl * 0.6, 1, 0], [hl * 0.4, 1, 0], [hl * 0.8, 0.6, 0.15], [hl, 0.05, 0.4]];
  for (const sg of [-1, 1]) {
    for (let i = 0; i + 1 < sec.length; i++) {
      const [z0, w0, r0] = sec[i], [z1, w1, r1] = sec[i + 1], n = f.dir(sg, 0, i > 1 ? 0.5 : 0);
      const P = (z: number, w: number, y: number, k = 1) => f.p(sg * hw * w * k, y, z);
      g.use(i === 3 ? 0x2f6a4a : 0x4a3426, T.timber).quad(P(z0, w0, -0.3, 0.75), P(z1, w1, -0.3, 0.75), P(z1, w1, H * 0.7 + r1), P(z0, w0, H * 0.7 + r0), n);
      g.use(band).quad(P(z0, w0, H * 0.7 + r0), P(z1, w1, H * 0.7 + r1), P(z1, w1, H + r1), P(z0, w0, H + r0), n);
      if (sg > 0) g.use(0x8a6a4a, T.timber).quad(f.p(-hw * w0, H + r0 - 0.1, z0), f.p(hw * w0, H + r0 - 0.1, z0), f.p(hw * w1, H + r1 - 0.1, z1), f.p(-hw * w1, H + r1 - 0.1, z1), UP);
    }
    for (let z = -hl * 0.6; z <= hl * 0.45; z += (hl * 1.05) / 3) g.use(0x5a4030).beam(f.p(sg * hw * 0.85, H, z), f.p(sg * hw * 0.85, H + 1.5, z), 0.1);
    g.use(0x6a4c36, T.slats).quad(f.p(sg * hw * 0.85, H, -hl * 0.6), f.p(sg * hw * 0.85, H, hl * 0.45), f.p(sg * hw * 0.85, H + 0.6, hl * 0.45), f.p(sg * hw * 0.85, H + 0.6, -hl * 0.6), f.dir(sg, 0, 0));
    // Curved canopy.
    g.use(0xd8ccb0).quad(f.p(sg * hw * 1.05, H + 1.45, -hl * 0.7), f.p(sg * hw * 1.05, H + 1.45, hl * 0.55), f.p(0, H + 1.85, hl * 0.55), f.p(0, H + 1.85, -hl * 0.7), UP);
    g.use(0x6a5a48).quad(f.p(sg * hw * 1.05, H + 1.43, -hl * 0.7), f.p(sg * hw * 1.05, H + 1.43, hl * 0.55), f.p(0, H + 1.83, hl * 0.55), f.p(0, H + 1.83, -hl * 0.7), [0, -1, 0]);
  }
  g.use(0x4a3426).quad(f.p(-hw * 0.55, -0.3, -hl), f.p(hw * 0.55, -0.3, -hl), f.p(hw * 0.7, H + 0.1, -hl), f.p(-hw * 0.7, H + 0.1, -hl), mul(f.z, -1));
  g.use(0x2a2420).box(f, 0, H + 0.5, -hl * 0.1, W * 0.5, 1.0, L * 0.4);
}
