// Podium of Chinatown Complex: the shop wing at the Smith and Trengganu junction, the colonnade along
// upper Smith Street, the entrance on Kreta Ayer Square and the plainer walls behind.
import * as THREE from 'three';
import { M, S, STRIDE, scaleHex, type G, type V } from '../../stretch/dress/geo';
import { CLAD, CONC, F, GREEN, RED, TRIM, card, chequer, deck, edge, flank, inside, lantern, mark, outside, photo, print, rail, relight, sheet, steps, tube, type Bulb, type Ctx, type Hole } from './kit';
import { blade, poster, shop, signboard, suitcase, type Trade } from './shops';

type P = [number, number];
const TOP = 12.6, Y = 0.9, C = 4.9;
const WARM = 0xffc890;

/** Outline of the podium in the frame `F`, counter-clockwise seen from above. */
const OUTLINE: P[] = [
  [-18, 0], [18, 0], [20.6, -3], [21.2, -41.5], [-5.4, -41.6], [-5.3, -46.1], [-27, -47], [-26.8, -63.8], [-32.6, -63.7], [-32.5, -67],
  [-37.3, -67], [-37.4, -71.6], [-33.8, -71.6], [-34, -111], [-72, -111], [-73.6, -107.4], [-72.8, 9], [-32.4, 9], [-32.6, -38], [-21.9, -38], [-21.8, -28.3], [-18.1, -28.3],
];
const REAR: P[] = [[-26.8, -46.5], [6.3, -45.9], [11.8, -47.9], [14.5, -49.7], [16.4, -52.3], [17.8, -56.3], [19.1, -104.6], [9.6, -106.2], [6.2, -108], [3.4, -107.2], [-21.7, -112.1], [-25.4, -107], [-24.1, -104], [-26.5, -63.7]];

function slab(c: Ctx, pts: P[], y: number) {
  const g = c.g; g.f = F;
  const tris = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p[0], p[1])), []);
  g.m(M.roof, 0x7c7a76);
  for (const [a, b, d] of tris) {
    const A: V = [pts[a][0], y, pts[a][1]], B: V = [pts[b][0], y, pts[b][1]], D: V = [pts[d][0], y, pts[d][1]];
    const ny = (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]);
    if (ny > 0) g.tri(A, B, D); else g.tri(A, D, B);
  }
}

/** Coping and a low parapet along the roof edge. */
function coping(c: Ctx, x0: number, x1: number, y: number, z = 0) {
  const g = c.g;
  g.m(M.paint, TRIM, 0, 0.6).bx(x0, y - 0.05, z - 0.3, x1, y + 0.25, z + 0.3, c.lod ? 4 | 32 : 32);
}

/** Thin wave-shaped sheet canopy hung on cables, with lamps beneath. */
function canopy(c: Ctx, x0: number, x1: number, y: number, z: number, d: number, pitch: number) {
  const g = c.g, L = x1 - x0, n = Math.max(1, Math.round(L / pitch)), seg = c.lod ? n * 2 : n * (c.hi ? 12 : 8);
  const at = (u: number, v: number, dy = 0): V => [x0 + u * L, y + 0.17 * Math.cos(u * n * 2 * Math.PI) - 0.22 * v + dy, z + v * d];
  g.m(M.paint, 0xc4c4c0, 0, 0.5).grid(seg, 1, (u, v) => at(u, 1 - v), L, d);
  g.m(M.paint, 0xb0b0ac, 0, 0.5).grid(seg, 1, (u, v) => at(u, 1, -0.1 + v * 0.12), L, 0.12);
  if (!c.lod) {
    // Curved ribs under the sheet, as on the real wave canopy.
    g.m(M.paint, 0x8e8e8a, 0.03, 0.5);
    g.grid(seg, 1, (u, q) => at(u, 0.3, -0.18 + q * 0.12), L, 0.12, true);
    for (let i = 1; i < n * 3; i++) if (i % 3) g.bar(at(i / (n * 3), 0, -0.12), at(i / (n * 3), 0.98, -0.12), 0.05, 0.1);
  }
  inside(g, WARM, c.look.shop * 0.5);
  const from = mark(c);
  g.m(M.paint, 0xc8c4bc, 0, 0.6).grid(seg, 2, (u, v) => at(u, v, -0.06), L, d);
  const bulbs: Bulb[] = [];
  for (let i = 0; i < n; i++) { const q = at((i + 0.5) / n, 0.5); bulbs.push({ at: [q[0], q[1] - 0.8, q[2]], k: 1.2, r: 2.6 }); }
  relight(c, from, bulbs, 0.35);
  outside(g);
  for (let i = 0; i < n; i++) { const q = at((i + 0.5) / n, 0.55); tube(g, q[0], q[1] - 0.35, q[2], 1.3, 0xfff4e8, 3); }
  if (c.lod) return;
  for (let i = 0; i <= n; i++) {
    const u = i / n, p = at(u, 0.92);
    g.metal(0x9a9c9e, 0.5).bar([p[0], y + 1.6, z + 0.1], p, 0.03);
    g.m(M.paint, 0x9a9c9a).bar(at(u, 0, -0.12), at(u, 1, -0.12), 0.06, 0.1);
  }
}

/** Green balcony with pierced panels and a round medallion in each bay. */
function balcony(c: Ctx, x0: number, x1: number, y: number, d: number) {
  const g = c.g;
  g.m(M.paint, GREEN, 0, 0.6).bx(x0, y - 0.5, 0, x1, y + 0.12, d, 32, 0.85);
  const n = Math.round((x1 - x0) / 1.9), w = (x1 - x0) / n;
  g.bx(x0, y + 1.02, d - 0.1, x1, y + 1.12, d, 0);
  for (let i = 0; i <= n; i++) g.box(x0 + i * w, y + 0.12, d - 0.06, 0.14, 1.12, 0.14, 8);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w + 0.1, b = a + w - 0.2;
    if (c.lod) g.m(M.perforated, scaleHex(GREEN, 0.9)).bx(a, y + 0.22, d - 0.08, b, y + 0.98, d - 0.04, 12 | 32);
    else card(c, 'lattice', a, y + 0.2, b, y + 1.0, d - 0.05, 0.05, S.cut, 0xc8d0cc);
    g.m(M.paint, GREEN, 0, 0.6);
  }
  for (const x of [x0, x1]) g.bx(x - 0.04, y + 0.12, 0, x + 0.04, y + 1.1, d, 8);
}

