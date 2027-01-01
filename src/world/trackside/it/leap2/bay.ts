// The night launch off the causeway: towers beside the lip, gates standing on moored barges along the glide
// and marker pontoons at the splashdown.
import * as THREE from 'three';
import type { Track } from '../../../../sim/track';
import { Ctx } from '../../ctx';
import { Frame, UP, add, dot, len, lerp, mul, norm, sub, v3, type Mat, type V3 } from '../../geo';
import type { TracksideCut } from '../../types';
import { blocks, fence, wall } from '../leap/edges';
import type { B, Look } from '../leap/kit';
import type { Variant } from './flag';
import { AMBER, COOL, Route, X, bent, boxOf, cable, floods, mast4, platform, type Plan, type Surround, type Works } from './kit';

const WATER = 1;
const SHIFT = [3, 2];
const box = (pts: V3[], pad: number, down = pad, up = pad) => boxOf(THREE, pts, pad, down, up);

function look(v: Variant): Look {
  return v === 'rig' ? {
    v: 'rig', clad: false, main: X.paint(0x8e9296), second: X.paint(0x9a3a30), alu: X.steel(0xa8acb0, 0.25, 0.45), iron: X.paint(0x34373b, 0.6), galv: X.steel(0x9a9ea2, 0.25, 0.5),
    accent: 0x8e2a26, accent2: 0xc8922a, dark: 0x26292d, pale: 0xb8b6ae, blockA: 0x9a9a96, blockB: 0x8e302a, deck: X.grate(0x707478), lit: 0.7,
  } : {
    v: 'rig', clad: false, main: X.paint(0x9c2e28), second: X.paint(0xb4b4ae), alu: X.steel(0xa8acb0, 0.25, 0.45), iron: X.paint(0x303338, 0.6), galv: X.steel(0x9a9ea2, 0.25, 0.5),
    accent: 0x9c2e28, accent2: 0xc8922a, dark: 0x24272c, pale: 0xb8b6ae, blockA: 0x9a9a96, blockB: 0x8e302a, deck: X.ply(0x6a5a48), lit: 0.7,
  };
}

