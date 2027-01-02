/** The page's one KTX2 loader for the phone version. */
import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { releaseCopy } from '../../core/releaseCopy';
import { decodeInPlace, gpuSupports } from './bc';
import { NO_CAPS, arrayFormat, ktxHeader, mipsToSkip, parseForce, type FormatChoice, type GpuFormat, type TexCaps } from './formats';
import { TranscoderPool } from './pool';
import type { Transcoded } from './transcode';

const THREE_FORMAT: Record<GpuFormat, number> = {
  astc4x4: THREE.RGBA_ASTC_4x4_Format, 'etc2-rgb': THREE.RGB_ETC2_Format, 'etc2-rgba': THREE.RGBA_ETC2_EAC_Format,
  bc7: THREE.RGBA_BPTC_Format, bc1: THREE.RGB_S3TC_DXT1_Format, bc3: THREE.RGBA_S3TC_DXT5_Format, rgba8: THREE.RGBAFormat,
};

export function formatName(t: THREE.Texture): string {
  for (const k in THREE_FORMAT) if (THREE_FORMAT[k as GpuFormat] === t.format) return k;
  const f = t.format as number;
  if (f === THREE.RGBA_S3TC_DXT1_Format) return 'bc1';
  if (f >= THREE.RGBA_ASTC_4x4_Format && f <= THREE.RGBA_ASTC_12x12_Format) return 'astc';
  return `0x${f.toString(16)}`;
}

export function detectCaps(r: THREE.WebGLRenderer | null | undefined): TexCaps {
  const ext = r?.extensions;
  if (!ext?.has) return { ...NO_CAPS };
  const has = (n: string) => !!ext.has(n);
  const caps: TexCaps = {
    astc: has('WEBGL_compressed_texture_astc'), etc2: has('WEBGL_compressed_texture_etc'), bc7: has('EXT_texture_compression_bptc'),
    s3tc: has('WEBGL_compressed_texture_s3tc') && has('WEBGL_compressed_texture_s3tc_srgb'), rgtc: has('EXT_texture_compression_rgtc'),
  };
  // Desktop Linux drivers emulate the mobile formats in software.
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  if (nav && /Linux/.test(nav.platform ?? '') && !/Android/.test(nav.userAgent ?? '') && caps.astc && caps.etc2 && caps.bc7 && caps.s3tc) caps.astc = caps.etc2 = false;
  return caps;
}

export interface TexInfo { format: string; codec: string; width: number; height: number; bytes: number; freed: number; owner?: string }
const infos = new WeakMap<object, TexInfo>();
export const texInfo = (t: THREE.Texture): TexInfo | undefined => infos.get(t.source);
export function setTexInfo(t: THREE.Texture, i: TexInfo) { infos.set(t.source, i); }

export function gpuBytes(t: THREE.Texture): number {
  const a = t as any;
  if (a.isCompressedCubeTexture) return (t.image as any[]).reduce((s, f) => s + f.mipmaps.reduce((x: number, m: any) => x + (m.data?.byteLength ?? 0), 0), 0);
  const mips = t.mipmaps as any[];
  if (mips?.length && mips[0]?.data) return mips.reduce((s, m) => s + (m.data?.byteLength ?? 0), 0);
  const img: any = t.image;
  if (!img?.width) return 0;
  return Math.round((img.data?.byteLength ?? img.width * img.height * 4) * (t.generateMipmaps ? 4 / 3 : 1));
}

