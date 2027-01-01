// Guidance for long authored glide corridors. The neutral glide path is re-based onto the
// corridor's nominal flight line, so pitch, dive speed, updrafts and class scaling keep working.
import { clamp, damp } from '../kart';
import { armGlide } from '../moves/traversal/glide';
import { K, get } from '../moves/traversal/state';
import type { Tuning } from '../tuning';
import { SIM_DT, headingOf, wrapAngle, type KartEvent, type KartInput, type KartState, type KartWorld } from '../types';
import type { GlideZoneDef, RouteSample, TrackRuntime } from '../../trackTypes';

export interface CorridorUpdraft { x: number; z: number; radius: number; lift: number; bottom: number; top: number }

/** Optional `flight` block on a GlideZoneDef. Heights: `y0` at `sStart`, falling by `slope` per metre. */
export interface CorridorFlight {
  y0: number;
  slope: number;
  halfWidth: number;
  /** Metres of landing zone after `sEnd`. */
  landing?: number;
  above?: number;
  below?: number;
  updrafts?: CorridorUpdraft[];
}

interface Corridor extends CorridorFlight {
  id: string;
  route: string;
  length: number;
  /** Metres past the start for a kart's (main s, route), or null on another route. */
  along(s: number, route: string): number | null;
  at(u: number, offset: number): { x: number; y: number; z: number };
}

export interface CorridorState {
  lift: number; band: number;
  /** Metres added to the neutral height, set by the track for the route being flown. */
  bias?: number;
  /** Seconds of progress a dive may still win, and how much more climbing may add over this flight. */
  bank?: number; earn?: number;
  /** Seconds of sustained climbing. */
  pull?: number;
  /** Smoothed speed change from pitch. */
  surge?: number;
}

/**
 * Speed change for pitch inside a guided glide. The guide guarantees the landing, so a dive is a
 * short burst paid from a small bank. Climbing costs a little and refills the bank with interest;
 * once the bank is full, or the flight's allowance is spent, climbing is free.
 */
function surge(st: CorridorState, p: number, G: Tuning['glideGuide']): number {
  let bank = st.bank ?? G.diveBank, earn = st.earn ?? G.diveEarn;
  // Brief corrections are free and earn nothing, so wiggling the stick gains no advantage.
  const pull = (st.pull = p < -0.2 ? (st.pull ?? 0) + SIM_DT : 0);
  let want = 0;
  if (p > 0.05 && bank > 0) {
    want = G.tradeoff * p * clamp(bank / 0.04, 0.25, 1);
  } else if (pull > G.climbDelay && bank < G.bankMax && earn > 0) {
    want = G.climbCost * p;
  }
  const s = (st.surge = damp(st.surge ?? 0, want, 6, SIM_DT));
  // Time won this tick against neutral pace.
  const won = (s / (1 + s)) * SIM_DT;
  if (s > 0) bank = Math.max(0, bank - won);
  else if (s < 0) {
    const bonus = Math.min(earn, -won * G.climbBonus);
    earn -= bonus;
    bank = Math.min(G.bankMax, bank - won + bonus);
  }
  st.bank = bank; st.earn = earn;
  return Math.abs(s) < 1e-4 ? 0 : s;
}

const sstep = (v: number) => { const x = clamp(v, 0, 1); return x * x * (3 - 2 * x); };

function fromZone(tr: TrackRuntime, z: GlideZoneDef & { flight?: CorridorFlight }): Corridor | null {
  const { sStart, sEnd, route } = z.shape ?? {};
  if (!z.flight || sStart === undefined || sEnd === undefined) return null;
  const r = route ?? tr.def.main.id;
  const len = tr.loop ? (sEnd - sStart + tr.length) % tr.length : sEnd - sStart;
  const main = (id: string) => (id === 'main' || id === tr.def.main.id ? tr.def.main.id : id);
  return {
    ...z.flight, id: z.id, route: main(r), length: len,
    along(s, rt) {
      if (main(rt) !== main(r)) return null;
      return tr.loop ? ((s - sStart + 100 + tr.length) % tr.length) - 100 : s - sStart;
    },
    at: (u, o) => tr.pointAt(sStart + u, o, r),
  };
}

