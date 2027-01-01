// The exposed-brick corner block of no. 2: window strips, dentilled cornice and the raised 1929 tower.
import { LOCAL } from '../../api';
import type { HeroFrame, HeroWindow } from '../../api';
import type { Hole, Kit } from './kit';
import { C, carved, M, paint, sunk, weathered } from './look';
import { dim, lattice, pipe, room, sunkPanel, sweep, updown, win } from './parts';
import type { P2 } from './parts';
import { CAN, east, EAVE, NE, NF, PARA, RET, ring, TOP } from './plan';

const SW = 0.84, JW = 0.2; // half width of a strip and width of its jamb
const Y0 = CAN + 0.6, Y1 = 11.75; // strip foot and head
const LO: P2 = [Y0 + 0.12, Y0 + 1.75], UP: P2 = [8.55, 10.8];
const B0 = 10.9, B1 = 11.55; // continuous white band
const BASE: HeroWindow = { room: 'hotel', lit: 0, depth: 5 };

const PROUD = 0.16, DEEPW = 0.3;

/** One two-storey window strip, centred on s = 0. */
function strip(q: Kit) {
  const f = LOCAL, a = SW - JW, p = PROUD, g = -0.08;
  q.use(M.trim);
  for (const s of [-SW, a]) {
    q.bevel(f, s, Y0, 0, s + JW, Y1, p - 0.05, 0.03, 13);
    q.box(f, s + 0.05, Y0, p - 0.05, s + JW - 0.05, Y1 - 0.12, p, 13);
  }
  // Head with a projecting cap.
  q.box(f, -a, Y1 - 0.16, g, a, Y1, p - 0.04, 33);
  q.box(f, -SW - 0.04, Y1 - 0.1, 0, SW + 0.04, Y1 + 0.02, p + 0.05, 61);
  q.box(f, -a, Y0, g, a, LO[0], 0.04, 17);
  // Spandrel between the storeys.
  q.box(f, -a, LO[1], g, a, LO[1] + 0.26, 0.03, 49);
  lattice(q, f, [-a, LO[1] + 0.24, a, LO[1] + 0.8], 0.0, 8, 3);
  q.use(M.trim);
  q.box(f, -a, LO[1] + 0.78, g, a, 8.08, 0.03, 49);
  q.box(f, -a, 8.08, g, a, 8.2, 0.1, 49);
  q.use(sunk(M.brick, 0.7)); q.rect(f, -a, 8.15, a, 8.45, -0.03);
  q.use(weathered(M.trim, 0.3)); q.box(f, -a, 8.4, g, a, UP[0], 0.13, 49);
  q.use(M.trim); q.box(f, -a, UP[1], g, a, B0 + 0.04, 0.03, 49);
  q.use({ ...carved('carve'), ao: 0.8 }); q.rect(f, -a, B0 + 0.02, a, Y1 - 0.14, -0.03);
  q.use(M.trim); q.box(f, -0.04, B0 + 0.04, -0.03, 0.04, Y1 - 0.16, 0.03, 13);
  for (const [h0, h1] of [LO, UP]) {
    q.use(sunk(M.trim, 0.8)); q.reveal(f, -a, h0, a, h1, g, p - 0.05);
    win(q, f, [-a, h0, a, h1], { d: g, depth: DEEPW + g, rows: h1 - h0 > 2 ? 4 : 3, win: BASE });
  }
  q.use(sunk(M.trim, 0.8));
  for (const [h0, h1] of [[LO[1], UP[0]], [UP[1], Y1 - 0.16]]) { q.side(f, -a, g, 0, h0, h1, 1); q.side(f, a, g, 0, h0, h1, -1); }
}

function putStrip(k: Kit, f: HeroFrame, c: number, lo: HeroWindow, up: HeroWindow) {
  const a = SW - JW;
  if (k.near) {
    k.put(k.mod('strip', strip), f, c, 0, 0, { win: (_, i) => dim(i ? up : lo) });
    return;
  }
  if (k.far) {
    k.use(M.trim); k.rect(f, c - SW, Y0, c + SW, Y1, 0.05);
    for (const [[h0, h1], w] of [[LO, lo], [UP, up]] as [P2, HeroWindow][]) k.pane(f, c - a, h0, c + a, h1, 0.09, w);
    return;
  }
  k.use(M.trim);
  for (const s of [-SW, a]) k.box(f, c + s, Y0, 0, c + s + JW, Y1, PROUD, 13);
  for (const [h0, h1] of [[Y0, LO[0]], [LO[1], UP[0]], [UP[1], Y1]]) k.rect(f, c - a, h0, c + a, h1, 0.03);
  k.use(paint('#6e6a64')); k.rect(f, c - a + 0.06, LO[1] + 0.3, c + a - 0.06, LO[1] + 0.72, 0.06);
  for (const [[h0, h1], w] of [[LO, lo], [UP, up]] as [P2, HeroWindow][]) win(k, f, [c - a, h0, c + a, h1], { d: 0.03, depth: DEEPW + 0.03, win: w });
}

