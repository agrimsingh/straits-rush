// Relief and massing drawn for the surveyed addresses in survey.ts.
import type { FacadeSpec } from '../../core/facade';
import { Rng } from '../../core/geom';
import { F_ALL, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Hex, Vec2 } from '../../core/types';
import { GREEN, SHELL, SLAB, fwall, innerPoint, scaleRing, shrub } from './common';
import type { T } from './common';
import { blade, curtain, gridOf, gridsOf, level, punched, upright } from './depth';
import type { Finish, Grid } from './depth';
import { hash2 } from './finish';
import { bed } from './planting';
import { boxPr, post, rail } from './relief';
import type { RFace } from './relief';

const off = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
const snapUp = (t: T, y0: number, h: number) => t.v0 + Math.ceil((y0 + h - t.v0) / t.floor - 1e-3) * t.floor - y0;

/** Spans of a face between heights a and b that no recess interrupts. */
function spans(fc: RFace, y0: number, a: number, b: number): [number, number][] {
  let r: [number, number][] = [[0, fc.e.len]];
  for (const m of fc.ns) if (m.h1 - y0 > a && m.h0 - y0 < b) r = r.flatMap(([u, v]) => (m.s1 <= u || m.s0 >= v ? [[u, v]] : [[u, m.s0], [m.s1, v]].filter(([i, j]) => j - i > 0.3)) as [number, number][]);
  return r;
}
/** A ledge at every `every` floors. */
function ledges(t: T, fr: RFace[], y0: number, y1: number, col: Hex, th: number, d: number, every = 1, lift = 0) {
  const g = t.g, H = y1 - y0;
  g.surf('paint', col);
  for (const fc of fr) {
    if (fc.e.len < 2) continue;
    for (let h = snapUp(t, y0, fc.lo - y0 + 0.3) + lift; h < H - 0.5; h += t.floor * every) for (const [a, b] of spans(fc, y0, h - th, h + th)) {
      if (t.lod) g.rect(fc.f, a, h - th, b, h + th, d); else rail(g, fc.f, a, b, boxPr(h - th / 2, h + th / 2, d), 0.85);
    }
  }
}
/** A band closing the foot of a raised part. */
function foot(t: T, fr: RFace[], col: Hex, h: number, d = 0.2) {
  t.g.surf('paint', col);
  for (const fc of fr) if (fc.lo - fc.f.y < 0.1 && fc.e.len > 1) t.g.box(fc.f, 0, -0.2, -0.2, fc.e.len, h, d, t.lod ? F_FRONT : SLAB, 0.9);
}

const glazing = (o: Partial<FacadeSpec>): Partial<FacadeSpec> => ({
  pattern: 'mullion', mat: 'metal', bay: 3, split: [2, 1], group: 1, win: [0.98, 0.8], sill: 0.1, recess: 0.03, reflect: 1.2, glassSpandrel: false,
  frit: 0, strips: 0, structure: 0, capDepth: 0.05, glowMode: 'none', scan: undefined, autoRelief: false, ...o,
});

const TEAL = glazing({ glass: '#6a949a', wall: '#a8bcc0', frame: '#d8dcde', trim: '#d8dcde', win: [0.98, 0.9], sill: 0.05, lit: 0.6, emit: 0.6, reflect: 1.8 });

// fine members are coated metal with a satin finish; slab edges are matt cladding
const ALU = { mat: 'paint', rough: 0 } as const, PANEL = { mat: 'paint', rough: 0.35 } as const;
/** Grids of the faces of a skinned part, on the glazing that part carries. */
const grids = (t: T, fr: RFace[], y1: number) => { const s = skinSpec(t); return gridsOf(t, fr, y1, s ? t.spec(s) : undefined); };

