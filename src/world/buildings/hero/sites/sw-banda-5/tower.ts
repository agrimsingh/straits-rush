// The eighteen residential floors: front stacks, recessed bays, lift core, end blocks and roof.
import type { HeroMesh, HeroWindow } from '../../api';
import { arc, art, BOT, FRONT, hash, lamp, LEFT, M, mod, paint, RIGHT, S, TOP } from './kit';
import type { HeroSurface, Pen } from './kit';
import { ALU, BACKF, BACKN, BASE, DARKF, DECK, FH, fl, GREEN, home, MAZE, MESH, NF, NOTCH, RAIL, RED, REDW, REVEAL, RISE, ROOF, STACKS, TRIM, VOID, wall, WALL, WALL2, WHITE, WIN0 } from './look';
import { KEY, tint } from './props';

const HEAD = paint(GREEN, { wear: 0.3, rough: 0.7 });
const HOOK = paint('#7a7c7e', { rough: 0.7 });
const LEAF = S('spandrel', '#3c4248', { rough: 0.25 });
const CLOTH = ['#c8c4bc', '#8a9aa8', '#a8706a', '#d8d4cc', '#6a7a6a', '#c8b088'];
const INNER = wall('#a4a7aa', { fill: 0.08, ao: 0.65 });
const SHADE = wall('#7c7e82', { fill: 0.04, ao: 0.5 });

/** Three-sided reveal; the sill is rarely seen from below. */
function rev(k: Pen, a: number, y0: number, b: number, y1: number, g: number, d = 0, sill = true) {
  k.side(a, y0, y1, g, d, 1); k.side(b, y0, y1, g, d, -1); k.flat(a, b, g, d, y1, true);
  if (sill) k.flat(a, b, g, d, y0);
}

/** Casement leaf swung out from a hinge. */
function leaf(k: Pen, x: number, y0: number, y1: number, w: number, ang: number, dir: 1 | -1, d = -0.1) {
  const ex = x + dir * Math.cos(ang) * w, ed = d + Math.sin(ang) * w;
  k.use(LEAF);
  for (const f of [1, -1]) k.q([x, y0, d], [ex, y0, ed], [ex, y1, ed], [x, y1, d], [f, 0, 0.3]);
  k.use(ALU); k.q([ex, y0, ed], [ex - dir * 0.05 * Math.cos(ang), y0, ed - 0.05 * Math.sin(ang) + 0.01], [ex - dir * 0.05 * Math.cos(ang), y1, ed - 0.05 * Math.sin(ang) + 0.01], [ex, y1, ed], [0, 0, 1]);
}

function ac(k: Pen, x: number, y: number, d = 0) {
  k.place(mod(k.m, 'acf', (q) => {
    q.use(M.ac); q.box(-0.4, 0, 0.05, 0.4, 0.55, 0.35);
    q.use(S('paint', '#44464a', { rough: 0.8 })); q.rect(-0.32, 0.08, 0.1, 0.47, 0.36);
    q.use(M.iron); q.box(-0.3, -0.05, 0, 0.3, 0, 0.3, FRONT | BOT);
  }), x, y, d);
}

/** Washing hung on a short pole. */
function wash(k: Pen, x: number, y: number, v: number) {
  k.place(mod(k.m, `wash${v % 4}`, (q) => {
    q.use(HOOK); q.box(-0.02, 0, 0, 0.02, 0.04, 1.5, LEFT | RIGHT | BOT);
    for (let i = 0; i < 3; i++) {
      q.use(S('fabric', CLOTH[(v * 2 + i) % CLOTH.length], { rough: 0.95, wear: 0.1, fill: 0.15 }));
      const z = 0.35 + i * 0.4, l = 0.45 + hash(v, i) * 0.35;
      q.side(0.01, -l, 0, z, z + 0.34, 1); q.side(-0.01, -l, 0, z, z + 0.34, -1);
    }
  }), x, y, 0);
}

