// Geometry kit for the offline spray baker: curved leaves, twigs, flowers.
import { Rng, add, cross, len, madd, mix, mul, norm, rotate, sub, anyPerp, type V3 } from '../../../../core/build';

export const STRIDE = 16; // pos3 nrm3 uv2 col3 misc5

export class Mesh3 {
  v: number[] = [];
  i: number[] = [];
  get n() { return this.v.length / STRIDE; }
  push(p: V3, n: V3, s: number, t: number, c: V3, m: number[]) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], s, t, c[0], c[1], c[2], m[0], m[1], m[2], m[3], m[4]);
    return this.n - 1;
  }
  tri(a: number, b: number, c: number) { this.i.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d); }
}

export interface LeafShape {
  len: number; // metres
  wid: number; // width / length
  peak: number; // position of widest point 0..1
  tip: number; // tip sharpness exponent
  base: number; // base roundness
  asym?: number; // one-sided widening
  bend?: number; // droop along length
  cup?: number; // V fold
  wave?: number; // margin waviness
  veins: number;
  prof?: (t: number) => number;
  tint?: (t: number, s: number) => V3;
  lobe?: number;
  segs?: number; cols?: number; mode?: number; jit?: number;
  trans?: number;
}

/** Orthonormal side vector for a direction, given a preferred facing normal. */
export function frame(dir: V3, face: V3): [V3, V3] {
  let side = cross(dir, face);
  if (len(side) < 1e-3) side = anyPerp(dir);
  side = norm(side);
  return [side, cross(side, dir)];
}

export function jitter(c: V3, r: Rng, val = 0.18, hue = 0.12): V3 {
  const k = 1 + r.gauss() * val, h = r.gauss() * hue;
  return [Math.max(0.005, c[0] * k * (1 + h)), Math.max(0.005, c[1] * k), Math.max(0.005, c[2] * k * (1 - h * 0.6))];
}

export function leaf(m: Mesh3, at: V3, dir: V3, face: V3, L: number, sh: LeafShape, col: V3, r: Rng, px: number) {
  const [side, nrm] = frame(dir, face);
  const segs = sh.segs ?? (L > 0.4 ? 20 : Math.max(L * px < 8 ? 2 : 3, Math.min(10, Math.round((L * px) / 9))));
  const cols = sh.cols ?? (L * px > 40 ? 4 : 2); const J = sh.jit ?? 1;
  const bend = (sh.bend ?? 0.25) * (1 + r.range(-0.6, 0.5) * J), cup = (sh.cup ?? 0.25) * (1 + r.range(-0.7, 0.4) * J);
  const twist = r.gauss() * 0.25 * J, sway = r.gauss() * 0.06 * J, flip = r.chance(0.5) ? 1 : -1;
  const misc = [sh.trans ?? 0.7, sh.mode ?? 1, sh.veins, r.next(), sh.wid];
  const ph = r.range(0, 6), fr = (sh.segs ? 18 : segs * 1.6) * (L > 0.4 ? 1.4 : 1);
  const b0 = m.n;
  const W = L * sh.wid * 0.5 * (1 + r.range(-0.1, 0.1) * J);
  let c: V3 = at, d: V3 = dir;
  for (let j = 0; j <= segs; j++) {
    const t = j / segs;
    let w: number;
    if (sh.prof) w = sh.prof(t);
    else if (t < sh.peak) w = Math.pow(Math.sin((t / sh.peak) * Math.PI * 0.5), sh.base);
    else w = Math.pow(Math.max(0, Math.cos(((t - sh.peak) / (1 - sh.peak)) * Math.PI * 0.5)), sh.tip);
    if (j > 0) {
      c = madd(madd(c, d, L / segs), side, (sway * L) / segs);
    }
    d = norm(madd(dir, nrm, -bend * t * 1.6));
    const sd = rotate(side, dir, twist * t * 2), nn = norm(cross(sd, d));
    for (let k = 0; k <= cols; k++) {
      const s = (k / cols) * 2 - 1;
      const a = s * flip > 0 ? 1 + (sh.asym ?? 0) : 1 - (sh.asym ?? 0) * 0.7;
      const ww = W * w * a;
      const lift = cup * Math.abs(s) * ww + (sh.wave ?? 0) * Math.abs(s) * W * Math.sin(t * fr + ph);
      let p = madd(madd(c, sd, s * ww), nn, lift);
      if (sh.lobe) p = madd(p, d, -sh.lobe * L * Math.pow(Math.max(0, 1 - t * 2.2), 1.5) * Math.sin(Math.min(1, Math.abs(s) * 1.25) * Math.PI * 0.62));
      const n = norm(madd(madd(nn, sd, -s * (cup * 1.3 + 0.18)), d, (sh.wave ?? 0) * Math.cos(t * fr + ph) * Math.abs(s)));
      m.push(p, n, s, t, sh.tint ? sh.tint(t, s) : col, misc);
    }
    if (j > 0) for (let k = 0; k < cols; k++) {
      const a = b0 + (j - 1) * (cols + 1) + k, b = a + cols + 1;
      m.quad(a, a + 1, b + 1, b);
    }
  }
}

