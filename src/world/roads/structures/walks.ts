// Pedestrian overhead bridges, footbridges, stairs, lift towers and covered linkways.
import { fixture, litFixtures, spread } from '../kit/fixture';
import { frameAt, hash } from '../kit/geom';
import type { MeshBuilder } from '../kit/mesh';
import type { WalkEdge } from '../kit/types';
import { runs, SG, thin, touches, type Build } from './decks';
import { drawLook, drawLookPier, sweep } from './footbridges';
import { P, stations, type Sta } from './model';
import { beam, block, card, column, quad, ribbon, taper } from './shape';
import type { Access, Crossing, Span } from './spans';

type V = number[];
const STEEL = 0xb8bcbc;

/** Two-sided strip between two point pairs along a run of sections. */
function walls(m: MeshBuilder, r: Sta[], o: number, y0: number, y1: number) {
  ribbon(m, r, (i) => [P(r[i], o, y0), P(r[i], o, y1)], 1, 0);
  ribbon(m, r, (i) => [P(r[i], o, y0), P(r[i], o, y1)], -1, 0);
}
function slab(m: MeshBuilder, r: Sta[], hw: number, top: number, bot: number, sides = true) {
  ribbon(m, r, (i) => [P(r[i], -hw, top), P(r[i], hw, top)], 0, 1);
  if (sides) for (const sg of SG) ribbon(m, r, (i) => [P(r[i], sg * hw, bot), P(r[i], sg * hw, top)], sg, 0, 0.85, 1);
}

/** Curved LTA canopy. */
function canopy(m: MeshBuilder, r: Sta[], hw: number, y: number, rise: number, segs: number, glow = false) {
  const at = (s: Sta, k: number, d = 0) => { const t = (k / segs) * 2 - 1; return P(s, t * hw, y + rise * (1 - t * t) + d); };
  for (let k = 0; k < segs; k++) ribbon(m, r, (i) => [at(r[i], k), at(r[i], k + 1)], (2 * k + 1) / segs - 1, 1, 1, 1, (k * 2 * hw) / segs);
  m.use('paint', 0xe4e4e0, 0.7);
  for (let k = 0; k < segs; k++) ribbon(m, r, (i) => [at(r[i], k, -0.08), at(r[i], k + 1, -0.08)], 0, -1);
  if (glow) { m.use('nightGlow', 0xfff1dc, 1, 4); ribbon(m, r, (i) => [P(r[i], -0.1, y + rise - 0.12), P(r[i], 0.1, y + rise - 0.12)], 0, -1); }
}

function railLine(b: Build, a: V, c: V, tint: number) {
  const up = (p: V, h: number) => [p[0], p[1] + h, p[2]];
  b.m.use('paint', tint);
  beam(b.m, up(a, 1.05), up(c, 1.05), 0.07, 0.07, 3);
  if (b.lod) return;
  b.near.use('paint', tint, 0.9);
  for (const h of [0.4, 0.72]) beam(b.near, up(a, h), up(c, h), 0.04, 0.04, 3);
  const n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / 2));
  for (let i = 0; i <= n; i++) { const t = i / n; beam(b.near, [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t], [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t + 1.05, a[2] + (c[2] - a[2]) * t], 0.06, 0.06, 3); }
}