/** Stall seen from afar, drawn without the atlas so distant levels take one draw. */
function farStall(c: Ctx, x0: number, x1: number, y: number, z: number, i: number, k: number) {
  c.g.m(S.room, i % 2 ? 0xffd8b0 : 0xffe8d0, k * (1.0 + 0.2 * ((i * 7) % 3)), 44 + (i % 4) + 0.7).panel(x0, y + 0.9, x1, y + 2.6, z + 0.03);
}

/** Hawker stall on a back wall facing +z. */
function stall(c: Ctx, x0: number, x1: number, y: number, z: number, i: number, open: boolean) {
  const g = c.g, k = c.look.shop;
  if (!open) { g.m(S.roller, 0x84868a).panel(x0 + 0.1, y, x1 - 0.1, y + 2.3, z + 0.03); return; }
  if (c.lod) { farStall(c, x0 + 0.12, x1 - 0.12, y, z, i, k); return; }
  photo(c, `k${i % 3}`, x0 + 0.12, y + 0.95, x1 - 0.12, y + 2.3, z + 0.03, 0.55, 2, 1, [0, 0.3, 1, 1]);
  g.m(M.tile, 0xc8c0b0).bx(x0, y, z, x0 + 0.12, y + 3.0, z + 0.95, 32 | 12);
  photo(c, `menu${i % 2}`, x0 + 0.3, y + 1.95, x1 - 0.3, y + 2.3, z + 0.3, 0.5, 1, 1);
  g.m(M.tile, 0xa8a498).bx(x0 + 0.1, y, z + 0.45, x1 - 0.1, y + 0.95, z + 0.95, 32 | 8);
  g.m(M['steel-brushed'], 0xb0b0b0).bx(x0 + 0.1, y + 0.95, z + 0.45, x1 - 0.1, y + 1.0, z + 1.0, 32 | 8);
  photo(c, 'trays', x0 + 0.25, y + 1.0, x1 - 0.25, y + 1.35, z + 0.85, 0.22, 1, 1);
  print(c, `stall${i % 8}`, x0 + 0.1, y + 2.32, x1 - 0.1, y + 2.32 + Math.min(0.7, (x1 - x0 - 0.2) / 4.4), z + 0.6, c.look.sign * 1.5, 0xffffff, S.screen);
}

function seats(c: Ctx, x: number, y: number, z: number) {
  const g = c.g;
  g.m(M.paint, 0xc8b890).box(x, y + 0.72, z, 1.3, 0.05, 0.8, 0); g.m(M['steel-dark'], 0x444444).box(x, y, z, 0.1, 0.72, 0.1, 12);
  g.m(M.paint, 0xb85a3a);
  for (const s of [-0.35, 0.35]) for (const q of [-0.65, 0.65]) g.box(x + s, y + 0.4, z + q, 0.3, 0.05, 0.3, 8);
}

/**
 * Open upper hall cut `d` deep into the wall between x0 and x1: beams, lamps in pools and a row of stalls
 * at the back.
 */
function hall(c: Ctx, x0: number, x1: number, y0: number, y1: number, d: number, bays: number, seed = 0, o: { floor?: number; gain?: number; tables?: boolean } = {}) {
  const { g, r, look } = c, w = (x1 - x0) / bays, k = look.shop * look.hall * (o.gain ?? 1), zf = 0;
  inside(g, WARM, k);
  const from = mark(c), bulbs: Bulb[] = [];
  const fine = !c.lod, bz = Math.min(-d * 0.45, (o.floor ?? 0) - 0.6);
  g.m(M.concrete, 0xa8a49c); deck(g, x0, -d, x1, zf, y1, true, fine ? bays * 3 : bays, fine ? 3 : 1);
  g.m(M.plaster, 0xb8ae9c); sheet(g, x0, y0, x1, y1, -d, fine ? bays * 2 : 1, fine ? 2 : 1);
  g.m(M.plaster, 0xc0ae88); flank(g, x0, y0, y1, -d, zf, 1, fine ? 3 : 1, 1); flank(g, x1, y0, y1, -d, zf, -1, fine ? 3 : 1, 1);
  g.m(M.tile, 0x8a847a); deck(g, x0, -d, x1, o.floor ?? 0, y0, false, fine ? bays * 2 : 1, fine ? 2 : 1);
  for (let i = 0; i < bays; i++) {
    const a = x0 + i * w, m = a + w / 2, q = r.r(0.7, 1.2);
    bulbs.push({ at: [m, y1 - 1.0, -d * 0.62], k: 1.3 * q, r: Math.max(4.5, w * 1.1) });
    if (d > 5) bulbs.push({ at: [m, y1 - 1.0, -d * 0.25], k: 0.8 * q, r: Math.max(4, w) });
    const n = w > 4.5 ? 2 : 1;
    for (let j = 0; j < n; j++) stall(c, a + (j * w) / n, a + ((j + 1) * w) / n, y0, -d, seed + i * 3 + j, r.p(0.9));
    if (fine && y1 - y0 > 4.2) {
      // A second tier of boards fills the tall wall over the stalls.
      print(c, `sign${[10, 8, 14][(i + seed) % 3]}`, m - 1.5, y0 + 3.15, m + 1.5, y0 + 3.75, -d + 0.05, look.sign * 1.1, 0xffffff, S.screen);
    }
    if (fine) {
      g.m(M.concrete, 0x9c988e);
      if (i) g.bx(a - 0.18, y1 - 0.55, -d, a + 0.18, y1, zf - 0.05, 4 | 32);
      if (i && d > 4) g.m(M.plaster, 0xc8c0b0).bx(a - 0.25, y0, bz - 0.25, a + 0.25, y1 - 0.5, bz + 0.25, 12 | 32);
      if (o.tables) { const tz = -d + 2.3; seats(c, m - w * 0.22, y0, tz); seats(c, m + w * 0.22, y0, tz + 0.2); }
      if (o.tables) fan(g, m - w * 0.25, y1, bz + 0.9);
    }
    tube(g, m, y1 - 0.6, -d * 0.62, 1.3, 0xffe4c0, 2.6 * q);
    if (fine && d > 5) tube(g, m, y1 - 0.6, -d * 0.25, 1.3, 0xffe4c0, 2.2 * q);
  }
  if (fine) {
    g.m(M.concrete, 0x9c988e).bx(x0, y1 - 0.45, bz - 0.15, x1, y1, bz + 0.15, 4 | 3);
    if (o.tables) {
      // Secondary beams and a run of ducting break up the soffit seen from the street.
      for (let i = 0; i < bays; i++) { const a = x0 + (i + 0.5) * w + 0.9; g.m(M.concrete, 0x9c988e).bx(a - 0.12, y1 - 0.35, -d, a + 0.12, y1, zf - 0.05, 4 | 32); }
      g.m(M.aluminium, 0xa4a6a6, 0, 0.45).bx(x0, y1 - 0.95, -d + 0.5, x1, y1 - 0.55, -d + 1.2, 4 | 3);
      g.m(M.paint, 0x8a3a2c).bx(x0, y1 - 0.7, -d * 0.42, x1, y1 - 0.62, -d * 0.42 + 0.08, 4 | 3);
    }
  }
  if (fine && o.tables) {
    // Stalls on the end walls too, so the hall reads full from an angle.
    const L = g.f.at(x0, 0, 0, Math.PI / 2), R = g.f.at(x1, 0, 0, -Math.PI / 2), e = (o.floor ?? 0) - 0.3;
    const span = Math.min(0.75, (d - 1.0 + e) / 5.8);
    g.in(L, () => photo(c, 'rowRed', -e, y0, d - 1.0, y0 + 2.9, 0.04, 0.3, 2, 1, [1 - span, 0, 1, 1]));
    g.in(R, () => photo(c, 'rowGreen', -d + 1.0, y0, e, y0 + 2.9, 0.04, 0.3, 2, 1, [0, 0, span, 1]));
    if (y1 - y0 > 4.2) {
      // Boards high on the end walls, seen along the gallery from the street.
      const mid = (d - 1.0 - e) / 2;
      g.in(L, () => { print(c, 'sign10', mid - 1.5, y0 + 3.1, mid + 1.5, y0 + 3.7, 0.05, look.sign * 1.2, 0xffffff, S.screen); photo(c, 'menu1', -e + 0.1, y0 + 2.2, d - 1.1, y0 + 2.8, 0.06, 0.5, 1, 1); });
      g.in(R, () => print(c, 'sign8', -mid - 1.5, y0 + 3.1, -mid + 1.5, y0 + 3.7, 0.05, look.sign * 1.2, 0xffffff, S.screen));
    }
  }
  relight(c, from, bulbs, 0.22);
  outside(g);
}

