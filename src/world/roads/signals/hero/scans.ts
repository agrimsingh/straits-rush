// Optional link to the shared scanned-PBR library. The glob is empty in builds without it.
import type * as THREE from 'three';

export interface Scans { pbrGlsl: string; pbrUniforms: Record<string, THREE.IUniform>; loadPbr?: (r?: THREE.WebGLRenderer) => unknown }

const found = import.meta.glob<Scans>('../../../../render/materials/pbr/index.ts', { eager: true });

/** The shared scans, or null when they are absent or switched off with ?pbr=0. */
export function sharedScans(renderer: THREE.WebGLRenderer | null): Scans | null {
  const s = Object.values(found)[0];
  if (!s?.pbrGlsl || !renderer || /[?&]pbr=0/.test(location.search)) return null;
  try { void Promise.resolve(s.loadPbr?.(renderer)).catch(() => {}); } catch { return null; }
  return s;
}
