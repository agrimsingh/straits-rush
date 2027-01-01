import { bevelBox, louvres, revealBox, sillLip } from '../../core/detail';
import { Rng, mixHex, shadeHex } from '../../core/geom';
import { wallWithHoles } from '../../core/shapes';
import type { Opening } from '../../core/shapes';
import { at } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex } from '../../core/types';
import { band, bar, canopy, disc, dm, fine, fv, hash, m, post, quadI, stand, streak, tintRange, vnoise, wall } from './draw';
import type { Job } from './draw';
import { ROUGH_PLASTER } from './mats';
import { sash } from './ornament';
import { knob } from './styles';

export const rearCol = (c: Hex) => mixHex(c, '#b4b0a6', 0.65);
/** Side walls keep more of the house colour. */
export const flankCol = (c: Hex) => mixHex(c, '#d6d2c8', 0.4);

export function ac(j: Job, f: Frame, s: number, h: number, out = 0.1, col?: Hex) {
  const g = j.g;
  if (col && h > 1.2) { m(j, 'plaster', col); streak(g, f, s + 0.2, h + 0.1, 0.7, Math.min(1.8, h), 0.006, col, 0.25, 0.8); }
  m(j, 'paint', '#bdbab0'); g.box(f, s - 0.42, h, out, s + 0.42, h + 0.58, out + 0.32, 1 | 4 | 8 | 16 | 32, 0.6);
  m(j, 'rubber', '#3a3b3a');
  disc(g, f, s - 0.1, h + 0.29, 0.21, out + 0.33, 6);
  const d = h < 6 || j.rich ? fine(j) : null; if (!d) return;
  dm(d, 'metal', '#4a4a48');
  for (const x of [s - 0.3, s + 0.3]) d.beam(at(f, x, h - 0.35, 0), at(f, x, h - 0.04, out + 0.3), 0.018, 3);
  dm(d, 'paint', '#a8a59c');
  for (let i = -2; i <= 2; i++) { const y = i * 0.075, w = Math.sqrt(0.21 * 0.21 - y * y); d.rect(f, s - 0.1 - w, h + 0.29 + y - 0.01, s - 0.1 + w, h + 0.29 + y + 0.01, out + 0.345); }
  if (j.rich) { dm(d, 'paint', '#c8c4b8'); d.beam(at(f, s + 0.42, h + 0.15, out + 0.15), at(f, s + 0.6, h + 0.15, 0.05), 0.03, 3); d.beam(at(f, s + 0.6, h + 0.15, 0.05), at(f, s + 0.6, h + 1.2, 0.05), 0.03, 3); }
}

/** Weathered plaster wall split into a coarse grid so stains fade softly. */
export function stained(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, col: Hex, seed: number, wear: number, cell = 2.5, max = 0.45) {
  const W = s1 - s0, H = h1 - h0; if (W < 0.05 || H < 0.05) return;
  dm(g, 'plaster', col);
  const nx = Math.max(1, Math.min(6, Math.round(W / cell))), ny = Math.max(1, Math.min(4, Math.round(H / cell)));
  const base = g.vertexCount, dirty = mixHex(col, '#5e5a4e', 0.8);
  for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) {
    const s = s0 + (W * x) / nx, h = h0 + (H * y) / ny;
    const k = Math.min(1, Math.max(0, (vnoise(s * 0.3, h * 0.25, seed) - 0.4) * 1.2 * (0.5 + wear)) + (y === ny ? 0.1 : 0) + (h < 0.5 ? 0.2 : 0));
    g.color(mixHex(col, dirty, Math.min(max, k)));
    fv(g, f, s, h, 0, 0, 0, 1, 0.85 + 0.15 * Math.min(1, Math.max(0, h) / 6));
  }
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = base + y * (nx + 1) + x; quadI(g, i, i + 1, i + nx + 2, i + nx + 1); }
}