/** Ceiling fan. */
function fan(g: G, x: number, y: number, z: number) {
  g.flat(0x6a6a66).bx(x - 0.02, y - 0.7, z - 0.02, x + 0.02, y, z + 0.02, 12);
  g.bx(x - 0.12, y - 0.82, z - 0.12, x + 0.12, y - 0.7, z + 0.12, 0);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + x; g.bar([x, y - 0.78, z], [x + Math.cos(a) * 0.7, y - 0.78, z + Math.sin(a) * 0.7], 0.14, 0.02); }
}

function column(c: Ctx, x: number, z: number, y0: number, y1: number, r = 0.28) {
  c.g.m(M.paint, RED, 0, 0.55).cyl(x, y0, z, r, y1 - y0, c.lod ? 8 : 14, r, false);
}

/** Row of shops behind a covered walkway, in the current frame. */
function shopRow(c: Ctx, x0: number, x1: number, trades: Trade[], depth = 2.2, out = 0.9, seed = 0, lite = false) {
  const g = c.g, n = trades.length, w = (x1 - x0) / n, z = -depth, h = 2.85, k = c.look.shop;
  g.m(M.granite, 0x8e8c88).bx(x0, -0.4, -depth, x1, Y, out, 8 | 32 | 4, 0.7);
  inside(g, WARM, k * 0.55);
  const from = mark(c), bulbs: Bulb[] = [];
  g.m(M.tile, 0x9a948a); deck(g, x0, z, x1, out, Y, false, c.lod ? 1 : n * 2, c.lod ? 1 : 2);
  g.m(M.concrete, 0xa8a49c); deck(g, x0, z, x1, 0, C, true, c.lod ? 1 : n * 2, c.lod ? 1 : 2);
  g.m(M.plaster, 0xa8a49c); flank(g, x0, Y, C, z, 0, 1, 1, 1); flank(g, x1, Y, C, z, 0, -1, 1, 1);
  trades.forEach((t, i) => {
    const a = x0 + i * w, b = a + w;
    g.m(M.plaster, (i + seed) % 3 === 1 ? 0x5e9a84 : 0xa8a49a);
    g.panel(a, Y + h, b, C, z); g.panel(a, Y, a + 0.25, Y + h, z); g.panel(b - 0.25, Y, b, Y + h, z);
    if (!c.lod && i) g.m(M.concrete, 0x9c988e).bx(a - 0.15, C - 0.4, z, a + 0.15, C, 0, 4 | 16 | 32);
    if (t !== 'shut') bulbs.push({ at: [(a + b) / 2, Y + 1.8, z + 0.5], k: 1.1, r: 3.8 });
    if (!c.lod) signboard(c, t, i + seed, a + 0.4, b - 0.4, Y + h + 0.1, Y + h + 0.9, z + 0.14);
  });
  relight(c, from, bulbs, 0.4);
  outside(g);
  g.m(M.concrete, 0xa8a49c).bx(x0, C - 0.35, -0.7, x1, C + 0.05, 0.1, 4 | 32, 0.8);
  trades.forEach((t, i) => {
    const a = x0 + i * w;
    shop(c, t, i + seed, a + 0.25, a + w - 0.25, Y, h, z, t === 'passage' ? 8 : 4.5, lite);
    column(c, a + (i === 0 ? 0.3 : 0), -0.35, Y, C - 0.3);
  });
  column(c, x1 - 0.3, -0.35, Y, C - 0.3);
}

/** Soft light from the shops and street lamps washing up the cladding. */
function wash(c: Ctx, from: number, y: number, reach = 5, gain = 1) {
  const k = c.look.spill * gain; if (k <= 0) return;
  const a = c.g.b.a;
  for (let i = from * STRIDE; i < c.g.b.n * STRIDE; i += STRIDE) {
    if (a[i + 15] > 0.5) continue;
    const t = Math.max(0, 1 - (a[i + 1] - F.o[1] - y) / reach);
    const pool = 0.55 + 0.45 * Math.sin((a[i] + a[i + 2]) * 0.4);
    a[i + 13] = k * (0.12 + t * t * pool);
  }
}

