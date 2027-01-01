// Editing operations on a TrackSpec. No DOM.
import { normPoint } from '../../../src/sim/track/layout';
import type { AtDef, ControlPoint, ControlPointDef, Track, TrackData, TrackSpec } from '../../../src/sim/track';

export type FeatureKind = 'boostPads' | 'ramps' | 'itemRows';
export const FEATURES: FeatureKind[] = ['boostPads', 'ramps', 'itemRows'];
export const FEATURE_LABEL: Record<FeatureKind, string> = { boostPads: 'Boost pad', ramps: 'Ramp', itemRows: 'Item row' };

export type Sel = { type: 'point'; path: string; i: number } | { type: 'feature'; kind: FeatureKind; extra: boolean; i: number };

export const r1 = (v: number) => Math.round(v * 10) / 10;
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export function parseSpec(text: string): TrackSpec {
  const s = JSON.parse(text);
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('Expected a track object');
  const pts = Array.isArray(s.main) ? s.main : s.main?.points;
  if (!Array.isArray(pts) || pts.length < 2) throw new Error('The track needs main points');
  s.id ??= 'untitled';
  s.name ??= s.id;
  return s as TrackSpec;
}

export function newSpec(x = 0, z = 0): TrackSpec {
  return { id: 'new-track', name: 'New track', laps: 3, defaults: { width: 18 }, smooth: { autoBank: 0 },
    main: { points: [{ x, z, lift: 0 }, { x, z: z - 300 }, { x: x + 250, z: z - 300 }, { x: x + 250, z }] } };
}

export function pathIds(s: TrackSpec): string[] { return ['main', ...(s.branches ?? []).map((b) => b.id)]; }

/** The live point list of a path. */
export function pointsOf(s: TrackSpec, path: string): ControlPoint[] {
  if (path === 'main') return Array.isArray(s.main) ? s.main : s.main.points;
  const b = s.branches?.find((q) => q.id === path);
  return b ? (b.points ??= []) : [];
}

export const pointAt = (s: TrackSpec, path: string, i: number): ControlPointDef | undefined => { const p = pointsOf(s, path)[i]; return p && normPoint(p); };

/** Mutable object form of a point. */
export function editPoint(s: TrackSpec, path: string, i: number): ControlPointDef {
  const l = pointsOf(s, path);
  return (l[i] = normPoint(l[i])) as ControlPointDef;
}

export function setField(o: object, key: string, v: unknown) {
  const r = o as Record<string, unknown>;
  if (v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v))) delete r[key];
  else r[key] = v;
}

/** Insert a point on the nearest segment, or append on an open path beyond its ends. Returns its index. */
export function insertPoint(s: TrackSpec, path: string, x: number, z: number, ends?: [number, number][]): number {
  const l = pointsOf(s, path), P = l.map(normPoint);
  const closed = path === 'main' && s.closed !== false;
  const chain: [number, number][] = P.map((p) => [p.x, p.z]);
  let lead = 0;
  if (ends) { chain.unshift(ends[0]); chain.push(ends[1]); lead = 1; }
  let at = l.length, best = Infinity;
  const n = closed ? chain.length : chain.length - 1;
  for (let i = 0; i < n; i++) {
    const [ax, az] = chain[i], [bx, bz] = chain[(i + 1) % chain.length];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; at = i + 1 - lead; if (!ends && !closed && ((i === 0 && t === 0) || (i === n - 1 && t === 1))) at = t === 0 ? 0 : l.length; }
  }
  const near = P[Math.max(0, Math.min(P.length - 1, at - 1))];
  const p: ControlPointDef = { x: r1(x), z: r1(z) };
  if (near?.y !== undefined && near.lift === undefined) p.y = near.y;
  l.splice(at, 0, p);
  return at;
}

/** Whether anything in the spec refers to an anchor id. */
export function usesAnchor(s: TrackSpec, id: string): boolean {
  let hit = false;
  const walk = (v: unknown, key: string) => {
    if (hit || key === 'meta') return;
    if (typeof v === 'string') { if (v === id && ['at', 'from', 'to', 'start', 'finish', 'lookAt', 'apex', 'boostAt', 'sectors', 'checkpoints', 'respawns'].includes(key)) hit = true; }
    else if (Array.isArray(v)) v.forEach((q) => walk(q, key));
    else if (v && typeof v === 'object') for (const [k, q] of Object.entries(v)) walk(q, k);
  };
  walk(s, '');
  return hit;
}

/** Returns an error message when the point can't go. */
export function deletePoint(s: TrackSpec, path: string, i: number): string | null {
  const l = pointsOf(s, path), p = pointAt(s, path, i);
  if (!p) return 'No such point';
  const min = path !== 'main' ? 0 : s.closed === false ? 2 : 3;
  if (l.length <= min) return `This path needs at least ${min} points`;
  if (p.id && usesAnchor(s, p.id)) return `"${p.id}" is used as an anchor elsewhere in the track`;
  l.splice(i, 1);
  return null;
}

export function featureList(s: TrackSpec, kind: FeatureKind, extra: boolean): AtDef[] {
  if (extra) return ((s.extra ??= {})[kind as 'boostPads'] ??= []) as AtDef[];
  return (s[kind] ??= []) as AtDef[];
}

