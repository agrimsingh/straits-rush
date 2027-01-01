// `sim.services.edge`: the edge shape, distance queries and guidance for human drivers.
import type { Rect2 } from '../../../core/geo';
import type { SimApi } from '../../sim';
import { trackOf } from '../../track/adapter';
import { makeLoc, type Track } from '../../track/track';
import type { Glide, TrackLoc, TrackSample } from '../../track/types';
import type { TrackRuntime } from '../../trackTypes';
import type { KartState } from '../../types';
import { world } from '../../world';
import { clampInside, waypointInside } from './contain';
import { dressingOf } from './dressing';
import { edgePush, edgeWarning, makeProbe, makePush, rectProbe, type EdgeProbe, type EdgePush } from './guide';
import { courseShape, glideAt, liveBounds, plainShape, reachOf, roamShape, worldSite } from './shape';
import { EDGE, type EdgeBand } from './tuning';
import type { EdgeService, EdgeShape, EdgeWarning } from './types';

const R = EDGE.race, U = EDGE.uturn;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Serialized per guided kart, only while it is near an edge. */
interface GuideState { side: number; aim: number; road: number; raw: number; drift: boolean; held: boolean; t: number; out: number; w: number; steer: number; level: number; d: number; nx: number; nz: number; air: boolean; halt: boolean; gas: number; x: number; z: number }

const OPEN = 1, HIDDEN = 2;

/** Per-course lookup built once from immutable data. */
interface Course { t: Track; left: Float32Array[]; right: Float32Array[]; kindL: Uint8Array[]; kindR: Uint8Array[]; shape: EdgeShape | null; inCity: boolean }
const courses = new WeakMap<Track, Course>();

function courseOf(t: Track, inCity: boolean): Course {
  let c = courses.get(t);
  if (c) return c;
  const dress = dressingOf(t.data);
  const hidden = new Set(t.data.walls.filter((w) => w.invisible).map((w) => w.id));
  c = { t, left: [], right: [], kindL: [], kindR: [], shape: null, inCity };
  for (const p of t.data.paths) {
    const n = p.samples.length, L = new Float32Array(n), Rr = new Float32Array(n), kl = new Uint8Array(n), kr = new Uint8Array(n);
    p.samples.forEach((q, i) => {
      L[i] = reachOf(t, q, true); Rr[i] = reachOf(t, q, false);
      if (!q.solid || q.kind === 'interior' || q.kind === 'rail') return;
      const k = (left: boolean) => {
        const wall = left ? q.wallL : q.wallR, edge = left ? q.edgeL : q.edgeR;
        if (wall) return (dress.sides[p.index][i] & (left ? 1 : 2)) ? 0 : HIDDEN;
        return edge === 'wall' ? 0 : OPEN;
      };
      kl[i] = k(true); kr[i] = k(false);
    });
    if (hidden.size) for (const w of t.data.walls) if (w.invisible && w.path === p.index && w.side) for (let i = Math.floor(w.s0 / p.spacing); i <= Math.min(n - 1, Math.ceil(w.s1 / p.spacing)); i++) (w.side > 0 ? kl : kr)[i] = HIDDEN;
    // Junction seams are not exits.
    for (const K of [kl, kr]) for (let i = 0; i < n; i++) {
      if (K[i] !== OPEN) continue;
      let j = i; while (j < n && K[j] === OPEN) j++;
      if ((j - i) * p.spacing < EDGE.shape.minOpen) K.fill(0, i, j);
      i = j;
    }
    c.left.push(L); c.right.push(Rr); c.kindL.push(kl); c.kindR.push(kr);
  }
  courses.set(t, c);
  return c;
}

const sameRect = (a: Rect2 | null, b: Rect2 | null) => a === b || (!!a && !!b && a.minX === b.minX && a.minZ === b.minZ && a.maxX === b.maxX && a.maxZ === b.maxZ);

/** Only people at the controls are guided. */
export function guided(sim: SimApi, k: KartState): boolean {
  return k.kind === 'player' && !sim.config.options.autoplay && !k.ext.autoplay && !sim.services.trackDrivers && !sim.services.gameplay?.auto?.[k.id] && !k.progress?.finished;
}

