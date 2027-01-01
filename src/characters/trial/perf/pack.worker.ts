import type { Img } from '../../runtime/image';
import { packAtlas, type AtlasKind } from './blocks';

export interface PackJob { img: Img; kind: AtlasKind; scale: number }

(self as unknown as Worker).onmessage = (e: MessageEvent<PackJob>) => {
  const { img, kind, scale } = e.data;
  try {
    const mips = packAtlas(img, kind, scale);
    (self as unknown as Worker).postMessage({ mips }, mips.map((m) => m.data.buffer as ArrayBuffer));
  } catch (err) {
    (self as unknown as Worker).postMessage({ error: String(err) });
  }
};
