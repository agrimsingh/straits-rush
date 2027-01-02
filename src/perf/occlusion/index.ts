import type * as THREE from 'three';
import { isWebKit } from '../../core/browser';
import type { GameParams } from '../../core/params';
import type { OcclusionSource, OcclusionStats } from './culler';

export interface OcclusionService {
  stats(): OcclusionStats;
  /** Switch culling at runtime; turning it back on starts from a clean slate. */
  setEnabled(on: boolean): void;
  reset(): void;
}

declare module '../../core/world-types' {
  interface ServiceMap { perfOcclusion: OcclusionService }
}

type GateParams = Pick<GameParams, 'raw' | 'manual' | 'cam' | 'view' | 'sandbox'>;

/**
 * Why culling stays off, or null. Results depend on GPU timing, so captures keep every draw.
 * `occlusion=0` disables; `occlusion=1` also enables it for fixed `cam` and `view` shots taken live.
 */
export function occlusionBlock(p: GateParams, webkit = isWebKit()): string | null {
  const q = p.raw, v = q.get('occlusion')?.toLowerCase();
  if (v !== undefined && ['0', 'false', 'off', 'no'].includes(v)) return 'occlusion=0';
  if (p.manual || (q.has('capture') && !['0', 'false', 'off', 'no'].includes(q.get('capture')!))) return 'capture';
  if (p.sandbox !== undefined || q.has('sandbox') || q.has('scene')) return 'sandbox';
  if (v === '1') return null;
  // WebKit can deadlock in `endQuery`.
  if (webkit) return 'webkit';
  if (p.cam || q.has('cam')) return 'cam';
  if (p.view || q.has('view')) return 'view';
  return null;
}

/**
 * Culling pays off only where many programs in one frame stall the GPU. That has been seen on
 * Apple's paravirtual GPU alone, so other GPUs keep every draw unless `occlusion=1` asks for it.
 */
export const occlusionWanted = (raw: URLSearchParams, renderer: string): boolean => raw.get('occlusion') === '1' || /paravirtual/i.test(renderer);

export const idleStats = (reason: string | null): OcclusionStats => ({ enabled: false, reason, tracked: 0, tested: 0, culled: 0, queries: 0, latency: 0, resets: 0, cpuMs: 0 });

export interface LandmarkLike { current: number; levels: ({ root: THREE.Object3D } | undefined)[]; def?: { update?: unknown; movers?: unknown } }

/** Meshes the landmark kit built or loaded, whose vertices stay inside their bounds. */
export function fixedLandmarkMesh(m: THREE.Mesh) {
  const u = m.userData;
  if (u.lmProxy || u.lmAnimated) return false;
  for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
    const d = mat?.userData;
    if (!d || (d.deformed && !d.lmFixed)) return false;
    // Signs carry no kind; the kit's patched standard material only changes shading.
    if (d.landmarkKind ? d.landmarkKind === 'custom' : !mat.customProgramCacheKey().startsWith('landmark-std-')) return false;
  }
  return true;
}

/** In animated landmarks only the merged geometry directly under the root is known to stay put. */
const stillLandmarkMesh = (m: THREE.Mesh) => fixedLandmarkMesh(m) && !!m.userData.lmStatic && !m.parent?.userData.lmGroup;

/** The level each loaded landmark shows. */
export function* landmarkSources(all: Map<string, LandmarkLike> | undefined): Generator<OcclusionSource> {
  if (!all) return;
  for (const [id, i] of all) {
    const root = i.current >= 0 ? i.levels[i.current]?.root : undefined;
    if (root) yield { id, root, accept: i.def?.update || i.def?.movers ? stillLandmarkMesh : fixedLandmarkMesh };
  }
}

export type { OcclusionSource, OcclusionStats };
