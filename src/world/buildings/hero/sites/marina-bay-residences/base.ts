import { clipRing, inset, offsetEdges } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { at } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { back, curtain } from './facade';
import { CORE, EDGES, FIN, GLASS, H, LEDGE, M, OUTER, RING, along, beam, column, face, frames, louvres, out, railing, shrub, table, tree, wall, xz } from './kit';
import type { K } from './kit';
import { eatery, front, lobby } from './rooms';

const PLINTH = 0.45, UP = 6, LOBBY = 11.5;
/** Depth of the enclosed foot of the blade, measured in from the NE face. */
const FOOT = 6.5;
const CANOPY: HeroSurface = { mat: 'paint', tint: '#bcc1c6', wear: 0, scale: 4, glow: 0.06, glowColor: '#ffe8cc' };
const SOFFIT: HeroSurface = { mat: 'paint', tint: '#8e949a', wear: 0.05, glow: 0.12, glowColor: '#ffd8a8' };
const WATER: HeroSurface = { mat: 'spandrel', tint: '#3f8fa8', rough: 0.05, glow: 0.6, glowColor: '#58c8e8' };

/** Where edge `i` crosses the back of the blade foot, as a distance along that edge. */
function footCut(f: HeroFrame) {
  const ne = EDGES[3], p = xz(ne, 0, -FOOT), den = f.t[0] * ne.n[0] + f.t[1] * ne.n[1];
  return ((p[0] - f.o[0]) * ne.n[0] + (p[1] - f.o[1]) * ne.n[1]) / den;
}

/** Solid pier filling between openings. */
function pier(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (s1 - s0 < 0.05) return;
  const m = k.m;
  if (k.lod) { m.use(M.alu).box(f, s0, y0, d - 1, s1, y1, d + back(k), 13); return; }
  m.use(M.dark).box(f, s0, y0, d - 1, s1, y1, d - 0.04, 13);
  m.use(M.alu);
  const n = Math.max(1, Math.round((s1 - s0) / 1.5)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) for (let y = y0; y < y1 - 0.1; y += 1.5) m.box(f, s0 + i * w + 0.015, y + 0.015, d - 0.04, s0 + (i + 1) * w - 0.015, Math.min(y1, y + 1.5) - 0.015, d, 1);
}

/** Framed louvre screen with deep blades and a few lit boxes punched through. */
function screen(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, boxes: number[] = []) {
  const m = k.m, o = back(k), t = 0.5;
  m.use(M.alu);
  m.box(f, s0, y1 - t, d - 0.8, s1, y1, d + 0.3 + o, 61);
  m.box(f, s0, y0, d - 0.8, s1, y0 + t, d + 0.3 + o, 61);
  m.box(f, s0, y0 + t, d - 0.8, s0 + t, y1 - t, d + 0.3 + o, 13);
  m.box(f, s1 - t, y0 + t, d - 0.8, s1, y1 - t, d + 0.3 + o, 13);
  louvres(k, f, s0 + t, s1 - t, y0 + t, y1 - t, d, 0.45, 0.35);
  if (!k.lod) { m.use(M.alu); for (let s = s0 + 3; s < s1 - 1.5; s += 3) m.box(f, s - 0.06, y0 + t, d - 0.5, s + 0.06, y1 - t, d + 0.12, FIN); }
  boxes.forEach((s, i) => {
    const a = y0 + 2 + (i % 2) * 1.2, b = a + 2.6, e = d + 0.5 + o;
    m.use(M.alu).box(f, s - 0.2, a - 0.2, d - 0.6, s + 3.8, b + 0.2, e, 60);
    m.pane(f, s - 0.2, a - 0.2, s + 3.8, b + 0.2, e, { room: 'lobby', tint: '#5d7590', lit: 0.8, kelvin: 3000, reflect: 0.4, seed: 90 + i + Math.round(s), bars: [3, 1], frameColor: '#8a929a' });
  });
}

