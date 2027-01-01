// Minimal baseline JPEG encoder (4:4:4) so plots need no external tools.
const ZZ = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const QL = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const QC = QL.map((_, i) => { const r = i >> 3, c = i & 7; return Math.max(r, c) < 4 ? [[17, 18, 24, 47], [18, 21, 26, 66], [24, 26, 56, 99], [47, 66, 99, 99]][r][c] : 99; });

interface Table { bits: number[]; vals: number[]; code: number[]; len: number[] }
function table(bits: number[], vals: number[]): Table {
  const code: number[] = [], len: number[] = [];
  let c = 0, k = 0;
  for (let l = 1; l <= 16; l++, c <<= 1) for (let i = 0; i < bits[l - 1]; i++) { code[vals[k]] = c++; len[vals[k++]] = l; }
  return { bits, vals, code, len };
}
const DC = table([0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
// A valid custom AC table: common symbols short, the rest long.
const common = [0x01, 0x02, 0x00, 0x03, 0x11, 0x04, 0x21, 0x12, 0x05, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0xf0, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23];
const acVals = [...common];
for (let r = 0; r < 16; r++) for (let s = 1; s <= 10; s++) if (!common.includes((r << 4) | s)) acVals.push((r << 4) | s);
const AC = table([0, 1, 2, 2, 3, 4, 6, 8, 0, 0, 0, acVals.length - 26, 0, 0, 0, 0], acVals);

const COS = new Float64Array(64);
for (let u = 0; u < 8; u++) for (let x = 0; x < 8; x++) COS[u * 8 + x] = (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
const cat = (v: number) => { v = Math.abs(v); return v ? 32 - Math.clz32(v) : 0; };

export function encodeJpeg(w: number, h: number, rgb: Uint8Array, quality = 85): Uint8Array {
  const sc = quality < 50 ? 5000 / quality : 200 - 2 * quality;
  const qt = [QL, QC].map((t) => t.map((v) => Math.max(1, Math.min(255, Math.round((v * sc) / 100)))));
  let buf = new Uint8Array(1 << 16), n = 0;
  const b = (v: number) => { if (n === buf.length) { const nb = new Uint8Array(n * 2); nb.set(buf); buf = nb; } buf[n++] = v; };
  const w16 = (v: number) => { b(v >> 8); b(v & 255); };
  [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0].forEach(b);
  b(0xff); b(0xdb); w16(132);
  qt.forEach((t, i) => { b(i); ZZ.forEach((z) => b(t[z])); });
  b(0xff); b(0xc0); w16(17); b(8); w16(h); w16(w);
  [3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1].forEach(b);
  b(0xff); b(0xc4); w16(2 + 34 + DC.vals.length + AC.vals.length);
  b(0); [...DC.bits, ...DC.vals].forEach(b);
  b(0x10); [...AC.bits, ...AC.vals].forEach(b);
  [0xff, 0xda, 0, 12, 3, 1, 0, 2, 0, 3, 0, 0, 63, 0].forEach(b);

  let acc = 0, na = 0;
  const put = (c: number, l: number) => {
    acc = (acc << l) | c; na += l;
    while (na >= 8) { na -= 8; const v = (acc >> na) & 255; b(v); if (v === 255) b(0); }
    acc &= (1 << na) - 1;
  };
  const sym = (t: Table, v: number) => put(t.code[v], t.len[v]);
  const val = (v: number, c: number) => { if (c) put(v < 0 ? v + (1 << c) - 1 : v, c); };
  const blk = [new Float64Array(64), new Float64Array(64), new Float64Array(64)], tmp = new Float64Array(64), co = new Int32Array(64);
  const pred = [0, 0, 0];
  for (let by = 0; by < h; by += 8) for (let bx = 0; bx < w; bx += 8) {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const i = (Math.min(h - 1, by + y) * w + Math.min(w - 1, bx + x)) * 3, o = y * 8 + x, R = rgb[i], G = rgb[i + 1], B = rgb[i + 2];
      blk[0][o] = 0.299 * R + 0.587 * G + 0.114 * B - 128;
      blk[1][o] = -0.1687 * R - 0.3313 * G + 0.5 * B;
      blk[2][o] = 0.5 * R - 0.4187 * G - 0.0813 * B;
    }
    for (let c = 0; c < 3; c++) {
      const s = blk[c], q = qt[c ? 1 : 0];
      for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let a = 0; for (let x = 0; x < 8; x++) a += s[y * 8 + x] * COS[u * 8 + x]; tmp[y * 8 + u] = a; }
      for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let a = 0; for (let y = 0; y < 8; y++) a += tmp[y * 8 + u] * COS[v * 8 + y]; co[v * 8 + u] = Math.round(a / q[v * 8 + u]); }
      const d = co[0] - pred[c]; pred[c] = co[0];
      const dc = cat(d); sym(DC, dc); val(d, dc);
      let run = 0;
      for (let k = 1; k < 64; k++) {
        const v = co[ZZ[k]];
        if (!v) { run++; continue; }
        while (run > 15) { sym(AC, 0xf0); run -= 16; }
        const bits = cat(v); sym(AC, (run << 4) | bits); val(v, bits); run = 0;
      }
      if (run) sym(AC, 0);
    }
  }
  if (na) put((1 << (8 - na)) - 1, 8 - na);
  b(0xff); b(0xd9);
  return buf.slice(0, n);
}