export function drawCrossing(b: Build, C: Crossing) {
  const { ctx, m, lod } = b;
  if (C.st && ctx.clear.skipped(C.st)) return;
  if (C.spans.some((s) => ctx.clear.isReplaced(s.w.geo))) return;
  const main = C.spans.reduce((a, s) => (s.cum[s.cum.length - 1] > a.cum[a.cum.length - 1] ? s : a));
  if (!ctx.clear.empty) {
    const f = frameAt(main.pts, main.cum, main.cum[main.cum.length - 1] / 2);
    if (ctx.clear.blocked('cut', f.x, f.z, 1, f.y - 1, f.y + 3) || ctx.clear.blocked('walks', f.x, f.z, 1, f.y - 1, f.y + 3)) return;
  }
  const tint = [0xe6e4dc, 0xc9ced0, 0xd8d0c0, 0xb9c6c4][C.seed % 4];
  for (const sp of C.spans) if (touches(ctx, sp.pts, 12) && !drawLook(b, C, sp, tint)) drawSpan(b, C, sp, tint);
  for (const p of C.piers) {
    if (!ctx.owns(p.x, p.z) || (!ctx.clear.empty && ctx.clear.blocked('props', p.x, p.z, 0.6, p.y0, p.y1))) continue;
    if (drawLookPier(b, C, p)) continue;
    if (C.kind === 'foot') {
      m.use('concreteWeathered');
      const o = Math.max(0.3, p.hw - 0.6);
      if (o > 1 && lod === 0) for (const sg of SG) block(m, p.x + p.dz * o * sg, p.z - p.dx * o * sg, p.dx, p.dz, 0.25, 0.25, p.y0, p.y1, 0, 0.6);
      else block(m, p.x, p.z, p.dx, p.dz, 0.25, o, p.y0, p.y1, 0, 0.6);
      if (lod === 0 && o > 1) block(m, p.x, p.z, p.dx, p.dz, 0.28, p.hw * 0.9, p.y1 - 0.4, p.y1 + 0.02, 2, 0.6);
    } else {
      m.use('concrete');
      block(m, p.x, p.z, p.dx, p.dz, 0.45, 0.55, p.y0, p.y1 - 0.5, 0, 0.6);
      if (lod < 2) taper(m, p.x, p.z, p.dx, p.dz, 0.45, 0.55, p.y1 - 0.6, 0.5, p.hw * 0.8, p.y1 + 0.05, 2);
    }
  }
  for (const a of C.access) if (ctx.owns(a.x, a.z) && !(!ctx.clear.empty && ctx.clear.blocked('props', a.x, a.z, 2, a.g, a.y))) drawAccess(b, C, a, tint);
}

