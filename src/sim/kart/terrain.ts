// Ground following, collision and recovery for uneven, streamed free-roam terrain.
// Runs around the unmodified core step: while a TerrainDriver steps a kart, the world's
// ground/walls/respawn queries must route through it (see TerrainDriver.attach).
import { clamp, startRecovery, stepKart, type KartMove } from './kart';
import { tuning as liveTuning, type Tuning } from './tuning';
import {
  SIM_DT, makeGroundHit, makeWallHits,
  type GroundHit, type KartEvent, type KartInput, type KartState, type KartWorld, type Pose, type WallHit,
} from './types';

/** Defaults are `tuning.terrain`.
 *  stepUp: Tallest abrupt rise the kart climbs.
 *  stepDown: Tallest abrupt drop the kart follows without leaving the ground.
 *  airStep: Lip the kart can catch while airborne.
 *  bodyHeight: Surfaces lower than this above the floor count as solid; higher ones as overhead.
 *  maxGrade: Steepest climbable rise per metre.
 *  reach: How far ahead of the centre terrain obstacles stop the kart.
 *  crestGap: Minimum clearance below the ballistic arc, `crestLook` seconds ahead.
 *  stuckSeconds: Auto recovery when pinned; 0 disables.
 */
export type TerrainTuning = Tuning['terrain'];

export interface TerrainBounds { minX: number; minZ: number; maxX: number; maxZ: number }
export interface TerrainOptions {
  bounds?: TerrainBounds | null;
  tuning?: Partial<TerrainTuning>;
  respawnNear?: (x: number, y: number, z: number) => Pose | null;
}
/** Raw queries, before the driver's interception. */
export type TerrainProbe = Pick<KartWorld, 'ground' | 'walls'> & {
  /** Full query for the ground the core stands on, when `ground` is a cheap probe. */
  support?: KartWorld['ground'];
};

export interface TerrainState {
  floor: number;
  grade: number;
  /** floor - body height while easing over a step. */
  ease: number;
  ax: number; az: number; ay: number;
  crack: number;
  /** Ticks left to keep checking for a steep face underfoot. */
  steep: number;
  fx: number; fz: number;
  voidTime: number;
  stuck: number;
  safe: Pose[];
}
type TerrainKart = KartState & { terrain?: TerrainState };

const FAR = 5000;
const NONE = NaN;

export function terrainState(k: KartState): TerrainState {
  const y = k.pos.y - k.hopHeight;
  return ((k as TerrainKart).terrain ??= { floor: y, grade: 0, ease: 0, ax: k.pos.x, az: k.pos.z, ay: y, crack: 0, steep: 0, fx: 0, fz: 0, voidTime: 0, stuck: 0, safe: [] });
}

/** One driver per kart; everything lasting is JSON on `k.terrain`. */
export class TerrainDriver {
  private readonly over: Partial<TerrainTuning> | undefined;
  private readonly merged: TerrainTuning = { ...liveTuning.terrain };
  readonly bounds: TerrainBounds | null;
  private respawnNear?: TerrainOptions['respawnNear'];
  private t: Tuning = liveTuning;
  private a = makeGroundHit();
  private b = makeGroundHit();
  private w = makeWallHits(8);
  private k: KartState | null = null;
  private mode: 'idle' | 'move' | 'walls' = 'idle';
  private ox = 0; private oz = 0;
  private ux = 0; private uz = 0;
  private grounded = false;
  private ledge = false;
  private nx = 0; nz = 0;
  private level = 0; private vanish = false; private smooth = false; private top = 0;
  private fx = 0; private fz = 0;
  private launch = NONE;
  private gap = NONE;
  private touched = false;
  private scratch: Partial<Tuning> = {};
  private air = { ...liveTuning.air };
  private rec = { ...liveTuning.recovery };
  private arm: KartMove = { name: 'terrain', step: (k) => { this.begin(k); return false; } };
  private movesFor: readonly KartMove[] | null = null;
  private moves: KartMove[] = [];

  constructor(private raw: TerrainProbe, o: TerrainOptions = {}, t: Tuning = liveTuning) {
    this.over = o.tuning;
    this.t = t;
    this.bounds = o.bounds ?? null;
    this.respawnNear = o.respawnNear;
  }

  /** Read live so a tuner applies at once. */
  get T(): TerrainTuning {
    return this.over ? Object.assign(this.merged, this.t.terrain, this.over) : this.t.terrain;
  }

