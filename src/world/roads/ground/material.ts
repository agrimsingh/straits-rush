import * as THREE from 'three';
import { TILE_SIZE } from '../../../core/geo';
import type { ChannelMaterial, LayerHost, Quality } from '../kit/layer';
import { BOWLS, COURT_COLOURS, GREEN, LIT, SPORT } from './courts';
import { FAR_PX, NEAR_SLOTS, nearPx, type Splat } from './cover';
import { DETAIL_LAYERS, makeDetail } from './detail';
import { loadArray } from './hero-material';
import { PAVING_NAMES, PAVINGS, pavingId, PRECINCTS, type Paving } from './precincts';
import { DEFAULT_DISTRICT, DISTRICTS } from './routes';
import { SplatUpload } from './splat-upload';

/** Lawn albedo agreed with the vegetation team (linear). */
export const LAWN = [0.07, 0.11, 0.03] as const;

// per material: albedo (linear), roughness | detail layer, metres per repeat, bump, pattern gain
const PAL: number[][] = [
  [0.25, 0.24, 0.22, 0.85, 4, 6, 0.5, 1], // 0 terrain (resolved per fragment)
  [0.23, 0.222, 0.21, 0.62, 2, 2.4, 0.6, 1], // granite
  [0.18, 0.165, 0.145, 0.85, 3, 2.4, 0.7, 0.8], // sett
  [0.19, 0.082, 0.058, 0.85, 3, 1.4, 0.7, 0.8], // brick
  [0.22, 0.212, 0.198, 0.88, 4, 6, 0.4, 0.9], // concrete
  [0.08, 0.08, 0.08, 0.9, 8, 3, 0.5, 1], // asphalt
  [0.24, 0.072, 0.056, 0.85, 8, 3, 0.5, 0.9], // cycle
  [0.17, 0.105, 0.065, 0.8, 7, 2, 0.6, 1], // timber
  [0.2, 0.17, 0.13, 1, 6, 1.2, 0.7, 0.8], // gravel
  [0.23, 0.215, 0.19, 0.9, 10, 6, 0.6, 1.1], // wall
  [0.17, 0.155, 0.135, 0.9, 5, 3.2, 1, 0.9], // ashlar
  [0.16, 0.15, 0.135, 0.92, 6, 4, 0.8, 0.6], // rock
  [0.08, 0.105, 0.035, 1, 1, 2, 0.9, 1], // earth
  [0.12, 0.12, 0.12, 0.75, 8, 3, 0.25, 0.5], // court (tinted per court)
  [0.19, 0.185, 0.178, 0.7, 12, 1.7, 0.5, 0.9], // steps
  [0.21, 0.203, 0.192, 0.65, 12, 1.7, 0.5, 0.9], // stone
  [0.025, 0.045, 0.04, 0.08, 8, 20, 0.08, 0.3], // water
  [0.19, 0.185, 0.175, 0.85, 4, 5, 0.4, 1], // planks
  [0.55, 0.55, 0.53, 0.6, 8, 3, 0.1, 0.3], // paint
  [1, 1, 1, 0.6, 12, 3.1, 0.25, 1], // 19 paving
  [1, 1, 1, 0.95, 1, 2.5, 0.8, 0.8], // 20 turf
  [0.07, 0.05, 0.03, 0.9, 13, 2.0, 1.0, 1.1], // 21 mulch under planting
  [0.05, 0.05, 0.05, 0.55, 8, 3, 0, 0.4], // 22 grate
  [0.23, 0.224, 0.214, 0.55, 12, 2.3, 0.3, 1], // 23 dressed stone
  [0.3, 0.29, 0.27, 0.4, 8, 3, 0, 0.2], // 24 led
  [1, 1, 1, 0.6, 12, 3.1, 0.25, 1], // 25 walk
  [0.5, 0.5, 0.5, 0.8, 8, 3, 0.2, 0.5], // 26 sports court; colour carries its layout
];

const PAV: Paving[] = PAVING_NAMES.map((n) => PAVINGS[n]);
const NP = PRECINCTS.length;
export const CITY_ASSET = 'roads/ground/detail.ktx2';
const v2 = (a: number, b: number) => `vec2(${a.toFixed(3)}, ${b.toFixed(3)})`;
const v3 = (a: number[]) => `vec3(${a.map((x) => x.toFixed(3)).join(', ')})`;
const DISTRICT_GLSL = DISTRICTS.map(({ box: b, dir, style }) => `if (w.x > ${b[0].toFixed(1)} && w.y > ${b[1].toFixed(1)} && w.x < ${b[2].toFixed(1)} && w.y < ${b[3].toFixed(1)}) { d = ${v2(dir[0], dir[1])}; return ${pavingId(style)}; }`).join('\n  ');

const VERT_PARS = /* glsl */`
attribute vec2 surf;
attribute vec4 color;
uniform vec4 gPal[${PAL.length}];
uniform vec4 gDet[${PAL.length}];
varying vec3 vGW;
varying vec4 vGUv;
varying vec4 vGCol;
varying vec4 vGA;
varying vec4 vGD;
`;
const VERT_MAIN = /* glsl */`
{
  float style = floor(surf.x / 2048.0 + 0.0001);
  float code = surf.x - style * 2048.0;
  float shore = step(1023.5, code); code -= shore * 1024.0;
  float hiL = step(511.5, code); code -= hiL * 512.0;
  float up = step(255.5, code); code -= up * 256.0;
  float wet = step(127.5, code); code -= wet * 128.0;
  float lift = floor(code / 32.0 + 0.001) + hiL * 4.0;
  int id = int(mod(code, 32.0) + 0.5);
  vGW = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vGUv = vec4(uv, float(id), up);
  vGA = vec4(gPal[id].rgb * color.rgb * 2.0, gPal[id].a);
  vGD = gDet[id];
  vGCol = vec4(color.a, surf.y, wet + shore * 2.0, style);
  if (lift > 0.0) {
    // pull decals a hair toward the eye in depth only
    float dist = -mvPosition.z;
    vec4 b = projectionMatrix * vec4(mvPosition.xyz * (1.0 - lift * (0.0005 + 0.015 / max(dist, 1.0))), 1.0);
    gl_Position.z = b.z / b.w * gl_Position.w;
  }
}
`;

