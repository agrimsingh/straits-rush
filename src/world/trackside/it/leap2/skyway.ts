// The climb to the skyway: an entry portal, the structure that carries the deck and the lamps along it.
import * as THREE from 'three';
import type { Track } from '../../../../sim/track';
import { SHAPES, envelopeR, trunkR } from '../../../landmarks/supertrees/shape';
import { ORIGIN, SITES } from '../../../landmarks/supertrees/sites';
import type { Ctx } from '../../ctx';
import { Frame, UP, add, lerp, lerp3, norm, sub, type Mat, type V3 } from '../../geo';
import type { TracksideCut } from '../../types';
import { unit } from '../leap/edges';
import type { B, Look } from '../leap/kit';
import type { Variant } from './flag';
import { Route, WARM, X, bent, boxOf, cable, round, type Plan, type Surround, type Works } from './kit';

const box = (pts: V3[], pad: number, down = pad, up = pad) => boxOf(THREE, pts, pad, down, up);
const OCHRE = 0xc8902c, PLUM = 0x5e4652, LILAC = 0xc8b8f0;

function look(v: Variant): Look {
  return v === 'rig' ? {
    v: 'rig', clad: false, main: X.paint(PLUM), second: X.paint(0x8c8a90), alu: X.steel(0x9a9ca0, 0.25, 0.45), iron: X.paint(0x2c2c30, 0.6), galv: X.steel(0x8e9094, 0.25, 0.5),
    accent: PLUM, accent2: OCHRE, dark: 0x24262a, pale: 0xb0aca4, blockA: 0x8a8884, blockB: OCHRE, deck: X.grate(0x6a6c70), lit: 0.6,
  } : {
    v: 'rig', clad: false, main: X.paint(0x3a3c40), second: X.beam(0x8a6a4c), alu: X.steel(0x9a9ca0, 0.25, 0.45), iron: X.paint(0x2a2b2e, 0.6), galv: X.steel(0x8e9094, 0.25, 0.5),
    accent: 0x6a4a34, accent2: OCHRE, dark: 0x24262a, pale: 0xb0aca4, blockA: 0x8a8884, blockB: OCHRE, deck: X.wood(0x7a6048), lit: 0.6,
  };
}

/** True where a point sits inside a supertree or its collar. */
function inTree(p: V3, pad = 1) {
  for (const t of SITES) {
    const d = Math.hypot(p[0] - t.x - ORIGIN[0], p[2] - t.z - ORIGIN[2]);
    if (d > 30) continue;
    const s = SHAPES[t.h], y = p[1] - ORIGIN[1];
    if (y > s.h + pad) continue;
    const r = Math.max(envelopeR(s, y), t.h === 42 && Math.abs(y - 22) < 3 ? 8 : trunkR(s, y) + 0.8);
    if (d < r + pad) return true;
  }
  return false;
}

