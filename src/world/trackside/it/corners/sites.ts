// The corners that get a set piece, and what each one holds. Pieces go on closed junction asphalt and bare ground.
import { layCommerce } from '../commerce-corner/live';
import type { Corner } from './layout';
import type { Variant } from './plan';

export interface Site {
  id: string;
  /** Any station inside the corner. */
  at: number;
  /** Number on the turn plate, and the first sponsor. */
  turn: number; k: number;
  lay(C: Corner, v: Variant): void;
}

interface Opts { head?: number; w?: number; rows?: number; e?: number; guard?: number; H?: number; before?: number; after?: number; from?: number; to?: number; y0?: number; low?: boolean; len?: number; late?: boolean; kind?: 'tyres' | 'energy' | 'mix'; w2?: number; rows2?: number; far?: number; stack?: number; ge?: number; bare?: boolean }

/** One headline piece just past where the approach points, flanked by a tower and a second piece. `low` keeps everything under the tree line. */
function standard(C: Corner, v: Variant, o: Opts = {}) {
  const head = o.head ?? C.at(0.58), w = o.w ?? 20, rows = o.rows ?? 7, e = o.e ?? 4, H = o.H ?? 5.5, Y = C.Y, y0 = o.y0 ?? 2.4;
  const A = (v === 'stands' ? o.before : o.before || undefined) ?? head - 16, B = o.after ?? head + 18, g0 = o.from ?? C.at(0.1), g1 = o.to ?? C.at(0.95);
  if (v === 'stands') {
    C.deck(head, w, rows, { e, y0, turn: 0.45, header: !o.low && !o.bare, back: Y.brand(1) });
    if (A) C.tower(A, H, { e, plate: C.plate, crew: 'tv', roof: !o.low });
    if (o.w2 !== 0) C.deck(B, o.w2 ?? w * 0.7, o.rows2 ?? rows - 2, { e, y0: y0 - 0.4, turn: 0.3, key: Y.brand(3), back: Y.brand(3) });
    if (!o.low && o.far !== 0) C.tower(o.far ?? B + 12, A ? H - 1 : H, A ? { e, plate: 'mp', crew: 'marshal', flag: Y.k + 2 } : { e, plate: C.plate, crew: 'tv' });
    C.guard(g0, g1, o.ge ?? 1.0, o.kind ?? 'tyres', o.guard ?? 3, { len: o.len, n: o.stack });
  } else {
    if (o.low) {
      C.deck(head, w, rows, { e, y0, turn: 0.5, back: Y.brand(4) });
      C.tower(A, H, { e, plate: C.plate, crew: 'tv' });
      C.hoard(B, 10, 1.6, 1.8, [Y.brand(), Y.brand(3)], { e, turn: 0.4, aspect: 4 });
      C.marshal(B + 12, { e });
    } else {
      C.gate(head, w * 0.8, rows - 1, H + 1.5, { e, y0, turn: 0.5, key: 'g' + (Y.k % 4) });
      const keys = ['h' + (Y.k % 8), 'h' + ((Y.k + 3) % 8)];
      if (o.late) { C.hoard(B + 2, 10, 2.5, 2.2, keys, { e, turn: 0.5 }); C.marshal(A, { e }); }
      else { C.hoard(A - 4, 10, 2.5, 2.2, keys, { e, turn: 0.7 }); C.gallery(B + 2, 12, { e, turn: 0.35, roof: true }); }
    }
    C.guard(g0, g1, 1.0, 'energy', o.guard ?? 3, { len: o.len });
  }
}

export const ROUTES: Record<string, { title: string; fill: number; sun: number; bounce: number; sites: Site[] }> = {
  'skyline-glide': {
    title: 'Skyline Leap', fill: 1.25, sun: 0.95, bounce: 0.22,
    sites: [
      { id: 'straits', at: 568, turn: 2, k: 0, lay: (C, v) => standard(C, v, { w2: 18, rows2: 6, after: 594, far: 0 }) },
      { id: 'commerce', at: 758, turn: 3, k: 3, lay: (C, v) => { if (!layCommerce(C)) standard(C, v, { head: 768, before: 0, after: 788, w2: 18, rows2: 6 }); } },
    ],
  },
};
