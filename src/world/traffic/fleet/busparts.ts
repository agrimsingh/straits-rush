/** Modelled fittings for the buses: headlamp clusters, mirrors, mouldings and louvres. */
import type { Hull } from './hull';
import { add, M, mix, norm, scale, sub, type Mesh, type V2, type V3 } from './kit';

type Hit = { p: V3; n: V3 };
const front = (h: Hull, x: number, y: number): Hit => h.hit([x, y, h.zf - 0.3], [0, 0, 1], 4) ?? { p: [x, y, h.frontZ(x, y)], n: [0, 0, -1] };
const rear = (h: Hull, x: number, y: number): Hit => h.hit([x, y, h.zr + 0.3], [0, 0, -1], 4) ?? { p: [x, y, h.rearZ(x, y)], n: [0, 0, 1] };
const lift = (s: Hit, d: number): V3 => add(s.p, scale(s.n, d));

export interface Cluster {
  /** Inner and outer x, then [bottom, top] heights at the inner, middle and outer stations. */
  x0: number; x1: number; lo: [number, number, number]; hi: [number, number, number];
}
const through = (a: [number, number, number], t: number) => a[0] * (1 - t) * (1 - 2 * t) + a[1] * 4 * t * (1 - t) + a[2] * t * (2 * t - 1);

/** Headlamp cluster on the right of the nose: a raised bezel around a face carrying the lamp units. */
export function cluster(m: Mesh, h: Hull, c: Cluster, lod: number) {
  const n = [8, 4, 2][lod], up = [0.012, 0.025, 0.05][lod];
  const at = (t: number, v: number) => front(h, mix(c.x0, c.x1, t), mix(through(c.lo, t), through(c.hi, t), v));
  m.use(M.cluster);
  let b = m.count;
  for (let i = 0; i <= n; i++) for (const v of [0, 1]) { const s = at(i / n, v); m.v(...lift(s, up), ...s.n, i / n, v); }
  for (let i = 0; i < n; i++) m.q(b + i * 2, b + i * 2 + 2, b + i * 2 + 3, b + i * 2 + 1);
  if (lod === 2) return;
  // bezel: a lip standing over the face and falling back into the panel
  const ring: [number, number][] = [];
  for (let i = 0; i <= n; i++) ring.push([i / n, 0]);
  for (let i = n; i >= 0; i--) ring.push([i / n, 1]);
  const mid = at(0.5, 0.5).p;
  m.use(M.gloss, 0x121314);
  b = m.count;
  for (const [t, v] of ring) {
    const s = at(t, v), o = norm(sub(s.p, mid)), e = norm([o[0] * 0.6, v ? 1 : -1, o[2]]);
    const out = add(s.p, scale(e, 0.035));
    m.v(...lift(s, up), ...scale(e, -1), 0, 0, 0.5);
    m.v(...add(lift(s, up + 0.018), scale(e, 0.008)), ...s.n);
    m.v(...add(out, scale(s.n, -0.01)), ...norm(add(s.n, e)));
  }
  const N = ring.length;
  for (let i = 0; i < N; i++) { const a = b + i * 3, d = b + ((i + 1) % N) * 3; m.q(a, d, d + 1, a + 1); m.q(a + 1, d + 1, d + 2, a + 2); }
}

/** Moulded mirror on a swept arm, right side. `reach` carries the head further forward. */
export function busMirror(m: Mesh, h: Hull, y: number, reach: number, lod: number) {
  const hw = h.o.W / 2, x = hw - 0.16, z = h.frontZ(x, y + 0.15);
  const c: V3 = [hw + 0.08, y - 0.25, z - reach];
  m.use(M.gloss, 0x17181a);
  if (lod === 2) { m.box(...c, 0.2, 0.46, 0.1, 'tb'); return; }
  const seg = lod ? 4 : 7;
  const arm: V3[] = [[x, y + 0.12, z + 0.06], [x + 0.08, y + 0.24, z - reach * 0.35], [hw + 0.02, y + 0.24, z - reach * 0.8], [c[0], y + 0.14, c[2] - 0.01], [c[0], c[1] + 0.15, c[2]]];
  m.tube(arm, [[0.06, 0.07], [0.045, 0.055], [0.04, 0.05], [0.04, 0.05], [0.05, 0.05]], seg);
  // housing, rounded in front and flat behind
  const flat = (o: V3, k = 0.35) => (p: V3): V3 => {
    const dz = p[2] - o[2], dy = p[1] - o[1];
    return [o[0] + (p[0] - o[0]) * (1 + dy * 0.5), p[1], o[2] + (dz > 0 ? dz * k : dz) + (p[0] - o[0]) * 0.25];
  };
  m.blob(c, [0.12, 0.25, 0.09], lod ? 5 : 8, lod ? 8 : 10, 0.55, flat(c));
  if (lod === 0) {
    m.blob([x, y + 0.12, z + 0.01], [0.07, 0.1, 0.06], 5, 8, 0.7);
    // kerb-view pod under the main head
    const k: V3 = [c[0] - 0.01, c[1] - 0.3, c[2]];
    m.blob(k, [0.09, 0.08, 0.07], 5, 10, 0.7, flat(k));
  }
  m.use(M.mirror);
  const g = (dx: number, dy: number): V3 => [c[0] + dx, c[1] + dy, c[2] + 0.036 + dx * 0.25];
  m.quad(g(-0.09, -0.19), g(0.09, -0.19), g(0.1, 0.19), g(-0.1, 0.19), norm([-0.25, 0, 1]));
}

