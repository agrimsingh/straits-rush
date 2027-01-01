// A hand-fitted layer over the Maxwell streetscape: surveyed furniture and structures it lacks, calmer
// foliage and finer leaves on Cross Street. It draws into the streetscape's own meshes.
import * as THREE from 'three';
import { FLAG as OPEN, openOf } from '../../../trackside/it/maxwell-rails/flag';
import { maxwellBoundary } from '../../../trackside/it/maxwell-rails/open';
import type { TracksideCut } from '../../../trackside/types';
import type { PlantSpec } from '../../../vegetation/api';
import type { Tile } from '../maxwell-photo/atlas';
import { Frame, Geo, add, mul, norm, sub, surf, toned, type Surf, type V } from '../maxwell-photo/geo';
import { BANDA, DIVIDER, type Verge } from '../maxwell-photo/layout';
import { bed, type Station } from '../maxwell-photo/plants';
import { M, cabinet, edging, ends, face, floor, plateSign, railing, slab, stakes } from '../maxwell-photo/props';
import { buildEdge, type Behind, type Span } from './edge';
import { calmFoliage, lawn } from './foliage';
import type { Host } from './host';
import { F, along, bannerLamp, between, bikeRack, grating, infoBoard, marker, mast, seatWall, sign, signal, stoneBollard, wheelie, type SignKind } from './models';

type Side = 1 | -1;
const L: Side = 1, R: Side = -1;

/** Bays opened in the rear beds before the food centre for the surveyed bicycle racks: [s0, s1]. */
const BAYS: [number, number][] = [[1099, 1105], [1140, 1146]];

// Maxwell Food Centre, whose hall the interiors venue builds.
const HX = -921.16, HZ = 290.68, HC = Math.cos(0.7209), HS = Math.sin(0.7209);
const inHall = (x: number, z: number, m: number) => {
  const dx = x - HX, dz = z - HZ, lx = dx * HC - dz * HS, lz = dx * HS + dz * HC;
  return Math.abs(lx) < 20.8 + m && lz > -37.2 - m && lz < 43.2 + m;
};

