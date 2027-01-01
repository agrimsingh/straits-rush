// Fast geometry helpers for canopy generation. Pure, worker-safe.
import { anyPerp, clamp01, cross, dot, len, norm, sub, type V3 } from '../../core/build';
import type { AtlasCell, PlantGeometry } from '../../core/model';

const u8 = (x: number) => Math.round(clamp01(x) * 255);

const CAP = 14000;

export class Mesher {
  pos = new Float32Array(3 * CAP);
  nrm = new Float32Array(3 * CAP);
  uv = new Float32Array(2 * CAP);
  tint = new Uint8Array(4 * CAP);
  wind = new Uint8Array(4 * CAP);
  idx = new Uint32Array(3 * 13000);
  n = 0;
  ni = 0;
  // Current surface state for following vertices.
  tr = 128; tg = 128; tb = 128; ao = 255; bend = 0; phase = 0; osc = 0;

  get tris() { return this.ni / 3; }

  private grow() {
    const f = (a: Float32Array) => { const b = new Float32Array(a.length * 2); b.set(a); return b; };
    const u = (a: Uint8Array) => { const b = new Uint8Array(a.length * 2); b.set(a); return b; };
    this.pos = f(this.pos); this.nrm = f(this.nrm); this.uv = f(this.uv); this.tint = u(this.tint); this.wind = u(this.wind);
  }
  color(r: number, g: number, b: number, ao = 1) { this.tr = u8(r / 2); this.tg = u8(g / 2); this.tb = u8(b / 2); this.ao = u8(ao); }
  motion(bend: number, phase: number, osc: number) { this.bend = u8(bend); this.phase = u8(phase); this.osc = u8(osc); }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, flutter = 0): number {
    if (this.n * 3 >= this.pos.length) this.grow();
    const i = this.n++, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.nrm[i * 3] = nx * l; this.nrm[i * 3 + 1] = ny * l; this.nrm[i * 3 + 2] = nz * l;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    const o = i * 4;
    this.tint[o] = this.tr; this.tint[o + 1] = this.tg; this.tint[o + 2] = this.tb; this.tint[o + 3] = this.ao;
    this.wind[o] = this.bend; this.wind[o + 1] = this.phase; this.wind[o + 2] = u8(flutter); this.wind[o + 3] = this.osc;
    return i;
  }
  tri(a: number, b: number, c: number) {
    if (this.ni + 3 > this.idx.length) { const b2 = new Uint32Array(this.idx.length * 2); b2.set(this.idx); this.idx = b2; }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  finish(): PlantGeometry {
    const n = this.n, ix = this.idx.subarray(0, this.ni);
    return {
      vertexCount: n, position: this.pos.slice(0, n * 3), normal: this.nrm.slice(0, n * 3), uv: this.uv.slice(0, n * 2),
      tint: this.tint.slice(0, n * 4), wind: this.wind.slice(0, n * 4),
      index: n > 65535 ? ix.slice() : Uint16Array.from(ix),
    };
  }
}

export interface TubeRing { bend: number; osc: number; ao: number; tint: V3 }

/**
 * Tube with an optional radial profile (lobes, buttresses). `profile(ring, angle)` returns a radius multiplier.
 * Normals follow the displaced surface for profiled tubes.
 */
