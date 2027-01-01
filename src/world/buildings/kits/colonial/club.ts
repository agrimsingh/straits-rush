import { area, clamp, cleanRing, clipRing, mixHex, obb, obbCorners, orient, shadeHex } from '../../core/geom';
import { makeEdges } from '../../core/resolve';
import { at, frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Edge, OBB, Part, Vec2 } from '../../core/types';
import { pediment } from './features';
import { BACK, S, TOPCAP, UNDER, balustrade, band, bx, cells, disc, fan, hz } from './kit';
import type { C } from './kit';
import { pitched } from './roof';
import type { RoofLook } from './roof';

export interface ClubSplit {
  core: Part;
  /** two-storey range running off one end of the core */
  range: Part | null;
  /** single-storey terraces */
  wings: Part[];
  deck: number;
  porch: { edge: Edge; depth: number; at: Vec2 };
  /** frame on the core's far side, facing away from the porch */
  rear: (y: number) => Frame;
}

const cache = new WeakMap<Part, ClubSplit | null>();

/** Split a clubhouse footprint into its two-storey core, the mapped porch projection and single-storey terrace wings. */
export function clubSplit(part: Part, front: Edge, gf: number): ClubSplit | null {
  if (cache.has(part)) return cache.get(part)!;
  const res = split(part, front, gf);
  cache.set(part, res);
  return res;
}

function split(part: Part, front: Edge, gf: number): ClubSplit | null {
  const o = part.obb, N = part.edges.length;
  if (o.hu < 25 || front.len > 10 || part.holes.length) return null;
  const depth = Math.min(part.edges[(front.i + 1) % N].len, part.edges[(front.i + N - 1) % N].len);
  if (depth < 3 || depth > 9) return null;
  // square the local axes to the footprint; `inward` runs from the porch into the building
  const ax = Math.abs(o.u[0] * front.n[0] + o.u[1] * front.n[1]) > 0.7 ? o.u : o.v;
  const sg = ax[0] * front.n[0] + ax[1] * front.n[1] > 0 ? -1 : 1;
  const inward: Vec2 = [ax[0] * sg, ax[1] * sg], across: Vec2 = [-inward[1], inward[0]];
  const mid: Vec2 = [(front.a[0] + front.b[0]) / 2, (front.a[1] + front.b[1]) / 2];
  const o0: Vec2 = [mid[0] + inward[0] * depth, mid[1] + inward[1] * depth];
  const W = (s: number, d: number): Vec2 => [o0[0] + across[0] * s + inward[0] * d, o0[1] + across[1] * s + inward[1] * d];
  const loc = (q: Vec2): Vec2 => [(q[0] - o0[0]) * across[0] + (q[1] - o0[1]) * across[1], (q[0] - o0[0]) * inward[0] + (q[1] - o0[1]) * inward[1]];
  const pts = part.poly.map(loc), far = Math.max(...pts.map((q) => q[1]));
  if (far < 16) return null;
  // the core is as wide as the block standing proud of the wings
  const near = pts.filter((q) => q[1] > -1 && q[1] < 5).map((q) => Math.abs(q[0]));
  const half = clamp(Math.max(0, ...near), o.hu * 0.3, o.hu * 0.45), D = Math.min(far - 4, 15.5);
  const rect = (s0: number, s1: number, d0: number, d1: number) => orient([W(s0, d0), W(s1, d0), W(s1, d1), W(s0, d1)]);
  const sub = (poly0: Vec2[], top: number, p = part.p, abut: (e: Edge) => number = () => 0): Part => {
    const poly = cleanRing(poly0, 0.3);
    const edges = makeEdges(poly, null, false, true).map((e) => {
      const src = part.edges.reduce((q, r) => (r.n[0] * e.n[0] + r.n[1] * e.n[1] > q.n[0] * e.n[0] + q.n[1] * e.n[1] ? r : q));
      return { ...e, ctx: { ...src.ctx, abut: abut(e) }, rank: 0.8, front: false };
    });
    const fe = edges.filter((e) => e.n[0] * inward[0] + e.n[1] * inward[1] < -0.9).sort((q, r) => r.len - q.len)[0] ?? edges[0];
    fe.front = true;
    return { ...part, poly, edges, area: area(poly), obb: obb(poly), top, y1: part.y0 + top - part.base, p };
  };
  const deck = gf + 0.3;
  const core = sub(rect(-half, half, 0.5, D), part.top);
  const body = clipRing(part.poly, ...W(0, 0.5), inward[0], inward[1]);
  const cut = (q: Vec2[], s: number, d: number, ns: number, nd: number) => clipRing(q, ...W(s, d), across[0] * ns + inward[0] * nd, across[1] * ns + inward[1] * nd);
  const inner = (e: Edge) => {
    const [s, d] = loc([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]);
    return (Math.abs(Math.abs(s) - half) < 0.4 && d < D + 0.1) || (Math.abs(d - D) < 0.4 && Math.abs(s) < half) ? 99 : 0;
  };
  const wings = [cut(body, -half, 0, -1, 0), cut(body, half, 0, 1, 0), cut(cut(cut(body, 0, D, 0, 1), -half, 0, 1, 0), half, 0, -1, 0)]
    .filter((q) => q.length > 2 && area(q) > 20).map((q) => sub(q, deck, part.p, inner));
  // a lower two-storey range along the back of the wing to the right of the porch
  const dir = across[0] * front.t[0] + across[1] * front.t[1] > 0 ? 1 : -1;
  const back = Math.min(...pts.filter((q) => q[0] * dir > half + 6).map((q) => q[1]));
  const reach = half + Math.min(15, o.hu - half - 6);
  const range = Number.isFinite(back) && back < far - 10
    ? sub(rect(Math.min(dir * (half - 1), dir * reach), Math.max(dir * (half - 1), dir * reach), back + 0.3, back + 8.3), part.top - 3.5,
      { ...part.p, roofH: 2.6, x: { ...part.p.x, eaves: 0.8, hall: 'wing' } })
    : null;
  const rear = (y: number) => {
    const f = frameBetween(W(-half, D), W(half, D), y);
    return f.nx * inward[0] + f.nz * inward[1] > 0 ? f : frameBetween(W(half, D), W(-half, D), y);
  };
  return { core, range, wings, deck, porch: { edge: front, depth: depth + 0.5, at: W(0, 0.5) }, rear };
}

