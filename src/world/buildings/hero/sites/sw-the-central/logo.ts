// The orange "clarke quay central" lettering, extruded off the wall.
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from '../sw-havelock-2/kit';

const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 10): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
// x-height is 0.7; stroke half width 0.1.
const G: Record<string, [number, Vec2[][]]> = {
  c: [0.62, [arc(0.35, 0.35, 0.25, 0.25, 45, 315)]],
  e: [0.7, [[[0.12, 0.36], [0.6, 0.36], ...arc(0.35, 0.35, 0.25, 0.25, 2, 320, 11)]]],
  n: [0.66, [[[0.1, 0], [0.1, 0.7]], [[0.1, 0.4], ...arc(0.33, 0.4, 0.23, 0.2, 180, 0, 7).slice(1), [0.56, 0]]]],
  t: [0.46, [[[0.2, 0.95], [0.2, 0.22], ...arc(0.34, 0.22, 0.14, 0.12, 180, 270, 3).slice(1), [0.44, 0.1]], [[0.0, 0.6], [0.44, 0.6]]]],
  r: [0.44, [[[0.1, 0], [0.1, 0.7]], [[0.1, 0.4], ...arc(0.36, 0.4, 0.26, 0.2, 180, 80, 4).slice(1)]]],
  a: [0.7, [arc(0.34, 0.35, 0.24, 0.25, 0, 360, 12), [[0.6, 0], [0.6, 0.7]]]],
  l: [0.2, [[[0.1, 0], [0.1, 1]]]],
  k: [0.62, [[[0.1, 0], [0.1, 1]], [[0.52, 0.7], [0.14, 0.32]], [[0.24, 0.4], [0.56, 0]]]],
  q: [0.7, [arc(0.34, 0.35, 0.24, 0.25, 0, 360, 12), [[0.6, -0.28], [0.6, 0.7]]]],
  u: [0.66, [[[0.1, 0.7], [0.1, 0.3], ...arc(0.33, 0.3, 0.23, 0.2, 180, 360, 7).slice(1)], [[0.56, 0.7], [0.56, 0]]]],
  y: [0.64, [[[0.08, 0.7], [0.33, 0.08]], [[0.58, 0.7], [0.2, -0.28]]]],
};
const GAP = 0.14;
export const wordWidth = (w: string, h: number) => ([...w].reduce((s, c) => s + G[c][0] + GAP, 0) - GAP) * h;

function word(k: Kit, f: HeroFrame, text: string, s: number, h0: number, h: number, d: number, dep: number, face: HeroSurface, side: HeroSurface, half = 0.105) {
  let x = s;
  const P = (p: Vec2, dd: number): Vec3 => k.p(f, x + p[0] * h, h0 + p[1] * h, dd);
  const out: Vec3 = [f.n[0], 0, f.n[1]];
  for (const c of text) {
    const [w, strokes] = G[c];
    for (const full of strokes) {
      // At a distance two points in three are plenty for each curve.
      const st = !k.near && full.length > 4 ? full.filter((_, i) => i % 3 !== 1 || i === full.length - 1) : full;
      const n = st.length, closed = Math.hypot(st[0][0] - st[n - 1][0], st[0][1] - st[n - 1][1]) < 1e-6;
      const dir = (i: number): Vec2 => { const a = st[i], b = st[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
      const L: Vec2[] = [], R: Vec2[] = [];
      for (let i = 0; i < n; i++) {
        const a = i > 0 ? dir(i - 1) : closed ? dir(n - 2) : dir(0), b = i < n - 1 ? dir(i) : closed ? dir(0) : dir(n - 2);
        let mx = -(a[1] + b[1]), my = a[0] + b[0]; const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
        const q = half / Math.max(0.6, -a[1] * mx + a[0] * my);
        L.push([st[i][0] + mx * q, st[i][1] + my * q]); R.push([st[i][0] - mx * q, st[i][1] - my * q]);
      }
      k.use(face);
      for (let i = 0; i + 1 < n; i++) k.quadT(P(R[i], d), P(R[i + 1], d), P(L[i + 1], d), P(L[i], d), out);
      if (!k.near) continue;
      k.use(side);
      for (let i = 0; i + 1 < n; i++) {
        const [ux, uy] = dir(i), nl: Vec3 = [-uy * f.t[0], ux, -uy * f.t[1]];
        k.quadT(P(L[i], d - dep), P(L[i + 1], d - dep), P(L[i + 1], d), P(L[i], d), nl);
        k.quadT(P(R[i], d - dep), P(R[i + 1], d - dep), P(R[i + 1], d), P(R[i], d), [-nl[0], -nl[1], -nl[2]]);
      }
    }
    x += (w + GAP) * h;
  }
}

/** Sign centred on s with its baseline at y, `width` metres across. */
export function logo(k: Kit, f: HeroFrame, s: number, y: number, width: number, d: number, face: HeroSurface, side: HeroSurface) {
  const h = width / (wordWidth('central', 1) + 1.85), small = h * 1.65, s0 = s - width / 2;
  word(k, f, 'central', s0 + small + h * 0.2, y, h, d, 0.25, face, side);
  if (k.far) { k.use(face).rect(f, s0 + small * 0.2, y, s0 + small, y + h * 0.7, d); return; }
  const sh = small / wordWidth('clarke', 1);
  word(k, f, 'clarke', s0, y + sh * 1.2, sh, d, 0.15, face, side, 0.09);
  word(k, f, 'quay', s0 + small - wordWidth('quay', sh), y + sh * 0.1, sh, d, 0.15, face, side, 0.09);
}
