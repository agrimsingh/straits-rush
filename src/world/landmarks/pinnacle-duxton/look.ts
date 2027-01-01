// Shared-material extension for every opaque surface of the estate.
// lmU0.x selects the role; t3/t6 carry light colours, t4.x occupancy, t5.w daylight glow.
import * as THREE from 'three';
import { extendUber } from '../_kit/kit';
import { eveningCell, PL_PARS } from './guoco-light';
import { DAY_TILES, photoCell, TILE, TILES, tilePixels } from './photo';
import { ISLE, MOUND, PAD } from './skygarden';
import { CORE_LIT, CORE_W, OPEN_H, PAIR_AT, PAIR_RUN, PAIR_SLIT, SLIT, STRIP_JOG, STRIP_RUN, STUB_H, BAND_ROW, BAND_ROWS, shadedKind, BAND_H, BASE, BAYS, BRIDGES, CROWN, DECK_DEPTH, FACES, FLOOR, FRAME, gableStyle, MID, mix2, RECESS, RECESSES, RELIEF, ROWS, TOP, TOWERS, tp } from './layout';

export const ROLE = { plain: 0, facade: 1, pier: 2, gable: 3, core: 4, band: 5, crown: 6, crownGlass: 7, fascia: 8, soffit: 9, garden: 10, stripes: 11, shop: 12, wash: 13, lamp: 14, ground: 15, room: 16, ledge: 17, court: 18, green: 19, checker: 20, play: 21 } as const;

const f = (v: number) => v.toFixed(4);

