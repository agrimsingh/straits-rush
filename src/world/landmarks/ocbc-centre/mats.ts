// Materials and shading for OCBC Centre.
import { extendUber, surface, type BakeSurface, type ScanId, type SurfaceSpec } from '../_kit/kit';
import { palette, type Facade } from './facade';
import { FRONT_REST, frontGeo } from './ocbc-front-look';
import { FIT_LAYOUT, FIT_LIT, FIT_PARS, FIT_POST, FIT_REST, fitUniforms } from './ocbc-fit';
import { GEO_LIT, GEO_PARS, GEO_POST, GEO_REST, GEO_REST_END, geoMats } from './ocbc-geo-look';
import { LIGHT_LIT, LIGHT_PARS, LIGHT_POST, LIGHT_REST, LIGHT_VERT, LIGHT_VERT_PARS, lightGeo } from './ocbc-light';
import { PHOTO_GLASS, PHOTO_LAYOUT, PHOTO_LIT, PHOTO_PARS, PHOTO_POST, PHOTO_REST, photoUniforms } from './photo';
import { CAPS, FRAME, H, TIERS, TW, tierTop } from './plan';

export const GRANITE = 0xb3aca2;
/** White floodlight on the cores (commons-45047763, commons-146244452). */
const FLOOD = 0xf4ebdf;
const C = Math.cos(-FRAME.rotationY).toFixed(5), S = Math.sin(-FRAME.rotationY).toFixed(5);
const g = (v: number) => v.toFixed(3);
const [T0, T1, T2] = TIERS, [E0, E1, E2] = TIERS.map((_, i) => tierTop(i) + CAPS[i]);

// Tags: 1 granite of the cores (phase = metres from the middle of the flat face, continuing round the core),
// 5 car park, 6 Centre East, 7 shopfronts of Centre East.
// lmU0 on other surfaces: x kind (1 outdoor, 2 indoor, 3 lamp, 4 paving, 6 deck edge, 7 portal reveal, 8 red portal frame, 9 steps, 10 Centre East bands, 20 and up the tower in ocbc-geo-look.ts), y wear or light, z joint pitch, w joint height.
const PARS = /* glsl */`
float oRuns(vec2 p) { return lmN(vec2(p.x * 2.7, p.y * 0.3)) * 0.6 + lmN(vec2(p.x * 8.0, p.y * 0.7)) * 0.4; }
// Height below the underside of the nearest tier above, or 99.
float oUnder(float y) {
  if (y < ${g(T0)}) return ${g(T0)} - y;
  if (y > ${g(E0)} && y < ${g(T1)}) return ${g(T1)} - y;
  if (y > ${g(E1)} && y < ${g(T2)}) return ${g(T2)} - y;
  return 99.0;
}
// Height above the nearest tier top below, or 99.
float oOver(float y) {
  if (y > ${g(E2)}) return y - ${g(E2)};
  if (y > ${g(E1)} && y < ${g(T2)}) return y - ${g(E1)};
  if (y > ${g(E0)} && y < ${g(T1)}) return y - ${g(E0)};
  return 99.0;
}
// Position in the landmark's own frame.
vec2 oLocal() {
  vec2 d = vLmWorld.xz - vec2(${g(FRAME.origin[0])}, ${g(FRAME.origin[2])});
  return vec2(d.x * ${C} + d.y * ${S}, -d.x * ${S} + d.y * ${C});
}
bool isDeck0(float w) { return w > 50.0; }
float oSoft(float v, float c, float r) { float d = (v - c) / r; return exp(-d * d); }
// Authored night light, held steady on screen.
vec3 oLight(vec3 c, float k) { return c * k * uLmNight * lmDisplay(); }
// Floodlight on the cores in display units: washes rising beside the tiers, strongest in the lower half.
float oFlood(float x, float y, float south) {
  float ax = abs(x);
  float band = oSoft(ax, ${g(TW + 4)}, 3.6) * smoothstep(${g(TW - 3)}, ${g(TW + 1)}, ax);
  float wide = oSoft(ax, ${g(TW + 6)}, 9.0) * smoothstep(${g(TW - 6)}, ${g(TW + 2)}, ax);
  float rise = 0.015 + 1.2 * exp(-max(y - 22.0, 0.0) / 50.0) + 0.75 * oSoft(y, ${g(T1 + 8)}, 18.0) + 0.15 * oSoft(y, ${g(T2 + 4)}, 16.0);
  rise *= mix(0.04, 1.0, smoothstep(10.0, 26.0, y));
  float over = oOver(y);
  float gap = over < 50.0 && y < ${g(E2)} ? (1.0 - smoothstep(${g(TW - 1)}, ${g(TW + 2)}, ax)) * 0.28 * exp(-over / 4.0) : 0.0;
  return (band * rise + wide * (0.008 + 0.05 * rise) + gap) * mix(1.0, 0.6, south);
}
`;

