// Shader variant for heroes with `finish`. Patches the stock hero shader at fixed anchors.
import { ATLAS_MAIN, ATLAS_PARS, ATLAS_VERT } from './atlas';
import { CLEAR_MAIN, CLEAR_OUT, FRAG_AO, FRAG_MAIN, FRAG_PARS, FRAG_PHYS, VERT_MAIN, VERT_PARS } from './glsl';
import { FACE_UNIT, MAX_PROBES } from './reflections';
import { WEATHER_GLASS, WEATHER_PARS, WEATHER_SURF } from './weathering-glsl';

/** Share of each atlas tile inside the 90 degree face; the rest is gutter. */
export const FACE_SPAN = 0.94;

/** Log encoding of radiance in the 8-bit atlas. */
export const ENC = 'vec3 fEnc(vec3 c) { return clamp(log2(1.0 + c * 256.0) / 14.0, 0.0, 1.0); }';

const VARY = /* glsl */ `
varying vec4 vFace; flat varying float vFSeed; flat varying float vFGrid;
`;
const VERT_P = /* glsl */ `attribute vec4 hFace; uniform float fHide; uniform vec4 fRel;${VARY}`;
const VERT_M = /* glsl */ `
vFace = hFace / ${FACE_UNIT}.0;
vFGrid = 0.0;
if (vS0.w > 199.5) {
  if (vS4.x > 1023.5) { vS4.x -= 1024.0; vFGrid = 1.0; }
  // a window's own see value rides above the grid flag
  if (vS4.y > 1023.5) { float fs = floor(vS4.y / 1024.0); vS4.y -= fs * 1024.0; vFGrid += 2.0 * fs; }
}
else {
  if (vS3.w < 0.5) vS5 = hF(hs, 5);
  // combined settings (finish-extra.ts); opaque surfaces carry a separate wash in two idle channels
  float fx = hF(hs, 4).x;
  if (fx > 0.5) {
    int fi = int(fx - 0.5); vec4 fw = hF(fi, 1);
    if (vS3.w < 0.5) vS5 = hF(fi, 0);
    vS3.x = fw.x; vFGrid = fw.y;
  }
}
// the relief map shares the probe atlas
if (fRel.z > 0.0 && vHAux.x > 0.0) vHAux.xy = fRel.xy + vHAux.xy * fRel.zw;
{
  // every vertex of a quad recovers the same centre
  vec3 fn = normalize(objectNormal);
  vec3 ft = abs(fn.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(fn.z, 0.0, -fn.x));
  vec2 fc = (vFace.zw * 0.5 - vFace.xy);
  vec3 c = (modelMatrix * vec4(position + ft * fc.x + cross(fn, ft) * fc.y, 1.0)).xyz;
  vec3 k = floor(c * 4.0 + 0.37);
  vec3 p3 = fract(k * 0.1031); p3 += dot(p3, p3.zyx + 31.32);
  vFSeed = fract((p3.x + p3.y) * p3.z);
  // polished shafts would only smear across their neighbours' reflections
  if (fHide > 0.5 && vS0.w < 199.5 && mod(vS4.z, 128.0) > 51.0) transformed = vec3(0.0);
}
`;

