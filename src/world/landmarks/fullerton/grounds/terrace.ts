// East garden terrace: paving, retaining edge, tensile canopy, pergola and fittings.
import type { Vec3 } from '../../_kit/kit';
import { on } from '../geom';
import { eastF, type V } from '../plan';
import { CANOPY, EDGE, FLOOR, UPLIGHTS, LAMPS, MARQUEE, NORTH_END, PATH, PERGOLA, PLANTERS, STEPS, URNS, WALK, WALK_N, WALK_S, urnFloor } from './layout';
import { baluster, both, box, cluster, edge, hash, horiz, lattice, mouldedRail, mound, oquad, post, run, type C } from './model';
import { bench, chandelier, dining, fitting, lampPost, lantern, lowTable, pendant, sofa, trough, urn } from './props';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function floor(c: C) {
  const { b, m } = c;
  b.cap(m.paveGrey, EDGE, FLOOR);
  // Warm sandstone apron along the front, framed by a dark band.
  if (c.lod < 2) {
    horiz(b, m.pave, -21.4, NORTH_END, 0, 4.0, FLOOR + 0.01);
    horiz(b, m.band, -16, 23, 4.0, 4.3, FLOOR + 0.012);
    for (let s = -14.25; s < 26; s += 5.7) horiz(b, m.band, s - 0.12, s + 0.12, 0.3, 4.0, FLOOR + 0.014);
    // Banded panels across the main terrace.
    for (const s of [-10.5, -5, 0.5, 6, 11.5]) horiz(b, m.band, s - 0.1, s + 0.1, 4.3, 14.2, FLOOR + 0.012);
    for (const o of [9.2, 14.2]) horiz(b, m.band, -10.6, 11.6, o - 0.1, o + 0.1, FLOOR + 0.014);
  }
  for (let i = 0; i < EDGE.length - 1; i++) edge(c, EDGE[i], EDGE[i + 1], (L) => {
    if (c.near && i >= 3 && i <= 6) for (const [a, e] of i === STEPS.edge ? [[0, L * STEPS.at - 2.1], [L * STEPS.at + 2.1, L]] : [[-0.3, L + 0.3]]) horiz(b, m.soil, a, e, 0, 2.3, 0.04);
    const gap = i === STEPS.edge ? [L * STEPS.at - STEPS.w / 2, L * STEPS.at + STEPS.w / 2] : null;
    const spans = gap ? [[0, gap[0]], [gap[1], L]] : [[0, L]];
    if (c.lod === 2) { c.b.quad(m.kerb, [0, -0.5, 0], [L, -0.5, 0], [L, FLOOR, 0], [0, FLOOR, 0]); return; }
    for (const [a, e] of spans) {
      // Retaining wall with an overhanging coping.
      run(c, m.stone, a, e, 0, [[0, -0.6], [0, FLOOR - 0.1]], false);
      run(c, m.kerb, a - 0.05, e + 0.05, 0, c.near ? [[0, FLOOR - 0.16], [0.03, FLOOR - 0.16], [0.03, FLOOR - 0.13], [0.08, FLOOR - 0.11], [0.09, FLOOR - 0.09], [0.09, FLOOR - 0.01], [0.07, FLOOR + 0.02], [-0.4, FLOOR + 0.02], [-0.4, FLOOR]] : [[0.06, FLOOR - 0.12], [0.06, FLOOR + 0.02], [-0.4, FLOOR + 0.02]], false);
    }
    if (gap) {
      const [a, e] = gap;
      for (let k = 0; k < 3; k++) box(c, m.kerb, a, e, -0.4, FLOOR - k * 0.15, -0.05 + k * 0.4, 0.4 + k * 0.4, 0.015);
      for (const x of [a - 0.2, e + 0.2]) {
        box(c, m.stone, x - 0.2, x + 0.2, -0.4, FLOOR + 0.5, -0.3, 1.2);
        if (c.near) box(c, m.kerb, x - 0.22, x + 0.22, FLOOR + 0.44, FLOOR + 0.5, -0.32, 1.22, 0, true);
        box(c, m.kerb, x - 0.26, x + 0.26, FLOOR + 0.5, FLOOR + 0.6, -0.36, 1.26, 0.03, c.near);
        lantern(c, x, FLOOR + 0.6, 1.0);
      }
    }
  });
  // Walks along the rest of the front.
  for (const w of [WALK_S, WALK_N]) {
    b.extrude(m.kerb, w, -0.5, WALK.y, { top: m.pave, smooth: 0 });
    if (c.lod < 2) {
      const s0 = Math.min(...w.map((p) => p[0])), s1 = Math.max(...w.map((p) => p[0]));
      horiz(b, m.band, s0, s1, WALK.o - 0.45, WALK.o - 0.15, WALK.y + 0.01);
      for (let s = -42.75; s < 43; s += 5.7) if (s > s0 + 0.5 && s < s1 - 0.5) horiz(b, m.band, s - 0.12, s + 0.12, 0.3, WALK.o - 0.45, WALK.y + 0.01);
    }
  }
  if (c.lod < 2) {
    box(c, m.kerb, -21.8, -21.4, 0, 0.3, 0.3, WALK.o); box(c, m.kerb, NORTH_END, NORTH_END + 0.4, 0, 0.3, 0.3, WALK.o);
    // Slab path across the lawn.
    edge(c, PATH[0], PATH[1], (L) => {
      if (!c.near) { horiz(b, m.kerb, 0.4, L, -1.2, 1.2, 0.06); return; }
      for (let x = 0.5; x < L; x += 0.95) box(c, m.kerb, x, x + 0.8, -0.2, 0.07, -1.2, 1.2);
    });
  }
}

