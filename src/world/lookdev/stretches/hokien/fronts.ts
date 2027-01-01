// Modelled frontages of Upper Hokien Street: the elevation of PARKROYAL's service wall, facade materials,
// building helpers, the wall itself, One Upper Pickering and the other buildings along the street.
import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import type { BuildingIndex, BuildingInfo, Vec2 } from '../../../buildings/api';
import type { Override } from '../../../buildings/core/types';
import * as hotel from '../../../landmarks/parkroyal-pickering/plan';
import type { PlantSpec } from '../../../vegetation/core/api';
import { cross, G, I, M, mixHex, norm, rgb, Rng, S, scaleHex, STRIDE, sub, Xf, type Buf, type V } from '../../stretch/dress/geo';
import { dining } from '../../stretch/dress/props';
import { ledge, surround } from '../../stretch/dress/relief';
import type { Site } from '../../stretch/dress/site';
import { dimTables, graft, hongLim } from '../../mm/hong-lim-market/market';
import { along, AXIS_S, HOKIEN, leftOf, onAxis } from './plan';
import { cellRect, type Cell } from './signs';

// Elevation of the PARKROYAL service wall, read from street photographs.

/** Hotel coordinates with z = 0 on the rear wall. +x runs back toward South Bridge Road, +z faces the street. */
export const REAR = Xf.yaw([...hotel.ORIGIN] as V, hotel.ROT).at(0, 0, hotel.SITE.z1);

const WALL = { x0: hotel.GROUND.x0, x1: hotel.REAR_X, west: hotel.SITE.x0, mid: hotel.UNDER, top: hotel.DECK };
/** How far the cladding stands off the landmark's wall. */
const SKIN = 0.3;
/** West of this line the wall is dark layered courses. */
const COURSED = -35.6;

type Kind = 'bay' | 'stair' | 'shutter' | 'louvre' | 'blocks' | 'door' | 'hose' | 'hatch' | 'vent' | 'window' | 'slot' | 'slit';
interface Hole { a: number; b: number; y0: number; y1: number; k: Kind }
const hole = (a: number, b: number, y0: number, y1: number, k: Kind): Hole => ({ a, b, y0, y1, k });

/** Openings from the east corner westward. Deep ones keep the places the landmark cut for them. */
const LOW: Hole[] = [
  ...[2.6, 5.4, 8.2, 11, 13.8].flatMap((y) => [hole(70.0, 70.9, y, y + 0.7, 'slit'), hole(71.2, 72.1, y, y + 0.7, 'slit')]),
  hole(67.8, 69.2, 0, 3.0, 'hose'),
  hole(57.4, 67.4, 0, 7.2, 'stair'),
  hole(52.8, 55.8, 1.2, 4.2, 'louvre'), hole(52.8, 55.8, 5.0, 6.7, 'blocks'),
  hole(44.4, 50.6, 0, 4.4, 'shutter'), hole(44.4, 50.6, 4.4, 5.9, 'vent'),
  hole(37.6, 40.4, 4.6, 6.3, 'vent'),
  hole(27.6, 29.0, 0, 3.0, 'door'), hole(26.4, 27.6, 6.2, 7.4, 'hatch'),
  hole(8.6, 10.8, 4.6, 6.3, 'vent'),
  hole(-9, -1.8, 0, 4.8, 'bay'), hole(-7.6, -3.6, 9.6, 10.8, 'window'),
  hole(-19.6, -17.4, 4.6, 6.3, 'vent'),
  hole(-38.0, -36.2, 0, 3.2, 'hose'),
];

/** Car park slots high on the wall, staggered as the photographs from South Bridge Road show. */
const HIGH: Hole[] = hotel.REAR_SLOTS
  .filter(([a, b, y], i) => b - a < 2 || y > 20 || i % 3 !== 1)
  .map(([a, b, y0, y1]) => hole(a, b, y0, y1, b - a < 2 ? 'slit' : 'slot'));

/** Edges that shed dirty water down the cladding: [x0, x1, y, reach, strength]. */
const RUNOFF: [number, number, number, number, number][] = [
  [37.6, 40.4, 4.6, 4.2, 1.0], [8.6, 10.8, 4.6, 3.6, 0.7], [-19.6, -17.4, 4.6, 3.6, 0.7],
  [-7.6, -3.6, 9.6, 3.0, 0.6], [26.4, 27.6, 6.2, 2.2, 0.5],
  // Rust-brown staining on the lower courses near the west end.
  [-31.5, -27.5, 3.6, 3.4, 0.9],
  ...HIGH.filter((h) => h.k === 'slot').map((h): [number, number, number, number, number] => [h.a, h.b, h.y0, 2.2, 0.4]),
];

/** Surfaces this stretch adds to the shared dress material. */
const H = {
  /** Curtain glazing in 1.5 x 3.3 m panes, with blinds and a few lit rooms after dark. */
  curtain: 70,
  /** Lamp or lit sign that stays on by day. */
  lamp: 71,
  /** Smooth painted steel or gloss paint, kept clear of the plaster relief. par = roughness. */
  enamel: 72,
  /** Photographic atlas cell. par = roughness; em lights it by day and night. */
  photo: 73,
  /** Tiled photographic wall in metres. par picks the tile in TILES. */
  wall: 74,
  /** Interior-mapped room behind an opening. Use `glaze`. */
  behind: 75,
  /** Office glazing in 6 x 4.2 m rooms with interiors. */
  office: 76,
  /** One cladding panel: uv in metres from its corner, em and par its width and height. */
  panel: 77,
  /** Finely ribbed dark courses. */
  ribs: 78,
} as const;

/** [cell, width, height in metres, roughness] of each tiled wall. */
const TILES: [Cell, number, number, number][] = [['slats', 8, 3.5, 0.6], ['cast', 4, 2.4, 0.85], ['render', 6, 2.6, 0.85]];
const TILE = { slats: 0, cast: 1, render: 2 } as const;
const ROOMS: Cell[] = ['lobby', 'lounge', 'sitting', 'foyer', 'garage'];
/** Rooms seen through glazing. Numbers from 100 are layers of the shared interior library. */
const ROOM = { lobby: 0, lounge: 1, sitting: 2, foyer: 3, garage: 4, office: 100, open: 104, meeting: 108, hall: 112, shop: 116, cafe: 120, dining: 124, hotel: 128, plant: 132 } as const;

/**
 * A pane over [x0, x1] × [y0, y1] at z, looking into a room `depth` metres deep. The room may extend past the pane
 * by `side` and `over`. `gain` is the interior light; `open` leaves the glass out.
 */
function glaze(g: G, x0: number, y0: number, x1: number, y1: number, z: number, room: number, o: { gain?: number; depth?: number; side?: number; over?: number; seed?: number; tint?: number; open?: boolean } = {}) {
  const side = o.side ?? 0.6, over = o.over ?? 0.4, w = x1 - x0, h = y1 - y0, f = g.f;
  const fill = g.fill, recv = g.recv, enc = g.enc;
  g.m(H.behind, o.tint ?? 0xffffff, o.gain ?? 1, room + Math.min(0.95, Math.max(0.05, o.seed ?? 0.3)));
  g.fill = [w + 2 * side, h + over, o.depth ?? 6]; g.recv = 0; g.enc = o.open ? 1 : 0;
  g.quadW(f.p(x0, y0, z), f.p(x1, y0, z), f.p(x1, y1, z), f.p(x0, y1, z), 1, 1, [side, 0, side + w, 0, side + w, h, side, h]);
  g.fill = fill; g.recv = recv; g.enc = enc;
}

/** Marks everything in `b` from vertex `from` on as standing in a recess behind the hotel's wall. */
function inRecess(b: Buf, from: number) { for (let i = from; i < b.n; i++) b.a[i * STRIDE + 12] += 100; }

const n3 = (v: number) => v.toFixed(3);
const v4 = (c: Cell) => { const r = cellRect(c, 6); return `vec4(${r[0].toFixed(6)}, ${r[1].toFixed(6)}, ${(r[2] - r[0]).toFixed(6)}, ${(r[3] - r[1]).toFixed(6)})`; };
const PARS = /* glsl */ `
const vec4 hTile[${TILES.length}] = vec4[${TILES.length}](${TILES.map((t) => v4(t[0])).join(', ')});
const vec3 hTileM[${TILES.length}] = vec3[${TILES.length}](${TILES.map((t) => `vec3(${t[1].toFixed(2)}, ${t[2].toFixed(2)}, ${t[3].toFixed(2)})`).join(', ')});
const vec4 hRoom[${ROOMS.length}] = vec4[${ROOMS.length}](${ROOMS.map(v4).join(', ')});
// Mirrored repeat inside one atlas cell.
vec3 hTiled(int i, vec2 m, vec2 dx, vec2 dy) {
  vec4 r = hTile[i]; vec2 sz = hTileM[i].xy, q = m / sz;
  vec2 f = 1.0 - abs(mod(q, 2.0) - 1.0);
  vec2 k = r.zw / sz;
  return textureGrad(dAtlas, r.xy + f * r.zw, clamp(dx * k, -0.01, 0.01), clamp(dy * k, -0.01, 0.01)).rgb;
}
const vec3 hO = vec3(${REAR.o.map(n3).join(', ')});
const vec2 hX = vec2(${REAR.x[0].toFixed(5)}, ${REAR.x[2].toFixed(5)});
const float hTop = ${n3(WALL.top)};
vec2 hWallD(vec3 d) { return vec2(dot(d.xz, hX), d.y); }
vec2 hWall(vec3 p) { return hWallD(p - hO); }
const vec4 hWearR = ${v4('wear')};
float hMirrorU(float u) { return 1.0 - abs(mod(u, 2.0) - 1.0); }
vec3 hWear(vec2 q, vec2 dx, vec2 dy) { return textureGrad(dAtlas, hWearR.xy + clamp(q, 0.0, 1.0) * hWearR.zw, clamp(dx * hWearR.zw, -0.01, 0.01), clamp(dy * hWearR.zw, -0.01, 0.01)).rgb; }
const vec4 hRun[${RUNOFF.length}] = vec4[${RUNOFF.length}](${RUNOFF.map((r) => `vec4(${r.slice(0, 4).map(n3).join(', ')})`).join(', ')});
const float hRunK[${RUNOFF.length}] = float[${RUNOFF.length}](${RUNOFF.map((r) => n3(r[4])).join(', ')});
// Strength of the water shed over this point, and how far down its reach the point lies.
vec2 hRunoff(vec2 w) {
  vec2 o = vec2(0.0);
  for (int i = 0; i < ${RUNOFF.length}; i++) {
    vec4 r = hRun[i]; float t = (r.z - w.y) / r.w;
    if (t > 0.0 && t < 1.0) {
      float k = hRunK[i] * smoothstep(r.x - 0.5, r.x + 0.8, w.x) * (1.0 - smoothstep(r.y - 0.8, r.y + 0.5, w.x));
      if (k > o.x) o = vec2(k, t);
    }
  }
  return o;
}
// Where a ray entering a box room leaves it, as a coordinate in a one-point photograph of that room.
vec2 hBox(vec3 p, vec3 rd, vec3 R, float back) {
  vec3 iv = 1.0 / (rd + vec3(equal(rd, vec3(0.0))) * 1e-4 + 1e-5);
  vec3 tw = max(-p * iv, (R - p) * iv);
  vec3 h = clamp((p + rd * min(min(tw.x, tw.y), tw.z)) / R, 0.0, 1.0);
  return 0.5 + (h.xy - 0.5) / (1.0 + back * h.z);
}
vec3 hInside(int i, vec3 p, vec3 rd, vec3 R, float seed, float lod) {
  bool own = i < 50;
  vec2 u = hBox(p, rd, R, own ? 1.3 : dBack);
  if (seed > 0.5) u.x = 1.0 - u.x;
  if (own) { vec4 r = hRoom[clamp(i, 0, ${ROOMS.length - 1})]; return textureLod(dAtlas, r.xy + u * r.zw, clamp(lod, 0.0, 4.0)).rgb; }
  return textureLod(dRooms, vec3(u, float(i - 100)), clamp(lod, 0.0, 6.0)).rgb;
}
// The street mirrored in glass: dark frontage and trees low down, sky above.
vec3 hMirror(vec3 V, vec3 N, vec2 jit) {
  vec3 r = reflect(-V, normalize(N + vec3(jit.x, jit.y, jit.x * 0.7)));
  float az = atan(r.z, r.x);
  vec4 n = textureLod(dNoise, vec2(az * 0.9, r.y * 0.8), 1.0);
  float sky = smoothstep(0.18, 0.5, r.y + (n.r - 0.5) * 0.7);
  vec3 low = mix(vec3(0.05, 0.055, 0.05), vec3(0.16, 0.16, 0.15), smoothstep(0.45, 0.75, n.g));
  return mix(low, vec3(0.62, 0.7, 0.8), sky);
}
`;

