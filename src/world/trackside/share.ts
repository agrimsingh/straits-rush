// Decals and fences are lit alike, so they draw with one program. Each keeps its own material, name
// and render state, and a uniform picks the surface code.
import type * as THREE from 'three';

export const KIND_DECL = 'uniform int uTsKind;\n';
/** Only front faces reach the shader of a culled member, so following the facing changes nothing there. */
export const BOTH_SIDES = '#ifndef DOUBLE_SIDED\n#define DOUBLE_SIDED\n#endif\n';

const groups = new WeakMap<THREE.Material, readonly string[]>();
export const joinGroup = (m: THREE.Material, names: readonly string[]) => { groups.set(m, names); };
/** Names of the materials `m` shares a program with, itself included, or null when it has its own. */
export const sharedWith = (m: THREE.Material): readonly string[] | null => groups.get(m) ?? null;