/** Height of the membrane at (s, o): two hipped peaks joined by a sagging ridge. */
export function membraneY(s: number, o: number) {
  const K = CANOPY, mid = (K.o0 + K.o1) / 2, hd = (K.o1 - K.o0) / 2, [p0, p1] = K.peaks, half = (p1 - p0) / 2;
  const dz = Math.min(1, Math.abs(o - mid) / hd);
  const curve = (t: number) => Math.pow(Math.max(0, 1 - t), 1.3);
  let best = 0;
  for (const p of K.peaks) {
    const dx = Math.abs(s - p) / half;
    best = Math.max(best, curve(Math.max(dx, dz) * 0.75 + Math.hypot(dx, dz) * 0.25));
  }
  if (s > p0 && s < p1) {
    const t = (s - p0) / (p1 - p0);
    best = Math.max(best, (0.62 + 0.38 * Math.pow(Math.abs(2 * t - 1), 2)) * curve(dz));
  }
  return K.eave + (K.peak - K.eave) * best;
}

/** One triangular or quad panel of membrane, with seams running up the slope. */
function skin(c: C, A: V, B: V, Cc: V, D: V, nu: number, nv: number) {
  const { b, m } = c, w = Math.hypot(B[0] - A[0], B[1] - A[1]), l = Math.hypot(D[0] - A[0], D[1] - A[1]);
  for (const k of c.lod < 2 ? [1, -1] : [1]) {
    b.begin(m.membrane);
    const ids: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      const x = lerp(lerp(A[0], B[0], u), lerp(D[0], Cc[0], u), v), z = lerp(lerp(A[1], B[1], u), lerp(D[1], Cc[1], u), v);
      const e = 0.15, nx = (membraneY(x - e, z) - membraneY(x + e, z)) / (2 * e), nz = (membraneY(x, z - e) - membraneY(x, z + e)) / (2 * e);
      ids.push(b.vert(x, membraneY(x, z) - (k < 0 ? 0.08 : 0), z, nx * k, k, nz * k, (u - 0.5) * w, v * l));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = ids[j * (nu + 1) + i], d = a + 1, e = a + nu + 2, g = a + nu + 1;
      if (k > 0) { b.tri(a, d, e); b.tri(a, e, g); } else { b.tri(a, e, d); b.tri(a, g, e); }
    }
  }
}

