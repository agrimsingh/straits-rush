/** Materials of baked halls: the transit material's baked-surface hook, lit by a Cycles lightmap and parallax-corrected probes. */
import * as THREE from 'three';
import { attachWear } from '../../../../render/materials/wear';
import { makeGlass, makeMaterial, type BakedSurface, type Shared } from '../material';
import { DEFAULT_TUNE, type BakedManifest, type BakedTune, type Traffic } from './manifest';
import { LEVELS, OCT, STRIP, TILE, inset } from './probes';

const f = (v: number) => v.toFixed(3);
const v3 = (a: ArrayLike<number>, o = 0) => `vec3(${f(a[o])}, ${f(a[o + 1])}, ${f(a[o + 2])})`;

const vs = /* glsl */ `
attribute vec4 aBk; varying vec4 vBk; varying float vTSeed;
`;
const vbody = /* glsl */ `
vBk = aBk; vTSeed = aCol.a;
vTLight = vec4(aBk.rgb * aBk.rgb * BK_RANGE, 1.0);
vTCol.a = 1.0;
#ifdef BK_STEPS
vTLight.rgb = vec3(1.0); vBk = vec4(0.0, 0.0, 0.0, 0.9); vTPos = tW.xyz; vTNrm = mat3(instanceMatrix) * objectNormal;
#endif
`;

function traffic(list: Traffic[] = []) {
  const bands = list.map((t) => {
    const [a, c] = t.along === 'z' ? ['p.y', 'p.x'] : ['p.x', 'p.y'];
    let e = `(1.0 - smoothstep(${f(t.core)}, ${f(t.reach)}, abs(${c} - ${f(t.at)}${t.wander ? ` + ${f(t.wander)} * sin(${a} * 0.21)` : ''})))`;
    if (t.span) e += ` * (1.0 - smoothstep(${f(t.span[1])}, ${f(t.span[2])}, abs(${a} - ${f(t.span[0])})))`;
    return `  k = max(k, ${e} * ${f(t.strength ?? 1)});`;
  });
  return `float bkTraffic(vec2 p) {\n  float k = 0.0;\n${bands.join('\n')}\n  return k;\n}`;
}

