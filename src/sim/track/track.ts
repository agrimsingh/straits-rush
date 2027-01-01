// Query engine over a compiled track. No host dependencies.
import { compileData, stripPoint, stripPose, type Compiled, type CompileOptions } from './compile';
import type { TrackSpec, TrackSurface } from './def';
import { findLedges, findPockets, type HazardPocket } from './guards';
import { resolve, VERGE_RUNOFF } from './layout';
import { rampHeight, rampProfile, rampSide } from './ramp';
import { ScanIndex } from './scanIndex';
import { clamp, Grid, headingOf, mod } from './math';
import { fillHit, makeFrame, projClamped, segT, StripIndex, type Frame, type Hit, type Strip } from './surface';
import type * as T from './types';
import { findNoses, noseContact, type Nose, type NoseHit } from './wedge';

export interface SurfaceHit {
  y: number;
  normal: T.Vec3;
  surface: TrackSurface;
  ramp: boolean;
  launch: number;
  heading?: number;
}
export interface Contact {
  nx: number;
  nz: number;
  depth: number;
  rideable: boolean;
}
export interface RailLoc {
  id: number;
  s: number;
  length: number;
  pos: T.Vec3;
  dir: T.Vec3;
}

/** What lies under a point, beyond the bare surface. */
export interface SurfaceInfo {
  path: number;
  s: number;
  d: number;
  kind: string;
  ramp: T.Ramp | null;
  pad: T.Pad | null;
  strip: T.BoostStrip | null;
  /** True for a carrier surface laid over glide / rail-only / scripted spans. */
  carrier: boolean;
  /** True for the deep safety floor under air spans. */
  floor: boolean;
}

export interface GroundOpts {
  /** Provide invisible drivable ground over spans of these kinds. */
  carry?: { glide?: boolean; rail?: boolean; scripted?: boolean };
  /** Report a deep floor under air spans so the host's fall check stays quiet. Default true. */
  floor?: boolean;
  /** Lift queries from just under a low junction ledge onto its deck. For driving controllers. */
  ledges?: boolean;
}

export { VERGE_RUNOFF };

export interface LocateHint {
  path: number;
  /** Distance along `path`, or main-path distance when only mainS is given. */
  s?: number;
  mainS?: number;
  /** Search radius along the route in metres. Default 60. */
  window?: number;
}

export const makeLoc = (): T.TrackLoc => ({ path: 0, s: 0, mainS: 0, offset: 0, index: 0, halfWidth: 0, heading: 0, y: 0, outside: 0 });
export const makeSurfaceHit = (): SurfaceHit => ({ y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'road', ramp: false, launch: 0 });
const mkHit = (st: Strip): Hit => ({ st, i: 0, t: 0, s: 0, d: 0, y: 0, out: 0 });

interface WallSeg { ax: number; az: number; bx: number; bz: number; ay: number; by: number; nx: number; nz: number; len: number; top: number; wall: T.Wall; r: number }

export class Track {
  readonly data: T.TrackData;
  readonly spec: TrackSpec;
  readonly strips: Strip[];
  private index: StripIndex;
  private wallGrid = new Grid(12);
  private segs: WallSeg[] = [];
  private railGrid = new Grid(16);
  private railKeys: [number, number][] = [];
  private rampsBy: T.Ramp[][];
  private padsBy: T.Pad[][];
  private stripsBy: T.BoostStrip[][];
  private crests: { path: number; s0: number; s1: number }[] = [];
  private byId = new Map<string, number>();
  /** Supported runoff in metres per side, indexed like the strip index. */
  private runL: Float32Array;
  private runR: Float32Array;
  private ledge: Float32Array;
  /** Slots between static hazards and walls too narrow for a kart. */
  readonly pockets: HazardPocket[];
  private h: Hit;
  private best: Hit;
  private cands: Hit[] = [];
  private f: Frame = makeFrame();
  /** Details of the latest ground() result. */
  readonly info: SurfaceInfo = { path: 0, s: 0, d: 0, kind: '', ramp: null, pad: null, strip: null, carrier: false, floor: false };
  /** Wall of each contact from the latest walls() call. */
  readonly contactWalls: (T.Wall | null)[] = [];
  private contacts: { x: number; z: number }[] = [];
  /** Diverging noses where branches split off. */
  readonly noses: Nose[];
  private noseHit: NoseHit = { nx: 0, nz: 0, depth: 0, x: 0, z: 0, arm: 0 };