function drawSpan(b: Build, C: Crossing, sp: Span, tint: number) {
  const { ctx, m, near, lod } = b, hw = sp.hw, D = C.depth;
  const sta = stations(ctx.city, sp.pts, sp.cum, 8);
  if (sta.length < 2) return;
  const L = sp.cum[sp.cum.length - 1];

  if (sp.stairs) {
    runs(ctx, sta, () => true, (r) => {
      for (let i = 0; i + 1 < r.length; i++) flight(b, P(r[i], 0), P(r[i + 1], 0), Math.min(hw, 1.6), sp.w.covered || C.roof, tint);
    });
    if (lod === 0 && (sp.w.covered || C.roof) && litFixtures(ctx)) for (const t of spread(L, 14)) {
      const f = frameAt(sp.pts, sp.cum, t * L);
      if (ctx.owns(f.x, f.z)) fixture(ctx, f.x, f.y + 2.3, f.z, 0xfff1dc, 10, 0.9);
    }
    return;
  }

  runs(ctx, sta, () => true, (r0) => {
    const r = thin(r0, [10, 24, 60][lod], [0.05, 0.15, 0.5][lod]);
    // deck body
    m.use(C.kind === 'foot' ? 'concreteWeathered' : 'paint', C.kind === 'foot' ? 0xffffff : tint);
    if (lod < 2) {
      for (const sg of SG) ribbon(m, r, (i) => [P(r[i], sg * hw, -D * 0.6), P(r[i], sg * hw, 0.2)], sg, 0, 0.85, 1);
      if (lod === 0) for (const sg of SG) ribbon(m, r, (i) => [P(r[i], sg * (hw - 0.35), -D), P(r[i], sg * hw, -D * 0.6)], sg, -1, 0.6, 0.75);
    } else for (const sg of SG) walls(m, r, sg * hw, -D, 0.9);
    if (lod === 2 && !C.roof) { ribbon(m, r, (i) => [P(r[i], -hw), P(r[i], hw)], 0, 1); return; }
    const inset = lod === 0 ? 0.35 : 0;
    if (lod < 2) {
      ribbon(m, r, (i) => [P(r[i], -hw + inset, lod ? -D * 0.6 : -D), P(r[i], hw - inset, lod ? -D * 0.6 : -D)], 0, -1, 0.55, 0.55);
      m.use(sp.w.kind === 'cycleway' ? 'cycleTrack' : C.kind === 'foot' ? (sp.w.kind === 'path' || /timber|wood/.test(sp.w.surface ?? '') ? 'timber' : 'granite') : 'tile', 0xd8d0c8);
      slab(m, r, hw - 0.05, 0, 0, false);
    }
    if (C.kind === 'enclosed' && lod < 2) {
      m.use('glassOpaque', 0xd0e0e8);
      for (const sg of SG) walls(m, r, sg * (hw - 0.05), 0.9, 3.2);
      m.use('paint', tint);
      for (const sg of SG) walls(m, r, sg * hw, 0.2, 0.95);
    } else if (lod === 0) {
      m.use('paint', C.kind === 'foot' ? STEEL : tint);
      for (const sg of SG) {
        const o = sg * (hw - 0.05);
        ribbon(m, r, (i) => [P(r[i], o - 0.05, 1.15), P(r[i], o + 0.05, 1.15)], 0, 1);
        walls(m, r, o, 1.07, 1.15);
        if (C.kind === 'poh') {
          // perforated-panel look: lower infill and slim bars
          m.use('paint', tint, 0.95); walls(m, r, o, 0.2, 0.55);
        }
        near.use('paint', C.kind === 'foot' ? STEEL : tint);
        for (const y of C.kind === 'poh' ? [0.8] : [0.45, 0.68, 0.9]) walls(near, r, o, y, y + 0.04);
        if (C.kind === 'poh' && b.fine) for (let i = 0; i + 1 < r0.length; i++) {
          const A = r0[i], B = r0[i + 1], n = Math.ceil((B.s - A.s) / 0.6);
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n, pa = P(A, o, 0.55), pb = P(B, o, 0.55);
            const x = pa[0] + (pb[0] - pa[0]) * t, y = pa[1] + (pb[1] - pa[1]) * t, z = pa[2] + (pb[2] - pa[2]) * t;
            card(near, [x - A.dx * 0.03, y, z - A.dz * 0.03], [x + A.dx * 0.03, y, z + A.dz * 0.03], 0.52);
          }
        }
      }
    } else if (lod === 1) {
      m.use('paint', C.kind === 'foot' ? 0x9a9c9c : tint, 0.9);
      for (const sg of SG) walls(m, r, sg * hw, 0.2, C.kind === 'poh' ? 0.75 : 0.55);
    }
    // roof
    if (C.roof) {
      const y = C.kind === 'enclosed' ? 3.3 : 2.75;
      if (C.kind === 'enclosed') { m.use('paint', tint); slab(m, r, hw + 0.1, y + 0.3, y); return; }
      m.use('roofing', C.seed % 3 === 0 ? 0x9fb0b8 : 0xe8e8e8);
      if (lod === 2) { ribbon(m, r, (i) => [P(r[i], -hw - 0.2, y), P(r[i], hw + 0.2, y)], 0, 1); return; }
      canopy(m, r, hw + 0.3, y, 0.45, lod === 0 ? 4 : 2, true);
      if (lod === 0) for (const sg of SG) { m.use('paint', tint); ribbon(m, r, (i) => [P(r[i], sg * (hw + 0.3), y - 0.2), P(r[i], sg * (hw + 0.3), y + 0.02)], sg, 0); }
    } else if (lod === 0) {
      near.use('nightGlow', 0xffd9a8, 1, 3);
      for (const sg of SG) ribbon(near, r, (i) => [P(r[i], sg * (hw - 0.08), 1.02), P(r[i], sg * (hw - 0.08), 1.06)], -sg, 0);
    }
  });

  // posts
  if (lod < 2) {
    const step = lod === 0 ? (C.roof ? 3 : 2.4) : 9, n = Math.max(1, Math.round(L / step));
    for (let i = 0; i <= n; i++) {
      const f = frameAt(sp.pts, sp.cum, (L * i) / n);
      if (!ctx.owns(f.x, f.z) || (lod === 1 && !C.roof)) continue;
      const tgt = (C.roof ? m : near).use('paint', C.kind === 'foot' ? STEEL : tint);
      for (const sg of SG) { const o = sg * (hw - 0.06); block(tgt, f.x + f.dz * o, f.z - f.dx * o, f.dx, f.dz, C.roof ? 0.07 : 0.04, C.roof ? 0.07 : 0.04, f.y, f.y + (C.kind === 'enclosed' ? 3.3 : C.roof ? 2.85 : 1.1), 0); }
    }
  }
  // joints and ends
  for (const k of [0, 1]) {
    const s = sta[k ? sta.length - 1 : 0];
    if (!ctx.owns(s.x, s.z) || lod === 2) continue;
    if (sp.joined[k] || sp.attached & (1 << k)) {
      m.use('concrete');
      block(m, s.x, s.z, s.dx, s.dz, hw, hw, s.y - D * 0.6, s.y - 0.04, 3, 0.7);
      if (C.roof && sp.attached & (1 << k) && !sp.joined[k]) { m.use('roofing'); block(m, s.x, s.z, s.dx, s.dz, hw + 0.3, hw + 0.3, s.y + 2.6, s.y + 2.78, 3); }
    } else {
      const dir = k ? 1 : -1;
      m.use('concreteWeathered');
      const lowY = s.y - s.g < 1.5 ? s.g - 0.4 : s.y - D;
      quad(m, [s.x - s.lx * hw, lowY, s.z - s.lz * hw], [s.x + s.lx * hw, lowY, s.z + s.lz * hw], P(s, hw, 0), P(s, -hw, 0), s.dx * dir, 0, s.dz * dir);
      if (s.y - s.g >= 1.5 && !ctx.city.buildingAt(s.x + s.dx * dir * 1.5, s.z + s.dz * dir * 1.5)) railLine(b, P(s, -hw), P(s, hw), tint);
      else if (s.y - s.g < 1.5 && s.y - s.g > 0.2) {
        m.use('concrete');
        const o = (l: number) => [s.x + s.dx * dir * 2.5 + s.lx * l, s.g - 0.1, s.z + s.dz * dir * 2.5 + s.lz * l];
        quad(m, P(s, -hw), P(s, hw), o(hw), o(-hw), 0, 1, 0);
      }
    }
  }
  if (litFixtures(ctx) && C.roof) {
    // the strip under the canopy lights the whole deck
    for (const t of spread(L, 14)) {
      const f = frameAt(sp.pts, sp.cum, t * L);
      if (ctx.owns(f.x, f.z)) fixture(ctx, f.x, f.y + 2.6, f.z, 0xfff0dc, 13);
    }
  } else if (C.kind !== 'foot' || L > 20) {
    const n = Math.max(1, Math.round(L / 24));
    for (let i = 0; i < n; i++) {
      const f = frameAt(sp.pts, sp.cum, ((i + 0.5) * L) / n);
      if (ctx.owns(f.x, f.z)) ctx.light({ x: f.x, y: f.y + 2.4, z: f.z, color: 0xfff0dc, intensity: 0.8, radius: 12, kind: C.roof ? 'arcade' : 'street' });
    }
  }
  if (C.kind === 'poh' && lod < 2 && L > 14 && hash(C.seed, 3) < 0.6) runs(ctx, sta, () => true, (r0) => {
    const r = thin(r0, 30, 0.15);
    for (const sg of SG) b.drapes.push({ species: 'bougainvillea-drape', points: r.map((s) => P(s, sg * (hw + 0.12), 0.35) as [number, number, number]), opts: { flip: sg < 0, seed: C.seed + sg } });
  });
}

