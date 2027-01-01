// Decodes and compresses fixed atlases off the main thread, a layer or an image at a time.
import { encode, type Encoded } from '../../gpumem/encode';
import { buildMips, resample, type Img } from '../../../world/vegetation/runtime/mips';
import { LayerEncoder, type LayerRule } from './layers';

export type AtlasJob = { rule: LayerRule } & (
  /** Colour, surface, mask and boards of one size. Mask red and green become the alpha of colour and surface. */
  | { kind: 'masked'; files: ArrayBuffer[]; size: number }
  /** Sheets of square layers stacked vertically. A later sheet of another width is left out. */
  | { kind: 'stack'; files: ArrayBuffer[] }
  /** A grid of square layers, with alpha in the red channel of a second sheet. */
  | { kind: 'grid'; files: ArrayBuffer[]; cols: number; layers: number }
  /** One foliage or bark image with its own coverage-keeping mip chain. */
  | { kind: 'foliage'; files: ArrayBuffer[]; max: number; wood: boolean }
);
export interface AtlasResult { e: Encoded; w: number; h: number; layers: number; used: number }

const bitmap = (buf: ArrayBuffer, flip = false) => createImageBitmap(new Blob([buf], { type: 'image/webp' }),
  flip ? { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' } : { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

/** A reused canvas that reads rectangles of a bitmap. */
class Reader {
  private c: OffscreenCanvas; private g: OffscreenCanvasRenderingContext2D;
  constructor(private w: number, private h: number) {
    this.c = new OffscreenCanvas(w, h);
    this.g = this.c.getContext('2d', { willReadFrequently: true })!;
  }
  read(b: ImageBitmap, x = 0, y = 0, scaled = false) {
    this.g.clearRect(0, 0, this.w, this.h);
    if (scaled) this.g.drawImage(b, 0, 0, this.w, this.h);
    else this.g.drawImage(b, x, y, this.w, this.h, 0, 0, this.w, this.h);
    return new Uint8Array(this.g.getImageData(0, 0, this.w, this.h).data.buffer);
  }
  done() { this.c.width = this.c.height = 0; }
}

const fits = (w: number, h: number, d: number) => w * h * d >= 512 * 512 && w >= 64 && h >= 64 && w % 4 === 0 && h % 4 === 0;
function check(w: number, h: number, d: number) { if (!fits(w, h, d)) throw new Error(`size ${w}x${h}x${d}`); }

async function masked(files: ArrayBuffer[], n: number, rule: LayerRule): Promise<AtlasResult> {
  check(n, n, 3);
  const r = new Reader(n, n), enc = new LayerEncoder(n, n, 3, rule);
  const one = async (f: ArrayBuffer) => { const b = await bitmap(f); try { return r.read(b, 0, 0, true); } finally { b.close(); } };
  try {
    const k = await one(files[2]!), L = n * n * 4;
    for (let i = 0; i < 2; i++) {
      const px = await one(files[i]!);
      for (let o = 0; o < L; o += 4) px[o + 3] = k[o + i]!;
      enc.add(px);
    }
    enc.add(await one(files[3]!));
  } finally { r.done(); }
  return { e: enc.finish(), w: n, h: n, layers: 3, used: 4 };
}

async function stack(files: ArrayBuffer[], rule: LayerRule): Promise<AtlasResult> {
  const all: ImageBitmap[] = [];
  try {
    for (const f of files) all.push(await bitmap(f));
    const n = all[0]!.width, use = all.filter((b, i) => !i || b.width === n);
    if (use.some((b) => b.height % n)) throw new Error('ragged sheet');
    const layers = use.reduce((s, b) => s + b.height / n, 0);
    check(n, n, layers);
    const r = new Reader(n, n), enc = new LayerEncoder(n, n, layers, rule);
    try { for (const b of use) for (let y = 0; y < b.height; y += n) enc.add(r.read(b, 0, y)); } finally { r.done(); }
    return { e: enc.finish(), w: n, h: n, layers, used: use.length };
  } finally { for (const b of all) b.close(); }
}

async function grid(files: ArrayBuffer[], cols: number, layers: number, rule: LayerRule): Promise<AtlasResult> {
  const C = await bitmap(files[0]!);
  let A: ImageBitmap | null = null;
  try {
    A = await bitmap(files[1]!);
    const n = C.width / cols;
    if (!Number.isInteger(n) || A.width !== C.width || A.height !== C.height || Math.ceil(layers / cols) * n > C.height) throw new Error('grid mismatch');
    check(n, n, layers);
    const r = new Reader(n, n), enc = new LayerEncoder(n, n, layers, rule);
    try {
      for (let l = 0; l < layers; l++) {
        const x = (l % cols) * n, y = Math.floor(l / cols) * n, a = r.read(A, x, y), c = r.read(C, x, y);
        for (let i = 0; i < c.length; i += 4) c[i + 3] = a[i]!;
        enc.add(c);
      }
    } finally { r.done(); }
    return { e: enc.finish(), w: n, h: n, layers, used: 2 };
  } finally { C.close(); A?.close(); }
}

let gl: WebGL2RenderingContext | null = null;
/** Bottom-up RGBA without premultiplication, read the same way as the vegetation atlas decoder. */
async function exact(buf: ArrayBuffer) {
  const bmp = await bitmap(buf, true), { width: w, height: h } = bmp;
  gl ??= new OffscreenCanvas(1, 1).getContext('webgl2') as WebGL2RenderingContext | null;
  if (!gl) { bmp.close(); throw new Error('no webgl2'); }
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
  if (gl.getError()) throw new Error('decode failed');
  return { w, h, data };
}

async function foliage(file: ArrayBuffer, max: number, wood: boolean, rule: LayerRule): Promise<AtlasResult> {
  let img: Img = await exact(file);
  if (img.w > max) img = { w: max, h: max, data: resample(img, max, max) };
  check(img.w, img.h, 1);
  const mips = buildMips(img, wood ? 'opaque' : 'coverage', wood ? 0 : img.w / 8);
  const e = encode({ px: mips[0]!.data, chain: mips.slice(1).map((m) => m.data), w: img.w, h: img.h, layers: 1, srgb: true, ...rule });
  return { e, w: img.w, h: img.h, layers: 1, used: 1 };
}

function run(j: AtlasJob): Promise<AtlasResult> {
  switch (j.kind) {
    case 'masked': return masked(j.files, j.size, j.rule);
    case 'stack': return stack(j.files, j.rule);
    case 'grid': return grid(j.files, j.cols, j.layers, j.rule);
    case 'foliage': return foliage(j.files[0]!, j.max, j.wood, j.rule);
    default: { const never: never = j; throw new Error(String(never)); }
  }
}

self.onmessage = async (m: MessageEvent<AtlasJob>) => {
  const post = self as unknown as Worker;
  try {
    const r = await run(m.data);
    post.postMessage({ r }, r.e.mips.map((x) => x.data.buffer as ArrayBuffer));
  } catch (err) { post.postMessage({ error: String(err) }); }
};
