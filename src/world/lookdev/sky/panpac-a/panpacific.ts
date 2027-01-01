// Pan Pacific Singapore (John Portman, 1986): a triangular white slab with a five-bay sawtooth on the
// south-east diagonal, an open lattice under the fascia, split end piers and a square crown over the lift core.
import type { HeroFrame, HeroWindow } from '../../../buildings/hero/api';
import { shadeHex } from '../../../buildings/core/geom';
import type { Vec2, Vec3 } from '../../../buildings/core/types';
import { Plan, S, SIDES, edges, hash, lin, mix3, occupancy } from './kit';
import type { Kit, Surf, Wash, Win } from './kit';
import { look } from './look';

const PL = new Plan([679.4, -1036.5], [41.8, 26.1]);
const FH = 3.25, B0 = 22, TU = 9.2, TV = 8.4, U0 = -51, V0 = 62;
const LOW = 17, GAP = 2, HIGH = 9;
const Y = (i: number) => B0 + i * FH;
const R0 = Y(LOW), R1 = Y(LOW + GAP), L0 = Y(LOW + GAP + HIGH), L1 = L0 + 3 * FH, TOP = L1 + 7.2;
const WEST = -66, SOUTH = 68, EAST = 5, NORTH = 0, PW = 12, EP = 6.5;
const UE = U0 + 5 * TU, VE = V0 - 5 * TV, EXT = 3.5;

const NEUTRAL = lin(look.ppWash), WARM = lin('#ffd2a0'), COOL = lin('#e6ecff');

/** Soft floodlight over the concrete, warmer and stronger at the foot of the eastern bays. */
function washOf(k: number, warm = 0): Wash {
  const g = look.wash * look.pp * k;
  return (x, h, z, _nx, ny) => {
    const [u] = PL.q(x, z), east = Math.min(1, Math.max(0, (u + 60) / 60));
    const up = Math.exp(-Math.max(0, h - B0) / 38);
    const face = ny > 0.5 ? 0.35 : ny < -0.5 ? 0.8 : 1;
    return mix3(NEUTRAL, g * face * (0.024 + 0.014 * up), WARM, g * face * (0.012 + 0.05 * east + warm) * up * up);
  };
}

