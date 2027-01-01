// Street furniture and service fittings seen around the tower base and podium.
import { Rng } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import { LOCAL as L, at, frameOn } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface } from '../../api';
import { Batch, M, art, beam, bev, face, shrub, xz } from './kit';
import type { K } from './kit';

const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.6, wear: 0.35, ...o });

function put(k: K, key: string, f: HeroFrame, s: number, y: number, d: number, build: (q: HeroMesh) => void, turn = 0) {
  if (k.lod) return;
  const mod = k.m.module(key, build), o = { surf: k.indoor ? { indoor: k.indoor } : undefined };
  if (!turn) { k.m.place(mod, f, s, y, d, o); return; }
  const [x, z] = xz(f, s, d), c = Math.cos(turn), n = Math.sin(turn);
  k.m.place(mod, frameOn([x, z], [x + f.t[0] * c - f.t[1] * n, z + f.t[0] * n + f.t[1] * c]), 0, y, 0, o);
}
const disc = (q: HeroMesh, s: number, h: number, d: number, r: number, n = 12) => q.poly(Array.from({ length: n }, (_, i): Vec3 => [s + Math.cos((i / n) * 6.2832) * r, h + Math.sin((i / n) * 6.2832) * r, d]));

/** Green public litter bin. */
export const bin = (k: K, f: HeroFrame, s: number, y: number, d: number) => put(k, 'bin', f, s, y, d, (q) => {
  const g = paint('#2f6a55', { rough: 0.55 });
  q.use(g).cyl(0, 0, 0.27, 0, 0.62, 14, 0.29, false);
  q.use(M.shadow).cyl(0, 0, 0.24, 0.62, 0.82, 10, 0.24, false);
  bev(q.use(g), L, -0.3, 0.6, -0.3, -0.2, 0.84, 0.2, 0.02, 15); bev(q, L, 0.2, 0.6, -0.3, 0.3, 0.84, 0.2, 0.02, 15);
  q.cyl(0, 0, 0.31, 0.82, 0.92, 14, 0.3, false); q.cyl(0, 0, 0.3, 0.92, 1.0, 14, 0.2);
  q.use(M.steel).cyl(0, 0, 0.12, 1.0, 1.01, 8);
});

/** Steel bollard with a chevron band. */
export const bollard = (k: K, f: HeroFrame, s: number, y: number, d: number) => put(k, 'bollard', f, s, y, d, (q) => {
  q.use(M.steel).cyl(0, 0, 0.09, 0, 0.95, 10, 0.09, false); q.cyl(0, 0, 0.09, 0.95, 1.0, 10, 0.06);
  q.use(paint('#b8963a')).cyl(0, 0, 0.095, 0.62, 0.86, 10, 0.095, false);
  q.use(M.dark).cyl(0, 0, 0.098, 0.71, 0.77, 10, 0.098, false);
  q.cyl(0, 0, 0.13, 0, 0.03, 10);
});

export const cone = (k: K, f: HeroFrame, s: number, y: number, d: number) => put(k, 'cone', f, s, y, d, (q) => {
  const o = paint('#b88a3c');
  bev(q.use(o), L, -0.17, 0, -0.17, 0.17, 0.04, 0.17, 0.01, 31);
  q.cyl(0, 0, 0.13, 0.04, 0.68, 10, 0.03);
  q.use(paint('#cfcac0')).cyl(0, 0, 0.092, 0.3, 0.42, 10, 0.074, false);
});

