// Podium of Maybank Tower: two clad blocks over a tall glazed base, a colonnade and a framed rear elevation.
import { at } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { beam, cafeTable, camera, doorway, facing, floor, paint, X } from './fixtures';
import { K, PH, Run, S, T } from './kit';
import type { P2 } from './kit';
import { BASE, fillet, FLOOR, glassLine, GU, GV, HALL, lobby, REAR_END, SPLIT, WALK } from './lobby';
import { tquad, uvIn } from './photo';
import type { Skin } from './photo';
import { REGIONS } from './regions';
import { C, POD, SH, W } from './tower';

const PF = (POD - BASE) / 4;   // podium band pitch
const VF = 22.4;            // podium front
const NB = 14.6;            // end of the north block
const SB = 21.6;            // start of the south block
const BAY = 19.2;           // recessed bay between the blocks
const FU = 1.0, FV = 21.4;  // line of the blue fascia
const FEND = 30.8;          // south end of the fascia
const FTOP = 9.5;           // top of the fascia
const CAN = 4.1;            // canopy height

const office = (k: K, id: number, share = 0.4, kelvin = 4200): HeroWindow => {
  const R = k.rng(id);
  return { room: R.chance(0.7) ? 'office-open' : 'office', tint: '#5a6874', lit: R.chance(share) ? R.pick([0.5, 0.7, 0.9]) : 0, kelvin, blind: R.chance(0.2) ? R.pick([0.2, 0.4, 0.6]) : 0, depth: 5, seed: id, reflect: 0.5, photo: 'podium' };
};
const farW = (id: number, share: number, h: number, kelvin = 4200): HeroWindow => ({ room: 'office-open', tint: '#5a6874', lit: 0.7, kelvin, seed: id, reflect: 0.5, cell: [4, h], litShare: share, blind: 0.15, bars: [3, h > 1.5 ? 2 : 1], frameColor: '#8d949b', photo: 'podium' });

/** Cladding band on a frame. */
function clad(k: K, f: HeroFrame, y0: number, y1: number, mod = 1.6, rowH = 1.08, seed = 1, set: Skin = PH.podium, s0 = 0, s1 = f.len, d = 0) {
  k.flay(f, set, s0, y0, s1, y1, mod, rowH, d, seed % 8);
}

