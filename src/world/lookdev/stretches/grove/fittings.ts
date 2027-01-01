// Kerbs and light fittings of the grove.
import { GLOW, Mesh, Rng, UP, scale3, v3, type C3, type V } from '../../stretch/nature/mesh';

import { MAT } from './shading';

const IRON: C3 = [0.05, 0.05, 0.055];
export const paint = (m: Mesh, c: C3, code: number = MAT.paint) => { m.code = code; m.tint = c; m.ao = 1; };
const up = (o: V, h: number) => v3(o.x, o.y + h, o.z);

/** Flip the triangles added since `from` when they face away from their normals. */
export function fixWinding(m: Mesh, from: number) {
  if (from >= m.idx.length) return;
  const P = (i: number, A: number[]) => v3(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]);
  for (let i = from; i < m.idx.length; i += 3) {
    const a = m.idx[i], b = m.idx[i + 1], c = m.idx[i + 2], o = P(a, m.p);
    const n = P(b, m.p).sub(o).cross(P(c, m.p).sub(o));
    if (n.lengthSq() < 1e-12) continue;
    if (n.dot(P(a, m.n)) < 0) for (let k = from; k < m.idx.length; k += 3) { const t = m.idx[k + 1]; m.idx[k + 1] = m.idx[k + 2]; m.idx[k + 2] = t; }
    return;
  }
}

/** Sweep a profile of [outward, up, occlusion] along stations, each with an outward direction. */
export function sweep(m: Mesh, st: { p: V; out: V }[], prof: [number, number, number][], tile = 0.5) {
  let len = 0;
  const L = st.map((s, i) => (len += i ? s.p.distanceTo(st[i - 1].p) : 0));
  for (let f = 0; f < prof.length - 1; f++) {
    const [o0, h0, a0] = prof[f], [o1, h1, a1] = prof[f + 1], b = m.count;
    st.forEach((s, i) => {
      const n = s.out.clone().multiplyScalar(-(h1 - h0)).addScaledVector(UP, o1 - o0).normalize();
      m.vert(s.p.clone().addScaledVector(s.out, o0).addScaledVector(UP, h0), n, L[i] * tile, (h0 + o0) * tile, a0);
      m.vert(s.p.clone().addScaledVector(s.out, o1).addScaledVector(UP, h1), n, L[i] * tile, (h1 + o1) * tile, a1);
    });
    const from = m.idx.length; m.grid(b, st.length, 2); fixWinding(m, from);
  }
}

export type Station = { p: V; out: V };
export type Profile = [number, number, number][];

/** Quad facing `n` whichever way it is wound. */
export function panel(m: Mesh, a: V, b: V, c: V, d: V, n: V, ao0 = m.ao, ao1 = m.ao) {
  const k = m.count;
  m.vert(a, n, 0, 0, ao0); m.vert(b, n, 1, 0, ao0); m.vert(d, n, 0, 1, ao1); m.vert(c, n, 1, 1, ao1);
  const from = m.idx.length; m.grid(k, 2, 2); fixWinding(m, from);
}

/** Close the end of a swept profile. */
export function cap(m: Mesh, s: Station, prof: Profile, n: V) {
  const P = ([o, h]: [number, number, number]) => s.p.clone().addScaledVector(s.out, o).addScaledVector(UP, h);
  const k = m.count;
  for (const q of prof) m.vert(P(q), n, 0, 0, q[2]);
  const from = m.idx.length;
  for (let i = 1; i < prof.length - 1; i++) m.idx.push(k, k + i, k + i + 1);
  fixWinding(m, from);
}

/** A beam of square section between two points. */
export function beam(m: Mesh, a: V, b: V, w: number, h = w) {
  const d = b.clone().sub(a).normalize(), x = (Math.abs(d.y) > 0.95 ? v3(1, 0, 0) : UP.clone()).cross(d).normalize(), y = d.clone().cross(x);
  const C = [x.clone().multiplyScalar(w / 2).addScaledVector(y, h / 2), x.clone().multiplyScalar(-w / 2).addScaledVector(y, h / 2)];
  C.push(C[0].clone().negate(), C[1].clone().negate());
  const N = [y, x.clone().negate(), y.clone().negate(), x];
  for (let i = 0; i < 4; i++) {
    const c0 = C[i], c1 = C[(i + 1) % 4];
    panel(m, a.clone().add(c0), a.clone().add(c1), b.clone().add(c1), b.clone().add(c0), N[i]);
  }
}