/** Recessed window with frame, sill and hood. */
function backWindow(j: Job, f: Frame, o: Opening, col: Hex, fr: Hex, grille: boolean, seed = 0) {
  const g = j.g, rec = 0.18;
  // only windows near eye level earn modelled frames on medium
  const d = o.h0 < 3 || j.rich ? fine(j) : null;
  const wear = j.part.p.wear, r = hash(seed, o.s0 * 10, o.h0 * 10);
  if (r < 0.35 + wear) { m(j, 'plaster', col); streak(g, f, o.s0 + (o.s1 - o.s0) * (0.2 + 0.6 * hash(seed, 7, o.h0 * 10)), o.h0 - 0.05, 0.6 + r * 0.5, Math.min(o.h0, 0.9 + 1.6 * wear), 0.006, col, 0.15 + 0.2 * wear, 0.8); }
  m(j, 'plaster', shadeHex(col, 0.9)); revealBox(g, f, o, rec, { ao: 0.55, sill: false });
  stand(j, d, () => g.pane(f, j.rear, o.s0, o.h0, o.s1, o.h1, -rec, { bars: true }));
  m(j, 'concrete', shadeHex(col, 0.85)); g.box(f, o.s0 - 0.1, o.h1 + 0.12, 0, o.s1 + 0.1, o.h1 + 0.2, 0.3, 1 | 32);
  stand(j, d, () => g.box(f, o.s0 - 0.06, o.h0 - 0.08, -rec, o.s1 + 0.06, o.h0, 0.08, 1 | 16));
  if (!d) return;
  d.pane(f, j.rear, o.s0, o.h0, o.s1, o.h1, -rec);
  dm(d, 'paint', fr); sash(d, f, o.s0, o.h0, o.s1, o.h1, -rec + 0.005, 2, 2, 0.05);
  dm(d, 'concrete', shadeHex(col, 0.85)); d.box(f, o.s0, o.h0 - 0.05, -rec, o.s1, o.h0, 0, 16); sillLip(d, f, o.s0, o.s1, o.h0, 0, 0.1, 0.09, 0.07);
  if (grille) {
    dm(d, 'metal', '#5a5a56');
    for (let x = o.s0 + 0.1; x < o.s1 - 0.05; x += j.rich ? 0.15 : 0.2) d.rect(f, x - 0.012, o.h0, x + 0.012, o.h1, 0.03);
    for (const y of [o.h0 + 0.1, o.h1 - 0.1]) d.rect(f, o.s0, y, o.s1, y + 0.03, 0.04);
  }
}

