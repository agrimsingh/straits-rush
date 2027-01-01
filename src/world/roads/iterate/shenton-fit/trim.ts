import * as THREE from 'three';
import type { BedSpec } from '../../../lookdev/stretches/straitsview/foliage';

export interface Spray { uv: [number, number, number, number]; w: number; h: number }
type A = THREE.InterleavedBufferAttribute;

/** Leaf colours of the planted verges. */
export const TONES = ['green', 'gold', 'lime', 'plum', 'deep', 'bloom'] as const;
export type Tone = (typeof TONES)[number];

// Hue and strength per tone; the leaf's own brightness is kept.
const PALETTE = /* glsl */ `
vec3 fTone(vec3 c, float k) {
  if (k < 0.5) return c;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  if (k < 1.5) return mix(c, l * vec3(1.75, 1.35, 0.22), 0.8);
  if (k < 2.5) return mix(c, l * vec3(1.2, 1.4, 0.32), 0.7);
  if (k < 3.5) return mix(c, l * vec3(1.25, 0.42, 0.62), 0.85);
  if (k < 4.5) return c * vec3(0.78, 0.86, 0.82);
  // Small clusters of red flowers scattered through green.
  vec3 q = floor(vW * 13.0);
  float h = fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  return h > 0.84 ? (l + 0.03) * vec3(3.4, 0.8, 0.6) : c;
}
`;

/** Smooth value in 0..1 that drifts over a few metres. */
const drift = (x: number, z: number, k: number) => 0.5 + 0.25 * Math.sin(x * 0.83 * k + z * 0.41 * k + 1.3) + 0.15 * Math.sin(z * 1.71 * k - x * 1.13 * k) + 0.1 * Math.sin(x * 3.1 * k + z * 2.7 * k + 4.1);
const hash = (i: number) => { const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };

/** `ax`, `az` point from the face toward the road to the back of the bed. */
interface Seg { x: number; z: number; fx: number; fz: number; ax: number; az: number; hl: number; hw: number; top: number; tone: number; i: number }

/** Finds the bed a point of foliage grew from. Later beds lie over earlier ones. */
function bedIndex(beds: (BedSpec & { tone?: Tone })[], floor: number) {
  const C = 4, grid = new Map<number, Seg[]>(), key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
  beds.forEach((b, i) => {
    const tone = TONES.indexOf(b.tone ?? 'green');
    for (let n = 0; n + 1 < b.inner.length; n++) {
      const a = b.inner[n]!, c = b.outer[n]!, d = b.inner[n + 1]!, e = b.outer[n + 1]!;
      const x0 = (a[0] + c[0]) / 2, z0 = (a[2] + c[2]) / 2, x1 = (d[0] + e[0]) / 2, z1 = (d[2] + e[2]) / 2, L = Math.hypot(x1 - x0, z1 - z0) || 1;
      const W = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1;
      const s: Seg = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, fx: (x1 - x0) / L, fz: (z1 - z0) / L, ax: (c[0] - a[0]) / W, az: (c[2] - a[2]) / W, hl: L / 2, hw: W / 2, top: a[1] + b.height, tone, i };
      const r = s.hl + s.hw + 0.6;
      for (let u = Math.floor((s.x - r) / C); u <= Math.floor((s.x + r) / C); u++) for (let v = Math.floor((s.z - r) / C); v <= Math.floor((s.z + r) / C); v++) {
        const k = key(u, v), l = grid.get(k); if (l) l.push(s); else grid.set(k, [s]);
      }
    }
  });
  const hit = { tone: 0, hidden: false };
  return (x: number, y: number, z: number) => {
    let best = 1e9, own: Seg | null = null, back = 0, buried = -1;
    for (const s of grid.get(key(Math.floor(x / C), Math.floor(z / C))) ?? []) {
      const dx = x - s.x, dz = z - s.z, o = dx * s.ax + dz * s.az, along = Math.abs(dx * s.fx + dz * s.fz) - s.hl, across = Math.abs(o) - s.hw;
      // Prefer the bed whose surface is nearest, then the one laid last.
      const d = Math.max(0, along) + Math.max(0, across) + Math.max(0, y - s.top - 0.15) * 2 + Math.max(0, s.top - y - 0.5) * 0.5 - s.i * 1e-5;
      if (d < best) { best = d; own = s; back = o; }
      if (along < -0.15 && across < -0.15 && y < s.top - 0.2) buried = s.i;
    }
    hit.tone = own?.tone ?? 0;
    // Sprays inside another bed, low on the back face or below the top of the race barriers are seldom seen.
    hit.hidden = !!own && ((buried >= 0 && buried !== own.i) || y < floor || (back > own.hw - 0.25 && y < own.top - 0.35));
    return hit;
  };
}

