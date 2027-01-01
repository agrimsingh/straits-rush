import type { Stretch } from './bake';
import { shadowReceiveOn } from '../../render/lighting/sun/receive';
import type { CoverQuad } from './paintmask';
import type { Corner, Loc, TrackData, TrackKind, TrackPath, TrackSample } from './contract';
import { Frame, Geo, clamp, hashStr, lerp, rng, type V3 } from './geo';
import { defaultBarrier, defaultSurface, parseStyle, THEMES, type Theme } from './themes';
import type { Atlas } from './textures';
import type { EdgeCover, Footprint, Planting, Clearing, GroundCut, SpectatorArea, SpectatorRow, BarrierStyle, DressingLayer, DressingMeta, LightStyle, KerbStyle, StructureStyle, StyleHints, SurfaceStyle, TracksideLight, TracksideOptions, WaterMarkerStyle } from './types';

export const LAYERS = {
  road: { mat: 'road', far: 2400, cast: false, recv: true, order: 0 },
  overlay: { mat: 'overlay', far: 1200, cast: false, recv: true, order: 1 },
  wear: { mat: 'overlay', far: 1200, cast: false, recv: false, order: 0 },
  decal: { mat: 'decal', far: 350, cast: false, recv: true, order: 2 },
  shade: { mat: 'shade', far: 350, cast: false, recv: false, order: 2 },
  solid: { mat: 'solid', far: 1600, cast: true, recv: true, order: 0 },
  detail: { mat: 'solid', far: 200, cast: false, recv: true, order: 0 },
  feature: { mat: 'solid', far: 1400, cast: false, recv: true, order: 0 },
  sign: { mat: 'sign', far: 700, cast: false, recv: true, order: 0 },
  fence: { mat: 'fence', far: 600, cast: false, recv: shadowReceiveOn, order: 3 },
  fx: { mat: 'fx', far: 1800, cast: false, recv: false, order: 4 },
} as const;
export type Layer = keyof typeof LAYERS;
const GLOBAL = new Set<Layer>(['road', 'overlay', 'wear', 'feature', 'fx', 'decal', 'shade']);

export interface Style {
  theme: Theme; surface: SurfaceStyle; shoulder: SurfaceStyle; bL: BarrierStyle; bR: BarrierStyle; impact: BarrierStyle;
  structure: StructureStyle; lights: LightStyle; kerbs: KerbStyle; water: WaterMarkerStyle; density: number;
  explicit: boolean;
  spacing?: number; gain?: number; lift?: number; cut?: boolean; hidePaint?: boolean;
  /** Left and right fencing follows crowds and hazards. */
  picky: [boolean, boolean];
  off: Set<DressingLayer>; offL: Set<DressingLayer>; offR: Set<DressingLayer>;
}

export interface PathInfo {
  p: TrackPath; styles: Style[];
  /** Per sample: rubber amount, racing line. */
  line: Float32Array; rubber: Float32Array;
  /** Corner sample classification. */
  kerbL: Uint8Array; kerbR: Uint8Array; impactL: Uint8Array; impactR: Uint8Array;
  corners: Corner[];
  /** Occupied intervals per side for props. */
  occ: Record<1 | -1, [number, number][]>;
  /** 0 ground, 1 raised over land, 2 on a city bridge. */
  raised: Uint8Array;
  /** Height of the city deck kept under resurfaced samples, NaN elsewhere. */
  deck: Float32Array;
  /** +1-side and -1-side edges opened by a junction. */
  openL: Uint8Array; openR: Uint8Array;
}

/** Lateral offset of p in q's frame. */
export const lateral = (q: TrackSample, p: V3) => -(p[0] - q.pos.x) * Math.cos(q.heading) + (p[2] - q.pos.z) * Math.sin(q.heading);

export const LOD_CELL = 64;
/** One LOD cell. Near detail is recorded as jobs and generated only while the camera is close. */
export class LodCell {
  readonly jobs: ((g: Geo) => void)[] = [];
  far = new Geo(); fence = new Geo();
  /** Main-path position, for grouping far geometry. */
  constructor(readonly ms: number, readonly tier = 1) {}
  add(job: (g: Geo) => void) { this.jobs.push(job); }
}
/** A short change of barrier inside a plain wall run, in metres along the hero stretch. */
export interface HeroInset { side: 1 | -1; t0: number; t1: number; kind: 'hoarding' | 'tyre' | 'painted' }

export interface Lamp { p: V3; r: number; k: number }
/** A visible fitting that lights the baked road of non-circuit themes. */
export interface Fixture { p: V3; to: V3; lux: number; r: number; cone: number; c: number }
export interface Person { x: number; y: number; z: number; yaw: number; seated: boolean; row: SpectatorRow; c?: V3 }

const HARD = new Set<SurfaceStyle>(['asphalt', 'worn', 'deck', 'runoff', 'paving', 'stone', 'resin', 'concrete', 'alley']);
const OFFROAD: Record<string, SurfaceStyle> = { grass: 'grass', dirt: 'dirt', sand: 'sand', gravel: 'sand', wood: 'timber', metal: 'steel' };