function canopy(c: C) {
  const { b, m } = c, K = CANOPY, mid = (K.o0 + K.o1) / 2, [p0, p1] = K.peaks;
  const n = b.pick(10, 5, 2), P: V = [p0, mid], Q: V = [p1, mid];
  const sw: V = [K.s0, K.o1], se: V = [K.s1, K.o1], ne: V = [K.s1, K.o0], nw: V = [K.s0, K.o0];
  // Light through the fabric is strongest around the peaks.
  const glow = (x: number, _y: number, z: number) => 0.35 + 1.3 * Math.exp(-Math.min(...K.peaks.map((p) => Math.hypot(x - p, z - mid))) / 2.6);
  b.shade({ glow }, () => {
    skin(c, sw, se, Q, P, n * 2, n); skin(c, ne, nw, P, Q, n * 2, n);
    skin(c, se, ne, Q, Q, n, n); skin(c, nw, sw, P, P, n, n);
  });
  const ring: V[] = [sw, se, ne, nw];
  // Valance and perimeter beam.
  b.wall(m.membrane, [...ring, ring[0]], K.eave - 0.28, K.eave, { smooth: 0 });
  if (c.lod === 2) return;
  b.wall(m.membrane, [ring[0], ...ring.slice().reverse()], K.eave - 0.28, K.eave, { smooth: 0 });
  const posts = 4;
  for (let i = 0; i <= posts; i++) for (const o of [K.o0 + 0.15, K.o1 - 0.15]) {
    const s = lerp(K.s0 + 0.15, K.s1 - 0.15, i / posts);
    b.strut(m.white, [s, FLOOR, o], [s, K.eave, o], 0.06, c.near ? 8 : 4);
    if (c.near) {
      b.cylinder(m.steel, s, FLOOR, o, 0.16, 0.03, 8);
      for (const k of [-1, 1]) if ((i > 0 || k > 0) && (i < posts || k < 0)) b.strut(m.white, [s, K.eave - 0.8, o], [s + k * 0.7, K.eave - 0.15, o], 0.025, 3);
    }
  }
  for (const s of [K.s0 + 0.15, K.s1 - 0.15]) b.strut(m.white, [s, FLOOR, mid], [s, K.eave, mid], 0.06, c.near ? 8 : 4);
  for (const p of K.peaks) {
    b.strut(m.white, [p, FLOOR, mid], [p, K.peak, mid], 0.11, c.near ? 10 : 4);
    b.lathe(m.white, [[0.3, -0.25], [0.12, 0.1], [0.05, 0.5], [0, 0.55]], p, K.peak, mid, c.near ? 8 : 4);
    if (c.near) {
      b.cylinder(m.white, p, FLOOR, mid, 0.3, 0.5, 10);
      for (const k of [-1, 1]) { const x = p + k * 2.2; chandelier(c, x, membraneY(x, mid), 3.5, mid, 0.6); }
      lining(c, p, mid, 8, 0);
    }
  }
  for (let i = 0; i < 4; i++) { const a = ring[i], e = ring[(i + 1) % 4]; b.beam(m.white, [a[0], K.eave - 0.12, a[1]], [e[0], K.eave - 0.12, e[1]], 0.1, 0.16); }
  if (!c.near) return;
  // Hip and ridge cables.
  const cable = (a: V, e: V) => {
    const pts: Vec3[] = [];
    for (let k = 0; k <= 8; k++) { const x = lerp(a[0], e[0], k / 8), z = lerp(a[1], e[1], k / 8); pts.push([x, membraneY(x, z) + 0.02, z]); }
    b.tube(m.canvas, pts, 0.035, { radial: 3, caps: false });
  };
  cable(P, sw); cable(P, nw); cable(Q, se); cable(Q, ne); cable(P, Q);
}

