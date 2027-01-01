// Mandarin Oriental: pool terrace and garden on the east deck, green roof and the entrance forecourt.
import { Rng, inset, orient, pointInPoly } from '../../../buildings/core/geom';
import { BACK, FRONT, LEFT, RIGHT, S, SIDES, TOPF, at, frame, local, xz, type C3, type Frame, type Kit, type V2 } from './kit';
import { EAST_Y, M_BOX, M_CORE, M_DECK, M_ROOFBOX, TERRACE, WING_A, WING_B, WING_ROOF, WING_Y } from './plan';
import { SIGN } from './signs';

const WHITE: C3 = [0.74, 0.72, 0.68], GREEN: C3 = [0.115, 0.19, 0.14], CANVAS: C3 = [0.72, 0.7, 0.66], PAVE: C3 = [0.5, 0.45, 0.38];
const SALMON: C3 = [0.66, 0.27, 0.16], TURF: C3 = [0.13, 0.19, 0.08], BEIGE: C3 = [0.6, 0.5, 0.36], LEAF: C3 = [0.06, 0.11, 0.035];
const WARM: C3 = [1.1, 0.82, 0.5], WATER: C3 = [0.03, 0.11, 0.19], DARK: C3 = [0.08, 0.08, 0.08];
/** The host material's green cladding. */
const CLAD = 1;

/** Glazed pavilion under a hipped canvas roof. */
function pavilion(k: Kit, f: Frame, s0: number, d0: number, s1: number, d1: number, y: number, h: number, rise: number, roof: C3, flatTop = 0, light = 0.7) {
  const o = 1.2;
  k.use(S.glaze, WARM, 3, h, light, 0.8).box(f, s0 + o, y, d0 + o, s1 - o, y + h, d1 - o, SIDES);
  k.use(S.soffit, [0.5, 0.42, 0.32], 0.8).flat(f, s0, d0, s1, d1, y + h, undefined, true);
  k.matte(WHITE, 1, 0.08).box(f, s0, y + h, d0, s1, y + h + 0.5, d1, SIDES);
  k.use(S.cloth, roof, 0.08).hip(f, s0, d0, s1, d1, y + h + 0.5, rise, flatTop);
  if (k.near) {
    k.matte(DARK, 1, 0.1);
    const n = Math.max(1, Math.round((s1 - s0) / 6));
    for (let i = 0; i <= n; i++) { const s = s0 + 0.5 + ((s1 - s0 - 1) * i) / n; k.box(f, s - 0.12, y, d1 - 0.6, s + 0.12, y + h, d1 - 0.36, SIDES); }
  }
}

export function pool(k: Kit, f: Frame, s0: number, d0: number, s1: number, d1: number, y: number) {
  k.use(S.pool, WATER, s1 - s0, d1 - d0).flat(f, s0, d0, s1, d1, y + 0.12);
  k.matte([0.78, 0.76, 0.7], 1, 0.25);
  const c = 0.6, t = y + 0.25;
  k.box(f, s0 - c, y, d1, s1 + c, t, d1 + c); k.box(f, s0 - c, y, d0 - c, s1 + c, t, d0);
  k.box(f, s0 - c, y, d0, s0, t, d1); k.box(f, s1, y, d0, s1 + c, t, d1);
}

export function loungers(k: Kit, f: Frame, s0: number, s1: number, d: number, y: number, step = 1.8) {
  if (k.far) return;
  k.use(S.cloth, [0.8, 0.78, 0.72], 0.1);
  if (!k.near) { k.box(f, s0, y, d, s1, y + 0.4, d + 2, FRONT | TOPF); return; }
  for (let s = s0; s + 0.8 <= s1; s += step) { k.box(f, s, y, d, s + 0.8, y + 0.4, d + 2); k.box(f, s, y + 0.4, d + 1.5, s + 0.8, y + 0.8, d + 2); }
}

export function cabana(k: Kit, f: Frame, s: number, d: number, y: number) {
  pavilion(k, f, s - 2.6, d - 2.6, s + 2.6, d + 2.6, y, 2.6, 1.5, CANVAS, 0, 0.8);
}

