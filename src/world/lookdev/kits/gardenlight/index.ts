// Authored garden light for foliage: per-plant uplights and nearby fixtures, on dense and stock plants.
// Lights live in one float texture behind a ground grid. Each vertex gathers them and each pixel
// applies the result after the owner's own lighting, so the owner's shading stays intact.
import { wrap } from '../../../../core/wrap';
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { SR_GLSL, extendMaterial, inject } from '../../../../render/lighting/shared';
import { liveDriver, runnerOf } from '../../../vegetation/dense/gate';
import { denseHook, denseShown, isPalm } from '../../../vegetation/dense/host';
import type { DenseBed } from '../../../vegetation/dense/types';
import type { VegDriver } from '../../../vegetation/runtime/driver';
import { INFO } from '../../../vegetation/runtime/field';

export type V3 = readonly [number, number, number];
/** A hex or CSS colour, or linear RGB. */
export type GardenColor = THREE.ColorRepresentation | V3;

/** Warm light from one fitting at the foot of a plant. Only that plant takes it. */
export interface PlantUplight {
  /** Foot of the trunk, as given by `gardenPlants` or the dense layout. */
  pos: V3;
  /** Plant height in metres. */
  height: number;
  /** Crown diameter in metres. Default 0.6 x height. */
  crown?: number;
  /** Clear trunk height. Default 0.65 x height for palms, 0.35 otherwise. */
  clear?: number;
  /** Palms pass more light through their fronds. `gardenPlants` fills this in. */
  kind?: 'tree' | 'palm' | 'shrub';
  /** Default a warm white near 3000 K. */
  color?: GardenColor;
  /** 1 is a typical garden uplight. Default 1. */
  strength?: number;
  /** Where the fitting stands. Default beside the trunk, on a side chosen from the position. */
  from?: V3;
  /** Share of the crown the beam covers, 0..1. Default 0.5. */
  spread?: number;
  /** Light on the trunk relative to the crown. Default 1. */
  trunk?: number;
}

/** A nearby lamp (bollard, path lamp, spot) that lights whatever foliage it reaches. */
export interface GardenFixture {
  pos: V3;
  /** Point the beam aims at. Omit for an all-round lamp. */
  to?: V3;
  color?: GardenColor;
  /** 1 lights foliage about as brightly as an uplight, at `to` or at a third of `range`. Default 1. */
  strength?: number;
  /** Reach in metres, up to 40. Default 8. */
  range?: number;
  /** Half-angle of the beam in radians. Default 0.7. */
  cone?: number;
}

export interface GardenLights { plants?: PlantUplight[]; fixtures?: GardenFixture[] }
export interface GardenLook {
  /** Overall multiplier. */
  gain: number;
  /** Saturation of lit leaves, 0..1.5. */
  saturation: number;
  /** Compression of the brightest light. */
  rolloff: number;
  leaf: number;
  bark: number;
  /** Metres from the camera where the light has faded out. */
  reach: number;
  /** Share of the engine night field's lamp light that foliage keeps. Lower it if you also feed the same lamps to the field. */
  engine: number;
  /** Level of the light unlit foliage already has. Default 1. */
  shade: number;
  /** 0..1: draw that unlit light toward the green of leaves, so beds do not read grey. Default 0. */
  green: number;
  /** Gain for low planting and beds relative to trees. Default 1. */
  bed: number;
  /** 0..1: vary tone between and within plants and deepen shade inside crowns. Default 0. */
  vary: number;
}
export interface GardenLightOptions extends GardenLights {
  look?: Partial<GardenLook>;
  /** Keep the engine's own randomly placed uplights. Default false. */
  keepEngineUplights?: boolean;
  /** Also show by day. Default false: the light comes on at dusk. */
  always?: boolean;
  /** Called when dense planting appears or changes, so lights placed from `gardenPlants` can be redone. */
  onPlants?: () => void;
}
export interface GardenLight {
  /** Replace every light. Cheap enough for occasional edits, not for every frame. */
  set(l: GardenLights): void;
  tune(l: Partial<GardenLook>): void;
  setEnabled(on: boolean): void;
  /** Ease between the engine's own foliage light (0) and this one (1). */
  fade(w: number): void;
  /** Also light your own foliage drawn with MeshStandardMaterial. */
  adopt(o: THREE.Object3D): void;
  stats(): { plants: number; fixtures: number; dropped: number; texMB: number; materials: Record<string, string> };
  dispose(): void;
}
export interface GardenPlant { id: string; kind: 'tree' | 'palm' | 'shrub'; source: 'dense' | 'stock'; form: string; pos: V3; height: number; crown: number; clear: number }

