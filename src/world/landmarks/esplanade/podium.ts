/** Shared stone podium, forecourt and service canopies, roof terrace garden and courtyard. */
import { offsetRing, surface, type Surface } from '../_kit/kit';
import { EL_TAG } from './esplanade-light';
import { X } from './fit';
import { type FrontSpec, Wall, bin, front } from './front';
import {
  LANE_C, LANE_DOORS, LANE_EDGE, LANE_PLANTERS, lanePlanter,
  EAST, EAST_H, FIN, FIN_H, BEDS, BED_H, CANOPY_APEX, CANOPY_EDGE, COURT, DRUM, HALL, LINK, LINK_H, MALL, MALL_H,
  NE_LANE, SERVICE, SERVICE_H, TERRACE, WING, podiumRing,
  type P2, type V3, add, arc, at, bed, disc, hash, mix2, resample, smoothLine, mul, norm, sub,
} from './layout';
import { Mesh, normals2, off } from './mesh';
import { ceiling, cladding, elTagged, facade, grazed, lamp, lit, masonry } from './skin';

const UP: V3 = [0, 1, 0], DN: V3 = [0, -1, 0];
const STONE = 0xa88f86;
const shopF = (y: number, h: number, rows: number, seed: number, o: { lit?: number; intensity?: number; bay?: number } = {}) => {
  const bay = o.bay ?? 2.4;
  return facade({ shop: true, wall: 0x4a4642, bay: [bay, h], opening: [bay - 0.12, h - 0.3], y, rows, lit: o.lit ?? 0.6, group: 5, panes: [1, 1], intensity: (o.intensity ?? 0.9) * 0.65, glass: 0x55605c, reflect: 0.55, seed });
};

export const M = {
  brickUp: cladding(STONE, { course: 4.3, offset: 0, intensity: 0, seed: 8 }),
  ground: shopF(0.1, 3.1, 1, 5, { lit: 0.7 }),
  shop: shopF(0, 5, 3, 6, { lit: 0.6, intensity: 0.8 }),
  shopLow: shopF(0, 3, 1, 7, { lit: 0.5, intensity: 0.7 }),
  coping: surface({ color: 0xb09c94, roughness: 0.78, variation: 0.2, grime: 0.3, scan: 'cast-stone' }),
  paving: surface({ color: 0x8f8c86, variation: 0.3, roughness: 0.8, scan: 'paving' }),
  deck: surface({ color: 0x85827c, pattern: 'concrete', cell: [5, 5], grime: 0.4, scan: 'membrane' }),
  metalRoof: surface({ color: 0x8a949c, pattern: 'fins', cell: [0.6, 10], fill: [0.75, 1], color2: 0x767f86, metalness: 0.3, roughness: 0.58, grime: 0.3, variation: 0.3 }),
  metalFlat: surface({ color: 0x88929a, pattern: 'panels', cell: [1.2, 6], metalness: 0.3, roughness: 0.58, grime: 0.3, scan: 'metal-painted' }),
  fascia: surface({ color: 0x707375, roughness: 0.58, metalness: 0.35, grime: 0.3, scan: 'metal-painted' }),
  soffit: ceiling({ color: 0xa8a49c, roughness: 0.8, variation: 0.25 }, { every: 4.5, share: 0.65, intensity: 0.6, floor: 0.03 }),
  skylight: surface({ color: 0x56706f, pattern: 'curtain', cell: [1.6, 2.2], fill: [0.94, 0.95], color2: 0xd0d0ca, reflect: 0.6, coated: true, glow: { mode: 'windows', lit: 0.6, cluster: 4, color: 0xffc480, color2: 0xffdcb0, intensity: 0.4 } }),
  drumWall: grazed({ color: 0xa88c80, pattern: 'stone', cell: [1.2, 0.5], roughness: 0.75 }, { y: 1.2, reach: 2.0, every: 6, intensity: 0.6 }),
  drumRoof: surface({ color: 0xa7a49e, pattern: 'panels', cell: [1, 8], metalness: 0.3, roughness: 0.55 }),
  plant: surface({ color: 0x9b9a95, pattern: 'louvres', cell: [3, 0.4], fill: [0.6, 1], metalness: 0.4 }),
  lawn: surface({ color: 0x5a7436, pattern: 'foliage', cell: [0.2, 0.2], relief: 0.4 }),
  shrub: surface({ color: 0x46612a, pattern: 'foliage', cell: [0.4, 0.4] }),
  kerb: surface({ color: 0x3c3c3a, roughness: 0.5 }),
  stone: surface({ color: 0xa39a8c, pattern: 'stone', cell: [0.8, 0.4], roughness: 0.7, scan: 'granite' }),
  rail: surface({ color: 0x5c6064, roughness: 0.4, metalness: 0.6 }),
  pier: lit({ color: STONE, roughness: 0.75, variation: 0.2, grime: 0.3, scan: 'cast-stone' }, 0xffc080, 0.5),
};