const LAYOUT = /* glsl */`
scallopK = 0.0; weatherK = 0.6; revealK = 0.7; coatK = 0.8; ambK = 0.95; blindsK = 0.9;
if (fTag > 0.5 && fTag < 1.5) {
  float ax = abs(fPhase), y = uv.y;
  float inside = 1.0 - smoothstep(${g(TW - 0.5)}, ${g(TW + 2.5)}, ax);
  float under = oUnder(y), over = oOver(y);
  occ *= 1.0 - 0.45 * inside * exp(-under / 5.0) - 0.2 * inside * exp(-over / 2.0);
  wall *= 1.0 - 0.3 * inside * exp(-under / 4.0);
  // shade in the slot beside each tier
  float beside = (under > 50.0 && over > 50.0) ? exp(-max(ax - ${g(TW)}, 0.0) / 1.6) : 0.0;
  occ *= 1.0 - 0.4 * beside;
  wall *= 1.0 - 0.25 * beside;
  // weathering gathers under the parapet and below the tiers
  float streak = smoothstep(0.5, 0.9, oRuns(vec2(fPhase, y * 0.25)));
  wall *= 1.0 - 0.1 * streak * exp(-(${g(H)} - y) / 14.0) - 0.08 * streak * inside * exp(-under / 6.0);
  flood = 0.0;
  // occlusion where the wall meets the terrace, the portal jambs and the vents
  float northK = step(oLocal().y, 0.0);
  float jamb = northK * (1.0 - step(${g(12.4 + 0.6)}, y)) * exp(-max(ax - 14.5, 0.0) / 0.5) * step(14.4, ax);
  float ground = exp(-max(y - 0.9, 0.0) / 0.7);
  float head = northK * inside * exp(-max(${g(T0 - 1.3)} - y, 0.0) / 1.2) * step(y, ${g(T0)});
  float ao2 = 0.18 * jamb + 0.22 * ground + 0.2 * head;
  occ *= 1.0 - ao2; wall *= 1.0 - ao2 * 0.8;
  // batches of granite panels differ slightly in tone
  wall *= 0.96 + 0.08 * lmH(floor(vec2(uv.x / 1.8, y / 3.6)) + side);
} else if (fTag > 5.5 && fTag < 6.5) {
  // shadow under each modelled band
  float under2 = (0.86 - fract(uv.y / 3.6)) * 3.6;
  float sh = exp(-max(under2, 0.0) / 0.45) * step(0.0, under2);
  occ *= 1.0 - 0.4 * sh; glassC *= 1.0 - 0.35 * sh; reflK = 1.0 - 0.5 * sh;
} else if (fTag > 6.5) {
  // each tenancy behind the colonnade has its own light
  float ten = lmH(floor(vec2(uv.x / 9.0, uv.y / 6.0)) + 2.0);
  litC *= 0.45 + 0.9 * ten; glassC *= 0.7 + 0.5 * ten;
  float head2 = smoothstep(3.6, 5.2, mod(uv.y, 6.0));
  occ *= 1.0 - 0.5 * head2; glassC *= 1.0 - 0.4 * head2;
} else if (fTag > 4.5 && fTag < 5.5) {
  // open car park decks
  coatK = 0.0; blindsK = 0.0; lit = 0.0; revealK = 0.5;
}
`;

