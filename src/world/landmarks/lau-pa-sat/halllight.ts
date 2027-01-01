// The hall's light after dusk, spliced into the shader in look.ts.
// To swap in another source of irradiance, replace this module's four exports:
//  - LIGHT_PARS and lightUniforms(): declarations and uniforms. Only one sampler is free.
//  - lightGather(): runs before the fill is computed. `lpsCut` is true on pierced ironwork.
//  - lightMix(): runs after it and writes `irr` (irradiance) and `lpsAdd` (highlights).
// Both bodies can read lp, ln, fc, Vl, Rf, role, kind, wgt, par, alb, ao, contact, up, pend, spill,
// night, lpsOn, street, nightK, wash and comp. `full` set true skips the hand-shaped fill.
import type * as THREE from 'three';
import { FIELD_PARS, lightField } from './lightfield';
import { A } from './plan';

const f = (v: number) => v.toFixed(4);

export const LIGHT_PARS = FIELD_PARS;
export const lightUniforms = (): Record<string, THREE.IUniform> => ({ uLpsField: { value: lightField() } });

export const lightGather = () => /* glsl */`
  if (lpsCut) { mapF = vec3(0.3, 0.28, 0.26) * (0.5 + spill); mapR = vec3(0.5) * (0.6 + pend); }
  else if (role < 11 && lpsOn > 0.0) { mapF = lpsLit(lp.xz + ln.xz * 0.5, 0.0); if (!isFloor) mapR = lpsLit(lp.xz, 1.0); }
  // Ceilings and self-lit boards ignore direct light; ceilings keep only the uplights.
  if (role < 11 && role != 6 && night > 0.01 && fc.y < ${f(A + 1)}) {
    if (isFloor) lpsFloorGloss(lp, Vl, spec, frontS);
    else if (kind != 3) lpsDirect(lp, ln, Rf, shine > 0.0, true, direct, frontL, spec, capL);
    else capL = lpsCaps(lp, ln);
  }
  // With the fittings fully on, the hand-shaped fill below is replaced.
  bool full = lpsOn >= 1.0 && role != 13 && fc.y < ${f(A + 1)};
`;

export const lightMix = () => /* glsl */`
  if (role != 13 && lpsOn > 0.0 && fc.y < ${f(A + 1)}) {
    vec3 lc = mix(vec3(1.0, 0.96, 0.92), vec3(1.3, 0.8, 0.38), street);
    vec3 tintS = mix(vec3(1.0), vec3(1.3, 0.85, 0.5), street);
    vec3 fx;
    if (isFloor) {
      // Even light across the lit floor; unlit corners stay dark, and from the street the pools keep their contrast.
      vec3 q = lpsSat(mapF, 0.8);
      float l = max(dot(q, vec3(0.3, 0.59, 0.11)), 1e-3);
      float even = 0.8 * pow(l, 0.85) * smoothstep(0.0, 0.5, l);
      fx = mix(q * (even / l), pow(q, vec3(1.6)) * 0.6, street);
    }
    else {
      // ambient follows the light around this spot, so recesses away from fittings go dark
      vec3 amb = mix(mapF * 0.45, mapR * 0.22, smoothstep(2.0, 7.0, lp.y)) * (0.75 + 0.25 * ln.y);
      vec3 capC = vec3(1.15, 1.0, 0.85);
      if (kind == 3) fx = (mapR * 0.62 + vec3(0.04, 0.044, 0.048)) * (par > 0.5 ? 1.0 : 0.85 + 0.2 * ln.y) + capC * capL * 0.08;
      else if (kind == 1) fx = amb * 0.3 + lc * direct * 0.3 + frontL * 0.7 + capC * capL * 3.0;
      else if (kind >= 14) fx = amb * 0.8 + vec3(0.05) * (0.6 + 0.4 * ln.y) + lc * direct * 0.7 + frontL * 1.2;
      else fx = (amb + lc * direct * 0.8 + frontL * 1.1 + mapR * 0.3 * up) * 0.75 + capC * capL * 0.08;
      fx *= mix(1.0, wgt, kind == 1 ? 0.3 : 0.8);
    }
    fx = fx * tintS * nightK + wash * night * 0.8;
    irr = mix(irr, fx, lpsOn);
    float occ = mix(0.3, 1.0, contact) * (0.3 + 0.7 * ao);
    if (isFloor) {
      float fr = 0.2 + 0.8 * pow(1.0 - clamp(Vl.y, 0.0, 1.0), 3.0);
      // broad sheen from the lit ceiling where the reflected ray meets it
      vec3 ceilS = lpsLit(lp.xz + Rf.xz / max(Rf.y, 0.25) * 8.0, 1.0);
      lpsAdd = (lc * spec * 0.14 + frontS * 0.07 + ceilS * 0.035) * fr * occ * lpsOn * comp;
    } else lpsAdd = mix(lc, alb * 3.0 + 0.2, 0.4) * spec * shine * 0.4 * occ * night * comp;
    if (kind == 1) lpsAdd += vec3(0.045, 0.045, 0.038) * min(capL, 1.0) * lpsOn * comp;
  }
`;
