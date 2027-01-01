// Rebuilds the cross-section of the real street under a race corridor. Each stretch of the route is
// matched to the carriageways running beside it, and their lanes, median, kerbs and verges are fitted
// inside the unchanged collision width. Pure: no three.js.
import type { City } from '../../roads/kit/city';
import { inRing } from '../../roads/kit/geom';
import { boxOf } from '../../roads/markings/junction-paint';
import { streetLayout, type KerbLine } from '../../roads/markings/street-layout';
import type { Junction, LaneSpec, RoadEdge } from '../../roads/kit/types';
import { RANK, arrowFor, isMerge, paintable, pocketSide, type Approach, type Dir, type EdgePlan, type Plan } from '../../roads/markings/plan';
import { K_PAINT } from '../../roads/surface/pieces';
import { kerbStyle } from '../../roads/surface/style';
import type { TrackSample } from '../contract';
import { Ctx, on, type PathInfo, type Style } from '../ctx';
import { clamp, lerp } from '../geo';
import { observedFor, type Observed } from './observed';

/** Metres between rows of the layout. */
export const STEP = 1;

export const EDGE = { none: 0, double: 1, white: 2, zig: 3, zig2: 4, single: 5, wide: 6, zigW: 7 } as const;
export const BUS = { none: 0, full: 1, part: 2, fullBroken: 3, partBroken: 4, fullTicks: 5, partTicks: 6 } as const;
const KERB: Record<KerbLine, number> = { none: EDGE.none, doubleYellow: EDGE.double, yellow: EDGE.single, white: EDGE.white, wideWhite: EDGE.wide };
/** Deepest footway kept inside the corridor; the rest of the slack is asphalt shoulder. */
const VERGE = 1.2;
export const GROUND = { grass: 0, pave: 1, brick: 2, concrete: 3, apron: 4 } as const;
export const ARROW = { none: 0, through: 1, left: 2, right: 3, 'left+through': 4, 'through+right': 5, 'left+right': 6, 'left+through+right': 7 } as const;

/** One direction of traffic. Lane 0 is the kerb lane in its own direction. */
export interface Group {
  n: number;
  /** +1 travels with the race. */
  dir: 1 | -1;
  bus: number;
  /** Lanes dropped from the outer (kerb) side to fit. */
  drop: number;
}

export interface Run {
  i0: number; i1: number;
  name: string;
  /** Left group first. */
  groups: Group[];
  /** Width of the painted divider between the groups; 0 for a centre line. */
  median: number;
  laneW: number;
  /** Lateral offset of the left lane edge. */
  left: number;
  /** Kerb-side paint: left outer, right outer, left of median, right of median. */
  edge: [number, number, number, number];
  /** Striped kerbs: left, right. */
  stripe: [boolean, boolean];
  ground: [number, number];
  /** Sides whose planting moved out behind the edge. */
  planted: [boolean, boolean];
  rank: number;
  deck: boolean;
  concrete: boolean;
  seen: Observed;
  /** Real edges behind each group, per row. */
  src: (Hit | null)[][];
}

export interface Hit { e: RoadEdge; g: EdgePlan; s: number; d: number; k: number; app: Approach }

export interface Row {
  run: Run | null;
  /** 0..1 share of the rebuilt street over the kit surface. */
  w: number;
  left: number;
  laneW: number;
  /** Inside a junction: no kerbs, median or lane lines. */
  open: boolean;
  /** Per group: lane paint present, dense approach dashes, bus code, stop line s, arrow row s, packed arrows. */
  paint: [boolean, boolean];
  dense: [boolean, boolean];
  bus: [number, number];
  stop: [number, number];
  arrow: [number, number];
  arrows: [number, number];
  edge: [number, number, number, number];
  cross: { s: number; half: number; zebra: boolean } | null;
  box: Box | null;
  /** Sides where the corridor opens into a branch. */
  mouth: [boolean, boolean];
  /** Kerb-side paint allowed. */
  kerbPaint: boolean;
  /** On a bridge deck. */
  deck: boolean;
  /** Asphalt between the outer lanes and the left and right kerbs. */
  shoulder: [number, number];
  /** Per group: continuous divider boundary counted from the kerb, plus 8 when double. */
  divider: [number, number];
  /** Hatched strip beside the left or right kerb. */
  hatch: [boolean, boolean];
  /** Up to two lateral spans [centre, half width] kept clear of street paint. */
  clear: [number, number][];
  /** The divider between carriageways is bare paving. */
  paved: boolean;
  /** Hatching gives way here: 1 clears it around pickup rows, 2 drops the cross strokes beside coin lines. */
  calm: number;
}

/** A yellow box, rigid in world space. */
export interface Box { x: number; z: number; fx: number; fz: number; hl: number; hw: number; /** One diagonal cross in place of a grid. */ cross?: boolean }

export interface Layout { rows: Row[]; runs: Run[]; length: number; covered: number }

const NONE = -1e5;
export const widthOf = (r: Run, lw = r.laneW) => r.groups.reduce((a, g) => a + g.n, 0) * lw + r.median;

/** A span that hands both barriers and signs to another system keeps that system's road too. */
const handedOver = (st: Style) => !on(st, 'barriers') && !on(st, 'signs');

export const eligible = (q: TrackSample, st: Style) =>
  q.solid && !handedOver(st) && q.kind === 'road' && (st.surface === 'asphalt' || st.surface === 'worn' || st.surface === 'markings') && on(st, 'surface') && on(st, 'markings') && st.theme.id !== 'garden';

const usable = (e: RoadEdge) => e.grade !== 'tunnel' && paintable(e) && e.kind !== 'motorway';
const fwdOf = (q: TrackSample): [number, number] => [-Math.sin(q.heading), -Math.cos(q.heading)];
const latOf = (q: TrackSample, x: number, z: number) => -(x - q.pos.x) * Math.cos(q.heading) + (z - q.pos.z) * Math.sin(q.heading);
const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1] ?? 0; };
function mode<T extends string | number>(a: T[]): T { const m = new Map<T, number>(); let best = a[0]!, c = 0; for (const v of a) { const k = (m.get(v) ?? 0) + 1; m.set(v, k); if (k > c) { c = k; best = v; } } return best; }

const arrowCode = (k: string | null): number => {
  if (!k) return 0;
  if (k in ARROW) return ARROW[k as keyof typeof ARROW];
  return k === 'slightLeft' || k === 'mergeLeft' ? ARROW.left : k === 'slightRight' || k === 'mergeRight' || k === 'uturn' ? ARROW.right : 0;
};

interface Probe { q: TrackSample; ok: boolean; hits: Hit[]; main: Hit | null; twin: Hit | null; junction: Junction | null }

