// Ground-level beds and standing onlookers behind the open edges, in place of raised planters, terraces and roofs.
import { M } from '../../../lookdev/stretch/dress/geo';
import type { Edge } from '../street-c/edge';
import * as K from '../street-c/parts';

type Kind = NonNullable<K.BedOpts['kind']>;

const base: K.Style = { wall: M.concrete, wallHex: 0x8a867e, capHex: 0x9c988e, rail: 0x2f5a44, post: 0x80868a, roof: 0x8e908e, soffit: 0xc8c8c2, trim: 0xc8cac8, cloth: [0x3a3c40], beds: [1, 4, 3], accents: ['ixora', 'fern-clump', 'ti-plant', 'broadleaf-cluster'] };
const FIELD: K.Style = { ...base, beds: [0, 3, 2], accents: ['heliconia', 'heliconia', 'heliconia', 'ti-plant', 'heliconia', 'fern-clump'] };

class Side {
  n: number;
  constructor(readonly E: Edge, readonly st: K.Style, readonly fill: number) { this.n = E.side > 0 ? 0 : 1; }

  /** Free runs of a band just behind the edge. */
  private band(a: number, b: number, want: number, least: number, from = 0) {
    const E = this.E, e0 = Math.max(E.front(a, b) + 0.15, from), d = Math.min(want, E.minRoom(a, b) - 0.2 - e0);
    if (d < least) return null;
    E.lift = E.P.dy((a + b) / 2, E.side, e0 + d / 2);
    return { e0, d, runs: E.runs(a, b, e0, e0 + d, 2.5) };
  }

  /** Planting at kerb height. Returns its outer edge. */
  bed(a: number, b: number, kind: Kind = 'mixed', depth = 2, h = 0.75, from = 0) {
    // A strip of clear ground keeps the planting off the railing.
    const E = this.E, F = this.band(a, b, depth, 1.0, Math.max(from, E.front(a, b) + 0.6));
    if (!F) return from;
    for (const [u, v] of F.runs) {
      const e0 = F.e0, e1 = F.e0 + F.d;
      // A shallow mound of soil, so the planting meets the ground without a wall.
      E.sweep(E.o.pen().m(M.soil, 0x4a3c2e), u, v, [[e0, -0.15], [e0 + 0.25, 0.08], [e1 - 0.25, 0.08], [e1, -0.15]], 3, [0.7, 0.9, 0.9, 0.7], true);
      K.sow(E, u + 0.2, v - 0.2, e0 + 0.1, e1 - 0.1, 0.02, this.st, { hedge: h, kind, v: this.n++ });
      E.strip(u, v, e0, e1);
    }
    return F.runs.length ? F.e0 + F.d : from;
  }

  /** Onlookers standing on the ground or on low stone steps. */
  fans(a: number, b: number, rows = 3, from = 0, steps = false) {
    const E = this.E, F = this.band(a, b, steps ? (from > 3.5 ? 2.9 : 1.95) : rows * 0.8 + 1.1, 0.9, from);
    if (!F) return;
    for (const [u, v] of F.runs) {
      if (steps && F.d >= 1.9 && v - u >= 4) { K.terrace(E, u, v, F.e0, F.d >= 2.85 && F.e0 > 3.5 ? 3 : 2, this.st, { y: 0.25, fill: this.fill + 0.15 }); continue; }
      K.crowd(E, u, v, F.e0 + 0.45, 0, Math.max(1, Math.min(rows + 1, Math.floor(F.d / 0.8))), this.fill, 0.8);
      E.strip(u, v, F.e0, F.e0 + F.d);
    }
  }

  /**
   * Fill the ground across a closed junction, where there is no frontage behind to keep in view: open stone
   * steps in the nearest free band, or a planted tub where the ground is shallow.
   */
  across(a: number, b: number, from = 0, y = 0.6) {
    const E = this.E, start = Math.max(E.front(a, b) + 0.15, from);
    for (const d of [2.85, 1.9, 1.3]) for (let e = start; e < start + 6; e += 0.5) {
      const runs = E.runs(a, b, e, e + d, 3);
      if (runs.reduce((m, [u, v]) => m + v - u, 0) < (b - a) * 0.4) continue;
      E.lift = E.P.dy((a + b) / 2, E.side, e + d / 2);
      for (const [u, v] of runs) {
        if (d > 1.5 && v - u >= 4) { K.terrace(E, u, v, e, Math.round(d / 0.95), this.st, { y, fill: this.fill + 0.15 }); continue; }
        K.planter(E, u, v, e, e + d, this.st, { h: 0.6, hedge: 0.95, kind: 'bloom', v: this.n++ });
        E.strip(u, v, e, e + d);
      }
      return e + d;
    }
    return from;
  }