// ---------- front stacks ----------
const SW = 7.4;
/** One floor of a front stack: vent, window, blind panel, window, vent. */
function stackCell(m: HeroMesh, v: number) {
  return mod(m, `stack${v}`, (k) => {
    const top = 2.45, sill = 1.15;
    const V1 = [0.5, 2.05, 1.75, top], W1 = [2.15, sill, 3.1, top], B = [3.35, sill, 4.05, top], W2 = [4.3, sill, 5.25, top], V2 = [5.65, 2.05, 6.9, top];
    k.use(WALL); k.wall(0, 0, SW, FH, [V1, W1, B, W2, V2]);
    k.use(REVEAL);
    for (const o of [V1, V2]) rev(k, o[0], o[1], o[2], o[3], -0.15, 0, false);
    for (const o of [W1, W2]) rev(k, o[0], o[1], o[2], o[3], -0.2);
    rev(k, B[0], B[1], B[2], B[3], -0.12);
    k.use(WALL2); k.rect(B[0], B[1], B[2], B[3], -0.12);
    k.use(art('louvre', { tint: '#44464a' }));
    for (const o of [V1, V2]) k.rect(o[0], o[1], o[2], o[3], -0.15);
    [W1, W2].forEach((o, i) => {
      const [a, y0, b, y1] = o, c = (a + b) / 2;
      k.pane(a, y0, b, y1, -0.2, WIN0);
      k.use(ALU); k.box(c - 0.035, y0, -0.2, c + 0.035, y1, -0.14, FRONT | LEFT | RIGHT); k.rect(a, y1 - 0.4, b, y1 - 0.33, -0.15);
      k.rect(a, y0, a + 0.06, y1, -0.15); k.rect(b - 0.06, y0, b, y1, -0.15);
      // laundry bracket under the sill
      k.use(TRIM); k.box(a - 0.08, y0 - 0.3, 0, b + 0.08, y0, 0.14);
      k.use(HOOK); for (let j = 0; j < 3; j++) { const x = c - 0.25 + j * 0.25; k.box(x - 0.025, y0 - 0.2, 0.14, x + 0.025, y0 - 0.1, 0.24, FRONT | BOT); }
      if ((v === 1 && i === 0) || v === 3) leaf(k, a, y0, y1, 0.46, 1.2, 1);
      if ((v === 2 && i === 1) || v === 3) leaf(k, b, y0, y1, 0.46, 1.0, -1);
    });
    k.use(HEAD);
    // one green lintel over each half of the stack
    k.box(V1[0] - 0.05, top, 0, W1[2] + 0.05, top + 0.12, 0.14, FRONT | BOT | LEFT | RIGHT); k.box(W2[0] - 0.05, top, 0, V2[2] + 0.05, top + 0.12, 0.14, FRONT | BOT | LEFT | RIGHT);
  });
}

/** Wide window in the side of a stack. */
function cheekCell(m: HeroMesh, len: number, near: boolean) {
  return mod(m, `cheek${len}${near}`, (k) => {
    const o = [0.75, 1.1, len - 0.45, 2.4];
    k.use(WALL); k.wall(0, 0, len, FH, [o]);
    k.use(REVEAL); rev(k, o[0], o[1], o[2], o[3], -0.25, 0, false);
    k.pane(o[0], o[1], o[2], o[3], -0.25, { ...WIN0, bars: [3, 1], frameColor: '#8a8c8c', grade: { gain: 0.6, bar: 0.06, recess: [0.25, 0.3] } });
    if (near) {
      k.use(TRIM); k.box(o[0] - 0.1, o[3], 0, o[2] + 0.1, o[3] + 0.12, 0.2, FRONT | BOT | LEFT | RIGHT); k.box(o[0] - 0.05, o[1] - 0.1, 0, o[2] + 0.05, o[1], 0.1, FRONT | BOT);
      k.use(DARKF); k.rect(o[0], o[3] - 0.4, o[2], o[3] - 0.33, -0.2);
    }
  });
}

/** Projecting box frame around a window in the recessed bays. */
function boxWin(k: Pen, a: number, b: number, surf: HeroSurface = KEY) {
  const y0 = 1.0, y1 = 2.4, t = 0.14, e = 0.4;
  k.use(surf);
  k.box(a - t, y1, 0, b + t, y1 + t, e); k.box(a - t, y0 - t, 0, b + t, y0, e);
  k.box(a - t, y0, 0, a, y1, e, FRONT | LEFT | RIGHT); k.box(b, y0, 0, b + t, y1, e, FRONT | LEFT | RIGHT);
  rev(k, a, y0, b, y1, -0.2, 0, false);
  k.pane(a, y0, b, y1, -0.2, WIN0);
  k.use(DARKF); k.box((a + b) / 2 - 0.035, y0, -0.2, (a + b) / 2 + 0.035, y1, -0.15, FRONT | LEFT | RIGHT); k.rect(a, y1 - 0.42, b, y1 - 0.35, -0.16);
}
const NW = 5.0;
function notchCell(m: HeroMesh) {
  return mod(m, 'notch', (k) => {
    const A = [0.75, 1.0, 2.05, 2.4], B = [2.95, 1.0, 4.25, 2.4];
    k.use(WALL2); k.wall(0, 0, NW, FH, [A, B]);
    boxWin(k, A[0], A[2], KEY); boxWin(k, B[0], B[2], { ...KEY, tint: '#00ff00' });
  });
}
function oneCell(m: HeroMesh, w: number) {
  return mod(m, `one${w}`, (k) => {
    const a = w / 2 - 0.65, b = w / 2 + 0.65;
    k.use(WALL2); k.wall(0, 0, w, FH, [[a, 1.0, b, 2.4]]);
    boxWin(k, a, b);
  });
}

