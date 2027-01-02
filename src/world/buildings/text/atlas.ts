import { grown, nextPow2, startRows } from '../../../perf/mem/buildings/grow';
import type { TextReq } from '../core/sink';
import type { FontPack } from './glyphs';
import { renderText } from './layout';
import { toSDF } from './raster';
import type { TextSlot } from './types';

/** Produces an 8-bit field of w×h (row 0 at top), or null when nothing can be drawn. */
export type TextPainter = (r: TextReq, w: number, h: number) => Uint8Array | null;

export const MARGIN = 3;
const aspectOf = (r: TextReq) => (r.aspect > 0 && Number.isFinite(r.aspect) ? Math.max(0.05, Math.min(60, r.aspect)) : 4);
export function packPainter(pack: FontPack, sdf: boolean): TextPainter {
  return (r, w, h) => {
    const cov = renderText(pack, r.text, r.face, r.vertical, w, h, MARGIN, aspectOf(r));
    if (!cov) return null;
    const small = Math.min(w, h) < 32;
    if (sdf) return toSDF(cov, w, h, small ? 3 : 4, (r.face === 'serif' ? 0.45 : 0.15) * (small ? 0.6 : 1));
    return Uint8Array.from(cov, (v) => Math.round(v * 255));
  };
}

/** Half-open pixel rectangle. */
export interface Rect { x0: number; y0: number; x1: number; y1: number }
interface Span { x: number; w: number }
interface Shelf { y: number; cap: number; h: number; used: number; live: number; free: Span[] }
interface Entry { key: string; group: string; slot: TextSlot; shelf: Shelf; x: number; w: number; h: number; refs: number; r: TextReq }
interface Alias { e: Entry; refs: number }

const CELL = [24, 32, 40, 48, 56, 64, 80];
/** Fewer heights under pressure, so shelves fill up. */
const TIGHT = [24, 32, 48];
const dense = (r: TextReq) => r.text.includes('\n') || /[\u0b80-\u0bff\u3000-\u9fff]/.test(r.text);

/** Shelf-packed, reference-counted single-channel atlas in memory. Row 0 is the bottom (v = 0). */
export class AtlasCore {
  data: Uint8Array;
  /** rows held in memory; layout always spans the full square */
  rows: number;
  private shelves: Shelf[] = [];
  private top = 0;
  private entries = new Map<string, Entry>();
  /** requests sharing another request's entry */
  private alias = new Map<string, Alias>();
  private groups = new Map<string, Entry[]>();
  private idle = new Set<Entry>();
  /** entries allocated before a painter existed */
  private waiting: Entry[] = [];
  /** pixels held by referenced entries */
  private held = 0;
  private farHeld = 0;
  dirty = false;
  private touched: Rect[] = [];
  misses = 0;

  constructor(readonly size: number, private painter: TextPainter | null = null) { this.rows = size >= 2048 && Number.isInteger(Math.log2(size)) ? startRows(size, 512) : size; this.data = new Uint8Array(size * this.rows); }

  get count() { return this.entries.size; }

  /** Areas written since the last call. */
  takeDirty() { const t = this.touched; this.touched = []; this.dirty = false; return t; }
  private touch(x: number, y: number, w: number, h: number) { if (w > 0 && h > 0) this.touched.push({ x0: x, y0: y, x1: x + w, y1: y + h }); }

  setPainter(p: TextPainter) { this.painter = p; for (const e of this.waiting.splice(0)) if (this.entries.get(e.key) === e) this.paint(e); }

  private group(r: TextReq) { return `${r.face}|${r.vertical ? 1 : 0}|${r.text}`; }
  private key(r: TextReq) { return `${r.far ? '~' : ''}${Math.round(Math.log(aspectOf(r)) * 25)}|${this.group(r)}`; }

  /** Share of the atlas held by live text. */
  get load() { return this.held / (this.size * this.size); }

  /** Resolution falls in small steps as live text fills the atlas, so dense districts still fit. */
  private pressure() {
    if (this.size < 2048) return 1;
    const l = this.load + (this.size < 4096 ? 0.08 : 0);
    return l < 0.3 ? 1 : l < 0.38 ? 0.85 : l < 0.46 ? 0.72 : l < 0.54 ? 0.6 : l < 0.62 ? 0.5 : l < 0.7 ? 0.3 : 0.2;
  }

