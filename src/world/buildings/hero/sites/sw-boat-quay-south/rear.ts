// Back-lane elevations and the shared terrace and roof helpers.
import { Rng } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Hole, Kit } from './kit';
import { body } from './lot';
import type { Body, Lot, P2 } from './lot';
import { boards, joinery, lamp, M, paint, plaster, S, vary } from './look';
import { ac, bundle, cable, facade, ledge, pipe, room, run, streaks, vent } from './parts';
import type { Win } from './parts';
import { bin } from './props';

/** Side cheeks and floor of a recessed terrace. */
export function terrace(k: Kit, L: Lot, v0: number, v1: number, h0: number, h1: number, m: HeroSurface, outer: HeroSurface = m) {
  const f = L.f, t = 0.25;
  for (const side of [0, 1]) {
    const o0 = side ? L.sR(v0) : L.sL(v0), o1 = side ? L.sR(v1) : L.sL(v1), sg = side ? -1 : 1, i0 = o0 + sg * t, i1 = o1 + sg * t;
    k.use(m);
    k.quadT(k.p(f, i0, h0, -v0), k.p(f, i1, h0, -v1), k.p(f, i1, h1, -v1), k.p(f, i0, h1, -v0), [f.t[0] * sg, 0, f.t[1] * sg]);
    k.rect(f, Math.min(o0, i0), h0, Math.max(o0, i0), h1, -v0);
    k.quadT(k.p(f, o0, h1, -v0), k.p(f, i0, h1, -v0), k.p(f, i1, h1, -v1), k.p(f, o1, h1, -v1), [0, 1, 0]);
    k.use(outer);
    if (side) k.rect(L.right, L.onR(v0), h0 - 0.1, L.onR(v1), h1); else k.rect(L.left, L.onL(v1), h0 - 0.1, L.onL(v0), h1);
  }
  k.use(S('terracotta-floor', '#8a7064', { wear: 0.7, rough: 0.8 })); k.cap(L.slice(v0, v1), h0);
}

/** Solid parapet with a back face and coping. */
export function parapet(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, m: HeroSurface, d = 0, t = 0.22) {
  k.use(m); k.box(f, s0, h0, d - t, s1, h1, d, 30); k.face(f, s0, h0, s1, h1, d);
  ledge(k, f, s0, s1, h1, h1 + 0.07, d - t - 0.02, d + 0.04, vary(m, 1.02));
}

/** Roofed body behind the facade: front pitch, a lower middle and a rear block. */
export function mass(k: Kit, L: Lot, front: P2[], mid: number, rear: number, B: Omit<Body, 'prof'>, rise = 1.3) {
  const v = front[front.length - 1][0], m = Math.min(v + 3, L.depth - 5), end = L.depth + 0.05;
  const prof: P2[] = [...front, [v, mid], [m, mid], [m, rear], [(m + end) / 2, rear + rise], [end, rear]];
  body(k, L, { noFront: true, noRear: true, eave: 0.6, ...B, prof });
}

