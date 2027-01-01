// Lot geometry and the roofed bodies that stand on each lot.
import { clipRing, mixHex, orient, Rng, shadeHex, signedArea } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { clay, M, S } from './look';

export type P2 = [number, number];
/** Depth of the five-foot way and the height of its soffit. */
export const REC = 1.9, SOFFIT = 3.45;

/** One shophouse lot. `v` is depth behind the front line measured along the party walls, `s` runs along the front. */
export class Lot {
  /** True front frame. */
  f: HeroFrame;
  /** Sheared frame: s along the front, d outward along the party walls. */
  sk: HeroFrame;
  w: number; ring: Vec2[];
  /** Corners in (s, v): front-left, front-right, back-right, back-left. */
  q: P2[];
  /** Side frames: left runs back to front, right runs front to back, rear runs right to left. */
  left: HeroFrame; right: HeroFrame; rear: HeroFrame;
  private det: number;
  constructor(public no: number, corners: Vec2[]) {
    this.ring = orient(corners);
    this.f = frameOn(corners[0], corners[1]); this.w = this.f.len;
    const [A, B, C, D] = corners;
    let nx = A[0] - D[0] + B[0] - C[0], nz = A[1] - D[1] + B[1] - C[1]; const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    this.sk = { o: A, t: this.f.t, n: [nx, nz], len: this.w };
    this.det = this.f.t[0] * nz - this.f.t[1] * nx;
    this.q = corners.map((p) => this.loc(p));
    this.right = frameOn(B, C); this.rear = frameOn(C, D); this.left = frameOn(D, A);
  }
  loc(p: Vec2): P2 {
    const x = p[0] - this.f.o[0], z = p[1] - this.f.o[1], t = this.sk.t, n = this.sk.n;
    return [(x * n[1] - z * n[0]) / this.det, -((t[0] * z - t[1] * x) / this.det)];
  }
  at(s: number, v: number): Vec2 { return [this.f.o[0] + this.f.t[0] * s - this.sk.n[0] * v, this.f.o[1] + this.f.t[1] * s - this.sk.n[1] * v]; }
  get depthR() { return this.q[2][1]; }
  get depthL() { return this.q[3][1]; }
  get depth() { return Math.max(this.depthL, this.depthR); }
  sL(v: number) { const [a, , , d] = this.q; return a[0] + ((d[0] - a[0]) * v) / d[1]; }
  sR(v: number) { const [, b, c] = this.q; return b[0] + ((c[0] - b[0]) * v) / c[1]; }
  /** Depth of the rear edge at s. */
  vBack(s: number) { const [, , c, d] = this.q; return d[1] + ((c[1] - d[1]) * (s - d[0])) / (c[0] - d[0]); }
  /** Frame facing forward at depth v. */
  front(v: number): HeroFrame { return frameOn(this.at(this.sL(v), v), this.at(this.sR(v), v)); }
  /** Frame facing backward at depth v. */
  back(v: number): HeroFrame { return frameOn(this.at(this.sR(v), v), this.at(this.sL(v), v)); }
  /** Position along the left and right side frames for depth v. */
  onL(v: number) { return ((this.depthL - v) / this.depthL) * this.left.len; }
  onR(v: number) { return (v / this.depthR) * this.right.len; }
  slice(v0: number, v1: number, grow = 0): Vec2[] {
    let r = this.ring;
    if (grow) r = orient([this.at(-grow, -grow), this.at(this.w + grow, -grow), this.at(this.q[2][0] + grow, this.q[2][1] + grow), this.at(this.q[3][0] - grow, this.q[3][1] + grow)]);
    const n = this.f.n, a = this.at(0, v0), b = this.at(0, v1);
    r = clipRing(r, a[0], a[1], -n[0], -n[1]);
    return r.length < 3 ? [] : clipRing(r, b[0], b[1], n[0], n[1]);
  }
}

export interface Body {
  /** Profile [v, h] from front to back. A repeated v makes a step. */
  prof: P2[];
  wall: HeroSurface;
  side?: HeroSurface;
  rearWall?: HeroSurface;
  tile?: Hex;
  /** Height where side walls start. */
  base?: number;
  /** Skip the closing faces that the facade code draws itself. */
  noFront?: boolean; noRear?: boolean;
  eave?: number;
  /** Overhang of the first slope only, to roof a verandah. */
  porch?: number;
  skipStep?: number;
  /** Raised party-wall parapets along the slopes. */
  fire?: number;
  /** Skip side walls below this height (hidden by a neighbour). */
  hideL?: number; hideR?: number;
  /** Cover flat stretches in corrugated sheet. */
  sheet?: boolean;
  /** Leave out the right side wall. */
  noRight?: boolean;
}

