// Clearance mask for world teams. Deterministic, allocation-light point queries.
import { TILE_SIZE } from '../../core/geo';
import type { ClearanceOverrideDef, TrackSpec, XZ } from './def';
import { Grid, pointInPoly, segDist2, segsCross } from './math';
import type { Strip } from './surface';
import { compileTrack, type Track } from './track';
import type { CompileOptions } from './compile';
import type { ClearanceIntents, ClearanceZone, ZoneKind } from './types';

export interface MaskQuery {
  /** Extra metres added around the queried zones. Default 0. */
  margin?: number;
  /** Zones that count. Default: everything except "dressing". */
  zones?: readonly ZoneKind[];
  /** Object extents in y; either may be omitted. */
  y?: number;
  yMin?: number;
  yMax?: number;
  /** For shouldSuppress: layer name and world object id. */
  layer?: string;
  id?: string;
}

export interface MaskHit {
  track: string;
  zone: ZoneKind;
  kind: string;
  path: number;
  s: number;
  /** Metres outside the zone edge (<= 0 inside). */
  dist: number;
  surfaceY: number;
  yMin: number;
  yMax: number;
  intents: ClearanceIntents;
}

interface Chunk { st: Strip; a: number; b: number; L: number; R: number; half: number; air: boolean; inner: boolean; y0: number; y1: number; kind: string; intents: ClearanceIntents }

const CORE: readonly ZoneKind[] = ['drive', 'barrier', 'air', 'interior'];
export const ALL_ZONES: readonly ZoneKind[] = ['drive', 'barrier', 'dressing', 'air', 'interior'];
const RANK: Record<ZoneKind, number> = { drive: 0, interior: 1, air: 2, barrier: 3, dressing: 4 };

export class ClearanceMask {
  readonly id: string;
  readonly chunks: Chunk[] = [];
  readonly overrides: ClearanceOverrideDef[];
  private grid = new Grid(64);
  private reach: number;
  private zonesCache: ClearanceZone[] | null = null;

  constructor(readonly track: Track) {
    const d = track.data, cl = d.clearance;
    this.id = d.id;
    this.overrides = cl.overrides;
    this.reach = cl.barrierMargin + cl.dressingMargin;
    for (const st of track.strips) {
      const step = Math.max(1, Math.round(20 / st.sp));
      let a = 0;
      while (a < st.segs) {
        let b = a;
        while (b < st.segs && b - a < step && st.kind[b] === st.kind[a]) b++;
        const kind = st.kind[a], air = !st.solid[a];
        let L = 0, R = 0, y0 = Infinity, y1 = -Infinity, head = 0;
        for (let i = a; i <= b; i++) {
          const j = st.ix(i);
          L = Math.max(L, st.hw[j] + st.shL[j]);
          R = Math.max(R, st.hw[j] + st.shR[j]);
          y0 = Math.min(y0, st.y[j]);
          y1 = Math.max(y1, st.y[j]);
          head = Math.max(head, st.headroom[j]);
        }
        const intents = cl.intents[kind]!;
        let lo = y0 - (kind === 'interior' ? 0.5 : 1.5), hi = y1 + head;
        if (air) {
          L = R = Math.max(L, R, st.airHalf[a] - (kind === 'glide' ? 6 : 2));
          lo = Math.min(y0, st.airFloor[a]);
          const g = d.glides.find((q) => q.path === st.index && a * st.sp >= q.s0 - 1 && a * st.sp < q.s1);
          const tr = d.transfers.find((q) => q.path === st.index && a * st.sp >= q.s0 - 1 && a * st.sp < q.s1);
          hi = y1 + (g ? g.above : 12);
          if (tr) for (const p of tr.points) hi = Math.max(hi, p.y + 6);
        }
        const c: Chunk = { st, a, b, L, R, half: Math.max(L, R), air, inner: kind === 'interior', y0: lo, y1: hi, kind, intents };
        const e = c.half + this.reach;
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (let i = a; i <= b; i++) { const j = st.ix(i); x0 = Math.min(x0, st.x[j]); x1 = Math.max(x1, st.x[j]); z0 = Math.min(z0, st.z[j]); z1 = Math.max(z1, st.z[j]); }
        this.grid.insert(this.chunks.length, x0 - e, z0 - e, x1 + e, z1 + e);
        this.chunks.push(c);
        a = b;
      }
    }
  }

  private near(x0: number, z0: number, x1: number, z1: number, pad: number): number[] {
    const out = new Set<number>(), s = this.grid.size;
    for (let ix = Math.floor((x0 - pad) / s); ix <= Math.floor((x1 + pad) / s); ix++)
      for (let iz = Math.floor((z0 - pad) / s); iz <= Math.floor((z1 + pad) / s); iz++)
        for (const id of this.grid.cells.get(this.grid.key(ix, iz)) ?? []) out.add(id);
    return [...out].sort((p, q) => p - q);
  }

