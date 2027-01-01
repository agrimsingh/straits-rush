/**
 * Gives each figure the same row from frame to frame and lists what is drawn in the order of those rows,
 * so that the triangle list stays as it is when two people pass one another. Node-safe.
 */

export class Rows {
  private of = new WeakMap<object, number>();
  private owner: (object | null)[];
  private seen: Int32Array;
  private free: number[] = [];
  private frame = 0;
  /** Rows taken this frame. */
  readonly taken: number[] = [];
  constructor(readonly cap: number) {
    this.owner = new Array(cap).fill(null); this.seen = new Int32Array(cap).fill(-1);
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
  }
  begin() { this.frame++; this.taken.length = 0; }
  /** The row `who` had in the frame before, or -1. */
  had(who: object) { const r = this.of.get(who); return r !== undefined && this.owner[r] === who && this.seen[r] === this.frame - 1 ? r : -1; }
  /** The row for `who`. Without an owner, or when its row is taken this frame, any free row. */
  take(who?: object) {
    let r = who ? this.of.get(who) : undefined;
    if (r !== undefined && this.owner[r] === who && this.seen[r] !== this.frame) { this.seen[r] = this.frame; this.taken.push(r); return r; }
    if (!this.free.length) for (let i = this.cap - 1; i >= 0; i--) if (this.seen[i]! < this.frame - 1) { this.owner[i] = null; this.free.push(i); }
    if (!this.free.length) for (let i = this.cap - 1; i >= 0; i--) if (this.seen[i] !== this.frame) { this.owner[i] = null; this.free.push(i); }
    r = this.free.pop()!;
    this.seen[r] = this.frame; this.owner[r] = who ?? null;
    if (who) this.of.set(who, r);
    this.taken.push(r);
    return r;
  }
}

/** The pieces drawn this frame, gathered per row. */
export class ByRow<P extends { index: Uint32Array }> {
  private now: P[][]; private was: P[][];
  private len: Int32Array; private had: Int32Array;
  private used: number[] = []; private before: number[] = [];
  private dirty = true;
  tris = 0;
  constructor(cap: number) {
    this.now = Array.from({ length: cap }, () => []); this.was = Array.from({ length: cap }, () => []);
    this.len = new Int32Array(cap); this.had = new Int32Array(cap);
  }
  begin() {
    for (const r of this.before) this.had[r] = 0;
    const t = this.was; this.was = this.now; this.now = t;
    const l = this.had; this.had = this.len; this.len = l;
    const u = this.before; this.before = this.used; this.used = u; u.length = 0;
    this.tris = 0;
  }
  add(p: P, r: number) {
    const n = this.len[r]!;
    if (!n) this.used.push(r);
    this.now[r]![n] = p; this.len[r] = n + 1;
    if (n >= this.had[r]! || this.was[r]![n] !== p) this.dirty = true;
    this.tris += p.index.length / 3;
  }
  /** Whether the list changed since the last call. */
  changed() {
    let d = this.dirty || this.used.length !== this.before.length;
    if (!d) for (const r of this.used) if (this.len[r] !== this.had[r]) { d = true; break; }
    this.dirty = false;
    return d;
  }
  spoil() { this.dirty = true; }
  write(D: Uint32Array) {
    let o = 0;
    for (let r = 0, left = this.used.length; left > 0; r++) {
      const n = this.len[r]!;
      if (!n) continue;
      left--;
      const L = this.now[r]!, base = r << 18;
      for (let k = 0; k < n; k++) { const I = L[k]!.index; for (let i = 0; i < I.length; i++) D[o + i] = base + I[i]!; o += I.length; }
    }
    return o;
  }
}
