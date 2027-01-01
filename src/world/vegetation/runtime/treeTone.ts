/** Per-tree colour offsets, worked out once on the CPU and carried in each instance's data. Pure. */
import { hash01 } from './field';

/** Hue steps run 0..14 and chroma steps 0..6; the middle of each is neutral. */
const pack = (hue: number, sat: number) => Math.floor(Math.max(-1, Math.min(1, hue)) * 7 + 7.5) + Math.floor(Math.max(-1, Math.min(1, sat)) * 3 + 3.5) * 16;
/** Low planting keeps more of its warmth than crowns. */
export const LOW_TONE = pack(0.5, 0);

/** Packed offsets for the tree at (x, z): cool to warm and muted to rich. `k` scales both. */
export function treeTone(x: number, z: number, k = 1) {
  // A slow drift ties trees of one block together.
  const drift = Math.sin(x * 0.05 + Math.sin(z * 0.04) * 2) * 0.6 + Math.sin(z * 0.11 - x * 0.07) * 0.4;
  const hue = Math.max(-1, Math.min(1, (hash01(x, z) * 2 - 1) * 0.9 + drift * 0.25));
  const sat = hash01(z + 101.3, x - 57.1) * 2 - 1;
  return pack(hue * k, sat * k);
}