/** Glazing of low parts that differs from the tower. */
export function skinSpec(t: T): Partial<FacadeSpec> | null {
  const k = t.sv?.skin;
  if (k === 'ura' && t.part.top < 20) return TEAL;
  if (k === 'ioi' && t.part.top < 32) return glazing({ glass: '#3e4e50', wall: '#6a5848', frame: '#4a4038', trim: '#6a5848', lit: 0.8, emit: 0.7, warm: 0.7, rooms: 'restaurant' });
  if (k === 'eighteen' && t.part.top < 45) return glazing({ glass: '#6e9498', wall: '#a8c0c0', reflect: 1.7, frame: '#c0c8c8', trim: '#d0d2d0', win: [0.98, 0.72], sill: 0.14, lit: 0.7, emit: 0.7, warm: 0.6, rooms: 'shop' });
  if (k === 'ocean' && t.part.top < 25) return glazing({ glass: '#3e4c54', wall: '#4a565c', frame: '#8a9296', lit: 0.7, emit: 0.6 });
  return null;
}

/** Open floor under a raised part. */
export function skinGap(t: T, y: number, top: number): boolean {
  const k = t.sv?.skin;
  if (k !== 'george' && k !== 'ioi') return false;
  const { g, lod, part } = t, H = top - y, c = innerPoint(part), r = new Rng(t.seed + 77 + part.index), green = k === 'ioi';
  g.surf({ mat: green ? 'timber' : 'paint', color: green ? '#8a6c50' : '#9aa0a4', glow: 0.2, ao: 0.75 }); g.cap(part.poly, top, part.holes, true);
  const core = scaleRing(part.poly, c, 0.55);
  g.facade(t.spec(glazing({ glass: '#3e4a50', wall: '#3a4044', frame: '#6a7074', lit: 0.8, emit: 0.6, warm: 0.7, rooms: 'lobby' })));
  g.walls(core, y, top, 3, 0.7, 0.6);
  g.surf({ mat: 'paint', color: '#a8acb0', glow: 0.06 });
  const faces = part.edges.filter((e) => e.len > 10).map((e) => frameOf(e, y));
  for (const f of faces) {
    const n = Math.max(1, Math.round(f.len / 11));
    for (let i = 0; i < n; i++) { const q = at(f, Math.max(2, (i * f.len) / n), 0, -2); g.cyl(q[0], y, q[2], 0.8, H, lod ? 6 : 14, 0.8, false); }
  }
  if (green) for (const f of faces) {
    if (lod) { g.surf('foliage', GREEN[1], 0.9); g.rect(f, 1, 0, f.len - 1, 3, -1); continue; }
    for (let s = 4; s < f.len - 4; s += 12) bed(g, f, s, Math.min(s + 5, f.len - 1.5), 0, -3.5, r, 1.3, 3);
    for (let s = 7; s < f.len - 6; s += 14) { const q = at(f, s, 0, -6); shrub(t, q[0], y, q[1], 2, 1.8); }
  }
  return true;
}

export function skin(t: T, fr: RFace[], y0: number, y1: number) {
  const k = t.sv?.skin; if (!k || y1 - y0 < 1) return;
  switch (k) {
    case 'george': return george(t, fr, y0, y1);
    case 'ioi': return ioi(t, fr, y0, y1);
    case 'ura': return ura(t, fr, y0, y1);
    case 'asia': return asia(t, fr, y0, y1);
    case 'millenia': return millenia(t, fr, y0, y1);
    case 'ntuc': return ntuc(t, fr, y0, y1);
    case 'eighteen': return eighteen(t, fr, y0, y1);
    case 'ocean': return ocean(t, fr, y0, y1);
    default: { const never: never = k; void never; }
  }
}

