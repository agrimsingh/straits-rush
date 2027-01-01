// Opt-in distribution of a road luminaire: a flattened pool stretched along the road and thrown
// across it, with less light on walls above the first storey.

export interface RoadThrow {
  /** Horizontal unit direction from the lamp across the road. */
  fx: number; fz: number;
  /** Mounting height above the road in metres. */
  height: number;
  /** Metres from the lamp to the middle of the pool, across the road. */
  shift: number;
  /** Half extents of the pool in metres: further across, back toward the kerb, and along the road. */
  front: number; back: number; along: number;
}

/**
 * core: output under the lamp. flat: how far inverse-square falloff is undone (1.5 is fully even).
 * tail: share of the stock curve left outside the pool. edge0..edge1: soft rim of the pool.
 * low..high: heights over which light eases to `wall` of the stock curve.
 */
export const THROW = { core: 0.42, flat: 1.45, tail: 0.5, edge0: 0.9, edge1: 1.7, low: 3, high: 7, wall: 0.35, side: 0.8 };

const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const f = (v: number) => v.toFixed(3);
const ext = (v: number) => Math.min(60, Math.max(1, v));
const pair = (a: number, b: number) => Math.round(a * 16) * 128 + b;

export function makeThrow(t: { x: number; z: number; height: number; shift: number; front: number; back: number; along: number }): RoadThrow | undefined {
  const len = Math.hypot(t.x, t.z);
  if (!(len > 1e-6) || !(t.height > 0)) return undefined;
  return { fx: t.x / len, fz: t.z / len, height: Math.max(2, t.height), shift: Math.min(30, Math.max(0, t.shift)), front: ext(t.front), back: ext(t.back), along: ext(t.along) };
}

/** Packs into C.w and K.xyz of a road light. A negative K.y marks the record. */
export function packThrow(buf: Float32Array, o: number, t: RoadThrow): void {
  buf[o + 11] = Math.atan2(t.fz, t.fx);
  buf[o + 12] = t.height;
  buf[o + 13] = -pair(t.back, t.front);
  buf[o + 14] = pair(t.shift, t.along);
}

/** Normalised distance from the middle of the pool at offset (ox, oz) from the lamp. */
export function throwDist(t: RoadThrow, ox: number, oz: number): number {
  const u = ox * t.fx + oz * t.fz - t.shift, v = oz * t.fx - ox * t.fz;
  return Math.hypot(u / (u > 0 ? t.front : t.back), v / t.along);
}

/** Emission replacing the stock road curve `stock`. (dx, dy, dz) runs from receiver to light. Mirrors srCityThrow. */
export function throwBeam(t: RoadThrow, stock: number, dx: number, dy: number, dz: number, ny: number, win = 1): number {
  const up = t.height - dy, m = 1 - sstep(THROW.edge0, THROW.edge1, throwDist(t, -dx, -dz));
  const r = 1 + Math.min(9, (dx * dx + dz * dz) / (t.height * t.height));
  const g = sstep(0.4, 0.85, ny);
  // the pool holds on further into the range window than the stock curve
  const ground = Math.max(Math.min(16, (THROW.core * r ** THROW.flat * m) / Math.max(win, 0.35)), stock * THROW.tail);
  const side = Math.max(THROW.side * Math.sqrt(r) * m, stock * 0.7);
  const near = side + (ground - side) * g, far = stock * THROW.wall;
  return far + (near - far) * (1 - sstep(THROW.low, THROW.high, up)) * sstep(-8, -3, up);
}

export const THROW_GLSL = /* glsl */ `
// Shaped road luminaire. C.w: heading; K.x: height; -K.y: back and front reach; K.z: shift and reach along.
float srCityThrow(vec4 C, vec4 K, vec3 d, float ny, float stock, float win) {
  vec2 dir = vec2(cos(C.w), sin(C.w)), o = -d.xz;
  float pb = floor(-K.y / 128.0), ps = floor(K.z / 128.0);
  float u = dot(o, dir) - ps * 0.0625, v = dot(o, vec2(-dir.y, dir.x));
  float e = length(vec2(u, v) / max(vec2(u > 0.0 ? -K.y - pb * 128.0 : pb * 0.0625, K.z - ps * 128.0), vec2(1.0)));
  float m = 1.0 - smoothstep(${f(THROW.edge0)}, ${f(THROW.edge1)}, e);
  float r = 1.0 + min(9.0, dot(o, o) / (K.x * K.x));
  float nearE = mix(max(${f(THROW.side)} * sqrt(r) * m, stock * 0.7), max(min(16.0, ${f(THROW.core)} * pow(r, ${f(THROW.flat)}) * m / max(win, 0.35)), stock * ${f(THROW.tail)}), smoothstep(0.4, 0.85, ny));
  float up = K.x - d.y;
  return mix(stock * ${f(THROW.wall)}, nearE, (1.0 - smoothstep(${f(THROW.low)}, ${f(THROW.high)}, up)) * smoothstep(-8.0, -3.0, up));
}
`;