/** Chamfered kerb profile of height h and width w. */
export const kerbProfile = (h: number, w: number, foot = -0.5): Profile => [[0, foot, 0.35], [0, 0, 0.4], [0, h - 0.04, 0.85], [0.04, h, 1], [w - 0.04, h, 1], [w, h - 0.04, 0.8], [w, foot, 0.4]];

/** Run of separate chamfered stones along a line, each a little out of true and of its own tone. */
export function stones(m: Mesh, at: (d: number) => Station, len: number, unit: number, prof: Profile, c: C3, code: number, R: Rng, gap = 0.02) {
  const n = Math.max(1, Math.round(len / unit)), L = len / n;
  for (let i = 0; i < n; i++) {
    const A = at(i * L + gap / 2), B = at((i + 1) * L - gap / 2), j = R.r(-0.008, 0.008), dy = R.r(-0.006, 0.006);
    for (const s of [A, B]) s.p.addScaledVector(s.out, j).y += dy;
    paint(m, scale3(c, R.r(0.86, 1.12)), code);
    sweep(m, [A, B], prof);
  }
  // Dark core behind the joints.
  const steps = Math.max(1, Math.ceil(len / 3)), top = Math.max(...prof.map((q) => q[1])) - 0.03, o0 = prof[0][0] + 0.02, o1 = prof[prof.length - 1][0] - 0.02;
  paint(m, scale3(c, 0.3), MAT.rubber);
  sweep(m, Array.from({ length: steps + 1 }, (_, i) => at((i / steps) * len)), [[o0, prof[0][1], 0.3], [o0, top, 0.4], [o1, top, 0.4]]);
}

/** Slim straight pole with a cluster of small spots at its head, as stand around the grove. */
export function mast(m: Mesh, o: V, H: number, dx: number, dz: number, c: C3, seg: number) {
  paint(m, IRON, MAT.metal);
  m.tube([up(o, -0.8), up(o, 0.5), up(o, H)], [0.16, 0.11, 0.06], seg);
  const side = v3(-dz, 0, dx), bar = up(o, H - 0.1);
  beam(m, bar.clone().addScaledVector(side, -0.6), bar.clone().addScaledVector(side, 0.6), 0.07);
  for (const k of [-0.45, 0, 0.45]) {
    const h = v3(bar.x + dx * 0.15 + side.x * k, bar.y + 0.05, bar.z + dz * 0.15 + side.z * k), tip = v3(h.x + dx * 0.15, h.y - 0.2, h.z + dz * 0.15);
    paint(m, IRON, MAT.metal); m.tube([h, tip], [0.08, 0.13], seg);
    paint(m, scale3(c, 10), GLOW); m.tube([tip, v3(tip.x + dx * 0.02, tip.y - 0.03, tip.z + dz * 0.02)], [0.11, 0.01], seg);
  }
  return v3(o.x + dx * 0.3, o.y + H - 0.3, o.z + dz * 0.3);
}

/** Low curved bollard of the Gardens' paths, its head bent over toward (dx, dz). */
export function hook(m: Mesh, o: V, dx: number, dz: number, c: C3, seg: number) {
  const P = (f: number, h: number) => v3(o.x + dx * f, o.y + h, o.z + dz * f);
  const pts = [P(0, -0.6), P(0, 0.6), P(0.04, 0.85), P(0.15, 1.02), P(0.32, 1.05)];
  paint(m, IRON, MAT.metal); m.tube(pts, pts.map(() => 0.06), seg);
  paint(m, scale3(c, 7), GLOW); m.tube([P(0.3, 1.0), P(0.3, 0.94)], [0.07, 0.01], seg);
}

/** Small lamp let into the face of a wall. */
export function rimLight(m: Mesh, o: V, out: V, c: C3) {
  paint(m, scale3(c, 5), GLOW);
  const s = v3(-out.z, 0, out.x).multiplyScalar(0.14), p = o.clone().addScaledVector(out, 0.015);
  panel(m, p.clone().sub(s), p.clone().add(s), up(p.clone().add(s), 0.06), up(p.clone().sub(s), 0.06), out);
}

