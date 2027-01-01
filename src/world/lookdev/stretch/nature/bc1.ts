import type { Img } from '../../../vegetation/runtime/mips';

const to565 = (r: number, g: number, b: number) => ((Math.round(r * 31 / 255) << 11) | (Math.round(g * 63 / 255) << 5) | Math.round(b * 31 / 255));
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Range-fit BC1 (DXT1) encoder: 0.5 bytes per texel. */
export function encodeBC1({ w, h, data }: Img): Img {
  const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2);
  const out = new Uint8Array(bw * bh * 8), px = new Float32Array(48);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, o += 8) {
    let r0 = 255, g0 = 255, b0 = 255, r1 = 0, g1 = 0, b1 = 0;
    for (let i = 0; i < 16; i++) {
      const s = (Math.min(h - 1, by * 4 + (i >> 2)) * w + Math.min(w - 1, bx * 4 + (i & 3))) * 4;
      const r = data[s], g = data[s + 1], b = data[s + 2];
      px[i * 3] = r; px[i * 3 + 1] = g; px[i * 3 + 2] = b;
      if (r < r0) r0 = r; if (r > r1) r1 = r;
      if (g < g0) g0 = g; if (g > g1) g1 = g;
      if (b < b0) b0 = b; if (b > b1) b1 = b;
    }
    // Inset the range so the two outer colours sit inside the extremes.
    const ir = (r1 - r0) / 16, ig = (g1 - g0) / 16, ib = (b1 - b0) / 16;
    let c0 = to565(clamp(r1 - ir), clamp(g1 - ig), clamp(b1 - ib)), c1 = to565(clamp(r0 + ir), clamp(g0 + ig), clamp(b0 + ib));
    if (c0 < c1) [c0, c1] = [c1, c0];
    out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
    if (c0 === c1) continue;
    const ar = (c1 >> 11) * 8.226, ag = ((c1 >> 5) & 63) * 4.048, ab = (c1 & 31) * 8.226;
    const dr = (c0 >> 11) * 8.226 - ar, dg = ((c0 >> 5) & 63) * 4.048 - ag, db = (c0 & 31) * 8.226 - ab;
    const k = 3 / (dr * dr + dg * dg + db * db);
    for (let i = 0; i < 16; i++) {
      const t = Math.round(((px[i * 3] - ar) * dr + (px[i * 3 + 1] - ag) * dg + (px[i * 3 + 2] - ab) * db) * k);
      // Palette order: 0 = c0, 1 = c1, 2 = 2/3 c0, 3 = 1/3 c0.
      const idx = t <= 0 ? 1 : t === 1 ? 3 : t === 2 ? 2 : 0;
      out[o + 4 + (i >> 2)] |= idx << ((i & 3) * 2);
    }
  }
  return { w, h, data: out };
}
