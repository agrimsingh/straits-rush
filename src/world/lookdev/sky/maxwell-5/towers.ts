// Blocks 335A and 335B Smith Street: white slabs over the podium with red spandrels, mint sunshades,
// red fretwork on the end walls and recessed common corridors.
import { M, S, scaleHex } from '../../stretch/dress/geo';
import { F, condenser, each, edge, fade, inside, outside, print, reveal, tube, wall, type Ctx } from './kit';

const FH = 2.8, BASE = 12.4;
const SPANDREL = 0x9a4a48, MINT = 0x7cc0a8, GLASS = 0x2a3036;
const LAMPS = [0xffb870, 0xffcc90, 0xffdcb0, 0xffae60, 0xeef0f4, 0xffc488, 0xffd4a0];

type Kind = 'plain' | 'bay' | 'pair' | 'slot' | 'vent' | 'fret' | 'corr' | 'win' | 'num';
/** [width, kind] along a face; widths are scaled to fit. */
type Run = [number, Kind][];

interface Face { a: [number, number]; b: [number, number]; run: Run; /** Seen from the route. */ seen?: boolean; num?: string }

const WALL = 0xdcdcd8;

/** Glazing of one flat. Returns whether it is lit. */
function glazing(c: Ctx, x0: number, y0: number, x1: number, y1: number, z: number, on?: boolean) {
  const { g, r, look } = c, lit = on ?? r.p(look.lit);
  if (lit) {
    const hex = r.pick(LAMPS), k = look.win * r.r(0.45, 1.25);
    if (c.lod === 2) { g.glow(hex, k * 0.2).panel(x0, y0, x1, y1, z); return true; }
    const room = (r.p(0.8) ? 40 : 28) + r.i(4);
    g.m(S.room, hex, k, room + r.r(0.05, 0.98)).panel(x0, y0, x1, y1, z);
    // Some windows glow through drawn curtains.
    if (r.p(0.45)) { const w = (x1 - x0) * r.r(0.3, 0.6), a = r.p(0.5) ? x0 : x1 - w; g.m(S.cloth, r.pick([0xd8c8a8, 0xc8b0a0, 0xb8c0b0, 0xd0c0c8]), k * 0.3).panel(a, y0, a + w, y1, z + 0.02); }
  } else if (c.lod === 2) g.flat(GLASS, 0.3).panel(x0, y0, x1, y1, z);
  else g.m(S.room, 0xffffff, 0, 36 + r.i(4) + r.r(0.05, 0.98)).panel(x0, y0, x1, y1, z);
  return lit;
}

/** Recessed window with a frame, on a wall in plane z. */
function windowAt(c: Ctx, x0: number, y0: number, x1: number, y1: number, z: number, fine: boolean, o: { shade?: number; on?: boolean; d?: number } = {}) {
  const g = c.g, d = fine ? o.d ?? 0.22 : 0;
  if (fine) { g.m(M.plaster, scaleHex(WALL, 0.9)); reveal(g, x0, y0, x1, y1, z, d, 0.55); }
  const lit = glazing(c, x0, y0, x1, y1, fine ? z - d : z + 0.04, o.on);
  if (fine) {
    g.flat(0x3c4044, 0.5);
    const n = Math.max(1, Math.round((x1 - x0) / 0.9));
    for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; g.panel(x - 0.035, y0, x + 0.035, y1, z - d + 0.05); }
    if (o.shade) {
      g.m(M.paint, o.shade, 0, 0.6);
      g.quad([x0 - 0.15, y1 + 0.02, z + 0.5], [x1 + 0.15, y1 + 0.02, z + 0.5], [x1 + 0.15, y1 + 0.22, z], [x0 - 0.15, y1 + 0.22, z]);
      g.quad([x0 - 0.15, y1 + 0.2, z], [x1 + 0.15, y1 + 0.2, z], [x1 + 0.15, y1, z + 0.5], [x0 - 0.15, y1, z + 0.5], 0.5, 0.7);
    }
  }
  return lit;
}

