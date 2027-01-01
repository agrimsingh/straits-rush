// Lantern, clock stage and openwork crown.
import { MASK, dialUV } from './atlas';
import type { Geo, P3 } from './geo';
import type { Look } from './look';
import { CLK, CLK_Y, DECK, LANT, LANT_Y0, LANT_Y1, TOP } from './plan';
import { DECK_IN, tiles } from './roof';

const WX = 0.66;
const DECK_H = LANT + 1.1;

export function buildTower(g: Geo, L: Look) {
  const lod = g.lod;
  // square deck set into the truncated drum roof, open underneath
  g.set(0.06);
  g.band(L.roof, DECK_IN, DECK, DECK_H * 0.98, DECK + 0.15);
  if (lod < 2) {
    for (let i = 0; i < 4; i++) g.at(0, 0, (i * Math.PI) / 2, () => g.rectY(L.deck, -DECK_H, DECK_H, LANT, DECK_H, DECK + 0.2));
  } else g.ngon(L.deck, DECK_H, DECK + 0.2, 4);
  g.band(L.trim, DECK_H, DECK - 0.5, DECK_H, DECK + 0.2, 4);
  const sq = (h: number, y0: number, y1: number, m = L.white, skip = 'y') => g.box(m, -h, y0, -h, h, y1, h, skip);
  const fr = (h0: number, y0: number, h1: number, y1: number, m = L.white) => g.band(m, h0, y0, h1, y1, 4);

  const y0 = LANT_Y0, y1 = LANT_Y1;
  const neck0 = y1 + 1.5, neck1 = CLK_Y - 1.6, c0 = neck1 + 0.15, c1 = CLK_Y + 1.2;
  // lantern body
  g.field = (_x, y) => 0.06 + 0.3 * Math.exp(-Math.max(0, y - y0) / 1.8);
  if (lod === 0) {
    for (let i = 0; i < 4; i++) g.at(0, 0, (i * Math.PI) / 2, () => lanternFace(g, L, y0, y1));
    // inside
    g.field = null; g.set(0.9);
    g.ngon(L.ceil, LANT, y1, 4);
    for (let i = 0; i < 4; i++) g.at(0, 0, (i * Math.PI) / 2, () => {
      g.rectZ(L.ceil, -LANT, LANT, y0 - 0.2, y1, LANT - 0.16);
      for (const s of [-1, 1]) { g.set(0.8); g.rectZ(L.sky, s * WX - 0.5, s * WX + 0.5, y0 + 0.5, y1 - 1.1, LANT - 0.18); g.disc(L.sky, s * WX, y1 - 1.1, LANT - 0.18, 0.5, 8, undefined, 0, Math.PI); g.set(0.9); }
      g.beam(L.steel, [-LANT, y0 + 0.3, 0.8], [LANT, y0 + 0.3, 0.8], 0.12, 0.2);
    });
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4, r = 0.5 + (i % 4) * 0.45, y = y1 - 0.9 - (i % 3) * 0.5, sz = 0.16 + (i % 5) * 0.04;
      g.lathe(L.bronze, [[sz, 0], [sz * 0.62, sz * 0.8], [sz * 0.55, sz * 1.4], [0, sz * 1.6]], Math.cos(a) * r, y, Math.sin(a) * r, 8);
      g.blk(L.dark, Math.cos(a) * r, y + sz * 1.5, Math.sin(a) * r, 0.03, y1 - y - sz * 1.5, 0.03, 'yY');
    }
    g.field = (_x, y) => 0.06 + 0.3 * Math.exp(-Math.max(0, y - y0) / 1.8);
  } else sq(LANT, DECK, y1, L.white, 'yY');
  if (lod === 1) for (let i = 0; i < 4; i++) g.at(0, 0, (i * Math.PI) / 2, () => { for (const s of [-1, 1]) g.rectZ(L.winExt, s * WX - 0.55, s * WX + 0.55, y0 + 0.5, y1 - 0.6, LANT + 0.02); });
  g.set(1);
  if (lod < 2) { sq(LANT + 0.45, y1 - 0.12, y1 + 0.05, L.white, ''); }
  g.field = null;
  g.set(0.07);
  fr(LANT + 0.45, y1 + 0.05, CLK, neck0, L.louvre);
  g.set(0.1);
  sq(CLK - 0.05, neck0, neck1, L.whiteShade, 'yY');
  if (lod < 2) sq(CLK + 0.2, neck1 - 0.1, c0 + 0.05, L.white, '');
  sq(CLK, c0, c1, L.white, 'yY');
  fr(CLK, c1, 0.85, c1 + 0.7, L.louvre);

  for (let i = 0; i < 4; i++) g.at(0, 0, (i * Math.PI) / 2, () => {
    g.set(0.1);
    // balustrade round the deck
    if (lod < 2) tiles(g, L.trimCut, [-DECK_H, DECK + 0.2, DECK_H], [DECK_H, DECK + 0.2, DECK_H], 1.8, 0.9, MASK.crest);
    // corner turrets
    if (lod < 2) {
      const p = LANT + 0.05;
      turret(g, L, -LANT + 1.0, y1 + 0.1, p + 0.2);
      turret(g, L, LANT - 1.0, y1 + 0.1, p + 0.2);
    }
    // dial
    g.set(1);
    g.disc(L.dial, 0, CLK_Y, CLK + 0.03, 1.05, lod === 0 ? 32 : lod === 1 ? 14 : 8, dialUV());
    g.set(0.12);
    if (lod === 0) { g.annulus(L.white, 0, CLK_Y, CLK + 0.09, 1.05, 1.22, 32); g.box(L.white, CLK - 0.14, c0, CLK - 0.02, CLK + 0.04, c1, CLK + 0.08); }
    else if (lod === 1) g.annulus(L.white, 0, CLK_Y, CLK + 0.06, 1.05, 1.2, 14);
    // gable hood
    const pk = c1 + 1.15, hw = CLK + 0.18;
    g.opoly(L.white, [[-CLK, c1, CLK], [CLK, c1, CLK], [0, pk - 0.15, CLK]], [0, 0, 1]);
    for (const s of [-1, 1]) {
      if (lod < 2) g.bar(L.white, s * hw, c1 - 0.12, 0, pk, CLK + 0.1, 0.2, 0.34);
      g.opoly(L.louvre, [[s * hw, c1 - 0.05, CLK + 0.15], [0, pk + 0.05, CLK + 0.15], [0, pk + 0.05, 0.2], [s * hw * 0.6, c1 + 0.4, 0.5]], [s, 1, 0]);
    }
    if (lod === 0) {
      g.blk(L.white, hw - 0.1, c1 - 0.2, hw - 0.1, 0.25, 0.3, 0.25, '');
      for (let j = 0; j < 7; j++) g.blk(L.white, -1.14 + j * 0.38, neck0 + 0.2, CLK - 0.04, 0.1, neck1 - neck0 - 0.45, 0.1, 'yz');
      finial(g, L, hw - 0.1, c1 + 0.1, hw - 0.1, 1.0);
      finial(g, L, 0.75, c1 + 0.5, CLK + 0.1, 0.9); finial(g, L, -0.75, c1 + 0.5, CLK + 0.1, 0.9);
    }
  });

  // crown: four ogee ribs
  const b0 = c1 + 0.6, b1 = TOP - 1.7;
  g.set(0.14);
  const prof = (t: number) => 0.08 + 1.3 * (1 - t ** 1.6) ** 0.9 * (0.92 + 0.12 * Math.sin(t * 5)) + 0.3 * Math.exp(-(((t - 0.9) / 0.06) ** 2));
  const cy = (t: number) => b0 + (b1 - b0) * t;
  const n = lod === 0 ? 18 : lod === 1 ? 8 : 4;
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2, dx = Math.cos(a), dz = Math.sin(a);
    const rib = (o: number, t0: number, t1: number, m: number): P3[] => Array.from({ length: m + 1 }, (_, j) => { const t = t0 + ((t1 - t0) * j) / m, r = Math.max(0.05, prof(t) - o * (1 - t)); return [dx * r, cy(t), dz * r]; });
    const path = rib(0, 0, 1, n);
    if (lod === 2) { for (let j = 0; j < n; j++) g.beam(L.white, path[j], path[j + 1], 0.35); continue; }
    g.tube(L.white, path, (t) => (lod ? 0.17 : 0.1) * (1 - 0.4 * t), lod ? 3 : 5);
    if (lod === 0) {
      g.tube(L.white, rib(0.45, 0.02, 0.8, 12), 0.05, 4);
      g.at(0, 0, -a, () => {
        for (let j = 0; j < 9; j++) { const t = 0.06 + j * 0.085, o = 0.45 * (1 - t); g.annulus(L.white, prof(t) - o / 2, cy(t), 0, o * 0.28, o * 0.5, 8); }
      });
      g.at(0, 0, (i * Math.PI) / 2, () => g.disc(L.trimCut, 0, b0 + 0.25, 0.95, 0.55, 8, MASK.medal, 0, Math.PI));
    }
  }
  if (lod === 2) g.lathe(L.white, [[0.9, b0], [0.8, b0 + 1.6], [0.1, b1]], 0, 0, 0, 4);
  g.lathe(L.white, [[0.12, b0], [0.1, b1], [0.3, b1 + 0.1], [0.32, b1 + 0.3], [0.08, b1 + 0.55], [0.04, TOP]], 0, 0, 0, lod ? 4 : 8);
  if (lod < 2) { g.blk(L.white, 0, TOP - 1.0, 0, 1.3, 0.05, 0.05, ''); g.blk(L.white, 0, TOP - 0.7, 0, 0.05, 0.05, 1.1, ''); g.rectZ(L.white, 0.1, 0.9, TOP - 0.55, TOP - 0.25, 0); }
}

