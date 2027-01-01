/**
 * Keeps only the cells of the verge atlas that one track's beds draw, packed into fewer layers. Cells painted
 * far finer than any view resolves start one or two mip levels down. Pure, so it runs in a worker and in tests.
 */
import { halve, type Level } from '../../gpumem/chain';
import type { Img } from '../../runtime/mips';
import type { KitCell } from '../hedges/geo';
import type { VergeBed, VergeKit, VergeManifest } from './lay';

/** Where a cell lives now: array `set` (0 full size, 1 half size), layer, and the shift in source texels. */
export interface Moved { set: number; layer: number; dx: number; dy: number; x0: number; y0: number; x1: number; y1: number; /** The painted cell itself. */ cell: [number, number, number, number] }
export interface TrimPlan {
  size: [number, number]; layers: number;
  /** Cells by source layer. A tiling layer holds one cell with `tile` set. */
  cells: (Moved & { tile: boolean; name: string })[][];
  count: [number, number];
}

const STRIDE = 20, PAD = 6;
/** Shifts are multiples of this, so every moved cell falls on the same texels of the coarser levels. */
export const GRID = 32;
/** Texels a metre above which a near cell may lose its finest level. */
const DENSE = 300;
/** Level at which the untouched copy of every layer begins, for the wide reading of surrounding brightness. */
export const COARSE = 4;

const isTile = (c: KitCell) => c.rect[0] === 0 && c.rect[2] === 1;

/** Families and floors the beds can draw. */
export function usedBy(beds: VergeBed[]) {
  const fams = new Set<string>(), floors = new Set<string>();
  for (const b of beds) {
    for (const r of b.rows) for (const f of r.f) fams.add(f);
    for (const f of b.accent?.f ?? []) fams.add(f);
    if (b.floor !== 'none') floors.add(b.floor ?? 'mulch');
  }
  return { fams, floors };
}

function boxOf(c: KitCell, w: number, h: number) {
  const [u0, v0, u1, v1] = c.rect;
  return { x0: Math.min(u0, u1) * w, x1: Math.max(u0, u1) * w, y0: Math.min(v0, v1) * h, y1: Math.max(v0, v1) * h };
}

