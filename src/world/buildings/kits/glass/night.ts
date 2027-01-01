// Night window controls. Distant office windows come from a baked light map whose layout the shader
// picks from the facade seed; one of those layouts draws long, evenly lit bars across whole floors.
import type { FacadeSpec } from '../../core/facade';
import { clamp } from '../../core/geom';

const F = Math.fround, fract = (v: number) => F(v - Math.floor(v));
/** The shader's bH1 in single precision. */
function hash1(v: number) {
  let p = fract(F(v * F(0.1031)));
  p = F(p * F(p + F(33.33)));
  p = F(p * F(p + p));
  return fract(p);
}
/** Per-tower value the shader derives from a facade seed. */
export const towerValue = (seed: number) => hash1(F(F(F((seed % 997) + 0.5) * F(0.731)) + 5));

const cache = new Map<number, number>();
/**
 * Nearest seed that keeps the tower's distant reflectance but avoids the long-bar layout and the
 * busiest occupancy.
 */
export function calmSeed(seed: number): number {
  const hit = cache.get(seed); if (hit !== undefined) return hit;
  const v0 = towerValue(seed);
  let best = seed, score = Infinity;
  for (let i = 0; i < 997 && score > 0.02; i++) {
    const s = (seed + i * 7) % 997, v = towerValue(s), layout = fract(F(v * F(11.3))), occ = fract(F(v * F(5.7)));
    if (layout < 0.5 || layout > 0.95 || occ < 0.15 || occ > 0.6) continue;
    const d = Math.abs(v - v0); if (d < score) { score = d; best = s; }
  }
  cache.set(seed, best);
  return best;
}

/** Finer, more broken-up and less glaring office lighting. */
export function calmLights(s: Partial<FacadeSpec>, seed: number, lit: number, scatter: boolean): Partial<FacadeSpec> {
  return {
    seed: calmSeed(s.seed ?? seed),
    nightLayout: scatter ? 'scattered' : 'clustered',
    cluster: scatter ? 0.33 : 0.53,
    zone: 1, floorRun: Math.min(s.floorRun ?? 2, 2),
    tempMix: s.tempMix ?? 0.6,
    lit: lit > 0.5 ? 0.55 + (lit - 0.5) * 0.5 : lit > 0 ? Math.max(lit * 1.1, 0.22) : lit,
    emit: clamp((s.emit ?? 1) * 0.85, 0.3, 0.85),
  };
}
