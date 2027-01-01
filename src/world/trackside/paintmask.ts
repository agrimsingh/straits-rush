import * as THREE from 'three';
import type { V3 } from './geo';

/** Footprint of tarmac laid over kept city decks, as quads. */
export type CoverQuad = [V3, V3, V3, V3];

export interface PaintMask { tex: THREE.DataTexture; box: THREE.Vector4 }

/**
 * Rasterise the covered footprint into a top-down map: R coverage, G height of the tarmac.
 * City paint under it is dropped, which no depth offset can do without also hiding wheels.
 */
export function buildPaintMask(quads: CoverQuad[]): PaintMask | null {
  if (!quads.length) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const q of quads) for (const p of q) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  const c = Math.max(0.4, Math.max(x1 - x0, z1 - z0) / 2000);
  x0 -= 2 * c; z0 -= 2 * c;
  const w = Math.ceil((x1 - x0) / c) + 3, h = Math.ceil((z1 - z0) / c) + 3;
  const cov = new Float32Array(w * h), y = new Float32Array(w * h);
  const tri = (a: V3, b: V3, d: V3) => {
    const det = (b[0] - a[0]) * (d[2] - a[2]) - (d[0] - a[0]) * (b[2] - a[2]);
    if (Math.abs(det) < 1e-6) return;
    const i0 = Math.floor((Math.min(a[0], b[0], d[0]) - x0) / c), i1 = Math.ceil((Math.max(a[0], b[0], d[0]) - x0) / c);
    const j0 = Math.floor((Math.min(a[2], b[2], d[2]) - z0) / c), j1 = Math.ceil((Math.max(a[2], b[2], d[2]) - z0) / c);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      // Four subsamples give a smooth edge under bilinear filtering.
      for (let s = 0; s < 4; s++) {
        const px = x0 + (i + 0.25 + 0.5 * (s & 1)) * c - a[0], pz = z0 + (j + 0.25 + 0.5 * (s >> 1)) * c - a[2];
        const u = (px * (d[2] - a[2]) - pz * (d[0] - a[0])) / det, v = ((b[0] - a[0]) * pz - (b[2] - a[2]) * px) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const k = j * w + i;
        cov[k] = Math.min(1, cov[k]! + 0.25);
        y[k] = a[1] + u * (b[1] - a[1]) + v * (d[1] - a[1]);
      }
    }
  };
  for (const [a, b, d, e] of quads) { tri(a, b, d); tri(a, d, e); }
  const data = new Uint16Array(w * h * 2), f = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i;
    let yy = y[k]!;
    // Spread heights one texel out so filtering at the edge stays valid.
    if (!cov[k]) for (const o of [-1, 1, -w, w]) if (cov[k + o]) { yy = y[k + o]!; break; }
    data[k * 2] = f(cov[k]!); data[k * 2 + 1] = f(yy);
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return { tex, box: new THREE.Vector4(x0, z0, 1 / (w * c), 1 / (h * c)) };
}

/** GLSL that discards fragments at world position `p` lying under the cover. */
export const paintMaskPars = 'uniform sampler2D tsCover; uniform vec4 tsCoverBox;\n';
export const paintMaskBody = (p: string) => `
if (tsCoverBox.z > 0.0) {
  vec2 tsUv = (${p}.xz - tsCoverBox.xy) * tsCoverBox.zw;
  if (tsUv.x > 0.0 && tsUv.y > 0.0 && tsUv.x < 1.0 && tsUv.y < 1.0) {
    vec2 tsC = textureLod(tsCover, tsUv, 0.0).rg;
    float tsDy = ${p}.y - tsC.y;
    if (tsC.x > 0.5 && tsDy > -2.5 && tsDy < 0.8) discard;
  }
}
`;
