// The pit building, its race-control end and the paddock compound as one light shell.
import { K, Mesh, S } from './mesh';
import type { P2, P3, RGB, Surf } from './mesh';
import { COL, END, MAIN, MASTS, SHEDS, TEAMS, WORD } from './plan';

const sc = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const COOL: RGB = [0.98, 1.0, 1.02], WARM: RGB = [1.1, 0.93, 0.74], SOFT: RGB = [1.04, 0.99, 0.92];
const W: P2 = [0, 1], E: P2 = [0, -1], N: P2 = [-1, 0], SO: P2 = [1, 0];

const solid = (col: RGB, lit = 0, scan: number = S.paint, rough = 0.55): Surf => ({ k: K.solid, col, a: scan, b: rough, lit: sc(COOL, lit) });
const clad = (col: RGB, lit = 0, pitch = 0): Surf => ({ k: K.clad, col, a: 1.5, b: 1.2, c: pitch, lit: sc(COOL, lit) });
const lamp = (c: RGB, k: number): Surf => ({ k: K.lamp, col: [0.8, 0.8, 0.8], lit: sc(c, k) });
const garage = (bay: number, h: number, seed: number, k = 1): Surf => ({ k: K.garage, col: COL.pale, a: bay, b: h, c: seed, lit: sc(COOL, k), open: 0.4 });
/** Suite styles: 0 team suites behind glass, 1 open hospitality terrace, 2 dark-framed club, 3 race control. */
const suite = (bay: number, h: number, style: number, seed: number, tint: RGB = [1, 1, 1], k = 1): Surf =>
  ({ k: K.suite, col: tint, a: bay, b: h, c: style * 1000 + (seed % 1000), lit: [k, k, k], open: 0.5 });
const soffit = (pitch: number, depth: number, k = 1, c: RGB = COOL): Surf => ({ k: K.soffit, col: COL.pale, a: pitch, b: depth, lit: sc(c, k), open: 0.3 });
/** Band modes: 0 plain, 1 light line, 2 scallops from downlights above, 3 wash from below. */
const band = (col: RGB, h: number, mode: number, k: number, pitch = 3.3, c: RGB = COOL): Surf => ({ k: K.band, col, a: pitch, b: h, c: mode, lit: sc(c, k) });
const louvre = (lit = 0.05): Surf => ({ k: K.louvre, col: COL.grey, lit: sc(COOL, lit) });
const roof = (seed: number, col: RGB = COL.roof): Surf => ({ k: K.roof, col, a: seed, lit: sc(COOL, 0.02) });
const leaf: Surf = { k: K.leaf, col: COL.leaf, lit: [0.5, 0.45, 0.3] };

const fit = (len: number, want: number) => len / Math.max(1, Math.round(len / want));

/** Soffit strip between v0 and v1, with t measured from the outer edge. */
function under(m: Mesh, u0: number, u1: number, outer: number, inner: number, y: number, s: Surf) {
  const d = Math.abs(inner - outer);
  m.quad([[u0, outer, y], [u1, outer, y], [u1, inner, y], [u0, inner, y]], [0, 0, -1], s, { st: [[u0, 0], [u1, 0], [u1, d], [u0, d]] });
}

/** Horizontal slab edge facing `dir` along u. */
function slab(m: Mesh, u0: number, u1: number, outer: number, inner: number, y0: number, y1: number, edge: Surf, below?: Surf, top?: Surf) {
  const dir = outer > inner ? W : E;
  m.face([u0, outer], [u1, outer], y0, y1, dir, edge, u0);
  if (below) under(m, u0, u1, outer, inner, y0, below);
  if (top) m.flat(u0, Math.min(outer, inner), u1, Math.max(outer, inner), y1, top);
}

function arc(cv: number, cy: number, r: number, a0: number, a1: number, n: number): P2[] {
  return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cv + Math.cos(a) * r, cy + Math.sin(a) * r] as P2; });
}

