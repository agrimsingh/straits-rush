// Decodes and compresses photo textures off the main thread.
import { decodeImage } from '../../../../characters/runtime/image';
import type { Codec } from './format';
import { encode, hasAlpha, type EncodeJob } from './pixels';

export interface Work extends EncodeJob { n: number; file: ArrayBuffer; name: string; /** Pick BC1 or BC3 from the pixels. */ auto?: boolean; max: number }

self.onmessage = async (e: MessageEvent<Work>) => {
  const j = e.data;
  try {
    const img = await decodeImage(j.file, j.name, j.max);
    const codec: Codec = j.auto && j.codec !== 'rgba' ? (hasAlpha(img.data) ? 'bc3' : 'bc1') : j.codec;
    const mips = encode(img, { kind: j.kind, codec, skip: j.skip });
    (self as unknown as Worker).postMessage({ n: j.n, codec, mips }, mips.map((m) => m.data.buffer as ArrayBuffer));
  } catch (err) { (self as unknown as Worker).postMessage({ n: j.n, error: String((err as Error)?.message ?? err) }); }
};
