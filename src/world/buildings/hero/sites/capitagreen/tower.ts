import type { HeroFrame, HeroWindow } from '../../api';
import { distToRing, pointInPoly } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { facade } from './facade';
import { coarse, deck, BAND, frames, hedge, lamp, P2, placeTree, POST, rngOf, SHELL, type K } from './kit';
import { cellAny, INNER_W, LOOK, SURF, winOf } from './look';
import { BAYS, CAV, eastU, FACES, FH, lv, OUTLINE, poly, SKIN, SLAB, STEEL, TERRACES, W, W3, WARM, WHITE, WING } from './plan';

const COL = 0.55;
const OFFICE: HeroWindow = { ...INNER_W, reflect: 0.3, see: 0.8 };

export function shaft(k: K) {
  facade(k);
  terraces(k);
  roofGarden(k);
}

function innerWall(k: K, f: HeroFrame, from: number, to: number, seed: number) {
  const { m, lod, g } = k, n = Math.max(1, Math.round(f.len / 6)), w = f.len / n;
  if (lod === 2) { m.pane(f, 0, g + lv(from), f.len, g + lv(to + 1), 0, { ...OFFICE, lit: LOOK.night, kelvin: 3800, cell: [w, FH], litShare: 0.3, frame: [0.1, 0.3], frameColor: '#a8b0b0', seed }); return; }
  coarse(m, [f.o[0], g, f.o[1]], (m) => { for (let L = from; L <= to; L++) {
    const y = g + lv(L);
    m.use(SURF.columnIn); m.box(f, 0, y + FH - 1.5, 0, f.len, y + FH, 0.25, BAND);
    for (let b = 0; b < n; b++) {
      const win = winOf(cellAny(seed * 3 + b, L), 0.8);
      m.pane(f, b * w, y, (b + 1) * w, y + FH - 1.5, 0, { ...OFFICE, ...win, seed: seed * 100 + L * 7 + b, bars: [4, 1], frameColor: '#8a9496' });
      if (lod === 0) { m.use(SURF.columnIn); m.box(f, b * w, y, 0, b * w + 0.6, y + FH - 1.5, 0.35, SHELL); }
    }
  } });
}

