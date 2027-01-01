// Bridge between the track engine and the shared contracts in src/sim/trackTypes.ts.
import type { MaskDef } from '../../core/masks';
import { createFallbackTrack } from '../fallback/track';
import type * as C from '../trackTypes';
import type { SurfaceType } from '../types';
import { clearanceMask, targetsFor } from './clearance';
import type { CompileOptions } from './compile';
import { asTrackSpec, type TrackSpec, type TrackSurface, type XZ } from './def';
import { surfaceFactor } from './layout';
import { hashString, headingOf, PAD_MULT, pointInPoly } from './math';
import type { DeckHeightFn } from './terrain';
import { pathPolyline } from './minimap';
import { makeFrame } from './surface';
import { compileTrack, makeLoc, makeSurfaceHit, type Contact, type GroundOpts, type RailLoc, type Track } from './track';
import type * as T from './types';

/** Nominal flight through a glide zone. `y0` is the height at shape.sStart; `slope` is dy per metre of main-route s. */
export interface GlideFlight {
  y0: number; slope: number; halfWidth: number;
  /** Metres of landing zone after shape.sEnd. */
  landing: number; above: number; below: number;
  updrafts: { x: number; z: number; radius: number; lift: number; bottom: number; top: number }[];
}
declare module '../trackTypes' {
  interface GlideZoneDef { flight?: GlideFlight }
  /** Set when a branch crosses the start line of a loop; its sEnd then exceeds the track length. */
  interface ShortcutDef { wraps?: boolean }
}

// ------------------------------------------------------------ terrain

type TerrainFn = (x: number, z: number) => number;
export interface HostTerrain { ground?: TerrainFn | null; water?: number; deck?: DeckHeightFn; overWater?: (x: number, z: number) => boolean; buildingAt?: CompileOptions['buildingAt']; colliderAt?: CompileOptions['colliderAt'] }
/** Compile options for a spec in the installed host world, as defineTrack uses them. */
export function hostCompileOptions(spec: TrackSpec): CompileOptions {
  if (spec.inCity === false) return {};
  const h = terrainSource();
  return { groundHeight: h.ground ?? undefined, waterLevel: h.water, deckHeight: h.deck, overWater: h.overWater, buildingAt: h.buildingAt, colliderAt: h.colliderAt };
}
let terrainSource: () => HostTerrain = () => ({});
/** Install the host terrain lookup. src/tracks/tracks.world.ts binds it to `world.terrain`. */
export function setTerrainSource(fn: () => HostTerrain) {
  terrainSource = fn;
}

// ------------------------------------------------------------ defineTrack

export interface DefineTrackOptions extends CompileOptions {
  /** Extra or replacement fields on the core TrackDef. */
  core?: Partial<C.TrackDef>;
}

interface Entry { spec: TrackSpec; opts: DefineTrackOptions; track?: Track; ground?: TerrainFn | null; deck?: DeckHeightFn; overWater?: unknown; buildingAt?: unknown; colliderAt?: unknown; water?: number; core?: Partial<C.TrackDef>; maps?: Maps }
const entries = new WeakMap<object, Entry>();
const bySpec = new WeakMap<object, Entry>();

function entryFor(def: C.TrackDef): Entry | undefined {
  const e = entries.get(def);
  if (e) return e;
  const spec = def.params?.spec as TrackSpec | undefined;
  if (!spec) return undefined;
  let x = bySpec.get(spec);
  if (!x) bySpec.set(spec, (x = { spec, opts: {} }));
  entries.set(def, x);
  return x;
}

function compiled(e: Entry): Track {
  const src: HostTerrain = e.spec.inCity === false ? {} : terrainSource();
  const ground = e.opts.groundHeight ?? src.ground ?? null;
  const water = e.opts.waterLevel ?? src.water;
  if (!e.track || e.ground !== ground || e.water !== water || e.deck !== src.deck || e.overWater !== src.overWater || e.buildingAt !== src.buildingAt || e.colliderAt !== src.colliderAt) {
    e.colliderAt = src.colliderAt;
    e.buildingAt = src.buildingAt; e.deck = src.deck; e.overWater = src.overWater;
    const { core: _c, ...o } = e.opts;
    e.track = compileTrack(e.spec, { ...o, groundHeight: ground ?? undefined, waterLevel: water, deckHeight: o.deckHeight ?? src.deck, overWater: o.overWater ?? src.overWater, buildingAt: o.buildingAt ?? src.buildingAt, colliderAt: o.colliderAt ?? src.colliderAt });
    e.ground = ground;
    e.water = water;
    e.core = toCore(e.track);
    e.maps = mapsFor(e.track, e.core);
  }
  return e.track;
}

