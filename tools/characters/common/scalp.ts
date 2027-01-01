/**
 * Closes holes in coarse hair and head coverings.
 * Skin on the head that lies under hair cards or a covering is copied into that piece as an opaque lining,
 * and the skin itself is sunk a little so it can't poke through. Edits the meshes in place.
 */
import { MAT, type CharMesh } from '../../../src/characters/shared/format';

export interface Tex { width: number; height: number; data: Uint8Array }
export interface Layer { mesh: CharMesh; tex: Tex; cut: number }

const C = [0, 1.6, 0.01];
const AZ = 36, EL = 18;

const texel = (t: Tex, u: number, v: number) => (Math.min(t.height - 1, Math.max(0, Math.floor(v * t.height))) * t.width + Math.min(t.width - 1, Math.max(0, Math.floor(u * t.width)))) * 4;
const cell = (x: number, y: number, z: number) => {
  const r = Math.hypot(x, y, z) || 1;
  const a = Math.min(AZ - 1, Math.floor(((Math.atan2(x, z) / Math.PI + 1) / 2) * AZ));
  const e = Math.min(EL - 1, Math.floor(((Math.asin(Math.max(-1, Math.min(1, y / r))) / Math.PI + 0.5)) * EL));
  return e * AZ + a;
};

function grow<T extends Float32Array | Int8Array | Uint8Array>(A: T, add: ArrayLike<number>): T {
  const o = new (A.constructor as new (l: number) => T)(A.length + add.length);
  o.set(A); o.set(add, A.length); return o;
}

/** A solid patch of the covering's texture near its median colour. */
function swatch(L: Layer, mat: number): [number, number] | null {
  const { mesh: m, tex: t } = L, I = m.index, cand: { u: number; v: number; l: number }[] = [];
  const solid = (u: number, v: number) => !L.cut || t.data[texel(t, u, v) + 3]! > 230;
  for (let i = 0; i < I.length; i += 3) {
    if (m.info[I[i]! * 4] !== mat || m.position[I[i]! * 3 + 1]! < 1.55) continue;
    for (const [a, b] of [[1 / 3, 1 / 3], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2], [0.45, 0.45]] as const) {
      const w = 1 - a - b;
      const u = m.uv[I[i]! * 2]! * a + m.uv[I[i + 1]! * 2]! * b + m.uv[I[i + 2]! * 2]! * w, v = m.uv[I[i]! * 2 + 1]! * a + m.uv[I[i + 1]! * 2 + 1]! * b + m.uv[I[i + 2]! * 2 + 1]! * w;
      if (!solid(u, v) || !solid(u + 0.01, v) || !solid(u - 0.01, v) || !solid(u, v + 0.01) || !solid(u, v - 0.01)) continue;
      const o = texel(t, u, v);
      cand.push({ u, v, l: t.data[o]! * 0.3 + t.data[o + 1]! * 0.6 + t.data[o + 2]! * 0.1 });
    }
  }
  if (!cand.length) return null;
  cand.sort((a, b) => a.l - b.l);
  const c = cand[Math.floor(cand.length * (mat === MAT.hair ? 0.4 : 0.5))]!;
  return [c.u, c.v];
}

