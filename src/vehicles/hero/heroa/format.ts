/** Reader for the packed files written by tools/vehicles/hero/heroa/pipeline.py. */
import * as THREE from 'three';
import { MeshoptDecoder } from 'meshoptimizer';
import type { V3 } from '../../core/fit';
import type { BuildOpts, KartAnchors, VehicleEnv } from '../../core/types';
import type { WheelStyle } from '../../karts/kit/wheels';
import { boxHalve, decodeHalf } from '../../racers/_creature/downscale';

type Span = [number, number];
export interface LodHeader { count: number; indices: number; idx: Span; pos: Span; nrm: Span; uv: Span; jnt: Span; wgt: Span; surf: Span; tan?: Span }

export interface HeroHeader {
  version: number; id: string; origin: V3; scale: number; res: number;
  /** medium, lod1, lod2, ultra, optional rival lod0 */
  lods: LodHeader[]; tex: Span[]; bones: string[];
  wheels: WheelStyle; anchors: Partial<KartAnchors>; gliderMount: V3;
  decals?: { kind: 'roundel' | 'badge'; at: V3; n: V3; size: number; flat?: boolean }[];
  shadow?: string; shadowHalf?: [number, number];
}

export interface HeroFile<H = HeroHeader> { header: H; data: Uint8Array }

export function parse<H extends { version: number } = HeroHeader>(buf: ArrayBuffer, magic = 0x48524131): HeroFile<H> {
  const dv = new DataView(buf);
  if (dv.getUint32(0) !== magic) throw new Error('not a hero asset');
  const n = dv.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))) as H;
  if (header.version !== 1) throw new Error(`unsupported hero asset version ${header.version}`);
  return { header, data: new Uint8Array(buf, 8 + n) };
}

export const span = (f: HeroFile<unknown>, s: Span) => f.data.subarray(s[0], s[0] + s[1]);

/** `remap` translates stored joint indices to skeleton indices. */
export async function decodeLod(f: HeroFile<{ origin: V3; scale: number }>, l: LodHeader, remap: (j: number) => number): Promise<THREE.BufferGeometry> {
  await MeshoptDecoder.ready;
  const { origin, scale } = f.header;
  const dec = (s: Span, size: number) => { const o = new Uint8Array(l.count * size); MeshoptDecoder.decodeVertexBuffer(o, l.count, size, span(f, s)); return o; };
  const q = new Uint16Array(dec(l.pos, 8).buffer), qn = new Int16Array(dec(l.nrm, 8).buffer);
  const pos = new Float32Array(l.count * 3), nrm = new Float32Array(l.count * 3), split = new Float32Array(l.count);
  for (let i = 0; i < l.count; i++) split[i] = ((q[i * 4 + 3] - 16000) / 16000) * 0.1;
  for (let i = 0; i < l.count; i++) for (let c = 0; c < 3; c++) { pos[i * 3 + c] = origin[c] + q[i * 4 + c] * scale; nrm[i * 3 + c] = qn[i * 4 + c] / 32752; }
  const idx = l.count > 65535 ? new Uint32Array(l.indices) : new Uint16Array(l.indices);
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer), l.indices, idx.BYTES_PER_ELEMENT, span(f, l.idx));
  const jnt = dec(l.jnt, 4).map(remap);
  const g = new THREE.BufferGeometry();
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(dec(l.uv, 4).buffer), 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(jnt, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(dec(l.wgt, 4), 4, true));
  g.setAttribute('aSurf', new THREE.BufferAttribute(dec(l.surf, 4), 4, true));
  g.setAttribute('aSplit', new THREE.BufferAttribute(split, 1));
  if (l.tan) g.setAttribute('aTan', new THREE.BufferAttribute(new Int8Array(dec(l.tan, 4).buffer), 4, true));
  g.userData.shared = true;
  return g;
}

/** Unpremultiplied RGBA of a bitmap, so data in alpha survives. */
async function rawPixels(bmp: ImageBitmap, r: THREE.WebGLRenderer): Promise<Uint8Array> {
  if (typeof VideoFrame !== 'undefined') {
    try {
      const f = new VideoFrame(bmp, { timestamp: 0 });
      try {
        const px = new Uint8Array(bmp.width * bmp.height * 4);
        await f.copyTo(px, { format: 'RGBA' } as VideoFrameCopyToOptions);
        return px;
      } finally { f.close(); }
    } catch { /* fall through to readback */ }
  }
  const gl = r.getContext() as WebGL2RenderingContext, tex = gl.createTexture(), fb = gl.createFramebuffer(), px = new Uint8Array(bmp.width * bmp.height * 4);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.readPixels(0, 0, bmp.width, bmp.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.deleteFramebuffer(fb); gl.deleteTexture(tex); r.resetState();
  return px;
}

async function shrink(blob: Blob, size: number, r: THREE.WebGLRenderer): Promise<THREE.Texture> {
  let bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if (bmp.width >= size * 4) {
    // Halve natively first where that is safe, to keep the CPU pass short.
    const t = await decodeHalf(blob, bmp.width, r);
    if (t.image instanceof ImageBitmap && t.image.width < bmp.width) { bmp.close(); bmp = t.image; }
  }
  let px = await rawPixels(bmp, r), n = bmp.width;
  bmp.close();
  while (n > size) { px = boxHalve(px, n); n >>= 1; }
  return new THREE.DataTexture(px, n, n, THREE.RGBAFormat);
}

/** `half` decodes a texture of that size at half resolution; `size` shrinks it to at most that many pixels. */
export async function decodeTexture(bytes: Uint8Array, srgb: boolean, type = 'image/webp', half = 0, r: THREE.WebGLRenderer | null = null, size = 0): Promise<THREE.Texture> {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
  const t = size && r ? await shrink(blob, size, r) : half ? await decodeHalf(blob, half, r) : new THREE.Texture(await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.flipY = false; t.premultiplyAlpha = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8; t.userData.shared = true; t.needsUpdate = true;
  return t;
}

/** Which stored mesh serves LOD 0: 3 (ultra) for the followed vehicle on high tiers, else 0. */
export function topLevel(env: VehicleEnv, o: BuildOpts): 0 | 3 {
  const lead = o.hero ?? (env.studio && !o.seed);
  return (env.quality?.level ?? 0) >= 2 && o.minLod === 0 && !o.rival && lead ? 3 : 0;
}

export const canLoad = (env: VehicleEnv) => !!env.assets && typeof createImageBitmap === 'function';