export function skywayPlan(t: Track, K: Ctx, env: Surround): Plan | null {
  const pi = K.paths.find((p) => p?.p.id === 'skyway'), rail = t.data.rails.find((r) => r.name === 'skyway-grind');
  if (!pi || !rail) return null;
  const R = new Route(t, K, pi, env), foot = pi.p.anchors.lift0 ?? 67, end = rail.s0;
  const hoops = [0, 1, 2, 3, 4].map((i) => foot + 6 + i * 14);

  const own: Plan['own'] = [];
  hoops.forEach((s, i) => {
    const spread = (i === 0 ? 1.1 : 0.45) + 0.45, hw = t.sampleAt(pi.p.index, s).halfWidth;
    own.push({ name: 'supertree-solid', cut: { layers: [], box: box([R.p(s)], hw + 3, 3, 10), hit: (x, y, z) => {
      const l = R.loc(x, y, z, s);
      if (Math.abs(l.s - s) > spread || Math.abs(l.d) > hw + 1.6) return false;
      // The balustrade stays.
      return l.h > 1.4 || l.h < -0.4;
    } } });
  });
  // The two posts at the mouth of the rail.
  const posts = [1, -1].map((sg) => R.p(end, sg * 2.3));
  own.push({ name: 'supertree-solid', cut: { layers: [], box: box(posts, 1, 1, 4), hit: (x, y, z) => posts.some((p) => Math.hypot(x - p[0], z - p[2]) < 0.3 && y > p[1] + 0.25 && y < p[1] + 2.8) } });
  // Columns and crossheads under the deck.
  const u0 = foot + 25, u1 = end - 12;
  const cuts: TracksideCut[] = [{ layers: ['solid', 'detail'], box: box(R.along(u0, u1), 6, 30, 0), hit: (x, y, z) => {
    const l = R.loc(x, y, z, (u0 + u1) / 2);
    return l.s > u0 && l.s < u1 && l.e < 0.6 && l.h < -1.25;
  } }];

  return {
    cuts, own, look, tint: [1.0, 0.92, 0.84], gain: 1.0, reach: [90, 420],
    build(w) {
      w.fill = 0.1;
      const drop = (p: V3) => Math.max(0, p[1] - env.ground(p[0], p[2]));
      const down = (p: V3, h = 0): V3 => [p[0], env.ground(p[0], p[2]) + h, p[2]];
      const key = (s: number) => Math.floor(s / 30);

      // ---- Wayfinding before the fork and at the mouth.
      {
        const M = new Route(t, K, K.paths[0]!, env), s = (pi.p.branch?.splitS ?? 463) - 8;
        for (const [f, i] of [[M.beside(s, -1, 1.6, 1.2), 0], [R.beside(foot - 7, -1, 2.0, 1.25), 1]] as const) {
          const g = Frame.at(down(f.o), Math.atan2(f.z[0], f.z[2]));
          w.reserve(g, -0.8, -0.6, 0.8, 0.8);
          w.draw(key(foot - 20 + i * 10), 5 + i, (b) => totem(b, g, w));
          w.lamp(g.p(0, 3.4, 1.5), 6, 0.5);
        }
      }

      // ---- Entry portal.
      const g0 = hoops[0]!, gf = R.across(g0), gx = R.hw(g0) + 1.3;
      for (const sg of [-1, 1]) w.reserve(gf.child(sg * gx, 0, 0), -1, -1.5, 1, 1.5, true);
      w.draw(key(g0), 10, (b) => (w.open ? steelPortal(w, b, gf, gx) : timberPortal(w, b, gf, gx)));
      w.lamp(gf.p(0, 5.5, 4), 14, 0.7); w.lamp(gf.p(0, 5.5, -3), 12, 0.5);

      // ---- Edge girders and the structure below.
      const s0 = foot + 14, s1 = end - 8;
      for (let a = s0; a < s1 - 1; a += 24) {
        const c = Math.min(s1, a + 24);
        w.draw(key(a), 100 + a, (b) => {
          for (const side of [1, -1]) {
            const l = R.edge(a, c, side, 0, b.fine ? 3 : 6);
            unit(b, l, 0, l.length, [[0.36, -0.3], [0.5, -0.3], [0.5, -1.3], [0.1, -1.3]], w.open ? b.k.main : b.k.main, [1, 1, 0.7, 0.5], 0, false);
            // Stiffeners.
            if (b.fine) for (let d = 1.5; d < l.length; d += 3) b.bar(l.at(d, 0.53, -1.3), l.at(d, 0.53, -0.3), 0.06, 0.08, b.k.iron);
            if (!w.open) unit(b, l, 0, l.length, [[0.52, -0.45], [0.54, -0.45], [0.54, -1.15], [0.52, -1.15]], X.slats(0x7a5c44, 0.14), [1, 1, 0.8, 0.6], 0, false);
          }
        });
        for (const side of [1, -1]) w.lamp(R.out(a + 12, side, 4, -3), 16, 0.35);
      }
      const pitch = w.open ? 16 : 12;
      let prev: V3[] | null = null;
      for (let s = u0 + 6, i = 0; s < u1; s += pitch, i++) {
        const f = R.across(s), hw = R.hw(s), d = drop(f.o), before = prev;
        const row = [f.p(-hw * 0.6, -1.6, 0), f.p(hw * 0.6, -1.6, 0), down(f.p(-hw * 0.6 - (w.open ? d * 0.12 : 0.6), 0, 0)), down(f.p(hw * 0.6 + (w.open ? d * 0.12 : 0.6), 0, 0))];
        if (row.some((p) => inTree(p))) { prev = null; continue; }
        prev = row;
        w.draw(key(s), 200 + i, (b) => (w.open ? trestle(b, f, hw, row, before) : treePier(b, f, hw, d)));
        w.lamp(f.p(0, -d * 0.5, 5), 14, 0.3);
      }
      if (w.open) for (let a = u0 + 6; a < u1 - pitch + 1; a += pitch) w.draw(key(a), 300 + a, (b) => {
        for (const k of [-0.6, 0.6]) b.lattice(R.p(a, k * R.hw(a), -2.1), R.p(a + pitch, k * R.hw(a + pitch), -2.1), 1.4, b.k.main, UP, 0.09, b.k.second);
      });

      // ---- Superstructure up the climb.
      if (w.open) {
        // Cable-stayed portals at the lower and middle climb, each a pair of leaning pylons tied overhead.
        const masts: [number, number][] = [[hoops[1]! + 4, 10], [hoops[2]! + 12, 10.5], [hoops[4]! + 2, 11]];
        masts.forEach(([s, H], i) => {
          const f = R.across(s), x = R.hw(s) + 1.2, d = drop(f.o);
          w.draw(key(s), 400 + i, (b) => stayed(w, b, R, f, s, x, H, d, foot + 10, end - 30));
          w.lamp(f.p(0, 6, 4), 16, 0.6); w.lamp(f.p(0, H - 2, 5), 14, 0.35); w.lamp(f.p(0, 6, -4), 14, 0.45);
        });
      } else {
        // Glulam ribs with purlins over the lower climb.
        const c0 = hoops[1]! - 8, c1 = hoops[4]! + 6;
        for (let a = c0, i = 0; a < c1 - 1; a += 14, i++) {
          const c = Math.min(c1, a + 14);
          w.draw(key(a), 500 + i, (b) => ribs(w, b, R, a, c, c + 1 >= c1));
          w.lamp(R.p(a + 7, 0, 5), 14, 0.7);
        }
        // A shorter run of ribs further up, kept on the left.
        const h0 = c1 + 10;
        w.draw(key(h0), 550, (b) => halfRibs(w, b, R, h0, h0 + 20, true));
        w.lamp(R.out(h0 + 10, 1, -2, 4.5), 14, 0.6);
      }

      // ---- Low approach kerbs with bollard lights before the portal.
      for (const side of [1, -1]) {
        let a = foot - 20;
        while (a < foot - 6 && !R.walled(a, side)) a += 1;
        const l = R.edge(a + 1, foot - 5, side, 0.1, 2);
        w.draw(key(a), 600 + side, (b) => {
          unit(b, l, 0, l.length, [[0, -0.2], [0, 0.4], [0.06, 0.46], [0.5, 0.46], [0.5, -0.2]], X.concrete(0x77746e, 2), [0.6, 1, 1, 1, 0.6]);
          unit(b, l, 0, l.length, [[-0.02, 0.46], [-0.02, 0.52], [0.52, 0.52], [0.52, 0.46]], X.beam(0x7a5c44), [0.8, 1, 1, 0.8]);
          unit(b, l, 0.1, l.length - 0.1, [[-0.01, 0.36], [-0.01, 0.4]], X.lamp(WARM, 0.9), [1, 1], 0, false);
          for (let d = 1; d < l.length; d += 4) {
            b.g.tube(l.at(d, 0.25, 0.5), l.at(d, 0.25, 1.0), 0.08, 0.08, b.k.iron, 8, true);
            b.g.tube(l.at(d, 0.25, 0.86), l.at(d, 0.25, 0.94), 0.085, 0.085, X.lamp(WARM, 1.3), 8);
          }
        });
        w.lamp(R.out(a + 6, side, -1, 1.5), 8, 0.4);
      }

      // ---- Gate onto the rail.
      {
        const f = R.across(end - 1), x = R.hw(end - 1) + 1.0;
        w.draw(key(end), 700, (b) => railGate(w, b, f, x));
        w.lamp(f.p(0, 4.5, 3), 10, 0.7);
      }
    },
  };
}