/** Deep common corridor on one storey. */
function corridor(c: Ctx, x0: number, x1: number, y: number, fine: boolean) {
  const { g, r, look } = c, D = 1.8, P = 1.05, top = y + FH - 0.25, W = WALL;
  const n = Math.max(1, Math.round((x1 - x0) / 4.2)), w = (x1 - x0) / n;
  g.m(M.plaster, W).panel(x0, y, x1, y + P, 0, 0.85, 1);
  g.m(M.plaster, W).panel(x0, top, x1, y + FH, 0);
  if (!fine) {
    for (let i = 0; i < n; i++) {
      g.m(M.plaster, 0xc8c0b4, look.corr * 0.16 * (0.7 + 0.5 * r.next())).panel(x0 + i * w, y + P, x0 + (i + 1) * w, top, -0.6);
      fade(g, look.corr * 0.08, look.corr * 0.22);
    }
    g.m(M.plaster, scaleHex(W, 0.8)); reveal(g, x0, y + P, x1, top, 0, 0.6, 0.5, false);
    return;
  }
  g.m(M.plaster, scaleHex(W, 0.92)).top(x0, -0.15, x1, 0, y + P);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w, b = a + w, m = (a + b) / 2, k = look.corr * r.r(0.7, 1.15), hex = 0xf4f0e4;
    inside(g, hex, k);
    // Back wall in two halves so the pool under the lamp falls off sideways.
    const from = g.b.n;
    g.m(M.plaster, 0xd8d2c4);
    g.panel(a, y + P - 0.3, m, top, -D); g.panel(m, y + P - 0.3, b, top, -D);
    g.under(a, -D, m, 0, top); g.under(m, -D, b, 0, top);
    const f = g.f, lx = f.x;
    const mid = f.p(m, 0, 0);
    each(g, from, (v, o) => {
      const s = Math.abs((v[o] - mid[0]) * lx[0] + (v[o + 2] - mid[2]) * lx[2]) / (w / 2);
      const hgt = (v[o + 1] - F.o[1] - y) / FH;
      const q = (1 - 0.6 * Math.min(1, s)) * (0.55 + 0.6 * hgt);
      v[o + 16] *= q; v[o + 17] *= q; v[o + 18] *= q;
    });
    g.fill = [g.fill[0] * 0.8, g.fill[1] * 0.8, g.fill[2] * 0.8];
    g.flat(r.pick([0x6a3a2a, 0x3a4a5a, 0x7a6a50, 0x4a5a48]), 0.6).panel(a + 0.5, y + P - 0.3, a + 1.4, y + 2.1, -D + 0.03);
    glazing(c, b - 2.1, y + 1.2, b - 0.6, y + 2.1, -D + 0.03);
    if (r.p(0.35)) g.m(S.cloth, r.pick([0xc85a50, 0x5a7aa8, 0xe0d8c8, 0xd8b048])).panel(m - 0.3, y + P, m + 0.5, y + P + 0.6, -0.5);
    tube(g, m, top - 0.02, -D * 0.55, 0.9, 0xf4f4ff, 3 * look.corr);
    outside(g);
    if (i > 0) g.m(M.plaster, W).bx(a - 0.2, y + P, -0.3, a + 0.2, top, 0.02, 12 | 32);
  }
  inside(g, 0xf4f0e4, look.corr * 0.4);
  g.m(M.plaster, 0xc8c2b4);
  g.quad([x0, y + P - 0.3, 0], [x0, y + P - 0.3, -D], [x0, top, -D], [x0, top, 0]);
  g.quad([x1, y + P - 0.3, -D], [x1, y + P - 0.3, 0], [x1, top, 0], [x1, top, -D]);
  outside(g);
}

