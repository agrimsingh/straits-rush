// Ground storeys: the colonnade of Far East Square, the hotel drop-off and the glass link over the lane.
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { GAIN, ind, lamp, M, paint } from './look';
import { MEZZ, MEZZ_ON, SHOP } from './night';
import { interior, rooms, strip, under } from './skin';
import { beam, bollard, cassettes, cctv, clip, column, decking, door, downlight, flat, glaze, louvre, mapped, P, planter, shrub, soffit, turned } from './parts';
import type { Patch } from './parts';
import { B0, BAY, BB, BD, COLS, CR, east, F, FL, fr, GD, GE, HD, HE, HW, K1, LB, LEAN, LF, LK0, LK1, MEZ, R1, REAR, SOF, T0, T1, TB, TD, TOP, W0, W1, WB, west } from './plan';
import { front, gym, hall, lined, unit } from './rooms';
import type { Tenant } from './rooms';

const WARM: Hex = '#ffdcb8';
const SLAB = MEZ + 0.22;
const smoke = (seed: number, lit = 0.15) => mapped('office-open', seed, lit, { tint: '#3a444a', kelvin: 4800, reflect: 0.6, grade: { gain: 0.4, chroma: 0.1, steady: 0.3, recess: [0, 1.2] } });

/** Mezzanine glazing, about half of it lit in short runs. */
function mezz(k: Kit, q: HeroFrame, sd: number) {
  const n = Math.max(1, Math.round(q.len / BAY)), w = q.len / n;
  if (k.far) {
    // The same lit bays as the sheet.
    const on = (i: number) => MEZZ_ON[(i + sd * 3) % 16] === '1';
    for (let i = 0; i < n;) {
      let e = i + 1; while (e < n && on(e) === on(i)) e++;
      k.pane(q, i * w, SLAB, e * w, SOF, 0, smoke(sd * 50 + i, on(i) ? MEZZ : 0));
      i = e;
    }
    return;
  }
  interior(k, 'mezz', q, 0, SLAB, q.len, SOF, 0, GAIN.mezz, sd * 6, BAY / w);
  if (!k.near) return;
  k.use(M.mull);
  for (let i = 0; i <= n; i++) { const c = Math.min(q.len - 0.03, Math.max(0.03, i * w)); k.box(q, c - 0.03, SLAB, -0.12, c + 0.03, SOF, 0.08, 13); }
  for (const y of [SLAB + 0.05, SLAB + 0.7 * (SOF - SLAB), SOF - 0.06]) k.box(q, 0, y - 0.03, -0.08, q.len, y + 0.03, 0.06, 49);
}

/** Clad pier between shopfronts, standing proud so each front sits in its own recess. */
function pier(k: Kit, g: HeroFrame, c: number, w = 0.5) {
  k.use({ ...M.grey, tint: '#62666a' }); k.bevel(g, c - w / 2, FL, -0.4, c + w / 2, MEZ, 0.25, 0.05, 13);
  if (k.near) {
    k.use({ ...M.kerb, tint: '#4a4c4e' }); k.box(g, c - w / 2 - 0.01, FL, 0, c + w / 2 + 0.01, FL + 0.3, 0.26, 29);
    k.use(M.ring); for (const y of [1.4, 2.6]) k.box(g, c - w / 2 - 0.005, FL + y, 0, c + w / 2 + 0.005, FL + y + 0.02, 0.255, 13);
  }
}

const TENANTS: Tenant[] = [
  { tile: 'iRest', room: 'restaurant' },
  { tile: 'iBake', room: 'cafe' },
  { tile: 'iMart', room: 'shop', light: '#fff0e0' },
  { tile: 'iBake', room: 'cafe', flip: true },
  { tile: 'iCafe', room: 'restaurant' },
  { tile: 'iRest', room: 'restaurant', flip: true },
];