export function bayPlan(t: Track, K: Ctx, env: Surround): Plan | null {
  const gl = t.data.glides[0];
  if (!gl) return null;
  const R = new Route(t, K, K.paths[gl.path]!, env);
  const lip = gl.s0, ramp = t.data.ramps.find((r) => r.glide && r.path === gl.path);
  const r0 = ramp ? ramp.s - ramp.length : lip - 9;
  const cuts: TracksideCut[] = [];

  // The route's own launch towers and their glows.
  const ts = (t.data.paths[0]!.anchors['launch'] ?? lip) - 4, tq = R.q(ts);
  const old = [1, -1].map((side) => Ctx.pt(tq, side * (Ctx.edge(tq, side) + 2.2)));
  cuts.push({ layers: ['solid', 'detail', 'fx'], box: box(old, 7, 6, 18), hit: (x, y, z) => old.some((p) => {
    const d = Math.hypot(x - p[0], z - p[2]), h = y - p[1];
    if (h < -4.5 || h > 17) return false;
    if (d < (h > 11 ? 4.5 : 2.6)) return h > -1.2 || d < 1.5;
    return h < -0.3 && d < 4 && R.loc(x, y, z, ts).e > 0.1;
  }) });
  // Barriers beside the ramp, past where the authored stretch ends.
  const e0 = env.causeway ? Math.max(r0 - 1, 1580) : r0 - 1;
  cuts.push({ layers: ['solid', 'detail', 'fence', 'sign'], box: box(R.along(e0, lip), 14, 2, 5), hit: (x, y, z) => {
    const l = R.loc(x, y, z, r0);
    return l.s > e0 && l.s < lip + 0.5 && l.e > -0.3 && l.e < 1.6 && l.h > 0.12 && l.h < 4.2;
  } });
  // Rings, guide lights and landing beacons.
  const rings = gl.rings.map((r) => ({ c: v3(r.pos), dir: norm(v3(r.dir)), R: r.radius, s: r.s }));
  for (const r of rings) cuts.push({ layers: ['feature', 'fx'], box: box([r.c], r.R + 4), hit: (x, y, z) => {
    const v = sub([x, y, z], r.c);
    return Math.abs(dot(v, r.dir)) < 2 && len(v) < r.R + 3;
  } });
  const guides: V3[] = [];
  for (let s = gl.s0 + 25; s < gl.s1 - 10; s += 30) for (const sg of [-1, 1]) { const p = R.p(s, sg * Math.min(gl.halfWidth, 22)); p[1] = gl.flightY + gl.flightSlope * (s - gl.s0); guides.push(p); }
  if (guides.length) cuts.push({ layers: ['feature', 'fx'], box: box(guides, 4), hit: (x, y, z) => guides.some((p) => Math.hypot(x - p[0], y - p[1], z - p[2]) < 3.5) });
  const beacons = [1, -1].map((sg) => R.out(gl.landing0 + 3, sg, 1));
  cuts.push({ layers: ['feature', 'fx'], box: box(beacons, 2, 2, 32), hit: (x, y, z) => y > WATER - 1.5 && beacons.some((p) => Math.hypot(x - p[0], z - p[2]) < 1.6) });

  return {
    cuts, own: [], look, tint: [1.0, 0.95, 0.88], gain: 1.0, reach: [110, 600],
    build(w) {
      w.fill = 0.1;
      const base = R.across(lip - 1.5), hw = R.hw(lip - 3);
      base.o = [base.o[0], R.p(lip - 1.5)[1], base.o[2]];
      // ---- Edges beside the ramp.
      for (const side of [1, -1]) {
        let a = e0;
        while (a < lip - 1 && !R.walled(a, side)) a += 0.5;
        if (lip - 0.5 - a < 2) continue;
        const l = R.edge(a, lip - 0.6, side, 0, 2);
        w.draw(1, 10 + side, (b) => {
          if (w.open) { blocks(b, l, { h: 1.05, d: 0.6, group: 2, alt: 2, seed: side }); fence(b, l, 0.75, 0.4, 2.6, 0.4); }
          else { wall(b, l, { boards: side + 1, group: 2, a: 0x8a8882 }); fence(b, l, 0.7, 0.4, 2.6, 0.4); }
        });
      }
      w.lamp(R.p(r0 + 2, 4, 9), 26, 0.7);

      // ---- Launch towers.
      const tx = hw + 3.4, H = w.open ? 17 : 15, gy = WATER - base.o[1];
      for (const sg of [-1, 1]) {
        const f = base.child(sg * tx, 0, 1.5);
        w.draw(2, 20 + sg, (b) => (w.open ? latticeTower(w, b, f, H, gy, sg) : frameTower(w, b, f, H, gy, sg)));
        w.lamp(f.p(-sg * 4, 6, 5), 24, 0.75); w.lamp(f.p(-sg * 3, H - 3, 5), 18, 0.6); w.lamp(f.p(0, -4, 6), 16, 0.4);
        w.person(f, -sg * 0.4, 4.2, 1.5, 'watch', -sg * 0.7);
      }
      w.draw(2, 25, (b) => {
        const k = b.k;
        if (w.open) {
          // Open truss portal high over the lip.
          const y = 12.5;
          b.truss(base.p(-tx, y, 1.5), base.p(tx, y, 1.5), 1.0, k.alu, UP, 1.2, 0.07);
          for (const sg of [-1, 1]) {
            b.t(base.p(sg * tx, y - 3.5, 1.5), base.p(sg * (tx - 4), y - 0.6, 1.5), 0.1, k.main, 5);
            cable(b, base.p(sg * tx, H, 1.5), base.p(sg * 4, y + 0.6, 1.5), 0.03, k.iron);
          }
          b.box(base, 0, y, 2.1, 9.8, 1.8, 0.14, k.iron, 0, true);
          b.print(base, 0, y, 2.19, 9.6, 1.6, b.art.launch, 0.1, 0.4);
          for (const x of [-1.8, 1.8]) b.t(base.p(x, y - 0.6, 1.6), base.p(x, y - 1.2, 1.6), 0.05, k.iron, 4);
          b.signals(base, 0, y - 1.6, 1.6, 5, AMBER, 0.9);
          for (const x of [-8, 8]) floods(w, b, base.child(x, y - 1.1, 1.5), 2, 0.9, COOL, 0.35);
        } else {
          // Cantilevered arms leave the middle of the view open.
          for (const sg of [-1, 1]) {
            const x0 = sg * tx, x1 = sg * (tx - 8), y = 11;
            b.girder(base.p(x0, y, 1.5), base.p(x1, y + 0.8, 1.5), 0.5, 0.9, k.main);
            b.t(base.p(x0, H, 1.5), base.p(x1, y + 1.2, 1.5), 0.05, k.iron, 4);
            const cx = sg * (tx - 4.8);
            b.box(base, cx, y - 0.2, 1.9, 5.6, 1.0, 0.16, k.iron, 0, true);
            b.print(base, cx, y - 0.2, 2.0, 5.4, 0.76, b.art.up, 0.1, 0.5);
            b.signals(base, cx, y - 1.4, 1.7, 3, AMBER, 0.9);
            for (const d of [-1, 1]) b.t(base.p(cx + d, y - 0.6, 1.7), base.p(cx + d, y - 1, 1.7), 0.05, k.iron, 4);
          }
        }
        // Fascia and bracing under the lip.
        const z = -1.6;
        b.quad(base.p(-hw, -1.6, z), base.p(hw, -1.6, z), base.p(hw, -0.1, z), base.p(-hw, -0.1, z), mul(base.z, -1), X.hazard(0xa8822a, 1.2), [0, 0, hw * 2, 0, hw * 2, 1.5, 0, 1.5]);
        b.truss(base.p(-tx, -2.4, 0), base.p(tx, -2.4, 0), 1.0, k.main, UP, 1.4, 0.08);
      });
      w.lamp(base.p(0, 10, 8), 22, 0.6);

      // ---- Service deck and camera tower outside the ledge on the right.
      {
        const f = R.beside(lip - 22, -1, 12.5, 0.25);
        w.draw(3, 30, (b) => serviceDeck(w, b, f, WATER - f.o[1]));
        w.lamp(f.p(0, 7, 6), 20, 0.6);
        w.person(f, 1.5, 5, -3.6, 'watch'); w.person(f, -3, 0, -1.2, 'work', 1);
      }

      // ---- Gates along the glide.
      rings.forEach((r, i) => {
        // Karts leave the bend wide, so the gates sit a little to the left of the line.
        const c = R.p(r.s, SHIFT[i] ?? 0), f = Frame.at([c[0], WATER, c[2]], R.heading(r.s)), cy = r.c[1] - WATER;
        w.draw(10 + i, 40 + i, (b) => { b.water = WATER; b.use(); if (w.open) trussGate(w, b, f, cy, r.R, i); else pylonGate(w, b, f, cy, r.R, i); });
      });

      // ---- Splashdown.
      for (const side of [1, -1]) {
        const p = R.out(gl.landing0 + 6, side, 5.5); p[1] = WATER;
        const f = Frame.at(p, R.heading(gl.landing0 + 6) + side * 0.35);
        w.draw(20, 60 + side, (b) => { b.water = WATER; b.use(); landing(w, b, f, -side); });
        w.lamp(f.p(-side * 3, 7, 4), 16, 0.6);
      }
      // Low marker floats down the right and left of the landing.
      for (const side of [1, -1]) for (let j = 0; j < 2; j++) {
        const s = gl.landing0 + 18 + j * 10, p = R.out(s, side, 3.2); p[1] = WATER;
        const f = Frame.at(p, R.heading(s));
        w.draw(21, 70 + j * 2 + side, (b) => { b.water = WATER; b.use(); marker(w, b, f); });
        w.lamp(f.p(0, 3, 0.5), 6, 0.5);
      }
    },
  };
}