function face(c: Ctx, fc: Face, floors: number) {
  const { g, r } = c, { f, L } = edge(fc.a, fc.b), W = WALL;
  g.f = f;
  const from = g.b.n, pfrom = c.p.b.n;
  // Faces turned from the sunset keep some of the afterglow, so the slabs stay readable at dusk.
  const away = Math.max(0, f.z[0] * 0.95 + 0.25);
  const tot = fc.run.reduce((s, q) => s + q[0], 0), top = BASE + floors * FH;
  let x = 0, due = r.next();
  // Lit flats are spread so that no short run of storeys is wholly dark or wholly lit.
  const next = () => { due += c.look.lit * r.r(0.4, 1.6); if (due < 1) return false; due -= 1; return true; };
  for (const [w0, kind] of fc.run) {
    const w = (w0 / tot) * L, x0 = x, x1 = x + w, m = x + w / 2; x = x1;
    const solid = kind === 'plain' || kind === 'fret' || kind === 'num';
    if (solid) {
      g.m(M.plaster, W);
      for (let y = BASE; y < top - 0.1; y += FH * 4) g.panel(x0, y, x1, Math.min(top, y + FH * 4), 0, y === BASE ? 0.8 : 1, 1);
      if (kind === 'fret' && c.lod === 0) {
        const fw = Math.min(w - 0.8, 6.5), fh = fw / 0.6;
        for (let y = BASE + 1.5; y + fh < top; y += fh + 8) print(c, 'fret', m - fw / 2, y, m + fw / 2, y + fh, 0.04);
      }
      if (kind === 'num' && fc.num && c.lod === 0) print(c, 'num', m - 0.8, top - 7.2, m + 0.8, top - 2, 0.04);
      // Floor joints keep blank walls from reading as one sheet.
      if (c.lod === 0 && fc.seen) { g.m(M.plaster, scaleHex(W, 0.8)); for (let j = 1; j < 10; j++) g.panel(x0, BASE + j * FH - 0.06, x1, BASE + j * FH + 0.06, 0.02); }
      continue;
    }
    // Projecting or recessed strips run the full height.
    const out = kind === 'bay' ? 0.7 : kind === 'slot' ? -1.1 : 0;
    if (out !== 0 && c.lod < 2) {
      g.m(M.plaster, scaleHex(W, out < 0 ? 0.85 : 0.97));
      const a = Math.min(0, out), b = Math.max(0, out), ao = out < 0 ? 0.55 : 0.9;
      if (out > 0) { g.quad([x0, BASE, a], [x0, BASE, b], [x0, top, b], [x0, top, a], ao, ao); g.quad([x1, BASE, b], [x1, BASE, a], [x1, top, a], [x1, top, b], ao, ao); g.under(x0, a, x1, b, BASE, 0.5); }
      else { g.quad([x0, BASE, b], [x0, BASE, a], [x0, top, a], [x0, top, b], ao, ao); g.quad([x1, BASE, a], [x1, BASE, b], [x1, top, b], [x1, top, a], ao, ao); }
    }
    const z = c.lod < 2 ? out : 0, coarse = c.lod === 2 || (c.lod === 1 && !fc.seen);
    const near = c.lod === 0 && fc.seen ? (c.hi ? 14 : 10) : 0;
    if (kind !== 'corr') g.m(M.plaster, out < 0 ? scaleHex(W, 0.85) : W).panel(x0, BASE + near * FH, x1, top, z, out < 0 ? 0.6 : 0.9, out < 0 ? 0.6 : 1);
    for (let j = 0; j < floors; j++) {
      const y = BASE + j * FH, fine = j < near;
      const sill = y + 1.0, head = y + 2.25;
      if (kind === 'corr') {
        if (coarse || (!fc.seen && c.lod === 0)) { g.m(M.plaster, W).panel(x0, y, x1, y + 1.1, 0); g.m(M.plaster, 0x8a8478, c.look.corr * 0.12).panel(x0, y + 1.1, x1, y + FH, 0); continue; }
        corridor(c, x0, x1, y, fine); continue;
      }
      let holes: [number, number, number, number][] = [];
      if (kind === 'bay') holes = [[x0 + 0.35, x1 - 0.35, sill, head]];
      else if (kind === 'win') { const hw = Math.min(1.3, w / 2 - 0.4); holes = [[m - hw, m + hw, sill, head]]; }
      else if (kind === 'pair') { const q = w / 4, hw = Math.min(1.05, q - 0.45); holes = [[x0 + q - hw, x0 + q + hw, sill, head], [x1 - q - hw, x1 - q + hw, sill, head]]; }
      else if (kind === 'slot') holes = [[x0 + 0.3, x1 - 0.3, sill + 0.1, head]];
      else if (kind === 'vent') holes = [[m - 0.75, m - 0.25, sill + 0.5, head], [m + 0.25, m + 0.75, sill + 0.5, head]];
      g.m(M.plaster, out < 0 ? scaleHex(W, 0.85) : W);
      if (fine) wall(g, x0, x1, y, y + FH, z, holes, out < 0 ? 0.6 : 1, out < 0 ? 0.6 : 1);
      // Slab edges stand out under each bay window.
      if (fine && kind === 'bay') { g.m(M.plaster, scaleHex(W, 0.96)); g.bx(x0 - 0.08, y + 0.7, z, x1 + 0.08, sill, z + 0.18, 32, 0.8); }
      const on = kind === 'vent' ? false : next();
      if (c.lod === 2) {
        // Far away: one strip per two storeys, and only the lit flats drawn singly.
        const h = holes[0], e = holes[holes.length - 1];
        if (on) glazing(c, h[0], h[2], h[1], h[3], 0.08, true);
        else if (j % 2 === 0 && kind !== 'vent') g.flat(0x5a5e62, 0.4).panel(h[0], h[2], e[1], h[3], 0.08);
        continue;
      }
      holes.forEach((h, i) => {
        if (kind === 'vent') { if (coarse) return; g.flat(0x30343a, 0.6).panel(h[0], h[2], h[1], h[3], fine ? z - 0.1 : z + 0.04); if (fine) { g.m(M.plaster, W); reveal(g, h[0], h[2], h[1], h[3], z, 0.1, 0.6, false); } return; }
        const lit = kind === 'pair' ? (i === 0 ? on : on ? r.p(0.5) : r.p(c.look.lit * 0.6)) : on;
        windowAt(c, h[0], h[2], h[1], h[3], z, fine, { on: lit, shade: kind === 'win' || (kind === 'pair' && (j + i) % 3 === 0) ? MINT : undefined });
        if (kind === 'pair' && !coarse) {
          // Red panels under the windows, joined across in a stepped band.
          g.m(M.plaster, SPANDREL);
          const flip = (j >> 1) % 2 === i;
          if (flip || j % 2 === 0) g.panel(h[0], y + 0.05, h[1], sill, z + 0.02);
          if (i === 0 && j % 2 === 0) g.panel(h[1], y + 0.05, holes[1][0], y + 0.45, z + 0.02);
        }
        if (kind === 'win' && !coarse && j % 3 === 1) g.m(M.plaster, SPANDREL).panel(h[0], y + 0.2, h[1], sill, z + 0.02);
        if (fine && kind === 'slot') condenser(c, m, y + 0.3, z);
        else if (fine && kind === 'pair' && r.p(0.4)) condenser(c, (h[0] + h[1]) / 2 + r.r(-0.4, 0.4), y + 0.3, z);
        // Laundry on bamboo poles.
        if (fine && kind === 'pair' && r.p(0.12)) {
          const px = (h[0] + h[1]) / 2;
          g.flat(0xb8a070).bar([px, sill + 0.1, z], [px, sill + 0.3, z + 1.6], 0.04);
          for (let k = 0; k < 3; k++) { const zz = z + 0.4 + k * 0.4; g.m(S.cloth, r.pick([0xc04848, 0x4870b0, 0xe8e8e0, 0xe0b040, 0x58a080])).quad2([px, sill - 0.5, zz], [px, sill - 0.5, zz + 0.32], [px, sill + 0.2, zz + 0.32], [px, sill + 0.2, zz]); }
        }
      });
    }
  }
  // Parapet.
  g.m(M.plaster, scaleHex(W, 0.95)).panel(0, top, L, top + 1.0, 0);
  if (c.lod < 2) g.m(M.plaster, scaleHex(W, 0.8)).bx(0, top + 0.9, -0.2, L, top + 1.1, 0.12, 3);
  const lift = c.look.lift * (0.35 + 0.65 * Math.min(1, away));
  if (lift > 0) {
    const fn = (a: Float32Array, o: number) => {
      if (a[o + 13] > 0 || a[o + 15] > 0.5 || (a[o + 12] >= 40 && a[o + 12] !== S.atlas)) return;
      // Street light reaches the lowest storeys a little more.
      const h = a[o + 1] - F.o[1] - BASE;
      a[o + 13] = lift * a[o + 11] * (1 + 0.4 * Math.max(0, 1 - h / 12));
    };
    each(g, from, fn); each(c.p, pfrom, fn);
  }
}

