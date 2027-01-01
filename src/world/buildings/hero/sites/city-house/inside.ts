// Furnished interiors behind the clear glazing of City House.
import { centroid } from '../../../core/geom';
import { artwork, at, cafeModule, counter, deskModule, E, facing, flat, frameOn, hash, I, M, potModule, tableModule, tiledCap } from './kit';
import type { HeroFrame, HeroMesh, HeroSurface, Vec2 } from './kit';
import { bbox3, CAN0, FLR, G, K, SOF } from './look';
import { bulbModule, lowTableModule, put, sofaModule, spotModule } from './props';

/** Inward-facing frame on edge i of a grid polygon. */
export function edgeIn(pts: Vec2[], i: number): HeroFrame {
  const r = G.ring(pts), c = centroid(r), a = r[i], b = r[(i + 1) % r.length], f = frameOn(a, b);
  const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  return (c[0] - mx) * f.n[0] + (c[1] - mz) * f.n[1] > 0 ? f : frameOn(b, a);
}

export function shell(m: HeroMesh, pts: Vec2[], h0: number, h1: number, walls: number[], floor: HeroSurface, wall: HeroSurface, ceil: HeroSurface) {
  const r = G.ring(pts);
  m.use(floor); tiledCap(m, r, h0, 3);
  m.use(ceil); tiledCap(m, r, h1, 3, true);
  m.use(wall);
  for (const i of walls) { const f = edgeIn(pts, i); m.rect(f, 0, h0, f.len, h1); }
}

