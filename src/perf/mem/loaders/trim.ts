import { memSave } from '../flags';

export const trimStats = { files: 0, texels: 0 };

const u64 = (d: DataView, o: number) => d.getUint32(o, true) + d.getUint32(o + 4, true) * 2 ** 32;
const put64 = (d: DataView, o: number, v: number) => { d.setUint32(o, v >>> 0, true); d.setUint32(o + 4, Math.floor(v / 2 ** 32), true); };
const align = (n: number, a: number) => Math.ceil(n / a) * a;

/**
 * Cut the leading mip levels off a KTX2 file before it is transcoded, for callers that would drop every
 * level larger than `max` afterwards. Handles 2D textures and arrays. Returns `buf` itself when nothing
 * needs cutting or the file has an unexpected layout; callers keep their own trimming for that case.
 */
export function pretrimKtx(buf: ArrayBuffer, max: number, widthOnly = false): ArrayBuffer {
  if (!memSave('loaders') || buf.byteLength < 104 || !(max > 0)) return buf;
  try {
    const b = new Uint8Array(buf), d = new DataView(buf), g = (o: number) => d.getUint32(o, true);
    if (d.getUint32(0) !== 0xab4b5458) return buf;
    const w = g(20), h = g(24), depth = g(28), layers = g(32), faces = g(36), levels = g(40), scheme = g(44);
    if (!w || !h || depth > 0 || faces !== 1 || levels < 2 || scheme > 3) return buf;
    const edge = (i: number) => (widthOnly ? Math.max(1, w >> i) : Math.max(1, w >> i, h >> i));
    let drop = 0;
    while (drop < levels - 1 && edge(drop) > max) drop++;
    if (!drop) return buf;
    const W = Math.max(1, w >> drop), H = Math.max(1, h >> drop);
    // A single remaining level is sized differently by the transcoder, and odd sizes may pick another format.
    if (levels - drop < 2 || W % 4 || H % 4) return buf;
    const lv = Array.from({ length: levels }, (_, i) => [u64(d, 80 + i * 24), u64(d, 88 + i * 24), u64(d, 96 + i * 24)]);
    if (lv.some(([o, n]) => o + n > b.length)) return buf;
    const keep = lv.slice(drop);
    const dfd = b.subarray(g(48), g(48) + g(52)), kvd = b.subarray(g(56), g(56) + g(60));
    let sgd = b.subarray(u64(d, 64), u64(d, 64) + u64(d, 72));
    if (scheme === 1) {
      // BasisLZ keeps one 20-byte descriptor per image, level by level; offsets inside are relative to the level.
      const per = 20 * Math.max(1, layers);
      if (sgd.length < 20 + levels * per) return buf;
      const rest = sgd.subarray(20 + drop * per), s = new Uint8Array(20 + rest.length);
      s.set(sgd.subarray(0, 20)); s.set(rest, 20);
      sgd = s;
    }
    const dfdAt = 80 + keep.length * 24, kvdAt = dfdAt + dfd.length, sgdAt = align(kvdAt + kvd.length, 8);
    let at = sgdAt + sgd.length;
    const offs = keep.map(() => 0);
    for (let i = keep.length - 1; i >= 0; i--) { at = align(at, scheme ? 1 : 16); offs[i] = at; at += keep[i][1]; }
    const out = new Uint8Array(at), o = new DataView(out.buffer), p = (k: number, v: number) => o.setUint32(k, v, true);
    out.set(b.subarray(0, 80));
    p(20, W); p(24, H); p(40, keep.length);
    p(48, dfdAt); p(56, kvd.length ? kvdAt : 0);
    put64(o, 64, sgd.length ? sgdAt : 0); put64(o, 72, sgd.length);
    out.set(dfd, dfdAt); out.set(kvd, kvdAt); out.set(sgd, sgdAt);
    keep.forEach(([off, len, raw], i) => {
      put64(o, 80 + i * 24, offs[i]); put64(o, 88 + i * 24, len); put64(o, 96 + i * 24, raw);
      out.set(b.subarray(off, off + len), offs[i]);
    });
    trimStats.files++;
    for (let i = 0; i < drop; i++) trimStats.texels += (w >> i) * (h >> i) * Math.max(1, layers);
    return out.buffer;
  } catch { return buf; }
}
