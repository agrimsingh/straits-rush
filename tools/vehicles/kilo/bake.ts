/**
 * Bake Kilo's three LODs with ray-cast ambient occlusion into one meshopt-packed file.
 *   npm run headless -- tools/vehicles/kilo/bake.ts   (or node tools/vehicles/kilo/run.mjs beside a dev server)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer';
import { CBYTES, MAGIC, PACK, QDEC, QPOS, VBYTES, VERSION, fromBuilder, type KiloMesh, type PackLod } from '../../../src/vehicles/racers/kilo/mesh';
import { BONES, BUDGET, SIG, buildKilo } from '../../../src/vehicles/racers/kilo/model';
import { SKELETON } from '../../../src/vehicles/core/fit';
import { kiloExtras } from '../../../src/vehicles/racers/kilo/layout';

/** Group bones into bodies that move together; occlusion between groups is softened. */
function groups(fine = false): number[] {
  const parent = new Map<string, string | null>([...SKELETON.map((b) => [b.name, b.parent] as [string, string | null]), ...kiloExtras().map((e) => [e.name, e.parent as string] as [string, string])]);
  const key = (n: string): string => {
    if (fine && /^(spine|chest|clavicle|hand|neck)/.test(n)) return n;
    if (/^(root|hips|drum)$/.test(n)) return n;
    if (/^(spine|chest|clavicle)/.test(n)) return 'torso';
    if (/^(neck|head|ant)/.test(n)) return 'head';
    if (/^pauldron/.test(n)) return n;
    if (/^(upperArm|foreArm|thigh|shin|foot)/.test(n)) return n;
    if (/^hand/.test(n)) return n.replace('hand', 'foreArm');
    return key(parent.get(n)!);
  };
  const ids = new Map<string, number>();
  return BONES.map((b) => { const k = key(b); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k)!; });
}

class BVH {
  tri: Float32Array; grp: Uint8Array; box: Float32Array; node: Int32Array; n = 0;
  constructor(m: KiloMesh, G: number[]) {
    const nt = m.idx.length / 3;
    const T = new Float32Array(nt * 9), C = new Float32Array(nt * 3);
    for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const v = m.pos[m.idx[i * 3 + k] * 3 + a]; T[i * 9 + k * 3 + a] = v; C[i * 3 + a] += v / 3; }
    const order = Array.from({ length: nt }, (_, i) => i);
    this.box = new Float32Array(nt * 12); this.node = new Int32Array(nt * 4);
    const build = (s: number, e: number): number => {
      const id = this.n++, b = id * 6;
      this.box.set([1e9, 1e9, 1e9, -1e9, -1e9, -1e9], b);
      for (let i = s; i < e; i++) for (let k = 0; k < 9; k++) { const v = T[order[i] * 9 + k], a = k % 3; if (v < this.box[b + a]) this.box[b + a] = v; if (v > this.box[b + 3 + a]) this.box[b + 3 + a] = v; }
      if (e - s <= 4) { this.node[id * 2] = -s - 1; this.node[id * 2 + 1] = e; return id; }
      const ext = [0, 1, 2].map((a) => this.box[b + 3 + a] - this.box[b + a]); const a = ext.indexOf(Math.max(...ext));
      const sub = order.slice(s, e).sort((i, j) => C[i * 3 + a] - C[j * 3 + a]);
      for (let i = s; i < e; i++) order[i] = sub[i - s];
      const mid = (s + e) >> 1;
      build(s, mid); this.node[id * 2] = build(mid, e); this.node[id * 2 + 1] = 0;
      return id;
    };
    build(0, nt);
    this.tri = new Float32Array(nt * 9); this.grp = new Uint8Array(nt);
    order.forEach((o, i) => {
      for (let k = 0; k < 9; k++) this.tri[i * 9 + k] = k < 3 ? T[o * 9 + k] : T[o * 9 + k] - T[o * 9 + (k % 3)];
      this.grp[i] = G[m.skin[m.idx[o * 3] * 4]];
    });
  }
  hitGroup = 0;
  private stack = new Int32Array(64);
  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, only: number, skip: number): number {
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9), B = this.box, N = this.node, T = this.tri, S = this.stack;
    let sp = 0, best = max; S[sp++] = 0; this.hitGroup = -1;
    while (sp) {
      const id = S[--sp], b = id * 6;
      let t0 = (B[b] - ox) * ix, t1 = (B[b + 3] - ox) * ix, lo = Math.min(t0, t1), hi = Math.max(t0, t1);
      t0 = (B[b + 1] - oy) * iy; t1 = (B[b + 4] - oy) * iy; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
      t0 = (B[b + 2] - oz) * iz; t1 = (B[b + 5] - oz) * iz; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
      if (hi < Math.max(lo, 0) || lo > best) continue;
      const c = N[id * 2];
      if (c >= 0) { S[sp++] = id + 1; S[sp++] = c; continue; }
      for (let i = -c - 1; i < N[id * 2 + 1]; i++) {
        const g = this.grp[i]; if (g === skip || (only >= 0 && g !== only)) continue;
        const o = i * 9, ax = T[o + 3], ay = T[o + 4], az = T[o + 5], bx = T[o + 6], by = T[o + 7], bz = T[o + 8];
        const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz;
        if (Math.abs(det) < 1e-14) continue;
        const inv = 1 / det, sx = ox - T[o], sy = oy - T[o + 1], sz = oz - T[o + 2], u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const t = (bx * qx + by * qy + bz * qz) * inv;
        if (t > 0 && t < best) { best = t; this.hitGroup = g; }
      }
    }
    return best;
  }
}

