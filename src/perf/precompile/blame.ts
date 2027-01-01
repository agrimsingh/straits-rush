/** Names the objects behind programs that were compiled late. */
import type * as THREE from 'three';
import type { GlProgram } from './glBackend';
import { isDrawable, type Drawable } from './variants';

export interface Blame { object: string; material: string }

/** `parent/child`, falling back to object types and the owning perf layer. */
export function describeObject(o: THREE.Object3D): string {
  const parts: string[] = [];
  let layer = '';
  for (let p: THREE.Object3D | null = o; p && p.parent; p = p.parent) {
    if (p.name && parts.length < 3 && !parts.includes(p.name)) parts.unshift(p.name);
    layer ||= p.userData?.perfLayer ?? '';
  }
  if (!o.name) parts.push(o.type);
  return (layer ? `${layer}:` : '') + parts.map((n) => n.replace(/:?[0-9a-f]{8}-[0-9a-f-]{27}/i, '').slice(0, 40)).join('/');
}

/** Unnamed custom shaders are told apart by their own uniforms or attributes. */
function describeMaterial(m: THREE.Material, o: Drawable): string {
  const name = m.name ? `${m.type} ${m.name}` : m.type;
  if (m.name || !(m as THREE.ShaderMaterial).isShaderMaterial) return name;
  const u = Object.keys((m as THREE.ShaderMaterial).uniforms ?? {}).filter((k) => !k.startsWith('sr'));
  const hint = (u.length ? u : Object.keys(o.geometry.attributes).filter((k) => k !== 'position')).slice(0, 3);
  return hint.length ? `${name}(${hint.join(',')})` : name;
}

/** Find which drawable under `root` owns each wanted program. */
export function findOwners(root: THREE.Object3D, wanted: Set<number>, props: (m: THREE.Material) => any, out: Map<number, Blame>, suffix = '') {
  let left = 0;
  for (const id of wanted) if (!out.has(id)) left++;
  const visit = (m: THREE.Material | null | undefined, o: Drawable) => {
    const programs = m && (props(m).programs as Map<string, GlProgram> | undefined);
    if (!programs) return;
    for (const p of programs.values()) if (wanted.has(p.id) && !out.has(p.id)) {
      out.set(p.id, { object: describeObject(o) + suffix, material: describeMaterial(m, o) });
      left--;
    }
  };
  const stack = [root];
  while (stack.length && left > 0) {
    const o = stack.pop()!;
    if (isDrawable(o)) {
      if (Array.isArray(o.material)) for (const m of o.material) visit(m, o); else visit(o.material, o);
      visit(o.customDepthMaterial, o); visit(o.customDistanceMaterial, o);
    }
    for (const c of o.children) stack.push(c);
  }
}

/** Fallback label from three's cache key, whose first field is the shader kind. */
export function describeProgram(p: GlProgram): string {
  const kind = p.cacheKey.split(',')[0];
  const k = /^\d+$/.test(kind) ? 'custom' : kind;
  return p.name ? `${p.name}` : k;
}
