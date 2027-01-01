/**
 * CPU evaluation of the crowd pose (mirrors POSE_GLSL in people/pose.glsl.ts) plus helper bones. Node-safe.
 * A solved pose holds NBONES transforms of 8 floats: rotation xyzw, translation xyz, unused.
 * A bind-space point v lands at rotate(q, v) + t, before the body warp.
 */
import { AW, GRIP, type AnimBank } from '../../world/crowds/people/clips';
import { BIND, type Pose } from '../../world/crowds/people/rig';
import { HELPER, HELPER_PARENT, HELPER_PIVOT, type HelperName } from '../shared/format';

export const NBONES = 36;
export const POSE_SIZE = NBONES * 8;

const f16 = (() => {
  const t = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
    t[h] = e === 0 ? s * m * 2 ** -24 : e === 31 ? 0 : s * (1 + m / 1024) * 2 ** (e - 15);
  }
  return t;
})();

type X = Float64Array;
const mk = (): X => new Float64Array(8);
const BINDF = new Float64Array(BIND.flat());

export const PIVOTS = new Float32Array((Object.keys(HELPER) as HelperName[]).flatMap((k) => HELPER_PIVOT[k]));

// ---- quaternion helpers on flat arrays
function rot(q: ArrayLike<number>, o: number, x: number, y: number, z: number, out: Float64Array | Float32Array, w: number) {
  const qx = q[o]!, qy = q[o + 1]!, qz = q[o + 2]!, qw = q[o + 3]!;
  const cx = 2 * (qy * z - qz * y), cy = 2 * (qz * x - qx * z), cz = 2 * (qx * y - qy * x);
  out[w] = x + qw * cx + qy * cz - qz * cy; out[w + 1] = y + qw * cy + qz * cx - qx * cz; out[w + 2] = z + qw * cz + qx * cy - qy * cx;
}
const tv = new Float64Array(3);
function piv(x: ArrayLike<number>, o: number, px: number, py: number, pz: number, out: Float64Array | Float32Array, w = 0) {
  rot(x, o, px, py, pz, out, w); out[w] += x[o + 4]!; out[w + 1] += x[o + 5]!; out[w + 2] += x[o + 6]!;
}
/** World-or-model position of a bind point carried by bone b. */
export function carryPoint(P: Float32Array, b: number, x: number, y: number, z: number, out: Float32Array | Float64Array | number[], w = 0) {
  piv(P, b * 8, x, y, z, tv); out[w] = tv[0]!; out[w + 1] = tv[1]!; out[w + 2] = tv[2]!;
}
export function carryDir(P: Float32Array, b: number, x: number, y: number, z: number, out: Float32Array | Float64Array | number[], w = 0) {
  rot(P, b * 8, x, y, z, tv, 0); out[w] = tv[0]!; out[w + 1] = tv[1]!; out[w + 2] = tv[2]!;
}
function qmulTo(a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number, out: Float64Array | Float32Array, w: number) {
  const ax = a[i]!, ay = a[i + 1]!, az = a[i + 2]!, aw = a[i + 3]!, bx = b[j]!, by = b[j + 1]!, bz = b[j + 2]!, bw = b[j + 3]!;
  out[w] = aw * bx + bw * ax + ay * bz - az * by; out[w + 1] = aw * by + bw * ay + az * bx - ax * bz;
  out[w + 2] = aw * bz + bw * az + ax * by - ay * bx; out[w + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
function qnorm(q: Float64Array | Float32Array, o: number) {
  const x = q[o]!, y = q[o + 1]!, z = q[o + 2]!, w = q[o + 3]!, l = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
  q[o] = x / l; q[o + 1] = y / l; q[o + 2] = z / l; q[o + 3] = w / l;
}
const rq = new Float64Array(4), rq2 = new Float64Array(4);
function axis(q: Float64Array, x: number, y: number, z: number, a: number) { const s = Math.sin(a / 2); q[0] = x * s; q[1] = y * s; q[2] = z * s; q[3] = Math.cos(a / 2); return q; }
/** Rotate transform about c by r, both in model space. */
function rotAbout(x: Float64Array | Float32Array, o: number, r: Float64Array, cx: number, cy: number, cz: number) {
  qmulTo(r, 0, x, o, x, o);
  rot(r, 0, x[o + 4]! - cx, x[o + 5]! - cy, x[o + 6]! - cz, x, o + 4);
  x[o + 4] += cx; x[o + 5] += cy; x[o + 6] += cz;
}
function fromTo(q: Float64Array, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  let l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
  l = Math.hypot(bx, by, bz) || 1; bx /= l; by /= l; bz /= l;
  q[0] = ay * bz - az * by; q[1] = az * bx - ax * bz; q[2] = ax * by - ay * bx; q[3] = 1 + ax * bx + ay * by + az * bz;
  qnorm(q, 0); return q;
}
const mp = new Float64Array(3), mp2 = new Float64Array(3);
function bmix(a: X, b: X, w: number, bone: number) {
  const c = bone * 3;
  piv(a, 0, BINDF[c]!, BINDF[c + 1]!, BINDF[c + 2]!, mp); piv(b, 0, BINDF[c]!, BINDF[c + 1]!, BINDF[c + 2]!, mp2);
  const s = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]! < 0 ? -1 : 1;
  for (let k = 0; k < 4; k++) a[k] = a[k]! + (b[k]! * s - a[k]!) * w;
  qnorm(a, 0);
  rot(a, 0, BINDF[c]!, BINDF[c + 1]!, BINDF[c + 2]!, a, 4);
  for (let k = 0; k < 3; k++) a[4 + k] = mp[k]! + (mp2[k]! - mp[k]!) * w - a[4 + k]!;
}
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/** Controls for helper bones. */
export interface HelperDrive {
  /** Extra finger curl 0..1 per hand. */
  curlL: number; curlR: number;
  eyeYaw: number; eyePitch: number;
  /** 0 open .. 1 closed. */
  blink: number;
  /** 0 closed .. 1 open. */
  jaw: number;
  /** Hair swing in radians about X and Z of the head. */
  hairX: number; hairZ: number;
}
export const newDrive = (): HelperDrive => ({ curlL: 0, curlR: 0, eyeYaw: 0, eyePitch: 0, blink: 0, jaw: 0, hairX: 0, hairZ: 0 });

export class PoseSolver {
  private raw: X[] = Array.from({ length: 19 }, mk);
  private tmp = mk(); private ov = mk();
  private tuck = [0, 0];
  private half: Uint16Array | null;
  /** Per-hand tuck of the last solve: 0..0.25 curl, 1 in a pocket. */
  readonly hands = [0, 0];

  constructor(readonly bank: AnimBank | null) { this.half = bank && bank.quats.length === 0 ? bank.atlas : null; }

  private fetch(A: ArrayLike<number>, s: number, b: number, out: X): number {
    const bank = this.bank!, f = A[s]!, y = A[s + 1]! + b * A[s + 2]!;
    const f0 = Math.floor(f), y0 = Math.floor(y), tf = f - f0, ty = y - y0;
    const r0 = Math.min(bank.rows - 1, y0), r1 = Math.min(bank.rows - 1, y0 + 1);
    let w = 1;
    if (this.half) {
      const H = this.half, W = AW * 8, a = r0 * W + f0 * 4, t = a + AW * 4, g = 1 - tf;
      if (ty > 0) {
        const c = r1 * W + f0 * 4, u = c + AW * 4;
        for (let k = 0; k < 4; k++) { const p = f16[H[a + k]!]! * g + f16[H[a + k + 4]!]! * tf; out[k] = p + (f16[H[c + k]!]! * g + f16[H[c + k + 4]!]! * tf - p) * ty; }
        for (let k = 0; k < 3; k++) { const p = f16[H[t + k]!]! * g + f16[H[t + k + 4]!]! * tf; out[k + 4] = p + (f16[H[u + k]!]! * g + f16[H[u + k + 4]!]! * tf - p) * ty; }
        const p = f16[H[t + 3]!]! * g + f16[H[t + 7]!]! * tf;
        w = p + (f16[H[u + 3]!]! * g + f16[H[u + 7]!]! * tf - p) * ty;
      } else {
        for (let k = 0; k < 4; k++) out[k] = f16[H[a + k]!]! * g + f16[H[a + k + 4]!]! * tf;
        for (let k = 0; k < 3; k++) out[k + 4] = f16[H[t + k]!]! * g + f16[H[t + k + 4]!]! * tf;
        w = f16[H[t + 3]!]! * g + f16[H[t + 7]!]! * tf;
      }
    } else {
      const a = (r0 * AW + f0) * 4, c = (r1 * AW + f0) * 4;
      for (let k = 0; k < 8; k++) {
        const D = k < 4 ? bank.quats : bank.trans, o = k & 3;
        const p = D[a + o]! * (1 - tf) + D[a + o + 4]! * tf;
        const v = ty > 0 ? p + (D[c + o]! * (1 - tf) + D[c + o + 4]! * tf - p) * ty : p;
        if (k < 7) out[k] = v; else w = v;
      }
    }
    qnorm(out, 0);
    return 1 - w;
  }

  /** Solve the 22 rig bones from an instance record (see seam.ts). */
  solve(A: ArrayLike<number>, at: number, P: Float32Array) {
    const R = this.raw, blend = A[at + 11]!;
    for (let b = 0; b < 19; b++) {
      let tk = this.fetch(A, at + 8, b, R[b]!);
      if (blend < 0.999) { const t0 = this.fetch(A, at + 12, b, this.tmp); tk = t0 + (tk - t0) * blend; bmix(this.tmp, R[b]!, blend, b); R[b]!.set(this.tmp); }
      if (b === 7) this.tuck[0] = tk; else if (b === 10) this.tuck[1] = tk;
    }
    for (let b = 0; b < 19; b++) { const r = R[b]!, o = b * 8; for (let k = 0; k < 8; k++) P[o + k] = r[k]!; }
    const yaw = A[at + 16]!, oR = A[at + 20]!, oL = A[at + 21]!, pitch = A[at + 22]!, sho = A[at + 23]!;
    for (let side = 0; side < 2; side++) {
      const a = side ? 8 : 5, w = side ? Math.abs(oR) : oL;
      let tk = this.tuck[side]!;
      if (w > 0.001 && this.bank) {
        tk *= 1 - w;
        const ch = R[2]!, O = this.bank.overlays;
        for (let j = 0; j < 3; j++) {
          const k = ((side ? (oR > 0 ? 0 : 3) : 6) + j) * 8, o = this.ov;
          qmulTo(ch, 0, O, k, o, 0); piv(ch, 0, O[k + 4]!, O[k + 5]!, O[k + 6]!, o, 4);
          if (w > 0.999) P.set(o, (a + j) * 8);
          else { this.tmp.set(R[a + j]!); bmix(this.tmp, o, w, a + j); P.set(this.tmp, (a + j) * 8); }
        }
      }
      this.hands[side] = tk;
      const dx = (side ? 1 : -1) * sho * (1 - 0.8 * sm(0.3, 1, tk));
      for (let j = 0; j < 3; j++) P[(a + j) * 8 + 4] += dx;
    }
    if (yaw !== 0 || pitch !== 0) for (let b = 3; b <= 4; b++) {
      const k = b === 4 ? 1 : 0.45;
      piv(R[b]!, 0, 0, BINDF[10]! + (BINDF[13]! - BINDF[10]!) * 0.4, BINDF[11]! + (BINDF[14]! - BINDF[11]!) * 0.4, mp);
      qmulTo(axis(rq, 0, 1, 0, yaw * k), 0, axis(rq2, 1, 0, 0, -pitch * k), 0, rq, 0);
      rotAbout(P, b * 8, rq, mp[0]!, mp[1]!, mp[2]!);
    }
    this.lock(P, 11, A[at + 30]!, A[at + 31]!, A[at + 32]!);
    this.lock(P, 15, A[at + 33]!, A[at + 34]!, A[at + 35]!);
    this.held(P, A[at + 17]!);
  }

  /** Solve from an authored pose. */
  fromPose(pose: Pose, P: Float32Array) {
    for (let b = 0; b < 19; b++) {
      const o = b * 8, q = pose.q[b]!, p = pose.p[b]!;
      P[o] = q[0]; P[o + 1] = q[1]; P[o + 2] = q[2]; P[o + 3] = q[3];
      rot(P, o, BINDF[b * 3]!, BINDF[b * 3 + 1]!, BINDF[b * 3 + 2]!, P, o + 4);
      P[o + 4] = p[0] - P[o + 4]!; P[o + 5] = p[1] - P[o + 5]!; P[o + 6] = p[2] - P[o + 6]!;
    }
    this.hands[0] = pose.tuck[0]; this.hands[1] = pose.tuck[1];
    this.held(P, 0);
  }

  /** Take absolute transforms for any number of bones, each rotating about its own bind pivot. */
  fromRig(q: readonly (readonly number[])[], p: readonly (readonly number[])[], pivots: readonly (readonly number[])[], P: Float32Array) {
    const n = Math.min(NBONES, q.length, pivots.length);
    for (let b = 0; b < n; b++) {
      const o = b * 8, r = q[b]!, t = p[b]!, c = pivots[b]!;
      P[o] = r[0]!; P[o + 1] = r[1]!; P[o + 2] = r[2]!; P[o + 3] = r[3]!;
      rot(P, o, c[0]!, c[1]!, c[2]!, P, o + 4);
      P[o + 4] = t[0]! - P[o + 4]!; P[o + 5] = t[1]! - P[o + 5]!; P[o + 6] = t[2]! - P[o + 6]!;
    }
    this.hands[0] = this.hands[1] = 0;
    if (n < 22) this.held(P, 0);
    return n;
  }

  private H = new Float64Array(3); private K = new Float64Array(3); private F = new Float64Array(3);
  private lock(P: Float32Array, t0: number, ox: number, oy: number, oz: number) {
    if (ox * ox + oy * oy + oz * oz <= 1e-7) return;
    const { H, K, F } = this, c = t0 * 3;
    piv(P, t0 * 8, BINDF[c]!, BINDF[c + 1]!, BINDF[c + 2]!, H);
    piv(P, t0 * 8 + 8, BINDF[c + 3]!, BINDF[c + 4]!, BINDF[c + 5]!, K);
    piv(P, t0 * 8 + 8, BINDF[c + 6]!, BINDF[c + 7]!, BINDF[c + 8]!, F);
    const kx = K[0]! - H[0]!, ky = K[1]! - H[1]!, kz = K[2]! - H[2]!, ax = F[0]! - K[0]!, ay = F[1]! - K[1]!, az = F[2]! - K[2]!;
    const l1 = Math.hypot(kx, ky, kz), l2 = Math.hypot(ax, ay, az);
    let nx = F[0]! + ox - H[0]!, ny = F[1]! + oy - H[1]!, nz = F[2]! + oz - H[2]!;
    const dl = Math.hypot(nx, ny, nz) || 1, L = clamp(dl, 0.2, (l1 + l2) * 0.999);
    nx /= dl; ny /= dl; nz /= dl;
    rot(P, t0 * 8, 0, 0, -0.02, tv, 0);
    let d = kx * nx + ky * ny + kz * nz;
    let px = kx - nx * d + tv[0]!, py = ky - ny * d + tv[1]!, pz = kz - nz * d + tv[2]!;
    d = px * nx + py * ny + pz * nz; px -= nx * d; py -= ny * d; pz -= nz * d;
    const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
    const al = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(l1 * l1 - al * al, 0));
    const ex = nx * al + px * h, ey = ny * al + py * h, ez = nz * al + pz * h;
    rotAbout(P, t0 * 8, fromTo(rq, kx, ky, kz, ex, ey, ez), H[0]!, H[1]!, H[2]!);
    rotAbout(P, t0 * 8 + 8, fromTo(rq, ax, ay, az, nx * L - ex, ny * L - ey, nz * L - ez), K[0]!, K[1]!, K[2]!);
    P[t0 * 8 + 12] += H[0]! + ex - K[0]!; P[t0 * 8 + 13] += H[1]! + ey - K[1]!; P[t0 * 8 + 14] += H[2]! + ez - K[2]!;
    for (let b = t0 + 2; b < t0 + 4; b++) { P[b * 8 + 4] += ox; P[b * 8 + 5] += oy; P[b * 8 + 6] += oz; }
  }

  private held(P: Float32Array, lean: number) {
    // phone
    let o = 21 * 8;
    piv(P, 80, BINDF[30]! - 0.03, BINDF[31]! - 0.08, BINDF[32]!, mp);
    piv(P, 32, 0, 1.6, 0, mp2);
    let zx = mp2[0]! - mp[0]!, zy = mp2[1]! - mp[1]!, zz = mp2[2]! - mp[2]!;
    let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = zz, xz = -zx; l = Math.hypot(xx, xz) || 1; xx /= l; xz /= l;
    const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
    basis(P, o, xx, 0, xz, yx, yy, yz, zx, zy, zz);
    P[o + 4] = mp[0]! + zx * 0.02 - yx * 0.03; P[o + 5] = mp[1]! + zy * 0.02 - yy * 0.03; P[o + 6] = mp[2]! + zz * 0.02 - yz * 0.03;
    o = 19 * 8;
    qmulTo(axis(rq, 0, 0, 1, 0.1 + lean), 0, axis(rq2, 1, 0, 0, -0.04), 0, P, o);
    piv(P, 80, BINDF[30]! - 0.026, BINDF[31]! - GRIP - 0.012, BINDF[32]!, P, o + 4);
    o = 20 * 8;
    P.set(axis(rq, 0, 0, 1, -0.1), o);
    piv(P, 56, BINDF[21]! + 0.026, BINDF[22]! - GRIP - 0.012, BINDF[23]!, P, o + 4);
  }

  /** Derive helper bones 22..35. `used` is a bit mask over helpers (bit 0 = bone 22). */
  helpers(P: Float32Array, used: number, D: HelperDrive, pivots: Float32Array = PIVOTS) {
    if (!used) return;
    for (let i = 0; i < 14; i++) {
      if (!(used & (1 << i))) continue;
      const o = (22 + i) * 8, par = HELPER_PARENT[i]! * 8, side = i & 1, sx = side ? 1 : -1;
      for (let k = 0; k < 8; k++) P[o + k] = P[par + k]!;
      const cx = pivots[i * 3]!, cy = pivots[i * 3 + 1]!, cz = pivots[i * 3 + 2]!;
      if (i < 2) {
        // Clavicle follows the upper arm's elevation.
        const arm = (side ? 8 : 5) * 8;
        rel(P, par, arm, rq);
        rot(rq, 0, 0, -1, 0, tv, 0);
        const up = Math.acos(clamp(-tv[1]!, -1, 1)), lift = clamp((up - 0.5) * 0.16, 0, 0.3);
        const swing = clamp(-tv[2]! * 0.08, -0.06, 0.1);
        qmulTo(axis(rq, 0, 0, 1, sx * lift), 0, axis(rq2, 0, 1, 0, sx * swing), 0, rq, 0);
      } else if (i < 4) {
        rel(P, par, par + 8, rq);
        const tw = 2 * Math.atan2(rq[1]!, rq[3]!);
        axis(rq, 0, 1, 0, clamp(Math.atan2(Math.sin(tw), Math.cos(tw)), -1.6, 1.6) * 0.6);
      } else if (i < 6) {
        axis(rq, 0, 0, 1, -sx * (0.18 + 1.25 * this.curl(side, D)));
      } else if (i < 8) {
        const c = this.curl(side, D);
        qmulTo(axis(rq, 0, 0, 1, -sx * 0.45 * c), 0, axis(rq2, 1, 0, 0, -0.25 * c), 0, rq, 0);
      } else if (i === 8) axis(rq, 1, 0, 0, -0.22 * D.jaw);
      else if (i < 11) qmulTo(axis(rq, 0, 1, 0, D.eyeYaw), 0, axis(rq2, 1, 0, 0, D.eyePitch), 0, rq, 0);
      else if (i < 13) axis(rq, 1, 0, 0, -0.6 * D.blink + D.eyePitch * 0.5);
      else qmulTo(axis(rq, 1, 0, 0, D.hairX), 0, axis(rq2, 0, 0, 1, D.hairZ), 0, rq, 0);
      piv(P, o, cx, cy, cz, mp);
      qmulTo(P, o, rq, 0, rq2, 0);
      rot(rq2, 0, cx, cy, cz, P, o + 4);
      for (let k = 0; k < 4; k++) P[o + k] = rq2[k]!;
      P[o + 4] = mp[0]! - P[o + 4]!; P[o + 5] = mp[1]! - P[o + 5]!; P[o + 6] = mp[2]! - P[o + 6]!;
    }
  }
  private curl(side: number, D: HelperDrive) {
    return clamp(Math.max(side ? D.curlR : D.curlL, Math.min(1, this.hands[side]! * 3)), 0, 1);
  }
}

