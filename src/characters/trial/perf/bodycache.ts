/** Holds the textures of the solid spectators in use on the GPU, one cell per slot pair. */
import * as THREE from 'three';
import type { Mip } from '../../../world/landmarks/_kit/texpack/bc';
import { decodeImage } from '../../runtime/image';
import type { Loaded } from '../r2/textures';
import { TILE_LEVELS, type MeshRange, type Tiles } from './bodytiles';
import type { TileJob } from './bodytiles.worker';

const SRGB_DXT1 = 0x8c4c, DXT5 = 0x83f3;

interface Sheet extends Loaded { mips: Mip[]; w: number; h: number; block: number; gl: number }

function sheet(w: number, h: number, levels: number, srgb: boolean): Sheet {
  const block = srgb ? 8 : 16, mips: Mip[] = [];
  for (let i = 0; i < levels; i++) mips.push({ data: new Uint8Array(((w >> i) / 4) * ((h >> i) / 4) * block), width: w >> i, height: h >> i });
  const tex = new THREE.CompressedTexture(mips as any, w, h, (srgb ? THREE.RGB_S3TC_DXT1_Format : THREE.RGBA_S3TC_DXT5_Format) as THREE.CompressedPixelFormat);
  tex.generateMipmaps = false; tex.flipY = false;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = srgb ? 4 : 1; tex.needsUpdate = true;
  return { tex, mips, w, h, block, gl: srgb ? SRGB_DXT1 : DXT5, bytes: mips.reduce((s, m) => s + m.data.byteLength, 0), format: srgb ? 'bc1' : 'bc3' };
}

export class BodyCache {
  readonly color: Loaded;
  readonly detail: Loaded;
  /** Bytes of compressed tiles kept off the GPU. */
  readonly storeBytes: number;
  private cols: number;
  private W: number; private H: number;

  constructor(private r: THREE.WebGLRenderer, private T: Tiles, cells: number) {
    this.cols = 1;
    while (this.cols < cells && (this.cols * T.w < (cells / this.cols) * T.h || cells % this.cols)) this.cols++;
    this.W = this.cols * T.w; this.H = Math.ceil(cells / this.cols) * T.h;
    this.color = sheet(this.W, this.H, TILE_LEVELS, true);
    this.detail = sheet(this.W / 2, this.H / 2, TILE_LEVELS - 1, false);
    this.storeBytes = T.tiles.reduce((s, t) => s + [...t.color, ...t.detail].reduce((n, d) => n + d.byteLength, 0), T.uv.byteLength);
  }

  /** Puts the tile of the pair starting at mesh `m` into `cell`. */
  put(cell: number, m: number) {
    const t = this.T.tiles[m >> 1]!, x = (cell % this.cols) * this.T.w, y = Math.floor(cell / this.cols) * this.T.h;
    this.write(this.color as Sheet, t.color, x, y, this.T.w, t.rows);
    this.write(this.detail as Sheet, t.detail, x / 2, y / 2, this.T.w / 2, t.rows / 2);
  }

  /** Points vertices [v0, v0 + n), copied to `out` at `o`, at `cell`. */
  map(cell: number, v0: number, n: number, out: Float32Array, o: number, stride: number, at: number) {
    const x = (cell % this.cols) * this.T.w, y = Math.floor(cell / this.cols) * this.T.h, uv = this.T.uv;
    for (let i = 0, s = v0 * 2, d = o + at; i < n; i++, s += 2, d += stride) {
      out[d] = (x + uv[s]! / 4) / this.W; out[d + 1] = (y + uv[s + 1]! / 4) / this.H;
    }
  }

  private write(S: Sheet, parts: Uint8Array[], x: number, y: number, w: number, h: number) {
    const p = this.r.properties.get(S.tex) as { __webglTexture?: WebGLTexture; __version?: number };
    const gl = this.r.getContext() as WebGL2RenderingContext;
    // Without a current GPU copy, three uploads the whole mirror on next use.
    const live = !!p.__webglTexture && p.__version === S.tex.version && !gl.isContextLost();
    if (live) this.r.state.bindTexture(gl.TEXTURE_2D, p.__webglTexture!);
    parts.forEach((src, i) => {
      const W = w >> i, H = h >> i, X = x >> i, Y = y >> i, row = (W / 4) * S.block, pitch = ((S.w >> i) / 4) * S.block, dst = S.mips[i]!.data;
      for (let j = 0; j < H / 4; j++) dst.set(src.subarray(j * row, (j + 1) * row), (Y / 4 + j) * pitch + (X / 4) * S.block);
      if (live) this.r.state.compressedTexSubImage2D(gl.TEXTURE_2D, i, X, Y, W, H, S.gl, src);
    });
    if (!live) S.tex.needsUpdate = true;
  }
}

function build(job: TileJob): Promise<Tiles> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./bodytiles.worker.ts', import.meta.url), { type: 'module' });
    const end = () => { clearTimeout(late); w.terminate(); };
    const late = setTimeout(() => { end(); no(new Error('body tiles timed out')); }, 20000);
    w.onmessage = (e) => { end(); if (e.data.tiles) ok(e.data.tiles); else no(new Error(e.data.error)); };
    w.onerror = (e) => { end(); no(new Error(e.message)); };
    w.postMessage(job);
  });
}

/**
 * Prepares tiles for a cache of `cells` people. `src` holds interleaved vertices with normalised uv at `at`.
 * Resolves to null where the whole atlas should be used.
 */
export async function loadBodyCache(r: THREE.WebGLRenderer | undefined, color: ArrayBuffer, detail: ArrayBuffer, src: Float32Array, idx: Uint16Array, stride: number, at: number, size: [number, number], meshes: MeshRange[], cells: number, first: number[]): Promise<BodyCache | null> {
  if (typeof Worker === 'undefined' || !r?.extensions?.has('WEBGL_compressed_texture_s3tc') || !r.extensions.has('WEBGL_compressed_texture_s3tc_srgb')) return null;
  if (first.some((m) => m % 2 > 0)) return null;
  const n = src.length / stride, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = src[i * stride + at]! * size[0]; uv[i * 2 + 1] = src[i * stride + at + 1]! * size[1]; }
  const ranges = meshes.map(({ v, i }) => ({ v, i }));
  try {
    const [c, d] = typeof ImageDecoder !== 'undefined' ? [color, detail] : await Promise.all([decodeImage(color, 'atlas.webp', 8192), decodeImage(detail, 'atlas.webp', 8192)]);
    const T = await build({ color: c, detail: d, uv, idx, meshes: ranges, size });
    // A small library gains nothing from a cache.
    if (T.w * T.h * cells > size[0] * size[1] * 0.6) return null;
    return new BodyCache(r, T, cells);
  } catch (err) {
    console.warn('[characters] keeping the whole solid spectator atlas', err);
    return null;
  }
}
