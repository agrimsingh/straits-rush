// Cast-iron frame: columns, pierced trusses, arches and entrance fanlights.
import type { Vec2 } from '../_kit/kit';
import { MASK, nameUV, tagUV, trussChord, trussTop } from './atlas';
import type { Geo, P3 } from './geo';
import type { Look } from './look';
import { BAYS, CEIL, COLLINE, COLUMNS, DECK, DRUM, DRUM_Y, E, FLOOR, G, GATES, KEEP, PITCH, R, T, colU, edgeDist, faceRot, isRoute, octDist, ridgeDist, roofY, wellRaised, type Column } from './plan';
import { innerG } from './roof';
import { jit } from './stalls';
import { BEAR0, BEAR1, BEARINGS, FRAME, FRAME_POSTS } from './support';

const under = (u: number, d: number) => roofY(Math.min(Math.abs(u), Math.abs(d - R), G)) - 0.16;
const edge = (g: Geo, x: number, z: number) => edgeDist(g.wx(x, z), g.wz(x, z));
/** Lowest allowed height for overhead members at a point in the current frame. */
const floorAt = (g: Geo, x: number, z: number) => (edge(g, x, z) < KEEP ? BEAR1 - 0.05 : 0);
/** Whether a column stands at a point in the current frame. */
const stands = (g: Geo, x: number, z: number) => edge(g, x, z) >= KEEP;
/** Underside of the roof at a plan point. */
function ceilAt(x: number, z: number) {
  if (octDist(x, z) < DRUM) return DECK;
  const ang = Math.atan2(x, z) / (Math.PI / 4), w = Math.floor(ang);
  const gw = octDist(x, z) < R ? innerG(w) : G;
  return roofY(Math.min(gw, ridgeDist(x, z))) - 0.2;
}

function column(g: Geo, L: Look, c: Column) {
  if (c.hung) return;
  const top = c.top - 0.2;
  g.at(c.x, c.z, faceRot(c.k), () => {
    const gap = edgeDist(c.x, c.z), tight = gap < 1.1, rich = gap < 7 || (c.d > 32 && Math.abs(c.u) < 4);
    const cap = c.tall ? 8.4 : tight ? Math.max(top - 0.85, CEIL - 0.4) : Math.min(top - 1.1, E - 0.9), flare = tight ? 0.8 : 1;
    g.field = (_x, y) => 0.9 + 0.9 * Math.exp(-Math.abs(y - cap - 0.4) / 0.8);
    g.set(1.05 + 0.1 * jit(c.x + c.z));
    const r = c.tall ? 0.22 : 0.17, f = FLOOR, h = cap - f;
    g.lathe(L.iron, [[r * 1.9, -0.3], [r * 1.9, 0.35], [r * 1.5, 0.45], [r * 1.5, 0.95], [r * 1.75, 1.0], [r * 1.75, 1.08], [r * 1.1, 1.2], [r, h - 0.1], [r * 1.35, h], [r * 1.1, h + 0.1], [r * 2.1 * flare, h + 0.55], [r * 2.2 * flare, h + 0.68], [r * 0.9, h + 0.7], [r * 0.9, top - f + 0.1]], 0, f, 0, rich ? 10 : 8);
    g.blk(L.iron, 0, cap + 0.6, 0, r * 4.6 * flare, 0.14, r * 4.6 * flare, '');
    g.bevel(L.iron, -r * 2, f - 0.3, -r * 2, r * 2, f + 0.18, r * 2, 0.05);
    if (rich) {
      // fluting on the pedestal, acanthus leaves and volutes on the capital
      for (let i = 0; i < 8; i++) g.at(0, 0, (i * Math.PI) / 4, () => {
        g.opoly(L.iron, [[-0.03, f + 0.5, r * 1.5], [0, f + 0.5, r * 1.68], [0, f + 0.92, r * 1.68], [-0.03, f + 0.92, r * 1.5]], [-0.5, 0, 1]);
        g.opoly(L.iron, [[0.03, f + 0.5, r * 1.5], [0, f + 0.5, r * 1.68], [0, f + 0.92, r * 1.68], [0.03, f + 0.92, r * 1.5]], [0.5, 0, 1]);
        const o = r * 2.5 * flare;
        g.opoly(L.iron, [[-0.06, cap + 0.1, r * 1.15], [0.06, cap + 0.1, r * 1.15], [0.09, cap + 0.4, o * 0.95], [0, cap + 0.52, o * 1.08], [-0.09, cap + 0.4, o * 0.95]], [0, -0.4, 1]);
        if (i % 2) g.blk(L.iron, 0, cap + 0.42, o, 0.14, 0.16, 0.12, '');
      });
      g.lathe(L.iron, [[r * 1.05, 0], [r * 1.3, 0.05], [r * 1.05, 0.12]], 0, f + 2.6, 0, 10);
    } else for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; g.blk(L.iron, Math.cos(a) * r * 2.4, cap + 0.42, Math.sin(a) * r * 2.4, 0.16, 0.2, 0.16, ''); }
    if (c.tall) {
      for (const y of [4.6, 10.6]) g.lathe(L.iron, [[r, 0], [r * 1.4, 0.06], [r * 1.4, 0.16], [r, 0.22]], 0, y, 0, 10);
      g.field = null; g.set(1.3); g.disc(L.print, 0, 4.15, r + 0.04, 0.26, 12, tagUV(c.k));
      g.at(0, 0, Math.PI, () => g.disc(L.print, 0, 4.15, r + 0.04, 0.26, 12, tagUV(c.k)));
    }
    g.field = null;
  });
}