const SURF = /* glsl */ `
if (id == 70) {
  vec2 cell = vec2(1.5, 3.3), q = uv / cell, ci = floor(q), cf = fract(q);
  float h1 = dH(ci + floor(vDW.xz / 40.0)), h2 = dH(ci * 1.7 + 3.1);
  float k = 1.0 - smoothstep(0.1, 0.45, fw);
  float spandrel = step(cf.y, 0.28);
  float blind = step(1.0 - 0.5 * h2 * step(0.8, h1), cf.y) * (1.0 - spandrel);
  float mull = max(dLine(min(cf.x, 1.0 - cf.x) * cell.x, 0.04, fw), dLine((cf.y - 0.28) * cell.y, 0.05, fw));
  alb *= mix(1.0, 0.9 + 0.2 * h1, k);
  alb = mix(alb, alb * 1.35 + 0.01, spandrel * k);
  alb = mix(alb, vec3(0.12, 0.12, 0.12), blind * 0.45 * k);
  alb = mix(alb, vec3(0.05, 0.055, 0.06), mull * k);
  rough = mix(mix(0.14, 0.2, h2), 0.45, max(spandrel, mull) * k); metal = 0.45 * (1.0 - blind * k);
  bn += (vec2(h1, h2) - 0.5) * 0.02 * k;
  dEmit = vec3(1.0, 0.72, 0.42) * step(0.72, h2) * (1.0 - spandrel) * (0.4 + 0.8 * h1) * on * inv * 0.5;
  em = 0.0;
} else if (id == 71) {
  dEmit = alb * em * inv * dTune.y; alb *= 0.3; rough = 0.4; em = 0.0;
} else if (id == 72) {
  alb *= 0.92 + 0.14 * wn.b; rough = clamp(par + (wn.a - 0.5) * 0.15, 0.1, 1.0);
} else if (id == 73) {
  alb *= textureGrad(dAtlas, uv, dx, dy).rgb * hK.z;
  rough = clamp(par + (wn.a - 0.5) * 0.16, 0.08, 1.0);
  dEmit = alb * em * inv * mix(1.0, 1.6, on); em = 0.0;
} else if (id == 74) {
  int ti = int(par + 0.5);
  vec3 t = hTiled(ti, uv, dx, dy);
  float broad = textureGrad(dNoise, uv / 41.0, dx / 41.0, dy / 41.0).r;
  alb *= t * hK.z * (0.88 + 0.24 * broad);
  rough = hTileM[ti].z + (wn.a - 0.5) * 0.14;
  if (abs(N.y) < 0.7) {
    // Splash and grime along the foot of the wall, and rain streaks.
    float foot = 1.0 - smoothstep(0.1, 1.2 + wn.r, uv.y);
    vec2 sv = vec2(4.0, 14.0);
    float run = smoothstep(0.6, 0.9, textureGrad(dNoise, uv / sv, dx / sv, dy / sv).g);
    alb *= mix(vec3(1.0), vec3(0.62, 0.6, 0.57), max(foot * 0.8, run * 0.35)); rough = mix(rough, 0.85, foot);
  }
  rough = clamp(rough, 0.1, 1.0);
} else if (id == 77) {
  // One cladding panel. uv runs in metres from its lower left corner; em and par hold its size.
  vec2 size = vec2(em, par);
  vec2 w = hWall(vDW), wx = hWallD(px), wy = hWallD(py);
  vec2 o = floor((w - uv) * 4.0 + 0.5);
  float h1 = dH(o), h2 = dH(o + 17.3), h3 = dH(o + 41.9);
  float k = 1.0 - smoothstep(0.06, 0.35, fw);
  // Grain of the panel itself.
  vec2 gq = vec2(fract(h1 * 3.7) * 0.7 + uv.x / 8.0, clamp(uv.y / 3.2 + h2 * 0.2, 0.02, 0.98));
  float grain = hWear(gq, dx / vec2(8.0, 3.2), dy / vec2(8.0, 3.2)).b - 0.214;
  alb *= (1.0 + grain * 1.6) * (0.96 + 0.08 * uv.y / size.y);
  vec4 broad = textureGrad(dNoise, w / 37.0, wx / 37.0, wy / 37.0);
  alb *= 0.92 + 0.16 * broad.r;
  // Faint joints.
  vec2 e = min(uv, size - uv);
  float fx = abs(dx.x) + abs(dy.x) + 1e-4, fy = abs(dx.y) + abs(dy.y) + 1e-4;
  float joint = max(dLine(e.x, 0.007, fx), dLine(e.y, 0.007, fy));
  alb *= 1.0 - 0.55 * joint;
  // Weathering: grime at the foot, water shed by openings and the coping, and the odd stained panel.
  float dirt = 0.0;
  float reach = 1.0 + 1.6 * broad.g + 0.5 * h3;
  if (w.y < reach) dirt = 1.0 - hWear(vec2(hMirrorU(w.x / 9.0), clamp(w.y / reach, 0.02, 0.98)), wx / vec2(9.0, reach), wy / vec2(9.0, reach)).g;
  dirt *= 0.55;
  vec2 run = hRunoff(w);
  float under = hTop - w.y;
  float drip = (1.0 - smoothstep(0.0, 3.5, under)) * 0.3 * step(under, 3.5);
  float t = run.x > 0.0 ? run.y : under / 3.5, amt = run.x > 0.0 ? run.x : drip;
  if (amt > 0.0) {
    // Blurred, broken up and faded in below the edge, so no hard row of drips forms.
    vec2 soft = vec2(0.03, 0.05), sv = vec2(3.0, 9.0);
    float streak = 1.0 - hWear(vec2(hMirrorU(w.x / 7.0 + 0.3), clamp(0.9 - t * 0.9, 0.02, 0.98)), soft, soft.yx).r;
    float blot = smoothstep(0.35, 0.75, textureGrad(dNoise, w / sv, wx / sv, wy / sv).g);
    float fade = smoothstep(0.0, 0.15, t) * (1.0 - smoothstep(0.3, 1.0, t));
    dirt = max(dirt, amt * fade * (0.2 + 0.35 * streak) * (0.3 + 0.9 * blot));
  }
  if (h3 > 0.94) dirt = max(dirt, 0.15 * (1.0 - hWear(vec2(h2 * 0.8 + uv.x / 8.0, clamp(uv.y / size.y, 0.02, 0.98)), vec2(0.02), vec2(0.0, 0.02)).r));
  vec3 stain = mix(vec3(0.6, 0.6, 0.6), vec3(0.66, 0.6, 0.54), smoothstep(0.55, 0.75, broad.b));
  alb *= mix(vec3(1.0), stain, clamp(dirt, 0.0, 1.0)) * hK.z;
  // Each panel sits a hair off true, so reflections break up along the wall.
  bn += (vec2(h1, h2) - 0.5) * 0.035 * k;
  rough = mix(mix(0.32, 0.55, h2) + (wn.a - 0.5) * 0.1, 0.85, max(dirt, joint));
  metal = 0.12 * (1.0 - dirt);
  em = 0.0;
} else if (id == 78) {
  // Fine horizontal ribs of the dark courses at the west end.
  float s = fract(uv.y / 0.11), k = 1.0 - smoothstep(0.02, 0.08, fw);
  alb *= mix(0.85, 0.55 + 0.6 * smoothstep(0.1, 0.9, s), k) * (0.9 + 0.2 * wn.r);
  bn.y += (0.5 - s) * 0.8 * k; rough = 0.7;
} else if (id == 75 || id == 76) {
  vec3 Tg = normalize(vec3(N.z, 0.0, -N.x) + 1e-5);
  float nv = max(dot(V, N), 0.06);
  // Grazing views are eased toward the front so the photograph inside does not smear.
  vec3 rd = normalize(vec3(-dot(V, Tg) * 0.5, -V.y * 0.8, max(nv, 0.6)));
  float lod = log2(max(fw * 110.0, 1.0));
  vec2 pc = floor(uv / vec2(1.5, 4.2));
  vec2 jit = (vec2(dH(pc + 1.3), dH(pc + 7.1)) - 0.5) * 0.025;
  float fr = 0.06 + 0.5 * pow(1.0 - nv, 4.0);
  vec3 room; float glass = 1.0, cover = 0.0;
  if (id == 75) {
    int ri = int(par + 0.001); float seed = fract(par);
    vec3 R = max(vDLight.rgb, vec3(0.5));
    room = hInside(ri, vec3(clamp(uv, vec2(0.001), R.xy - 0.001), 0.0), rd, R, seed, lod);
    glass = 1.0 - step(0.5, enc); dEnc = 0.0; enc = 0.0;
  } else {
    vec2 C = vec2(6.0, 4.2), ci = floor(uv / C), cf = uv - ci * C;
    float h1 = dH(ci + 11.0), h2 = dH(ci * 1.3 + 2.0);
    room = hInside(100 + int(h1 * 8.0), vec3(cf, 0.0), rd, vec3(C, 7.0), h2, lod) * (0.45 + 0.9 * step(0.35, h2) * (0.6 + 0.4 * h1));
    float drop = h1 > 0.7 ? 4.2 - (h2 * 2.2 + 0.4) : 9.0;
    room = mix(room, vec3(0.3, 0.29, 0.27), step(drop, cf.y) * 0.85);
    vec2 m = abs(fract(uv / vec2(1.5, 4.2) + 0.5) - 0.5) * vec2(1.5, 4.2);
    cover = max(dLine(m.x, 0.04, fw), dLine(m.y, 0.12, fw));
    fr = 0.16 + 0.6 * pow(1.0 - nv, 4.0);
  }
  room *= alb;
  vec3 lit2 = room * em * hK.w * mix(1.0, 1.5, on);
  vec3 mir = hMirror(V, N, jit) * hK.w * 1.3 * (1.0 - on * 0.9);
  dEmit = mix(lit2, mix(lit2, mir, fr), glass) * (1.0 - cover) * inv;
  alb = vec3(0.012) + cover * 0.03; rough = mix(0.8, 0.1, glass); dGlass = glass; em = 0.0; dAO = 1.0;
}
`;

/** The landmark's daylight for its rear wall, when that module is present. */
const rearLight = Object.values(import.meta.glob<{ relightRear?: (m: THREE.Material) => void }>('../../../landmarks/parkroyal-pickering/parkroyal-light-rear*.ts', { eager: true }));

/** Adds this stretch's surfaces to a finished dress material. */
export function extendDress(m: THREE.Material) {
  // Gain of interior lamps by day, share of sky light kept under cover, gain of facade textures, gain of rooms behind glass.
  const k = { value: new THREE.Vector4(0.16, 0.55, 1.0, 0.5) };
  extendMaterial(m, {
    id: 'hokien-dress', order: 30, uniforms: { hK: k },
    apply(s) {
      // Recesses that the landmark's own construction crosses are drawn with their depth folded into the gap in
      // front of its wall, so they show through the opening while everything on the street still covers them.
      s.vertexShader = s.vertexShader.replace('vDUv = dUv; vDCol = dCol; vDSurf = dSurf;', 'vDUv = dUv; vDCol = dCol; vDSurf = dSurf; float hFold = step(99.5, dSurf.x); vDSurf.x -= 100.0 * hFold;')
        .replace('#include <project_vertex>', `#include <project_vertex>
if (hFold > 0.5) {
  const vec3 O = vec3(${REAR.o.map((v) => v.toFixed(3)).join(', ')});
  const vec3 Nz = vec3(${REAR.z.map((v) => v.toFixed(5)).join(', ')});
  float c = dot(cameraPosition - O, Nz), p = dot(vDW - O, Nz);
  if (c > ${(SKIN + 0.2).toFixed(2)} && p < ${SKIN.toFixed(2)}) {
    float q = ${SKIN.toFixed(2)} - (${SKIN.toFixed(2)} - p) * 0.07;
    vec4 cp = projectionMatrix * vec4(mvPosition.xyz * ((c - q) / (c - p)), 1.0);
    gl_Position.z = cp.z / cp.w * gl_Position.w;
  }
}`);
      let f = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 hK;');
      f = f.replace('float dH(vec2 p)', PARS + 'float dH(vec2 p)');
      f = f.replace(/\bdiscard;/g, '{}');
      f = f.replace('if (id != 44 && id != 54 && id != 45 && id != 46 && id != 52 && id != 62) {', 'if (id < 70 && id != 44 && id != 54 && id != 45 && id != 46 && id != 52 && id != 62) {');
      f = f.replace('if (id != 44 && id != 54 && id != 45 && id != 46) {', SURF + 'if (id < 70 && id != 44 && id != 54 && id != 45 && id != 46) {');
      // Interiors: `enc` is the share of cover. By day they keep a little of the sky and the light of their own lamps.
      f = f.replace('float dAO = vDCol.a;', 'vec3 hIn = vec3(0.0); float dAO = vDCol.a;');
      f = f.replace('srSkyVis = mix(1.0, 0.25, encK); srIndoorMix = encK * 0.8;', 'srSkyVis = mix(1.0, 0.2, encK); srIndoorMix = encK * 0.6;');
      f = f.replace('srLocalIrradiance = dGlass > 0.5 ? vec3(0.0) : irr;', `if (dGlass < 0.5 && encK > 0.0) {
    hIn = vDLight.rgb * alb * (0.35 + 0.65 * dAO) * hK.x * encK * (1.0 - on) * inv;
    irr *= 1.0 - encK * (1.0 - on);
  }
  srLocalIrradiance = dGlass > 0.5 ? vec3(0.0) : irr;`);
      f = f.replace('#include <aomap_fragment>', `{
  float hk = dEnc * (1.0 - dEnv.x), keep = mix(1.0, hK.y, hk);
  reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * keep + hIn;
  reflectedLight.indirectSpecular *= keep * (dGlass > 0.5 ? 0.35 : 1.0);
  reflectedLight.directDiffuse *= mix(1.0, 0.6, hk);
  if (dGlass > 0.5) reflectedLight.directSpecular *= 0.3;
}
#include <aomap_fragment>`);
      s.fragmentShader = f;
    },
  });
  for (const r of rearLight) r.relightRear?.(m);
}

/** Alpha-cut creepers and shrubs. */
export function leafMaterial(map: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ map, color: 0xb4b4b4, alphaTest: 0.45, roughness: 0.9, side: THREE.DoubleSide, vertexColors: true });
  m.name = 'hokien-leaves'; m.userData.pbr = 'own';
  return m;
}

// Building blocks shared by the two WOHA frontages on the right of the street: layered precast courses,
// glazed bays and the planting that spills over them.

const tile = (g: G, t: keyof typeof TILE, hex = 0xffffff) => g.m(H.wall, hex, 0, TILE[t]);
const photo = (g: G, c: Cell, rough = 0.55, hex = 0xffffff, em = 0) => { g.img(cellRect(c), em, H.photo, hex); g.par = rough; return g; };
const steel = (g: G, hex: number, rough = 0.45) => g.m(H.enamel, hex, 0, rough);
const cover = (g: G, enc: number, k: number, hex = 0xffe2bc) => { g.enc = enc; const c = rgb(hex); g.fill = [c[0] * k, c[1] * k, c[2] * k]; g.recv = 0.3; };
const clear = (g: G) => { g.enc = 0; g.fill = [0, 0, 0]; g.recv = 1; g.ao = 1; };

/** Quad with explicit uv and per-corner occlusion. */
function face(g: G, p: [V, V, V, V], uv: number[], ao: number[]) {
  const f = g.f, W = p.map((q) => f.p(...q));
  const N = norm(cross(sub(W[1], W[0]), sub(W[3], W[0])));
  const i = g.b.n;
  for (let k = 0; k < 4; k++) g.vw(W[k], N, uv[k * 2], uv[k * 2 + 1], ao[k]);
  g.quadIdx(i, i + 1, i + 2, i + 3);
}
/** Front quad whose uv follows the wall, so neighbouring pieces share one surface. */
const front = (g: G, a: number, y0: number, b: number, y1: number, z: number, ao0 = 1, ao1 = 1) =>
  face(g, [[a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z]], [a, y0, b, y0, b, y1, a, y1], [ao0, ao0, ao1, ao1]);

