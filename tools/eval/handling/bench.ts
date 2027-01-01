/**
 * Purpose-built TrackRuntime for handling measurements.
 * Endless ground crossed by a straight route heading north (-Z). Distance along the route `d` is -z;
 * lateral offset `l` is -x (+left). `s` = d + RUNBACK so karts can reverse behind the start.
 * Every feature is exposed through all contract channels (TrackDef zones, GroundHit fields, query methods),
 * because adapters may read any of them.
 */
import type { Vec3 } from '../../../src/core/math';
import type { SurfaceType } from '../../../src/sim/types';
import type { BoostPadDef, Checkpoint, GroundHit, Pose, RampDef, RouteSample, TrackDef, TrackRuntime, WallHit, ZoneShape } from '../../../src/sim/trackTypes';

const RUNBACK = 2000;
const LENGTH = 40000;
const HALF_WIDTH = 5000;

/** Strip of ground covering d0 <= d < d1. First match wins; elsewhere is flat asphalt at y = 0. */
export interface Strip {
  d0: number;
  d1?: number;
  /** Height at d0 and d1 (linear slope). */
  y0?: number;
  y1?: number;
  surface?: SurfaceType;
  offroad?: number;
  void?: boolean;
  water?: boolean;
  pad?: boolean;
  /** Ramp lip. launch 0 leaves take-off ballistic. */
  ramp?: { launch: number };
}

/** Infinite wall through (d, l). The free side is the one the normal (nd, nl) points to. */
export interface Wall { d: number; l: number; nd: number; nl: number }

export interface BenchSpec {
  strips?: Strip[];
  walls?: Wall[];
  /** [d, l] spawn for each kart. */
  spawns?: [number, number][];
}

export const along = (p: Vec3) => -p.z;
export const world = (d: number, l = 0, y = 0): Vec3 => ({ x: -l, y, z: -d });

export interface Bench extends TrackRuntime {
  /** Enable walls after the run-up. Walls are only ever read through wallAt/wallsAt. */
  walls: Wall[];
}

function heightOf(s: Strip | undefined, d: number) {
  if (!s) return { y: 0, slope: 0 };
  const y0 = s.y0 ?? 0, y1 = s.y1 ?? y0;
  if (y0 === y1 || s.d1 === undefined) return { y: y0, slope: 0 };
  const slope = (y1 - y0) / (s.d1 - s.d0);
  return { y: y0 + slope * (d - s.d0), slope };
}