const POST = /* glsl */`
{
  float stoneK = 1.0 - glassK;
  float near = 1.0 - smoothstep(0.1, 0.4, max(fw.x, fw.y));
  vec2 pc = floor(uv / (cell / max(F6.xy, vec2(1.0))));
  float pv = lmH(pc + side * 1.3) - 0.5;
  roughnessFactor = mix(roughnessFactor, clamp(roughnessFactor + pv * 0.14 * near, 0.3, 1.0), stoneK);
  if (fTag > 0.5 && fTag < 1.5) {
    // splash dirt at the foot of the cores
    float foot = 1.0 - smoothstep(0.9, 1.8 + 0.6 * lmN(uv * 0.9), uv.y);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.84, 0.82, 0.79), foot);
    // an occasional replaced tile
    diffuseColor.rgb *= 1.0 - 0.1 * step(0.985, lmH(pc + 3.7)) * near;
    vec2 lp = oLocal();
    float south = step(0.0, lp.y);
    float tex = clamp(dot(diffuseColor.rgb, vec3(0.33)) / 0.44, 0.6, 1.3);
    totalEmissiveRadiance = oLight(floodC, oFlood(fPhase, uv.y, south) * tex);
    // warm pool around the lettering on the crown
    float sx = south > 0.5 ? lp.x : -lp.x;
    totalEmissiveRadiance += oLight(vec3(1.0, 0.7, 0.42), 2.4 * oSoft(sx, 2.0, 20.0) * exp(-max(uv.y - ${g(E2)}, 0.0) / 9.0) * step(${g(E2 - 1)}, uv.y) * step(abs(lp.y), 11.0) * (1.0 - smoothstep(${g(TW)}, ${g(TW + 8)}, abs(lp.x))));
  } else if (fTag > 4.5 && fTag < 5.5) {
    metalnessFactor = 0.0; roughnessFactor = mix(roughnessFactor, 0.9, glassK);
    // fluorescent tubes on every deck
    float tube = fCov(g.x * 2.0, 0.25, 0.75, w.x * 2.0) * fCov(g.y, lo.y + fill.y * 0.68, lo.y + fill.y * 0.8, w.y);
    float deck = (0.06 + 0.3 * pf.y * pf.y) * (0.4 + 1.0 * lmH(id + 4.0)) + 4.0 * tube;
    totalEmissiveRadiance = oLight(vec3(0.72, 0.84, 1.0), deck * glassK + 0.012 * stoneK);
  } else if (fTag > 5.5 && fTag < 6.5) {
    // thin cool line along every slab of Centre East (mapillary-8334547563324355-right)
    float line = fCov(g.y, 0.1, 0.15, w.y);
    totalEmissiveRadiance += oLight(vec3(0.55, 0.85, 1.0), 1.2 * line);
  }
  // each granite panel sits a little off true
  vec2 tilt = (vec2(lmH(pc + 3.0), lmH(pc + 8.0)) - 0.5) * 0.03 * near * stoneK;
  normal = normalize(normal + lmTg * tilt.x + lmBt * tilt.y);
#if LM_TIER >= 2
  float fine = 1.0 - smoothstep(0.02, 0.08, max(fw.x, fw.y));
  float grain = lmN(uv * 38.0) * 0.5 + lmN(uv * 91.0) * 0.5;
  diffuseColor.rgb *= 1.0 + (grain - 0.5) * 0.12 * fine * stoneK;
  roughnessFactor += (lmN(uv * 2.3 + 5.0) - 0.4) * 0.05 * fine * glassK;
#endif
  lmScanMask = stoneK;
}
`;

