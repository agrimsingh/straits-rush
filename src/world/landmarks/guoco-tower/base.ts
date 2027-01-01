import type { MeshBuilder, Surf } from '../_kit/kit';
import { BK, BOX, cub, D_, DN, E_, F, face, fixed, hash, lid, LT, member, N_, RT, sides, SIDES, subtract, T_, UP, W_, Wall, type B4, type Rect } from './geom';
import { M } from './mats';
import { ANNEX, HOTEL, LOBBY, MOSAIC, NORTH, PODIUM as P, SHOP_H, SLATS, SOUTH_LOW } from './plan';
import { baysOn, doors, glazing, holesOn, pendant, shelves, shopfront, span, table } from './shops';
import { ANNEX_BAYS, ATRIUM, FACES, TERRACES, WINDOW, type Face, type Opening } from './site';

const wall = (b: MeshBuilder, f: Face) => new Wall(b, ...FACES[f]);
const rect = (w: Wall, a: number, c: number, y0: number, y1: number): Rect => [...span(w, a, c), y0, y1];
const PANELS = [M.panelA, M.panelA, M.panelB, M.panelC, M.panelD];

/** Mosaic cladding: a strict grid of continuous white mullions and transoms, with one or two bars in each cell. */
function mosaic(w: Wall, r: Rect, holes: readonly Rect[], slabs = false) {
  const lod = w.b.lod, { bay, storey, band, y0: base, rows } = MOSAIC, row = storey / rows;
  const slabAt = (k: number) => slabs && k % rows === 0;
  if (lod > 0) {
    w.cut(M.pixel, ...r, holes);
    if (lod === 1) {
      for (let k = Math.ceil((r[2] - base) / row); base + k * row < r[3] - 0.5; k++) if (k % rows === 0) {
        const y = base + k * row;
        for (const s of subtract([r[0], r[1], y - 0.1, y + (slabs ? band : 0.12)], holes)) w.box(M.band, s[0], s[1], s[2], s[3], 0, 0.3, F | UP | DN);
      }
      for (let i = Math.ceil(r[0] / bay); i * bay < r[1] - 0.5; i += 2) for (const s of subtract([i * bay - 0.1, i * bay + 0.1, r[2], r[3]], holes)) w.box(M.grid, s[0], s[1], s[2], s[3], 0, 0.25, F | LT | RT);
      w.box(M.band, r[0], r[1], r[3] - 0.3, r[3] + 0.4, -0.3, 0.3, F | UP | DN);
    }
    return;
  }
  const back = -0.45, mw = 0.08, tw = 0.055, seed = w.from[0] + w.from[1];
  w.b.shade({ ao: 0.7 }, () => w.cut(M.mosaicBack, ...r, holes, back, base));
  for (const s of subtract(r, holes)) {
    for (let i = Math.ceil((s[0] + 0.1) / bay); i * bay < s[1] - 0.1; i++) w.box(M.grid, i * bay - mw, i * bay + mw, s[2], s[3], back, 0.12, F | LT | RT);
    for (let k = Math.floor((s[2] - base) / row); base + k * row < s[3]; k++) {
      const y = base + k * row, heavy = slabAt(k);
      if (y > s[2] + 0.1) w.box(heavy ? M.band : M.grid, s[0], s[1], y - tw, Math.min(s[3], y + (heavy ? band : tw)), back, heavy ? 0.22 : 0.06, F | UP | DN);
      const lo = y + (heavy ? band : tw), hi = y + row - tw, H = hi - lo;
      if (lo < s[2] - 0.01 || hi > s[3] + 0.01) continue;
      for (let i = Math.floor(s[0] / bay); i * bay < s[1]; i++) {
        const xa = Math.max(i * bay + mw, s[0]), xb = Math.min(i * bay + bay - mw, s[1]);
        if (xb - xa < 0.4) continue;
        const h1 = hash(i, k, seed), h2 = hash(i, k, seed + 7), h3 = hash(i, k, seed + 13);
        const up = h1 < 0.5, t = H * (h2 < 0.75 ? 0.3 : 0.45), o = -0.12 - 0.12 * h3;
        const [p0, p1] = up ? [hi - t, hi] : [lo, lo + t];
        const lit = hash(i, k, seed + 29);
        if (lit < 0.16) w.b.shade({ phase: lit < 0.035 ? 1 : 0, glow: 0.6 + 0.6 * h2 }, () => w.box(M.barLit, xa, xb, p0, p1, back, o, F | UP | DN));
        else w.box(PANELS[Math.floor(hash(i, k, seed + 3) * 5)], xa, xb, p0, p1, back, o, F | UP | DN);
        if (h3 > 0.7 && h2 < 0.75) {
          const t2 = H * 0.2, q0 = up ? lo + H * 0.12 : hi - H * 0.12 - t2;
          w.box(PANELS[Math.floor(h1 * 50) % 5], xa, xb, q0, q0 + t2, back, -0.25, F | UP | DN);
        }
      }
    }
  }
  // close the edges of the skin
  w.box(M.band, r[0], r[1], r[3] - 0.3, r[3] + 0.4, back - 0.3, 0.25, BOX);
  w.box(M.band, r[0], r[1], r[2] - 0.15, r[2] + 0.1, back, 0.2, F | UP | DN);
  for (const h of holes) if (h[0] < r[1] && h[1] > r[0] && h[3] > r[2] && h[2] < r[3]) {
    const a = Math.max(h[0], r[0]), c = Math.min(h[1], r[1]), lo = Math.max(h[2], r[2]), hi = Math.min(h[3], r[3]);
    if (h[0] > r[0]) w.e(M.band, a, lo, hi, back, 0, 1);
    if (h[1] < r[1]) w.e(M.band, c, lo, hi, back, 0, -1);
    if (h[3] < r[3]) w.h(M.band, a, c, hi, back, 0, true);
    if (h[2] > r[2]) w.h(M.band, a, c, lo, back, 0);
  }
  w.e(M.band, r[0], r[2], r[3], back, 0, -1); w.e(M.band, r[1], r[2], r[3], back, 0, 1);
}

