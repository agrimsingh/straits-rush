// Decodes and compresses building textures off the main thread.
import { pack } from './texpack-core';
import type { PackJob } from './texpack-core';

async function decode(file: ArrayBuffer, type: string) {
  const bmp = await createImageBitmap(new Blob([file], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const { width: w, height: h } = bmp, x = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  x.drawImage(bmp, 0, 0); bmp.close();
  return { px: new Uint8Array(x.getImageData(0, 0, w, h).data.buffer), w, h };
}

self.onmessage = async (e: MessageEvent<PackJob & { n: number }>) => {
  const j = e.data;
  try {
    const { px, w, h } = j.file ? await decode(j.file, j.type!) : { px: j.px!, w: j.w!, h: j.h! };
    // block formats need whole blocks at the top level
    let W = w, H = h; while (Math.max(W, H) > j.max && W > 1 && H > 1) { W >>= 1; H >>= 1; }
    const codec = W % 4 || H % 4 || W * H < 128 * 128 ? 'raw' : j.codec;
    const mips = pack(px, w, h, { ...j, codec });
    (self as any).postMessage({ n: j.n, codec, mips }, mips.map((m) => m.data.buffer));
  } catch (err) { (self as any).postMessage({ n: j.n, error: (err as Error)?.message ?? String(err) }); }
};