export function buildLayout(ctx: Ctx, city: City, plan: Plan, surfaceKind?: (x: number, z: number, y: number) => string | null): Layout {
  const pi = ctx.paths[0]!, L = pi.p.length, N = Math.ceil(L / STEP) + 1;
  const probes: Probe[] = [];
  const COARSE = 4;
  // ---- 1. Find the carriageways beside each station.
  let prev: Hit | null = null;
  const cache: Probe[] = [];
  for (let c = 0; c * COARSE <= L + COARSE; c++) {
    const q = ctx.frameAt(pi, Math.min(L - 0.01, c * COARSE)), st = pi.styles[q.index]!;
    const pr: Probe = { q, ok: eligible(q, st), hits: [], main: null, twin: null, junction: null };
    cache.push(pr);
    if (!pr.ok) { prev = null; continue; }
    const [fx, fz] = fwdOf(q);
    for (const j of city.junctionsIn({ minX: q.pos.x, minZ: q.pos.z, maxX: q.pos.x, maxZ: q.pos.z }, 45)) {
      if (isMerge(j) || Math.abs(j.y - q.pos.y) > 4) continue;
      const big = j.arms.filter((a) => { const e = city.edge(a.edge); return paintable(e) && !e.link && RANK[e.kind] >= 2; }).length;
      // Lanes carry on past minor side streets.
      if (big < 3 && j.signal < 0) continue;
      if (j.signal < 0 && j.arms.filter((a) => { const e = city.edge(a.edge); return paintable(e) && !e.link && RANK[e.kind] >= 3; }).length < 3) continue;
      const info = plan.info(j);
      if (info.pass.size && j.signal < 0) continue;
      const dist = Math.hypot(j.x - q.pos.x, j.z - q.pos.z);
      if (j.outline ? inRing(j.outline, q.pos.x, q.pos.z) || dist < 8 : dist < Math.min(18, Math.max(8, info.extent * 0.7))) { pr.junction = j; break; }
    }
    const hold = prev && observedFor(ctx.track.id, prev.e.name ?? '', c * COARSE).follow ? prev.e.name : null, R0 = q.halfWidth + 14;
    for (const h of city.nearEdges(q.pos.x, q.pos.z, hold ? R0 + 22 : R0, usable)) {
      if (Math.abs(h.y - q.pos.y) > 3.5) continue;
      const far = Math.hypot(h.x - q.pos.x, h.z - q.pos.z) > R0;
      if (far && h.edge.name !== hold) continue;
      const f = city.at(h.edge.id, h.s), k = f.dx * fx + f.dz * fz;
      if (Math.abs(k) < 0.8) continue;
      // Ignore ends that stop short of the station.
      const along = (q.pos.x - h.x) * f.dx + (q.pos.z - h.z) * f.dz;
      if (Math.abs(along) > 3) continue;
      const g = plan.edge(h.edge.id); if (!g) continue;
      const dir: Dir = k > 0 ? 1 : -1, app = g.app.find((a) => a.dir === dir) ?? g.app[0];
      if (!app || !app.lanes.length || (far && app.dir * k < 0)) continue;
      pr.hits.push({ e: h.edge, g, s: h.s, d: latOf(q, h.x, h.z), k, app });
    }
    const score = (h: Hit) => {
      const withUs = h.app.dir * h.k > 0;
      return h.g.prior / 40 - Math.abs(h.d) * 0.6 + (withUs ? (hold && h.e.name === hold ? 40 : 14) : 0) + (h.e.name ? 3 : 0) + (prev && prev.e.name === h.e.name && prev.app.dir * prev.k * h.app.dir * h.k > 0 ? 5 : 0) - (city.innerEdges.has(h.e.id) ? 4 : 0);
    };
    pr.hits.sort((a, b) => score(b) - score(a));
    pr.main = pr.hits[0] ?? null;
    if (pr.main) {
      const m = pr.main, withUs = m.app.dir * m.k > 0;
      if (m.e.oneway) pr.twin = pr.hits.find((h) => h !== m && h.e.oneway && (h.app.dir * h.k > 0) !== withUs && (h.e.name === m.e.name || m.e.twin === h.e.id) && (withUs ? h.d < m.d - 4 : h.d > m.d + 4)) ?? null;
      prev = m;
    }
  }
  for (let i = 0; i < N; i++) {
    const s = Math.min(L - 0.01, i * STEP), q = ctx.frameAt(pi, s), c = cache[Math.min(cache.length - 1, Math.round(s / COARSE))]!;
    const [fx, fz] = fwdOf(q);
    const refine = (h: Hit | null): Hit | null => {
      if (!h) return null;
      const f = city.at(h.e.id, h.s), es = clamp(h.s + (q.pos.x - f.x) * f.dx + (q.pos.z - f.z) * f.dz, 0, h.e.length), g = city.at(h.e.id, es);
      return { ...h, s: es, d: latOf(q, g.x, g.z), k: g.dx * fx + g.dz * fz };
    };
    probes.push({ q, ok: eligible(q, pi.styles[q.index]!), hits: c.hits, main: refine(c.main), twin: refine(c.twin), junction: c.junction });
  }

  // ---- 2. Group stations into runs along one street.
  const rows: Row[] = probes.map((p) => ({
    run: null, w: 0, left: 0, laneW: 3.3, open: false, paint: [true, true], dense: [false, false], bus: [0, 0], stop: [NONE, NONE], arrow: [NONE, NONE], arrows: [0, 0],
    edge: [0, 0, 0, 0], cross: null, box: null, mouth: [!!pi.openL[p.q.index], !!pi.openR[p.q.index]], kerbPaint: true, deck: false, shoulder: [0, 0], divider: [0, 0], hatch: [false, false], clear: [], paved: false, calm: 0,
  }));
  const keyOf = (p: Probe) => (p.ok && p.main ? `${p.main.e.name ?? 'x' + p.main.e.id}|${p.main.e.oneway ? (p.main.app.dir * p.main.k > 0 ? 1 : -1) : 0}` : '');
  const keys = probes.map(keyOf);
  const spans = () => { const out: { k: string; a: number; b: number }[] = []; for (let i = 0; i < N; i++) { const l = out[out.length - 1]; if (l && l.k === keys[i]) l.b = i; else out.push({ k: keys[i]!, a: i, b: i }); } return out; };
  // Bridge short gaps inside one street.
  for (let pass = 0; pass < 2; pass++) {
    const sp = spans();
    for (let j = 1; j < sp.length - 1; j++) {
      const a = sp[j - 1]!, m = sp[j]!, b = sp[j + 1]!;
      if (a.k && a.k === b.k && (m.b - m.a) * STEP < 80 && probes.slice(m.a, m.b + 1).every((p) => p.ok)) for (let i = m.a; i <= m.b; i++) { keys[i] = a.k; probes[i]!.main = null; probes[i]!.twin = null; }
    }
  }
  const runs: Run[] = [];
  for (const sp of spans()) {
    if (!sp.k || (sp.b - sp.a) * STEP < 36) continue;
    // Split a long street where its lane count changes for good.
    const count = (i: number) => probes[i]!.main?.app.lanes.length ?? 0;
    let a = sp.a;
    const blocks: [number, number][] = [];
    let cur = mode(probes.slice(sp.a, Math.min(sp.b, sp.a + 60) + 1).map((p) => p.main?.app.lanes.length ?? 0).filter(Boolean));
    for (let i = sp.a; i <= sp.b; i++) {
      const n = count(i);
      if (!n || n === cur || i - a < 60) continue;
      // A fork sheds lanes for good, even close to the end of the street.
      const h = probes[i]!.main!, end = h.g.ends[h.k > 0 ? 0 : 1];
      // A hatched divider on the outer boundary of the narrower edge needs the lane beyond it.
      const L = streetLayout(plan, h.g), outerHatch = L.hatches.some((z) => z.kind === 'divider' && (z.after === 0 || z.after === L.lanes));
      if (n < cur && !outerHatch && end.j && (isMerge(end.j) || (end.j.arms.length === 3 && cur - n >= 2))) {
        let same = 0; for (let j = i; j <= Math.min(sp.b, i + 40); j++) if (count(j) === n) same++;
        if (same > 30 && sp.b - i > 40) { blocks.push([a, i - 1]); a = i; cur = n; continue; }
      }
      if (i - a < 90) continue;
      let hold = 0; for (let j = i; j <= Math.min(sp.b, i + 70); j++) if (count(j) === n) hold++;
      if (hold > 60 && sp.b - i > 90) {
        // Move the change into a nearby junction or corner, so lanes do not shift on a straight.
        let cut = i;
        for (let j = i; j > Math.max(a + 90, i - 40); j--) if (probes[j]!.junction || Math.abs(probes[j]!.q.curvature) > 0.02) { cut = j; break; }
        blocks.push([a, cut - 1]); a = cut; cur = n;
      }
    }
    blocks.push([a, sp.b]);
    for (const [b0, b1] of blocks) {
      const r = fit(ctx, city, plan, probes, b0, b1, surfaceKind), prev = runs[runs.length - 1];
      if (!r) continue;
      // Keep the kerb-side lane in line where the same street changes its lane count.
      if (prev && prev.i1 === b0 - 1 && prev.name === r.name && prev.groups.length === 1 && r.groups.length === 1 && prev.groups[0]!.dir === r.groups[0]!.dir) {
        const hw = median(probes.slice(b0, b1 + 1).map((p) => p.q.halfWidth)) - 0.3, W = widthOf(r);
        const L0 = prev.left, R0 = prev.left - widthOf(prev) + W, want = r.groups[0]!.dir > 0 ? L0 : R0;
        if (Math.abs(want - r.left) < 2) r.left = clamp(want, W - hw, hw);
        // Past a fork the remaining lanes continue those on their own side.
        else if (r.groups[0]!.n < prev.groups[0]!.n) r.left = clamp(Math.abs(L0 - r.left) < Math.abs(R0 - r.left) ? L0 : R0, W - hw, hw);
      }
      runs.push(r);
    }
  }

  // ---- 3. Fill rows and place features.
  const zones = clearZones(ctx);
  for (const r of runs) {
    for (let i = r.i0; i <= r.i1; i++) {
      const row = rows[i]!, p = probes[i]!, q = p.q, hw = q.halfWidth - 0.25;
      row.run = r; row.w = 1; row.edge = [...r.edge];
      const lanes = r.groups.reduce((a, g) => a + g.n, 0);
      row.laneW = Math.min(r.laneW, (2 * hw - r.median) / lanes);
      const W = widthOf(r, row.laneW);
      row.left = clamp(r.left, -hw + W, hw);
      r.groups.forEach((g, k) => { row.bus[k] = g.bus; });
      const h = p.main;
      row.deck = pi.raised[q.index] === 2 || !Number.isNaN(pi.deck[q.index]!) || (h ? h.e.grade === 'elevated' : r.deck);
    }
    smoothRun(rows, r, probes);
    features(ctx, pi, plan, probes, rows, r, zones);
  }
  // Neighbouring runs meet in a short plain stretch; isolated ends fade into the kit surface.
  for (let j = 0; j < runs.length; j++) {
    const r = runs[j]!, nx = runs[j + 1] ?? (pi.p.closed ? runs[0] : undefined);
    if (!nx || nx === r) continue;
    const gap = nx.i0 > r.i1 ? nx.i0 - r.i1 - 1 : N - 1 - r.i1 + nx.i0;
    const idx = (k: number) => (r.i1 + k) % (N - 1);
    if (gap <= 50 && Array.from({ length: gap }, (_, k) => probes[idx(k + 1)]!.ok).every(Boolean)) {
      // One street carries through the whole gap, so its edges do not change twice.
      const src = r.i1 - r.i0 >= nx.i1 - nx.i0 ? r : nx, end = rows[src === r ? r.i1 : nx.i0]!;
      for (let k = 1; k <= gap; k++) Object.assign(rows[idx(k)]!, { run: src, w: 1, left: end.left, laneW: end.laneW, open: true, deck: end.deck, edge: [0, 0, 0, 0] });
      for (let k = 0; k < 4; k++) { const A = rows[r.i1 - k], B = rows[nx.i0 + k]; if (A) A.paint = [false, false]; if (B) B.paint = [false, false]; if (A) A.kerbPaint = false; if (B) B.kerbPaint = false; }
    }
  }
  if (pi.p.closed) rows[N - 1] = { ...rows[0]! };
  const F = 24;
  const solid = rows.map((r) => r.w);
  const at = (j: number) => (pi.p.closed ? (j + N - 1) % (N - 1) : j);
  for (let i = 0; i < N; i++) if (solid[i]) for (let k = 1; k <= F; k++) for (const j of [i - k, i + k]) {
    const m = at(j);
    if (m >= 0 && m < N && !solid[m]) { const f = k / (F + 1); rows[i]!.w = Math.min(rows[i]!.w, f * f * (3 - 2 * f)); }
  }
  // Keep the start grid and the finish clear of street paint and verges.
  const t = ctx.track;
  for (let i = 0; i < N; i++) {
    const d = ctx.delta(pi, t.startS, i * STEP), e = t.closed ? 1e9 : i * STEP - t.finishS;
    if ((d > -80 && d < 8) || Math.abs(e) < 10) { const row = rows[i]!; row.paint = [false, false]; row.arrow = [NONE, NONE]; row.stop = [NONE, NONE]; row.cross = null; row.box = null; row.open = true; row.kerbPaint = false; }
  }
  shoulders(rows, probes, at);
  for (const c of t.coins ?? []) if (c.path === 0) {
    const w = rows[at(Math.round(c.s / STEP))];
    if (!w?.run) continue;
    const mid = w.left - w.run.groups[0]!.n * w.laneW - w.run.median / 2;
    if (Math.abs(c.offset - mid) < 3) for (let i = Math.floor(c.s - 5); i <= Math.ceil(c.s + 5); i++) { const row = rows[at(i)]; if (row) row.calm = 2; }
  }
  for (const r of t.itemRows ?? []) if (r.path === 0) for (let i = Math.floor(r.s - 10); i <= Math.ceil(r.s + 8); i++) { const row = rows[at(i)]; if (row) row.calm = 1; }
  for (const z of zones) for (let i = Math.floor((z.s0) / STEP); i <= Math.ceil(z.s1 / STEP); i++) {
    const m = at(i), row = rows[m];
    if (!row?.run) continue;
    if (row.clear.length < 2) row.clear.push([z.d, z.hw]);
    else { const c = row.clear[1]!, lo = Math.min(c[0] - c[1], z.d - z.hw), hi = Math.max(c[0] + c[1], z.d + z.hw); row.clear[1] = [(lo + hi) / 2, (hi - lo) / 2]; }
  }
  return { rows, runs, length: L, covered: rows.filter((r) => r.run).length * STEP };
}