/** Draped lining swags radiating under one peak of the canopy. */
export function lining(c: C, p: number, mid: number, n: number, turn: number) {
  const K = CANOPY, hd = (K.o1 - K.o0) / 2;
  for (let i = 0; i < n; i++) {
    const a = ((i + turn) / n) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
    const reach = Math.min(5.2 / Math.max(Math.abs(dx), 1e-3), (hd - 0.2) / Math.max(Math.abs(dz), 1e-3));
    const f = (u: number, v: number): Vec3 => {
      const d = lerp(0.4, reach, v), w = (u - 0.5) * (0.15 + d * 0.8);
      const x = p + dx * d - dz * w, z = mid + dz * d + dx * w;
      return [x, membraneY(x, z) - 0.15 - 0.4 * Math.sin(v * Math.PI) * (1 - 1.6 * Math.abs(u - 0.5)), z];
    };
    c.b.grid(c.m.drape, 2, 5, f); c.b.grid(c.m.drape, 2, 5, f, { flip: true });
  }
}

function marquee(c: C) {
  const { b, m } = c, { s, o, w } = MARQUEE, h = w / 2, y = FLOOR + 2.5;
  const f = (u: number, v: number): Vec3 => {
    const a = Math.floor(Math.min(u, 0.9999) * 4), t = u * 4 - a, k = 1 - v;
    const q = [[-1, 1], [1, 1], [1, -1], [-1, -1], [-1, 1]];
    return [s + lerp(q[a][0], q[a + 1][0], t) * h * k, y + 1.5 * Math.pow(v, 1.4), o + lerp(q[a][1], q[a + 1][1], t) * h * k];
  };
  const n = c.near ? 3 : 1;
  b.grid(m.canvas, 4 * n, n, f, { flat: true });
  if (c.lod === 2) return;
  b.grid(m.canvas, 4 * n, 1, f, { flip: true, flat: true });
  const r: V[] = [[s - h, o + h], [s + h, o + h], [s + h, o - h], [s - h, o - h]];
  b.wall(m.canvas, [...r, r[0]], y - 0.25, y, { smooth: 0 });
  for (const [x, z] of r) b.strut(m.white, [x, FLOOR, z], [x, y, z], 0.04, 4);
  if (c.near) {
    b.wall(m.canvas, [r[0], ...r.slice().reverse()], y - 0.25, y, { smooth: 0 });
    pendant(c, s, y + 1.4, y + 0.1, o, 0.16);
    dining(c, s, FLOOR, o, 0.4, { n: 2 });
  }
}

/** Faint light reaching the creeper from the fittings under the pergola. */
export const creeperGlow = (x: number, _y: number, z: number) => Math.exp(-Math.min(Math.hypot(x - 15.6, z - 10), Math.hypot(x - 19.6, z - 10), ...UPLIGHTS.slice(6).map((u) => Math.hypot(x - u[0], z - u[2]))) / 2.2);

