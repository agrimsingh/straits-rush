// Plain-data math shared by sim and rendering. No three.js here.
export interface Vec3 { x: number; y: number; z: number }
export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const cloneV = (v: Vec3): Vec3 => ({ x: v.x, y: v.y, z: v.z });
export const setV = (o: Vec3, x: number, y: number, z: number): Vec3 => { o.x = x; o.y = y; o.z = z; return o; };
export const copyV = (o: Vec3, v: Vec3): Vec3 => setV(o, v.x, v.y, v.z);
export const lenV = (v: Vec3) => Math.hypot(v.x, v.y, v.z);
export const distV = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const dist2D = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Forward unit vector on the XZ plane for a heading. */
export const forwardX = (h: number) => -Math.sin(h);
export const forwardZ = (h: number) => -Math.cos(h);
/** Right-hand unit vector (driver's right) for a heading. */
export const rightX = (h: number) => Math.cos(h);
export const rightZ = (h: number) => -Math.sin(h);
/** Heading that faces along (dx, dz). */
export const headingFrom = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
};
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerpAngle = (a: number, b: number, t: number) => a + wrapAngle(b - a) * t;
export const damp = (a: number, b: number, lambda: number, dt: number) => lerp(a, b, 1 - Math.exp(-lambda * dt));
/** Left-hand unit vector (driver's left). Positive lateral offsets follow this. */
export const leftX = (h: number) => -Math.cos(h);
export const leftZ = (h: number) => Math.sin(h);
