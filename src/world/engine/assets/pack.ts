/**
 * Reader for `.pack.bin` archives written by `scripts/assets/pack.mjs`. Pure: browser, worker and Node.
 *
 * Layout (little endian):
 *   0  'SRPK'   4 u16 version   6 u16 tocCodec   8 u32 tocBytes   12 u32 tocRawBytes
 *   16 table of contents (JSON), then payloads aligned to 8 bytes.
 */
export const PACK_MAGIC = 0x4b505253; // 'SRPK'
export const PACK_HEADER = 16;
const INITIAL_PROBE = 16 * 1024;
const MAX_GAP = 32 * 1024;

export type PackMode = 'auto' | 'whole' | 'range';
export interface PackToc {
  /** Virtual folder (relative to the pack's directory) entries are mounted under. '' mounts beside the pack. */
  mount?: string | null;
  mode?: PackMode;
  meta?: Record<string, any>;
  /** name -> [offset, storedBytes, rawBytes, codec, crc32?] */
  entries: Record<string, [number, number, number, number, number?]>;
}
export interface PackEntry { name: string; offset: number; stored: number; size: number; codec: number; crc?: number }
export interface PackSource {
  read(): Promise<ArrayBuffer>;
  readRange(offset: number, length: number): Promise<ArrayBuffer>;
}

export interface PackOpenOptions { mode?: PackMode; /** Known file size. */ size?: number; /** Known toc extent. */ tocEnd?: number; verify?: boolean; autoWholeBytes?: number }

export async function inflate(data: Uint8Array, format: 'deflate-raw' | 'gzip' | 'deflate' = 'deflate-raw'): Promise<ArrayBuffer> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  return new Response(stream).arrayBuffer();
}