/** Vertical fins over a backing wall, with transoms. */
function finScreen(w: Wall, r: Rect, holes: readonly Rect[] = [], pitch = 0.6, rails: number[] = [], east = false) {
  const [far, fin, back] = east ? [M.eastFinFar, M.eastFin, M.eastFinBack] : [M.podFin, M.podFinM, M.podFinBack];
  if (w.b.lod > 0) {
    w.cut(far, ...r, holes);
    if (w.b.lod === 1) for (const s of subtract(r, holes)) for (let u = s[0] + 1; u < s[1] - 0.5; u += 2.4) w.box(fin, u - 0.15, u + 0.15, s[2], s[3], 0, 0.3, F | LT | RT);
  } else {
    w.cut(back, ...r, holes, -0.45);
    for (const s of subtract(r, holes)) {
      for (let u = Math.ceil(s[0] / pitch) * pitch + 0.1; u < s[1] - 0.1; u += pitch) w.box(fin, u - 0.1, u + 0.1, s[2], s[3], -0.45, 0, F | LT | RT);
      w.e(M.band, s[0], s[2], s[3], -0.45, 0, -1); w.e(M.band, s[1], s[2], s[3], -0.45, 0, 1);
      w.h(M.band, s[0], s[1], s[2], -0.45, 0, true);
    }
  }
  if (w.b.lod < 2) for (const y of rails) for (const s of subtract([r[0], r[1], y, y + 0.45], holes)) w.box(M.frame, s[0], s[1], s[2], s[3], -0.45, 0.3, F | UP | DN);
}

/** Solid plinth wall between the shopfronts. */
function plinth(w: Wall, f: Face, u0: number, u1: number, s: Surf, top = SHOP_H) {
  w.cut(s, u0, u1, -3, top, holesOn(w, f));
  if (w.b.lod === 0) for (const p of subtract([u0, u1, 0, top], holesOn(w, f))) {
    w.box(M.darkStone, p[0], p[1], 0, 0.45, 0, 0.1, F | UP | LT | RT);
    for (let u = p[0] + 1.5; u < p[1] - 0.5; u += 1.5) w.box(M.reveal, u - 0.04, u + 0.04, 0.45, top, 0, 0.06, F | LT | RT);
  }
}

/** Curtain wall with projecting mullions and transoms. */
function curtainWall(w: Wall, r: Rect, s: Surf = M.upperGlass, pitch = 1.8, storey = 5.5, v0 = r[2]) {
  const lod = w.b.lod, o = lod === 0 ? -0.35 : 0;
  w.q(s, ...r, o, v0);
  if (lod === 2) return;
  for (let u = r[0] + 0.1; u < r[1]; u += lod === 0 ? pitch : pitch * 2) w.box(M.fin, u - 0.07, u + 0.07, r[2], r[3], o, 0.3, F | LT | RT);
  if (lod === 0) {
    for (let y = r[2] + storey; y < r[3] - 1; y += storey) w.box(M.fin, r[0], r[1], y, y + 0.25, o, 0.25, F | UP | DN);
    w.e(M.frame, r[0], r[2], r[3], o, 0, -1); w.e(M.frame, r[1], r[2], r[3], o, 0, 1);
  }
}

const rim = (w: Wall, [a, c, y0, y1]: Rect, t = 0.35, o = 0.45) => {
  const m = w.b.lod === 2 ? F : BOX;
  w.box(M.frame, a - t, a, y0 - t, y1 + t, -0.5, o, m); w.box(M.frame, c, c + t, y0 - t, y1 + t, -0.5, o, m);
  w.box(M.frame, a, c, y1, y1 + t, -0.5, o, m); w.box(M.frame, a, c, y0 - t, y0, -0.5, o, m);
};

