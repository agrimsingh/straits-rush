import { frameOn, SIDES } from '../../api';
import type { HeroFrame, HeroMat, HeroMesh, HeroRoom, HeroSurface } from '../../api';
import { Rng } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { P, S, SOFFIT, bevelBox, bx, drum, leaf, lettering, pn, rc, rv, tube, xz, y } from './kit';
import type { C } from './kit';
import { N0, N1, PF, PODIUM, PW, northU, southU } from './podium';

const FL = 0.12; // colonnade floor
const GD = -4.4; // shopfront line
const LD = -5.4; // where the lobby front meets the side walls
const DOOR = -2.3; // front of the bowed lobby
const BACK = -21;
const LC = (N0 + N1) / 2, L0 = LC - 5, L1 = LC + 5, LA = LC - 6.5, LB = LC + 6.5, DW = 2.3;
/** Plan of the bowed lobby front, left to right. */
const WING: [number, number][] = [[LA, LD], [LA + 0.12, -4.85], [LA + 0.4, -4.3], [LA + 0.85, -3.8], [LA + 1.45, -3.38], [LA + 2.15, -3.02], [LA + 2.9, -2.72], [LA + 3.6, -2.48], [LC - DW, DOOR]];
const BOW: [number, number][] = [...WING, ...WING.slice().reverse().map(([s, d]): [number, number] => [2 * LC - s, d])];
const END = PF.len;
const COLS = [4.8, 9.8, 14.8, 19.8, N0 - 0.4, N1 + 0.4, N1 + 5.6, N1 + 10.8];
const CR = 0.43, CD = -0.8;
const WALL0 = END - 6.4;

const ind = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.3, ...o });
const I = {
  ceil: ind('plaster', '#d8d4cc'), grid: ind('plaster', '#d8d4cc', { joints: [1.2, 1.2, 0.02, 0.3] }), wall: ind('plaster', '#dcdcd6'), warm: ind('plaster', '#d6cbb8'),
  marble: ind('marble', '#bdb5a8', { scale: 1.6 }), floor: ind('marble', '#b3ab9f', { scale: 1.5 }), inlay: ind('granite-polished', '#4b423b'),
  wood: ind('timber', '#8a6446'), woodFloor: ind('timber', '#9a7c60'), dark: ind('steel-dark', '#2a2a2c'), steel: ind('paint', '#9a9ea3', { rough: 0.3 }),
  grey: ind('fabric', '#555b62'), tan: ind('fabric', '#8c6f58'), teal: ind('fabric', '#2f5d5a'), leaf: ind('foliage', '#5d8a3a'),
  green: ind('paint', '#0f8a5a'), white: ind('paint', '#eeeeea'), pot: ind('granite', '#6d6a66'),
};
const LOBBY_CEIL = ind('plaster', '#d0d0ce', { indoor: 0.6 });
const f2 = (s0: number, d0: number, s1: number, d1: number) => frameOn(xz(PF, s0, d0), xz(PF, s1, d1));
const ring = (pts: [number, number][]): Vec2[] => pts.map(([s, d]) => xz(PF, s, d));
const flat = (m: HeroMesh, s0: number, d0: number, s1: number, d1: number, h: number, down = false) => bx(m, PF, s0, h, d0, s1, h, d1, down ? SIDES.bottom : SIDES.top);
function disc(m: HeroMesh, x: number, z: number, r: number, h: number, n = 20) {
  m.cap(Array.from({ length: n }, (_, k): Vec2 => [x + r * Math.cos((k / n) * 6.2832), z - r * Math.sin((k / n) * 6.2832)]), y(h), true);
}

const SHAFT: HeroSurface = { ...S.chrome, shaft: [y(FL), 1.6] };
const CONTACT: HeroSurface = { mat: 'glass-clear', contact: [0.6, 0.45] };
/** One straight mirror-steel shaft; the joint and the contact shadow are drawn by the shader. */
function column(c: C, s: number) {
  const m = c.m, [x, z] = xz(PF, s, CD), seg = [48, 16, 8][c.lod];
  m.use(c.lod === 2 ? S.chrome : SHAFT); drum(m, x, z, CR, FL, SOFFIT, seg);
  if (c.lod) return;
  const k = CR / 0.45;
  m.use(CONTACT); m.quad([x - k, y(FL + 0.012), z + k], [x + k, y(FL + 0.012), z + k], [x + k, y(FL + 0.012), z - k], [x - k, y(FL + 0.012), z - k]);
}

