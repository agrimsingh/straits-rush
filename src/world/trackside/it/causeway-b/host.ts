// Works with the floodlit Flyer loop stretch: borrows its spectator cast and clears its planting.
import * as THREE from 'three';
import type { CrowdSpot } from '../../../crowds/api';
import { Rng, type V } from '../../../lookdev/stretch/dress/geo';
import type { Track } from '../../../../sim/track';
import type { Grown } from '../../../lookdev/stretches/flyer/install';
import { SYSTEM } from '../../../lookdev/stretches/flyer/plan';
import { FLYER_SPAN, handover } from '../../../vegetation/nightform-b/gate';
import { flyer } from '../../../vegetation/nightform-b/layout';

/** Ground a structure takes, in its own frame. */
export interface Plot { o: V; x: V; z: V; x0: number; x1: number; z0: number; z1: number; box: THREE.Box3; keep?: boolean }

export function inPlot(q: Plot, x: number, z: number, pad = 0) {
  const dx = x - q.o[0], dz = z - q.o[2], u = dx * q.x[0] + dz * q.x[2], w = dx * q.z[0] + dz * q.z[2];
  return u > q.x0 - pad && u < q.x1 + pad && w > q.z0 - pad && w < q.z1 + pad;
}

export const hostOf = (root: THREE.Object3D) => root.getObjectByName(SYSTEM);

/** Where the replanted avenue trees stand, read from their own plan so it is known before they grow. */
export function trunksOf(t: Track, ground: (x: number, z: number, y: number) => { y: number; kind: string } | null, building: (x: number, z: number, r: number) => boolean) {
  const at = (s: number, l: number, h = 0): V => { const p = t.pointAt(0, s, l); return [p.x, p.y + h, p.z]; };
  const out = (s: number, side: number, e: number, h = 0) => at(s, side * (t.sampleAt(0, s).halfWidth + e), h);
  return flyer({ out, at, ground, building }, FLYER_SPAN, handover.flyer).plants.map((q) => ({ s: q.s, side: q.side, e: (q.front ?? 0) + 2 }));
}

/** Hide the host's trees, hedges and shrubs on these plots. Returns the undo. */
export function clearHost(host: THREE.Object3D, plots: Plot[]): () => void {
  const undo: (() => void)[] = [];
  for (const t of (host.userData.grove ?? []) as Grown[]) {
    if (!plots.some((q) => inPlot(q, t.p[0], t.p[2], q.keep ? 0.5 : 2.5))) continue;
    for (const [g, a, b] of t.parts) {
      const I = g?.index; if (!I) continue;
      const arr = I.array as Uint32Array, keep = arr.slice(a, b);
      arr.fill(keep[0], a, b); I.addUpdateRange(a, b - a); I.needsUpdate = true;
      undo.push(() => { arr.set(keep, a); I.addUpdateRange(a, b - a); I.needsUpdate = true; });
    }
  }
  const box = new THREE.Box3(); for (const q of plots) box.union(q.box);
  for (const o of host.children) {
    const m = o as THREE.Mesh;
    if (m.name !== 'flyer-solid' && m.name !== 'flyer-leaves') continue;
    const S = m.geometry.attributes.dSurf, P = m.geometry.attributes.position, I = m.geometry.index;
    if (!S || !I) continue;
    // Hedge bodies (surface 5) and low leaf cards only; the footway and its rail stay.
    const src = I.array, keep: number[] = [];
    for (let i = 0; i < src.length; i += 3) {
      const a = src[i], b = src[i + 1], c = src[i + 2], id = Math.round(S.getX(a));
      if (id === 5 || id >= 100) {
        const x = (P.getX(a) + P.getX(b) + P.getX(c)) / 3, y = (P.getY(a) + P.getY(b) + P.getY(c)) / 3, z = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3;
        if (x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z && plots.some((q) => y < q.o[1] + 2.6 && inPlot(q, x, z, 0.8))) continue;
      }
      keep.push(a, b, c);
    }
    if (keep.length === src.length) continue;
    m.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
    undo.push(() => m.geometry.setIndex(I));
  }
  const fans = (host.getObjectByName('flyer-crowd') as THREE.Mesh | undefined)?.geometry as THREE.InstancedBufferGeometry | undefined;
  const P = fans?.attributes.iPos as THREE.InstancedBufferAttribute | undefined;
  if (P) {
    const a = P.array as Float32Array;
    for (let i = 0; i < fans!.instanceCount * 4; i += 4) {
      if (!plots.some((q) => inPlot(q, a[i], a[i + 2], 0.3))) continue;
      const y = a[i + 1]; a[i + 1] = y - 500; P.needsUpdate = true;
      undo.push(() => { a[i + 1] = y; P.needsUpdate = true; });
    }
  }
  return () => { for (const f of undo.reverse()) f(); };
}

/**
 * Spectators drawn with the host's own cast and material, so they match the crowd at the barrier
 * and add one draw call and no shader.
 */
export function hostCrowd(host: THREE.Object3D, spots: CrowdSpot[], level: number, shade?: Map<CrowdSpot, number>): THREE.Mesh | null {
  const src = host.getObjectByName('flyer-crowd') as THREE.Mesh | undefined;
  const G0 = src?.geometry as THREE.InstancedBufferGeometry | undefined;
  if (!src || !G0?.instanceCount || !spots.length) return null;
  const A = (n: string) => G0.attributes[n].array as Float32Array;
  const who0 = A('iWho'), shirt0 = A('iShirt'), N = G0.instanceCount, n = spots.length, R = new Rng(311);
  const pos = new Float32Array(n * 4), who = new Float32Array(n * 4), key = new Float32Array(n * 4), shirt = new Float32Array(n * 4);
  spots.forEach((s, i) => {
    const j = R.i(N), face = s.heading + Math.PI, fx = Math.sin(face), fz = Math.cos(face);
    const sit = s.seatHeight !== undefined;
    // Seated figures sink behind the row in front.
    pos.set([s.pos.x, s.pos.y - (sit ? 0.42 : 0), s.pos.z, face], i * 4);
    who.set([who0[j * 4], R.next(), s.style === 'staff' ? 0 : R.r(0.3, 0.8), who0[j * 4 + 3]], i * 4);
    const l = Math.hypot(1, 0.7);
    key.set([fx / l, 0.7 / l, fz / l, level * R.r(0.85, 1.1) * (sit ? 0.9 : 1) * (shade?.get(s) ?? 1)], i * 4);
    if (s.style === 'staff') shirt.set([1.6, 0.45, 0.08, shirt0[j * 4 + 3] || 0.2], i * 4);
    else shirt.set(shirt0.subarray(j * 4, j * 4 + 4), i * 4);
  });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', G0.attributes.position.clone()); g.setIndex(G0.index!.clone());
  for (const [name, a] of [['iPos', pos], ['iWho', who], ['iKey', key], ['iShirt', shirt]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(g, src.material); m.name = 'tracks-it-causeway-b-crowd'; m.frustumCulled = false; m.userData.noReflection = true;
  return m;
}