function terrace(w: Wall, [x0, x1, y0, y1, d]: Opening) {
  const r = rect(w, x0, x1, y0, y1), [a, c] = r, lod = w.b.lod;
  if (lod === 2) { w.q(M.lobby, a, c, y0, y1, 0, y0); return; }
  w.b.shade({ ao: w.deep(0, d, 0.45) }, () => w.shell(null, M.frame, a, c, y0, y1, d, 0, M.frame, M.deckWood));
  if (lod === 0) {
    w.b.shade({ glow: 0.7, phase: 0.9 }, () => w.shell(M.hallWood, M.inWall, a, c, y0, y1, 5, -d, M.hallCeil, M.inFloor));
    for (let u = a + 2; u < c - 1; u += 4) w.box(M.cove, u, u + 2, y1 - 0.1, y1, -d - 2.5, -d - 2.3, F | DN);
    glazing(w, a, c, y0, y1, -d, 2, [y0 + 3]);
    for (let u = a + 2; u < c - 1; u += 3) w.h(M.lampDim, u - 0.2, u + 0.2, y1 - 0.02, -d / 2 - 0.2, -d / 2 + 0.2, true);
  } else w.q(M.lobby, a, c, y0, y1, -d, y0);
  w.box(M.darkStone, a, c, y0, y0 + 0.7, -3.2, -1.8, F | UP | BK);
  w.h(M.soil, a + 0.1, c - 0.1, y0 + 0.72, -3.1, -1.9);
  w.q(lod === 0 ? M.railClear : M.rail, a, c, y0, y0 + 1.1, -0.15);
  rim(w, r);
}

function pictureWindow(w: Wall, [x0, x1, y0, y1, d]: Opening) {
  const r = rect(w, x0, x1, y0, y1), [a, c] = r, lod = w.b.lod;
  if (lod === 2) { w.q(M.lobby, a, c, y0, y1, 0, y0); return; }
  w.b.shade({ ao: w.deep(0, d, 0.5) }, () => w.shell(null, M.frame, a, c, y0, y1, d));
  if (lod === 0) {
    w.b.shade({ glow: 0.8, phase: 1 }, () => {
      w.shell(M.inWood, M.inWall, a, c, y0, y1, 6, -d, M.inCeil, M.inFloor);
      for (let u = a + 1.5; u < c - 1; u += 2.4) { w.h(M.lamp, u - 0.5, u + 0.5, y1 - 0.03, -d - 2, -d - 1.8, true); table(w, u, -d - 1.6, y0); }
    });
    glazing(w, a, c, y0, y1, -d, 1.7, []);
  } else w.q(M.lobby, a, c, y0, y1, -d, y0);
  rim(w, r);
}

/** Framed atrium with diagonal mullions. */
function atrium(w: Wall, [x0, x1, y0, y1, d]: Opening) {
  const [a, c] = span(w, x0, x1), lod = w.b.lod, o = lod === 2 ? 0 : -d;
  if (lod < 2) w.b.shade({ ao: w.deep(0, d, 0.55) }, () => w.shell(null, M.frame, a, c, y0, y1, d, 0, M.frame, M.deckWood));
  w.q(M.upperGlass, a, c, y0, y1, o, y0);
  if (lod < 2) {
    const n = 4, pw = (c - a) / n, mid = (y0 + y1) / 2, t = lod === 0 ? 0.12 : 0.2;
    for (let i = 0; i < n; i++) {
      const l = a + i * pw, r = l + pw, m = (l + r) / 2;
      for (const [ya, yb] of [[y0, mid], [mid, y1]]) {
        member(w.b, M.fin, w.p(l, ya, o + 0.15), w.p(m, yb, o + 0.15), t, t);
        member(w.b, M.fin, w.p(r, ya, o + 0.15), w.p(m, yb, o + 0.15), t, t);
      }
      if (lod === 0 && i > 0) w.box(M.mullion, l - 0.06, l + 0.06, y0, y1, o, o + 0.2, F | LT | RT);
    }
    w.box(M.fin, a, c, mid - 0.15, mid + 0.15, o, o + 0.3, F | UP | DN);
    w.box(M.darkStone, a, c, y0, y0 + 0.7, -1.8, -0.4, F | UP | BK);
    w.h(M.soil, a + 0.1, c - 0.1, y0 + 0.72, -1.7, -0.5);
    w.q(lod === 0 ? M.railClear : M.rail, a, c, y0, y0 + 1.1, -0.15);
  }
  const t = 1.6, m = lod === 2 ? F : BOX;
  w.box(M.frame, a - t, a, y0 - 1.2, y1 + t, -0.5, 1.8, m); w.box(M.frame, c, c + t, y0 - 1.2, y1 + t, -0.5, 1.8, m);
  w.box(M.frame, a, c, y1, y1 + t, -0.5, 1.8, m); w.box(M.frame, a, c, y0 - 1.2, y0, -0.5, 1.8, m);
  // ribbed glass canopy over the entrance
  if (lod === 2) return;
  const y = 7.4, out = 6.5, l = a - 1.5, r = c + 1.5;
  w.h(lod === 0 ? M.canopyGlass : M.canopyFar, l, r, y + 0.6, 0, out);
  if (lod === 1) w.h(M.canopyFar, l, r, y + 0.6, 0, out, true);
  for (let u = l; u <= r + 0.01; u += (r - l) / (lod === 0 ? 10 : 5)) w.box(M.steel, u - 0.1, u + 0.1, y, y + 0.6, -2, out, F | DN | LT | RT | UP);
  for (const q of lod === 0 ? [1.5, 3.8, out - 0.2] : [out - 0.2]) w.box(M.steel, l, r, y + 0.3, y + 0.55, q, q + 0.15, F | DN | BK);
  if (lod === 0) for (let u = l + 1.5; u < r; u += 3) w.h(M.lamp, u - 0.15, u + 0.15, y - 0.02, 3, 3.3, true);
}