function totem(b: B, f: Frame, w: Works) {
  b.box(f, 0, 0.1, 0, 1.3, 0.5, 0.5, X.concrete(0x6e6c68), 0.03);
  b.box(f, 0, 1.55, 0, 1.15, 2.5, 0.24, b.k.iron, 0.02, true);
  b.print(f, 0, 1.6, 0.135, 1.0, 2.25, w.signs.totem, 0.05, 0.4);
  b.box(f, 0, 2.83, 0, 1.2, 0.06, 0.3, X.paint(OCHRE), 0, true);
}

function steelPortal(w: Works, b: B, f: Frame, x: number) {
  const k = b.k, H = 7.4;
  for (const z of [-0.7, 0.7]) {
    const path = round(f, [[-x, -0.5], [-x - 0.5, 4.5], [-x + 1.6, H], [x - 1.6, H], [x + 0.5, 4.5], [x, -0.5]], 1.8, z, b.fine ? 5 : 2);
    b.g.sweepTube(path, 0.16, k.main, b.fine ? 8 : 5);
  }
  const outer = round(f, [[-x - 0.5, -0.5], [-x - 1.2, 4.7], [-x + 1.3, H + 0.8], [x - 1.3, H + 0.8], [x + 1.2, 4.7], [x + 0.5, -0.5]], 2.2, 0, b.fine ? 5 : 2);
  const inner = round(f, [[-x, -0.5], [-x - 0.5, 4.5], [-x + 1.6, H], [x - 1.6, H], [x + 0.5, 4.5], [x, -0.5]], 1.8, 0, b.fine ? 5 : 2);
  b.g.sweepTube(outer, 0.12, k.main, b.fine ? 6 : 4);
  for (let i = 0; i < inner.length - 1; i++) {
    const n = Math.max(1, Math.round(Math.hypot(...sub(inner[i + 1]!, inner[i]!)) / 1.3));
    for (let j = 0; j < n; j++) for (const z of [-0.7, 0.7]) {
      const a = add(lerp3(inner[i]!, inner[i + 1]!, j / n), f.z, z), c = lerp3(outer[i]!, outer[i + 1]!, (j + 1) / n);
      b.t(a, c, 0.04, k.second, 3);
      if (b.fine) b.t(a, lerp3(outer[i]!, outer[i + 1]!, j / n), 0.035, k.second, 3);
    }
  }
  b.g.sweepTube(inner.slice(1, -1).map((p) => add(p, f.z, 0.7)).map((p) => add(p, norm(sub(f.p(0, 3, 0.7), p)), 0.18)), 0.035, X.lamp(LILAC, 1.1), 4);
  for (const sg of [-1, 1]) {
    b.box(f, sg * (x + 0.25), 0.1, 0, 1.3, 1.0, 2.2, X.concrete(0x6a6864, 1.1), 0.05);
    for (const z of [-0.7, 0.7]) b.g.tube(f.p(sg * (x + 0.1), 0.6, z), f.p(sg * (x + 0.16), 1.1, z), 0.24, 0.2, k.iron, 8, true);
  }
  // Sign hung under the crown.
  b.box(f, 0, H - 0.75, 0, 5.6, 1.05, 0.2, k.iron, 0, true);
  b.print(f, 0, H - 0.75, 0.115, 5.4, 0.9, b.art.launch, 0.05, 0.4);
  b.print(f.child(0, 0, 0, Math.PI), 0, H - 0.75, 0.115, 5.4, 0.9, b.art.launch, 0.05, 0.4);
  for (const d of [-2, 2]) b.t(f.p(d, H - 0.3, 0), f.p(d, H + 0.8, 0), 0.04, k.iron, 4);
  b.quad(f.p(-2, H - 1.29, -0.06), f.p(2, H - 1.29, -0.06), f.p(2, H - 1.29, 0.06), f.p(-2, H - 1.29, 0.06), [0, -1, 0], X.lamp(LILAC, 1.5));
  if (b.fine) w.halo(f.p(0, H - 1.5, 0), LILAC, 1.6, 0.2);
}

