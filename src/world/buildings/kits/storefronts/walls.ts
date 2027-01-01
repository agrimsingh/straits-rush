// Breaks up blind ground-floor walls downtown and beside the race routes. Only stretches the host kit left plain are dressed,
// so host windows, doors and relief stay as they are.
import { FACADE_FLOATS, matId } from '../../core/facade';
import { Rng, clamp, mixHex, pointInPoly, rgbToHex, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { isSetBack } from '../../core/shapes';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, K_FACADE, K_PLAIN, at, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import { MATERIALS, PATTERNS } from '../../core/types';
import type { Edge, Hex, Material, Part } from '../../core/types';
import { estimateAspect } from '../../text/measure';
import { nearestRoute } from './budget';
import { inventTrade } from './names';
import { emit, isHotel, lum } from './style';

const BLANK = PATTERNS.indexOf('blank'), BANDS = PATTERNS.indexOf('bands'), DARK = 8;
const CELL = 0.5;
/** Metres from a race route within which blind walls are dressed in every district. */
const REACH = 80;
const SKIP = new Set<Material>(['louvre', 'shutter', 'glass', 'foliage', 'water', 'fabric', 'rubber', 'solar']);
const SKIP_IDS = new Set([...SKIP].map(matId));

interface Wall { part: Part; e: Edge; f: Frame; H: number; n: number; wall: Float32Array; top: Float32Array; busy: Uint8Array; col: Hex | null; mat: Material; area: number; /** metres to the nearest route */ rd: number }

const downtown = (ctx: BuildCtx) => /^(marina-bay|cbd|civic|gardens)$/.test(ctx.b.src.district);
const linear = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** Distance from an edge to the nearest race route. */
const routeGap = (e: Edge) => Math.min(...[0.1, 0.5, 0.9].map((t) => nearestRoute(e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t, REACH)[0]));

const isModern = (p: Part) => { const k = p.p.kit; return k === 'concrete' || k === 'mall' || k === 'condo' || k === 'glass' || (k === 'utility' && /^(site|shed)$/.test(p.p.style)); };

/** Whether this building's blind walls are in scope. */
export function dressesWalls(ctx: BuildCtx) {
  const b = ctx.b, lead = ctx.parts[0];
  if (!lead || ctx.hostFrom === undefined || b.src.area < 60 || /bridge|roof/.test(b.src.type) || ctx.plan.walkable) return false;
  if (isModern(lead) && downtown(ctx)) return true;
  return ctx.parts.some((p) => p.onGround && (isModern(p) || p.p.kit === 'shophouse') && p.edges.some((e) => e.len >= 5 && routeGap(e) < REACH));
}

/**
 * Shophouse side walls sometimes run a degree or two off their footprint edge, or stay on it where the plan
 * sets the front back. Returns a frame laid along the longest such wall, or null.
 */
function alignTo(ctx: BuildCtx, f: Frame, len: number, always: boolean): Frame | null {
  const { pos, kind, idx } = ctx.g.peek(), ox = f.x - ctx.g.ox, oz = f.z - ctx.g.oz;
  let best = 4, hit: Frame | null = null;
  for (let i = ctx.hostFrom!; i < ctx.g.indexCount; i += 3) {
    const A = idx[i] * 3, B = idx[i + 1] * 3, C = idx[i + 2] * 3;
    if (kind[idx[i] * 4] !== K_PLAIN || Math.min(pos[A + 1], pos[B + 1], pos[C + 1]) > f.y + 1.2 || Math.max(pos[A + 1], pos[B + 1], pos[C + 1]) < f.y + 2.4) continue;
    const ax = pos[A] - ox, az = pos[A + 2] - oz;
    if (Math.abs(ax * f.nx + az * f.nz) > 2) continue;
    const P = [A, B, C].map((q) => { const x = pos[q] - ox, z = pos[q + 2] - oz; return [x * f.tx + z * f.tz, x * f.nx + z * f.nz]; }).sort((p, q) => p[0] - q[0]);
    const [s0, d0] = P[0], [s1, d1] = P[2], span = s1 - s0, skew = (d1 - d0) / (span || 1);
    if (span <= best || s0 < -4 || s1 > len + 4 || s1 < len * 0.3 || s0 > len * 0.7 || Math.max(Math.abs(d0), Math.abs(d1)) > 2 || Math.abs(skew) > 0.12) continue;
    // the third corner must lie on the same vertical plane
    if (Math.abs(P[1][1] - d0 - skew * (P[1][0] - s0)) > 0.02) continue;
    best = span;
    if (Math.abs(d1 - d0) < 0.04 && Math.abs(d0) < 0.25) { hit = always ? f : null; continue; }
    const l = Math.hypot(1, skew), tx = (f.tx + f.nx * skew) / l, tz = (f.tz + f.nz * skew) / l, d = d0 - skew * s0;
    hit = { x: f.x + f.nx * d, y: f.y, z: f.z + f.nz * d, tx, tz, nx: -tz, nz: tx, len: len * l };
  }
  return hit;
}

function survey(ctx: BuildCtx): Wall[] {
  const g = ctx.g, b = ctx.b, { pos, kind, tint, idx, cut, slot, fac } = g.peek();
  const from = ctx.hostFrom!, end = g.indexCount;
  if (end <= from) return [];
  const walls: Wall[] = [], city = downtown(ctx) && isModern(ctx.parts[0]);
  for (const part of ctx.parts) {
    if (!part.onGround || part.top < 2.6 || part.area < 50 || part.p.x?.wallDress === 0) continue;
    if (!isModern(part) && part.p.kit !== 'shophouse') continue;
    const site = part.p.kit === 'utility' && part.p.style === 'site';
    const H = site ? clamp(Number(part.p.x?.hoard ?? 3), 2, 12) : clamp(Math.min(ctx.plan.height, part.top - 0.3), 2.6, 6);
    for (const e of part.edges) {
      if (e.len < 5 || e.ctx.abut > 1 || e.hole) continue;
      const rd = routeGap(e), roadside = rd < REACH;
      if (!roadside) {
        if (!city || part.p.kit === 'shophouse' || e.len < (site ? 12 : 6) || e.ctx.road > 90 || (e.ctx.roadClass === 0 && e.rank < 0.4)) continue;
        if (ctx.lod && (e.len < 12 || e.rank < 0.3)) continue;
      } else if (ctx.lod && e.len < 10) continue;
      const mx = (e.a[0] + e.b[0]) / 2 + e.n[0] * 1.5, mz = (e.a[1] + e.b[1]) / 2 + e.n[1] * 1.5;
      if (b.parts.some((q) => q.index !== part.index && q.onGround && q.top > 2 && pointInPoly(mx, mz, q.poly, q.holes))) continue;
      let f = frameOf(e, b.groundY);
      const back = isSetBack(ctx, e);
      const own = roadside && part.p.kit === 'shophouse' && !ctx.frontages.some((q) => q.part === part.index && q.edge === e.i) ? alignTo(ctx, f, e.len, back) : null;
      if (own) f = own;
      else if (back) { f.x -= e.n[0] * ctx.plan.recess; f.z -= e.n[1] * ctx.plan.recess; }
      const n = Math.ceil(e.len / CELL);
      const w: Wall = { part, e, f, H, n, wall: new Float32Array(n).fill(-9), top: new Float32Array(n), busy: new Uint8Array(n), col: null, mat: 'concrete', area: 0, rd };
      for (const q of ctx.frontages) if (q.part === part.index && q.edge === e.i) w.busy.fill(1, Math.max(0, Math.floor((q.s + q.opening.from - 1) / CELL)), Math.min(n, Math.ceil((q.s + q.opening.to + 1) / CELL)));
      walls.push(w);
    }
  }
  if (!walls.length) return walls;
  // walls beside a route come first, nearest first
  const order = (w: Wall) => (w.rd < REACH ? 1000 - w.rd : w.e.rank * w.e.len);
  walls.sort((p, q) => order(q) - order(p));
  walls.length = Math.min(walls.length, walls[0].rd < REACH ? (ctx.lod ? 24 : 48) : ctx.lod ? 10 : 20);
  const G = 10, grid = new Map<number, number[]>(), key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
  const loc = walls.map((w) => ({ x: w.f.x - g.ox, z: w.f.z - g.oz }));
  walls.forEach((w, i) => {
    const { x, z } = loc[i], x1 = x + w.f.tx * w.e.len, z1 = z + w.f.tz * w.e.len;
    for (let a = Math.floor((Math.min(x, x1) - 2) / G); a <= Math.floor((Math.max(x, x1) + 2) / G); a++) for (let c = Math.floor((Math.min(z, z1) - 2) / G); c <= Math.floor((Math.max(z, z1) + 2) / G); c++) {
      const q = key(a, c), l = grid.get(q); if (l) l.push(i); else grid.set(q, [i]);
    }
  });
  const seen = new Int32Array(walls.length).fill(-1), y0 = b.groundY + 0.7, y1 = b.groundY + 12;
  // Beside a route, geometry lying wholly behind a solid outer wall (room linings, inner faces) is hidden by it.
  const behind: [Wall, number, number][] = [];
  const visit = (ia: number, ib: number, ic: number, stamp: number) => {
    const A = ia * 3, B = ib * 3, C = ic * 3;
    const hi = Math.max(pos[A + 1], pos[B + 1], pos[C + 1]), lo = Math.min(pos[A + 1], pos[B + 1], pos[C + 1]);
    if (hi < y0 || lo > y1 || ia === ib) return;
    const xa = Math.min(pos[A], pos[B], pos[C]), xb = Math.max(pos[A], pos[B], pos[C]), za = Math.min(pos[A + 2], pos[B + 2], pos[C + 2]), zb = Math.max(pos[A + 2], pos[B + 2], pos[C + 2]);
    const i0 = Math.floor(xa / G), i1 = Math.min(i0 + 80, Math.floor(xb / G)), j0 = Math.floor(za / G), j1 = Math.min(j0 + 80, Math.floor(zb / G));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const cell = grid.get(key(i, j)); if (!cell) continue;
      for (const m of cell) {
        if (seen[m] === stamp) continue; seen[m] = stamp;
        const w = walls[m], f = w.f, o = loc[m], L = lo - b.groundY, T = hi - b.groundY;
        if (L > w.H - 0.4) continue;
        const ax = pos[A] - o.x, az = pos[A + 2] - o.z, bx = pos[B] - o.x, bz = pos[B + 2] - o.z, cx = pos[C] - o.x, cz = pos[C + 2] - o.z;
        const da = ax * f.nx + az * f.nz, db = bx * f.nx + bz * f.nz, dc = cx * f.nx + cz * f.nz;
        const d0 = Math.min(da, db, dc), d1 = Math.max(da, db, dc);
        if (d1 < -0.4 || d0 > 1.5) continue;
        const sa = ax * f.tx + az * f.tz, sb = bx * f.tx + bz * f.tz, sc = cx * f.tx + cz * f.tz;
        const s0 = Math.min(sa, sb, sc), s1 = Math.max(sa, sb, sc);
        if (s1 < 0.1 || s0 > w.e.len - 0.1) continue;
        const c0 = clamp(Math.floor(s0 / CELL + 0.1), 0, w.n), c1 = clamp(Math.ceil(s1 / CELL - 0.1), 0, w.n);
        if (w.rd < REACH && (w.part.p.kit === 'shophouse' || w.part.p.kit === 'utility') && (d1 < -0.08 || (d0 < -0.15 && d1 < 0.03))) { behind.push([w, c0, c1]); continue; }
        const k = kind[ia * 4], flat = d1 - d0 < 0.04 && Math.abs(d1) < 0.3;
        let plain = false, col: Hex | null = null, mat: Material = 'concrete';
        // graphics the host printed on a hoarding stay clear
        if (flat && T - L > 1.8 && s1 - s0 > 2 && !(w.rd < REACH && w.part.p.kit === 'utility' && d1 > 0.02)) {
          if (k === K_PLAIN && !SKIP_IDS.has(kind[ia * 4 + 1])) { plain = true; mat = MATERIALS[kind[ia * 4 + 1]] ?? 'concrete'; if ((s1 - s0) * (T - L) > w.area) col = rgbToHex(tint[ia * 4], tint[ia * 4 + 1], tint[ia * 4 + 2]); }
          else if (k === K_FACADE) {
            const q = slot[ia] * FACADE_FLOATS, pat = Math.round(fac[q + 11]);
            if (pat === BLANK || (pat === BANDS && Math.round(fac[q + 33]) === DARK)) { plain = true; mat = MATERIALS[Math.round(fac[q + 15])] ?? 'concrete'; if ((s1 - s0) * (T - L) > w.area) col = rgbToHex(linear(fac[q + 8]), linear(fac[q + 9]), linear(fac[q + 10])); }
          }
        }
        if (plain) {
          for (let c = c0; c < c1; c++) { if (d1 > w.wall[c]) w.wall[c] = d1; if (T > w.top[c]) w.top[c] = T; }
          if (col) { w.area = (s1 - s0) * (T - L); w.col = col; w.mat = mat; }
          continue;
        }
        // thin full-width bands (plinths, string courses, stripes) don't block dressing
        if (flat && k === K_PLAIN && d1 < 0.12 && T - L < 1.3 && s1 - s0 > w.e.len * 0.8) { for (let c = c0; c < c1; c++) if (w.wall[c] > -1 && d1 > w.wall[c]) w.wall[c] = d1; continue; }
        if (T < 0.9 || (L > w.H - 1.2 && s1 - s0 > w.e.len * 0.8)) continue;
        w.busy.fill(1, Math.max(0, c0 - 1), Math.min(w.n, Math.max(c1, c0 + 1) + 1));
      }
    }
  };
  for (let i = from; i < end; i += 3) visit(idx[i], idx[i + 1], idx[i + 2], i);
  const v0 = idx[from];
  for (let i = 0; i < cut.length; i += 3) if (cut[i] >= v0) visit(cut[i], cut[i + 1], cut[i + 2], -i - 10);
  for (const [w, c0, c1] of behind) for (let c = Math.max(0, c0 - 1); c < Math.min(w.n, Math.max(c1, c0 + 1) + 1); c++) if (w.wall[c] < -1) w.busy[c] = 1;
  return walls;
}