/** Box standing out of a wall, with wall-continuous uv. */
function block(g: G, a: number, y0: number, b: number, y1: number, z0: number, z1: number, ao0 = 1, ao1 = 1, top = true, under = true) {
  front(g, a, y0, b, y1, z1, ao0, ao1);
  face(g, [[b, y0, z1], [b, y0, z0], [b, y1, z0], [b, y1, z1]], [z1, y0, z0, y0, z0, y1, z1, y1], [ao0 * 0.9, ao0 * 0.6, ao1 * 0.6, ao1 * 0.9]);
  face(g, [[a, y0, z0], [a, y0, z1], [a, y1, z1], [a, y1, z0]], [z0, y0, z1, y0, z1, y1, z0, y1], [ao0 * 0.6, ao0 * 0.9, ao1 * 0.9, ao1 * 0.6]);
  if (top) face(g, [[a, y1, z1], [b, y1, z1], [b, y1, z0], [a, y1, z0]], [a, z1, b, z1, b, z0, a, z0], [1, 1, 0.7, 0.7]);
  if (under) face(g, [[a, y0, z0], [b, y0, z0], [b, y0, z1], [a, y0, z1]], [a, z0, b, z0, b, z1, a, z1], [0.5, 0.5, 0.8, 0.8]);
}

/** Inner faces of a recess running back from z to zb. */
function reveal(g: G, a: number, y0: number, b: number, y1: number, z: number, zb: number, inner = 0.45) {
  face(g, [[a, y0, z], [a, y0, zb], [a, y1, zb], [a, y1, z]], [z, y0, zb, y0, zb, y1, z, y1], [0.9, inner, inner, 0.9]);
  face(g, [[b, y0, zb], [b, y0, z], [b, y1, z], [b, y1, zb]], [zb, y0, z, y0, z, y1, zb, y1], [inner, 0.9, 0.9, inner]);
  face(g, [[a, y1, zb], [b, y1, zb], [b, y1, z], [a, y1, z]], [a, zb, b, zb, b, z, a, z], [inner, inner, 0.8, 0.8]);
  face(g, [[a, y0, z], [b, y0, z], [b, y0, zb], [a, y0, zb]], [a, z, b, z, b, zb, a, zb], [1, 1, inner + 0.15, inner + 0.15]);
}

/** Glazed bay with mullions and a transom. */
function bay(g: G, a: number, y0: number, b: number, y1: number, z: number, room: number, r: Rng, o: { gain?: number; depth?: number; frame?: number; transom?: number; pitch?: number } = {}) {
  glaze(g, a, y0, b, y1, z, room, { gain: o.gain ?? r.r(0.8, 1.15), depth: o.depth ?? 6, seed: r.next(), side: 0.8 });
  steel(g, o.frame ?? 0x2a2826, 0.4);
  const n = Math.max(1, Math.round((b - a) / (o.pitch ?? 1.6)));
  for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; g.bx(x - 0.04, y0, z, x + 0.04, y1, z + 0.12, 32 | 12); }
  g.bx(a, y0, z, b, y0 + 0.1, z + 0.12, 32 | 8 | 3); g.bx(a, y1 - 0.1, z, b, y1, z + 0.12, 32 | 4 | 3);
  if (o.transom) g.bx(a, o.transom - 0.04, z, b, o.transom + 0.04, z + 0.1, 32 | 3);
}

