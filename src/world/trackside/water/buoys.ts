// Course buoys and the floats strung between them.
import { Frame, UP, add, cross, lin, mul, norm, shade, type Geo, type Mat, type V3 } from '../geo';
import { M, afloat, bands, contact, hash, hull, lamp, mirror, paint, pick, type Band, type Level } from './parts';

export type BuoyKind = 'cone' | 'pillar' | 'drum' | 'lantern';

/**
 * A buoy sitting in the water at `c`. `s` scales a buoy about 1.3 m across and 1.9 m tall.
 * Returns the height of its light.
 */
export function courseBuoy(g: Geo, dec: Geo, c: V3, col: number, s: number, kind: BuoyKind, l: Level): number {
  const r = hash(c[0], c[2]);
  const f = Frame.at(c, r * 6.28, s).pitch((r - 0.5) * 0.1);
  const seg = kind === 'drum' ? pick(l, 6, 9, 12) : kind === 'pillar' ? pick(l, 7, 10, 14) : pick(l, 8, 12, 14);
  const body = hull(col, 0.88 + r * 0.16), band = hull(0xd2cdc2), skirt = shade(body, 0.55);
  let R = 0.62, top = 1.8, taper = 0.6;
  const list: Band[] = [];
  if (kind === 'drum') {
    // Low dome float of a night course.
    R = 0.6; top = 0.62; taper = 0.3;
    list.push([0.62, -0.25, 0.62, 0.12, skirt], [0.62, 0.12, 0.52, 0.36, body], [0.52, 0.36, 0.16, 0.5, body]);
  } else if (kind === 'pillar') {
    // Pillar buoy: broad float with a painted band, a tapered tower and a lantern.
    R = 0.7; top = 1.85; taper = 0.55;
    list.push([0.7, -0.3, 0.7, 0.22, body], [0.7, 0.22, 0.7, 0.38, band], [0.7, 0.38, 0.62, 0.5, body], [0.62, 0.5, 0.36, 0.54, skirt], [0.36, 0.54, 0.24, 1.7, body]);
  } else {
    // Inflatable race mark: a cone on a rounded skirt.
    list.push([0.64, -0.3, 0.68, 0.1, skirt], [0.68, 0.1, 0.6, 0.26, skirt], [0.6, 0.26, 0.52, 0.3, shade(body, 0.8)], [0.52, 0.3, 0.38, 0.95, body], [0.38, 0.95, 0.31, 1.22, band], [0.31, 1.22, 0.14, 1.8, body]);
  }
  afloat(g, c[1], () => bands(g, f, list, seg));
  const light = lamp(col, 1.8);
  if (kind === 'drum') {
    g.tube(f.p(0, 0.48, 0), f.p(0, 0.7, 0), 0.14 * s, 0.11 * s, light, 6, true);
  } else if (kind === 'pillar') {
    const mast = paint(col);
    // Gussets bracing the tower.
    for (let i = 0; i < (l ? 3 : 0); i++) { const q = f.child(0, 0, 0, i * 2.094); g.tri3(q.p(0.58, 0.5, 0), q.p(0.3, 0.5, 0), q.p(0.28, 1.15, 0), mast); g.tri3(q.p(0.3, 0.5, 0), q.p(0.58, 0.5, 0), q.p(0.28, 1.15, 0), mast); }
    g.tube(f.p(0, 1.68, 0), f.p(0, 2.0, 0), 0.2 * s, 0.15 * s, light, 6, true);
    if (l === 2) for (let i = 0; i < 4; i++) { const a = i * 1.571; g.box(f.child(Math.cos(a) * 0.45, 0.56, Math.sin(a) * 0.45, -a), 0, 0, 0, 0.12, 0.08, 0.06, M.iron); }
  } else if (kind === 'lantern') {
    top = 2.1;
    g.tube(f.p(0, 1.75, 0), f.p(0, 1.9, 0), 0.05 * s, 0.05 * s, M.dark, 3);
    g.lathe(f, 0, 2.15, 0, [[0.14, -0.3], [0.32, 0], [0.14, 0.3]], lamp(0xc88a50, 1.3), 6);
  } else {
    g.tube(f.p(0, 1.78, 0), f.p(0, 2.04, 0), 0.13 * s, 0.11 * s, light, 5, true);
    top = 1.9;
  }
  const R0 = R * s;
  mirror(dec, c, R0 * 0.9, top * s, lin(col), taper, 0.35);
  contact(dec, Frame.at(c, 0), R0, R0, Math.max(0.7, R0 * 1.7));
  return top * s;
}

/**
 * Moulded float threaded on a cable along `dir`, half under water.
 * Only the part above the surface is built.
 */
export function laneFloat(g: Geo, c: V3, dir: V3, hl: number, r: number, m: Mat, l: Level) {
  const t = norm([dir[0], 0, dir[2]]), x = cross(t, UP);
  const n = pick(l, 3, 4, 6);
  // Stations from one end to the other: [along, radius].
  const st: [number, number][] = l ? [[-1, 0.25], [-0.78, 0.85], [-0.4, 1], [0.4, 1], [0.78, 0.85], [1, 0.25]] : [[-1, 0.5], [0, 1.05], [1, 0.5]];
  const base = g.count;
  st.forEach(([a, k], j) => {
    const o = add(add(c, t, a * hl), UP, -r * 0.25), slope = (st[Math.min(j + 1, st.length - 1)]![1] - st[Math.max(j - 1, 0)]![1]) * 0.8;
    for (let i = 0; i <= n; i++) {
      const an = -0.25 + (i / n) * (Math.PI + 0.5), d = add(mul(x, Math.cos(an)), UP, Math.sin(an));
      g.vert(add(o, d, r * k), norm(add(d, t, -slope)), a * hl, i * 0.2, m, i === 0 || i === n ? 0.7 : 1);
    }
  });
  const w = n + 1;
  for (let j = 0; j < st.length - 1; j++) for (let i = 0; i < n; i++) {
    const k = base + j * w + i;
    g.idx.push(k, k + w + 1, k + 1, k, k + w, k + w + 1);
  }
}

/** Small light on top of a float. */
export function floatLight(g: Geo, c: V3, h: number, col: number) {
  const o = add(c, UP, h), m = lamp(col, 1.6), tip = add(o, UP, 0.1);
  const a: V3 = [0.07, 0, 0.04], b: V3 = [-0.07, 0, 0.04], d: V3 = [0, 0, -0.08];
  for (const [p, q] of [[a, d], [d, b], [b, a]] as const) g.tri3(add(o, p), add(o, q), tip, m);
}