function block(m: Mesh, u0: number, u1: number, i: number, lod: number) {
  const [, f1, f2, f3] = MAIN.floors, D = MAIN.depth, len = u1 - u0, bay = fit(len, MAIN.bay), nb = Math.round(len / bay);
  const seed = i * 37 + 5;
  const deck = solid([0.22, 0.22, 0.22], 0.25, S.concrete, 0.8);
  const post = solid(COL.white, 0.5, S.concrete, 0.7);
  const fine = lod < 2, near = lod === 0;

  // ---- paddock side ----
  const r0 = fine ? 2.6 : 0, r1 = fine ? 2.2 : 0, r2 = fine ? 1.4 : 0;
  m.face([u0, D - r0], [u1, D - r0], 0, f1 - 1.0, W, garage(bay, f1 - 1.0, seed), 0, { ao: [1, 1, 0.8, 0.8] });
  slab(m, u0, u1, D + 0.6, D - Math.max(r0, 0.1), f1 - 1.0, f1 + 0.35, band(COL.white, 1.35, 3, 0.9, bay / 2), fine ? soffit(bay / 2, r0 + 0.6, 1.2) : undefined, deck);
  m.face([u0, D - r1], [u1, D - r1], f1 + 0.35, f2 - 0.5, W, suite(bay, f2 - f1 - 0.85, 0, seed, [1, 1, 1], 1.2), 0);
  slab(m, u0, u1, D + 0.3, D - Math.max(r1, 0.1), f2 - 0.5, f2 + 0.5, band(COL.white, 1.0, 1, 0.7, bay / 2), fine ? soffit(bay / 2, r1 + 0.3, 0.9, WARM) : undefined, deck);
  m.face([u0, D - r2], [u1, D - r2], f2 + 0.5, f3, W, suite(bay, f3 - f2 - 0.5, 0, seed + 11, [1, 1, 1], 1.6), 0);
  if (fine) {
    for (let k = 0; k <= nb; k++) {
      const u = Math.min(u1 - 0.3, Math.max(u0 + 0.3, u0 + k * bay));
      m.box(u - 0.3, D - 0.5, 0, u + 0.3, D + 0.1, f1 - 1.0, post, 'nsw');
      m.box(u - 0.18, D - 0.3, f1 + 0.35, u + 0.18, D + 0.05, f2 - 0.5, solid(COL.pale, 0.3), 'nsw');
      if (near) {
        // Cantilever brackets under the first-floor balcony.
        m.bar([u, D - 0.4, f1 - 2.6], [u, D + 0.5, f1 - 1.0], 0.09, solid(COL.steel, 0.3));
        m.box(u - 0.12, D - r2, f2 + 0.5, u + 0.12, D - 0.4, f3, solid(COL.steel, 0.15), 'nsw');
      }
    }
    const rail: Surf = { k: K.rail, col: [0.2, 0.24, 0.25], a: bay / 3, b: 0.8, lit: sc(WARM, 0.5) };
    m.face([u0, D + 0.5], [u1, D + 0.5], f1 + 0.35, f1 + 1.15, W, rail, 0);
    m.face([u0, D + 0.2], [u1, D + 0.2], f2 + 0.5, f2 + 1.2, W, { ...rail, b: 0.7 }, 0);
    // Close the ends of the recesses.
    for (const [u, d] of [[u0, SO], [u1, N]] as [number, P2][]) m.wall([u, D - r0], [u, D], 0, f3, d, solid(COL.grey, 0.2));
  }

  // ---- pit-lane side ----
  const g = fine ? 3.2 : 1.5;
  m.face([u0, g], [u1, g], 0, f1 - 0.8, E, garage(bay, f1 - 0.8, seed + 200, 1.3), 0);
  m.face([u0, g - 0.3], [u1, g - 0.3], f1 - 0.8, f1, E, sign(COL.dark, bay * 3, 0.8, 3, WORD.pit, i * 3, 0.8), 0);
  if (fine) under(m, u0, u1, 0.6, g, f1, soffit(bay, g - 0.6, 1));
  const teal = band(COL.teal, 1.1, 0, 0.35);
  m.face([u0, 0.6], [u1, 0.6], f1, f1 + 1.1, E, teal, u0);
  m.face([u0, 1.4], [u1, 1.4], f1 + 1.1, f2 - 0.3, E, suite(bay, f2 - f1 - 1.4, 1, seed + 300), 0, { lean: 0.8 });
  if (fine) under(m, u0, u1, 0, 0.6, f2 - 0.3, soffit(bay, 0.6, 0.8));
  m.face([u0, 0], [u1, 0], f2 - 0.3, f2 + 0.8, E, teal, u0);
  m.face([u0, 0.7], [u1, 0.7], f2 + 0.8, f3 - 0.6, E, suite(bay, f3 - f2 - 1.4, 1, seed + 400), 0, { lean: 0.9 });
  if (fine) for (const [u, d] of [[u0, SO], [u1, N]] as [number, P2][]) m.wall([u, 0], [u, g], 0, f3, d, solid(COL.grey, 0.2));

  // ---- roof: a shallow mono-pitch rolling over into the front fascia ----
  const top = MAIN.ridge, n = [5, 3, 1][lod];
  const prof: P2[] = [[D + 0.8, f3 + 0.5], [14, f3 + 0.5 + (top - f3 - 0.5) * 0.62], ...arc(1.4, top - 1.8, 1.8, Math.PI / 2, Math.PI, n)];
  m.sweep(u0, u1, prof, [14, 8], roof(i + 1));
  m.face([u0, D + 0.8], [u1, D + 0.8], f3 - 0.1, f3 + 0.5, W, band(COL.pale, 0.6, 1, 0.9, bay), u0);
  under(m, u0, u1, D + 0.8, D - Math.max(r2, 0.1), f3 - 0.1, soffit(bay / 2, r2 + 0.8, 1.0, WARM));
  m.face([u0, -0.4], [u1, -0.4], f3 - 0.6, top - 1.8, E, sign(COL.pale, len, top - 1.8 - f3 + 0.6, 2, i % 2 ? WORD.gp : WORD.city, 0, 0.6), 0);
  if (fine) under(m, u0, u1, -0.4, 0.2, f3 - 0.6, soffit(bay, 0.6, 0.6));
}