function pars(S: BakedManifest) {
  let x = 0;
  const lv = Array.from({ length: LEVELS }, (_, l) => { const s = `if (l == ${l}) return vec4(${f(x)}, ${f(TILE >> l)}, ${inset(l).toFixed(5)}, 0.0);`; x += TILE >> l; return s; }).join(' ');
  const nb = S.boxes.length, sites = S.probes, ns = sites.length, rail = S.glazing?.rail ?? S.floors[0] ?? 0;
  return /* glsl */ `
uniform sampler2D uBkLight; uniform sampler2DArray uBkSurf; uniform sampler2D uBkEnv;
uniform vec4 uBkTune;  // x light gain, y reflection gain, z ceiling lift, w probes ready
uniform vec4 uBkTune2; // x floor reflection, y wall lift, z contrast, w emission gain
uniform vec4 uBkTune3; // x metal level, y ceiling level, z lamp streaks, w streak length
uniform vec4 uBkTune4; // x gloss blur, y steep gloss, z sheen, w ceiling hue
uniform float uBkBusy;
varying vec4 vBk; varying float vTSeed;
${OCT}
vec3 bkLocal(vec3 d) { return vec3(d.x * uAxis.x - d.z * uAxis.y, d.y, d.x * uAxis.y + d.z * uAxis.x); }
const vec3 bkLo[${nb}] = vec3[${nb}](${S.boxes.map((b) => v3(b)).join(',')});
const vec3 bkHi[${nb}] = vec3[${nb}](${S.boxes.map((b) => v3(b, 3)).join(',')});
const vec3 bkAt[${ns}] = vec3[${ns}](${sites.map((s) => v3(s.at)).join(',')});
const vec3 bkZ0[${ns}] = vec3[${ns}](${sites.map((s) => v3(s.zone)).join(',')});
const vec3 bkZ1[${ns}] = vec3[${ns}](${sites.map((s) => v3(s.zone, 3)).join(',')});
#define BK_BAND (${f(S.glazing?.band ?? rail + 1)})
#define BK_RAIL (${f(rail)})
vec4 bkLevel(int l) { ${lv} return vec4(0.0); }
vec3 bkTap(int i, vec2 o, int l) {
  vec4 L = bkLevel(l);
  vec2 px = vec2(L.x, float(i) * ${f(TILE)}) + ((o - 0.5) * L.z + 0.5) * L.y;
  return textureLod(uBkEnv, px / vec2(${f(STRIP)}, ${f(TILE * ns)}), 0.0).rgb;
}
vec3 bkEnv(int i, vec3 d, float rough) {
  float l = clamp(rough / 0.8, 0.0, 1.0) * ${f(LEVELS - 1)};
  int a = int(floor(l)); vec2 o = bkOct(d);
  return mix(bkTap(i, o, a), bkTap(i, o, min(a + 1, ${LEVELS - 1})), l - float(a));
}
int bkBox(vec3 p) {
  for (int i = 0; i < ${nb}; i++) if (all(greaterThanEqual(p, bkLo[i])) && all(lessThanEqual(p, bkHi[i]))) return i;
  return -1;
}
// Distance along a ray to the walls of the hall, passing through the openings between its volumes.
float bkTrace(vec3 p, vec3 d) {
  int b = bkBox(p);
  if (b < 0) return -1.0;
  vec3 inv = 1.0 / (d + vec3(equal(d, vec3(0.0))) * 1e-5);
  float t = 0.0;
  for (int k = 0; k < 3; k++) {
    vec3 tt = max((bkLo[b] - p) * inv, (bkHi[b] - p) * inv);
    t = min(min(tt.x, tt.y), tt.z);
    int n = bkBox(p + d * (t + 0.05));
    if (n < 0 || n == b) break;
    b = n;
  }
  return t;
}
// The two nearest probes serving a point and the share of the second.
ivec2 bkPick; float bkMix;
void bkSelect(vec3 q) {
  int i0 = 0, i1 = 0; float w0 = 0.0, w1 = 0.0;
  for (int i = 0; i < ${ns}; i++) {
    vec3 out3 = max(max(bkZ0[i] - q, q - bkZ1[i]), 0.0);
    vec3 e = (q - bkAt[i]) * vec3(1.0, 2.0, 0.6);
    float w = 1.0 / (1.0 + dot(e, e) * 0.05) / (1.0 + dot(out3, out3) * 20.0);
    if (w > w0) { w1 = w0; i1 = i0; w0 = w; i0 = i; } else if (w > w1) { w1 = w; i1 = i; }
  }
  bkPick = ivec2(i0, i1); bkMix = smoothstep(0.35, 1.0, w1 / max(w0, 1e-6)) * 0.5;
}
// Parallax-corrected reflection from the selected probes. t is the distance traced along the central ray.
vec3 bkReflect(vec3 p, vec3 n, vec3 d, float rough, float t) {
  vec3 q = p + n * 0.08;
  vec3 h = q + d * min(t, 60.0);
  float k = t < 0.0 ? 0.0 : 1.0 - smoothstep(0.45, 0.8, rough) * 0.5;
  vec3 c = bkEnv(bkPick.x, normalize(mix(d, normalize(h - bkAt[bkPick.x]), k)), rough);
#if TR_TIER >= 1
  if (bkMix > 0.01) c = mix(c, bkEnv(bkPick.y, normalize(mix(d, normalize(h - bkAt[bkPick.y]), k)), rough), bkMix);
#endif
  return c;
}
// Foot traffic along the bands the manifest lists.
${traffic(S.traffic)}
float bkLine(float d, float w, float fw) { return (1.0 - smoothstep(w - fw, w + fw, abs(d))) * clamp(w * 2.0 / max(fw, 1e-4), 0.0, 1.0); }
float bkJoint(vec2 uv, vec2 s, float w, float fw) { vec2 q = (0.5 - abs(fract(uv / s) - 0.5)) * s; return bkLine(min(q.x, q.y), w, fw); }
vec3 bkTex(vec2 uv, float layer, vec2 dx, vec2 dy) { return textureGrad(uBkSurf, vec3(uv, layer), dx, dy).rgb; }
`;
}