/** Hold verges to a strip along the corridor edge and sweep kerbs out where they end. */
function shoulders(rows: Row[], P: Probe[], at: (j: number) => number) {
  const T = 24;
  for (const k of [0, 1] as const) {
    const ended = rows.map((r) => !r.run || r.open || r.mouth[k] || r.w < 0.5);
    const dist = rows.map((_, i) => {
      if (ended[i]) return 0;
      for (let j = 1; j < T; j++) for (const m of [at(i - j), at(i + j)]) if (ended[m] || (ended[m] === false && rows[m]!.run !== rows[i]!.run)) return j;
      return T;
    });
    rows.forEach((r, i) => {
      if (!r.run) return;
      const hw = P[i]!.q.halfWidth, gap = k ? hw - (widthOf(r.run, r.laneW) - r.left) : hw - r.left;
      const base = r.run.ground[k] === GROUND.apron ? 0 : Math.max(0, gap - VERGE);
      const f = 1 - dist[i]! / T, sweep = f * f * (3 - 2 * f);
      r.shoulder[k] = r.run.ground[k] === GROUND.apron ? 0 : lerp(base, Math.max(base, gap + 0.6), sweep);
    });
  }
}

interface Zone { s0: number; s1: number; d: number; hw: number }

/** Footprints of race features, with a margin, where street paint gives way. */
function clearZones(ctx: Ctx): Zone[] {
  const t = ctx.track, out: Zone[] = [], M = 0.8;
  const add = (s0: number, s1: number, d: number, hw: number) => out.push({ s0: s0 - 2, s1: s1 + 2, d, hw: hw + M });
  for (const r of t.ramps ?? []) if (r.path === 0) add(r.s - r.length - 4, r.s + 2, r.offset, r.width / 2 + Math.max(r.bevelL ?? 0, r.bevelR ?? 0));
  for (const p of t.pads ?? []) if (p.path === 0) add(p.s - p.length / 2 - 1, p.s + p.length / 2 + 1, p.offset, p.width / 2);
  for (const b of t.boostStrips ?? []) if (b.path === 0) {
    if (!b.full && b.s1 - b.s0 <= 40) add(b.s0, b.s1, b.offset, b.width / 2);
    else {
      const calm = ctx.theme.id === 'night-circuit', L = b.s1 - b.s0;
      for (let s = b.s0 + 6; s < b.s1 - 3; s += (L > 150 ? 30 : 16) * (calm ? 1.6 : 1)) add(s - 3, s + 1, b.full ? 0 : b.offset, calm ? 2.4 : 3.6);
    }
  }
  for (const r of t.rails ?? []) if (r.path === 0) add(r.s0, r.s1, r.offset, 0.6);
  // Painted run-off along the outside of circuit bends.
  if (ctx.opts.walledSpans) for (const c of ctx.paths[0]!.corners) if (c.turnDeg > 40 && c.radius < 110) {
    const hw = ctx.sample(ctx.paths[0]!, c.apex).halfWidth;
    add(c.s0 - 28, c.s1 + 13, -c.dir * (hw - 2.4), 2.4);
  }
  for (const r of t.itemRows ?? []) if (r.path === 0 && r.boxes.length) {
    const o = r.boxes.map((b) => b.offset), lo = Math.min(...o), hi = Math.max(...o);
    add(r.s - 3, r.s + 2, (lo + hi) / 2, (hi - lo) / 2 + 1);
  }
  for (const h of t.hazards ?? []) if (h.path === 0) add(h.s - 43 - (h.motion?.travel ?? 0), h.s - 27, h.offset, Math.max(1.2, Math.min(3, h.radius)));
  for (const g of t.glides ?? []) if (g.path === 0) { const L = Math.min(80, g.landing1 - g.landing0); if (L > 20) add(g.landing0, g.landing0 + L, 0, 30); }
  return out;
}