/** Straight run of steps from a to c. */
function flight(b: Build, a: V, c: V, hw: number, roof: boolean, tint: number) {
  const { m, near, lod } = b;
  const dx = c[0] - a[0], dz = c[2] - a[2], L = Math.hypot(dx, dz);
  if (L < 0.3) return;
  const ux = dx / L, uz = dz / L, H = c[1] - a[1];
  const at = (t: number, o: number, h = 0, y = a[1] + H * t): V => [a[0] + dx * t + uz * o, y + h, a[2] + dz * t - ux * o];
  m.use('concrete');
  if (lod === 0 && Math.abs(H) > 0.2) {
    const n = Math.max(1, Math.round(Math.abs(H) / 0.17));
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, y = a[1] + (H * (i + 0.5)) / n;
      quad(m, at(t0, -hw, 0, y), at(t0, hw, 0, y), at(t1, hw, 0, y), at(t1, -hw, 0, y), 0, 1, 0);
      const t = H > 0 ? t0 : t1, dir = H > 0 ? -1 : 1;
      quad(m, at(t, -hw, -0.25, y), at(t, hw, -0.25, y), at(t, hw, 0, y), at(t, -hw, 0, y), ux * dir, 0, uz * dir, undefined, [0.6, 0.6, 0.95, 0.95]);
    }
  } else quad(m, at(0, -hw), at(0, hw), at(1, hw), at(1, -hw), 0, 1, 0);
  for (const sg of SG) { quad(m, at(0, sg * hw, -0.4), at(1, sg * hw, -0.4), at(1, sg * hw, 0.15), at(0, sg * hw, 0.15), uz * sg, 0, -ux * sg); }
  quad(m, at(0, -hw, -0.4), at(0, hw, -0.4), at(1, hw, -0.4), at(1, -hw, -0.4), 0, -1, 0, undefined, [0.6, 0.6, 0.6, 0.6]);
  if (lod === 2) return;
  for (const sg of SG) railLine(b, at(0, sg * (hw - 0.05)), at(1, sg * (hw - 0.05)), tint);
  if (!roof) return;
  m.use('roofing');
  const w = hw + 0.25, y = 2.6;
  quad(m, at(0, -w, y), at(0, w, y), at(1, w, y), at(1, -w, y), 0, 1, 0);
  m.use('paint', 0xe4e4e0, 0.7);
  quad(m, at(0, -w, y - 0.07), at(0, w, y - 0.07), at(1, w, y - 0.07), at(1, -w, y - 0.07), 0, -1, 0);
  if (lod) return;
  m.use('paint', tint);
  for (const t of [0.05, 0.95]) for (const sg of SG) { const p = at(t, sg * hw); block(m, p[0], p[2], ux, uz, 0.06, 0.06, p[1] - 0.1, p[1] + y, 0); }
  near.use('nightGlow', 0xfff1dc, 1, 3);
  quad(near, at(0.2, -0.08, y - 0.1), at(0.2, 0.08, y - 0.1), at(0.8, 0.08, y - 0.1), at(0.8, -0.08, y - 0.1), 0, -1, 0);
}

