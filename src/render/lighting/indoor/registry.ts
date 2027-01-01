import { Color } from 'three';
import type { ColorRepresentation, Vector3Like } from 'three';
import { registeredLights } from '../shared/hooks';
import { indoorKind } from './profiles';
import type { IndoorKind, IndoorLook } from './profiles';

type V3 = { x: number; y: number; z: number };

export interface IndoorSpaceDesc {
  /** Profile to use. Venue kind strings such as 'food-court' are accepted. */
  kind: IndoorKind | (string & {});
  /** Adjustments on top of the profile. */
  look?: Partial<IndoorLook>;
  /** World-space footprint in xz. With `box` or `contains`, the space activates by itself. */
  polygon?: readonly (readonly [number, number])[];
  /** World-space box [minX, minY, minZ, maxX, maxY, maxZ]. */
  box?: readonly [number, number, number, number, number, number];
  /** Vertical extent for `polygon`. */
  minY?: number;
  maxY?: number;
  /** Metres outside the footprint over which the look fades in. Default 2. */
  feather?: number;
  /** Custom test returning 0..1 for a camera position. */
  contains?: (p: Vector3Like) => number | boolean;
  /** Higher wins where spaces overlap. Default 0. */
  priority?: number;
}

export interface IndoorSpace {
  /** Manual weight 0..1 for spaces without bounds, or a multiplier for bounded ones. */
  weight: number;
  /** Live adjustments; edit fields in place. */
  look: Partial<IndoorLook>;
  release(): void;
}

export interface IndoorFixtureDesc {
  /** World position of the fitting, or one end of a strip. */
  position: Vector3Like;
  /** Other end of a strip light. */
  to?: Vector3Like;
  color?: ColorRepresentation;
  /** Relative strength. 1 is an ordinary ceiling fitting. */
  strength?: number;
  /** Reach of its light in metres. Default 6. */
  range?: number;
  /** 0..1 how strongly it throws downward. Default 0.6. */
  focus?: number;
}

interface Space { desc: IndoorSpaceDesc; kind: IndoorKind; handle: IndoorSpace; bounded: boolean }
export interface Fixture { a: V3; b: V3; color: [number, number, number]; strength: number; range: number; focus: number }

const spaces: Space[] = [];
const fixtureSets = new Set<Fixture[]>();
let fixtureVersion = 0;

/** Global controls for the indoor stage. */
export const indoorSettings = {
  enabled: true,
  /** Seconds for transitions at entrances. */
  transition: 1.2,
  /** Also treat registered `interior` local lights as fixtures. */
  useLocalLights: true,
};

/** Declares an interior. Returns a handle; call `release()` when the content unloads. */
export function addIndoorSpace(desc: IndoorSpaceDesc): IndoorSpace {
  const bounded = !!(desc.polygon?.length || desc.box || desc.contains);
  const handle: IndoorSpace = {
    weight: bounded ? 1 : 0,
    look: { ...desc.look },
    release() { const i = spaces.indexOf(s); if (i >= 0) spaces.splice(i, 1); },
  };
  const s: Space = { desc, kind: indoorKind(desc.kind), handle, bounded };
  spaces.push(s);
  spaces.sort((p, q) => (q.desc.priority ?? 0) - (p.desc.priority ?? 0));
  return handle;
}

const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);

/** Distance outside a polygon, 0 inside. */
function outside(poly: readonly (readonly [number, number])[], x: number, z: number): number {
  let inside = false, best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j]!, [bx, bz] = poly[i]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? clamp01(((x - ax) * ex + (z - az) * ez) / l2) : 0;
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return inside ? 0 : best;
}

export function spaceWeight(d: IndoorSpaceDesc, p: Vector3Like): number {
  if (d.contains) { const v = d.contains(p); return typeof v === 'boolean' ? +v : clamp01(v); }
  const f = Math.max(d.feather ?? 2, 1e-3);
  if (d.box) {
    const [x0, y0, z0, x1, y1, z1] = d.box;
    if (p.y < y0 || p.y > y1) return 0;
    return clamp01(1 - Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(z0 - p.z, 0, p.z - z1)) / f);
  }
  if (d.polygon?.length) {
    if (p.y < (d.minY ?? -Infinity) || p.y > (d.maxY ?? Infinity)) return 0;
    return clamp01(1 - outside(d.polygon, p.x, p.z) / f);
  }
  return 1;
}

const tmp = new Color();
function tint(c: ColorRepresentation | undefined, def: [number, number, number]): [number, number, number] {
  if (c === undefined) return def;
  tmp.set(c);
  const l = Math.max(0.2126 * tmp.r + 0.7152 * tmp.g + 0.0722 * tmp.b, 1e-3);
  return [tmp.r / l, tmp.g / l, tmp.b / l];
}
const WARM: [number, number, number] = [1.06, 0.99, 0.9];
const copy = (p: Vector3Like): V3 => ({ x: p.x, y: p.y, z: p.z });

