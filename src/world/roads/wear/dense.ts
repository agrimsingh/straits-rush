// Scanned decals along every road, weighted by district.
import { spanBetween, stretchSide } from '../kit/fullerton-sections';
import { clamp, hash, inRect, lerp, rng, signedArea, type Frame } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import type { RoadEdge } from '../kit/types';
import { inStretch } from '../materials/stretch';
import { Zone, zoneOf, ZONES, type ZoneStyle } from '../materials/zones';
import { D } from './decals';
import { K } from './kinds';
import { bedAt, centre, gridHeading, lanes, nearRace, offRoad, pavedAt, raceField, roadside, standingIn, type Dir } from './road';

export type Col = [number, number, number, number];
export interface Row { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; v: number; c: Col; ok: boolean }
export interface DensePlan { busy: boolean; e: RoadEdge; seed: number; skip: [number, number][]; s0: number; s1: number; lo: number; hi: number; stops: { s: number; dir: Dir; k: number }[]; parked: { s: number; dir: Dir; k: number }[] }
export interface Sink {
  ctx: TileCtx;
  strip(kind: number, p: number, u0: number, u1: number, rows: Row[], whole?: boolean): void;
  y(e: RoadEdge, x: number, z: number, y: number, busy: boolean): number | null;
}

const ROAD = 0.1;
const col = (k: number, base = ROAD): Col => [k, base, 0, 0];

/** Hand-fitted sections seen in the reference photos, as world points along the bus lane. */
const FITTED: { from: [number, number]; to: [number, number]; tone: number }[] = [
  // pale, worn bus-lane section north of the Fullerton stop
  { from: [52, -311], to: [59.5, -332], tone: 1 },
];