/** Sloping drop-off canopy on slim columns. */
function canopy(k: K, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, ya: number, yb: number) {
  const m = k.m, th = 0.5, P = (s: number, d: number, dy = 0): Vec3 => at(f, s, ya + ((yb - ya) * (s - s0)) / (s1 - s0) + dy, d);
  m.use(CANOPY);
  face(m, [P(s0, d0), P(s1, d0), P(s1, d1), P(s0, d1)], [0, -1, 0]);
  face(m, [P(s0, d0, th), P(s1, d0, th), P(s1, d1, th), P(s0, d1, th)], [0, 1, 0]);
  face(m, [P(s0, d1), P(s1, d1), P(s1, d1, th), P(s0, d1, th)], out(f));
  face(m, [P(s0, d0), P(s0, d1), P(s0, d1, th), P(s0, d0, th)], along(f, -1));
  face(m, [P(s1, d0), P(s1, d1), P(s1, d1, th), P(s1, d0, th)], along(f));
  const n = 5;
  for (let i = 0; i < n; i++) {
    const s = s0 + 1.5 + (i * (s1 - s0 - 3)) / (n - 1), p = P(s, d1 - 1);
    m.use(M.column); column(k, p[0], p[2], 0.28, k.g, p[1] + 0.1, 12);
    if (k.lod < 2) { m.use(M.graniteDark).cyl(p[0], p[2], 0.36, k.g, k.g + 0.5, k.lod ? 6 : 12); }
  }
  if (k.lod) return;
  m.use(M.lamp);
  for (let s = s0 + 1; s < s1 - 0.5; s += 2) for (const d of [d0 + 1.5, d1 - 2.2]) face(m, [P(s, d, -0.02), P(s + 0.3, d, -0.02), P(s + 0.3, d + 0.3, -0.02), P(s, d + 0.3, -0.02)], [0, -1, 0]);
  m.use(M.aluGrey);
  for (let s = s0 + 2; s < s1; s += 2) face(m, [P(s, d0, -0.01), P(s + 0.03, d0, -0.01), P(s + 0.03, d1, -0.01), P(s, d1, -0.01)], [0, -1, 0]);
}

function planter(k: K, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, y: number, h = 0.6) {
  const m = k.m;
  m.use(M.granite).box(f, s0, y, d0, s1, y + h, d1, 31);
  if (k.lod === 2) { m.use(M.leaf).box(f, s0 + 0.1, y + h, d0 + 0.1, s1 - 0.1, y + h + 0.5, d1 - 0.1, 31); return; }
  m.use('soil').box(f, s0 + 0.1, y + h, d0 + 0.1, s1 - 0.1, y + h + 0.02, d1 - 0.1, 16);
  const n = Math.max(1, Math.round((s1 - s0) / 1.3));
  for (let i = 0; i < n; i++) { const c = xz(f, s0 + ((i + 0.5) * (s1 - s0)) / n, (d0 + d1) / 2); shrub(k, c[0], y + h, c[1], Math.min(0.9, (d1 - d0) * 0.6)); }
}

/** South entrance: steps, ramp, canopy and lobby. */
function entrance(k: K) {
  const m = k.m, g = k.g, f = OUTER[1], L = f.len, d = -3.5, y0 = g + PLINTH, y1 = g + LOBBY, s0 = 2, s1 = L - 3;
  pier(k, f, 0.3, s0, g, g + H.deck, d + 0.6); pier(k, f, s1, L - 1.2, g, g + H.deck, d + 0.6);
  m.use(M.alu).box(f, 0.3, y1, d, L - 1.2, g + H.deck, d + 0.6 + back(k), 61);
  m.use(M.alu).box(f, s0, y0, d - 0.2, s0 + 0.01, y1, d + 0.6, 8); m.box(f, s1 - 0.01, y0, d - 0.2, s1, y1, d + 0.6, 4);
  m.box(f, s0, y1, d, s1, y1 + 0.1, d + 0.6, 32);
  // Landing, steps and ramp.
  const land = -1.2, a = 6, b = L - 9;
  m.use(M.paving).box(f, 0, g - 0.3, d, L, y0, land, 16);
  m.use(M.granite).box(f, 0, g - 0.3, d, L, y0, land, 13);
  for (let i = 0; i < 2; i++) m.use(M.granite).box(f, a, g - 0.3, land, b, y0 - (i + 1) * 0.15, land + (i + 1) * 0.45, 29);
  const P = (s: number, y: number, e: number) => at(f, s, y, e);
  face(m.use(M.paving), [P(b, y0, land), P(L - 1, g + 0.16, land), P(L - 1, g + 0.16, land + 1.6), P(b, y0, land + 1.6)], [0, 1, 0]);
  face(m.use(M.granite), [P(b, g, land + 1.6), P(L - 1, g, land + 1.6), P(L - 1, g + 0.16, land + 1.6), P(b, y0, land + 1.6)], out(f));
  m.box(f, b, g, land, b + 0.1, y0, land + 1.6, 4);
  if (!k.lod) {
    m.use(M.steel);
    beam(m, P(b, y0 + 0.95, land + 1.55), P(L - 1, g + 1.1, land + 1.55), 0.05);
    for (let i = 0; i <= 4; i++) { const t = i / 4, s = b + (L - 1 - b) * t, y = y0 + (g + 0.16 - y0) * t; m.box(f, s - 0.025, y, land + 1.52, s + 0.025, y + 0.95, land + 1.58, 15); }
  }
  canopy(k, f, 1, L - 1, d, 3.6, g + 8.6, g + 6.4);
  planter(k, f, 0.5, a - 0.5, land, land + 1.8, g, 1);
  m.sign(f, 0.9, g + 0.55, a - 0.9, g + 0.9, land + 1.83, { text: 'MARINA BAY RESIDENCES', color: '#f0e6d0', glow: 1.2, font: 'serif', weight: 600 });
  const mid = (s0 + s1) / 2;
  if (front(k, f, s0, s1, y0, y1, d, 'lobby', 3200, [mid - 1.8, mid + 1.8], 3)) {
    m.use(M.alu);
    for (const y of [y0 + 5.8, y0 + 8.6]) m.box(f, s0, y, d - 0.06, s1, y + 0.1, d + 0.08, 51);
    lobby(k, f, s0, s1, y0, y1, d, d - 14);
    for (const s of [8, L - 8]) m.light({ pos: P(s, g + 6, 1.5), color: '#ffdcb0', intensity: 1.2, range: 14, live: true });
  }
}

