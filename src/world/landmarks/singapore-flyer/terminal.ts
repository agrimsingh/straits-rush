// Three stepped terraces around the courtyard.
import { offsetRing, SignAtlas, type MeshBuilder, type Surf, type Vec2, type Vec3 } from '../_kit/kit';
import { bench, bollard, lampPost, nearRun, onPath } from './facade';
import { FRONT_HIDE, frontCovers } from './flyer-light-front';
import { apronRing, FORECOURT, LEVELS, radial, SIGN_BED } from './layout';
import { M } from './palette';
import { COURTYARD, TIERS } from './plan';
import { arcWall, band, blk, cube, face, moulding, pane, rail, rod, strip, type BandPt } from './shapes';
import {
  ARC, bay, BEDS, BOLLARDS, COLUMNS, dist, DOWNLIGHTS, floorY, FORE_BEDS, FORE_BOLLARDS, FRONT, G, H, HALL_DEPTH, HALL_RUN, HALL_Y, HALLP,
  hash, HEAD, LAMPS, N, NEXT, O, Path, ROOF, RUNS, runs, SIGN_HALF, soffitY, toward, v3, type Kind, type P2, type R2, type RoofItem,
} from './site';

const up = (r: readonly Vec2[], y: number): Vec3[] => r.map((p) => v3(p, y));
const inner = (b: MeshBuilder, s: Surf, r: R2, y0: number, y1: number) => strip(b, s, up(r, y1), up(r, y0));
const outer = (b: MeshBuilder, s: Surf, r: R2, y0: number, y1: number) => strip(b, s, up(r, y0), up(r, y1));
const top = (b: MeshBuilder, s: Surf, o: readonly Vec2[], i: readonly Vec2[], y: number, closed = true) => strip(b, s, up(o, y), up(i, y), closed);
const under = (b: MeshBuilder, s: Surf, o: readonly Vec2[], i: readonly Vec2[], y: number, closed = true) => strip(b, s, up(i, y), up(o, y), closed);
const loop = (n: number) => Array.from({ length: n + 1 }, (_, i) => i % n);
/** Every other vertex of an open run, keeping both ends. */
const half = <T>(a: readonly T[]) => a.filter((_, i) => i % 2 === 0 || i === a.length - 1);
/** Colonnade piers, soffit ribs and downlights that give way to the night frontage. */
const frontHides = (b: MeshBuilder, p: Vec2, fn: () => void) => { if (frontCovers(p[0], p[1])) b.shade({ phase: FRONT_HIDE }, fn); else fn(); };
const KIND: Record<Kind, Surf> = { glass: M.glass, wall: M.wall, louvre: M.louvre, hall: M.lobby, wrap: M.wrap };

/** Flat band facing up (o→i) or down (i→o); v measures depth from o. */
function flat(b: MeshBuilder, s: Surf, o: R2, i: R2, y: number, idx: number[], U: number[], down = false) {
  band(b, s, idx.map((j, k): BandPt => {
    const A: Vec3 = v3(o[j], y), B: Vec3 = v3(i[j], y), d = dist(o[j], i[j]);
    return down ? { a: B, b: A, u: U[k], va: d, vb: 0 } : { a: A, b: B, u: U[k], va: 0, vb: d };
  }), down ? -1 : 1);
}

function terrace(b: MeshBuilder, t: number, o: R2, i: R2) {
  band(b, t === 2 ? M.roofTop : M.terrace, loop(o.length).map((k): BandPt => ({ a: v3(o[k], LEVELS[t]), b: v3(i[k], LEVELS[t]), u: 0, va: 0, vb: dist(o[k], i[k]), across: true })), 1);
}

