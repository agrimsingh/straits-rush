// RHB Bank, 90 Cecil Street: a white concrete tower whose ribbon windows sit under projecting ledges
// with stub fins, on a four-storey podium with a blank flank to Cross Street, deep vertical fins to
// Cecil Street and a recessed dark granite banking hall.
import { frameOn } from '../../../buildings/hero/api';
import { shadeHex } from '../../../buildings/core/geom';
import { S, SIDES, hash, lin, loc, mix3, on, sub } from './kit';
import type { HeroFrame, Kit, Surf, Vec2, Wash, Win } from './kit';
import { look } from './look';
import { tenancy } from './rooms';

/** Cecil Street front, left to right seen from the street. */
const F = frameOn([-432.6, 201.6], [-417, 175.5]);
const LEN = F.len, DEP = 26.1;
const HEAD = 6.3, TOP = 14.2, REC = 4.2;
const FH = 3.55, NF = 14, B0 = TOP, ROOF = B0 + NF * FH, CROWN = 69;
const T0 = 2.8, T1 = 26.3, D0 = -22.1, D1 = -5.6;

const NEUTRAL = lin('#eef0f4'), WARM = lin('#ffdcb4'), COOL = lin('#cfe0ff');

function mats() {
  const g = look.wash, fill = look.rhbFill * g;
  const face = (ny: number) => (ny > 0.5 ? 0.5 : ny < -0.5 ? 0.75 : 1);
  // Street light from below and a soft uplight from the podium roof.
  const body = (k: number): Wash => (_x, h, _z, _nx, ny) => {
    const up = Math.exp(-Math.max(0, h - B0) / 16), low = Math.exp(-Math.max(0, h) / 7);
    return mix3(NEUTRAL, fill * k * face(ny) * (0.9 + 0.7 * up), WARM, fill * k * face(ny) * (1.2 * low + 0.4 * up));
  };
  const conc = (tint: string, w: Wash, o: Partial<Surf> = {}) => S('plaster', tint, { wear: 0.18, rough: 0.8, detail: 0.7, flood: w, ...o });
  const W = look.white, w1 = body(1), w2 = body(0.7), w3 = body(1.25);
  // The blank flank catches pools from the lamps along Cecil Street and the linkway.
  const flank: Wash = (x, h, z, nx, ny, nz) => {
    const c = w1(x, h, z, nx, ny, nz), [, d] = loc(F, x, z), u = -d;
    const pool = Math.exp(-((u - 5) ** 2) / 60) * Math.exp(-((h - 7) ** 2) / 28) + 0.8 * Math.exp(-((u - 21) ** 2) / 30) * Math.exp(-((h - 5) ** 2) / 12);
    const streak = 0.9 + 0.1 * Math.sin(u * 1.7) * Math.sin(u * 0.6 + 1);
    return mix3(c, (0.45 + 0.5 * (1 - u / DEP)) * streak * (0.75 + 0.4 * (1 - h / TOP)), WARM, fill * 3.4 * pool);
  };
  const under: Wash = (x, h, z) => {
    const [s, d] = loc(F, x, z), inw = Math.min(1, Math.max(0, -d / REC));
    const blue = s > 13 ? 1 : 0;
    return mix3(WARM, g * (0.25 + 0.35 * inw) * (h > 3 ? 1 : 0.8), COOL, g * 0.3 * blue * inw);
  };
  return {
    wall: conc(W, w1, { split: 4 }),
    flank: conc(W, flank, { split: 1.8, wear: 0.22, detail: 1 }),
    block: conc(shadeHex(W, 1.02), (x, h, z, nx, ny, nz) => mix3(flank(x, h, z, nx, ny, nz), 1.25, WARM, fill * 1.2), { wear: 0.2, split: 1.8 }),
    band: conc(W, w1),
    ledge: conc(shadeHex(W, 1.03), w3),
    rev: conc(shadeHex(W, 0.9), w2, { ao: 0.85 }),
    soffit: conc(shadeHex(W, 0.95), under),
    granite: S('granite-polished', '#3c3d40', { rough: 0.35, wear: 0.05, flood: under, split: 3 }),
    marble: S('marble', '#d8d2c8', { rough: 0.3, wear: 0.05, flood: () => mix3(WARM, 0.7 * g) }),
    pave: S('granite', '#8e8c88', { rough: 0.6, wear: 0.25, flood: under }),
    step: S('granite', '#b4b0a8', { rough: 0.6, flood: () => mix3(WARM, 0.6 * g) }),
    mull: S('paint', '#2e3034', { rough: 0.45, metal: 0.3, detail: 0 }),
    brass: S('bronze', '#8a7050', { rough: 0.35, metal: 0.7, flood: () => mix3(WARM, 0.5 * g) }),
    cyan: S('paint', look.cyan, { rough: 0.4, detail: 0, glow: 0.08 * look.glow, glowColor: '#d8e8ff' }),
    screen: S('emissive', '#3a6a9a', { glow: 0.3 * look.glow, glowColor: '#7aa4d0' }),
    screen2: S('emissive', '#6a8aa8', { glow: 0.4 * look.glow, glowColor: '#c0d4e8' }),
    lamp: S('emissive', '#e8e4dc', { glow: 1.6 * look.glow, glowColor: '#ffe2c0' }),
    roof: S('roof', '#86857f', { wear: 0.4 }),
    rail: S('steel-brushed', '#b8bcbe', { rough: 0.4, metal: 0.5, flood: w1 }),
    plant: S('louvre', '#a4a6a6', { metal: 0.2, flood: w2 }),
    ac: S('paint', '#b8b8b4', { rough: 0.6, detail: 0.2, flood: w2 }),
  };
}
type Mats = ReturnType<typeof mats>;