/** Free stretches [s0, s1, depth, height] of one wall. */
function runs(w: Wall) {
  const out: [number, number, number, number][] = [], least = w.rd < REACH && w.part.p.kit === 'utility' ? 3 : 5;
  let s = -1, d = -9, top = 1e9;
  for (let c = 0; c <= w.n; c++) {
    const ok = c < w.n && !w.busy[c] && w.wall[c] > -1 && w.top[c] > Math.min(2.6, w.H) - 0.2;
    if (ok) { if (s < 0) { s = c; d = -9; top = 1e9; } d = Math.max(d, w.wall[c]); top = Math.min(top, w.top[c]); }
    else if (s >= 0) { if ((c - s) * CELL >= least) out.push([s * CELL + 0.4, Math.min(w.e.len, c * CELL) - 0.4, d, Math.min(top, w.H)]); s = -1; }
  }
  return out;
}

export function dressWalls(ctx: BuildCtx) {
  if (!dressesWalls(ctx)) return;
  const walls = survey(ctx); if (!walls.length) return;
  const { g, b } = ctx, near = ctx.lod === 0, t0 = g.triCount, cap = (walls[0].rd < REACH ? (near ? 3200 : 400) : near ? 1400 : 160) * clamp(ctx.detail, 0.5, 1);
  const p0 = walls[0].part.p, hotel = isHotel(ctx, walls[0].part);
  const br = new Rng(b.seed ^ 0x5bd1), taken = new Set<string>();
  const pitch = br.range(5, 7.5);
  let signs = near && ctx.detail > 0.6 ? 4 : 0;
  const commercial = p0.kit === 'mall' || p0.base === 'shops' || p0.base === 'arcade';
  const civic = /institutional|carpark/.test(p0.style);
  let glass = -1, glass2 = -1;
  const slots = () => {
    if (glass >= 0) return;
    const base = { lit: 1, blinds: 0, split: [1, 1] as [number, number], frameW: near ? 1.6 : 2.4, frame: '#2c2e30', glowMode: 'none' as const, glass: '#4e5658', reflect: 1 };
    glass = ctx.spec(p0, { ...base, interior: commercial && !hotel ? 'shop' : 'lobby', warm: hotel ? 0.9 : 0.7, depth: hotel ? 10 : 6, emit: 0.7 });
    glass2 = ctx.spec(p0, { ...base, interior: commercial && !hotel ? 'food' : 'lobby', warm: 0.45, depth: 8, emit: 0.55 });
  };
  for (const w of walls) {
    const roadside = w.rd < REACH;
    if (g.triCount - t0 > cap && !roadside) break;
    const { f, e, part } = w, p = part.p, col = w.col ?? p.wall;
    const site = p.kit === 'utility' && p.style === 'site', service = p.kit === 'utility' || p.base === 'blank' || /carpark/.test(p.style);
    const r = new Rng(b.seed + part.index * 977 + e.i * 31);
    for (const [s0, s1, d, H] of runs(w)) {
      const spent = g.triCount - t0 > cap;
      if (spent && !roadside) break;
      if (site) { hoarding(ctx, w, s0, s1, d, H, r, roadside, spent); continue; }
      if (p.kit === 'shophouse') { gable(ctx, w, s0, s1, d, H, r, spent); continue; }
      if (spent) { panels(ctx, f, s0, s1, d, H, col); continue; }
      const len = s1 - s0, n = Math.max(1, Math.round(len / (near ? pitch : pitch * 1.6))), bw = len / n;
      const pier = clamp(bw * 0.1, 0.4, 0.75), z = d + 0.03, top = H - 0.35, dep = clamp(e.ctx.road - 0.5, 0.3, 0.55);
      const trim = lum(col) > 0.5 ? shadeHex(col, 0.82) : mixHex(col, '#8a867e', 0.25);
      // jointless finishes, so the wall's panel grid doesn't run across frames
      const mat: Material = w.mat === 'glass' || w.mat === 'metal' ? 'paint' : w.mat === 'brick' || w.mat === 'timber' ? w.mat : 'plaster';
      // rhythm of piers and a plinth
      if (near) {
        g.surf({ mat, color: trim });
        for (let i = 0; i <= n; i++) { const x = clamp(s0 + i * bw, s0 + pier / 2, s1 - pier / 2); g.box(f, x - pier / 2, -0.5, d, x + pier / 2, top, d + dep, F_FRONT | F_LEFT | F_RIGHT, 0.55); }
        g.box(f, s0, top - 0.3, d, s1, top, d + dep + 0.05, F_FRONT | F_BOTTOM | F_LEFT | F_RIGHT, 0.7);
        g.surf('paint', '#5e5c58'); g.rect(f, s0, -0.5, s1, 0.45, z);
      }
      const mode = r.int(0, 2), doorAt = (mode + e.i) % n;
      for (let i = 0; i < n; i++) {
        const a = s0 + i * bw + pier / 2 + 0.25, c = s0 + (i + 1) * bw - pier / 2 - 0.25, m = (a + c) / 2;
        if (c - a < 1.5) { if (roadside && c - a > 0.5 && top > 2) { g.surf({ mat: 'louvre', color: mixHex(col, '#3c3e40', 0.55), ao: 0.85 }); g.rect(f, a, 0.8, c, top - 0.6, z + 0.01); } continue; }
        if (i === doorAt && top > 2.9) { doorway(ctx, f, m, d, dep, trim, mat, !service && (commercial || hotel || p.kit === 'glass') ? (slots(), glass) : -1); continue; }
        const glazed = !service && (commercial ? (i + mode) % 4 !== 3 : hotel || p.kit === 'glass' ? i % 2 === 0 : e.rank > 0.5 && (i + mode) % 3 === 0);
        if (glazed) {
          slots();
          const y1 = Math.min(top - (near ? 1.0 : 0.6), 3.6);
          g.pane(f, (i >> 1) % 2 ? glass2 : glass, a, 0.45, c, y1, z + 0.02, { bars: true, seed: (e.i * 13 + (i >> 1) * 29) % 251 });
          if (near) {
            g.surf('metal', '#34363a'); g.box(f, a - 0.08, y1, d, c + 0.08, y1 + 0.12, d + 0.25, F_FRONT | F_BOTTOM);
            for (const x of [a - 0.08, c]) g.box(f, x, 0.45, d, x + 0.08, y1, d + 0.2, F_FRONT | (x < a ? F_RIGHT : F_LEFT));
            if (commercial && !hotel && signs > 0 && i % 3 === 1 && top - y1 > 0.8) {
              signs--;
              const t = inventTrade('mall', r, false, taken); taken.add(t.copy.main);
              const h = Math.min(0.5, top - 0.3 - y1 - 0.25), tw = Math.min(c - a, estimateAspect(t.copy.main, t.copy.sub, t.copy.face) * 1.04 * (t.copy.sub ? 1.08 : 1.02) * h);
              const th = tw / (estimateAspect(t.copy.main, t.copy.sub, t.copy.face) * 1.04 * (t.copy.sub ? 1.08 : 1.02)), y = y1 + 0.2;
              g.surf('paint', '#2c2e30'); g.rect(f, m - tw / 2 - 0.25, y - 0.08, m + tw / 2 + 0.25, y + th + 0.08, z + 0.02);
              g.sign(f, m - tw / 2, y, m + tw / 2, y + th, z + 0.04, { text: t.copy.main, sub: t.copy.sub, face: t.copy.face, fg: '#d8d2c4', glow: emit('#d8d2c4', 0.4), cutout: true });
            }
          }
        } else if ((i + mode) % 2 === 0 || service) {
          // ventilation panel
          const y1 = top - 0.7, y0 = roadside ? Math.min(service ? 1.0 : Math.max(1.2, top - 2.4), Math.max(0.6, y1 - 0.8)) : service ? 1.0 : Math.max(1.2, top - 2.4);
          if (y1 - y0 < 0.6) continue;
          const ins = (c - a) * 0.12;
          g.surf({ mat: 'louvre', color: mixHex(col, '#3c3e40', 0.55), ao: 0.85 }); g.rect(f, a + ins, y0, c - ins, y1, z + 0.01);
          if (near) {
            g.surf({ mat, color: trim }); g.box(f, a + ins - 0.1, y1, d, c - ins + 0.1, y1 + 0.1, d + 0.12, F_FRONT | F_BOTTOM);
            if (roadside) {
              g.box(f, a + ins - 0.1, y0 - 0.1, d, c - ins + 0.1, y0, d + 0.12, F_FRONT | F_TOP);
              g.box(f, a + ins - 0.1, y0, d, a + ins, y1, d + 0.12, F_FRONT | F_RIGHT); g.box(f, c - ins, y0, d, c - ins + 0.1, y1, d + 0.12, F_FRONT | F_LEFT);
            }
          }
        } else if (near) {
          // recessed-looking panel with joints, or a planted screen
          if (mode === 1 && !civic) {
            g.surf('plaster', '#6a665f'); g.box(f, a + 0.2, -0.3, d, c - 0.2, 0.6, d + 0.6, F_FRONT | F_LEFT | F_RIGHT | F_TOP);
            g.surf('foliage', '#3e542c');
            for (let x = a + 0.7; x < c - 0.5; x += 1.1) { const q = at(f, x, 0.85, d + 0.32); g.blob(q[0], q[1], q[2], 0.6, 0.38, 0.32, 5, 0.3, x); }
            g.surf('timber', '#6e5440'); for (let x = a + 0.2; x < c - 0.1; x += 0.6) g.rect(f, x, 1.1, x + 0.3, top - 0.5, z + 0.01);
          } else {
            g.surf({ mat: 'plaster', color: shadeHex(col, 0.88), ao: 0.9 }); g.rect(f, a + 0.2, 0.8, c - 0.2, top - 0.7, z + 0.01);
            g.surf({ mat, color: shadeHex(col, 0.6) });
            for (let y = 1.8; y < top - 1; y += 1.2) g.rect(f, a + 0.2, y, c - 0.2, y + 0.05, z + 0.02);
            if (roadside) for (let x = a + 1.4; x < c - 0.8; x += 1.4) g.rect(f, x, 0.8, x + 0.05, top - 0.7, z + 0.02);
          }
        } else if (roadside) { g.surf({ mat: 'plaster', color: shadeHex(col, 0.8) }); g.rect(f, a + 0.2, 0.8, c - 0.2, top - 0.5, z + 0.05); }
        if (near && !service && i % 2 === 0) { g.light('#ffd2a0', 1.1); const x = clamp(s0 + i * bw, s0 + pier / 2, s1 - pier / 2); g.rect(f, x - 0.08, 2.3, x + 0.08, 2.6, d + dep + 0.01); }
      }
    }
  }
}

