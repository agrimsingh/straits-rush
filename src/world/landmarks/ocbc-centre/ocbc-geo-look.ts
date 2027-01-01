// Dimensions and shading of the remodelled OCBC Centre tower: sun screen, glazing, pockets and entrance canopies.
import { surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { F, FLOORS, FRAME, R, TD, TIERS } from './plan';

/** Half width of each tier. The pocket in the core wall reaches a little past it. */
export const GW = 18.7;
/** Open corner outside the end fins, and the bay between fins. */
export const CORNER = 0.75, GBAY = (2 * (GW - CORNER)) / 11;
/** Depth from the front of the tier to the solid pier that closes each side return. */
export const PIER = 3.9;
/** Bands closing each tier above its top storey; the last holds the penthouse ribbon. */
export const GCAPS = [2.2, 2.2, 6.3];
export const RIBBON = [1.4, 3.5];
/** Pocket in the core wall around each tier. */
export const POCKET = { hw: 19.5, depth: 0.9, below: 1.1, above: 0.9 };

/** Storey profile from the bottom: top of the parapet, of the opening and of the head beam. */
export const PROF = [1.0, 2.9, 3.25];
/** Half width of a fin, depth from the screen to the glass, depth of a fin and of the slot. */
export const FIN = 0.11, DEPTH = 1.7, FIN_D = 0.8, SLOT_D = 0.5;

const g = (v: number) => v.toFixed(3);
const C = Math.cos(-FRAME.rotationY).toFixed(5), S = Math.sin(-FRAME.rotationY).toFixed(5);
const [T0, T1, T2] = TIERS;

export const GEO_PARS = /* glsl */`
// Gains on the bands, the glazing, the ceilings and the cheeks inside the screen.
const vec4 G_GAIN = vec4(0.900, 1.150, 0.340, 0.440);
// Fins, slot, soffit and pocket reveals.
const vec4 G_TONE = vec4(0.950, 0.080, 0.550, 0.400);
// Share of photographed glazing, shade at the head, mullion, ceiling lights by day.
const vec4 G_GLASS = vec4(0.750, 0.550, 0.550, 0.120);
// Traced screen: gain, glazing, half width of a fin, parallax.
const vec4 G_FAR = vec4(0.920, 1.100, 0.110, 0.600);
// Traced screen filter and reveals, gain on the canopies, sun on the glazing.
const vec4 G_MISC = vec4(1.000, 0.400, 0.850, 0.300);
// Falloff and joints of the soffit, specular, variation of the glazing.
const vec4 G_SOFFIT = vec4(0.300, 0.200, 0.400, 1.000);
// Tint of the bands and light in the louvres.
const vec4 G_TINT = vec4(0.970, 1.000, 1.050, 0.120);
// Unused, shade beside each fin, falloff on ceilings and cheeks.
const vec4 G_SHADE = vec4(1.000, 0.200, 0.400, 0.250);
// Storey profile and half width of a fin.
const vec4 G_PROF = vec4(1.000, 2.900, 3.250, 0.110);
// Depth to the glazing, of a fin and of the slot.
const vec4 G_DEPTH = vec4(1.700, 0.800, 0.500, 0.000);
// Extra roundness of the cores, shade in the gaps, unused, shade beside each tier.
const vec4 G_CORE = vec4(1.400, 1.300, 0.000, 1.500);
// Where the dark head of an opening starts, lift below it, slot and head shade far off.
const vec4 G_ZONE = vec4(0.450, 1.300, 0.150, 0.350);
float gInd = 1.0, gDirK = 1.0;
const float G_F = ${g(F)}, G_BAY = ${GBAY.toFixed(4)}, G_W = ${g(GW)}, G_C = ${g(CORNER)}, G_D = ${g(TD)};
vec2 gDir(vec2 d) { return vec2(d.x * ${C} + d.y * ${S}, -d.x * ${S} + d.y * ${C}); }
vec2 gWorld(vec2 d) { return vec2(d.x * ${C} - d.y * ${S}, d.x * ${S} + d.y * ${C}); }
float gTier(float y) { return y < ${g(T1 - 2)} ? ${g(T0)} : y < ${g(T2 - 2)} ? ${g(T1)} : ${g(T2)}; }
// Light on the screen after dark, in display units.
float gNight(float x, float y, float south) {
  float h = max(y - gTier(y), 0.0);
  float ends = oSoft(abs(x), G_W, 8.0);
  float vary = 0.7 + 0.6 * lmN(vec2(x * 0.1, y * 0.05));
  return (0.11 + 0.2 * exp(-h / 12.0) + 0.12 * ends) * vary * mix(1.0, 0.6, south);
}
// One office behind the screen. c: bay and storey; f: 0..1 across the bay and up the opening; w: filter in the same units.
// Returns daylight relative to the band and writes night light and daytime lamps.
vec3 gGlass(vec2 c, vec2 f, vec2 w, float tierI, float side, float seed, float head, out vec3 night, out vec3 lamps) {
  float aa = 1.0 - smoothstep(0.12, 0.5, max(w.x, w.y));
  vec2 id = c + seed * 17.0;
  float row = lmH(vec2(id.y * 1.31, 5.7 + seed));
  vec2 grp = vec2(floor(c.x / 3.0 + row * 3.0), id.y);
  float r1 = lmH(id + vec2(step(0.5, f.x) * 0.5, 0.37)), r3 = lmH(grp + 3.3);
  vec2 q = vec2(clamp((c.x + f.x) / 11.0, 0.0, 0.999), (clamp(c.y, 0.0, 13.0) + clamp(f.y, 0.0, 0.999)) / ${g(FLOORS)});
  vec2 qs = w / vec2(11.0, ${g(FLOORS)});
  vec3 ph = fitGlass(q, tierI, side, vec2(qs.x, 0.0), vec2(0.0, qs.y)) / 0.12;
  vec3 own = vec3(0.84, 0.98, 1.18) * (1.0 + ((r1 - 0.5) * 0.3 + (r3 - 0.5) * 0.5) * G_SOFFIT.w * mix(0.4, 1.0, aa));
  vec3 col = mix(own, ph, G_GLASS.x * uFitK[0].x) * 0.17 * G_GAIN.y;
  // seen from below each opening splits into a lighter lower strip and a dark head
  float hz = G_ZONE.x, hw = max(w.y, 0.06);
  float zone = smoothstep(hz - hw, hz + hw, f.y);
  col *= mix(mix(G_ZONE.y, 1.0 - head, 1.0 - hz), mix(G_ZONE.y, (1.0 - head) * mix(1.0, 0.8, f.y), zone), aa);
  float mul = fCov(f.x, 0.485, 0.515, w.x);
  col *= 1.0 - G_GLASS.z * mul;
  // ceiling lights seen through the glass by day
  float px = (c.x + f.x) * 2.0;
  float lon = step(0.78, lmH(vec2(floor(px / 3.0) + tierI * 5.0, id.y + 11.0))) * (0.4 + 0.6 * lmH(vec2(floor(px), id.y + 5.0)));
  vec2 lq = vec2(fract(px) - 0.5, f.y - G_ZONE.x - 0.08);
  float lw = max(w.y, 0.02);
  float ld = (1.0 - smoothstep(0.05, 0.1 + lw * 1.5, abs(lq.x))) * (1.0 - smoothstep(0.015, 0.06 + lw, abs(lq.y)));
  lamps = vec3(1.0, 0.85, 0.65) * lon * ld * G_GLASS.w / (1.0 + lw * 8.0);
  // night: offices lit in short warm runs
  float prob = 0.24 * (0.15 + 2.5 * row * row) * uLmOccupancy;
  float on = step(lmH(grp + 3.3 + seed), prob);
  vec3 lc = mix(vec3(1.0, 0.72, 0.44), vec3(1.0, 0.84, 0.66), lmH(grp + 17.0));
  float lamp = fCov((c.x + f.x) * 2.0, 0.3, 0.7, 0.1) * fCov(f.y, 0.6, 0.8, 0.1);
  float inner = mix(0.8, 0.55 + 0.5 * f.y + 1.2 * lamp, aa) * (1.0 - 0.7 * mul);
  night = lc * on * inner * (0.5 + 0.7 * lmH(grp + 23.0)) * 1.4 + vec3(0.6, 0.65, 0.75) * 0.008;
  return col;
}
`;

/** Runs for every plain surface of the palette before the older code. vLmInfo.z is 1 on the side returns. */
export const GEO_REST = /* glsl */`
if (lmU0.x > 19.5) {
  int gk = int(lmU0.x + 0.5);
  vec2 lp = oLocal();
  float y = vLmWorld.y - 4.0;
  float south = step(0.0, lp.y), sg = south > 0.5 ? 1.0 : -1.0;
  vec2 fp = lp * sg;                       // x along the face, y outward
  vec3 eye = vLmWorld - cameraPosition;
  vec2 fe = gDir(eye.xz) * sg;
  float day = 1.0 - uLmNight, disp = lmDisplay();
  float t0 = gTier(y), ty = y - t0, tierI = fitTier(y);
  float k = 1.0, sunK = 1.0, glassK = 0.0, lip = 0.0, weight = -1.0;
  vec3 glc = vec3(0.0), add = vec3(0.0), em = vec3(0.0);
  vec3 outN = lmWorldN;
  bool ret = vLmInfo.z > 0.5 && vLmInfo.z < 1.5;
  float sx = sign(fp.x);
  vec2 fOut = ret ? vec2(sx, 0.0) : vec2(0.0, 1.0);
  vec2 fAlong = ret ? vec2(0.0, -1.0) : vec2(1.0, 0.0);
  // u runs from the first fin; on returns it runs back from the front edge
  float u = ret ? G_D - fp.y - G_C : fp.x + G_W - G_C;
  float into = ret ? G_W - abs(fp.x) : G_D - fp.y;
  float bay = ret ? ${g(PIER - CORNER)} : G_BAY;
  float inward = max(-dot(fe, fOut), 0.15 * length(eye));
  vec2 par = clamp(vec2(dot(fe, fAlong), eye.y) / inward, vec2(-3.0), vec2(3.0));
  vec2 wld = gWorld(fOut * sg);
  vec3 faceN = vec3(wld.x, 0.0, wld.y);
  vec2 fw = max(fwidth(vec2(u, y)), vec2(1e-4));
  float seed = south * 3.0 + (ret ? 1.0 + step(0.0, sx) : 0.0);
  float cOff = ret ? 3.0 + step(0.0, sx) * 4.0 : 0.0;
  float P0 = G_PROF.x, P1 = G_PROF.y, P2 = G_PROF.z, D = G_DEPTH.x, FD = G_DEPTH.y;
  vec3 band = FIT_BAND * G_TINT.rgb * G_GAIN.x;
  float gain = 1.0;
  float nl = gNight(fp.x, y, south);
  vec3 WHITE = vec3(0.86, 0.88, 0.92);
  float grain = 0.97 + 0.06 * lmN(vec2(u * 0.7, y * 0.7));

  if (gk == 20) {
    // front of a parapet, beam, cap or pier
    float fy = mod(ty, G_F);
    bool inTier = ty < ${g(FLOORS * F - 0.01)};
    lip = inTier ? (fy < P0 + 0.05 ? 1.7 : 0.35) : 0.9;
    float joint = fCov(u / bay, -0.004, 0.004, fw.x / bay);
    k = grain * (1.0 - 0.18 * joint * (1.0 - smoothstep(0.1, 0.3, fw.x)));
  } else if (gk == 21) {
    k = G_TONE.x; lip = 0.12;
  } else if (gk == 22) {
    // inside the screen: fin cheeks, ceilings and sills
    float d = clamp(into / D, 0.0, 1.0);
    float fy = mod(ty + 0.01, G_F);
    if (lmWorldN.y < -0.5) { k = G_GAIN.z * (1.0 - G_SHADE.z * d); lip = 0.3; }
    else if (lmWorldN.y > 0.5) { k = G_GAIN.w * (1.0 - 0.3 * d); lip = 0.3; }
    else {
      float up = clamp((fy - P0) / (P1 - P0), 0.0, 1.0);
      k = G_GAIN.w * (1.0 - G_SHADE.w * d) * mix(1.05, 0.8, up); lip = 0.1;
    }
    k *= vLmInfo.y;
    sunK = 0.4 * (1.0 - d);
    outN = normalize(mix(lmWorldN, faceN, 0.75));
  } else if (gk == 23) {
    // back of the slot under each slab
    k = G_TONE.y; sunK = 0.0; lip = 0.15;
    outN = faceN;
  } else if (gk == 24) {
    vec2 c = vec2(floor(u / bay) + cOff, floor(ty / G_F));
    vec2 f = vec2(fract(u / bay), clamp((mod(ty, G_F) - P0) / (P1 - P0), 0.0, 1.0));
    glc = gGlass(c, f, fw / vec2(bay, P1 - P0), tierI, south, seed, G_GLASS.y, em, add) * 1.1;
    float e = min(f.x, 1.0 - f.x) * bay;
    glc *= 1.0 - G_SHADE.y * (1.0 - smoothstep(0.0, 0.6, e));
    glassK = 1.0;
  } else if (gk == 25) {
    // the whole screen traced on one plane
    vec2 w = fw * G_MISC.x;
    vec2 pr = clamp(par, vec2(-2.0), vec2(2.0)) * G_FAR.w;
    float gy = ty / G_F, wy = w.y / G_F;
    float a = P0 / G_F, b = P1 / G_F, cc = P2 / G_F;
    float open = fCov(gy, a, b, wy);
    float slot = fCov(gy, cc, 1.0, wy);
    float bnd = max(1.0 - open - slot, 0.0);
    float para = fCov(gy, 0.0, a, wy);
    float gx = u / bay, wx = w.x / bay, hf = G_FAR.z / bay;
    float span = ret ? fIn(gx, -hf, 1.0 + hf, wx) : fIn(gx, -hf, 11.0 + hf, wx);
    float fin = fCov(gx, -hf, hf, wx) * span;
    float sxp = clamp(pr.x * FD / bay, -0.5, 0.5);
    float cheek = fCov(gx, min(-hf, -hf - sxp), max(hf, hf - sxp), wx) * span;
    cheek = max(cheek - fin, 0.0);
    float syp = clamp(pr.y * D / G_F, -(b - a) * 0.7, (b - a) * 0.7);
    float lid = syp > 0.0 ? fCov(gy, b - syp, b, wy) : fCov(gy, a, a - syp, wy);
    lid = min(lid, open);
    float fy = mod(ty, G_F);
    vec2 c = vec2(floor(gx) + cOff, floor(gy));
    vec2 f = vec2(fract(gx), clamp((fy - P0) / (P1 - P0), 0.0, 1.0));
    vec3 gn, gl2;
    vec3 gl = gGlass(c, f, fw / vec2(bay, P1 - P0), tierI, south, seed, G_ZONE.w, gn, gl2) * G_FAR.y;
    float cFin = open * fin, cCheek = open * cheek, rest = open - cFin - cCheek;
    float cLid = rest * (lid / max(open, 1e-3));
    float cGlass = max(rest - cLid, 0.0);
    k = bnd * grain + cFin * G_TONE.x + (cCheek + cLid) * G_MISC.y + slot * G_ZONE.z;
    sunK = (bnd + cFin + 0.3 * (cCheek + cLid)) / max(k, 1e-3);
    glassK = cGlass;
    glc = gl * cGlass; em = gn * cGlass; add = gl2 * cGlass;
    lip = para * 1.5 + (bnd - min(para, bnd)) * 0.35 + cFin * 0.12 + cCheek * 0.1 + cLid * 0.3 + slot * 0.1;
    weight = k; gain = G_FAR.x;
  } else if (gk == 27) {
    // underside of a tier: a frame around a recessed field of panels
    float d = clamp((G_D - fp.y) / 5.5, 0.0, 1.0);
    k = G_TONE.z * (1.0 - G_SOFFIT.x * d);
    float edge = min(G_W - abs(fp.x), G_D - fp.y);
    vec2 jg = vec2(fp.x / G_BAY, (G_D - fp.y) / 2.2), jw = max(fwidth(jg), vec2(1e-4));
    float px = max(jw.x * G_BAY, 0.02);
    float field = smoothstep(1.0 - px, 1.0 + px, edge);
    float j = max(fCov(jg.x, -0.008, 0.008, jw.x), fCov(jg.y, -0.012, 0.012, jw.y));
    k *= mix(1.0, 0.9 * (1.0 - G_SOFFIT.y * j), field) * (1.0 - 0.3 * lmBand(edge, 1.0, 0.04, px));
    lip = 0.4; sunK = 0.0;
  } else if (gk == 28) {
    // louvres in the pocket
    float lv = fCov(y / 0.22, 0.0, 0.5, fw.y / 0.22);
    k = G_TINT.w * mix(0.7, 1.4, lv); sunK = 0.1; lip = 0.1;
    outN = faceN;
  } else if (gk == 29) {
    // penthouse ribbon
    float q = (fp.x + G_W) / (2.0 * G_W / 8.0);
    float mul = fCov(q, -0.012, 0.012, fw.x / (G_W / 4.0));
    float v = clamp((ty - ${g(FLOORS * F + RIBBON[0])}) / ${g(RIBBON[1] - RIBBON[0])}, 0.0, 1.0);
    glc = vec3(0.2, 0.24, 0.28) * mix(1.1, 0.6, v) * (0.85 + 0.3 * lmH(vec2(floor(q), 3.0))) * (1.0 - 0.6 * mul);
    em = vec3(1.0, 0.72, 0.42) * 0.35 * step(0.6, lmH(vec2(floor(q / 2.0), 7.0 + south))) * (1.0 - mul);
    glassK = 1.0;
  } else if (gk == 30) {
    // reveals of the pocket
    float d = clamp((${g(R)} - fp.y) / ${g(POCKET.depth)}, 0.0, 1.0);
    k = G_TONE.w * mix(1.0, 0.6, d) * vLmInfo.y; sunK = 0.3; lip = 0.2;
    band = FIT_GRANITE;
    outN = normalize(mix(lmWorldN, faceN, 0.6));
  } else if (gk >= 31) {
    // entrance canopies: 31 pale steel, 33 dark plinth, 34 underside
    band = vLmColor.rgb * G_MISC.z;
    vec2 ln = gDir(lmWorldN.xz);
    k = lmWorldN.y > 0.5 ? 1.15 : lmWorldN.y < -0.5 ? 0.75 : 0.82 + 0.18 * max(-ln.y, 0.0);
    k *= vLmInfo.y;
    outN = normalize(lmWorldN + vec3(0.0, 0.5, 0.0));
    nl = 0.2; lip = gk == 34 ? 2.5 : gk == 33 ? 0.3 : 1.2;
    WHITE = vec3(1.0, 0.85, 0.68);
  }
  if (weight < 0.0) weight = k * (1.0 - glassK);
  roughnessFactor = 0.6; metalnessFactor = 0.0;
  normal = normalize((viewMatrix * vec4(outN, 0.0)).xyz);
  lmOcc = 1.0; lmAO = 1.0; lmScanMask = 0.0;
#ifdef SR_LIT
  srSkyVis = 1.0;
#endif
  totalEmissiveRadiance = (em + WHITE * nl * lip) * uLmNight * disp;
  diffuseColor.rgb = mix(vLmColor.rgb, vec3(0.5), day);
  vec3 solid = band * weight * gain, glass = band * glc * gain;
  // gInd and gDirK carry the night response; by day the fitted gains take over.
  gInd = mix(weight * 0.3, 1.0, day); gDirK = mix(weight * sunK, 1.0, day);
  oSpec = mix(0.25 * min(weight, 1.0), 1.0, day);
  fitK = day;
  fitAmb = (solid + glass) * 2.0;
  fitDir = (solid * sunK + glass * G_MISC.w) * 2.0;
  fitSpec = G_SOFFIT.z * min(weight, 1.0);
  fitAdd = add * day * disp;
} else {
`;
/** After the fitted shading of the cores. */
export const GEO_POST = /* glsl */`
if (fTag > 0.5 && fTag < 1.5 && fitK > 0.0) {
  float ax = abs(fPhase), y = uv.y;
  float inside = 1.0 - smoothstep(18.5, 22.0, ax);
  float under = oUnder(y), over = oOver(y);
  float turn = smoothstep(19.0, 36.0, ax);
  float beside = (under > 50.0 && over > 50.0) ? exp(-max(ax - 19.5, 0.0) / 1.5) : 0.0;
  float k = (1.0 - (G_CORE.x - 1.0) * 0.22 * turn) * (1.0 - (G_CORE.y - 1.0) * 0.45 * inside * exp(-under / 5.0)) * (1.0 - (G_CORE.w - 1.0) * 0.35 * beside);
  vec3 t = vec3(k);
  fitAmb *= t; fitDir *= mix(vec3(1.0), t, 0.6);
}
`;

export const GEO_REST_END = '\n}\n';

export const GEO_LIT = /* glsl */`
reflectedLight.directDiffuse *= gDirK;
reflectedLight.indirectDiffuse *= gInd;
`;

export interface GeoMats { face: Surface; fin: Surface; inner: Surface; slot: Surface; glass: Surface; trace: Surface; soffit: Surface; louvre: Surface; ribbon: Surface; reveal: Surface; steel: Surface; base: Surface; under: Surface }

/** Surfaces of the tower. They carry authored occlusion, so they stay out of the bake. */
export function geoMats(core: Surface, granite: number): GeoMats {
  const s = (kind: number, o: SurfaceSpec = {}) => surface({ color: 0xd0d2d4, roughness: 0.6, variation: 0, grime: 0, params: [kind], bake: false, wearClass: false, uber: core.uber, ...o });
  return {
    face: s(20), fin: s(21), inner: s(22), slot: s(23), glass: s(24), trace: s(25),
    soffit: s(27), louvre: s(28), ribbon: s(29), reveal: s(30, { color: granite }),
    steel: s(31, { color: 0xa9adb0 }), base: s(33, { color: 0x45474a }), under: s(34, { color: 0x8a8d90 }),
  };
}
