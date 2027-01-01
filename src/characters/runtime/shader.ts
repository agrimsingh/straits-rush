/** Skinning and surface shading for baked characters, layered on MeshStandardMaterial. */

export const ROW = 128, TINT0 = 8, BONE0 = 16;

const VERT = /* glsl */ `
uniform highp usampler2D chVerts;
uniform highp sampler2D chInst;
vec4 chI(int i, int r) { return texelFetch(chInst, ivec2(i, r), 0); }
uvec4 chW(int i) { return texelFetch(chVerts, ivec2(i & 2047, i >> 11), 0); }
vec4 chS8(uint u) { return max(vec4(ivec4(int(u << 24), int(u << 16), int(u << 8), int(u)) >> 24) / 127.0, -1.0); }
vec4 chU8(uint u) { return vec4(uvec4(u, u >> 8, u >> 16, u >> 24) & 255u) / 255.0; }
vec3 gP, gN, gT, gBind; vec2 gUv; uint gInfo; vec4 gExtra; int gRow; vec4 gI3, gI5;
varying vec4 vChA; // uv, wet, curvature
flat varying vec4 vChB; // packed info, cut, mask, metal
flat varying vec4 vChC; // fade, xfade, row, detail
`;

const VERT_FULL = /* glsl */ `
varying vec4 vChN; varying vec4 vChT; varying vec4 vChD; varying vec4 vChE; varying vec3 vChTint;
flat varying vec4 vChZ; flat varying vec4 vChY;
`;

const SKIN = /* glsl */ `
void chSkin() {
  gRow = gl_VertexID >> 17;
  vec4 i0 = chI(0, gRow), i1 = chI(1, gRow), i2 = chI(2, gRow);
  gI3 = chI(3, gRow); gI5 = chI(5, gRow);
  int w = (int(i1.y) + (gl_VertexID & 131071)) * 3;
  uvec4 a = chW(w), b = chW(w + 1), c = chW(w + 2);
  vec3 p = uintBitsToFloat(a.xyz);
  vec3 n = chS8(a.w).xyz; float sway = float(a.w >> 24) / 255.0;
  vec4 tg = chS8(b.w);
  gUv = unpackUnorm2x16(b.x); gInfo = c.x; gExtra = chU8(c.y); float gAux = gExtra.w; gExtra.w = float(b.w >> 24) / 255.0;
  gBind = p;
  vChC = vec4(i1.z, i1.w, float(gRow), gI5.w);
  vChB = vec4(float(c.x & 0xffffu), float(c.x >> 16), gExtra.x, gExtra.w);
  ivec4 J = ivec4(uvec4(b.y, b.y >> 8, b.y >> 16, b.y >> 24) & 255u);
  vec4 W = chU8(b.z);
  vec4 r0 = vec4(0.0), r1 = vec4(0.0), r2 = vec4(0.0);
  float leg = 0.0;
  for (int k = 0; k < 4; k++) {
    float wt = W[k];
    if (wt <= 0.0) continue;
    int o = ${BONE0} + J[k] * 3;
    r0 += chI(o, gRow) * wt; r1 += chI(o + 1, gRow) * wt; r2 += chI(o + 2, gRow) * wt;
    if (J[k] >= 11 && J[k] <= 18) leg += wt;
  }
  vec4 h = vec4(p, 1.0);
  vec3 q = vec3(dot(r0, h), dot(r1, h), dot(r2, h));
  mat3 M = transpose(mat3(r0.xyz, r1.xyz, r2.xyz));
  gN = normalize(M * n); gT = M * tg.xyz;
  // Body warp shared with the crowd renderer.
  float hh = mix(max(q.y, 0.9), p.y, leg);
  q.x -= i2.x * max(hh - 0.3, 0.0);
  q.z -= i2.z * max(hh - 1.0, 0.0) * 0.9;
  q.y += mix(-i2.y * q.z, i2.w, smoothstep(0.2, 0.9, hh));
  q += gI3.xyz * sway;
  q *= i1.x;
  float cs = cos(i0.w), sn = sin(i0.w);
  mat2 R = mat2(cs, -sn, sn, cs);
  q.xz = R * q.xz; gN.xz = R * gN.xz; gT.xz = R * gT.xz;
  gP = q + i0.xyz;
  vChA = vec4(gUv, gI3.w, gExtra.z);
#ifdef CH_FULL
  int mat = int(gInfo & 7u), tint = int((gInfo >> 3) & 7u);
  vec4 tn = chI(${TINT0} + tint, gRow);
  if (c.z != 0u && tn.w > 0.5) { vec4 fx = chU8(c.z); tn.rgb *= fx.rgb * fx.rgb * 4.0; }
  vChTint = tn.rgb;
  vChN = vec4(mat3(modelViewMatrix) * gN, gAux);
  vChT = vec4(mat3(modelViewMatrix) * gT, (gInfo & 64u) != 0u ? 1.0 : -1.0);
  // Strands fall away from the crown.
  vec3 dn = normalize(vec3(p.x, -0.05, p.z - 0.01));
  dn = normalize(mix(dn, vec3(0.0, -1.0, 0.0), smoothstep(1.66, 1.58, p.y)));
  dn = M * dn; dn.xz = R * dn.xz;
  vec4 i6 = chI(6, gRow);
  vChD = vec4(mat3(modelViewMatrix) * dn, gExtra.y);
  // Soft occlusion where the body meets the ground or a seat.
  float hy = q.y / i1.x, ground = mix(mix(0.72, 0.55, chI(4, gRow).w), 1.0, smoothstep(0.0, 0.5, hy));
  if (i6.z > 0.0) ground *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.14, abs(hy - i6.z))) * (1.0 - smoothstep(0.2, 0.35, abs(q.z / i1.x)));
  vChE = vec4(p, J[0] >= 19 && J[0] <= 21 ? 1.0 : clamp(ground, 0.0, 1.0) * float(c.w & 255u) / 255.0);
  vChZ = chI(4, gRow); vChY = vec4(gI5.x, gI5.z, mat == 2 ? 1.0 : 0.0, i6.w);
#endif
}
`;

