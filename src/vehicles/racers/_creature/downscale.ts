/**
 * Halve a packed creature texture. Its alpha carries data, so RGB must survive where alpha is 0;
 * a 2D canvas would premultiply it away. Browsers whose bitmap resize does not preserve RGB are
 * served through WebGL readback on the game's renderer.
 */
import * as THREE from 'three';

const RAW: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
// 4x4 lossless WebP of rgb(200,100,50) with alpha 0.
const PROBE = 'UklGRhwAAABXRUJQVlA4TBAAAAAvA8AAEAdQsiJXJgIR0f8A';

const resized = (blob: Blob, n: number, m = n) => createImageBitmap(blob, { ...RAW, resizeWidth: n, resizeHeight: m, resizeQuality: 'medium' });

/** Full-resolution RGBA bytes of a bitmap, read back unpremultiplied. */
function readBack(gl: WebGL2RenderingContext, bmp: ImageBitmap): Uint8Array {
  const tex = gl.createTexture(), fb = gl.createFramebuffer();
  const out = new Uint8Array(bmp.width * bmp.height * 4);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.readPixels(0, 0, bmp.width, bmp.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
  gl.deleteFramebuffer(fb);
  gl.deleteTexture(tex);
  return out;
}

/** 2x2 box filter over every channel independently. */
export function boxHalve(src: Uint8Array, n: number, m = n): Uint8Array {
  const h = n >> 1, rows = m >> 1, out = new Uint8Array(h * rows * 4);
  for (let y = 0, o = 0; y < rows; y++) {
    for (let x = 0; x < h; x++) {
      const a = (y * 2 * n + x * 2) * 4, b = a + n * 4;
      for (let c = 0; c < 4; c++) out[o++] = (src[a + c] + src[a + 4 + c] + src[b + c] + src[b + 4 + c] + 2) >> 2;
    }
  }
  return out;
}

const PROBE_KEY = 'vehicles.bitmapResize';
let probe: Promise<boolean> | null = null;

/** First pixel as RGBA through WebCodecs, without touching the GPU. Null when unavailable. */
async function cpuPixel(bmp: ImageBitmap): Promise<Uint8Array | null> {
  if (typeof VideoFrame === 'undefined') return null;
  let f: VideoFrame | null = null;
  try {
    f = new VideoFrame(bmp, { timestamp: 0 });
    if (f.format !== 'RGBA' && f.format !== 'BGRA') return null;
    const px = new Uint8Array(f.allocationSize());
    await f.copyTo(px);
    return f.format === 'BGRA' ? Uint8Array.of(px[2], px[1], px[0], px[3]) : px;
  } catch { return null; } finally { f?.close(); }
}

/** Reads on the CPU where possible; otherwise on a throwaway context, because a readback on the game's context waits for all queued GPU work. */
function nativeIsSafe(): Promise<boolean> {
  return probe ??= (async () => {
    try {
      const tag = navigator.userAgent, cached = globalThis.localStorage?.getItem(PROBE_KEY);
      if (cached?.slice(1) === tag) return cached[0] === '1';
      const bytes = Uint8Array.from(atob(PROBE), (c) => c.charCodeAt(0));
      const bmp = await resized(new Blob([bytes], { type: 'image/webp' }), 2);
      let px = bmp.width === 2 ? await cpuPixel(bmp) : null;
      // Only trust a pass from the CPU path; confirm anything else on the GPU.
      if (px && !(Math.abs(px[0] - 200) < 6 && Math.abs(px[1] - 100) < 6)) px = null;
      if (!px && bmp.width === 2) {
        const gl = new OffscreenCanvas(1, 1).getContext('webgl2') as WebGL2RenderingContext | null;
        if (!gl) { bmp.close(); return false; }
        px = readBack(gl, bmp);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      bmp.close();
      const ok = !!px && Math.abs(px[0] - 200) < 6 && Math.abs(px[1] - 100) < 6;
      try { globalThis.localStorage?.setItem(PROBE_KEY, (ok ? '1' : '0') + tag); } catch { /* storage unavailable */ }
      return ok;
    } catch { return false; }
  })();
}

/** Decode `blob` (n x m) at half size. Without a renderer the full image is kept. */
export async function decodeHalf(blob: Blob, n: number, renderer: THREE.WebGLRenderer | null, m = n): Promise<THREE.Texture> {
  if (!renderer) return new THREE.Texture(await createImageBitmap(blob, RAW));
  if (await nativeIsSafe()) return new THREE.Texture(await resized(blob, n >> 1, m >> 1));
  const bmp = await createImageBitmap(blob, RAW);
  const data = boxHalve(readBack(renderer.getContext() as WebGL2RenderingContext, bmp), bmp.width, bmp.height);
  renderer.resetState();
  bmp.close();
  return new THREE.DataTexture(data, n >> 1, m >> 1, THREE.RGBAFormat);
}