const frameCol = (red: boolean) => (red ? REDW : TRIM);
const wins = (seed: number, share?: number) => (_w: HeroWindow, i: number) => home(seed * 7 + i, share);

/** Distant stand-in for a column of windows. */
function strip(k: Pen, a: number, b: number, seed: number, o: Partial<HeroWindow> = {}, d = 0, n = NF, h0 = BASE) {
  k.pane(a, h0, b, h0 + n * FH, d, { room: 'home', lit: 0.6, litShare: 0.15, kelvin: 4000, cell: [b - a, FH], frame: [0.1, 0.5], frameColor: WHITE, tint: '#6e747c', seed, ...o });
}
/** Wall with distant window columns [a, b, colour]. At LOD1 they lie over one plaster face, because narrow plaster strips streak. */
function farWall(k: Pen, w: number, cols: [number, number, string?][], seed: number, surf = WALL, lift = 0) {
  const look = (c?: string): Partial<HeroWindow> => (c ? { frameColor: c, frame: [0.25, 0.45] } : {});
  k.use(surf);
  if (k.lod === 2) {
    let x = 0;
    cols.forEach(([a, b, c], i) => { k.use(surf); k.rect(x, BASE, a, ROOF); strip(k, a, b, seed + i, look(c)); x = b; });
    k.use(surf); k.rect(x, BASE, w, ROOF);
    return;
  }
  k.rect(0, BASE, w, ROOF);
  cols.forEach(([a, b, c], i) => strip(k, a, b, seed + i, look(c), 0.08, NF - lift, fl(lift)));
}

function stack(R: Pen, i: number) {
  const [s0, s1] = STACKS[i], w = s1 - s0, k = R.sub(s0, 0, s1, 0), sx = w / SW;
  // cheeks: the northeast one faces oncoming traffic
  const NE = R.sub(s1, 0, s1, NOTCH), SWc = R.sub(s0, NOTCH, s0, 0);
  k.use(WALL); k.box(0, ROOF, NOTCH, w, ROOF + RISE, 0, 15);
  k.use(TRIM); k.box(-0.15, ROOF + RISE - 0.1, NOTCH, w + 0.15, ROOF + RISE + 0.15, 0.3, 61);
  k.use(DECK); if (k.lod < 2) k.flat(0.2, w - 0.2, NOTCH, -0.2, ROOF + RISE + 0.17);
  if (k.lod) {
    if (k.lod === 1) farWall(k, w, [[0.6 * sx, 1.7 * sx], [2.15 * sx, 3.1 * sx], [4.3 * sx, 5.25 * sx], [5.7 * sx, 6.8 * sx]].map(([a, b]) => [a, b] as [number, number]), i * 10, WALL, 1);
    else farWall(k, w, [[1.6 * sx, 5.8 * sx]], i);
    for (const C of [NE, SWc]) { if (k.lod === 1) farWall(C, 3.2, [[0.7, 2.7]], i * 3 + 50); else { C.use(WALL); C.rect(0, BASE, 3.2, ROOF); } }
    return;
  }
  for (let f = 0; f < NF; f++) {
    const r = hash(i, f, 11), v = r < 0.6 ? 0 : r < 0.78 ? 1 : r < 0.94 ? 2 : 3, seed = 100 + i * 40 + f;
    k.place(stackCell(k.m, v), 0, fl(f), 0, { scale: [sx, 1, 1], win: wins(seed, 0.12) });
    if (hash(i, f, 12) < 0.1) wash(k, (hash(i, f, 13) < 0.5 ? 2.6 : 4.8) * sx, fl(f) + 1.05, f);
    NE.place(cheekCell(k.m, 3.2, true), 0, fl(f), 0, { win: wins(seed + 500) });
    SWc.place(cheekCell(k.m, 3.2, false), 0, fl(f), 0, { win: wins(seed + 900) });
  }
  // downpipe on the corner
  if (i % 2 === 0) { k.use(paint('#c8c8c4', { wear: 0.4 })); k.box(w - 0.3, BASE, 0, w - 0.18, ROOF, 0.12, FRONT | LEFT | RIGHT); }
  k.use(TRIM); k.box(w * 0.4, ROOF + RISE + 0.15, -2.2, w * 0.6, ROOF + RISE + 0.7, -1.2, 31);
}

function notch(R: Pen, i: number) {
  const a = STACKS[i][1], b = STACKS[i + 1][0], w = b - a, k = R.sub(a, NOTCH, b, NOTCH);
  if (k.lod) {
    if (k.lod === 1) farWall(k, w, [[w * 0.12, w * 0.44, '#b08a88'], [w * 0.56, w * 0.88, '#b08a88']], 200 + i * 4, WALL2);
    else farWall(k, w, [[w * 0.15, w * 0.85, '#b8a09e']], 200 + i, WALL2);
    return;
  }
  for (let f = 0; f < NF; f++) {
    const red = (f + i) % 2 === 0;
    k.place(notchCell(k.m), 0, fl(f), 0, { scale: [w / NW, 1, 1], win: wins(2000 + i * 40 + f, 0.2), surf: tint(frameCol(red), frameCol(!red)) });
    if (hash(i, f, 21) < 0.1) ac(k, w * (red ? 0.28 : 0.72), fl(f) + 0.95, 0.3);
  }
}