function groundAt(city: City, x: number, z: number, y: number, e: RoadEdge, kind?: (x: number, z: number, y: number) => string | null): number {
  if (e.grade === 'elevated' || e.grade === 'ramp') return GROUND.concrete;
  const k = kind?.(x, z, y);
  if (k === 'grass' || k === 'median') return GROUND.grass;
  if (k === 'sidewalk' || k === 'walk' || k === 'plaza' || k === 'paved') return GROUND.pave;
  const c = city.coverAt(x, z)[0]?.kind ?? '';
  if (/grass|park|garden|meadow|wood|scrub|flower/.test(c)) return GROUND.grass;
  if (city.buildingAt(x, z) || /plaza|parking/.test(c)) return GROUND.pave;
  return e.district === 'cbd' || e.district === 'chinatown' ? GROUND.pave : GROUND.grass;
}

/** Edges whose stop line the plan hangs short of its surveyed place; a photographed line replaces it. */
export const MISPLACED_STOPS = new Set(['w35037537:2']);

/** Lanes to shift an edge that has fewer lanes than its run, keeping to the side its lanes continue on. */
export function laneShift(plan: Plan, h: Hit, G: Group) {
  const fewer = G.n - (h.app.lanes.length - G.drop);
  if (fewer <= 0 || G.bus) return 0;
  const after = h.app.dir > 0 ? h.g.ends[1].next : null;
  return after && pocketSide(plan.city, after) === -1 ? 0 : fewer;
}

const inSpan = (sp: readonly (readonly [number, number])[], s: number) => sp.some(([x, y]) => s >= x && s <= y);

function busOf(plan: Plan, h: Hit): number {
  const b = streetLayout(plan, h.g).bus.find((x) => x.dir === h.app.dir);
  if (!b) return 0;
  const len = (sp: [number, number][]) => sp.reduce((a, [x, y]) => a + y - x, 0);
  return (b.bus === 'part' ? BUS.part : BUS.full) + (len(b.broken) > len(b.solid) ? 2 : 0);
}

/** Kerb layout on the route's left (k = 0) or right (k = 1) of a hit. */
const kerbOf = (plan: Plan, h: Hit, k: number) => streetLayout(plan, h.g).kerbs[(h.k > 0) === (k === 0) ? 0 : 1];