/** Recessed window band with mullions. */
function band(k: K, f: HeroFrame, y0: number, y1: number, o: { d?: number; mod?: number; rows?: number; span?: number; id: number; share?: number; kel?: number }) {
  const d = -(o.d ?? 0.35), s0 = 0, s1 = f.len, sp = o.span ?? 0, share = o.share ?? 0.4, g0 = y0 + sp;
  if (k.lod === 2) { if (sp) k.use(T.span).rect(f, s0, y0, s1, g0); k.pane(f, s0, g0, s1, y1, 0, farW(o.id, share, y1 - g0, o.kel)); return; }
  k.use(T.infill).reveal(f, s0, y0, s1, y1, d, 0);
  if (k.lod === 1) { if (sp) k.use(T.span).rect(f, s0, y0, s1, g0, d); k.pane(f, s0, g0, s1, y1, d, farW(o.id, share, y1 - g0, o.kel)); return; }
  const n = Math.max(1, Math.round((s1 - s0) / (o.mod ?? 1.2))), m = (s1 - s0) / n, per = Math.max(1, Math.round(3.6 / m));
  for (let i = 0; i < n; i += per) k.pane(f, s0 + i * m, g0, s0 + Math.min(n, i + per) * m, y1, d, office(k, o.id * 50 + i, share, o.kel));
  if (sp) for (let i = 0; i < n; i++) k.use(T.span).rect(f, s0 + i * m, y0, s0 + (i + 1) * m, g0, d);
  k.use(T.grid);
  for (let i = 1; i < n; i++) k.bev(f, s0 + i * m - 0.04, y0, d, s0 + i * m + 0.04, y1, d + 0.12, 0.015);
  const rows = o.rows ?? 1;
  for (let j = 1; j < rows; j++) { const y = g0 + ((y1 - g0) * j) / rows; k.box(f, s0, y - 0.035, d, s1, y + 0.035, d + 0.1, 49); }
  if (sp) k.box(f, s0, g0 - 0.05, d, s1, g0 + 0.05, d + 0.14, 49);
  k.box(f, s0, y0, d, s1, y0 + 0.07, d + 0.1, 17); k.box(f, s0, y1 - 0.07, d, s1, y1, d + 0.1, 33);
  k.use(T.infill).bev(f, s0, y0 - 0.1, d, s1, y0 + 0.01, 0.06, 0.02, true);
}
/** Modelled louvre blades in front of a backing panel. */
function louvres(k: K, f: HeroFrame, s0: number, y0: number, s1: number, y1: number, d = 0) {
  k.use(T.louvre).box(f, s0, y0, d, s1, y1, d + 0.03);
  if (k.lod) return;
  k.use(T.grid);
  const n = Math.max(2, Math.round((y1 - y0) / 0.16));
  for (let i = 0; i < n; i++) {
    const y = y0 + ((i + 0.5) * (y1 - y0)) / n, P = (s: number, yy: number, dd: number) => at(f, s, k.g + yy, d + dd);
    k.m.quad(P(s0, y - 0.06, 0.12), P(s1, y - 0.06, 0.12), P(s1, y + 0.06, 0.03), P(s0, y + 0.06, 0.03));
    k.m.quad(P(s1, y - 0.06, 0.12), P(s0, y - 0.06, 0.12), P(s0, y + 0.06, 0.03), P(s1, y + 0.06, 0.03));
  }
  k.box(f, s0 - 0.05, y0, d, s0, y1, d + 0.13, 13); k.box(f, s1, y0, d, s1 + 0.05, y1, d + 0.13, 13);
  k.box(f, s0 - 0.05, y1, d, s1 + 0.05, y1 + 0.05, d + 0.13, 49); k.box(f, s0 - 0.05, y0 - 0.05, d, s1 + 0.05, y0, d + 0.13, 49);
}
/** Clean parapet edge. */
function parapet(k: K, f: HeroFrame, y: number) {
  if (k.lod === 2) return;
  k.use(T.infill).box(f, 0, y - 1.2, -0.4, f.len, y, 0, 18);
}
/** Point fixing: a small four-armed spider clamp on a glass joint. */
function spider(k: K, f: HeroFrame, s: number, y: number, d: number) {
  k.use(T.fix);
  k.box(f, s - 0.13, y - 0.018, d - 0.06, s + 0.13, y + 0.018, d - 0.01, 49);
  k.box(f, s - 0.018, y - 0.13, d - 0.06, s + 0.018, y + 0.13, d - 0.01, 13);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.disc(f, s + a * 0.11, y + b * 0.11, 0.045, d + 0.012, 6);
  k.box(f, s - 0.025, y - 0.025, d - 0.3, s + 0.025, y + 0.025, d - 0.05, 60);
}
/** Slim round metal column with fine joints. */
function column(k: K, u: number, v: number, y0: number, y1: number, r = 0.27) {
  const seg = k.lod ? 8 : 24;
  k.use(T.column).cyl(u, v, r, y0, y1, seg, r, false);
  if (k.lod) return;
  k.use(T.seam);
  for (let y = y0 + 2.4; y < y1 - 0.5; y += 2.4) k.cyl(u, v, r + 0.004, y, y + 0.015, seg, r + 0.004, false);
}

const farLobby = (i: number, h: number): HeroWindow => ({ room: 'lobby', tint: '#7d8a92', lit: 0.8, kelvin: 3600, seed: i, reflect: 0.4, cell: [6, h], litShare: 1, photo: 'lobby' });

/** Tall frameless glazing held by point fixings. `pick` chooses the surface of each pane. */
function frameless(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, mod = 2.0, pick: (i: number, j: number, rows: number) => HeroSurface = () => T.clear, rowH = 3.2) {
  const n = Math.max(1, Math.round((s1 - s0) / mod)), m = (s1 - s0) / n, rows = Math.max(1, Math.round((y1 - y0) / rowH)), rh = (y1 - y0) / rows;
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) k.use(pick(i, j, rows)).rect(f, s0 + i * m, y0 + j * rh, s0 + (i + 1) * m, y0 + (j + 1) * rh);
  for (let i = 1; i < n; i++) {
    const s = s0 + i * m;
    k.use(T.seam).rect(f, s - 0.012, y0, s + 0.012, y1, 0.004);
    // glass fin behind the joint
    k.use(T.fin).box(f, s - 0.012, y0, -0.3, s + 0.012, y1, -0.02, 12);
    for (let j = 1; j < rows; j++) spider(k, f, s, y0 + j * rh, 0);
  }
  k.use(T.seam);
  for (let j = 1; j < rows; j++) k.rect(f, s0, y0 + j * rh - 0.01, s1, y0 + j * rh + 0.01, 0.004);
  k.use(T.fix).box(f, s0, y1 - 0.08, -0.08, s1, y1, 0.04, 33); k.box(f, s0, y0, -0.08, s1, y0 + 0.08, 0.04, 17);
}