const WARM: V3 = [1, 0.76, 0.5];
const LOOK: GardenLook = { gain: 1, saturation: 0.9, rolloff: 0.08, leaf: 1, bark: 1, reach: 260, engine: 1, shade: 1, green: 0, bed: 1, vary: 0 };

// ---------- packing ----------

const W = 1024, SLOTS = 8, REC = 5;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const unit = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

function rgb(c: GardenColor | undefined, s: number): number[] {
  const k: ArrayLike<number> = c === undefined ? WARM : Array.isArray(c) ? (c as V3) : (new THREE.Color(c as THREE.ColorRepresentation).toArray() as number[]);
  return [k[0]! * s, k[1]! * s, k[2]! * s];
}

interface Rec { x: number; z: number; r: number; w: number; d: number[] }

function plantRec(u: PlantUplight): Rec {
  const [x, y, z] = u.pos, h = Math.max(0.5, u.height), R = Math.max(0.4, (u.crown ?? h * 0.6) / 2), palm = u.kind === 'palm';
  const clear = clamp(u.clear ?? h * (palm ? 0.65 : u.kind === 'shrub' ? 0 : 0.35), 0, h * 0.9), hh = Math.max(0.5 * (h - clear), 0.4);
  const a = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 6.2832, off = clamp(R * 0.4, 0.5, 2);
  const f = u.from ?? [x + Math.cos(a) * off, y + 0.25, z + Math.sin(a) * off];
  const fx = f[0] - x, fz = f[2] - z, spread = clamp(u.spread ?? 0.5, 0, 1);
  // The beam leans into the near half of the crown.
  const fl = Math.hypot(fx, fz) || 1, lean = (R * (0.6 - spread * 0.45)) / fl, aim = unit([fx * lean - fx, y + clear + hh * 0.6 - f[1], fz * lean - fz]);
  const s = u.strength ?? 1;
  // Angular size of the crown seen from the fitting.
  const dist = Math.max(1, clear + hh * 0.6 - (f[1] - y)), half = Math.atan2(R, dist) * (0.5 + spread * 0.9) + 0.08;
  return { x, z, r: R * 1.4 + (palm ? 3 : 1), w: 1e3 + s, d: [x, y, z, palm ? 1.25 : 1, ...rgb(u.color, s), h, f[0], f[1], f[2], R, clear, hh, u.trunk ?? 1, Math.cos(Math.min(1.5, half)), ...aim, spread] };
}

function fixtureRec(f: GardenFixture): Rec {
  const [x, y, z] = f.pos, range = clamp(f.range ?? 8, 0.5, 40), s = f.strength ?? 1;
  let d: V3 = [0, -1, 0], cos = -2, ref = range * 0.35;
  if (f.to) {
    const v: V3 = [f.to[0] - x, f.to[1] - y, f.to[2] - z];
    d = unit(v); cos = Math.cos(clamp(f.cone ?? 0.7, 0.05, 1.55)); ref = Math.max(0.5, Math.hypot(...v));
  }
  return { x, z, r: range, w: s, d: [x, y, z, 2 + range, ...rgb(f.color, s), ref, ...d, cos, 0, 0, 0, 0, 0, 0, 0, 0] };
}

