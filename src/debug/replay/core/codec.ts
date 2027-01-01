/** Synchronous binary primitives shared by the replay and ghost formats. No DOM, no compression streams. */

export class ReplayFormatError extends Error {
  constructor(message: string) { super(message); this.name = 'ReplayFormatError'; }
}
export function bad(message: string): never { throw new ReplayFormatError(message); }
export function check(ok: unknown, message: string): asserts ok { if (!ok) bad(message); }

const f64 = new Float64Array(1), f64b = new Uint8Array(f64.buffer);
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });

export class Writer {
  buf = new Uint8Array(256);
  len = 0;
  private need(n: number) {
    if (this.len + n <= this.buf.length) return;
    const b = new Uint8Array(Math.max(this.buf.length * 2, this.len + n));
    b.set(this.buf.subarray(0, this.len)); this.buf = b;
  }
  u8(v: number) { this.need(1); this.buf[this.len++] = v; }
  u32(v: number) { this.need(4); for (let i = 0; i < 4; i++) this.buf[this.len++] = (v >>> (i * 8)) & 255; }
  f64(v: number) { f64[0] = v; this.bytes(f64b); }
  /** Unsigned varint, safe up to 2^53. */
  uint(v: number) {
    this.need(8);
    while (v >= 128) { this.buf[this.len++] = (v % 128) | 128; v = Math.floor(v / 128); }
    this.buf[this.len++] = v;
  }
  int(v: number) { this.uint(zig(v)); }
  bytes(b: Uint8Array) { this.need(b.length); this.buf.set(b, this.len); this.len += b.length; }
  blob(b: Uint8Array) { this.uint(b.length); this.bytes(b); }
  str(s: string) { this.blob(enc.encode(s)); }
  json(v: unknown) { this.str(JSON.stringify(v)); }
  done(): Uint8Array { return this.buf.slice(0, this.len); }
}

export class Reader {
  pos = 0;
  constructor(readonly buf: Uint8Array, readonly end = buf.length) {}
  get left() { return this.end - this.pos; }
  private need(n: number) { if (n > this.left) bad('unexpected end of data'); }
  u8() { this.need(1); return this.buf[this.pos++]; }
  u32() { this.need(4); let v = 0; for (let i = 0; i < 4; i++) v |= this.buf[this.pos++] << (i * 8); return v >>> 0; }
  f64() { f64b.set(this.bytes(8)); return f64[0]; }
  uint(max = Number.MAX_SAFE_INTEGER): number {
    let v = 0, m = 1;
    for (let i = 0; i < 8; i++) {
      const b = this.u8(); v += (b & 127) * m;
      if (b < 128) { if (v > max) bad(`value ${v} out of range`); return v; }
      m *= 128;
    }
    return bad('varint too long');
  }
  int() { return unzig(this.uint()); }
  bytes(n: number) { this.need(n); const b = this.buf.subarray(this.pos, this.pos + n); this.pos += n; return b; }
  blob() { return this.bytes(this.uint(this.left)); }
  sub() { return new Reader(this.blob()); }
  /** Byte length announced by an upcoming string or blob. */
  peekLength() { const p = this.pos, n = this.uint(this.left); this.pos = p; return n; }
  str() { const b = this.blob(); try { return dec.decode(b); } catch { return bad('invalid text'); } }
  json<T = any>(): T { const s = this.str(); try { return JSON.parse(s); } catch { return bad('invalid JSON'); } }
  finish() { check(this.left === 0, 'trailing bytes'); }
}

export const zig = (v: number) => (v >= 0 ? v * 2 : -v * 2 - 1);
export const unzig = (v: number) => (v % 2 ? -(v + 1) / 2 : v / 2);

// ---------- integer columns ----------
const BLOCK = 24, ESC = 20;
/** Ranges beyond this are rejected on decode, which bounds every decoded quantity. */
export const MAX_Q = 2 ** 40;

class BitWriter {
  w = new Writer(); acc = 0; n = 0;
  put(v: number, bits: number) {
    while (bits > 16) { this.put(v % 65536, 16); v = Math.floor(v / 65536); bits -= 16; }
    this.acc |= (v & ((1 << bits) - 1)) << this.n; this.n += bits;
    while (this.n >= 8) { this.w.u8(this.acc & 255); this.acc >>>= 8; this.n -= 8; }
  }
  done() { if (this.n) this.w.u8(this.acc & 255); return this.w.done(); }
}
class BitReader {
  acc = 0; n = 0;
  constructor(private r: Reader) {}
  get(bits: number): number {
    if (bits > 16) { const lo = this.get(16); return lo + this.get(bits - 16) * 65536; }
    while (this.n < bits) { this.acc = (this.acc | (this.r.u8() << this.n)) >>> 0; this.n += 8; }
    const v = this.acc & ((1 << bits) - 1); this.acc >>>= bits; this.n -= bits; return v;
  }
}

/**
 * Block-adaptive Golomb-Rice coding of a predicted integer column.
 * order 0 = raw, 1 = delta, 2 = delta of delta (smooth motion).
 */
export function writeColumn(w: Writer, col: ArrayLike<number>, order: 0 | 1 | 2 = 2) {
  const n = col.length;
  w.u8(order);
  if (!n) return;
  w.int(col[0]);
  const res = new Float64Array(n - 1);
  let prev = col[0], d = 0;
  for (let i = 1; i < n; i++) {
    const v = col[i], p = order === 0 ? 0 : order === 1 ? prev : prev + d;
    res[i - 1] = zig(v - p); d = v - prev; prev = v;
  }
  const bw = new BitWriter();
  for (let i = 0; i < res.length; i += BLOCK) {
    const end = Math.min(res.length, i + BLOCK);
    let sum = 0, max = 0;
    for (let j = i; j < end; j++) { sum += res[j]; if (res[j] > max) max = res[j]; }
    if (max === 0) { bw.put(31, 5); continue; }
    const mean = sum / (end - i);
    let k = 0; while (k < 24 && (1 << (k + 1)) <= mean) k++;
    bw.put(k, 5);
    const div = 2 ** k;
    for (let j = i; j < end; j++) {
      const q = Math.floor(res[j] / div);
      if (q >= ESC) { bw.put(0, ESC); bw.put(res[j], 44); }
      else { bw.put(0, q); bw.put(1, 1); bw.put(res[j] - q * div, k); }
    }
  }
  w.blob(bw.done());
}

