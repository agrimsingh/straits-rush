// Fine self-occlusion of one building, baked per vertex in the worker from a voxel grid.
import { K_FACADE, K_LIGHT, K_PLAIN, K_TEXT, K_WEAR } from './sink';
import type { Sink } from './sink';

export const OCCLUSION = { radius: 3.2, voxel: 0.7, strength: 0.85, floor: 0.5, maxCells: 2.5e5, height: 45,
  /** triangles per building spent subdividing large faces in the close tier */
  splitBudget: 1500 };

let scratch = new Uint8Array(0);
const memoK = new Int32Array(1 << 14), memoV = new Float32Array(1 << 14);

// hemisphere directions around +z: one central and a ring
const DIRS: number[] = [0, 0, 1];
for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3, r = 0.8; DIRS.push(Math.cos(a) * r, Math.sin(a) * r, 0.6); }
const ND = DIRS.length / 3, STEPS = [1, 2, 3, 4], NS = STEPS.length, MARGIN = 5;
const WEIGHT = STEPS.map((s) => 1 - (0.6 * (s - 1)) / 4);

// 16 headings for walls plus up and down
const NB = 18;
const BASIS: number[] = [];
for (let i = 0; i < 16; i++) BASIS.push(Math.cos((i / 16) * Math.PI * 2), 0, Math.sin((i / 16) * Math.PI * 2));
BASIS.push(0, 1, 0, 0, -1, 0);
const basisOf = (x: number, y: number, z: number) => (y > 0.7 ? 16 : y < -0.7 ? 17 : (Math.round((Math.atan2(z, x) / (Math.PI * 2)) * 16) + 16) & 15);

/**
 * Darken vertices [v0, end) of the sink by the occlusion of the geometry in base indices [i0, end).
 * Existing authored occlusion is kept; the result is the darker of the two.
 * With `split` > 0, large faces whose occlusion varies get a subdivided copy in the close tier.
 */