/** A-frame menu board with lines of chalk. */
export const menu = (k: K, f: HeroFrame, s: number, y: number, d: number, v = 0) => put(k, `menu${v % 3}`, f, s, y, d, (q) => {
  const r = new Rng(40 + v), P = (x: number, t: number, side: number, o = 0): Vec3 => [x, 0.25 + t * 0.8, side * (0.24 - t * 0.22 + o)];
  for (const side of [1, -1]) {
    const dir: Vec3 = [0, 0.3, side];
    face(q.use(M.timberDark), [P(-0.3, -0.05, side), P(0.3, -0.05, side), P(0.3, 1.04, side), P(-0.3, 1.04, side)], dir);
    face(q.use(paint('#2c2f2e', { rough: 0.9 })), [P(-0.26, 0, side, 0.008), P(0.26, 0, side, 0.008), P(0.26, 1, side, 0.008), P(-0.26, 1, side, 0.008)], dir);
    for (let i = 0; i < 7; i++) {
      const t = 0.86 - i * 0.12, w = i ? r.range(0.18, 0.36) : 0.34, h = i ? 0.025 : 0.06;
      q.use(paint(i ? '#b9b4a8' : ['#c0a070', '#a8b098', '#c09080'][v % 3], { rough: 0.9 }));
      face(q, [P(-0.2, t, side, 0.014), P(-0.2 + w, t, side, 0.014), P(-0.2 + w, t + h, side, 0.014), P(-0.2, t + h, side, 0.014)], dir);
      if (i) face(q, [P(0.15, t, side, 0.014), P(0.21, t, side, 0.014), P(0.21, t + h, side, 0.014), P(0.15, t + h, side, 0.014)], dir);
    }
    q.use(M.timberDark);
    for (const x of [-0.28, 0.28]) beam(q, [x, 0, side * 0.3], [x, 1.08, 0], 0.035, 4);
  }
}, 0.25 - (v % 3) * 0.3);

/** Wall-mounted CCTV camera looking out along +d. */
export const cctv = (k: K, f: HeroFrame, s: number, y: number, d: number) => put(k, 'cctv', f, s, y, d, (q) => {
  q.use(paint('#c8c8c4'));
  q.box(L, -0.05, -0.08, 0, 0.05, 0.08, 0.03, 61);
  beam(q, [0, 0, 0.02], [0, 0.05, 0.18], 0.03, 4);
  beam(q, [0, 0.1, 0.1], [0, 0.02, 0.38], 0.1, 6);
  face(q.use(M.shadow), [[-0.035, -0.02, 0.39], [0.035, -0.02, 0.39], [0.035, 0.05, 0.4], [-0.035, 0.05, 0.4]], [0, 0, 1]);
});

/** Split-unit condenser standing against a wall at d. */
export const condenser = (k: K, f: HeroFrame, s: number, y: number, d: number) => put(k, 'cond', f, s, y, d, (q) => {
  bev(q.use(paint('#bdbab2', { wear: 0.5 })), L, -0.45, 0.1, 0.1, 0.45, 0.75, 0.45, 0.03, 63);
  disc(q.use(M.shadow), -0.1, 0.42, 0.455, 0.25);
  q.use(M.aluGrey);
  for (let i = -2; i <= 2; i++) q.rect(L, -0.34, 0.41 + i * 0.09, 0.14, 0.43 + i * 0.09, 0.46);
  q.use(M.dark);
  for (const x of [-0.35, 0.35]) q.box(L, x - 0.02, 0.05, 0, x + 0.02, 0.1, 0.48, 61);
  beam(q.use(paint('#a8a59c')), [0.45, 0.25, 0.2], [0.7, 0.25, 0.05], 0.06, 4);
  beam(q, [0.7, 0.25, 0.05], [0.7, 1.6, 0.05], 0.06, 4);
});

/** Electrical or meter cabinet. */
export const cabinet = (k: K, f: HeroFrame, s: number, y: number, d: number, big = false) => put(k, `cab${big}`, f, s, y, d, (q) => {
  const w = big ? 0.6 : 0.3, h = big ? 1.5 : 0.8, t = big ? 0.5 : 0.22;
  bev(q.use(big ? paint('#a9a8a2', { wear: 0.5 }) : paint('#8d9092', { wear: 0.5 })), L, -w, 0, 0, w, h, t, 0.025);
  q.use(M.dark).rect(L, -0.008, 0.08, 0.008, h - 0.08, t + 0.005);
  q.rect(L, 0.05, h * 0.5, 0.08, h * 0.5 + 0.12, t + 0.006);
  q.use(M.louvreDark).rect(L, -w + 0.1, 0.12, -0.1, 0.3, t + 0.005);
  if (!big) { q.use(M.steel); for (const x of [-0.15, 0.1]) q.box(L, x - 0.02, h, 0.02, x + 0.02, h + 1.6, 0.06, 13); }
});