function finial(g: Geo, L: Look, x: number, y: number, z: number, h: number) {
  g.lathe(L.white, [[0.12, 0], [0.16, 0.12 * h], [0.07, 0.32 * h], [0.13, 0.44 * h], [0.06, 0.56 * h], [0.1, 0.68 * h], [0, h]], x, y, z, 6);
}

function turret(g: Geo, L: Look, x: number, y: number, z: number) {
  if (g.lod === 1) { g.lathe(L.white, [[0.4, 0], [0.35, 0.6], [0, 1.9]], x, y, z - 0.2, 4); return; }
  g.box(L.white, x - 0.45, y - 0.1, z - 0.9, x + 0.45, y + 0.4, z, 'yz');
  g.card(L.white, [x - 0.5, y + 0.4, z - 1.1], [x - 0.5, y + 0.4, z + 0.05], [x, y + 0.95, z + 0.05], [x, y + 0.95, z - 1.4], [0, 0, 1, 1]);
  g.card(L.white, [x + 0.5, y + 0.4, z + 0.05], [x + 0.5, y + 0.4, z - 1.1], [x, y + 0.95, z - 1.4], [x, y + 0.95, z + 0.05], [0, 0, 1, 1]);
  g.disc(L.whiteShade, x, y + 0.4, z, 0.45, 8, undefined, 0, Math.PI);
  g.annulus(L.white, x, y + 0.4, z + 0.07, 0.4, 0.56, 8, 1.1, 0, Math.PI);
  finial(g, L, x, y + 0.95, z - 0.05, 1.3);
}

