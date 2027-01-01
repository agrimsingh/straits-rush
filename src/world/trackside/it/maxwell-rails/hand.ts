// Takes the crowd barriers and chevron boards that the Smith Street dressing leaves on Banda Street out of its
// merged meshes. They stay drawn as one mesh of their own until the Maxwell boundary replaces it.
import * as THREE from 'three';
import { Buf, G, STRIDE, mergeBufs } from '../../../lookdev/stretch/dress/geo';
import type { Layer, Route } from '../../../lookdev/stretch/dress/site';
import { seam } from '../chinatown-d/hand';
import { BANDA, FLAG, openOf } from './flag';

export const handed: { mesh: THREE.Mesh | null; from: number; left: number } = { mesh: null, from: BANDA[0], left: BANDA[0] };

/** Removes the barrier past `BANDA[0]` from `list` and returns it. */
export function handBanda<C extends { layer: Layer; g: G }>(list: C[], R: Route, raw: URLSearchParams): Buf | null {
  handed.mesh = null;
  if (!openOf(raw.get(FLAG))) return null;
  const from = (handed.from = seam(R, -1, BANDA[0])), left = (handed.left = seam(R, 1, BANDA[0]));
  const c = R.p((from + R.s1) / 2, 0), reach = (R.s1 - from) / 2 + 15;
  const out: Buf[] = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const k = list[i]!;
    if (k.layer !== 'barrier') continue;
    const b = k.g.b, a = b.a, I = b.idx, yes = new Buf(), no = new Buf();
    const maps = [new Int32Array(b.n).fill(-1), new Int32Array(b.n).fill(-1)];
    for (const o of [yes, no]) { o.a = new Float32Array(b.n * STRIDE); o.idx = new Uint32Array(b.ni); }
    for (let t = 0; t < b.ni; t += 3) {
      const p = I[t]! * STRIDE, q = I[t + 1]! * STRIDE, r = I[t + 2]! * STRIDE;
      const x = (a[p]! + a[q]! + a[r]!) / 3, z = (a[p + 2]! + a[q + 2]! + a[r + 2]!) / 3;
      let take = false;
      if (Math.abs(x - c[0]) < reach && Math.abs(z - c[2]) < reach) { const l = R.loc(x, z); take = l.s > (l.offset > 0 ? left : from); }
      const o = take ? yes : no, map = maps[take ? 0 : 1]!;
      for (let j = t; j < t + 3; j++) {
        const v = I[j]!;
        if (map[v]! < 0) { map[v] = o.n; o.a.set(a.subarray(v * STRIDE, (v + 1) * STRIDE), o.n++ * STRIDE); }
        o.idx[o.ni++] = map[v]!;
      }
    }
    if (!yes.ni) continue;
    out.push(yes);
    if (no.ni) list[i] = { ...k, g: new G(no) }; else list.splice(i, 1);
  }
  return out.length ? mergeBufs(out) : null;
}

/** Adds the handed barrier to the dressing. Returns what clears the handover. */
export function keepBanda(root: THREE.Object3D, b: Buf, mat: THREE.Material, cast: boolean) {
  const m = new THREE.Mesh(b.geometry(), mat);
  m.name = 'it-maxwell-rails-stock'; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = cast; m.userData.shadowCascades = 2;
  root.add(m); handed.mesh = m;
  return () => { if (handed.mesh === m) handed.mesh = null; };
}