export function packGardenLights(plants: PlantUplight[], fixtures: GardenFixture[]) {
  const recs = [...plants.filter((p) => (p.strength ?? 1) > 0).map(plantRec), ...fixtures.filter((f) => (f.strength ?? 1) > 0).map(fixtureRec)];
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const r of recs) { x0 = Math.min(x0, r.x - r.r); z0 = Math.min(z0, r.z - r.r); x1 = Math.max(x1, r.x + r.r); z1 = Math.max(z1, r.z + r.r); }
  if (!recs.length) x0 = z0 = x1 = z1 = 0;
  const cell = Math.max(4, Math.max(x1 - x0, z1 - z0) / 160);
  const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1;
  const lists: { i: number; k: number }[][] = Array.from({ length: nx * nz }, () => []);
  recs.forEach((r, i) => {
    for (let j = Math.max(0, Math.floor((r.z - r.r - z0) / cell)); j <= Math.min(nz - 1, Math.floor((r.z + r.r - z0) / cell)); j++)
      for (let q = Math.max(0, Math.floor((r.x - r.r - x0) / cell)); q <= Math.min(nx - 1, Math.floor((r.x + r.r - x0) / cell)); q++) {
        const cx = x0 + q * cell, cz = z0 + j * cell;
        const dx = Math.max(cx - r.x, 0, r.x - cx - cell), dz = Math.max(cz - r.z, 0, r.z - cz - cell);
        if (dx * dx + dz * dz > r.r * r.r) continue;
        lists[j * nx + q]!.push({ i, k: r.w - Math.hypot(cx + cell / 2 - r.x, cz + cell / 2 - r.z) / r.r });
      }
  });
  const base = nx * nz * (SLOTS / 4), rows = Math.ceil((base + recs.length * REC) / W) || 1;
  const data = new Float32Array(rows * W * 4).fill(-1);
  let dropped = 0;
  lists.forEach((l, c) => {
    // Uplights first, then the fixtures nearest the cell.
    if (l.length > SLOTS) { l.sort((a, b) => b.k - a.k); dropped += l.length - SLOTS; }
    for (let s = 0; s < Math.min(SLOTS, l.length); s++) data[c * SLOTS + s] = l[s]!.i;
  });
  recs.forEach((r, i) => data.set(r.d, (base + i * REC) * 4));
  return { data, rows, box: [x0, z0, 1 / cell, recs.length ? 1 : 0] as [number, number, number, number], grid: [nx, nz, base] as V3, dropped };
}

// ---------- shaders ----------

const gardenUniforms = {
  glData: { value: null as THREE.Texture | null },
  /** origin xz, 1/cell, on */
  glBox: { value: new THREE.Vector4() },
  /** cells x, cells z, first light texel, gain */
  glGrid: { value: new THREE.Vector4(1, 1, 0, 1) },
  /** fade start, fade end, share of the engine's own uplights, always on */
  glOpt: { value: new THREE.Vector4(180, 260, 1, 0) },
  /** leaf saturation, rolloff, leaf gain, bark gain */
  glLook: { value: new THREE.Vector4(0.9, 0.08, 1, 1) },
  glEngine: { value: 1 },
  /** shade level, greenness, bed gain, on */
  glShade: { value: new THREE.Vector4(1, 0, 1, 0) },
  glVary: { value: 0 },
};