export function heightAt(prof: P2[], v: number): number {
  for (let i = 0; i + 1 < prof.length; i++) {
    const [a, ha] = prof[i], [b, hb] = prof[i + 1];
    if (b - a > 1e-4 && v >= a - 1e-6 && v <= b + 1e-6) return ha + ((hb - ha) * (v - a)) / (b - a);
  }
  return v < prof[0][0] ? prof[0][1] : prof[prof.length - 1][1];
}

/** Sloped or flat roof plane over a plan polygon. */
function plane(k: Kit, L: Lot, r: Vec2[], h: (v: number) => number, slope: number, down = false) {
  if (r.length < 3) return;
  const sl = slope / (L.f.n[0] * L.sk.n[0] + L.f.n[1] * L.sk.n[1]);
  const n0: Vec3 = [L.f.n[0] * sl, 1, L.f.n[1] * sl], l = Math.hypot(...n0), sg = down ? -1 : 1;
  const n: Vec3 = [(n0[0] / l) * sg, sg / l, (n0[2] / l) * sg];
  const loc = r.map((p) => L.loc(p));
  const pos = r.map((p, i): Vec3 => [p[0], k.g + h(loc[i][1]), p[1]]);
  // u runs along the eave and v up the slope, as m.quad lays it out with the eave on its first edge.
  const up = slope < 0 ? -1 : 1;
  const uv = loc.map(([s, v]): Vec2 => [s * up + L.no * 0.37, v * l * up]);
  const o = signedArea(r) > 0;
  const idx: number[] = [];
  for (let i = 1; i + 1 < r.length; i++) {
    if (o !== down) idx.push(0, i, i + 1); else idx.push(0, i + 1, i);
  }
  k.m.raw(pos, pos.map(() => n), uv, idx);
}

function tiled(k: Kit, L: Lot, a: P2, b: P2, tint: Hex, grow: number, ea: number, eb: number) {
  const slope = (b[1] - a[1]) / (b[0] - a[0]), h = (v: number) => a[1] + (v - a[0]) * slope;
  const v0 = a[0] - ea, v1 = b[0] + eb;
  const full = L.slice(v0, v1, grow);
  if (full.length < 3) return;
  // 73 and 74 share one roof, so they share its tone.
  const r = new Rng((L.no === 74 ? 73 : L.no) * 131 + Math.round(a[0] * 10)), wear = +r.range(0.45, 0.85).toFixed(2);
  const tone = mixHex(shadeHex(tint, r.range(0.92, 1.06)), '#6e6058', r.range(0, 0.16));
  if (k.near && v1 - v0 > 2.5) {
    // Courses nearer the eave hold more grime.
    const len = v1 - v0, cuts = [v0, v0 + len * r.range(0.25, 0.4), v0 + len * r.range(0.6, 0.75), v1];
    for (let i = 0; i < 3; i++) {
      const band = L.slice(cuts[i], cuts[i + 1], grow);
      if (band.length < 3) continue;
      const low = slope > 0 ? 2 - i : i;
      k.use({ ...clay(mixHex(shadeHex(tone, 1.02 - low * 0.025), '#5e5650', low * 0.03), Math.min(1, wear + low * 0.08)), weather: 1.3 });
      plane(k, L, band, h, slope);
    }
  } else { k.use({ ...clay(tone, wear), weather: 1.3 }); plane(k, L, full, h, slope); }
  if (!k.near || (ea <= 0 && eb <= 0)) return;
  k.use(M.soffit); plane(k, L, full, (v) => h(v) - 0.08, slope, true);
  // Thickness of the tile bed at the eave and along any open verge.
  k.use(clay(shadeHex(tint, 0.85)));
  const cv = ea > 0 ? v0 : v1, d = ea > 0 ? 1 : -1;
  const edge = full.filter((p) => Math.abs(L.loc(p)[1] - cv) < 1e-3);
  if (edge.length === 2) {
    const y = k.g + h(cv);
    k.quadT([edge[0][0], y - 0.08, edge[0][1]], [edge[1][0], y - 0.08, edge[1][1]], [edge[1][0], y, edge[1][1]], [edge[0][0], y, edge[0][1]], [L.f.n[0] * d, 0, L.f.n[1] * d]);
  }
  if (grow > 0) {
    let cx = 0, cz = 0; for (const p of full) { cx += p[0] / full.length; cz += p[1] / full.length; }
    full.forEach((p, i) => {
      const q = full[(i + 1) % full.length], vp = L.loc(p)[1], vq = L.loc(q)[1];
      if (Math.abs(vp - vq) < 1e-3) return;
      const yp = k.g + h(vp), yq = k.g + h(vq);
      k.quadT([p[0], yp - 0.08, p[1]], [q[0], yq - 0.08, q[1]], [q[0], yq, q[1]], [p[0], yp, p[1]], [(p[0] + q[0]) / 2 - cx, 0, (p[1] + q[1]) / 2 - cz]);
    });
  }
}