/** Raised strip along one flank between s0 and s1. side +1 right, -1 left. */
export function moulding(m: Mesh, h: Hull, side: number, s0: number, s1: number, y: number, hgt: number, proud: number, lod: number) {
  const n = Math.max(1, Math.ceil((s1 - s0) / (lod ? 3 : 1.2))), b = m.count;
  const prof: [number, number, number, number][] = lod ? [[-0.5, 0, -0.6, 0.7], [0, 1, 0, 1], [0.5, 0, 0.6, 1]] : [[-0.5, -0.2, -1, 0.5], [-0.3, 1, -0.4, 0.9], [0.3, 1, 0.4, 1], [0.5, -0.2, 1, 1]];
  const K = prof.length;
  for (let i = 0; i <= n; i++) {
    const z = h.z(mix(s0, s1, i / n)), x = h.sideX(z, y);
    for (const [v, d, ny, ao] of prof) m.v(side * (x + d * proud + (lod ? 0.006 : 0)), y + v * hgt, z, side, ny, 0, 0, 0, ao);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < K - 1; j++) { const a = b + i * K + j; m.q(a, a + K, a + K + 1, a + 1); }
}

/** Strip following the nose or tail through [x, y] points on the right half; mirror with both(). */
export function endStrip(m: Mesh, h: Hull, end: number, pts: V2[], hgt: number, proud: number, lod: number) {
  const f = end < 0 ? front : rear, path: V2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const k = lod ? 2 : pts[i + 1][0] > 0.8 ? 6 : 4;
    for (let j = 0; j < k; j++) path.push([mix(pts[i][0], pts[i + 1][0], j / k), mix(pts[i][1], pts[i + 1][1], j / k)]);
  }
  path.push(pts[pts.length - 1]);
  const b = m.count, prof: [number, number, number][] = [[-0.5, -0.3, -1], [-0.25, 1, -0.3], [0.25, 1, 0.3], [0.5, -0.3, 1]];
  for (const [x, y] of path) for (const [v, d, ny] of prof) {
    const s = f(h, x, y + v * hgt);
    m.v(...lift(s, d * proud + (lod ? 0.01 : 0)), ...norm([s.n[0], s.n[1] + ny, s.n[2]]), 0, 0, v < -0.4 ? 0.6 : 1);
  }
  for (let i = 0; i < path.length - 1; i++) for (let j = 0; j < 3; j++) { const a = b + i * 4 + j; m.q(a, a + 4, a + 5, a + 1); }
}

/** Louvre blades over a dark panel. `at` maps (u, y) onto the body. */
function louvres(m: Mesh, at: (u: number, y: number) => Hit, u0: number, u1: number, y0: number, y1: number, n: number, seg: number) {
  m.use(M.solid, 0x1a1a1b);
  n = Math.round(n * 1.4);
  for (let k = 0; k < n; k++) {
    const y = mix(y0, y1, (k + 0.5) / n), t = ((y1 - y0) / n) * 0.3, b = m.count;
    for (let i = 0; i <= seg; i++) {
      const u = mix(u0, u1, i / seg), s = at(u, y), top = at(u, y + t), bot = at(u, y - t);
      const upN = norm([s.n[0], 0.5, s.n[2]]), dnN = norm([s.n[0], -1.2, s.n[2]]);
      m.v(...lift(top, 0), ...upN, 0, 0, 0.5); m.v(...lift(bot, 0.012), ...upN, 0, 0, 0.8);
      m.v(...lift(bot, 0.012), ...dnN, 0, 0, 0.4); m.v(...lift(bot, -0.005), ...dnN, 0, 0, 0.3);
    }
    for (let i = 0; i < seg; i++) { const a = b + i * 4; m.q(a, a + 4, a + 5, a + 1); m.q(a + 2, a + 6, a + 7, a + 3); }
  }
}
export const sideLouvres = (m: Mesh, h: Hull, side: number, s0: number, s1: number, y0: number, y1: number, n: number) =>
  louvres(m, (s, y) => ({ p: [side * h.sideX(h.z(s), y), y, h.z(s)], n: [side, 0, 0] }), s0, s1, y0, y1, n, 1);