  /** A bed with onlookers behind it. */
  both(a: number, b: number, kind: Kind = 'mixed', depth = 1.6, from = 0, steps = false) {
    const e = this.bed(a, b, kind, depth, kind === 'bloom' ? 0.85 : 0.7, from);
    this.fans(a + 0.5, b - 0.5, 3, e ? e + 0.4 : from, steps);
  }
}

export type VergeSide = Side;
type Lay = (L: Side, R: Side) => void;

export const LAYS: Record<string, Lay> = {
  canal(L, R) {
    L.fans(12, 26, 3, 4, true); L.fans(27, 40, 3, 4, true);
    L.fans(52, 66, 3, 4, true);
    L.bed(68, 100, 'mixed', 2.8, 0.8);
    L.fans(70, 100, 3, 5.5);
    L.fans(101, 113, 3, 0, true);
    L.both(114, 124);
    L.bed(160, 181, 'hedge', 1.6, 0.7);
    R.fans(12, 24, 3, 4); R.fans(28, 50, 3, 4, true); R.fans(51, 59, 2, 4);
    R.bed(68, 83, 'hedge', 1.8, 0.7);
    R.fans(84, 94, 3, 0, true);
    R.bed(95, 106, 'hedge', 1.4, 0.6);
    R.both(108, 122, 'mixed', 1.6, 0, true);
    R.both(125, 139);
    R.bed(140, 150, 'hedge', 1.6, 0.7);
    R.both(151, 170, 'mixed', 1.6, 0, true);
    R.fans(171, 181, 3);
  },
  merchant(L, R) {
    L.bed(694, 712, 'hedge', 1.4, 0.7); L.fans(713, 721, 3); L.bed(722, 741, 'bloom', 1.6, 0.8);
    L.fans(756, 765, 3, 0, true);
    L.both(766, 786, 'mixed', 1.6, 4.2, true); L.both(790, 806, 'hedge', 1.6, 3.5, true); L.both(824, 842, 'mixed', 1.6, 3, true);
    R.across(659, 668.5, 0, 0.5);
    R.across(669, 676, 3.4, 0.7);
    const back = R.across(676.5, 683.5, 2.5, 0.6); R.across(676.5, 683.5, Math.max(6.4, back + 0.3), 1.0);
    R.across(684, 690, 3, 0.8);
    R.both(690, 704, 'mixed', 1.4, 0, true);
    R.both(705, 731, 'hedge', 1.6, 0, true);
    R.both(733, 751);
    R.both(766, 787, 'mixed', 1.8, 2.6, true); R.both(793, 812, 'mixed', 1.8, 0, true);
    R.both(813, 828); R.both(829, 844, 'mixed', 1.8, 0, true);
  },
  meadows(L, R) {
    L.both(1028, 1048, 'bloom', 1.8, 0, true);
    L.both(1076, 1092, 'bloom', 1.6, 0, true);
    L.fans(1124, 1137, 3, 1.5);
    L.fans(1152, 1162, 3);
    L.both(1173, 1188, 'bloom');
    L.bed(1195, 1206, 'bloom', 2.2, 0.9); L.both(1207, 1222, 'bloom', 1.8, 0, true);
    L.both(1236, 1262, 'bloom', 1.8, 0, true); L.both(1274, 1294, 'bloom', 1.8, 0, true);
    R.bed(1028, 1052, 'bloom', 2.2, 0.9);
    R.both(1054, 1084, 'bloom', 1.8, 0, true);
    R.both(1085, 1104, 'bloom', 1.8, 0, true);
    R.fans(1107, 1118, 3, 3, true);
    R.bed(1119, 1136, 'bloom', 2, 0.9);
    R.fans(1120, 1134, 3, 4.5);
    R.fans(1158, 1172, 3, 1.5, true);
    R.both(1173, 1184, 'bloom');
    R.both(1238, 1268, 'bloom', 1.8, 0, true); R.bed(1269, 1280, 'bloom', 2.2, 0.9); R.both(1281, 1294, 'bloom', 1.8, 0, true);
  },
};

/** Lay the open treatment of a roadside stretch. False when there is none. */
export function layVerge(id: string, L: Edge, R: Edge) {
  const lay = LAYS[id];
  if (!lay) return false;
  const field = id === 'meadows', st = field ? FIELD : base, fill = field ? 0.95 : 1.15;
  lay(new Side(L, st, fill), new Side(R, st, fill));
  return true;
}