const surface = /* glsl */ `
vec3 bkAn = abs(tGn);
vec2 bkM; vec3 bkT, bkB;
if (bkAn.y >= bkAn.x && bkAn.y >= bkAn.z) { bkM = vTPos.xz; tdx = tDp1.xz; tdy = tDp2.xz; bkT = vec3(1, 0, 0); bkB = vec3(0, 0, 1); }
else if (bkAn.x > bkAn.z) { bkM = vTPos.zy; tdx = tDp1.zy; tdy = tDp2.zy; bkT = vec3(0, 0, 1); bkB = vec3(0, 1, 0); }
else { bkM = vTPos.xy; tdx = tDp1.xy; tdy = tDp2.xy; bkT = vec3(1, 0, 0); bkB = vec3(0, 1, 0); }
float bkFw = max(sqrt(length(tdx) * length(tdy)), 0.0008);
float bkSeed = vTSeed;
float bkOcc = vBk.a > 0.99 ? 1.0 : vBk.a;
float bkBrush = 0.0; // anisotropy of brushed metal
float bkCeil = 0.0, bkSatin = 0.0, bkGlassK = 1.0;
float bkWalk = 0.0;
vec2 bkTilt = vec2(0.0), bkCell = vec2(bkSeed * 97.0, bkSeed * 31.0);
vec3 bkMac = vec3(0.0);
if (pat == 1 || pat == 3 || pat == 4 || pat == 8 || pat == 9 || pat == 10) bkMac = bkTex(bkM / 11.0, 6.0, tdx / 11.0, tdy / 11.0) - 0.5;
#ifndef TR_GLASS
if (pat == 1) { // speckled stone slabs
  vec2 g = bkM / 1.2; bkCell = floor(g);
  vec3 h = trHash3(bkCell + 0.5);
  vec3 s = bkTex(bkM / 1.2 + h.xy, 0.0, tdx / 1.2, tdy / 1.2);
  float j = bkJoint(bkM, vec2(1.2), 0.0025, bkFw);
  float walk = bkWalk = bkTraffic(bkM);
  vec3 wide = bkTex(bkM.yx / 23.0 + 0.3, 6.0, tdx.yx / 23.0, tdy.yx / 23.0) - 0.5;
  tAlb *= (1.0 + (s.r - 0.5) * 1.25) * (0.97 + 0.06 * h.z) * (1.0 - 0.3 * j) * (1.0 + wide.r * 0.12 - walk * 0.04);
  // Feet burnish the walking lines; edges and joints stay duller.
  tR += (s.g - 0.5) * 0.15 + bkMac.r * 0.12 + wide.g * 0.1 + (h.z - 0.5) * 0.03 + 0.06 - walk * 0.1 + j * 0.2;
  trSpec = 1.0 + (s.b - 0.15) * 0.3;
  bkTilt = (h.xy - 0.5) * 0.005;
} else if (pat == 2) { // granite
  vec3 s = bkTex(bkM / 0.9 + bkSeed * 7.0, 1.0, tdx / 0.9, tdy / 0.9);
  tAlb *= (1.0 + (s.r - 0.5) * 1.8) * (0.96 + 0.08 * bkSeed);
  tR += (s.g - 0.5) * 0.3;
} else if (pat == 3 || pat == 4) { // satin aluminium, perforated on the platform ceiling
  vec3 s = bkTex(bkM.yx / 1.5 + bkSeed * 3.0, 2.0, tdx.yx / 1.5, tdy.yx / 1.5);
  tAlb *= (1.0 + (s.r - 0.5) * 0.4) * (0.98 + 0.04 * bkSeed);
  tR += (s.g - 0.5) * 0.2 + (bkSeed - 0.5) * 0.04;
  bkTilt = (vec2(bkSeed, fract(bkSeed * 7.31)) - 0.5) * 0.02;
  bkBrush = 1.0;
  if (tGn.y < -0.97) { bkCeil = 1.0; bkTilt *= 1.5; tR += bkMac.g * 0.06; }
  // sloped soffits under the flights are satin powder coat
  else if (pat == 3 && tGn.y < -0.3) { tM = 0.3; tR = 0.45; tAlb *= 1.2; }
  else { bkSatin = 0.6; bkTilt *= 0.5; }
  if (pat == 4) {
    // 3 mm holes at 8 mm pitch, resolved only up close
    vec2 q = fract(bkM * 125.0) - 0.5;
    float fp = max(length(tdx), length(tdy)) * 125.0;
    float hole = mix(1.0 - smoothstep(0.2 - fp, 0.2 + fp, length(q)), 0.13, smoothstep(0.12, 0.35, fp));
    tAlb *= 1.0 - 0.6 * hole; tCav = 1.0 - 0.4 * hole;
  }
} else if (pat == 5) { // brushed stainless
  vec3 s = bkTex(bkM / 0.8 + bkSeed, 2.0, tdx / 0.8, tdy / 0.8);
  tAlb *= 1.0 + (s.r - 0.5) * 0.6; tR += (s.g - 0.5) * 0.15;
  bkBrush = 0.7; bkSatin = 0.3; bkTilt = (vec2(bkSeed, fract(bkSeed * 7.31)) - 0.5) * 0.04;
} else if (pat == 19) { // calm satin steel cladding
  vec3 s = bkTex(bkM.yx / 1.2 + bkSeed, 2.0, tdx.yx / 1.2, tdy.yx / 1.2);
  tAlb *= (1.0 + (s.r - 0.5) * 0.5) * (0.97 + 0.06 * bkSeed); tR += (s.g - 0.5) * 0.08;
  bkBrush = 1.0; bkSatin = 0.85;
} else if (pat == 6 || pat == 13) { // striped frit glazing
  float hi = pat == 13 ? 1.0 : 0.0;
  float u = bkM.x / 3.0 + bkSeed * 0.37;
  float c = bkTex(vec2(u, 0.5), 3.0, vec2(tdx.x / 3.0, 0.0), vec2(tdy.x / 3.0, 0.0)).b;
  // the upper row is mostly clear, with stripes gathered in loose groups
  c = mix(c, smoothstep(0.1, 0.9, c) * (0.25 + 0.6 * smoothstep(0.42, 0.6, bkTex(vec2(u * 0.7, 0.3), 6.0, vec2(0.002), vec2(0.002)).r)), hi);
  vec3 back = mix(vec3(0.09, 0.106, 0.1), vec3(0.06, 0.072, 0.07), hi);
  // depth behind the glass: dim bays and a soft band of light that shift with the view
  vec3 V = bkLocal(normalize(vTW - cameraPosition));
  float across = bkAn.x > bkAn.z ? V.z : V.x;
  vec2 deep = bkM + vec2(across, V.y) * 2.0;
  float bay = smoothstep(0.1, 0.3, abs(fract(deep.x / 4.8) - 0.5) * 2.0);
  float band = exp(-pow((vTPos.y + V.y * 2.0 - BK_BAND) * 2.2, 2.0));
  back = back * (0.8 + 0.3 * bay) + vec3(0.09, 0.088, 0.085) * band * bay * hi;
  tAlb = mix(back, tAlb * (1.0 - 0.15 * hi), c);
  tR = mix(0.06, 0.4, c); tCav = 1.0; bkGlassK = 1.8 + hi * 0.8;
  bkTilt = (vec2(bkSeed, fract(bkSeed * 5.1)) - 0.5) * 0.01;
} else if (pat == 7) { // grooved tread plate
  vec3 s = bkTex(bkM / 0.5, 4.0, tdx / 0.5, tdy / 0.5);
  tAlb *= 0.5 + s.r; tR += (s.g - 0.5) * 0.5; bkTilt = vec2((s.b - 0.5) * 0.6, 0.0);
} else if (pat == 8) { // vinyl
  tAlb *= 1.0 + bkMac.g * 0.15; tR += bkMac.g * 0.15;
} else if (pat == 10) { // frosted glass
  tAlb *= 0.92 + 0.16 * bkSeed + bkMac.r * 0.2;
} else if (pat == 11) { // grille
  float u = bkAn.y > 0.7 ? bkM.x : bkM.y;
  float s = mix(bkLine((fract(u * 25.0) - 0.5) * 0.04, 0.01, bkFw), 0.5, clamp(bkFw * 30.0, 0.0, 1.0));
  tAlb *= mix(1.2, 0.3, s); tCav = mix(1.0, 0.5, s);
} else if (pat == 12) { // tactile studs
  vec3 s = bkTex(bkM / 0.25, 5.0, tdx / 0.25, tdy / 0.25);
  tAlb *= 0.5 + s.r; bkTilt = (fract(bkM * 20.0) - 0.5) * s.b;
} else if (pat == 16) { // ribbed fascia and corrugated cladding
  bool across = bkAn.x < 0.7 && bkAn.y < 0.3;
  float u = (across ? vTPos.x : vTPos.z) * 12.0, w = max((across ? abs(tDp1.x) + abs(tDp2.x) : abs(tDp1.z) + abs(tDp2.z)) * 12.0, 0.01);
  float q = fract(u), fade = clamp(w * 1.8, 0.0, 1.0);
  float r = mix(smoothstep(0.24 - w, 0.24 + w, abs(q - 0.5)), 0.5, fade);
  float flank = (1.0 - fade) * sin(q * 6.2832);
  tAlb *= mix(1.15, 0.55, r) * (0.97 + 0.06 * bkSeed);
  tCav = mix(1.0, 0.8, r);
  trTilt = (across ? vec3(1, 0, 0) : vec3(0, 0, 1)) * flank * 0.5;
} else if (pat == 18) { // fine parabolic louvre over a lamp
  vec2 q = vTPos.xz / 0.06, fw = (abs(tDp1.xz) + abs(tDp2.xz)) / 0.06;
  vec2 e = abs(fract(q) - 0.5);
  vec2 cell = 1.0 - smoothstep(0.36 - fw, 0.36 + fw, e);
  float open = mix(cell.x * cell.y, 0.52, clamp(max(fw.x, fw.y) * 1.5, 0.0, 1.0));
  tE *= open * (0.85 + 0.15 * sin(vTPos.z * 5.2));
} else if (pat == 21) { // horizontal stainless louvres over dark gaps
  float u = vTPos.y / 0.11, w = max((abs(tDp1.y) + abs(tDp2.y)) / 0.11, 0.01), q = fract(u), fade = clamp(w * 1.6, 0.0, 1.0);
  float blade = mix(smoothstep(0.22 - w, 0.22 + w, q), 0.78, fade);
  // each blade leans out toward its lower lip, which catches a line of light
  float b = clamp((q - 0.22) / 0.78, 0.0, 1.0), lip = (1.0 - smoothstep(0.0, 0.18 + w, b)) * (1.0 - fade);
  float shade = mix(1.15 - 0.6 * b + 0.6 * lip, 0.9, fade);
  tAlb *= mix(0.1, shade, blade) * (0.97 + 0.06 * bkSeed);
  tM *= mix(0.3, 1.0, blade); tCav = mix(0.3, 1.0, blade);
  trTilt = vec3(0.0, (1.0 - fade) * (0.25 - 0.5 * b) * blade, 0.0);
  bkBrush = 0.6; bkSatin = 0.5;
} else if (pat == 22) { // deep folded fins on a sloped fascia
  float u = vTPos.z / 0.1, w = max((abs(tDp1.z) + abs(tDp2.z)) / 0.1, 0.01), q = fract(u), fade = clamp(w * 1.6, 0.0, 1.0);
  float fold = mix(abs(q - 0.5) * 2.0, 0.5, fade), side = mix(q < 0.5 ? 1.0 : -1.0, 0.0, fade);
  tAlb *= mix(1.12, 0.62, fold * fold) * (1.0 + 0.12 * side) * (0.97 + 0.06 * bkSeed);
  tCav = mix(1.0, 0.75, fold);
  trTilt = vec3(0.0, 0.0, side * 0.7);
} else if (pat == 23) { // open-cell louvre: bright cells between darker blades
  vec2 q = vTPos.xz / vec2(0.12, 0.1), fw = (abs(tDp1.xz) + abs(tDp2.xz)) / vec2(0.12, 0.1);
  vec2 e = abs(fract(q) - 0.5), cell = 1.0 - smoothstep(0.38 - fw, 0.38 + fw, e);
  float open = mix(cell.x * cell.y * (1.0 - e.y), 0.45, clamp(max(fw.x, fw.y) * 1.5, 0.0, 1.0));
  tE *= 0.2 + open * 1.4;
}
if (pat == 20) trSpec = 0.5; // cove reflector
if (pat == 9) tE *= 0.92 + 0.16 * (bkMac.r + 0.5);
#else
float bkFrit = 0.0;
if (pat == 17) { // sparse frit stripes on clear glazing, denser below the rail
  float c = bkTex(vec2(bkM.x / 4.5, 0.5), 3.0, vec2(tdx.x / 4.5, 0.0), vec2(tdy.x / 4.5, 0.0)).b;
  bkFrit = c * mix(0.8, 0.32, smoothstep(BK_RAIL - 0.2, BK_RAIL + 0.2, vTPos.y));
}
#endif
trTilt += bkT * bkTilt.x + bkB * bkTilt.y;
`;

