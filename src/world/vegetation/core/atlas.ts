import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType, type Texture } from 'three';
import { host } from './env';
import { atlasPath, type AtlasManifest } from './model';

/** Decode an image to bottom-up RGBA bytes without premultiplication. */
export async function decodeImage(buf: ArrayBuffer): Promise<{ w: number; h: number; data: Uint8Array }> {
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' });
  const { width: w, height: h } = bmp;
  const gl = scratch();
  const tex = gl.createTexture(), fb = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  bmp.close();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const data = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
  return { w, h, data };
}
let ctx: WebGL2RenderingContext | null = null;
function scratch(): WebGL2RenderingContext {
  if (!ctx) ctx = new OffscreenCanvas(1, 1).getContext('webgl2') as WebGL2RenderingContext;
  return ctx;
}

/** CPU mip chain for albedo that preserves alpha-test coverage (Castaño). */
export function coverageMips(w: number, h: number, data: Uint8Array, cutoff = 128) {
  const mips = [{ data, width: w, height: h }];
  let base = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] >= cutoff) base++;
  base /= w * h;
  let prev = data, pw = w, ph = h;
  let raw = data;
  while (pw > 1 || ph > 1) {
    const nw = Math.max(1, pw >> 1), nh = Math.max(1, ph >> 1);
    const next = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const x0 = Math.min(pw - 1, x * 2), x1 = Math.min(pw - 1, x * 2 + 1), y0 = Math.min(ph - 1, y * 2), y1 = Math.min(ph - 1, y * 2 + 1);
      const a = (y0 * pw + x0) * 4, b = (y0 * pw + x1) * 4, c = (y1 * pw + x0) * 4, d = (y1 * pw + x1) * 4;
      const wa = raw[a + 3] + 4, wb = raw[b + 3] + 4, wc = raw[c + 3] + 4, wd = raw[d + 3] + 4, ws = wa + wb + wc + wd;
      const o = (y * nw + x) * 4;
      for (let k = 0; k < 3; k++) next[o + k] = (raw[a + k] * wa + raw[b + k] * wb + raw[c + k] * wc + raw[d + k] * wd) / ws;
      next[o + 3] = (raw[a + 3] + raw[b + 3] + raw[c + 3] + raw[d + 3] + 2) >> 2;
    }
    raw = next;
    let lo = 0.5, hi = 4;
    const n = nw * nh;
    for (let it = 0; it < 8; it++) {
      const s = (lo + hi) / 2, th = cutoff / s;
      let cnt = 0;
      for (let i = 3; i < next.length; i += 4) if (next[i] >= th) cnt++;
      if (cnt / n < base) lo = s; else hi = s;
    }
    prev = next.slice();
    const s = Math.min(hi, 3);
    for (let i = 3; i < prev.length; i += 4) prev[i] = Math.min(255, prev[i] * s);
    mips.push({ data: prev, width: nw, height: nh });
    pw = nw; ph = nh;
  }
  return mips;
}

export interface LoadedAtlas { manifest: AtlasManifest; albedo: Texture; surface: Texture }
const cache = new Map<string, Promise<LoadedAtlas>>();

export const loadManifest = async (id: string): Promise<AtlasManifest> => JSON.parse(new TextDecoder().decode(await host.load(atlasPath(id, 'json'))));

export function loadAtlas(id: string): Promise<LoadedAtlas> {
  let p = cache.get(id);
  if (!p) {
    p = (async () => {
      const [manifest, A, S] = await Promise.all([
        loadManifest(id),
        host.load(atlasPath(id, 'albedo.webp')).then(decodeImage),
        host.load(atlasPath(id, 'surface.webp')).then(decodeImage),
      ]);
      const mk = (im: typeof A, srgb: boolean) => {
        const t = new DataTexture(im.data, im.w, im.h, RGBAFormat, UnsignedByteType);
        t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
        t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 4;
        t.generateMipmaps = true;
        const wrap = manifest.kind === 'bark' && manifest.tiling !== false ? RepeatWrapping : ClampToEdgeWrapping;
        t.wrapS = t.wrapT = wrap;
        t.needsUpdate = true;
        return t;
      };
      const albedo = mk(A, true), surface = mk(S, false);
      if (manifest.kind === 'foliage') {
        (albedo as { mipmaps: unknown }).mipmaps = coverageMips(A.w, A.h, A.data);
        albedo.generateMipmaps = false;
      }
      return { manifest, albedo, surface };
    })();
    cache.set(id, p);
  }
  return p;
}