  /** Wrap a plain world so its queries route through this driver. */
  static attach(world: KartWorld, o: TerrainOptions = {}) {
    const d = new TerrainDriver(world, o);
    const w: KartWorld = {
      ...world,
      ground: (x, y, z, up, out) => d.ground(x, y, z, up, out),
      walls: (x, y, z, r, out) => d.walls(x, y, z, r, out),
      respawn: (x, y, z) => d.respawn(() => world.respawn(x, y, z)),
    };
    return { driver: d, world: w };
  }
  owner: KartState | null = null;

  /** Step a kart in `world`, whose queries route through this driver. */
  step(k: KartState, input: KartInput, world: KartWorld, events: KartEvent[], t: Tuning, moves: readonly KartMove[]): void {
    this.t = t;
    this.owner = k;
    if (moves !== this.movesFor) { this.movesFor = moves; this.moves = [...moves, this.arm]; }
    Object.assign(this.scratch, t);
    Object.assign(this.air, t.air); Object.assign(this.rec, t.recovery);
    this.air.snapDown = 1e6;
    this.rec.stuckSeconds = Infinity;
    this.rec.fallBelowSafe = Infinity;
    this.scratch.air = this.air; this.scratch.recovery = this.rec;
    const s = terrainState(k);
    // Keep the core's own safe-pose and stuck tracking off.
    const timer = k.safeTimer - SIM_DT;
    k.safeTimer = 1e9;
    k.stuckTime = 0;
    this.ledge = this.touched = false;
    this.launch = NONE;
    const prev = k.mode, x0 = k.pos.x, z0 = k.pos.z;
    if (prev === 'knocked') this.begin(k);
    this.gap = NONE;
    try {
      stepKart(k, input, world, events, this.scratch as Tuning, this.moves);
    } finally { this.mode = 'idle'; this.k = null; }
    k.safeTimer = timer;
    if (k.mode === 'recover') return;
    this.settle(k, s, prev, Math.hypot(k.pos.x - x0, k.pos.z - z0), input.throttle, world, events);
  }

  private begin(k: KartState): void {
    this.k = k;
    this.mode = 'move';
    this.ox = k.pos.x; this.oz = k.pos.z;
    this.grounded = k.mode === 'ground' || (k.mode === 'knocked' && k.groundDist <= 0.05);
  }

  /** Height of the highest surface at or below `top`, or NaN. */
  private h(x: number, z: number, top: number, buf: GroundHit = this.a): number {
    const g = this.raw.ground(x, top, z, 0, buf);
    return g ? g.y : NONE;
  }

  private full(x: number, top: number, z: number, out: GroundHit): GroundHit | null {
    return this.raw.support ? this.raw.support(x, top, z, 0, out) : this.raw.ground(x, top, z, 0, out);
  }

  private inside(x: number, z: number, m = 0): boolean {
    const b = this.bounds;
    return !b || (x >= b.minX + m && x <= b.maxX - m && z >= b.minZ + m && z <= b.maxZ - m);
  }

  // ---------------------------------------------------------------- horizontal

  /** Distance along a ray to blocking terrain, or -1. Records how the obstacle was classified. */
  private blocked(x: number, z: number, floor: number, ux: number, uz: number, d: number, step: number, grade: number): number {
    const T = this.T;
    const top = (this.top = floor + T.bodyHeight + Math.max(0, grade) * d);
    const end = this.h(x + ux * d, z + uz * d, top);
    this.endY = end;
    this.vanish = this.smooth = false;
    if (end !== end) {
      // Nothing below but something above: solid ground rising over the search window.
      if (!(this.h(x + ux * d, z + uz * d, floor + FAR, this.b) > floor)) return -1;
      this.vanish = true;
      return this.edge(x, z, ux, uz, 0, d);
    }
    if (end - floor <= step) return -1;
    const n = Math.max(3, Math.ceil(d / 0.2));
    let prev = floor, pd = 0;
    for (let i = 1; i <= n; i++) {
      const di = (d * i) / n;
      const y = i === n ? end : this.h(x + ux * di, z + uz * di, top);
      if (y !== y) continue;
      if (y - prev > step && (y - prev > step + T.maxGrade * (di - pd) || !this.sloped(x, z, ux, uz, pd, di - pd))) {
        this.level = (y + prev) / 2;
        return this.edge(x, z, ux, uz, pd, di);
      }
      prev = y; pd = di;
    }
    // Measure both halves so a low kerb followed by gentle ground stays open.
    const mid = this.h(x + ux * d * 0.5, z + uz * d * 0.5, top);
    const g1 = (mid - floor) / (d * 0.5), g2 = (end - mid) / (d * 0.5);
    if (Math.min(g1, g2) > T.maxGrade || (Math.max(g1, g2) > T.maxGrade && this.sloped(x, z, ux, uz, g1 > g2 ? 0 : d / 2, d / 2))) {
      this.smooth = true;
      this.level = floor + 0.1;
      return this.edge(x, z, ux, uz, 0, d);
    }
    return -1;
  }