/** Cast rosette with depth. */
function rosette(g: Geo, L: Look, x: number, y: number, z: number, r: number) {
  g.ring(L.iron, x, y, z, r, r * 0.16, 12, 0.1);
  g.ring(L.iron, x, y, z, r * 0.55, r * 0.1, 8, 0.07);
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.rod(L.iron, [x, y, z], [x + Math.cos(a) * r, y + Math.sin(a) * r, z], r * 0.06); }
  g.disc(L.iron, x, y, z + 0.04, r * 0.22, 8);
}

/** Pierced truss in the local z plane, from apex x=0 toward columns at ±half. */
function truss(g: Geo, L: Look, half: number, z: number, top: (u: number) => number, apexY: number, light = 1, solid = false) {
  g.set(light);
  const H = half * (PITCH / 0.62), rich = g.lod === 0 && (solid || edge(g, 0, z) < 6);
  for (const s of [-1, 1]) {
    const n = g.lod === 0 ? (rich ? 6 : 8) : 4;
    const pts: { u: number; t: number; c: number }[] = [];
    for (let i = 0; i <= n; i++) {
      const q = i / n, u = s * q * half, t = Math.min(top(u), apexY - PITCH * q * half);
      const c = Math.max(Math.min(t - 0.2, apexY - (0.98 - trussChord(q)) * H), Math.min(t - 0.12, floorAt(g, u, z)));
      pts.push({ u, t, c });
    }
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1];
      if (g.lod === 0) {
        if (rich) {
          // modelled web: posts, rings and scrolls between the chords
          const w = Math.abs(b.u - a.u), mu = (a.u + b.u) / 2, mc = (a.c + b.c) / 2 + 0.1, mt = (a.t + b.t) / 2 - 0.22, dep = mt - mc;
          if (i > 0) g.strip(L.iron, [[a.u, a.c + 0.05], [a.u + s * 0.08, (a.c + a.t) / 2], [a.u, a.t - 0.15]], z, 0.07, 0.08);
          const r = Math.min(w * 0.42, dep * 0.45, 0.42);
          if (r > 0.08) {
            const my = (mc + mt) / 2;
            if (i % 2) g.curl(L.iron, mu, my, z, r, 0.055, s > 0 ? 1.6 : 1.5, s, 8, 0.07);
            else { g.ring(L.iron, mu, my, z, r, 0.06, 8, 0.07); g.ring(L.iron, mu, my, z, r * 0.5, 0.04, 6, 0.06); }
            if (dep > r * 2 + 0.25) {
              g.strip(L.iron, [[mu, my + r], [mu, mt + 0.05]], z, 0.06, 0.07); g.strip(L.iron, [[mu, my - r], [mu, mc - 0.05]], z, 0.06, 0.07);
              const r2 = Math.min(w * 0.3, (dep / 2 - r) * 0.5);
              if (r2 > 0.1) { g.curl(L.iron, mu, mt - r2, z, r2, 0.045, 1.57, -s, 6, 0.06); g.curl(L.iron, mu, mc + r2, z, r2, 0.045, -1.57, s, 6, 0.06); }
            }
          }
          g.bar(L.iron, a.u, a.c + 0.07, b.u, b.c + 0.07, z, 0.14, 0.18);
        } else {
          const r = MASK.truss, U = (q: number) => r[0] + (r[2] - r[0]) * q, V = (q: number) => r[1] + (r[3] - r[1]) * q;
          const q0 = i / n, q1 = (i + 1) / n;
          g.use(L.ironCut);
          g.q(g.v(a.u, a.c, z, 0, 0, 1, U(q0), V(trussChord(q0))), g.v(b.u, b.c, z, 0, 0, 1, U(q1), V(trussChord(q1))), g.v(b.u, b.t, z, 0, 0, 1, U(q1), V(trussTop(q1))), g.v(a.u, a.t, z, 0, 0, 1, U(q0), V(trussTop(q0))));
          g.bar(L.iron, a.u, a.c + 0.04, b.u, b.c + 0.04, z, 0.12, 0.14);
        }
      } else {
        g.bar(L.iron, a.u, a.c + 0.1, b.u, b.c + 0.1, z, 0.3, 0.15);
        if (i > 0 && a.t - a.c > 0.6) g.rectZ(L.iron, a.u - 0.08, a.u + 0.08, a.c, a.t, z);
      }
    }
    g.bar(L.iron, 0, pts[0].t - 0.1, s * half, pts[n].t - 0.1, z, g.lod ? 0.35 : 0.26, 0.16);
    // foot of a truss whose column is gone bears on the transfer frame
    if (!stands(g, s * half, z)) g.blk(L.iron, s * half, BEAR1 - 0.1, z, 0.24, Math.max(0.3, pts[n].t - BEAR1), 0.24, 'yY');
  }
  if (g.lod === 0) {
    const r = Math.min(0.6, half * 0.14);
    if (rich) { g.bar(L.iron, 0, apexY - 1.6, 0, apexY - 0.1, z, 0.1, 0.1); rosette(g, L, 0, apexY - 0.85, z, r); }
    else { g.disc(L.ironCut, 0, apexY - 0.85, z, r, 12, MASK.medal); g.annulus(L.iron, 0, apexY - 0.85, z - 0.04, r - 0.06, r + 0.02, 12); }
  }
}

