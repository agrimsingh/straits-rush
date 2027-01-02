// Spreads the packer's main-thread work over frames and uploads compressed copies beside the originals.
import * as THREE from 'three';
import type { Encoded } from './encode';
import { codecFormat } from '../mem/gputex/rules';

/** Main-thread ms per frame while playing, and per turn behind a loading screen. */
export const FRAME_MS = 2, LOAD_MS = 12;
const COPY = 2 << 20, SEND = 512 << 10;

const nextFrame = () => new Promise<void>((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));
const nextTurn = () => new Promise<void>((r) => setTimeout(r, 0));

/** One shared allowance of main-thread time per frame. */
export class Pacer {
  private used = 0;
  private turn: Promise<void> | null = null;
  /** Ms spent in the current frame at most. */
  worstFrame = 0;
  total = 0;
  worst = 0;
  constructor(private free: () => boolean = () => false, private now = () => performance.now(), private frame = nextFrame, private soon = nextTurn) {}

  private get budget() { return this.free() ? LOAD_MS : FRAME_MS; }

  /** Resolves once this frame has time left. */
  async ready() {
    while (this.used >= this.budget) {
      this.turn ??= (this.free() ? this.soon() : this.frame()).then(() => { this.used = 0; this.turn = null; });
      await this.turn;
    }
  }

  /** Runs `f` and charges its time. */
  run<T>(f: () => T): T {
    const t0 = this.now();
    try { return f(); } finally {
      const d = this.now() - t0;
      this.used += d; this.total += d; this.worst = Math.max(this.worst, d);
      if (!this.free()) this.worstFrame = Math.max(this.worstFrame, this.used);
      // time charged outside `ready` also lapses with the frame
      if (!this.turn && this.used < this.budget) this.turn = (this.free() ? this.soon() : this.frame()).then(() => { this.used = 0; this.turn = null; });
    }
  }

  async copy(d: Uint8Array | Uint8ClampedArray) {
    const src = new Uint8Array(d.buffer, d.byteOffset, d.byteLength), out = new Uint8Array(src.length);
    for (let i = 0; i < src.length; i += COPY) { await this.ready(); this.run(() => out.set(src.subarray(i, i + COPY), i)); }
    return out;
  }
}

export const packedFormat = (e: Encoded) => e.codec ? codecFormat(e.codec, false).three : (e.alpha ? THREE.RGBA_S3TC_DXT5_Format : THREE.RGB_S3TC_DXT1_Format) as THREE.CompressedPixelFormat;
const KEYS = ['wrapS', 'wrapT', 'wrapR', 'magFilter', 'minFilter', 'anisotropy', 'internalFormat', 'type', 'mipmapsAutoUpdate', 'colorSpace'];

/** A compressed copy of `t` on the GPU. It shares a data image so owners still find their pixels. */
export function stand(t: any, e: Encoded) {
  const { depth } = t.image, { width: w, height: h } = e.mips[0], f = packedFormat(e), mips = e.mips as any;
  const s: any = t.isDataArrayTexture || t.isCompressedArrayTexture ? new THREE.CompressedArrayTexture(mips, w, h, depth, f) : new THREE.CompressedTexture(mips, w, h, f);
  for (const k of KEYS) if (t[k] !== undefined) s[k] = t[k];
  s.flipY = false; s.generateMipmaps = false; s.premultiplyAlpha = false; s.unpackAlignment = 4;
  if ('data' in t.image && (Object.getOwnPropertyDescriptor(t.image, 'data')?.get || t.image.data)) s.source.data = t.image;
  s.needsUpdate = true;
  return s as THREE.Texture;
}

/**
 * WebGL refuses compressed uploads while flipping or premultiplying is left on, and three leaves both as they
 * were when the image is a bitmap.
 */
export function plainUnpack(r: THREE.WebGLRenderer) {
  const gl = r.getContext() as WebGL2RenderingContext;
  r.state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); r.state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
}

