// The service wall of PARKROYAL on Pickering along Upper Hokien Street, after the desktop street dressing
// (src/world/lookdev/stretches/hokien/fronts.ts): mixed grey cladding, real openings, an escape stair and a loading bay.
import { CORE_REAR, DECK, GROUND, ORIGIN, REAR_SLOTS, REAR_X, ROT, SITE, UNDER } from '../../../src/world/landmarks/parkroyal-pickering/plan';
import { Atlas, code, F, Front, grey, hex, mulc, ROOM, sc, WARM } from './frontkit.js';

const CELLS = {
  shutter: [0, 384, 256, 288], louvre: [256, 384, 208, 288], plant: [464, 384, 192, 288], door: [656, 384, 128, 288],
  vent: [784, 384, 240, 144], cast: [784, 528, 240, 144], dock: [0, 672, 448, 288], garage: [448, 672, 576, 288],
  lobby: [0, 960, 512, 288], lounge: [512, 960, 512, 288], hose: [0, 1248, 256, 288], cabinet: [256, 1248, 256, 288], sitting: [512, 1248, 512, 288],
  foyer: [0, 1536, 512, 288], blocks: [512, 1536, 512, 288], slats: [0, 1824, 512, 224],
};
const PL = { garage: 0, dock: 1, lobby: 2, lounge: 3, sitting: 4, foyer: 5 };

const X0 = GROUND.x0, X1 = REAR_X, W0 = SITE.x0, COURSED = -35.6, D = 0.3, FL = 0.12;
const LOW = [
  ...[2.6, 5.4, 8.2, 11, 13.8].flatMap((y) => [[70.0, 70.9, y, y + 0.7, 'slit'], [71.2, 72.1, y, y + 0.7, 'slit']]),
  [67.8, 69.2, 0, 3.0, 'hose'], [57.4, 67.4, 0, 7.2, 'stair'],
  [52.8, 55.8, 1.2, 4.2, 'louvre'], [52.8, 55.8, 5.0, 6.7, 'blocks'],
  [44.4, 50.6, 0, 4.4, 'shutter'], [44.4, 50.6, 4.4, 5.9, 'vent'],
  [37.6, 40.4, 4.6, 6.3, 'vent'], [27.6, 29.0, 0, 3.0, 'door'], [26.4, 27.6, 6.2, 7.4, 'hatch'],
  [8.6, 10.8, 4.6, 6.3, 'vent'], [-9, -1.8, 0, 4.8, 'bay'], [-7.6, -3.6, 9.6, 10.8, 'window'],
  [-19.6, -17.4, 4.6, 6.3, 'vent'], [-38.0, -36.2, 0, 3.2, 'hose'],
];
const HIGH = REAR_SLOTS.filter(([a, b, y], i) => b - a < 2 || y > 20 || i % 3 !== 1).map(([a, b, y0, y1]) => [a, b, y0, y1, b - a < 2 ? 'slit' : 'slot']);

const C = Math.cos(ROT), S = Math.sin(ROT);
/** Whether a world point of the baked landmark lies in the part rebuilt here. */
export function inRear(x, y, z) {
  const dx = x - ORIGIN[0], dz = z - ORIGIN[2], lx = dx * C - dz * S, lz = dx * S + dz * C, h = y - ORIGIN[1];
  if (lx < W0 - 1 || lx > X1 + 0.2 || h > DECK + 0.3) return false;
  if (lx < X0 + 0.3) return h > -0.5 || lz > 10;
  return lz > SITE.z1 - 6.5;
}

const flat = (h, o = {}) => ({ m: code(F.flat, o.smooth ? 1 : 0), c: hex(h), ...o });
const text = (g, t, x, y, px, col, max, weight = 'bold') => { g.font = `${weight} ${px}px "Helvetica Neue", Arial, sans-serif`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, max); };

