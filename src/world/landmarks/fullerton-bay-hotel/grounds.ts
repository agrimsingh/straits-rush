// Decks on braced piles, the glazed link hall and its dining terrace, and the landing in front of the porch.
import type { Surface } from '../_kit/kit';
import { bx, cb, flat, front, side, type G } from './geo';
import { M } from './look';
import { APRON, BUBBLER, DECK, DECK_TREES, DECKR, faceOf, FILL, FORECOURT, hash, HEDGE, JETTY, LANDING, LANDING_Y, LINK, LINK_N, LINK_REAR, LINK_S, LINK_Y, PIER, PILE, POTS, TERRACE, WATER, type Face, type Rect, type Side } from './plan';
import { armchair, bed, dining, dolphin, glassRail, lifeRing, mound, onFace, parasol, planter, postRail, table } from './props';

const slab = (b: G, r: Rect, y: number, top: Surface, edge: Surface, t = 0.6) => {
  flat(b, top, r.x0, r.x1, y, r.z0, r.z1);
  bx(b, edge, r.x0, r.x1, y - t, y, r.z0, r.z1, 'flrk');
  if (b.lod < 2) flat(b, M.under, r.x0, r.x1, y - t, r.z0, r.z1, false);
};

/** Row of piles along a face, cross-braced where `brace` is set. */
function piles(b: G, f: Face, step: number, brace: boolean, y = DECK - 0.6) {
  const n = Math.max(1, Math.round(f.L / step)), d = f.L / n;
  onFace(b, f, () => {
    for (let i = 0; i <= n; i++) {
      const x = Math.min(f.L - 0.4, Math.max(0.4, i * d));
      cb(b, M.pile, x, PILE, -0.5, 0.6, y - PILE, 0.6, b.lod ? 'flr' : 'flrk');
      if (brace && i < n && b.lod === 0) {
        const a = x + 0.3, c = Math.min(f.L - 0.4, (i + 1) * d) - 0.3, lo = WATER - 0.6;
        b.beam(M.pileBit, [a, lo, -0.5], [c, y, -0.5], 0.35, 0.4); b.beam(M.pileBit, [a, y, -0.45], [c, lo, -0.45], 0.35, 0.4);
        cb(b, M.pileBit, (a + c) / 2, (lo + y) / 2 - 0.3, -0.48, 0.6, 0.6, 0.5, 'fkt');
      }
    }
    if (b.lod === 0) bx(b, M.pile, 0, f.L, y - 0.35, y, -0.8, -0.2, 'fb');
  });
}

/** Stair down the outside of a deck edge. */
function stair(b: G, x: number, dir: 1 | -1) {
  const n = 12, run = 0.4, drop = (DECK - WATER + 0.3) / n;
  for (let i = 0; i < n; i++) cb(b, M.pileBit, x + dir * i * run, DECK - (i + 1) * drop - 0.1, 0.7, run, 0.12, 1.3, 'flrkt');
  const end = x + dir * (n - 1) * run, lo = DECK - n * drop;
  for (const z of [0.1, 1.3]) {
    b.beam(M.pileBit, [x, DECK - 0.3, z], [end, lo - 0.2, z], 0.15, 0.3);
    b.beam(M.steel, [x, DECK + 0.9, z], [end, lo + 1, z], 0.05);
    for (let i = 0; i < n; i += 4) cb(b, M.steel, x + dir * i * run, DECK - (i + 1) * drop, z, 0.05, 1, 0.05, 'flrk');
  }
}