export class Ctx {
  readonly meta: DressingMeta;
  readonly paths: PathInfo[] = [];
  readonly rand: () => number;
  readonly chunks = new Map<number, Partial<Record<Layer, Geo>>>();
  readonly lamps: Lamp[] = [];
  readonly lights: TracksideLight[] = [];
  readonly fixtures: Fixture[] = [];
  readonly clearings: Clearing[] = [];
  readonly planting: Planting[] = [];
  /** Centres of the floodlight pools on the road. */
  readonly pools: { p: V3; r: number; k: number }[] = [];
  readonly crowd: Person[] = [];
  readonly spectators: SpectatorArea[] = [];
  readonly cuts: GroundCut[] = [];
  /** Footprint of tarmac over kept city decks. */
  readonly cover: CoverQuad[] = [];
  readonly placed: Record<string, number> = {};
  readonly lift: number;
  readonly chunkLen: number;
  readonly nChunks: number;
  readonly q: number;
  /** 0 low, 1 medium, 2 high, 3 ultra. */
  readonly tier: number;
  /** Scale on the light recorded while one fitting is placed. */
  lightGain = 1;
  authoredSpectators = false;
  private grid = new Map<number, TrackSample[]>();
  private keys = new Map<Style, string>();
  private others = new Map<Theme, Theme>();
  raised(q: TrackSample) { return q.kind === 'road' && !!this.paths[q.path]?.raised[q.index]; }
  readonly taken: Footprint[] = [];
  /** Signs, lamps and flags: reported to callers without changing the kit's own placement. */
  readonly marks: Footprint[] = [];
  readonly edgeCover: EdgeCover = { barriers: [], closures: [], posts: [], taken: this.taken };

  constructor(readonly track: TrackData, readonly theme: Theme, readonly opts: TracksideOptions, meta: DressingMeta, readonly atlas: Atlas) {
    this.meta = meta;
    this.rand = rng(meta.seed ?? hashStr(track.id));
    this.lift = opts.surfaceLift ?? 0.03;
    this.q = opts.quality === 'low' ? 0.5 : opts.quality === 'high' || opts.quality === 'ultra' ? 1.3 : 1;
    this.tier = opts.quality === 'low' ? 0 : opts.quality === 'high' ? 2 : opts.quality === 'ultra' ? 3 : 1;
    this.nChunks = clamp(Math.round(track.length / 650), 1, 5);
    this.chunkLen = track.length / this.nChunks + 1e-6;
    for (const p of track.paths) {
      if (p.samples.length < 2) continue;
      this.paths[p.index] = this.analyse(p);
      for (const s of p.samples) {
        const k = this.key(s.pos.x, s.pos.z);
        const l = this.grid.get(k); if (l) l.push(s); else this.grid.set(k, [s]);
      }
    }
    this.relate();
  }

  /** Paths joined to each path. */
  readonly joined = new Map<number, number[]>();
  private relate() {
    const link = (a: number, b: number) => { const l = this.joined.get(a) ?? []; if (!l.includes(b)) l.push(b); this.joined.set(a, l); };
    for (const pi of this.paths) if (pi?.p.branch) for (const o of [pi.p.branch.parent, pi.p.branch.toParent ?? pi.p.branch.parent]) if (this.paths[o]) { link(pi.p.index, o); link(o, pi.p.index); }
    const gives = (pi: PathInfo, i: number, side: number) => {
      const q = pi.p.samples[i]!, p = Ctx.pt(q, side * (q.halfWidth + 0.2));
      return !!this.under(pi, p, 3, true);
    };
    for (const [k] of this.joined) {
      const pi = this.paths[k]!, n = pi.p.samples.length;
      for (let i = 0; i < n; i++) { pi.openL[i] = +gives(pi, i, 1); pi.openR[i] = +gives(pi, i, -1); }
      for (const o of [pi.openL, pi.openR]) {
        const c = o.slice();
        for (let i = 0; i < n; i++) if (c[i]) for (let j = -2; j <= 2; j++) { const m = pi.p.closed ? (i + j + n) % n : i + j; if (m >= 0 && m < n) o[m] = 1; }
      }
    }
  }
  /** Sample of a joined path whose corridor contains p. */
  under(pi: PathInfo, p: V3, margin = 0, shoulders = true): TrackSample | null {
    const rel = this.joined.get(pi.p.index); if (!rel) return null;
    let hit: TrackSample | null = null;
    this.near(p[0], p[2], 20, (q) => {
      if (q.path === pi.p.index || !q.solid || !rel.includes(q.path)) return false;
      if (Ctx.inside(q, this.paths[q.path]!.p.spacing * 0.6, p[0], p[1], p[2], margin, 2.5, shoulders)) { hit = q; return true; }
      return false;
    });
    return hit;
  }