/** A ground-floor eatery under a louvre screen. */
function shopfront(k: K, f: HeroFrame, s0: number, s1: number, a: number, b: number, name: string, seed: number, wallC: string, seat: string, boxes: number[]) {
  const m = k.m, g = k.g, d = -1.6, y0 = g + 0.16, y1 = g + H.ground;
  pier(k, f, s0, a, g, g + UP, d + 0.6); pier(k, f, b, s1, g, g + UP, d + 0.6);
  m.use(M.alu).box(f, s0, y1, d, s1, g + UP, d + 0.6 + back(k), 49);
  m.use(M.alu).box(f, a, y0, d - 0.2, a + 0.01, y1, d + 0.6, 8); m.box(f, b - 0.01, y0, d - 0.2, b, y1, d + 0.6, 4);
  screen(k, f, s0, s1, g + UP, g + H.deck, -0.6, boxes);
  // Awning.
  m.use(CANOPY).box(f, a, y0 + 3.2, d, b, y0 + 3.4, 1.2, 61);
  if (!k.lod) for (let s = a + 1; s < b - 0.5; s += 2.5) m.use(M.lamp).box(f, s, y0 + 3.18, -0.2, s + 0.8, y0 + 3.2, -0.05, 32);
  const c = (a + b) / 2;
  m.use(M.dark).box(f, c - 3, y0 + 4.1, d, c + 3, y0 + 5.2, d + 0.25, 61);
  m.sign(f, c - 2.8, y0 + 4.25, c + 2.8, y0 + 5.05, d + 0.28, { text: name, color: '#f4ead8', glow: 1.4, font: 'sans', weight: 600 });
  if (front(k, f, a, b, y0, y1, d, 'restaurant', 2900, [c], seed)) eatery(k, f, a, b, y0, y1, d, d - 8, seed, wallC, seat);
}