const PARS = /* glsl */ `
${VARY}
uniform vec4 fProbe[${MAX_PROBES}];  // position, reach
uniform vec4 fProbeB[${MAX_PROBES}]; // y0, y1, facing xz
uniform vec4 fBox[${MAX_PROBES}];    // axis xz, front, back
uniform vec4 fBoxB[${MAX_PROBES}];   // side, down, up
uniform vec4 fCanopy[${MAX_PROBES}]; // canopy height and reach, glass gain, glass contrast
uniform vec4 fFar[${MAX_PROBES}]; // glass gain from afar
uniform vec4 fCfg;    // probes ready, weather, clear gain, atlas rows
uniform vec4 fGlass;  // gain, hue, distort, see
uniform vec4 fGlass2; // grime, blinds, texel angle, debug
uniform vec4 fCfg2; // radiance scale, atlas rows in tiles, mullion width, pixel angle
uniform vec4 fGlass3; // saturation, variation, contrast, coat
uniform vec4 fGlass4; // night falloff, clear shade, transmission pass
uniform vec4 fBar; uniform vec4 fBarGlow; uniform vec4 fRel;
float fSpread, fSeed, fMirror = 0.0, fSmudge = 0.0, fDirt = 0.0, fShade = 1.0, fDim = 1.0, fBlind = 0.0, fWear = -1.0, fShared = 0.0;
vec2 fAt, fSize, fFw; float fWash = 1.0, fHaze = 0.0, fSheen = 0.0, fMode = 0.0, fBounce = 0.0; vec3 fHue = vec3(1.0);
int fIdx = -1;
float fGrid = 0.0, fSee = -1.0;
${WEATHER_PARS}

int fPick(vec3 p, vec3 n) {
  int k = -1;
  // No break beside these continues: mixing the two slows every hero pixel.
  for (int i = 0; i < ${MAX_PROBES}; i++) {
    if (float(i) < fCfg.x) {
      vec4 b = fProbeB[i];
      if (p.y < b.x || p.y > b.y) continue;
      if (dot(b.zw, b.zw) > 0.5 && abs(n.y) < 0.9 && dot(normalize(n.xz), b.zw) < -0.2) continue;
      k = i;
    }
  }
  return k;
}
vec4 fTap(int i, vec3 d, float lod) {
  vec3 a = abs(d); vec3 F, U; float f;
  if (a.x >= a.y && a.x >= a.z) { F = vec3(sign(d.x), 0.0, 0.0); U = vec3(0.0, 1.0, 0.0); f = d.x > 0.0 ? 0.0 : 1.0; }
  else if (a.y >= a.z) { F = vec3(0.0, sign(d.y), 0.0); U = vec3(0.0, 0.0, -sign(d.y)); f = d.y > 0.0 ? 2.0 : 3.0; }
  else { F = vec3(0.0, 0.0, sign(d.z)); U = vec3(0.0, 1.0, 0.0); f = d.z > 0.0 ? 4.0 : 5.0; }
  vec3 R = cross(F, U);
  vec2 uv = vec2(dot(d, R), dot(d, U)) / max(dot(d, F), 1e-5);
  uv = 0.5 + 0.5 * ${FACE_SPAN} * uv;
  vec2 cell = vec2(mod(f, 3.0), floor(f / 3.0) + 2.0 * float(i));
  vec4 e = textureLod(hRelief, (cell + uv) / vec2(3.0, fCfg.w), lod);
  return vec4((exp2(e.rgb * 14.0) - 1.0) / 256.0 * fCfg2.x, 1.0);
}
float fCyl(vec2 o, vec2 r, float rad) {
  float a = max(dot(r, r), 1e-5), b = dot(o, r), c = dot(o, o) - rad * rad;
  return (-b + sqrt(max(b * b - a * c, 0.0))) / a;
}
// Radiance arriving at p from direction R, corrected for parallax against the probe's proxy volume.
vec3 fEnv(int i, vec3 p, vec3 R, float lod) {
  vec3 C = fProbe[i].xyz, o = p - C; float reach = fProbe[i].w;
  vec4 bx = fBox[i], by = fBoxB[i];
  float t;
  if (dot(bx.xy, bx.xy) > 0.5) {
    vec2 ax = bx.xy, sd = vec2(-ax.y, ax.x);
    vec3 q = vec3(dot(o.xz, ax), o.y, dot(o.xz, sd)), r = vec3(dot(R.xz, ax), R.y, dot(R.xz, sd));
    vec3 hi = vec3(bx.z, by.z, by.x), lo = vec3(-bx.w, -by.y, -by.x);
    q = clamp(q, lo + 0.05, hi - 0.05);
    vec3 inv = 1.0 / (r + vec3(equal(r, vec3(0.0))) * 1e-5);
    vec3 tt = max((hi - q) * inv, (lo - q) * inv);
    t = min(min(tt.x, tt.y), tt.z);
    vec2 cn = fCanopy[i].xy;
    if (cn.x > 0.0 && r.y > 1e-3 && q.y < cn.x) {
      float tc = (cn.x - q.y) / r.y;
      if ((q + r * tc).x < cn.y) t = min(t, tc);
    }
    return fTap(i, vec3(ax.x * q.x + sd.x * q.z, q.y, ax.y * q.x + sd.y * q.z) + R * t, lod).rgb;
  }
  if (by.w > 0.5) {
    t = clamp(fCyl(o.xz, R.xz, max(reach, length(o.xz) + 8.0)), 1.0, 1500.0);
    if (R.y < -1e-3) t = min(t, max((hBld.x - p.y) / R.y, 0.05));
    return fTap(i, o + R * t, lod).rgb;
  }
  float b = dot(o, R);
  t = max(-b + sqrt(max(b * b - dot(o, o) + reach * reach, 1.0)), 1.0);
  if (R.y < -1e-3) t = min(t, max((hBld.x - p.y) / R.y, 0.05));
  return fTap(i, o + R * t, lod).rgb;
}
void fBegin(vec3 N) {
  fSpread = length(fwidth(N));
  fAt = vFace.xy; fSize = vFace.zw; fSeed = vFSeed;
  fIdx = fPick(vHWorld, N);
  fFw = abs(dFdx(vHUv)) + abs(dFdy(vHUv));
  if (vS0.w < 199.5 && vS3.w < 0.5) { fMode = mod(vS5.w + 0.5, 8.0) - 0.5; fBounce = floor((vS5.w + 0.5) / 8.0) / 50.0; }
  if (vS0.w < 199.5 && vS3.w < 0.5 && fMode < 1.5 && vS5.z > 0.0) fWash = 0.08 + 0.92 * exp(-abs(vHWorld.y - vS5.y) / vS5.z);
  if (vS0.w > 199.5) { float fs = floor((vFGrid + 0.5) / 2.0); fGrid = vFGrid - 2.0 * fs; if (fs > 0.5) fSee = (fs - 1.0) / 50.0; }
  else if (vFGrid > 0.0) fWash = 0.08 + 0.92 * exp(-abs(vHWorld.y - vS3.x) / vFGrid);
#ifdef SR_PROBES
  if (fIdx < 0 && SR_PR0.x > 0.5 && srSecondary < 0.5) fShared = srProbeCover(vHWorld);
#endif
}
bool fLive() { return fIdx >= 0 || fShared > 0.01; }
// Surroundings seen from p: this site's own probe, else the city's shared probes. a is coverage.
vec4 fLook(vec3 p, vec3 N, vec3 R, float lod, float rough) {
  if (fIdx >= 0) return vec4(fEnv(fIdx, p, R, lod), 1.0);
#ifdef SR_PROBES
  return srProbeSample(p, N, R, rough);
#else
  return vec4(0.0);
#endif
}
// Coverage of lines of width w repeating every p metres, box-filtered over a pixel fw metres wide.
float fLines(float x, float p, float w, float fw) {
  w = min(w, p); fw = max(fw, 1e-4);
  vec2 e = (vec2(x) + vec2(-0.5, 0.5) * fw + 0.5 * w) / p;
  vec2 s = floor(e) * w + min(fract(e) * p, vec2(w));
  return clamp((s.y - s.x) / fw, 0.0, 1.0);
}
// Coverage of this surface joints.
float fJoint() {
  float w = mod(vS5.z, 1000.0) / 1000.0;
  float a = vS5.x > 0.0 ? fLines(vHUv.x, vS5.x, w, fFw.x) : 0.0, b = vS5.y > 0.0 ? fLines(vHUv.y, vS5.y, w, fFw.y) : 0.0;
  return a + b - a * b;
}
float fJointK() { return floor(vS5.z / 1000.0) / 50.0; }
float fLod(float ang) { return clamp(log2(max(ang / fGlass2.z, 1.0)), 0.0, 5.0); }
`;