function terrace(k: Kit) {
  const f = WING_B, y = EAST_Y + 0.2, rng = new Rng(31);
  const ring = TERRACE.map(([s, d]) => xz(f, s, d));
  k.use(S.deck, PAVE, 0.35, 1.2).cap(ring, y);
  k.matte(WHITE).walls(ring, EAST_Y - 0.1, y);

  // Garden strip along the outer edge of the terrace.
  k.use(S.leaf, LEAF, 0.06);
  const hedge: V2[] = [[7.4, 30], [7.6, 43.6], [30, 45.6], [56, 43.6], [73.2, 39.6], [73.1, 34], [56, 38], [30, 40], [12, 38.5], [12, 30]];
  const hr = hedge.map(([s, d]) => xz(f, s, d));
  k.walls(hr, y, y + 1.1, false, 0.6); k.cap(hr, y + 1.1);

  // Buildings against the hotel, south to north.
  pavilion(k, f, 7, 1.5, 18, 12, y, 3.4, 2.8, CANVAS);
  // Long restaurant pavilion around a dark court.
  pavilion(k, f, 20, 1.2, 48, 14, y, 3.6, 2.2, [0.66, 0.64, 0.6], 0.55, 0.9);
  k.matte([0.1, 0.1, 0.1], 0.6).flat(f, 25, 5.6, 43, 9.6, y + 3.6 + 0.5 + 2.2 + 0.06);
  // Salmon block with a green roof, then the beige annex.
  k.matte(SALMON, 1, 0.12).box(f, 48.5, y, 1, 62, y + 7.5, 15, SIDES, 0.75);
  k.use(S.leaf, TURF, 0.03).flat(f, 48.5, 1, 62, 15, y + 7.5);
  k.use(S.glaze, WARM, 3, 3, 0.8, 0.8).rect(f, 49.5, y, 61, y + 3, 15.08);
  k.matte(SALMON, 1, 0.12).box(f, 52, y + 7.5, 1, 58, y + 10, 5);
  k.matte([0.07, 0.07, 0.07], 1, 0.3).rect(f, 52.6, y + 8.1, 57.4, y + 9.5, 5.06);
  if (!k.far) k.use(S.cloth, [0.7, 0.68, 0.64], 0.2).quad(at(f, 49, y + 3.1, 18), at(f, 61.5, y + 3.1, 18), at(f, 61.5, y + 4, 15), at(f, 49, y + 4, 15), null, [0, 1, 0]);
  k.matte(BEIGE, 1, 0.1).box(f, 62, y, 2, 72, y + 4.5, 17, SIDES, 0.75);
  k.use(S.seam, [0.62, 0.56, 0.46], 1.2, 0, 0).sweep(f, 61.6, 72.4, [[17.6, y + 4.3], [9.5, y + 7], [1.6, y + 5]], [9.5, y + 4.3], true);

  // Pool, loungers and parasols.
  pool(k, f, 16, 19, 44, 30, y);
  loungers(k, f, 18, 42, 31.5, y);
  if (!k.far) {
    for (let s = 19; s < 43; s += k.near ? 4.5 : 9) { const [x, z] = xz(f, s, 34.6); k.umbrella(x, y, z); }
    for (const [s, d] of [[47, 22], [51, 26], [47, 29], [52, 32], [12, 20], [12, 26]]) { const [x, z] = xz(f, s, d); k.umbrella(x, y, z, 1.7); }
    loungers(k, f, 45.5, 54, 23.5, y, 2.2);
  }
  cabana(k, f, 60, 26, y); cabana(k, f, 68, 27, y); cabana(k, f, 48, 38, y);

  // Dense planting around the terrace and over the rest of the deck.
  const edge = (s: number) => 89.5 - ((s - 13.9) * 36.6) / 61.3;
  const inner = (s: number) => (s < 30 ? 44 + ((s - 7) * 2) / 23 : s < 56 ? 46 - ((s - 30) * 2) / 26 : 44 - ((s - 56) * 4) / 17.6);
  const garden: V2[] = [[7.3, 43.5], [30, 45.5], [56, 43.5], [73.4, 39.6], [74.4, 52.4], [13.9, 88.6], [7.3, 83]];
  k.use(S.leaf, [0.07, 0.1, 0.04], 0.03).cap(garden.map(([s, d]) => xz(f, s, d)), EAST_Y + 0.12);
  const palms: V2[] = [[15, 16], [45, 17.5], [56, 21], [64, 21], [70, 33], [10, 36], [52, 39], [9.5, 32], [55, 34], [14, 40]];
  palms.forEach(([s, d], i) => { const [x, z] = xz(f, s, d); k.palm(x, y, z, rng.range(11, 15), i + 1); });
  // Ring of trees along the outer edge.
  for (let i = 0; i < 10; i++) {
    const s = 11 + (59 * (i + rng.range(0.2, 0.8))) / 10, [x, z] = xz(f, s, inner(s) + rng.range(0, 3));
    // low planting in front of the pool keeps it in view
    if (s > 16 && s < 50) k.grow(i % 2 ? 'frangipani' : 'bucida', x, y, z, rng.range(4.5, 6));
    else k.tree(x, y, z, rng.range(8, 10), rng.range(8, 9), i);
  }
  for (let i = 0; i < 18; i++) {
    const s = 12 + 56 * ((i * 0.618) % 1), d0 = inner(s) + 9, d1 = Math.min(edge(Math.max(s, 14)), 86) - 5;
    if (d1 < d0) continue;
    const t = rng.next(), [x, z] = xz(f, s, d0 + (d1 - d0) * t);
    k.tree(x, EAST_Y, z, 7 + 4 * t + rng.range(0, 1.5), rng.range(8, 11), i + 3);
  }
  for (const [s, d] of [[4, 6], [4, 14], [8.5, 22]]) { const [x, z] = xz(f, s, d); k.grow('frangipani', x, y, z, 6); }
  if (!k.far) {
    // planters along the foot of the hotel
    for (const [a, b] of [[2, 6.5], [18.2, 19.8]]) k.use(S.leaf, LEAF, 0.08).box(f, a, y, 2, b, y + 1.4, 11);
  }
}

