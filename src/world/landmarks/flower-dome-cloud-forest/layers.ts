// Draws only the triangles that the shaders keep for the current layer. The shaders still hide the rest,
// so this saves work without changing the picture. Outside a draw the whole index stays in range for shadows.
import type * as THREE from 'three';
import { landmarkUniforms, surfaceAt } from '../_kit/kit';
import { GEO_ON } from './conservatories-geo-site';
import { cmShown } from './conservatories-mat';

/** 0: hidden while the night layer shows, 1: always drawn, 2: drawn only with the night layer. */
type Layer = 0 | 1 | 2;
type Pick = (p: readonly number[], glow: number) => Layer;

/** Mirrors the discards and collapsed vertices in conservatories-mat.ts and mats.ts. */
const PICK: Record<string, Pick> = {
  'lm-fdcf-leaf': (_p, glow) => (glow > 500 ? 2 : 0),
  'lm-fdcf-shelter': (p) => (Math.round(p[1] ?? 0) >= (GEO_ON ? 2 : 4) ? 0 : 1),
  'lm-fdcf-glass': (p) => {
    const role = Math.round(p[0] ?? 0);
    if (role === 2 || role === 3 || (role === 1 && (p[3] ?? 0) > 0.5)) return 0;
    if (role >= 4) return 1;
    if ((p[2] ?? 0) > 1.5) return 2;
    return GEO_ON ? 0 : 1;
  },
};

/** Sort a mesh's triangles by layer in place, keeping their order within each. Returns the index ranges to draw. */
export function sortLayers(m: THREE.Mesh): { off: [number, number]; on: [number, number] } | null {
  const pick = PICK[m.name], g = m.geometry;
  if (!pick || !g.index || !g.attributes.lmInfo || g.groups.length || g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return null;
  const ix = g.index.array as Uint32Array, info = g.attributes.lmInfo.array as Float32Array;
  const n = ix.length / 3, of = new Uint8Array(n), count = [0, 0, 0], none: number[] = [];
  for (let t = 0; t < n; t++) {
    const v = ix[t * 3] * 3;
    count[(of[t] = pick(surfaceAt(info[v])?.spec.params ?? none, info[v + 1]))] += 3;
  }
  if (!count[0] && !count[2]) return null;
  const src = ix.slice(), at = [0, count[0], count[0] + count[1]];
  for (let t = 0; t < n; t++) {
    const k = of[t], o = at[k];
    ix[o] = src[t * 3]; ix[o + 1] = src[t * 3 + 1]; ix[o + 2] = src[t * 3 + 2];
    at[k] = o + 3;
  }
  g.index.needsUpdate = true;
  return { off: [0, count[0] + count[1]], on: [count[0], count[1] + count[2]] };
}

function install(m: THREE.Mesh) {
  const r = sortLayers(m);
  if (!r) return;
  const g = m.geometry, before = m.onBeforeRender, after = m.onAfterRender;
  let live = false;
  m.onBeforeRender = function (renderer, scene, cam, geo, mat, group) {
    before.call(this, renderer, scene, cam, geo, mat, group);
    // Other passes that swap the material keep the whole mesh.
    if (mat !== m.material || g.drawRange.count !== Infinity) return;
    const e = cam.matrixWorld.elements, [start, count] = cmShown(e[12], e[13], e[14], landmarkUniforms.uLmNight.value) ? r.on : r.off;
    g.setDrawRange(start, count); live = true;
  };
  m.onAfterRender = function (renderer, scene, cam, geo, mat, group) {
    if (live) { g.setDrawRange(0, Infinity); live = false; }
    after.call(this, renderer, scene, cam, geo, mat, group);
  };
}

/** Install the layer switch once bakes are done with this level. True when installed. */
export function installLayers(root: THREE.Object3D): boolean {
  if (!root.userData.lmSettled) return false;
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && PICK[o.name]) install(o as THREE.Mesh); });
  return true;
}