export function bakeOcclusion(g: Sink, v0: number, i0: number, split = 0) {
  const R = g.raw();
  const P = R.pos, N = R.nrm, C = R.tint, K = R.kind, I = R.idx;
  const nv = g.vertexCount, ni = g.indexCount;
  if (ni - i0 < 12) return;
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (let v = v0 * 3; v < nv * 3; v += 3) {
    const x = P[v], y = P[v + 1], z = P[v + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  y0 = Math.max(y0, g.groundY - 0.5); y1 = Math.min(y1, g.groundY + OCCLUSION.height);
  if (y1 - y0 < 0.5) return;
  const top = y1;
  const vol = (x1 - x0 + 2) * (y1 - y0 + 1) * (z1 - z0 + 2);
  const vs = Math.max(OCCLUSION.voxel, Math.cbrt(vol / OCCLUSION.maxCells));
  if (vs > 1.4) return;
  const inv = 1 / vs, m = MARGIN * vs;
  x0 -= m; y0 -= m; z0 -= m;
  const nx = Math.ceil((x1 - x0) * inv) + MARGIN, ny = Math.ceil((y1 - y0) * inv) + MARGIN, nz = Math.ceil((z1 - z0) * inv) + MARGIN;
  const sxy = nx * nz, cells = sxy * ny;
  if (scratch.length < cells) scratch = new Uint8Array(cells); else scratch.fill(0, 0, cells);
  const grid = scratch, yMax = ((top + vs - y0) * inv) | 0;

  const k = inv, hiY = top + vs;
  for (let i = i0; i < ni; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const ax = P[a], ay = P[a + 1], az = P[a + 2];
    const ux = P[b] - ax, uy = P[b + 1] - ay, uz = P[b + 2] - az, wx = P[c] - ax, wy = P[c + 1] - ay, wz = P[c + 2] - az;
    if (ay > hiY && ay + uy > hiY && ay + wy > hiY) continue;
    const gx = (ax - x0) * inv, gy = (ay - y0) * inv, gz = (az - z0) * inv;
    const lu = Math.sqrt(ux * ux + uy * uy + uz * uz), lw = Math.sqrt(wx * wx + wy * wy + wz * wz);
    if (lu < vs && lw < vs) {
      if (i + 5 < ni && I[i + 3] * 3 === a && I[i + 4] * 3 === c) i += 3;
      const iy = (gy + (uy + wy) * 0.33 * inv) | 0;
      if (iy >= MARGIN - 1 && iy <= yMax) grid[((gx + (ux + wx) * 0.33 * inv) | 0) + ((gz + (uz + wz) * 0.33 * inv) | 0) * nx + iy * sxy] = 1;
      continue;
    }
    const nu = Math.min(300, Math.ceil(lu * k)), nw = Math.min(300, Math.ceil(lw * k));
    const Ux = ux * inv, Uy = uy * inv, Uz = uz * inv, Wx = wx * inv, Wy = wy * inv, Wz = wz * inv;
    let iEnd = nu, jEnd = nw;
    if (uy > 0 && wy >= 0 && gy + Uy > yMax) iEnd = Math.min(nu, Math.ceil(((yMax - gy) / Uy) * nu));
    if (wy > 0 && uy >= 0 && gy + Wy > yMax) jEnd = Math.min(nw, Math.ceil(((yMax - gy) / Wy) * nw));
    for (let q = 0; q <= iEnd; q++) {
      const s = nu ? q / nu : 0, mm = Math.ceil(nw * (1 - s));
      let px = gx + Ux * s, py = gy + Uy * s, pz = gz + Uz * s;
      const t = mm ? (1 - s) / mm : 0, dx = Wx * t, dy = Wy * t, dz = Wz * t;
      const je = jEnd < mm ? jEnd : mm;
      for (let j = 0; j <= je; j++) {
        if (py >= MARGIN - 1 && py <= yMax) grid[(px | 0) + (pz | 0) * nx + (py | 0) * sxy] = 1;
        px += dx; py += dy; pz += dz;
      }
    }
  }

  // sample offsets per basis, built on demand
  const table: (Int32Array | undefined)[] = new Array(NB);
  const scale = Math.min(1, (OCCLUSION.radius * inv) / 4.3);
  const offsets = (bi: number) => {
    const nX = BASIS[bi * 3], nY = BASIS[bi * 3 + 1], nZ = BASIS[bi * 3 + 2];
    const tx = bi >= 16 ? 1 : -nZ, tz = bi >= 16 ? 0 : nX;
    const bx = nY * tz, by = nZ * tx - nX * tz, bz = -nY * tx;
    const t = new Int32Array(ND * NS);
    for (let d = 0; d < ND; d++) {
      const a = DIRS[d * 3], b = DIRS[d * 3 + 1], c = DIRS[d * 3 + 2];
      const dx = tx * a + bx * b + nX * c, dy = by * b + nY * c, dz = tz * a + bz * b + nZ * c;
      for (let q = 0; q < NS; q++) { const s = Math.max(q + 1, STEPS[q] * scale); t[d * NS + q] = Math.round(dx * s) + Math.round(dz * s) * nx + Math.round(dy * s) * sxy; }
    }
    return (table[bi] = t);
  };
  const FL = OCCLUSION.floor, STR = OCCLUSION.strength / ND, gy0 = g.groundY + vs, off = vs * 1.6;
  // direct-mapped memo of (cell, basis) -> visibility
  memoK.fill(-1);
  const w0 = WEIGHT[0] * STR, w1 = WEIGHT[1] * STR, w2 = WEIGHT[2] * STR, w3 = WEIGHT[3] * STR, NT = ND * NS;
  const sample = (px: number, py: number, pz: number, nX: number, nY: number, nZ: number, bi: number) => {
    if (py < gy0) py = gy0;
    let ix = ((px + nX * off - x0) * inv) | 0, iy = ((py + nY * off - y0) * inv) | 0, iz = ((pz + nZ * off - z0) * inv) | 0;
    if (ix < MARGIN) ix = MARGIN; else if (ix > nx - MARGIN) ix = nx - MARGIN;
    if (iy < MARGIN) iy = MARGIN; else if (iy > ny - MARGIN) iy = ny - MARGIN;
    if (iz < MARGIN) iz = MARGIN; else if (iz > nz - MARGIN) iz = nz - MARGIN;
    const cell = ix + iz * nx + iy * sxy, key = cell * 32 + bi, h = (Math.imul(key, 0x9e3779b1) >>> 18);
    if (memoK[h] === key) return memoV[h];
    const t = table[bi] ?? offsets(bi);
    let occ = 0;
    for (let d = 0; d < NT; d += NS) {
      if (grid[cell + t[d]] !== 0) occ += w0;
      else if (grid[cell + t[d + 1]] !== 0) occ += w1;
      else if (grid[cell + t[d + 2]] !== 0) occ += w2;
      else if (grid[cell + t[d + 3]] !== 0) occ += w3;
    }
    let vis = 1 - occ; if (vis < FL) vis = FL;
    if (top - py < 10) vis = 1 - (1 - vis) * Math.max(0, (top - py) / 10);
    memoK[h] = key; memoV[h] = vis;
    return vis;
  };

  // Large faces to subdivide: collect before corners are darkened.
  type Big = { i: number; v: number[]; nu: number; nv: number; vals: Float32Array; gain: number };
  const bigs: Big[] = [];
  if (split > 0) {
    const taken = new Set<number>();
    for (const c of R.chunks) for (let q = 0; q < c.hide.length; q += 2) if (c.hide[q] >= i0) for (let i = c.hide[q]; i < c.hide[q] + c.hide[q + 1]; i += 3) taken.add(i);
    for (const f of R.infill) if (f.istart >= i0) for (let i = f.istart; i < f.istart + f.icount; i += 3) taken.add(i);
    for (let i = i0; i + 5 < ni; i += 3) {
      const a = I[i], b = I[i + 1], c = I[i + 2], e = I[i + 5];
      if (I[i + 3] !== a || I[i + 4] !== c) continue;
      if (Math.abs(P[a * 3] - P[c * 3]) + Math.abs(P[a * 3 + 1] - P[c * 3 + 1]) + Math.abs(P[a * 3 + 2] - P[c * 3 + 2]) < 5) continue;
      const kind = K[a * 4];
      if ((kind !== K_PLAIN && kind !== K_FACADE) || taken.has(i)) continue;
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az, wx = P[e * 3] - ax, wy = P[e * 3 + 1] - ay, wz = P[e * 3 + 2] - az;
      const lu = Math.sqrt(ux * ux + uy * uy + uz * uz), lw = Math.sqrt(wx * wx + wy * wy + wz * wz);
      if (Math.min(lu, lw) < 1.5 || lu * lw < 12) continue;
      if (Math.abs(ax + ux + wx - P[c * 3]) + Math.abs(ay + uy + wy - P[c * 3 + 1]) + Math.abs(az + uz + wz - P[c * 3 + 2]) > 0.05) continue;
      if (Math.min(ay, ay + uy + wy, ay + uy, ay + wy) > top - 5) continue;
      const nX = N[a * 4] / 127, nY = N[a * 4 + 1] / 127, nZ = N[a * 4 + 2] / 127, bi = basisOf(nX, nY, nZ);
      const nu = Math.min(12, Math.max(1, Math.round(lu / 2))), nw = Math.min(12, Math.max(1, Math.round(lw / 2)));
      const vals = new Float32Array((nu + 1) * (nw + 1));
      const iu = Math.min(0.5, 0.4 / lu), iw = Math.min(0.5, 0.4 / lw);
      for (let j = 0; j <= nw; j++) for (let q = 0; q <= nu; q++) {
        const s = Math.min(1 - iu, Math.max(iu, q / nu)), t = Math.min(1 - iw, Math.max(iw, j / nw)), y = ay + uy * s + wy * t;
        vals[j * (nu + 1) + q] = y > top ? 1 : sample(ax + ux * s + wx * t, y, az + uz * s + wz * t, nX, nY, nZ, bi);
      }
      const A = vals[0], B = vals[nu], D = vals[nw * (nu + 1)], Cc = vals[vals.length - 1];
      let err = 0;
      for (let j = 0; j <= nw; j++) for (let q = 0; q <= nu; q++) {
        const s = q / nu, t = j / nw, lin = (A + (B - A) * s) * (1 - t) + (D + (Cc - D) * s) * t;
        err = Math.max(err, Math.abs(lin - vals[j * (nu + 1) + q]));
      }
      const ca = C[a * 4 + 3] / 255, cb = C[b * 4 + 3] / 255, cc = C[c * 4 + 3] / 255, ce = C[e * 4 + 3] / 255;
      if (err > 0.08) for (let j = 0; j <= nw; j++) for (let q = 0; q <= nu; q++) {
        const s = q / nu, t = j / nw, o = j * (nu + 1) + q;
        vals[o] = Math.min(vals[o], (ca + (cb - ca) * s) * (1 - t) + (ce + (cc - ce) * s) * t);
      }
      if (err > 0.08) bigs.push({ i, v: [a, b, c, e], nu, nv: nw, vals, gain: err * Math.min(lu * lw, 200) / (1 + Math.max(0, ay - g.groundY) / 20) });
      i += 3;
    }
  }

  const fl8 = FL * 255, KL = K_LIGHT, KT = K_TEXT;
  let lastKey = -1, lastB = 0;
  const shade = (v: number, mx: number, my: number, mz: number, L: number) => {
    const q = v * 4;
    if (C[q + 3] <= fl8) return;
    let px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2];
    if (py > top) return;
    const nX = N[q] / 127, nY = N[q + 1] / 127, nZ = N[q + 2] / 127;
    const nk = (N[q] + 128) | ((N[q + 1] + 128) << 8) | ((N[q + 2] + 128) << 16);
    if (nk !== lastKey) { lastKey = nk; lastB = basisOf(nX, nY, nZ); }
    const dx = mx - px, dy = my - py, dz = mz - pz, il = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // big faces sample further in, so one buried corner doesn't shade a whole wall
    if (il > 1e-4) { const e = Math.min(1, Math.max(vs * 0.7, Math.min(2.5, L * 0.15)) / il); px += dx * e; py += dy * e; pz += dz * e; }
    const vis = sample(px, py, pz, nX, nY, nZ, lastB);
    const val = (255 * (L > 12 ? 1 - (1 - vis) * 0.6 : vis) + 0.5) | 0;
    if (val < C[q + 3]) C[q + 3] = val;
  };
  const walk = (X: Uint32Array, from: number, to: number, small: number) => {
    for (let i = from; i < to; i += 3) {
      const a = X[i], b = X[i + 1], c = X[i + 2], kind = K[a * 4];
      if (kind === KL || kind === KT || kind >= K_WEAR) continue;
      const quad = i + 5 < to && X[i + 3] === a && X[i + 4] === c;
      const e = quad ? X[i + 5] : c;
      if (quad) i += 3;
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], ex = P[c * 3] - ax, ey = P[c * 3 + 1] - ay, ez = P[c * 3 + 2] - az;
      if (ay > top && ay + ey > top) continue;
      const mx = (ax + P[b * 3] + P[c * 3] + P[e * 3]) * 0.25, my = (ay + P[b * 3 + 1] + P[c * 3 + 1] + P[e * 3 + 1]) * 0.25, mz = (az + P[b * 3 + 2] + P[c * 3 + 2] + P[e * 3 + 2]) * 0.25;
      const L = Math.sqrt(ex * ex + ey * ey + ez * ez);
      if (L < small) {
        // small faces take one value
        const q = a * 4, nX = N[q] / 127, nY = N[q + 1] / 127, nZ = N[q + 2] / 127;
        const nk = (N[q] + 128) | ((N[q + 1] + 128) << 8) | ((N[q + 2] + 128) << 16);
        if (nk !== lastKey) { lastKey = nk; lastB = basisOf(nX, nY, nZ); }
        const val = (255 * sample(mx, my, mz, nX, nY, nZ, lastB) + 0.5) | 0;
        if (val < C[q + 3]) C[q + 3] = val;
        if (val < C[b * 4 + 3]) C[b * 4 + 3] = val;
        if (val < C[c * 4 + 3]) C[c * 4 + 3] = val;
        if (val < C[e * 4 + 3]) C[e * 4 + 3] = val;
        continue;
      }
      shade(a, mx, my, mz, L); shade(b, mx, my, mz, L); shade(c, mx, my, mz, L);
      if (quad) shade(e, mx, my, mz, L);
    }
  };
  walk(I, i0, ni, vs * 2);
  let c0 = R.cn; while (c0 >= 3 && R.cidx[c0 - 3] >= v0) c0 -= 3;
  walk(R.cidx, c0, R.cn, 4);

  if (!bigs.length) return;
  bigs.sort((p, q) => q.gain - p.gain);
  // faces near each other share a chunk
  let left = split;
  const groups: { x: number; y: number; z: number; list: Big[] }[] = [];
  for (const B of bigs) {
    const cost = B.nu * B.nv * 2; if (cost > left) continue;
    left -= cost;
    const x = P[B.v[0] * 3], y = P[B.v[0] * 3 + 1], z = P[B.v[0] * 3 + 2];
    const G = groups.find((q) => Math.abs(q.x - x) + Math.abs(q.y - y) + Math.abs(q.z - z) < 30);
    if (G) G.list.push(B); else groups.push({ x, y, z, list: [B] });
  }
  for (const G of groups) {
    g.beginClose(G.list.flatMap((B) => [B.i, 6]));
    for (const B of G.list) {
      const [a, b, c, e] = B.v, base = g.vertexCount, w = B.nu + 1;
      for (let j = 0; j <= B.nv; j++) for (let q = 0; q <= B.nu; q++) g.lerpVtx(a, b, c, e, q / B.nu, j / B.nv, B.vals[j * w + q]);
      for (let j = 0; j < B.nv; j++) for (let q = 0; q < B.nu; q++) { const p = base + j * w + q; g.tri(p, p + 1, p + w + 1); g.tri(p, p + w + 1, p + w); }
    }
    g.endClose();
  }
}
