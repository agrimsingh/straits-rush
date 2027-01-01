import { MeshBuilder, type MeshData } from '../kit/mesh';
import { SURFACES, SURFACE_NAMES, type SurfaceName } from '../kit/surfaces';
import { FIN, type FinishName } from './kit-finish';
import { arm, bike, bin, bolts, door, head, kitMesh, louvres, type KitModel } from './kit-models';
import { bakeAO, cubic, Kit, markColumn } from './kit-shape';
import { buildLamp } from './lamps';
import { isLamp, LAMPS, type LampKind, type LampSpec } from './specs';

// Citywide additions to the detailed kit: the lamp families and street objects of each district.

const GALV = 0xa4a9ac, IRON = 0x2e3532, CONC = 0xa29e96, STEEL = 0xb4b8ba, WOOD = [0x7c5a3e, 0x6e4f36, 0x86644a];

// ---------------------------------------------------------------- lamps

/** Column with plinth, bolted flange and service door. */
function column(m: Kit, top: number, r0: number, r1: number, f: FinishName, col: number) {
  m.fin('concrete', CONC); m.turn(0, 0, [[r0 * 2.3, -0.4], [r0 * 2.2, 0.08], [r0 * 2, 0.11], [0, 0.11]], 10);
  m.fin('galv', 0x80858a, 0.3); m.turn(0, 0, [[r0 * 1.8, 0.11], [r0 * 1.8, 0.14], [r0, 0.14]], 12);
  if (!m.coarse) bolts(m, r0 * 1.45, 0.14, 4, 0.018);
  m.fin(f, col, 0.05);
  const mid = r0 + (r1 - r0) * 0.25;
  m.turn(0, 0, [[r0 * 1.12, 0.14], [r0 * 1.1, 0.6], [r0 * 1.06, 1.35], [r0, 1.42], [mid, 3.5], [r1, top], [0, top + 0.03]], 12);
  m.fin(f, col, 0.25); m.ao = 0.85; m.rbox([0, 0.85, r0 * 1.08], [0.05, 0.22, 0.014], 0.006, undefined, '-z'); m.ao = 1;
  m.fin('plastic', 0xd8d8d0); m.rbox([0, 2.3, -r0], [0.045, 0.08, 0.006], 0.003, undefined, '+z');
}

