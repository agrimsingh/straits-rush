import * as THREE from 'three';

export const extOf = (p: string) => /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(p)?.[1].toLowerCase() ?? '';
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', svg: 'image/svg+xml' };
export const mimeOf = (p: string) => MIME[extOf(p)] ?? '';

export function fitSize(w: number, h: number, max: number): [number, number] {
  const s = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
}

/** Dimensions from PNG, JPEG or WebP headers without decoding. */
export function imageSize(buf: ArrayBuffer): [number, number] | null {
  const d = new DataView(buf), n = d.byteLength;
  if (n < 24) return null;
  const h = d.getUint32(0);
  if (h === 0x89504e47) return [d.getUint32(16), d.getUint32(20)];
  if (h === 0x52494646 && n >= 30 && d.getUint32(8) === 0x57454250) {
    const c = d.getUint32(12);
    if (c === 0x56503858) return [1 + (d.getUint32(24, true) & 0xffffff), 1 + (d.getUint32(26, true) >>> 8)];
    if (c === 0x56503820) return [d.getUint16(26, true) & 0x3fff, d.getUint16(28, true) & 0x3fff];
    if (c === 0x5650384c) { const b = d.getUint32(21, true); return [(b & 0x3fff) + 1, ((b >>> 14) & 0x3fff) + 1]; }
  }
  if (d.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i + 9 < n) {
      if (d.getUint8(i) !== 0xff) { i++; continue; }
      const m = d.getUint8(i + 1);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [d.getUint16(i + 7), d.getUint16(i + 5)];
      i += m === 0xff ? 1 : 2 + d.getUint16(i + 2);
    }
  }
  return null;
}

const channels = (f: number) => (f === THREE.RedFormat || f === THREE.RedIntegerFormat ? 1 : f === THREE.RGFormat ? 2 : f === THREE.RGBFormat ? 3 : 4);

let readback: { gl: WebGL2RenderingContext } | null | undefined;
/** Raw RGBA pixels. Canvas 2D would premultiply alpha and lose RGB under transparent texels, so read through WebGL. */
function readPixels(img: TexImageSource & { width: number; height: number }): Pixels | null {
  if (readback === undefined) {
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : typeof document !== 'undefined' ? document.createElement('canvas') : null;
    const gl = c?.getContext('webgl2') as WebGL2RenderingContext | null;
    readback = gl ? { gl } : null;
  }
  const gl = readback?.gl, { width, height } = img;
  if (!gl || gl.isContextLost() || Math.max(width, height) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return null;
  const tex = gl.createTexture(), fb = gl.createFramebuffer(), data = new Uint8Array(width * height * 4);
  try {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return null;
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return gl.getError() ? null : { data, width, height };
  } catch { return null; } finally { gl.deleteFramebuffer(fb); gl.deleteTexture(tex); }
}
interface Pixels { data: any; width: number; height: number }

function shrinkPixels(m: Pixels, max: number, c: number, type: number): Pixels {
  while (Math.max(m.width, m.height) > max) m = halve(m.data, m.width, m.height, c, type);
  return m;
}
const RAW: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
/** null when the image cannot be resampled losslessly with respect to alpha handling. */
async function shrinkImage(img: any, max: number): Promise<Pixels | null> {
  const tmp = typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement ? await createImageBitmap(img, RAW) : null;
  const px = readPixels(tmp ?? img);
  tmp?.close();
  return px ? shrinkPixels(px, max, 4, THREE.UnsignedByteType) : null;
}

/** Decode as THREE.TextureLoader does. Pixels are touched only when a finite `max` is exceeded. */
export async function decodeImage(buf: ArrayBuffer, path: string, max = Infinity): Promise<THREE.Texture> {
  const url = URL.createObjectURL(new Blob([buf], { type: mimeOf(path) }));
  let t: THREE.Texture;
  try { t = await new THREE.TextureLoader().loadAsync(url); } finally { URL.revokeObjectURL(url); }
  const img = t.image as HTMLImageElement;
  if (Math.max(img.width, img.height) <= max) return t;
  const m = await shrinkImage(img, max);
  if (!m) return t;
  const d = new THREE.DataTexture(m.data, m.width, m.height);
  d.flipY = true; d.magFilter = t.magFilter; d.minFilter = t.minFilter; d.generateMipmaps = t.generateMipmaps; d.needsUpdate = true;
  return d;
}

/** Halve float / 8-bit pixel data with a box filter. */
function halve(data: any, w: number, h: number, c: number, type: number) {
  const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), out = new data.constructor(nw * nh * c);
  const half = type === THREE.HalfFloatType;
  const get = half ? (i: number) => THREE.DataUtils.fromHalfFloat(data[i]) : (i: number) => data[i];
  for (let y = 0; y < nh; y++) {
    const y0 = Math.min(h - 1, y * 2) * w, y1 = Math.min(h - 1, y * 2 + 1) * w;
    for (let x = 0; x < nw; x++) {
      const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1);
      for (let k = 0; k < c; k++) {
        const v = (get((y0 + x0) * c + k) + get((y0 + x1) * c + k) + get((y1 + x0) * c + k) + get((y1 + x1) * c + k)) / 4;
        out[(y * nw + x) * c + k] = half ? THREE.DataUtils.toHalfFloat(v) : v;
      }
    }
  }
  return { data: out, width: nw, height: nh };
}