function single(k: Pen, seed: number, from = 0, allRed = false) {
  if (k.lod) { farWall(k, k.w, [[k.w / 2 - 0.8, k.w / 2 + 0.8, allRed ? RED : '#b08a88']], seed, WALL2); return; }
  for (let f = from; f < NF; f++) k.place(oneCell(k.m, +k.w.toFixed(2)), 0, fl(f), 0, { win: wins(seed + f, 0.2), surf: tint(frameCol(allRed || f % 2 === 1)) });
}

// ---------- lift core ----------
function balcony(m: HeroMesh, w: number, out: number, flagged: boolean) {
  return mod(m, `balc${w}`, (k) => {
    const g = -1.5, y1 = 2.45, a = flagged ? 0.15 : 0.45, b = w - a;
    k.use(WALL); k.wall(0, 0, w, FH, [[a, 0.15, b, y1]]);
    k.use(SHADE); rev(k, a, 0.15, b, y1, g); k.rect(a, 0.15, b, y1, g);
    k.use(VOID); k.rect(a + 0.3, 0.15, a + 1.2, 2.2, g + 0.02);
    k.use(TRIM); k.box(a - 0.15, -0.12, 0, b + 0.15, 0.15, out);
    k.use(RAIL); k.box(a, 1.15, out - 0.15, b, 1.23, out - 0.08, FRONT | TOP | BOT);
    for (const x of flagged ? [a, b - 0.08] : [a, (a + b) / 2 - 0.04, b - 0.08]) k.box(x, 0.15, out - 0.15, x + 0.08, 1.15, out - 0.08, FRONT | LEFT | RIGHT);
    // fine bars would alias from the street, so a filtered screen stands in for them
    k.use({ ...MESH, tint: '#b8b8b6', screen: 0.22 }); k.rect(a, 0.15, b, 1.15, out - 0.12);
    if (flagged) {
      // national flag hung over the railing
      const f0 = a + 0.4, f1 = b - 0.4, z = out - 0.06;
      const red = S('fabric', '#c8323a', { rough: 0.9, wear: 0.05, fill: 0.2 }), white = S('fabric', '#e6e4e0', { rough: 0.9, wear: 0.05, fill: 0.2 });
      k.use(red); k.rect(f0, 0.7, f1, 1.2, z);
      k.use(white); k.rect(f0, 0.2, f1, 0.7, z); k.shape(arc(f0 + 0.3, 0.95, 0.16, 0, 6.2832, 10).slice(0, 10), z + 0.01);
      k.use(red); k.shape(arc(f0 + 0.37, 0.95, 0.15, 0, 6.2832, 10).slice(0, 10), z + 0.02);
    }
    k.use(lamp('#e4ecff', 1.1)); k.flat(w / 2 - 0.4, w / 2 + 0.4, -0.9, -0.75, y1 - 0.02, true);
  });
}
function core(R: Pen) {
  const a = STACKS[3][1], b = STACKS[4][0], k = R.sub(a, NOTCH, b, NOTCH), w = b - a;
  // window, balcony, lift wall, balcony, window
  const X = [0, 2.2, 4.8, 7.8, 10.2, w];
  const seg = (i: number) => k.sub(X[i], 0, X[i + 1], 0);
  single(seg(0), 3000); single(seg(4), 3100);
  k.use(WALL); k.rect(X[2], BASE, X[3], ROOF);
  for (const [i, out] of [[1, 0.9], [3, 0.4]]) {
    const B = seg(i), bw = +(X[i + 1] - X[i]).toFixed(2);
    if (k.lod) { strip(B, 0, bw, 3200 + i, { room: 'dark', lit: 0.5, litShare: 0.6, kelvin: 6000, frame: [0.15, 0.4] }); continue; }
    for (let f = 0; f < NF; f++) {
      B.place(balcony(k.m, bw, out, i === 1), 0, fl(f));
      if (f % 3 === 0) B.light(bw / 2, fl(f) + 2.0, -0.8, '#dfe8ff', 0.5, 6);
    }
  }
  // lift motor room
  const t0 = X[1] - 0.2, t1 = X[3] + 0.6, T = ROOF + 7.0;
  k.use(WALL); k.box(t0, ROOF, -7, t1, T, -0.4, 15);
  k.use(DECK); k.flat(t0, t1, -7, -0.4, T);
  k.use(VOID); k.rect(t0 + 0.5, ROOF + 1.2, t0 + 2.2, ROOF + 2.6, -0.37);
  if (!k.lod) { k.use(TRIM); k.box(t0 - 0.1, T - 0.2, -7.1, t1 + 0.1, T + 0.05, -0.3, 63); }
}