function roadLamp(m: Kit, k: LampKind) {
  const L: LampSpec = LAMPS[k], { h, reach: R } = L, dirs = L.arms === 2 ? [1, -1] : [1];
  if (k === 'bayBraced' || k === 'bayTwin') {
    column(m, h + 1.3, 0.12, 0.05, 'paint', 0xb8bcbe);
    m.fin('paint', 0xa02c36, 0.15); m.turn(0, 0, [[0.2, -0.2], [0.2, 0.3], [0.18, 0.36], [0.175, 1.72], [0.15, 1.8], [0.1, 1.82]], 12);
    m.fin('paint', 0xb8bcbe);
    m.turn(0, 0, [[0.09, h - 0.05], [0.09, h + 0.22]], 10);
    for (const d of dirs) {
      m.fin('paint', 0xb8bcbe);
      m.rod([0, h + 0.08, 0], [0, h + 0.1, -d * (R - 0.3)], 0.05, 10, false, 0.04);
      m.rod([0, h + 1.0, 0], [0, h + 0.13, -d * (R - 0.7)], 0.02, 6);
      m.hose(cubic([0, h - 0.9, 0], [0, h - 0.3, -d * 0.1], [0, h + 0.05, -d * 0.6], [0, h + 0.07, -d * (R - 0.9)], 8), 0.028, 0.022, 6);
      if (!m.coarse) m.rod([0, h + 0.1, -d * (R - 0.75)], [0, h + 0.1, -d * (R - 0.65)], 0.058, 8);
      head(m, h + 0.1, -d * (R - 0.4), d);
    }
    return;
  }
  if (k === 'civic') {
    const col = 0x3a4540;
    column(m, h + 0.2, 0.11, 0.07, 'iron', col);
    m.fin('galv', 0x9c8452); m.turn(0, 0, [[0.125, 1.4], [0.125, 1.47]], 12);
    m.fin('iron', col);
    m.rod([0, h - 0.1, 0.5], [0, h + 0.25, -R - 0.3], 0.05, 10, true, 0.04);
    m.hose(cubic([0, h - 1.3, 0], [0, h - 0.5, -0.1], [0, h - 0.1, -R * 0.3], [0, h + 0.1, -R * 0.6], 10), 0.032, 0.024, 8);
    if (!m.coarse) m.ring([0, h - 0.28, -0.3], 0.2, 0.014, [0, 0, 1], [0, 1, 0], 12, 4);
    m.rod([0, h + 0.22, -R], [0, h - 0.05, -R], 0.02, 5);
    m.turn(0, -R, [[0, h - 0.3], [0.34, h - 0.3], [0.34, h - 0.27], [0.1, h - 0.04], [0, h - 0.02]], 12);
    m.fin('glow', L.color, 0, 7); m.turn(0, -R, [[0, h - 0.42], [0.2, h - 0.42], [0.26, h - 0.3]], 10);
    return;
  }
  const mast = k.startsWith('mast'), s = Math.max(h / 10, 0.85);
  column(m, h - (mast ? 0 : 0.6), mast ? 0.14 : 0.1 * s, mast ? 0.08 : 0.06, 'galv', GALV);
  if (!mast) { m.fin('paint', 0x2f5d8a); m.turn(0, 0, [[0.104 * s, 2.5], [0.104 * s, 2.58]], 12); }
  else { m.fin('galv', 0x55595c); m.rbox([0, 2.7, 0.15], [0.06, 0.1, 0.03], 0.008, undefined, '-z'); }
  for (const d of dirs) {
    m.fin('galv', GALV);
    arm(m, h - 1.1, h + 0.1, R - 0.35, d, mast ? 0.065 : 0.05, 0.04, 1.3);
    head(m, h + 0.1, -d * (R - 0.4), d);
  }
  if (L.low) {
    m.fin('galv', GALV); m.rod([0, 5.2, 0], [0, 5.3, 0.8], 0.035, 6);
    m.fin('galv', 0x8a9092); m.turn(0, 0.95, [[0, 5.25], [0.26, 5.25], [0.2, 5.34], [0, 5.35]], 12);
    m.fin('glow', 0xffe2bc, 0, 5); m.turn(0, 0.95, [[0, 5.22], [0.17, 5.22], [0.19, 5.25]], 10);
  }
}

