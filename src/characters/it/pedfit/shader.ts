/** Skinning and daylight shading for fitted pedestrians. */

import { UNPACK, UNPACK_BODY } from '../trim2/vertex';

/** Texels per figure: a header, then two per bone. */
export const BONE0 = 8, BONES = 22, ROW = BONE0 + BONES * 2;

const VARY = /* glsl */ `
varying vec4 vPf;   // uv, occlusion, bind height
varying vec3 vPfN;
flat varying vec4 vPfA;  // fade, crossfade, gain, prop mode
flat varying vec4 vPfD;  // dye, or a prop's colour
flat varying vec4 vPfZ;  // zone light, indoor
flat varying vec2 vPfY;  // sky visibility, luminance of the top
varying float vPfS;      // shade of a parasol, -1 on its cloth
`;

export const VERT = VARY + /* glsl */ `
uniform highp usampler2D pfVerts;
uniform highp sampler2D pfInst;
uniform vec3 pfToSun;
int pfRow;
vec4 pfI(int i) { return texelFetch(pfInst, ivec2(i, pfRow), 0); }
vec3 gP, gN;
float gLift = 0.0, gOff = 0.0;
vec3 pfQ(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec4 pfR(int b) { return pfI(${BONE0} + b * 2); }
vec3 pfAt(int b, vec3 v) { return pfQ(pfR(b), v) + pfI(${BONE0 + 1} + b * 2).xyz; }
vec3 pfFwd;
vec3 pfAxis(int b, vec3 v) { return mix(pfAt(b, v), pfAt(b + 1, v), smoothstep(0.57, 0.41, v.y)); }
// How far each leg has swung forward at the hem, eased off for long strides and stairs.
vec2 pfKnees(float hem) {
  pfFwd = normalize(pfQ(pfR(0), vec3(0, 0, -1)) * vec3(1, 0, 1) + 1e-5);
  vec3 l = vec3(-0.09, hem, 0.0), r = vec3(0.09, hem, 0.0);
  vec2 d = vec2(dot(pfAxis(11, l) - pfAt(0, l), pfFwd), dot(pfAxis(15, r) - pfAt(0, r), pfFwd));
  float lim = 0.5 * (0.92 - hem);
  return lim * tanh(clamp(d / lim, -4.0, 4.0));
}
float pfSway(vec2 d, float x, float z) {
  float own = mix(d.y, d.x, smoothstep(-0.2, 0.2, -x));
  float fr = mix(own, max(d.x, d.y), 0.6), bk = mix(own, min(d.x, d.y), 0.5);
  fr *= fr > 0.0 ? 0.9 : 0.5; bk *= bk < 0.0 ? 0.65 : 0.45;
  return mix(bk, fr, smoothstep(-0.16, 0.16, -z));
}
vec3 pfCloth(vec3 p, float s, float hem) { return pfAt(0, p) + pfFwd * s + vec3(0.0, s * s / (0.92 - hem) * 0.5, 0.0); }
${UNPACK}void pfSkin() {
  pfRow = gl_VertexID >> 18;
  int w = gl_VertexID & 262143;${UNPACK_BODY}
  vec4 i0 = pfI(0), i1 = pfI(1), i2 = pfI(2);
  if (mode > 7.5) {
    // A body resting on the ground, posed about its own joints. i2: slope x, slope z, shade, prop.
    vec3 q = pfAt(ba, p); gN = pfQ(pfR(ba), n);
    if (wt > 0.004 && bb != ba) { q = mix(q, pfAt(bb, p), wt); gN = normalize(mix(gN, pfQ(pfR(bb), n), wt)); }
    q *= i1.x;
    float cs = cos(i0.w), sn = sin(i0.w);
    mat2 R = mat2(cs, -sn, sn, cs);
    q.xz = R * q.xz; gN.xz = R * gN.xz;
    q.y += dot(q.xz, i2.xy);
    gP = i0.xyz + q; gN = normalize(gN);
    gLift = (mode - 8.0) / 7.0;
    bool prop = i2.w > 0.5;
    gOff = prop && gLift > 0.0 ? 0.03 : 0.25;
    // Seated bodies keep the shading heights of a standing one, so only their lowest part darkens.
    vPf = vec4(unpackUnorm2x16(A.z), float((A.w >> 18) & 255u) / 127.0, prop ? 1.0 : 0.2 + p.y * 1.3);
    vPfN = gN; vPfA = vec4(i1.yzw, 0.0);
    vPfD = vec4(i2.z, 1.5, 0.0, -1.0); vPfZ = vec4(0.0); vPfY = vec2(1.0, 0.2); vPfS = 0.0;
    return;
  }
  vec3 q; float leg = 0.0;
  float hem = pfI(5).z;
  if (ba == 30 && hem < 0.0) {
    // Seated, the cloth lies over both thighs.
    float k = smoothstep(-0.12, 0.12, -p.x), w = wt * smoothstep(0.95, 0.75, p.y);
    vec3 over = mix(pfAt(15, p), pfAt(11, p), k);
    q = mix(pfAt(0, p), over, w);
    gN = normalize(mix(pfQ(pfR(0), n), mix(pfQ(pfR(15), n), pfQ(pfR(11), n), k), w));
  } else if (ba == 30) {
    // A skirt hangs from the hips and sways as one piece, pushed out by the knees.
    vec2 d = pfKnees(hem);
    float u = clamp((0.92 - p.y) / (0.92 - hem), 0.0, 1.1), s = pfSway(d, p.x, p.z);
    q = pfCloth(p, s * u, hem);
    gN = normalize(pfQ(pfR(0), n) + vec3(0.0, dot(pfQ(pfR(0), n), pfFwd) * s / (0.92 - hem), 0.0));
    leg = u * 0.4;
  } else {
    vec4 qa = pfR(ba);
    vec4 ta = pfI(${BONE0 + 1} + ba * 2);
    q = pfQ(qa, p * ta.w) + ta.xyz; gN = pfQ(qa, n);
    leg = ba >= 11 && ba <= 18 ? 1.0 : 0.0;
    if (wt > 0.004 && bb != ba) {
      vec4 qb = pfR(bb), tb = pfI(${BONE0 + 1} + bb * 2);
      q = mix(q, pfQ(qb, p * tb.w) + tb.xyz, wt); gN = normalize(mix(gN, pfQ(qb, n), wt));
      leg = mix(leg, bb >= 11 && bb <= 18 ? 1.0 : 0.0, wt);
    }
    if (hem > 0.0 && ba >= 11 && ba <= 18) {
      // Legs under a skirt leave from beneath its hem and reach the ground where the stride puts them.
      bool left = ba < 15;
      vec3 ax = vec3(left ? -0.09 : 0.09, hem, 0.0);
      vec3 off = pfCloth(ax, pfSway(pfKnees(hem), ax.x, 0.0), hem) - pfAxis(left ? 11 : 15, ax);
      float k = clamp((p.y - 0.1) / (hem - 0.1), 0.0, 1.0);
      q += off * k; leg -= 0.6 * k;
    }
  }
  // The body warp of the crowd renderer: lean, stoop and slope.
  float hh = mix(max(q.y, 0.9), p.y, leg);
  q.x -= i2.x * max(hh - 0.3, 0.0);
  q.z -= i2.z * max(hh - 1.0, 0.0) * 0.9;
  q.y += mix(-i2.y * q.z, i2.w, smoothstep(0.2, 0.9, hh));
  q *= i1.x;
  float cs = cos(i0.w), sn = sin(i0.w);
  mat2 R = mat2(cs, -sn, sn, cs);
  q.xz = R * q.xz; gN.xz = R * gN.xz;
  gP = i0.xyz + q;
  vPf = vec4(unpackUnorm2x16(A.z), float((A.w >> 18) & 255u) / 127.0, mode > 0.5 ? 1.0 : p.y);
  vPfN = gN;
  vPfA = vec4(i1.yzw, mode);
  vPfD = pfI(3);
  if (mode > 0.5) {
    vPfD = vec4(pow(vec3(uvec3(A.z, A.z >> 8, A.z >> 16) & 255u) / 255.0, vec3(2.2)), 1.0);
    if (mode > 1.5) vPfD.rgb = pfI(mode > 2.5 ? 7 : 6).rgb;
  }
  vPfZ = pfI(4); vPfY = pfI(5).xy;
  // Someone under a parasol stands in its shade.
  vPfS = mode > 3.5 ? -1.0 : pfI(5).w * smoothstep(0.1, 1.3, p.y);
}
`;

