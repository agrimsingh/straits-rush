// Load-time bake along the route: occlusion, sky visibility, night floodlight with shadows and
// bounce, and the placement of wear decals. Everything derives from the live route.
import { Ctx, on, type Layer, type PathInfo } from './ctx';
import { clamp, hashStr, lerp, lin, rng, smooth, type Geo, type V3 } from './geo';

/** One path's share of the maps, starting `t0` metres into them. */
export interface Span { path: number; s0: number; len: number; t0: number; loop: boolean }

export interface Stretch {
  /** Start on the main path and length in metres. */
  s0: number; len: number;
  /** Half width covered by the maps. */
  half: number;
  /** True when the maps cover the whole route, branches included. */
  whole: boolean;
  spans: Span[];
  /** Total length of the maps. */
  total: number;
  /** Set for themes other than the night circuit: every surface is covered and light comes from visible fittings. */
  local?: boolean;
}

/** Cells of wear.ktx2. */
export const WEAR = { rubber: 0, oil: 3, drips: 5, crack: 6, tar: 9, patch: 11, broken: 13, scuff: 14, grime: 15 } as const;

/** One decal in map space: x lateral, y along. `hw`, `hl` are half extents. */
export interface WearDecal { x: number; y: number; hw: number; hl: number; rot: number; cell: number; k: number }

export const BIN_LEN = 6, BIN_CAP = 8;

export interface Bake extends Stretch {
  w: number; h: number;
  /** Per texel: direct irradiance rgb, ambient occlusion. */
  light: Float32Array;
  /** Per texel: dominant light direction xz, sky visibility, bounce irradiance. */
  aux: Float32Array;
  /** Accumulated rubber over many laps, one channel at `ww` x `wh`. */
  ww: number; wh: number; rubber: Uint8Array;
  decals: WearDecal[];
  /** BIN_CAP decals per BIN_LEN metres, two vec4 each. */
  bins: Float32Array; nBins: number;
  ms: number;
}

const TARMAC = new Set(['asphalt', 'worn', 'deck', 'runoff']);
const paved = (pi: PathInfo, i: number) => pi.p.samples[i]!.solid && TARMAC.has(pi.styles[i]!.surface);
const covered = (st: { local?: boolean }, pi: PathInfo, i: number) => (st.local ? pi.p.samples[i]!.solid && pi.styles[i]!.surface !== 'none' && on(pi.styles[i]!, 'surface') : paved(pi, i));

/** Resolve the covered route. `true` takes every path; two points take the main route between them. */
export function heroStretch(ctx: Ctx, spec: true | { from: [number, number]; to: [number, number] }): Stretch | null {
  const pi = ctx.paths[0]!, local = ctx.theme.id !== 'night-circuit';
  if (spec === true) {
    // Very long generated routes keep the procedural look.
    if (local && ctx.paths.reduce((a, o) => a + (o ? o.p.length : 0), 0) > 9000) return null;
    const spans: Span[] = [{ path: 0, s0: 0, len: pi.p.length, t0: 0, loop: pi.p.closed }];
    let total = pi.p.length, half = 0;
    const widen = (o: PathInfo) => { for (const q of o.p.samples) if (q.solid) half = Math.max(half, Ctx.edge(q, 1), Ctx.edge(q, -1)); };
    widen(pi);
    for (const o of ctx.paths) {
      if (!o || o === pi || !o.p.samples.some((_, i) => covered({ local }, o, i))) continue;
      const t0 = (Math.ceil(total / BIN_LEN) + 2) * BIN_LEN;
      spans.push({ path: o.p.index, s0: 0, len: o.p.length, t0, loop: false });
      total = t0 + o.p.length; widen(o);
    }
    return { s0: 0, len: pi.p.length, half: clamp(Math.ceil(half + 1), 6, 24), whole: true, spans, total, ...(local ? { local } : {}) };
  }
  if (local) return null;
  const a = ctx.loc(pi, spec.from), b = ctx.loc(pi, spec.to);
  const off = (s: number, p: [number, number]) => { const q = ctx.sample(pi, s); return Math.hypot(q.pos.x - p[0], q.pos.z - p[1]); };
  // A route that no longer passes here gets no hero stretch.
  if (off(a, spec.from) > 80 || off(b, spec.to) > 80) return null;
  const d = ctx.delta(pi, a, b);
  let s0 = (d < 0 ? b : a) - 20, len = Math.abs(d) + 40;
  // Carry on through a corner that begins near the end, while the route stays on the road.
  const want = len;
  for (const c of pi.corners) {
    const ca = ctx.delta(pi, s0, c.s0), cb = ca + (c.length || c.s1 - c.s0);
    if (c.turnDeg > 25 && ca < len + 30 && cb > len - 20 && cb < len + 150) len = cb + 25;
  }
  for (let t = want; t < len; t += 2.5) if (ctx.sample(pi, s0 + t).kind === 'bridge' || ctx.sample(pi, s0 + t).kind === 'water') { len = t; break; }
  if (!pi.p.closed) { const e = Math.min(pi.p.length, s0 + len); s0 = Math.max(0, s0); len = e - s0; }
  len = Math.min(len, pi.p.length * 0.9);
  if (len < 40) return null;
  let half = 0;
  for (let t = 0; t <= len; t += 5) { const q = ctx.sample(pi, s0 + t); half = Math.max(half, Ctx.edge(q, 1), Ctx.edge(q, -1)); }
  return { s0, len, half: Math.min(24, Math.ceil(half + 1)), whole: false, spans: [{ path: 0, s0, len, t0: 0, loop: false }], total: len };
}