const LAZY = ['shortcuts', 'racingLines', 'spawn', 'checkpoints', 'sectors', 'boostPads', 'ramps', 'hazards', 'rails', 'wallRides', 'glideZones', 'water', 'pickups', 'killY', 'masks', 'exclusions'] as const;

const ORDER: Record<string, number> = { 'marina-night': 1, 'supertree-loop': 2, 'river-run': 3, 'chinatown-sprint': 4, 'skyline-glide': 5 };

/**
 * Turn an authored TrackSpec (usually `import spec from './track.json'`) into a core TrackDef.
 * Heavy fields compile on first access, so listing tracks stays cheap.
 */
export function defineTrack(input: TrackSpec | object, opts: DefineTrackOptions = {}): C.TrackDef {
  const spec = asTrackSpec(input);
  const closed = spec.closed !== false;
  const e: Entry = { spec, opts };
  bySpec.set(spec, e);
  const get = () => { compiled(e); return e.core!; };
  const main = { id: 'main' } as C.RouteDef;
  lazy(main, 'points', () => get().main!.points);
  const def: C.TrackDef = {
    id: spec.id, name: spec.name, description: spec.description ?? spec.tagline ?? '',
    layout: closed ? 'circuit' : 'sprint', laps: closed ? (spec.laps ?? 3) : 1,
    version: `${spec.version ?? 1}-${hashString(JSON.stringify(spec)).toString(16)}`,
    main, env: { timeOfDay: spec.timeOfDay ?? 15, weather: spec.weather ?? 'clear' },
    inCity: spec.inCity ?? true, music: spec.music, cup: spec.cup,
    params: { spec, identityId: spec.identityId ?? spec.id, area: spec.area ?? '', tagline: spec.tagline ?? '', order: spec.order ?? ORDER[spec.id] ?? 100, preview: spec.preview, hidden: spec.hidden ?? false, cup: spec.cup, accent: spec.accent ?? '#ff7a1a', difficulty: spec.difficulty ?? 2 },
  };
  lazy(def.params!, 'track', () => compiled(e).data, false);
  lazy(def.params!, 'startS', () => compiled(e).data.startS);
  lazy(def.params!, 'finishS', () => compiled(e).data.finishS);
  for (const k of LAZY) lazy(def, k, () => get()[k]);
  if (opts.core) for (const [k, v] of Object.entries(opts.core)) Object.defineProperty(def, k, { value: v, enumerable: true, writable: true, configurable: true });
  entries.set(def, e);
  return def;
}
function lazy(o: object, k: string, f: () => unknown, enumerable = true) {
  Object.defineProperty(o, k, { get: f, set(v) { Object.defineProperty(o, k, { value: v, enumerable, writable: true, configurable: true }); }, enumerable, configurable: true });
}

/** The authored spec behind a core TrackDef, if it came from defineTrack. */
export const specOf = (def: C.TrackDef): TrackSpec | undefined => entryFor(def)?.spec;
/** Compiled track behind a core TrackDef or a runtime, compiling if needed. */
export function trackOf(x: C.TrackDef | C.TrackRuntime): Track | undefined {
  if ('groundAt' in x) return (x as SpecRuntime).track ?? trackOf(x.def);
  const e = entryFor(x);
  return e ? compiled(e) : undefined;
}

// ------------------------------------------------------------ conversion

