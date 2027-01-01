/**
 * Sun, sky and bounced light through the crowns, worked out once on a grid laid along the stretch and
 * stored the way the traced daylight of these trees is read.
 */
import type { LightHead } from '../daytrace/light';
import type { V3 } from './types';

/** The sun and the scales the stretch's traced light was made with. */
export const HEAD: Omit<LightHead, 'n' | 'lo' | 'cell' | 'axis'> = {
  v: 1, sun: [-0.67396, 0.61565, 0.40836], smax: 0.46575, bmax: 0.04524, leaf: [0.734, 1.158, 0.22], ground: [0.908, 1.056, 0.721],
};

export interface Volume { head: LightHead; a: Uint8Array; b: Uint8Array; at(p: V3): [number, number, number] }
/** A ball of leaves: centre, radius and optical depth across its middle. */
export interface Ball { p: V3; r: number; k: number }

export const TUNE = { cell: 0.75, sun: 0.6, sunGain: 1.6, sunCut: 0.2, sky: 0.5, clump: 0.4, skyClump: 0.5, skyFloor: 0.03, skyGain: 1.05, skyPow: 1.25, dir: 0.75, gB: 1.1, lB: 5.7, kB: 0.45, b0: -0.08, fall: 8 };

export function lightVolume(balls: Ball[], axis: [number, number], ground: number, o = TUNE): Volume {
  const c = o.cell, [ax, az] = axis;
  const U = (x: number, z: number) => x * ax + z * az, W = (x: number, z: number) => -x * az + z * ax;
  const lo = [1e9, ground - 0.5, 1e9], hi = [-1e9, ground + 4, -1e9];
  for (const b of balls) {
    const u = U(b.p[0], b.p[2]), w = W(b.p[0], b.p[2]);
    lo[0] = Math.min(lo[0], u - b.r - 3); hi[0] = Math.max(hi[0], u + b.r + 3);
    lo[2] = Math.min(lo[2], w - b.r - 3); hi[2] = Math.max(hi[2], w + b.r + 3);
    hi[1] = Math.max(hi[1], b.p[1] + b.r + 1.5);
  }
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / c) | 1) as V3, [nx, ny, nz] = n, N = nx * ny * nz, sy = nx, sz = nx * ny;
  const D = new Float32Array(N);
  for (const b of balls) {
    const u = (U(b.p[0], b.p[2]) - lo[0]) / c, v = (b.p[1] - lo[1]) / c, w = (W(b.p[0], b.p[2]) - lo[2]) / c, r = b.r / c, k = (b.k / (2 * b.r)) * c * 1.5;
    for (let z = Math.max(0, Math.floor(w - r)); z <= Math.min(nz - 1, w + r); z++) for (let y = Math.max(0, Math.floor(v - r)); y <= Math.min(ny - 1, v + r); y++) for (let x = Math.max(0, Math.floor(u - r)); x <= Math.min(nx - 1, u + r); x++) {
      const d2 = ((x - u) ** 2 + (y - v) ** 2 + (z - w) ** 2) / (r * r);
      if (d2 < 1) D[z * sz + y * sy + x] += k * (1 - d2);
    }
  }
  const S = HEAD.sun, du = U(S[0], S[2]) / S[1], dw = W(S[0], S[2]) / S[1];
  const T = sweep(D, nx, ny, nz, du, dw);

  // Sky and bounce on a grid twice as coarse.
  const mx = (nx + 1) >> 1, my = (ny + 1) >> 1, mz = (nz + 1) >> 1, M = mx * my * mz;
  const E = new Float32Array(M), L = new Float32Array(M), Wd = new Float32Array(M), cnt = new Float32Array(M), G = new Float32Array(mx * mz);
  const vis = new Float32Array(N);
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const q = z * sz + y * sy + x, m = (z >> 1) * mx * my + (y >> 1) * mx + (x >> 1), v = (vis[q] = Math.exp(-T[q] * o.sun));
    E[m] += D[q]; L[m] += D[q] * v; Wd[m] += v; cnt[m]++;
  }
  for (let m = 0; m < M; m++) { E[m] = (E[m] / cnt[m]) * 2; L[m] /= cnt[m]; Wd[m] /= cnt[m]; }
  for (let z = 0; z < mz; z++) for (let x = 0; x < mx; x++) G[z * mx + x] = Wd[z * mx * my + x];

  const sky = new Float32Array(M), dx = new Float32Array(M), dy = new Float32Array(M), dz = new Float32Array(M);
  const dirs: [number, number, number][] = [[0, 0, 1.2]];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832 + 0.3; dirs.push([Math.cos(a), Math.sin(a), 1]); }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832 + 0.7; dirs.push([Math.cos(a) * 2.4, Math.sin(a) * 2.4, 0.7]); }
  let wsum = 0;
  for (const [a, b, wt] of dirs) {
    const l = Math.hypot(a, 1, b), wx = (a * ax - b * az) / l, wy = 1 / l, wz = (a * az + b * ax) / l;
    const glow = wt * (1 + 1.5 * Math.max(0, wx * S[0] + wy * S[1] + wz * S[2]) ** 4), Q = sweep(E, mx, my, mz, a, b);
    wsum += glow;
    for (let m = 0; m < M; m++) { const v = glow * Math.exp(-Q[m] * o.sky); sky[m] += v; dx[m] += v * wx; dy[m] += v * wy; dz[m] += v * wz; }
  }
  for (let m = 0; m < M; m++) { const k = 1 / (sky[m] + 1e-5); dx[m] *= k; dy[m] *= k; dz[m] *= k; sky[m] /= wsum; }
  const skyW = sky.slice(); blur(skyW, mx, my, mz, 2);
  blur(L, mx, my, mz, 3); blur(L, mx, my, mz, 2); blur(G, mx, 1, mz, 3); blur(Wd, mx, my, mz, 1);

  const up = (A: Float32Array, x: number, y: number, z: number) => {
    const fx = Math.min(mx - 1.001, Math.max(0, x / 2 - 0.25)), fy = Math.min(my - 1.001, Math.max(0, y / 2 - 0.25)), fz = Math.min(mz - 1.001, Math.max(0, z / 2 - 0.25));
    const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, cz = mx * my, q = k * cz + j * mx + i, p = q + mx;
    const l0 = (A[q] * (1 - u) + A[q + 1] * u) * (1 - w) + (A[q + cz] * (1 - u) + A[q + cz + 1] * u) * w;
    const l1 = (A[p] * (1 - u) + A[p + 1] * u) * (1 - w) + (A[p + cz] * (1 - u) + A[p + cz + 1] * u) * w;
    return l0 * (1 - v) + l1 * v;
  };
  const a = new Uint8Array(N * 4), b = new Uint8Array(N * 4);
  const enc = (v: number) => Math.sqrt(v < 0 ? 0 : v > 1 ? 1 : v) * 255 + 0.5, lin = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v) * 255 + 0.5;
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const g = G[(z >> 1) * mx + (x >> 1)];
    for (let y = 0; y < ny; y++) {
      const q = z * sz + y * sy + x, i4 = q * 4;
      const s = o.sunGain * (vis[q] + o.clump * (vis[q] - up(Wd, x, y, z))) - o.sunCut;
      const k = up(sky, x, y, z), kw = up(skyW, x, y, z);
      const kc = k * Math.pow(Math.max(k, 0.03) / Math.max(kw, 0.03), o.skyClump);
      const kv = o.skyFloor + (1 - o.skyFloor) * o.skyGain * Math.pow(Math.min(1.2, kc), o.skyPow);
      const lf = up(L, x, y, z), gb = o.gB * (0.3 + 0.7 * g) * Math.exp((-y * c) / o.fall), lb = o.lB * lf + o.kB * k;
      const fg = gb / (gb + lb + 1e-3);
      const X = up(dx, x, y, z), Y = up(dy, x, y, z), Z = up(dz, x, y, z);
      a[i4] = enc(s); a[i4 + 1] = enc(kv); a[i4 + 2] = enc(o.b0 + gb + lb); a[i4 + 3] = lin(fg);
      b[i4] = lin(X * o.dir * 0.5 + 0.5); b[i4 + 1] = lin(Y * o.dir * 0.4 + 0.5); b[i4 + 2] = lin(Z * o.dir * 0.5 + 0.5);
      b[i4 + 3] = lin(0.5 - 0.03 - 0.1 * fg);
    }
  }
  const head: LightHead = { ...HEAD, n, lo: lo as V3, cell: c, axis };
  return {
    head, a, b,
    at(p) {
      const x = Math.max(0, Math.min(nx - 1, Math.round((U(p[0], p[2]) - lo[0]) / c))), y = Math.max(0, Math.min(ny - 1, Math.round((p[1] - lo[1]) / c))), z = Math.max(0, Math.min(nz - 1, Math.round((W(p[0], p[2]) - lo[2]) / c)));
      const i = (z * sz + y * sy + x) * 4;
      return [(a[i] / 255) ** 2, (a[i + 1] / 255) ** 2, (a[i + 2] / 255) ** 2];
    },
  };
}