/** One George Street: deep upright fins at every pane with sunshade blades between them. */
function george(t: T, fr: RFace[], y0: number, y1: number) {
  foot(t, fr, '#7a848c', 0.7, 0.6);
  if (t.lod) { ledges(t, fr, y0, y1, '#7a848c', 0.3, 0.4, 3); return; }
  const fl = t.floor, G = grids(t, fr, y1), L = G[0]?.L; if (!L) return;
  const sill = L.sill * fl, head = (L.sill + L.wy) * fl, mid = (sill + head) / 2;
  const fin = { col: '#8c96a0', d: 0.55, w: 0.055, rough: 0.05 }, shelf = { col: '#76808a', d: 0.35, th: 0.045, rough: 0.2 };
  curtain(t, G, {
    allow: 9000,
    up: [{ ...fin, bevel: t.high ? 0.02 : 0 }],
    across: [{ ...shelf, at: sill }, { ...shelf, col: '#707a84', d: 0.3, th: 0.04, at: mid }, { ...shelf, at: head }],
    fineAcross: [0.25, 0.75].map((u) => ({ col: '#66707a', surf: ALU, d: 0.25, th: 0.03, at: sill + (head - sill) * u })),
  });
}

/** IOI: fine ledges, and planted terraces on the low parts. */
function ioi(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, H = y1 - y0;
  if (t.part.top >= 32) {
    foot(t, fr, '#6a7c84', 1, 0.5);
    if (lod) return;
    const G = grids(t, fr, y1), L = G[0]?.L; if (!L) return;
    curtain(t, G, {
      allow: 3500,
      up: [{ col: '#8498a2', d: 0.4, w: 0.07, every: 4 }],
      across: [{ col: '#7a8c94', d: 0.45, th: 0.09, every: t.high ? 1 : 2 }],
      fineUp: [{ col: '#8498a2', surf: ALU, d: 0.2, w: 0.04 }],
      fineAcross: [{ col: '#74868e', surf: ALU, d: 0.16, th: 0.04, at: (L.sill + L.wy) * t.floor }],
    });
    return;
  }
  const r = new Rng(t.seed + t.part.index);
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len, lo = fc.lo - y0; if (L < 6 || H - lo < 2) continue;
    for (const h of H - lo > 8 ? [lo + (H - lo) / 2, H - 0.4] : [H - 0.4]) {
      g.surf('paint', '#7a6654'); g.box(f, 0, h - 0.6, 0, L, h + 0.3, 1.2, lod ? F_FRONT : SLAB, 0.85);
      if (lod) { g.surf('foliage', GREEN[1], 0.9); g.rect(f, 0, h + 0.3, L, h + 1.5, 1.1); }
      else for (let s = 1; s < L - 4; s += 10) bed(g, f, s, Math.min(s + 4, L - 0.5), h + 0.3, 0.6, r, 0.9, 3);
    }
    if (!lod) for (let s = 1; s < L - 0.5; s += 3) upright(g, f, s, lo, H - 1, 0.09, 0.6, { col: '#7a5e46', surf: { mat: 'timber' }, flank: 0.8 });
  }
}

/** Rows of horizontal louvres over a glazed panel. */
function louvreField(t: T, f: Frame, s0: number, s1: number, h0: number, h1: number, slot: number, v: number) {
  const { g, lod } = t;
  if (s1 - s0 < 1 || h1 - h0 < 1) return;
  g.facade(slot); g.rect(f, s0, h0, s1, h1, 0.06, [s0, v]);
  g.surf('paint', '#d4dade');
  const st = lod ? 2.4 : t.high ? 0.6 : 0.8;
  for (let h = h0 + 0.3; h < h1 - 0.2; h += st) if (lod) g.rect(f, s0, h, s1, h + 0.4, 0.4); else rail(g, f, s0, s1, [[h, 0.06], [h - 0.12, 0.55], [h + 0.12, 0.06]], 0.85);
  g.surf('paint', '#eef0f2');
  for (let h = h0; h <= h1 + 0.1; h += Math.max(t.floor, (h1 - h0) / Math.max(1, Math.round((h1 - h0) / t.floor)))) g.box(f, s0, h - 0.2, 0, s1, h + 0.2, 0.65, lod ? F_FRONT : SLAB, 0.9);
  if (!lod) { const n = Math.max(1, Math.round((s1 - s0) / 3)); for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; post(g, f, h0, h1, boxPr(s - 0.1, s + 0.1, 0.6)); } }
}