  /**
   * Downhill direction and gradient of a continuous steep face around (x, z), stored in fx/fz.
   * Corner samples are compared so a single step is rejected.
   */
  private face(x: number, y: number, z: number): boolean { return this.faceAt(x, y, z, 0.3); }

  private onFace(s: TerrainState, x: number, y: number, z: number): boolean {
    if (s.steep <= 0) return false;
    s.steep--;
    const px = x - s.fx * 0.4, pz = z - s.fz * 0.4, py = this.h(px, pz, y + 1.2);
    if (!this.face(x, y, z) && !(py > y && this.face(px, py, pz))) return false;
    s.steep = 30; s.fx = this.fx; s.fz = this.fz;
    return true;
  }

  private faceAt(x: number, y: number, z: number, e: number): boolean {
    const top = y + 1.2, m = this.T.maxGrade;
    const a = this.h(x + e, z, top), b = this.h(x, z + e, top);
    if (Math.abs(a - y) + Math.abs(b - y) < m * e * 0.9) return false;
    const c = this.h(x - e, z, top), d = this.h(x, z - e, top);
    const gx = (a - c) / (2 * e), gz = (b - d) / (2 * e), g = Math.hypot(gx, gz);
    if (!(g > m)) return false;
    const p = gx * gx > gz * gz ? (a - y) / (y - c) : (b - y) / (y - d);
    if (!(p > 0.4 && p < 2.5)) return false;
    this.fx = -gx / g; this.fz = -gz / g;
    return true;
  }

  /** A rise spread across the interval, as opposed to one abrupt step. */
  private sloped(x: number, z: number, ux: number, uz: number, from: number, len: number): boolean {
    const q = (f: number) => this.h(x + ux * (from + len * f), z + uz * (from + len * f), this.top);
    const a = q(0), b = q(0.5), c = q(1);
    return a === a && Math.min(b - a, c - b) > this.T.maxGrade * len * 0.4;
  }

  private solid(y: number): boolean { return this.vanish ? y !== y : y > this.level; }

  private edge(x: number, z: number, ux: number, uz: number, lo: number, hi: number): number {
    for (let i = 0; i < 5; i++) {
      const m = (lo + hi) / 2;
      if (this.solid(this.h(x + ux * m, z + uz * m, this.top))) hi = m; else lo = m;
    }
    return lo;
  }

  private normal(x: number, z: number, ux: number, uz: number, hit: number): void {
    this.nx = -ux; this.nz = -uz;
    let nx = 0, nz = 0;
    if (this.smooth) {
      const cx = x + ux * (hit + 0.6), cz = z + uz * (hit + 0.6), cy = this.h(cx, cz, this.top + 1);
      if (this.face(cx, cy, cz)) { nx = this.fx; nz = this.fz; }
      else {
        nx = this.h(cx - 0.2, cz, this.top + 1) - this.h(cx + 0.2, cz, this.top + 1);
        nz = this.h(cx, cz - 0.2, this.top + 1) - this.h(cx, cz + 0.2, this.top + 1);
      }
    } else {
      // Occupancy around the contact point points away from the ledge.
      const cx = x + ux * hit, cz = z + uz * hit;
      for (let i = 0; i < 12; i++) {
        const a = (i + 0.25) * (Math.PI / 6), ox = Math.cos(a), oz = Math.sin(a), r = i % 2 ? 0.6 : 0.4;
        if (this.solid(this.h(cx + ox * r, cz + oz * r, this.top))) { nx -= ox; nz -= oz; }
      }
    }
    const l = Math.hypot(nx, nz);
    if (l > 1e-3 && (nx * ux + nz * uz) / l < -0.05) { this.nx = nx / l; this.nz = nz / l; }
  }