/** Distance along the stretch of a main-path s, or -1 outside it. */
export function along(ctx: Ctx, st: Stretch, s: number) {
  const pi = ctx.paths[0]!;
  let t = s - st.s0;
  if (pi.p.closed) t = ((t % pi.p.length) + pi.p.length) % pi.p.length;
  return t >= 0 && t <= st.len ? t : -1;
}

const NONE = -1e4;

/** Top-down height field of everything that blocks light around one segment. */
class Field {
  x0: number; z0: number; w: number; h: number; c: number; inv: number; top: Float32Array;
  constructor(x0: number, z0: number, x1: number, z1: number, c: number) {
    this.c = c; this.inv = 1 / c; this.x0 = x0; this.z0 = z0;
    this.w = Math.ceil((x1 - x0) / c) + 1; this.h = Math.ceil((z1 - z0) / c) + 1;
    this.top = new Float32Array(this.w * this.h).fill(NONE);
  }
  at(x: number, z: number) {
    const fx = (x - this.x0) * this.inv, fz = (z - this.z0) * this.inv;
    if (fx < 0 || fz < 0) return NONE;
    const i = fx | 0, j = fz | 0;
    return i >= this.w || j >= this.h ? NONE : this.top[j * this.w + i]!;
  }
  put(x: number, y: number, z: number) {
    const fx = (x - this.x0) * this.inv, fz = (z - this.z0) * this.inv;
    if (fx < 0 || fz < 0) return;
    const i = fx | 0, j = fz | 0;
    if (i < this.w && j < this.h) { const k = j * this.w + i; if (y > this.top[k]!) this.top[k] = y; }
  }
  /** Splat one triangle by sampling its surface. */
  tri(T: Float32Array, o: number) {
    const ax = T[o]!, ay = T[o + 1]!, az = T[o + 2]!;
    const ux = T[o + 3]! - ax, uy = T[o + 4]! - ay, uz = T[o + 5]! - az, vx = T[o + 6]! - ax, vy = T[o + 7]! - ay, vz = T[o + 8]! - az;
    const L = Math.sqrt(Math.max(ux * ux + uz * uz, vx * vx + vz * vz, (ux - vx) ** 2 + (uz - vz) ** 2));
    const n = Math.min(200, Math.ceil(L / (this.c * 0.7)));
    if (n <= 1) { this.put(ax, ay, az); this.put(ax + ux, ay + uy, az + uz); this.put(ax + vx, ay + vy, az + vz); return; }
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const s = i / n, r = j / n;
      this.put(ax + ux * s + vx * r, ay + uy * s + vy * r, az + uz * s + vz * r);
    }
  }
}

const OCCLUDERS: Layer[] = ['solid', 'detail', 'feature'];

/** Occluder triangles copied out and bucketed by position, so the source buffers can be released. */
class Occluders {
  private T: Float32Array;
  private cells = new Map<number, number[]>();
  private static C = 32;
  constructor(ctx: Ctx) {
    const gs: Geo[] = [];
    for (const c of ctx.chunks.values()) for (const l of OCCLUDERS) if (c[l]) gs.push(c[l]!);
    for (const c of ctx.lods.values()) gs.push(c.far);
    this.T = new Float32Array(gs.reduce((a, g) => a + g.idx.length * 3, 0));
    let o = 0;
    for (const g of gs) {
      const P = g.pos.a;
      for (let t = 0; t < g.idx.length; t += 3, o += 9) {
        for (let k = 0; k < 3; k++) { const v = g.idx[t + k]! * 3; this.T[o + k * 3] = P[v]!; this.T[o + k * 3 + 1] = P[v + 1]!; this.T[o + k * 3 + 2] = P[v + 2]!; }
        const key = this.key(Math.floor(this.T[o]! / Occluders.C), Math.floor(this.T[o + 2]! / Occluders.C));
        const l = this.cells.get(key); if (l) l.push(o); else this.cells.set(key, [o]);
      }
    }
  }
  private key(i: number, j: number) { return (i + 4096) * 8192 + j + 4096; }
  /** Fill a field, leaving out geometry of another level passing overhead or far below. */
  fill(f: Field, lo: number, hi: number) {
    const C = Occluders.C, T = this.T;
    for (let i = Math.floor((f.x0 - 20) / C); i <= Math.floor((f.x0 + f.w * f.c + 20) / C); i++) for (let j = Math.floor((f.z0 - 20) / C); j <= Math.floor((f.z0 + f.h * f.c + 20) / C); j++) {
      for (const o of this.cells.get(this.key(i, j)) ?? []) {
        const a = T[o + 1]!, b = T[o + 4]!, c = T[o + 7]!;
        if (Math.max(a, b, c) < lo || Math.min(a, b, c) > hi) continue;
        f.tri(T, o);
      }
    }
  }
}

