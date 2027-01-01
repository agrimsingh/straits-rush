// The causeway's edges, after the Esplanade and Anderson bridges in race trim: steel guardrail, white cast
// walls under a rail, faced precast and impact protection on the bends, all under a lower debris fence.
import { add, cross, dot, lin, mul, norm, rng, sub, UP, type V3 } from '../../geo';
import type { Inst } from './draw';
import { depthOf, guardFor, guardRun, type Guard } from './impact';
import type { Look } from './layout';
import type { Pack } from './pack';
import type { Host, Station } from './record';

type Kind = 'armco' | 'rail' | 'wall' | 'guard';
interface Zone { s0: number; s1: number; side: number; kind: Kind; b: number[]; g?: Guard }
const z = (s0: number, s1: number, side: number, kind: Kind, b: number[], g?: Guard): Zone => ({ s0, s1, side, kind, b, g });

// Cells: 0 blue, 1 green, 2 red, 3 yellow, 4 navy, 5 white/blue, 6 white/red, 7 green, 8 white/teal, 9 teal, 10 burgundy, 11 charcoal.
const ZONES: Zone[] = [
  z(1290, 1334, 1, 'armco', [4]), z(1334, 1374, 1, 'wall', [0, 5]), z(1374, 1390, 1, 'armco', [4]), z(1390, 1414, 1, 'guard', [4], 'abs'),
  z(1414, 1458, 1, 'wall', [1, 3]), z(1458, 1494, 1, 'rail', [4]), z(1494, 1514, 1, 'guard', [0], 'skin'), z(1514, 1590, 1, 'guard', [0], 'abs'),
  z(1290, 1326, -1, 'guard', [0], 'belt'), z(1326, 1374, -1, 'rail', [9]), z(1374, 1390, -1, 'armco', [9]), z(1390, 1422, -1, 'wall', [10, 6]),
  z(1422, 1460, -1, 'armco', [9]), z(1520, 1570, -1, 'wall', [4, 10]),
];
/** The same for the look that favours tyres and steel. */
const STEEL: Zone[] = [
  z(1290, 1330, 1, 'rail', [4]), z(1330, 1374, 1, 'armco', [0]), z(1374, 1390, 1, 'armco', [0]), z(1390, 1414, 1, 'guard', [0], 'abs'),
  z(1414, 1462, 1, 'armco', [3]), z(1462, 1494, 1, 'wall', [4, 8]), z(1494, 1590, 1, 'guard', [0], 'abs'),
  z(1290, 1326, -1, 'guard', [0], 'belt'), z(1326, 1374, -1, 'wall', [1, 5]), z(1374, 1390, -1, 'armco', [9]), z(1390, 1460, -1, 'rail', [9]),
  z(1520, 1570, -1, 'armco', [4]),
];
/** Marshal posts of the stretch. */
const POSTS: [number, number][] = [[1440, -1], [1474, 1]];

const CONC = lin(0xa9a59e), WHITE = lin(0xc9c8c3), MARK = lin(0xa8231c), AMBER = lin(0xffa020);
type O = Omit<Inst, 'model' | 'a' | 'd'>;

