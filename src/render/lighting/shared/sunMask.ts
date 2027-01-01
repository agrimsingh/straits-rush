/**
 * Baked sun shadow masks, such as canopy shadows rendered offline for a track's fixed sun.
 * Every lit surface that receives sun shadows multiplies the mask into its sun visibility.
 *
 * The mask lies on the horizontal plane y = groundY. A world point P maps to that plane along the sun:
 *   g = P.xz - (sun.xz / sun.y) * (P.y - groundY)
 * and from there into the rectangle spanned by `origin`, `axisU` and `axisV`:
 *   u = dot(g - origin, axisU) / |axisU|^2, v likewise.
 * Texel (0, 0) is the first in `data`; u runs along a row and v from row to row.
 */

export type XZ = readonly [number, number];

export interface SunMaskFrame {
  /** Unit direction toward the sun the mask was baked for. */
  sun: readonly [number, number, number];
  /** World height of the plane the mask lies on. */
  groundY: number;
  /** World xz of the corner at u = v = 0. */
  origin: XZ;
  /** Full edge of the mask along u and along v, in metres on the ground plane. Must be perpendicular. */
  axisU: XZ;
  axisV: XZ;
}

/** Which live tree casters a mask replaces. Tested at the root of each tree. */
export interface SunMaskCasters {
  /** Polygon in world xz. */
  polygon?: readonly XZ[];
  /** Exact roots [x, z, x, z, ...], matched within `tolerance` metres (default 0.5). */
  roots?: ArrayLike<number>;
  tolerance?: number;
  test?: (x: number, y: number, z: number) => boolean;
}

export interface SunMaskDesc extends SunMaskFrame {
  id: string;
  width: number;
  height: number;
  /** 1: visibility. 2: visibility, caster height. 4: RGBA with the same first two. */
  channels: 1 | 2 | 4;
  /** Row-major bytes. Visibility 255 is full sun, 0 full shade. Caster height 255 is `heightRange` metres above groundY. */
  data: Uint8Array | Uint8ClampedArray;
  /** Metres encoded by 255 in the height channel. Default 64. */
  heightRange?: number;
  /** Without a height channel, receivers higher than this above groundY stay lit. Default 6. */
  ceiling?: number;
  /** 0..1. Default 1. */
  strength?: number;
  /** Metres over which the mask fades in from its border. Default 2. */
  feather?: number;
  /** Trees and palms whose live casters are dropped while this mask is shown. */
  casters?: SunMaskCasters;
  /** Other objects whose live casting is switched off while this mask is shown. */
  objects?: readonly { castShadow: boolean }[];
}

export interface SunMaskEntry { desc: SunMaskDesc; excludes: ((x: number, y: number, z: number) => boolean) | null }

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;

/** Registry read by the sun system. */
export const sunMasks = {
  /** `?sunmask=0` or `?shadowfix=0` ignores every mask. */
  enabled: q?.get('sunmask') !== '0' && q?.get('shadowfix') !== '0',
  entries: new Set<SunMaskEntry>(),
  /** Masks currently shown, whose casters are excluded. */
  live: [] as SunMaskEntry[],
  /** Changes whenever the set of excluded casters changes. */
  version: 0,
};

/** Point on the mask plane that P projects to. */
export function sunMaskGround(f: SunMaskFrame, x: number, y: number, z: number): [number, number] {
  const h = y - f.groundY, k = h / f.sun[1];
  return [x - f.sun[0] * k, z - f.sun[2] * k];
}

/** Mask coordinates of a world point; inside the mask when both lie in 0..1. */
export function sunMaskUv(f: SunMaskFrame, x: number, y: number, z: number): [number, number] {
  const [gx, gz] = sunMaskGround(f, x, y, z), dx = gx - f.origin[0], dz = gz - f.origin[1];
  const [ux, uz] = f.axisU, [vx, vz] = f.axisV;
  return [(dx * ux + dz * uz) / (ux * ux + uz * uz), (dx * vx + dz * vz) / (vx * vx + vz * vz)];
}

/**
 * Column-major orthographic view-projection that renders casters straight into the mask, for bakers.
 * Clip x, y follow u, v; clip z runs from -1 at `top` metres above groundY to +1 at `bottom`.
 */
export function sunMaskMatrix(f: SunMaskFrame, top = 80, bottom = -10): number[] {
  const sx = f.sun[0] / f.sun[1], sz = f.sun[2] / f.sun[1];
  const row = ([ax, az]: XZ) => {
    const l2 = ax * ax + az * az, a = (2 * ax) / l2, b = (2 * az) / l2, c = -(a * sx + b * sz);
    return [a, c, b, -(a * f.origin[0] + b * f.origin[1]) - c * f.groundY - 1];
  };
  const k = 2 / (bottom - top);
  const R = [row(f.axisU), row(f.axisV), [0, k, 0, -1 - k * (f.groundY + top)], [0, 0, 0, 1]];
  return [0, 1, 2, 3].flatMap((c) => R.map((r) => r[c]!));
}

function inPolygon(p: readonly XZ[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i]!, [xj, zj] = p[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

function exclusion(c: SunMaskCasters | undefined): SunMaskEntry['excludes'] {
  if (!c || (!c.polygon && !c.roots && !c.test)) return null;
  const tol = c.tolerance ?? 0.5, cell = Math.max(2, tol * 2), grid = new Map<number, number[]>();
  const key = (i: number, j: number) => i * 100003 + j;
  if (c.roots) for (let n = 0; n + 1 < c.roots.length; n += 2) {
    const x = c.roots[n]!, z = c.roots[n + 1]!;
    for (let i = Math.floor((x - tol) / cell); i <= Math.floor((x + tol) / cell); i++) for (let j = Math.floor((z - tol) / cell); j <= Math.floor((z + tol) / cell); j++) {
      const k = key(i, j), l = grid.get(k);
      if (l) l.push(x, z); else grid.set(k, [x, z]);
    }
  }
  return (x, y, z) => {
    if (c.polygon && inPolygon(c.polygon, x, z)) return true;
    const l = grid.size ? grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) : undefined;
    if (l) for (let n = 0; n < l.length; n += 2) if ((l[n]! - x) ** 2 + (l[n + 1]! - z) ** 2 <= tol * tol) return true;
    return !!c.test?.(x, y, z);
  };
}

/** Register a mask. Returns a function that removes it. Safe to call before the renderer starts. */
export function addSunMask(desc: SunMaskDesc): () => void {
  if (desc.data.length < desc.width * desc.height * desc.channels) throw new Error(`sun mask ${desc.id}: data too short`);
  if (!(desc.sun[1] > 0.05)) throw new Error(`sun mask ${desc.id}: sun too low`);
  const e: SunMaskEntry = { desc, excludes: exclusion(desc.casters) };
  sunMasks.entries.add(e);
  return () => { sunMasks.entries.delete(e); };
}

/** True when a shown mask replaces the live caster of the tree rooted here. */
export function sunMaskExcludes(x: number, y: number, z: number): boolean {
  for (const e of sunMasks.live) if (e.excludes?.(x, y, z)) return true;
  return false;
}

/** Called by the sun system with the masks now shown. */
export function setLiveSunMasks(list: SunMaskEntry[]): void {
  const old = sunMasks.live;
  if (old.length === list.length && old.every((e, i) => e === list[i])) return;
  for (const e of old) if (!list.includes(e)) for (const o of e.desc.objects ?? []) o.castShadow = true;
  for (const e of list) if (!old.includes(e)) for (const o of e.desc.objects ?? []) o.castShadow = false;
  sunMasks.live = list;
  sunMasks.version++;
}