  private dims(r: TextReq, scale: number): [number, number] {
    const a = aspectOf(r);
    const base = (this.size >= 4096 ? 56 : this.size >= 2048 ? 36 : 48) * scale;
    if (r.vertical) {
      const w = Math.max(20, Math.round(base * 0.85));
      const h = snap(w / a);
      return [Math.max(20, Math.min(Math.ceil(this.size / 4), Math.round(h * a))), h];
    }
    const two = r.text.includes('\n'), k = dense(r) ? 1.4 : 1;
    const cells = scale < 0.8 ? TIGHT : CELL, floor = two && scale > 0.3 ? 32 : scale <= 0.2 && !two ? 20 : 24;
    const want = Math.max(floor, base * k);
    let h = floor === 20 ? 20 : cells.reduce((p, c) => (Math.abs(c - want) < Math.abs(p - want) ? c : p));
    const maxW = Math.min(h * 12, this.size / 2);
    let w = h * a;
    if (w > maxW) { h = cells.filter((c) => c * a <= maxW && c >= floor).pop() ?? floor; w = Math.min(maxW * 1.5, h * a); }
    // Under heavy load squeeze wide lines sideways; the quad stretches them back.
    if (scale <= 0.5 && a > 3) w *= scale <= 0.3 ? 0.6 : 0.75;
    return [Math.max(24, Math.ceil(w / 4) * 4), h];
  }

  /** A live or idle copy of the same lettering close enough in shape to share. */
  private twin(r: TextReq, group: string, tol: number) {
    let best: Entry | undefined, err = tol;
    for (const e of this.groups.get(group) ?? []) {
      if (e.r.far && !r.far && tol < 0.3) continue;
      const d = Math.abs(Math.log(aspectOf(e.r) / aspectOf(r)));
      if (d <= err) { err = d; best = e; }
    }
    return best;
  }

  acquire(r: TextReq): TextSlot | null {
    const key = this.key(r);
    const al = this.alias.get(key);
    if (al) { al.refs++; this.hold(al.e); return al.e.slot; }
    let e = this.entries.get(key);
    if (e) { this.hold(e); return e.slot; }
    const group = this.group(r), scale = this.pressure();
    const share = (tol: number) => {
      const t = this.twin(r, group, tol); if (!t) return null;
      this.alias.set(key, { e: t, refs: 1 }); this.hold(t); return t.slot;
    };
    if (this.size >= 2048) { const s = share(r.far ? 0.2 : scale < 0.8 ? 0.12 : 0.06); if (s) return s; }
    // Distant lettering stays small and yields space to nearby signs.
    if (r.far && (this.load > 0.85 || this.farHeld > this.size * this.size * 0.4)) return share(0.8);
    const [w, h] = r.far && !r.vertical ? this.dims(r, this.load > 0.45 ? 0.2 : 0.3) : this.dims(r, scale);
    let W = w, H = h;
    let at = this.place(W, H);
    while (!at && this.idle.size) { for (let i = 0; i < 16 && this.idle.size; i++) this.evict(this.idle.values().next().value!); at = this.place(W, H); }
    if (!at) {
      const s = share(0.35); if (s) return s;
      [W, H] = this.dims(r, 0.2); at = this.place(W, H) ?? this.squeeze(W, H);
    }
    if (!at) { this.misses++; return null; }
    const S = this.size, y = at.shelf.y;
    const slot = { u0: (at.x + MARGIN) / S, u1: (at.x + W - MARGIN) / S, v0: (y + MARGIN) / S, v1: (y + H - MARGIN) / S };
    e = { key, group, slot, shelf: at.shelf, x: at.x, w: W, h: H, refs: 1, r: { text: r.text, face: r.face, vertical: r.vertical, aspect: r.aspect, far: r.far } };
    this.entries.set(key, e); this.tally(e, 1);
    const l = this.groups.get(group); if (l) l.push(e); else this.groups.set(group, [e]);
    if (this.painter) { if (!this.paint(e)) { this.evict(e); return null; } }
    else this.waiting.push(e);
    return slot;
  }

  private tally(e: Entry, k: number) { const a = k * e.w * e.shelf.h; this.held += a; if (e.r.far) this.farHeld += a; }
  private hold(e: Entry) { if (!e.refs++) { this.idle.delete(e); this.tally(e, 1); } }
  private drop(e: Entry) { if (e.refs > 0 && --e.refs === 0) { this.idle.add(e); this.tally(e, -1); } }