  constructor(c: Compiled) {
    this.data = c.data;
    this.spec = c.layout.def;
    this.strips = c.strips;
    this.h = mkHit(this.strips[0]);
    this.best = mkHit(this.strips[0]);
    for (const st of this.strips) this.byId.set(st.id, st.index);
    this.index = new StripIndex(this.strips, 1, 16, (st, i) => {
      const m = this.data.paths[st.index].samples[i];
      return m.runoffL || m.runoffR ? Math.max(st.airHalf[i], st.hw[i] + Math.max(st.shL[i], st.shR[i]) + VERGE_RUNOFF) : st.airHalf[i];
    });
    this.runL = new Float32Array(this.index.total); this.runR = new Float32Array(this.index.total);
    for (const st of this.strips) for (let i = 0; i < st.segs; i++) {
      const m = this.data.paths[st.index].samples[i];
      this.runL[st.base + i] = m.runoffL; this.runR[st.base + i] = m.runoffR;
    }
    this.rampsBy = this.strips.map((st) => this.data.ramps.filter((r) => r.path === st.index));
    this.padsBy = this.strips.map((st) => this.data.pads.filter((r) => r.path === st.index));
    this.stripsBy = this.strips.map((st) => this.data.boostStrips.filter((r) => r.path === st.index));
    for (const cr of this.spec.crests ?? []) if (cr.trick) {
      const st = this.strips[this.byId.get(cr.path ?? 'main') ?? 0];
      const at = resolve(c.layout, st, cr.at), len = cr.length ?? 80;
      this.crests.push({ path: st.index, s0: at - 4, s1: at + len * 0.2 });
    }
    const walls = this.data.walls.map((w) => ({ ...w, points: w.points.slice() }));
    // Tiny or folded-back weld stubs at a wall's ends point anywhere and would catch karts beside them.
    const stub = (a: T.Vec3, b: T.Vec3, c: T.Vec3) => {
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      return l < 0.05 || (l < 0.5 && (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z) < 0);
    };
    for (const { points: P } of walls) {
      while (P.length > 2 && stub(P[0], P[1], P[2])) P.shift();
      while (P.length > 2 && stub(P[P.length - 1], P[P.length - 2], P[P.length - 3])) P.pop();
    }
    this.noses = findNoses(walls);
    const skip = new Map<number, number>();
    for (const N of this.noses) N.walls.forEach((i, j) => skip.set(i, N.segs[j]));
    for (let wi = 0; wi < walls.length; wi++) {
      const W = walls[wi], w = this.data.walls[wi];
      const sg = w.side < 0 ? 1 : -1; // +1: inside lies left of travel along the points
      for (let i = skip.get(wi) ?? 0; i + 1 < W.points.length; i++) {
        const a = W.points[i], b = W.points[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 1e-4) continue;
        const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
        const kind = this.strips[w.path].kind[this.strips[w.path].seg(w.s0)];
        const top = w.rideable ? Math.max(w.height, 6) + 2 : kind === 'gap' ? 12 : 8;
        this.addSeg({ ax: a.x, az: a.z, bx: b.x, bz: b.z, ay: a.y, by: b.y, nx: dz * sg, nz: -dx * sg, len, top, wall: w, r: 0 });
      }
    }
    this.ledge = findLedges(this.strips, this.data, this.index.total);
    this.pockets = findPockets(this.strips, this.data);
    for (const hz of this.data.hazards) if (!hz.motion) {
      const w: T.Wall = { id: hz.id, path: hz.path, side: 0, s0: hz.s, s1: hz.s, points: [hz.pos], height: 2, rideable: false, invisible: false };
      this.addSeg({ ax: hz.pos.x, az: hz.pos.z, bx: hz.pos.x, bz: hz.pos.z, ay: hz.pos.y, by: hz.pos.y, nx: 0, nz: 0, len: 0, top: 4, wall: w, r: hz.radius });
    }
    for (const r of this.data.rails) for (let i = 0; i + 1 < r.points.length; i++) {
      const a = r.points[i], b = r.points[i + 1];
      this.railGrid.insert(this.railKeys.length, Math.min(a.x, b.x) - 8, Math.min(a.z, b.z) - 8, Math.max(a.x, b.x) + 8, Math.max(a.z, b.z) + 8);
      this.railKeys.push([r.id, i]);
    }
  }

  private addSeg(s: WallSeg) {
    const m = 4 + s.r;
    this.wallGrid.insert(this.segs.length, Math.min(s.ax, s.bx) - m, Math.min(s.az, s.bz) - m, Math.max(s.ax, s.bx) + m, Math.max(s.az, s.bz) + m);
    this.segs.push(s);
  }

  pathIndex(id: string | number | undefined): number {
    if (id === undefined) return 0;
    return typeof id === 'number' ? id : (this.byId.get(id) ?? 0);
  }

  // ------------------------------------------------------------ mapping
  /** Main-path s for distance s on `path`. */
  toMain(path: number, s: number): number {
    const st = this.strips[path];
    return path === 0 ? st.wrap(s) : this.strips[0].wrap(st.mainAt(s));
  }
  /** Distance on `path` for main-path s (clamped to the branch). */
  toPath(path: number, mainS: number): number {
    const st = this.strips[path], m = this.strips[0];
    if (path === 0) return st.wrap(mainS);
    const a = st.mainS[0], span = st.mainS[st.n - 1] - a;
    let u = mainS - a;
    if (m.closed) { u = mod(u, m.length); if (u > span && u > (span + m.length) / 2) u -= m.length; }
    return clamp((u / span) * st.length, 0, st.length);
  }
  deltaS(a: number, b: number): number { return this.strips[0].delta(a, b); }
  pointAt(path: number, s: number, offset = 0, up = 0): T.Vec3 { return stripPoint(this.strips[path], s, offset, up); }
  poseAt(path: number, s: number, offset = 0): T.Pose { return stripPose(this.strips[path], s, offset); }
  frameAt(path: number, s: number, out: Frame = makeFrame()): Frame { return this.strips[path].frame(s, out); }
  sampleAt(path: number, s: number): T.TrackSample { const st = this.strips[path]; return this.data.paths[path].samples[st.near(s)]; }