/** An open pergola canopy projecting over a roof edge. */
function pergola(t: T, f: Frame, L: number, h: number, d: number) {
  const { g, lod } = t;
  g.surf('paint', '#a8acae');
  g.box(f, -d, h, d - 0.3, L + d, h + 0.35, d, lod ? F_FRONT | F_BOTTOM : F_ALL, 1);
  if (lod) { g.box(f, -d, h, -1, L + d, h + 0.3, d, F_TOP | F_BOTTOM, 0.9); return; }
  for (let s = -d; s < L + d; s += 3) g.box(f, s, h, -1.5, s + 0.15, h + 0.3, d, SHELL | F_BOTTOM, 1);
  for (let q = 0.4; q < d - 0.4; q += 0.8) g.box(f, -d, h + 0.1, q, L + d, h + 0.25, q + 0.2, SLAB, 1);
}

/** URA Centre. */
function ura(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, H = y1 - y0, v = y0 - t.v0, teal = t.spec(TEAL);
  if (t.part.top < 20) {
    for (const fc of fr) {
      const f = fc.f, L = fc.e.len, lo = fc.lo - y0; if (L < 4 || H - lo < 3) continue;
      const stone = () => g.surf({ mat: 'granite', scan: 'granite', color: '#eef2f6' });
      stone(); g.rect(f, 0, lo, L, H, 0.03);
      g.box(f, 0, lo - 0.3, 0, L, lo + 0.8, 0.5, lod ? F_FRONT : SLAB, 0.8);
      const a = lo + 1.2, b = H - 1.4, m = (a + b) / 2, holes: number[][] = [];
      if (off(fc.e.bearing, 232) < 20 && L > 30) { louvreField(t, f, 6, L - 2.5, a, b, teal, v); holes.push([6, a, L - 2.5, b]); }
      else if (off(fc.e.bearing, 232) < 20) {
        // the shorter wing keeps a single louvred band in stone
        louvreField(t, f, 3, L - 3, m - 1.2, m + 1.2, teal, v); holes.push([3, m - 1.2, L - 3, m + 1.2]);
      } else {
        // short ends: louvred corners and one glazed slot
        const c = Math.min(4, L * 0.25);
        louvreField(t, f, 0.3, c, a, b, teal, v); holes.push([0.3, a, c, b]);
        if (L > 14) {
          g.facade(teal); g.rect(f, L * 0.45, m - 1, L * 0.85, m + 1, 0.08, [0, v]); holes.push([L * 0.45, m - 1, L * 0.85, m + 1]);
          if (!lod) for (let s = L * 0.45 + 1.5; s < L * 0.85 - 0.5; s += 1.5) upright(g, f, s, m - 1, m + 1, 0.05, 0.25, { col: '#c8ced2', surf: ALU });
        }
      }
      if (!lod) stoneAround(t, f, L, lo + 0.8, H, holes.filter(([p, q, r, s]) => r - p >= 1 && s - q >= 1), 0.4, GRANITE);
      pergola(t, f, L, H + 0.8, 3);
    }
    return;
  }
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len, lo = Math.max(fc.lo - y0, 0);
    if (off(fc.e.bearing, 321) < 30) louvreField(t, f, 1.5, L - 1.5, lo + 1, H - 1, teal, v);
    else if (L > 60) {
      // the louvred zone wraps a little way onto the long faces
      const nw = off(fc.e.bearing, 231) < 30;
      louvreField(t, f, nw ? 1 : L - 13, nw ? 13 : L - 1, lo + 1, H - 1, teal, v);
      pergola(t, f, L, H + 2.5, 2.5);
    }
  }
  if (lod) return;
  // windows recessed in the granite, clear of the louvred zones
  const G: Grid[] = [];
  for (const fc of fr) {
    const L = fc.e.len; if (off(fc.e.bearing, 321) < 30) continue;
    const nw = off(fc.e.bearing, 231) < 30;
    G.push(gridOf(t, fc, y1, fc.slot, L > 60 ? (nw ? { s0: 13.2 } : { s1: L - 13.2 }) : undefined));
  }
  punched(t, G, { d: 0.45, wall: GRANITE, spandrel: { ...GRANITE, col: '#dfe4ea', rough: 0.45 }, sill: { ...GRANITE, col: '#f6f8fa', d: 0.14, th: 0.14 }, frame: { col: '#6a7074', surf: ALU } });
}