// ---------- painted fretwork ----------
/** Fretwork strokes in a unit cell, drawn as flush paint. */
const KEYA = [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0], [0.5, 0, 0.5, 0.25], [0.5, 0.25, 0.75, 0.25], [0.75, 0.25, 0.75, 0.75], [0.75, 0.75, 0.25, 0.75], [0.25, 0.75, 0.25, 0.25], [0.25, 0.25, 0.5, 0.25]];
const KEYB = [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0], [0.5, 0, 0.5, 0.7], [0.5, 0.7, 0.72, 0.7], [0.72, 0.7, 0.72, 0.25], [0.72, 0.25, 0.28, 0.25], [0.28, 0.25, 0.28, 1]];
const FRET = wall(MAZE, { wear: 0.2, fill: 0.08 });
function fret(k: Pen, x: number, y: number, w: number, h: number, cells: [number, number, number][], t = 0.2) {
  k.use(FRET);
  const d = k.lod ? 0.05 : 0.015;
  for (const [i, j, kind] of cells) for (const [a, b, c, e] of kind ? KEYB : KEYA) {
    const x0 = x + (i + Math.min(a, c)) * w, x1 = x + (i + Math.max(a, c)) * w, y0 = y + (j + Math.min(b, e)) * h, y1 = y + (j + Math.max(b, e)) * h;
    k.rect(x0 - t / 2, y0 - t / 2, x1 + t / 2, y1 + t / 2, d);
  }
}

// ---------- northeast end ----------
export const E1 = 79.0, E2 = 83.0, E3 = 85.2, G0 = -6.4, G1 = -15.4;

/** Stair landing: a short opening over a parapet and a tall one with a glazed rail. */
function stairCell(m: HeroMesh, w: number) {
  return mod(m, 'stair', (k) => {
    const A = [0.25, 1.15, 1.6, 2.5], B = [2.15, 0.25, 3.35, 2.5], g = -1.8;
    k.use(WALL); k.wall(0, 0, w, FH, [A, B]);
    k.use(INNER); rev(k, A[0], A[1], A[2], A[3], g); rev(k, B[0], B[1], B[2], B[3], g);
    k.rect(A[0], A[1], A[2], A[3], g); k.rect(B[0], B[1], B[2], B[3], g);
    k.use(wall('#a4a7aa', { fill: 0.15 })); k.q([B[0], 1.0, g + 0.05], [B[2], 1.8, g + 0.05], [B[2], 2.1, g + 0.05], [B[0], 1.3, g + 0.05], [0, 0, 1]);
    k.use(S('spandrel', '#6a7480', { rough: 0.3 })); k.rect(B[0], B[1] + 0.1, B[2], 1.25, -0.12);
    k.use(ALU); k.box(B[0], 1.25, -0.15, B[2], 1.31, -0.08, FRONT | TOP | BOT); k.rect(B[0], 0.78, B[2], 0.83, -0.1);
    k.use(TRIM); k.box(0, -0.12, 0, w + 0.3, 0.12, 0.35);
    k.use(lamp('#dfe8ff', 1.4)); k.rect(B[0] + 0.3, 2.25, B[2] - 0.3, 2.35, g + 0.03); k.rect(A[0] + 0.3, 2.25, A[2] - 0.3, 2.35, g + 0.03);
  });
}
/** Hooded window on the gable; `dir` is the side the hood runs out to. */
function gableWin(k: Pen, x: number, y: number, dir: 1 | -1, edge: number, seed: number) {
  const a = x - 0.55, b = x + 0.55, y0 = y + 1.2, y1 = y + 2.3;
  k.use(REVEAL); rev(k, a, y0, b, y1, -0.2);
  k.pane(a, y0, b, y1, -0.2, home(seed, 0.15));
  k.use(ALU); k.rect(a, y0 + 0.5, b, y0 + 0.56, -0.15); k.rect(a, y0, b, y0 + 0.06, -0.15); k.rect(a, y1 - 0.06, b, y1, -0.15);
  k.rect(a, y0, a + 0.06, y1, -0.15); k.rect(b - 0.06, y0, b, y1, -0.15);
  const [h0, h1] = dir < 0 ? [edge, b + 0.25] : [a - 0.25, edge];
  k.use(TRIM); k.mould(h0, h1, [[0, y1 + 0.05], [0.5, y1 + 0.08], [0.5, y1 + 0.18], [0, y1 + 0.22]]);
}