/** Low rust-clad front with recessed glazing before the west block. */
function annex(b: MeshBuilder) {
  const { x0, x1, z1, h } = ANNEX, lod = b.lod, w = new Wall(b, [x0, z1], [x1, z1]);
  const holes: Rect[] = ANNEX_BAYS.map(([a, c]) => [w.u(a), w.u(c), 0, 3.6]);
  w.cut(M.redWall, 0, w.len, -3, h, holes);
  for (const [a, c] of holes) w.q(M.redWall, a, c, -3, 0);
  cub(b, M.rustDark, x0, -3, P.z1, x1, h, z1, E_ | W_);
  cub(b, M.roof, x0, h - 0.3, P.z1, x1, h - 0.3, z1, T_);
  if (lod < 2) {
    cub(b, M.redWall, x0, h - 0.3, z1 - 0.3, x1, h, z1, N_ | T_);
    for (const x of [x0, x1 - 0.3]) cub(b, M.redWall, x, h - 0.3, P.z1, x + 0.3, h, z1, E_ | W_ | T_);
    // a taller folded pier closing the east end
    w.box(M.rustDark, w.len - 4.5, w.len, 0, h + 0.6, 0, 0.6, BOX);
  }
  for (const [a, c, , top] of holes) {
    if (lod === 2) { w.q(M.lobby, a, c, 0, top, 0, -1); continue; }
    const o = -1;
    w.b.shade({ ao: w.deep(0, 1, 0.5) }, () => w.shell(null, M.rustDark, a, c, 0, top, 1, 0, M.rustDark, null));
    w.h(M.pavingDark, a, c, 0.1, o, 0.2);
    if (lod === 1) { w.q(M.lobby, a, c, 0, top, o, -1); continue; }
    b.shade({ glow: 0.8, phase: 1.1 }, () => {
      w.shell(M.inWood, M.inWall, a, c, 0.1, top, 4.6, o, M.inCeil, M.inFloor);
      shelves(w, a + 0.8, c - 0.8, o - 4.55, a, 1.5, 3);
      w.box(M.inDark, a + 1, c - 1, 0.1, 1.05, o - 3.6, o - 3, F | UP | LT | RT);
      for (let u = a + 1.4; u < c - 1; u += 4.6) table(w, u, o - 1.3);
      for (let u = a + 1.2; u < c - 0.8; u += 1.7) pendant(w, u, 2.6, o - 2.6, top);
    });
    glazing(w, a, c, 0.1, top, o, 1.6, [2.9]);
    doors(w, (a + c) / 2, 0.1, o + 0.02, 2, 2.6);
  }
  if (lod === 0) for (let u = 1.2; u < w.len - 4.6; u += 1.2) for (const s of subtract([u, u + 0.06, 0, h], holes)) w.box(M.rustDark, s[0], s[1], s[2], s[3], 0, 0.06, F | LT | RT);
}