function bakeAO(m: KiloMesh, bvh: BVH, G: number[], rays = 48) {
  const dirs: number[][] = [];
  for (let i = 0; i < rays; i++) { const r = Math.sqrt((i + 0.5) / rays), a = i * 2.39996; dirs.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]); }
  const cache = new Map<string, number>(), R = 0.22;
  for (let i = 0; i < m.pos.length / 3; i++) {
    const p = m.pos.subarray(i * 3, i * 3 + 3), n = m.nrm.subarray(i * 3, i * 3 + 3), g = G[m.skin[i * 4]];
    const key = `${(p[0] * 400) | 0},${(p[1] * 400) | 0},${(p[2] * 400) | 0},${(n[0] * 6) | 0},${(n[1] * 6) | 0},${(n[2] * 6) | 0},${g}`;
    let ao = cache.get(key);
    if (ao === undefined) {
      const spins = BONES[m.skin[i * 4]] === 'drum';
      let tx = Math.abs(n[0]) < 0.8 ? 0 : -n[2], ty = Math.abs(n[0]) < 0.8 ? n[2] : 0, tz = Math.abs(n[0]) < 0.8 ? -n[1] : n[0];
      const l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l;
      const bx = n[1] * tz - n[2] * ty, by = n[2] * tx - n[0] * tz, bz = n[0] * ty - n[1] * tx;
      const ox = p[0] + n[0] * 0.0025, oy = p[1] + n[1] * 0.0025, oz = p[2] + n[2] * 0.0025;
      let occ = 0, inside = 0;
      for (const [a, b, c] of dirs) {
        const dx = a * tx + b * bx + c * n[0], dy = a * ty + b * by + c * n[1], dz = a * tz + b * bz + c * n[2];
        const t = bvh.cast(ox, oy, oz, dx, dy, dz, R, spins ? g : -1, -1);
        if (bvh.hitGroup >= 0) { if (t < 0.001) inside++; occ += (1 - (t / R) ** 2) * (bvh.hitGroup === g ? 1 : 0.7); }
        else if (dy < 0 && oy < 0.6) occ += 0.25 * Math.max(0, 1 - (oy - 0.3) / 0.3);
      }
      ao = Math.max(0.12, 1 - occ / rays);
      if (inside > rays * 0.7) ao = 0.4;
      cache.set(key, ao);
    }
    m.col[i * 4 + 3] = Math.round(Math.pow(ao, 1.15) * m.col[i * 4 + 3]);
  }
}