export function createBench(spec: BenchSpec = {}): Bench {
  const strips = spec.strips ?? [];
  const end = (s: Strip) => s.d1 ?? LENGTH - RUNBACK;
  const find = (d: number) => strips.find((s) => d >= s.d0 && d < end(s));
  const yAt = (d: number) => heightOf(find(d), d).y;

  const shape = (s: Strip): ZoneShape => {
    const a = s.d0, b = end(s), y0 = s.y0 ?? 0, y1 = s.y1 ?? y0;
    return {
      sStart: a + RUNBACK, sEnd: b + RUNBACK, lateralMin: -HALF_WIDTH, lateralMax: HALF_WIDTH, route: 'main',
      box: { center: world((a + b) / 2, 0, (y0 + y1) / 2), half: { x: HALF_WIDTH, y: Math.abs(y1 - y0) / 2 + 4, z: (b - a) / 2 }, heading: 0 },
    };
  };
  const spawn: Pose[] = (spec.spawns ?? [[0, 0]]).map(([d, l]) => ({ pos: world(d, l, yAt(d)), heading: 0 }));
  const pad = new Map<Strip, BoostPadDef>(), ramp = new Map<Strip, RampDef>();
  const def: TrackDef = {
    id: 'eval-handling-bench', name: 'Handling bench', layout: 'sprint', laps: 1, inCity: false, killY: -60,
    main: { id: 'main', points: [
      { ...world(-RUNBACK, 0, yAt(-RUNBACK)), width: HALF_WIDTH * 2, walls: 'none', surface: 'asphalt' },
      { ...world(LENGTH - RUNBACK), width: HALF_WIDTH * 2, walls: 'none', surface: 'asphalt' },
    ] },
    spawn, boostPads: [], ramps: [], water: [], checkpoints: [], pickups: [],
  };
  strips.forEach((s, i) => {
    if (s.pad) { const p = { id: `pad-${i}`, shape: shape(s) }; pad.set(s, p); def.boostPads!.push(p); }
    if (s.ramp) { const r = { id: `ramp-${i}`, shape: shape(s), launch: s.ramp.launch, trickable: true }; ramp.set(s, r); def.ramps!.push(r); }
    if (s.water) def.water!.push({ id: `water-${i}`, shape: shape(s), y: s.y0 ?? 0, drivable: true, flow: { x: 0, y: 0, z: 0 } });
  });
  const zoneOf = new Map(strips.map((s, i) => [s, s.water ? `water-${i}` : pad.get(s)?.id ?? ramp.get(s)?.id]));
  const surfaceOf = (s?: Strip): SurfaceType => s?.surface ?? (s?.water ? 'water' : s?.pad ? 'boost' : 'asphalt');

  const sample = (sIn: number, lateral: number): RouteSample => {
    const s = Math.min(LENGTH, Math.max(0, sIn)), d = s - RUNBACK, st = find(d);
    const { y, slope } = heightOf(st, d), n = Math.hypot(1, slope);
    return {
      route: 'main', s, routeS: s, lateral, center: world(d, 0, y), tangent: { x: 0, y: slope / n, z: -1 / n },
      up: { x: 0, y: 1 / n, z: slope / n }, heading: 0, halfWidth: HALF_WIDTH, surface: surfaceOf(st), curvature: 0,
      traversal: st?.water ? 'water' : st?.void ? 'air' : 'road',
      left: { kind: 'verge', halfWidth: HALF_WIDTH }, right: { kind: 'verge', halfWidth: HALF_WIDTH },
    };
  };
  const safeS = (s: number) => {
    let d = s - RUNBACK;
    for (let i = 0; i <= strips.length; i++) { const st = find(d); if (!st || !(st.void || st.ramp)) break; d = st.d0 - 20; }
    return d + RUNBACK;
  };
  const checkpoints: Checkpoint[] = Array.from({ length: 40 }, (_, index) => {
    const m = sample(RUNBACK + (index + 1) * 500, 0);
    return { index, s: m.s, pos: m.center, heading: 0, halfWidth: HALF_WIDTH };
  });
  def.checkpoints = checkpoints.map((c) => c.s);

  const walls: Wall[] = [...(spec.walls ?? [])];
  const wallsAt = (p: Vec3, r: number): WallHit[] => {
    const out: WallHit[] = [];
    for (const w of walls) {
      const n = Math.hypot(w.nd, w.nl), nd = w.nd / n, nl = w.nl / n;
      const dist = (-p.z - w.d) * nd + (-p.x - w.l) * nl;
      if (dist < r) out.push({ point: { x: p.x + nl * dist, y: p.y, z: p.z + nd * dist }, normal: { x: -nl, y: 0, z: -nd }, depth: r - dist });
    }
    return out.sort((a, b) => b.depth - a.depth);
  };

  return {
    def, length: LENGTH, loop: false, checkpoints, walls,
    racingLines: [{ id: 'bench', weight: 1, points: Array.from({ length: 80 }, (_, i) => ({ ...world(i * 400), s: RUNBACK + i * 400 })) }],
    groundAt(p, maxStep = 1.5): GroundHit | null {
      const d = along(p), s = find(d);
      if (s?.void) return null;
      const { y, slope } = heightOf(s, d), n = Math.hypot(1, slope);
      if (y > p.y + maxStep) return null;
      const hit: GroundHit = { y, normal: { x: 0, y: 1 / n, z: slope / n }, surface: surfaceOf(s), offroad: s?.offroad ?? 0, route: 'main' };
      const z = s && zoneOf.get(s);
      if (z) hit.zoneId = z;
      if (s?.ramp) { hit.trickable = true; if (s.ramp.launch > 0) hit.launch = s.ramp.launch; }
      return hit;
    },
    wallsAt, wallAt: (p, r) => (walls.length ? wallsAt(p, r)[0] ?? null : null),
    project: (p) => sample(along(p) + RUNBACK, -p.x),
    sampleAt: (s) => sample(s, 0),
    pointAt: (s, l = 0) => { const d = Math.min(LENGTH, Math.max(0, s)) - RUNBACK; return world(d, l, yAt(d)); },
    deltaS: (a, b) => b - a,
    spawnPose: (i) => spawn[i % spawn.length],
    respawnPose: (s) => ({ pos: sample(safeS(s), 0).center, heading: 0 }),
    boostPadAt: (p) => pad.get(find(along(p))!) ?? null,
    rampAt: (p) => ramp.get(find(along(p))!) ?? null,
    waterAt: (p) => { const s = find(along(p)); return s?.water ? { y: s.y0 ?? 0, flow: { x: 0, y: 0, z: 0 }, drivable: true, zoneId: zoneOf.get(s) } : null; },
    hazardsAt: () => [], railNear: () => null, railSample: () => null, wallRideAt: () => null, glideZoneAt: () => null,
  };
}