const FRAG_PARS = /* glsl */`
uniform mediump sampler2DArray gDetail;
uniform sampler2D gFar;
uniform sampler2D gNear;
uniform vec4 gFarXf;
uniform vec2 gSlot[${NEAR_SLOTS * NEAR_SLOTS}];
uniform float gWater;
uniform float gNightU; uniform float gWetU;
uniform vec4 gPvA[${PAV.length}]; // size, bond, variation
uniform vec4 gPvB[${PAV.length}]; // colour, roughness
uniform vec4 gPvC[${PAV.length}]; // band colour, band width
uniform vec4 gPvD[${PAV.length}]; // period, grid, gloss, inlay + warmth
uniform float gPrec[${NP}];
uniform vec4 gFrame[${NP}]; // origin, direction
varying vec3 vGW;
varying vec4 vGUv;
varying vec4 vGCol;
varying vec4 vGA;
varying vec4 vGD;
vec4 gTap(vec2 p, float l) { return texture(gDetail, vec3(p, l)); }
// Explicit gradients keep mips stable inside branches and across slab cells.
vec2 gDx, gDy; vec3 gWx, gWy;
vec4 gTapG(vec2 p, float sc, float l) { return textureGrad(gDetail, vec3(p / sc, l), gDx / sc, gDy / sc); }
float gHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030) + vec2(0.137, 0.071)); vec3 q = fract(vec3(p.xyx) * 443.897); q += dot(q, q.yzx + 19.19); return fract((q.x + q.y) * q.z); }
// Coverage of a line of half width w at distance d for a pixel footprint f.
float gLine(float d, float w, float f) { f = max(f, 1e-4); float e = max(w, f * 0.5); return (1.0 - smoothstep(e - f * 0.5, e + f * 0.5, d)) * min(1.0, w * 2.0 / f + 0.15) ; }

vec3 gAlb; float gRough, gH, gGloss, gLight, gLed, gFloodL, gSheen; vec2 gN;
#define PV_PLAIN ${pavingId('plain')}
#define PV_SETTS ${pavingId('setts')}
#define PV_BRICK ${pavingId('brickwork')}
#define PV_CONC ${pavingId('concreteWalk')}
#define PV_GARDEN ${pavingId('gardens')}
/** Continuous surfaces: the tap position shears with the drift mask so repeats never line up. */
vec4 gSoft(vec2 p, float sc, float l, vec4 mac) {
  vec2 q = p + (mac.ra - 0.5) * 0.6;
  return gTapG(q, sc, l);
}

/** Mown tropical turf: the agreed mean, with broad drifts of fresher and deeper green. */
vec3 gLawn(vec4 mac, vec4 d) {
  vec2 w = vGW.xz;
  vec4 big = textureLod(gDetail, vec3(vec2(w.x * 0.8 - w.y * 0.6, w.x * 0.6 + w.y * 0.8) * 0.0031, 0.0), 0.0);
  float lush = smoothstep(0.3, 0.7, big.r * 0.5 + mac.a * 0.35 + mac.b * 0.15);
  float dry = smoothstep(0.6, 0.9, big.a * 0.5 + mac.g * 0.35 + mac.b * 0.25);
  vec3 mean = vec3(${LAWN.join(', ')}) * vec3(1.0, 1.12, 0.95);
  vec3 lawn = mean * mix(vec3(1.22, 1.12, 1.0), vec3(0.8, 0.92, 0.95), lush);
  lawn = mix(lawn, mean * vec3(1.45, 1.2, 1.0), dry * 0.45);
  lawn *= 0.92 + 0.16 * mac.b;
  return lawn * (0.93 + 0.14 * big.b) * mix(1.0, d.r * 2.0, 0.8);
}

/** The Padang: mowing stripes, two marked pitches and worn goalmouths. */
vec3 gPadang(vec3 lawn, float fp, vec4 mac) {
  vec2 o = vGW.xz - vec2(2.0, -846.1), A = vec2(0.4762, -0.8793);
  vec2 q = vec2(dot(o, A), dot(o, vec2(-A.y, A.x)));
  if (abs(q.x) > 150.0 || abs(q.y) > 58.0) return lawn;
  float st = (fract(q.x / 12.0) - 0.5) * 12.0, e = max(fp, 0.3);
  lawn *= 1.0 + 0.09 * (smoothstep(-e, e, 3.0 - abs(st)) * 2.0 - 1.0) * (1.0 - smoothstep(2.0, 5.0, fp));
  vec2 f = vec2(abs(q.x - (q.x < 0.0 ? -68.0 : 68.0)), abs(q.y));
  vec2 b = f - vec2(50.0, 32.0);
  float d = abs(max(b.x, b.y));
  d = min(d, f.y < 32.0 ? f.x : 9.0);
  d = min(d, abs(length(f) - 9.15));
  vec2 pen = f - vec2(50.0, 0.0);
  d = min(d, abs(max(max(-pen.x - 16.5, pen.x), pen.y - 20.0)));
  d = min(d, abs(max(max(-pen.x - 5.5, pen.x), pen.y - 9.0)));
  vec2 g = (pen + vec2(3.0, 0.0)) / vec2(5.0, 7.0);
  lawn = mix(lawn, vec3(0.13, 0.11, 0.065), (1.0 - smoothstep(0.3, 1.2, length(g) + (mac.b - 0.5))) * 0.7);
  return mix(lawn, vec3(0.5), gLine(d, 0.08, fp) * 0.8);
}

/** Switch pattern space to a precinct's grid. */
vec2 gToFrame(int i) {
  vec4 F = gFrame[i];
  mat2 R = mat2(F.z, -F.w, F.w, F.z);
  gDx = R * gWx.xz; gDy = R * gWy.xz;
  return R * (vGW.xz - F.xy);
}

int gDistrict(vec2 w, out vec2 d) {
  ${DISTRICT_GLSL}
  d = ${v2(DEFAULT_DISTRICT.dir[0], DEFAULT_DISTRICT.dir[1])};
  return ${pavingId(DEFAULT_DISTRICT.style)};
}

/** Coursed slabs with per-slab tone, tilt and wear, plus the recipe's contrasting bands. */
void gPave(int s, vec2 p, vec4 mac) {
  vec4 A = gPvA[s], B = gPvB[s], C = gPvC[s], D = gPvD[s];
  vec2 fw = abs(gDx) + abs(gDy);
  float f = max(fw.x, fw.y);
  vec2 q = p, sz = A.xy;
  vec3 col = B.rgb; float vary = A.w, rough = B.a, gloss = D.z;
  float bond = A.z;
  if (D.x > 0.0) {
    vec2 cell = floor(p / D.x), l = p - cell * D.x;
    float grid = D.y;
    float bu = gLine(abs(l.x - C.a * 0.5), C.a * 0.5, fw.x);
    float bv = grid > 0.5 ? gLine(abs(l.y - C.a * 0.5), C.a * 0.5, fw.y) : 0.0;
    float inlay = floor(D.w / 4.0) / 10.0;
    if (inlay > 0.0 && gHash(cell + 3.1) < inlay) { sz = vec2(0.3, 0.15); bond = 0.5; col = mix(B.rgb, C.rgb, 0.45); vary = 0.3; gloss *= 0.4; }
    else if (grid > 0.5) q = l - C.a;
    float bw = max(bu, bv);
    if (max(bu, bv) > 0.5 && f < C.a) {
      // cross bands are laid as one run of units along the band
      if (grid < 0.5) { q = vec2(p.y, l.x); sz = vec2(1.2, C.a > 0.7 ? C.a * 0.5 : C.a); bond = 0.0; }
      else { sz = vec2(C.a); q = bv > bu ? vec2(p.x / 2.0, l.y) : vec2(p.y / 2.0, l.x); bond = 0.0; }
    }
    col = mix(col, C.rgb, bw); gloss = mix(gloss, max(gloss, 0.6), bw); rough = mix(rough, rough * 0.85, bw);
  }
  float row = floor(q.y / sz.y);
  float off = fract(row * bond) * sz.x + (bond > 0.3 && bond < 0.45 ? (gHash(vec2(row, 7.0)) * 0.3) * sz.x : 0.0);
  float cx = (q.x + off) / sz.x;
  vec2 id = vec2(floor(cx), row), l = vec2(fract(cx), fract(q.y / sz.y));
  float h1 = gHash(id), h2 = gHash(id + 41.7);
  float lod = clamp(1.6 - f / sz.y * 2.2, 0.0, 1.0); // fade cell detail before it shimmers
  vec2 e = min(l, 1.0 - l) * sz;
  float warm = mod(D.w, 4.0);
  // some slabs are replacements, a few noticeably lighter or darker
  float t = (h1 - 0.5) * vary * 1.5 + (step(0.93, h2) * 0.6 - step(h2, 0.07) * 0.8) * vary;
  vec3 tint = mix(vec3(1.0), h2 > 0.5 ? vec3(1.05, 1.0, 0.94) : vec3(0.96, 1.0, 1.04), warm + 0.5);
  vec3 c = col * (1.0 + t * lod) * mix(vec3(1.0), tint, lod);
  bool conc = s == PV_CONC || s == PV_GARDEN;
  float lay = s == PV_CONC ? 4.0 : s == PV_GARDEN ? 8.0 : sz.y < 0.3 ? 3.0 : 12.0;
  vec4 d = gTapG(p + vec2(h1, h2) * 5.0 * step(0.01, lod), conc ? 2.6 : 1.4, lay);
  if (s == PV_GARDEN) d.r = mix(0.5, d.r, 0.6);
  float jw = clamp(sz.y * 0.012, 0.0035, 0.008);
  float chip = (d.a - 0.6) * 0.012 * step(0.6, h2);
  float joint = max(gLine(e.x + chip, jw, fw.x), gLine(e.y + chip, jw, fw.y)) * lod;
  float em = min(e.x, e.y);
  float rim = (1.0 - smoothstep(0.0, 0.05 + sz.y * 0.06, em)) * lod;
  // broad weathering: scuffed walking lanes and damp stains
  float wear = smoothstep(0.45, 0.85, mac.g * 0.7 + mac.r * 0.4);
  float stain = smoothstep(0.72, 0.95, mac.a + (h2 - 0.5) * 0.12);
  c *= d.r * 2.0 * (0.9 + 0.2 * mac.r) * (1.0 - stain * 0.16) * (1.0 - rim * (0.06 + 0.1 * mac.b));
  gAlb = c * mix(1.0, 0.36, joint) * mix(1.0, 0.95, 1.0 - lod);
  gRough = rough + (h1 - 0.5) * 0.12 * lod + (d.a - 0.55) * 0.3 - wear * 0.08 + joint * 0.4;
  gGloss = gloss * (1.0 - joint) * (0.6 + 0.6 * wear + (h2 - 0.5) * 0.3);
  // chamfered arris around every unit
  float bw = clamp(sz.y * 0.04, 0.01, 0.02);
  vec2 bev = sign(l - 0.5) * clamp(1.0 - e / bw, 0.0, 1.0) * 0.6;
  gN = ((d.gb - 0.5) * 0.8 + (vec2(h1, h2) - 0.5) * 0.02 + bev) * lod;
  gH = mix(0.5, d.a * (1.0 - joint) * (0.9 + h1 * 0.15), lod);
}

const vec2 gSport[${SPORT.length}] = vec2[${SPORT.length}](${SPORT.map((s) => v2(s.hl, s.hw)).join(', ')});
const vec4 gCourtA[${COURT_COLOURS.length}] = vec4[${COURT_COLOURS.length}](${COURT_COLOURS.map((c) => `vec4(${v3(c.play)}, ${(c.wear ?? 1).toFixed(2)})`).join(', ')});
const vec3 gCourtB[${COURT_COLOURS.length}] = vec3[${COURT_COLOURS.length}](${COURT_COLOURS.map((c) => v3(c.out)).join(', ')});
const vec3 gCourtK[${COURT_COLOURS.length}] = vec3[${COURT_COLOURS.length}](${COURT_COLOURS.map((c) => v3(c.key)).join(', ')});
float gBell(float x) { return exp(-x * x); }
// Distance to the outline of a box and to a segment along each axis.
float gBox(vec2 a, vec2 h) { vec2 d = a - h; return abs(max(d.x, d.y)); }
float gSegX(vec2 a, float y, float x0, float x1) { return length(vec2(max(max(x0 - a.x, a.x - x1), 0.0), a.y - y)); }
float gSegY(vec2 a, float x, float y1) { return length(vec2(a.x - x, max(a.y - y1, 0.0))); }

/** Overlapping beams of the masts beside an enclosure, falling off at its edge. */
float gFlood(vec2 p, vec2 ext) {
  float mu = ext.x > 14.1 ? abs(p.x) - ext.x * 0.5 : p.x;
  vec2 o = vec2(mu / 11.0, (abs(p.y) - ext.y * 0.5) / 10.0);
  vec2 rim = ext - abs(p);
  return (0.55 + 0.6 * exp(-dot(o, o))) * mix(0.6, 1.0, smoothstep(0.0, 3.0, min(rim.x, rim.y)));
}

/** Bowling green: unmarked close turf inside a dark ditch and a pale paved surround. */
void gGreen(int pal, vec2 p, vec4 mac) {
  vec2 ext = ${v2(GREEN.hl, GREEN.hw)};
  vec4 bank = vec4(${GREEN.bank.map((b) => b.toFixed(2)).join(', ')});
  vec4 r = vec4(p.x + ext.x, ext.x - p.x, p.y + ext.y, ext.y - p.y) - bank;
  float in0 = min(min(r.x, r.y), min(r.z, r.w)); // metres inside the surround
  float f = max(length(abs(gDx) + abs(gDy)), 1e-3), ditch = ${GREEN.ditch.toFixed(2)};
  vec4 g = gTapG(p, 1.3, 1.0), mid = gTapG(p + 31.0, 13.0, 0.0);
  if (in0 < 0.0) {
    vec4 d = gTapG(p, 3.0, 4.0);
    float along = min(r.x, r.y) < min(r.z, r.w) ? p.y : p.x, j = abs(fract(along / 2.4 + 0.5) - 0.5) * 2.4;
    float joint = gLine(j, 0.006, f) * (1.0 - smoothstep(0.05, 0.2, f));
    gFloodL *= 0.4;
    gAlb = gCourtB[pal] * mix(1.0, d.r * 2.0, 0.7) * (0.88 + 0.24 * mac.r) * (1.0 - 0.4 * joint);
    gAlb = mix(gAlb, gAlb * vec3(0.7, 0.7, 0.62), smoothstep(0.6, 0.85, mid.a) * 0.5);
    gRough = 0.85; gN = (d.gb - 0.5) * 0.4; gH = d.a;
    return;
  }
  // rolls of carpet laid across the green, each a shade apart
  float roll = gHash(vec2(floor(p.y / 4.0), 7.0));
  vec3 c = gCourtA[pal].rgb * (0.97 + 0.06 * roll) * mix(1.0, g.r * 2.0, 0.35) * (0.94 + 0.12 * mac.r) * (0.95 + 0.1 * mid.g);
  c = mix(c, c * vec3(1.12, 1.08, 1.0), smoothstep(0.62, 0.85, mid.b) * 0.5);
  c *= 0.75 + 0.25 * smoothstep(ditch, ditch + 0.8, in0);
  float dw = max(ditch, f * 0.6);
  float inD = (1.0 - smoothstep(dw - f * 0.5, dw + f * 0.5, in0)) * min(1.0, ditch * 1.5 / dw);
  gAlb = mix(c, gCourtK[pal] * mix(1.0, g.r * 2.0, 0.6), inD);
  gRough = 0.95; gN = (g.gb - 0.5) * 0.3; gH = g.a * 0.5 + 0.3; gFloodL *= 0.9; gSheen = 0.35;
}

/** Acrylic sports court with its markings, scuffed play areas and grime along the fence. */
void gCourt(int st, vec2 p, vec4 mac) {
  int pal = st % ${LIT};
  gFloodL = st >= ${LIT} ? gFlood(p, vec2(vGA.b, vGCol.x) * 63.75) : 0.0;
  float code = floor(vGCol.y + 0.5);
  int sport = int(mod(code, 8.0));
  if (sport == ${BOWLS}) { gGreen(pal, p, mac); return; }
  vec2 cnt = vec2(floor(mod(code, 256.0) / 64.0), floor(mod(code, 64.0) / 8.0));
  vec2 cell = vec2(floor(code / 65536.0) * 0.5, floor(mod(code, 65536.0) / 256.0) * 0.25);
  float k = vGA.r, seed = vGA.g * 97.0;
  vec2 ext = vec2(vGA.b, vGCol.x) * 63.75;
  vec2 idx = clamp(floor(p / cell + cnt * 0.5), vec2(0.0), cnt - 1.0);
  vec2 q = (p - (idx - (cnt - 1.0) * 0.5) * cell) / k, a = abs(q), H = gSport[sport];
  vec2 fw = (abs(gDx) + abs(gDy)) / k;
  float f = max(length(fw), 1e-3);
  float d = gBox(a, H), wear, key = 0.0, lw = 0.03;
  vec2 e = vec2(H.x - a.x, a.y); // in from the end line
  if (sport == 0) {
    d = min(d, gSegX(a, 4.115, 0.0, H.x));
    d = min(d, gSegY(a, 6.4, 4.115));
    d = min(d, gSegX(a, 0.0, 0.0, 6.4));
    d = min(d, gSegX(a, 0.0, H.x - 0.15, H.x));
    wear = gBell((e.x + 0.4) / 1.8) * (1.0 - smoothstep(2.5, 5.5, a.y)) + 0.35 * gBell((e.x - 5.0) / 2.0) * (1.0 - smoothstep(1.0, 4.0, a.y));
  } else if (sport == 1) {
    d = min(d, gSegY(a, 0.0, H.y));
    d = min(d, abs(length(a) - 1.8));
    vec2 kb = vec2(e.x - 5.8, e.y - 2.45);
    d = min(d, abs(max(max(kb.x, kb.y), -e.x)));
    d = min(d, abs(length(e - vec2(5.8, 0.0)) - 1.8));
    d = min(d, e.x < 2.99 ? gSegX(e, 6.6, 0.0, 2.99) : abs(length(e - vec2(1.575, 0.0)) - 6.75));
    key = 1.0 - smoothstep(-f, f, max(max(kb.x, kb.y), -e.x));
    wear = exp(-length((e - vec2(3.5, 0.0)) / vec2(3.5, 3.0))) + 0.4 * exp(-length(a) / 2.5);
  } else if (sport == 2) {
    lw = 0.045;
    d = min(d, gSegY(a, 0.0, H.y));
    d = min(d, abs(length(a) - 3.0));
    d = min(d, max(abs(length(vec2(e.x, max(e.y - 1.58, 0.0))) - 6.0), -e.x));
    wear = exp(-length((e - vec2(2.0, 0.0)) / vec2(4.0, 4.0)));
  } else if (sport == 3) {
    d = min(d, gSegY(a, 3.0, H.y));
    wear = 0.7 * exp(-length((a - vec2(4.5, 0.0)) / vec2(4.0, 3.5)));
  } else if (sport == 5) {
    // netball thirds and shooting circles over a futsal outline
    lw = 0.04;
    d = min(d, gSegY(a, H.x / 3.0, H.y));
    d = min(d, abs(length(a) - 1.2));
    d = min(d, max(abs(length(e) - 6.0), -e.x));
    d = min(d, gSegX(a, 7.6, 0.0, H.x));
    wear = 0.45 + 0.4 * exp(-length((e - vec2(3.0, 0.0)) / vec2(5.0, 5.0)));
  } else {
    lw = 0.025;
    d = min(d, gSegX(a, 2.59, 0.0, H.x));
    d = min(d, gSegY(a, 1.98, H.y));
    d = min(d, gSegY(a, 5.94, H.y));
    d = min(d, gSegX(a, 0.0, 1.98, H.x));
    wear = 0.7 * exp(-length((a - vec2(3.8, 0.0)) / vec2(2.5, 2.2)));
  }
  vec2 w = p + seed;
  vec4 g = gTapG(w, 2.4, 8.0), mid = gTapG(w, 17.0, 0.0);
  vec2 inside = a - H;
  float in0 = 1.0 - smoothstep(-f, f, max(inside.x, inside.y));
  vec3 A = gCourtA[pal].rgb, B = gCourtB[pal];
  float age = gCourtA[pal].a;
  vec3 c = mix(mix(B, A, in0), gCourtK[pal], key);
  // each court was coated on its own day; roller passes leave faint bands
  c *= 0.95 + 0.1 * gHash(idx + seed);
  float band = gHash(vec2(floor(p.y / 1.8), seed));
  c *= 1.0 + (band - 0.5) * 0.07 * (1.0 - smoothstep(0.3, 1.2, fw.y));
  c *= mix(1.0, g.r * 2.0, 0.45) * (0.9 + 0.2 * mac.r) * (0.93 + 0.14 * mid.g);
  if (age > 1.0) {
    // sand-dressed turf: pale drifts of infill and darker scuffs
    vec4 fine = gTapG(w + 11.0, 7.0, 0.0), grit = gTapG(w + 5.0, 4.5, 1.0);
    float drift = smoothstep(0.35, 0.8, mid.r * 0.45 + fine.g * 0.35 + grit.r * 0.2) * (age - 1.0);
    c = mix(c, c * vec3(1.4, 1.32, 1.22), clamp(drift, 0.0, 1.0)) * mix(1.0, grit.r * 2.0, 0.4 * (age - 1.0));
    c *= 1.0 - 0.15 * (age - 1.0) * smoothstep(0.5, 0.85, fine.b);
  }
  wear = clamp(wear * (0.55 + 0.9 * mid.b), 0.0, 1.0);
  // sun-faded and scuffed where play concentrates
  c = mix(c, mix(c, vec3(dot(c, vec3(0.333))), 0.35) * 1.3 + vec3(0.012, 0.01, 0.006), wear * 0.6);
  // damp patches where water stands after rain
  float damp = smoothstep(0.68, 0.85, mid.a * 0.7 + mac.a * 0.4);
  c *= 1.0 - damp * 0.14;
  vec2 rim = ext - abs(p);
  float edge = min(rim.x, rim.y);
  float grime = 1.0 - smoothstep(0.0, 0.8 + 1.4 * mid.r, edge);
  c = mix(c, c * vec3(0.62, 0.6, 0.52), grime * 0.7);
  float rough = 0.78 + (mid.g - 0.5) * 0.16 - wear * 0.12 - damp * 0.1 + (g.a - 0.5) * 0.15;
#ifdef G_RICH
  if (f < 0.08) {
    // hairline cracks in the older coating
    float cr = abs(gTapG(w, 9.0, 0.0).r - 0.5);
    float crack = gLine(cr * 3.0, 0.004, f * 0.5) * smoothstep(0.55, 0.7, mac.b) * (1.0 - smoothstep(0.03, 0.08, f));
    c *= 1.0 - crack * 0.5;
  }
#endif
  // painted lines keep their share of each pixel at a distance
  float fe = max(f * 0.7, 1e-3), hw = max(lw, fe * 0.5);
  float line = (1.0 - smoothstep(hw - fe * 0.5, hw + fe * 0.5, d)) * min(1.0, lw * 2.6 / fe + 0.12);
  line *= 0.92 - wear * 0.3 * mid.r;
  if (sport == 5) line *= 0.6;
  gAlb = mix(c, vec3(0.5, 0.5, 0.48) * mix(1.0, g.r * 2.0, 0.3), line);
  gRough = mix(rough, 0.65, line);
  gN = (g.gb - 0.5) * 0.35; gH = g.a * 0.6 + 0.2; gSheen = age > 1.0 ? 0.5 : 0.8;
}

/** Weathered decking: boards along u, each with its own silvering, grain and butt joints. */
void gBoards(vec2 p, vec4 mac, float aged) {
  vec2 fw = abs(gDx) + abs(gDy);
  float W = 0.145, row = floor(p.y / W);
  float len = 2.4 + floor(gHash(vec2(row, 1.3)) * 3.0) * 0.6;
  float x = (p.x + gHash(vec2(row, 9.1)) * len) / len;
  vec2 id = vec2(floor(x), row);
  float h1 = gHash(id), h2 = gHash(id + 17.3);
  float lod = clamp(1.5 - fw.y / W * 1.6, 0.0, 1.0);
  vec4 d = gTapG(vec2(p.x * 0.5, p.y) + vec2(h1, h2) * 3.0, 1.6, 7.0);
  float lv = fract(p.y / W), lu = fract(x) * len;
  float gap = max(gLine(min(lv, 1.0 - lv) * W, 0.005, fw.y), gLine(min(lu, len - lu), 0.004, fw.x)) * lod;
  float silver = clamp(aged + (h1 - 0.5) * 0.7 + (mac.r - 0.5) * 0.8, 0.0, 1.0);
  vec3 warmc = vec3(0.14, 0.088, 0.058), greyc = vec3(0.15, 0.14, 0.13);
  vec3 c = mix(warmc, greyc, silver) * (0.72 + 0.55 * mix(0.5, h2, lod));
  float damp = smoothstep(0.55, 0.9, mac.a * 0.7 + mac.g * 0.45);
  c *= mix(1.0, d.r * 2.0, 1.3) * (0.85 + 0.3 * mac.g) * (1.0 - damp * 0.3);
  gAlb = mix(c, c * 0.18, gap);
  gRough = 0.82 - damp * 0.15 + (h1 - 0.5) * 0.1;
  gGloss = 0.12 + damp * 0.2;
  gN = (d.gb - 0.5) * 1.2 + vec2(0.0, (lv - 0.5) * 0.25 * lod);
  gH = d.a * (1.0 - gap);
}
`;