  private outer(c: Chunk, zones: readonly ZoneKind[]): [number, ZoneKind] | null {
    const cl = this.track.data.clearance;
    if (c.air) return zones.includes('air') ? [0, 'air'] : null;
    if (c.inner) return zones.includes('interior') ? [0, 'interior'] : null;
    if (zones.includes('dressing')) return [this.reach, 'dressing'];
    if (zones.includes('barrier')) return [cl.barrierMargin, 'barrier'];
    if (zones.includes('drive')) return [0, 'drive'];
    return null;
  }

  private yOk(c: Chunk, q: MaskQuery) {
    const a = q.y ?? q.yMin, b = q.y ?? q.yMax;
    return !((a !== undefined && a > c.y1) || (b !== undefined && b < c.y0));
  }

  /** Signed distance from (x,z) to the chunk's base edge. */
  private edgeDist(c: Chunk, x: number, z: number): { d: number; i: number } {
    const st = c.st;
    let best = Infinity, bi = c.a;
    for (let i = c.a; i < c.b; i++) {
      const j = st.ix(i + 1);
      const d = segDist2(x, z, st.x[i], st.z[i], st.x[j], st.z[j]);
      if (d < best) { best = d; bi = i; }
    }
    const left = (x - st.x[bi]) * st.fz[bi] - (z - st.z[bi]) * st.fx[bi] >= 0;
    return { d: Math.sqrt(best) - (left ? c.L : c.R), i: bi };
  }

  private hit(c: Chunk, i: number, ed: number, zones: readonly ZoneKind[], inflate: number): MaskHit | null {
    const cl = this.track.data.clearance;
    let zone: ZoneKind | null = null, ext = 0;
    const e = ed - inflate;
    if (c.air || c.inner) { zone = c.air ? 'air' : 'interior'; if (!zones.includes(zone)) return null; }
    else if (e <= 0 && zones.includes('drive')) zone = 'drive';
    else if (e <= cl.barrierMargin && zones.includes('barrier')) { zone = 'barrier'; ext = cl.barrierMargin; }
    else if (zones.includes('dressing')) { zone = 'dressing'; ext = this.reach; }
    if (!zone || e > ext) return null;
    return { track: this.id, zone, kind: c.kind, path: c.st.index, s: i * c.st.sp, dist: ed - ext, surfaceY: c.st.y[i], yMin: c.y0, yMax: c.y1, intents: c.intents };
  }

  /** All zones touching a circle, strongest first. */
  queryCircle(x: number, z: number, r: number, q: MaskQuery = {}): MaskHit[] {
    const zones = q.zones ?? CORE, m = q.margin ?? 0;
    const ids = this.near(x - r, z - r, x + r, z + r, m);
    const out: MaskHit[] = [];
    for (const id of ids) {
      const c = this.chunks[id];
      if (!this.yOk(c, q)) continue;
      const e = this.edgeDist(c, x, z);
      const h = this.hit(c, e.i, e.d, zones, r + m);
      if (h) out.push(h);
    }
    return out.sort((a, b) => RANK[a.zone] - RANK[b.zone] || a.dist - b.dist);
  }