function door(k: K, f: HeroFrame, s: number, frame: HeroSurface, half = 1.3) {
  const y0 = FLOOR;
  k.use(frame);
  for (const o of [-half, 0, half]) k.box(f, s + o - 0.04, y0, -0.05, s + o + 0.04, y0 + 2.8, 0.06, 15);
  k.box(f, s - half * 1.6, y0 + 2.75, -0.08, s + half * 1.6, y0 + 3.0, 0.12, 63);
  k.box(f, s - half, y0, -0.05, s + half, y0 + 0.12, 0.06, 19);
  for (const o of [-half * 1.6, half * 1.6]) k.box(f, s + o - 0.04, y0, -0.05, s + o + 0.04, y0 + 2.8, 0.06, 15);
  doorway(k, f, s, y0, 0, half);
}

function northBlock(k: K) {
  const fr = k.f([NB, VF], [0, VF]);          // front, s=0 at the slot
  const sd = k.f([0, VF], [0, SH]);           // river side
  const sl = k.f([NB, BAY], [NB, VF]);         // side facing the slot
  const top = POD + 0.6, sp = 2.2;
  [fr, sd, sl].forEach((f, j) => {
    if (j === 2) { clad(k, f, BASE, top, 1.6, 1.08, 29); parapet(k, f, top); return; }
    let y = BASE;
    for (let i = 0; i < 3; i++) {
      const y0 = BASE + i * PF;
      clad(k, f, y0, y0 + sp, 1.6, 0.75, 10 + j * 5 + i);
      band(k, f, y0 + sp, y0 + PF, { d: 0.5, mod: 1.1, rows: 3, span: 0.55, id: 10 + j * 5 + i, share: [0.5, 0.3, 0.2][i], kel: [4000, 4800, 4400][i] });
      y = y0 + PF;
    }
    clad(k, f, y, top, 1.6, 1.04, 30 + j);
    parapet(k, f, top);
  });
  // corner post tying the two faces
  if (k.lod === 0) { k.use(T.infill).lbox(-0.03, VF - 0.4, 0.4, VF + 0.03, BASE, top, 15); }
  k.use(S.roof).cap([[0.2, SH], [NB - 0.2, SH], [NB - 0.2, VF - 0.2], [0.2, VF - 0.2]], k.lod === 2 ? top : top - 1.2);
  if (k.lod === 0) { k.use(S.plant).lbox(2, 17.5, 6, 20, top - 1.2, top - 0.2); k.use(T.louvre).lbox(7, 18.5, 10, 20.5, top - 1.2, top - 0.4); }
}