let crcTable: Uint32Array | null = null;
export function crc32(b: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function isPack(buf: ArrayBuffer) { return buf.byteLength >= PACK_HEADER && new DataView(buf).getUint32(0, true) === PACK_MAGIC; }

interface Waiter { e: PackEntry; ok: (b: ArrayBuffer) => void; fail: (err: unknown) => void }

export class AssetPack {
  private entries = new Map<string, PackEntry>();
  private whole: ArrayBuffer | null;
  private batch: Waiter[] = [];
  readonly mode: Exclude<PackMode, 'auto'>;
  private rest: ((p: AssetPack) => void) | null = null;
  private parked = false;
  private refill: Promise<void> | null = null;

  private constructor(readonly path: string, readonly toc: PackToc, private src: PackSource, whole: ArrayBuffer | null, mode: 'whole' | 'range', private verify: boolean) {
    this.whole = whole; this.mode = mode;
    for (const [name, [offset, stored, size, codec, crc]] of Object.entries(toc.entries)) this.entries.set(name, { name, offset, stored, size, codec, crc });
  }

  static async open(path: string, src: PackSource, o: PackOpenOptions = {}): Promise<AssetPack> {
    let whole: ArrayBuffer | null = null, head: ArrayBuffer;
    const limit = o.autoWholeBytes ?? 4 << 20;
    const want = o.mode ?? 'auto';
    const readWhole = want === 'whole' || (want === 'auto' && o.size !== undefined && o.size <= limit);
    if (readWhole) head = whole = await src.read();
    else head = await src.readRange(0, o.tocEnd ?? INITIAL_PROBE);
    if (!isPack(head)) throw new Error(`not an asset pack: ${path}`);
    const dv = new DataView(head);
    const version = dv.getUint16(4, true), codec = dv.getUint16(6, true), len = dv.getUint32(8, true);
    if (version !== 1) throw new Error(`unsupported pack version ${version}: ${path}`);
    const tocBuf = head.byteLength >= PACK_HEADER + len ? new Uint8Array(head, PACK_HEADER, len) : new Uint8Array(await src.readRange(PACK_HEADER, len));
    const raw = codec === 0 ? tocBuf : new Uint8Array(await inflate(tocBuf));
    const toc = JSON.parse(new TextDecoder().decode(raw)) as PackToc;
    let mode = want !== 'auto' ? want : toc.mode && toc.mode !== 'auto' ? toc.mode : null;
    if (!mode) {
      let end = 0;
      for (const e of Object.values(toc.entries)) end = Math.max(end, e[0] + e[1]);
      mode = end <= limit ? 'whole' : 'range';
    }
    const p = new AssetPack(path, toc, src, mode === 'whole' ? whole : null, mode, !!o.verify);
    if (mode === 'whole' && !whole) p.whole = await src.read();
    return p;
  }
  static fromBuffer(buf: ArrayBuffer, path = '', o: PackOpenOptions = {}) {
    return AssetPack.open(path, { read: async () => buf, readRange: async (s, n) => buf.slice(s, s + n) }, { ...o, mode: 'whole' });
  }

  /** Hold the whole file in memory until `unload()`. */
  async preload() { this.whole ??= await this.src.read(); this.parked = false; this.rest?.(this); }
  unload() { this.whole = null; this.parked = false; }
  /** `touch` hears of every use, so that an idle pack can be parked. */
  watch(touch: (p: AssetPack) => void) { this.rest = touch; if (this.whole) touch(this); }
  /** Let go of the held bytes. The next read fetches the file again. */
  park() { if (this.whole) { this.whole = null; this.parked = true; } }
  private async wake() {
    if (this.parked && !this.whole) {
      await (this.refill ??= this.src.read().then((b) => { if (this.parked) { this.whole = b; this.parked = false; } }).finally(() => { this.refill = null; }));
    }
    this.rest?.(this);
  }
  get resident() { return this.whole?.byteLength ?? 0; }
  get meta() { return this.toc.meta ?? {}; }
  get size() { return this.entries.size; }
  has(name: string) { return this.entries.has(name); }
  entry(name: string) { return this.entries.get(name); }
  list(prefix = ''): string[] { const k = [...this.entries.keys()]; return prefix ? k.filter((n) => n.startsWith(prefix)) : k; }

  private need(name: string) {
    const e = this.entries.get(name);
    if (!e) throw Object.assign(new Error(`asset not found: ${this.path}#${name}`), { notFound: true, status: 404 });
    return e;
  }
  private async decode(e: PackEntry, stored: ArrayBuffer): Promise<ArrayBuffer> {
    if (stored.byteLength !== e.stored) throw new Error(`truncated pack entry ${e.name} in ${this.path}`);
    if (e.codec > 1) throw new Error(`unknown pack codec ${e.codec}`);
    const out = e.codec === 1 ? await inflate(new Uint8Array(stored)) : stored;
    if (out.byteLength !== e.size) throw new Error(`corrupt pack entry ${e.name} in ${this.path}`);
    if (this.verify && e.crc !== undefined && crc32(new Uint8Array(out)) !== e.crc) throw new Error(`checksum mismatch for ${e.name} in ${this.path}`);
    return out;
  }

  /** Always returns a fresh, exclusively owned buffer (safe to transfer). */
  async read(name: string): Promise<ArrayBuffer> {
    const e = this.need(name);
    if (e.stored === 0 && e.codec === 0) return new ArrayBuffer(0);
    if (this.parked) await this.wake(); else if (this.whole) this.rest?.(this);
    if (this.whole) return this.decode(e, this.whole.slice(e.offset, e.offset + e.stored));
    const stored = await new Promise<ArrayBuffer>((ok, fail) => {
      if (!this.batch.length) queueMicrotask(() => queueMicrotask(() => this.flush()));
      this.batch.push({ e, ok, fail });
    });
    return this.decode(e, stored);
  }
  /** Sub-range of an entry. Uncompressed entries in range mode fetch only those bytes. */
  async readRange(name: string, offset: number, length: number): Promise<ArrayBuffer> {
    const e = this.need(name);
    const n = Math.max(0, Math.min(length, e.size - offset));
    if (n === 0) return new ArrayBuffer(0);
    if (this.parked) await this.wake(); else if (this.whole) this.rest?.(this);
    if (e.codec === 0 && !this.whole) return this.src.readRange(e.offset + offset, n);
    return (await this.read(name)).slice(offset, offset + n);
  }
  async json<T = any>(name: string): Promise<T> { return JSON.parse(new TextDecoder().decode(await this.read(name))); }
  async text(name: string) { return new TextDecoder().decode(await this.read(name)); }
  async readMany(names: string[]) { return Promise.all(names.map((n) => this.read(n))); }

  /** Merge reads issued in the same tick into fewer range requests. */
  private flush() {
    const q = this.batch.sort((a, b) => a.e.offset - b.e.offset);
    this.batch = [];
    let i = 0;
    while (i < q.length) {
      const start = q[i].e.offset;
      let end = start + q[i].e.stored, j = i + 1;
      while (j < q.length && q[j].e.offset - end <= MAX_GAP && q[j].e.offset + q[j].e.stored - start <= 8 << 20) { end = Math.max(end, q[j].e.offset + q[j].e.stored); j++; }
      const grp = q.slice(i, j); i = j;
      this.src.readRange(start, end - start).then((b) => {
        for (const w of grp) w.ok(grp.length === 1 ? b : b.slice(w.e.offset - start, w.e.offset - start + w.e.stored));
      }, (err) => grp.forEach((w) => w.fail(err)));
    }
  }
}