/** Creepers over the rafters, thinning toward the south end. `layer` > 1 adds a further pass of smaller sprays. */
export function creeper(c: C, layer: number) {
  const { m } = c, P = PERGOLA, top = FLOOR + P.h, more = layer > 1, q = more ? 0.75 : 1;
  mound(c, P.s0 + 2.2, P.s1 + 0.2, P.o0 - 0.3, P.o1 + 0.3, top + (more ? 0.34 : 0.28), 0.56 * q, more ? 0.6 : 0.45, layer * 7 + 1, 0.16);
  mound(c, P.s0 + 0.4, P.s0 + 2.0, P.o0 + 3, P.o1 + 0.2, top + 0.24, 0.45 * q, 0.8, layer * 7 + 2, 0.1);
  let k = 50 + layer * 1000;
  const R = () => hash(k++);
  // Hanging fringe along an edge, with a few longer trails.
  const fringe = (a: V, e: V, n: V) => {
    const L = Math.hypot(e[0] - a[0], e[1] - a[1]), d: V = [(e[0] - a[0]) / L, (e[1] - a[1]) / L];
    for (let t = 0; t < L; t += 0.26) {
      const rows = 1 + Math.floor(R() * 1.8 + 1.3 * (0.5 + 0.5 * Math.sin(t * 1.7 + a[1])));
      for (let j = 0; j < rows; j++) {
        const r = (0.36 + R() * 0.16) * q * (1 - j * 0.14), tw = (R() - 0.5) * 0.9 * r, out = (R() - 0.3) * 0.2 - j * 0.1;
        cluster(c, R() < 0.2 ? m.bloom : m.vine, [a[0] + d[0] * (t + (R() - 0.5) * 0.2) + n[0] * out, top + 0.08 - R() * 0.15 - j * 0.36, a[1] + d[1] * t + n[1] * out],
          [d[0] * r + n[0] * tw, 0, d[1] * r + n[1] * tw], [-n[0] * r * 0.4, r * 0.92, -n[1] * r * 0.4], [n[0] * 0.7, 1, n[1] * 0.7], k, 0.3);
      }
    }
  };
  fringe([P.s0 + 2, P.o1 + 0.5], [P.s1 + 0.4, P.o1 + 0.5], [0, 1]);
  fringe([P.s0 + 2, P.o0 - 0.5], [P.s1 + 0.4, P.o0 - 0.5], [0, -1]);
  fringe([P.s1 + 0.45, P.o0], [P.s1 + 0.45, P.o1 + 0.4], [1, 0]);
  // Stems climbing the outer posts.
  const x = (i: number) => lerp(P.s0, P.s1, i / 3);
  for (const [px, z] of [[x(2), P.o1], [x(3), P.o1], [x(3), P.o0], [x(1), P.o1]]) for (let y = FLOOR + 0.9; y < top; y += 0.2) {
    const a = R() * 6.28, r = 0.26 * q, ca = Math.cos(a), sa = Math.sin(a);
    cluster(c, m.vine, [px + ca * 0.08, y, z + sa * 0.08], [-sa * r, 0, ca * r], [0, r * 1.1, 0], [ca, 0.8, sa], k, 0.3);
  }
  // Growth spilling down over the lattice screens.
  const over = (a: V, e: V, n: V, cover: number) => {
    const L = Math.hypot(e[0] - a[0], e[1] - a[1]), d: V = [(e[0] - a[0]) / L, (e[1] - a[1]) / L];
    for (let t = 0.15; t < L; t += more ? 0.5 : 0.34) {
      const drop = cover * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2.3 + a[0] + a[1]))) + R() * 0.4;
      for (let y = top - 0.7; y > top - 0.7 - drop && y > FLOOR + 0.6; y -= 0.36) {
        const r = (0.3 + R() * 0.14) * q, s = t + (R() - 0.5) * 0.2, o = 0.12 + R() * 0.12;
        cluster(c, R() < 0.08 ? m.bloom : m.vine, [a[0] + d[0] * s + n[0] * o, y, a[1] + d[1] * s + n[1] * o],
          [d[0] * r + n[0] * r * (R() - 0.5), 0, d[1] * r + n[1] * r * (R() - 0.5)], [n[0] * r * 0.2, r, n[1] * r * 0.2], [n[0], 0.8, n[1]], k, 0.3);
      }
    }
  };
  over([x(2), P.o1], [x(3), P.o1], [0, 1], 1.9);
  over([x(0) + 1.2, P.o1], [x(1), P.o1], [0, 1], 1.0);
  over([P.s1, P.o0], [P.s1, P.o1], [1, 0], 1.8);
}