const light = /* glsl */ `
if (vBk.a > 0.99) { vec3 l = textureLod(uBkLight, vTUv, 0.0).rgb; tIrr = l * l * BK_RANGE; }
{
  // Gentle trims on the bake.
  float up = tGn.y;
  tIrr *= up < 0.0 ? mix(uBkTune2.y, uBkTune.z, -up) : mix(uBkTune2.y, 1.0, up);
  float l = max(trLum(tIrr), 1e-4);
  tIrr *= pow(l / 2.4, uBkTune2.z - 1.0) * uBkTune.x * uGain.x;
}
tE *= uBkTune2.w;
if (pat == 20) {
  // The cove's own wash, deepened so it reads as a soft gradient of light.
  float w = trLum(tIrr);
  tE = 0.1 * w * w / (1.0 + w * 0.5);
}
`;

const mirrored = 'uMirror.y > 0.5 && abs(srWorld.y - uMirror.x) < 0.03 && srWorldN.y > 0.8 && ro < 0.75';

const reflect = (floor: boolean) => /* glsl */ `
{
  vec3 d = bkLocal(Rw), n = bkLocal(srWorldN);
  float metal = smoothstep(0.3, 0.8, material.metalness);
  float irr = trLum(tIrr);
  // Level of the room's light around this point, carried by the bake.
  float room = irr * 0.3 * uBkTune3.x;
  float ceilK = uBkTune3.y;
  float graze = 1.0 - clamp(abs(dot(Vw, srWorldN)), 0.0, 1.0);
  // Satin metal gathers light from the whole room, so its level varies less than the light on the sheet.
  float amb = 0.0; vec3 satin = vec3(0.0);
  if (metal > 0.0) {
    amb = 1.1 * pow(max(irr, 0.05) / 1.1, 0.45) * BK_DIM * uBkTune3.x;
    satin = tSteel(Rw, srWorld, max(ro, 0.3), vec3(amb));
  }
  env = mix(vec3(irr * 0.22), satin, metal);
  if (bkCeil > 0.0) env = vec3(room * ceilK * (0.8 + 0.6 * graze * graze));
  // The floor mirror replaces the probes outright on polished floor.
  if (uBkTune.w > 0.5 && uBkBusy < 0.5 && (ro < 0.7 || metal > 0.0)${floor ? ` && !(${mirrored} && ro <= 0.45)` : ''}) {
    vec3 p = vTPos;
    bkSelect(p + n * 0.08);
    float pr = max(ro + tCurve * 0.12, bkSatin * 0.4);
    if (uMirror.z > 0.5) pr = max(pr, 0.5);
    float hit = bkTrace(p + n * 0.08, d);
    vec3 c = bkReflect(p, n, d, pr, hit);
#if TR_TIER >= 1
    if (bkBrush > 0.0 && uMirror.z < 0.5) {
      // brushed sheets smear reflections along the view
      vec3 ax = abs(n.y) > 0.7 ? normalize(vec3(d.x, 0.0, d.z) + 1e-4) : vec3(0, 1, 0);
      float s = (0.03 + ro * 0.3 + bkCeil * 0.08) * bkBrush;
      c = c * 0.4 + 0.3 * (bkReflect(p, n, normalize(d + ax * s), pr, hit) + bkReflect(p, n, normalize(d - ax * s), pr, hit));
    }
#endif
    float cl = max(trLum(c), 1e-3);
    float avg = max(trLum(bkTap(bkPick.x, bkOct(n), ${LEVELS - 1})), 0.02);
    float rel = cl / avg;
    if (bkCeil > 0.0) {
      // Brushed ceilings: the baked level, broken by the room below and smeared colour from the signs.
      vec3 hue = clamp(mix(vec3(1.0), c / cl, uBkTune4.w), 0.5, 1.7);
      env = room * ceilK * hue * (0.8 + 0.6 * graze * graze) * clamp(0.35 + 0.65 * rel, 0.55, 2.4);
    } else {
      // Occluded spots see less of the room.
      float occ = clamp(irr / (0.9 * uBkTune.x), 0.2, 1.0);
      vec3 raw = trSoft(c, 0.06) * uBkTune.y * mix(0.4, 1.0, occ) * bkGlassK;
      vec3 hue = mix(vec3(1.0), c / cl, 0.25);
      // Stainless keeps the structure of the room around a neutral level.
      vec3 polished = satin * 0.5 + amb * 0.18 * clamp(pow(rel, 1.5), 0.25, 3.0);
      vec3 held = satin * clamp(mix(1.0, rel, 0.6), 0.6, 1.6);
      vec3 m = mix(polished, held, bkSatin) * hue;
      env = mix(raw, m, metal) * mix(0.6, 1.0, bkOcc);
    }
  }
}
`;