function northEnd(R: Pen) {
  const s5 = STACKS[5][1];
  single(R.sub(s5, NOTCH, E1, NOTCH), 4000);
  // stair tower, running down through the podium
  const T = R.sub(E1, NOTCH, E2, NOTCH), w = E2 - E1, low = -3;
  const TS = R.sub(E2, NOTCH, E2, G0), sw = NOTCH - G0;
  const holes = (n0: number) => Array.from({ length: NF - n0 }, (_, i) => [sw / 2 - 0.5, fl(i + n0) + 1.0, sw / 2 + 0.5, fl(i + n0) + 2.3]);
  if (R.lod) {
    strip(T, 0, w, 4100, { room: 'dark', lit: 0.7, litShare: 0.7, kelvin: 6500, frame: [0.3, 0.4] }, 0, NF - low, fl(low));
    TS.use(WALL); TS.rect(0, 0, sw, ROOF);
    if (R.lod === 1) strip(TS, sw / 2 - 0.5, sw / 2 + 0.5, 4101, {}, 0.03, NF - low, fl(low));
  } else {
    T.use(WALL); T.rect(0, -0.5, w, fl(low));
    for (let f = low; f < NF; f++) {
      T.place(stairCell(R.m, w), 0, fl(f));
      if ((f + 3) % 2 === 0) T.light(2.7, fl(f) + 2.1, -1.0, '#d8e4ff', 0.7, 6);
    }
    const H = holes(low);
    TS.use(WALL); TS.wall(0, -0.5, sw, ROOF, H);
    H.forEach((o, i) => {
      TS.use(REVEAL); rev(TS, o[0], o[1], o[2], o[3], -0.25, 0, false);
      TS.pane(o[0], o[1], o[2], o[3], -0.25, { room: 'lobby', lit: i % 2 ? 0.5 : 0.25, kelvin: 6500, seed: 4200 + i, tint: '#6e747c', bars: [2, 1], frameColor: '#9a9c9c' });
      TS.use(TRIM); TS.box(sw / 2 - 0.8, o[3] + 0.08, 0, sw / 2 + 0.8, o[3] + 0.22, 0.4);
    });
  }
  R.use(TRIM); R.box(E1, ROOF - 0.1, G0, E2 + 0.3, ROOF + 0.15, NOTCH + 0.3, 63);
  // link between stair and gable
  const Lk = R.sub(E2, G0, E3, G0);
  Lk.use(WALL2); Lk.rect(0, -0.5, E3 - E2, ROOF);
  if (!R.lod) { Lk.use(TRIM); for (let f = 0; f < NF; f++) Lk.box(0, fl(f) + 2.35, 0, E3 - E2, fl(f) + 2.5, 0.3, FRONT | BOT | TOP); }
  gable(R.sub(E3, G0, E3, G1));
  const Bk = R.sub(E3, G1, 76.9, G1);
  if (R.lod === 2) { Bk.use(WALL); Bk.rect(0, BASE, Bk.w, ROOF + RISE); }
  else { backWall(Bk, [[1.2, 2.4], [4.6, 5.8]], 4300); Bk.use(WALL); Bk.rect(0, ROOF, Bk.w, ROOF + RISE); }
  R.use(WALL); R.rect(E2, ROOF, E3, ROOF + RISE, G0); R.side(E2, ROOF, ROOF + RISE, G1, G0, -1);
  R.use(DECK); R.flat(E2, E3, G1, G0, ROOF + RISE);
}

/** Northeast gable with its two painted fretwork panels. */
function gable(G: Pen) {
  const w = G.w, top = ROOF + RISE, xl = 2.9, xr = w - 1.3, cw = 2.1, xU = 3.8, xL = 2.7;
  // each fret is a C whose spine stands between the window columns
  const upper: [number, number, number][] = [[0, 0, 0], [1, 0, 0], [0, 1, 1], [0, 2, 1], [0, 3, 0], [1, 3, 0]];
  const lower: [number, number, number][] = [[0, 0, 0], [1, 0, 0], [1, 1, 1], [1, 2, 1], [0, 3, 0], [1, 3, 0]];
  const yU = fl(13) + 0.5, yL = fl(1) + 0.5;
  if (G.lod === 2) {
    farWall(G, w, [[xl - 0.6, xl + 0.6], [xr - 0.6, xr + 0.6]], 4400);
    G.use(WALL); G.rect(0, ROOF, w, top); G.rect(0, -0.5, w, BASE);
    G.use(FRET); G.rect(xU, yU, xU + cw, yU + 4 * FH, 0.06); G.rect(xL + cw, yL, xL + 2 * cw, yL + 4 * FH, 0.06);
    return;
  }
  const H: number[][] = [], P: number[][] = [], list: [number, number, 1 | -1][] = [];
  for (let f = -2; f < NF; f++) {
    if (f >= 0) P.push([0.3, fl(f) + 0.5, 1.5, fl(f) + 2.4]);
    for (const r of [false, true]) { const x = r ? xr : xl; list.push([x, f, r ? 1 : -1]); H.push([x - 0.55, fl(f) + 1.2, x + 0.55, fl(f) + 2.3]); }
  }
  G.use(wall(WHITE, { age: 0.12, wear: 0.15 }));
  if (G.lod) G.rect(0, -0.5, w, top); else G.wall(0, -0.5, w, top, [...H, ...P]);
  fret(G, xU, yU, cw, FH, upper, 0.2); fret(G, xL, yL, cw, FH, lower, 0.2);
  if (!G.lod) {
    G.use(REVEAL); for (const o of P) rev(G, o[0], o[1], o[2], o[3], -0.12, 0, false);
    G.use(WALL2); for (const o of P) G.rect(o[0], o[1], o[2], o[3], -0.12);
  }
  list.forEach(([x, f, dir], i) => {
    const edge = dir < 0 ? -0.2 : w + 0.2;
    if (G.lod) {
      G.pane(x - 0.55, fl(f) + 1.2, x + 0.55, fl(f) + 2.3, 0.08, home(4400 + i, 0.15));
      G.use(TRIM); G.box(dir < 0 ? edge : x - 0.8, fl(f) + 2.35, 0, dir < 0 ? x + 0.8 : edge, fl(f) + 2.52, 0.5, FRONT | BOT | TOP);
    } else gableWin(G, x, fl(f), dir, edge, 4400 + i);
  });
  G.use(TRIM); G.box(-0.1, top - 0.15, 0, w + 0.1, top + 0.1, 0.25);
}

