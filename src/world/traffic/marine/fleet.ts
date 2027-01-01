/** Where every ambient boat, ship and airliner is at a given time. Pure and deterministic. */
import type { Exclusion } from '../../../core/masks';
import { headingFrom } from '../../../core/math';
import { Rng } from '../../../core/rng';
import type { TrafficVehicle } from '../api';
import { Clearance, NO_CLEARANCE, type CorridorSeg } from '../sim/clearance';
import { MARINE_ID_BASE } from '../sim/shared';
import { CRUISE_BERTH } from './extraData';
import { fitLoops } from './openWater';
import { ambientLanes, circuit, DWELL, fullCircuit, lanes, newSample, outline, sampleAt, wrap, type Circuit, type Lanes } from './routes';

export const BOAT = { length: 14.4, width: 4.2, height: 2.5, draught: 0.9, deckY: 0.4 };
export const LIVERIES = ['yellow', 'gold', 'ochre', 'amber', 'yellow', 'straw'];
/** Second ambient type: a low electric catamaran. Same footprint as the bumboat. */
export const CATAMARAN = 6;
/** Island ferry out of Marina South Pier. */
export const FERRY = 7;
export const FERRY_SIZE = { length: 26, width: 7, height: 7 };
export const CRUISE = 3;
/** Main-pass triangles the marine layer may draw. */
export const TRI_BUDGET = 48000;

export interface Boat {
  id: number; c: Circuit; phase: number; livery: number; seed: number; rank: number;
  x: number; z: number; h: number; v: number; k: number; s: number; next: number; docked: boolean;
  on: boolean; fade: number;
  /** Least share of the fleet this circuit keeps. */
  hold: number;
}
export interface Ship { id: number; x: number; z: number; h: number; v: number; length: number; width: number; kind: number; seed: number; base: number; on: boolean; blocked?: boolean }
export interface Plane { id: number; x: number; y: number; z: number; h: number; pitch: number; v: number; track: number; phase: number; seed: number; on: boolean }

const MIN_HEADWAY = DWELL + 30;
const tmp = newSample();

/** Does any part of a hull at this pose touch the clearance? */
export function hullBlocked(c: Clearance, x: number, y: number, z: number, h: number, halfL: number, halfW: number): boolean {
  if (c.empty) return false;
  const fx = -Math.sin(h), fz = -Math.cos(h), rx = -fz, rz = fx;
  if (c.has(x, y, z, halfW)) return true;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b += 2) {
    if (c.has(x + fx * a * halfL + rx * b * halfW, y, z + fz * a * halfL + rz * b * halfW)) return true;
  }
  return c.has(x + fx * halfL, y, z + fz * halfL) || c.has(x - fx * halfL, y, z - fz * halfL);
}
const boatBlocked = (c: Clearance, x: number, y: number, z: number, h: number) => hullBlocked(c, x, y + 1, z, h, BOAT.length / 2 + 1, BOAT.width / 2 + 1);

function clear(c: Clearance, k: Circuit, y: number): boolean {
  for (let i = 0; i < k.n; i++) if (boatBlocked(c, k.x[i], y, k.z[i], k.h[i])) return false;
  return true;
}

function touches(a: Circuit, b: Circuit): boolean {
  for (let i = 0; i < b.n; i += 4) for (let j = 0; j < a.n; j += 3) if (Math.abs(a.x[j] - b.x[i]) < 14 && Math.abs(a.z[j] - b.z[i]) < 14) return true;
  return false;
}

function nearCourse(c: Clearance, k: Circuit): boolean {
  for (let i = 0; i < k.n; i += 25) for (let j = 0; j < c.segs.length; j += 8) {
    const s = c.segs[j];
    if (Math.abs(s.ax - k.x[i]) < 300 && Math.abs(s.az - k.z[i]) < 300) return true;
  }
  return false;
}

