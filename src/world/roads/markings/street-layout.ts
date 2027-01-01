// Stable, read-only view of what the markings layer paints on one edge, for other painters of street markings.
// Stations `s` run along the edge from a to b; offsets `lat` are metres left of that direction.
// Fields are only ever added; `STREET_LAYOUT_VERSION` changes if an existing field changes meaning.
import { spanBetween, stretchSide } from '../kit/fullerton-sections';
import { bbox } from '../kit/geom';
import { hasPavedMedian } from '../surface/sites';
import { busGaps, kerbLine, kerbProfile, type Kerb } from './edge-paint';
import { dividerSides } from './junction-paint';
import { projectOn, subtract, type Bus, type Dir, type EdgePlan, type Plan, type Span } from './plan';
import { DIVIDED_FORK, PAINT_SITES, type KerbLine } from './sites';

export type { KerbLine };
export const STREET_LAYOUT_VERSION = 1;

export interface LayoutPoint { x: number; y: number; z: number }

export interface KerbLayout {
  /** +1 left of a->b, -1 right */
  side: 1 | -1;
  /** line painted along this kerb */
  line: KerbLine;
  /** the kerb borders a median */
  median: boolean;
  /** width of that median in metres, 0 when there is none */
  medianWidth: number;
  /** the median is a bare concrete divider, as on bridges */
  medianPaved: boolean;
  /** stretches where no kerb closes this side, such as side-road mouths */
  open: Span[];
  /** [s, lat] of the built kerb every few metres */
  samples: [number, number][];
}

export interface BusLayout {
  dir: Dir;
  bus: Exclude<Bus, 'none'>;
  /** offset of the bus line */
  lat: number;
  /** stretches with a continuous line */
  solid: Span[];
  /** stretches with a broken line */
  broken: Span[];
  /** stretches with transverse ticks inside the lane */
  ticks: Span[];
}

export interface HatchLayout {
  /** 'divider' parts two flows, 'shoulder' fills the strip beside a kerb */
  kind: 'divider' | 'shoulder';
  s0: number; s1: number;
  /** lanes left of the hatched strip, counted from the left of a->b; 0 or the lane count for a shoulder */
  after: number;
  /** greatest width in metres */
  width: number;
  /** the two long sides in world space, paired point for point */
  sides: [LayoutPoint[], LayoutPoint[]];
}

export interface StreetLayout {
  edge: number;
  geo: string;
  /** lanes and lane width as painted */
  lanes: number;
  laneWidth: number;
  /** left kerb, then right kerb */
  kerbs: [KerbLayout, KerbLayout];
  bus: BusLayout[];
  hatches: HatchLayout[];
  /** continuous white lane dividers; `after` counts lanes from the left of a->b */
  dividers: { s0: number; s1: number; after: number; double: boolean }[];
  /** continuous centre line on a two-way edge */
  solidCentre: boolean;
  /** [s, lat] where the survey records hatching beside this edge */
  surveyedHatch: [number, number][];
}

const cache = new WeakMap<EdgePlan, StreetLayout>();
const plain = (p: LayoutPoint): LayoutPoint => ({ x: p.x, y: p.y, z: p.z });
const clip = (l: Span[], a: number, b: number): Span[] => l.map(([x, y]): Span => [Math.max(a, x), Math.min(b, y)]).filter(([x, y]) => y - x > 0.2);