/** Hipped roof with deep eaves carrying a raised, gabled jack roof. */
export function clubRoof(c: C, o: OBB, look: RoofLook, eaves: number) {
  const { g, top, lod } = c, cut = o.hv * 0.45, h = c.rh * 0.45;
  const y = pitched(g, o, top, h, 'hip', lod ? 0 : eaves, lod, look, cut, true, 1.6);
  const inner: OBB = { ...o, hu: o.hu - cut * 0.6, hv: o.hv - cut }, lift = 0.9;
  look.vent();
  g.walls(obbCorners(inner), y - h * 0.5, y + lift);
  pitched(g, inner, y + lift, Math.max(1.5, c.rh - h - lift * 0.5), 'gable', lod ? 0 : 0.6, lod, look, 0, false);
}

/** Pedimented centre bay and lean-to verandahs on the side facing the field. */
export function clubBay(c: C, f: Frame, deck: number, look: RoofLook, pane: number) {
  const g = c.g, m = f.len / 2, w = Math.min(6.5, f.len * 0.22), H = c.top - f.y, D = 3, lod = c.lod;
  const flanks = [[0.5, m - w], [m + w, f.len - 0.5]];
  S(c, c.wm, c.wall, 1, c.glow * 0.5);
  bx(g, f, m - w, deck - 0.2, m + w, H + 0.6, 0, D);
  pediment({ ...c, st: 'arcade', orn: 0 }, f, m - w - 0.3, m + w + 0.3, H + 0.6, D + 0.2, D + 4, look.roof, 0.24);
  look.roof();
  for (const [a, b] of flanks) g.quad(at(f, a, deck + 3.2, 4.5), at(f, b, deck + 3.2, 4.5), at(f, b, deck + 4.8, 0), at(f, a, deck + 4.8, 0));
  if (lod === 2) return;
  S(c, 'paint', c.p.trim);
  disc(g, f, m, H + 1.7, 0.75, lod ? 6 : 12, D + 0.26);
  band(g, f, m - w - 0.3, m + w + 0.3, H + 0.7, 0.5, D + 0.4, D);
  for (const s of [m - w, m + w - 0.8]) g.rect(f, s, deck, s + 0.8, H + 0.2, D + 0.05);
  for (const s of [m - w * 0.42, m + w * 0.42]) {
    S(c, 'paint', c.p.trim); g.rect(f, s - 1.7, deck + 0.4, s + 1.7, H - 0.3, D + 0.04);
    g.pane(f, pane, s - 1.3, deck + 0.7, s + 1.3, H - 0.7, D + 0.1, { bars: true, seed: Math.round(s * 7) });
    if (!lod) { S(c, c.wm, c.wall); g.rect(f, s - 0.08, deck + 0.7, s + 0.08, H - 0.7, D + 0.15); g.rect(f, s - 1.3, (deck + H) / 2, s + 1.3, (deck + H) / 2 + 0.3, D + 0.15); }
  }
  for (const [a, b] of flanks) {
    S(c, 'timber', '#6a5a4a', 0.6); hz(g, f, a, b, deck + 3.2, 0, 4.5, false, 0.5, 0.7);
    g.pane(f, pane, a + 0.5, deck + 0.3, b - 0.5, deck + 3, 0.08, { bars: true });
    S(c, c.wm, c.wall);
    const n = Math.max(1, Math.round((b - a) / 4));
    for (let i = 0; i <= n; i++) { const s = a + 0.2 + ((b - a - 0.4) * i) / n; bx(g, f, s - 0.15, deck, s + 0.15, deck + 3.2, 4, 4.3); }
  }
}

