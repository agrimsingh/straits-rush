// Rear elevations onto the service lane.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Hole, Kit } from './kit';
import type { Lot } from './lot';
import { lamp, M, paint, S } from './look';
import { ac, drip, facade, pipe, room, run } from './parts';
import type { Win } from './parts';
import { bin } from './props';

interface Rear {
  wall: Hex; door: Hex; at: number; dw: number; leaves?: number;
  /** Grouped casements per floor: [centre share, width, columns]. */
  wins: [number, number, number][];
  /** Condensers as [share of width, height, casing]. */
  acs: [number, number, number][];
  duct?: number; gas: number; bins: number; canopy?: boolean;
}

const REARS: Rear[] = [
  { wall: '#d2cfc8', door: '#8e3a32', at: 0.3, dw: 1.0, wins: [[0.35, 1.8, 3]], acs: [[0.72, 2.6, 0], [0.72, 3.6, 1], [0.75, 5.4, 0]], gas: 4.5, bins: 1 },
  { wall: '#c8c4bc', door: '#d8d6d0', at: 0.68, dw: 1.4, leaves: 2, wins: [[0.3, 1.2, 2], [0.7, 1.2, 2]], acs: [[0.25, 1.0, 1], [0.25, 2.1, 1], [0.3, 7.0, 0]], gas: 3.3, bins: 2, canopy: true },
  { wall: '#d6d2c8', door: '#6e6a64', at: 0.35, dw: 1.0, wins: [[0.55, 2.2, 4]], acs: [[0.7, 1.6, 2], [0.25, 3.9, 0], [0.52, 3.9, 0]], duct: 0.12, gas: 3.2, bins: 1 },
  { wall: '#b4b6b8', door: '#4a4e52', at: 0.6, dw: 1.0, wins: [[0.4, 1.6, 3]], acs: [[0.22, 2.4, 1], [0.7, 3.8, 2], [0.4, 7.1, 1]], gas: 3.4, bins: 0, canopy: true },
  { wall: '#d4d0c6', door: '#9a4034', at: 0.72, dw: 1.5, leaves: 2, wins: [[0.28, 1.3, 2], [0.66, 1.9, 3]], acs: [[0.2, 0.8, 0], [0.42, 0.8, 0], [0.3, 2.3, 2], [0.3, 3.7, 1]], gas: 4.7, bins: 2 },
  { wall: '#cfcac0', door: '#c8c6c0', at: 0.4, dw: 1.1, wins: [[0.5, 2.6, 4]], acs: [[0.75, 1.2, 1], [0.75, 2.3, 0], [0.75, 3.4, 1], [0.35, 3.9, 0]], duct: 0.1, gas: 3.5, bins: 2 },
  { wall: '#d8d6d0', door: '#8a3a30', at: 0.65, dw: 1.0, wins: [[0.45, 2.0, 3]], acs: [[0.25, 1.4, 2], [0.25, 2.8, 0], [0.62, 3.8, 1]], gas: 4.8, bins: 1, canopy: true },
  { wall: '#dcdad4', door: '#e2e0da', at: 0.62, dw: 1.1, wins: [[0.42, 2.4, 4]], acs: [[0.2, 0.6, 0], [0.2, 1.7, 0], [0.2, 2.8, 1], [0.5, 3.5, 0], [0.74, 3.5, 1]], duct: 0.9, gas: 4.6, bins: 1 },
];

const gasM = paint('#b09a50', { wear: 0.45 }), drain = paint('#8a8882', { wear: 0.5 }), black = paint('#2e2e2e', { rough: 0.85 }), trunk = paint('#c4c0b6', { wear: 0.4 });
const ductM = S('aluminium', '#9c9a96', { rough: 0.55, metal: 0.5, wear: 0.5 });

