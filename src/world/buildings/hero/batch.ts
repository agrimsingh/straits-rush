// Merges the coarse LODs of neighbouring heroes into one set of vertex arrays, one slot table and one relief atlas.
import type { Decoded } from './decode';
import { SLOT_TEXELS, TABLE_W } from './format';
import type { HeroEntry } from './format';
import './photoglaze-api';

export interface Pixels { w: number; h: number; data: Uint8Array | Uint8ClampedArray }
export interface Member { d: Decoded; idx: Uint32Array; clear: Uint32Array; relief: Pixels | null; ground: number; top: number }
export interface Span { start: number; count: number }
export interface Merged {
  origin: [number, number, number];
  pos: Float32Array; nrm: Int8Array; uv: Float32Array; light: Uint8Array; misc: Uint16Array;
  idx: Uint32Array; clear: Uint32Array; spans: Span[]; clearSpans: Span[];
  table: Float32Array; relief: Pixels | null;
}

const F = SLOT_TEXELS * 4;
export const MAX_SLOTS = 65535;
export const slotsOf = (d: Decoded) => d.header.nslots;

export function tableData(src: Float32Array) {
  const rows = Math.max(1, Math.ceil(src.length / (TABLE_W * 4))), t = new Float32Array(rows * TABLE_W * 4); t.set(src); return t;
}

const PLAIN_KEYS = new Set(['chunks', 'nslots', 'table', 'signs', 'relief']);
/**
 * Whether a LOD of an atlased hero looks the same without the atlas: no surface samples it and no extension
 * that rides on the atlas shader is present. Such a LOD can load and merge like one of a hero without an atlas.
 */
export function atlasUnused(e: Pick<HeroEntry, 'photoGlaze'>, d: Pick<Decoded, 'header' | 'table'>) {
  for (const k in d.header) if (!PLAIN_KEYS.has(k) && !(k === 'photoGlaze' && !e.photoGlaze)) return false;
  for (let s = 0; s < d.table.length; s += F) if (d.table[s + 3] < 199.5 && d.table[s + 15] > 0.5) return false;
  return true;
}

/** Halve a relief image until it holds at most `maxPx` pixels. */
export function shrinkRelief(p: Pixels, maxPx: number): Pixels {
  while (p.w * p.h > maxPx && p.w > 8 && p.h > 8) {
    const w = p.w >> 1, h = p.h >> 1, s = p.data, o = new Uint8Array(w * h * 4), row = p.w * 4;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = y * 2 * row + x * 8, d = a + row, b = (y * w + x) * 4;
      o[b] = (s[a] + s[a + 4] + s[d] + s[d + 4] + 2) >> 2;
      o[b + 1] = (s[a + 1] + s[a + 5] + s[d + 1] + s[d + 5] + 2) >> 2;
      o[b + 2] = (s[a + 2] + s[a + 6] + s[d + 2] + s[d + 6] + 2) >> 2;
      o[b + 3] = 255;
    }
    p = { w, h, data: o };
  }
  return p;
}

export type Rect = [number, number, number, number];
/** Flat, unoccluded relief as one little-endian pixel. */
export const FLAT = 0xffff8080;
const words = (a: Uint8Array | Uint8ClampedArray) => (a.byteOffset % 4 ? new Uint32Array(new Uint8Array(a).buffer) : new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2));
/** Downscaled copies of relief images, kept because the same images are packed again on every rebuild. */
const scaled = new WeakMap<Pixels, Map<number, Uint32Array>>();

/** `p` reduced `k` times, averaging a 2x2 footprint of each block. */
function reduce(p: Pixels, k: number, w: number, h: number): Uint32Array {
  let m = scaled.get(p); if (!m) scaled.set(p, (m = new Map()));
  let o = m.get(k); if (o) return o;
  o = new Uint32Array(w * h);
  const s = words(p.data), half = k >> 1, dn = half * p.w;
  for (let j = 0, n = 0; j < h; j++) for (let c = 0, a = j * k * p.w; c < w; c++, a += k) {
    const A = s[a], B = s[a + half], C = s[a + dn], D = s[a + dn + half];
    // two channels at a time, each in a 16-bit lane
    const rb = (((A & 0xff00ff) + (B & 0xff00ff) + (C & 0xff00ff) + (D & 0xff00ff)) >>> 2) & 0xff00ff;
    const g = ((((A >>> 8) & 0xff) + ((B >>> 8) & 0xff) + ((C >>> 8) & 0xff) + ((D >>> 8) & 0xff)) >>> 2) << 8;
    o[n++] = rb | g | 0xff000000;
  }
  m.set(k, o);
  return o;
}