const inside = (p: Vec2, pts: Vec2[]) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const clear = (u: number, v: number, pts: Vec2[], r: number) => [[r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => inside([u + a, v + b], pts));
const spot = (u: number, v: number, a: number) => { const p = G.P(u, v); return facing(p[0], p[1], Math.cos(a), Math.sin(a)); };

/** Open office or lounge on the mezzanine, lit by rows of small ceiling lights. */
export function mezzanine(m: HeroMesh, pts: Vec2[], y: number, walls: number[], seed: number) {
  const top = SOF - 0.05, k = 0.55, dim = seed === 2;
  // coworking floors: timber boards, pale exposed ceiling, red joinery
  // `glow` here scales the room's night light (see behindGlass); it gathers under the ceiling fittings
  const wall = I('plaster', dim ? '#7a766e' : '#b8b4ac', { indoor: k, glow: 1.5, wash: [top, 3.4] });
  shell(m, pts, y, top, walls, I('timber', '#a8845c', { indoor: k, glow: 0.7 }), wall, I('plaster', dim ? '#6e6a64' : '#b4b2ac', { indoor: k, glow: 1.1 }));
  // the long back wall changes finish from zone to zone
  const back = edgeIn(pts, walls[1]), zones = Math.max(1, Math.round(back.len / 3.8)), zw = back.len / zones;
  const finishes: HeroSurface[] = [
    I('timber', '#8a6444', { indoor: k, glow: 1.6, wash: [top, 2.6] }),
    I('concrete', '#9c9a96', { indoor: k, glow: 1.5, wash: [top, 3.2] }),
    I('fabric', '#6a7472', { indoor: k, glow: 1.6, wash: [top, 3] }),
    I('plaster', '#c4c0b8', { indoor: k, glow: 1.7, wash: [top, 3.2] }),
    I('brick', '#8a6a5a', { indoor: k, glow: 1.5, wash: [top, 3.4] }),
  ];
  for (let i = 0; i < zones; i++) {
    const a = i * zw, b = a + zw, q = Math.floor(hash(seed, i, 31) * finishes.length);
    m.use(finishes[q]); m.rect(back, a + 0.15, y, b - 0.15, top - 0.5, 0.02);
    m.use(I('concrete', '#9a9894', { indoor: k, glow: 0.9 })); m.box(back, a - 0.2, y, 0, a + 0.2, top, 0.45, 13);
    if (hash(seed, i, 32) < 0.6) { m.use(I('steel-dark', '#3a3c3e', { indoor: k, glow: 0.6 })); m.box(back, a + 0.6, y, 0.02, b - 0.8, y + 1.3 + hash(seed, i, 33), 0.5, 29); }
  }
  const us = pts.map((p) => p[0]), vs = pts.map((p) => p[1]);
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  const desk = deskModule(m), tab = tableModule(m, 'mtable', I('timber', '#9a7450', { indoor: k }), I('fabric', '#5a5048', { indoor: k }), M.inDark), lamp = spotModule(m);
  const base = Math.atan2(G.P(0, 1)[1] - G.P(0, 0)[1], G.P(0, 1)[0] - G.P(0, 0)[0]);
  let n = 0;
  for (let u = u0 + 1.4; u < u1; u += 2.6) for (let v = v0 + 1.5; v < v1; v += 2.8) {
    if (!clear(u, v, pts, 1.1)) continue;
    const r = hash(seed, n++, 1), j = (hash(seed, n, 2) - 0.5) * 0.5;
    m.place(r < 0.55 ? desk : tab, spot(u + j, v, base + (r < 0.55 ? 0 : 1.57) + j * 0.3), 0, y, 0);
  }
  const [du, dv] = dim ? [1.2, 1.5] : [1.8, 2.0];
  for (let u = u0 + 0.8; u < u1; u += du) for (let v = v0 + 0.8; v < v1; v += dv) if (clear(u, v, pts, 0.5)) m.place(lamp, spot(u, v, 0), 0, top, 0);
  const c = centroid(pts), long = u1 - u0 > 14;
  for (const t of long ? [-0.3, 0, 0.3] : [-0.25, 0.25]) {
    const p = long ? G.W(c[0] + t * (u1 - u0), top - 0.8, c[1]) : G.W(c[0], top - 0.8, c[1] + t * (v1 - v0));
    m.light({ pos: p, color: seed === 2 ? '#ffd09a' : '#ffdcb0', intensity: 0.7, range: 9 });
  }
  const f = edgeIn(pts, walls[1]);
  const red = I('paint', '#b8483a', { indoor: k, detail: 0.3 }), L = Math.min(f.len - 1, 7), s0 = (f.len - L) / 2;
  counter(m, f, s0, s0 + L, y, 0.65, red, I('marble', '#d8d6d0', { indoor: k }));
  m.use(red); m.box(f, s0, y + 1.7, 0, s0 + L, y + 2.5, 0.4, 61); m.box(f, s0 + L - 1.2, y, 0, s0 + L, y + 2.5, 0.7, 29);
  if (s0 > 1.5) artwork(m, f, 0.4, y + 1.0, Math.min(s0 - 0.3, 3), y + 2.6, 0.03, seed, ['#c8506a', '#d88a50', '#8a3a5a', '#e0b070', '#a04060'], (c2) => I('paint', c2, { indoor: k, detail: 0.3 }));
}

export function cafe(m: HeroMesh, pts: Vec2[], fc: HeroFrame, fw: HeroFrame) {
  const y = FLR, top = CAN0 - 0.1;
  shell(m, pts, y, top, [0, 1, 2], I('timber', '#6e5440'), I('plaster', '#8a5c3a'), I('timber', '#6a4a30'));
  const backW = edgeIn(pts, 1), endW = edgeIn(pts, 2);
  // counter and shelves on the back wall
  const c0 = backW.len * 0.35, c1 = backW.len - 1.5;
  counter(m, backW, c0, c1, y, 1.8, I('timber', '#4e3a2c'), I('marble', '#cfc8bc'));
  for (let r = 0; r < 2; r++) {
    m.use(M.inTimber); m.box(backW, c0, y + 1.25 + r * 0.4, 0, c1, y + 1.29 + r * 0.4, 0.3, 49);
    for (let s = c0 + 0.2; s < c1 - 0.2; s += 0.35) {
      const h = hash(r, Math.round(s * 10));
      if (h < 0.25) continue;
      m.use(I('paint', ['#8a5a3a', '#c8b898', '#4a6a58', '#a07848'][Math.floor(h * 4)]));
      m.box(backW, s, y + 1.29 + r * 0.4, 0.08, s + 0.16, y + 1.43 + r * 0.4 + h * 0.1, 0.24, 29);
    }
  }
  m.use(M.inSteel); bbox3(m, backW, c0 + 0.6, y + 1.0, 1.2, c0 + 1.5, y + 1.45, 1.7, 0.03);
  m.use(E('#ffc080', 0.6, '#b89068', { indoor: 1 })); m.box(backW, c1 - 1.6, y + 1.0, 1.2, c1 - 0.3, y + 1.4, 1.75, 31);
  for (let i = 0; i < 3; i++) {
    const s = c0 + 0.5 + i * 1.3;
    m.use(M.inDark); m.rect(backW, s, y + 2.05, s + 1.1, y + 2.45, 0.05);
    m.use(M.inSoft); for (let j = 0; j < 3; j++) m.rect(backW, s + 0.1, y + 2.11 + j * 0.11, s + 0.6 + j * 0.15, y + 2.15 + j * 0.11, 0.06);
  }
  artwork(m, endW, 1.2, y + 1.1, endW.len - 1.2, y + 2.2, 0.03, 4, ['#6a5a48', '#a88a60', '#3e5a4c', '#c8b8a0', '#7a4a38'], (c) => I('paint', c, { detail: 0.3 }));
  put(m, sofaModule(m), endW, endW.len / 2, y, 0.6);
  const set = cafeModule(m, 'inset', I('timber', '#a07a54'), I('fabric', '#4e5a50'), M.inDark), bulb = bulbModule(m);
  const us = pts.map((p) => p[0]), vs = pts.map((p) => p[1]);
  let n = 0;
  for (let u = Math.min(...us) + 1.3; u < Math.max(...us) - 2.6; u += 2.3) for (let v = Math.min(...vs) + 1.5; v < Math.max(...vs) - 1.8; v += 2.4) {
    if (!clear(u, v, pts, 1.2)) continue;
    n++;
    m.place(set, spot(u, v, hash(n, 1) * 3), 0, y, 0);
  }
  // clusters of warm bulbs just inside the glazing
  for (const [f, s0, s1, cnt] of [[fw, 0.7, 5.0, 22], [fc, fc.len * 0.55, fc.len - 0.6, 10]] as const) {
    for (let i = 0; i < cnt; i++) m.place(bulb, f, s0 + ((i + hash(i, s0, 1)) / cnt) * (s1 - s0), top - 0.3 - hash(i, s0, 2) * 0.35, -0.7 - (i % 3) * 1.1 - hash(i, s0, 3) * 0.5);
  }
  m.use(E('#ffa850', 0.5, '#c08a58', { indoor: 1 })); for (let r = 0; r < 2; r++) m.rect(backW, c0, y + 1.19 + r * 0.4, c1, y + 1.25 + r * 0.4, 0.2);
  put(m, potModule(m), fw, 1.2, y, -0.8);
  m.light({ pos: at(fc, fc.len / 2, top - 0.6, -2.5), color: '#ffc890', intensity: 0.9, range: 8 });
  m.light({ pos: at(fw, 4, top - 0.6, -2.5), color: '#ffc890', intensity: 0.9, range: 8 });
}

export function lobby(m: HeroMesh, pts: Vec2[], y: number, top: number, fe: HeroFrame, fc: HeroFrame) {
  shell(m, pts, y, top, [0, 1, 2], K.inStone, I('granite-polished', '#b4aa9c', { rough: 0.35, scale: 1.5 }), I('plaster', '#d4d0c8'));
  const w = edgeIn(pts, 1), L = w.len;
  // lift doors in a timber-lined wall
  m.use(M.inTimber); m.rect(w, L * 0.25, y, L * 0.75, top, 0.03);
  for (let i = -1; i <= 1; i++) {
    const s = L / 2 + i * 2.6;
    m.use(M.inDark); m.rect(w, s - 0.75, y, s + 0.75, y + 2.6, 0.05);
    m.use(M.inSteel); m.rect(w, s - 0.6, y, s - 0.01, y + 2.45, 0.07); m.rect(w, s + 0.01, y, s + 0.6, y + 2.45, 0.07);
    m.use(M.inSoft); m.rect(w, s - 0.2, y + 2.75, s + 0.2, y + 2.85, 0.06);
  }
  // reception desk
  const d = L * 0.84;
  m.use(I('timber', '#6a4c38')); bbox3(m, w, d - 1.3, y, 1.6, d + 1.3, y + 1.05, 2.3, 0.03, 30);
  m.use(I('marble', '#d8d0c4')); m.box(w, d - 1.35, y + 1.05, 1.55, d + 1.35, y + 1.1, 2.38, 63);
  m.use(M.inDark); m.box(w, d - 0.5, y + 1.1, 1.8, d + 0.1, y + 1.45, 1.84, 31);
  // directory board
  m.use(M.inDark); m.box(w, 1.0, y + 0.9, 0, 2.6, y + 2.5, 0.06, 61);
  m.use(M.inSoft); for (let i = 0; i < 9; i++) m.rect(w, 1.15, y + 1.05 + i * 0.15, 1.9 + hash(i, 3) * 0.5, y + 1.1 + i * 0.15, 0.07);
  // lounge by the far end
  const e = edgeIn(pts, 2);
  put(m, sofaModule(m), e, e.len / 2, y, 0.8, 0.05);
  put(m, lowTableModule(m), e, e.len / 2 + 0.1, y, 2.0, 0.7);
  artwork(m, e, e.len / 2 - 1.4, y + 1.4, e.len / 2 + 1.4, y + 2.9, 0.03, 8, ['#c8bca8', '#8a5a44', '#5a6870', '#b09a70', '#3e4a50'], (c) => I('paint', c, { detail: 0.3 }));
  const pot = potModule(m);
  put(m, pot, w, 0.6, y, 0.6); put(m, pot, e, 0.7, y, 0.7, 1);
  // linear ceiling lights
  for (let s = 4; s < fe.len - 1; s += 2.2) for (const dd of [-1.6, -4.0]) {
    m.use(E('#ffe2bc', 1.3 + hash(s * 10, dd * 10) * 0.3, '#f0e6d8', { indoor: 0.8 }));
    flat(m, fe, s - 0.7, s + 0.7, dd - 0.08, dd + 0.08, top - 0.02, true);
  }
  m.light({ pos: at(fe, fe.len * 0.45, top - 0.6, -2.8), color: '#ffdcb4', intensity: 0.9, range: 9 });
  m.light({ pos: at(fe, fe.len * 0.75, top - 0.6, -2.8), color: '#ffdcb4', intensity: 0.9, range: 9 });
  m.light({ pos: at(fc, fc.len / 2, top - 0.6, -2.5), color: '#ffdcb4', intensity: 0.8, range: 8 });
}
