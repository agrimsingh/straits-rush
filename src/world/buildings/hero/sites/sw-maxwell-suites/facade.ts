// Elevations of the former Traffic Police headquarters and the fixtures that light them after dusk.
import { inset } from '../../../core/geom';
import { estimateAspect } from '../../../text/measure';
import { BOT, FRONT, hash, LEFT, mod, patch, RIGHT, S, TOP } from './kit';
import type { HeroSurface, Hex, Pen, Vec2, Vec3 } from './kit';
import {
  art, BACK, BASE, BH, BW, CASE, CORNICE, CW, CWW, DH, DW, EAVE, EW, F, FAR, FRAME, FLOOR, FX, FY, COOL, HOT, hot, IRON, L, LAMP, lit, OVER, PH, PIPE, plain,
  PLASTER, PLINTH, PW, PW2, REVEAL, RUST, S4, SHUTTER_EDGE, SHUTTER_LIT, SHUTTERS, SOFFIT, STONE, SW, TH, tile, TOPF, TRIM, TWH, TWS, WALL, WARM, WH, WHITE, WS, WW,
} from './look';

const SKIRT = -1.5;
const DEPTH = 0.24;
const TONES: Hex[] = [WHITE, '#e6e9ee', '#f0f1f2', '#e9ecee'];
const tone = (i: number) => TONES[Math.floor(hash(i, 77) * 4)];
const WARMREV = hot(0.25);
/** Height of the lobby doors, which sit under a backlit panel. */
const LH = 2.6;

// ---------- windows ----------

/** One louvred leaf hinged at s = 0, running toward +s. */
const leaf = (k: Pen, v: number) => mod(k.m, `leaf${v}`, (q) => {
  const W = 0.62, H = CASE - 0.04, t = 0.025;
  q.use(v < 0 ? SHUTTER_LIT : SHUTTERS[v]); q.rect(0, 0, W, H, t); q.back(0, 0, W, H, -t);
  q.use(SHUTTER_EDGE); q.box(0, 0, -t, W, H, t, LEFT | RIGHT | TOP | BOT);
});

/** Mullions and transom standing proud of the painted window. */
const joinery = (k: Pen, n: number, W: number, H: number, tr: number) => mod(k.m, `join${n}_${W}_${H}`, (q) => {
  q.use(FRAME);
  const t = 0.06, z = 0.06, lw = W / n;
  q.box(0, 0, 0, t, H, z, FRONT | RIGHT); q.box(W - t, 0, 0, W, H, z, FRONT | LEFT);
  q.box(t, 0, 0, W - t, t + 0.02, z, FRONT | TOP); q.box(t, H - t, 0, W - t, H, z, FRONT | BOT);
  q.box(t, tr - 0.05, 0, W - t, tr + 0.05, z + 0.02, FRONT | TOP | BOT);
  for (let i = 1; i < n; i++) q.box(i * lw - 0.05, t, 0, i * lw + 0.05, H - t, z, FRONT | LEFT | RIGHT);
});

const hopper = (k: Pen) => mod(k.m, 'hopper', (q) => {
  const W = 0.62, H = 0.48, o = 0.25;
  q.use(FRAME); q.both([0, 0, 0], [W, 0, 0], [W, -H, o], [0, -H, o], [0, 0.5, 1]);
  q.use(S('spandrel', '#3a4048', { rough: 0.2 }));
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const x0 = 0.08 + i * 0.25, x1 = x0 + 0.2, a = 0.15 + j * 0.38, b = a + 0.3, P = (x: number, t: number): Vec3 => [x, -H * t, o * t + 0.015];
    q.q(P(x0, a), P(x1, a), P(x1, b), P(x0, b), [0, 0.5, 1]);
  }
});

const sill = (k: Pen, W: number) => mod(k.m, `sill${W}`, (q) => {
  q.use(TRIM);
  q.mould(-0.1, W + 0.1, [[0, -0.13], [0.08, -0.13], [0.11, -0.1], [0.11, -0.03], [0.08, 0.01], [0, 0.02]]);
});

/** Small white uplight box on the wall. */
const fixture = (k: Pen) => mod(k.m, 'fix', (q) => {
  q.use(hot(0.5)); q.box(-0.08, -0.16, 0, 0.08, 0, 0.13, FRONT | LEFT | RIGHT | BOT);
  q.use(LAMP); q.flat(-0.06, 0.06, 0.02, 0.11, 0.005); q.rect(-0.06, -0.04, 0.06, 0.02, 0.135);
});

interface Room { seed: number; floor: number; state: 'dark' | 'part' | 'full'; level: number; hue: Hex }

/** Rooms seen lit on the night elevation and a few anchors along the route, as `bay:storey` with bays counted from the far end. */
const SEEN_LIT = new Set(['8:0', '9:0', '14:2', '20:0', '22:1', '23:1', '29:2', '3:0', '5:0', '28:0', '30:1', '31:1', '26:2', '12:1', '18:2']);
/** Bays whose top storey carries the full crown wash. */
const SEEN_WASH = new Set([2, 3, 7, 8, 12, 13, 17, 18, 19, 20, 23, 27, 28, 29]);
let BAY = -1;
const HUES: Hex[] = L.hues;