/** Plain back-lane elevation for one unit. f.h is relative to ground. */
export function rearWall(j: Job, f: Frame, col: Hex, lo: number, top: number, F: number, G: number, seed: number, door = true) {
  const g = j.g, W = f.len, r = new Rng(seed ^ 0x2c1b), dens = knob(j.part.p, 'backlane');
  g.baseSlot = j.dry;
  if (!j.q || W < 2.2 || top < 2.6) { m(j, 'plaster', col); g.rect(f, 0, lo, W, top, 0, [seed % 17, 0], 0.7, 0.85); return; }
  if (g.triCount > j.cap + 800) { m(j, 'plaster', col); g.rect(f, 0, lo, W, top, 0, [seed % 17, 0], 0.7, 0.85); if (top - Math.max(lo, G) > 2) g.facadeRect(f, j.rear, 3, 0, Math.max(lo, G), W, top, 0.02, G, 0.85, 1); return; }
  const nw = W > 4.4 ? 2 : 1, ww = Math.min(1.3, W * 0.26), fr = r.pick(['#5a5048', '#6a6e6c', '#c4c0b4', '#4e5a50']);
  const busy = r.chance(0.5 * dens + (G > 4 ? 0.6 : 0));
  const wear = j.part.p.wear;
  const piece = (y0: number, y1: number, ops: Opening[]) => {
    const v0 = g.vertexCount;
    g.surf({ mat: 'plaster', color: col, scan: ROUGH_PLASTER });
    wallWithHoles(j.ctx, f, 0, y0, W, y1, ops, 0, (a, b, c, e) => wall(g, f, a, b, c, e, 0, 0.75, 0.75, 0.9));
    tintRange(g, v0, (x, y, z, o) => { const k = 1 - 0.22 * wear * vnoise((x + z) * 0.4, y * 0.2, seed & 1023) - (y - f.y < 0.3 ? 0.12 : 0); o[0] = k; o[1] = k; o[2] = k * 0.96; });
  };
  let y = Math.max(lo, G);
  if (lo < G) {
    const ops: Opening[] = [];
    let dx = -1, shed = false;
    if (door && lo <= 0.1) {
      dx = r.range(0.9, Math.max(1, W - 0.9));
      ops.push({ s0: dx - 0.5, s1: dx + 0.5, h0: 0, h1: 2.15 });
      shed = r.chance(0.5 * dens) && top > 3;
      if (!shed && r.chance(0.6)) { const o = dx > W / 2 ? 1.3 : W - 1.3; if (Math.abs(o - dx) > 1.3) ops.push({ s0: o - 0.5, s1: o + 0.5, h0: 1.3, h1: 2.1 }); }
      ops.sort((p, q) => p.s0 - q.s0);
    }
    piece(lo, Math.min(G, top), ops);
    for (const o of ops) {
      if (o.h0 > 0) { backWindow(j, f, o, col, fr, true, seed); continue; }
      m(j, 'plaster', shadeHex(col, 0.9)); revealBox(g, f, o, 0.15, { sill: false, ao: 0.55 });
      const dc = r.pick(['#5e625e', '#6e4a3c', '#4a5a64', '#7a746a']);
      m(j, 'paint', dc); g.rect(f, o.s0, 0, o.s1, 2.15, -0.15, undefined, 0.75, 0.9);
      const d = fine(j);
      if (d) {
        dm(d, 'paint', shadeHex(dc, 0.8)); d.box(f, o.s0, 0, -0.15, o.s0 + 0.06, 2.15, -0.1, 9); d.box(f, o.s1 - 0.06, 0, -0.15, o.s1, 2.15, -0.1, 5); d.box(f, o.s0, 2.09, -0.15, o.s1, 2.15, -0.1, 33);
        dm(d, 'paint', shadeHex(dc, 0.9)); louvres(d, f, { s0: o.s0 + 0.2, h0: 0.2, s1: o.s1 - 0.2, h1: 0.6 }, -0.11, 0.1, 0.035);
        dm(d, 'metal', '#a0a0a0', 1, 0, 0, 'steel-brushed'); d.box(f, o.s1 - 0.2, 1, -0.15, o.s1 - 0.1, 1.04, -0.08);
        dm(d, 'concrete', '#8a867e'); bevelBox(d, f, o.s0 - 0.1, -0.2, 0, o.s1 + 0.1, 0.08, 0.3, { bevel: 0.02, faces: 29 });
      }
    }
    if (dx >= 0) {
      if (shed) canopy(j, f, 0.3, W - 0.3, 2.9, 0.9, 0.3, 'metal', r.pick(['#8a6a58', '#7d8284', '#6c7a70']), 0.05);
      if (r.chance(0.6)) { g.light('#ffe0b0', 1.5); g.box(f, dx - 0.1, 2.3, 0, dx + 0.1, 2.42, 0.1, 61); }
      m(j, 'metal', '#8e918e'); if (dx > 1.3 && !ops.some((o) => o.s0 < 0.8)) g.box(f, 0.3, 1.2, 0, 0.65, 1.7, 0.15, 1 | 4 | 8 | 16);
    }
  }
  for (; y + 2.2 <= top + 0.01; y += F) {
    const ops: Opening[] = [], acs: [number, number][] = [];
    for (let i = 0; i < nw; i++) {
      const c = (W * (i + 0.5)) / nw, h0 = y + 0.95, h1 = Math.min(top - 0.4, y + 2.2);
      if (h1 - h0 < 0.6 || r.chance(0.15)) continue;
      ops.push({ s0: c - ww / 2, s1: c + ww / 2, h0, h1 });
      if (r.chance(0.8 * dens + 0.1)) acs.push([c + r.range(-0.2, 0.2), y + 0.22]);
    }
    if (busy && nw === 2 && W > 6) for (let s = 0; s < 2; s++) acs.push([W / 2, y + 1.0 + s * 0.7]);
    const y1 = y + F + 2.2 <= top + 0.01 ? y + F : top;
    piece(y, y1, ops);
    for (const o of ops) backWindow(j, f, o, col, fr, hash(seed, 3) < 0.4, seed);
    for (const [x, h] of acs) ac(j, f, x, h, 0.1, col);
    if (y1 === top) { y = top; break; }
  }
  if (y < top) piece(y, top, []);
  // runoff from the roof edge
  if (top - lo > 3) { m(j, 'plaster', col); for (let i = 0; i < 2; i++) if (hash(seed, 21, i) < 0.4 + wear) streak(g, f, W * (0.15 + 0.7 * hash(seed, 22, i)), top, 0.8 + hash(seed, 23, i), 1.2 + 2 * wear, 0.007, col, 0.18 + 0.2 * wear, 0.88); }
  // rainwater and soil pipes
  if (dens > 0.1) {
    const pc = r.pick(['#77736c', '#9a968c', '#5c5a56']);
    const d = fine(j);
    m(j, 'paint', pc); stand(j, d, () => post(g, f, 0.1, 0.18, Math.max(lo, 0), top, 0.14, 0.06));
    if (d) { dm(d, 'paint', pc); d.beam(at(f, 0.14, Math.max(lo, 0), 0.1), at(f, 0.14, top, 0.1), 0.065, 5); for (let h = Math.max(lo, 0) + 1; h < top; h += 2.5) d.box(f, 0.06, h, 0, 0.22, h + 0.05, 0.17, 1 | 32); }
    if (r.chance(0.6 * dens) && G - 0.35 > lo) {
      m(j, 'paint', '#a8a498'); stand(j, d, () => g.box(f, 0.2, G - 0.33, 0.06, W, G - 0.27, 0.12, 1 | 16 | 32));
      if (d) { dm(d, 'paint', '#a8a498'); d.beam(at(f, 0.2, G - 0.3, 0.09), at(f, W, G - 0.3, 0.09), 0.055, 5); }
    }
  }
  if (top > 6 && dens > 0.3 && r.chance(0.22 * dens + 0.05)) {
    // kitchen exhaust riser
    const x = r.chance(0.5) ? 0.3 : W - 0.85;
    g.surf({ mat: 'metal', color: '#8d8f8e', scan: 'steel-brushed' }); g.box(f, x, Math.max(lo, 2.6), 0.05, x + 0.5, top + 1, 0.5, 1 | 4 | 8 | 16 | 32);
    g.box(f, x - 0.06, top + 1, 0, x + 0.56, top + 1.3, 0.56, 1 | 4 | 8 | 16);
    const d = fine(j); if (d) { dm(d, 'metal', '#6e706e'); for (let h = Math.max(lo, 2.6) + 0.5; h < top + 1; h += 1.2) d.box(f, x - 0.03, h, 0.03, x + 0.53, h + 0.05, 0.53, 13); }
  }
}