function timberPortal(w: Works, b: B, f: Frame, x: number) {
  const k = b.k, seg = b.fine ? 16 : 8;
  const arch = (z: number, e: number): V3[] => [f.p(-x - e, -0.5, z), ...Array.from({ length: seg + 1 }, (_, i) => {
    const a = (i / seg) * Math.PI, c = Math.cos(a);
    return f.p(-(x + e) * Math.sign(c) * Math.pow(Math.abs(c), 0.8), 2.2 + (5.2 + e) * Math.pow(Math.sin(a), 0.8), z);
  }), f.p(x + e, -0.5, z)];
  for (const z of [-0.9, 0, 0.9]) glulam(b, arch(z, 0), f.z, k.second, 0.55);
  const A = arch(-1.5, 0.4), C = arch(1.5, 0.4);
  for (let i = 2; i < A.length - 2; i += b.fine ? 1 : 2) b.bar(A[i]!, C[i]!, 0.1, 0.22, X.beam(0x6e5440));
  for (const sg of [-1, 1]) {
    b.box(f, sg * x, 0.3, 0, 1.2, 1.4, 2.8, X.concrete(0x7c7a76, 1.4), 0.04);
    b.box(f, sg * x, 1.2, 0, 0.5, 0.5, 2.3, k.main, 0, true);
  }
  b.box(f, 0, 6.35, 1.1, 5.0, 0.95, 0.14, k.iron, 0, true);
  b.print(f, 0, 6.35, 1.18, 4.8, 0.8, b.art.launch, 0.05, 0.4);
  for (const d of [-1.8, 1.8]) b.t(f.p(d, 6.8, 1.05), f.p(d, 7.2, 0.9), 0.04, k.iron, 4);
  downlight(w, b, f.child(0, 7.0, -0.4), 2.4, WARM);
}