const mirror = /* glsl */ `
if (${mirrored}) {
  vec4 cp = uReflM * vec4(srWorld, 1.0);
  // Honed stone stretches reflections along the view and keeps them narrow across it.
  vec2 ruv = cp.xy / cp.w + trTilt.xz * 0.3;
  float graze = 1.0 - clamp(Vw.y, 0.0, 1.0);
  float len = (0.01 + ro * 0.14) * (0.35 + graze) * uBkTune3.w, lod = 0.3 + ro * 4.0 + uBkTune4.x;
  vec3 mr = vec3(0.0), hot = vec3(0.0); float ws = 0.0;
#if TR_TIER >= 2
  const int NT = 9;
#else
  const int NT = 7;
#endif
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  // What stands out from its surroundings leaves a longer streak.
  vec3 around = textureLod(uRefl, ruv, 4.5).rgb;
  vec3 cut = max(around * 1.1, vec3(0.35));
  for (int i = 0; i < NT; i++) {
    float t = (float(i) + 0.5 + jit * 0.7) / float(NT) * 2.0 - 1.0, wt = exp(-t * t * 2.2);
    mr += textureLod(uRefl, ruv + vec2(0.0, t * len), lod).rgb * wt; ws += wt;
    vec3 h = textureLod(uRefl, ruv + vec2(0.0, (t - 0.2) * len * 2.6), lod + 0.5).rgb;
    hot += max(h - cut, 0.0) * wt;
  }
  mr /= ws; hot /= ws;
  float ml = trLum(mr);
  mr = mr * mix(0.55, 1.25, smoothstep(0.1, 1.0, ml)) * uBkTune4.z + hot * uBkTune3.z;
  mr = trSoft(mr, 0.1) * uMirror.w * uBkTune2.x;
  // Polished stone reflects more than bare Fresnel at steep angles.
  mr *= mix(uBkTune4.y, 1.0, smoothstep(0.5, 0.95, graze));
  // Vinyl mats and tactile studs are much duller than stone.
  if (pat == 8 || pat == 12) mr *= 0.4;
  env = mix(mr, env, smoothstep(0.45, 0.75, ro));
}
`;