/** Split a route into sub-loops that avoid `c` and, optionally, a region given to other circuits. */
export function reroute(L: Lanes, c: Clearance, y: number, avoid?: (x: number, z: number) => boolean): Circuit[] {
  const whole = fullCircuit(L);
  if (!avoid && (c.empty || clear(c, whole, y))) return [whole];
  const n = L.n, blocked = new Uint8Array(n);
  const at = (lane: [number, number][], i: number) => {
    const p = lane[L.def.ring ? wrap(i - 1, n) : Math.max(0, i - 1)], q = lane[L.def.ring ? wrap(i + 1, n) : Math.min(n - 1, i + 1)];
    const h = headingFrom(q[0] - p[0], q[1] - p[1]);
    const mid = (lane[i][0] + q[0]) / 2, midz = (lane[i][1] + q[1]) / 2;
    return !!avoid?.(lane[i][0], lane[i][1]) || boatBlocked(c, lane[i][0], y, lane[i][1], h) || boatBlocked(c, mid, y, midz, h);
  };
  for (let i = 0; i < n; i++) blocked[i] = at(L.a, i) || at(L.b, i) ? 1 : 0;
  const out: Circuit[] = [];
  const start = L.def.ring ? Math.max(0, blocked.indexOf(1)) : 0;
  if (L.def.ring && !blocked.includes(1)) return [];
  for (let q = 0; q < n; ) {
    if (blocked[wrap(start + q, n)]) { q++; continue; }
    let e = q; while (e + 1 < n && !blocked[wrap(start + e + 1, n)]) e++;
    let a = q, b = e;
    while (b - a >= 10) {
      while (a < b && !(L.turns[wrap(start + a, n)] & 2)) a++;
      while (b > a && !(L.turns[wrap(start + b, n)] & 1)) b--;
      if (b - a < 10) break;
      const k = circuit(L, outline(L, wrap(start + a, n), b - a));
      if (clear(c, k, y)) { out.push(k); break; }
      a++; b--;
    }
    q = e + 1;
  }
  return out;
}

/** Low race decks over water stand on pontoons or piles, so their footprint blocks boats down to the waterline. */
function grounded(segs: readonly CorridorSeg[], masks: readonly Exclusion[], waterY: number): Clearance {
  const top = waterY + 14;
  const low = masks.filter((m) => (m.minY ?? -1e9) < top && (m.maxY ?? 1e9) > waterY).map((m) => ({ ...m, minY: undefined, maxY: undefined }));
  return new Clearance(segs.map((s) => (Math.min(s.ay, s.by) < top ? { ...s, ay: waterY, by: waterY } : s)), low);
}

/** Separate moving `suppress` zones from static exclusions. */
function split(c: Clearance, waterY: number): { fixed: Clearance; moving: Clearance; sig: string } {
  if (c.empty) return { fixed: c, moving: c, sig: '' };
  const inner = c;
  const moving = inner.masks.filter((m) => m.owner.startsWith('suppress:')), fixed = inner.masks.filter((m) => !m.owner.startsWith('suppress:'));
  const sig = inner.segs.length || fixed.length ? JSON.stringify([inner.segs, fixed]) : '';
  return {
    fixed: inner.segs.length || fixed.length ? grounded(inner.segs, fixed, waterY) : NO_CLEARANCE,
    moving: moving.length ? new Clearance([], moving) : NO_CLEARANCE, sig,
  };
}

/** Share of the fleet under way by hour. */
export function serviceLevel(clock: number): number {
  const h = clock / 3600;
  if (h >= 10 && h < 22.5) return 1;
  if (h >= 9 && h < 23) return 0.5;
  return h >= 7 && h < 24 ? 0.25 : 0.12;
}

// The Eastern anchorage lies off the coast, which runs east-north-east from Marina South.
const ALONG = [0.94, -0.34], OUT = [0.34, 0.94], COAST = [1500, 1900];
const sea = (a: number, o: number): [number, number] => [COAST[0] + ALONG[0] * a + OUT[0] * o, COAST[1] + ALONG[1] * a + OUT[1] * o];
const LANE_A = 5200, LANE_O = 2700;
// Arrivals bound for Changi pass east of the city on a north-north-east final.
const FLIGHTS = [
  { x: 2200, z: 6000, dx: 0.36, dz: -0.933, y0: 1100, y1: 650 },
  { x: 4600, z: 6200, dx: 0.36, dz: -0.933, y0: 1250, y1: 750 },
  { x: -6000, z: 2400, dx: 0.985, dz: 0.17, y0: 1400, y1: 1200 },
];
const FLIGHT_LEN = 13000;
export const SHIP_KINDS = ['container', 'tanker', 'bulk', 'cruise'];

export class MarineFleet {
  boats: Boat[] = [];
  circuits: Circuit[] = [];
  ships: Ship[] = [];
  planes: Plane[] = [];
  private sig: string | null = null;
  private moving: Clearance = NO_CLEARANCE;
  private fixed: Clearance = NO_CLEARANCE;
  private last = NaN;

