import * as THREE from 'three';

type Src = THREE.WebGLProgramParametersWithUniforms;
type Uniforms = Record<string, THREE.IUniform>;

export function inject(src: string, chunk: string, code: string, where: 'before' | 'after' = 'after'): string {
  const tag = `#include <${chunk}>`;
  if (!src.includes(tag)) return src;
  return src.replace(tag, () => (where === 'after' ? `${tag}\n${code}\n` : `\n${code}\n${tag}`));
}

/** Chains a shader patch after whatever the material already does. */
export function chain(m: THREE.Material, id: string, uniforms: Uniforms, apply: (sh: Src) => void, extraKey: () => string = () => '') {
  const own = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile');
  const prev = own ? m.onBeforeCompile : null;
  const key = own || Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : '';
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, uniforms);
    apply(sh);
  };
  m.customProgramCacheKey = () => `${key}|${id}${extraKey()}`;
  m.needsUpdate = true;
}

/**
 * True when a global render hook (injected into three's chunks) or a per-material extension
 * consumes srWetMask to apply wetness. The declaration alone does not count.
 */
export function hostWets(material?: THREE.Material, frag?: string): boolean {
  if (material?.defines && 'SR_NO_SURFACE' in material.defines) return false;
  const c = THREE.ShaderChunk as unknown as Record<string, string>;
  const decl = c.clipping_planes_pars_fragment ?? '';
  if (!decl.includes('srWetMask')) return false;
  // Only surface-stage hooks wet materials; light hooks in later stages merely read the mask.
  const blocks = ((c.lights_fragment_begin ?? '') + '\n' + decl).split('#ifndef SR_NO_').slice(1);
  if (blocks.some((p) => p.startsWith('SURFACE') && /srWetMask|srWetness/.test(p.slice(0, Math.max(0, p.lastIndexOf('#endif')))))) return true;
  // A per-material extension that reads the environment wetness applies its own.
  return !!frag && /\bsrWetness\b/.test(frag.replace(/#define\s+sr\w+/g, ''));
}

/** Guarded assignment of the render kernel's per-fragment weather controls. */
export const SR_CONTROLS = /* glsl */ `
#ifdef SR_LIT
srWetMask = rdWetMask; srPorosity = rdPorosity; srPuddleMask = rdPuddleMask; srSurfaceHeight = rdHeight;
#ifdef SR_BAKE_API
// Fine occlusion goes through the shared contract, so bakes and probes respect it.
srAO = rdAO; rdAO = 1.0;
#endif
#endif`;