export type BakedUniforms = Record<'uBkLight' | 'uBkSurf' | 'uBkEnv' | 'uBkTune' | 'uBkTune2' | 'uBkTune3' | 'uBkTune4' | 'uBkBusy', THREE.IUniform>;

export function bakedUniforms(light: THREE.Texture, surf: THREE.Texture, env: THREE.Texture, tune: Partial<BakedTune> = {}): BakedUniforms {
  const t = { ...DEFAULT_TUNE, ...tune };
  return {
    uBkLight: { value: light }, uBkSurf: { value: surf }, uBkEnv: { value: env }, uBkBusy: { value: 0 },
    uBkTune: { value: new THREE.Vector4(t.light, t.reflection, t.ceilingLift, 0) },
    uBkTune2: { value: new THREE.Vector4(t.gloss, t.wallLift, t.contrast, t.emission) },
    uBkTune3: { value: new THREE.Vector4(t.metal, t.ceiling, t.streaks, t.streakLength) },
    uBkTune4: { value: new THREE.Vector4(t.glossBlur, t.steepGloss, t.sheen, t.ceilingHue) },
  };
}

/** Short key for generated shader text, so halls with different layouts never share a program. */
function keyOf(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

function patch(sh: Shared, kind: 'solid' | 'glass' | 'steps', S: BakedManifest, U: BakedUniforms, steps = '') {
  const R = `#define BK_RANGE ${S.range.toFixed(2)}\n`, d = S.dimBelow;
  const dim = d ? `mix(${f(d[2])}, 1.0, smoothstep(${f(d[0])}, ${f(d[1])}, vTPos.y))` : '1.0';
  const head = `${R}#define BK_DIM ${dim}\n${pars(S)}`;
  const b: BakedSurface = {
    id: `baked-${kind}-${keyOf(head + steps)}`, uniforms: U, vertexHead: R + vs, vertex: vbody + steps, head, surface, light,
    reflect: kind === 'solid' ? reflect(true) + mirror : reflect(false), captured: [0.08, 0.05],
    glass: `outgoingLight = specC * 1.6 + body + haze;
  if (pat == 17) outgoingLight += specC * 1.2;
  outgoingLight = mix(outgoingLight, tAlb * tIrr * 0.3 + specC * 0.5, bkFrit); diffuseColor.a = mix(diffuseColor.a, 0.95, bkFrit);`,
  };
  const m = kind === 'glass' ? makeGlass(sh, undefined, b) : makeMaterial(sh, undefined, b);
  m.name = `transit-baked-${kind}`;
  m.defines = { ...m.defines, SR_NO_DIRECT: '', ...(kind === 'steps' ? { BK_STEPS: '' } : {}) };
  return m;
}

const wearSelect = `
w.cls = pat == 1 || pat == 2 ? WEAR_STONE : pat == 3 || pat == 4 || pat == 5 || pat == 7 || pat == 19 || pat == 21 ? WEAR_METAL : pat == 6 || pat == 13 || pat == 10 || pat == 15 ? WEAR_GLASS : pat == 8 ? WEAR_PLASTIC : pat == 9 || pat == 18 || pat == 20 || pat == 23 ? WEAR_NONE : WEAR_AUTO;
w.panel = vec3(-1.0, 0.0, 0.0); w.cell = bkCell;
if (pat == 1) { w.satin = 1.3; w.walk = 0.6 * bkWalk; }
if (pat == 5) w.k *= 0.6;
if (pat == 19 || pat == 21) w.k *= 0.25;
if (pat == 3 || pat == 4) w.k *= tGn.y < -0.3 && tGn.y > -0.97 ? 0.0 : 0.5;
if (pat == 14 || pat == 16 || pat == 22) w.k *= 0.35;
w.corner = (1.0 - bkOcc) * 0.6;`;

export function bakedMaterial(sh: Shared, S: BakedManifest, U: BakedUniforms, ground: number) {
  return attachWear(patch(sh, 'solid', S, U), { key: 'transit-baked', strength: 0.8, indoor: 1, floors: S.floors.map((y) => y + ground), uv: 'bkM', select: wearSelect });
}
export function bakedGlass(sh: Shared, S: BakedManifest, U: BakedUniforms, ground: number) {
  return attachWear(patch(sh, 'glass', S, U), { preset: 'glass', strength: 0.6, indoor: 1, floors: S.floors.map((y) => y + ground) });
}

/** Escalator steps lit by the baked light at both ends and the middle of each flight. */
export function stepMaterial(sh: Shared, S: BakedManifest, U: BakedUniforms) {
  const body = (S.steps ?? []).map((q) => {
    const n = q.light.length - 1;
    return `if (abs(tW.x - ${f(q.x)}) < 0.3 && abs(tW.y - ${f(q.y)}) < 7.0 && tW.z > ${f(Math.min(q.z, q.z1) - 2)} && tW.z < ${f(Math.max(q.z, q.z1) + 2)}) {
  float u = clamp((tW.z - ${f(q.z)}) / ${f(q.z1 - q.z)}, 0.0, 1.0);
  float a = ${f(q.light[0])}, b = ${f(q.light[n >> 1])}, c = ${f(q.light[n])};
  vTLight.rgb = vec3(1.04, 1.0, 0.95) * (u < 0.5 ? mix(a, b, u * 2.0) : mix(b, c, u * 2.0 - 1.0)) * (0.55 + 0.45 * max(objectNormal.y, 0.0));
}`;
  }).join('\n');
  const m = patch(sh, 'steps', S, U, body);
  m.userData.wear = 'off';
  return m;
}