/** The same terrace laid over the roof of square-7's east wing, carried back to the hotel across the gap. */
function raised(k: Kit) {
  const f = WING_B, y0 = WING_Y, y = y0 + 0.2, rng = new Rng(31);
  const W = (s: number, d: number) => xz(f, s, d), ringOf = (r: V2[]) => r.map(([s, d]) => W(s, d));
  const roofL = WING_ROOF.map(([x, z]) => local(f, x, z));
  const a = roofL[0], b = roofL[7];

  // White infill between the hotel and the wing.
  const gap = ringOf([[a[0], -0.5], a, [a[0] + 1, a[1] + 1], [b[0] - 1, b[1] + 1], b, [b[0], -0.5]]);
  k.matte(WHITE, 1, 0.06).walls(gap, 9.8, y0, false, 0.8);
  if (!k.far) {
    const south = frame(W(a[0], 0), W(...a)), north = frame(W(...b), W(b[0], 0));
    for (const g of [south, north]) {
      k.use(S.glaze, WARM, 3, 3, 0.5, 0.8).rect(g, 1.5, 12.5, g.len - 1.5, 15.5, 0.06);
      k.matte(WHITE, 1, 0.08).box(g, 0, y0 - 0.3, -0.3, g.len, y0 + 0.9, 0.3, FRONT | BACK | TOPF);
    }
  }

  // Planted ground over the whole roof, inside the hedge along its outer edges.
  const outer = orient(WING_ROOF) as V2[];
  k.use(S.leaf, [0.07, 0.1, 0.04], 0.03).cap(inset(outer, 0.5) as V2[], y0 + 0.08);
  k.cap(gap, y0 + 0.08);

  // Paved terrace.
  const terr: V2[] = [[2.2, 0.4], [2.2, 12.4], [8.6, 42.6], [10, 47], [30, 49], [50, 47], [63.5, 42], [64.8, 20], [68, 12.4], [68, 0.4]];
  const tr = ringOf(terr);
  k.use(S.deck, PAVE, 0.2, 1.2).cap(tr, y);
  k.matte(WHITE).walls(tr, y0 - 0.05, y);

  // Garden strip along the outer edge of the paving.
  const hedge: V2[] = [[9, 34], [10.4, 42.4], [11.6, 46.6], [30, 48.6], [50, 46.6], [63.1, 41.7], [63.4, 36], [50, 41.5], [30, 43.5], [15, 42], [13.5, 34]];
  const hr = ringOf(hedge);
  k.use(S.leaf, LEAF, 0.05).walls(hr, y, y + 1.1, false, 0.6); k.cap(hr, y + 1.1);

  // Buildings against the hotel, south to north.
  pavilion(k, f, 7, 1.5, 18, 12.5, y, 3.4, 3, CANVAS);
  pavilion(k, f, 19.5, 1.2, 45, 15, y, 3.6, 2.4, [0.66, 0.64, 0.6], 0.55, 0.8);
  k.matte([0.1, 0.1, 0.1], 0.6).flat(f, 24.5, 6.2, 40, 10, y + 3.6 + 0.5 + 2.4 + 0.06);
  // Salmon block with a green roof, then the beige annex.
  k.matte(SALMON, 1, 0.1).box(f, 45.5, y, 1, 58, y + 7.5, 16, SIDES, 0.75);
  k.use(S.leaf, TURF, 0.03).flat(f, 45.5, 1, 58, 16, y + 7.5);
  k.use(S.glaze, WARM, 3, 3, 0.7, 0.8).rect(f, 46.5, y, 57, y + 3, 16.08);
  k.matte(SALMON, 1, 0.1).box(f, 49, y + 7.5, 1, 55, y + 10, 5);
  k.matte([0.07, 0.07, 0.07], 1, 0.3).rect(f, 49.6, y + 8.1, 54.4, y + 9.5, 5.06);
  if (!k.far) k.use(S.cloth, [0.7, 0.68, 0.64], 0.2).quad(at(f, 46, y + 3.1, 19), at(f, 57.5, y + 3.1, 19), at(f, 57.5, y + 4, 16), at(f, 46, y + 4, 16), null, [0, 1, 0]);
  k.matte(BEIGE, 1, 0.08).box(f, 58, y, 2, 65, y + 4.5, 18, SIDES, 0.75);
  k.use(S.seam, [0.62, 0.56, 0.46], 1.2, 0, 0).sweep(f, 57.8, 65.4, [[18.6, y + 4.3], [10, y + 7], [1.6, y + 5]], [10, y + 4.3], true);

  // Pool, loungers and parasols.
  pool(k, f, 16, 20, 46, 33, y);
  loungers(k, f, 18, 44, 34.5, y);
  if (!k.far) {
    for (let s = 19; s < 45; s += k.near ? 4.5 : 6.5) { const [x, z] = W(s, 37.8); k.umbrella(x, y, z); }
    for (const [s, d] of [[49.5, 23], [53, 27.5], [49.5, 32], [53.5, 35.5], [11.5, 24], [12.5, 30]]) { const [x, z] = W(s, d); k.umbrella(x, y, z, 1.7); }
  }
  cabana(k, f, 60, 25, y); cabana(k, f, 60, 33, y);

  // Pale walk and sitting court through the garden beyond.
  const walk: V2[] = [[15, 46], [19, 46.5], [18.5, 56], [24, 61], [23, 68], [17, 70], [12, 65], [12, 60], [15, 56]];
  k.use(S.deck, PAVE, 0.08, 1.2).cap(ringOf(walk), y0 + 0.16);
  if (!k.far) {
    for (const [s, d] of [[15, 62], [20.5, 62.5], [18, 66.5]]) { const [x, z] = W(s, d); k.umbrella(x, y0 + 0.1, z, 1.6); }
    for (const [p, q] of [[2.4, 6.5], [18.1, 19.4]]) k.use(S.leaf, LEAF, 0.08).box(f, p, y, 2, q, y + 1.4, 11);
  }
  cabana(k, f, 36, 56, y0 + 0.1);

  const palms: V2[] = [[14, 16.5], [47.5, 19.5], [55.5, 21], [63, 39], [12, 39], [51, 43], [26, 46], [10.5, 52], [27, 58], [27, 72], [9, 62]];
  palms.forEach(([s, d], i) => { const [x, z] = W(s, d); k.palm(x, y, z, rng.range(11, 15), i + 1); });

  // Trees fill the far side of the garden; the near side stays low so the pool shows from the bay.
  const room = (inset(outer, 4.5) as V2[]), put: V2[] = [];
  const edge = (s: number) => (s < 30 ? 47 + ((s - 10) * 2) / 20 : s < 50 ? 49 - ((s - 30) * 2) / 20 : 47 - ((s - 50) * 5) / 13.5);
  for (let i = 0; i < 500 && put.length < 20; i++) {
    const s = rng.range(0, 66), d = rng.range(44, 78), [x, z] = W(s, d);
    if (!pointInPoly(x, z, room) || d < edge(s) + 3) continue;
    if (s > 10 && s < 27 && d < 72) continue;
    if (Math.hypot(s - 36, d - 56) < 6 || put.some(([p, q]) => Math.hypot(p - s, q - d) < 5.8)) continue;
    const t = Math.min(1, Math.max(0, (s - 25) / 30));
    if (s < 32) k.grow(put.length % 2 ? 'frangipani' : 'bucida', x, y0, z, rng.range(4.5, 6));
    else k.tree(x, y0, z, 7 + 3 * t + rng.range(0, 1.5), rng.range(7.5, 10), put.length + 3);
    put.push([s, d]);
  }
  for (const [s, d] of [[4.5, 6], [4.5, 13], [33, 46], [42, 45.5], [58, 41], [9, 56], [22, 53]]) { const [x, z] = W(s, d); k.grow('frangipani', x, y, z, 5.5); }
}