/** Ground spike fitting. */
export function spike(m: Mesh, o: V, c: C3) {
  paint(m, IRON, MAT.metal); m.tube([up(o, -0.1), up(o, 0.25)], [0.07, 0.09], 5);
  paint(m, scale3(c, 5), GLOW); m.tube([up(o, 0.25), up(o, 0.27)], [0.08, 0.01], 5);
}

export const local = (o: V, rot: number) => (x: number, y: number, z: number) => v3(o.x + x * Math.cos(rot) + z * Math.sin(rot), o.y + y, o.z - x * Math.sin(rot) + z * Math.cos(rot));

/** Skyway ticket booth: a dark-framed glazed kiosk under a shallow arched roof, facing local +Z. */
export function booth(m: Mesh, o: V, rot: number, c: C3) {
  const L = local(o, rot), W = 2.2, D = 1.6, frame: C3 = [0.045, 0.045, 0.05];
  paint(m, [0.2, 0.2, 0.2], MAT.concrete); m.box(L(0, -0.8, 0), W * 2 + 0.4, 0.95, D * 2 + 0.4, rot, 0.5);
  // Recessed glazed core.
  paint(m, [0.03, 0.035, 0.04], MAT.glass); m.box(L(0, 0.15, -0.15), W * 2 - 0.5, 2.5, D * 2 - 0.7, rot, 0.6);
  paint(m, frame, MAT.paint);
  m.box(L(0, 0.15, D - 0.45), W * 2 - 0.4, 0.85, 0.12, rot, 0.5);
  for (const x of [-W + 0.15, -0.7, 0.7, W - 0.15]) for (const z of [-D + 0.15, D - 0.15]) m.box(L(x, 0.15, z), 0.16, 2.6, 0.16, rot, 0.6);
  m.box(L(0, 2.3, D - 0.2), W * 2, 0.4, 0.2, rot);
  // Counter and its lit hatch.
  paint(m, [0.3, 0.17, 0.09], MAT.timber); m.box(L(0, 1.0, D - 0.3), 2.9, 0.07, 0.6, rot);
  paint(m, scale3(c, 1.4), GLOW); m.box(L(0, 2.2, D - 0.45), 2.4, 0.05, 0.08, rot);
  // Solid piers either side carry the lettering.
  paint(m, [0.06, 0.06, 0.065], MAT.paint);
  for (const x of [-1.75, 1.75]) m.box(L(x, 0.15, D - 0.12), 0.62, 2.55, 0.22, rot, 0.6);
  // Arched roof with a deep fascia.
  const n = 10, roof = (z: number, k: number) => Array.from({ length: n + 1 }, (_, i) => { const u = (i / n) * 2 - 1; return L(u * (W + 0.6), 2.75 + 0.6 * (1 - u * u) + k, z); });
  const A = roof(D + 0.7, 0.1), B = roof(-D - 0.5, 0.1), C = roof(D + 0.7, -0.15), E = roof(-D - 0.5, -0.15);
  paint(m, [0.32, 0.32, 0.33], MAT.metal);
  for (let i = 0; i < n; i++) { m.quad(A[i], A[i + 1], B[i + 1], B[i]); m.quad(C[i], C[i + 1], A[i + 1], A[i]); m.quad(E[i + 1], E[i], B[i], B[i + 1]); }
  paint(m, [0.12, 0.11, 0.1], MAT.timber);
  for (let i = 0; i < n; i++) m.quad(C[i + 1], C[i], E[i], E[i + 1], undefined, 0.5, 0.5);
}

/** Dark fingerpost with lit blades. */
export function fingerpost(m: Mesh, o: V, rot: number) {
  const L = local(o, rot);
  paint(m, IRON, MAT.metal); m.box(L(0, -0.5, 0), 0.22, 3.4, 0.22, rot);
  for (let i = 0; i < 4; i++) {
    const y = 2.6 - i * 0.26, sx = i % 2 ? -1 : 1;
    paint(m, [0.025, 0.03, 0.06]); m.box(L(sx * 0.6, y, 0), 1.0, 0.22, 0.06, rot);
    paint(m, [1.6, 1.6, 1.7], GLOW);
    for (const z of [-0.035, 0.035]) m.box(L(sx * 0.6, y + 0.08, z), 0.7, 0.05, 0.01, rot);
  }
}

/** Low amber marker set into the kerb on bends. */
export function marker(m: Mesh, o: V, out: V) { rimLight(m, o, out, [1.6, 0.9, 0.35]); }