  // ------------------------------------------------------------ ground
  /** Highest drivable surface at or below y + maxUp. Result details in `this.info`. */
  ground(x: number, y: number, z: number, maxUp: number, out: SurfaceHit, o?: GroundOpts): SurfaceHit | null {
    const cell = this.index.grid.at(x, z);
    if (!cell) return null;
    const lim = y + maxUp;
    let n = 0, floorY = -Infinity, floorPath = 0, floorS = 0, floorD = 0;
    let bestI = -1, bestH = -Infinity, bestCarrier = false, verge = -1;
    let vergeSt = 0, vergeI = 0, vergeT = 0, upSt = -1, upI = 0, upT = 0, upH = Infinity;
    const h = this.h;
    for (let q = 0; q < cell.length; q++) {
      const id = cell[q];
      const st = this.strips[this.index.owner[id]];
      const i = id - st.base;
      const t = segT(st, i, x, z, 1e-6);
      if (t < 0) continue;
      fillHit(st, i, t, x, z, h);
      let carrier = false;
      if (!st.solid[i]) {
        const k = st.kind[i];
        carrier = !!o?.carry && ((k === 'glide' && !!o.carry.glide) || (k === 'rail' && !!o.carry.rail) || (k === 'scripted' && !!o.carry.scripted));
        if (!carrier) {
          if (o?.floor !== false && st.airHalf[i] > 0 && Math.abs(h.d) <= st.airHalf[i] && y >= st.airFloor[i]) {
            const fy = Math.max(st.airFloor[i] - 30, y - 900);
            if (fy > floorY) { floorY = fy; floorPath = st.index; floorS = h.s; floorD = h.d; }
          }
          continue;
        }
      }
      if (h.out > (carrier && st.kind[i] === 'glide' ? 8 : 0.01)) {
        if (!carrier && verge < 0 && h.out <= (h.d > 0 ? this.runL[id] : this.runR[id]) && h.y <= lim && y - h.y < 4) { verge = id; vergeSt = st.index; vergeI = i; vergeT = t; }
        continue;
      }
      const rh = carrier ? h.y - st.sag[i] - (st.sag[st.ix(i + 1)] - st.sag[i]) * t : h.y + this.rampRise(st, h.s, h.d);
      if (rh > lim) {
        if (o?.ledges && !carrier && rh < upH && rh - y <= this.ledge[id]) { upSt = st.index; upI = i; upT = t; upH = rh; }
        continue;
      }
      const c = (this.cands[n] ??= mkHit(st));
      copyHit(c, h);
      c.out = carrier ? 1 : 0; // reused as a flag
      c.h2 = rh;
      if (rh > bestH) { bestH = rh; bestI = n; bestCarrier = carrier; }
      n++;
    }
    if (bestI < 0 && verge < 0 && upSt >= 0) {
      const c = (this.cands[0] ??= mkHit(this.strips[upSt]));
      fillHit(this.strips[upSt], upI, upT, x, z, c);
      c.out = 0; c.h2 = upH; n = 1; bestI = 0; bestH = upH;
    }
    const info = this.info;
    info.ramp = null; info.pad = null; info.strip = null; info.carrier = false; info.floor = false;
    if (bestI < 0 && verge >= 0) {
      const st = this.strips[vergeSt];
      fillHit(st, vergeI, vergeT, x, z, h);
      out.y = h.y; out.normal.x = 0; out.normal.y = 1; out.normal.z = 0; out.surface = st.shSurf[vergeI] === 'kerb' ? 'grass' : st.shSurf[vergeI]; out.ramp = false; out.launch = 0; out.heading = undefined;
      info.path = st.index; info.s = h.s; info.d = h.d; info.kind = st.kind[vergeI];
      return out;
    }
    if (bestI < 0) {
      if (floorY === -Infinity) return null;
      out.y = floorY; out.normal.x = 0; out.normal.y = 1; out.normal.z = 0; out.surface = 'road'; out.ramp = false; out.launch = 0; out.heading = undefined;
      info.path = floorPath; info.s = floorS; info.d = floorD; info.kind = 'gap'; info.floor = true;
      return out;
    }
    // Where a branch overlaps its parent, the parent's surface rules.
    if (n > 1 && !bestCarrier) {
      let pick = bestI;
      for (let q = 0; q < n; q++) {
        const c = this.cands[q];
        if (c.out === 0 && c.st.index < this.cands[pick].st.index && Math.abs(c.y - this.cands[bestI].y) < 1.5) pick = q;
      }
      bestI = pick;
      bestH = this.cands[pick].h2!;
    }
    const c = this.cands[bestI], st = c.st;
    const f = st.frameAt(c.i, c.t, this.f);
    let rise = st.slope(c.i, c.t) / st.sp + (st.crossD(c.i, c.t) / st.sp) * c.d;
    let surf: TrackSurface = Math.abs(c.d) > f.hw + 1e-6 ? st.shSurf[c.i] : st.surf[c.i];
    out.ramp = false; out.launch = 0; out.heading = undefined;
    info.path = st.index; info.s = c.s; info.d = c.d; info.kind = st.kind[c.i]; info.carrier = bestCarrier;
    if (bestCarrier) {
      surf = 'road';
    } else {
      for (const r of this.rampsBy[st.index]) {
        const u = st.delta(r.s, c.s);
        if (u > 0 || u < -r.length) continue;
        const full = r.width >= f.hw * 2 - 0.5, side = full ? 1 : rampSide(r, c.d - r.offset);
        // The upper half of a bevel still launches.
        if (full || Math.abs(c.d - r.offset) <= r.width / 2 || side >= 0.5) {
          info.ramp = r;
          out.ramp = true;
          out.launch = r.launch;
          if (r.height > 0) rise += (side * 1.5 * r.height * Math.sqrt((u + r.length) / r.length)) / r.length;
          if (r.glide) surf = 'glidePad';
          break;
        }
      }
      if (!info.ramp) for (const cr of this.crests) if (cr.path === st.index && c.s >= cr.s0 && c.s <= cr.s1) { out.ramp = true; out.launch = 0; }
      for (const p of this.padsBy[st.index]) {
        if (p.kind !== 'boostPad') continue;
        if (Math.abs(st.delta(p.s, c.s)) <= p.length / 2 && Math.abs(c.d - p.offset) <= p.width / 2) { info.pad = p; surf = 'boostPad'; out.heading = p.heading; break; }
      }
      for (const b of this.stripsBy[st.index]) if (inStrip(b, c.s, c.d, f.hw)) { info.strip = b; out.heading = headingOf(f.fx, f.fz); break; }
    }
    // g_x = rise*f + g*left
    const lx = f.fz, lz = -f.fx;
    const gx = rise * f.fx + f.g * lx, gz = rise * f.fz + f.g * lz;
    const inv = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
    out.normal.x = -gx * inv; out.normal.y = inv; out.normal.z = -gz * inv;
    out.y = bestH;
    out.surface = surf;
    return out;
  }

