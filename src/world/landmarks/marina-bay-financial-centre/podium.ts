import { offsetRing, spline, type MeshBuilder, type Surface, type Vec2, type Vec3 } from '../_kit/kit';
import { M } from './facade';
import { ROOF_BEDS } from './grounds-plan';
import { ARCADE, CANOPIES, CLUB, CLUB_EAST, CLUB_UP, CLUB_WEST, DROPOFF3, F2, F3, FP, MASTS, PAVILION, PLAZA, POOL, rect, type TowerFrame } from './layout';
import { along, bar, hAt, ledge, mix2, push, rail, sides, slice, volume, wallSide, type Height, type Side } from './shape';
import { exposed } from './site';

const BASE = -3;
const inFrame = (b: MeshBuilder, F: TowerFrame, fn: () => void) => b.at(F.x, 0, F.z, F.rot, fn);

/** Projecting eaves over an exposed stretch of wall. */
function eaves(b: MeshBuilder, d: Side, u0: number, u1: number, depth: number) {
  const A = along(d), P = (u: number, dy: number, o: number) => A.at(u, A.top(u) + dy, o);
  b.quad(M.fascia, P(u0, -0.45, depth), P(u1, -0.45, depth), P(u1, 0.05, depth), P(u0, 0.05, depth));
  b.quad(M.canopyRoof, P(u0, 0.05, depth), P(u1, 0.05, depth), P(u1, 0.05, 0), P(u0, 0.05, 0));
  b.quad(M.soffit, P(u0, -0.45, 0), P(u1, -0.45, 0), P(u1, -0.45, depth), P(u0, -0.45, depth));
  b.quad(M.fascia, P(u0, -0.45, 0), P(u0, -0.45, depth), P(u0, 0.05, depth), P(u0, 0.05, 0));
  b.quad(M.fascia, P(u1, -0.45, depth), P(u1, -0.45, 0), P(u1, 0.05, 0), P(u1, 0.05, depth));
}

/** Clad block with glazed shopfronts between piers on the long faces. */
function block(b: MeshBuilder, F: TowerFrame, ring: readonly Vec2[], y0: number, top: Height, glaze: [number, number][], roof: Surface | false = M.roof) {
  volume(b, ring, y0, top, M.stone, { roof, rows: b.lod === 0 ? 3 : 1 });
  if (b.lod === 2) return;
  for (const d of sides(ring, ring, y0, top)) {
    const lid = push({ ...d, y0a: d.y1a - 0.4, y0b: d.y1b - 0.4 }, 0.15);
    if (roof) wallSide(b, M.fascia, lid);
    if (roof) for (const [u0, u1] of exposed(F, d, Math.min(d.y1a, d.y1b) - 1, 4)) eaves(b, d, u0, u1, 1.4);
    if (d.len < 10) continue;
    const hi = Math.min(d.y1a, d.y1b), m = 1.5 / d.len;
    if (b.lod === 0) for (const [u0, u1] of exposed(F, d, 3)) rail(b, M.granite, d, u0, u1, 0, 0.6, 0, 0.18);
    for (const [g0, g1] of glaze) {
      if (g1 > hi - 0.6) continue;
      const q = slice(d, g0, g1, m, 1 - m), s = along(q);
      wallSide(b, g0 > 5 ? M.shopUp : M.shop, push(q, 0.12), 1, d.i * 11);
      ledge(b, M.paleStone, q, g1, 0.9, 0.35);
      if (b.lod === 0) {
        ledge(b, M.granite, q, g0, 0.45, 0.25);
        const n = Math.max(1, Math.round(q.len / 9)), w = q.len / n;
        for (let i = 0; i <= n; i++) {
          const p = s.at(i * w, 0, 0.4);
          b.block(M.paleStone, p[0], g0, p[2], 0.7, g1 - g0, 0.8, { rotY: s.rot, top: false, bevel: 0.06 });
          if (i === n) break;
          // mullions, a transom and a door in every other bay
          const a = i * w + 0.35, c = a + w - 0.7, k = Math.max(2, Math.round((c - a) / 1.5));
          for (let j = 1; j < k; j++) bar(b, M.frame, q, a + ((c - a) * j) / k, g0 + 0.25, g1, 0.07, 0.12, 0.26);
          rail(b, M.frame, q, a, c, g0 + 2.9, 0.1, 0.12, 0.28);
          if (g0 < 5 && i % 2 === 0) {
            const mid = (a + c) / 2;
            rail(b, M.steel, q, mid - 1.2, mid + 1.2, g0 + 2.5, 0.12, 0.12, 0.34);
            for (const o of [-1.2, 0, 1.2]) bar(b, M.steel, q, mid + o, g0 + 0.25, g0 + 2.5, 0.08, 0.12, 0.34);
            for (const o of [-0.15, 0.15]) bar(b, M.steel, q, mid + o, g0 + 0.9, g0 + 1.8, 0.04, 0.34, 0.4);
          }
          b.detail('high', (h) => {
            for (let y = g0 + 3.4; y < g1 - 0.2; y += 0.45) rail(h, M.frame, q, a, c, y, 0.05, 0.3, 0.6);
          });
        }
      }
    }
  }
}

