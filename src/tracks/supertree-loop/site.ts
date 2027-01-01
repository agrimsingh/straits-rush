// Shared build state for the route's dressing: placement queries, chunked geometry, lamps and plants.
import type { Track } from '../../sim/track';
import type { TrackSample } from '../../sim/track/types';
import type { LocalLightDesc } from '../../render/lighting/shared';
import { apronR, BEDS } from '../../world/landmarks/supertrees/beds';
import { ORIGIN, SITES } from '../../world/landmarks/supertrees/sites';
import type { SiteInfo, SpectatorArea, TracksideOptions } from '../../world/trackside/types';
import { inPolygon, type Clearance, type PlantSpec } from '../../world/vegetation/api';
import { Banks } from './banks';
import { Mesh3, rgb, rng, type V } from './mesh';
import { held, TRUNKS } from './plan';

export const edgeDist = (q: TrackSample, side: number) => q.halfWidth + (side > 0 ? q.shoulderL : q.shoulderR);
export const walled = (q: TrackSample, side: number) => q.solid && (side > 0 ? q.wallL : q.wallR);
export const pt = (q: TrackSample, d: number, h = 0): V => [q.pos.x - Math.cos(q.heading) * d, q.pos.y + q.crossSlope * d + h, q.pos.z + Math.sin(q.heading) * d];
export const outDir = (q: TrackSample, side: number): V => [-Math.cos(q.heading) * side, 0, Math.sin(q.heading) * side];

/** Aprons and planter beds the supertree landmark owns. */
const GROVE_GROUND: [number, number, number][] = [
  ...SITES.map((t): [number, number, number] => [t.x + ORIGIN[0], t.z + ORIGIN[2], apronR(t)]),
  ...BEDS.map(([x, z, r]): [number, number, number] => [x + ORIGIN[0], z + ORIGIN[2], r + 0.5]),
];
const vec = (p: V) => ({ x: p[0], y: p[1], z: p[2] });
/** What a layer that relights the route may take over. Found as `userData.relight` on the set pieces. */
export interface Relight {
  /** Hide the track's generic path lamps on the main route, or those `where` picks, and silence their lights. Returns the undo. */
  hidePathLamps(where?: (x: number, y: number, z: number) => boolean): () => void;
  /** Palms built into the track's own geometry. */
  palms: { p: V; h: number }[];
  /** Stop drawing those palms while other planting stands in for them. Returns the undo. */
  hidePalms?(): () => void;
  /** Ground uplight fittings the track shows. */
  uplights: V[];
  /** Downlights fixed to structures over the path. */
  mounted: { p: V; to: V }[];
}

export type Fixture = NonNullable<TracksideOptions['fixtures']>[number];

export class Site {
  readonly chunks = new Map<string, Mesh3>();
  /** Alpha-cut foliage, kept apart from the solid fittings. */
  readonly leaves = new Mesh3();
  readonly fixtures: Fixture[] = [];
  readonly lights: LocalLightDesc[] = [];
  readonly baked: { p: V; c: V; power: number; r: number }[] = [];
  /** Soft contact shadows: centre, half extents along x and z of the patch, and its forward axis. */
  readonly shades: { p: V; f: V; a: number; b: number }[] = [];
  readonly plants: PlantSpec[] = [];
  readonly clear: Clearance[] = [];
  readonly rnd = rng(4242);
  /** Index ranges of generic path lamps per chunk, and the real lights behind them. */
  readonly lampParts = new Map<Mesh3, [number, number][]>();
  readonly lampLights = new Set<LocalLightDesc>();
  readonly palms: Relight['palms'] = [];
  readonly palmParts = new Map<Mesh3, [number, number][]>();
  /** Run `draw` as one replaceable palm, remembering its vertices. */
  palmPart(o: V, draw: () => void) {
    const ms = [this.chunks.get(`${Math.floor(o[0] / 220)},${Math.floor(o[2] / 220)}`), this.leaf(o)], at = ms.map((m) => m?.count ?? 0);
    draw();
    ms[0] ??= this.chunks.get(`${Math.floor(o[0] / 220)},${Math.floor(o[2] / 220)}`);
    ms.forEach((m, i) => { if (!m || m.count === at[i]) return; const r = this.palmParts.get(m) ?? []; r.push([at[i], m.count]); this.palmParts.set(m, r); });
  }
  readonly uplights: V[] = [];
  readonly mounted: Relight['mounted'] = [];
  /** Run `draw` as one replaceable path lamp in chunk `g`. */
  pathLamp(g: Mesh3, path: number, draw: () => void) {
    const i0 = g.idx.length, l0 = this.lights.length;
    draw();
    if (path !== 0) return;
    let r = this.lampParts.get(g);
    if (!r) this.lampParts.set(g, (r = []));
    r.push([i0, g.idx.length]);
    for (const l of this.lights.slice(l0)) this.lampLights.add(l);
  }
  private taken: [number, number, number][] = [];
  /** `level` runs from 0 (low) to 4 (cinematic). */
  constructor(readonly t: Track, readonly level: number, readonly ground: (x: number, z: number) => number, readonly info: SiteInfo | undefined, readonly crowds: SpectatorArea[], readonly canPlace?: (x: number, z: number, r: number) => boolean) {}
  /** Main-path stretch that authored gardens dress themselves. */
  skip: [number, number] | null = null;
  /** Further main-path stretches dressed by authored lookdev content. */
  also: [number, number][] = [];
  skipped(path: number, s: number) { return path === 0 && ((!!this.skip && s >= this.skip[0] && s <= this.skip[1]) || this.also.some(([a, b]) => s >= a && s <= b)); }
  get rich() { return this.level >= 2; }