/** A sheet whose UVs start at its corner, so filtered joints line up with its edges. */
function sheet(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { m.quad(P(f, s0, h0, d), P(f, s1, h0, d), P(f, s1, h1, d), P(f, s0, h1, d)); }
const seamed = (w: number): HeroSurface => ({ ...S.glass, joints: [w, 0, 0.016, 0.6] });

/** Interior shell open toward the street. */
function shell(c: C, s0: number, s1: number, d0: number, d1: number, h: number, wall: HeroSurface, floor: HeroSurface, back?: HeroRoom, ceil: HeroSurface = I.ceil) {
  const m = c.m;
  m.use(floor); flat(m, s0, d0, s1, d1, FL);
  m.use(ceil); flat(m, s0, d0, s1, d1, h, true);
  m.use(wall);
  const l = f2(s0, d0, s0, d1), r = f2(s1, d1, s1, d0);
  rc(m, l, 0, FL, l.len, h); rc(m, r, 0, FL, r.len, h);
  if (back) {
    const n = Math.max(1, Math.round((s1 - s0) / 5.5)), w = (s1 - s0) / n;
    for (let i = 0; i < n; i++) {
      const a = s0 + i * w;
      m.use(wall); rc(m, PF, a, FL, a + 0.5, h, d0); rc(m, PF, a + 0.5, 3.2, a + w, h, d0);
      pn(m, PF, a + 0.5, FL, a + w, 3.2, d0 - 0.2, { room: back, lit: 0.7, kelvin: 3600, seed: 31 + i * 7 + Math.round(s0), reflect: 0, depth: 5 });
      if (!c.lod) { m.use(I.dark); rv(m, PF, a + 0.5, FL, a + w, 3.2, d0 - 0.2, d0); }
    }
  } else rc(m, PF, s0, FL, s1, h, d0);
}

function downlights(c: C, s0: number, s1: number, d0: number, d1: number, h: number, step: number, surf: HeroSurface = S.lamp) {
  if (c.lod) return;
  const m = c.m, ns = Math.max(1, Math.round((s1 - s0) / step)), nd = Math.max(1, Math.round((d1 - d0) / step));
  for (let i = 0; i < ns; i++) for (let j = 0; j < nd; j++) {
    const [x, z] = xz(PF, s0 + ((i + 0.5) * (s1 - s0)) / ns, d0 + ((j + 0.5) * (d1 - d0)) / nd);
    m.use(S.steel); disc(m, x, z, 0.14, h - 0.008, 10); m.use(surf); disc(m, x, z, 0.1, h - 0.016, 10);
  }
}

/** Butt-jointed panes on slim channels. */
function glazing(c: C, f: HeroFrame, s0: number, s1: number, d: number, h1 = SOFFIT, bay = 1.6) {
  const m = c.m, n = Math.max(1, Math.round((s1 - s0) / bay)), w = (s1 - s0) / n;
  m.use(seamed(w)); sheet(m, f, s0, FL, s1, h1, d);
  if (c.lod) return;
  m.use(S.steel);
  bx(m, f, s0, FL, d - 0.025, s1, FL + 0.05, d + 0.025, 17); bx(m, f, s0, h1 - 0.04, d - 0.025, s1, h1, d + 0.025, 33);
}

function handle(m: HeroMesh, f: HeroFrame, s: number, d: number) {
  for (const k of [-0.08, 0.08]) { tube(m, P(f, s, 0.8, d + k), P(f, s, 2.0, d + k), 0.016, 10); for (const h of [0.95, 1.85]) tube(m, P(f, s, h, d), P(f, s, h, d + k), 0.01, 6); }
}

function doors(c: C, f: HeroFrame, s0: number, s1: number, d: number, pairs = 1) {
  const m = c.m, H = 2.9;
  m.use(S.glass); rc(m, f, s0, FL, s1, H, d); rc(m, f, s0, H, s1, SOFFIT, d);
  if (c.lod) return;
  m.use(S.steel);
  bx(m, f, s0, H, d - 0.04, s1, H + 0.07, d + 0.04, 51);
  bx(m, f, s0, SOFFIT - 0.04, d - 0.025, s1, SOFFIT, d + 0.025, 33);
  for (const s of [s0, s1]) bx(m, f, s - 0.025, FL, d - 0.04, s + 0.025, SOFFIT, d + 0.04, 13);
  const n = pairs * 2, w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w;
    bx(m, f, a + 0.01, FL, d - 0.02, a + w - 0.01, FL + 0.1, d + 0.02, 19); bx(m, f, a + 0.01, H - 0.06, d - 0.02, a + w - 0.01, H, d + 0.02, 35);
    handle(m, f, i % 2 ? a + 0.14 : a + w - 0.14, d);
  }
}