function terraces(k: K) {
  const { m, lod, g } = k, outer = poly(OUTLINE);
  TERRACES.forEach((t, ti) => {
    const y0 = g + lv(t.from), y1 = g + lv(t.to + 1), r = rngOf(500 + ti);
    frames(poly(t.enclosed)).forEach((f, i) => {
      const mid = P2(f, f.len / 2, 0);
      if (distToRing(mid[0], mid[1], outer) > 0.5) innerWall(k, f, t.from, t.to, 20 + ti * 20 + i);
    });
    // exposed frame
    FACES.forEach((f, fi) => {
      const [a, b] = t.open[fi]; if (b <= a) return;
      const w = f.len / BAYS[fi];
      coarse(m, [f.o[0], g, f.o[1]], (m) => {
      m.use(SURF.column);
      for (let i = a; i <= b; i++) {
        if (i === b && i < BAYS[fi] && lod < 2) continue;
        const s = i * w;
        m.box(f, s - COL, y0, -CAV, s + COL, y1, -0.75, lod === 2 ? 1 : POST);
      }
      for (let L = t.from + 1; L <= t.to; L++) m.box(f, a * w, g + lv(L) - 0.7, -1.9, b * w, g + lv(L), -0.85, lod === 2 ? 1 : 1 | 32 | 16);
      m.use(SLAB); m.box(f, a * w, y0 - 0.6, -CAV, b * w, y0, 0.12, BAND);
      if (lod === 0) {
        m.use(SKIN); m.rect(f, a * w, y0, b * w, y0 + 1.3, -0.2);
        m.use(STEEL); m.box(f, a * w, y0 + 1.3, -0.25, b * w, y0 + 1.38, -0.15, BAND);
        hedge(m, f, a * w + 1, b * w - 1, y0, -2.6, r, 1.1, 0);
      }
      });
    });
    for (const vd of t.voids) {
      const R = poly(vd);
      m.use({ mat: 'paving', tint: '#9a968e' }); deck(m, R, y0);
      m.use(SURF.soffit); deck(m, R, y1 - 0.5, true);
      // planting beds and trees
      const us = vd.map((p) => p[0]), vs = vd.map((p) => p[1]);
      let placed = 0;
      for (let tries = 0; tries < 200 && placed < (lod ? 5 : 9); tries++) {
        const p = W(r.range(Math.min(...us), Math.max(...us)), r.range(Math.min(...vs), Math.max(...vs)));
        if (!pointInPoly(p[0], p[1], R) || distToRing(p[0], p[1], R) < 3.6) continue;
        placed++;
        if (placed === 1 && lod < 2) {
          m.use({ mat: 'timber', tint: '#8a6a4c' });
          const c = circle(p, 3.6, 16), ci = circle(p, 3.0, 16);
          m.prism(c, y0, y0 + 0.45, false); m.cap(c, y0 + 0.45, false, [ci]);
        }
        m.use({ mat: 'foliage', tint: '#4a6a30' }); m.cap(circle(p, 3.4, lod ? 6 : 12), y0 + 0.08 + placed * 0.01);
        if (lod === 2) { m.use({ mat: 'foliage', tint: '#4a6e2e' }); m.prism(circle(p, 1.8, 5), y0 + 2, y0 + 6); continue; }
        placeTree(m, p, y0, r.range(7, 11), r, lod === 0 ? 0.7 : 0);
        if (lod === 0 && placed % 2) m.light({ pos: [p[0] + 1.5, y0 + 1, p[1]], color: '#ffe2b0', intensity: 0.9, range: 11, dir: [-0.2, 1, 0], cone: 0.9 });
      }
      if (lod === 0) {
        const c = centroidOf(vd);
        m.light({ pos: W3(c[0], c[1], y1 - 3), color: WARM, intensity: 0.8, range: 26 });
        m.light({ pos: W3(c[0], c[1], y1 - 8), color: WARM, intensity: 0.7, range: 20, dir: [0, 1, 0], cone: 1.3 });
        m.use(lamp(WARM, 1.5));
        for (let i = 0; i < 8; i++) { const p: Vec2 = [c[0] + r.range(-8, 8), c[1] + r.range(-8, 8)], q = W(...p); if (pointInPoly(q[0], q[1], R)) m.cap(circle(q, 0.4, 6), y1 - 0.55, true); }
      }
    }
  });
}

export const circle = (c: Vec2, r: number, n = 16): Vec2[] => Array.from({ length: n }, (_, i) => [c[0] + Math.cos((i / n) * 6.2832) * r, c[1] - Math.sin((i / n) * 6.2832) * r]);
const centroidOf = (p: Vec2[]): Vec2 => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];

function roofGarden(k: K) {
  const { m, lod, g } = k, y = g + lv(5), R = poly(WING), r = rngOf(77);
  m.use({ mat: 'foliage', tint: '#4c6c32' }); deck(m, R, y);
  const fs = frames(R);
  for (const i of [1, 2, 3]) {
    const f = fs[i];
    m.use(WHITE); m.box(f, 0, y - 0.45, -0.4, f.len, y + 0.6, 0.12, 1 | 2 | 16 | 32);
    if (lod === 0) { m.use(SKIN); m.rect(f, 0, y + 0.6, f.len, y + 1.4, -0.1); hedge(m, f, 1, f.len - 1, y + 0.3, -1.2, r, 1, 0); }
  }
  if (lod === 2) return;
  for (const [u, v] of [[5, 67], [14, 68], [24, 66], [6, 76], [15, 76]] as Vec2[]) if (u < eastU(v) - 3) placeTree(m, W(u, v), y, r.range(5, 7.5), r, lod === 0 ? 0.7 : 0);
  if (lod === 0) {
    m.use({ mat: 'timber', tint: '#8a6a4c' }); m.cap(poly([[9, 63], [12, 63], [12, 79], [9, 79]]), y + 0.1);
    m.light({ pos: W3(10, 72, y + 3), color: WARM, intensity: 0.8, range: 14 });
  }
}