const F = {
  wing: cladding(0xb0988e, { course: 3.3, offset: 2.4, reach: 5, every: 6, intensity: 0.4, seed: 21, contrast: 0.26 }),
  link: cladding(0xaa9288, { course: 3.3, offset: 2.4, reach: 5, every: 7, intensity: 0.3, seed: 22, contrast: 0.2 }),
  finDark: lit({ color: 0x55504c, roughness: 0.6, metalness: 0.3, pattern: 'louvres', cell: [4, 0.2], fill: [0.6, 1], color2: 0x242220 }, 0xffc080, 0.3),
  // pale standing-seam roof and the deep curved, ribbed soffit under it
  laneRoof: surface({ color: 0xb4b8ba, pattern: 'panels', cell: [0.6, 12], metalness: 0.15, roughness: 0.65, relief: 0.4, grime: 0.25, variation: 0.2, scan: 'metal-painted' }),
  laneSoffit: ceiling({ color: 0xc0c2c4, pattern: 'panels', cell: [0.6, 12], metalness: 0.15, roughness: 0.65, relief: 0.5 }, { every: 6, share: 0.6, intensity: 0.6, floor: 0.03 }),
  collar: lit({ color: 0x8a7a70, roughness: 0.7, grime: 0.3 }, 0xffc890, 0.4),
  portal: surface({ color: 0x1c1a18, roughness: 0.9, wet: 0 }),
  mark: lit({ color: 0x8e3a48, roughness: 0.6 }, 0xff8090, 0.6),
  pergola: surface({ color: 0xa88e82, roughness: 0.8, grime: 0.3 }),
  awning: lit({ color: 0xa4a6a6, roughness: 0.6, metalness: 0.3, pattern: 'louvres', cell: [3, 0.12], fill: [0.7, 1], color2: 0x3a3c3c }, 0xffc890, 0.5),
  cloth: lit({ color: 0xa8343a, roughness: 0.9, scan: 'fabric' }, 0xffd0b0, 0.5),
  clothPale: lit({ color: 0xd8d0c8, roughness: 0.9, scan: 'fabric' }, 0xffd0b0, 0.5),
  table: lit({ color: 0x4a3c32, roughness: 0.7 }, 0xffc890, 0.5),
  post: lit({ color: 0xcfc6b6, roughness: 0.62, grime: 0.25, scan: 'metal-painted' }, 0xffc890, 0.45),
  fanRoof: surface({ color: 0x7e8284, pattern: 'fins', cell: [0.9, 10], fill: [0.85, 1], color2: 0x727678, metalness: 0.3, roughness: 0.62, relief: 0.5, grime: 0.3 }),
  fanStep: surface({ color: 0x4c5358, roughness: 0.6, metalness: 0.3 }),
  fanEdge: lit({ color: 0xb0aaa0, roughness: 0.6, wet: 0 }, 0xffb870, 0.9),
  fanLight: lamp(0xffb870, 1.6, 0),
  apron: lit({ color: 0x8e8a84, roughness: 0.8, scan: 'paving' }, 0xffb060, 0.3, 0.6),
  plinth: masonry(0x6e625c, { intensity: 0.3, wear: 0.8, seed: 40 }),
};

// Tags read by the night light in esplanade-light.
const LANE = { post: elTagged(F.post, EL_TAG.post), collar: elTagged(F.collar, EL_TAG.post), walk: elTagged(X.paving, EL_TAG.walk) };

const GLASS = 0x6a7c7c;
const G: Record<string, FrontSpec> = {
  mall: { wall: 0xb49a90, bay: [4.4, 4.2], opening: [3.1, 3.0], y: 10.9, rows: 1, lit: 0.55, all: true, group: 2, panes: [2, 2], blinds: 0.2, glass: GLASS, reflect: 0.7, wash: 0.15, seed: 23, depth: 0.4, blank: (i) => i === 0 },
  lobby: { wall: 0x2e2a28, bay: [6, 4.4], opening: [5.0, 3.8], y: 0, rows: 1, lit: 0.6, all: true, group: 2, panes: [3, 2], transom: 0.75, blinds: 0, wash: 0.1, seed: 25, depth: 0.4, room: 5, kind: 'shop', shade: 0.55, doors: LANE_DOORS, blank: (i, _r, n) => i === n - 1 },
  hall: { wall: STONE, bay: [4.6, 6], opening: [3.0, 4.4], y: 4.0, rows: 1, lit: 0.55, all: true, group: 2, panes: [2, 3], blinds: 0.35, wash: 0.15, glass: 0x66726e, seed: 9, depth: 0.45, blank: (i, _r, n) => i >= n - 2 },
  south: { wall: STONE, bay: [5.5, 4.4], opening: [2.8, 2.8], y: 4.2, rows: 2, lit: 0.6, all: true, group: 2, panes: [2, 2], blinds: 0.3, wash: 0.15, glass: GLASS, seed: 4, depth: 0.4 },
  east: { wall: STONE, bay: [4.6, 4.8], opening: [3.0, 3.0], y: 4.9, rows: 2, lit: 0.45, all: true, group: 3, panes: [2, 2], blinds: 0.3, wash: 0.15, glass: GLASS, reflect: 0.6, seed: 26, depth: 0.4 },
  hallLow: { wall: 0x7a6e66, bay: [5.4, 3.2], opening: [4.8, 3.0], y: 0, rows: 1, lit: 1, all: true, group: 2, panes: [3, 1], wash: 0.1, seed: 5, depth: 0.3, room: 5, kind: 'lobby', doors: [5], shade: 1.6 },
  southLow: { wall: STONE, bay: [5.5, 3.2], opening: [2.8, 3.0], y: 0, rows: 1, lit: 0.85, all: true, group: 1, panes: [2, 1], wash: 0.1, seed: 6, depth: 0.5, room: 4, kind: 'shop' },
  courtTop: { wall: STONE, bay: [5.2, 2.6], opening: [4.2, 1.5], y: 9.9, rows: 1, lit: 0.5, all: true, group: 2, panes: [4, 1], blinds: 0.5, glass: 0x7a8484, seed: 12, depth: 0.25 },
  courtMid: { wall: 0xb09a84, bay: [5.2, 3.4], opening: [4.2, 2.6], y: 5.0, rows: 1, lit: 0.8, all: true, group: 3, panes: [3, 1], blinds: 0, wash: 0.2, seed: 13, depth: 0.9, room: 3.5, kind: 'lobby', unglazed: true },
  courtLow: { wall: 0xa89480, bay: [5.2, 3.4], opening: [4.0, 3.2], y: 0, rows: 1, lit: 0.8, all: true, group: 3, panes: [3, 1], blinds: 0, wash: 0.2, seed: 14, depth: 0.9, room: 3.5, kind: 'lobby', unglazed: true },
};