function core(m: Mesh, u0: number, u1: number, i: number, lod: number) {
  const D = MAIN.depth, top = MAIN.ridge + 0.6, [, f1, f2] = MAIN.floors;
  const c = clad(COL.core, 0.12, 4);
  const front = -0.2, back = D + 1.2;
  m.box(u0, front, 0, u1, back, top, c, 'nsew');
  m.flat(u0, front, u1, back, top, solid([0.2, 0.2, 0.2], 0, S.roof, 0.9));
  // Louvred plant screen over the paddock half.
  const v0 = 12;
  m.box(u0 + 0.4, v0, top, u1 - 0.4, back - 0.4, top + 2.6, louvre(0.08), 'nsewt', solid(COL.steel, 0.02));
  if (lod === 2) return;
  const mid = (u0 + u1) / 2;
  // Glazed stair slot and planted ledges on the paddock face.
  m.face([mid - 0.9, back + 0.05], [mid + 0.9, back + 0.05], f1 + 0.6, MAIN.floors[3] + 1, W, suite(1.8, 3.0, 3, i * 7, [1, 1, 1], 0.8), 0);
  m.face([mid - 1.6, back + 0.05], [mid + 1.6, back + 0.05], 0, 3.4, W, suite(3.2, 3.4, 3, i * 5 + 1, [1, 1, 1], 1.1), 0);
  m.box(mid - 2.4, back, 3.5, mid + 2.4, back + 2.2, 3.8, solid(COL.pale, 0.4), 'nswt');
  under(m, mid - 2.4, mid + 2.4, back + 2.2, back, 3.5, soffit(1.6, 2.2, 1.2));
  for (const y of [f1 + 0.4, f2 + 0.4]) for (const [a, b] of [[u0 + 0.3, mid - 1.4], [mid + 1.4, u1 - 0.3]]) {
    if (b - a < 1) continue;
    m.box(a, back, y - 0.5, b, back + 1.1, y, solid(COL.steel, 0.2), 'nswtb');
    if (lod === 0) for (let u = a + 0.6; u < b - 0.3; u += 1.1) m.clump(u, back + 0.6, y, 0.75, 1.5 + 0.5 * Math.sin(u * 3), leaf, u);
    else m.box(a + 0.1, back + 0.1, y, b - 0.1, back + 1.0, y + 1.4, leaf, 'nswt');
  }
  if (lod === 0) {
    m.bar([mid + 1, 16, top + 2.6], [mid + 1, 16, top + 9], 0.08, solid(COL.steel, 0.1));
    m.box(mid + 0.85, 15.85, top + 9, mid + 1.15, 16.15, top + 9.3, lamp([1, 0.1, 0.05], 3), 'nsewtb');
  }
}

