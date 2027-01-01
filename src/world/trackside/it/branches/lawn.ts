// The Downtown Lawn Cut on skyline-glide, across the grass inside the Central Boulevard corner.
// Dressed like the streets around it: black and white kerbs, clipped hedges, pale stone planters and steel bollards.
import type { SpeciesId } from '../../../vegetation/core/api';
import type { Dressing } from './build';
import { clearOf, edgeCut, edges, faceBack, groundOn, leaves, outside, put, stretch } from './common';
import { balls, bollard, chevronBoard, drift, kerb, planter, precast, rails, sow, stoneWall, streetKerb, verge, type Bed } from './edges';
import { M, facing, sect, unit, type Works } from './kit';
import { bench, totem, trough } from './pieces';
import type { Branch } from './site';

const MIX: SpeciesId[] = ['ixora', 'fern-clump', 'heliconia', 'ixora', 'ti-plant', 'broadleaf-cluster'];
const STONE = 0xa8a498, CAP = 0xc4c0b4;

export function lawn(S: Branch): Dressing {
  // The Straits View stretch dresses the main road where the cut leaves it.
  const a = leaves(S, 1.5), z = S.len;
  const g1 = S.clearAt(S.join, 3.2, -1);
  const steel = M.steel(0xb4b8bc, 0.55, 0.35);
  return {
    label: { id: S.id, side: S.outer, scheme: { bg: '#2c4a3c', fg: '#eeece6', acc: '#d8c890' } },
    cuts: [edgeCut(S, a, z, { side: S.outer }), edgeCut(S, S.fork - 2, S.join + 2, { side: S.inner }), ...S.stockCuts()],
    build(w: Works) {
      edges(w, S, (side) => (side === S.outer ? [a, z] : [S.fork, S.join]), (r, i, draw) => {
        const s = (r.s0 + r.s1) / 2, l = r.line, bend = outside(S, s, r.side), room = S.roomOn(r, 3.2), g = groundOn(S, l);
        // A planted bed stands right behind the first stretch of the outer edge, and the gate's bollards line its lead-in.
        const lead = S.leadIn(s, r.side) || (r.side === S.outer && s < 62);
        const tight = lead || room < 1.4;
        w.verges.push({ S, side: r.side, s0: r.s0, s1: r.s1, depth: 0.8 });
        const stood = w.verges[w.verges.length - 1]!;
        if (tight) {
          draw((b) => {
            streetKerb(b, l);
            if (!S.leadIn(s, r.side) && !w.open) stoneWall(b, l, { e: 0.3, h: 0.45, d: 0.4, stone: STONE, cap: CAP, course: 0.3, rail: steel, seed: i });
            else if (!S.leadIn(s, r.side)) rails(b, l, { m: steel, h: 0.8, n: 2, y: 0.18, low: 0.4, e: 0.16 });
          });
          return;
        }
        if (w.open) {
          draw((b) => {
            if (bend) { precast(b, l, { h: 0.8, c: 0xa8a49c, stripes: 0xb8963c, seed: i }); return; }
            streetKerb(b, l);
            verge(b, l, 0.3, 1.9, 0.12, M.soil(0x5a4636));
            if (i % 2 === 0) for (let d = 1.2; d < l.length - 0.8; d += 2.4) bollard(b, l.at(d, 0.6, 0.1), { m: steel, h: 0.95, r: 0.13 });
          });
          const e = bend ? 1.15 : i % 2 === 0 ? 1.35 : 0.95;
          if (bend || i % 2 === 0) w.hedge('hedge-low', l, 0.2, l.length - 0.2, e, bend ? g(l.length / 2, e) : 0.08, bend ? 1.15 : 0.9, 0.9, i % 2);
          else balls(w, l, 0.2, l.length - 0.2, e + 0.1, () => 0.08, 0.95, i);
          const deep = room > 2.6 && !bend;
          if (deep) w.hedge('hedge-low', l, 0.5, l.length - 0.5, e + 1.0, g(l.length / 2, e + 1), 1.15, 0.9, (i + 1) % 2);
          stood.depth = e + (deep ? 1.5 : 0.6);
          w.strip(l, 0.3, Math.min(room, e + 1.4));
          return;
        }
        // Pale stone planters with a seat along the front, broken by gaps for bollards.
        const D = Math.min(room, bend ? 2.6 : 2.1), gap = l.length > 9 ? 2.6 : 0, body = gap ? l.slice(0, l.length - gap) : l;
        const bed: Bed = { h: 0.5, d: D, stone: STONE, cap: CAP, course: 0.4, seat: M.stone(CAP, 0), seed: i };
        const rear: Bed | null = bend && D > 2.3 ? { h: 0.85, d: D - 1.3, e: 1.3, stone: STONE, cap: CAP, course: 0.4, seed: i + 3 } : null;
        draw((b) => {
          planter(b, body, bed);
          if (rear) planter(b, body.slice(0.3, body.length - 0.3), rear);
          if (gap) {
            const q = l.slice(l.length - gap, l.length);
            kerb(b, q, { a: CAP, h: 0.16 });
            verge(b, q, 0.28, D, 0.13, M.slabs(0xb0aca2, 0.6));
            for (const d of [0.7, 1.9]) bollard(b, q.at(d, 0.6, 0.12), { m: steel, h: 0.95, r: 0.13 });
          }
        });
        if (rear) {
          w.hedge('hedge-low', body, 0.2, body.length - 0.2, 0.88, 0.36, 0.6, 0.8, i % 2);
          sow(w, body.slice(0.3, body.length - 0.3), rear, 'hedge', 0.75, MIX, i + 1);
        } else sow(w, body, bed, i % 3 === 1 ? 'bloom' : i % 3 === 2 ? 'mixed' : 'hedge', 0.8, MIX, i, [0, 3, 1][i % 3]);
        w.strip(l, 0, D);
        stood.depth = D;
      }, { step: 14, clear: 0.7 });

      for (const q of S.cues) {
        // Stand the board behind the planting, angled so that neither post reaches back into it.
        const e = w.open ? 2.3 : 3.4, f = S.beside(q.s, q.side, e, 0.85);
        f.o = S.down(f.o);
        put(w, S, q.s, f, (b, g) => chevronBoard(w, b, g, q.dir, { y: w.open ? 1.7 : 2.0 }));
      }

      const x = clearOf(S, g1 - 16, S.outer);
      put(w, S, x, faceBack(S, x, S.outer, 3.0, 30), (b, f) => totem(w, b, f, w.signs.exit[S.id]!, { h: 2.3 }));

      if (!w.open) {
        // Low stone terraces with grass strips and dark planters, after The Lawn beside this corner.
        const len = 16, s0 = stretch(S, S.outer, S.start + 14, g1 - 20, len, 3.4, 7.5);
        if (s0 !== null) {
          const l = S.edge(s0, s0 + len, S.outer, 3.2).line, y = groundOn(S, l)(len / 2, 2);
          w.draw(S.key(s0 + len / 2), 7, (b) => {
            for (let k = 0; k < 3; k++) {
              const e = k * 1.5, top = y + 0.3 + k * 0.3;
              unit(b, l, k * 0.8, len - k * 0.8, sect(e, 4.6, y - 0.5, top, 0.02), [M.stone(CAP, 0), M.stone(CAP, 0), M.slabs(0xb8b4aa, 0.75), M.stone(CAP, 0), M.stone(CAP, 0)], { step: 4 });
            }
            for (const d of [3.4, len - 3.4]) trough(w, b, facing(l, d, 3.85, y + 0.9), 2.6, { h: 0.5, d: 1.0 });
          });
          w.strip(l, 0, 4.8);
          for (let d = 0; d <= len; d += 4) S.take(S.out(s0 + d, S.outer, 5.5), 2.6);
        }
        for (const [s, sd] of [[S.start + 12, S.inner], [S.start + 30, S.inner], [S.start + 44, S.inner], [g1 - 30, S.outer]] as const) {
          const q = S.spot(s, sd, 5, 1.8, { reach: 9, more: 4 });
          if (!q) continue;
          const l = S.edge(q.s - 3, q.s + 3, sd, q.e - 1).line;
          drift(w, l, 0, l.length, 0, 1.8, groundOn(S, l), 0.9, MIX, s);
        }
        for (const s of [S.start + 20, S.start + 36]) {
          const q = S.spot(s, S.inner, 3.6, 1.2, { reach: 9, more: 3 });
          if (q) put(w, S, q.s, q.f, (b, f) => bench(b, f), 1.2, 0.5);
        }
      }
    },
  };
}
