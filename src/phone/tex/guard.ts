/**
 * Safety net under textures that kept desktop code makes for itself. Just before three first uploads
 * a texture, unsupported block formats are decoded and oversized mipmapped images are stored smaller
 * on the GPU. The JavaScript side of those images is left as it was.
 */
import * as THREE from 'three';
import { decodeInPlace, gpuSupports, isBC } from './bc';
import type { TexCaps } from './formats';
import { gpuBytes, skipMips, texInfo } from './loader';

export const guardStats = { cap: 0, capped: 0, savedBytes: 0, decoded: 0, seen: 0 };
/** The first textures the guard shrank, e.g. 'ImageBitmap 1024x1024 -> 512x512'. */
export const guardLog: string[] = [];
const note = (t: any, w: number, h: number, k: number) => {
  if (guardLog.length < 24) guardLog.push(`${t.name || (t.isCompressedTexture ? 'compressed' : t.isDataTexture ? 'data' : t.image?.constructor?.name ?? 'image')} ${w}x${h} -> ${w >> k}x${h >> k}`);
};

const RGBA8 = 0x8058, SRGB8_A8 = 0x8c43, TEX2D = 0x0de1, TEX0 = 0x84c0, READ_FB = 0x8ca8, COLOR0 = 0x8ce0;

/** Halvings that bring a texture near `cap`. A quarter over is tolerated, so 576 stays under a 512 cap. */
export function halvings(w: number, h: number, cap: number): number {
  let k = 0;
  while (cap > 0 && Math.max(w, h) >> k > cap * 1.25 && Math.min(w, h) >> (k + 1) >= 16) k++;
  return k;
}

interface Capped { k: number; w: number; h: number; fmt: number }
let pending: { t: THREE.Texture; w: number; h: number; k: number } | null = null;
let caps: TexCaps | null = null;
let hooked = false;
const guarded = new WeakSet<object>();

/** Textures painted or computed at runtime are often atlases or distance fields, so they get more room. */
const GENERATED_CAP = 2048;
function decodedFile(t: any, img: any): boolean {
  if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) return true;
  if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) return true;
  // Vehicle decoders fall back to pixel data where bitmap resizing is unsafe.
  return !!t.isDataTexture && !!t.userData?.shared && t.flipY === false && !t.name;
}

/** Decide about one texture before its first upload. */
export function inspect(t: any, c: TexCaps, cap: number) {
  pending = null;
  if (t.isRenderTargetTexture || t.isDepthTexture || t.isVideoTexture || t.isExternalTexture || t.isFramebufferTexture || t.userData?.keepSize) return;
  const img = t.image;
  if (!img || texInfo(t)) return;
  guardStats.seen++;
  if (t.isCompressedTexture) {
    if (t.mipmaps?.length && !t.isCompressedArrayTexture && t.source.dataReady) {
      const before = gpuBytes(t), k = halvings(t.mipmaps[0].width, t.mipmaps[0].height, cap);
      if (k) { note(t, t.mipmaps[0].width, t.mipmaps[0].height, k); skipMips(t, Math.max(t.mipmaps[0].width, t.mipmaps[0].height) >> k); guardStats.capped++; guardStats.savedBytes += before - gpuBytes(t); }
    }
    if (isBC(t.format) && !gpuSupports(t.format, c) && t.source.dataReady) { decodeInPlace(t); guardStats.decoded++; }
    return;
  }
  if (Array.isArray(img) || t.isDataArrayTexture || t.isData3DTexture || !t.generateMipmaps || t.mipmaps?.length) return;
  if (t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || !t.source.dataReady) return;
  if (t.minFilter === THREE.NearestFilter || t.minFilter === THREE.LinearFilter || t.updateRanges?.length) return;
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const k = halvings(w, h, decodedFile(t, img) ? cap : Math.max(cap, GENERATED_CAP));
  if (k) pending = { t, w, h, k };
}

