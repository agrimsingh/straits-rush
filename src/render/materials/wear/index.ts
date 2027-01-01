// Shared roughness breakup and wear layer.
import type * as THREE from 'three';
import type { MaterialExtension } from '../../lighting/shared/shader';
import type { QualityTier, RenderContext } from '../../lighting/shared/state';
import { loadPbr } from '../pbr/store';
import { attachWear } from './attach';
import { wearGlsl } from './glsl';
import { libraryWear, offerWear, offerWearEarly, WEAR_HOSTS } from './hosts';
import { WEAR_CLASSES, WEAR_PRESETS, wearClass } from './presets';
import { addWearZone, setWearQuality, setWearStrength, updateWearZones, wearUniforms } from './state';

export { attachWear, type WearAttach } from './attach';
export { wearGlsl } from './glsl';
export { WEAR_HOSTS } from './hosts';
export { WEAR_CLASSES, WEAR_PRESETS, wearClass, type WearClass, type WearPreset, type WearPresetName } from './presets';
export { addWearZone, setWearStrength, wearUniforms, type WearZone, type WearZoneKind } from './state';

/** The same API as one object, also published as the 'wear' service. */
export const wear = {
  glsl: wearGlsl, uniforms: wearUniforms, classes: WEAR_CLASSES, presets: WEAR_PRESETS,
  attach: attachWear, classIndex: wearClass, addZone: addWearZone, setStrength: setWearStrength, updateZones: updateWearZones,
};

interface GameLike { params?: { raw: URLSearchParams }; services?: { provide(k: string, v: unknown): void } }
let active = false;
let unhook = () => {};

/** Automatic layer for a library material, or null. */
export const autoLibraryWear = (m: THREE.Material, id: string, groundY: number): MaterialExtension | null => (active ? libraryWear(m, id, groundY) : null);

export function startWear(ctx: RenderContext) {
  const game = (ctx as RenderContext & { game?: GameLike }).game;
  const q = game?.params?.raw;
  if (typeof document === 'undefined') return;
  game?.services?.provide('wear', wear);
  (globalThis as { __wear?: unknown }).__wear = wear;
  setWearQuality(ctx.env.quality);
  if (q?.get('wear') === '0') { setWearStrength(0); return; }
  setWearStrength(Number(q?.get('wear') ?? 1) || 1);
  for (const k of (q?.get('wearoff') ?? '').split(',')) if (k in WEAR_HOSTS) WEAR_HOSTS[k as keyof typeof WEAR_HOSTS] = false;
  active = true;
  void loadPbr(ctx.renderer);
  const r = ctx.renderer, draw = r.renderBufferDirect;
  r.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
    if (active) offerWear(material, object);
    draw.call(r, camera, scene, geometry, material, object, group);
  };
  // Attach before precompiling too, or the plain program is built and then replaced on the first draw.
  const compile = r.compile;
  const offer = (o: THREE.Object3D) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    if (Array.isArray(m)) for (const x of m) offerWearEarly(x, o); else offerWearEarly(m, o);
  };
  r.compile = (scene, camera, target) => {
    if (active) scene.traverse(offer);
    return compile.call(r, scene, camera, target);
  };
  unhook = () => { r.renderBufferDirect = draw; r.compile = compile; };
}

export function updateWear(ctx: RenderContext) { updateWearZones(ctx.camera.position); }
export function setWearTier(t: QualityTier) { setWearQuality(t); }
export function stopWear() { active = false; unhook(); unhook = () => {}; }