/** Closed Wallich Street wall: steel and grey panels alternating with glass strips and rust bars. */
function streetWall(w: Wall) {
  const lod = w.b.lod, holes = holesOn(w, 'n'), { wall: top, top: head } = NORTH;
  const west = w.u(-71.5), east = w.u(-30);
  w.cut(M.darkClad, 0, w.len, -3, top, holes, lod === 0 ? -0.3 : 0);
  // continuous glass band
  w.cut(M.bandGlass, 0, w.len, top, head, holes, lod === 0 ? -0.25 : 0, top);
  if (lod === 2) return;
  for (const s of subtract([0, w.len, top, head], holes)) {
    w.box(M.fascia, s[0], s[1], top - 0.1, top + 0.15, -0.3, 0.25, F | UP | DN);
    if (lod === 0) for (let u = s[0] + 0.9; u < s[1]; u += 1.8) w.box(M.shopFrame, u - 0.05, u + 0.05, top, head, -0.25, -0.1, F | LT | RT);
  }
  for (const s of subtract([0, w.len, 0, top], holes)) {
    if (s[0] >= west - 0.1 || s[0] >= east - 0.1) {
      // dark horizontally jointed wall
      if (lod === 0) {
        w.q(M.darkClad, s[0], s[1], 0, top, 0);
        for (let y = 0.6; y < top; y += 0.6) w.box(M.fascia, s[0], s[1], y, y + 0.05, 0, 0.05, F | UP | DN);
        w.e(M.darkClad, s[0], 0, top, -0.3, 0, -1); w.e(M.darkClad, s[1], 0, top, -0.3, 0, 1);
      }
      continue;
    }
    const n = Math.max(1, Math.round((s[1] - s[0]) / 6.4)), pw = (s[1] - s[0]) / n;
    for (let i = 0; i < n; i++) {
      const a = s[0] + i * pw, solid = a + pw * 0.48, c = a + pw;
      const mat = i % 3 === 1 ? M.greyPanel : M.brushed;
      w.box(mat, a, solid, 0, top - 0.1, -0.3, i % 2 ? 0.25 : 0.12, lod === 0 ? F | LT | RT : F | LT | RT);
      w.q(M.stripGlass, solid, c, 0, top - 0.1, lod === 0 ? -0.2 : 0.03);
      if (lod === 0) {
        const m = (solid + c) / 2;
        w.box(M.shopFrame, m - 0.05, m + 0.05, 0, top, -0.2, -0.05, F | LT | RT);
        for (const [l, r, k] of [[solid, m, 0], [m, c, 1]]) for (let j = 0; j < 4; j++) {
          const y = 0.7 + j * 1.1 + (k ? 0.5 : 0) + (i % 2) * 0.15;
          if (y < top - 0.5) w.box(M.rustBar, l + 0.05, r - 0.05, y, y + 0.38, -0.2, 0.02, F | UP | DN);
        }
      } else for (let j = 0; j < 3; j++) w.q(M.rustBar, solid, c, 1 + j * 1.4, 1.4 + j * 1.4, 0.06);
    }
  }
}

