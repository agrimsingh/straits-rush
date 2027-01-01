/** Skinning and overcast, wet shading for fitted bodies and their rain gear. */

/** Texels per figure: a header, then two per bone. */
export const BONE0 = 13, BONES = 22, ROW = BONE0 + BONES * 2;

const VARY = /* glsl */ `
varying vec4 vPf;   // uv, occlusion, bind height
varying vec3 vPfN;
varying vec3 vRnP;  // bind position
flat varying vec4 vPfA;  // fade, crossfade, gain, mode
flat varying vec4 vPfD;  // dye, or a prop's colour
flat varying vec4 vPfZ;  // zone light, indoor
flat varying vec4 vPfY;  // sky visibility, luminance of the top, pattern, gloss
flat varying vec4 vRn;   // wet, under a canopy, under a roof, seed
flat varying vec3 vRn2;  // second colour
flat varying vec3 vRn3;  // colour of rainwear
varying vec2 vRnC;       // share of the body under a jacket, on an arm (-1 on a hooded head)
`;

export const VERT = VARY + /* glsl */ `
uniform highp usampler2D pfVerts;
uniform highp sampler2D pfInst;
uniform vec3 pfToSun;
int pfRow;
vec4 pfI(int i) { return texelFetch(pfInst, ivec2(i, pfRow), 0); }
vec3 gP, gN;
uniform float rnTime;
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
vec3 rnAt(int b, vec3 v, vec2 d) { return b == 31 ? pfCloth(v, pfSway(d, v.x, v.z) * clamp((0.95 - v.y) / 0.42, 0.0, 1.1), 0.5) : pfAt(b, v); }
void pfSkin() {
  pfRow = gl_VertexID >> 18;
  int w = (gl_VertexID & 262143) * 2;
  uvec4 A = texelFetch(pfVerts, ivec2(w & 2047, w >> 11), 0), B = texelFetch(pfVerts, ivec2((w + 1) & 2047, (w + 1) >> 11), 0);
  vec3 p = uintBitsToFloat(A.xyz);
  vec3 n = vec3(ivec3(int(A.w << 24), int(A.w << 16), int(A.w << 8)) >> 24) / 127.0;
  int ba = int(B.y & 255u), bb = int((B.y >> 8) & 255u);
  float wt = float((B.y >> 16) & 255u) / 255.0, mode = float(B.y >> 24);
  vec4 i0 = pfI(0), i1 = pfI(1), i2 = pfI(2);
  vec3 q; float leg = 0.0;
  float hem = pfI(5).z;
  vec4 wet = pfI(8);
  float worn = pfI(5).w;
  vRnP = p; vRnC = vec2(0.0);
  if (mode > 6.5) {
    // Rainwear is stretched to the body inside it.
    vec4 fit = pfI(9), hd = pfI(10);
    if (ba == 4) {
      float k = 1.0 - wt;
      p.x *= mix(1.0, hd.x, k); p.z = p.z * mix(1.0, hd.y, k) + hd.z * k; p.y += hd.w * k;
      q = pfAt(4, p); gN = pfQ(pfR(4), n);
      if (wt > 0.004) { q = mix(q, pfAt(bb, p), wt); gN = normalize(mix(gN, pfQ(pfR(bb), n), wt)); }
    } else {
      p.x *= fit.x; p.z *= p.z < 0.0 ? fit.y : fit.z;
      vec2 d = pfKnees(0.5);
      q = rnAt(ba, p, d); gN = pfQ(pfR(ba == 31 ? 0 : ba), n);
      if (wt > 0.004) { q = mix(q, rnAt(bb, p, d), wt); gN = normalize(mix(gN, pfQ(pfR(bb == 31 ? 0 : bb), n), wt)); }
    }
    // The hem stirs in the wind.
    float loose = smoothstep(1.1, 0.55, p.y) * step(30.5, float(ba));
    q.xz += vec2(sin(rnTime * 5.0 + p.x * 9.0 + wet.w * 40.0), cos(rnTime * 4.1 + p.z * 8.0 + wet.w * 17.0)) * 0.012 * loose;
    leg = loose * 0.4;
  } else if (ba == 30 && hem < 0.0) {
    // Seated, the cloth lies over both thighs.
    float k = smoothstep(-0.12, 0.12, -p.x), w = wt * smoothstep(0.95, 0.75, p.y);
    vec3 over = mix(pfAt(15, p), pfAt(11, p), k);
    q = mix(pfAt(0, p), over, w);
    gN = normalize(mix(pfQ(pfR(0), n), mix(pfQ(pfR(15), n), pfQ(pfR(11), n), k), w));
  } else if (ba == 30) {
    if (worn > 0.5) vRnC = vec2(1.0, 0.0);
    // A skirt hangs from the hips and sways as one piece, pushed out by the knees.
    vec2 d = pfKnees(hem);
    float u = clamp((0.92 - p.y) / (0.92 - hem), 0.0, 1.1), s = pfSway(d, p.x, p.z);
    q = pfCloth(p, s * u, hem);
    gN = normalize(pfQ(pfR(0), n) + vec3(0.0, dot(pfQ(pfR(0), n), pfFwd) * s / (0.92 - hem), 0.0));
    leg = u * 0.4;
  } else {
    if (worn > 0.5 && mode < 0.5 && ba == 4) vRnC = vec2(0.0, -1.0);
    if (worn > 0.5 && mode < 0.5 && ba != 4) {
      bool arm = ba >= 5 && ba <= 10;
      vRnC = vec2(1.0, arm ? 1.0 : 0.0);
      float on = arm ? smoothstep(0.86, 0.9, p.y) : smoothstep(0.85, 0.9, p.y) * smoothstep(1.52, 1.47, p.y);
      p += n * (worn > 1.5 ? (arm ? mix(0.022, 0.016, smoothstep(0.9, 1.35, p.y)) : 0.018) : 0.014) * on;
    }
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
  vPf = vec4(unpackUnorm2x16(B.x), float(A.w >> 24) / 127.0, mode > 0.5 ? 1.0 : p.y);
  vPfN = gN;
  vPfA = vec4(i1.yzw, mode);
  vPfD = pfI(3);
  vec4 coat = pfI(11), alt = pfI(12);
  vRn = wet; vRn2 = alt.rgb; vRn3 = coat.rgb;
  vPfY = vec4(pfI(5).xy, alt.w, coat.w);
  if (mode > 0.5) {
    vPfD = vec4(pow(vec3(uvec3(B.z, B.z >> 8, B.z >> 16) & 255u) / 255.0, vec3(2.2)), 1.0);
    if (mode > 6.5) { vPfD.rgb = coat.rgb; vPf.w = vRnP.y; }
    else if (mode > 5.5 && mode < 6.5) vPfD.rgb = alt.rgb;
    else if (mode > 2.5) vPfD.rgb = pfI(7).rgb;
    else if (mode > 1.5) vPfD.rgb = pfI(6).rgb;
  }
  vPfZ = pfI(4);
}
`;