/** Four-sided lantern with corner bars and a finial. */
function lanternHead(m: Kit, y: number, z: number, light: number) {
  const a = Math.PI / 4, b = a + Math.PI * 2;
  m.fin('iron', IRON, 0.1);
  m.spin([0, 0, z], [[0, y - 0.08], [0.08, y - 0.08], [0.14, y + 0.02]], 4, [0, 1, 0], a, b, 2);
  m.spin([0, 0, z], [[0, y + 0.44], [0.28, y + 0.44], [0.28, y + 0.47], [0.12, y + 0.58], [0.04, y + 0.68]], 4, [0, 1, 0], a, b, 2);
  m.turn(0, z, [[0.04, y + 0.66], [0.035, y + 0.72], [0, y + 0.82]], 6);
  if (!m.coarse) for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) m.rod([i * 0.098, y + 0.02, z + j * 0.098], [i * 0.155, y + 0.44, z + j * 0.155], 0.012, 4);
  m.fin('glow', light, 0, 5); m.spin([0, 0, z], [[0.135, y + 0.02], [0.215, y + 0.44]], 4, [0, 1, 0], a, b, 2);
}
/** Fluted cast-iron post. */
function ironPost(m: Kit, top: number, r: number) {
  m.fin('iron', IRON, 0.1);
  m.turn(0, 0, [[r, -0.3], [r, 0.12], [r * 0.85, 0.18], [r * 0.8, 0.7], [r * 0.92, 0.74], [r * 0.92, 0.79], [r * 0.7, 0.84], [r * 0.5, 1.1], [r * 0.42, 1.15], [r * 0.32, top]], 10);
  m.turn(0, 0, [[r * 0.55, 1.12], [r * 0.55, 1.17], [r * 0.4, 1.19]], 10);
  if (!m.coarse) for (let i = 0; i < 8; i++) { const a = i * 0.785, c = Math.cos(a) * r * 0.82, s = Math.sin(a) * r * 0.82; m.rod([c, 0.2, s], [c * 0.96, 0.68, s * 0.96], 0.014, 3); }
}
function heritage(m: Kit) {
  const { h, reach: R, color } = LAMPS.heritage;
  ironPost(m, h - 0.7, 0.17);
  m.turn(0, 0, [[0.055, h - 0.95], [0.08, h - 0.9], [0.08, h - 0.84], [0.05, h - 0.8]], 10);
  m.hose(cubic([0, h - 0.8, 0], [0, h + 0.5, 0], [0, h + 0.6, -R], [0, h + 0.4, -R], 16), 0.05, 0.03, 10);
  m.hose(cubic([0, h - 1.3, 0], [0, h - 0.5, -0.1], [0, h - 0.3, -0.5], [0, h + 0.3, -0.45], 10), 0.018, 0.018, 6);
  if (!m.coarse) m.ring([0, h - 0.2, -0.2], 0.13, 0.012, [0, 0, 1], [0, 1, 0], 12, 4);
  lanternHead(m, h - 0.35, -R, color);
}
function lantern(m: Kit) {
  const { h, color } = LAMPS.lantern;
  ironPost(m, h - 0.4, 0.15);
  m.rod([-0.22, h - 0.7, 0], [0.22, h - 0.7, 0], 0.015, 4);
  lanternHead(m, h - 0.3, 0, color);
}
/** Post-top footway lamp with a mushroom cap. */
function postTop(m: Kit) {
  const { h, color } = LAMPS.foot, col = 0x5e6366;
  m.fin('paint', col, 0.1); m.turn(0, 0, [[0.12, -0.3], [0.12, 0.03], [0.08, 0.04], [0.07, 1.2], [0.06, h - 0.45], [0.09, h - 0.4]], 10);
  m.fin('glow', color, 0, 5); m.turn(0, 0, [[0.08, h - 0.4], [0.14, h]], 10);
  m.fin('paint', col); m.turn(0, 0, [[0, h], [0.25, h], [0.25, h + 0.03], [0.14, h + 0.09], [0, h + 0.1]], 12);
}

// ---------------------------------------------------------------- bollards and bins

