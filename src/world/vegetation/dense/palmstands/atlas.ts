/** The part of the stands atlas these plants draw from, gathered into a smaller texture. Pure. */
import type { Img } from '../../runtime/mips';

const FULL = 2048;
export const ATLAS_W = 2048, ATLAS_H = 768;

/** Source rectangle as painted (top-down), where it goes, and how many source levels are skipped. */
interface Piece { x: number; y: number; w: number; h: number; to: [number, number]; skip: number }
const piece = (x: number, y: number, w: number, h: number, tx: number, ty: number, skip = 0): Piece => ({ x, y, w, h, to: [tx, ty], skip });

const LEAVES: Piece[] = [
  piece(0, 768, 2048, 256, 0, 0), // half fronds
  // Single blades carry over a thousand texels a metre, several times what any view resolves.
  piece(512, 1024, 1024, 512, 1024, 256, 1),
  piece(1536, 1024, 256, 512, 768, 256), // tufts
  piece(1792, 1280, 256, 256, 1536, 256), // shrub
  piece(768, 1792, 256, 256, 1792, 256), // far tuft
  piece(512, 1664, 512, 128, 1024, 512), // far half frond
];
const BARKS: Record<number, Piece> = {
  1: piece(1024, 1536, 256, 512, 0, 256), 2: piece(1280, 1536, 256, 512, 256, 256), 4: piece(1792, 1536, 256, 512, 512, 256),
};
const ALL = [...LEAVES, ...Object.values(BARKS)];

/** Bottom-left corner of the bark tile of surface `kind`, in texels of the gathered atlas. */
export function barkCorner(kind: number): [number, number] {
  const p = BARKS[kind] ?? BARKS[1];
  return [p.to[0], ATLAS_H - p.to[1] - p.h];
}

/** Map a leaf coordinate of the full atlas into the gathered one. */
export function gatherUv(u: number, v: number, out: [number, number]): [number, number] {
  const x = u * FULL, y = (1 - v) * FULL;
  for (const p of LEAVES) {
    if (x < p.x || x > p.x + p.w || y < p.y || y > p.y + p.h) continue;
    const k = 1 / (1 << p.skip);
    out[0] = (p.to[0] + (x - p.x) * k) / ATLAS_W; out[1] = 1 - (p.to[1] + (y - p.y) * k) / ATLAS_H;
    return out;
  }
  throw new Error(`palmstands: no atlas piece at ${x},${y}`);
}

/** Copy every level of the pieces out of the full chain, so each keeps the coverage the full atlas gave it. */
export function gatherAtlas(chain: Img[]): Img[] {
  const out: Img[] = [];
  for (let l = 0; l < chain.length; l++) {
    const w = Math.max(1, ATLAS_W >> l), h = Math.max(1, ATLAS_H >> l), data = new Uint8Array(w * h * 4);
    for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = 128; }
    for (const p of ALL) {
      const s = chain[Math.min(chain.length - 1, l + p.skip)], ks = s.w / FULL, kd = 1 / (1 << (l + p.skip));
      const sw = Math.max(1, Math.round(p.w * kd)), sh = Math.max(1, Math.round(p.h * kd));
      const sx = Math.floor(p.x * ks), sy = Math.max(0, Math.floor((FULL - p.y - p.h) * ks));
      const dx = Math.floor(p.to[0] / (1 << l)), dy = Math.max(0, Math.floor((ATLAS_H - p.to[1]) / (1 << l) - p.h * kd));
      const n = Math.min(sw, w - dx, s.w - sx);
      for (let r = 0; r < sh && dy + r < h && sy + r < s.h; r++) {
        const a = ((sy + r) * s.w + sx) * 4;
        data.set(s.data.subarray(a, a + n * 4), ((dy + r) * w + dx) * 4);
      }
    }
    out.push({ w, h, data });
    if (w === 1 && h === 1) break;
  }
  return out;
}