interface Lamp { x: number; y: number; z: number; dx: number; dy: number; dz: number; r: number; r2: number; I: number; co: number; c: V3 }

const DIRS = 8, DX = new Float64Array(DIRS), DZ = new Float64Array(DIRS);
for (let k = 0; k < DIRS; k++) { DX[k] = Math.cos((k + 0.5) * (2 * Math.PI / DIRS)); DZ[k] = Math.sin((k + 0.5) * (2 * Math.PI / DIRS)); }
const NEAR = [0.6, 1.1, 1.8, 2.8, 4.2, 6.5, 10], FAR = [8, 14, 22, 32, 45, 60, 80, 100];

/** Bake in one go. */
export function bakeStretch(ctx: Ctx, st: Stretch): Bake {
  const it = bakeSteps(ctx, st);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

/** Bake a little at a time, giving the frame loop a turn between slices. */
export async function bakeSliced(it: Generator<void, Bake>, slice = 6, stop: () => boolean = () => false): Promise<Bake | null> {
  for (;;) {
    if (stop()) return null;
    const t = performance.now();
    do { const r = it.next(); if (r.done) return r.value; } while (performance.now() - t < slice);
    await new Promise((r) => setTimeout(r, 0));
  }
}

/** The bake as resumable steps. Source geometry is copied before the first step. */
export function bakeSteps(ctx: Ctx, st: Stretch): Generator<void, Bake> {
  const t0 = performance.now();
  const occ = new Occluders(ctx);
  return steps(ctx, st, occ, performance.now() - t0);
}

function* steps(ctx: Ctx, st: Stretch, occ: Occluders, spent: number): Generator<void, Bake> {
  let ms = spent, mark = performance.now();
  const pause = () => { ms += performance.now() - mark; };
  const resume = () => { mark = performance.now(); };
  // Long routes trade a little resolution to stay near a fixed texel budget.
  const rich = ctx.opts.quality === 'ultra' ? 2.2 : ctx.opts.quality === 'high' ? 1.5 : 1;
  const texel = st.whole ? clamp(Math.sqrt((st.total * 2 * st.half) / (520000 * rich)), rich > 1 ? 0.3 : 0.4, 0.8) : 0.4;
  const w = Math.ceil((2 * st.half) / texel), h = Math.ceil(st.total / texel), rowLen = st.total / h;
  const light = new Float32Array(w * h * 4), aux = new Float32Array(w * h * 4);
  for (let k = 0; k < w * h; k++) { light[k * 4 + 3] = 1; aux[k * 4 + 2] = 1; }

  const lamps: Lamp[] = ctx.lights.filter((l) => l.direction).map((l) => ({
    x: l.position.x, y: l.position.y, z: l.position.z, dx: l.direction!.x, dy: l.direction!.y, dz: l.direction!.z,
    // Low kerb fittings carry a little more so stretches without masts stay readable.
    r: l.range, r2: l.range * l.range, I: l.intensity * (st.whole && l.range <= 30 ? 1.7 : 1), co: clamp(Math.cos(clamp(l.cone ?? 0.9, 0.1, 2)), -0.4, 0.97), c: lin(l.color as number),
  }));
  const fillC = lin(ctx.theme.light);
  // Soft, unshadowed light from other systems' fittings.
  const spill: Lamp[] = [];
  {
    for (const f of ctx.fixtures) {
      const d: V3 = [f.to[0] - f.p[0], f.to[1] - f.p[1], f.to[2] - f.p[2]], d2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, dist = Math.sqrt(d2) || 1;
      const r2 = f.r * f.r, w = Math.max(0.2, (1 - (d2 / r2) ** 2) ** 2), ndl = Math.max(0.4, -d[1] / dist);
      lamps.push({ x: f.p[0], y: f.p[1], z: f.p[2], dx: d[0] / dist, dy: d[1] / dist, dz: d[2] / dist, r: f.r, r2, I: (f.lux * (d2 + 0.0081 * r2)) / (w * ndl), co: clamp(Math.cos(f.cone), -0.4, 0.97), c: lin(f.c) });
    }
  }
  if (st.local) {
    for (const l of ctx.opts.host?.outsideLights?.() ?? []) {
      const c = lin(l.color), hi = Math.max(...c), sat = hi > 0 ? 1 - Math.min(...c) / hi : 0;
      // Only coloured sources: plain street light is left to the kit's own fittings.
      if (sat < 0.6) continue;
      const r = clamp(l.range * 1.2, 12, 28);
      if (!ctx.near(l.position.x, l.position.z, r, (q) => Math.hypot(q.pos.x - l.position.x, q.pos.z - l.position.z) < r + q.halfWidth && Math.abs(q.pos.y - l.position.y) < 30)) continue;
      const k = 0.55 / Math.max(0.3, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
      // Held back so the ground keeps its own colour.
      const calm = (v: number) => lerp(v * Math.min(k, 2), 0.55, 0.5);
      spill.push({ x: l.position.x, y: l.position.y, z: l.position.z, dx: 0, dy: -1, dz: 0, r, r2: r * r, I: 0.18, co: 0, c: [calm(c[0]), calm(c[1]), calm(c[2])] });
    }
  }

  // Skyline heights, sampled on demand in 96 m tiles.
  const roof = ctx.opts.site?.roofAt, inB = ctx.opts.site?.inBuilding, gh = ctx.opts.groundHeight;
  const tiles = new Map<number, Float32Array>();
  let lastKey = -1, lastTile: Float32Array | null = null;
  const skyline = (x: number, z: number) => {
    const ci = Math.floor(x / 3), cj = Math.floor(z / 3), ti = ci >> 5, tj = cj >> 5, key = (ti + 4096) * 8192 + tj + 4096;
    if (key !== lastKey) {
      let tile = tiles.get(key);
      if (!tile) {
        tile = new Float32Array(1024);
        for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
          const px = (ti * 32 + i) * 3 + 1.5, pz = (tj * 32 + j) * 3 + 1.5;
          tile[j * 32 + i] = (gh ? gh(px, pz) : 0) + (roof ? roof(px, pz) : inB?.(px, pz, 0) ? 15 : 0);
        }
        tiles.set(key, tile);
      }
      lastKey = key; lastTile = tile;
    }
    return lastTile![(cj & 31) * 32 + (ci & 31)]!;
  };

  const dOf = (i: number) => -st.half + ((i + 0.5) / w) * 2 * st.half;
  const SEG = 256;

  for (const sp of st.spans) {
    const pi = ctx.paths[sp.path]!;
    const j0 = Math.floor(sp.t0 / rowLen), j1 = Math.min(h, Math.ceil((sp.t0 + sp.len) / rowLen));
    const sAt = (j: number) => sp.s0 + clamp((j + 0.5) * rowLen - sp.t0, 0, sp.len);
    const live = (j: number) => !st.whole || covered(st, pi, ctx.idx(pi, sAt(j))) || covered(st, pi, ctx.idx(pi, sAt(j) - 6)) || covered(st, pi, ctx.idx(pi, sAt(j) + 6));

    // Where no aimed light reaches, stand in the kit's own fill sources so the road stays readable.
    let extra: Lamp[] = [];
    const cover = new Float32Array(j1 - j0).fill(1);
    if (st.whole) {
      for (let j = j0; j < j1; j += 8) {
        const q = ctx.sample(pi, sAt(j));
        let best = 1e9;
        for (const l of lamps) { const d = Math.hypot(l.x - q.pos.x, l.z - q.pos.z) - l.r * 0.55; if (d < best && Math.abs(l.y - q.pos.y) < 30) best = d; }
        cover.fill(1 - smooth(0, 20, best), j - j0, Math.min(j1 - j0, j - j0 + 8));
      }
      cover.set(boxBlur(cover, 1, cover.length, Math.round(12 / rowLen), sp.loop));
      if (cover.some((c) => c < 0.99)) extra = ctx.lamps.map((l) => ({ x: l.p[0], y: l.p[1], z: l.p[2], dx: 0, dy: -1, dz: 0, r: l.r, r2: l.r * l.r, I: l.k, co: 0, c: fillC }));
    }

    for (let a = j0; a < j1; a += SEG) {
      const b = Math.min(j1, a + SEG);
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let j = a; j < b + 8; j += 8) {
        const jj = Math.min(j, b - 1);
        if (!live(jj)) continue;
        const q = ctx.frameAt(pi, sAt(jj));
        x0 = Math.min(x0, q.pos.x); x1 = Math.max(x1, q.pos.x); z0 = Math.min(z0, q.pos.z); z1 = Math.max(z1, q.pos.z); y0 = Math.min(y0, q.pos.y); y1 = Math.max(y1, q.pos.y);
      }
      if (x0 > x1) continue;
      const pad = st.half + 32;
      const near = new Field(x0 - pad, z0 - pad, x1 + pad, z1 + pad, 0.5);
      occ.fill(near, st.whole ? y0 - 1 : -Infinity, st.whole ? y1 + 18 : Infinity);
      const far = new Field(x0 - 130, z0 - 130, x1 + 130, z1 + 130, 3);
      for (let j = 0; j < far.h; j++) {
        for (let i = 0; i < far.w; i++) far.top[j * far.w + i] = skyline(far.x0 + (i + 0.5) * 3, far.z0 + (j + 0.5) * 3);
        if (j % 16 === 15) { pause(); yield; resume(); }
      }
      // Coarse maxima let rays skip empty ground.
      const B = 8, cw = Math.ceil(near.w / B), chh = Math.ceil(near.h / B), coarse = new Float32Array(cw * chh).fill(NONE);
      for (let j = 0; j < near.h; j++) for (let i = 0; i < near.w; i++) {
        const y = near.top[j * near.w + i]!;
        if (y === NONE) continue;
        const k = (j >> 3) * cw + (i >> 3);
        if (y > coarse[k]!) coarse[k] = y;
        if (!(i & 1) && !(j & 1)) far.put(near.x0 + i * 0.5, y, near.z0 + j * 0.5);
      }
      const reachMax = (x: number, z: number, r: number) => {
        const i0 = Math.max(0, ((x - r - near.x0) / 4) | 0), i1 = Math.min(cw - 1, ((x + r - near.x0) / 4) | 0);
        const k0 = Math.max(0, ((z - r - near.z0) / 4) | 0), k1 = Math.min(chh - 1, ((z + r - near.z0) / 4) | 0);
        let m = NONE;
        for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if (coarse[k * cw + i]! > m) m = coarse[k * cw + i]!;
        return m;
      };
      pause(); yield; resume();

      const inSeg = (l: Lamp) => l.x > x0 - l.r - st.half && l.x < x1 + l.r + st.half && l.z > z0 - l.r - st.half && l.z < z1 + l.r + st.half;
      const segLamps = lamps.filter(inSeg), segExtra = extra.filter(inSeg), segSpill = spill.filter(inSeg);

      // Sky visibility changes slowly, so sample it on a coarser lattice.
      const SK = 6, sw = Math.ceil(w / SK) + 1, sh = Math.ceil((b - a) / SK) + 1, sky = new Float32Array(sw * sh);
      for (let j = 0; j < sh; j++) {
        const q = ctx.frameAt(pi, sp.loop ? (a + j * SK) * rowLen : sAt(a + j * SK));
        for (let i = 0; i < sw; i++) {
          const p = Ctx.pt(q, -st.half + (i * SK * 2 * st.half) / w, 0.5);
          let v = 0;
          for (let k = 0; k < DIRS; k++) {
            let m = 0;
            for (let n = 0; n < FAR.length; n++) { const r = FAR[n]!, s = (far.at(p[0] + DX[k]! * r, p[2] + DZ[k]! * r) - p[1]) / r; if (s > m) m = s; }
            v += 1 / (1 + m * m); // cosine-weighted visibility above the horizon
          }
          sky[j * sw + i] = v / DIRS;
        }
      }
      const S = (m: number, n: number) => sky[Math.min(sh - 1, n) * sw + Math.min(sw - 1, m)]!;

      for (let j = a; j < b; j++) {
        if (!live(j)) continue;
        const q = ctx.frameAt(pi, sAt(j)), cov = cover[j - j0]!;
        const reaches = (l: Lamp) => (l.x - q.pos.x) ** 2 + (l.z - q.pos.z) ** 2 < (l.r + st.half) ** 2;
        const rowL = segLamps.filter(reaches), rowE = cov < 0.99 ? segExtra.filter(reaches) : [], rowS = segSpill.filter(reaches);
        const eL = Ctx.edge(q, 1) - 0.3, eR = Ctx.edge(q, -1) - 0.3, cs = Math.cos(q.heading), sn = Math.sin(q.heading);
        const fj = (j - a + 0.5) / SK, fb0 = Math.floor(fj), fb = fj - fb0;
        let prev = -1e9;
        for (let i = 0; i < w; i++) {
          const d = dOf(i), o = (j * w + i) * 4;
          // Texels under the barrier copy the value just inside it.
          const dc = clamp(d, -eR, eL);
          const fi = (i + 0.5) / SK, fa0 = Math.floor(fi), fa = fi - fa0;
          aux[o + 2] = lerp(lerp(S(fa0, fb0), S(fa0 + 1, fb0), fa), lerp(S(fa0, fb0 + 1), S(fa0 + 1, fb0 + 1), fa), fb);
          if (dc === prev) { light.copyWithin(o, o - 4, o); aux[o] = aux[o - 4]!; aux[o + 1] = aux[o - 3]!; continue; }
          prev = dc;
          const px = q.pos.x - cs * dc, py = q.pos.y + q.crossSlope * dc + 0.08, pz = q.pos.z + sn * dc;
          let ao = DIRS;
          if (reachMax(px, pz, 10) > py + 0.15) {
            ao = 0;
            for (let k = 0; k < DIRS; k++) {
              let m = 0;
              const ex = DX[k]!, ez = DZ[k]!;
              for (let n = 0; n < NEAR.length; n++) { const r = NEAR[n]!, y = near.at(px + ex * r, pz + ez * r) - py; if (y > 0.15 && y / r > m) m = y / r; }
              ao += 1 / (1 + m * m);
            }
          }
          let R = 0, G = 0, Bl = 0, lx = 0, lz = 0, sum = 0;
          for (let n = 0; n < rowL.length; n++) {
            const l = rowL[n]!, vx = l.x - px, vy = l.y - py, vz = l.z - pz, d2 = vx * vx + vy * vy + vz * vz;
            if (d2 >= l.r2 || vy <= 0) continue;
            const dist = Math.sqrt(d2), ux = vx / dist, uy = vy / dist, uz = vz / dist;
            const beam = smooth(l.co, l.co + (1 - l.co) * 0.65, -(ux * l.dx + uy * l.dy + uz * l.dz));
            if (beam <= 0) continue;
            const qq = d2 / l.r2, win = 1 - qq * qq;
            let e = ((l.I * win * win * beam) / (d2 + 0.0081 * l.r2)) * uy;
            if (e < 0.004) continue;
            // A lamp hung close to another deck would otherwise burn a hole in it.
            if (st.whole) e = Math.min(e, 3);
            // Soft visibility toward the lamp through the height field.
            let vis = 1;
            const end = Math.min(dist - 2.5, 30);
            if (reachMax(px + ux * end * 0.5, pz + uz * end * 0.5, end * 0.5 * Math.max(Math.abs(ux), Math.abs(uz))) > py - 0.3) {
              for (let r = 0.7; r < end; r += r < 4 ? 0.4 : 1.2) {
                const y = near.at(px + ux * r, pz + uz * r) - (py + uy * r);
                if (y > -0.3) { vis = Math.min(vis, clamp(0.5 - y / (0.15 + r * 0.12), 0, 1)); if (vis <= 0) break; }
              }
            }
            e *= 0.12 + 0.88 * vis;
            R += e * l.c[0]; G += e * l.c[1]; Bl += e * l.c[2]; lx += ux * e; lz += uz * e; sum += e;
          }
          for (const l of rowE) {
            const vx = l.x - px, vy = l.y - py, vz = l.z - pz, d2 = vx * vx + vy * vy + vz * vz;
            if (d2 >= l.r2 || vy <= 0) continue;
            const dist = Math.sqrt(d2), e = (1 - cov) * l.I * (st.local ? 0.45 : 0.75) * Math.exp((-7 * d2) / l.r2) * (1 - d2 / l.r2);
            R += e * l.c[0]; G += e * l.c[1]; Bl += e * l.c[2]; lx += (vx / dist) * e; lz += (vz / dist) * e; sum += e;
          }
          for (const l of rowS) {
            const vx = l.x - px, vz = l.z - pz, d2 = vx * vx + vz * vz;
            if (d2 >= l.r2 || Math.abs(l.y - py) > 30) continue;
            const dist = Math.sqrt(d2) || 1, e = l.I * Math.exp((-4 * d2) / l.r2) * (1 - d2 / l.r2);
            R += e * l.c[0]; G += e * l.c[1]; Bl += e * l.c[2]; lx += (vx / dist) * e; lz += (vz / dist) * e; sum += e;
          }
          if (st.whole) {
            // Branches lit only by low fittings keep a faint wash; overlapping pools roll off.
            if (sp.path && !st.local) { const e = 0.3 * (1 - smooth(0.2, 0.8, G)); R += e * fillC[0]; G += e * fillC[1]; Bl += e * fillC[2]; }
            if (G > 2.5) { const k = (2.5 + (G - 2.5) * 0.25) / G; R *= k; G *= k; Bl *= k; }
          }
          light[o] = R; light[o + 1] = G; light[o + 2] = Bl; light[o + 3] = ao / DIRS;
          aux[o] = sum > 0 ? lx / sum : 0; aux[o + 1] = sum > 0 ? lz / sum : 0;
        }
        if (j % 12 === 11) { pause(); yield; resume(); }
      }
    }

    // Bounce: a wide blur of the direct light, stronger beside barriers that throw it back.
    const rows = j1 - j0, base = j0 * w, ch = new Float32Array(w * rows), rad = Math.max(2, Math.round(4 / texel));
    for (let k = 0; k < ch.length; k++) ch[k] = light[(base + k) * 4 + 1]!;
    const wide = boxBlur(boxBlur(ch, w, rows, rad, sp.loop), w, rows, rad, sp.loop);
    for (let k = 0; k < ch.length; k++) aux[(base + k) * 4 + 3] = Math.max(0, wide[k]!) * (0.06 + 0.3 * (1 - light[(base + k) * 4 + 3]!));
    for (let c = 0; c < 4; c++) {
      pause(); yield; resume();
      for (let k = 0; k < ch.length; k++) ch[k] = light[(base + k) * 4 + c]!;
      const s = boxBlur(ch, w, rows, 1, sp.loop);
      for (let k = 0; k < ch.length; k++) light[(base + k) * 4 + c] = Math.max(0, s[k]!);
    }
  }

  const rand = rng(hashStr(ctx.track.id + ':wear'));
  // Wheel tracks vary quickly across the road and slowly along it.
  const tx = st.whole ? 0.12 : 0.15, ty = st.whole ? Math.max(0.5, (st.total * ((2 * st.half) / tx)) / 3e6) : 0.15;
  const ww = Math.ceil((2 * st.half) / tx), wh = Math.ceil(st.total / ty), rubber = new Uint8Array(ww * wh);
  const decals: WearDecal[] = [];
  for (const sp of st.spans) {
    const it = layRubber(ctx, st, sp, rand, rubber, ww, wh);
    for (;;) { pause(); yield; resume(); if (it.next().done) break; }
    for (const dc of placeWear(ctx, sp, rand, st)) decals.push({ ...dc, y: dc.y + sp.t0 });
  }
  const nBins = Math.ceil(st.total / BIN_LEN), bins = new Float32Array(nBins * BIN_CAP * 8), fill = new Uint8Array(nBins);
  const kept: WearDecal[] = [];
  const cap = rich > 1 || !st.whole ? BIN_CAP : 5;
  for (const dc of decals) {
    const ext = Math.abs(Math.cos(dc.rot)) * dc.hl + Math.abs(Math.sin(dc.rot)) * dc.hw;
    const b0 = clamp(Math.floor((dc.y - ext) / BIN_LEN), 0, nBins - 1), b1 = clamp(Math.floor((dc.y + ext) / BIN_LEN), 0, nBins - 1);
    let ok = true;
    for (let b = b0; b <= b1; b++) if (fill[b]! >= cap) ok = false;
    if (!ok) continue;
    kept.push(dc);
    for (let b = b0; b <= b1; b++) bins.set([dc.x, dc.y, dc.hw, dc.hl, Math.cos(dc.rot), Math.sin(dc.rot), dc.cell, dc.k], (b * BIN_CAP + fill[b]!++) * 8);
  }
  pause();
  return { ...st, w, h, light, aux, ww, wh, rubber, decals: kept, bins, nBins, ms };
}