// One texel per bay and storey, with its photographed state beside it. Below them, per face: bay starts and widths,
// a lookup from position to bay, then the photographed windows and the mean colour of each.
const TW = 256, CELLS = FACES.length * ROWS, LOOK = CELLS + FACES.length, BINS = 64, ATLAS = LOOK + FACES.length * 4, MEANS = ATLAS + Math.ceil(TILES / 16) * TILE, TH = MEANS + 1;
function facadeTexture() {
  const d = new Uint8Array(TW * TH * 4), px = tilePixels();
  for (let i = 0; i < TILES; i++) {
    const sum = [0, 0, 0];
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const s = ((i * TILE + y) * TILE + x) * 4, o = ((ATLAS + Math.floor(i / 16) * TILE + y) * TW + (i % 16) * TILE + x) * 4;
      d.set(px.subarray(s, s + 4), o);
      for (let c = 0; c < 3; c++) sum[c] += (px[s + c] / 255) ** 2.2;
    }
    d.set([...sum.map((v) => Math.round(255 * (v / (TILE * TILE)) ** (1 / 2.2))), 255], (MEANS * TW + i) * 4);
  }
  for (const F of FACES) {
    for (let k = 0; k < BAYS; k++) {
      const w = Math.round((F.piers[k + 1] - F.piers[k]) * 1000), s = Math.round(F.piers[k] * 1000);
      d.set([w >> 8, w & 255, s >> 8, s & 255], ((CELLS + F.id) * TW + k) * 4);
      for (let r = 0; r < ROWS; r++) d.set([Math.round(F.right[r][k] * 100), Math.round(F.left[r][k + 1] * 100), shadedKind(F.kind[r][k], r), r >= BAND_ROW && r < BAND_ROW + BAND_ROWS ? k % 2 : F.seed[r][k]], ((F.id * ROWS + r) * TW + k) * 4);
      for (let r = 0; r < ROWS; r++) { const col = F.flip ? BAYS - 1 - k : k; const c = photoCell(F.id, r, col, F.seed[r][k]); d.set(eveningCell(F.id, r, col, c, DAY_TILES), ((F.id * ROWS + r) * TW + 16 + k) * 4); }
    }
    for (let i = 0; i < BINS; i++) {
      const x = ((i + 0.5) / BINS) * F.t.L;
      let k = 0;
      while (k < BAYS - 1 && F.piers[k + 1] < x) k++;
      d.set([k, 0, 0, 255], ((LOOK + F.id * 4) * TW + i) * 4);
    }
  }
  const t = new THREE.DataTexture(d, TW, TH, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

const lin = (hex: number) => { const c = new THREE.Color(hex); return `vec3(${f(c.r)}, ${f(c.g)}, ${f(c.b)})`; };
const v4 = (a: readonly number[]) => `vec4(${a.map(f).join(', ')})`;
const N_F = FACES.length, N_R = RELIEF.length;
/** Origin (left end) and outward normal of each face. */
const faceFrames = FACES.map((F) => { const o = tp(F.t, (-F.side * F.t.L) / 2, (F.side * F.t.W) / 2); return v4([o[0], o[1], F.side * Math.sin(F.t.rot), F.side * Math.cos(F.t.rot)]); });

/** Boxes standing in for the bridges when casting their shadows. */
const boxes = BRIDGES.map((br) => {
  const dx = br.b[0] - br.a[0], dz = br.b[1] - br.a[1], l = Math.hypot(dx, dz), c = dx / l, s = -dz / l;
  const pts = br.edges.flat(), o = br.bend ? br.bend(0.5) : [0, 0], m = mix2(br.a, br.b, 0.5);
  const across = pts.map((p) => (p[0] - m[0]) * s + (p[1] - m[1]) * c);
  const lo = Math.min(...across), hi = Math.max(...across), mid = (lo + hi) / 2;
  return [m[0] + s * mid + o[0], m[1] + c * mid + o[1], c, s, l / 2 + 0.5, (hi - lo) / 2 - 1.5];
});

const PARS = PL_PARS + /* glsl */`
uniform sampler2D uPdFace;
const float PD_F = ${f(FLOOR)}, PD_TOP = ${f(TOP)}, PD_MID = ${f(MID)}, PD_BASE = ${f(BASE)}, PD_BAND = ${f(BAND_H)};
float pdLine(float d, float h, float px) { float e = max(h, px * 0.5); return clamp(0.5 - (abs(d) - e) / max(px, 1e-4), 0.0, 1.0) * (h / e); }
float pdGrid(float x, float period, float h, float px) { return mix(pdLine((fract(x / period + 0.5) - 0.5) * period, h, px), min(1.0, 2.0 * h / period), smoothstep(0.3, 0.8, px / period)); }
float pdIn(float x, float a, float b, float px) { return clamp(min(x - a, b - x) / max(px, 1e-4) + 0.5, 0.0, 1.0); }
vec4 pdCell(int face, int bay, int row) { return texelFetch(uPdFace, ivec2(clamp(bay, 0, ${BAYS - 1}), face * ${ROWS} + clamp(row, 0, ${ROWS - 1})), 0) * 255.0; }
vec4 pdPhoto(int face, int bay, int row) { return texelFetch(uPdFace, ivec2(16 + clamp(bay, 0, ${BAYS - 1}), face * ${ROWS} + clamp(row, 0, ${ROWS - 1})), 0); }
vec3 pdTex(ivec2 p) { return pow(texelFetch(uPdFace, p, 0).rgb, vec3(2.2)); }
vec3 pdMean(int i) { return pdTex(ivec2(i, ${MEANS})); }
// One photographed window; blur eases toward its mean colour.
vec3 pdTile(int i, vec2 uv, float blur) {
  vec3 m = pdMean(i);
  if (blur >= 1.0) return m;
  ivec2 o = ivec2((i % 16) * ${TILE}, ${ATLAS} + (i / 16) * ${TILE});
  vec2 p = clamp(uv * ${TILE}.0 - 0.5, 0.0, ${TILE - 1}.0);
  ivec2 a = ivec2(floor(p)), b = min(a + 1, ivec2(${TILE - 1}));
  vec2 w = p - vec2(a);
  vec3 c = mix(mix(pdTex(o + a), pdTex(o + ivec2(b.x, a.y)), w.x), mix(pdTex(o + ivec2(a.x, b.y)), pdTex(o + b), w.x), w.y);
  return mix(c, m, blur);
}
const vec4 PD_FACE[${N_F}] = vec4[${N_F}](${faceFrames.join(', ')});
const float PD_LEN[${N_F}] = float[${N_F}](${FACES.map((F) => f(F.t.L)).join(', ')});
// Per cell kind: glass depth, sill, head, jamb; then the lower and upper members.
const vec4 PD_REL[${N_R}] = vec4[${N_R}](${RELIEF.map((r) => v4([r.glass, r.sill, r.head, r.jamb])).join(', ')});
const vec4 PD_LO[${N_R}] = vec4[${N_R}](${RELIEF.map((r) => v4(r.lo)).join(', ')});
const vec4 PD_HI[${N_R}] = vec4[${N_R}](${RELIEF.map((r) => v4(r.hi)).join(', ')});
const float PD_NIGHT = 0.018;
const float PD_REC = ${f(RECESS)};
const vec3 PD_WHITE = ${lin(0xdcdfe2)};
const vec3 PD_GREYM = ${lin(0x80848a)};
const float PD_OPEN = ${f(OPEN_H)}, PD_STUB = ${f(STUB_H)};
// Carried from the surface code to the lighting hook.
float pdSun = 1.0, pdFill = 1.0, pdCool = 0.0;

float pdU16(vec2 c) { return (floor(c.x + 0.5) * 256.0 + floor(c.y + 0.5)) / 1000.0; }
// Start and width of a bay.
vec2 pdBay(int face, int bay) { vec4 w = texelFetch(uPdFace, ivec2(bay, ${CELLS} + face), 0) * 255.0; return vec2(pdU16(w.ba), pdU16(w.rg)); }
int pdFind(int face, float X) {
  int i = clamp(int(X / PD_LEN[face] * ${BINS}.0), 0, ${BINS - 1});
  int k = int(texelFetch(uPdFace, ivec2(i % 16, ${LOOK} + face * 4 + i / 16), 0).r * 255.0 + 0.5);
  vec2 b = pdBay(face, k);
  if (X < b.x) k = max(k - 1, 0); else if (X > b.x + b.y) k = min(k + 1, ${BAYS - 1});
  return k;
}
vec3 pdSunDir() {
#ifdef SR_LIT
  if (srBound) return srLightDir;
#endif
#if NUM_DIR_LIGHTS > 0
  return inverseTransformDirection(directionalLights[0].direction, viewMatrix);
#else
  return normalize(vec3(0.4, 0.8, 0.3));
#endif
}
// 1 when the ray from p along s passes through the box.
float pdHit(vec3 p, vec3 inv, vec3 a, vec3 b) {
  vec3 t0 = (a - p) * inv, t1 = (b - p) * inv;
  vec3 lo = min(t0, t1), hi = max(t0, t1);
  float n = max(max(lo.x, lo.y), max(lo.z, 0.0)), m = min(min(hi.x, hi.y), hi.z);
  return m > n ? 1.0 : 0.0;
}
// ---------- large masses ----------
// Towers: centre and axis; half extents and crown extent across.
const vec4 PD_TW[7] = vec4[7](${TOWERS.map((t) => v4([t.x, t.z, Math.cos(t.rot), Math.sin(t.rot)])).join(', ')});
const vec4 PD_TX[7] = vec4[7](${TOWERS.map((t) => v4([t.L / 2, t.W / 2, t.c0, t.c1])).join(', ')});
// Half width and depth of the gable recesses at each end.
const vec4 PD_TG[7] = vec4[7](${TOWERS.map((t) => v4([...RECESSES[gableStyle(t, -1)], ...RECESSES[gableStyle(t, 1)]])).join(', ')});
// Bridges as boxes: centre and axis; half extents.
const vec4 PD_BR[8] = vec4[8](${boxes.map((o) => v4(o.slice(0, 4))).join(', ')});
const vec2 PD_BX[8] = vec2[8](${boxes.map((o) => `vec2(${f(o[4])}, ${f(o[5])})`).join(', ')});
const float PD_DD = ${f(DECK_DEPTH)};
vec3 pdFillC = vec3(1.0);
float pdSpec = 1.0, pdDirK = 1.0, pdGrey = 0.0;

vec2 pdLoc(vec4 F, vec2 p) { vec2 d = p - F.xy; return vec2(d.x * F.z - d.y * F.w, d.x * F.w + d.y * F.z); }
vec2 pdDir(vec4 F, vec2 d) { return vec2(d.x * F.z - d.y * F.w, d.x * F.w + d.y * F.z); }
vec3 pdInv(vec3 d) { return 1.0 / (d + vec3(equal(d, vec3(0.0))) * 1e-4); }
// Soft coverage of a box along a ray.
float pdBox(vec3 p, vec3 inv, vec3 a, vec3 b, float soft) {
  vec3 t0 = (a - p) * inv, t1 = (b - p) * inv;
  vec3 lo = min(t0, t1), hi = max(t0, t1);
  float n = max(max(lo.x, lo.y), max(lo.z, 0.0)), m = min(min(hi.x, hi.y), hi.z);
  return clamp((m - n) / soft, 0.0, 1.0);
}
// Sun reaching p past the towers and bridges.
float pdMassSun(vec3 p, vec3 S, int own) {
  float sh = 0.0;
  for (int i = 0; i < 7; i++) {
    vec4 F = PD_TW[i], X = PD_TX[i];
    vec2 q = pdLoc(F, p.xz), d = pdDir(F, S.xz);
    vec3 o = vec3(q.x, p.y, q.y), inv = pdInv(vec3(d.x, S.y, d.y));
    if (i != own) sh = max(sh, pdBox(o, inv, vec3(-X.x + 0.6, 0.0, -X.y + 0.6), vec3(X.x - 0.6, PD_TOP - 0.3, X.y - 0.6), 1.5));
    sh = max(sh, pdBox(o, inv, vec3(-X.x + 2.0, PD_TOP, X.z + 1.2), vec3(X.x - 2.0, PD_TOP + ${f(CROWN - 1)}, X.w - 1.2), 1.0));
    if (i == 2) sh = max(sh, pdBox(o, inv, vec3(-9.0, PD_TOP + 6.8, -X.y + 1.2), vec3(X.x - 2.0, PD_TOP + 11.7, X.y - 1.2), 1.0));
    if (sh >= 1.0) return 0.0;
  }
  for (int i = 0; i < 8; i++) {
    vec4 F = PD_BR[i]; vec2 X = PD_BX[i];
    vec2 q = pdLoc(F, p.xz), d = pdDir(F, S.xz);
    vec3 o = vec3(q.x, p.y, q.y), inv = pdInv(vec3(d.x, S.y, d.y));
    sh = max(sh, pdBox(o, inv, vec3(-X.x, PD_MID - PD_DD + 0.3, -X.y), vec3(X.x, PD_MID - 0.3, X.y), 0.8));
    sh = max(sh, pdBox(o, inv, vec3(-X.x, PD_TOP - PD_DD + 0.3, -X.y), vec3(X.x, PD_TOP - 0.3, X.y), 0.8));
  }
  return 1.0 - sh;
}
// Share of the sky left open by neighbouring towers and the deck overhead.
float pdMassSky(vec3 p, vec3 N, int own) {
  float vis = 1.0;
  for (int i = 0; i < 7; i++) {
    if (i == own) continue;
    vec4 F = PD_TW[i], X = PD_TX[i];
    vec2 q = pdLoc(F, p.xz);
    vec2 c = clamp(q, -X.xy, X.xy) - q;
    float dist = length(c);
    if (dist > 60.0) continue;
    vec2 n = pdDir(F, N.xz);
    float face = abs(N.y) > 0.7 ? 0.5 : clamp(dot(c / max(dist, 0.01), n) * 0.8 + 0.3, 0.0, 1.0);
    float k = 1.0 - smoothstep(0.0, 45.0, dist);
    k *= 1.0 - smoothstep(PD_TOP - 30.0, PD_TOP + 12.0, p.y);
    vis *= 1.0 - 0.7 * k * face;
  }
  // Under a deck.
  float ceilY = p.y < PD_MID - PD_DD + 0.2 ? PD_MID - PD_DD : p.y < PD_TOP - PD_DD + 0.2 ? PD_TOP - PD_DD : -1.0;
  if (ceilY > 0.0 && N.y > -0.7) {
    float gap = max(ceilY - p.y, 0.0);
    for (int i = 0; i < 8; i++) {
      vec2 e = abs(pdLoc(PD_BR[i], p.xz)) - PD_BX[i] - vec2(3.0, 1.5);
      float inside = 1.0 - smoothstep(-3.0, 4.0, max(e.x, e.y));
      vis *= 1.0 - 0.6 * inside * exp(-gap / 16.0);
    }
  }
  return vis;
}
// Shadow cast by the members and piers of one cell on point p (bay coordinates, y above that cell's floor).
float pdCellShadow(vec3 p, vec3 inv, vec4 C, float W, bool upper) {
  int k = int(C.b + 0.5);
  if (k == 0) return 0.0;
  float x0 = C.r / 100.0, x1 = W - C.g / 100.0;
  vec4 R = PD_REL[k], A = PD_LO[k], B = PD_HI[k];
  float back = -PD_REC - 0.1;
  float s = pdHit(p, inv, vec3(-3.0, 0.0, back), vec3(x0, PD_F, 0.0)) + pdHit(p, inv, vec3(x1, 0.0, back), vec3(W + 3.0, PD_F, 0.0));
  if (A.y > A.x) s += pdHit(p, inv, vec3(x0 - A.w, A.x, back), vec3(x1 + A.w, A.y, A.z));
  if (k == 2) s += 0.45 * pdHit(p, inv, vec3(x0 - A.w, 0.3, A.z - 0.08), vec3(x1 + A.w, 1.35, A.z - 0.04));
  if (k == 3) s += pdHit(p, inv, vec3(x0 - A.w, A.x, back), vec3(x1 + A.w, B.y, R.x - 0.05));
  if (!upper && B.y > B.x) s += pdHit(p, inv, vec3(x0 - B.w, B.x, back), vec3(x1 + B.w, B.y, B.z));
  if (R.w > 0.0) s += pdHit(p, inv, vec3(x0 - 0.1, A.y, back), vec3(x0 + R.w - 0.1, B.y > B.x ? B.x : R.z, A.z - 0.04)) + pdHit(p, inv, vec3(x1 - R.w + 0.1, A.y, back), vec3(x1 + 0.1, B.y > B.x ? B.x : R.z, A.z - 0.04));
  return min(s, 1.0);
}
// Sun visibility at p (x in bay, y above floor, z out of the face) for sun direction s in the same frame.
float pdShadow(int face, int bay, int row, vec3 p, vec3 s, float W, vec4 C, float px) {
  if (s.z <= 0.02) return 1.0;
  s.z = max(s.z, 0.18);
  // Far away the members' shadows merge into an even dimming that grows as the sun grazes the face.
  float far = smoothstep(0.9, 2.4, px), mean = 1.0 - (p.z < -0.2 ? 0.4 : 0.08) * clamp(1.3 - s.z, 0.3, 1.0);
  if (far >= 1.0) return mean;
  vec3 inv = 1.0 / (s + vec3(1e-4, 1e-4, 0.0));
  float sh = pdCellShadow(p, inv, C, W, false);
  sh = max(sh, pdCellShadow(p - vec3(0.0, PD_F, 0.0), inv, pdCell(face, bay, row + 1), W, true));
  // The cornice shades the storey beneath it.
  float Y = float(row) * PD_F + p.y + PD_BASE;
  if (Y > PD_MID) sh = max(sh, pdHit(vec3(0.0, Y, p.z), inv, vec3(-1.0, PD_TOP - 0.7, -PD_REC), vec3(1.0, PD_TOP + 0.3, 0.3)));
  return mix(1.0 - sh * 0.85, mean, far);
}
// Light leaving one window at night.
float pdLampGain(vec4 P) { return plGain(P); }
vec3 pdLamp(int face, int bay, int row, vec4 C) {
  int k = int(C.b + 0.5);
  if (k == 0 || k == 4) return vec3(0.0);
  vec4 P = pdPhoto(face, bay, row);
  float g = pdLampGain(P);
  return g > 0.0 ? plTone(pdMean(int(P.g * 255.0 + 0.5))) * g : vec3(0.0);
}
// Direction of the brighter sky: the sun's bearing by day, the glow of the city to the east-north-east after sunset.
float pdKey(vec3 N) {
  vec2 k = vec2(0.98, -0.2);
#ifdef SR_LIT
  if (srBound && length(srSunDir.xz) > 0.05) k = normalize(mix(normalize(srSunDir.xz), k, smoothstep(0.1, 0.5, uLmNight)) + vec2(1e-3, 0.0));
#endif
  return smoothstep(mix(-0.4, 0.05, uLmNight), mix(0.85, 0.95, uLmNight), dot(N.xz, k));
}
// Brightness of one opening of the band at night; each spans a pair of bays.
float pdBandLit(int face, int bay) {
  float r = lmH(vec2(float(bay / 2) + 0.5, float(face) * 3.0 + 1.0));
  return (r < 0.12 ? 0.6 : 1.6 + 1.3 * fract(r * 9.0)) * PLK_B.z;
}
// Some gable recesses are lit at night, others stay dark.
const float PD_CLIT[14] = float[14](${Array.from({ length: 14 }, (_, g) => f(CORE_LIT.includes(g) ? 1 : 0)).join(', ')});
float pdCoreLit(float g) { return max(PD_CLIT[clamp(int(g + 0.5), 0, 13)], 0.7); }
// Faint city glow that keeps the form of the towers readable at night.
vec3 pdNight(vec3 N) { return vec3(1.0, 0.83, 0.66) * (mix(0.45, 0.1, smoothstep(60.0, 220.0, distance(cameraPosition, vLmWorld))) + 0.6 * pdKey(N) + 0.2 * max(N.y, 0.0)); }
// Height above the nearest sky deck.
float pdAbove(float y) { return y >= PD_TOP - 0.01 ? y - PD_TOP : y >= PD_MID - 0.01 ? y - PD_MID : y - PD_BASE; }
// Warm light rising up a gable from the deck below it.
float pdGableRise(float y) { return y < PD_BASE ? 0.0 : exp(-pdAbove(y) / 22.0); }
// Rain streaks hanging below an edge.
float pdStreak(float u, float below, float len, float px) {
  float n = lmN(vec2(u * 3.1, 1.7)) * 0.6 + lmN(vec2(u * 9.0, 4.1)) * 0.4;
  return smoothstep(0.45, 0.85, n) * (1.0 - smoothstep(0.0, len, below)) * step(0.0, below) * (1.0 - smoothstep(0.08, 0.4, px));
}

// Room behind glass: x shading, y lamp, z depth share.
vec3 pdRoom(vec2 o, vec3 d, vec3 S, float r) {
  vec3 p = vec3(o, 0.0);
  vec3 inv = 1.0 / (abs(d) + 1e-4) * vec3(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0, 1.0);
  vec3 tt = (vec3(d.x > 0.0 ? S.x : 0.0, d.y > 0.0 ? S.y : 0.0, S.z) - p) * inv;
  float t = max(min(tt.x, min(tt.y, tt.z)), 0.0);
  vec3 h = p + d * t;
  vec2 c = (h.xz - vec2(S.x * 0.5, S.z * 0.45));
  float pool = exp(-dot(c, c) / (0.25 * S.x * S.x + 1.0));
  float sh, lamp = 0.0;
  if (t == tt.y) {
    if (d.y > 0.0) { sh = 0.55 + 0.6 * pool; lamp = (1.0 - smoothstep(0.15, 0.4, length(c))) * 3.0; }
    else sh = 0.25 + 0.3 * pool;
  } else {
    float along = t == tt.z ? h.x : h.z;
    sh = (t == tt.z ? 0.55 : 0.42) * (0.6 + 0.5 * h.y / S.y) * (0.75 + 0.5 * pool);
    float k = lmH(vec2(floor(along / 1.6), r * 40.0));
    if (h.y < 0.9 && k > 0.4) sh *= 0.5;
    if (k < 0.18 && h.y < 2.1 && abs(fract(along / 1.6) - 0.5) < 0.3) sh *= 0.45;
    #if LM_TIER >= 2
    if (k > 0.75 && h.y > 1.3 && h.y < 1.9 && abs(fract(along / 1.6) - 0.5) < 0.28) sh *= 1.5;
    #endif
  }
  #if LM_TIER >= 2
  // Furniture midway for parallax.
  float tm = S.z * 0.5 / max(d.z, 1e-3);
  if (tm < t) {
    vec3 m = p + d * tm;
    float k = lmH(vec2(floor(m.x / 1.3), r * 13.0));
    if (k > 0.6 && m.y < 0.5 + k * 0.6) { sh = 0.2 + 0.2 * fract(k * 9.0); lamp = 0.0; }
  }
  #endif
  return vec3(sh, lamp, h.z / S.z);
}
`;

const CODE = /* glsl */`
int role = int(lmU0.x + 0.5);
if (role > 0) {
  vec3 L = vLmWorld - vec3(${FRAME.origin.map(f).join(', ')});
  vec3 N = lmWorldN;
  vec3 V = normalize(cameraPosition - vLmWorld);
  float px = max(length(fwidth(vLmWorld)), 1e-4);
  float pxu = max(length(vec2(lmDu1.x, lmDu2.x)), 1e-4), pxv = max(length(vec2(lmDu1.y, lmDu2.y)), 1e-4);
  float res = 1.0 - smoothstep(0.06, 0.35, px);
  float on = smoothstep(0.0, 0.7, uLmNight) * uLmGlow;
  vec3 alb = diffuseColor.rgb, em = vec3(0.0), lc = t3.rgb, day = vec3(0.0);
  vec2 uv = vLmUv;
  vec3 T = vec3(N.z, 0.0, -N.x);
  T = dot(T, T) > 1e-6 ? normalize(T) : vec3(1.0, 0.0, 0.0);
  vec3 rd = vec3(-dot(V, T), -V.y, max(dot(V, N), 0.1));
  float fres = pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 4.0);
  float glass = 0.0, gRough = 0.08, gMetal = t2.w;
  vec2 tilt = vec2(0.0);

  if (role == 1) { // residential facade. uv.x = bay * 16 + metres from the left pier; phase = face; lmU0.y = 1 when piers are painted here
    int face = int(vLmInfo.z + 0.5);
    int bay = int(floor(uv.x / 16.0));
    float x = uv.x - float(bay) * 16.0 - 2.0;
    float W = pdBay(face, bay).y;
    float fy = (L.y - PD_BASE) / PD_F;
    int row = int(floor(fy));
    float y = fract(fy) * PD_F;
    vec4 C = pdCell(face, bay, row);
    float hl = C.r / 100.0, hr = C.g / 100.0;
    int kind = int(C.b + 0.5);
    float r = C.a / 255.0;
    float paint = lmU0.y;
    float ow = max(W - hl - hr, 0.3), ox = x - hl;
    float open = pdIn(x, hl, W - hr, pxu);
    float pier = (1.0 - open) * paint;
    // Spandrel below the sill, window above.
    vec4 RL = PD_REL[kind];
    float sill = kind == 4 ? 0.3 : RL.y;
    float head = kind == 4 ? PD_F - 0.28 : RL.z;
    float win = kind == 4 ? 0.0 : pdIn(y, sill, head, pxv);
    float panes = max(1.0, floor(ow / 0.85 + 0.5));
    float pw = ow / panes;
    float fr = max(pdGrid(ox, pw, 0.035, pxu), max(pdLine(y - (sill + 0.8), 0.035, pxv), pdLine(y - (head - 0.45), 0.03, pxv)));
    fr = max(fr, 1.0 - pdIn(ox, 0.06, ow - 0.06, pxu));
    fr = clamp(fr, 0.0, 1.0);
    vec2 pid = vec2(float(bay) * 7.0 + floor(ox / pw) + float(face) * 131.0, float(row));
    float ph = lmH(pid);
    float aa = 1.0 - smoothstep(0.5, 1.6, max(pxu, pxv));

    vec3 rm = vec3(0.5, 0.0, 0.5);
    float near = 1.0 - smoothstep(0.1, 0.4, px);
    if (near > 0.0 && win > 0.0) rm = mix(rm, pdRoom(vec2(clamp(ox, 0.0, ow) + 0.4, y), normalize(rd), vec3(ow + 0.8, PD_F - 0.2, 3.5 + 2.0 * r), r), near);
    // Curtains and blinds.
    float cs = fract(r * 7.31);
    float cx = ox / ow;
    float curtain = cs < 0.25 ? max(1.0 - step(0.12 + cs * 0.6, cx), step(0.88 - cs * 0.6, cx)) : cs < 0.33 ? 1.0 : cs < 0.45 ? step(head - (cs - 0.33) * 12.0, y) : 0.0;
    curtain = mix(0.16, curtain, aa);
    float fold = 0.85 + 0.15 * sin(ox * 40.0) * res;
    vec3 ccol = mix(vec3(0.36, 0.33, 0.27), vec3(0.2, 0.22, 0.24), fract(r * 3.7)) * fold;
    vec3 g = vLmColor.rgb * (0.75 + 0.5 * rm.x) * (1.0 + (ph - 0.5) * 0.3 * (1.0 - 0.6 * lmProbe) * aa);
    // Photographed windows carry the look at middle distance; up close the modelled rooms take over.
    vec4 PH = pdPhoto(face, bay, row);
    vec2 tuv = vec2(clamp(cx, 0.0, 1.0), clamp((y - sill) / max(head - sill, 0.1), 0.0, 1.0));
    float blur = smoothstep(0.45, 1.6, max(pxu, pxv));
    float photoK = smoothstep(0.04, 0.12, min(pxu, pxv));
    int tile = int(PH.r * 255.0 + 0.5);
    vec3 shot = pdTile(tile, tuv, blur);
    float dayK = 1.0 - smoothstep(0.05, 0.6, uLmNight);
    // Faces in full sun show deeper contrast between windows than faces in shade.
    float sunK = smoothstep(0.1, 0.5, dot(N, pdSunDir())) * dayK;
    vec3 shotM = pdMean(tile);
    const vec3 AVG = vec3(0.19, 0.25, 0.26);
    float gainD = kind >= 5 ? 0.62 : kind == 2 ? 0.7 : 0.78;
    vec3 tintD = mix(vec3(0.82, 1.06, 1.12), vec3(0.72, 1.06, 1.18), sunK);
    vec3 dayG = AVG * pow(max(shot / AVG, vec3(0.02)), vec3(mix(0.75, 1.1, sunK)));
    dayG = min(dayG, vec3(0.55)) * tintD * gainD * mix(1.25, 0.96, sunK);
    // Nearer in, each pane takes one crisp tone from the same photographed window.
    float hh = max(head - sill, 0.1);
    float band0 = y < sill + 0.8 ? sill + 0.4 : y < head - 0.45 ? (sill + 0.8 + head - 0.45) * 0.5 : head - 0.25;
    vec2 pc = vec2((clamp(floor(ox / pw), 0.0, panes - 1.0) + 0.5) / panes, clamp((band0 - sill) / hh, 0.15, 0.8));
    if (photoK < 1.0 && dayK > 0.0) {
      vec3 pane = mix(pdTile(tile, pc, 0.0), shotM, 0.3);
      float lum = dot(pane, vec3(0.3, 0.6, 0.1));
      // Bright panes hold drawn curtains with a sharp hem.
      float cover = smoothstep(0.26, 0.42, lum);
      float hem = sill + 0.8 + (1.0 - cover) * (head - sill - 1.2) * 0.8;
      float drawn = cover * pdIn(y, hem, head + 1.0, pxv);
      vec3 nearG = AVG * pow(max(pane / AVG, vec3(0.02)), vec3(mix(0.9, 1.15, sunK)));
      nearG = min(nearG, vec3(0.5)) * tintD * gainD * mix(1.25, 0.96, sunK);
      nearG *= (0.7 + 0.6 * rm.x) * mix(0.85, 1.1, tuv.y) * mix(1.0, fold * 1.15, drawn);
      g = mix(g, nearG, 0.8 * dayK);
    }
    if (r > 0.5) tuv.x = 1.0 - tuv.x;
    // Lower panes are opaque teal spandrel glass.
    float spandrel = kind == 2 ? 0.0 : 1.0 - pdIn(y, sill + 0.8, 9.0, pxv);
    curtain *= 1.0 - spandrel;
    g = mix(g, ccol * 0.5, curtain * 0.6 * (1.0 - 0.7 * dayK));
    g = mix(g, vec3(0.07, 0.16, 0.155) * (0.85 + 0.3 * ph), spandrel * 0.9 * (1.0 - 0.6 * dayK));
    // The sampled tones are relative to white render and already hold the sky's reflection.
    g = mix(g, mix(shot * vec3(0.82, 1.06, 1.12) * (kind >= 5 ? 0.34 : kind == 2 ? 0.42 : 0.58) * 0.45, dayG, dayK), photoK);
    float frN = clamp(fr * 1.3, 0.0, 1.0);
    fr *= 1.0 - 0.3 * photoK;
    // Some casements stand open.
    float ajar = step(0.9, ph) * aa;
    g *= 1.0 - 0.5 * ajar;

    vec3 span = t2.rgb * (0.9 + 0.2 * lmN(vec2(x + float(bay) * 5.0, L.y * 0.7)));
    if (kind == 4) span = row == 0 ? vec3(0.035, 0.04, 0.045) * (0.9 + 0.2 * r) : span * 0.8;
    span *= 1.0 - 0.12 * pdStreak(ox + float(bay) * 9.0 + float(row), sill - y, 0.8, px);
    vec3 frameC = vec3(0.05, 0.055, 0.058);
    vec3 cell = mix(span, mix(g, frameC, fr), win);
    glass = win * (1.0 - fr) * (1.0 - pier);
    gRough = 0.07 + 0.06 * ph + curtain * 0.15 + spandrel * 0.12;
    gMetal = mix(t2.w, 0.8, fres) * (1.0 - curtain * 0.6) * (1.0 - ajar * 0.7) * (1.0 - spandrel * 0.4) * (1.0 - 0.75 * photoK);
    gRough = mix(gRough, 0.3, photoK);
    tilt = (vec2(ph, fract(ph * 17.0)) - 0.5) * (0.03 + ajar * 0.2) * aa * mix(1.0, 0.5, lmProbe);

    // Recess shading from the piers and the members above, and the sun they block.
    vec4 up = pdCell(face, bay, row + 1);
    int ku = int(up.b + 0.5);
    float over = clamp((PD_LO[ku].z - RL.x) / 2.0, 0.0, 1.0);
    float mid = lmU0.z;
    float occ = 0.72 + 0.28 * smoothstep(0.0, 0.5, min(ox, ow - ox));
    occ *= mix(0.55 - 0.15 * over, 1.0, smoothstep(0.0, 0.7 + 1.2 * over, head - y));
    occ *= mix(0.82, 1.0, smoothstep(0.0, 0.4, y - sill));
    occ = mix(0.76, occ, aa);
    if (kind == 3) occ = mix(occ, 1.0, 0.5);
    cell *= mix(1.0, occ, 0.35);
    lmOcc = mix(1.0, occ, 1.0 - pier);
    vec3 S = pdSunDir();
    vec3 sl = vec3(dot(S, T), S.y, dot(S, N));
    float gz = RL.x;
    if (uLmNight < 0.9) {
      float vis = pdShadow(face, bay, row, vec3(x, y, gz + 0.02), sl, W, C, max(pxu, pxv));
      if (paint > 0.0) vis = mix(vis, pdShadow(face, bay, row, vec3(x, y, 0.02), sl, W, C, max(pxu, pxv)), pier);
      pdSun = vis;
    }

    float tone0 = lmH(vec2(float(bay + face * 12), floor(float(row) / 4.0)));
    vec3 white = PD_WHITE * (0.92 + 0.12 * tone0) * (0.94 + 0.1 * lmN(vec2(float(bay + face * 12), L.y * 0.05)));
    alb = mix(cell, white, pier);
    // Painted stand-ins for members that are not modelled at this distance.
    if (paint > 0.0 || mid > 0.0) {
      vec4 A = PD_LO[kind], B = PD_HI[kind];
      float led = 0.0;
      if (A.y > A.x && (paint > 0.0 || kind == 1)) led = pdIn(y, max(A.x, 0.0), A.y, pxv) * pdIn(x, hl - A.w, W - hr + A.w, pxu);
      if (B.y > B.x && B.z > 0.0 && (paint > 0.0 || kind == 1)) led = max(led, pdIn(y, B.x, B.y, pxv) * pdIn(x, hl - B.w, W - hr + B.w, pxu));
      float rl = kind == 2 && paint > 0.0 ? pdIn(y, 0.8, 1.3, pxv) * open * 0.45 : 0.0;
      alb = mix(mix(alb, PD_GREYM, led), vec3(0.1, 0.095, 0.09), rl);
      glass *= 1.0 - max(led, rl);
    }
    // Beyond a few pixels per storey settle on the average tone.
    float farK = smoothstep(0.8, 2.5, max(pxu * 0.7, pxv));
    // The wide glazed stacks stay darker than their neighbours.
    float stack = step(2.35, ow / (PD_LEN[face] / 40.0));
    vec3 avg = mix(mix(vec3(0.12, 0.155, 0.16) * mix(1.1, 0.85, stack), vec3(0.07, 0.11, 0.125) * mix(1.15, 0.7, stack), smoothstep(0.05, 0.6, uLmNight)), white, mix(0.58, 0.3, stack) * paint);
    alb = mix(alb, avg, farK * 0.8);
    glass = mix(glass, 0.6 * (1.0 - 0.5 * paint), farK);

    vec3 lamp = pdLamp(face, bay, row, C);
    vec3 e = vec3(0.0);
    if (on > 0.0 && lamp != vec3(0.0)) {
      // A slight shift with the view gives the photographed room some depth.
      vec2 par = vec2(rd.x, rd.y) / rd.z * vec2(0.12 / ow, 0.06);
      vec3 room = pdTile(int(PH.g * 255.0 + 0.5), tuv + par, blur) * pdLampGain(PH);
      room = plTone(max(mix(vec3(dot(room, vec3(0.3, 0.6, 0.1))), room, 1.3), 0.0));
      e = mix(room, lamp * (rm.x + rm.y * 0.5) * 1.3 * (1.0 - curtain * 0.45) * (1.0 - spandrel * 0.6), (1.0 - photoK) * 0.7);
      // Often only part of a window shows light.
      float span0 = mix(0.55, 0.88, fract(r * 5.9)), a0 = fract(r * 13.7) * (1.0 - span0) * ow;
      float bot0 = sill + mix(0.3, 0.8, step(0.4, fract(r * 9.1))), top0 = head - mix(0.15, 0.5, step(0.5, fract(r * 3.1)));
      span0 = mix(span0, 0.95, PLK_A.z); a0 *= 1.0 - PLK_A.z; bot0 = mix(bot0, sill + 0.25, PLK_A.z); top0 = mix(top0, head - 0.1, PLK_A.z);
      float shown = mix(0.55 + 0.3 * PLK_A.z, pdIn(ox, a0, a0 + span0 * ow, pxu) * pdIn(y, bot0, top0, pxv), aa);
      e *= (1.0 - frN * (0.9 - 0.4 * PLK_A.z)) * win * (1.0 - pier) * mix(0.1, 1.0, shown);
    }
    // Coarse blocks keep distant windows sparkling.
    vec2 fb = floor(vec2(float(bay) / 2.0 + float(face) * 9.0, float(row) / 2.0));
    float fh = lmH(fb);
    vec3 ef = pdMean(${DAY_TILES} + int(fract(fh * 7.0) * 47.99)) * step(fh, PLK_A.x) * (0.5 + 1.4 * fract(fh * 13.0)) * (1.0 - 0.55 * paint) * 1.6 * PLK_A.y;
    em = mix(e, ef, smoothstep(1.2, 3.0, pxv));
    if (paint > 0.0) {
      // Same light on painted piers as on modelled ones.
      float hm = L.y - PD_MID;
      float wash = (hm > -1.5 && hm < 6.5 ? exp(-max(hm, 0.0) / 1.5) * 0.3 : 0.0) + exp(-max(L.y - PD_BASE, 0.0) / 2.0) * 0.4 + exp(-max(PD_TOP - L.y, 0.0) / 0.8) * 0.5;
      float pk = mix(pier, 0.46, farK);
      em += vec3(1.0, 0.58, 0.25) * white * wash * 0.5 * pk;
      em += (pdNight(N) * PD_NIGHT * 0.9 + lamp * 0.04 * exp(-max(max(-ox, ox - ow), 0.0) / 0.4)) * white * pk;
    }
    roughnessFactor = mix(0.6, 0.82, pier);
  } else if (role == 2 || role == 6 || (role == 17 && lmU0.y > 2.5)) { // piers, crown fins and facade members
    float u = dot(L, T);
    float side = role == 17 ? 0.0 : min(lmU0.y, 1.0);
    bool member = role == 17;
    float broad = lmN(vec2(u * 0.35 + L.x * 0.05, L.y * 0.04));
    float grain = lmN(vec2(u * 1.3 + L.z, L.y * 0.9));
    alb *= (0.92 + 0.14 * broad) * (0.96 + 0.08 * grain * res);
    roughnessFactor = clamp(roughnessFactor + (grain - 0.5) * 0.25, 0.2, 1.0);
    if (!member) {
      alb *= 1.0 - 0.22 * pdGrid(L.y - PD_BASE, PD_F, 0.015, pxv);
      alb *= 1.0 - 0.12 * pdStreak(u + floor(L.y / (PD_F * 3.0)) * 3.0, PD_F * 3.0 - mod(L.y - PD_BASE, PD_F * 3.0), 3.5, px);
    }
    float occ = 1.0;
    vec3 spill = vec3(0.0);
    float cellLit = 1.0;
    if (role != 6 && lmU0.y != 2.0 && L.y > PD_MID - 0.01 && L.y < PD_MID + PD_BAND + 0.01) {
      // Piers inside the band: deep reveals in shade.
      int face = clamp(int(vLmInfo.z + 0.5), 0, ${N_F - 1});
      vec4 FF = PD_FACE[face];
      vec2 fn = FF.zw, ft = vec2(fn.y, -fn.x), q = L.xz - FF.xy;
      float X = dot(q, ft), Z = dot(q, fn), h = L.y - PD_MID;
      float deep = clamp(-Z / 1.4, 0.0, 1.0);
      occ = mix(1.0, 0.35, deep) * mix(1.0, 0.7, side) * mix(0.6, 1.0, smoothstep(0.0, 1.5, PD_BAND - h) * 0.6 + 0.4 * (1.0 - side));
      float nx = dot(N.xz, ft);
      int bay = pdFind(face, X + nx * 0.4);
      cellLit = pdBandLit(face, bay);
      lmBakeLight *= mix(0.3, 0.7 * cellLit, side);
      if (uLmNight < 0.9 && Z < -0.02) {
        vec3 S = pdSunDir();
        vec3 sl = vec3(dot(S.xz, ft), S.y, dot(S.xz, fn));
        if (sl.z > 0.02) {
          float t = -Z / sl.z, hx = X + sl.x * t;
          int hb = pdFind(face, hx);
          vec2 bw = pdBay(face, hb); vec4 H = pdCell(face, hb, ${BAND_ROW});
          float hy = h + sl.y * t, gap = step(PD_STUB, hy);
          float e0 = H.a > 0.5 && gap > 0.5 ? -1.0 : H.r / 100.0, e1 = H.a < 0.5 && gap > 0.5 ? bw.y + 1.0 : bw.y - H.g / 100.0;
          pdSun = 0.1 + 0.9 * pdIn(hx - bw.x, e0, e1, 0.1) * step(hy, PD_OPEN);
        } else pdSun = 0.1;
      }
    }
    if (role != 6 && L.y > PD_BASE && L.y < PD_TOP - 0.01 && (L.y < PD_MID - 0.01 || L.y > PD_MID + PD_BAND + 0.01) && lmU0.y != 2.0) {
      int face = clamp(int(vLmInfo.z + 0.5), 0, ${N_F - 1});
      vec4 FF = PD_FACE[face];
      vec2 fn = FF.zw, ft = vec2(fn.y, -fn.x), q = L.xz - FF.xy;
      vec3 nl = vec3(dot(N.xz, ft), N.y, dot(N.xz, fn));
      vec3 P = vec3(dot(q, ft), L.y - PD_BASE, dot(q, fn)) + nl * 0.03;
      int bay = pdFind(face, P.x);
      vec2 bw = pdBay(face, bay);
      int row = int(floor(P.y / PD_F));
      vec4 C = pdCell(face, bay, row);
      int kind = int(C.b + 0.5);
      vec3 p = vec3(P.x - bw.x, P.y - float(row) * PD_F, P.z);
      float x0 = C.r / 100.0, x1 = bw.y - C.g / 100.0;
      // Each precast panel weathers a little differently.
      if (!member) {
        float pn = lmH(vec2(floor(P.x / 3.3) + float(face) * 20.0, floor(P.y / (PD_F * 2.0))));
        float pm = 1.0 - smoothstep(0.6, 2.0, px);
        alb *= mix(vec3(1.0), mix(vec3(0.92, 0.935, 0.96), vec3(1.03, 1.02, 1.0), pn), pm);
        roughnessFactor = clamp(roughnessFactor + (pn - 0.5) * 0.15, 0.4, 1.0);
      }
      // Occlusion grows with depth into the pocket and under overhangs.
      float deep = clamp(-p.z / PD_REC, 0.0, 1.0);
      occ = 1.0 - 0.5 * deep;
      if (side > 0.5) occ *= 0.85;
      vec4 up = pdCell(face, bay, row + 1);
      int ku = int(up.b + 0.5);
      vec4 A = PD_LO[kind], B = PD_HI[kind], U = PD_LO[ku];
      float ux0 = up.r / 100.0 - U.w, ux1 = bw.y - up.g / 100.0 + U.w;
      float under = 0.0;
      if (U.y > U.x && U.z > p.z + 0.05) under = (1.0 - smoothstep(0.0, 0.5 + U.z, PD_F + U.x - p.y)) * pdIn(p.x, ux0 - 0.2, ux1 + 0.2, 0.4);
      if (B.y > B.x && B.z > p.z + 0.05 && p.y < B.x) under = max(under, (1.0 - smoothstep(0.0, 0.4 + B.z, B.x - p.y)) * pdIn(p.x, x0 - B.w - 0.2, x1 + B.w + 0.2, 0.4));
      occ *= 1.0 - 0.4 * under;
      if (nl.y < -0.5) occ *= 0.85;
      // Rain marks below projecting sills.
      if (!member && A.y > A.x && p.y > A.y) alb *= 1.0 - 0.1 * pdStreak(P.x, PD_F - p.y + 0.2, 1.5, px) * pdIn(p.x, ux0, ux1, 0.2);
      if (uLmNight < 0.9) {
        vec3 S = pdSunDir();
        vec3 sl = vec3(dot(S.xz, ft), S.y, dot(S.xz, fn));
        pdSun = pdShadow(face, bay, row, p, sl, bw.y, C, px);
        // Members of the next bay toward the sun.
        int nb = bay + (sl.x > 0.0 ? 1 : -1);
        if (px < 1.5 && p.z > 0.0 && nb >= 0 && nb < ${BAYS} && (sl.x > 0.0 ? bw.y - p.x : p.x) < 1.2 && pdSun > 0.1) pdSun = min(pdSun, pdShadow(face, nb, row, p - vec3(sl.x > 0.0 ? bw.y : -pdBay(face, nb).y, 0.0, 0.0), sl, pdBay(face, nb).y, pdCell(face, nb, row), px));
      }
      if (on > 0.0) {
        // Spill from the lit window onto reveals, sills and the edges of the piers.
        vec3 lamp = pdLamp(face, bay, row, C);
        float gz = PD_REL[kind].x;
        float dx = max(max(x0 - p.x, p.x - x1), 0.0);
        float dz = max(p.z - gz, 0.0);
        float facing = mix(1.0, 0.2, smoothstep(0.3, 0.9, nl.z));
        float dy = (p.y - 1.5) / 1.2;
        spill = lamp * facing * exp(-dx / 0.35) * exp(-dz / 1.2) * exp(-dy * dy) * smoothstep(0.0, 0.4, p.y) * (1.0 - smoothstep(PD_F - 0.4, PD_F, p.y)) * 0.55;
      }
    }
    alb *= mix(1.0, occ, 0.35);
    lmOcc = occ;
    pdFill = 0.82 + 0.36 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    float gain = member ? 0.5 : 1.0;
    if (role == 6) {
      float h = L.y - PD_TOP;
      float lobe = 0.75 + 0.35 * lmH(vec2(floor(u / 3.2), 2.0));
      em = lc * alb * (0.25 + 2.6 * exp(-max(h, 0.0) / PLK_B.y)) * PLK_B.x * lobe * (1.0 - smoothstep(0.5, 0.9, N.y)) * (1.0 - 0.45 * side);
      // Walls under the gallery stay dim.
      if (vLmInfo.z > 1.5 && vLmInfo.z < 2.5) em *= h < 6.6 && pdLoc(PD_TW[2], L.xz).x > -10.0 ? 0.15 : 0.6;
    } else {
      float h = L.y - PD_MID;
      float band = h > -0.1 && h < 6.5 ? (0.2 + 0.8 * exp(-max(h, 0.0) / 1.8)) * (0.1 + 2.0 * side * cellLit) * (1.0 - smoothstep(5.6, 6.5, h)) : 0.0;
      float foot = exp(-max(L.y - PD_BASE, 0.0) / 2.0) * 0.4;
      float lip = exp(-max(PD_TOP - L.y, 0.0) / 0.8) * 0.5;
      em = lc * alb * (band + foot + lip) * gain + (spill + pdNight(N) * PD_NIGHT * occ) * alb * (member ? 0.8 : 1.7);
      // A crisp line of light runs along the coping of both decks.
      if (member && lmU0.y > 3.5) em += lc * (h < 1.0 ? 1.6 : 1.6 * pdIn(L.y, PD_TOP - 0.3, PD_TOP + 0.1, pxv)) * (1.0 - 0.5 * step(0.5, abs(N.y)));
      if (!member && lmU0.y > 1.5) em += lc * 0.9 * pdIn(h, -0.15, 0.25, pxv);
      // Warm light from the walkway catches the foot of each pier.
      else if (!member && h > -0.6 && h < 2.5) em += lc * alb * 0.45 * exp(-abs(h - 0.2) / 0.6) * (1.0 - side);
    }
  } else if (role == 17) { // grey ledges and balcony fronts
    float u = dot(L, T);
    alb *= 0.9 + 0.18 * lmN(vec2(u * 0.8, L.y * 0.8));
    roughnessFactor = clamp(roughnessFactor + (lmN(vec2(u * 2.0, L.y)) - 0.5) * 0.2, 0.3, 1.0);
    em = lc * alb * 0.05;
    if (lmU0.y > 1.5) { // podium fins
      alb *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 1.0, L.y));
      alb *= 1.0 - 0.12 * pdStreak(u, 7.5 - L.y, 2.5, px);
      float d = (fract(u / 7.0) - 0.5) * 7.0, h = max(L.y, 0.0);
      em = lc * alb * 0.5 * exp(-d * d / (0.3 + h * h * 0.12)) * exp(-h / 3.0) * step(0.5, lmH(vec2(floor(u / 7.0), 8.0)));
    } else if (lmU0.y > 0.5) { // infill panels of the band
      alb *= 1.0 - 0.25 * max(pdGrid(u, 1.4, 0.02, pxu), pdGrid(L.y - PD_MID - 0.2, PD_F, 0.02, pxv));
      em = lc * alb * 0.1 * exp(-max(L.y - PD_MID, 0.0) / 2.0);
    }
  } else if (role == 3) { // gable wall: uv.x across from the outer corner, uv.y height
    float fy = (L.y - PD_BASE) / PD_F;
    float row = floor(fy), y = fract(fy) * PD_F;
    float grp = floor(row / ${f(STRIP_RUN)});
    bool paired = lmU0.z > 0.5;
    float sx = (paired ? ${f(PAIR_SLIT)} : lmU0.y) + (mod(grp, 2.0) - 0.5) * ${f(2 * STRIP_JOG)};
    float panes = mix(1.0, pdIn(y, 0.08, PD_F - 0.08, pxv), 0.5);
    float slit = pdIn(uv.x, sx - ${f(SLIT)}, sx + ${f(SLIT)}, pxu) * panes;
    if (paired) { // the window column of pairWindow()
      float cyc = floor(row / ${f(PAIR_RUN)}), k = row - cyc * ${f(PAIR_RUN)};
      bool wide = k > ${f(PAIR_RUN - 1.5)};
      float wx = ${f(PAIR_AT)} + (wide ? 0.0 : (mod(cyc + step(0.5, k), 2.0) - 0.5) * 0.5), hw = wide ? 0.68 : 0.45;
      slit = max(slit, pdIn(uv.x, wx - hw, wx + hw, pxu) * (wide ? pdIn(y, 0.62, 2.48, pxv) : pdIn(y, k > 1.5 ? -1.0 : 0.3, PD_F + 1.0, pxv)));
    }
    if (lmU0.y > 100.0) slit = lmU0.w > 0.5 ? 1.0 - 0.7 * pdLine(uv.x - 0.68, 0.04, pxu) : 1.0;
    slit *= step(0.0, fy) * step(L.y, PD_TOP - 0.2);
    float inner = lmU0.y < -90.0 ? 1.0 : 0.0;
    vec2 pan = vec2(floor(uv.x / 2.4), floor(fy / 2.0));
    float pn = lmH(pan + vLmInfo.z * 7.0) - 0.5;
    float pm = 1.0 - smoothstep(0.8, 2.5, px);
    alb *= (0.92 + 0.14 * lmN(vec2(uv.x * 0.4, L.y * 0.06))) * (1.0 + 0.1 * pn * pm);
    alb *= 1.0 - 0.2 * max(pdGrid(L.y - PD_BASE, PD_F, 0.015, pxv), pdGrid(uv.x, 2.4, 0.012, pxu) * 0.7);
    alb *= 1.0 - 0.16 * pdStreak(uv.x + vLmInfo.z * 7.0, PD_TOP - L.y, 10.0, px) - 0.12 * pdStreak(uv.x, PD_MID - 3.9 - L.y, 8.0, px);
    roughnessFactor = clamp(roughnessFactor + pn * 0.15, 0.5, 1.0);
    float gocc = mix(1.0, 0.7 - 0.32 * smoothstep(0.0, 3.0, uv.x), inner);
    gocc *= 1.0 - 0.25 * inner * (1.0 - smoothstep(0.0, 1.0, PD_F - y));
    // By day light bounces off the white walls into the recess.
    float bounce = inner * (1.0 - smoothstep(0.05, 0.6, uLmNight));
    alb *= mix(mix(1.0, gocc, 0.65), mix(1.3, 1.0, smoothstep(0.0, 4.0, uv.x)), bounce);
    lmOcc = mix(gocc, 0.85, bounce);
    float gv = lmH(vec2(row + 3.0, vLmInfo.z * 17.0 + floor(uv.x / 1.5)));
    vec3 gGlass = t2.rgb * mix(1.0, mix(0.7, 3.2, gv * gv) * mix(0.8, 1.2, y / PD_F), 1.0 - smoothstep(0.05, 0.6, uLmNight));
    alb = mix(alb, gGlass, slit);
    glass = slit * 0.4; gRough = 0.35; gMetal = 0.15;
    day += vec3(0.9, 0.95, 1.0) * alb * 0.12 * bounce * (1.0 - smoothstep(0.0, 5.0, uv.x) * 0.5) * lmDisplay();
    float r = lmH(vec2(row, vLmInfo.z * 13.0 + lmU0.z * 3.0));
    em = lc * slit * step(r, t4.x * PLK_C.w) * (0.4 + 0.6 * fract(r * 9.0)) * PLK_C.w;
    em += lc * alb * 0.1 * exp(-max(pdAbove(L.y), 0.0) / 1.8) * step(PD_BASE, L.y);
    em += pdNight(N) * PD_NIGHT * 1.1 * alb * gocc + lc * alb * inner * 0.06 * pdCoreLit(vLmInfo.z) * smoothstep(1.0, 4.0, uv.x);
    em += vec3(1.0, 0.82, 0.62) * alb * gocc * (1.0 - slit) * 0.02 * pdGableRise(L.y);
    if (inner > 0.5 && uv.x > 0.0 && abs(N.y) < 0.5 && int(vLmInfo.z + 0.5) != 13) {
      // A lamp over each service balcony, seen from oblique views that hide the core.
      float lampK = pdCoreLit(vLmInfo.z) * PLK_B.w * (0.4 + 0.7 * lmH(vec2(row, vLmInfo.z * 9.0))) * mix(1.4, 0.75, smoothstep(0.6, 1.0, uLmNight));
      vec2 d = vec2((uv.x - 1.8) / 1.4, (y - 1.9) / 0.8);
      float lamp = pdIn(uv.x, 1.0, 2.6, pxu) * pdIn(y, 1.55, 2.25, pxv);
      float halo = exp(-dot(d, d) * 1.2);
      float near = 1.0 - smoothstep(1.4, 3.0, pxv);
      em += vec3(1.0, 0.9, 0.78) * lampK * mix(0.12, lamp * 0.55 + halo * 0.15, near) * smoothstep(0.0, 0.4, uv.x);
    }
  } else if (role == 4) { // stair core in the gable recess
    float fy = (L.y - PD_BASE) / PD_F;
    float row = floor(fy), y = fract(fy) * PD_F;
    float aa = 1.0 - smoothstep(0.6, 2.0, pxv);
    float r = lmH(vec2(row, vLmInfo.z * 5.0));
    float lit = pdCoreLit(vLmInfo.z);
    bool broad = (lmU0.y > 1.5 && lmU0.y < 2.5) || int(vLmInfo.z + 0.5) == 13;
    float ax = abs(uv.x);
    // One landing window per storey on the core, service doors behind the balconies.
    float win = broad ? pdIn(uv.x, -7.2, 7.2, pxu) * pdIn(y, 0.4, 2.6, pxv) * (1.0 - pdGrid(uv.x - 2.5, 5.0, 0.5, pxu)) : pdIn(uv.x, -1.15, 1.15, pxu) * pdIn(y, 0.45, 2.45, pxv);
    float door = broad ? 0.0 : pdIn(ax, ${f(CORE_W + 0.9)}, 9.0, pxu) * pdIn(y, 0.3, 2.4, pxv);
    float mull = broad ? 0.0 : max(pdLine(uv.x, 0.05, pxu), pdLine(y - 1.2, 0.05, pxv));
    float dayK = 1.0 - smoothstep(0.05, 0.6, uLmNight);
    vec3 wallC = alb * (broad || ax < ${f(CORE_W + 0.02)} ? 1.25 : 0.7) * (1.0 + 0.8 * dayK);
    vec3 pane = mix(vec3(0.02, 0.026, 0.034), vec3(0.05, 0.065, 0.08), r * 0.7 + 0.3 * y / PD_F);
    alb = mix(mix(wallC, pane, win * (1.0 - mull)), wallC * 0.45, door);
    glass = win * (1.0 - mull) * 0.4; gRough = 0.3; gMetal = 0.2;
    lmOcc = mix(0.75 + 0.15 * dayK, 0.55, max(win, door));
    float inner = 0.7 + 0.5 * (y / PD_F) + 0.3 * clamp(1.0 - ax / 1.5, 0.0, 1.0);
    if (broad) inner *= 0.35 * step(0.55, lmH(vec2(row, floor((uv.x + 2.5) / 5.0))));
    float k = mix((0.5 + 0.5 * r) * step(0.8, fract(r * 7.0)) * 0.5, 0.75 + 0.4 * r, lit);
    em = lc * (win * (1.0 - 0.7 * mull) * inner * k * 0.6 + door * 0.25 * lit * (0.5 + 0.5 * fract(r * 3.0))) * step(PD_BASE, L.y) * PLK_B.w;
    if (lmU0.y > 0.5) { // painted service balconies and ledges at a distance
      float where = lmU0.y > 2.5 ? 0.0 : broad ? 1.0 : pdIn(ax, 2.6, 9.0, pxu);
      float bal = where * mix(0.35, pdIn(y, 0.0, 1.0, pxv), aa);
      if (!broad) bal = max(bal, pdIn(uv.x, -1.3, 1.3, pxu) * pdIn(y, 0.1, 0.4, pxv));
      alb = mix(alb, vec3(0.13, 0.145, 0.165) * (broad ? 1.9 : 1.0) * (1.0 + 0.4 * dayK), bal);
      glass *= 1.0 - bal;
      em = em * (1.0 - bal) + lc * 0.012 * bal * (0.5 + lit);
    }
  } else if (role == 5) { // back wall of the 26th-storey walkway; uv in metres
    float h = L.y - PD_MID;
    float c = floor(uv.x / 6.5), cx = (fract(uv.x / 6.5) - 0.5) * 6.5;
    float r = lmH(vec2(c, vLmInfo.z * 11.0));
    float door = pdIn(cx, -1.2, 1.2, pxu) * pdIn(h, 0.0, 2.3, pxv) * step(0.4, r);
    alb = mix(alb, t2.rgb, door);
    glass = door * 0.8; gRough = 0.12;
    float d = (fract(uv.x / 3.3) - 0.5) * 3.3;
    float pool = exp(-d * d / (0.8 + max(PD_BAND - h, 0.0) * 0.8)) * (0.5 + 0.7 * clamp(h / PD_BAND, 0.0, 1.0));
    alb *= 0.75 + 0.25 * (1.0 - clamp(h / PD_BAND, 0.0, 1.0));
    lmOcc = 0.6;
    // By day the walkway reads as a dark slot.
    float slot = 1.0 - smoothstep(0.05, 0.6, uLmNight);
    pdFill = 1.0 - 0.3 * slot; pdSun = 1.0 - 0.5 * slot;
    em = lc * alb * mix(pool, 0.6, smoothstep(0.5, 2.0, pxu)) * 0.6 + lc * door * 0.15;
    // Each open cell of the band has its own light.
    int face = clamp(int(vLmInfo.z + 0.5), 0, 6) * 2;
    if (dot(N.xz, PD_FACE[face].zw) < 0.0) face++;
    vec4 FF = PD_FACE[face];
    if (dot(N.xz, FF.zw) > 0.9) {
      int bay = pdFind(face, dot(L.xz - FF.xy, vec2(FF.w, -FF.z)));
      float lit = pdBandLit(face, bay);
      // Each opening is washed from a fitting at its foot and another under its head.
      vec2 b0 = pdBay(face, bay / 2 * 2), b1 = pdBay(face, bay / 2 * 2 + 1);
      float bx = (dot(L.xz - FF.xy, vec2(FF.w, -FF.z)) - b0.x) / (b0.y + b1.y) - 0.5;
      float hh = max(h, 0.0), hc = max(PD_OPEN - h, 0.0);
      float cone = exp(-bx * bx * 14.0 / (0.3 + hh * 0.4)), down = exp(-bx * bx * 14.0 / (0.3 + hc * 0.4));
      float shape = 0.15 + 1.8 * exp(-hh / 2.6) * cone + 1.0 * exp(-hc / 1.6) * down;
      shape = mix(shape, 0.7, smoothstep(0.6, 2.0, pxu));
      em = lc * (alb * 0.6 + 0.035) * lit * shape * 1.5 + lc * door * 0.05 * lit;
      lmBakeLight *= 0.4 * lit * (0.5 + shape);
    }
  } else if (role == 7) { // crown and gallery glazing; uv.x metres, lmU0.y floor height, lmU0.z storey
    float h = L.y - lmU0.y;
    float H = lmU0.z;
    float fy = mod(h, H);
    float fr = clamp(max(pdGrid(uv.x, 1.4, 0.04, pxu), max(pdGrid(h, H, 0.15, pxv), pdLine(fy - H * 0.72, 0.03, pxv))), 0.0, 1.0);
    vec2 pid = vec2(floor(uv.x / 1.4), floor(h / H));
    float ph = lmH(pid + vLmInfo.z);
    float rw = 7.0;
    float r = lmH(vec2(floor(uv.x / rw), pid.y + vLmInfo.z));
    vec3 rm = vec3(0.45, 0.0, 0.5);
    if (res > 0.0) rm = mix(rm, pdRoom(vec2(mod(uv.x, rw), fy), normalize(rd), vec3(rw, H, 6.0), r), res);
    alb = mix(vLmColor.rgb * (0.8 + 0.4 * rm.x) * (0.95 + 0.1 * ph), t2.rgb, fr);
    glass = 1.0 - fr; gRough = 0.06 + 0.04 * ph; gMetal = mix(t2.w, 0.95, fres);
    tilt = (vec2(ph, fract(ph * 7.0)) - 0.5) * 0.02;
    em = lc * step(r, t4.x) * (rm.x + rm.y * 0.4) * (1.0 - fr) * (0.6 + 0.6 * fract(r * 5.0));
    // Glazing under the gallery stays dim.
    if (vLmInfo.z > 1.5 && vLmInfo.z < 2.5 && H < 5.0 && L.y < PD_TOP + 6.5 && pdLoc(PD_TW[2], L.xz).x > -10.0) em *= 0.1;
  } else if (role == 8) { // gridded bridge cladding; uv.y = height above the soffit
    float g = max(pdGrid(uv.x, 1.2, 0.025, pxu), pdGrid(uv.y, 0.975, 0.025, pxv));
    float ph = lmH(floor(uv / vec2(1.2, 0.975)));
    alb *= (0.9 + 0.2 * ph * (1.0 - smoothstep(0.3, 1.0, px))) * (1.0 - 0.4 * g);
    alb *= 1.0 - 0.15 * pdStreak(uv.x, 3.9 - uv.y, 2.5, px);
    alb = mix(alb, alb * 1.8, pdIn(uv.y, 3.5, 9.0, pxv));
    roughnessFactor = 0.45 + 0.25 * ph;
    em = lc * alb * 2.0 * exp(-max(3.9 - uv.y, 0.0) / 0.45);
  } else if (role == 9) { // soffit with downlights; uv in metres; lmU0.y spacing
    float s = lmU0.y;
    vec2 q = uv / s, id = floor(q);
    float rr = length((fract(q) - 0.5) * s);
    float rad = max(0.12, px * 0.8);
    float lamp = (1.0 - smoothstep(rad * 0.6, rad * 1.3, rr)) * min(1.0, 0.03 / (rad * rad));
    lamp = mix(lamp, 0.03 / (s * s), smoothstep(0.8, 2.0, px));
    float halo = mix(exp(-rr / (s * 0.3)), 0.3, smoothstep(0.8, 2.0, px));
    alb *= 1.0 - 0.25 * max(pdGrid(uv.x, s, 0.02, pxu), pdGrid(uv.y, s, 0.02, pxv));
    em = lc * alb * (0.3 + halo) + lc * lamp * 6.0;
    if (lmU0.z > 0.5) { // encased bridge trusses: a plain dark underside with faint panel joints
      alb = diffuseColor.rgb * (0.92 + 0.16 * lmN(uv * 0.3)) * (1.0 - 0.18 * max(pdGrid(uv.x, 3.0, 0.03, pxu), pdGrid(uv.y, 2.4, 0.03, pxv)));
      lmOcc = 0.6;
    }
    day = lc * lamp * t5.w * (1.0 - uLmNight);
  } else if (role == 10) { // sky garden deck; uv = (along, across) in metres; phase picks the theme
    int th = int(vLmInfo.z + 0.5);
    vec2 q = uv;
    float fine = 1.0 - smoothstep(0.05, 0.3, px);
    float g1 = lmN(q * 0.4 + float(th)), g2 = mix(0.5, lmN(q * 5.0), fine);
    float rowb = floor(q.y / 0.16);
    float bn = lmH(vec2(floor(q.x / 2.4 + lmH(vec2(rowb, 1.0))), rowb));
    vec3 wood = vLmColor.rgb * (1.0 + (bn - 0.5) * 0.25 * fine) * (0.9 + 0.2 * g1) * (1.0 - 0.25 * pdGrid(q.y, 0.16, 0.006, pxv));
    vec3 grass = vec3(0.085, 0.12, 0.045) * (0.88 + 0.24 * g1) * (0.8 + 0.4 * g2);
    float tile = lmH(floor(q / 0.6));
    vec3 stone = mix(vec3(0.11, 0.115, 0.12), vec3(0.2, 0.2, 0.2), mix(0.2, step(0.8, tile), fine)) * (0.92 + 0.16 * g1);
    float lawn = 0.0, blue = 0.0, hard = 0.0, rim = 0.0;
    vec3 base = wood;
    float wob = sin(q.x * 0.22 + float(th)) * 0.8;
    if (lmU0.y > 0.5) { // 26th storey: two-lane track along the outer edge, uv.y = 0 on the outer edge
      float tr = q.y - 4.2;
      float track = pdIn(tr, -1.5, 1.5, pxv);
      vec3 red = vec3(0.3, 0.08, 0.06) * (0.9 + 0.2 * g2);
      red = mix(red, vec3(0.6), pdLine(tr, 0.04, pxv));
      base = mix(wood, red, track); hard = track;
      float inner = pdIn(q.y, 6.8, 15.2, pxv) * pdIn(q.x, 3.0, 29.0, pxu);
      if (th == 3) { // play mounds
        float m = length(vec2((q.x - 16.0) / 11.0, (q.y - 11.0) / 4.5));
        lawn = 1.0 - smoothstep(0.98, 1.02, m);
        float hollow = 1.0 - smoothstep(0.9, 1.1, length(vec2((q.x - 16.0) / 7.0, (q.y - 11.0 + wob) / 2.6)));
        base = mix(base, vec3(0.14, 0.12, 0.09) * (0.9 + 0.2 * g2), hollow); lawn *= 1.0 - hollow; hard = max(hard, hollow);
      } else if (th == 5) { // climbing net and gym
        float a = pdIn(q.x, 3.0, 15.0, pxu) * inner, c = pdIn(q.x, 17.0, 29.0, pxu) * inner;
        float sw = step(0.0, sin(q.x * 0.5 + q.y * 0.4));
        base = mix(base, mix(vec3(0.3, 0.14, 0.07), vec3(0.34, 0.25, 0.1), sw) * (0.9 + 0.2 * g2), a);
        base = mix(base, vec3(0.32, 0.16, 0.07) * (0.9 + 0.2 * g2), c);
        hard = max(hard, max(a, c));
      }
    } else if (th == 1) { // lawn strip beside the walk
      lawn = pdIn(q.y, 1.6, 5.8 + wob * 0.4, pxv) * pdIn(q.x, -14.0, 14.0, pxu);
    } else if (th == 2) { // mound lawn
      lawn = 1.0 - smoothstep(0.98, 1.02, length(vec2((q.x - ${f(MOUND.u)}) / ${f(MOUND.ru + 1.5)}, (q.y - ${f(MOUND.d)}) / ${f(MOUND.rd + 0.3)})));
    } else if (th == 3) { // grey paving
      base = stone; hard = 1.0;
    } else if (th == 4) { // curved blue pad along the railing, lawn island opposite
      float pr = length(vec2((q.x - ${f(PAD.x)}) / ${f(PAD.r)}, q.y / ${f(PAD.d)}));
      float pw = max(px / 6.0, 0.002);
      blue = 1.0 - smoothstep(1.0 - pw, 1.0 + pw, pr);
      float lr = length(vec2((q.x - ${f(ISLE.x)}) / ${f(ISLE.rx)}, (q.y - ${f(ISLE.y)}) / ${f(ISLE.ry)}));
      lawn = 1.0 - smoothstep(0.99, 1.01, lr);
      rim = (1.0 - smoothstep(1.0, 1.05, pr)) * (1.0 - blue);
    } else if (th == 5) { // play surface
      float a = 1.0 - smoothstep(0.99, 1.01, length(vec2((q.x - 1.0) / 10.0, (q.y - 5.2) / 3.8)));
      base = mix(wood, vec3(0.13, 0.1, 0.085) * (0.9 + 0.2 * g2), a); hard = a;
    } else if (th == 6) { // meadow
      lawn = pdIn(q.y, 1.6, 8.0 + wob, pxv) * pdIn(q.x, -14.0, 6.0, pxu);
    }
    alb = mix(mix(base, grass, lawn), t2.rgb * (0.95 + 0.1 * g1) * (0.94 + 0.12 * g2), blue);
    alb = mix(alb, t2.rgb * 0.55, rim);
    roughnessFactor = mix(mix(0.75, 0.95, lawn), 0.6, blue);
    lmScanMask = 1.0 - max(max(lawn, max(blue, rim)), hard);
    // Low light along the edges of the decks.
    float edge = 20.0;
    if (lmU0.y > 0.5) edge = min(q.y, 18.0 - q.y) - 2.0;
    else if (th == 4) edge = min(q.y, 18.0 - q.y);
    else if (th == 0 || th == 3) edge = 10.0 - abs(q.y - 11.0);
    else edge = 10.5 - q.y;
    em = lc * alb * (0.18 + 0.9 * exp(-max(edge, 0.0) / 1.8));
  } else if (role == 11) { // striped podium cladding; uv.x metres along the wall
    float u = uv.x + vLmInfo.z * 13.0;
    // Uneven stripes from two interleaved rhythms.
    float a = floor(u / 1.1), fa = fract(u / 1.1);
    float ha = lmH(vec2(a, 3.0));
    float cut = 0.25 + 0.5 * fract(ha * 7.0);
    float sub = step(cut, fa) * step(0.3, fract(ha * 3.0));
    float k = fract(ha * 11.0 + sub * 0.37);
    vec3 c = k < 0.4 ? vLmColor.rgb : k < 0.78 ? t2.rgb : vec3(0.03, 0.033, 0.037);
    float gap = max(pdGrid(u, 1.1, 0.03, pxu), pdLine((fa - cut) * 1.1, 0.02, pxu) * step(0.3, fract(ha * 3.0)));
    float aa = 1.0 - smoothstep(0.2, 0.8, pxu);
    vec3 avg = (vLmColor.rgb * 0.38 + t2.rgb * 0.38 + vec3(0.033) * 0.24);
    alb = mix(avg, c * (1.0 - 0.6 * gap), aa);
    alb *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 1.2, L.y - lmU0.y));
    alb *= 1.0 - 0.1 * pdStreak(u, 7.5 - L.y, 3.0, px);
    roughnessFactor = 0.55 + 0.2 * ha;
    float d = (fract(u / 7.0) - 0.5) * 7.0;
    float h = max(L.y, 0.0);
    float cone = exp(-d * d / (0.3 + h * h * 0.12)) * exp(-h / 3.0) * step(0.5, lmH(vec2(floor(u / 7.0), 8.0)));
    em = lc * alb * mix(cone, 0.12, smoothstep(0.8, 2.5, pxu));
  } else if (role == 12) { // shopfront glazing; uv = (metres, height above floor); lmU0.y room width, lmU0.z height
    float rw = lmU0.y, H = lmU0.z;
    float id = floor(uv.x / rw), rx = uv.x - id * rw;
    float r = lmH(vec2(id, t4.y + vLmInfo.z));
    float fr = clamp(max(max(pdGrid(rx, rw / 4.0, 0.04, pxu), pdLine(uv.y - 2.5, 0.04, pxv)), 1.0 - pdIn(rx, 0.15, rw - 0.15, pxu)), 0.0, 1.0);
    vec3 rm = vec3(0.5, 0.05, 0.5);
    float near = 1.0 - smoothstep(0.15, 0.6, px);
    if (near > 0.0) rm = mix(rm, pdRoom(vec2(rx, uv.y), normalize(rd), vec3(rw, H, 6.0 + 4.0 * r), r), near);
    alb = mix(vLmColor.rgb * (0.7 + 0.8 * rm.x), t2.rgb, fr);
    glass = 1.0 - fr; gRough = 0.06; gMetal = mix(t2.w, 0.95, fres);
    vec3 tone = mix(lc, t6.rgb, fract(r * 5.1));
    em = tone * step(r, t4.x) * (rm.x + rm.y * 0.6) * (1.0 - fr) * (0.6 + 0.6 * fract(r * 3.3));
    day = tone * rm.x * t5.w * (1.0 - fr) * (1.0 - uLmNight);
  } else if (role == 13) {
    float n = lmN(L.xz * 0.7 + L.y * 0.6);
    alb *= 0.93 + 0.14 * n;
    alb *= 1.0 - lmU0.y * (1.0 - smoothstep(0.0, 1.0, L.y));
    roughnessFactor = clamp(roughnessFactor + (n - 0.5) * 0.2, 0.2, 1.0);
    em = lc * alb * (0.6 + 0.8 * lmN(L.xz * 0.2 + L.y * 0.1));
    if (lmU0.z > 4.5) { // water tank with banded panels
      alb *= 1.0 - 0.25 * max(pdGrid(L.y, 1.4, 0.03, pxv), pdGrid(uv.x, 1.2, 0.02, pxu));
      lmOcc = 0.8;
      em = lc * alb * 0.8;
    } else if (lmU0.z > 3.5) em = lc * alb;
    else if (lmU0.z > 2.5) em = lc * alb * (0.2 + 3.0 * exp(-max(PD_TOP + 6.5 - L.y, 0.0) / 1.2));
    else if (lmU0.z > 1.5) { // gallery soffit
      vec2 g = (fract(L.xz / 4.0) - 0.5) * 4.0;
      em = lc * alb * (0.8 + 0.5 * exp(-dot(g, g) / 1.5));
      lmOcc = 0.6;
    } else if (lmU0.z > 0.5) {
      lmOcc = 0.75;
      // Hold the night level of the service balconies.
      alb *= mix(1.4, 0.6, smoothstep(0.05, 0.6, uLmNight));
      em = lc * alb * 1.4;
    }
  } else if (role == 14) {
    em = lc * (0.8 + 0.4 * lmH(floor(L.xz / 2.0)));
    day = lc * lmU0.y * (1.0 - uLmNight);
  } else if (role == 15) { // paving with a scatter of pale tiles
    vec2 q = uv;
    vec2 id = floor(q / 0.4);
    float fine = 1.0 - smoothstep(0.06, 0.3, px);
    float h = lmH(id);
    float pale = step(0.9, h) * lmU0.y;
    float small = lmH(floor(q / 0.1)) - 0.5;
    alb *= (1.0 + (fract(h * 7.0) - 0.5) * 0.14 * fine + small * 0.12 * (1.0 - smoothstep(0.02, 0.08, px))) * (0.92 + 0.16 * lmN(q * 0.15));
    alb = mix(alb, t2.rgb, mix(0.1 * lmU0.y, pale, fine));
    if (lmU0.z > 1.5) { // staggered pale slabs on the deck walks
      vec2 c = vec2(q.x / 1.2 + floor(q.y / 0.4) * 0.5, q.y / 0.4);
      float k = step(0.72, lmH(floor(c))) * step(fract(c.x), 0.5);
      alb = mix(vLmColor.rgb * (0.92 + 0.16 * lmN(q * 0.15)), t2.rgb, mix(0.14, k, fine));
    } else if (lmU0.z > 0.5) { // small pavers with cross bands on the promenade
      vec2 c = vec2(q.y / 0.2 + floor(q.x / 0.1) * 0.5, q.x / 0.1);
      float pv = 1.0 - smoothstep(0.03, 0.12, px);
      float band = pdGrid(q.x, 3.0, 0.3, pxu);
      band = max(band, pdGrid(q.x + 1.5, 3.0, 0.08, pxu) * 0.8);
      alb = mix(alb, t2.rgb * (0.92 + 0.16 * lmN(q * 0.4)), band) * (1.0 + (lmH(floor(c)) - 0.5) * 0.22 * pv);
      alb *= 1.0 - 0.18 * max(pdGrid(c.x * 0.2, 0.2, 0.005, pxv), pdGrid(q.x, 0.1, 0.005, pxu));
    }
    alb *= 1.0 - 0.2 * max(pdGrid(q.x, 0.1, 0.004, pxu), pdGrid(q.y, 0.1, 0.004, pxv));
    roughnessFactor = clamp(roughnessFactor + (h - 0.5) * 0.15 * fine, 0.3, 1.0);
    em = lc * alb * (0.5 + lmN(L.xz * 0.15));
  } else if (role == 16) { // modelled interiors
    float fall = 0.7 + 0.5 * lmN(L.xz * 0.5);
    vec3 tone = mix(lc, t6.rgb, fract(vLmInfo.z));
    em = tone * alb * fall;
    day = tone * alb * fall * t5.w * (1.0 - uLmNight);
  } else if (role == 18) { // court; uv centred, x along the length
    vec2 q = abs(uv);
    float ln = max(pdLine(max(q.x - 14.0, q.y - 7.5), 0.05, px), pdLine(uv.x, 0.05, pxu));
    ln = max(ln, pdLine(length(uv) - 1.8, 0.05, px));
    float key = pdIn(q.x, 8.2, 14.0, pxu) * pdIn(uv.y, -2.45, 2.45, pxv);
    ln = max(ln, pdLine(max(abs(q.x - 11.1) - 2.9, q.y - 2.45), 0.05, px));
    float arc = length(vec2(min(q.x - 12.4, 0.0), uv.y)) - 6.75;
    ln = max(ln, pdLine(arc, 0.05, px) * step(q.x, 14.0));
    float inside = pdIn(max(q.x - 14.0, q.y - 7.5), -99.0, 0.0, px);
    vec3 c = mix(t2.rgb, vec3(0.2, 0.2, 0.2), pdIn(arc, -99.0, 0.0, px));
    c = mix(c, vec3(0.3, 0.1, 0.09), key);
    c = mix(c, vec3(0.2, 0.2, 0.2), pdIn(length(uv), -9.0, 1.8, px));
    alb = mix(alb, c, inside) * (0.92 + 0.16 * lmN(uv * 0.5));
    alb = mix(alb, vec3(0.6), clamp(ln, 0.0, 1.0) * 0.8);
    em = lc * alb * 0.5;
  } else if (role == 20) { // chequered wall tiles
    vec2 c = floor(uv / 0.4);
    float k = lmH(c);
    float fine = 1.0 - smoothstep(0.1, 0.5, px);
    alb = mix(alb, t2.rgb, mix(0.4, step(0.6, k), fine)) * (1.0 + (fract(k * 13.0) - 0.5) * 0.3 * fine);
    em = lc * alb * 0.6;
  } else if (role == 21) { // play surfacing with soft colour patches
    float w = sin(uv.x * 0.45 + vLmInfo.z) * 1.5 + uv.y;
    alb = mix(alb, t2.rgb, pdIn(w, -1.0, 9.0, px));
    alb = mix(alb, vec3(0.1, 0.2, 0.14), pdIn(length(uv - vec2(3.0, 1.0)), -9.0, 2.2, px)) * (0.9 + 0.2 * lmN(uv * 3.0));
    em = lc * alb * 0.5;
  } else if (role == 19) { // planted wall or lawn
    vec2 q = abs(N.y) > 0.5 ? L.xz : vec2(dot(L, T), L.y);
    float a = lmN(q * 0.3), b = mix(0.5, lmN(q * 3.0), res), c = mix(0.5, lmN(q * 11.0), 1.0 - smoothstep(0.02, 0.1, px));
    alb *= (0.8 + 0.4 * a) * (0.75 + 0.5 * b) * (0.8 + 0.4 * c);
    alb = mix(alb, alb * vec3(1.25, 1.1, 0.8), smoothstep(0.55, 0.8, lmN(q * 0.12 + 3.0)) * 0.5);
    #if LM_TIER >= 2
    tilt = (vec2(lmN(q * 7.0), lmN(q * 7.0 + 5.0)) - 0.5) * 0.5 * res;
    normal = normalize(lmN0 + lmTg * tilt.x + lmBt * tilt.y);
    #endif
    if (lmU0.y > 0.5) { // creeper: clumps of leaves with darker gaps between them
      float cl = lmN(q * 4.0) * 0.6 + lmN(q * 13.0) * 0.4;
      float leaf = mix(0.5, cl, 1.0 - smoothstep(0.05, 0.3, px));
      alb = diffuseColor.rgb * mix(0.35, 1.5, smoothstep(0.3, 0.7, leaf)) * mix(vec3(0.85, 1.0, 0.9), vec3(1.25, 1.1, 0.75), lmN(q * 1.7));
      lmOcc = mix(0.5, 1.0, smoothstep(0.3, 0.6, leaf));
    }
    em = lc * alb * 0.5;
  }

  // Light and shade across the whole estate.
  if (role != 14 && role != 16 && role != 12) {
    int own = -1; float best = 1e9; vec2 q = vec2(0.0);
    for (int i = 0; i < 7; i++) {
      vec2 c = pdLoc(PD_TW[i], L.xz), e = abs(c) - PD_TX[i].xy;
      float d = max(e.x, e.y);
      if (d < best) { best = d; own = i; q = c; }
    }
    if (best > 1.6 || L.y < PD_BASE - 0.5) own = -1;
    vec3 S = pdSunDir();
    float high = smoothstep(PD_BASE - 4.0, PD_BASE + 2.0, L.y);
    float dusk = smoothstep(0.05, 0.6, uLmNight);
    float sky = mix(1.0, pdMassSky(L + N * 0.5, N, own), mix(0.5, 1.0, high));
    float vis = 1.0;
    if (uLmNight < 0.9 && S.y > 0.02 && dot(N, S) > 0.0) {
      vis = pdMassSun(L + N * 0.8, S, own);
      if (own >= 0 && L.y < PD_TOP) {
        // Inside a gable recess the sun must pass through its mouth.
        vec2 G = q.x < 0.0 ? PD_TG[own].xy : PD_TG[own].zw;
        float depth = PD_TX[own].x - abs(q.x);
        if (depth > 0.05 && abs(q.y) < G.x + 0.05 && (L.y < PD_MID || L.y > PD_MID + PD_BAND)) {
          vec2 d = pdDir(PD_TW[own], S.xz);
          float out_ = d.x * sign(q.x);
          if (out_ > 0.02) {
            float t = depth / out_;
            float ceilY = L.y < PD_MID ? PD_MID : PD_TOP - PD_F;
            vis *= pdIn(q.y + d.y * t, -G.x, G.x, 0.3) * (1.0 - smoothstep(ceilY - 0.2, ceilY + 0.2, L.y + S.y * t));
          } else vis = 0.0;
        }
      }
    }
    pdSun *= mix(0.06, 1.0, vis);
    // After sunset, reveal sides fall off against the fronts.
    if ((role == 2 || role == 6) && lmU0.y > 0.5 && lmU0.y < 1.5) pdFill *= mix(1.0, 0.65, dusk);
    // Faces turned toward the brighter side of the sky read lighter, most of all at dusk and from afar.
    float key = pdKey(N), wall = 1.0 - abs(N.y), afar = smoothstep(60.0, 220.0, distance(cameraPosition, vLmWorld));
    float form = mix(1.0, mix(mix(1.4, 1.8, key), mix(mix(0.8, 0.5, afar), 1.5, key), dusk), wall * high);
    // Plain gable ends read a step darker than the long faces.
    if (role == 3) form *= mix(0.97, 0.85, dusk);
    float under = N.y < -0.5 ? mix(1.0, 0.75, high) : 1.0;
    // Gable recesses and the walkway behind the band see little sky.
    if (own >= 0 && L.y < PD_TOP - 0.1) {
      vec2 G = q.x < 0.0 ? PD_TG[own].xy : PD_TG[own].zw;
      float inG = PD_TX[own].x - abs(q.x), inF = PD_TX[own].y - abs(q.y);
      if (L.y > PD_MID && L.y < PD_MID + PD_BAND) sky *= 1.0 - 0.5 * smoothstep(1.0, 4.0, min(inG, inF));
      else if (abs(q.y) < G.x + 0.1) sky *= 1.0 - 0.35 * smoothstep(0.3, G.y, inG);
    }
    // Lower storeys see less sky.
    float up = smoothstep(PD_BASE, PD_TOP, L.y);
    form *= mix(1.0, mix(mix(0.95, 0.75, dusk), 1.1, up), wall * high);
    pdDirK = mix(1.0, sky, 0.2 * (1.0 - dusk)) * mix(1.0 + 0.28 * high, form * sky, dusk);
    // White render stays close to neutral in warm sunlight.
    if (role == 2 || role == 3 || role == 6 || role == 1 || role == 17) pdCool = 0.75 * high * (1.0 - dusk) * (1.0 - 0.4 * glass);
    pdFill *= sky * form * under;
    {
      float pk = dusk * high;
      // Pale piers against deeper glazing. The evening sky stage reads albedo and occlusion.
      float fillK = mix(1.0, role == 1 ? mix(PLK_C.y, PLK_C.x, clamp(lmU0.y * (1.0 - glass), 0.0, 1.0)) : role == 17 && lmU0.y < 2.5 ? PLK_C.y : PLK_C.x, pk);
      alb *= fillK * mix(vec3(1.0), vec3(1.08, 1.0, 0.88), PLK_C.z * pk);
#ifdef SR_LIT
      srAO *= min(fillK, 1.0);
#endif
      if (role != 1) em = mix(em, dot(em, vec3(0.3, 0.6, 0.1)) * vec3(1.1, 1.0, 0.85), PLK_A.w * 0.6 * pk);
    }
    pdSpec = mix(1.0, sky * form * under, 0.9) * mix(1.0, 0.6, dusk * high);
    if (role == 1) pdSpec *= 1.0 - 0.5 * glass * smoothstep(0.025, 0.09, min(pxu, pxv));
    // After sunset the towers take a neutral, slightly warm light from the city around them.
    pdGrey = mix(0.45, 0.65, dusk) * high;
    pdFillC = mix(vec3(1.0), mix(vec3(1.02, 1.0, 0.98), vec3(1.02, 1.0, 0.98), key), wall * high * 0.5 * (1.0 - dusk));
    pdFillC *= mix(vec3(1.0), mix(vec3(0.88, 0.97, 1.12), vec3(1.08, 1.0, 0.92), key), wall * high * dusk);
    // Sky caught by the glazing, stronger toward the top of each shaft.
    if (role == 1 && dusk < 1.0) {
      float cloud = lmN(vec2(dot(L.xz, T.xz) * 0.04, L.y * 0.03) + V.xz * 3.0);
      day += vec3(0.62, 0.85, 1.0) * glass * lmOcc * sky * (0.016 + 0.07 * up * (0.2 + 1.3 * cloud)) * (0.5 + 0.8 * clamp(dot(alb, vec3(0.3, 0.6, 0.1)) / 0.2, 0.0, 1.2)) * (1.0 - dusk) * lmDisplay();
    }
  }

  if (glass > 0.0) {
    glass = clamp(glass, 0.0, 1.0);
    metalnessFactor = mix(metalnessFactor, gMetal, glass);
    roughnessFactor = mix(roughnessFactor, gRough, glass);
    normal = normalize(lmN0 + (lmTg * tilt.x + lmBt * tilt.y) * glass);
    lmScanMask = 1.0 - glass;
    #if !defined(USE_ENVMAP) && !defined(SR_LIT)
    metalnessFactor *= 0.35; roughnessFactor = max(roughnessFactor, 0.3);
    #endif
  }
  diffuseColor.rgb = max(alb, vec3(0.0));
  totalEmissiveRadiance = max(totalEmissiveRadiance + em * on * vLmInfo.y + day - lmEmit, vec3(0.0));
}
`;

const LIT_CODE = /* glsl */`
reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722)) * vec3(0.84, 1.01, 1.22), pdCool) * pdSun * pdDirK;
reflectedLight.directSpecular *= mix(0.15, 1.0, pdSun);
reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722))), pdGrey) * pdFill * pdFillC;
reflectedLight.indirectSpecular *= pdSpec;
`;

export const pdUber = extendUber({ id: 'pinnacle-duxton-look', pars: PARS, code: CODE, lit: LIT_CODE, uniforms: { uPdFace: { value: facadeTexture() } } });

// Clear glass for shopfronts and open railings. lmU0.x = 1 draws vertical railing bars.
export const pdGlass = extendUber({
  id: 'pinnacle-duxton-glass',
  pass: 'glass',
  code: /* glsl */`
float facing = clamp(abs(dot(lmN0, normalize(vViewPosition))), 0.0, 1.0);
float night = smoothstep(0.0, 0.7, uLmNight);
if (lmU0.x > 0.5) {
  float per = lmU0.y, hw = lmU0.z;
  float px = max(fwidth(vLmUv.x), 1e-4);
  float d = abs(fract(vLmUv.x / per) - 0.5) * per;
  float e = max(hw, px * 0.5);
  float bar = clamp(0.5 - (d - e) / px, 0.0, 1.0) * (hw / e);
  bar = mix(bar, 2.0 * hw / per, smoothstep(0.3, 0.8, px / per));
  diffuseColor.rgb = vLmColor.rgb;
  diffuseColor.a = clamp(bar, 0.0, 1.0);
  roughnessFactor = 0.5; metalnessFactor = 0.1;
  totalEmissiveRadiance = t3.rgb * vLmColor.rgb * night * uLmGlow * (1.0 - 0.6 * clamp(vLmUv.y / 1.6, 0.0, 1.0)) * vLmInfo.y;
} else {
  float fres = pow(1.0 - facing, 3.0);
  vec2 pid = floor(vLmUv / vec2(1.5, 2.6));
  vec2 wob = (vec2(lmH(pid), lmH(pid + 5.0)) - 0.5) * 0.012;
  normal = normalize(lmN0 + lmTg * wob.x + lmBt * wob.y);
  metalnessFactor = mix(0.7, 1.0, fres);
  roughnessFactor = 0.06 + 0.04 * lmH(pid + 2.0);
  diffuseColor.rgb = vLmColor.rgb * 1.6;
  diffuseColor.a = clamp(mix(t6.w, 0.9, fres) * mix(1.0, 0.5, night), 0.0, 1.0);
  #if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metalnessFactor *= 0.35; roughnessFactor = 0.3;
  #endif
}
`,
});
pdGlass.userData.singlePass = true;