/** The lobby front: a bow of tall frameless panes with a polished header over the doors. */
function lobbyFront(c: C) {
  const m = c.m, H0 = 2.75, H1 = 3.25;
  const header: HeroSurface = { ...S.chrome, tint: '#8f8d89', shaft: [y(H0), 1] };
  for (let i = 0; i + 1 < BOW.length; i++) {
    const f = f2(...BOW[i], ...BOW[i + 1]), mid = i === WING.length - 1;
    if (mid) {
      m.use(seamed(f.len / 4)); sheet(m, f, 0, FL, f.len, H0);
      m.use(seamed(f.len / 2)); sheet(m, f, 0, H1, f.len, SOFFIT);
      m.use(header);
      if (c.lod) bx(m, f, 0, H0, -0.12, f.len, H1, 0.06, 63);
      else { bevelBox(m, f, -0.05, H0, -0.15, f.len + 0.05, H1, 0.08, 0.025); bx(m, f, -0.05, H0, -0.15, f.len + 0.05, H1, 0.08, 2); }
      lettering(m, f, f.len / 2, H0 + 0.11, 0.27, 0.1, 1, { text: '20 COLLYER QUAY', color: '#ffffff', glow: 1.2 }, f.len - 0.5);
    } else { m.use(seamed(f.len)); sheet(m, f, 0, FL, f.len, SOFFIT); }
    if (c.lod) continue;
    m.use(S.steel); bx(m, f, 0, SOFFIT - 0.05, -0.03, f.len, SOFFIT, 0.03, 33);
    if (!mid) bx(m, f, 0, FL, -0.03, f.len, FL + 0.05, 0.03, 17);
    if (mid) {
      m.use(S.steel);
      for (let k = 0; k < 4; k++) {
        const a = (f.len * k) / 4, b = a + f.len / 4;
        for (const e of [a + 0.02, b - 0.18]) { bx(m, f, e, FL, -0.015, e + 0.16, FL + 0.06, 0.015, 19); bx(m, f, e, H0 - 0.06, -0.015, e + 0.16, H0, 0.015, 35); }
        handle(m, f, k % 2 ? a + 0.12 : b - 0.12, 0);
      }
    }
  }
}

function plant(c: C, s: number, d: number, r: Rng, pot: HeroSurface, green: HeroSurface, k = 1, bloom?: HeroSurface) {
  const m = c.m, [x, z] = xz(PF, s, d);
  m.use(pot); m.cyl(x, z, 0.26 * k, y(FL), y(FL + 0.62 * k), 16, 0.38 * k); m.cyl(x, z, 0.41 * k, y(FL + 0.56 * k), y(FL + 0.66 * k), 16);
  m.use(S.timber); tube(m, [x, y(FL + 0.6 * k), z], [x, y(FL + 1.9 * k), z], 0.035, 5);
  for (let i = 0; i < 110; i++) {
    const a = i * 2.4 + r.range(-0.3, 0.3), t = i / 110, h = y(FL + (0.85 + t * 1.25) * k), L = (0.62 - 0.3 * t) * k * r.range(0.8, 1.15);
    const tip: [number, number, number] = [x + Math.cos(a) * L, h + r.range(0.05, 0.4) * k, z + Math.sin(a) * L];
    m.use(green); leaf(m, [x, h, z], tip, 0.075 * k);
    if (bloom && i % 4 === 0) { m.use(bloom); leaf(m, [x + Math.cos(a) * L * 0.6, tip[1] - 0.05, z + Math.sin(a) * L * 0.6], [tip[0], tip[1] + 0.12, tip[2]], 0.08); }
  }
}

