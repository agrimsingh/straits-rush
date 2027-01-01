/** Block-compressed upload of the Bayfront artwork, sized for the quality tier. */
import * as THREE from 'three';
import { canvasTexture, counted } from '../../../runtime/texture';

/** Layout of the shared artwork texture `uBfArt`, in the pixels of `../art.ts`. */
export const ART_W = 4096, ART_H = 2560;

/** Width of the uploaded artwork per quality level. It is an atlas of many surfaces, so `low` keeps 1024 to stay legible. */
export const artWidth = (level: number) => (level <= 0 ? 1024 : level === 1 ? 2048 : 4096);

const to565 = (r: number, g: number, b: number) => ((Math.round(r * (31 / 255)) << 11) | (Math.round(g * (63 / 255)) << 5) | Math.round(b * (31 / 255)));
const clamp8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Opaque BC1 encoder. Endpoints lie on the principal axis of each block, so coloured text keeps its hue. */
export function encodeBC1(src: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8Array {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), out = new Uint8Array(bw * bh * 8), px = new Float32Array(48);
  let o = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, o += 8) {
    let mr = 0, mg = 0, mb = 0;
    for (let i = 0; i < 16; i++) {
      const s = (Math.min(h - 1, by * 4 + (i >> 2)) * w + Math.min(w - 1, bx * 4 + (i & 3))) * 4;
      mr += px[i * 3] = src[s]; mg += px[i * 3 + 1] = src[s + 1]; mb += px[i * 3 + 2] = src[s + 2];
    }
    mr /= 16; mg /= 16; mb /= 16;
    let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0;
    for (let i = 0; i < 48; i += 3) {
      const r = px[i] - mr, g = px[i + 1] - mg, b = px[i + 2] - mb;
      rr += r * r; rg += r * g; rb += r * b; gg += g * g; gb += g * b; bb += b * b;
    }
    let c0 = to565(mr, mg, mb), c1 = c0;
    if (rr + gg + bb > 8) {
      let ar = rr + rg + rb + 0.1, ag = rg + gg + gb + 0.1, ab = rb + gb + bb + 0.1;
      for (let k = 0; k < 4; k++) {
        const x = rr * ar + rg * ag + rb * ab, y = rg * ar + gg * ag + gb * ab, z = rb * ar + gb * ag + bb * ab;
        const m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) || 1; ar = x / m; ag = y / m; ab = z / m;
      }
      const l = Math.hypot(ar, ag, ab) || 1; ar /= l; ag /= l; ab /= l;
      let lo = 1e9, hi = -1e9;
      for (let i = 0; i < 48; i += 3) { const t = (px[i] - mr) * ar + (px[i + 1] - mg) * ag + (px[i + 2] - mb) * ab; if (t < lo) lo = t; if (t > hi) hi = t; }
      const inset = (hi - lo) / 32; lo += inset; hi -= inset;
      c0 = to565(clamp8(mr + ar * hi), clamp8(mg + ag * hi), clamp8(mb + ab * hi));
      c1 = to565(clamp8(mr + ar * lo), clamp8(mg + ag * lo), clamp8(mb + ab * lo));
      if (c0 < c1) { const t = c0; c0 = c1; c1 = t; }
    }
    out[o] = c0 & 255; out[o + 1] = c0 >> 8; out[o + 2] = c1 & 255; out[o + 3] = c1 >> 8;
    if (c0 === c1) continue;
    const r1 = (c1 >> 11) * 8.226, g1 = ((c1 >> 5) & 63) * 4.048, b1 = (c1 & 31) * 8.226;
    const dr = (c0 >> 11) * 8.226 - r1, dg = ((c0 >> 5) & 63) * 4.048 - g1, db = (c0 & 31) * 8.226 - b1;
    const k = 3 / (dr * dr + dg * dg + db * db);
    for (let i = 0; i < 16; i++) {
      const t = Math.round(((px[i * 3] - r1) * dr + (px[i * 3 + 1] - g1) * dg + (px[i * 3 + 2] - b1) * db) * k);
      out[o + 4 + (i >> 2)] |= (t <= 0 ? 1 : t === 1 ? 3 : t === 2 ? 2 : 0) << ((i & 3) * 2);
    }
  }
  return out;
}

/** Halves an RGBA image. */
function halve(src: Uint8ClampedArray, w: number, h: number) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1), y0 = Math.min(h - 1, y * 2) * w, y1 = Math.min(h - 1, y * 2 + 1) * w;
    for (let c = 0; c < 3; c++) out[(y * W + x) * 4 + c] = (src[(y0 + x0) * 4 + c] + src[(y0 + x1) * 4 + c] + src[(y1 + x0) * 4 + c] + src[(y1 + x1) * 4 + c] + 2) >> 2;
    out[(y * W + x) * 4 + 3] = 255;
  }
  return { data: out, w: W, h: H };
}

/** Mip chain in BC1, flipped so that v runs up as in a canvas texture. */
export function bc1Chain(src: Uint8ClampedArray, w: number, h: number) {
  let data = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) data.set(src.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4);
  const mips: { data: Uint8Array; width: number; height: number }[] = [];
  for (;;) {
    mips.push({ data: encodeBC1(data, w, h), width: w, height: h });
    if (w === 1 && h === 1) return mips;
    ({ data, w, h } = halve(data, w, h));
  }
}

/** Uploads `c` as BC1 where the device supports it, otherwise as a canvas texture. */
export function artTexture(c: HTMLCanvasElement, r: THREE.WebGLRenderer | undefined): THREE.Texture {
  if (!r?.extensions?.has('WEBGL_compressed_texture_s3tc') || !r.extensions.has('WEBGL_compressed_texture_s3tc_srgb')) return counted(canvasTexture(c));
  const mips = bc1Chain(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  const t = new THREE.CompressedTexture(mips as unknown as ImageData[], c.width, c.height, THREE.RGB_S3TC_DXT1_Format as THREE.CompressedPixelFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return counted(t);
}