/** Merges fittings that crowd one 4 m cell, so a dense ceiling grid still covers the room. */
function cluster(list: Fixture[]): Fixture[] {
  if (list.length <= 24) return list;
  const cells = new Map<string, Fixture[]>();
  for (const f of list) {
    const k = `${Math.floor((f.a.x + f.b.x) / 8)},${Math.floor((f.a.y + f.b.y) / 6)},${Math.floor((f.a.z + f.b.z) / 8)}`;
    const c = cells.get(k);
    if (c) c.push(f); else cells.set(k, [f]);
  }
  return [...cells.values()].map((c) => {
    if (c.length === 1) return c[0]!;
    const avg = (g: (f: Fixture) => number) => c.reduce((s, f) => s + g(f), 0) / c.length;
    const a = { x: avg((f) => (f.a.x + f.b.x) / 2), y: avg((f) => (f.a.y + f.b.y) / 2), z: avg((f) => (f.a.z + f.b.z) / 2) };
    return {
      a, b: a, color: [avg((f) => f.color[0]), avg((f) => f.color[1]), avg((f) => f.color[2])] as [number, number, number],
      strength: avg((f) => f.strength) * Math.min(1.6, Math.sqrt(c.length)), range: Math.min(40, avg((f) => f.range) + 1), focus: avg((f) => f.focus),
    };
  });
}

/** Registers light fittings that shape falloff and bounce on high and ultra. Returns a release. */
export function addIndoorFixtures(list: readonly IndoorFixtureDesc[]): () => void {
  const set = cluster(list.map((d): Fixture => ({
    a: copy(d.position), b: copy(d.to ?? d.position), color: tint(d.color, WARM),
    strength: Math.max(0, d.strength ?? 1), range: Math.min(40, Math.max(0.5, d.range ?? 6)), focus: clamp01(d.focus ?? 0.6),
  })));
  fixtureSets.add(set); fixtureVersion++;
  return () => { if (fixtureSets.delete(set)) fixtureVersion++; };
}

let localCache: Fixture[] = [], localSeen = -1;
function localFixtures(): Fixture[] {
  if (!indoorSettings.useLocalLights) return [];
  const { version, batches } = registeredLights();
  if (version !== localSeen) {
    localSeen = version; localCache = [];
    for (const b of batches) for (const d of b) {
      if (d.preset !== 'interior') continue;
      const a = copy(d.position);
      localCache.push({ a, b: a, color: tint(d.color, WARM), strength: 0.7 * (d.gain ?? 1), range: Math.min(14, Math.max(3, (d.range ?? 12) * 0.6)), focus: 0.5 });
    }
  }
  return localCache;
}

export function fixturesVersion(): string { return `${fixtureVersion}:${indoorSettings.useLocalLights ? registeredLights().version : -1}`; }

/** The `max` fixtures nearest to p, with a fade for those near the cutoff so selection never pops. */
export function nearestFixtures(p: Vector3Like, max: number, radius = 30): { f: Fixture; fade: number }[] {
  const found: { f: Fixture; d: number }[] = [];
  const consider = (f: Fixture) => {
    const x = (f.a.x + f.b.x) / 2 - p.x, y = (f.a.y + f.b.y) / 2 - p.y, z = (f.a.z + f.b.z) / 2 - p.z;
    if (Math.abs(y) > 8) return;
    const d = Math.hypot(x, y * 2, z);
    if (d < radius) found.push({ f, d });
  };
  for (const s of fixtureSets) s.forEach(consider);
  localFixtures().forEach(consider);
  found.sort((a, b) => a.d - b.d);
  const cut = Math.min(radius, found[max]?.d ?? radius);
  return found.slice(0, max).map(({ f, d }) => ({ f, fade: clamp01((cut - d) / 4) }));
}

