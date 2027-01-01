import type * as THREE from 'three';

export interface Spray { uv: [number, number, number, number]; w: number; h: number }
type A = THREE.InterleavedBufferAttribute;

const drift = (x: number, z: number) => 0.5 + 0.25 * Math.sin(x * 0.83 + z * 0.41 + 1.3) + 0.15 * Math.sin(z * 1.71 - x * 1.13) + 0.1 * Math.sin(x * 3.1 + z * 2.7 + 4.1);
const hash = (i: number) => { const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };

/**
 * Clips the bed foliage the Straits View stretch grows for this layout, the way the fitted beds beyond it are
 * clipped: smaller, finer sprays in patches of lighter and darker growth. Crowns keep their own sprays.
 */
export function clipHedges(root: THREE.Object3D, fine: Spray[], k = 0.64) {
  root.children.filter((c) => c.type === 'Group').forEach((chunk, n) => {
    const size = k * [1, 0.82, 0.7][n % 3]!;
    for (const o of chunk.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.name === 'foliage-bark') continue;
      const G = m.geometry.attributes, P = G.position as A, L = G.aL as A, S = G.aS as A, U = G.uv as A, ox = chunk.position.x, oz = chunk.position.z;
      const vary = (i: number, g: number) => { L.setY(i, L.getY(i) * g); L.setW(i, L.getW(i) * g); S.setY(i, Math.min(1, S.getY(i) * g)); };
      if (m.name !== 'foliage-leaves') {
        for (let i = 0; i < P.count; i++) { U.setXY(i, U.getX(i) * 1.5, U.getY(i) * 1.5); vary(i, 0.8 + 0.35 * drift(P.getX(i) + ox, P.getZ(i) + oz)); }
        P.data.needsUpdate = true;
        continue;
      }
      for (let i = 0; i + 3 < P.count; i += 4) {
        // A tint above 2 marks bed foliage.
        if (L.getZ(i) < 1.5) continue;
        let cx = 0, cy = 0, cz = 0;
        for (let j = i; j < i + 4; j++) { cx += P.getX(j) / 4; cy += P.getY(j) / 4; cz += P.getZ(j) / 4; }
        const patch = drift(cx + ox, cz + oz), r = hash(i + ox), g = (0.72 + 0.5 * patch) * (0.85 + 0.3 * hash(i * 3 + 1));
        const s = size * (0.85 + 0.3 * hash(i + 7));
        const rx = (P.getX(i + 1) - P.getX(i)) / 2, ry = (P.getY(i + 1) - P.getY(i)) / 2, rz = (P.getZ(i + 1) - P.getZ(i)) / 2;
        const ux = (P.getX(i + 3) - P.getX(i)) / 2, uy = (P.getY(i + 3) - P.getY(i)) / 2, uz = (P.getZ(i + 3) - P.getZ(i)) / 2;
        let sx = s, sy = s;
        if (fine.length && r < 0.6) {
          const c = fine[Math.floor(hash(i + 3) * fine.length)]!, [u0, v0, u1, v1] = c.uv;
          const w = 2 * Math.hypot(rx, ry, rz), h = 2 * Math.hypot(ux, uy, uz), a = Math.sqrt(w * h) * s * 1.12, q = Math.sqrt(c.w / c.h);
          sx = (a * q) / (w || 1); sy = a / q / (h || 1);
          U.setXY(i, u0, v1); U.setXY(i + 1, u1, v1); U.setXY(i + 2, u1, v0); U.setXY(i + 3, u0, v0);
        }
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