function drawAccess(b: Build, C: Crossing, a: Access, tint: number) {
  const { m, near, lod, ctx } = b, { x, y, z, g, dx, dz } = a;
  if (a.kind === 'lift') {
    const h = 1.4, top = y + 3.6;
    m.use('glassOpaque', 0xc8dade);
    block(m, x, z, dx, dz, h - 0.05, h - 0.05, g - 0.3, top, 0, 0.8);
    m.use('paint', 0xd8dad8);
    block(m, x, z, dx, dz, h + 0.15, h + 0.15, top, top + 0.4, 3);
    gangway(b, C, a, tint, true);
    if (lod === 2) return;
    m.use('paint', 0xc0c4c6);
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) block(m, x + dx * h * i + dz * h * j, z + dz * h * i - dx * h * j, dx, dz, 0.1, 0.1, g - 0.3, top, 0);
    for (let k = g + 3; k < top - 0.5; k += lod ? 20 : 3.1) block(m, x, z, dx, dz, h, h, k, k + 0.12, 0);
    m.use('graniteDark'); block(m, x, z, dx, dz, h + 0.02, h + 0.02, g - 0.3, g + 0.35, 1, 0.7);
    // door and lit car
    m.use('steel'); block(m, x + dx * (h - 0.03), z + dz * (h - 0.03), dx, dz, 0.03, 0.6, g, g + 2.3, 0);
    const lit = lod ? m : near;
    lit.use('nightGlow', 0xdfeeff, 1, 1.5);
    for (const k of [g + 2.6, y + 2.5]) block(lit, x, z, dx, dz, h - 0.03, h - 0.03, k, k + 0.12, 0);
    if (litFixtures(ctx)) fixture(ctx, x + dx * (h + 0.8), g + 2.6, z + dz * (h + 0.8), 0xdfeeff, 9, 0.8);
    return;
  }
  if (a.kind === 'ramp' || a.kind === 'steps') {
    const c = [x + dx * a.run, ctx.city.ground(x + dx * a.run, z + dz * a.run), z + dz * a.run];
    if (a.kind === 'ramp') {
      const o = (p: V, l: number, h: number) => [p[0] + dz * l, p[1] + h, p[2] - dx * l], s = [x, y, z];
      m.use('granite');
      quad(m, o(s, -a.hw, 0), o(s, a.hw, 0), o(c, a.hw, 0.02), o(c, -a.hw, 0.02), 0, 1, 0);
      m.use('concreteWeathered');
      for (const sg of SG) quad(m, o(s, sg * a.hw, g - y - 0.4), o(c, sg * a.hw, -0.4), o(c, sg * a.hw, 0.02), o(s, sg * a.hw, 0), dz * sg, 0, -dx * sg);
    } else flight(b, [x, y, z], c, a.hw, false, tint);
    return;
  }
  // switchback stair: down, across the landing, back
  gangway(b, C, a, tint, false);
  const flips = a.y - g > 4.2 ? 3 : 2, fall = (y - g) / flips, lane = 2.4 * a.flights;
  const at = (s: number, o: number, h: number): V => [x + dx * s + dz * o, h, z + dz * s - dx * o];
  const lead = 1.3;
  m.use('concrete');
  const lp = at(0.4, 0, 0); block(m, lp[0], lp[2], dx, dz, 1.0, a.hw, y - 0.45, y - 0.03, 3, 0.7);
  for (let i = 0; i < flips; i++) {
    const fwd = i % 2 === 0, o = i % 2 ? lane : 0, h0 = y - fall * i, h1 = h0 - fall;
    const s0 = fwd ? lead : lead + a.run, s1 = fwd ? lead + a.run : lead;
    flight(b, at(s0, o, h0), at(s1, o, h1), a.hw, C.roof, tint);
    // one light for each pair of covered flights
    if (C.roof && i % 2 === 0 && lod === 0 && litFixtures(ctx)) { const q = at((s0 + s1) / 2, o, (h0 + h1) / 2 + 2.3); fixture(ctx, q[0], q[1], q[2], 0xfff1dc, 10, 0.9); }
    if (i < flips - 1) {
      const p = at(s1 + (fwd ? 1 : -1), lane / 2, 0);
      m.use('concrete'); block(m, p[0], p[2], dx, dz, 1, 1.2 + a.hw, h1 - 0.4, h1, 3, 0.7);
      block(m, p[0], p[2], dx, dz, 0.25, 0.25, g - 0.3, h1 - 0.4, 0, 0.6);
    }
  }
}