function pergola(c: C) {
  const { b, m } = c, P = PERGOLA, top = FLOOR + P.h;
  if (c.lod === 2) { box(c, m.leaf, P.s0, P.s1, top - 0.2, top + 0.3, P.o0, P.o1, 0, true); return; }
  const xs = [0, 1, 2, 3].map((i) => lerp(P.s0, P.s1, i / 3)), zs = [P.o0, P.o1];
  for (const x of xs) for (const z of zs) {
    post(c, m.white, x, z, FLOOR, top, 0.16);
    if (c.near) {
      post(c, m.white, x, z, FLOOR, FLOOR + 0.7, 0.3, 0.3, 0.04);
      post(c, m.white, x, z, top - 0.4, top - 0.32, 0.22); post(c, m.white, x, z, top - 0.32, top - 0.25, 0.28);
      for (const k of [-1, 1]) if ((x > P.s0 || k > 0) && (x < P.s1 || k < 0)) b.beam(m.white, [x, top - 0.85, z], [x + k * 0.6, top - 0.22, z], 0.06);
    }
  }
  for (const z of zs) for (const k of c.near ? [-0.12, 0.12] : [0]) box(c, m.white, P.s0 - 0.5, P.s1 + 0.5, top - 0.25, top, z + k - 0.04, z + k + 0.04, 0, true);
  const step = c.near ? 0.45 : 1.2;
  for (let x = P.s0 - 0.3; x <= P.s1 + 0.35; x += step) {
    box(c, m.white, x - 0.035, x + 0.035, top, top + 0.18, P.o0 - 0.35, P.o1 + 0.35, 0, true);
    // Tapered rafter tails.
    if (c.near) for (const [z, k] of [[P.o0 - 0.35, -1], [P.o1 + 0.35, 1]]) {
      const e = z + k * 0.25;
      for (const sx of [-0.035, 0.035]) oquad(b, m.white, [[x + sx, top, z], [x + sx, top + 0.1, e], [x + sx, top + 0.18, e], [x + sx, top + 0.18, z]], [sx, 0, 0]);
      oquad(b, m.white, [[x - 0.035, top, z], [x + 0.035, top, z], [x + 0.035, top + 0.1, e], [x - 0.035, top + 0.1, e]], [0, -1, k]);
      horiz(b, m.white, x - 0.035, x + 0.035, Math.min(z, e), Math.max(z, e), top + 0.18);
    }
  }
  if (c.near) {
    for (let z = P.o0; z <= P.o1 + 0.01; z += 0.7) box(c, m.white, P.s0 - 0.4, P.s1 + 0.4, top + 0.18, top + 0.23, z - 0.03, z + 0.03, 0, true);
    b.shade({ glow: creeperGlow }, () => creeper(c, 1));
  } else {
    const f = (u: number, v: number): Vec3 => [lerp(P.s0 + 2, P.s1 + 0.4, u), top + 0.4 + 0.2 * Math.sin(u * 17 + v * 9), lerp(P.o1 + 0.5, P.o0 - 0.5, v)];
    b.grid(m.leaf, 6, 5, f); b.grid(m.leaf, 6, 5, f, { flip: true });
  }
  // Lattice screens on the garden side and the north end.
  for (let i = 0; i < 3; i++) if (i !== 1) lattice(c, xs[i] + 0.1, xs[i + 1] - 0.1, FLOOR + 0.2, FLOOR + 2.2, P.o1);
  edge(c, [P.s1, P.o1], [P.s1, P.o0], (L) => { lattice(c, 0.1, L / 2 - 0.1, FLOOR + 0.2, FLOOR + 2.2, 0); lattice(c, L / 2 + 0.1, L - 0.1, FLOOR + 0.2, FLOOR + 2.2, 0); });
  post(c, m.white, P.s1, (P.o0 + P.o1) / 2, FLOOR, top, 0.18);
  for (const x of [15.6, 19.6]) {
    pendant(c, x, top, FLOOR + 2.6, 10, 0.2);
    dining(c, x, FLOOR, 10, x, { n: 4, top: m.wood, seat: m.cushion });
  }
}

/** White balustrade with capped piers and turned balusters along part of an edge. */
function balustrade(c: C, i: number, t0: number, t1: number) {
  const { m } = c;
  edge(c, EDGE[i], EDGE[i + 1], (L) => {
    const a = L * t0, e = L * t1, n = Math.max(1, Math.round((e - a) / 2.8)), z = -0.2;
    mouldedRail(c, m.white, a, e, FLOOR + 0.9, FLOOR + 1.02, z, 0.18);
    box(c, m.white, a, e, FLOOR + 0.08, FLOOR + 0.18, z - 0.08, z + 0.08, 0.02);
    for (let k = 0; k <= n; k++) {
      const x = lerp(a, e, k / n);
      post(c, m.white, x, z, FLOOR, FLOOR + 1.1, 0.24);
      if (c.near) {
        post(c, m.white, x, z, FLOOR, FLOOR + 0.25, 0.3, 0.3, 0.02);
        post(c, m.white, x, z, FLOOR + 1.08, FLOOR + 1.16, 0.32, 0.32, 0.03);
        c.b.lathe(m.white, [[0.07, 0], [0.05, 0.05], [0.11, 0.13], [0.09, 0.22], [0, 0.27]], x, FLOOR + 1.16, z, 6);
      }
      else post(c, m.white, x, z, FLOOR + 1.08, FLOOR + 1.16, 0.32);
      if (k === n) break;
      const x2 = lerp(a, e, (k + 1) / n);
      if (c.near) { const q = Math.round((x2 - x) / 0.27); for (let j = 1; j < q; j++) baluster(c, m.white, lerp(x, x2, j / q), FLOOR + 0.18, z, 0.72, 0.05, 4); }
      else c.b.shade({ phase: FLOOR + 0.18 }, () => both(c, m.railWhite, [[x, FLOOR + 0.18, z], [x2, FLOOR + 0.18, z], [x2, FLOOR + 0.95, z], [x, FLOOR + 0.95, z]]));
    }
  });
}

