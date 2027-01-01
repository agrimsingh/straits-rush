// Built-up gilt capitals for the roof signs. Outlines are drawn here in units of cap height.
import * as THREE from 'three';
import type { Surface, Vec2 } from '../../_kit/kit';
import { Q, type G } from './geo';

type Pt = [number, number];
interface Glyph { w: number; o: Pt[]; h?: Pt[] }

const T = 0.19, B = 0.165; // stem and bar
const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });

function glyphs(n: number): Record<string, Glyph> {
  const q = Math.max(2, n >> 2), h = n >> 1;
  return {
    T: { w: 0.74, o: [[0.275, 0], [0.465, 0], [0.465, 1 - B], [0.74, 1 - B], [0.74, 1], [0, 1], [0, 1 - B], [0.275, 1 - B]] },
    H: { w: 0.8, o: [[0, 0], [T, 0], [T, 0.43], [0.8 - T, 0.43], [0.8 - T, 0], [0.8, 0], [0.8, 1], [0.8 - T, 1], [0.8 - T, 0.43 + B], [T, 0.43 + B], [T, 1], [0, 1]] },
    E: { w: 0.64, o: [[0, 0], [0.64, 0], [0.64, B], [T, B], [T, 0.43], [0.58, 0.43], [0.58, 0.43 + B], [T, 0.43 + B], [T, 1 - B], [0.63, 1 - B], [0.63, 1], [0, 1]] },
    F: { w: 0.62, o: [[0, 0], [T, 0], [T, 0.41], [0.56, 0.41], [0.56, 0.41 + B], [T, 0.41 + B], [T, 1 - B], [0.62, 1 - B], [0.62, 1], [0, 1]] },
    L: { w: 0.6, o: [[0, 0], [0.6, 0], [0.6, B], [T, B], [T, 1], [0, 1]] },
    N: { w: 0.82, o: [[0, 0], [0.18, 0], [0.18, 0.68], [0.62, 0], [0.82, 0], [0.82, 1], [0.64, 1], [0.64, 0.32], [0.2, 1], [0, 1]] },
    U: { w: 0.8, o: [[0, 1], ...arc(0.4, 0.36, 0.4, 0.37, 180, 360, h), [0.8, 1], [0.8 - T, 1], ...arc(0.4, 0.36, 0.4 - T, 0.37 - B, 0, -180, h), [T, 1]] },
    O: { w: 0.94, o: arc(0.47, 0.5, 0.47, 0.515, 0, 360, n).slice(0, -1), h: arc(0.47, 0.5, 0.47 - 0.2, 0.515 - B, 0, 360, n).slice(0, -1) },
    R: {
      w: 0.78,
      o: [[0, 0], [T, 0], [T, 0.39], [0.36, 0.39], [0.57, 0], [0.79, 0], [0.56, 0.42], ...arc(0.45, 0.695, 0.3, 0.305, -60, 90, q + 2), [0, 1]],
      h: [[T, 0.55], ...arc(0.44, 0.695, 0.12, 0.145, -90, 90, q), [T, 0.84]],
    },
  };
}

const TEXT = 'THE FULLERTON HOTEL', TRACK = 0.17, SPACE = 0.42;
interface Item { x: number; g: Glyph; pts: Pt[]; tris: number[][] }
const cache = new Map<number, { width: number; items: Item[] }>();
function layout(n: number) {
  let c = cache.get(n);
  if (c) return c;
  const G_ = glyphs(n), items: Item[] = [];
  let x = 0;
  for (const ch of TEXT) {
    if (ch === ' ') { x += SPACE; continue; }
    const g = G_[ch], v = (p: Pt) => new THREE.Vector2(p[0], p[1]);
    items.push({ x, g, pts: [...g.o, ...(g.h ?? [])], tris: THREE.ShapeUtils.triangulateShape(g.o.map(v), g.h ? [g.h.map(v)] : []) });
    x += g.w + TRACK;
  }
  c = { width: x - TRACK, items };
  cache.set(n, c);
  return c;
}

/** Lettering centred on cx with its baseline at y, `width` wide, standing off the wall from z0 to z1. */
export function lettering(b: G, face: Surface, side: Surface | null, cx: number, y: number, width: number, cap: number, z0: number, z1: number, n = 20) {
  const L = layout(n), sx = width / L.width, x0 = cx - width / 2;
  for (const it of L.items) {
    const P = it.pts.map(([u, v]): Vec2 => [x0 + (it.x + u) * sx, y + v * cap]);
    b.begin(face);
    const ids = P.map(([u, v]) => b.vert(u, v, z1, 0, 0, 1, u, v));
    for (const [i, j, k] of it.tris) {
      const c = (P[j][0] - P[i][0]) * (P[k][1] - P[i][1]) - (P[j][1] - P[i][1]) * (P[k][0] - P[i][0]);
      if (c > 0) b.tri(ids[i], ids[j], ids[k]); else b.tri(ids[i], ids[k], ids[j]);
    }
    if (!side) continue;
    const loop = (from: number, len: number, hole: boolean) => {
      let area = 0;
      for (let i = 0; i < len; i++) { const p = P[from + i], q = P[from + ((i + 1) % len)]; area += p[0] * q[1] - q[0] * p[1]; }
      const sg = (area > 0) !== hole ? 1 : -1;
      for (let i = 0; i < len; i++) {
        const p = P[from + i], q = P[from + ((i + 1) % len)];
        Q(b, side, [[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]], [(q[1] - p[1]) * sg, -(q[0] - p[0]) * sg, 0]);
      }
    };
    loop(0, it.g.o.length, false);
    if (it.g.h) loop(it.g.o.length, it.g.h.length, true);
  }
}
