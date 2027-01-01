// Bakes LOD0 relief into a normal and occlusion atlas for the large planar faces of coarser LODs.
import { deflateSync } from 'node:zlib';
import type { Geo } from './mesh';

interface Patch { f: Geo['faces'][number]; o: number[]; u: number[]; v: number[]; n: number[]; x0: number; y0: number; w: number; h: number; pw: number; ph: number; px: number; py: number; depth: Float32Array }

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function png(w: number, h: number, rgb: Uint8Array): Uint8Array {
  const chunk = (t: string, d: Uint8Array) => {
    const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'ascii'); b.set(d, 8);
    let c = 0xffffffff; for (let i = 4; i < 8 + d.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
    b.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + d.length); return b;
  };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 1; for (let i = 0; i < w * 3; i++) raw[y * (w * 3 + 1) + 1 + i] = (rgb[y * w * 3 + i] - (i >= 3 ? rgb[y * w * 3 + i - 3] : 0)) & 255; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())]);
}

/** Tangent frame shared with the shader. */
export function frame(n: number[]): [number[], number[]] {
  let t: number[];
  if (Math.abs(n[1]) > 0.98) t = [1, 0, 0]; else { const l = Math.hypot(n[2], n[0]); t = [n[2] / l, 0, -n[0] / l]; }
  return [t, [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]];
}
const dot = (a: number[], x: number, y: number, z: number) => a[0] * x + a[1] * y + a[2] * z;

