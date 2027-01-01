/**
 * Adapter over the data providers. Prefers the roads and landmark services when they exist and
 * falls back to the baked geo walk graph. Every call into another team's service is guarded.
 */
import type { GeoData, GeoTile } from '../../data';
import { hashString } from '../../../core/rng';
import { bounds, circle, inRing, type Box, type R2 } from './geom';
import { GraphBuilder, type HotPlace, K_ESC, K_STAIRS, K_WALK, type Crossing, type SrcRoad, type Vec } from './network';
import { drawnGround, drawnProps, type DrawnGround, type Shelter } from './drawn';
import { ANCHOR_FIXES, SITE_OBSTACLES } from './hotspots';
import type { Shape } from './raster';
import { plantSource, type PlantSource } from './planting';

export interface TileSrc {
  land: Shape[]; water: Shape[]; green: Shape[]; paved: Shape[]; closed: Shape[];
  decks: Shape[]; deckLines: { pts: R2; half: number }[];
  buildings: Shape[]; cover: Shape[];
  roads: SrcRoad[];
  seats: { x: number; z: number; h: number }[];
  waiting: { x: number; z: number; look?: [number, number]; n?: number }[];
  trunks?: { x: number; z: number; r: number }[];
  /** Tree crowns as x, z, radius. */
  shade?: number[];
  drawn?: DrawnGround;
  shelters?: Shelter[];
}
export interface LandmarkAnchor { landmark: string; x: number; y: number; z: number; heading: number; r: number; n: number; kind: string; show: boolean; ring?: R2 }
export interface LandmarkDeck {
  ring: R2; box: Box; y: (x: number, z: number) => number;
  landmark?: string; id?: string;
  /** Flat and level with the street, so it counts as ordinary walkable ground. */
  flush?: boolean;
  /** One step of a terraced plaza: its centreline, running with the downhill side on the left or right. */
  step?: { k: number; line: [number, number][]; front: [number, number][]; depth: number };
  /** Colliders standing on a high deck. */
  solids?: R2[];
}
export interface CitySource {
  graph: GraphBuilder;
  anchors: LandmarkAnchor[];
  decks: LandmarkDeck[];
  shelters: Shape[];
  solids: Shape[];
  loadTile(tx: number, tz: number): Promise<TileSrc>;
  deckY?(x: number, y: number, z: number, tol?: number): number | undefined;
  onRoad?(x: number, y: number, z: number): boolean;
  isWater?(x: number, z: number): boolean;
  surface?(x: number, y: number, z: number): string | null;
  /** Footway (1) or carriageway (2) of a raised road structure near `y`. */
  raised?(x: number, y: number, z: number, out: { y: number; kind: number }): boolean;
  plants?: PlantSource;
  places?: HotPlace[];
  /** Outlines of places of worship seen in loaded tiles. */
  shrines?: Map<unknown, R2>;
  /** 1 walk, 0 stop, -1 unknown. */
  signal?(c: Crossing, t: number): number;
  bindSignal?(c: Crossing): void;
  origin: string;
}

export const emptyTile = (): TileSrc => ({ land: [], water: [], green: [], paved: [], closed: [], decks: [], deckLines: [], buildings: [], cover: [], roads: [], seats: [], waiting: [] });

function safe0(f: () => boolean) { try { return f(); } catch { return false; } }
function safe<T>(f: () => T, d: T): T { try { const v = f(); return v === undefined || v === null ? d : v; } catch { return d; } }
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function vec3(p: any): Vec | null {
  if (!p) return null;
  if (typeof p.length === "number") return p.length >= 3 ? { x: +p[0], y: +p[1], z: +p[2] } : { x: +p[0], y: NaN, z: +p[1] };
  return typeof p.x === 'number' ? { x: p.x, y: num(p.y, NaN), z: p.z } : null;
}
/** Accepts flat xyz, flat xz, tuples or objects. */
export function flat3(p: any, stride = 3): number[] {
  const o: number[] = [];
  if (!p || !p.length) return o;
  if (typeof p[0] === 'number') {
    for (let i = 0; i + stride - 1 < p.length; i += stride) stride === 3 ? o.push(p[i], p[i + 1], p[i + 2]) : o.push(p[i], NaN, p[i + 1]);
    return o;
  }
  for (const q of p) { const v = vec3(q); if (v) o.push(v.x, v.y, v.z); }
  return o;
}
export function ring2(r: any): [number, number][] {
  const o: [number, number][] = [];
  if (!r || !r.length) return o;
  if (typeof r[0] === 'number') for (let i = 0; i + 1 < r.length; i += 2) o.push([r[i], r[i + 1]]);
  else for (const q of r) Array.isArray(q) ? o.push([q[0], q[q.length >= 3 ? 2 : 1]]) : o.push([q.x, q.z]);
  return o;
}

/** Open-air waterfront stretches mapped below ground level because they pass under bridge abutments. */
const UNDER_BRIDGE = new Set(['The Esplanade', 'North Boat Quay', 'Fullerton Promenade', 'Esplanade Promenade']);

