// Picks the triangles of a hero whose shader never discards them or moves them, so the depth prepass can draw those.
import * as THREE from 'three';
import { SLOT_TEXELS } from './format';
import { GLAZE_MAX, GLAZE_TEXELS } from './photoglaze-api';

const F = SLOT_TEXELS * 4;

export interface CutSources {
  /** The slot table as the shader reads it. */
  table: Float32Array;
  /** The material runs the `finish` shader with modelled mullions. */
  grid?: boolean;
  /** Photo glazing slot runs and styles. */
  glaze?: { runs: ArrayLike<number>; styles: ArrayLike<number> };
}

/** One flag per slot: 1 where the shader may discard the surface or move its vertices. */
export function cutSlots({ table: t, grid, glaze }: CutSources) {
  const n = Math.floor(t.length / F), out = new Uint8Array(n), pg = new Uint8Array(n);
  if (glaze) for (let i = 0, o = 0; i < glaze.runs.length; i += 2) { pg.fill(glaze.runs[i], o, Math.min(n, o + glaze.runs[i + 1])); o += glaze.runs[i + 1]; }
  for (let s = 0; s < n; s++) {
    const a = s * F;
    if (!(t[a + 3] < 199.5)) continue;
    if (grid && t[a + 15] < 0.5) {
      // combined settings keep their own copy in the first texel of another slot
      const fx = t[a + 16], w = fx > 0.5 ? Math.trunc(fx - 0.5) * F + 3 : a + 23, v = t[w] + 0.5, mode = v - 8 * Math.floor(v / 8) - 0.5;
      if (!(mode <= 0.5 || mode >= 1.5)) out[s] = 1;
    }
    if (pg[s] > 0) {
      const k = pg[s] - 1;
      if (k >= GLAZE_MAX || -glaze!.styles[(k * GLAZE_TEXELS + 10) * 4 + 3] > 0) out[s] = 1;
    }
  }
  return out;
}

/** The triangles with no vertex in a flagged slot. Returns `idx` itself when none is dropped. */
export function solidIndices(idx: Uint32Array, misc: ArrayLike<number>, cut: Uint8Array) {
  const out = new Uint32Array(idx.length); let n = 0;
  for (let i = 0; i < idx.length; i += 3) {
    if (cut[misc[idx[i] * 4]] !== 0 || cut[misc[idx[i + 1] * 4]] !== 0 || cut[misc[idx[i + 2] * 4]] !== 0) continue;
    out[n++] = idx[i]; out[n++] = idx[i + 1]; out[n++] = idx[i + 2];
  }
  return n === idx.length ? idx : out.slice(0, n);
}

/** Geometry for the depth draw over `src`'s vertex buffers. */
export function depthGeometry(src: THREE.BufferGeometry, idx: Uint32Array) {
  const geo = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'hMisc']) geo.setAttribute(k, src.attributes[k]);
  geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.boundingBox = src.boundingBox; geo.boundingSphere = src.boundingSphere;
  return { geo, dispose: () => { for (const k of Object.keys(geo.attributes)) geo.deleteAttribute(k); geo.dispose(); } };
}
