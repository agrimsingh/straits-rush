// The cable-hung skyway between the two 42 m trees.
import type { Lod } from '../_kit/kit';
import { sf } from './look';
import type { Emit, P3 } from './mesh';
import { inRideSpace, onRampEnd } from './ride';
import { offsetLine, RAIL_H, resample, SHAPES, SKYWAY_W, SKYWAY_Y, smoothLine, thin } from './shape';
import { SITES, SKYWAY, type TreeSite } from './sites';
import type { Mats } from './tree';

const Y = SKYWAY_Y, HW = SKYWAY_W / 2;
const RING = 6.2;
type P2 = [number, number];

function around(t: TreeSite, from: number, to: number, n: number): P2[] {
  return Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [t.x + Math.cos(a) * RING, t.z + Math.sin(a) * RING]; });
}

/** Index ranges of the stretches of handrail left standing beside the built ramp ends. */
function runs(l: P2[], sd: number): [number, number][] {
  const o = offsetLine(l, sd * HW), out: [number, number][] = [];
  let a = -1;
  for (let i = 0; i <= o.length; i++) {
    const free = i < o.length && !onRampEnd(o[i][0], o[i][1]);
    if (free && a < 0) a = i;
    if (!free && a >= 0) { if (i - 1 > a) out.push([a, i - 1]); a = -1; }
  }
  return out;
}

/** Extra skyway structure for the higher tiers. */
export function skywayExtras(e: Emit, M: Mats, ultra: boolean) {
  e.ox = 0; e.oz = 0; e.id = 1;
  const l = resample(smoothLine(SKYWAY), ultra ? 0.8 : 1.6);
  const A = offsetLine(l, -HW), B = offsetLine(l, HW);
  e.use(M.dark);
  for (let i = 0; i < l.length; i++) {
    if (!ultra) {
      // Floor beams across the two stringers.
      e.member([[A[i][0], Y - 0.32, A[i][1]], [B[i][0], Y - 0.32, B[i][1]]], 0.12, 0.12, 3, 0, 0);
    } else if (i % 2 === 0) {
      // Brackets under the edge beam.
      for (const [p, sd] of [[A[i], -1], [B[i], 1]] as const) {
        const q = offsetLine(l.slice(Math.max(0, i - 1), i + 2), sd * 0.6)[i ? 1 : 0];
        e.member([[p[0], Y - 0.3, p[1]], [q[0], Y - 0.6, q[1]]], 0.06, 0.06, 2, 0, 0);
      }
    }
  }
  if (!ultra) {
    // Round section over the handrail.
    e.use(railS());
    for (const sd of [-1, 1]) for (const [a, b] of runs(l, sd)) {
      const o = offsetLine(l.slice(a, b + 1), sd * (HW - 0.05));
      e.member(o.map((p): P3 => [p[0], Y + RAIL_H - 0.02, p[1]]), 0.11, 0.11, 6, 0, 1);
    }
  }
}

const railS = () => sf('rail', { color: 0xd09a34, scan: 'metal-painted', scanStrength: 0.4, roughness: 0.6, metalness: 0, variation: 0.12, bake: false });

