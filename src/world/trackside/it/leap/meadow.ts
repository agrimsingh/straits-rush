// The run out of the meadow to the launch: impact barriers, catch fencing and the rigs behind them.
import { norm, sub, type V3 } from '../../geo';
import { blocks, fence, guard, wall } from './edges';
import { K, TEAL, type Yard } from './kit';
import { RAMP0 } from './launch';
import { cabin, camTower, gantry, marshalPost, mast, trussRun } from './rigs';
import type { Site } from './site';

export const MEADOW0 = 1312;
/** Span whose edges the authored Bayfront stretch dresses. */
export const BAY: [number, number] = [1626, 1722];
export const meadowEnd = (S: Site) => (S.env.bayfront ? BAY[0] : RAMP0);

export function buildMeadow(y: Yard, S: Site) {
  const clad = y.look.clad, end = meadowEnd(S), edge = y.apart ?? y;
  const corners = S.t.data.corners.filter((c) => c.path === 0 && c.s1 > MEADOW0 && c.s0 < end);
  const outer = (s: number, side: number) => corners.some((c) => c.dir === -side && s > c.s0 - 14 && s < c.s1 + 8);

  let i = 0;
  for (const r of S.runs(MEADOW0, end)) {
    const n = Math.max(1, Math.round(r.line.length / 24));
    for (let j = 0; j < n; j++, i++) {
      const a = (j / n) * r.line.length, c = ((j + 1) / n) * r.line.length, l = r.line.slice(a, c), s = r.at((a + c) / 2);
      const hard = !r.path && outer(s, r.side), fenced = r.kind === 'fence' || (hard && s > 1390 && s < 1490);
      const k = i;
      edge.draw(s / 40, 1000 + k, (b) => {
        if (r.path) { blocks(b, l, { h: 1.0, d: 0.55, group: 4, alt: 2, seed: k }); return; }
        if (hard) {
          blocks(b, l, { h: 1.2, d: 0.58, back: 0.5, group: clad ? 4 : 6, alt: 2, seed: k * 2, boards: k, every: clad ? 6 : 10 });
          if (fenced) fence(b, l, 1.3, 0.4, 3.4);
        } else if (clad) {
          wall(b, l, { boards: k, group: 3, seed: k });
          if (fenced) fence(b, l, 0.75, 0.4, 3.4);
        } else if (fenced) {
          wall(b, l, { boards: k + 1, group: 2, seed: k });
          fence(b, l, 0.75, 0.4, 3.4);
        } else guard(b, l, { boards: k, every: 6, seed: k });
      });
    }
  }

  // ---- Rigs behind the onlookers.
  const put = (s: number, side: number, e: number, r: number, turn = 0.5, road = false) => S.spot(s, side, e, r, { turn, road, reach: 15, more: 6 });
  let q = put(1352, -1, 8, 2.2);
  if (q) camTower(edge, q.s / 40, q.f, 6, { crew: true, skirt: 2, roof: clad, seed: 1 });
  q = put(1384, 1, 7, 2.4, 0.2);
  if (q) marshalPost(edge, q.s / 40, q.f, true, 2);
  q = put(1440, 1, 8, 2.4, 0.6);
  if (q) camTower(edge, q.s / 40, q.f, 8, { w: 3, crew: true, skirt: 0, roof: clad, seed: 3 });
  q = put(1462, 1, 8, 2.4, 0.3);
  if (q) marshalPost(edge, q.s / 40, q.f, true, 4);
  q = put(1500, 1, 9, 4, 0.2);
  if (q) cabin(y, q.s / 40, q.f, 6, 5);
  q = put(1545, 1, 8, 2.2, 0.5);
  if (q) camTower(y, q.s / 40, q.f, 6, { crew: true, skirt: 1, seed: 6 });
  q = put(1588, -1, 8.5, 2.2, 0.6, true);
  if (q) camTower(edge, q.s / 40, q.f, 6, { crew: true, skirt: 2, roof: clad, seed: 7 });

  // Lighting truss behind the outside of the long bend.
  {
    const feet: V3[] = [], ins: V3[] = [];
    for (let s = 1384; s <= 1450; s += 16) {
      const p = S.foot(s, 1, 6.2);
      if (S.env.blocked(p[0], p[1], p[2], 0.6)) continue;
      feet.push(p); ins.push(norm(sub(S.foot(s, 1, 5.2), p)));
      edge.clear.push({ ring: [[p[0] - 1, p[2] - 1], [p[0] + 1, p[2] - 1], [p[0] + 1, p[2] + 1], [p[0] - 1, p[2] + 1]], y: p[1], trees: true });
    }
    if (feet.length > 2) edge.draw(35, 77, (b) => trussRun(b, feet, ins, 8, [], 4));
  }
  // Tyre stacks and kit beside the bend.
  for (const [s, side] of [[1420, 1], [1478, 1], [1560, 1]] as const) {
    const t = S.spot(s, side, 6.5, 1.5, { reach: 9 });
    if (t) (s < 1500 ? edge : y).draw(t.s / 40, s, (b) => {
      for (let k = 0; k < 4; k++) b.tyres(t.f.p(k * 0.72 - 1, 0, 0), 4, k % 2 ? b.k.blockB : b.k.blockA);
      b.tyres(t.f.p(-0.6, 0, -0.7), 3); b.tyres(t.f.p(0.2, 0, -0.7), 4);
      b.crate(t.f, 2.2, 0, -0.2); b.extinguisher(t.f, 1.9, 0, 0.5);
      b.shadow(t.f.o, 2.2, 0.7);
    });
  }

  // ---- Approach through Bayfront.
  const gate = (s: number, twin: boolean, seed: number, e = 1.0) => {
    const f = S.across(s), x = S.hw(s) + e;
    y.draw(s / 40, seed, (b) => gantry(b, f, { xl: x, xr: x, h: twin ? 6.4 : 6.6, leg: 0.8, dl: -0.2, dr: -0.2, twin, wide: 15, side: twin ? b.art.deck : undefined, cell: twin ? undefined : b.art.deck, signal: twin ? undefined : TEAL, cladLegs: clad }));
  };
  if (S.env.bayfront) {
    gate(1658, !clad, 81, 1.3);
    // Count-down masts in the planted gaps.
    const m1 = S.beside(1670, 1, 1.6, 1.2, true).child(0, 0.2, 0), m2 = S.beside(1712, -1, 1.6, 1.2, true).child(0, 0.2, 0);
    y.draw(1660 / 40, 82, (b) => mast(b, m1, 3.8, b.art.count[0]!, 1.7));
    y.draw(1712 / 40, 83, (b) => mast(b, m2, 3.8, b.art.count[1]!, 1.7));
    // Heavier edge along the planted gaps, in front of the beds.
    for (const [a, c, side] of [[1646, 1690, 1], [1654, 1680, -1], [1696, 1722, -1]] as const) {
      const l = S.edge(a + 0.5, c - 0.5, side, -0.02);
      edge.draw(a / 40, a, (b) => {
        if (clad) wall(b, l, { boards: a % 6, group: 3, h: 1.08, d: 0.62 });
        else blocks(b, l, { h: 1.08, d: 0.6, group: 6, alt: 2, boards: a % 6, every: 8, seed: 2 });
      });
    }
    // Signal masts over the crowd bays.
    for (const [s, side] of [[1632, -1], [1640, 1]] as const) {
      const f = S.beside(s, side, 5.2, 0.9, true).child(0, 0.2, 0);
      y.draw(s / 40, s, (b) => {
        b.ballast(f, 0, -0.1, 0, 0.8, 0.5, 0.8);
        b.truss(f.p(0, 0.4, 0), f.p(0, 6, 0), 0.4, b.k.alu, f.z);
        b.board(f, 0, 5.4, 0.3, 2.6, 1.2, side > 0 ? b.art.signal : b.art.timing, false, 0.14);
        b.box(f, 0, 6.05, 0, 0.5, 0.1, 0.5, K.coat(b.k.accent), 0, true);
        b.flood(f, 0, 6.4, 0.1, 0.9);
        b.t(f.p(0, 6, 0), [f.o[0], f.o[1] + 6.3, f.o[2]], 0.04, b.k.iron);
      });
    }
  } else gate(1658, !clad, 81, 1.6);
}