function exempt(sim: SimApi, k: KartState): boolean {
  if (k.mode === 'respawn' || k.mode === 'rail' || k.mode === 'wall' || k.mods.gravity <= 0 || !k.mods.canDrive) return true;
  const z = k.ext.track;
  if (z && (z.tr >= 0 || z.fly || z.kill < 1e8)) return true;
  for (const e of k.effects) if (e.kind === 'autopilot' || e.kind === 'noControl' || e.kind === 'spinout' || e.kind === 'tumble') return true;
  const m = sim.services.handling?.state?.(k.id)?.mode;
  return m === 'knocked' || m === 'recover' || m === 'countdown';
}

/** True while the track's own glide boundary holds this kart. */
function heldByGlide(sim: SimApi, k: KartState): boolean {
  if (!k.ext.track) return false;
  const h = sim.services.handling, o = sim.config.options.nativeGlide;
  const native = typeof o === 'boolean' ? o : !!sim.data.trackNative || !!sim.services.traversal?.glide || !!(h?.tuning?.traversal?.enabled && h.tuning.traversal.glide);
  // Guided glides hold gliders only; the fallback assist holds anything airborne.
  return h?.tuning?.glideGuide?.enabled && native ? k.mode === 'glide' : true;
}

export class Edge implements EdgeService {
  private built: EdgeShape | null = null;
  private version = 0;
  private bounds: Rect2 | null = null;
  private course: Course | null;
  private probe = makeProbe();
  private push = makePush();
  private loc: TrackLoc = makeLoc();
  private other: TrackLoc = makeLoc();
  private hint = { path: 0, s: 0 };
  private outside: EdgeWarning | null = null;
  private parked = false;
  private band: EdgeBand = R.drive;
  private lx = 0; private lz = 0;
  private glide: Glide | null = null;

  constructor(private sim: SimApi) {
    const rt: TrackRuntime = sim.track, t = rt.def.layout === 'open' ? undefined : trackOf(rt);
    this.course = t ? courseOf(t, !!rt.def.inCity) : null;
    this.refresh();
  }

  /** Pick up bounds that changed since the last look. */
  refresh() {
    if (this.course) return;
    const b = liveBounds(this.sim.track, this.sim.config.options);
    if (sameRect(b, this.bounds)) return;
    this.bounds = b ? { minX: b.minX, minZ: b.minZ, maxX: b.maxX, maxZ: b.maxZ } : null;
    this.built = null;
  }

  get shape(): EdgeShape {
    this.refresh();
    if (this.built) return this.built;
    const rt = this.sim.track, c = this.course;
    this.version++;
    if (c) return (this.built = (c.shape ??= courseShape(c.t, c.inCity, c.inCity && world.services.has('roads') ? worldSite() : null)));
    if (this.bounds) return (this.built = roamShape(this.bounds, worldSite(), this.version));
    return (this.built = rt.def.layout === 'open' ? { mode: 'roam', version: this.version, bounds: null, rings: [], spans: [] } : plainShape(rt, this.version));
  }

  warning(kart: number): EdgeWarning | null {
    if (this.outside && kart === (this.sim.karts.find((k) => k.kind === 'player')?.id ?? 0)) return this.outside;
    const g = this.sim.karts[kart]?.ext.edge as GuideState | undefined;
    if (!g || g.level <= 0) return null;
    return edgeWarning(this.course ? 'race' : 'roam', g.air ? 'air' : 'drive', { distance: g.d, nx: g.nx, nz: g.nz }, g.level, g.t >= EDGE.show, g.halt);
  }

  /** While the player is out of the kart, report the walker's or flyer's warning instead. */
  report(away: boolean, w: EdgeWarning | null = null) { this.parked = away; this.outside = away ? w : null; }

  distance(x: number, y: number, z: number): number {
    if (this.bounds) return rectProbe(this.bounds, x, z, this.probe).distance;
    const c = this.course;
    if (c) return this.measure(c, c.t.locate(x, y, z, null, this.loc));
    const rt = this.sim.track;
    if (rt.def.layout === 'open') return Infinity;
    const m = rt.project({ x, y, z });
    return m.halfWidth - Math.abs(m.lateral);
  }

  keepInside(x: number, z: number, inset?: number): { x: number; z: number } {
    const b = this.bounds;
    if (b) return inset === undefined ? waypointInside(b, { x, z }, this.sim.track.def.inCity ? world.services.get('roads') : null) : clampInside(b, { x, z }, inset);
    if (this.sim.track.def.layout === 'open') return { x, z };
    const m = this.sim.track.project({ x, y: world.groundHeight(x, z), z });
    return Math.abs(m.lateral) <= m.halfWidth ? { x, z } : { x: m.center.x, z: m.center.z };
  }