function door(k: Kit, f: HeroFrame, s0: number, s1: number, col: Hex, leaves: number, wall: HeroSurface) {
  const m = paint(col, { wear: 0.45, rough: 0.6 }), H = 2.3;
  k.use(m); k.rect(f, s0, 0, s1, H, 0.03);
  if (k.far) return;
  k.use(paint('#5a5854', { wear: 0.4 }));
  for (const s of [s0 - 0.08, s1]) k.box(f, s, 0, 0, s + 0.08, H + 0.08, 0.1, 13);
  k.box(f, s0, H, 0, s1, H + 0.08, 0.1, 49);
  if (!k.near) return;
  const lw = (s1 - s0) / leaves;
  for (let i = 0; i < leaves; i++) {
    const a = s0 + i * lw, b = a + lw, hs = i ? a + 0.12 : b - 0.12;
    k.use(m); k.box(f, a + 0.12, 1.2, 0.03, b - 0.12, 2.1, 0.05, 61); k.box(f, a + 0.12, 0.3, 0.03, b - 0.12, 1.0, 0.05, 61);
    k.use(M.steel); k.box(f, a + 0.03, 0.02, 0.03, b - 0.03, 0.22, 0.04, 1); k.box(f, hs - 0.02, 0.95, 0.03, hs + 0.02, 1.12, 0.1, 61);
    if (i) { k.use(M.void); k.rect(f, a - 0.01, 0, a + 0.01, H, 0.035); }
  }
  k.use(wall); k.box(f, s0 - 0.15, 0, 0, s1 + 0.15, 0.06, 0.3);
  k.use(M.iron); k.box(f, (s0 + s1) / 2 - 0.1, 2.6, 0, (s0 + s1) / 2 + 0.1, 2.72, 0.14, 61);
  k.use(lamp('#ffe0b0', 1.0)); k.box(f, (s0 + s1) / 2 - 0.08, 2.58, 0.02, (s0 + s1) / 2 + 0.08, 2.6, 0.12, 32);
}