export function planTrim(kit: VergeKit, beds: VergeBed[], dense = DENSE): TrimPlan | null {
  const man: VergeManifest = kit.man, [W, H] = man.size, dv = new DataView(kit.bin);
  const { fams, floors } = usedBy(beds);
  const all = Array.from({ length: man.layers }, () => [] as { name: string; tile: boolean; x0: number; y0: number; x1: number; y1: number; least: number; far: boolean; near: boolean }[]);
  const byName = new Map<string, (typeof all)[0][0]>();
  for (const [name, c] of Object.entries(man.cells)) {
    const e = { name, tile: isTile(c), ...boxOf(c, W, H), least: Infinity, far: false, near: false };
    all[c.layer]?.push(e); byName.set(name, e);
  }
  for (const f of floors) { const e = byName.get(f); if (!e?.tile) return null; e.near = true; }
  for (const f of fams) for (const v of man.clumps[f].v) {
    for (const s of [v.f, v.s]) { const e = byName.get(s.cell); if (!e || e.tile) return null; e.far = true; }
    for (const [off, n, io, cnt] of v.lods) {
      const I = new Uint16Array(kit.bin, io, cnt), area = new Map<(typeof all)[0][0], [number, number]>();
      const P = (i: number, k: number) => dv.getInt16(off + i * STRIDE + k * 2, true) / 4096;
      const U = (i: number) => (dv.getUint16(off + i * STRIDE + 12, true) / 65535) * W, V = (i: number) => (dv.getUint16(off + i * STRIDE + 14, true) / 65535) * H;
      let last: (typeof all)[0][0] | undefined, lastL = -1;
      for (let t = 0; t + 2 < cnt; t += 3) {
        const a = I[t], b = I[t + 1], c = I[t + 2];
        if (a >= n || b >= n || c >= n) return null;
        const l = dv.getUint8(off + a * STRIDE + 6), x = (U(a) + U(b) + U(c)) / 3, y = (V(a) + V(b) + V(c)) / 3;
        const inside = (e: (typeof all)[0][0]) => e.tile || (x >= e.x0 - 1 && x <= e.x1 + 1 && y >= e.y0 - 1 && y <= e.y1 + 1);
        const e = last && lastL === l && inside(last) ? last : all[l]?.find(inside);
        if (!e) return null;
        last = e; lastL = l; e.near = true;
        const ax = P(b, 0) - P(a, 0), ay = P(b, 1) - P(a, 1), az = P(b, 2) - P(a, 2), bx = P(c, 0) - P(a, 0), by = P(c, 1) - P(a, 1), bz = P(c, 2) - P(a, 2);
        const m2 = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx), t2 = Math.abs((U(b) - U(a)) * (V(c) - V(a)) - (V(b) - V(a)) * (U(c) - U(a)));
        const s = area.get(e) ?? [0, 0]; s[0] += t2; s[1] += m2; area.set(e, s);
      }
      for (const [e, [t2, m2]] of area) if (m2 > 0) e.least = Math.min(e.least, Math.sqrt(t2 / m2));
    }
  }

  const cells: TrimPlan['cells'] = all.map(() => []), count: [number, number] = [0, 0];
  const loose: { e: (typeof all)[0][0]; l: number; set: number; x: number; y: number; w: number; h: number }[] = [];
  all.forEach((list, l) => {
    for (const e of list) {
      if (!e.near && !e.far) continue;
      if (e.tile) {
        const set = floors.has(e.name) || e.least > dense * 0.75 ? 1 : 0;
        cells[l].push({ name: e.name, tile: true, set, layer: count[set]++, dx: 0, dy: 0, x0: 0, y0: 0, x1: W, y1: H, cell: [0, 0, W, H] });
        continue;
      }
      // Distant cards show only past 100 m, where several texels fall in each pixel.
      const set = !e.near || e.least > dense ? 1 : 0;
      const x = Math.max(0, Math.floor((e.x0 - PAD) / 4) * 4), y = Math.max(0, Math.floor((e.y0 - PAD) / 4) * 4);
      const x1 = Math.min(W, Math.ceil((e.x1 + PAD) / 4) * 4), y1 = Math.min(H, Math.ceil((e.y1 + PAD) / 4) * 4);
      loose.push({ e, l, set, x, y, w: x1 - x, h: y1 - y });
    }
  });
  // Shelves, tallest first.
  type Q = (typeof loose)[0];
  const up = (at: number, from: number) => at + ((((from - at) % GRID) + GRID) % GRID);
  const shelve = (list: Q[]) => {
    const shelves: { layer: number; y: number; end: number; x: number }[] = [], tops: number[] = [], put: [Q, number, number, number][] = [];
    for (const q of list) {
      let done = false;
      for (const s of shelves) {
        const x = up(s.x, q.x), y = up(s.y, q.y);
        if (x + q.w > W || y + q.h > s.end) continue;
        put.push([q, s.layer, x, y]); s.x = x + q.w; done = true; break;
      }
      if (done) continue;
      let l = tops.findIndex((t) => up(t, q.y) + q.h <= H);
      if (l < 0) l = tops.push(0) - 1;
      const x = up(0, q.x), y = up(tops[l], q.y);
      shelves.push({ layer: l, y: tops[l], end: y + q.h, x: x + q.w }); tops[l] = y + q.h;
      put.push([q, l, x, y]);
    }
    return { put, n: tops.length };
  };
  loose.sort((a, b) => b.h - a.h || b.w - a.w);
  for (const set of [0, 1]) {
    const got = shelve(loose.filter((q) => q.set === set));
    for (const [q, l, x, y] of got.put) cells[q.l].push({ name: q.e.name, tile: false, set, layer: count[set] + l, dx: x - q.x, dy: y - q.y, x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h, cell: [q.e.x0, q.e.y0, q.e.x1, q.e.y1] });
    count[set] += got.n;
  }
  // Shifts and layers travel in signed bytes.
  if (count[0] > 128 || count[1] > 128 || Math.max(W, H) / GRID > 127) return null;
  return { size: [W, H], layers: man.layers, cells, count };
}