export function geoWalkExcluded(e: any): boolean {
  if (e.class === 'corridor' || e.class === 'elevator' || e.class === 'track') return true;
  if (e.indoor === true || e.indoor === 'yes' || e.indoor === 'room') return true;
  if (e.access === 'private' || e.access === 'no') return true;
  if (e.conveying || e.highway === 'escalator') return true;
  if (e.level != null && String(e.level) !== '0' && !e.bridge) return true;
  if (e.elevation?.kind === 'tunnel') return true;
  const open = !!e.name && UNDER_BRIDGE.has(e.name);
  if ((e.tunnel || e.layer < 0) && !open) return true;
  if (e.layer >= 2 && !e.bridge) return true;
  return false;
}

function addGeoWalks(g: GraphBuilder, w: any) {
  for (let i = 0; i < w.edges.length; i++) {
    const e = w.edges[i];
    if (geoWalkExcluded(e)) continue;
    const deck = !!e.bridge || e.elevation?.kind === 'bridge';
    const el = e.elevation;
    let pts: number[];
    if (deck && el?.profile?.length > 1) pts = flat3(el.profile);
    else {
      pts = [];
      for (let k = 0; k < e.points.length; k++) pts.push(e.points[k][0], deck && el?.y ? num(el.y[k], NaN) : NaN, e.points[k][1]);
    }
    const a = w.nodes[w.fromIndex(i)], b = w.nodes[w.toIndex(i)];
    const crossing = e.subtype === 'crossing' || !!e.crossing;
    const under = (e.tunnel || e.layer < 0) && !!e.tunnel;
    g.add({
      id: e.id, geo: e.id, pts, width: num(e.width, 2), measured: e.widthSource === 'measured',
      kind: e.class === 'steps' || e.subtype === 'steps' ? K_STAIRS : K_WALK, footClass: e.class,
      deck, covered: !!e.covered || !!e.passage || under, passage: !!e.passage, street: !!under,
      crossing, signal: e.crossing === 'traffic_signals' || !!a?.signal || !!b?.signal || a?.kind === 'signal' || b?.kind === 'signal',
      name: e.name ?? null,
    }, e.from, e.to);
  }
}

function roadCity(svc: any): any {
  return safe(() => {
    if (svc?.data && Array.isArray(svc.data.walks)) return svc.data;
    for (const c of [svc, svc?.city, svc?.world?.city, svc?.graph]) {
      if (c && Array.isArray(c.walks)) return c;
      if (c?.data && Array.isArray(c.data.walks)) return c.data;
    }
    return null;
  }, null);
}