/** Access hatch standing slightly proud of the flank, with a latch. */
export function hatchPanel(m: Mesh, h: Hull, side: number, s: number, y: number, w: number, hgt: number) {
  const z = h.z(s), x = h.sideX(z, y);
  m.use(M.paint);
  m.rbox([side * (x - 0.004), y, z], [0.03, hgt, w], 0.012, 1);
  m.use(M.solid, 0x151515);
  m.box(side * (x + 0.012), y + hgt * 0.25, z, 0.012, 0.04, 0.1, side > 0 ? 'l' : 'r');
}

/** Flat disc facing out of the body, uv -1..1. */
function disc(m: Mesh, s: Hit, r: number, up: number, seg: number) {
  const t1 = norm([s.n[2], 0, -s.n[0]]), t2: V3 = [s.n[1] * t1[2] - s.n[2] * t1[1], s.n[2] * t1[0] - s.n[0] * t1[2], s.n[0] * t1[1] - s.n[1] * t1[0]];
  const c = lift(s, up), ci = m.v(...c, ...s.n, 0, 0);
  for (let k = 0; k < seg; k++) {
    const a = (k / seg) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
    m.v(c[0] + (t1[0] * x + t2[0] * y) * r, c[1] + (t1[1] * x + t2[1] * y) * r, c[2] + (t1[2] * x + t2[2] * y) * r, ...s.n, x, y);
  }
  for (let k = 0; k < seg; k++) m.tri(ci, ci + 1 + k, ci + 1 + ((k + 1) % seg));
}

/** Column of small separate round lamps on the right of the tail: indicator, stop, tail, reverse. */
export function tailStack(m: Mesh, h: Hull, x: number, y: number, lod: number) {
  const up = lod ? 0.03 : 0.014, seg = lod ? 6 : 10, pitch = 0.15, r = 0.058;
  // dark carrier
  m.use(M.gloss, 0x101011);
  const b = m.count, n = lod ? 1 : 3;
  for (let i = 0; i <= n; i++) for (const dx of [-0.08, 0.08]) { const s = rear(h, x + dx, mix(y - 0.09, y + 3 * pitch + 0.09, i / n)); m.v(...lift(s, up * 0.6), ...s.n); }
  for (let i = 0; i < n; i++) m.q(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
  [0x000000, 0x010000, 0x010000, 0x020000].forEach((k, i) => { m.use(M.round, k); disc(m, rear(h, x, y + i * pitch), r, up, seg); });
}

/** Small round marker lamp. kind 0 reverse, 1 red, 2 amber. */
export function marker(m: Mesh, h: Hull, x: number, y: number, kind: number, lod: number) {
  m.use(M.round, kind << 16); disc(m, rear(h, x, y), 0.045, lod ? 0.03 : 0.012, lod ? 6 : 10);
}

/** Sticker lying on the tail. kind selects the artwork in the shader. */
export function sticker(m: Mesh, h: Hull, x: number, y: number, w: number, hgt: number, kind: number, lod: number) {
  m.use(M.sticker, kind << 16);
  const s = rear(h, x, y), c = lift(s, lod ? 0.035 : 0.012), a = w / 2, b = hgt / 2;
  m.quad([c[0] - a, c[1] - b, c[2]], [c[0] + a, c[1] - b, c[2]], [c[0] + a, c[1] + b, c[2]], [c[0] - a, c[1] + b, c[2]], [0, 0, 1]);
}

/** Camera pod and high brake lamp at the rear window, tow cover and hatch handle. */
export function rearFittings(m: Mesh, h: Hull, cam: number, brake: number, handleY: number, tow: number, lod: number) {
  m.use(M.solid, 0x151515);
  const z = rear(h, 0, cam).p[2];
  if (lod === 0) {
    m.rbox([0, cam, z + 0.03], [0.26, 0.07, 0.09], 0.025, 1);
    m.use(M.visor); disc(m, { p: [0, cam - 0.005, z + 0.075], n: [0, 0, 1] }, 0.025, 0.004, 8);
    m.use(M.solid, 0x151515);
    m.rbox([0, handleY, rear(h, 0, handleY).p[2] + 0.005], [0.2, 0.11, 0.03], 0.012, 1);
    m.use(M.metal, 0x8a8a88); m.box(0.55, tow, rear(h, 0.55, tow).p[2] + 0.04, 0.12, 0.09, 0.05, 'f');
  } else {
    m.box(0, cam, z + 0.03, 0.26, 0.07, 0.09, 'f');
    m.box(0, handleY, rear(h, 0, handleY).p[2] + 0.02, 0.2, 0.11, 0.03, 'f');
  }
  m.use(M.tail); m.box(0, brake, rear(h, 0, brake).p[2] + (lod ? 0.03 : 0.012), 0.34, 0.04, 0.03, 'f');
}