const done = new WeakMap<object, Promise<boolean>>();

/** Limit a decoded texture in place. Compressed textures drop leading mip levels. */
export function limitTexture(t: THREE.Texture, max: number): Promise<boolean> {
  const a = t as any, src = t.source as any, img = src.data;
  if (!img || !(max > 0) || a.isCubeTexture || a.isCompressedCubeTexture || a.isData3DTexture || a.isCompressedArrayTexture || Array.isArray(img)) return Promise.resolve(false);
  const prev = done.get(src);
  if (prev) return prev;
  const p = (async () => {
    let mips: any[] = t.mipmaps ?? [];
    if (mips.length > 1 || (a.isCompressedTexture && mips.length)) {
      let i = 0;
      while (i < mips.length - 1 && Math.max(mips[i].width, mips[i].height) > max) i++;
      if (!i) return false;
      mips = mips.slice(i);
      t.mipmaps = mips as any;
      if (a.isCompressedTexture) src.data = { width: mips[0].width, height: mips[0].height };
      else { src.data = { data: mips[0].data, width: mips[0].width, height: mips[0].height }; if (mips.length === 1 && !t.generateMipmaps) t.minFilter = THREE.LinearFilter; }
    } else {
      if (Math.max(img.width, img.height) <= max) return false;
      if (img.data) {
        const c = channels(t.format);
        if (img.data.length !== img.width * img.height * c || (t.type !== THREE.UnsignedByteType && t.type !== THREE.HalfFloatType && t.type !== THREE.FloatType)) return false;
        let m = { data: img.data, width: img.width, height: img.height };
        while (Math.max(m.width, m.height) > max) m = halve(m.data, m.width, m.height, c, t.type);
        src.data = m;
        if (mips.length === 1) t.mipmaps = [m] as any;
      } else {
        const m = typeof createImageBitmap === 'function' ? await shrinkImage(img, max) : null;
        if (!m) return false;
        src.data = m;
        (t as any).isDataTexture = true; // limitAll flags clones sharing this Source
      }
    }
    src.needsUpdate = true; t.needsUpdate = true;
    return true;
  })();
  done.set(src, p);
  return p;
}

/** Clones share a Source but not mipmaps; call on every texture after limiting the first. */
export async function limitAll(ts: Iterable<THREE.Texture>, max: (t: THREE.Texture) => number) {
  const first = new Map<object, THREE.Texture>();
  const jobs: Promise<unknown>[] = [];
  for (const t of ts) {
    const f = first.get(t.source);
    if (f) jobs.push(limitTexture(f, max(f)).then((ch) => { if (ch && t.mipmaps?.length) { t.mipmaps = f.mipmaps; t.minFilter = f.minFilter; t.needsUpdate = true; } if (ch && (f as any).isDataTexture) (t as any).isDataTexture = true; }));
    else { first.set(t.source, t); jobs.push(limitTexture(t, max(t))); }
  }
  await Promise.all(jobs);
}

/** Software decode of BC1/BC3 for devices without S3TC. */
export function decodeBC(data: Uint8Array, w: number, h: number, alpha: boolean, punch = false): Uint8Array {
  const out = new Uint8Array(w * h * 4), pal = new Uint8Array(16), al = new Uint8Array(8);
  let o = 0;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4) {
    const ao = o;
    if (alpha) {
      const a0 = data[o], a1 = data[o + 1];
      al[0] = a0; al[1] = a1;
      if (a0 > a1) for (let i = 1; i < 7; i++) al[i + 1] = ((7 - i) * a0 + i * a1) / 7;
      else { for (let i = 1; i < 5; i++) al[i + 1] = ((5 - i) * a0 + i * a1) / 5; al[6] = 0; al[7] = 255; }
      o += 8;
    }
    const c0 = data[o] | (data[o + 1] << 8), c1 = data[o + 2] | (data[o + 3] << 8);
    for (let i = 0; i < 2; i++) {
      const c = i ? c1 : c0, r = c >> 11, g = (c >> 5) & 63, b = c & 31;
      pal[i * 4] = (r << 3) | (r >> 2); pal[i * 4 + 1] = (g << 2) | (g >> 4); pal[i * 4 + 2] = (b << 3) | (b >> 2); pal[i * 4 + 3] = 255;
    }
    const four = alpha || c0 > c1;
    for (let k = 0; k < 3; k++) {
      pal[8 + k] = four ? (2 * pal[k] + pal[4 + k]) / 3 : (pal[k] + pal[4 + k]) / 2;
      pal[12 + k] = four ? (pal[k] + 2 * pal[4 + k]) / 3 : 0;
    }
    pal[11] = 255; pal[15] = four || !punch ? 255 : 0;
    for (let i = 0; i < 16; i++) {
      const x = bx + (i & 3), y = by + (i >> 2);
      if (x >= w || y >= h) continue;
      const idx = ((data[o + 4 + (i >> 2)] >> ((i & 3) * 2)) & 3) * 4, d = (y * w + x) * 4;
      out[d] = pal[idx]; out[d + 1] = pal[idx + 1]; out[d + 2] = pal[idx + 2]; out[d + 3] = pal[idx + 3];
      if (alpha) {
        const bit = i * 3, p = ao + 2 + (bit >> 3);
        out[d + 3] = al[((data[p] | (data[p + 1] << 8)) >> (bit & 7)) & 7];
      }
    }
    o += 8;
  }
  return out;
}

