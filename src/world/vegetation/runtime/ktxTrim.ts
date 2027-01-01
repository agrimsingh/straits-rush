/** Drops the top mip levels of a 2D KTX2 file without re-encoding. Pure. */

const u64 = (d: DataView, o: number) => d.getUint32(o, true) + d.getUint32(o + 4, true) * 2 ** 32;
const put64 = (d: DataView, o: number, v: number) => { d.setUint32(o, v >>> 0, true); d.setUint32(o + 4, Math.floor(v / 2 ** 32), true); };
const align = (n: number, a: number) => Math.ceil(n / a) * a;

export function ktxWidth(b: Uint8Array): number {
  if (b.length < 80 || b[0] !== 0xab || b[1] !== 0x4b || b[2] !== 0x54) return 0;
  return new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(20, true);
}

/** A copy whose largest level is `size`, or null when the file can't be cut that way. */
export function trimKtx(b: Uint8Array, size: number): Uint8Array | null {
  const w = ktxWidth(b);
  if (!w) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), g = (o: number) => d.getUint32(o, true);
  const h = g(24), depth = g(28), layers = g(32), faces = g(36), levels = g(40), scheme = g(44);
  if (w !== h || depth > 1 || layers > 1 || faces !== 1) return null;
  let drop = 0;
  while (w >> drop > size) drop++;
  if (!drop || w >> drop !== size || drop >= levels) return null;
  const lv = Array.from({ length: levels }, (_, i) => [u64(d, 80 + i * 24), u64(d, 88 + i * 24), u64(d, 96 + i * 24)]).slice(drop);
  const dfd = b.subarray(g(48), g(48) + g(52)), kvd = b.subarray(g(56), g(56) + g(60));
  let sgd = b.subarray(u64(d, 64), u64(d, 64) + u64(d, 72));
  if (scheme === 1) {
    // BasisLZ keeps one 20-byte descriptor per level; slice offsets inside them are relative to the level.
    if (sgd.length < 20 + levels * 20 || layers) return null;
    const rest = sgd.subarray(20 + drop * 20), s = new Uint8Array(20 + rest.length);
    s.set(sgd.subarray(0, 20)); s.set(rest, 20);
    sgd = s;
  } else if (scheme !== 0 && scheme !== 2 && scheme !== 3) return null;
  const dfdAt = 80 + lv.length * 24, kvdAt = dfdAt + dfd.length, sgdAt = align(kvdAt + kvd.length, 8);
  let at = sgdAt + sgd.length;
  const pad = scheme ? 1 : 16;
  // Smallest level first, as the format requires.
  const offs = lv.map(() => 0);
  for (let i = lv.length - 1; i >= 0; i--) { at = align(at, pad); offs[i] = at; at += lv[i][1]; }
  const out = new Uint8Array(at), o = new DataView(out.buffer), p = (k: number, v: number) => o.setUint32(k, v, true);
  out.set(b.subarray(0, 80));
  p(20, size); p(24, size); p(40, lv.length);
  p(48, dfdAt); p(56, kvd.length ? kvdAt : 0);
  put64(o, 64, sgd.length ? sgdAt : 0); put64(o, 72, sgd.length);
  out.set(dfd, dfdAt); out.set(kvd, kvdAt); out.set(sgd, sgdAt);
  lv.forEach(([off, len, raw], i) => {
    put64(o, 80 + i * 24, offs[i]); put64(o, 88 + i * 24, len); put64(o, 96 + i * 24, raw);
    out.set(b.subarray(off, off + len), offs[i]);
  });
  return out;
}