export function podium(b: MeshBuilder) {
  const near = b.lod === 0, mid = b.lod < 2, split = -44;
  const S = wall(b, 's'), N = wall(b, 'n'), E = wall(b, 'e'), Wst = wall(b, 'w');

  // park side
  const sh = [...[...TERRACES, WINDOW, ATRIUM].map(([x0, x1, y0, y1]) => rect(S, x0, x1, y0, y1)), ...holesOn(S, 's')];
  const us = S.u(split);
  plinth(S, 's', 0, us, M.darkStone, SOUTH_LOW);
  plinth(S, 's', us, S.len, M.stone);
  mosaic(S, [0, us, SOUTH_LOW, P.low], sh, true);
  mosaic(S, [us, S.len, SHOP_H, P.top], sh, true);
  terrace(S, TERRACES[0]); pictureWindow(S, WINDOW); atrium(S, ATRIUM);
  annex(b);
  for (const bay of baysOn('s')) shopfront(S, bay, M.stone);
  face(b, M.stone, [[split, P.low, P.z1 - 6], [split, P.low, P.z1], [split, P.top, P.z1], [split, P.top, P.z1 - 6]]);
  lid(b, M.roof, { x0: P.x0 + 4, x1: split, z0: P.z1 - 6, z1: P.z1 }, P.low);
  // glazed pavilion on the setback
  const G = new Wall(b, [P.x0 + 4, P.z1 - 6], [split, P.z1 - 6]);
  curtainWall(G, [0, G.len, P.low, P.top], M.greenGlass, 1.2, 3.6);
  if (mid) G.box(M.band, 0, G.len, P.top - 0.3, P.top + 0.3, -0.4, 0.4, BOX);

  // west side: finned screen over the covered drop-off, with the timber hotel panel
  const w8 = Wst.u(8), wh = holesOn(Wst, 'w');
  plinth(Wst, 'w', 0, Wst.len, M.darkClad);
  const panel: Rect = [Wst.u(-20), Wst.u(-11), 8, P.top - 1.5];
  finScreen(Wst, [0, w8, SHOP_H, P.top], [...wh, panel], 0.6, [12, 16.5, 21, 25.5]);
  finScreen(Wst, [w8, Wst.len, SHOP_H, P.low], wh, 0.6, [12, 16.5, 21]);
  Wst.box(M.sofitel, panel[0], panel[1], panel[2], panel[3], -0.45, 0.15, mid ? BOX : F);
  if (mid) { rim(Wst, panel, 0.4, 0.5); Wst.box(M.band, 0, w8, P.top - 0.2, P.top + 0.4, -0.45, 0.3, BOX); Wst.box(M.band, w8, Wst.len, P.low - 0.2, P.low + 0.4, -0.45, 0.3, BOX); }
  if (near) {
    const l0 = Wst.u(16), l1 = Wst.len - 1;
    Wst.q(M.louvre, l0, l1, 0.5, 5.5, 0.12);
    for (let y = 0.6; y < 5.5; y += 0.4) Wst.box(M.fascia, l0, l1, y, y + 0.08, 0.1, 0.3, F | UP | DN);
    for (let u = l0; u <= l1; u += 3) Wst.box(M.brushed, u - 0.3, u + 0.3, 0, SHOP_H, 0, 0.4, F | LT | RT);
  }
  for (const bay of baysOn('w')) shopfront(Wst, bay, M.darkStone);
  face(b, M.stone, [[P.x0, P.low, 8], [P.x0 + 4, P.low, 8], [P.x0 + 4, P.top, 8], [P.x0, P.top, 8]]);

  // street side
  const n30 = N.u(SLATS.x1 + 1.5), n50 = N.u(SLATS.x0 - 1.5), glazed = 24.4, nh = holesOn(N, 'n');
  streetWall(N);
  mosaic(N, [0, n30, NORTH.top, glazed], []);
  curtainWall(N, [0, n30, glazed, P.top]);
  if (mid) N.box(M.frame, 0, n30, P.top - 0.4, P.top + 0.5, -0.5, 0.4, BOX);
  N.cut(M.upperGlass, n30, n50, NORTH.top, P.top, nh, 0, NORTH.top);
  if (near) for (const s of subtract([n30, n50, NORTH.top, P.top], nh)) {
    for (let u = s[0] + 0.75; u < s[1]; u += 1.5) N.box(M.mullion, u - 0.05, u + 0.05, s[2], s[3], 0, 0.25, F | LT | RT);
    for (let y = 11.5; y < P.top; y += 5.5) if (y > s[2]) N.box(M.mullion, s[0], s[1], y, y + 0.2, 0, 0.25, F | UP | DN);
  }
  mosaic(N, [n50, N.len, NORTH.top, P.top], []);
  slatPanel(N, N.u(SLATS.x1), N.u(SLATS.x0));
  for (const bay of baysOn('n')) shopfront(N, bay, M.darkClad);

  // east side: glazed flanks either side of the fin frame
  const [l0, l1] = span(E, LOBBY.z0, LOBBY.z1);
  for (const [a, c] of [[0, l0], [l1, E.len]]) {
    plinth(E, 'e', a, c, M.darkStone);
    curtainWall(E, [a, c, SHOP_H, P.top]);
    if (mid) {
      E.box(M.frame, a, c, SHOP_H - 0.6, SHOP_H + 0.3, -0.4, 0.6, BOX);
      E.box(M.frame, a, c, P.top - 0.4, P.top + 0.5, -0.4, 0.4, BOX);
    }
  }
  for (const bay of baysOn('e')) shopfront(E, bay, M.darkStone);
  finScreen(E, [l0, l1, LOBBY.h, P.top], [], 0.6, [LOBBY.h, 17.5, 23], true);
  if (mid) {
    E.box(M.frame, l0 - 0.8, l0, -1, P.top + 0.5, -0.5, 0.9); E.box(M.frame, l1, l1 + 0.8, -1, P.top + 0.5, -0.5, 0.9);
    E.box(M.frame, l0, l1, P.top - 0.8, P.top + 0.5, -0.5, 0.9);
  }
  eastLobby(E, l0, l1);
  if (mid) entranceCanopy(b);

  // roof with a pool deck in front of the hotel
  lid(b, M.roof, { x0: split, x1: P.x1, z0: P.z0, z1: P.z1 }, P.top);
  lid(b, M.roof, { x0: P.x0, x1: split, z0: P.z0, z1: 8 }, P.top);
  lid(b, M.stone, { x0: P.x0, x1: P.x0 + 4, z0: 8, z1: P.z1 }, P.low);
  cub(b, M.stone, P.x0 + 4, P.low, 8, P.x0 + 4, P.top, P.z1 - 6, W_);
  cub(b, M.deckWood, P.x0 + 4, P.top, 8, split, P.top, P.z1 - 6, T_);
  cub(b, M.deckWood, P.x0, P.top, -1, HOTEL.x1, P.top + 0.05, 8, T_);
  cub(b, M.pool, -68, P.top + 0.1, 4, -48, P.top + 0.1, 12, T_);
  if (mid) {
    for (const [x0, z0, x1, z1] of [[-68.4, 3.6, -47.6, 4], [-68.4, 12, -47.6, 12.4], [-68.4, 4, -68, 12], [-48, 4, -47.6, 12]]) cub(b, M.white, x0, P.top, z0, x1, P.top + 0.25, z1);
    // plant on the roof strip east of the deck
    cub(b, M.louvre, -42, P.top, -20, -34, P.top + 3, 4, SIDES); cub(b, M.roof, -42, P.top, -20, -34, P.top + 3, 4, T_);
  }
  if (near) for (let i = 0; i < 8; i++) {
    const x = -68 + i * 2.6;
    cub(b, M.timber, x, P.top, 14, x + 0.8, P.top + 0.3, 16);
    cub(b, M.canvas, x + 0.05, P.top + 0.3, 14.05, x + 0.75, P.top + 0.42, 15.95);
  }
}