function raceControl(m: Mesh, lod: number) {
  const { from: u0, to: u1, front, back, floor, top } = END;
  const body = clad(COL.grey, 0.1, 8);
  const podEnd = u1 - 12;
  // Lower body.
  m.box(u0, 1.5, 0, podEnd, back - 1, floor, body, 'sew');
  m.face([u0 + 4, back - 0.95], [podEnd - 4, back - 0.95], 5.6, 7.8, W, suite(4.5, 2.2, 3, 61, [1, 1, 1], 0.9), 0);
  m.face([u0 + 2, 1.45], [podEnd - 2, 1.45], 5.4, 8.6, E, suite(5, 3.2, 3, 62, [1, 1, 1], 1), 0);
  m.face([u0 + 6, back - 0.95], [u0 + 30, back - 0.95], 0, 4, W, garage(6, 4, 77, 0.8), 0);
  m.face([u0 + 3, 1.45], [podEnd - 3, 1.45], 0, 4.2, E, garage(fit(podEnd - u0 - 6, 6.6), 4.2, 78, 1.1), 0);

  // Upper pod: rounded section, leaning out over the pit lane.
  const n = [5, 3, 2][lod], r = 2.2;
  const shell: P2[] = [[back - 0.5, floor], ...arc(back - r, top - r, r, 0, Math.PI / 2, n), ...arc(front + r, top - r, r, Math.PI / 2, Math.PI, n)];
  m.sweep(u0, podEnd, shell, [8, 14], roof(0));
  // Inset paddock panel with a pale rim, as on the real end block.
  m.box(u0 + 2.6, back - 0.6, floor + 1.0, podEnd - 1.6, back + 0.3, top - r + 0.2, solid(COL.white, 0.2), 'nswtb');
  m.face([u0 + 3, back + 0.34], [podEnd - 2, back + 0.34], floor + 1.4, top - r - 0.2, W, clad(COL.pale, 0.1, 6), 0);
  m.face([u0 + 3, back + 0.4], [podEnd - 2, back + 0.4], floor + 2.6, floor + 5.4, W, suite(fit(podEnd - u0 - 5, 5.5), 2.8, 3, 90, [1, 1, 1], 1.4), 0);
  m.face([u0, front + 2.2], [podEnd, front + 2.2], floor, floor + 4.6, E, suite(fit(podEnd - u0, 6), 4.6, 1, 95, [1, 1, 1], 1.1), 0, { lean: 2.0 });
  m.face([u0, front], [podEnd, front], floor + 4.6, top - r, E, sign(COL.pale, podEnd - u0, top - r - floor - 4.6, 2, WORD.control, 0, 0.6), 0);
  under(m, u0, podEnd, front + 2.2, back - 0.5, floor, soffit(4, back - front - 2.7, 0.8));
  const outline: P2[] = [...shell, [front, floor + 4.6], [front + 2.2, floor]];
  m.cap(u0, outline, -1, clad(COL.grey, 0.1));
  m.cap(podEnd, outline, 1, clad(COL.core, 0.1));
  m.face([podEnd + 0.06, front + 3], [podEnd + 0.06, back - 3], floor + 2, floor + 5.6, SO, suite(fit(back - front - 6, 4), 3.6, 3, 99, [1, 1, 1], 1), 0);

  // Raked skirt running down to the ground at the south tip.
  const a = floor + 0.4, sk = roof(0);
  m.quad([[podEnd, front + 1, a], [podEnd, back - 1, a], [u1 + 4, back - 1, 0], [u1 + 4, front + 1, 0]], [1, 0, 1], sk, { st: [[0, 0], [back - front - 2, 0], [back - front - 2, 19], [0, 19]] });
  for (const [v, d] of [[front + 1.6, E], [back - 1.6, W]] as [number, P2][])
    m.quad([[podEnd, v, 0], [u1 + 3, v, 0], [podEnd, v, a - 0.3], [podEnd, v, a - 0.3]], [d[0], d[1], 0], clad(COL.core, 0.1), { st: [[0, 0], [15, 0], [0, a], [0, a]] });
  if (lod < 2) m.box(u0 + 14, 6, top - 0.2, u0 + 30, 14, top + 2.2, louvre(0.05), 'nsewt', solid(COL.steel));
}

/** Arched fabric marquee along local u, centred on the origin. */
function marquee(m: Mesh, len: number, wid: number, eave: number, rise: number, seed: number, lod: number, glow = 1) {
  const h = len / 2, w = wid / 2, n = [10, 6, 3][lod], pitch = fit(len, 5);
  const prof: P2[] = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [-w + wid * t, eave + rise * Math.sin(Math.PI * t) ** 0.75] as P2; });
  let span = 0; for (let i = 1; i <= n; i++) span += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]);
  m.sweep(-h, h, prof, [0, 0], { k: K.tent, col: COL.fabric, a: pitch, b: span, c: seed, lit: sc(COOL, glow) }, true, { s0: 0 });
  const wall: Surf = { k: K.tentWall, col: COL.fabric, a: pitch, b: eave, c: seed, lit: sc(SOFT, glow) };
  m.face([-h, w], [h, w], 0, eave, W, wall, 0);
  m.face([-h, -w], [h, -w], 0, eave, E, wall, 0);
  const end: Surf = { ...wall, a: fit(wid, 4.5), c: seed + 50 };
  m.face([-h, -w], [-h, w], 0, eave, N, end, 0);
  m.face([h, -w], [h, w], 0, eave, SO, end, 0);
  // Gable: same fabric, laid out so the ribs run vertically. `c` carries the half width.
  const gable: Surf = { k: K.tent, col: COL.fabric, a: eave, b: -rise, c: seed + 1000 * Math.round(w * 10), lit: sc(SOFT, glow) };
  m.cap(-h, prof, -1, gable); m.cap(h, prof, 1, gable);
  if (lod === 0) {
    const alu = solid([0.45, 0.46, 0.47], 0.15, S.paint, 0.4);
    for (const v of [-w, w]) m.box(-h, v - 0.1, eave - 0.12, h, v + 0.1, eave + 0.08, alu, 'ewtb');
    for (let u = -h; u <= h + 0.01; u += pitch) for (const v of [-w, w]) m.box(u - 0.08, v - 0.1, 0, u + 0.08, v + 0.1, eave, alu, 'nsew');
  }
}

/** Fascia lettering. Styles: 0 dark with lit letters, 1 team colour, 2 pale with dark letters, 3 repeating team boards, 4 club crown. */
const sign = (col: RGB, len: number, h: number, style: number, word: number, team: number, k = 1): Surf =>
  ({ k: K.sign, col, a: len, b: h, c: word + 10 * (team % 10) + 100 * style, lit: [k, k, k] });

interface ClubOpts { dark?: boolean; word?: number; F?: number; k?: number }

const rail = (pitch: number, h: number, k: number): Surf => ({ k: K.rail, col: [0.2, 0.24, 0.25], a: pitch, b: h, lit: sc(WARM, k) });