function steelBollard(m: Kit) {
  m.fin('steel', STEEL, 0.1); m.turn(0, 0, [[0.1, -0.2], [0.1, 0.012], [0.065, 0.02], [0.065, 0.74]], 12);
  m.fin('rubber', 0x2a2c2e); m.turn(0, 0, [[0.066, 0.74], [0.066, 0.79]], 12);
  m.fin('steel', STEEL); m.turn(0, 0, [[0.065, 0.79], [0.065, 0.87], [0.05, 0.9], [0, 0.9]], 12);
}
/** Plain galvanised bollard of the outer districts. */
function plainBollard(m: Kit) {
  m.fin('galv', 0x8c9194, 0.2); m.turn(0, 0, [[0.075, -0.2], [0.075, 0.66]], 10);
  m.fin('plastic', 0xc8a020); m.turn(0, 0, [[0.077, 0.66], [0.077, 0.76]], 10);
  m.fin('galv', 0x8c9194, 0.3); m.turn(0, 0, [[0.075, 0.76], [0.075, 0.84], [0.055, 0.885], [0, 0.9]], 10);
}
/** Bus stop bollard with yellow chevrons. */
function chevron(m: Kit) {
  m.fin('galv', 0x7c8082, 0.2); m.turn(0, 0, [[0.08, -0.2], [0.08, 0.48]], 10);
  m.fin('rubber', 0x1c1c1c); m.turn(0, 0, [[0.082, 0.48], [0.082, 0.78]], 10);
  m.fin('galv', 0x7c8082, 0.3); m.turn(0, 0, [[0.08, 0.78], [0.08, 0.83], [0.06, 0.88], [0, 0.9]], 10);
  m.fin('plastic', 0xd8a020);
  if (m.coarse) { m.turn(0, 0, [[0.085, 0.58], [0.085, 0.68]], 10); return; }
  for (let i = 0; i < 4; i++) for (const y of [0.5, 0.64]) for (const s of [-1, 1]) {
    const a = i * 1.5708, P = (u: number, v: number) => [Math.cos(a + u) * 0.087, v, Math.sin(a + u) * 0.087];
    m.face([P(0, y), P(s * 0.6, y + 0.05), P(s * 0.6, y + 0.1), P(0, y + 0.05)], [Math.cos(a + s * 0.3), 0, Math.sin(a + s * 0.3)]);
  }
}
/** Turned granite bollard. */
function granite(m: Kit) {
  m.fin('stone', 0x9a968f); m.turn(0, 0, [[0.21, -0.25], [0.21, 0.1], [0.18, 0.14], [0.17, 0.6], [0.19, 0.63], [0.19, 0.67], [0.15, 0.7], [0.1, 0.77], [0, 0.8]], 12);
}
/** Square slatted bin of the civic and garden districts. */
function slatBin(m: Kit, slat: FinishName, col: number) {
  m.fin('iron', 0x2c2f31); m.block(0, -0.15, 0, 0.44, 0.95, 0.44, 0.01);
  m.fin(slat, col, 0.1);
  for (let i = -2; i <= 2; i++) {
    if (m.coarse && i) continue;
    const w = m.coarse ? 0.46 : 0.075;
    for (const s of [-1, 1]) { m.block(i * 0.095, 0.1, s * 0.235, w, 0.52, 0.03, 0.006, s < 0 ? '+z-y' : '-z-y'); m.block(s * 0.235, 0.1, i * 0.095, 0.03, 0.52, w, 0.006, s < 0 ? '+x-y' : '-x-y'); }
  }
  m.fin('iron', 0x34383a, 0.2);
  for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) m.block(i * 0.2, 0.8, j * 0.2, 0.05, 0.14, 0.05, 0.005, '-y+y');
  m.block(0, 0.93, 0, 0.52, 0.06, 0.52, 0.02, '');
}
/** Blue commingled recycling bin with a hinged lid. */
function blueBin(m: Kit) {
  m.fin('plastic', 0x2c5c9a, 0.2); m.block(0, 0.06, 0, 0.62, 0.92, 0.66, 0.04);
  m.fin('plastic', 0x24508a, 0.3); m.block(0, 0.97, 0, 0.68, 0.07, 0.72, 0.02, '');
  m.fin('rubber', 0x151515); m.rbox([0, 0.82, -0.332], [0.2, 0.04, 0.004], 0.002, undefined, '+z');
  for (const s of [-1, 1]) m.spin([s * 0.3, 0.1, 0.25], [[0.1, -0.03], [0.1, 0.03], [0, 0.03]], 10, [s, 0, 0]);
  m.fin('plastic', 0xd0d0c8); m.rbox([0, 0.55, -0.332], [0.16, 0.12, 0.004], 0.002, undefined, '+z');
}

// ---------------------------------------------------------------- seating