/** Splayed steel trestle. */
function trestle(b: B, f: Frame, hw: number, row: V3[], prev: V3[] | null) {
  const k = b.k, h = row[0]![1] - row[2]![1];
  b.girder(f.p(-hw, -1.5, 0), f.p(hw, -1.5, 0), 0.4, 0.5, k.main);
  for (const i of [0, 1]) {
    b.g.tube(row[i + 2]!, row[i]!, 0.26, 0.24, k.main, b.fine ? 8 : 5);
    b.g.tube(row[i + 2]!, add(row[i + 2]!, UP, 0.7), 0.55, 0.5, X.concrete(0x7c7a76), b.fine ? 8 : 5, true);
  }
  const n = Math.max(1, Math.round(h / 5));
  for (let j = 0; j < n; j++) {
    const u0 = (j + 0.1) / n, u1 = (j + 1) / n;
    const a = lerp3(row[2]!, row[0]!, u0), c = lerp3(row[3]!, row[1]!, u0), d = lerp3(row[2]!, row[0]!, u1), e = lerp3(row[3]!, row[1]!, u1);
    b.t(a, e, 0.08, k.second, 4); b.t(c, d, 0.08, k.second, 4);
    if (j) b.t(a, c, 0.1, k.main, 4);
    if (prev && j === n - 1) for (const i of [0, 1]) b.t(lerp3(prev[i + 2]!, prev[i]!, u0), lerp3(row[i + 2]!, row[i]!, u1), 0.08, k.second, 4);
  }
}

/** Single column branching under the deck, after the supertrees. */
function treePier(b: B, f: Frame, hw: number, d: number) {
  const k = b.k, neck = -Math.min(6, d * 0.45);
  b.g.tube(f.p(0, -d - 0.3, 0), f.p(0, neck, 0), 0.5, 0.38, k.main, b.fine ? 10 : 6, true);
  b.g.tube(f.p(0, -d - 0.3, 0), f.p(0, -d + 0.6, 0), 0.9, 0.8, X.concrete(0x7c7a76), b.fine ? 10 : 6, true);
  b.g.tube(f.p(0, neck - 0.4, 0), f.p(0, neck + 0.1, 0), 0.5, 0.5, k.iron, 8, true);
  const n = b.fine ? 8 : 4;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2, tx = Math.cos(a) * (hw - 0.3), tz = Math.sin(a) * 4;
    const pts: V3[] = [];
    for (let j = 0; j <= 4; j++) { const u = j / 4, r = u * u; pts.push(f.p(tx * (0.1 + 0.9 * r), lerp(neck, -1.2, Math.sqrt(u) * 0.4 + u * 0.6), tz * (0.1 + 0.9 * r))); }
    b.g.sweepTube(pts, 0.12, X.paint(PLUM), b.fine ? 6 : 4);
  }
  b.girder(f.p(-hw, -1.35, 0), f.p(hw, -1.35, 0), 0.3, 0.4, k.main);
}

