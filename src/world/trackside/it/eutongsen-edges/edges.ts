// Kerbside of Eu Tong Sen Street (mapillary-2390643551699246, kartaview-1877742969): a deep mixed shrub bed on the
// left and a white-painted median wall with two steel rails on the right. Spectators stand behind both.
import { G, Rng, Xf, cross, dot, sub, type V } from '../../../lookdev/stretch/dress/geo';
import type { Run } from '../../../lookdev/stretches/merchant/layout';
import { K } from '../../../lookdev/stretches/merchant/material';
import { SPECIES, headingAlong, type PlantSpec, type SpeciesId } from '../../../vegetation/core/api';
import { BED, LEFT, RIGHT } from './flag';

const DEEP = 2.1, SHALLOW = 1.5, SPLIT = 612;
const FOOT = 0.15;

/** How far the bed reaches behind the left kerb. */
export const bedDepth = (s: number) => (s < BED[0] || s > BED[1] ? 0 : s < SPLIT ? DEEP : SHALLOW);
export const takes = (s: number, side: number) => { const [a, b] = side > 0 ? LEFT : RIGHT; return s >= a - 1 && s < b; };

export interface Site { run: Run; rich: boolean; blocked(p: V): boolean }
export interface Laid { plants: PlantSpec[]; /** Nearest distance from the kerb a spectator may stand at. */ back(s: number, side: number): number }

/** World quad facing `n`. */
function face(g: G, a: V, b: V, c: V, d: V, n: V, uv?: number[], ao0 = 1, ao1 = 1) {
  if (dot(cross(sub(b, a), sub(d, a)), n) >= 0) g.quadW(a, b, c, d, ao0, ao1, uv);
  else g.quadW(b, a, d, c, ao0, ao1, uv && [uv[2]!, uv[3]!, uv[0]!, uv[1]!, uv[6]!, uv[7]!, uv[4]!, uv[5]!]);
}

/** Sweep a profile of [out, up], listed from the road side over the top, along one edge. */
function sweep(g: G, run: Run, side: number, a: number, b: number, prof: [number, number][], step = 3, caps = true) {
  const n = Math.max(1, Math.ceil((b - a) / step)), S = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const rows = S.map((s) => prof.map(([e, h]) => run.out(s, side, e, h)));
  for (let i = 0; i < n; i++) {
    const q = run.at(S[i]!), ox = q.fz * side, oz = -q.fx * side;
    let v = 0;
    for (let k = 0; k + 1 < prof.length; k++) {
      const de = prof[k + 1]![0] - prof[k]![0], dh = prof[k + 1]![1] - prof[k]![1], l = Math.hypot(de, dh) || 1;
      const nn: V = [(-ox * dh) / l, de / l, (-oz * dh) / l], flat = Math.abs(dh) < Math.abs(de);
      const v0 = flat ? v : prof[k]![1], v1 = flat ? v + l : prof[k + 1]![1];
      face(g, rows[i]![k]!, rows[i + 1]![k]!, rows[i + 1]![k + 1]!, rows[i]![k + 1]!, nn, [S[i]!, v0, S[i + 1]!, v0, S[i + 1]!, v1, S[i]!, v1], k === 0 ? 0.7 : 1, 1);
      v += l;
    }
  }
  if (caps) for (const i of [0, n]) {
    const r = rows[i]!, q = run.at(S[i]!), d = i ? 1 : -1, nn: V = [q.fx * d, 0, q.fz * d];
    for (let k = 1; k + 1 < r.length; k++) {
      const [p, u, w] = [r[0]!, r[k]!, r[k + 1]!];
      if (dot(cross(sub(u, p), sub(w, p)), nn) >= 0) g.triW(p, u, w); else g.triW(p, w, u);
    }
  }
}