/** Cut-out planting cards and the real plants set on terraces. */
class Greenery {
  plants: PlantSpec[] = [];
  private P: number[] = []; private N: number[] = []; private U: number[] = []; private C: number[] = []; private I: number[] = [];
  constructor(readonly r = new Rng(808)) {}
  private card(f: Xf, a: number, b: number, y0: number, y1: number, z: number, v0: number, v1: number, k: number) {
    const i = this.P.length / 3, flip = this.r.p(0.5), u0 = flip ? 1 : 0, u1 = 1 - u0;
    const n = norm(f.d(0, 0.8, 1));
    for (const [x, y, u, v, s] of [[a, y0, u0, v0, 0.7], [b, y0, u1, v0, 0.7], [b, y1, u1, v1, 1], [a, y1, u0, v1, 1]]) {
      this.P.push(...f.p(x, y, z)); this.N.push(...n); this.U.push(u, v); this.C.push(k * s, k * s, k * s);
    }
    this.I.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Creepers hanging from a lip. */
  drape(f: Xf, a: number, b: number, y: number, z: number, drop: number, share = 0.7) {
    const n = Math.max(1, Math.round((b - a) / 3.6)), w = (b - a) / n;
    for (let i = 0; i < n; i++) if (this.r.p(share)) {
      const h = drop * this.r.r(0.6, 1.1), x = a + i * w;
      this.card(f, x - 0.2, x + w + 0.2, y - h, y + 0.15, z + this.r.r(0.04, 0.12), 0.255, 0.995, this.r.r(0.8, 1.05));
    }
  }
  /** Shrubs standing on a terrace. */
  shrubs(f: Xf, a: number, b: number, y: number, z: number, h = 1.2) {
    const n = Math.max(1, Math.round((b - a) / (h * 4))), w = (b - a) / n;
    for (let i = 0; i < n; i++) this.card(f, a + i * w - 0.2, a + (i + 1) * w + 0.2, y - 0.1, y + h * this.r.r(0.8, 1.15), z + this.r.r(-0.05, 0.05), 0.005, 0.245, this.r.r(0.8, 1.05));
  }
  plant(f: Xf, species: string, x: number, y: number, z: number, o: Partial<PlantSpec> = {}) { this.plants.push({ species, position: f.p(x, y, z), ...o }); }
  geometry(): THREE.BufferGeometry | null {
    if (!this.I.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setIndex(this.I); g.computeBoundingSphere();
    return g;
  }
}

const COURSES = [0x7e746a, 0x5c554e, 0x8e8478, 0x4e4944, 0x6e665e, 0x867e74];

/**
 * A band of layered precast courses along x whose front swells and recedes. `out(x)` is the projection of the
 * band at x; courses step in and out around it. `back` closes the soffit and top.
 */
function strata(g: G, x0: number, x1: number, y0: number, y1: number, n: number, out: (x: number) => number, o: { back?: number; step?: number; seed?: number; tones?: number[]; taper?: number; green?: boolean } = {}) {
  const back = o.back ?? 0, step = o.step ?? 2, taper = o.taper ?? 3, tones = o.tones ?? COURSES, seed = o.seed ?? 0;
  const m = Math.max(1, Math.round((x1 - x0) / step)), X = (i: number) => x0 + ((x1 - x0) * i) / m;
  const ease = (x: number) => { const t = Math.min(1, Math.min(x - x0, x1 - x) / taper); return 0.25 + 0.75 * t * t * (3 - 2 * t); };
  const h = (y1 - y0) / n;
  const Z = (i: number, k: number) => { const x = X(i); return back + (out(x) - back) * ease(x) + (k % 2) * 0.12 + 0.1 * Math.sin(x * 0.31 + k * 0.8 + seed) + (k / n) * 0.25; };
  for (let k = 0; k < n; k++) {
    const a = y0 + k * h, b = a + h;
    g.m(M.concrete, tones[(k + seed) % tones.length]);
    for (let i = 0; i < m; i++) {
      const p = X(i), q = X(i + 1), zp = Z(i, k), zq = Z(i + 1, k);
      face(g, [[p, a, zp], [q, a, zq], [q, b, zq], [p, b, zp]], [p, a, q, a, q, b, p, b], [0.72, 0.72, 1, 1]);
      if (k + 1 < n) {
        const up = Z(i, k + 1), uq = Z(i + 1, k + 1);
        if (up < zp || uq < zq) g.quad([p, b, Math.max(zp, up)], [q, b, Math.max(zq, uq)], [q, b, Math.min(zq, uq)], [p, b, Math.min(zp, up)], 1, 0.7);
        if (up > zp || uq > zq) g.quad([p, b, Math.min(zp, up)], [q, b, Math.min(zq, uq)], [q, b, Math.max(zq, uq)], [p, b, Math.max(zp, up)], 0.6, 0.8);
      }
    }
    g.quad([x0, a, back], [x0, a, Z(0, k)], [x0, b, Z(0, k)], [x0, b, back], 0.7, 0.9);
    g.quad([x1, a, Z(m, k)], [x1, a, back], [x1, b, back], [x1, b, Z(m, k)], 0.7, 0.9);
  }
  g.m(M.concrete, 0x6a625a);
  for (let i = 0; i < m; i++) g.quad([X(i), y0, back], [X(i + 1), y0, back], [X(i + 1), y0, Z(i + 1, 0)], [X(i), y0, Z(i, 0)], 0.45, 0.8);
  g.m(o.green === false ? M.concrete : M.foliage, o.green === false ? 0x7a746c : 0x3a5226);
  for (let i = 0; i < m; i++) g.quad([X(i), y1, Z(i, n - 1)], [X(i + 1), y1, Z(i + 1, n - 1)], [X(i + 1), y1, back], [X(i), y1, back], 0.9, 0.6);
  return (x: number) => Z(Math.max(0, Math.min(m, Math.round(((x - x0) / (x1 - x0)) * m))), n - 1);
}

/** Planting along the lip of a strata band. */
function spill(G0: Greenery, f: Xf, x0: number, x1: number, y: number, lip: (x: number) => number, drop: number, share = 0.6) {
  for (let x = x0 + 1; x < x1 - 3; x += 3.6) {
    const e = Math.min(x1 - 1, x + 3.6), z = Math.max(lip(x), lip(e), lip((x + e) / 2));
    G0.drape(f, x, e, y, z + 0.05, drop, share);
    G0.shrubs(f, x, e, y, Math.min(lip(x), lip(e)) - 0.3, 1.0);
  }
}

// The service wall of PARKROYAL on Pickering along Upper Hokien Street, modelled over the landmark's rear wall
// after street photographs: flush mixed-grey panels in aligned courses, the openings the photographs show,
// a white escape stair, and dark layered courses at the west end.

/** True once the landmark carries a refitted rear of its own; this dressing then steps aside. */
export const REFITTED = (hotel as { REAR_REFIT?: boolean }).REAR_REFIT === true;

const { x0: X0, x1: X1, west: W0, mid: MID, top: TOP } = WALL;
const D = SKIN, FL = 0.18;

/** Stretches of wall, in hotel x, where a hedge can stand clear of the doors. */
export function hedgeRuns(): [number, number][] {
  const cuts = LOW.filter((h) => h.y0 < 1.5).map((h): [number, number] => [h.a - 0.5, h.b + 0.5]).sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = []; let x = X0 + 0.3;
  for (const [a, b] of cuts) { if (a - x > 1.8) out.push([x, a]); x = Math.max(x, b); }
  if (X1 - x > 1.8) out.push([x, X1]);
  return out;
}
export const HEDGE_Z = D + 0.3;

/** Rectangles of [a, b] × [y0, y1] left once the holes are taken out. */
function minus(a: number, b: number, y0: number, y1: number, holes: Hole[], put: (a: number, b: number, y0: number, y1: number) => void) {
  const hs = holes.filter((h) => h.b > a && h.a < b && h.y1 > y0 && h.y0 < y1);
  if (!hs.length) { put(a, b, y0, y1); return; }
  const xs = [...new Set([a, b, ...hs.flatMap((h) => [Math.max(a, h.a), Math.min(b, h.b)])])].sort((p, q) => p - q);
  for (let i = 0; i + 1 < xs.length; i++) {
    const p = xs[i], q = xs[i + 1]; let y = y0;
    for (const h of hs.filter((o) => o.a <= p && o.b >= q).sort((m, n) => m.y0 - n.y0)) { if (h.y0 > y) put(p, q, y, h.y0); y = Math.max(y, h.y1); }
    if (y < y1) put(p, q, y, y1);
  }
}

const TONES = [0x7c818a, 0x888d96, 0x9499a1, 0x9499a1, 0xa0a4ab, 0xa0a4ab, 0xacb0b7, 0xbcc0c6];
const WIDTHS = [0.45, 0.5, 0.6, 0.75, 0.9, 1.0, 1.2, 1.2, 1.35];

/** Courses of mixed-width panels. Each panel is its own quad, so the layout never repeats. */
function cladding(g: G, r: Rng, x0: number, x1: number, y0: number, y1: number, holes: Hole[]) {
  for (let y = y0; y < y1 - 0.01;) {
    let c = r.pick([1.2, 1.5, 1.8, 1.8, 1.8, 2.1]);
    if (y1 - y - c < 0.9) c = y1 - y;
    for (let x = x0; x < x1 - 0.01;) {
      let w = r.pick(WIDTHS);
      if (x1 - x - w < 0.4) w = x1 - x;
      const tone = mixHex(r.pick(TONES), r.p(0.5) ? 0x9a968f : 0x8e96a3, r.r(0, 0.25));
      g.m(H.panel, tone, w, c);
      const z = D + r.r(-0.006, 0.006), ao = y < 0.5 ? 0.7 : 1;
      minus(x, x + w, y, y + c, holes, (a, b, p, q) => g.quadW(REAR.p(a, p, z), REAR.p(b, p, z), REAR.p(b, q, z), REAR.p(a, q, z), ao, 1, [a - x, p - y, b - x, p - y, b - x, q - y, a - x, q - y]));
      x += w;
    }
    y += c;
  }
}

/** Dark layered courses of the west end, stepping in and out in groups. */
function courses(g: G, r: Rng, x0: number, x1: number, y0: number, y1: number, holes: Hole[]) {
  const tones = [0x5a524e, 0x3a3534, 0x6a605a, 0x2c2929, 0x4c4542];
  for (let y = y0, i = 0; y < y1 - 0.01; i++) {
    let c = r.r(0.35, 0.8); if (y1 - y - c < 0.3) c = y1 - y;
    const z = D + (i % 2 ? 0.02 : 0.1) + r.r(0, 0.05);
    g.m(H.ribs, tones[i % tones.length]);
    minus(x0, x1, y, y + c, holes, (a, b, p, q) => {
      front(g, a, p, b, q, z, 0.8, 1);
      g.quad([a, p, 0], [b, p, 0], [b, p, z], [a, p, z], 0.5, 0.7);
      g.quad([b, p, z], [b, p, 0], [b, q, 0], [b, q, z], 0.8, 0.9);
      g.quad([a, p, 0], [a, p, z], [a, q, z], [a, q, 0], 0.8, 0.9);
    });
    y += c;
  }
}

const REVEAL = 0x8c9096, FRAME = 0x9a9ea4, DARK = 0x2a2c30;

/** Slim frame just inside the reveal. */
function trim(g: G, h: Hole, z: number, hex: number, w = 0.05) {
  const { a, b, y0, y1 } = h, f = Math.max(y0, FL);
  steel(g, hex, 0.45);
  g.bx(a, f, z, a + w, y1, z + 0.06, 32 | 12 | 2); g.bx(b - w, f, z, b, y1, z + 0.06, 32 | 12 | 1);
  g.bx(a, y1 - w, z, b, y1, z + 0.06, 32 | 4 | 3);
  if (y0 > 0) g.bx(a, y0, z, b, y0 + w, z + 0.06, 32 | 8 | 3);
}

/** Horizontal blades across an opening. */
function blades(d: G, a: number, b: number, y0: number, y1: number, z: number, pitch: number, hex: number) {
  steel(d, hex, 0.45);
  const n = Math.round((y1 - y0) / pitch);
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / n, k = pitch * 0.4;
    d.quad([a, y - k, z + 0.1], [b, y - k, z + 0.1], [b, y + k, z], [a, y + k, z], 1, 0.55);
    d.quad([a, y + k, z], [b, y + k, z], [b, y - k, z + 0.1], [a, y - k, z + 0.1], 0.45, 0.55);
  }
}

/** Lit recess with pale walls. */
function lit(g: G, h: Hole, zb: number, k = 1.3) {
  const { a, b, y0, y1 } = h, f = Math.max(y0, FL), cx = (a + b) / 2;
  cover(g, 0.6, k, 0xffe4c0);
  tile(g, 'render', 0xe6dccb); reveal(g, a, f, b, y1, D, zb, 0.7); front(g, a, f, b, y1, zb, 0.85, 1);
  g.m(H.lamp, 0xffe2b8, 3).under(cx - 0.15, zb + 0.25, cx + 0.15, zb + 0.5, y1 - 0.02);
}

function opening(g: G, d: G, h: Hole, hi: boolean) {
  const { a, b, y0, y1, k } = h, w = b - a, cx = (a + b) / 2, f = Math.max(y0, FL);
  const back = 0.04;
  switch (k) {
    case 'bay':
      tile(g, 'cast', REVEAL); reveal(g, a, FL, b, y1, D, -0.02, 0.85);
      // Dome camera on the left jamb.
      steel(g, 0xd8d8d4).bx(a - 0.42, 3.5, D, a - 0.3, 3.62, D + 0.2, 32); g.ball(a - 0.36, 3.48, D + 0.2, 0.1, 8);
      return;
    case 'stair': {
      const from = g.b.n; stair(g, h, hi); inRecess(g.b, from);
      return;
    }
    case 'shutter': {
      const z = 0.06;
      tile(g, 'cast', REVEAL); reveal(g, a, FL, b, y1, D, z, 0.6);
      photo(g, 'shutter', 0.45, 0xd0d2d6).panel(a, FL, b, y1, z, 0.8, 0.7);
      steel(g, 0x6a6e74).bx(a, FL, z, a + 0.1, y1, z + 0.1, 32 | 12); g.bx(b - 0.1, FL, z, b, y1, z + 0.1, 32 | 12);
      g.m(S.hazard, 0xc8a020).bx(a + 0.1, FL, z, b - 0.1, FL + 0.1, z + 0.05, 32 | 8 | 3);
      steel(g, 0xd8d8d4).bx(a - 0.36, 3.6, D, a - 0.24, 3.72, D + 0.2, 32); g.ball(a - 0.3, 3.58, D + 0.2, 0.1, 8);
      return;
    }
    case 'louvre':
      tile(g, 'cast', REVEAL); reveal(g, a, y0, b, y1, D, 0.16, 0.6);
      photo(g, 'louvre', 0.5, 0xb0b0b4).panel(a, y0, b, y1, 0.16, 0.9, 0.85);
      steel(g, DARK).bx(cx - 0.05, y0, 0.16, cx + 0.05, y1, 0.22, 32 | 12);
      steel(g, 0xd8d4cc).panel(a + 0.55, y0 + 1.5, a + 1.05, y0 + 2.2, 0.18);
      trim(g, h, 0.16, DARK, 0.07);
      return;
    case 'blocks':
      tile(g, 'cast', REVEAL); reveal(g, a, y0, b, y1, D, 0.22, 0.7);
      photo(g, 'blocks', 0.8).panel(a, y0, b, y1, 0.22);
      return;
    case 'vent': {
      const z = 0.1;
      tile(g, 'cast', REVEAL); reveal(g, a, y0, b, y1, D, z, 0.6);
      const n = Math.max(1, Math.round(w / 3)), s = w / n;
      for (let i = 0; i < n; i++) photo(g, 'vent', 0.45, 0xc4c8ce).panel(a + i * s, y0, a + (i + 1) * s, y1, z, 0.85, 0.75);
      blades(d, a + 0.05, b - 0.05, y0 + 0.05, y1 - 0.05, z + 0.01, hi ? 0.14 : 0.24, 0x8e9298);
      steel(g, FRAME); for (let i = 1; i < Math.round(w / 1.5); i++) { const x = a + (w * i) / Math.round(w / 1.5); g.bx(x - 0.03, y0, z, x + 0.03, y1, z + 0.13, 32 | 12); }
      trim(g, h, z + 0.06, FRAME);
      return;
    }
    case 'slit':
      tile(g, 'cast', REVEAL); reveal(g, a, y0, b, y1, D, back, 0.5);
      steel(g, 0x1e2024, 0.6).panel(a, y0, b, y1, back);
      blades(d, a, b, y0, y1, back + 0.02, 0.14, 0x3a3d42);
      return;
    case 'door': {
      const z = -0.72;
      lit(g, h, z);
      photo(g, 'door', 0.5, 0xf0e8dc).panel(cx - 0.5, FL, cx + 0.5, FL + 2.3, z + 0.03, 0.85, 1);
      steel(g, 0x3a3a3a).panel(cx + 0.1, FL + 1.2, cx + 0.22, FL + 1.8, z + 0.05);
      clear(g);
      return;
    }
    case 'hatch':
      lit(g, h, -0.36, 1.5); clear(g);
      return;
    case 'hose': {
      const from = g.b.n, z = -0.72;
      lit(g, h, z, 1.2);
      steel(g, 0xa8261e, 0.4).rod([cx - 0.3, FL, z + 0.12], [cx - 0.3, y1, z + 0.12], 0.06, 8);
      g.rod([cx - 0.3, 1.2, z + 0.12], [cx, 1.2, z + 0.12], 0.04, 6);
      g.bx(cx - 0.05, 0.95, z, cx + 0.6, 1.7, z + 0.22, 32);
      photo(g, 'hose', 0.4).panel(cx - 0.05, 0.95, cx + 0.6, 1.7, z + 0.23);
      clear(g);
      if (a < COURSED) inRecess(g.b, from);
      return;
    }
    case 'window': {
      const z = 0.1;
      tile(g, 'cast', REVEAL); reveal(g, a, y0, b, y1, D, z, 0.6);
      glaze(g, a, y0, b, y1, z, ROOM.office + 1, { gain: 0.8, depth: 5, over: 1.2, seed: 0.3, tint: 0xd8e0e8 });
      steel(g, 0x5a6068).bx(cx - 0.03, y0, z, cx + 0.03, y1, z + 0.05, 32 | 12);
      trim(g, h, z, 0x5a6068);
      return;
    }
    case 'slot': {
      const z = -0.7;
      tile(g, 'cast', 0x6a6e74); reveal(g, a + 0.02, f + 0.02, b - 0.02, y1 - 0.02, D, z, 0.4);
      glaze(g, a, y0, b, y1, z, ROOM.garage, { gain: 0.7, depth: 8, over: 1, seed: (a * 0.137 + 10) % 1, open: true });
      return;
    }
  }
}

/** White recessed escape stair: two landings, a flight down to the east and black railings. */
function stair(g: G, h: Hole, hi: boolean) {
  const { a, b, y1 } = h, zb = -3.0, zf = -1.2, mid = a + 5.2, up = 3.5, low = 0.9, end = b - 0.5;
  const WHITE = 0xe4e2dc;
  cover(g, 0.45, 1.1, 0xf4f2ee);
  tile(g, 'render', WHITE);
  // Large faces are split so their folded depth stays in order.
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
    const p = a + ((b - a) * i) / 5, q = a + ((b - a) * (i + 1)) / 5, s = FL + ((y1 - FL) * j) / 4, t = FL + ((y1 - FL) * (j + 1)) / 4;
    front(g, p, s, q, t, zb, 0.9, 0.95);
  }
  for (let i = 0; i < 3; i++) {
    const z0 = D + ((zb - D) * i) / 3, z1 = D + ((zb - D) * (i + 1)) / 3, k0 = 1 - i * 0.12, k1 = k0 - 0.12;
    g.quad([a, FL, z0], [a, FL, z1], [a, y1, z1], [a, y1, z0], k0, k0);
    g.quad([b, FL, z1], [b, FL, z0], [b, y1, z0], [b, y1, z1], k1, k1);
    g.quad([a, y1, z1], [b, y1, z1], [b, y1, z0], [a, y1, z0], k1 * 0.8, k0 * 0.8);
  }
  g.m(M.concrete, 0x8a8884).top(a, zb, b, D, FL, 0.8);
  const white = () => g.m(M.plaster, WHITE);
  white();
  g.bx(a, 0, zb, mid, low, -0.05, 32 | 8 | 2, 0.8);
  g.bx(a, up - 0.3, zb, mid, up, zf, 32 | 2, 0.9);
  // Flight with a solid stringer and real treads.
  const n = 16, run = (end - mid) / n, rise = (up - FL) / n;
  for (let i = 0; i < n; i++) {
    const x = mid + i * run, y = up - (i + 1) * rise;
    g.bx(x, Math.max(0, y - 0.45), zb, x + run, y, zf, 32 | 8 | 2 | 16);
  }
  g.prism([[mid, up - 0.4], [end, 0], [end, FL + 0.12], [mid, up + 0.05]], zf - 0.12, zf);
  g.quad([mid, up - 0.4, zb], [end, 0, zb], [end, 0, zf], [mid, up - 0.4, zf], 0.6, 0.7);
  // Short flight off the lower landing.
  for (let i = 0; i < 4; i++) g.bx(mid + i * 0.3, 0, zf, mid + (i + 1) * 0.3, low - (i + 1) * 0.18, -0.05, 8 | 2);
  for (const y of [low, up]) {
    photo(g, 'plant', 0.5, 0x909090).panel(a + 2.6, y, a + 4.3, y + 2.6, zb + 0.08);
    photo(g, 'blocks', 0.8).panel(a + 1.2, y + 1.5, a + 2.4, y + 2.6, zb + 0.08);
    steel(g, 0xd8d0c0).panel(a + 2.85, y + 1.3, a + 3.25, y + 1.9, zb + 0.16);
    g.m(H.lamp, 0xffc070, 2).panel(a + 3.25, y + 2.7, a + 3.65, y + 2.9, zb + 0.1);
  }
  photo(g, 'blocks', 0.8).panel(b - 3.2, 5.0, b - 1.2, 6.1, zb + 0.08);
  photo(g, 'vent', 0.5, 0x808080).panel(b - 1.8, 1.6, b - 0.8, 2.3, zb + 0.08);
  // Railings in panels with rounded tops.
  steel(g, 0x1c1e22, 0.5);
  const pitch = hi ? 0.14 : 0.22;
  const rail = (x0: number, h0: number, x1: number, h1: number, z: number) => {
    const L = x1 - x0, parts = Math.max(1, Math.round(L / 1.3)), Y = (x: number) => h0 + ((h1 - h0) * (x - x0)) / L;
    for (let i = 0; i < parts; i++) {
      const p = x0 + (L * i) / parts + 0.05, q = x0 + (L * (i + 1)) / parts - 0.05;
      const P = (x: number, o: number): V => [x, Y(x) + o, z];
      g.tube([P(p, 0), P(p, 0.95), P(p + 0.08, 1.03), P(q - 0.08, 1.03), P(q, 0.95), P(q, 0)], 0.025, 4);
      g.rod(P(p, 0.1), P(q, 0.1), 0.015, 4);
      const m = Math.round((q - p) / pitch);
      for (let j = 1; j < m; j++) { const x = p + ((q - p) * j) / m, y = Y(x); g.panel(x - 0.012, y + 0.1, x + 0.012, y + 1.02, z); }
    }
  };
  rail(a + 0.05, up, mid, up, zf - 0.06); rail(mid, up, end, FL, zf - 0.06);
  rail(a + 0.05, low, mid, low, -0.15); rail(mid, low, mid + 1.2, FL, -0.15);
  clear(g);
}

/** Grey utility cabinet on the verge. */
function cabinet(g: G, x: number, z: number) {
  steel(g, 0x8e9092, 0.5).cbox(x, 0.1, z, 0.9, 1.35, 0.6, 0.03, 0.7);
  photo(g, 'cabinet', 0.5).panel(x - 0.38, 0.3, x + 0.38, 1.35, z + 0.31);
}

/** Models the wall. `g` casts shadows, `d` holds fine parts. */
function rearFront(site: Site, g: G, d: G, green: Greenery) {
  g.f = d.f = REAR;
  const hi = site.hi, r = new Rng(2013);
  cladding(g, r, COURSED, X1, -0.1, MID, LOW);
  courses(g, r, X0, COURSED, -0.1, MID, LOW);
  cladding(g, r, W0, X1, MID, TOP, HIGH);
  for (const h of [...LOW, ...HIGH]) opening(g, d, h, hi);

  // Edges of the skin.
  tile(g, 'cast', 0x9a9ea4);
  g.bx(W0, TOP - 0.12, 0, X1, TOP + 0.05, D + 0.04, 32);
  g.quad([X1, -0.1, D], [X1, -0.1, 0], [X1, TOP, 0], [X1, TOP, D]);
  g.quad([W0, MID, 0], [W0, MID, D], [W0, TOP, D], [W0, TOP, 0]);
  g.under(W0, 0, X0, D, MID, 0.6);

  // The landmark's own cabinets stand here; one more sits west of the shutter.
  cabinet(g, 1.4, 1.6); cabinet(g, 43.4, 0.75);

  // Creepers over the top edge, outside the middle core.
  for (const [a, b] of [[W0 + 2, hotel.CORE_REAR[0] - 1], [hotel.CORE_REAR[1] + 1, X1 - 1]]) green.drape(REAR, a, b, TOP + 0.6, D + 0.1, 3.2, 0.55);

  for (const x of [62, 47.5, 28.3, -5.4, -37]) site.lamp(REAR.p(x, 3.2, D + 1.2), 0xffe8c8, 5, 9);
}

