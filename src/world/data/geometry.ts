import { pointInRing, ringBounds, tileId, tileOf, type Rect2, type TileId } from "../../core/geo";
import { unreachable } from "./assert";
import type { AreaShape, Feature, Vec2 } from "./types";

export const tileIdAt = (x: number, z: number): TileId => tileId(...tileOf(x, z));

export function distanceToBounds(b: Rect2, x: number, z: number): number {
  return Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
}

/** Area in m² of a closed ring. */
export function ringArea(r: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return Math.abs(s) / 2;
}
export function shapeArea(s: AreaShape): number {
  return s.holes.reduce((a, h) => a - ringArea(h), ringArea(s.footprint));
}

export function inShape(s: AreaShape, x: number, z: number): boolean {
  return pointInRing(x, z, s.footprint) && !s.holes.some((h) => pointInRing(x, z, h));
}

/**
 * Merge triangulated shapes into fresh, tile-local arrays ready for `MeshData`.
 * `y` is a constant or a sampler in world coordinates.
 */
export function surfacesToMesh(shapes: Iterable<AreaShape>, origin: Rect2, y: number | ((x: number, z: number, s: AreaShape) => number) = 0):
  { positions: Float32Array; normals: Float32Array; indices: Uint32Array } {
  const list = [...shapes].filter((s) => s.triangles.length);
  let nv = 0, ni = 0;
  for (const s of list) { nv += s.footprint.length + s.holes.reduce((n, h) => n + h.length, 0); ni += s.triangles.length; }
  const positions = new Float32Array(nv * 3), normals = new Float32Array(nv * 3), indices = new Uint32Array(ni);
  let v = 0, k = 0;
  for (const s of list) {
    for (let i = 0; i < s.triangles.length; i++) indices[k++] = s.triangles[i] + v;
    for (const r of s.holes.length ? [s.footprint, ...s.holes] : [s.footprint]) for (const [x, z] of r) {
      positions[3 * v] = x - origin.minX;
      positions[3 * v + 1] = typeof y === "number" ? y : y(x, z, s);
      positions[3 * v + 2] = z - origin.minZ;
      normals[3 * v++ + 1] = 1;
    }
  }
  return { positions, normals, indices };
}

/** True when edge a-b lies on the tile border, i.e. was likely made by clipping. */
export function isTileSeam(a: Vec2, b: Vec2, t: Rect2): boolean {
  return (a[0] === b[0] && (a[0] === t.minX || a[0] === t.maxX)) || (a[1] === b[1] && (a[1] === t.minZ || a[1] === t.maxZ));
}

/** Closest point on a polyline. */
export function nearestOnLine(pts: readonly Vec2[], x: number, z: number): { x: number; z: number; dist: number; along: number } {
  let best = { x: pts[0][0], z: pts[0][1], dist: Infinity, along: 0 }, acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, l2 = dx * dx + dz * dz, l = Math.sqrt(l2);
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.dist) best = { x: px, z: pz, dist: d, along: acc + l * t };
    acc += l;
  }
  return best;
}

export function featureBounds(f: Feature): Rect2 | null {
  switch (f.form) {
    case "area": return ringBounds(f.footprint);
    case "line": return ringBounds(f.points);
    case "point": return { minX: f.x, minZ: f.z, maxX: f.x, maxZ: f.z };
    case "none": return null;
    default: return unreachable(f, "feature");
  }
}

/** Distance from a point to a feature (0 inside an area). */
export function featureDistance(f: Feature, x: number, z: number): number {
  switch (f.form) {
    case "area": return inShape(f, x, z) ? 0 : nearestOnLine([...f.footprint, f.footprint[0]], x, z).dist;
    case "line": return nearestOnLine(f.points, x, z).dist;
    case "point": return Math.hypot(f.x - x, f.z - z);
    case "none": return Infinity;
    default: return unreachable(f, "feature");
  }
}
