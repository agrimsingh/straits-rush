// Lays the kit along one stretch of route.
import type { Track } from '../../../../sim/track';
import { makeFrame } from '../../../../sim/track/surface';
import type { Item, Module } from './kit';
import type { Span, Variant } from './plan';

export type V3 = [number, number, number];

export interface Ground {
  /** Metres of open ground outside the edge. */
  room(s: number, side: number): number;
  /** Ground height relative to the road at `e` metres outside the edge. */
  dy(s: number, side: number, e: number): number;
  /** Distance from the edge to the nearest spectator standing here, or Infinity. */
  crowd(s: number, side: number): number;
  /** Whether a circle here is clear of trunks and fixtures. */
  free(x: number, z: number, r: number): boolean;
  /** Whether the route has a wall here. */
  walled(s: number, side: number): boolean;
}

/** Contact shadow strip: centre line points with half width and strength. */
export interface Shade { pts: V3[]; nrm: [number, number][]; hw: number; a: number; round?: boolean }
export interface Layout { items: (Item & { at: number })[]; shades: Shade[] }

export class Rng {
  constructor(private s: number) { this.s = (s * 2654435761) >>> 0 || 1; }
  next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.next(); }
  i(n: number) { return Math.floor(this.next() * n); }
  p(q: number) { return this.next() < q; }
  pick<T>(l: readonly T[]) { return l[this.i(l.length)]!; }
}

interface Style {
  red: number; white: number; alt: number; grey: number; nose: number;
  boards: string[]; banners: string[]; belts: string[]; flags: string[];
  chev: [string, string];
  /** Metres per repeating section of straight. */
  section: number;
  fence: boolean; gantry: boolean; masts: number; flagsEvery: number; raised: boolean;
}

const STYLES: Record<Variant, Style> = {
  event: {
    red: 0xa83a30, white: 0xc4c2bb, alt: 0x2f5288, grey: 0x9c9fa1, nose: 0xc86a2a,
    boards: ['b0', 'b1', 'b2', 'b5', 'b4', 'b9', 'b6', 'b10', 'b7', 'b14', 'b12', 'b13'],
    banners: ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'], belts: ['belt0', 'belt1', 'belt3', 'belt2'], flags: ['f0', 'f3', 'f1', 'f2'],
    chev: ['chevL', 'chevR'], section: 40, fence: true, gantry: true, masts: 36, flagsEvery: 16, raised: true,
  },
  club: {
    red: 0x9a463a, white: 0xbcbab3, alt: 0x3d5a4c, grey: 0x96999a, nose: 0xb87438,
    boards: ['b1', 'b8', 'b4', 'b10', 'b11', 'b15', 'b13', 'b3', 'b14'],
    banners: ['c1', 'c2', 'c5', 'c0'], belts: ['belt2', 'belt3', 'belt0'], flags: ['f1', 'f4', 'f0'],
    chev: ['chevL2', 'chevR2'], section: 32, fence: false, gantry: false, masts: 0, flagsEvery: 24, raised: false,
  },
};

type Kind = 'water' | 'low' | 'boards' | 'tyres' | 'belt' | 'blocks' | 'wrap' | 'rail' | 'banner';
const MOD: Record<Kind, string> = { water: 'water', low: 'waterlow', boards: 'board', tyres: 'tyres', belt: 'belt', blocks: 'block', wrap: 'blockad', rail: 'crowd', banner: 'crowdban' };
const SOLID: Record<Kind, boolean> = { water: true, low: true, boards: true, tyres: true, belt: true, blocks: true, wrap: true, rail: false, banner: true };

const F = makeFrame();
/** Distance from the centreline to the barrier line. */
export function edgeAt(t: Track, s: number, side: number) {
  const f = t.frameAt(0, s, F);
  return Math.max(f.hw, side > 0 ? f.L : f.R);
}