/** Straight girder with pierced brackets, from (x0,z0) to (x1,z1) at height y. */
function girder(g: Geo, L: Look, x0: number, z0: number, x1: number, z1: number, y: number, drop = 1.5, light = 1) {
  const len = Math.hypot(x1 - x0, z1 - z0), rot = -Math.atan2(z1 - z0, x1 - x0);
  let lim = 0;
  for (let i = 0; i <= 8; i++) lim = Math.max(lim, floorAt(g, x0 + ((x1 - x0) * i) / 8, z0 + ((z1 - z0) * i) / 8));
  const yy = Math.max(y, lim + 0.35), near = edge(g, (x0 + x1) / 2, (z0 + z1) / 2) < 8 || Math.hypot(g.wx(x0, z0), g.wz(x0, z0)) > 32;
  const s0 = stands(g, x0, z0), s1 = stands(g, x1, z1);
  g.at(x0, z0, rot, () => {
    g.set(light);
    g.box(L.iron, 0, yy - 0.3, -0.06, len, yy, 0.06, 'xX');
    if (g.lod > 0) return;
    if (near) g.box(L.iron, 0, yy - 0.32, -0.12, len, yy - 0.27, 0.12, 'xX');
    const dd = Math.min(drop, yy - 0.3 - lim), w = Math.min(len * 0.42, Math.max(dd, 0.1) * 1.2);
    if (dd < 0.4) return;
    if (s0) bracket(g, L, 0.12, yy - 0.28, w, dd, 0, near);
    if (s1) bracket(g, L, len - 0.12, yy - 0.28, -w, dd, 0, near);
    frieze(g, L, 0.12 + (s0 ? w : 0), len - 0.12 - (s1 ? w : 0), yy - 0.28, Math.min(0.5, dd), near);
  });
}
function bracket(g: Geo, L: Look, x: number, y: number, w: number, h: number, z = 0, solid = true) {
  // lower rib following the mask's curve
  const P = (t: number): Vec2 => { const a = (1 - t) ** 3, b = 3 * t * (1 - t) ** 2, c = 3 * t * t * (1 - t), d = t ** 3; return [x + w * (a + b * 0.49 + c * 0.18 + d * 0.13), y - h * (a * 0.13 + b * 0.17 + c * 0.49 + d)]; };
  if (!solid) { g.card(L.ironCut, [x, y - h, z], [x + w, y - h, z], [x + w, y, z], [x, y, z], MASK.spandrel); return; }
  const m = Math.min(Math.abs(w), h), sg = Math.sign(w);
  g.strip(L.iron, [0, 0.2, 0.4, 0.6, 0.8, 1].map(P), z, 0.08, 0.09);
  g.strip(L.iron, [[x + sg * 0.04, y - h], [x + sg * 0.04, y - 0.04], [x + w, y - 0.04]], z, 0.08, 0.08);
  const cx = x + w * 0.22, cy = y - h * 0.22;
  g.ring(L.iron, cx, cy, z, m * 0.14, 0.05, 8, 0.07);
  g.curl(L.iron, x + w * 0.5, y - h * 0.14, z, m * 0.08, 0.04, 1.57, sg, 6, 0.06);
  g.curl(L.iron, x + w * 0.14, y - h * 0.5, z, m * 0.08, 0.04, sg > 0 ? 3.14 : 0, -sg, 6, 0.06);
}
function frieze(g: Geo, L: Look, x0: number, x1: number, y: number, h: number, solid = true) {
  if (x1 - x0 < 0.5) return;
  if (solid) {
    const n = Math.max(1, Math.round((x1 - x0) / 0.5)), w = (x1 - x0) / n, r = Math.min(w, h) * 0.36;
    for (let i = 0; i < n; i++) {
      const cx = x0 + (i + 0.5) * w;
      g.ring(L.iron, cx, y - r - 0.02, 0, r, 0.04, 6, 0.05);
      g.strip(L.iron, [0, 1, 2, 3, 4].map((j): Vec2 => [cx - (w / 2) * Math.cos((j / 4) * Math.PI), y - h * 0.62 - Math.sin((j / 4) * Math.PI) * h * 0.32]), 0, 0.04, 0.05);
      g.strip(L.iron, [[cx - w / 2, y], [cx - w / 2, y - h * 0.62]], 0, 0.04, 0.05);
    }
    return;
  }
  const n = Math.max(1, Math.round((x1 - x0) / (h * 4)));
  for (let i = 0; i < n; i++) g.rectZ(L.ironCut, x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n, y - h, y, 0, MASK.frieze);
}