function slats(m: Kit, w: number, cols: number[]) {
  if (m.coarse) {
    m.fin('wood', cols[0]); m.block(0, 0.42, 0, w, 0.04, 0.46, 0.01, ''); m.block(0, 0.56, 0.25, w, 0.28, 0.035, 0.01, '');
    return;
  }
  for (let i = 0; i < 5; i++) { m.fin('wood', cols[i % cols.length]); m.block(0, 0.42, -0.19 + i * 0.095, w, 0.04, 0.08, 0.008, ''); }
  for (let i = 0; i < 3; i++) { m.fin('wood', cols[(i + 1) % cols.length]); m.block(0, 0.56 + i * 0.1, 0.24 + i * 0.015, w, 0.085, 0.035, 0.008, ''); }
}
/** Park bench on cast-iron ends. */
function bench(m: Kit) {
  m.fin('iron', IRON, 0.15);
  for (const x of [-0.75, 0.75]) {
    m.beam([x, -0.1, -0.2], [x, 0.64, -0.18], 0.05, 0.05); m.beam([x, -0.1, 0.26], [x, 0.86, 0.3], 0.05, 0.05);
    m.beam([x, 0.4, -0.22], [x, 0.4, 0.28], 0.05, 0.05); m.beam([x, 0.64, -0.24], [x, 0.64, 0.29], 0.06, 0.03);
  }
  slats(m, 1.8, WOOD);
}
/** Backless timber seat on a granite plinth. */
function plinthBench(m: Kit) {
  m.fin('stone', 0x8e8a84); m.block(0, -0.2, 0, 2.1, 0.58, 0.46, 0.02);
  m.fin('iron', 0x2a2a2a); m.block(0, 0.38, 0, 2.2, 0.03, 0.5, 0.005, '-y+y');
  if (m.coarse) { m.fin('wood', WOOD[0]); m.block(0, 0.41, 0, 2.3, 0.05, 0.56); return; }
  for (let i = 0; i < 6; i++) { m.fin('wood', WOOD[i % 3]); m.block(0, 0.41, -0.24 + i * 0.096, 2.3, 0.05, 0.08, 0.008, ''); }
}
/** Waterfront bench on stainless frames. */
function bayBench(m: Kit) {
  m.fin('steel', STEEL);
  for (const x of [-0.95, 0, 0.95]) {
    m.beam([x, -0.1, -0.2], [x, 0.41, -0.2], 0.04, 0.05); m.beam([x, -0.1, 0.24], [x, 0.84, 0.3], 0.04, 0.05); m.beam([x, 0.4, -0.22], [x, 0.4, 0.27], 0.04, 0.04);
  }
  slats(m, 2.3, [0x8a6a4c, 0x7e5f44]);
}

// ---------------------------------------------------------------- services