/** Rainwater downpipe with brackets and a shoe. */
export function downpipe(k: K, f: HeroFrame, s: number, y0: number, y1: number, d: number) {
  if (k.lod) return;
  const m = k.m, [x, z] = xz(f, s, d + 0.12);
  m.use(paint('#7c7e7e', { wear: 0.5 })).cyl(x, z, 0.07, y0 + 0.25, y1, 8, 0.07, false);
  beam(m, at(f, s, y0 + 0.3, d + 0.12), at(f, s, y0 + 0.08, d + 0.35), 0.13, 6);
  m.use(M.dark);
  for (let y = y0 + 1; y < y1; y += 2.4) m.box(f, s - 0.09, y, d, s + 0.09, y + 0.05, d + 0.2, 61);
}

/** Conduit run along a wall. */
export function conduit(k: K, f: HeroFrame, s0: number, s1: number, y: number, d: number, n = 2) {
  if (k.lod) return;
  for (let i = 0; i < n; i++) k.m.use(i ? M.steel : paint('#8a4a40')).box(f, s0, y + i * 0.12, d + 0.04, s1, y + i * 0.12 + 0.06, d + 0.1, 49);
  k.m.use(M.dark);
  for (let s = s0 + 0.5; s < s1; s += 2.5) k.m.box(f, s, y - 0.04, d, s + 0.05, y + n * 0.12, d + 0.12, 29);
}

/** Painted steel service door in a frame. */
export function serviceDoor(k: K, f: HeroFrame, s: number, y: number, d: number, w = 1.8, tint: Hex = '#6f7478') {
  if (k.lod) return;
  const m = k.m;
  m.use(paint(tint, { wear: 0.5 })).rect(f, s, y, s + w, y + 2.4, d + 0.03);
  m.use(M.aluDark);
  bev(m, f, s - 0.08, y, d, s, y + 2.4, d + 0.1, 0.02, 13); bev(m, f, s + w, y, d, s + w + 0.08, y + 2.4, d + 0.1, 0.02, 13);
  bev(m, f, s - 0.08, y + 2.4, d, s + w + 0.08, y + 2.5, d + 0.1, 0.02, 61);
  m.use(M.dark).rect(f, s + w / 2 - 0.01, y, s + w / 2 + 0.01, y + 2.4, d + 0.035);
  m.use(M.louvreDark);
  for (const o of [0.2, w / 2 + 0.2]) m.rect(f, s + o, y + 0.25, s + o + w / 2 - 0.4, y + 0.7, d + 0.04);
  m.use(M.steel);
  for (const o of [-0.1, 0.1]) m.box(f, s + w / 2 + o - 0.015, y + 0.95, d + 0.03, s + w / 2 + o + 0.015, y + 1.2, d + 0.09, 13);
  m.use({ mat: 'emissive', tint: '#4f8a5c', glow: 0.5, glowColor: '#50c070' }).rect(f, s + w / 2 - 0.18, y + 2.6, s + w / 2 + 0.18, y + 2.75, d + 0.05);
}

/** Small notice plate on a column. */
export function notice(k: K, f: HeroFrame, s: number, y: number, d: number, tint: Hex = '#9a4a44') {
  if (k.lod) return;
  k.m.use(paint('#cfcfcb')).rect(f, s - 0.15, y, s + 0.15, y + 0.4, d);
  k.m.use(paint(tint)).rect(f, s - 0.13, y + 0.02, s + 0.13, y + 0.2, d + 0.005);
  k.m.use(M.dark).rect(f, s - 0.09, y + 0.27, s + 0.09, y + 0.31, d + 0.005);
}

