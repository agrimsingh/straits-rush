// Pure layout of the podium walls, shared by the builder and the planting.
import { ringCCW, rng, type Vec2 } from '../_kit/meta';
import { SPLIT, UPPER, wa } from './grounds';
import { BASE, CLAD, ground, PODIUM, SOUTH, TOWERS, tp, type P2, type Tower } from './layout';

export interface Opening { at: number; w: number; kind: 'garage' | 'lobby' | 'shops' | 'sign' | 'portal' | 'stair'; sign?: number }
export interface Edge { a: Vec2; c: Vec2; seed: number; ops: Opening[]; open: boolean }
/** One strip of cladding; tone 3 is a planted bay. */
export interface Strip { x: number; w: number; tone: number; d: number }

export const SIGN = { estate: 0, food: 7, carpark: 8, noEntry: 9, blk1e: 10, blk1f: 11 } as const;

/** Position along edge a→c nearest to p. */
const at = (a: Vec2, c: Vec2, p: Vec2) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]); return ((p[0] - a[0]) * (c[0] - a[0]) + (p[1] - a[1]) * (c[1] - a[1])) / l; };
const near = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.5;
const split = (p: Vec2) => SPLIT.findIndex((q) => near(p, q));
const [, , , , E, F, G] = TOWERS;

