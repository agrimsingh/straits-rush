// Joins the pieces of this fix, built by two hosts, behind one switch.
import * as THREE from 'three';
import { BUILDS, isBuild, type Build, type Mode } from './flag';

export type Pick = Build | null;
type Part = (how: Pick) => void;

const parts = new Set<Part>();
let now: Pick = BUILDS[0];
const show = (k: string) => {
  now = isBuild(k) ? k : k === '0' ? null : BUILDS[0];
  for (const p of parts) p(now);
  return now ?? '0';
};

/** The builds a host has to prepare. */
export const buildsOf = (mode: Mode): Pick[] => (mode === 'dev' ? [null, ...BUILDS] : [mode]);

/** Shows the chosen build of one host's piece. Returns its release. */
export function join(mode: Mode, part: Part): () => void {
  if (mode !== 'dev') { part(mode); return () => {}; }
  const W = globalThis as { __southbridgeCrest?: unknown };
  if (!parts.size) now = BUILDS[0];
  W.__southbridgeCrest = { show, set: (on: boolean) => show(on ? BUILDS[0] : '0') };
  parts.add(part); part(now);
  return () => { parts.delete(part); if (!parts.size) delete W.__southbridgeCrest; };
}

/** One group per build under `root`, so the host's own culling of meshes inside stays untouched. */
export function holder(root: THREE.Object3D, name: string) {
  const sets = new Map<Pick, THREE.Group>();
  return {
    of(how: Pick) {
      let g = sets.get(how);
      if (!g) { g = new THREE.Group(); g.name = `${name}-${how ?? '0'}`; root.add(g); sets.set(how, g); }
      return g;
    },
    show(how: Pick) { for (const [k, g] of sets) g.visible = k === how; },
  };
}