export function buildTerminal(b: MeshBuilder) {
  if (b.lod === 2) { far(b); return; }
  const near = b.lod === 0, cut = <T>(a: readonly T[]): T[] => (near ? a.slice() : half(a));
  const ring = (r: R2) => (near ? r : r.filter((_, i) => i % 2 === 0));
  const signs = near ? SignAtlas.create([
    { text: 'SINGAPORE FLYER', color: '#f0ece2', heightM: 1.25, glow: 1.5, glowColor: '#e6eeff', spacing: 0.1, weight: 700, edge: 'rgba(40,60,90,0.9)' },
    { text: 'OVER THE CITY', color: '#d8b878', heightM: 0.9, glow: 0.8, spacing: 0.18, weight: 500 },
    { text: 'TICKETS', color: '#f0ece2', heightM: 0.5, glow: 1.2, spacing: 0.15 },
    { text: 'FLYER CAFÉ', color: '#f0e0c0', heightM: 0.5, glow: 1.2, spacing: 0.12 },
    { text: 'GIFT SHOP', color: '#f0ece2', heightM: 0.5, glow: 1.2, spacing: 0.12 },
  ]) : null;

  for (let t = 0; t < 3; t++) {
    const y0 = floorY(t), y1 = LEVELS[t], ys = soffitY(t), A = ARC[t];
    const o = ring(O[t]), h = ring(H);
    for (const r of RUNS) {
      if (r.t !== t) continue;
      if (r.kind === 'hall') hall(b, signs);
      else if (near) nearRun(b, r);
      else b.shade({ ao: (_x, y) => (y > ys - 0.5 ? 0.6 : 0.85) }, () => arcWall(b, KIND[r.kind], cut(r.path.p), cut(r.u), y0, ys));
      if (r.kind === 'hall') hallCeiling(b, cut(r.idx), cut(r.u));
      else flat(b, M.soffit, O[t], G[t], ys, cut(r.idx), A.of(cut(r.idx)), true);
    }
    if (near) for (const r of RUNS) if (t === 0 && r.t === 0 && r.kind === 'glass' && r.path.len > 15) {
      const s = r.path.len * 0.25, q = r.path.sample(s), p = r.path.at(s, 0.3);
      onPath(b, r.path, s, 0.1, 0, () => cube(b, M.edgeDark, -2.6, 6.1, -0.3, 2.6, 7.0, 0.15, 'k'));
      signs?.place(3 + (r.id % 2), p[0], 6.68, p[1], Math.atan2(-q.n[0], -q.n[1]), 4.6);
    }

    // Slab edge.
    const all = cut(loop(N));
    if (near) {
      arcWall(b, M.facade, all.map((i) => O[t][i]), A.of(all), ys + 0.25, y1 - 0.15);
      moulding(b, M.trim, o, [[-0.25, ys - 0.08], [-0.08, ys - 0.08], [0, ys], [-0.06, ys + 0.12], [-0.06, ys + 0.25], [0, ys + 0.25]], true);
      moulding(b, M.trim, o, [[0, y1 - 0.15], [0.06, y1 - 0.12], [0.06, y1], [-0.1, y1]], true);
      // Radial ribs under the overhang.
      for (let i = 1; i < N; i += 2) {
        if (t === 0 && HALL_RUN.idx.includes(i)) continue;
        const a = O[t][i], c = G[t][i], l = dist(a, c);
        frontHides(b, a, () => b.at((a[0] + c[0]) / 2, 0, (a[1] + c[1]) / 2, -Math.atan2(c[1] - a[1], c[0] - a[0]), () => cube(b, M.trim, -l / 2 + 0.3, ys - 0.22, -0.12, l / 2, ys, 0.12, 'tlr')));
      }
    } else arcWall(b, M.facade, all.map((i) => O[t][i]), A.of(all), ys, y1);

    // Colonnade in the overhang.
    COLUMNS.forEach((c, k) => {
      if (c.t !== t || (!near && (t || k % 2))) return;
      const [x, z] = c.p;
      frontHides(b, c.p, () => b.shade({ glow: (_x, y) => c.lit * (t ? 0.7 : 0.4 + (0.7 * (y - y0)) / (ys - y0)), ao: (_x, y) => (y > ys - 0.1 ? 0.7 : 0.9) }, () => {
        if (!near) { b.cylinder(M.pillar, x, y0, z, c.r, ys - y0, 5, { top: false }); return; }
        b.lathe(M.pillar, [[c.r, y0 + 0.8], [c.r, (y0 + ys) / 2], [c.r, ys - 0.4]], x, 0, z, t ? 10 : 16);
        b.lathe(M.trim, [[c.r, ys - 0.45], [c.r + 0.15, ys - 0.2], [c.r + 0.15, ys]], x, 0, z, t ? 10 : 16, { crease: true });
        b.lathe(M.plinth, [[c.r + 0.06, y0], [c.r + 0.06, y0 + 0.8], [c.r, y0 + 0.85]], x, 0, z, t ? 10 : 16, { crease: true });
      }));
    });
    if (near) for (const d of DOWNLIGHTS) if (d.t === t) frontHides(b, d.p, () => b.shade({ glow: d.k }, () => b.cylinder(M.lamp, d.p[0], ys - 0.05, d.p[1], 0.16, 0.05, 8, { top: false, bottom: true })));

    terrace(b, t, o, ring(NEXT[t]));
    edge(b, t, o, h);

    // Courtyard wall.
    const cy0 = t ? y0 : 0;
    b.shade({ ao: 0.7, glow: 0.7 }, () => {
      runs(N, (i) => (hash(Math.floor(((i / N) * 360) / 25), t + 9) > 0.45 ? 0 : 1), (k, idx) => {
        const I = cut(idx), pts = I.map((i) => H[i]);
        arcWall(b, k ? M.wall : M.glass, pts, A.of(I), cy0, ys, true);
        if (near && !k) {
          const P = new Path(pts);
          for (let s = 1; s < P.len - 0.5; s += 3) onPath(b, P, s, 0, 0, () => cube(b, M.frame, -0.06, cy0, -0.15, 0.06, ys, 0, 'tbf'));
          moulding(b, M.frame, pts, [[0, cy0 + 3.05], [-0.12, cy0 + 3.05], [-0.12, cy0 + 2.95], [0, cy0 + 2.95]]);
        }
      });
      const lip = offsetRing(h, -1);
      inner(b, M.lip, lip, ys, y1); under(b, M.lip, h, lip, ys); top(b, M.lip, h, lip, y1);
      if (near && t === 2) for (const hh of [0.6, 1.1]) { const q = offsetRing(h, -0.8); inner(b, M.rail, q, y1 + hh - 0.05, y1 + hh); outer(b, M.rail, q, y1 + hh - 0.05, y1 + hh); }
    });
    if (!t) inner(b, M.concrete, h, -3, 0.1);
  }

  // Ground under the colonnade and a paved apron with a kerb.
  const o0 = ring(O[0]), apron = apronRing(o0);
  top(b, M.paving, apron, ring(G[0]), 0.1);
  b.cap(M.paving, [...HALLP.front, HALLP.rear(1), HALLP.rear(0)], 0.1);
  top(b, M.paving, HALL_RUN.idx.map((i) => O[0][i]), HALLP.front, 0.1, false);
  outer(b, M.concrete, apron, -3, 0.1);
  if (near) {
    moulding(b, M.plinth, apron, [[0.05, -0.5], [0.05, 0.16], [-0.25, 0.16], [-0.25, 0.1]], true);
    // Drain channel along the drip line.
    top(b, M.frame, offsetRing(o0, 0.2), offsetRing(o0, 0.0), 0.115);
  }
  b.cap(M.lawn, ring(H), 0.1);
  gardens(b);
  courtyard(b);
  forecourt(b, signs);
  if (signs) b.add(signs.mesh());
}