/** Piled platform under a tower. */
function footing(b: B, f: Frame, gy: number, hx: number, hz: number) {
  const k = b.k;
  b.box(f, 0, -0.25, 0, hx * 2, 0.5, hz * 2, X.grate(0x6a6e72), 0, true);
  for (const s of [-1, 1]) {
    b.girder(f.p(-hx, -0.7, s * hz), f.p(hx, -0.7, s * hz), 0.3, 0.5, k.main);
    b.girder(f.p(s * hx, -0.7, -hz), f.p(s * hx, -0.7, hz), 0.3, 0.5, k.main);
  }
  const C: [number, number][] = [[-hx + 0.4, hz - 0.4], [hx - 0.4, hz - 0.4], [hx - 0.4, -hz + 0.4], [-hx + 0.4, -hz + 0.4]];
  C.forEach(([x, z], i) => {
    b.g.tube(f.p(x, gy - 1, z), f.p(x, -0.5, z), 0.35, 0.35, k.main, b.fine ? 8 : 5);
    b.g.tube(f.p(x, gy - 1, z), f.p(x, gy + 1.2, z), 0.5, 0.5, X.concrete(0x7a7872), b.fine ? 8 : 5, true);
    const [x1, z1] = C[(i + 1) % 4]!;
    b.t(f.p(x, gy + 2, z), f.p(x1, -1, z1), 0.1, k.main, 4);
    b.t(f.p(x1, gy + 2, z1), f.p(x, -1, z), 0.1, k.main, 4);
    b.t(f.p(x, gy / 2, z), f.p(x1, gy / 2, z1), 0.1, k.main, 4);
  });
}