  /** A steep face met at an oblique angle, which the along-path test underestimates. */
  private endY = 0;
  private sneak(x: number, z: number, floor: number, ux: number, uz: number, d: number, tick: number): boolean {
    // Reuses the end sample of the last blocked() call. Skip nearly flat ground; sample ~30 Hz.
    const rise = this.endY - floor;
    if (!this.grounded || !(rise > 0.03 * d) || rise > 1.3 || (tick & 3) !== 0) return false;
    return this.face(x + ux * d, this.endY, z + uz * d) && ux * this.fx + uz * this.fz < 0;
  }

  private sweep(k: KartState, floor: number, grade: number): void {
    const T = this.T;
    const x = this.ox, z = this.oz;
    const mx = k.pos.x - x, mz = k.pos.z - z;
    const len = Math.hypot(mx, mz);
    this.ux = this.uz = 0;
    if (len < 1e-6) return;
    const ux = (this.ux = mx / len), uz = (this.uz = mz / len);
    let go = len;
    if (len > T.substep) {
      // Stop at the first contact along the path so thin walls cannot be skipped.
      const n = Math.min(8, Math.ceil(len / T.substep));
      for (let i = 1; i < n; i++) {
        const f = (len * i) / n;
        if (this.raw.walls(x + ux * f, k.pos.y - k.hopHeight, z + uz * f, this.t.wall.radius, this.w) > 0) { go = f; break; }
      }
      k.pos.x = x + ux * go; k.pos.z = z + uz * go;
    }
    const step = this.grounded ? T.stepUp : T.airStep;
    const s = terrainState(k);
    let stop = 0;
    if (this.grounded && this.onFace(s, x, floor, z) && ux * this.fx + uz * this.fz < 0) {
      this.nx = this.fx; this.nz = this.fz;
    } else {
      const hit = this.blocked(x, z, floor, ux, uz, go + T.reach, step, grade);
      if (hit < 0 && this.sneak(x, z, floor, ux, uz, go + T.reach, k.tick)) {
        s.steep = 30; s.fx = this.nx = this.fx; s.fz = this.nz = this.fz;
      } else {
        if (hit < 0) return;
        const smooth = this.smooth;
        this.normal(x, z, ux, uz, hit);
        if (smooth) { s.steep = 30; s.fx = this.nx; s.fz = this.nz; }
        stop = Math.max(0, hit - (smooth ? T.reach * 0.5 : T.reach));
      }
    }
    const nx = this.nx, nz = this.nz;
    const into = -(ux * nx + uz * nz);
    if (go <= stop || into <= 0) return;
    const over = go - stop;
    k.pos.x = x + ux * stop; k.pos.z = z + uz * stop;
    // Slide along the face, edging slightly away.
    const sx = ux + nx * (into + 0.03), sz = uz + nz * (into + 0.03);
    const sl = Math.hypot(sx, sz);
    const slide = sl * over;
    if (sl > 0.05 && this.blocked(k.pos.x, k.pos.z, floor, sx / sl, sz / sl, slide + 0.2, step, 0) < 0) {
      k.pos.x += sx * over; k.pos.z += sz * over;
    }
    this.ledge = true;
  }

  // ---------------------------------------------------------------- vertical

