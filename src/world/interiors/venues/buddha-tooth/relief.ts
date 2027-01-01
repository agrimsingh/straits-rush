import { Rng } from '../../../../core/rng';
import type { Surf } from '../../kit/batch';
import { G, M, orb, P, S, surf } from './geo';
import { spline } from './sdf';

/** Flattened tube lying on the XY plane; only the front half is built. Points [x, y, r, lift?]. */
export function coil(g: G, pts: number[][], z = 0, depth = 0.6, seg = 5, ridge = 0) {
  const n = pts.length;
  const fr = pts.map((_, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
  surf(g, seg, n - 1, (u, v) => {
    const i = Math.round(v * (n - 1)), p = pts[i], t = u * Math.PI, c = Math.cos(t), r = Math.max(0.001, p[2] * (1 + ridge * (i % 2)));
    return [p[0] + fr[i][0] * c * r, p[1] + fr[i][1] * c * r, z + (p[3] ?? 0) + Math.sin(t) * r * depth];
  }, { ao: (u) => 0.4 + 0.6 * Math.sin(u * Math.PI) });
}

/** Carved cloud scroll. */
export function scroll(g: G, x: number, y: number, r: number, dir = 1, rot = 0, z = 0, n = 12) {
  const pts: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = rot + dir * t * 8, q = r * (1 - t * 0.8);
    pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q, r * (0.36 - 0.2 * t), t * r * 0.3]);
  }
  coil(g, pts, z, 0.7, 3);
}

/** Cluster of scrolls with a trailing wisp. */
export function cloudRelief(g: G, x: number, y: number, r: number, dir = 1, z = 0) {
  coil(g, spline([[x, y - r * 0.3, r * 0.4], [x - dir * r * 1.5, y - r * 0.5, r * 0.28], [x - dir * r * 2.8, y - r * 0.1, r * 0.04]], 6), z - 0.005, 0.6, 3);
  scroll(g, x, y, r, dir, dir > 0 ? 3.6 : -0.5, z, 10);
  scroll(g, x + dir * r * 1.1, y - r * 0.35, r * 0.7, -dir, 2, z - 0.004, 8);
  scroll(g, x - dir * r * 0.8, y + r * 0.5, r * 0.6, dir, 1, z - 0.004, 8);
}

export const FRIEZE = { w: 3.2, h: 0.74 };
const CLOUDS: Surf[] = [S(0xc4b494, 0.55, P.grain, 0.1), S(0x4c7480, 0.5, P.grain, 0.15), S(0x5c7a50, 0.5, P.grain, 0.15), M.gold, S(0xa05a3c, 0.5, P.grain, 0.2)];

/** Raised carving laid over the painted frieze. */
export function friezeTile(g: G) {
  const r = new Rng('bt-frieze'), { w, h } = FRIEZE;
  for (let i = 0; i < 16; i++) {
    g.use(r.pick(CLOUDS));
    cloudRelief(g, 0.15 + (i / 16) * (w - 0.3) + r.range(-0.06, 0.06), i % 2 ? r.range(0.12, 0.3) : r.range(h - 0.3, h - 0.12), r.range(0.06, 0.09), r.chance(0.5) ? 1 : -1, 0.005);
  }
  for (let i = 0; i < 4; i++) dragonRelief(g, i % 2 ? i * 0.8 + 0.72 : i * 0.8 + 0.08, h / 2, 0.55, i % 2 ? -1 : 1, i * 1.7);
}

/** Raised dragon body with a head, laid over the frieze. */
export function dragonRelief(g: G, x: number, y: number, len: number, dir: number, ph: number) {
  const pts: number[][] = [];
  for (let i = 0; i <= 18; i++) { const t = i / 18; pts.push([x + dir * t * len, y + Math.sin(t * 7 + ph) * 0.16, 0.012 + 0.05 * Math.min(1, t * 2), 0.03 * Math.sin(t * 5)]); }
  g.use(S(0xd8aa58, 0.36, P.carve, 0.8)); coil(g, pts, 0.02, 0.9, 4, 0.12);
  const e = pts[18]; orb(g.use(M.gold), e[0] + dir * 0.04, e[1], 0.06, 0.09, 0.07, 0.06, 8, 5);
  orb(g, e[0] + dir * 0.12, e[1] - 0.02, 0.07, 0.06, 0.035, 0.04, 6, 4);
}