const glass = (o: Partial<Win>): Win => ({ room: 'office', tint: look.glass, reflect: 0.4, depth: 7, lit: 0, ...o });

/** A row of narrow windows between deep concrete fins. */
function fins(k: Kit, M: Mats, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, row: number, salt: number, share: number, plan?: Record<number, [number, number, number][]>) {
  const n = Math.round((s1 - s0) / 1.15), p = (s1 - s0) / n, fw = 0.28, d = -0.5;
  if (!k.near) {
    k.pane(f, s0, h0, s1, h1, k.far ? 0.05 : -0.3, glass({ lit: look.win * 0.9, kelvin: 4200, cell: [p * 3, h1 - h0], litShare: share, seed: salt + row, bars: [3, 1], frameColor: shadeHex(look.white, 0.85) }));
    if (!k.far) {
      k.use(M.rev).reveal(f, s0, h0, s1, h1, -0.3, 0);
      k.use(M.ledge); for (let i = 1; i < n; i++) k.rect(f, s0 + i * p - fw / 2, h0, s0 + i * p + fw / 2, h1, -0.05);
    }
    return;
  }
  for (let i = 0; i < n; i += 4) {
    const j = Math.min(n, i + 4), t = tenancy(salt, row, i / 4, n / 4, share, plan);
    k.pane(f, s0 + i * p, h0, s0 + j * p, h1, d, glass(t));
  }
  k.use(M.rev).reveal(f, s0, h0, s1, h1, d, 0);
  k.use(M.ledge);
  for (let i = 1; i < n; i++) k.box(f, s0 + i * p - fw / 2, h0, d, s0 + i * p + fw / 2, h1, 0.06, SIDES.front | SIDES.left | SIDES.right);
}

