import * as THREE from 'three';
import type { MeshBuilder, Surf, Vec2, Vec3 } from '../_kit/kit';
import { face, skin, type P2, type P3 } from '../_river-bridges/shape';

export const NX: P3 = [1, 0, 0], NY: P3 = [0, 1, 0], NZ: P3 = [0, 0, 1];
/** Matrix placing an XY plate in the YZ plane at x, with plate x along +z. */
export const side = (x: number) => new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(x, 0, 0);

/** Open skin whose front faces `out`, whatever order the rows are given in. */
export function sheet(b: MeshBuilder, s: Surf, rows: readonly (readonly Vec3[])[], out: Vec3, o: { hard?: boolean; uv?: (i: number, j: number) => Vec2 } = {}) {
  const a = rows[0][0], c = rows[rows.length - 1][0], d = rows[0][rows[0].length - 1];
  const t = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], u = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const dot = (t[1] * u[2] - t[2] * u[1]) * out[0] + (t[2] * u[0] - t[0] * u[2]) * out[1] + (t[0] * u[1] - t[1] * u[0]) * out[2];
  skin(b, s, rows, { ...o, flip: dot < 0 });
}

/**
 * Moulding run around a rectangle centred on (cx, cz). Each profile step is [outward offset, y], bottom to top.
 * `skip` drops sides by index (0 = +z, 1 = +x, 2 = -z, 3 = -x).
 */
export function mould(b: MeshBuilder, s: Surf, cx: number, cz: number, hw: number, hd: number, prof: readonly P2[], o: { top?: boolean; skip?: number[] } = {}) {
  b.begin(s);
  const C = (k: number, off: number, y: number): P3 => {
    const sx = k === 0 || k === 3 ? -1 : 1, sz = k < 2 ? 1 : -1;
    return [cx + sx * (hw + off), y, cz + sz * (hd + off)];
  };
  const N: P2[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  for (let k = 0; k < 4; k++) {
    if (o.skip?.includes(k)) continue;
    let v = prof[0][1];
    for (let i = 0; i + 1 < prof.length; i++) {
      const [o0, y0] = prof[i], [o1, y1] = prof[i + 1];
      const dx = o1 - o0, dy = y1 - y0, l = Math.hypot(dx, dy);
      if (l < 1e-5) continue;
      const n: P3 = [(N[k][0] * dy) / l, -dx / l, (N[k][1] * dy) / l];
      const j = (k + 1) % 4, w = (k % 2 ? hd : hw);
      face(b, [C(k, o0, y0), C(j, o0, y0), C(j, o1, y1), C(k, o1, y1)], n, [[-w - o0, v], [w + o0, v], [w + o1, v + l], [-w - o1, v + l]]);
      v += l;
    }
  }
  if (o.top) { const [off, y] = prof[prof.length - 1]; face(b, [0, 1, 2, 3].map((k) => C(k, off, y)), NY); }
}

/** One-sided raised panel on the plane z = z0, facing +z, with chamfered edges. */
export function boss(b: MeshBuilder, x0: number, y0: number, x1: number, y1: number, z0: number, d: number, c = 0.02) {
  const z1 = z0 + d, k = Math.SQRT1_2;
  const A: P3 = [x0 + c, y0 + c, z1], B: P3 = [x1 - c, y0 + c, z1], C: P3 = [x1 - c, y1 - c, z1], D: P3 = [x0 + c, y1 - c, z1];
  face(b, [A, B, C, D], NZ);
  face(b, [[x0, y0, z0], [x1, y0, z0], B, A], [0, -k, k]);
  face(b, [D, C, [x1, y1, z0], [x0, y1, z0]], [0, k, k]);
  face(b, [[x0, y0, z0], A, D, [x0, y1, z0]], [-k, 0, k]);
  face(b, [B, [x1, y0, z0], [x1, y1, z0], C], [k, 0, k]);
}

/** Domed rivet head (four triangles) on a surface with normal n. Call b.begin first. */
export function rivet(b: MeshBuilder, p: Vec3, n: Vec3, r = 0.03) {
  const u: P3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [-n[2], 0, n[0]];
  const v: P3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const tip = b.vert(p[0] + n[0] * r * 0.6, p[1] + n[1] * r * 0.6, p[2] + n[2] * r * 0.6, n[0], n[1], n[2], 0, 0);
  const ids = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([i, j]) => {
    const d = [u[0] * i + v[0] * j, u[1] * i + v[1] * j, u[2] * i + v[2] * j];
    return b.vert(p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r, d[0] + n[0] * 0.5, d[1] + n[1] * 0.5, d[2] + n[2] * 0.5, i * r, j * r);
  });
  for (let i = 0; i < 4; i++) b.tri(ids[i], ids[(i + 1) % 4], tip);
}

/** Run fn on each of the four faces of a rectangle, with +z outward and x across. */
export function eachFace(b: MeshBuilder, cx: number, cz: number, hw: number, hd: number, fn: (half: number, k: number) => void, only = [0, 1, 2, 3]) {
  for (const k of only) {
    const d = k % 2 ? hw : hd, w = k % 2 ? hd : hw, a = (k * Math.PI) / 2;
    b.at(cx + Math.sin(a) * d, 0, cz + Math.cos(a) * d, a, () => fn(w, k));
  }
}