  /** Strongest zone at a point, or null. */
  query(x: number, z: number, q: MaskQuery = {}): MaskHit | null {
    return this.queryCircle(x, z, 0, q)[0] ?? null;
  }
  /** Is (x, z[, y]) inside the corridor grown by `margin`? */
  contains(x: number, z: number, margin = 0, y?: number): boolean {
    return this.intersectsCircle(x, z, 0, { margin, y });
  }
  intersectsCircle(x: number, z: number, r: number, q: MaskQuery = {}): boolean {
    const zones = q.zones ?? CORE, m = (q.margin ?? 0) + r;
    for (const id of this.near(x, z, x, z, m)) {
      const c = this.chunks[id], o = this.outer(c, zones);
      if (!o || !this.yOk(c, q)) continue;
      if (this.edgeDist(c, x, z).d <= o[0] + m) return true;
    }
    return false;
  }
  queryPolygon(poly: readonly XZ[], q: MaskQuery = {}, first = false): MaskHit[] {
    const [x0, z0, x1, z1] = boundsOf(poly);
    const zones = q.zones ?? CORE, m = q.margin ?? 0;
    const out: MaskHit[] = [];
    for (const id of this.near(x0, z0, x1, z1, m)) {
      const c = this.chunks[id], o = this.outer(c, zones), st = c.st;
      if (!o || !this.yOk(c, q)) continue;
      let best = Infinity, bi = c.a;
      for (let i = c.a; i < c.b && best > -1e8; i++) {
        const j = st.ix(i + 1), ax = st.x[i], az = st.z[i], bx = st.x[j], bz = st.z[j];
        if (pointInPoly(ax, az, poly)) { best = -Infinity; bi = i; break; }
        for (let k = 0, p = poly.length - 1; k < poly.length; p = k++) {
          const [cx, cz] = poly[p], [dx, dz] = poly[k];
          if (segsCross(ax, az, bx, bz, cx, cz, dx, dz)) { best = -Infinity; bi = i; break; }
          const d = Math.min(segDist2(ax, az, cx, cz, dx, dz), segDist2(bx, bz, cx, cz, dx, dz), segDist2(cx, cz, ax, az, bx, bz));
          if (d < best) { best = d; bi = i; }
        }
      }
      const h = this.hit(c, bi, Math.sqrt(Math.max(0, best)) - c.half, zones, m);
      if (h) { out.push(h); if (first) return out; }
    }
    return out.sort((a, b) => RANK[a.zone] - RANK[b.zone] || a.dist - b.dist);
  }
  intersectsPolygon(poly: readonly XZ[], q: MaskQuery = {}): boolean {
    return this.queryPolygon(poly, q, true).length > 0;
  }
  /** Distance in metres from the driving corridor edge (negative inside), up to `max`. */
  distance(x: number, z: number, max = 100): number {
    let best = max;
    for (const id of this.near(x, z, x, z, max)) best = Math.min(best, this.edgeDist(this.chunks[id], x, z).d);
    return best;
  }

  /** Explicit keep/suppress decision for an object, or null. Suppress wins over keep. */
  override(x: number, z: number, q: MaskQuery = {}): 'keep' | 'suppress' | null {
    let res: 'keep' | 'suppress' | null = null;
    for (const o of this.overrides) {
      if (o.layers?.length && q.layer && !o.layers.includes(q.layer)) continue;
      const y = q.y ?? q.yMin;
      if (y !== undefined && ((o.yMin !== undefined && y < o.yMin) || (o.yMax !== undefined && y > o.yMax))) continue;
      const m = (q.id !== undefined && o.ids?.includes(q.id)) || (o.circle && Math.hypot(x - o.circle.x, z - o.circle.z) <= o.circle.r) || (o.polygon && pointInPoly(x, z, o.polygon));
      if (m) { if (o.action === 'suppress') return 'suppress'; res = 'keep'; }
    }
    return res;
  }

  /**
   * Should a world object be removed for this track? Honours overrides, y range and per-kind intents.
   * layer: "buildings" | "props" | "vegetation" | "medians" | "ground" | anything else (treated as props).
   */
  shouldSuppress(shape: { x: number; z: number; r?: number } | readonly XZ[], q: MaskQuery = {}): boolean {
    let cx: number, cz: number;
    const isPoly = Array.isArray(shape);
    if (isPoly) { const b = boundsOf(shape as XZ[]); cx = (b[0] + b[2]) / 2; cz = (b[1] + b[3]) / 2; }
    else { cx = (shape as { x: number }).x; cz = (shape as { z: number }).z; }
    const ov = this.override(cx, cz, q);
    if (ov) return ov === 'suppress';
    const hits = isPoly ? this.queryPolygon(shape as XZ[], q) : this.queryCircle(cx, cz, (shape as { r?: number }).r ?? 0, q);
    return hits.some((h) => targetsFor(h.zone, h.intents, h.kind).includes(q.layer ?? 'props') || (!KNOWN.has(q.layer ?? 'props') && h.intents.clearProps && h.zone !== 'dressing'));
  }

  /** "tx_tz" ids of 256 m tiles touched by the corridor grown by `margin`. */
  tiles(margin = this.reach): string[] {
    const out = new Set<string>();
    for (const c of this.chunks) {
      const e = c.half + margin;
      for (let i = c.a; i <= c.b; i += 2) {
        const j = c.st.ix(i);
        for (let tx = Math.floor((c.st.x[j] - e) / TILE_SIZE); tx <= Math.floor((c.st.x[j] + e) / TILE_SIZE); tx++)
          for (let tz = Math.floor((c.st.z[j] - e) / TILE_SIZE); tz <= Math.floor((c.st.z[j] + e) / TILE_SIZE); tz++) out.add(`${tx}_${tz}`);
      }
    }
    return [...out].sort();
  }