/** Upright white frame filled with rows of staggered slats on the street front. */
function slatPanel(w: Wall, u0: number, u1: number) {
  const { y0, y1, th, rows } = SLATS, lod = w.b.lod, o = 1.8, m = lod === 2 ? F : BOX;
  const a = u0 + th, c = u1 - th, lo = y0 + th, hi = y1 - th, rh = (hi - lo) / rows;
  w.box(M.frame, u0, a, y0, y1, -0.2, o, m); w.box(M.frame, c, u1, y0, y1, -0.2, o, m);
  w.box(M.frame, a, c, hi, y1, -0.2, o, m); w.box(M.frame, a, c, y0, lo, -0.2, o, m);
  if (lod === 2) { w.q(M.slatFar, a, c, lo, hi, 0.1); return; }
  w.q(lod === 0 ? M.fascia : M.slatFar, a, c, lo, hi, 0.3);
  const nu = lod === 0 ? 28 : 14, du = (c - a) / nu;
  for (let r = 0; r < rows; r++) {
    const y = lo + r * rh;
    w.box(M.fascia, a, c, y, y + 0.25, 0.3, 1.3, F | UP | DN);
    for (let i = 0; i < nu; i++) {
      const l = a + i * du + du * 0.12, q = 0.7 + hash(i, r, 4) * 0.5, s = M.slats[Math.floor(hash(i, r, 8) * 5)];
      const top = y + rh - (i % 2 ? 0.5 : 0.1);
      w.box(s, l, l + du * 0.72, y + 0.25, top, 0.3, q, F | LT | RT | (lod === 0 ? UP : 0));
    }
  }
}

function eastLobby(w: Wall, t0: number, t1: number) {
  const { h, d } = LOBBY, b = w.b, front = -1.2, back = -d, y = 0.1, mid = (t0 + t1) / 2, top = 10.6;
  w.q(M.darkStone, t0, t1, -3, 0);
  if (b.lod === 2) { w.q(M.lobby, t0, t1, 0, h); return; }
  w.shell(null, M.hallCol, t0, t1, 0, h, -front, 0, M.hallCol, null);
  w.h(M.pavingDark, t0, t1, y, front, 0.5);
  // broad stone piers dividing the front into three bays
  const bw = (t1 - t0) / 3;
  for (const i of [1, 2]) w.box(M.hallCol, t0 + i * bw - 1.1, t0 + i * bw + 1.1, 0, h, front - 0.6, 0.3, F | LT | RT);
  for (const u of [t0, t1 - 1.2]) w.box(M.hallCol, u, u + 1.2, 0, h, front - 0.6, 0.3, F | LT | RT);
  for (let i = 0; i < 3; i++) {
    const m = t0 + (i + 0.5) * bw;
    w.box(M.white, m - 2.4, m + 2.4, 3.35, 4.05, front, front + 0.15, F | UP | DN | LT | RT);
  }
  if (b.lod === 1) { w.q(M.lobby, t0, t1, 0, h, front); return; }

  b.shade({ glow: (x) => 0.6 + 0.7 * Math.exp(-Math.max(0, P.x1 + front - x) / 5), phase: 1 }, () => {
    w.shell(M.hallStone, M.hallDark, t0, t1, y, h, d + front, front, M.hallCeil, M.hallFloor);
    // three freestanding pale stone blocks under coved light
    for (let i = 0; i < 3; i++) {
      const a = t0 + i * bw + 2, c = a + bw - 4, f = -11;
      w.box(M.hallStone, a, c, y, top, back, f, F | LT | RT);
      w.box(M.hallDark, a + 0.4, c - 0.4, top, h, back, f - 0.4, F | LT | RT);
      w.box(M.cove, a - 0.06, c + 0.06, top - 0.05, top + 0.18, back, f + 0.06, F | LT | RT);
      w.box(M.cove, a - 0.03, c + 0.03, y + 0.02, y + 0.1, back, f + 0.03, F | LT | RT);
      w.box(M.hallDark, a - 0.02, c + 0.02, y + 0.1, y + 0.5, back, f + 0.02, F | LT | RT);
    }
    // lift lobbies between the blocks
    for (const u of [t0 + bw, t0 + 2 * bw]) {
      w.q(M.hallWood, u - 1.2, u + 1.2, y, 4, back + 0.05);
      w.box(M.cove, u - 1.5, u + 1.5, 6, 6.12, back, back + 0.3, F | DN);
    }
    w.box(M.cove, t0, t1, top - 0.02, top + 0.1, back, back + 0.1, F);
    // linear ceiling joints
    for (let u = t0 + 1.5; u < t1; u += 1.5) w.h(M.hallDark, u - 0.04, u + 0.04, h - 0.02, back, front, true);
    // reception and gates
    w.box(M.hallDesk, mid - 2.2, mid + 2.2, y, y + 1.05, -9.6, -8.9, F | LT | RT | UP);
    w.q(M.lampDim, mid - 2.1, mid + 2.1, y + 0.06, y + 0.13, -8.88);
    for (const u of [t0 + bw, t0 + 2 * bw]) for (let i = -2; i <= 2; i++) w.box(M.steel, u + i * 1.1 - 0.1, u + i * 1.1 + 0.1, y, y + 1, -10.4, -9, F | UP | LT | RT);
  });
  for (let i = 0; i < 3; i++) {
    const a = t0 + i * bw + 1.1, c = a + bw - 2.2, m = (a + c) / 2;
    glazing(w, a, c, y, h, front, 1.95, [3.3, 7.6], M.lobbyFrame);
    doors(w, m, y, front + 0.03, 2.6, 2.9, M.lobbyFrame);
  }
}