/** Brick wall carrying strips, with the white base course and head band. */
function brickFace(k: Kit, f: HeroFrame, s0: number, s1: number, cs: number[], lits: number[] = [], step = 0.9) {
  const a = SW - JW;
  k.use(M.brick);
  k.wall(f, s0, Y0, s1, PARA - 0.5, 0, k.far ? [] : cs.map((c): Hole => [c - a, Y0, c + a, Y1]), step);
  k.use(weathered(M.trim, 0.25));
  if (k.far) k.rect(f, s0, CAN, s1, Y0, 0.02);
  else k.box(f, s0, CAN, 0, s1, Y0 - 0.12, 0.1, 1);
  if (k.near) k.mould(f, s0, s1, [[0.1, Y0 - 0.14], [0.18, Y0 - 0.1], [0.18, Y0 - 0.03], [0, Y0 + 0.02]]);
  else if (!k.far) k.box(f, s0, Y0 - 0.12, 0, s1, Y0, 0.16, 49);
  k.use(M.trim);
  if (k.far) k.rect(f, s0, B0, s1, B1, 0.03);
  else { let x = s0; for (const c of [...cs, s1 + SW]) { k.box(f, x, B0, 0, c - SW, B1, 0.06, 49); x = c + SW; } }
  cs.forEach((c, i) => putStrip(k, f, c, room(lits[i * 2]), room(lits[i * 2 + 1])));
}

/** Cornice of upright fins over a beaded course, broken by square blocks. */
function cornice(k: Kit, f: HeroFrame, s0: number, s1: number, blocks: number[]) {
  const h = PARA - 0.75;
  k.use(M.trim);
  if (!k.near) { k.box(f, s0, h, 0, s1, PARA, 0.3, k.far ? 1 : 49); return; }
  k.mould(f, s0, s1, [[0, h], [0.12, h + 0.01], [0.18, h + 0.04], [0.22, h + 0.1], [0.18, h + 0.17], [0.08, h + 0.18]]);
  k.use(sunk(M.trim, 0.65)); k.rect(f, s0, h + 0.18, s1, h + 0.5, 0.08);
  k.use(M.trim); k.mould(f, s0, s1, [[0.08, h + 0.5], [0.24, h + 0.56], [0.24, h + 0.66], [0, h + 0.66]]);
  k.use(weathered(M.trim, 0.4)); k.floor(f, s0, -0.4, s1, 0, PARA - 0.09);
  const fin = k.mod('fin', (q) => {
    q.use(M.trim);
    sweep(q, LOCAL, -0.07, 0.07, [[0.06, 0.16], [0.24, 0.16], [0.4, 0.6], [0.4, 0.82], [0.06, 0.72]]);
    q.box(LOCAL, -0.09, 0.0, 0.14, 0.09, 0.17, 0.28, 61);
  });
  const n = Math.round((s1 - s0) / 0.5);
  for (let i = 0; i < n; i++) { const s = s0 + ((s1 - s0) * (i + 0.5)) / n; if (blocks.every((b) => Math.abs(b - s) > 0.6)) k.put(fin, f, s, h, 0); }
  k.use(M.trim);
  for (const b of blocks) {
    k.box(f, b - 0.45, h - 0.05, 0, b + 0.45, h + 0.74, 0.3, 45);
    k.box(f, b - 0.49, h + 0.74, 0, b + 0.49, h + 0.84, 0.4, 61);
    sunkPanel(k, f, [b - 0.38, h + 0.02, b + 0.38, h + 0.7], 0.3, 0.06, 0.09);
    k.slab(f, [[b, h + 0.2], [b + 0.17, h + 0.36], [b, h + 0.52], [b - 0.17, h + 0.36]], 0.3, 0.35);
  }
}

/** Projecting canopy slab over the arcade. */
function canopy(k: Kit, f: HeroFrame, s0: number, s1: number, e0: number, e1: number) {
  const p = 0.6;
  k.use(M.trim);
  if (!k.near) { k.box(f, s0 - e0 * p, CAN - 0.3, 0, s1 + e1 * p, CAN, p, k.far ? 33 : 49); return; }
  k.mould(f, s0, s1, [[0, CAN - 0.42], [0.08, CAN - 0.4], [0.1, CAN - 0.33], [0.2, CAN - 0.31], [0.22, CAN - 0.25], [p - 0.06, CAN - 0.22], [p, CAN - 0.17], [p, CAN - 0.06], [p - 0.05, CAN], [0, CAN + 0.04]], e0, e1);
}

