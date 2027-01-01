// A cream frame of four bays on Cross Street and three on Amoy Street, over an open drive-through.
import type { HeroFrame, HeroSurface } from '../../api';
import { fr, G } from './kit';
import type { Kit, P2 } from './kit';
import { AMB, lamp, M, paint, WARM } from './look';

const LEN = 23.7, DEP = 19.4, PW = 0.75;
const FL = 0.12, TR = 4.1, SOF = 5.2, DECK = 6.4, LV0 = 6.55, LV1 = 10.23, BEAM = 10.45, TOP = 11.4;
/** Back of the drive-through and of the Amoy Street arcade. */
const BACK = -6.0, SIDE = 20.5;
/** Inset of the louvre screen behind the frame, and at the open corner. */
const IN = 0.6, OPEN = 1.4;
const PITCH = (LEN - PW) / 4, PITCH2 = (DEP - PW) / 3;

/** Amoy Street frame: s runs from the corner toward the rear. */
const W = fr([LEN, 0], [LEN, -DEP]);
/** East frame: s runs from the rear toward Cross Street. */
const E = fr([0, -DEP], [0, 0]);

/** One pier face, with a sconce where `lit` is set. */
function face(k: Kit, f: HeroFrame, a: number, b: number, lit: boolean, m: HeroSurface = M.pier) {
  k.use(m); k.rect(f, a, -0.2, b, TOP);
  if (!k.near || !lit) return;
  const h = 3.6, c = (a + b) / 2;
  k.use(M.steel); k.box(f, c - 0.09, h - 0.28, 0, c + 0.09, h + 0.28, 0.14, 13);
  k.use(lamp(WARM, 1.2));
  k.floor(f, c - 0.08, 0.01, c + 0.08, 0.13, h - 0.29, true); k.floor(f, c - 0.08, 0.01, c + 0.08, 0.13, h + 0.29);
  k.rect(f, c - 0.06, h - 0.24, c + 0.06, h - 0.16, 0.145); k.rect(f, c - 0.06, h + 0.16, c + 0.06, h + 0.24, 0.145);
}

function pier(k: Kit, u: number, v: number, lit: boolean, inner: HeroSurface = M.pierIn) {
  const u1 = u + PW, v0 = v - PW;
  face(k, G, u, u1, lit && v === 0, v === 0 ? M.pier : M.pierSide);
  const west = fr([u1, v], [u1, v0]), east = fr([u, v0], [u, v]), rear = fr([u1, v0], [u, v0]);
  face(k, west, 0, PW, lit && u1 > LEN - 0.01, u1 > LEN - 0.01 ? M.pier : M.pierSide);
  face(k, east, 0, PW, lit && u < 0.01, M.pierSide);
  k.use(inner); k.rect(rear, 0, -0.2, PW, TOP);
}

/** Louvred screen between a and b at depth d: fine blades baked into one tile per bay, with slim modelled posts. */
function screen(k: Kit, f: HeroFrame, a: number, b: number, d: number, open = false) {
  if (!open || !k.near) { k.use(M.louv); k.rect(f, a, open ? LV0 : DECK, b, open ? LV1 : BEAM + 0.05, d); }
  if (!k.near) return;
  k.use(M.post);
  const n = Math.max(1, Math.round((b - a) / 1.25));
  for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; k.box(f, x - 0.045, LV0, d - 0.1, x + 0.045, LV1 + 0.02, d + 0.05, 13); }
  k.box(f, a, LV1 - 0.06, d - 0.1, b, LV1 + 0.02, d + 0.03, 63);
  if (!open) return;
  // The pulled-back corner screen lets the sky through.
  const step = 0.12, cnt = Math.floor((LV1 - LV0) / step + 0.01);
  k.use(M.blade);
  for (let i = 0; i < cnt; i++) {
    const y = LV0 + 0.02 + i * step;
    k.m.quad(k.p(f, a, y, d + 0.02), k.p(f, b, y, d + 0.02), k.p(f, b, y + 0.075, d - 0.06), k.p(f, a, y + 0.075, d - 0.06));
    k.m.quad(k.p(f, b, y - 0.005, d + 0.02), k.p(f, a, y - 0.005, d + 0.02), k.p(f, a, y + 0.07, d - 0.06), k.p(f, b, y + 0.07, d - 0.06));
  }
}

/** Fascia, sill and hanging glass transom across one bay. */
function bay(k: Kit, f: HeroFrame, a: number, b: number) {
  const d = -0.25;
  k.use(M.fascia); k.rect(f, a, SOF, b, DECK, d);
  k.use(M.trim); k.floor(f, a, -0.8, b, d, DECK);
  k.use(M.soffitS); k.floor(f, a, -0.8, b, d, SOF, true);
  if (!k.near) return;
  k.use(M.trim); k.box(f, a, DECK, d - 0.05, b, LV0, d + 0.06, 49);
  // Nearly clear hanging glass, as on the real bays.
  k.use(M.glass); k.rect(f, a, TR, b, SOF, d - 0.12);
  k.use(M.steel);
  const n = Math.round((b - a) / 1.7);
  for (let i = 1; i < n; i++) { const x = a + ((b - a) * i) / n; k.box(f, x - 0.02, TR, d - 0.14, x + 0.02, SOF, d - 0.1, 13); }
  k.box(f, a, TR - 0.02, d - 0.14, b, TR + 0.02, d - 0.1, 51);
}