/** `at` places the door from the north end of the wall. Layouts follow the 2023 KartaView pass. */
interface Rear {
  wall: Hex; low?: Hex; lowMat?: 'plaster-rough' | 'tile'; door: Hex; at: number; cab?: Hex; duct?: 'round' | 'box' | 'side'; grille?: boolean; win?: Hex;
  /** Condenser standing at ground level. */ floorAc?: boolean; canopy?: boolean;
  /** Bins as [share of the wall, offset from it, large]. */ bins?: [number, number, boolean?][];
  /** Condensers as [share of the wall, height]. */ acs: [number, number][];
  gas?: number;
}
const REAR: Record<number, Rear> = {
  60: { wall: '#e0ddd6', door: '#7e9a8c', at: 0.8, cab: '#8a8448', acs: [[0.16, 3.55], [0.42, 3.7], [0.7, 4.3], [0.2, 4.45], [0.45, 4.55], [0.3, 7.0], [0.55, 7.0], [0.8, 7.0]] },
  61: { wall: '#d8d5ce', door: '#6a4a40', at: 0.3, cab: '#8e9ca4', duct: 'box', grille: true, bins: [[0.62, 0.5]], acs: [[0.14, 3.9], [0.36, 3.9], [0.14, 4.6], [0.5, 4.5], [0.3, 7.1], [0.55, 7.1]] },
  62: { wall: '#dad6ce', door: '#8a5048', at: 0.72, cab: '#2e7a4c', duct: 'round', bins: [[0.45, 0.6, true]], gas: 2.75, acs: [[0.6, 3.6], [0.82, 3.6], [0.82, 4.4], [0.7, 7.2]] },
  63: { wall: '#dcd8d0', low: '#d8d6d0', lowMat: 'tile', door: '#3a3430', at: 0.78, cab: '#2e7a4c', grille: true, bins: [[0.42, 0.45]], floorAc: true, acs: [[0.2, 3.4], [0.45, 3.5], [0.7, 3.4], [0.45, 4.4], [0.25, 7.0]] },
  64: { wall: '#d8d3ca', low: '#3e3e44', door: '#2a2a2c', at: 0.4, bins: [[0.68, 0.45], [0.82, 0.45], [0.12, 0.5]], canopy: true, duct: 'side', gas: 2.5, acs: [[0.15, 4.2], [0.4, 4.3], [0.62, 4.2], [0.85, 4.4], [0.3, 7.1], [0.75, 7.0]] },
  65: { wall: '#dcd8cc', low: '#d8ccb0', door: '#5a5048', at: 0.3, win: '#6e8aa4', bins: [[0.62, 0.6, true], [0.1, 0.45]], acs: [[0.2, 3.5], [0.4, 3.5], [0.85, 3.6], [0.2, 4.4], [0.6, 4.4], [0.5, 7.0], [0.7, 7.0]] },
  66: { wall: '#d6d2c9', door: '#4a403c', at: 0.25, cab: '#2e64a0', bins: [[0.57, 0.5]], duct: 'round', gas: 2.7, acs: [[0.15, 3.6], [0.4, 3.8], [0.4, 4.6], [0.2, 7.0]] },
  67: { wall: '#dcd8d0', door: '#4a403c', at: 0.35, cab: '#2e64a0', bins: [[0.1, 0.45]], floorAc: true, acs: [[0.2, 3.5], [0.55, 3.5], [0.8, 3.5], [0.55, 4.4], [0.35, 7.1], [0.8, 7.1]] },
};

const seam = { ...M.galv, tint: '#6e7376' as Hex, rough: 0.55 };

/** Rectangular duct swept through a path in the (d, h) plane, with flanged seams. */
function sweep(k: Kit, f: HeroFrame, s: number, path: [number, number][], hw: number, ht: number) {
  const N = path.map((p, i): [number, number] => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  });
  const P = (i: number, x: number, o: number, g = 1): Vec3 => k.p(f, s + x * hw * g, path[i][1] + N[i][1] * o * ht * g, path[i][0] + N[i][0] * o * ht * g);
  const C: [number, number][] = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  const dir = (i: number, x: number, o: number): Vec3 => [f.t[0] * x + f.n[0] * N[i][0] * o, N[i][1] * o, f.t[1] * x + f.n[1] * N[i][0] * o];
  k.use(M.galv);
  for (let i = 0; i + 1 < path.length; i++) C.forEach(([x, o], j) => {
    const [x2, o2] = C[(j + 1) % 4];
    k.quadT(P(i, x, o), P(i, x2, o2), P(i + 1, x2, o2), P(i + 1, x, o), dir(i, (x + x2) / 2, (o + o2) / 2));
  });
  k.use(seam);
  for (let i = 1; i + 1 < path.length; i++) {
    const a = path[i - 1], b = path[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), td = ((b[0] - a[0]) / l) * 0.025, th = ((b[1] - a[1]) / l) * 0.025;
    const Q = (x: number, o: number, e: number): Vec3 => { const p = P(i, x, o, 1.12); return [p[0] + f.n[0] * td * e, p[1] + th * e, p[2] + f.n[1] * td * e]; };
    C.forEach(([x, o], j) => { const [x2, o2] = C[(j + 1) % 4]; k.quadT(Q(x, o, -1), Q(x2, o2, -1), Q(x2, o2, 1), Q(x, o, 1), dir(i, (x + x2) / 2, (o + o2) / 2)); });
  }
  const e = path.length - 1;
  k.use(M.void); k.quadT(P(e, -1, 1), P(e, 1, 1), P(e, 1, -1), P(e, -1, -1), [f.n[0] * N[e][1], -N[e][0], f.n[1] * N[e][1]]);
}
const bend = (d: number, h: number, r: number, a0: number, a1: number, n = 4): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [d + Math.cos(a) * r, h + Math.sin(a) * r]; });