function cabinet(m: Kit, w: number, h: number, col: number) {
  const d = 0.5;
  m.fin('concrete', CONC); m.block(0, -0.25, 0, w + 0.14, 0.4, d + 0.14, 0.025);
  m.fin('paint', col, 0.1); m.ao = 0.85; m.block(0, 0.15, 0, w, h - 0.2, d, 0.012); m.ao = 1;
  m.block(0, h - 0.05, 0, w + 0.1, 0.07, d + 0.1, 0.02, '');
  const n = w > 0.9 ? 2 : 1, dw = (w - 0.08) / n;
  for (let i = 0; i < n; i++) door(m, (i - (n - 1) / 2) * (dw + 0.01), 0.22, -d / 2, dw, h - 0.36, i ? 1 : -1, col, 6);
  if (n === 2) louvres(m, 0, 0.5, d / 2, w * 0.5, 6, 1, col);
  m.fin('plastic', 0xb83a2a); m.rbox([n === 2 ? -dw / 2 : 0, h - 0.35, -d / 2 - 0.027], [0.07, 0.045, 0.003], 0.001, undefined, '+z');
}
/** Local pillar hydrant with a squared head. */
function hydrant(m: Kit) {
  const R = 0xb8302c;
  m.fin('concrete', CONC); m.turn(0, 0, [[0.26, -0.2], [0.26, 0.03], [0, 0.03]], 8);
  m.fin('paint', R, 0.12);
  m.turn(0, 0, [[0.17, 0.03], [0.17, 0.07], [0.11, 0.1], [0.1, 0.3], [0.1, 0.58]], 14);
  m.block(0, 0.57, 0, 0.24, 0.21, 0.24, 0.025, '');
  m.turn(0, 0, [[0.11, 0.78], [0.07, 0.83], [0.03, 0.84], [0.03, 0.87], [0, 0.875]], 12);
  for (const s of [-1, 1]) {
    m.spin([0, 0.68, 0], [[0.055, 0.1], [0.055, 0.22], [0.075, 0.225], [0.075, 0.28], [0.03, 0.29], [0.03, 0.31], [0, 0.31]], 10, [s, 0, 0]);
    m.hose(cubic([s * 0.26, 0.61, 0], [s * 0.26, 0.46, 0], [s * 0.14, 0.46, 0], [s * 0.1, 0.52, 0], 6), 0.008, 0.008, 4);
  }
  m.fin('plastic', 0xdcd8d0);
  if (!m.coarse) for (const s of [-1, 1]) for (const [x, w] of [[-0.07, 0.008], [-0.03, 0.014], [0.015, 0.014], [0.06, 0.012]]) {
    const z = s * 0.122; m.face([[x - w, 0.65, z], [x + w, 0.65, z], [x + w, 0.71, z], [x - w, 0.71, z]], [0, 0, s]);
  }
}
function postBox(m: Kit) {
  m.fin('paint', 0xc8c8c4, 0.1); m.block(0, -0.2, 0, 0.3, 0.75, 0.25, 0.01);
  m.fin('paint', 0xd4d4d0, 0.1); m.block(0, 0.55, 0, 0.62, 0.92, 0.45, 0.035, '');
  m.block(0, 1.36, -0.26, 0.56, 0.03, 0.08, 0.01, '+z');
  const P = (f: FinishName, c: number, x: number, y: number, w: number, h: number) => { m.fin(f, c); m.face([[x - w / 2, y, -0.228], [x + w / 2, y, -0.228], [x + w / 2, y + h, -0.228], [x - w / 2, y + h, -0.228]], [0, 0, -1]); };
  P('plastic', 0x2a4c9a, -0.04, 0.9, 0.26, 0.14); P('rubber', 0x151515, -0.12, 1.3, 0.26, 0.04); P('rubber', 0x151515, 0.19, 1.3, 0.14, 0.04);
  P('plastic', 0x3a64b8, -0.12, 1.16, 0.26, 0.09); P('plastic', 0x808080, 0.08, 0.68, 0.01, 0.6);
  for (let i = 0; i < 3; i++) P('plastic', 0xb84040, -0.22 + i * 0.22, 0.6, 0.1, 0.05);
}
function rack(m: Kit) {
  m.fin('steel', STEEL);
  for (let i = 0; i < 4; i++) { const x = -1.8 + i * 1.2; m.hose([[x, -0.1, -0.4], [x, 0.65, -0.4], [x, 0.8, -0.25], [x, 0.8, 0.25], [x, 0.65, 0.4], [x, -0.1, 0.4]], 0.025, 0.025, 6); }
  bike(m, -1.65, 0, 0x2f6fb8, 0.05); bike(m, 0.75, 0.05, 0x8a3030, -0.05);
}
function cones(m: Kit) {
  for (const x of [-1.1, 0, 1.1]) {
    m.fin('rubber', 0x202020); m.block(x, -0.05, 0, 0.36, 0.09, 0.36, 0.01);
    m.fin('plastic', 0xd85a1a); m.turn(x, 0, [[0.14, 0.04], [0.09, 0.36]], 10);
    m.fin('plastic', 0xd8d8d8); m.turn(x, 0, [[0.09, 0.36], [0.066, 0.51]], 10);
    m.fin('plastic', 0xd85a1a); m.turn(x, 0, [[0.066, 0.51], [0.03, 0.74], [0, 0.74]], 10);
  }
}
function roadwork(m: Kit) {
  for (const [x, c] of [[-0.6, 0xb83c2c], [0.6, 0xd0ccc4]]) {
    m.fin('plastic', c, 0.2); m.block(x, -0.1, 0, 1.16, 0.36, 0.5, 0.05); m.block(x, 0.24, 0, 1.16, 0.66, 0.26, 0.05);
    for (const o of [-0.35, 0, 0.35]) m.block(x + o, 0.3, 0, 0.08, 0.5, 0.32, 0.01, '-y');
    m.fin('glow', 0xffa020, 0, 3); m.block(x, 0.9, 0, 0.14, 0.14, 0.08, 0.03);
  }
}
function mirror(m: Kit) {
  m.fin('galv', GALV); m.turn(0, 0.06, [[0.04, -0.3], [0.04, 2.6], [0, 2.6]], 8);
  m.fin('plastic', 0xd87020); m.spin([0, 2.45, 0.04], [[0, 0], [0.36, 0], [0.37, 0.1], [0.32, 0.11]], 16, [0, 0, -1]);
  m.fin('steel', 0xc8ccce); m.spin([0, 2.45, 0.04], [[0.32, 0.1], [0.2, 0.15], [0, 0.17]], 16, [0, 0, -1]);
}
function fountain(m: Kit) {
  m.fin('steel', STEEL); m.turn(0, 0, [[0.14, -0.2], [0.14, 0.02], [0.1, 0.03], [0.1, 0.85], [0.24, 0.97], [0.22, 0.98], [0.14, 0.91], [0, 0.91]], 14);
  m.hose([[0.15, 0.95, 0], [0.15, 1.02, 0], [0.11, 1.03, 0]], 0.012, 0.012, 5);
}
function lifeRing(m: Kit) {
  m.fin('concrete', CONC); m.block(0, -0.2, 0.06, 0.3, 0.26, 0.3, 0.02);
  m.fin('galv', 0x9a9c98); m.block(0, 0, 0.06, 0.1, 1.5, 0.1, 0.01);
  const n = 12, P = (i: number) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * 0.28, 1.1 + Math.sin(a) * 0.28, -0.06]; };
  for (let i = 0; i < n; i++) { m.fin('plastic', i % 3 ? 0xd86020 : 0xd8d8d8); m.rod(P(i), P(i + 1), 0.06, 6); }
}
function totem(m: Kit) {
  m.fin('concrete', CONC); m.block(0, -0.2, 0, 0.85, 0.3, 0.35, 0.02);
  m.fin('paint', 0x3e4448, 0.1); m.block(0, 0.1, 0, 0.7, 2.5, 0.2, 0.025);
}
/** Slim deck light facing -Z. */
function deckLight(m: Kit) {
  m.fin('paint', 0x34383a, 0.1); m.block(0, -0.2, 0, 0.12, 0.8, 0.1, 0.012);
  m.fin('glow', 0xffc080, 0, 3); m.face([[-0.03, 0.12, -0.053], [0.03, 0.12, -0.053], [0.03, 0.52, -0.053], [-0.03, 0.52, -0.053]], [0, 0, -1]);
}