const FRAG_SURF = /* glsl */`
gAlb = vGA.rgb; gRough = vGA.a; gH = 0.5; gGloss = 0.0; gN = vec2(0.0); gLight = vGCol.y; gLed = 0.0; gFloodL = 0.0; gSheen = 1.0;
float gAO = vGCol.x, gPor = 0.5;
gDx = dFdx(vGUv.xy); gDy = dFdy(vGUv.xy);
gWx = dFdx(vGW); gWy = dFdy(vGW);
{
  int id = int(vGUv.z + 0.5), st = int(vGCol.w + 0.5);
  vec2 p = vGUv.xy;
  bool wetF = mod(vGCol.z, 2.0) > 0.5;
  if (vGCol.z > 1.5) {
    // one separate pool of warm light under the nearest lit post or handrail downlight
    float code = floor(vGCol.y + 0.5), q = floor(code / 4.0 + 0.01), level = code - q * 4.0;
    float du = p.x - (q - 64.0) * 0.25, dv = p.y;
    float far = clamp(length(abs(gDx) + abs(gDy)) / 2.0, 0.0, 1.0);
    float fade = 1.0 - smoothstep(6.0, 12.0, dv);
    float r2 = du * du + (dv - 0.9) * (dv - 0.9);
    float pool = q > 0.0 ? (exp(-r2 / 1.5) * 2.4 + exp(-r2 / 4.5) * 0.4) * (1.0 - smoothstep(1.8, 2.5, abs(du))) : 0.0;
    // distant paving and step treads (levels 1 and 2 without a pool) keep an even, dimmer wash
    float even = q > 0.0 ? 0.0 : level > 1.5 ? 0.3 : level * 0.2;
    gLight = q > 0.0 ? mix(pool, 0.2 * exp(-dv * dv / 6.0), far) * level / 3.0 : even * fade;
    if (id == 19 && st >= 64) st -= 64;
    else if (id == 19 && st > 0) { p = gToFrame(st - 1); st = int(gPrec[st - 1] + 0.5); }
    else if (id == 19) { p = vGW.xz; gDx = gWx.xz; gDy = gWy.xz; }
    else if (id == 7) { p = p.yx; gDx = gDx.yx; gDy = gDy.yx; }
    else if (id == 20 || id == 0) { p = vGW.xz; gDx = gWx.xz; gDy = gWy.xz; }
  }
  vec2 mp = id == 0 || id == 19 || id == 20 || id == 25 || vGCol.z > 1.5 ? vGW.xz : p;
  vec4 mac = gTap((mp + vec2(mp.y * 0.37, -mp.x * 0.37)) * 0.0173, 0.0);
  if (id == 0) {
    vec2 tc = floor((vGW.xz + 0.001) / ${TILE_SIZE}.0);
    vec2 sl = mod(tc, ${NEAR_SLOTS}.0);
    vec2 own = gSlot[int(sl.y * ${NEAR_SLOTS}.0 + sl.x)];
    vec4 sp = own == tc ? textureLod(gNear, vGW.xz / ${TILE_SIZE * NEAR_SLOTS}.0, 0.0) : textureLod(gFar, (vGW.xz - gFarXf.xy) * gFarXf.zw, 0.0);
    float tone = sp.b;
    float ew = sp.g;
    gAO *= sp.a;
    float fp = length(abs(gWx.xz) + abs(gWy.xz));
    if (st > 0) {
      // surveyed corridor: clean, built edges between lawn and paving up close, softer from afar
      float aa = clamp(fp * 0.35, 0.04, 0.45);
      float gw = smoothstep(0.5 - aa, 0.5 + aa, sp.r);
      if (tone < 0.25) {
        vec4 d = gTapG(p, 3.0, 8.0);
        gAlb = vec3(0.09) * mix(1.0, d.r * 2.0, 0.9); gRough = 0.9; gH = d.a; gN = (d.gb - 0.5) * 0.6; gGloss = 0.1;
      } else if (gw < 1.0) {
        gPave(int(gPrec[st - 1] + 0.5), p, mac);
        gAlb *= mix(vec3(1.0), vec3(0.62, 0.6, 0.55), clamp(smoothstep(0.05, 0.4, sp.r) + (1.0 - sp.a) * 1.5, 0.0, 1.0) * (0.6 + 0.5 * mac.g));
      }
      if (gw > 0.0) {
        bool bed = ew > 0.5;
        vec4 d = bed ? gSoft(p, 2.0, 13.0, mac) : gSoft(p, 2.2, 1.0, mac);
        vec3 soft = bed ? vec3(0.045, 0.06, 0.022) * d.r * 2.0 * (0.75 + 0.5 * mac.g) : gPadang(gLawn(mac, d), fp, mac);
        soft = mix(soft, vec3(0.11, 0.1, 0.055) * d.r * 2.0, (1.0 - smoothstep(0.55, 1.0, sp.r + (mac.b - 0.5) * 0.3)) * 0.4);
        gAlb = mix(gAlb, soft, gw); gN = mix(gN, (d.gb - 0.5) * 1.5, gw); gRough = mix(gRough, 0.95, gw); gH = mix(gH, d.a, gw);
        gGloss *= 1.0 - gw; gPor = mix(0.4, 0.9, gw);
      } else gPor = 0.4;
    } else {
      // built districts get crisp edges between lawn and paving
      float crisp = 1.0 - smoothstep(0.15, 0.6, ew);
      float aa = mix(0.17, clamp(fp * 0.35, 0.05, 0.4), crisp);
      float gw = smoothstep(0.45 - aa, 0.45 + aa, sp.r + (mac.g - 0.5) * 0.3 * (1.0 - crisp) * (1.0 - abs(sp.r * 2.0 - 1.0)));
      vec4 d = vec4(0.5);
      if (gw < 1.0) {
        if (tone < 0.28 || ew > 0.4) {
          d = gSoft(p, ew > 0.4 ? 2.5 : 2.4, ew > 0.4 ? 9.0 : 8.0, mac);
          vec3 hard = mix(vec3(0.09), vec3(0.19, 0.183, 0.17), smoothstep(0.1, 0.45, tone));
          gAlb = mix(hard, mix(vec3(0.13, 0.1, 0.068), vec3(0.1, 0.1, 0.06), smoothstep(0.4, 0.7, mac.a)), ew) * mix(1.0, d.r * 2.0, 0.85) * (0.9 + 0.2 * mac.r);
          gN = (d.gb - 0.5) * 0.9; gRough = 0.9; gH = d.a;
        } else {
          vec2 dir; int s = gDistrict(vGW.xz, dir);
          if (tone < 0.42) s = PV_CONC;
          mat2 R = mat2(dir.x, -dir.y, dir.y, dir.x);
          gDx = R * gWx.xz; gDy = R * gWy.xz;
          gPave(s, R * vGW.xz, mac);
          gAlb *= mix(vec3(1.0), vec3(0.62, 0.6, 0.55), clamp(smoothstep(0.05, 0.4, sp.r) + (1.0 - sp.a) * 1.2, 0.0, 1.0) * (0.6 + 0.5 * mac.g));
        }
      }
      gPor = 0.45;
      if (gw > 0.0) {
        bool dirt = ew > 0.45;
        d = gSoft(vGW.xz, dirt ? 2.5 : 2.2, dirt ? 9.0 : 1.0, mac);
        vec3 earth = vec3(0.105, 0.075, 0.05) * mix(1.0, d.r * 2.0, 0.85);
        vec3 soft = mix(gLawn(mac, d), earth, smoothstep(0.1, 0.9, ew + (mac.b - 0.5) * 0.4));
        soft = mix(soft, vec3(0.11, 0.1, 0.055) * d.r * 2.0, (1.0 - smoothstep(0.5, 0.95, sp.r + (mac.b - 0.5) * 0.3)) * 0.4);
        gAlb = mix(gAlb, soft, gw); gN = mix(gN, (d.gb - 0.5) * 1.5, gw); gRough = mix(gRough, 0.95, gw); gH = mix(gH, d.a, gw);
        gGloss *= 1.0 - gw; gPor = mix(0.45, 0.9, gw);
      }
    }
  } else if (id == 25) {
    // footpath: a border course and grime gathered along both edges
    float hw = float(st / 32) * 0.25, edge = hw - abs(p.y);
    gPave(st % 32, p + vec2(0.0, hw), mac);
    float f = max(length(abs(gDx) + abs(gDy)), 1e-4);
    if (hw > 0.9) {
      float b = (1.0 - smoothstep(0.2 - f, 0.2 + f, edge)) * clamp(0.3 / f, 0.0, 1.0);
      float u = fract(p.x / 0.9);
      vec3 bc = gPvB[st % 32].rgb * (0.72 + 0.12 * gHash(vec2(floor(p.x / 0.9), sign(p.y)))) * (1.0 - 0.5 * gLine(min(u, 1.0 - u) * 0.9, 0.005, f));
      gAlb = mix(gAlb, bc * (0.9 + 0.2 * mac.r), b);
    }
    float grime = (1.0 - smoothstep(0.0, 0.25 + 0.35 * mac.g, edge)) * 0.8;
    gAlb = mix(gAlb, gAlb * vec3(0.58, 0.56, 0.5), grime) * vGA.rgb;
    gRough += grime * 0.15;
    gPor = 0.4;
    gAlb = mix(gAlb, vec3(0.12, 0.118, 0.085), smoothstep(0.25, 1.5, length(abs(gWx.xz) + abs(gWy.xz))) * 0.45);
  } else if (id >= 1 && id <= 4 && vGUv.w < 0.5 && !wetF) {
    int s = id == 1 ? PV_PLAIN : id == 2 ? PV_SETTS : id == 3 ? PV_BRICK : PV_CONC;
    gPave(s, p, mac);
    gAlb *= vGA.rgb / (id == 1 ? vec3(0.23, 0.222, 0.21) : id == 2 ? vec3(0.18, 0.165, 0.145) : id == 3 ? vec3(0.19, 0.082, 0.058) : vec3(0.22, 0.212, 0.198));
    gPor = 0.4;
    gAlb = mix(gAlb, vec3(0.12, 0.118, 0.085), smoothstep(0.25, 1.5, length(abs(gWx.xz) + abs(gWy.xz))) * 0.45);
  } else if (id == 19) {
    gPave(st, p, mac); gAlb *= vGA.rgb; gPor = 0.4;
  } else if (id == 26) {
    gCourt(st, p, mac); gLight = 0.0; gAO = 1.0; gPor = 0.3;
  } else if (id == 24) {
    gAlb = vec3(0.22, 0.21, 0.19); gLed = vGCol.y; gLight = 0.0; gPor = 0.0;
  } else if (id == 20) {
    vec4 d = gSoft(p, 2.2, 1.0, mac);
    gAlb = gLawn(mac, d) * vGA.rgb; gN = (d.gb - 0.5) * 1.5; gH = d.a; gPor = 0.9;
  } else if (id == 7) {
    gBoards(p, mac, st == 1 ? 0.72 : st == 2 ? 0.05 : 0.35);
    // legacy tints were relative to the brown deck
    gAlb *= st == 2 ? vec3(0.55, 0.5, 0.48) : vGA.rgb / vec3(0.17, 0.105, 0.065) * (st == 1 ? 1.0 : 0.95);
    if (st == 2) { gRough -= 0.2; gGloss += 0.3; }
  } else {
    vec4 d = gTapG(p, vGD.y, vGD.x);
    gAlb *= mix(1.0, d.r * 2.0, vGD.w) * (0.88 + 0.24 * mac.r);
    gN = (d.gb - 0.5) * 2.0 * vGD.z;
    gH = d.a;
    gRough += (mac.g - 0.5) * 0.15;
    float px = max(length(abs(gDx) + abs(gDy)), 1e-4);
    if (id == 6) {
      gAlb = mix(gAlb, vec3(0.6), (1.0 - smoothstep(0.05, 0.05 + px, abs(p.x))) * step(0.5, fract(p.y / 4.0)) * clamp(0.1 / px, 0.0, 1.0));
    } else if (id == 14) {
      float f = fract(p.y / 0.32), q = min(px / 0.32, 0.5), row = floor(p.y / 0.32);
      float u = p.x / 1.2 + row * 0.5;
      float j = gLine(min(fract(u), 1.0 - fract(u)) * 1.2, 0.005, px);
      gAlb *= mix(1.0, (0.55 + 0.5 * smoothstep(0.0, 0.35, f)) * (0.92 + 0.16 * gHash(vec2(floor(u), row))) * (1.0 - j * 0.5), 1.0 - q * 2.0);
      gN.y += (1.0 - smoothstep(0.0, 0.12, 1.0 - f)) * 0.5 * (1.0 - q * 2.0);
    } else if (id == 10 && st > 0) {
      // random granite rubble on the river walls
      vec4 r = gTapG(p * vec2(0.8, 1.0), 2.6, 6.0);
      gAlb = vec3(0.19, 0.168, 0.14) * (st == 2 ? 0.65 : 1.05) * mix(1.0, r.r * 2.0, 1.2) * (0.8 + 0.4 * mac.r);
      gN = (r.gb - 0.5) * 2.0; gH = r.a;
    } else if (id == 12) {
      gAlb = mix(gAlb, vec3(0.085, 0.075, 0.045) * d.r * 2.0, 0.5 * smoothstep(0.6, 1.0, mac.g + mac.b * 0.25));
      gPor = 0.9;
    } else if (id == 16) gPor = 0.0;
    else if (id == 1) gGloss = 0.3;
    else if (id == 21) {
      // mulch under planted beds, greening over in patches
      gAlb = mix(gAlb, vec3(0.04, 0.065, 0.02) * d.r * 2.0, smoothstep(0.35, 0.75, mac.g) * 0.8);
      gAO *= 0.7 + 0.3 * d.a; gPor = 0.8;
    } else if (id == 22) {
      float s = abs(fract(p.y / 0.06) - 0.5) * 0.06;
      float slot = mix(gLine(s, 0.016, px), 0.5, clamp(px / 0.04 - 0.3, 0.0, 1.0));
      gAlb = mix(vec3(0.09, 0.088, 0.085), vec3(0.008), slot) * (0.7 + 0.6 * mac.r);
      gH = 1.0 - slot; gGloss = 0.1; gPor = 0.1;
    } else if (id == 23) {
      // units of 1.2 m along u
      float u = p.x / 1.2, h = gHash(vec2(floor(u), 5.0));
      float j = gLine(min(fract(u), 1.0 - fract(u)) * 1.2, 0.005, px);
      if (st == 1) { gAlb *= 0.3; gRough -= 0.25; gGloss = 0.9; } else gGloss = 0.3;
      gAlb *= (0.93 + 0.14 * h) * (1.0 - j * 0.6); gH -= j; gPor = 0.35;
    }
    float streak = 0.5;
    if (vGUv.w > 0.5 && id != 21) {
      vec4 sk = gTap(p * vec2(0.11, 0.06), 11.0);
      streak = sk.r;
      gAlb *= 0.72 + 0.56 * sk.r;
    }
    if (wetF) {
      float h0 = vGW.y - gWater;
      float h = h0 + (mac.b - 0.5) * 0.35 + (d.a - 0.5) * 0.3 + (streak - 0.5) * 0.5;
      // tide lines: a pale mineral edge over a stained band, then the damp algae belt
      float tide = 1.35 + (mac.r - 0.5) * 0.3 + (streak - 0.5) * 0.25;
      float band = 1.0 - smoothstep(tide - 0.06, tide + 0.06, h0 + (d.a - 0.5) * 0.15);
      float ring = gLine(abs(h0 + (d.a - 0.5) * 0.15 - tide), 0.05, 0.05) ;
      float grime = 1.0 - smoothstep(0.8, 2.4, h);
      float algae = 1.0 - smoothstep(0.35, 0.85, h);
      gAlb = mix(gAlb, gAlb * vec3(0.52, 0.5, 0.42), max(grime * 0.55, band * 0.9));
      gAlb *= 1.0 + ring * 0.18;
      gAlb = mix(gAlb, mix(vec3(0.035, 0.05, 0.016), vec3(0.06, 0.058, 0.028), mac.a) * (0.4 + d.r * 1.3), algae * 0.9);
      gRough = mix(gRough, 0.35, 1.0 - smoothstep(0.15, 0.6, h));
    }
    // footpaths seen from afar settle into the turf around them
    if ((id <= 5 || id == 8) && vGUv.w < 0.5 && !wetF) {
      float far = smoothstep(0.25, 1.5, length(abs(gWx.xz) + abs(gWy.xz)));
      gAlb = mix(gAlb, vec3(0.12, 0.118, 0.085), far * 0.45);
    }
  }
}
gRough = clamp(gRough, 0.05, 1.0);
diffuseColor.rgb = gAlb * mix(1.0, gAO, 0.6);
#if !defined(SR_LIT) || defined(SR_NO_SURFACE)
diffuseColor.rgb *= 1.0 - gWetU * (0.2 + 0.35 * gPor);
gRough = mix(gRough, mix(0.28, 0.6, gPor), gWetU * (gH < 0.5 ? 1.0 : 0.8));
#endif
`;

