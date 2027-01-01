// High-poly branchlet modules: the building blocks of the dense source tree.
// Module frame: origin at the attachment, +Y along the twig, +Z toward the upper side, +X sideways.
import { Rng, anyPerp, cross, dot, len, madd, mix, norm, rotate, sub, type V3 } from '../../../core/build';


/** Interleaved source vertices: pos3 nrm3 tan3 uv2 col3 trans. uv.x < 0 marks wood. */
export const STRIDE = 15;

export class Source {
  v = new Float32Array(STRIDE * 200000);
  i = new Uint32Array(600000);
  n = 0; ni = 0;
  leaves: number[] = []; // x y z area per leaf
  vert(p: V3, n: V3, t: V3, u: number, w: number, c: V3, tr: number) {
    if ((this.n + 1) * STRIDE > this.v.length) { const b = new Float32Array(this.v.length * 2); b.set(this.v); this.v = b; }
    const o = this.n * STRIDE, a = this.v;
    a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = n[0]; a[o + 4] = n[1]; a[o + 5] = n[2];
    a[o + 6] = t[0]; a[o + 7] = t[1]; a[o + 8] = t[2]; a[o + 9] = u; a[o + 10] = w;
    a[o + 11] = c[0]; a[o + 12] = c[1]; a[o + 13] = c[2]; a[o + 14] = tr;
    return this.n++;
  }
  quad(a: number, b: number, c: number, d: number) {
    if (this.ni + 6 > this.i.length) { const q = new Uint32Array(this.i.length * 2); q.set(this.i); this.i = q; }
    this.i.set([a, b, c, a, c, d], this.ni); this.ni += 6;
  }
}

const WOOD: V3 = [0.07, 0.058, 0.045];

export function twig(s: Source, pts: V3[], r0: number, r1: number, c: V3 = WOOD) {
  let n = anyPerp(norm(sub(pts[1], pts[0])));
  const b0 = s.n, K = 4;
  for (let i = 0; i < pts.length; i++) {
    const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
    n = norm(madd(n, t, -dot(n, t)));
    const b = cross(t, n), r = r0 + ((r1 - r0) * i) / (pts.length - 1);
    for (let k = 0; k < K; k++) {
      const a = (k / K) * Math.PI * 2, d = madd([n[0] * Math.cos(a), n[1] * Math.cos(a), n[2] * Math.cos(a)], b, Math.sin(a));
      s.vert(madd(pts[i], d, r), d, t, -1, 0, c, 0.04);
    }
    if (i) for (let k = 0; k < K; k++) { const p = b0 + (i - 1) * K; s.quad(p + k, p + ((k + 1) % K), p + K + ((k + 1) % K), p + K + k); }
  }
}

/** One atlas cell and the source geometry baked into it. */
export interface Cell { id: string; set: string; lod: number; hang: boolean; bloom?: boolean; make: (aspect: number[]) => Source }

export interface LeafCtx { s: Source; r: Rng; aspect: number[]; seg: number }

/** One scanned leaf: a bent strip folded along the midrib. */
export function leaf(L: LeafCtx, o: V3, dir: V3, up: V3, length: number, widK: number, c: V3, curl: number, fold: number) {
  const k = L.r.int(L.aspect.length), W = length * L.aspect[k] * widK;
  const side = norm(cross(dir, up));
  let n = cross(side, dir), d = dir, p = o;
  const b0 = L.s.n, seg = L.seg, u0 = k / L.aspect.length, du = 1 / L.aspect.length, tr = L.r.range(0.75, 1.15);
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    for (let j = -1; j <= 1; j++) {
      const q = madd(madd(p, side, (j * W) / 2), n, Math.abs(j) * fold * W * 0.5);
      L.s.vert(q, norm(madd(n, side, -j * fold * 1.6)), side, u0 + du * (0.5 + j * 0.49), 0.005 + t * 0.99, c, tr);
    }
    if (i) { const a = b0 + (i - 1) * 3; L.s.quad(a, a + 1, a + 4, a + 3); L.s.quad(a + 1, a + 2, a + 5, a + 4); }
    p = madd(p, d, length / seg);
    d = norm(rotate(d, side, -curl / seg)); n = cross(side, d);
  }
  L.s.leaves.push(o[0] + dir[0] * length * 0.5, o[1] + dir[1] * length * 0.5, o[2] + dir[2] * length * 0.5, length * W * 0.7);
}