  private rampRise(st: Strip, s: number, d: number): number {
    const list = this.rampsBy[st.index];
    let top = 0;
    for (let q = 0; q < list.length; q++) {
      const r = list[q];
      if (r.height <= 0) continue;
      const u = st.delta(r.s, s);
      if (u > 0 || u < -r.length) continue;
      const full = r.width >= st.hw[st.seg(r.s - 0.1)] * 2 - 0.5;
      const v = (u + r.length) / r.length;
      top = Math.max(top, full ? rampProfile(r.height, v) : rampHeight(r, v, d - r.offset));
    }
    return top;
  }

  padAt(path: number, s: number, d: number): T.Pad | null {
    const st = this.strips[path];
    for (const p of this.padsBy[path]) if (p.kind === 'boostPad' && Math.abs(st.delta(p.s, s)) <= p.length / 2 && Math.abs(d - p.offset) <= p.width / 2) return p;
    return null;
  }
  rampAt(path: number, s: number, d: number, zone = 3): T.Ramp | null {
    const st = this.strips[path];
    for (const r of this.rampsBy[path]) {
      const u = st.delta(r.s, s);
      if (u <= 0.5 && u >= -zone && Math.abs(d - r.offset) <= (r.width >= st.hw[st.seg(r.s - 0.1)] * 2 - 0.5 ? 99 : r.width / 2)) return r;
    }
    return null;
  }
  stripAt(path: number, s: number, d: number): T.BoostStrip | null {
    const st = this.strips[path];
    for (const b of this.stripsBy[path]) if (inStrip(b, s, d, st.hw[st.seg(s)])) return b;
    return null;
  }