  release(r: TextReq) {
    const key = this.key(r), al = this.alias.get(key);
    if (al) { if (--al.refs === 0) this.alias.delete(key); this.drop(al.e); return; }
    const e = this.entries.get(key); if (e) this.drop(e);
  }

  private paint(e: Entry) {
    const w = e.w, h = e.h, px = this.painter!(e.r, w, h);
    for (let y = 0; y < h; y++) {
      const o = (e.shelf.y + h - 1 - y) * this.size + e.x;
      if (px) this.data.set(px.subarray(y * w, y * w + w), o); else this.data.fill(0, o, o + w);
    }
    this.dirty = true; this.touch(e.x, e.shelf.y, w, h);
    return !!px;
  }

  private place(w: number, h: number) {
    for (const s of this.shelves) {
      if (s.h !== h) continue;
      const i = s.free.findIndex((f) => f.w >= w);
      if (i >= 0) { const f = s.free[i], x = f.x; if (f.w - w < 24) s.free.splice(i, 1); else { f.x += w; f.w -= w; } s.live++; return { shelf: s, x }; }
      if (s.used + w <= this.size) { const x = s.used; s.used += w; s.live++; return { shelf: s, x }; }
    }
    let s: Shelf | undefined;
    if (this.top + h <= this.size) { s = { y: this.top, cap: h, h, used: 0, live: 0, free: [] }; this.top += h; this.shelves.push(s); if (this.rows < this.size && this.top + 64 > this.rows) { this.rows = nextPow2(this.rows, this.top + 64, this.size); this.data = grown(this.data, this.size * this.rows); } }
    else for (const q of this.shelves) if (!q.live && q.cap >= h && q.cap <= h * 2 && (!s || q.cap < s.cap)) s = q;
    if (!s) return null;
    s.h = h; s.used = w; s.free = []; s.live = 1;
    return { shelf: s, x: 0 };
  }

  /** Last resort: a gap in a somewhat taller shelf. */
  private squeeze(w: number, h: number) {
    for (const s of [...this.shelves].sort((p, q) => p.h - q.h)) {
      if (s.h <= h || s.h > h * 2) continue;
      const i = s.free.findIndex((f) => f.w >= w);
      if (i >= 0) { const f = s.free[i], x = f.x; if (f.w - w < 24) s.free.splice(i, 1); else { f.x += w; f.w -= w; } s.live++; return { shelf: s, x }; }
      if (s.used + w <= this.size) { const x = s.used; s.used += w; s.live++; return { shelf: s, x }; }
    }
    return null;
  }

  private evict(e: Entry) {
    const l = this.groups.get(e.group)!; l.splice(l.indexOf(e), 1); if (!l.length) this.groups.delete(e.group);
    this.entries.delete(e.key); this.idle.delete(e); if (e.refs) this.tally(e, -1);
    const s = e.shelf;
    if (--s.live === 0) {
      for (let y = 0; y < s.h; y++) this.data.fill(0, (s.y + y) * this.size, (s.y + y) * this.size + s.used);
      this.touch(0, s.y, s.used, s.h);
      s.used = 0; s.free = [];
      return;
    }
    for (let y = 0; y < s.h; y++) this.data.fill(0, (s.y + y) * this.size + e.x, (s.y + y) * this.size + e.x + e.w);
    this.touch(e.x, s.y, e.w, s.h);
    const f = s.free; f.push({ x: e.x, w: e.w }); f.sort((a, b) => a.x - b.x);
    for (let i = f.length - 1; i > 0; i--) if (f[i - 1].x + f[i - 1].w === f[i].x) { f[i - 1].w += f[i].w; f.splice(i, 1); }
    const last = f[f.length - 1];
    if (last.x + last.w === s.used) { s.used = last.x; f.pop(); }
  }

  clear() { this.touch(0, 0, this.size, this.top); this.shelves = []; this.top = 0; this.entries.clear(); this.alias.clear(); this.groups.clear(); this.idle.clear(); this.waiting = []; this.held = this.farHeld = 0; this.data.fill(0); }
}

function snap(h: number) { for (const c of [64, 96, 128, 192, 256]) if (h <= c * 1.15) return c; return 384; }