function colonnade(k: Kit) {
  const G0 = B0 + 1.5, g = fr(G0, GD, GE, GD), X = (s: number) => s - G0, e = fr(GE, GD, GE, BB), out = 1.2;
  const C = (i: number) => X(COLS[i]);
  for (const [q, sd] of [[g, 1], [e, 2]] as [HeroFrame, number][]) {
    mezz(k, q, sd);
    const L = q.len + (sd === 1 ? out : 0);
    k.use(M.fascia); k.box(q, 0, MEZ, -0.1, L, SLAB, out, 13 | 16);
    if (k.near) {
      k.use(M.ring); k.rect(q, 0, MEZ + 0.1, L, MEZ + 0.12, out + 0.005);
      for (let s = BAY; s < L; s += BAY) k.rect(q, s, MEZ, s + 0.02, SLAB, out + 0.005);
      k.use(M.mull); k.box(q, 0, MEZ - 0.04, out - 0.12, L, MEZ, out - 0.04, 35);
    }
    soffit(k, q, 0, 0, L, out, MEZ);
    for (let s = 2; s < q.len; s += 4) downlight(k, q, s, 0.8, MEZ, Math.round(s / 4) % 2 === 0 ? 0.7 : 0, WARM, 6);
  }
  const E = east(SOF);
  soffit(k, F, B0, GD, E, BD, SOF); soffit(k, F, GE, BB, E, GD, SOF);
  decking(k, F, B0, GD - 1.6, E + 0.6, GD, FL, M.pave, M.paveF, 3.2);
  if (k.far) { decking(k, F, B0, GD, E + 0.6, BD, FL, M.pave, M.paveF, 3.2); decking(k, F, GE, BB, E + 0.6, GD, FL, M.pave, M.paveF, 3.2); }
  else {
    // Light from the shopfronts falls across the walkway.
    strip(k, 'spill', F, B0, GE, GD, BD, FL, GAIN.spill, false, -COLS[0]);
    strip(k, 'spill', e, 0, e.len, 0, E + 0.6 - GE, FL, GAIN.spill);
    decking(k, F, GE, GD, E + 0.6, BD, FL, M.pave, M.paveF, 3.2);
  }
  k.use(M.kerb); k.box(F, B0, -0.5, BB, E + 0.6, FL, BD, 13);
  if (k.near) {
    // Darker granite borders, a drainage channel and a two-step edge down to the lane.
    k.use({ ...M.kerb, tint: '#4e5052' }); k.floor(F, B0, BD - 0.4, E + 0.6, BD, FL + 0.005);
    k.use(M.kerb); k.box(F, E + 0.6, -0.5, BB, E + 1.0, FL - 0.07, BD, 29);
    // Downstand beams across the soffit at each column and a perimeter beam along the edge.
    k.use({ ...M.soffitF, tint: '#62666a' });
    for (const s of COLS) k.box(F, s - 0.25, SOF - 0.35, s > GE ? BB : GD, s + 0.25, SOF, BD - 0.3, 44);
    for (const d of [-6.9, -12.4, -17.8]) k.box(F, GE, SOF - 0.3, d - 0.2, E - 0.3, SOF, d + 0.2, 35);
    k.use({ ...M.soffitF, tint: '#6a6e72' });
    k.box(F, B0, SOF - 0.22, BD - 0.35, E, SOF, BD - 0.02, 39); k.box(F, E - 0.35, SOF - 0.22, BB, E - 0.02, SOF, BD - 0.35, 44);
  }
  const J = [0.8, 3.1, 3.33, 5.1, 5.33];
  for (const s of COLS) column(k, F, s, BD - 1.0, CR, FL, SOF, M.col, J);
  for (const d of [-6.9, -12.4, -17.8]) column(k, F, COLS[8], d, CR, FL, SOF, M.col, J);
  for (let i = 0; i < 8; i++) for (const o of [2, 6]) downlight(k, F, COLS[i] + o, -2.6, SOF, o < 3 ? 0.7 : 0, WARM, 10);
  for (const d of [-4, -9.6, -15]) downlight(k, F, 67.8, d, SOF, 0.7, WARM, 10);

  // Frontage from west to east, one use per structural bay.
  unit(k, g, 0, C(1) + 3.1, TENANTS[0], 0);
  unit(k, g, C(1) + 3.6, C(2) - 0.25, TENANTS[1], 1);
  pier(k, g, C(1) + 3.35);
  unit(k, g, C(2) + 0.25, C(3) - 0.25, TENANTS[2], 2);
  hall(k, g, C(3) + 0.25, C(4) - 0.25);
  unit(k, g, C(4) + 0.25, C(5) - 0.25, TENANTS[3], 3);
  unit(k, g, C(5) + 0.25, C(6) - 0.25, TENANTS[4], 4);
  const dep = 8.8;
  gym(k, g, C(6) + 0.25, g.len, dep);
  for (const i of [2, 3, 4, 5, 6]) pier(k, g, C(i));
  unit(k, e, dep + 0.4, e.len, TENANTS[5], 5); pier(k, e, dep + 0.2, 0.4);
  // Close the west end.
  const wl = fr(G0, W1 - 3, G0, GD);
  cassettes(k, wl, 0, FL, wl.len, SOF, 0, M.grey);
  const wf = fr(W0 + 1.5, W1 - 3, G0, W1 - 3);
  glaze(k, wf, 0, FL, wf.len, SOF, 0, smoke(17, 0.1), { bay: 2, rows: [MEZ] });

  // Fittings along the walkway.
  COLS.slice(0, 8).forEach((s, i) => { if (i % 3 === 1) planter(k, F, s + 1.3, BD - 1.1, FL, i); });
  planter(k, F, COLS[8], -8.3, FL, 2); planter(k, F, COLS[8], -16.4, FL, 1);
  cctv(k, F, COLS[8], 3.6, BD - 0.48); cctv(k, F, COLS[3], 3.6, BD - 0.48);
  // Canopy at the west corner.
  k.use(M.fascia); k.box(F, -1.5, MEZ - 0.1, W1 - 3, B0 + 1.5, MEZ + 0.3, W1 + 0.6, 63);
}