  // ------------------------------------------------------------ walls
  walls(x: number, y: number, z: number, radius: number, out: Contact[]): number {
    let n = 0;
    for (let q = 0; q < this.noses.length && n < out.length; q++) {
      const N = this.noses[q], h = this.noseHit;
      if (Math.abs(N.tip.x - x) > 50 || Math.abs(N.tip.z - z) > 50 || !noseContact(N, x, y, z, radius, h)) continue;
      const o = out[n];
      o.nx = h.nx; o.nz = h.nz; o.depth = h.depth; o.rideable = false;
      this.contactWalls[n] = this.data.walls[N.walls[h.arm]];
      const cp = (this.contacts[n] ??= { x: 0, z: 0 });
      cp.x = h.x; cp.z = h.z;
      n++;
    }
    const cell = this.wallGrid.at(x, z);
    if (!cell) return n;
    for (let q = 0; q < cell.length && n < out.length; q++) {
      const w = this.segs[cell[q]];
      let nx: number, nz: number, depth: number, cx: number, cz: number;
      if (w.r > 0) {
        if (y < w.ay - 1.5 || y > w.ay + w.top) continue;
        const dx = x - w.ax, dz = z - w.az, d = Math.hypot(dx, dz);
        if (d >= radius + w.r) continue;
        nx = d > 1e-6 ? dx / d : 1; nz = d > 1e-6 ? dz / d : 0; depth = radius + w.r - d; cx = w.ax + nx * w.r; cz = w.az + nz * w.r;
      } else {
        const dx = x - w.ax, dz = z - w.az;
        const sd = dx * w.nx + dz * w.nz;
        if (sd >= radius || sd < -2.5) continue;
        const tx = (w.bx - w.ax) / w.len, tz = (w.bz - w.az) / w.len;
        const u = dx * tx + dz * tz;
        if (u < -radius || u > w.len + radius) continue;
        const uc = clamp(u, 0, w.len);
        const by = w.ay + ((w.by - w.ay) * uc) / w.len;
        if (y < by - 2.5 || y > by + w.top) continue;
        cx = w.ax + tx * uc; cz = w.az + tz * uc;
        if (u >= 0 && u <= w.len) { nx = w.nx; nz = w.nz; depth = radius - sd; }
        else if (sd > 0) {
          const ex = x - cx, ez = z - cz, d = Math.hypot(ex, ez);
          if (d >= radius || d < 1e-6) continue;
          nx = ex / d; nz = ez / d; depth = radius - d;
        } else {
          if (Math.abs(u - uc) > 0.3) continue;
          nx = w.nx; nz = w.nz; depth = radius - sd;
        }
        if (sd < 0 && this.yields(w, cell, x, y, z, cx, by, cz, sd)) continue;
      }
      // One contact per wall: keep the deepest so polyline joints never double up.
      let k = n;
      for (let j = 0; j < n; j++) if (this.contactWalls[j] === w.wall) { k = j; break; }
      if (k < n && out[k].depth >= depth) continue;
      if (k === n) n++;
      const o = out[k];
      o.nx = nx; o.nz = nz; o.depth = depth; o.rideable = w.wall.rideable;
      this.contactWalls[k] = w.wall;
      const cp = (this.contacts[k] ??= { x: 0, z: 0 });
      cp.x = cx; cp.z = cz;
    }
    return n;
  }
  contactPoint(k: number) { return this.contacts[k]; }

  /**
   * Whether a wall gives up its catch on a point behind it. Inside a thin wedge between two roads
   * each wall keeps only its own half, and no wall reaches through onto another road.
   */
  private yields(w: WallSeg, cell: number[], x: number, y: number, z: number, cx: number, cy: number, cz: number, sd: number): boolean {
    for (let q = 0; q < cell.length; q++) {
      const o = this.segs[cell[q]];
      if (o === w || o.r > 0 || o.nx * w.nx + o.nz * w.nz > 0.5) continue;
      const ob = (x - o.ax) * o.nx + (z - o.az) * o.nz;
      if (ob <= sd) continue;
      const tx = (o.bx - o.ax) / o.len, tz = (o.bz - o.az) / o.len;
      const u = (x - o.ax) * tx + (z - o.az) * tz, uc = clamp(u, 0, o.len);
      if (Math.abs(u - uc) > (ob > 0 ? 1.5 : 0.3)) continue;
      const oy = o.ay + ((o.by - o.ay) * uc) / o.len;
      if (y < oy - 2.5 || y > oy + o.top || Math.abs(oy - cy) > 3) continue;
      // Only walls standing back to back.
      const ox = o.ax + tx * uc, oz = o.az + tz * uc;
      if ((ox - cx) * w.nx + (oz - cz) * w.nz > 0.05 || (cx - ox) * o.nx + (cz - oz) * o.nz > 0.05) continue;
      return true;
    }
    if (this.strips.length < 2 || !w.wall.side) return false;
    const own = this.strips[w.wall.path], under = this.index.grid.at(x, z);
    if (!under) return false;
    const h = this.h;
    for (let q = 0; q < under.length; q++) {
      const id = under[q], st = this.strips[this.index.owner[id]];
      if (st === own || !(own.parents.includes(st.index) || st.parents.includes(own.index) || own.parents.some((p) => st.parents.includes(p)))) continue;
      const i = id - st.base;
      if (!st.solid[i]) continue;
      const t = segT(st, i, x, z, 1e-6);
      if (t < 0) continue;
      fillHit(st, i, t, x, z, h);
      if (h.out > 0 || Math.abs(h.y - cy) > 3) continue;
      // A walled edge here is settled by the walls above; ground left behind a slanted join stays caught.
      const left = st.fz[i] * w.nx - st.fx[i] * w.nz > 0;
      if ((left ? st.edgeL[i] : st.edgeR[i]) !== 'wall') return true;
    }
    return false;
  }