function chair(m: HeroMesh, s: number, d: number, surf: HeroSurface = I.grey) {
  m.use(surf); bevelBox(m, PF, s - 0.25, FL + 0.42, d - 0.25, s + 0.25, FL + 0.5, d + 0.25, 0.03); bx(m, PF, s - 0.25, FL + 0.42, d - 0.25, s + 0.25, FL + 0.5, d + 0.25, 2);
  bevelBox(m, PF, s - 0.23, FL + 0.55, d + 0.2, s + 0.23, FL + 1.05, d + 0.26, 0.025); bx(m, PF, s - 0.23, FL + 0.55, d + 0.2, s + 0.23, FL + 1.05, d + 0.26, 2);
  m.use(I.dark); const [x, z] = xz(PF, s, d); m.cyl(x, z, 0.03, y(FL), y(FL + 0.42), 8, 0.03, false);
  bx(m, PF, s - 0.03, FL + 0.45, d + 0.21, s + 0.03, FL + 0.6, d + 0.25, 15);
  for (const k of [-0.27, 0.27]) { bx(m, PF, s + k - 0.025, FL + 0.66, d - 0.15, s + k + 0.025, FL + 0.69, d + 0.15, 63); bx(m, PF, s + k - 0.015, FL + 0.45, d, s + k + 0.015, FL + 0.66, d + 0.03, 15); }
  for (let i = 0; i < 5; i++) { const a = i * 1.2566, ex = x + Math.cos(a) * 0.3, ez = z + Math.sin(a) * 0.3; tube(m, [x, y(FL + 0.1), z], [ex, y(FL + 0.06), ez], 0.018, 4); m.cyl(ex, ez, 0.03, y(FL), y(FL + 0.05), 6); }
}
function desk(c: C, s: number, d: number) {
  const m = c.m;
  m.use(I.white); bx(m, PF, s, FL + 0.72, d - 0.8, s + 1.6, FL + 0.76, d, 63);
  m.use(I.wood); bx(m, PF, s + 0.05, FL + 0.3, d - 0.8, s + 1.55, FL + 0.72, d - 0.77, 15);
  m.use(I.dark); for (const k of [0.05, 1.5]) bx(m, PF, s + k, FL, d - 0.75, s + k + 0.05, FL + 0.72, d - 0.05, 15);
  bx(m, PF, s + 0.5, FL + 0.9, d - 0.62, s + 1.1, FL + 1.28, d - 0.58, 63); bx(m, PF, s + 0.77, FL + 0.76, d - 0.62, s + 0.83, FL + 0.9, d - 0.58, 15);
  m.use({ mat: 'emissive', tint: '#8fa6bd', glow: 0.5, glowColor: '#a9c4e6', indoor: 1 }); rc(m, PF, s + 0.53, FL + 0.93, s + 1.07, FL + 1.25, -0.575 + d);
  m.use(I.dark); bx(m, PF, s + 0.58, FL + 0.76, d - 0.4, s + 1.02, FL + 0.78, d - 0.25, 29);
  m.use(I.white); bx(m, PF, s + 1.15, FL + 0.76, d - 0.5, s + 1.4, FL + 0.8, d - 0.2, 31);
  m.use(I.grey); bx(m, PF, s + 0.12, FL, d - 0.7, s + 0.52, FL + 0.6, d - 0.2, 31);
  m.use(I.grey); bx(m, PF, s, FL + 0.76, d - 0.8, s + 1.6, FL + 1.15, d - 0.77, 31);
  chair(m, s + 0.8, d + 0.4);
}
function sofa(c: C, s: number, d: number, w = 2.2, surf: HeroSurface = I.tan) {
  const m = c.m; m.use(surf);
  bx(m, PF, s, FL + 0.12, d - 0.85, s + w, FL + 0.36, d, 15);
  const n = Math.max(1, Math.round((w - 0.4) / 0.8)), cw = (w - 0.4) / n;
  for (let i = 0; i < n; i++) bevelBox(m, PF, s + 0.2 + i * cw + 0.01, FL + 0.36, d - 0.65, s + 0.2 + (i + 1) * cw - 0.01, FL + 0.48, d + 0.02, 0.04);
  bx(m, PF, s, FL + 0.36, d - 0.85, s + w, FL + 0.85, d - 0.63, 31);
  for (const k of [0, w - 0.2]) bx(m, PF, s + k, FL + 0.36, d - 0.63, s + k + 0.2, FL + 0.64, d, 29);
  m.use(I.dark); bx(m, PF, s + 0.1, FL, d - 0.75, s + w - 0.1, FL + 0.12, d - 0.1, 15);
}
function table(m: HeroMesh, s: number, d: number) {
  const [x, z] = xz(PF, s, d); m.use(I.marble); m.cyl(x, z, 0.5, y(FL + 0.38), y(FL + 0.43), 18); m.use(I.dark); m.cyl(x, z, 0.2, y(FL), y(FL + 0.38), 10, 0.12, false);
}
function counter(c: C, s0: number, s1: number, d: number, body: HeroSurface) {
  const m = c.m;
  m.use(body); bx(m, PF, s0, FL, d - 0.7, s1, FL + 1.02, d, 15);
  m.use(I.marble); bx(m, PF, s0 - 0.08, FL + 1.02, d - 0.78, s1 + 0.08, FL + 1.09, d + 0.08, 63);
  if (!c.lod) { m.use(S.lamp); rc(m, PF, s0 + 0.05, FL + 0.02, s1 - 0.05, FL + 0.07, d + 0.01); }
}

/** Cluster of three red drum shades around pale cores, under a round recess. */
function pendant(c: C, s: number, d: number, H: number) {
  const m = c.m, seg = c.lod ? 10 : 28, [x, z] = xz(PF, s, d);
  const red: HeroSurface = { mat: 'emissive', tint: '#d8342a', glow: 0.55, glowColor: '#ff2a18', indoor: 1 };
  const core: HeroSurface = { mat: 'emissive', tint: '#f0d2b4', glow: 0.8, glowColor: '#ffd8b0', indoor: 1 };
  m.use({ ...red, tint: '#c8483a', glow: 0.35 }); disc(m, x, z, 1.5, H - 0.05, seg);
  for (let k = 0; k < 3; k++) {
    const a = k * 2.094 + 0.4, [px, pz] = xz(PF, s + Math.cos(a) * 0.62, d + Math.sin(a) * 0.62), lo = H - 0.55 - k * 0.18;
    m.use(red); m.cyl(px, pz, 0.72, y(lo), y(H - 0.06), seg, 0.72, false);
    if (c.lod) { disc(m, px, pz, 0.72, lo, seg); continue; }
    for (let i = 0; i < seg; i++) {
      const q = (j: number, h: number): [number, number, number] => [px + 0.71 * Math.cos((j / seg) * 6.2832), y(h), pz + 0.71 * Math.sin((j / seg) * 6.2832)];
      m.quad(q(i, lo), q(i + 1, lo), q(i + 1, H - 0.06), q(i, H - 0.06));
    }
    m.use(core); m.cyl(px, pz, 0.3, y(lo - 0.15), y(H - 0.06), 16, 0.3, false); disc(m, px, pz, 0.3, lo - 0.15, 16);
  }
}