/** Exposed flank: clean painted plaster with floor bands, corner strips, a few windows and a downpipe. */
export function flank(j: Job, f: Frame, col: Hex, lo: number, top: number, F: number, G: number, seed: number, windows: boolean) {
  const g = j.g, W = f.len, wear = j.part.p.wear, trim = mixHex(col, '#e0dcd2', 0.5);
  g.baseSlot = j.clean;
  const runoff = () => {
    if (top - lo < 3 || W < 3 || j.L.quay) return;
    m(j, 'plaster', col);
    const n = Math.min(3, Math.floor(W / 4));
    for (let i = 0; i < n; i++) if (hash(seed, 31, i) < 0.3 + wear * 0.6) streak(g, f, 1 + ((W - 2) * (i + hash(seed, 32, i))) / n, top, 0.9, 1 + 1.5 * wear, 0.006, col, 0.12 + 0.15 * wear, 0.97);
  };
  const plinth = () => { if (lo < 0.2 && top > 1) { m(j, 'plaster', shadeHex(col, 0.72)); g.rect(f, 0, lo, W, 0.6, 0.01, undefined, 0.8, 0.95); } };
  if (!windows || W < 4) {
    stained(g, f, 0, lo, W, top, col, seed & 4095, wear * 0.5, 4, 0.12);
    plinth(); runoff();
    if (top - lo > 2.5 && W > 3) {
      m(j, 'plaster', trim);
      for (let y = G; y < top - 0.5; y += F) if (y > lo + 0.3) band(g, f, 0, W, y - 0.08, y + 0.1, 0.06);
      post(g, f, 0, 0.3, lo, top, 0.06); post(g, f, W - 0.3, W, lo, top, 0.06);
    }
    g.baseSlot = j.dry;
    return;
  }
  const c = Math.max(1, Math.floor(W / 4.5));
  let y = lo;
  if (lo < G) { stained(g, f, 0, lo, W, Math.min(G, top), col, seed & 4095, wear * 0.5, 4, 0.12); plinth(); y = G; }
  for (; y + 2.4 <= top; y += F) {
    const ops: Opening[] = [];
    for (let i = 0; i < c; i++) { if (hash(seed, i, Math.round(y)) < 0.5) continue; const x = ((i + 0.5) * W) / c; ops.push({ s0: x - 0.5, s1: x + 0.5, h0: y + 0.9, h1: y + 2.3 }); }
    const y1 = y + F + 2.4 <= top ? y + F : top;
    m(j, 'plaster', col);
    wallWithHoles(j.ctx, f, 0, y, W, y1, ops, 0, (a, b, cc, e) => wall(g, f, a, b, cc, e, 0, 0.95, 0.95, 1));
    for (const o of ops) {
      m(j, 'plaster', trim); revealBox(g, f, o, 0.18, { ao: 0.6 });
      g.pane(f, j.rear, o.s0, o.h0, o.s1, o.h1, -0.18, { bars: true });
      m(j, 'plaster', trim); g.box(f, o.s0 - 0.08, o.h0 - 0.1, 0, o.s1 + 0.08, o.h0, 0.08, 1 | 16 | 32); g.box(f, o.s0 - 0.1, o.h1, 0, o.s1 + 0.1, o.h1 + 0.12, 0.08, 1 | 32);
    }
    m(j, 'plaster', trim); band(g, f, 0, W, y - 0.08, y + 0.1, 0.06);
    if (y1 === top) { y = top; break; }
  }
  if (y < top) stained(g, f, 0, y, W, top, col, seed & 4095, wear * 0.5, 4, 0.12);
  runoff();
  m(j, 'plaster', trim); post(g, f, 0, 0.3, Math.max(lo, 0), top, 0.06); post(g, f, W - 0.3, W, Math.max(lo, 0), top, 0.06);
  m(j, 'paint', '#8a867e'); post(g, f, W - 0.6, W - 0.5, Math.max(lo, 0), top, 0.14, 0.04);
  g.baseSlot = j.dry;
}