const pick = <T>(m: Mesh, a: T, b: T, c: T) => [a, b, c][m.lod];

export function buildCanopy(m: Mesh) {
  const n = pick(m, 36, 16, 8), A = CANOPY_APEX;
  const E = resample(smoothLine(CANOPY_EDGE, 3), n);
  const yAt = (t: number, s: number) => 7.2 + 7.5 * t + 1.2 * Math.sin(Math.PI * t) - 0.8 * Math.abs(s - 0.45);
  const P = (i: number, t: number, dy = 0) => at(mix2(E[i], A, t), yAt(t, i / n) + dy);
  const rows = pick(m, 8, 4, 2);
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const t0 = (j / rows) * 0.97, t1 = ((j + 1) / rows) * 0.97;
    m.use(m.lod === 2 ? M.metalFlat : F.fanRoof);
    const q = [P(i, t0), P(i + 1, t0), P(i + 1, t1), P(i, t1)];
    // u along the radial fall so the seams of the standing roof run downhill
    roofQuad(m, q, [i * 84 / n, t0 * 70], [(i + 1) * 84 / n, t0 * 70], [(i + 1) * 60 / n + 12, t1 * 70], [i * 60 / n + 12, t1 * 70]);
    if (j === 0) {
      // light washes the soffit along the front edge only
      const tm = Math.min(t1, 0.1);
      m.use(F.fanEdge, 0.6);
      m.quad(P(i, 0, -0.7), P(i + 1, 0, -0.7), P(i + 1, tm, -0.7), P(i, tm, -0.7), DN, 0.6, 0.6, 0.9, 0.15);
      if (tm < t1) m.quad(P(i, tm, -0.7), P(i + 1, tm, -0.7), P(i + 1, t1, -0.7), P(i, t1, -0.7), DN, 0.6, 0.6, 0.15, 0.05);
    } else { m.use(F.fanEdge, 0.6, 0.04); m.quad(P(i, t0, -0.7), P(i + 1, t0, -0.7), P(i + 1, t1, -0.7), P(i, t1, -0.7), DN); }
  }
  const N = normals2(E, false, A);
  m.use(M.fascia);
  m.sweep(E.map((_, i) => P(i, 0)), N, [[0, -0.75], [0.2, -0.6], [0.2, 0], [0, 0.05]], false);
  // three shallow curved steps across the roof
  if (m.lod < 2) for (const [t, a, b] of [[0.3, 0.2, 0.6], [0.45, 0.28, 0.64], [0.6, 0.36, 0.68]]) {
    const i0 = Math.round(a * n), i1 = Math.round(b * n);
    for (let i = i0; i < i1; i++) {
      const o: V3 = [N[i][0], 0, N[i][1]];
      m.use(F.fanStep, 0.7); m.quad(P(i, t), P(i + 1, t), P(i + 1, t, 0.6), P(i, t, 0.6), o);
      m.use(F.fanRoof); m.quad(P(i, t, 0.6), P(i + 1, t, 0.6), P(i + 1, t + 0.1), P(i, t + 0.1), UP);
    }
  }
  // glazed entrance wall set back under the eave
  const G0 = E.map((p) => mix2(p, A, 0.07));
  if (m.lod === 0) {
    const W = new Wall(G0, A), nb = Math.round(W.L / 5);
    front(m, W, -3, 5, { wall: 0x5a544e, bay: [5, 4.6], opening: [4.5, 4.2], y: 0, rows: 1, lit: 0.6, all: true, group: 2, panes: [3, 2], seed: 6, depth: 0.3, room: 6, kind: 'lobby', doors: [nb >> 1, (nb >> 1) - 4, (nb >> 1) + 4] });
    m.use(F.fanStep, 0.6);
    for (let i = 0; i < n; i++) m.quad(at(G0[i], 5), at(G0[i + 1], 5), P(i + 1, 0.07, -0.6), P(i, 0.07, -0.6), [N[i][0], 0, N[i][1]]);
  } else {
    m.k((b) => b.extrude(M.shop, [...G0, A], -3, 5, { top: false, fit: true }));
    for (let i = 0; i < n; i++) {
      m.use(M.shop, 0.8);
      roofQuad(m, [at(G0[i], 5), at(G0[i + 1], 5), P(i + 1, 0.07), P(i, 0.07)], [i * 84 / n, 5], [(i + 1) * 84 / n, 5], [(i + 1) * 84 / n, P(i + 1, 0.07)[1]], [i * 84 / n, P(i, 0.07)[1]], [N[i][0], 0, N[i][1]]);
    }
  }
  // tie the canopy edges into the Theatre and the Concert Hall
  for (const i of [0, n]) {
    const o = sub(at(E[i], 0), at(E[n >> 1], 0));
    if (m.lod === 0) { m.use(F.fanStep, 0.6); m.quad(P(i, 0.2, -9), P(i, 1, -18), P(i, 1), P(i, 0.2), o); continue; }
    m.use(M.shop, 0.8); m.quad(P(i, 0.07, -9), P(i, 1, -18), P(i, 1), P(i, 0.07), o);
  }
  // warm line under the leading edge and its spill on the forecourt apron
  for (let i = 0; i < n; i++) {
    m.use(F.fanLight, 1, 0.55 + 0.25 * Math.sin((i / n) * 9) + 0.2 * hash(i >> 2, 8));
    m.quad(P(i, 0.004, -0.74), P(i + 1, 0.004, -0.74), P(i + 1, 0.014, -0.74), P(i, 0.014, -0.74), DN);
    const e0 = off(E[i], N[i], 0.23), e1 = off(E[i + 1], N[i + 1], 0.23);
    const h0 = P(i, 0)[1], h1 = P(i + 1, 0)[1];
    m.quad(at(e0, h0 - 0.6), at(e1, h1 - 0.6), at(e1, h1 - 0.4), at(e0, h0 - 0.4), [N[i][0], 0, N[i][1]]);
    const a0 = off(E[i], N[i], 12), a1 = off(E[i + 1], N[i + 1], 12);
    m.use(F.apron);
    m.quad(at(G0[i], 0.06), at(G0[i + 1], 0.06), at(E[i + 1], 0.06), at(E[i], 0.06), UP, 0.7, 0.9, 0.5, 0.8);
    m.quad(at(E[i], 0.06), at(E[i + 1], 0.06), at(a1, 0.06), at(a0, 0.06), UP, 0.9, 1, 0.8, 0);
  }
  if (m.lod === 0) for (let i = 3; i < n; i += 4) { const p = P(i, 0.03, -0.6); m.use(F.post); m.column([p[0], 0, p[2]], p, 0.3, 0.3, 8, 3, (t) => 0.8 - 0.3 * t, (t) => 0.1 + 0.8 * t * t);
    if (i % 8 === 3) bin(m, at(off(E[i], N[i], -0.8), 0.06));
  }
}