/** rnLook: gain, saturation, form, gloss. rnLook2: fill, wet darkening, light through canopies, occlusion. */
export const FPARS = VARY + /* glsl */ `
uniform sampler2D pfMap; uniform sampler2D pfMask; uniform vec4 rnLook; uniform vec4 rnLook2;
float pfLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float pfSkin = 0.0, pfHair = 0.0, cAO = 1.0, pfFold = 0.0, rnWet = 0.0, rnGloss = 0.0, rnThin = 0.0, rnBump = 0.0;
float rnHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rnNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnHash(i), rnHash(i + vec2(1, 0)), f.x), mix(rnHash(i + vec2(0, 1)), rnHash(i + vec2(1, 1)), f.x), f.y);
}
`;

export const FMAIN = /* glsl */ `
float rnMode = vPfA.w;
float rnDn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
if (vPfA.x < 0.999 || vPfA.y != 0.0) {
  if (vPfA.y > 0.0 ? rnDn >= vPfA.y : (vPfA.y < 0.0 && rnDn < -vPfA.y)) discard;
  if (rnDn > vPfA.x) discard;
}
float rnFar = smoothstep(8.0, 30.0, length(vViewPosition));
if (rnMode > 3.5 && rnMode < 6.5) {
  vec3 c = vPfD.rgb;
  float across = abs(vPf.x - 0.5) * 2.0, down = vPf.y;
  float pat = vPfY.z;
  if (rnMode < 5.5) {
    float m = 0.0;
    if (pat > 2.5) m = step(0.92, down);                              // a border
    else if (pat > 1.5) { vec2 g = fract(vec2(vPf.x * 5.0, down * 7.0)) - 0.5; m = 1.0 - smoothstep(0.16, 0.24, length(g)); } // dots
    else if (pat > 0.5) m = step(0.5, fract(vPf.x * 3.0));                 // stripes
    c = mix(c, vRn2, m * (1.0 - 0.5 * rnFar));
  }
  // Seams along the ribs.
  float seam = smoothstep(0.9, 1.0, across) * (1.0 - rnFar);
  c *= 1.0 - 0.35 * seam;
  bool under = rnMode > 4.5 && rnMode < 5.5 || vPfN.y < -0.2;
  diffuseColor.rgb = c * (under ? 0.8 : 1.0);
  rnGloss = under ? 0.0 : 0.6; rnThin = under ? 1.0 : 0.0;
  rnBump = (rnNoise(vRnP.xz * 30.0) - 0.5) * 0.25 * (1.0 - rnFar);
} else if (rnMode > 6.5) {
  vec3 c = vPfD.rgb;
  // Long soft folds and a few finer creases.
  vec2 q = vec2(vRnP.x + vRnP.z * 0.7, vRnP.y);
  float fold = rnNoise(vec2(q.x * 18.0, q.y * 2.2) + vRn.w * 30.0);
  float crease = rnNoise(vec2(q.x * 30.0 + q.y * 12.0, q.y * 9.0 - q.x * 8.0) + fold * 2.0 + vRn.w * 11.0);
  float fine = 1.0 - smoothstep(5.0, 18.0, length(vViewPosition));
  rnBump = ((fold - 0.5) * 0.5 + (crease - 0.5) * 0.3 * fine) * (0.5 + 0.6 * vPfY.w);
  c *= 0.84 + 0.26 * fold + 0.08 * (crease - 0.5) * fine;
  // Clothes show through thin plastic.
  if (vPfY.w > 0.6) {
    float through = (0.2 + 0.35 * fract(vRn.w * 7.3)) * smoothstep(1.5, 1.3, vRnP.y) * (1.0 - 0.6 * fold);
    c = mix(c, mix(c, vRn2, 0.8), through);
  }
  if (vPfY.w < 0.6 && vRnP.z < 0.0 && vRnP.y < 1.5) c *= 1.0 - 0.5 * (1.0 - smoothstep(0.004, 0.01, abs(vRnP.x))) * (1.0 - rnFar);
  diffuseColor.rgb = (rnMode > 8.5 ? c * 0.5 : c) * rnLook.x;
  rnGloss = rnMode > 8.5 ? 0.1 : vPfY.w * 0.7;
  rnThin = 0.2 * vPfY.w;
} else if (rnMode > 0.5) { diffuseColor.rgb = vPfD.rgb; rnGloss = 0.3; }
else {
  vec3 c = texture2D(pfMap, vPf.xy).rgb;
  float y = pfLum(c);
  vec3 area = textureLod(pfMap, vPf.xy, 2.0).rgb;
  float wide = pfLum(area);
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
  float shoe = smoothstep(0.16, 0.09, vPf.w) * (1.0 - pfSkin);
  c *= mix(1.0, 0.62, shoe * smoothstep(0.15, 0.5, y)); y = pfLum(c);
  c = max(mix(vec3(y), c, mix(rnLook.y, 1.0, pfSkin * 0.7)), 0.0);
  float v = max(y, 0.6 * max(c.r, max(c.g, c.b))), over = max(v - 0.3, 0.0);
  c *= (min(v, 0.3) + over / (1.0 + over * 0.8)) / max(v, 1e-5);
  // Rain soaks shoulders and shins first, in uneven patches.
  float patchy = rnNoise(vec2(vRnP.x * 9.0 + vRnP.z * 7.0, vRnP.y * 6.0) + vRn.w * 20.0);
  float where = max(smoothstep(1.0, 1.4, vPf.w + (patchy - 0.5) * 0.3) * (1.0 - vRn.y), 1.0 - smoothstep(0.2, 0.75, vPf.w + (patchy - 0.5) * 0.3));
  rnWet = clamp(vRn.x * mix(0.35, 1.3, where), 0.0, 1.0);
  float soak = rnWet * (1.0 - 0.8 * pfSkin) * rnLook2.y;
  c = mix(c, c * c / max(sqrt(max(y, 0.02)), 0.2) * 0.75 + c * 0.25, soak * 0.6) * (1.0 - 0.3 * soak);
  rnGloss = rnWet * mix(mix(0.3, 0.55, pfHair), 0.2, pfSkin);
  diffuseColor.rgb = c * vPfA.z * rnLook.x;
  // The hood shades the face.
  if (vRnC.y < -0.5) { diffuseColor.rgb *= mix(0.8, 0.55, max(smoothstep(1.6, 1.7, vRnP.y), smoothstep(0.04, 0.08, abs(vRnP.x)))); rnGloss *= 0.3; }
  if (vRnC.x > 0.5) {
    // A rain jacket over the body's own cloth, keeping its folds.
    bool arm = vRnC.y > 0.5;
    float edge = arm ? 0.885 : 0.87;
    if (vRnP.y > edge && vRnP.y < 1.53) {
      float rel = clamp((y - wide) / max(wide, 0.05), -0.4, 0.4);
      vec2 q = vec2(vRnP.x + vRnP.z * 0.7, vRnP.y);
      float crease = rnNoise(vec2(q.x * 22.0 + q.y * 10.0, q.y * 14.0) + vRn.w * 11.0);
      float fine = 1.0 - smoothstep(5.0, 18.0, length(vViewPosition));
      vec3 j = vRn3 * (0.9 + 0.5 * rel + 0.15 * (crease - 0.5) * fine);
      if (!arm && vRnP.z < 0.0) j *= 1.0 - 0.5 * (1.0 - smoothstep(0.004, 0.01, abs(vRnP.x))) * (1.0 - rnFar);
      if (vPfY.w > 0.6) {
        float fold = rnNoise(vec2(q.x * 18.0, q.y * 2.2) + vRn.w * 30.0);
        float through = (0.2 + 0.35 * fract(vRn.w * 7.3)) * smoothstep(1.5, 1.3, vRnP.y) * (1.0 - 0.6 * fold);
        j = mix(vRn3 * (0.84 + 0.26 * fold + 0.3 * rel), mix(vRn3, vRn2, 0.8), through);
        rnThin = 0.2;
      } else j *= mix(0.75, 1.0, smoothstep(edge, edge + 0.025, vRnP.y));
      diffuseColor.rgb = j * rnLook.x;
      pfSkin = 0.0; pfHair = 0.0; pfFold = rel * 0.6;
      rnGloss = vPfY.w * 0.7;
    }
  }
}
cAO = mix(1.0, vPf.z, rnLook2.w) * mix(0.82, 1.0, smoothstep(0.0, 0.7, vPf.w));
`;