/** Tall slot cut through the cladding, with a little eave and a rail. */
function slot(c: Ctx, [a, b, y0, y1]: Hole, i: number) {
  const g = c.g, d = 1.6;
  inside(g, WARM, c.look.shop * c.look.hall * 0.45, 0.7);
  g.m(M.paint, CLAD[3]);
  g.quad([a, y0, 0.15], [a, y0, -d], [a, y1, -d], [a, y1, 0.15], 0.7, 0.7);
  g.quad([b, y0, -d], [b, y0, 0.15], [b, y1, 0.15], [b, y1, -d], 0.7, 0.7);
  g.under(a, -d, b, 0.15, y1, 0.6); g.top(a, -d, b, 0.15, y0, 0.8);
  inside(g, WARM, c.look.shop * c.look.hall * 0.7);
  g.m(M.plaster, 0x9a8e7a).panel(a, y0, b, y1, -d);
  if (c.lod) farStall(c, a + 0.1, b - 0.1, y0, -d, i, c.look.shop * 0.8);
  else {
    photo(c, `k${i % 3}`, a + 0.1, y0 + 0.9, b - 0.1, y0 + 2.5, -d + 0.03, 0.4, 2, 1, [0, 0.25, 1, 1]);
    g.m(M.tile, 0xa8a498).bx(a + 0.1, y0, -d, b - 0.1, y0 + 0.95, -d + 0.5, 32 | 8);
    print(c, `stall${(i * 3 + 1) % 8}`, a + 0.15, y0 + 2.55, b - 0.15, y0 + 2.55 + (b - a - 0.3) / 4.4, -d + 0.1, c.look.sign * 1.2, 0xffffff, S.screen);
  }
  tube(g, (a + b) / 2, y1 - 0.3, -d * 0.6, 1.0, 0xfff0dc, 2.4);
  outside(g);
  rail(c, a, b, y0, -0.1, GREEN, 1.0, 0.25);
  if (!c.lod) eave(c, a - 0.4, b + 0.4, y1 - 0.5, 1.3, 0.45);
}

/** Sloping sheet eave on brackets. */
function eave(c: Ctx, x0: number, x1: number, y: number, d: number, rise: number) {
  const g = c.g;
  g.m(M.corrugated, 0xa8aaa8, 0, 0.5).quad([x0, y, d], [x1, y, d], [x1, y + rise, 0], [x0, y + rise, 0]);
  g.m(M.paint, 0xb8b8b4).panel(x0, y - 0.22, x1, y + 0.04, d);
  inside(g, WARM, c.look.shop * c.look.hall * 0.8);
  g.m(M.paint, 0xb0aca4).quad([x0, y + rise - 0.2, 0], [x1, y + rise - 0.2, 0], [x1, y - 0.2, d], [x0, y - 0.2, d]);
  outside(g);
  g.m(M.paint, 0x8a8c8a);
  g.tri([x1, y - 0.14, d], [x1, y + rise - 0.14, 0], [x1, y + rise, 0]); g.tri([x1, y - 0.14, d], [x1, y + rise, 0], [x1, y, d]);
  g.tri([x0, y - 0.14, d], [x0, y + rise, 0], [x0, y + rise - 0.14, 0]); g.tri([x0, y - 0.14, d], [x0, y, d], [x0, y + rise, 0]);
  if (c.lod) return;
  const n = Math.max(1, Math.round((x1 - x0) / 2.4));
  for (let i = 0; i <= n; i++) { const x = x0 + 0.2 + ((x1 - x0 - 0.4) * i) / n; g.bar([x, y - 0.7, 0.1], [x, y - 0.16, d - 0.15], 0.1, 0.14); }
}

/** Dark shadow gaps and upright mullions that divide the real cladding into bays. */
function bands(c: Ctx, x0: number, x1: number, holes: Hole[]) {
  if (c.lod) return;
  const g = c.g, clear = (a: number, b: number, y0: number, y1: number) => !holes.some((h) => h[0] < b && h[1] > a && h[2] < y1 && h[3] > y0);
  for (let x = x0; x < x1 - 0.1; x += 3) {
    for (const y of [C + 3.85]) if (clear(x, x + 3, y, y + 0.22)) g.flat(0x24262a, 0.7).panel(x + 0.1, y, x + 2.9, y + 0.2, 0.22);
    if (x > x0 && clear(x - 0.1, x + 0.1, C, TOP)) g.m(M.paint, 0x6a6c70, 0, 0.5).bx(x - 0.05, C + 0.3, 0.1, x + 0.05, TOP, 0.26, 32 | 12);
  }
}

/** The wing facing down Smith Street. */
function wing(c: Ctx) {
  const g = c.g; g.f = F;
  const x0 = -18, x1 = 18, G0 = -12, G1 = 9, GY = 6.6, GT = 11.0;
  const trades: Trade[] = ['perfume', 'luggage', 'textile', 'passage', 'lanterns', 'toys', 'tea'];
  shopRow(c, x0, x1, trades);
  const holes: Hole[] = [[G0, G1, GY - 0.4, GT], [12, 15, 6.8, 11.0]];
  const from = g.b.n;
  chequer(c, x0, C, x1, TOP, 0, 3.0, 1.93, 0, holes);
  wash(c, from, C);
  coping(c, x0 - 0.2, x1, TOP);
  // Open gallery over the middle bays, with its balcony and a projecting eave.
  hall(c, G0, G1, GY, GT, 4.2, 4, 1, { tables: true, gain: 1.2 });
  g.m(M.paint, GREEN).panel(G0, GY - 0.4, G1, GY, 0);
  for (let i = 0; i <= 4; i++) column(c, G0 + 0.4 + ((G1 - G0 - 0.8) * i) / 4, 0.3, GY, GT + 0.2, 0.3);
  if (!c.lod) {
    // Lanterns strung along the gallery.
    g.flat(0x2a2a2a).bx(G0, GT - 0.62, -0.5, G1, GT - 0.6, -0.48, 12);
    for (let i = 0; i < 16; i++) lantern(g, G0 + 0.9 + i * ((G1 - G0 - 1.8) / 15), GT - 0.85, -0.5, 0.22, i % 3 === 1 ? 0xd88a20 : 0xc82a14, 0.9);
  }
  bands(c, x0, x1, holes);
  balcony(c, G0 - 0.3, G1 + 0.3, GY, 1.2);
  eave(c, G0 - 1, G1 + 1, GT - 0.15, 2.0, 0.8);
  slot(c, holes[1], 1);
  canopy(c, x0, x1, C + 0.1, 0.15, 1.7, 4.0);
  // Steps up at both ends and railings between.
  steps(g, x0 + 0.5, x0 + 5, 0.9, Y, 4, 0.28); steps(g, 13, 17.5, 0.9, Y, 4, 0.28);
  rail(c, x0 + 5, 13, Y, 0.85, 0x3e7a58, 1.0, 0.45);
  if (!c.lod) {
    inside(g, WARM, c.look.shop * 0.5);
    const at: [number, number][] = [[-12.2, 0], [-7.4, 1], [-2.6, 3], [1.6, 4], [8.4, 1], [11.8, 2]];
    for (const [x, i] of at) poster(c, x, Y, 0.6, i, 0.45 + c.r.r(-0.2, 0.2), 0.95);
    for (let i = 0; i < 5; i++) suitcase(g, -12.0 + 0.9 + i * 0.55, Y, -1.2 - (i % 2) * 0.35, 0.6 + (i % 3) * 0.1, [0x7c8088, 0x3e6a78, 0x2a2a2e, 0xb0909a, 0x6a6e74][i]);
    outside(g);
    for (let i = 0; i < 6; i++) lantern(g, 3.0 + i * 0.75, C - 0.75 - (i % 2) * 0.3, -1.3, 0.2, i % 3 === 1 ? 0xd88a20 : 0xc82a14, 0.7);
    [[10.6, 2], [16.6, 0], [-15, 4]].forEach(([x, i]) => blade(c, x, 6.8, 0.2, i, 1.25));
  }
}