export function lay(t: Track, span: Span, v: Variant, mods: Record<string, Module>, G: Ground, banner: string, stands: [number, number, number, number][] = []): Layout {
  const st = STYLES[v], ev = v === 'event';
  const out: Layout = { items: [], shades: [] };
  const rng = new Rng(Math.round(span.s0) * 13 + (ev ? 1 : 7));
  const P = (s: number, d: number): V3 => { const p = t.pointAt(0, s, d); return [p.x, p.y, p.z]; };
  const O = (s: number, side: number, e: number): V3 => { const p = P(s, side * (edgeAt(t, s, side) + e)); p[1] += G.dy(s, side, e); return p; };
  const bends = t.data.corners.filter((c) => c.path === 0 && c.turnDeg > 40 && c.s1 > span.s0 - 30 && c.s0 < span.s1 + 120);
  const outside = (s: number, side: number, pad = 0) => bends.find((c) => c.dir === -side && s > c.s0 - pad && s < c.s1 + pad * 0.5);
  const inside = (s: number, side: number) => bends.some((c) => c.dir === side && s > c.s0 && s < c.s1);
  const put = (at: number, it: Item) => { out.items.push({ k: rng.r(0.93, 1.04), seed: rng.r(0.1, 9), ...it, at }); };

  /** Place a module spanning a..b at `e` metres out, facing the road. */
  const along = (m: string, a: number, b: number, side: number, e: number, o: Partial<Item> = {}, lift = 0) => {
    const p = O(a, side, e), q = O(b, side, e), c = P((a + b) / 2, 0);
    const dx = q[0] - p[0], dz = q[2] - p[2], L = Math.hypot(dx, dz);
    if (L < 0.3) return;
    const x = (p[0] + q[0]) / 2, z = (p[2] + q[2]) / 2;
    let fx = -dz / L, fz = dx / L;
    if (fx * (c[0] - x) + fz * (c[2] - z) < 0) { fx = -fx; fz = -fz; }
    // Local +x is (fz, -fx).
    const sgn = fz * dx - fx * dz > 0 ? 1 : -1;
    const len = mods[m]?.len || L;
    put((a + b) / 2, { m, x, y: (p[1] + q[1]) / 2 + lift, z, fx, fz, sx: L / len, tilt: (sgn * (q[1] - p[1])) / L, ...o });
  };
  /** Place a single object turned toward drivers `back` metres upstream; `turn` 0 faces the road, 1 faces upstream. */
  const facing = (m: string, s: number, side: number, e: number, back: number, turn = 1, o: Partial<Item> = {}) => {
    const p = O(s, side, e), c = P(s - back, 0), r = P(s, 0);
    let ax = c[0] - p[0], az = c[2] - p[2], bx = r[0] - p[0], bz = r[2] - p[2];
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    ax /= la; az /= la; bx /= lb; bz /= lb;
    put(s, { m, x: p[0], y: p[1], z: p[2], fx: bx + (ax - bx) * turn, fz: bz + (az - bz) * turn, ...o });
    return p;
  };
  const blob = (p: V3, r: number, a = 0.4) => out.shades.push({ pts: [[p[0] - r, p[1], p[2]], [p[0], p[1], p[2]], [p[0] + r, p[1], p[2]]], nrm: [[0, 1], [0, 1], [0, 1]], hw: r, a, round: true });

  // Ground claimed behind the barrier line: [s0, s1, side].
  const busy: [number, number, number][] = [];
  const isBusy = (s: number, side: number, pad = 0) => busy.some(([a, b, d]) => d === side && s > a - pad && s < b + pad);
  const clearAt = (s: number, side: number, e: number, r: number) => { if (G.room(s, side) < e + r) return false; const p = O(s, side, e); return G.free(p[0], p[2], r); };
  const inSpan = (s: number, pad = 2) => s > span.s0 + pad && s < span.s1 - pad;

  // ---- bleachers that carry seated spectators
  for (const [a, b, side, e] of stands) {
    if (!inSpan((a + b) / 2, 0)) continue;
    const p = P(a, side * (edgeAt(t, a, side) + e)), q = P(b, side * (edgeAt(t, b, side) + e)), c = P((a + b) / 2, 0);
    const dx = q[0] - p[0], dz = q[2] - p[2], L = Math.hypot(dx, dz), n = Math.max(1, Math.round(L / 4));
    let fx = -dz / L, fz = dx / L;
    if (fx * (c[0] - p[0]) + fz * (c[2] - p[2]) < 0) { fx = -fx; fz = -fz; }
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      put(a + (b - a) * u, { m: 'bleacher', x: p[0] + dx * u, y: p[1] + (q[1] - p[1]) * u, z: p[2] + dz * u, fx, fz, sx: L / n / 4, a: i % 2 ? 0x34507e : 0x3a5a8a, sign: st.boards[(i + Math.round(a)) % st.boards.length] });
    }
    busy.push([a - 1, b + 1, side]);
  }

  // ---- gantries
  if (st.gantry) for (const s of span.gantries ?? []) {
    const e = 1.6;
    if (!clearAt(s, 1, e, 0.7) || !clearAt(s, -1, e, 0.7)) continue;
    const l = O(s, 1, e), r = O(s, -1, e), c = P(s, 0), back = P(s - 5, 0);
    const fx = back[0] - c[0], fz = back[2] - c[2], fl = Math.hypot(fx, fz);
    const L = Math.hypot(l[0] - r[0], l[2] - r[2]), y = Math.max(l[1], r[1]);
    for (const p of [l, r]) { put(s, { m: 'trussleg', x: p[0], y: p[1], z: p[2], fx, fz, a: st.alt, sy: (y - p[1] + 7.6) / 7.6 }); blob(p, 1.1); }
    const n = Math.ceil(L / 4);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      put(s, { m: 'trussspan', x: l[0] + (r[0] - l[0]) * u, y: y + 7.35, z: l[2] + (r[2] - l[2]) * u, fx, fz, sx: L / n / 4 });
    }
    put(s, { m: 'gantryboard', x: (l[0] + r[0]) / 2 + (fx / fl) * 0.3, y: y + 5.6, z: (l[2] + r[2]) / 2 + (fz / fl) * 0.3, fx, fz, sign: banner });
    busy.push([s - 3, s + 3, 1], [s - 3, s + 3, -1]);
  }

  // ---- corner cues
  for (const c of bends) {
    const side = -c.dir, gap = span.lined ? 11 : c.turnDeg > 120 ? 17 : 14;
    // Amber boards on the lined streets; a bend just past the end of a stretch is announced before it.
    const chev = (span.lined ? STYLES.club.chev : st.chev)[c.dir > 0 ? 0 : 1];
    const lead = c.s0 + 9 > span.s1 - 3 && c.s0 < span.s1 + 20;
    const from = lead ? Math.max(c.s0 - 10, span.s1 - 30) : c.s0 + (span.lined ? 4 : c.turnDeg > 120 ? 16 : 9);
    for (let s = from; s < c.s1 - 3; s += gap) {
      if (!inSpan(s, 3) || !G.walled(s, side)) continue;
      const e = Math.max(1.5, Math.min(2.2, G.room(s, side) - 0.8));
      const p = facing('chevron', s, side, e, 40, 1, { sign: chev });
      blob(p, 1.0, 0.3); busy.push([s - 2.5, s + 2.5, side]);
    }
    for (const [d, sign] of [[50, 'd50']] as const) {
      const s = c.s0 - d;
      if (inSpan(s) && G.walled(s, side) && !outside(s, side, 10) && clearAt(s, side, 1.3, 0.3)) { blob(facing('dist', s, side, 1.3, 60, 1, { sign }), 0.5); busy.push([s - 1.5, s + 1.5, side]); }
    }
  }

  // ---- the barrier line
  const kindAt = (s: number, side: number): Kind => {
    const bend = outside(s, side, 10), fans = span.lined || G.crowd(s, side) < 6;
    const q = s + (side > 0 ? 0 : 17), sec = Math.floor(q / st.section), u = (q % st.section) / st.section;
    if (bend) {
      // Long runs of one treatment, as crews lay them.
      const w = Math.floor((s - bend.s0 + 10) / 20) % 2;
      if (ev) return w && (s - bend.s0 + 10) % 20 < 11 ? 'belt' : 'tyres';
      return w ? 'blocks' : 'wrap';
    }
    if (ev) {
      if (inside(s, side)) return 'water';
      if (fans) return u < 0.6 ? 'water' : 'boards';
      return sec % 2 ? (u < 0.5 ? 'boards' : 'water') : (u < 0.4 ? 'wrap' : 'water');
    }
    if (inside(s, side)) return 'low';
    if (fans) return u < 0.55 ? 'banner' : 'rail';
    return u < 0.4 ? 'boards' : u < 0.8 ? 'low' : 'rail';
  };

  for (const side of [1, -1]) {
    // Split the side into runs of one kind.
    const runs: { a: number; b: number; k: Kind }[] = [];
    for (let s = span.s0; s < span.s1 - 0.01; s += 1) {
      const b = Math.min(span.s1, s + 1);
      if (!G.walled(s + 0.5, side)) continue;
      const k = kindAt(s + 0.5, side), last = runs[runs.length - 1];
      if (last && last.k === k && Math.abs(last.b - s) < 0.01) last.b = b; else runs.push({ a: s, b, k });
    }
    // Fold slivers into their neighbours.
    for (let i = runs.length - 1; i > 0; i--) if (runs[i]!.b - runs[i]!.a < 6 && Math.abs(runs[i - 1]!.b - runs[i]!.a) < 0.01) { runs[i - 1]!.b = runs[i]!.b; runs.splice(i, 1); }

    runs.forEach((run, ri) => {
      const m = MOD[run.k], mod = mods[m]!, len = run.b - run.a;
      const n = Math.max(1, Math.round(len / mod.len)), w = len / n;
      const e = run.k === 'boards' ? 0.3 : run.k === 'rail' || run.k === 'banner' ? 0.45 : mod.depth / 2 + 0.02;
      const pick = ri * 3 + (side > 0 ? 0 : 5) + Math.round(span.s0 / 7);
      const main = ev ? st.red : ri % 2 ? st.alt : st.red;
      for (let i = 0; i < n; i++) {
        const a = run.a + i * w, b = a + w;
        const j = run.k === 'water' || run.k === 'low' ? rng.r(-0.01, 0.01) : 0;
        const o: Partial<Item> = {};
        switch (run.k) {
          case 'water': o.a = Math.floor(i / 2) % 2 ? st.white : st.red; break;
          case 'low': o.a = i % 2 ? st.white : main; break;
          case 'tyres': o.a = Math.floor(i / 2) % 2 ? st.white : ri % 4 < 2 ? st.red : st.alt; break;
          case 'blocks': o.a = Math.floor(i / 3) % 2 ? st.grey : st.red; break;
          case 'belt': o.sign = st.belts[(pick + Math.floor(i / 2)) % st.belts.length]; break;
          case 'boards': case 'wrap': o.a = st.grey; o.sign = st.boards[(pick + Math.floor(i / 3)) % st.boards.length]; break;
          case 'banner': o.sign = st.banners[(pick + Math.floor(i / 3)) % st.banners.length]; break;
          case 'rail': break;
        }
        // Overlap neighbours slightly so joints stay closed on bends.
        const ov = run.k === 'water' || run.k === 'low' || run.k === 'blocks' || run.k === 'wrap' ? 0.03 : 0;
        along(m, a - ov, b + ov, side, e + j, o, SOLID[run.k] ? -0.03 : 0);
        if (run.k === 'rail' && i % 3 === 1) along('sandbag', a + w / 2 - 0.3, a + w / 2 + 0.3, side, e + 0.25, { near: true, sx: 1 });
      }
      if (run.k === 'blocks' || run.k === 'wrap') for (const [s, d] of [[run.a, -1], [run.b, 1]] as const) {
        const nb = runs[ri + d];
        if (nb && (nb.k === 'blocks' || nb.k === 'wrap') && Math.abs((d > 0 ? nb.a : nb.b) - s) < 0.01) continue;
        const p = O(s, side, e), q = O(s + d, side, e), bx = q[0] - p[0], bz = q[2] - p[2];
        put(s, { m: 'blockend', x: p[0], y: p[1] - 0.03, z: p[2], fx: -bz, fz: bx, b: st.nose });
      }
      // Contact shadow under the run.
      const pts: V3[] = [], nrm: [number, number][] = [];
      const steps = Math.max(1, Math.ceil(len / 3));
      for (let i = 0; i <= steps; i++) {
        const s = run.a + (len * i) / steps, p = O(s, side, e), q = O(s, side, e + 1), l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
        pts.push(p); nrm.push([(q[0] - p[0]) / l, (q[2] - p[2]) / l]);
      }
      out.shades.push({ pts, nrm, hw: mod.depth / 2 + 0.55, a: SOLID[run.k] ? (run.k === 'boards' ? 0.35 : 0.55) : 0.18 });
    });

    // ---- second layer: crowd rails, fencing and raised boards
    const step = 2.4;
    for (let s = span.s0; s + step <= span.s1; s += step) {
      const mid = s + step / 2, c = G.crowd(mid, side);
      if (!G.walled(mid, side) || c === Infinity || isBusy(mid, side)) continue;
      const k = kindAt(mid, side);
      if (k === 'rail' || k === 'banner') continue;
      const e = Math.min(c - 0.45, 2.2);
      if (e < 1.05 || G.room(mid, side) < e + 0.3) continue;
      if (st.fence && outside(mid, side, 12)) continue;
      if (k === 'boards' || k === 'wrap') continue;
      along('crowd', s, s + step, side, e, { near: true });
    }
    if (st.fence) for (let s = span.s0; s + 4 <= span.s1; s += 4) {
      const mid = s + 2;
      if (!G.walled(mid, side) || !outside(mid, side, 12) || G.crowd(mid, side) === Infinity) continue;
      if (stands.some(([a, b, d]) => d === side && mid > a - 2 && mid < b + 2)) continue;
      along('fence', s, s + 4, side, 0.95);
    }
    if (st.raised && !span.lined) for (let s = span.s0 + (side > 0 ? 6 : 20); s < span.s1 - 12; s += 44) {
      let ok = true;
      for (let u = 0; u <= 12 && ok; u += 2) ok = G.walled(s + u, side) && !isBusy(s + u, side, 1) && G.crowd(s + u, side) === Infinity && !outside(s + u, side, 14) && !inside(s + u, side) && clearAt(s + u, side, 1.6, 0.9);
      if (!ok) continue;
      const pick = Math.floor(s / 44) * 2;
      for (let i = 0; i < 3; i++) along('boardhi', s + i * 4, s + i * 4 + 4, side, 1.5, { sign: st.boards[(pick + (i === 1 ? 1 : 0)) % st.boards.length] });
      busy.push([s - 1, s + 13, side]);
    }
  }

  // ---- flags and masts
  let f = 0;
  for (let s = span.s0 + 8; s < span.s1 - 4; s += st.flagsEvery, f++) {
    const side = f % 2 ? -1 : 1, e = 1.25;
    if (!G.walled(s, side) || isBusy(s, side, 3) || outside(s, side, 6) || !clearAt(s, side, e, 0.3)) continue;
    // The blade runs away from the road.
    const p = O(s, side, e), q = O(s + 1, side, e);
    const tx = q[0] - p[0], tz = q[2] - p[2];
    // Local +x = (fz, -fx); turn it outward and a little along the road.
    const o = O(s, side, e + 1), bx = (o[0] - p[0]) * 0.8 + tx * 0.6, bz = (o[2] - p[2]) * 0.8 + tz * 0.6;
    put(s, { m: 'flag', x: p[0], y: p[1], z: p[2], fx: -bz, fz: bx, sign: st.flags[f % st.flags.length] });
    busy.push([s - 1, s + 1, side]);
  }
  if (st.masts) for (let s = span.s0 + 15, i = 0; s < span.s1 - 6; s += st.masts, i++) {
    const side = i % 2 ? 1 : -1, c = G.crowd(s, side), e = span.lined ? 1.3 : c < 6 ? Math.min(c - 0.5, 1.6) : 2.4;
    if (e < 1.2 || !G.walled(s, side) || isBusy(s, side, 4) || outside(s, side, 10) || !clearAt(s, side, e, 0.5)) continue;
    const p = O(s, side, e), o = O(s, side, e + 1), bx = o[0] - p[0], bz = o[2] - p[2];
    put(s, { m: 'mast', x: p[0], y: p[1], z: p[2], fx: -bz, fz: bx, sign: st.flags[i % 2 ? 0 : 2] });
    blob(p, 0.7); busy.push([s - 2, s + 2, side]);
  }

  // ---- loose kit beside the line
  if (!span.lined) for (let s = span.s0 + 20; s < span.s1 - 10; s += rng.r(50, 80)) {
    const side = rng.p(0.5) ? 1 : -1;
    if (!G.walled(s, side) || isBusy(s, side, 3) || G.crowd(s, side) < 6 || inside(s, side) || outside(s, side, 10) || !clearAt(s, side, 2.0, 0.8)) continue;
    const k = rng.i(3);
    if (k === 0) { facing('cabinet', s, side, 2.0, 10, 0.2); facing('cone', s + 1.5, side, 1.6, 10, 0, { near: true }); }
    else if (k === 1) for (let i = 0; i < 3; i++) facing('stack1', s + i * 0.7, side, 1.8 + (i % 2) * 0.5, 10, 0.3, { a: i % 2 ? 0x343436 : st.white });
    else for (let i = 0; i < 4; i++) facing('cone', s + i * 1.2, side, 1.3, 10, 0, { near: true });
    busy.push([s - 1, s + 5, side]);
  }
  return out;
}