/** Spoked semicircular fanlight on both faces of a backing board. */
function fanSpokes(g: Geo, L: Look, z: number, y0: number, rx: number, ry: number) {
  const sy = ry / rx, seg = g.lod === 0 ? 20 : g.lod === 1 ? 10 : 6;
  g.set(2.0);
  for (const side of g.lod === 0 ? [1, -1] : [1]) g.at(0, z + side * 0.1, side > 0 ? 0 : Math.PI, () => {
    const ring = (a: number, b: number, n: number) => (g.lod || side < 0 ? g.annulus(L.iron, 0, y0, 0.02, a, b, n, sy, 0, Math.PI) : g.arc(L.iron, 0, y0, 0, a, b, 0.12, n, sy, 0, Math.PI));
    ring(rx - 0.22, rx, seg);
    if (g.lod === 2) {
      for (let i = 1; i < 6; i++) {
        const a = (i / 6) * Math.PI, c = Math.cos(a), s = Math.sin(a), o = 0.12;
        g.card(L.iron, [-s * o, y0 + c * o, 0.02], [s * o, y0 - c * o, 0.02], [rx * c + s * o, y0 + ry * s - c * o, 0.02], [rx * c - s * o, y0 + ry * s + c * o, 0.02], [0, 0, 1, 1]);
      }
      return;
    }
    ring(rx * 0.7, rx * 0.74, seg);
    const hub = Math.min(rx * 0.3, ry * 0.36), hr = 0.27;
    g.use(L.iron);
    const o = g.v(0, y0, 0.04, 0, 0, 1, 0, 0);
    let p = g.v(rx * hr, y0, 0.04, 0, 0, 1, 1, 0);
    for (let i = 1; i <= seg / 2; i++) { const a = (i / (seg / 2)) * Math.PI, n = g.v(Math.cos(a) * rx * hr, y0 + Math.sin(a) * hub, 0.04, 0, 0, 1, 0, 1); g.tri(o, p, n); p = n; }
    const spokes = g.lod === 0 ? 13 : 7;
    for (let i = 1; i < spokes; i++) {
      const a = (i / spokes) * Math.PI, c = Math.cos(a), s = Math.sin(a);
      g.bar(L.iron, c * rx * (hr - 0.02), y0 + s * hub * 0.95, c * rx * 0.98, y0 + s * ry * 0.98, 0, i % 2 ? 0.09 : 0.14, 0.09);
    }
  });
}

