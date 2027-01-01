// Placement of sign faces in the atlas. Faces of unloaded tiles stay where they are until their space is needed.

export const PAD = 4;
/** Grid cells along one side of the atlas, stored as 32-bit words per row. */
const N = 128, WORDS = N / 32;

export interface Want { key: string; w: number; h: number }
export interface Slot { key: string; x: number; y: number; w: number; h: number; /** grid rectangle */ i: number; j: number; cw: number; ch: number }

/** Bits of word k covered by columns [i0, i1). */
function mask(k: number, i0: number, i1: number) {
  const a = Math.max(0, i0 - k * 32), b = Math.min(32, i1 - k * 32);
  return a >= b ? 0 : (-1 << a) & (b === 32 ? -1 : (1 << b) - 1);
}

class Occupancy {
  readonly g = new Int32Array(N * WORDS);
  reset() { this.g.fill(0); }
  add(s: Slot) {
    const k0 = s.i >> 5, k1 = (s.i + s.cw - 1) >> 5;
    for (let k = k0; k <= k1; k++) { const m = mask(k, s.i, s.i + s.cw); for (let j = s.j; j < s.j + s.ch; j++) this.g[j * WORDS + k] |= m; }
  }
  hits(s: Slot) {
    const k0 = s.i >> 5, k1 = (s.i + s.cw - 1) >> 5;
    for (let k = k0; k <= k1; k++) { const m = mask(k, s.i, s.i + s.cw); for (let j = s.j; j < s.j + s.ch; j++) if (this.g[j * WORDS + k] & m) return true; }
    return false;
  }
}

const band = new Int32Array(WORDS);

/** First free spot in reading order, as row * N + column, or -1. */
function find(cw: number, ch: number, a: Int32Array, b: Int32Array | null, from = 0): number {
  if (cw > N || ch > N) return -1;
  for (let j = from; j + ch <= N; j++) {
    band.fill(0);
    for (let o = j * WORDS, e = o + ch * WORDS; o < e; o += WORDS) for (let k = 0; k < WORDS; k++) band[k] |= b ? a[o + k] | b[o + k] : a[o + k];
    let run = 0;
    for (let i = 0; i < N; i++) {
      const word = band[i >> 5];
      if ((i & 31) === 0 && word === -1) { run = 0; i += 31; continue; }
      if (word & (1 << (i & 31))) run = 0;
      else if (++run === cw) return j * N + i - cw + 1;
    }
  }
  return -1;
}

export class AtlasPack {
  readonly slots = new Map<string, Slot>();
  private readonly cell: number;
  private used = new Occupancy();
  private idle = new Occupancy();

  constructor(readonly size: number) { this.cell = size / N; }

  clear() { this.slots.clear(); }

  /** The whole area reserved for a slot, in pixels. */
  area(s: Slot): [number, number, number, number] { const c = this.cell; return [s.i * c, s.j * c, s.cw * c, s.ch * c]; }

  /**
   * Make room for every wanted face, taking the space of faces no longer wanted when needed.
   * Returns the new slots to paint, or null, with nothing changed, when they cannot all be placed.
   * With `partial`, faces that do not fit are left out.
   */
  place(wants: readonly Want[], partial = false): Slot[] | null {
    const live = new Set<string>(), fresh: Want[] = [];
    for (const w of wants) {
      if (live.has(w.key)) continue;
      live.add(w.key);
      if (!this.slots.has(w.key)) fresh.push(w);
    }
    if (!fresh.length) return [];
    fresh.sort((a, b) => b.h - a.h || b.w - a.w);
    this.idle.reset();
    let anyIdle = false;
    for (const s of this.slots.values()) if (!live.has(s.key)) { this.idle.add(s); anyIdle = true; }
    // Fill untouched space first, so a tile that comes back finds its faces.
    const out = (anyIdle ? this.attempt(fresh, live, true, false) : null) ?? this.attempt(fresh, live, false, partial);
    if (!out) return null;
    if (anyIdle) for (const s of this.slots.values()) if (!live.has(s.key) && this.used.hits(s)) this.slots.delete(s.key);
    for (const s of out) this.slots.set(s.key, s);
    return out;
  }

  /** Whether all wanted faces fit in an empty atlas. */
  fits(wants: readonly Want[]): boolean { return new AtlasPack(this.size).place(wants) !== null; }

  private attempt(fresh: Want[], live: Set<string>, spare: boolean, partial: boolean): Slot[] | null {
    this.used.reset();
    for (const s of this.slots.values()) if (live.has(s.key)) this.used.add(s);
    const out: Slot[] = [], c = this.cell;
    // Faces of the same size as the last one can only land on its row or below.
    let last = -1, row = 0;
    for (const { key, w, h } of fresh) {
      const cw = Math.ceil((w + PAD * 2) / c), ch = Math.ceil((h + PAD * 2) / c), size = cw * 1024 + ch;
      if (size !== last) { last = size; row = 0; }
      let at = find(cw, ch, this.used.g, spare ? this.idle.g : null, row);
      row = at < 0 ? N : at >> 7;
      if (at < 0 && spare) at = find(cw, ch, this.used.g, null);
      if (at < 0) { if (partial) continue; return null; }
      const i = at % N, j = (at - i) / N, s = { key, x: i * c + PAD, y: j * c + PAD, w, h, i, j, cw, ch };
      this.used.add(s);
      out.push(s);
    }
    return out;
  }
}
