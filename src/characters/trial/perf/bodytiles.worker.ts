import { decodeImage, type Img } from '../../runtime/image';
import { buildTiles, type MeshRange } from './bodytiles';

export type TileSource = ArrayBuffer | Img;
export interface TileJob { color: TileSource; detail: TileSource; uv: Float32Array; idx: Uint16Array; meshes: MeshRange[]; size: [number, number] }

const read = (s: TileSource) => ('data' in s ? s : decodeImage(s, 'atlas.webp', 8192));

(self as unknown as Worker).onmessage = async (e: MessageEvent<TileJob>) => {
  const { color, detail, uv, idx, meshes, size } = e.data;
  try {
    const [c, d] = await Promise.all([read(color), read(detail)]);
    if (c.w !== size[0] || c.h !== size[1]) throw new Error('atlas does not match its manifest');
    const T = buildTiles(c, d, uv, idx, meshes);
    (self as unknown as Worker).postMessage({ tiles: T }, [T.uv, ...T.tiles.flatMap((t) => [...t.color, ...t.detail])].map((a) => a.buffer as ArrayBuffer));
  } catch (err) {
    (self as unknown as Worker).postMessage({ error: String(err) });
  }
};
