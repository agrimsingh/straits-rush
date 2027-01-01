// Compresses landmark textures off the main thread.
import { compress } from './bc';

export interface PackJob { n: number; w: number; h: number; srgb: boolean; flip: boolean; data?: Uint8Array; image?: ImageBitmap; exact?: boolean }

/** Read a bitmap the way the renderer uploads it, keeping colour under transparent texels. */
async function readExact(img: ImageBitmap): Promise<Uint8Array> {
  const f = new VideoFrame(img, { timestamp: 0 });
  try {
    if (f.format !== 'BGRA' && f.format !== 'RGBA') throw new Error(`frame format ${f.format}`);
    const out = new Uint8Array(img.width * img.height * 4);
    const [l] = await f.copyTo(out);
    if (l.stride !== img.width * 4) throw new Error('padded frame');
    if (f.format === 'BGRA') for (let i = 0; i < out.length; i += 4) { const t = out[i]; out[i] = out[i + 2]; out[i + 2] = t; }
    return out;
  } finally { f.close(); }
}

async function pixels(j: PackJob): Promise<Uint8Array> {
  let px = j.data;
  if (!px) {
    const img = j.image!;
    if (j.exact) px = await readExact(img);
    else {
      const g = new OffscreenCanvas(j.w, j.h).getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      px = new Uint8Array(g.getImageData(0, 0, j.w, j.h).data.buffer);
    }
    img.close();
  }
  if (!j.flip) return px;
  const row = j.w * 4, out = new Uint8Array(px.length);
  for (let y = 0; y < j.h; y++) out.set(px.subarray(y * row, (y + 1) * row), (j.h - 1 - y) * row);
  return out;
}

self.onmessage = async (e: MessageEvent<PackJob>) => {
  const j = e.data;
  try {
    const packed = compress(await pixels(j), j.w, j.h, j.srgb);
    (self as any).postMessage({ n: j.n, packed }, packed.mips.map((m) => m.data.buffer));
  } catch (err) {
    (self as any).postMessage({ n: j.n, error: (err as Error)?.message ?? String(err) });
  }
};