/** Kerbs, medians, bus lines and hatching of one planned edge. */
export function streetLayout(pl: Plan, g: EdgePlan): StreetLayout {
  let out = cache.get(g);
  if (out) return out;
  const { e, t } = g, geo = e.geo[0] ?? '', site = PAINT_SITES[geo], stretch = stretchSide(e);
  const lanes = e.fwd.length + e.bwd.length, K: [Kerb, Kerb] = [kerbProfile(pl, g, 1), kerbProfile(pl, g, -1)];
  const n = Math.max(1, Math.ceil(e.length / 4));
  const kerb = (side: 1 | -1, k: Kerb): KerbLayout => {
    const median = (side === -1 && e.oneway && e.twin >= 0) || k.median;
    let w = 0;
    if (median) {
      const gaps = [0.25, 0.5, 0.75].map((f) => pl.road.medianGap(e.id, side, e.length * f)).filter((v) => v > 0 && Number.isFinite(v)).sort((a, b) => a - b);
      w = gaps.length ? gaps[gaps.length >> 1] : e.median || 0;
    }
    return {
      side, line: kerbLine(g, side, k), median, medianWidth: w, medianPaved: median && hasPavedMedian(e), open: clip(k.open, 0, e.length),
      samples: Array.from({ length: n + 1 }, (_, i): [number, number] => { const s = (e.length * i) / n; return [s, side * k.at(s)]; }),
    };
  };

  const bus: BusLayout[] = [];
  for (const a of g.app) {
    if (a.bus === 'none') continue;
    const d = a.dir, lo = Math.max(g.s0, Math.min(a.up, a.down)), hi = Math.min(g.s1, Math.max(a.up, a.down));
    let area = clip([[d === 1 ? site?.stopZone?.until ?? 0 : 0, hi]], lo, hi);
    const lead = stretch === 'west' ? spanBetween(e, 0, 49) : null;
    if (lead) area = subtract(area, [lead]);
    const solid = subtract(area, busGaps(pl, g, a)), broken = subtract(area, solid);
    const west = stretch === 'west' ? spanBetween(e, 84, 160) : null;
    bus.push({
      dir: d, bus: a.bus, lat: d === 1 ? e.split + (e.fwd.length - 1) * e.laneWidth : e.split - (e.bwd.length - 1) * e.laneWidth,
      solid, broken, ticks: g.ticks ? solid : west ? clip(solid, west[0], west[1]) : [],
    });
  }

  const hatches: HatchLayout[] = [];
  const shoulder = (s0: number, s1: number, side: 1 | -1, w: (s: number) => number) => {
    const k = K[side > 0 ? 0 : 1], m = Math.max(1, Math.ceil((s1 - s0) / 4)), A: LayoutPoint[] = [], B: LayoutPoint[] = [];
    for (let i = 0; i <= m; i++) {
      const s = s0 + ((s1 - s0) * i) / m;
      A.push(plain(t.pt(s, side * (k.at(s) - 0.3 - w(s))))); B.push(plain(t.pt(s, side * (k.at(s) - 0.3))));
    }
    hatches.push({ kind: 'shoulder', s0, s1, after: side > 0 ? 0 : lanes, width: Math.max(w(s0), w(s1)), sides: [A, B] });
  };
  const zone = site?.stopZone?.hatch;
  if (zone) { const [a, b0, w0, w1] = zone, b = Math.min(e.length, b0); shoulder(a, b, 1, (s) => w0 + ((w1 - w0) * (s - a)) / (b - a)); }
  if (stretch === 'west') for (const [u, side] of [[176, 1], [174, -1]] as const) { const q = spanBetween(e, u, 210); if (q) shoulder(q[0], q[1], side, () => 1.1); }
  if (geo === DIVIDED_FORK.main) {
    const slip = g.ends[0].j?.arms.map((m) => pl.edge(m.edge)).find((q) => q?.e.geo[0] === DIVIDED_FORK.slip);
    if (slip) { const { L, R, W } = dividerSides(g, slip); hatches.push({ kind: 'divider', s0: 0, s1: 40, after: lanes, width: Math.max(...W), sides: [L.map(plain), R.map(plain)] }); }
  }

  const r = bbox(e.pts, 3), reach = e.width / 2 + 3, surveyedHatch: [number, number][] = [];
  if (e.grade === 'ground') for (const [x, z] of pl.hatchPoints({ minX: r.minX - reach, maxX: r.maxX + reach, minZ: r.minZ - reach, maxZ: r.maxZ + reach })) {
    const h = projectOn(t, x, z);
    if (h.dist < reach) surveyedHatch.push([h.s, h.lat]);
  }

  out = {
    edge: e.id, geo, lanes, laneWidth: e.laneWidth, kerbs: [kerb(1, K[0]), kerb(-1, K[1])], bus, hatches,
    dividers: g.dividers.map((v) => ({ s0: v.s0, s1: Math.min(v.s1, g.s1), after: v.after, double: v.dbl })),
    solidCentre: e.fwd.length > 0 && e.bwd.length > 0 && (g.solidCentre || g.rank >= 3 || e.fwd.length > 1 || e.bwd.length > 1),
    surveyedHatch,
  };
  cache.set(g, out);
  return out;
}

/** Offset of the built kerb at station s. */
export function kerbAt(k: KerbLayout, s: number): number {
  const l = k.samples, last = l.length - 1, u = Math.min(last - 1e-6, Math.max(0, (s / (l[last][0] || 1)) * last)), i = Math.floor(u);
  return l[i][1] + (l[i + 1][1] - l[i][1]) * (u - i);
}
