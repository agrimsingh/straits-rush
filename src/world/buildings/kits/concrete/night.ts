// Night window controls. Distant office windows come from a baked light map whose layout the shader
// picks from the facade seed; one of those layouts draws long, evenly lit bars across whole floors.
import type { FacadeSpec } from '../../core/facade';
import { clamp } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';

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

/** Finer, broken-up and less glaring window lighting for one facade. */
export function calmLights(o: Partial<FacadeSpec>, interior: string, lit0: number, seed: number): Partial<FacadeSpec> {
  const lit = o.lit ?? lit0, emit = o.emit ?? 1;
  if (o.open || (o.floorRun ?? 0) >= 8 || lit <= 0) return o;
  if (interior === 'office') return {
    ...o, seed: calmSeed(o.seed ?? seed),
    // Below 0.4 the shader uses its scattered layout; most towers take it, the rest short clusters.
    cluster: (seed >>> 9) % 4 === 0 ? 0.47 : 0.33,
    zone: 1, floorRun: 1, tempMix: 0.8,
    lit: lit > 0.35 ? 0.35 + (lit - 0.35) * 0.4 : lit,
    emit: clamp(emit * 0.75, 0.3, 0.8),
  };
  if (interior === 'hotel' || interior === 'home' || interior === 'civic') return {
    ...o, zone: 1, floorRun: 1, cluster: 0.2, tempMix: 0.8,
    lit: lit > 0.5 ? 0.5 + (lit - 0.5) * 0.4 : lit,
    emit: clamp(emit * 0.8, 0.3, 0.9),
  };
  return o;
}

/** Route every facade this kit registers through calmLights. */
export function calmContext(ctx: BuildCtx): BuildCtx {
  const spec = ctx.spec;
  return { ...ctx, spec: (p, o = {}) => spec(p, calmLights(o, o.interior ?? p.interior, p.lit, ctx.b.seed)) };
}