function offDeck(p: number[], host: any) {
  const q = host.pts; if (!q?.length) return false;
  const reach = num(host.width, 8) / 2 + 4.5;
  for (const t of [0.25, 0.5, 0.75]) {
    const k = Math.min(p.length / 3 - 2, Math.floor(t * (p.length / 3 - 1))) * 3, f = t * (p.length / 3 - 1) - k / 3;
    const x = p[k] + (p[k + 3] - p[k]) * f, z = p[k + 2] + (p[k + 5] - p[k + 2]) * f;
    let best = Infinity;
    for (let i = 0; i + 5 < q.length; i += 3) {
      const dx = q[i + 3] - q[i], dz = q[i + 5] - q[i + 2], u = Math.max(0, Math.min(1, ((x - q[i]) * dx + (z - q[i + 2]) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(q[i] + dx * u - x, q[i + 2] + dz * u - z));
    }
    if (best > reach) return true;
  }
  return false;
}

function addRoadWalks(g: GraphBuilder, data: any, walks: any[] = data.walks, lanes?: any[]) {
  for (const w of walks) {
    const under = (w.layer ?? 0) < 0;
    if (w.indoor) continue;
    if ((w.grade === 'tunnel' || w.tunnel || under || w.grade === 'trench') && !UNDER_BRIDGE.has(w.name)) continue;
    const deck = w.grade === 'elevated' || w.grade === 'ramp' || !!w.bridge;
    const kind: string = w.kind ?? w.class ?? 'footway';
    const pts = flat3(w.pts ?? w.points);
    // Walks assigned to a road deck but lying well outside it are never drawn.
    const host = deck && typeof w.edge === 'number' ? data.edges?.[w.edge] : undefined;
    if (host?.grade === 'elevated' && pts.length >= 6 && offDeck(pts, host)) continue;
    const crossing = kind === 'crossing' || (typeof w.crossing === 'number' && w.crossing >= 0);
    const lc = typeof w.crossing === 'number' ? lanes?.[w.crossing] : undefined;
    const cr = typeof w.crossing === 'number' ? data.crossings?.[w.crossing] : undefined;
    const ref = lc ? (lc.controller >= 0 ? { crossing: w.crossing, signal: lc.controller, group: lc.group } : undefined)
      : cr && cr.signal >= 0 ? { crossing: w.crossing, signal: cr.signal, group: cr.group } : undefined;
    const ka = lc && vec3(lc.a), kb = lc && vec3(lc.b);
    g.add({
      id: 'r' + (w.id ?? g.edges.length), geo: String(w.geo ?? w.id), pts, width: num(w.width, 2), measured: true,
      kind: kind === 'steps' || kind === 'stairs' ? K_STAIRS : kind === 'escalator' ? K_ESC : K_WALK,
      footClass: kind === 'sidewalk' || kind === 'crossing' ? 'footway' : kind,
      deck, covered: !!w.covered, passage: false, street: under, crossing,
      signal: !!ref, name: w.name ?? null, ref, kerbs: ka && kb ? { a: ka, b: kb, half: Math.max(1.5, num(lc.width, 3) / 2) } : undefined,
    }, w.from ?? undefined, w.to ?? undefined);
  }
}

function addLandmarks(src: CitySource, lm: any, groundY: (x: number, z: number) => number) {
  const g = src.graph;
  const list: any[] = safe(() => lm.list?.(), []);
  const replaced: Set<string> = new Set(safe(() => [...(lm.replaced?.() ?? [])] as string[], []));
  const paths: any[] = safe(() => [...(lm.paths?.('walk') ?? [])], []);
  // Footbridge landmarks may publish only a shared driving line along their deck.
  for (const l of list) if (/bridge/i.test(l.id) && !(l.paths ?? []).some((p: any) => p.kind === 'walk')) {
    const p = (l.paths ?? []).find((q: any) => q.kind === 'drive' || q.kind === 'shortcut');
    if (p) paths.push({ ...p, landmark: l.id, width: Math.min(6, num(p.width, 6)), bidirectional: true, note: '' });
  }
  // A landmark promenade published only as a shared route.
  for (const l of list) for (const p of l.paths ?? []) if (p.kind === 'shortcut' && /promenade/i.test(p.note ?? '') && !/bridge/i.test(l.id)) paths.push({ ...p, landmark: l.id, width: Math.min(6, num(p.width, 6)), bidirectional: true, note: '' });
  const anchors: any[] = safe(() => ['crowd', 'viewpoint', 'entrance'].flatMap((k) => lm.anchors(k).map((a: any) => ({ kind: k, ...a }))), []);
  const withPaths = new Set<string>();
  const added: number[] = [];
  for (const p of paths) safe(() => {
    if (/indoor|interior/i.test(p.note ?? '') || /indoor|interior/i.test(String(p.id))) return;
    const pts = flat3(p.points);
    if (pts.length < 6) return;
    const climb = Math.abs(pts[pts.length - 2] - pts[1]);
    let len = 0; for (let i = 3; i < pts.length; i += 3) len += Math.hypot(pts[i] - pts[i - 3], pts[i + 2] - pts[i - 1]);
    withPaths.add(p.landmark);
    added.push(g.edges.length);
    g.add({
      id: `lm:${p.landmark}:${p.id}`, geo: '', pts, width: num(p.width, 3), measured: true,
      kind: /stair|steps/i.test(String(p.id)) || climb / (len || 1) > 0.3 ? K_STAIRS : K_WALK, footClass: 'pedestrian',
      deck: true, covered: false, passage: false, street: true, crossing: false, signal: false, name: null, landmark: p.landmark, oneway: p.bidirectional === false,
    });
  }, undefined);
  // Drop mapped footbridges that a landmark now carries.
  if (replaced.size || withPaths.size) {
    for (const e of g.edges) if (!e.landmark && (replaced.has(e.geo) || replaced.has(e.geo.split(':')[0]))) e.dead = true;
    for (const l of list) if (withPaths.has(l.id) && /bridge/i.test(l.id)) {
      const c = vec3(l.bounds?.center);
      if (c) for (const e of g.edges) if (!e.landmark && e.deck && e.name && l.name && String(l.name).toLowerCase().includes(e.name.replace(/^The /, '').toLowerCase())) e.dead = true;
    }
  }
  for (const i of added) {
    const p = g.edges[i].pts, m = p.length;
    if (p[1] - groundY(p[0], p[2]) < 2.5) g.snap(p[0], p[2], 25, i, 0);
    if (p[m - 2] - groundY(p[m - 3], p[m - 1]) < 2.5) g.snap(p[m - 3], p[m - 1], 25, i, 1);
  }
  for (const a of anchors) safe(() => {
    const v = vec3(a.pos); if (!v || !Number.isFinite(v.y)) return;
    const id = String(a.id ?? '');
    // Viewpoints are often photo cameras in the air, so only ground-level ones gather people.
    if (a.kind !== 'crowd' && (Math.abs(v.y - groundY(v.x, v.z)) > 1.5 || (/glide|apex|crown|tunnel/i.test(id) || /drive-through|indoor/i.test(a.note ?? "")))) return;
    const r = Math.max(2, Math.min(40, num(a.radius, a.kind === 'crowd' ? 10 : 3)));
    const n = Math.min(num(a.amount, a.kind === 'crowd' ? Math.min(120, r * r * 0.6) : a.kind === 'viewpoint' ? 6 : 4), r * r * 3);
    const fix = ANCHOR_FIXES.find((f) => f.landmark === a.landmark && f.id === id);
    if (fix) src.solids.push({ ring: fix.keepOut });
    src.anchors.push({ landmark: a.landmark, x: v.x, y: fix ? groundY(v.x, v.z) : v.y, z: v.z, heading: num(a.heading, 0), r, n, kind: a.kind, show: /show|event|pod|theatre/i.test(id), ring: fix?.ring });
  }, undefined);
  for (const l of list) safe(() => {
    for (const s of l.surfaces ?? []) {
      if (s.material === 'water') continue;
      const ring = ring2(s.ring); if (ring.length < 3) continue;
      const sl = s.slope, strip: any[] | undefined = s.strip?.points;
      const box = bounds(ring), mx = (box.minX + box.maxX) / 2, mz = (box.minZ + box.maxZ) / 2;
      const sk = /-step-(\d+)$/.exec(String(s.id ?? ''));
      let step: LandmarkDeck['step'];
      if (sk && !sl && !strip && ring.length >= 8 && ring.length % 2 === 0) {
        const h = ring.length / 2, A = ring.slice(0, h), B = ring.slice(h).reverse();
        const mid = (t: number) => A.map((p, i) => [p[0] + (B[i][0] - p[0]) * t, p[1] + (B[i][1] - p[1]) * t] as [number, number]);
        step = { k: +sk[1], line: mid(0.65), front: mid(0.25), depth: Math.hypot(A[0][0] - B[0][0], A[0][1] - B[0][1]) };
        if (step.k % 2 === 1) g.add({ id: `lm:${l.id}:${s.id}`, geo: '', pts: mid(0.6).flatMap((p) => [p[0], s.y, p[1]]), width: 1.8, measured: true, kind: K_WALK, footClass: 'pedestrian', deck: true, covered: false, passage: false, street: true, crossing: false, signal: false, name: null, landmark: l.id, oneway: false });
      }
      const flush = !step && !sl && !strip && !/stage/i.test(String(s.id ?? '')) && Math.abs(num(s.y, -99) - groundY(mx, mz)) < 0.7;
      src.decks.push({
        ring, box, landmark: l.id, id: String(s.id ?? ''), flush, step, y: (x, z) => {
          if (strip && strip.length > 1) {
            let best = Infinity, y = s.y;
            for (let i = 0; i + 1 < strip.length; i++) {
              const a = strip[i], b = strip[i + 1], dx = b[0] - a[0], dz = b[2] - a[2];
              const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
              const d = (a[0] + dx * t - x) ** 2 + (a[2] + dz * t - z) ** 2;
              if (d < best) { best = d; y = a[1] + (b[1] - a[1]) * t; }
            }
            return y;
          }
          if (!sl) return s.y;
          const dx = sl.to[0] - sl.from[0], dz = sl.to[1] - sl.from[1];
          const t = Math.max(0, Math.min(1, ((x - sl.from[0]) * dx + (z - sl.from[1]) * dz) / (dx * dx + dz * dz || 1)));
          return s.y + (sl.y1 - s.y) * t;
        },
      });
    }
    // Raised plazas without a published surface: trust a slightly raised anchor inside one small outline.
    for (const a of l.anchors ?? []) {
      const v = vec3(a.pos); if (!v || a.kind !== 'crowd') continue;
      const up = v.y - groundY(v.x, v.z);
      if (up < 0.1 || up > 0.6 || src.decks.some((d) => !d.step && inRing(v.x, v.z, d.ring) && Math.abs(d.y(v.x, v.z) - v.y) < 1)) continue;
      for (const o of l.exclusion ?? []) {
        const ring = o.y0 === undefined ? ring2(o.ring) : []; if (ring.length < 3) continue;
        const box = bounds(ring);
        // The anchor of a terraced plaza may sit just off its outline.
        if (!inRing(v.x, v.z, ring) && !(Math.hypot(Math.max(box.minX - v.x, 0, v.x - box.maxX), Math.max(box.minZ - v.z, 0, v.z - box.maxZ)) < 20 && src.decks.some((d) => d.step && d.landmark === l.id && inRing(d.step.line[d.step.line.length >> 1][0], d.step.line[d.step.line.length >> 1][1], ring)))) continue;
        if (box.maxX - box.minX < 130 && box.maxZ - box.minZ < 130) { src.decks.push({ ring, box, landmark: l.id, id: String(a.id ?? ''), flush: true, y: () => v.y }); break; }
      }
    }
    for (const o of SITE_OBSTACLES) if (o.landmark === l.id && !src.decks.some((d) => d.landmark === l.id && d.step)) {
      const boxes = o.rings.map((ring) => { src.solids.push({ ring }); return bounds(ring); });
      const hit = (x: number, z: number) => o.rings.some((r, i) => x > boxes[i].minX - 1.5 && x < boxes[i].maxX + 1.5 && z > boxes[i].minZ - 1.5 && z < boxes[i].maxZ + 1.5 && (inRing(x, z, r) || inRing(x + 1.2, z, r) || inRing(x - 1.2, z, r) || inRing(x, z + 1.2, r) || inRing(x, z - 1.2, r)));
      // Bend mapped paths around the furniture.
      for (const e of g.edges) {
        const p = e.pts;
        if (e.deck || e.landmark || Math.min(Math.hypot(p[0] - o.inward[0], p[2] - o.inward[1]), Math.hypot(p[p.length - 3] - o.inward[0], p[p.length - 1] - o.inward[1])) > 250) continue;
        const q: number[] = [p[0], p[1], p[2]]; let moved = false;
        for (let i = 3; i < p.length; i += 3) {
          const n = Math.max(1, Math.ceil(Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]) / 3));
          for (let k = 1; k <= n; k++) {
            let x = p[i - 3] + ((p[i] - p[i - 3]) * k) / n, z = p[i - 1] + ((p[i + 2] - p[i - 1]) * k) / n;
            const last = i === p.length - 3 && k === n, dx = o.inward[0] - x, dz = o.inward[1] - z, d = Math.hypot(dx, dz) || 1;
            for (let m = 0; m < 10 && !last && hit(x, z); m++) { x += (dx / d) * 0.6; z += (dz / d) * 0.6; moved = true; }
            q.push(x, p[i - 2] + ((p[i + 1] - p[i - 2]) * k) / n, z);
          }
        }
        if (moved) e.pts = q;
      }
    }
    for (const s of l.shelters ?? []) src.shelters.push({ ring: ring2(s.ring) });
    const base = vec3(l.origin)?.y ?? 0;
    for (const d of src.decks) {
      if (d.landmark !== l.id || d.step) continue;
      const h = d.y((d.box.minX + d.box.maxX) / 2, (d.box.minZ + d.box.maxZ) / 2);
      if (!(h > base + 4)) continue;
      for (const c of l.colliders ?? []) {
        if (c.kind === 'camera' || c.kind === 'soft' || c.y0 > h + 1.7 || c.y1 < h + 0.4) continue;
        const co = Math.cos(c.rotY ?? 0), si = Math.sin(c.rotY ?? 0);
        const ring: R2 = c.shape === 'prism' ? ring2(c.ring) : c.shape === 'cylinder' ? circle(c.x, c.z, c.r, 8) : c.shape === 'box' ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = (u * c.w) / 2, z = (v * c.d) / 2; return [c.x + x * co + z * si, c.z - x * si + z * co] as [number, number]; }) : [];
        if (ring.length > 2) (d.solids ??= []).push(ring);
      }
    }
    for (const c of l.colliders ?? []) {
      if (c.kind === 'camera' || c.kind === 'soft' || c.y0 > base + 1.7 || c.y1 < base + 0.6) continue;
      if (c.shape === 'prism') src.solids.push({ ring: ring2(c.ring) });
      else if (c.shape === 'cylinder') src.solids.push({ ring: /basin|fountain|pool|pond|planter/i.test(String(c.tag ?? '')) ? circle(c.x, c.z, c.r + 1.3, 16) : circle(c.x, c.z, c.r, 8) });
      else if (c.shape === 'box') {
        const co = Math.cos(c.rotY ?? 0), si = Math.sin(c.rotY ?? 0);
        src.solids.push({ ring: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = (u * c.w) / 2, z = (v * c.d) / 2; return [c.x + x * co + z * si, c.z - x * si + z * co] as [number, number]; }) });
      }
    }
  }, undefined);
}

