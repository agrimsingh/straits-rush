/** Estimates the triangles the city draws in the worst view along a route. */
import * as THREE from 'three';
import { TREE_TRIS, type ChunkInfo } from '../../../src/phone/city/format';
import type { Track } from '../../../src/sim/track/track';

export const chunkTris = (c: ChunkInfo) => (c.kind === 'trees' ? c.n * TREE_TRIS[c.lod ?? 'far'] : c.i / 3);

export interface View { pos: THREE.Vector3; frustum: THREE.Frustum; s: number }

/** Chase-camera views sampled along the main route. */
export function views(track: Track, every = 40): View[] {
  const st = track.strips[0], cam = new THREE.PerspectiveCamera(62, 2, 0.5, 8000), out: View[] = [];
  const step = Math.max(1, Math.round(every / st.sp)), ahead = Math.round(30 / st.sp);
  for (let i = 0; i < st.n; i += step) {
    const j = st.closed ? st.ix(i + ahead) : Math.min(st.n - 1, i + ahead);
    if (j === i) break;
    cam.position.set(st.x[i], st.y[i] + 3, st.z[i]);
    cam.lookAt(st.x[j], st.y[j] + 4, st.z[j]);
    cam.updateMatrixWorld();
    out.push({ pos: cam.position.clone(), frustum: new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), s: i * st.sp });
  }
  return out;
}

/** Chunks drawn in one view, by the same distance rule as the runtime. */
export function seen(chunks: ChunkInfo[], v: View): ChunkInfo[] {
  const s = new THREE.Sphere();
  return chunks.filter((c) => {
    s.center.set(c.s[0], c.s[1], c.s[2]); s.radius = c.s[3];
    const d = s.center.distanceTo(v.pos) - c.s[3];
    return d < (c.far ?? Infinity) && d >= (c.from ?? -Infinity) && v.frustum.intersectsSphere(s);
  });
}

/** Most triangles drawn in any view along the route, before the runtime trims distant detail. */
export function peakTris(chunks: ChunkInfo[], vs: View[], keep: (c: ChunkInfo) => boolean = () => true) {
  let peak = 0;
  for (const v of vs) { let n = 0; for (const c of seen(chunks, v)) if (keep(c)) n += chunkTris(c); peak = Math.max(peak, n); }
  return peak;
}