export const FROUGH = /* glsl */ `
roughnessFactor = mix(rnMode > 0.5 ? 0.6 : mix(0.88, 0.58, pfSkin), 0.34, rnGloss * rnLook.w);
`;

export const FNORMAL = /* glsl */ `
{
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
  float det = dot(dx, r1);
  float h = rnMode > 0.5 ? rnBump * 0.01 : pfFold * 0.004;
  vec2 dh = vec2(dFdx(h), dFdy(h));
  vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
  normal = normalize(abs(det) * normal - g);
}
`;

export const FLIGHT = /* glsl */ `
vec3 pfWN = transpose(mat3(viewMatrix)) * normal;
float pfRoom = (0.3 + 1.1 * clamp(dot(pfWN, normalize(vec3(0.45, 1.0, 0.3))) * 0.7 + 0.35, 0.0, 1.0)) * mix(0.7, 1.1, smoothstep(0.0, 1.8, vPf.w));
material.specularColor = vec3(mix(mix(0.016, 0.026, pfSkin), 0.04, rnGloss)); material.specularF90 = mix(mix(0.3, 0.45, pfSkin), 0.9, rnGloss * rnLook.w);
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
#ifdef SR_LIT
#ifdef SR_CITY
  if (srBound && SRC_FAR.w > 0.0 && vPfZ.w < 1.0) {
    vec4 pool = srCityFar(srWorld.xz);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.318 * pool.rgb * 0.3 * (1.0 - smoothstep(0.0, 10.0, srWorld.y - pool.a)) * (0.8 - 0.3 * pfWN.y) * (1.0 - vPfZ.w);
  }
#endif
#endif
  // Light reaching this spot, whatever its colour.
  vec3 irr = reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.01));
  float open = 1.0 - vPfZ.w;
  bool gear = rnMode > 3.5 && rnMode < 6.5;
  // An overcast sky lights from above.
  float top = mix(0.55, 1.25, saturate(pfWN.y * 0.8 + 0.5)) * mix(0.85, 1.0, smoothstep(0.2, 1.6, vPf.w));
  float cover = gear ? 0.0 : vRn.y * smoothstep(0.3, 1.5, vPf.w);
  float roof = vRn.z;
  float keep = (1.0 - 0.38 * cover * (0.6 + 0.4 * saturate(pfWN.y + 0.5))) * (1.0 - 0.3 * roof);
  vec3 amb = reflectedLight.indirectDiffuse * mix(1.0, top, open * rnLook.z) * rnLook2.x * keep;
  amb *= clamp(1.0 + pfFold * 0.5, 0.75, 1.2);
  vec3 occ = cAO + (1.0 - cAO) * cAO * diffuseColor.rgb * 1.5;
  occ = mix(occ, max(occ, mix(vec3(0.3, 0.2, 0.17), vec3(1.0), cAO)), pfSkin);
  reflectedLight.indirectDiffuse = amb * occ;
  // Sky light glows through thin cloth.
  reflectedLight.indirectDiffuse += diffuseColor.rgb * irr * rnThin * rnLook2.z * (1.0 - 0.5 * roof) * (gear ? 1.0 : 0.4);
  float rim = pow(1.0 - nv, 3.0);
  reflectedLight.indirectDiffuse += amb * rim * 0.3 * (1.0 - pfSkin) * (1.0 - pfHair) * (1.0 - rnGloss);
  // Wet surfaces mirror the bright sky.
  vec3 R = reflect(-V, normal);
  float up = (transpose(mat3(viewMatrix)) * R).y;
  float fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  vec3 sky = irr * mix(0.15, 1.4, smoothstep(-0.3, 0.7, up));
  reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * cAO * 0.6 * keep + sky * min(fres, 0.5) * rnGloss * rnLook.w * (gear ? 0.8 : 0.5) * cAO * keep * open;
  reflectedLight.directDiffuse *= mix(1.0, cAO, 0.35) * (1.0 - 0.7 * max(cover, roof));
  reflectedLight.directSpecular *= mix(0.5, 1.0, cAO) * (1.0 - 0.7 * max(cover, roof));
}
`;