function latticeTower(w: Works, b: B, f: Frame, H: number, gy: number, sg: number) {
  const k = b.k;
  footing(b, f, gy, 2.4, 2.8);
  const half = mast4(b, f, 0, H, 1.5, 0.9, k.main, k.second, 0.16, 3.4);
  // Stair landings and the camera deck.
  const py = 4.2, e = half(py) + 0.9;
  platform(b, f, py, e, e);
  for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) b.t(f.p(x! * 1.3, py - 2.2, z! * 1.3), f.p(x! * e, py - 0.3, z! * e), 0.06, k.main, 4);
  b.panel(f, 0, py + 0.6, e + 0.05, e * 2, 0.9, X.skin(b.art.tones[sg > 0 ? 0 : 1]!), false, true);
  b.print(f, 0, py + 0.6, e + 0.07, e * 2 - 0.2, (e * 2 - 0.2) / 6.4, b.art.boards[sg > 0 ? 0 : 1]!);
  b.camera(f, -sg * 0.4, py, 1.9, -sg * 0.7);
  b.ladder(f, 0, -half(2) - 0.3, 0, py);
  // Climbing chevrons on the face.
  const g = f.child(0, 8.2, half(8.2) + 0.3);
  b.box(g, 0, 0, -0.1, 1.9, 4.4, 0.2, k.iron, 0, true);
  b.panel(g, 0, 0, 0.01, 1.7, 4.2, X.dots(AMBER, 0.7));
  // Head.
  b.box(f, 0, H + 0.15, 0, 2.4, 0.3, 2.4, k.iron, 0, true);
  floods(w, b, f.child(0, H + 0.9, 0.6, -sg * 0.5), 3, 1.1, COOL, 0.45);
  b.t(f.p(0, H, 0), f.p(0, H + 4, 0), 0.06, k.alu, 4);
  b.g.tube(f.p(0, H + 4, 0), f.p(0, H + 4.4, 0), 0.2, 0.2, X.lamp(0xff3a2a, 1.5), 6, true);
  b.box(f, 0, 0.6, half(0.7) + 0.3, 3.2, 1.2, 0.5, X.block(0x6e2c28), 0.05);
  b.cabinet(f, sg * 1.9, 0, -1.8, 0.6, 1.4, 0.8);
}

function frameTower(w: Works, b: B, f: Frame, H: number, gy: number, sg: number) {
  const k = b.k;
  footing(b, f, gy, 2.4, 2.8);
  // A-frame of box columns.
  for (const z of [-1, 1]) for (const x of [-1, 1]) b.girder(f.p(x * 1.6, 0, z * 2.2), f.p(x * 0.7, H, z * 0.5), 0.45, 0.6, k.main, f.z);
  for (const y of [4, 8, 12]) {
    const u = y / H, x = lerp(1.6, 0.7, u), z = lerp(2.2, 0.5, u);
    for (const s of [-1, 1]) { b.girder(f.p(-x, y, s * z), f.p(x, y, s * z), 0.3, 0.4, k.second); b.girder(f.p(s * x, y, -z), f.p(s * x, y, z), 0.3, 0.4, k.second); }
  }
  platform(b, f, 4.2, 2.2, 2.4, k.deck);
  b.camera(f, -sg * 0.4, 4.2, 1.9, -sg * 0.7);
  b.panel(f, 0, 4.8, 2.45, 4.4, 0.9, X.skin(k.dark), false, true);
  b.print(f, 0, 4.8, 2.47, 4.2, 0.66, b.art.boards[sg > 0 ? 2 : 0]!);
  // Clad core with a climbing board.
  b.box(f, 0, 8, 0, 1.6, 7, 1.2, X.clad(k.dark), 0, true);
  b.panel(f, 0, 8.2, 0.62, 1.3, 5.5, X.dots(AMBER, 0.7));
  b.box(f, 0, H + 0.3, 0, 2.2, 0.6, 1.8, k.main, 0.05, true);
  floods(w, b, f.child(0, H + 1.2, 0.4, -sg * 0.5), 3, 1.1, COOL, 0.45);
  b.ladder(f, 0, -2.6, 0, 4.2);
}