/** Copies `p`, reduced `k` times, into an atlas `W` pixels wide. */
export function blit(out: Uint32Array, W: number, p: Pixels, k: number, [ox, oy, w, h]: Rect) {
  const src = k === 1 ? words(p.data) : reduce(p, k, w, h), sw = k === 1 ? p.w : w;
  for (let j = 0; j < h; j++) out.set(src.subarray(j * sw, j * sw + w), (oy + j) * W + ox);
}

/** Shelf-pack relief images, halving them until they fit `max`. */
export function* packRelief(list: (Pixels | null)[], max: number, maxPx: number, spare = 0): Generator<void, { atlas: Pixels | null; rects: (Rect | null)[]; k: number; used: number }> {
  const items = list.map((p, i) => ({ p, i })).filter((q): q is { p: Pixels; i: number } => !!q.p).sort((a, b) => b.p.h - a.p.h);
  const rects: (Rect | null)[] = list.map(() => null);
  if (!items.length) return { atlas: null, rects, k: 1, used: 0 };
  const area = items.reduce((s, q) => s + q.p.w * q.p.h, 0);
  let k = 1; while (area / (k * k) > maxPx * 0.8) k *= 2;
  for (;; k *= 2) {
    const W = Math.min(max, Math.max(64, 2 ** Math.ceil(Math.log2(Math.max(...items.map((q) => q.p.w / k), Math.sqrt(area) / k)))));
    let x = 0, y = 0, row = 0;
    for (const { p, i } of items) {
      const w = Math.max(1, Math.floor(p.w / k)), h = Math.max(1, Math.floor(p.h / k));
      if (x + w > W) { x = 0; y += row; row = 0; }
      rects[i] = [x, y, w, h]; x += w; row = Math.max(row, h);
    }
    const H = y + row;
    if ((H > max || items.some((q) => Math.floor(q.p.w / k) > W)) && k < 64) continue;
    const rows = Math.max(H, Math.min(max, Math.ceil(H * (1 + spare))));
    const out = new Uint32Array(W * rows).fill(FLAT), data = new Uint8Array(out.buffer);
    let done = 0;
    for (const { p, i } of items) {
      const q = rects[i]!; blit(out, W, p, k, q);
      if ((done += q[2] * q[3]) > SLICE_PX) { done = 0; yield; }
    }
    return { atlas: { w: W, h: rows, data } as Pixels, rects, k, used: H };
  }
}

/** Work between pauses of `mergeSteps`. */
export const SLICE_PX = 250000, SLICE_V = 30000;

