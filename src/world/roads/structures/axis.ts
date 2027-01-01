// Shared span layout for the named river and bay crossings. Pure: no three.js.
import type { City } from '../kit/city';
import { frameAt } from '../kit/geom';
import type { RoadEdge } from '../kit/types';
import type { Style } from './model';

export interface Axis { ox: number; oz: number; ux: number; uz: number; /** pier stations along the axis */ piers: number[]; /** full extent */ t0: number; t1: number; lead: RoadEdge }

export const along = (a: Axis, x: number, z: number) => (x - a.ox) * a.ux + (z - a.oz) * a.uz;
/** Arc length on e where it crosses axis station t. */
export function sAt(a: Axis, e: RoadEdge, t: number): number | null {
  for (let i = 0; i + 1 < e.cum.length; i++) {
    const u = along(a, e.pts[i * 3], e.pts[i * 3 + 2]), v = along(a, e.pts[i * 3 + 3], e.pts[i * 3 + 5]);
    if (u !== v && (t - u) * (t - v) <= 0) return e.cum[i] + ((e.cum[i + 1] - e.cum[i]) * (t - u)) / (v - u);
  }
  return null;
}
/** Span index and phase 0..1 inside it; -1 outside. */
export function phase(a: Axis, t: number): [number, number] {
  for (let i = 0; i + 1 < a.piers.length; i++) if (t <= a.piers[i + 1]) return t < a.piers[i] ? [-1, 0] : [i, (t - a.piers[i]) / (a.piers[i + 1] - a.piers[i])];
  return [-1, 1];
}

const RATIOS: Partial<Record<Style, number[]>> = {
  esplanade: [0.85, 1, 1.05, 1.1, 1.05, 1, 0.85],
  bayfront: [1, 1, 1, 1, 1],
  coleman: [0.8, 1.5, 0.8],
  elgin: [1],
};

export function axisOf(city: City, style: Style, near: RoadEdge, members: RoadEdge[]): Axis | null {
  const ratios = RATIOS[style];
  if (!ratios) return null;
  const group = members.filter((e) => Math.hypot(e.pts[0] - near.pts[0], e.pts[2] - near.pts[2]) < 900);
  const lead = group.reduce((p, q) => (q.length > p.length ? q : p));
  return city.memo('structures.axis' + lead.id, () => {
    const p = lead.pts, n = p.length;
    let ux = p[n - 3] - p[0], uz = p[n - 1] - p[2];
    const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l;
    if (uz < 0 || (Math.abs(uz) < 0.3 && ux < 0)) { ux = -ux; uz = -uz; }
    const a: Axis = { ox: p[0], oz: p[2], ux, uz, piers: [], t0: Infinity, t1: -Infinity, lead };
    let w0 = Infinity, w1 = -Infinity;
    for (const e of group) for (let s = 0; s <= e.length; s += 1) {
      const f = frameAt(e.pts, e.cum, s), t = along(a, f.x, f.z);
      a.t0 = Math.min(a.t0, t); a.t1 = Math.max(a.t1, t);
      if (!city.isLand(f.x, f.z)) { w0 = Math.min(w0, t); w1 = Math.max(w1, t); }
    }
    if (w1 - w0 < 15) { const m = (a.t1 - a.t0) * 0.12; w0 = a.t0 + m; w1 = a.t1 - m; }
    // the outer piers sit on the quays
    const seat = style === 'elgin' ? 1.5 : 3;
    w0 -= seat; w1 += seat;
    const r = w1 - w0 < 40 && style === 'bayfront' ? [1] : ratios, sum = r.reduce((s, v) => s + v, 0);
    a.piers.push(w0);
    for (const v of r) a.piers.push(a.piers[a.piers.length - 1] + ((w1 - w0) * v) / sum);
    return a;
  });
}

/** Axis range of a bowstring rib on edge e. */
export function ribSpan(a: Axis, e: RoadEdge): [number, number] | null {
  let t0 = a.piers[0] + 1, t1 = a.piers[a.piers.length - 1] - 1;
  if (sAt(a, e, t0) !== null && sAt(a, e, t1) !== null) return [t0, t1];
  const A = along(a, e.pts[0], e.pts[2]), B = along(a, e.pts[e.pts.length - 3], e.pts[e.pts.length - 1]);
  t0 = Math.max(t0, Math.min(A, B) + 4); t1 = Math.min(t1, Math.max(A, B) - 4);
  return t1 - t0 < 15 ? null : [t0, t1];
}