function fit(ctx: Ctx, city: City, plan: Plan, P: Probe[], i0: number, i1: number, kind?: (x: number, z: number, y: number) => string | null): Run | null {
  const part = P.slice(i0, i1 + 1), mains = part.map((p) => p.main).filter((h): h is Hit => !!h);
  if (mains.length < part.length * 0.5) return null;
  const n0 = mode(mains.map((h) => h.app.lanes.length));
  const rep = mains.filter((h) => h.app.lanes.length === n0)[Math.floor(mains.filter((h) => h.app.lanes.length === n0).length / 2)]!;
  const e = rep.e, seen = observedFor(ctx.track.id, e.name ?? '', (i0 + i1) * STEP / 2);
  const dir: 1 | -1 = rep.app.dir * rep.k > 0 ? 1 : -1;
  const hw = median(part.map((p) => p.q.halfWidth)), avail = 2 * hw - 0.6;
  const realW = clamp(median(mains.map((h) => h.e.laneWidth)), 3.0, 3.4);
  const d0 = median(mains.map((h) => h.d));
  // Each edge decides for itself; the run only records that some part has a bus lane.
  const busVote = (hs: Hit[]) => { const v = hs.map((h) => busOf(plan, h)).filter(Boolean); return v.length >= Math.min(20, hs.length * 0.5) && v.length ? mode(v) : 0; };
  let groups: Group[] = [{ n: n0, dir, bus: busVote(mains), drop: 0 }];
  let src: (Hit | null)[][] = [part.map((p) => p.main)];
  let med = 0, centre = d0;
  const pi = ctx.paths[0]!;
  // A second carriageway is left out where a corner takes up much of the run.
  const bent = part.filter((p) => pi.corners.some((c) => c.turnDeg > 50 && p.q.s > c.s0 - 40 && p.q.s < c.s1 + 10)).length > part.length * 0.4;

  if (!e.oneway) {
    const other = rep.g.app.find((a) => a !== rep.app);
    if (other?.lanes.length) {
      const os = part.map((p) => { const a = p.main?.g.app.find((x) => x.dir !== p.main!.app.dir); return a ? { ...p.main!, app: a } : null; });
      const o: Group = { n: other.lanes.length, dir: -dir as 1 | -1, bus: busVote(os.filter((h): h is Hit => !!h)), drop: 0 };
      if (dir > 0) { groups.push(o); src.push(os); } else { groups.unshift(o); src.unshift(os); }
    }
  } else if (!bent && !seen.single) {
    const twins = part.map((p) => p.twin).filter((h): h is Hit => !!h);
    if (twins.length > part.length * 0.6) {
      const dt = median(twins.map((h) => h.d)), nt = mode(twins.map((h) => h.app.lanes.length));
      const gap = Math.abs(d0 - dt) - ((n0 + nt) * realW) / 2;
      // How far the opposite carriageway reaches into the corridor.
      const reach = hw - (Math.abs(dt) - (nt * realW) / 2);
      const real = kerbOf(plan, rep, dt < d0 ? 1 : 0).medianWidth || gap;
      const m = clamp(real, 1.0, 1.4);
      const room = Math.floor((avail - n0 * 3.05 - m) / 3.05);
      if (reach > 2.5 && room >= Math.min(2, nt) && gap < 10) {
        const keep = Math.min(nt, room);
        const o: Group = { n: keep, dir: -dir as 1 | -1, bus: keep === nt ? busVote(twins) : 0, drop: nt - keep };
        med = m;
        const os = part.map((p) => p.twin);
        const shift = (keep * realW + m) / 2;
        if (dt < d0) { groups.push(o); src.push(os); centre = d0 - shift; } else { groups.unshift(o); src.unshift(os); centre = d0 + shift; }
      }
    }
  }
  // Drop lanes that cannot fit at a believable width.
  const total = () => groups.reduce((a, g) => a + g.n, 0);
  while (total() * 2.85 + med > avail && total() > 1) {
    const g = groups.reduce((a, b) => (b.n > a.n ? b : a));
    g.n--; g.drop++; g.bus = 0;
  }
  for (const g of groups) if (g.n < 2) g.bus = 0;
  const lines = part.map((p) => pi.line[p.q.index]!), line = median(lines);
  // A narrow street in a wide corridor spreads its lanes a little further, leaving less bare shoulder.
  const spread = (avail - med) / total() > realW * 1.6 ? 1.25 : 1.1;
  const laneW = clamp((avail - med) / total(), 2.6, realW * spread), W = total() * laneW + med, slack = Math.max(0, (avail - W) / 2);
  // Keep the carriageway around the racing line and avoid slivers of verge.
  const lim = Math.max(0, W / 2 - 2.5);
  let c = clamp(clamp(lerp(centre, line, 0.6), line - lim, line + lim), -slack, slack);
  if (slack < 0.6) c = 0; else if (slack - Math.abs(c) < 0.8) c = Math.sign(c) * slack;
  else if (slack < 2.5) c = 0;
  // Keep lanes off the middle of a corner, where an offset strip swings across the view.
  else if (bent) c = clamp(c, -slack * 0.5, slack * 0.5);

  const rank = RANK[e.kind], deck = mains.filter((h) => h.e.grade === 'elevated').length > mains.length / 2;
  const g0 = groups[0]!, g1 = groups[groups.length - 1]!;
  const h0 = src[0]!.find(Boolean) ?? rep, h1 = src[src.length - 1]!.find(Boolean) ?? rep;
  const vote = (gi: number, k: number) => mode(src[gi]!.filter((h): h is Hit => !!h).map((h) => KERB[kerbOf(plan, h, k).line]));
  const last = groups.length - 1;
  const stripe = (h: Hit, k: number) => !deck && (seen.striped ?? !!(kerbStyle(h.e, false, kerbOf(plan, h, k).side) & K_PAINT));
  const side = (sg: number) => mode([0.25, 0.5, 0.75].map((f) => { const q = part[Math.floor((part.length - 1) * f)]!.q, p = Ctx.pt(q, sg * (q.halfWidth + 1.5)); return groundAt(city, p[0], p[2], p[1], e, kind); }));
  const gl = seen.groundL ?? seen.ground ?? side(1), gr = seen.groundR ?? seen.ground ?? side(-1);
  // Where ramps, pads, rails or the racing line reach past a kerb, that side stays paved as an apron.
  const rails = (ctx.track.rails ?? []).filter((m) => m.path === 0 && m.s1 >= i0 * STEP && m.s0 <= i1 * STEP).map((m) => ({ path: 0, s: i0 * STEP, offset: m.offset, width: 1.5 }));
  const feats = [...(ctx.track.ramps ?? []), ...(ctx.track.pads ?? []), ...rails].filter((m) => m.path === 0 && m.s >= i0 * STEP && m.s <= i1 * STEP);
  const kerbAtSide = (sg: number) => Math.min(sg * c + W / 2, hw - 0.3);
  const over = (sg: number) => {
    const k = Math.max(kerbAtSide(sg), hw - VERGE);
    return feats.some((m) => sg * m.offset + m.width / 2 > k - 0.3) || lines.filter((l) => sg * l > k - 1.2).length > lines.length * 0.1;
  };
  // Planting stands behind the edge; inside the corridor asphalt runs up to it.
  const oL = over(1) || gl === GROUND.grass, oR = over(-1) || gr === GROUND.grass;
  return {
    i0, i1, name: e.name ?? '', groups, median: med, laneW, left: c + W / 2,
    edge: [g0.drop ? 0 : vote(0, 0), g1.drop ? 0 : vote(last, 1), 0, 0],
    stripe: [stripe(h0, 0), stripe(h1, 1)],
    ground: [oL ? GROUND.apron : gl, oR ? GROUND.apron : gr],
    planted: [gl === GROUND.grass, gr === GROUND.grass],
    rank, deck, concrete: e.surface === 'concrete', seen, src,
  };
}