/** Throws when WebGL rejected an upload. Each call waits for the GPU process, so use it sparingly. */
export function checkUpload(r: THREE.WebGLRenderer) {
  const gl = r.getContext() as WebGL2RenderingContext, err = gl.getError();
  if (err) throw new Error(`compressed upload failed: 0x${err.toString(16)}`);
}
/** Forgets errors left by earlier, unrelated calls. */
export function clearErrors(r: THREE.WebGLRenderer) {
  const gl = r.getContext() as WebGL2RenderingContext;
  for (let i = 0; i < 8 && gl.getError(); i++);
}

/**
 * Uploads `e` into a stand-in for `t` a slice at a time. Null when `alive` turns false on the way.
 * Throws, leaving nothing behind, when the upload fails. `check` also asks WebGL for errors.
 */
export async function stage(r: THREE.WebGLRenderer, t: any, e: Encoded, pacer: Pacer, alive: () => boolean, check = false): Promise<THREE.Texture | null> {
  await pacer.ready();
  if (!alive()) return null;
  const s: any = stand(t, e);
  try { return await fill(r, t, s, e, pacer, alive, check); } catch (err) { s.source.dataReady = true; s.dispose(); throw err; }
}

async function fill(r: THREE.WebGLRenderer, t: any, s: any, e: Encoded, pacer: Pacer, alive: () => boolean, check: boolean): Promise<THREE.Texture | null> {
  const arr = !!s.isCompressedArrayTexture, layers = arr ? t.image.depth : 1;
  const handle = () => (r.properties.get(s) as any).__webglTexture as WebGLTexture | undefined;
  s.source.dataReady = false;
  pacer.run(() => { if (check) clearErrors(r); plainUnpack(r); r.initTexture(s); if (check) checkUpload(r); });
  s.source.dataReady = true;
  const gl = r.getContext() as WebGL2RenderingContext, st = r.state, H = handle(), target = arr ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
  const srgb = THREE.ColorManagement.getTransfer(t.colorSpace) === THREE.SRGBTransfer;
  const other = e.codec && codecFormat(e.codec, srgb);
  const fmt = other ? other.gl : e.alpha ? (srgb ? 0x8c4f : 0x83f3) : (srgb ? 0x8c4c : 0x83f0), block = other ? other.block : e.alpha ? 16 : 8;
  const drop = () => { s.dispose(); return null; };
  if (!H) return drop();
  for (let l = 0; l < e.mips.length; l++) {
    const { data, width: w, height: h } = e.mips[l] as { data: Uint8Array; width: number; height: number };
    const row = Math.ceil(w / 4) * block, rows = Math.ceil(h / 4), per = row * rows, step = Math.max(1, Math.floor(SEND / row));
    let z = 0, y = 0;
    while (z < layers) {
      await pacer.ready();
      if (!alive() || handle() !== H || gl.isContextLost()) return drop();
      const verify = check && l === 0 && z === 0 && y === 0;
      pacer.run(() => {
        if (verify) clearErrors(r);
        plainUnpack(r);
        st.bindTexture(target, H);
        let sent = 0;
        while (z < layers && sent < SEND) {
          if (arr && y === 0 && per <= SEND) {
            const n = Math.min(layers - z, Math.max(1, Math.floor(SEND / per)));
            gl.compressedTexSubImage3D(target, l, 0, 0, z, w, h, n, fmt, data.subarray(z * per, (z + n) * per));
            z += n; sent += n * per; continue;
          }
          const n = Math.min(step, rows - y), hh = Math.min(n * 4, h - y * 4), at = z * per + y * row;
          if (arr) gl.compressedTexSubImage3D(target, l, 0, y * 4, z, w, hh, 1, fmt, data.subarray(at, at + n * row));
          else gl.compressedTexSubImage2D(target, l, 0, y * 4, w, hh, fmt, data.subarray(at, at + n * row));
          sent += n * row; y += n;
          if (y >= rows) { y = 0; z++; }
        }
        if (verify) checkUpload(r);
      });
    }
  }
  return s;
}
