// Surveyed garden paving and lighting over the whole of supertree-loop. Fixtures are placed from route
// and planting data and evaluated per pixel on the path. Foliage takes the same lamps through the garden
// light kit, and karts, people and everything else through an overlay on the shared route light field.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { addLights, addMovingLight, bindSharedUniforms, env, extendMaterial, fogGlsl, type RenderSystem } from '../../../../render/lighting/shared';
import { fieldGrade, fieldInput, fieldOnTrack, setFieldOverlay, type FieldFixture, type FieldOverlay } from '../../../../render/lighting/step/night-field/api';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { loadPbr, pbrUniforms } from '../../../../render/materials/pbr/store';
import { LOOKS, type Look } from '../../../../render/post/look';
import type { Track } from '../../../../sim/track';
import { Mesh3, add, lift, mul, norm, rng, sub, type V } from '../../../../tracks/supertree-loop/mesh';
import type { Relight } from '../../../../tracks/supertree-loop/site';
import type { Trackside } from '../../../trackside/types';
import { inPolygon } from '../../../vegetation/core/api';
import { denseHolds } from '../../../vegetation/dense/gate';
import { breathe } from '../../../vegetation/dense/stream';
import { dappleTexture } from '../../../vegetation/runtime/dapple';
import { addGardenLight, expectGardenLight, gardenPlants, type GardenFixture, type GardenLight, type GardenLook, type GardenPlant, type PlantUplight } from '../../kits/gardenlight';
import { CHINESE, paved } from '../../stretch/nature/plan';
import { glowMesh } from '../../stretches/causeway/fx';
import type { Fix, GardenSpan, Glow, Range, Scheme, SpanApi, Tree } from './span';
import { SPAN as GROVE, SYSTEM as GROVE_NAME } from '../../stretches/grove/span';

export interface Trial { stats: Record<string, unknown>; update(): void; dispose(): void }

/** Levels in exposed units, fitted to the measured dusk photographs. */
export const TUNE = {
  ev: -0.9, contrast: 1.0, bloom: 0.8,
  pool: 0.4, dim: 0.036, gain: 1, hostKeep: 0.03, grove: 0.3, groveDim: 0.2,
  field: 1.9, fieldAmb: 0.5, fill: 0.26, grain: 0.9, glow: 1.0, local: 1.0, wear: 1, wearK: 1.0, shadow: 0.8, shadowDim: 0.65,
};
/** Foliage under this exposure. */
export const LEAVES: Partial<GardenLook> = { gain: 1.7, saturation: 0.95, rolloff: 0.14, leaf: 1, bark: 0.8, reach: 200, engine: 0.15, shade: 1.0, green: 0.45, bed: 0.7, vary: 0.7 };

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const tint = (r: number, g: number, b: number): V => mul([r, g, b], 1 / lum([r, g, b]));
const f2 = (v: number) => v.toFixed(2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------------------------------------------------------------- survey
const TAR = 0, GREY = 1, BUFF = 2, PLAIN = 3, SETTS = 4, BLOCK = 5, SLAB = 6, DECK = 7, BARE = 8;
const WARM = tint(1.0, 0.86, 0.62), PALE = tint(1.0, 0.94, 0.8), GOLD = tint(1.0, 0.9, 0.58), AMBER = tint(1.0, 0.8, 0.5), LEAFWARM: V = [1, 0.8, 0.5];
const ALBEDO: V[] = [
  [0.125, 0.125, 0.128], [0.26, 0.258, 0.25], [0.34, 0.295, 0.25], [0.29, 0.278, 0.255], [0.11, 0.11, 0.11],
  [0.22, 0.218, 0.21], [0.21, 0.195, 0.175], [0.2, 0.165, 0.135], [0.11, 0.11, 0.11],
];

/** The survey's records over the whole lap. */
function schemes(A: Record<string, number>, len: number, deck: [number, number]): Scheme[] {
  const base: Omit<Scheme, 's0' | 's1'> = { ground: PLAIN, unit: [4, 4], over: 'swan', pole: 28, poleSide: 0, H: 6.6, reach: 6.4, lamp: WARM, bollard: 0, bollardSide: 0, up: 12, upSide: 0, beds: 1, dim: 1, gain: 1 };
  const shore = { ground: TAR, poleSide: -1, lamp: GOLD, bollard: 14, bollardSide: 1, up: 10, upSide: 0, beds: 1.2, dim: 2.1, gain: 1.05 };
  const east = { ground: GREY, unit: [4, 6] as [number, number], poleSide: 1, lamp: PALE, dim: 1.0, gain: 0.9 };
  const mast = { over: 'mast' as Scheme['over'], pole: 25, H: 9, reach: 6.5 };
  const old = { over: 'tree' as Scheme['over'], pole: 24, H: 7.5, reach: 6.2, lamp: GOLD, bollard: 12, dim: 1.35, gain: 0.92 };
  const out: Scheme[] = [];
  let s0 = 0;
  const run = (s1: number, o: Partial<Scheme>) => { out.push({ ...base, ...o, s0, s1 }); s0 = s1; };
  run(A.cf - 12, shore);
  run(A.cf + 24, { ...east, unit: [4, 5], poleSide: 0, lamp: GOLD, upSide: 1 });
  run(A['cf-x'] + 20, east);
  run(A.fork - 28, { ...east, ground: TAR, dim: 1.9, gain: 1.05 });
  run(A.fork + 17, east);
  run(GROVE[0], { ground: BLOCK, unit: [0.4, 0.2], over: 'canopy', pole: 12, poleSide: -1, H: 5.5, reach: 5, gain: 0.8, dim: 1.1 });
  run(A['grove-c'] - 60, { ...mast, ground: BARE, dim: 1.6 });
  run(A['grove-s'] - 43, { ...mast, ground: BARE, pole: 26, reach: 7, dim: 1.7, gain: 0.9 });
  run(GROVE[1], { ground: BARE, over: 'post', pole: 26, reach: 5.8, lamp: AMBER, dim: 1.5, gain: 1.0 });
  run(A.south + 69, { ...mast, unit: [3, 4] });
  run(A.sw + 32, { ...mast, unit: [6, 8], bollard: 12, bollardSide: 1 });
  run(A.w2 + 28, { over: 'post', H: 5.8, bollard: 12, bollardSide: -1, lamp: GOLD });
  run(A.w3 + 24, { ...old, ground: SLAB, unit: [0.6, 0.4], dim: 1.6 });
  run(A.w4 - 56, old);
  run(deck[0], { ...old, unit: [4, 5], pole: 30, bollardSide: 1, dim: 1.2 });
  run(deck[1], { ground: DECK, unit: [2.4, 0.15], over: 'post', H: 5.2, reach: 6.8, bollard: 6, dim: 1.6, gain: 0.75 });
  run(A.silver + 12, { ...old, unit: [4, 5], pole: 28, bollardSide: 1, lamp: WARM, dim: 1.1 });
  run(A.nw - 12, { ...old, ground: BUFF, unit: [1.8, 4], pole: 26, reach: 6.2, lamp: WARM, bollardSide: -1, up: 10, dim: 1.15, gain: 0.9 });
  run(len, { ...shore, poleSide: 0, bollard: 0 });
  return out;
}

/** Spans that keep the game's own look: the grove and the lake deck. */
const offSpans = (deck: Range): Range[] => [GROVE, deck];

/** Drop whole fittings from `g` whose foot `drop` picks. Pieces drawn one after another within 3.5 m count as one fitting. */
function dropFittings(g: Mesh3, drop: (p: V) => boolean) {
  const keep: number[] = [];
  let foot: V | null = null, gone = false;
  for (let i = 0; i < g.idx.length; i += 3) {
    const v = g.idx[i] * 3, p: V = [g.pos[v], g.pos[v + 1], g.pos[v + 2]];
    if (!foot || Math.hypot(p[0] - foot[0], p[2] - foot[2]) > 3.5) { foot = p; gone = drop(p); }
    if (!gone) keep.push(g.idx[i], g.idx[i + 1], g.idx[i + 2]);
  }
  g.idx = keep;
}

// ---------------------------------------------------------------- fixtures
const DOWN = 0, LOW = 1;
const FAR = 1.9;
/** A soft core that falls away gradually, with a faint wide spill. */
const pool = (q: number) => Math.exp(-1.8 * q * q) * (1 - ss(1.1, FAR, q)) + 0.05 * (1 - ss(0.5, FAR, q));
const reachOf = (f: Fix) => (f.kind === DOWN ? f.r * FAR * (1 + Math.hypot(...f.ax)) : f.r);
const centre = (f: Fix) => (f.kind === DOWN ? f.at : f.p);

function groundE(f: Fix, x: number, y: number, z: number) {
  if (f.kind === DOWN) {
    const ox = x - f.at[0], oz = z - f.at[2], k = Math.hypot(...f.ax) || 1e-4, ux = f.ax[0] / k, uz = f.ax[1] / k;
    const a = (ox * ux + oz * uz) / (1 + k), b = -ox * uz + oz * ux, q = Math.hypot(a, b) / f.r;
    return q < FAR ? f.I * pool(q) : 0;
  }
  const dx = f.p[0] - x, dy = f.p[1] - y, dz = f.p[2] - z, d2 = dx * dx + dy * dy + dz * dz, r2 = f.r * f.r;
  if (d2 >= r2) return 0;
  const d = Math.sqrt(d2) + 1e-4, w = (1 - (d2 / r2) ** 2) ** 2;
  return (f.I * w * Math.max(dy / d, 0)) / (d2 + 0.4);
}

/** Things bucketed by square cells. */
class Buckets<T> {
  private m = new Map<number, T[]>();
  private none: T[] = [];
  constructor(private c = 16) {}
  put(v: T, x: number, z: number, r = 0) {
    const c = this.c;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++)
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
        const k = i * 4096 + j; let l = this.m.get(k); if (!l) this.m.set(k, (l = [])); l.push(v);
      }
  }
  at(x: number, z: number): T[] { return this.m.get(Math.floor(x / this.c) * 4096 + Math.floor(z / this.c)) ?? this.none; }
}

const MAXK = 4, CELL = 8, PER = 4, ROW = 256, NEAR = 10;
const pack = (f: Fix) => [...f.p, f.r, ...mul(f.c, f.I), f.kind, ...f.at, f.dapple, ...f.ax, 0, 0];
function binFixtures(list: Fix[]) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const f of list) { const c = centre(f), r = reachOf(f); x0 = Math.min(x0, c[0] - r); z0 = Math.min(z0, c[2] - r); x1 = Math.max(x1, c[0] + r); z1 = Math.max(z1, c[2] + r); }
  const W = Math.ceil((x1 - x0) / CELL) + 1, H = Math.ceil((z1 - z0) / CELL) + 1;
  const cells: number[][] = Array.from({ length: W * H }, () => []);
  list.forEach((f, i) => {
    const c = centre(f), r = reachOf(f);
    for (let j = Math.floor((c[2] - r - z0) / CELL); j <= Math.floor((c[2] + r - z0) / CELL); j++)
      for (let k = Math.floor((c[0] - r - x0) / CELL); k <= Math.floor((c[0] + r - x0) / CELL); k++) {
        const cx = x0 + k * CELL, cz = z0 + j * CELL;
        if (Math.hypot(Math.max(cx, Math.min(cx + CELL, c[0])) - c[0], Math.max(cz, Math.min(cz + CELL, c[2])) - c[2]) < r) cells[j * W + k].push(i);
      }
  });
  // One texture: cells, then indices, then fixtures.
  const total = cells.reduce((n, c) => n + c.length, 0), i0 = W * H, f0 = i0 + Math.ceil(total / 4);
  const rows = Math.ceil((f0 + list.length * PER) / ROW), d = new Float32Array(rows * ROW * 4);
  let n = 0;
  cells.forEach((c, i) => { d[i * 4] = n; d[i * 4 + 1] = c.length; for (const v of c) d[i0 * 4 + n++] = v; });
  list.forEach((f, i) => d.set(pack(f), (f0 + i * PER) * 4));
  const t = new THREE.DataTexture(d, ROW, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
  return { tex: t, grid: new THREE.Vector4(x0, z0, W, H), base: new THREE.Vector2(i0, f0) };
}