function front(k: Kit, M: Mats) {
  const a = 1.0, b = LEN - 1.1, rows: [number, number][] = [[7.5, 10.1], [11.0, 13.5]];
  // upper floors
  k.use(M.band);
  k.rect(F, 0, HEAD + 0.8, a, TOP); k.rect(F, b, HEAD + 0.8, LEN, TOP);
  k.rect(F, a, HEAD + 0.8, b, rows[0][0]); k.rect(F, a, rows[0][1], b, rows[1][0]); k.rect(F, a, rows[1][1], b, TOP);
  rows.forEach(([h0, h1], r) => fins(k, M, F, a, b, h0, h1, r, 11, 0.3, { 0: [[1, 2, 0.7], [4, 5, 0.9]], 1: [[2, 3, 0.7], [5, 5, 0.8]] }));
  // chamfered underside
  if (k.far) { k.use(M.band).rect(F, 0, HEAD, LEN, HEAD + 0.8); }
  else {
    k.use(M.soffit).q(F, [0, HEAD, -0.9], [LEN, HEAD, -0.9], [LEN, HEAD + 0.8, 0], [0, HEAD + 0.8, 0]);
    k.ceil(F, 0, -REC, LEN, -0.9, HEAD);
  }
  const d = k.far ? 0 : -REC;
  if (k.far) {
    k.pane(F, 0, 0, LEN, HEAD, 0, { room: 'lobby', lit: look.lobby, kelvin: 4000, cell: [6, HEAD], litShare: 0.8, frame: [0.3, 0.1], frameColor: '#3c3d40', seed: 4 });
    return;
  }
  k.use(M.pave).floor(F, 0, d, LEN, 0.4, 0.12);
  k.rect(F, 0, -0.5, LEN, 0.12, 0.4);
  k.use(M.granite).side(F, 0.05, d, 0, 0, HEAD, 1);
  k.rect(F, 0, 0, LEN, HEAD, d - 0.05);
  k.box(F, LEN - 0.6, 0, d - 0.05, LEN - 0.02, HEAD, d + 0.3, SIDES.front | SIDES.left);

  const hall = (o: Partial<Win>): Win => ({ room: 'lobby', tint: '#4a4c50', lit: look.lobby, kelvin: 3600, depth: 9, reflect: 0.2, ...o });
  // left: side entrance under a small lit board
  k.pane(F, 1.2, 0.12, 5.6, 4.3, d, hall({ seed: 3, bars: [3, 1], frameColor: '#2a2c30', lit: look.lobby * 0.8 }));
  k.use(M.screen).rect(F, 2.2, 4.6, 4.6, 5.3, d + 0.05);
  // marble arch
  const c = 9.6, r0 = 1.7, r1 = 2.6, sp = 3.2, seg = k.near ? 12 : 6;
  k.pane(F, c - r0, 0.9, c + r0, sp + r0, d, hall({ seed: 8, lit: look.lobby * 1.3, kelvin: 3200, bars: [3, 1], frameColor: '#8a7050' }));
  k.use(M.marble);
  k.box(F, c - r1, 0.12, d, c - r0, sp, d + 0.25, SIDES.front | SIDES.left | SIDES.right);
  k.box(F, c + r0, 0.12, d, c + r1, sp, d + 0.25, SIDES.front | SIDES.left | SIDES.right);
  k.arch(F, c, sp, r0, r1, d + 0.25, seg);
  const fill: Vec2[] = [[c + r1 + 0.01, HEAD], [c - r1 - 0.01, HEAD]];
  for (let i = 0; i <= seg; i++) { const t = Math.PI - (i / seg) * Math.PI; fill.push([c + r0 * Math.cos(t), sp + r0 * Math.sin(t)]); }
  k.use(M.granite).poly(F, fill, d + 0.1);
  if (k.near) {
    k.use(M.step);
    for (let i = 0; i < 5; i++) k.box(F, c - r0, 0.12 + i * 0.16, d, c + r0, 0.28 + i * 0.16, d + 1.6 - i * 0.32, SIDES.front | SIDES.top | SIDES.left | SIDES.right);
    k.use(M.brass); for (const s of [-0.6, 0.6]) k.rect(F, c + s - 0.04, 0.9, c + s + 0.04, sp + 1.4, d + 0.04);
  }
  // right: banking hall glazing, screen and blue fascia
  const g0 = 13.6, g1 = LEN - 1.0;
  k.pane(F, g0, 0.5, g1, 4.7, d, hall({ seed: 21, kelvin: 4000, bars: [8, 1], frameColor: '#2a2c30' }));
  k.use(M.cyan).box(F, g0 - 0.2, 4.7, d, g1 + 0.2, 5.8, d + 0.2, SIDES.front | SIDES.bottom | SIDES.left | SIDES.right);
  k.label(F, g1 - 3, 4.95, 4.5, 0.6, d + 0.24, { text: '90 CECIL', color: '#f0f4ff', glow: 1.2 * look.glow, font: 'sans', weight: 700 });
  k.use(M.mull).rect(F, g0 + 0.6, 1.0, g0 + 7.0, 3.9, d + 0.06);
  k.use(M.screen).rect(F, g0 + 0.7, 1.1, g0 + 6.9, 3.8, d + 0.08);
  k.use(M.screen2).rect(F, g0 + 1.2, 1.6, g0 + 3.6, 3.3, d + 0.1);
  k.rect(F, g0 + 4.0, 2.6, g0 + 6.4, 3.0, d + 0.1); k.rect(F, g0 + 4.0, 1.9, g0 + 5.6, 2.2, d + 0.1);
  if (k.near) {
    const n = 8, p = (g1 - g0) / n;
    k.use(M.brass);
    for (let i = 0; i < n; i++) k.arch(F, g0 + (i + 0.5) * p, 3.9, p * 0.36, p * 0.42, d + 0.12, 6);
    k.use(M.mull); for (let i = 0; i <= n; i++) k.box(F, g0 + i * p - 0.05, 0.5, d, g0 + i * p + 0.05, 4.7, d + 0.1, SIDES.front | SIDES.left | SIDES.right);
    k.use(M.lamp); for (let s = 2; s < LEN; s += 3) k.ceil(F, s - 0.15, -2.4, s + 0.15, -2.1, HEAD - 0.02);
  }
  for (const s of [9.6, 21, 28]) k.light(F, s, 3.5, -1.5, '#ffdcb8', 0.6 * look.lobby, 12, true);
}

