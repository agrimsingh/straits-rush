// three draws transparent double-sided materials twice, back faces then front faces, with a program each.
// Thin, faint or uniformly coloured panes look the same in one pass.
import * as THREE from 'three';
import { surfaceAt } from './material';

/**
 * Extended glass materials checked to hold up in a single pass. Others keep two passes unless their
 * author sets `forceSinglePass` or `userData.singlePass`. Closed shells such as the Flower Dome stay two-pass.
 */
const SINGLE = new Set(['jubilee-cables', 'anderson-lace', 'waterboat-glass', 'one-fullerton-glass-1', 'helix-r2-glass', 'helix-r3b-glass']);
/** Plain kit glass above this opacity, or with an opaque pattern, can show ordering errors. */
const MAX_OPACITY = 0.6;

let enabled = true;
export const setSinglePassGlass = (on: boolean) => { enabled = on; };

function faint(g: THREE.BufferGeometry) {
  const info = g.attributes.lmInfo?.array;
  if (!info) return false;
  let last = -1;
  for (let i = 0; i < info.length; i += 3) {
    if (info[i] === last) continue;
    last = info[i];
    const s = surfaceAt(last)?.spec;
    if (!s || (s.pattern ?? 'plain') !== 'plain' || (s.opacity ?? 1) > MAX_OPACITY) return false;
  }
  return true;
}

/** Switch eligible glass under a freshly built level to one pass. */
export function applyGlassPass(root: THREE.Object3D) {
  if (!enabled) return;
  root.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.Material | undefined;
    if (!m.isMesh || !mat || Array.isArray(mat) || !mat.transparent || mat.side !== THREE.DoubleSide || !mat.name.startsWith('landmark-')) return;
    if (mat.userData.singlePass === false) return;
    if (mat.userData.singlePass === true || SINGLE.has(mat.name.slice(9))) { mat.forceSinglePass = true; return; }
    if (mat.name !== 'landmark-glass') return;
    // The plain glass material is shared, so one unsuitable user keeps two passes for all.
    if (!faint(m.geometry)) { mat.userData.singlePass = false; mat.forceSinglePass = false; mat.needsUpdate = true; }
    else mat.forceSinglePass = true;
  });
}