/** `cover` holds the hair or covering; `guide` is a richer level of it when this one has lost too much. Returns triangles lined. */
export function lineScalp(cover: Layer, skins: CharMesh[], mat: number, sink: number, guide: Layer = cover, inset = 0): number {
  // Coverage of the sphere around the head.
  const hit = new Float32Array(AZ * EL), G = guide.mesh, GI = G.index;
  for (let i = 0; i < GI.length; i += 3) {
    const a = GI[i]!, b = GI[i + 1]!, c = GI[i + 2]!;
    if (G.info[a * 4] !== mat) continue;
    const P = G.position, n = 6;
    for (let s = 0; s <= n; s++) for (let q = 0; q <= n - s; q++) {
      const u = s / n, v = q / n, w = 1 - u - v;
      const x = P[a * 3]! * u + P[b * 3]! * v + P[c * 3]! * w - C[0]!, y = P[a * 3 + 1]! * u + P[b * 3 + 1]! * v + P[c * 3 + 1]! * w - C[1]!, z = P[a * 3 + 2]! * u + P[b * 3 + 2]! * v + P[c * 3 + 2]! * w - C[2]!;
      if (Math.hypot(x, y, z) > 0.17) continue;
      hit[cell(x, y, z)] = 1;
    }
  }
  let filled = 0; for (const h of hit) filled += h;
  if (filled < 40) return 0;
  const at = (A: Float32Array, e: number, a: number) => (e >= EL ? 1 : e < 0 ? 0 : A[e * AZ + ((a + AZ) % AZ)]!);
  // Close gaps surrounded by cover.
  let mask = hit;
  for (let pass = 0; pass < 2; pass++) {
    const nx = mask.slice();
    for (let e = 0; e < EL; e++) for (let a = 0; a < AZ; a++) {
      let k = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) k += at(mask, e + i, a + j);
      if (k >= 5) nx[e * AZ + a] = 1;
    }
    mask = nx;
  }
  // Stay a little inside the hairline.
  const inner = mask.slice();
  for (let e = 0; e < EL; e++) for (let a = 0; a < AZ; a++) if (mask[e * AZ + a]) {
    const k = at(mask, e + 1, a) + at(mask, e - 1, a) + at(mask, e, a + 1) + at(mask, e, a - 1);
    if (k < (mat === MAT.hair ? 4 : 3)) inner[e * AZ + a] = 0;
  }
  const uv = swatch(cover, mat);
  if (!uv) return 0;
  const M = cover.mesh;
  let tint = 0;
  for (let i = 0; i < M.count; i++) if (M.info[i * 4] === mat && M.position[i * 3 + 1]! > 1.55) { tint = M.info[i * 4 + 1]!; break; }

  const pos: number[] = [], nrm: number[] = [], uvs: number[] = [], jn: number[] = [], wt: number[] = [], inf: number[] = [], idx: number[] = [];
  // A smooth hairline from the forehead over the ears to the nape keeps the edge of the lining clean.
  const line = (dx: number, dz: number) => {
    const f = -dz / (Math.hypot(dx, dz) || 1); // 1 front, -1 back
    return (f > 0 ? 1.6 + 0.055 * f ** 0.8 : 1.6 - 0.075 * Math.min(1, -f * 1.6)) + inset;
  };
  const under = (x: number, y: number, z: number) => {
    if (y < 1.5) return false;
    const dx = x - C[0]!, dy = y - C[1]!, dz = z - C[2]!;
    if (mat === MAT.hair) { if (y < line(dx, dz)) return false; }
    else return y > 1.56 && !(dz < -0.01 && y < 1.64 && Math.abs(dx) < 0.058); // a covering wraps all but the face
    return inner[cell(dx, dy, dz)]! > 0;
  };
  const depth = mat === MAT.hair ? 0 : sink;
  for (const S of skins) {
    const P = S.position, I = S.index, map = new Map<number, number>(), moved = new Set<number>(), keep: number[] = [];
    const copy = (i: number) => {
      let j = map.get(i);
      if (j === undefined) {
        j = M.count + pos.length / 3; map.set(i, j);
        const r = Math.hypot(P[i * 3]! - C[0]!, P[i * 3 + 1]! - C[1]!, P[i * 3 + 2]! - C[2]!) || 1;
        for (let k = 0; k < 3; k++) pos.push(C[k]! + ((P[i * 3 + k]! - C[k]!) * (r - depth)) / r);
        for (let k = 0; k < 4; k++) { nrm.push(S.normal[i * 4 + k]!); jn.push(S.joints[i * 4 + k]!); wt.push(S.weights[i * 4 + k]!); }
        uvs.push(uv[0], uv[1]); inf.push(mat, tint, 0, 0);
      }
      return j;
    };
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t]!, b = I[t + 1]!, c = I[t + 2]!;
      const q = (k: number) => (P[a * 3 + k]! + P[b * 3 + k]! + P[c * 3 + k]!) / 3;
      if (S.info[a * 4] !== MAT.skin || S.info[b * 4] !== MAT.skin || S.info[c * 4] !== MAT.skin || !under(q(0), q(1), q(2)) || (mat === MAT.hair && [a, b, c].some((i) => P[i * 3 + 1]! < line(P[i * 3]! - C[0]!, P[i * 3 + 2]! - C[2]!) - 0.012))) { keep.push(a, b, c); continue; }
      idx.push(copy(a), copy(b), copy(c));
      // The lining replaces the skin; only the border keeps both so no crack opens.
      let all = true;
      for (const i of [a, b, c]) if (mat !== MAT.hair || under(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!)) moved.add(i); else all = false;
      if (!all && mat === MAT.hair) keep.push(a, b, c);
    }
    if (map.size) S.index = new Uint32Array(keep);
    // Sink split copies of a vertex together.
    const key = (i: number) => `${Math.round(P[i * 3]! * 4000)},${Math.round(P[i * 3 + 1]! * 4000)},${Math.round(P[i * 3 + 2]! * 4000)}`;
    const keys = new Set([...moved].map(key));
    for (let i = 0; i < S.count; i++) {
      if (S.info[i * 4] !== MAT.skin || !keys.has(key(i))) continue;
      const d = [0, 1, 2].map((k) => P[i * 3 + k]! - C[k]!), r = Math.hypot(d[0]!, d[1]!, d[2]!) || 1;
      for (let k = 0; k < 3; k++) P[i * 3 + k] = C[k]! + (d[k]! * (r - sink)) / r;
    }
  }
  if (!idx.length) return 0;
  const index = new Uint32Array(M.index.length + idx.length); index.set(M.index); index.set(idx, M.index.length);
  cover.mesh = { count: M.count + pos.length / 3, position: grow(M.position, pos), normal: grow(M.normal, nrm), uv: grow(M.uv, uvs), joints: grow(M.joints, jn), weights: grow(M.weights, wt), info: grow(M.info, inf), index };
  return idx.length / 3;
}