// ---------- southwest end ----------
function southEnd(R: Pen) {
  const F = R.sub(-6.2, NOTCH, 0, NOTCH), E = R.sub(-6.2, -10, -6.2, NOTCH);
  const holes = [14, 13, 10, 5].map((f) => [0.9, fl(f) + 1.2, 3.6, fl(f) + 2.3]);
  if (R.lod) {
    farWall(F, 6.2, [[4.4, 5.8, RED]], 5000);
    E.use(WALL); E.rect(0, -0.5, E.w, ROOF);
    if (R.lod === 1) { F.use(VOID); for (const o of holes) F.rect(o[0], o[1], o[2], o[3], 0.04); }
  } else {
    F.use(WALL); F.wall(0, BASE, 4.1, ROOF, holes);
    for (const o of holes) { F.use(REVEAL); rev(F, o[0], o[1], o[2], o[3], -1.2); F.use(VOID); F.rect(o[0], o[1], o[2], o[3], -1.2); }
    single(F.sub(4.1, 0, 6.2, 0), 5000, 0, true);
    // plain end wall with a recessed panel at each floor
    const P = Array.from({ length: NF }, (_, f) => [1.2, fl(f) + 0.5, E.w - 1.2, fl(f) + 2.3]);
    E.use(wall(WHITE, { age: 0.25, wear: 0.3 })); E.wall(0, BASE, E.w, ROOF, P);
    E.use(REVEAL); for (const o of P) rev(E, o[0], o[1], o[2], o[3], -0.1, 0, false);
    E.use(WALL2); for (const o of P) E.rect(o[0], o[1], o[2], o[3], -0.1);
  }
  R.use(WALL);
  R.back(-6.2, BASE, -3.1, ROOF, -10); R.side(-3.1, BASE, ROOF, BACKN, -10, -1);
  R.use(TRIM); R.box(-6.4, ROOF - 0.1, -10.2, 0, ROOF + 0.15, NOTCH + 0.25, 63);
}