/** Covered linkway along a ground-level walk. */
export function drawLinkway(b: Build, w: WalkEdge) {
  const { ctx, m, near, lod } = b, city = ctx.city;
  if (lod === 2 || w.owner !== 'structures' || w.grade !== 'ground') return;
  const cum = city.walkCum[w.id], L = cum[cum.length - 1];
  if (L < 4 || ctx.clear.isReplaced(w.geo) || !touches(ctx, w.pts, 10)) return;
  const sta = stations(city, w.pts, cum, 4);
  const high = /MRT|hospital/i.test(w.name ?? '');
  const H = high ? 4 : 2.8, hw = 1.3;
  const ok = sta.map((s) => {
    if (city.buildingAt(s.x, s.z) || !city.isLandFast(s.x, s.z)) return false;
    if (!ctx.clear.empty && (ctx.clear.blocked('walks', s.x, s.z, 1.2, s.y, s.y + H) || ctx.clear.blocked('cut', s.x, s.z, 1, s.y - 1, s.y + H) || ctx.clear.blocked('props', s.x, s.z, 1, s.y, s.y + H))) return false;
    for (const h of city.nearEdges(s.x, s.z, 14, (e) => e.grade !== 'tunnel')) if (h.dist < h.edge.width / 2 + (h.edge.kind === 'service' ? 0.3 : hw) && h.y < s.y + H + 1.5 && h.y > s.y - 4) return false;
    return true;
  });
  // sit on the footway; the mapped height already includes kerbs
  for (const s of sta) s.y = Math.max(s.g, Math.min(s.y, s.g + 0.4)) + 0.03;
  // LTA covered linkway: a near-flat roof falling 3 degrees to a single row of columns, at most 6 m apart
  const rich = lod === 0 && (ctx.quality === 'high' || ctx.quality === 'ultra');
  const [roofTint, frame] = LINKWAYS[Math.abs(Math.round(w.pts[0] / 150) * 7 + Math.round(w.pts[2] / 150) * 3) % LINKWAYS.length];
  const W = hw + 0.15, post = 1.15, fall = 0.052, T = 0.16;
  const roofY = (o: number) => H + T + (W - o) * fall;
  runs(ctx, sta, (_s, _t, i) => ok[i] && ok[i + 1], (r0, i0) => {
    const r = thin(r0, lod ? 30 : rich ? 12 : 20, lod ? 0.3 : rich ? 0.1 : 0.15);
    m.use('paintedMetal', roofTint);
    sweep(m, r, 1, [[W, roofY(W)], [-W, roofY(-W)]]);
    const own = litFixtures(ctx);
    if (own) {
      const a = r0[0].s, len = r0[r0.length - 1].s - a;
      for (const t of spread(len, high ? 16 : 14)) {
        const f = frameAt(w.pts, cum, a + len * t), g = city.ground(f.x, f.z), y = Math.max(g, Math.min(f.y, g + 0.4)) + 0.03;
        fixture(ctx, f.x, y + H - 0.4, f.z, 0xfff1dc, high ? 15 : 13);
      }
    }
    if (lod > 0) {
      if (ctx.quality !== 'high' && ctx.quality !== 'ultra') return;
      m.use('paintedMetal', frame);
      for (const sg of SG) ribbon(m, r, (i) => [P(r[i], sg * W, roofY(sg * W) - T), P(r[i], sg * W, roofY(sg * W))], sg, 0);
      return;
    }
    m.use('paint', 0xdcdcd8, 0.8);
    sweep(m, r, 1, [[-W, roofY(-W) - T], [W, roofY(W) - T]], 0.8, 0.8);
    // fascia on both edges, the gutter behind the low one
    m.use('paintedMetal', frame);
    for (const sg of SG) ribbon(m, r, (i) => [P(r[i], sg * W, roofY(sg * W) - T), P(r[i], sg * W, roofY(sg * W) + 0.03)], sg, 0, 0.85, 1);
    if (rich) {
      m.use('paint', 0x505458);
      ribbon(m, r, (i) => [P(r[i], W - 0.25, roofY(W - 0.25) + 0.01), P(r[i], W - 0.05, roofY(W - 0.05) + 0.01)], 0, 1);
    }
    // longitudinal beam over the columns
    m.use('paintedMetal', frame);
    sweep(m, r, 1, [[post - 0.08, roofY(post) - T - 0.2], [post + 0.08, roofY(post) - T - 0.2], [post + 0.08, roofY(post) - T]], 0.8, 0.8);
    ribbon(m, r, (i) => [P(r[i], post - 0.08, roofY(post) - T - 0.2), P(r[i], post - 0.08, roofY(post) - T)], -1, 0, 0.8, 0.8);
    m.use('pavers');
    slab(m, r, 1.2, 0, -0.3, rich);
    for (const [s, dir, end] of [[r0[0], -1, i0 === 0 || !ok[i0 - 1]], [r0[r0.length - 1], 1, i0 + r0.length >= sta.length || !ok[i0 + r0.length]]] as const) {
      if (!end) continue;
      m.use('paintedMetal', frame);
      quad(m, P(s, -W, roofY(-W) - T), P(s, W, roofY(W) - T), P(s, W, roofY(W)), P(s, -W, roofY(-W)), s.dx * dir, 0, s.dz * dir);
    }
    const a = r0[0].s, len = r0[r0.length - 1].s - a, n = Math.max(1, Math.ceil(len / 6));
    for (let i = 0; i <= n; i++) {
      const f = frameAt(w.pts, cum, a + (len * i) / n), g = city.ground(f.x, f.z), y = Math.max(g, Math.min(f.y, g + 0.4)) + 0.03;
      const Q = (o: number, h: number, t = 0) => [f.x + f.dz * o + f.dx * t, y + h, f.z - f.dx * o + f.dz * t];
      const [x, , z] = Q(post, 0), top = roofY(post) - T;
      m.use('paintedMetal', frame);
      block(m, x, z, f.dx, f.dz, 0.09, 0.09, y - 0.3, y + top, 0, 0.75);
      // cantilever arm
      near.use('paintedMetal', frame);
      beam(near, Q(post, top - 0.08), Q(-W + 0.1, roofY(-W + 0.1) - T - 0.06), 0.12, rich ? 0.14 : 0.12, rich ? 3 : 2);
      if (rich) {
        near.use('steelDark');
        block(near, x, z, f.dx, f.dz, 0.15, 0.15, y - 0.1, y + 0.03, 1);
        for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const q = Q(post + u * 0.12, 0, v * 0.12); block(near, q[0], q[2], f.dx, f.dz, 0.015, 0.015, y + 0.03, y + 0.06, 1); }
        near.use('paintedMetal', frame);
        beam(near, Q(post, top - 0.6), Q(post - 0.6, roofY(post - 0.6) - T - 0.1), 0.07, 0.07, 3);
        // standing seams
        near.use('paintedMetal', roofTint);
        for (let t = 0.8; t < len / n - 0.3 && i < n; t += 0.8) {
          const e = frameAt(w.pts, cum, a + (len * i) / n + t), eg = city.ground(e.x, e.z), ey = Math.max(eg, Math.min(e.y, eg + 0.4)) + 0.03;
          const E = (o: number, h: number) => [e.x + e.dz * o, ey + roofY(o) + h, e.z - e.dx * o];
          quad(near, E(W - 0.3, 0), E(-W, 0), E(-W, 0.035), E(W - 0.3, 0.035), e.dx, 0, e.dz);
        }
      }
      // downpipe beside the column
      if (i % (rich ? 2 : 4) === 1) {
        near.use('paintedMetal', 0x8a8e90);
        const d = Q(post, 0, 0.16);
        block(near, d[0], d[2], f.dx, f.dz, 0.045, 0.045, y, y + top, 0);
      }
      if (i < n) {
        const e = frameAt(w.pts, cum, a + (len * (i + 0.5)) / n), eg = city.ground(e.x, e.z), ey = Math.max(eg, Math.min(e.y, eg + 0.4)) + roofY(0) - T + 0.02;
        near.use('nightGlow', 0xfff1dc, 1, 4);
        if (rich) block(near, e.x, e.z, e.dx, e.dz, 0.6, 0.08, ey - 0.05, ey, 2);
        else { const c = (u: number, v: number) => [e.x + e.dx * u + e.dz * v, ey - 0.05, e.z + e.dz * u - e.dx * v]; quad(near, c(-0.6, -0.08), c(0.6, -0.08), c(0.6, 0.08), c(-0.6, 0.08), 0, -1, 0); }
      }
      if (!own && (i % 4 === 1 || (n < 2 && i === 0))) ctx.light({ x: f.x, y: y + H - 0.4, z: f.z, color: 0xfff1dc, intensity: 0.6, radius: 10, kind: 'arcade' });
    }
  });
}