/** Slab canopy with a metal fascia, underside ribs and round posts. */
function canopy(b: MeshBuilder, ring: readonly Vec2[], top: Height, th = 0.6, posts: readonly Vec2[] = [], lean = 0) {
  const under: Height = (s, t) => hAt(top, [s, t]) - th;
  volume(b, ring, under, top, M.fascia, { roof: M.canopyRoof, floor: M.soffit });
  if (b.lod === 2) return;
  posts.forEach(([s, t], i) => {
    if (lean) {
      // slim leaning steel posts
      const o = i % 2 ? lean : -lean;
      b.strut(M.lobbyCol, [s - o, 0, t + 0.6], [s + o, hAt(under, [s, t]) + 0.1, t], 0.18, b.pick(10, 6));
      if (b.lod === 0) b.cylinder(M.dark, s - o, 0, t + 0.6, 0.28, 0.25, 10);
      return;
    }
    b.cylinder(M.lobbyCol, s, BASE, t, 0.35, hAt(under, [s, t]) - BASE, b.pick(12, 6), { top: false });
    if (b.lod === 0) {
      b.cylinder(M.dark, s, 0, t, 0.45, 0.4, 12);
      b.cylinder(M.steel, s, hAt(under, [s, t]) - 0.3, t, 0.4, 0.3, 12, { rTop: 0.6, top: false, bottom: true });
    }
  });
  if (b.lod !== 0) return;
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const x0 = Math.min(...xs) + 0.5, x1 = Math.max(...xs) - 0.5, z0 = Math.min(...zs) + 0.5, z1 = Math.max(...zs) - 0.5;
  const alongX = x1 - x0 > z1 - z0, len = alongX ? x1 - x0 : z1 - z0;
  const P = (x: number, z: number): Vec3 => [x, hAt(under, [x, z]) - 0.15, z];
  for (let u = 2; u < len - 1; u += 3) {
    b.beam(M.steel, alongX ? P(x0 + u, z0) : P(x0, z0 + u), alongX ? P(x0 + u, z1) : P(x1, z0 + u), 0.15, 0.3);
    if (u + 3 < len) for (const k of [0.3, 0.7]) {
      const x = alongX ? x0 + u + 1.5 : x0 + (x1 - x0) * k, z = alongX ? z0 + (z1 - z0) * k : z0 + u + 1.5;
      b.cylinder(M.lamp, x, hAt(under, [x, z]) - 0.04, z, 0.14, 0.05, 8, { top: false, bottom: true });
    }
  }
}