/** Mean fixture pool around p, matching the shaping shader, so pools redistribute light without dimming the frame. */
export function meanPool(list: readonly { f: Fixture; fade: number }[], p: Vector3Like, fwd: Vector3Like): number {
  let sum = 0, n = 0;
  for (const ahead of [3, 7, 12]) for (const side of [-3, 0, 3]) {
    const x = p.x + fwd.x * ahead - fwd.z * side, y = p.y - 1.2, z = p.z + fwd.z * ahead + fwd.x * side;
    let e = 0;
    for (const { f, fade } of list) {
      const ax = f.b.x - f.a.x, ay = f.b.y - f.a.y, az = f.b.z - f.a.z;
      const t = clamp01(((x - f.a.x) * ax + (y - f.a.y) * ay + (z - f.a.z) * az) / Math.max(ax * ax + ay * ay + az * az, 1e-4));
      const dx = f.a.x + ax * t - x, dy = f.a.y + ay * t - y, dz = f.a.z + az * t - z;
      const l2 = dx * dx + dy * dy + dz * dz + 1e-3, r2 = f.range * f.range, win = clamp01(1 - l2 / r2);
      const down = 1 + (clamp01((dy / Math.sqrt(l2)) * 1.2 + 0.1) - 1) * f.focus;
      e += (f.strength * fade * win * win * down * 0.7) / (1 + l2 / (0.15 * r2));
    }
    sum += e / (e + 0.35); n++;
  }
  return sum / n;
}

// ---------- detection of existing content ----------

/** Structural view of the game context; every part is optional. */
export interface IndoorHost {
  env?: { indoorBy?: Record<string, number> };
  params?: { raw?: URLSearchParams };
  services?: { get(name: string): any };
}
interface Station { id: string; pos?: Vector3Like; interior?: boolean }
interface Venue { id: string; kind: string; arrival?: { pos: Vector3Like }; loaded?: boolean }

export interface IndoorPresence { kind: IndoorKind; weight: number; look?: Partial<IndoorLook>; id: string }

/** Works out which interior the camera is in. Returns null outdoors. */
export class IndoorDetector {
  private venues: Venue[] = [];
  private age = Infinity;
  private stations: Station[] = [];
  private stationAge = Infinity;

  constructor(private host?: IndoorHost) {}

  private list(svc: { list?(): Venue[] }, dt: number): Venue[] {
    this.age += dt;
    if (this.age > 1 && svc.list) { this.venues = svc.list(); this.age = 0; }
    return this.venues;
  }

  /** The walkable station around p; free cameras have no player location to ask. */
  private stationAt(svc: { stations?(): Station[] } | undefined, p: Vector3Like, dt: number): string | null {
    this.stationAge += dt;
    if (this.stationAge > 5 && svc?.stations) { this.stations = svc.stations().filter((s) => s.interior && s.pos); this.stationAge = 0; }
    let best: string | null = null, bd = 220;
    for (const s of this.stations) {
      const d = Math.hypot(s.pos!.x - p.x, s.pos!.z - p.z);
      if (d < bd) { bd = d; best = s.id; }
    }
    return best;
  }

  detect(p: Vector3Like, indoor: number, dt: number): IndoorPresence | null {
    for (const s of spaces) {
      const w = clamp01(s.handle.weight) * (s.bounded ? spaceWeight(s.desc, p) : 1);
      if (w > 0) return { kind: s.kind, weight: w, look: s.handle.look, id: `space:${spaces.indexOf(s)}` };
    }
    const svc = this.host?.services;
    const enc = clamp01(indoor);
    const venues = svc?.get('interiors') as { current?(): string | null; list?(): Venue[] } | undefined;
    const cur = venues?.current?.();
    if (cur && venues) {
      let v = this.list(venues, dt).find((q) => q.id === cur);
      if (!v) { this.age = Infinity; v = this.list(venues, dt).find((q) => q.id === cur); }
      // Being inside the venue counts fully, whatever enclosure its walk space reports.
      return { kind: indoorKind(v?.kind), weight: 1, id: cur };
    }
    if (enc <= 0) return null;

    const by = this.host?.env?.indoorBy;
    const space = (svc?.get('explore') as { player?(): { space?: string | null } } | undefined)?.player?.()?.space ?? '';
    const transit = svc?.get('transit') as { where?(): { station: string | null; train: string | null } | null; stations?(): Station[] } | undefined;
    const where = transit?.where?.();
    if ((by?.transit ?? 0) > 0 || space.startsWith('transit:') || where?.station || where?.train) {
      const id = where?.train ? 'train' : where?.station ?? this.stationAt(transit, p, dt) ?? 'transit';
      return { kind: 'station', weight: enc, id };
    }

    if (venues) {
      // Doorways report partial enclosure just outside the venue's own bounds.
      let best: Venue | undefined, bd = 120;
      for (const v of this.list(venues, dt)) {
        if (v.id === space) { best = v; break; }
        const a = v.arrival?.pos;
        if (!v.loaded || !a || Math.abs(a.y - p.y) > 20) continue;
        const d = Math.hypot(a.x - p.x, a.z - p.z);
        if (d < bd) { bd = d; best = v; }
      }
      if (best) return { kind: indoorKind(best.kind), weight: enc, id: best.id };
    }
    return { kind: 'generic', weight: enc, id: 'generic' };
  }
}