/** A double door in a deep surround under a small hood. `glass` < 0 makes it a steel service door. */
function doorway(ctx: BuildCtx, f: Frame, m: number, d: number, dep: number, trim: Hex, mat: Material, glass: number) {
  const g = ctx.g, hw = glass >= 0 ? 1.1 : 0.9, y = 2.4;
  if (glass >= 0) g.pane(f, glass, m - hw, 0.05, m + hw, y, d + 0.05, { bars: true, seed: Math.abs(m * 7) % 251 });
  else { g.surf('paint', '#59605f'); g.rect(f, m - hw, 0, m + hw, y, d + 0.05); }
  if (ctx.lod) return;
  g.surf('metal', '#2c2e30');
  g.rect(f, m - 0.04, 0, m + 0.04, y, d + 0.07); g.rect(f, m - hw, 0, m + hw, 0.25, d + 0.07);
  g.surf('metal', '#b0b0aa'); for (const o of [-0.16, 0.16]) g.rect(f, m + o - 0.02, 0.9, m + o + 0.02, 1.3, d + 0.09);
  g.surf({ mat, color: trim });
  g.box(f, m - hw - 0.2, -0.3, d, m - hw, y, d + dep * 0.8, F_FRONT | F_LEFT | F_RIGHT, 0.55);
  g.box(f, m + hw, -0.3, d, m + hw + 0.2, y, d + dep * 0.8, F_FRONT | F_LEFT | F_RIGHT, 0.55);
  g.surf('metal', '#3a3c3e'); g.box(f, m - hw - 0.4, y, d, m + hw + 0.4, y + 0.18, d + dep + 0.5, F_FRONT | F_BOTTOM | F_TOP | F_LEFT | F_RIGHT);
  g.light('#ffd8a8', 1.2); g.box(f, m - 0.5, y - 0.01, d + 0.4, m + 0.5, y, d + 0.55, F_BOTTOM);
}