  // ------------------------------------------------------------ locate
  private score(h: Hit, y: number): number {
    const st = h.st;
    const along = h.along ?? 0;
    const out = st.airHalf[h.i] > 0 ? Math.max(0, Math.abs(h.d) - st.airHalf[h.i]) : h.out;
    const dy = y - h.y;
    const vert = dy >= 0 ? Math.min(dy, 3) * 0.6 + Math.max(0, dy - 3) * 0.3 : -dy * 3;
    return out * 10 + along * 12 + vert + Math.min(Math.abs(h.d) / Math.max(1, st.hw[h.i]), 3) * 2 + (st.index > 0 ? 3 : 0);
  }

  private scan(st: Strip, s: number, win: number, x: number, y: number, z: number, bias: number, bestScore: number): number {
    const c = Math.floor(st.wrap(s) / st.sp), w = Math.ceil(win / st.sp);
    {
      const i = st.closed ? c % st.n : clamp(c, 0, st.segs - 1);
      projClamped(st, i, x, z, this.h);
      const sc = this.score(this.h, y) + bias;
      if (sc < bestScore) { bestScore = sc; copyHit(this.best, this.h); }
    }
    const lo = st.closed ? c - w : Math.max(0, c - w), hi = st.closed ? c + w : Math.min(st.segs - 1, c + w);
    for (let q = lo; q <= hi; q++) {
      const i = st.closed ? ((q % st.n) + st.n) % st.n : q;
      if (bestScore < Infinity) {
        const dx = st.x[i] - x, dz = st.z[i] - z;
        const lim = st.sp * 2 + Math.max(st.hw[i] + 12, st.airHalf[i]) + Math.max(0, bestScore - bias + 2) / 10;
        if (dx * dx + dz * dz > lim * lim) continue;
      }
      projClamped(st, i, x, z, this.h);
      const sc = this.score(this.h, y) + bias + Math.abs(q - c) * st.sp * 0.02;
      if (sc < bestScore) { bestScore = sc; copyHit(this.best, this.h); }
    }
    return bestScore;
  }

  private scanAll(x: number, y: number, z: number) {
    let bs = Infinity;
    for (const st of this.strips) {
      // Coarse pass then refine around each local candidate.
      let prev = Infinity, prevPrev = Infinity;
      const step = 4;
      for (let i = 0; i < st.segs + step; i += step) {
        const j = Math.min(i, st.segs - 1);
        const dx = st.x[j] - x, dz = st.z[j] - z, dy = st.y[j] - y;
        const d = dx * dx + dz * dz + dy * dy * 2;
        if (prev !== Infinity && prev <= prevPrev && prev <= d) bs = Math.min(bs, this.scan(st, (i - step) * st.sp, st.sp * step, x, y, z, 0, bs));
        prevPrev = prev; prev = d;
        if (i >= st.segs) bs = Math.min(bs, this.scan(st, j * st.sp, st.sp * step, x, y, z, 0, bs));
      }
    }
  }

  /** Nearest track location. With a hint the search is local and continuity-aware. */
  locate(x: number, y: number, z: number, hint?: LocateHint | null, out: T.TrackLoc = makeLoc()): T.TrackLoc {
    if (hint && this.strips[hint.path]) {
      const st = this.strips[hint.path], win = hint.window ?? 50;
      const s = hint.s ?? this.toPath(hint.path, hint.mainS ?? 0);
      // Hysteresis: the current route holds on while the point is still on its surface.
      // Leaving the parent needs ~0.4 m outside its edge; leaving a branch needs ~0.15 m.
      let bs = this.scan(st, s, win, x, y, z, st.index > 0 ? -6 : -2.5, Infinity);
      const ms = this.toMain(hint.path, s);
      for (const p of this.data.paths) {
        if (p.index === hint.path) continue;
        const o = this.strips[p.index];
        const b = p.branch;
        const cur = this.data.paths[hint.path].branch;
        if (b && cur && b.parent !== cur.parent && b.parent !== hint.path && cur.parent !== p.index) continue;
        if (b && !this.covers(p.index, ms, win)) continue;
        bs = this.scan(o, this.toPath(p.index, ms), win, x, y, z, 0, bs);
      }
      if (this.best.out > 60) this.scanAll(x, y, z);
    } else this.scanAll(x, y, z);
    return this.toLoc(this.best, out);
  }

  /** Locate on one path. */
  locateOn(path: number, x: number, y: number, z: number, near?: number, out: T.TrackLoc = makeLoc()): T.TrackLoc {
    const st = this.strips[path];
    if (near !== undefined) {
      this.scan(st, near, 40, x, y, z, 0, Infinity);
      if (Math.abs(st.delta(near, this.best.s)) > 37 || this.best.out > 40) this.scan(st, st.length / 2, st.length / 2, x, y, z, 0, Infinity);
    } else this.scan(st, st.length / 2, st.length / 2, x, y, z, 0, Infinity);
    return this.toLoc(this.best, out);
  }