/** Roof and frame greys of covered linkways, shared across a neighbourhood. */
const LINKWAYS: [number, number][] = [[0xc8cacc, 0x9a9ea2], [0xd4d4d2, 0xa8acae], [0xbcbec0, 0x8e9296]];

/** Short level link from the deck end to a stair or lift landing. */
function gangway(b: Build, C: Crossing, a: Access, tint: number, rails: boolean) {
  const { m, lod } = b, { x, y, z } = a, p = a.span.pts, n = p.length;
  const e = Math.hypot(p[0] - x, p[2] - z) > Math.hypot(p[n - 3] - x, p[n - 1] - z) ? p.slice(-3) : p.slice(0, 3), gl = Math.hypot(e[0] - x, e[2] - z);
  if (gl < (rails ? 2 : 2.2)) return;
  const gx = (e[0] - x) / gl, gz = (e[2] - z) / gl, mx = (x + e[0]) / 2, mz = (z + e[2]) / 2;
  m.use('concrete'); block(m, mx, mz, gx, gz, gl / 2, 1.15, y - 0.5, y - 0.05, 3, 0.7);
  if (C.roof) { m.use('roofing'); block(m, mx, mz, gx, gz, gl / 2, 1.35, y + 2.6, y + 2.74, 3); }
  if (rails && lod < 2) for (const sg of SG) railLine(b, [x + gz * sg * 1.1, y, z - gx * sg * 1.1], [e[0] + gz * sg * 1.1, y, e[2] - gx * sg * 1.1], tint);
}