export function panPacific(k: Kit) {
  const W = look.white, G = look.glass;
  const conc = (tint: string, w: Wash, o: Partial<Surf> = {}) => S('plaster', tint, { wear: 0.16, rough: 0.75, detail: 0.6, flood: w, ...o });
  const wMain = washOf(0.85 * look.ppWall), wGlass = washOf(1.25), wBand = washOf(1.25 * look.ppBand), wDim = washOf(0.75), wRev = washOf(0.7, 0.02), wRear = washOf(0.7), wTop = washOf(1.0);
  const M = {
    wall: conc(W, wMain, { split: 12 }),
    band: conc(W, wGlass),
    spandrel: conc(W, wBand),
    spill: conc(shadeHex(W, 0.9), (x, h, z, nx, ny, nz) => mix3(wRev(x, h, z, nx, ny, nz), 1, WARM, 0.06 * look.ppSpill * look.wash * look.pp), { ao: 0.85 }),
    dim: conc(shadeHex(W, 0.98), wDim, { split: 14 }),
    rev: conc(shadeHex(W, 0.9), wRev, { ao: 0.85 }),
    rear: conc(W, wRear, { split: 16 }),
    rearB: conc(W, wRear),
    fascia: conc(shadeHex(W, 1.02), wTop, { split: 16 }),
    joint: conc(shadeHex(W, 0.85), wMain),
    roof: S('roof', '#8d8d8a', { wear: 0.3 }),
    dark: S('paint', '#3a3d40', { rough: 0.5, detail: 0 }),
    soffit: conc(shadeHex(W, 0.95), () => mix3(WARM, 0.035 * look.wash * look.pp, NEUTRAL, 0.015 * look.wash * look.pp)),
  };
  const soffit = M.soffit;
  // blinds keep their earlier layout so the daytime facade is unchanged
  const blindOf = (a: number, b: number) => {
    const r = hash(a, b, 4.7) < 0.6 ? hash(a >> 1, b, 3.1) : hash(a, b, 6.3), was = r < (b === 99 ? 0.45 : b < LOW ? 0.272 : 0.32 * (0.9 + 0.15 * (a >> 1)));
    return was ? [0, 0.2][Math.floor(hash(b, a) * 2)] : hash(a, b, 2) < 0.2 ? 0.4 : 0;
  };
  // lit rooms in singles and pairs, loosely gathered within a bay and denser above the recess
  const bays = (f0: number, f1: number) => { const r: Vec2[] = []; for (let i = 0; i < 5; i++) for (let f = f0; f < f1; f++) r.push([i, f]); return r; };
  const hiShare = look.ppLit * look.ppHigh, loShare = (look.ppLit * (LOW + HIGH) - hiShare * HIGH) / LOW, shut = (a: number, b: number) => blindOf(a, b) > 0.3;
  const litLow = occupancy(bays(0, LOW), loShare, 21, 1, 2, 2, 0.25, shut), litHigh = occupancy(bays(LOW + GAP, LOW + GAP + HIGH), hiShare, 21, 1, 2, 2, 0.25, shut);
  const room = (a: number, b: number, on: boolean, o: Partial<Win> = {}): Win => {
    return { room: 'hotel', tint: G, reflect: 0.45, depth: 5, kelvin: 3100, light: look.ppLight, seed: Math.floor(hash(a, b, 5) * 40) + 1,
      lit: on ? +((0.8 + 0.3 * hash(a, b, 7)) * look.win * look.ppWin * (k.near ? 1.25 : 1)).toFixed(1) : 0, blind: blindOf(a, b), ...o };
  };
  const cells = (cw: number, ch: number, share: number, o: Partial<Win> = {}): Win =>
    ({ room: 'hotel', tint: G, reflect: 0.45, kelvin: 3000, light: look.ppLight, lit: 0.85 * look.win * look.ppWin, cell: [cw, ch], litShare: share, blind: 0.2, ...o });

  const slotSide = (f: HeroFrame, s: number, a: number, b: number, d: number, dir: number): [Vec3, Vec3, Vec3, Vec3] => {
    const P = (h: number, z: number): Vec3 => { const p = k.P(f, s, h, z); return [p[0], h, p[2]]; };
    return dir > 0 ? [P(a, 0), P(a, -d), P(b, -d), P(b, 0)] : [P(a, -d), P(a, 0), P(b, 0), P(b, -d)];
  };
  // ---- sawtooth ----
  const SILL = 1.35, HEAD = 2.95, REC = 0.5, HW = TU / 2;
  for (let i = 0; i < 5; i++) {
    const u = U0 + i * TU, v = V0 - i * TV;
    const gf = PL.f([u, v], [u + TU, v]);
    const bl = i === 4 ? TV + EXT : TV;
    const bf = PL.f([u + TU, v], [u + TU, v - bl]);
    // each blank wall catches spill from the windows in its inner corner and a soft uplight
    // the windows in this wall's inner corner belong to the next bay
    const spots: [number, number][] = [];
    if (i < 4) for (let f = 0; f < LOW + GAP + HIGH; f++) for (let c = 0; c < 2; c++) {
      const w = room((i + 1) * 2 + c, f, (f < LOW ? litLow : litHigh)((i + 1) * 2 + c, f));
      if (w.lit) spots.push([Y(f) + 2.2, (c ? 0.5 : 1) * look.ppSpill]);
    }
    const wallW: Wash = (x, h, z, nx, ny, nz) => {
      const c = wMain(x, h, z, nx, ny, nz), s = ((x - bf.o[0]) * bf.t[0] + (z - bf.o[1]) * bf.t[1]) / bl;
      const shape = 0.8 + 0.4 * s * s + 0.5 * Math.exp(-Math.max(0, h - B0) / 14) * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, Math.max(0, s))));
      let sp = 0; for (const [y, l] of spots) sp += l * Math.exp(-((h - y) ** 2) / 4) * Math.exp(-(1 - s) * bl / 2.6);
      return mix3(c, shape, WARM, sp * 0.012 * look.wash * look.pp);
    };
    if (k.near) { k.use(M.joint); for (let f = 0; f < LOW + GAP + HIGH; f++) k.rect(bf, 0, Y(f) - 0.05, bl, Y(f) + 0.05, 0.03); }
    for (const [f0, f1] of [[0, LOW], [LOW + GAP, LOW + GAP + HIGH]]) {
      const lit = f0 ? litHigh : litLow;
      k.use(M.spandrel).rect(gf, 0, f0 ? Y(f0) - 0.3 : B0 - 4, TU, Y(f0));
      if (k.far) {
        k.pane(gf, 0, Y(f0), TU, Y(f1), 0, cells(HW, FH, 0, { frame: [0.08, 0.5], frameColor: W }));
        // lit spandrels over the shader frame keep the floodlit tone
        k.use(M.spandrel); for (let f = f0; f < f1; f++) k.rect(gf, 0, Y(f), TU, Y(f) + SILL, 0.12);
        for (let f = f0; f < f1; f++) for (let c = 0; c < 2; c++) { const w = room(i * 2 + c, f, lit(i * 2 + c, f)); if (w.lit) k.pane(gf, c * HW + 0.3, Y(f) + SILL, c * HW + HW - 0.3, Y(f) + FH, 0.1, w); }
        continue;
      }
      for (let f = f0; f < f1; f++) {
        const y = Y(f);
        k.use(M.spandrel).rect(gf, 0, y, TU, y + SILL);
        k.rect(gf, 0, y + HEAD, TU, y + FH);
        k.rect(gf, 0, y + SILL, 0.35, y + HEAD); k.rect(gf, TU - 0.35, y + SILL, TU, y + HEAD); k.rect(gf, HW - 0.18, y + SILL, HW + 0.18, y + HEAD);
        for (let c = 0; c < 2; c++) {
          const a = c ? HW + 0.18 : 0.35, b = c ? TU - 0.35 : HW - 0.18, w = room(i * 2 + c, f, lit(i * 2 + c, f), k.near ? { bars: [2, 1] } : {});
          k.use(w.lit ? M.spill : M.rev);
          if (k.near) { k.reveal(gf, a, y + SILL, b, y + HEAD, -REC, 0); k.use(M.dark).rect(gf, (a + b) / 2 - 0.05, y + SILL, (a + b) / 2 + 0.05, y + HEAD, -REC + 0.04); }
          else { k.box(gf, a, y + HEAD, -REC, b, y + HEAD, 0, SIDES.bottom); k.box(gf, a, y + SILL, -REC, a, y + HEAD, 0, SIDES.right); }
          k.pane(gf, a, y + SILL, b, y + HEAD, -REC, w);
        }
      }
    }
    k.use({ ...M.wall, flood: wallW, split: k.near ? 3.3 : k.far ? 5 : 2.4 }).rect(bf, 0, B0 - 4, bl, L0);
    // two-storey recess
    const D = -3.2;
    k.use(M.rev).rect(gf, 0, R0, TU, R1, D);
    k.use(soffit).box(gf, 0, R1, D, TU, R1, 0, SIDES.bottom);
    k.use(M.rev).box(gf, 0, R0, D, TU, R0, 0, SIDES.top);
    k.quad(...slotSide(gf, 0, R0, R1, -D, 1)); k.quad(...slotSide(gf, TU, R0, R1, -D, -1));
    k.use(M.band).box(gf, 0, R0, -0.3, TU, R0 + 1.0, 0, k.far ? SIDES.front : SIDES.front | SIDES.top | SIDES.back);
    for (let c = 0; c < 2; c++) k.pane(gf, c * HW + 0.4, R0 + 1.2, c * HW + HW - 0.4, R0 + 3.0, D + 0.05, room(i * 2 + c, 99, hash(i, 99, 3.1) < look.ppLit * 1.4));
    if (i % 2 === 0 || i === 3) k.use(S('emissive', '#d8d0c0', { glow: 1.2 * look.glow, glowColor: '#ffd9a8' })).rect(gf, 0.6, R1 - 1.6, 1.3, R1 - 1.0, D + 0.08);
  }

  // ---- lattice and fascia across the outer corners ----
  const A: Vec2 = [U0 + TU, V0], Bp: Vec2 = [UE, VE + TV];
  const lf = PL.f(A, Bp), span = lf.len;
  // end returns from the lattice back to the piers
  const west: Vec2 = [U0, V0], east: Vec2 = [UE, VE - EXT];
  const wf = PL.f(west, A), ef = PL.f(Bp, east);
  // backing loggia
  const b0: Vec2 = [U0 - 1, V0 - TV - 1.5], b1: Vec2 = [UE - TU - 1.5, VE - 1];
  const back = PL.f(b0, b1);
  k.use(M.rev).cap(PL.ring([b0, west, A, Bp, east, b1]), L0);
  k.use(M.dim).rect(PL.f(b0, west), 0, L0, PL.f(b0, west).len, L1); k.rect(PL.f(east, b1), 0, L0, PL.f(east, b1).len, L1);
  k.use(M.dim).rect(back, 0, L0, back.len, L1);
  for (let f = 0; f < 3; f++) k.pane(back, 1, L0 + f * FH + 0.9, back.len - 1, L0 + f * FH + 2.8, 0.06, cells(4, FH, 0.2, { frame: [0.1, 0], frameColor: W, lit: 0.6 * look.win * look.ppWin }));
  const lattice = (f: HeroFrame, n: number) => {
    const c = f.len / n, post = k.far ? 0.7 : 0.55, beam = k.far ? 1.25 : 1.05, d = 0.9;
    const sides = k.far ? SIDES.front : k.near ? SIDES.all : SIDES.front | SIDES.bottom | SIDES.left | SIDES.right;
    k.use(M.band);
    for (let r = 0; r < 3; r++) {
      const y = L0 + r * FH;
      k.box(f, 0, y, -d, f.len, y + beam, 0, sides);
      if (k.near) k.box(f, 0, y + beam + 0.75, -0.2, f.len, y + beam + 0.87, -0.05, SIDES.front | SIDES.top);
    }
    for (let c0 = 0; c0 <= n; c0++) {
      const s = Math.min(f.len - post, Math.max(0, c0 * c - post / 2));
      k.box(f, s, L0, -d, s + post, L1, 0.02, sides & ~SIDES.bottom & ~SIDES.top);
    }
  };
  lattice(lf, 10); lattice(wf, 1);
  // the east end of the lattice is solid wall continuing the last blank face
  k.use(M.wall).rect(ef, 0, L0, ef.len, L1);
  // fascia
  k.use(M.fascia);
  for (const f of [wf, lf, ef]) { k.rect(f, 0, L1, f.len, TOP); k.box(f, 0, L1, -1, f.len, TOP, 0, SIDES.back); }
  const roofRing = PL.ring([[WEST, 14], [WEST, SOUTH], [WEST + PW, SOUTH], [WEST + PW, V0], west, A, Bp, east, [UE, EP], [EAST, EP], [EAST, NORTH], [-49, NORTH]]);
  k.use(soffit).cap(PL.ring([b0, west, A, Bp, east, b1]), L1, true);
  k.use(M.roof).cap(roofRing, TOP - 1.2);
  k.label(lf, span * 0.46, L1 + 1.3, span * 0.8, 4.6, 0.15, { text: 'PAN PACIFIC', color: '#9a9ca0', glow: 2.6 * look.sign, font: k.near ? 'serif' : 'sans', weight: 700 });

  // ---- end piers ----
  const pier = (f: HeroFrame, h0: number, h1: number, wall: Surf, id: number) => {
    const c = f.len / 2, g = 0.85, d = 1.2;
    k.use(wall).rect(f, 0, B0 - 4, c - g, h0); k.rect(f, c + g, B0 - 4, f.len, h1);
    k.use(M.rev).quad(...slotSide(f, c - g, B0 - 4, h0, d, 1)); k.quad(...slotSide(f, c + g, B0 - 4, h1, d, -1));
    k.pane(f, c - g, B0 - 4, c + g, Math.min(h0, h1) - 0.5, -d, cells(1.7, FH, 0.12, { frame: [0, 0.3], frameColor: '#6a6c6e', seed: id }));
  };
  const wp = PL.f([WEST, SOUTH], [WEST + PW, SOUTH]);
  pier(wp, TOP - 1, TOP - 2.5, M.dim, 11);
  k.use(M.dim).rect(PL.f([WEST + PW, SOUTH], [WEST + PW, V0]), 0, B0 - 4, SOUTH - V0, TOP - 2.5);
  k.use(M.wall).rect(PL.f([WEST + PW, V0], west), 0, B0 - 4, U0 - WEST - PW, TOP - 2.5);
  // strip of windows between the last blank wall and the east pier
  const sf = PL.f(east, [UE, EP]);
  k.use(M.wall).rect(sf, 0, B0 - 4, sf.len - 2.6, TOP);
  k.rect(sf, sf.len - 0.4, B0 - 4, sf.len, TOP);
  k.pane(sf, sf.len - 2.6, B0 - 4, sf.len - 0.4, L1, -0.5, cells(2.2, FH, look.ppLit * 1.6, { frame: [0, 0.3], frameColor: '#8a8a88', lit: 0.6 * look.win * look.ppWin }));
  k.rect(sf, sf.len - 2.6, L1, sf.len - 0.4, TOP);
  k.use(M.rev).quad(...slotSide(sf, sf.len - 2.6, B0 - 4, L1, 0.5, 1)); k.quad(...slotSide(sf, sf.len - 0.4, B0 - 4, L1, 0.5, -1));
  const ep = PL.f([UE, EP], [EAST, EP]);
  pier(ep, TOP - 1, TOP + 0.5, M.wall, 12);
  // inner faces of the parapets above the roof
  k.use(M.rev);
  for (const f of edges(roofRing)) if (!k.far) k.box(f, 0, TOP - 1.2, -0.4, f.len, TOP, 0, SIDES.back | SIDES.top);

  // ---- rear faces ----
  const rear = (f: HeroFrame, m0: number, m1: number, id: number) => {
    const s0 = m0, s1 = f.len - m1, n = 9, cw = (s1 - s0) / n, rows = 31, top = Y(rows), d = 0.8;
    k.use(M.rear).rect(f, 0, B0 - 4, s0, TOP); k.rect(f, s1, B0 - 4, f.len, TOP); k.rect(f, s0, B0 - 4, s1, B0);
    k.use(M.fascia).rect(f, s0, top, s1, TOP);
    k.label(f, (s0 + s1) / 2, top + 1.5, s1 - s0 - 4, 4.3, 0.15, { text: 'PAN PACIFIC', color: '#8a8c90', glow: 3.5 * look.sign, font: 'serif', weight: 600 });
    if (k.lod > 0) {
      k.pane(f, s0, B0, s1, top, 0, cells(cw, FH, look.ppLit, { frame: [0.1, 0.42], frameColor: W, bars: [2, 1], seed: id }));
      if (k.lod === 1) { k.use(M.rearB); for (let r = 0; r < rows; r++) k.box(f, s0, Y(r), 0, s1, Y(r) + 1.4, 0.35, SIDES.front | SIDES.bottom); for (let c = 0; c <= n; c++) k.rect(f, s0 + c * cw - 0.22, B0, s0 + c * cw + 0.22, top, 0.4); }
      return;
    }
    k.pane(f, s0, B0, s1, top, -d, cells(cw, FH, look.ppLit, { bars: [2, 1], seed: id }));
    k.use(M.rev).reveal(f, s0, B0, s1, top, -d, 0);
    k.use(M.rearB);
    for (let r = 0; r < rows; r++) k.box(f, s0, Y(r), -d, s1, Y(r) + 1.4, 0, SIDES.front | SIDES.bottom | SIDES.top);
    for (let c = 1; c < n; c++) k.box(f, s0 + c * cw - 0.22, B0, -d, s0 + c * cw + 0.22, top, 0.05, SIDES.front | SIDES.left | SIDES.right);
  };
  rear(PL.f([WEST, 14], [WEST, SOUTH]), 3, 8, 21);
  rear(PL.f([EAST, NORTH], [-49, NORTH]), 8, 3, 22);

  // ---- lift core on the chamfer ----
  const cf = PL.f([-49, NORTH], [WEST, 14]);
  k.pane(cf, 0, B0 - 4, cf.len, TOP + 2, -1, cells(cf.len / 6, FH, 0.2, { lit: 0.5 * look.win }));
  k.use(M.rear);
  for (let c = 0; c <= 6; c++) { const s = (c / 6) * cf.len; k.box(cf, s - 0.7, B0 - 4, -1.2, s + 0.7, TOP + 2, 0.4, k.far ? SIDES.front : SIDES.front | SIDES.left | SIDES.right); }

  // ---- crown ----
  const C = PL.p(-52.5, 13), CP = new Plan(C, [PL.u[0] + PL.v[0], PL.u[1] + PL.v[1]]);
  const seg = [32, 20, 12][k.lod];
  const crown = conc('#d6d4cc', () => mix3(COOL, look.ppCrown * look.wash * look.pp), { mat: 'panel' });
  k.use(crown).cyl(C, 11.5, TOP - 1.2, TOP + 9, seg);
  const drum = orientRing(C, 11.7, seg);
  for (const f of edges(drum)) k.pane(f, 0, TOP + 3.2, f.len, TOP + 6.2, 0, { room: 'restaurant', tint: G, lit: 0.25 * look.win, kelvin: 3000, reflect: 0.5 });
  const H = 15, outer = CP.box(-H, -H, H, H), inner = CP.box(-H + 2.5, -H + 2.5, H - 2.5, H - 2.5);
  for (const y of [TOP + 0.6, TOP + 6.2]) {
    k.use(crown).prism(outer, y, y + 2.6, false);
    if (k.far) { k.cap(outer, y + 2.6); k.cap(outer, y, true); continue; }
    k.m.cap(outer, k.g + y + 2.6, false, [inner]); k.m.cap(outer, k.g + y, true, [inner]);
    for (const f of edges(inner)) k.box(f, 0, y, 0, f.len, y + 2.6, 0, SIDES.back);
  }
  k.use(crown).cyl(C, 10.3, TOP + 9, TOP + 13.5, seg);
  k.use(M.roof).cyl(C, 9.5, TOP + 13.5, TOP + 13.7, seg);
  if (!k.far) { k.use(S('steel-brushed', '#b0b2b4')).cyl(PL.p(-48, 10), 0.25, TOP + 13.5, TOP + 19, 6); k.use(S('louvre', '#9a9a98')).block(PL, -30, 8, -20, 16, TOP - 1.2, TOP + 1.5); }

  podium(k, M.rear, M.band, M.roof);
}

