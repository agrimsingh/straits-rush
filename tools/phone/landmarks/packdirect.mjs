// Encodes directly carried geometry for src/phone/landmarks/direct.ts.
import fs from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { carve } from './carve.mjs';

const DV = 17;
const u8 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const enc = (a, n, st, mode = 'ATTRIBUTES') => Buffer.from(MeshoptEncoder.encodeGltfBuffer(u8(a), n, st, mode, 0));
/** Colours up to 8 in eight bits. */
const col = (v) => Math.round(255 * Math.sqrt(Math.min(8, Math.max(0, v)) / 8));

/** Splits into spatial cells so off-screen parts are culled. */
export function packDirect(file, push, cell = 70, C = null) {
  const b = fs.readFileSync(file), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  const [n, ni] = new Uint32Array(ab, 0, 2);
  let V = new Float32Array(ab, 8, n * DV), I = new Uint32Array(ab, 8 + n * DV * 4, ni);
  if (C) ({ V, I } = carved(V, I, C));
  const cells = new Map();
  for (let t = 0; t < ni; t += 3) {
    const o = I[t] * DV, k = Math.floor(V[o] / cell) + ',' + Math.floor(V[o + 2] / cell);
    let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(I[t], I[t + 1], I[t + 2]);
  }
  // Merge small cells into neighbours.
  const groups = [];
  for (const k of [...cells.keys()].sort()) {
    const l = cells.get(k), g = groups[groups.length - 1];
    if (g && g.length + l.length < 150000) for (const i of l) g.push(i); else groups.push(l);
  }
  return groups.map((g) => {
    const map = new Map(), idx = new Uint32Array(g.length), src = [];
    g.forEach((i, k) => { let j = map.get(i); if (j === undefined) { j = src.length; map.set(i, j); src.push(i); } idx[k] = j; });
    const [remap] = MeshoptEncoder.reorderMesh(idx, true, true), m = src.length;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const i of src) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], V[i * DV + k]); max[k] = Math.max(max[k], V[i * DV + k]); }
    const size = max.map((v, k) => Math.max(v - min[k], 0.01));
    const P = new Uint16Array(m * 4), T = new Float32Array(m * 4), N = new Int8Array(m * 4), C = new Uint8Array(m * 8);
    src.forEach((i, s) => {
      const o = i * DV, j = remap[s];
      for (let k = 0; k < 3; k++) { P[j * 4 + k] = Math.round(((V[o + k] - min[k]) / size[k]) * 65535); N[j * 4 + k] = Math.round(Math.max(-1, Math.min(1, V[o + 3 + k])) * 127); C[j * 8 + k] = col(V[o + 8 + k]); C[j * 8 + 4 + k] = col(V[o + 11 + k]); }
      P[j * 4 + 3] = V[o + 14];
      const q = (v) => Math.round(v * 4096) / 4096;
      T[j * 4] = q(V[o + 6]); T[j * 4 + 1] = q(V[o + 7]); T[j * 4 + 2] = q(V[o + 15]); T[j * 4 + 3] = q(V[o + 16]);
    });
    return { min, size, verts: m, indices: idx.length, p: push(enc(P, m, 8)), t: push(enc(T, m, 16)), n: push(enc(N, m, 4)), c: push(enc(C, m, 8)), i: push(enc(idx, idx.length, 4, 'TRIANGLES')) };
  });
}

/** Keeps frontage geometry out of the driving corridor. */
function carved(V, I, C) {
  const vs = Array.from({ length: V.length / DV }, (_, i) => [...V.subarray(i * DV, i * DV + DV), i]);
  const tris = [];
  for (let t = 0; t < I.length; t += 3) tris.push([vs[I[t]], vs[I[t + 1]], vs[I[t + 2]], I[t]]);
  // Wind every face toward its normal, since relighting flips normals of back faces.
  for (const t of tris) {
    const [a, b, c] = t, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    if ((u[1] * v[2] - u[2] * v[1]) * a[3] + (u[2] * v[0] - u[0] * v[2]) * a[4] + (u[0] * v[1] - u[1] * v[0]) * a[5] < 0) { t[1] = c; t[2] = b; }
  }
  const r = carve(tris, C);
  if (r.cut || r.sunk) console.log('  front carved', r.cut, 'sunk', r.sunk);
  const out = Array.from(V), idx = new Uint32Array(r.tris.length * 3);
  r.tris.forEach((t, k) => {
    for (let c = 0; c < 3; c++) {
      const v = t[c];
      if (v === vs[v[DV]]) { idx[k * 3 + c] = v[DV]; continue; }
      idx[k * 3 + c] = out.length / DV;
      for (let j = 0; j < DV; j++) out.push(j >= 14 ? V[t[3] * DV + j] : v[j]);
    }
  });
  return { V: Float32Array.from(out), I: idx };
}
