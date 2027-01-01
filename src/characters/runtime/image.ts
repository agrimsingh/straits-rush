/** Image decoding that keeps straight alpha, and resampling helpers. */
export interface Img { w: number; h: number; data: Uint8Array }

let gl: WebGL2RenderingContext | null | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;

const mime = (name: string) => { const e = name.split('.').pop()!.toLowerCase(); return `image/${e === 'jpg' ? 'jpeg' : e}`; };

function context() {
  if (gl === undefined) {
    try { gl = new OffscreenCanvas(1, 1).getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: false }) as WebGL2RenderingContext | null; } catch { gl = null; }
  }
  clearTimeout(idle);
  idle = setTimeout(() => { gl?.getExtension('WEBGL_lose_context')?.loseContext(); gl = undefined; }, 4000);
  return gl;
}

function webpOpaque(h: Uint8Array) {
  const tag = String.fromCharCode(h[12]!, h[13]!, h[14]!, h[15]!);
  if (tag === 'VP8 ') return true;
  if (tag === 'VP8X') return !(h[20]! & 0x10);
  if (tag === 'VP8L') return !(h[24]! & 0x10);
  return false;
}

/** WebCodecs hands back unpremultiplied pixels in the frame's own layout. */
async function decodeStraight(buf: ArrayBuffer, type: string): Promise<Img | null> {
  const dec = new ImageDecoder({ data: buf, type, colorSpaceConversion: 'none' });
  try {
    const { image } = await dec.decode();
    try {
      const f = image.format, w = image.displayWidth, h = image.displayHeight;
      if (f !== 'BGRA' && f !== 'RGBA' && f !== 'BGRX' && f !== 'RGBX') return null;
      const data = new Uint8Array(w * h * 4);
      await image.copyTo(data, { layout: [{ offset: 0, stride: w * 4 }] });
      if (f[0] === 'B') for (let i = 0; i < data.length; i += 4) { const t = data[i]!; data[i] = data[i + 2]!; data[i + 2] = t; }
      if (f[3] === 'X') for (let i = 3; i < data.length; i += 4) data[i] = 255;
      return { w, h, data };
    } finally { image.close(); }
  } finally { dec.close(); }
}

/** Decode an encoded image, scaled down so its longer side is at most `max`. */
export async function decodeImage(buf: ArrayBuffer, name: string, max: number): Promise<Img> {
  const type = mime(name);
  // JPEG has no alpha, so a 2D canvas reads it exactly without a second GL context.
  const opaque = type === 'image/jpeg' || (type === 'image/webp' && webpOpaque(new Uint8Array(buf, 0, Math.min(32, buf.byteLength))));
  if (!opaque && typeof ImageDecoder !== 'undefined') {
    try {
      const img = await decodeStraight(buf, type);
      if (img) {
        const big = Math.max(img.w, img.h);
        if (big <= max) return img;
        const k = max / big;
        return resize(img, Math.max(1, Math.round(img.w * k)), Math.max(1, Math.round(img.h * k)));
      }
    } catch { /* fall through */ }
  }
  const blob = new Blob([buf], { type });
  const opt: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let bmp = await createImageBitmap(blob, opt);
  const big = Math.max(bmp.width, bmp.height);
  if (big > max) {
    const k = max / big, w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const small = await createImageBitmap(blob, { ...opt, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
    bmp.close(); bmp = small;
  }
  const w = bmp.width, h = bmp.height, data = new Uint8Array(w * h * 4);
  const g = opaque ? null : context();
  if (g && !g.isContextLost()) {
    // A 2D canvas would premultiply and destroy colour under zero alpha.
    const t = g.createTexture(), fb = g.createFramebuffer();
    g.bindTexture(g.TEXTURE_2D, t);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, bmp);
    g.bindFramebuffer(g.FRAMEBUFFER, fb);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, data);
    g.deleteFramebuffer(fb); g.deleteTexture(t);
  } else {
    const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
    c.drawImage(bmp, 0, 0); data.set(c.getImageData(0, 0, w, h).data);
  }
  bmp.close();
  return { w, h, data };
}

/** Bilinear resample (box filtered when shrinking by two or more). */
export function resize(src: Img, w: number, h: number): Img {
  if (src.w === w && src.h === h) return src;
  const out = new Uint8Array(w * h * 4), S = src.data, fx = src.w / w, fy = src.h / h;
  if (fx === 2 && fy === 2) {
    const row = src.w * 4;
    for (let y = 0, o = 0; y < h; y++) for (let x = 0, s = y * 2 * row; x < w; x++, s += 8) for (let c = 0; c < 4; c++, o++) out[o] = (S[s + c]! + S[s + 4 + c]! + S[s + row + c]! + S[s + row + 4 + c]! + 2) >> 2;
    return { w, h, data: out };
  }
  const nx = Math.max(1, Math.min(4, Math.round(fx))), ny = Math.max(1, Math.min(4, Math.round(fy)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < ny; j++) {
      const sy = Math.min(src.h - 1, Math.floor((y + (j + 0.5) / ny) * fy)) * src.w;
      for (let i = 0; i < nx; i++) {
        const o = (sy + Math.min(src.w - 1, Math.floor((x + (i + 0.5) / nx) * fx))) * 4;
        r += S[o]!; g += S[o + 1]!; b += S[o + 2]!; a += S[o + 3]!;
      }
    }
    const n = nx * ny, o = (y * w + x) * 4;
    out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
  }
  return { w, h, data: out };
}