const PARS = /* glsl */ `
uniform highp sampler2D glData;
uniform vec4 glBox, glGrid, glOpt;
uniform float glEngine, glVary;
vec4 glFetch(int i) { return texelFetch(glData, ivec2(i & ${W - 1}, i >> 10), 0); }
// Cheap smooth variation that breaks the beam into clumps.
float glNoise(vec3 x) { vec3 q = sin(x * vec3(2.1, 2.7, 2.3) + sin(x.zxy * 1.7) * 1.5); return saturate(0.5 + 0.7 * q.x * q.y * (0.6 + 0.4 * q.z)); }
// The owner's own crown, where its shader knows it: centre offset from the root and radius; half height.
vec4 glCrown = vec4(0.0); float glCrownH = 0.0;
// Irradiance reaching a point. mode 0: root is the foot of this vertex's plant. 1: unknown plant. 2: beds only.
vec3 glGather(vec3 p, vec3 n, vec3 root, int mode, float leaf, float vis) {
  vec3 acc = vec3(0.0);
  if (glBox.w <= 0.0) return acc;
  float on = max(glOpt.w, smoothstep(0.15, 0.6, srNight)) * (1.0 - smoothstep(glOpt.x, glOpt.y, distance(p, srMainCam)));
  if (on <= 0.0) return acc;
  ivec2 c = ivec2(floor((p.xz - glBox.xy) * glBox.z));
  if (c.x < 0 || c.y < 0 || c.x >= int(glGrid.x) || c.y >= int(glGrid.y)) return acc;
  int cell = (c.y * int(glGrid.x) + c.x) * ${SLOTS / 4};
  for (int k = 0; k < ${SLOTS / 4}; k++) {
    vec4 ids = glFetch(cell + k);
    if (ids.x < 0.0) break;
    for (int j = 0; j < 4; j++) {
      if (ids[j] < 0.0) break;
      int b = int(glGrid.z) + int(ids[j]) * ${REC};
      vec4 A = glFetch(b);
      float e;
      vec3 col;
      if (A.w < 1.5) {
        if (mode == 2) continue;
        if (mode == 0) { vec2 d = root.xz - A.xz; if (dot(d, d) > 0.5) continue; }
        vec4 B = glFetch(b + 1), C = glFetch(b + 2), D = glFetch(b + 3);
        vec3 rel = p - A.xyz;
        float H = B.w, R = C.w, clear = D.x, hh = D.y, palm = step(1.1, A.w), lf = leaf;
        vec3 mid = vec3(0.0, clear + hh, 0.0);
        if (mode == 1) {
          float r2 = dot(rel.xz, rel.xz);
          if (r2 > R * R * 1.3 || rel.y > H * 1.15 || rel.y < -0.5) continue;
          if (rel.y < clear * 0.85) { if (r2 > 1.0) continue; lf = 0.0; }
        }
        col = B.rgb;
        vec3 F = C.xyz - A.xyz;
        vec3 L = normalize(F - rel + vec3(0.0, -1e-3, 0.0));
        if (lf > 0.5) {
          vec4 Q = glFetch(b + 4);
          vec3 aim = Q.xyz;
          if (glCrown.w > 0.0) {
            mid = glCrown.xyz; R = glCrown.w; hh = glCrownH; clear = max(mid.y - hh, 0.0);
            vec2 side = normalize(F.xz + vec2(1e-3, 0.0)) * (R * (0.6 - Q.w * 0.45));
            aim = normalize(mid + vec3(side.x, -0.4 * hh, side.y) - F);
            D.w = cos(min(1.5, atan(R, max(clear + hh * 0.6 - F.y, 1.0)) * (0.5 + Q.w * 0.9) + 0.08));
          }
          float beam = smoothstep(D.w - 0.04, mix(D.w, 1.0, 0.75), dot(-L, aim));
          if (beam <= 0.0) continue;
          // Light dies as it climbs through the crown.
          vec3 ax = vec3(R, hh, R), o = (rel - mid) / ax, l = normalize(L / ax);
          float bq = dot(o, l), disc = bq * bq - dot(o, o) + 1.0, sq = sqrt(max(disc, 0.0));
          float path = max(0.0, -bq + sq - max(0.0, -bq - sq));
          float thru = exp(-path * mix(1.6, 1.2, palm));
          float face = 0.2 + 1.15 * saturate(dot(n, L) * 0.9 + 0.35);
          // Nearer leaves take more of the light.
          float ref = max(clear + hh * 0.5, 1.0), dd = length(F - rel), fall = clamp((ref / max(dd, 0.5)) * sqrt(ref / max(dd, 0.5)), 0.4, 1.8);
          float clump = 0.35 + 1.3 * glNoise(p * (2.6 / max(R, 1.2)));
          e = mix(30.0, 20.0, palm) * beam * thru * face * fall * clump * mix(0.25, 1.3, vis);
          if (glVary > 0.0) {
            // Each plant has its own tone, and light reaches only the outer clumps.
            float own = fract(sin(dot(floor(A.xz), vec2(12.9898, 78.233))) * 43758.5453);
            col *= mix(vec3(1.0), mix(vec3(1.08, 0.97, 0.9), vec3(0.9, 1.02, 1.12), own), glVary);
            e *= mix(1.0, mix(0.35, 1.15, smoothstep(0.2, 0.8, vis)) * (0.6 + 0.8 * clump * 0.6), glVary);
          }
        } else {
          float u = rel.y / max(clear, 1.0);
          // A grazing wash: bright low on the side facing the fitting, fading as it climbs.
          vec2 side = normalize(F.xz + vec2(1e-3, 0.0));
          float facing = saturate(dot(normalize(n.xz + vec2(1e-4, 0.0)), side) * 0.9 + 0.2);
          e = mix(1.0, (0.45 + 1.1 * glNoise(p * vec3(3.0, 0.8, 3.0))) * smoothstep(0.1, 1.2, rel.y), glVary) * 2.6 * D.z * facing * facing * smoothstep(0.0, 0.6, rel.y) * (0.3 + 1.8 * exp(-u * 3.0)) * (1.0 - smoothstep(1.0, 1.7, u));
        }
      } else {
        float rg = A.w - 2.0;
        vec3 v = A.xyz - p; float d2 = dot(v, v), r2 = rg * rg;
        if (d2 > r2) continue;
        vec4 B = glFetch(b + 1);
        col = B.rgb;
        vec4 C = glFetch(b + 2);
        vec3 L = v * inversesqrt(max(d2, 1e-4));
        float ref = B.w, q = d2 / r2, win = saturate(1.0 - q * q);
        float cone = C.w < -1.5 ? 1.0 : smoothstep(C.w, mix(C.w, 1.0, 0.6), dot(-L, C.xyz));
        float fall = min(2.5, (ref * ref + 0.5) / (d2 + 0.5)) * win * win;
        float face = leaf > 0.5 ? (0.25 + 0.9 * saturate(dot(n, L) * 0.7 + 0.4)) * mix(0.3, 1.2, vis) : 0.4 * saturate(dot(n, L));
        e = 8.0 * cone * fall * face * mix(1.0, 0.55 + 0.9 * glNoise(p * 1.3), glVary);
      }
      acc += col * e;
    }
  }
  return acc * (on * glGrid.w);
}
`;