function coreSurface(s: TrackSurface, kind: string): SurfaceType {
  switch (s) {
    case 'road': return kind === 'deck' || kind === 'bridge' ? 'concrete' : 'asphalt';
    case 'boostPad': return 'boost';
    case 'glidePad': return 'glide';
    default: return s;
  }
}
const offroadOf = (s: TrackSurface) => Math.round((1 - (s === 'kerb' ? 1 : surfaceFactor(s))) * 200) / 100;
/** Core boost power: 1 is a standard pad boost (1.25x). */
export const powerFor = (mult: number, base = PAD_MULT - 1) => (mult > 1 ? (mult - 1) / base : 1);
const r2 = (v: number) => Math.round(v * 100) / 100;
const rv = (p: T.Vec3): T.Vec3 => ({ x: r2(p.x), y: r2(p.y), z: r2(p.z) });
export const corePose = (p: T.Pose): C.Pose => ({ pos: { x: p.x, y: p.y, z: p.z }, heading: p.heading });
const circle = (x: number, z: number, r: number): XZ[] => Array.from({ length: 16 }, (_, i) => [r2(x + r * Math.cos(i / 8 * Math.PI)), r2(z + r * Math.sin(i / 8 * Math.PI))]);

/** Core zone on a route. sStart/sEnd are main-route distances on every route. */
function shape(t: Track, path: number, s0: number, s1: number, off?: number, w?: number): C.ZoneShape {
  const a = raw(t, path, s0), b = raw(t, path, s1);
  const z: C.ZoneShape = { route: t.data.paths[path].id, sStart: r2(a), sEnd: r2(b) };
  if (off !== undefined && w !== undefined) { z.lateralMin = r2(off - w / 2); z.lateralMax = r2(off + w / 2); }
  return z;
}
const raw = (t: Track, path: number, s: number) => t.strips[path].index === 0 ? s : t.strips[path].mainAt(s);

function routePoints(p: T.TrackPath): C.RoutePoint[] {
  const out: C.RoutePoint[] = [];
  const n = p.samples.length, step = Math.max(1, Math.round(8 / p.spacing));
  for (let i = 0; i < n; i++) {
    const m = p.samples[i], prev = p.samples[i - 1];
    const change = prev && (prev.kind !== m.kind || prev.surface !== m.surface);
    if (i % step && !change && (p.closed || i !== n - 1)) continue;
    out.push({ ...rv(m.pos), width: r2(m.halfWidth * 2), bank: Math.round(m.bank * 1000) / 1000, surface: coreSurface(m.surface, m.kind), walls: m.wallL ? (m.wallR ? 'both' : 'left') : m.wallR ? 'right' : 'none', shoulder: r2(Math.max(m.shoulderL, m.shoulderR)), gap: !m.solid, tags: [m.kind] });
  }
  return out;
}