/** Returns per-vertex atlas UVs (0 = none) and the atlas PNG. */
export function bakeRelief(g: Geo, hi: ArrayLike<number>, texel: number, maxSize = 2048): { uv: Uint16Array; png: Uint8Array } | null {
  const patches: Patch[] = [];
  for (const f of g.faces) {
    if (f.clear) continue;
    const n = g.nrm.slice(f.v0 * 3, f.v0 * 3 + 3), o = g.pos.slice(f.v0 * 3, f.v0 * 3 + 3), [u, v] = frame(n);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, flat = true;
    for (let i = f.v0; i < f.v1; i++) {
      const x = g.pos[i * 3] - o[0], y = g.pos[i * 3 + 1] - o[1], z = g.pos[i * 3 + 2] - o[2];
      if (Math.abs(dot(n, x, y, z)) > 0.05) { flat = false; break; }
      const a = dot(u, x, y, z), b = dot(v, x, y, z); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
    }
    if (!flat || Math.min(x1 - x0, y1 - y0) < 1.5 || (x1 - x0) * (y1 - y0) < 16) continue;
    patches.push({ f, o, u, v, n, x0, y0, w: x1 - x0, h: y1 - y0, pw: 0, ph: 0, px: 0, py: 0, depth: new Float32Array(0) });
  }
  if (!patches.length) return null;
  const area = patches.reduce((s, p) => s + p.w * p.h, 0);
  let tx = Math.max(texel, Math.sqrt(area / (maxSize * maxSize * 0.7)));
  const W = maxSize; let H = 0;
  patches.sort((a, b) => b.h - a.h);
  for (;;) {
    let x = 0, y = 0, row = 0;
    for (const p of patches) {
      p.pw = Math.max(4, Math.min(W - 4, Math.ceil(p.w / tx))); p.ph = Math.max(4, Math.min(W - 4, Math.ceil(p.h / tx)));
      if (x + p.pw + 4 > W) { x = 0; y += row; row = 0; }
      p.px = x + 2; p.py = y + 2; x += p.pw + 4; row = Math.max(row, p.ph + 4);
    }
    H = y + row; if (H <= maxSize) break; tx *= 1.15;
  }
  H = Math.max(8, Math.ceil(H / 4) * 4);
  const FRONT = 3, BACK = 4;
  // bucket triangles on an xz grid
  const nt = hi.length / 9, G = 16, grid = new Map<number, number[]>();
  const gk = (x: number, z: number) => (x + 2048) * 4096 + z + 2048;
  for (let t = 0; t < nt; t++) {
    const s = t * 9, ax = Math.floor(Math.min(hi[s], hi[s + 3], hi[s + 6]) / G), bx = Math.floor(Math.max(hi[s], hi[s + 3], hi[s + 6]) / G);
    const az = Math.floor(Math.min(hi[s + 2], hi[s + 5], hi[s + 8]) / G), bz = Math.floor(Math.max(hi[s + 2], hi[s + 5], hi[s + 8]) / G);
    for (let i = ax; i <= bx; i++) for (let j = az; j <= bz; j++) { const k = gk(i, j), l = grid.get(k); if (l) l.push(t); else grid.set(k, [t]); }
  }
  const img = new Uint8Array(W * H * 3); for (let i = 0; i < W * H; i++) { img[i * 3] = 128; img[i * 3 + 1] = 128; img[i * 3 + 2] = 255; }
  const uv = new Uint16Array(g.slot.length * 2), seen = new Int32Array(nt).fill(-1);
  let used = 0;
  patches.forEach((p, pi) => {
    const { pw, ph } = p, D = (p.depth = new Float32Array(pw * ph).fill(-BACK));
    let lx = Infinity, hx = -Infinity, lz = Infinity, hz = -Infinity;
    for (const a of [p.x0, p.x0 + p.w]) for (const b of [p.y0, p.y0 + p.h]) for (const c of [-BACK, FRONT]) {
      const X = p.o[0] + p.u[0] * a + p.v[0] * b + p.n[0] * c, Z = p.o[2] + p.u[2] * a + p.v[2] * b + p.n[2] * c;
      lx = Math.min(lx, X); hx = Math.max(hx, X); lz = Math.min(lz, Z); hz = Math.max(hz, Z);
    }
    const q = new Float64Array(9); let any = false;
    for (let i = Math.floor(lx / G); i <= Math.floor(hx / G); i++) for (let j = Math.floor(lz / G); j <= Math.floor(hz / G); j++) for (const t of grid.get(gk(i, j)) ?? []) {
      if (seen[t] === pi) continue; seen[t] = pi;
      for (let k = 0; k < 3; k++) {
        const x = hi[t * 9 + k * 3] - p.o[0], y = hi[t * 9 + k * 3 + 1] - p.o[1], z = hi[t * 9 + k * 3 + 2] - p.o[2];
        q[k * 3] = ((dot(p.u, x, y, z) - p.x0) / p.w) * pw; q[k * 3 + 1] = ((dot(p.v, x, y, z) - p.y0) / p.h) * ph; q[k * 3 + 2] = dot(p.n, x, y, z);
      }
      if (Math.max(q[2], q[5], q[8]) < -BACK || Math.min(q[2], q[5], q[8]) > FRONT) continue;
      const minx = Math.min(q[0], q[3], q[6]), maxx = Math.max(q[0], q[3], q[6]), miny = Math.min(q[1], q[4], q[7]), maxy = Math.max(q[1], q[4], q[7]);
      if (maxx < 0 || maxy < 0 || minx > pw || miny > ph) continue;
      const ar = (q[3] - q[0]) * (q[7] - q[1]) - (q[6] - q[0]) * (q[4] - q[1]);
      if (Math.abs(ar) < 1e-6) continue;
      any = true;
      // keep thin features: grow sub-texel triangles to one texel
      const grow = (e0: number, e1: number) => (e1 - e0 < 1 ? (1 - (e1 - e0)) / 2 : 0), gx = grow(minx, maxx), gy = grow(miny, maxy);
      const X0 = Math.max(0, Math.floor(minx - gx)), X1 = Math.min(pw - 1, Math.floor(maxx + gx)), Y0 = Math.max(0, Math.floor(miny - gy)), Y1 = Math.min(ph - 1, Math.floor(maxy + gy));
      const zmax = Math.min(FRONT, Math.max(q[2], q[5], q[8]));
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        let z: number;
        if (gx || gy) { if (x + 0.5 < minx - gx || x + 0.5 > maxx + gx || y + 0.5 < miny - gy || y + 0.5 > maxy + gy) continue; z = zmax; }
        else {
          const cx = x + 0.5 - q[0], cy = y + 0.5 - q[1];
          const b1 = (cx * (q[7] - q[1]) - (q[6] - q[0]) * cy) / ar, b2 = ((q[3] - q[0]) * cy - cx * (q[4] - q[1])) / ar;
          if (b1 < 0 || b2 < 0 || b1 + b2 > 1) continue;
          z = q[2] + (q[5] - q[2]) * b1 + (q[8] - q[2]) * b2;
        }
        if (z <= FRONT && z > D[y * pw + x]) D[y * pw + x] = z;
      }
    }
    if (!any) return;
    let lo = Infinity, top = -Infinity, cover = 0;
    for (const z of D) if (z > -BACK) { cover++; lo = Math.min(lo, z); top = Math.max(top, z); }
    if (cover < D.length * 0.3 || top - lo < 0.08) return;
    const sorted = D.filter((z) => z > -BACK).sort(), med = sorted[sorted.length >> 1];
    if (sorted[Math.floor(sorted.length * 0.97)] - sorted[Math.floor(sorted.length * 0.03)] < 0.08) return;
    for (let i = 0; i < D.length; i++) if (D[i] <= -BACK) D[i] = med;
    used++;
    const at = (x: number, y: number) => D[Math.min(ph - 1, Math.max(0, y)) * pw + Math.min(pw - 1, Math.max(0, x))];
    const sx = p.w / pw, sy = p.h / ph, rad = Math.max(2, Math.round(1.5 / sx));
    for (let y = -2; y < ph + 2; y++) for (let x = -2; x < pw + 2; x++) {
      const c = at(x, y);
      const cl = (v: number) => Math.max(-0.6, Math.min(0.6, v));
      const dx = (cl(at(x + 1, y) - c) - cl(at(x - 1, y) - c)) / (2 * Math.max(sx, 0.25)), dy = (cl(at(x, y + 1) - c) - cl(at(x, y - 1) - c)) / (2 * Math.max(sy, 0.25));
      const l = Math.hypot(dx, dy, 1);
      let occ = 0;
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785398, ca = Math.cos(a), sa = Math.sin(a); let m = 0;
        for (let r = 1; r <= rad; r += Math.max(1, rad >> 2)) { const dz = at(Math.round(x + ca * r), Math.round(y + sa * r)) - c; if (dz > 0) m = Math.max(m, dz / Math.hypot(dz, r * sx)); }
        occ += m / 8;
      }
      const o = ((p.py + y) * W + p.px + x) * 3;
      const qz = (v: number, s: number) => Math.min(255, Math.max(0, Math.round(v / s) * s));
      img[o] = qz(128 - (dx / l) * 120, 16); img[o + 1] = qz(128 - (dy / l) * 120, 16); img[o + 2] = qz(255 * Math.max(0.25, 1 - occ * 1.1), 15);
    }
    for (let i = p.f.v0; i < p.f.v1; i++) {
      const x = g.pos[i * 3] - p.o[0], y = g.pos[i * 3 + 1] - p.o[1], z = g.pos[i * 3 + 2] - p.o[2];
      uv[i * 2] = Math.max(1, Math.round(((p.px + ((dot(p.u, x, y, z) - p.x0) / p.w) * pw) / W) * 65535));
      uv[i * 2 + 1] = Math.round(((p.py + ((dot(p.v, x, y, z) - p.y0) / p.h) * ph) / H) * 65535);
    }
  });
  return used ? { uv, png: png(W, H, img) } : null;
}