/** Tenants working late light short runs of rooms; elsewhere single casements glow. */
function room(seed: number, floor: number, i: number): Room {
  const run = (Math.floor(((seed === 1 ? BAY : i) + floor) / 2) * 0.618 + floor * 0.37 + seed * 0.11) % 1, r = hash(seed, floor * 31 + i, 7), r2 = hash(seed, i, floor + 50);
  const share = L.share[floor];
  const seen = seed === 1 && SEEN_LIT.has(`${BAY}:${floor}`);
  const full = seen ? floor !== 1 || BAY > 29 : (r < 0.75 ? run : r2) < share * 0.7;
  const part = !full && (seen || hash(seed, i, floor + 70) < share * 0.5);
  return {
    seed: seed * 100 + floor * 40 + i, floor, state: full ? 'full' : part ? 'part' : 'dark',
    level: L.win * (0.7 + 0.2 * Math.floor(hash(seed, i, floor + 90) * 3)), hue: HUES[Math.floor(hash(seed, floor, Math.floor(i / 3) + 20) * 4)],
  };
}

const pick = <T>(a: T[], r: number) => a[Math.min(a.length - 1, Math.floor(r * a.length))];

function painted(R: Room, n: number, H: number, shut: boolean): HeroSurface {
  const r = hash(R.seed, 21), top = H !== WH;
  let name: string;
  if (n === 4) name = R.state === 'dark' ? pick(['e0', 'e0', 'e1'], r) : R.state === 'full' ? pick(['f0', 'f1'], r) : 'f2';
  else if (top) name = R.state === 'dark' ? 't0' : R.state === 'full' ? pick(['t1', 't3'], r) : 't2';
  else if (shut) return art('wshut', L.dark, COOL);
  else if (R.state === 'dark') name = pick(['d0', 'd0', 'd1', 'd2', 'd3', 'd4', 'd1'], r);
  else if (R.state === 'full') name = pick(R.floor === 0 ? ['o5', 'o7', 'o6', 'o4', 'o0', 'o5'] : ['o0', 'o1', 'o2', 'o3', 'o4', 'o6', 'o7', 'o8'], r);
  else name = pick(['p0', 'p1', 'p2', 'p3'], r);
  return R.state === 'dark' ? art(name, L.dark, COOL) : art(name, R.level, R.hue);
}

type Shutters = 'none' | 'open' | 'shut';

function win(k: Pen, s: number, h: number, w: number, R: Room, sh: Shutters, n = 3, W = WW, H = WH, tr = CASE, low = false) {
  const g = w - DEPTH, seed = R.seed;
  const surf = painted(R, n, H, sh === 'shut');
  if (k.lod) {
    k.use(surf); k.rect(s, h, s + W, h + H, w + 0.03);
    if (sh === 'open') { k.use(SHUTTERS[0]); k.q([s + W, h, w], [s + W + 0.2, h, w + 0.6], [s + W + 0.2, h + tr, w + 0.6], [s + W, h + tr, w], [1, 0, -0.25]); }
    return;
  }
  k.use(R.state === 'full' ? hot(0.08) : low ? hot(0.08) : REVEAL); k.reveal(s, h, s + W, h + H, g, w);
  k.use(surf); k.rect(s, h, s + W, h + H, g);
  k.place(joinery(k, n, W, H, tr), s, h, g, low ? { surf: { glow: +(L.peak * 0.13).toFixed(3), glowColor: WARM } } : undefined);
  k.place(sill(k, W), s, h, w);
  if (sh === 'shut' || sh === 'none') return;
  const v = Math.floor(hash(seed, 2) * 3), Lf = leaf(k, low ? -1 : v), sc: Vec3 = [1, tr / CASE, 1];
  if (sh === 'open') {
    // drivers come from +s; leaves stand roughly square to the wall
    // the far leaf shows its face and the near leaf folds back out of the way
    const a = (low ? 1.6 : 1.7) + 0.6 * hash(seed, 3), b = (low ? 2.0 : 2.2) + 0.6 * hash(seed, 4);
    k.rot(s + 0.02, w + 0.02, a).place(Lf, 0, h + 0.02, 0, { scale: sc });
    k.rot(s + W - 0.02, w + 0.02, Math.PI - b).place(Lf, 0, h + 0.02, 0, { scale: sc });
    const c = R.state === 'dark' ? hash(seed, 5) : 0.2 + hash(seed, 5);
    if (c < 0.4) k.rot(s + 0.1, w + 0.02, a - 0.15).place(Lf, 0, h + 0.02, 0, { scale: sc });
    else if (c < 0.6) k.rot(s + W / 3, g + 0.1, 0.3 + 0.5 * hash(seed, 6)).place(Lf, 0, h + 0.02, 0, { scale: sc });
  }
  if (n === 3 && H === WH && W === WW && !low && R.state === 'dark' && hash(seed, 8) < 0.55) for (let i = 0; i < 3; i++) if (hash(seed, 9, i) < 0.5) k.place(hopper(k), s + (i * W) / 3 + 0.055, h + H - 0.07, g + 0.08);
}