/** Uses the compiled glides of the course runtime (exact on branches and wraps), else `flight` blocks. */
export function corridorsOf(tr: TrackRuntime): CorridorMap | null {
  const list: Corridor[] = [];
  const t = (tr as { track?: any }).track;
  if (!list.length && Array.isArray(t?.data?.glides) && typeof t.toPath === 'function' && t.strips) {
    for (const g of t.data.glides) {
      const st = t.strips[g.path];
      list.push({
        id: g.id, route: t.data.paths[g.path].id, length: g.s1 - g.s0, landing: g.landing1 - g.s1,
        y0: g.flightY, slope: g.flightSlope, halfWidth: g.halfWidth, above: g.above, below: g.below, updrafts: g.updrafts,
        along(s, r) {
          if (t.pathIndex(r) !== g.path) return null;
          const p = t.toPath(g.path, s);
          return st?.closed ? st.delta(g.s0, p) : p - g.s0;
        },
        at: (u, o) => t.pointAt(g.path, g.s0 + u, o),
      });
    }
  }
  if (!list.length) for (const z of tr.def.glideZones ?? []) { const c = fromZone(tr, z); if (c) list.push(c); }
  return list.length ? new CorridorMap(list) : null;
}

export interface Fix { c: Corridor; u: number }

export class CorridorMap {
  private scratch: Tuning | null = null;
  constructor(readonly list: Corridor[]) {}

  find(s: number, route: string, k: KartState, lateral: number): Fix | null {
    for (const c of this.list) {
      const u = c.along(s, route);
      if (u === null || u < -12 || u > c.length + (c.landing ?? 60)) continue;
      if (Math.abs(lateral) > c.halfWidth + 15) continue;
      if (k.pos.y < c.y0 + c.slope * u - Math.max(60, (c.below ?? 20) * 3)) continue;
      return { c, u };
    }
    return null;
  }

  /** Open the glider for a kart that arrives in the corridor already airborne. */
  enter(f: Fix, k: KartState, at: RouteSample | undefined, world: KartWorld, events: KartEvent[], t: Tuning): boolean {
    if (k.mode !== 'air' || !t.traversal.enabled || f.u < 0 || f.u > f.c.length - 15) return false;
    if (at?.traversal && at.traversal !== 'glide') return false;
    if (get(k, K.xfer) !== 0) return false;
    k.ext[K.glideArm] = t.traversal.glide.armGrace;
    k.ext[K.glideLaunch] = -1;
    k.speed = Math.max(k.speed, t.traversal.glide.minSpeedFrac * t.speed.topSpeed * k.speedScale + 0.5);
    armGlide(k, { world, events, t, dt: SIM_DT });
    return (k.mode as string) === 'glide';
  }

