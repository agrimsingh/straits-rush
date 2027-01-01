import { encode } from './encode';
import type { EncodeJob, Source } from './encode';

/** Read a bitmap the way the renderer uploads it, keeping colour under transparent texels. */
async function readExact(img: ImageBitmap): Promise<Uint8Array> {
  const f = new VideoFrame(img, { timestamp: 0 });
  try {
    const solid = f.format === 'BGRX' || f.format === 'RGBX';
    if (f.format !== 'BGRA' && f.format !== 'RGBA' && !solid) throw new Error(`frame format ${f.format}`);
    const out = new Uint8Array(img.width * img.height * 4);
    const [l] = await f.copyTo(out);
    if (l.stride !== img.width * 4) throw new Error('padded frame');
    if (solid) for (let i = 3; i < out.length; i += 4) out[i] = 255;
    if (f.format.startsWith('BGR')) for (let i = 0; i < out.length; i += 4) { const t = out[i]; out[i] = out[i + 2]; out[i + 2] = t; }
    return out;
  } finally { f.close(); }
}

async function pixels(j: Source): Promise<Uint8Array> {
  let px = j.px;
  if (!px) {
    const img = j.image!;
    try {
      if (j.exact) px = await readExact(img);
      else {
        const g = new OffscreenCanvas(j.w, j.h).getContext('2d', { willReadFrequently: true })!;
        g.drawImage(img, 0, 0);
        px = new Uint8Array(g.getImageData(0, 0, j.w, j.h).data.buffer);
      }
    } finally { img.close(); }
  }
  if (!j.flip) return px;
  const row = j.w * 4, out = new Uint8Array(px.length);
  for (let y = 0; y < j.h; y++) out.set(px.subarray(y * row, (y + 1) * row), (j.h - 1 - y) * row);
  return out;
}

self.onmessage = async (e: MessageEvent<Source>) => {
  const post = self as unknown as Worker;
  try {
    const r = encode({ ...e.data, px: await pixels(e.data) } as EncodeJob);
    post.postMessage({ r }, r.mips.map((m) => m.data.buffer as ArrayBuffer));
  } catch (err) { post.postMessage({ error: String(err) }); }
};