const shuttersFor = (R: Room): Shutters => {
  const r = hash(R.seed, 1), canShut = R.state === 'dark';
  if (R.floor === 0) return r < 0.08 && canShut ? 'shut' : r < 0.85 ? 'open' : 'none';
  return r < 0.82 ? 'open' : r < 0.92 ? 'none' : canShut ? 'shut' : 'open';
};

// ---------- doors ----------

const DOORFRAME = S('timber-painted', '#a8a49c', { rough: 0.5, detail: 0.2, bounce: 0.3, glow: +(L.peak * 0.16).toFixed(3), glowColor: '#ffe8d0' });

/** Glazed double doors under a wrought fanlight, with the lit hall behind. */
function door(k: Pen, c: number, w: number, kind: 'door' | 'lobby' | 'corner') {
  const corner = kind === 'corner', hw = corner ? 0.8 : DW / 2;
  const y0 = BASE - 0.2, y1 = BASE + (corner ? 2.8 : kind === 'lobby' ? LH : DH), tr = y1 - (kind === 'lobby' ? 0.4 : 0.6), g = k.lod ? w + 0.03 : w - (corner ? 0.5 : 0.4);
  const level = kind === 'lobby' ? 1.1 : corner ? 0.6 : 1;
  k.use(art(kind === 'lobby' ? 'hall1' : 'hall0', L.door * level, '#ffe6cc')); k.rect(c - hw, y0, c + hw, tr, g);
  k.use(art('grille', L.door * level, '#ffe2c4')); k.rect(c - hw, tr, c + hw, y1, g);
  if (kind === 'lobby') {
    k.use(art('lightbox', L.door * 1.1, '#fff0e0')); k.rect(c - hw, y1 + 0.12, c + hw, y1 + 0.54, w + 0.08);
    if (!k.lod) { k.use(DOORFRAME); k.box(c - hw, y1 + 0.12, w, c + hw, y1 + 0.54, w + 0.08, LEFT | RIGHT | TOP | BOT); }
  }
  if (k.lod) { k.use(DOORFRAME); k.rect(c - 0.08, y0, c + 0.08, tr, g + 0.02); return; }
  k.use(WARMREV); k.reveal(c - hw, y0, c + hw, y1, g, w);
  k.use(DOORFRAME);
  k.border(c - hw + 0.1, y0 + 0.1, c + hw - 0.1, y1 - 0.1, 0.1, g, g + 0.08);
  k.box(c - hw, tr - 0.08, g, c + hw, tr + 0.02, g + 0.1, FRONT | BOT | TOP);
  k.box(c - 0.1, y0, g, c + 0.1, tr, g + 0.07, FRONT | LEFT | RIGHT);
  k.box(c - hw, y0, g, c + hw, y0 + 0.32, g + 0.07, FRONT | TOP);
  k.box(c - hw, tr - 0.2, g, c + hw, tr - 0.08, g + 0.07, FRONT | BOT);
  for (const sg of [-1, 1]) k.box(c + sg * (hw - 0.14) - 0.05, y0, g, c + sg * (hw - 0.14) + 0.05, tr, g + 0.07, FRONT);
  if (kind !== 'lobby') k.box(c - hw, y0 + 1.0, g, c + hw, y0 + 1.14, g + 0.07, FRONT | TOP | BOT);
  k.use(S('bronze', '#b09060', { rough: 0.35, glow: 0.05, glowColor: WARM }));
  for (const sg of [-1, 1]) k.box(c + sg * 0.17 - 0.02, y0 + 0.9, g + 0.07, c + sg * 0.17 + 0.02, y0 + 1.5, g + 0.14);
  if (kind !== 'lobby') {
    k.use(STONE);
    k.box(c - hw - 0.3, SKIRT, w, c + hw + 0.3, 0.15, w + 0.8, FRONT | LEFT | RIGHT | TOP);
    k.box(c - hw - 0.1, 0.15, w, c + hw + 0.1, y0, w + 0.5, FRONT | LEFT | RIGHT | TOP);
    if (!corner) {
      k.use(hot(0.15));
      for (const sg of [-1, 1]) { const x = c + sg * (hw + 0.1); k.box(x - 0.1, y0, w, x + 0.1, y1, w + 0.1, FRONT | LEFT | RIGHT); }
      k.mould(c - hw - 0.3, c + hw + 0.3, [[w, y1], [w + 0.16, y1], [w + 0.2, y1 + 0.08], [w + 0.2, y1 + 0.18], [w + 0.25, y1 + 0.24], [w, y1 + 0.3]]);
    }
    k.use(S('steel-dark', '#2c2e30', { rough: 0.5 })); k.rect(c + hw + 0.45, 1.0, c + hw + 0.7, 1.3, w + 0.02);
  }
  k.light(c, 2.6, w + 1.2, '#ffe6cc', 0.4, 6, { live: true });
}

// ---------- piers ----------