/** Separable running-sum box blur; `loop` wraps along the rows. */
function boxBlur(src: Float32Array, w: number, h: number, r: number, loop = false) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), n = 1 / (2 * r + 1);
  for (let j = 0; j < h; j++) {
    const o = j * w;
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[o + clamp(k, 0, w - 1)]!;
    for (let i = 0; i < w; i++) {
      tmp[o + i] = s * n;
      s += src[o + Math.min(w - 1, i + r + 1)]! - src[o + Math.max(0, i - r)]!;
    }
  }
  const row = (j: number) => (loop ? ((j % h) + h) % h : clamp(j, 0, h - 1)) * w;
  const acc = new Float64Array(w);
  for (let k = -r; k <= r; k++) { const o = row(k); for (let i = 0; i < w; i++) acc[i]! += tmp[o + i]!; }
  for (let j = 0; j < h; j++) {
    const add = row(j + r + 1), sub = row(j - r), o = j * w;
    for (let i = 0; i < w; i++) { out[o + i] = acc[i]! * n; acc[i]! += tmp[add + i]! - tmp[sub + i]!; }
  }
  return out;
}

/** Many simulated laps, each laying two wheel tracks around the racing line. */
function* layRubber(ctx: Ctx, st: Stretch, sp: Span, rand: () => number, out: Uint8Array, ww: number, wh: number) {
  const pi = ctx.paths[sp.path]!, tx = (2 * st.half) / ww, ty = st.total / wh;
  const j0 = Math.floor(sp.t0 / ty), j1 = Math.min(wh, Math.ceil((sp.t0 + sp.len) / ty)), rows = j1 - j0, acc = new Float32Array(ww * rows);
  // On a loop every wave closes on itself.
  const fit = (f: number) => (sp.loop ? (Math.max(1, Math.round((f * sp.len) / (2 * Math.PI))) * 2 * Math.PI) / sp.len : f);
  const laps = Array.from({ length: 36 }, () => ({ off: (rand() + rand() + rand() - 1.5) * 1.8, f: fit(0.02 + rand() * 0.05), ph: rand() * 6.3, amp: 0.1 + rand() * 0.35, k: 0.5 + rand(), f2: fit(0.03 + rand() * 0.08), ph2: rand() * 6.3 }));
  const sig = 0.19 / tx, K = Math.ceil(sig * 2.4);
  for (let j = 0; j < rows; j++) {
    const t = clamp((j0 + j + 0.5) * ty - sp.t0, 0, sp.len), s = sp.s0 + t, i = ctx.idx(pi, s), n = pi.p.samples.length, i2 = pi.p.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    if (st.whole && !covered(st, pi, i)) continue;
    const f = clamp((ctx.wrap(pi, s) - pi.p.samples[i]!.s) / pi.p.spacing, 0, 1);
    const line = lerp(pi.line[i]!, pi.line[i2]!, f), load = lerp(pi.rubber[i]!, pi.rubber[i2]!, f);
    // Lines converge where the load is high.
    const spread = 1.3 - load * 0.7;
    for (const l of laps) {
      const c = line + l.off * spread + Math.sin(t * l.f + l.ph) * l.amp;
      const amt = l.k * (0.35 + load) * (0.55 + 0.45 * Math.sin(t * l.f2 + l.ph2));
      for (let sd = -0.65; sd < 1; sd += 1.3) {
        const m = (c + sd + st.half) / tx, c0 = Math.round(m);
        for (let x = Math.max(0, c0 - K); x <= Math.min(ww - 1, c0 + K); x++) acc[j * ww + x]! += amt * Math.exp(-(((x + 0.5 - m) / sig) ** 2));
      }
    }
    if (j % 400 === 399) yield;
  }
  // Outside the circuit, wheel tracks spread into one soft worn band.
  const soft = st.local ? boxBlur(boxBlur(acc, ww, rows, 3, sp.loop), ww, rows, 2, sp.loop) : boxBlur(acc, ww, rows, 1, sp.loop);
  for (let k = 0; k < acc.length; k++) out[j0 * ww + k] = Math.round(255 * (1 - Math.exp(-Math.max(0, soft[k]!) * 0.45)));
}

