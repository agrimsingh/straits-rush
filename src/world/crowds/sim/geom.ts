/** Small geometry helpers. No allocation in the hot paths. */
export type R2 = ReadonlyArray<readonly [number, number]>;
export interface Box { minX: number; minZ: number; maxX: number; maxZ: number }

export const TAU = Math.PI * 2;
export function wrap(a: number) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}
export const headingOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function hash32(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b); n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return (n ^ (n >>> 16)) >>> 0;
}
export const hash01 = (n: number) => hash32(n) / 4294967296;

export function bounds(r: R2): Box {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const p of r) { if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1]; }
  return { minX, minZ, maxX, maxZ };
}
export function inRing(x: number, z: number, r: R2): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
export function ringArea(r: R2) {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return Math.abs(s / 2);
}
export function segDist2(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  let t = l > 0 ? ((x - ax) * dx + (z - az) * dz) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = x - ax - dx * t, ez = z - az - dz * t;
  return ex * ex + ez * ez;
}
export function edgeDist(x: number, z: number, r: R2) {
  let d = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const q = segDist2(x, z, r[j][0], r[j][1], r[i][0], r[i][1]); if (q < d) d = q; }
  return Math.sqrt(d);
}
export function circle(x: number, z: number, r: number, n = 12): [number, number][] {
  const o: [number, number][] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU; o.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
  return o;
}
export function boxDist(b: Box, x: number, z: number) {
  const dx = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0, dz = z < b.minZ ? b.minZ - z : z > b.maxZ ? z - b.maxZ : 0;
  return Math.sqrt(dx * dx + dz * dz);
}