/** Two-storey colonnade with tall red piers, as on the outer sides of the podium. */
function colonnade(c: Ctx, x0: number, x1: number, bays: number, top: number, o: { clad?: boolean; depth?: number; seed?: number; trades?: Trade[]; lite?: boolean } = {}) {
  const g = c.g, D = o.depth ?? 4, w = (x1 - x0) / bays, H = 8.6, MZ = 4.9, k = c.look.shop, seed = o.seed ?? 0;
  const trades = o.trades ?? (['gifts', 'shut', 'tea', 'textile', 'passage', 'lanterns', 'shut'] as Trade[]);
  const tr = (i: number) => trades[(i + seed) % trades.length];
  g.m(M.granite, 0x8e8c88).bx(x0, -0.4, -D, x1, Y, 0.3, 8 | 32 | 4, 0.7);
  inside(g, WARM, k * 0.55);
  const from = mark(c), bulbs: Bulb[] = [];
  g.m(M.tile, 0x9a948a); deck(g, x0, -D, x1, 0.3, Y, false, c.lod ? 1 : bays * 2, c.lod ? 1 : 2);
  g.m(M.plaster, 0xc0ae88); flank(g, x0, Y, MZ, -D, 0, 1, 1, 1); flank(g, x1, Y, MZ, -D, 0, -1, 1, 1);
  // Mezzanine set back behind the piers.
  g.m(M.plaster, 0xcfc6b0); sheet(g, x0, MZ - 0.7, x1, MZ + 0.1, -D + 1.6, c.lod ? 1 : bays * 2, 1);
  g.m(M.concrete, 0xa8a49c); deck(g, x0, -D, x1, -D + 1.6, MZ - 0.7, true, c.lod ? 1 : bays * 2, 1);
  for (let i = 0; i < bays; i++) {
    const a = x0 + i * w, b = a + w, t = tr(i);
    g.m(M.plaster, 0xb0a898).panel(a, Y + 2.8, b, MZ - 0.7, -D);
    g.panel(a, Y, a + 0.3, Y + 2.8, -D); g.panel(b - 0.3, Y, b, Y + 2.8, -D);
    if (t !== 'shut') bulbs.push({ at: [(a + b) / 2, Y + 2, -D + 0.8], k: 1.2, r: 4.5 });
    if (!c.lod && !o.lite) signboard(c, t, i + seed, a + 0.8, b - 0.8, Y + 2.85, MZ - 0.72, -D + 0.14);
  }
  relight(c, from, bulbs, 0.4);
  outside(g);
  for (let i = 0; i < bays; i++) shop(c, tr(i), i + seed, x0 + i * w + 0.3, x0 + (i + 1) * w - 0.3, Y, 2.8, -D, 3.5, o.lite);
  // Upper hall.
  hall(c, x0, x1, MZ, H, o.lite ? D + 3 : D + 2.2, bays, seed + 2, { tables: !o.lite, floor: -D + 1.6, gain: o.lite ? 0.8 : 1.05 });
  inside(g, WARM, k * 0.5);
  rail(c, x0, x1, MZ + 0.1, -D + 1.55, 0xa83a30, 0.95, o.lite ? 0.5 : 0.25);
  if (!o.lite && !c.lod) {
    for (let i = 0; i < bays; i++) {
      const m = x0 + (i + 0.5) * w;
      // Banners on the mezzanine fascia.
      if (i === 3) print(c, 'sign10', m - 1.4, MZ - 0.6, m + 1.4, MZ - 0.04, -D + 1.63, c.look.sign * 0.9, 0xffffff, S.screen);
      g.m(M.paint, 0x8a3a30).panel(x0 + i * w, MZ - 0.7, x0 + (i + 1) * w, MZ - 0.63, -D + 1.62);
      // Cross beams under the soffit.
      g.m(M.concrete, 0x9c988e).bx(x0 + i * w - 0.2, H - 0.6, -D, x0 + i * w + 0.2, H, 0, 4 | 32);
      g.m(M.concrete, 0x9c988e).bx(x0 + i * w - 0.15, MZ - 1.0, -D, x0 + i * w + 0.15, MZ - 0.7, -D + 1.55, 4 | 32 | 16);
      tube(g, m, MZ - 0.72, -D + 0.8, 1.4, 0xffe0b8, 3);
      if (i > 1) for (let q = -2; q <= 2; q++) lantern(g, m + q * 1.0, H - 0.75, -1.2, 0.24, q % 2 ? 0xd88a20 : 0xc82a14, 0.9);
    }
  }
  outside(g);
  if (o.clad) {
    // The building's name hung between the piers, as at the main entrance.
    const m = x0 + 1.5 * w;
    g.flat(0x141414).bx(m - 2.5, MZ - 0.75, -0.5, m + 2.5, MZ + 0.4, -0.25, 0);
    if (c.lod) g.glow(0xc8a060, 0.3).panel(m - 2.0, MZ - 0.3, m + 2.0, MZ + 0.1, -0.24);
    else print(c, 'name', m - 2.45, MZ - 0.7, m + 2.45, MZ + 0.35, -0.24, c.look.sign * 1.3, 0xffffff, S.screen);
    if (!c.lod) { blade(c, x0 + 2 * w, 6.0, 0, 1, 1.3); blade(c, x0 + 3 * w, 6.0, 0, 4, 1.3); }
  }
  for (let i = 0; i <= bays; i++) {
    const x = Math.min(x1 - 0.4, Math.max(x0 + 0.4, x0 + i * w));
    g.m(M.paint, RED, 0, 0.6).bx(x - 0.4, Y, -0.8, x + 0.4, H, 0, 12, 0.8);
    if (!c.lod && !o.lite) {
      g.m(M.granite, 0x7a746c).bx(x - 0.45, Y, -0.85, x + 0.45, Y + 0.4, 0.05, 8);
    }
    if (!c.lod && (i % 2 === 1 || !o.lite)) { const sy = o.clad ? 3.3 : 3.6; g.flat(0x1a1a1a).box(x, sy, 0.2, 0.3, 0.08, 0.3, 0); g.glow(0xffc080, 2).box(x, sy - 0.45, 0.2, 0.22, 0.45, 0.22, 4); }
  }
  if (o.clad) { const f0 = g.b.n; chequer(c, x0, H, x1, top, 0, 3.0, 2.0, seed); wash(c, f0, H, 4); }
  else banded(c, x0, x1, H, top);
  coping(c, x0, x1, top);
}