/** Multi-storey hospitality unit along local u, its main front toward +v. */
function club(m: Mesh, u0: number, u1: number, v0: number, v1: number, floors: number, team: number, seed: number, lod: number, o: ClubOpts = {}) {
  const F = o.F ?? 4.4, H = floors * F, len = u1 - u0, bay = fit(len, 6), wid = v1 - v0, sb = fit(wid, 6);
  const dark = !!o.dark, k = o.k ?? 1, word = o.word ?? WORD.hospitality;
  const col = TEAMS[team % TEAMS.length], skin = dark ? COL.dark : [0.42, 0.42, 0.42] as RGB;
  const rec = lod < 2 ? 2.2 : 0, style = dark ? 2 : 0, nb = Math.round(len / bay);
  const edgeC: RGB = dark ? [1.0, 0.9, 0.8] : COOL;
  for (let f = 0; f < floors; f++) {
    const y = f * F, y0 = y + (f ? 0.3 : 0), y1 = y + F - 0.7;
    m.face([u0, v1 - rec], [u1, v1 - rec], y0, y1, W, suite(bay, y1 - y0, style, seed + f * 13, col, 1.05 * k), 0);
    slab(m, u0, u1, v1, v1 - Math.max(rec, 0.1), y1, y + F + 0.3, band(skin, 1.0, dark ? 1 : 3, (dark ? 0.8 : 0.4) * k, bay, edgeC),
      rec ? soffit(bay / 2, rec, 0.8 * k, WARM) : undefined, f < floors - 1 ? solid([0.2, 0.2, 0.2], 0.15, S.concrete) : undefined);
    if (rec) {
      if (f > 0) m.face([u0, v1 - 0.1], [u1, v1 - 0.1], y0, y0 + 0.8, W, rail(bay / 3, 0.8, 0.6 * k), 0);
      for (let i = 0; i <= nb; i += lod === 0 ? 1 : 2) {
        const u = Math.min(u1 - 0.18, Math.max(u0 + 0.18, u0 + i * bay));
        m.box(u - 0.18, v1 - 0.35, y0, u + 0.18, v1, y1, solid(dark ? COL.dark : COL.steel, 0.2), 'nsw');
      }
      for (const [u, d] of [[u0, SO], [u1, N]] as [number, P2][]) m.wall([u, v1 - rec], [u, v1], y0, y1, d, solid(skin, 0.15));
    }
    for (const [u, d] of [[u0, N], [u1, SO]] as [number, P2][]) {
      m.face([u, v0], [u, v1], y, y1, d, suite(sb, F - 0.7, style, seed + f * 7 + (d[0] > 0 ? 3 : 1), col, 0.9 * k), 0);
      m.face([u, v0], [u, v1], y1, y + F, d, band(skin, 0.7, dark ? 1 : 3, (dark ? 0.7 : 0.35) * k, sb, edgeC), 0);
    }
    m.face([u0, v0], [u1, v0], y, y1, E, suite(bay, F - 0.7, style, seed + f * 5 + 40, col, 0.75 * k), 0);
    m.face([u0, v0], [u1, v0], y1, y + F, E, band(skin, 0.7, 0, 0.2, bay), 0);
  }
  const e = 0.4, c = dark ? 2.0 : 1.5, st = dark ? 0 : 1, fc = dark ? COL.dark : col;
  const a0 = u0 - e, a1 = u1 + e, b0 = v0 - e, b1 = v1 + e, top = H + 0.3 + c;
  m.face([a0, b1], [a1, b1], H + 0.3, top, W, sign(fc, a1 - a0, c, st, word, team, k), 0);
  m.face([a0, b0], [a1, b0], H, top, E, sign(fc, a1 - a0, c + 0.3, st, word, team, 0.8 * k), 0);
  for (const [u, d] of [[a0, N], [a1, SO]] as [number, P2][]) m.face([u, b0], [u, b1], H, top, d, sign(fc, b1 - b0, c + 0.3, st, word, team, k), 0);
  m.flat(a0, b0, a1, b1, top, solid([0.2, 0.2, 0.21], 0.02, S.roof, 0.8));
  if (lod < 2) {
    under(m, a0, a1, b1, v1, H + 0.3, soffit(3, e, 1));
    m.box(u0 + 3, v0 + 2, top, u0 + 9, v0 + 5, top + 1.4, louvre(0.03), 'nsewt', solid(COL.steel));
  }
}