function service(k: Kit) {
  const w = fr(W0 + 1.5, WB, W0 + 1.5, W1 - 3), L = w.len;
  soffit(k, F, W0, WB, B0 + 1.5, W1, SOF);
  k.use(M.grey); k.wall(w, 0, -0.5, L, SOF, 0, [[8, 0, 16, 4.0]]);
  k.use(M.void); k.rect(w, 8, 0, 16, 4.0, -3); k.use(M.greyE); k.reveal(w, 8, 0, 16, 4.0, -3, 0);
  if (!k.far) { k.use(M.timberD); k.box(w, 7.8, 4.3, 0, 16.2, 6.4, 0.3, 61); k.pic('park', w, 8.0, 4.35, 16.0, 6.35, 0.32, 0.4); }
  glaze(k, w, 18, SLAB + 0.4, L - 1, SOF - 0.6, 0.02, smoke(5, 0.1), { rows: [5.6] });
  glaze(k, w, 1, SLAB + 0.4, 7, SOF - 0.6, 0.02, smoke(6, 0), { cheap: true });
  for (let s = 1; s < L; s += 8.5) column(k, w, s === 9.5 ? 7.2 : s, 1.0, 0.45, 0, SOF);
  for (let i = 0; i + 1 < REAR.length; i++) {
    const g = fr(...REAR[i], ...REAR[i + 1]);
    if (i < 4 || i === 7) { glaze(k, g, 0, 0, g.len, MEZ, 0, mapped(i % 2 ? 'cafe' : 'shop', 80 + i, SHOP), { cheap: i > 0 && i < 7, bay: 2.5, rows: [2.7] }); glaze(k, g, 0, MEZ, g.len, SOF, 0, smoke(90 + i, 0.1), { cheap: i > 0 && i < 7, rows: [5.8] }); }
    else { k.use(M.grey); k.rect(g, 0, -0.5, g.len, SOF); }
  }
  const r = fr(GE, BB, R1, BB);
  glaze(k, r, 0, 0, r.len, SOF, 0, smoke(95, 0.1), { rows: [MEZ] });
}