export async function buildRear() {
  const A = new Atlas(), [img, leaves] = await Promise.all([Atlas.load('lookdev/hokien/fronts.jpg'), Atlas.load('lookdev/hokien/leaves.webp')]);
  for (const [k, i] of Object.entries(PL)) A.plate(i, img, CELLS[k]);
  A.leaves(leaves);
  // Everything else keeps its place in the source sheet, moved down.
  const dy = 576 - 384;
  A.put(null, img, [0, 384, 1024, 1664 - 192], [0, 576, 1024, 1472]);
  for (const [k, r] of Object.entries(CELLS)) if (r[1] + r[3] <= 1856) A.rects[k] = [r[0], r[1] + dy, r[2], r[3]];
  A.put('slats', img, CELLS.slats, [1024, 576, 512, 224]);
  A.draw('bay', [1024, 820, 768, 84], (g, w, h) => { g.fillStyle = '#24272b'; g.fillRect(0, 0, w, h); text(g, 'Loading Bay     Max ht 4.5m', w / 2, h / 2 + 2, 56, '#e8e8e4', w - 40, '500'); });
  A.draw('park', [1024, 920, 160, 320], (g, w, h) => { g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8a020'; g.fillRect(0, 0, w, 150); g.fillStyle = '#1f4fa0'; g.fillRect(30, 22, 100, 106); text(g, 'P', w / 2, 80, 92, '#fff', 90); g.fillStyle = '#b03028'; g.fillRect(0, 150, w, 26); g.fillStyle = '#555'; for (let i = 0; i < 6; i++) g.fillRect(18, 196 + i * 18, w - 36 - (i % 3) * 18, 7); });
  A.draw('noentry', [1200, 920, 160, 160], (g, w, h) => { g.fillStyle = '#e8e8e4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b82820'; g.lineWidth = 16; g.beginPath(); g.arc(w / 2, h / 2, 62, 0, 7); g.moveTo(36, 36); g.lineTo(124, 124); g.stroke(); text(g, 'P', w / 2, h / 2 + 4, 76, '#1f4fa0', 80); });
  A.draw('brake', [1380, 920, 512, 160], (g, w, h) => { g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8b820'; for (let i = 0; i < 4; i++) { const x = 20 + i * 124; g.beginPath(); g.moveTo(x, 14); g.lineTo(x + 50, 14); g.lineTo(x + 110, h / 2); g.lineTo(x + 50, h - 14); g.lineTo(x, h - 14); g.lineTo(x + 60, h / 2); g.fill(); } });
  A.draw('exit', [1200, 1100, 240, 90], (g, w, h) => { g.fillStyle = '#1c8a4a'; g.fillRect(0, 0, w, h); text(g, 'EXIT', w / 2, h / 2 + 2, 60, '#fff', w - 30); });
  A.draw('notice', [1460, 1100, 160, 200], (g, w, h) => { g.fillStyle = '#f0eee6'; g.fillRect(0, 0, w, h); g.fillStyle = '#c03028'; g.fillRect(0, 0, w, 50); text(g, 'NOTICE', w / 2, 27, 32, '#fff', w - 20); g.fillStyle = '#444'; for (let i = 0; i < 7; i++) g.fillRect(16, 70 + i * 17, w - 32 - (i % 3) * 20, 7); });

  const K = new Front(ORIGIN, ROT);
  K.light = (p, n) => sc(WARM, (n[1] > 0.5 ? 0.1 : 0.07) + 0.12 * Math.exp(-Math.max(p[1], 0) / 4));
  const R = K.frame([0, 0, SITE.z1], [0, 0, 1]);
  const lit = (h, k = 0.5, ao = 0.8) => flat(h, { ao, g: mulc(hex(h), sc(WARM, k)) });
  const clad = { m: F.clad, c: [0.36, 0.385, 0.43], a: [0, DECK] };
  const reveal = flat(0x8c9096, { ao: 0.75 }), dark = flat(0x2a2c30, { smooth: 1 }), steel = flat(0x9a9ea4, { smooth: 1 }), concrete = flat(0x8e8c88);

  // Cladding.
  R.holed(clad, COURSED, X1, -0.5, UNDER, D, LOW);
  R.holed(clad, W0, X1, UNDER, DECK, D, HIGH);
  R.holed({ m: F.courses, c: hex(0x5a524e), a: [0.55, 0] }, X0, COURSED, -0.5, UNDER, D + 0.08, LOW);
  R.fx(dark, COURSED, D, D + 0.08, -0.5, UNDER, 1);
  R.box(concrete, W0, X1, DECK - 0.15, DECK + 0.1, -0.4, D + 0.08, 'k');
  R.fx(concrete, X1, -1, D, -0.5, DECK, 1);
  R.fx(concrete, W0, -1, D, UNDER, DECK, -1);
  // Hedges between the doors.
  const cuts = LOW.filter((h) => h[2] < 1.5).map((h) => [h[0] - 0.4, h[1] + 0.4]).sort((a, b) => a[0] - b[0]);
  const runs = []; let x = COURSED;
  for (const [a, b] of cuts) { if (b < COURSED) continue; if (a - x > 1.5) runs.push([x, a]); x = Math.max(x, b); }
  if (X1 - x > 1.5) runs.push([x, X1]);
  for (const [a, b] of runs) {
    R.box({ m: F.hedge, c: [0.07, 0.13, 0.035], g: [0.012, 0.016, 0.008] }, a + 0.1, b - 0.1, 0, 0.95, D + 0.1, D + 0.95);
    R.greenery(A, 'shrub', a, b, 0.25, D + 1.02, 1.15, { c: [0.6, 0.68, 0.55] });
    R.box(flat(0x9a9892), a, b, -0.3, 0.3, D, D + 1.15);
  }

  for (const h of [...LOW, ...HIGH]) opening(R, A, h, { reveal, dark, steel, lit });

  // Fittings on the wall.
  const cabinet = (cx, z) => { R.box(flat(0x8e9092), cx - 0.45, cx + 0.45, 0, 1.5, z - 0.3, z + 0.3); R.pic(A, 'cabinet', cx - 0.38, cx + 0.38, 0.3, 1.38, z + 0.32); };
  cabinet(1.4, 1.2); cabinet(43.4, 0.75);
  R.pic(A, 'park', -11.2, -10.4, 1.6, 3.2, D + 0.03);
  R.pic(A, 'noentry', -0.9, -0.3, 2.2, 2.8, D + 0.03);
  R.pic(A, 'notice', 51.2, 51.8, 1.5, 2.25, D + 0.03);
  R.pic(A, 'notice', 29.5, 30.1, 1.4, 2.15, D + 0.03);
  for (const cx of [-9.4, 44.0, 26.9, 57.0]) { R.box(flat(0xd8d8d4), cx - 0.08, cx + 0.08, 3.5, 3.7, D, D + 0.3, 'k'); }
  // Downpipes.
  for (const px of [-26, 16.5, 34.5, 56.6]) { R.cyl(flat(0x6e7278, { smooth: 1 }), px, D + 0.14, 0, DECK, 0.09, 6); for (let y = 2; y < DECK; y += 3.1) R.box(dark, px - 0.13, px + 0.13, y, y + 0.06, D, D + 0.26); }

  // Creepers over the coping.
  for (const [a, b] of [[W0 + 2, CORE_REAR[0] - 1], [CORE_REAR[1] + 1, X1 - 1]]) {
    R.greenery(A, 'drape', a, b, DECK + 0.5, D + 0.2, 4.2, { share: 0.75 });
    R.greenery(A, 'shrub', a, b, DECK, D - 0.3, 1.8);
  }

  undercroft(K, R, A, { concrete, dark });
  return { mesh: K.D, textures: [{ name: 'rear-cards', img: A.pixels(), w: 2048, h: 2048, alpha: true }] };
}

function opening(R, A, [a, b, y0, y1, k], { reveal, dark, steel, lit }) {
  const w = b - a, cx = (a + b) / 2, f = Math.max(y0, FL);
  const trim = (z, M = steel, t = 0.07) => {
    R.box(M, a, a + t, f, y1, z, z + 0.08, 'ktb'); R.box(M, b - t, b, f, y1, z, z + 0.08, 'ktb');
    R.box(M, a, b, y1 - t, y1, z, z + 0.08, 'kts'); if (y0 > 0) R.box(M, a, b, y0, y0 + t, z, z + 0.08, 'kbs');
  };
  const recess = (z) => { const M = lit(0xe6dccb, 0.6, 0.85); R.reveal(M, a, b, f, y1, D, z); R.fz(M, a, b, f, y1, z); R.fy({ m: F.lamp, c: grey(1.5), g: sc(WARM, 1.5) }, cx - 0.2, cx + 0.2, z + 0.25, z + 0.5, y1 - 0.02, -1); };
  const pic = (name, z, o) => R.pic(A, name, a, b, f, y1, z, o);
  switch (k) {
    case 'bay': return bay(R, A, a, b, { dark, lit });
    case 'stair': return stair(R, A, a, b, y1, { dark, lit });
    case 'shutter':
      R.reveal(reveal, a, b, f, y1, D, -0.1); pic('shutter', -0.1, { c: grey(0.7) }); trim(-0.1, dark, 0.12);
      R.fz({ m: F.hazard, c: hex(0xc8a020) }, a + 0.1, b - 0.1, f, f + 0.14, -0.06);
      return;
    case 'louvre': R.reveal(reveal, a, b, y0, y1, D, 0); pic('louvre', 0); trim(0, dark); return;
    case 'blocks': R.reveal(reveal, a, b, y0, y1, D, 0.15); pic('blocks', 0.15); return;
    case 'vent': {
      R.reveal(reveal, a, b, y0, y1, D, 0.05);
      const n = Math.max(1, Math.round(w / 3));
      for (let i = 0; i < n; i++) R.pic(A, 'vent', a + (w * i) / n, a + (w * (i + 1)) / n, y0, y1, 0.05);
      trim(0.05); return;
    }
    case 'slit': R.reveal(reveal, a, b, y0, y1, D, 0.05); R.fz({ m: F.louvre, c: hex(0x3a3d42), a: [0.14, 0] }, a, b, y0, y1, 0.05); return;
    case 'door':
      recess(-0.72); R.pic(A, 'door', cx - 0.5, cx + 0.5, f, f + 2.3, -0.69, { ao: 0.9, g: sc(WARM, 0.6) });
      R.pic(A, 'exit', cx - 0.25, cx + 0.25, f + 2.45, f + 2.64, -0.69, { c: grey(1.2), g: grey(0.8) }); return;
    case 'hatch': recess(-0.36); R.pic(A, 'plant', a + 0.2, b - 0.2, y0 + 0.1, y1 - 0.1, -0.33, { g: sc(WARM, 0.5) }); return;
    case 'hose':
      recess(-0.72); R.cyl(lit(0xa8261e, 0.6), cx - 0.45, -0.6, f, y1, 0.07, 6);
      R.box(lit(0xa8261e, 0.6), cx - 0.2, cx + 0.55, 0.9, 1.8, -0.72, -0.5); R.pic(A, 'hose', cx - 0.2, cx + 0.55, 0.9, 1.8, -0.48, { ao: 0.9, g: sc(WARM, 0.6) }); return;
    case 'window': R.reveal(reveal, a, b, y0, y1, D, 0.05); R.room(PL.foyer, ROOM.window, a, b, y0, y1, 0.05, { day: grey(0.5) }); return;
    case 'slot':
      R.reveal(flat(0x6a6e74, { ao: 0.6 }), a, b, y0, y1, D, -0.5);
      R.room(PL.garage, ROOM.window, a, b, y0 - 1.2, y1 + 0.8, -0.5, { clip: [a, b, y0, y1], day: grey(0.55), g: grey(0.5), seed: Math.abs(Math.round(a)) });
      return;
  }
}

function stair(R, A, a, b, y1, { dark, lit }) {
  const zb = -3.0, zf = -1.2, mid = a + 5.2, up = 3.5, low = 0.9, end = b - 0.5;
  const white = lit(0xe4e2dc, 0.45, 0.85), back = lit(0xe4e2dc, 0.4, 0.72), side = lit(0xe4e2dc, 0.4, 0.78);
  R.fz(back, a, b, FL, y1, zb); R.reveal(side, a, b, FL, y1, D, zb, false);
  R.fy(flat(0x8a8884, { ao: 0.8 }), a, b, zb, D, FL);
  R.box(white, a, mid, 0, low, zb, -0.05); R.box(white, a, mid, up - 0.3, up, zb, zf, 'k');
  const n = 16, run = (end - mid) / n, rise = (up - FL) / n;
  for (let i = 0; i < n; i++) { const x = mid + i * run, y = up - (i + 1) * rise; R.box(white, x, x + run, Math.max(0, y - 0.45), y, zb, zf, 'kb'); }
  R.q(white, [[mid, up - 0.45, zf + 0.1], [end, -0.1, zf + 0.1], [end, FL + 0.15, zf + 0.1], [mid, up + 0.05, zf + 0.1]], [0, 0, 1], [[0, 0], [4, 0], [4, 0.5], [0, 0.5]]);
  for (let i = 0; i < 4; i++) R.box(white, mid + i * 0.3, mid + (i + 1) * 0.3, 0, low - (i + 1) * 0.18, zf, -0.05);
  const o = { ao: 0.85, g: sc(WARM, 0.45) };
  for (const y of [low, up]) {
    R.pic(A, 'plant', a + 2.6, a + 4.3, y, y + 2.5, zb + 0.05, o); R.pic(A, 'blocks', a + 0.6, a + 2.2, y + 1.4, y + 2.4, zb + 0.05, o);
    R.fz({ m: F.lamp, c: [1.4, 1.2, 0.9], g: sc(WARM, 1.5) }, a + 3.25, a + 3.65, y + 2.65, y + 2.85, zb + 0.08);
  }
  R.pic(A, 'blocks', b - 3.2, b - 1.2, 5.0, 6.1, zb + 0.05, o);
  R.pic(A, 'vent', b - 1.8, b - 0.8, 1.6, 2.3, zb + 0.05, o);
  const rail = { ...dark, m: F.rail, a: [0.16, 0] };
  const run_ = (x0, h0, x1, h1, z) => R.q(rail, [[x0, h0, z], [x1, h1, z], [x1, h1 + 1.05, z], [x0, h0 + 1.05, z]], [0, 0, 1], [[x0, 0], [x1, 0], [x1, 1], [x0, 1]]);
  run_(a, up, mid, up, zf + 0.05); run_(mid, up, end, FL, zf + 0.05); run_(a, low, mid, low, -0.1);
}

function bay(R, A, a, b, { dark, lit }) {
  const T = 4.5, B = -9, cx = (a + b) / 2;
  R.box(dark, a, b, T - 0.05, 4.85, -0.1, D, 'kt');
  R.pic(A, 'bay', cx - 1.6, cx + 1.6, T - 0.04, 4.84, D + 0.02);
  const seg = 4;
  for (let i = 0; i < seg; i++) {
    const z1 = D + ((B - D) * i) / seg, z0 = D + ((B - D) * (i + 1)) / seg, k = 0.95 - i * 0.14;
    const wall = lit(0x84868a, 0.5, k);
    R.fx(wall, a, z0, z1, FL, T, 1); R.fx(wall, b, z0, z1, FL, T, -1);
    R.fy(lit(0x77777a, 0.5, k), a, b, z0, z1, FL); R.fy(lit(0x6a6b6e, 0.4, k * 0.8), a, b, z0, z1, T, -1);
    const blue = lit(i % 2 ? 0x2f5a96 : 0x2a5288, 0.6, k);
    R.fx(blue, a + 0.1, z0 + 0.04, z1, FL, 2.5, 1); R.fx(blue, b - 0.1, z0 + 0.04, z1, FL, 2.5, -1);
    for (const x of [cx - 1.2, cx + 1.2]) R.box({ m: F.lamp, c: grey(1.8), g: grey(1.6) }, x - 0.7, x + 0.7, T - 0.75, T - 0.62, z0 + 0.6, z0 + 0.78, 't');
  }
  for (let i = 0; i < 2; i++) {
    const z = -1.1 - i * 4.2, k = 0.95 - i * 0.2;
    R.box(lit(0x8a8a8c, 0.4, k * 0.8), a, b, T - 0.55, T, z - 0.25, z + 0.25, 'ts');
    for (const x of [cx - 2.5, cx + 2.5]) {
      R.box(lit(0xc4c4c0, 0.5, k), x - 0.3, x + 0.3, 1.7, T - 0.5, z - 0.3, z + 0.3, 'tb');
      R.box({ m: F.hazard, c: hex(0xd0a820), ao: k, g: sc(hex(0xd0a820), 0.5) }, x - 0.32, x + 0.32, FL, 1.7, z - 0.32, z + 0.32, 'tb');
    }
  }
  R.box(lit(0x8a2a22, 0.5), cx - 0.07, cx + 0.07, T - 0.97, T - 0.83, B, -0.4, '');
  R.fy(lit(0xc8c8c0, 0.5), cx - 0.07, cx + 0.07, B + 0.5, -0.6, FL + 0.03);
  R.box(lit(0xd8a020, 0.5), cx - 0.2, cx + 0.2, FL, 1.3, -4, -3.6, 'b');
  R.box({ m: F.hazard, c: hex(0xd04030), g: sc(hex(0xd04030), 0.5) }, cx - 2, cx + 2, 1.05, 1.17, -3.85, -3.75, '');
  R.room(PL.garage, ROOM.open, a, b, FL, T, B, { day: grey(0.6), g: grey(0.7) });
  for (const x of [a - 0.14, b + 0.02]) R.box({ m: F.hazard, c: hex(0xc8a020) }, x, x + 0.12, 0.1, 2.4, D, D + 0.1);
}

/** Open ground floor under the west end of the podium. */
function undercroft(K, R, A, { concrete, dark }) {
  const depth = SITE.z1 - SITE.z0, soffit = { m: F.soffit, c: hex(0xb4b4b2), a: [4, 4], ao: 0.75, g: sc(WARM, 0.25) };
  // Stepped courses hanging under the slab.
  const tones = [0x8a8887, 0xb6b4b1, 0x626060, 0xa09e9d, 0x4a4949, 0xa09e9d];
  for (let i = 0; i < 6; i++) {
    const y1 = UNDER - i * 0.6, y0 = y1 - 0.6, M = flat(tones[i], { ao: 1 - i * 0.04 });
    const z = D - 0.1 - i * 0.35, x1 = X0 - 2 - i * 1.2 + (i % 2) * 0.6;
    R.box(M, W0, x1, y0, y1, -depth + 1 + i * 0.7, z, 'kt', flat(0x807f7d, { ao: 0.7 }));
    R.fz(M, W0, x1, y0, y1, -depth + 1 + i * 0.7, -1);
  }
  R.greenery(A, 'drape', W0 + 2, X0 - 4, UNDER + 0.2, D + 0.06, 3.2, { share: 0.7 });
  R.fy(soffit, W0, X0, -depth, D, UNDER, -1);
  R.fy({ m: code(F.panel, 1), c: hex(0x8c8a86), a: [1.2, 0.6], ao: 0.8 }, W0, X0, -depth, D + 0.6, 0.1);
  R.fz(concrete, W0, X0, -1, 0.1, D + 0.6);
  const col = flat(0xd8d6d0, { ao: 0.9 });
  for (const [x, z] of [[-76, -6.2], [-76, 2.8], [-76, 12], [-52, -6.2], [-52, 2.8], [-52, 12], [-68, 15.4], [-60, 15.4], [-76, -14.9], [-52, -14.9], [-68, -14.9], [-60, -14.9]]) {
    K.cyl(col, x, z, 0, UNDER, 0.56, 12); K.cyl(dark, x, z, 0, 0.5, 0.62, 12);
  }
  // West face of the ground floor: lobby glazing and a service wall.
  const Wf = K.frame([X0, 0, 0], [-1, 0, 0]);
  // In this frame x runs with local z.
  Wf.room(PL.lobby, ROOM.lobby, -7.6, 6, 0.1, 5.4, 0, { day: grey(0.6) });
  Wf.box(dark, -3, 5, 3.7, 4.0, 0, 3.2, 'k', soffit);
  Wf.fz({ m: F.courses, c: hex(0x6a605a), a: [0.55, 0] }, 6, SITE.z1 + D, 0, 5.4, 0);
  Wf.fz({ m: F.courses, c: hex(0x9a948e), a: [0.53, 0] }, -8, SITE.z1 + D, 5.4, 7, 0.3);
  Wf.fy(dark, -8, SITE.z1, 0, 0.3, 5.4, -1); Wf.fy({ m: F.hedge, c: [0.07, 0.13, 0.035] }, -8, SITE.z1, -1, 0.3, 7);
  Wf.greenery(A, 'shrub', -8, SITE.z1, 6.9, 0.2, 1.2);
  Wf.room(PL.lounge, ROOM.shop, -6.6, 6, 7, UNDER, -1, { day: grey(0.5), seed: 3 });
  Wf.fz({ m: F.courses, c: hex(0x6a605a), a: [0.55, 0] }, 6, SITE.z1 + D, 7, UNDER, -1);
  Wf.pic(A, 'plant', 9, 10.8, 0.1, 2.8, 0.04);
  // Planter in the drop-off.
  K.cyl(concrete, -63.8, 2.5, 0, 0.55, 4.2, 16); K.disc({ m: F.hedge, c: [0.07, 0.13, 0.035] }, -63.8, 2.5, 0.6, 4.1, 16);
}