/** `?roadsit.maxwell-fit=0` turns the layer off; `=full` picks the stronger variant. */
export function openFit(h: Host) {
  const flag = h.ctx.params.raw.get('roadsit.maxwell-fit');
  if (flag === '0') return null;
  const full = flag === 'full';
  h.undo.push(calmFoliage(full));
  const log: string[] = [];
  const note = (k: string, s: number, side: number) => log.push(`${k}@${Math.round(s)}${side > 0 ? 'L' : 'R'}`);
  const taken: [number, number, number][] = [];
  const runs: { v: Verge; a: number; b: number; o: number; y: number; D: (s: number) => number }[] = [];
  const runAt = (s: number, side: number, back = false) => runs.find((r) => r.v.side === side && s >= r.a && s <= r.b && r.o > 2 === back);
  let island: Station[] | null = null, divider: Station[] | null = null;
  const span = { ...DIVIDER, s0: 1088, hedge: 1124, y: h.railed ? 0.14 : 0.32 };

  // ---- changes to the beds
  const verges = (list: Verge[]): Verge[] => list.flatMap((v): Verge[] => {
    const is = (s0: number, side: number) => v.s0 === s0 && v.side === side;
    const lower = (k: number) => v.layers.map((l) => ({ ...l, h: l.h * k }));
    if (is(1058, R)) return [{ ...v, layers: [{ ...v.layers[0]!, h: 0.82 }] }];
    if (is(1086, L)) return [{ ...v, layers: v.layers.map((l) => ({ ...l, kinds: l.kinds.map((k) => (k === 'broad' ? 'leafy' : k)) })) }];
    // The low verge before City House starts nearer the corner.
    if (is(2231, L)) return [{ ...v, s0: 2228, overRoad: true, layers: [
      { ...v.layers[0]!, h: full ? 0.45 : 0.5, gap: full ? [0.6, 1.2] : [0.3, 0.8] },
      { ...v.layers[1]!, h: full ? 0.7 : 0.76, gap: full ? [0.6, 1.2] : [0.4, 1.0] },
    ] }];
    if (is(2234, L)) return [{ ...v, layers: lower(full ? 0.85 : 0.92) }];
    // Same blocks as before, lower and with finer leaves.
    if (is(2234, R)) return [{ ...v, layers: [
      v.layers[0]!,
      { ...v.layers[1]!, h: full ? 1.05 : 1.2, kinds: ['leafy', 'leafy', 'loose'] },
    ] }];
    return [v];
  });

  // ---- helpers
  const free = (p: V, r: number) => !h.blocked(p[0], p[2], r) && !h.solid(p[0], p[2], Math.max(0.2, r)) && h.offBranch(p[0], p[2]) > 0.4 + r * 0.5
    && !inHall(p[0], p[2], r) && !taken.some(([x, z, c]) => Math.hypot(x - p[0], z - p[2]) < c + r);
  const clearOfFans = (s: number, side: number, o: number, r: number) => !h.fans.some((f) => f.side === side && Math.abs(f.s - s) < r + 0.5 && Math.abs(f.o - o) < r + 0.5);
  /** Whether something tall here would stand between drivers and a chevron board or flag. */
  const hides = (s: number, side: number, reach = 8) => h.cues.some((q) => q.side === side && s > q.s - reach && s < q.s + 1.5);
  const facing = (p: V, s: number, side: number, turn: number) => { const d = norm(add(mul(h.outDir(s, side), -1), h.fwd(s), -turn * 2.2)); return Frame.facing(p, d[0], d[2]); };
  const toward = (p: V, to: V) => Frame.facing(p, to[0] - p[0], to[2] - p[2]);

  /** Places a model near s, stepping aside from what stands there. */
  const put = (k: string, s0: number, side: Side, o: number, draw: (g: Geo, far: boolean) => void, opt: { r?: number; turn?: number; tall?: boolean; reach?: number; eye?: number } = {}) => {
    const r = opt.r ?? 0.25, reach = opt.reach ?? 4;
    for (let i = 0; i <= reach * 2; i++) {
      const s = s0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2), p = h.seat(s, side, o);
      if (!free(p, r) || !clearOfFans(s, side, o, r) || (opt.tall && hides(s, side))) continue;
      taken.push([p[0], p[2], r]);
      h.both(s, opt.eye ? toward(p, h.out(s - opt.eye, side, -5)) : facing(p, s, side, opt.turn ?? 1), draw);
      note(k, s, side);
      return s;
    }
    note(`!${k}`, s0, side);
    return null;
  };
  const post = (kind: SignKind, s: number, side: Side, o: number, tile?: Tile, reach = 5) => put(kind, s, side, o, (g, far) => sign(g, kind, far, tile), { tall: true, reach, eye: 25 });

  /** Stations whose inner edge follows `o(s)`. */
  const path = (a: number, b: number, side: number, o: (s: number) => number, w: (s: number) => number, y: number | ((s: number) => number), step = 1.5, ht = 0): Station[] => {
    const n = Math.max(1, Math.ceil((b - a) / step)), list: Station[] = [];
    let d = a, prev: V | null = null;
    for (let i = 0; i <= n; i++) {
      const s = a + ((b - a) * i) / n, dir = h.outDir(s, side), p = h.out(s, side, o(s), typeof y === 'number' ? y : y(s));
      if (prev) d += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
      prev = p;
      list.push({ at: (x, yy) => [p[0] + dir[0] * x, p[1] + yy, p[2] + dir[2] * x], out: dir, d, width: Math.max(0.2, w(s)), height: ht });
    }
    return list;
  };
  /** Level of ground laid right behind the low kerb. */
  const low = (base: number) => (h.railed ? Math.max(0.12, Math.min(0.3, base + 0.04)) : undefined);
  /** A paved footway. */
  const walk = (a: number, b: number, side: Side, o: number, w: number, m: Surf, opt: { y?: number; tactile?: boolean } = {}) => {
    const y = low(h.level((a + b) / 2, side, o + 1)) ?? opt.y ?? Math.max(0.15, Math.min(0.25, h.level((a + b) / 2, side, o + 1) + 0.08));
    const W = (s: number) => { let e = 0.8; for (; e < w; e += 0.4) { const p = h.out(s, side, o + e); if (h.solid(p[0], p[2]) || inHall(p[0], p[2], 0)) break; } return Math.min(w, e); };
    const st = h.stations(a, b, side, o, W, 0, 1.5, y);
    for (let i = 1; i < st.length; i++) st[i]!.width = Math.min(st[i]!.width, st[i - 1]!.width + 1.2);
    for (let i = st.length - 2; i >= 0; i--) st[i]!.width = Math.min(st[i]!.width, st[i + 1]!.width + 1.2);
    h.both(a, null, (g) => {
      slab(g, m, st, 0);
      if (opt.tactile) floor(g, toned(M.tactile, 0.8), st, 0.3, 0.9, 0.012);
    });
    h.laid.unshift({ s0: a, s1: b, side, o0: o, o1: o + w, y, bed: false });
    fronts.unshift({ a, b, side, o, y, m });
    const ring = h.strip(a, b, side, o, o + w);
    h.unplant(ring); h.mask(ring);
    return y;
  };
  /** A railing running away from the route. */
  const across = (s: number, side: Side, o0: number, o1: number, y: number) => {
    const st = along(between(h.out(s, side, o0, y), h.out(s, side, o1, y), 2));
    h.both(s, null, (g, far) => railing(g, st, far, 0, 0, 1.0));
  };
  const bollards = (a: number, b: number, side: Side, o: number, step = 1.6) => {
    for (let s = a; s <= b + 0.01; s += step) {
      const p = h.seat(s, side, o);
      if (!free(p, 0.15) || !clearOfFans(s, side, o, 0)) continue;
      h.both(s, new Frame(p, h.fwd(s), h.outDir(s, side)), (g, far) => stoneBollard(g, far));
    }
    note('bollards', a, side);
  };
  const grate = (s: number, side: Side, o: number, W = 1.0, D = 0.5) => {
    const p = h.seat(s, side, o); p[1] += 0.06;
    h.both(s, new Frame(p, h.fwd(s), h.outDir(s, side)), (g, far) => grating(g, W, D, far));
  };
  const trees: PlantSpec[] = [];
  const tree = (s0: number, side: Side, o: number, species: string, ht: number, staked = false, crown = 0.5, space = 4) => {
    for (const ds of [0, 1, -1, 2, -2, 3]) {
      const s = s0 + ds, p = h.seat(s, side, o);
      if (!free(p, 0.5) || h.solid(p[0], p[2], 1.0, 5) || hides(s, side, 10) || !clearOfFans(s, side, o, 0.6)) continue;
      if (h.trunks.some(([x, z]) => Math.hypot(x - p[0], z - p[2]) < space)) continue;
      h.trunks.push([p[0], p[2], 0.4]);
      trees.push({ species, position: [p[0], p[1] - 0.1, p[2]], height: ht, crown: ht * crown });
      if (staked) h.both(s, null, (g, far) => stakes(g, p, Math.round(s * 10), far));
      note('tree', s, side);
      return;
    }
    note('!tree', s0, side);
  };

  // ---- Banda Street island: a concrete path beside the kerb, grass and small trees behind, hedges toward its end
  const grass = surf('grass', { rough: 1, leaf: 1, tint: [1.08, 1.1, 0.95] }), path0 = toned(M.concrete, 1.6);
  let islandEnd = 0;
  const dressIsland = (all: Station[], run: (i0: number, i1: number, w0: number, w1: number, ht: number, every?: number) => Station[]) => {
    island = all;
    const n = all.length, end = full ? 15 : 14, eye = h.out(905, 1, -5);
    islandEnd = end;
    /** Stations hugging the back of the island. */
    const rear = (i0: number, i1: number, deep: number, ht: number, every: number): Station[] => run(i0, i1, 0, 99, ht, every).map((q) => {
      const w0 = Math.max(1.8, q.width - 0.15 - deep);
      return { ...q, at: (w: number, y: number) => q.at(w0 + w, y), width: Math.max(0.3, q.width - 0.15 - w0) };
    });
    h.both(BANDA.s0, null, (g, far) => {
      const e = far ? 2 : 1;
      lawn(g, all, 0, grass, far ? 2 : 6, 1.3);
      if (edged) face(g, M.render, all, 0, -0.5, 0, -1);
      else edging(g, all, () => 0, 0.16, 0.03, far, 91, M.render, true);
      edging(g, run(3, n - 4, 0, 99, 0), (q) => q.width - 0.15, 0.15, 0.03, far, 92);
      ends(g, M.render, all, -0.5, 0);
      if (far) face(g, M.render, all, (q) => q.width, -0.5, 0, 1);
      // Concrete path beside the kerb, swinging behind the hedge at the rounded end.
      const bend = (q: Station) => { const k = Math.min(1, Math.max(0, (q.d - (all[end]!.d - 4)) / 4)); return 1.6 * k * k * (3 - 2 * k); };
      const st = run(0, n - 2, 0, 99, 0);
      floor(g, path0, st, (q) => Math.min(bend(q), q.width - 0.4), (q) => Math.min(q.width - 0.1, bend(q) + 1.5), 0.04);
      // The clipped hedge with small red flowers at the rounded end, and the longer one beyond.
      bed(g, run(end, 20, 0.25, 1.5, 0.75, e), { kind: 'ixora', far, seed: 5, tone: 0.95 });
      bed(g, run(22, 29, 0.25, 1.5, 0.75, e), { kind: 'ixora', far, seed: 6, tone: 0.95 });
      bed(g, rear(full ? 8 : 4, end + 2, 1.0, 0.85, e), { kind: 'clip', far, seed: 7, tone: 0.95 });
      const at = (i: number, w: number) => { g.f = toward(all[i]!.at(w, 0), eye); };
      at(end + 1, 1.9); plateSign(g, 'park', 0.6, 0.75, 2.1, far);
      // Lamp column with its banner.
      const q = all[10]!, p = q.at(2.1, 0), d = norm(add(mul(q.out, -1), norm(sub(eye, p)), 1.2));
      g.f = Frame.facing(p, d[0], d[2]); bannerLamp(g, far);
    });
    // Two or three small trees with open crowns.
    const row: [number, number, number, number][] = [[6, 3.2, 6.0, 3.0], [13, 3.6, 5.8, 3.0], [25, 3.6, 6.2, 3.2]];
    for (const [i, w, ht, crown] of row) trees.push({ species: 'young-street-tree', position: all[i]!.at(w, -0.05), height: ht, crown });
  };

  // ---- the boundary: one low kerb and the green railing wherever the streetscape reaches
  const edged = h.railed;
  const spans: Span[] = [[921.8, 953.5, 1], [954, 1051, 1], [1053, 1200, 1], [1050, 1200, -1], [2212, 2303, 1], [2216, 2303, -1]];
  const fronts: { a: number; b: number; side: number; o: number; y: number; m: Surf; bed?: boolean }[] = [];
  const GROUND: Record<string, Surf> = { mulch: M.mulch, grass: M.grass, sparse: M.sparse };
  /** Nearest point of a strip's front edge, seen outward from p. */
  const front = (st: Station[] | null, p: V, out: V, reach: number) => {
    if (!st) return null;
    let best = reach, hit: { w: number; y: number; i: number } | null = null;
    for (let i = 0; i + 1 < st.length; i++) {
      const A = st[i]!.at(0, 0), B = st[i + 1]!.at(0, 0);
      if (Math.abs(A[0] - p[0]) > 6 || Math.abs(A[2] - p[2]) > 6) continue;
      const dx = B[0] - A[0], dz = B[2] - A[2], den = out[0] * dz - out[2] * dx;
      if (Math.abs(den) < 1e-4) continue;
      const ex = A[0] - p[0], ez = A[2] - p[2], w = (ex * dz - ez * dx) / den, t = (ex * out[2] - ez * out[0]) / den;
      if (t < -0.05 || t > 1.05 || w < -0.6 || w > best) continue;
      best = w; hit = { w: Math.max(0.2, w), y: A[1] + (B[1] - A[1]) * t - p[1], i };
    }
    return hit;
  };
  const behind = (p: V, out: V, s: number, side: number): Behind | null => {
    if (side === L && s < 956) { const q = front(island, p, out, 2.5); if (q) return { y: q.y + (q.i >= islandEnd ? 0 : 0.04), w: q.w, m: q.i >= islandEnd ? grass : path0, bed: q.i >= islandEnd }; }
    if (side === R && s > 1080 && s < 1140) { const q = front(divider, p, out, 2.5); if (q) return { y: q.y, w: q.w, m: toned(M.concrete, 1.9), bed: s >= span.hedge }; }
    const f = fronts.find((r) => r.side === side && s >= r.a && s <= r.b);
    if (!f) return null;
    const l = h.locate(p[0], p[2]);
    return l && Math.abs(l.o) < 0.5 ? { y: f.y + l.y - p[1], w: f.o - l.o, m: f.m, bed: f.bed } : null;
  };
  let covered: (p: V) => boolean = () => false;
  const mode = edged ? openOf(h.ctx.params.raw.get(OPEN)) : null;
  const open = mode ? maxwellBoundary({ ...h, taken, behind }, mode) : null;
  const boundary = () => {
    if (!edged) return;
    const edge = buildEdge(h, { spans, behind, open: open?.line });
    covered = edge.covers;
    log.push(`edge${edge.lines}/${edge.blocks}/${edge.kit}${edge.missed.length ? '!edge' + edge.missed.join(',') : ''}`);

    // The kit's edge markers lost their bodies with its railing and left bare halos in the shrubs.
    const all = new THREE.Box3();
    for (const [a, b, side] of spans) for (let s = a; s <= b + 9; s += 10) all.expandByPoint(new THREE.Vector3(...h.out(s, side, 0)));
    const seen = new Set<string>();
    const cut: TracksideCut = {
      layers: ['fx'], box: all.expandByScalar(16),
      hit: (x, y, z, v, g) => {
        const m = g.attributes.aMat;
        if (!m || m.getX(v) !== 2 || Math.abs(m.getZ(v) - 0.8) > 0.01 || y > h.y0 + 2.5) return false;
        const foot = edge.railAt(x, y, z);
        if (!foot || y < foot[1] + 0.8 || y > foot[1] + 1.5) return false;
        const key = `${Math.round(x)},${Math.round(z)}`;
        if (!seen.has(key)) {
          seen.add(key);
          const p: V = [foot[0], foot[1] + 1.08, foot[2]];
          if (open) { open.mark(h.locate(x, z)?.s ?? 1100, foot, m.getY(v) > 0.5); return true; }
          h.both(h.locate(x, z)?.s ?? 1100, null, (g2, far) => marker(g2, p, m.getY(v) > 0.5, far));
        }
        return true;
      },
    };
    h.undo.push(h.ts.cut!(cut));
    log.push(`markers${seen.size}`);
  };

  const light = (s: number, side: Side, o: number, opt: Parameters<typeof signal>[2], reach = 1, eye = 30) => put('signal', s, side, o, (g, far) => signal(g, far, opt), { r: 0.25, reach, eye });

  // ---- s 1040–1084: the junction
  const junction = () => {
    // Crossing past the end of the island, with a buff tactile strip and railing rl-4107d2b261 beside it.
    const isl = runAt(1069, L), a = isl ? isl.b : 1076;
    const y = walk(a, 1084, L, 0.3, 8, F.concrete, { y: 0.2 });
    h.both(a, null, (g) => floor(g, toned(M.tactile, 0.8), h.stations(a + 0.3, a + 3.3, L, 0.3, 1, 0, 1, y), 0.35, 0.95, 0.012));
    across(1083.4, L, 4.4, 8.2, y);
    // Surveyed signals of the junction, standing in the gaps between the chevron boards.
    light(1070.5, L, 2.6, { walk: true, above: 'noentry' }, 0.5, 22);
    light(1085, L, 1.0, { walk: true, above: 'noentry' }, 0.5, 36);

    // Pale curved kerb around the flowering bed on the right.
    const r = runAt(1064, R);
    if (r) {
      const st = h.stations(r.a + 0.3, r.b - 0.3, R, r.o, r.D, 0, 0.7, r.y);
      h.both(r.a, null, (g, far) => {
        seatWall(g, st, () => -0.12, 0.26, 0.1, far);
        seatWall(g, st, (q) => q.width - 0.1, 0.26, 0.1, far);
      });
    }
    // Red paving carried on past the end of the bed.
    walk(1073, 1079, R, 0.3, 6, M.tiles, { y: 0.12, tactile: true });
    // Overhead signal ts-7f8ebbc914, moved past the spectators on the corner.
    for (const s of [1079, 1080, 1081, 1082]) {
      let o = 1.0;
      for (; o < 4; o += 0.2) { const q = h.out(s, R, o); if (h.offBranch(q[0], q[2]) > 0.6) break; }
      const p = h.seat(s, R, o);
      if (!free(p, 0.3)) continue;
      const f = toward(p, h.out(1049, R, -6)), inward = h.outDir(s, R);
      const dir = f.u[0] * inward[0] + f.u[2] * inward[2] > 0 ? -1 : 1;
      taken.push([p[0], p[2], 0.5]);
      h.both(s, f, (g, far) => mast(g, 6.5, dir, far));
      note('mast', s, R);
      break;
    }
  };

  // ---- s 1080–1200: Maxwell Road
  const maxwell = () => {
    if (divider) {
      const all = divider as Station[];
      h.both(span.s0, null, (g, far) => {
        // Surveyed signal ts-324cdbef91 with its keep-left sign at the nose of the divider.
        const q = all[3]!;
        g.f = toward(q.at(q.width / 2, 0), h.out(1050, R, -6)); signal(g, far, { below: 'keepleft' });
        // Drain channel along the middle of the divider.
        const st = all.filter((d) => d.d >= span.s0 + 5 && d.d < span.hedge);
        floor(g, toned(M.concrete, 0.55), st, (d) => d.width * 0.42, (d) => d.width * 0.62, 0.012, 0.6);
        if (!far) for (let i = 3; i < st.length - 1; i += 7) { const d = st[i]!; g.f = new Frame(d.at(d.width * 0.52, 0.02), h.fwd(d.d), d.out); grating(g, 0.7, 0.3, far); }
      });
    }

    // The divider runs on past the hedge, narrow enough to leave the spectators their ground.
    if (edged) {
      const top = toned(M.concrete, 1.9), y = span.y;
      for (const [a, b, w0, hedged] of [[1136, 1166, 1.1, true], [1178, 1200, 1.0, false]] as const) {
        const W = (s: number) => w0 * (0.5 + 0.5 * Math.min(1, (a === 1136 ? 9 : s - a) / 2, (b - s) / 2));
        const st = h.stations(a, b, R, 0.3, W, 0, 1.5, y);
        h.both(a, null, (g, far) => {
          slab(g, top, st, 0);
          edging(g, st, (q) => q.width - 0.14, 0.14, 0.02, far, a);
          if (!hedged) return;
          floor(g, M.mulch, h.stations(a, a + 14, R, 0.3, 0.9, 0, 1.5, y), 0.05, 0.9, 0.01);
          bed(g, h.stations(a + 0.2, a + 14, R, 0.4, 0.8, 0.6, far ? 2 : 0.8, y - 0.02), { kind: 'clip', far, seed: 81 });
        });
        if (hedged) fronts.push({ a, b: a + 14, side: R, o: 0.3, y, m: top, bed: true });
        fronts.push({ a, b, side: R, o: 0.3, y, m: top });
        h.laid.unshift({ s0: a, s1: b, side: R, o0: 0.3, o1: 0.3 + w0, y, bed: false });
      }
    }

    // Red-tiled footway under the church gallery, behind a striped kerb.
    const wallAt = (s: number) => { let e = 4; for (; e < 13; e += 0.3) { const p = h.out(s, R, e); if (h.solid(p[0], p[2], 0.1)) break; } return e; };
    const prof = new Map<number, number>();
    for (let s = 1096; s <= 1150; s++) prof.set(s, wallAt(s));
    const W = (s: number) => { const i = Math.round(Math.min(1150, Math.max(1096, s))); return Math.min(prof.get(i)!, prof.get(i - 1) ?? 99, prof.get(i + 1) ?? 99); };
    const K = (s: number) => Math.max(3.6, Math.min(W(s) - 3.4, 6.5));
    const red = surf('tiles', { rough: 0.8, tint: [2.0, 1.5, 1.35] });
    const fw = path(1097, 1150, R, K, (s) => Math.min(4, W(s) - K(s) + 0.3), 0.24, 1);
    h.both(1100, null, (g, far) => { slab(g, red, fw, 0); edging(g, fw, () => -0.02, 0.16, 0.02, far, 55, M.render, true); });
    h.unplant(h.strip(1097, 1150, R, 3.6, 9));
    const sp = h.out(1134, R, K(1134) + 0.5, 0.24);
    h.both(1134, toward(sp, h.out(1110, R, -4)), (g, far) => sign(g, 'nowalk1', far));

    // Surveyed bicycle racks in bays of the rear beds before the food centre.
    BAYS.forEach(([a, b], i) => {
      const c = (a + b) / 2, r = runAt(c, L, true);
      if (!r) { note('!bikes', c, L); return; }
      h.both(c, null, (g) => floor(g, F.concrete, h.stations(a - 0.3, b + 0.3, L, r.o, r.D, 0, 1, r.y), 0.15, (q) => q.width - 0.15, 0.06));
      const p = h.out(c, L, r.o + 1.3, r.y + 0.06);
      taken.push([p[0], p[2], 2.5]);
      h.both(c, facing(p, c, L, 0.15), (g, far) => bikeRack(g, Math.floor((b - a) / 0.9), 40 + i, far));
      note('bikes', c, L);
    });
    // Blue information board beside the weight limit sign.
    put('info', 1125, L, 1.1, infoBoard, { eye: 25, reach: 1 });

    // Corner of Kadayanallur Street: railing rl-8b5e2b274e, crossing beacons and a bin.
    across(1166.6, L, 1.0, 6.2, h.seat(1166, L, 2)[1] - h.out(1166, L, 2)[1]);
    post('beacon', 1166, L, 1.2, undefined, 1);
    put('bin', 1158, L, 1.6, wheelie, { r: 0.4, turn: 0.3, reach: 2 });
    post('beacon', 1178, L, 3.2, undefined, 1);

    // Pedestrian signal ts-c2f0c95d19 at the crossing before the food centre.
    light(1095, L, 1.1, { only: true }, 1, 22);

    // Staked young trees in the beds, clear of the direction sign.
    tree(1099, L, 3.0, 'young-street-tree', 6.8, true, 0.55, 3.5);
    tree(1113, L, 2.8, 'young-street-tree', 6.6, true, 0.58, 3.5);
    tree(1137, L, 3.0, 'young-street-tree', 6.2, true, 0.5, 3.5);
    tree(1104, L, 3.2, 'young-street-tree', 6.0, true, 0.5, 3.5);
    tree(1122, L, 8.6, 'young-street-tree', 7.5, false, 0.55);
    tree(1096, L, 8.2, 'young-street-tree', 8.5, false, 0.55);
    tree(1112, L, 8.6, 'young-street-tree', 8.0, false, 0.55);
    tree(1148, L, 8.4, 'young-street-tree', 7.5, false, 0.55);
    tree(1185, R, 5.3, 'bucida', 7.5, false, 0.65);
    tree(1195, R, 5.3, 'bucida', 8, false, 0.65);
    if (full) tree(1136, L, 8.6, 'young-street-tree', 7.5, false, 0.55);
  };

  // ---- s 2175–2300: Cross Street
  const cross = () => {
    // Before the junction.
    put('cab', 2198, L, 6.5, (g, far) => cabinet(g, 'cab1', 1.0, 1.2, 0.55, far), { r: 0.7, turn: 0.6 });
    bollards(2196, 2199.5, R, 1.0);
    post('name', 2186, R, 1.4, 'n_robin');

    // Corner of Cross Street and Robinson Road: round grey bollards on dark paving, a tactile strip and a beacon.
    const dark = toned(M.paving, 1.0);
    const y = walk(2217, 2228, R, 0.3, 5, dark, { y: 0.2, tactile: true });
    bollards(2218, 2227.5, R, 0.85);
    bollards(2231, 2233.5, R, 0.8, 1.25);
    put('beacon', 2224.5, R, 3.2, (g, far) => sign(g, 'beacon', far), { reach: 2 });
    h.both(2220, null, (g, far) => bed(g, h.stations(2221, 2224, R, 3.9, 1.3, 0.6, far ? 1.5 : 0.6, y), { kind: 'bloom', far, seed: 21 }));

    walk(2219, 2225, L, 0.3, 2.6, dark, { y: 0.2, tactile: true });
    bollards(2220, 2226.5, L, 0.8);
    // Pedestrian signal ts-e2f193162b at the corner before City House.
    light(2230, L, 1.3, { only: true }, 1, 14);

    // Drain gratings at the kerb and the surveyed no-crossing signs.
    for (const s of [2242, 2261, 2278]) grate(s, R, 0.72);
    for (const s of [2234, 2255]) grate(s, L, 0.72);
    post('nowalk', 2252, R, 1.2);
    post('nowalk', 2259, L, 1.1);

    // Fill gaps in the rows of sterculia.
    tree(2246, R, 2.8, 'sterculia', 10.5, false, 0.65);
  };

  const sweep = () => {
    // No-entry sign sg-4b37093f7a at the end of Banda Street.
    post('noentry2', 961, L, 1.0, undefined, 3);
    light(1042, L, 2.2, { walk: true }, 2);
    tree(1022, L, 1.8, 'young-street-tree', 6.5);
    if (full) tree(1008, L, 1.8, 'young-street-tree', 6.5);
  };

  return {
    verges,
    low,
    edged,
    open,
    covered: (p: V) => covered(p),
    walk: (a: number, b: number, side: number, o: number, y: number, m: Surf) => { fronts.push({ a, b, side, o, y, m }); },
    gap: (s: number, side: number, o: number) => side === L && o > 5 && BAYS.some(([a, b]) => s > a - 0.4 && s < b + 0.4),
    island: dressIsland,
    dividerSpan: span,
    divider: (st: Station[]) => { divider = st; },
    run: (v: Verge, a: number, b: number, o: number, y: number, D: (s: number) => number) => {
      runs.push({ v, a, b, o, y, D });
      if (o < 0.4) fronts.push({ a, b, side: v.side, o, y, m: GROUND[v.ground] ?? M.mulch, bed: true });
    },
    build(base: PlantSpec[]) {
      sweep(); junction(); maxwell(); cross(); boundary();
      base.push(...trees);
      (window as unknown as Record<string, unknown>).__roadsMaxwell = { variant: full ? 'full' : 'fit', island: island?.length ?? 0, trees: trees.length, placed: log.join(' ') };
    },
  };
}
