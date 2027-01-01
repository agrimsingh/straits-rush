// Removes repeated and unused work from the physical vehicle shaders. A rewrite whose text is missing is left out.

/** The shared shade fill asks for the same sun reading a little later in the same pixel. */
export function shareOpenSun(s: string): string {
  const a = 'if (rlDay > 0.0) rlOpen = srOpenSun(srWorld, 2.8);', b = 'srOpenSun(vSunShadowWorldPosition.xyz, 2.8)', d = 'float rlOpen = 1.0;';
  if (!s.includes(a) || !s.includes(b) || !s.includes(d)) return s;
  return s.replace(d, `${d} bool rlSunGot = false;`)
    .replace(a, 'if (rlDay > 0.0) { rlOpen = srOpenSun(srWorld, 2.8); rlSunGot = true; }')
    .replace(b, '(rlSunGot ? rlOpen : srOpenSun(vSunShadowWorldPosition.xyz, 2.8))');
}

const START = '{\n  vec3 tr = rlTransfer();', END = '  sheenSpecularDirect *= gain.x; sheenSpecularIndirect *= ao * gain.y;\n  #endif\n}';
/** Stretches of the light block that the clearcoat reads. */
const COAT: [string, string][] = [
  ['  vec3 tr = rlTransfer();', '  vec3 alb ='],
  ['  vec3 irr = irradiance', '  vec3 dome = top0'],
  ['  float shade = rlDay', '  vec3 skyD ='],
  ['  vec3 sunR = rlSunIn', '  // Faces turned from the sun'],
  ['  vec3 spill = mix(', '  if (rlDim > 0.0) {'],
  ['  vec3 sky = top0', '  vec3 F = EnvironmentBRDF'],
  ['  vec3 glowR =', '  if (rlDim > 0.0) {'],
  ['  float top = RL_TOP', '  vec3 dif = reflectedLight'],
  ['  #ifdef USE_CLEARCOAT\n  {', '  #ifdef USE_SHEEN'],
];

/**
 * At full dusk the dusk light replaces what the light block gathered. Only the clearcoat still reaches the
 * result, through the remainder the dusk stage keeps, so clearcoated materials run just that part.
 */
export function skipUnderDusk(s: string): string {
  const g = /#elif (defined\(SR_LIT\) && defined\(SR_DUSK\)[^\n]*)\nif \(srBound && SRD0\.w > 0\.0 && srIndoorMix < 0\.75 && dot\(srWorldN, srWorldN\) > 0\.25\) \{/.exec(s);
  const a = s.indexOf(START), b = a < 0 ? -1 : s.indexOf(END, a);
  if (!g || b < 0 || !s.includes('rlDuskLamps(dP')) return s;
  const L = s.slice(a, b + END.length);
  let coat = '', at = 0;
  for (const [from, to] of COAT) {
    const i = L.indexOf(from, at), j = i < 0 ? -1 : L.indexOf(to, i + from.length);
    if (j < 0) return s;
    coat += L.slice(i, j); at = j;
  }
  const head = `bool rlDuskAll = false;\n#if ${g[1]} && defined(SRD_BODY) && defined(STANDARD) && !defined(SRD_COMPACT) && !defined(USE_TRANSMISSION)\nrlDuskAll = srBound && SRD0.w >= 1.0 && srIndoorMix <= 0.3 && dot(srWorldN, srWorldN) > 0.25;\n#endif\n`;
  return s.slice(0, a) + head + `if (!rlDuskAll) ${L}\n#if defined(USE_CLEARCOAT) && defined(SR_DUSK)\nelse if (material.clearcoat > 0.0) {\n${coat}}\n#endif\n` + s.slice(b + END.length);
}

export const trimPhysical = (s: string) => skipUnderDusk(shareOpenSun(s));