// ---------------------------------------------------------------- planters (planting comes from vegetation)

function trough(m: Kit, f: FinishName, col: number) {
  m.fin(f, col, 0.1);
  for (const s of [-1, 1]) { m.block(0, -0.25, s * 0.41, 2.4, 0.77, 0.08, 0.015); m.block(s * 1.16, -0.25, 0, 0.08, 0.77, 0.76, 0.015, '-y+z-z'); }
  m.fin('soil', 0x4a3a2c); m.face([[-1.13, 0.45, -0.38], [1.13, 0.45, -0.38], [1.13, 0.45, 0.38], [-1.13, 0.45, 0.38]], [0, 1, 0]);
}
function pot(m: Kit, x: number, z: number, r: number, t: number, f: FinishName, col: number) {
  m.fin(f, col, 0.1);
  m.turn(x, z, [[r * 0.62, -0.15], [r * 0.68, 0.06], [r * 0.88, t * 0.45], [r, t - 0.12], [r * 1.1, t - 0.08], [r * 1.1, t], [r * 0.95, t], [r * 0.93, t - 0.08]], 14);
  m.fin('soil', 0x4a3a2c); m.turn(x, z, [[r * 0.95, t - 0.07], [0, t - 0.05]], 10);
}
/** Where planting sits in each pot row: [x, z, radius, top]. */
export const POTS = [[-1.35, 0.05, 0.42, 0.68], [0.02, -0.06, 0.46, 0.76], [1.5, 0.03, 0.38, 0.62]];