  /** Geometry bucket near a point. */
  g(p: V): Mesh3 {
    const k = `${Math.floor(p[0] / 220)},${Math.floor(p[2] / 220)}`;
    let c = this.chunks.get(k);
    if (!c) { this.chunks.set(k, (c = new Mesh3())); c.bevel = this.rich; c.split = this.rich ? 3 : 0; }
    c.base = -100; c.seed = this.rnd();
    return c;
  }

  at(path: number, s: number, d = 0, h = 0): V { const p = this.t.pointAt(path, s, d, h); return [p.x, p.y, p.z]; }
  /** Point `out` metres beyond the outer edge. */
  beside(path: number, s: number, side: number, out: number, h = 0): V {
    const f = this.t.frameAt(path, s);
    return this.at(path, s, side * ((side > 0 ? f.L : f.R) + out), h);
  }
  fwd(path: number, s: number): V { const f = this.t.frameAt(path, s); return [f.fx, 0, f.fz]; }
  left(path: number, s: number): V { const f = this.t.frameAt(path, s); return [f.fz, 0, -f.fx]; }

  take(x: number, z: number, r: number) { this.taken.push([x, z, r]); }
  isTaken(x: number, z: number, r = 0) { return this.taken.some(([a, b, c]) => (a - x) ** 2 + (b - z) ** 2 < (c + r) ** 2); }

  crowded(path: number, s: number, side: number, pad = 4) {
    const id = this.t.data.paths[path].id;
    return this.crowds.some((c) => c.path === id && c.side === side && s > Math.min(c.s0, c.s1) - pad && s < Math.max(c.s0, c.s1) + pad);
  }

  /** True when open ground at (x, z) is at least `gap` from every path and clear of landmarks and water. */
  free(x: number, z: number, gap: number, y = 5) {
    for (const p of this.t.data.paths) {
      const l = this.t.locateOn(p.index, x, y, z);
      if (l.outside < gap && Math.abs(l.y - y) < 14) return false;
    }
    if (this.info?.waterAt?.(x, z) != null || this.info?.inBuilding?.(x, z, 1)) return false;
    if (GROVE_GROUND.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r)) return false;
    if (TRUNKS.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r)) return false;
    if (this.canPlace && !this.canPlace(x, z, 0.5)) return false;
    return !this.crowds.some((c) => c.footprint.length > 2 && inPolygon(x, z, c.footprint));
  }

  plant(species: string, p: V, scale = 1, heading?: number, variant?: number) {
    this.plants.push({ species, position: [p[0], p[1], p[2]], scale, heading, variant });
  }

  /** Light from a visible fitting, baked into the track's own geometry. */
  glow(p: V, color: number, power: number, r = 12) { this.baked.push({ p, c: rgb(color), power, r }); }
  shade(p: V, a: number, b = a, f: V = [0, 0, 1]) { this.shades.push({ p, f, a, b }); }

  /** A lamp the kit bakes onto the road. With `real` it also lights karts and planting. */
  lamp(from: V, to: V, color: number, lux: number, range: number, real = false, share = 1) {
    if (share > 0) this.glow(from, color, lux * 12 * share, Math.min(range, 12));
    this.fixtures.push({ position: vec(from), to: vec(to), lux, range, color, cone: 1.3 });
    if (!real) return;
    const src: V = [from[0], Math.max(from[1], to[1] + 3.5), from[2]];
    const dx = to[0] - src[0], dy = to[1] - src[1], dz = to[2] - src[2], d2 = dx * dx + dy * dy + dz * dz, dist = Math.sqrt(d2);
    const r2 = range * range, w = (1 - (d2 / r2) ** 2) ** 2;
    this.lights.push({
      position: vec(src), color, intensity: (lux * 0.6 * (d2 + 0.0081 * r2)) / (w * Math.max(0.35, -dy / dist)),
      range, preset: 'window', mode: 'night', direction: { x: dx / dist, y: dy / dist, z: dz / dist }, cone: 1.3,
    });
  }

  private made?: Banks;
  private foliage = new Map<string, Mesh3>();
  private boxes?: number[][];
  /** Embankments outside the held stretches. */
  get banks() { return (this.made ??= new Banks(this, this.ground)); }
  /** Height of the ground including those embankments. */
  land(x: number, z: number) { return this.banks.at(x, z); }
  /** Bucket of foliage cards near a point. */
  leaf(p: V): Mesh3 {
    const k = `${Math.floor(p[0] / 160)},${Math.floor(p[2] / 160)}`;
    let c = this.foliage.get(k);
    if (!c) this.foliage.set(k, (c = new Mesh3()));
    return c;
  }
  get cards() { return [...this.foliage.values()]; }
  onGrove(x: number, z: number, pad = 0) { return GROVE_GROUND.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < (r + pad) ** 2); }
  /** True inside the area around a held stretch. */
  inHeld(x: number, z: number) { const l = this.t.locateOn(0, x, 5, z); return held(l.s) && l.outside < 60; }
  /** True when a path other than `skip` passes within `gap` of the point. */
  nearOther(skip: number, x: number, y: number, z: number, gap: number, dy: number) {
    this.boxes ??= this.t.data.paths.map((p) => {
      const xs = p.samples.map((q) => q.pos.x), zs = p.samples.map((q) => q.pos.z);
      return [Math.min(...xs) - 30, Math.max(...xs) + 30, Math.min(...zs) - 30, Math.max(...zs) + 30];
    });
    for (const p of this.t.data.paths) {
      const b = this.boxes[p.index];
      if (p.index === skip || x < b[0] || x > b[1] || z < b[2] || z > b[3]) continue;
      const l = this.t.locateOn(p.index, x, y, z);
      if (l.outside < gap && Math.abs(l.y - y) < dy) return true;
    }
    return false;
  }
}