function southBlock(k: K): Run {
  const lod = k.lod, n = [10, 4, 2][lod], top = POD + 0.6;
  const A: P2 = [W - 12, 0], B: P2 = [50.6, 0], D: P2 = [43.4, VF], E: P2 = [SB, VF], Z: P2 = [SB, BAY];
  const c1 = fillet(A, B, D, 5, n), c2 = fillet(B, D, E, 4.5, n);
  const R = new Run(k, [A, ...c1, ...c2, E]);
  const sB = R.arc[1 + n], sC = R.arc[2 + n], sD = R.arc[2 + 2 * n], L = R.len;
  const sDeep = sD + 1.6;      // where the deep front windows begin
  const G = BASE;
  const slots = [1, 2, 3].map((i): [number, number] => [BASE + i * PF - 0.75, BASE + i * PF]);
  const zf = k.f(E, Z); k.flay(zf, PH.podium, 0, BASE, zf.len, top, 1.6, 1.05, 0, 9); parapet(k, zf, top);
  const sR = REAR_END - A[0];
  const skin = (a: number, b: number, y0: number, y1: number, s: number) => R.lay(PH.podium, Math.max(a, sR), b, y0, y1, 1.6, 0.96, 0, s);
  const slotW = (id: number, j: number): HeroWindow => ({ ...office(k, id, 0.35, [4200, 4800, 4000][j]), photo: 'slot', blind: 0 });
  const farS = (id: number, h: number): HeroWindow => ({ ...farW(id, 0.3, h, 4500), photo: 'slot', blind: 0, bars: [3, 1], frameColor: '#c8cacc' });

  let y = G;
  slots.forEach(([a, b], j) => {
    const deep0 = b - 2.4, d = lod === 2 ? 0 : -0.28;
    skin(0, sDeep, y, a, 1 + j); skin(sDeep, L, y, deep0, 4 + j);
    // slot window
    if (lod === 2) R.win(sR, sDeep, a, b, 0, (i) => farS(200 + i, b - a));
    else {
      k.use(T.infill); R.sweep(sR, sDeep, a, 0, a, d); R.sweep(sR, sDeep, b, d, b, 0);
      const cnt = lod ? 1 : Math.round((sDeep - sR) / 4.5);
      for (let i = 0; i < cnt; i++) { const w = lod ? farS(200 + j, b - a) : slotW(500 + i * 3 + j, j); R.win(sR + ((sDeep - sR) * i) / cnt, sR + ((sDeep - sR) * (i + 1)) / cnt, a, b, d, () => w); }
      if (!lod) {
        // short pale mullions
        k.use(T.slotMull);
        for (let s = sR + 1.5; s < sDeep - 0.3; s += 1.5) R.fin(s, 0.1, a, b, d, d + 0.08);
        R.bar(sR, sDeep, a, a + 0.04, d, d + 0.06); R.bar(sR, sDeep, b - 0.04, b, d, d + 0.06);
      }
    }
    // deep gridded windows on the front
    const g0 = deep0 + 0.55, dd = lod === 2 ? 0 : -0.45;
    k.use(T.span); R.wall(sDeep, L, deep0, g0, dd);
    if (lod) R.win(sDeep, L, g0, b, dd, (i) => ({ ...farW(60 + j + i, 0.4, b - g0, 4200), photo: 'podium' }));
    else for (let s = sDeep, i = 0; s < L - 0.01; s += 3.3, i++) { const w: HeroWindow = { ...office(k, 3000 + j * 20 + i, 0.4, 4200), photo: 'podium' }; R.win(s, Math.min(L, s + 3.3), g0, b, dd, () => w); }
    if (lod < 2) {
      k.use(T.infill); R.sweep(sDeep, L, deep0, 0, deep0, dd); R.sweep(sDeep, L, b, dd, b, 0);
      R.end(sDeep, deep0, b, dd, 0, 1); R.end(L, deep0, b, dd, 0, -1);
      if (!lod) {
        k.use(T.grid);
        for (let s = sDeep + 1.1; s < L - 0.3; s += 1.1) R.fin(s, 0.08, deep0, b, dd, dd + 0.12);
        for (const t of [g0, g0 + 0.62, g0 + 1.24]) R.bar(sDeep, L, t - 0.04, t + 0.04, dd, dd + 0.1);
      }
    }
    y = b;
  });
  skin(0, L, y, top, 7);
  // clean parapet edge
  if (lod < 2) { k.use(T.infill); R.mould(sR, L, [[top, 0], [top, -0.4], [top - 1.2, -0.4]]); }

  const roofR: P2[] = [...R.line(0, L, -0.2), [SB + 0.2, BAY], [C + 8, 15], [W - 0.5, SH - 0.5], [W - 12, SH - 0.5]];
  const ry = lod === 2 ? top : top - 1.2;
  k.use(S.roof).cap(roofR, ry);
  if (lod < 2) {
    // plant kept below the parapet
    k.use(T.louvre).lbox(39.5, 3, 45.5, 11, ry, top - 0.25);
    k.use(S.plant).lbox(39.8, 13.5, 42.8, 17, ry, top - 0.4);
    if (!lod) {
      k.use(S.dark); k.cyl(42.5, 5, 1.1, top - 0.25, top - 0.15, 14); k.cyl(42.5, 9, 1.1, top - 0.25, top - 0.15, 14);
      k.use(S.steel).lbox(41, 11, 42, 13.5, ry, top - 0.6);
      k.use(S.plant).lbox(39.6, 18, 41, 19.5, ry, top - 0.4);
    }
  }
  // sign on the diagonal face, centred between the second and third slots
  const dm = (sB + sC) / 2, df = R.frame(dm), dl = sC - sB;
  const sw = Math.min(8.4, dl - 0.6);
  k.sign(df, 0, (slots[1][1] + slots[2][0]) / 2 - sw / 11.2, sw, sw / 5.6, 0, 0.2);
  return R;
}

/** Glass canopy on steel arms. */
function canopy(k: K, R: Run, s0: number, s1: number, depth: number) {
  if (k.lod === 2) return;
  k.use(T.arm); R.mould(s0, s1, [[CAN + 0.04, depth - 0.04], [CAN + 0.04, depth], [CAN + 0.09, depth], [CAN + 0.09, depth - 0.04]]);
  if (k.lod) { k.use(T.grid); R.sweep(s0, s1, CAN, 0, CAN, depth); return; }
  const n = Math.max(1, Math.round((s1 - s0) / 2)), m = (s1 - s0) / n;
  for (let i = 0; i <= n; i++) {
    const f = R.frame(Math.min(s1 - 0.05, Math.max(s0 + 0.05, s0 + i * m)));
    k.use(T.arm).box(f, -0.025, CAN - 0.04, 0, 0.025, CAN + 0.06, depth, 63);
    // bolted cleat plate at the root
    k.box(f, -0.035, CAN - 0.3, 0, 0.035, CAN + 0.3, 0.22, 63);
    beam(k, [at(f, 0, k.g + CAN - 0.26, 0.15), at(f, 0, k.g + CAN - 0.02, depth * 0.55)], 0.03);
  }
  k.use(T.canopy); R.sweep(s0, s1, CAN + 0.07, 0.03, CAN + 0.07, depth);
}