/** Cantilevered glass canopy on deep steel ribs over the lobby. */
function entranceCanopy(b: MeshBuilder) {
  const near = b.lod === 0, x0 = P.x1, x1 = P.x1 + 10, z0 = LOBBY.z0 - 1.5, z1 = LOBBY.z1 + 1.5, y = 12.8;
  cub(b, near ? M.canopyGlass : M.canopyFar, x0, y, z0, x1, y, z1, near ? T_ : T_ | D_);
  for (let z = z0; z <= z1 + 0.01; z += near ? 1.65 : 3.3) member(b, M.lobbyFrame, [x0, y - 0.6, z], [x1, y - 0.35, z], 0.12, 0.6, 0.1, 0.35, true);
  for (let x = x0 + 2.5; x <= x1 + 0.01; x += near ? 2.5 : 5) cub(b, M.lobbyFrame, x - 0.08, y - 0.4, z0, x + 0.08, y, z1, E_ | W_ | D_);
  if (near) for (let z = z0 + 2.5; z < z1 - 1; z += 3.3) cub(b, M.lamp, x0 + 4.85, y - 0.43, z - 0.15, x0 + 5.15, y - 0.4, z + 0.15, D_);
  cub(b, M.paving, x0, 0.08, -26, x0 + 10, 0.08, 27, T_);
  b.block(M.white, P.x1 + 7.3, 0, -20, 0.6, 1.3, 8, { bevel: 0.05 });
}

export function hotel(b: MeshBuilder) {
  const H = HOTEL, k = { v0: H.y0 };
  const F_ = sides(b, fixed(H.x0 + 1.2, H.z0, H.x1, H.z1), 60, 38, 24);
  const glass = b.lod === 0 ? M.hotGlass : M.hotFar;
  const nF = Math.floor((H.top - H.y0) / H.f), yTop = H.y0 + nF * H.f, band = yTop - 2 * H.f;
  cub(b, M.hotWall, H.x0, P.top - 1, H.z0 - 0.6, H.x0 + 1.2, H.top, H.z1 + 1.9);
  for (const s of [F_.s, F_.n]) {
    const d = s.dir === 's' ? 1.8 : 0.9, a = 0.07, c = 0.96;
    s.q(glass, 0, a, H.y0, H.top, 0, k); s.q(glass, c, 1, H.y0, H.top, 0, k);
    s.q(glass, a, c, H.y0, band, 0, k); s.q(s.dir === 's' ? glass : M.louvre, a, c, band, yTop); s.q(glass, a, c, yTop, H.top, 0, k);
    if (b.lod < 2) for (let i = 1; i <= nF - 2; i++) {
      const y = H.y0 + i * H.f;
      s.bx(M.hotSlab, a, c, y - 0.15, y + 0.15, 0, d, 11);
      b.shade({ ao: 0.6 }, () => s.bx(M.shadeUnder, a, c, y - 0.15, y, 0, d, 4));
    }
    if (b.lod === 0) for (let i = 1; i < 19; i++) s.bx(M.mullion, i / 19 - 0.0015, i / 19 + 0.0015, H.y0, s.dir === 's' ? H.top : band, 0, 0.15, 9);
  }
  F_.e.q(M.hotGlass, 0, 1, H.y0, H.top, 0, k);
  const r: B4 = { x0: H.x0 + 1.2, x1: H.x1, z0: H.z0, z1: H.z1 };
  lid(b, M.roof, r, H.top);
  if (b.lod < 2) {
    for (const s of [F_.s, F_.n, F_.e]) s.bx(M.hotSlab, 0, 1, H.top, H.top + 1, -0.3, 0.1, 3);
    cub(b, M.louvre, -62, H.top, -18, -44, H.top + 2.5, -9, SIDES); cub(b, M.roof, -62, H.top, -18, -44, H.top + 2.5, -9, T_); cub(b, M.plant, -68, H.top, -16, -64, H.top + 1.5, -11);
    if (b.lod === 0) for (let i = 0; i < 4; i++) b.cylinder(M.plant, -59 + i * 4, H.top + 2.5, -13.5, 1.3, 0.8, 12);
  }
}