export const VSHADOW = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
vSunShadowWorldNormal = normalize(mat3(modelMatrix) * gN);
// Look up the sun past the coarse stand-in that casts this body's shadow.
vSunShadowWorldPosition.xyz += gOff > 0.0 ? vSunShadowWorldNormal * gOff : vSunShadowWorldNormal * 0.08 + pfToSun * 0.45;
#endif
`;

// Blankets and the people on them win the depth test against the blades of grass they rest on.
export const VLIFT = /* glsl */ `
if (gLift > 0.0) {
  vec3 toEye = cameraPosition - gP; float dist = length(toEye);
  float pull = min(min(0.05 / max(toEye.y / dist, 0.05), 0.6), dist * 0.3) * gLift;
  vec4 q = projectionMatrix * viewMatrix * vec4(gP + toEye / dist * pull, 1.0);
  gl_Position.z = q.z / q.w * gl_Position.w;
}
`;

/** pfLook: gain, saturation, roll-off of bright cloth, form in shade. pfLook2: fill, bounce, relief, occlusion. */
export const FPARS = VARY + /* glsl */ `
uniform sampler2D pfMap; uniform sampler2D pfMask; uniform vec4 pfLook; uniform vec4 pfLook2;
float pfLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float pfSkin = 0.0, pfUnder = 0.0, pfHair = 0.0, cAO = 1.0, pfFold = 0.0, pfSun = 1.0;
`;

export const FMAIN = /* glsl */ `
if (vPfA.x < 0.999 || vPfA.y != 0.0) {
  float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vPfA.y > 0.0 ? dn >= vPfA.y : (vPfA.y < 0.0 && dn < -vPfA.y)) discard;
  if (dn > vPfA.x) discard;
}
pfUnder = max(vPfS, 0.0);
if (vPfA.w > 0.5) diffuseColor.rgb = vPfD.rgb;
else {
  vec3 c = texture2D(pfMap, vPf.xy).rgb;
  float y = pfLum(c);
  // Folds read as relief against the cloth around them.
  vec3 area = textureLod(pfMap, vPf.xy, 2.0).rgb;
  float wide = pfLum(area);
  // Skin is judged over a small area, so single texels don't flicker between skin and cloth.
  vec3 k = mix(c, area, 0.7);
  float hi = max(k.r, max(k.g, k.b)), lo = min(k.r, min(k.g, k.b)), sat = (hi - lo) / max(hi, 1e-4);
  pfSkin = smoothstep(0.08, 0.22, (k.r - k.g) / max(hi, 1e-4)) * smoothstep(0.0, 0.1, (k.g - k.b) / max(hi, 1e-4))
    * smoothstep(0.25, 0.45, sat) * (1.0 - smoothstep(0.78, 0.9, sat)) * smoothstep(0.04, 0.12, pfLum(k));
  pfHair = smoothstep(1.5, 1.56, vPf.w) * (1.0 - pfSkin) * (1.0 - smoothstep(0.08, 0.2, y));
  pfFold = clamp((y - wide) / max(wide, 0.03), -0.5, 0.5) * (1.0 - smoothstep(1.4, 1.48, vPf.w)) * (1.0 - 0.8 * pfSkin);
  if (vPfD.w > 0.0) {
    float m = smoothstep(0.35, 0.8, texture2D(pfMask, vPf.xy).r) * vPfD.w * (1.0 - pfSkin);
    c = mix(c, vPfD.rgb * clamp(y / max(vPfY.y, 0.01), 0.4, 1.8), m);
    y = pfLum(c);
  }
  // White shoes pick up dust and never glare.
  float shoe = smoothstep(0.16, 0.09, vPf.w) * (1.0 - pfSkin);
  c *= mix(1.0, 0.62, shoe * smoothstep(0.15, 0.5, y)); y = pfLum(c);
  c = max(mix(vec3(y), c, mix(pfLook.y, 1.0, pfSkin * 0.7)), 0.0);
  float v = max(y, 0.6 * max(c.r, max(c.g, c.b))), over = max(v - 0.3, 0.0);
  c *= (min(v, 0.3) + over / (1.0 + over * pfLook.z)) / max(v, 1e-5);
  diffuseColor.rgb = c * vPfA.z * pfLook.x;
}
cAO = mix(1.0, vPf.z, pfLook2.w) * mix(0.82, 1.0, smoothstep(0.0, 0.7, vPf.w));
`;

export const FROUGH = /* glsl */ `
roughnessFactor = vPfA.w > 0.5 ? 0.6 : mix(mix(0.88, 0.58, pfSkin), 0.6, pfHair);
`;

export const FNORMAL = /* glsl */ `
if (pfLook2.z > 0.0 && vPfA.w < 0.5) {
  // Surface gradient from the folds in the photograph.
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
  float det = dot(dx, r1);
  vec2 dh = vec2(dFdx(pfFold), dFdy(pfFold)) * 0.003 * pfLook2.z * (vPfD.w < 0.0 ? vPfD.y : 1.0);
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  normal = normalize(abs(det) * normal - g);
}
`;

export const FLIGHT = /* glsl */ `
vec3 pfWN = transpose(mat3(viewMatrix)) * normal;
float pfRoom = (0.3 + 1.1 * clamp(dot(pfWN, normalize(vec3(0.45, 1.0, 0.3))) * 0.7 + 0.35, 0.0, 1.0)) * mix(0.7, 1.1, smoothstep(0.0, 1.8, vPf.w));
material.specularColor = vec3(mix(0.016, 0.026, pfSkin)); material.specularF90 = mix(0.3, 0.45, pfSkin);
material.specularColorBlended = material.specularColor;
#ifdef SR_LIT
srWetMask = 0.0; srPuddleMask = 0.0;
srIndoorMix = vPfZ.w; srSkyVis = vPfY.x;
srLocalIrradiance = vPfZ.rgb * pfRoom;
#else
totalEmissiveRadiance += diffuseColor.rgb * vPfZ.rgb * 0.318 * pfRoom * cAO;
#endif
`;

export const FPOST = /* glsl */ `
{
  vec3 V = normalize(vViewPosition);
  float nv = saturate(dot(normal, V));
  float open = 1.0, day = 0.0;
#ifdef SR_LIT
#ifdef SR_CITY
  if (srBound && SRC_FAR.w > 0.0 && vPfZ.w < 1.0) {
    vec4 pool = srCityFar(srWorld.xz);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.318 * pool.rgb * 0.3 * (1.0 - smoothstep(0.0, 10.0, srWorld.y - pool.a)) * (0.8 - 0.3 * pfWN.y) * (1.0 - vPfZ.w);
  }
#endif
  day = (1.0 - srNight) * (1.0 - vPfZ.w) * (1.0 - srOvercast);
  reflectedLight.directDiffuse *= 1.0 - 0.85 * pfUnder; reflectedLight.directSpecular *= 1.0 - 0.85 * pfUnder;
  pfSun *= 1.0 - 0.85 * pfUnder;
  open = pfSun;
#if defined(SR_OPEN_SUN) && defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0
  if (day > 0.01 && receiveShadow) open = 1.0 - smoothstep(0.15, 0.7, 1.0 - srOpenSun(vSunShadowWorldPosition.xyz, 2.8));
  open *= 1.0 - 0.5 * pfUnder;
#endif
  vec3 sun = srLightColor * srLightIntensity * 0.318 * day * pfLook2.y;
  // Sunlight bounced off the paving reaches downward and side faces of people standing in the open.
  float bnc = saturate(0.6 - 0.5 * pfWN.y) * mix(1.0, 0.7, smoothstep(0.2, 1.7, vPf.w));
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.2, 0.185, 0.165) * sun * max(srLightDir.y, 0.0) * bnc * 0.75 * open;
  // Sunlight glows through the cloth of a parasol.
  if (vPfS < -0.5) reflectedLight.directDiffuse += diffuseColor.rgb * sun * 0.35 * saturate(-dot(pfWN, srLightDir) + 0.2) * max(pfSun, open);
  float nl = dot(pfWN, srLightDir);
  float wrap = max(0.0, (nl + 0.45) / 1.45 - max(nl, 0.0));
  reflectedLight.directDiffuse += diffuseColor.rgb * mix(vec3(0.2), vec3(0.6, 0.32, 0.22), pfSkin) * sun * wrap * max(pfSun * step(0.0, nl), open * 0.8);
