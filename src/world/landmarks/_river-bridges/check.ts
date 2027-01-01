// Test helpers for the river-mouth bridges.
import * as THREE from 'three';
import { MeshBuilder, buildLod, type LandmarkBuild } from '../_kit/kit';
import { budgetFor, type EngineMeta, type Lod } from '../_kit/meta';
import { densify } from './deck';

/** Counts triangles whose winding disagrees with their normals. */
export function flipped(root: THREE.Object3D) {
  let bad = 0, all = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry.index) return;
    const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, I = g.index!;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < I.count; i += 3) {
      A.fromBufferAttribute(P, I.getX(i)); B.fromBufferAttribute(P, I.getX(i + 1)); C.fromBufferAttribute(P, I.getX(i + 2));
      B.sub(A); C.sub(A); B.cross(C);
      if (B.lengthSq() < 1e-10) continue;
      all++;
      n.set(0, 0, 0);
      for (let k = 0; k < 3; k++) n.add(A.fromBufferAttribute(N, I.getX(i + k)));
      if (n.dot(B) < 0) bad++;
    }
  });
  return { bad, all };
}
export const flippedIn = (fn: (b: MeshBuilder) => void) => { const b = new MeshBuilder(0); fn(b); return flipped(b.finish()); };

/** Lists problems driving each path: missing ground, steps or walls inside the corridor. */
export function driveProblems(m: EngineMeta, margin = 1.0): string[] {
  const c = m.collisions[0], out: string[] = [];
  for (const path of m.world.paths) {
    const pts = densify(path.points, 1);
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], d = pts[i + 1], p = pts[i];
      const l = Math.hypot(d[0] - a[0], d[2] - a[2]), tx = (d[0] - a[0]) / l, tz = (d[2] - a[2]) / l;
      const e = Math.max(0, path.width / 2 - margin);
      for (const o of [-e, 0, e]) {
        const q = { x: p[0] - tz * o, y: p[1], z: p[2] + tx * o };
        const g = c.groundAt!(q, 0.6);
        if (!g) { out.push(`${path.id}: no ground at ${i}/${o}`); break; }
        if (Math.abs(g.y - q.y) > 0.15) { out.push(`${path.id}: step at ${i}/${o}`); break; }
        const w = c.wallAt!({ ...q, y: g.y }, 0.6);
        if (w) { out.push(`${path.id}: ${w.kind} at ${i}/${o}`); break; }
      }
      if (out.length > 5) return out;
    }
  }
  return out;
}
export const lods = async (m: EngineMeta, b: LandmarkBuild) => Promise.all(([0, 1, 2] as Lod[]).map((l) => buildLod({ ...m, ...b }, l)));

export async function geometryProblems(m: EngineMeta, b: LandmarkBuild): Promise<string[]> {
  const out: string[] = [];
  (await lods(m, b)).forEach(({ root, stats }, l) => {
    const bud = budgetFor(m)[l];
    if (stats.tris > bud.tris * 0.95) out.push(`LOD${l} tris ${stats.tris}`);
    if (stats.drawCalls > bud.drawCalls) out.push(`LOD${l} draws ${stats.drawCalls}`);
    const f = flipped(root);
    if (f.bad > f.all * 0.002) out.push(`LOD${l} flipped ${f.bad}/${f.all}`);
    const box = new THREE.Box3().setFromObject(root), c = new THREE.Vector3(...m.bounds.center);
    root.traverse((o) => {
      const P = (o as THREE.Mesh).geometry?.attributes.position;
      if (P) for (let i = 0; i < P.count; i += 7) if (new THREE.Vector3().fromBufferAttribute(P, i).distanceTo(c) > m.bounds.radius) { out.push(`LOD${l} outside bounds`); break; }
    });
    if (Math.abs(box.max.y - m.height) > 2.5) out.push(`LOD${l} top ${box.max.y}`);
  });
  return out;
}