export function tube(m: Mesher, pts: V3[], radii: number[], sides: number, phase: number, ring: (i: number) => TubeRing,
  tile: [number, number], profile?: (i: number, a: number) => number, shade?: (i: number, up: number) => void, vOff = 0) {
  const circ = 2 * Math.PI * radii[0];
  const uS = circ > tile[0] ? Math.max(1, Math.round(circ / tile[0])) : circ / tile[0];
  let t = norm(sub(pts[1], pts[0]));
  let n: V3 = profile ? [1, 0, 0] : anyPerp(t);
  const start = m.n, cols = sides + 1;
  let dist = vOff;
  // Keep texture aspect on strongly tapering tubes by scaling v with local circumference.
  for (let i = 0; i < pts.length; i++) {
    const a0 = pts[Math.max(0, i - 1)], a1 = pts[Math.min(pts.length - 1, i + 1)];
    t = norm(sub(a1, a0));
    const d = dot(n, t);
    n = norm([n[0] - t[0] * d, n[1] - t[1] * d, n[2] - t[2] * d]);
    const b = cross(t, n);
    if (i > 0) dist += (len(sub(pts[i], pts[i - 1])) / tile[1]) * Math.min(1.8, Math.max(1, Math.sqrt((uS * tile[0]) / Math.max(0.05, 2 * Math.PI * radii[i]))));
    const s = ring(i);
    m.motion(s.bend, phase, s.osc);
    const slope = (radii[Math.max(0, i - 1)] - radii[Math.min(pts.length - 1, i + 1)]) / (len(sub(a1, a0)) || 1);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const dx = n[0] * c + b[0] * sn, dy = n[1] * c + b[1] * sn, dz = n[2] * c + b[2] * sn;
      const r = radii[i] * (profile ? profile(i, a) : 1);
      m.color(s.tint[0], s.tint[1], s.tint[2], s.ao);
      shade?.(i, dy);
      m.vert(pts[i][0] + dx * r, pts[i][1] + dy * r, pts[i][2] + dz * r, dx + t[0] * slope, dy + t[1] * slope, dz + t[2] * slope, (k / sides) * uS, dist);
    }
    if (i > 0) for (let k = 0; k < sides; k++) {
      const p = start + (i - 1) * cols + k;
      m.quad(p, p + 1, p + cols + 1, p + cols);
    }
  }
  if (profile) {
    const P = m.pos, N = m.nrm;
    const at = (i: number, k: number) => (start + Math.max(0, Math.min(pts.length - 1, i)) * cols + ((k + sides) % sides)) * 3;
    for (let i = 0; i < pts.length; i++) for (let k = 0; k < sides; k++) {
      const l = at(i, k - 1), r = at(i, k + 1), d0 = at(i - 1, k), d1 = at(i + 1, k);
      const ex = P[r] - P[l], ey = P[r + 1] - P[l + 1], ez = P[r + 2] - P[l + 2];
      const fx = P[d1] - P[d0], fy = P[d1 + 1] - P[d0 + 1], fz = P[d1 + 2] - P[d0 + 2];
      const v = norm([ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx]);
      N.set(v, at(i, k));
      if (k === 0) N.set(v, (start + i * cols + sides) * 3);
    }
  }
}

/** Prepared atlas cell. `ol` is a 6-gon: bottom-right, mid-right, top-right, top-left, mid-left, bottom-left. */
export interface Card { c: AtlasCell; w: number; h: number; ol: [number, number][]; quad: [number, number][]; area: number; cx: number; cy: number }

export function prepCard(c: AtlasCell, cover = 0.4): Card {
  let ol = c.outline;
  if (!ol || ol.length !== 6) ol = [[0.97, 0.03], [0.97, 0.5], [0.97, 0.97], [0.03, 0.97], [0.03, 0.5], [0.03, 0.03]];
  const tb = ol[0][1], tm = ol[1][1], tt = ol[2][1], f = (tm - tb) / (tt - tb);
  // Enclosing quad: split the bulge of the mid points between both ends.
  const edge = (b: number, m: number, t: number, sg: number): [number, number] => {
    const e = Math.max(0, (m - (b + (t - b) * f)) * sg);
    return [clamp01(b + sg * e), clamp01(t + sg * e)];
  };
  const [br, tr] = edge(ol[0][0], ol[1][0], ol[2][0], 1), [bl, tl] = edge(ol[5][0], ol[4][0], ol[3][0], -1);
  return { c, w: c.sizeM[0], h: c.sizeM[1], ol, quad: [[br, tb], [tr, tt], [tl, tt], [bl, tb]], area: cover * c.sizeM[0] * c.sizeM[1], cx: 0.5, cy: (tb + tt) / 2 + 0.04 };
}

