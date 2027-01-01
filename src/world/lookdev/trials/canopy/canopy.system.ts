// A canopy shadow mask composed offline from photographs replaces the stock tree shadows on Upper Hokien Street.
// It goes through the shared sun mask receiver, which also drops the replaced casters and falls back
// to them when the sun no longer matches the mask.
import { assetIO } from '../../../../core/assets-io';
import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { addSunMask, sunMasks } from '../../../../render/lighting/shared';
import type { SunMaskDesc } from '../../../../render/lighting/shared';
import { SYSTEM, TRACK } from '../../stretches/hokien/plan';

const ID = 'lookdev-trial-canopy';
const FILE = 'lookdev/trials/canopy/hokien.bin';

/** Header of a canopy mask file. See tools/lookdev/trials/canopy/photo.py. */
interface Header {
  hour: number;
  /** Unit vector toward the sun the mask was traced for. */
  sun: [number, number, number];
  /** World xz of texel corner (0, 0) and the unit direction of the u axis; v runs to its left (fz, -fx). */
  origin: [number, number]; dir: [number, number];
  /** Metres covered along u and v, and the height of the ground plane. */
  size: [number, number]; ground: number;
  /** Roots of the trees whose stock casters this mask replaces: [x, z, ...]. */
  trees: number[];
  mime: string;
}

async function load(): Promise<SunMaskDesc | null> {
  const buf = await assetIO.tryRead(FILE);
  if (!buf) return null;
  const n = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Header;
  const bmp = await createImageBitmap(new Blob([new Uint8Array(buf, 4 + n)], { type: H.mime }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = document.createElement('canvas'), width = (cv.width = bmp.width), height = (cv.height = bmp.height);
  const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0); bmp.close();
  const rgba = g.getImageData(0, 0, width, height).data, data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4]!;
  const [fx, fz] = H.dir, [su, sv] = H.size;
  return {
    id: ID, sun: H.sun, groundY: H.ground, origin: H.origin, axisU: [fx * su, fz * su], axisV: [fz * sv, -fx * sv],
    width, height, channels: 1, data,
    // Crowns stay above the mask and keep the vegetation renderer's own self-shading.
    ceiling: 4.5, heightRange: 8, feather: 4,
    casters: { roots: H.trees },
  };
}

export default (): GameSystem => {
  let loading: Promise<SunMaskDesc | null> | null = null, release: (() => void) | null = null, gen = 0;
  const off = () => { release?.(); release = null; };
  const stop = () => { gen++; off(); };
  return {
    id: ID, order: 35, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== TRACK || !ctx.inCity || !sunMasks.enabled || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.without.has(ID) || ctx.params.without.has(SYSTEM) || ctx.params.only || !ctx.services.get('render')) return;
      const my = gen;
      loading ??= load().catch((e) => { console.warn(`[${ID}] disabled:`, e); return null; });
      const desc = await loading;
      if (!desc || my !== gen) return;
      const on = () => { if (!release) release = addSunMask(desc); };
      on();
      (window as unknown as Record<string, unknown>).__canopy = {
        desc, set(v: boolean) { if (v) on(); else off(); }, live: () => sunMasks.live.some((e) => e.desc === desc),
      };
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
