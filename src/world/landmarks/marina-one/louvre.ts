// Louvre ribbons made of thin blades on cross ribs.
import type { MeshBuilder } from '../_kit/kit';
import type { Vec2, Vec3 } from '../_kit/meta';
import { M } from './mats';
import { face, mix2, normals, sheet } from './shapes';

export interface Ribbon {
  inner: readonly Vec2[]; outer: readonly Vec2[];
  /** Height at each station. */
  y: (i: number) => number;
  hand: 1 | -1;
  blades: number;
  /** Vertical spread of the blade stack. */
  rise: number;
  /** Every how many stations a rib sits. */
  every?: number;
  /** Draw both faces of each blade. */
  both?: boolean;
  /** Depth of each blade as a share of the ribbon width. */
  chord?: number;
}

const P = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];

/** A stack of pitched blades stepping outward and up, tied by cross ribs. */
export function louvre(b: MeshBuilder, R: Ribbon) {
  const { inner, outer, y, blades, rise } = R, n = inner.length;
  const N = normals(outer, R.hand);
  const chord = R.chord ?? Math.min(0.5, 1.1 / blades);
  const at = (k: number) => {
    const t = blades === 1 ? 1 : k / (blades - 1);
    const o1 = chord + 0.1 + (0.9 - chord) * t;
    return { o1, o0: o1 - chord, dy: (t - 0.5) * rise };
  };
  for (let k = 0; k < blades; k++) {
    const { o0, o1, dy } = at(k), pitch = (rise / blades) * 0.6 + 0.1;
    const A = inner.map((p, i) => P(mix2(p, outer[i], o0), y(i) + dy + pitch * 0.5));
    const B = inner.map((p, i) => P(mix2(p, outer[i], o1), y(i) + dy - pitch * 0.5));
    // Seen mostly from below, so the single face points down and out.
    sheet(b, M.ribbon, A, B, (i) => [N[i][0], -1, N[i][2]], R.both);
  }
  // Leading edge so the ribbon keeps a crisp outline.
  const e = at(blades - 1), th = 0.08, lip = (rise / blades) * 0.3 + 0.05;
  sheet(b, M.ribbon, outer.map((p, i) => P(p, y(i) + e.dy - lip - th)), outer.map((p, i) => P(p, y(i) + e.dy - lip + th)), (i) => N[i], R.both);
  const every = R.every ?? 2, s = at(0);
  for (let i = 1; i < n - 1; i += every) {
    const a = inner[i], c = outer[i], t: Vec3 = [N[i][2], 0, -N[i][0]];
    const h = 0.16, y0 = y(i) + s.dy, y1 = y(i) + e.dy - 0.1;
    for (const k of [1, -1]) face(b, M.rib, P(a, y0 - h), P(c, y1 - h * 0.6), P(c, y1 + h * 0.6), P(a, y0 + h), [t[0] * k, 0, t[2] * k]);
  }
}

/** Cheaper stand-in for LOD1: one pitched sheet with a front lip. */
export function louvreFar(b: MeshBuilder, inner: readonly Vec2[], outer: readonly Vec2[], y: (i: number) => number, hand: 1 | -1, h: number, both = false) {
  const N = normals(outer, hand);
  sheet(b, M.ribbon, inner.map((p, i) => P(p, y(i) + h * 0.5)), outer.map((p, i) => P(p, y(i) - h * 0.3)), (i) => [N[i][0], -1, N[i][2]], both);
  sheet(b, M.ribbon, outer.map((p, i) => P(p, y(i) - h * 0.5)), outer.map((p, i) => P(p, y(i))), (i) => N[i], both);
}