function furnish(c: C) {
  const { m } = c, K = CANOPY;
  for (const [s0, s1, o0, o1] of PLANTERS) trough(c, s0, s1, o0, o1, FLOOR, 0.5);
  for (const [s, o] of URNS) urn(c, s, urnFloor(s), o);
  for (const [s, o] of LAMPS) lampPost(c, s, 0, o);
  for (const [s, y, o] of UPLIGHTS) fitting(c, s, y, o);
  // Tables under the canopy.
  let k = 0;
  for (const s of [-6.6, -2.2, 2.6, 7.4, 9.9]) for (const o of [K.o0 + 2.2, K.o1 - 2.2]) {
    if (s > 9 && o > 9) continue;
    dining(c, s + (hash(k) - 0.5) * 0.5, FLOOR, o, k++ * 0.7, { n: 4, cloth: true, seat: k % 3 ? m.wicker : m.cushion });
  }
  // Bar counter at the south end.
  box(c, m.wood, -9.9, -9.2, FLOOR, FLOOR + 1.05, 7.0, 11.4);
  box(c, m.kerb, -10.0, -9.1, FLOOR + 1.05, FLOOR + 1.1, 6.9, 11.5, 0.01, c.near);
  // Lounge groups on the open apron.
  for (const s of [3.6, 9.0]) {
    sofa(c, s, FLOOR, 17.2, Math.PI, 2.0);
    lowTable(c, s, FLOOR, 16.0);
    if (c.near) for (const d of [-1, 1]) sofa(c, s + d * 1.5, FLOOR, 15.9, -d * Math.PI / 2, 0.9);
  }
  if (c.near) {
    for (let o = 7.2; o < 11.3; o += 0.7) box(c, m.kerb, -9.2, -9.17, FLOOR + 0.15, FLOOR + 0.9, o, o + 0.04);
    for (let o = 7.6; o < 11; o += 0.9) { c.b.cylinder(m.wicker, -8.7, FLOOR + 0.7, o, 0.18, 0.06, 6); c.b.strut(m.iron, [-8.7, FLOOR, o], [-8.7, FLOOR + 0.7, o], 0.03, 3); }
    for (let o = 7.3; o < 11.2; o += 0.23) c.b.cylinder(hash(o) < 0.5 ? m.brass : m.iron, -9.7, FLOOR + 1.1, o, 0.04, 0.22 + hash(o * 2) * 0.1, 4);
    bench(c, -18.8, FLOOR, 4.1, 0);
    bench(c, -12.0, FLOOR, 10.4, Math.PI / 2, 2.2);
    bench(c, 25.6, FLOOR, 4.5, 0, 2.0); bench(c, 29.0, FLOOR, 4.5, 0, 2.0);
  }
}

export function terrace(c: C) {
  on(c.b, eastF, () => {
    floor(c); canopy(c); marquee(c); pergola(c);
    if (c.lod === 2) return;
    balustrade(c, 3, 0.08, 0.92); balustrade(c, 5, 0.05, 0.95); balustrade(c, 4, 0.05, 0.4);
    furnish(c);
  });
}