  constructor(readonly waterY: number, readonly seed: number, ids?: Set<string>) {
    this.routes = lanes().filter((l) => !ids || ids.has(l.def.id));
    const r = new Rng(seed ^ 0x5b1f);
    // Moored ships in staggered rows, all lying to the same current.
    let id = MARINE_ID_BASE + 5000;
    const lie = headingFrom(ALONG[0], ALONG[1]);
    const add = (x: number, z: number, h: number, v: number, base: number) => {
      const q = r.next(), kind = q < 0.3 ? 0 : q < 0.68 ? 1 : 2, length = [240, 210, 180][kind] * r.range(0.8, 1.2);
      this.ships.push({ id: id++, x, z, h, v, length, width: length / 6.5, kind, seed: r.next(), base, on: true });
    };
    for (let i = 0; i < 4; i++) add(0, 0, lie + (i % 2) * Math.PI, 6, [0.45, 0.55, 0.9, 0.05][i]);
    for (let row = 0; row < 6; row++) {
      for (let a = -2600 + (row % 2) * 260 + r.range(0, 150); a < 4600; a += r.range(480, 640)) {
        if (r.chance(0.18)) continue;
        const [x, z] = sea(a, 500 + row * 360 + r.range(-60, 60));
        add(x, z, lie + r.range(-0.2, 0.2), 0, 0);
      }
    }
    this.ships.push({ id: id++, x: CRUISE_BERTH[0], z: CRUISE_BERTH[1], h: CRUISE_BERTH[2], v: 0, length: 280, width: 36, kind: CRUISE, seed: 0.5, base: 0, on: true });
    for (let i = 0; i < FLIGHTS.length; i++) this.planes.push({ id: MARINE_ID_BASE + 9000 + i, x: 0, y: 0, z: 0, h: 0, pitch: 0, v: 100, track: i, phase: [0.42, 0.2, 0.5][i], seed: r.next(), on: true });
    this.setClearance(NO_CLEARANCE);
  }
  private routes: Lanes[];

  setClearance(c: Clearance) {
    const { fixed, moving, sig } = split(c, this.waterY);
    this.moving = moving;
    if (sig === this.sig) return;
    this.sig = sig; this.fixed = fixed;
    for (const s of this.ships) if (!s.v) s.blocked = hullBlocked(this.fixed, s.x, this.waterY, s.z, s.h, s.length / 2, s.width / 2);
    this.circuits = this.plan(fixed);
    this.boats = [];
    const r = new Rng(this.seed ^ 0xb0a7);
    let id = MARINE_ID_BASE;
    for (const k of this.circuits) {
      const kind = k.route.def.kind, amb = !!k.route.ambient, kept = amb && kind !== 'free', ferry = kind === 'ferry';
      // Lay out enough slots for the densest setting; sparser settings drop slots evenly.
      const share = k.route.def.boats * (k.period / (kind === 'race' ? k.period : fullCircuit(k.route).period));
      // Short stretches left beside a course keep a couple of boats in view.
      const want = kept ? k.route.def.boats : k !== fullCircuit(k.route) && k.length > 300 ? Math.max(3, share * 1.5) : share * 1.5;
      const count = Math.max(1, Math.min(Math.round(want), Math.floor(k.period / (k.stops.length ? MIN_HEADWAY : ferry ? 40 : 20))));
      const shift = r.next();
      const hold = kept ? 0.85 : !this.fixed.empty && !amb && (k.route.def.ring || k.length < 3000) && nearCourse(this.fixed, k) ? 1 : 0;
      for (let i = 0; i < count; i++) {
        const cat = (i + (amb ? 1 + (k.n % 2) : 2)) % 3 === 0;
        const livery = ferry ? FERRY : cat ? CATAMARAN : i === 0 ? 0 : r.int(0, LIVERIES.length);
        // Authored loops keep their handful of boats at every setting.
        const rank = kept ? (i < 2 ? 0 : 0.3 + (0.5 * i) / count) : ((i * 0.618034) % 1) * 1.5;
        this.boats.push({ id: id++, c: k, phase: ((i + shift) / count) * k.period, livery, seed: r.next(), rank, x: 0, z: 0, h: 0, v: 0, k: 0, s: 0, next: -1, docked: false, on: false, fade: 0, hold });
      }
    }
    this.last = NaN;
  }

  private plan(c: Clearance): Circuit[] {
    const y = this.waterY, has = (id: string) => this.routes.some((r) => r.def.id === id);
    const extra = ambientLanes().filter((l) => has(l.def.id) || (l.def.kind === 'ferry' && this.routes.length === lanes().length));
    const calm = extra.filter((l) => l.def.name === 'inner').map(fullCircuit);
    const more = extra.filter((l) => l.def.kind);
    const bay = this.routes.find((l) => l.def.ring);
    const out: Circuit[] = [];
    for (const l of this.routes) out.push(...reroute(l, c, y));
    if (bay && out.includes(fullCircuit(bay))) for (const k of calm) if (c.empty || clear(c, k, y)) out.push(k);
    for (const l of more) {
      const whole = fullCircuit(l);
      if (c.empty || (l.def.kind === 'ferry' ? whole.x.every((x, i) => !hullBlocked(c, x, y + 1, whole.z[i], whole.h[i], 16, 6)) : clear(c, whole, y))) out.push(whole);
      else if (!l.def.ring) out.push(...reroute(l, c, y));
    }
    // Fill the open water left beside any course.
    if (c.segs.length && this.routes.length) {
      const ok = (k: Circuit) => clear(c, k, y) && !out.some((o) => touches(o, k));
      out.push(...fitLoops(c, y, out, (bay ?? this.routes[0]).def.id, 2, ok));
    }
    return out;
  }