// After the owner's lobby photograph: veined white marble, a round column by the reception counter, red drum pendants.
function lobby(c: C, r: Rng) {
  const m = c.m, H = SOFFIT, A = LA, B = LB;
  const marble = ind('marble', '#eeeeec', { scale: 2.2, indoor: 1, joints: [1.2, 1.6, 0.008, 0.12] }), floor = ind('granite', '#c4c4c4', { scale: 1.5, rough: 0.25, indoor: 0.5, joints: [0.8, 0.8, 0.008, 0.08] });
  lobbyFront(c);
  m.use(floor); m.cap(ring(BOW), y(FL));
  m.use(S.paving); flat(m, A, LD, B, GD, FL - 0.01);
  m.use(LOBBY_CEIL); m.cap(ring(BOW), y(H - 0.03), true); flat(m, A, BACK, B, LD, H - 0.03, true);
  shell(c, A, B, BACK, LD, H, marble, floor);
  // Dark lift lobby beyond the back wall.
  pn(m, PF, LC - 3.5, FL, LC + 1.5, 3.4, BACK + 0.05, { room: 'lobby', lit: 0.6, kelvin: 3200, seed: 5, reflect: 0, depth: 8 });
  pendant(c, LC - 1.2, -8.5, H); pendant(c, LC - 1.0, -16, H);
  // Speed gates: open steel frames.
  for (let i = 0; i < 6; i++) {
    const s = LC - 3.6 + i * 1.1; m.use(I.steel);
    if (c.lod) { bx(m, PF, s - 0.1, FL, -11, s + 0.1, FL + 1, -9.6); continue; }
    for (const d of [-11, -9.85]) { const [x, z] = xz(PF, s, d + 0.12); m.cyl(x, z, 0.12, y(FL), y(FL + 0.95), 12, 0.12, false); }
    bx(m, PF, s - 0.12, FL + 0.88, -11, s + 0.12, FL + 1.0, -9.6, 63); bx(m, PF, s - 0.04, FL + 0.1, -10.9, s + 0.04, FL + 0.16, -9.7, 29);
    m.use(I.dark); flat(m, s - 0.07, -10.8, s + 0.07, -9.9, FL + 1.005);
    if (i < 5) { m.use(S.glass); rc(m, PF, s + 0.12, FL + 0.3, s + 0.98, FL + 0.95, -10.3); }
  }
  // Round marble column and the reception counter beside it.
  const [cx, cz] = xz(PF, LC + 3.6, -12.2);
  m.use(marble); m.cyl(cx, cz, 0.7, y(FL), y(H), c.lod ? 10 : 32, 0.7, false);
  counter(c, LC + 3.0, B - 0.2, -10.6, marble);
  if (c.lod) return;
  m.sign(PF, LC + 4.0, y(FL + 0.7), LC + 5.4, y(FL + 0.86), -10.59, { text: 'RECEPTION', color: '#3a3a3c', glow: 0, font: 'sans', weight: 500 });
  m.use(S.glass); rc(m, PF, A, FL, LC - 3.72, FL + 1.0, -10.3);
  m.use(I.dark); rv(m, PF, LC - 3.5, FL, LC + 1.5, 3.4, BACK + 0.05, BACK + 0.3);
  rc(m, PF, LC - 3.8, 3.4, LC + 1.8, 3.8, BACK + 0.3); rc(m, PF, LC - 3.8, FL, LC - 3.5, 3.4, BACK + 0.3); rc(m, PF, LC + 1.5, FL, LC + 1.8, 3.4, BACK + 0.3);
  // Cove light along the left wall and slot diffusers overhead.
  const left = f2(A, BACK, A, LD);
  m.use(S.lamp); rc(m, left, 0.2, H - 0.3, left.len - 0.2, H - 0.24, 0.02);
  m.use(I.grey); flat(m, LC - 2.2, DOOR - 1.8, LC + 2.2, DOOR - 0.15, FL + 0.01);
  m.use(I.dark); for (const s of [A + 1.5, B - 1.5]) flat(m, s - 0.04, BACK + 0.5, s + 0.04, LD - 0.3, H - 0.035, true);
  downlights(c, LC - 4, LC + 4, BACK + 1, LD - 0.5, H - 0.03, 2.4); downlights(c, LC - 3, LC + 3, LD - 0.3, LD + 1.3, H - 0.03, 2);
  const bloom: HeroSurface = { mat: 'fabric', tint: '#f08a30', ao: 2.5 };
  plant(c, LC - 4.4, -4.8, r, ind('paint', '#b3202c'), I.leaf, 1.1, bloom); plant(c, LC + 4.4, -4.8, r, ind('paint', '#b3202c'), I.leaf, 1.1, bloom);
  // Directory totem.
  m.use(I.steel); bevelBox(m, PF, A + 0.8, FL, -19.2, A + 1.8, 2.3, -19.0); m.use({ mat: 'emissive', tint: '#3a6ad0', glow: 0.8, indoor: 1 }); rc(m, PF, A + 0.95, 1.2, A + 1.65, 2.0, -18.99);
}