  auto(k: keyof NonNullable<DressingMeta['auto']>) { return this.meta.auto?.[k] !== false; }
  count(k: string, n = 1) { this.placed[k] = (this.placed[k] ?? 0) + n; }
  private key(x: number, z: number) { return (Math.floor(x / 32) + 4096) * 8192 + Math.floor(z / 32) + 4096; }

  /** Route covered by the detailed treatment, set before anything is built. */
  hero: Stretch | null = null;
  /** Near and far geometry in cells of LOD_CELL metres. */
  readonly lods = new Map<number, LodCell>();
  /** Vertex ranges of each path's road surface. */
  readonly roadSpans: { path: number; g: Geo; a: number; b: number }[] = [];
  insets: HeroInset[] = [];
  /** Stretches of main-route wall faced with hoarding. */
  readonly hoardings: { side: number; a: number; b: number }[] = [];
  insetAt(s: number, side: number) { const t = this.insets.length ? this.heroT(s) : -1; return t < 0 ? undefined : this.insets.find((i) => i.side === side && t >= i.t0 && t < i.t1); }
  heroT(s: number) {
    const h = this.hero, pi = this.paths[0];
    if (!h || !pi) return -1;
    let t = s - h.s0;
    if (pi.p.closed) t = ((t % pi.p.length) + pi.p.length) % pi.p.length;
    else if (h.whole) return clamp(t, 0, h.len);
    return t >= 0 && t <= h.len ? t : -1;
  }
  /** Position along the detailed route for a point on any path, or -1. Branches use their main-path position. */
  heroOn(pi: PathInfo, s: number) {
    if (!this.hero) return -1;
    if (pi.p.index === 0) return this.heroT(s);
    return this.hero.whole ? this.heroT(this.sample(pi, s).mainS) : -1;
  }
  /** Distance along the hero stretch of a world point near it, or -1. */
  heroAt(p: V3) {
    if (!this.hero) return -1;
    let best = 45 * 45, t = -1;
    const whole = this.hero.whole;
    this.near(p[0], p[2], 45, (q) => {
      if (q.path !== 0 && !whole) return;
      const d = (q.pos.x - p[0]) ** 2 + (q.pos.z - p[2]) ** 2 + (whole ? 4 * (q.pos.y - p[1]) ** 2 : 0);
      if (d < best) { best = d; t = this.heroT(q.path ? q.mainS : q.s); }
    });
    return t;
  }
  lodIndex(t: number) {
    // A short tail joins the cell before it.
    return clamp(Math.floor(t / LOD_CELL), 0, Math.max(0, Math.round(this.hero!.len / LOD_CELL) - 1));
  }
  lod(t: number): LodCell {
    const i = this.lodIndex(t);
    let c = this.lods.get(i);
    if (!c) { const q = this.sample(this.paths[0]!, this.hero!.s0 + (i + 0.5) * LOD_CELL); this.lods.set(i, (c = new LodCell(q.mainS, this.tier))); }
    return c;
  }

  geo(mainS: number, layer: Layer): Geo {
    // Cheap far-visible layers share one batch for the whole track.
    const i = GLOBAL.has(layer) ? -1 : clamp(Math.floor(mainS / this.chunkLen), 0, this.nChunks - 1);
    let c = this.chunks.get(i); if (!c) this.chunks.set(i, (c = {}));
    return (c[layer] ??= new Geo());
  }
  at(pi: PathInfo, s: number, layer: Layer) { return this.geo(this.sample(pi, s).mainS, layer); }

  path(id?: string | number): PathInfo {
    if (id === undefined || id === 'main') return this.paths[0]!;
    const f = typeof id === 'number' ? this.paths[id] : this.paths.find((p) => p?.p.id === id);
    return f ?? this.paths[0]!;
  }
  wrap(pi: PathInfo, s: number) { const L = pi.p.length; return pi.p.closed ? ((s % L) + L) % L : clamp(s, 0, L); }
  /** Signed delta a->b. */
  delta(pi: PathInfo, a: number, b: number) {
    let d = b - a; const L = pi.p.length;
    if (pi.p.closed) { d = ((d % L) + L) % L; if (d > L / 2) d -= L; }
    return d;
  }
  inSpan(pi: PathInfo, s: number, a: number, b: number) {
    if (b - a >= pi.p.length) return true;
    if (pi.p.closed && (b > pi.p.length || a < 0 || b < a)) return this.wrap(pi, s - a) <= (b < a ? b + pi.p.length - a : b - a);
    return s >= a && s <= b;
  }
  idx(pi: PathInfo, s: number) { return clamp(Math.floor(this.wrap(pi, s) / pi.p.spacing + 1e-6), 0, pi.p.samples.length - 1); }
  sample(pi: PathInfo, s: number) { return pi.p.samples[this.idx(pi, s)]!; }
  style(pi: PathInfo, s: number) { return pi.styles[this.idx(pi, s)]!; }
  next(pi: PathInfo, i: number) { const S = pi.p.samples; return i + 1 < S.length ? S[i + 1] : pi.p.closed ? S[0] : undefined; }
  prev(pi: PathInfo, i: number) { const S = pi.p.samples; return i > 0 ? S[i - 1] : pi.p.closed ? S[S.length - 1] : undefined; }