function fromTranscoded(r: Transcoded, array = r.layers > 1): THREE.Texture {
  const format = THREE_FORMAT[r.format] as THREE.CompressedPixelFormat, mips = r.faces[0];
  let t: THREE.Texture;
  if (r.faces.length === 6) t = new THREE.CompressedCubeTexture(r.faces.map((m) => ({ mipmaps: m, width: r.width, height: r.height, format, type: THREE.UnsignedByteType })) as any, format, THREE.UnsignedByteType);
  else if (array) t = new THREE.CompressedArrayTexture(mips as any, r.width, r.height, r.layers, format, THREE.UnsignedByteType);
  else t = new THREE.CompressedTexture(mips as any, r.width, r.height, format, THREE.UnsignedByteType);
  t.minFilter = mips.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = r.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Drop leading mips of an already decoded texture. */
export function skipMips(t: THREE.Texture, max: number) {
  const a = t as any, mips = a.mipmaps as any[];
  if (!mips || mips.length < 2 || !mips[0].data) return;
  const i = mipsToSkip(mips[0].width, mips[0].height, mips.length, max);
  if (!i) return;
  const rest = mips.slice(i), { width, height, data } = rest[0];
  a.mipmaps = rest;
  t.source.data = a.isCompressedArrayTexture ? { width, height, depth: a.image.depth } : a.isCompressedTexture ? { width, height } : { data, width, height };
  if (rest.length === 1 && t.minFilter !== THREE.NearestFilter) t.minFilter = THREE.LinearFilter;
}

export class PhoneKtxLoader {
  readonly pool: TranscoderPool;
  choice: FormatChoice;
  decoded = 0;
  private raw: KTX2Loader | null = null;

  constructor(caps: TexCaps, pool = new TranscoderPool(), force = typeof location !== 'undefined' ? parseForce(new URLSearchParams(location.search).get('texfmt')) : undefined) {
    this.pool = pool;
    this.choice = { caps, force };
  }

  /** Takes ownership of `buf`. */
  async parse(buf: ArrayBuffer, max = Infinity): Promise<THREE.Texture> {
    const h = ktxHeader(buf);
    if (!h) throw new Error('not a KTX2 file');
    let t: THREE.Texture, codec: string;
    if (h.vk === 0) {
      const r = await this.pool.run({ ...this.choice, buf, max });
      t = fromTranscoded(r); codec = r.codec;
    } else {
      // Plain containers need no transcoder, so this loader starts no workers.
      if (!this.raw) { this.raw = new KTX2Loader(); (this.raw as any).workerConfig = { astcHDRSupported: this.choice.caps.astc }; }
      const raw = this.raw;
      t = await new Promise<THREE.Texture>((ok, fail) => raw.parse(buf, ok as any, fail));
      codec = 'raw';
      skipMips(t, max);
      if (!gpuSupports(t.format, this.choice.caps)) { decodeInPlace(t); this.decoded++; }
      if ((t as any).isDataTexture && t.type === THREE.UnsignedByteType) {
        t.magFilter = THREE.LinearFilter;
        t.minFilter = t.mipmaps.length > 1 || t.generateMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      }
    }
    const img: any = Array.isArray(t.image) ? t.image[0] : t.image;
    setTexInfo(t, { format: formatName(t), codec, width: img.width, height: img.height, bytes: gpuBytes(t), freed: 0 });
    return t;
  }

  /** Stack equally sized Basis files into one array texture. */
  async parseArray(bufs: ArrayBuffer[], max = Infinity): Promise<THREE.Texture> {
    const format = arrayFormat(this.choice);
    for (const b of bufs) if (ktxHeader(b)?.vk !== 0) throw new Error('texture arrays need Basis KTX2 layers');
    const rs = await Promise.all(bufs.map((buf) => this.pool.run({ ...this.choice, buf, max, format })));
    const r0 = rs[0];
    for (const r of rs) if (r.width !== r0.width || r.height !== r0.height || r.layers > 1 || r.faces.length > 1) throw new Error(`texture array layers differ: ${r0.width}x${r0.height} and ${r.width}x${r.height}`);
    const levels = Math.min(...rs.map((r) => r.faces[0].length));
    const mips = r0.faces[0].slice(0, levels).map((m, l) => {
      const n = m.data.byteLength, data = new Uint8Array(n * rs.length);
      rs.forEach((r, i) => data.set(r.faces[0][l].data, i * n));
      return { data, width: m.width, height: m.height };
    });
    const t = fromTranscoded({ ...r0, layers: rs.length, faces: [mips] }, true);
    setTexInfo(t, { format: formatName(t), codec: r0.codec, width: r0.width, height: r0.height, bytes: gpuBytes(t), freed: 0 });
    return t;
  }

  /** The surface GLTFLoader expects. */
  adapter(max: number, owner?: string) {
    const parse = (buf: ArrayBuffer, ok: (t: THREE.Texture) => void, fail: (e: any) => void) => {
      this.parse(buf, max).then((t) => { const i = texInfo(t); if (i) i.owner = owner; ok(t); }, fail);
    };
    return {
      isKTX2Loader: true,
      parse,
      load: (url: string, ok: any, _p: any, fail: any) => { new THREE.FileLoader().setResponseType('arraybuffer').load(url, (b) => parse(b as ArrayBuffer, ok, fail), undefined, fail); },
      parseAsync: (buf: ArrayBuffer) => this.parse(buf, max),
    };
  }
}

let shared: PhoneKtxLoader | null = null;
let sharedFor: unknown = null;
/** One loader per page. A later renderer only matters if the first caller had none. */
export function sharedLoader(r?: THREE.WebGLRenderer | null): PhoneKtxLoader {
  if (!shared) { shared = new PhoneKtxLoader(detectCaps(r)); sharedFor = r ?? null; }
  else if (!sharedFor && r) { shared.choice = { ...shared.choice, caps: detectCaps(r) }; sharedFor = r; }
  return shared;
}
export function setSharedLoader(l: PhoneKtxLoader | null, r: unknown = null) { shared?.pool.stop(); shared = l; sharedFor = r; }

/** Upload now and let go of the CPU copy. */
export function uploadAndFree(r: THREE.WebGLRenderer | null | undefined, t: THREE.Texture, free = true): boolean {
  if (!r?.initTexture) return false;
  const gl = r.getContext?.() as WebGL2RenderingContext | undefined;
  if (gl?.isContextLost?.()) return false;
  if (gl && r.state && (t as any).isCompressedTexture) {
    // WebGL refuses compressed uploads while flipping or premultiplying is left on.
    r.state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); r.state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  r.initTexture(t);
  if (!(r.properties?.get(t) as any)?.__webglTexture) return false;
  if (!free) return true;
  const info = texInfo(t), img: any = t.image;
  if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
    const { width, height } = img;
    t.source.dataReady = false;
    t.source.data = { width, height } as any;
    img.close();
    if (info) info.freed = width * height * 4;
  } else {
    const n = releaseCopy(t, 'phone-tex');
    if (info) info.freed = n;
  }
  return true;
}