function roofQuad(m: Mesh, q: V3[], a: P2, b: P2, c: P2, d: P2, out: V3 = UP, ao = 1) {
  const e1 = sub(q[2], q[0]), e2 = sub(q[3], q[1]);
  let n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const l = Math.hypot(...n) || 1, flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0, k = (flip ? -1 : 1) / l;
  n = [n[0] * k, n[1] * k, n[2] * k];
  const ids = [a, b, c, d].map((uv, i) => m.v(q[i], n, ao, 1, uv));
  if (flip) { m.idx(ids[0], ids[2], ids[1]); m.idx(ids[0], ids[3], ids[2]); } else { m.idx(ids[0], ids[1], ids[2]); m.idx(ids[0], ids[2], ids[3]); }
}

/** Extruded facade whose bays fit each run. */
function body(m: Mesh, s: Surface, top: Surface | boolean, ring: P2[], y0: number, y1: number, foot = 0.75) {
  m.slab(s, top, ring, y0, y1, { fit: true, foot });
}
function parapet(m: Mesh, ring: P2[], y: number, h = 0.8) {
  if (m.lod === 2) return;
  m.k((b) => b.extrude(M.coping, offsetRing(ring, 0.2), y - 0.4, y + h, { holes: [offsetRing(ring, -0.35)], bottom: m.lod === 0 }));
}

