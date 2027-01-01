// Chinese clan hall compound: a row of white halls across a long site, each under a grey tiled roof between
// scalloped gables, with a recessed entrance porch and dark red openings.
import { clamp, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at, frameBetween, subFrame } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Part, Vec2 } from '../../core/types';
import { uplights } from './dress';
import { M, W2, dirOf, faces, frontOf, ringOf } from './fitted';
import { BACK, TOPCAP, UNDER, bx, disc, flip, hz } from './kit';
import { HORZ, VERT, annulus, blk } from './relief';
import { slope } from './roof';

export const isClan = (part: Part) => part.p.x.hall === 'clan' && part.onGround && part.obb.hv > 6 && part.obb.hu > 14;

/** Height of a five-lobed gable, 0..1, at u in -1..1. */
function lobes(u: number) {
  const a = Math.abs(u);
  return a < 0.32 ? 1 - (a / 0.32) ** 2 * 0.22 : a < 0.68 ? 0.74 - ((a - 0.5) / 0.18) ** 2 * 0.18 : 0.52 - ((a - 0.84) / 0.16) ** 2 * 0.2;
}

export function clan(ctx: BuildCtx, part: Part, front: number) {
  const m = new M(ctx, part, { grime: 0.6, autoRelief: false }), g = m.g, lod = m.lod, gy = m.gy, p = m.p;
  // lay the halls square to the long axis, with the entrance on the short end nearest `front`
  const o = part.obb, dir = dirOf(front), ax = (Math.atan2(o.u[0], -o.u[1]) * 180) / Math.PI;
  const f0 = frontOf(part, o.u[0] * dir[0] + o.u[1] * dir[1] >= 0 ? ax : ax + 180, gy);
  const cand = part.edges.filter((e) => e.len > 8 && e.n[0] * f0.nx + e.n[1] * f0.nz > 0.8);
  const e0 = cand.length ? cand.reduce((a, b) => (b.len > a.len ? b : a)) : null;
  const sOf = (q: Vec2) => (q[0] - f0.x) * f0.tx + (q[1] - f0.z) * f0.tz, dOf = (q: Vec2) => (q[0] - f0.x) * f0.nx + (q[1] - f0.z) * f0.nz;
  const lo = e0 ? Math.max(0, sOf(e0.a)) : 0, hi = e0 ? Math.min(f0.len, sOf(e0.b)) : f0.len, back = e0 ? Math.max(dOf(e0.a), dOf(e0.b)) - 0.3 : 0;
  const f = subFrame(f0, lo, 0, back, hi - lo);
  const W = f.len, D = Math.min(o.hu * 2 + back, 70) - 3;
  const k = clamp(part.top / 12, 0.7, 1.6), red = m.frame, gold = m.accent, tile = p.roof;
  // the covered walk runs down the flank on the named street
  const flank = (sg: number) => part.edges.filter((e) => (e.n[0] * f.tx + e.n[1] * f.tz) * sg > 0.8).reduce((a, e) => a + e.len * (e.ctx.street ? 10 : e.ctx.abut > 0 ? -1 : 1), 0);
  const sg = flank(1) >= flank(-1) ? 1 : -1;
  const WALK = Math.min(3.2, W * 0.2), s0 = sg < 0 ? WALK : 0.3, s1 = sg > 0 ? W - WALK : W - 0.3;
  const n = clamp(Math.round(D / 20), 2, 3), gap = 5, HD = (D - gap * (n - 1)) / n;

  const door = m.spec({ interior: 'civic', rooms: 'lobby', glass: '#4a3a34', frame: red, split: [2, 3], frameW: 1.8, lit: 0.9, warm: 0.9, emit: 0.8, blinds: 0, depth: 7 });

  /** Scalloped gable wall standing on frame q. */
  const gable = (q: Frame, h: number, rise: number) => {
    const L = q.len, N = lod ? 12 : 36, pts: Vec2[] = [];
    for (let i = 0; i <= N; i++) { const u = -1 + (2 * i) / N; pts.push([((u + 1) / 2) * L, h + 0.8 + lobes(u) * (rise + 0.8)]); }
    m.w(0.1); g.extrude(q, [[0, h - 0.2], [L, h - 0.2], ...pts.slice().reverse()], -0.45, 0);
    g.shape(flip(q), [[0, h - 0.2], [L, h - 0.2], ...pts.slice().reverse()].map(([s, y]) => [-s, y] as Vec2), 0.45);
    if (lod === 2) return;
    for (let i = 0; i < N; i++) {
      const [a, y] = pts[i], [b, z] = pts[i + 1];
      m.s('clay', tile, 0.04); g.quad(at(q, a, y + 0.18, 0.15), at(q, b, z + 0.18, 0.15), at(q, b, z + 0.18, -0.6), at(q, a, y + 0.18, -0.6));
      m.s('paint', gold, 0.15); g.quad(at(q, a, y - 0.08, 0.15), at(q, b, z - 0.08, 0.15), at(q, b, z + 0.18, 0.15), at(q, a, y + 0.18, 0.15));
      if (!lod) { m.s('paint', gold, 0.15); g.quad(at(q, a, y - 0.5, 0.03), at(q, b, z - 0.5, 0.03), at(q, b, z - 0.32, 0.03), at(q, a, y - 0.32, 0.03)); }
    }
  };
  /** Grey tiled roof with its ridge along s. */
  const roof = (q: Frame, a: number, b: number, d0: number, d1: number, h: number, rise: number, over: number) => {
    const c = (d0 + d1) / 2, run = (d1 - d0) / 2, y = h - (rise / run) * over;
    m.s('clay', tile, 0.03);
    for (const o of [1, -1]) {
      const e = c + o * (run + over), mid = c + o * run * 0.5, ym = h + rise * 0.42;
      const Q = (dA: number, yA: number, dB: number, yB: number) => o > 0 ? slope(g, at(q, a, yA, dA), at(q, b, yA, dA), at(q, b, yB, dB), at(q, a, yB, dB)) : slope(g, at(q, b, yA, dA), at(q, a, yA, dA), at(q, a, yB, dB), at(q, b, yB, dB));
      Q(e, y, mid, ym); Q(mid, ym, c, h + rise);
      if (!lod) {
        m.s('timber', '#3a2c28', 0.1, 0.7); hz(g, q, a, b, y - 0.05, Math.min(e, c + o * (run - 2.5)), Math.max(e, c + o * (run - 2.5)), false, 0.6, 0.8);
        m.s('clay', shadeHex(tile, 0.8), 0.03);
        for (let s = a + 0.3; s < b - 0.2; s += 0.6) g.beam(at(q, s, y + 0.04, e), at(q, s, ym + 0.04, mid), 0.08, 3);
        m.s('timber', '#3a2c28', 0.1); if (o > 0) g.rect(q, a, y - 0.2, b, y, e);
        m.s('clay', tile, 0.03);
      }
    }
    if (lod === 2) return;
    // decorated ridge
    m.s('plaster', '#4e5a66', 0.08); bx(g, q, a + 0.6, h + rise - 0.2, b - 0.6, h + rise + 0.9, c - 0.25, c + 0.25, TOPCAP | BACK);
    if (!lod) { for (let s = a + 1.5, i = 0; s < b - 1; s += 2.2, i++) { m.s('plaster', i % 2 ? '#6c7c70' : '#7c5048', 0.12); bx(g, q, s - 0.8, h + rise + 0.15, s + 0.8, h + rise + 0.65, c + 0.25, c + 0.32); m.s('paint', gold, 0.15); disc(g, q, s, h + rise + 0.4, 0.2, 10, c + 0.35); } m.s('paint', gold, 0.15); bx(g, q, a + 0.5, h + rise + 0.9, b - 0.5, h + rise + 1.05, c - 0.32, c + 0.32, TOPCAP | BACK); }
  };
  const redWin = (q: Frame, c: number, h0: number, h1: number, hw: number, d = 0) => {
    m.win(q, c - hw, h0, c + hw, h1, { fill: ['timber', red, 0.08], d, sw: 0.1, sd: 0.08, sc: shadeHex(red, 1.25), depth: 0.3, sill: false });
    if (!lod) { m.s('paint', shadeHex(red, 0.6), 0.05); blk(g, q, c - 0.04, h0, c + 0.04, h1, d - 0.3, d - 0.22, VERT); blk(g, q, c - hw, h1 - 0.6, c + hw, h1 - 0.5, d - 0.3, d - 0.22, HORZ); }
  };
  const lantern = (q: Frame, s: number, h: number, d: number) => {
    if (lod) return;
    const [x, y, z] = at(q, s, h, d);
    m.s('fabric', '#c0302a', 0.9); g.blob(x, y, z, 0.5, 0.38, 0.5, 8);
    m.s('paint', gold, 0.3); g.cyl(x, y + 0.32, z, 0.22, 0.1, 6); g.cyl(x, y - 0.42, z, 0.22, 0.1, 6); g.beam([x, y + 0.4, z], [x, y + 1.4, z], 0.02, 3);
  };

  for (let i = 0; i < n; i++) {
    const d1 = -i * (HD + gap), d0 = d1 - HD, h = (i === 0 ? 6.6 : 7.4) * k, rise = 3.6 * k;
    const [F, R, B, Lf] = faces(f, s0, s1, d0, d1), L = F.len, porch = i === 0 ? 2.4 : 0;
    if (lod === 2) { m.w(0.1); g.walls(ringOf(f, s0, s1, d0, d1), ctx.skirtY, gy + h); roof(F, 0, L, -HD, 0, h, rise, 0); gable(R, h, rise); gable(Lf, h, rise); continue; }
    m.wash(0, 1.0);
    roof(F, 0.4, L - 0.4, -HD, 0, h, rise, 0.7);
    for (const q of [R, Lf]) {
      m.w(0.1); m.face(q, 0, m.sk, q.len, h, 0, 1, 1, undefined, uplights(q.len / 2, 0.3, 0.05, 0.14, 4, 2, q.len / 4));
      gable(q, h, rise);
      m.s('tile', '#8a4a40', 0.04); blk(g, q, 0, m.sk, q.len, 0.4, 0, 0.08, HORZ);
      const c = q.len / 2;
      redWin(q, c, 0.45, 3.1, 0.8);
      if (!lod) m.hood(q, c - 1.6, c + 1.6, 3.4, 0.9, 0.4, tile, 0, 0.2);
      for (const o of [-1, 1]) {
        const s = c + o * q.len * 0.3;
        if (i > 0) { redWin(q, s, 1.1, 3.0, 0.7); redWin(q, s, h - 2.8, h - 0.7, 0.6); continue; }
        if (!lod) { m.s('paint', red, 0.08); annulus(g, q, s, 2.2, 0.5, 0.16, 14, 0, 0.12); m.s('paint', '#2e2624', 0.1, 0.7); disc(g, q, s, 2.2, 0.5, 14, 0.03); m.s('paint', red, 0.08); blk(g, q, s - 0.04, 1.7, s + 0.04, 2.7, 0, 0.08, VERT); blk(g, q, s - 0.5, 2.16, s + 0.5, 2.24, 0, 0.08, HORZ); }
        else { m.s('paint', red, 0.08); disc(g, q, s, 2.2, 0.6, 8, 0.05); }
      }
      if (i > 0) redWin(q, c, h - 2.8, h - 0.7, 0.6);
      else if (p.label) m.sign(q, c - 4, h - 0.9, c + 4, h - 0.2, 0, { text: p.label, face: 'bold', fg: '#4a4038', glow: 0.3, pad: 0.05 });
      if (!lod) { m.t(0.12); m.cornice(q, 0, q.len, 4.2, 0, 0.25, 0.3); for (const e of [0, c - q.len * 0.16 - 0.3, c + q.len * 0.16 - 0.3, q.len - 0.6]) blk(g, q, e, 0.4, e + 0.6, h, 0, 0.25, VERT); m.s('paint', gold, 0.2); annulus(g, q, c, h + rise * 0.55, 0.35, 0.18, 12, 0, 0.1); }
    }
    // long walls
    m.w(0.1); m.face(B, 0, m.sk, L, h);
    for (const o of [-1, 0, 1]) redWin(B, L / 2 + o * L * 0.3, o ? 1.2 : 0.1, 3.2, 0.8);
    m.w(0.1); m.face(F, 0, m.sk, L, h, -porch);
    const c = L / 2;
    if (porch) {
      m.w(0.12); for (const e of [0, L - 0.6]) bx(g, F, e, m.sk, e + 0.6, h, -porch, 0, 0);
      m.s('granite', '#8c8a86', 0.05); hz(g, F, 0, L, 0.25, -porch, 0.6); g.rect(F, 0, m.sk, L, 0.25, 0.6);
      m.s('timber', '#2e2422', 0.1, 0.8); g.rect(F, 0.6, h - 0.9, L - 0.6, h, -0.5);
      for (const o of [-1, 1]) {
        const s = c + o * Math.min(2.6, L * 0.2);
        m.s('granite', '#a09c94', 0.12); bx(g, F, s - 0.25, 0.25, s + 0.25, h - 0.9, -0.9, -0.4, BACK);
        lantern(F, c + o * (L / 2 - 1.9), Math.min(4.2, h - 1.6), -1.2);
        redWin(F, c + o * (L / 2 - 1.9), 1.3, 2.2, 0.6, -porch);
        redWin(F, c + o * (L / 2 - 1.9), h - 1.9, h - 1.2, 0.7, -porch);
      }
      m.win(F, c - 1.3, 0.25, c + 1.3, 3.4, { slot: door, d: -porch, sw: 0.3, sd: 0.2, sc: '#8e8a84', depth: 0.4, bars: [2, 1], barCol: red, sill: false, seed: 4 });
      m.sign(F, c - 1.9, 3.85, c + 1.9, 4.85, -porch + 0.05, { text: '同濟醫院', face: 'bold', fg: '#d8b050', bg: '#2a2220', glow: 0.6, pad: 0.12 });
      if (p.label && h - 0.95 > 5.4) m.sign(F, c - 2.2, 5.0, c + 2.2, Math.min(5.7, h - 0.95), -porch + 0.05, { text: p.label, face: 'serif', fg: '#d8b050', bg: '#3a2420', glow: 0.5, pad: 0.15 });
      m.spill(F, c, 4.5, -1, '#ffc890', 18, 12);
    } else {
      for (const o of [-1, 0, 1]) redWin(F, c + o * L * 0.3, 0.1, 3.3, 0.9);
      m.hood(F, 0.8, L - 0.8, 3.8, 1.4, 0.8, tile, 0, 0.2);
    }
    // courtyard walls between halls
    if (i < n - 1) for (const q of [subFrame(R, HD, 0, 0, gap), subFrame(Lf, -gap, 0, 0, gap)]) {
      m.w(0.08); bx(g, q, 0, m.sk, gap, 4.2, -0.4, -0.1, BACK);
      m.s('clay', tile, 0.03); bx(g, q, 0, 4.2, gap, 4.45, -0.55, 0.05, TOPCAP | UNDER | BACK);
      if (!lod) { m.s('paint', red, 0.08); annulus(g, q, gap / 2, 2.3, 0.6, 0.15, 14, -0.1, 0.1); m.s('paint', '#2e2624', 0.1); disc(g, q, gap / 2, 2.3, 0.6, 14, -0.07); }
    }
  }
  if (lod === 2) return;
  // covered walk along the street flank
  const a = sg > 0 ? W2(f, W - 0.2, -1) : W2(f, 0.2, -D + 1), b = sg > 0 ? W2(f, W - 0.2, -D + 1) : W2(f, 0.2, -1);
  const q = frameBetween(a, b, gy), np = Math.round(q.len / 3.6), st = q.len / np;
  m.wash(0, 1.0);
  m.hood(q, 0, q.len, 3.3, WALK + 0.3, 1.0, tile, -WALK + 0.1, 0.8);
  m.s('timber', '#3a2a26', 0.1);
  for (let i = 0; i <= np; i++) bx(g, q, i * st - 0.13, m.sk, i * st + 0.13, 3.3, -0.4, -0.14, BACK);
  bx(g, q, 0, 3.0, q.len, 3.28, -0.4, -0.14, UNDER | BACK);
  if (!lod) { m.s('paving', '#8a5a50', 0.04); hz(g, q, 0, q.len, 0.1, -WALK, 0.2); for (let i = 0; i < np; i += 2) m.lamp(q, (i + 0.5) * st, 3.25, -1.5, 0.3); for (let i = 2; i < np; i += 5) m.spill(q, i * st, 3, -1.2, '#ffc890', 10, 10); }
}