/** Single-storey wing under an open roof terrace, with awnings toward the field. `slot` has cells of bay × deck. */
export function terrace(c: C, part: Part, field: Frame, slot: number, pane: number) {
  const { g, lod, gy } = c, H = part.top, grey = c.p.trim, wall = mixHex(c.wall, grey, 0.35);
  S(c, 'paving', '#8e8a84'); g.cap(part.poly, gy + H);
  for (const e of part.edges) {
    if (e.ctx.abut > 0) continue;
    const f = frameOf(e, gy), open = f.nx * field.nx + f.nz * field.nz > 0.8 && e.len > 6;
    if (lod === 2) { S(c, c.wm, wall); g.rect(f, 0, -1, e.len, H); continue; }
    const n = Math.max(1, Math.round(e.len / c.p.bay));
    if (open) {
      for (let i = 0; i < n; i++) g.pane(f, pane, (i * e.len) / n, 0, ((i + 1) * e.len) / n, H - 0.6, 0, { bars: true, seed: e.i * 13 + i * 29 });
      S(c, c.wm, wall); g.rect(f, 0, -1, e.len, 0.05);
      for (let i = 0; i <= n; i++) { const s = clamp((i * e.len) / n, 0.3, e.len - 0.3); bx(g, f, s - 0.3, 0, s + 0.3, H, -0.1, 0.3); }
      S(c, 'fabric', '#4a5448');
      g.quad(at(f, 0, H - 1.6, 4), at(f, e.len, H - 1.6, 4), at(f, e.len, H - 0.7, 0.2), at(f, 0, H - 0.7, 0.2));
      S(c, 'fabric', '#4a5448', 0.5, c.glow * 2);
      g.quad(at(f, e.len, H - 1.6, 4), at(f, 0, H - 1.6, 4), at(f, 0, H - 0.7, 0.2), at(f, e.len, H - 0.7, 0.2));
    } else if (e.len > 4) {
      cells(g, f, slot, c.p.bay, H, 0, 0, e.len, H, n);
      S(c, c.wm, wall); g.rect(f, 0, -1, e.len, 0.02);
    } else { S(c, c.wm, wall); g.rect(f, 0, -1, e.len, H); }
    S(c, 'paint', shadeHex(grey, 1.1));
    if (lod) g.rect(f, 0, H - 0.6, e.len, H + 0.9, 0.15);
    else { bx(g, f, 0, H - 0.6, e.len, H + 0.05, -0.1, 0.35, TOPCAP | UNDER); if (e.len > 2) balustrade(c, f, 0, e.len, H, 0.1, 1, true); }
    if (!lod && !open && e.len > 12) {
      const s = e.len / 2;
      S(c, c.wm, wall); bx(g, f, s - 2, -0.5, s + 2, H + 1.2, 0, 0.8, TOPCAP | BACK);
      S(c, 'paint', '#34322e', 1, c.glow * 4); g.rect(f, s - 1.1, 0, s + 1.1, 2.8, 0.85); fan(g, f, 'round', s - 1.1, s + 1.1, 2.8, 3.9, 8, 0.85);
    }
  }
}