function far(b: MeshBuilder) {
  const n = 24, o = TIERS.map((t) => radial(t, n, 0)), h = radial(COURTYARD, n, 0), all = loop(n);
  for (let t = 0; t < 3; t++) {
    const y0 = t ? LEVELS[t - 1] : -3, ys = soffitY(t) - 0.4, U = (idx: number[]) => idx.map((i, j) => ARC[t].at(i * 6) + (j && i < idx[0] ? ARC[t].total : 0));
    runs(n, (i) => { const k = bay(t, ((i + 0.5) / n) * 360); return k === 'louvre' ? 'wall' : k; }, (k, idx) => arcWall(b, KIND[k], idx.map((i) => o[t][i]), U(idx), y0, ys));
    arcWall(b, M.facade, all.map((i) => o[t][i]), U(all), ys, LEVELS[t]);
    terrace(b, t, o[t], t < 2 ? o[t + 1] : h);
    inner(b, M.trim, h, y0, LEVELS[t]);
  }
  b.cap(M.lawn, h, 0.1);
}

/** Inclined edge screen with raking posts and a guard rail. */
function edge(b: MeshBuilder, t: number, o: R2, h: R2) {
  const y1 = LEVELS[t], lo = toward(o, h, 0.05), hi = toward(o, h, 1.1), bk = toward(o, h, 1.3);
  strip(b, M.screen, up(lo, y1), up(hi, y1 + 0.55));
  top(b, M.trim, hi, bk, y1 + 0.55);
  inner(b, M.lip, bk, y1, y1 + 0.55);
  if (b.lod) { outer(b, M.rail, bk, y1 + 0.95, y1 + 1.1); return; }
  for (const hh of [0.75, 0.95, 1.15]) { outer(b, M.rail, bk, y1 + hh - 0.05, y1 + hh); inner(b, M.rail, bk, y1 + hh - 0.05, y1 + hh); }
  const P = new Path([...o, o[0]]), count = Math.round(P.len / 2.4);
  for (let k = 0; k < count; k++) onPath(b, P, (k / count) * P.len, 0, y1, () => {
    // Slim raking post over the screen.
    rod(b, M.fin, [0, 0, -0.15], [0, 1.3, -0.9], 0.035, 4);
    rod(b, M.fin, [0, 0.55, -1.25], [0, 1.3, -0.9], 0.03, 4);
    cube(b, M.rail, -0.025, 0.5, -1.33, 0.025, 1.15, -1.28, 'tb');
  });
}