const FPARS = /* glsl */ `
uniform vec4 glLook, glShade;
// Unlit foliage: held at the chosen level and drawn toward leaf green.
vec3 glRest(vec3 c, float leaf) {
  if (glShade.w <= 0.0) return c;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(c, l * vec3(0.78, 1.12, 0.5), glShade.y * leaf) * glShade.x;
}
vec3 glRespond(vec3 E, vec3 alb, float leaf, float micro) {
  E /= 1.0 + max(E.r, max(E.g, E.b)) * glLook.y;
  float l = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  // Light through leaves comes out yellow-green. Pale and dark leaves are drawn partway together.
  vec3 a = mix(alb * (glLook.w * mix(0.5, 1.2, micro) / (1.0 + l * 4.0)), max(mix(vec3(l), alb, glLook.x), 0.0) * vec3(1.25, 1.2, 0.8) * (glLook.z * mix(0.45, 1.25, micro) * clamp(sqrt(0.07 / max(l, 0.01)), 0.6, 1.4)), leaf);
  return E * a * RECIPROCAL_PI;
}
`;

const HIDDEN = 'fRad = srFieldFoliage(fRad, srWorld);';
const KEPT = '(SRF2.z < 0.5 ? srFieldFoliage(fRad, srWorld) : fRad * (SRF2.w * glEngine * smoothstep(1.0, 3.5, dot(fRad, vec3(0.2126, 0.7152, 0.0722)))) + srFieldFoliage(vec3(0.0), srWorld) * glOpt.z)';
const WORLD = 'transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz), normalize(transpose(mat3(viewMatrix)) * transformedNormal + vec3(0.0, 1e-5, 0.0)), vec3(0.0)';

/** How a material's shaders expose what the light needs. */
interface Shape { kind: string; at?: string; pre?: string; v: string; f: string }
const has = (s: string, ...k: string[]) => k.every((x) => s.includes(x));