function bank(c: C, r: Rng) {
  const m = c.m, s0 = 2.6, s1 = LA + 0.35, H = 4.2, D0 = s1 - 3.4, D1 = s1 - 1.0, E = LA - 0.1;
  m.use(c.lod ? S.wall : { ...S.wall, joints: [1.2, 0.8, 0.012, 0.3] }); bx(m, PF, -0.8, FL, GD - 0.4, s0, SOFFIT, GD + 0.1, 9);
  glazing(c, PF, s0, D0, GD, H, 1.8); doors(c, PF, D0, D1, GD); glazing(c, PF, D1, s1, GD, H);
  m.use(S.soffit); rc(m, PF, s0, H, D0, SOFFIT, GD); rc(m, PF, D1, H, s1, SOFFIT, GD);
  shell(c, s0, E, -13, GD, H, I.wall, I.floor, 'lobby', I.grid);
  m.use(S.stone); rc(m, PF, E, FL, s1, H, GD - 0.05);
  // Frosted manifestation band.
  m.use(S.frost); rc(m, PF, s0, 1.0, D0, 2.1, GD + 0.01);
  m.use(S.green);
  for (let s = s0 + 0.8; s < D0 - 2.4; s += 3.6) { rc(m, PF, s, 1.4, s + 0.3, 1.7, GD + 0.02); if (!c.lod) m.sign(PF, s + 0.4, y(1.46), s + 1.8, y(1.64), GD + 0.02, { text: 'BNP PARIBAS', color: '#0c7a50', glow: 0.3, font: 'sans', weight: 700 }); }
  m.use(I.white); bx(m, PF, 3.2, 3.3, GD - 0.1, 7.6, 4.1, GD - 0.05, 61);
  m.use(I.green); rc(m, PF, 3.4, 3.45, 3.9, 3.95, GD - 0.04);
  m.sign(PF, 4.05, y(3.5), 7.4, y(3.9), GD - 0.04, { text: 'BNP PARIBAS', color: '#1d2a26', glow: 0, font: 'sans', weight: 700 });
  counter(c, 8, 16.5, -10.4, I.wood);
  if (c.lod) return;
  m.use(I.green); rc(m, PF, 8, FL + 0.7, 16.5, FL + 0.85, -10.39);
  for (let s = 4.2; s < 17; s += 3.2) desk(c, s, -7.4);
  m.use(S.glass); for (let s = 6.6; s < 17; s += 3.2) bx(m, PF, s, FL, -9.2, s + 0.02, 1.8, -6.6, 12);
  sofa(c, 17.8, -11.8, 2.4, I.teal); table(m, 19, -10.9);
  plant(c, 3.3, -5.4, r, I.pot, I.leaf); plant(c, D0 - 0.7, -5.6, r, I.pot, I.leaf, 0.9);
  m.use(S.lampCool); for (let s = 4; s < E - 2; s += 2.6) for (const d of [-6.8, -10.6]) flat(m, s, d, s + 1.4, d + 0.3, H - 0.02, true);
  m.use(I.green); bx(m, PF, s0, FL, -11, s0 + 0.08, H, -6.5, 13);
  // Second row of desks and counter screens.
  for (let s = 3.4; s < 7; s += 1.8) desk(c, s, -11.2);
  m.use(I.wood); for (let s = 8.2; s < 16.4; s += 0.2) bx(m, PF, s, FL + 0.1, -10.4, s + 0.08, FL + 0.68, -10.37, 13);
  for (let s = 9; s < 16; s += 2.4) { m.use(I.dark); bx(m, PF, s, FL + 1.09, -10.9, s + 0.5, FL + 1.42, -10.86, 63); m.use(S.glass); rc(m, PF, s - 0.5, FL + 1.09, s + 1.0, FL + 1.9, -10.5); }
  plant(c, E - 0.6, -12.2, r, I.pot, I.leaf, 1.1);
}