function hallCeiling(b: MeshBuilder, idx: number[], U: number[]) {
  const P = HALLP, ys = soffitY(0), m = idx.length - 1, F = idx.map((i) => P.back(O[0][i], FRONT));
  band(b, M.soffit, idx.map((i, k): BandPt => ({ a: v3(F[k], ys), b: v3(O[0][i], ys), u: U[k], va: FRONT, vb: 0 })), -1);
  band(b, M.hallSoffit, idx.map((_, k): BandPt => ({ a: v3(P.rear(k / m), HALL_Y), b: v3(F[k], HALL_Y), u: U[k], va: HALL_DEPTH - FRONT, vb: 0 })), -1);
  arcWall(b, M.hoard, F, U, HEAD, ys);
  arcWall(b, M.trim, F, U, HEAD, HALL_Y, true);
  strip(b, M.trim, up(F.map((p) => P.back(p, 0.3)), HEAD), up(F, HEAD), false, false);
  if (b.lod === 0) { rail(b, M.frame, F, 0, 0.08, HEAD - 0.05, HEAD + 0.08); rail(b, M.frame, F, 0, 0.08, ys - 0.12, ys); }
}

function hall(b: MeshBuilder, signs: SignAtlas | null) {
  const P = HALLP, near = b.lod === 0, m = P.front.length - 1, U = HALL_RUN.u;
  const r0 = P.rear(0), r1 = P.rear(1), f0 = P.front[0], f1 = P.front[m];
  const G0 = G[0][HALL_RUN.idx[0]], G1 = G[0][HALL_RUN.idx[m]];
  const ys = soffitY(0);
  b.shade({ ao: 0.8, glow: (_x, y) => 0.5 + y / HALL_Y }, () => {
    strip(b, M.hall, up([f0, G0, r0], 0), up([f0, G0, r0], HALL_Y), false, false);
    strip(b, M.hall, up([r1, G1, f1], 0), up([r1, G1, f1], HALL_Y), false, false);
    strip(b, M.wall, up([f0, G0], HALL_Y), up([f0, G0], ys), false, false);
    strip(b, M.wall, up([G1, f1], HALL_Y), up([G1, f1], ys), false, false);
  });
  const sign = (i: number, p: P2, y: number, w: number) => signs?.place(i, p[0], y, p[1], P.yaw + Math.PI, w);
  // Hoarding cheeks either side of the opening.
  for (const [p, k] of [[f0, 1], [f1, -1]] as const) b.block(M.hoard, p[0] + P.tx * k * 0.4 + P.tz * 0.6, 0, p[1] + P.tz * k * 0.4 - P.tx * 0.6, 2.2, HEAD, 2.4, { rotY: P.yaw });
  if (near) {
    // Flat sign board set just proud of the curved fascia.
    const out = Math.min(...P.front.map((p) => (p[0] - P.mid[0]) * P.tz - (p[1] - P.mid[1]) * P.tx).filter((_, i) => Math.abs(i - m / 2) <= 1.6));
    const mid = P.back(P.mid, out + 0.3);
    b.block(M.hoard, mid[0], HEAD + 0.25, mid[1], 8, 1.7, 0.8, { rotY: P.yaw, bottom: true });
    sign(1, P.back(mid, -0.45), HEAD + 1.1, 7);
  }
  const RW = dist(r0, r1);
  if (!near) arcWall(b, M.lobby, [r0, r1], [U[0], U[0] + RW], 0, HALL_Y);
  b.at(P.mid[0], 0, P.mid[1], P.yaw, () => {
    // Inside this frame -Z points into the hall.
    for (const x of [-5.5, 5.5]) b.shade({ glow: 0.9 }, () => b.cylinder(M.hall, x, 0, -9.5, 0.5, HALL_Y, near ? 16 : 5, { top: false }));
    b.shade({ glow: 0.6 }, () => b.block(M.accent, -7.5, 0, -12.5, 3, 1.1, 1, { bevel: 0.05 }));
    if (!near) return;
    const z = -HALL_DEPTH, hw = RW / 2;
    // Glazed screen and the concourse behind it.
    cube(b, M.hall, -hw, 4.4, z - 0.2, hw, HALL_Y, z + 0.1, 't');
    face(b, M.clear, [[-hw, 0.1, z], [hw, 0.1, z], [hw, 4.4, z], [-hw, 4.4, z]], [0, 0, 1]);
    for (let x = -hw; x <= hw + 0.01; x += RW / 12) cube(b, M.frame, x - 0.05, 0, z - 0.05, x + 0.05, 4.4, z + 0.1, 'tb');
    cube(b, M.frame, -hw, 2.9, z - 0.05, hw, 3.05, z + 0.12, '');
    for (const x of [-1.2, 1.2]) for (const e of [-0.15, 0.15]) cube(b, M.rail, x + e - 0.02, 0.9, z + 0.1, x + e + 0.02, 1.7, z + 0.16, '');
    b.shade({ glow: 1, ao: 0.6 }, () => {
      const d = z - 8;
      face(b, M.roomFloor, [[-hw, 0.12, z], [hw, 0.12, z], [hw, 0.12, d], [-hw, 0.12, d]], [0, 1, 0]);
      face(b, M.roomCeil, [[-hw, 4.6, z], [hw, 4.6, z], [hw, 4.6, d], [-hw, 4.6, d]], [0, -1, 0]);
      face(b, M.roomWall, [[-hw, 0, d], [hw, 0, d], [hw, 4.6, d], [-hw, 4.6, d]], [0, 0, 1]);
      for (const e of [-1, 1]) face(b, M.roomWall, [[e * hw, 0, z], [e * hw, 0, d], [e * hw, 4.6, d], [e * hw, 4.6, z]], [-e, 0, 0]);
      for (let x = -8; x <= 8; x += 4) cube(b, M.roomLamp, x - 0.15, 4.55, d + 1, x + 0.15, 4.6, z - 1, 't');
      // Escalator pair rising to the right.
      for (const k of [0, 1.6]) {
        const ez = d + 1.5 + k;
        b.beam(M.roomDark, [-6, 0.2, ez], [1.5, 4.5, ez], 1.3, 0.5);
        for (const e of [-0.65, 0.65]) b.beam(M.roomProp, [-6, 1.1, ez + e], [1.5, 5.0, ez + e], 0.08, 0.9);
      }
      blk(b, M.roomWood, 6, 0.1, d + 2, 4, 1.05, 0.8);
      b.shade({ glow: 0.4, tint: [0.5, 0.6, 1] }, () => cube(b, M.roomLamp, 4, 1.8, d, 8, 3.6, d + 0.08, 'k'));
      for (const x of [-8.5, 3]) blk(b, M.roomProp, x, 0, z - 3.5, 0.6, 4.6, 0.6, 'tb');
    });
    // Ticket counter.
    b.shade({ glow: 0.8 }, () => {
      b.block(M.hall, 6.5, 0, -13, 4, 1.05, 0.9, { top: M.edgeDark, bevel: 0.04 });
      cube(b, M.edgeDark, 4.5, 3.3, -13.2, 8.5, 4.1, -13.0, '');
      for (const x of [4.6, 8.4]) cube(b, M.frame, x - 0.04, 1, -13.14, x + 0.04, 3.3, -13.06, 'tb');
    });
    // Kiosks and a vending machine.
    for (const x of [-3.5, 3.5]) { blk(b, M.edgeDark, x, 0, -7, 1.0, 2.2, 0.35); b.shade({ glow: 0.2 }, () => cube(b, M.lampCool, x - 0.4, 0.6, -6.83, x + 0.4, 2.05, -6.8, 'k')); }
    b.shade({ tint: [0.3, 0.45, 1], glow: 0.8 }, () => blk(b, M.hall, -9.6, 0, -6.5, 1.2, 2, 0.8));
    b.shade({ glow: 0.3 }, () => cube(b, M.lampCool, -10.05, 0.9, -6.1, -9.3, 1.8, -6.07, 'k'));
    // Round seat around the central planter.
    b.shade({ tint: [0.7, 0.85, 0.5], glow: 0.8 }, () => b.lathe(M.hall, [[1.7, 0.1], [1.7, 0.5], [1.2, 0.55], [1.2, 0.8], [1.05, 0.8]], 0, 0, -8, 20, { crease: true }));
    b.cylinder(M.soil, 0, 0.7, -8, 1.06, 0.06, 16);
    for (const x of [-9.5, 9.5]) { b.cylinder(M.edgeDark, x, 0, -9.5, 0.7, 0.8, 12, { top: false }); b.cylinder(M.soil, x, 0.7, -9.5, 0.7, 0.08, 12); }
    for (let i = 0; i < 5; i++) { const x = -3 + i * 1.3; blk(b, M.rail, x, 0, -12, 0.25, 1.05, 1.3); b.shade({ glow: 0.4 }, () => blk(b, M.lampCool, x, 1.05, -11.6, 0.15, 0.03, 0.2)); }
    // Ceiling coffers.
    for (let k = -12; k <= -6; k += 3) cube(b, M.hall, -10, HALL_Y - 0.25, k - 0.15, 10, HALL_Y, k + 0.15, 't');
  });
  if (near) sign(2, P.at(6.5, -12.95), 3.7, 3.4);
}

