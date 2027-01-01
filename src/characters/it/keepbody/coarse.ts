/** Coarser index lists over the same vertices, for bodies seen from far off. */
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

export const coarseReady = () => MeshoptSimplifier.ready;

/** `index` counts from the start of `pos`. Seams in the texture stay closed, so colours don't smear. */
export function coarser(index: Uint32Array, pos: Float32Array, uv: Float32Array, tris: number): Uint32Array {
  const want = tris * 3;
  if (index.length <= want * 1.1) return index;
  let [out] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, uv, 2, [0.5, 0.5], null, want, 0.25, ['Prune']);
  if (out.length > want * 1.3) {
    const [more] = MeshoptSimplifier.simplifyWithAttributes(out, pos, 3, uv, 2, [2, 2], null, want, 0.1, ['Permissive']);
    if (more.length >= 90) out = more;
  }
  return out.length >= 60 ? out : index;
}
