// CPU ray tracer for the landmark baker. Runs in worker threads; all inputs are flat typed arrays.
import { parentPort, workerData } from 'node:worker_threads';

/** Floats per sample light: pos3, dir3, rgb3, cosOuter, cosInner, range, radius, soften, wrap, shadows, mask, reach, kind. */
export const LIGHT = 19;

/** Binned-SAH-free median BVH. tris: 9 floats each. Returns reordered triangles and nodes. */
export function buildBvh(tris, attr, stride) {
  const n = tris.length / 9, cen = new Float32Array(n * 3), order = new Uint32Array(n);
  for (let i = 0; i < n; i++) { order[i] = i; for (let k = 0; k < 3; k++) cen[i * 3 + k] = (tris[i * 9 + k] + tris[i * 9 + 3 + k] + tris[i * 9 + 6 + k]) / 3; }
  const cap = Math.max(2, n * 2), box = new Float32Array(cap * 6), link = new Int32Array(cap * 2);
  let count = 0;
  const build = (a, b) => {
    const id = count++, o = id * 6;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    const c0 = [Infinity, Infinity, Infinity], c1 = [-Infinity, -Infinity, -Infinity];
    for (let i = a; i < b; i++) {
      const t = order[i];
      for (let v = 0; v < 9; v += 3) {
        const x = tris[t * 9 + v], y = tris[t * 9 + v + 1], z = tris[t * 9 + v + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      for (let k = 0; k < 3; k++) { const c = cen[t * 3 + k]; if (c < c0[k]) c0[k] = c; if (c > c1[k]) c1[k] = c; }
    }
    box[o] = x0; box[o + 1] = y0; box[o + 2] = z0; box[o + 3] = x1; box[o + 4] = y1; box[o + 5] = z1;
    const e = [c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]], ax = e[0] > e[1] ? (e[0] > e[2] ? 0 : 2) : e[1] > e[2] ? 1 : 2;
    if (b - a <= 4 || e[ax] <= 1e-6) { link[id * 2] = -a - 1; link[id * 2 + 1] = b - a; return id; }
    const mid = c0[ax] + e[ax] / 2;
    let i = a, j = b - 1;
    while (i <= j) { if (cen[order[i] * 3 + ax] < mid) i++; else { const t = order[i]; order[i] = order[j]; order[j--] = t; } }
    if (i === a || i === b) i = (a + b) >> 1;
    link[id * 2] = build(a, i); link[id * 2 + 1] = build(i, b);
    return id;
  };
  build(0, n);
  const T = new Float32Array(new SharedArrayBuffer(n * 36)), A = new Float32Array(new SharedArrayBuffer(n * stride * 4));
  for (let i = 0; i < n; i++) {
    const s = order[i] * 9, d = i * 9;
    for (let k = 0; k < 3; k++) { T[d + k] = tris[s + k]; T[d + 3 + k] = tris[s + 3 + k] - tris[s + k]; T[d + 6 + k] = tris[s + 6 + k] - tris[s + k]; }
    for (let k = 0; k < stride; k++) A[i * stride + k] = attr[order[i] * stride + k];
  }
  const B = new Float32Array(new SharedArrayBuffer(count * 24)), L = new Int32Array(new SharedArrayBuffer(count * 8));
  B.set(box.subarray(0, count * 6)); L.set(link.subarray(0, count * 2));
  return { T, A, B, L, n };
}

export const ATTR = 8; // albedo3, emit3, opacity, unused

export function makeTracer(S) {
  const { T, A, B, L, n } = S.bvh, lights = S.lights, grid = S.grid;
  const stack = new Int32Array(128);
  let seed = 1;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let hitT = 0, hitI = -1, hitBack = false;

  function trace(ox, oy, oz, dx, dy, dz, tmax, any) {
    hitT = tmax; hitI = -1;
    if (!n) return false;
    const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    let sp = 0; stack[sp++] = 0;
    while (sp) {
      const id = stack[--sp], o = id * 6;
      let a = (B[o] - ox) * ix, b = (B[o + 3] - ox) * ix, t0 = a < b ? a : b, t1 = a < b ? b : a;
      a = (B[o + 1] - oy) * iy; b = (B[o + 4] - oy) * iy;
      if (a > b) { const c = a; a = b; b = c; } if (a > t0) t0 = a; if (b < t1) t1 = b;
      a = (B[o + 2] - oz) * iz; b = (B[o + 5] - oz) * iz;
      if (a > b) { const c = a; a = b; b = c; } if (a > t0) t0 = a; if (b < t1) t1 = b;
      if (t1 < t0 || t1 < 0 || t0 > hitT) continue;
      const l = L[id * 2], r = L[id * 2 + 1];
      if (l >= 0) { stack[sp++] = r; stack[sp++] = l; continue; }
      for (let i = -l - 1, e = i + r; i < e; i++) {
        const q = i * 9, e1x = T[q + 3], e1y = T[q + 4], e1z = T[q + 5], e2x = T[q + 6], e2y = T[q + 7], e2z = T[q + 8];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-10 && det < 1e-10) continue;
        const inv = 1 / det, sx = ox - T[q], sy = oy - T[q + 1], sz = oz - T[q + 2];
        const u = (sx * px + sy * py + sz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t <= 0 || t >= hitT) continue;
        const op = A[i * ATTR + 6];
        if (op < 1 && rnd() > op) continue;
        hitT = t; hitI = i; hitBack = det < 0;
        if (any) return true;
      }
    }
    return hitI >= 0;
  }

  function cellOf(x, y, z) {
    const i = Math.floor((x - grid.o[0]) / grid.c), j = Math.floor((y - grid.o[1]) / grid.c), k = Math.floor((z - grid.o[2]) / grid.c);
    if (i < 0 || j < 0 || k < 0 || i >= grid.d[0] || j >= grid.d[1] || k >= grid.d[2]) return -1;
    return (k * grid.d[1] + j) * grid.d[0] + i;
  }

  const acc = [0, 0, 0];
  function direct(x, y, z, nx, ny, nz, mask, samples) {
    acc[0] = acc[1] = acc[2] = 0;
    const c = cellOf(x, y, z);
    if (c < 0) return;
    for (let g = grid.start[c], e = grid.start[c + 1]; g < e; g++) {
      const o = grid.items[g] * LIGHT, lm = lights[o + 16];
      if (lm && !(lm & mask)) continue;
      let dx = lights[o] - x, dy = lights[o + 1] - y, dz = lights[o + 2] - z;
      const range = lights[o + 11], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > range * range || d2 < 1e-6) continue;
      const d = Math.sqrt(d2); dx /= d; dy /= d; dz /= d;
      const wrap = lights[o + 15];
      let ndl = (nx * dx + ny * dy + nz * dz + wrap) / (1 + wrap);
      if (ndl <= 0) continue;
      let k = 1;
      const co = lights[o + 9];
      if (co > -1.5) {
        const cs = -(dx * lights[o + 3] + dy * lights[o + 4] + dz * lights[o + 5]);
        if (lights[o + 18] === 1) k = Math.max(0, cs); // Lambertian emitter
        else { const t = Math.min(1, Math.max(0, (cs - co) / (lights[o + 10] - co))); k = t * t * (3 - 2 * t); }
        if (k <= 0) continue;
      }
      const reach = lights[o + 17], r = d / reach, soft = lights[o + 14];
      const fall = (1 - soft) / (r * r + 0.02) + soft / (r + 0.15) * 1.15;
      const w = d / range, win = (1 - w * w * w * w);
      k *= ndl * Math.min(fall, 12) * win * win;
      if (k * (lights[o + 6] + lights[o + 7] + lights[o + 8]) < 2e-3) continue;
      if (lights[o + 16]) {
        const rad = lights[o + 12], m = rad > 0 ? samples : 1;
        let vis = 0;
        for (let s = 0; s < m; s++) {
          let ex = lights[o] - x, ey = lights[o + 1] - y, ez = lights[o + 2] - z;
          if (m > 1) { ex += (rnd() - 0.5) * 2 * rad; ey += (rnd() - 0.5) * 2 * rad; ez += (rnd() - 0.5) * 2 * rad; }
          const l = Math.sqrt(ex * ex + ey * ey + ez * ez);
          if (!trace(x, y, z, ex / l, ey / l, ez / l, l - 0.05, true)) vis++;
        }
        if (!vis) continue;
        k *= vis / m;
      }
      acc[0] += lights[o + 6] * k; acc[1] += lights[o + 7] * k; acc[2] += lights[o + 8] * k;
    }
  }

  // Bounce cache: outgoing radiance per voxel and dominant axis.
  const V = S.vox;
  const voxAt = (x, y, z, nx, ny, nz) => {
    const i = Math.floor((x - V.o[0]) / V.c), j = Math.floor((y - V.o[1]) / V.c), k = Math.floor((z - V.o[2]) / V.c);
    if (i < 0 || j < 0 || k < 0 || i >= V.d[0] || j >= V.d[1] || k >= V.d[2]) return -1;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const f = ax > ay && ax > az ? (nx > 0 ? 0 : 1) : ay > az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
    return (((k * V.d[1] + j) * V.d[0] + i) * 6 + f) * 4;
  };

  /** points: x y z nx ny nz mask bias (8 floats). */
  function runDirect(P, out, from, to) {
    for (let i = from; i < to; i++) {
      const o = i * 8; seed = i * 7919 + 13;
      const b = P[o + 7];
      direct(P[o] + P[o + 3] * b, P[o + 1] + P[o + 4] * b, P[o + 2] + P[o + 5] * b, P[o + 3], P[o + 4], P[o + 5], P[o + 6], S.shadowSamples);
      out[i * 4] = acc[0]; out[i * 4 + 1] = acc[1]; out[i * 4 + 2] = acc[2];
    }
  }

  function runGather(P, out, from, to) {
    const R = S.rays, side = Math.ceil(Math.sqrt(R)), far = Math.max(S.aoRadius * 4, 16), ground = S.ground;
    for (let i = from; i < to; i++) {
      const o = i * 8; seed = i * 104729 + 7;
      const nx = P[o + 3], ny = P[o + 4], nz = P[o + 5], b = P[o + 7];
      const x = P[o] + nx * b, y = P[o + 1] + ny * b, z = P[o + 2] + nz * b;
      // Duff et al. orthonormal basis
      const sg = nz >= 0 ? 1 : -1, aa = -1 / (sg + nz), bb = nx * ny * aa;
      const tx = 1 + sg * nx * nx * aa, ty = sg * bb, tz = -sg * nx, bx = bb, by = sg + ny * ny * aa, bz = -ny;
      let vis = 0, back = 0, r = 0, g = 0, bl = 0;
      const rot = rnd();
      for (let s = 0; s < R; s++) {
        const u1 = ((s % side) + rnd()) / side, u2 = (Math.floor(s / side) + rnd()) / side;
        const rr = Math.sqrt(u1), ph = (u2 + rot) * 6.2831853, lx = rr * Math.cos(ph), ly = rr * Math.sin(ph), lz = Math.sqrt(1 - u1);
        const dx = tx * lx + bx * ly + nx * lz, dy = ty * lx + by * ly + ny * lz, dz = tz * lx + bz * ly + nz * lz;
        let tmax = far, gnd = false;
        if (ground !== null && dy < -1e-4 && y > ground) { const t = (ground - y) / dy; if (t < tmax) { tmax = t; gnd = true; } }
        if (trace(x, y, z, dx, dy, dz, tmax, false)) {
          const a = hitI * ATTR;
          if (hitBack && A[a + 7] === 0) { back++; continue; }
          // Distant occluders fade out; some light always bounces back in.
          // Fine self-occlusion only; render owns the large scale.
          const f = Math.min(1, hitT / (S.aoRadius * 1.5));
          vis += 0.05 + 0.95 * f * f;
          r += A[a + 3] * S.spill; g += A[a + 4] * S.spill; bl += A[a + 5] * S.spill;
          if (V) {
            const q = hitI * 9;
            let hx = T[q + 4] * T[q + 8] - T[q + 5] * T[q + 7], hy = T[q + 5] * T[q + 6] - T[q + 3] * T[q + 8], hz = T[q + 3] * T[q + 7] - T[q + 4] * T[q + 6];
            if (hitBack) { hx = -hx; hy = -hy; hz = -hz; }
            const v = voxAt(x + dx * hitT, y + dy * hitT, z + dz * hitT, hx, hy, hz);
            if (v >= 0) { r += V.data[v] * S.bounce; g += V.data[v + 1] * S.bounce; bl += V.data[v + 2] * S.bounce; }
          }
        } else if (gnd) { const f = Math.min(1, tmax / S.aoRadius); vis += 0.5 + 0.5 * f; }
        else vis += 1;
      }
      // A cosine-weighted mean of radiance times pi is irradiance.
      const k = Math.PI / R;
      out[i * 4] += r * k; out[i * 4 + 1] += g * k; out[i * 4 + 2] += bl * k;
      const valid = R - back;
      out[i * 4 + 3] = back > R * 0.4 ? -1 : Math.min(1, vis / Math.max(1, valid) + 0);
      if (back > 0 && out[i * 4 + 3] >= 0) { const c = R / valid; out[i * 4] += r * k * (c - 1); out[i * 4 + 1] += g * k * (c - 1); out[i * 4 + 2] += bl * k * (c - 1); }
    }
  }
  return { runDirect, runGather, voxAt };
}

if (parentPort && workerData?.tracer) {
  const { S, P, out, next, total, chunk, phase } = workerData, t = makeTracer(S);
  for (;;) {
    const from = Atomics.add(next, 0, chunk);
    if (from >= total) break;
    (phase ? t.runGather : t.runDirect)(P, out, from, Math.min(total, from + chunk));
  }
  parentPort.postMessage(1);
}
