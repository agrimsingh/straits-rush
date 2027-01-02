import { assetIO } from '../../../core/assets-io';
import { decode, type Geometry, type Manifest } from '../../../characters/it/pedfit/format';
import { tailor } from '../../../characters/it/pedfit/posture';

/** Decodes the fitted pedestrians' geometry again for a layer that borrows it later. */
export const fittedAgain = (pack: string) => async (): Promise<Geometry> => {
  const [man, bin] = await Promise.all([assetIO.json<Manifest>(`${pack}/pedfit.json`), assetIO.read(`${pack}/pedfit.bin`)]);
  const geo = await decode(man, bin);
  tailor(man, geo);
  return geo;
};

/** Whether the pedestrians would have been loaded at boot, had the choice not waited for a session. */
const early = new WeakSet<object>();
export function noteBootHour(ctx: object, hour: number) { if (hour > 6.5 && hour < 19.5) early.add(ctx); }

/**
 * Scale and format for the atlases of a layer that would have borrowed the pedestrians' own.
 * Where those would have been there, the same atlases are loaded so that its people look the same.
 */
export function ownAtlases(ctx: { params?: { raw?: URLSearchParams } }) {
  return early.has(ctx) ? { scale: 1, half: true, raw: ctx.params?.raw?.get('pedfitRaw') === '1' } : { scale: 0.5, half: false, raw: false };
}