function placeWear(ctx: Ctx, st: Span, rand: () => number, whole: Stretch): WearDecal[] {
  const pi = ctx.paths[st.path]!, out: WearDecal[] = [], R = (a: number, b: number) => a + (b - a) * rand(), pick = (n: number) => Math.floor(rand() * n);
  const at = (t: number) => { const i = ctx.idx(pi, st.s0 + t); return { q: pi.p.samples[i]!, i, line: pi.line[i]!, load: pi.rubber[i]! }; };
  const slope = (t: number) => Math.atan2(at(t + 4).line - at(t - 4).line, 8);
  const calm = !!whole.local;
  const add = (cell: number, x: number, y: number, hw: number, hl: number, rot: number, k: number) => {
    if (y < hl || y > st.len - hl) return;
    const a = at(y);
    if (!covered(whole, pi, a.i) || !covered(whole, pi, at(y - hl).i) || !covered(whole, pi, at(y + hl).i)) return;
    if (whole.local && cell >= WEAR.crack && cell <= WEAR.broken) {
      // Cracks, sealant and repairs belong on tarmac only.
      const sty = pi.styles[a.i]!;
      if (sty.theme.id === 'garden' || !(TARMAC.has(sty.surface) || sty.surface === 'markings')) return;
    }
    const lim = a.q.halfWidth - hw - 0.7;
    if (lim < 0) return;
    out.push({ x: clamp(x, -lim, lim), y, hw, hl, rot, cell, k: calm ? k * 0.6 : k * (cell >= WEAR.crack && cell <= WEAR.broken ? 0.7 : 0.8) });
  };
  // Launch rubber and oil at every grid slot.
  if (st.path === 0) for (const g of ctx.track.grid ?? []) {
    let best = Infinity, bs = 0, bd = 0;
    ctx.near(g.x, g.z, 20, (q) => {
      if (q.path !== 0) return;
      const dx = g.x - q.pos.x, dz = g.z - q.pos.z, dd = dx * dx + dz * dz;
      if (dd < best) { best = dd; const c = Math.cos(q.heading), s = Math.sin(q.heading); bs = q.s + (-s * dx - c * dz); bd = -c * dx + s * dz; }
    });
    let t = bs - st.s0;
    if (pi.p.closed) t = ((t % pi.p.length) + pi.p.length) % pi.p.length;
    if (best >= 400 || t < 0 || t > st.len) continue;
    const hl = R(5, 9);
    add(WEAR.rubber + pick(3), bd, t + hl * 0.6, 1.15, hl, R(-0.03, 0.03), R(0.7, 1));
    add(rand() < 0.5 ? WEAR.oil + pick(2) : WEAR.drips, bd + R(-0.2, 0.2), t - 0.4, R(0.5, 0.8), R(0.7, 1.2), R(0, 6.3), R(0.6, 0.9));
  }
  // Repairs and sealed joints go first so that every stretch keeps some.
  // Repairs are cut square to the road.
  for (let t = R(8, 20); t < st.len; t += R(22, 42)) { const trench = rand() < 0.2 && !calm; add(WEAR.patch + (rand() < 0.75 ? 0 : 1), R(-6, 6), t, trench ? R(2.5, 4) : R(0.8, 2.2), trench ? 0.7 : R(1.5, 4.5), 0, R(0.6, 0.85)); }
  for (let t = R(5, 20); t < st.len; t += R(26, 50)) {
    const a = at(t), side = rand() < 0.5 ? 1 : -1, across = rand() < 0.3 && !calm;
    add((rand() < 0.7 ? WEAR.tar + pick(2) : WEAR.crack + pick(3)), side * R(1, a.q.halfWidth - 2), t, R(0.8, 1.3), R(2, 3.5), across ? Math.PI / 2 + R(-0.3, 0.3) : R(-0.25, 0.25), R(0.6, 0.85));
  }
  // Skids in braking zones and through corners.
  for (let t = 6; t < st.len; t += calm ? R(9, 18) : R(3, 7)) {
    const a = at(t);
    if (rand() > a.load * 1.1 + 0.1) continue;
    if (calm) {
      // Short marks laid along the road, so they follow the corner.
      const hl = R(3, 5);
      add(WEAR.rubber + pick(3), a.line + R(-1.5, 1.5), t, 1.15, hl, clamp(slope(t), -0.05, 0.05), R(0.5, 0.9));
      continue;
    }
    const hl = R(4, 10);
    add(WEAR.rubber + pick(3), a.line + R(-3, 3), t, 1.15, hl, slope(t) + R(-0.06, 0.06), R(0.45, 0.95));
  }
  for (let t = R(5, 15); t < st.len; t += R(12, 26)) {
    const a = at(t), r = R(0.5, 1.3);
    add(rand() < 0.6 ? WEAR.oil + pick(2) : WEAR.drips, a.line + R(-4, 4), t, r, r * R(1, 2), R(-0.5, 0.5), R(0.5, 0.9));
  }
  for (let t = R(10, 30); t < st.len; t += R(30, 60)) {
    const a = at(t), side = rand() < 0.5 ? 1 : -1;
    add(WEAR.broken, side * (a.q.halfWidth - 1.4), t, R(0.5, 0.8), R(0.7, 1.3), R(0, 6.3), 0.7);
  }
  for (let t = R(8, 20); t < st.len; t += R(15, 30)) {
    const a = at(t);
    if (calm) continue;
    add(WEAR.scuff, a.line + R(-5, 5), t, R(1.5, 3), R(0.8, 1.4), Math.PI / 2 + R(-0.3, 0.3), R(0.4, 0.7));
  }
  return out;
}