const BUILD: Record<string, (m: Kit) => void> = {
  heritage, lantern, postTop, steelBollard, plainBollard, chevron, granite, blueBin, bench, plinthBench, bayBench, hydrant, postBox, rack, cones, roadwork, mirror, fountain, lifeRing, totem, deckLight,
  greenBin: (m) => bin(m, 0, 0x3a6a48), blackBin: (m) => bin(m, 0, 0x2c302e),
  woodBin: (m) => slatBin(m, 'wood', 0x7c5a3e), greyBin: (m) => slatBin(m, 'paint', 0x8a8e90),
  beigeCab: (m) => cabinet(m, 1.2, 1.5, 0xb0ac9a), greenCab: (m) => cabinet(m, 1.2, 1.5, 0x4a6450), greyCab: (m) => cabinet(m, 1.2, 1.5, 0x9da4a8),
  beigeCabS: (m) => cabinet(m, 0.6, 1.15, 0xb0ac9a), greenCabS: (m) => cabinet(m, 0.6, 1.15, 0x4a6450),
  trough: (m) => trough(m, 'concrete', 0xb0aa9e), darkTrough: (m) => trough(m, 'stone', 0x5c5a58), woodTrough: (m) => trough(m, 'wood', 0x6e5440),
  roundPot: (m) => pot(m, 0, 0, 0.7, 0.56, 'concrete', 0x8e8478), clayPot: (m) => pot(m, 0, 0, 0.62, 0.62, 'clay', 0xa8684a),
  pots: (m) => POTS.forEach(([x, z, r, t], i) => pot(m, x, z, r, t, 'clay', [0xa8684a, 0xb07454, 0x965a46][i])),
};
for (const k of ['ltaSingle', 'ltaTwin', 'ltaCombo', 'ltaSmall', 'bayBraced', 'bayTwin', 'mast', 'mastTwin', 'civic'] as LampKind[]) BUILD[k] = (m) => roadLamp(m, k);

const REUSE: Record<string, KitModel> = { curved: 'kLamp', curvedTwin: 'kLampTwin', foot: 'kFoot', bollard: 'kBollard', bin: 'kBin', recycle: 'kRecycle', greyCabS: 'kPillar', bikeBox: 'kBikes', busPole: 'busFrame', taxi: 'taxiFrame' };
const CONVERT = new Set<string>(['crank', 'crankTwin', 'promenade']);
export const CITY_MODELS = [...Object.keys(BUILD), ...Object.keys(REUSE), ...CONVERT];

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const MAP = SURFACE_NAMES.map((n: SurfaceName) => {
  const s = SURFACES[n] as { color: number; metal: number };
  const f: FinishName = n === 'nightGlow' || n === 'glow' ? 'glow' : /concrete|granite|stone/.test(n) ? 'concrete' : n === 'timber' ? 'wood' : s.metal > 0.7 ? 'steel' : s.metal > 0.3 ? 'galv' : 'paint';
  return { f: FIN[f], c: [16, 8, 0].map((b) => lin(((s.color >> b) & 255) / 255)) };
});
/** Carry a shared-material model over to the kit's finishes. */
function convert(k: LampKind, lod: 0 | 1) {
  const b = new MeshBuilder(); buildLamp(b, k, lod);
  const g = b.build();
  for (let i = 0; i < g.position.length / 3; i++) {
    const q = MAP[g.surf[i * 2]];
    for (let j = 0; j < 3; j++) g.color[i * 4 + j] *= q.c[j];
    g.surf[i * 2] = q.f; g.uv[i * 2] = 0.05; g.uv[i * 2 + 1] = g.position[i * 3 + 1];
  }
  return g;
}

const cache = new Map<string, MeshData>();
/** Geometry of a citywide model: 0 near, 1 middle, 2 distant (lamps only). */
export function cityMesh(k: string, level: 0 | 1 | 2 = 0): MeshData {
  if (level < 2 && REUSE[k]) return kitMesh(REUSE[k], level === 1);
  const key = k + level;
  let g = cache.get(key);
  if (!g) {
    if (level === 2) g = convert(k as LampKind, 1);
    else if (CONVERT.has(k)) g = convert(k as LampKind, level);
    else {
      const m = new Kit(level === 1, level === 1); BUILD[k](m);
      g = bakeAO(m.build(), level || k === 'rack' || k === 'pots' ? 0.06 : 0.035, 0.4);
    }
    if (isLamp(k) || k === 'postTop') markColumn(g, LAMPS[isLamp(k) ? k : 'foot'].h);
    cache.set(key, g);
  }
  return g;
}