function orientRing(c: Vec2, r: number, n: number): Vec2[] { return Array.from({ length: n }, (_, i) => [c[0] + Math.cos((i / n) * 6.2832) * r, c[1] + Math.sin((i / n) * 6.2832) * r] as Vec2); }

function podium(k: Kit, wall: Surf, band: Surf, roof: Surf) {
  const ring = PL.ring([[WEST, 14], [WEST, SOUTH], [-45, SOUTH], [-45, 92], [EAST, 91], [EAST, NORTH], [-49, NORTH]]);
  const D = 14, w = look.wash * look.pp;
  const pw: Wash = (_x, h) => mix3(WARM, w * (0.015 + 0.04 * Math.exp(-Math.max(0, h) / 8)));
  const body = { ...wall, flood: pw, split: 10 }, trim = { ...band, flood: pw };
  const lobby: HeroWindow = { room: 'lobby', lit: 0.5 * look.win, kelvin: 3000, cell: [4.5, 8], litShare: 1, bars: [3, 4], frameColor: '#b8bcbe', tint: '#4a5256' };
  for (const f of edges(ring)) {
    const mid = PL.q(f.o[0] + f.t[0] * f.len / 2, f.o[1] + f.t[1] * f.len / 2);
    const open = mid[1] > 85 || mid[0] > -1;
    if (!open) { k.use(body).rect(f, 0, -3, f.len, D + 1); continue; }
    k.pane(f, 0, 0, f.len, 7.5, -1.5, lobby);
    k.use(body).rect(f, 0, -3, f.len, 0, -1.5);
    k.box(f, 0, 7.5, -1.5, f.len, 9, 0, SIDES.front | SIDES.bottom);
    k.pane(f, 0, 9, f.len, 12.2, -0.5, { room: 'restaurant', lit: 0.45 * look.win, kelvin: 2900, cell: [6, 3.2], litShare: 0.8, frame: [0.08, 0], frameColor: look.white, bars: [3, 1] });
    k.use(body).box(f, 0, 12.2, -0.5, f.len, D + 1.1, 0, SIDES.front | SIDES.bottom | SIDES.top | SIDES.back);
    if (!k.far) {
      const n = Math.round(f.len / 6);
      k.use(trim); for (let i = 0; i <= n; i++) { const s = Math.min(f.len - 0.8, (i * f.len) / n); k.box(f, s, 0, -1.5, s + 0.8, 7.5, 0, SIDES.front | SIDES.left | SIDES.right); }
      k.use(S('aluminium', '#c3c6c8', { flood: pw })).box(f, 1, 4.6, -1.5, f.len - 1, 5.0, 3, SIDES.front | SIDES.top | SIDES.bottom);
    }
  }
  k.use(S('foliage', '#55683c', { rough: 0.9, wear: 0.3 })).cap(ring, D);
  k.use(roof).cap(PL.box(-56, 8, -10, 50), D + 0.05);
  // terrace pavilion with a deep white eave
  const pav = PL.box(-40, 70, -6, 84);
  for (const f of edges(pav)) k.pane(f, 0, D, f.len, D + 3.6, 0, { room: 'restaurant', lit: 0.6 * look.win, kelvin: 2800, cell: [5, 3.6], litShare: 1, bars: [3, 1], frameColor: '#3a3c3e' });
  k.use(trim).prism(PL.box(-42, 68, -4, 86.5), D + 3.6, D + 4.8, false, true);
  k.use(roof).cap(PL.box(-42, 68, -4, 86.5), D + 4.8);
  // plinth under the tower
  k.use(body).prism(PL.ring([[WEST, 14], [WEST, SOUTH], [WEST + PW, SOUTH], [WEST + PW, V0 + 2], [U0 + TU + 1, V0 + 2], [UE + 2, VE + TV + 1], [UE + 2, 8], [EAST, 8], [EAST, NORTH], [-49, NORTH]]), D, B0 - 3);
}
