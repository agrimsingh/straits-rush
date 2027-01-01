/** Lean shading for distant figures: colours resolved per vertex, four varyings, diffuse lighting. */
const VARY = /* glsl */ `
varying vec4 vA; varying vec4 vB; varying vec4 vL; varying vec4 vK;
`;
export const LEAN_VPARS = VARY + /* glsl */ `
bool lhas(float bits, float b) { return mod(floor(bits / b + 0.01), 2.0) > 0.5; }
`;

/** Runs before crowdCity(). */
export const LEAN_VERT = /* glsl */ `
{
  int reg = int(aSkin.w + 0.5), mk = int(iA.z + 0.5);
  vec4 cv = LK(1), tp = LK(2), bt = LK(3), sk = LK(4), hr = LK(5), ac = LK(6), sc = LK(8);
  bool scarf = (mk & 8) != 0, rib = iC.w < -0.5;
  if (scarf || (rib && (mk & 1024) != 0)) hr.rgb = sc.rgb;
  if (rib && ac.w > 0.0) { cv.y = (0.9 - mix(0.95, 0.1, ac.w)) / 0.82; if (sc.w > 0.99) bt.rgb = tp.rgb; }
  vec3 top = tp.rgb, bot = bt.rgb;
  if (tp.w > 0.5) top = mix(top, tp.w < 1.5 ? (dot(top, vec3(0.33)) < 0.1 ? top + 0.1 : top * 0.55 + 0.03) : mix(top, ac.rgb, 0.6), 0.1);
  if (lhas(cv.w, 4.0)) top = mix(ac.rgb, top, 0.3);
  float ao = aInfo.z, e = 1.0;
  vec3 A = top, B = top;
  if (reg == 0) {
    A = hr.rgb; B = sk.rgb * 0.92;
    float line = gBind.z > 0.01 ? 1.565 : 1.645;
    e = gBind.y - line;
    if (scarf) e = gBind.z < -0.03 ? gBind.y - 1.64 : 1.0;
    else if (hr.w < 0.0) { e = gBind.z > 0.03 ? gBind.y - line : -1.0; A = mix(sk.rgb, hr.rgb, 0.6); }
    e *= 10.0;
  } else if (reg == 1) {
    A = top; B = bot; e = (gBind.y - (cv.z < 0.95 ? 0.9 : cv.z)) * 10.0;
  } else if (reg == 2) {
    A = lhas(cv.w, 4.0) && !lhas(cv.w, 64.0) ? ac.rgb : top; B = sk.rgb;
    e = cv.x > 0.96 ? 1.0 : (cv.x - gUV.x) * 10.0;
  } else if (reg == 3) {
    A = bot; B = sk.rgb;
    e = cv.y > 0.96 ? 1.0 : (cv.y - gUV.x) * 10.0;
    if (!rib && ac.w > 0.0) { float cov = (0.9 - mix(0.95, 0.1, ac.w)) / 0.82 - 0.1; if (cov > cv.y) { e = (cov - gUV.x) * 10.0; if (sc.w > 0.99) A = top * 0.8; } }
  } else if (reg == 4) A = B = sk.rgb;
  else if (reg == 5) A = B = LK(9).rgb;
  else if (reg == 6 || reg == 20) A = B = hr.rgb;
  else if (reg == 7 || reg == 12) A = B = sc.rgb;
  else if (reg == 8) { A = sc.w < 0.35 ? mix(bot, ac.rgb, tp.w > 0.5 ? 0.06 : 0.0) : bot; B = top; e = (gUV.x - sc.w) * 10.0; }
  else if (reg == 10 || reg == 11 || reg == 18 || reg == 19) A = B = LK(7).rgb;
  else if (reg == 14 || reg == 17 || reg == 13) A = B = vec3(0.1);
  else if (reg == 15) A = B = vec3(0.6, 0.55, 0.5);
  else if (reg == 16) A = B = LK(10).rgb;
  if (reg < 16) ao *= mix(0.8, 1.0, smoothstep(0.0, 1.0, gBind.y));
  ao = clamp(ao, 0.25, 1.0);
  int z = int(iC.x + 0.5);
  vec4 Z = uZoneA[z];
  float occ = 1.0;
  if (iX.y > 0.5 && reg < 16) occ = mix(0.5, 1.0, smoothstep(0.5, 1.4, gBind.y)) * (1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.07, abs(gBind.y - 1.47))));
  if (iC.y > 1.0 && (reg == 1 || reg == 2 || reg == 7)) A *= mix(0.9, 0.4, smoothstep(1.2, 1.3, gBind.y));
  float room = (0.35 + 0.95 * clamp(dot(gN, vec3(0.396, 0.88, 0.264)) * 0.6 + 0.4, 0.0, 1.0)) * mix(0.7, 1.1, smoothstep(0.0, 1.8, gBind.y));
  float k = mix(0.8, 1.0, ao) * occ;
  vA = vec4(A * k, e); vB = vec4(B * k, ao);
  vL = vec4(Z.rgb * room, Z.w);
  vK = vec4(uZoneB[z].x, iA.w, iX.x, min(iC.y, 1.0));
}
`;

export const LEAN_FPARS = VARY;

export const LEAN_FRAG = /* glsl */ `
if (vK.y < 0.999 || vK.z != 0.0) {
  float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vK.z > 0.0 ? dn >= vK.z : (vK.z < 0.0 && dn < -vK.z)) discard;
  if (dn > vK.y) discard;
}
diffuseColor.rgb = mix(vB.rgb, vA.rgb, clamp(vA.w / max(fwidth(vA.w), 0.02) + 0.5, 0.0, 1.0));
`;

export const LEAN_LIGHT = /* glsl */ `
#ifdef SR_LIT
srIndoorMix = vL.w; srSkyVis = vK.x; srLocalIrradiance = vL.rgb;
diffuseColor.rgb *= 1.0 - 0.2 * srWetness * vK.w * (1.0 - vL.w);
material.diffuseColor = diffuseColor.rgb;
#else
totalEmissiveRadiance += diffuseColor.rgb * vL.rgb * 0.318 * vB.w;
#endif
`;

export const LEAN_AO = /* glsl */ `
#ifdef SR_LIT
reflectedLight.directDiffuse += vCityD * material.diffuseColor * RECIPROCAL_PI;
reflectedLight.indirectDiffuse += vCityF * material.diffuseColor * RECIPROCAL_PI;
#endif
// A little extra ambient stands in for the specular and sheen of the full material.
reflectedLight.indirectDiffuse = (reflectedLight.indirectDiffuse * 1.04 + reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.05)) * 0.012) * vB.w;
`;