function door(k: Kit, f: HeroFrame, c: number, name: string, w: number) {
  if (k.far) return;
  const h = 2.4;
  k.pic(name, f, c, FL + h / 2, h, 0.03, AMB * 1.0, { glowColor: WARM, bounce: 0.3 });
  if (!k.near) return;
  k.use(paint('#8a7c64', { bounce: 0.3, glow: AMB * 0.6, glowColor: WARM }));
  k.box(f, c - w / 2 - 0.08, FL, 0, c - w / 2, FL + h + 0.08, 0.08, 29);
  k.box(f, c + w / 2, FL, 0, c + w / 2 + 0.08, FL + h + 0.08, 0.08, 29);
  k.box(f, c - w / 2, FL + h, 0, c + w / 2, FL + h + 0.08, 0.08, 49);
}

function ground(k: Kit) {
  // Floor of the drive-through and the arcade.
  const nb = k.near ? 4 : 1, na = k.near ? 2 : 1;
  for (let i = 0; i < nb; i++) {
    const a = (LEN * i) / nb, b = (LEN * (i + 1)) / nb;
    k.use(M.asph); k.floor(G, a, BACK, b, 0, FL);
    k.use(M.soffit); k.floor(G, a, BACK, b, -0.8, SOF, true);
  }
  for (let i = 0; i < na; i++) {
    const v1 = BACK - ((DEP + BACK) * i) / na, v0 = BACK - ((DEP + BACK) * (i + 1)) / na;
    k.use(M.asph); k.floor(G, SIDE, v0, LEN, v1, FL);
    k.use(M.soffit); k.floor(G, SIDE, v0, LEN - 0.8, v1, SOF, true);
  }
  k.use(M.kerb);
  k.rect(G, 0, -0.3, LEN, FL); k.rect(W, 0, -0.3, DEP, FL); k.rect(E, DEP + BACK, -0.3, DEP, FL);
  if (k.near) {
    k.use(M.kerb); k.blk(0, FL, BACK, SIDE, FL + 0.12, BACK + 0.6, 29);
    k.use(M.line); k.floor(G, 0, BACK + 0.6, SIDE, BACK + 0.75, FL + 0.01); k.floor(G, 0, -1.25, LEN, -1.12, FL + 0.01);
    k.use(lamp(WARM, 1.4));
    for (let i = 0; i < 8; i++) { const u = (LEN * (i + 0.5)) / 8; k.floor(G, u - 0.13, -3.13, u + 0.13, -2.87, SOF - 0.02, true); }
    for (const v of [-9.3, -16]) k.floor(G, 21.6, v - 0.13, 21.86, v + 0.13, SOF - 0.02, true);
  }

  // Core walls.
  k.use(M.back); k.rect(G, 0, 0, SIDE, SOF, BACK);
  k.use(M.back2); k.rectB(W, -BACK, 0, DEP, SOF, 0, SIDE - LEN, SOF);
  k.use(M.clad);
  k.run([[0, -14.1], [4.3, -DEP], [SIDE, -DEP]], -0.3, DECK, 0);
  // Close the arcade's rear end.
  const R = fr([LEN, -DEP], [0, -DEP]);
  k.use(M.clad); k.rectB(R, 0, -0.3, LEN - SIDE, DECK, 0);
  k.use(M.cladIn); k.rectB(G, SIDE, 0, LEN, SOF, 0, -DEP + 0.4);
  k.use(M.clad); k.side(G, LEN, -DEP, -DEP + 0.4, -0.3, DECK, 1);

  // Doors on Amoy Street and on the east face.
  door(k, fr([SIDE, BACK], [SIDE, -DEP]), 1.6, 'door', 1.2);
  door(k, fr([SIDE, BACK], [SIDE, -DEP]), 5.2, 'vdoor', 1.2);
  door(k, fr([SIDE, BACK], [SIDE, -DEP]), 9.0, 'ddoor', 2.4);
  door(k, E, DEP - 8.6, 'ddoor', 2.4);
  door(k, E, DEP - 12.0, 'vdoor', 1.2);
  // Canopy over the east doors, lit from beneath.
  if (!k.far) {
    k.use(M.canopy); k.box(E, DEP - 13.0, 2.95, 0, DEP - 7.0, 3.1, 0.9, 61);
    if (k.near) { k.use(lamp(WARM, 1.2)); for (const s of [DEP - 12, DEP - 8.6]) k.floor(E, s - 0.3, 0.35, s + 0.3, 0.5, 2.94, true); }
  }
}