type Mix = Partial<Pick<ZoneStyle, 'repairs' | 'cracks' | 'grime' | 'leaves' | 'stains'>>;
/** Character of streets on the race routes and other busy roads. */
const STREETS: [RegExp, Mix][] = [
  // tree-lined civic and bay avenues; their resurfaced tarmac shows wheel tracks but almost no cracking
  [/^(Esplanade Drive|Connaught Drive|St Andrew's Road|Stamford Road|Bras Basah Road|Nicoll Highway)$/, { leaves: 1.8, repairs: 0.5, cracks: 0.3 }],
  [/^(Raffles Avenue|Raffles Boulevard|Temasek Avenue|Sheares Avenue|Republic Boulevard)$/, { leaves: 1.3, grime: 1.1, cracks: 0.4 }],
  [/^(Bayfront Avenue|Central Boulevard|Marina Boulevard)$/, { repairs: 0.5, cracks: 0.4, stains: 0.8 }],
  // newer, emptier roads in Marina South
  [/^(Straits View|Commerce Street|Park Street|Marina View|Marina Way)$/, { repairs: 0.4, cracks: 0.4, grime: 0.6, stains: 0.4 }],
  // heavy commuter corridors
  [/^(Shenton Way|Robinson Road|Cecil Street|Anson Road|Raffles Quay|Eu Tong Sen Street|New Bridge Road|Victoria Street|North Bridge Road)$/, { grime: 1.5, stains: 1.4 }],
  // old shophouse streets
  [/^(South Bridge Road|Cross Street|Maxwell Road|Telok Ayer Street|Tanjong Pagar Road|Neil Road|Boon Tat Street)$/, { repairs: 1.6, cracks: 1.5, stains: 1.8, grime: 1.4 }],
  [/^(South Canal Road|North Canal Road|Upper Hokien Street|Upper Pickering Street|Merchant Road|Circular Road|Upper Circular Road)$/, { repairs: 1.7, cracks: 1.7, stains: 1.5, leaves: 0.6 }],
];

export function styleOf(e: RoadEdge): ZoneStyle {
  if (inStretch(e.pts[0], e.pts[2])) return ZONES[Zone.fullerton];
  const base = ZONES[zoneOf(e.district)], hit = e.name ? STREETS.find(([re]) => re.test(e.name!)) : undefined;
  return hit ? { ...base, ...hit[1] } : base;
}

const fitted = (e: RoadEdge) => inStretch(e.pts[0], e.pts[2]);

/** Decal density for the tier. During a race, medium spends its decals where the chase camera looks. */
export function density(ctx: TileCtx, e: RoadEdge): number {
  if (fitted(e)) return 1;
  const seen = nearRace(ctx.clear);
  let by = false;
  if (seen) for (let k = 0; k < e.pts.length && !by; k += 3) by = seen(e.pts[k], e.pts[k + 2]);
  // Higher tiers keep the same amount of wear everywhere; they do not make roads look more damaged.
  if (ctx.quality === 'ultra') return by ? 1.3 : 1.1;
  if (ctx.quality === 'high') return by ? 1.2 : 1;
  return seen ? (by ? 1.2 : 0.3) : 0.6;
}
const scaled = (Z: ZoneStyle, k: number): ZoneStyle => (k === 1 ? Z : { ...Z, repairs: Z.repairs * Math.min(k, 1), cracks: Z.cracks * Math.min(k, 1), grime: Z.grime * k, leaves: Z.leaves * k, stains: Z.stains * k });

/** Whether denseEdge lays grime ribbons along this road's kerbs. */
export const hasRibbons = (P: DensePlan, rank: number) => rank >= 2 && rank < 6 && P.s1 - P.s0 >= 6;

export function denseEdge(o: Sink, P: DensePlan, frame: (e: RoadEdge, s: number) => Frame, rank: number, range: [number, number]) {
  const { ctx } = o, c = ctx.city, e = P.e, outer = rng(P.seed ^ 0x5bd1), L = P.s1 - P.s0;
  let r = outer;
  if (L < 6) return;
  const dens = density(ctx, e), Z = scaled(styleOf(e), dens), major = hasRibbons(P, rank);
  // per-street variation on top of the district
  const worn = clamp(Z.repairs * (0.75 + 0.5 * hash(P.seed, 77)), 0.3, 2.2), hard = (0.85 + 0.25 * Z.age) * (dens > 1.1 && nearRace(ctx.clear) ? 1.1 : 1);
  const W = e.laneWidth, ground = e.grade === 'ground';
  const at = (s: number, l: number) => { const f = frame(e, s); return { x: f.x + f.dz * l, y: f.y, z: f.z - f.dx * l, f }; };
  const near = (s: number) => { if (s < range[0] - 10 || s > range[1] + 10) return false; const f = frame(e, s); return inRect(ctx.rect, f.x, f.z, 24); };

  /** Quad in road space. (l0 -> l1) is u, (s0 -> s1) is v. */
  const quad = (kind: number, p: number, l0: number, l1: number, s0: number, s1: number, cc: Col, u: [number, number] = [0, 1], v: [number, number] = [0, 1], segs = 1) => {
    const m = at((s0 + s1) / 2, (l0 + l1) / 2);
    if (!ctx.owns(m.x, m.z) || Math.min(s0, s1) < P.s0 || Math.max(s0, s1) > P.s1) return false;
    for (const [a, b] of P.skip) if (Math.max(s0, s1) > a && Math.min(s0, s1) < b) return false;
    if ((!ctx.clear.empty || raceField(ctx.clear)) && o.y(e, m.x, m.z, m.y, false) === null) return false;
    const rows: Row[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, s = lerp(s0, s1, t), a = at(s, l0), b = at(s, l1);
      const y0 = o.y(e, a.x, a.z, a.y, P.busy), y1 = y0 === null ? null : o.y(e, b.x, b.z, b.y, P.busy);
      if (y0 === null || y1 === null) return false;
      rows.push({ x0: a.x, z0: a.z, y0, x1: b.x, z1: b.z, y1, v: lerp(v[0], v[1], t), c: cc, ok: true });
    }
    o.strip(kind, p, u[0], u[1], rows, true);
    return true;
  };
  const decal = (d: number, s: number, l: number, w: number, len: number, k = 1, flip = false) =>
    quad(K.decal, d, l - w / 2, l + w / 2, s - len / 2, s + len / 2, col(k), flip ? [1, 0] : [0, 1], [0, 1], len > 6 ? 3 : 1);
  /** Decal turned across the road. */
  const across = (d: number, s: number, l: number, w: number, len: number, k = 1) =>
    quad(K.decal, d + 32, l - len / 2, l + len / 2, s - w / 2, s + w / 2, col(k));
  const panel = (s0: number, s1: number, l: number, w: number, tone: number, seed: number) => {
    const hw = w / 2, hl = (s1 - s0) / 2;
    return quad(K.panel, 0, l - hw, l + hw, s0, s1, [hw, hl, tone, seed], [-hw, hw], [-hl, hl], Math.max(1, Math.ceil((s1 - s0) / 5)));
  };
  let salt = 0;
  const every = (gap: number, fn: (s: number) => void, from = P.s0 + 2, to = P.s1 - 2) => {
    salt++;
    for (let s = from + r() * gap; s < to; s += gap * (0.6 + 0.8 * r())) if (near(s)) { r = rng(P.seed ^ Math.round(s * 16) ^ (salt * 7919)); fn(s); r = outer; }
  };
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];

  for (const F of FITTED) {
    if (!inRect(ctx.rect, F.from[0], F.from[1], 40)) continue;
    const h0 = c.roadAt(F.from[0], F.from[1], 6, undefined, (q) => q === e), h1 = c.roadAt(F.to[0], F.to[1], 6, undefined, (q) => q === e);
    if (!h0 || !h1 || !lanes(e, 1).length) continue;
    panel(Math.max(P.s0, Math.min(h0.s, h1.s)), Math.min(P.s1, Math.max(h0.s, h1.s)), centre(e, 1, 0), W - 0.1, F.tone, 0.3);
  }

  for (const d of [1, -1] as Dir[]) lanes(e, d).forEach((ln, i) => {
    const mid = centre(e, d, i);
    if (mid - 1 < P.lo || mid + 1 > P.hi) return;
    const bus = ln.bus !== 'none';
    // Resurfaced runs, rare on new roads. Older streets carry broad sections of clearly different age.
    const old = Z.age > 1;
    if (ground && rank >= 1 && rank < 6 && !fitted(e)) every((old ? 110 : 260) / worn, (s) => {
      const len = old ? 6 + r() * 18 : 8 + r() * 16, t = r();
      panel(s, Math.min(s + len, P.s1 - 1), mid, W - 0.1, old ? (t < 0.6 ? 0.02 + t * 0.15 : 0.36 + (t - 0.6) * 0.25) : 0.14 + t * 0.04, r());
    });
    // oil in the middle of the lane, heavier where buses run and traffic queues
    every((bus ? 12 : 30) / Z.grime, (s) => decal(D.oil, s, mid + (r() - 0.5) * 0.5, 1 + r() * 0.8, 1.6 + r() * 1.6, (0.4 + r() * 0.3) * hard, r() < 0.5));
    every((bus ? 18 : 45) / Z.grime, (s) => decal(D.drips, s, mid, 1.3, 5 + r() * 3, 0.55 * hard));
    for (const st of P.stops) if (st.dir === d) for (let q = 0; q < 4; q++) decal(D.oil, st.s - d * (3 + q * 5.5 + r()), mid + (r() - 0.5) * 0.4, 1.3, 2.2, 0.7 - q * 0.12);
    for (const b of P.parked) if (b.dir === d && i === 0) for (let q = -2; q <= 2; q++) decal(D.oil, clamp(b.s + q * 4, P.s0 + 2, P.s1 - 2), mid + (r() - 0.5) * 0.5, 1.6, 3, 0.7);
    // tyre marks
    every(major ? 160 : 240, (s) => { const len = 7 + r() * 6; quad(K.decal, r() < 0.7 ? D.skid : D.skid2, mid - 1.45, mid + 1.45, d > 0 ? s : s + len, d > 0 ? s + len : s, col(0.22 + r() * 0.15), [0, 1], [0, 1], 3); });
    // ravelling in a wheel path; fatigue cracking only on older, harder-used streets
    if (ground && rank < 6) {
      if (Z.age > 1) every((bus ? 90 : 160) / Z.cracks, (s) => decal(D.fatigue, s, mid + (r() < 0.5 ? -0.85 : 0.85), 1.2, 2 + r() * 1.2, 0.4 * hard));
      every(80 / Z.cracks, (s) => decal(D.ravel, s, mid + (r() - 0.5), 1.6 + r(), 2 + r() * 1.5, 0.4 * hard, r() < 0.5));
    }
  });

  if (ground && rank < 6) {
    // sealed and open cracks along lane joints and across lanes
    every(45 / Z.cracks, (s) => {
      const d = pick([D.crack, D.crack2, D.sealed, D.sealed]);
      if (r() < 0.45) { const len = Math.min(W * (1 + Math.floor(r() * 2)), P.hi - P.lo - 0.4); across(d, s, lerp(P.lo + len / 2, P.hi - len / 2, r()), 1.2, len, 0.5 * hard); }
      else decal(d, s + 3, clamp(e.split + (Math.round(r() * e.fwd.length) - Math.round(r() * e.bwd.length)) * W, P.lo + 0.8, P.hi - 0.8), 1.2, 5 + r() * 4, 0.5 * hard, r() < 0.5);
    });
    every(70 / worn, (s) => decal(D.strip, s + 3, lerp(P.lo + 1.5, P.hi - 1.5, r()), 2.4, 6, 0.35));
    // few covers: surface lays its own as well
    every(60, (s) => { const z = 0.95 + r() * 0.15; decal(pick([D.manhole, D.manhole, D.manhole2, D.hatch]), s, lerp(P.lo + 1, P.hi - 1, r()), z, z, 0.75); });
    every(50 / worn, (s) => panel(s, s + 1 + r() * 2.5, lerp(P.lo + 1.2, P.hi - 1.2, r()), 0.8 + r() * 1.2, r() * 0.1, r()));
    // utility trench across the carriageway
    if (!fitted(e)) every(150 / worn, (s) => panel(s, s + 0.8 + r() * 0.6, (P.lo + P.hi) / 2, P.hi - P.lo - 0.3, 0.08 + r() * 0.08, r()));
  }

  // fallen leaves collect in the gutter of the concrete bus bay
  const bay = stretchSide(e) === 'west' ? spanBetween(e, 100, 156) : null;
  if (bay) every(1.1, (s) => {
    const k = roadside(c, e, s, 1).kerb, w = 0.7 + r() * 0.4;
    quad(K.decal, D.leavesEdge, k - 0.02, k - 0.02 - w, s - 0.8, s + 0.8, col(1, 0.09), [0, 1], r() < 0.5 ? [0, 1] : [1, 0]);
    if (r() < 0.3) quad(K.decal, D.leaves, k - 0.05, k - 1.05, s - 0.5, s + 0.5, col(1, 0.09));
  }, bay[0] + 0.7, bay[1] - 0.7);

  if (!major) return;
  for (const side of [1, -1] as Dir[]) {
    // ribbons hugging the kerb, on the road and on the paving behind it
    const gut: Row[] = [], back: Row[] = [], outerEdge: Row[] = [];
    let lastIn = 0, lastOut = 0;
    const step = 5, from = P.s0 + Math.max(0, Math.floor((range[0] - P.s0) / step) - 1) * step;
    for (let s = from; s <= Math.min(P.s1, range[1]) + step - 0.01; s += step) {
      const q = Math.min(s, P.s1), f = frame(e, q);
      if (!inRect(ctx.rect, f.x, f.z, 24)) { gut.push(gap()); back.push(gap()); outerEdge.push(gap()); continue; }
      const v = roadside(c, e, q, side), has = v.outer - v.kerb > 0.3;
      const P0 = (l: number) => ({ x: f.x + f.dz * l * side, z: f.z - f.dx * l * side });
      const a = P0(v.kerb - 0.03), b = P0(v.kerb - 1.0), beyond = P0(v.kerb + 0.4);
      // no grime where another carriageway continues past the nominal kerb or racing has removed it
      const kerbed = has && (!ground || offRoad(c, beyond.x, beyond.z)) && (ctx.clear.empty || !ctx.clear.blocked('edges', beyond.x, beyond.z, 1, f.y - 0.5, f.y + 0.5));
      const ya = kerbed ? o.y(e, a.x, a.z, f.y, false) : null, yb = ya === null ? null : o.y(e, b.x, b.z, f.y, false);
      gut.push({ x0: a.x, z0: a.z, y0: ya ?? 0, x1: b.x, z1: b.z, y1: yb ?? 0, v: q / 3 + side, c: col(Math.min(1, 0.75 * hard)), ok: yb !== null });
      if (ground) {
        // dirt gathers along both edges of the footway, beside the kerb or bed and at its outer side
        const paved = (o2: number) => { const t = P0(v.kerb + o2); return walkable(ctx, t.x, t.z); };
        let inner = -1, outerO = -1;
        if (has) for (let o2 = 0.25; o2 < 12; o2 += inner < 0 ? 0.3 : 0.75) {
          if (paved(o2)) { if (inner < 0) inner = o2; outerO = o2; } else if (inner >= 0 || o2 > 5) break;
        }
        const edgeRow = (at0: number, at1: number, prev: number, k: number): Row => {
          const g = P0(v.kerb + at0), h = P0(v.kerb + at1), pa = paved(at0), pb = pa ? paved(at1) : null;
          return { x0: g.x, z0: g.z, y0: pa?.y ?? 0, x1: h.x, z1: h.z, y1: pb?.y ?? 0, v: q / 3, c: col(k), ok: !!pa && !!pb && Math.abs(pa.y - pb.y) < 0.2 && Math.abs(at0 - prev) < 0.8 };
        };
        if (outerO - inner >= 1.5) {
          while (outerO < 12 && paved(outerO + 0.2)) outerO += 0.2;
          if (inner > 0.25 && paved(inner - 0.15)) inner -= 0.15;
          back.push(edgeRow(inner, inner + 0.9, lastIn, Math.min(1, 0.75 * hard)));
          outerEdge.push(outerO < 11.5 ? edgeRow(outerO, outerO - 1.0, lastOut, Math.min(1, 0.75 * hard)) : gap());
          lastIn = inner; lastOut = outerO;
        } else { back.push(gap()); outerEdge.push(gap()); }
      }
    }
    o.strip(K.ribbon, D.gutter, 0.01, 0.99, gut);
    o.strip(K.ribbon, D.edge, 0.01, 0.99, back);
    o.strip(K.ribbon, D.edge, 0.01, 0.99, outerEdge);
    if (!ground) continue;

    every(6 / Z.leaves, (s) => {
      const v = roadside(c, e, s, side), k = r();
      if (v.outer - v.kerb < 0.3) return;
      const w = 0.55 + k * 0.3, beyond = at(s, side * (v.kerb + 0.4));
      if (!offRoad(c, beyond.x, beyond.z) || (!ctx.clear.empty && ctx.clear.blocked('edges', beyond.x, beyond.z, 1, beyond.y - 0.5, beyond.y + 0.5))) return;
      quad(K.decal, D.leavesEdge, side * (v.kerb - 0.02), side * (v.kerb - 0.02 - w), s - 0.7, s + 0.7, col(0.85));
    });
    every(10 / (Z.stains + Z.leaves), (s) => {
      const v = roadside(c, e, s, side), k = r(), j = r();
      if (v.outer - v.kerb < 1) return;
      const p = at(s, side * (v.kerb + 1.2 + k * clamp(v.outer - v.kerb - 1.5, 0.5, 6)));
      const ang = Math.atan2(p.f.dx, p.f.dz);
      if (j < 0.14) stamp(o, D.utility, p.x, p.z, gridHeading(c, p.x, p.z, ang), 1.0, 1.3, 1);
      else if (j < 0.14 + 0.86 * Z.stains / (Z.stains + Z.leaves)) stamp(o, D.stains, p.x, p.z, ang + k * 6, 1.8, 1.8, Math.min(1, 0.8 * hard));
      else stamp(o, D.leaves, p.x, p.z, ang + k * 6, 1.2, 1.2, 0.9);
    });
    // leaves and soil spilling from planted beds onto the paving behind them
    every(7 / Z.leaves, (s) => {
      const v = roadside(c, e, s, side);
      let p = at(s, side * (v.kerb + 0.5));
      if (!bedAt(c, p.x, p.z)) return;
      for (let out = 1; out < 6; out += 0.4) {
        p = at(s, side * (v.kerb + out));
        if (!pavedAt(c, p.x, p.z)) continue;
        const q = at(s, side * (v.kerb + out + 0.6));
        if (r() < 0.4) stamp(o, D.leaves, q.x, q.z, r() * 6.28, 1.1, 1.1, 0.8);
        else stamp(o, D.contact, q.x, q.z, r() * 6.28, 1.2, 1.6, 0.6);
        return;
      }
    });
  }
}

function walkable(ctx: TileCtx, x: number, z: number) {
  const m = pavedAt(ctx.city, x, z);
  if (!m) return m;
  const race = raceField(ctx.clear);
  if (race && race.heightAt(x, z, m.y, 3) !== null) return null;
  if (ctx.clear.empty) return m;
  return ctx.clear.blocked('cut', x, z, 0.5, m.y - 0.5, m.y + 0.5) || ctx.clear.blocked('walks', x, z, 0, m.y, m.y + 0.5) ? null : m;
}

const gap = (): Row => ({ x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, v: 0, c: [0, 0, 0, 0], ok: false });

/** Free decal on paving. v runs along heading `ang`; u runs to its left. */
function stamp(o: Sink, d: number, x: number, z: number, ang: number, w: number, len: number, k: number) {
  const { ctx } = o, c = ctx.city;
  if (!ctx.owns(x, z)) return;
  const m = walkable(ctx, x, z);
  if (!m) return;
  const dx = Math.sin(ang), dz = Math.cos(ang), lx = dz * w / 2, lz = -dx * w / 2;
  const row = (t: number): Row => {
    const cx = x + dx * len * (t - 0.5), cz = z + dz * len * (t - 0.5);
    const a = pavedAt(c, cx - lx, cz - lz), b = pavedAt(c, cx + lx, cz + lz);
    // soft decals may overhang an edge a little; covers may not
    const soft = d !== D.utility && !!pavedAt(c, cx, cz);
    const ya = a?.y ?? (soft ? m.y : NaN), yb = b?.y ?? (soft ? m.y : NaN);
    return { x0: cx - lx, z0: cz - lz, y0: ya, x1: cx + lx, z1: cz + lz, y1: yb, v: t, c: col(k, m.albedo), ok: Math.abs(ya - m.y) < 0.25 && Math.abs(yb - m.y) < 0.25 };
  };
  o.strip(K.decal, d, 0, 1, [row(0), row(1)], true);
}

/** Access covers seen in the reference photos. */
const COVERS: [number, number][] = [
  // footway beside One Fullerton, in the night-walk photo
  [71.5, -250.3], [68.7, -242.8],
];

/** Contact dirt at the foot of walls and street objects. */
export function denseContacts(o: Sink) {
  const { ctx } = o, c = ctx.city;
  for (const [x, z] of COVERS) stamp(o, D.utility, x, z, gridHeading(c, x, z, 0), 1.0, 1.3, 1);
  const seen = ctx.quality === 'medium' ? nearRace(ctx.clear) : null;
  for (const it of standingIn(c, ctx.rect)) {
    if (!ctx.owns(it.x, it.z) || (seen && !seen(it.x, it.z))) continue;
    if (!ctx.clear.empty && ctx.clear.blocked('props', it.x, it.z, 0.6, it.y, it.y + 2)) continue;
    const size = it.r * 2 + 0.9;
    // stamp's v axis turned onto the object's local x
    stamp(o, D.contact, it.x, it.z, it.h + Math.PI / 2, size, size + it.half * 2, 0.8);
  }
  for (const b of c.buildingsIn(ctx.rect, 2)) {
    if (b.minHeight > 1 || (seen && !seen(b.ring[0], b.ring[1]))) continue;
    const R = b.ring, n = R.length, sg = signedArea(R) > 0 ? 1 : -1;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, ex = R[j] - R[i], ez = R[j + 1] - R[i + 1], len = Math.hypot(ex, ez);
      if (len < 2) continue;
      const nx = (ez / len) * sg, nz = (-ex / len) * sg, segs = Math.ceil(len / 4), rows: Row[] = [];
      for (let q = 0; q <= segs; q++) {
        const t = q / segs, x = R[i] + ex * t + nx * 0.05, z = R[i + 1] + ez * t + nz * 0.05, x1 = x + nx * 1.2, z1 = z + nz * 1.2;
        const inside = inRect(ctx.rect, x, z, 6);
        const a = inside ? walkable(ctx, x + nx * 0.2, z + nz * 0.2) : null, bb = a ? pavedAt(c, x1, z1) : null;
        rows.push({ x0: x, z0: z, y0: a?.y ?? 0, x1, z1, y1: bb?.y ?? 0, v: (t * len) / 3.5 + hash(i, 3), c: col(0.8), ok: !!a && !!bb && Math.abs(a.y - bb.y) < 0.3 });
      }
      o.strip(K.ribbon, D.edge, 0.01, 0.99, rows);
    }
  }
}