const SURF = /* glsl */ `
  ho.emit *= fWash;
  float fm = mod(vS4.z, 128.0), fwc = floor(vS4.z / 128.0);
  fWear = fwc > 0.5 ? (fwc - 1.0) / 100.0 : -1.0;
  if (fLive()) fMirror = fm > 0.5 ? (fm - 1.0) / 100.0 : (ho.metal > 0.5 ? 1.0 - smoothstep(0.15, 0.4, ho.rough) : 0.0) * (1.0 - vS2.w);
  if (fMirror > 0.5) ho.n = normalize(mix(ho.n, N, 0.9));
${WEATHER_SURF}
  if (fMode > 2.5 && fMode < 3.5) {
    float jn = fJoint() * fJointK();
    vec2 cell = floor(vHUv / max(vS5.xy, vec2(0.05)));
    float res = 1.0 - smoothstep(0.2, 0.6, max(fFw.x / max(vS5.x, 0.05), fFw.y / max(vS5.y, 0.05)));
    if (vS5.x > 0.0 && vS5.y > 0.0) ho.alb *= 1.0 + (hH(cell + 17.0) - 0.5) * 0.1 * res;
    ho.alb *= 1.0 - jn; ho.emit *= 1.0 - jn; ho.rough = mix(ho.rough, 0.9, jn);
  }
  if (fMode > 1.5 && fMode < 2.5) ho.n = N;
`;

const PANES = /* glsl */ `
  {
    // panes drawn by the shader inside one quad behave like modelled ones
    vec2 nb = max(vS4.xy, vec2(1.0));
    if (cells || vS4.x > 0.0 || fSize.x <= 0.0) {
      vec2 mq = oq * nb, mi2 = min(floor(mq), nb - 1.0);
      fSize = os / nb; fAt = clamp(mq - mi2, 0.0, 1.0) * fSize;
      fSeed = hH(id * 7.0 + mi2 + fSeed * 91.0 + 0.5);
    }
  }
`;

const BLINDS = PANES + /* glsl */ `
  if (fSize.x > 0.0 && !groundRoom && ri <= 2) {
    // blinds hang per pane; neighbours in one room tend to agree
    float r1 = hH1(fSeed * 173.0 + 1.0), r2 = hH1(fSeed * 57.0 + 7.0);
    // whole rooms draw their blinds together more often than single panes
    float grp = hH1(seed * 0.731 + 0.5);
    float own = (grp < fGlass2.y ? r1 < 0.8 : r1 < fGlass2.y * 0.15) ? clamp(0.25 + 0.6 * fract(grp * 7.0) + (r2 - 0.5) * 0.3, 0.15, 0.95) : 0.0;
    float lvl = blind > 0.0 ? clamp(blind + (r2 - 0.5) * 0.2, 0.1, 1.0) : own;
    if (r1 > 0.93) lvl = 0.0;
    if (fGlass3.w > 0.5 && lvl > 0.0) lvl = clamp(floor((blind > 0.0 ? blind : lvl) * 3.0 + 0.6) / 3.0, 0.33, 1.0); // roller blinds stop at a few set heights
    float e = max(pw / fSize.y, 1e-3);
    // blinds too small to resolve settle to their average
    float avgB = fGlass2.y * 0.5;
    bc = lvl > 0.0 ? clamp((fAt.y / fSize.y - (1.0 - lvl)) / e + 0.5, 0.0, 1.0) : 0.0;
    if (blind <= 0.0) bc = mix(bc, avgB * 0.55, smoothstep(0.3, 0.8, pw / fSize.y));
    float slat = (1.0 - smoothstep(0.008, 0.025, pw));
    bcol = mix(vec3(0.86, 0.85, 0.82), vec3(0.78, 0.8, 0.82), r2) * (1.0 - 0.1 * step(0.5, fract(fAt.y * 20.0)) * slat);
    bcol *= 1.0 - 0.35 * hLine(fAt.y - fSize.y * (1.0 - lvl) - 0.02, 0.02, pw) * (1.0 - fGlass3.w);
  }
`;