/** Enclosed foot of the glass blade. */
function foot(k: K) {
  const m = k.m, g = k.g, ne = EDGES[3], se = EDGES[2], nw = EDGES[4];
  const c2 = footCut(se), c4 = footCut(nw), y0 = g + 0.16, yb = g + H.soffit - 4 * H.floor;
  curtain(k, ne, 'e0', 0, ne.len, -4, 0, 0, 'slots');
  curtain(k, se, 'e1', c2, se.len, -4, 0, 0, 'blind');
  curtain(k, nw, 'e2', 0, c4, -4, 0, 0, 'blind');
  // Ground storey: a cafe behind the same grid.
  const d = -0.5, a = 1.5, b = ne.len - 4.5;
  pier(k, ne, 0, a, g, yb, 0); pier(k, ne, b, ne.len, g, yb, 0);
  pier(k, se, c2, se.len, g, yb, 0); pier(k, nw, 0, c4, g, yb, 0);
  m.use(M.alu).box(ne, a, y0 + 5, d, b, yb, back(k), 49);
  m.box(ne, a, y0, d, a + 0.01, y0 + 5, 0, 8); m.box(ne, b - 0.01, y0, d, b, y0 + 5, 0, 4);
  if (front(k, ne, a, b, y0, y0 + 5, d, 'cafe', 3200, [(a + b) / 2], 8)) eatery(k, ne, a, b, y0, y0 + 5, d, -FOOT + 0.3, 8, '#b8b0a2', '#5a6a70');
  // Back of the foot above the deck.
  m.use(M.aluDark).prism(clipRing(inset(CORE, 0.7), ...xz(ne, 0, -FOOT), ne.n[0], ne.n[1]), yb, g + H.soffit, false);
  const p = xz(se, c2, 0), q = xz(nw, c4, 0), bf = frames([p, q])[0];
  m.use(M.aluDark).rect(bf, 0, g, bf.len, g + H.soffit, 0);
}

/** Level 7 deck under the tower. */
function deck(k: K) {
  const m = k.m, g = k.g, y = g + H.deck, top = g + H.soffit, ne = EDGES[3], cut = xz(ne, 0, -FOOT);
  const body = clipRing(inset(RING, 0.3), cut[0], cut[1], -ne.n[0], -ne.n[1]);
  m.use(M.paving).cap(body, y);
  m.use(SOFFIT).cap(inset(CORE, 0.05), top, true);
  // Fascia closing the edge of the deck slab.
  m.use(M.alu);
  for (const f of frames(body)) m.box(f, 0, y - 0.4, -0.3, f.len, y, 0.05, 17);
  // Core with the function room.
  const core = clipRing(offsetEdges(CORE, [7, 6, 6, 0, 6, 6]), cut[0], cut[1], -ne.n[0], -ne.n[1]);
  frames(core).forEach((f, i) => {
    m.pane(f, 0, y, f.len, top, 0, { room: 'meeting', tint: GLASS, lit: 0.5, kelvin: 3000, reflect: 0.8, cell: [6, 7], litShare: 0.8, seed: 60 + i, bars: [4, 2], frameColor: '#8a929a' });
    if (!k.lod) { m.use(M.alu); for (let s = 0; s < f.len; s += 1.5) m.box(f, s - 0.04, y, 0, s + 0.04, top, 0.12, FIN); m.box(f, 0, y + 3.4, 0, f.len, y + 3.5, 0.1, LEDGE); }
  });
  // Columns.
  const cols: [Vec2, HeroFrame][] = [];
  for (const [i, n] of [[0, 3], [1, 3], [2, 2], [4, 2], [5, 3]]) {
    const f = EDGES[i], a = i === 4 ? footCut(f) + 2 : 2, b = i === 2 ? footCut(f) - 3 : f.len - (i === 0 ? 2 : 4);
    for (let j = 0; j < n; j++) cols.push([xz(f, a + ((b - a) * j) / (n - 1), -1.2), f]);
  }
  cols.forEach(([c, f], i) => {
    m.use(M.column); column(k, c[0], c[1], 0.7, y, top, 18);
    if (k.lod < 2) m.use(M.aluDark).cyl(c[0], c[1], 0.8, y, y + 0.25, k.lod ? 8 : 18);
    if (!k.lod && i % 2 === 0) m.light({ pos: [c[0] + f.n[0] * 1.3, y + 0.8, c[1] + f.n[1] * 1.3], color: '#ffcf98', intensity: 1.5, range: 9 });
  });
  // Edge railing, planters, pool.
  const edge = inset(RING, 0.6), rail: Vec2[] = [xz(EDGES[4], footCut(EDGES[4]), 0.5), edge[5], edge[0], edge[1], edge[2], xz(EDGES[2], footCut(EDGES[2]), 0.5)];
  railing(k, rail, y, 1.2);
  if (k.lod === 2) wall(m.use(M.aluGrey), rail, y, y + 1, 1);
  const w = EDGES[0];
  m.use(M.timber).box(w, 3, y, -5.8, w.len - 3, y + 0.1, -2.2, 31);
  m.use(WATER).box(w, 6, y + 0.1, -5.2, w.len - 6, y + 0.14, -2.8, 16);
  for (const i of [1, 5]) { const f = EDGES[i]; planter(k, f, 5, 10, -0.3, 0.4, y, 0.5); planter(k, f, 14, 18, -0.3, 0.4, y, 0.5); }
  if (k.lod < 2) for (const s of [4, w.len - 4]) { const c = xz(w, s, -4); tree(k, c[0], y, c[1], 5); }
  if (k.lod) return;
  for (const i of [1, 2, 4, 5]) {
    const f = EDGES[i], a = i === 4 ? footCut(f) + 1 : 3, b = i === 2 ? footCut(f) - 1 : f.len - 2;
    for (let s = a; s < b; s += 3) for (const d of [-0.4, -3.6]) m.use(M.lamp).box(f, s, top - 0.03, d, s + 0.35, top, d + 0.35, 32);
    for (let s = a + 4; s < b - 2; s += 9) { const c = xz(f, s, -3.8); table(k, c[0], y, c[1], 3); }
  }
}