// One Upper Pickering: a plain glass box on round columns over a podium of curved, planted precast strata.

export const PICKERING = 'w393410566';
/** Front of the podium and of its glazing, in metres left of the street axis. */
export const PICKERING_GLASS = -13.2;
const PICKERING_D = -9.8;

const SERVICE_TONES = [0x7a6e66, 0x5a524c, 0x8a7e74, 0x4c4642, 0x6c625a];
const wave = (base: number, amp: number, ph: number) => (x: number) => base + amp * (0.5 + 0.5 * Math.sin(x * 0.2 + ph)) + 0.2 * Math.sin(x * 0.5 + ph * 2);

function col(g: G, x: number, z: number, y0: number, y1: number, r: number) {
  g.m(M.concrete, 0x8a847c).lathe(x, y0, z, [[r, 0], [r, (y1 - y0) / 2], [r, y1 - y0]], 14, { ao: (t) => 0.6 + 0.4 * Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.8) });
}

function pickering(site: Site, g: G, far: G, green: Greenery, y0: number) {
  const r = new Rng(393), step = site.hi ? 1.5 : 2.5;
  // +x runs back toward the hotel, +z faces the street. x = 0 at s 494, z = 0 on the podium line.
  const [ox, oz] = onAxis(HOKIEN, 494 - AXIS_S, PICKERING_D);
  const f = Xf.facing([ox, y0, oz] as V, HOKIEN.fz, -HOKIEN.fx);
  const L = 40.6, W = 33, G0 = 8.5, TOP = 26, BACK = PICKERING_GLASS - PICKERING_D;
  g.f = far.f = f;

  // Core of the podium.
  tile(g, 'slats'); g.bx(1, -0.3, -W, L - 1, TOP, BACK - 0.3, 8 | 16);
  g.m(M.foliage, 0x3a5226).top(0, -W, L, 0, TOP);

  // Ground storey: glazing set back behind round columns, with the service end in brown render.
  g.m(M.granite, 0x6e6a64).top(0, BACK, L, 1.5, 0.19);
  cover(g, 0.4, 0.6); g.m(M.concrete, 0x6a625a).under(0, BACK, L, 0, G0, 0.6); clear(g);
  const n = 4, w = (L - 12) / n;
  for (let i = 0; i < n; i++) {
    const a = 12 + i * w;
    bay(g, a + 0.3, 0.2, a + w - 0.3, G0 - 1.5, BACK, [ROOM.lobby, ROOM.foyer, ROOM.lounge, ROOM.lobby][i], r, { gain: 1.3, depth: 8, transom: 3.4, pitch: 1.7 });
    tile(g, 'cast', 0x4a4642); block(g, a - 0.3, 0, a + 0.3, G0, BACK - 0.3, BACK + 0.5, 0.7, 0.7, false, false);
    block(g, a, G0 - 1.5, a + w, G0, BACK - 0.3, BACK + 0.2, 0.6, 0.6, false, true);
    col(g, a, -0.6, 0, G0, 0.45);
    g.m(H.lamp, 0xffdcb0, 3).under(a + w / 2 - 0.2, -2.2, a + w / 2 + 0.2, -1.8, G0 - 0.02);
    site.lamp(f.p(a + w / 2, 5, -1.5), 0xffdcb0, 6, 10);
  }
  col(g, L - 0.5, -0.6, 0, G0, 0.45);
  // Brown service block at the New Bridge Road end, with its pair of pale doors.
  const BR = 0x6e5a50, Z = -0.8;
  g.m(M['plaster-rough'], BR).bx(0, -0.3, -W, 12, G0, Z, 8, 0.7);
  // Piers, plinth and a ledge break up the render on both exposed faces.
  const dress = (len: number) => {
    g.m(M.granite, 0x3e3a36).bx(0, -0.3, Z, len, 0.7, Z + 0.08, 32 | 8, 0.7);
    g.m(M.concrete, 0x7a6e66).bx(-0.1, 3.3, Z, len, 3.65, Z + 0.45, 32, 0.8);
    const n = Math.max(2, Math.round(len / 6)), w = len / n;
    for (let i = 0; i <= n; i++) g.m(M.concrete, 0x5e544c).bx(Math.max(0, i * w - 0.35), -0.3, Z, Math.min(len, i * w + 0.35), 7, Z + 0.35, 32 | 12, 0.7);
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * w;
      photo(g, 'vent', 0.5, 0x8a8078).panel(c - 1.8, 4.3, c + 1.8, 6.2, Z + 0.02);
      steel(g, 0x34302c).bx(c - 1.9, 6.2, Z, c + 1.9, 6.35, Z + 0.3, 32); g.bx(c - 1.9, 4.18, Z, c + 1.9, 4.3, Z + 0.2, 32);
      if (len < 13 || i % 2 === 0) {
        g.m(H.enamel, 0x8e8a82, 0, 0.5).panel(c - 0.9, 0.2, c + 0.9, 2.6, Z + 0.1);
        steel(g, 0x3a3632).bx(c - 1.05, 2.6, Z, c + 1.05, 2.78, Z + 0.3, 32);
        for (const x of [c - 1.05, c + 0.9]) g.bx(x, 0.2, Z, x + 0.15, 2.6, Z + 0.3, 32 | 12);
        g.bx(c - 0.02, 0.2, Z, c + 0.02, 2.6, Z + 0.13, 32 | 12);
      } else photo(g, 'louvre', 0.5, 0x9a9088).panel(c - 1.1, 0.7, c + 1.1, 2.9, Z + 0.02);
    }
    tile(g, 'slats'); block(g, 0, 7, len, G0, Z, Z + 0.4, 0.8, 0.9, false, true);
  };
  dress(12);
  g.f = f.at(Z, 0, -W, -Math.PI / 2); dress(W + Z); g.f = f;

  // Terraces on the three exposed sides.
  const sides: [Xf, number, number][] = [[f, L, 0], [f.at(L, 0, 0, Math.PI / 2), W, 2], [f.at(0, 0, -W, -Math.PI / 2), W, 4]];
  for (const [sf, len, ph] of sides) {
    g.f = sf;
    const main = ph === 0, out = main ? 0.2 : -0.6, back = main ? BACK : -1.3;
    for (let k = 0; k < 4; k++) {
      const a = G0 + k * 4.4, b = a + 2.0, c = a + 4.4;
      const lip = strata(g, -0.4, len + 0.4, a, b, 4, wave(out, main ? 1.3 : 1.4, ph + k * 1.7), { back, step, seed: k + ph, tones: SERVICE_TONES, taper: 2 });
      if (ph < 4) spill(green, sf, 0, len, b, lip, 2.2, 0.6);
      const m = Math.round(len / 8), bw = len / m;
      for (let i = 0; i < m; i++) {
        const z = back + 0.4;
        if (main || ph === 2) {
          if ((i + k) % 3 === 1) glaze(g, i * bw, b, (i + 1) * bw, c, z, ROOM.garage, { gain: 1.1, open: true, seed: r.next(), depth: 8 });
          else bay(g, i * bw, b, (i + 1) * bw, c, z, r.pick([ROOM.open, ROOM.open + 1, ROOM.foyer, ROOM.office + 2]), r, { gain: 0.7, pitch: 2 });
        } else front(g.m(H.office, 0xd0d8e0, 0.7), i * bw, b, (i + 1) * bw, c, z);
        col(g, i * bw + 0.5, -0.7, b, c, 0.4);
      }
    }
  }

  // Garden floor under the tower.
  g.f = f;
  g.m(M.concrete, 0x6a645e).bx(12.5, TOP, -18.4, 31, 33.6, -9.2, 12);
  glaze(g, 15, TOP, 28, TOP + 3.6, -9.15, ROOM.lounge, { gain: 1.1 });
  for (let x = 4; x < L; x += 8.5) for (const z of [-1.2, -W + 1.2]) col(g, x, z, TOP, 33.6, 0.5);
  for (let x = 5; x < L - 2; x += site.hi ? 6 : 9) green.plant(f, r.p(0.5) ? 'foxtail-palm' : 'frangipani', x, TOP, -3.5, { height: r.r(4, 5.5) });

  // Glass box with a notch on the street side.
  const Y0 = 33.6, Y1 = 89;
  const ring: [number, number][] = [[2.8, 0.2], [13.3, 0.2], [13.3, -7.4], [30.3, -7.4], [30.3, 0.2], [L, 0.2], [L, -W], [2.8, -W]];
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
    const o = f.p((ax + bx) / 2, 0, (az + bz) / 2), d = f.d(-(bz - az) / len, 0, (bx - ax) / len);
    far.f = Xf.facing(o, d[0], d[2]);
    const h = len / 2;
    far.m(H.office, 0x9ab4d8, 0.8).quadW(far.f.p(-h, Y0, 0), far.f.p(h, Y0, 0), far.f.p(h, Y1, 0), far.f.p(-h, Y1, 0), 1, 1, [0, 0, len, 0, len, Y1 - Y0, 0, Y1 - Y0]);
    if (i !== 6) {
      steel(far, 0x3a4654, 0.4);
      for (let y = Y0; y < Y1; y += 4.2) far.bx(-h, y - 0.15, 0, h, y + 0.15, 0.3, 32);
      for (let x = -h; x <= h + 0.01; x += len / Math.max(1, Math.round(len / 3))) far.bx(x - 0.06, Y0, 0, x + 0.06, Y1, 0.3, 32 | 12);
    }
  }
  far.f = f; far.m(M.concrete, 0x5a5650);
  far.under(2.8, -W, 13.3, 0.2, Y0); far.under(13.3, -W, 30.3, -7.4, Y0); far.under(30.3, -W, L, 0.2, Y0);
  far.top(2.8, -W, L, -7.4, Y1); far.top(2.8, -7.4, 13.3, 0.2, Y1); far.top(30.3, -7.4, L, 0.2, Y1);
}

// Modelled frontages along Upper Hokien Street, standing in for the generic buildings they hide.

export const FOOK_HAI = 'w47299042', HONG_LIM = 'w125836967', FURAMA = 'w468206082', POINT = 'w125836966';
/** Front line of the market, in metres left of the street axis. */
export const MARKET_D = 9.7;

const at = (s: number, d: number, y: number): V => { const [x, z] = onAxis(HOKIEN, s - AXIS_S, d); return [x, y, z]; };
const sd = (p: Vec2): [number, number] => [along(HOKIEN, p[0], p[1]) + AXIS_S, leftOf(HOKIEN, p[0], p[1])];
/** Frame on the left of the street: +x runs along the route and +z faces the road. */
const leftFrame = (s: number, d: number, y: number) => Xf.facing(at(s, d, y), -HOKIEN.fz, HOKIEN.fx);

/** Frame along the edge a→b whose +z points away from `c`. */
function edge(a: Vec2, b: Vec2, y: number, c: Vec2): [Xf, number] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  let nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
  if (nx * (mx - c[0]) + nz * (mz - c[1]) < 0) { nx = -nx; nz = -nz; }
  return [Xf.facing([mx, y, mz], nx, nz), L / 2];
}
const centre = (r: Vec2[]): Vec2 => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
const edges = (r: Vec2[], y: number, fn: (f: Xf, h: number, i: number) => void) => { const c = centre(r); r.forEach((a, i) => { const [f, h] = edge(a, r[(i + 1) % r.length], y, c); if (h > 0.05) fn(f, h, i); }); };

function cap(g: G, r: Vec2[], y: number, down = false) {
  const pts = r.map((p) => new THREE.Vector2(p[0], p[1]));
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) {
    const A: V = [r[i][0], y, r[i][1]], B: V = [r[j][0], y, r[j][1]], C: V = [r[k][0], y, r[k][1]];
    const up = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) > 0;
    if (up !== down) g.triW(A, B, C); else g.triW(A, C, B);
  }
}
/** Solid prism over a footprint. */
function mass(g: G, r: Vec2[], y0: number, y1: number, ao0 = 1) {
  edges(r, y0, (f, h) => { g.f = f; g.panel(-h, 0, h, y1 - y0, 0, ao0); });
  g.f = I; cap(g, r, y1);
}

/** Horizontal slab from the front edge back to `depth`, darkening inward. */
function slab(g: G, x0: number, x1: number, y: number, z0: number, depth: number, down: boolean, a0: number, a1: number) {
  const z1 = z0 - depth;
  if (down) g.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], a1, a0);
  else g.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], a0, a1);
}
/** Side wall of a recess; `side` 1 is the left jamb. */
function jamb(g: G, x: number, y0: number, y1: number, z0: number, depth: number, side: number, a0: number, a1: number) {
  const z1 = z0 - depth;
  if (side > 0) g.quad([x, y1, z0], [x, y0, z0], [x, y0, z1], [x, y1, z1], a0, a1);
  else g.quad([x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1], a0, a1);
}
function enclose(g: G, enc: number, hex = 0xfff0dc, k = 0) {
  g.enc = enc; const c = rgb(hex); g.fill = [c[0] * k, c[1] * k, c[2] * k]; g.recv = enc > 0.5 ? 0.2 : 1;
}
const open = (g: G) => { g.enc = 0; g.fill = [0, 0, 0]; g.recv = 1; g.ao = 1; };

/** Railing of flat bars between two rails. */
function railing(g: G, x0: number, x1: number, y: number, z: number, h: number, frame: number, bar: number, pitch: number) {
  g.m(H.enamel, frame, 0, 0.45);
  g.bx(x0, y + h - 0.06, z - 0.03, x1, y + h, z + 0.03, 3); g.bx(x0, y + 0.08, z - 0.02, x1, y + 0.13, z + 0.02, 3 | 8);
  const n = Math.max(1, Math.round((x1 - x0) / 1.6));
  for (let i = 0; i <= n; i++) { const x = x0 + 0.03 + ((x1 - x0 - 0.06) * i) / n; g.bx(x - 0.03, y, z - 0.03, x + 0.03, y + h, z + 0.03, 12); }
  g.m(H.enamel, bar, 0, 0.5);
  for (let x = x0 + pitch; x < x1 - 0.05; x += pitch) g.quad2([x - 0.014, y + 0.12, z], [x + 0.014, y + 0.12, z], [x + 0.014, y + h - 0.05, z], [x - 0.014, y + h - 0.05, z]);
}