export function corner(k: Kit) {
  const R = east(0, RET), w = NE.len, c = w / 2, mitre = 0.42;
  // East return.
  brickFace(k, R, 0, RET, [1.45], [0, 0.6]);
  cornice(k, R, 0, RET, [0.45, RET - 0.45]);
  canopy(k, R, 0, RET, 0, mitre);
  pipe(k, R, 0.3, CAN, 12.0);
  // Chamfer.
  brickFace(k, NE, 0, w, [c - 1.3, c + 1.3], [0.5, 0, 0.8, 0.6], 0.25);
  canopy(k, NE, 0, w, mitre, mitre);
  for (const s of [c - 2.75, c, c + 2.75]) updown(k, NE, s, 8.3, 1.8);
  k.sign(NE, c - 2.75, 11.95, c + 2.75, 12.6, 0.24, 'Hotel Maxwell Reserve', '#d89858', 1.3, 'sans');
  tower(k);

  // North face.
  const end = 20.6;
  const cs = [1.5, 3.8, 6.5, 8.8, 11.5, 13.8];
  brickFace(k, NF, 0, end, cs, [0.4, 0.7, 0, 0, 0.6, 0, 0, 0.5, 0.5, 0, 0, 0.6], 0.5);
  const blocks = [0.45, 5.15, 10.15, 15.3, end - 0.45];
  cornice(k, NF, 0, end, blocks);
  canopy(k, NF, 0, end, mitre, 0);
  for (const s of [5.15, 10.15, 15.3]) pipe(k, NF, s, CAN, 12.0);
  // Blind section with four white pilaster strips.
  k.use(M.trim);
  for (let i = 0; i < 4; i++) {
    const s = 16.3 + i * 1.15;
    if (k.far) continue;
    if (!k.near) { k.box(NF, s - 0.1, Y0, 0, s + 0.1, B0, 0.12, 13); continue; }
    for (const [h0, h1] of [[Y0, 6.2], [7.4, 9.6], [10.7, B0]]) k.box(NF, s - 0.12, h0, 0, s + 0.12, h1, 0.14, 61);
    for (const [h0, h1] of [[6.2, 7.4], [9.6, 10.7]]) {
      for (const x of [-0.12, 0.06]) k.box(NF, s + x, h0, 0, s + x + 0.06, h1, 0.14, 13);
      k.use(M.void); k.rect(NF, s - 0.06, h0, s + 0.06, h1, 0.02); k.use(M.trim);
    }
  }
  for (const s of [2.65, 7.65, 12.65]) updown(k, NF, s, 8.3, 1.6);
  // White end bay.
  const L = NF.len, m = (end + L) / 2;
  k.use(M.white);
  const holes: Hole[] = [[m - 0.35, 6.0, m + 0.35, 7.5], [m - 0.35, 9.6, m + 0.35, 11.1]];
  k.wall(NF, end, CAN - 0.8, L, PARA + 0.3, 0.15, k.far ? [] : holes);
  k.side(NF, end, 0, 0.15, CAN - 0.8, PARA + 0.3, -1);
  for (const o of holes) win(k, NF, o, { d: 0.15, cols: 1, rows: 3, win: room(0), sill: true });
  if (!k.far) { k.use(M.trim); k.box(NF, end - 0.05, 11.55, 0.15, L, 11.75, 0.3, 61); k.box(NF, end - 0.05, PARA + 0.2, -0.3, L, PARA + 0.4, 0.32, 61); k.box(NF, end - 0.05, 8.25, 0.15, L, 8.42, 0.27, 61); }
  // Close the back of the parapets.
  k.use(M.white);
  k.box(NF, 0, PARA - 1.5, -0.4, L, PARA - 0.1, 0, 2); k.box(R, 0, PARA - 1.5, -0.4, RET, EAVE - 0.2, 0, 6);
}