/** A rectangular mass of the slab with one run per side: front (+z), right (+x), back (-z), left (-x). */
function mass(c: Ctx, x0: number, x1: number, z0: number, z1: number, floors: number, sides: [Run | null, Run | null, Run | null, Run | null], seen = [true, true, false, true], num?: string) {
  const P: [number, number][] = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
  sides.forEach((run, i) => { if (run) face(c, { a: P[i], b: P[(i + 1) % 4], run, seen: seen[i], num }, floors); });
  const g = c.g, top = BASE + floors * FH; g.f = F;
  g.m(M.roof, 0x8a8884).top(x0, z0, x1, z1, top + 0.6);
  g.m(M.plaster, scaleHex(WALL, 0.7)).under(x0, z0, x1, z1, BASE, 0.5);
}

function crown(c: Ctx, x: number, z: number, w: number, d: number, y: number) {
  const g = c.g; g.f = F;
  g.m(M.plaster, WALL).box(x, y, z, w, 3.6, d, 8);
  if (c.lod < 2) { g.m(M.louvre, 0x6a6e72).panel(x - w / 3, y + 1.4, x + w / 3, y + 2.8, z + d / 2 + 0.03); g.m(M.paint, SPANDREL).bx(x - w / 2 - 0.1, y + 3.4, z - d / 2 - 0.1, x + w / 2 + 0.1, y + 3.8, z + d / 2 + 0.1, 0); }
}