/** Curved membrane stretched between the plaza masts. */
function plazaCanopy(b: MeshBuilder) {
  const n = b.pick(16, 8), m = b.pick(6, 3);
  const path = spline([mix2(MASTS[0], MASTS[1], -0.25), ...MASTS, mix2(MASTS[2], MASTS[1], -0.25)].map((p): Vec3 => [p[0], 0, p[1]]), n);
  const L = path.length - 1;
  const at = (u: number, v: number, dy = 0): Vec3 => {
    const f = u * L, i = Math.min(L - 1, Math.floor(f)), a = path[i], c = path[i + 1];
    const p = mix2([a[0], a[2]], [c[0], c[2]], f - i), dx = c[0] - a[0], dz = c[2] - a[2], l = Math.hypot(dx, dz);
    const w = 5.5 - 1.5 * Math.pow(Math.abs(u * 2 - 1), 3), o = (v - 0.5) * 2;
    // Peaks at the three masts, sagging between them.
    let peak = 0;
    for (const q of MASTS) peak = Math.max(peak, Math.exp(-Math.hypot(p[0] - q[0], p[1] - q[1]) / 4.5));
    return [p[0] - (dz / l) * o * w, 7 + 0.9 * (1 - o * o) + 2.2 * peak * (1 - Math.abs(o) * 0.8) + dy, p[1] + (dx / l) * o * w];
  };
  b.grid(M.membrane, n, m, (u, v) => at(u, v), { flip: true });
  b.grid(M.membrane, n, m, (u, v) => at(u, v, -0.08));
  for (const [s, t] of MASTS) {
    b.cylinder(M.mast, s, BASE, t, 0.45, 25, b.pick(8, 5), { rTop: 0.2 });
    const tip: Vec3 = [s, 20, t];
    const us = Array.from({ length: L + 1 }, (_, i) => i / L).sort((p, q) => Math.hypot(at(p, 0.5)[0] - s, at(p, 0.5)[2] - t) - Math.hypot(at(q, 0.5)[0] - s, at(q, 0.5)[2] - t))[0];
    for (const du of b.lod === 0 ? [-0.14, 0, 0.14] : [-0.12, 0.12]) for (const v of [0.05, 0.95]) {
      const e = at(Math.min(1, Math.max(0, us + du)), v);
      b.strut(M.mast, tip, e, 0.06, 3);
      // Knee braces under the membrane.
      if (b.lod === 0 && du === 0) b.strut(M.steel, [s, 4.5, t], at(us, 0.5 + (v - 0.5) * 0.6, -0.1), 0.1, 4);
    }
  }
}