/** White horizontal bands over dark louvres. */
function banded(c: Ctx, x0: number, x1: number, y0: number, y1: number) {
  const g = c.g, n = Math.max(1, Math.round((y1 - y0) / 2.1)), h = (y1 - y0) / n;
  for (let j = 0; j < n; j++) {
    const y = y0 + j * h;
    g.m(M.concrete, 0xc8c6c0).bx(x0, y, -0.4, x1, y + h * 0.62, 0.15, 32);
    g.m(M.louvre, 0x4a4c4e).panel(x0, y + h * 0.62, x1, y + h, -0.35, 0.6, 0.5);
  }
}

/** Plain rear wall. */
function plain(c: Ctx, L: number, top: number, colour: boolean) {
  const g = c.g;
  if (colour) chequer(c, 0, 4.5, L, top, 0, 3.4, 2.1);
  else banded(c, 0, L, 4.5, top);
  g.m(M.concrete, CONC).panel(0, -0.4, L, 4.5, 0, 0.7, 1);
  if (c.lod < 2 && L > 6) for (let x = 1; x + 4 < L; x += 6) {
    if (c.r.p(0.4)) g.m(S.room, WARM, 1.2, 16 + c.r.i(4) + 0.7).panel(x, 0.6, x + 4, 3.4, 0.05);
    else g.m(S.roller, 0x8a8c8c).panel(x, 0.6, x + 4, 3.4, 0.05);
  }
}

/** Kitchen exhaust ducts and plant on the roof. */
function plant(c: Ctx, x: number, z: number, y: number, yaw: number, len = 8) {
  const g = c.g; g.in(F.at(x, y, z, yaw), () => {
    g.m(M.aluminium, 0xb4b6b6, 0, 0.45).bx(-len / 2, 1.2, -1.2, len / 2, 3.2, 1.2, 0);
    g.m(M.louvre, 0x2a2c2e).panel(len / 2 - 3.4, 1.4, len / 2 - 0.2, 3.0, 1.23);
    g.in(g.f.at(len / 2, 0, 0, Math.PI / 2), () => g.panel(-1.0, 1.4, 1.0, 3.0, 0.03));
    g.m(M['steel-dark'], 0x4a4c4e);
    for (const s of [-len / 2 + 0.6, 0, len / 2 - 0.6]) for (const q of [-1, 1]) g.box(s, 0, q, 0.15, 1.2, 0.15, 12);
    g.m(M.aluminium, 0xa8aaaa, 0, 0.45).box(-len / 2 + 1, 0, 0, 1.6, 1.2, 1.6, 12);
  });
}

function greenery(c: Ctx, x0: number, x1: number, y: number, z: number) {
  const g = c.g;
  for (let x = x0; x < x1; x += c.hi ? 1.3 : 2.0) {
    const s = c.r.r(1.4, 2.4);
    g.img(c.img('leaf', c.r.p(0.3) ? 2 : c.r.i(2)), 0, S.leaf, 0xa8b898);
    g.in(g.f.at(x, y, z + c.r.r(-0.5, 0.5), c.r.r(-0.5, 0.5)), () => g.quad2([-s / 2, -0.2, 0], [s / 2, -0.2, 0], [s / 2, s * 0.8, 0], [-s / 2, s * 0.8, 0]));
  }
}

/** Arched truss canopy over the entrance. */
function truss(c: Ctx, x0: number, x1: number, y: number, z0: number, z1: number) {
  const g = c.g, L = x1 - x0, n = c.lod ? 16 : 32;
  const h = (x: number) => y + 0.75 * Math.cos((x / 8.8) * Math.PI * 2) + 1.5 * Math.pow(Math.max(0, Math.abs((x - x0) / L - 0.5) * 2 - 0.82) / 0.18, 2);
  const at = (u: number, z: number, dy = 0): V => { const x = x0 + u * L; return [x, h(x) + dy, z]; };
  g.m(M.paint, 0x8a6460, 0, 0.6).grid(n, 1, (u, v) => at(u, z1 - v * (z1 - z0), 0.1), L, z1 - z0);
  g.grid(n, 1, (u, v) => at(u, z1, -0.08 + v * 0.22), L, 0.2);
  inside(g, WARM, c.look.shop * 0.4);
  g.m(M.paint, 0xd8c8a0).grid(n, 1, (u, v) => at(u, z0 + v * (z1 - z0), -0.05), L, z1 - z0);
  outside(g);
  g.m(M.paint, 0xe4e0d8, 0.12, 0.5);
  g.grid(n, 1, (u, v) => at(u, z1 - 0.15, -0.85 + v * 0.12), L, 0.12);
  g.grid(n, 1, (u, v) => at(u, z1 - 0.15, -0.22 + v * 0.1), L, 0.1);
  for (let i = 0; i < n; i++) g.bar(at(i / n, z1 - 0.15, i % 2 ? -0.15 : -0.8), at((i + 1) / n, z1 - 0.15, i % 2 ? -0.8 : -0.15), 0.07);
  // Spandrel filling up to the cladding.
  g.m(M.plaster, 0xd8c070).grid(n, 1, (u, v) => { const p = at(u, 0.05, -1.4); return [p[0], v ? Math.max(p[1], y + 1.2) : p[1], 0.05]; }, L, 2);
}