const REST = /* glsl */`
float kind = lmU0.x;
vec2 q = vLmUv;
vec2 qw = max(fwidth(q), vec2(1e-4));
float hgt = vLmWorld.y - 4.0;
float wallK = smoothstep(0.4, 0.8, lmVert);
if ((kind > 0.5 && kind < 1.5) || kind > 5.5) {
  float v = lmN(q * 0.8 + 3.0);
  if (lmU0.z > 0.0 && (uOOn < 0.5 || (kind > 5.5 && kind < 6.5))) {
    vec2 jc = lmU0.zw, jg = q / jc, jw = qw / jc;
    float j = max(fCov(jg.x, -0.006 / jc.x, 0.006 / jc.x, jw.x), fCov(jg.y, -0.012 / jc.y, 0.012 / jc.y, jw.y));
    float pr = lmH(floor(jg) + 11.0) - 0.5;
    diffuseColor.rgb *= (1.0 - 0.45 * j) * (1.0 + pr * 0.12);
    roughnessFactor += pr * 0.16 + j * 0.2;
  }
  float foot = (1.0 - smoothstep(0.1, 0.8 + 0.5 * v, hgt)) * wallK;
  float streak = smoothstep(0.6, 0.9, oRuns(q)) * wallK * (1.0 - smoothstep(0.1, 0.4, qw.x));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.82, 0.8, 0.77), clamp((foot * 0.7 + streak * 0.3) * lmU0.y, 0.0, 1.0));
  diffuseColor.rgb *= 1.0 + (lmN(q * 0.21 + 9.0) - 0.5) * 0.14 * lmU0.y;
  roughnessFactor = clamp(roughnessFactor + (v - 0.5) * 0.16 + foot * 0.1, 0.08, 1.0);
  if (kind > 5.5) {
    vec2 lp = oLocal();
    float tex = clamp(dot(diffuseColor.rgb, vec3(0.33)) / 0.3, 0.5, 1.4);
    if (kind < 6.5) {
      // spill from the deck lights onto slab edges, with one brighter pool near the corner lamp
      float d = fract((hgt + 0.4) / 3.6);
      float pool = 0.25 + 0.75 * oSoft(length(lp - vec2(-62.6, 24.0)), 0.0, 22.0);
      float k = (0.006 + 0.03 * pool) * (lmWorldN.y < -0.5 ? 1.2 : 0.5 + 0.8 * smoothstep(0.2, 0.45, d)) * (0.7 + 0.6 * lmN(vec2(lp.x + lp.y, hgt) * 0.25));
      totalEmissiveRadiance = oLight(vec3(0.75, 0.85, 1.0), k * tex);
      diffuseColor.rgb *= 1.0 - 0.45 * uLmNight;
    } else if (kind < 7.5) {
      // the stone around the portal stays dark, catching a little spill from the frame
      float k = exp(-max(-lp.y - 8.0, 0.0) / 0.9);
      // the reveal darkens toward the glass
      float deep = smoothstep(10.5, 7.0, -lp.y);
      diffuseColor.rgb *= 1.0 - 0.3 * deep; lmOcc *= 1.0 - 0.3 * deep;
      totalEmissiveRadiance = oLight(vec3(1.0, 0.4, 0.18), (0.03 + 0.2 * k) * tex);
    } else if (kind > 9.5) {
      // cool strip under each band of Centre East, grazing the soffit
      float fy = mod(hgt, 3.6);
      float k = lmWorldN.y < -0.5 ? 1.3 : 1.2 * exp(-max(fy - 3.1, 0.0) / 0.12) * step(3.0, fy) + 0.02;
      totalEmissiveRadiance = oLight(vec3(0.55, 0.85, 1.0), k * tex);
    } else if (kind > 8.5) {
      // honed treads over darker risers, with contact shade in each corner
      float rise = 0.78 / 7.0, t = fract((hgt - 0.12) / rise + 0.02);
      float tread = step(0.5, lmWorldN.y);
      float into = fract((-lp.y - 19.6) / (2.6 / 6.0));
      float corner = mix(0.74 + 0.24 * smoothstep(0.3, 1.0, t), 0.72 + 0.3 * smoothstep(0.0, 0.5, into), tread);
      diffuseColor.rgb *= corner * (0.94 + 0.12 * lmH(vec2(floor(lp.x / 1.5), floor(hgt / rise + 0.5))));
      lmOcc *= mix(0.75, 1.0, tread);
      roughnessFactor = mix(0.7, 0.42 + 0.2 * v, tread);
      // light from the hall skims the treads
      float spill = exp(-lp.x * lp.x / 220.0) * (0.7 + 0.6 * lmN(vec2(lp.x * 0.3, 1.0)));
      totalEmissiveRadiance = oLight(vec3(1.0, 0.66, 0.38), (0.012 + 0.07 * spill) * mix(0.15, 1.0, tread) * tex);
    } else {
      // backlit red frame inside the portal, brightest along its middle (mapillary-8334547563324355-right)
      float across = min(abs(abs(lp.x) - 13.85), abs(hgt - 11.65));
      float core = exp(-across * across / 0.12) * (0.6 + 0.6 * lmN(vec2(lp.x * 0.3 + hgt * 0.4, 2.0)));
      float face = abs(lmWorldN.y) > 0.5 || abs(abs(lp.x) - 13.2) < 0.05 ? 0.7 : 1.0;
      // the raised outer lip stays red while the recessed panel glows
      if (-lp.y > 8.05) { face *= 0.55; core *= 0.2; }
      diffuseColor.rgb *= 1.0 - 0.6 * uLmNight;
      totalEmissiveRadiance = oLight(mix(vec3(1.0, 0.05, 0.005), vec3(1.0, 0.36, 0.03), clamp(core, 0.0, 1.0)), (1.2 + 2.4 * core) * face);
    }
  }
} else if (kind > 1.5 && kind < 2.5) {
  // interiors lit by their own fittings. vLmInfo.y scales the light, vLmInfo.z is the ceiling height.
  float top = vLmInfo.z > 0.5 ? vLmInfo.z : 10.0;
  vec3 c = diffuseColor.rgb;
  if (lmU0.z > 0.0) {
    vec2 jc = lmU0.zw, jg = q / jc, jw = qw / jc;
    float j = max(fCov(jg.x, -0.01 / jc.x, 0.01 / jc.x, jw.x), fCov(jg.y, -0.012 / jc.y, 0.012 / jc.y, jw.y));
    c *= (1.0 - 0.4 * j) * (1.0 + (lmH(floor(jg)) - 0.5) * 0.08);
  }
  vec2 lp = vLmWorld.xz / 3.6, lc = (fract(lp) - 0.5) * 3.6;
  float d2 = dot(lc, lc), vary = 0.8 + 0.4 * lmH(floor(lp));
  float pool = exp(-d2 / 2.0) * vary, up = lmWorldN.y;
  float hh = lmU0.w > 50.0 ? mod(hgt, 3.6) : hgt;
  float shadeK = up < -0.5 ? 0.55 + 0.6 * pool : up > 0.5 ? 0.7 + 0.5 * pool
    : 0.35 + 0.5 * smoothstep(0.0, top, hh) + 0.5 * pool * smoothstep(0.0, 3.0, hh) + 0.2 * lmWorldN.x - 0.1 * lmWorldN.z;
  if (!isDeck0(lmU0.w)) {
    // relief inside the hall: faces turned to the street are lit, returns fall into shade
    vec2 ln = vec2(lmWorldN.x * ${C} + lmWorldN.z * ${S}, -lmWorldN.x * ${S} + lmWorldN.z * ${C});
    if (abs(up) < 0.5) shadeK *= 0.72 + 0.38 * max(-ln.y, 0.0) + 0.18 * ln.x;
    else if (up < 0.0) shadeK *= 0.8;
  }
  // soft vertical sheen on the steel lining
  if (lmU0.w < 50.0 && abs(up) < 0.5) shadeK *= 0.8 + 0.4 * lmN(vec2(q.x * 0.9, q.y * 0.15));
  bool isDeck = lmU0.w > 50.0;
  vec3 lightC = mix(vec3(1.0, 0.86, 0.7), isDeck ? vec3(0.64, 0.8, 1.0) : vec3(1.0, 0.68, 0.42), uLmNight);
  // at night the light gathers near the fittings and leaves darker corners
  float along2 = q.x / 4.0, bay = 0.5 + 0.5 * cos(along2 * 6.2832);
  float zone = 0.3 + 1.3 * smoothstep(0.25, 0.75, lmN(vec2(q.x * 0.16, floor(hgt / 3.6) * 1.7)));
  float nightK = isDeck ? zone * (0.2 + 1.3 * (0.35 + 0.65 * bay) * (abs(up) < 0.5 ? smoothstep(1.4, 3.2, hh) : 0.8))
    : (0.25 + 1.5 * shadeK * shadeK) * (0.5 + 1.0 * lmN(vec2(q.x * 0.22, q.y * 0.12)));
  shadeK = mix(shadeK, nightK, uLmNight);
  totalEmissiveRadiance = c * lightC * lmU0.y * vLmInfo.y * shadeK * vLmColor.a * mix(isDeck ? 0.12 : 0.15, isDeck ? 2.1 : 3.1, uLmNight) * lmDisplay();
  diffuseColor.rgb = c * 0.12;
  roughnessFactor = max(roughnessFactor, 0.4);
  lmOcc = 0.3; lmProbe = 0.0;
#ifdef SR_LIT
  srIndoorMix = 1.0; srWetMask = 0.0; srSkyVis = 0.0; srLocalIrradiance = vec3(0.0);
#endif
} else if (kind > 2.5 && kind < 3.5) {
  float vary = 0.85 + 0.3 * lmH(floor(vLmWorld.xz / 3.0));
  totalEmissiveRadiance = t3.rgb * mix(lmU0.z, lmU0.y, uLmNight) * vary * vLmInfo.y * lmDisplay();
} else if (kind > 3.5 && kind < 4.5) {
  // pale granite setts in running bond (commons-32872244)
  vec2 jc = vec2(0.9, 0.45);
  vec2 jg = q / jc; jg.x += 0.5 * mod(floor(jg.y), 2.0);
  vec2 jw = qw / jc;
  float j = max(fCov(jg.x, -0.006 / jc.x, 0.006 / jc.x, jw.x), fCov(jg.y, -0.012 / jc.y, 0.012 / jc.y, jw.y));
  float pr = (lmH(floor(jg) + 5.0) - 0.5) * (1.0 - smoothstep(0.2, 0.6, jw.y));
  float v = lmN(q * 0.3);
  float macro2 = lmN(q * 0.08 + 4.0);
  diffuseColor.rgb *= (1.0 - 0.38 * j) * (1.0 + pr * 0.16 + (v - 0.5) * 0.1 + (macro2 - 0.5) * 0.12);
  roughnessFactor = clamp(roughnessFactor + pr * 0.12 + (v - 0.5) * 0.1, 0.35, 1.0);
}
`;