function hookTextures() {
  if (hooked) return;
  hooked = true;
  const proto = THREE.Texture.prototype as any, add = proto.addEventListener;
  // three registers a 'dispose' listener on each texture immediately before allocating its storage.
  proto.addEventListener = function (type: string, fn: unknown) {
    if (type === 'dispose' && caps && this.isTexture) { try { inspect(this, caps, guardStats.cap); } catch (e) { console.warn('[phone-tex] guard', e); } }
    return add.call(this, type, fn);
  };
}

export function guardRenderer(r: THREE.WebGLRenderer, c: TexCaps, cap: number) {
  const gl = r.getContext?.() as WebGL2RenderingContext | undefined;
  if (!gl || guarded.has(gl)) return;
  guarded.add(gl);
  caps = c; guardStats.cap = cap;
  hookTextures();

  const capped = new WeakMap<WebGLTexture, Capped>();
  let any = false, unit = 0, fb: WebGLFramebuffer | null = null, readFb: WebGLFramebuffer | null = null;
  const bound: (WebGLTexture | null)[] = [];
  const active = gl.activeTexture.bind(gl), bind = gl.bindTexture.bind(gl), storage = gl.texStorage2D.bind(gl);
  const sub = gl.texSubImage2D.bind(gl) as (...a: any[]) => void, bindFb = gl.bindFramebuffer.bind(gl);
  readFb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
  unit = gl.getParameter(gl.ACTIVE_TEXTURE) - TEX0;

  gl.activeTexture = (u: number) => { unit = u - TEX0; active(u); };
  gl.bindTexture = (target: number, t: WebGLTexture | null) => { if (target === TEX2D) bound[unit] = t; bind(target, t); };
  gl.bindFramebuffer = (target: number, f: WebGLFramebuffer | null) => { if (target !== gl.DRAW_FRAMEBUFFER) readFb = f; bindFb(target, f); };

  gl.texStorage2D = (target: number, levels: number, fmt: number, w: number, h: number) => {
    const p = pending; pending = null;
    const t = bound[unit];
    if (p && t && target === TEX2D && (r.properties.get(p.t) as any).__webglTexture === t && p.w === w && p.h === h && (fmt === RGBA8 || fmt === SRGB8_A8) && levels > p.k + 1) {
      capped.set(t, { k: p.k, w, h, fmt }); any = true; note(p.t, w, h, p.k);
      const full = (w * h * 16) / 3;
      guardStats.capped++; guardStats.savedBytes += Math.round(full - full / 4 ** p.k);
      storage(target, Math.floor(levels) - p.k, fmt, w >> p.k, h >> p.k);
      return;
    }
    storage(target, levels, fmt, w, h);
  };

  (gl as any).texSubImage2D = function (target: number, level: number, x: number, y: number, ...rest: any[]) {
    const t = any && target === TEX2D ? bound[unit] : null, c2 = t && capped.get(t);
    if (!c2) return sub(target, level, x, y, ...rest);
    if (level >= c2.k) return sub(target, level - c2.k, x, y, ...rest);
    if (level > 0 || x || y || (rest.length >= 5 && (rest[0] !== c2.w || rest[1] !== c2.h))) return;
    // Downscale on the GPU so colour under transparent texels survives.
    const tmp = gl.createTexture();
    bind(TEX2D, tmp);
    storage(TEX2D, c2.k + 1, c2.fmt, c2.w, c2.h);
    sub(TEX2D, 0, 0, 0, ...rest);
    gl.generateMipmap(TEX2D);
    fb ??= gl.createFramebuffer();
    bindFb(READ_FB, fb);
    gl.framebufferTexture2D(READ_FB, COLOR0, TEX2D, tmp, c2.k);
    bind(TEX2D, t!);
    gl.copyTexSubImage2D(TEX2D, 0, 0, 0, 0, 0, c2.w >> c2.k, c2.h >> c2.k);
    gl.framebufferTexture2D(READ_FB, COLOR0, TEX2D, null, 0);
    bindFb(READ_FB, readFb);
    gl.deleteTexture(tmp);
  };
}