  private measure(c: Course, l: TrackLoc): number {
    const i = Math.min(l.index, c.left[l.path].length - 1), left = l.offset >= 0;
    const side = (left ? c.left : c.right)[l.path][i] - Math.abs(l.offset);
    return l.outside > 0 && side > 0 ? -l.outside : side;
  }

  /** Fill the probe for a kart on a course. False when nothing here needs guidance. */
  private sense(c: Course, k: KartState, air: boolean): boolean {
    const t = c.t, p = this.probe;
    this.hint.path = t.pathIndex(k.route); this.hint.s = t.toPath(this.hint.path, k.s);
    const l = t.locate(k.pos.x, k.pos.y, k.pos.z, this.hint, this.loc);
    const Q = t.data.paths[l.path].samples, i = Math.min(l.index, Q.length - 1), q: TrackSample = Q[i];
    if (q.kind === 'interior' || q.kind === 'scripted' || q.kind === 'rail') return false;
    const left = l.offset >= 0, sg = left ? -1 : 1;
    p.nx = -Math.cos(l.heading) * sg; p.nz = Math.sin(l.heading) * sg;
    p.distance = this.measure(c, l);
    this.lx = -Math.sin(l.heading) * R.lean; this.lz = -Math.cos(l.heading) * R.lean;
    this.glide = null;
    if (air && t.data.glides.length) {
      const g = glideAt(t, l.path, l.s);
      if (g) {
        p.distance = g.halfWidth - Math.abs(l.offset);
        if (heldByGlide(this.sim, k)) { this.glide = g; this.band = R.glide; } else this.band = R.air;
        return true;
      }
    }
    if (!q.solid) {
      if (q.kind !== 'gap' || p.distance > 0) return false;
      this.band = R.air; return this.clear(c, k, l);
    }
    const kind = (left ? c.kindL : c.kindR)[l.path][i];
    if (p.distance < -1.5) {
      // Off the course altogether, whichever side it was left from.
      if (l.outside <= 1.5) return false;
      this.band = air ? R.air : R.leave;
      const to = t.pointAt(l.path, l.s, 0), dx = to.x - k.pos.x, dz = to.z - k.pos.z, n = Math.hypot(dx, dz) || 1;
      p.nx = dx / n; p.nz = dz / n;
      return this.clear(c, k, l);
    }
    if (!kind) return false;
    this.band = kind === HIDDEN ? R.drive : air ? R.air : R.leave;
    return true;
  }

  /** False when another route holds the kart, e.g. dropping from one deck onto another. */
  private clear(c: Course, k: KartState, l: TrackLoc): boolean {
    if (c.t.data.paths.length < 2) return true;
    const o = c.t.locate(k.pos.x, k.pos.y, k.pos.z, null, this.other);
    return o.path === l.path || this.measure(c, o) < -1;
  }

  /** Turn toward whichever side has more clear road. */
  private roomier(sim: SimApi, k: KartState, p: EdgeProbe, pref: number): number {
    const free = (sg: number) => {
      const tx = -p.nz * sg, tz = p.nx * sg; let n = 0;
      for (const r of [4, 8, 12]) {
        const q = { x: k.pos.x + tx * r + p.nx * r * 0.5, y: k.pos.y, z: k.pos.z + tz * r + p.nz * r * 0.5 };
        if (sim.track.wallAt(q, k.radius + 0.3)) break;
        const h = sim.track.groundAt(q, 2);
        if (!h || h.surface === 'water' || Math.abs(h.y - k.pos.y) > 2.5) break;
        n += h.offroad > 0.3 ? 0.5 : 1;
      }
      return n;
    };
    return free(-pref) > free(pref) + 0.4 ? -pref : pref;
  }