/** Upper glazing over the fascia: frosted panes between dark mullion strips. */
function upperGlass(k: K, f: HeroFrame, len: number) {
  const n = Math.max(1, Math.round(len / 1.9)), m = len / n, y0 = FTOP + 1.0, y1 = BASE - 0.3;
  k.use(T.clear).rect(f, 0, FTOP, len, y0); k.rect(f, 0, y1, len, BASE);
  k.use(T.frost).rect(f, 0, y0, len, y1);
  for (let i = 1; i < n; i++) {
    const s = i * m;
    k.use(T.fin).box(f, s - 0.05, FTOP, -0.3, s + 0.05, BASE, 0.01, 13);
    k.use(T.fix);
    for (let y = FTOP + 1.2; y < BASE - 0.5; y += 1.2) for (const o of [-0.13, 0.13]) k.disc(f, s + o, y, 0.04, 0.012, 6);
  }
  k.use(T.fix).box(f, 0, BASE - 0.08, -0.08, len, BASE, 0.04, 33);
}

function base(k: K, outer: Run) {
  const lod = k.lod, n = [6, 3, 2][lod];
  const { R, sA, sB, sC, sD, sE } = glassLine(k, n);
  const sSplit = sD + (R.L(sD)[0] - SPLIT);
  const outline: P2[] = [[REAR_END, 0], ...outer.line(REAR_END - (W - 12), outer.len, 0), [SB, BAY], [NB, BAY], [NB, VF], [0, VF], [0, SH], [GU, SH]];

  // soffit and colonnade paving
  k.use(T.soffit).cap(outline, BASE, true);
  if (lod < 2) {
    k.use(S.pave).cap(outline, WALK);
    k.use(S.plinth).m.prism(k.ring(outline), k.g - 0.5, k.g + WALK, false);
  }
  // core wall closing the north colonnade
  const cw = k.f([0, SH], [GU, SH]);
  clad(k, cw, 0, BASE, 1.95, 2.6, 7, PH.core);
  k.use(T.alu).rect(k.f([GU, SH], [GU, 10.9]), 0, 0, 0.4, BASE);

  // ---- ground glazing ----
  const ret = CAN;   // granite wall on the rear return
  R.lay(PH.stone, 0, sA, 0, ret, 1.2, 0.85, 0.02, 1);
  if (!lod) { k.use(PH.stone.plain); R.end(sA, 0, ret, -0.3, 0.02, 1); }
  if (lod) {
    R.win(0, sSplit, 0, BASE, 0, (i) => farLobby(i, BASE));
    R.win(sSplit, R.len, 0, HALL, 0, (i) => farLobby(40 + i, HALL));
  } else {
    // slotted granite plinth
    k.use(S.plinth); R.mould(sA, R.len, [[WALK, 0.25], [FLOOR, 0.25], [FLOOR, 0]]);
    k.use(T.seam); for (let s = sA + 0.1; s < R.len; s += 0.12) R.wall(s, s + 0.03, WALK + 0.06, FLOOR - 0.06, 0.255);
    for (const [a, b] of R.cuts(0, R.len)) {
      const f = k.f(R.L(a), R.L(b));
      if (b <= sSplit) frameless(k, f, 0, f.len, a < sA ? ret : FLOOR, BASE);
      else if (a >= sSplit) frameless(k, f, 0, f.len, FLOOR, HALL);
      else { frameless(k, f, 0, sSplit - a, FLOOR, BASE); frameless(k, f, sSplit - a, f.len, FLOOR, HALL); }
    }
    const doorS = sB + (sC - sB) * 0.5;
    door(k, R.frame(doorS), 0, T.fix, 1.4);
    door(k, k.f(R.L(sE), R.L(R.len)), 3.2, X.brass, 1.1);
    // steps up to the entrance
    const ef = R.frame(doorS);
    k.use(S.plinth); for (let i = 0; i < 2; i++) k.box(ef, -2.6, WALK, 0.2, 2.6, FLOOR - 0.13 * (i + 1), 0.6 + i * 0.35, 29);
    lobby(k);
  }

  // ---- projecting blue fascia and upper glazing ----
  const F = new Run(k, [[FEND, FV], [FU, FV], [FU, SH]]);
  const fL = F.len, fC = F.arc[1];
  const under: P2[] = [[FEND, FV], [FU, FV], [FU, SH], [GU, SH], [GU, GV], [FEND, GV]];
  k.use(T.soffit).cap(under, HALL, true);
  const endF = k.f([FEND, GV], [FEND, FV]);
  k.use(T.spanBlue).rect(endF, 0, HALL, endF.len, FTOP);
  const gap = k.f([SPLIT, GV], [FEND, GV]);
  k.use(T.infill).rect(gap, 0, HALL, gap.len, HALL + 1.0);
  if (lod) { k.use(T.spanBlue); F.wall(0, fL, HALL, FTOP); }
  else {
    const cnt = Math.round(fL / 1.5), m = fL / cnt;
    for (let i = 0; i < cnt; i++) { k.use(T.spanBlue); F.wall(i * m, (i + 1) * m, HALL, FTOP); }
    k.use(T.seam); for (let i = 1; i < cnt; i++) F.wall(i * m - 0.012, i * m + 0.012, HALL, FTOP, 0.006);
    k.use(T.fix); for (let i = 1; i < cnt; i++) for (const y of [HALL + 0.8, FTOP - 0.8]) for (const o of [-0.1, 0.1]) k.disc(F.frame(i * m), o, y, 0.04, 0.012, 6);
    k.use(T.fix); F.bar(0, fL, FTOP - 0.06, FTOP, -0.05, 0.03); F.bar(0, fL, HALL, HALL + 0.06, -0.05, 0.03);
    // downlights over the colonnade
    k.use(S.lampDim);
    for (let u = 3; u < FEND; u += 3) k.lbox(u, 19.6, u + 0.2, 19.8, HALL - 0.02, HALL, 32);
    for (let v = 13; v < 19; v += 3) k.lbox(2.4, v, 2.6, v + 0.2, HALL - 0.02, HALL, 32);
  }
  const up = (i: number): HeroWindow => ({ ...farLobby(80 + i, BASE - FTOP), lit: 0.6, kelvin: 4000 });
  if (lod) { F.win(0, fL, FTOP, BASE, 0, up); k.pane(endF, 0, FTOP, endF.len, BASE, 0, up(5)); k.pane(gap, 0, HALL + 1.0, gap.len, BASE, 0, up(6)); }
  else {
    // upper floor behind the glass
    const room: P2[] = [[FEND, FV], [FU, FV], [FU, SH], [GU, 11], [SPLIT, 11], [SPLIT, GV], [FEND, GV]];
    k.indoor = true;
    k.use(S.wallIn).cap(room, HALL + 0.9); k.use(S.ceil).cap(room, BASE - 0.02, true);
    const ub = k.f([SPLIT, 11], [GU, 11]);
    k.use(S.wallIn).rect(ub, 0, HALL + 0.9, ub.len, BASE);
    k.rect(k.f([GU, 11], [FU, SH]), 0, HALL + 0.9, 3, BASE);
    k.rect(k.f([SPLIT, GV], [SPLIT, 11]), 0, HALL + 0.9, GV - 11, BASE);
    k.use(S.wood).box(ub, 2, HALL + 0.9, 0, ub.len - 2, FTOP + 1.5, 0.1);
    for (let u = 6; u < SPLIT; u += 6.2) k.use(S.wallIn).cyl(u, 16, 0.4, HALL + 0.9, BASE, 12, 0.4, false);
    for (let u = 4; u < FEND; u += 2.4) for (const v of [14, 17, 20]) k.use(S.lampDim).lbox(u, v, u + 0.6, v + 0.6, BASE - 0.06, BASE, 32);
    for (let u = 5; u < FEND - 2; u += 4) k.use(X.white).lbox(u, 19.5, u + 2.4, 20.2, HALL + 0.9, FTOP + 0.3, 31);
    k.indoor = false;
    for (let u = 6; u < FEND; u += 9) k.m.light({ pos: k.p(u, 13, 18), color: '#fff0dc', intensity: 0.9, range: 12, spill: false });
    upperGlass(k, k.f([FEND, FV], [FU, FV]), fC);
    upperGlass(k, k.f([FU, FV], [FU, SH]), fL - fC);
    frameless(k, endF, 0, endF.len, FTOP, BASE);
    frameless(k, gap, 0, gap.len, HALL + 1.0, BASE);
  }
  // signs at the head of the upper glazing
  const sh = 1.5, sy = BASE - sh - 0.5;
  k.sign(k.f([FEND, FV], [FU, FV]), FEND - 13.2, sy, sh * 5.6, sh, 0.1, 0.12);
  k.sign(k.f([FU, FV], [FU, SH]), (fL - fC) / 2, sy, sh * 5.6, sh, 0.1, 0.12);

  // ---- canopies and the wrapped entrance sign ----
  canopy(k, R, sA, sC + 1, 1.3);
  canopy(k, R, sD, R.len, 2.2);
  const g0 = sA + 3.0, g1 = g0 + 3.6, gy = CAN - 0.8, gt = CAN - 0.12;
  k.use(S.dark); R.mould(g0, g1, [[gy, 0], [gy, 0.15], [gt, 0.15]]);
  k.m.use({ ...T.logo, atlas: { normal: 1 } });
  const U = (s: number, v: number) => uvIn(REGIONS.logo, (s - g0) / (g1 - g0), v);
  for (const [p, q] of R.cuts(g0, g1)) tquad(k.m, [R.P(p, gy, 0.17), R.P(q, gy, 0.17), R.P(q, gt, 0.17), R.P(p, gt, 0.17)], [U(p, 0), U(q, 0), U(q, 1), U(p, 1)]);

  // ---- columns ----
  if (lod < 2) {
    const cols: P2[] = Array.from({ length: 7 }, (_, i): P2 => [0.45 + i * 6.25, VF - 0.45]);
    // the street photos show columns along the diagonal that the plan leaves out
    const q = [10, 4, 2][lod], c0 = outer.arc[1] + 12, c1 = outer.arc[2 + q + q / 2];
    cols.push(outer.L(outer.arc[1] - 1.5, -0.5));
    for (let i = 0; i <= 2; i++) cols.push(outer.L(c0 + ((c1 - c0) * i) / 2, -0.45));
    for (const [u, v] of cols) column(k, u, v, WALK, BASE, 0.28);
  }
  if (lod) return;
  // grilles set in the paving and café tables between the columns
  const pf = k.f([40, 19.7], [0, 19.7]);
  for (let i = 0; i < 6; i++) {
    const s = 40 - (3.6 + i * 6.25);
    k.use(T.seam); floor(k, pf, s - 1, s + 1, -0.5, 0.5, WALK + 0.01);
    k.use(T.fix); for (let x = s - 0.95; x < s + 0.95; x += 0.15) floor(k, pf, x, x + 0.06, -0.48, 0.48, WALK + 0.015);
    if (i > 0) cafeTable(k, facing(k, 3.6 + i * 6.25, 21.6, 1, 0), WALK, 2, X.white, X.grey, 0.35);
  }
  camera(k, pf, 10, HALL, 0); camera(k, pf, 30, HALL, 0);
  k.m.light({ pos: at(R.frame(sB + 2), 0, k.g + 3.4, 1.2), color: '#ffe8cc', intensity: 1.0, range: 9, live: true });
  for (const u of [8, 20, 30]) k.light(k.p(u, 3.2, 19.5), '#ffdcb0', 0.8, 9);
}

