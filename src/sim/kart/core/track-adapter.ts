import type { BoostPadDef, GlideZoneDef, Pose as CorePose, RampDef, RailDef, RouteSample, TrackRuntime, WallRideZoneDef, WaterHit } from '../../trackTypes';
import type { SurfaceType } from '../../types';
import type { Tuning } from '../tuning';
import { TerrainDriver, type TerrainOptions } from '../terrain';
import { terrainProbe } from './freeroam';
import type { GroundHit, KartWorld, Pose, RailHit, WallHit, SurfaceKind, Vec3 } from '../types';

/** KartWorld over a TrackRuntime. Extra queries expose the raw track features to moves that want them. */
export interface TrackWorld extends KartWorld {
  track: TrackRuntime;
  boostPadAt(x: number, y: number, z: number): BoostPadDef | null;
  rampAt(x: number, y: number, z: number): RampDef | null;
  glideZoneAt(x: number, y: number, z: number): GlideZoneDef | null;
  wallRideAt(x: number, y: number, z: number): WallRideZoneDef | null;
  waterAt(x: number, y: number, z: number): WaterHit | null;
  railId(n: number): string | undefined;
  railDef(n: number): RailDef | undefined;
}

export const toPose = (p: CorePose): Pose => ({ x: p.pos.x, y: p.pos.y, z: p.pos.z, heading: p.heading });

/** Stable numeric rail ids derived from the track definition. */
export class RailIndex {
  private ids: string[] = [];
  constructor(rails: RailDef[] = []) {
    for (const r of rails) this.ids.push(r.id);
  }
  num(id: string): number {
    let i = this.ids.indexOf(id);
    if (i < 0) i = this.ids.push(id) - 1;
    return i;
  }
  str(n: number): string | undefined {
    return this.ids[n];
  }
}

export function surfaceKind(s: SurfaceType, offroad: number): SurfaceKind {
  switch (s) {
    case 'grass': return 'grass';
    case 'dirt': return 'dirt';
    case 'sand': return 'sand';
    case 'water': return 'water';
    case 'boost': case 'boostPad':
      return 'boostPad';
    case 'glide': case 'glidePad':
      return 'glidePad';
    case 'kerb':
      return 'kerb';
  }
  if (offroad <= 0.02) return 'road';
  return offroad < 0.65 ? 'dirt' : offroad < 0.9 ? 'grass' : 'sand';
}

/** Per-kart view, so every query carries that kart's progress hint. Holds no state across ticks. */
export class KartTrackWorld implements TrackWorld {
  killY: number;
  probe?: KartWorld['probe'];
  poseAt?: KartWorld['poseAt'];
  nearestRail?: KartWorld['nearestRail'];
  railAt?: KartWorld['railAt'];

  s = 0;
  route = 'main';
  at: RouteSample | undefined;
  /** Results of the latest queries, valid until the next step. */
  surface: SurfaceType = 'asphalt';
  offroad = 0;
  ramp: RampDef | null = null;
  pad: BoostPadDef | null = null;
  glide: GlideZoneDef | null = null;
  trickable = true;
  wallNx = 0;
  wallNz = 0;
  wallZone = '';
  railNum = -1;
  private p: Vec3 = { x: 0, y: 0, z: 0 };
  private q: Vec3 = { x: 0, y: 0, z: 0 };

  terrain: TerrainDriver | null = null;
  private fullGround = (x: number, y: number, z: number, up: number, out: GroundHit) => this.sample(x, y, z, up, out);

  enableTerrain(o: TerrainOptions, t?: Tuning): TerrainDriver {
    const probe = terrainProbe(this.track, (x, y, z, r, out) => this.contacts(x, y, z, r, out));
    probe.support = this.fullGround;
    return (this.terrain = new TerrainDriver(probe, o, t));
  }