/** The race-week club: a dark three-storey block with stepped balconies under a deep crowned fascia. */
function paddockClub(m: Mesh, u0: number, u1: number, v0: number, v1: number, lod: number) {
  const F = 5.0, floors = 3, H = floors * F, len = u1 - u0, wid = v1 - v0, bay = fit(len, 6), nb = Math.round(len / bay), sb = fit(wid, 5.5);
  const skin = COL.dark, tint: RGB = [0.5, 0.08, 0.05], edgeC: RGB = [1.0, 0.93, 0.85], fine = lod < 2;
  const post = solid(skin, 0.5), floorS = solid([0.18, 0.17, 0.16], 0.2, S.concrete);
  // Each floor's balconies step out over part of its length.
  const runs: [number, number][] = [[0, 0], [0, Math.ceil(nb * 0.45)], [Math.floor(nb * 0.3), nb]];
  const rec = fine ? 1.6 : 0;
  for (let f = 0; f < floors; f++) {
    const y = f * F, y0 = y + (f ? 0.25 : 0), y1 = y + F - 0.75;
    m.face([u0, v1 - rec], [u1, v1 - rec], y0, y1, W, suite(bay, y1 - y0, 2, 600 + f * 13, tint, f ? 1.1 : 0.8), 0);
    slab(m, u0, u1, v1, v1 - Math.max(rec, 0.1), y1, y + F + 0.25, band(skin, 1.0, 1, 0.8, bay, edgeC),
      fine ? soffit(bay / 2, rec, 0.8, WARM) : undefined, f < floors - 1 ? floorS : undefined);
    if (fine) {
      for (let i = 0; i <= nb; i++) {
        const u = Math.min(u1 - 0.25, Math.max(u0 + 0.25, u0 + i * bay));
        m.box(u - 0.25, v1 - 0.45, y0, u + 0.25, v1, y1, post, 'nsw');
      }
      for (const [u, d] of [[u0, SO], [u1, N]] as [number, P2][]) m.wall([u, v1 - rec], [u, v1], y0, y1, d, solid(skin, 0.4));
      if (f > 0) {
        const a = u0 + runs[f][0] * bay, b = u0 + runs[f][1] * bay, out = v1 + 2.4;
        m.box(a, v1, y - 0.3, b, out, y + 0.25, post, 'nst');
        m.face([a, out], [b, out], y - 0.3, y + 0.25, W, band(skin, 0.55, 1, 0.9, bay, edgeC), 0);
        under(m, a, b, out, v1, y - 0.3, soffit(bay / 2, 2.4, 0.9, WARM));
        m.face([a, out - 0.08], [b, out - 0.08], y + 0.25, y + 1.25, W, rail(bay / 3, 1.0, 0.8), 0);
        for (const [u, d] of [[a + 0.05, N], [b - 0.05, SO]] as [number, P2][]) m.face([u, v1], [u, out - 0.08], y + 0.25, y + 1.25, d, rail(2.3, 1.0, 0.6), 0);
        if (lod === 0) for (let i = runs[f][0]; i <= runs[f][1]; i++) {
          const u = Math.min(b - 0.2, Math.max(a + 0.2, u0 + i * bay));
          m.box(u - 0.15, out - 0.4, y - F + 0.25, u + 0.15, out - 0.1, y - 0.3, post, 'nsew');
        }
      }
    }
    for (const [u, d] of [[u0, N], [u1, SO]] as [number, P2][]) {
      m.face([u, v0], [u, v1], y, y1, d, suite(sb, F - 0.75, 2, 640 + f * 7 + (d[0] > 0 ? 3 : 1), tint, 0.9), 0);
      m.face([u, v0], [u, v1], y1, y + F, d, band(skin, 0.75, 1, 0.7, sb, edgeC), 0);
    }
    m.face([u0, v0], [u1, v0], y, y1, E, suite(bay, F - 0.75, 2, 680 + f * 5, tint, 0.7), 0);
    m.face([u0, v0], [u1, v0], y1, y + F, E, band(skin, 0.75, 1, 0.5, bay, edgeC), 0);
  }
  // Deep fascia with the name between a red and a white line, capped by a teal roof edge.
  const c = 3.2, a0 = u0 - 0.8, a1 = u1 + 0.8, b0 = v0 - 0.8, b1 = v1 + 1.4, top = H + 0.25 + c;
  const crown = (l: number, h: number, k = 1) => sign(skin, l, h, 4, WORD.club, 0, k);
  m.face([a0, b1], [a1, b1], H + 0.25, top, W, crown(a1 - a0, c), 0);
  m.face([a0, b0], [a1, b0], H, top, E, crown(a1 - a0, c + 0.25, 0.8), 0);
  for (const [u, d] of [[a0, N], [a1, SO]] as [number, P2][]) m.face([u, b0], [u, b1], H, top, d, crown(b1 - b0, c + 0.25), 0);
  under(m, a0, a1, b1, v1, H + 0.25, soffit(3, 1.4, 1, WARM));
  const cap = band(COL.teal, 0.7, 0, 0.45, 6);
  const t0 = a0 - 0.3, t1 = a1 + 0.3, s0 = b0 - 0.3, s1 = b1 + 0.3;
  m.face([t0, s1], [t1, s1], top, top + 0.7, W, cap, 0);
  m.face([t0, s0], [t1, s0], top, top + 0.7, E, cap, 0);
  for (const [u, d] of [[t0, N], [t1, SO]] as [number, P2][]) m.face([u, s0], [u, s1], top, top + 0.7, d, cap, 0);
  m.flat(t0, s0, t1, s1, top + 0.7, solid([0.16, 0.17, 0.18], 0.02, S.roof, 0.8));
  m.flat(t0, s0, t1, s1, top, solid(skin, 0.2), true);
  if (fine) m.box(u0 + 6, v0 + 3, top + 0.7, u0 + 16, v0 + 7, top + 2.1, louvre(0.03), 'nsewt', solid(COL.steel));
}