export function buildSkyway(e: Emit, M: Mats, lod: Lod) {
  const deckS = sf('walk', { color: 0x424448, roughness: 0.8, metalness: 0, variation: 0.2, scan: 'concrete', scanStrength: 0.4 });
  const under = sf('strip', { color: 0x4e4c4c, roughness: 0.7, metalness: 0.15, bake: false });
  const strip = sf('strip', { color: 0x9a7434, roughness: 0.65, bake: false });
  const rail = railS();
  const post = sf('rail', { color: 0xc0803a, scan: 'metal-painted', scanStrength: 0.4, roughness: 0.65, metalness: 0, variation: 0.12, bake: false });
  e.ox = 0; e.oz = 0; e.id = 1;
  const step = [1.6, 5, 14][lod];
  const span = thin(smoothLine(SKYWAY), step);
  const ends = ['grove-north', 'grove-south'].map((id) => SITES.find((s) => s.id === id)!);

  // Extend the span onto the collars.
  const ang = (t: TreeSite, p: readonly number[]) => Math.atan2(p[1] - t.z, p[0] - t.x);
  const a0 = ang(ends[0], span[0]), a1 = ang(ends[1], span[span.length - 1]);
  const line: P2[] = [around(ends[0], a0, a0, 1)[0], ...span, around(ends[1], a1, a1, 1)[0]];
  const acc = [0];
  for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = acc[acc.length - 1];

  const band = (l: P2[], s: typeof rail, d0: number, y0: number, d1: number, y1: number, nUp: number, glow: number, dist: (i: number) => number, len: number) => {
    e.use(s); e.glow = glow;
    const A = offsetLine(l, d0), B = offsetLine(l, d1);
    let pa = -1, pb = -1;
    for (let i = 0; i < l.length; i++) {
      const p = l[Math.max(0, i - 1)], q = l[Math.min(l.length - 1, i + 1)];
      const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1;
      const rx = -dz / L, rz = dx / L;
      // outward normal in (right, up) for a band traversed clockwise
      const ex = d1 - d0, ey = y1 - y0, el = Math.hypot(ex, ey) || 1;
      const nr = (-ey / el) * nUp, ny = (ex / el) * nUp;
      const d = dist(i);
      e.pr = d / len;
      const a = e.v(A[i][0], Y + y0, A[i][1], rx * nr, ny, rz * nr, d, 0), c = e.v(B[i][0], Y + y1, B[i][1], rx * nr, ny, rz * nr, d, el);
      if (i > 0) e.quad(pa, pb, c, a);
      pa = a; pb = c;
    }
    e.glow = 1; e.pr = 0;
  };

  const deck = (l: P2[], dist: (i: number) => number, len: number, rails: number[]) => {
    band(l, deckS, -HW, 0, HW, 0, 1, 0, dist, len);
    if (lod < 2) band(l, under, -HW, -0.25, HW, -0.25, -1, 0.05, dist, len);
    // Two tubular stringers under the floor beams.
    if (lod === 0) for (const sd of [-1, 1]) { e.use(M.dark); e.member(offsetLine(l, sd * 0.6).map((p): P3 => [p[0], Y - 0.45, p[1]]), 0.3, 0.3, 5, 0, 0); }
    for (const sd of [-1, 1]) {
      band(l, strip, sd * HW, -0.28, sd * HW, 0.06, sd, 1, dist, len);
    }
    for (const sd of rails) for (const [a, b] of runs(l, sd)) {
      const r = l.slice(a, b + 1), at = (i: number) => dist(a + i);
      const d = sd * (HW - 0.05);
      if (lod === 0) {
        // Round handrail, set in over the kinked posts.
        const N = 6, rr = 0.045;
        for (let k = 0; k < N; k++) {
          const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2;
          band(r, rail, d + Math.cos(a0) * rr, RAIL_H - 0.02 + Math.sin(a0) * rr, d + Math.cos(a1) * rr, RAIL_H - 0.02 + Math.sin(a1) * rr, 1, 1.2, at, len);
        }
        const o = d + sd * 0.06;
        band(r, post, o, 0.04, o, 0.16, sd, 0.8, at, len);
        for (const h of [0.78, 0.9, 1.02]) band(r, M.cable, d + sd * (0.06 - (h - 0.75) * 0.2), h, d + sd * (0.06 - (h - 0.75) * 0.2), h + 0.012, sd, 0, at, len);
        band(r, M.cable, o, 0.745, o, 0.76, sd, 0, at, len);
        band(r, M.mesh, o, 0.16, o, 0.75, sd, 0, at, len);
        posts(r, sd, dist(a), len);
      } else if (lod === 1) { band(r, rail, d, RAIL_H - 0.15, d, RAIL_H, sd, 1, at, len); band(r, post, d, 0.3, d, 0.55, sd, 1, at, len); }
      else band(r, rail, d, 0.5, d, RAIL_H, sd, 1, at, len);
    }
  };

  const posts = (l: P2[], sd: number, d: number, len: number) => {
    e.use(post);
    const o = offsetLine(l, sd * (HW - 0.05));
    for (let i = 0; i < l.length - 1; i++) {
      const A = o[i], B = o[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const n = Math.max(1, Math.round(L / 0.8));
      const ux = (B[0] - A[0]) / (L || 1), uz = (B[1] - A[1]) / (L || 1);
      const nx = -uz * sd, nz = ux * sd;
      for (let k = 0; k < n; k++) {
        const x = A[0] + ((B[0] - A[0]) * k) / n, z = A[1] + ((B[1] - A[1]) * k) / n;
        e.pr = (d + (L * k) / n) / len;
        const h = (((i * 7 + k * 3) % 11) / 10);
        e.glow = 0.85 + 0.2 * h; e.k = 0.95 + 0.1 * h;
        // Flat plate standing across the rail, kinked inward under the handrail.
        const q = (out: number, y: number, f = 0, side = 0) => e.v(x + nx * out + ux * f, Y + y, z + nz * out + uz * f, side ? nx : ux, 0, side ? nz : uz, out, y);
        e.quad(q(0.02, 0), q(0.13, 0), q(0.13, 0.75), q(0.02, 0.75));
        e.quad(q(0.02, 0.75), q(0.13, 0.75), q(0.03, RAIL_H - 0.04), q(-0.04, RAIL_H - 0.04));
        e.quad(q(0.08, 0, -0.025, 1), q(0.08, 0, 0.025, 1), q(0.08, 0.75, 0.025, 1), q(0.08, 0.75, -0.025, 1));
        e.quad(q(0.08, 0.75, -0.025, 1), q(0.08, 0.75, 0.025, 1), q(0, RAIL_H - 0.04, 0.025, 1), q(0, RAIL_H - 0.04, -0.025, 1));
      }
      d += L;
    }
    e.pr = 0; e.glow = 1; e.k = 1;
  };
  deck(line, (i) => acc[i], total, [-1, 1]);

  ends.forEach((t, i) => {
    const a = i === 0 ? a0 : a1, n = [28, 14, 8][lod];
    const gap = 0.24;
    // Walk so that the outside is on the right (counter-clockwise seen from above: decreasing atan2 angle).
    const l = around(t, a - gap, a - Math.PI * 2 + gap, n);
    const per = (Math.PI * 2 * RING) / n;
    deck(l, (j) => j * per, n * per, [1]);
  });

  if (lod < 2) {
    // Hangers rise from outriggers under the deck edges. Any that would cross a rider's space is left out.
    const full = thin(smoothLine(SKYWAY), lod === 0 ? 2.6 : 7);
    const w = lod === 0 ? 0.06 : 0.16;
    const supports = SITES.slice(1, 6);
    for (const sd of [-1, 1]) {
      const edge = offsetLine(full, sd * (HW - 0.2)), tip = offsetLine(full, sd * (HW + (sd > 0 ? 1.5 : 2.0)));
      for (let i = 1; i < full.length - 1; i++) {
        const lo: P3 = [tip[i][0], Y - 0.6, tip[i][1]];
        const near = supports.map((t) => ({ t, d: Math.hypot(t.x - lo[0], t.z - lo[2]) })).filter((q) => q.d < 45).sort((m, n) => m.d - n.d);
        for (const { t } of near.slice(0, 3)) {
          const s = SHAPES[t.h], r = s.dishR - 0.3;
          const an = Math.atan2(lo[2] - t.z, lo[0] - t.x) + (((i % 5) - 2) / 2) * 0.3;
          const hi: P3 = [t.x + Math.cos(an) * r, s.dishY - 0.6, t.z + Math.sin(an) * r];
          // Only steep hangers look like they carry load.
          if (hi[1] - lo[1] < 0.5 * Math.hypot(hi[0] - lo[0], hi[2] - lo[2])) continue;
          let clear = true;
          for (let f = 0; f <= 0.8 && clear; f += 0.03) clear = !inRideSpace(lo[0] + (hi[0] - lo[0]) * f, lo[1] + (hi[1] - lo[1]) * f, lo[2] + (hi[2] - lo[2]) * f);
          if (!clear) continue;
          e.use(M.cable); e.member([lo, hi], w, w, 2, 0, 0);
          if (lod === 0) {
            e.use(M.dark); e.member([[edge[i][0], Y - 0.3, edge[i][1]], [lo[0], lo[1] + 0.04, lo[2]]], 0.14, 0.1, 3, 0, 0);
            // Turnbuckle at the foot of the hanger.
            const f = 0.7 / Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
            e.member([lo, [lo[0] + (hi[0] - lo[0]) * f, lo[1] + (hi[1] - lo[1]) * f, lo[2] + (hi[2] - lo[2]) * f]], 0.11, 0.09, 3, 0, 0);
          }
          break;
        }
      }
    }
  }
}