export function buildPodium(m: Mesh, ring: P2[]) {
  const lod = m.lod, seg = pick(m, 64, 32, 16), { x: hx, z: hz } = HALL;
  const na = pick(m, 20, 10, 5), nc = pick(m, 28, 14, 7);
  const HC: P2 = [hx, hz], CC: P2 = [COURT.x, COURT.z];
  // masonry body: recessed glazed ground floor under solid upper storeys
  const SOFFIT = 3.3, LEAN = 0.13, r0 = HALL.r - 0.6;
  const lower = podiumRing([1, 0.5, 0.25][lod]).map((p): P2 => {
    const d = Math.hypot(p[0] - hx, p[1] - hz);
    return lod < 2 && Math.abs(d - HALL.r) < 0.5 ? mix2(HC, p, (HALL.r - 3) / HALL.r) : p;
  });
  const near = lod === 0;
  const court = new Wall(arc(COURT.x, COURT.z, COURT.r, 122.5, 425, nc), CC, true);
  const jambW = new Wall([ring[na + 2], ring[na + 3]], [316, -720]), jambE = new Wall([ring[na + 3 + nc], ring[na + 4 + nc]], [360, -720]);
  const southW = new Wall([[311.1, -693.9], [322.2, -693.2]], [316, -720]);
  if (near) {
    // hidden core behind the modelled rooms
    m.slab(F.plinth, false, offsetRing(lower, -7) as P2[], -3, SOFFIT, { glow: 0 });
    front(m, new Wall(lower.slice(1, 1 + na), HC), -3, SOFFIT, G.hallLow);
    front(m, southW, -3, SOFFIT, G.southLow, 22);
    front(m, jambW, -3, SOFFIT, { ...G.southLow, room: undefined });
    front(m, jambE, -3, SOFFIT, { ...G.southLow, room: undefined });
  } else body(m, M.ground, false, lower, -3, SOFFIT, 0.6);
  if (near) front(m, court, -3, 4.2, G.courtLow);
  // The plain backing sits behind the facade skins so they never z-fight at distance.
  // Up close the modelled skins enclose the body and the core stops short of the mall rooms.
  const core = near ? [...ring.slice(0, na + 5 + nc), ...MALL.slice(6).reverse(), ...ring.slice(na + 10 + nc)] : ring;
  if (near) {
    m.use(M.brickUp, 0.8);
    m.run([...MALL.slice(6).reverse(), ...ring.slice(na + 10 + nc), ring[0], ring[1]], -3, TERRACE, [330, -730]);
    m.run([EAST[2], EAST[3], MALL[MALL.length - 1]], -3, TERRACE, [350, -715]);
  } else m.slab(M.brickUp, false, offsetRing(core, -1.0) as P2[], SOFFIT, TERRACE, { foot: 0.9 });
  m.k((b) => { b.cap(M.paving, core, TERRACE); if (lod < 2) b.cap(M.soffit, ring, SOFFIT, true); });
  // The hall wall leans outward as it rises.
  const hall = new Wall(arc(hx, hz, r0, 137, 1, na), HC);
  hall.lean = LEAN; hall.leanFrom = SOFFIT;
  front(m, hall, SOFFIT, TERRACE + 0.9, G.hall);
  m.use(M.coping);
  hall.flat(m, 0, hall.L, TERRACE + 0.9, 0, 2.4);
  m.use(M.brickUp);
  hall.face(m, 0, hall.L, TERRACE, TERRACE + 0.9, 2.4, { back: true });
  hall.side(m, hall.L, SOFFIT, TERRACE + 0.9, 0, 2.4, 1);
  hall.side(m, 0, SOFFIT, TERRACE + 0.9, 0, 2.4, -1);
  front(m, court, 4.2, 9.4, G.courtMid);
  front(m, court, 9.4, TERRACE, G.courtTop);
  if (!near) { m.use(M.brickUp); court.face(m, 0, court.L, SOFFIT, 4.2); }
  front(m, southW, SOFFIT, TERRACE, G.south, 22);
  front(m, jambW, SOFFIT, TERRACE, G.south, 44);
  front(m, jambE, SOFFIT, TERRACE, G.south, 66);
  // short length of the south face left at terrace height
  front(m, new Wall([[349.1, -690.3], EAST[0]], [360, -720]), -3, TERRACE, { ...G.south, bay: [3.9, 4.4], opening: [2.4, 2.8] });
  buildEast(m);
  parapet(m, ring, TERRACE, 0.8);
  if (lod < 2) {
    // piers carrying the hall over its recessed ground floor
    const piers = arc(hx, hz, r0 - 0.8, 132, 6, lod ? 6 : 12);
    m.use(M.pier);
    for (const p of piers) {
      const o = norm([p[0] - hx, 0, p[1] - hz]);
      m.beam(at(p, -1), at(p, SOFFIT + 0.1), 1.0, 1.5, { side: o, ao: [0.6, 0.5], glow: [0.3, 0.5] });
    }
  }

  // round recital hall: set-back drum under a shallow, open-edged disc
  m.k((b) => {
    b.cylinder(M.shopLow, hx, TERRACE, hz, 21, 3, seg, { top: false });
    b.lathe(M.soffit, [[20.8, TERRACE + 3], [24.6, TERRACE + 3.05]], hx, 0, hz, seg);
    b.lathe(M.fascia, [[24.6, TERRACE + 3.05], [24.7, TERRACE + 3.3]], hx, 0, hz, seg);
    b.lathe(M.metalRoof, [[24.7, TERRACE + 3.3], [16, TERRACE + 3.9], [6, TERRACE + 4.5], [0, TERRACE + 4.6]], hx, 0, hz, seg);
  });
  if (lod === 0) { m.use(M.rail); for (const p of disc(hx, hz, 23.6, 28)) m.beam(at(p, TERRACE), at(p, TERRACE + 3.05), 0.22, 0.22, { sides: 4 }); }

  // rooftop drum with uplit wall
  const { x: dx, z: dz, r: dr } = DRUM;
  m.k((b) => {
    b.cylinder(M.drumWall, dx, TERRACE, dz, dr, 4.2, seg, { top: false });
    b.lathe(M.coping, [[dr, TERRACE + 4.2], [dr, TERRACE + 4.7], [dr - 0.7, TERRACE + 4.7], [dr - 0.7, TERRACE + 4]], dx, 0, dz, seg);
    b.cap(M.drumRoof, disc(dx, dz, dr - 0.7, seg), TERRACE + 4.1);
    if (lod < 2) b.cylinder(M.skylight, dx, TERRACE - 0.2, dz, dr + 2.4, 1.6, seg, { rTop: dr });
  });
  if (lod < 2) { m.box(M.plant, dx + 2, TERRACE + 4, dz - 1, 5, 1.8, 4, -0.5); m.box(M.drumRoof, dx + 11, TERRACE + 4, dz - 4, 2.5, 0.8, 8, -0.5); }

  buildMall(m);

  // forecourt gap between the dome ends
  body(m, near ? F.fanStep : M.shop, M.paving, [[262, -748], [282, -752], [284, -734], [264, -734]], -3, TERRACE - 0.05, 1);

  buildCourt(m);
  if (lod < 2) buildGarden(m);
  else m.k((b) => { for (const B of BEDS) b.cap(M.lawn, bed(B.spine, B.w, 6), TERRACE + BED_H); });
}

/** Raised east block of the podium: two regular rows of four-pane windows under a roof pergola. */
function buildEast(m: Mesh) {
  const [sw, se, ne, nw, iw, is, ws] = EAST, C: P2 = [360, -715];
  const lod = m.lod;
  // blank piers at both corners
  const a = mix2(se, ne, 0.08), b = mix2(se, ne, 0.93);
  const blank: FrontSpec = { ...G.east, rows: 0 };
  front(m, new Wall([se, a], C), -3, EAST_H, blank);
  const east = new Wall([a, b], C);
  front(m, east, -3, EAST_H, G.east);
  const corner = new Wall([b, ne], C);
  front(m, corner, -3, EAST_H, blank);
  front(m, new Wall([sw, se], C), -3, EAST_H, { ...G.east, blank: (i, _r, n) => i === n - 1 }, 46);
  front(m, new Wall([ne, nw], [376, -730]), -3, EAST_H, blank);
  m.use(M.brickUp);
  m.run([nw, iw, is, ws, sw], TERRACE, EAST_H, [373, -715]);
  m.k((k) => k.cap(M.deck, EAST, EAST_H));
  // tall louvre strip beside the north-east corner
  m.use(X.louvre, 0.9, 0.05);
  corner.face(m, 0.3, corner.L - 1.2, 5.6, 14.2, -0.05);
  if (lod === 2) return;
  // grooves along the window heads and sills
  m.use(M.kerb, 0.8);
  for (const W of [east, new Wall([sw, se], C)]) for (const y of [5.8, 8.8, 10.6, 13.6]) W.face(m, 0, W.L, y - 0.05, y + 0.05, -0.02);
  pergola(m, 1);
}