/** Raised parapet over the chamfer with three casements, the date and the flagpole. */
function tower(k: Kit) {
  const f = NE, w = f.len, c = w / 2, a = c - 1.75, b = c + 1.75, sh = 15.7, y0 = 12.95, y1 = 14.2, y2 = 14.75;
  k.use(M.brick);
  k.rect(f, 0, PARA - 0.5, 0.55, PARA); k.rect(f, w - 0.55, PARA - 0.5, w, PARA);
  k.rect(f, 0.55, PARA - 0.5, a, sh); k.rect(f, b, PARA - 0.5, w - 0.55, sh);
  k.rect(f, a, PARA - 0.5, b, y0);
  k.use(M.trim);
  const hole: Hole = [a, y0, b, y2];
  win(k, f, [a, y0 + 0.1, b, y1], { cols: 6, rows: 2, depth: 0.35, win: room(0.5, { blind: 0.2 }) });
  if (k.near) {
    k.use(M.trim); k.rect(f, a, y0, b, y0 + 0.1, 0); k.rect(f, a, y1, b, y1 + 0.15, 0);
    k.use(sunk(M.trim)); k.reveal(f, a, y1 + 0.15, b, y2, -0.35, 0);
    k.pane(f, a, y1 + 0.15, b, y2, -0.35, room(0.3, { blind: 0 }));
  } else if (k.far) { k.use(M.trim); k.rect(f, ...hole, 0); } else { k.use(M.trim); k.rect(f, a, y0, b, y0 + 0.1, 0); k.rect(f, a, y1, b, y1 + 0.15, 0); k.reveal(f, a, y1 + 0.15, b, y2, -0.35, 0); k.pane(f, a, y1 + 0.15, b, y2, -0.35, room(0.3)); }
  k.use(M.trim);
  k.rect(f, a, y2, b, TOP - 0.25);
  k.rect(f, 0.55, sh, a, TOP - 0.25); k.rect(f, b, sh, w - 0.55, TOP - 0.25);
  k.box(f, 0.4, TOP - 0.22, -0.5, w - 0.4, TOP, 0.24, k.far ? 17 : 61);
  if (k.near) { k.box(f, 0.5, TOP - 0.36, 0, w - 0.5, TOP - 0.22, 0.12, 45); k.box(f, a - 0.12, y0 - 0.04, 0, b + 0.12, y0 + 0.1, 0.16, 61); k.box(f, a - 0.1, y2, 0, b + 0.1, y2 + 0.14, 0.12, 61); }
  k.box(f, 0.5, sh - 0.05, 0, a, sh + 0.12, 0.14, 61); k.box(f, b, sh - 0.05, 0, w - 0.5, sh + 0.12, 0.14, 61);
  if (!k.far) for (const s of [c - 0.6, c + 0.6]) {
    k.box(f, s - 0.11, y0, -0.35, s + 0.11, y2 + 0.6, 0.2, 29);
    if (k.near) for (let i = 0; i < 3; i++) k.box(f, s - 0.15, y2 + 0.16 + i * 0.15, 0, s + 0.15, y2 + 0.24 + i * 0.15, 0.26, 61);
  }
  if (!k.far) k.sign(f, c - 1.3, 15.35, c + 1.3, 15.95, 0.03, '1 9 2 9', '#bdb8ae', 0.05, 'condensed');
  // The parapet stands in front of the roof on short returns.
  const back = 0.6;
  k.use(M.brick); k.box(f, 0.55, PARA - 1.2, -back, w - 0.55, sh, 0, 12);
  k.use(M.white); k.box(f, 0.55, sh, -back, w - 0.55, TOP - 0.3, 0, 12); k.box(f, 0.55, PARA - 1.2, -back, w - 0.55, TOP - 0.3, 0, 2);
  k.box(f, 0.45, TOP - 0.3, -back, w - 0.45, TOP, -0.5, 28);
  k.box(f, 0, PARA - 1.2, -0.4, 0.55, PARA, 0, 18); k.box(f, w - 0.55, PARA - 1.2, -0.4, w, PARA, 0, 18);
  if (!k.far) {
    k.use(paint('#d8d6d0', { rough: 0.5 })); k.post(f, c, 0.32, 0.06, 15.0, TOP + 4.2, k.near ? 8 : 4, 0.04);
    if (k.near) { k.box(f, c - 0.1, 14.95, 0, c + 0.1, 15.15, 0.4, 61); k.box(f, c - 0.08, TOP - 0.2, 0.2, c + 0.08, TOP - 0.1, 0.35, 60); }
  }
  k.light(k.p(f, c, 12.2, 1.2), C.warm, 0.8, 3.5, [-f.n[0], 0.1, -f.n[1]], 1.0);
  // Deck behind the corner parapets.
  k.use(M.deck); k.cap(ring([RET, 0.3], [0.1, 0.3], [-4.4, 5.0], [-4.4, 28.6], [RET, 28.4]), PARA - 1.0);
}