/** Pair of leaning pylons tied over the deck, with fans of stays. */
function stayed(w: Works, b: B, R: Route, f: Frame, s: number, x: number, H: number, d: number, lo: number, hi: number) {
  const k = b.k, tie = 7.2;
  const at = (sg: number, h: number) => f.p(sg * (x + (h / H) * 1.4), h, 0);
  for (const sg of [-1, 1]) {
    b.g.tube(f.p(sg * x, -d - 0.3, 0), at(sg, -1), 0.36, 0.34, k.main, b.fine ? 10 : 6);
    b.g.tube(at(sg, -1), at(sg, H), 0.34, 0.16, k.main, b.fine ? 10 : 6, true);
    b.g.tube(f.p(sg * x, -d - 0.3, 0), f.p(sg * x, -d + 0.8, 0), 0.7, 0.6, X.concrete(0x7c7a76), b.fine ? 10 : 6, true);
    b.g.tube(at(sg, H), at(sg, H + 0.4), 0.17, 0.1, X.lamp(WARM, 1.3), 6, true);
    b.g.tube(at(sg, tie - 0.5), at(sg, tie + 0.5), 0.36, 0.35, k.iron, 8, true);
    for (const dir of [-1, 1]) for (let j = 0; j < 3; j++) {
      const q = s + dir * (4 + j * 3.2);
      if (q < lo || q > hi) continue;
      stay(b, R, q, -sg, at(sg, lerp(tie + 1, H - 0.4, j / 2)));
    }
  }
  b.girder(f.p(-x, -1.6, 0), f.p(x, -1.6, 0), 0.45, 0.7, k.main);
  bent(b, [at(-1, tie), at(1, tie)], f.z, 0.6, k.main, 0.06, k.second);
  for (const sg of [-1, 1]) b.t(at(sg, tie - 1.8), f.p(sg * (x - 1.2), tie - 0.3, 0), 0.07, k.main, 5);
  downlight(w, b, f.child(0, tie - 0.45, 0), 3.2, LILAC);
}

function downlight(w: Works, b: B, f: Frame, len: number, col: number) {
  b.box(f, 0, 0, 0, len, 0.12, 0.3, b.k.iron, 0, true);
  b.quad(f.p(-len / 2 + 0.1, -0.07, -0.1), f.p(len / 2 - 0.1, -0.07, -0.1), f.p(len / 2 - 0.1, -0.07, 0.1), f.p(-len / 2 + 0.1, -0.07, 0.1), [0, -1, 0], X.lamp(col, 1.5));
  if (b.fine) w.halo(f.p(0, -0.3, 0), col, 1.2, 0.2);
}

function stay(b: B, R: Route, q: number, side: number, a: V3) {
  const k = b.k, c = R.out(q, side, 0.95, -0.5);
  cable(b, a, c, b.fine ? 0.03 : 0.05, k.second);
  b.bar(R.out(q, side, 0.3, -0.6), R.out(q, side, 1.05, -0.6), 0.18, 0.22, k.iron);
  if (b.fine) b.g.tube(c, lerp3(c, a, 0.07), 0.08, 0.08, k.iron, 5);
}

/** Cross-section of a rib: [across share, height]. */
const ribAt = (R: Route, s: number, u: number, lift = 0): V3 => {
  const a = u * Math.PI, hw = R.hw(s) + 0.9;
  const c = Math.cos(a), sn = Math.sin(a);
  return R.p(s, (hw + lift) * Math.sign(c) * Math.pow(Math.abs(c), 0.8), 2.2 + (5.0 + lift) * Math.pow(sn, 0.8));
};

function glulam(b: B, pts: V3[], along: V3, m: Mat, depth = 0.45) {
  for (let i = 0; i < pts.length - 1; i++) {
    const ext = norm(sub(pts[i + 1]!, pts[i]!));
    b.bar(add(pts[i]!, ext, -0.04), add(pts[i + 1]!, ext, 0.04), 0.22, depth, m, along);
  }
}