  private scans: ScanIndex[] = [];
  /** Same result as `locateOn(path, x, y, z)`, faster for many queries in a row. */
  locateOnFast(path: number, x: number, y: number, z: number, out: T.TrackLoc = makeLoc()): T.TrackLoc {
    const st = this.strips[path];
    const ix = (this.scans[path] ??= new ScanIndex(st, (h, v) => this.score(h, v)));
    if (!ix.find(x, y, z, this.best)) this.scan(st, st.length / 2, st.length / 2, x, y, z, 0, Infinity);
    return this.toLoc(this.best, out);
  }

  /** True when main-path s falls within the branch span (± slack). */
  covers(path: number, mainS: number, slack = 0): boolean {
    if (path === 0) return true;
    const st = this.strips[path], m = this.strips[0];
    const a = st.mainS[0], span = st.mainS[st.n - 1] - a;
    const u = m.closed ? mod(mainS - a + slack, m.length) : mainS - a + slack;
    return u >= 0 && u <= span + 2 * slack;
  }

  private toLoc(h: Hit, out: T.TrackLoc): T.TrackLoc {
    const f = h.st.frameAt(h.i, h.t, this.f);
    out.path = h.st.index;
    out.s = h.st.closed && h.s >= h.st.length ? 0 : h.s;
    out.mainS = this.toMain(h.st.index, out.s);
    out.offset = h.d;
    out.index = h.i;
    out.halfWidth = f.hw;
    out.heading = headingOf(f.fx, f.fz);
    out.y = h.y;
    out.outside = h.out;
    return out;
  }

  // ------------------------------------------------------------ respawn
  /** Nearest safe respawn at or before main s (or on `path` before its local s). */
  respawnAt(mainS: number, path = 0): T.RespawnPoint {
    const m = this.strips[0];
    if (path > 0) {
      const s = this.toPath(path, mainS);
      let r: T.RespawnPoint | null = null;
      for (const q of this.data.respawns) if (q.path === path && q.s <= s + 2) r = q;
      if (r) return r;
      mainS = this.strips[path].mainS[0];
    }
    const s = m.wrap(mainS);
    let best: T.RespawnPoint | null = null, last: T.RespawnPoint | null = null, first: T.RespawnPoint | null = null;
    for (const q of this.data.respawns) {
      if (q.path !== 0) continue;
      first ??= q;
      last = q;
      if (q.s <= s + 2) best = q;
    }
    if (best) return best;
    // Just past the line on a loop there may be no point behind; use the next one if it is close.
    if (first && m.closed && first.s < 30 && s < first.s) return first;
    return (m.closed ? last : first) ?? this.data.respawns[0];
  }
  /**
   * Respawn for one racer: stays on its branch where there is a safe point not far behind,
   * and spreads racers sideways by slot so simultaneous respawns do not stack.
   */
  respawnFor(mainS: number, path: number, slot: number): T.Pose {
    let r = this.respawnAt(mainS, path);
    if (path > 0) {
      const back = this.deltaS(r.mainS, mainS);
      const home = this.respawnAt(mainS, 0);
      if (r.path === path && back > 150 && this.deltaS(home.mainS, mainS) + 60 < back) r = home;
    }
    const st = this.strips[r.path], m = this.sampleAt(r.path, r.s);
    const off = this.locateOn(r.path, r.x, r.y, r.z, r.s).offset;
    const lane = [0, 1, -1][slot % 3], step = Math.min(3.5, Math.max(0, (m.safeL - m.safeR) / 3));
    const d = clamp(off + lane * step, Math.min(off, m.safeR), Math.max(off, m.safeL));
    return Math.abs(d - off) < 0.1 ? { x: r.x, y: r.y, z: r.z, heading: r.heading } : stripPose(st, r.s, d);
  }
  respawnNear(x: number, y: number, z: number): T.Pose {
    const l = this.locate(x, y, z);
    const r = this.respawnAt(l.mainS, l.path);
    return { x: r.x, y: r.y, z: r.z, heading: r.heading };
  }