const GLASS_COL = /* glsl */ `
  if (!groundRoom) {
    vec3 h2 = mix(vec3(1.0), chroma, fGlass.y / (1.0 + spread * 0.35));
    f0 = clamp(h2 * mix(0.04, 0.4, refl), 0.02, 0.7);
    // glazing authored with little reflection reads as shaded
    float dim = smoothstep(0.05, 0.35, refl);
    fDim = mix(0.35, 1.0, dim);
    float seeK = fSee >= 0.0 ? fSee : fGlass.w;
    see *= seeK * fDim;
    alb = mix(min(room, vec3(1.0)) * trans * 0.36 * see + mix(vec3(tlum), tint, 0.7) * 0.06, bcol * mix(vec3(1.0), trans, 0.55) * 0.5 * min(seeK, 1.0), bc);
    fBlind = bc;
    float coat = fGlass3.w;
    if (coat > 0.0) {
      vec3 h3 = mix(vec3(1.0), chroma, min(fGlass.y, 1.0));
      f0 = mix(f0, clamp(h3 * mix(0.04, 0.4, refl), 0.005, 0.9), coat);
      fHue = mix(vec3(1.0), h3, coat * 0.8);
      fDim = mix(fDim, mix(0.4, 1.0, dim), coat);
      // the coating tints whatever stands behind it
      vec3 thru = mix(vec3(1.0), h3, 0.6);
      vec3 inside = min(room, vec3(1.0)) * thru * 0.22 * see + h3 * 0.006;
      alb = mix(alb, mix(inside, bcol * mix(vec3(1.0), h3, 0.5) * 0.3, bc), coat);
    }
    if (fGlass4.x > 0.0 && lit > 0.0) {
      float fo = fGlass4.x, yy = fSize.y > 0.0 ? fAt.y / fSize.y : oq.y;
      float pr = hH1(fSeed * 389.0 + 3.0), pr2 = hH1(fSeed * 233.0 + 11.0);
      // fittings along the ceiling, each lighting its own stretch of the room
      float fit = 0.75 + 0.5 * textureLod(hNoise, vec2(dot(vHWorld, T) / 9.0, floor(vHWorld.y / 3.5) * 0.37), 0.0).g;
      float grad = mix(0.18, 1.5, yy * yy) * fit;
      float pane = pr < 0.08 * fo ? 0.12 : 0.65 + 0.7 * pr2;
      vec3 warm = lc * mix(vec3(1.0), vec3(1.08, 0.97, 0.82), pr2 * fo);
      vec3 body = mix(roomL * 0.6, bcol * 0.16, bc) * mix(tN, vec3(1.0), 0.7) * warm * lit * on * es;
      emit = mix(emit, body * grad * pane * 1.2, fo);
    }
  } else if (fSee >= 0.0) {
    see *= fSee;
    alb = mix(min(room, vec3(1.0)) * trans * 0.36 * see + mix(vec3(tlum), tint, 0.7) * 0.1, bcol * mix(vec3(1.0), trans, 0.5) * 0.36 * min(fSee, 1.0), bc);
    emit -= room * lc * lit * 0.3 * (1.0 - on) * es * (1.0 - bc) * (1.0 - fSee);
  }
`;

const TILT = /* glsl */ `
  {
    vec2 c = fSize.x > 0.0 ? fAt / fSize * 2.0 - 1.0 : vec2(0.0);
    float r1 = hH1(fSeed * 311.0 + 2.0), r2 = hH1(fSeed * 127.0 + 5.0), r3 = hH1(fSeed * 71.0 + 9.0);
    float vy = fGlass3.y;
    float k = fGlass.z * mix(1.0, 0.35 + 0.3 * vy, smoothstep(0.03, 0.15, pw)) * (1.0 - 0.7 * smoothstep(0.25, 0.6, pw / max(fSize.x, 0.1)));
    // mounting tilt, pillowing of the sealed unit and faint roller waves
    vec2 tl = (vec2(r1, r2) - 0.5) * 0.022;
    tl += c * (r3 - 0.35) * 0.03 * vec2(1.0, 0.7);
    tl.y += sin(fAt.y * 9.0 + r1 * 6.28) * 0.0025;
    ho.tilt = tl * k;
    f0 *= 1.0 + (hH1(fSeed * 43.0 + 4.0) - 0.5) * 0.16 * min(fGlass.z, 1.5);
    fShade = mix(mix(0.35, 0.6, fGlass3.w), 1.0, smoothstep(0.2, 0.85, vHLight.a));
    if (vy > 0.0) {
      // coating batches differ by floor and by pane; dust and cleaning marks dull some panes
      vec2 gp2 = vec2(dot(vHWorld, T), vHWorld.y);
      float batch = textureLod(hNoise, gp2 / vec2(60.0, 25.0), 0.0).r - 0.5;
      float res = 1.0 - smoothstep(0.3, 0.8, pw / max(fSize.x, 0.1));
      float r4 = hH1(fSeed * 211.0 + 6.0), r5 = hH1(fSeed * 157.0 + 8.0);
      f0 *= 1.0 + vy * ((r4 - 0.5) * 0.4 * res + batch * 0.5);
      fHaze = vy * (0.35 + 0.65 * r5 * r5 * res + 0.3 * (1.0 - res));
      alb = alb * (1.0 + vy * (r5 - 0.5) * 0.6 * res) + vec3(0.05, 0.052, 0.055) * fHaze;
    }
  }
`;