/** Open frame pergola over the east block. */
function pergola(m: Mesh, density: number) {
  const [sw, se, ne] = EAST, y = EAST_H, top = y + 2.4;
  const run = (p: P2, q: P2, inward: P2) => {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), P = (s: number, d: number, h: number) => at(off(mix2(p, q, s / L), inward, d), h);
    m.use(F.pergola);
    if (density === 1) {
      for (const d of [0.6, 4.6]) {
        m.beam(P(0.6, d, top), P(L - 0.6, d, top), 0.35, 0.5);
        const n = Math.round(L / 4.6);
        for (let i = 0; i <= n; i++) { const s = 0.6 + ((L - 1.2) * i) / n; m.beam(P(s, d, y), P(s, d, top), 0.35); }
      }
    }
    const step = density === 1 ? (m.lod ? 2.4 : 1.15) : 1.15;
    for (let s = 0.6 + (density === 1 ? 0 : step / 2); s < L - 0.4; s += step) m.beam(P(s, 0.2, top + 0.35), P(s, 5, top + 0.35), 0.18, 0.3);
  };
  run(se, ne, [-1, -0.05]);
  run(sw, mix2(sw, se, 0.75), [0.08, -1]);
}

/** Raffles Avenue frontage: banded service wing, wedge fin, raised mall storey and lane canopy. */
function mallPlan(n: number) {
  const C = LANE_C;
  const inner = resample(smoothLine(NE_LANE, 3), n);
  const back = resample(smoothLine(MALL.slice(6).reverse(), 3), n);
  const N = normals2(inner, false, C);
  const face = inner.map((p, i) => off(p, N[i], 0.35));
  const outer = resample(smoothLine(LANE_EDGE, 3), n);
  // folded notch in the canopy edge over the loading entrance
  const notch = Math.round(n * 0.86);
  outer[notch] = mix2(outer[notch], inner[notch], 0.16);
  return { C, inner, back, N, face, outer, notch, O: normals2(outer, false, C) };
}
const CAN_IN = 11.1, CAN_OUT = 7.2, CAN_LOW = 5.6;
/** Section of the lane canopy as [share of the span, height]: roof, then the curved soffit back to the wall. */
const ROOF: P2[] = [[0, CAN_IN], [1, CAN_OUT]];
const UNDER: P2[] = [[1, CAN_OUT], [0.99, 6.75], [0.95, 6.2], [0.88, 5.82], [0.76, CAN_LOW], [0.3, 5.8], [0, 6.1]];
const underAt = (t: number) => {
  for (let i = 0; i < UNDER.length - 1; i++) {
    const [a, ya] = UNDER[i], [b, yb] = UNDER[i + 1];
    if (t <= a && t >= b) return ya + ((yb - ya) * (a - t)) / (a - b);
  }
  return CAN_LOW;
};