  /** Corridor polygons, chunked to about 60 m. "barrier" and "dressing" include everything inside them. */
  zones(filter?: readonly ZoneKind[]): ClearanceZone[] {
    if (!this.zonesCache) {
      const out: ClearanceZone[] = [];
      const cl = this.track.data.clearance;
      for (let k = 0; k < this.chunks.length; ) {
        const c = this.chunks[k];
        let e = k, y0 = c.y0, y1 = c.y1, L = c.L, R = c.R;
        while (e + 1 < this.chunks.length && e - k < 2) {
          const n = this.chunks[e + 1];
          if (n.st !== c.st || n.kind !== c.kind || Math.abs(n.half - c.half) > 2) break;
          e++; y0 = Math.min(y0, n.y0); y1 = Math.max(y1, n.y1); L = Math.max(L, n.L); R = Math.max(R, n.R);
        }
        const st = c.st, a = c.a, b = this.chunks[e].b;
        const kinds: [ZoneKind, number][] = c.air ? [['air', 0]] : c.inner ? [['interior', 0]] : [['drive', 0], ['barrier', cl.barrierMargin], ['dressing', this.reach]];
        for (const [zone, ext] of kinds) {
          if (zone === 'dressing' && cl.dressingMargin <= 0) continue;
          out.push({ id: `${this.id}:${st.id}:${a}:${zone}`, zone, kind: c.kind as ClearanceZone['kind'], path: st.index, s0: a * st.sp, s1: b * st.sp, polygon: outline(st, a, b, L + ext, R + ext), yMin: round(y0), yMax: round(y1), intents: c.intents });
        }
        k = e + 1;
      }
      this.zonesCache = out;
    }
    return filter ? this.zonesCache.filter((z) => filter.includes(z.zone)) : this.zonesCache;
  }
}

const KNOWN = new Set(['buildings', 'props', 'vegetation', 'medians', 'ground', 'traffic', 'traffic-water', 'crowds']);
/** Mask targets removed by a zone. */
export function targetsFor(zone: ZoneKind, it: ClearanceIntents, kind?: string): string[] {
  if (zone === 'dressing') return [];
  const t: string[] = [];
  if (zone === 'interior') t.push('traffic', 'crowds');
  else if (it.clearProps) {
    t.push('props', 'vegetation', 'traffic', 'crowds');
    if (kind === 'water' || zone === 'air') t.push('traffic-water');
  }
  for (const x of it.extraTargets ?? []) if (!t.includes(x)) t.push(x);
  if (it.flattenEdges) t.push('medians');
  if (it.cutGround && zone === 'drive') t.push('ground');
  if (it.suppressBuildings && zone !== 'interior') t.push('buildings');
  return t;
}

const round = (v: number) => Math.round(v * 10) / 10;
function outline(st: Strip, a: number, b: number, L: number, R: number): XZ[] {
  const l: XZ[] = [], r: XZ[] = [];
  const n = Math.max(1, Math.ceil(((b - a) * st.sp) / 10));
  for (let q = 0; q <= n; q++) {
    const i = st.ix(Math.round(a + ((b - a) * q) / n));
    l.push([round(st.x[i] + st.fz[i] * L), round(st.z[i] - st.fx[i] * L)]);
    r.push([round(st.x[i] - st.fz[i] * R), round(st.z[i] + st.fx[i] * R)]);
  }
  return [...r, ...l.reverse()];
}
function boundsOf(p: readonly XZ[]): [number, number, number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of p) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  return [x0, z0, x1, z1];
}

const cache = new WeakMap<Track, ClearanceMask>();
export function clearanceMask(t: Track): ClearanceMask {
  let m = cache.get(t);
  if (!m) cache.set(t, (m = new ClearanceMask(t)));
  return m;
}

/** Union of several tracks' masks, for pre-prioritising world work. */
export class MultiMask {
  constructor(readonly masks: ClearanceMask[]) {}
  contains(x: number, z: number, margin = 0, y?: number) { return this.masks.some((m) => m.contains(x, z, margin, y)); }
  intersectsCircle(x: number, z: number, r: number, q?: MaskQuery) { return this.masks.some((m) => m.intersectsCircle(x, z, r, q)); }
  intersectsPolygon(p: readonly XZ[], q?: MaskQuery) { return this.masks.some((m) => m.intersectsPolygon(p, q)); }
  query(x: number, z: number, q?: MaskQuery): MaskHit[] { return this.masks.map((m) => m.query(x, z, q)).filter((h): h is MaskHit => !!h); }
  distance(x: number, z: number, max = 300) { return this.masks.reduce((d, m) => Math.min(d, m.distance(x, z, max)), max); }
  /** tile id -> track ids touching it. */
  tiles(margin?: number): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const m of this.masks) for (const t of m.tiles(margin)) out.set(t, [...(out.get(t) ?? []), m.id]);
    return out;
  }
}
export function buildMultiMask(specs: TrackSpec[], opts: CompileOptions = {}): MultiMask {
  return new MultiMask(specs.map((s) => clearanceMask(compileTrack(s, { ...opts, geometryOnly: true }))));
}
