import { lerp } from '../kit/geom';
import type { MeshBuilder } from '../kit/mesh';
import type { SurfaceName } from '../kit/surfaces';
import type { Rail } from './layout';
import { bar, F_UP, face, M, mat, post, sty } from './surf';

interface RailDef {
  surf: SurfaceName; tint: number; h: number; top: [number, number]; bars: number[]; bar: number; gap: number;
  /** outward lean of the post at mid height (bowed) or at the top (raked) */
  bow?: number; rake?: number;
  /** solid plinth height and depth */
  plinth?: [number, number];
  /** spacing of vertical balusters */
  pickets?: number;
  /** handrail in timber */
  /** plinth in dark granite */
  dark?: boolean;
}

export const RAILS: Record<Exclude<Rail, 'none'>, RailDef> = {
  // stainless handrail over horizontal infill bars
  steel: { surf: 'steel', tint: 0xd8dadc, h: 1.1, top: [0.09, 0.05], bars: [0.3, 0.55, 0.8], bar: 0.035, gap: 2.0 },
  // dark painted balustrade along the river
  iron: { surf: 'steelDark', tint: 0x8a948c, h: 1.05, top: [0.07, 0.05], bars: [0.15, 0.9], bar: 0.035, gap: 2.0, pickets: 0.5 },
  // galvanised pipe guard rail along canals
  pipe: { surf: 'steel', tint: 0xb0b4b4, h: 1.1, top: [0.05, 0.05], bars: [0.4, 0.75], bar: 0.04, gap: 2.5 },
  // Olympic Walk: raked flat posts carrying tensioned cables over a low dark kerb
  cable: { surf: 'stainless', tint: 0xd0d2d4, h: 1.1, top: [0.1, 0.05], bars: [0.4, 0.6, 0.8], bar: 0.02, gap: 2.4, rake: 0.12, plinth: [0.2, 0.4], dark: true },
  // Bayfront: posts that bow out over the water, timber-capped handrail
  bowed: { surf: 'stainless', tint: 0xe4e4e2, h: 1.1, top: [0.1, 0.05], bars: [0.3, 0.52, 0.74], bar: 0.025, gap: 1.5, bow: 0.16 },
  // Esplanade: granite parapet with two bars above
  parapet: { surf: 'steel', tint: 0xc4c6c6, h: 1.1, top: [0.08, 0.06], bars: [0.85], bar: 0.04, gap: 3.0, plinth: [0.6, 0.45] },
  // Clifford Square: pale painted balustrade on a stone upstand
  baluster: { surf: 'paint', tint: 0xd8d4c8, h: 1.1, top: [0.1, 0.06], bars: [0.42], bar: 0.04, gap: 2.4, plinth: [0.3, 0.35], pickets: 0.4 },
  // ArtScience: broad flat top rail on slim blades
  slab: { surf: 'aluminium', tint: 0xe0e0dc, h: 1.05, top: [0.22, 0.04], bars: [0.35, 0.7], bar: 0.03, gap: 2.6 },
};

/** Post section between two points, open ended. */
function strut(m: MeshBuilder, a: number[], b: number[], tx: number, tz: number, w: number, d: number) {
  const ox = tz, oz = -tx;
  const c = (p: number[], s: number, t: number) => [p[0] + tx * s * w + ox * t * d, p[1], p[2] + tz * s * w + oz * t * d];
  face(m, c(a, -1, -1), c(a, -1, 1), c(b, -1, 1), c(b, -1, -1), -tx, 0, -tz);
  face(m, c(a, 1, -1), c(a, 1, 1), c(b, 1, 1), c(b, 1, -1), tx, 0, tz);
  face(m, c(a, -1, 1), c(a, 1, 1), c(b, 1, 1), c(b, -1, 1), ox, 0, oz);
  face(m, c(a, -1, -1), c(a, 1, -1), c(b, 1, -1), c(b, -1, -1), -ox, 0, -oz);
}

export interface RailOpts { cheap?: boolean; end?: boolean; ground?: MeshBuilder; s?: number; glow?: number }