/** Galvanised kitchen extract. */
function duct(k: Kit, f: HeroFrame, s: number, h: number, kind: 'round' | 'box' | 'side') {
  if (k.far) return;
  const e = s > f.len / 2 ? 0.4 : f.len - 0.4;
  if (kind === 'side') {
    // Horizontal run along the wall with a downturned outlet.
    k.use(M.galv); k.box(f, 0.3, 3.3, 0.25, f.len - 0.3, 3.75, 0.7, 63);
    if (!k.near) return;
    k.use(seam); for (let x = 0.8; x < f.len - 0.4; x += 1.1) k.box(f, x, 3.27, 0.22, x + 0.05, 3.78, 0.73, 51);
    sweep(k, f, s, [[0, 2.6], ...bend(0.1, 2.98, 0.38, -Math.PI / 2, 0), [0.48, 3.35]], 0.2, 0.18);
    return;
  }
  k.use(M.galv);
  if (!k.near) { k.box(f, s - 0.22, 2.6, 0.3, s + 0.22, h, 0.72, 13); return; }
  const up: [number, number][] = [];
  for (let y = 4.2; y < h - 0.3; y += 1.2) up.push([0.5, y]);
  if (kind === 'box') {
    sweep(k, f, s, [[0, 2.75], ...bend(0.15, 3.1, 0.35, -Math.PI / 2, 0), ...up, ...bend(0.9, h, 0.4, Math.PI, Math.PI * 0.25, 5)], 0.24, 0.2);
    // In-line fan housing.
    k.use(vary(M.galv, 0.93)); k.soft(f, s - 0.4, 3.3, 0.15, s + 0.4, 4.0, 0.9, 0.04, 63);
    k.use(seam); k.box(f, s - 0.42, 3.62, 0.13, s + 0.42, 3.67, 0.92, 15);
    k.use(M.galv); k.box(f, Math.min(s, e), 3.42, 0.35, Math.max(s, e), 3.78, 0.7, 51);
    k.use(seam); for (let x = Math.min(s, e) + 0.7; x < Math.max(s, e) - 0.3; x += 1.0) k.box(f, x, 3.4, 0.33, x + 0.04, 3.8, 0.72, 51);
  } else {
    const path: [number, number][] = [[0, 2.8], ...bend(0.15, 3.15, 0.35, -Math.PI / 2, 0), ...up, ...bend(0.85, h, 0.35, Math.PI, 0, 6), [1.2, h - 0.3]];
    k.tube(f, path.map(([d, y]): Vec3 => [s, y, d]), 0.2, 10);
    k.use(seam); for (const [d, y] of up) k.post(f, s, d, 0.215, y, y + 0.05, 10, 0.215, false);
    k.use(vary(M.galv, 0.9)); k.lathe2(f, s, 0.5, [[0.2, 3.4], [0.36, 3.5], [0.36, 3.9], [0.2, 4.0]], 12);
  }
  k.use(M.iron); for (const [, y] of up) k.box(f, s - 0.03, y + 0.1, 0, s + 0.03, y + 0.14, 0.32, 60);
}

/** LPG cylinder cabinet with louvres and labels. */
function cabinet(k: Kit, f: HeroFrame, c: number, col: Hex, hock: boolean) {
  const cm = paint(col, { wear: 0.6, metal: 0.15 }), w = hock ? 0.42 : 0.36, e = 0.45;
  k.use(cm); k.soft(f, c - w, -0.05, 0, c + w, 2.05, e, 0.02);
  k.use(vary(cm, 0.85)); k.box(f, c - w - 0.03, 2.05, 0, c + w + 0.03, 2.1, e + 0.05, 61);
  vent(k, f, c - w + 0.12, 1.72, c + w - 0.12, 1.96, cm, e);
  k.use(vary(cm, 0.7)); k.rect(f, c + w - 0.06, 0.05, c + w - 0.045, 1.65, e + 0.004);
  k.use(M.steel); k.box(f, c + w - 0.12, 0.9, e, c + w - 0.09, 1.05, e + 0.04, 61);
  if (hock) { k.fit('hock', f, c - 0.03, 1.42, 0.36, e + 0.008); k.fit('lpg', f, c - 0.03, 1.08, 0.22, e + 0.008); k.fit('danger', f, c - 0.03, 0.45, 0.34, e + 0.008); }
  else { k.fit('warn', f, c, 1.45, 0.24, e + 0.008); k.fit('lpg', f, c, 1.15, 0.2, e + 0.008); }
}