export interface Shade { cx: number; cy: number; cz: number; sy: number; gx: number; gy: number; gz: number; kClump: number; kCrown: number; kFace: number; up: number }

export const FLAT = 0, ARCH = 1, FOLD = 2;
export const CARD_COST = [2, 4, 4];

/**
 * Emit a foliage card pivoted at `at`, growing along `dir`, spanning `side`.
 * FLAT: enclosing quad (2 tris). ARCH: 6-gon arched along its length. FOLD: 6-gon with a raised spine. Both 4 tris.
 */
export function emitCard(m: Mesher, cd: Card, x0: number, y0: number, z0: number, side: V3, dir: V3, scale: number, mode: number, curl: number, sh: Shade, mirror: boolean, flutter: number, centred = false) {
  const [u0, v0, u1, v1] = cd.c.rect;
  const ps = centred ? cd.cx : cd.c.pivot[0], pt = centred ? cd.cy : cd.c.pivot[1];
  const w = cd.w * scale, h = cd.h * scale;
  const fx = side[1] * dir[2] - side[2] * dir[1], fy = side[2] * dir[0] - side[0] * dir[2], fz = side[0] * dir[1] - side[1] * dir[0];
  const kf = ((x0 - sh.cx) * fx + (y0 - sh.cy) * fy + (z0 - sh.cz) * fz < 0 ? -1 : 1) * sh.kFace;
  const bend0 = m.bend;
  const pts = mode === FLAT ? cd.quad : cd.ol;
  const sx = mirror ? -1 : 1;
  const map: number[] | null = mirror ? (mode === FLAT ? Q_FLIP : H_FLIP) : null;
  const b0 = m.n;
  for (let i = 0; i < pts.length; i++) {
    const [s0, t] = pts[map ? map[i] : i];
    const dx = (s0 - ps) * w * sx;
    let dy = (t - pt) * h, o = 0;
    const reach = clamp01(Math.abs(t - pt) / Math.max(0.3, centred ? 0.5 : 1 - pt));
    if (mode === ARCH) { o = -curl * reach * reach; dy -= curl * curl * 0.4 * dy * reach; }
    else if (mode === FOLD) o = FOLD_OFF[i] * curl;
    o *= h;
    const x = x0 + side[0] * dx + dir[0] * dy + fx * o, y = y0 + side[1] * dx + dir[1] * dy + fy * o, z = z0 + side[2] * dx + dir[2] * dy + fz * o;
    const ax = x - sh.cx, ay = (y - sh.cy) * sh.sy, az = z - sh.cz, al = sh.kClump / (Math.sqrt(ax * ax + ay * ay + az * az) || 1);
    const bx = x - sh.gx, by = (y - sh.gy) * 1.5, bz = z - sh.gz, bl = sh.kCrown / (Math.sqrt(bx * bx + by * by + bz * bz) || 1);
    m.bend = Math.min(255, bend0 + 6 * reach);
    m.vert(x, y, z, ax * al + bx * bl + fx * kf, ay * al + by * bl + fy * kf + sh.up, az * al + bz * bl + fz * kf,
      u0 + (u1 - u0) * s0, v0 + (v1 - v0) * t, reach < 0.12 ? 0 : flutter * (0.25 + 0.75 * reach));
  }
  if (mode === FLAT) m.quad(b0, b0 + 1, b0 + 2, b0 + 3);
  else if (mode === ARCH) { m.quad(b0 + 5, b0, b0 + 1, b0 + 4); m.quad(b0 + 4, b0 + 1, b0 + 2, b0 + 3); }
  else { m.tri(b0 + 5, b0, b0 + 2); m.tri(b0 + 5, b0 + 2, b0 + 3); m.tri(b0, b0 + 1, b0 + 2); m.tri(b0 + 5, b0 + 3, b0 + 4); }
  m.bend = bend0;
}
const FOLD_OFF = [0, -0.7, -0.35, -0.35, -0.7, 0];
const Q_FLIP = [3, 2, 1, 0], H_FLIP = [5, 4, 3, 2, 1, 0];