const FRAG_NRM = /* glsl */`
{
  // align the bump with the pattern axes using screen derivatives
  float det = gDx.x * gDy.y - gDy.x * gDx.y;
  vec3 off = vec3(0.0);
  if (abs(det) > 1e-12) {
    vec3 T = (gWx * gDy.y - gWy * gDx.y) / det, Bt = (gWy * gDx.x - gWx * gDy.x) / det;
    off = normalize(T + 1e-9) * gN.x + normalize(Bt + 1e-9) * gN.y;
    // keep the slope bounded
    float l = length(off); if (l > 0.8) off *= 0.8 / l;
  }
  normal = normalize(normal + (viewMatrix * vec4(off, 0.0)).xyz);
}
`;
const FRAG_EMIT = /* glsl */`
#ifdef SR_LIT
srPorosity = gPor; srSurfaceHeight = clamp(gH, 0.0, 1.0); srPuddleMask = vGUv.w > 0.5 ? 0.0 : 1.0 - step(0.85, gPor);
float gNight = max(gNightU, srNight);
#else
float gNight = gNightU;
#endif
{
  float gl = clamp(gGloss, 0.0, 1.2) * (vGUv.w > 0.5 ? 0.3 : 1.0);
  // honed promenade stone: the evening wash and dew leave a sheen that picks up nearby lights
  roughnessFactor = mix(roughnessFactor, max(0.34, roughnessFactor - 0.2 * gl), gNight);
  vec3 warmL = vec3(1.0, 0.76, 0.52);
  totalEmissiveRadiance += gAlb * warmL * gLight * gNight * G_NIGHT + vec3(1.0, 0.7, 0.4) * gLed * smoothstep(0.2, 0.7, gNight);
  totalEmissiveRadiance += gAlb * vec3(1.0, 0.95, 0.88) * gFloodL * gNight * G_FLOOD;
  if (gl > 0.05 && gNight > 0.02 && vGUv.w < 0.5) {
    // stretched reflections of the skyline around the bay, smeared along the view direction
    vec3 V = normalize(cameraPosition - vGW);
    vec3 R = reflect(-V, normalize(vec3(gN.x * 0.6, 1.0, gN.y * 0.6)));
    float fr = 0.04 + 0.96 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
    vec2 hit = vGW.xz + R.xz / max(length(R.xz), 1e-3) * 160.0;
    float cols = textureLod(gDetail, vec3(vec2(dot(hit, vec2(0.8, 0.6)), R.y * 12.0) * 0.006, 11.0), 1.0).r;
    float hue = fract(sin(floor((hit.x + hit.y) * 0.03) * 91.7) * 437.5);
    float amt = smoothstep(0.5, 0.78, cols) * (1.0 - smoothstep(0.15, 0.6, R.y));
    vec3 rc = mix(vec3(1.0, 0.72, 0.45), vec3(0.6, 0.75, 1.0), smoothstep(0.4, 0.7, hue));
    totalEmissiveRadiance += rc * amt * fr * gl * gNight * G_SHEEN * (0.6 + 0.6 * min(gLight, 1.5));
  }
}
`;const FRAG_AO = /* glsl */`
reflectedLight.indirectDiffuse *= mix(0.4, 1.0, gAO);
reflectedLight.indirectSpecular *= mix(0.4, 1.0, gAO) * gSheen;
reflectedLight.directSpecular *= gSheen;
`;