const GRID = /* glsl */ `
  if (fGrid > 0.5) {
    vec2 fm = (abs(dx) + abs(dy)) * S;
    float gx = fLines(fAt.x, fSize.x, fCfg2.z, fm.x), gy = fLines(fAt.y, fSize.y, fCfg2.z, fm.y);
    bar = gx + gy - gx * gy;
    fSheen = bar * fGlass3.y * (1.0 - fGlass3.w);
  }
`;
const GRID_COL = /* glsl */ `
  if (fGrid > 0.5) wallC = fBar.rgb * (1.0 - 0.5 * fGlass3.w);
`;
const GRID_GLOW = /* glsl */ `
  if (fGrid > 0.5) { ho.emit += (0.45 + 1.1 * textureLod(hNoise, gp / vec2(90.0, 50.0), 0.0).b) * fBarGlow.rgb * fBarGlow.a * 1.6 * mix(fBar.rgb, vec3(hLum(fBar.rgb)), 0.3) * wall * on * es; }
`;

const AO_PRE = /* glsl */ `
vec3 fE = vec3(0.0);
if (ho.glass > 0.0) fE = reflectedLight.directDiffuse / max(material.diffuseContribution, vec3(1e-3));
`;
const AO = /* glsl */ `
if (fBounce > 0.0) {
  vec3 sky = bEnvAt(vec3(0.0, 1.0, 0.0), 1.0);
  vec3 bounce = (mix(vec3(hLum(sky)), sky, 0.3) * 0.8 + bSunCol() * 0.12) * vec3(1.08, 1.0, 0.9);
  reflectedLight.indirectDiffuse += material.diffuseContribution * bounce * fBounce * (1.0 - hEnv.x) * mix(0.7, 1.0, vHLight.a);
}
if (fLive()) {
  vec3 toE = cameraPosition - vHWorld; float dist = length(toE); vec3 Vv = toE / dist;
  vec3 N0 = normalize(vHN);
  float ang = dist * 0.0012 / (fIdx >= 0 ? max(fProbe[fIdx].w, 4.0) : 60.0) + 0.0012;
  if (ho.glass > 0.0) {
    vec3 T0 = abs(N0.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N0.z, 0.0, -N0.x));
    vec3 R = reflect(-Vv, normalize(N0 + T0 * ho.tilt.x + cross(N0, T0) * ho.tilt.y));
    float c1 = 1.0 - clamp(dot(N0, Vv), 0.0, 1.0), c2 = c1 * c1;
    vec3 F = ho.f0 + max(min(vec3(0.85) * fHue, vec3(1.0)) - ho.f0, 0.0) * (c2 * c2 * c1) * 0.6 * fDim;
    float pg = 1.0, pc = fGlass3.z;
    if (fIdx >= 0) { pg = mix(fCanopy[fIdx].z, fFar[fIdx].x, smoothstep(50.0, 150.0, dist)); if (fCanopy[fIdx].w >= 0.0) pc = fCanopy[fIdx].w; }
    vec4 lk = fLook(vHWorld, N0, R, fLod(ang) + fDirt * 2.5 + fHaze * 1.6, 0.05 + fDirt * 0.15 + fHaze * 0.1); vec3 env = lk.rgb;
    env = max(mix(vec3(hLum(env)), env, fGlass3.x), 0.0);
    if (pc < 0.999) {
      // pull each sample toward the brightness of the whole view
      vec3 avgE = fIdx >= 0 ? (fTap(fIdx, normalize(vec3(N0.x, 0.15, N0.z)), 5.0).rgb + fTap(fIdx, normalize(vec3(N0.x, 0.8, N0.z)), 5.0).rgb) * 0.5 : fLook(vHWorld, N0, R, 5.0, 0.8).rgb;
      float la = max(hLum(avgE), 1e-4), le = max(hLum(env), 1e-4);
      env *= min(pow(la / le, 1.0 - pc), 8.0);
    }
    float gain = fGlass.x * pg;
    vec3 refl = env * F * mix(gain, min(gain, 0.8), hEnv.x) * fShade * (1.0 - fDirt * 0.5) * (1.0 - mix(0.25, 0.45, fGlass3.w) * fBlind);
    vec3 sc = bSunCol(); float ndl = dot(N0, bSun), sd = dot(R, bSun);
    if (sd > 0.95 && ndl > 0.0) {
      float vis = clamp(fE.g / max(sc.g * max(ndl, 0.05), 1e-3), 0.0, 1.0) * smoothstep(0.0, 0.15, ndl);
      refl += sc * (pow(sd, 300.0) * 2.0 + pow(sd, 3000.0) * 8.0) * vis * (0.3 + F);
    }
    refl /= 1.0 + max(refl.g - 2.0, 0.0) * 0.5;
    // anodised mullions pick up a soft sheen from the sky
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, refl, ho.glass * lk.a) + env * 0.35 * fSheen * lk.a * (1.0 - hEnv.x);
    if (fGlass2.w > 0.5) { reflectedLight.indirectSpecular = env; reflectedLight.directDiffuse = reflectedLight.indirectDiffuse = vec3(0.0); }
  } else if (fMirror > 0.0 && fMode > 1.5 && fMode < 2.5) {
    // A polished shaft: what it mirrors runs mostly straight up its height.
    vec3 Ns = normalize(vec3(N0.x, 0.0, N0.z) + 1e-5), R = reflect(-Vv, Ns);
    vec2 rh = normalize(R.xz + 1e-5), side = vec2(-rh.y, rh.x);
    float h = vHWorld.y - vS5.x, J = vS5.y, upper = step(J, h);
    bool flatS = fSize.x > 0.0;
    // each sleeve sits a hair off the other; rolled flat sheet wavers
    float lean = (upper - 0.5) * 0.04 + 0.012 * sin(h * 2.3 + rh.x * 5.0);
    if (flatS) lean = (fAt.x / fSize.x - 0.5) * 1.2 + 0.12 * sin(fAt.x * 3.1 + fAt.y * 1.5);
    rh = normalize(rh + side * lean); side = vec2(-rh.y, rh.x);
    float el = clamp(R.y, -0.6, 0.6) * 0.4 + (h - J) * 0.05;
    float spread = clamp(fSpread * 2.0, 0.002, 0.2), lod = fLod(max(spread * 0.3, 0.002));
    vec3 at = vec3(vHWorld.x, vS5.x + J, vHWorld.z);
    vec3 env = vec3(0.0); float cov = 0.0;
    for (int k = 0; k < 3; k++) {
      float o = float(k) - 1.0;
      vec2 d = normalize(rh + side * o * spread * 0.33);
      vec4 a = fLook(at, Ns, normalize(vec3(d.x, el + 0.05 + o * 0.03, d.y)), lod, 0.03);
      env += a.rgb; cov += a.a;
    }
    env /= 3.0; cov /= 3.0;
    float az = atan(rh.y, rh.x);
    float band = textureLod(hNoise, vec2(az * 0.6, 0.31 + upper * 0.2), clamp(log2(max(spread * 40.0, 1.0)), 0.0, 4.0)).g;
    float band2 = textureLod(hNoise, vec2(az * 1.7 + 0.4, 0.77 + h * 0.01), clamp(log2(max(spread * 110.0, 1.0)), 0.0, 4.0)).a;
    vec3 amb = fIdx >= 0 ? (fTap(fIdx, vec3(0.0, 1.0, 0.0), 5.0).rgb + fTap(fIdx, normalize(vec3(Ns.x, 0.2, Ns.z)), 5.0).rgb) * 0.5 : env;
    float la = max(hLum(amb), 1e-4);
    env = la * pow(max(env / la, vec3(1e-3)), vec3(1.3)) * (0.75 + 0.5 * band) * (0.9 + 0.2 * band2);
    if (flatS) env = (min(env, vec3(la * 2.5)) * 0.6 + vec3(la) * (0.25 + 0.5 * band));
    vec2 ax = fIdx >= 0 && dot(fBox[fIdx].xy, fBox[fIdx].xy) > 0.5 ? fBox[fIdx].xy : vec2(0.0);
    float outward = dot(ax, ax) > 0.5 ? dot(rh, ax) : 0.3;
    float day = 1.0 - hEnv.x;
    // bright paving in the lower sleeve, still broken by what stands on it
    vec3 pave = fLook(at, Ns, normalize(vec3(rh.x, -0.12 - 0.3 * (1.0 - h / J), rh.y)), lod + 1.0, 0.2).rgb;
    pave = mix(vec3(hLum(pave)), pave, 0.5);
    pave = (pave * 1.3 + vec3(la) * 1.0) * vec3(1.06, 1.0, 0.92) * (0.8 + 0.4 * band2);
    float top = J * (0.75 + 0.5 * (band - 0.5));
    float low = flatS ? 0.0 : (1.0 - smoothstep(top * 0.6, top * 1.15, h)) * mix(0.4, 0.85, smoothstep(-0.6, 0.4, outward));
    env = mix(env, max(pave, env), low * (0.3 + 0.7 * day));
    // at night the lit shopfronts behind throw warm bands up the shaft
    float behind = smoothstep(0.6, -0.4, outward);
    float glowB = smoothstep(0.5, 0.72, band) * (0.5 + 0.5 * band2);
    float fall = 0.5 + 0.5 * smoothstep(0.0, J * 2.0, h);
    env = mix(env, env * vec3(1.3, 0.95, 0.55) * 1.2 + vec3(1.0, 0.6, 0.26) * (0.03 + 1.3 * glowB) * (0.3 + 0.7 * behind) * fall * hEnv.z * 0.5, hEnv.x);
    float c1 = 1.0 - clamp(dot(Ns, Vv), 0.0, 1.0), c2 = c1 * c1;
    vec3 F = ho.alb + (1.0 - ho.alb) * (c2 * c2 * c1);
    vec3 refl = env * F;
    float fw = max(dist * fCfg2.w, 1e-3);
    if (!flatS) { refl *= 1.0 - 0.4 * hLine(h - J, 0.006, fw); refl *= mix(0.6, 1.0, smoothstep(0.0, 0.12, h)); }
    refl /= 1.0 + max(max(refl.r, refl.g) - 4.0, 0.0) * 0.3;
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, refl, fMirror * cov);
    reflectedLight.directSpecular *= 0.3;
    reflectedLight.indirectDiffuse *= 1.0 - fMirror * ho.metal;
  } else if (fMirror > 0.0) {
    vec3 R = reflect(-Vv, ho.n);
    float c1 = 1.0 - clamp(dot(ho.n, Vv), 0.0, 1.0), c2 = c1 * c1;
    vec3 f0 = mix(vec3(0.04), ho.alb, ho.metal);
    vec3 F = f0 + (1.0 - f0) * (c2 * c2 * c1);
    vec4 lk = fLook(vHWorld, ho.n, R, max(fLod(max(ang, fSpread * 2.0)), 0.8) + ho.rough * 8.0 + fSmudge * 2.0, ho.rough + fSmudge * 0.1); vec3 env = lk.rgb;
    vec3 refl = env * F * mix(0.6, 1.0, vHLight.a);
    refl /= 1.0 + max(max(refl.r, refl.g) - 4.0, 0.0) * 0.3;
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, refl, fMirror * lk.a);
    reflectedLight.indirectDiffuse *= 1.0 - fMirror * ho.metal;
  }
}
`;

