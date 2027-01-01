import type * as THREE from 'three';
import { bindSharedUniforms, type CompileParams } from '../../../../render/lighting/shared';

/** Reversible onBeforeCompile layer over materials other teams own. */
export class Patches {
  private undo: (() => void)[] = [];
  private seen = new WeakSet<THREE.Material>();

  add(m: THREE.Material, id: string, uniforms: Record<string, THREE.IUniform>, apply: (s: CompileParams) => void) {
    if (this.seen.has(m)) return;
    this.seen.add(m);
    const ownC = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile'), ownK = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey');
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
    m.onBeforeCompile = (s, r) => { bindSharedUniforms(s.uniforms); prev.call(m, s, r); Object.assign(s.uniforms, uniforms); apply(s); };
    m.customProgramCacheKey = () => `${prevKey.call(m)}|merchant:${id}`;
    m.needsUpdate = true;
    this.undo.push(() => {
      const o = m as unknown as Record<string, unknown>;
      if (ownC) m.onBeforeCompile = prev; else delete o.onBeforeCompile;
      if (ownK) m.customProgramCacheKey = prevKey; else delete o.customProgramCacheKey;
      m.needsUpdate = true;
    });
  }

  restore() { for (const f of this.undo) f(); this.undo = []; this.seen = new WeakSet(); }
}

export const before = (src: string, tag: string, code: string) => src.replace(tag, () => `\n${code}\n${tag}`);
export const after = (src: string, tag: string, code: string) => src.replace(tag, () => `${tag}\n${code}\n`);