/** Curved path from `a` heading `d`, bending toward `pull`. */
export function path(r: Rng, a: V3, d: V3, L: number, n: number, pull: V3, wob = 0.12): V3[] {
  const out = [a];
  let p = a;
  for (let i = 0; i < n; i++) {
    d = norm(madd(madd(d, pull, 1 / n), r.dir(), wob));
    p = madd(p, d, L / n); out.push(p);
  }
  return out;
}
export const at = (pts: V3[], t: number): [V3, V3] => {
  const f = Math.min(pts.length - 1.0001, Math.max(0, t * (pts.length - 1))), i = Math.floor(f);
  return [mix(pts[i], pts[i + 1], f - i), norm(sub(pts[i + 1], pts[i]))];
};
export const tone = (r: Rng, base: number, young: number): V3 => {
  const v = base * Math.max(0.55, 1 + r.gauss() * 0.16), h = r.gauss() * 0.06 + young;
  return [v * (1 + h * 1.6), v * (1 + h * 0.5), v * (1 - h * 0.8)];
};

/** Pinnate angsana leaf: alternate ovate leaflets along a rachis that droops toward `fall`. */
function pinnate(L: LeafCtx, o: V3, d: V3, up: V3, fall: V3, size: number, base: number, young: number) {
  const r = L.r, rach = path(r, o, d, size, 4, fall, 0.06);
  if (L.seg > 1) twig(L.s, rach, 0.004, 0.002, [0.07, 0.075, 0.035]);
  const cnt = 8, old = r.chance(0.003);
  for (let j = 0; j < cnt; j++) {
    const u = 0.18 + (0.82 * j) / (cnt - 1), [q, t2] = at(rach, u), sg = j % 2 ? 1 : -1;
    const ld = j === cnt - 1 ? t2 : norm(madd(rotate(t2, up, sg * r.range(0.75, 1.15)), fall, 0.4));
    const lu = norm(madd(up, r.dir(), 0.3));
    const c: V3 = old ? [1.4, 1.12, 0.7] : tone(r, base, young);
    leaf(L, q, ld, lu, size * (0.23 + 0.09 * u) * r.range(0.85, 1.15), 0.72, c, 0.45, 0.18);
  }
}

export const SPRAYS = 10;

/** One compact leafy shoot under a metre long. The last four are pendulous strands. */
export function buildSpray(k: number, aspect: number[], seg = 2): Source {
  const s = new Source(), r = new Rng(`spray:${k}`), L: LeafCtx = { s, r, aspect, seg };
  const hang = k >= 6, fall: V3 = hang ? [0, 0.6, 0] : [0, -0.15, -0.4];
  const dress = (pts: V3[], n: number, from: number, base: number) => {
    for (let i = 0; i < n; i++) {
      const t = from + ((1 - from) * (i + r.range(0.3, 1))) / n, [p, tg] = at(pts, t), sg = i % 2 ? 1 : -1;
      const d = norm(madd(rotate(tg, [0, 0, 1], i === n - 1 ? r.gauss() * 0.2 : sg * r.range(0.6, hang ? 1.0 : 1.4)), [0, 0, 1], r.gauss() * 0.25));
      pinnate(L, p, d, [0, 0, 1], fall, r.range(0.28, 0.35), base * (0.93 + 0.14 * t), t > 0.8 ? 0.08 : 0);
    }
  };
  const main = path(r, [0, 0, 0], [0, 1, 0], hang ? 0.75 : 0.5, 6, [r.gauss() * 0.4, 0, 0], 0.1);
  twig(s, main, 0.007, 0.004);
  dress(main, hang ? 10 : 9, 0.12, 1);
  const n = hang ? 2 : 2 + (k % 2);
  for (let i = 0; i < n; i++) {
    const t = 0.12 + (0.45 * (i + r.range(0, 0.6))) / n, [p, tg] = at(main, t), sg = (i + k) % 2 ? 1 : -1;
    const d = norm(madd(rotate(tg, [0, 0, 1], sg * (hang ? 0.7 : r.range(0.8, 1.2))), [0, 0, 1], r.gauss() * 0.25));
    const br = path(r, p, d, r.range(0.22, 0.34), 4, hang ? [0, 0.8, 0] : [0, 0.4, 0], 0.1);
    twig(s, br, 0.005, 0.003);
    dress(br, hang ? 5 : 6, 0.2, r.range(0.9, 1.08));
  }
  return s;
}

