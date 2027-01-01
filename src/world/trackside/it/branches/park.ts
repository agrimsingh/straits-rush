// The Telok Ayer Park Cut on chinatown-sprint, across the planted ground between Maxwell Road and Cecil Street.
// Dressed like that ground: clipped hedges behind low kerbs, a single green rail and lit bollards.
import type { SpeciesId } from '../../../vegetation/core/api';
import type { V3 } from '../../geo';
import type { Dressing } from './build';
import { APART, nose } from '../cecil-rails/flag';
import { clearOf, edgeCut, edges, faceBack, groundOn, outside, put, stretch } from './common';
import { bollard, chevronBoard, drift, kerb, planter, rails, sow, stoneWall, streetKerb, verge, type Bed } from './edges';
import { M, WARM, type B, type Line, type Works } from './kit';
import { bench, lampPost, linkway, totem } from './pieces';
import type { Branch } from './site';

const MIX: SpeciesId[] = ['ixora', 'fern-clump', 'heliconia', 'broadleaf-cluster', 'ti-plant'];

export function park(S: Branch): Dressing {
  const sand = S.pi.p.samples.filter((q) => q.surface === 'sand'), s0 = sand[0]?.s ?? 30;
  // The Cecil Street works plant the verge where the cut rejoins.
  const end = S.env.has('roads-it:cecil-bake') ? 111 : S.len;
  const g1 = Math.min(end - 3, S.clearAt(S.join, 3, -1));
  const stop = (side: number) => (side === S.outer ? end : S.join);
  const green = M.paint(0x3e6a50, 0.5), dark = M.paint(0x34373a, 0.5);
  return {
    label: { id: S.id, side: S.outer, scheme: { bg: '#2e3a34', fg: '#eeece6', acc: '#d8c890' } },
    cuts: [edgeCut(S, s0, end, { side: S.outer, e1: 1.0, h1: 1.7 }), edgeCut(S, s0, S.join + 2, { side: S.inner, e1: 1.0, h1: 1.7 }), ...S.stockCuts()],
    build(w: Works) {
      const glow = (p: V3) => w.lamp(p, 5, 0.45);
      edges(w, S, (side) => [s0, stop(side)], (r, i, draw) => {
        const s = (r.s0 + r.s1) / 2, l = r.line, room = S.roomOn(r, 2.8), bend = outside(S, s, r.side), g = groundOn(S, l);
        const post = (b: B, q: Line, d: number, e: number) => {
          bollard(b, q.at(d, e, 0.1), { m: dark, h: 0.95, r: 0.11, lamp: WARM });
          if (b.fine) { w.lamp(q.at(d, e - 0.5, 1.1), 6, 0.6); w.halo(q.at(d, e, 0.9), WARM, 0.55, 0.3); }
        };
        // The nose where the cut rejoins Cecil Street stays open when that street's verges are.
        const freed = end < S.len && r.side === S.inner && s > S.join - 30 ? nose.mode : 'keep';
        const rail = (b: B, f: (q: B) => void) => { if (freed === 'keep') f(b); };
        const apart = (f: (q: B) => void) => { if (freed === 'dev') w.draw(APART, 100 + i, f); };
        if (room < 1.3) {
          const wall = { h: 0.45, d: 0.4, stone: 0x8a8680, cap: 0xa8a49c, lamp: WARM, onLamp: glow, seed: i };
          draw((b) => stoneWall(b, l, freed === 'keep' ? { ...wall, rail: green } : wall));
          apart((b) => rails(b, l, { m: green, h: 0.45, n: 2, y: 0.45, e: 0.2, r: 0.028, bay: 1.6, low: 0.22 }));
          return;
        }
        if (w.open) {
          // A clipped hedge at kerb level behind the single green rail of the path to the station.
          const railed = bend || i % 2 === 0 || S.crowdOn(r) > 0.3;
          const one = (b: B) => rails(b, l, { m: green, h: 0.78, n: 1, y: 0.14, e: 0.45, r: 0.04, bay: 2.2 });
          if (railed) apart(one);
          draw((b) => {
            streetKerb(b, l, 0.18, 0.8);
            verge(b, l, 0.3, Math.min(room, 2.0), 0.14, M.soil(0x6a4a36));
            if (railed) rail(b, one);
            else for (let d = 2; d < l.length - 0.5; d += 4.5) post(b, l, d, 0.55);
          });
          w.hedge('hedge-low', l, 0.2, l.length - 0.2, 1.15, 0.1, 0.95, 1.0, i % 2);
          if (room > 2.4) drift(w, l, 0.5, l.length - 0.5, 1.9, 2.2, g, 1.1, MIX, i, null);
          w.strip(l, 0.3, 1.8);
          return;
        }
        // Low grey planters with clipped hedges and flowering shrubs, after the beds of Telok Ayer Green.
        const D = Math.min(room, 2.0), gap = l.length > 9 ? 2.4 : 0, body = gap ? l.slice(0, l.length - gap) : l;
        const bed: Bed = { h: 0.45, d: D, stone: 0x8e8a84, cap: 0xb0aca4, course: 0.22, lamp: WARM, onLamp: glow, seed: i, seat: i % 2 ? M.stone(0xb0aca4, 0) : undefined };
        draw((b) => {
          planter(b, body, bed);
          if (bend || i % 2 === 0) rails(b, body, { m: green, h: 0.55, n: 1, y: bed.h, e: 0.1, r: 0.035 });
          if (gap) {
            const q = l.slice(l.length - gap, l.length);
            kerb(b, q, { a: 0xb0aca4, h: 0.14 });
            verge(b, q, 0.28, D, 0.11, M.slabs(0xb4b0a6, 0.6));
            for (const d of [0.6, 1.8]) post(b, q, d, 0.6);
          }
        });
        sow(w, body, bed, i % 3 === 1 ? 'bloom' : i % 3 === 2 ? 'mixed' : 'hedge', 0.85, MIX, i, [2, 0, 3][i % 3]);
        w.strip(l, 0, D);
      }, { step: 14, clear: 0.7 });
      for (let s = s0 + 4, k = 0; s < end; s += 12, k++) w.lamp(S.out(s, k % 2 ? 1 : -1, -1.5, 2.4), 10, 0.45);

      for (const q of S.cues) put(w, S, q.s, q.f, (b, f) => chevronBoard(w, b, f, q.dir));

      const x = clearOf(S, g1 - 14, S.outer);
      put(w, S, x, faceBack(S, x, S.outer, 2.9, 30), (b, f) => totem(w, b, f, w.signs.exit[S.id]!, { h: 2.3 }));

      for (let s = S.start + 10, k = 0; s < g1 - 20; s += 22, k++) {
        const sd = k % 2 ? S.inner : S.outer, q = S.spot(s, sd, 2.7, 0.4, { reach: 6, more: 3 });
        if (q && !S.nearLamp(q.s, sd, 8)) put(w, S, q.s, q.f, (b, f) => lampPost(w, b, f));
      }

      if (!w.open) {
        // One short covered walkway beside the path, where the ground is open.
        for (const sd of [S.inner, S.outer]) {
          const s = stretch(S, sd, S.start + 10, g1 - 14, 14, 4.2, 6.6, { road: true });
          if (s === null) continue;
          const feet: V3[] = [], out: V3[] = [];
          for (let k = 0; k < 5; k++) { feet.push(S.down(S.out(s + k * 3.5, sd, 5.4))); out.push(S.dir(s + k * 3.5, sd)); }
          for (const p of feet) S.take(p, 2);
          const l = S.edge(s, s + 14, sd, 5.4).line, y = groundOn(S, l)(7, 0);
          w.strip(l, -1.4, 1.4);
          w.draw(S.key(s + 7), 21, (b) => { verge(b, l, -1.3, 1.3, y + 0.12, M.slabs(0xa8a49c, 0.6), y - 0.5); linkway(w, b, feet, out, { lit: true, post: M.paint(0x5e6266, 0.5) }); });
          for (const k of [1.5, 2.5]) put(w, S, s, S.stand(s + k * 3.5, sd, 6.1), (b, f) => bench(b, f, 1.8));
          break;
        }
        for (const [s, sd] of [[S.start + 8, S.outer], [S.start + 40, S.inner], [g1 - 26, S.outer]] as const) {
          const q = S.spot(s, sd, 4.2, 1.6, { reach: 9, more: 4 });
          if (!q) continue;
          const l = S.edge(q.s - 3, q.s + 3, sd, q.e - 1).line;
          drift(w, l, 0, l.length, 0, 1.6, groundOn(S, l), 0.9, MIX, s);
        }
      }
    },
  };
}
