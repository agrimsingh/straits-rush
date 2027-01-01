// Reads the static lights baked into a photographic stretch from the shapes hosts publish them in.
type V3 = [number, number, number];
type AnyV3 = readonly number[] | { x: number; y: number; z: number };

/** Soft footprint of a lamp's light on the ground, for lamps whose pool is drawn rather than traced. */
export interface Footprint { x: number; z: number; dx: number; dz: number; ia: number; ib: number; one: boolean }

/** A static lamp whose light is baked into the photograph. `k` is relative strength. */
export interface BakedLamp { p: readonly [number, number, number]; k: number; range: number; dir?: readonly [number, number, number]; cone?: number; pool?: Footprint }

/** One entry of `baked.lights` (or `extra.lamps`). Only the position is required. */
export interface BakedLightDesc {
  p?: AnyV3; pos?: AnyV3; position?: AnyV3;
  k?: number; intensity?: number; power?: number; gain?: number;
  color?: readonly number[];
  range?: number; r?: number; radius?: number;
  /** Direction the lamp points, or a point it aims at. */
  dir?: AnyV3; direction?: AnyV3; to?: AnyV3; target?: AnyV3;
  cone?: number;
}
export interface BakedSource { lights?: readonly BakedLightDesc[]; lamps?: readonly BakedLightDesc[] }

const v3 = (v: AnyV3 | undefined): V3 | null => {
  if (!v) return null;
  const o: V3 = Array.isArray(v) ? [v[0], v[1], v[2]] : [(v as { x: number }).x, (v as { y: number }).y, (v as { z: number }).z];
  return o.every(Number.isFinite) ? o : null;
};
const unit = (v: V3): V3 | undefined => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : undefined; };

/** Accepts a list, or an object holding `lights` or `lamps`. */
export function bakedLamps(src: readonly BakedLightDesc[] | BakedSource | null | undefined): BakedLamp[] {
  const list = !src ? [] : Array.isArray(src) ? src : (src as BakedSource).lights ?? (src as BakedSource).lamps ?? [];
  const out: BakedLamp[] = [];
  if (!Array.isArray(list)) return out;
  for (const d of list as BakedLightDesc[]) {
    const p = v3(d.p ?? d.pos ?? d.position);
    if (!p) continue;
    const to = v3(d.to ?? d.target), dir = v3(d.dir ?? d.direction);
    const c = d.color, tint = c && c.length >= 3 ? Math.max(c[0]!, c[1]!, c[2]!) : 1;
    const k = (d.k ?? d.intensity ?? d.power ?? (tint > 0 ? tint : 1)) * (d.gain ?? 1);
    if (k > 0) out.push({ p, k, range: Math.min(60, d.range ?? d.r ?? d.radius ?? 30), dir: dir ? unit(dir) : to ? unit([to[0] - p[0], to[1] - p[1], to[2] - p[2]]) : undefined, cone: d.cone });
  }
  return out;
}