/** Normalise whatever a signal provider returns. */
export function walkState(v: any): number {
  if (v === undefined || v === null) return -1;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'object') return walkState(v.walk ?? v.canWalk ?? v.state ?? v.go ?? v.pedestrian ?? v.phase);
  const s = String(v).toLowerCase();
  if (s === 'walk' || s === 'green' || s === 'gowalk' || s === 'go') return 1;
  if (/red|stop|flash|amber|wait|dont|don't|clear/.test(s)) return 0;
  return -1;
}

function controllerState(c: any, group: number, t: number): number {
  const g = c?.groups?.[group];
  if (!g || !c.cycle) return -1;
  const len = g.end - g.start, u = (((t + (c.offset ?? 0) - g.start) % c.cycle) + c.cycle) % c.cycle;
  return u < len * 0.6 ? 1 : 0;
}

function bindSignals(src: CitySource, sig: any, data: any) {
  if (!sig) return;
  const crosses: any[] = safe(() => (Array.isArray(sig.crossings) ? sig.crossings : data?.crossings ?? []), []);
  src.bindSignal = (c) => safe(() => {
    if (c.ref !== undefined) return;
    const mx = (c.a.x + c.b.x) / 2, mz = (c.a.z + c.b.z) / 2;
    const near = sig.crossingAt ?? sig.nearestCrossing ?? sig.nearest;
    if (typeof near === 'function') { const r = near.call(sig, mx, mz, c.a.y); if (r != null && r !== -1) { c.ref = r; return; } }
    let best = 18;
    for (const k of crosses) {
      if (k.signal === undefined || k.signal < 0 || (k.group ?? -1) < 0) continue;
      let x = k.x, z = k.z;
      if (x === undefined && k.at && data?.edges) {
        const e = data.edges[k.at.edge]; if (!e) continue;
        let i = 0; while (i < e.cum.length - 1 && e.cum[i] < k.at.s) i++;
        x = e.pts[i * 3]; z = e.pts[i * 3 + 2];
      }
      const d = Math.hypot(x - mx, z - mz);
      if (d < best) { best = d; c.ref = k; }
    }
    if (c.ref !== undefined) c.signal = true;
  }, undefined);
  src.signal = (c, t) => safe(() => {
    const r: any = c.ref;
    if (r && typeof r.crossing === 'number' && typeof sig.forCrossing === 'function') { const st = sig.forCrossing(r.crossing, t); return st ? ((st.state ?? st) === 'walk' ? 1 : 0) : -1; }
    const direct = sig.walkAt ?? sig.canWalk ?? sig.pedestrianAt ?? sig.crossingState;
    if (r === undefined) {
      if (typeof sig.walkAt === 'function') return walkState(sig.walkAt(c.a.x, c.a.z, t));
      if (typeof sig.pedestrianAt === 'function') return walkState(sig.pedestrianAt(c.a, c.b, t));
      return -1;
    }
    const ctrl = r.signal ?? r.controller ?? r.id ?? r, grp = r.group ?? r.pedestrianGroup ?? 0;
    if (typeof direct === 'function' && direct !== sig.walkAt && direct !== sig.pedestrianAt) { const v = walkState(direct.call(sig, r.id ?? r, t)); if (v >= 0) return v; }
    const st = sig.state ?? sig.signalState ?? sig.getState;
    if (typeof st === 'function') { const v = walkState(st.call(sig, ctrl, grp, t)); if (v >= 0) return v; }
    return controllerState((sig.controllers ?? data?.signals)?.[ctrl], grp, t);
  }, -1);
}