/** Deck on piles with a scaffold camera tower and kit. +z faces the track. */
function serviceDeck(w: Works, b: B, f: Frame, gy: number) {
  const k = b.k, g = f.child(0, 0, -4);
  footing(b, g, gy, 6, 4);
  b.rail(g.p(-6, 0, -4), g.p(6, 0, -4)); b.rail(g.p(-6, 0, -4), g.p(-6, 0, 4)); b.rail(g.p(6, 0, -4), g.p(6, 0, 4)); b.rail(g.p(-6, 0, 4), g.p(6, 0, 4));
  b.panel(g, 0, -0.6, 4.2, 11, 1.4, X.skin(k.dark), false, true);
  for (const x of [-2.8, 2.8]) b.print(g, x, -0.6, 4.22, 5.2, 0.81, b.art.boards[x > 0 ? 3 : 4]!);
  const c = g.child(1.5, 0, 0.4);
  b.scaffold(c, -1.3, 1.3, -1.3, 1.3, 0, 5, 2.6, 2.5);
  platform(b, c, 5, 1.4, 1.4);
  b.panel(c, 0, 4.2, 1.42, 2.8, 1.2, X.skin(b.art.tones[0]!), false, true);
  b.camera(c, 0, 5, 0.8); b.ladder(c, 0.5, -1.45, 0, 5);
  // Generator and cases.
  b.box(g, -3.4, 1.1, -1.6, 3.6, 2.2, 1.6, X.rib(0x8a8c88, 0.15), 0.03);
  b.cabinet(g, -0.9, 0, -2.6, 1, 1.6, 0.6);
  b.crate(g, 4.4, 0, 1.5, 1.3, 1, 0.8); b.crate(g, 4.4, 1, 1.5, 1, 0.6, 0.6); b.crate(g, 4.6, 0, -1.5);
  for (let i = 0; i < 3; i++) b.tyres(g.p(-4.8 + i * 0.75, 0, 2.4), 4, i % 2 ? k.blockB : k.blockA);
  b.extinguisher(g, -1.4, 0, -0.6);
  // Work light mast.
  b.truss(g.p(-5.4, 0, -3.4), g.p(-5.4, 7, -3.4), 0.35, k.alu, g.z);
  floods(w, b, g.child(-5.4, 7, -3.1, 0.6), 2, 0.9, COOL, 0.3);
}

/** Flat-top barge, long axis along z. Returns deck height. */
function barge(b: B, f: Frame, hx: number, hz: number, top = 1.1): number {
  const hull = X.hull(0x3a4048, WATER), rake = 1.2;
  b.box(f, 0, (top - 0.8) / 2, 0, hx * 2, top + 0.8, hz * 2 - rake * 2, hull);
  for (const s of [-1, 1]) {
    const z0 = s * (hz - rake), z1 = s * hz;
    b.quad(f.p(-hx, top, z0), f.p(hx, top, z0), f.p(hx, top, z1), f.p(-hx, top, z1), UP, hull);
    b.quad(f.p(-hx, -0.8, z0), f.p(hx, -0.8, z0), f.p(hx, top - 0.3, z1), f.p(-hx, top - 0.3, z1), mul(f.z, s), hull);
    b.quad(f.p(-hx, top - 0.3, z1), f.p(hx, top - 0.3, z1), f.p(hx, top, z1), f.p(-hx, top, z1), mul(f.z, s), hull);
    for (const x of [-1, 1]) {
      b.tri(f.p(x * hx, -0.8, z0), f.p(x * hx, top - 0.3, z1), f.p(x * hx, top, z0), mul(f.x, x), hull);
      b.tri(f.p(x * hx, top - 0.3, z1), f.p(x * hx, top, z1), f.p(x * hx, top, z0), mul(f.x, x), hull);
    }
  }
  b.quad(f.p(-hx + 0.1, top + 0.01, -hz + 0.1), f.p(hx - 0.1, top + 0.01, -hz + 0.1), f.p(hx - 0.1, top + 0.01, hz - 0.1), f.p(-hx + 0.1, top + 0.01, hz - 0.1), UP, X.tread(0x5a5c5e));
  for (const x of [-1, 1]) {
    b.bar(f.p(x * hx, top + 0.06, -hz), f.p(x * hx, top + 0.06, hz), 0.2, 0.14, X.hazard(0xa8822a, 0.8));
    if (b.fine) for (let z = -hz + 2; z <= hz - 2; z += 2.2) b.ring(f.child(x * (hx + 0.12), top - 0.45, z, Math.PI / 2), 0.32, 0.13, X.rubber());
    for (const z of [-1, 1]) b.g.tube(f.p(x * (hx - 0.4), top, z * (hz - 0.6)), f.p(x * (hx - 0.4), top + 0.45, z * (hz - 0.6)), 0.16, 0.16, b.k.iron, 6, true);
  }
  return top;
}