function fanlight(g: Geo, L: Look, k: number) {
  const z = COLLINE, apex = under(0, z);
  if (isRoute(k)) { raceGate(g, L, k); return; }
  const half = colU(k), y0 = E - 0.75, rx = half - 0.1, ry = Math.min(rx, apex - y0 - 0.75);
  g.set(1);
  g.opoly(L.fanBack, [[-half, y0, z - 0.06], [half, y0, z - 0.06], [half, under(half, z), z - 0.06], [0, apex, z - 0.06], [-half, under(half, z), z - 0.06]], [0, 0, 1]);
  fanSpokes(g, L, z - 0.06, y0, rx, ry);
  g.box(L.iron, -half, y0 - 0.3, z - 0.14, half, y0 + 0.04, z + 0.14, 'xX');
  for (const s of [-1, 1]) g.bar(L.iron, 0, apex - 0.1, s * half, under(half, z) - 0.1, z, 0.3, 0.3);
  if (g.lod === 0) {
    for (const s of [-1, 1]) bracket(g, L, s * (half - 0.1), y0 - 0.3, -s * 1.3, 1.4, z);
    g.at(0, z, 0, () => frieze(g, L, -half + 1.4, half - 1.4, y0 - 0.3, 0.5));
    // bunting strung across the entrance
    g.set(1.4);
    const by = y0 - 1.5, sag = (u: number) => by - 0.25 * (1 - (u / half) ** 2);
    g.tube(L.black, [-1, -0.5, 0, 0.5, 1].map((t): P3 => [t * half, sag(t * half), z + 0.3]), 0.012, 3);
    for (let i = 0; i < 22; i++) { const u = -half + 0.3 + (i * (2 * half - 0.6)) / 21, j = jit(k * 40 + i); g.opoly(L.bunting[i % 4], [[u - 0.13, sag(u - 0.13), z + 0.3], [u + (j - 0.5) * 0.08, sag(u) - 0.27 - j * 0.05, z + 0.26 + j * 0.1], [u + 0.13, sag(u + 0.13), z + 0.3]], [0, 0, 1]); }
  }
}