const SHAPE_GLSL = /* glsl */ `
uniform vec4 gaK[${MAXK}]; uniform vec4 gaS[${MAXK}]; uniform vec4 gaT; uniform vec3 gaSky;
float gaBox(vec2 l, vec2 e, float r) { vec2 b = abs(l) - e + r; return length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - r; }
// One part of a kart, centred at c and spanning heights h, swept along the throw. The edge widens with height.
float gaPart(vec2 l, vec2 thr, vec2 c, vec2 h, vec2 e, float rad) {
  vec2 r = l - c;
  float t = clamp(dot(r, thr) / max(dot(thr, thr), 1e-3), h.x, h.y);
  float soft = 0.02 + 0.06 * t;
  return 1.0 - smoothstep(-soft, soft, gaBox(r - thr * t, e, rad));
}
// x: cast shadow from the one lamp that dominates at this kart. y: contact darkening.
vec2 gaKarts(vec3 P) {
  vec2 o = vec2(0.0);
  for (int i = 0; i < ${MAXK}; i++) {
    vec4 K = gaK[i]; vec2 r = P.xz - K.xz;
    if (dot(r, r) > 9.0 || abs(P.y - K.y) > 1.0) continue;
    vec4 D = gaS[i];
    vec2 F = vec2(-sin(K.w), -cos(K.w)), S = vec2(-F.y, F.x);
    vec2 l = vec2(dot(r, S), dot(r, F)), thr = vec2(dot(D.xy, S), dot(D.xy, F));
    float s = gaPart(l, thr, vec2(0.0), vec2(0.05, 0.4), vec2(0.68, 0.9), 0.22);
    s = max(s, gaPart(l, thr, vec2(0.0, 0.1), vec2(0.1, 0.35), vec2(0.5, 1.02), 0.3));
    s = max(s, gaPart(l, thr, vec2(0.0, -0.15), vec2(0.3, 0.95), vec2(0.27, 0.22), 0.2));
    s = max(s, gaPart(l, thr, vec2(0.0, -0.18), vec2(0.95, 1.22), vec2(0.16), 0.16));
    o.x = max(o.x, s * D.z);
    vec2 q = abs(abs(l) - vec2(0.6, 0.62));
    float tyre = 1.0 - smoothstep(0.0, 0.16, gaBox(q, vec2(0.13, 0.16), 0.05));
    float body = 1.0 - smoothstep(-0.15, 0.3, gaBox(l, vec2(0.5, 0.85), 0.25));
    o.y = max(o.y, max(tyre * 0.85, body * 0.7) * D.w);
  }
  return o;
}
float gaPool(float q) { return exp(-1.8 * q * q) * (1.0 - smoothstep(1.1, ${FAR.toFixed(1)}, q)) + 0.05 * (1.0 - smoothstep(0.5, ${FAR.toFixed(1)}, q)); }
// Light one fixture puts on P. q returns the place in a downlight's pool.
float gaOne(vec3 P, vec3 N, bool ground, vec4 A, vec4 B, vec4 C, vec2 ax, out float q) {
  vec3 v = A.xyz - P; float d2 = dot(v, v), d = sqrt(d2) + 1e-4; vec3 L = v / d;
  q = 0.0;
  if (B.w < 0.5) {
    float k = max(length(ax), 1e-4); vec2 u = ax / k, o = P.xz - C.xz;
    q = length(vec2(dot(o, u) / (1.0 + k), dot(o, vec2(-u.y, u.x)))) / A.w;
    if (q > ${FAR.toFixed(1)}) return 0.0;
    return gaPool(q) * (ground ? clamp(dot(N, L) / max(L.y, 0.4), 0.0, 1.6) : clamp(dot(N, L) * 0.8 + 0.2, 0.0, 1.0) * smoothstep(0.0, 2.0, v.y));
  }
  float w = d2 / (A.w * A.w); if (w >= 1.0) return 0.0;
  w = 1.0 - w * w; w *= w;
  return w * (ground ? max(dot(N, L), 0.0) : clamp(dot(N, L), 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.5, -L.y))) / (d2 + 0.4);
}
// Overlapping pools roll off, so two lamps never flood the path.
vec3 gaCap(vec3 E, float top) { float l = dot(E, vec3(0.2126, 0.7152, 0.0722)) / top; return l > 0.8 ? E * ((0.8 + 0.4 * (1.0 - exp(-(l - 0.8) / 0.4))) / l) : E; }
uniform vec2 gaSh;
vec3 gaShade(vec3 P, vec3 alb, vec3 E, vec3 amb) {
  vec2 k = gaKarts(P);
  return alb * (E * (1.0 - gaSh.x * k.x) + amb * (1.0 - gaSh.y * k.x)) * (1.0 - k.y);
}
`;

const LIGHT_GLSL = SHAPE_GLSL + /* glsl */ `
uniform highp sampler2D gaFix; uniform sampler2D gaDap; uniform vec4 gaGrid; uniform vec2 gaBase;
vec4 gaF(int i) { return texelFetch(gaFix, ivec2(i & ${ROW - 1}, i >> 8), 0); }
vec3 gaLight(vec3 P, vec3 N, bool ground) {
  ivec2 c = ivec2(floor((P.xz - gaGrid.xy) / ${CELL}.0));
  if (c.x < 0 || c.y < 0 || c.x >= int(gaGrid.z) || c.y >= int(gaGrid.w)) return vec3(0.0);
  ivec2 cell = ivec2(gaF(c.y * int(gaGrid.z) + c.x).xy + 0.5);
  vec3 E = vec3(0.0);
  for (int n = 0; n < cell.y; n++) {
    int k = cell.x + n, id = int(gaF(int(gaBase.x) + (k >> 2))[k & 3] + 0.5), i = int(gaBase.y) + id * ${PER};
    vec4 A = gaF(i), B = gaF(i + 1), C = gaF(i + 2);
    float q, e = gaOne(P, N, ground, A, B, C, gaF(i + 3).xy, q);
    // Leaves between a crown-hung lamp and the path break up the rim of its pool.
    if (C.w > 0.0 && ground && e > 0.01) {
      vec2 u = (P.xz - A.xz) / max(A.y - P.y, 2.0) * 0.7 + float(id) * 0.173;
      float g = textureLod(gaDap, u, 1.5).r;
      e *= mix(1.0, 0.45 + 0.9 * smoothstep(0.05, 0.45, g), C.w * smoothstep(0.25, 0.9, q));
    }
    E += B.rgb * e;
  }
  return E;
}
`;

/** The same light for a material that has no texture unit to spare: the fixtures nearest the view. */
const NEAR_GLSL = SHAPE_GLSL + /* glsl */ `
uniform vec4 gaN[${NEAR * PER}]; uniform vec4 gaG;
vec3 gaNear(vec3 P, vec3 N) {
  vec3 E = vec3(0.0);
  for (int i = 0; i < ${NEAR}; i++) {
    vec4 A = gaN[i * ${PER}]; if (A.w <= 0.0) break;
    vec4 B = gaN[i * ${PER} + 1]; float q;
    E += B.rgb * gaOne(P, N, true, A, B, gaN[i * ${PER} + 2], gaN[i * ${PER} + 3].xy, q);
  }
  return E;
}
`;

// ---------------------------------------------------------------- surfaces
const VERT = /* glsl */ `
attribute vec4 aRoad; varying vec4 vR; varying vec3 vW; varying vec3 vN;
void main() { vR = aRoad; vW = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

function groundFrag(list: Scheme[], len: number, ext: GardenSpan[]) {
  const own = ext.filter((x) => x.surface);
  const pick = list.map((s, i) => {
    // Neighbouring runs of one surface share it without a seam; the dim level eases across.
    const a = list[(i + list.length - 1) % list.length], b = list[(i + 1) % list.length];
    const lo = a.ground === s.ground && a.unit.join() === s.unit.join() ? '99.0' : `s - ${f2(s.s0)}`, hi = b.ground === s.ground && b.unit.join() === s.unit.join() ? '99.0' : `${f2(s.s1)} - s`;
    return `${i ? 'else ' : ''}${i < list.length - 1 ? `if (s < ${f2(s.s1)}) ` : ''}{ kind = ${s.ground}; sz = vec2(${f2(s.unit[0])}, ${f2(s.unit[1])}); seam = min(${lo}, ${hi}); }`;
  }).join('\n');
  const alb = ALBEDO.map((a) => `vec3(${a.map((v) => v.toFixed(3)).join(',')})`).join(',');
  return /* glsl */ `