export function readColumn(r: Reader, n: number): Float64Array {
  const order = r.u8(); check(order <= 2, 'bad column order');
  const col = new Float64Array(n);
  if (!n) return col;
  col[0] = r.int(); check(Math.abs(col[0]) <= MAX_Q, 'column value out of range');
  const br = new BitReader(r.sub());
  let prev = col[0], d = 0;
  for (let i = 1; i < n; i += BLOCK) {
    const end = Math.min(n, i + BLOCK), k = br.get(5);
    check(k <= 24 || k === 31, 'bad column block');
    for (let j = i; j < end; j++) {
      let e = 0;
      if (k !== 31) {
        let q = 0; while (q < ESC && !br.get(1)) q++;
        e = unzig(q === ESC ? br.get(44) : q * 2 ** k + br.get(k));
      }
      const v = (order === 0 ? 0 : order === 1 ? prev : prev + d) + e;
      if (!(Math.abs(v) <= MAX_Q)) bad('column value out of range');
      col[j] = v; d = v - prev; prev = v;
    }
  }
  return col;
}

/** Run-length coded integers. */
export function writeRuns(w: Writer, col: ArrayLike<number>) {
  const sub = new Writer();
  for (let i = 0; i < col.length;) {
    let j = i + 1; while (j < col.length && col[j] === col[i]) j++;
    sub.uint(j - i); sub.uint(col[i]); i = j;
  }
  w.blob(sub.done());
}
export function readRuns(r: Reader, n: number, max = 0xffff): Uint16Array {
  const s = r.sub(), out = new Uint16Array(n);
  for (let i = 0; i < n;) {
    const len = s.uint(n - i); check(len > 0, 'empty run');
    out.fill(s.uint(max), i, i + len); i += len;
  }
  s.finish(); return out;
}

// ---------- container ----------
export function checksum(b: Uint8Array, end = b.length): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < end; i++) h = Math.imul(h ^ b[i], 0x01000193);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}

export const KIND_REPLAY = 82; // 'R'
export const KIND_GHOST = 71; // 'G'
export const FORMAT_VERSION = 1;
export const MAX_BYTES = 64 * 1024 * 1024;

export const sniff = (b: Uint8Array): 'replay' | 'ghost' | null =>
  b.length >= 8 && b[0] === 0x53 && b[1] === 0x52 ? (b[2] === KIND_REPLAY ? 'replay' : b[2] === KIND_GHOST ? 'ghost' : null) : null;

/** Container: 'S' 'R' kind version | payload | checksum u32. */
export function seal(kind: number, payload: Uint8Array): Uint8Array {
  const w = new Writer();
  w.bytes(new Uint8Array([0x53, 0x52, kind, FORMAT_VERSION])); w.bytes(payload);
  w.u32(checksum(w.buf, w.len));
  return w.done();
}
export function open(b: Uint8Array, kind: number): Reader {
  const name = kind === KIND_GHOST ? 'ghost' : 'replay';
  check(b.length >= 8 && b.length <= MAX_BYTES, `${name} data has invalid size`);
  check(b[0] === 0x53 && b[1] === 0x52 && b[2] === kind, `not ${name} data`);
  check(b[3] === FORMAT_VERSION, `unsupported ${name} version ${b[3]}`);
  const end = b.length - 4, tail = new Reader(b.subarray(end));
  check(tail.u32() === checksum(b, end), `${name} checksum mismatch (corrupt or truncated)`);
  return new Reader(b.subarray(4, end));
}

// ---------- base64url ----------
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const R = new Int8Array(128).fill(-1);
for (let i = 0; i < 64; i++) R[A.charCodeAt(i)] = i;
R[43] = 62; R[47] = 63;

export function toBase64(b: Uint8Array): string {
  const parts: string[] = [];
  let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0), rem = b.length - i;
    s += A[n >> 18] + A[(n >> 12) & 63] + (rem > 1 ? A[(n >> 6) & 63] : '') + (rem > 2 ? A[n & 63] : '');
    if (s.length > 8192) { parts.push(s); s = ''; }
  }
  parts.push(s);
  return parts.join('');
}
export function fromBase64(str: string): Uint8Array {
  let n = str.length;
  while (n > 0 && str.charCodeAt(n - 1) === 61) n--;
  check(n % 4 !== 1 && n * 0.75 <= MAX_BYTES, 'invalid base64 length');
  const out = new Uint8Array(Math.floor((n * 3) / 4));
  let acc = 0, bits = 0, o = 0;
  for (let i = 0; i < n; i++) {
    const c = str.charCodeAt(i), v = c < 128 ? R[c] : -1;
    if (v < 0) bad('invalid base64');
    acc = ((acc << 6) | v) & 0xffff; bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; }
  }
  return out;
}

export const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
export const isNum = (v: unknown, lo = -Infinity, hi = Infinity): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
export const isInt = (v: unknown, lo: number, hi: number): v is number => isNum(v, lo, hi) && Number.isInteger(v);
export const isStr = (v: unknown, max = 256): v is string => typeof v === 'string' && v.length <= max;