/** Walls and roofs of one body. */
export function body(k: Kit, L: Lot, B: Body) {
  const prof = B.prof, base = B.base ?? -0.3, tile = B.tile ?? '#b0603c', eave = B.eave ?? 0.45;
  const first = prof[0], last = prof[prof.length - 1];
  // Side walls.
  for (const side of [0, 1]) {
    if (side && B.noRight) continue;
    const f = side ? L.right : L.left, vmax = side ? L.depthR : L.depthL, on = (v: number) => (side ? L.onR(v) : L.onL(v));
    const y0 = Math.max(base, (side ? B.hideR : B.hideL) ?? base);
    const top: P2[] = [];
    for (let i = 0; i < prof.length; i++) {
      const [v, h] = prof[i];
      if (v <= vmax) top.push([v, h]);
      else { if (i > 0 && prof[i - 1][0] < vmax - 1e-3) top.push([vmax, heightAt(prof, vmax)]); break; }
    }
    if (top.length < 2) continue;
    k.use(B.side ?? B.wall);
    const fire = B.fire ?? 0;
    for (let i = 0; i + 1 < top.length; i++) {
      const [va, ha] = top[i], [vb, hb] = top[i + 1];
      if (vb - va < 1e-3 || Math.max(ha, hb) + fire <= y0) continue;
      const lift = Math.abs(hb - ha) > 1e-3 ? fire : 0;
      const sa = on(va), sb = on(vb), ya = Math.max(ha + lift, y0 + 0.01), yb = Math.max(hb + lift, y0 + 0.01);
      const foot = y0, N: Vec3 = [f.n[0], 0, f.n[1]];
      // The five-foot way runs through the party walls.
      const open = foot < SOFFIT && va < REC && !k.far && (side ? L.no !== 75 : L.no !== 68);
      if (open) {
        const vc = Math.min(vb, REC), sc = on(vc), hc = Math.max(SOFFIT + 0.01, ya + ((yb - ya) * (vc - va)) / (vb - va));
        k.quadT(k.p(f, sa, SOFFIT, 0), k.p(f, sc, SOFFIT, 0), k.p(f, sc, hc, 0), k.p(f, sa, Math.max(ya, SOFFIT + 0.01), 0), N);
        if (vb > REC) k.quadT(k.p(f, sc, foot, 0), k.p(f, sb, foot, 0), k.p(f, sb, yb, 0), k.p(f, sc, hc, 0), N);
      } else k.quadT(k.p(f, sa, foot, 0), k.p(f, sb, foot, 0), k.p(f, sb, yb, 0), k.p(f, sa, ya, 0), N);
      if (lift && !k.far) {
        const t = -0.22;
        k.quadT(k.p(f, sa, ya, 0), k.p(f, sb, yb, 0), k.p(f, sb, yb, t), k.p(f, sa, ya, t), [0, 1, 0]);
        k.quadT(k.p(f, sa, ya - lift - 0.05, t), k.p(f, sb, yb - lift - 0.05, t), k.p(f, sb, yb, t), k.p(f, sa, ya, t), [-f.n[0], 0, -f.n[1]]);
        for (const [s, y, dir] of [[sa, ya, side ? -1 : 1], [sb, yb, side ? 1 : -1]]) k.side(f, s, t, 0, y - lift - 0.05, y, dir);
      }
    }
  }
  // Roofs and steps.
  for (let i = 0; i + 1 < prof.length; i++) {
    const a = prof[i], b = prof[i + 1];
    if (b[0] - a[0] < 1e-3) {
      k.use(B.wall);
      if (b[1] > a[1]) { if (B.skipStep === a[0]) continue; const f = L.front(a[0]); k.rect(f, 0, a[1] - 0.05, f.len, b[1]); } else { const f = L.back(a[0]); k.rect(f, 0, b[1] - 0.05, f.len, a[1]); }
      continue;
    }
    if (Math.abs(b[1] - a[1]) < 1e-3) {
      if (B.sheet) { k.use(S('corrugated', '#8e8a84', { wear: 0.5 })); plane(k, L, L.slice(a[0], b[0]), () => a[1], 0); } else { k.use(M.deck); k.cap(L.slice(a[0], b[0]), a[1]); }
      continue;
    }
    const prev = prof[i - 1], next = prof[i + 2];
    const rising = b[1] > a[1];
    const ea = rising && (i === 0 || (prev && prev[1] < a[1])) ? (i <= 2 && B.porch) || eave : 0;
    const eb = !rising && (i + 2 === prof.length || (next && next[1] < b[1])) ? eave * 0.7 : 0;
    tiled(k, L, a, b, tile, B.fire ? 0 : 0.08, ea, eb);
    if (ea > 0 && k.near) {
      const f = L.front(a[0]), y = a[1] - ((b[1] - a[1]) / (b[0] - a[0])) * ea, e = ea * (f.n[0] * L.sk.n[0] + f.n[1] * L.sk.n[1]);
      k.use(M.gutter); k.box(f, 0.1, y - 0.17, e - 0.02, f.len - 0.1, y, e + 0.13, 61);
    }
    if (rising && next && next[1] < b[1] && !k.far) {
      // Ridge capping.
      const v = b[0], s0 = L.sL(v), s1 = L.sR(v);
      k.use(clay(shadeHex(tile, 0.85)));
      const P = (s: number, dv: number, y: number) => k.p(L.sk, s, b[1] + y, -(v + dv));
      if (v < Math.min(L.depthL, L.depthR)) {
        k.quadT(P(s0, -0.2, -0.08), P(s1, -0.2, -0.08), P(s1, -0.08, 0.14), P(s0, -0.08, 0.14), [L.f.n[0], 1, L.f.n[1]]);
        k.quadT(P(s0, -0.08, 0.14), P(s1, -0.08, 0.14), P(s1, 0.08, 0.14), P(s0, 0.08, 0.14), [0, 1, 0]);
        k.quadT(P(s0, 0.08, 0.14), P(s1, 0.08, 0.14), P(s1, 0.2, -0.08), P(s0, 0.2, -0.08), [-L.f.n[0], 1, -L.f.n[1]]);
      }
    }
  }
  if (!B.noFront) { const f = L.front(first[0]); k.use(B.wall); k.rect(f, 0, base, f.len, first[1]); }
  if (!B.noRear) {
    k.use(B.rearWall ?? B.wall);
    if (last[0] < Math.min(L.depthL, L.depthR)) { const f = L.back(last[0]); k.rect(f, 0, base, f.len, last[1]); } else rearFace(k, L, prof, base);
  }
}

/** The (possibly diagonal) rear wall, following the roof profile. */
export function rearFace(k: Kit, L: Lot, prof: P2[], base: number) {
  const f = L.rear, vr = L.depthR, vl = L.depthL;
  const cuts = [0, 1];
  for (const [v] of prof) { const t = (v - vr) / (vl - vr); if (t > 0.001 && t < 0.999) cuts.push(t); }
  cuts.sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const t0 = cuts[i], t1 = cuts[i + 1];
    if (t1 - t0 < 1e-4) continue;
    const e = (t1 - t0) * 0.001, v = (t: number) => vr + (vl - vr) * t;
    k.quad(k.p(f, t0 * f.len, base), k.p(f, t1 * f.len, base), k.p(f, t1 * f.len, heightAt(prof, v(t1 - e))), k.p(f, t0 * f.len, heightAt(prof, v(t0 + e))));
  }
}