function lanternFace(g: Geo, L: Look, y0: number, y1: number) {
  const h = LANT, wx = WX, wr = 0.56, w0 = y0 + 0.4, w1 = y1 - 1.2;
  g.set(1);
  // wall around the two openings
  for (const [a, b] of [[-h, -wx - wr], [-wx + wr, wx - wr], [wx + wr, h]]) g.rectZ(L.white, a, b, DECK, y1, h);
  for (const s of [-1, 1]) {
    const x = s * wx;
    g.rectZ(L.white, x - wr, x + wr, DECK, w0, h);
    g.set(0.3);
    g.rectZ(L.winExt, x - wr, x + wr, w0, w1, h - 0.12);
    g.disc(L.winExt, x, w1, h - 0.12, wr, 10, undefined, 0, Math.PI);
    g.set(1);
    for (let i = 0; i < 10; i++) {
      const a0 = (i / 10) * Math.PI, a1 = ((i + 1) / 10) * Math.PI;
      g.opoly(L.white, [[x + Math.cos(a0) * wr, w1 + Math.sin(a0) * wr, h], [x + Math.cos(a1) * wr, w1 + Math.sin(a1) * wr, h], [x + Math.cos(a1) * wr, y1, h], [x + Math.cos(a0) * wr, y1, h]], [0, 0, 1]);
    }
    g.rectX(L.white, h - 0.12, h, w0, w1, x - wr); g.rectX(L.white, h, h - 0.12, w0, w1, x + wr);
    g.annulus(L.white, x, w1, h + 0.08, wr, wr + 0.14, 10, 1, 0, Math.PI);
    g.box(L.white, x - wr - 0.08, w0 - 0.1, h - 0.1, x + wr + 0.08, w0, h + 0.1, '');
    // panelled pier
    const px = s * 1.95;
    for (let j = 0; j < 3; j++) {
      const py = y0 + 0.45 + j * 1.25;
      g.rectZ(L.whiteShade, px - 0.38, px + 0.38, py, py + 1.0, h + 0.01);
      g.rectZ(L.white, px - 0.32, px + 0.32, py + 0.06, py + 0.94, h + 0.03);
    }
  }
  for (const x of [-wx - wr - 0.07, 0, wx + wr + 0.07]) g.blk(L.white, x, w0, h + 0.04, 0.12, w1 - w0, 0.12, 'yz');
  g.blk(L.white, h, DECK + 0.2, h, 0.22, y1 - DECK - 0.3, 0.22);
  g.box(L.white, -h - 0.1, y1 - 0.45, h, h + 0.1, y1 - 0.3, h + 0.12, 'z');
  for (const x of [-2.3, -1.25, 0, 1.25, 2.3]) g.beam(L.white, [x, y1 - 0.7, h], [x, y1 - 0.12, h + 0.38], 0.14, 0.16);
}