function ribs(w: Works, b: B, R: Route, a: number, c: number, last: boolean) {
  const k = b.k, L = c - a, n = Math.max(1, Math.round(L / 4.7)), seg = b.fine ? 14 : 8;
  const rib = (s: number, lift = 0) => {
    const hw = R.hw(s) + 0.9 + lift;
    return [R.p(s, hw, -1.2), ...Array.from({ length: seg + 1 }, (_, i) => ribAt(R, s, i / seg, lift)), R.p(s, -hw, -1.2)];
  };
  for (let i = 0; i < n + (last ? 1 : 0); i++) {
    const s = a + (L * i) / n, f = R.across(s);
    glulam(b, rib(s), f.z, k.second);
    for (const sg of [-1, 1]) b.box(f, sg * (R.hw(s) + 0.9), -0.6, 0, 0.4, 1.6, 0.4, k.main, 0, true);
    if (i % 2 === 0) downlight(w, b, f.child(0, 6.85, 0), 2.2, WARM);
  }
  // Purlins along the ribs, open at the crown.
  for (const u of [0.12, 0.2, 0.28, 0.36, 0.64, 0.72, 0.8, 0.88]) for (let i = 0; i < n; i++) {
    const p = ribAt(R, a + (L * i) / n, u, 0.32), q = ribAt(R, a + (L * (i + 1)) / n, u, 0.32);
    b.bar(p, q, 0.1, 0.22, X.beam(0x6e5440));
  }
  for (let i = 0; i < n; i++) for (const [u, v] of [[0.12, 0.36], [0.64, 0.88]] as const) {
    const s0 = a + (L * i) / n, s1 = s0 + L / n;
    b.g.tube(ribAt(R, s0, i % 2 ? u : v, 0.25), ribAt(R, s1, i % 2 ? v : u, 0.25), 0.02, 0.02, k.iron, 3);
  }
}

function halfRibs(w: Works, b: B, R: Route, a: number, c: number, last: boolean) {
  const k = b.k, L = c - a, n = 5, seg = b.fine ? 8 : 5, U = 0.36;
  for (let i = 0; i < n + (last ? 1 : 0); i++) {
    const s = a + (L * i) / n, f = R.across(s), hw = R.hw(s) + 0.9;
    const pts = [R.p(s, hw, -1.2), ...Array.from({ length: seg + 1 }, (_, j) => ribAt(R, s, (j / seg) * U))];
    glulam(b, pts, f.z, k.second, 0.4);
    b.box(f, -(hw), -0.6, 0, 0.4, 1.6, 0.4, k.main, 0, true);
    b.t(R.p(s, hw + 1.4, -1.4), ribAt(R, s, 0.1), 0.05, k.iron, 4);
    b.bar(R.p(s, hw - 0.5, -1.4), R.p(s, hw + 1.5, -1.4), 0.2, 0.3, k.main);
    if (i % 2 === 0) downlight(w, b, Frame.at(add(ribAt(R, s, 0.3), UP, -0.35), R.heading(s)), 1.6, WARM);
  }
  for (const u of [0.14, 0.2, 0.26, 0.32]) for (let i = 0; i < n; i++) b.bar(ribAt(R, a + (L * i) / n, u, 0.3), ribAt(R, a + (L * (i + 1)) / n, u, 0.3), 0.1, 0.22, X.beam(0x6e5440));
}

/** Two slim pylons mark the mouth of the rail and leave the view between them open. */
function railGate(w: Works, b: B, f: Frame, x: number) {
  const k = b.k, H = 4.2;
  for (const sg of [-1, 1]) {
    const g = f.child(sg * x, 0, 0);
    b.box(g, 0, -0.7, 0, 0.7, 1.0, 0.9, k.main, 0.04, true);
    if (w.open) b.truss(g.p(0, -0.2, 0), g.p(0, H, 0), 0.4, k.main, g.z);
    else for (const z of [-0.2, 0.2]) b.bar(g.p(0, -0.2, z), g.p(0, H, z), 0.22, 0.3, k.second, g.z, true);
    b.box(g, 0, 2.7, 0.32, 0.8, 1.7, 0.1, k.iron, 0, true);
    b.print(g, 0, 2.7, 0.38, 0.7, 1.575, w.signs.totem, 0.05, 0.4);
    b.box(g, 0, H + 0.1, 0, 0.55, 0.2, 0.7, k.iron, 0, true);
    b.box(g, 0, H + 0.3, 0, 0.3, 0.2, 0.3, X.lamp(LILAC, 1.4), 0, true);
    if (b.fine) w.halo(g.p(0, H + 0.3, 0), LILAC, 1.0, 0.3);
  }
}
