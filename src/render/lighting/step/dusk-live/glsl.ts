import { DATA_H, DATA_W } from '../../city/layout';
/** Kart slots borrowed from the night field: count in y of the first, then karts, then their box. */
export const KART_SLOT = 36, KARTS = 8, KART_BOX = 46;

/** x, y grid origin; z output scale (1 / exposure); w weight. The next slot holds dome gain, dome cooling, the height above every source and ground height. */
export const DUSK_SLOT = 47;
export const D_HEAD = DATA_H * DATA_W;
export const D_LIGHTS = 1024;
export const D_L0 = D_HEAD + DATA_W;
export const D_N = 64, D_CELL = 6, D_PER = 12;
export const D_G0 = D_L0 + D_LIGHTS * 4;
export const D_ROWS = (D_G0 + D_N * D_N * (D_PER / 4) - D_HEAD) / DATA_W;


export const DUSK_PARS = /* glsl */ `
#define SR_DUSK
#define SRD0 srEnv[${DUSK_SLOT}]
const vec3 SRD_W = vec3(0.2126, 0.7152, 0.0722);
vec3 srDuskSat(vec3 c, float s) { return max(mix(vec3(dot(c, SRD_W)), c, s), 0.0); }
vec3 srDuskKnee(vec3 e, float k) { return e / (1.0 + dot(e, SRD_W) / k); }
vec4 srDuskAt(int i) { return texelFetch(srCityData, ivec2(i & ${DATA_W - 1}, i >> ${Math.log2(DATA_W)}), 0); }
// Short, soft shade under each kart, pushed a little away from L.
// Guarded blocks throughout: continue inside these loops is costly on some GPUs.
float srDuskKart(vec3 p, vec3 L) {
  float v = 1.0;
  vec4 box = srEnv[${KART_BOX}];
  if (all(greaterThan(p.xz, box.xy)) && all(lessThan(p.xz, box.zw))) {
    for (int i = 0; i < ${KARTS}; i++) {
      if (float(i) >= srEnv[${KART_SLOT}].y) break;
      vec4 K = srEnv[${KART_SLOT + 1} + i];
      vec2 r = p.xz - K.xz;
      if (dot(r, r) < 6.0 && abs(p.y - K.y) < 0.5) {
        vec2 Fw = vec2(-sin(K.w), -cos(K.w));
        r += L.xz / max(L.y, 0.6) * 0.3;
        vec2 b = abs(vec2(dot(r, vec2(-Fw.y, Fw.x)), dot(r, Fw))) - vec2(0.45, 0.75);
        float sd = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 0.1;
        v = min(v, smoothstep(-0.2, 0.45, sd));
      }
    }
  }
  return v;
}
// Light of the lamps binned over p. Each source has a soft footprint on the ground around an aim point.
// A: position, 1/reach². B: peak rgb, ground height. C: aim xz, axis xz. E: 1/length, 1/width, one-sided, height.
vec3 srDuskLamps(vec3 p, vec3 n, float wrap, float shade, float spread) {
  vec3 sum = vec3(0.0), top = vec3(0.0), lead = vec3(0.0, 1.0, 0.0);
  float most = 0.0;
  ivec2 c = ivec2(floor((p.xz - SRD0.xy) / ${D_CELL}.0));
  // Above the ceiling no source reaches.
  if (p.y < srEnv[${DUSK_SLOT + 1}].z && c.x >= 0 && c.y >= 0 && c.x < ${D_N} && c.y < ${D_N}) {
    int base = ${D_G0} + (c.y * ${D_N} + c.x) * ${D_PER / 4};
    float up = smoothstep(0.6, 0.95, n.y), inv = 1.0 / spread;
    vec4 ids = srDuskAt(base);
    for (int i = 0; i < ${D_PER}; i++) {
      if ((i & 3) == 0 && i > 0) ids = srDuskAt(base + (i >> 2));
      int id = int(ids.x);
      ids = ids.yzwx;
      if (id == 0) break;
      vec4 A = srDuskAt(id);
      vec2 o = p.xz - A.xz;
      float q = dot(o, o) * A.w;
      if (q < 1.0) {
        vec4 B = srDuskAt(id + 1), C = srDuskAt(id + 2), E = srDuskAt(id + 3);
        vec2 r = p.xz - C.xy;
        vec2 l = vec2(dot(r, C.zw), dot(r, vec2(-C.w, C.z))) * E.xy * inv;
        // One-sided spill leaves the frontage and fades out across the street.
        if (E.z > 0.5 && l.x < 0.0) l.x *= 4.0;
        float m = dot(l, l);
        float f = 1.0 / (1.0 + m * (1.0 + 0.6 * m));
        float w = 1.0 - q; w *= w;
        vec3 D = A.xyz - p;
        vec3 L = D * inversesqrt(max(dot(D, D), 1e-4));
        float nl = saturate((dot(n, L) + wrap) / (1.0 + wrap));
        // Level ground takes the footprint as drawn; other faces take it by their facing.
        float recv = mix(nl * 1.2, 1.0 + 1.5 * (dot(n, L) - L.y), up);
        float vert = 1.0 - smoothstep(E.w * 0.8, E.w * 1.8 + 2.0, p.y - B.w);
        float k = f * w * max(recv, 0.0) * vert;
        vec3 e = B.rgb * k;
        sum += e; top = max(top, e);
        if (e.g > most) { most = e.g; lead = L; }
      }
    }
  }
  // Overlapping sources add only in part, so each pool keeps its shape.
  vec3 res = top + (sum - top) * 0.3;
  if (shade > 0.0 && most > 0.0) res *= mix(1.0, srDuskKart(p, lead), shade);
  return res;
}
`;

