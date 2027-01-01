import type { MeshData } from '../kit/mesh';
import { bakeAO, cubic, Kit, markColumn } from './kit-shape';
import type { KitKind } from './specs';

// Detailed street furniture of the Fullerton Road stretch. Local -Z faces the road.

const GALV = 0x9a9fa2, DARK = 0x3a3d40, CONC = 0xa29e96, GREY = 0x9da4a8;

/** Mounting height and reach of the road lamp's head. */
export const LAMP_H = 10.6, LAMP_REACH = 3.1;

export function bolts(m: Kit, r: number, y: number, n: number, s = 0.02) {
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.4; m.turn(Math.cos(a) * r, Math.sin(a) * r, [[s, y], [s, y + s * 1.4], [0, y + s * 1.8]], 6); }
}

/** Die-cast LED luminaire pointing along -Z*d: tapered housing, cooling fins and a recessed lens. */
export function head(m: Kit, y: number, z: number, d: number) {
  const Z = (t: number) => z - d * t;
  m.fin('galv', 0x7c8185, 0.1);
  if (m.coarse) {
    m.rbox([0, y + 0.01, Z(0.45)], [0.15, 0.045, 0.4], 0.03, undefined, '');
    m.fin('glow', 0xfff1dc, 0, 7);
    m.face([[-0.11, y - 0.04, Z(0.3)], [0.11, y - 0.04, Z(0.3)], [0.11, y - 0.04, Z(0.78)], [-0.11, y - 0.04, Z(0.78)]], [0, -1, 0]);
    return;
  }
  m.loft([[Z(-0.04), 0.06, y - 0.055, y + 0.055], [Z(0.14), 0.075, y - 0.05, y + 0.06], [Z(0.28), 0.15, y - 0.035, y + 0.065], [Z(0.62), 0.165, y - 0.035, y + 0.05], [Z(0.8), 0.14, y - 0.03, y + 0.03], [Z(0.88), 0.08, y - 0.02, y + 0.01]], 10);
  m.fin('galv', 0x666b6f);
  for (const x of [-0.07, 0, 0.07]) m.face([[x, y + 0.05, Z(0.3)], [x, y + 0.04, Z(0.66)], [x, y + 0.07, Z(0.6)], [x, y + 0.085, Z(0.34)]], [1, 0, 0]);
  for (const x of [-0.07, 0, 0.07]) m.face([[x, y + 0.05, Z(0.3)], [x, y + 0.04, Z(0.66)], [x, y + 0.07, Z(0.6)], [x, y + 0.085, Z(0.34)]], [-1, 0, 0]);
  m.fin('glow', 0xfff1dc, 0, 7);
  for (const t of [0.34, 0.56]) m.face([[-0.1, y - 0.04, Z(t)], [0.1, y - 0.04, Z(t)], [0.1, y - 0.04, Z(t + 0.19)], [-0.1, y - 0.04, Z(t + 0.19)]], [0, -1, 0]);
}

/** Arm that leaves the column vertically and sweeps out to the head, sampled evenly along the bend. */
export function arm(m: Kit, y0: number, y1: number, reach: number, d: number, r0: number, r1: number, bend = 1.1) {
  const pts: number[][] = [], n = m.coarse ? 3 : 14, R = Math.min(bend, reach);
  // quarter ellipse that leaves the column upright and meets the head level
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * (Math.PI / 2);
    pts.push([0, y0 + Math.sin(a) * (y1 - y0), -d * (1 - Math.cos(a)) * R]);
  }
  if (reach > R + 0.05) pts.push([0, y1, -d * reach]);
  m.hose(pts, r0, r1, 12);
}