function hotel(k: Kit) {
  const g = fr(HW, HD, HE, HD), L = g.len, e = fr(HE, HD, HE, K1), w = fr(HW, TB, HW, HD), n = fr(T1, TB, HW, TB), LH = 4.4, LV = 5.8;
  soffit(k, F, LEAN, K1, T1, TD, SOF, true); soffit(k, F, LEAN, TB, HW, K1, SOF, true);
  decking(k, F, LEAN - 2.4, K1, T1, TD - 0.2, FL, M.paveH, { ...M.paveF, tint: '#6a6c72' }, 3.2);
  k.use(M.kerb); k.box(F, LEAN - 2.4, -0.5, K1, T1, FL, TD - 0.2, 13);
  const lv: HeroSurface = { ...M.slatD, tint: '#342c2a' };
  // Back wall closing the strip's side.
  const bk = fr(HE, K1, T1, K1);
  cassettes(k, bk, 0, -0.5, bk.len, LH, 0, M.corten, 1.05, 1.6);
  louvre(k, bk, 0, LH, bk.len, SOF, 0, lv, 0.2, 0.14);
  cassettes(k, e, 0, FL, e.len, SOF, 0, M.corten, 1.0, 1.6);
  // Lane side: glazed lounge below, panelled cladding and a louvre band above.
  if (k.far) glaze(k, w, 8, FL, w.len - 0.4, LH, -0.3, mapped('restaurant', 44, 0.25, { kelvin: 3000, tint: '#4a3e38', reflect: 0.5, see: 0.5, grade: { gain: 0.5, chroma: 0.3, steady: 0.2 } }), { bay: 1.6, rows: [FL + 2.8], frame: M.mullH, per: 5 });
  else {
    rooms(k, 'iRest', w, 8, FL, w.len - 0.4, LH, -0.3, GAIN.shop * 0.5);
    if (k.near) {
      k.use(M.mullH);
      for (let i = 0; i <= 5; i++) { const s = 8 + ((w.len - 8.4) * i) / 5; k.box(w, s - 0.04, FL, -0.3, s + 0.04, LH, -0.2, 13); }
      k.box(w, 8, FL + 2.8, -0.3, w.len - 0.4, FL + 2.88, -0.2, 49);
    }
  }
  k.use(M.cortenE); k.reveal(w, 8, FL, w.len - 0.4, LH, -0.3, 0.02);
  k.use(M.corten); k.rect(w, 8, -0.5, w.len, FL, 0.02);
  cassettes(k, w, w.len - 0.4, -0.5, w.len, LH, 0.02, M.corten);
  cassettes(k, w, 0, -0.5, 8, LH, 0, M.corten, 1.15, 1.6);
  cassettes(k, w, 0, LH, w.len, LV, 0, M.corten, 1.2, 1.4);
  louvre(k, w, 0, LV, w.len, SOF, 0, lv, 0.2, 0.14);
  k.use(M.corten); k.rect(n, 0, -0.5, n.len, SOF);
  // Front: a recessed lobby on the left, weathered metal with deep fins on the right.
  const lw = 5.2, rec = 0.9;
  cassettes(k, g, lw, FL, L, SOF, 0, M.corten, 1.2, 1.7);
  cassettes(k, g, 0, LH, lw, SOF, 0, M.corten, 1.3, 1.3);
  k.use(M.cortenE); k.reveal(g, 0.3, FL, lw, LH, -rec, 0); k.rect(g, 0, FL, 0.3, LH);
  k.use(M.paveF); k.floor(g, 0.3, -rec, lw, 0, FL);
  if (!k.far) {
    k.use({ ...M.cortenE, tint: '#4a3c36', metal: 0.3, rough: 0.5 });
    for (let s = lw + 0.1; s < L; s += 1.2) if (s < lw + 1.5 || s > lw + 4.6) k.box(g, s - 0.04, FL, 0, s + 0.04, SOF, 0.22, 13);
    k.box(g, 0, LH, 0, lw + 0.15, LH + 0.18, 0.25, 61);
  }
  if (k.near) {
    const c = (0.3 + lw) / 2;
    lined(k, 'iHall', g, 0.3, lw, FL, LH, -rec, 2.4, GAIN.lobby, false, false, '#ffc890');
    k.use(ind('fabric', '#5e4c40')); for (const d of [-2.2]) { k.box(g, 0.5, FL, d - 0.5, 1.3, FL + 0.45, d + 0.5, 31); k.box(g, 0.5, FL + 0.45, d - 0.5, 0.7, FL + 0.85, d + 0.5, 31); }
    for (let j = 0; j < 2; j++) {
      const d = -1.6 - j * 1.1;
      k.use({ ...lamp('#ffd4a8', 0.9), indoor: 0.8 }); k.blob(k.p(g, c, 3.2, d), 0.2, 0.2, 0.2, 10);
      k.use(ind('steel-dark', '#333333')); k.stick(g, [c, 3.4, d], [c, LH, d], 0.01, 3);
      k.light(k.p(g, c, 2.9, d), '#ffd8b0', 0.8, 6);
    }
    front(k, g, 0.3, lw, FL, LH, -rec, 1.6, M.mullH, 2.65, M.clear);
    door(k, g, c, FL, -rec, M.mullH);
    const lc = lw + 3.0, gold: HeroSurface = { ...M.letters, tint: '#b08a60', glow: 0.45, glowColor: '#ffc890' };
    k.letters('clan', g, lc, 2.5, 0, 0.05, gold, 0.3);
    k.use(gold);
    k.slab(g, [[lc - 0.2, 3.5], [lc + 0.08, 3.5], [lc + 0.75, 2.82], [lc + 0.46, 2.82]], 0, 0.06);
    k.slab(g, [[lc - 0.11, 3.22], [lc + 0.03, 3.08], [lc - 0.3, 2.82], [lc - 0.6, 2.82]], 0, 0.06);
    downlight(k, g, c, -0.45, LH, 0.5, WARM, 5);
  } else if (k.far) k.pane(g, 0.3, FL, lw, LH, -rec, mapped('lobby', 41, 0.3, { kelvin: 3000, tint: '#4a3c34' }));
  else rooms(k, 'iHall', g, 0.3, FL, lw, LH, -rec, GAIN.lobby * GAIN.shop);

  // Two tall columns carrying the glass canopy.
  // The western column stands under the leaning face and rises to meet it. Above the canopy both shafts sit in shade.
  column(k, F, 82.9, TD - 2.2, 0.56, FL, SOF + ((LEAN - 82.9 + 0.56) / (LEAN - T0)) * (TOP - SOF), M.colH, [2.2, 4.4, 7.4], 'colmW');
  column(k, F, 94.0, TD - 2.2, 0.56, FL, SOF, M.colH, [2.2, 4.4]);
  const c0 = 79.6, c1 = 97.4, cd = -0.6, ch = 4.7, t = 0.24;
  k.use(M.canopy);
  k.box(F, c0, ch, cd - 0.14, c1, ch + t, cd, 63); k.box(F, c0, ch, HD, c0 + 0.14, ch + t, cd - 0.14, 63); k.box(F, c1 - 0.14, ch, HD, c1, ch + t, cd - 0.14, 63);
  if (k.far) { k.use(M.frosted); k.floor(F, c0, HD, c1, cd, ch + t - 0.02, true); k.floor(F, c0, HD, c1, cd, ch + t); }
  else {
    k.use({ mat: 'glass-clear', tint: '#8a9a9e', frost: 0.6 }); k.floor(F, c0, HD, c1, cd, ch + t - 0.02);
    // Frosted underside with its grid of downlights.
    under(k, 'cano', F, c0, c1, HD, cd, ch + t - 0.04, GAIN.cano);
    k.use(M.rib);
    const n2 = 12;
    for (let i = 1; i < n2; i++) { const s = c0 + ((c1 - c0) * i) / n2; k.box(F, s - 0.04, ch + 0.02, HD, s + 0.04, ch + t - 0.03, cd - 0.14, 44); }
    for (let d = HD + 2.1; d < cd - 1; d += 2.1) k.box(F, c0 + 0.14, ch + 0.06, d - 0.04, c1 - 0.14, ch + t - 0.03, d + 0.04, 35);
    k.use(M.canopy); k.box(F, c0 + 0.14, ch - 0.12, TD - 2.32, c1 - 0.14, ch + 0.06, TD - 2.08, 35);
    for (let s = c0 + 2.2; s < c1; s += 4.4) downlight(k, F, s, TD - 2.2, ch - 0.12, 0.7, WARM, 9);
  }
  for (let s = 78.5; s < T1 - 1; s += 1.8) if (s > 82 || s < 80) bollard(k, F, s, TD - 0.6, s > LEAN - 2.4 ? FL : 0);
  // Wayfinding totem at the drop-off.
  if (k.near) {
    const q = turned(F, T1 - 1.2, TD - 1.6, 0.9);
    k.use(paint('#1e1c1c', { rough: 0.5, metal: 0.3 })); k.box(q, -0.42, FL, -0.12, 0.42, FL + 2.6, 0, 63);
    k.pic('totem', q, -0.4, FL + 0.15, 0.4, FL + 2.55, 0.01, 0.3, { bounce: 0.3 });
  }
  // Planting bed beside the lane.
  if (!k.far) {
    k.use(M.kerb); k.box(F, HW - 3.4, 0, -22, HW - 1.6, 0.5, -11.5, 31);
    if (k.near) for (let d = -21.3, i = 0; d < -12; d += 1.4, i++) k.inst(`shrub${i % 3}`, F, HW - 2.5, 0.5, d, (q, L2) => shrub(q, L2, 0, 0, 0, 0.75, 0.9 + (i % 3) * 0.2, i % 3));
  }
}

