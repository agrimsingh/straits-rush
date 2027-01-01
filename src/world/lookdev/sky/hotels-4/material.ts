import * as THREE from 'three';
import { FRAG_MAIN } from '../../../buildings/render/glsl';
import type { BuildingMaterials } from '../../../buildings/render/material';
import { NS_MAIN, NS_PARS } from './shader';

export const MAIN_AT = 'if (kind != 4) {';
export const AFTER_PARS = 'float gDeep; vec2 gT; float nb; float neutral; float probe; float street; float dim;\n};';

const CITY_FROM = 'if (kind == 0) {';
/** Facade shading of the shared program. Every site vertex takes the site's own path, so this copy drops it. */
const CITY = FRAG_MAIN.includes(CITY_FROM) && FRAG_MAIN.includes(MAIN_AT) ? FRAG_MAIN.slice(FRAG_MAIN.indexOf(CITY_FROM), FRAG_MAIN.indexOf(MAIN_AT)) : '';

/** Put the site shading in place of the city facades; null when the shared shader no longer fits. */
export function splice(src: string): string | null {
  if (!src.includes(MAIN_AT) || !src.includes(AFTER_PARS)) return null;
  const f = src.replace(AFTER_PARS, () => AFTER_PARS + NS_PARS);
  return CITY && f.includes(CITY + MAIN_AT) ? f.replace(CITY + MAIN_AT, () => NS_MAIN + MAIN_AT) : f.replace(MAIN_AT, () => NS_MAIN + MAIN_AT);
}

/** Copy of the shared building material that shades the site's own surfaces. */
export function siteMaterial(mats: BuildingMaterials, k: THREE.Vector4, d: THREE.Vector4, e: THREE.Vector4): THREE.MeshStandardMaterial {
  const base = mats.opaque, m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  m.name = 'hotels-4'; m.shadowSide = THREE.FrontSide; m.userData.pbr = 'own';
  m.onBeforeCompile = (s, r) => {
    base.onBeforeCompile(s, r);
    s.uniforms.nsK = { value: k }; s.uniforms.nsD = { value: d }; s.uniforms.nsE = { value: e };
    const f = splice(s.fragmentShader);
    if (f === null) { console.warn('[hotels-4] building shader changed'); return; }
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => base.customProgramCacheKey() + '|hotels-4';
  return m;
}

/** Follow the day and night variants of the shared material. */
export function syncDefines(mats: BuildingMaterials, m: THREE.MeshStandardMaterial) {
  const d = mats.opaque.defines ?? {}, c = m.defines ?? {};
  if (('B_DAY' in d) === ('B_DAY' in c) && ('B_NIGHT' in d) === ('B_NIGHT' in c)) return;
  m.defines = { ...d }; m.needsUpdate = true;
}