  /** Intercepts the core's ground query for the step in progress. */
  ground(x: number, y: number, z: number, up: number, out: GroundHit): GroundHit | null {
    const k = this.k;
    if (this.mode !== 'move' || !k || x !== k.pos.x || z !== k.pos.z) return (this.raw.support ?? this.raw.ground)(x, y, z, up, out);
    this.mode = 'walls';
    const T = this.T, s = terrainState(k);
    const floor = this.grounded ? y + s.ease : y;
    const grade = this.grounded ? clamp(s.grade, -T.maxGrade, T.maxGrade) : 0;
    this.sweep(k, floor, grade);
    x = k.pos.x; z = k.pos.z;

    if (!this.grounded) {
      s.ease = 0;
      const g = this.full(x, y + T.airStep, z, out);
      if (g && y + Math.max(-this.t.air.maxFall, k.vel.y - this.t.air.gravity * SIM_DT) * SIM_DT <= g.y) this.reset(k, g.y);
      return g;
    }

    const moved = Math.hypot(x - this.ox, z - this.oz);
    const climb = T.maxGrade * moved + 0.02;
    const ceil = floor + T.stepUp + climb;
    let g = this.full(x, ceil, z, out);
    const low = floor - T.stepDown - climb;
    const speed = moved / SIM_DT;
    if (!g || g.y < low) {
      // Bridge hairline cracks, as at tile seams.
      if (moved > 0 && s.crack + moved <= T.crackWidth) {
        const r = T.crackWidth - s.crack + moved;
        const b = this.full(x + this.ux * r, ceil, z + this.uz * r, out);
        if (b && b.y >= low) {
          s.crack += moved;
          s.floor = floor;
          return this.eased(b, floor, s);
        }
        g = this.full(x, ceil, z, out);
      } else if (moved === 0 && s.crack > 0) {
        const b = this.full(s.ax, s.ay + T.stepUp, s.az, out);
        if (b) return this.eased(b, floor, s);
      }
      return this.leave(k, s, g, y, speed);
    }
    s.crack = 0;
    const rise = g.y - floor;
    const expected = s.grade * moved;

    if (speed > T.crestMinSpeed && rise < expected - 0.06 * moved && !g.ramp && g.launch <= 0 && this.crest(x, z, g.y, floor, s.grade, speed)) {
      return this.leave(k, s, g, y, speed);
    }
    if (moved > 1e-5) {
      const jump = rise - expected;
      if (Math.abs(jump) > Math.max(0.05, 1.0 * moved)) {
        s.ease = clamp(s.ease + jump, -0.6, 0.6);
        s.ay += jump;
      }
      const span = Math.hypot(x - s.ax, z - s.az);
      if (span >= 1) {
        const gr = clamp((g.y - s.ay) / span, -1.2, 1.2);
        s.grade += (gr - s.grade) * 0.5;
        s.ax = x; s.az = z; s.ay = g.y;
        if (gr > 0.15 && this.face(x, g.y, z)) { s.steep = 30; s.fx = this.fx; s.fz = this.fz; }
      }
    } else {
      s.grade *= 0.9;
    }
    s.floor = g.y;
    return this.eased(g, g.y, s);
  }

  private eased(g: GroundHit, floor: number, s: TerrainState): GroundHit {
    s.ease *= Math.exp(-this.T.easeRate * SIM_DT);
    if (Math.abs(s.ease) < 1e-3) s.ease = 0;
    g.y = floor - s.ease;
    return g;
  }

  /** True when the ground ahead falls clearly below the ballistic arc. */
  private crest(x: number, z: number, y: number, floor: number, grade: number, speed: number): boolean {
    const T = this.T, G = Math.max(1, this.t.air.gravity);
    const near = 1.5;
    const yn = this.h(x + this.ux * near, z + this.uz * near, y + Math.max(0, grade) * near + T.stepUp);
    if (!(yn < y + grade * near - 0.12)) return false;
    const look = speed * T.crestLook;
    // The arc stays above the ground only until it meets it; sample midway too.
    const arc = (f: number) => floor + grade * look * f - 0.5 * G * (T.crestLook * f) ** 2;
    const top = floor + Math.max(0, grade) * look + T.stepUp;
    const ym = this.h(x + this.ux * look * 0.5, z + this.uz * look * 0.5, top);
    if (!(ym < arc(0.5) - 0.05)) return false;
    const yf = this.h(x + this.ux * look, z + this.uz * look, top);
    return yf < arc(1) - T.crestGap;
  }

  private leave(k: KartState, s: TerrainState, g: GroundHit | null, y: number, speed: number): null {
    this.gap = g ? Math.max(0.01, y - g.y) : 1e4;
    this.launch = k.rampLaunch > 0 ? NONE : clamp(s.grade * Math.max(speed, Math.abs(k.speed)), -15, 20) + Math.max(0, k.hopVel);
    s.grade = s.ease = s.crack = 0;
    return null;
  }

  // ---------------------------------------------------------------- walls

  private collect(x: number, y: number, z: number, r: number, out: WallHit[]): number {
    let n = this.raw.walls(x, y, z, r, out);
    const b = this.bounds;
    if (b && out.length) {
      const add = (nx: number, nz: number, depth: number) => {
        if (depth > 0) { const o = out[n < out.length ? n++ : n - 1]; o.nx = nx; o.nz = nz; o.depth = depth; o.rideable = false; }
      };
      add(1, 0, b.minX - (x - r)); add(-1, 0, x + r - b.maxX);
      add(0, 1, b.minZ - (z - r)); add(0, -1, z + r - b.maxZ);
    }
    return n;
  }