/** Core masks for a track, as simplified corridors. */
export function coreMasks(t: Track): MaskDef[] {
  const mask = clearanceMask(t), out: MaskDef[] = [];
  const ch = mask.chunks, cl = t.data.clearance;
  const keeps = cl.overrides.filter((o) => o.action === 'keep' && (o.circle || o.polygon));
  const keepAt = (c: (typeof ch)[number]) => keeps.filter((o) => {
    for (let i = c.a; i <= c.b; i += 2) {
      const j = c.st.ix(i), x = c.st.x[j], z = c.st.z[j], r = c.half + cl.barrierMargin;
      if (o.circle && Math.hypot(o.circle.x - x, o.circle.z - z) < o.circle.r + r) return true;
      if (o.polygon && (pointInPoly(x, z, o.polygon) || o.polygon.some(([px, pz]) => Math.hypot(px - x, pz - z) < r))) return true;
    }
    return false;
  });
  const kept = ch.map((c) => (keeps.length ? keepAt(c) : []));
  for (let k = 0; k < ch.length; ) {
    const c = ch[k];
    let e = k, y0 = c.y0, y1 = c.y1, half = c.half;
    while (e + 1 < ch.length && e - k < 5) {
      const n = ch[e + 1];
      if (n.st !== c.st || n.kind !== c.kind || Math.abs(n.half - c.half) > 2 || Math.abs(n.y1 - c.y1) > 4 || kept[e + 1].join() !== kept[k].join()) break;
      e++; y0 = Math.min(y0, n.y0); y1 = Math.max(y1, n.y1); half = Math.max(half, n.half);
    }
    const p = t.data.paths[c.st.index];
    const path = pathPolyline(p, c.a, ch[e].b, 1).map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10] as XZ);
    const w = Math.round((half + (c.air || c.inner ? 0 : cl.barrierMargin)) * 10) / 10;
    const zone = c.air ? 'air' : c.inner ? 'interior' : 'drive';
    let targets = targetsFor(zone, c.intents, c.kind);
    for (const o of kept[k]) targets = o.layers?.length ? targets.filter((x) => !o.layers!.includes(x)) : [];
    const flags: string[] = [`zone:${zone}`, `kind:${c.kind}`];
    if (!c.intents.raceOnly) flags.push('permanent');
    // Roads treat 'cut' and 'flatten' flags as removal, so they only ride on the masks that mean it.
    const span = { minY: Math.floor(y0), maxY: Math.ceil(y1) };
    const cut = !c.air && !c.inner && targets.includes('ground');
    // Buildings read a y-limited mask as a cut, so opting in emits a separate hide mask over the footprint only.
    const hide = !c.inner && targets.includes('buildings');
    const rest = targets.filter((x) => !(cut && x === 'ground') && !(hide && x === 'buildings'));
    const rf = [...flags];
    if (rest.includes('props')) rf.push('clearProps');
    if (rest.includes('medians')) rf.push('flatten');
    if (rest.length) out.push({ corridor: { path, halfWidth: w }, ...span, appliesTo: rest, flags: rf });
    if (cut) out.push({ corridor: { path, halfWidth: Math.round(half * 10) / 10 }, ...span, appliesTo: ['ground'], flags: [...flags, 'cut'] });
    if (hide) out.push({ corridor: { path, halfWidth: Math.round(half * 10) / 10 }, appliesTo: ['buildings'], flags: [...flags, 'hide'] });
    if (c.inner) out.push({ corridor: { path, halfWidth: w }, ...span, appliesTo: ['building-cut'], flags: [...flags, 'passage'] });
    k = e + 1;
  }
  for (const it of Object.values(cl.intents)) if (it.replaceIds.length) out.push({ replaces: it.replaceIds, appliesTo: ['buildings', 'props', 'vegetation'] });
  for (const o of cl.overrides) {
    if (o.action !== 'suppress') continue;
    const m: MaskDef = { appliesTo: o.layers?.length ? o.layers : ['buildings', 'props', 'vegetation'], minY: o.yMin, maxY: o.yMax };
    if (o.ids?.length) m.replaces = o.ids;
    if (o.polygon) m.ring = o.polygon;
    else if (o.circle) m.ring = circle(o.circle.x, o.circle.z, o.circle.r);
    out.push(m);
  }
  // Masks have no keep field, so each id-based keep rides as flags on one host mask.
  let host = 0;
  for (const o of cl.overrides) {
    if (o.action !== 'keep' || !o.ids?.length) continue;
    const flags = ['keep', ...o.ids.map((id) => `keep:${id}`), ...(o.layers ?? []).map((l) => `layer:${l}`)];
    while (host < out.length && !out[host].corridor) host++;
    if (host < out.length) { out[host] = { ...out[host], flags: [...(out[host].flags ?? []), ...flags] }; host++; }
    else out.push({ appliesTo: [], flags });
  }
  return out;
}

/** Ids a `def.masks` list asks to keep, optionally for one layer. */
export function keptIds(masks: readonly MaskDef[] | undefined, layer?: string): Set<string> {
  const ids = new Set<string>();
  for (const m of masks ?? []) {
    const f = m.flags ?? [];
    if (!f.includes('keep')) continue;
    if (layer && f.some((x) => x.startsWith('layer:')) && !f.includes(`layer:${layer}`)) continue;
    for (const x of f) if (x.startsWith('keep:')) ids.add(x.slice(5));
  }
  return ids;
}

function flightOf(t: Track, g: T.Glide, z: C.ZoneShape): GlideFlight {
  // Express the line in main-route metres measured from sStart.
  const k = g.path ? ((z.sEnd! - z.sStart!) / (g.s1 - g.s0 + 6) || 1) : 1;
  return {
    y0: g.flightY + (g.flightSlope * (z.sStart! - raw(t, g.path, g.s0))) / k, slope: g.flightSlope / k, halfWidth: g.halfWidth,
    landing: r2((g.landing1 - g.s1) * k), above: g.above, below: g.below,
    updrafts: g.updrafts.map((u) => ({ x: u.x, z: u.z, radius: u.radius, lift: u.lift, bottom: u.bottom, top: u.top })),
  };
}