/** Galvanised column with a swan-neck arm, bolted flange and access door. */
function lamp(m: Kit, twin: boolean) {
  m.fin('concrete', CONC); m.turn(0, 0, [[0.32, -0.4], [0.31, 0.1], [0.28, 0.13], [0, 0.13]], 12);
  m.fin('galv', 0x80858a, 0.3); m.turn(0, 0, [[0.25, 0.13], [0.25, 0.155], [0.24, 0.165], [0.15, 0.165]], 16);
  bolts(m, 0.205, 0.165, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.92, c = Math.cos(a), s = Math.sin(a);
    m.rod([c * 0.2, 0.16, s * 0.2], [c * 0.13, 0.34, s * 0.13], 0.022, 4, false, 0.012);
  }
  m.fin('galv', GALV);
  m.turn(0, 0, [[0.145, 0.16], [0.142, 0.5], [0.138, 1.2], [0.132, 2.4], [0.115, 5.5], [0.092, 8.6]], 14);
  // access door on the footway side
  m.fin('galv', 0x8a8f93, 0.2); m.rbox([0, 0.95, 0.135], [0.06, 0.26, 0.015], 0.008, undefined, '-z');
  m.fin('steel', 0xb0b4b6); m.spin([0, 1.12, 0.15], [[0.014, 0], [0.014, 0.01], [0, 0.012]], 6, [0, 0, 1]);
  // pole number plate and clamp bands
  m.fin('plastic', 0xd8d8d0); m.rbox([0, 2.3, -0.134], [0.05, 0.09, 0.006], 0.003, undefined, '+z');
  m.fin('steel', 0xa8acae); for (const y of [2.24, 2.36]) m.turn(0, 0, [[0.137, y], [0.137, y + 0.015]], 16);
  // slip-joint collar where the arm meets the column
  m.fin('galv', 0x8a8f93, 0.1); m.turn(0, 0, [[0.094, 8.3], [0.104, 8.32], [0.102, 8.62], [0.085, 8.64]], 12);
  if (twin) { m.fin('galv', GALV); m.turn(0, 0, [[0.09, 8.6], [0.08, 9.3], [0.04, 9.4], [0, 9.42]], 12); }
  for (const d of twin ? [1, -1] : [1]) {
    m.fin('galv', GALV);
    arm(m, twin ? 8.9 : 8.6, LAMP_H + 0.05, LAMP_REACH - 0.45, d, twin ? 0.065 : 0.088, 0.045, 2.2);
    head(m, LAMP_H + 0.05, -d * (LAMP_REACH - 0.5), d);
  }
}

/** Slim modern footway column with a cantilevered head. */
function footLamp(m: Kit) {
  m.fin('paint', DARK, 0.1);
  m.turn(0, 0, [[0.13, -0.3], [0.13, 0.02], [0.12, 0.03], [0.085, 0.03], [0.085, 0.6], [0.075, 0.64], [0.06, 3.95]], 12);
  // swept elbow carrying a slim tapered head
  m.hose(cubic([0, 3.93, 0], [0, 4.25, 0], [0, 4.33, -0.08], [0, 4.33, -0.32], 8), 0.06, 0.045, 10);
  m.loft([[-0.26, 0.055, 4.285, 4.375], [-0.4, 0.085, 4.29, 4.37], [-0.85, 0.085, 4.29, 4.35], [-0.93, 0.05, 4.3, 4.335]], 10);
  m.fin('glow', 0xffd9a8, 0, 5); m.face([[-0.06, 4.285, -0.42], [0.06, 4.285, -0.42], [0.06, 4.285, -0.84], [-0.06, 4.285, -0.84]], [0, -1, 0]);
  m.fin('paint', 0x303336); m.rbox([0, 0.9, 0.075], [0.035, 0.16, 0.008], 0.004, undefined, '-z');
}

function bollard(m: Kit) {
  m.fin('iron', 0x3c3f42, 0.15);
  m.turn(0, 0, [[0.13, -0.25], [0.13, 0.015], [0.12, 0.025], [0.1, 0.03], [0.095, 0.08], [0.085, 0.12], [0.08, 0.62], [0.09, 0.63], [0.09, 0.66], [0.078, 0.67]], 12);
  m.fin('plastic', 0xc8c4b0); m.turn(0, 0, [[0.078, 0.67], [0.078, 0.74]], 12);
  m.fin('iron', 0x3c3f42, 0.5);
  m.turn(0, 0, [[0.078, 0.74], [0.092, 0.75], [0.092, 0.79], [0.085, 0.8], [0.08, 0.84], [0.03, 0.9], [0, 0.905]], 12);
}