function pierDeck(b: G) {
  b.shade({ glow: -0.08 }, () => {
    slab(b, DECKR, DECK, M.deck, M.fascia, 0.5);
    slab(b, JETTY, DECK, M.deck, M.fascia, 0.5);
    if (b.lod === 2) return;
    for (const s of ['n', 'e', 's'] as Side[]) {
      const f = faceOf(DECKR, s);
      piles(b, f, 6.2, true, DECK - 0.5);
      onFace(b, f, () => {
        const spans: [number, number][] = s === 'n' ? [[0.2, DECKR.x1 - JETTY.x1], [DECKR.x1 - JETTY.x0, f.L]] : s === 's' ? [[TERRACE.x1 - DECKR.x0, f.L - 0.2]] : [[0.2, f.L - 0.2]];
        for (const [a, c] of spans) postRail(b, a, c, DECK, -0.2, 1.1, 2.4);
        if (b.lod) return;
        if (s === 'n') { stair(b, 24, 1); stair(b, 38, 1); }
        if (s === 'e') stair(b, 20, 1);
        for (const [a, c] of spans) for (let x = a + 4; x < c - 1; x += 17) lifeRing(b, x, DECK + 0.6, -0.1);
      });
    }
    // shadow mass under the hall
    bx(b, M.under, PIER.x0, PIER.x1 - 2, PILE, DECK - 0.5, PIER.z0 + 2, PIER.z1 - 2, 'frk');
  });
  if (b.lod) return;
  b.shade({ glow: -0.15 }, () => {
    for (let i = 0; i < 7; i++) {
      const z = -49 + i * 4.2 + (hash(i) - 0.5);
      if (i % 3 === 1) { armchair(b, 34, DECK, z, Math.PI / 2, M.rattan, M.cushion, 2); table(b, 35.4, DECK, z, 1, 0.42, M.dark, M.iron, 0.7); armchair(b, 36.8, DECK, z + 0.2, -1.4); }
      else dining(b, 35.5 + hash(i + 3), DECK, z, i + 40, false, i % 2 ? 4 : 2);
    }
    for (let i = 0; i < 6; i++) if (i !== 2) dining(b, -6.7 + i * 5.8, DECK, -55.6 + hash(i) * 0.6, i + 60, false, 2);
    for (const [x, z] of POTS) planter(b, x, DECK, z, 0.6, 0.5);
    // flowering bed along the east arcade
    bed(b, PIER.x1 + 0.1, PIER.x1 + 0.9, -52, -42, DECK, 0.6, M.greyBit);
  });
  for (const z of [-44, -31]) dolphin(b, DECKR.x1 + 0.8, PILE, z, 1.2);
}

function glazed(b: G, r: Rect, top: number, sides: Side[], bays: number) {
  for (const s of sides) {
    const f = faceOf(r, s), n = s === 'e' ? bays : Math.max(1, Math.round(f.L / 2.4)), w = f.L / n;
    onFace(b, f, () => {
      front(b, b.lod ? M.linkFar : M.link, 0, f.L, DECK, top - 0.3, 0, [0, DECK]);
      if (b.lod) return;
      for (let i = 0; i <= n; i++) bx(b, M.mullion, i * w - 0.05, i * w + 0.05, DECK, top - 0.3, 0, 0.12, 'flr');
      for (const y of [DECK, DECK + 3.4, top - 0.4]) bx(b, M.mullion, 0, f.L, y, y + 0.1, 0, 0.1, 'ftb');
    });
  }
  bx(b, M.edge, r.x0, r.x1 + 0.15, top - 0.3, top, r.z0 - 0.15, r.z1 + 0.15, 'frkb');
}

function link(b: G) {
  glazed(b, LINK, LINK_Y, ['e', 'n', 's'], 12);
  flat(b, M.skylight, LINK.x0 + 3, LINK.x1 + 0.15, LINK_Y, LINK.z0 - 0.15, LINK.z1 + 0.15);
  flat(b, M.membrane, LINK.x0, LINK.x0 + 3, LINK_Y, LINK.z0, LINK.z1);
  glazed(b, LINK_N, 5.2, ['e'], 4);
  flat(b, M.membrane, LINK_N.x0, LINK_N.x1 + 0.15, 5.2, LINK_N.z0, LINK_N.z1);
  b.shade({ glow: -0.06 }, () => {
    bx(b, M.clad, LINK_S.x0, LINK_S.x1, DECK, 5.4, LINK_S.z0, LINK_S.z1, 'rk');
    flat(b, M.membrane, LINK_S.x0, LINK_S.x1, 5.4, LINK_S.z0, LINK_S.z1);
    bx(b, M.clad, LINK_REAR.x0, LINK_REAR.x1, DECK, 6.2, LINK_REAR.z0, LINK_REAR.z1, 'lrk');
    flat(b, M.membrane, LINK_REAR.x0, LINK_REAR.x1, 6.2, LINK_REAR.z0, LINK_REAR.z1);
    if (b.lod === 2) return;
    side(b, M.hallFar, LINK_S.x1 + 0.03, DECK, 3.6, 17.5, 21, 1);
    // horizontal banding on the promenade feature wall
    if (!b.lod) for (let y = 0.8; y < 5.2; y += 0.6) bx(b, M.plinth, LINK_S.x1, LINK_S.x1 + 0.06, y, y + 0.08, y < 3.7 ? 21 : LINK_S.z0, 24, 'rtb');
  });
}

