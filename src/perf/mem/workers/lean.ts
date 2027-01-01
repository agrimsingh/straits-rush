/**
 * Limits for the caches that road tile workers fill. Off until a worker is told the saving is on,
 * so the main thread and unit tests keep the original limits.
 */
export interface SurfaceLimits {
  /** Generated road and junction sources kept before they are dropped. */
  sources: number;
  /** 16 m cells of ground pieces kept. */
  cells: number;
  /** 8 m cells of carriageway pieces kept. */
  asphalt: number;
  /** 32 m cells of pieces on every level kept. */
  levels: number;
  /** Share of the oldest entries dropped at the limit; 1 drops all. */
  drop: number;
}

export const FULL_SURFACE: SurfaceLimits = { sources: 900, cells: 24000, asphalt: 60000, levels: 600, drop: 1 };
export const LEAN_SURFACE: SurfaceLimits = { sources: 300, cells: 1280, asphalt: 5120, levels: 100, drop: 0.5 };

export const lean = { on: false, surface: FULL_SURFACE };

export function setLean(on: boolean) {
  lean.on = on;
  lean.surface = on ? LEAN_SURFACE : FULL_SURFACE;
}

/** Make room in a cache filled `group` entries at a time, oldest first. */
export function evict(m: Map<number, unknown>, group = 1) {
  const share = lean.surface.drop;
  if (share >= 1) { m.clear(); return; }
  let n = Math.ceil((m.size * share) / group) * group;
  for (const k of m.keys()) { if (n-- <= 0) break; m.delete(k); }
}

/** City caches that are cheap to rebuild and hold nothing but derived lookups. */
const REBUILDABLE = ['ground.obstacles', 'ground.roads', 'kit.drivable'];
const IDLE_MS = 10000;
const releases = new Set<() => void>();
let idle: ReturnType<typeof setTimeout> | undefined;

/** Register caches to drop once a lean worker goes quiet. */
export function onIdle(release: () => void) { if (lean.on) releases.add(release); }

/** Drop rebuildable caches now. */
export function releaseIdle(cache?: Map<string, unknown>) {
  clearTimeout(idle);
  for (const r of releases) r();
  if (cache) for (const k of REBUILDABLE) cache.delete(k);
}

/** Call after each job in a lean worker. */
export function releaseWhenIdle(cache: Map<string, unknown>) {
  if (!lean.on) return;
  clearTimeout(idle);
  idle = setTimeout(() => releaseIdle(cache), IDLE_MS);
}