const CLEAR_M = /* glsl */ `
fBegin(normalize(vHN));
float fScr = vS3.w < 0.5 && fMode < 1.5 ? vS5.x : 0.0;
if (fScr > 0.0) {
  diffuseColor = vec4(vS0.w > 99.5 ? vS0.rgb : vec3(0.3), 1.0);
  roughnessFactor = 0.6; hFrost = 1.0;
}
`;
const CLEAR_O = /* glsl */ `
if (fScr > 0.0) {
  vec2 fw = fwidth(vHUv);
  // an open weave up close, an even veil from afar
  float wx = fLines(vHUv.x, 0.25, 0.25 * fScr, fw.x), wy = fLines(vHUv.y, 0.25, 0.25 * fScr, fw.y);
  float weave = mix(wx + wy - wx * wy, fScr, 0.5 + 0.5 * smoothstep(0.03, 0.1, max(fw.x, fw.y)));
  vec3 N0 = normalize(vHN), Vv = normalize(cameraPosition - vHWorld);
  // seen edge-on the mesh closes up
  float a = 1.0 - pow(1.0 - clamp(weave, 0.0, 0.98), 1.0 / max(abs(dot(N0, Vv)), 0.35));
  float on = smoothstep(0.1, 0.5, hEnv.x);
  vec3 body = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular * 0.3;
  // each uplight throws its own soft plume
  float plume = vS5.z > 0.0 ? 0.55 + 0.9 * textureLod(hNoise, vec2(vHUv.x / 14.0, vHUv.y / 60.0), 1.0).g : 1.0;
  vec3 lit = vS2.rgb * vS1.z * 1.2 * fWash * plume * on * hEnv.z + vHLight.rgb * hTint * on * hEnv.z * 0.5;
  gl_FragColor = vec4((body + lit) * a, a);
}
if (fLive() && hFrost < 0.5) {
  vec3 toE = cameraPosition - vHWorld; vec3 Vv = normalize(toE);
  vec3 N0 = normalize(vHN);
  if (dot(N0, Vv) > 0.0) {
    vec3 T0 = abs(N0.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N0.z, 0.0, -N0.x));
    vec2 c = fSize.x > 0.0 ? fAt / fSize * 2.0 - 1.0 : vec2(0.0);
    vec2 tl = ((vec2(hH1(fSeed * 311.0), hH1(fSeed * 97.0 + 1.0)) - 0.5) * 0.012 + c * 0.008) * fGlass.z;
    vec3 R = reflect(-Vv, normalize(N0 + T0 * tl.x + cross(N0, T0) * tl.y));
    float c1 = 1.0 - clamp(dot(N0, Vv), 0.0, 1.0), c2 = c1 * c1;
    float F = min(0.9, (0.08 + 0.8 * c2 * c2 * c1) * fCfg.z);
    vec4 lk = fLook(vHWorld, N0, R, 0.5, 0.05); vec3 env = lk.rgb;
    vec3 spec = env * F * mix(vec3(1.0), hTint, 0.3) + reflectedLight.directSpecular * 0.5;
    spec /= 1.0 + max(max(spec.r, spec.g), spec.b) * 0.25;
    gl_FragColor = mix(gl_FragColor, vec4(spec, clamp(0.08 + F * 0.8, 0.0, 0.9)), lk.a);
  }
}
if (fGlass4.y > 0.0 && hFrost < 0.5) gl_FragColor.a = 1.0 - (1.0 - gl_FragColor.a) * (1.0 - fGlass4.y * (1.0 - hEnv.x));
if (fMode > 2.5 && fMode < 3.5) {
  float jn = fJoint() * fJointK();
  vec3 seam = vec3(0.05, 0.07, 0.07) * (0.4 + hLum(gl_FragColor.rgb) * 2.0 + 0.3 * (1.0 - hEnv.x));
  gl_FragColor = gl_FragColor * (1.0 - jn) + vec4(seam, 1.0) * jn;
}
if (fMode > 3.5) {
  float r = fSize.x > 0.0 ? length(fAt / fSize * 2.0 - 1.0) : 1.0;
  float s = 1.0 - clamp((r - vS5.y) / max(1.0 - vS5.y, 0.01), 0.0, 1.0);
  gl_FragColor = vec4(0.0, 0.0, 0.0, vS5.x * s * s * mix(1.0, 0.6, hEnv.x));
}
`;