/** Green pole turned like a bamboo culm, leaning from a to b. */
function culm(g: G, a: V, b: V, r: number, hex: number, nodes: boolean) {
  g.m(H.enamel, hex, 0, 0.42).rod(a, b, r, 10);
  if (!nodes) return;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.round(L / 0.55);
  g.m(H.enamel, scaleHex(hex, 0.55), 0, 0.5);
  for (let i = 1; i < n; i++) {
    const p = (t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    g.rod(p(i / n), p(i / n + 0.05 / L), r * 1.16, 10);
  }
}

function tube(g: G, x: number, y: number, z: number, hex = 0xf4f6ff, em = 3) { g.m(H.lamp, hex, em).bx(x - 0.6, y - 0.06, z - 0.05, x + 0.6, y, z + 0.05, 4); }

/** A row of hawker stalls facing +z. */
function stalls(site: Site, g: G, r: Rng, x0: number, x1: number, y: number, z: number) {
  const n = Math.max(1, Math.round((x1 - x0) / 3.2)), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w, b = a + w, lit = r.p(0.8);
    g.m(M.tile, 0xb8b4aa).bx(a, y, z - 0.2, a + 0.2, y + 3.2, z + 0.3, 12 | 32);
    if (!lit) { g.m(S.roller, 0x7c7e80).panel(a + 0.2, y, b, y + 2.4, z); }
    else {
      g.m(M.tile, r.pick([0xc8c4b8, 0xb4b8b4, 0xc4b8a0])).panel(a + 0.2, y, b, y + 2.4, z - 1.8, 0.6, 0.9);
      g.m(M.tile, 0x9a968c); jamb(g, a + 0.2, y, y + 2.4, z, 1.8, 1, 0.9, 0.6); jamb(g, b, y, y + 2.4, z, 1.8, -1, 0.9, 0.6);
      slab(g, a + 0.2, b, y + 2.4, z, 1.8, true, 0.8, 0.6);
      tube(g, (a + b) / 2, y + 2.38, z - 0.8, 0xfff2e0, 2.5);
      g.m(M['steel-brushed'], 0xa8aaac).bx(a + 0.2, y, z - 0.5, b, y + 0.95, z + 0.1, 8 | 32 | 3, 0.6);
      g.m(M.tile, r.pick([0x8a4a3a, 0x4a6a5a, 0xb0a898, 0x5a6a80])).panel(a + 0.25, y + 0.1, b - 0.05, y + 0.85, z + 0.11, 0.6);
      g.m(M['steel-brushed'], 0x9a9c9e).bx(a + 0.4, y + 0.95, z - 0.45, a + 1.6, y + 1.5, z, 8 | 32);
      g.m(M['steel-dark'], 0x3a3a3a).bx(b - 1.2, y + 1.5, z - 1.8, b - 0.3, y + 1.55, z - 1.5, 32);
    }
    g.img(site.img('stall', r.i(6)), lit ? 0.9 : 0.1, S.screen, lit ? 0xe8e8e8 : 0x808080).panel(a + 0.25, y + 2.45, b - 0.05, y + 3.15, z + 0.12);
  }
}

/** Vertex and index offsets of the parts of `market` that its refit keeps. */
interface Kept { tables: [number, number, number, number]; tower: [number, number] }
/** Hong Lim Market and Food Centre: open hawker floors behind white parapets, railings and splayed green poles. */
function market(site: Site, g: G, d: G, b: BuildingInfo, y0: number, kept?: Kept) {
  const r = new Rng(531), hi = site.hi, WHITE = 0xc9c7c0, PALE = 0xb4b1a8, GREEN = 0x2a7a42, BRONZE = 0x7a5c3c, DARK = 0x2c2a28;
  const s0 = 365.5, W = 66, D = 26, FL = 0.6, F1 = 5.0, F2 = 9.4, F3 = 13.0, TOP = 16.4, BAY = 6;
  const f = leftFrame(s0, MARKET_D, y0);
  const pitch = hi ? 0.13 : 0.2;
  g.f = f; d.f = f;

  // Plinth and the closed core behind the open floors.
  g.m(M['concrete-board'], 0x8e8b84).bx(0, -0.4, -D, W, FL, 0, 8, 0.7);
  g.m(M.concrete, 0x8a8780).bx(8, FL, -D - 14, W - 6, TOP, -D, 8 | 16, 0.7);
  g.m(M.concrete, 0x6e6c68).bx(0, TOP - 0.4, -D, W, TOP, -0.4, 0);

  // ---- ground floor
  enclose(g, 0.9, 0xfff0dc, 0.8);
  g.m(S.floor, 0x8c867c); slab(g, 0, W, FL + 0.01, -0.3, 4, false, 1, 0.7); slab(g, 0, W, FL + 0.01, -4.3, 10, false, 0.7, 0.5);
  g.m(M.concrete, 0x8e8b84); slab(g, 0, W, F1 - 0.5, -0.3, 4, true, 0.9, 0.6); slab(g, 0, W, F1 - 0.5, -4.3, 10, true, 0.6, 0.45);
  g.m(M.concrete, 0x7c7a74);
  for (let x = BAY; x < W; x += BAY) {
    g.bx(x - 0.18, F1 - 1.0, -14, x + 0.18, F1 - 0.5, -0.4, 4 | 48, 0.7);
    g.m(M.plaster, 0xa8a59c).bx(x - 0.25, FL, -7.25, x + 0.25, F1 - 1.0, -6.75, 12, 0.6);
    g.m(M.concrete, 0x7c7a74);
  }
  g.m(M['steel-brushed'], 0x8a8c8e).bx(0.5, F1 - 1.5, -4.6, W - 0.5, F1 - 1.05, -3.8, 3, 0.8);
  g.m(M.concrete, 0x6a6862); jamb(g, 0.3, FL, F1 - 0.5, -8, 6, 1, 0.8, 0.6); jamb(g, W - 0.3, FL, F1 - 0.5, -8, 6, -1, 0.8, 0.6);
  g.panel(0, F1 - 1.2, W, F1 - 0.5, -12);
  enclose(g, 0.9, 0xffe8cc, 1.5);
  stalls(site, g, r, 1, W - 1, FL, -12.5);
  enclose(d, 0.9, 0xfff0dc, 1.0);
  const tv = d.b.n, ti = d.b.ni;
  for (let i = 0; i < W / BAY; i++) {
    const x = i * BAY + BAY / 2;
    for (const z of [-2.6, -5.6, -9]) tube(g, x, F1 - 0.52, z);
    for (const [dx, z] of [[-1.3, -2.8], [1.4, -3.4], [-1.2, -5.6], [1.3, -9.2]] as const) {
      if (!hi && z < -8) continue;
      d.in(d.f.at(x + dx + r.r(-0.2, 0.2), FL, z), () => dining(site, d, 0, 0, { inside: true, stools: true, fill: z > -6 ? 0.3 : 0.1, chair: r.pick([0x9a3a2a, 0x3a6a4a, 0xb08a3a]) }));
    }
  }
  if (kept) kept.tables = [tv, d.b.n, ti, d.b.ni];
  open(g); open(d);

  // ---- upper floors
  for (const [ya, yb, back, k] of [[F1, F2, 10, 0], [F2, F3, 7, 1], [F3, TOP, 5, 2]] as const) {
    const zf = k === 0 ? 0.5 : k === 1 ? 0 : -0.6;
    // Deep fascia with a coping.
    g.m(M.plaster, WHITE).bx(-0.2, ya - 0.5, zf - 0.3, W + 0.2, ya + 0.55, zf, 0, 0.85);
    ledge(g, -0.25, W + 0.25, ya + 0.55, zf - 0.35, 0.42, 0.08, M.concrete, PALE);
    if (k < 2) railing(d, 0, W, ya + 0.63, zf - 0.15, 0.75, DARK, DARK, pitch * 1.2);
    enclose(g, 0.8, 0xfff0dc, k === 0 ? 0.7 : 0.35);
    g.m(S.floor, 0x807c74); slab(g, 0, W, ya + 0.02, zf - 0.3, back, false, 1, 0.6);
    g.m(M.concrete, 0x84817a); slab(g, 0, W, yb - 0.5, zf - 0.3, back, true, 0.85, 0.45);
    g.m(M.concrete, 0x74726c);
    for (let x = BAY; x < W; x += BAY) g.bx(x - 0.16, yb - 0.95, zf - back, x + 0.16, yb - 0.5, zf - 0.3, 4 | 48, 0.7);
    jamb(g, 0.3, ya, yb - 0.5, zf - 0.3, back, 1, 0.8, 0.5); jamb(g, W - 0.3, ya, yb - 0.5, zf - 0.3, back, -1, 0.8, 0.5);
    if (k === 0) {
      g.panel(0, ya + 3.1, W, yb - 0.5, zf - back + 1.5);
      enclose(g, 0.9, 0xffe8cc, 1.2); stalls(site, g, r, 1, W - 1, ya, -back + 1.5);
      enclose(g, 0.8, 0xfff0dc, 0.7);
      for (let x = 3; x < W; x += BAY) { tube(g, x, yb - 0.52, -3, 0xf4f6ff, 2.5); tube(g, x, yb - 0.52, -6.5, 0xf4f6ff, 2.5); }
      g.m(M['steel-brushed'], 0x9a9c9e).bx(0.5, yb - 1.6, -5, W - 0.5, yb - 1.1, -4.2, 3);
    } else {
      g.m(M.concrete, 0x5e5c58).panel(0, ya, W, yb - 0.5, zf - back, 0.6, 0.8);
      g.m(M.concrete, 0x8a877f); for (let x = BAY; x < W; x += BAY) g.bx(x - 0.22, ya, zf - 4, x + 0.22, yb - 0.9, zf - 3.56, 12 | 32, 0.6);
      for (let x = 3; x < W; x += BAY * 2) tube(g, x, yb - 0.52, zf - 3, 0xf4f6ff, 2);
    }
    open(g);
    g.m(M.plaster, WHITE);
    for (let x = 0; x <= W; x += BAY) g.bx(x - 0.25, ya + 0.6, zf - 0.75, x + 0.25, yb - 0.5, zf - 0.25, 12, 0.8);
  }
  // Roof parapet and plant.
  g.m(M.plaster, WHITE).bx(-0.2, TOP - 0.5, -0.4, W + 0.2, TOP + 0.9, 0.35, 0, 0.85);
  ledge(g, -0.25, W + 0.25, TOP + 0.9, -0.45, 0.87, 0.1, M.concrete, PALE);
  g.m(M.louvre, 0x8a8c8c).bx(14, TOP, -14, 30, TOP + 3, -6, 8); g.bx(40, TOP, -16, 52, TOP + 2.4, -8, 8);

  // ---- street front
  const poles = new Set([1, 5, 9]);
  for (let i = 0; i <= W / BAY; i++) {
    const x = i * BAY;
    g.m(M.plaster, WHITE).bx(x - 0.27, FL, -0.55, x + 0.27, F1 - 0.5, 0.02, 12, 0.7);
    if (i === W / BAY) break;
    const a = x + 0.27, c = x + BAY - 0.27;
    if (poles.has(i)) {
      g.m(M.concrete, PALE).bx(a, -0.3, -0.3, c, FL + 0.25, 0.95, 8 | 32, 0.7);
      g.m(M.plaster, WHITE).bx(a - 0.3, F2 - 0.6, -0.3, c + 0.3, F2 - 0.1, 1.0, 32);
      const n = 8, top = F2 - 0.5;
      for (let j = 0; j < n; j++) {
        const px = a + 0.4 + ((c - a - 0.8) * j) / (n - 1), lean = (j % 2 ? 1 : -1) * r.r(0.9, 2.0);
        const x1 = Math.min(c - 0.2, Math.max(a + 0.2, px + lean)), z = j % 2 ? 0.75 : 0.6;
        culm(g, [px, FL + 0.25, z], [x1, top, z + (j % 3 === 0 ? 0.1 : 0)], 0.1, mixHex(GREEN, 0x3c9a52, r.next()), hi || j % 2 === 0);
      }
    } else if (i === 0 || i === 6) {
      // Stepped entrance with the row of round signs.
      g.m(M.granite, 0x8a8782); for (let k = 0; k < 4; k++) g.bx(a, k * 0.15 - 0.3, 0, c, (k + 1) * 0.15, 1.1 - k * 0.28, 8 | 32, 0.8);
      g.metal(0x9a9c9e, 0.35); for (const hx of [a + 1.8, c - 1.8]) { g.rod([hx, 1.0, 1.0], [hx, 1.55, 0], 0.025, 6); g.rod([hx, 0.1, 1.0], [hx, 1.0, 1.0], 0.025, 6); }
      for (let k = 0; k < 7; k++) {
        const sx = x + BAY / 2 + (k - 3) * 0.95;
        g.m(H.enamel, 0x3a3c3e, 0, 0.5).in(f.tilt(sx, F1 + 0.75, 0.52, Math.PI / 2), () => g.cyl(0, 0, 0, 0.44, 0.1, 16, 0.44, false));
        g.img(site.img('round', k), 0.5, S.screen, 0xe0e0e0).disc(sx, F1 + 0.75, 0.63, 0.42, 16);
      }
      g.m(H.enamel, 0x1c1c1c, 0, 0.5).bx(x - 0.6, F1 - 0.45, 0.5, x + BAY + 0.6, F1 + 0.2, 0.62, 32);
      g.img(site.img('market', 0), 0.6, S.screen, 0xe0e0e0).panel(x - 0.55, F1 - 0.42, x + BAY + 0.55, F1 + 0.17, 0.63);
    } else {
      g.m(M.plaster, PALE).bx(a, FL, -0.35, c, FL + 0.45, 0.08, 8 | 3, 0.75);
      g.m(M.concrete, WHITE).bx(a, FL + 0.45, -0.4, c, FL + 0.52, 0.13, 3);
      railing(d, a, c, FL + 0.52, -0.15, 1.2, BRONZE, 0x3a322a, pitch);
    }
  }

  // ---- ends seen from the side lanes
  for (const [x, yaw] of [[0, -Math.PI / 2], [W, Math.PI / 2]] as const) {
    const e = f.at(x, 0, -D / 2, yaw), h = D / 2; g.f = e; d.f = e;
    const front = yaw < 0 ? 1 : -1, span = (p: number, q: number): [number, number] => (front > 0 ? [h - q, h - p] : [p - h, q - h]);
    const [a, c] = span(0.3, 8);
    g.m(M.plaster, PALE).bx(a, FL, -0.35, c, FL + 0.3, 0, 8, 0.8);
    railing(d, a, c, FL + 0.52, -0.15, 1.2, BRONZE, 0x3a322a, pitch);
    const [wa, wc] = span(8, D);
    g.m(M.plaster, PALE).bx(wa, FL, -0.4, wc, TOP, 0, 8, 0.7);
    for (const y of [F1, F2, F3]) {
      g.m(M.plaster, WHITE).bx(wa, y - 0.4, 0, wc, y + 0.5, 0.5, 32, 0.85);
      for (let k = 0; k < 3; k++) {
        const wx = wa + 3 + k * 6;
        g.m(M.louvre, 0x55585a).panel(wx - 2.2, y + 0.9, wx + 2.2, y + 2.9, 0.02);
        surround(g, wx - 2.2, y + 0.9, wx + 2.2, y + 2.9, 0.02, 0.4, M.plaster, WHITE, { w: 0.25 });
      }
    }
    g.m(M.plaster, WHITE); for (let k = 0; k <= 3; k++) { const wx = Math.min(wc - 0.3, Math.max(wa + 0.3, wa + k * 6)); g.bx(wx - 0.3, FL, 0, wx + 0.3, TOP - 0.5, 0.6, 12 | 32, 0.7); }
    for (let k = 0; k < 3; k++) {
      const wx = wa + 3 + k * 6;
      g.m(M.louvre, 0x5a5c5c).panel(wx - 1.4, 1.6, wx + 1.4, 3.6, 0.02);
      surround(g, wx - 1.4, 1.6, wx + 1.4, 3.6, 0.02, 0.3, M.plaster, WHITE, { w: 0.2, sill: true });
    }
    const [fa, fc] = span(0, 8);
    for (const y of [F1, F2, F3]) {
      g.m(M.plaster, WHITE).bx(fa, y - 0.5, -0.3, fc, y + 0.55, 0.3, 0, 0.85);
      railing(d, fa, fc, y + 0.55, 0.1, 0.6, DARK, DARK, pitch * 1.2);
    }
    g.m(M.plaster, WHITE).bx(-h, TOP - 0.5, -0.4, h, TOP + 0.9, 0.3, 0);
    g.bx(front > 0 ? a - 0.5 : c, FL, -0.55, front > 0 ? a : c + 0.5, TOP, 0.05, 12, 0.7);
  }
  g.f = f; g.m(M.concrete, 0x7a7872).bx(0.4, F1, -D, W - 0.4, TOP - 0.4, -11, 12 | 32);

  // ---- housing slab behind
  if (kept) kept.tower = [g.b.n, g.b.ni];
  for (const p of b.parts) if (p.maxY - b.groundY > 30) {
    const top = p.maxY;
    g.m(M.plaster, 0xcfcabd); mass(g, p.footprint, y0 + TOP, top);
    edges(p.footprint, y0, (e, h) => {
      if (h < 6) return; g.f = e;
      for (let y = TOP + 2; y < top - y0 - 3; y += 3) {
        g.m(H.curtain, 0x4a5056).panel(-h + 1, y + 0.9, h - 1, y + 2.5, 0.03);
        g.m(M.plaster, 0xd8d4c8).bx(-h, y + 0.5, 0, h, y + 0.9, 0.7, 32);
        g.m(M.paint, 0x8e9a78).panel(-h, y + 0.55, h, y + 0.75, 0.71);
      }
      g.m(M.plaster, 0xd8d4c8); for (let x = -h + 6; x < h - 3; x += 6) g.bx(x - 0.2, TOP, 0, x + 0.2, top - y0, 0.8, 32 | 8);
    });
  }
}