/** Deterministic fallback: a 50 s cycle with a 16 s walk window. */
export function fallbackSignal(c: Crossing, t: number) { return ((t + c.phase) % 50 + 50) % 50 < 16; }
export const phaseFor = (x: number, z: number) => hashString(`${Math.round(x / 70)}:${Math.round(z / 70)}`) % 50;

const line2 = (p: any): [number, number][] => { const f = flat3(p), o: [number, number][] = []; for (let i = 0; i < f.length; i += 3) o.push([f[i], f[i + 2]]); return o; };
const shp = (f: any): Shape => ({ ring: f.footprint, holes: f.holes });

function indexRoads(r: any) {
  const m = new Map<string, SrcRoad[]>();
  for (const e of r?.edges ?? []) {
    if (e.tunnel || e.layer < 0) continue;
    const minor = e.class === 'service' && (e.service === 'driveway' || e.service === 'parking_aisle' || e.service === 'alley' || e.service === 'drive-through');
    push(m, { pts: e.points, half: num(e.width, 6) / 2, minor, deck: !!e.bridge });
  }
  return m;
}
function push(m: Map<string, SrcRoad[]>, r: SrcRoad) {
  const b = bounds(r.pts);
  for (let tx = Math.floor((b.minX - r.half) / 256); tx <= Math.floor((b.maxX + r.half) / 256); tx++)
    for (let tz = Math.floor((b.minZ - r.half) / 256); tz <= Math.floor((b.maxZ + r.half) / 256); tz++) {
      const k = tx + '_' + tz; let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(r);
    }
}

