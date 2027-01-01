import * as THREE from 'three';
import { fieldGlsl } from '../../../../render/lighting/step/night-field/api';
import { ASPHALT, HEAD, PROPS } from './glsl';
import { BEAM_NL } from '../../../../render/fx/lib/beam';
import { S1 } from './plan';

export interface RoadLook { karts: number; casts: number; rich: boolean }

const swap = (src: string, a: string, b: string) => src.replace(a, () => b);
/** Put `code` in front of the block that starts at `a`, skipping that block where `skip` holds. */
function gate(src: string, a: string, b: string, code: string) {
  const i = src.indexOf(a), j = i < 0 ? -1 : src.indexOf(b, i + a.length);
  return j < 0 ? null : `${src.slice(0, i)}if (tmK <= 0.0) {\n${src.slice(i, j)}\n}\n${code}${src.slice(j)}`;
}

const START = 'tsLight = tsStrip(uBake, buv, uBakeL, uSize.xy, 2.0, 0.0);';
const AUX = 'tsAux = tsStrip(uBake, buv, uBakeL, uSize.xy, 2.0, 1.0);';
const TARMAC = 'if (fam == 0) {\n  // A coarser second scale';
const DECAL_A = '#ifdef TS_HIGH\nif (onRoad > 0.5) for', DECAL_B = '\nif (fam == 0 || fam == 2) {';
const EDGE = 'if (fam == 0 || fam == 2) {\n  // Grit and dust';
const GRIME = 'if (shared0 > 0.0 && onRoad > 0.5 && dist < 60.0 && (fam == 0 || fam == 2)) {';
const LANES = 'if (off <= 0.0 && onRoad > 0.5 && fam == 0 && edgeD > -0.05 && dist < 450.0) {';
const LINE = 'if ((d > 0.0 ? vExt.x : vExt.z) > 0.5) {';
const CALM = 'if (uNight > 0.0 && fam != 4) pbrCalm(';
const NIGHT_R = 'if (uNight > 0.0 && fam == 0) rgh = clamp(';
const CITY_ATT = 'float att = win * win * srCityBeam(C, K, L) / (d2 + B.w);';
const CITY_ATT2 = 'if (K.w == 5.0) att = win * win * fxBeam(-d, C.xyz) * (1.0 / 60.0);';
const CITY_NL = `if (K.w == 5.0) NoL = ${BEAM_NL};`;
export const RICH_NL = 'if (nl <= 0.0) continue;\n    accD += E.rgb * nl;';
const AMB = 'float amb = mix(0.45, 0.85, poolK);';
const SHAPE = 'float shape = mix(0.7, 1.75, smoothstep(0.2, 1.5, e));';
const END = 'if (uWet > 0.0) { alb *= 1.0 - 0.4 * uWet;';
const AFTER_END = '#ifndef TS_HIGH\n    }\n#endif\n  }\n}\n';