// Clear hall glass: mostly transparent head-on, mirroring at grazing angles.
const GLASS_CODE = /* glsl */`
vec3 V = normalize(vViewPosition);
float fres = pow(1.0 - clamp(abs(dot(lmN0, V)), 0.0, 1.0), 3.0);
float r = lmH(floor(vLmUv / vec2(2.3, 3.0)) + 3.0);
float a = mix(lmU0.x, lmU0.y, fres) * (0.9 + 0.2 * r) * mix(1.0, 0.6, uLmNight);
if (!gl_FrontFacing) a *= 0.5;
vec3 R = inverseTransformDirection(reflect(-V, lmN0), viewMatrix);
float az = atan(R.z, R.x);
float skyline = 0.2 + 0.3 * lmN(vec2(az * 5.0, 1.0));
float sky = smoothstep(skyline - 0.04, skyline + 0.04, R.y);
vec3 fake = mix(vec3(0.08, 0.1, 0.07), vec3(0.42, 0.47, 0.52), sky) * (1.0 - lmProbe) * (1.0 - uLmNight) * lmU0.z;
diffuseColor.rgb = vLmColor.rgb;
diffuseColor.a = clamp(a, 0.0, 0.9);
roughnessFactor = 0.05 + 0.03 * r;
metalnessFactor = 0.7;
normal = normalize(lmN0 + (lmTg * (r - 0.5) + lmBt * (fract(r * 7.3) - 0.5)) * 0.008);
totalEmissiveRadiance = fake * (0.3 + 1.2 * fres) * lmDisplay();
lmAO = 1.0; lmOcc = 1.0;
`;