/** Populate the derived fields of a core TrackDef. */
export function toCore(t: Track): Partial<C.TrackDef> {
  const d = t.data;
  const rid = (i: number) => d.paths[i].id;
  return {
    main: { id: 'main', points: routePoints(d.paths[0]) },
    shortcuts: d.paths.slice(1).map((p) => {
      const b = p.branch!;
      return { id: p.id, points: routePoints(p), sStart: r2(b.mainSplitS), sEnd: r2(b.mainMergeS), requires: b.needsBoost ? 'boost' : b.traversal === 'glide' ? 'glide' : b.traversal === 'rail' ? 'rail' : b.kind === 'skill' ? 'skill' : 'none', aiWeight: b.aiExclude ? 0 : b.kind === 'split' ? 0.5 : 1 - b.risk, kind: b.kind === 'split' ? 'alternate' : b.kind === 'secret' ? 'hidden' : b.traversal === 'wall' ? 'wall' : 'shortcut', boosts: b.needsBoost, gain: b.timeGain, risk: b.risk, capacity: b.capacity, ...(d.closed && b.mainMergeS > d.length ? { wraps: true } : {}) };
    }),
    racingLines: d.lines.map((l) => {
      const p = d.paths[l.path], step = Math.max(1, Math.round(6 / p.spacing));
      const pts: C.RacingLineDef['points'] = [];
      for (let i = 0; i < l.points.length; i += step) pts.push({ ...rv(l.points[i]), speed: l.speed[i], s: r2(p.samples[i].mainS) });
      return { id: l.id, points: pts, weight: l.style === 'fast' ? 2 : 1, ...(l.path ? { shortcut: p.id } : {}) };
    }),
    spawn: d.grid.map(corePose),
    checkpoints: d.checkpoints.map((c) => c.s),
    sectors: d.sectors,
    boostPads: d.pads.filter((p) => p.kind === 'boostPad').map((p) => ({ id: p.id, duration: p.duration, power: powerFor(p.mult), shape: { ...shape(t, p.path, p.s - p.length / 2, p.s + p.length / 2, p.offset, p.width), box: { center: rv(p), half: { x: p.width / 2, y: 1, z: p.length / 2 }, heading: p.heading } } })),
    ramps: d.ramps.map((r) => ({ id: r.id, launch: r.launch, glide: r.glide, trickable: true, shape: shape(t, r.path, r.s - Math.min(3, r.length), r.s, r.offset, r.width) })),
    hazards: d.hazards.map((h) => {
      const z = shape(t, h.path, h.s - h.radius, h.s + h.radius, h.offset, h.radius * 2);
      z.box = { center: rv(h.pos), half: { x: h.radius, y: 1.5, z: h.radius }, heading: t.poseAt(h.path, h.s).heading };
      const out: C.HazardDef = { id: h.id, kind: h.kind, shape: z, effect: 'spinout', params: { radius: h.radius, stun: h.stun, solid: !h.motion } };
      if (h.motion) { out.period = h.motion.period; out.phase = h.motion.phase; out.path = Array.from({ length: 16 }, (_, i) => rv(t.hazardAt(h, ((i / 16) - h.motion!.phase) * h.motion!.period))); }
      return out;
    }),
    rails: d.rails.map((r) => ({ id: r.name, points: r.points.filter((_, i) => i % 2 === 0 || i === r.points.length - 1).map(rv), radius: 1.5, route: rid(r.path) })),
    wallRides: d.wallRides.map((w) => ({ id: w.id, side: w.side > 0 ? 'left' : 'right', height: w.height, maxTime: 3, shape: shape(t, w.path, w.s0, w.s1) })),
    glideZones: [
      ...d.glides.map((g): C.GlideZoneDef => { const z = shape(t, g.path, g.s0 - 6, g.s1, 0, g.halfWidth * 2); return { id: g.id, launch: d.ramps.find((r) => r.id === g.pad)?.launch ?? 0, shape: z, flight: flightOf(t, g, z) }; }),
      ...d.glides.flatMap((g) => g.updrafts.map((u) => ({ id: u.id, updraft: u.lift, shape: { polygon: circle(u.x, u.z, u.radius), minY: u.bottom, maxY: u.top } }))),
    ],
    water: d.water.map((w) => ({ id: w.id, y: r2(w.y), drivable: true, shape: shape(t, w.path, w.s0, w.s1) })),
    pickups: [
      ...d.itemRows.flatMap((r) => r.boxes.map((b) => ({ kind: 'itemBox', pos: rv(b), row: r.group, double: b.double, params: { route: rid(r.path), s: r2(t.toMain(r.path, r.s)), lateral: r2(b.offset) } }))),
      ...d.coins.map((c) => ({ kind: 'coin', pos: rv(c), row: c.line, params: { route: rid(c.path), s: r2(t.toMain(c.path, c.s)), lateral: r2(c.offset) } })),
    ],
    killY: d.killY,
    masks: coreMasks(t),
    exclusions: [],
  };
}