function shapeOf(v: string, f: string): Shape | null {
  const stock = 'transformed, wn, root, 0, leaf, hero ? saturate((iTint.a - 0.3) / 0.65) : saturate((iTint.a - 0.3) / 0.5)';
  if (has(v, '//VEG_LEAN') && has(f, 'vegMicro')) return { kind: 'stock', at: '//VEG_LEAN', pre: 'vGlE = vec3(0.0);\nif (transformed.y > -9e4) ', v: stock, f: 'material.diffuseContribution, vegLeaf, saturate((vegMicro - 0.4) / 0.6)' };
  if (has(v, 'attribute vec4 dtI3', 'float vis = tint.a', '  transformed = root + rel;') && has(f, 'vegMicro')) return { kind: 'dense-trees', at: '  transformed = root + rel;', v: 'root + rel, wn, root, 0, leaf, saturate((vis - 0.35) / 0.62)', f: 'material.diffuseContribution, vegLeaf, saturate((vegMicro - 0.35) / 0.65)' };
  if (has(v, 'attribute vec4 pmI6', 'float fr =', 'vec4 col =', '  transformed = root + rel;') && has(f, 'vegMicro')) return { kind: 'dense-palms', at: '  transformed = root + rel;', pre: 'glCrown = vec4(lean.x, pmI6.x, lean.y, max(pmI6.y, 0.4)); glCrownH = max(pmI6.z, 0.4);\n', v: 'root + rel, wn, root, 0, leaf, saturate(col.a * (0.6 + 0.8 * fr))', f: 'material.diffuseContribution, vegLeaf, saturate((vegMicro - 0.5) / 0.9)' };
  // Other kits can opt in with a marker `//GARDEN_LIGHT(position, normal, root, leaf, visibility)` in their vertex body.
  const own = /\/\/GARDEN_LIGHT\(([^,]+),([^,]+),([^,]+),([^,]+),([^)]+)\)/.exec(v);
  if (own) return { kind: 'marked', at: own[0], v: `${own[1]}, ${own[2]}, ${own[3]}, 0, ${own[4]}, ${own[5]}`, f: /\bvegLeaf\b/.test(f) ? 'material.diffuseContribution, vegLeaf, 0.7' : 'material.diffuseContribution, 1.0, 0.7' };
  if (has(v, 'vLamp = (lo.rgb * fall', 'vAmb = vec4(wn, lo.a);') && has(f, 'float nIsLeaf', 'nMicro = 1.0')) return { kind: 'stretch-plants', at: 'vAmb = vec4(wn, lo.a);', v: 'wp, wn, nRoot, 0, leaf, saturate(aInfo.y)', f: 'nAlb, nIsLeaf, saturate((nMicro - 0.7) / 0.4)' };
  if (has(v, 'vFit = aFit; vTx = uv; vLit = aLit;') && has(f, 'int shape = int(vFit.x + 0.5)')) return { kind: 'track-leaves', v: `${WORLD}, 1, 1.0, 0.7`, f: 'material.diffuseContribution, 1.0, saturate(tone - 0.3)' };
  if (has(v, 'vFit = aFit; vTx = uv; vLit = aLit;') && has(f, 'srLocalIrradiance += vLit * uEnv.x * (kind == 11')) return { kind: 'track-bark', pre: 'vGlE = vec3(0.0);\nif (abs(aFit.x - 12.0) < 0.5) ', v: `${WORLD}, 1, 0.0, 0.7`, f: 'material.diffuseContribution, 0.0, 0.6' };
  if (has(v, 'vHUv = vec4(uv', 'attribute vec4 hC') && has(f, 'float hOcc', 'hDiff')) return { kind: 'dense-hedges', v: `${WORLD}, 2, 1.0, saturate(hC.a)`, f: 'hDiff, 1.0, saturate(hOcc)' };
  if (!has(v, '#include <project_vertex>', '#include <defaultnormal_vertex>') || !has(f, '#include <lights_physical_fragment>') || f.includes('SR_NO_DIRECT')) return null;
  const veg = /\bvegLeaf\b/.test(f) && /\bvegMicro\b/.test(f);
  return { kind: 'generic', v: `${WORLD}, 1, 1.0, 0.75`, f: veg ? 'material.diffuseContribution, vegLeaf, saturate((vegMicro - 0.4) / 0.6)' : 'material.diffuseContribution, 1.0, 0.7' };
}