const GRANITE: Finish = { col: '#eef2f6', surf: { mat: 'granite', scan: 'granite' }, flank: 0.9, rough: 0.3 };

/** A solid skin over a face, left open at each [s0, h0, s1, h1] so those openings sit in a recess. */
function stoneAround(t: T, f: Frame, L: number, lo: number, hi: number, holes: number[][], d: number, F: Finish) {
  const g = t.g, xs = [...new Set([0, L, ...holes.flatMap((q) => [q[0], q[2]])])].sort((a, b) => a - b);
  g.surf({ mat: 'paint', ...F.surf, color: F.col, rough: F.rough });
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1], m = (a + b) / 2; if (b - a < 0.05) continue;
    let h = lo;
    for (const q of holes.filter((q) => q[0] < m && q[2] > m).sort((p, r) => p[1] - r[1])) { if (q[1] - h > 0.05) g.box(f, a, h, 0, b, q[1], d, SLAB | F_LEFT | F_RIGHT, 0.6); h = q[3]; }
    if (hi - h > 0.05) g.box(f, a, h, 0, b, hi, d, SLAB | F_LEFT | F_RIGHT, 0.6);
  }
}

/** Asia Square: scattered horizontal dashes and pale corner strips. */
function asia(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod, part } = t, fl = t.floor, H = y1 - y0, all = t.ctx.b.parts;
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len, lo = fc.lo - y0; if (L < 6) continue;
    const n = Math.max(1, Math.round(L / 3)), w = L / n;
    g.surf('paint', '#b4bcc4');
    for (let h = snapUp(t, y0, lo + 1), j = 0; h < H - fl; h += fl, j++) for (let i = 0; i < n; i++) {
      if (hash2(i + fc.e.i * 31, j, part.index + 7) > (lod ? 0.08 : 0.1)) continue;
      const y = h + fl * 0.7;
      if (lod) g.rect(f, i * w, y, (i + 1) * w, y + 0.8, 0.3); else g.box(f, i * w, y, Math.min(L, (i + 2) * w), y + 0.6, 0.3, SLAB | F_LEFT | F_RIGHT, 0.8);
    }
    // pale strips on the outer corners of the cluster
    const nb = all.some((q) => q !== part && q.top > part.top - 60 && Math.hypot(q.obb.c[0] - (fc.e.a[0] - fc.e.t[0] * 3 - fc.e.n[0] * 3), q.obb.c[1] - (fc.e.a[1] - fc.e.t[1] * 3 - fc.e.n[1] * 3)) < 16);
    if (!nb) { g.surf('paint', '#c4c8cc'); g.box(f, 0, lo, 0, 2.4, H, 0.45, lod ? F_FRONT : SHELL, 0.7); }
  }
  // the glazing itself is nearly flush: slim caps, and a transom at each floor
  if (!lod) curtain(t, grids(t, fr, y1), {
    allow: 600,
    up: [{ col: '#4e6278', d: 0.18, w: 0.05, every: 4 }],
    fineUp: [{ col: '#4e6278', surf: ALU, d: 0.12, w: 0.04 }],
    fineAcross: [{ col: '#46586c', surf: ALU, d: 0.12, th: 0.05 }],
  });
}