function buildMall(m: Mesh) {
  const lod = m.lod;
  m.slab(F.wing, M.deck, SERVICE, -3, SERVICE_H, { foot: 0.7 });
  m.slab(F.link, M.deck, LINK, -3, LINK_H, { foot: 0.7 });
  // wedge fin: banded stone toward the lane, dark louvres toward the wing
  const [tip, toMall, toWing] = FIN, fc: P2 = [(tip[0] + toMall[0] + toWing[0]) / 3, (tip[1] + toMall[1] + toWing[1]) / 3];
  m.slab(F.link, M.deck, FIN, -3, FIN_H, { foot: 0.7 });
  m.use(F.finDark, 1, 0.1);
  new Wall([tip, toWing], fc).face(m, 0.9, new Wall([tip, toWing], fc).L, -3, FIN_H - 1.6, -0.04);
  if (lod < 2) {
    m.k((b) => b.extrude(M.coping, offsetRing(SERVICE, 0.1), SERVICE_H - 0.15, SERVICE_H + 0.15));
    // deep planted bed along the wing
    m.slab(X.kerb, X.soil, [WING.P(0.5, 0.2), WING.P(0.5, 3.4), WING.P(21.2, 3.4), WING.P(21.2, -12), WING.P(18.2, -12), WING.P(18.2, 0.2)], -1, 0.35, { glow: 0.15 });
  }

  // raised mall storey
  const n = pick(m, 28, 14, 7);
  const { C, inner, back, face, outer, notch } = mallPlan(n);
  const slab = [...face, ...[...back].reverse()];
  const W = new Wall(face, C);
  front(m, W, -3, 6.2, G.lobby);
  front(m, W, 6.2, MALL_H, G.mall);
  m.use(M.brickUp);
  m.run(back, TERRACE, MALL_H, C, { inset: true });
  m.run([face[0], back[0]], -3, MALL_H, face[n]); m.run([face[n], back[n]], -3, MALL_H, face[0]);
  m.k((b) => b.cap(M.deck, slab, MALL_H));
  if (lod < 2) { m.use(M.coping); W.block(m, 0, W.L, MALL_H - 0.1, MALL_H + 0.15, -0.12, 0.4); }
  // dark loading portal at the head of the lane
  const nb = Math.round(W.L / 6);
  m.use(F.portal);
  W.face(m, W.L - W.L / nb + 0.3, W.L - 0.3, 0, 5.2, -0.05);
  // red mark ahead of the mall lettering
  const sg = mallSign(), s0 = sg.s - 7.4;
  m.use(F.mark, 1, 0.8);
  m.tri(W.P(s0 - 0.9, sg.y + 1.0, -0.5), W.P(s0 + 0.9, sg.y + 0.5, -0.5), W.P(s0 + 0.6, sg.y - 1.3, -0.5), W.out(s0));
  if (lod === 0) {
    // core behind the lobby rooms
    const B = new Wall(back, C);
    m.use(F.plinth, 1, 0);
    B.face(m, 0, B.L, -3, TERRACE);
  }

  // arc canopy over the service lane
  const under = lod === 2 ? [UNDER[0], UNDER[4], UNDER[6]] : UNDER;
  const Q = (i: number, [t, y]: P2): V3 => at(mix2(inner[i], outer[i], t), i === notch && t > 0.9 ? y - 1.6 * (t - 0.9) * 10 : y);
  const span = 60 / n;
  for (let i = 0; i < n; i++) {
    const u0 = i * span, u1 = u0 + span;
    m.use(lod === 2 ? M.metalFlat : F.laneRoof);
    roofQuad(m, [Q(i, ROOF[0]), Q(i + 1, ROOF[0]), Q(i + 1, ROOF[1]), Q(i, ROOF[1])], [u0, 0], [u1, 0], [u1, 14], [u0, 14]);
    m.use(F.laneSoffit);
    const o = norm(sub(at(outer[i], 0), at(inner[i], 0)));
    for (let k = 0; k < under.length - 1; k++) {
      const A = under[k], B = under[k + 1];
      roofQuad(m, [Q(i, A), Q(i + 1, A), Q(i + 1, B), Q(i, B)], [u0, A[0] * 14], [u1, A[0] * 14], [u1, B[0] * 14], [u0, B[0] * 14], add(mul(o, A[1] - B[1]), DN, (A[0] - B[0]) * 12), 1 - 0.04 * k);
    }
  }
  // close both ends
  for (const [i, j] of [[0, 1], [n, n - 1]]) {
    const o = sub(at(outer[i], 0), at(outer[j], 0)), c = Q(i, [0.5, 7.5]), R = [...under, ROOF[0], ROOF[1]];
    m.use(M.fascia);
    for (let k = 0; k < R.length - 1; k++) m.tri(c, Q(i, R[k]), Q(i, R[k + 1]), o);
  }
  if (lod < 2) {
    // stout cream columns with darker collars
    for (const p of laneColumns(n)) {
      const top = underAt(0.72) + 0.1;
      m.use(LANE.post); m.column(at(p, -0.5), at(p, top), 0.5, 0.5, lod ? 6 : 14, lod ? 1 : 3, (t) => 0.85 - 0.25 * t, (t) => 0.1 + 0.4 * t * t);
      if (lod === 0) { m.use(LANE.collar, 0.7, 0.3); m.column(at(p, top - 1.0), at(p, top), 0.53, 0.53, 14, 1, () => 0.7, () => 0.4); m.column(at(p, 2.6), at(p, 2.9), 0.52, 0.52, 14, 1, () => 0.8, () => 0.2); }
    }
    // small rooflights in a row near the wall
    m.use(M.fascia);
    for (let i = 2; i < n - 3; i += lod ? 1 : 2) {
      const R = (f: number, t: number, dy = 0.25) => at(mix2(mix2(inner[i], inner[i + 1], f), mix2(outer[i], outer[i + 1], f), t), CAN_IN + (CAN_OUT - CAN_IN) * t + dy);
      const w = lod ? 0.3 : 0.6;
      m.quad(R(0, 0.2), R(w, 0.2), R(w, 0.3), R(0, 0.3), UP);
      m.quad(R(0, 0.3, -0.1), R(w, 0.3, -0.1), R(w, 0.3), R(0, 0.3), sub(R(0, 1, 0), R(0, 0, 4)));
    }
    // raised walkway with a kerb and hedge beds
    const end = W.L * (1 - 1 / nb);
    m.use(LANE.walk);
    W.flat(m, 0, end, 0.15, -2.8, 0, true, 1, 0.75, 0.15, 0.45);
    m.use(X.kerb, 0.9, 0.15);
    W.face(m, 0, end, -1, 0.15, -2.8);
    W.side(m, 0, -1, 0.15, -2.8, 0, -1); W.side(m, end, -1, 0.15, -2.8, 0, 1);
    for (const t of LANE_PLANTERS) m.slab(X.kerb, lod ? M.shrub : X.soil, lanePlanter(t), 0, 0.4, { glow: 0.3 });
  }
}

/** Columns under the canopy, kept clear of the service-lane path. */
function laneColumns(n: number): P2[] {
  const { inner, outer } = mallPlan(n);
  return [0.16, 0.34, 0.52, 0.7, 0.84].map((f) => { const i = Math.round(f * n); return mix2(inner[i], outer[i], 0.72); });
}

/** Sign on the fascia above the forecourt entrance. */
export function forecourtSign(): { p: P2; heading: number } {
  const W = new Wall(resample(smoothLine(CANOPY_EDGE, 3), 36).map((p) => mix2(p, CANOPY_APEX, 0.07)), CANOPY_APEX), s = W.L * 0.5, n = W.n(s);
  return { p: W.p(s, -0.2), heading: Math.atan2(-n[0], -n[1]) };
}

/** Where the mall sign sits on the curved frontage. */
export function mallSign(): { p: P2; heading: number; y: number; s: number; at: (d: number) => P2 } {
  const { face } = mallPlan(28), W = new Wall(face, LANE_C), s = W.L * 0.42;
  // Sit on the chord across the sign's width so neither end stands off the curve.
  const a = W.p(s - 6, -0.5), b = W.p(s + 6, -0.5), n = W.n(s);
  return { p: mix2(a, b, 0.5), heading: Math.atan2(-n[0], -n[1]), y: 15.3, s, at: (d) => mix2(a, b, 0.5 + d / 12) };
}