/** Glass link bridge across the lane: a deep slab, point-fixed glazing on both sides and a pitched glazed roof. */
function link(k: Kit) {
  const a = (h: number) => east(h) - 0.4, b = (h: number) => west(h) + 0.4;
  const h0 = LK0, fl = LK0 + 0.5, h1 = LK1, rise = 0.9, mid = (LF + LB) / 2, dep = LF - LB;
  const front_: Patch = { f: F, l: a, r: b, d: flat(LF) };
  const bk = fr(200, LB, 0, LB), back: Patch = { f: bk, l: (h) => 200 - b(h), r: (h) => 200 - a(h), d: flat(0) };
  const edge = paint('#2a3a3c', { rough: 0.4, metal: 0.4, wear: 0.3, age: 0.3 });
  const Q = (p: Patch, y0: number, y1: number, o = 0) => [P(k, p, p.l(y0), y0, o), P(k, p, p.r(y0), y0, o), P(k, p, p.r(y1), y1, o), P(k, p, p.l(y1), y1, o)] as [Vec3, Vec3, Vec3, Vec3];
  // Slab and ribbed underside.
  k.use(edge); k.quad(...Q(front_, h0, fl, 0.05)); k.quad(...Q(back, h0, fl, 0.05));
  soffit(k, F, a(h0), LB, b(h0), LF, h0);
  k.use(k.near ? { ...M.paveF, tint: '#5a5e60' } : M.deck); k.floor(F, a(fl), LB, b(fl), LF, fl);
  // Pitched roof.
  const R = (d: number, h: number, side: number): Vec3 => k.p(F, side ? b(h) : a(h), h, d);
  for (const d of [LF, LB]) {
    const q: [Vec3, Vec3, Vec3, Vec3] = [R(d, h1, 0), R(d, h1, 1), R(mid, h1 + rise, 1), R(mid, h1 + rise, 0)];
    if (k.near) { k.use({ mat: 'glass-clear', tint: '#7aa4ac', frost: 0.55 }); k.quadT(...q, [0, 1, 0]); k.quadT(...q, [0, -1, 0]); }
    else { k.use({ ...M.frosted, tint: '#4e6468' }); k.quadT(...q, [0, 1, 0]); }
  }
  if (!k.near) {
    for (const p of [front_, back]) k.m.window(...Q(p, fl, h1), { room: 'office-open', tint: '#3e6c70', lit: 0.3, kelvin: 3800, reflect: 0.6, seed: 3, depth: 4, mullion: false, bars: [8, 1], frameColor: '#2a3c3e', grade: { gain: 0.7, chroma: 0.4, steady: 0.2, bar: 0.08 } });
    return;
  }
  const pitch = 1.13, xs: number[] = [];
  for (let x = 77.3 - 6 * pitch; x < b(fl); x += pitch) xs.push(x);
  for (const p of [front_, back]) {
    const X = (x: number) => (p === front_ ? x : 200 - x), E = [p.l(fl) - 1, ...xs.map(X).sort((m, n) => m - n), p.r(fl) + 1];
    for (let i = 0; i + 1 < E.length; i++) {
      const u0 = Math.max(E[i], p.l(fl)), u1 = Math.min(E[i + 1], p.r(fl)), v0 = Math.max(E[i], p.l(h1)), v1 = Math.min(E[i + 1], p.r(h1));
      if (u1 - u0 < 0.02) continue;
      k.use(M.clearL); k.quad(P(k, p, u0, fl), P(k, p, u1, fl), P(k, p, Math.max(v0, v1), h1), P(k, p, Math.min(v0, v1), h1));
      // Point fixings at the foot of each pane.
      k.use(M.steel);
      if (u1 - u0 > 0.8) for (const u of [u0 + 0.15, u1 - 0.15]) for (const y of [fl + 0.2, fl + 0.6]) k.box(p.f, u - 0.04, y - 0.04, p.d(y) - 0.02, u + 0.04, y + 0.04, p.d(y) + 0.03, 61);
    }
    k.use(M.mull);
    for (const x of xs.map(X)) if (x > p.l(h1) + 0.1 && x < p.r(h1) - 0.1) beam(k, p, x, fl, x, h1, 0.05, 0.05);
    beam(k, p, p.l(h1), h1 - 0.08, p.r(h1), h1 - 0.08, 0.16, 0.1);
    beam(k, p, p.l(fl + 2.6), fl + 2.6, p.r(fl + 2.6), fl + 2.6, 0.06, 0.06);
    // Balustrade and handrail inside the glass.
    k.use({ ...M.clearL, transmit: '#b0c8cc' }); k.quad(...Q(p, fl, fl + 1.05, -0.25));
    k.use(M.steel); k.box(p.f, p.l(fl + 1.05), fl + 1.03, p.d(fl) - 0.3, p.r(fl + 1.05), fl + 1.09, p.d(fl) - 0.22, 51);
  }
  // Rafters, ridge, purlins and underside ribs.
  for (const x of xs) {
    if (x < a(h1 + rise) || x > b(h1 + rise)) continue;
    k.use(M.mull);
    for (const d of [LF, LB]) k.stick(F, [x, h1 - 0.05, d], [x, h1 + rise - 0.05, mid], 0.05, 4);
    k.box(F, x - 0.05, h1 - 0.2, LB, x + 0.05, h1 - 0.05, LF, 44);
  }
  k.use(M.mull);
  k.box(F, a(h1 + rise), h1 + rise - 0.15, mid - 0.07, b(h1 + rise), h1 + rise, mid + 0.07, 35);
  for (const o of [-1, 1]) k.box(F, a(h1), h1 + rise / 2 - 0.12, mid + (o * dep) / 4 - 0.04, b(h1), h1 + rise / 2 - 0.04, mid + (o * dep) / 4 + 0.04, 35);
  k.use(edge);
  for (const d of [LF - 0.4, mid, LB + 0.4]) k.box(F, a(h0), h0 - 0.3, d - 0.15, b(h0), h0, d + 0.15, 35);
  for (let x = a(h0) + 1; x < b(h0); x += pitch * 2) k.box(F, x - 0.08, h0 - 0.2, LB + 0.4, x + 0.08, h0, LF - 0.4, 44);
  // Doorways at both ends and a line of light under the ridge.
  for (const [side, dir] of [[0, 1], [1, -1]] as const) {
    const at = (d: number, h: number): Vec3 => k.p(F, (side ? west(h) - 0.03 : east(h) + 0.03), h, d);
    const q: [Vec3, Vec3, Vec3, Vec3] = dir > 0 ? [at(mid + 1.6, fl), at(mid - 1.6, fl), at(mid - 1.6, fl + 2.6), at(mid + 1.6, fl + 2.6)] : [at(mid - 1.6, fl), at(mid + 1.6, fl), at(mid + 1.6, fl + 2.6), at(mid - 1.6, fl + 2.6)];
    k.m.window(...q, mapped('lobby', 60 + side, 0.4, { kelvin: 3600, tint: '#30363c' }));
  }
  k.use({ ...M.paveF, tint: '#8a8478', glow: 0.12, glowColor: '#fff0dc' }); k.floor(F, a(fl), LB, b(fl), LF, fl + 0.02);
  // Slanted light bars under the roof, as the night photos show them.
  k.use(lamp('#fff0e0', 1.4));
  for (let x = a(h1) + 0.8, i = 0; x < b(h1) - 0.8; x += pitch * 1.5, i++) {
    const o = i % 2 ? 0.5 : -0.5;
    k.stick(F, [x - o, h1 - 0.3, LF - 0.8], [x + o, h1 + 0.3, mid - 0.4], 0.06, 4);
    k.stick(F, [x + o, h1 + 0.3, mid + 0.4], [x - o, h1 - 0.3, LB + 0.8], 0.06, 4);
  }
  k.light(k.p(F, 77.3, h1 - 0.8, mid), '#fff0e0', 1.2, 9);
}