interface Maps {
  pads: Map<string, C.BoostPadDef>; ramps: Map<string, C.RampDef>; hazards: Map<string, C.HazardDef>; rails: C.RailDef[]; railIdx: Map<string, number>;
  rides: Map<string, C.WallRideZoneDef>; glides: Map<string, C.GlideZoneDef>; cps: C.Checkpoint[]; lines: C.RacingLineDef[];
}
function mapsFor(t: Track, c: Partial<C.TrackDef>): Maps {
  const m = <X extends { id: string }>(l: X[] | undefined) => new Map((l ?? []).map((x) => [x.id, x]));
  return {
    pads: m(c.boostPads), ramps: m(c.ramps), hazards: m(c.hazards), rides: m(c.wallRides), glides: m(c.glideZones),
    rails: c.rails ?? [], railIdx: new Map((c.rails ?? []).map((r, i) => [r.id, i])), lines: c.racingLines ?? [],
    cps: t.data.checkpoints.map((k) => ({ index: k.index, s: k.s, pos: k.gates[0].pos, heading: k.gates[0].heading, halfWidth: k.gates[0].halfWidth * 1.5 })),
  };
}

// ------------------------------------------------------------ runtime

export interface SpecRuntime extends C.TrackRuntime {
  /** The compiled track engine. */
  readonly track: Track;
  /** Invisible ground used when the host cannot traverse a kind of span. Adjustable per race. */
  readonly carry: GroundOpts;
  /** Re-express authored pad multipliers against the controller's pad boost. */
  setPadMult?(mult: number): void;
}

export function createRuntime(def: C.TrackDef, extra: C.CollisionProvider[] = []): C.TrackRuntime {
  const e = entryFor(def);
  if (!e || def.layout === 'open') return createFallbackTrack(def, extra);
  const t = compiled(e);
  return wrapTrack(t, def, extra, e.maps!);
}