function pier(k: Pen, a: number, b: number, washed: boolean, double = false, left = true, right = true) {
  const top = BASE + PH;
  const front = washed ? lit('pierlit', L.wash, WHITE, { glowColor: '#ffe4c8' }) : lit('pier');
  const sd = washed ? lit('sidelit', L.wash, WHITE, { glowColor: '#ffe4c8' }) : lit('side');
  const sideFace = (s: number, dir: 1 | -1) => {
    k.use(sd);
    if (dir > 0) patch(k, [s, BASE, 0], [s, BASE, WALL], [s, top, WALL], [s, top, 0], [1, 0, 0, 1]);
    else patch(k, [s, BASE, WALL], [s, BASE, 0], [s, top, 0], [s, top, WALL], [0, 0, 1, 1]);
    k.use(TRIM);
    k.side(s, SKIRT, BASE, WALL, 0, dir); k.side(s, top, CORNICE, WALL, 0, dir);
  };
  if (left) sideFace(a, -1);
  if (right) sideFace(b, 1);
  k.use(TRIM); k.rect(a, SKIRT, b, BASE, 0); k.rect(a, top, b, CORNICE, 0);
  k.use(front); k.rect(a, BASE, b, top, 0);
  if (k.lod) return;
  k.use(TRIM); k.box(a - 0.06, SKIRT, -0.05, b + 0.06, 0.85, 0.1, FRONT | LEFT | RIGHT | TOP);
  if (washed) {
    k.use(IRON); k.box((a + b) / 2 - 0.2, 0.85, 0.1, (a + b) / 2 + 0.2, 1.0, 0.4, FRONT | LEFT | RIGHT);
    k.use(LAMP); k.flat((a + b) / 2 - 0.17, (a + b) / 2 + 0.17, 0.13, 0.37, 1.0);
  }
  if (double) {
    // paired piers share a downpipe in the slot between them
    const c = (a + b) / 2;
    k.use(washed ? hot(0.5, { tint: '#c8cacc', wash: [k.g + 1.5, 6.5] }) : plain('#c4c6c8', L.peak * FLOOR * 0.6)); k.rect(c - 0.12, 0.9, c + 0.12, top - 1.1, 0.01);
    k.use(washed ? hot(0.9 * L.wash, { wash: [k.g + 1.5, 6.5] }) : PIPE);
    k.cyl(c, 0.1, 0.07, 0, top - 0.2, 8, 0.07, false);
  }
  // capital
  const cap = washed ? hot(0.4 * L.wash) : TRIM;
  const y = top - 1.1;
  k.use(cap);
  k.box(a - 0.08, y, WALL, b + 0.08, y + 0.14, 0.1);
  k.box(a - 0.14, y + 0.14, WALL, b + 0.14, y + 0.3, 0.16);
  // bracket carrying the cornice over each pier
  k.box((a + b) / 2 - 0.16, CORNICE - 0.75, 0, (a + b) / 2 + 0.16, CORNICE - 0.3, 0.22, FRONT | LEFT | RIGHT | BOT);
  k.box((a + b) / 2 - 0.2, CORNICE - 0.4, 0, (a + b) / 2 + 0.2, CORNICE - 0.12, 0.38, FRONT | LEFT | RIGHT | BOT);
  k.use(tile('capital', washed ? 3 * L.wash : 1, WHITE, washed ? { glowColor: HOT } : {})); k.rect(a, y + 0.3, b, top, 0.02);
}

// ---------- bays ----------

const hole = (c: number, y: number, W = WW, H = WH, s = WS) => [c - W / 2, y + s, c + W / 2, y + s + H];

function cell(k: Pen, surf: HeroSurface, a: number, y: number, b: number, h: number, o: number[], w: number) {
  k.use(surf); k.cell(a, y, b, y + h, k.lod ? null : o, w, 1.6);
}

function bay(k: Pen, a: number, b: number, i: number, seed: number) {
  const c = (a + b) / 2, t = tone(i >> 1), v = Math.floor(hash(seed, i, 3) * 3);
  // the uplights along one stretch near the corner were off in the night photographs
  const off = BAY === 24 || BAY === 25;
  for (let f = 0; f < 3; f++) {
    const y = F[f], o = hole(c, y);
    cell(k, lit(f === 0 ? (off ? 'lowoff' : `low${v}`) : f === 1 ? (off ? 'midoff' : `mid${v % 2}`) : `head${v % 2}`, 1, t), a, y, b, BH, o, WALL);
    const R = room(seed, f, i);
    win(k, o[0], o[1], WALL, R, shuttersFor(R), 3, WW, WH, CASE, f === 0 && !off);
  }
  if (!k.lod && !off) {
    const m = (FX / BW) * (b - a);
    k.place(fixture(k), a + m, BASE + FY, WALL); k.place(fixture(k), b - m, BASE + FY, WALL);
  }
}