function mast(m: Mesh, u: number, v: number, h: number, lod: number) {
  const st = solid(COL.steel, 0.12, S.paint, 0.5);
  if (lod < 2) {
    m.box(u - 0.18, v - 0.18, 0, u + 0.18, v + 0.18, h, st, 'nsew');
    m.box(u - 1.8, v - 0.2, h - 0.2, u + 1.8, v + 0.2, h + 0.1, st, 'nsewtb');
  }
  const L = lamp(COOL, 8);
  if (lod === 0) for (const d of [-1.2, 0, 1.2]) m.box(u + d - 0.4, v - 0.3, h + 0.1, u + d + 0.4, v + 0.3, h + 0.7, L, 'nsewtb');
  else m.box(u - 1.5, v - 0.3, h, u + 1.5, v + 0.3, h + 0.8, L, 'nsewb');
}

/** Glowing balloon lamp on a pole, as strung along the paddock lane. */
function balloon(m: Mesh, u: number, v: number, h: number, c: RGB, lod: number) {
  if (lod < 2) m.box(u - 0.07, v - 0.07, 0, u + 0.07, v + 0.07, h, solid(COL.steel, 0.3), 'nsew');
  const L = lamp(c, 2.2), r = 0.7, n = lod === 0 ? 10 : 6, rows = lod === 0 ? 5 : 3;
  const P = (i: number, j: number): P3 => {
    const a = (i / n) * 6.2832, b = -1.5708 + (j / rows) * 3.1416;
    return [u + Math.cos(a) * Math.cos(b) * r, v + Math.sin(a) * Math.cos(b) * r, h + r + Math.sin(b) * r];
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const a = ((i + 0.5) / n) * 6.2832;
    m.quad([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], [Math.cos(a), Math.sin(a), ((j + 0.5) / rows) * 2 - 1], L);
  }
}

function rng(seed: number) { let s = seed * 9301 + 49297; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

/** Freight cases left in the yard. */
function freight(m: Mesh, u: number, v: number, n: number, seed: number) {
  const R = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = u + i * 2.6 + R(), z = v + R() * 2, h = 1 + R() * 1.4, w = 0.8 + R() * 0.5;
    const c = R() < 0.4 ? sc(TEAMS[seed % TEAMS.length], 0.8) : R() < 0.5 ? COL.dark : COL.grey;
    m.box(x, z, 0, x + w * 2, z + w * 1.3, h, solid(c, 0.05, S.paint, 0.5));
  }
}
function container(m: Mesh, u: number, v: number, c: RGB, stack = 1) {
  for (let i = 0; i < stack; i++) m.box(u, v, i * 2.6, u + 12, v + 2.5, i * 2.6 + 2.55, solid(sc(c, 1 - i * 0.2), 0.04, S.corrugated, 0.6));
}

/** Small peaked gazebo. */
function gazebo(m: Mesh, u: number, v: number, s: number, seed: number) {
  const e = 2.8, t = 4.6, wall: Surf = { k: K.tentWall, col: COL.fabric, a: 2 * s, b: e, c: seed, lit: sc(SOFT, 0.9) };
  const C: P2[] = [[u - s, v - s], [u + s, v - s], [u + s, v + s], [u - s, v + s]], O = [E, SO, W, N];
  for (let i = 0; i < 4; i++) {
    const a = C[i], b = C[(i + 1) % 4], o = O[i];
    m.face(a, b, 0, e, o, { ...wall, c: seed + i }, 0);
    m.quad([[a[0], a[1], e], [b[0], b[1], e], [u, v, t], [u, v, t]], [o[0], o[1], 1], { k: K.tent, col: COL.fabric, a: 0, b: -3, c: seed, lit: sc(SOFT, 0.9) },
      { st: [[-s, 0], [s, 0], [0, 3], [0, 3]] });
  }
}

/** Hoarding along the edge of the compound. */
function hoarding(m: Mesh, pts: P2[], lod: number) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), o: P2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    const s = sign(COL.dark, fit(l, 10), 2.2, 3, WORD.gp, i * 3, 0.6);
    m.face(a, b, 0, 2.2, o, s, 0);
    if (lod < 2) m.face(a, b, 0, 2.2, [-o[0], -o[1]], solid(COL.grey, 0.05), 0);
  }
}