  /** Plan a U-turn that follows the road back, when the kart is on one. */
  private alongRoad(sim: SimApi, k: KartState, p: EdgeProbe): { side: number; aim: number; road: number } | null {
    const r = sim.track.def.inCity ? world.services.get('roads') : null;
    if (typeof r?.nearestEdge !== 'function' || typeof r.pointOnEdge !== 'function') return null;
    const e = r.nearestEdge(k.pos.x, k.pos.z, { maxDist: 12, y: k.pos.y });
    if (!e || Math.abs(e.y - k.pos.y) > 3 || e.dist > e.edge.width / 2 + 1) return null;
    const dir = -Math.sin(e.heading) * p.nx - Math.cos(e.heading) * p.nz;
    if (Math.abs(dir) < U.head) return null;
    // Stay on the kart's half of the road, drawn toward the middle.
    const lim = Math.max(0, e.edge.width / 2 - U.kerb), lat = clamp(e.lat * 0.5, -lim, lim), sg = dir > 0 ? 1 : -1;
    const s = clamp(e.s + sg * U.ahead, 0, e.edge.length), q = r.pointOnEdge(e.id, s, lat);
    let ax = q.x - k.pos.x, az = q.z - k.pos.z;
    if (Math.abs(s - e.s) < U.ahead / 2) { ax = -Math.sin(q.heading) * sg; az = -Math.cos(q.heading) * sg; }
    const l = Math.hypot(ax, az) || 1;
    if ((ax * p.nx + az * p.nz) / l < U.head) return null;
    // Swing across the wider part of the carriageway.
    const side = Math.abs(e.lat) > 0.5 ? (e.lat > 0 ? -sg : sg) : 0;
    return { side, aim: Math.atan2(-ax, -az), road: e.id };
  }

  /** Ease a turning kart away from the kerbs. */
  private keepOnRoad(k: KartState, road: number, u: EdgePush, dt: number) {
    const e = world.services.get('roads')?.nearestEdge?.(k.pos.x, k.pos.z, { maxDist: 15, y: k.pos.y, filter: (q: { id: number }) => q.id === road });
    if (!e) return;
    const over = Math.abs(e.lat) - Math.max(0.5, e.edge.width / 2 - U.kerb);
    if (over <= 0) return;
    const m = (-Math.sign(e.lat) * Math.min(U.centre, over * 3) * dt);
    u.mx -= Math.cos(e.heading) * m; u.mz += Math.sin(e.heading) * m;
  }

  preStep(sim: SimApi) {
    for (const k of sim.karts) {
      const g = k.ext.edge as GuideState | undefined;
      if (!g || g.w <= 0 || (g.steer === 0 && !g.side) || !guided(sim, k) || exempt(sim, k)) continue;
      const inp = sim.inputs[k.id], w = g.w * (1 - EDGE.keep);
      g.raw = inp.steer; g.drift = inp.drift; g.gas = inp.throttle; g.held = true;
      sim.setInput(k.id, { steer: clamp(inp.steer * (1 - w) + g.steer * w, -1, 1), ...(g.w > 0.5 ? { drift: false } : {}), ...(g.side && k.speed > EDGE.roam.drive.pace! ? { throttle: 0 } : {}) });
    }
  }