/** Wide portal where the race crosses the column line: a long girder carrying a raised fanlight. */
function raceGate(g: Geo, L: Look, k: number) {
  const [u0, u1] = GATES[k], z = COLLINE, y0 = CEIL + 1.2, apex = under(0, z), half = 4.6;
  const rx = half - 0.3, ry = apex - y0 - 0.4;
  g.set(1);
  g.opoly(L.fanBack, [[-half, y0, z - 0.06], [half, y0, z - 0.06], [half, under(half, z), z - 0.06], [0, apex, z - 0.06], [-half, under(half, z), z - 0.06]], [0, 0, 1]);
  fanSpokes(g, L, z - 0.06, y0, rx, ry);
  g.box(L.iron, u0, y0 - 0.3, z - 0.16, u1, y0 + 0.04, z + 0.16, '');
  if (g.lod === 0) g.box(L.iron, u0, y0 - 0.33, z - 0.22, u1, y0 - 0.28, z + 0.22, '');
  for (const s of [-1, 1]) {
    g.bar(L.iron, 0, apex - 0.1, s * half, under(half, z) - 0.1, z, 0.3, 0.3);
    g.bar(L.iron, s * half, y0, s * half, under(half, z), z, 0.25, 0.3);
    if (g.lod < 2) {
      // pierced infill between the fanlight and the gate posts
      const end = s < 0 ? u0 : u1;
      for (let u = half + 1.2; u < Math.abs(end) - 0.3; u += 1.3) {
        const t = under(u, z);
        g.bar(L.iron, s * u, y0, s * u, t, z, 0.1, 0.12);
        if (g.lod === 0) { const r = Math.min(0.45, (t - y0) / 2 - 0.1); if (r > 0.15) g.arc(L.iron, s * (u - 0.62), (t + y0) / 2, z, r - 0.06, r, 0.08, 10); }
      }
    }
  }
  if (g.lod < 2) {
    // name board hung under the girder, centred on the fanlight
    const b0 = CEIL + 0.06, b1 = y0 - 0.38;
    g.set(1); g.box(L.iron, -1.5, b0, z - 0.06, 1.5, b1, z + 0.06, '');
    for (const x of [-1.1, 1.1]) g.blk(L.iron, x, b1, z, 0.06, 0.12, 0.06, 'yY');
    g.set(1.3); g.rectZ(L.sign, -1.44, 1.44, b0 + 0.04, b1 - 0.04, z + 0.08, nameUV());
    g.card(L.sign, [1.44, b0 + 0.04, z - 0.08], [-1.44, b0 + 0.04, z - 0.08], [-1.44, b1 - 0.04, z - 0.08], [1.44, b1 - 0.04, z - 0.08], nameUV());
  }
}

/** Cast-iron frames over the race corridor and the transfer beams they carry. */
function laneFrame(g: Geo, L: Look) {
  const fine = g.lod === 0;
  g.set(1.3);
  for (const [x, z] of FRAME_POSTS) {
    if (fine) g.lathe(L.iron, [[0.36, -0.2], [0.36, 0.4], [0.27, 0.5], [0.27, 1.1], [0.32, 1.15], [0.2, 1.3], [0.17, BEAR0 - 0.7], [0.24, BEAR0 - 0.6], [0.2, BEAR0 - 0.5], [0.36, BEAR0], [0.36, BEAR0 + 0.1], [0.16, BEAR0 + 0.12], [0.16, BEAR1 + 0.1], [0, BEAR1 + 0.4]], x, 0, z, 10);
    else g.lathe(L.iron, [[0.24, 0], [0.2, BEAR1]], x, 0, z, 5);
  }
  for (const { a, b, kind } of FRAME) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), rot = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const room = (t: number) => ceilAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) - BEAR1;
    g.at(a[0], a[1], rot, () => {
      g.set(1.3);
      const w = kind === 'transfer' ? 0.1 : 0.13;
      if (!fine) { g.box(L.iron, 0, BEAR0, -w, len, BEAR1, w, 'xX'); return; }
      // flanged girder
      g.box(L.iron, 0, BEAR0, -w, len, BEAR0 + 0.07, w, 'xX');
      g.box(L.iron, 0, BEAR1 - 0.07, -w, len, BEAR1, w, 'xX');
      const n = Math.max(2, Math.round(len / (kind === 'frame' ? 0.6 : 0.9)));
      for (let i = 0; i < n; i++) {
        const x0 = (i / n) * len, x1 = ((i + 1) / n) * len;
        g.strip(L.iron, i % 2 ? [[x0, BEAR1 - 0.05], [x1, BEAR0 + 0.05]] : [[x0, BEAR0 + 0.05], [x1, BEAR1 - 0.05]], 0, 0.06, 0.1);
      }
      // arched rib above the tie where the roof allows
      let rise = kind === 'frame' ? 1.4 : 0;
      const arcY = (t: number, r: number) => BEAR1 + r * Math.sin(t * Math.PI) ** 0.7;
      for (let i = 1; i < 12; i++) { const t = i / 12; rise = Math.min(rise, (room(t) - 0.15) / Math.sin(t * Math.PI) ** 0.7); }
      if (rise > 0.45) {
        const m = 12, at = (i: number): Vec2 => [(i / m) * len, arcY(i / m, rise)];
        for (let i = 0; i < m; i++) {
          const p = at(i), q = at(i + 1);
          g.bar(L.iron, p[0], p[1], q[0], q[1], 0, 0.14, 0.2);
          const dep = p[1] - BEAR1;
          if (i > 0) g.strip(L.iron, [[p[0], BEAR1], [p[0], p[1]]], 0, 0.07, 0.1);
          const md = (p[1] + q[1]) / 2 - BEAR1, r = Math.min(0.4, md / 2 - 0.1);
          if (r > 0.12 && dep > 0.2) g.ring(L.iron, (p[0] + q[0]) / 2, BEAR1 + md / 2 - 0.03, 0, r, 0.05, 8, 0.08);
        }
      }
      if (kind === 'frame') for (const t of [0.3, 0.7]) { g.set(0.7); g.box(L.strip, t * len - 0.4, BEAR0 + 0.07, -0.05, t * len + 0.4, BEAR0 + 0.12, 0.05, ''); g.set(1.3); }
    });
  }
  // bearings where trusses and drum columns land
  for (const { col } of BEARINGS) {
    g.set(1.3);
    g.blk(L.iron, col.x, BEAR0 - 0.02, col.z, 0.34, BEAR1 - BEAR0 + 0.08, 0.34, '');
    if (col.tall) g.lathe(L.iron, fine ? [[0.3, BEAR1], [0.2, BEAR1 + 0.4], [0.2, 8.4], [0.42, 9.0], [0.42, 9.1], [0.2, 9.12], [0.2, col.top]] : [[0.22, BEAR1], [0.2, col.top]], col.x, 0, col.z, fine ? 10 : 5);
  }
}

