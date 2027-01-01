// Per-cell detail inside LOD0. Each cell mesh holds a coarse stand-in followed by the full build and draws one of them.
import * as THREE from 'three';
import { MeshBuilder, setRangeSwitch, surface, type Surface } from '../_kit/kit';
import { Emit } from './mesh';
import { ORIGIN } from './sites';

const stand = new Map<Surface, Surface>(), standIdx = new Set<number>();
/** Copy of a surface that neither receives nor casts in the bake. */
function standIn(s: Surface): Surface {
  let c = stand.get(s);
  if (!c) { c = surface({ ...s.spec, bake: { density: 0, opacity: 0 } }); stand.set(s, c); standIdx.add(c.index); }
  return c;
}

export interface CellOpts { trees: readonly (readonly [number, number])[]; reach: number }

function emit(b: MeshBuilder, fn: (e: Emit) => void) { const e = new Emit(b); e.run(() => fn(e)); }

export function cellMesh(name: string, o: CellOpts, coarse: (e: Emit) => void, full: (e: Emit) => void): THREE.Mesh {
  const b = new MeshBuilder(0, name);
  b.remap = standIn;
  emit(b, coarse);
  b.remap = undefined;
  emit(b, full);
  const m = b.finish().children[0] as THREE.Mesh, g = m.geometry;
  m.name = `lm-supertrees-${name}`;
  const ix = g.index!.array, info = g.attributes.lmInfo.array;
  let split = 0;
  while (split < ix.length && standIdx.has(info[ix[split] * 3])) split += 3;
  const total = ix.length;
  m.userData.cell = { coarse: split / 3, full: (total - split) / 3 };
  setRangeSwitch(m, { origin: ORIGIN, points: o.trees, reach: o.reach, lift: 40, zoom: 1.8, hold: 0.08, near: [split, total - split], far: [0, split] });
  return m;
}

/** Tier detail for one cell, drawn only near the camera and never in reflections. */
export function detailMesh(name: string, o: CellOpts, fn: (e: Emit) => void): THREE.Mesh {
  const b = new MeshBuilder(0, name);
  emit(b, fn);
  const m = b.finish().children[0] as THREE.Mesh;
  m.name = `lm-supertrees-${name}-detail`;
  m.userData.noReflection = true; m.userData.probe = false;
  setRangeSwitch(m, { origin: ORIGIN, points: o.trees, reach: o.reach, lift: 40, zoom: 1.8 });
  return m;
}