/** Millenia Tower: rounded glazed corners under the pyramid. */
function millenia(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, fl = t.floor, H = y1 - y0; if (H < 60) return;
  const slot = t.spec(glazing({ glass: '#4a6a84', wall: '#c8c0b0', frame: '#c8c0b0', win: [0.98, 0.7], sill: 0.15, reflect: 1.4 }));
  const h0 = snapUp(t, y0, H - fl * 9), h1 = H - fl, R = 5;
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len; if (L < 25) continue;
    // the corner at the start of each face, centred inside the footprint
    const o = R - 1.2, N = lod ? 4 : 8;
    const P = (i: number): Vec2 => { const a = (1.15 - (1.3 * i) / N) * (Math.PI / 2), q = at(f, o - Math.sin(a) * R, 0, -o + Math.cos(a) * R); return [q[0], q[2]]; };
    for (let i = 0; i < N; i++) {
      const q = frameBetween(P(i), P(i + 1), y0);
      fwall(t, slot, q, 3, q.len, h0, h1, 0, q.len, i * q.len, true);
      g.surf('paint', '#c8c0b0');
      g.box(q, 0, h0 - 0.6, -0.5, q.len, h0, 0.4, lod ? F_FRONT : SLAB, 0.7); g.box(q, 0, h1, -0.5, q.len, h1 + 0.6, 0.4, lod ? F_FRONT : SLAB, 0.7);
      if (lod) continue;
      // slab edges and mullions round the corner
      for (let h = h0 + fl; h < h1 - 1; h += fl) level(g, q, -0.05, q.len + 0.05, h - 0.4, h + 0.4, 0.3, LIME);
      upright(g, q, 0.1, h0, h1, 0.1, 0.25, LIME);
    }
    // a glazed band across the top floor
    g.facade(slot); g.rect(f, 6, H - fl * 1.8, L - 6, H - fl * 1.1, 0.08, [0, y0 - t.v0]);
    if (lod) continue;
    // the deep stone frame round the upper grid
    const top = H - fl * 1.8, a = 10.4, b = L - 10.4;
    for (const s of [a, b]) upright(g, f, s, h0 - 0.6, H, 0.5, 1.0, LIME, 0.08, true);
    level(g, f, a - 0.5, b + 0.5, H - 0.9, H, 1.05, LIME, 0.08, true);
    level(g, f, a, b, top - 0.5, top, 0.8, LIME);
  }
  if (lod) return;
  const top = H - fl * 1.8;
  const G = fr.filter((q) => q.e.len >= 25).map((fc) => gridOf(t, fc, y1, fc.slot, { hi: top - 0.5, holes: [{ s0: -1, s1: 10, h0: y0 + h0 - 0.6, h1: y1 }, { s0: fc.e.len - 10, s1: fc.e.len + 1, h0: y0 + h0 - 0.6, h1: y1 }] }));
  punched(t, G, { d: 0.4, wall: LIME, spandrel: { ...LIME, col: '#aa9c86', rough: 0.45 }, sill: { ...LIME, col: '#c4b69e', d: 0.16, th: 0.14 }, frame: { col: '#6a645c', surf: ALU } });
}
const LIME: Finish = { col: '#b4a690', surf: { mat: 'stone' }, flank: 0.88, rough: 0.35 };

/** NTUC Centre: a warm-lit band over the base. */
function ntuc(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t;
  foot(t, fr, '#6a8a84', 0.5, 0.45);
  g.surf({ mat: 'paint', color: '#c8a878', glow: 1.2 });
  for (const fc of fr) if (fc.lo - y0 < 0.1 && fc.e.len > 4) g.rect(fc.f, 0, -0.5, fc.e.len, -0.2, lod ? 0.5 : 0.47);
  if (lod) return;
  // expressed mullion caps on every pane, heavier at each bay
  const G = grids(t, fr, y1), L = G[0]?.L; if (!L) return;
  const sill = L.sill * t.floor, head = (L.sill + L.wy) * t.floor;
  curtain(t, G, {
    allow: 6000,
    up: [{ col: '#94aea8', d: 0.3, w: 0.06, every: 2 }, { col: '#8aa8a2', d: 0.2, w: 0.045 }],
    across: [{ col: '#7e9c96', d: 0.16, th: 0.05, at: sill }],
    fineUp: [{ col: '#8aa8a2', surf: ALU, d: 0.2, w: 0.045 }],
    fineAcross: [head, (sill + head) / 2].map((at) => ({ col: '#7e9c96', surf: ALU, d: 0.14, th: 0.04, at })),
  });
}

