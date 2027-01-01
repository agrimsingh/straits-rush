/** Texture work that leaves the main thread. */
import { decodeImage } from '../core/atlas';
import { gatherAtlas } from '../dense/palmstands/atlas';
import { fillTrim, type TrimPlan } from '../dense/verges/trim';
import { buildMips, type Img } from '../runtime/mips';
import { packPair, plainChain, type Level } from './chain';

export type Job =
  /** A data atlas whose levels the GPU would otherwise average. Rows stay top-down. `skip` finest levels are left out. */
  | { type: 'split'; buf: ArrayBuffer; skip: number; compress: boolean }
  /** The stands atlas cut down to what the palm rows use. */
  | { type: 'palms'; buf: ArrayBuffer; compress: boolean }
  /** The verge atlas cut down to the cells one track uses. */
  | { type: 'verges'; color: ArrayBuffer; mask: ArrayBuffer; plan: TrimPlan };

/** Either two BC5 chains, `a` holding red and alpha and `b` green and blue, or one plain RGBA chain. */
export interface Split { a: Level[]; b: Level[] | null; c?: Level[] }

const out = (chain: Img[], compress: boolean): Split => (compress
  ? { a: packPair(chain, 0, 3), b: packPair(chain, 1, 2) }
  : { a: chain.map((m) => ({ data: m.data, width: m.w, height: m.h })), b: null });

function flip({ w, h, data }: Img): Img {
  const row = w * 4, out = new Uint8Array(data.length);
  for (let y = 0; y < h; y++) out.set(data.subarray(y * row, y * row + row), (h - 1 - y) * row);
  return { w, h, data: out };
}

/** Pixels as the dense kit reads them. */
async function pixels(file: ArrayBuffer, w: number, h: number) {
  const bmp = await createImageBitmap(new Blob([file]), { colorSpaceConversion: 'none' });
  const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high'; c.drawImage(bmp, 0, 0, w, h); bmp.close();
  return new Uint8Array(c.getImageData(0, 0, w, h).data.buffer);
}

export async function runJob(j: Job): Promise<Split> {
  switch (j.type) {
    case 'split': return out(plainChain(flip(await decodeImage(j.buf))).slice(j.skip), j.compress);
    case 'palms': {
      const im = await decodeImage(j.buf);
      return out(gatherAtlas(buildMips(im, 'coverage', im.w / 8)), j.compress);
    }
    case 'verges': {
      const [w, h] = j.plan.size, H = h * j.plan.layers;
      const [px, mask] = await Promise.all([pixels(j.color, w, H), pixels(j.mask, w, H)]);
      for (let i = 3; i < px.length; i += 4) px[i] = mask[i - 3];
      const { sets, coarse } = fillTrim(j.plan, px);
      return { a: sets[0], b: sets[1], c: coarse };
    }
    default: {
      const never: never = j;
      throw new Error(`unknown job ${String(never)}`);
    }
  }
}