function ground(m: Mesh, lod: number) {
  const y = 0.22;
  const g = (col: RGB, kind: number, k: number): Surf => ({ k: K.ground, col, a: kind, lit: sc(COOL, k) });
  const patch = (p: P2[], s: Surf, h = y) => m.quad(p.map(([u, v]) => [u, v, h] as P3), [0, 0, 1], s, { st: p });
  // Paddock lane along the building.
  patch([[0, 22], [259, 22], [259, 42], [0, 42]], g(COL.apron, 1, 1), y + 0.03);
  patch([[259, 18], [330, 18], [330, 40], [259, 40]], g(COL.asphalt, 0, 0.6), y + 0.03);
  // Compound.
  patch([[12, 42], [120, 42], [120, 85], [14, 80]], g(COL.asphalt, 0, 0));
  patch([[120, 42], [200, 42], [200, 91], [120, 85]], g(COL.asphalt, 0, 0));
  patch([[200, 42], [232, 42], [228, 93], [200, 91]], g(COL.asphalt, 0, 0));
  patch([[232, 44], [257, 46], [250, 95], [228, 93]], g(COL.asphalt, 0, 0));
  // Pit lane on the far side.
  if (lod < 2) patch([[0, -16], [330, -16], [330, 4], [0, 4]], g(COL.asphalt, 2, 1));
}

function compound(m: Mesh, lod: number, units: boolean) {
  const h = SHEDS.hall, l = SHEDS.lodge;
  m.at(h.u, h.v, h.ang, () => marquee(m, h.len, h.wid, 4.6, 4.4, 3, lod, 1.1));
  club(m, l.u0, l.u1, l.v0, l.v1, 2, 6, 21, lod, { word: WORD.media });
  for (const [u, v, t] of MASTS) mast(m, u, v, t, lod);
  if (!units) return;

  // Back row: low team units along the paddock lane, kept under the pit building's upper floor.
  const back: [number, number, number][] = [[16, 40, 0], [46, 66, 1], [76, 98, 2], [106, 126, 3], [164, 188, 7]];
  back.forEach(([a, b, t], i) => club(m, a, b, 45, 56, 2, t, 100 + i * 17, lod, { dark: i % 3 === 2, word: [2, 5, 7, 1, 5][i], F: 4.0, k: 0.95 }));

  // Front row: floodlit marquees and one low unit, leaving the long range in view.
  club(m, 18, 50, 65, 76, 2, 3, 300, lod, { word: WORD.gp, F: 4.2 });
  m.at(80, 72, 0, () => marquee(m, 36, 14, 4.2, 3.8, 11, lod));
  club(m, 108, 134, 66, 79, 3, 0, 350, lod, { dark: true, word: WORD.gp, F: 4.4 });
  m.at(168, 76, 0, () => marquee(m, 30, 14, 4.2, 3.8, 13, lod, 1.05));
  club(m, 196, 222, 70, 84, 3, 5, 500, lod, { word: WORD.city, F: 4.4 });

  // The larger club on the lot by the Flyer, turned toward the approach.
  m.at(287, 94, 1.0, () => {
    const p: P2[] = [[-30, -14], [30, -14], [30, 16], [-30, 16]];
    m.quad(p.map(([u, v]) => [u, v, 0.25] as P3), [0, 0, 1], { k: K.ground, col: COL.asphalt, a: 3, lit: sc(WARM, 1) }, { st: p });
    paddockClub(m, -24, 24, -8, 8, lod);
  });
  hoarding(m, [[14, 80.5], [120, 85.5], [200, 91.5], [228, 93.5]], lod);
  if (lod === 2) return;
  for (let i = 0; i < 9; i++) balloon(m, 22 + i * 26, 42.5, 7, i % 3 === 1 ? [1.0, 0.55, 0.3] : [1.0, 0.95, 0.88], lod);
  for (let i = 0; i < 8; i++) balloon(m, 56 + i * 24, 80 + i * 1.4, 6.5, i % 3 === 2 ? [1.0, 0.55, 0.3] : [1.0, 0.95, 0.88], lod);
  for (let i = 0; i < 4; i++) gazebo(m, 198 + i * 7, 62, 2.8, 30 + i * 4);
  for (let i = 0; i < 3; i++) gazebo(m, 140 + i * 6.5, 58, 2.8, 60 + i * 4);
  container(m, 74, 59, [0.45, 0.45, 0.46]); container(m, 110, 60, TEAMS[3]);
  container(m, 160, 61, [0.45, 0.45, 0.46]);
  if (lod === 0) {
    freight(m, 50, 38.5, 4, 1); freight(m, 104, 38.5, 5, 2); freight(m, 122, 39, 3, 3); freight(m, 158, 38.5, 3, 4);
    freight(m, 142, 66, 3, 5); freight(m, 20, 60, 3, 6); freight(m, 176, 60, 4, 7); freight(m, 20, 38.5, 4, 8);
  }
}

export function buildModel(lod: number, units = true): Mesh {
  const m = new Mesh();
  MAIN.cores.forEach(([a, b], i) => {
    core(m, a, b, i, lod);
    if (i < MAIN.cores.length - 1) block(m, b, MAIN.cores[i + 1][0], i, lod);
  });
  raceControl(m, lod);
  ground(m, lod);
  compound(m, lod, units);
  return m;
}
