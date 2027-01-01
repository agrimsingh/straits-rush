// Early exits for the field's shader stage. Each one skips work whose result is known to be zero.
import { FIELD_KARTS, FIELD_SLOT } from './glsl';

/** Box around every kart shadow: min x, min z, max x, max z. */
export const KART_BOX = FIELD_SLOT + 3 + FIELD_KARTS;

type Cut = [from: string, to: string];
/** A cut whose anchor is gone is left out, so edits to the stage stay valid. */
const cut = (src: string, cuts: Cut[]) => cuts.reduce((s, [a, b]) => (s.includes(a) ? s.replace(a, () => b) : s), src);

const GATE = 'if (srBound && SRF0.w > 0.0 && dot(srWorldN, srWorldN) > 0.25) {';
const AT = 'srFieldAt(srWorld + vec3(fN.x, 0.0, fN.z) * 0.8, fE, fL, fH);';
const KART = 'if (SRF1.y > 0.0 && fH < 2.5 && fN.y > 0.6) fVis = srFieldKarts(srWorld, fD);';
const SPEC = '    // Banks of several lamps: a broadened lobe, held down on rough ground so it stays dry.';
const SPEC_END = '    reflectedLight.directSpecular += fS;';

export function trimBody(src: string): string {
  let s = cut(src, [
    [GATE, `#ifdef SR_FIELD_ADOPT_BAND\nif (SRF_TAKE > 0.0)\n#endif\n${GATE}`],
    [KART, `vec4 fBox = srEnv[${KART_BOX}];\n    if (all(greaterThan(srWorld.xz, fBox.xy)) && all(lessThan(srWorld.xz, fBox.zw))) {\n    ${KART}\n    }`],
  ]);
  // Outside the field every output keeps its initial value.
  const end = s.lastIndexOf('}\n}\n#endif');
  if (s.includes(AT) && end > s.indexOf(AT)) s = (s.slice(0, end) + '}\n' + s.slice(end)).replace(AT, () => `${AT}\n  if (fE.a > 0.0) {`);
  if (s.includes(SPEC) && s.includes(SPEC_END) && s.includes('fRad * (fNoL * fVis * min(fC, 1.0) * fGain)')) {
    s = cut(s, [[SPEC, `    if (fNoL * fVis * fC > 0.0) {\n${SPEC}`], [SPEC_END, `${SPEC_END}\n    }`]]);
  }
  return s;
}
