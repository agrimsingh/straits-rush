import type { TileCtx } from './layer';

/** True where fixtures built into structures and shelters each keep their own light. Low keeps its thinner set. */
export const litFixtures = (ctx: TileCtx) => ctx.quality !== 'low';

/** Light of a canopy strip, tunnel strip, stair, lift or shelter fitting. Medium and up never merge or drop it. */
export function fixture(ctx: TileCtx, x: number, y: number, z: number, color: number, radius: number, gain = 1, kind: 'arcade' | 'interior' = 'arcade') {
  ctx.light({ x, y, z, color, intensity: 1, radius, kind, lamp: { gain, trim: ctx.quality === 'medium' ? 0.9 : 1, fixture: true } });
}

/** Fractions along a run of `len` metres at which to stand lights about `step` apart. */
export function spread(len: number, step: number) {
  const n = Math.max(1, Math.round(len / step));
  return Array.from({ length: n }, (_, i) => (i + 0.5) / n);
}