function roofItem(b: MeshBuilder, it: RoofItem) {
  const near = b.lod === 0, y = LEVELS[2], { w, d, h } = it;
  if (it.kind === 'pavilion') {
    const seg = near ? 32 : 12, [x, z] = it.p;
    b.cylinder(M.stone, x, y, z, 4.2, 0.15, seg);
    b.cylinder(M.lift, x, y, z, 3.0, 2.4, seg, { top: false });
    b.lathe(M.canopy, [[0, 2.3], [3.7, 2.3], [3.7, 2.55], [2.2, 3.1], [0, 3.4]], x, y, z, seg, { crease: true });
    if (near) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; rod(b, M.framePale, [x + Math.cos(a) * 3.03, y, z + Math.sin(a) * 3.03], [x + Math.cos(a) * 3.03, y + 2.3, z + Math.sin(a) * 3.03], 0.06, 4); }
    return;
  }
  b.at(it.p[0], y, it.p[1], it.yaw, () => {
    if (it.kind === 'pergola') {
      blk(b, M.decking, 0, 0, 0, w + 1.5, 0.12, d + 1.5);
      const posts = near ? [-1, 0, 1] : [-1, 1];
      for (const sx of posts) for (const sz of [-1, 1]) blk(b, M.pillar, sx * (w / 2 - 0.3), 0, sz * (d / 2 - 0.3), 0.22, h, 0.22, 'tb');
      if (!near) { blk(b, M.canopy, 0, h, 0, w, 0.25, d, ''); return; }
      for (const sz of [-1, 1]) blk(b, M.pillar, 0, h - 0.1, sz * (d / 2 - 0.3), w, 0.3, 0.18, '');
      for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.5) blk(b, M.timber, x, h + 0.2, 0, 0.1, 0.2, d + 0.4, '');
      for (const x of [-w / 4, w / 4]) {
        b.at(x, 0.12, -0.6, 0, () => bench(b, 2.2));
        b.shade({ glow: 0.6 }, () => blk(b, M.lamp, x, h - 0.16, d / 2 - 0.3, 1.5, 0.06, 0.12, 't'));
      }
    } else if (it.kind === 'stair') {
      b.block(M.wallNear, 0, 0, 0, w, h, d, { top: false, bevel: 0 });
      b.block(M.trim, 0, h, 0, w + 0.6, 0.3, d + 0.6, { bottom: true, bevel: 0.08 });
      if (near) {
        cube(b, M.door, -0.8, 0, d / 2, 0.8, 2.2, d / 2 + 0.05, 'bk');
        cube(b, M.canopy, -1.3, 2.4, d / 2, 1.3, 2.52, d / 2 + 1, 'k');
        b.shade({ glow: 0.6 }, () => cube(b, M.lamp, -0.3, 2.36, d / 2 + 0.4, 0.3, 2.4, d / 2 + 0.6, 't'));
      }
    } else {
      // Plant enclosure with chillers.
      blk(b, M.concrete, 0, 0, 0, w + 0.6, 0.2, d + 0.6);
      if (!near) { blk(b, M.louvre, 0, 0.2, 0, w, h - 0.2, d); return; }
      const r: Vec2[] = [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]];
      b.extrude(M.edgeDark, offsetRing(r, -0.15), 0.2, h - 0.3, { top: true });
      for (let yy = 0.4; yy < h; yy += 0.3) moulding(b, M.blade, r, [[0.05, yy - 0.1], [-0.12, yy + 0.1]], true);
      for (const [x, z] of r) blk(b, M.trim, x, 0.2, z, 0.15, h - 0.2, 0.15);
      for (const x of [-w / 4, w / 4]) {
        b.cylinder(M.framePale, x, h - 0.3, 0, 0.8, 0.5, 12, { top: false });
        b.cylinder(M.frame, x, h - 0.3, 0, 0.8, 0.35, 12);
        blk(b, M.framePale, x, h + 0.05, 0, 1.4, 0.05, 0.15, '');
      }
      rod(b, M.rail, [w / 2, 0.6, 0.5], [w / 2 + 1.2, 0.6, 0.5], 0.15, 6);
      rod(b, M.rail, [w / 2 + 1.2, 0.7, 0.5], [w / 2 + 1.2, 0, 0.5], 0.15, 6);
    }
  });
}