function north(c: C, r: Rng) {
  const m = c.m, s0 = LB - 0.35, H = 4.2, A = LB + 0.1, D0 = N1 + 7.4, D1 = D0 + 2.4;
  doors(c, PF, D0, D1, GD); glazing(c, PF, s0, D0, GD, H, 1.8); glazing(c, PF, D1, WALL0, GD, H, 1.8);
  // Transom over the reception glazing.
  m.use(S.steel); bx(m, PF, s0, 2.9, GD - 0.03, D0, 2.97, GD + 0.03, 49); bx(m, PF, D1, 2.9, GD - 0.03, WALL0, 2.97, GD + 0.03, 49);
  m.use(S.soffit); rc(m, PF, s0, H, D0, SOFFIT, GD); rc(m, PF, D1, H, WALL0, SOFFIT, GD);
  shell(c, A, WALL0, -13, GD, H, I.warm, I.woodFloor, 'lobby');
  m.use(S.stone); rc(m, PF, s0, FL, A, H, GD - 0.05);
  counter(c, D0 - 1, D1 + 1, -10.4, I.inlay);
  if (!c.lod) {
    sofa(c, A + 0.6, -7.6); table(m, A + 1.7, -6.7); sofa(c, D1 + 0.6, -7.6, 1.9); table(m, D1 + 1.55, -6.7); sofa(c, A + 0.6, -11.6, 2.4, I.grey);
    plant(c, D0 - 0.8, -5.5, r, I.pot, I.leaf); plant(c, WALL0 - 0.7, -11.8, r, I.pot, I.leaf);
    downlights(c, A + 0.4, WALL0 - 0.4, -12.5, -5, H, 2);
    m.use(I.wood); for (let d = -12.6; d < -5; d += 0.3) bx(m, PF, WALL0 - 0.08, FL, d, WALL0, H, d + 0.14, 7);
    for (const s of [D0 - 0.3, D0 + 1.2, D1 + 0.3]) { const [x, z] = xz(PF, s, -10.7); m.use(S.lamp); m.cyl(x, z, 0.18, y(2.9), y(3.2), 12); disc(m, x, z, 0.18, 2.9, 12); m.use(I.dark); tube(m, [x, y(3.2), z], [x, y(H), z], 0.01, 4); }
  }
  // Pale stone wall with a flush door and a small access panel.
  const d0 = WALL0 + 0.5, d1 = d0 + 1.1, top = 2.5, e = END - 0.4;
  m.use(c.lod ? S.wall : { ...S.wall, joints: [1.2, 0.8, 0.012, 0.3] });
  rc(m, PF, WALL0, FL, d0, SOFFIT, GD); rc(m, PF, d1, FL, e, SOFFIT, GD); rc(m, PF, d0, top, d1, SOFFIT, GD);
  m.use(S.wall); rv(m, PF, d0, FL, d1, top, GD - 0.06, GD);
  m.use({ ...S.wall, mat: 'paint', tint: '#a8a198' }); rc(m, PF, d0, FL, d1, top, GD - 0.06);
  if (c.lod) return;
  m.use(S.steel); bx(m, PF, d1 - 0.14, 1.0, GD - 0.06, d1 - 0.1, 1.3, GD - 0.01, 61);
  m.use({ ...S.wall, tint: '#948e88', joints: [2.2, 0.7, 0.035, 0.6] }); sheet(m, PF, d1 + 0.6, 0.75, d1 + 2.8, 1.45, GD + 0.01);
}