  loc(pi: PathInfo | TrackPath, l: Loc | undefined): number {
    const p = 'p' in pi ? pi.p : pi;
    if (l === undefined) return 0;
    if (typeof l === 'number') return l;
    if (typeof l === 'string') return p.anchors?.[l] ?? (Number.isFinite(Number(l)) ? Number(l) : 0);
    if (Array.isArray(l)) {
      let best = Infinity, s = 0;
      for (const q of p.samples) { const d = (q.pos.x - l[0]) ** 2 + (q.pos.z - l[1]) ** 2; if (d < best) { best = d; s = q.s; } }
      return s;
    }
    return (l.frac !== undefined ? l.frac * p.length : 0) + (l.at !== undefined ? this.loc(p, l.at) : 0) + (l.plus ?? 0);
  }

  static pt(q: TrackSample, d: number, h = 0): V3 {
    return [q.pos.x - Math.cos(q.heading) * d, q.pos.y + q.crossSlope * d + h, q.pos.z + Math.sin(q.heading) * d];
  }
  static edge(q: TrackSample, side: number) { return q.halfWidth + (side > 0 ? q.shoulderL : q.shoulderR); }
  static outDir(q: TrackSample, side: number): V3 { return [-Math.cos(q.heading) * side, q.crossSlope * side, Math.sin(q.heading) * side]; }

  /** Interpolated cross-section. */
  frameAt(pi: PathInfo, s: number): TrackSample {
    const w = this.wrap(pi, s); const i = this.idx(pi, w);
    const a = pi.p.samples[i]!, b = this.next(pi, i);
    if (!b) return a;
    const t = clamp((w - a.s) / pi.p.spacing, 0, 1);
    let dh = b.heading - a.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    return {
      ...a, s: w, heading: a.heading + dh * t, halfWidth: lerp(a.halfWidth, b.halfWidth, t), crossSlope: lerp(a.crossSlope, b.crossSlope, t),
      shoulderL: lerp(a.shoulderL, b.shoulderL, t), shoulderR: lerp(a.shoulderR, b.shoulderR, t), curvature: lerp(a.curvature, b.curvature, t),
      pos: { x: lerp(a.pos.x, b.pos.x, t), y: lerp(a.pos.y, b.pos.y, t), z: lerp(a.pos.z, b.pos.z, t) },
    };
  }
  pt(pi: PathInfo, s: number, d: number, h = 0): V3 { return Ctx.pt(this.frameAt(pi, s), d, h); }
  /** Frame on the track with -z facing the direction of travel. */
  frame(pi: PathInfo, s: number, d = 0, turn = 0, h = 0): Frame { const q = this.frameAt(pi, s); return Frame.at(Ctx.pt(q, d, h), q.heading + turn); }
  /** Frame outside the corridor edge whose -z faces the road. */
  outside(pi: PathInfo, s: number, side: number, setback: number): Frame {
    const q = this.frameAt(pi, s);
    const p = Ctx.pt(q, side * (Ctx.edge(q, side) + setback));
    return Frame.at([p[0], this.ground(p[0], p[2], p[1], q.kind), p[2]], q.heading - side * Math.PI / 2);
  }
  ground(x: number, z: number, ref: number, kind: TrackKind = 'road') {
    if (!this.opts.groundHeight) return ref;
    const g = this.opts.groundHeight(x, z);
    return kind === 'road' && !this.opts.supportRaisedRoads && Math.abs(g - ref) > 3 ? ref : g;
  }
  wet(x: number, z: number) { return this.opts.site?.waterAt?.(x, z) ?? null; }
  /** Height supports should reach down to. */
  base(x: number, z: number, y: number, kind: TrackKind) {
    const w = this.wet(x, z);
    if (w !== null) return Math.min(y, w - 1);
    if (this.opts.groundHeight) return Math.min(y, this.opts.groundHeight(x, z));
    return kind === 'bridge' ? y - 10 : y - 1.5;
  }