function gardens(b: MeshBuilder) {
  const near = b.lod === 0;
  for (const it of ROOF) roofItem(b, it);
  for (const bed of BEDS) {
    const y = LEVELS[bed.t], o = near ? bed.outer : half(bed.outer), i = near ? bed.inner : half(bed.inner);
    top(b, M.soil, o, i, y + bed.h - 0.08, false);
    if (!near) { strip(b, M.concrete, up(o, y), up(o, y + bed.h), false); continue; }
    moulding(b, M.concrete, o, [[0.15, y], [0.15, y + bed.h], [-0.05, y + bed.h], [-0.05, y + bed.h - 0.1]]);
    moulding(b, M.concrete, i.slice().reverse(), [[0.15, y], [0.15, y + bed.h], [-0.05, y + bed.h], [-0.05, y + bed.h - 0.1]]);
    for (const [k, j] of [[0, 1], [o.length - 1, o.length - 2]]) {
      const dir: P2 = [o[k][0] - o[j][0], o[k][1] - o[j][1]];
      pane(b, M.concrete, o[k], i[k], y, y + bed.h, dir);
    }
  }
  if (!near) return;
  // Paved walk in front of each upper facade.
  for (let t = 0; t < 2; t++) {
    const walk = toward(G[t + 1], O[t], 1.6, 0.35);
    top(b, M.stone, walk, G[t + 1], LEVELS[t] + 0.03);
  }
  top(b, M.decking, toward(H, O[2], 3.2, 0.3), H, LEVELS[2] + 0.03);
  for (const { t, p } of BOLLARDS) bollard(b, p, LEVELS[t]);
  // Benches on the roof walk.
  for (let i = 3; i < N; i += 11) {
    const p = toward([H[i]], [O[2][i]], 3.8, 0.4)[0];
    if (ROOF.some((r) => dist(r.p, p) < 7) || Math.abs(p[1]) < 12) continue;
    b.at(p[0], LEVELS[2], p[1], Math.atan2(H[i][0] - p[0], H[i][1] - p[1]), () => bench(b));
  }
}