function stair(k: Pen, a: number, b: number, i: number, seed: number, hasDoor: boolean) {
  const c = (a + b) / 2, w = WALL + 0.1;
  for (let f = 0; f < 3; f++) {
    const y = F[f];
    if (f === 0 && hasDoor) {
      cell(k, lit('st_door', L.wash), a, y, b, BH, [c - DW / 2, y, c + DW / 2, y + DH], w);
      door(k, c, w, 'door');
      if (!k.lod) { const m = (0.3 / SW) * (b - a); k.place(fixture(k), a + m, BASE + 0.7, w); k.place(fixture(k), b - m, BASE + 0.7, w); }
      continue;
    }
    const o = hole(c, y, S4);
    cell(k, lit(f === 0 ? 'st_low' : `${hasDoor ? 'st' : 'sw'}_${f === 1 ? 'mid' : 'head'}`, hasDoor ? L.wash : 1), a, y, b, BH, o, w);
    win(k, o[0], o[1], w, room(seed, f, i), 'none', 4, S4, WH, CASE, f === 0);
  }
  if (!k.lod) {
    // moulded frame around the two upper windows
    k.use(hasDoor ? hot(0.12 * L.wash) : TRIM);
    const x0 = a + 0.08, x1 = b - 0.08, y0 = F[1] + 0.05, y1 = CORNICE - 0.55;
    k.border(x0 + 0.1, y0 + 0.1, x1 - 0.1, y1 - 0.1, 0.1, w, w + 0.07);
    k.mould(x0, x1, [[w, F[2] + 0.1], [w + 0.12, F[2] + 0.14], [w + 0.12, F[2] + 0.26], [w, F[2] + 0.3]]);
  }
  if (!k.lod && !hasDoor) { const m = (0.18 / SW) * (b - a); k.place(fixture(k), a + m, BASE + FY, w); k.place(fixture(k), b - m, BASE + FY, w); }
  k.use(TRIM); k.side(a, BASE, CORNICE, WALL, w, -1); k.side(b, BASE, CORNICE, WALL, w, 1);
}

/** Main entrance: two doorways under a thin canopy hung on tie rods, with the name standing on its edge. */
function entry(k: Pen, a: number, b: number, i: number, seed: number) {
  const mid = (a + b) / 2, half = 0.95, w = WALL;
  [a, mid + half].forEach((s0, j) => {
    const s1 = j ? b : mid - half, c = (s0 + s1) / 2;
    for (let f = 0; f < 3; f++) {
      const y = F[f];
      if (f === 0) { cell(k, lit('en_door', L.wash), s0, y, s1, BH, [c - DW / 2, y, c + DW / 2, y + LH], w); door(k, c, w, 'lobby'); continue; }
      const o = hole(c, y, S4);
      cell(k, lit(f === 1 ? 'en_mid' : 'en_head', L.wash), s0, y, s1, BH, o, w);
      win(k, o[0], o[1], w, room(seed, f, i + j), 'none', 4, S4);
    }
  });
  // rusticated centre pier
  k.use(lit('pierlit', 0.6 * L.wash, WHITE, { glowColor: '#ffe4c8' })); k.box(mid - half, SKIRT, w, mid + half, CORNICE, w + 0.2, FRONT);
  k.use(hot(0.2 * L.wash, { wash: [k.g + 2, 6] }));
  k.side(mid - half, BASE, CORNICE, w, w + 0.2, -1); k.side(mid + half, BASE, CORNICE, w, w + 0.2, 1);
  if (!k.lod) { k.use(S('bronze', '#9a8058', { rough: 0.4 })); k.rect(mid - 0.4, 1.6, mid + 0.4, 2.1, w + 0.22); }
  // steps and canopy
  k.use(STONE);
  k.box(a - 0.2, SKIRT, w, b + 0.2, 0.15, 1.8, FRONT | LEFT | RIGHT | TOP);
  k.box(a, 0.15, w, b, BASE - 0.2, 1.4, FRONT | LEFT | RIGHT | TOP);
  const c0 = mid - 4.2, c1 = mid + 4.2, cy = BASE + BH - 0.05, out = 1.4;
  k.use(S('aluminium', '#55585c', { rough: 0.45, metal: 0.5, glow: 0.03, glowColor: WARM })); k.box(c0, cy, w, c1, cy + 0.2, out, FRONT | LEFT | RIGHT | TOP);
  k.use(lit('canopy', 1.1 * L.wash, '#d0ccc6')); k.flat(c0, c1, w, out, cy, true);
  // freestanding letters on a slim rail, each word at its own proportions
  const sh = 0.32, gap = 0.22, words = ['MAXWELL', 'CHAMBERS', 'SUITES'].map((t) => [t, sh * estimateAspect(t, undefined, 'bold')] as const);
  const total = words.reduce((s, [, wd]) => s + wd, 0) + gap * 2;
  let x = mid - total / 2;
  k.box(x, cy + 0.2, out - 0.14, x + total, cy + 0.24, out - 0.08, FRONT | TOP);
  for (const [text, wd] of words) {
    k.m.sign(k.f, x, k.g + cy + 0.24, x + wd, k.g + cy + 0.24 + sh, out - 0.08, { text, color: '#e8dcc4', glow: +(L.door * 1.0).toFixed(2), font: 'sans', weight: 600 });
    x += wd + gap;
  }
  if (k.lod) return;
  k.use(S('steel-brushed', '#b8b8b4', { rough: 0.4 }));
  for (const x of [c0 + 0.4, c1 - 0.4]) k.tube([x, cy + 0.2, out - 0.15], [x, cy + 2.6, w], 0.03, 6);
  k.light(mid, 3.2, 1.8, '#ffe6cc', 0.6, 9, { live: true });
}