/** After fog: the pass that multiplies what stands behind tinted clear glass. */
const CLEAR_T = /* glsl */ `
if (fGlass4.z > 0.5) {
  float fc = floor(vS3.z + 0.5);
  vec3 ft = vec3(floor(fc / 65536.0), mod(floor(fc / 256.0), 256.0), mod(fc, 256.0)) / 255.0;
#ifndef TONE_MAPPING
  ft = pow(ft, vec3(2.2));
#endif
  // light crosses more glass at a slant
  ft = pow(max(ft, vec3(0.002)), vec3(1.0 / max(abs(dot(normalize(vHN), normalize(cameraPosition - vHWorld))), 0.5)));
  float fk = 1.0;
#if defined(USE_FOG) && defined(F_FOG_T)
  if (srBound) fk = srFogTransmittance(vSrFogPos);
#endif
  gl_FragColor = vec4(mix(vec3(1.0), ft, fk), 1.0);
}
`;

function swap(src: string, a: string, b: string) {
  if (!src.includes(a)) throw new Error(`reflections shader: '${a}' not found`);
  return src.replace(a, b);
}
const before = (s: string, a: string, b: string) => swap(s, a, b + a);
const after = (s: string, a: string, b: string) => swap(s, a, a + b);

/** Drops modelled mullions. */
export const GRID_CUT = '\nif (vS0.w < 199.5 && fMode > 0.5 && fMode < 1.5 && distance(cameraPosition, vHWorld) * fCfg2.w > fCfg2.z * mix(0.8, 0.35, fGlass3.w)) discard;';