  /** World walls plus bounds and terrain contacts. */
  walls(x: number, y: number, z: number, r: number, out: WallHit[]): number {
    let n = this.collect(x, y, z, r, out);
    if (this.mode === 'walls') {
      if (this.ledge && n < out.length) {
        // The move is already held; a token depth triggers the core's impact response.
        const o = out[n++];
        o.nx = this.nx; o.nz = this.nz; o.depth = 1e-4; o.rideable = false;
        this.ledge = false;
      }
      if (n > 0) this.touched = true;
      if (n <= 1) this.mode = 'idle';
    }
    return n;
  }

  private pushOut(p: { x: number; y: number; z: number }, r: number): boolean {
    for (let i = 0; i < 6; i++) {
      const n = this.collect(p.x, p.y, p.z, r, this.w);
      if (!n) return true;
      let h = this.w[0];
      for (let j = 1; j < n; j++) if (this.w[j].depth > h.depth) h = this.w[j];
      p.x += h.nx * (h.depth + 0.005);
      p.z += h.nz * (h.depth + 0.005);
    }
    return this.collect(p.x, p.y, p.z, r * 0.7, this.w) === 0;
  }

  // ---------------------------------------------------------------- upkeep

  private settle(k: KartState, s: TerrainState, prev: string, actual: number, throttle: number, world: KartWorld, events: KartEvent[]): void {
    const T = this.T;
    const finite = Number.isFinite(k.pos.x + k.pos.y + k.pos.z);
    if (!finite || !this.inside(k.pos.x, k.pos.z, -5)) {
      if (!finite) { k.pos.x = k.lastSafe.x; k.pos.y = k.lastSafe.y; k.pos.z = k.lastSafe.z; }
      startRecovery(k, world, events, this.t);
      return;
    }
    const flew = prev === 'glide' || prev === 'rail' || prev === 'wall';
    if (k.mode !== 'ground' && k.mode !== 'air' && k.mode !== 'knocked') { s.voidTime = 0; s.ease = 0; return; }
    if (this.gap === this.gap && k.mode !== 'ground') {
      k.groundDist = this.gap;
      if (this.launch === this.launch && !flew) {
        k.vel.y = this.launch;
        const e = events.find((e) => e.type === 'takeoff' && e.kart === k.id && e.tick === k.tick);
        if (e) e.value = this.launch;
      }
    }
    const grounded = k.mode === 'ground' || (k.mode === 'knocked' && k.groundDist <= 0.05);
    if (this.touched) {
      this.pushOut(k.pos, this.t.wall.radius * 0.98);
      if (grounded) {
        const y = this.h(k.pos.x, k.pos.z, s.floor + T.stepUp);
        if (y > s.floor - T.stepDown) { s.floor = y; k.pos.y = y - s.ease + k.hopHeight; }
      }
    }
    if (grounded) s.voidTime = 0;
    else {
      s.ease = 0;
      s.voidTime = k.groundDist > 1e3 ? s.voidTime + SIM_DT : 0;
      if (s.voidTime > T.voidSeconds) { startRecovery(k, world, events, this.t); return; }
    }
    if (k.mode !== 'ground' || k.hopping) return;
    if (k.safeTimer <= 0) {
      k.safeTimer = T.safeInterval;
      const last = s.safe[s.safe.length - 1];
      if (!this.touched && (!last || Math.hypot(last.x - k.pos.x, last.z - k.pos.z) >= T.safeSpacing || Math.abs(last.y - s.floor) > 4)) {
        const p = this.valid({ x: k.pos.x, y: s.floor, z: k.pos.z, heading: k.heading });
        if (p) {
          s.safe.push(p);
          while (s.safe.length > T.safeCount) s.safe.shift();
          k.lastSafe = { ...p };
        }
      }
    }
    if (T.stuckSeconds > 0) {
      s.stuck = throttle > 0.5 && actual / SIM_DT < this.t.recovery.stuckSpeed ? s.stuck + SIM_DT : 0;
      if (s.stuck > T.stuckSeconds) { s.stuck = 0; startRecovery(k, world, events, this.t); }
    }
  }

  private reset(k: KartState, y: number): TerrainState {
    const s = terrainState(k);
    s.floor = s.ay = y; s.ax = k.pos.x; s.az = k.pos.z;
    s.grade = s.ease = s.crack = s.steep = s.voidTime = 0;
    return s;
  }

  // ---------------------------------------------------------------- placement