/** Slatted bench. */
export const bench = (k: K, f: HeroFrame, s: number, y: number, d: number) => put(k, 'bench', f, s, y, d, (q) => {
  q.use(M.steel);
  for (let i = 0; i < 4; i++) q.box(L, -1.2, 0.43, -0.22 + i * 0.115, 1.2, 0.47, -0.13 + i * 0.115, 61);
  q.use(M.dark);
  for (const x of [-0.9, 0.9]) { q.box(L, x - 0.03, 0, -0.15, x + 0.03, 0.43, 0.15, 15); q.box(L, x - 0.02, 0.47, -0.18, x + 0.02, 0.65, 0.15, 31); }
});

/** Drain grating set in paving. */
export function grate(k: K, f: HeroFrame, s0: number, s1: number, y: number, d: number) {
  if (k.lod) return;
  k.m.use({ mat: 'perforated', tint: '#3a3c3e', rough: 0.7 }).box(f, s0, y, d, s1, y + 0.006, d + 0.25, 16);
}

/** Clump of bamboo, about 3 m tall. */
export function bamboo(k: K, f: HeroFrame, s: number, y: number, d: number, sc = 1) {
  const v = Math.abs(Math.round(s * 3)) % 2;
  if (k.lod) return;
  const mod = k.m.module(`bamboo${v}`, (q) => {
    const g = new Rng(70 + v), bs = [new Batch(), new Batch()];
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4, r = g.range(0.05, 0.3), h = g.range(2.2, 3.3), o: Vec3 = [Math.cos(a) * r, 0, Math.sin(a) * r], t: Vec3 = [o[0] * 2.2, h, o[2] * 2.2];
      beam(q.use({ mat: 'paint', tint: '#6f7a4a', rough: 0.6 }), o, t, 0.035, 3);
      for (let j = 0; j < 34; j++) {
        const u = g.range(0.2, 1), b = g.range(0, 6.28), c: Vec3 = [o[0] + (t[0] - o[0]) * u + Math.cos(b) * 0.25, h * u, o[2] + (t[2] - o[2]) * u + Math.sin(b) * 0.25];
        bs[j % 3 ? 0 : 1].leaf(c, [Math.cos(b) * 0.7, -0.7, Math.sin(b) * 0.7], g.range(0.3, 0.5), [Math.cos(b) * 0.6, 0.8, Math.sin(b) * 0.6], g, j % 2 === 0);
      }
    }
    bs[0].flush(q, { ...M.leaf, tint: '#465e30' }); bs[1].flush(q, { ...M.leaf2, tint: '#566c38' });
  });
  k.m.place(mod, f, s, y, d, { scale: [sc, sc, sc], surf: k.indoor ? { indoor: k.indoor } : undefined });
}

/** Round granite planter of the forecourt. */
export function planter(k: K, f: HeroFrame, s: number, y: number, d: number) {
  put(k, 'planter', f, s, y, d, (q) => {
    q.use({ mat: 'tile', tint: '#6e7276', rough: 0.7, wear: 0.4, scale: 0.5 }).cyl(0, 0, 1.0, 0, 0.55, 20, 1.0, false);
    q.use(M.granite2).cyl(0, 0, 1.02, 0.55, 0.6, 20);
    q.use(M.soil).cyl(0, 0, 0.88, 0.6, 0.61, 16);
  });
  const [x, z] = xz(f, s, d); shrub(k, x, y + 0.5, z, 0.85);
}

/** Bus-stop pole with its route plates. */
export const busPole = (k: K, f: HeroFrame, s: number, y: number, d: number) => put(k, 'buspole', f, s, y, d, (q) => {
  q.use(M.aluGrey).cyl(0, 0, 0.07, 0, 4.3, 8);
  bev(q.use(paint('#2f5a6e')), L, -0.35, 1.9, 0.05, 0.35, 4.4, 0.16, 0.02, 63);
  q.use(art('buspole')).rect(L, -0.34, 1.92, 0.34, 4.38, 0.17);
});
