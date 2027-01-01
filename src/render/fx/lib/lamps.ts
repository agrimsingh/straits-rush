/** Kart headlights: one beam shape and one output curve shared by every quality tier. */
import type { Vec3 } from '../../../core/math';
import { renderKernel } from '../../../vehicles/core/renderBridge';

/** Scale on kart headlight output. Floodlit circuits lower it so the beams stay subordinate to the track lighting. */
export const kartLamps = { head: 1 };

/** Reach of the beam in metres and its peak irradiance on the road at full night. */
export const BEAM_RANGE = 40;
export const BEAM_PEAK = 1.7;
/** Warm white, as in photographs of dipped beams. Linear. */
export const BEAM_TINT = [1, 0.9, 0.76] as const;

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Output for the time of day: faint through dusk, full only once night has fallen. */
export function beamOutput(night: number, indoor = 0, rain = 0) {
  const dusk = ss(0.1, 0.5, night) * 0.3 + ss(0.5, 1, night) * 0.7;
  return Math.max(dusk, ss(0, 1, indoor) * 0.4, ss(0, 1, rain) * 0.2);
}
/** Holds the beam back where the camera exposes brighter than the level it was tuned at. */
export const beamExposure = (comp: number) => (comp > 0 ? Math.min(1.2, Math.max(0.5, Math.sqrt(comp * 3.2))) : 1);
/** Output left under street lighting of the given irradiance. */
export const beamUnderLamps = (e: number) => 1 - 0.4 * ss(0.08, 0.6, e);

interface Fixed { position: Vec3; intensity?: number; gain?: number; range?: number; preset?: string; mode?: string; direction?: Vec3 }
const REACH: Record<string, [number, number]> = { street: [56, 9.5], lamp: [56, 9.5], flood: [500, 25], shop: [18, 4], lobby: [18, 4], arcade: [10, 3.4], neon: [14, 3] };

/** Estimates how brightly fixed lighting falls on the road around a moving point. */
export class StreetLight {
  private near: number[] = [];
  private cx = NaN; private cz = NaN; private version = -1; private age = 0;
  constructor(private radius = 90) {}

  /** Rough irradiance on the ground at p from nearby street, flood and shop lights. */
  at(p: Vec3, dt: number): number {
    const reg = renderKernel?.registeredLights?.() as { version: number; batches: Iterable<readonly Fixed[]> } | undefined;
    if (!reg) return 0;
    this.age += dt;
    const moved = !(Math.hypot(p.x - this.cx, p.z - this.cz) < this.radius * 0.3);
    if (moved || (reg.version !== this.version && this.age > 0.5)) this.gather(reg, p);
    let e = 0;
    const n = this.near;
    for (let i = 0; i < n.length; i += 5) {
      const dx = n[i] - p.x, dy = n[i + 1] - p.y, dz = n[i + 2] - p.z, r = n[i + 4];
      if (dy < -1) continue;
      const d2 = dx * dx + dy * dy * 0.5 + dz * dz;
      // Spread each fitting's pool so the estimate changes smoothly between lamps.
      const w = 1 - d2 / (r * r * 6);
      if (w > 0) e += n[i + 3] * w * w;
    }
    return e;
  }
  private gather(reg: { version: number; batches: Iterable<readonly Fixed[]> }, p: Vec3) {
    this.cx = p.x; this.cz = p.z; this.version = reg.version; this.age = 0;
    const n = this.near, R = this.radius + 40;
    n.length = 0;
    for (const b of reg.batches) for (const d of b) {
      const q = d.position;
      if (Math.abs(q.x - p.x) > R || Math.abs(q.z - p.z) > R || d.mode === 'always') continue;
      const k = REACH[d.preset ?? 'street'];
      if (!k) continue;
      // Unaimed trackside fittings carry a nominal strength, so only aimed ones are trusted.
      const i = (d.direction ? d.intensity ?? k[0] : k[0]) * (d.gain ?? 1);
      const reach = Math.min(d.range ?? 96, Math.max(k[1], Math.sqrt(i / 0.7)));
      n.push(q.x, q.y, q.z, Math.min(1.5, i / (reach * reach)), reach);
    }
  }
}