export function back(k: Kit, L: Lot, h: number) {
  const R = REAR[L.no], f = L.rear, w = f.len, r = new Rng(L.no * 53), near = L.no < 63;
  const wall = plaster(R.wall, 0.8 + (L.no % 3) * 0.15), low = R.low ? S(R.lowMat ?? 'plaster-rough', R.low, { wear: 1, rough: R.lowMat ? 0.5 : 0.9 }) : wall;
  const dc = w * R.at, other = L.no === 60 ? 1.75 : R.at > 0.5 ? w * 0.22 : w * 0.78;
  const door: Hole = [dc - 0.48, 0, dc + 0.48, 2.15];
  const lowWin: Hole = [other - 0.5, 1.5, other + 0.5, 2.2];
  // Plain walls run in one piece from the ground; painted dados stop at 3 m.
  const ground: Hole[] = k.near ? [door, ...(R.cab ? [] : [lowWin])] : [], split = R.low ? 3.0 : -0.3;
  if (R.low) { k.use(low); k.face(f, 0, -0.3, w, 3.0, 0, ground); }
  const dm = R.grille ? joinery(R.door, 0.5) : paint(R.door, { wear: 0.6, metal: 0.2 });
  if (k.near) {
    k.reveal(f, ...door, -0.18, 0);
    k.use(R.grille ? boards(dm) : dm); k.rect(f, ...door, -0.18);
    k.use(M.steel); k.box(f, dc + 0.3, 1.0, -0.18, dc + 0.42, 1.04, -0.12, 63);
    if (R.grille) { k.use(M.iron); for (let s = door[0] + 0.12; s < door[2]; s += 0.15) k.box(f, s, 0.05, -0.06, s + 0.03, 2.1, -0.03, 13); for (const y of [0.3, 1.1, 1.9]) k.box(f, door[0], y, -0.07, door[2], y + 0.04, -0.03, 49); }
    k.sign(f, dc - 0.1, 1.65, dc + 0.1, 1.78, -0.16, String(L.no), '#d8d4ca', 0.1);
    k.use(S('concrete', '#8f8b84', { wear: 0.8 })); k.box(f, door[0] - 0.1, -0.2, 0, door[2] + 0.1, 0.08, 0.3, 29);
    k.use(lamp('#ffe6c4', 0.9)); k.box(f, dc - 0.25, 2.28, 0, dc + 0.25, 2.35, 0.08, 61);
    const gas = R.gas ?? 2.6;
    if (R.cab) {
      cabinet(k, f, other, R.cab, L.no === 60);
      run(k, f, [[other, 2.1, 0.2], [other, 2.3, 0.08], [other, gas, 0.08]], M.gas);
    } else {
      k.use(low); k.reveal(f, ...lowWin, -0.15, 0);
      k.pane(f, ...lowWin, -0.15, room(L.no % 2 ? 0.5 : 0, { room: 'kopitiam', blind: 0 }));
      k.use(M.iron); for (let s = lowWin[0] + 0.1; s < lowWin[2]; s += 0.14) k.box(f, s, lowWin[1], 0, s + 0.03, lowWin[3], 0.04, 13);
    }
    // Gas mains, meter and cables.
    run(k, f, [[0, gas, 0.08], [w, gas, 0.08]], M.gas, 0.03);
    if (L.no % 3 !== 1) run(k, f, [[0, 2.95, 0.14], [w, 2.95, 0.14]], M.gas, 0.03);
    const gx = dc + (R.at > 0.5 ? -0.65 : 0.65), gd = R.at > 0.5 ? -0.2 : 0.2;
    if (L.no !== 60) run(k, f, [[gx, gas, 0.08], [gx, 2.35, 0.08], [gx + gd, 2.35, 0.08], [gx + gd, 1.6, 0.08]], M.gas, 0.02);
    if (L.no !== 60) { k.use(paint(L.no % 2 ? '#8e3e36' : '#c8c4ba', { wear: 0.5 })); k.soft(f, gx + gd - 0.14, 1.15, 0, gx + gd + 0.14, 1.6, 0.16); }
    if (L.no % 2 === 0) run(k, f, [[0, 2.8, 0.1], [w, 2.8, 0.1]], M.pvc, 0.035);
    bundle(k, f, 0, w, 3.15, 0.12, near ? 5 : 2);
    if (near) {
      // Drops from the bundle into a junction box.
      const jx = L.no === 60 ? 2.5 : w * 0.55;
      k.use(paint('#b8b6ae', { wear: 0.6 })); k.soft(f, jx - 0.15, 2.2, 0, jx + 0.15, 2.5, 0.14);
      k.use(paint('#262524')); for (const q of [-0.06, 0, 0.07]) k.tube(f, [[jx + q, 2.5, 0.08], [jx + q * 1.5, 2.8, 0.2], [jx + q * 3, 3.1, 0.13]], 0.014, 3);
      cable(k, f, [0.2, 4.6, 0.1], [w - 0.2, 4.3, 0.1], 0.3);
    }
    if (L.no === 60) {
      // Grey hoarding panel beside the cabinet and a meter cupboard by the door.
      k.use(paint('#c4c6c6', { wear: 0.7 })); k.box(f, 0.5, -0.05, 0.1, 1.3, 2.1, 0.14, 29);
      k.use(M.iron); k.box(f, 0.4, 2.15, 0.08, 2.3, 2.22, 0.16, 63);
      k.use(paint('#c8c0b0', { wear: 0.6 })); k.soft(f, 2.25, 0.9, 0, 2.7, 1.9, 0.2); k.pic('meter', f, 2.3, 1.3, 2.65, 1.8, 0.206);
      k.use(paint('#8e3e36', { wear: 0.5 })); k.soft(f, 0.18, 1.0, 0, 0.44, 1.6, 0.18);
    }
    const col = r.pick<Hex>(['#3c6450', '#44705a', '#3a5e4c']);
    for (const [u, q, big] of R.bins ?? []) bin(k, f, w * u, q, big, r.range(-0.12, 0.12), col);
    if (R.floorAc) ac(k, f, other, 2.45, { d: 0.08 });
    if (R.canopy) { k.use(S('corrugated', '#8a6a58', { wear: 0.8, rough: 0.7 })); k.sheet(f, [other - 0.8, 2.35, 0.8], [other + 0.8, 2.35, 0.8], [other + 0.8, 2.55, 0], [other - 0.8, 2.55, 0]); }
    if (R.win) { k.use(paint(R.win, { wear: 0.6 })); k.box(f, other - 0.6, 1.4, 0, other + 0.6, 1.5, 0.08, 61); k.box(f, other - 0.6, 2.2, 0, other + 0.6, 2.3, 0.08, 61); for (const s of [other - 0.6, other + 0.5]) k.box(f, s, 1.5, 0, s + 0.1, 2.2, 0.08, 13); }
  } else { k.use(dm); k.rect(f, ...door, 0.04); }

  // Upper floors.
  const riser = R.duct && R.duct !== 'side';
  const wins: [Hole, Win][] = [], fr = paint(r.pick<Hex>(['#c8c6c0', '#7a7c7c', '#6a5e54']));
  const floors = [5.3, 8.0, 10.9].filter((y) => y + 1.5 < h);
  floors.forEach((y) => {
    const n = w > 5 ? 3 : 2;
    for (let j = 0; j < n; j++) {
      const c = (w * (j + 0.5)) / n + r.range(-0.15, 0.15), hw = r.range(0.4, 0.6);
      if (riser && Math.abs(c - other) < hw + 0.35) continue;
      wins.push([[c - hw, y, c + hw, y + 1.2], { frame: fr, depth: 0.18, sill: wall, foot: y - 0.4, fine: [2, 2], win: room(r.chance(0.2) ? 0.6 : 0), ...(r.chance(0.25) ? { shut: fr } : {}) }]);
    }
  });
  facade(k, f, 0, split, w, h, wall, wins, 0, R.low ? [] : ground);
  for (const [u, y] of R.acs) {
    const s = Math.max(0.5, Math.min(w - 0.65, w * u));
    if (riser && Math.abs(s - other) < 0.85) continue;
    ac(k, f, s, y, { fine: near && y < 5 });
    if (near) streaks(k, f, s - 0.3, s + 0.3, y - 0.1, 0.6, 0, 0.8, 0.2);
  }
  if (R.duct) duct(k, f, other, h - 1.2, R.duct);
  pipe(k, f, 0.12, 0, h, M.pvc);
  if (L.no % 2) pipe(k, f, w - 0.2, 0, h - 0.5, paint('#8e8c86', { wear: 0.6 }), 0.1, 0.04);
  streaks(k, f, 0, w, h, Math.min(1.2, h - floors[floors.length - 1] - 1.3), 0, 1.2, 0.3);
}