/** Railing from a to b. Water lies to the right of travel. */
export function railLine(m: MeshBuilder, R: RailDef, a: number[], b: number[], lod: number, o: RailOpts = {}) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L < 0.05) return;
  const dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L, ox = -dz, oz = dx;
  const lean = (h: number) => (R.bow ? R.bow * Math.sin((Math.PI * Math.min(1, h / R.h)) * 0.85) : 0) + (R.rake ? (R.rake * h) / R.h : 0);
  const at = (p: number[], h: number, extra = 0) => { const l = lean(h) + extra; return [p[0] + ox * l, p[1] + h, p[2] + oz * l]; };
  const base = R.plinth && o.ground ? R.plinth[0] : 0;
  if (base && o.ground) {
    const g = o.ground, hw = R.plinth![1] / 2, s = o.s ?? 0, id = M.dressed + (R.dark ? sty(1) : 0);
    const q = (p: number[], h: number, l: number) => [p[0] + ox * l, p[1] + h, p[2] + oz * l];
    mat(g, id + F_UP, 1, 0.9, o.glow ?? 0);
    face(g, q(a, 0, -hw), q(b, 0, -hw), q(b, base, -hw), q(a, base, -hw), -ox, 0, -oz, [s, 0, s + L, 0, s + L, base, s, base]);
    face(g, q(a, -0.02, hw), q(b, -0.02, hw), q(b, base, hw), q(a, base, hw), ox, 0, oz, [s, 0, s + L, 0, s + L, base, s, base]);
    mat(g, id, 1.05, 1, o.glow ?? 0);
    face(g, q(a, base, -hw), q(b, base, -hw), q(b, base, hw), q(a, base, hw), 0, 1, 0, [s, 0, s + L, 0, s + L, hw * 2, s, hw * 2]);
    if (o.end) { mat(g, id + F_UP, 1, 0.9); face(g, q(b, 0, -hw), q(b, 0, hw), q(b, base, hw), q(b, base, -hw), dx, 0, dz); }
  }
  m.use(R.surf, R.tint);
  if (lod > 0) { bar(m, at(a, R.h - 0.1), at(b, R.h - 0.1), 0.06, 0.2, 2); return; }
  bar(m, at(a, R.h), at(b, R.h), R.top[0], R.top[1], 4);
  if (!R.plinth) bar(m, at(a, R.h - 0.13), at(b, R.h - 0.13), 0.03, 0.03, 2);
  for (let i = 0; i < R.bars.length; i++) if (!o.cheap || i % 2 === 0) bar(m, at(a, R.bars[i]), at(b, R.bars[i]), 0.025, R.bar, R === RAILS.pipe ? 3 : 2);
  if (R.pickets && !o.cheap) {
    const k = Math.round(L / R.pickets), y0 = R.bars[0], y1 = R.h - 0.1;
    for (let i = 0; i < k; i++) {
      const t = (i + 0.5) / k, p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
      const A = [p[0] - dx * 0.015, p[1] + y0, p[2] - dz * 0.015], B = [p[0] + dx * 0.015, p[1] + y0, p[2] + dz * 0.015];
      const C = [B[0], p[1] + y1, B[2]], D = [A[0], p[1] + y1, A[2]];
      face(m, A, B, C, D, ox, 0, oz); face(m, A, B, C, D, -ox, 0, -oz);
    }
  }
  const n = Math.max(1, Math.round(L / R.gap));
  for (let i = 0; i < n + (o.end ? 1 : 0); i++) {
    const t = i / n, p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    const thick = o.end && i === n ? 1.8 : 1;
    m.ao = 0.85;
    if (R.bow || R.rake) {
      const hs = R.bow ? [base, 0.45, 0.8, R.h] : [base, R.h];
      for (let k = 0; k + 1 < hs.length; k++) strut(m, at(p, hs[k]), at(p, hs[k + 1]), dx, dz, 0.015 * thick, (R.bow ? 0.035 : 0.05) * thick);
    } else post(m, p[0], p[1] + base, p[2], dx, dz, 0.05 * thick, 0.08 * thick, R.h - base + (thick > 1 ? 0.04 : 0), thick > 1);
    m.ao = 1;
  }
}