// ---------- crown ----------

function topBay(k: Pen, a: number, b: number, i: number, seed: number) {
  const c = (a + b) / 2, o = hole(c, TOPF, WW, TWH, TWS);
  const on = SEEN_WASH.has(BAY) || SEEN_WASH.has(BAY - 1) && SEEN_WASH.has(BAY + 1);
  const kk = +(L.crown * (on ? 0.95 + 0.2 * hash(seed, i >> 1, 9) : 0.8)).toFixed(2);
  cell(k, lit(on ? `top${i % 2}` : 'topdim', kk), a, TOPF, b, TH, o, BACK);
  win(k, o[0], o[1], BACK, room(seed, 3, i), hash(seed, i, 4) < 0.7 ? 'open' : 'none', 3, WW, TWH, 1.25);
  // eave soffit over this bay
  k.use(lit('soffit', on ? kk : 0.6, WHITE, { sculpt: { tile: 'soffit', repeat: false }, bounce: 0.5 }));
  k.m.quad(k.p(a, EAVE, BACK), k.p(b, EAVE, BACK), k.p(b, EAVE, BACK + OVER), k.p(a, EAVE, BACK + OVER));
  if (!k.lod) {
    k.use(hot((on ? 0.9 : 0.35) * kk, { wash: [k.g + TOPF, 4] }));
    k.box(a, TOPF, BACK, a + 0.5, EAVE, BACK + 0.2, RIGHT);
    k.box(b - 0.5, TOPF, BACK, b, EAVE, BACK + 0.2, LEFT);
    k.use(lit(on ? 'top0' : 'topdim', kk));
    patch(k, [a, TOPF, BACK + 0.2], [a + 0.5, TOPF, BACK + 0.2], [a + 0.5, EAVE, BACK + 0.2], [a, EAVE, BACK + 0.2], [0, 0, 0.1, 1]);
    patch(k, [b - 0.5, TOPF, BACK + 0.2], [b, TOPF, BACK + 0.2], [b, EAVE, BACK + 0.2], [b - 0.5, EAVE, BACK + 0.2], [0.9, 0, 1, 1]);
  }
}

/** Stepped attic rising through the eaves over each pavilion. */
function gable(k: Pen, a: number, b: number, i: number, seed: number) {
  const w = -0.5, c = (a + b) / 2, H = 3.9, y = TOPF, o = hole(c, y, S4, TWH, 0.65);
  const surf = lit('gable', L.crown, '#e2e4e8');
  cell(k, surf, a, y, b, H, o, w);
  win(k, o[0], o[1], w, room(seed, 3, i), 'none', 4, S4, TWH, 1.25);
  const sideS = hot(0.6 * L.crown, { tint: '#e0ded8', wash: [k.g + y, 4] });
  k.use(sideS);
  k.box(a, y, BACK - 3, b, y + H, w, LEFT | RIGHT | TOP);
  const inset1 = (b - a) * 0.18;
  k.box(a + inset1, y + H, BACK - 2.5, b - inset1, y + H + 0.9, w - 0.1);
  if (!k.lod) {
    k.box(a - 0.1, y + H - 0.15, w - 0.3, b + 0.1, y + H, w + 0.12);
    k.use(plain('#5e5a54', 0.01)); k.box(a, y - 0.1, w, b, y + 0.25, 0.25, FRONT | TOP);
    // brackets either side of the attic window
    k.use(hot(0.7 * L.crown));
    for (const sg of [-1, 1]) { const x = c + sg * (S4 / 2 + 0.5); k.box(x - 0.15, y + 0.5, w, x + 0.15, y + 2.1, w + 0.3); }
  }
  k.use(SOFFIT); k.flat(a, b, BACK, BACK + OVER, EAVE, true);
}

// ---------- the Maxwell Road front ----------

type El = { t: 'end' | 'bay' | 'stair' | 'stairw' | 'entry' | 'pier' | 'pier2'; w: number; washed?: boolean };

/** Order of elements from the Peck Seah Street corner. The front is symmetric about the entrance: corner block, stair bay,
 * three bays, stair bay, four bays, stair door, four bays. */
function layout(len: number): El[] {
  const out: El[] = [];
  const P = (double = false, washed = false) => out.push({ t: double ? 'pier2' : 'pier', w: double ? PW2 : PW, washed });
  const run = (n: number) => { for (let i = 0; i < n; i++) { out.push({ t: 'bay', w: BW }); if (i < n - 1) P(); } };
  const pav = (t: El['t'], washed = true) => { P(true); out.push({ t, w: t === 'entry' ? 2 * EW + 1.9 : SW }); P(true, washed); };
  out.push({ t: 'end', w: CW });
  pav('stairw', false); run(3); pav('stairw', false); run(4); pav('stair'); run(4); pav('entry', false); run(4); pav('stair'); run(4); pav('stairw', false); run(3); pav('stairw', false);
  out.push({ t: 'end', w: CW });
  const fixed = out.filter((e) => e.t !== 'bay').reduce((s, e) => s + e.w, 0), nb = out.filter((e) => e.t === 'bay').length;
  for (const e of out) if (e.t === 'bay') e.w = (len - fixed) / nb;
  return out;
}

