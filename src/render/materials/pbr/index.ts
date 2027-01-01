// Shared scanned-PBR library. See README.md beside this file.
import type * as THREE from 'three';
import { decorateMaterial, lookTuning } from '../../lighting/shared/hooks';
import type { RenderContext } from '../../lighting/shared/state';
import { attachPbr } from './attach';
import { DECAL_NAMES, decalDefs, decalIndex, glslName, SCAN_NAMES, scanDefs, scanIndex } from './catalog';
import { PBR_HOSTS, PBR_STRETCH } from './config';
import { createDecalBatch } from './decals';
import { pbrGlsl } from './glsl';
import { decoratePbr, pbrRoleOf } from './hosts';
import { getPbrRegion, loadPbr, pbrCoverAt, pbrStats, pbrUniforms, setPbrEnabled, setPbrQuality, setPbrRegion, streamPbrHigh } from './store';

export { attachPbr, type PbrAttach } from './attach';
export { DECAL_NAMES, decalIndex, LANDMARK_SCANS, SCAN_ALIASES, SCAN_NAMES, scanIndex, type DecalName, type ScanName } from './catalog';
export { PBR_HOSTS, PBR_REGION, PBR_STRETCH, type PbrRegion } from './config';
export { createDecalBatch, decalMaterial, type DecalBatch, type DecalSpec } from './decals';
export { pbrGlsl } from './glsl';
export { LIBRARY_SCANS } from './library';
export { loadPbr, onPbrLoaded, pbrCoverAt, pbrSettled, pbrStats, pbrUniforms, setPbrEnabled, setPbrRegion, streamPbrHigh } from './store';
export { DECALS, PBR_SOURCES, SCANS, type DecalDef, type ScanDef } from './table';

export const listScans = () => SCAN_NAMES.map((name, index) => ({ name, index, glsl: `PBR_${glslName(name)}`, ...scanDefs[index]! }));
export const listDecals = () => DECAL_NAMES.map((name, index) => ({ name, index, glsl: `PBRD_${glslName(name)}`, ...decalDefs[index]! }));

/** The same API as one object, also published as the 'pbr' service. */
export const pbr = {
  glsl: pbrGlsl, uniforms: pbrUniforms, stats: pbrStats,
  scanIndex, decalIndex, listScans, listDecals, attach: attachPbr, createDecalBatch,
  load: loadPbr, streamHigh: streamPbrHigh, coverAt: pbrCoverAt, region: getPbrRegion, setRegion: setPbrRegion, setEnabled: setPbrEnabled,
};

let active = false;
const early: [THREE.Material, string][] = [];
export const pbrActive = () => active;

/** Called for every material passed through applyRenderHooks. */
export function offerPbr(m: THREE.Material, kind?: unknown) {
  const role = pbrRoleOf(m, kind);
  if (!role) return;
  if (active) decorateMaterial(m, role);
  else if (early.length < 256) early.push([m, role]);
}

interface GameLike { params?: { raw: URLSearchParams }; services?: { get(k: string): unknown; provide(k: string, v: unknown): void } }
type Hook = (m: THREE.Material, info: unknown) => THREE.Material | void;
let played = 0;

export function startPbr(ctx: RenderContext) {
  const game = (ctx as RenderContext & { game?: GameLike }).game;
  const q = game?.params?.raw;
  const off = q?.get('pbr') === '0' || (q?.get('without') ?? '').split(',').includes('render-pbr');
  if (off || typeof document === 'undefined') return;
  if (q?.get('pbr') === 'stretch') setPbrRegion(PBR_STRETCH);
  for (const k of (q?.get('pbroff') ?? '').split(',')) if (k in PBR_HOSTS) PBR_HOSTS[k as keyof typeof PBR_HOSTS] = false;
  active = true; played = 0;
  setPbrQuality(ctx.env.quality);
  if (!lookTuning.decorators.includes(decoratePbr)) lookTuning.decorators.push(decoratePbr);
  for (const [m, role] of early.splice(0)) decorateMaterial(m, role);
  game?.services?.provide('pbr', pbr);
  const prev = game?.services?.get('landmarkMaterialHook') as Hook | undefined;
  if (game?.services && !(prev as { pbr?: boolean } | undefined)?.pbr) {
    const hook: Hook & { pbr?: boolean } = (m, info) => { const out = prev?.(m, info) || m; offerPbr(out); return out; };
    hook.pbr = true;
    game.services.provide('landmarkMaterialHook', hook);
  }
  (globalThis as { __pbr?: unknown }).__pbr = pbr;
  void loadPbr(ctx.renderer);
}

/** High mips start once play has been running for a moment. */
export function updatePbr(dt: number) {
  if (!active || played < 0) return;
  played += dt;
  if (played > 2) { played = -1; void streamPbrHigh(); }
}

export function stopPbr() {
  active = false;
  const i = lookTuning.decorators.indexOf(decoratePbr);
  if (i >= 0) lookTuning.decorators.splice(i, 1);
}
