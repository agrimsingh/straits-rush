/**
 * Repairs coarse levels where decimation let the scalp or an inner garment poke through a cloth head covering.
 * Inner vertices that lie near an outer surface are moved just inside it.
 */
import { MAT, type CharMesh } from '../../../src/characters/shared/format';

type V = [number, number, number];

function hit(o: V, d: V, P: Float32Array, a: number, b: number, c: number) {
  const ax = P[a * 3]!, ay = P[a * 3 + 1]!, az = P[a * 3 + 2]!;
  const e1x = P[b * 3]! - ax, e1y = P[b * 3 + 1]! - ay, e1z = P[b * 3 + 2]! - az, e2x = P[c * 3]! - ax, e2y = P[c * 3 + 1]! - ay, e2z = P[c * 3 + 2]! - az;
  const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return -1;
  const tx = o[0] - ax, ty = o[1] - ay, tz = o[2] - az, u = (tx * px + ty * py + tz * pz) / det;
  if (u < -0.02 || u > 1.02) return -1;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
  if (v < -0.02 || u + v > 1.02) return -1;
  return (e2x * qx + e2y * qy + e2z * qz) / det;
}

/** Connected pieces, welding split vertices. */
function islands(m: CharMesh) {
  const id = new Int32Array(m.count).map((_, i) => i), find = (i: number): number => { while (id[i] !== i) i = id[i] = id[id[i]!]!; return i; };
  const seen = new Map<string, number>();
  for (let i = 0; i < m.count; i++) {
    const k = `${Math.round(m.position[i * 3]! * 2000)},${Math.round(m.position[i * 3 + 1]! * 2000)},${Math.round(m.position[i * 3 + 2]! * 2000)},${m.info[i * 4]}`;
    const j = seen.get(k); if (j === undefined) seen.set(k, i); else id[find(i)] = find(j);
  }
  for (let i = 0; i < m.index.length; i += 3) { const a = find(m.index[i]!); id[find(m.index[i + 1]!)] = a; id[find(m.index[i + 2]!)] = a; }
  return id.map((_, i) => find(i));
}

export function tuck(m: CharMesh, gap: number): number {
  const P = m.position, I = m.index, isl = islands(m), mat = (i: number) => m.info[i * 4]!;
  // A cloth island reaching the crown is a head covering. Hair cards are see-through, so they are left alone.
  const cover = new Set<number>();
  for (let i = 0; i < m.count; i++) if (mat(i) === MAT.cloth && P[i * 3 + 1]! > 1.66) cover.add(isl[i]!);
  const outer: number[] = [];
  for (let i = 0; i < I.length; i += 3) if (cover.has(isl[I[i]!]!)) outer.push(i);
  if (!outer.length) return 0;
  const inner = (i: number) => {
    const y = P[i * 3 + 1]!;
    return !cover.has(isl[i]!) && y > 1.25 && (mat(i) === MAT.skin || (mat(i) === MAT.cloth && y < 1.5));
  };
  const centre = (y: number): V => (y > 1.5 ? [0, 1.59, 0.01] : [0, Math.min(y, 1.3), 0.01]);
  const reach = gap * 4;
  let moved = 0;
  // Inner vertices go behind the covering.
  for (let i = 0; i < m.count; i++) {
    if (!inner(i)) continue;
    const o = centre(P[i * 3 + 1]!), d: V = [P[i * 3]! - o[0], P[i * 3 + 1]! - o[1], P[i * 3 + 2]! - o[2]], r = Math.hypot(...d);
    if (r < 1e-4) continue;
    d[0] /= r; d[1] /= r; d[2] /= r;
    let best = Infinity;
    for (const t of outer) { const s = hit(o, d, P, I[t]!, I[t + 1]!, I[t + 2]!); if (s > r - reach && s < r + gap && s < best) best = s; }
    if (best === Infinity) continue;
    const k = best - gap;
    P[i * 3] = o[0] + d[0] * k; P[i * 3 + 1] = o[1] + d[1] * k; P[i * 3 + 2] = o[2] + d[2] * k;
    moved++;
  }
  // Where a long inner edge still crosses, sink the corners of that triangle.
  const tris: number[] = [];
  for (let t = 0; t < I.length; t += 3) if (inner(I[t]!) && inner(I[t + 1]!) && inner(I[t + 2]!)) tris.push(t);
  const sink = new Float32Array(m.count);
  for (const t of tris) {
    const a = I[t]!, b = I[t + 1]!, c = I[t + 2]!;
    for (const [u, v] of [[1 / 3, 1 / 3], [0.5, 0.5], [0.5, 0], [0, 0.5]] as const) {
      const w = 1 - u - v, q: V = [0, 1, 2].map((j) => P[a * 3 + j]! * u + P[b * 3 + j]! * v + P[c * 3 + j]! * w) as V;
      const o = centre(q[1]), d: V = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], r = Math.hypot(...d);
      d[0] /= r; d[1] /= r; d[2] /= r;
      let best = Infinity;
      for (const e of outer) { const s = hit(o, d, P, I[e]!, I[e + 1]!, I[e + 2]!); if (s > r - reach && s < r + gap * 0.6 && s < best) best = s; }
      if (best === Infinity) continue;
      for (const i of [a, b, c]) sink[i] = Math.max(sink[i]!, r - best + gap * 0.6);
    }
  }
  const byKey = new Map<string, number>(), key = (i: number) => `${Math.round(P[i * 3]! * 2000)},${Math.round(P[i * 3 + 1]! * 2000)},${Math.round(P[i * 3 + 2]! * 2000)}`;
  for (let i = 0; i < m.count; i++) if (sink[i]! > 0) byKey.set(key(i), Math.max(byKey.get(key(i)) ?? 0, sink[i]!));
  for (let i = 0; i < m.count; i++) {
    const s = inner(i) ? byKey.get(key(i)) : 0;
    if (!s) continue;
    const o = centre(P[i * 3 + 1]!), d = [P[i * 3]! - o[0], P[i * 3 + 1]! - o[1], P[i * 3 + 2]! - o[2]], r = Math.hypot(...d);
    for (let j = 0; j < 3; j++) P[i * 3 + j] = o[j]! + (d[j]! * (r - s)) / r;
    moved++;
  }
  return moved;
}