  constructor(readonly track: TrackRuntime, private rails: RailIndex) {
    this.killY = track.def.killY ?? -1e6;
    if (track.def.layout !== 'open') {
      this.probe = (x, y, z) => {
        const m = this.project(x, y, z);
        return { s: m.s, length: track.length, offset: m.lateral, halfWidth: m.halfWidth, heading: m.heading, centre: { ...m.center } };
      };
      this.poseAt = (s, off) => {
        const r = this.route;
        return toPose({ pos: track.pointAt(s, off, r), heading: track.sampleAt(s, r).heading });
      };
    }
    if (track.railNear && track.railSample) {
      const conv = (h: NonNullable<ReturnType<NonNullable<TrackRuntime['railNear']>>>, i: number): RailHit => ({
        id: i, s: h.railS, length: h.length, pos: { ...h.point }, dir: { ...h.tangent },
      });
      this.nearestRail = (x, y, z, d) => {
        const h = track.railNear!(this.qq(x, y, z), d);
        return h ? conv(h, (this.railNum = rails.num(h.rail.id))) : null;
      };
      this.railAt = (i, s) => {
        const id = rails.str(i);
        const h = id === undefined ? null : track.railSample!(id, s);
        return h ? conv(h, (this.railNum = i)) : null;
      };
    }
  }

  bind(pos: Vec3, s: number, route: string): void {
    this.s = s;
    this.held = null;
    this.route = route;
    this.at = undefined;
    this.at = this.hint(pos);
    this.ramp = this.pad = this.glide = null;
    this.wallZone = '';
    this.railNum = -1;
    if (this.track.def.killY === undefined) this.killY = this.at.center.y - 30;
  }

  private qq(x: number, y: number, z: number): Vec3 {
    this.q.x = x; this.q.y = y; this.q.z = z;
    return this.q;
  }
  private pp(x: number, y: number, z: number): Vec3 {
    this.p.x = x; this.p.y = y; this.p.z = z;
    return this.p;
  }
  private held: { out: GroundHit; g: GroundHit | null; x: number; z: number } | null = null;
  /** Ground under the kart for bookkeeping. In terrain mode one sample serves the whole tick tail. */
  under(x: number, y: number, z: number, out: GroundHit, hold = false) {
    if (!this.terrain) return this.sample(x, y, z, 0.8, out);
    const c = this.held;
    this.held = null;
    if (c && !hold && c.out === out && c.x === x && c.z === z) return c.g;
    // The body may sit below the floor while easing up a step.
    const g = this.sample(x, y, z, 1.2, out);
    if (hold) this.held = { out, g, x, z };
    return g;
  }

  ground(x: number, y: number, z: number, maxUp: number, out: GroundHit) {
    return this.terrain ? this.terrain.ground(x, y, z, maxUp, out) : this.sample(x, y, z, maxUp, out);
  }
  walls(x: number, y: number, z: number, r: number, out: WallHit[]): number {
    if (!this.terrain) return this.contacts(x, y, z, r, out);
    const n = this.terrain.walls(x, y, z, r, out);
    if (n > 0) { this.wallNx = out[0].nx; this.wallNz = out[0].nz; }
    return n;
  }

  project(x: number, y: number, z: number): RouteSample {
    return this.track.project(this.pp(x, y, z), this.s, this.route);
  }
  private ax = NaN;
  private az = NaN;
  private hint(p: Vec3): RouteSample {
    if (!this.at || p.x !== this.ax || p.z !== this.az) {
      this.at = this.project(p.x, p.y, p.z);
      this.ax = p.x; this.az = p.z;
    }
    return this.at;
  }

  boostPadAt(x: number, y: number, z: number) { return this.track.boostPadAt?.(this.qq(x, y, z), this.hint(this.q)) ?? null; }
  rampAt(x: number, y: number, z: number) { return this.track.rampAt?.(this.qq(x, y, z), this.hint(this.q)) ?? null; }
  glideZoneAt(x: number, y: number, z: number) { return this.track.glideZoneAt?.(this.qq(x, y, z), this.hint(this.q)) ?? null; }
  wallRideAt(x: number, y: number, z: number) { return this.track.wallRideAt?.(this.qq(x, y, z), this.hint(this.q)) ?? null; }
  waterAt(x: number, y: number, z: number) { return this.track.waterAt?.(this.qq(x, y, z)) ?? null; }
  railId(n: number) { return this.rails.str(n); }
  railDef(n: number) { const id = this.rails.str(n); return this.track.def.rails?.find((r) => r.id === id); }

  /** Non-drivable water that covers the ground here, if any. */
  deepWater(x: number, y: number, z: number): WaterHit | null {
    const w = this.waterAt(x, y, z);
    if (!w || w.drivable || y > w.y + 0.05) return null;
    const g = this.track.groundAt(this.pp(x, y, z), 0.8, this.at);
    return !g || g.surface === 'void' || g.y < w.y ? w : null;
  }