  // ---------- spatial ----------
  near(x: number, z: number, r: number, fn: (q: TrackSample) => boolean | void) {
    const n = Math.ceil(r / 32);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const l = this.grid.get(this.key(x + i * 32, z + j * 32));
      if (l) for (const q of l) if (fn(q)) return true;
    }
    return false;
  }
  /** Is point inside the corridor of a sample? */
  static inside(q: TrackSample, sp: number, x: number, y: number, z: number, margin = 0, dy = 4, shoulders = true) {
    if (Math.abs(q.pos.y - y) > dy) return false;
    const dx = x - q.pos.x, dz = z - q.pos.z, c = Math.cos(q.heading), s = Math.sin(q.heading);
    const f = -s * dx - c * dz;
    if (Math.abs(f) > sp * 1.01) return false;
    const d = -c * dx + s * dz;
    return Math.abs(d) < (shoulders ? Ctx.edge(q, d) : q.halfWidth) + margin;
  }
  /** True when (x,y,z) lies on another part of the track. */
  onTrack(x: number, y: number, z: number, margin: number, own?: TrackSample, dy = 6, air = false) {
    return this.near(x, z, margin + 30, (q) => {
      if (!q.solid && !air) return false;
      if (own && q.path === own.path) { const pi = this.paths[q.path]!; if (Math.abs(this.delta(pi, own.s, q.s)) < 60) return false; }
      return Ctx.inside(q, this.paths[q.path]!.p.spacing, x, y, z, margin, dy);
    });
  }
  /** Any drivable deck below this point. */
  covered(x: number, y: number, z: number) {
    return this.near(x, z, 30, (q) => q.solid && q.pos.y < y - 3 && Ctx.inside(q, this.paths[q.path]!.p.spacing, x, q.pos.y, z, 1.5));
  }
  /** Room for a post attached to the corridor edge: over water is fine, inside a building is not. */
  clear(p: V3, r: number, own?: TrackSample) {
    if (this.opts.canPlace && !this.opts.canPlace(p[0], p[2], r)) return false;
    if (this.opts.site?.inBuilding?.(p[0], p[2], r)) return false;
    return !this.onTrack(p[0], p[1], p[2], r, own, 5);
  }
  free(x: number, y: number, z: number, r: number, own?: TrackSample) {
    if (this.opts.canPlace && !this.opts.canPlace(x, z, r)) return false;
    if (this.opts.site?.blocked?.(x, z, r)) return false;
    for (const e of this.meta.exclude ?? []) if (Math.hypot(e[0] - x, e[1] - z) < e[2] + r) return false;
    for (const t of this.taken) if (Math.hypot(t.x - x, t.z - z) < t.r + r) return false;
    return !this.onTrack(x, y, z, r, own, 10, true);
  }
  take(x: number, z: number, r: number) { this.taken.push({ x, z, r }); }
  mark(p: V3, r: number, kind: string) { this.marks.push({ x: p[0], z: p[2], r, kind }); this.edgeCover.posts!.push({ x: p[0], y: p[1], z: p[2], r }); }
  busy(pi: PathInfo, side: 1 | -1, a: number, b: number) {
    return pi.occ[side].some(([c, d]) => { const m = (c + d) / 2; return Math.abs(this.delta(pi, m, (a + b) / 2)) < (d - c + b - a) / 2; });
  }
  claim(pi: PathInfo, side: 1 | -1, a: number, b: number) { pi.occ[side].push([a, b]); }

  /** Record one row and populate it. */
  addRow(area: SpectatorArea, row: SpectatorRow, fill = 0.85) {
    area.rows.push(row);
    const dens = Math.min(1.2, this.opts.crowdDensity ?? 0.85);
    const [a, b] = [row.points[0]!, row.points[row.points.length - 1]!];
    for (let i = 0; i < row.count; i++) {
      const clump = 0.55 + 0.45 * Math.sin(i * 0.45 + a.x * 0.7 + a.z);
      const keep = this.rand() < fill * dens * (row.pose === 'stand' ? clump * 1.5 : 1), j = this.rand(), seated = row.pose === 'sit' && this.rand() < 0.75;
      if (!keep) continue;
      const t = (i + 0.5 + (j - 0.5) * 0.5) / row.count, jit = row.pose === 'stand' ? (this.rand() - 0.5) * 0.7 : 0;
      this.crowd.push({ x: lerp(a.x, b.x, t) + Math.sin(row.heading) * jit, y: lerp(a.y, b.y, t) - (seated ? 0.45 : 0), z: lerp(a.z, b.z, t) + Math.cos(row.heading) * jit, yaw: row.heading + (j - 0.5) * (seated ? 0.5 : 1.0), seated, row });
    }
  }
  area(kind: SpectatorArea['kind'], path: string, s0: number, s1: number, side: 1 | -1, footprint: V3[], covered = false): SpectatorArea {
    const a: SpectatorArea = { id: `trackside-${kind}-${this.spectators.length}`, kind, path, s0, s1, side, covered, footprint: footprint.map((p) => [p[0], p[2]]), rows: [] };
    this.spectators.push(a); return a;
  }

  /** True on a detailed route of a theme other than the night circuit. */
  get local() { return !!this.hero?.local; }
  /** Record a visible fitting for the bake. */
  fixture(p: V3, to: V3, lux: number, r: number, cone = 1.3, c = this.theme.light) { if (this.local) this.fixtures.push({ p, to, lux: lux * this.lightGain, r, cone, c }); }

  /** Fill source for baked light. */
  lamp(p: V3, r: number, k: number, real?: TracksideLight['preset'], color = this.theme.light) {
    k *= this.lightGain;
    this.lamps.push({ p, r, k });
    if (real) this.lights.push({ position: { x: p[0], y: p[1], z: p[2] }, color, intensity: (real === 'flood' ? 900 : real === 'street' ? 260 : 80) * k, range: r, preset: real, mode: real === 'interior' || real === 'fx' ? 'always' : 'night' });
  }

  /** Real spot from `from` that puts about `lux` irradiance on level ground at `to`. */
  spot(from: V3, to: V3, lux: number, range: number, cone: number, hidden = false, color = this.theme.light) {
    lux *= this.lightGain;
    if (range > 30) this.pools.push({ p: to, r: 13, k: 1 });
    const d: V3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], d2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, dist = Math.sqrt(d2);
    // Mirrors the renderer's spot falloff: 1 / (d2 + 0.0081 r2) inside a range window.
    const r2 = range * range, w = (1 - (d2 / r2) ** 2) ** 2, ndl = Math.max(0.35, -d[1] / dist);
    this.lights.push({
      position: { x: from[0], y: from[1], z: from[2] }, color, intensity: (lux * (d2 + 0.0081 * r2)) / (w * ndl), range,
      // The 'window' profile draws no glare sprite, so a source without a fitting stays unseen.
      preset: hidden ? 'window' : 'flood', mode: 'night', direction: { x: d[0] / dist, y: d[1] / dist, z: d[2] / dist }, cone,
    });
  }

  // ---------- analysis ----------
  private analyse(p: TrackPath): PathInfo {
    const n = p.samples.length;
    const pi: PathInfo = { p, styles: [], line: new Float32Array(n), rubber: new Float32Array(n), kerbL: new Uint8Array(n), kerbR: new Uint8Array(n), impactL: new Uint8Array(n), impactR: new Uint8Array(n), corners: [], occ: { 1: [], [-1]: [] }, raised: new Uint8Array(n), deck: new Float32Array(n).fill(NaN), openL: new Uint8Array(n), openR: new Uint8Array(n) };
    const mine = (id?: string) => id === '*' || (id ? id === p.id || (id === 'main' && p.index === 0) : p.index === 0);
    const spans = (this.meta.spans ?? []).filter((x) => mine(x.path)).map((x) => ({ ...x, a: this.loc(p, x.from), b: this.loc(p, x.to) }));
    const sups = (this.meta.suppress ?? []).filter((x) => mine(x.path)).map((x) => ({ ...x, a: this.loc(p, x.from), b: this.loc(p, x.to) }));
    const cache = new Map<string, Style>();
    const parsed = new Map<string, StyleHints>();
    for (const q of p.samples) {
      const key = q.style ?? '';
      let h = parsed.get(key); if (!h) parsed.set(key, (h = parseStyle(key, this.meta.styles)));
      const act = spans.map((x, i) => (this.inSpan(pi, q.s, x.a, x.b) ? i : -1)).filter((i) => i >= 0);
      const sup = sups.map((x, i) => (this.inSpan(pi, q.s, x.a, x.b) ? i : -1)).filter((i) => i >= 0);
      const ck = `${q.kind}|${q.surface}|${q.shoulderSurface}|${key}|${act}|${sup}`;
      let st = cache.get(ck);
      if (!st) {
        const m: StyleHints = { ...h, suppress: [...(h.suppress ?? [])] };
        const offL = new Set<DressingLayer>(), offR = new Set<DressingLayer>();
        for (const i of act) {
          const { side, suppress, ...rest } = spans[i]!;
          if (side) { if (rest.barrier) m[side === 'left' ? 'barrierLeft' : 'barrierRight'] = rest.barrier; suppress?.forEach((l) => (side === 'left' ? offL : offR).add(l)); }
          else { Object.assign(m, rest); if (suppress) m.suppress!.push(...suppress); }
        }
        h.suppressLeft?.forEach((l) => offL.add(l)); h.suppressRight?.forEach((l) => offR.add(l));
        m.suppressLeft?.forEach((l) => offL.add(l)); m.suppressRight?.forEach((l) => offR.add(l));
        for (const i of sup) {
          const x = sups[i]!; const ls = x.layers ?? ['all'];
          if (x.side) ls.forEach((l) => (x.side === 'left' ? offL : offR).add(l)); else m.suppress!.push(...ls);
        }
        cache.set(ck, (st = this.resolve(q, m, offL, offR)));
        this.keys.set(st, ck);
      }
      pi.styles.push(st);
    }
    const gh = this.opts.groundHeight, site = this.opts.site;
    if (gh) p.samples.forEach((q, i) => {
      const st = pi.styles[i]!;
      if (!q.solid || q.kind !== 'road') return;
      const wet = this.wet(q.pos.x, q.pos.z) !== null;
      const lift = q.pos.y - gh(q.pos.x, q.pos.z) + Math.abs(q.crossSlope) * q.halfWidth * 0.5;
      if (!this.opts.supportRaisedRoads && site?.onCityDeck?.(q.pos.x, q.pos.z) && (lift > 0.4 || wet)) { pi.raised[i] = 2; return; }
      if (this.opts.supportRaisedRoads === false) return;
      if (lift < (this.opts.supportRaisedRoads ? 0.25 : 0.45) && !wet) return;
      if (lift > 1.6 || wet) pi.raised[i] = 1;
      if (st.explicit || st.surface === 'markings') return;
      const kind: StructureStyle = wet || lift > 3 ? (st.theme.bridgeStructure === 'trestle' ? 'trestle' : this.opts.supportRaisedRoads ? 'concrete' : 'steel') : 'embankment';
      const ck = `${kind}|${this.keys.get(st) ?? ''}`;
      let r = cache.get(ck); if (!r) cache.set(ck, (r = { ...st, structure: kind }));
      pi.styles[i] = r;
    });
    if (this.opts.cutGround && site) this.findDecks(pi);
    if (p.branch) for (const end of [false, true]) {
      // Near a junction a paved branch shares its parent's surface.
      const par = this.paths[end ? p.branch.toParent ?? p.branch.parent : p.branch.parent]; if (!par) continue;
      const ps = par.styles[this.idx(par, end ? p.branch.mergeS : p.branch.splitS)]!;
      if (!HARD.has(ps.surface)) continue;
      const twins = new Map<Style, Style>();
      for (let k = 0; k * p.spacing < 45 && k < n; k++) {
        const i = end ? n - 1 - k : k, st = pi.styles[i]!;
        if (!HARD.has(st.surface) || st.surface === ps.surface) continue;
        let tw = twins.get(st); if (!tw) twins.set(st, (tw = { ...st, surface: ps.surface }));
        pi.styles[i] = tw;
      }
    }
    // corners
    const given = (this.track.corners ?? []).filter((c) => c.path === p.index);
    pi.corners = given.length ? given : detectCorners(p);
    const rl = (this.track.lines ?? []).filter((l) => l.path === p.index && l.offsets?.length >= n);
    const rlMain = rl.find((l) => l.style === 'fast') ?? rl[0];
    const W = Math.max(1, Math.round(25 / p.spacing));
    for (let i = 0; i < n; i++) {
      const q = p.samples[i]!;
      let c = 0;
      for (let k = -W; k <= W; k += 2) { const j = p.closed ? (i + k + n) % n : clamp(i + k, 0, n - 1); c += p.samples[j]!.curvature; }
      c /= W;
      pi.rubber[i] = clamp(0.25 + Math.abs(q.curvature) * 45, 0, 1);
      pi.line[i] = rlMain ? rlMain.offsets[i]! : clamp(c * 160, -0.65, 0.65) * q.halfWidth;
    }
    const mark = (arr: Uint8Array, a: number, b: number) => {
      for (let s = a; s <= b; s += p.spacing * 0.5) { if (!p.closed && (s < 0 || s > p.length)) continue; arr[this.idx(pi, s)] = 1; }
    };
    for (const c of pi.corners) {
      if (c.turnDeg < 25 || c.radius > 160) continue;
      const L = c.length || c.s1 - c.s0;
      const inn = c.dir > 0 ? pi.kerbL : pi.kerbR, out = c.dir > 0 ? pi.kerbR : pi.kerbL, imp = c.dir > 0 ? pi.impactR : pi.impactL;
      mark(inn, c.apex - Math.max(10, L * 0.4), c.apex + Math.max(10, L * 0.35));
      mark(out, c.apex + L * 0.05, c.s1 + Math.min(25, L * 0.5));
      // Braking rubber.
      for (let s = c.s0 - 50; s < c.s0; s += p.spacing) if (p.closed || s >= 0) { const i = this.idx(pi, s); pi.rubber[i] = Math.max(pi.rubber[i]!, 0.3 + 0.6 * (1 - (c.s0 - s) / 50)); }
      if (c.turnDeg > 50 && c.radius < 70) mark(imp, c.s0 - 6, c.apex + L * 0.3);
    }
    return pi;
  }

  /** Mark samples carried by a city bridge so its structure is kept. */
  private findDecks(pi: PathInfo) {
    const site = this.opts.site!, S = pi.p.samples, n = S.length, gh = this.opts.groundHeight;
    const raw = new Float32Array(n).fill(NaN);
    S.forEach((q, i) => {
      if (!q.solid || q.kind !== 'road') return;
      if (site.deckAt) {
        for (const f of [0, 0.8, -0.8, 0.4, -0.4]) {
          const p = Ctx.pt(q, f * q.halfWidth), y = site.deckAt(p[0], p[2], p[1]);
          if (y !== null) { raw[i] = y; break; }
        }
      } else if (site.onCityDeck?.(q.pos.x, q.pos.z)) {
        // Without deck heights, trust mapped bridges wherever the road leaves the ground.
        const g = gh ? gh(q.pos.x, q.pos.z) : q.pos.y;
        if (this.wet(q.pos.x, q.pos.z) !== null || q.pos.y - g > 0.4) raw[i] = q.pos.y;
      }
    });
    // Bridge short gaps and reach a little past each end so abutments survive.
    const pad = Math.ceil(6 / pi.p.spacing);
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(raw[i]!)) continue;
      for (let j = -pad; j <= pad; j++) {
        const m = pi.p.closed ? (i + j + n) % n : i + j;
        if (m < 0 || m >= n || S[m]!.kind !== 'road' || !S[m]!.solid) continue;
        pi.deck[m] = Number.isNaN(raw[m]!) ? S[m]!.pos.y - (S[i]!.pos.y - raw[i]!) : raw[m]!;
      }
    }
    for (let i = 0; i < n; i++) if (!Number.isNaN(pi.deck[i]!)) pi.raised[i] = 2;
  }

  private resolve(q: TrackSample, h: StyleHints, offL: Set<DressingLayer>, offR: Set<DressingLayer>): Style {
    let th = (h.theme && h.theme !== this.theme.id && THEMES[h.theme]) || this.theme;
    if (th !== this.theme && this.theme.surfaces) { let o = this.others.get(th); if (!o) this.others.set(th, (o = { ...th, surfaces: this.theme.surfaces })); th = o; }
    let surface = defaultSurface(th, q.kind);
    if (surface !== 'none') {
      // Where city roads are drawn, only paint over them, unless this track cuts the ground away.
      const paintOnly = q.kind === 'road' && this.opts.roadOverlay === 'markings' && !this.track.clearance?.intents?.road?.cutGround;
      surface = h.surface ?? OFFROAD[q.surface] ?? h.defaultSurface ?? (paintOnly ? 'markings' : surface);
    }
    const off = new Set(h.suppress ?? []);
    const b = h.barrier ?? defaultBarrier(th, q.kind);
    const picky = (own?: BarrierStyle) => !!th.openSides && b === 'fence' && !h.barrier && !own;
    const ss = q.shoulderSurface ?? '';
    // The compiler defaults shoulders to grass; on roads let the theme restyle that default.
    const shoulder = h.shoulder ?? (ss && ss !== 'grass' ? OFFROAD[ss] : undefined) ?? (q.kind === 'road' ? th.shoulder : 'runoff');
    return {
      theme: th, surface, shoulder, bL: h.barrierLeft ?? b, bR: h.barrierRight ?? b,
      impact: h.impact ?? (h.barrier && !['fence', 'wall', 'hoarding', 'foam', 'tyre'].includes(h.barrier) ? h.barrier : th.impact),
      structure: h.structure ?? (q.kind === 'bridge' ? th.bridgeStructure : q.kind === 'deck' ? th.structure : 'none'),
      lights: h.lights ?? (q.solid || q.kind === 'rail' ? th.lights : 'none'),
      kerbs: h.kerbs ?? (surface === 'timber' || q.halfWidth < 4 ? 'none' : th.kerbs),
      picky: [picky(h.barrierLeft), picky(h.barrierRight)],
      spacing: h.lightSpacing, gain: h.lightGain, lift: h.lift, cut: h.cutGround, hidePaint: h.hidePaint,
      water: h.water ?? th.water, explicit: !!h.structure, density: (h.density ?? 1) * (q.path === 0 ? 1 : 0.3), off, offL, offR,
    };
  }
}