export function base(k: K) {
  const m = k.m, g = k.g, ne = EDGES[3], cut = xz(ne, 0, -FOOT);
  // Paved apron.
  m.use(M.paving).prism(inset(RING, -1), g - 0.5, g + 0.16);
  m.use(M.alu).cap(clipRing(inset(RING, 0.3), cut[0], cut[1], -ne.n[0], -ne.n[1]), g + H.deck - 0.4, true);
  entrance(k);
  const [, , se, , nw, nnw] = OUTER, sw = OUTER[0];
  const c2 = footCut(se), c4 = footCut(nw);
  shopfront(k, se, 0, c2, 4, c2 - 1.5, 'BUSHIDO', 21, '#a89880', '#7a3a2c', [3, 11]);
  shopfront(k, nw, c4, nw.len, c4 + 1.2, nw.len - 3.2, "HARRY'S", 22, '#8c7a66', '#3a4a5a', [c4 + 5]);
  // North-west and south-west: louvres over a service storey with a side entrance.
  for (const f of [nnw, sw]) {
    const L = f === sw ? f.len - 3 : f.len, d = -1.6;
    screen(k, f, 0, L, g + UP, g + H.deck, -0.6, f === nnw ? [8] : []);
    pier(k, f, 0, 8, g, g + UP, d + 0.6); pier(k, f, 16, L, g, g + UP, d + 0.6);
    m.use(M.alu).box(f, 0, g + H.ground, d, L, g + UP, d + 0.6 + back(k), 49);
    m.box(f, 8, g, d - 1.2, 8.01, g + H.ground, d + 0.6, 8); m.box(f, 15.99, g, d - 1.2, 16, g + H.ground, d + 0.6, 4);
    m.pane(f, 8, g + 0.16, 16, g + H.ground, d - 0.3, { room: 'lobby', tint: '#5d7590', lit: 0.7, kelvin: 3500, reflect: 0.4, seed: Math.round(L), bars: [4, 2], frameColor: '#8a929a' });
    if (!k.lod) { m.use(M.alu); for (let s = 8; s <= 16; s += 2) m.box(f, s - 0.05, g, d - 0.3, s + 0.05, g + H.ground, d - 0.15, FIN); }
  }
  // Close the gaps between neighbouring setbacks and behind the screens.
  const hide = clipRing(offsetEdges(RING, [2.6, 4.4, 2.4, 0, 2.4, 2.6]), cut[0], cut[1], -ne.n[0], -ne.n[1]);
  frames(hide).forEach((f) => {
    const near = (e: HeroFrame) => f.n[0] * e.n[0] + f.n[1] * e.n[1] > 0.99;
    const lo = near(OUTER[1]) ? g + LOBBY : near(se) || near(nw) ? g + UP : g;
    m.use(M.aluDark).rect(f, -0.3, lo, f.len + 0.3, g + H.deck - 0.1, 0);
  });
  m.use(M.alu);
  m.box(OUTER[1], 0.25, g, -5, 1.95, g + H.deck - 0.1, -2.95, 15);
  for (const [i, dep] of [[2, 4.6], [5, 2.8], [0, 2.8]]) {
    const f = OUTER[i], p = OUTER[(i + 5) % 6];
    m.box(f, 0.9, g, -dep, 1.9, g + H.deck - 0.1, -1.05, 15);
    m.box(p, p.len - 1.9, g, -dep, p.len - 0.9, g + H.deck - 0.1, -1.05, 15);
  }
  foot(k);
  deck(k);
}