/** Optical depth gathered from each cell up through the grid along (du, 1, dw). */
function sweep(D: Float32Array, nx: number, ny: number, nz: number, du: number, dw: number) {
  const T = new Float32Array(D.length), sz = nx * ny, step = Math.hypot(du, 1, dw);
  // Split steep slants so each substep moves at most one cell.
  const sub = Math.max(1, Math.ceil(Math.max(Math.abs(du), Math.abs(dw)))), iu = Math.floor(du), iw = Math.floor(dw), fu = du - iu, fw = dw - iw;
  const at = (A: Float32Array, x: number, y: number, z: number) => (x < 0 || z < 0 || x >= nx || z >= nz ? 0 : A[z * sz + y * nx + x]);
  const off: number[] = [];
  for (let i = 0; i < sub; i++) { const t = (i + 0.5) / sub; off.push(Math.round(du * t), Math.round(dw * t)); }
  for (let y = ny - 2; y >= 0; y--) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const X = x + iu, Z = z + iw, Y = y + 1;
    let t: number;
    if (X >= 0 && Z >= 0 && X < nx - 1 && Z < nz - 1) { const q = Z * sz + Y * nx + X; t = (T[q] * (1 - fu) + T[q + 1] * fu) * (1 - fw) + (T[q + sz] * (1 - fu) + T[q + sz + 1] * fu) * fw; }
    else t = (at(T, X, Y, Z) * (1 - fu) + at(T, X + 1, Y, Z) * fu) * (1 - fw) + (at(T, X, Y, Z + 1) * (1 - fu) + at(T, X + 1, Y, Z + 1) * fu) * fw;
    let d = 0;
    for (let i = 0; i < off.length; i += 2) d += at(D, x + off[i], y, z + off[i + 1]) * 0.5 + at(D, x + off[i], Y, z + off[i + 1]) * 0.5;
    T[z * sz + y * nx + x] = t + (d / sub) * step;
  }
  return T;
}

function blur(A: Float32Array, X: number, Y: number, Z: number, r: number) {
  const B = new Float32Array(A.length), st = [1, X, X * Y], dim = [X, Y, Z];
  for (let d = 0; d < 3; d++) {
    const s = st[d], m = dim[d];
    if (m < 2) continue;
    for (let z = 0; z < Z; z++) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) {
      const q = z * X * Y + y * X + x, i = d === 0 ? x : d === 1 ? y : z;
      let acc = 0, cnt = 0;
      for (let k = Math.max(-r, -i); k <= Math.min(r, m - 1 - i); k++) { acc += A[q + k * s]; cnt++; }
      B[q] = acc / cnt;
    }
    A.set(B);
  }
}