export function layEdges(g: G, site: Site): Laid {
  const { run, rich, blocked } = site, rng = new Rng(590), plants: PlantSpec[] = [];
  const use = (k: number, hex: number, par = 0.7) => g.m(k, hex, 0, par);
  const at = (s: number, side: number, e: number, h = FOOT) => run.out(s, side, e, h);

  const row = (sp: SpeciesId, a: number, b: number, e: number, h: number, depth: number, variant: number) => {
    const info = SPECIES[sp], k = Math.max(0.6, Math.min(1.5, h / info.height)), n = Math.max(1, Math.round((b - a) / (info.length * k)));
    for (let i = 0; i < n; i++) {
      const p = at(a + ((b - a) * i) / n, 1, e, FOOT - 0.02), q = at(a + ((b - a) * (i + 1)) / n, 1, e, FOOT - 0.02), dx = q[0] - p[0], dz = q[2] - p[2];
      const c: V = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
      if (blocked(c)) continue;
      plants.push({ species: sp, position: c, scale: Math.hypot(dx, dz) / info.length, crown: depth, heading: headingAlong(dx, dz) + Math.PI, variant });
    }
  };

  // ---- Left: soil bed with a low clipped front and looser shrubs behind.
  for (const [a, b, d] of [[BED[0], SPLIT, DEEP], [SPLIT, BED[1], SHALLOW]] as const) {
    use(K.flat, 0x3a3426, 1);
    sweep(g, run, 1, a, b, [[0.2, FOOT - 0.02], [0.4, FOOT + 0.1], [d - 0.2, FOOT + 0.12], [d, FOOT - 0.02]], 4);
    use(K.concrete, 0x8e8b84);
    sweep(g, run, 1, a, b, [[d, FOOT], [d, FOOT + 0.1], [d + 0.12, FOOT + 0.1], [d + 0.12, FOOT - 0.05]], 4);
    // A low front of green and mauve drifts before taller mixed shrubs.
    let s = a + 0.2, i = 0;
    while (s < b - 1) {
      const e = Math.min(b - 0.2, s + rng.r(9, 13)), end = b - e < 5 ? b - 0.2 : e;
      row('bed-layered', s, end, 0.8, 1.4, 1.2, i % 3 === 1 ? 5 : 4);
      if (d > 1.8) row('bed-layered', s, end, 1.5, 1.4, 1.6, 1);
      s = end; i++;
    }
  }

  // ---- Right: white median wall in precast lengths, two galvanised rails above.
  const [r0, r1] = [RIGHT[0] + 1, RIGHT[1] - 1], e0 = 0.3, e1 = 0.56, H = FOOT + 0.62, mid = (e0 + e1) / 2;
  const units = Math.round((r1 - r0) / 3), U = (r1 - r0) / units;
  for (let i = 0; i < units; i++) {
    const a = r0 + i * U + 0.012, b = a + U - 0.024;
    use(K.lime, i % 4 === 2 ? 0xc9c8c2 : 0xd2d1cb, 1);
    sweep(g, run, -1, a, b, [[e0, FOOT - 0.05], [e0 + 0.03, H - 0.03], [e0 + 0.06, H], [e1 - 0.06, H], [e1 - 0.03, H - 0.03], [e1, FOOT - 0.05]], 3);
    // Pilaster at each joint.
    use(K.lime, 0xc4c3bd, 1);
    sweep(g, run, -1, a - 0.1, a + 0.1, [[e0 - 0.03, FOOT - 0.05], [e0, H + 0.03], [e1, H + 0.03], [e1 + 0.03, FOOT - 0.05]], 1);
    if (i < units - 1) {
      use(K.metal, 0x9da1a4);
      g.barW(at(a + 0.05, -1, mid, H), at(a + 0.05, -1, mid, H + 0.5), 0.06, 0.06);
    }
  }
  use(K.metal, 0xa9adb0);
  const line = (h: number) => { const pts: V[] = []; for (let i = 0; i <= units; i += rich ? 1 : 2) pts.push(at(Math.min(r1, r0 + i * U + 0.05), -1, mid, h)); pts.push(at(r1 - 0.1, -1, mid, h)); return pts; };
  g.tubeW(line(H + 0.5), 0.045, 6); g.tubeW(line(H + 0.25), 0.035, 6);
  // Hazard marker on the nose.
  {
    const q = run.at(r0), f = Xf.facing(at(r0 - 0.12, -1, mid, FOOT), -q.fx, -q.fz);
    g.in(f, () => {
      use(K.flat, 0x1e1e1e, 0.6); g.bx(-0.16, 0.05, -0.02, 0.16, 0.95, 0, 32);
      use(K.flat, 0xc9a02a, 0.6);
      for (let y = 0.1; y < 0.8; y += 0.24) g.quad([-0.15, y, 0.005], [0.15, y + 0.12, 0.005], [0.15, y + 0.24, 0.005], [-0.15, y + 0.12, 0.005]);
    });
  }

  return { plants, back: (s, side) => (side > 0 ? (bedDepth(s) ? bedDepth(s) + 0.55 : 0) : s < RIGHT[1] ? 1.15 : 0) };
}