  // ------------------------------------------------------------ rails and features
  nearestRail(x: number, y: number, z: number, maxDist: number): RailLoc | null {
    const cell = this.railGrid.at(x, z);
    if (!cell) return null;
    let best = maxDist * maxDist, bi = -1, bs = 0;
    for (const k of cell) {
      const [ri, i] = this.railKeys[k];
      const r = this.data.rails[ri], a = r.points[i], b = r.points[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l2 = dx * dx + dy * dy + dz * dz || 1;
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / l2, 0, 1);
      const ex = a.x + dx * t - x, ey = a.y + dy * t - y, ez = a.z + dz * t - z, d2 = ex * ex + ey * ey + ez * ez;
      if (d2 <= best) { best = d2; bi = ri; bs = r.dist[i] + t * (r.dist[i + 1] - r.dist[i]); }
    }
    return bi < 0 ? null : this.railAt(bi, bs);
  }
  railAt(id: number, s: number): RailLoc | null {
    const r = this.data.rails[id];
    if (!r) return null;
    const d = clamp(s, 0, r.length);
    let lo = 0, hi = r.dist.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.dist[m] <= d) lo = m; else hi = m; }
    const a = r.points[lo], b = r.points[hi], l = r.dist[hi] - r.dist[lo] || 1, t = (d - r.dist[lo]) / l;
    return { id, s: d, length: r.length, pos: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }, dir: { x: (b.x - a.x) / l, y: (b.y - a.y) / l, z: (b.z - a.z) / l } };
  }

  /** Pose of a hazard at time t (seconds). */
  hazardAt(h: T.Hazard, t: number): T.Vec3 {
    if (!h.motion) return h.pos;
    const w = Math.sin(((t / h.motion.period) + h.motion.phase) * 2 * Math.PI);
    return this.pointAt(h.path, h.s + w * h.motion.travel, h.offset + w * h.motion.sweep);
  }

  /** Sample a transfer at time t; offset is carried through and eased toward the centre. */
  transferPose(tr: T.Transfer, t: number, offset = 0): T.Pose & { pitch: number; speed: number; u: number } {
    const u = clamp(t / tr.duration, 0, 1);
    const fi = u * (tr.points.length - 1), i = Math.min(Math.floor(fi), tr.points.length - 2), k = fi - i;
    const a = tr.points[i], b = tr.points[i + 1];
    const p0 = tr.points[Math.max(0, i - 1)], p1 = tr.points[Math.min(tr.points.length - 1, i + 2)];
    const dx = p1.x - p0.x, dz = p1.z - p0.z, hl = Math.hypot(dx, dz);
    const heading = hl > 1e-3 ? headingOf(dx, dz) : this.poseAt(tr.path, tr.s0 + (tr.s1 - tr.s0) * u).heading;
    const d = offset * (1 - 0.5 * Math.sin(Math.PI * u));
    return { x: a.x + (b.x - a.x) * k - Math.cos(heading) * d, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k + Math.sin(heading) * d, heading, pitch: Math.atan2(p1.y - p0.y, hl), speed: tr.length / tr.duration, u };
  }

  line(path = 0, style = 'fast'): T.RacingLine | undefined {
    return this.data.lines.find((l) => l.path === path && (l.style === style || l.id === style)) ?? this.data.lines.find((l) => l.path === path);
  }
  /** Lateral offset of a racing line. */
  lineOffset(path: number, s: number, style: string | T.RacingLine = 'fast'): number {
    const l = typeof style === 'string' ? this.line(path, style) : style;
    if (!l) return 0;
    const st = this.strips[path], w = st.wrap(s) / st.sp, i = Math.min(Math.floor(w), st.segs - 1), j = st.ix(i + 1);
    return l.offsets[i] + (l.offsets[j] - l.offsets[i]) * (w - i);
  }
  nextCorner(path: number, s: number): T.Corner | null {
    const st = this.strips[path];
    let best: T.Corner | null = null, bd = Infinity;
    for (const c of this.data.corners) {
      if (c.path !== path) continue;
      const d = st.closed ? mod(c.s1 - s, st.length) : c.s1 - s;
      if (d >= 0 && d < bd) { bd = d; best = c; }
    }
    return best;
  }
  /** Look-ahead summary for AI. */
  ahead(path: number, s: number, dist: number) {
    const st = this.strips[path];
    let maxK = 0, minHw = Infinity, minF = 1, gap = -1;
    const smp = this.data.paths[path].samples;
    for (let q = 0; q <= dist; q += st.sp) {
      if (!st.closed && s + q > st.length) break;
      const m = smp[st.seg(s + q)];
      if (Math.abs(m.curvature) > Math.abs(maxK)) maxK = m.curvature;
      minHw = Math.min(minHw, m.halfWidth);
      minF = Math.min(minF, m.speedFactor);
      if (!m.solid && gap < 0) gap = q;
    }
    return { curvature: maxK, minHalfWidth: minHw, minSpeedFactor: minF, airIn: gap, end: this.sampleAt(path, s + dist) };
  }
  sectionAt(mainS: number): T.Section | null {
    return this.data.sections.find((q) => q.path === 0 && mainS >= q.s0 && mainS < q.s1) ?? null;
  }
  find<S extends T.Span>(list: S[], path: number, s: number, before = 0, after = 0): S | null {
    const st = this.strips[path];
    for (const q of list) {
      if (q.path !== path) continue;
      const u = st.closed ? mod(s - q.s0 + before, st.length) : s - q.s0 + before;
      if (u >= 0 && u <= q.s1 - q.s0 + before + after) return q;
    }
    return null;
  }
}

function inStrip(b: T.BoostStrip, s: number, d: number, hw: number) {
  return s >= b.s0 && s <= b.s1 && Math.abs(d - (b.full ? 0 : b.offset)) <= (b.full ? hw + 6 : b.width / 2);
}
/** Wedge profile: eases in from flat. u in 0..1 from foot to lip. */
export { rampProfile, rampSide, rampHeight };
function copyHit(o: Hit, h: Hit) { o.st = h.st; o.i = h.i; o.t = h.t; o.s = h.s; o.d = h.d; o.y = h.y; o.out = h.out; o.along = h.along; }

export function compileTrack(spec: TrackSpec, opts: CompileOptions = {}): Track {
  return new Track(compileData(spec, opts));
}