/** Panel posts, printed hoarding graphics and a planted foot on long site hoardings. */
function hoarding(ctx: BuildCtx, w: Wall, s0: number, s1: number, d: number, H: number, r: Rng, roadside = false, spent = false) {
  const g = ctx.g, f = w.f, near = ctx.lod === 0 && !spent, p = w.part.p, col = w.col ?? p.trim;
  const len = s1 - s0, n = Math.max(1, Math.round(len / (near ? 6 : 12))), bw = len / n;
  const ink = mixHex(p.accent, '#4a5a66', 0.55), alt = mixHex(col, '#c8c4b8', 0.35), green = '#4e6450';
  g.surf('concrete', '#6e6c66'); g.rect(f, s0, -0.5, s1, 0.4, d + 0.04);
  const y0 = 0.7, y1 = Math.min(H - 0.7, 4.2);
  if (y1 - y0 < 1) return;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * bw, c = a + bw, k = (i + w.e.i) % 4;
    if (near) { g.surf('metal', '#5a5e62'); g.box(f, a - 0.06, 0, d, a + 0.06, H, d + 0.1, F_FRONT | F_LEFT | F_RIGHT); }
    if (k === 3 && !roadside) continue;
    const tone = k === 0 ? ink : k === 1 ? alt : k === 3 ? shadeHex(col, 0.82) : green;
    g.surf({ mat: 'paint', color: tone, glow: emit(tone, 0.04) }); g.rect(f, a + 0.2, y0, c - 0.2, y1, d + 0.05);
    if (near && k !== 1 && k !== 3) {
      // printed skyline motif
      g.surf({ mat: 'paint', color: mixHex(tone, '#d0ccc0', 0.4), glow: 0.08 });
      for (let x = a + 0.5; x < c - 1; x += 1.1) g.rect(f, x, y0, x + 0.8, y0 + (y1 - y0) * r.range(0.25, 0.75), d + 0.06);
    }
    if (near && k === 0) { g.light('#ffe0b8', 1.2); g.box(f, (a + c) / 2 - 0.3, y1 + 0.05, d, (a + c) / 2 + 0.3, y1 + 0.15, d + 0.3, F_FRONT | F_BOTTOM); }
  }
}