varying vec4 vR; varying vec3 vW; varying vec3 vN;
uniform vec2 gaW; // x wear method (0 none, 1 scanned decals, 2 procedural), y amount
// Darken or tint by one scattered decal.
void mark(int id, vec2 p, vec2 cell, vec2 size, float chance, float seed, float amt, vec2 dx, vec2 dy, inout vec3 c) {
  vec3 r; vec2 u = pbrScatter(p, cell, size, chance, seed, r);
  if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) return;
  float rg = 0.8; pbrApplyDecal(pbrDecal(id, u, dx / size, dy / size), amt * gaW.y, c, rg);
}
${own.map((x) => x.glsl ?? '').join('\n')}
const vec3 ALB[${ALBEDO.length}] = vec3[${ALBEDO.length}](${alb});
float ln(float d, float w, float fw) { return clamp((w - abs(d)) / fw + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / fw); }
float band(float x, float a, float b, float fw) { return clamp((x - a) / fw + 0.5, 0.0, 1.0) * clamp((b - x) / fw + 0.5, 0.0, 1.0); }
float rel(PbrSample p, float k) { return clamp(1.0 + (dot(p.rel, vec3(0.333)) - 1.0) * k * gaT.w, 0.45, 1.7); }
float joints(vec2 uv, vec2 sz, vec2 fw, float w) { vec2 e = (0.5 - abs(fract(uv / sz) - 0.5)) * sz; return max(ln(e.x, w, fw.x), ln(e.y, w, fw.y)); }
void main() {
  vec3 G = normalize(vN);
  float d = vR.x, s = mod(vR.y, ${f2(len)}), hw = vR.z, e = hw - abs(d), dimK = vR.w;
  vec2 uv = vR.xy, dx = dFdx(uv), dy = dFdy(uv), fw = max(abs(dx) + abs(dy), vec2(1e-4));
  vec3 wx = dFdx(vW), wy = dFdy(vW);
  float fp = max(fw.x, fw.y);
  int kind = 0; float seam = 9.0; vec2 sz = vec2(4.0);
  ${pick}
  float dc = distance(vW.xz, vec2(${f2(CHINESE.x)}, clamp(vW.z, ${f2(CHINESE.z)}, ${f2(CHINESE.z1)}))) - ${f2(CHINESE.r)};
  if (kind == ${PLAIN} && s > 1100.0) { seam = min(seam, abs(dc)); if (dc < 0.0) kind = ${SETTS}; }
  const float M1 = 1.0 / 40.0, M2 = 1.0 / 9.0;
  vec4 m = mix(vec4(0.5), pbrMacro(vW.xz * M1, wx.xz * M1, wy.xz * M1), pbrReady()) - 0.5;
  vec4 m2 = mix(vec4(0.5), pbrMacro(vW.zx * M2 + 0.3, wx.zx * M2, wy.zx * M2), pbrReady()) - 0.5;
  vec3 alb = ALB[kind]; vec2 bn; float cav = 1.0;
  float top = ${f2(TUNE.pool)} / dot(alb, vec3(0.2126, 0.7152, 0.0722));
  if (kind == ${TAR} || kind == ${BARE}) {
    // Fine, even asphalt with a faint lengthwise seam.
    PbrSample a = pbrSample(PBR_ASPHALT_CITY, uv * 1.3, dx * 1.3, dy * 1.3);
    float g = rel(a, 0.85);
    alb *= g * (1.0 + m.r * 0.14 + m2.b * 0.04);
    alb *= 1.0 - 0.18 * ln(d - 0.4, 0.03, fw.x);
    bn = a.normal * 0.35;
    float wk = gaW.x > 0.5 ? gaW.y : 0.0;
    if (wk > 0.0) {
      // Wheel paths wander and come and go; dust gathers by the edge.
      float lane = abs(fract((d + 1.5 * m.r + 2.0) / 5.0) - 0.5) * 5.0;
      float path = (1.0 - smoothstep(0.1, 0.8, abs(lane - 0.7))) * smoothstep(-0.2, 0.25, m.g + m2.r * 0.5);
      alb *= 1.0 - 0.1 * path * wk;
      float dust = (1.0 - smoothstep(0.3, 2.2 + m2.r * 2.0, e)) * wk;
      if (gaW.x < 1.5) {
        PbrSample w = pbrSample(PBR_ASPHALT_WORN, uv * 0.7 + 3.0, dx * 0.7, dy * 0.7);
        alb *= mix(1.0, rel(w, 0.7), wk * (0.35 + 0.5 * smoothstep(-0.1, 0.3, m.b)));
        mark(PBRD_REPAIR_PATCH, uv, vec2(6.0, 16.0), vec2(2.0, 3.2), 0.5, 3.0, 0.6, dx, dy, alb);
        mark(PBRD_CRACK, uv + 1.3, vec2(4.0, 8.0), vec2(2.8), 0.6, 11.0, 1.0, dx, dy, alb);
        mark(PBRD_OIL, uv + 0.7, vec2(3.0, 7.0), vec2(1.0), 0.3, 5.0, 0.5, dx, dy, alb);
      } else {
        // A cut-in repair now and then, and a sealed transverse joint.
        vec2 rc = floor(uv / vec2(6.0, 24.0)); vec3 rh = pbrHash3(mod(rc, 400.0) + 31.0);
        if (rh.x < 0.4) {
          vec2 o = abs(uv - (rc + 0.3 + 0.4 * rh.yz) * vec2(6.0, 24.0)) - vec2(0.6 + rh.y, 1.0 + 2.0 * rh.z);
          float sd = max(o.x, o.y) + m2.g * 0.05;
          alb *= 1.0 - 0.2 * wk * (1.0 - smoothstep(-fp, fp, sd)); alb *= 1.0 - 0.25 * wk * ln(sd, 0.012, fp);
        }
        float tj = (fract((s + m2.r) / 37.0) - 0.5) * 37.0;
        alb *= 1.0 - 0.25 * wk * ln(tj, 0.015, fw.y);
      }
      alb = mix(alb, vec3(0.17, 0.155, 0.13) * g, 0.45 * dust);
    }
    if (kind == ${TAR}) {
      // Yellow edge lines 0.12 m wide, 1 m in, and now and then a group of transverse bars.
      float chip = (g - 1.0) * 0.08 * wk;
      float paint = ln(e - 1.0 + chip * 0.5, 0.06, fw.x);
      float grp = floor(s / 70.0), gs = s - grp * 70.0 - 20.0 - pbrHash(vec2(grp, 3.0)) * 20.0;
      if (gs > -0.5 && gs < 6.0 && s > 60.0 && s < ${f2(len - 90)}) paint = max(paint, band(mod(gs, 1.2), 0.0, 0.3, fw.y) * band(gs, 0.0, 5.5, fw.y) * step(1.06, e));
      paint *= clamp(0.85 + (g - 1.0) * 0.8 + m2.b * 0.4, 0.45, 1.0);
      vec3 yel = vec3(0.58, 0.38, 0.05);
      if (wk > 0.0) {
        // Faded paint, broken where tyres and grit have worn it.
        float worn = smoothstep(0.75, 1.15, g + m2.g * 0.9 + m.a * 0.5);
        paint *= mix(1.0, mix(0.45, 0.9, worn), wk);
        yel = mix(yel, vec3(0.42, 0.31, 0.11), wk);
      }
      alb = mix(alb, yel * mix(1.0, g, 0.4 + 0.4 * wk), paint);
      // Pale flush strip along the edge.
      float strip = 1.0 - smoothstep(0.45 - fw.x, 0.45 + fw.x, e);
      if (strip > 0.0) { PbrSample k = pbrSample(PBR_KERB, uv, dx, dy); alb = mix(alb, vec3(0.3, 0.29, 0.27) * rel(k, 0.8) * (1.0 - 0.4 * ln(abs(fract(s) - 0.5), 0.006, fw.y)), strip); }
    }
  } else if (kind == ${SETTS}) {
    // Small dark setts crossed by long angled bands of pale pebbles.
    PbrSample a = pbrSample(PBR_PAVING, uv, dx, dy);
    alb *= rel(a, 1.0) * (1.0 + m.r * 0.2); bn = a.normal * 0.5; cav = a.ao;
    vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * (vW.xz - vec2(${f2(CHINESE.x)}, ${f2(CHINESE.z)}));
    float b = ln((fract(q.x / 9.0 + 0.08 * sin(q.y * 0.25)) - 0.5) * 9.0, 0.22, fp);
    if (b > 0.0) { PbrSample p = pbrSample(PBR_GRAVEL, uv * 1.5, dx * 1.5, dy * 1.5); alb = mix(alb, vec3(0.34, 0.33, 0.3) * rel(p, 1.0), b); }
  } else if (kind == ${BLOCK} || kind == ${SLAB} || kind == ${DECK}) {
    // Units laid in staggered courses: concrete blocks, rough stone slabs or deck boards.
    bool deck = kind == ${DECK}, slab = kind == ${SLAB};
    vec2 w = slab ? uv + m2.rg * 0.12 : uv;
    float row = floor(w.y / sz.y);
    vec2 q = vec2(w.x / sz.x + (kind == ${BLOCK} ? 0.5 * mod(row, 2.0) : pbrHash(vec2(mod(row, 300.0), 5.0)) * 3.0), w.y / sz.y);
    vec2 id = floor(q), fr = fract(q), ed = (0.5 - abs(fr - 0.5)) * sz;
    vec3 h = pbrHash3(mod(id, 400.0) + 3.0);
    float near = 1.0 - smoothstep(0.15, 0.6, fp / sz.y);
    PbrSample a = pbrSample(deck ? PBR_TIMBER_GRAIN : slab ? PBR_CAST_STONE : PBR_GRANITE_GRAIN, (deck ? uv.yx : uv) + h.xy * 7.0 * near, deck ? dx.yx : dx, deck ? dy.yx : dy);
    alb *= rel(a, slab ? 1.1 : deck ? 0.6 : 1.0) * mix(1.0, 0.9 + 0.2 * h.z, near) * (1.0 + m.r * 0.18 + m2.b * 0.08);
    if (slab) alb *= mix(vec3(1.0), mix(vec3(1.06, 1.0, 0.93), vec3(0.94, 1.0, 1.06), h.x), near);
    bn = a.normal * 0.5 + (h.xy - 0.5) * 0.08 * near;
    float jw = slab ? 0.012 : deck ? 0.005 : 0.004;
    float j = max(ln(ed.x, jw, fw.x), ln(ed.y, jw, fw.y));
    if (slab) alb = mix(alb, vec3(0.3, 0.29, 0.27), j * 0.7); else alb *= 1.0 - (deck ? 0.7 : 0.4) * j;
    cav = 1.0 - 0.3 * j;
  } else {
    vec2 q = uv + vec2(sz.x * 0.5, 0.0), id = floor(q / sz);
    vec3 h = pbrHash3(mod(id, 400.0) + 7.0);
    PbrSample a = pbrSampleCell(PBR_CONCRETE_FLOOR, fract(q / sz), sz, id, dx, dy);
    PbrSample f = pbrSample(PBR_GRANITE_GRAIN, uv * 0.8, dx * 0.8, dy * 0.8);
    float g = rel(a, kind == ${BUFF} ? 0.8 : 0.7) * rel(f, 1.6);
    alb *= g * (0.94 + 0.12 * h.z) * (1.0 + m.r * 0.2 + m2.b * 0.1);
    bn = a.normal * 0.35 + f.normal * 0.3;
    if (kind == ${GREY}) {
      // Occasional flush inset of pinkish exposed aggregate.
      vec2 c = vec2(floor(uv.x / 8.0 + 0.5), floor(s / 18.0));
      if (pbrHash(c + 21.0) < 0.2) {
        vec2 o = abs(vec2(uv.x - c.x * 8.0, s - (c.y + 0.5) * 18.0)) - vec2(1.0, 1.8);
        float sd = length(max(o, 0.0)) + min(max(o.x, o.y), 0.0) - 0.4;
        float ins = 1.0 - smoothstep(-fp, fp, sd);
        if (ins > 0.0) { PbrSample p = pbrSample(PBR_GRAVEL, uv * 2.0, dx * 2.0, dy * 2.0); alb = mix(alb, vec3(0.29, 0.25, 0.235) * rel(p, 0.9), ins); bn = mix(bn, p.normal * 0.4, ins); }
        alb *= 1.0 - 0.3 * ln(sd, 0.008, fp);
      }
    }
    float j = kind == ${BUFF} ? max(joints(q, sz, fw, 0.006) * 0.7, ln(e - 0.1, 0.01, fw.x)) : joints(q, sz, fw, 0.008);
    float wk = gaW.x > 0.5 ? gaW.y : 0.0;
    if (wk > 0.0) {
      // Dirt along joints, a trodden line down the middle and the odd stain or hairline crack.
      vec2 ed = (0.5 - abs(fract(q / sz) - 0.5)) * sz;
      alb *= 1.0 - 0.14 * wk * (1.0 - smoothstep(0.0, 0.3 + 0.3 * (m2.r + 0.5), min(ed.x, ed.y)));
      alb *= 1.0 - 0.07 * wk * (1.0 - smoothstep(0.5, 5.0, abs(d - 2.0 * m.r)));
      alb *= mix(vec3(1.0), mix(vec3(1.03, 1.0, 0.96), vec3(0.97, 1.0, 1.03), h.x), wk);
      if (gaW.x < 1.5) {
        mark(PBRD_STAIN, uv, vec2(4.0, 6.0), vec2(2.2), 0.55, 7.0, 0.8, dx, dy, alb);
        mark(PBRD_CRACK, uv + 2.1, vec2(4.0, 9.0), vec2(2.8), 0.5, 13.0, 0.9, dx, dy, alb);
        mark(PBRD_SCUFF, uv.yx, vec2(6.0, 3.5), vec2(2.4, 0.7), 0.45, 17.0, 0.6, dx.yx, dy.yx, alb);
      } else {
        vec2 sc = floor(uv / 3.0); vec3 sh = pbrHash3(mod(sc, 400.0) + 41.0);
        if (sh.x < 0.3) { float r = length(fract(uv / 3.0) - 0.3 - 0.4 * sh.yz) * 3.0 + m2.g * 0.6; alb *= 1.0 - 0.18 * wk * (1.0 - smoothstep(0.1, 0.7, r)); }
        if (h.y < 0.4) { vec2 o = fract(q / sz) * sz; float cr = o.y - sz.y * h.x - o.x * 0.4 + (pbrNoise(o * 3.0) - 0.5) * 0.25; alb *= 1.0 - 0.5 * wk * ln(cr, 0.008, fp) * step(o.x, sz.x * 0.6); }
      }
      j *= mix(1.0, 0.6 + 0.6 * (m2.b + 0.5), wk);
      alb = mix(alb, alb * vec3(0.86, 0.82, 0.74), wk * (1.0 - smoothstep(0.2, 2.0 + m2.r * 2.0, e)));
    }
    alb *= 1.0 - 0.5 * j; cav = 1.0 - 0.3 * j;
  }
  ${own.map((x) => `if (${x.spans.map(([a, b]) => `(s >= ${f2(a)} && s < ${f2(b)})`).join(' || ')}) { ${x.surface}\ntop = ${f2(TUNE.pool)} / max(dot(alb, vec3(0.2126, 0.7152, 0.0722)), 0.08) * 1.3; }`).join('\n')}
  alb *= 1.0 - 0.4 * ln(seam, 0.012, fw.y);
  // Grime and a few fallen leaves gather along the edges.
  alb *= mix(0.8, 1.0, smoothstep(0.0, 1.6, e + m2.r * 1.5));
  if (e < 3.5 && fp < 0.12 && kind != ${DECK}) {
    vec2 lc = vW.xz * 2.5, li = floor(lc); vec3 lh = pbrHash3(mod(li, 500.0));
    if (lh.x < 0.24 * (1.0 - e / 3.5)) {
      float an = lh.y * 6.28; vec2 lo = mat2(cos(an), sin(an), -sin(an), cos(an)) * (fract(lc) - 0.5 - (lh.yz - 0.5) * 0.5);
      alb = mix(alb, mix(vec3(0.16, 0.1, 0.04), vec3(0.1, 0.11, 0.04), lh.z), 1.0 - smoothstep(0.8, 1.0, length(lo * vec2(6.0, 13.0))));
    }
  }
  vec3 N = pbrPerturb(G, wx, wy, dx, dy, bn * (1.0 - 0.7 * smoothstep(0.05, 0.4, fp)));
  vec3 E = gaCap(gaLight(vW, N, true), top) * gaT.y;
  float ao = mix(0.72, 1.0, smoothstep(0.0, 0.8, e)) * cav;
  vec3 col = gaShade(vW, alb, E * mix(1.0, cav, 0.6), gaSky * gaT.z * dimK * ao);
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 40.0) * gaT.x, vW), 1.0);
}`;
}
const SOLID_V = /* glsl */ `
attribute vec3 color; attribute vec4 aFit; varying vec4 vC; varying vec3 vW; varying vec3 vN;
void main() { vC = vec4(color, aFit.w); vW = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const SOLID_F = /* glsl */ `
varying vec4 vC; varying vec3 vW; varying vec3 vN;
void main() {
  vec3 col = vC.w > 0.0 ? vC.rgb * vC.w : vC.rgb * (gaLight(vW, normalize(vN), false) * gaT.y + gaSky * 0.25);
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 40.0) * gaT.x, vW), 1.0);
}`;

// ---------------------------------------------------------------- fittings
function swanNeck(g: Mesh3, o: V, inward: V, H: number, arm: number, n: number): V {
  const pts: V[] = [lift(o, -0.5), lift(o, H - 1.4)];
  for (let i = 1; i <= n; i++) { const a = (i / n) * 1.75; pts.push(add(lift(o, H - 1.4 + Math.sin(a) * 1.5), inward, (1 - Math.cos(a)) * arm)); }
  g.use(0, [0.035, 0.036, 0.038], 0).tube(pts, (i) => 0.1 - (0.05 * i) / pts.length, 7);
  g.lathe(o, [[0.15, -0.3], [0.15, 0.5], [0.1, 0.6]], 8);
  const head = pts[pts.length - 1];
  g.lathe(lift(head, -0.16), [[0.2, 0], [0.2, 0.05], [0.08, 0.18], [0.01, 0.2]], 10);
  g.use(0, WARM, 6).lathe(lift(head, -0.18), [[0.01, -0.01], [0.17, 0.02]], 10);
  return lift(head, -0.2);
}
function bollard(g: Mesh3, o: V, c: number) {
  g.use(0, [c, c, c * 1.03], 0).lathe(o, [[0.1, -0.3], [0.1, 0.68], [0.07, 0.7]], 10);
  g.use(0, WARM, 2.2).lathe(o, [[0.075, 0.69], [0.075, 0.8]], 10);
  g.use(0, [c, c, c * 1.03], 0).lathe(o, [[0.07, 0.79], [0.11, 0.8], [0.11, 0.85], [0.07, 0.9], [0.01, 0.92]], 10);
}
function stake(g: Mesh3, o: V, aim: V) {
  g.use(0, [0.03, 0.03, 0.03], 0).tube([lift(o, -0.2), lift(o, 0.15)], 0.02, 4);
  const a = lift(o, 0.15), b = add(a, aim, 0.18);
  g.tube([a, b], (i) => (i ? 0.07 : 0.05), 6);
  g.use(0, LEAFWARM, 3).tube([b, add(b, aim, 0.01)], (i) => (i ? 0.005 : 0.06), 6);
}
/** Straight dark post with one head on a short arm. */
function post(g: Mesh3, o: V, inward: V, H: number, arm: number): V {
  const top = lift(o, H), head = add(lift(o, H - 0.1), inward, arm);
  g.use(0, [0.035, 0.036, 0.038], 0).tube([lift(o, -0.5), top], (i) => (i ? 0.05 : 0.09), 7);
  g.tube([lift(o, H - 0.15), head], 0.035, 4);
  g.lathe(lift(head, -0.1), [[0.14, 0], [0.14, 0.06], [0.06, 0.14], [0.01, 0.15]], 8);
  g.use(0, WARM, 6).lathe(lift(head, -0.12), [[0.01, -0.01], [0.12, 0.02]], 8);
  return lift(head, -0.15);
}
// ---------------------------------------------------------------- grade
const GRADE: Partial<Look> = { strength: 0, fit: 0, hold: 0.15, floor: 0.1, lift: 0, trim: 0, pivot: -3.6, toe: 0.1, shoulder: 0.1, saturation: 0.95, tame: 0.85, warm: 1.0, cool: 1.0 };
type FieldLook = typeof fieldGrade.path;
const FLAT: FieldLook = { aim: 0, strength: 1, lo: 0, hi: 0, fit: 1, hold: 1, floor: 1, toe: 0, shoulder: 0, sat: 1, cool: 0, glare: 0, blue: 0.2 };
type Opt = 'exposureBias' | 'contrast' | 'bloomIntensity' | 'saturation' | 'temperature';
const OPTS: Opt[] = ['exposureBias', 'contrast', 'bloomIntensity', 'saturation', 'temperature'];
interface PostLike { getOptions?(): Record<Opt, number> & { autoExposure: boolean; grading?: boolean; enabled?: boolean; exposureRange?: [number, number] }; setOptions?(o: Partial<Record<Opt, number>>): void }

/** Fixed exposure. At 19:36 dusk and night looks are still mixed, so all move and the field's own response eases out. */
class Grade {
  private names = ['late', 'photoLate', 'night'] as const;
  private base: Look[] | null = null;
  private field: FieldLook | null = null;
  private under: Record<Opt, number> | null = null;
  constructor(private post: PostLike | null | undefined) {}
  yield() { if (this.under) { this.post!.setOptions!(this.under); this.under = null; } }
  apply(w: number) {
    this.yield();
    if (w <= 0.001) { this.release(); return; }
    const o = this.post?.getOptions?.();
    if (!this.base) { this.base = this.names.map((n) => ({ ...LOOKS[n] })); this.field = { ...fieldGrade.path }; }
    for (const k of Object.keys(FLAT) as (keyof FieldLook)[]) fieldGrade.path[k] = lerp(this.field![k], FLAT[k], w);
    const r = o?.exposureRange ?? [-1, 1];
    const adapts = !!o?.autoExposure && o.grading !== false && o.enabled !== false && r[0] === -1 && r[1] === 1;
    this.names.forEach((n, i) => {
      const L = LOOKS[n], b = this.base![i];
      for (const k of Object.keys(GRADE) as (keyof Look)[]) L[k] = lerp(b[k], GRADE[k]!, w);
      L.lo = adapts ? lerp(b.lo, TUNE.ev, w) : b.lo; L.hi = adapts ? lerp(b.hi, TUNE.ev, w) : b.hi;
    });
    if (!o || !this.post?.setOptions) return;
    const u = (this.under = Object.fromEntries(OPTS.map((k) => [k, o[k]])) as Record<Opt, number>);
    this.post.setOptions({ exposureBias: lerp(u.exposureBias, adapts ? 0 : TUNE.ev, w), contrast: lerp(u.contrast, TUNE.contrast, w), bloomIntensity: lerp(u.bloomIntensity, TUNE.bloom, w), saturation: lerp(u.saturation, 1, w), temperature: lerp(u.temperature, 0, w) });
  }
  release() {
    this.yield();
    if (!this.base) return;
    this.names.forEach((n, i) => Object.assign(LOOKS[n], this.base![i]));
    Object.assign(fieldGrade.path, this.field);
    this.base = null;
  }
}

// ---------------------------------------------------------------- build
interface ScatterLike { groups: { model: { name: string; tall: boolean; height: number; radius: number }; items: { x: number; y: number; z: number; s: number; sy?: number }[]; mats: Float32Array }[] }

export async function buildTrial(ctx: WorldContext, race: RaceSession, t: Track, name: string, ext: GardenSpan[] = []): Promise<Trial | null> {
  const release = expectGardenLight();
  try { return await assemble(ctx, race, t, name, ext); } finally { release(); }
}

async function assemble(ctx: WorldContext, race: RaceSession, t: Track, name: string, ext: GardenSpan[]): Promise<Trial | null> {
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  if (!ts?.cut || !pipe) return null;
  const hi = budgetTier(ctx.quality) !== 'medium', holds = denseHolds(ctx.params);
  const main = t.data.paths[0], len = main.length;
  const wrap = (s: number) => ((s % len) + len) % len;
  const gap = (a: number, b: number) => { const d = Math.abs(wrap(a) - wrap(b)); return Math.min(d, len - d); };
  const lake = main.samples.filter((q) => q.style === 'lakecross');
  for (const x of ext) { Object.assign(TUNE, x.tune); Object.assign(LEAVES, x.leaves); }
  const within = (x: GardenSpan, s: number) => x.spans.some(([a, b]) => s >= a && s < b);
  const any = (s: number, f: (x: GardenSpan) => boolean) => ext.some((x) => within(x, wrap(s)) && f(x));
  const deck: Range = lake.length ? [lake[0].s, lake[lake.length - 1].s] : [1325, 1420], offs = offSpans(deck);
  const off = (s: number) => { const w = wrap(s); return offs.some(([a, b]) => w >= a && w < b); };
  /** How far inside the nearest off span `s` lies; negative outside. */
  const depth = (s: number) => Math.max(-1e9, ...offs.map(([a, b]) => Math.min(s - a, b - s)));
  /** Share of the view-wide look at camera position `s`. It turns a little early, as the view looks ahead. */
  const share = (s: number) => Math.min(1, ...offs.map(([a, b]) => 1 - ss(a - 15, a + 15, s) * (1 - ss(b - 25, b + 10, s))));
  const manual = (s: number) => any(s, (x) => x.auto === false), kept = (s: number) => off(s) || any(s, (x) => x.road === 'keep');
  const find = (l: Scheme[], s: number) => { const w = wrap(s); return l.find((q) => w < q.s1) ?? l[l.length - 1]; };
  let list = schemes(main.anchors, len, deck);
  for (const x of ext) {
    const prev = list;
    for (const o of x.schemes?.((s) => find(prev, s), main.anchors, len) ?? []) {
      const mid = { ...find(prev, (o.s0 + o.s1) / 2), ...o };
      list = [...prev.flatMap((q) => [...(q.s0 < o.s0 ? [{ ...q, s1: Math.min(q.s1, o.s0) }] : []), ...(q.s1 > o.s1 ? [{ ...q, s0: Math.max(q.s0, o.s1) }] : [])]), mid].sort((a, b) => a.s0 - b.s0);
    }
  }
  const schemeAt = (s: number) => find(list, s);
  const dimAt = (s: number) => { let v = 0; for (let o = -12; o <= 12; o += 6) v += schemeAt(s + o).dim; return v / 5; };

  const box = new THREE.Box3();
  for (const q of main.samples) box.expandByPoint(new THREE.Vector3(q.pos.x, q.pos.y, q.pos.z));
  const mid = box.getCenter(new THREE.Vector3()), radius = Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2 + 40;
  box.expandByScalar(45);
  await Promise.all([ts.ready, loadPbr(ctx.renderer)]);
  let planted = await gardenPlants(ctx, mid.x, mid.z, radius, { shrubs: true });
  const t0 = performance.now();
  let waited = 0, slice = performance.now(), longest = 0;
  const rest = async () => {
    const now = performance.now(); longest = Math.max(longest, now - slice);
    if (!holds) { await breathe(6); waited += performance.now() - now; }
    slice = performance.now();
  };
  const undo: (() => void)[] = [];

  let hint = 0;
  const loc = (x: number, y: number, z: number) => { const l = t.locateOn(0, x, y, z, hint); hint = l.s; return l; };
  const at = (s: number, d: number, h = 0): V => { const p = t.pointAt(0, wrap(s), d, h); return [p.x, p.y, p.z]; };
  const edge = (s: number, side: number) => { const f = t.frameAt(0, wrap(s)); return side > 0 ? f.L : f.R; };
  const beside = (s: number, side: number, o: number, h = 0) => at(s, side * (edge(s, side) + o), h);
  const walled = (s: number, side: number) => { const q = t.sampleAt(0, wrap(s)); return side > 0 ? q.wallL : q.wallR; };

  // Coarse map of the route, so per-texel lookups stay cheap.
  const GC = 4, gx0 = box.min.x, gz0 = box.min.z, GW = Math.ceil((box.max.x - gx0) / GC), GH = Math.ceil((box.max.z - gz0) / GC);
  const gS = new Float32Array(GW * GH), gO = new Float32Array(GW * GH).fill(1e3), gY = new Float32Array(GW * GH);
  const R0 = 44;
  for (let n = 0, s = 0; s < len; s += 4, n++) {
    const q = t.sampleAt(0, s), f = t.frameAt(0, s), hw = (f.L + f.R) / 2;
    for (let j = Math.max(0, Math.floor((q.pos.z - R0 - gz0) / GC)); j <= Math.min(GH - 1, Math.floor((q.pos.z + R0 - gz0) / GC)); j++)
      for (let i = Math.max(0, Math.floor((q.pos.x - R0 - gx0) / GC)); i <= Math.min(GW - 1, Math.floor((q.pos.x + R0 - gx0) / GC)); i++) {
        const k = j * GW + i, o = Math.hypot(gx0 + (i + 0.5) * GC - q.pos.x, gz0 + (j + 0.5) * GC - q.pos.z) - hw;
        if (o < gO[k]) { gO[k] = o; gS[k] = s; gY[k] = q.pos.y; }
      }
    if (n % 40 === 39) await rest();
  }
  const cellOf = (x: number, z: number) => { const i = Math.floor((x - gx0) / GC), j = Math.floor((z - gz0) / GC); return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i; };

  // Stretches that draw their own raised ground.
  const nature = race.root.getObjectByName('lookdev-stretch:nature'), grove = race.root.getObjectByName(GROVE_NAME);
  const grid = (m: THREE.Object3D | undefined) => {
    const P = (m as THREE.Mesh | undefined)?.geometry?.attributes.position;
    if (!P) return null;
    const N = Math.round(Math.sqrt(P.count)), x0 = P.getX(0), z0 = P.getZ(0), c = P.getX(1) - x0;
    return (x: number, z: number) => { const i = Math.round((x - x0) / c), j = Math.round((z - z0) / c); return i < 0 || j < 0 || i >= N || j >= N ? NaN : P.getY(j * N + i); };
  };
  const terrainAt = grid(nature?.getObjectByName('nature-terrain')), groveAt = grid(grove?.getObjectByName('grove-terrain'));
  const groundAt = (x: number, z: number, y: number) => {
    const made = ts.madeGround?.(x, z) ?? -Infinity;
    if (made > -Infinity) return made;
    const k = cellOf(x, z), s = k < 0 ? -1 : gS[k];
    const n = groveAt && s > GROVE[0] && s < GROVE[1] ? groveAt(x, z) : terrainAt && x > 1030 && x < 1310 && z > -100 && z < 180 ? terrainAt(x, z) : NaN;
    return Number.isFinite(n) && Math.abs(n - y) < 3 ? n : ctx.world.groundHeight(x, z);
  };
  const inGrove = (s: number) => !!grove && s > GROVE[0] - 2 && s < GROVE[1] + 2;

  // ---- planting that stands here
  const pieces = race.root.getObjectByName('supertree-loop-setpieces'), relight = pieces?.userData.relight as Relight | undefined;
  const spikes = relight?.uplights ?? [];
  let trees: Tree[] = [], low: V[] = [], near = new Buckets<Tree>(8);
  const gather = async () => {
    trees = []; low = []; near = new Buckets<Tree>(8);
    const addTree = (p: readonly number[], h: number, crown: number, clear: number, kind: GardenPlant['kind'], own: boolean) => {
      const k = cellOf(p[0], p[2]);
      if (k < 0 || gO[k] > 28 || Math.abs(gY[k] - p[1]) > 5) return;
      if (near.at(p[0], p[2]).some((o) => Math.hypot(o.p[0] - p[0], o.p[2] - p[2]) < 1.0)) return;
      const l = t.locateOn(0, p[0], p[1], p[2], gS[k]);
      if (l.outside > 22 || Math.abs(l.y - p[1]) > 4) return;
      const tr: Tree = { p: [p[0], p[1], p[2]], h, crown, clear, s: l.s, out: l.outside, side: l.offset > 0 ? 1 : -1, kind, own };
      trees.push(tr); near.put(tr, p[0], p[2], 2);
    };
    const addLow = (p: readonly number[]) => { const k = cellOf(p[0], p[2]); if (k >= 0 && gO[k] < 9) low.push([p[0], p[1], p[2]]); };
    let n = 0;
    for (const g of planted.plants) {
      if (++n % 150 === 0) await rest();
      if (g.kind === 'shrub' || g.height < 3.5) { if (g.height > 0.5) addLow(g.pos); } else addTree(g.pos, g.height, g.crown, g.clear, g.kind, false);
    }
    for (const o of relight?.palms ?? []) addTree(o.p, o.h + 2.4, 6, o.h - 0.6, 'palm', true);
    const scatter = (nature?.getObjectByName('nature-plants') as (THREE.Object3D & { scatter?: ScatterLike }) | undefined)?.scatter;
    for (const g of scatter?.groups ?? []) g.items.forEach((it, i) => {
      if (g.mats[i * 16 + 15] === 0 || /scholar|rock|stone|boulder/i.test(g.model.name)) return;
      const h = g.model.height * it.s * (it.sy ?? 1);
      if (g.model.tall) addTree([it.x, it.y, it.z], h, g.model.radius * 2 * it.s, h * 0.5, /palm/i.test(g.model.name) ? 'palm' : 'tree', true);
      else if (h > 0.5 && i % 3 === 0) addLow([it.x, it.y, it.z]);
    });
    trees.sort((a, b) => a.s - b.s);
  };
  await gather();

  // ---- place fixtures
  const fixes: Fix[] = [], glows: Glow[] = [], mesh = new Mesh3(), R = rng(1936);
  const vary = (a: number, b: number) => lerp(a, b, R());
  const crowd = new Buckets<[number, number]>(8);
  for (const a of ts.spectators ?? []) for (const row of a.rows) for (const p of row.points) crowd.put([p.x, p.z], p.x, p.z, 2);
  const prints = new Buckets<{ x: number; z: number; r: number }>(8);
  for (const f of ts.footprints ?? []) prints.put(f, f.x, f.z, f.r + 1);
  const taken: [number, number, number][] = [];
  const branches = t.data.paths.filter((q) => q.index > 0);
  const free = (p: V, r: number, clear = 0.4) => {
    const [x, y, z] = p;
    if (ts.site?.waterAt?.(x, z) != null) return false;
    if (ts.site?.inBuilding?.(x, z, 0.5)) return false;
    if (Math.abs(groundAt(x, z, y) - y) > 1.3) return false;
    if (loc(x, y, z).outside < clear) return false;
    for (const q of branches) { const l = t.locateOn(q.index, x, y, z); if (l.outside < clear && Math.abs(l.y - y) < 10) return false; }
    if (prints.at(x, z).some((f) => Math.hypot(f.x - x, f.z - z) < f.r + r)) return false;
    if (ts.spectators?.some((c) => c.footprint.length > 2 && inPolygon(x, z, c.footprint))) return false;
    if (crowd.at(x, z).some(([a, b]) => Math.hypot(a - x, b - z) < r + 0.8)) return false;
    if (near.at(x, z).some((o) => Math.hypot(o.p[0] - x, o.p[2] - z) < r + 0.7)) return false;
    return !taken.some(([a, b, c]) => Math.hypot(a - x, b - z) < c + r);
  };
  const stand = (p: V): V => [p[0], groundAt(p[0], p[2], p[1]), p[2]];
  // Output is set so each surface reaches the same measured pool level.
  const expo = (s: number, p: V) => {
    const k = schemeAt(s), dark = k.ground === PLAIN && s > 1100 && Math.hypot(p[0] - CHINESE.x, p[2] - Math.max(CHINESE.z, Math.min(CHINESE.z1, p[2]))) < CHINESE.r;
    if (k.albedo) return (TUNE.pool * k.gain) / lum(k.albedo);
    return ((TUNE.pool * k.gain) / lum(ALBEDO[dark ? SETTS : k.ground])) * (dark ? 0.6 : 1);
  };
  // Karts and surroundings take the same light whatever lies underfoot.
  const common = (s: number, p: V) => ((TUNE.pool * schemeAt(s).gain) / 0.26 / expo(s, p)) * (inGrove(s) ? 0.45 : 1);
  const down = (p: V, c: V, s: number, k: number, dapple: number, r = schemeAt(s).reach, leaf = 0.3) => {
    const dx = c[0] - p[0], dz = c[2] - p[2], l = Math.hypot(dx, dz) || 1, st = Math.min(0.3, (0.3 * l) / Math.max(3, p[1] - c[1]));
    fixes.push({ kind: DOWN, p, at: c, r, I: expo(s, c) * k, c: schemeAt(s).lamp, dapple, ax: [(dx / l) * st, (dz / l) * st], leaf, n: common(s, c) });
    return fixes[fixes.length - 1];
  };
  const boll = (p: V, s: number, k = 1, r = 5.5) => {
    fixes.push({ kind: LOW, p, at: p, r, I: expo(s, p) * 3.4 * k, c: WARM, dapple: 0, ax: [0, 0], leaf: 0.25, n: common(s, p) });
    return fixes[fixes.length - 1];
  };

  // Fittings the stretches already show keep their places.
  const adopted: number[] = [], hosted: { s: number; f: FieldFixture }[] = [];
  for (const set of [...fieldInput.extra, ...fieldInput.unlit]) for (const f of set) {
    const l = t.locateOn(0, f.p[0], f.p[1], f.p[2]);
    if (l.outside > 30) continue;
    hosted.push({ s: l.s, f });
    if (manual(l.s)) continue;
    const p: V = [f.p[0], f.p[1], f.p[2]], c: V = [f.to[0], f.to[1], f.to[2]], h = p[1] - c[1], g = inGrove(l.s);
    if (f.cone < 1.5 && f.range > 20) {
      // Pull the aim back toward the lamp and vary each pool.
      const aim: V = g ? [lerp(p[0], c[0], vary(0.6, 0.85)), c[1], lerp(p[2], c[2], vary(0.6, 0.85))] : c;
      down(p, aim, l.s, vary(0.85, 1.1), 0.25, schemeAt(l.s).reach * vary(0.85, 1.12)); if (l.outside < 12) adopted.push(l.s);
    } else if (f.cone < 1.5) down(p, c, l.s, 0.4, 0, 4.5, 0.1);
    else if (h < 1.6) boll(lift(p, -0.2), l.s);
    else if (set.some((o) => o !== f && o.p[0] === f.p[0] && o.p[2] === f.p[2] && o.p[1] > f.p[1])) continue;
    else if (g && h < 2.6) down(p, c, l.s, 0.3, 0, 2.8, 0.15);
    else if (g && l.outside > 4) continue;
    else down(p, c, l.s, 0.4, 0, Math.min(6, f.range * 0.6), 0.2);
  }
  for (const [i, m] of (relight?.mounted ?? []).entries()) {
    const l = t.locateOn(0, m.to[0], m.to[1], m.to[2]);
    if (manual(l.s)) continue;
    adopted.push(l.s);
    if (i % 3 === 1) down(m.p, m.to, l.s, vary(0.75, 1.0), 0.3, vary(5, 6.5), 0.2);
  }
  await rest();

  // Overhead lamps, unevenly spaced and aimed.
  let side = 1;
  for (let s = 10; s < len - 12;) {
    const k = schemeAt(s), here = s;
    s += k.pole * vary(0.75, 1.3);
    if (inGrove(here) || manual(here) || adopted.some((a) => gap(a, here) < 14)) continue;
    await rest();
    const want = k.poleSide || (R() < 0.75 ? (side = -side) : side), r = k.reach * vary(0.85, 1.15), pw = vary(0.85, 1.12), inset = vary(3.5, 6.5), along = vary(-3, 3);
    if (k.over === 'tree') {
      // A single downlight hidden in the nearest crown.
      const cost = (o: Tree) => Math.abs(o.s - here) + o.out + (o.side === want ? 0 : 8);
      const tr = trees.filter((o) => Math.abs(o.s - here) < 12 && o.out < 9 && o.h > 5).sort((a, b) => cost(a) - cost(b))[0];
      if (tr) {
        const c = beside(tr.s + along, tr.side, -inset), inward = norm([c[0] - tr.p[0], 0, c[2] - tr.p[2]]);
        const p = add(lift(tr.p, Math.min(8, Math.max(5.5, tr.clear + 1.5))), inward, 1.2);
        down(p, c, tr.s, pw, 0.35, r);
        glows.push({ p, size: 0.45, k: 0.7, c: k.lamp });
        continue;
      }
    }
    if (k.ground === DECK) {
      // Posts stand on the deck's own edge.
      const b = beside(here, want, 0.25), c = beside(here + along, want, -inset), inward = norm([c[0] - b[0], 0, c[2] - b[2]]);
      if (walled(here, want)) {
        const head = post(mesh, b, inward, k.H, 0.8);
        down(head, c, here, pw, 0, r, 0.1);
        glows.push({ p: head, size: 0.8, k: 1.1, c: k.lamp });
      }
      continue;
    }
    const offs = k.over === 'mast' ? [4, 5.5, 3, 2] : [1.6, 2.6, 1.0];
    search: for (const sd of [want, -want]) for (const ds of [0, 3, -3, 6, -6, 9]) for (const o of offs) {
      const q = here + ds, b = beside(q, sd, o);
      if (!walled(q, sd) || !free(b, 0.5, 0.8)) continue;
      const c = beside(q + along, sd, -inset), foot = stand(b), inward = norm([c[0] - b[0], 0, c[2] - b[2]]), H = k.H + (b[1] - foot[1]);
      const head = k.over === 'swan' ? swanNeck(mesh, foot, inward, H, 2.2, hi ? 8 : 5) : post(mesh, foot, inward, H, k.over === 'canopy' ? 1.2 : 0.7);
      const leafy = k.over === 'mast' || k.over === 'tree' || trees.some((o) => Math.hypot(o.p[0] - head[0], o.p[2] - head[2]) < o.crown * 0.5);
      down(head, c, q, pw, leafy ? 0.35 : 0, r);
      glows.push({ p: head, size: 0.9, k: 1.2, c: k.lamp });
      taken.push([b[0], b[2], 1]);
      break search;
    }
  }
  // Bollards.
  for (let s = 5, i = 0; s < len - 2; i++) {
    const k = schemeAt(s);
    if (i % 10 === 0) await rest();
    if (!k.bollard || inGrove(s) || manual(s)) { s += 6; continue; }
    const sd = k.bollardSide || (i % 2 ? 1 : -1);
    if (k.ground === DECK) {
      // Small warm markers along both edges of the deck.
      for (const e of [1, -1]) if (walled(s, e)) {
        const p = beside(s, e, 0.05, 0.12);
        mesh.use(0, WARM, 3).lathe(p, [[0.01, -0.04], [0.05, 0], [0.01, 0.04]], 6);
        glows.push({ p, size: 0.25, k: 0.6, c: WARM });
        boll(beside(s, e, -0.3, 0.5), s, 0.35, 3);
      }
      s += k.bollard; continue;
    }
    for (const ds of [0, 2, -2]) {
      const b = beside(s + ds, sd, 0.6);
      if (!walled(s + ds, sd) || !free(b, 0.3, 0.45) || (s > 1096 && s < 1342 && paved(b[0], b[2]) < 0.3)) continue;
      if (fixes.some((f) => f.kind === LOW && Math.hypot(f.p[0] - b[0], f.p[2] - b[2]) < 7)) break;
      const foot = stand(b);
      bollard(mesh, foot, k.ground === BUFF ? 0.12 : 0.04);
      boll(lift(foot, 0.8), s, vary(0.7, 1.1));
      glows.push({ p: lift(foot, 0.75), size: 0.3, k: 0.5, c: WARM });
      taken.push([b[0], b[2], 0.5]);
      break;
    }
    s += (k.bollardSide ? k.bollard : k.bollard * 0.6) * vary(0.85, 1.2);
  }
  const root = new THREE.Group(); root.name = name; root.userData.perfLayer = 'lookdev';
  const sOf = (p: readonly number[]) => loc(p[0], p[1], p[2]).s;
  const api: SpanApi = {
    ctx, race, t, ts, relight, len, anchors: main.anchors, schemeAt, at, beside, walled, stand, free, fixes, glows, mesh, root, hosted: [],
    locate: (p) => t.locateOn(0, p[0], p[1], p[2]), trees: () => trees,
    down: (p, c, o = {}) => { const f = down(p, c, sOf(c), o.k ?? 1, o.dapple ?? 0, o.r, o.leaf); if (o.color) f.c = o.color; return f; },
    low: (p, o = {}) => { const f = boll(p, sOf(p), o.k, o.r); if (o.color) f.c = o.color; if (o.leaf !== undefined) f.leaf = o.leaf; return f; },
    swanNeck: (o, i, H, arm = 2.2) => swanNeck(mesh, o, i, H, arm, hi ? 8 : 5), post: (o, i, H, arm = 0.7) => post(mesh, o, i, H, arm),
    bollard: (o, c = 0.04) => bollard(mesh, o, c), stake: (o, aim) => stake(mesh, o, aim), uniforms: {}, glsl: LIGHT_GLSL,
  };
  for (const x of ext) { api.hosted = hosted.filter((h) => within(x, h.s)).map((h) => h.f); await x.place?.(api); }
  // Close the longest dark gaps with one more lamp.
  const lit = fixes.filter((f) => f.kind === DOWN && f.r > 4.6).map((f) => t.locateOn(0, f.at[0], f.at[1], f.at[2])).filter((l) => l.outside < 1).map((l) => l.s).sort((a, b) => a - b);
  const fillGap = (s: number) => {
    const k = schemeAt(s);
    if (inGrove(s) || manual(s) || k.ground === DECK || (s > 1008 && s < 1082)) return;
    const want = k.poleSide || (Math.round(s) % 2 ? 1 : -1);
    const tr = k.over === 'tree' ? trees.find((o) => Math.abs(o.s - s) < 8 && o.out < 10 && o.h > 5) : undefined;
    if (tr) {
      const c = beside(s, tr.side, -6), p = add(lift(tr.p, Math.min(8, Math.max(5.5, tr.clear + 1.5))), norm([c[0] - tr.p[0], 0, c[2] - tr.p[2]]), 1.2);
      down(p, c, s, 0.9, 0.3); glows.push({ p, size: 0.45, k: 0.7, c: k.lamp }); return;
    }
    for (const sd of [want, -want]) for (const ds of [0, 3, -3, 6]) for (const o of [1.6, 2.6, 1.0]) {
      const q = s + ds, b = beside(q, sd, o);
      if (!walled(q, sd) || !free(b, 0.5, 0.8)) continue;
      const c = beside(q, sd, -6), foot = stand(b), inward = norm([c[0] - b[0], 0, c[2] - b[2]]), H = k.H + (b[1] - foot[1]);
      const head = k.over === 'swan' ? swanNeck(mesh, foot, inward, H, 2.2, hi ? 8 : 5) : post(mesh, foot, inward, H, 0.7);
      down(head, c, q, 0.9, 0); glows.push({ p: head, size: 0.9, k: 1.2, c: k.lamp }); taken.push([b[0], b[2], 1]);
      return;
    }
  };
  lit.forEach((s, i) => {
    const d = (i + 1 < lit.length ? lit[i + 1] : lit[0] + len) - s, n = Math.round(d / 26);
    if (d > 33) for (let j = 1; j < Math.max(2, n); j++) fillGap(wrap(s + (d * j) / Math.max(2, n)));
  });
  // Turn some pools off the crosswise axis so a row of them does not read as stripes.
  fixes.forEach((f, i) => { if (f.kind === DOWN) { const a = ((i * 0.618) % 1 - 0.5) * 1.6, c = Math.cos(a), n = Math.sin(a); f.ax = [f.ax[0] * c - f.ax[1] * n, f.ax[0] * n + f.ax[1] * c]; } });
  // Placement runs over the whole lap so that switching a span off leaves the others as they were.
  const offAt = (p: readonly number[]) => { const c = cellOf(p[0], p[2]); return off(t.locateOn(0, p[0], p[1], p[2], c < 0 ? hint : gS[c]).s); };
  fixes.splice(0, fixes.length, ...fixes.filter((f) => !offAt(centre(f))));
  const buckets = new Buckets<Fix>();
  for (const f of fixes) buckets.put(f, centre(f)[0], centre(f)[2], reachOf(f));

  // Foliage light: uplights on the path side of selected trees, small spots in the beds and spill from the lamps.
  const foliage = async (draw: boolean) => {
    const Q = rng(77), plants: PlantUplight[] = [], fixtures: GardenFixture[] = [];
    const last: Record<number, number> = { 1: -1e9, [-1]: -1e9 };
    for (const tr of trees) {
      if (tr.out > 14 || tr.out < 0.3) continue;
      const k = schemeAt(tr.s);
      if ((k.upSide && k.upSide !== tr.side) || tr.s - last[tr.side] < k.up * (1.0 + Q() * 0.9)) continue;
      const c = at(tr.s - 5, 0), to = norm([c[0] - tr.p[0], 0, c[2] - tr.p[2]]);
      const off = Math.min(2.2, Math.max(1.0, tr.crown * 0.22), Math.max(0.6, tr.out - 0.4));
      const spike = spikes.find((p) => Math.hypot(p[0] - tr.p[0], p[2] - tr.p[2]) < 3.5);
      const p = spike ?? stand(add(tr.p, to, off));
      plants.push({ pos: tr.p, height: tr.h, crown: tr.crown, clear: tr.clear, kind: tr.kind, from: lift(p, 0.25), color: LEAFWARM, strength: (0.7 + Q() * 0.4) * (tr.h < 6 ? 0.6 : tr.crown > 9 ? 0.75 : 1), spread: 0.3 + Q() * 0.2, trunk: 0.8 });
      if (draw && !spike) { stake(mesh, p, norm(sub(lift(tr.p, tr.h * 0.7), p))); glows.push({ p: lift(p, 0.35), size: 0.25, k: 0.5, c: WARM }); }
      last[tr.side] = tr.s;
    }
    const spots: { p: V; to: V }[] = [];
    for (const b of planted.beds) for (let i = 1; i < b.inner.length - 1; i += 2) {
      const a = b.inner[i] as V, o = b.outer[i] as V, inward = norm([o[0] - a[0], 0, o[2] - a[2]]);
      spots.push({ p: lift(add(a, inward, -0.5), 0.2), to: lift(add(a, inward, 0.6), Math.max(0.7, b.height)) });
    }
    low.forEach((p, i) => { if (i % 2 === 0) spots.push({ p: [p[0] + 0.7, p[1] + 0.2, p[2] + 0.5], to: lift(p, 0.9) }); });
    const placed: { p: V; to: V; s: number; side: number }[] = [];
    for (let i = 0; i < spots.length; i++) {
      if (i % 150 === 149) await rest();
      const q = spots[i], k = cellOf(q.p[0], q.p[2]);
      if (k < 0 || gO[k] > 10) continue;
      const l = t.locateOn(0, q.p[0], q.p[1], q.p[2], gS[k]);
      if (l.outside < 6 && l.outside > -0.5) placed.push({ ...q, s: l.s, side: l.offset > 0 ? 1 : -1 });
    }
    placed.sort((a, b) => a.s - b.s);
    const lastB: Record<number, number> = { 1: -1e9, [-1]: -1e9 };
    for (const q of placed) {
      const k = schemeAt(q.s);
      if (q.s - lastB[q.side] < (k.up / k.beds) * (0.8 + Q() * 0.7)) continue;
      fixtures.push({ pos: q.p, to: q.to, color: LEAFWARM, strength: 0.6 + Q() * 0.4, range: 4, cone: 0.9 });
      lastB[q.side] = q.s;
    }
    for (const f of fixes) {
      if (f.kind === DOWN) fixtures.push({ pos: f.p, to: f.at, color: LEAFWARM, strength: f.leaf, range: Math.min(20, Math.hypot(...sub(f.at, f.p)) + f.r), cone: 1.1 });
      else if (f.r > 4) fixtures.push({ pos: f.p, color: LEAFWARM, strength: f.leaf, range: 4 });
    }
    for (const x of ext) x.foliage?.({ plants, fixtures }, api);
    return { plants: plants.filter((q) => !offAt(q.pos)), fixtures: fixtures.filter((q) => !offAt(q.pos)) };
  };
  const leaves = await foliage(true);
  glows.splice(0, glows.length, ...glows.filter((q) => !offAt(q.p)));
  dropFittings(mesh, offAt);
  await rest();

  // ---- take over the path surface
  const roadPos: number[] = [], roadNor: number[] = [], roadUv: number[] = [], roadIdx: number[] = [];
  const take = (g: THREE.BufferGeometry, gone: number[], read: (v: number) => [number, number, number]) => {
    const P = g.attributes.position, N = g.attributes.normal, map = new Map<number, number>();
    for (const v of gone) {
      let k = map.get(v);
      if (k === undefined) { k = roadPos.length / 3; map.set(v, k); roadPos.push(P.getX(v), P.getY(v), P.getZ(v)); roadNor.push(N.getX(v), N.getY(v), N.getZ(v)); const [d, s, w] = read(v); roadUv.push(d, s, w, dimAt(s)); }
      roadIdx.push(k);
    }
  };
  const ramps = t.data.ramps.filter((r) => r.path === 0);
  const onRamp = (s: number, d: number, pad = 0.5) => ramps.some((r) => s > r.s - r.length - pad && s < r.s + pad && Math.abs(d - r.offset) < r.width / 2 + 2.5 + pad);
  const natureRoad = nature?.getObjectByName('nature-track') as THREE.Mesh | undefined;
  if (natureRoad?.geometry.index) {
    const g = natureRoad.geometry, I = g.index!, A = g.attributes.aRoad, gone: number[] = [], stay: number[] = [];
    for (let i = 0; i < I.count; i += 3) (kept(A.getY(I.getX(i))) ? stay : gone).push(I.getX(i), I.getX(i + 1), I.getX(i + 2));
    take(g, gone, (v) => [A.getX(v), A.getY(v), A.getZ(v)]);
    g.setIndex(new THREE.BufferAttribute(I.array instanceof Uint16Array ? new Uint16Array(stay) : new Uint32Array(stay), 1));
    undo.push(() => g.setIndex(I));
  }
  // Steel, grass and earth stay as they are.
  const KEEP_SURF = new Set([3, 6, 7]);
  undo.push(ts.cut!({
    layers: ['road'], box,
    hit: (x, y, z, v, g) => {
      const UV = g.attributes.aUv, M = g.attributes.aMat, X = g.attributes.aExt;
      if (!UV || !M || (X && X.getW(v) >= 3.9) || (M.getX(v) < 5 && M.getX(v) !== 0) || KEEP_SURF.has(Math.round(M.getY(v))) || kept(UV.getY(v))) return false;
      const l = t.locateOn(0, x, y, z, wrap(UV.getY(v)));
      const up = (g.attributes.normal?.getY(v) ?? 1) > 0.7;
      return gap(l.s, UV.getY(v)) < 6 && Math.abs(y - l.y) < (onRamp(l.s, l.offset, 1) ? 1.6 : up ? 0.9 : 0.25);
    },
    taken: (g, gone) => { const UV = g.attributes.aUv, M = g.attributes.aMat; take(g, gone, (v) => [UV.getX(v), UV.getY(v), M.getX(v) || t.sampleAt(0, wrap(UV.getY(v))).halfWidth + 4]); },
  }));
  if (!roadIdx.length) { undo.forEach((f) => f()); return null; }
  await rest();
  // Plain paint and wear give way; the grid, arrows, landings, hatching and launch marks stay.
  undo.push(ts.cut!({
    layers: ['decal', 'wear'], box,
    hit: (x, y, z, v, g) => {
      const k = g.attributes.aMat?.getX(v);
      if (k !== undefined && k !== 0 && k !== 4 && k !== 5) return false;
      const l = loc(x, y, z);
      return !kept(l.s) && Math.abs(l.offset) <= l.halfWidth && Math.abs(y - l.y) < 0.5 && !onRamp(l.s, l.offset, 2);
    },
  }));
  // The track's generic bollards and masts make way for the surveyed fittings.
  if (relight) undo.push(relight.hidePathLamps((x, y, z) => !offAt([x, y, z])));
  await rest();

  // ---- meshes
  const bins = binFixtures(fixes);
  const vecs = (n: number, y = 0) => Array.from({ length: n }, () => new THREE.Vector4(0, y, 0, 0));
  const C = { gaK: { value: vecs(MAXK, -1e4) }, gaS: { value: vecs(MAXK) }, gaT: { value: new THREE.Vector4(1, 1, 0.15, 1) }, gaSky: { value: new THREE.Vector3(...tint(0.92, 0.98, 1.08)) }, gaSh: { value: new THREE.Vector2() }, gaW: { value: new THREE.Vector2(1, 1) } };
  const U = { ...C, gaFix: { value: bins.tex }, gaDap: { value: dappleTexture() }, gaGrid: { value: bins.grid }, gaBase: { value: bins.base } };
  const gm = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({ ...U, ...pbrUniforms }), vertexShader: VERT, fragmentShader: fogGlsl() + pbrGlsl + LIGHT_GLSL + groundFrag(list, len, ext) });
  gm.name = 'garden-a-ground';
  const sm = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({ ...U }), vertexShader: SOLID_V, fragmentShader: fogGlsl() + LIGHT_GLSL + SOLID_F });
  sm.name = 'garden-a-fittings';
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
  rg.setAttribute('normal', new THREE.Float32BufferAttribute(roadNor, 3));
  rg.setAttribute('aRoad', new THREE.Float32BufferAttribute(roadUv, 4));
  rg.setIndex(roadIdx); rg.computeBoundingSphere();
  const road = new THREE.Mesh(rg, gm); road.name = 'garden-a-ground';
  const solid = mesh.build(sm, false); solid.name = 'garden-a-fittings'; solid.receiveShadow = false;
  const gEnv = { value: new THREE.Vector4(1, 0.3, 1, 1) }, glow = glowMesh(glows, gEnv); glow.name = 'garden-a-glow';
  for (const o of [road, solid, glow]) { o.matrixAutoUpdate = false; o.userData.noReflection = true; root.add(o); }
  race.root.add(root);
  undo.push(() => { root.removeFromParent(); for (const o of [road, solid, glow]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } bins.tex.dispose(); });
  await rest();

  // ---- the grove keeps its own paving and show tint, relit by these fixtures
  const H = { ...C, gaN: { value: vecs(NEAR * PER) }, gaG: { value: new THREE.Vector4() } };
  const done = new Map<THREE.Material, string>();
  const SHOW = 'reflectedLight.directDiffuse += acc * gTune.y';
  for (const o of grove?.children ?? []) {
    if (o.name !== 'grove-track' || kept((GROVE[0] + GROVE[1]) / 2)) continue;
    const m = (o as THREE.Mesh).material as THREE.Material;
    if (done.has(m)) continue;
    done.set(m, 'garden-a-grove');
    extendMaterial(m, {
      id: 'garden-a-grove', order: 1000, uniforms: H,
      apply(s) {
        const f = s.fragmentShader;
        if (!f.includes('vec3 totalDiffuse') || !f.includes(SHOW) || !f.includes('#include <aomap_fragment>')) return;
        s.fragmentShader = f.replace('#include <common>', `#include <common>\n${NEAR_GLSL}`)
          .replace('#include <aomap_fragment>', `#include <aomap_fragment>
if (gaG.w > 0.0) {
  vec3 gaA = nAlb * (1.0 + 0.6 * gTar);
  float gaTop = ${f2(TUNE.pool / lum(ALBEDO[BARE]))};
  vec3 gaNw = transpose(mat3(viewMatrix)) * normal;
  vec3 gaE = gaCap(gaNear(vW, gaNw), gaTop) * gaT.y * gaG.x;
  reflectedLight.directDiffuse = reflectedLight.directDiffuse * gaG.y + gaShade(vW, gaA, gaE * mix(1.0, nOcc, 0.6), gaSky * gaT.z * gaG.z * nOcc * (1.0 - 0.5 * gStone)) * gaT.x;
  reflectedLight.indirectDiffuse = vec3(0.0); reflectedLight.indirectSpecular *= 0.1; reflectedLight.directSpecular *= 0.1;
}`)
          .replace(SHOW, 'reflectedLight.directDiffuse += (gaG.w > 0.0 ? 0.6 : 1.0) * acc * gTune.y');
      },
    });
  }
  undo.push(() => { H.gaG.value.w = 0; for (const [m, k] of done) extendMaterial(m, { id: k, apply() {} }); });

  api.uniforms = U;
  for (const x of ext) { api.hosted = hosted.filter((h) => within(x, h.s)).map((h) => h.f); const u = await x.build?.(api); if (u) undo.push(u); }

  // ---- foliage
  let dead = false, light: GardenLight | null = null;
  light = await addGardenLight(ctx, {
    ...leaves, look: LEAVES, always: true,
    onPlants: () => { void (async () => { planted = await gardenPlants(ctx, mid.x, mid.z, radius, { shrubs: true }); await gather(); const l = await foliage(false); if (!dead) light?.set(l); })(); },
  });
  if (light) { if (nature) light.adopt(nature.getObjectByName('nature-plants') ?? nature); if (pieces) light.adopt(pieces); }
  undo.push(() => { dead = true; light?.dispose(); });
  api.relightLeaves = async () => { const l = await foliage(false); if (!dead) light?.set(l); };

  // ---- shared field
  let scale = 0;
  const overlay: FieldOverlay = {
    bounds: [box.min.x, box.min.z, box.max.x, box.max.z], ambient: TUNE.fieldAmb,
    texel(x, y, z, o, p) {
      const c = cellOf(x, z);
      if (c < 0 || gO[c] > 40 || (ext.length && any(gS[c], (x) => x.field === 'keep'))) return;
      // The skyway and the cut keep their own light away from the main path.
      const w = (1 - ss(18, 32, gO[c])) * (1 - ss(3, 6, Math.abs(y - gY[c]))) * (1 - ss(-4, 4, depth(gS[c])));
      if (w <= 0) return;
      let r = 0, g = 0, b = 0, dx = 0, dy = 0, dz = 0, sum = 0;
      for (const f of buckets.at(x, z)) {
        const e = groundE(f, x, y, z) * f.n; if (e <= 0) continue;
        r += f.c[0] * e; g += f.c[1] * e; b += f.c[2] * e;
        const vx = f.p[0] - x, vy = Math.max(0.5, f.p[1] - y), vz = f.p[2] - z, n = Math.hypot(vx, vy, vz);
        dx += (vx / n) * e; dy += (vy / n) * e; dz += (vz / n) * e; sum += e;
      }
      // Keep the direction steep enough that level ground receives what the path does.
      const n = Math.hypot(dx, dy, dz) || 1; dx /= n; dy /= n; dz /= n;
      if (sum <= 0) { dx = dz = 0; dy = 1; }
      if (dy < 0.6) { const h = Math.hypot(dx, dz) || 1; dx *= 0.8 / h; dz *= 0.8 / h; dy = 0.6; }
      const coh = 0.85, k = (scale * TUNE.field) / (coh * dy + (1 - coh) * 0.7);
      const fl = TUNE.fill * (inGrove(gS[c]) ? 0.6 : Math.min(1.3, schemeAt(gS[c]).dim)) * scale * (1 - ss(0, 8, gO[c]));
      o[p] = lerp(o[p], r * k + fl, w); o[p + 1] = lerp(o[p + 1], g * k + fl, w); o[p + 2] = lerp(o[p + 2], b * k + fl * 1.1, w);
      o[p + 4] = lerp(o[p + 4], dx * coh, w); o[p + 5] = lerp(o[p + 5], dy * coh, w); o[p + 6] = lerp(o[p + 6], dz * coh, w);
    },
  };
  let shared: ReturnType<typeof setFieldOverlay> | null = null;
  // Without the shared field, the main downlights become ordinary local lights for karts and people.
  const fielded = fieldOnTrack(race.track.def.id);
  if (!fielded) undo.push(addLights(fixes.filter((f) => f.kind === DOWN && f.r > 4.6 && !inGrove(sOf(f.at)) && !(sOf(f.at) > 1096 && sOf(f.at) < 1342 && nature)).map((f) => {
    const v = sub(f.at, f.p), d2 = v[0] ** 2 + v[1] ** 2 + v[2] ** 2, d = Math.sqrt(d2), range = d + f.r * 1.6, r2 = range * range, w = (1 - (d2 / r2) ** 2) ** 2;
    const lux = ((f.I * f.n) / 1.5) * TUNE.local, m = Math.max(...f.c);
    return { position: { x: f.p[0], y: f.p[1], z: f.p[2] }, color: new THREE.Color(f.c[0] / m, f.c[1] / m, f.c[2] / m), intensity: (lux * 0.6 * (d2 + 0.0081 * r2)) / (w * Math.max(0.35, -v[1] / d)), range, preset: 'window' as const, mode: 'night' as const, direction: { x: v[0] / d, y: v[1] / d, z: v[2] / d }, cone: 1.2, halo: 0 };
  })));
  // The kart in focus gets a fill that follows the pools it drives through, standing in for the field.
  const follow = fielded ? null : addMovingLight({ position: { x: 0, y: -100, z: 0 }, color: 0xffe8cc, intensity: 0, range: 6, preset: 'window', mode: 'always', halo: 0 });
  if (follow) undo.push(() => follow.release());
  const refresh = () => { overlay.ambient = TUNE.fieldAmb; shared?.refresh(); };
  undo.push(() => shared?.remove());

  // ---- per frame
  const grade = new Grade(pipe.post as PostLike);
  const first: RenderSystem = { name: name + ':yield', init() {}, update() {}, preRender() { grade.yield(); } };
  const order: { i: number; d: number }[] = [], downs = fixes.filter((f) => f.kind === DOWN && f.r > 4);
  const held = new Map<number, { x: number; z: number; k: number }>();
  const fwd = new THREE.Vector3();
  let lastT = performance.now();
  const rs: RenderSystem = {
    name, init() {}, update() {},
    preRender(c) {
      const cam = c.camera.position, l = t.locateOn(0, cam.x, cam.y, cam.z, hint);
      hint = l.s;
      const on = share(l.s);
      grade.apply((1 - ss(90, 150, l.outside)) * on);
      light?.fade(on);
      overlay.ambientShare = on;
      const out = 1 / (env.baseExposure * 2 ** TUNE.ev), k = Math.PI * out;
      if (fielded && Math.abs(k - scale) > scale * 0.08) { scale = k; if (shared) shared.refresh(); else shared = setFieldOverlay(overlay); }
      // `dim` is the level of unlit mid-grey paving.
      C.gaT.value.set(out, TUNE.gain, TUNE.dim / 0.2, TUNE.grain);
      C.gaSh.value.set(TUNE.shadow, TUNE.shadowDim); C.gaW.value.set(TUNE.wear, TUNE.wearK);
      gEnv.value.set(TUNE.glow, 0.5 * out, 1, 1);
      if (done.size) {
        H.gaG.value.set(TUNE.grove, TUNE.hostKeep, 1.6 * TUNE.groveDim, 1);
        c.camera.getWorldDirection(fwd);
        const fx = cam.x + fwd.x * 30, fz = cam.z + fwd.z * 30;
        const pick = fixes.filter((f) => f.p[0] > 1130 && f.p[0] < 1460 && f.p[2] > -50 && f.p[2] < 280)
          .map((f) => ({ f, d: Math.hypot(f.at[0] - fx, f.at[2] - fz) * (f.r > 4 ? 0.6 : 1) })).sort((a, b) => a.d - b.d);
        for (let i = 0; i < NEAR; i++) {
          const v = pick[i] ? pack(pick[i].f) : new Array(16).fill(0);
          for (let j = 0; j < PER; j++) H.gaN.value[i * PER + j].fromArray(v, j * 4);
        }
      }
      const now = performance.now(), ease = holds ? 1 : 1 - Math.exp(-(now - lastT) / 250); lastT = now;
      order.length = 0;
      for (let i = 0; i < race.sim.karts.length; i++) { const d = race.pose(i).pos.distanceTo(cam); if (d < 70) order.push({ i, d }); }
      order.sort((a, b) => a.d - b.d);
      C.gaK.value.forEach((K, n) => {
        const o = order[n];
        if (!o) { K.set(0, -1e4, 0, 0); return; }
        const p = race.pose(o.i), gy = race.sim.karts[o.i].groundY, { x, y, z } = p.pos;
        const g = gy !== undefined && Math.abs(gy - y) < 3 ? gy : y;
        K.set(x, g, z, p.heading);
        // One shadow, away from the lamp that dominates here.
        let best: Fix | null = null, bw = 0;
        for (const f of downs) { const d = Math.hypot(f.at[0] - x, f.at[2] - z); if (d < 45) { const w = (f.I * f.n) / (1 + (d / f.r) ** 2); if (w > bw) { bw = w; best = f; } } }
        let tx = 0.3, tz = 0.3, str = 0.5;
        if (best) {
          const dx = x - best.p[0], dz = z - best.p[2], d = Math.hypot(dx, dz) || 1, thr = Math.min(1.25, Math.max(0.95, d / Math.max(3, best.p[1] - g)));
          tx = (dx / d) * thr; tz = (dz / d) * thr; str = 1;
        }
        let h = held.get(o.i);
        if (!h) held.set(o.i, (h = { x: tx, z: tz, k: str }));
        h.x = lerp(h.x, tx, ease); h.z = lerp(h.z, tz, ease); h.k = lerp(h.k, str, ease);
        C.gaS.value[n].set(h.x, h.z, h.k, 1 - ss(0.2, 1.5, y - g));
        if (follow && n === 0) {
          let e = 0; for (const f of buckets.at(x, z)) e += groundE(f, x, g, z) * f.n;
          // Placed between camera and kart, on the lamp's side.
          const bx = cam.x - x, bz = cam.z - z, bl = Math.hypot(bx, bz) || 1;
          follow.position.x = x + (bx / bl) * 1.2 - h.x * 1.2; follow.position.y = g + 2.6; follow.position.z = z + (bz / bl) * 1.2 - h.z * 1.2;
          follow.intensity = TUNE.local * 9 * (0.25 + Math.min(1.6, e)) * on;
        }
      });
    },
  };
  pipe.systems.unshift(first); pipe.systems.push(rs);
  undo.push(() => { grade.release(); for (const x of [first, rs]) { const i = pipe.systems.indexOf(x); if (i >= 0) pipe.systems.splice(i, 1); } });

  let tick = 0;
  const update = () => {
    if (tick++ % 30) return;
    if (pipe.systems[pipe.systems.length - 1] !== rs) { pipe.systems.splice(pipe.systems.indexOf(rs), 1); pipe.systems.push(rs); }
  };
  const stats = {
    field: fielded, fixtures: fixes.length, down: fixes.filter((f) => f.kind === DOWN).length, low: fixes.filter((f) => f.kind === LOW).length, up: leaves.plants.length, leafFixtures: leaves.fixtures.length,
    trees: trees.length, beds: planted.beds.length, grove: done.size, tris: (roadIdx.length + mesh.idx.length) / 3,
    texMB: +((bins.tex.image.data!.byteLength / 1e6) + (light?.stats().texMB ?? 0)).toFixed(1), buildMs: Math.round(performance.now() - t0 - waited), sliceMs: Math.round(longest),
  };
  (window as unknown as Record<string, unknown>).__gardenA = { TUNE, GRADE, FLAT, LEAVES, light, stats, root, fixes, trees, refresh, base: () => env.baseExposure };
  return { stats, update, dispose() { for (const f of undo.splice(0).reverse()) f(); } };
}