function endBlock(k: Pen, a: number, b: number, i: number, seed: number, hasDoor: boolean) {
  const c = (a + b) / 2;
  k.use(RUST); k.rect(a, SKIRT, b, BASE, 0);
  for (let f = 0; f < 3; f++) {
    const y = F[f];
    if (f === 0 && hasDoor) {
      cell(k, lit('enddoor'), a, y, b, BH, [c - 0.8, y, c + 0.8, y + 2.8], 0);
      door(k, c, 0, 'corner');
      continue;
    }
    const o = hole(c, y, CWW);
    cell(k, lit(['endlow', 'endmid', 'endup'][f]), a, y, b, BH, o, 0);
    win(k, o[0], o[1], 0, room(seed, f, i), 'open', 3, CWW, WH, CASE, f === 0);
  }
  if (!k.lod) for (const sg of [-1, 1]) k.place(fixture(k), c + sg * (hasDoor ? 1.55 : CWW / 2 + 0.6), BASE + (hasDoor ? 0.6 : FY), 0);
}

export function frontage(k: Pen) {
  const len = k.w, seed = 1;
  if (k.lod === 2) return far(k, len);
  k.use(PLINTH); k.rect(0, SKIRT, len, BASE, WALL + 0.1);
  k.use(TRIM); k.flat(0, len, WALL, WALL + 0.1, BASE);
  // s runs from the far end back toward the corner
  let s = len, i = 0;
  BAY = 32;
  const els = layout(len);
  els.forEach((e, j) => {
    const b = s, a = s - e.w; s = a;
    const prev = els[j - 1], next = els[j + 1];
    if (e.t !== 'pier' && e.t !== 'pier2') BAY -= e.t === 'entry' ? 2 : 1;
    switch (e.t) {
      case 'end': endBlock(k, a, b, i, seed, j === 0); topBay(k, a, b, i, seed); break;
      case 'bay': bay(k, a, b, i, seed); break;
      case 'stair': case 'stairw': stair(k, a, b, i, seed, e.t === 'stair'); break;
      case 'entry': entry(k, a, b, i, seed); break;
      case 'pier': case 'pier2': pier(k, a, b, !!e.washed, e.t === 'pier2', next?.t !== 'end', prev?.t !== 'end'); break;
      default: { const never: never = e.t; throw new Error(never); }
    }
    // crown over this element and half of each neighbouring pier
    if (e.t !== 'pier' && e.t !== 'pier2' && e.t !== 'end') {
      const ta = a - (next?.t === 'end' ? 0 : (next?.w ?? 0) / 2), tb = b + (prev?.w ?? 0) / 2;
      if (e.t === 'bay') topBay(k, ta, tb, i, seed);
      else if (e.t === 'entry') { const m = (ta + tb) / 2; gable(k, ta, m, i, seed); gable(k, m, tb, i + 1, seed); }
      else gable(k, ta, tb, i, seed);
    }
    if (e.t === 'end') {
      const ext = j === 0 ? [a - (next?.w ?? 0) / 2, a] : [b, b + (prev?.w ?? 0) / 2];
      k.use(hot(0.7 * L.crown)); k.rect(ext[0], TOPF, ext[1], EAVE, BACK);
      k.flat(ext[0], ext[1], BACK, BACK + OVER, EAVE, true);
    }
    // underside of the cornice over each bay
    if (!k.lod && e.t !== 'pier' && e.t !== 'pier2' && e.t !== 'end') {
      k.use(lit('cornice', e.t === 'bay' ? 1 : 2.2 * L.wash, WHITE, { sculpt: { tile: 'cornice', repeat: false }, bounce: 0.5 }));
      k.flat(a, b, WALL, 0.0, CORNICE - 0.52, true);
    }
    i++;
  });
}

// ---------- other elevations ----------

/** Rusticated end wall with narrow single-light windows, as on Peck Seah Street. */
export function endWall(k: Pen, n: number, seed: number, rich: boolean) {
  const len = k.w, p = len / n;
  if (k.lod === 2) return far(k, len);
  k.use(PLINTH); k.rect(0, SKIRT, len, BASE, 0);
  const holes: number[][] = [];
  for (let i = 0; i < n; i++) for (let f = 0; f < 3; f++) holes.push(hole((i + 0.5) * p, F[f], 0.9, WH, WS));
  k.use(RUST); k.wall(0, BASE, len, CORNICE, k.lod ? [] : holes, 0);
  const small = (o: number[], R: Room, w: number) => {
    const g = k.lod ? w + 0.03 : w - 0.25;
    if (!k.lod) { k.use(REVEAL); k.reveal(o[0], o[1], o[2], o[3], g, w); }
    k.use(R.state === 'full' ? art('w1lit', R.level, R.hue) : art(hash(R.seed, 3) < 0.5 ? 'w1' : 'w1a', L.dark, COOL)); k.rect(o[0], o[1], o[2], o[3], g);
  };
  holes.forEach((o, j) => {
    const R = room(seed, j % 3, Math.floor(j / 3));
    small(o, R, 0);
    if (!k.lod && rich) {
      k.place(sill(k, 0.9), o[0], o[1], 0);
    }
  });
  if (rich && n >= 3) { k.use(tile('name')); k.rect(len / 2 - 2, F[1] + 0.1, len / 2 + 2, F[1] + 0.6, 0.02); }
  const th: number[][] = [];
  for (let i = 0; i < n; i++) th.push(hole((i + 0.5) * p, TOPF, 0.9, TWH, TWS));
  k.use(tile('rust', rich ? 3 * L.crown : 1, WHITE, rich ? { wash: [k.g + TOPF, 5], glowColor: '#ffe8d0' } : {})); k.wall(0, TOPF - 0.1, len, EAVE, k.lod ? [] : th, BACK);
  th.forEach((o, j) => small(o, room(seed, 3, j), BACK));
}