/** Add the stretch's road shading to the compiled kit shader. `missed` lists anchors not found. */
export function patchRoad(src: string, look: RoadLook, endChunk = THREE.ShaderChunk.lights_fragment_end) {
  const missed: string[] = [];
  let s = src;
  const need = (name: string, r: string | null) => { if (r === null) missed.push(name); else s = r; return r !== null; };
  const rep = (name: string, a: string, b: string) => need(name, s.includes(a) ? swap(s, a, b) : null);
  const defs = look.rich ? '#define TM_RICH\n' : '';
  const head = src.indexOf('// One or two paving seams');
  if (!need('head', head < 0 ? null : src.slice(0, head) + defs + HEAD(look.karts, look.casts) + src.slice(head))) return { src, missed };
  // Fades out toward the end of the stretch, where the shared surface takes over.
  if (!rep('start', START, `tmK = off <= 0.0 && onRoad > 0.5 && fam0(id) ? 1.0 - smoothstep(${(S1 - 25).toFixed(1)}, ${S1.toFixed(1)}, t) : 0.0;\n${START}`)) return { src, missed };
  s = swap(s, 'float tmOcc', 'bool fam0(int id) { return id <= 2 || id == 9; }\nfloat tmOcc');

  need('wear', gate(s, DECAL_A, DECAL_B, ''));
  rep('asphalt', TARMAC, ASPHALT + TARMAC);
  s = swap(s, EDGE, 'if (tmK <= 0.0 && (fam == 0 || fam == 2)) {\n  // Grit and dust');
  s = swap(s, GRIME, 'if (tmK <= 0.0 && shared0 > 0.0 && onRoad > 0.5 && dist < 60.0 && (fam == 0 || fam == 2)) {');
  s = swap(s, LANES, 'if (tmK <= 0.0 && off <= 0.0 && onRoad > 0.5 && fam == 0 && edgeD > -0.05 && dist < 450.0) {');
  rep('lines', LINE, 'if (tmK <= 0.0 && (d > 0.0 ? vExt.x : vExt.z) > 0.5) {');
  s = swap(s, CALM, 'if (tmK <= 0.0 && uNight > 0.0 && fam != 4) pbrCalm(');
  s = swap(s, NIGHT_R, 'if (tmK <= 0.0 && uNight > 0.0 && fam == 0) rgh = clamp(');

  if (s.includes(CITY_ATT)) {
    s = swap(s, CITY_ATT2, `${CITY_ATT2}
      if (K.w == 5.0 && tmK > 0.0) att = mix(att, win * win * tmPool(-d, C.xyz) * tmBeam.x * tmBeam.w / (B.w + 60.0), tmK);`);
    s = swap(s, CITY_NL, `if (K.w == 5.0) NoL = mix(${BEAM_NL}, 0.3 * smoothstep(-0.2, 0.0, NoL), tmK);`);
  }
  if (endChunk.includes(RICH_NL)) {
    const c = swap(endChunk, RICH_NL, `if (kind > 0.5 && kind < 1.5 && tmK > 0.0) {
      int o = 2 + i * 3;
      vec4 A = uFxRich[o];
      float q = dot(A.xyz - srWorld, A.xyz - srWorld) / (A.w * A.w);
      accD += uFxRich[o + 1].rgb * tmPool(srWorld - A.xyz, uFxRich[o + 2].xyz) * (1.0 - q * q) * tmBeam.x * tmBeam.w * 0.5 * tmK;
      nl *= 1.0 - tmK;
    }
    ${RICH_NL}`);
    rep('rich', '#include <lights_fragment_end>', c);
  }
  // The truss wash replaces most of the baked pools; what is left keeps the kit's occlusion.
  rep('wash', AUX, `${AUX}\nif (tmK > 0.0) tsLight.rgb = mix(tsLight.rgb, (vec3(1.0, 0.93, 0.84) * tmWash(d, t, hw) + tsLight.rgb * 0.3) * uBakeGain, tmK);`);
  rep('amb', AMB, `${AMB}\n  amb = mix(amb, tmFlood.x, tmK);`);
  rep('shape', SHAPE, `${SHAPE}\n    shape = mix(shape, 1.0, tmK);`);

  if (rep('shadow', END, `tmGround(vW);\n${END}`)) {
    rep('shadow-after', AFTER_END, `${AFTER_END}{
${fieldGlsl('  tmCast = mix(tmCast, 1.0, srFieldW);')}  float vis = tmOcc * tmTouch * mix(1.0, tmCast, uNight);
  reflectedLight.indirectDiffuse *= vis;
  reflectedLight.indirectSpecular *= vis;
  float dv = mix(1.0, tmOcc, mix(tmShade.w, 0.8, uNight)) * tmTouch * tmCast;
  reflectedLight.directDiffuse *= dv;
  reflectedLight.directSpecular *= dv;
  // Deeper daylight shade on this stretch.
  reflectedLight.indirectDiffuse *= mix(1.0, tmWear.z, tmK * (1.0 - uNight));
}`);
  }
  return { src: s, missed };
}

const PROP_AT = 'if (pid == 20) {\n  // Boost markings';
export function patchProps(src: string) {
  return src.includes(PROP_AT) ? swap(src, PROP_AT, PROPS + PROP_AT) : swap(src, 'if (pid == 19) pid = 13;', `${PROPS.replace(/else $/, '')}\nif (pid == 19) pid = 13;`);
}