export function podium(b: MeshBuilder) {
  if (b.lod < 2) b.cap(M.paving, PLAZA, 0.12);

  // Clubhouse between Towers 2 and 3, open underneath for the covered drop-off.
  inFrame(b, F2, () => {
    for (const r of [CLUB_WEST, CLUB_EAST]) block(b, F2, r, BASE, CLUB.clear, [[0.6, 7]], false);
    volume(b, CLUB.ring, CLUB.clear, CLUB.y, M.stone, { roof: M.deck, floor: M.soffit });
    volume(b, CLUB_UP.ring, CLUB.y, CLUB_UP.roof, M.clubGlass, { roof: M.canopyRoof });
    if (b.lod < 2) {
      for (const d of sides(CLUB.ring, CLUB.ring, CLUB.clear, CLUB.y)) {
        wallSide(b, M.fascia, push(slice(d, CLUB.y - 0.4, CLUB.y), 0.15));
        for (const [u0, u1] of exposed(F2, d, 11, 6)) {
          eaves(b, d, u0, u1, 1.2);
          if (u1 - u0 < 10) continue;
          // ribbon windows and a parapet
          const a = u0 + 1.5, c = u1 - 1.5;
          wallSide(b, M.clubRibbon, push(slice(d, 9.4, 12.6, a / d.len, c / d.len), 0.1), 1, d.i * 7);
          rail(b, M.paleStone, d, u0, u1, CLUB.y, 1.0, -0.35, 0, true);
          if (b.lod === 0) {
            rail(b, M.paleStone, d, a, c, 9.1, 0.3, 0, 0.5);
            rail(b, M.paleStone, d, a, c, 12.6, 0.25, 0, 0.6);
            const n = Math.round((c - a) / 1.5);
            for (let i = 0; i <= n; i++) {
              const pier = i % 6 === 0;
              bar(b, pier ? M.paleStone : M.frame, d, a + ((c - a) * i) / n, 9.4, 12.6, pier ? 0.6 : 0.07, 0.1, pier ? 0.5 : 0.24);
            }
          }
        }
      }
      for (const r of ROOF_BEDS) {
        const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1];
        b.block(M.granite, (r.a[0] + r.b[0]) / 2, CLUB.y, (r.a[1] + r.b[1]) / 2, Math.hypot(dx, dz), 0.5, 2.4, { rotY: Math.atan2(-dz, dx), top: M.soil });
      }
      // screened plant on the clubhouse roof
      b.block(M.plant, 60, CLUB.y, 52, 14, 3, 8, { top: M.unit });
      if (b.lod === 0) for (let i = 0; i < 3; i++) b.cylinder(M.unit, 56 + i * 4, CLUB.y + 3, 52, 1.2, 0.7, 12);
      for (const d of sides(CLUB_UP.ring, CLUB_UP.ring, CLUB.y, CLUB_UP.roof)) {
        wallSide(b, M.paleStone, { ...push(d, 0.2), y0a: d.y1a - 5, y0b: d.y1b - 5 });
        wallSide(b, M.fascia, { ...push(d, 0.3), y0a: d.y1a - 0.5, y0b: d.y1b - 0.5 });
        eaves(b, d, 0, d.len, 1.0);
        if (b.lod === 0) {
          const A = along(d), n = Math.round(d.len / 3);
          for (let i = 0; i <= n; i++) {
            const u = (i / n) * d.len;
            bar(b, M.frame, d, u, CLUB.y, A.top(u) - 5, 0.12, 0, 0.4);
          }
          b.beam(M.fascia, A.at(0, A.top(0) - 5, 0.3), A.at(d.len, A.top(d.len) - 5, 0.3), 0.6, 0.3);
        }
      }
      // Backing for the name over Tower 2's entrance.
      b.box(M.dark, [7.5, 7.4, -12.15], [30.5, 9.0, -11.9], { bottom: true });
    }
  });

  inFrame(b, FP, () => {
    block(b, FP, POOL.ring, BASE, POOL.y, [[0.8, 5.4], [6.4, 10.8]], M.deck);
    block(b, FP, PAVILION.ring, BASE, PAVILION.roof, [[0.8, 9]], M.canopyRoof);
    canopy(b, ARCADE.ring, ARCADE.y, 0.9, [[37, -39], [37, -27], [37, -16]]);
    b.cap(M.pool, POOL.water, POOL.y + 0.08);
    b.cap(M.lawn, rect(-12, 9, 36, 12.5), POOL.y + 0.08);
    b.cap(M.lawn, rect(-6, -7.5, 34, -5.5), POOL.y + 0.08);
    if (b.lod < 2) {
      b.extrude(M.paleStone, POOL.ring, POOL.y, POOL.y + 1.1, { holes: [offsetRing(POOL.ring, -0.4)] });
      b.box(M.paleStone, [-6, POOL.y, -12.5], [30, POOL.y + 0.5, -8], { top: M.soil });
      b.extrude(M.dark, rect(32, -1.5, 36, 7.5), POOL.y, POOL.y + 3, { top: M.coping });
      b.extrude(M.unit, rect(-12, -3, -6, 9), POOL.y, POOL.y + 2.5);
      if (b.lod === 0) {
        b.extrude(M.paleStone, offsetRing(POOL.water, 0.5), POOL.y, POOL.y + 0.2, { holes: [POOL.water] });
        for (let s = 0; s < 30; s += 4) {
          b.block(M.wood, s, POOL.y, -3.5, 1.6, 0.35, 2.2, { bevel: 0.04 });
          b.block(M.membrane, s, POOL.y + 0.35, -3.3, 1.4, 0.1, 1.6);
          b.beam(M.membrane, [s, POOL.y + 0.4, -4.1], [s, POOL.y + 0.9, -4.6], 1.4, 0.1);
          if (s % 8 === 0) {
            b.cylinder(M.steel, s + 2, POOL.y, -3.5, 0.04, 2.6, 6);
            b.cylinder(M.membrane, s + 2, POOL.y + 2.3, -3.5, 1.5, 0.5, 8, { rTop: 0.05, bottom: true, flat: true });
          }
        }
        // standing seams on the pavilion roof
        for (let t = -46; t < -16; t += 2) {
          const xs: number[] = [];
          PAVILION.ring.forEach((p, i) => {
            const q = PAVILION.ring[(i + 1) % PAVILION.ring.length];
            if (p[1] > t !== q[1] > t) xs.push(p[0] + ((q[0] - p[0]) * (t - p[1])) / (q[1] - p[1]));
          });
          xs.sort((m, n) => m - n);
          for (let i = 0; i + 1 < xs.length; i += 2) b.beam(M.frame, [xs[i], PAVILION.roof(xs[i], t) + 0.04, t], [xs[i + 1], PAVILION.roof(xs[i + 1], t) + 0.04, t], 0.08, 0.08);
        }
      }
      plazaCanopy(b);
    }
  });

  for (const c of CANOPIES) if (b.lod < 2) inFrame(b, c.F, () => canopy(b, c.ring, c.y, c.th, c.posts, c.lean));

  inFrame(b, F3, () => canopy(b, DROPOFF3.ring, DROPOFF3.roof, 0.9, [22, 32, 42, 52, 62].map((t): Vec2 => [74, t])));
}