export const LIT_FLANK: Hex = '#dcd8ce';

/**
 * Party wall left open to view: fresh paint, a row of wall lamps and, on the first stretch, a painted mural.
 * `front` says which end of f is nearer the street (0 = s 0, 1 = s W).
 */
export function litFlank(j: Job, f: Frame, lo: number, top: number, G: number, seed: number, mural: boolean, front: 0 | 1) {
  const g = j.g, W = f.len, col = LIT_FLANK, trim = '#c4c0b6', y0 = Math.max(lo, 0);
  // the mural sits high enough to show over crowds and barriers
  const big = mural && W > 5 && top > 6.5, lamp = big ? Math.min(top - 0.4, 7.5) : Math.min(G - 0.4, top - 0.3);
  g.baseSlot = j.clean;
  const cut = Math.min(top, Math.max(G, lamp + 0.2));
  m(j, 'plaster', col, 1, 0.22); wall(g, f, 0, lo, W, cut, 0, 0.9, 0.9, 1);
  if (top > cut) { m(j, 'plaster', col, 1, 0.1); wall(g, f, 0, Math.max(lo, cut), W, top, 0, 1, 1, 0.95); }
  if (lo < 0.2) { m(j, 'plaster', '#9a968c', 1, 0.15); g.rect(f, 0, lo, W, 0.4, 0.01); }
  if (!big && top > G + 0.5 && lo < G) { m(j, 'plaster', trim, 1, 0.15); band(g, f, 0, W, G - 0.08, G + 0.1, 0.06); }
  if (lamp - y0 < 2) { g.baseSlot = j.dry; return; }
  const n = Math.max(1, Math.round(W / 3.5));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) * W) / n;
    m(j, 'metal', '#2c2c2c'); g.box(f, x - 0.5, lamp, 0, x + 0.5, lamp + 0.08, 0.3, 1 | 16 | 4 | 8);
    g.light('#ffd8a8', 1.4); g.box(f, x - 0.45, lamp - 0.03, 0.15, x + 0.45, lamp, 0.27, 1 | 32);
  }
  if (big) {
    // a painted scene of old shophouse fronts and a street cart, in muted colours
    const mw = Math.min(6, W - 1.5), a = front ? W - 0.8 - mw : 0.8, b = a + mw, h1 = lamp - 0.35, h0 = Math.max(1.8, h1 - 4), H = h1 - h0;
    const P = (c: Hex, s0: number, q0: number, s1: number, q1: number, l = 0) => { m(j, 'paint', c, 1, 0.3); g.rect(f, a + s0 * mw, h0 + q0 * H, a + s1 * mw, h0 + q1 * H, 0.012 + l * 0.004); };
    const D = (c: Hex, s: number, q: number, r: number, l: number) => { m(j, 'paint', c, 1, 0.3); disc(g, f, a + s * mw, h0 + q * H, r, 0.012 + l * 0.004, 10); };
    P('#b8c8c8', 0, 0, 1, 1); P('#a89a88', 0, 0, 1, 0.22, 1);
    const hues = ['#c88a6a', '#d8b878', '#8aa898', '#c8a0a0', '#a8b0c0'], k = 5;
    for (let i = 0; i < k; i++) {
      const s = i / k, e = s + 1 / k, t = 0.72 + 0.2 * hash(seed, i, 90);
      P(hues[(i + (seed & 3)) % 5], s, 0.22, e, t, 1);
      P('#9a5a44', s, t, e, t + 0.05, 2);
      for (const o of [0.25, 0.6]) P('#5a4a40', s + o / k, 0.5, s + (o + 0.18) / k, 0.66, 2);
      P('#6a5a50', s + 0.3 / k, 0.22, s + 0.7 / k, 0.42, 2);
    }
    // cart heaped with goods and its hawker
    const cx = 0.3 + 0.2 * hash(seed, 91);
    P('#7a5a3a', cx - 0.14, 0.2, cx + 0.14, 0.3, 3);
    const u1 = H / 2.6;
    for (let i = 0; i < 7; i++) D(['#c8a050', '#b85a40', '#6a8a5a', '#d8c8a0'][i % 4], cx - 0.12 + (i % 4) * 0.08 + (i > 3 ? 0.04 : 0), 0.36 + (i > 3 ? 0.1 : 0), 0.18 * u1, 4);
    for (const o of [-0.08, 0.08]) { D('#3a3430', cx + o, 0.13, 0.26 * u1, 4); D('#a89a88', cx + o, 0.13, 0.18 * u1, 5); }
    m(j, 'paint', '#5a4030', 1, 0.3); bar(g, f, a + (cx + 0.14) * mw, h0 + 0.26 * H, a + (cx + 0.24) * mw, h0 + 0.34 * H, 0.05, 0.03);
    const hx = cx + 0.27;
    P('#3a4050', hx - 0.025, 0.05, hx + 0.025, 0.25, 4); P('#b04a3a', hx - 0.035, 0.25, hx + 0.035, 0.45, 4);
    D('#c8a080', hx, 0.5, 0.14 * u1, 4); P('#c8a860', hx - 0.05, 0.54, hx + 0.05, 0.58, 5);
    m(j, 'paint', '#6a5a50', 1, 0.25);
    for (const [s0, q0, s1, q1] of [[a - 0.06, h0 - 0.06, b + 0.06, h0], [a - 0.06, h1, b + 0.06, h1 + 0.06], [a - 0.06, h0, a, h1], [b, h0, b + 0.06, h1]]) g.rect(f, s0, q0, s1, q1, 0.014);
  }
  g.baseSlot = j.dry;
}