  /** Snapped copy of `p` when a kart can safely stand there. */
  valid(p: Pose): Pose | null {
    if (!this.inside(p.x, p.z, 3)) return null;
    const g = this.raw.ground(p.x, p.y + 1, p.z, 0, this.a);
    if (!g || p.y - g.y > 2 || g.ramp) return null;
    const y = g.y;
    for (let i = 0; i < 4; i++) {
      const h = this.h(p.x + (i === 0 ? 1.5 : i === 1 ? -1.5 : 0), p.z + (i === 2 ? 1.5 : i === 3 ? -1.5 : 0), y + 1);
      if (!(Math.abs(h - y) < 0.6)) return null;
    }
    return this.raw.walls(p.x, y, p.z, this.t.wall.radius + 0.2, this.w) > 0 ? null : { x: p.x, y, z: p.z, heading: p.heading };
  }

  private search(x: number, y: number, z: number, heading: number, maxR = 60): Pose | null {
    for (let r = 0; r <= maxR; r += r < 12 ? 3 : 8) {
      const n = r === 0 ? 1 : 12;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        let gy = this.h(px, pz, y + 3);
        if (gy !== gy) gy = this.h(px, pz, y + FAR);
        if (gy !== gy) continue;
        const p = this.valid({ x: px, y: gy, z: pz, heading });
        if (p) return p;
      }
    }
    return null;
  }

  /** Free a newly placed kart and set its mode. Returns false when no ground exists nearby. */
  place(k: KartState): boolean {
    this.owner = k;
    const p = k.pos, b = this.bounds;
    if (b) { p.x = clamp(p.x, b.minX + 1.2, b.maxX - 1.2); p.z = clamp(p.z, b.minZ + 1.2, b.maxZ - 1.2); }
    k.safeTimer = 0;
    let y = this.h(p.x, p.z, p.y + 1);
    if (y !== y) {
      // Buried in terrain, or over a hole.
      const up = this.h(p.x, p.z, p.y + FAR);
      const near = up === up && up - p.y < 4 ? null : this.search(p.x, p.y, p.z, k.heading, 24);
      if (near) { p.x = near.x; p.y = y = near.y; p.z = near.z; }
      else if (up === up) y = up;
      else {
        this.reset(k, p.y).safe = [];
        k.mode = 'air'; k.groundDist = 1e4;
        return false;
      }
    }
    const air = p.y - y > 0.5;
    if (!air) p.y = y;
    if (!this.pushOut(p, this.t.wall.radius)) {
      const near = this.search(p.x, p.y, p.z, k.heading);
      if (near) { p.x = near.x; p.y = y = near.y; p.z = near.z; }
    } else {
      const y2 = this.h(p.x, p.z, p.y + 1);
      if (y2 === y2) { y = y2; if (!air) p.y = y; }
    }
    const s = this.reset(k, y);
    const d = Math.max(0, p.y - y);
    k.mode = d > 0.5 ? 'air' : 'ground';
    k.groundDist = k.mode === 'air' ? d : 0;
    k.lastSafe = { x: p.x, y, z: p.z, heading: k.heading };
    const v = this.valid(k.lastSafe);
    s.safe = v ? [v] : [];
    return true;
  }

  /** Safe pose for the owning kart: a nearby road if offered, else remembered ground. */
  respawn(fallback: () => Pose): Pose {
    const k = this.owner;
    if (!k) return fallback();
    const s = terrainState(k);
    const last = s.safe[s.safe.length - 1] ?? k.lastSafe;
    const from = k.pos;
    const offered = this.respawnNear?.(last.x, last.y, last.z);
    let pick = offered && Math.hypot(offered.x - last.x, offered.z - last.z) < 60 ? this.valid(offered) : null;
    if (!pick) {
      let newest: Pose | null = null;
      for (let i = s.safe.length - 1; i >= 0; i--) {
        const v = this.valid(s.safe[i]);
        if (!v) continue;
        newest ??= v;
        if (k.mode !== 'ground' && Math.hypot(v.x - from.x, v.z - from.z) < this.T.safeBack) continue;
        pick = v;
        s.safe.length = i + 1;
        break;
      }
      pick ??= newest;
    }
    pick ??= this.search(last.x, last.y, last.z, last.heading);
    s.grade = s.ease = s.crack = s.voidTime = 0;
    if (pick) { s.floor = s.ay = pick.y; s.ax = pick.x; s.az = pick.z; return { ...pick }; }
    return fallback();
  }
}