// ---------- rear ----------
/** Rear window columns with recessed openings and ledges. */
function backWall(k: Pen, cols: [number, number, string?][], seed: number) {
  if (k.lod) { farWall(k, k.w, cols, seed); return; }
  const key = `back${k.w.toFixed(2)}:${cols.map((c) => c[0].toFixed(1)).join()}`, framed = cols.some((c) => c[2] === '#b08a88');
  const md = mod(k.m, key, (q) => {
    const O = cols.map(([a, b]) => [a, 1.1, b, 2.35]);
    q.use(WALL); q.wall(0, 0, k.w, FH, O);
    q.use(REVEAL); for (const o of O) rev(q, o[0], o[1], o[2], o[3], -0.2, 0, false);
    O.forEach((o, i) => {
      q.pane(o[0], o[1], o[2], o[3], -0.2, WIN0);
      q.use(framed ? (i ? TRIM : REDW) : TRIM);
      if (framed) { q.box(o[0] - 0.12, o[3], 0, o[2] + 0.12, o[3] + 0.12, 0.35, FRONT | BOT); q.box(o[0] - 0.12, o[1] - 0.12, 0, o[2] + 0.12, o[1], 0.35, FRONT | BOT); q.box(o[0] - 0.12, o[1], 0, o[0], o[3], 0.35, FRONT | LEFT | RIGHT); q.box(o[2], o[1], 0, o[2] + 0.12, o[3], 0.35, FRONT | LEFT | RIGHT); }
      else q.box(o[0] - 0.2, o[3] + 0.05, 0, o[2] + 0.2, o[3] + 0.17, 0.4, FRONT | BOT | LEFT | RIGHT);
    });
  });
  for (let f = 0; f < NF; f++) k.place(md, 0, fl(f), 0, { win: (_w, i) => ({ ...home(seed * 31 + f * 3 + i, 0.12), bars: [2, 1], frameColor: '#8a8c8c' }) });
}
function rear(R: Pen) {
  const B = R.sub(76.9, BACKN, 0.3, BACKN), L = B.w;
  // rear frame runs southwest: x = 76.9 - s
  const X = (s: number) => 76.9 - s;
  const segs = STACKS.map(([a, b]) => [X(b), X(a)]).reverse();
  const D = BACKN - BACKF;
  let x = 0;
  const gap = (a: number, b: number, i: number) => {
    if (b - a < 0.3) { if (b > a) { B.use(WALL); B.rect(a, BASE, b, ROOF); } return; }
    const G = B.sub(a, 0, b, 0);
    if (b - a > 9) {
      backWall(G, [[1.0, 3.2, '#8a8a8c'], [8.6, 10.8, '#8a8a8c']], 6000 + i);
      if (R.lod < 2) for (const [cx, f] of [[3.6, 13], [6.0, 8], [3.6, 2]]) fret(G, cx, fl(f) + 0.3, 2.2, FH, [[0, 0, 0], [0, 1, 1], [0, 2, 0]]);
    } else if (b - a > 3.5) backWall(G, [[0.6, 2.0, '#b08a88'], [G.w - 2.0, G.w - 0.6, '#b08a88']], 6000 + i * 3);
    else { G.use(WALL); G.rect(0, BASE, G.w, ROOF); }
  };
  segs.forEach(([a0, b0], i) => {
    const a = Math.max(0, a0), b = Math.min(L, b0);
    gap(x, a, i); x = b;
    const K = B.sub(a, D, b, D);
    backWall(K, R.lod === 2 ? [[1.8, K.w - 1.8]] : [[2.0, 3.1], [K.w - 3.1, K.w - 2.0]], 6100 + i * 3);
    if (!R.lod && i < 3) backWall(B.sub(a, 0, a, D), [[0.6, 2.2]], 6500 + i * 50);
    B.use(WALL); B.side(a, !R.lod && i < 3 ? ROOF : BASE, ROOF + RISE, 0, D, -1); B.side(b, BASE, ROOF + RISE, 0, D, 1); B.rect(a, ROOF, b, ROOF + RISE, D); B.back(a, ROOF, b, ROOF + RISE, 0);
    B.use(DECK); B.flat(a, b, 0, D, ROOF + RISE);
  });
  gap(x, L, 9);
  R.use(WALL); R.side(0.3, BASE, ROOF, BACKF, BACKN, -1);
}

function roof(R: Pen) {
  R.use(DECK); R.flat(0, 76.9, BACKN, NOTCH, ROOF); R.flat(-3.1, 0, BACKN, -10, ROOF); R.flat(76.9, E2, G1, G0, ROOF);
  // parapet along the notches
  if (R.lod < 2) { R.use(TRIM); R.box(0, ROOF, NOTCH - 0.25, E1, ROOF + 0.5, NOTCH + 0.1, 51); R.box(0.3, ROOF, BACKN - 0.1, 76.9, ROOF + 0.5, BACKN + 0.25, 51); }
  // slotted water-tank house over the first four stacks
  const a = 4.5, b = 41.5, d = -5.5, T = ROOF + 4.6, K = R.sub(a, d, b, d);
  const slots: number[][] = [];
  for (let i = 0; i < 12; i++) { const x = 2 + i * 3; slots.push([x, ROOF + (i % 3 === 1 ? 0.8 : 2.4), x + 0.4, T - 0.7]); }
  R.use(WALL2); R.box(a, ROOF, -11.5, b, T, d, 14);
  R.use(DECK); R.flat(a, b, -11.5, d, T);
  if (R.lod) { K.use(WALL2); K.rect(0, ROOF, K.w, T); if (R.lod === 1) { K.use(VOID); for (const o of slots) K.rect(o[0], o[1], o[2], o[3], 0.04); } return; }
  K.use(WALL2); K.wall(0, ROOF, K.w, T, slots);
  for (const o of slots) { K.use(REVEAL); rev(K, o[0], o[1], o[2], o[3], -0.3, 0, false); K.use(VOID); K.rect(o[0], o[1], o[2], o[3], -0.3); }
}

export function tower(R: Pen) {
  STACKS.forEach((_, i) => stack(R, i));
  for (const i of [0, 1, 2, 4]) notch(R, i);
  core(R); northEnd(R); southEnd(R); rear(R); roof(R);
}