/** Cheapest dressing for walls left once a building's allowance is spent: a plinth and alternating panels. */
function panels(ctx: BuildCtx, f: Frame, s0: number, s1: number, d: number, H: number, col: Hex) {
  const g = ctx.g, n = Math.max(1, Math.round((s1 - s0) / 6)), w = (s1 - s0) / n, z = d + (ctx.lod ? 0.08 : 0.04);
  g.surf('paint', '#5e5c58'); g.rect(f, s0, -0.5, s1, 0.45, z);
  for (let i = 0; i < n; i++) {
    if (i % 2) g.surf({ mat: 'louvre', color: mixHex(col, '#3c3e40', 0.5), ao: 0.85 }); else g.surf('plaster', shadeHex(col, 0.82));
    g.rect(f, s0 + i * w + 0.5, 0.8, s0 + (i + 1) * w - 0.5, H - 0.6, z);
  }
}

/**
 * Exposed side wall of a shophouse. These are plain plaster in life, so they get what such walls carry:
 * a plinth, a string course, downpipes, meter boxes, vents and lamps, and now and then a painted mural.
 */
function gable(ctx: BuildCtx, w: Wall, s0: number, s1: number, d: number, H: number, r: Rng, spent: boolean) {
  const g = ctx.g, f = w.f, near = ctx.lod === 0 && !spent, col = w.col ?? w.part.p.wall, len = s1 - s0, z = d + (near ? 0.03 : 0.08);
  const V = F_FRONT | F_LEFT | F_RIGHT, trim = lum(col) > 0.55 ? shadeHex(col, 0.8) : mixHex(col, '#d8d0c0', 0.4);
  const n = Math.max(1, Math.round(len / 6)), bw = len / n, top = H - 0.25, mural = len > 7 && r.chance(0.35) ? Math.floor(n / 2) : -1;
  g.surf({ mat: 'plaster', color: mixHex(col, '#4a4640', 0.45) });
  if (near) g.box(f, s0, -0.5, d, s1, 0.6, d + 0.06, F_FRONT | F_TOP); else g.rect(f, s0, -0.5, s1, 0.6, z);
  g.surf('plaster', trim);
  if (near) {
    g.box(f, s0, top - 0.15, d, s1, top, d + 0.15, F_FRONT | F_BOTTOM, 0.6);
    for (let i = 0; i <= n; i++) { const x = clamp(s0 + i * bw, s0 + 0.2, s1 - 0.2); g.box(f, x - 0.2, 0.6, d, x + 0.2, top - 0.15, d + 0.08, V, 0.6); }
  } else g.rect(f, s0, top - 0.25, s1, top, z);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * bw + 0.5, c = s0 + (i + 1) * bw - 0.5, m = (a + c) / 2, k = (i + w.e.i) % 3;
    if (c - a < 1.2) continue;
    if (i === mural) {
      const ground = r.pick(['#5e7a80', '#a8684e', '#7a8a64', '#8a7a94']), y0 = 0.9, y1 = top - 0.5, hw = Math.min((c - a) / 2, 2.6);
      g.surf({ mat: 'paint', color: mixHex(ground, col, 0.25) }); g.rect(f, m - hw, y0, m + hw, y1, z);
      g.surf('paint', mixHex(ground, '#e0c890', 0.6)); g.quad(at(f, m - hw, y0, z + 0.01), at(f, m + hw, y0, z + 0.01), at(f, m + hw, y0 + (y1 - y0) * 0.25, z + 0.01), at(f, m - hw, y0 + (y1 - y0) * 0.5, z + 0.01));
      if (near) {
        g.surf('paint', '#d8b060');
        const cx = m + hw * 0.4, cy = y0 + (y1 - y0) * 0.68, e = Math.min(0.45, (y1 - y0) * 0.2);
        g.quad(at(f, cx, cy - e, z + 0.02), at(f, cx + e, cy, z + 0.02), at(f, cx, cy + e, z + 0.02), at(f, cx - e, cy, z + 0.02));
        g.surf('paint', shadeHex(ground, 0.6));
        for (let j = 0; j < 3; j++) { const x = m - hw + 0.4 + j * hw * 0.4; g.rect(f, x, y0, x + hw * 0.28, y0 + (y1 - y0) * (0.45 + ((j * 7) % 3) * 0.15), z + 0.02); }
      }
      continue;
    }
    if (k === 0 && top > 2.8) {
      // side door under a small hood
      g.surf('timber', r.pick(['#4e5e54', '#6a4a38', '#56606a'])); g.rect(f, m - 0.55, 0, m + 0.55, 2.2, d + 0.07);
      if (near) {
        g.surf('plaster', trim); g.box(f, m - 0.7, 0, d, m - 0.55, 2.2, d + 0.14, V); g.box(f, m + 0.55, 0, d, m + 0.7, 2.2, d + 0.14, V);
        g.box(f, m - 0.85, 2.2, d, m + 0.85, 2.32, d + 0.4, V | F_BOTTOM | F_TOP, 0.6);
        g.light('#ffd8a8', 1.1); g.box(f, m - 0.2, 2.18, d + 0.15, m + 0.2, 2.2, d + 0.3, F_BOTTOM);
      }
    } else if (k === 1) {
      // louvred vent over a meter cabinet
      const y1 = top - 0.5, y0 = Math.max(1.9, y1 - 0.9), hw = Math.min(1.1, (c - a) / 2);
      if (y1 - y0 > 0.4) { g.surf({ mat: 'louvre', color: '#5a5c5a', ao: 0.85 }); g.rect(f, m - hw, y0, m + hw, y1, z); }
      g.surf('metal', '#8a8e8c');
      if (near) { g.box(f, m - 0.5, 0.8, d, m + 0.5, 1.7, d + 0.25, V | F_TOP | F_BOTTOM, 0.6); g.surf('metal', '#4a4c4c'); g.rect(f, m - 0.01, 0.85, m + 0.01, 1.65, d + 0.26); }
      else g.rect(f, m - 0.5, 0.8, m + 0.5, 1.7, z);
    } else {
      // recessed plaster panel with a downpipe beside it
      g.surf({ mat: 'plaster', color: shadeHex(col, 0.9), ao: 0.9 }); g.rect(f, a + 0.2, 0.9, c - 0.2, top - 0.45, z, undefined, 1, 0.8);
      if (near) {
        g.surf('metal', '#5a5650'); g.box(f, c - 0.1, 0, d + 0.05, c, top, d + 0.15, V);
        g.box(f, a, top - 0.4, d + 0.02, c, top - 0.36, d + 0.06, F_FRONT | F_BOTTOM);
        g.light('#ffd8a8', 1.1); g.box(f, m - 0.12, Math.min(2.6, top - 0.6), d, m + 0.12, Math.min(2.6, top - 0.6) + 0.2, d + 0.18, V | F_BOTTOM);
      }
    }
  }
}