/** Entrance on Kreta Ayer Square. Same frame as the earlier frontage, so the lanterns hung before it still fit. */
function entrance(c: Ctx) {
  const g = c.g, f = F.at(-55.55, 0, 9); g.f = f;
  const x0 = -17.25, x1 = 23.15, T = 16.8, CAN = 9.2, D = 2.0, H0 = -13, H1 = 13, BACK = -9;
  // Raised front block.
  g.m(M.concrete, 0xb0aca4).bx(x0, 12, -10, x1, T, -0.05, 16 | 8);
  chequer(c, x0, CAN + 0.6, x1, T, 0, 3.4, 1.75, 0);
  coping(c, x0, x1, T);
  // Hall two storeys high.
  g.m(M.granite, 0x9a9894).bx(H0, -0.4, BACK, H1, 1.0, D, 8 | 32 | 4, 0.7);
  steps(g, -11, 4.5, D, 1.0, 6, 0.34);
  const k = c.look.shop, MZ = 5.0, SB = -6;
  inside(g, WARM, k * 0.6);
  const from = mark(c), bulbs: Bulb[] = [];
  g.m(M.tile, 0xa09888); deck(g, H0, SB, H1, D, 1.0, false, 6, 2);
  g.m(M.plaster, 0xc8b890); flank(g, H0, 1, MZ, SB, 0, 1, 2, 1); flank(g, H1, 1, MZ, SB, 0, -1, 2, 1);
  g.m(M.plaster, 0xd4d0c8); sheet(g, H0, MZ - 1.0, H1, MZ + 0.1, -3.5, 6, 1);
  g.m(M.concrete, 0xb0aca4); deck(g, H0, SB, H1, -3.5, MZ - 1.0, true, 6, 1);
  const tr: Trade[] = ['gifts', 'textile', 'passage', 'passage', 'lanterns'];
  const sw = (H1 - H0) / 5;
  tr.forEach((_, i) => {
    const a = H0 + i * sw; bulbs.push({ at: [a + sw / 2, 3, SB + 1], k: 1.2, r: 6 });
    g.m(M.plaster, 0xb0a898).panel(a, 1, a + 0.3, MZ - 1, SB); g.panel(a + sw - 0.3, 1, a + sw, MZ - 1, SB); g.panel(a, 3.8, a + sw, MZ - 1, SB);
  });
  rail(c, H0, H1, MZ + 0.1, -3.55, 0xa83a30, 0.95, 0.6);
  relight(c, from, bulbs, 0.45);
  outside(g);
  tr.forEach((t, i) => shop(c, t, i, H0 + 0.3 + i * sw, H0 + (i + 1) * sw - 0.3, 1.0, 2.8, SB, 4, true));
  hall(c, H0, H1, MZ, CAN - 0.6, BACK, 5, 3, { floor: -3.5, gain: 0.8 });
  // Red piers and the sign.
  for (const x of [-12.6, -4.4, 4.4]) {
    g.m(M.paint, 0xc04a3c, 0, 0.6).bx(x - 0.42, 1, D - 0.8, x + 0.42, CAN + 0.6, D, 12, 0.8);
    if (!c.lod) { g.flat(0x1a1a1a).box(x, 4.3, D + 0.2, 0.34, 0.08, 0.34, 0); g.glow(0xffb070, 3).box(x, 3.8, D + 0.2, 0.26, 0.5, 0.26, 4); }
  }
  g.flat(0x141414).bx(-3.9, 4.0, D - 0.6, 3.9, 5.7, D - 0.3);
  g.img(c.img('place', 0), 1.0, S.screen).panel(-3.8, 4.1, 3.8, 5.6, D - 0.28);
  truss(c, -14.5, 9, CAN + 0.3, 0, D + 1.2);
  g.m(M.paint, 0xd88a90).rod([-4.0, 1.0, D + 0.6], [-4.3, CAN + 2.4, D + 1.3], 0.15, 8);
  // Blue lattice with the moon gate.
  const bx = 5.2, bw = 6.4, bz = D + 1.3, B = 0x2a55b0;
  g.m(M.paint, B, 0, 0.5);
  g.bx(bx, CAN - 0.4, bz - 0.3, bx + bw + 1.8, CAN + 1.6, bz, 0);
  g.bx(bx + bw, -0.3, bz - 0.3, bx + bw + 1.8, CAN - 0.4, bz, 12);
  for (let i = 0; i <= 3; i++) g.box(bx + (i * bw) / 3, 4.2, bz - 0.15, 0.3, CAN - 4.6, 0.3, 12);
  for (const y of [4.2, 5.8, 7.3]) g.bx(bx, y, bz - 0.3, bx + bw, y + 0.3, bz, 3);
  g.m(M.paint, 0xd0d0cc).panel(bx, 4.5, bx + bw, 5.8, bz - 0.25);
  // Moon gate: an elliptical opening through a tiled wall.
  const cx = bx + bw / 2, cy = 2.2, rx = 2.6, ry = 1.7, seg = c.lod ? 12 : 28;
  const ring = (j: number, k: number, z: number): V => { const a = (j / seg) * Math.PI * 2; return [cx + Math.cos(a) * (rx + k), cy + Math.sin(a) * (ry + k), z]; };
  const rim = (j: number): V => { const a = (j / seg) * Math.PI * 2, co = Math.cos(a), s = Math.sin(a), q = Math.max(Math.abs(co), Math.abs(s)); return [cx + (co / q) * bw / 2, 2.0 + (s / q) * 2.3, bz - 0.05]; };
  for (let j = 0; j < seg; j++) {
    g.m(M.tile, 0xd8c070).quad(ring(j, 0.2, bz - 0.05), rim(j), rim(j + 1), ring(j + 1, 0.2, bz - 0.05));
    g.m(M.paint, B, 0, 0.5).quad(ring(j, 0, bz + 0.05), ring(j, 0.25, bz + 0.05), ring(j + 1, 0.25, bz + 0.05), ring(j + 1, 0, bz + 0.05));
    g.quad(ring(j, 0, bz + 0.05), ring(j + 1, 0, bz + 0.05), ring(j + 1, 0, bz - 0.3), ring(j, 0, bz - 0.3));
  }
  for (let i = 0; i < 5; i++) g.img(c.img('coin', i), 0.9, S.cut).panel(bx + bw + 0.15, CAN + 0.1 - i * 1.55, bx + bw + 1.65, CAN + 1.55 - i * 1.55, bz + 0.04);
  // Flanks.
  g.m(M.concrete, CONC).panel(x0, -0.4, H0, CAN + 0.6, 0, 0.7, 1);
  chequer(c, x0, 5, H0, CAN + 0.6, 0, 4, 2.4);
  // A closed flank: the colonnade in the notch turns in behind this corner.
  g.m(M.concrete, CONC).bx(H1, -0.4, -0.6, x1, 8.6, 0.02, 8 | 4, 0.75);
  g.m(M.concrete, CONC).bx(H1, 8.6, -0.6, x1, CAN + 0.6, -0.05, 16 | 4);
  chequer(c, H1, 5.2, x1, CAN + 0.6, 0, 3.4, 2.3, 1);
  g.m(M.paint, RED, 0, 0.6).bx(17.6, -0.4, 0, 18.4, 5.2, 0.3, 8 | 32, 0.8);
  g.m(S.room, WARM, 1.6, 18.7).panel(13.6, 0.6, 17.2, 3.8, 0.05); g.m(S.roller, 0x8a8c8c).panel(18.8, 0.6, 21.8, 3.8, 0.05);
  g.m(M.paint, RED, 0, 0.6).bx(x1 - 0.9, -0.4, -0.9, x1 + 0.25, 8.6, 0.25, 12, 0.8);
  // Roof plant.
  plant(c, -64, 4, T, 0, 9); plant(c, -44, 4, T, Math.PI, 8);
}