/** Returns the shape recognised, or null when the material was left alone. */
export function patchGardenLight(s: { vertexShader: string; fragmentShader: string }): string | null {
  if (!has(s.vertexShader, '#include <common>')) return null;
  const S = shapeOf(s.vertexShader, s.fragmentShader);
  if (!S) return null;
  let v = inject(s.vertexShader, 'common', SR_GLSL + PARS);
  let f = s.fragmentShader;
  if (!has(f, '#include <opaque_fragment>', '#include <clipping_planes_pars_fragment>')) return null;
  const io = 'varying vec3 vGlE;\n', get = `${S.pre ?? ''}vGlE = glGather(${S.v});\n`;
  v = io + (S.at ? v.replace(S.at, () => get + S.at) : inject(v, 'project_vertex', get));
  f = inject(f, 'clipping_planes_pars_fragment', io + FPARS + 'uniform vec4 glOpt;\nuniform float glEngine;\n' + (S.kind === 'marked' ? '#define GARDEN_MARKED\n' : ''));
  // Leaves the owner's normal map tilts downward catch more of the light from below.
  const plain = S.kind === 'generic' || S.kind === 'marked' || S.kind.startsWith('track-');
  const relief = plain ? '' : '\n#ifndef FLAT_SHADED\nglK = clamp(1.0 - 0.8 * ((normal - normalize(vNormal)) * mat3(viewMatrix)).y, 0.6, 1.4);\n#endif\n';
  const parts = S.f.split(', '), bed = S.kind === 'dense-hedges' ? ' * glShade.z' : S.kind === 'track-leaves' ? ' * 0.6' : S.kind === 'stretch-plants' ? ' * 0.35' : '';
  const rest = S.kind === 'track-bark' ? '' : `outgoingLight = glRest(outgoingLight, ${parts[1]});\n`;
  f = inject(f, 'opaque_fragment', `${rest}if (vGlE.r + vGlE.g + vGlE.b > 0.0) { float glK = 1.0;${relief} outgoingLight += glRespond(vGlE${bed}, ${S.f}) * glK; }`, 'before');
  v = v.replace('* nTune.x * nFill.w;', '* nTune.x * nFill.w * glEngine;');
  if (S.kind.startsWith('track-')) f = f.replace('srLocalIrradiance += vLit * uEnv.x', `srLocalIrradiance += ${S.kind === 'track-bark' ? '(kind == 12 ? glEngine : 1.0) * ' : 'glEngine * '}vLit * uEnv.x`);
  // The engine's hidden garden uplights give way to authored ones.
  f = f.replace(HIDDEN, `fRad = ${KEPT};`);
  f = f.replace('fRad = SRC_LEAF > 0.5 ? vec3(0.0) : srFieldFoliage(fRad, srWorld);', `fRad = SRC_LEAF > 0.5 ? vec3(0.0) : ${KEPT};`);
  f = f.replace('hLamp += vHF.rgb * (', 'hLamp += glEngine * vHF.rgb * (').replace('(vHUp * night *', '(vHUp * mix(glOpt.z, glEngine, gard) * night *');
  // The palm kit's stand-in ground spots sit 0.3 m above the foot.
  v = v.replace('float on = pmI4.w *', 'float on = (pmI4.y == 0.3 && pmI4.w == 0.8 ? glOpt.z : glEngine) * pmI4.w *')
    .replace('vec3 up = srFieldFoliage(vec3(0.0), base) * cover;', 'vec3 up = srFieldFoliage(vec3(0.0), base) * (cover * glOpt.z);')
    .replace('vLamp.rgb = E;', 'vLamp.rgb = E * glEngine;');
  s.vertexShader = v; s.fragmentShader = f;
  return S.kind;
}

const patched: Record<string, string> = {};
const seen = new WeakSet<THREE.Material>();
function adopt(m: THREE.Material) {
  if (seen.has(m) || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial || m.name.startsWith('veg-imp')) return;
  seen.add(m);
  extendMaterial(m, { id: 'gardenlight', order: 100, uniforms: gardenUniforms, apply(s) { patched[m.name || m.uuid] = patchGardenLight(s) ?? 'skipped'; } });
}
function adoptAll(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = (c as THREE.Mesh).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) adopt(x);
  });
}

// ---------- API ----------

async function driver(ctx: WorldContext): Promise<VegDriver | null> {
  if (ctx.quality.level === 0) return null;
  const d = await liveDriver(ctx.params.manual ? 60000 : 15000);
  return d?.view ? d : null;
}

/** Plants now drawn within `radius` of (x, z), dense and stock, ready to pass to `addGardenLight`. */
export async function gardenPlants(ctx: WorldContext, x: number, z: number, radius: number, o: { shrubs?: boolean } = {}): Promise<{ plants: GardenPlant[]; beds: DenseBed[] }> {
  const plants: GardenPlant[] = [], beds: DenseBed[] = [];
  const d = await driver(ctx);
  if (!d) return { plants, beds };
  await runnerOf.get(d)?.loaded().catch(() => {});
  const inside = (p: V3) => Math.hypot(p[0] - x, p[2] - z) <= radius;
  for (const l of denseShown()) {
    for (const t of l.trees) if (inside(t.pos)) plants.push({ id: t.id, kind: l.part === 'palms' || isPalm(t.form) ? 'palm' : 'tree', source: 'dense', form: t.form, pos: t.pos, height: t.height, crown: t.crown, clear: t.clear });
    for (const b of l.beds) if (b.inner.some(inside)) beds.push(b);
  }
  const F = d.field;
  // Apply pending clearances first; sync can also reallocate F.d.
  F.sync();
  const D = F.d;
  const take = (i: number) => {
    if (!D.on[i] || D.indoor[i]) return;
    const s = INFO[D.sp[i]!]!, tall = s.kind === 'tree' || s.kind === 'palm';
    if (!tall && !(o.shrubs && s.kind === 'shrub')) return;
    const pos: V3 = [D.x[i]!, D.y[i]!, D.z[i]!];
    if (!inside(pos)) return;
    const k = D.scale[i]!, height = s.height * k;
    plants.push({ id: `stock-${i}`, kind: s.kind as GardenPlant['kind'], source: 'stock', form: s.id, pos, height, crown: s.crown * k * D.spread[i]!, clear: height * (s.kind === 'palm' ? 0.65 : tall ? 0.35 : 0) });
  };
  F.forCells(x - radius, z - radius, x + radius, z + radius, (c) => {
    for (let i = c.start; i < c.end; i++) take(i);
    if (c.extra) for (const i of c.extra) take(i);
  });
  return { plants, beds };
}