/** Ribbon stalk that always faces the camera, shaded round. */
export function twig(m: Mesh3, pts: V3[], r0: number, r1: number, col: V3, minR = 0.0012) {
  const b0 = m.n;
  const misc = [0.03, 0, 0, 0, 0];
  for (let j = 0; j < pts.length; j++) {
    const t = j / (pts.length - 1);
    const d = norm(sub(pts[Math.min(j + 1, pts.length - 1)], pts[Math.max(j - 1, 0)]));
    let sd = cross(d, [0, 0, 1]);
    sd = len(sd) < 1e-3 ? [1, 0, 0] : norm(sd);
    const rr = Math.max(minR, r0 + (r1 - r0) * t);
    for (const s of [-1, 0, 1]) m.push(madd(pts[j], sd, s * rr), norm([sd[0] * s * 0.8, sd[1] * s * 0.8, 0.7]), s, t, col, misc);
    if (j > 0) for (let k = 0; k < 2; k++) {
      const a = b0 + (j - 1) * 3 + k;
      m.quad(a, a + 1, a + 4, a + 3);
    }
  }
}

export function along(pts: V3[], t: number): [V3, V3] {
  const f = Math.max(0, Math.min(0.9999, t)) * (pts.length - 1), i = Math.floor(f), u = f - i;
  return [mix(pts[i], pts[i + 1], u), norm(sub(pts[i + 1], pts[i]))];
}

/** Curved growing path. `pull` bends the direction per unit length fraction. */
export function path(at: V3, dir: V3, L: number, pull: V3, r: Rng, n = 6, wobble = 0.12): V3[] {
  const pts = [at];
  let d = dir, p = at;
  for (let i = 0; i < n; i++) {
    p = madd(p, d, L / n);
    pts.push(p);
    d = norm(add(madd(d, pull, 1 / n), mul(r.dir(), wobble)));
  }
  return pts;
}

export const spin = (d: V3, axis: V3, ang: number) => norm(rotate(d, axis, ang));
export const tilt = (d: V3, r: Rng, k: number): V3 => norm(madd(d, r.dir(), k));

/** Small flower of n petals. */
export function flower(m: Mesh3, at: V3, face: V3, size: number, col: V3, r: Rng, px: number, petals = 5) {
  const [a, b] = [anyPerp(face), cross(face, anyPerp(face))];
  const sh: LeafShape = { len: size, wid: 0.8, peak: 0.6, tip: 0.6, base: 0.8, veins: 0, bend: -0.1, cup: 0.3, trans: 0.5 };
  const o = r.range(0, 6);
  for (let i = 0; i < petals; i++) {
    const ang = o + (i / petals) * Math.PI * 2;
    const d = norm(add(add(mul(a, Math.cos(ang)), mul(b, Math.sin(ang))), mul(face, 0.35)));
    leaf(m, at, d, face, size, sh, jitter(col, r, 0.12, 0.05), r, px);
  }
}