  /** Returns tuning whose glide sink follows the corridor. Mutates `st` and the kart heading. */
  guide(f: Fix, st: CorridorState, k: KartState, input: KartInput, lateral: number, t: Tuning): Tuning {
    const G = t.glideGuide, gl = t.traversal.glide, { c, u } = f;
    const v = Math.max(8, k.speed);
    const remain = c.length - u;
    const ref = c.y0 + c.slope * u;

    let up = 0;
    for (const d of c.updrafts ?? []) {
      if (k.pos.y < d.bottom || k.pos.y > d.top) continue;
      const dist = Math.hypot(k.pos.x - d.x, k.pos.z - d.z);
      if (dist < d.radius) up = Math.max(up, d.lift * clamp((d.top - k.pos.y) / 5, 0, 1) * clamp((d.radius - dist) / 3, 0.3, 1));
    }
    st.lift = up > 0 ? Math.min(G.updraftMax, st.lift + up * SIM_DT) : Math.max(0, st.lift - G.updraftDecay * SIM_DT);

    const pin = clamp(input.pitch, -1, 1);
    const close = sstep(remain / G.settle);
    let free = pin >= 0 ? Math.min(G.bandDown, (c.below ?? Infinity) * G.bandShare) : Math.min(G.bandUp, (c.above ?? Infinity) * G.bandShare);
    const bias = G.routeBias ? st.bias ?? 0 : 0;
    // Keep clear of the safety net or ground under the corridor.
    if (pin >= 0 && remain > 0) free = Math.min(free, Math.max(0, ref + bias - (k.pos.y - k.groundDist) - G.netClearance));
    st.band = damp(st.band, -pin * free, G.bandResponse, SIM_DT);
    // Stay well above the landing edge so a dive cannot drop short of it.
    const spare = remain > 0 ? Math.max(0, -c.slope * remain * 0.3) : Infinity;
    const target = ref + Math.max(-spare, (st.band + st.lift + bias) * close);

    // Follow the line, closing any height error over about a second and a half.
    const want = c.slope + clamp((target - k.pos.y) / (v * G.catchUp), -G.maxFix, G.maxFix);
    let base = Math.min(-0.004, want);
    // Past the corridor, dive onto the landing zone.
    if (remain < 0) {
      const left = Math.max(15, (c.landing ?? 60) * 0.85 + remain);
      const h = k.pos.y - (c.y0 + c.slope * (c.length + (c.landing ?? 60) * 0.4));
      base = Math.min(base, -Math.max(0, h) / left - 0.03);
    }

    // Ease back from the corridor edges and line up for the landing.
    const room = remain > 0 ? c.halfWidth * G.edge : 3;
    // Look ahead along the heading so faster steering still stops inside the corridor.
    const ahead = c.at(u + 20, 0), from = c.at(u, 0);
    const rel = wrapAngle(k.heading - headingOf(ahead.x - from.x, ahead.z - from.z));
    const lead = remain > 0 ? Math.sin(rel) * v * G.edgeLook : 0;
    const seen = lateral + lead;
    const out = Math.abs(seen) - room;
    let yaw = G.yawScale;
    if (out > 0) {
      const p = c.at(u + 35, clamp(lateral, -room * 0.7, room * 0.7));
      const err = wrapAngle(headingOf(p.x - k.pos.x, p.z - k.pos.z) - k.heading);
      const w = G.edgeTurn * SIM_DT * (remain > 0 ? clamp(out / 6, 0.3, 1) : clamp(-remain / 30, 0.3, 1));
      k.heading = wrapAngle(k.heading + clamp(err, -w, w));
      // Ease off any input still pushing outward.
      if (input.steer * seen > 0) yaw *= clamp(1 - out / 6, 0.2, 1);
    }

    // Trim the sink rate by the pitch the glide move is about to use.
    const p = get(k, K.glidePitch);
    const down = Math.max(0, p);
    const climb = Math.max(0, -p);
    const dSlope = G.pitchSlope * down * close * clamp((k.groundDist - G.netClearance) / 3, 0, 1) - G.pitchSlope * 0.6 * climb * (0.3 + 0.7 * close);
    let slope = base - dSlope;
    if (up > 0 && target - k.pos.y > 0.5) slope = Math.max(slope, Math.min(up, (target - k.pos.y) * 2) / v);

    const keep = (this.scratch ??= { ...t, traversal: { ...t.traversal, glide: { ...gl } } } as Tuning).traversal;
    const sc = Object.assign(this.scratch!, t);
    const sgl = Object.assign(keep.glide, gl);
    sc.traversal = Object.assign(keep, t.traversal, { glide: sgl });
    // Shorten the launch hop on corridors so early rings stay in reach.
    sgl.maxLaunch = Math.min(gl.maxLaunch, G.launch);
    if (get(k, K.glideRise) && k.airTime < 0.05 && k.vel.y > G.launch * k.speedScale) k.vel.y = G.launch * k.speedScale;
    sgl.tradeoff = 0;
    sgl.speedFactor = gl.speedFactor * (1 + surge(st, p, G));
    sgl.yawRateDeg = gl.yawRateDeg * yaw;
    sgl.bankEngage = gl.bankEngage * G.bankScale;
    sgl.bankLevel = gl.bankLevel * G.bankScale;
    // The move flies a slope of sink / nominal speed and responds in class-scaled time.
    const nominal = t.speed.topSpeed * sgl.speedFactor;
    if (slope >= -0.004) k.ext[K.glideRise] = 0;
    sgl.climbSink = sgl.diveSink = 1;
    sgl.sink = Math.min(1 / 1.2, -slope) * nominal;
    sgl.flareResponse = G.response / Math.max(0.1, k.speedScale);
    return sc;
  }
}