export const UPPER_CORNERS = ringCCW(UPPER).filter((p) => split(p) < 0);
export const SOUTH_RING = ringCCW(SOUTH);
export const EDGES: Edge[] = (() => {
  const out: Edge[] = [], R = ringCCW(UPPER);
  R.forEach((a, i) => {
    const c = R[(i + 1) % R.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (split(a) >= 0 && split(c) === split(a) + 1) return;
    const ops: Opening[] = [];
    if (near(a, PODIUM[0])) ops.push({ at: at(a, c, wa(-57, 0)), w: 5, kind: 'stair' }, { at: at(a, c, wa(-50.5, 0)), w: 7, kind: 'sign' });
    if (near(a, PODIUM[3])) ops.push({ at: at(a, c, tp(E, E.L / 2, 7)), w: 6, kind: 'garage', sign: SIGN.blk1e }, { at: at(a, c, tp(E, E.L / 2, -7)), w: 6, kind: 'garage', sign: SIGN.noEntry });
    if (near(a, PODIUM[12])) ops.push({ at: 6, w: 8, kind: 'garage' });
    if (near(a, PODIUM[10])) ops.push({ at: l / 2, w: 8, kind: 'lobby' });
    out.push({ a, c, seed: i + 1, ops, open: !near(a, PODIUM[0]) });
  });
  SOUTH_RING.forEach((a, i) => {
    const c = SOUTH_RING[(i + 1) % SOUTH_RING.length], ops: Opening[] = [];
    if (near(a, SOUTH[0])) ops.push({ at: at(a, c, tp(F, -F.L / 2, -9)), w: 4.5, kind: 'garage' }, { at: at(a, c, tp(F, -F.L / 2, 3.5)), w: 13, kind: 'portal', sign: SIGN.blk1f });
    if (near(a, SOUTH[2])) ops.push({ at: at(a, c, tp(G, -1, G.W / 2)), w: 32, kind: 'shops' });
    out.push({ a, c, seed: 40 + i, ops, open: true });
  });
  return out;
})();

export const edgeLen = (e: Edge) => Math.hypot(e.c[0] - e.a[0], e.c[1] - e.a[1]);
export const edgeGround = (e: Edge) => Math.max(0, ground((e.a[0] + e.c[0]) / 2, (e.a[1] + e.c[1]) / 2));
export const edgeTop = (e: Edge) => (e.open ? CLAD : BASE - 0.9);
/** Point in an edge's frame: x along, z outward. */
export function edgeAt(e: Edge, x: number, z: number): P2 {
  const l = edgeLen(e), ux = (e.c[0] - e.a[0]) / l, uz = (e.c[1] - e.a[1]) / l;
  return [e.a[0] + ux * x - uz * z, e.a[1] + uz * x + ux * z];
}
export const openingH = (o: Opening) => (o.kind === 'shops' ? 3.3 : o.kind === 'lobby' ? 3.6 : o.kind === 'stair' ? 6 : 4.3);
export const openingY = (e: Edge, o: Opening) => edgeGround(e) + (o.kind === 'shops' ? 0.45 : 0.05);

export interface Bay extends Opening { x0: number; x1: number }
export interface Run { x0: number; x1: number; y0: number; y1: number; seed: number; green: boolean }
export function edgeParts(e: Edge): { bays: Bay[]; runs: Run[] } {
  const l = edgeLen(e), top = edgeTop(e), bays: Bay[] = [], runs: Run[] = [];
  let x = 0;
  for (const o of e.ops.slice().sort((p, q) => p.at - q.at)) {
    const x0 = Math.max(x, o.at - o.w / 2), x1 = Math.min(l, o.at + o.w / 2);
    runs.push({ x0: x, x1: x0, y0: -3, y1: top, seed: e.seed, green: true });
    bays.push({ ...o, x0, x1 });
    x = x1;
    if (o.kind === 'sign') runs.push({ x0, x1, y0: -3, y1: top, seed: e.seed + 2, green: false });
    else runs.push({ x0, x1, y0: openingY(e, o) + openingH(o), y1: top, seed: e.seed + 1, green: o.kind === 'portal' || (o.kind === 'garage' && o.sign !== undefined) });
  }
  runs.push({ x0: x, x1: l, y0: -3, y1: top, seed: e.seed, green: true });
  return { bays, runs: runs.filter((r) => r.x1 - r.x0 >= 0.05) };
}

export const GREEN_W = 1.8;
export function strips({ x0, x1, y0, y1, seed, green }: Run): Strip[] {
  const r = rng(seed * 31 + Math.round(x0 * 10) + Math.round(y0)), out: Strip[] = [];
  const over = y0 > 0;
  let x = x0, next = x0 + (over ? 0.8 + r() * 1.5 : 1.5 + r() * 5);
  while (x < x1 - 0.02) {
    if (green && x > next && x1 - x > (over ? 2 : 3.5) && y1 - y0 > 2.5) {
      out.push({ x, w: GREEN_W, tone: 3, d: 0 });
      x += GREEN_W + 0.05; next = x + (over ? 5 : 7 + r() * 7);
      continue;
    }
    const q = r(), w = Math.min(x1 - x, q < 0.2 ? 0.9 + r() * 0.5 : 0.18 + r() * 0.55);
    const t = r();
    out.push({ x, w, tone: t < 0.38 ? 0 : t < 0.74 ? 1 : 2, d: (r() - 0.6) * 0.16 });
    x += w + 0.05 + r() * 0.1;
  }
  return out;
}

/** Kerbed beds in front of the drop-off portals. `o` is metres out from the gable. */
export interface KerbBed { t: Tower; s: number; v0: number; v1: number; depth: number; flare: number }
export const KERB_BEDS: KerbBed[] = [
  { t: E, s: 1, v0: -3.6, v1: 3.6, depth: 1.3, flare: 0 },
  { t: E, s: 1, v0: 10.6, v1: 12.6, depth: 2.2, flare: 0.5 },
  { t: F, s: -1, v0: -6.6, v1: -3.2, depth: 6, flare: 0.8 },
  { t: F, s: -1, v0: 10.6, v1: 14.5, depth: 4.5, flare: 1 },
  { t: F, s: -1, v0: 3.4, v1: 4.8, depth: 2.2, flare: -1 },
];
export const bedAt = (k: KerbBed, o: number, v: number): P2 => tp(k.t, k.s * (k.t.L / 2 + (k.s > 0 ? 1 : 0.6) + o), v);
/** Outline with a rounded nose. */
export function bedRing(k: KerbBed, n = 8): P2[] {
  const m = (k.v0 + k.v1) / 2, h = (k.v1 - k.v0) / 2, out: P2[] = [bedAt(k, -0.2, k.v0)];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI, c = Math.cos(a), s = Math.sin(a);
    const round = k.flare === 0 ? 0.35 : 1;
    const o = k.depth * (1 - round + round * Math.max(0, s) ** 0.7) * (1 + k.flare * 0.3 * -c);
    out.push(bedAt(k, Math.max(0.3, o), m - c * h));
  }
  out.push(bedAt(k, -0.2, k.v1));
  return out;
}