const BC_FORMATS: Record<number, [boolean, boolean]> = { 131: [false, false], 132: [false, false], 133: [false, true], 134: [false, true], 137: [true, false], 138: [true, false] };
const ktxFormat = (buf: ArrayBuffer) => (buf.byteLength > 48 ? new DataView(buf).getUint32(12, true) : 0);

/** Only for devices without S3TC: translate BC1/BC3 so the texture can be shown at all. */
function finishKtx(t: THREE.Texture, vk: number, s3tc: boolean): THREE.Texture {
  const bc = BC_FORMATS[vk];
  if (!bc || s3tc || (t as any).isCompressedCubeTexture) return t;
  const mips = (t.mipmaps as any[]).map((m) => ({ data: decodeBC(m.data, m.width, m.height, bc[0], bc[1]), width: m.width, height: m.height }));
  const d = new THREE.DataTexture(mips[0].data, mips[0].width, mips[0].height, THREE.RGBAFormat, THREE.UnsignedByteType);
  if (mips.length > 1) d.mipmaps = mips as any;
  d.minFilter = t.minFilter; d.magFilter = t.magFilter; d.colorSpace = t.colorSpace; d.flipY = t.flipY; d.generateMipmaps = false; d.needsUpdate = true;
  return d;
}

/** Drop leading mips of an uncompressed-container KTX2 before upload, so oversized levels never reach the loader. */
export function trimKtx(buf: ArrayBuffer, max: number): ArrayBuffer {
  if (buf.byteLength < 104) return buf;
  const d = new DataView(buf);
  const vk = d.getUint32(12, true), w = d.getUint32(20, true), h = d.getUint32(24, true), levels = d.getUint32(40, true);
  // Only plain containers, where levels are stored smallest first after the metadata.
  if (!vk || !BC_FORMATS[vk] && vk !== 37 && vk !== 43 || d.getUint32(28, true) || d.getUint32(32, true) > 1 || d.getUint32(36, true) !== 1 || d.getUint32(44, true) !== 0) return buf;
  let skip = 0;
  while (skip < levels - 1 && Math.max(w >> skip, h >> skip) > max) skip++;
  if (!skip) return buf;
  let end = 0;
  for (let i = skip; i < levels; i++) end = Math.max(end, Number(d.getBigUint64(80 + i * 24, true)) + Number(d.getBigUint64(88 + i * 24, true)));
  const out = buf.slice(0, end), o = new DataView(out), bytes = new Uint8Array(out);
  bytes.copyWithin(80, 80 + skip * 24, 80 + levels * 24);
  o.setUint32(20, Math.max(1, w >> skip), true); o.setUint32(24, Math.max(1, h >> skip), true); o.setUint32(40, levels - skip, true);
  return out;
}

/** Adapter with the surface GLTFLoader expects from a KTX2Loader. */
export function ktxAdapter(loader: any, max: () => number) {
  const adapter = {
    isKTX2Loader: true,
    parse(buf: ArrayBuffer, onLoad: (t: THREE.Texture) => void, onError: (e: any) => void) {
      const vk = ktxFormat(buf);
      try { loader.parse(Number.isFinite(max()) ? trimKtx(buf, max()) : buf, (t: THREE.Texture) => onLoad(finishKtx(t, vk, !!loader.workerConfig?.dxtSupported)), onError); } catch (e) { onError(e); }
    },
    load(url: string, onLoad: any, _p: any, onError: any) {
      const fl = new THREE.FileLoader(loader.manager).setResponseType('arraybuffer');
      fl.load(url, (b) => adapter.parse(b as ArrayBuffer, onLoad, onError), undefined, onError);
    },
    parseAsync: (buf: ArrayBuffer) => new Promise<THREE.Texture>((ok, fail) => adapter.parse(buf, ok, fail)),
  };
  return adapter;
}