/** Rear elevation on Flint Street: a deep charcoal frame around recessed glass over a granite service wall. */
function rear(k: K) {
  const lod = k.lod, f = k.f([0, 0], [REAR_END, 0]), L = f.len, top = 24, pier = 1.4, rec = lod === 2 ? 0 : -1.3;
  const y0 = 3.6, y1 = 5.6, yt = top - 3.2;
  const dark = (a: number, b: number, c: number, d: number, s: number, dd = 0) => k.flay(f, PH.rear, a, c, b, d, 1.5, 2.6, dd, s);
  // frame
  dark(0, pier, 0, top, 1); dark(L - pier, L, 0, top, 2); dark(pier, L - pier, yt, top, 3);
  // return to the glass line and the outer face of the north pier
  k.use(T.rear).box(f, L - pier, 0, -1.2, L, BASE, 0, 8); k.box(f, 0, 0, -0.6, pier, top, 0, 4);
  if (lod < 2) {
    k.use(T.rear).reveal(f, pier, y1, L - pier, yt, rec, 0);
    k.box(f, pier, 0, rec, L - pier, y0, 0, 12);
    k.use(T.louvre).box(f, pier, y0, rec, L - pier, y1, 0, 32);
    if (!lod) {
      // louvred soffit under the head of the frame
      k.use(T.grid);
      for (let d = rec + 0.15; d < -0.05; d += 0.2) k.box(f, pier, yt - 0.08, d, L - pier, yt, d + 0.05, 35);
      for (let s = pier + 3; s < L - pier; s += 3) k.box(f, s, yt - 0.1, rec, s + 0.06, yt, 0, 44);
      k.use(S.lampDim); for (let s = 4; s < L - 3; s += 4) k.box(f, s, y0 - 0.02, -0.8, s + 0.2, y0, -0.6, 32);
    }
  }
  // overhanging band with louvre groups
  clad(k, f, y0, y1, 1.6, 1.0, 4, PH.rear, pier, L - pier);
  for (const [a, b] of [[13, 22], [25, 31], [33, 37]]) louvres(k, f, a, y0 + 0.2, b, y1 - 0.2);
  // recessed glass with a projecting metal band
  const mid0 = 11.6, mid1 = 13.4;
  const gw = (i: number, h: number): HeroWindow => ({ room: 'office-open', tint: '#6a747a', lit: 0.5, kelvin: 4500, seed: 900 + i, reflect: 0.6, cell: [6, h], litShare: 0.25, photo: 'rear' });
  k.pane(f, pier, y1, L - pier, mid0, rec, gw(0, mid0 - y1));
  k.pane(f, pier, mid1, L - pier, yt, rec, gw(1, yt - mid1));
  const bd = lod === 2 ? 0.01 : -0.9;
  clad(k, f, mid0, mid1, 3, 1.8, 5, PH.core, pier, L - pier, bd);
  if (lod < 2) k.use(T.alu).box(f, pier, mid0, rec, L - pier, mid1, bd, 48);
  if (!lod) for (let s = pier + 2; s < L - pier - 0.5; s += 2) for (const y of [y1 + 3, mid1 + 2.5, mid1 + 5]) spider(k, f, s, y, rec + 0.02);

  // granite service wall
  k.flay(f, PH.stone, pier, 0, L - pier, y0, 1.2, 0.9, rec, 2);
  if (lod < 2) {
    // stainless loading doors near the north end
    k.use(T.fix).box(f, 3, 0, rec, 9, 3.0, rec + 0.05);
    k.use(T.seam).rect(f, 5.98, 0, 6.02, 3.0, rec + 0.06);
  }
  if (!lod) {
    const flush = (s: number, w: number) => {
      k.use(T.seam);
      k.rect(f, s, 0, s + 0.03, 2.5, rec + 0.01); k.rect(f, s + w, 0, s + w + 0.03, 2.5, rec + 0.01); k.rect(f, s, 2.5, s + w + 0.03, 2.53, rec + 0.01);
      if (w > 1.5) k.rect(f, s + w / 2, 0, s + w / 2 + 0.03, 2.5, rec + 0.01);
      k.use(X.black).box(f, s + w / 2 + (w > 1.5 ? 0.1 : w / 2 - 0.2), 1.0, rec, s + w / 2 + (w > 1.5 ? 0.14 : w / 2 - 0.16), 1.2, rec + 0.05);
      k.use(X.white).rect(f, s + 0.3, 1.5, s + 0.6, 1.7, rec + 0.012);
    };
    for (const [s, w] of [[10.5, 1.2], [14, 2.2], [17.5, 2.2], [23, 1.2], [27, 2.2], [32, 2.2], [36.5, 1.2]]) flush(s, w);
    for (const s of [12.5, 21, 30, 38.5]) louvres(k, f, s, 2.9, s + 0.8, 3.4, rec);
    for (const s of [15, 15.3, 28]) k.use(X.alarm).box(f, s, 2.75, rec, s + 0.15, 2.9, rec + 0.1, 61);
    k.use(X.white).bev(f, 25, 0, rec, 25.6, 1.6, rec + 0.5, 0.03);
    k.use(paint('#b8963c')).box(f, 20, 0, rec + 0.1, 21.2, 0.9, rec + 0.2, 31);
    k.use(T.seam); floor(k, f, 22, 23.5, -0.8, -0.2, 0.03);
  }
  // above the frame: ribbon glazing on the tower, cladding on the podium return
  const tf = k.f([0, 0], [W, 0]);
  let y = top;
  for (let i = 0; i < 2; i++) {
    const a = top + 0.8 + i * 4.48;
    clad(k, tf, y, a, 1.36, 2.3, 20 + i, PH.spandrel);
    band(k, tf, a, a + 2.14, { d: 0.26, mod: 1.36, id: 90 + i, share: 0.2, kel: 5200 });
    y = a + 2.14;
  }
  clad(k, tf, y, POD, 1.36, 2.3, 23, PH.spandrel);
  clad(k, f, top, POD + 0.6, 1.6, 1.08, 24, PH.podium, W, L, -1.0);
  k.use(T.rear).box(f, W, top - 0.1, -1.0, L, top, 0, 16);
}