function flank(k: Kit, M: Mats) {
  // Cross Street side: s runs from the Cecil Street corner back to the lane.
  const f = sub(F, LEN, 0, LEN, -DEP), L = f.len, n0 = 14.5, n1 = 1.7, e1 = 19.5, P = 0.6;
  if (k.far) { k.use(M.flank).rect(f, 0, -0.5, L, TOP); return; }
  k.use(M.flank);
  k.rect(f, 0, HEAD + 0.8, L, TOP);
  k.poly(f, [[0.9, HEAD], [REC, HEAD], [REC, HEAD + 0.8], [0, HEAD + 0.8]]);
  k.rect(f, REC, -0.5, L, HEAD + 0.8);
  // the projecting lower block over a shallow recess at its foot, and the step beyond it
  k.use(M.rev).rect(f, REC, -0.5, e1, n1, 0.03);
  k.use(M.block).rect(f, REC, n1, e1, 4.6, P);
  k.box(f, REC, n1, 0, e1, 4.6, P, SIDES.top | SIDES.bottom | SIDES.left | SIDES.right);
  k.use(M.ledge).box(f, n0, 4.6, 0, L, 4.9, 0.3, SIDES.front | SIDES.top | SIDES.bottom | SIDES.left);
  // coping
  k.box(f, 0, TOP - 0.3, 0, L, TOP + 0.1, 0.12, SIDES.front | SIDES.bottom | SIDES.top);
  if (k.near) { k.use(M.lamp); for (let s = REC + 1.5; s < e1; s += 3.5) k.ceil(f, s - 0.2, 0.2, s + 0.2, 0.4, n1 - 0.02); }
}

function rear(k: Kit, M: Mats) {
  const f = sub(F, LEN, -DEP, 0, -DEP), L = f.len;
  if (!k.near) {
    k.use(M.wall).rect(f, 0, -0.5, L, TOP);
    k.pane(f, 1, 4.2, L - 1, 13.6, 0.05, glass({ lit: look.win * 0.8, kelvin: 4200, cell: [3.4, 3.13], litShare: 0.3, frame: [0.1, 0.35], frameColor: look.white, bars: [3, 1], seed: 31 }));
    return;
  }
  const rows: [number, number][] = [[5.0, 7.0], [8.2, 10.2], [11.4, 13.4]];
  k.use(M.wall); k.rect(f, 0, -0.5, 13, rows[0][0]); k.rect(f, 21.5, -0.5, L, rows[0][0]); k.rect(f, 13, -0.5, 21.5, 1.6); k.rect(f, 13, 3.6, 21.5, rows[0][0]);
  k.use(M.band);
  let y = rows[0][0];
  rows.forEach(([h0, h1], r) => {
    k.use(M.band); k.rect(f, 0, y, L, h0); k.rect(f, 0, h0, 1, h1); k.rect(f, L - 1, h0, L, h1);
    fins(k, M, f, 1, L - 1, h0, h1, r, 13, 0.3); y = h1;
  });
  k.use(M.band).rect(f, 0, y, L, TOP);
  fins(k, M, f, 13, 21.5, 1.6, 3.6, 5, 14, 0.3);
  k.use(M.mull).rect(f, 22.5, 0, L - 1, 3.8, 0.03);
  k.use(M.ac); for (let i = 0; i < 12; i++) if (hash(i, 3) < 0.6) { const s = 2 + i * 2.3; k.box(f, s, 5.1, -0.7, s + 0.8, 5.7, -0.3); }
}