/** Rear elevation, out of sight of the route. */
export function rear(k: Pen) {
  const len = k.w, n = Math.max(1, Math.round(len / 4.6)), p = len / n;
  if (k.lod) return far(k, len);
  k.use(PLASTER); k.rect(0, SKIRT, len, CORNICE, WALL); k.rect(0, TOPF - 0.1, len, EAVE, BACK);
  k.use(art('wshut', L.dark, COOL));
  for (let i = 0; i < n; i++) {
    const c = (i + 0.5) * p;
    for (let f = 0; f < 3; f++) k.rect(c - WW / 2, F[f] + WS, c + WW / 2, F[f] + WS + WH, WALL + 0.03);
    k.rect(c - WW / 2, TOPF + TWS, c + WW / 2, TOPF + TWS + TWH, BACK + 0.03);
  }
}

function far(k: Pen, len: number) {
  const n = Math.max(1, Math.round(len / 4.6));
  k.use(FAR); k.rect(0, SKIRT, len, BASE, 0);
  k.pane(0, BASE, len, CORNICE, 0, { room: 'office', lit: 0.8, tint: '#3c4044', cell: [len / n, BH], litShare: 0.3, frame: [0.57, 0.38], frameColor: '#d0d2d2', bars: [3, 2] });
  k.pane(0, CORNICE + 0.5, len, EAVE, BACK, { room: 'office', lit: 0.8, tint: '#3c4044', cell: [len / n, EAVE - CORNICE - 0.5], litShare: 0.3, frame: [0.57, 0.4], frameColor: '#d8ccb8' });
}

/** Cornice, parapet and eaves swept around the whole ring. */
export function bands(k: Pen, ring: Vec2[], front: number, rich: (i: number) => boolean) {
  const y = CORNICE, out = BACK + OVER;
  const sweep = (prof: Vec2[], surf: (i: number) => HeroSurface | null) => {
    const R = prof.map(([d]) => inset(ring, -d));
    for (let i = 0; i < ring.length; i++) {
      const sf = surf(i); if (!sf) continue;
      const j = (i + 1) % ring.length;
      let v = 0;
      k.use(sf);
      for (let q = 0; q < prof.length - 1; q++) {
        const P = (r: number, e: number): Vec3 => [R[r][e][0], k.g + prof[r][1], R[r][e][1]];
        k.m.quad(P(q, i), P(q, j), P(q + 1, j), P(q + 1, i), [0, v]);
        v += Math.hypot(prof[q + 1][0] - prof[q][0], prof[q + 1][1] - prof[q][1]);
      }
    }
  };
  const fascia = k.lod === 2 ? FAR : hot(0.2 * L.crown);
  if (k.lod) {
    const t = k.lod === 2 ? FAR : TRIM;
    sweep([[WALL, y - 0.5], [0.55, y - 0.4], [0.6, y + 0.36], [BACK, y + 0.6]], () => t);
    sweep([[BACK, EAVE], [out, EAVE]], (i) => (i === front && k.lod === 1 ? null : fascia));
    sweep([[out, EAVE], [out, EAVE + 0.3]], () => fascia);
    return;
  }
  sweep([[WALL, y - 0.5], [0.1, y - 0.5], [0.15, y - 0.42], [0.15, y - 0.3], [0.28, y - 0.25], [0.4, y - 0.12], [0.55, y - 0.08]], () => SOFFIT);
  sweep([[0.55, y - 0.08], [0.57, y + 0.18], [0.65, y + 0.24], [0.67, y + 0.34], [0.62, y + 0.38], [0.3, y + 0.42]], () => TRIM);
  sweep([[0.3, y + 0.42], [0.3, y + 0.75], [0.35, y + 0.75], [0.35, y + 0.84], [0.05, y + 0.84]], () => TRIM);
  sweep([[0.05, y + 0.84], [0.05, y + 0.6], [BACK, y + 0.6]], () => hot(0.4 * L.crown));
  sweep([[BACK, EAVE], [out, EAVE]], (i) => (i === front ? null : rich(i) ? hot(0.45 * L.crown) : SOFFIT));
  sweep([[out, EAVE], [out, EAVE + 0.3]], () => fascia);
}