/** Lobed gilded cartouche filled with scrollwork, centred on the origin. */
export function cartouche(g: G, w: number, h: number) {
  const edge = (a: number, k = 1): [number, number] => {
    const l = (1 + 0.07 * Math.cos(a * 8) + 0.14 * Math.pow(Math.abs(Math.sin(a)), 10)) * k;
    return [(Math.cos(a) * w * 0.46 * l), (Math.sin(a) * h * 0.42 * l)];
  };
  g.use(S(0xb88a44, 0.42, P.carve, 0.75));
  surf(g, 40, 4, (u, v) => { const [x, y] = edge(u * Math.PI * 2, 1 - v * 0.98); return [x, y, 0.012 + v * 0.006]; }, { wrap: true });
  g.use(M.gold);
  for (const [k, t] of [[1, 0.022], [0.88, 0.012]]) {
    const pts: number[][] = [];
    for (let i = 0; i <= 48; i++) pts.push([...edge((i / 48) * Math.PI * 2, k), t * w, 0.012]);
    coil(g, pts, 0, 0.8, 3);
  }
  const s = w * 0.16;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39, [x, y] = edge(a, 0.62);
    scroll(g, x, y, s * 0.62, i % 2 ? 1 : -1, a, 0.012, 8);
    const [x2, y2] = edge(a + 0.39, 0.74);
    orb(g, x2, y2, 0.015, s * 0.16, s * 0.16, s * 0.12, 6, 3);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
    coil(g, [[c * s * 0.3, d * s * 0.3, s * 0.15], [c * s * 0.75, d * s * 0.75, s * 0.3], [c * s * 1.25, d * s * 1.25, s * 0.05]], 0.015, 0.5, 4);
  }
  orb(g, 0, 0, 0.02, s * 0.4, s * 0.4, s * 0.25, 10, 5);
}

/** Tall gilded panel with lobed ends and a collar band, for the stage columns. */
export function tallPanel(g: G, w: number, h: number) {
  const half = (v: number) => { const e = Math.abs(v * 2 - 1); return (w / 2) * (e < 0.7 ? 1 - 0.08 * Math.cos(v * 18) : Math.sqrt(Math.max(0.02, 1 - ((e - 0.7) / 0.3) ** 2)) * (1 + 0.1 * Math.cos(e * 40))); };
  g.use(S(0x8a6a38, 0.45, P.carve, 0.75));
  surf(g, 6, 24, (u, v) => [(u * 2 - 1) * half(v), (v - 0.5) * h, 0.012 + 0.01 * Math.sin(u * Math.PI)], { uv: (u, v) => [u * w, v * h] });
  g.use(M.gold);
  for (const s of [-1, 1]) { const pts: number[][] = []; for (let i = 0; i <= 24; i++) pts.push([s * half(i / 24), (i / 24 - 0.5) * h, 0.025, 0.015]); coil(g, pts, 0, 0.8, 3); }
  const n = Math.round(h / (w * 0.3));
  for (let i = 1; i < n; i++) {
    const y = (i / n - 0.5) * h;
    for (const s of [-1, 1]) scroll(g, s * w * 0.22, y, w * 0.12, s * (i % 2 ? 1 : -1), i, 0.02, 8);
    scroll(g, 0, y + h / n / 2, w * 0.1, i % 2 ? 1 : -1, i * 2, 0.025, 8);
  }
}

/** Bend flat relief around a vertical cylinder of radius `rad`, centred on angle `a`. */
export function onColumn(dst: G, src: G, rad: number, a: number, y: number) {
  const t = new G(); t.stamp(src);
  const p = t.pos.a, n = t.nor.a;
  for (let i = 0; i < t.count * 3; i += 3) {
    const an = a + p[i] / rad, R = rad + p[i + 2], s = Math.sin(an), c = Math.cos(an), nx = n[i], nz = n[i + 2];
    p[i] = s * R; p[i + 1] += y; p[i + 2] = c * R;
    n[i] = nx * c + nz * s; n[i + 2] = -nx * s + nz * c;
  }
  dst.stamp(t);
}