function make() {
  const P = palette('ocbc-centre', PHOTO_LAYOUT + FIT_LAYOUT + LAYOUT, 16, PARS + PHOTO_PARS + FIT_PARS + GEO_PARS + LIGHT_PARS, { post: POST + PHOTO_POST + FIT_POST + GEO_POST + LIGHT_POST, rest: frontGeo(lightGeo(GEO_REST)) + REST + PHOTO_REST + FIT_REST + LIGHT_REST + FRONT_REST + GEO_REST_END, lit: PHOTO_LIT + FIT_LIT + GEO_LIT + LIGHT_LIT, vertex: LIGHT_VERT, vertexPars: LIGHT_VERT_PARS, uniforms: { ...photoUniforms, ...fitUniforms } });
  const glassPass = extendUber({ id: 'ocbc-centre-glass', pass: 'glass', code: GLASS_CODE + PHOTO_GLASS, pars: 'uniform float uOOn;', uniforms: { uOOn: photoUniforms.uOOn } });
  const granite = { scan: 'granite' as ScanId, scanScale: 1.6, scanStrength: 0.6, scanMacro: 0.4 };
  const none = { color: 0, intensity: 0 };
  const annex: Facade = { wall: 0xb4b2ac, glass: 0x46525a, cell: [3.4, 3.6], fill: [0.95, 0.5], centre: 0.6, recess: 0.25, rough: 0.6, reflect: 0.55, mullions: 1, lit: 0.22, cluster: 3, glow: 0.8, variation: 0.4, light: 0xffe6c4, light2: 0xdde8f6, surface: { ...granite, bake: { light: 0.2, density: 0.3 } } };
  const out = (color: number, o: SurfaceSpec & { wear?: number; joint?: [number, number]; glowK?: number; keep?: number; kind?: number; trim?: boolean; tint?: number } = {}) => {
    const { kind = 1, wear = 0.6, joint = [0, 1], glowK = 0.08, keep = 0, trim, tint = 0xfff0dc, ...rest } = o;
    const bake: BakeSurface = { keep, ao: 0.8, emit: none, ...(trim ? { inherit: true, opacity: 0.5 } : {}), ...(rest.bake || {}) };
    return P.wash({ color, roughness: 0.6, variation: 0.1, grime: 0, ...rest, bake, params: [kind, wear, joint[0], joint[1]] }, tint, glowK);
  };
  const inside = (color: number, k = 1, joint: [number, number] = [0, 1]) => P.s({ color, roughness: 0.6, variation: 0.1, grime: 0, wet: 0, params: [2, k, joint[0], joint[1]], bake: false });
  const lamp = (color: number, night: number, day: number) => P.s({ color: 0xcfcac0, roughness: 0.5, params: [3, night, day], glow: { mode: 'emit', color, intensity: 1 }, bake: false });
  const metal = { scan: 'metal-brushed' as ScanId, scanStrength: 0.5, metalness: 0.85, roughness: 0.28, trim: true, glowK: 0.15, keep: 0.4, wear: 0.2 };
  const core = P.f({ wall: GRANITE, glass: 0, cell: [3.6, 3.6], fill: [0, 0], recess: 0, rough: 0.55, joints: [6, 2], lit: 0, flood: FLOOD, variation: 0.75, tag: 1, surface: { ...granite, bake: { light: 0.6, density: 0.5 } } });
  return {
    core,
    geo: geoMats(core, GRANITE),
    park: P.f({ wall: 0x8a8985, glass: 0x26282a, cell: [7.5, 3.6], fill: [0.92, 0.58], centre: 0.64, recess: 1.2, rough: 0.8, reflect: 0, lit: 0.55, cluster: 2, glow: 0.35, light: 0xdfe8f4, light2: 0xeef2f6, variation: 0.5, tag: 5, surface: { scan: 'concrete', scanStrength: 0.6, bake: { light: 0.3, density: 0.3 } } }),
    east: P.f({ ...annex, wall: 0x9a9c9c, glass: 0x5a6366, cell: [2.6, 3.6], fill: [0.97, 0.62], centre: 0.55, recess: 0.05, reflect: 0.65, band: [0.55, 0.012, 0.7], variation: 0.7, tag: 6 }),
    eastBase: P.f({ ...annex, wall: 0xb8b6ae, glass: 0x3c464a, cell: [7.8, 5.4], fill: [0.82, 0.55], centre: 0.62, recess: 0.8, mullions: 2, lit: 0.4 }),
    eastEnd: P.f({ ...annex, wall: 0xbab6ae, cell: [3.6, 3.6], fill: [0.5, 0.5], centre: 0.55, recess: 0.6, mullions: 0, joints: [3, 3] }),
    south: P.f({ ...annex, wall: 0xbab8b2, glass: 0x3c4448, cell: [6.4, 3.6], fill: [0.86, 0.58], centre: 0.62, recess: 0.7, mullions: 3 }),
    shop: P.f({ wall: 0x6a6864, glass: 0x3e484c, cell: [3.0, 6], fill: [0.94, 0.8], centre: 0.45, recess: 0.1, rough: 0.5, reflect: 0.5, lobby: true, lit: 1, cluster: 4, glow: 0.16, day: 0.15, light: 0xffe2bc, light2: 0xfff0dc, surface: { bake: false } }),
    eastShop: P.f({ wall: 0x5a5854, glass: 0x3a4448, cell: [3.0, 6], fill: [0.96, 0.84], centre: 0.45, recess: 0.2, rough: 0.5, reflect: 0.55, lobby: true, lit: 1, cluster: 3, glow: 0.15, day: 0.12, variation: 0.8, light: 0xffdcae, light2: 0xfff0dc, tag: 7, surface: { bake: false } }),
    lobbyFar: P.f({ wall: 0x8a3a30, glass: 0x4a4440, cell: [4, 12], fill: [0.95, 0.8], recess: 0, lobby: true, lit: 1, glow: 0.5, light: 0xffc890, light2: 0xffc890, surface: { bake: false } }),

    clad: out(GRANITE, { ...granite, joint: [0.6, 1.8] }),
    step: out(0xb6b1a9, { ...granite, joint: [1.5, 3], wear: 0.4 }),
    stair: out(0xbab5ad, { ...granite, wear: 0.5, kind: 9, keep: 1, bake: { density: 1.5 } }),
    plinth: out(0xa39e96, { ...granite, joint: [1.2, 0.6], wear: 0.8 }),
    soffit: out(0xa8a59f, { scan: 'concrete', scanStrength: 0.4, joint: [1.8, 1.8], roughness: 0.7, glowK: 0.2, keep: 0.3, wear: 0 }),
    reveal: out(0x8f8a82, { ...granite, joint: [0.6, 1.8], kind: 7, keep: 1 }),
    timber: out(0x4a3d33, { wear: 0.3, joint: [0.3, 4], roughness: 0.7 }),
    canopy: out(0x9db5b2, { wear: 0, metalness: 0.2, roughness: 0.2, trim: true, glowK: 0.25 }),
    frame: out(0x9c2420, { wear: 0, roughness: 0.3, metalness: 0.15, scan: 'metal-painted', scanStrength: 0.3, kind: 8, keep: 1, bake: { inherit: true } }),
    porch: out(0xc0c0bc, { wear: 0.3, roughness: 0.38, metalness: 0.25, scan: 'metal-painted', scanStrength: 0.4, glowK: 0.25 }),
    spandrel: out(0xa9abab, { wear: 0.5, roughness: 0.45, metalness: 0.2, scan: 'metal-painted', scanStrength: 0.4, trim: true, kind: 10, keep: 1 }),
    darkStone: out(0x333231, { ...granite, joint: [1.5, 0.75], roughness: 0.28, wear: 0.4 }),
    concrete: out(0x8a8985, { scan: 'concrete', scanStrength: 0.6, roughness: 0.8, wear: 0.8 }),
    deckEdge: out(0x8a8985, { scan: 'concrete', scanStrength: 0.6, roughness: 0.8, wear: 0.8, kind: 6, keep: 1 }),
    white: out(0xb4b2ac, { ...granite, joint: [1.2, 1.2], roughness: 0.5, wear: 0.8 }),
    trim: out(0xbab8b2, { scan: 'cast-stone', scanStrength: 0.5, trim: true }),
    pave: P.wash({ color: 0xaaa69f, roughness: 0.68, variation: 0.05, grime: 0, scan: 'granite', scanStrength: 0.6, scanMacro: 0.3, params: [4], bake: { keep: 0.2, emit: none, density: 0.7 } }, 0xfff0dc, 0.05),
    roof: P.s({ color: 0x77746f, pattern: 'concrete', cell: [4, 4], scan: 'membrane', bake: { density: 0.3 } }),
    plant: P.s({ color: 0x7d7f80, pattern: 'louvres', cell: [4, 0.35], bake: { density: 0.4 } }),
    soil: P.s({ color: 0x3d3a2c, pattern: 'concrete', cell: [1, 1], roughness: 0.95, bake: { inherit: true } }),
    metal: out(0xa2a3a1, metal),
    darkMetal: out(0x3a3b3c, { scan: 'metal-painted', scanStrength: 0.5, metalness: 0.3, roughness: 0.5, trim: true, glowK: 0.2, wear: 0.3 }),
    red: P.s({ color: 0xa8322c, roughness: 0.5, variation: 0.05, glow: { mode: 'emit', color: 0xff2a18, intensity: 1.0 }, bake: false }),
    redBand: P.s({ color: 0x9c2f2a, roughness: 0.5, variation: 0.05, glow: { mode: 'emit', color: 0xff3020, intensity: 0.35 }, bake: false }),
    lamp: lamp(0xfff0dc, 4.0, 0.2),
    bulb: lamp(0xffd09a, 6.0, 0.8),

    inSteel: inside(0x9a9894, 0.9, [1.8, 3.6]),
    inBronze: inside(0x6e5a44, 0.9, [0.6, 3.6]),
    inWall: inside(0x8e8a84, 0.8, [1.2, 1.2]),
    inFloor: inside(0x8a847a, 0.8, [1.2, 1.2]),
    inCeil: inside(0x8f8d88, 0.7),
    inDark: inside(0x45474a, 0.8),
    inRed: inside(0x8e2c26, 1.0),
    inWood: inside(0x7a6248, 0.9),
    inWarm: inside(0xb09070, 1.0),
    deck: inside(0x8a8c90, 0.45, [0, 99]),
    deckTube: lamp(0xd8e6ff, 8.0, 0.25),

    clear: surface({ color: 0x56625e, roughness: 0.06, metalness: 0.7, opacity: 0.2, variation: 0, grime: 0, uber: glassPass, params: [0.3, 0.8, 0.6] }),
    linkGlass: surface({ color: 0x4a5c5a, roughness: 0.06, metalness: 0.7, opacity: 0.2, variation: 0, grime: 0, uber: glassPass, params: [0.42, 0.85, 1.1] }),
  };
}
export type Mats = ReturnType<typeof make>;
let cached: Mats | undefined;
export const mats = () => (cached ??= make());