function smoothRun(rows: Row[], r: Run, P: Probe[]) {
  const lanes = r.groups.reduce((a, g) => a + g.n, 0);
  // Narrow ahead of a pinch so lines taper gently.
  const lw = rows.slice(r.i0, r.i1 + 1).map((x) => x.laneW), lim = rows.slice(r.i0, r.i1 + 1).map((_, k) => P[r.i0 + k]!.q.halfWidth - 0.25);
  const R = 40;
  const env = lw.map((_, k) => { let m = Infinity; for (let j = -R; j <= R; j++) { const v = lw[k + j]; if (v !== undefined) m = Math.min(m, v + Math.abs(j) * 0.006); } return m; });
  const pos = env.map((w, k) => { const W = lanes * w + r.median, h = lim[k]!; return clamp(r.left - widthOf(r) / 2, -h + W / 2, h - W / 2); });
  for (let k = 0; k < env.length; k++) {
    let a = 0, b = 0, n = 0;
    for (let j = -20; j <= 20; j++) { const m = clamp(k + j, 0, env.length - 1); a += env[m]!; b += pos[m]!; n++; }
    const row = rows[r.i0 + k]!; row.laneW = Math.min(a / n, lw[k]!); const W = lanes * row.laneW + r.median;
    row.left = clamp(b / n, -lim[k]! + W / 2, lim[k]! - W / 2) + W / 2;
  }
  // Drop flickers between deck and ground.
  const dk = rows.slice(r.i0, r.i1 + 1).map((x) => (x.deck ? 1 : 0));
  dk.forEach((_, k) => { let n = 0; for (let j = -8; j <= 8; j++) n += dk[clamp(k + j, 0, dk.length - 1)]!; rows[r.i0 + k]!.deck = n > 8; });
}