  postStep(sim: SimApi, dt: number) {
    if (sim.tick % 60 === 0) this.refresh();
    if (!this.bounds && !this.course) return;
    const live = sim.status.phase !== 'countdown' && sim.status.phase !== 'intro';
    for (const k of sim.karts) {
      if (k.kind !== 'player') continue;
      let g = k.ext.edge as GuideState | undefined;
      // Hand the driver's own input back, in case the host keeps it between ticks.
      if (g?.held) { sim.setInput(k.id, { steer: g.raw, drift: g.drift, throttle: g.gas }); g.held = false; }
      // A jump means the kart was moved; forget the turn under way.
      if (g && Math.hypot(k.pos.x - g.x, k.pos.z - g.z) > 10) { delete k.ext.edge; g = undefined; }
      const drop = () => { if (g) delete k.ext.edge; };
      if (!live || this.parked || !guided(sim, k) || exempt(sim, k)) { drop(); continue; }
      const air = k.mode === 'glide' || (k.airborne && k.airTime > R.airTime);
      const p = this.probe, back = k.speed < -0.5, sg = back ? -1 : 1;
      const fx = -Math.sin(k.heading) * sg, fz = -Math.cos(k.heading) * sg;
      if (this.course) {
        if (!this.sense(this.course, k, air)) { drop(); continue; }
      } else {
        rectProbe(this.bounds!, k.pos.x, k.pos.z, p, 30);
        this.band = air ? EDGE.roam.air : EDGE.roam.drive; this.lx = this.lz = 0; this.glide = null;
      }
      const B = this.band;
      const u = edgePush(p, B, fx, fz, Math.abs(k.speed), dt, this.push, this.lx, this.lz, g?.side ?? 0);
      const into = -(fx * p.nx + fz * p.nz);
      let side = 0, aim = g?.aim ?? 0, road = g?.road ?? -1;
      if (B === EDGE.roam.drive && !back) {
        side = g?.side ?? 0;
        if (!side && u.side && into > U.head) {
          const plan = this.alongRoad(sim, k, p);
          side = plan?.side || this.roomier(sim, k, p, u.side); road = plan?.road ?? -1;
          // Off the road, head back the way the kart came.
          let ax = -fx, az = -fz;
          const inn = ax * p.nx + az * p.nz;
          if (inn < U.inward) { ax += p.nx * (U.inward - inn) * 2; az += p.nz * (U.inward - inn) * 2; }
          aim = plan ? plan.aim : Math.atan2(-ax, -az);
        }
        if (side) {
          let err = wrap(aim - k.heading);
          const t = g?.t ?? 0;
          // Hand back as soon as the kart heads inward.
          if ((into < -U.release && (Math.abs(sim.inputs[k.id].steer) > 0.3 || Math.abs(err) < U.settle)) || t > U.limit || p.distance > B.warn + B.turnLead * 60) { side = 0; u.turn = u.yaw = u.steer = 0; u.slow = 1; }
          else {
            // Keep swinging the chosen way.
            if (err * side < 0 && Math.abs(err) > 2) err += side * 2 * Math.PI;
            const v = Math.max(0, k.speed), pace = B.pace!, ease = Math.min(1, 0.15 + t / U.ease);
            const go = ease * clamp(1 - (v - pace) / U.swing, 0, 1), step = B.rate * go * dt;
            u.level = Math.max(u.level, g?.level ?? 0, 0.3); u.turn = Math.max(0.5, ease);
            u.yaw = clamp(err, -step, step); u.steer = clamp(err * 2, -1, 1) * go;
            if (v > pace) u.slow = Math.min(u.slow, Math.max(pace / v, 1 - (B.slow! * ease * dt) / v));
            if (road >= 0) this.keepOnRoad(k, road, u, dt);
          }
        }
      }
      if (this.course && B === R.drive && -(fx * p.nx + fz * p.nz) < R.approach) { drop(); continue; }
      // Heading for a waypoint short of the edge needs no early warning.
      const goal = !this.course && u.turn <= 0 && u.level > 0 ? sim.services.freeroam?.waypoint : null;
      if (goal) {
        const gx = goal.x - k.pos.x, gz = goal.z - k.pos.z;
        if (gx * fx + gz * fz > 0 && Math.hypot(gx, gz) < EDGE.goalQuiet) u.level = 0;
      }
      if (u.level <= 0 && u.turn <= 0) { drop(); continue; }
      g ??= k.ext.edge = { side: 0, aim: 0, road: -1, raw: 0, drift: false, held: false, t: 0, out: 0, w: 0, steer: 0, level: 0, d: 0, nx: 0, nz: 0, air: false, halt: false, gas: 0, x: k.pos.x, z: k.pos.z } as GuideState;
      g.level = u.level; g.halt = back; g.x = k.pos.x; g.z = k.pos.z; g.d = p.distance; g.nx = p.nx; g.nz = p.nz; g.air = air;
      g.t = u.turn > 0 ? g.t + dt : 0;
      g.side = side; g.aim = aim; g.road = road;
      g.w = back ? 0 : u.turn; g.steer = back ? 0 : u.steer;
      if (this.glide) { g.w = 0; continue; }
      if (u.turn > 0) {
        if (!back && u.yaw) k.heading = wrap(k.heading + u.yaw);
        if (u.mx || u.mz) {
          const nx = k.pos.x + u.mx, nz = k.pos.z + u.mz;
          // Never shove the kart into scenery.
          if (!sim.track.wallAt({ x: nx, y: k.pos.y, z: nz }, k.radius)) { k.pos.x = nx; k.pos.z = nz; }
        }
        if (u.slow < 1) k.speed *= u.slow;
      }
      if (this.course) {
        g.out = p.distance < -1.5 ? g.out + dt : 0;
        if (g.out > R.lostTime || p.distance < -R.lostDist) { drop(); sim.controller.respawn(k, sim); }
      }
    }
  }
}