  private sample(x: number, y: number, z: number, maxUp: number, out: GroundHit) {
    const tr = this.track;
    let g = tr.groundAt(this.pp(x, y, z), maxUp, this.hint(this.p));
    if (g && g.surface === 'void') g = null;
    const w = this.waterAt(x, y, z);
    this.ramp = this.pad = this.glide = null;
    this.trickable = true;
    const o = out as typeof out & { heading?: number };
    delete o.heading;
    if (w && w.y <= y + maxUp && (!g || w.y >= g.y - 0.01)) {
      if (!w.drivable) return null;
      out.y = w.y;
      out.normal.x = 0; out.normal.y = 1; out.normal.z = 0;
      this.surface = 'water';
      this.offroad = 0;
      out.ramp = false;
      out.launch = 0;
    } else {
      if (!g) return null;
      out.y = g.y;
      out.normal.x = g.normal.x; out.normal.y = g.normal.y; out.normal.z = g.normal.z;
      this.surface = g.surface;
      this.offroad = g.offroad || 0;
      out.launch = g.launch ?? 0;
      out.ramp = !!g.trickable || out.launch > 0;
      this.trickable = g.trickable !== false;
    }
    const zoneId = g && out.y === g.y ? g.zoneId : undefined;
    let kind = surfaceKind(this.surface, this.offroad);
    const gy = out.y;
    // Zones can be long, so test them at this exact point once the kart is near the ground.
    const near = Math.abs(y - gy) < 3;
    if (near) {
      const pad = (this.pad = this.boostPadAt(x, gy, z));
      if (pad) {
        kind = 'boostPad';
        if (pad.shape?.box) o.heading = pad.shape.box.heading;
      } else if (zoneId && kind === 'boostPad') this.pad = tr.def.boostPads?.find((b) => b.id === zoneId) ?? null;
      const ramp = (this.ramp = this.rampAt(x, gy, z) ?? (zoneId ? tr.def.ramps?.find((r) => r.id === zoneId) ?? null : null));
      if (ramp) {
        out.ramp = true;
        if (ramp.launch > 0) out.launch = ramp.launch;
        this.trickable = ramp.trickable !== false;
      }
      const glide = (this.glide = this.glideZoneAt(x, gy, z));
      if (glide || ramp?.glide) {
        kind = 'glidePad';
        if (glide?.launch) {
          out.ramp = true;
          out.launch = glide.launch;
        }
      }
    }
    o.surface = kind;
    return out;
  }

  private contacts(x: number, y: number, z: number, r: number, out: WallHit[]): number {
    const p = this.pp(x, y, z);
    let n = 0;
    const add = (h: NonNullable<ReturnType<TrackRuntime['wallAt']>>) => {
      const l = Math.hypot(h.normal.x, h.normal.z);
      if (l < 1e-4 || h.depth <= 0 || n >= out.length) return;
      const o = out[n++];
      o.nx = h.normal.x / l;
      o.nz = h.normal.z / l;
      o.depth = h.depth;
      const zone = this.wallRideAt(h.point?.x ?? x, y, h.point?.z ?? z) ?? (this.track.wallRideAt ? this.wallRideAt(x, y, z) : null);
      let zoneId = h.rideZone ?? '';
      const def = h.rideZone ? this.track.def.wallRides?.find((d) => d.id === h.rideZone) ?? zone : zone;
      if (!zoneId && def) {
        // Keep only the wall on the zone's side.
        const hd = this.hint(p).heading;
        const wallOnLeft = -o.nx * -Math.cos(hd) + -o.nz * Math.sin(hd) > 0;
        if (wallOnLeft === (def.side === 'left')) zoneId = def.id;
      }
      if (zoneId && def && this.at && y - this.at.center.y > def.height) zoneId = '';
      o.rideable = !!zoneId;
      if (zoneId) this.wallZone = zoneId;
      if (n === 1) { this.wallNx = o.nx; this.wallNz = o.nz; }
    };
    if (this.track.wallsAt) for (const h of this.track.wallsAt(p, r)) add(h);
    else {
      const h = this.track.wallAt(p, r);
      if (h) add(h);
    }
    return n;
  }

  respawn(x: number, y: number, z: number): Pose {
    if (this.terrain) return this.terrain.respawn(() => toPose(this.track.respawnPose(this.project(x, y, z).s)));
    // Open layouts have no meaningful progress, so let the runtime choose near the kart.
    const s = this.track.def.layout === 'open' ? this.project(x, y, z).s : this.s;
    return toPose(this.track.respawnPose(s));
  }
}