/**
 * Four bytes per vertex of a chunk: the shift onto its moved cell in steps of `GRID` texels and the layer there
 * (128 up in the half-size array). Also the triangles of each array.
 */
export function moveChunk(plan: TrimPlan, uv: Float32Array, idx: Uint32Array): { move: Int8Array; parts: Uint32Array[] } {
  const [W, H] = plan.size, out = new Int8Array((uv.length / 3) * 4), which = new Uint8Array(idx.length / 3);
  let halves = 0;
  let last: Moved | undefined, lastL = -1;
  const off = (c: Moved, x: number, y: number) => Math.max(c.cell[0] - x, x - c.cell[2], 0) + Math.max(c.cell[1] - y, y - c.cell[3], 0);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, l = uv[a + 2];
    const x = ((uv[a] + uv[b] + uv[c]) / 3) * W, y = ((uv[a + 1] + uv[b + 1] + uv[c + 1]) / 3) * H;
    if (!last || lastL !== l || off(last, x, y) > 0) {
      let bd = Infinity;
      for (const m of plan.cells[l] ?? []) { const d = off(m, x, y); if (d < bd) { bd = d; last = m; if (!d) break; } }
      lastL = l;
    }
    if (!last) continue;
    for (let k = 0; k < 3; k++) { const i = idx[t + k] * 4; out[i] = last.dx / GRID; out[i + 1] = last.dy / GRID; out[i + 2] = last.set ? -1 - last.layer : last.layer; }
    if (last.set) { which[t / 3] = 1; halves += 3; }
  }
  const parts = [new Uint32Array(idx.length - halves), new Uint32Array(halves)], at = [0, 0];
  for (let t = 0; t < which.length; t++) { const s = which[t], o = at[s]; parts[s][o] = idx[t * 3]; parts[s][o + 1] = idx[t * 3 + 1]; parts[s][o + 2] = idx[t * 3 + 2]; at[s] += 3; }
  return { move: out, parts };
}

const empty = (w: number, h: number, n: number): Level[] => {
  const out: Level[] = [];
  for (;;) {
    out.push({ data: new Uint8Array(w * h * 4 * n), width: w, height: h });
    if (w === 1 && h === 1) return out;
    w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
  }
};

/** Fill the planned arrays from the decoded layers, and keep the coarse levels of every source layer. */
export function fillTrim(plan: TrimPlan, px: Uint8Array): { sets: Level[][]; coarse: Level[] } {
  const [W, H] = plan.size, per = W * H * 4;
  const sets = [0, 1].map((s) => empty(W >> s, H >> s, Math.max(1, plan.count[s])));
  const coarse = empty(W >> COARSE, H >> COARSE, plan.layers);
  for (let l = 0; l < plan.layers; l++) {
    let img: Img = { w: W, h: H, data: px.subarray(l * per, (l + 1) * per) };
    for (let k = 0; ; k++) {
      const len = img.w * img.h * 4;
      if (k >= COARSE) coarse[k - COARSE].data.set(img.data, l * len);
      for (const c of plan.cells[l]) {
        const dst = sets[c.set][k - c.set];
        if (!dst) continue;
        const base = c.layer * len;
        if (c.tile) { dst.data.set(img.data, base); continue; }
        const f = 1 << k, sx = Math.round(c.dx / f), sy = Math.round(c.dy / f);
        const x0 = Math.max(Math.floor(c.x0 / f), -sx), y0 = Math.max(Math.floor(c.y0 / f), -sy);
        const x1 = Math.min(img.w, Math.ceil(c.x1 / f), img.w - sx), y1 = Math.min(img.h, Math.ceil(c.y1 / f), img.h - sy);
        if (x1 <= x0) continue;
        for (let y = y0; y < y1; y++) dst.data.set(img.data.subarray((y * img.w + x0) * 4, (y * img.w + x1) * 4), base + ((y + sy) * img.w + x0 + sx) * 4);
      }
      if (img.w === 1 && img.h === 1) break;
      img = halve(img, true);
    }
  }
  return { sets, coarse };
}