/** 18 Robinson: staggered silver dashes; a pale frame round the podium glass. */
function eighteen(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod, part } = t, fl = t.floor, H = y1 - y0;
  if (part.top < 45) {
    for (const fc of fr) {
      const f = fc.f, L = fc.e.len, lo = fc.lo - y0; if (L < 5) continue;
      g.surf('paint', '#d0d2d0');
      const m = lod ? F_FRONT : SLAB, w = 1.1;
      g.box(f, 0, lo, 0, L, lo + w, 1.0, m, 0.65); g.box(f, 0, H - w, 0, L, H, 1.0, m, 0.65);
      if (L > 15) for (const s of [0, L - w]) g.box(f, s, lo, 0, s + w, H, 1.0, lod ? F_FRONT : SHELL, 0.65);
    }
    if (lod) return;
    const s = t.spec(skinSpec(t)!), G = fr.filter((q) => q.e.len >= 5).map((q) => gridOf(t, q, y1, s, { lo: q.lo - y0 + 1.1, hi: H - 1.1 }));
    curtain(t, G, {
      allow: 2500,
      up: [{ col: '#c0c8c8', d: 0.3, w: 0.05 }],
      across: [{ col: '#b4c4c4', surf: PANEL, d: 0.35, th: 0.3, rough: 0.3 }],
      fineAcross: [{ col: '#a8b4b4', surf: ALU, d: 0.15, th: 0.04, at: t.floor * 0.6 }],
    });
    return;
  }
  foot(t, fr, '#c8ccd0', 0.8, 0.3);
  g.surf('paint', '#c8ccd0');
  const per = fr.reduce((s, q) => s + q.e.len, 0), pitch = lod ? Math.max(4.5, (per * (H / (fl * 2)) * 2) / 500) : 1.5;
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len; if (L < 3) continue;
    const n = Math.max(1, Math.round(L / pitch)), w = L / n;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * w;
      for (let h = (i % 2) * fl + 1; h + fl < H; h += fl * 2) {
        if (lod) g.rect(f, s - 0.3, h, s + 0.3, h + fl * 0.8, 0.3);
        else blade(g, f, s, h, h + fl * 0.8, 0.24, 0.07, 0.5, 0.25, { col: '#c8ccd0', flank: 0.78 });
      }
    }
  }
  if (!lod) curtain(t, grids(t, fr, y1), { fineAcross: [{ col: '#8a929c', surf: ALU, d: 0.14, th: 0.05 }] });
}

/** Ocean Financial Centre: fine pale bands at every floor. */
function ocean(t: T, fr: RFace[], y0: number, y1: number) {
  foot(t, fr, '#a4b4ba', 0.8, 0.5);
  if (t.lod) { if (t.part.top >= 25) ledges(t, fr, y0, y1, '#b4c0c4', 0.3, 0.4, 3, t.floor * 0.05); return; }
  const G = grids(t, fr, y1);
  if (t.part.top < 25) { curtain(t, G, { allow: 1500, up: [{ col: '#8a9296', d: 0.3, w: 0.05, every: 2 }], fineUp: [{ col: '#8a9296', surf: ALU, d: 0.2, w: 0.04 }] }); return; }
  // slab edges stand proud of the glazing; the lit lines run along their face
  curtain(t, G, {
    allow: 6000,
    across: [{ col: '#b4c0c4', surf: PANEL, d: SKIN_DEPTH, th: 0.3, at: 0.05, bevel: t.high ? 0.05 : 0, rough: 0.25 }],
    up: [{ col: '#a8b4b8', d: 0.2, w: 0.045, every: 2 }],
    fineUp: [{ col: '#a8b4b8', surf: ALU, d: 0.16, w: 0.04 }],
  });
}
/** Projection of the slab edges that carry lit lines. */
export const SKIN_DEPTH = 0.5;