/** Replaces the gathered light of every lit surface after its owner has finished. */
export const DUSK_LATE = /* glsl */ `
#ifdef SR_DUSK
#define Q_skyR 0.6268
#define Q_skyG 0.7643
#define Q_skyB 0.9707
#define Q_wall 0.2800
#define Q_leaf 1.0000
#define Q_leafChroma 0.6000
#define Q_leafLamp 0.2500
#define Q_leafCool 0.3000
#define Q_lamp 1.0000
#define Q_spec 0.4000
#define Q_emit 2.0000
#define Q_knee 2.8000
#define Q_stockGain 2.5000
#define Q_paveGain 0.6600
#define Q_groundHold 0.3500
#define Q_groundSpec 0.0300
#define Q_wallPivot 0.3500
#define Q_wallCmp 0.4000
#define Q_wallLamp 0.3000
#define Q_wallDir 0.5000
#define Q_bodySky 0.6000
#define Q_bodyLamp 0.4500
#define Q_bodyKeep 0.2000
#define Q_item 0.8500
#define Q_kartSky 0.7000
#define Q_kartLamp 0.5000
#define Q_kartKeep 0.4000
#define Q_kartSpec 0.8000
#define Q_bounce 0.0300
#define Q_groundEmit 0.1000
#define Q_ownShape 0.0800
#define Q_wallRise 0.6000
#define Q_occ 0.5000
#define Q_kartShade 0.5500
#define Q_lampChroma 0.8500
#define Q_wallChroma 0.8500
#define Q_foot 0.7500
#define Q_groundChroma 0.8500
#define Q_graze 0.0120
#define Q_skyYield 0.3500
#define Q_spread 0.9000
#define Q_relief 1.5000
#define Q_wallSpread 1.3000
#define Q_paveSky 0.8500
#define Q_paveChroma 1.0500
#endif
#if defined(SR_LIT) && defined(SR_DUSK) && defined(SRD_COMPACT)
if (srBound && SRD0.w > 0.0) {
  vec3 dS = vec3(Q_skyR, Q_skyG, Q_skyB);
  vec3 dP = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
  vec3 dOwn = (reflectedLight.indirectDiffuse + reflectedLight.directDiffuse) / SRD0.z;
  float dL = dot(dOwn, SRD_W);
  vec3 dC = srDuskSat(dOwn, Q_leafChroma) * Q_leaf * mix(vec3(1.0), dS / max(dot(dS, SRD_W), 1e-4), Q_leafCool);
  vec3 dE = srDuskKnee(srDuskLamps(dP, vec3(0.0, 1.0, 0.0), 1.0, 0.0, Q_spread) * Q_leafLamp, Q_knee);
  vec3 dNew = (dC + mix(vec3(1.0), dOwn / max(dL, 1e-4), 0.6) * min(dL * 4.0, 0.1) * dE) * SRD0.z;
  outgoingLight = mix(outgoingLight, dNew, SRD0.w);
}
#elif defined(SR_LIT) && defined(SR_DUSK) && (defined(STANDARD) || defined(LAMBERT) || defined(PHONG)) && !defined(SR_NO_INDIRECT) && !defined(SR_NO_OUTPUT) && !defined(SRD_OFF) && !defined(SR_LOCAL_ENV) && !defined(W_LAYERS) && !defined(PREMULTIPLIED_ALPHA)
if (srBound && SRD0.w > 0.0 && srIndoorMix < 0.75 && dot(srWorldN, srWorldN) > 0.25) {
  vec3 dN = normalize(srWorldN), dP = srWorld;
  vec3 dS = vec3(Q_skyR, Q_skyG, Q_skyB), dTint = dS / max(dot(dS, SRD_W), 1e-4);
#ifdef STANDARD
  vec3 dAlb = material.diffuseContribution;
#else
  vec3 dAlb = material.diffuseColor;
#endif
  vec3 dOwnD = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  vec3 dOwnS = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
  vec3 dRest = max(outgoingLight - dOwnD - dOwnS, vec3(0.0));
  float dW = SRD0.w * (1.0 - smoothstep(0.3, 0.75, srIndoorMix));
  float dH = dP.y - srEnv[${DUSK_SLOT + 1}].w;
  vec2 dSun = normalize(srSunDir.xz + vec2(-1e-4, 0.0));
  float dSide = 1.0 + Q_wallDir * dot(dN.xz, dSun);
  vec3 dNew;
#if defined(SRD_LEAF) || defined(SRD_GRASS)
  vec3 dOwn = (dOwnD + dOwnS * 0.5) / SRD0.z;
  vec3 dC = srDuskSat(dOwn, Q_leafChroma) * Q_leaf * mix(vec3(1.0), dTint, Q_leafCool);
  vec3 dE = srDuskKnee(srDuskLamps(dP, dN, 0.6, 0.0, Q_spread) * Q_leafLamp, Q_knee);
  dNew = (dC + srDuskSat(dAlb, 0.7) * dE) * SRD0.z + dRest;
#elif defined(SRD_ITEM)
  dNew = outgoingLight * Q_item;
#elif defined(SRD_PERSON)
  float dAO = srAO;
#ifdef SRD_AO
  dAO *= SRD_AO;
#endif
  vec3 dSky = dS * (0.5 + 0.5 * dN.y) * dSide * Q_bodySky + vec3(1.1, 1.0, 0.9) * Q_bounce;
  vec3 dE = srDuskKnee(srDuskLamps(dP, dN, 0.3, 0.0, Q_spread) * Q_bodyLamp, Q_knee);
  dNew = dAlb * (dSky + dE) * dAO * SRD0.z + srDuskSat(dOwnD, 0.6) * mix(vec3(1.0), dTint, 0.5) * Q_bodyKeep + dOwnS * 0.6 + dRest;
#elif defined(SRD_BODY)
  vec3 dSky = dS * (0.55 + 0.45 * dN.y) * Q_kartSky;
  vec3 dE = srDuskKnee(srDuskLamps(dP, dN, 0.3, 0.0, Q_spread) * Q_kartLamp, Q_knee);
  dNew = dAlb * (dSky + dE) * SRD0.z + dOwnD * Q_kartKeep + dOwnS * Q_kartSpec + dRest;
#else
  vec3 dG = normalize(transpose(mat3(viewMatrix)) * nonPerturbedNormal);
  float dUp = smoothstep(0.55, 0.9, dG.y);
  float dGnd = dUp * (1.0 - smoothstep(1.5, 3.5, dH));
#ifdef SRD_DRESS
  // Asphalt ramps laid over the road are lit as road, whatever their slope or height.
  float dRamp = abs(vDSurf.x - 60.0) < 0.5 && dG.y > 0.4 ? 1.0 : 0.0;
  dUp = max(dUp, dRamp); dGnd = max(dGnd, dRamp);
  dAlb *= mix(1.0, 0.9, dRamp);
#endif
  float dA = max(dot(dAlb, SRD_W), 1e-3);
  // Each owner's ground is brought to one level as a whole, which keeps its texture.
#ifdef SRD_STOCK
  float dGain = Q_stockGain;
#elif defined(SRD_PAVE)
  float dGain = Q_paveGain;
#else
  float dGain = 1.0;
#endif
  float dGa = dA * dGain;
  if (dGa > 0.16) dGain *= pow(0.16 / dGa, Q_groundHold);

  vec3 dGround = srDuskSat(dAlb * dGain, Q_groundChroma);
  vec3 dWall = srDuskSat(dAlb * min(pow(dA / Q_wallPivot, -Q_wallCmp), 2.0), Q_wallChroma);
  vec3 dAl = mix(dWall, dGround, dGnd);
  float dOcc = mix(1.0, srAO, 0.9) * mix(Q_occ, 1.0, saturate(srSkyVis));
  // Skylight reaches higher storeys and faces turned to the afterglow.
  float dFace = Q_wall * dSide * (0.8 + 0.4 * dN.y) * mix(Q_foot, 1.0, smoothstep(0.0, 4.0, dH)) * (1.0 + Q_wallRise * smoothstep(4.0, 40.0, dH));
  dFace *= mix(0.55, 1.0, smoothstep(-0.8, -0.2, dN.y));
  vec3 dSky = dS * mix(dFace, mix(0.6, 1.0, dGnd), dUp) * dOcc;
#ifdef SRD_PAVE
  dSky *= Q_paveSky;
#endif
  dSky += vec3(1.1, 1.0, 0.9) * Q_bounce * (1.0 - dUp) * (1.0 - smoothstep(3.0, 25.0, dH)) * dOcc;
  float dShade = dGnd > 0.5 ? Q_kartShade : 0.0;
  if (dShade > 0.0) dSky *= mix(1.0, srDuskKart(dP, vec3(0.0, 1.0, 0.0)), dShade * 0.6);
  // Relief of the surface shows faintly even under an even sky.
  vec3 dKey = normalize(vec3(dSun.x, 1.2, dSun.y));
  float dRel = clamp(1.0 + Q_relief * dot(dN - dG, dKey), 0.6, 1.4);
  dSky *= dRel;
  vec3 dLN = dN;
#ifdef SRD_DRESS
  if (dRamp > 0.5) dLN = normalize(dN - dG + vec3(0.0, 1.0, 0.0));
#endif
  vec3 dE = srDuskLamps(dP + dG * 0.05, dLN, 0.1, dShade, mix(Q_wallSpread, Q_spread, dGnd)) * Q_lamp * mix(1.0, srAO, 0.6);
  dE *= mix(Q_wallLamp * mix(1.0, 0.4, smoothstep(5.0, 14.0, dH)), 1.0, dGnd);
  #ifdef SRD_PAVE
  dE = srDuskSat(srDuskKnee(dE, Q_knee), Q_paveChroma);
#else
  dE = srDuskSat(srDuskKnee(dE, Q_knee), Q_lampChroma);
#endif
  // Where lamps dominate, less of the sky's cast remains, so warm and cool areas stay apart.
  dSky *= 1.0 - Q_skyYield * saturate(dot(dE, SRD_W) / 0.6);
  vec3 dView = normalize(cameraPosition - dP);
  float dFr = pow(1.0 - saturate(dot(dView, dG)), 4.0);
  vec3 dGraze = dS * (Q_graze * dFr * dGnd) * dOcc * dRel;
  // Strongly coloured glow on the ground marks race cues and stays.
  float dHi = max(dRest.r, max(dRest.g, dRest.b)), dLo = min(dRest.r, min(dRest.g, dRest.b));
  float dCue = smoothstep(0.35, 0.6, 1.0 - dLo / max(dHi, 1e-5)) * step(dRest.r, dRest.b + dRest.g * 0.5);
  dNew = (dAl * (dSky + dE) + dGraze) * SRD0.z + dOwnD * Q_ownShape * (1.0 - dGnd) + dOwnS * mix(Q_spec, Q_groundSpec, dGnd) + dRest * mix(Q_emit, mix(Q_groundEmit, 1.0, dCue), dGnd);
#endif
  outgoingLight = mix(outgoingLight, dNew, dW);
}
#endif
`;