/**
 * Neatens the shared bed foliage for the clipped hedges of the business district:
 * smaller sprays, many of them fine-leaved, patches of lighter and darker growth, and each bed's own leaf colour.
 * Most sprays that stay out of sight are dropped; `floor` is the height the race barriers hide.
 */
export function trimFoliage(root: THREE.Object3D, fine: Spray[], beds: (BedSpec & { tone?: Tone })[], floor: number, k = 0.64) {
  const at = bedIndex(beds, floor), done = new Set<THREE.Material>();
  let kept = 0, all = 0;
  // Each chunk holds three levels of detail in a row.
  root.children.filter((c) => c.type === 'Group').forEach((chunk, n) => {
    // Distant levels carry fewer, larger sprays.
    const size = k * [1, 0.82, 0.7][n % 3]!;
    for (const o of chunk.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh) continue;
      const mat = m.material as THREE.ShaderMaterial;
      if (!done.has(mat)) {
        done.add(mat);
        // Beds leave the first shade channel unused, so it carries the tone.
        mat.fragmentShader = mat.fragmentShader.replace('uniform sampler2D tA, tS;', 'uniform sampler2D tA, tS;' + PALETTE).replace('vec4 L = fShade(vL, N0, vL.z > 1.5);', 'A.rgb = fTone(A.rgb, vS.x);\n  vec4 L = fShade(vL, N0, vL.z > 1.5);');
        mat.needsUpdate = true;
      }
      const G = m.geometry.attributes, P = G.position as A, L = G.aL as A, S = G.aS as A, U = G.uv as A, ox = chunk.position.x, oy = chunk.position.y, oz = chunk.position.z;
      const vary = (i: number, g: number) => { L.setY(i, L.getY(i) * g); L.setW(i, L.getW(i) * g); S.setY(i, Math.min(1, S.getY(i) * g)); };
      if (m.name !== 'foliage-leaves') {
        for (let i = 0; i < P.count; i++) {
          U.setXY(i, U.getX(i) * 1.5, U.getY(i) * 1.5);
          vary(i, 0.95 + 0.35 * drift(P.getX(i) + ox, P.getZ(i) + oz, 1));
          S.setX(i, at(P.getX(i) + ox, P.getY(i) + oy, P.getZ(i) + oz).tone);
        }
        P.data.needsUpdate = true;
        continue;
      }
      const index: number[] = [];
      for (let i = 0; i + 3 < P.count; i += 4) {
        let cx = 0, cy = 0, cz = 0;
        for (let j = i; j < i + 4; j++) { cx += P.getX(j) / 4; cy += P.getY(j) / 4; cz += P.getZ(j) / 4; }
        const { tone, hidden } = at(cx + ox, cy + oy, cz + oz);
        all++;
        if (hidden && hash(i + 11) < 0.85) continue;
        kept++;
        index.push(i, i + 1, i + 2, i, i + 2, i + 3);
        const patch = drift(cx + ox, cz + oz, 1), r = hash(i + ox), g = (0.9 + 0.5 * patch) * (0.88 + 0.28 * hash(i * 3 + 1));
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
          S.setX(i + j, tone);
        }
      }
      m.geometry.setIndex(index);
      P.data.needsUpdate = true;
    }
  });
  return { kept, all };
}