export async function loadCitySource(geo: GeoData | null, svc: (name: string) => any): Promise<CitySource | null> {
  const roads = safe(() => svc('roads'), undefined), lm = safe(() => svc('landmarks'), undefined), sig = safe(() => svc('signals'), undefined) ?? safe(() => roads?.signals, undefined);
  const data = roadCity(roads);
  const src: CitySource = { graph: new GraphBuilder(), anchors: [], decks: [], shelters: [], solids: [], origin: 'geo', loadTile: async () => emptyTile() };
  let roadIdx = new Map<string, SrcRoad[]>();
  if (data?.walks?.length) {
    try {
      // First touches build the lane graph and height field; pay for them during load.
      const lanes = safe(() => (roads.laneGraph ?? svc('laneGraph'))?.crossings as any[], undefined);
      if (roads.groundHeight) safe(() => roads.groundHeight(0, 0), 0);
      addRoadWalks(src.graph, data, safe(() => roads.walks, data.walks), lanes); src.origin = 'roads';
      for (const e of data.edges ?? []) if (e.grade !== 'tunnel' && e.grade !== 'trench' && !e.inBuilding) push(roadIdx, { pts: line2(e.pts), half: num(e.width, 6) / 2, minor: e.kind === 'service', deck: e.grade === 'elevated' });
    } catch { src.graph = new GraphBuilder(); src.origin = 'geo'; roadIdx = new Map(); }
  }
  if (src.origin === 'geo' && geo) {
    const w = await geo.loadWalks().catch(() => null);
    if (w) addGeoWalks(src.graph, w);
    const r = await geo.loadRoads().catch(() => null);
    roadIdx = indexRoads(r);
  }
  if (lm) addLandmarks(src, lm, (x, z) => safe(() => geo?.heightAt(x, z) ?? vec3(lm.list?.()[0]?.origin)?.y ?? 0, 0));
  if (!src.graph.edges.length && !src.anchors.length) return null;
  if (roads) {
    const f = safe(() => ['deckHeight', 'deckAt', 'deckY', 'surfaceHeight'].find((k) => typeof roads[k] === 'function'), undefined);
    if (f) src.deckY = (x, y, z, tol = 14) => safe(() => { const v = roads[f](x, z, y); const h = typeof v === 'number' ? v : v?.y; return typeof h === 'number' && Number.isFinite(h) && Math.abs(h - y) < tol ? h : undefined; }, undefined);
  }
  if (src.origin === 'roads') {
    if (typeof roads.isOnRoad === 'function') src.onRoad = (x, y, z) => safe0(() => !!roads.isOnRoad(x, z, y, 0.3));
    if (typeof roads.isWater === 'function') src.isWater = (x, z) => safe0(() => !!roads.isWater(x, z));
    const hit: any = {};
    if (typeof roads.surfaceAt === 'function') src.raised = (x, y, z, out) => {
      try {
        const h = roads.surfaceAt(x, z, y, hit);
        if (!h || (h.grade !== 'ramp' && h.grade !== 'elevated')) return false;
        out.kind = h.kind === 'sidewalk' || h.kind === 'walk' || h.kind === 'footbridge' ? 1 : h.kind === 'road' ? 2 : 0; out.y = h.y;
        return out.kind > 0;
      } catch { return false; }
    };
    if (typeof roads.surfaceAt === 'function') src.surface = (x, y, z) => { try { return roads.surfaceAt(x, z, y, hit)?.kind ?? null; } catch { return null; } };
  }
  bindSignals(src, sig, data);
  if ((geo as any)?.loadHotspots) {
    const list: any[] = (await (geo as any).loadHotspots().catch(() => [])) ?? [];
    src.places = list.filter((h) => h && h.weekday?.length === 24 && h.kind !== 'worship').map((h) => ({ x: h.x, z: h.z, r: Math.min(160, Math.max(40, num(h.radius, 50) * 1.5)), n: num(h.peakPeople, 100), curve: Float32Array.from(h.weekday), kind: String(h.kind) }));
  }
  const stops = new Map<string, TileSrc['waiting']>();
  safe(() => {
    const add = (s: TileSrc['waiting'][number]) => { const k = Math.floor(s.x / 256) + '_' + Math.floor(s.z / 256); let l = stops.get(k); if (!l) stops.set(k, (l = [])); l.push(s); };
    const bs: any[] | undefined = data ? (roads.laneGraph ?? svc('laneGraph'))?.busStops : undefined;
    if (bs) for (const b of bs) {
      const dx = b.kerb.x - b.stop.x, dz = b.kerb.z - b.stop.z, l = Math.hypot(dx, dz) || 1;
      add({ x: b.kerb.x + (dx / l) * 2, z: b.kerb.z + (dz / l) * 2, look: [b.stop.x, b.stop.z], n: Math.min(12, 3 + (b.services?.length ?? 3)) });
    }
    else for (const f of data?.features ?? []) if (f.kind === 'busStop') add({ x: f.x, z: f.z });
  }, undefined);
  const gy = (x: number, z: number) => safe(() => geo?.heightAt(x, z) ?? 4, 4);
  // Prefer the colliders of the buildings actually drawn.
  const built = (o: TileSrc, tx: number, tz: number) => safe(() => {
    const b = svc('buildings');
    if (typeof b?.collidersInTile !== 'function') return false;
    const solid: Shape[] = [], cover: Shape[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of b.collidersInTile(`${tx + i}_${tz + j}`) ?? []) {
      const ring = ring2(c.footprint); if (ring.length < 3) continue;
      const bb = bounds(ring);
      if (bb.maxX < tx * 256 || bb.minX > tx * 256 + 256 || bb.maxZ < tz * 256 || bb.minZ > tz * 256 + 256) continue;
      const g = gy(ring[0][0], ring[0][1]);
      if (c.maxY < g + 0.5) continue;
      (c.kind === 'roof' || c.minY > g + 2.4 ? cover : solid).push({ ring, holes: (c.holes ?? []).map(ring2) });
    }
    o.buildings = solid; o.cover.push(...cover);
    return true;
  }, false);
  src.plants = safe(() => plantSource(svc('vegetation')), undefined);
  const trunks = (o: TileSrc, tx: number, tz: number) => safe(() => {
    const v = svc('vegetation');
    if (typeof v?.trunksNear !== 'function') return;
    o.trunks = []; o.shade = [];
    for (const t of v.trunksNear(tx * 256 + 128, tz * 256 + 128, 182)) if (Math.abs(t.y - gy(t.x, t.z)) < 2) o.trunks.push({ x: t.x, z: t.z, r: num(t.radius, 0.3) });
    const list = o.trunks, shade = o.shade;
    src.plants?.(tx * 256 - 8, tz * 256 - 8, tx * 256 + 264, tz * 256 + 264, (p) => {
      if (Math.abs(p.y - gy(p.x, p.z)) > 2) return;
      if (p.trunk) { if (p.shade > 3) shade.push(p.x, p.z, p.shade); }
      else if (p.tall) list.push({ x: p.x, z: p.z, r: p.r * 0.7 });
    });
  }, undefined);
  let furniture: ReturnType<typeof drawnProps> | undefined;
  const drawn = src.origin === 'roads' ? drawnGround(safe(() => roads.city, null)) : null;
  // planned in a worker while the rest of the city loads
  if (drawn) furniture = drawnProps(roads.city);
  src.loadTile = async (tx, tz) => {
    const o = emptyTile();
    if (drawn) o.drawn = safe(() => drawn(tx, tz), undefined);
    o.roads = roadIdx.get(tx + '_' + tz) ?? [];
    const t: GeoTile | null = geo ? await geo.loadTile(tx + '_' + tz).catch(() => null) : null;
    const layout = furniture ? await furniture : null;
    const props = layout ? safe(() => layout(tx, tz), undefined) : undefined;
    trunks(o, tx, tz);
    if (props) { o.shelters = props.shelters; o.trunks = [...(o.trunks ?? []), ...props.solid]; }
    if (!t) { if (src.origin === 'roads') { roadTile(o, data, tx, tz); built(o, tx, tz); } return o; }
    for (const f of t.land) o.land.push(shp(f));
    for (const f of t.water) o.water.push(shp(f));
    for (const f of t.green) o.green.push(shp(f));
    for (const f of t.ground) { if (f.kind === 'construction') o.closed.push(shp(f)); else if (f.kind !== 'parking') o.paved.push(shp(f)); }
    const [bs, br, pi, fu] = await Promise.all([
      geo!.featuresInTile<any>(t, 'buildings'), geo!.featuresInTile<any>(t, 'bridges'), geo!.featuresInTile<any>(t, 'piers'),
      t.has('furniture') ? Promise.resolve(t.features<any>('furniture')) : Promise.resolve([] as any[]),
    ]);
    for (const b of bs) if (b.footprint?.length > 2 && (b.typology === 'worship' || /worship/.test(b.use ?? '') || /^(church|cathedral|chapel|temple|mosque|shrine)$/.test(b.type ?? ''))) (src.shrines ??= new Map()).set(b.id ?? b, b.footprint);
    if (!built(o, tx, tz)) for (const b of bs) {
      if (b.layer < 0) continue;
      const parts: any[] = b.parts?.length ? b.parts : [b];
      for (const p of parts) ((p.minHeight ?? 0) > 2.4 || b.type === 'roof' || b.type === 'carport' ? o.cover : o.buildings).push(shp(p));
    }
    for (const s of [...br, ...pi]) {
      if (s.form === 'area') o.decks.push(shp(s));
      else if (s.form === 'line' && /pier|foot|board/.test(String(s.kind))) o.deckLines.push({ pts: s.points, half: Math.max(1.2, num(s.width, 3) / 2) });
    }
    for (const f of fu) if (f.form === 'point') {
      if (!stops.size && /bus.?stop/.test(String(f.kind))) o.waiting.push({ x: f.x, z: f.z });
    }
    for (const f of stops.get(tx + '_' + tz) ?? []) o.waiting.push(f);
    for (const s of t.features<any>('structures')) if (s.form === 'area' && /linkway|shelter|canopy/.test(String(s.kind))) o.cover.push(shp(s));
    return o;
  };
  return src;
}
function roadTile(o: TileSrc, d: any, tx: number, tz: number) {
  const hit = (s: Shape) => { const b = bounds(s.ring); return b.maxX > tx * 256 && b.minX < tx * 256 + 256 && b.maxZ > tz * 256 && b.minZ < tz * 256 + 256; };
  safe(() => {
    const conv = (p: any): Shape => ({ ring: ring2(p.ring), holes: (p.holes ?? []).map(ring2) });
    for (const w of d.water ?? []) { const s = conv(w); if (hit(s)) o.water.push(s); }
    for (const b of d.buildings ?? []) { const s = conv(b); if (hit(s)) (b.minHeight > 2.4 ? o.cover : o.buildings).push(s); }
  }, undefined);
}