/** Rotation of child relative to parent. */
function rel(P: Float32Array, a: number, b: number, out: Float64Array) {
  out[0] = -P[a]!; out[1] = -P[a + 1]!; out[2] = -P[a + 2]!; out[3] = P[a + 3]!;
  qmulTo(out, 0, P, b, out, 0);
  if (out[3]! < 0) for (let k = 0; k < 4; k++) out[k] = -out[k]!;
}

function basis(P: Float32Array, o: number, m00: number, m10: number, m20: number, m01: number, m11: number, m21: number, m02: number, m12: number, m22: number) {
  const tr = m00 + m11 + m22;
  let s: number;
  if (tr > 0) { s = Math.sqrt(tr + 1) * 2; P[o] = (m21 - m12) / s; P[o + 1] = (m02 - m20) / s; P[o + 2] = (m10 - m01) / s; P[o + 3] = s / 4; }
  else if (m00 > m11 && m00 > m22) { s = Math.sqrt(1 + m00 - m11 - m22) * 2; P[o] = s / 4; P[o + 1] = (m01 + m10) / s; P[o + 2] = (m02 + m20) / s; P[o + 3] = (m21 - m12) / s; }
  else if (m11 > m22) { s = Math.sqrt(1 + m11 - m00 - m22) * 2; P[o] = (m01 + m10) / s; P[o + 1] = s / 4; P[o + 2] = (m12 + m21) / s; P[o + 3] = (m02 - m20) / s; }
  else { s = Math.sqrt(1 + m22 - m00 - m11) * 2; P[o] = (m02 + m20) / s; P[o + 1] = (m12 + m21) / s; P[o + 2] = s / 4; P[o + 3] = (m10 - m01) / s; }
  qnorm(P, o);
}