const FCOMMON = /* glsl */ `
uniform highp sampler2DArray chAlb;
varying vec4 vChA; flat varying vec4 vChB; flat varying vec4 vChC;
float chIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// Coverage test that keeps thin strands alive in lower mips.
float chCover(vec2 uv) {
  vec2 t = uv * vec2(textureSize(chAlb, 0).xy);
  vec2 dx = dFdx(t), dy = dFdy(t);
  float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
  return 1.0 + lod * 0.22;
}
`;

const FPARS = /* glsl */ `
uniform highp sampler2DArray chSurf;
uniform vec4 chTune; // specular, scatter, sheen, breakup
varying vec4 vChN; varying vec4 vChT; varying vec4 vChD; varying vec4 vChE; varying vec3 vChTint;
flat varying vec4 vChZ; flat varying vec4 vChY;
int cMat = 1; float cAO = 1.0, cRough = 0.8, cMetal = 0.0, cVar = 0.5, cFine = 0.5, cCurv = 0.3, cWet = 0.0, cSpec = 1.0, cShift = 0.0;
vec3 cTan = vec3(0, 1, 0), cSoft = vec3(0, 0, 1), cSheenC = vec3(0.0);
vec3 cSunD = vec3(0.0), cSunS = vec3(0.0); float cSunLit = 0.0;
// 1 on photographic albedo, which already holds tone variation, fine relief and some cavity shading.
float cPhoto = 0.0;
float chHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float chNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(chHash(i), chHash(i + vec3(1, 0, 0)), f.x), mix(chHash(i + vec3(0, 1, 0)), chHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(chHash(i + vec3(0, 0, 1)), chHash(i + vec3(1, 0, 1)), f.x), mix(chHash(i + vec3(0, 1, 1)), chHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float chLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

const FMAIN = /* glsl */ `
if (vChC.x < 0.999 || vChC.y != 0.0) {
  float dn = chIgn(gl_FragCoord.xy);
  if (vChC.y > 0.0 ? dn >= vChC.y : (vChC.y < 0.0 && dn < -vChC.y)) discard;
  if (dn > vChC.x) discard;
}
int chBits = int(vChB.x + 0.5);
cMat = chBits & 7;
int chFl = chBits >> 8;
vec3 chUv = vec3(vChA.xy, vChB.y);
vec4 chA = texture(chAlb, chUv);
vec4 chS = texture(chSurf, chUv);
float chMask = vChD.w;
float chCov = chCover(vChA.xy);
if ((chFl & 2) != 0) { if (chA.a * chCov < vChB.z) discard; } else chMask *= chA.a;
vec3 chCol = chA.rgb * mix(vec3(1.0), vChTint, chMask);
cPhoto = (chFl & 32) != 0 ? 1.0 : 0.0;
cAO = mix(chS.b * vChE.w, 1.0, 0.45 * cPhoto);
cCurv = vChA.w; cWet = vChA.z;
{
  bool orm = (chFl & 1) != 0;
  float r = chS.a;
  vec3 bp = vChE.xyz + vChY.y * 7.31;
  float px = length(fwidth(vChE.xyz));
#ifdef CH_RICH
  cVar = mix(0.5, chNoise(bp * 14.0) * 0.65 + chNoise(bp * 41.0) * 0.35, chTune.w);
  cFine = mix(chNoise(bp * 420.0), 0.5, smoothstep(0.0012, 0.004, px));
#else
  // Cheaper breakup for crowd tiers.
  vec3 wv = sin(bp * vec3(23.0, 17.0, 29.0) + sin(bp.zxy * 11.0) * 2.0);
  cVar = 0.5 + (wv.x * wv.y + wv.z) * 0.2 * chTune.w;
  cFine = 0.5 + 0.3 * sin(dot(bp, vec3(310.0, 270.0, 350.0))) * (1.0 - smoothstep(0.003, 0.01, px));
#endif
  cMetal = vChB.w;
  float br = (cVar - 0.5) * 2.0;
  if (cPhoto > 0.5 && cMat != 3 && cMat != 6) {
    cVar = 0.5; cFine = 0.5;
    if (cMat == 0) {
      cRough = mix(clamp(orm ? r : 0.6, 0.5, 0.8), 0.3, cWet * 0.7);
      cSpec = 0.7;
      // Filmic tone mapping drains some chroma; give a little back to pale skin only.
      float chSat = (max(chCol.r, max(chCol.g, chCol.b)) - min(chCol.r, min(chCol.g, chCol.b))) / max(chCol.r, 1e-3);
      chCol = max(mix(vec3(chLum(chCol)), chCol, mix(1.2, 1.0, smoothstep(0.62, 0.78, chSat))), 0.0);
    } else if (cMat == 1) {
      float soak = cWet * mix(0.45, 1.0, smoothstep(1.15, 1.35, vChE.y));
      chCol *= mix(1.0, 0.55, soak);
      cRough = mix(clamp(orm ? r : 0.86, 0.65, 1.0), 0.55, soak);
    } else if (cMat == 2) {
      cRough = mix(clamp(orm ? r : 0.55, 0.45, 0.8), 0.32, cWet);
      // Keep near-black hair off the floor so its strands survive lighting.
      chCol = (chCol + vec3(0.010, 0.0088, 0.008) * (1.0 - smoothstep(0.0, 0.08, chLum(chCol)))) * mix(1.0, 0.7, cWet);
    } else if (cMat == 4) {
      cRough = mix(clamp(orm ? r : 0.6, 0.5, 0.9), 0.3, cWet * 0.7);
    } else if (cMat == 5) {
      cRough = clamp(orm ? r : 0.5, 0.3, 1.0);
    } else cRough = orm ? clamp(r, 0.3, 0.7) : 0.4;
  } else if (cMat == 0) {
    cRough = clamp((orm ? r : 0.58) + br * 0.1 + (cFine - 0.5) * 0.1, 0.46, 0.8);
    // Uneven tone: faint warm and cool patches.
    chCol *= mix(vec3(1.0), vec3(1.04, 0.975, 0.965), clamp(0.5 + br, 0.0, 1.0) * chTune.w) * (1.0 + br * 0.04);
    // Measured regional differences, at half strength since authored maps often carry some:
    // foreheads darker and yellower, limbs less red than the face.
    float fore = smoothstep(1.6, 1.64, vChE.y) * smoothstep(0.0, -0.05, vChE.z);
    float limb = smoothstep(1.44, 1.36, vChE.y);
    chCol *= mix(vec3(1.0), vec3(0.965, 0.945, 0.91), fore * chTune.w) * mix(vec3(1.0), vec3(0.985, 1.04, 1.0), limb * chTune.w);
    // Heat and humidity raise sebum outdoors, most on the forehead and nose.
    float tz = (1.0 - smoothstep(0.01, 0.04, abs(vChE.x))) * smoothstep(1.54, 1.57, vChE.y) * smoothstep(-0.03, -0.06, vChE.z);
    cSpec = (0.75 + 0.5 * cVar) * mix(0.8, 1.0 + 0.25 * tz * (1.0 - vChZ.w), 1.0 - limb);
    cRough -= 0.04 * tz * (1.0 - vChZ.w);
    cRough = mix(cRough, 0.3, cWet * 0.7);
  } else if (cMat == 1) {
    cRough = clamp((orm ? max(r, 0.6) : 0.86) + br * 0.08, 0.6, 1.0);
    chCol *= 1.0 + br * 0.07 + (cFine - 0.5) * 0.08;
    chCol += vec3(0.01) * (1.0 - smoothstep(0.0, 0.12, chLum(chCol))); // even black cotton returns some light
    // Rain soaks shoulders first.
    float soak = cWet * mix(0.45, 1.0, smoothstep(1.15, 1.35, vChE.y + br * 0.05));
    chCol *= mix(1.0, 0.55, soak); chCol = mix(vec3(chLum(chCol)), chCol, 1.0 + 0.15 * soak);
    cRough = mix(cRough, 0.55, soak);
  } else if (cMat == 2) {
    cRough = clamp((orm ? r : 0.5) + br * 0.1, 0.35, 0.8);
#ifdef CH_RICH
    cShift = (chNoise(vec3(vChE.x * 260.0, vChE.y * 40.0, vChE.z * 260.0)) - 0.5) * 0.8 + (cVar - 0.5) * 0.4;
#else
    cShift = 0.3 * sin(vChE.x * 400.0 + vChE.z * 330.0 + vChE.y * 30.0) + (cVar - 0.5) * 0.4;
#endif
    if (vChN.w > 0.0) cShift = cShift * 0.5 + (vChN.w - 0.5) * 0.8;
    chCol *= (1.0 + cShift * 0.25 * chTune.w) * mix(1.0, 0.7, cWet);
    chCol = mix(chCol, vec3(chLum(chCol)), 0.3 * (1.0 - smoothstep(0.03, 0.12, chLum(chCol))));
    cRough = mix(cRough, 0.32, cWet);
  } else if (cMat == 3) {
    cRough = 0.08;
    chCol = min(chCol, vec3(0.5));
  } else if (cMat == 4) {
    cRough = clamp((orm ? r : 0.55) + br * 0.14, 0.35, 0.9);
    chCol *= 1.0 + br * 0.08;
    cRough = mix(cRough, 0.3, cWet * 0.7);
  } else if (cMat == 5) {
    cRough = clamp((orm ? r : 0.45) + br * 0.06, 0.15, 1.0);
  } else if (cMat == 6) {
    cRough = clamp((orm ? r : 0.38) + br * 0.1, 0.2, 0.9);
    if (!orm) cMetal = 1.0;
  } else {
    cRough = orm ? clamp(r, 0.25, 0.7) : 0.38;
    cAO *= 0.8;
  }
  diffuseColor.rgb = clamp(chCol, 0.004, 0.9);
}
`;

const FNORMAL = /* glsl */ `
{
  // Without a normal attribute three.js flat shades, so the skinned normal travels in its own varying.
  normal = normalize(vChN.xyz);
  nonPerturbedNormal = normal;
  vec3 N0 = normal;
  vec3 T = vChT.xyz - N0 * dot(N0, vChT.xyz);
  T = dot(T, T) > 1e-8 ? normalize(T) : normalize(cross(N0, abs(N0.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  vec3 Bt = cross(N0, T) * vChT.w;
  if ((chFl & 4) != 0) {
    vec2 m = (chS.rg * 2.0 - 1.0) * (1.0 - 0.3 * cPhoto);
    float z = sqrt(max(0.0, 1.0 - dot(m, m)));
    normal = normalize(T * m.x + Bt * m.y + N0 * max(z, 0.15));
  }
#ifdef CH_RICH
  if ((cMat == 0 || cMat == 1) && cPhoto < 0.5) {
    // Micro relief from the fine noise gradient.
    vec3 bp = (vChE.xyz + vChY.y * 7.31) * (cMat == 0 ? 900.0 : 500.0);
    float fadeM = 1.0 - smoothstep(0.0006, 0.0025, length(fwidth(vChE.xyz)));
    if (fadeM > 0.0) {
      float n0 = chNoise(bp);
      vec2 g = vec2(chNoise(bp + 0.7) - n0, chNoise(bp.zxy + 3.1) - 0.5);
      normal = normalize(normal + (T * g.x + Bt * g.y) * fadeM * (cMat == 0 ? 0.07 : 0.12));
    }
  }
#endif
  cSoft = normalize(mix(normal, N0, 0.7));
  if (cMat == 2) {
    vec3 s = (chFl & 8) != 0 ? ((chBits & 128) != 0 ? T : -Bt) : vChD.xyz;
    s -= N0 * dot(s, N0) * 0.85;
    cTan = normalize(s + N0 * cShift * 0.25 + 1e-5);
  }
  if ((chFl & 16) != 0) totalEmissiveRadiance += vec3(0.2, 0.24, 0.3);
}
`;

const FBRDF = /* glsl */ `
// Pre-integrated skin diffusion: per-channel response fitted to the six-Gaussian profile over a curved surface.
vec3 chScatter(float nl, float curv) {
  vec3 w = vec3(0.42, 0.17, 0.11) * mix(0.45, 1.25, curv) * chTune.y;
  vec3 x = clamp((vec3(nl) + w) / (1.0 + w), 0.0, 1.0);
  vec3 s = x * x * (3.0 - 2.0 * x);
  return mix(x, s, 0.35) * (1.0 - w * 0.25) ;
}
float chGGX(float rough, float nl, float nv, float nh) {
  float a = rough * rough;
  return D_GGX(a, nh) * V_GGX_SmithCorrelated(a, nl, nv);
}
float chKK(vec3 T, vec3 H, float e) { float th = dot(T, H); return pow(max(0.0, sqrt(max(0.0, 1.0 - th * th))), e) * smoothstep(-1.0, 0.0, th); }
float chCharlie(float rough, float nh) { float inv = 1.0 / (rough * rough); float s2 = max(1.0 - nh * nh, 0.0078125); return (2.0 + inv) * pow(s2, inv * 0.5) / 6.2832; }

void chDirect(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 CN, const in PhysicalMaterial m, inout ReflectedLight out_) {
  float d = dot(N, L.direction), nl = saturate(d), nv = saturate(dot(N, V)) + 1e-4;
  vec3 H = normalize(L.direction + V);
  float nh = saturate(dot(N, H)), vh = saturate(dot(V, H));
  vec3 alb = m.diffuseContribution * RECIPROCAL_PI;
#ifdef SR_LIT
  cSunLit = max(cSunLit, saturate(chLum(L.color) / max(chLum(srLightColor * srLightIntensity), 1e-3)) * (1.0 - srOvercast) * (1.0 - srNight));
#endif
  vec3 D = vec3(0.0), S = vec3(0.0);
  if (cMat == 0 || cMat == 7) {
    float ds = dot(cSoft, L.direction);
    vec3 sc = chScatter(ds, cCurv);
#ifdef CH_RICH
    sc.gb = mix(sc.gb, chScatter(d, cCurv).gb, 0.6);
#endif
    // Melanin tightens the scatter; thin parts pass warm light through.
    sc = mix(vec3(nl), sc, mix(0.6, 1.0, smoothstep(0.06, 0.4, chLum(m.diffuseColor))));
    if (vChN.w > 0.0) sc += vec3(1.0, 0.32, 0.16) * (pow(saturate(dot(V, -normalize(L.direction + cSoft * 0.4))), 3.0) + 0.3 * saturate(-ds)) * vChN.w * 0.35 * chTune.y;
    D = sc * alb * L.color * mix(1.0, cAO, 0.4);
#ifdef CH_RICH
    float F = 0.028 + 0.972 * pow(1.0 - vh, 5.0);
    // Dual lobe: a broad oily base and a tighter sheen.
    float sp = mix(chGGX(m.roughness * 0.78, nl, nv, nh), chGGX(min(1.0, m.roughness * 1.25), nl, nv, nh), 0.2);
    S = L.color * (nl * F * min(sp, 4.0) * cSpec * 0.5 * chTune.x);
#else
    S = L.color * (nl * pow(nh, 14.0) * 0.03 * cSpec * chTune.x);
#endif
  } else if (cMat == 1) {
    float w = saturate((d + 0.15) / 1.15);
    D = alb * L.color * w * mix(1.0, cAO, 0.4);
#ifdef CH_RICH
    float vis = saturate(1.0 / (4.0 * (nl + nv - nl * nv)));
    S = L.color * cSheenC * (nl * chCharlie(0.6, nh) * vis + w * 0.06);
    S += L.color * nl * 0.02 * chGGX(m.roughness, nl, nv, nh) * (0.4 + cWet);
#else
    float rim = 1.0 - nv;
    S = L.color * (cSheenC * w * (0.1 + 0.8 * rim * rim * rim) + nl * 0.012 * cWet);
#endif
  } else if (cMat == 2) {
    float w = saturate((d + 0.4) / 1.4);
    D = alb * L.color * mix(w * w * (1.6 - 0.6 * w), w, cPhoto) * mix(0.55, 1.0, cAO);
#ifndef CH_RICH
    S = L.color * (cAO * smoothstep(-0.1, 0.4, d) * chKK(cTan, H, 30.0) * (0.7 + 0.6 * (cShift + 0.5)) * chTune.x * (1.0 + cWet)) * (0.008 + m.diffuseColor * 0.08);
#else
    vec3 t1 = normalize(cTan - N * 0.08), t2 = normalize(cTan + N * 0.12);
    float e = mix(60.0, 20.0, cRough);
    float k1 = chKK(t1, H, e), k2 = chKK(t2, H, e * 0.3);
    float gate = cAO * smoothstep(-0.1, 0.4, d) * (0.7 + 0.6 * (cShift + 0.5));
    S = L.color * gate * (vec3(k1 * 0.01) + k2 * 0.03 * (m.diffuseColor * 3.0 + 0.03)) * chTune.x * (1.0 + cWet);
#endif
  } else if (cMat == 3) {
    D = alb * L.color * saturate((d + 0.3) / 1.3) * mix(0.4, 1.0, cAO);
    S = L.color * nl * min(0.025 * chGGX(0.12, nl, nv, nh), 6.0) * 0.5 * cAO;
  } else {
    RE_Direct_Physical(L, P, N, V, CN, m, out_);
    cSunD = out_.directDiffuse; cSunS = out_.directSpecular;
    return;
  }
  out_.directDiffuse += D; out_.directSpecular += S * mix(0.5, 1.0, cAO) * (1.0 - 0.4 * cPhoto * (cMat == 3 ? 0.0 : 1.0));
  cSunD = out_.directDiffuse; cSunS = out_.directSpecular;
}
#undef RE_Direct
#define RE_Direct chDirect
`;

const FLIGHT = /* glsl */ `
vec3 chWN = transpose(mat3(viewMatrix)) * normal;
#ifdef SR_LIT
vec3 chSunW = srLightDir;
#else
vec3 chSunW = vec3(0, 1, 0);
#endif
vec3 chRoomL = normalize(vec3(0.45, 1.0, 0.3));
float chKey = clamp(dot(chWN, chRoomL) * 0.8 + 0.32, 0.0, 1.0);
float chRoom = (0.2 + 1.35 * chKey) * mix(0.6, 1.1, smoothstep(0.0, 1.8, vChE.y));
{
  float f0 = 0.04, f90 = 1.0;
  if (cMat == 0 || cMat == 7) { f0 = 0.024 * cSpec * chTune.x; f90 = 0.45; }
  else if (cMat == 1) { f0 = 0.015 + 0.02 * cWet; f90 = 0.25 + 0.3 * cWet; cSheenC = (mix(vec3(chLum(diffuseColor.rgb)), diffuseColor.rgb, 0.6) * 0.5 + 0.035) * chTune.z * (0.7 + 0.6 * cVar); cSheenC *= 1.0 - 0.6 * cWet; cSheenC = mix(cSheenC, diffuseColor.rgb * 0.3 * chTune.z * (1.0 - 0.6 * cWet), cPhoto); }
  else if (cMat == 2) { f0 = 0.02 * chTune.x; f90 = 0.3; }
  else if (cMat == 3) { f0 = 0.03; f90 = 0.8; }
  if (cMat == 4 || cMat == 5) { f0 *= 1.0 - 0.3 * cPhoto; f90 *= 1.0 - 0.4 * cPhoto; }
  material.specularColor = vec3(f0); material.specularF90 = f90;
  material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, cMetal);
}
#ifdef SR_LIT
srWetMask = 0.0; srPuddleMask = 0.0;
srIndoorMix = vChZ.w; srSkyVis = vChY.x;
srLocalIrradiance = vChZ.rgb * chRoom;
#else
totalEmissiveRadiance += diffuseColor.rgb * vChZ.rgb * 0.318 * chRoom * cAO;
#endif
`;

const FPOST = /* glsl */ `
{
  vec3 V = normalize(vViewPosition);
  float nv = saturate(dot(normal, V));
  // Local lights arrive through the shared path; shape them to match.
  vec3 locD = max(reflectedLight.directDiffuse - cSunD, 0.0), locS = max(reflectedLight.directSpecular - cSunS, 0.0);
  float ao = clamp(cAO, 0.0, 1.0);
  if (cMat == 0) locS *= 0.8;
  else if (cMat == 2) { locS *= 0.5 + cShift; }
  else if (cMat == 1) locS += locD * pow(1.0 - nv, 3.0) * 0.35 * chTune.z * (1.0 - 0.6 * cPhoto);
  reflectedLight.directDiffuse = cSunD + locD * mix(0.6, 1.0, ao);
  reflectedLight.directSpecular = cSunS + locS * ao;
#ifdef SR_LIT
  float open = (1.0 - vChZ.w) * vChY.x;
#ifdef SR_CITY
  if (srBound && SRC_FAR.w > 0.0 && vChZ.w < 1.0) {
    vec4 pool = srCityFar(srWorld.xz);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.318 * pool.rgb * 0.3 * (1.0 - smoothstep(0.0, 10.0, srWorld.y - pool.a)) * (0.8 - 0.3 * chWN.y) * (1.0 - vChZ.w);
  }
#endif
  // Sunlight bounced off the paving onto downward and side faces.
  float bnc = saturate(0.45 - 0.55 * chWN.y) * mix(1.0, 0.55, smoothstep(0.2, 1.7, vChE.y));
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.2, 0.18, 0.155) * srLightColor * srLightIntensity * max(srLightDir.y, 0.0) * 0.318 * bnc * open * 0.6;
#endif
  // Sky light arrives mostly from above, so faces turned down or sideways fall off.
  float chShade = (1.0 - 0.6 * cSunLit * smoothstep(-0.3, 0.3, dot(chWN, chSunW))) * (1.0 - vChZ.w);
  float chTop = mix(0.5, 1.2, saturate(chWN.y * 0.8 + 0.5)) * mix(0.8, 1.0, smoothstep(0.2, 1.6, vChE.y));
  reflectedLight.indirectDiffuse *= mix(1.0, chTop, chShade * (1.0 - 0.4 * cPhoto));
  if (cMat == 0) {
    // Light re-entering skin from nearby skin deepens its colour a little under open sky.
    vec3 sk = reflectedLight.indirectDiffuse;
    float deep = chTune.y * (1.0 - vChZ.w) * (1.0 - cPhoto);
    reflectedLight.indirectDiffuse = max(mix(vec3(chLum(sk)), sk, 1.0 + 0.05 * deep - 0.1 * vChZ.w * (1.0 - cPhoto)), 0.0);
  }
  vec3 amb = reflectedLight.indirectDiffuse;
  vec3 irr = amb / max(material.diffuseContribution, vec3(0.002));
  irr = min(irr, vec3(4.0));
  // Multi-bounce occlusion keeps cavities coloured.
#ifdef CH_RICH
  vec3 a_ = 2.0404 * diffuseColor.rgb - 0.3324, b_ = -4.7951 * diffuseColor.rgb + 0.6417, c_ = 2.7552 * diffuseColor.rgb + 0.6903;
  vec3 occ = max(vec3(ao), ((ao * a_ + b_) * ao + c_) * ao);
#else
  vec3 occ = ao + (1.0 - ao) * ao * diffuseColor.rgb * 1.5;
#endif
  if (cMat == 0) occ = max(occ, mix(vec3(0.26, 0.16, 0.14), vec3(1.0), ao));
  reflectedLight.indirectDiffuse = amb * occ;
#ifdef CH_RICH
  float so = saturate(pow(nv + ao, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + ao);
#else
  float so = ao;
#endif
  reflectedLight.indirectSpecular *= so * (cMat == 3 ? ao : cMat == 2 ? 0.3 : cMat == 0 ? 0.7 : cMetal > 0.5 ? 1.0 : 0.7) * (cMat == 3 || cMetal > 0.5 ? 1.0 : 1.0 - 0.35 * cPhoto);
  vec3 up = normalize((viewMatrix * vec4(mix(vec3(0.2, 1.0, 0.1), chRoomL, vChZ.w), 0.0)).xyz);
  if (cMat == 1) reflectedLight.indirectSpecular += mix(vec3(chLum(irr)), irr, 0.5) * cSheenC * (0.06 + 0.5 * pow(1.0 - nv, 3.0) + 0.8 * saturate(chWN.y)) * ao * saturate(0.6 + chWN.y * 0.6);
  else if (cMat == 2) {
    // Broad neutral lustre from the sky or ceiling, strongest over the crown.
    float k = chKK(normalize(cTan + normal * 0.05), normalize(V + up), 12.0) * saturate(chWN.y + 0.7);
    float crown = 0.4 + 1.3 * saturate(chWN.y);
    reflectedLight.indirectSpecular += mix(vec3(chLum(irr)), irr, 0.4) * (k * crown + 0.25 + 0.3 * vChZ.w) * (0.028 + diffuseColor.rgb * 0.2) * ao * chTune.x * clamp(0.4 + 1.2 * (cShift + 0.5), 0.3, 1.6) * (1.0 - 0.6 * cPhoto);
  } else if (cMat == 3) {
    // A small catchlight from the brightest part of the surroundings.
    vec3 R = reflect(-V, normal);
    vec3 key = normalize(V * 0.8 + up * 0.6 + vec3(0.25, 0.0, 0.0));
    reflectedLight.indirectSpecular += irr * smoothstep(0.975, 0.995, dot(R, key)) * 0.9 * ao;
  } else if (cMat == 0 && vChZ.w > 0.0) {
    float nh = saturate(dot(normal, normalize(V + up)));
    reflectedLight.indirectSpecular += irr * pow(nh, 18.0) * 0.05 * cSpec * ao * vChZ.w * chTune.x;
  }
}
`;

const DEPTH_F = `if ((int(vChB.x + 0.5) & 512) != 0 && texture(chAlb, vec3(vChA.xy, vChB.y)).a < vChB.z) discard;`;

// Without a normal attribute three.js drops the normal offset for shadow lookups.
const VSHADOW = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
vSunShadowWorldNormal = normalize(mat3(modelMatrix) * gN);
vSunShadowWorldPosition.xyz += vSunShadowWorldNormal * 0.012;
#endif
`;

export const GLSL = { vshadow: VSHADOW, vert: VERT + VERT_FULL + '#define CH_FULL\n' + SKIN, vertDepth: VERT + SKIN, fpars: FCOMMON + FPARS, fmain: FMAIN, fnormal: FNORMAL, fbrdf: FBRDF, flight: FLIGHT, fpost: FPOST, dpars: FCOMMON, dmain: DEPTH_F };