/** Ground storey of Fook Hai Building: a raised walkway under the podium, with a blue shopfront at the corner. */
function fookHai(site: Site, g: G, d: G, b: BuildingInfo, gh: number) {
  const r = new Rng(77), y0 = b.groundY, part = b.parts.find((p) => p.id.endsWith('.base')) ?? b.parts[0];
  const CREAM = 0x8a8276, BLUE = 0x24407e, FL = 0.45, D = 2.6;
  g.m(M.concrete, 0x8e8a82); mass(g, part.footprint, y0 - 0.4, y0 + FL, 0.7);
  g.f = I; g.m(M.concrete, 0x6e6b66); cap(g, part.footprint, y0 + gh + 0.02, true);
  edges(part.footprint, y0, (f, h) => {
    const [s, dd] = sd([f.o[0], f.o[2]]);
    g.f = f; d.f = f;
    const seen = dd < 32;
    // Fascia closing the underside of the podium.
    g.m(M.plaster, CREAM).bx(-h - 0.1, gh - 0.55, -0.3, h + 0.1, gh + 0.35, 0.12, 0, 0.85);
    if (!seen) { g.m(M.concrete, 0x9a968e).panel(-h, FL, h, gh - 0.55, -0.2, 0.7); return; }
    const n = Math.max(1, Math.round((2 * h) / 6.4)), w = (2 * h) / n;
    g.m(M.tile, 0x9c9890); slab(g, -h, h, FL + 0.01, 0, D, false, 1, 0.7);
    enclose(g, 0.3, 0xfff0dc, 0.8);
    g.m(M.plaster, 0xa8a49a); slab(g, -h, h, gh - 0.5, -0.3, D, true, 0.9, 0.55);
    g.m(M.concrete, 0x8a867e).panel(-h, FL, h, gh - 0.5, -D, 0.6, 0.7);
    open(g);
    for (let i = 0; i < n; i++) {
      const a = -h + i * w, c = a + w, m = (a + c) / 2, [ms] = sd([f.p(m, 0, 0)[0], f.p(m, 0, 0)[2]]);
      g.m(M.plaster, CREAM).bx(a, FL, -0.55, a + 0.5, gh - 0.55, -0.05, 12, 0.7);
      g.m(M.granite, 0x55585c).bx(a - 0.03, FL, -0.58, a + 0.53, FL + 0.5, -0.02, 12);
      if (i === n - 1) g.m(M.plaster, CREAM).bx(c - 0.5, FL, -0.55, c, gh - 0.55, -0.05, 12, 0.7);
      const x0 = a + 0.7, x1 = c - (i === n - 1 ? 0.7 : 0.2), top = gh - 1.35;
      enclose(g, 0.3, 0xfff0dc, 1.0);
      g.m(H.lamp, 0xfff0dc, 2.5).under(m - 0.5, -1.6, m + 0.5, -1.4, gh - 0.52);
      const kind = ms < 322 || s < 300 ? 0 : 1 + (i % 3);
      if (kind === 0 || kind === 2) {
        const col = kind === 0 ? BLUE : r.pick([0x7a2e28, 0x2e5a48, 0x4a4c50]);
        glaze(g, x0 + 0.3, FL + 0.3, x1 - 0.3, top, -D + 0.03, kind === 0 ? (i % 2 ? ROOM.foyer : ROOM.lounge) : [ROOM.sitting, ROOM.lobby, ROOM.foyer][i % 3], { gain: 0.75, seed: r.next(), depth: 3.5 });
        g.m(H.enamel, col, 0, 0.35);
        // A deep blue surround carries the shopfront out toward the street.
        if (kind === 0) { g.bx(x0, FL, -D, x0 + 0.2, gh - 0.55, -2.0, 12 | 32); g.bx(x1 - 0.2, FL, -D, x1, gh - 0.55, -2.0, 12 | 32); g.bx(x0, gh - 0.9, -D, x1, gh - 0.55, -2.0, 4 | 32); }
        g.bx(x0, FL, -D, x0 + 0.3, top, -D + 0.3, 8 | 32); g.bx(x1 - 0.3, FL, -D, x1, top, -D + 0.3, 8 | 32);
        g.bx(x0 + 0.3, FL, -D, x1 - 0.3, FL + 0.3, -D + 0.25, 8 | 32 | 3);
        g.bx(x0, top, -D, x1, gh - 0.55, -D + 0.35, 4 | 32);
        g.img(site.img('shop', kind === 0 ? 0 : 1 + r.i(2)), 0.5, S.screen, 0xd8d8d8).panel(m - 1.6, top + 0.1, m + 1.6, gh - 0.65, -D + 0.36);
        g.metal(0x8a8c90, 0.4);
        for (let k = 1; k < 4; k++) { const x = x0 + 0.3 + ((x1 - x0 - 0.6) * k) / 4; g.bx(x - 0.03, FL + 0.3, -D, x + 0.03, top, -D + 0.12, 12 | 32); }
      } else if (kind === 1) {
        g.m(S.roller, 0x8a8c8e).panel(x0 + 0.4, FL, x1 - 0.4, top, -D + 0.03, 0.7);
        surround(g, x0 + 0.4, FL, x1 - 0.4, top, -D, 0.35, M.plaster, 0xb8b2a6, { w: 0.3 });
        g.m(M.paint, 0x7c7e80).bx(x0 + 0.4, top - 0.35, -D, x1 - 0.4, top, -D + 0.3, 32 | 3);
      } else {
        g.m(M.plaster, 0xbdb7aa).bx(x0, FL, -D, x1, gh - 0.5, -D + 0.15, 12 | 32, 0.7);
        g.m(M.louvre, 0x4e5052).panel(x0 + 0.8, FL + 1.6, x1 - 0.8, top, -D + 0.16);
        surround(g, x0 + 0.8, FL + 1.6, x1 - 0.8, top, -D + 0.15, 0.25, M.plaster, CREAM, { w: 0.15, sill: true });
        enclose(d, 0.3, 0xfff0dc, 1.0);
        for (const k of [-1, 1]) {
          const x = m + k * 1.1;
          d.m(M.paint, 0xb8b8b2).bx(x - 0.45, FL + 0.2, -D + 0.2, x + 0.45, FL + 0.85, -D + 0.55, 32, 0.7);
          d.flat(0x2a2a2a, 0.8).disc(x - 0.1, FL + 0.52, -D + 0.56, 0.25, 12);
          d.m(H.enamel, 0x9a9a94, 0, 0.5).rod([x + 0.4, FL + 0.6, -D + 0.25], [x + 0.9, gh - 0.5, -D + 0.25], 0.03, 5);
        }
        open(d);
      }
      open(g);
    }
  });
}

/** Furama City Centre: dark blue-grey slabs whose ends stand out as fins and sweep down onto a dark podium. */
function furama(site: Site, g: G, b: BuildingInfo) {
  const y0 = b.groundY, NAVY = 0x343c4a, FIN = 0x566072, GLASS = 0x2a3442, POD = 12;
  const eye = at(480, 0, y0);
  const faces = (f: Xf) => (eye[0] - f.o[0]) * f.z[0] + (eye[2] - f.o[2]) * f.z[2] > -10;
  const towers = b.parts.filter((p) => p.minY - y0 >= 1);
  const inside = (r: Vec2[], x: number, z: number) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
    return c;
  };
  /** A fin leaving the wall at x, flaring toward its foot. */
  const fin = (f: Xf, x: number, w: number, top: number, reach: number) => {
    const prof: [number, number][] = [[1.1, top], [1.1, POD + 16], [1.3, POD + 12], [1.7, POD + 8.5], [2.3, POD + 5.5], [3.1, POD + 3], [reach * 0.9, POD + 1.2], [reach, POD]];
    g.in(f.at(x, 0, 0, -Math.PI / 2), () => {
      for (let i = 0; i + 1 < prof.length; i++) {
        const [o1, h1] = prof[i], [o0, h0] = prof[i + 1];
        g.quad([-0.3, h0, w], [o0, h0, w], [o1, h1, w], [-0.3, h1, w], 1, 1);
        g.quad([o0, h0, -w], [-0.3, h0, -w], [-0.3, h1, -w], [o1, h1, -w], 1, 1);
        g.quad([o0, h0, w], [o0, h0, -w], [o1, h1, -w], [o1, h1, w]);
      }
      g.quad([0.9, top, w], [0.9, top, -w], [-0.3, top, -w], [-0.3, top, w]);
    });
  };
  for (const p of b.parts) {
    if (p.minY - y0 < 1) {
      g.m(M.panel, NAVY); mass(g, p.footprint, y0 - 0.5, y0 + POD, 0.75);
      edges(p.footprint, y0, (f, h) => {
        if (!faces(f)) return; g.f = f;
        g.m(M.panel, FIN).bx(-h, POD - 0.5, -0.2, h, POD + 0.2, 0.3, 32);
        g.bx(-h, 4.6, 0, h, 5.4, 1.4, 32);
        g.m(S.room, 0xffe0b8, 1.2, 14.6).panel(-h + 0.5, 0.2, h - 0.5, 4.5, 0.03);
        g.m(M.panel, NAVY); for (let x = -h + 0.5; x <= h - 0.4; x += (2 * h - 1) / Math.max(1, Math.round(h / 3))) g.bx(x - 0.45, 0, 0, x + 0.45, 4.6, 1.0, 12 | 32, 0.7);
        g.m(H.curtain, 0x46546a).panel(-h + 0.5, 6.0, h - 0.5, POD - 1.2, 0.04);
        g.m(M.panel, FIN); for (let x = -h + 1.5; x < h - 1; x += 3) g.bx(x - 0.15, 5.4, 0, x + 0.15, POD - 0.5, 0.6, 12 | 32);
        g.bx(-h, 8.6, 0, h, 8.9, 0.4, 32);
        if (h > 12) { g.m(M.panel, NAVY).bx(-6.3, 6.4, 0, 6.3, 9.8, 0.7, 32); g.img(site.img('furama', 0), 0.8, S.screen, 0xe8e8e8).panel(-6, 6.6, 6, 9.6, 0.72); }
      });
      continue;
    }
    const top = p.maxY - y0;
    g.m(H.curtain, GLASS); mass(g, p.footprint, y0 + POD, p.maxY);
    // Long axis of the slab.
    let ax = 1, az = 0, best = 0;
    p.footprint.forEach((a, i) => { const c = p.footprint[(i + 1) % p.footprint.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l > best) { best = l; ax = (c[0] - a[0]) / l; az = (c[1] - a[1]) / l; } });
    const c = centre(p.footprint);
    let lo = 0, hi = 0, wd = 0;
    for (const q of p.footprint) { const u = (q[0] - c[0]) * ax + (q[1] - c[1]) * az; lo = Math.min(lo, u); hi = Math.max(hi, u); wd = Math.max(wd, Math.abs(-(q[0] - c[0]) * az + (q[1] - c[1]) * ax)); }
    g.m(M.panel, FIN);
    for (const [u, sg] of [[hi, 1], [lo, -1]] as const) {
      const f = Xf.facing([c[0] + ax * (u - sg * 0.8), y0, c[1] + az * (u - sg * 0.8)], ax * sg, az * sg);
      if (!faces(f)) continue;
      fin(f, 0, 0.8, top + 0.3, 4.6);
      // Dark cheeks either side of the fin frame the glazing between slabs.
      g.f = f; g.m(M.panel, NAVY).bx(-wd, POD, -0.6, wd, POD + 0.6, 1.2, 32); g.m(M.panel, FIN);
    }
    edges(p.footprint, y0, (f, h) => {
      if (h < 4 || !faces(f)) return;
      g.f = f;
      for (let x = -h + 2; x < h - 1; x += 4) {
        const q = f.p(x, 0, 1.5), nb = towers.find((t) => t !== p && inside(t.footprint, q[0], q[2]));
        if (nb && nb.maxY > p.maxY - 2) continue;
        if (nb) { g.m(M.panel, FIN).bx(x - 0.3, nb.maxY - y0, 0, x + 0.3, top, 0.7, 32 | 8); continue; }
        g.m(M.panel, FIN); fin(f, x, 0.45, top, 4.2);
      }
    });
  }
}