const rep = (n: number, run: Run): Run => Array.from({ length: n }, () => run).flat();

export function towers(c: Ctx) {
  // ---- 335B, over the wing
  const N = 22, top = BASE + N * FH;
  // Front block, nearest the junction.
  mass(c, -17, -3.6, -15.4, -3.2, N, [
    [[0.8, 'plain'], [3.6, 'bay'], [3.5, 'win'], [5.5, 'plain']],
    [[1.2, 'plain'], [3.6, 'bay'], [2.2, 'slot'], [3.6, 'win'], [1.6, 'plain']],
    null,
    [[1.0, 'plain'], [3.2, 'win'], [2.2, 'vent'], [5.8, 'fret']],
  ], undefined);
  // Stair and lift shaft standing proud of the front.
  mass(c, -9.1, -3.8, -3.2, -1.4, N + 1, [[[3.3, 'win'], [2.0, 'num']], [[1.8, 'plain']], [[5.3, 'plain']], [[1.8, 'plain']]], undefined, '335B');
  // Neck.
  mass(c, -15, -3.6, -28, -15.4, N, [
    [[2, 'plain'], [9.4, 'plain']],
    [[1, 'plain'], [10.6, 'corr'], [1, 'plain']],
    null,
    [[1, 'plain'], [6.4, 'pair'], [2.2, 'slot'], [3, 'win']],
  ]);
  // Long rear bar.
  mass(c, -16.7, 19.3, -38.4, -27, N, [
    [[1.7, 'plain'], [11.4, 'plain'], [1, 'plain'], [4.4, 'bay'], [5.6, 'pair'], [2.2, 'slot'], [4.4, 'bay'], [4.4, 'bay'], [0.9, 'plain']],
    [[1.0, 'plain'], [3.4, 'win'], [6.0, 'fret'], [1.0, 'plain']],
    [[1, 'plain'], ...rep(4, [[6, 'corr'], [2.5, 'win']])],
    [[2, 'plain'], [3.4, 'win'], [4, 'win'], [2, 'plain']],
  ]);
  mass(c, 7.7, 10, -27, -22.2, N, [[[2.3, 'vent']], [[4.8, 'win']], null, [[4.8, 'plain']]]);
  mass(c, -21, -16.7, -33.5, -29.4, N, [[[4.3, 'win']], null, [[4.3, 'plain']], [[4.1, 'win']]]);
  mass(c, -3.6, 0.2, -11.2, -8.5, N, [[[3.8, 'win']], [[2.7, 'vent']], [[3.8, 'plain']], null]);
  crown(c, -9.5, -24, 7, 6, top + 0.5);
  crown(c, 10, -33, 6, 5, top + 0.5);

  // ---- 335A, over the rear of the podium
  const A = 20, topA = BASE + A * FH;
  mass(c, -47, -35, -106, -68, A, [
    [[1.5, 'plain'], [4, 'bay'], [2, 'slot'], [4.5, 'fret']],
    [[1, 'plain'], ...rep(3, [[6.2, 'pair'], [2.2, 'slot'], [3.6, 'win']])],
    [[12, 'pair']],
    [[38, 'corr']],
  ], [true, true, false, false]);
  mass(c, -70.5, -47, -79.5, -67, A, [
    [[2, 'plain'], ...rep(2, [[6.4, 'pair'], [2.4, 'slot']]), [3.9, 'fret']],
    null,
    [[23.5, 'corr']],
    [[12.5, 'fret']],
  ], [true, false, false, false]);
  crown(c, -41, -74, 7, 7, topA + 0.5);
}