let current: GardenLight | null = null;

/**
 * Announce that `addGardenLight` is coming, so dense planting built meanwhile compiles its shaders
 * once, already patched. Until the light is added the patch changes nothing. Returns a release.
 */
export function expectGardenLight(): () => void {
  if (current || denseHook.prepare) return () => {};
  denseHook.prepare = adoptAll;
  return () => { if (!current && denseHook.prepare === adoptAll) denseHook.prepare = null; };
}

/**
 * Light foliage with authored uplights and fixtures. One set is live at a time; a second call
 * replaces the first. Resolves null on the low tier or without vegetation.
 */
export async function addGardenLight(ctx: WorldContext, o: GardenLightOptions = {}): Promise<GardenLight | null> {
  const d = await driver(ctx);
  if (!d?.view) return null;
  current?.dispose();
  const U = gardenUniforms, view = d.view;
  let look = { ...LOOK, ...o.look }, on = true, w = 1, any = false, dead = false, frames = 0;
  const stats = { plants: 0, fixtures: 0, dropped: 0, texMB: 0 };
  const sig = () => denseShown().map((l) => l.object.id).join();
  let shown = sig();
  const scan = () => { adoptAll(view.root); for (const l of denseShown()) adoptAll(l.object); };
  const apply = () => {
    U.glBox.value.w = on && any ? 1 : 0;
    const ease = (a: number, b: number) => a + (b - a) * w;
    U.glGrid.value.w = look.gain * w;
    U.glLook.value.set(look.saturation, look.rolloff, look.leaf, look.bark);
    U.glOpt.value.set(look.reach * 0.7, look.reach, on && !o.keepEngineUplights ? 1 - w : 1, o.always ? 1 : 0);
    U.glEngine.value = on ? ease(1, look.engine) : 1;
    U.glVary.value = look.vary;
    U.glShade.value.set(ease(1, look.shade), look.green * w, look.bed, on && w > 0 && (look.shade !== 1 || look.green > 0) ? 1 : 0);
  };
  denseHook.prepare = adoptAll;
  // Stock batches appear as models stream in.
  const wF = wrap(view, 'onFrame'), prev = wF.below;
  const hook: typeof prev = (cam) => {
    prev?.(cam);
    if (dead || frames++ % 30) return;
    scan();
    const now = sig();
    if (now !== shown) { shown = now; o.onPlants?.(); }
  };
  wF.set(hook);

  const h: GardenLight = {
    set(l) {
      if (dead) return;
      const P = packGardenLights(l.plants ?? [], l.fixtures ?? []);
      U.glData.value?.dispose();
      const t = new THREE.DataTexture(P.data, W, P.rows, THREE.RGBAFormat, THREE.FloatType);
      t.needsUpdate = true; U.glData.value = t;
      U.glBox.value.set(...P.box); U.glGrid.value.set(...P.grid, look.gain);
      any = P.box[3] > 0; apply();
      Object.assign(stats, { plants: l.plants?.length ?? 0, fixtures: l.fixtures?.length ?? 0, dropped: P.dropped, texMB: +(P.data.byteLength / 1e6).toFixed(2) });
      scan();
    },
    tune(l) { if (!dead) { look = { ...look, ...l }; apply(); } },
    fade(v) { if (!dead && v !== w) { w = v; apply(); } },
    setEnabled(v) { if (!dead) { on = v; apply(); } },
    adopt: adoptAll,
    stats: () => ({ ...stats, materials: { ...patched } }),
    dispose() {
      if (dead) return;
      dead = true; on = false; apply();
      if (denseHook.prepare === adoptAll) denseHook.prepare = null;
      wF.off();
      if (current === h) current = null;
    },
  };
  current = h;
  h.set(o);
  return h;
}
