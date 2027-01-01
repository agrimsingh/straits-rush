// A merged batch that takes and drops single members in place, so most changes skip a full rebuild.
import { MAX_SLOTS, SLICE_V, allocMerged, blit, memberSize, packRelief, sizeOf, writeMember } from './batch';
import type { Member, Merged, Rect, Size } from './batch';
import { SLOT_TEXELS, TABLE_W } from './format';

const F = SLOT_TEXELS * 4, KEYS = ['v', 'i', 'c', 't'] as const;

export interface Slot {
  /** Identifies the content, so a member that returns unchanged finds its data still in place. */
  id: string; at: Size; cap: Size; size: Size;
  rect: Rect | null; room: Rect | null;
  live: boolean;
}
export interface Written { slot: number; fresh: boolean }

export class BatchStore {
  readonly slots: Slot[] = [];
  readonly used: Size = { v: 0, i: 0, c: 0, t: 0 };
  private top: number;
  private px: Uint32Array | null;
  /** Whether members changed since the store was packed. */
  edited = false;

  constructor(readonly M: Merged, readonly cap: Size, readonly k: number, top: number) {
    this.top = top; this.px = M.relief ? new Uint32Array(M.relief.data.buffer) : null;
  }

  /** Packs `list` with `spare` extra room, as a share of its size. */
  static *build(list: { id: string; m: Member }[], max: number, maxPx: number, spare: number): Generator<void, BatchStore> {
    const ms = list.map((q) => q.m), z = sizeOf(ms), grow = (n: number) => Math.ceil(n * (1 + spare));
    const cap = { v: grow(z.v), i: grow(z.i), c: grow(z.c), t: Math.min(Math.max(z.t, MAX_SLOTS * F), grow(z.t)) };
    cap.t = Math.ceil(cap.t / F) * F;
    const M = allocMerged(ms[0].d.origin, cap);
    const { atlas, rects, k, used } = yield* packRelief(ms.map((m) => m.relief), max, maxPx, spare); M.relief = atlas;
    const S = new BatchStore(M, cap, k, used); let done = 0;
    for (let i = 0; i < list.length; i++) {
      const size = memberSize(ms[i]), at = { ...S.used };
      writeMember(M, ms[i], rects[i], at);
      S.slots.push({ id: list[i].id, at, cap: size, size, rect: rects[i], room: rects[i], live: true });
      for (const q of KEYS) S.used[q] += size[q];
      if ((done += size.v) > SLICE_V) { done = 0; yield; }
    }
    return S;
  }

  release(i: number) { this.slots[i].live = false; this.edited = true; }
  /** Share of the filled space held by members that left. */
  get waste() { let d = 0; for (const s of this.slots) if (!s.live) d += s.cap.v; return this.used.v ? d / this.used.v : 0; }

  /** Puts a member in. Null when it doesn't fit and the store has to be rebuilt. */
  insert(id: string, m: Member): Written | null {
    const size = memberSize(m);
    const same = this.slots.findIndex((s) => !s.live && s.id === id && KEYS.every((q) => s.size[q] === size[q]));
    if (same >= 0) { this.slots[same].live = true; return { slot: same, fresh: false }; }
    const A = this.M.relief, w = m.relief ? Math.max(1, Math.floor(m.relief.w / this.k)) : 0, h = m.relief ? Math.max(1, Math.floor(m.relief.h / this.k)) : 0;
    if (m.relief && (!A || w > A.w)) return null;
    let best = -1;
    this.slots.forEach((s, i) => {
      if (s.live || KEYS.some((q) => s.cap[q] < size[q]) || (m.relief && (!s.room || s.room[2] < w || s.room[3] < h))) return;
      if (best < 0 || s.cap.v < this.slots[best].cap.v) best = i;
    });
    let slot: Slot;
    if (best >= 0) {
      slot = this.slots[best];
      // the tail of the old ranges must not draw
      this.M.idx.fill(0, slot.at.i + size.i, slot.at.i + slot.cap.i); this.M.clear.fill(0, slot.at.c + size.c, slot.at.c + slot.cap.c);
      Object.assign(slot, { id, size, rect: m.relief ? [slot.room![0], slot.room![1], w, h] : null, live: true });
    } else {
      if (KEYS.some((q) => this.used[q] + size[q] > this.cap[q])) return null;
      let rect: Rect | null = null;
      if (m.relief) { rect = this.place(w, h); if (!rect) return null; }
      slot = { id, at: { ...this.used }, cap: size, size, rect, room: rect, live: true };
      for (const q of KEYS) this.used[q] += size[q];
      best = this.slots.push(slot) - 1;
    }
    if (slot.rect) blit(this.px!, A!.w, m.relief!, this.k, slot.rect);
    writeMember(this.M, m, slot.rect, slot.at);
    this.edited = true;
    return { slot: best, fresh: true };
  }

  private shelf = { x: 0, y: -1, h: 0 };
  private place(w: number, h: number): Rect | null {
    const A = this.M.relief!, s = this.shelf;
    if (s.y < 0) s.y = this.top;
    if (s.x + w > A.w) { if (s.y + s.h + h > A.h) return null; s.x = 0; s.y += s.h; s.h = 0; }
    if (s.y + h > A.h) return null;
    const r: Rect = [s.x, s.y, w, h]; s.x += w; s.h = Math.max(s.h, h);
    return r;
  }
}

/** Rows of the slot table touched by a range of floats. */
export const tableRows = (t: number, n: number) => { const a = Math.floor(t / (TABLE_W * 4)); return [a, Math.max(1, Math.ceil((t + n) / (TABLE_W * 4)) - a)] as const; };