/** One glazed face of the tower. `bays` are [s0, s1, short]. */
function shaft(k: Kit, M: Mats, f: HeroFrame, bays: [number, number, boolean?][], salt: number, plan?: Record<number, [number, number, number][]>) {
  const L = f.len, SILL = 1.75, HEADW = 3.25, OUT = 0.95, s0 = bays[0][0], s1 = bays[bays.length - 1][1];
  if (k.far) {
    k.use(M.band).rect(f, 0, B0, L, ROOF);
    k.pane(f, s0, B0, s1, ROOF, 0.08, glass({ lit: look.win, kelvin: 4300, cell: [4.5, FH], litShare: look.rhbLit, frame: [0.06, 0.55], frameColor: look.white, seed: salt }));
    k.use(M.ledge); for (let i = 0; i <= NF; i++) k.rect(f, s0, B0 + i * FH - 0.3, s1, B0 + i * FH + (i < NF ? 1.9 : 0), 0.2);
    return;
  }
  const near = k.near, rec = near ? -0.2 : -0.1;
  k.use(M.wall); k.rect(f, 0, B0, s0, ROOF); k.rect(f, s1, B0, L, ROOF);
  for (let n = 0; n < NF; n++) {
    const y = B0 + n * FH;
    k.use(M.band).rect(f, s0, y, s1, y + SILL);
    k.rect(f, s0, y + HEADW, s1, y + FH);
    bays.forEach(([a, b, short], i) => {
      const t = tenancy(salt, n, i, bays.length, look.rhbLit, plan);
      const lo = y + (short ? SILL + 0.55 : SILL), hi = y + HEADW;
      const nb = Math.max(1, Math.round((b - a) / 0.95));
      k.pane(f, a, lo, b, hi, rec, glass({ ...t, bars: [nb, 1], frameColor: '#33363a' }));
      k.use(M.band);
      if (short) k.rect(f, a, y + SILL, b, lo);
      const next = bays[i + 1];
      if (next) {
        if (next[0] - b > 0.6) k.rect(f, b, y + SILL, next[0], hi);
        else k.box(f, b, y + SILL, rec, next[0], hi, 0.05, near ? SIDES.front | SIDES.left | SIDES.right : SIDES.front);
      }
      if (near) {
        k.use(M.rev).floor(f, a, rec, b, 0, lo);
        if (hash(i, n, salt) < 0.08) { k.use(M.ac).box(f, a + 0.5, lo, rec, a + 1.2, lo + 0.45, rec + 0.3); }
      }
    });
    if (near) { k.use(M.rev); k.side(f, s0, rec, 0, y + SILL, y + HEADW, 1); k.side(f, s1, rec, 0, y + SILL, y + HEADW, -1); }
    // ledge over the windows, carrying stub fins in front of the spandrel above
    const ly = y + HEADW;
    k.use(M.ledge).box(f, s0 - 0.3, ly, rec, s1 + 0.3, ly + 0.32, OUT, near ? SIDES.all & ~SIDES.back : SIDES.front | SIDES.bottom);
    if (n < NF - 1) {
      const cuts = [s0 - 0.1, ...bays.slice(1).map((b, i) => (bays[i][1] + b[0]) / 2), s1 + 0.1];
      for (const c of cuts) k.box(f, c - 0.2, ly + 0.32, 0, c + 0.2, ly + 1.45, OUT, near ? SIDES.outer : SIDES.front | SIDES.left);
    }
  }
}

function even(a: number, b: number, n: number, gap = 0.35): [number, number, boolean?][] {
  const p = (b - a + gap) / n;
  return Array.from({ length: n }, (_, i) => [a + i * p, a + (i + 1) * p - gap] as [number, number]);
}