/** Exposed lower walls of the tower and the bay between the blocks. */
function towerBase(k: K) {
  const nf = k.f([0, SH], [0, 0]);
  clad(k, nf, 0, POD, 1.8, 2.6, 300, PH.core);
  if (k.lod < 2) k.m.sign(nf, 2.0, k.g + 5.6, 7.0, k.g + 6.4, 0.08, { text: 'Maybank Tower', color: '#d8dadc', glow: 0, font: 'sans', weight: 600 });
  if (k.lod === 0) k.use(S.plinth).box(nf, 0, -0.2, 0, nf.len, 0.4, 0.05);

  const bf2 = k.f([SB, BAY], [NB, BAY]);
  for (let i = 0; i < 3; i++) {
    const y0 = BASE + i * PF;
    clad(k, bf2, y0, y0 + 2.2, 1.5, 1.1, 311 + i);
    band(k, bf2, y0 + 2.2, y0 + PF, { d: 0.5, mod: 1.4, rows: 1, id: 80 + i, share: 0.4, kel: 4000 });
  }
  clad(k, bf2, BASE + 3 * PF, POD, 1.5, 1.2, 315);
  // close the shaft underside where it meets the north block
  k.use(T.infill).lbox(0.3, 1.6, W - 0.3, 11.5, BASE, POD, 15);
}

export function podium(k: K) { northBlock(k); const R = southBlock(k); base(k, R); rear(k); towerBase(k); }