/** Add a feature. While the track generates that kind automatically it goes into `extra`, keeping the generated ones. */
export function addFeature(s: TrackSpec, kind: FeatureKind, path: string, at: number, offset: number): Sel {
  const extra = kind !== 'ramps' && !s[kind];
  const l = featureList(s, kind, extra);
  const f: AtDef = { at: r1(at) };
  if (path !== 'main') f.path = path;
  if (kind !== 'itemRows' && Math.abs(offset) >= 0.5) f.offset = r1(offset);
  l.push(f);
  return { type: 'feature', kind, extra, i: l.length - 1 };
}

export interface Placed { kind: FeatureKind; id: string; path: number; s: number; offset: number; width: number; length: number; sel: Sel | null; auto: boolean; group?: string; double?: number }

const PREFIX: Record<FeatureKind, [string, string]> = { boostPads: ['pad', 'xpad'], ramps: ['ramp', 'ramp'], itemRows: ['row', 'xrow'] };

/** Compiled features matched back to their authored entries, using the ids the compiler assigns. */
export function placed(s: TrackSpec, d: TrackData): Placed[] {
  const out: Placed[] = [];
  const match = (kind: FeatureKind, items: Omit<Placed, 'kind' | 'sel'>[]) => {
    const byId = new Map<string, Sel>();
    for (const extra of [false, true]) {
      const l = ((extra ? s.extra?.[kind as 'boostPads'] : s[kind]) ?? []) as (AtDef & { group?: string })[];
      l.forEach((f, i) => {
        const path = f.path ?? 'main', g = f.group ?? `${PREFIX[kind][extra ? 1 : 0]}${i + 1}`;
        const id = f.id ?? (kind === 'itemRows' && path !== 'main' ? `${g}-${path}` : g);
        if (!byId.has(id)) byId.set(id, { type: 'feature', kind, extra, i });
      });
    }
    for (const q of items) out.push({ ...q, kind, sel: q.auto ? null : byId.get(q.id) ?? null });
  };
  match('boostPads', d.pads.filter((p) => p.kind === 'boostPad'));
  match('ramps', d.ramps);
  match('itemRows', d.itemRows.map((r) => {
    const o = r.boxes.map((b) => b.offset), lo = Math.min(...o), hi = Math.max(...o), dbl = r.boxes.findIndex((b) => b.double);
    return { id: r.id, path: r.path, s: r.s, offset: o.length ? (lo + hi) / 2 : 0, width: o.length ? hi - lo + 3 : 3, length: 3, auto: r.auto, group: r.group, double: dbl < 0 ? undefined : dbl };
  }));
  return out;
}

/** Replace automatic placement of one kind with an editable copy of what was generated. */
export function freezeAuto(s: TrackSpec, kind: 'boostPads' | 'itemRows', d: TrackData) {
  if (s[kind]) return;
  const gen = placed(s, d).filter((q) => q.kind === kind && q.auto && !q.id.endsWith('-boost'));
  const list: AtDef[] = gen.map((q) => {
    const f: AtDef & { group?: string; double?: number } = { at: r1(q.s) };
    if (q.path) f.path = d.paths[q.path].id;
    if (kind === 'boostPads') f.offset = r1(q.offset);
    else { f.group = q.group; if (q.double !== undefined) f.double = q.double; }
    return f;
  });
  s[kind] = [...list, ...(s.extra?.[kind] ?? [])];
  if (s.extra) { delete s.extra[kind]; if (!Object.keys(s.extra).length) delete s.extra; }
}

export function deleteFeature(s: TrackSpec, sel: Extract<Sel, { type: 'feature' }>) {
  const l = featureList(s, sel.kind, sel.extra);
  l.splice(sel.i, 1);
  if (sel.extra && !l.length && s.extra) { delete s.extra[sel.kind as 'boostPads']; if (!Object.keys(s.extra).length) delete s.extra; }
}

export function nearest(t: Track, x: number, z: number) {
  let best = { path: 0, s: 0, offset: 0, dist: Infinity };
  for (const p of t.data.paths) for (const m of p.samples) {
    const dx = x - m.pos.x, dz = z - m.pos.z, dist = Math.hypot(dx, dz) + (m.overlap ? 3 : 0);
    if (dist < best.dist) best = { path: p.index, s: m.s, offset: dx * m.left.x + dz * m.left.z, dist };
  }
  return best;
}

export class History {
  private past: string[] = [];
  private future: string[] = [];
  constructor(public spec: TrackSpec) {}
  push() { this.past.push(JSON.stringify(this.spec)); if (this.past.length > 100) this.past.shift(); this.future = []; }
  undo() { const p = this.past.pop(); if (!p) return false; this.future.push(JSON.stringify(this.spec)); this.spec = JSON.parse(p); return true; }
  redo() { const p = this.future.pop(); if (!p) return false; this.past.push(JSON.stringify(this.spec)); this.spec = JSON.parse(p); return true; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}

/** JSON with short arrays and leaf objects kept on one line. */
export function format(v: unknown, ind = ''): string {
  const flat = JSON.stringify(v);
  if (v === null || typeof v !== 'object' || flat.length + ind.length < 110) return flat;
  const n = ind + ' ';
  if (Array.isArray(v)) return `[\n${v.map((q) => n + format(q, n)).join(',\n')}\n${ind}]`;
  return `{\n${Object.entries(v).filter(([, q]) => q !== undefined).map(([k, q]) => `${n}${JSON.stringify(k)}: ${format(q, n)}`).join(',\n')}\n${ind}}`;
}