#endif
  // Sky light comes mostly from above, so form stays readable in shade.
  float lit = open * day;
  float shade = (1.0 - 0.6 * pfSun * day) * (1.0 - vPfZ.w);
  float top = mix(0.6, 1.2, saturate(pfWN.y * 0.8 + 0.5)) * mix(0.85, 1.0, smoothstep(0.2, 1.6, vPf.w));
  // Extra fill only reaches people standing in the open.
  vec3 amb = reflectedLight.indirectDiffuse * mix(1.0, top, shade * pfLook.w) * mix(min(pfLook2.x, 1.0), pfLook2.x, lit);
  amb *= clamp(1.0 + pfFold * 0.5 * shade, 0.75, 1.2);
  vec3 occ = cAO + (1.0 - cAO) * cAO * diffuseColor.rgb * 1.5;
  occ = mix(occ, max(occ, mix(vec3(0.3, 0.2, 0.17), vec3(1.0), cAO)), pfSkin);
  reflectedLight.indirectDiffuse = amb * occ;
  // Faint sheen of cloth at grazing angles.
  float rim = pow(1.0 - nv, 3.0) * (1.0 - pfSkin) * (1.0 - pfHair);
  reflectedLight.indirectDiffuse += amb * rim * 0.35;
  reflectedLight.directDiffuse *= mix(1.0, cAO, 0.35);
  reflectedLight.indirectSpecular *= cAO * 0.6;
  reflectedLight.directSpecular *= mix(0.5, 1.0, cAO);
  // People resting in shadow and under trees sit a little darker.
  if (vPfD.w < 0.0) reflectedLight.indirectDiffuse *= mix(vPfD.x, 1.0, pfSun);
}
`;