function courtyard(b: MeshBuilder) {
  b.cap(M.paving, [[-14, -4], [22, 6], [12, 22], [-4, 12]], 0.13);
  for (const s of [-1, 1]) b.shade({ glow: 1.4 }, () => b.cylinder(M.paving, 0, -0.5, s * 13, 4, 0.65, 20));
  if (b.lod === 0) top(b, M.stone, H, offsetRing(H, -2.5), 0.14);
}

function forecourt(b: MeshBuilder, signs: SignAtlas | null) {
  const near = b.lod === 0;
  b.extrude(M.concrete, FORECOURT, -3, 0.12, { top: M.forecourt });
  b.at(SIGN_BED.x, 0.1, SIGN_BED.z, SIGN_BED.yaw, () => {
    const h = SIGN_HALF;
    const ring: Vec2[] = [[-h - 0.8, 1.3], [h + 0.8, 1.3], [h + 1.4, 0], [h + 0.8, -1.1], [-h - 0.8, -1.1], [-h - 1.4, 0]];
    b.extrude(M.concrete, ring, -0.2, 0.4, { top: M.soil });
    if (near) moulding(b, M.plinth, ring, [[0.06, 0.3], [0.06, 0.48], [-0.2, 0.48], [-0.2, 0.38]], true);
    b.block(M.edgeDark, 0, 0.4, 0.3, SIGN_BED.len - 1, 0.35, 0.5);
    if (near) {
      cube(b, M.frame, -h + 0.6, 0.95, 0.22, h - 0.6, 1.0, 0.28, '');
      for (let x = -h + 1; x <= h - 1; x += 2) cube(b, M.frame, x - 0.03, 0.7, 0.22, x + 0.03, 1.6, 0.28, 'tb');
    }
  });
  signs?.place(0, SIGN_BED.x + Math.sin(SIGN_BED.yaw) * 0.35, 1.75, SIGN_BED.z + Math.cos(SIGN_BED.yaw) * 0.35, SIGN_BED.yaw + Math.PI, SIGN_BED.len - 1.5);
  for (const { c: [x, z], r } of FORE_BEDS) {
    const seg = near ? 24 : 10;
    b.lathe(M.concrete, [[r, -0.2], [r, 0.55], [r - 0.3, 0.55], [r - 0.3, 0.45]], x, 0, z, seg, { crease: true });
    b.cylinder(M.soil, x, 0.4, z, r - 0.28, 0.1, seg);
    // Timber seat around the planter.
    if (near) b.lathe(M.timber, [[r, 0.4], [r + 0.45, 0.4], [r + 0.45, 0.47], [r, 0.47]], x, 0, z, seg, { crease: true });
  }
  for (const p of LAMPS) if (near) lampPost(b, p, 0.12); else rod(b, M.framePale, v3(p, 0), v3(p, 5), 0.1, 4);
  if (!near) return;
  for (const p of FORE_BOLLARDS) bollard(b, p, 0.12);
  moulding(b, M.plinth, FORECOURT.slice(1, 22), [[0.05, -0.5], [0.05, 0.18], [-0.3, 0.18], [-0.3, 0.1]]);
  // Litter bins and a wayfinding totem.
  for (const p of [[-70.5, -6.5], [-71.5, 14.5]] as P2[]) { b.cylinder(M.frame, p[0], 0.1, p[1], 0.3, 0.95, 10); b.cylinder(M.rail, p[0], 1.05, p[1], 0.32, 0.08, 10); }
  b.at(-69, 0.1, -13.5, -2.2, () => { blk(b, M.edgeDark, 0, 0, 0, 1.3, 2.6, 0.25); b.shade({ glow: 0.25 }, () => cube(b, M.lampCool, -0.55, 0.7, 0.12, 0.55, 2.4, 0.14, 'k')); });
}