function variant(atlas: boolean, grid = false) {
  let main = after(atlas ? ATLAS_MAIN : FRAG_MAIN, 'vec3 N = normalize(vHN);', '\nfBegin(N);');
  main = after(main, '  indoor = encl;\n', SURF);
  main = before(main, '  bool hasT = vS0.r >= 0.0;', BLINDS);
  main = before(main, '  if (farK > 0.0) {', GLASS_COL + WEATHER_GLASS);
  main = before(main, '  float wall = max(1.0 - cov, bar * cov);', TILT + GRID);
  main = after(main, '  vec3 wallC = vS5.rgb;', GRID_COL);
  main = after(main, 'ho.emit = emit * (1.0 - wall); emits = 1.0;', GRID_GLOW);
  if (grid) main = after(main, 'fBegin(N);', GRID_CUT);
  return {
    vertPars: VERT_PARS + VERT_P, vertMain: (atlas ? ATLAS_VERT : VERT_MAIN) + VERT_M, pars: (atlas ? ATLAS_PARS : FRAG_PARS) + PARS,
    main, phys: before(FRAG_PHYS, '  // outside probe coverage', '  if (fLive()) hProbe = 1.0;\n'),
    ao: AO_PRE + FRAG_AO + AO, clearMain: CLEAR_MAIN + CLEAR_M, clearOut: CLEAR_OUT + CLEAR_O, clearLate: CLEAR_T,
  };
}
export const FINISH_GLSL = variant(false), FINISH_ATLAS_GLSL = variant(true);
const grids: (typeof FINISH_GLSL | undefined)[] = [];
/** `grid` adds the discard that drops modelled mullions. */
export const finishGlsl = (atlas: boolean, grid: boolean) => (grid ? (grids[+atlas] ??= variant(atlas, true)) : atlas ? FINISH_ATLAS_GLSL : FINISH_GLSL);