function roof(k: Kit) {
  const rng = new Rng(8);
  // Green-clad roof behind the sign bands, closed on the inner side by a parapet.
  const deck: V2[] = [xz(WING_A, 10.4, -0.6), xz(WING_A, WING_A.len - 2.3, -0.6), xz(WING_B, 2.3, -0.6), xz(WING_B, WING_B.len - 11.8, -0.6), xz(WING_B, WING_B.len - 11.8, -9), xz(WING_A, WING_A.len - 9, -9), xz(WING_A, 10.4, -9.4)];
  k.use(CLAD, GREEN, 0, 0, 0, 0.9).cap(deck, M_DECK + 0.1);
  const strips: [Frame, number, number][] = [[WING_A, 10.4, WING_A.len - 9], [WING_B, 9.5, WING_B.len - 11.8]];
  for (const [f, a, b] of strips) {
    k.use(CLAD, GREEN, 0).box(f, a, M_CORE, -9.8, b, M_DECK + 1.3, -9.1, FRONT | BACK | TOPF | LEFT | RIGHT);
    // A pale service walk and a few units.
    const c = f === WING_A ? 22 : 30;
    k.matte([0.5, 0.5, 0.48], 0.6).flat(f, c, -6, c + 18, -3, M_DECK + 0.16);
    if (!k.far) {
      k.chiller(f, c + 2, -5.6, c + 8, -3.4, M_DECK + 0.1, 1.4);
      k.matte([0.55, 0.55, 0.53], 0.6).box(f, c + 11, M_DECK, -5.5, c + 14, M_DECK + 1.6, -3.5);
    }
  }

  // The white lift house.
  const r = orient(M_ROOFBOX) as V2[], cx = 596.85, cz = -823.7;
  const grow: V2[] = r.map(([x, z]) => { const l = Math.hypot(x - cx, z - cz); return [x + ((x - cx) / l) * 0.15, z + ((z - cz) / l) * 0.15]; });
  const top = M_BOX + 1.6;
  k.matte(WHITE, 1).walls(grow, M_CORE, top);
  k.use(CLAD, GREEN, 0).cap(grow, top);
  for (let i = 0; i < 4; i++) {
    const f = frame(grow[i], grow[(i + 1) % 4]);
    if (f.n[1] > -0.5) continue;
    // Glazed strip at its foot.
    k.use(CLAD, GREEN, 0).box(f, -1, M_CORE, 0.5, f.len + 1, M_CORE + 1.2, 5, SIDES);
    k.use(S.seam, [0.16, 0.2, 0.22], 1.5, 0.2, 0.7).hip(f, -1, 0.5, f.len + 1, 5, M_CORE + 1.2, 1.6);
  }

  // Plant on the lower roof behind each wing.
  if (k.far) return;
  for (const [f, a, dirn] of [[WING_A, 38, -1], [WING_B, 34, 1]] as [Frame, number, number][]) {
    for (let i = 0; i < 3; i++) {
      const s = a + dirn * i * 7.5, [s0, s1] = dirn > 0 ? [s, s + 6] : [s - 6, s];
      k.chiller(f, s0, -14.5, s1, -11.5, M_CORE, 2.6);
    }
    if (k.near) for (let i = 0; i < 5; i++) {
      const s = a + dirn * rng.range(0, 22);
      k.matte([0.6, 0.6, 0.58], 0.6).box(f, s, M_CORE, -16.6, s + 1.6, M_CORE + 1.3, -15.4);
    }
  }
}