/** Narrow upper link further back in the lane. */
function upper(k: Kit) {
  const h0 = 18.6, h1 = 21.4, d1 = -15.2, d0 = -18.2;
  const p: Patch = { f: F, l: (h) => east(h) - 0.4, r: (h) => west(h) + 0.4, d: flat(d1) };
  const bk: Patch = { f: fr(200, d0, 0, d0), l: (h) => 200 - west(h) - 0.4, r: (h) => 200 - east(h) + 0.4, d: flat(0) };
  for (const q of [p, bk]) {
    clip(k, q, q.l(h0), h0, q.r(h0), h1, { room: 'office-open', tint: '#3e6c70', lit: 0.25, kelvin: 3800, reflect: 0.6, seed: 5, depth: 3, mullion: false, bars: [5, 1], frame: [0, 0.15], frameColor: '#2a3a3c', grade: { gain: 0.7, chroma: 0.4, steady: 0.2, bar: 0.08 } });
    if (k.near) { k.use(M.mull); for (const y of [h0 + 0.2, h1 - 0.08]) beam(k, q, q.l(y), y, q.r(y), y, y < h0 + 1 ? 0.4 : 0.16, 0.1); }
  }
  k.use(M.soffitF); k.floor(F, p.l(h0), d0, p.r(h0), d1, h0, true);
  k.use(M.deck); k.floor(F, p.l(h1), d0, p.r(h1), d1, h1);
}

export function ground(k: Kit) {
  colonnade(k); service(k); hotel(k); link(k); upper(k);
  const Lt = (s: number, h: number, d: number, c: Hex, i: number) => k.light(k.p(F, s, h, d), c, i, 14, undefined, undefined, true);
  Lt(59, 2.8, 0.3, '#f4ece0', 0.8); Lt(89, 3.8, -3.5, '#ffdcb8', 0.9); Lt(12, 3.0, -2.5, WARM, 0.8);
}