/** Chamfered granite block bollard. */
function stone(m: Kit) {
  m.fin('concrete', 0x8e8b86); m.block(0, -0.25, 0, 0.42, 0.95, 0.42, 0.04);
  m.fin('concrete', 0x7a7772); m.block(0, 0.7, 0, 0.34, 0.06, 0.34, 0.025);
  m.fin('steel', 0xa0a4a6); m.block(0, 0.5, 0, 0.43, 0.05, 0.43, 0.01, '-y+y');
}

/** Round litter bin with an open mouth under a domed steel lid. */
export function bin(m: Kit, x = 0, col = 0x3d4a52) {
  m.fin('rubber', 0x1e1e1e); m.turn(x, 0, [[0.19, -0.15], [0.19, 0.05], [0.21, 0.05]], 16);
  m.fin('paint', col, 0.05); m.turn(x, 0, [[0.21, 0.05], [0.225, 0.07], [0.225, 0.35], [0.225, 0.72], [0.22, 0.735], [0.2, 0.735]], 16);
  // piers between two openings
  for (const a of [0, Math.PI]) {
    m.spin([x, 0, 0], [[0.225, 0.73], [0.225, 0.9]], 5, [0, 1, 0], a + Math.PI / 2 - 0.7, a + Math.PI / 2 + 0.7);
    m.spin([x, 0, 0], [[0.205, 0.9], [0.205, 0.73]], 5, [0, 1, 0], a + Math.PI / 2 - 0.7, a + Math.PI / 2 + 0.7);
  }
  m.fin('rubber', 0x141414); m.turn(x, 0, [[0.2, 0.735], [0.2, 0.6], [0, 0.6]], 16);
  m.fin('steel', 0xb8bcbe, 0.1); m.turn(x, 0, [[0, 0.9], [0.2, 0.9], [0.23, 0.895], [0.235, 0.91], [0.22, 0.94], [0.17, 0.975], [0.09, 0.995], [0, 1.0]], 16);
  // stencilled lettering down the front
  m.fin('plastic', 0xa8a8a0);
  for (let i = 0; i < 8; i++) { const y = 0.32 + i * 0.045, w = [0.1, 0.13, 0.08, 0.12][i % 4]; m.spin([x, 0, 0], [[0.228, y], [0.228, y + 0.025]], 2, [0, 1, 0], -w, w); }
}
function recycle(m: Kit) { bin(m, -0.5, 0x44506a); bin(m, 0, 0x4e4860); bin(m, 0.5, 0x46594e); }

/** Bank of pressed louvres on a face at z, facing s. */
export function louvres(m: Kit, x: number, y: number, z: number, w: number, rows: number, s: number, col: number) {
  if (m.coarse) {
    const zb = z + s * 0.004, t = y + rows * 0.035;
    m.fin('paint', 0x6c7276);
    m.face([[x - w / 2, y, zb], [x + w / 2, y, zb], [x + w / 2, t, zb], [x - w / 2, t, zb]], [0, 0, s]);
    return;
  }
  m.fin('rubber', 0x18191a);
  const zb = z + s * 0.002;
  m.face([[x - w / 2, y, zb], [x + w / 2, y, zb], [x + w / 2, y + rows * 0.035, zb], [x - w / 2, y + rows * 0.035, zb]], [0, 0, s]);
  m.fin('paint', col, 0.2);
  for (let i = 0; i < rows; i++) {
    const a = y + i * 0.035, o = z + s * 0.018;
    m.face([[x - w / 2, a + 0.004, o], [x + w / 2, a + 0.004, o], [x + w / 2, a + 0.032, zb], [x - w / 2, a + 0.032, zb]], [0, 0.5, s * 0.866]);
  }
}