function features(ctx: Ctx, pi: PathInfo, plan: Plan, P: Probe[], rows: Row[], r: Run, zones: Zone[]) {
  const each = (s0: number, s1: number, f: (row: Row, i: number) => void) => { for (let i = Math.max(r.i0, Math.floor(s0 / STEP)); i <= Math.min(r.i1, Math.ceil(s1 / STEP)); i++) f(rows[i]!, i); };
  const straight = (s: number, h: number, most = 0.012) => { for (let k = -h; k <= h; k += 2) if (Math.abs(ctx.sample(pi, s + k).curvature) > most) return false; return true; };
  const blocked = (s: number, h: number, d = 0, hw = 1e3) => zones.some((z) => s + h > z.s0 - 3 && s - h < z.s1 + 3 && Math.abs(z.d - d) < z.hw + hw);
  const last = r.groups.length - 1;

  const pending: (() => void)[] = [];
  // Junction interiors.
  for (let i = r.i0; i <= r.i1; i++) {
    const h = r.src[0]![i - r.i0] ?? r.src[1]?.[i - r.i0];
    if (P[i]!.junction || (h && plan.city.innerEdges.has(h.e.id))) rows[i]!.open = true;
  }
  for (let i = r.i0; i <= r.i1; i++) if (rows[i]!.open) for (let j = i + 1; j < Math.min(r.i1, i + 20); j++) if (rows[j]!.open) { for (let k = i; k < j; k++) rows[k]!.open = true; break; }
  // A narrow carriageway laid to one side would swing across a tight corner.
  for (let i = r.i0; i <= r.i1; i++) {
    const w = rows[i]!, W = widthOf(r, w.laneW), q = P[i]!.q;
    if (Math.abs(q.curvature) > 0.02 && Math.abs(w.left - W / 2) > 2.8 && W < q.halfWidth * 1.1) each(i - 6, i + 6, (o) => { o.open = true; });
  }
  for (let i = r.i0; i <= r.i1; i++) if (rows[i]!.open) for (let j = i + 1; j < Math.min(r.i1, i + 20); j++) if (rows[j]!.open) { for (let k = i; k < j; k++) rows[k]!.open = true; break; }
  // A stub of lanes between two openings reads as debris.
  for (let i = r.i0; i <= r.i1;) {
    if (rows[i]!.open) { i++; continue; }
    let j = i; while (j <= r.i1 && !rows[j]!.open) j++;
    if (j - i < 24) for (let k = i; k < j; k++) rows[k]!.open = true;
    i = j;
  }

  r.groups.forEach((G, gi) => {
    const S = r.src[gi]!;
    // Map an arc position on an edge to route s.
    const toRoute = (k: number, es: number) => (r.i0 + k) * STEP + (es - S[k]!.s) * (S[k]!.k > 0 ? 1 : -1);
    const done = new Set<string>();
    const placed: number[] = [];
    const stops: number[] = [];
    const inRun = (s: number, m = 0) => s > r.i0 * STEP + m && s < r.i1 * STEP - m;
    const free = (s: number) => {
      if (!inRun(s, 5) || !straight(s, 4, 0.02) || placed.some((p) => Math.abs(p - s) < 12)) return false;
      for (let k = -4; k <= 4; k += 2) { const row = rows[Math.round((s + k) / STEP)]!; if (row.open || !row.paint[gi] || (row.cross && Math.abs(row.cross.s - s) < row.cross.half + 5)) return false; }
      return true;
    };
    const pack = (s: number, codes: number[]) => {
      const w = rows[Math.round(s / STEP)]!, gl = w.left - (gi ? r.groups[0]!.n * w.laneW + r.median : 0);
      let packed = 0;
      // Only the lanes under a race feature lose their arrows.
      codes.slice(0, 7).forEach((c, l) => { if (c && !(l === 0 && w.bus[gi]) && !blocked(s, 3, gl - (l + 0.5) * w.laneW, 0.6)) packed += c * 8 ** l; });
      return packed;
    };
    const putArrows = (s0: number, codes: number[]) => {
      // Arrows against the race direction would point back at the driver.
      if (G.dir < 0 || !codes.some(Boolean)) return;
      let s = s0, packed = 0, best = 0;
      for (const o of [0, -4, 4, -8, 8]) {
        if (!free(s0 + o)) continue;
        const v = pack(s0 + o, codes), n = v.toString(8).replace(/0/g, '').length;
        if (n > best) { best = n; s = s0 + o; packed = v; }
        if (n >= codes.filter(Boolean).length - (G.bus ? 1 : 0)) break;
      }
      if (!packed) return;
      placed.push(s);
      each(s - 6, s + 6, (row) => { row.arrow[gi] = s; row.arrows[gi] = packed; });
    };
    const laneCodes = (ls: LaneSpec[]) => Array.from({ length: G.n }, (_, l) => arrowCode(arrowFor(ls[l + G.drop]?.turns ?? [])));
    /** Fitted lane of real lane `l`; an edge with fewer lanes keeps to the side its lanes continue on. */
    const shiftOf = (h: Hit) => laneShift(plan, h, G);
    const later: (() => void)[] = [];
    const outer = (k: number) => (k === 0 ? gi === 0 : gi === last);
    S.forEach((h, k) => {
      if (!h) return;
      const row = rows[r.i0 + k]!, g = h.g, a = h.app, L = streetLayout(plan, g);
      if (G.bus) {
        const b = L.bus.find((x) => x.dir === a.dir), code = b?.bus === 'part' ? BUS.part : BUS.full;
        if (b) row.bus[gi] = inSpan(b.ticks, h.s) ? code + 4 : inSpan(b.solid, h.s) ? code : inSpan(b.broken, h.s) ? code + 2 : h.s > g.s0 + 2 && h.s < g.s1 - 2 ? 0 : k > 0 ? rows[r.i0 + k - 1]!.bus[gi]! : row.bus[gi]!;
        else row.bus[gi] = 0;
      }
      if (inSpan(g.dense, h.s)) row.dense[gi] = true;
      if (r.median > 0 && L.kerbs.some((kb) => kb.medianPaved)) row.paved = true;
      for (const v of L.dividers) if (h.s >= v.s0 && h.s <= v.s1) {
        const kk = (a.dir === 1 ? v.after : L.lanes - v.after) - G.drop + shiftOf(h);
        if (kk >= 1 && kk < G.n && kk < 8) row.divider[gi] = kk + (v.double ? 8 : 0);
      }
      for (const z of L.hatches) if (h.s >= z.s0 && h.s <= z.s1) {
        const k = (z.after === 0) === h.k > 0 ? 0 : 1;
        if (z.kind === 'shoulder' && (z.after === 0 || z.after === L.lanes) && outer(k) && Math.abs(P[r.i0 + k]!.q.curvature) < 0.015) row.hatch[k] = true;
      }
      for (const k of [0, 1]) if (outer(k) && !G.drop) {
        const kb = kerbOf(plan, h, k);
        row.edge[k] = KERB[kb.line];
      }
      const ah = plan.ahead(g, a);
      if (ah && ah.app.control === 'signal' && (a.down - h.s) * a.dir + ah.dist < 40) row.dense[gi] = true;
      for (const z of g.zigs) if (h.s >= z.s0 && h.s <= z.s1) {
        const k = z.side * h.k > 0 ? 0 : 1;
        if (outer(k) && (row.edge[k] === EDGE.double || row.edge[k] === EDGE.single)) row.edge[k] = z.dbl ? EDGE.zig2 : EDGE.zig;
      }
      const id = `${h.e.id}`;
      if (done.has(id)) return;
      done.add(id);
      const marks = plan.marksOn(g).filter((m) => m.dir === a.dir);
      if (a.stop !== null && a.control === 'signal' && !MISPLACED_STOPS.has(h.e.geo[0]!)) {
        const s = toRoute(k, a.stop);
        if (inRun(s, 2) && !stops.some((o) => Math.abs(o - s) < 15)) {
          stops.push(s);
          each(s - 3, s + 3, (w) => { w.stop[gi] = s; });
          const [x, y] = G.dir > 0 ? [s, s + 14] : [s - 14, s];
          each(x, y, (w, i) => { if ((i * STEP - s) * G.dir > 0) w.paint[gi] = false; });
          each(G.dir > 0 ? s - 40 : s, G.dir > 0 ? s : s + 40, (w) => { w.dense[gi] = true; });
          if (!g.fast && g.rank >= 2) later.push(() => {
            const near = marks.filter((m) => m.sym && (a.stop! - m.s) * a.dir < 60);
            const codes = laneCodes(a.lanes);
            const sh = shiftOf(h);
            for (const m of near) { const l = m.lane - G.drop + sh; if (l >= 0 && l < G.n) codes[l] = arrowCode(m.sym); }
            putArrows(s - G.dir * 10, codes);
            putArrows(s - G.dir * 34, codes);
          });
        }
      }
      for (const x of g.xing) {
        if (x.kind === 'informal') continue;
        const s = toRoute(k, x.at.s), half = Math.max(2.4, Math.min(4, x.width)) / 2;
        if (!inRun(s, 4) || blocked(s, half) || rows[Math.round(s / STEP)]!.cross || Math.abs(ctx.sample(pi, s).curvature) > 0.04) continue;
        const cross = { s, half, zebra: x.kind === 'zebra' };
        each(s - half - 3, s + half + 3, (w) => { w.cross = cross; });
      }
      for (const b of g.boxes) later.push(() => {
        // Fit the surveyed box to the same lanes of this group.
        const e = h.e, n = a.lanes.length, kerb = e.split + a.dir * n * e.laneWidth;
        const u0 = ((kerb - (a.dir > 0 ? b.l1 : b.l0)) * a.dir) / e.laneWidth - G.drop, u1 = ((kerb - (a.dir > 0 ? b.l0 : b.l1)) * a.dir) / e.laneWidth - G.drop;
        const lo = clamp(Math.round(u0), 0, G.n), hi = clamp(Math.round(u1), 0, G.n);
        if (hi - lo < 1) return;
        const s = toRoute(k, (b.s0 + b.s1) / 2), w = rows[clamp(Math.round(s / STEP), r.i0, r.i1)]!;
        const gl = w.left - (gi ? r.groups[0]!.n * w.laneW + r.median : 0), gw = G.n * w.laneW, mid = ((lo + hi) / 2) * w.laneW;
        putBox(s, b.s1 - b.s0, G.dir > 0 ? gl - mid : gl - gw + mid, ((hi - lo) * w.laneW) / 2 - 0.35);
      });
      later.push(() => {
        const ms = marks.filter((m) => m.sym), sh = shiftOf(h);
        for (const m of ms) {
          const codes = new Array<number>(G.n).fill(0);
          for (const o of ms) { const l = o.lane - G.drop + sh; if (Math.abs(o.s - m.s) < 6 && l >= 0 && l < G.n) codes[l] = arrowCode(o.sym); }
          putArrows(toRoute(k, m.s), codes);
        }
      });
    });
    // Bridge short breaks in the bus line and the kerb paint.
    const mend = (get: (w: Row) => number, put: (w: Row, v: number) => void, most: number) => {
      for (let i = r.i0 + 1; i < r.i1; i++) {
        const a = get(rows[i - 1]!), v = get(rows[i]!);
        if (v === a) continue;
        let j = i; while (j < r.i1 && j - i < most && get(rows[j]!) === v) j++;
        if (j - i < most && get(rows[j]!) === a) for (let k = i; k < j; k++) put(rows[k]!, a);
      }
    };
    // Rows between matched edges continue the pattern before them.
    for (let k = 1; k < S.length; k++) if (!S[k]) rows[r.i0 + k]!.bus[gi] = rows[r.i0 + k - 1]!.bus[gi]!;
    mend((w) => w.bus[gi]!, (w, v) => { w.bus[gi] = v; }, 8);
    for (let i = r.i0; i <= r.i1;) {
      if (!rows[i]!.bus[gi]) { i++; continue; }
      let j = i; while (j <= r.i1 && rows[j]!.bus[gi]) j++;
      if (j - i < 15) for (let m = i; m < j; m++) rows[m]!.bus[gi] = 0;
      i = j;
    }
    for (const k of [0, 1]) if (outer(k)) mend((w) => w.edge[k]!, (w, v) => { w.edge[k] = v; }, 12);
    pending.push(...later);
  });
  function putBox(s0: number, len: number, d: number, hw: number) {
    const hl = clamp(len, 6, 20) / 2;
    const s = [0, -4, 4, -8, 8].map((o) => s0 + o).find((c) => !(c - hl < r.i0 * STEP + 2 || c + hl > r.i1 * STEP - 2 || blocked(c, hl, d, hw - 0.8) || !straight(c, hl)));
    if (s === undefined) return;
    const row = rows[Math.round(s / STEP)]!;
    if (row.box) return;
    const q = ctx.frameAt(pi, s), c = Ctx.pt(q, d), [fx, fz] = fwdOf(q);
    const box: Box = { x: c[0], z: c[2], fx, fz, hl, hw };
    each(s - hl - 4, s + hl + 4, (w) => { if (!w.box) w.box = box; });
  }
  const seenJ = new Set<number>();
  for (let i = r.i0; i <= r.i1; i++) {
    const j = P[i]!.junction; if (!j || seenJ.has(j.id)) continue;
    seenJ.add(j.id);
    const ring = r.seen.single ? null : boxOf(plan, j);
    if (!ring?.length) continue;
    let e = i; while (e < r.i1 && P[e + 1]!.junction === j) e++;
    const sm = ((i + e) / 2) * STEP, q = ctx.frameAt(pi, sm), [fx, fz] = fwdOf(q);
    const al = ring.map((p) => (p.x - q.pos.x) * fx + (p.z - q.pos.z) * fz), ac = ring.map((p) => latOf(q, p.x, p.z));
    const row = rows[Math.round(sm / STEP)]!, W = widthOf(r, row.laneW);
    const lo = Math.max(Math.min(...ac), row.left - W + 0.6), hi = Math.min(Math.max(...ac), row.left - 0.6, lo + 10);
    if (hi - lo < 3) continue;
    putBox(sm + (Math.min(...al) + Math.max(...al)) / 2, Math.max(...al) - Math.min(...al), (lo + hi) / 2, (hi - lo) / 2);
  }
  for (const f of pending.splice(0)) f();
  // White zigzags lead up to zebra crossings.
  for (const x of new Set(rows.slice(r.i0, r.i1 + 1).map((w) => w.cross))) if (x?.zebra) each(x.s - x.half - 16, x.s + x.half + 16, (w) => { w.edge[0] = w.edge[1] = EDGE.zigW; });
  // Trim hatching and dividers that are too short to read, and hold them back from the ends of a stretch.
  for (const k of [0, 1]) {
    for (let i = r.i0; i <= r.i1;) {
      if (!rows[i]!.hatch[k]) { i++; continue; }
      let j = i; while (j <= r.i1 && rows[j]!.hatch[k]) j++;
      const ok = (m: number) => m >= r.i0 && m <= r.i1 && !rows[m]!.open && rows[m]!.kerbPaint;
      let a = i, b = j;
      while (a < b && !(ok(a) && ok(a - 6))) a++;
      while (b > a && !(ok(b - 1) && ok(b + 5))) b--;
      for (let m = i; m < j; m++) if (m < a || m >= b || b - a < 12) rows[m]!.hatch[k] = false;
      i = j;
    }
  }
}