/** Tall cream fins and a projecting band on the Chinatown Point podium. */
function point(g: G, b: BuildingInfo) {
  const p = b.parts.find((q) => q.id.endsWith('.base')); if (!p) return;
  const y0 = b.groundY, top = p.maxY - y0, CREAM = 0xc8b898;
  edges(p.footprint, y0, (f, h) => {
    const [s, d] = sd([f.o[0], f.o[2]]);
    if (d > 60 || s > 492) return;
    g.f = f;
    const n = Math.max(1, Math.round((2 * h) / 9));
    for (let i = 0; i < n; i++) {
      const x = -h + (2 * h * i) / n;
      g.m(M.limestone, CREAM).bx(x - 0.7, 6.5, -0.5, x + 0.7, top + 1.5, 1.3, 32, 0.75);
      g.m(M.bronze, 0x8a7450).bx(x - 0.25, 7.5, 1.3, x + 0.25, top + 0.5, 1.5, 32);
      g.m(M.granite, 0x7c7264).bx(x - 0.6, -0.3, -0.5, x + 0.6, 6.5, 0.7, 8 | 32, 0.7);
    }
    // Glazed shopfronts fill the ground storey between the piers, as in the photographs.
    for (let i = 0; i < n; i++) {
      const x0 = -h + (2 * h * i) / n + 0.6, x1 = Math.min(h - 0.3, -h + (2 * h * (i + 1)) / n - 0.6);
      if (x1 - x0 < 2) continue;
      const bays = Math.max(1, Math.round((x1 - x0) / 4.5)), w = (x1 - x0) / bays;
      g.f = f.at(0, 0, 0.4);
      for (let k = 0; k < bays; k++) {
        const a = x0 + k * w;
        g.m(S.room, 0xffe6c8, 1.3, 16 + ((i + k) % 4) + 0.55 + 0.1 * (k % 3)).panel(a, 0.3, a + w, 5.2, 0.12);
        g.m(H.enamel, 0x3a3630, 0, 0.4).bx(a - 0.06, 0.3, 0, a + 0.06, 5.2, 0.3, 32 | 12); g.bx(a + w / 2 - 0.04, 0.3, 0, a + w / 2 + 0.04, 5.2, 0.24, 32 | 12);
      }
      g.m(H.enamel, 0x3a3630, 0, 0.4).bx(x0, 3.6, 0, x1, 3.72, 0.26, 32 | 3); g.bx(x0, 5.2, -0.6, x1, 6.2, 0.4, 32);
      g.m(M.granite, 0x5c564e).bx(x0, -0.3, -0.6, x1, 0.3, 0.3, 32 | 8 | 3);
      g.f = f;
    }
    g.m(M.limestone, 0xd2c6ae).bx(-h - 0.3, 6.2, -0.5, h + 0.3, 7.6, 1.0, 32);
    g.bx(-h - 0.3, top - 0.8, -0.5, h + 0.3, top + 0.6, 0.9, 32);
  });
}

/** Dresses the loading bay of the hotel as a deep entrance: columns, strip lights and blue hoardings. */
function loadingBay(site: Site, g: G) {
  // The hotel model's bay runs from x -9 to -1.8.
  const f = REAR.at(-5.4, 0, 0), h = 3.6, T = 4.5;
  g.f = f;
  // Slim dark fascia flush with the cladding, and dark guards on the jambs.
  g.m(H.enamel, 0x24272b, 0, 0.45).bx(-h, T - 0.05, -0.1, h, T + 0.3, SKIN, 4 | 3 | 32);
  g.img(site.img('bay', 0), 0.15, S.atlas, 0xd0d0d0).panel(-1.5, T - 0.04, 1.5, T + 0.29, SKIN + 0.01);
  g.m(M['steel-dark'], 0x2a2c2e);
  for (const x of [-h - 0.12, h + 0.02]) g.bx(x, 0.15, SKIN, x + 0.1, 2.6, SKIN + 0.08, 32 | 8);
  const from = g.b.n, B = 12, Y = 0.2, C = T - 0.05, seg = 6;
  // Large faces are split so their folded depth stays in order.
  for (let i = 0; i < seg; i++) {
    const z = -(B * i) / seg, l = B / seg, k0 = 1 - (0.5 * i) / seg, k1 = 1 - (0.5 * (i + 1)) / seg;
    enclose(g, 0.95, 0xeef2f4, 0.55);
    g.m(M.concrete, 0x77777a);
    for (let j = 0; j < 3; j++) slab(g, -h + (2 * h * j) / 3, -h + (2 * h * (j + 1)) / 3, Y, z, l, false, k0, k1);
    g.m(M.concrete, 0x6a6b6e);
    for (let j = 0; j < 3; j++) slab(g, -h + (2 * h * j) / 3, -h + (2 * h * (j + 1)) / 3, C, z, l, true, k0 * 0.8, k1 * 0.8);
    g.m(M.plaster, 0x84868a); jamb(g, -h + 0.03, Y, T, z, l, 1, k0, k1); jamb(g, h - 0.03, Y, T, z, l, -1, k0, k1);
    // Blue hoarding along both walls, in panels with pale joints.
    for (const sd of [-1, 1]) {
      const x = sd * (h - 0.12);
      g.m(H.enamel, i % 2 ? 0x2f5a96 : 0x2a5288, 0, 0.5); jamb(g, x, Y, 2.5, z, l - 0.04, -sd, 0.8, 1);
      g.m(H.enamel, 0xc8ccd0, 0, 0.5); jamb(g, x - sd * 0.01, 2.5, 2.58, z, l, -sd, 1, 1); jamb(g, x - sd * 0.01, Y, 2.5, z - l + 0.04, 0.04, -sd, 1, 1);
    }
  }
  // Columns with banded feet under cross beams, and rows of strip lights between them.
  for (let i = 0; i < 3; i++) {
    const z = -1.1 - i * 3.8, k = 1 - i * 0.15;
    enclose(g, 0.95, 0xeef2f4, 0.8 * k);
    g.m(M.concrete, 0x8a8a8c).bx(-h, C - 0.55, z - 0.25, h, C, z + 0.25, 4 | 3, 0.8);
    for (const x of [-2.5, 2.5]) {
      g.m(M.concrete, 0xc4c4c0).bx(x - 0.3, Y, z - 0.3, x + 0.3, C - 0.5, z + 0.3, 12, 0.8);
      g.m(S.hazard, 0xd0a820).bx(x - 0.32, Y, z - 0.32, x + 0.32, 1.7, z + 0.32, 8);
      g.m(H.enamel, 0x2f5a96, 0, 0.5).bx(x - 0.31, 1.7, z - 0.31, x + 0.31, 2.3, z + 0.31, 12);
    }
    for (const dz of [0.9, -1.0, -2.0, -2.9]) {
      if (dz > 0 && i > 0) continue;
      if (z + dz < -B + 0.3) continue;
      for (const x of [-1.1, 1.1]) g.m(H.lamp, 0xf4f8ff, 8).bx(x - 0.7, C - 0.75, z + dz - 0.08, x + 0.7, C - 0.6, z + dz + 0.08, 4);
    }
    // Bulkhead lamps over the hoarding.
    for (const sd of [-1, 1]) g.m(H.lamp, 0xfff4e4, 8).bx(sd < 0 ? -h + 0.03 : h - 0.2, 2.9, z - 2.6, sd < 0 ? -h + 0.2 : h - 0.03, 3.2, z - 1.2, 0);
  }
  enclose(g, 0.95, 0xeef2f4, 0.6);
  g.m(H.enamel, 0x8a2a22, 0, 0.4).rod([0, C - 0.9, -0.4], [0, C - 0.9, -B], 0.07, 6);
  g.metal(0x8a8c8e, 0.5).rod([-h + 0.25, 3.6, -0.4], [-h + 0.25, 3.6, -B], 0.06, 6);
  // Lane marking and a barrier arm.
  g.m(H.enamel, 0xc8c8c0, 0, 0.7).top(-0.06, -B + 0.5, 0.06, -0.6, Y + 0.02);
  g.m(H.enamel, 0xd8a020, 0, 0.5).bx(-0.2, Y, -4.0, 0.2, 1.3, -3.6, 8);
  g.m(S.hazard, 0xd04030).bx(0.2, 1.05, -3.85, 1.9, 1.15, -3.75, 0); g.bx(-1.9, 1.05, -3.85, -0.2, 1.15, -3.75, 0);
  glaze(g, -h, Y, h, C, -B, ROOM.garage, { gain: 0.8, depth: 10, over: 0.5, seed: 0.3, open: true });
  inRecess(g.b, from);
  open(g);
}

/** Neighbouring facades restyled after street photos. Visual only. */
const LOOKS: Record<string, Override> = {
  // Fook Hai: pale bands with projecting sunshades over blue-grey glazing.
  [FOOK_HAI]: { wall: '#cfc6b8', trim: '#d8d0c2', x: { form: 'ledge', relief: 0.7 } },
  // Chinatown Point: cream cladding between tall piers.
  [POINT]: { parts: { [`${POINT}.base`]: { kit: 'mall', style: 'granite', wall: '#d6c8ac', trim: '#e2d8c2', glow: '#ffcf8a', glowMode: 'edges', x: { canopy: 8, media: 1, feature: 'screen' } } } },
  // The corner shophouse on South Bridge Road, in cream and ochre.
  w125836784: { wall: '#d9b878', trim: '#ece0c4', accent: '#b88a48' },
};

const SURVEYED = Object.keys(import.meta.glob('../../../buildings/kits/mall/podium/surveyed.ts')).length > 0;

interface Fronts { solid: G; fine: G; far: G; green: Greenery; release(): void; /** The same fronts with the earlier market, for a live switch. */ before?: { solid: Buf; fine: Buf } }

/** The refitted market, keeping the tables, diners and housing slab of the earlier one. */
function refit(site: Site, solid: G, fine: G, b: BuildingInfo, y0: number, old: [G, G]) {
  const kept: Kept = { tables: [0, 0, 0, 0], tower: [0, 0] };
  old[0].q = solid.q; old[1].q = fine.q;
  market(site, old[0], old[1], b, y0, kept);
  const from = fine.b.n;
  graft(fine.b, old[1].b, ...kept.tables); dimTables(fine.b, from);
  hongLim(site, solid, fine, leftFrame(365.5, MARKET_D, y0));
  graft(solid.b, old[0].b, kept.tower[0], old[0].b.n, kept.tower[1], old[0].b.ni);
}

/** Hides the generic buildings this stretch replaces and models their fronts. Collision is untouched.
 * Buildings in `authored` have hero models of their own and are left alone. */
export function buildFronts(site: Site, blds: BuildingIndex | undefined, y0: number, hotel: boolean, authored: ReadonlySet<string>, plated = hotel, refitted: 'on' | 'off' | 'both' = 'off'): Fronts {
  const solid = new G(), fine = new G(), far = new G(), green = new Greenery(), undo: (() => void)[] = [];
  solid.q = far.q = site.hi ? 1 : 0.7; fine.q = site.hi ? 1 : 0.5;
  const get = (id: string) => { const b = blds?.getBuilding(id); return b && !b.excluded && !authored.has(id) ? b : undefined; };
  const hide = (id: string, o: { hideVisual?: boolean; hideGroundFloor?: boolean }) => { blds!.setBuildingOverride(id, o); undo.push(() => blds!.setBuildingOverride(id, null)); };
  // Once the mall kit draws its surveyed podium, with piers of its own, this dressing steps aside.
  const surveyed = SURVEYED;
  for (const [id, o] of Object.entries(LOOKS)) if (get(id) && !(surveyed && id === POINT)) { blds!.setLook(id, o); undo.push(() => blds!.setLook(id, null)); }
  const hm = get(HONG_LIM);
  const old: [G, G] = [new G(), new G()];
  if (hm) {
    hide(HONG_LIM, { hideVisual: true });
    if (refitted === 'off') market(site, solid, fine, hm, y0); else refit(site, solid, fine, hm, y0, old);
  }
  const sv = solid.b.n, si = solid.b.ni, fv = fine.b.n, fi = fine.b.ni;
  const fh = get(FOOK_HAI);
  if (fh) {
    const gh = blds!.layout(FOOK_HAI)?.plans.find((p) => p)?.height ?? fh.groundFloorHeight;
    hide(FOOK_HAI, { hideGroundFloor: true }); fookHai(site, solid, fine, fh, gh);
  }
  const fu = get(FURAMA);
  if (fu) { hide(FURAMA, { hideVisual: true }); furama(site, far, fu); }
  const cp = get(POINT);
  if (cp && !surveyed) point(far, cp);
  if (plated && get(PICKERING)) { hide(PICKERING, { hideVisual: true }); pickering(site, solid, far, green, y0); }
  if (hotel) { rearFront(site, solid, fine, green); loadingBay(site, solid); }
  let before: Fronts['before'];
  if (hm && refitted === 'both') {
    graft(old[0].b, solid.b, sv, solid.b.n, si, solid.b.ni); graft(old[1].b, fine.b, fv, fine.b.n, fi, fine.b.ni);
    before = { solid: old[0].b, fine: old[1].b };
  }
  return { solid, fine, far, green, before, release: () => undo.splice(0).forEach((u) => u()) };
}