export function ground(c: C) {
  const m = c.m, r = new Rng(46595385);
  m.use(c.lod === 2 ? S.soffit : { ...S.soffit, joints: [1.2, 1.1, 0.025, 0.45] });
  flat(m, -1.3, GD, END - 0.5, 0, SOFFIT, true); flat(m, END - 0.5, -4, END - 0.1, 0, SOFFIT, true);
  m.use(c.lod === 2 ? S.paving : { mat: 'granite', tint: '#b4b0a9', weather: 0.6, scale: 1.5, bounce: 0.04, joints: [1.2, 0.6, 0.012, 0.3] });
  flat(m, -0.8, GD, N0, 0.4, FL); flat(m, N1, GD, END - 0.5, 0.4, FL); flat(m, N0, GD, N1, -1.2, FL); flat(m, END - 0.5, -4, END - 0.1, 0.4, FL);
  m.use(S.stone); rc(m, PF, 0, -0.6, N0, FL, 0.4); rc(m, PF, N1, -0.6, END - 0.1, FL, 0.4); rc(m, PF, N0, -0.6, N1, 0, 0.4);
  for (const s of COLS) column(c, s);
  // Close the core behind the rooms.
  m.use(S.stone);
  const core = [xz(PF, -0.8, GD - 0.4), xz(PF, 2.3, GD - 0.4), xz(PF, 2.3, BACK - 0.5), xz(PF, WALL0 + 0.3, BACK - 0.5), xz(PF, WALL0 + 0.3, GD - 0.4), xz(PF, END - 0.6, GD - 0.4), PODIUM[5], PODIUM[6]];
  m.prism(core, y(-0.6), y(SOFFIT), false);
  m.cap(PODIUM, y(SOFFIT + 0.05), true);

  if (c.lod === 2) {
    for (const [a, b] of [[0, L0], [L0, L1], [L1, WALL0]]) pn(m, PF, a, 0, b, SOFFIT, GD, { room: 'lobby', lit: 0.8, kelvin: 3400, cell: [6, SOFFIT], litShare: 1, seed: Math.round(a) + 3 });
    m.use(S.stone); rc(m, PF, WALL0, 0, END - 0.5, SOFFIT, GD);
    return;
  }
  lobby(c, r); bank(c, r); north(c, r);
  if (c.lod) { m.use(S.paving); flat(m, N0, -1.2, N1, 0.4, FL); return; }
  // Separate pools under the downlights, so the colonnade is not washed evenly.
  for (let s = 2.3; s < END - 2; s += 5) m.light({ pos: P(PF, s, SOFFIT - 0.3, -2.6), color: '#ffbe78', intensity: 0.9, range: 6.5, dir: [0, -1, 0], cone: 0.6, spill: false });
  m.light({ pos: P(PF, LC, SOFFIT - 0.8, -1.2), color: '#ffcf96', intensity: 0.4, range: 9, live: true });
  m.light({ pos: P(PF, 12, SOFFIT - 0.8, -1), color: '#ffcf96', intensity: 0.3, range: 8, live: true });
  m.light({ pos: P(PF, LC, 3.9, -6.5), color: '#ffd29a', intensity: 1.0, range: 9, spill: false });
  for (const d of [-9.5, -14, -18.5]) m.light({ pos: P(PF, LC, 3.9, d), color: '#ffd29a', intensity: 1.3, range: 12 });
  m.light({ pos: P(PF, LC - 1.2, 3.5, -8.5), color: '#ff5040', intensity: 0.4, range: 6 });
  for (const s of [6, 12, 18]) m.light({ pos: P(PF, s, 3.7, -8.5), color: '#ffd29a', intensity: 0.9, range: 11 });
  for (const s of [LC + 10, LC + 15]) m.light({ pos: P(PF, s, 3.7, -8.5), color: '#ffd29a', intensity: 1.0, range: 10 });

  // Entrance ramp and step nosings.
  m.use(S.paving);
  m.quad(P(PF, N0, 0, 0.4), P(PF, N1, 0, 0.4), P(PF, N1, FL, -1.2), P(PF, N0, FL, -1.2));
  m.poly([P(PF, N0, 0, 0.4), P(PF, N0, 0, -1.2), P(PF, N0, FL, -1.2), P(PF, N0, FL, 0.4)]); m.poly([P(PF, N1, 0, -1.2), P(PF, N1, 0, 0.4), P(PF, N1, FL, 0.4), P(PF, N1, FL, -1.2)]);
  m.use(S.granite); flat(m, 0, 0.25, N0, 0.4, FL + 0.004); flat(m, N1, 0.25, END - 0.1, 0.4, FL + 0.004);
  const spot: HeroSurface = { mat: 'emissive', tint: '#fff1dc', glow: 6, glowColor: '#ffc27a' };
  downlights(c, 1, LA, GD + 0.4, -1.2, SOFFIT, 2.4, spot); downlights(c, LB, END - 1, GD + 0.4, -1.2, SOFFIT, 2.4, spot);
  downlights(c, LA, LB, -1.9, -1.1, SOFFIT, 2.4, spot);
  m.use(S.steel);
  for (const s of [1.5, 3.0]) { const [x, z] = xz(PF, s, 0.0); m.cyl(x, z, 0.06, y(FL), y(FL + 0.9), 12); m.cyl(x, z, 0.08, y(FL + 0.9), y(FL + 0.96), 12); m.cyl(x, z, 0.12, y(FL), y(FL + 0.03), 12); }
  m.use(S.dark); flat(m, LC - 0.6, -1.9, LC + 0.6, -1.4, FL + 0.006);
  // Security domes under the soffit.
  for (const s of [7.3, 17.3, LC - 3.2, LC + 3.2, N1 + 8.2]) {
    const [x, z] = xz(PF, s, -1.0);
    m.use(S.white); m.cyl(x, z, 0.11, y(SOFFIT - 0.06), y(SOFFIT), 12); m.use(S.dark); m.cyl(x, z, 0.05, y(SOFFIT - 0.15), y(SOFFIT - 0.06), 12, 0.09);
  }
}

/** Solid ground floor behind the glazing, and the columns. */
export function groundSolids(): Vec2[][] {
  const body = [xz(PF, southU(-GD + PW), GD), ...ring(BOW.slice(1, -1)), xz(PF, northU(-GD + PW), GD), PODIUM[5], PODIUM[6]];
  return [body, ...COLS.map((s) => { const [x, z] = xz(PF, s, CD); return Array.from({ length: 8 }, (_, k): Vec2 => [x + CR * Math.cos(k * 0.7854), z + CR * Math.sin(k * 0.7854)]); })];
}