function terrace(b: G) {
  b.shade({ glow: -0.08 }, () => {
    slab(b, TERRACE, DECK, M.deckLight, M.fascia, 0.7);
    if (b.lod === 2) { bx(b, M.hedge, HEDGE.x0, HEDGE.x1, DECK, DECK + 1.3, HEDGE.z0, HEDGE.z1, 'rt'); return; }
    const f = faceOf(TERRACE, 'e');
    piles(b, f, 6, false, DECK - 0.7);
    bed(b, HEDGE.x0, HEDGE.x1, HEDGE.z0, HEDGE.z1, DECK, 0.5, M.fascia);
    if (b.lod) bx(b, M.hedge, HEDGE.x0, HEDGE.x1, DECK + 0.5, DECK + 1.4, HEDGE.z0, HEDGE.z1, 'frkt');
    onFace(b, f, () => postRail(b, 0.2, f.L - 0.2, DECK, -1.5, 1.1, 2.4));
  });
  b.shade({ glow: -0.15 }, () => {
    for (let i = 0; i < 7; i++) {
      const z = -14 + i * 5 + (hash(i + 7) - 0.5) * 0.6, x = -4.2;
      if (i !== 3) parasol(b, x, DECK, z, 2.0, M.taupe, 4);
      if (b.lod) continue;
      armchair(b, x - 1.3, DECK, z, Math.PI / 2, M.rattan, M.cushion, 2);
      armchair(b, x + 0.2, DECK, z - 1.5, 0.2); armchair(b, x + 0.3, DECK, z + 1.5, Math.PI - 0.2);
      table(b, x + 0.2, DECK, z, 0.9, 0.42, M.dark, M.iron, 0.6);
    }
  });
  if (b.lod < 2) {
    // low foaming mound
    mound(b, BUBBLER[0], WATER - 0.1, BUBBLER[1], 2.4, 1.5);
  }
}

function apron(b: G) {
  b.shade({ glow: -0.05 }, () => {
    slab(b, APRON, DECK, M.deck, M.quay, 0.8);
    if (b.lod < 2) bx(b, M.slats, APRON.x0, APRON.x1 + 0.03, DECK - 0.45, DECK - 0.05, APRON.z0, APRON.z1 + 0.03, 'fr');
    slab(b, LANDING, LANDING_Y, M.white, M.white, 2.5);
    for (const r of FILL) slab(b, r, DECK - 0.03, M.pave, M.quay, 4);
    flat(b, M.pave, FORECOURT.x0, FORECOURT.x1, DECK - 0.01, FORECOURT.z0, FORECOURT.z1);
    if (b.lod === 2) return;
    for (const x of [9, 19]) dolphin(b, x, PILE, LANDING.z0 - 0.3, 1.0);
    for (const s of ['e', 's', 'n'] as Side[]) {
      const f = faceOf(APRON, s);
      piles(b, f, 7, false, DECK - 0.8);
      onFace(b, f, () => {
        const [a, c] = s === 'n' ? [0.2, APRON.x1 - 25.5] : s === 's' ? [12, f.L - 0.2] : [0.2, f.L - 0.2];
        glassRail(b, a, c, DECK, -0.15, 1.1, M.railClear);
      });
    }
    bx(b, M.under, APRON.x0 + 3, APRON.x1 - 4, PILE, DECK - 0.8, APRON.z0 + 3, APRON.z1 - 3, 'frk');
  });
  if (!b.lod) for (const [x, z] of DECK_TREES) planter(b, x, DECK, z, 0.9, 0.7);
}

export function grounds(b: G) { pierDeck(b); link(b); terrace(b); apron(b); }