function upper(k: Kit) {
  // Deck.
  const deck: P2[] = [[0, -0.8], [LEN - 0.8, -0.8], [LEN - 0.8, -DEP], [4.3, -DEP], [0, -14.1]];
  k.use(M.roof); k.cap(deck, DECK);

  // Piers.
  for (let i = 0; i <= 4; i++) pier(k, i * PITCH, 0, true);
  for (let i = 1; i <= 3; i++) pier(k, LEN - PW, -i * PITCH2, i < 3);
  for (let i = 0; i < 4; i++) bay(k, G, i * PITCH + PW, (i + 1) * PITCH);
  for (let i = 0; i < 3; i++) bay(k, W, i * PITCH2 + PW, (i + 1) * PITCH2);

  // Crown beams.
  k.use(M.crown);
  for (let i = 0; i < 4; i++) { const a = i * PITCH + PW, b = (i + 1) * PITCH; k.rect(G, a, BEAM, b, TOP); }
  for (let i = 0; i < 3; i++) { const a = i * PITCH2 + PW, b = (i + 1) * PITCH2; k.rect(W, a, BEAM, b, TOP); }
  k.use(M.trim);
  k.blk(0, BEAM, -0.6, LEN, TOP, 0, 2 | 16 | 32);
  k.blk(LEN - 0.6, BEAM, -DEP, LEN, TOP, -0.6, 4 | 16 | 32);
  for (let i = 0; i <= 4; i++) k.floor(G, i * PITCH, -PW, i * PITCH + PW, -0.6, TOP);
  for (let i = 1; i <= 3; i++) k.floor(G, LEN - PW, -i * PITCH2 - PW, LEN - 0.6, -i * PITCH2, TOP);

  // Louvre screens, pulled back at the corner.
  const cu = LEN - OPEN - 0.8, cv = -OPEN, su = 3 * PITCH, sv = -PITCH2;
  for (let i = 0; i < 3; i++) screen(k, G, i * PITCH + PW - 0.15, (i + 1) * PITCH + 0.15, -IN);
  for (let i = 1; i < 3; i++) screen(k, W, i * PITCH2 - 0.15, (i + 1) * PITCH2 + 0.15, -IN);
  screen(k, G, su, cu, cv, true);
  screen(k, W, -cv, -sv, cu - LEN, true);
  screen(k, fr([su, -IN], [su, cv]), 0, OPEN - IN, 0, true);
  screen(k, fr([cu, sv], [LEN - IN, sv]), 0, OPEN - IN, 0, true);
  if (k.near) {
    // Pergola slats over the open corner.
    k.use(M.trim);
    for (let u = su + 0.9; u < LEN - 0.7; u += 0.9) k.blk(u - 0.06, TOP - 0.5, sv, u + 0.06, TOP - 0.3, -0.6, 4 | 8 | 16 | 32);
    for (let v = -1.3; v > sv; v -= 0.9) k.blk(su, TOP - 0.7, v - 0.06, LEN - 0.6, TOP - 0.5, v + 0.06, 1 | 2 | 16 | 32);
  }
  // Plant enclosure behind the screens.
  const core: P2[] = [[0.6, -2.6], [LEN - 3.2, -2.6], [LEN - 3.2, -DEP + 0.6], [4.6, -DEP + 0.6], [0.6, -13.8]];
  k.use(M.core); k.walls(core, DECK, LV1);
  k.use(M.roof); k.cap(core, LV1);

  // Solid upper walls on the east and rear.
  k.use(M.clad);
  k.run([[0, -14.1], [4.3, -DEP], [LEN - PW, -DEP]], DECK, TOP, 0);
  // The east end wall is one baked sheet, with a recessed grey band over the drive-through.
  k.use(M.east);
  const map: [number, number, number, number] = [DEP - 14.1, 0, DEP, TOP];
  k.mapped(E, DEP - 14.1, -0.3, DEP + BACK, TOP, map);
  k.mapped(E, DEP + BACK, SOF, DEP - PW, TOP, map);
  k.use(M.trim);
  k.run([[LEN - PW, -DEP + 0.4], [4.5, -DEP + 0.4], [0.4, -13.9], [0.4, -PW]], DECK, TOP, 0);
  k.cap([[0, -PW], [0, -14.1], [4.3, -DEP], [LEN - PW, -DEP], [LEN - PW, -DEP + 0.4], [4.5, -DEP + 0.4], [0.4, -13.9], [0.4, -PW]], TOP);
}

export function block(k: Kit) {
  ground(k); upper(k);
  for (let i = 0; i < 4; i++) k.light(k.w((i + 0.5) * PITCH, SOF - 0.8, -3), WARM, 0.12, 8);
  k.light(k.w(22, SOF - 0.8, -12), WARM, 0.25, 7);
}