function dataTex(w: number, h: number, wrap: THREE.Wrapping) {
  const d = new Uint8Array(w * h * 4);
  for (let i = 0; i < d.length; i += 4) { d[i] = 200; d[i + 2] = 128; d[i + 3] = 255; }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = wrap; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

const detailSize = (q: Quality) => (q === 'low' || q === 'medium' ? 256 : 512);
/** Neutral stand-in while the scanned detail loads. */
function blankDetail() {
  const t = new THREE.DataArrayTexture(new Uint8Array(4 * DETAIL_LAYERS).fill(128), 1, 1, DETAIL_LAYERS);
  t.format = THREE.RGBAFormat; t.needsUpdate = true;
  return t;
}
let detailCache: THREE.DataArrayTexture | null = null;
function detailTex(q: Quality) {
  if (detailCache) return detailCache;
  const n = detailSize(q);
  const t = new THREE.DataArrayTexture(makeDetail(n), n, n, DETAIL_LAYERS);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = q === 'low' ? 1 : q === 'medium' ? 4 : 8;
  t.needsUpdate = true;
  return (detailCache = t);
}

const size = (t: THREE.DataTexture) => (t.image.data as Uint8Array).byteLength;

export class GroundMaterial {
  readonly channel: ChannelMaterial;
  readonly bytes: number;
  readonly ready: Promise<void>;
  private far: THREE.DataTexture; private near: THREE.DataTexture;
  private fx0: number; private fz0: number; private fw: number; private fh: number;
  private px: number;
  private slots: THREE.Vector2[];
  private filled = new Set<number>();
  private farUp: SplatUpload; private nearUp: SplatUpload;

  constructor(host: LayerHost) {
    const renderer = host.renderer;
    const c = host.city.data.coverage;
    this.fx0 = Math.floor(c.minX / TILE_SIZE); this.fz0 = Math.floor(c.minZ / TILE_SIZE);
    this.fw = Math.ceil(c.maxX / TILE_SIZE) - this.fx0; this.fh = Math.ceil(c.maxZ / TILE_SIZE) - this.fz0;
    this.far = dataTex(this.fw * FAR_PX, this.fh * FAR_PX, THREE.ClampToEdgeWrapping);
    this.px = nearPx(host.quality);
    this.near = dataTex(this.px * NEAR_SLOTS, this.px * NEAR_SLOTS, THREE.RepeatWrapping);
    this.slots = Array.from({ length: NEAR_SLOTS * NEAR_SLOTS }, () => new THREE.Vector2(1e5, 1e5));
    const det = renderer ? blankDetail() : detailTex(host.quality);
    this.bytes = (detailSize(host.quality) ** 2 * 4 * DETAIL_LAYERS * 4) / 3 + size(this.far) + size(this.near);
    if (renderer) { renderer.initTexture(this.far); renderer.initTexture(this.near); }
    this.farUp = new SplatUpload(this.far, renderer); this.nearUp = new SplatUpload(this.near, renderer);

    // Share the team's clock-driven uniforms under private names so adopters cannot clash.
    const shared = host.shared.uniforms;
    const u: Record<string, THREE.IUniform> = {
      gNightU: shared.rdNight, gWetU: shared.rdWet,
      gPal: { value: PAL.map((p) => new THREE.Vector4(p[0], p[1], p[2], p[3])) },
      gDet: { value: PAL.map((p) => new THREE.Vector4(p[4], p[5], p[6], p[7])) },
      gDetail: { value: det }, gFar: { value: this.far }, gNear: { value: this.near }, gSlot: { value: this.slots },
      gFarXf: { value: new THREE.Vector4(this.fx0 * TILE_SIZE, this.fz0 * TILE_SIZE, 1 / (this.fw * TILE_SIZE), 1 / (this.fh * TILE_SIZE)) },
      gWater: { value: host.city.data.waterY },
      gPvA: { value: PAV.map((p) => new THREE.Vector4(p.size[0], p.size[1], p.bond, p.vary)) },
      gPvB: { value: PAV.map((p) => new THREE.Vector4(...p.col, p.rough)) },
      gPvC: { value: PAV.map((p) => (p.band ? new THREE.Vector4(...p.band.col, p.band.wide) : new THREE.Vector4(...p.col, 0))) },
      gPvD: { value: PAV.map((p) => new THREE.Vector4(p.band?.every ?? 0, p.band?.grid ? 1 : 0, p.gloss, Math.round((p.inlay ?? 0) * 10) * 4 + (p.warm ?? 0))) },
      gPrec: { value: PRECINCTS.map((p) => p.style) },
      gFrame: { value: PRECINCTS.map((p) => new THREE.Vector4(p.ox, p.oz, p.dx, p.dz)) },
    };
    // the procedural fallback is generated only when the scanned detail is unavailable
    this.ready = renderer ? loadArray(renderer, CITY_ASSET, DETAIL_LAYERS, host.quality === 'low').then((t) => { u.gDetail.value = t ?? detailTex(host.quality); det.dispose(); }) : Promise.resolve();
    // Baked wash from integrated promenade lighting, on top of the renderer's own lights.
    const night = host.materials ? '0.4' : '0.5';
    const patch = (sh: THREE.WebGLProgramParametersWithUniforms) => {
      if (sh.fragmentShader.includes('gDetail')) return;
      Object.assign(sh.uniforms, u);
      if (host.shared.hostWet?.()) sh.uniforms.gWetU = { value: 0 };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + (host.quality === 'high' || host.quality === 'ultra' ? '#define G_RICH\n' : '') + `#define G_FLOOD 0.16\n#define G_NIGHT ${night}\n#define G_SHEEN ${host.materials ? '0.5' : '1.2'}\n` + FRAG_PARS)
        .replace('#include <roughnessmap_fragment>', FRAG_SURF + '\n#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NRM)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMIT)
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + FRAG_AO);
    };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
    m.name = 'roads-ground';
    m.onBeforeCompile = patch;
    m.customProgramCacheKey = () => 'roads-ground-7' + (host.shared.hostWet?.() ? ':w' : '');
    const adopted = host.shared.adopt(m, { wettable: 1 });
    // chain in front if the adopter replaced rather than wrapped our hook
    const after = adopted.onBeforeCompile;
    if (after !== patch) {
      const key = adopted.customProgramCacheKey.bind(adopted);
      adopted.onBeforeCompile = (sh, r) => { after.call(adopted, sh, r); patch(sh); };
      adopted.customProgramCacheKey = () => key() + '|roads-ground-7';
    }
    this.channel = { material: adopted, castShadow: false, receiveShadow: true };
  }

  put(s: Splat, tx: number, tz: number) {
    const i = tx - this.fx0, j = tz - this.fz0;
    if (i >= 0 && j >= 0 && i < this.fw && j < this.fh && !this.filled.has(j * this.fw + i)) {
      this.filled.add(j * this.fw + i);
      this.farUp.write(s.far, FAR_PX, i * FAR_PX, j * FAR_PX);
    }
    if (s.near && s.nearN === this.px) {
      const a = ((tx % NEAR_SLOTS) + NEAR_SLOTS) % NEAR_SLOTS, b = ((tz % NEAR_SLOTS) + NEAR_SLOTS) % NEAR_SLOTS;
      const slot = this.slots[b * NEAR_SLOTS + a];
      if (slot.x !== tx || slot.y !== tz) { this.nearUp.write(s.near, this.px, a * this.px, b * this.px); slot.set(tx, tz); }
    }
  }
}