  step(time: number, clock: number, scale: number, racing: boolean, dt: number) {
    const base = Math.min(1.45, scale * (racing ? 0.67 : 1)), svc = serviceLevel(clock);
    const snap = Number.isNaN(this.last) || Math.abs(time - this.last) > 2;
    this.last = time;
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i];
      // The first boat of each circuit always runs.
      const first = i === 0 || this.boats[i - 1].c !== b.c;
      const active = first || b.rank < Math.max(b.hold, base) * svc;
      if (!active && b.fade <= 0) { b.on = false; b.fade = 0; continue; }
      sampleAt(b.c, time + b.phase, tmp);
      b.x = tmp.x; b.z = tmp.z; b.h = tmp.h; b.v = tmp.v; b.k = tmp.k; b.s = tmp.s; b.next = tmp.next; b.docked = tmp.dw >= 0;
      const free = this.moving.empty || (b.livery === FERRY ? !hullBlocked(this.moving, b.x, this.waterY + 1, b.z, b.h, 14, 4.5) : !boatBlocked(this.moving, b.x, this.waterY, b.z, b.h));
      const target = active && free ? 1 : 0;
      if (snap) b.fade = target;
      else if (b.fade !== target) b.fade = target ? Math.min(1, b.fade + dt * 1.2) : Math.max(0, b.fade - dt * 2);
      b.on = target === 1;
    }
    const keep = 0.4 + scale * 0.35;
    for (let i = 0; i < this.ships.length; i++) {
      const s = this.ships[i];
      if (s.v) {
        const back = i % 2 === 1;
        let u = (s.base + (time * s.v) / (2 * LANE_A)) % 1; if (u < 0) u += 1;
        if (back) u = 1 - u;
        const a = (u * 2 - 1) * LANE_A, o = LANE_O + (back ? 0 : 350);
        s.x = COAST[0] + ALONG[0] * a + OUT[0] * o; s.z = COAST[1] + ALONG[1] * a + OUT[1] * o;
      }
      s.on = (s.v > 0 ? !hullBlocked(this.fixed, s.x, this.waterY, s.z, s.h, s.length / 2, s.width / 2) : (s.seed < keep || s.kind === CRUISE) && !s.blocked) && !hullBlocked(this.moving, s.x, this.waterY, s.z, s.h, s.length / 2, s.width / 2);
    }
    for (const p of this.planes) {
      const f = FLIGHTS[p.track], period = 150;
      let t = time + p.phase * (FLIGHT_LEN / p.v); t = ((t % period) + period) % period;
      const u = (t * p.v) / FLIGHT_LEN;
      p.on = u < 1 && (p.track < 2 || scale > 0.6);
      p.x = f.x + f.dx * u * FLIGHT_LEN; p.z = f.z + f.dz * u * FLIGHT_LEN; p.y = f.y0 + (f.y1 - f.y0) * u;
      p.h = headingFrom(f.dx, f.dz); p.pitch = 0.05;
    }
  }

  near(x: number, z: number, r: number): TrafficVehicle[] {
    const out: TrafficVehicle[] = [], r2 = r * r;
    for (const b of this.boats) {
      if (!b.on || (b.x - x) ** 2 + (b.z - z) ** 2 > r2) continue;
      if (b.livery === FERRY) { out.push({ id: b.id, kind: 'boat', pos: { x: b.x, y: this.waterY, z: b.z }, heading: b.h, speed: b.v, ...FERRY_SIZE, variant: 'ferry' }); continue; }
      out.push({ id: b.id, kind: 'boat', pos: { x: b.x, y: this.waterY, z: b.z }, heading: b.h, speed: b.v, length: BOAT.length, width: BOAT.width, height: BOAT.height, route: b.c.route.def.id, nextStop: b.next >= 0 ? b.c.stops[b.next].id : undefined, variant: b.livery === CATAMARAN ? 'catamaran' : LIVERIES[b.livery] });
    }
    for (const s of this.ships) {
      if (!s.on || (s.x - x) ** 2 + (s.z - z) ** 2 > r2) continue;
      out.push({ id: s.id, kind: 'ship', pos: { x: s.x, y: this.waterY, z: s.z }, heading: s.h, speed: s.v, length: s.length, width: s.width, height: 40, variant: SHIP_KINDS[s.kind] });
    }
    return out;
  }
}