export function findDeck(src: CitySource, x: number, y: number, z: number, tol = 3): number | undefined {
  let best: number | undefined, bd = tol;
  for (const d of src.decks) {
    if (x < d.box.minX || x > d.box.maxX || z < d.box.minZ || z > d.box.maxZ || !inRing(x, z, d.ring)) continue;
    const h = d.y(x, z), q = Math.abs(h - y);
    if (q <= bd) { bd = q; best = h; }
  }
  return best;
}
/** Ground raised onto low landmark plinths. */
export function plinthFloor(src: CitySource, x: number, g: number, z: number): number {
  let y = g;
  for (let i = 0; i < src.decks.length; i++) {
    const d = src.decks[i], b = d.box;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || !inRing(x, z, d.ring)) continue;
    const h = d.y(x, z);
    if (h > y && h - g < 0.7) y = h;
  }
  return y;
}

/** While nothing draws road decks, keep their walkways and ramps on the visible ground. */
export function flattenDecks(src: CitySource) {
  for (const e of src.graph.edges) if (!e.landmark) for (let i = 1; i < e.pts.length; i += 3) e.pts[i] = NaN;
  src.deckY = undefined; src.raised = undefined;
  const load = src.loadTile;
  src.loadTile = async (x, z) => { const t = await load(x, z); t.drawn = undefined; t.shelters = undefined; return t; };
}