export function podium(c: Ctx) {
  const g = c.g;
  slab(c, OUTLINE, 12); slab(c, REAR, 12);
  if (c.lod === 2) {
    for (const ring of [OUTLINE, REAR]) ring.forEach((a, i) => {
      const { f, L } = edge(a, ring[(i + 1) % ring.length]); g.f = f;
      g.m(M.concrete, CONC).panel(0, -0.4, L, 5, 0);
      if (ring === OUTLINE) chequer(c, 0, 5, L, TOP, 0, 7, 3.8); else g.m(M.concrete, 0xc0beb8).panel(0, 5, L, TOP, 0);
    });
    return;
  }
  wing(c);
  // Chamfered corner, opened below so the walkway turns it.
  { const { f, L } = edge([18, 0], [20.6, -3]); g.f = f; const from = g.b.n; chequer(c, 0, C, L, TOP, 0, 4, 1.93, 1); wash(c, from, C); coping(c, 0, L, TOP);
    shopRow(c, 0, L, ['fashion'], 1.6, 0.9, 1); }
  // Upper Smith Street: cladding round the corner, then the banded colonnade.
  { const { f, L } = edge([20.6, -3], [21.2, -41.5]); g.f = f;
    shopRow(c, 0, 11, ['luggage', 'gifts'], 2.2, 0.9, 2);
    const from = g.b.n; chequer(c, 0, C, 11, TOP, 0, 2.75, 1.93, 0); wash(c, from, C); coping(c, 0, 11, TOP);
    canopy(c, 0, 11, C + 0.1, 0.15, 1.6, 3.6);
    g.m(M.concrete, CONC).bx(11, -0.4, -7.2, 11.6, TOP, 0.2, 8 | 32);
    colonnade(c, 11.6, L, 5, TOP, { seed: 1, lite: true });
    steps(g, 13, L - 1.5, 0.3, Y, 5, 0.32);
  }
  // South side of the wing.
  { const { f, L } = edge([-18.1, -28.3], [-18, 0]); g.f = f;
    shopRow(c, L - 15, L, ['tea', 'shut', 'textile'], 2.2, 0.9, 1, true);
    chequer(c, 0, C, L, TOP, 0, 3.1, 1.93, 1); coping(c, 0, L, TOP);
    canopy(c, L - 15, L, C + 0.1, 0.15, 1.6, 3.6);
    g.m(M.concrete, CONC).panel(0, -0.4, L - 15, C, 0, 0.7, 1);
    g.m(M.louvre, 0x6a6c6c).panel(3, 1, 10, 3.8, 0.05);
  }
  // The long wall of the notch, facing drivers as they turn.
  { const { f, L } = edge([-32.4, 9], [-32.6, -38]); g.f = f;
    colonnade(c, 0, 24, 4, TOP + 1.2, { clad: true, seed: 0, trades: ['fashion', 'passage', 'lanterns', 'tea'] });
    steps(g, 1, 23, 0.3, Y, 5, 0.32);
    g.m(M.concrete, CONC).bx(24, -0.4, -7.2, 24.6, TOP + 1.2, 0.2, 8 | 32);
    g.m(M.concrete, CONC).bx(0, 12, -8, 24.6, TOP + 1.2, -0.05, 16 | 8 | 2);
    colonnade(c, 24.6, L, 4, TOP, { seed: 1, lite: true });
    if (!c.lod) greenery(c, 25, L - 1, TOP, -1.2);
    // Close the end of the raised block beside the entrance.
    g.m(M.concrete, CONC).bx(0, TOP + 1.2, -10, 10, 16.8, -0.05, 8 | 2 | 1);
    const f1 = g.b.n; chequer(c, 0, TOP + 1.45, 10, 16.8, -0.05, 3.3, 2.7, 1); wash(c, f1, 8.6, 4); coping(c, 0, 10, 16.8, -0.05);
  }
  entrance(c);
  // Everything else.
  const done = new Set([0, 1, 2, 16, 17, 21]);
  OUTLINE.forEach((a, i) => { if (done.has(i)) return; const { f, L } = edge(a, OUTLINE[(i + 1) % OUTLINE.length]); g.f = f; plain(c, L, TOP, i > 17 || i === 15); });
  REAR.forEach((a, i) => { const { f, L } = edge(a, REAR[(i + 1) % REAR.length]); g.f = f; plain(c, L, TOP, false); });
  // Roof.
  plant(c, 8, -12, 12, 0.1, 8); plant(c, -40, -22, 12, Math.PI / 2, 10); plant(c, 10, -20, 12, Math.PI, 6);
  g.f = F;
  if (!c.lod) { greenery(c, -17, -10, 12.4, -1.0); greenery(c, 2, 17, 12.4, -1.0); }
}