export function stamp(dst: Source, src: Source, o: V3, X: V3, Y: V3, Z: V3, sc: number, gain: number) {
  const T = (x: number, y: number, z: number): V3 => [X[0] * x + Y[0] * y + Z[0] * z, X[1] * x + Y[1] * y + Z[1] * z, X[2] * x + Y[2] * y + Z[2] * z];
  const v = src.v, b0 = dst.n;
  for (let i = 0; i < src.n; i++) {
    const q = i * STRIDE;
    dst.vert(madd(o, T(v[q], v[q + 1], v[q + 2]), sc), T(v[q + 3], v[q + 4], v[q + 5]), T(v[q + 6], v[q + 7], v[q + 8]), v[q + 9], v[q + 10], [v[q + 11] * gain, v[q + 12] * gain, v[q + 13] * gain], v[q + 14]);
  }
  for (let i = 0; i < src.ni; i += 6) dst.quad(b0 + src.i[i], b0 + src.i[i + 1], b0 + src.i[i + 2], b0 + src.i[i + 5]);
  for (let i = 0; i < src.leaves.length; i += 4) dst.leaves.push(...madd(o, T(src.leaves[i], src.leaves[i + 1], src.leaves[i + 2]), sc), src.leaves[i + 3] * sc * sc);
}

/** Fills a lumpy oval with sprays so the clump covers most of its outline. Returns the placed origins. */
export function clump(s: Source, r: Rng, parts: Source[], o: { rx: number; ry: number; n: number; reach: number; spread: number; scale: number }): V3[] {
  const out: V3[] = [], ph = r.range(0, 6.28), cy = o.ry + o.reach * 0.6;
  for (let i = 0; i < o.n; i++) {
    const a = i * 2.4 + r.gauss() * 0.3, q = Math.sqrt((i + 0.5) / o.n) * (1 + 0.2 * Math.sin(3 * a + ph) + 0.12 * Math.sin(5 * a - ph));
    const x = Math.cos(a) * q, y = Math.sin(a) * q, ang = x * o.spread + r.gauss() * 0.4, sc = o.scale * r.range(0.9, 1.15);
    const Y = norm([Math.sin(ang), Math.cos(ang), r.gauss() * 0.3]), X = norm(cross(Y, [r.gauss() * 0.4, 0, 1]));
    const c: V3 = [x * o.rx, cy + y * o.ry, r.gauss() * o.rx * 0.25], p = madd(c, Y, -o.reach * 0.6 * sc);
    stamp(s, parts[i % parts.length], p, X, Y, cross(X, Y), sc, r.range(0.88, 1.12));
    out.push(c);
  }
  return out;
}

/** Composite branchlet for distant LODs. */
export function buildCluster(k: number, aspect: number[]): Source {
  const s = new Source(), r = new Rng(`cluster:${k}`), big = k >= 4, hang = k === 3;
  const parts = [0, 1, 2, 3].map((i) => buildSpray(hang ? 6 + i : (i + k) % 6, aspect, 1));
  const u = big ? 1.6 : 0.85;
  clump(s, r, parts, { rx: u * (hang ? 0.8 : 1.05), ry: u * (hang ? 1.05 : 0.95), n: big ? 90 : 36, reach: 0.8, spread: hang ? 0.6 : 1.6, scale: big ? 1.45 : 1.2 });
  return s;
}

export function extent(s: Source) {
  const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
  for (let i = 0; i < s.n; i++) for (let a = 0; a < 3; a++) { const x = s.v[i * STRIDE + a]; if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; }
  return { lo, hi, size: len(sub(hi, lo)) };
}
