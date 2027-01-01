// Dependency-free 8-bit RGBA PNG codec for Node.
import zlib from 'node:zlib';

export interface Image { width: number; height: number; data: Uint8Array }

export function createImage(width: number, height: number, fill: [number, number, number, number] = [0, 0, 0, 255]): Image {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(fill, i);
  return { width, height, data };
}

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(type: string, body: Uint8Array): Buffer {
  const b = Buffer.alloc(body.length + 12);
  b.writeUInt32BE(body.length, 0);
  b.write(type, 4, 'ascii');
  b.set(body, 8);
  b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + body.length)), 8 + body.length);
  return b;
}

export function encodePng({ width, height, data }: Image): Buffer {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
  const stride = width * 4, raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const o = y * (stride + 1);
    raw[o] = 1; // Sub filter
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      raw[o + 1 + x] = (data[i] - (x >= 4 ? data[i - 4] : 0)) & 255;
    }
  }
  return Buffer.concat([SIG, chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', new Uint8Array(0))]);
}

/** Decodes non-interlaced 8/16-bit greyscale, RGB, grey+alpha and RGBA PNGs to RGBA. */
export function decodePng(buf: Uint8Array): Image {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (!b.subarray(0, 8).equals(SIG)) throw new Error('not a PNG');
  let width = 0, height = 0, depth = 0, type = 0;
  const idat: Buffer[] = [];
  for (let o = 8; o < b.length;) {
    const len = b.readUInt32BE(o), t = b.toString('ascii', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + len);
    if (t === 'IHDR') {
      width = d.readUInt32BE(0); height = d.readUInt32BE(4); depth = d[8]; type = d[9];
      if (d[12]) throw new Error('interlaced PNG unsupported');
    } else if (t === 'IDAT') idat.push(d);
    o += len + 12;
  }
  const ch = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[type];
  if (!ch || (depth !== 8 && depth !== 16)) throw new Error(`unsupported PNG (type ${type}, depth ${depth})`);
  const bytes = depth / 8, bpp = ch * bytes, stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat)), px = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[dst + x - bpp] : 0, u = y ? px[dst + x - stride] : 0, c = x >= bpp && y ? px[dst + x - stride - bpp] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = (a + u) >> 1;
      else if (f === 4) { const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      px[dst + x] = (raw[src + x] + p) & 255;
    }
  }
  if (ch === 4 && bytes === 1) return { width, height, data: px };
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = (k: number) => px[i * bpp + k * bytes];
    const g = ch < 3;
    data[i * 4] = s(0); data[i * 4 + 1] = g ? s(0) : s(1); data[i * 4 + 2] = g ? s(0) : s(2);
    data[i * 4 + 3] = ch === 2 ? s(1) : ch === 4 ? s(3) : 255;
  }
  return { width, height, data };
}