/** Elliptical arch of box truss in the xy plane of f. */
function arcTruss(b: B, f: Frame, cy: number, R: number, rise: number, w: number, m: Mat, n = 28) {
  const N = b.fine ? n : n >> 1, pts: V3[] = [], inner: V3[] = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI, c = Math.cos(a), s = Math.sin(a);
    pts.push(f.p(c * (R + w / 2), cy + s * (rise + w / 2), 0)); inner.push(f.p(c * (R - 0.04), cy + s * (rise - 0.04), w / 2));
  }
  bent(b, pts, f.z, w, m, 0.06);
  b.g.sweepTube(inner, 0.07, X.lamp(AMBER, 1.1), b.fine ? 5 : 3);
}

/** Wrapped band around part of an arch. */
function sleeve(b: B, f: Frame, cy: number, R: number, rise: number, w: number, a: number, span: number, m: Mat) {
  const c = Math.cos(a), s = Math.sin(a), tan = f.d(-s * R, c * rise, 0), rad = f.d(c / R, s / rise, 0);
  const g = new Frame(f.p(c * (R + w / 2), cy + s * (rise + w / 2), 0), tan, rad, f.z);
  b.box(g, 0, 0, 0, span, w + 0.25, w + 0.25, m, 0.06, true);
}

/** Open truss arch on two barges, framing the boost ring. */
function trussGate(w: Works, b: B, f: Frame, cy: number, R0: number, i: number) {
  const k = b.k, R = R0 + 5.5, wd = 1.1, X0 = R + wd / 2, crown = cy + R0 + (i ? 3 : 1.5), spring = Math.max(3, cy + (i ? 2 : 1));
  for (const sg of [-1, 1]) {
    const g = f.child(sg * (X0 + 1.6), 0, 0), top = barge(b, g, 2.6, 6);
    const x = sg * X0;
    b.box(f, x, top + 0.3, 0, 1.8, 0.6, 1.8, k.iron, 0.04);
    b.truss(f.p(x, top + 0.6, 0), f.p(x, spring, 0), wd, k.alu, f.z, wd, 0.06);
    b.t(f.p(sg * (R - 0.04), top + 0.8, wd / 2), f.p(sg * (R - 0.04), spring, wd / 2), 0.07, X.lamp(AMBER, 1.1), 4);
    // Raking stays to the barge ends and outboard.
    const hy = Math.max(top + 3, spring * 0.9);
    for (const z of [-1, 1]) b.t(f.p(x, hy, 0), f.p(x + sg * 0.5, top, z * 5), 0.09, k.main, 5);
    b.t(f.p(x, hy, 0), f.p(x + sg * 3.6, top, 0), 0.1, k.second, 5);
    // Padded foot and a board.
    b.box(f, x, top + 1.5, 0, wd + 0.3, 1.8, wd + 0.3, X.skin(k.accent), 0.04);
    b.box(f, x, top + 1.5, 0, wd + 0.34, 0.3, wd + 0.34, X.skin(0xa8a69e));
    const c = f.child(x + sg * 2.3, top, 3.5);
    b.board(c, 0, 1.5, 0, 3.4, 0.48, b.art.up, false, 0.12);
    for (const d of [-1.2, 1.2]) b.t(c.p(d, 0, -0.05), c.p(d, 1.2, -0.05), 0.05, k.iron, 4);
    // Skirt along the outer hull.
    const o = g.child(sg * 2.65, 0, 0, sg * Math.PI / 2);
    b.panel(o, 0, top + 0.7, 0, 9, 1.1, X.skin(k.dark), false, true);
    b.print(o, 0, top + 0.7, 0.02, 6, 0.94, b.art.boards[(i * 2 + (sg > 0 ? 1 : 0)) % b.art.boards.length]!);
    b.crate(g, sg * 1.2, top, -3, 1.6, 1.2, 1.2);
    floods(w, b, g.child(sg * 1.6, top + 2.6, -4.5, -sg * 0.6), 1, 0.9, COOL, 0.3);
    b.t(g.p(sg * 1.6, top, -4.5), g.p(sg * 1.6, top + 3, -4.5), 0.05, k.iron, 4);
    if (b.fine) { w.lamp(f.p(sg * (X0 - 1), top + 4, 6), 18, 0.7); w.lamp(f.p(sg * X0 * 0.6, crown - 2, 6), 16, 0.5); }
  }
  const rise = crown - spring;
  arcTruss(b, f, spring, R, rise, wd, k.alu);
  // Wrapped bands on the shoulders and lamps around the crown.
  for (const a of [0.22, 2.92]) sleeve(b, f, spring, R, rise, wd, a, 2.2, X.skin(k.accent));
  for (let j = 1; j < 10; j++) {
    const a = (j / 10) * Math.PI, p = f.p(Math.cos(a) * (R + wd + 0.15), spring + Math.sin(a) * (rise + wd + 0.15), 0);
    b.g.tube(add(p, f.z, -0.15), add(p, f.z, 0.15), 0.16, 0.16, X.lamp(AMBER, 1.4), 6, true);
    if (b.fine && j % 2) w.halo(add(p, f.z, 0.4), AMBER, 1.3, 0.35);
  }
}