/** Drop triangles sealed inside other parts of the same rigid body. */
function cullHidden(m: KiloMesh, bvh: BVH, G: number[]) {
  const keep: number[] = [], P = m.pos;
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t] * 3, m.idx[t + 1] * 3, m.idx[t + 2] * 3];
    const g = G[m.skin[m.idx[t] * 4]];
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]); n = n.map((x) => x / l);
    let seen = BONES[m.skin[m.idx[t] * 4]].startsWith('ram') || m.skin[m.idx[t] * 4 + 3] > 0;
    const N = 2 * (Math.ceil(Math.sqrt(Math.max(Math.hypot(u[0], u[1], u[2]), Math.hypot(v[0], v[1], v[2])) / 0.012)) + 1);
    const ws: number[][] = [];
    for (let i = 0; i <= N && !seen; i++) for (let j = 0; i + j <= N; j++) { const x = i / N, y = j / N; ws.push([0.02 + 0.94 * (1 - x - y), 0.02 + 0.94 * x, 0.02 + 0.94 * y]); }
    for (const w of ws) {
      if (seen) break;
      const o = [0, 1, 2].map((k) => P[a + k] * w[0] + P[b + k] * w[1] + P[c + k] * w[2] + n[k] * 0.0006);
      for (const d of ESCAPE) {
        const dd = [n[0] + d[0], n[1] + d[1], n[2] + d[2]], dl = Math.hypot(dd[0], dd[1], dd[2]);
        const e = dd.map((x) => x / dl); if (e[0] * n[0] + e[1] * n[1] + e[2] * n[2] < 0.1) continue;
        bvh.cast(o[0], o[1], o[2], e[0], e[1], e[2], 0.6, g, -1);
        if (bvh.hitGroup < 0) { seen = true; break; }
      }
    }
    if (seen) keep.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]);
  }
  m.idx = Uint16Array.from(keep);
}
const ESCAPE = [[0, 0, 0], ...Array.from({ length: 14 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 14, r = Math.sqrt(1 - y * y), a = i * 2.4; return [Math.cos(a) * r * 1.3, y * 1.3, Math.sin(a) * r * 1.3]; })];

function q(v: number, lim = 32767) { return Math.max(-lim, Math.min(lim, Math.round(v))); }

export default async function main(args: string[]) {
  await MeshoptEncoder.ready;
  const G = groups();
  const chunks: Uint8Array[] = [], heads: PackLod[] = [];
  let off = 0;
  for (let l = 0; l < 3; l++) {
    const b = buildKilo(l, true), m = fromBuilder(b, BONES.length);
    const t0 = Date.now();
    const bvh = new BVH(m, G);
    bakeAO(m, bvh, G, args.includes('--fast') ? 12 : 96);
    if (l === 0) { const F = groups(true); cullHidden(m, new BVH(m, F), F); }
    const idx32 = Uint32Array.from(m.idx);
    const [remap, nv] = MeshoptEncoder.reorderMesh(idx32, true, false);
    const vb = new Uint8Array(nv * VBYTES), cb = new Uint8Array(nv * CBYTES), s16 = new Int16Array(vb.buffer), s8 = new Int8Array(vb.buffer);
    for (let i = 0; i < remap.length; i++) {
      const j = remap[i]; if (j === 0xffffffff) continue;
      const o = j * 8, c = j * VBYTES;
      s16[o] = q(m.pos[i * 3] * QPOS); s16[o + 1] = q((m.pos[i * 3 + 1] - 1) * QPOS); s16[o + 2] = q(m.pos[i * 3 + 2] * QPOS);
      s16[o + 3] = q(m.dec[i * 2] * QDEC); s16[o + 4] = q(m.dec[i * 2 + 1] * QDEC);
      for (let k = 0; k < 3; k++) s8[c + 10 + k] = q(m.nrm[i * 3 + k] * 127, 127);
      vb.set([m.skin[i * 4], m.skin[i * 4 + 1], m.skin[i * 4 + 3]], c + 13);
      cb.set(m.col.subarray(i * 4, i * 4 + 4), j * 8); cb.set(m.srf.subarray(i * 4, i * 4 + 4), j * 8 + 4);
    }
    const idx = Uint16Array.from(idx32);
    const enc = [MeshoptEncoder.encodeGltfBuffer(vb, nv, VBYTES, 'ATTRIBUTES'), MeshoptEncoder.encodeGltfBuffer(cb, nv, CBYTES, 'ATTRIBUTES'),
      MeshoptEncoder.encodeGltfBuffer(new Uint8Array(idx.buffer), idx.length, 2, 'TRIANGLES')];
    heads.push({ v: nv, i: idx.length, off, vlen: enc[0].length, ilen: enc[2].length, clen: enc[1].length });
    for (const e of enc) { chunks.push(e); off += e.length; }
    if (idx.length / 3 > BUDGET[l]) throw new Error(`LOD${l} over budget: ${idx.length / 3}`);
    console.log(`LOD${l}: ${idx.length / 3} tris, ${nv} verts, ${((enc[0].length + enc[1].length + enc[2].length) / 1024).toFixed(0)} KiB, ${Date.now() - t0} ms`);
  }
  const HL = 512;
  for (const h of heads) h.off += 16 + HL;
  const json = new TextEncoder().encode(JSON.stringify(heads).padEnd(HL, ' '));
  const head = new Uint32Array([MAGIC, VERSION, SIG, HL]);
  const file = join('public/__cursor/assets', PACK);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.concat([new Uint8Array(head.buffer), json, ...chunks]));
  console.log(file);
}