export function mergeMembers(list: Member[], maxAtlas = 2048, maxPx = maxAtlas * maxAtlas): Merged {
  const g = mergeSteps(list, maxAtlas, maxPx);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

/** `mergeMembers` in slices, for spreading a large merge over several frames. */
export function* mergeSteps(list: Member[], maxAtlas = 2048, maxPx = maxAtlas * maxAtlas): Generator<void, Merged> {
  const z = sizeOf(list), M = allocMerged(list[0].d.origin, z);
  const { atlas, rects } = yield* packRelief(list.map((m) => m.relief), maxAtlas, maxPx); M.relief = atlas;
  const at = { v: 0, i: 0, c: 0, t: 0 }; let done = 0;
  for (let k = 0; k < list.length; k++) {
    const m = list[k], n = writeMember(M, m, rects[k], at);
    M.spans.push({ start: at.i, count: m.idx.length }); M.clearSpans.push({ start: at.c, count: m.clear.length });
    at.v += n.v; at.i += n.i; at.c += n.c; at.t += n.t;
    if ((done += n.v) > SLICE_V) { done = 0; yield; }
  }
  return M;
}

/** Vertices, opaque and clear indices, and table floats. */
export interface Size { v: number; i: number; c: number; t: number }
export const memberSize = (m: Member): Size => ({ v: m.d.pos.length / 3, i: m.idx.length, c: m.clear.length, t: m.d.table.length });
export function sizeOf(list: Member[]): Size {
  const z = { v: 0, i: 0, c: 0, t: 0 };
  for (const m of list) { const q = memberSize(m); z.v += q.v; z.i += q.i; z.c += q.c; z.t += q.t; }
  return z;
}
export function allocMerged(origin: [number, number, number], z: Size): Merged {
  return { origin, pos: new Float32Array(z.v * 3), nrm: new Int8Array(z.v * 4), uv: new Float32Array(z.v * 2), light: new Uint8Array(z.v * 4), misc: new Uint16Array(z.v * 4),
    idx: new Uint32Array(z.i), clear: new Uint32Array(z.c), spans: [], clearSpans: [], table: new Float32Array(Math.max(1, Math.ceil(z.t / (TABLE_W * 4))) * TABLE_W * 4), relief: null };
}

/** Writes one member at offset `at`. */
export function writeMember(M: Merged, m: Member, r: Rect | null, at: Size): Size {
  const d = m.d, n = d.pos.length / 3, { v, t } = at, slot0 = t / F, origin = M.origin, atlas = M.relief;
  const P = M.pos, Q = M.misc, T = M.table, sp = d.pos, sm = d.misc, po = v * 3, mo = v * 4;
  const ox = d.origin[0] - origin[0], oy = d.origin[1] - origin[1], oz = d.origin[2] - origin[2];
  for (let i = 0; i < n * 3; i += 3) { P[po + i] = sp[i] + ox; P[po + i + 1] = sp[i + 1] + oy; P[po + i + 2] = sp[i + 2] + oz; }
  if (r && atlas) {
    const [rx, ry, rw, rh] = r, W = atlas.w, H = atlas.h;
    for (let a = 0; a < n * 4; a += 4) {
      const b = mo + a, u = sm[a + 1];
      Q[b] = sm[a] + slot0; Q[b + 3] = sm[a + 3];
      if (u > 0) {
        Q[b + 1] = Math.max(1, Math.round(((rx + (u / 65535) * rw) / W) * 65535));
        Q[b + 2] = Math.round(((ry + (sm[a + 2] / 65535) * rh) / H) * 65535);
      } else { Q[b + 1] = 0; Q[b + 2] = 0; }
    }
  } else for (let a = 0; a < n * 4; a += 4) { const b = mo + a; Q[b] = sm[a] + slot0; Q[b + 1] = 0; Q[b + 2] = 0; Q[b + 3] = sm[a + 3]; }
  M.nrm.set(d.nrm, mo); M.uv.set(d.uv, v * 2); M.light.set(d.light, mo);
  T.set(d.table, t);
  for (let s = t; s < t + d.table.length; s += F) if (T[s + 3] < 199.5) { T[s + 16] = m.ground; T[s + 17] = m.top; }
  const I = M.idx, C = M.clear, si = m.idx, sc = m.clear;
  for (let i = 0; i < si.length; i++) I[at.i + i] = si[i] + v;
  for (let i = 0; i < sc.length; i++) C[at.c + i] = sc[i] + v;
  return { v: n, i: si.length, c: sc.length, t: d.table.length };
}

/** Cost of merging one member, in relief pixels. */
export const mergeWeight = (m: Member) => (m.relief ? m.relief.w * m.relief.h : 0) + (m.idx.length / 3) * 20;

export interface Part { w: number; part?: number; /** already merged into `part` */ held?: boolean }
/**
 * Splits a crowded cell into parts of at most `cap` weight, so one rebuild stays short.
 * Members keep the part they had, which keeps the other parts untouched.
 */
export function splitCell<T extends Part>(list: T[], cap: number): T[][] {
  const parts: T[][] = [], load: number[] = [];
  const put = (m: T, p: number) => { (parts[p] ??= []).push(m); load[p] = (load[p] ?? 0) + m.w; m.part = p; };
  for (const m of list) if (m.part !== undefined && m.held) put(m, m.part);
  for (const m of list) if (m.part !== undefined && !m.held) { if (parts[m.part]?.length && load[m.part] + m.w > cap) m.part = undefined; else put(m, m.part); }
  for (const m of list) {
    if (m.part !== undefined) continue;
    let p = 0; while (parts[p]?.length && load[p] + m.w > cap) p++;
    // don't open a part for one member that would then draw alone
    if (!parts[p]?.length && p > 0 && list.every((o) => o === m || o.part !== undefined)) { p = 0; for (let i = 1; i < load.length; i++) if (parts[i]?.length && (!parts[p]?.length || load[i] < load[p])) p = i; }
    put(m, p);
  }
  return Array.from(parts, (l) => l ?? []);
}