export function buildIron(g: Geo, L: Look) {
  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => fanlight(g, L, k));
  if (g.lod === 2) return;
  for (const c of COLUMNS) {
    if (g.lod === 0) column(g, L, c);
    else if (!c.hung) { g.set(1); g.lathe(L.iron, [[0.25, 0], [0.22, c.top]], c.x, 0, c.z, c.d > 32 || c.tall ? 6 : 4); }
  }
  laneFrame(g, L);
  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => {
    const cu = colU(k);
    for (let i = 0; i < 3; i++) {
      const d = BAYS[i];
      truss(g, L, cu, d, (u) => under(u, d), under(0, d), 1, i === 2);
      for (const s of [-1, 1]) if (stands(g, s * cu, d) || stands(g, s * cu, BAYS[i + 1])) girder(g, L, s * cu, d, s * cu, BAYS[i + 1], Math.min(E - 0.2, under(cu, d) - 0.1, under(cu, BAYS[i + 1]) - 0.1));
    }
    // ties under the ring crossing
    for (const s of [-1, 1]) {
      const from = isRoute(k) ? GATES[k][s < 0 ? 0 : 1] : s * cu;
      girder(g, L, from, COLLINE, s * COLLINE * T, COLLINE, E + 1.05, 1.4, 1.1);
      g.set(1);
      // eave brackets under the overhang
      if (g.lod === 0 && edge(g, from, COLLINE + 1) > 1) g.at(from, COLLINE, -Math.PI / 2, () => bracket(g, L, 0.1, under(from, COLLINE + 0.4) - 0.35, 1.3, 1.1));
      if (g.lod === 0) {
        // purlins
        for (const q of edge(g, s * 3, 22) < 6 ? [1.3, 2.6, 4.0] : [2.2, 4.2]) {
          const y = under(q, 20) - 0.2, w = q === 1.3 ? 0.08 : 0.12;
          g.beam(L.iron, [s * q, y, 14.5], [s * q, y, R - q], w, 0.18);
          g.beam(L.iron, [s * q, y, R + q], [s * q, y, COLLINE + 1.6], w, 0.18);
          g.beam(L.iron, [s * q, y, R + q], [s * (R + q) * T, y, R + q], w, 0.18);
        }
      }
    }
    buildRing(g, L, k);
  });
}