/** One door with frame, louvres, hinges and handle on the -Z face at z. */
export function door(m: Kit, x: number, y: number, z: number, w: number, h: number, hinge: number, col: number, rows: number) {
  m.fin('paint', col, 0.05); m.rbox([x, y + h / 2, z - 0.012], [w / 2, h / 2, 0.012], 0.008, undefined, '+z');
  const f = z - 0.024;
  if (rows) for (const o of w > 0.5 ? [-0.22, 0.22] : [0]) louvres(m, x + o * w, y + 0.1, f, w > 0.5 ? w * 0.32 : w * 0.6, rows, -1, col);
  m.fin('steel', 0xa8acae);
  for (const t of [0.15, 0.85]) m.rod([x + hinge * w / 2, y + h * t - 0.05, f + 0.005], [x + hinge * w / 2, y + h * t + 0.05, f + 0.005], 0.012, 6, true);
  const hx = x - hinge * (w / 2 - 0.06), hy = y + h * 0.5;
  m.hose([[hx, hy - 0.08, f], [hx, hy - 0.07, f - 0.04], [hx, hy + 0.07, f - 0.04], [hx, hy + 0.08, f]], 0.009, 0.009, 6);
}

/** Large louvred feeder pillar of the kind beside the gantry. */
function cabinet(m: Kit) {
  m.fin('concrete', CONC); m.block(0, -0.3, 0, 1.7, 0.5, 0.8, 0.03);
  m.fin('paint', 0x7f868a); m.block(0, 0.2, 0, 1.5, 1.35, 0.6, 0.015);
  m.fin('paint', GREY, 0.1); m.block(0, 1.55, 0, 1.66, 0.1, 0.76, 0.025, '');
  m.block(0, 1.64, 0, 1.5, 0.04, 0.6, 0.02);
  for (const s of [-1, 1]) door(m, s * 0.365, 0.27, -0.3, 0.71, 1.22, s, GREY, 22);
  louvres(m, -0.35, 0.5, 0.3, 0.5, 10, 1, GREY); louvres(m, 0.35, 0.5, 0.3, 0.5, 10, 1, GREY);
  m.fin('plastic', 0xd8b020); m.rbox([0.365, 1.36, -0.327], [0.07, 0.05, 0.003], 0.001, undefined, '+z');
  m.fin('rubber', 0x151515); m.rbox([0.365, 1.36, -0.331], [0.04, 0.012, 0.002], 0.001, undefined, '+z');
}
/** Narrow stainless roadside cabinet. */
function pillar(m: Kit) {
  m.fin('concrete', CONC); m.block(0, -0.3, 0, 0.7, 0.45, 0.5, 0.025);
  m.fin('steel', 0xa4a8aa); m.block(0, 0.15, 0, 0.58, 1.05, 0.38, 0.012);
  m.block(0, 1.2, 0, 0.64, 0.05, 0.44, 0.015, '');
  door(m, 0, 0.22, -0.19, 0.5, 0.9, 1, 0xa0a5a8, 6);
}
/** Stacked controller box on a post. */
function postBoxCab(m: Kit) {
  m.fin('concrete', CONC); m.block(0, -0.3, 0, 0.5, 0.4, 0.5, 0.02);
  m.fin('galv', GALV); m.block(0, 0.1, 0, 0.14, 0.7, 0.14, 0.01);
  m.fin('paint', 0xb4b8b6); m.block(0, 0.8, 0, 0.5, 0.55, 0.4, 0.02, '');
  m.fin('paint', 0x8e9496); m.block(0, 1.35, 0, 0.44, 0.04, 0.34, 0.005, '-y+y');
  m.fin('paint', 0xc0c2bc); m.block(0, 1.39, 0, 0.52, 0.45, 0.42, 0.025, '');
  door(m, 0, 0.85, -0.2, 0.42, 0.45, -1, 0xb4b8b6, 0);
  m.fin('glass', 0x20262a); m.rbox([0, 1.62, -0.212], [0.12, 0.08, 0.004], 0.002, undefined, '+z');
}