export function on(st: Style, l: DressingLayer, side = 0) {
  if (st.off.has(l) || st.off.has('all')) return false;
  if (side) { const o = side > 0 ? st.offL : st.offR; if (o.has(l) || o.has('all')) return false; }
  return true;
}

export function detectCorners(p: TrackPath): Corner[] {
  const out: Corner[] = [];
  const S = p.samples, n = S.length, th = 1 / 130;
  let start = -1, dir = 0;
  const close = (i: number) => {
    if (start < 0) return;
    let turn = 0, peak = 0, apex = start;
    for (let k = start; k < i; k++) { const c = Math.abs(S[k]!.curvature); turn += c * p.spacing; if (c > peak) { peak = c; apex = k; } }
    const L = (i - start) * p.spacing, deg = (turn * 180) / Math.PI;
    if (deg > 20) out.push({ id: `c${out.length}`, path: p.index, s0: S[start]!.s, s1: Math.min(p.length, S[start]!.s + L), apex: S[start]!.s + L * 0.5 || S[apex]!.s, dir: dir as 1 | -1, turnDeg: deg, radius: 1 / peak, length: L, driftLevel: deg > 140 ? 3 : deg > 90 ? 2 : deg > 50 ? 1 : 0 });
    start = -1;
  };
  for (let i = 0; i < n; i++) {
    const c = S[i]!.curvature; const d = Math.abs(c) > th ? Math.sign(c) : 0;
    if (start >= 0 && d !== dir) close(i);
    if (start < 0 && d) { start = i; dir = d; }
  }
  close(n);
  return out;
}