/** Internally lit inflatable pylon. */
function pylon(b: B, f: Frame, y0: number, H: number, r0: number, r1: number, col: number) {
  const m = X.inflatable(col, 0.1), g = f.child(0, y0, 0);
  b.turn(g, [[r0, 0, r0 * 0.97, 0.6, m], [r0 * 0.97, 0.6, r1, H - r1 * 0.6, m], [r1, H - r1 * 0.6, r1 * 0.6, H, X.poly(col)], [r1 * 0.6, H, 0.01, H + 0.1, X.poly(col)]], 16);
  b.turn(g, [[r0 + 0.15, 0, r0 + 0.15, 0.35, X.rubber()], [r0 + 0.15, 0.35, r0, 0.4, X.rubber()]], 12);
}

function pylonGate(w: Works, b: B, f: Frame, cy: number, R0: number, i: number) {
  const k = b.k, X0 = R0 + 8, H = cy + R0 + 4.5;
  for (const sg of [-1, 1]) {
    const g = f.child(sg * X0, 0, 0), top = barge(b, g, 3, 6);
    pylon(b, g, top, H - top, 2.5, 0.8, i ? 0xb07a20 : 0x96261f);
    for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) cable(b, g.p(x! * 0.9, top + (H - top) * 0.6, z! * 0.9), g.p(x! * 2.6, top + 0.4, z! * 5.4), 0.02, k.iron);
    b.box(g, sg * 1.2, top + 0.5, -4, 1.4, 1, 1.6, X.rib(0x7a7c78, 0.12));
    b.board(g, 0, top + 0.9, 4.6, 4, 0.62, b.art.boards[(i * 2 + (sg > 0 ? 1 : 2)) % b.art.boards.length]!);
    for (const d of [-1.6, 1.6]) b.t(g.p(d, top, 4.55), g.p(d, top + 0.7, 4.55), 0.05, k.iron, 4);
    if (b.fine) w.lamp(g.p(-sg * 2, top + 4, 5), 14, 0.35);
  }
  // A lit catenary strung between the pylon heads marks the gate.
  const y1 = H - 1.5, sag = Math.max(1.2, y1 - (cy + R0 + 1)), pts: V3[] = [];
  for (let j = 0; j <= 16; j++) { const u = j / 16; pts.push(f.p(lerp(-X0 + 0.8, X0 - 0.8, u), y1 - sag * 4 * u * (1 - u), 0)); }
  b.g.sweepTube(pts, 0.04, k.iron, 3);
  for (let j = 1; j < 16; j++) {
    const p = add(pts[j]!, UP, -0.25);
    b.g.tube(add(p, UP, -0.18), add(p, UP, 0.18), 0.18, 0.18, X.lamp(AMBER, 1.4), 6, true);
    if (b.fine && j % 3 === 0) w.halo(p, AMBER, 1.4, 0.35);
    if (j % 2 && j > 2 && j < 14) b.flag(add(pts[j]!, UP, -0.7), f.x, 0.7, 0.9, X.cloth(j % 4 === 1 ? 0x8e2a26 : 0x9a9890), 0.5, j);
  }
}