/** Red pillar hydrant with twin capped outlets and chains. */
function hydrant(m: Kit) {
  const R = 0xb02a2c;
  m.fin('concrete', CONC); m.block(0, -0.25, 0, 0.5, 0.28, 0.5, 0.02);
  m.fin('paint', R, 0.1);
  m.turn(0, 0, [[0.15, 0.03], [0.15, 0.055], [0.14, 0.065], [0.1, 0.08], [0.085, 0.13], [0.08, 0.4], [0.08, 0.58], [0.1, 0.59], [0.1, 0.62], [0.09, 0.63], [0.1, 0.7], [0.095, 0.76], [0.07, 0.81], [0.03, 0.84], [0.025, 0.88], [0, 0.885]], 18);
  for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.78, c = Math.cos(a), s = Math.sin(a); m.beam([c * 0.13, 0.065, s * 0.13], [c * 0.08, 0.15, s * 0.08], 0.015, 0.03, 0.004, [c, 0, s]); }
  for (const s of [-1, 1]) {
    m.spin([0, 0.7, 0], [[0.07, 0.06], [0.06, 0.12], [0.06, 0.16], [0.075, 0.165], [0.075, 0.2], [0.06, 0.215], [0.025, 0.22], [0.025, 0.25], [0, 0.25]], 12, [s, 0, 0]);
    m.hose(cubic([s * 0.19, 0.63, 0], [s * 0.2, 0.45, 0], [s * 0.1, 0.45, 0], [s * 0.08, 0.55, 0], 8), 0.008, 0.008, 5);
  }
  m.fin('paint', 0xd8d4cc); for (let i = -2; i <= 2; i++) m.spin([0, 0, 0], [[0.102, 0.685], [0.101, 0.715]], 1, [0, 1, 0], i * 0.2 - 0.06, i * 0.2 + 0.06);
}

/** Louvred garden bollard light. */
function glowPost(m: Kit) {
  m.fin('paint', 0x2a2c2e, 0.1); m.turn(0, 0, [[0.06, -0.2], [0.055, 0.42]], 8);
  m.fin('glow', 0xffc48c, 0, 3); m.turn(0, 0, [[0.045, 0.42], [0.045, 0.62]], 6);
  m.fin('paint', 0x2a2c2e, 0.2);
  for (let i = 0; i < 4; i++) { const y = 0.42 + i * 0.055; m.turn(0, 0, [[0.045, y + 0.01], [0.1, y], [0.05, y + 0.035]], 8); }
  m.turn(0, 0, [[0.1, 0.63], [0, 0.665]], 8);
}

/** Share bicycle standing along Z. */
export function bike(m: Kit, x: number, z: number, col: number, lean: number) {
  const P = (y: number, w: number, o = 0) => [x + o + y * lean, y, z + w];
  const U = [0, 0, 1], W = [lean, 1, 0];
  for (const w of [-0.52, 0.52]) {
    m.fin('rubber', 0x1c1c1c); m.ring(P(0.31, w), 0.29, 0.022, U, W, 16, 4);
    m.fin('paint', col); m.ring(P(0.31, w), 0.26, 0.012, U, W, 12, 3);
    for (let i = 0; i < 4; i++) { const a = i * 1.5708; m.rod(P(0.31, w), P(0.31 + Math.sin(a) * 0.26, w + Math.cos(a) * 0.26), 0.008, 3); }
  }
  m.fin('paint', col, 0.1);
  m.hose([P(0.95, -0.36), P(0.6, -0.25), P(0.36, -0.05), P(0.32, 0.08)], 0.028, 0.028, 6);
  m.rod(P(0.32, 0.08), P(0.85, 0.22), 0.024, 6); m.rod(P(0.32, 0.08), P(0.31, 0.52), 0.018, 5); m.rod(P(0.6, 0.15), P(0.31, 0.52), 0.014, 5);
  m.rod(P(0.31, -0.52), P(1.02, -0.34), 0.02, 6);
  m.rod(P(0.36, 0.1, 0.04), P(0.33, 0.5, 0.04), 0.035, 4);
  m.fin('rubber', 0x202020);
  m.hose([P(1.02, -0.26, -0.28), P(1.04, -0.34, -0.15), P(1.04, -0.34, 0.15), P(1.02, -0.26, 0.28)], 0.014, 0.014, 5);
  m.rbox(P(0.88, 0.23), [0.08, 0.035, 0.12], 0.03, undefined, '');
  // wire basket
  m.fin('iron', 0x3a3a3a);
  const c = P(0.86, -0.53), K = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [c[0] + i * 0.15, c[2] + j * 0.11]);
  for (let i = 0; i < 4; i++) {
    const [ax, az] = K[i], [bx, bz] = K[(i + 1) % 4];
    for (const h of [-0.09, 0, 0.09]) m.rod([ax, c[1] + h, az], [bx, c[1] + h, bz], 0.007, 3);
    m.rod([ax, c[1] - 0.09, az], [ax, c[1] + 0.09, az], 0.007, 3);
  }
}
/** Painted parking box with share bicycles. */
function bikes(m: Kit) {
  m.fin('paint', 0xd8a81c, 0.6);
  for (const s of [-1, 1]) { m.face([[-2.2, 0.015, s * 0.9], [2.2, 0.015, s * 0.9], [2.2, 0.015, s], [-2.2, 0.015, s]], [0, 1, 0]); m.face([[s * 2.1, 0.015, -0.9], [s * 2.2, 0.015, -0.9], [s * 2.2, 0.015, 0.9], [s * 2.1, 0.015, 0.9]], [0, 1, 0]); }
  [[-1.6, 0x2f6fb8, 0.06], [-0.95, 0x2f6fb8, -0.05], [-0.2, 0x3f9a4a, 0.08], [0.75, 0x2f6fb8, 0.04]].forEach(([x, c, l], i) => bike(m, x, (i % 2) * 0.12 - 0.06, c, l));
}