function buildRing(g: Geo, L: Look, k: number) {
  g.set(1);
  // ridge beams
  g.box(L.iron, -0.08, under(0, 20) - 0.3, DRUM, 0.08, under(0, 20) - 0.05, COLLINE, 'Y');
  g.box(L.iron, -R * T, under(0, 20) - 0.3, R - 0.08, R * T, under(0, 20) - 0.05, R + 0.08, 'Y');
  // valley beams
  if (g.lod === 0) for (const s of [-1, 1]) {
    const gw = innerG(s > 0 ? k : k - 1);
    const v = (u: number, d: number): P3 => [s * u, under(u, d) - 0.06, d];
    g.beam(L.iron, v(DRUM * T, DRUM), v(gw, gw / T), 0.2, 0.22);
    g.beam(L.iron, v(0, R), v(gw, R - gw), 0.2, 0.26);
    const w = s * (gw - 0.1), yy = roofY(gw) - 0.28;
    g.beam(L.iron, [w, yy, gw / T + 0.2], [w, yy, R - gw + 0.1], 0.2, 0.3);
    g.beam(L.iron, [w, yy, R - gw + 0.1], [s * (R - gw) * T, yy, R - gw + 0.1], 0.2, 0.3);
    // rafters across the outer ring
    for (const u of [7.2, 8.4, 10, 11.6]) g.beam(L.rafter, [s * u, under(u, R) - 0.1, R], [s * u, under(u, COLLINE + 0.6) - 0.1, COLLINE + 0.6], 0.1, 0.14);
  }
  // portal from each first column to the nearest drum column
  for (const s of [-1, 1]) {
    const cu = colU(k), y = Math.min(E - 0.2, under(cu, BAYS[0]) - 0.4);
    if (!wellRaised(s < 0 ? (k + 7) % 8 : k) && edge(g, s * cu, BAYS[0]) > 1) girder(g, L, s * cu, BAYS[0], s * DRUM * T, DRUM, y, 1.6);
  }
  const hw = DRUM * T;
  girder(g, L, -hw, DRUM - 0.05, hw, DRUM - 0.05, 9.2, 2.0, 1.1);
  truss(g, L, hw - 0.1, DRUM - 0.3, (u) => Math.min(DRUM_Y - 0.5, roofY(Math.abs(u)) + 1.6), Math.min(DRUM_Y - 0.5, roofY(0) + 1.6), 1.2, true);
  // ribs climbing the drum and converging under the lantern
  g.set(1.3);
  const ring = 3.6, ringY = DECK - 0.55, fine = g.lod === 0;
  const foot: P3 = [hw, 9.2, DRUM - 0.25], knee: P3 = [hw - 0.1, DRUM_Y - 0.5, DRUM - 0.25], head: P3 = [ring * T, ringY, ring];
  g.beam(L.iron, foot, knee, 0.22, 0.26);
  g.beam(L.iron, knee, head, 0.22, 0.3);
  g.beam(L.iron, [-ring * T, ringY, ring], head, 0.24, 0.3);
  g.beam(L.iron, [-hw, DRUM_Y - 0.5, DRUM - 0.25], knee, 0.2, 0.26);
  g.beam(L.iron, [0, DRUM_Y - 0.5, DRUM - 0.25], [0, ringY, ring], 0.16, 0.24);
  if (!fine) return;
  // curved lower chord and web under each rib, in the rib's vertical plane
  g.at(0, 0, Math.PI / 8 - Math.PI / 2, () => {
    const c8 = Math.cos(Math.PI / 8), x0 = (DRUM - 0.25) / c8, x1 = ring / c8, n = 6;
    const up = (t: number): Vec2 => [x0 + (x1 - x0) * t, knee[1] + (ringY - knee[1]) * t];
    const lo = (t: number): Vec2 => { const p = up(t); return [p[0] - 0.2 * (1 - t), p[1] - 0.15 - 2.6 * (1 - t) ** 2]; };
    for (let i = 0; i < n; i++) {
      const p = lo(i / n), q = lo((i + 1) / n), r = up((i + 1) / n), s = up(i / n);
      g.bar(L.iron, p[0], p[1], q[0], q[1], 0, 0.12, 0.16);
      g.strip(L.iron, [p, s], 0, 0.07, 0.1);
      const dep = (s[1] - p[1] + r[1] - q[1]) / 2, rr = Math.min(0.36, dep / 2 - 0.12);
      if (rr > 0.1) g.ring(L.iron, (p[0] + r[0]) / 2, (p[1] + q[1] + r[1] + s[1]) / 4, 0, rr, 0.05, 8, 0.08);
    }
  });
  for (const s of [-1, 1]) g.rod(L.iron, [s * hw * 0.5, DRUM_Y - 0.5, DRUM - 0.25], [0, (DRUM_Y + ringY) / 2 - 0.25, (DRUM + ring) / 2 - 0.12], 0.05);
}
