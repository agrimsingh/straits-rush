// Kerbside of Merchant Road (kartaview-1877743097-f327, kartaview-1877563689): open grass on the left, a short
// green guardrail and then a clipped hedge on the right, and a low plain barrier across the closed junction.
import { G, Rng, Xf, cross, dot, sub, type V } from '../../../lookdev/stretch/dress/geo';
import type { Run } from '../../../lookdev/stretches/merchant/layout';
import { K } from '../../../lookdev/stretches/merchant/material';
import { SPECIES, headingAlong, type PlantSpec, type SpeciesId } from '../../../vegetation/core/api';
import { CHEV_L, CHEV_R, GANTRY_AT } from './spans';

const FOOT = 0.15, GREEN = 0x2c4a38, GALV = 0xa4a8ac;
/** Where the guardrail on the right gives way to the hedge. */
const HEDGE = 712;

export interface Site {
  run: Run; rich: boolean;
  /** Height of the ground beside the route, relative to it. */
  dy(s: number, side: number, e: number): number;
  /** Whether a trunk, post or wall stands at a point. */
  taken(p: V, r: number): boolean;
  /** Whether a building stands at a point. */
  walled(p: V): boolean;
  /** Whether a person may stand at a point. */
  free(p: V): boolean;
}

/** A band where spectators may stand. */
export interface Band { side: number; a: number; b: number; e: number; rows: number; gap?: number; /** Stand in loose knots. */ loose?: boolean }
export interface Laid { plants: PlantSpec[]; bands: Band[] }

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
  const { run, rich, taken, dy } = site, plants: PlantSpec[] = [], bands: Band[] = [], rng = new Rng(750);
  const use = (k: number, hex: number, par = 0.7) => g.m(k, hex, 0, par);
  const at = (s: number, side: number, e: number, h = FOOT): V => run.out(s, side, e, h);
  const on = (s: number, side: number, e: number, h = 0): V => run.out(s, side, e, dy(s, side, e) + h);

  /** Joined hedge or bed segments facing the road, broken around trunks and posts. */
  const row = (sp: SpeciesId, side: number, a: number, b: number, e: number, h: number, depth: number, variant: number, y = FOOT - 0.02) => {
    const info = SPECIES[sp], k = Math.max(0.6, Math.min(1.6, h / info.height)), n = Math.max(1, Math.round((b - a) / (info.length * k)));
    for (let i = 0; i < n; i++) {
      const p = at(a + ((b - a) * i) / n, side, e, y), q = at(a + ((b - a) * (i + 1)) / n, side, e, y), dx = q[0] - p[0], dz = q[2] - p[2];
      const c: V = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
      if (taken(c, 0.3)) continue;
      plants.push({ species: sp, position: c, scale: Math.hypot(dx, dz) / info.length, crown: depth, heading: headingAlong(dx, dz) + (side > 0 ? Math.PI : 0), variant });
    }
  };

  /** Pedestrian guardrail: two rails, posts and slim uprights. */
  const railing = (side: number, a: number, b: number, e: number, hex = GREEN, top = 1.0) => {
    const n = Math.max(1, Math.round((b - a) / 2.4)), L = (b - a) / n;
    use(K.metal, 0x565b60);
    for (let i = 0; i < n; i++) {
      const s0 = a + i * L, s1 = s0 + L;
      g.barW(on(s0, side, e, top), on(s1, side, e, top), 0.06, 0.06);
      g.barW(on(s0, side, e, 0.18), on(s1, side, e, 0.18), 0.04, 0.04);
      g.barW(on(s0, side, e, -0.1), on(s0, side, e, top + 0.03), 0.07, 0.07);
      if (i === n - 1) g.barW(on(s1, side, e, -0.1), on(s1, side, e, top + 0.03), 0.07, 0.07);
      const m = Math.round(L / (rich ? 0.15 : 0.26)), q = run.at(s0), inn: V = [-q.fz * side, 0, q.fx * side];
      for (let j = 1; j < m; j++) {
        const s = s0 + (L * j) / m, p0 = on(s, side, e, 0.18), p1 = on(s + 0.035, side, e, 0.18), p2 = on(s + 0.035, side, e, top), p3 = on(s, side, e, top);
        face(g, p0, p1, p2, p3, inn); face(g, p0, p1, p2, p3, [-inn[0], 0, -inn[2]]);
      }
    }
  };

  /** Slim boundary of posts and two rails, with a red reflector on every other post. */
  const boundary = (side: number, a: number, b: number, e: number, top = 0.85) => {
    const n = Math.max(1, Math.round((b - a) / 2.5)), L = (b - a) / n;
    for (let i = 0; i <= n; i++) {
      const s = a + i * L;
      use(K.metal, 0x565b60);
      g.barW(on(s, side, e, -0.1), on(s, side, e, top + 0.04), 0.08, 0.08);
      if (i < n) {
        g.barW(on(s, side, e, top), on(s + L, side, e, top), 0.07, 0.07);
        g.barW(on(s, side, e, top * 0.5), on(s + L, side, e, top * 0.5), 0.05, 0.05);
      }
      if (i % 2 === 0) { use(K.flat, 0xa83a2c, 0.5); g.barW(on(s, side, e, top - 0.2), on(s, side, e, top - 0.08), 0.1, 0.1); }
    }
  };

  /** Road-sized chevron sign on two posts. */
  const chevron = (s: number, side: number, e: number, y = 2.0, w = 2.6) => {
    const p = on(s, side, e), c = run.p(s - 40, 0), f = Xf.facing(p, c[0] - p[0], c[2] - p[2]), h = w * 0.42;
    g.in(f, () => {
      use(K.metal, GALV);
      for (const x of [-w * 0.32, w * 0.32]) g.box(x, -0.1, -0.07, 0.07, y + h, 0.07);
      use(K.flat, 0x55585c, 0.6); g.bx(-w / 2 - 0.03, y - 0.03, -0.03, w / 2 + 0.03, y + h + 0.03, 0);
      g.img(side < 0 ? CHEV_L : CHEV_R, 0.3, K.sign); g.panel(-w / 2, y, w / 2, y + h, 0.01);
    });
  };

  // ---- Across the closed junction: a low plain concrete barrier carrying one steel rail.
  {
    const a = 645, b = 692, n = Math.round((b - a) / 3), U = (b - a) / n, e = 0.4, H = 0.55;
    for (let i = 0; i < n; i++) {
      const s0 = a + i * U + 0.015, s1 = s0 + U - 0.03;
      use(K.concrete, i % 3 === 1 ? 0xa29f98 : 0xaaa79f);
      sweep(g, run, -1, s0, s1, [[e - 0.26, -0.1], [e - 0.26, 0.08], [e - 0.15, 0.26], [e - 0.1, H], [e + 0.1, H], [e + 0.15, 0.26], [e + 0.26, 0.08], [e + 0.26, -0.1]], 1.5);
      use(K.flat, 0x8e3a30, 0.7);
      sweep(g, run, -1, s0 + 0.5, s0 + 1.3, [[e - 0.142, 0.36], [e - 0.118, 0.5]], 1, false);
      use(K.metal, GALV); g.barW(at(s0 + 0.2, -1, e, H), at(s0 + 0.2, -1, e, H + 0.5), 0.06, 0.06);
    }
    const pts: V[] = [];
    for (let i = 0; i <= n; i++) pts.push(at(a + 0.2 + ((b - a - 0.4) * i) / n, -1, e, H + 0.5));
    use(K.metal, GALV); g.tubeW(pts, 0.045, 6);
    for (const s of [662, 678, 694]) chevron(s, -1, 1.3, 2.0, 2.1);
    bands.push({ side: -1, a: 652, b: 692, e: 5, rows: 6, gap: 0.8 });
  }

  // ---- Right: guardrail at the entrance, then a clipped hedge at the kerb.
  railing(-1, 692.5, HEDGE, 0.6);
  row('hedge-low', -1, 693, HEDGE, 1.5, 0.9, 1.0, 0);
  use(K.flat, 0x3a3426, 1);
  sweep(g, run, -1, HEDGE, 791, [[0.25, FOOT - 0.02], [0.45, FOOT + 0.1], [2.0, FOOT + 0.1], [2.2, FOOT - 0.02]], 4);
  use(K.concrete, 0x8e8b84);
  sweep(g, run, -1, HEDGE, 791, [[0.3, FOOT - 0.02], [0.3, FOOT + 0.14], [0.42, FOOT + 0.14], [0.42, FOOT]], 4);
  for (const [a, b] of [[HEDGE, GANTRY_AT - 1], [GANTRY_AT + 1, 791]] as const) {
    row('hedge-low', -1, a, b, 1.35, 1.1, 1.3, 0, FOOT + 0.05);
    boundary(-1, a, b, 0.55, 0.8);
  }
  bands.push({ side: -1, a: 694, b: 791, e: 2.8, rows: 8, gap: 0.8 });

  // ---- Left: open lawn, with a low planter of burgundy shrubs before the frontage.
  {
    const e = 5.85, H = 0.5, L = 5.2;
    for (let a = 705.4; a < 796; a += L) {
      const b = a + L, s = a + L / 2, q = run.at(s), p = at(s, 1, 6.9, H - 0.12);
      if (site.walled(at(s, 1, 6.9)) || site.walled(at(s, 1, e))) continue;
      use(K.concrete, 0x8c8880);
      sweep(g, run, 1, a, b, [[e, -0.2], [e, H], [e + 0.15, H], [e + 0.15, H - 0.1]], 3);
      use(K.flat, 0x3a3028, 1);
      sweep(g, run, 1, a, b, [[e + 0.15, H - 0.08], [e + 2.0, H - 0.08], [e + 2.0, -0.2]], 3);
      plants.push({ species: 'bed-layered', position: p, scale: 1.6, crown: 2.0, heading: headingAlong(q.fx, q.fz), variant: 5 });
      if (rng.p(0.35)) plants.push({ species: 'ti-plant', position: at(s + rng.r(-1.5, 1.5), 1, 7.4, H - 0.12), height: rng.r(1.6, 2.1), crown: 1.8, variant: 0 });
    }
  }
  boundary(1, 694, 806, 0.6);
  // Spectators line the lawn near the kerb, below the chevron signs.
  bands.push({ side: 1, a: 697, b: 805, e: 1.3, rows: 4, gap: 0.7, loose: true });
  chevron(790, 1, 1.5, 2.2, 2.1);
  chevron(805, 1, 1.5, 2.2, 2.1);
  return { plants, bands };
}