/** Marker pontoon at the start of the landing. `inward` is the local x toward the course. */
function landing(w: Works, b: B, f: Frame, inward: number) {
  const k = b.k, top = barge(b, f, 2.8, 5.5, 0.8), H = 10;
  if (w.open) {
    const half = mast4(b, f, top, H, 1.1, 0.6, k.main, k.second, 0.11, 3);
    b.box(f, 0, 6.5, half(6.5) + 0.2, 1.8, 3.4, 0.2, k.iron, 0, true);
    b.panel(f, 0, 6.5, half(6.5) + 0.31, 1.6, 3.2, X.dots(AMBER, 0.7));
    const g = f.child(inward * (half(6.5) + 0.2), 6.5, 0, inward * Math.PI / 2);
    b.box(g, 0, 0, 0, 1.8, 3.4, 0.2, k.iron, 0, true);
    b.panel(g, 0, 0, 0.11, 1.6, 3.2, X.dots(AMBER, 0.7));
    b.box(f, 0, H + 0.1, 0, 1.8, 0.25, 1.8, k.iron, 0, true);
    b.g.tube(f.p(0, H + 0.2, 0), f.p(0, H + 1.2, 0), 0.4, 0.4, X.lamp(AMBER, 1.4), 8, true);
    b.g.tube(f.p(0, H + 1.2, 0), f.p(0, H + 1.5, 0), 0.55, 0.1, k.iron, 8, true);
  } else {
    pylon(b, f, top, H - 1, 2.1, 0.8, 0xc08a20);
    b.g.tube(f.p(0, H - 0.2, 0), f.p(0, H + 0.5, 0), 0.35, 0.35, X.lamp(AMBER, 1.4), 8, true);
  }
  if (b.fine) w.halo(f.p(0, H + 0.6, 0), AMBER, 3, 0.5);
  b.board(f, 0, top + 1.1, 4.6, 5, 0.94, b.art.leap, false, 0.12);
  for (const d of [-2, 2]) b.t(f.p(d, top, 4.55), f.p(d, top + 0.8, 4.55), 0.05, k.iron, 4);
  const o = f.child(inward * 2.7, 0, 0, inward * Math.PI / 2);
  b.rail(o.p(-5, top, 0), o.p(5, top, 0), k.galv, 1.0, false);
  b.print(o, 0, top + 0.55, 0.05, 6, 0.94, b.art.boards[inward > 0 ? 0 : 1]!);
  b.crate(f, -inward * 1.5, top, -3.5, 1.4, 1.1, 1.4);
}

/** Small lit float. */
function marker(w: Works, b: B, f: Frame) {
  const k = b.k;
  b.box(f, 0, 0.15, 0, 2, 0.7, 2.5, X.poly(0x8a8c8a, 0.6, true), 0.06);
  b.truss(f.p(0, 0.5, 0), f.p(0, 2.6, 0), 0.3, k.alu, f.z);
  b.g.tube(f.p(0, 2.6, 0), f.p(0, 3.1, 0), 0.2, 0.2, X.lamp(AMBER, 1.3), 6, true);
  b.box(f, 0, 1.5, 0.2, 0.9, 0.9, 0.06, X.hazard(0xb08a2a, 0.4), 0, true);
  if (b.fine) w.halo(f.p(0, 2.9, 0), AMBER, 1.6, 0.4);
}