/** Texels per row in the packed layout. */
export const TEXELS = 9;
export const pack4 = (a: number, b: number, c = 0, d = 0) => a + b * 8 + c * 64 + d * 512;

/** Pack rows for the shader. */
export function packLayout(l: Layout): Float32Array {
  const out = new Float32Array(l.rows.length * TEXELS * 4);
  l.rows.forEach((w, i) => {
    const r = w.run; if (!r) return;
    const o = i * TEXELS * 4, A = r.groups[0]!, B = r.groups[1];
    const set = (t: number, x: number, y: number, z: number, v: number) => out.set([x, y, z, v], o + t * 4);
    const flags = (w.open ? 1 : 0) | (w.paint[0] ? 2 : 0) | (w.paint[1] ? 4 : 0) | (w.dense[0] ? 8 : 0) | (w.dense[1] ? 16 : 0) | (A.dir < 0 ? 32 : 0) | (B && B.dir < 0 ? 64 : 0)
      | (w.mouth[0] ? 128 : 0) | (w.mouth[1] ? 256 : 0) | (w.kerbPaint ? 512 : 0) | (r.stripe[0] && !w.deck ? 1024 : 0) | (r.stripe[1] && !w.deck ? 2048 : 0)
      | (w.hatch[0] ? 4096 : 0) | (w.hatch[1] ? 8192 : 0) | (r.concrete ? 16384 : 0) | (w.cross?.zebra ? 32768 : 0);
    // Bridge decks stay asphalt across the whole corridor.
    const gnd = (k: number) => (w.deck ? GROUND.apron : r.ground[k]!);
    set(0, w.left, w.laneW, r.median, w.w);
    set(1, A.n, B?.n ?? 0, flags, pack4(w.bus[0], w.bus[1], gnd(0), gnd(1)) + (w.divider[0] + w.divider[1] * 16) * 4096);
    set(2, pack4(w.edge[0], w.edge[1]), w.stop[0], w.stop[1], w.cross?.s ?? NONE);
    set(3, w.arrow[0], w.arrows[0], w.arrow[1], w.arrows[1]);
    // z is filled at runtime by followCuts().
    set(4, w.cross?.half ?? 0, 0, 0, 0);
    if (w.box) { set(5, w.box.x, w.box.z, w.box.fx, w.box.fz); set(6, w.box.hl, w.box.hw, w.box.cross ? 1 : 0, 0); }
    set(7, w.shoulder[0], w.shoulder[1], w.deck ? 1 : w.paved ? 2 : 0, w.calm);
    const c0 = w.clear[0] ?? [0, 0], c1 = w.clear[1] ?? [0, 0];
    set(8, c0[0], c0[1], c1[0], c1[1]);
  });
  return out;
}