export function back(k: Kit, L: Lot, h: number) {
  const R = REARS[L.no - 68], f = L.rear, w = f.len, r = new Rng(L.no * 53), wins: [Hole, Win][] = [];
  const wall: HeroSurface = { mat: 'plaster-rough', tint: R.wall, wear: +r.range(0.55, 0.75).toFixed(2), rough: 0.9 };
  const fr = paint(r.pick(['#c8c6c0', '#d4d2cc', '#6e6258', '#8a8c8c'] as Hex[]));
  const floors: number[] = [];
  for (let y = 5.4; y + 1.5 < h; y += 3.3) floors.push(y);
  const span = (u: number, ww: number): [number, number] => { const c = Math.min(w - 0.75 - ww / 2, Math.max(0.75 + ww / 2, w * u)); return [c - ww / 2, c + ww / 2]; };
  for (const y of floors) for (const [u, ww, n] of R.wins) {
    const [a, b] = span(u, Math.min(ww, w - 1.6));
    wins.push([[a, y, b, y + 1.25], { frame: fr, depth: 0.16, sill: wall, cols: n, transom: 0.35, win: room(r.chance(0.2) ? 0.55 : 0, { room: 'home' }) }]);
  }
  facade(k, f, 0, -0.3, w, h, wall, wins);
  const dc = w * R.at, d0 = dc - R.dw / 2, d1 = dc + R.dw / 2;
  door(k, f, d0, d1, R.door, R.leaves ?? 1, S('concrete', '#8a867e', { wear: 0.6 }));
  if (k.far) return;
  if (R.canopy) { k.use(S('corrugated', '#8e8a84', { wear: 0.5 })); k.sheet(f, [d0 - 0.25, 2.85, 0.8], [d1 + 0.25, 2.85, 0.8], [d1 + 0.25, 3.1, 0], [d0 - 0.25, 3.1, 0], [f.n[0], 2, f.n[1]]); }

  // Condensers, kept clear of the door, windows and each other.
  const taken: Hole[] = [[d0 - 0.3, 0, d1 + 0.3, R.canopy ? 3.2 : 2.8], ...wins.map(([o]): Hole => [o[0] - 0.1, o[1] - 0.15, o[2] + 0.1, o[3] + 0.1])];
  const ductS = R.duct === undefined ? -9 : Math.min(w - 0.45, Math.max(0.45, w * R.duct));
  if (R.duct !== undefined) taken.push([ductS - 0.35, 3.0, ductS + 0.35, h]);
  const side = R.at < 0.5 ? 1 : -1, riser = side > 0 ? w - 0.3 : 0.3;
  const placed: [number, number, number][] = [];
  for (const [u, y, v] of R.acs) {
    const H = v === 2 ? 0.82 : 0.62;
    let s = Math.min(w - 1.15, Math.max(0.95, w * u)), yy = y;
    if (yy > 5 && floors.length) yy = floors[0] + 1.75;
    if (yy + H > h - 0.3) continue;
    const hit = (x: number) => taken.some((o) => x - 0.5 < o[2] && x + 0.75 > o[0] && yy - 0.1 < o[3] && yy + H + 0.1 > o[1]);
    for (let t = 0; t < 12 && hit(s); t++) s = Math.min(w - 1.15, Math.max(0.95, s + side * 0.25));
    if (hit(s)) continue;
    taken.push([s - 0.5, yy - 0.2, s + 0.75, yy + H]);
    ac(k, f, s, yy, wall, v);
    placed.push([s, yy, H]);
  }
  // Kitchen extract duct rising to the roof.
  if (R.duct !== undefined) {
    k.use(ductM);
    k.box(f, ductS - 0.22, 3.3, 0.12, ductS + 0.22, h + 0.9, 0.52, 29);
    k.box(f, ductS - 0.22, 3.0, 0, ductS + 0.22, 3.4, 0.52, 61);
    if (k.near) {
      k.box(f, ductS - 0.3, h + 0.9, 0.05, ductS + 0.3, h + 1.0, 0.6, 63);
      k.use(M.galv); for (let y = 4.2; y < h; y += 1.6) k.box(f, ductS - 0.25, y, 0, ductS + 0.25, y + 0.06, 0.55, 61);
    }
  }
  if (!k.near) return;

  // Refrigerant trunking from each unit to a riser on the party line.
  const rx = riser - side * 0.25;
  if (placed.length) {
    const ys = placed.map((p) => p[1]);
    run(k, f, [[rx, Math.min(...ys) - 0.3, 0.05], [rx, Math.max(Math.max(...ys) + 0.5, 5.0), 0.05], [rx, Math.max(Math.max(...ys) + 0.5, 5.0), 0]], 0.045, trunk, 5);
    for (const [s, y] of placed) {
      const x0 = s + 0.7, y0 = y - 0.3;
      if (placed.some(([x, yy, H]) => x !== s && x > Math.min(x0, rx) - 0.5 && x < Math.max(x0, rx) + 0.5 && y0 > yy - 0.05 && y0 < yy + H + 0.05)) continue;
      run(k, f, [[x0, y0, 0.05], [rx, y0, 0.05]], 0.03, black, 4);
    }
  }
  // Rainwater downpipe on the other party line.
  const px = R.at < 0.5 ? 0.2 : w - 0.2;
  if (Math.abs(px - ductS) > 0.6) { pipe(k, f, px, 0.15, h, drain, 0.1, 0.055); k.use(drain); k.box(f, px - 0.12, h - 0.5, 0, px + 0.12, h - 0.2, 0.22, 61); }
  drip(k, f, 0.3, w - 0.3, h - 0.05, 1.6, 0, wall, 4, 1.3);

  // Gas main stepping around the units, dropping to a meter beside the door.
  let gy = R.gas;
  const blocked = (y: number) => placed.some(([, yy, H]) => y > yy - 0.45 && y < yy + H + 0.1);
  for (let t = 0; t < 20 && blocked(gy); t++) gy += 0.15;
  gy = Math.min(gy, 5.15);
  const ms = R.at < 0.5 ? d0 - 0.55 : d1 + 0.55;
  const mx = Math.min(w - 0.5, Math.max(0.5, ms));
  run(k, f, [[0, gy, 0.07], [w, gy, 0.07]], 0.03, gasM, 5);
  if (!placed.some(([s, yy, H]) => Math.abs(s - mx) < 0.8 && yy < gy && yy + H > 1.2)) {
    run(k, f, [[mx, gy, 0.07], [mx, 1.9, 0.07]], 0.022, gasM, 4);
    k.use(paint('#b8b6ae', { wear: 0.4 })); k.bevel(f, mx - 0.2, 1.45, 0, mx + 0.2, 1.9, 0.2, 0.02, 61);
    k.use(M.void); k.rect(f, mx - 0.1, 1.65, mx + 0.1, 1.78, 0.205);
  }
  // Wall extract fan.
  const fx = R.at < 0.5 ? d0 + 0.2 : d1 - 0.2;
  if (!R.canopy && !placed.some(([s, yy]) => Math.abs(s - fx) < 0.9 && yy < 4 && yy > 2.4)) {
    k.use(paint('#a8a69e', { wear: 0.5 })); k.box(f, fx - 0.25, 3.0, 0, fx + 0.25, 3.5, 0.15, 61);
    k.use(S('louvre', '#4a4a48', { scale: 0.5 })); k.rect(f, fx - 0.2, 3.05, fx + 0.2, 3.45, 0.155);
  }
  const bx = R.at < 0.5 ? Math.min(w - 0.6, d1 + 0.8) : Math.max(0.6, d0 - 0.8);
  for (let i = 0; i < R.bins; i++) {
    const s = bx + side * i * 0.75;
    if (s < 0.4 || s > w - 0.4 || placed.some(([x, y]) => Math.abs(x - s) < 0.8 && y < 1.5)) continue;
    bin(k, f, s, 0, 0.45, r.range(-0.25, 0.25), i ? '#56606a' : '#4c6650');
  }
  if (L.no === 72) k.spill(k.p(f, w / 2, 3.0, 1.0), '#ffe4c0', 0.8, 7);
}