export function layoutDeck(h: Host, pack: Pack, look: Look): Inst[] {
  const D = h.deck!, out: Inst[] = [], zones = look.impact === 'tyres' ? STEEL : ZONES;
  const size = (m: string) => pack.models[m]!.size[0];
  const put = (model: string, A: V3, B: V3, outward: V3, o: O) => {
    const fwd = dot(cross(outward, UP), sub(B, A)) > 0;
    out.push({ model, a: fwd ? A : B, d: fwd ? sub(B, A) : sub(A, B), ...o });
  };
  const up = (p: V3, y: number): V3 => [p[0], p[1] + y, p[2]];
  const at = (s: number, side: number): Station => { const o = up(h.out(s, side, 0), -0.02), q = h.out(s, side, 1); return { o, out: norm([q[0] - o[0], 0, q[2] - o[2]]), v: s }; };
  const off = (s: Station, e: number, y = 0) => up(add(s.o, s.out, e), y);

  // Light relative to the mean along the deck, keeping the side that faces the truss brighter.
  let mean = 0, cnt = 0;
  for (let s = 1300; s < 1580; s += 10) for (const side of [1, -1]) { mean += D.light(s, side); cnt++; }
  mean = Math.max(1e-3, mean / cnt);
  const light = (s: number, side: number) => {
    let e = 0; for (let k = -8; k <= 8; k += 4) e += D.light(s + k, side);
    return look.deck * Math.min(1.35, Math.max(0.7, 0.55 + 0.45 * (e / 5 / mean)));
  };
  const nearCue = (s: number, side: number, r: number) => h.cues.some((c) => c.side === side && Math.abs(c.s - s) < r);
  const zone = (s: number, side: number) => zones.find((q) => s >= q.s0 && s < q.s1 && q.side === side) ?? z(s, s + 1, side, 'wall', [4, 5]);
  /** Where the fence stands, outward from its usual place. */
  const backOf = (Z: Zone) => (Z.kind === 'guard' ? 0.22 : Z.kind === 'rail' ? 0.1 : 0.02);

  for (const R of D.runs) {
    const { side } = R, r = rng(Math.round(R.s0 * 7 + side));
    // Cut at zone ends and around the hop.
    const cuts = [R.s0];
    for (let s = R.s0; s < R.s1 - 0.01;) {
      const hop = D.rise(s + 2) > 0 || D.rise(s + 0.5) > 0;
      let step = hop ? 1.5 : (s < 1316 || s > 1515) && zone(s + 0.1, side).kind !== 'wall' ? 3 : 4;
      const Z = zone(s + 0.1, side);
      if (Z.s1 - s < step && Z.s1 - s > 1) step = Z.s1 - s;
      if (R.s1 - s - step < step * 0.5) step = R.s1 - s;
      s += step; cuts.push(s);
    }
    let run: { a: number; b: number; Z: Zone } | null = null;
    const flush = () => {
      if (!run) return;
      const guard = guardFor(look.impact, run.Z.g ?? 'abs'), dep = depthOf(guard);
      // The planter leaves little room, so the guard fills the wall's own band.
      guardRun(out, { at: (d) => at(d, side), d0: run.a, d1: run.b, guard, shift: dep - 0.18, rear: false, light: (d) => light(d, side), board: run.Z.b[0]!, r, shade: look.shade * 0.8 });
      run = null;
    };
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i]!, b = cuts[i + 1]!, s = (a + b) / 2, Z = zone(s, side), A = at(a, side), B = at(b, side), M = at(s, side);
      const j = Math.floor((s - Z.s0) / 4), grp = Math.floor(j / 5), board = Z.b[grp % Z.b.length]!;
      const o: O = { tint: mul(CONC, 0.9 + r() * 0.16), tint2: MARK, board, light: light(s, side) };
      const v = Math.floor(r() * 3), jog = (r() - 0.5) * 0.025;
      if (Z.kind === 'guard') { if (run && run.Z !== Z) flush(); if (run) run.b = b; else run = { a, b, Z }; } else flush();
      const hop = D.rise(s) > 0;
      if (Z.kind === 'armco') put(!hop && j % 8 >= 4 && j % 8 < 7 && b - a > 3.5 ? 'armcoB' : 'armco', A.o, B.o, M.out, { ...o, tint2: AMBER, k: 1.2 });
      else if (Z.kind === 'rail') {
        const w = { ...o, tint: mul(WHITE, 0.92 + r() * 0.1) };
        put(j % 5 === 2 && b - a > 3.5 ? `faced${v % 2}` : `cast${v % 2}`, off(A, jog), off(B, jog), M.out, w);
        put('rail', A.o, B.o, M.out, o);
      } else if (Z.kind === 'wall') put(j % 5 < 3 ? `faced${v % 2}` : `wall${v}`, off(A, jog), off(B, jog), M.out, o);
      else put(`wall${v}`, off(A, 0.45), off(B, 0.45), M.out, { ...o, sz: 0.4, sy: 1.0 });
      if (Z.kind !== 'guard' && look.shade > 0 && !hop) put('shade', off(A, 0, 0.12), off(B, 0, 0.12), M.out, { ...o, k: look.shade * 0.8 });

      if (look.fence) {
        const back = backOf(Z), y = Z.kind === 'armco' ? 0.1 : 0, FA = off(A, back, y), FB = off(B, back, y);
        const gate = POSTS.some(([p, k]) => k === side && p >= a && p < b);
        const f = gate ? 'fenceCG' : !nearCue(s, side, 5) && i % 7 === 3 ? 'fenceCP' : 'fenceC';
        put(f, FA, FB, M.out, o); put('fenceCMesh', FA, FB, M.out, { ...o, k: 0.9 });
      }
      // Close free ends.
      for (const [end, S, T] of [[i === 0 && a > 1300, A, B], [i + 2 === cuts.length, B, A]] as const) {
        if (!end) continue;
        const dir = norm([S.o[0] - T.o[0], 0, S.o[2] - T.o[2]]);
        if (Z.kind !== 'guard') put('wallCap', S.o, add(S.o, dir, 0.1), S.out, o);
        if (look.fence && dot(cross(S.out, UP), dir) > 0) { const p = off(S, backOf(Z)); put('postC', p, add(p, dir, 0.3), S.out, o); }
      }
    }
    flush();
  }

  for (const c of h.cues) {
    if (!D.runs.some((R) => R.side === c.side && c.s > R.s0 + 1 && c.s < R.s1 - 1)) continue;
    const brake = c.cell >= 16, model = brake ? 'brake' : 'chev', S = at(c.s, c.side), T = at(c.s + 1, c.side);
    const along = norm([T.o[0] - S.o[0], 0, T.o[2] - S.o[2]]), turn = brake ? 0.9 : 0.4;
    const face = norm(add(mul(S.out, -Math.cos(turn)), along, -Math.sin(turn)));
    const g = Math.max(light(c.s, c.side), look.deck * 0.9);
    out.push({ model, a: off(S, backOf(zone(c.s, c.side)) + (brake ? 0.1 : -0.1), 0.05), d: mul(cross(UP, face), size(model)), tint: CONC, tint2: AMBER, board: c.cell, light: g * (brake ? 0.8 : 1.1), k: 3 * g });
  }
  return out;
}
