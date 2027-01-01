import * as THREE from 'three';

type Shader = THREE.WebGLProgramParametersWithUniforms;
export type Patch = (shader: Shader) => void;

export const isBuiltinLit = (m: THREE.Material) => {
  const a = m as any;
  return !a.isShaderMaterial && !a.isNodeMaterial && !!a.isMaterial && !a.isShadowMaterial;
};

/** Clone a material, keeping its compile hook and defines, and append another patch. */
export function patchedClone<T extends THREE.Material>(src: T, id: string, patch: Patch, r?: THREE.WebGLRenderer): T {
  const ud = src.userData;
  src.userData = {};
  let c: T;
  try { c = src.clone(); } finally { src.userData = ud; }
  c.userData = { ...ud, shared: false };
  const a = src as any, b = c as any;
  if (a.defines) b.defines = { ...a.defines };
  if (a.isShaderMaterial) b.uniforms = { ...a.uniforms };
  // Runtime uniform values a render hook stored on the material follow the source.
  const hook = src.onBeforeCompile.bind(src);
  b.onBeforeRender = (...args: any[]) => (src.onBeforeRender as any)(...args);
  b.onBeforeCompile = (s: Shader, rr: THREE.WebGLRenderer) => {
    hook(s, rr);
    const live = r ? (r.properties.get(src) as any).uniforms : undefined;
    if (live) for (const k in s.uniforms) if (live[k] && typeof live[k] === 'object' && 'value' in live[k] && patchedKeys(src, k, live[k])) s.uniforms[k] = live[k];
    patch(s);
  };
  b.customProgramCacheKey = () => `${src.customProgramCacheKey()}|${id}`;
  return c;
}
/** Only custom uniforms are linked; built-in ones are refreshed from the clone's properties. */
function patchedKeys(_src: THREE.Material, k: string, u: any) {
  return !BUILTIN.has(k) && u.value !== undefined;
}
const BUILTIN = new Set(Object.keys({ ...THREE.ShaderLib.physical.uniforms, ...THREE.ShaderLib.basic.uniforms, ...THREE.ShaderLib.lambert.uniforms, ...THREE.ShaderLib.phong.uniforms, ...THREE.ShaderLib.toon.uniforms, ...THREE.ShaderLib.points.uniforms }));

/** Append a patch in place, preserving any earlier hook. */
export function chainPatch<T extends THREE.Material>(m: T, id: string, patch: Patch): T {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
  const base = m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? () => key : m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => { prev.call(m, s, r); patch(s); };
  m.customProgramCacheKey = () => `${base()}|${id}`;
  return m;
}