function tower(k: Kit, M: Mats) {
  const front = sub(F, T0, D1, T1, D1), side = sub(F, T1, D1, T1, D0), back = sub(F, T1, D0, T0, D0), party = sub(F, T0, D0, T0, D1);
  shaft(k, M, front, even(1.0, front.len - 1.0, 6), 21, { 0: [[3, 5, 0.9]], 1: [[1, 2, 0.7]], 2: [], 3: [[2, 4, 0.85]], 4: [[5, 5, 0.5]], 5: [[0, 1, 0.7]] });
  // Cross Street face: a narrow bay, two wide bays, then the separate short-windowed column
  const W = side.len;
  shaft(k, M, side, [[1.0, 2.6], [2.95, 7.0], [7.35, 11.4], [12.2, W - 1.0, true]], 22, { 0: [[0, 2, 1.1]], 1: [], 2: [[3, 3, 0.6]], 3: [[1, 2, 0.8]], 4: [], 5: [[2, 2, 0.7]] });

  // rear: mostly blank, with narrow slots and a louvred strip
  k.use(M.wall).rect(back, 0, B0, back.len, ROOF);
  const slots: [number, number][] = [[3.0, 4.0], [8.0, 9.6], [12.5, 13.4], [17.5, 18.5]];
  slots.forEach(([a, b], i) => k.pane(back, a, B0, b, ROOF, 0.06, glass({ lit: look.win, kelvin: 4500, cell: [b - a, FH], litShare: 0.2, frame: [0, 0.5], frameColor: look.white, seed: 40 + i })));
  k.use(M.plant).rect(back, 10.2, B0 + 1, 11.6, ROOF - 1, 0.06);
  k.use(M.wall).rect(party, 0, B0, party.len, ROOF);
  if (!k.far) k.pane(party, 6, B0, 9, ROOF, 0.06, glass({ lit: look.win, kelvin: 4300, cell: [3, FH], litShare: 0.3, frame: [0, 0.55], frameColor: look.white, seed: 47 }));

  // crown: a deep parapet over a last ledge, with a louvred plant room set back
  for (const f of [front, side, back, party]) {
    k.use(M.wall).rect(f, 0, ROOF, f.len, CROWN);
    if (!k.far) {
      k.use(M.ledge).box(f, -0.5, CROWN - 0.5, -0.2, f.len + 0.5, CROWN, 0.5, SIDES.front | SIDES.bottom | SIDES.top);
      if (f === front || f === side) {
        k.use(M.plant).rect(f, 2, ROOF + 1.6, f.len - 2, ROOF + 3.6, 0.04);
        k.use(M.ledge); for (let s = 2; s <= f.len - 1.9; s += (f.len - 4) / Math.round((f.len - 4) / 3.7)) k.box(f, s - 0.2, ROOF + 1.4, 0, s + 0.2, ROOF + 3.8, 0.6);
      }
    }
  }
  k.use(M.roof).cap([on(F, T0, D1), on(F, T1, D1), on(F, T1, D0), on(F, T0, D0)], CROWN);
  k.use(M.band).slab(F, T0 + 6, D0 + 2, T0 + 15, D0 + 9, CROWN, CROWN + 3.5);
  if (!k.far) { k.use(M.plant).slab(F, T0 + 16, D0 + 4, T0 + 20, D0 + 10, CROWN, CROWN + 2.2); }
}

export function rhb(k: Kit) {
  const M = mats();
  front(k, M); flank(k, M); rear(k, M);
  const party = sub(F, 0, -DEP, 0, 0);
  k.use(M.wall).rect(party, 0, -0.5, party.len, TOP);
  k.use(M.roof).cap([on(F, 0, 0), on(F, LEN, 0), on(F, LEN, -DEP), on(F, 0, -DEP)], TOP);
  if (!k.far) {
    // railing round the podium roof
    k.use(M.rail);
    for (const f of [sub(F, 0.3, -0.3, LEN - 0.3, -0.3), sub(F, LEN - 0.3, -0.3, LEN - 0.3, -DEP + 0.3), sub(F, LEN - 0.3, -DEP + 0.3, 0.3, -DEP + 0.3)]) {
      k.rect(f, 0, TOP + 1.0, f.len, TOP + 1.08);
      if (k.near) { k.rect(f, 0, TOP + 0.5, f.len, TOP + 0.55); for (let s = 0; s <= f.len; s += 2.5) k.rect(f, s, TOP, s + 0.07, TOP + 1.05); }
    }
    k.use(M.plant).slab(F, 8, -25, 14, -23, TOP, TOP + 1.6);
  }
  tower(k, M);
}