function entrance(k: Kit) {
  const f = WING_A, L = f.len, c0 = 13.1, c1 = L - 2.3;
  // Name on the lower canopy.
  const mid = (c0 + c1) / 2;
  k.use(S.sign, [0.07, 0.115, 0.085], SIGN.mandarin, 2, 0.9).rect(f, mid - 9, 5.05, mid + 9, 6.45, 4.26, [0, 0, 1, 1]);
  // Lit soffit under the canopy.
  if (!k.far) k.use(S.soffit, [0.55, 0.48, 0.38], 0.9).flat(f, c0, -1.5, c1 + 1.4, 4.1, 4.55, undefined, true);
  // The slant-cut white drum beside the drive.
  const [x, z] = xz(f, 9, 9);
  const face = Math.atan2(f.n[1], f.n[0]);
  const rim = (a: number) => 10.5 - 2.6 * Math.cos(a - face);
  k.matte(WHITE, 1.1, 0.12);
  const n = k.pick(20, 12, 8);
  k.cyl(x, z, 3.3, -1, rim, n, false);
  // inner wall and recessed face
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
    const P = (t: number, r: number, dy = 0): [number, number, number] => [x + Math.cos(t) * r, rim(t) + dy, z + Math.sin(t) * r];
    k.matte(WHITE, 1.1, 0.12).quad(P(a, 3.3), P(b, 3.3), P(b, 2.8), P(a, 2.8), null, [0, 1, 0]);
    k.matte([0.6, 0.59, 0.56], 1, 0.1, 0.8).quad(P(a, 2.8), P(b, 2.8), P(b, 2.8, -0.8), P(a, 2.8, -0.8), null, [-Math.cos(a), 0, -Math.sin(a)]);
    k.matte([0.5, 0.5, 0.48], 1, 0.1, 0.8).tri([x, 9.7, z], P(a, 2.8, -0.8), P(b, 2.8, -0.8), [0, 1, 0]);
  }
  // Planted beds flanking the drive.
  if (!k.far) {
    for (const [a, b] of [[c0 + 1, c0 + 16], [c1 - 14, c1]]) {
      k.matte([0.6, 0.58, 0.54], 1, 0.1).box(f, a, -0.5, 5, b, 0.7, 7.5, SIDES);
      k.use(S.leaf, LEAF, 0.15).box(f, a + 0.2, 0.6, 5.2, b - 0.2, 1.6, 7.3, FRONT | BACK | LEFT | RIGHT | TOPF, 0.6);
    }
    for (const s of [4, 15, 24, c1 - 6]) { const [px, pz] = xz(f, s, s < 10 ? 13 : 6.3); k.palm(px, 0, pz, 9 + (s % 3), s); }
  }
}

/** `high` puts the terrace on the roof of square-7's east wing. */
export function mandarin(k: Kit, high = true) { if (high) raised(k); else terrace(k); roof(k); entrance(k); }