/** Open-air courtyard: a flat dining floor ringed by recessed restaurants under louvred awnings. */
function buildCourt(m: Mesh) {
  const { x, z, r } = COURT, lod = m.lod;
  m.k((b) => b.cap(M.paving, disc(x, z, r + 0.5, 24), 0.06));
  if (lod === 2) return;
  const W = new Wall(arc(x, z, r, 122.5, 425, lod ? 14 : 28), [x, z], true), n = Math.round(W.L / 5.2), bw = W.L / n;
  for (let i = 0; i < n; i++) {
    const a = i * bw + 0.6, b = (i + 1) * bw - 0.6;
    for (const y of [3.3, 8.0]) {
      m.use(F.awning, 0.9, 0.3);
      m.quad(W.P(a, y - 0.8, -0.6), W.P(b, y - 0.8, -0.6), W.P(b, y + 0.2, 0), W.P(a, y + 0.2, 0), add(W.out(a), UP));
      m.quad(W.P(a, y - 0.8, -0.6), W.P(b, y - 0.8, -0.6), W.P(b, y + 0.2, 0), W.P(a, y + 0.2, 0), add(mul(W.out(a), -1), DN), 0.6);
    }
    if (lod) continue;
    // balustrade across the middle openings
    m.use(X.steel, 1, 0.3);
    W.rail(m, a, b, 6.4, 0.15, 0.06, 0.06); W.rail(m, a, b, 5.9, 0.15, 0.04, 0.04);
    // long cloth banners on the piers
    if (i > 0) {
      const s = i * bw;
      m.use(i % 3 === 1 ? F.clothPale : F.cloth, 1, 0.3);
      m.quad(W.P(s - 0.25, 3.0, -0.4), W.P(s + 0.25, 3.0, -0.4), W.P(s + 0.4, 7.6, -0.1), W.P(s - 0.4, 7.6, -0.1), W.out(s));
    }
    courtTable(m, W.P((i + 0.5) * bw, 0.06, -3.2), i);
  }
}
function courtTable(m: Mesh, c: V3, i: number) {
  m.use(F.table, 1, 0.4);
  m.beam(add(c, UP, 0.72), add(c, UP, 0.77), 0.9, 0.9, { cap: true });
  m.beam(c, add(c, UP, 0.72), 0.08);
  for (let k = 0; k < 4; k++) {
    const a = k * 1.5708 + hash(i, 3), p = add(c, [Math.cos(a) * 0.85, 0, Math.sin(a) * 0.85]);
    m.beam(add(p, UP, 0.4), add(p, UP, 0.46), 0.42, 0.42, { cap: true });
    m.beam(p, add(p, UP, 0.4), 0.06);
  }
}

function buildGarden(m: Mesh) {
  const near = m.lod === 0, n = near ? 20 : 10;
  for (const B of BEDS) {
    const r = bed(B.spine, B.w, n);
    m.slab(M.kerb, M.lawn, r, TERRACE, TERRACE + BED_H, { foot: 0.6 });
    if (near) m.k((b) => b.extrude(M.kerb, offsetRing(r, 0.15), TERRACE + BED_H - 0.1, TERRACE + BED_H + 0.08, { holes: [r] }));
  }
  // conical skylights
  for (const [x, z] of [[300, -708], [322, -722], [296, -728], [364, -720]]) {
    m.k((b) => b.cylinder(M.skylight, x, TERRACE, z, 1.3, 1.5, 10, { rTop: 0.9 }), { glow: 1.5 });
  }
}

/** Extra podium structure for high (1) and ultra (2). */
export function podiumDetail(m: Mesh, level: number) {
  const n = 28, { inner, outer, notch } = mallPlan(n);
  const P = (i: number, f: number, t: number, y: number) => at(mix2(mix2(inner[i], inner[i + 1], f), mix2(outer[i], outer[i + 1], f), t), y);
  if (level === 1) {
    // standing seams on the lane roof and ribs following the curved soffit
    for (let i = 0; i < n; i++) {
      if (i === notch || i + 1 === notch) continue;
      for (const f of [0, 0.25, 0.5, 0.75]) {
        m.use(F.laneRoof);
        m.rib(P(i, f, 0.03, CAN_IN - 0.12), P(i, f, 0.99, CAN_OUT + 0.05), UP, 0.06, 0.05);
        m.use(F.laneSoffit, 0.8);
        for (let k = 0; k < UNDER.length - 1; k++) {
          const [t0, y0] = UNDER[k], [t1, y1] = UNDER[k + 1], o = norm(sub(at(outer[i], 0), at(inner[i], 0)));
          m.rib(P(i, f, t0, y0), P(i, f, t1, y1), norm(add(mul(o, y0 - y1), DN, (t0 - t1) * 12)), 0.06, 0.05);
        }
      }
    }
    pergola(m, 2);
  } else {
    // downlights in the soffit
    for (let i = 0; i < n; i++) for (const t of [0.25, 0.55]) {
      const p = P(i, 0.5, t, underAt(t));
      m.use(X.lens, 1, 0.7); m.beam(p, add(p, DN, 0.04), 0.3, 0.3, { sides: 8, cap: true });
    }
    // slats in the courtyard awnings and more dining tables
    const { x, z, r } = COURT, W = new Wall(arc(x, z, r, 122.5, 425, 28), [x, z], true), nb = Math.round(W.L / 5.2), bw = W.L / nb;
    for (let i = 0; i < nb; i++) {
      const a = i * bw + 0.6, b = (i + 1) * bw - 0.6;
      m.use(X.bronze, 0.9, 0.2);
      for (const y of [3.3, 8.0]) for (let k = 0; k <= 6; k++) {
        const f = k / 6;
        m.beam(W.P(a, y - 0.8 + f, -0.62 * (1 - f) - 0.02), W.P(b, y - 0.8 + f, -0.62 * (1 - f) - 0.02), 0.05);
      }
      for (let k = 0; k <= 4; k++) { const s = a + ((b - a) * k) / 4; m.beam(W.P(s, 5.4, 0.12), W.P(s, 6.4, 0.12), 0.05); }
      courtTable(m, W.P(i * bw + 0.4, 0.06, -5.6), i + 40);
    }
  }
}