/** Frame of the stop pole; the printed faces come from stops.ts. */
function busFrame(m: Kit) {
  m.fin('concrete', CONC); m.block(0, -0.25, 0, 0.76, 0.3, 0.3, 0.02);
  m.fin('galv', 0xa0a5a8, 0.1);
  for (const s of [-1, 1]) { m.block(s * 0.275, 0.05, 0, 0.07, 2.92, 0.13, 0.015); m.block(s * 0.275, 0.05, 0, 0.12, 0.02, 0.2, 0.005); }
  m.fin('paint', 0x7c8286);
  m.block(0, 1.62, 0, 0.48, 1.3, 0.09, 0.005, ''); m.block(0, 0.55, 0, 0.48, 0.98, 0.07, 0.005, '');
  m.fin('galv', 0x8e9396); m.block(0, 2.92, 0, 0.66, 0.06, 0.16, 0.015, '');
  for (const y of [1.6, 0.54, 1.52]) m.block(0, y, 0, 0.48, 0.04, 0.11, 0.008, '');
}
function taxiFrame(m: Kit) {
  m.fin('galv', GALV);
  for (const s of [-1, 1]) { m.turn(s * 0.3, 0, [[0.04, -0.3], [0.04, 1], [0.04, 2.1]], 10); m.fin('concrete', CONC); m.turn(s * 0.3, 0, [[0.12, -0.2], [0.12, 0.03], [0.04, 0.05]], 10); m.fin('galv', GALV); }
  m.fin('paint', 0x2a2c2c); m.block(0, 2.05, 0, 0.94, 0.74, 0.06, 0.012, '');
}

const BUILD: Record<KitKind | 'busFrame' | 'taxiFrame', (m: Kit) => void> = {
  kLamp: (m) => lamp(m, false), kLampTwin: (m) => lamp(m, true), kFoot: footLamp, kBollard: bollard, kStone: stone,
  kBin: (m) => bin(m), kRecycle: recycle, kCabinet: cabinet, kPillar: pillar, kController: postBoxCab, kHydrant: hydrant, kGlow: glowPost, kBikes: bikes,
  busFrame, taxiFrame,
};
export type KitModel = keyof typeof BUILD;
const cache = new Map<string, MeshData>();
export function kitMesh(k: KitModel, coarse = false) {
  const key = coarse ? k + ':far' : k;
  let g = cache.get(key);
  if (!g) {
    const m = new Kit(coarse, coarse && k !== 'kBikes'); BUILD[k](m);
    g = bakeAO(m.build(), coarse || k === 'kBikes' ? 0.05 : 0.025, k === 'kCabinet' ? 0.6 : 0.4);
    if (k === 'kLamp' || k === 'kLampTwin' || k === 'kFoot') markColumn(g, k === 'kFoot' ? 4.3 : LAMP_H);
    cache.set(key, g);
  }
  return g;
}
