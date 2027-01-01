import type * as THREE from 'three';

export interface Spray { uv: [number, number, number, number]; w: number; h: number }
type A = THREE.InterleavedBufferAttribute;

/** Smooth value in 0..1 that drifts over a few metres. */
const drift = (x: number, z: number, k: number) => 0.5 + 0.25 * Math.sin(x * 0.83 * k + z * 0.41 * k + 1.3) + 0.15 * Math.sin(z * 1.71 * k - x * 1.13 * k) + 0.1 * Math.sin(x * 3.1 * k + z * 2.7 * k + 4.1);
const hash = (i: number) => { const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };

/**
 * Neatens the shared bed foliage for the clipped hedges of the business district:
 * smaller sprays, many of them fine-leaved, with patches of lighter and darker growth.
 */
export function trimFoliage(root: THREE.Object3D, fine: Spray[], k = 0.62) {
  // Each chunk holds three levels of detail in a row.
  root.children.filter((c) => c.type === 'Group').forEach((chunk, n) => {
    // Distant levels carry fewer, larger sprays.
    const size = k * [1, 0.82, 0.7][n % 3]!;
    for (const o of chunk.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh) continue;
      const G = m.geometry.attributes, P = G.position as A, L = G.aL as A, S = G.aS as A, U = G.uv as A, ox = chunk.position.x, oz = chunk.position.z;
      const vary = (i: number, g: number) => { L.setY(i, L.getY(i) * g); L.setW(i, L.getW(i) * g); S.setY(i, Math.min(1, S.getY(i) * g)); };
      if (m.name !== 'foliage-leaves') {
        for (let i = 0; i < P.count; i++) {
          U.setXY(i, U.getX(i) * 1.5, U.getY(i) * 1.5);
          vary(i, 0.8 + 0.35 * drift(P.getX(i) + ox, P.getZ(i) + oz, 1));
        }
        P.data.needsUpdate = true;
        continue;
      }
      for (let i = 0; i + 3 < P.count; i += 4) {
        let cx = 0, cy = 0, cz = 0;
        for (let j = i; j < i + 4; j++) { cx += P.getX(j) / 4; cy += P.getY(j) / 4; cz += P.getZ(j) / 4; }
        const patch = drift(cx + ox, cz + oz, 1), r = hash(i + ox), g = (0.72 + 0.5 * patch) * (0.85 + 0.3 * hash(i * 3 + 1));
        const s = size * (0.85 + 0.3 * hash(i + 7));
        let sx = s, sy = s;
        if (fine.length && r < 0.6) {
          const c = fine[Math.floor(hash(i + 3) * fine.length)]!, [u0, v0, u1, v1] = c.uv;
          const w = Math.hypot(P.getX(i + 1) - P.getX(i), P.getY(i + 1) - P.getY(i), P.getZ(i + 1) - P.getZ(i));
          const h = Math.hypot(P.getX(i + 3) - P.getX(i), P.getY(i + 3) - P.getY(i), P.getZ(i + 3) - P.getZ(i));
          // Same area as the spray it replaces, in the new spray's proportions.
          const a = Math.sqrt(w * h) * s * 1.12, q = Math.sqrt(c.w / c.h);
          sx = (a * q) / (w || 1); sy = a / q / (h || 1);
          U.setXY(i, u0, v1); U.setXY(i + 1, u1, v1); U.setXY(i + 2, u1, v0); U.setXY(i + 3, u0, v0);
        }
        const rx = (P.getX(i + 1) - P.getX(i)) / 2, ry = (P.getY(i + 1) - P.getY(i)) / 2, rz = (P.getZ(i + 1) - P.getZ(i)) / 2;
        const ux = (P.getX(i + 3) - P.getX(i)) / 2, uy = (P.getY(i + 3) - P.getY(i)) / 2, uz = (P.getZ(i + 3) - P.getZ(i)) / 2;
        const lift = (patch - 0.5) * 0.08;
        for (let j = 0; j < 4; j++) {
          const a = j === 1 || j === 2 ? sx : -sx, b = j > 1 ? sy : -sy;
          P.setXYZ(i + j, cx + rx * a + ux * b, cy + lift + ry * a + uy * b, cz + rz * a + uz * b);
          vary(i + j, g);
          L.setZ(i + j, 2 + Math.min(0.99, 0.15 + 0.7 * patch + 0.14 * r));
        }
      }
      P.data.needsUpdate = true;
    }
  });
}