export function wrapTrack(t: Track, def: C.TrackDef, extra: C.CollisionProvider[] = [], M: Maps = mapsFor(t, def)): SpecRuntime {
  const d = t.data;
  const cols = extra.filter((c) => c.inRaces);
  const gh = makeSurfaceHit();
  const wh = makeSurfaceHit();
  const loc = makeLoc();
  const fr = makeFrame();
  const buf: Contact[] = Array.from({ length: 6 }, () => ({ nx: 0, nz: 0, depth: 0, rideable: false }));
  const gopts: GroundOpts = { carry: { glide: true, rail: true, scripted: true }, floor: true };
  const drive: GroundOpts = { get carry() { return gopts.carry; }, floor: true, ledges: true };
  const bare: GroundOpts = { floor: false };
  const NOFLOW = { x: 0, y: 0, z: 0 };

  const at = (p: T.Vec3, hint?: C.RouteSample): T.TrackLoc => {
    if (hint) {
      loc.path = t.pathIndex(hint.route); loc.s = hint.routeS; loc.offset = hint.lateral; loc.y = hint.center.y; loc.mainS = hint.s;
      return loc;
    }
    return t.locate(p.x, p.y, p.z, null, loc);
  };
  const sample = (path: number, s: number, lateral: number): C.RouteSample => {
    const P = d.paths[path], st = t.strips[path];
    const f = st.frame(s, fr), m = P.samples[f.i], n = P.samples[st.ix(f.i + 1)];
    const grade = st.slope(f.i, f.t) / st.sp, il = 1 / Math.hypot(1, grade);
    // An unsupported verge ends at its shoulder, so report it as the drop it is.
    const edge = (k: string, w: boolean, sh: number, run: number) => ({ kind: k === 'wall' && !w ? 'verge' : k === 'verge' && !run ? 'drop' : k, halfWidth: f.hw, runoff: sh + run });
    return {
      route: P.id, s: t.toMain(path, f.s), routeS: f.s, lateral, center: { x: f.x, y: f.y, z: f.z },
      tangent: { x: f.fx * il, y: grade * il, z: f.fz * il }, up: { ...m.normal }, heading: headingOf(f.fx, f.fz), halfWidth: f.hw,
      left: edge(m.edgeL, m.wallL, m.shoulderL, m.runoffL), right: edge(m.edgeR, m.wallR, m.shoulderR, m.runoffR),
      traversal: m.mode, surface: coreSurface(m.surface, m.kind), curvature: m.curvature + (n.curvature - m.curvature) * f.t,
    };
  };
  /** Resolve a (main s, route) pair; outside a branch's span fall back to the main route. */
  const where = (s: number, route?: string): [number, number] => {
    const p = t.pathIndex(route);
    if (p && t.covers(p, s, 1)) return [p, t.toPath(p, s)];
    return [0, t.strips[0].wrap(s)];
  };
  const sampleAt = (s: number, route?: string) => { const [p, q] = where(s, route); return sample(p, q, 0); };
  const rail = (h: RailLoc | null): C.RailHit | null => h && { rail: M.rails[h.id], railS: h.s, point: h.pos, tangent: h.dir, length: h.length };

  const owners = cols.filter((c) => c.exclusiveAt);
  let pads = M.pads;
  const exclusive = (p: T.Vec3) => { for (const c of owners) if (c.exclusiveAt!(p)) return c; return undefined; };

  const wallsAt = (p: T.Vec3, r: number): C.WallHit[] => {
    const ex = owners.length ? exclusive(p) : undefined;
    if (ex) { const h = ex.wallAt?.(p, r); return h ? [h] : []; }
    const n = t.walls(p.x, p.y, p.z, r, buf);
    const out: C.WallHit[] = [];
    for (let i = 0; i < n; i++) {
      const c = buf[i], cp = t.contactPoint(i), w = t.contactWalls[i]!;
      const h: C.WallHit = { point: { x: cp.x, y: p.y, z: cp.z }, normal: { x: c.nx, y: 0, z: c.nz }, depth: c.depth, kind: c.rideable ? 'ride' : M.hazards.has(w.id) ? 'obstacle' : 'barrier' };
      if (c.rideable) {
        const z = d.wallRides.find((q) => q.path === w.path && q.side === w.side && q.s1 >= w.s0 - 3 && q.s0 <= w.s1 + 3);
        if (z) h.rideZone = z.id;
      }
      out.push(h);
    }
    for (const c of cols) { const h = c.wallAt?.(p, r); if (h) out.push(h); }
    return out;
  };

  return {
    def, track: t, carry: gopts, colliders: cols,
    setPadMult(mult) {
      if (!(mult > 1) || Math.abs(mult - PAD_MULT) < 1e-9) { pads = M.pads; return; }
      pads = new Map(M.pads);
      for (const p of d.pads) { const c = pads.get(p.id); if (c && p.mult > 1) pads.set(p.id, { ...c, power: powerFor(p.mult, mult - 1) }); }
    },
    length: d.closed ? d.length : d.finishS,
    loop: d.closed,
    checkpoints: M.cps,
    racingLines: M.lines,
    groundAt(p, maxStep = 1.5) {
      const ex = owners.length ? exclusive(p) : undefined;
      if (ex) return ex.groundAt?.(p, maxStep) ?? null;
      let hit: C.GroundHit | null = null;
      const g = t.ground(p.x, p.y, p.z, maxStep, gh, drive);
      if (g) {
        const i = t.info;
        hit = { y: g.y, normal: { x: g.normal.x, y: g.normal.y, z: g.normal.z }, surface: coreSurface(g.surface, i.kind), offroad: offroadOf(g.surface), route: d.paths[i.path].id };
        if (g.ramp) { hit.trickable = true; hit.launch = g.launch; }
        const z = i.pad?.id ?? i.ramp?.id ?? i.strip?.id;
        if (z) hit.zoneId = z;
      }
      for (const c of cols) { const h = c.groundAt?.(p, maxStep); if (h && h.surface !== 'void' && h.y <= p.y + maxStep + 1e-3 && (!hit || (g && t.info.floor) || h.y > hit.y)) hit = h; }
      return hit;
    },
    wallAt(p, r) {
      let best: C.WallHit | null = null;
      for (const h of wallsAt(p, r)) if (!best || h.depth > best.depth) best = h;
      return best;
    },
    wallsAt,
    project(p, hintS, hintRoute) {
      const l = t.locate(p.x, p.y, p.z, hintS === undefined ? null : { path: t.pathIndex(hintRoute), mainS: hintS }, loc);
      return sample(l.path, l.s, l.offset);
    },
    sampleAt,
    pointAt(s, lat = 0, route) { const [p, q] = where(s, route); return t.pointAt(p, q, lat); },
    deltaS: (a, b) => t.deltaS(a, b),
    spawnPose: (i) => corePose(d.grid[i % d.grid.length]),
    respawnPose: (s) => corePose(t.respawnAt(s)),
    boostPadAt(p, hint) {
      const l = at(p, hint);
      if (Math.abs(p.y - l.y) > 3) return null;
      const q = t.padAt(l.path, l.s, l.offset);
      return q ? (pads.get(q.id) ?? null) : null;
    },
    rampAt(p, hint) {
      const l = at(p, hint);
      if (Math.abs(p.y - l.y) > 4) return null;
      const r = t.rampAt(l.path, l.s, l.offset, 2.5);
      return r ? (M.ramps.get(r.id) ?? null) : null;
    },
    hazardsAt(p, r, time) {
      const out: C.HazardHit[] = [];
      for (const h of d.hazards) {
        if (!h.motion) continue;
        const q = t.hazardAt(h, time);
        if (Math.hypot(q.x - p.x, q.z - p.z) < h.radius + r && Math.abs(q.y - p.y) < 3) out.push({ hazard: M.hazards.get(h.id)!, pos: q });
      }
      return out;
    },
    railNear: (p, r) => (d.rails.length ? rail(t.nearestRail(p.x, p.y, p.z, r)) : null),
    railSample(id, s) { const i = M.railIdx.get(id); return i === undefined ? null : rail(t.railAt(i, s)); },
    wallRideAt(p, hint) {
      if (!d.wallRides.length) return null;
      const l = at(p, hint), q = t.find(d.wallRides, l.path, l.s);
      return q ? (M.rides.get(q.id) ?? null) : null;
    },
    glideZoneAt(p, hint) {
      if (!d.glides.length) return null;
      const l = at(p, hint), q = t.find(d.glides, l.path, l.s, 8, 0);
      if (!q || Math.abs(l.offset) > q.halfWidth + 10) return null;
      // Stay out of the way of anything driving on a surface in or under the corridor.
      if (l.s >= q.s0 && t.ground(p.x, p.y, p.z, 1, wh, gopts) && !t.info.floor && p.y - wh.y < 3.5) return null;
      for (const u of q.updrafts) if (p.y <= u.top && p.y >= u.bottom && Math.hypot(p.x - u.x, p.z - u.z) <= u.radius) return M.glides.get(u.id) ?? null;
      return M.glides.get(q.id) ?? null;
    },
    waterAt(p) {
      if (!d.water.length) return null;
      const g = t.ground(p.x, p.y, p.z, 2, wh, bare);
      // Hosts that prefer water over ground would drop ramps and pads, so yield there.
      if (!g || t.info.kind !== 'water' || g.ramp || t.info.pad || t.info.strip) return null;
      const w = t.find(d.water, t.info.path, t.info.s, 0, 1);
      return w ? { y: g.y, flow: NOFLOW, drivable: true, zoneId: w.id } : null;
    },
  };
}
