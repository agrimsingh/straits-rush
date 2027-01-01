/** Tiling patterns for the buildings and foliage mirrored in paint and glass. */
import { FAC_W, FAC_H } from './surroundConst';

const rnd = (x: number, y: number, s: number) => {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(u: number, v: number, nx: number, ny: number, s: number) {
  const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y);
  let fx = x - i, fy = y - j; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const i0 = i % nx, j0 = j % ny, i1 = (i + 1) % nx, j1 = (j + 1) % ny;
  const a = rnd(i0, j0, s), b = rnd(i1, j0, s), c = rnd(i0, j1, s), d = rnd(i1, j1, s);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}

/**
 * The tile spans 48 m by 28 m: 16 bays by 8 floors.
 * R masonry facade (bright wall, dark openings), G curtain wall, B foliage cover, A lit windows.
 */
export function facadeTexels() {
  const out = new Uint8Array(FAC_W * FAC_H * 4);
  // clumps of leaves
  const leaf = new Float32Array(FAC_W * FAC_H);
  for (let k = 0; k < 900; k++) {
    const cx = rnd(k, 1, 5) * FAC_W, cy = rnd(k, 2, 5) * FAC_H, r = 2 + rnd(k, 3, 5) * 6, w = 0.4 + rnd(k, 4, 5) * 0.6;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d >= 1) continue;
      const o = ((y + FAC_H) % FAC_H) * FAC_W + ((x + FAC_W) % FAC_W);
      leaf[o] = Math.max(leaf[o], w * (1 - d * d) * (0.75 + 0.25 * ((y - cy) / r)));
    }
  }
  for (let y = 0; y < FAC_H; y++) for (let x = 0; x < FAC_W; x++) {
    const bx = x >> 4, by = y >> 4, fx = (x & 15) + 0.5, fy = (y & 15) + 0.5;
    // four buildings across the tile, each with its own rhythm and lower contrast openings
    const blk = bx >> 2, r1 = rnd(bx, by, 1), rb = rnd(blk, 0, 9), lx = (x & 63) + 0.5;
    let wall = 0.6 + 0.3 * rb + 0.05 * rnd(bx >> 1, by, 2), win = false;
    if (blk === 0) { win = fy > 6 && fy < 12 && lx > 6 && lx < 58 && (x & 31) > 1; if (fy < 2) wall *= 0.75; } // ribbon windows
    else if (blk === 1) { win = (bx & 1) === 1 && fx > 4 && fx < 12 && fy > 4 && fy < 13; if ((bx & 3) === 0) wall *= 0.8; } // sparse punches
    else if (blk === 2) { win = fy > 3 && (x & 7) > 3; wall *= (x & 7) < 2 ? 1.1 : 0.9; } // vertical fins
    else { win = by % 2 === 0 && fx > 2 && fx < 14 && fy > 5 && fy < 13; if (fy < 3) wall *= 0.65; } // deep ledges
    if (win) wall = 0.3 + 0.3 * r1 * r1 + (fy > 10 ? -0.08 : 0);
    if (lx < 1.5) wall *= 0.6;
    // curtain wall: broad shifts between groups of panes under faint mullions
    const px = x >> 3, gx = (x & 7) + 0.5, r2 = rnd(px, by, 3), rg = rnd(bx >> 1, by >> 1, 6);
    const glass = blk === 1 ? ((x & 15) < 3 ? 0.55 : 0.25 + 0.2 * rg) : gx < 1 ? 0.45 : fy < 3 ? 0.42 : 0.22 + 0.1 * r2 + 0.28 * rg + 0.08 * (fy / 16);
    const u = x / FAC_W, v = y / FAC_H;
    const mass = noise(u, v, 8, 4, 7) * 0.6 + noise(u, v, 16, 8, 8) * 0.4;
    const o = y * FAC_W + x;
    const fol = Math.min(1, Math.max(0, (mass - 0.5) * 1.6 + leaf[o] * 0.75 + 0.2));
    const lit = rnd(bx, by, 4) > 0.68 && fy > 5 && fy < 13 && fx > 2.5 && fx < 13.5 ? 0.5 + 0.5 * r1 : 0;
    out[o * 4] = Math.min(1, wall) * 255; out[o * 4 + 1] = glass * 255; out[o * 4 + 2] = fol * 255; out[o * 4 + 3] = lit * 255;
  }
  return out;
}
