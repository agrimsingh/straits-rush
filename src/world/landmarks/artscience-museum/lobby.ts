// The glazed entry hall, its wing and the lift shaft. Built in a frame with x = across and -z = toward the entrance.
import { rng, type Surface } from '../_kit/kit';
import { DOWN, NEUTRAL, UP, type Geo } from './geo';
import { DECK_Y, HALL, LIFT, pav, PAV_AXIS, WING_AC } from './site';
import { M } from './surfaces';
import { add, cross, dist, dot, lerp, lerp3, madd, mul, norm, sub, type P2, type V3 } from './vec';

const F = DECK_Y + 0.03;
const L = (a: number, c: number, y: number): V3 => [c, y, -a];
const L2 = (a: number, c: number): P2 => [c, -a];
const SILL = 1.25, DOOR_H = 2.8;

/** Hall edges at station a. */
function edges(a: number) {
  const i = a <= HALL[1][0] ? 0 : 1, A = HALL[i], B = HALL[i + 1], t = (a - A[0]) / (B[0] - A[0]);
  return { l: lerp(A[1], B[1], t), r: lerp(A[2], B[2], t), hl: lerp(A[3], B[3], t), hr: lerp(A[4], B[4], t) };
}
const roofY = (a: number, c: number) => { const e = edges(a); return lerp(e.hl, e.hr, (c - e.l) / (e.r - e.l)); };

const outOf = (A: V3, B: V3, inside: V3): V3 => {
  const t = norm(sub(B, A)), o = norm([t[2], 0, -t[0]]);
  return dot(o, sub(lerp3(A, B, 0.5), inside)) < 0 ? mul(o, -1) : o;
};

function pane(g: Geo, s: Surface, pts: V3[], out: V3, seed: number) {
  g.with({ phase: (seed * 0.618) % 1 }, () => g.poly(s, pts, out));
}

/** Leaning, triangulated curtain wall with a white steel diagrid behind it. */
function triWall(g: Geo, A: V3, B: V3, C: V3, D: V3, inside: V3, spill = true) {
  const out = outOf(A, B, inside), len = dist(A, B);
  const at = (u: number, y: number, o = 0) => {
    const f = lerp3(A, B, u), h = lerp3(D, C, u);
    return madd(lerp3(f, h, (y - f[1]) / (h[1] - f[1])), out, o);
  };
  const top = (u: number, o = 0) => madd(lerp3(D, C, u), out, o);
  const n = Math.max(1, Math.round(len / 2.6));
  if (g.lod === 2) {
    g.quad(M.glassDark, A, B, at(1, SILL), at(0, SILL), out);
    g.quad(M.glass, at(0, SILL), at(1, SILL), C, D, out, [[0, 0], [n * 2.4, 0], [n * 2.4, 7.2], [0, 7.2]]);
    return;
  }
  g.quad(M.glassDark, A, B, at(1, SILL), at(0, SILL), out);
  g.quad(M.inDark, at(0, F, -0.08), at(1, F, -0.08), at(1, SILL, -0.08), at(0, SILL, -0.08), mul(out, -1));
  g.bar(M.mullion, at(0, SILL), at(1, SILL), 0.16, 0.1);
  g.bar(M.mullion, add(D, [0, -0.05, 0]), add(C, [0, -0.05, 0]), 0.22, 0.3, UP, true);
  const mid = (u: number) => lerp(SILL, top(u)[1], 0.5);
  const node = (i: number, row: number, o = 0) => {
    const u = Math.min(1, Math.max(0, (i + (row === 1 ? 0.5 : 0)) / n));
    return row === 0 ? at(u, SILL, o) : row === 1 ? at(u, mid(u), o) : top(u, o);
  };
  for (let i = 0; i < n; i++) {
    for (const r of [0, 2]) {
      const a = node(i, r), b = node(i + 1, r), m = node(i, 1), p = node(i - 1, 1);
      pane(g, M.clear, [a, b, m], out, i * 3 + r);
      pane(g, M.clear, [a, m, p], out, i * 3 + r + 1.5);
      if (g.near) { g.bar(M.mullion, a, m, 0.04, 0.06, out); g.bar(M.mullion, b, m, 0.04, 0.06, out); }
    }
    if (i === n - 1) for (const r of [0, 2]) pane(g, M.clear, [node(n, r), node(n, 1), node(n - 1, 1)], out, 7 + r);
    if (g.near) {
      g.bar(M.mullion, node(i, 1), node(i + 1, 1), 0.05, 0.07, out);
      g.bar(M.mullion, at(i / n, F), at(i / n, SILL), 0.05, 0.06, out);
    }
  }
  if (g.near) g.bar(M.mullion, node(-1, 1), node(0, 1), 0.05, 0.07, out);
  g.bar(M.mullion, A, D, 0.14, 0.14, out); g.bar(M.mullion, B, C, 0.14, 0.14, out);
  // primary steel just inside the glass
  const k = Math.max(1, Math.round(len / 5.2)), o = -0.4;
  for (let i = 0; i < k; i++) {
    const u0 = i / k, u1 = (i + 1) / k, um = (u0 + u1) / 2;
    const f = at(um, F, o), h0 = add(top(Math.max(u0, 0.03), o), [0, -0.3, 0]), h1 = add(top(Math.min(u1, 0.97), o), [0, -0.3, 0]);
    g.bar(M.inSteel, f, h0, 0.14, 0.2, out); g.bar(M.inSteel, f, h1, 0.14, 0.2, out);
    if (g.near) g.obox(M.inSteel, add(f, [0, 0.1, 0]), [0.18, 0, 0], [0, 0.1, 0], [0, 0, 0.18]);
  }
  g.bar(M.inSteel, add(top(0, o), [0, -0.35, 0]), add(top(1, o), [0, -0.35, 0]), 0.18, 0.28);
  if (g.near) g.bar(M.inSteel, at(0, 4.2, o - 0.05), at(1, 4.2, o - 0.05), 0.08, 0.12);
  if (spill) g.light({ type: 'strip', points: [at(0.1, 3.2, 0.8), at(0.9, 3.2, 0.8)], dir: norm(add(out, [0, -0.8, 0])), cone: 70, color: NEUTRAL, intensity: 0.9, reach: 3.5, range: 14, soften: 0.5 });
}

/** Flat glazed face on a rectangular grid. */
function gridWall(g: Geo, A: V3, B: V3, C: V3, D: V3, inside: V3) {
  const out = outOf(A, B, inside), n = Math.max(1, Math.round(dist(A, B) / 2.4));
  const at = (u: number, v: number) => lerp3(lerp3(A, B, u), lerp3(D, C, u), v);
  if (g.lod === 2) { g.quad(M.glass, A, B, C, D, out, [[0, 0], [n * 2.4, 0], [n * 2.4, 4.8], [0, 4.8]]); return; }
  const vs = SILL / (D[1] - A[1]);
  g.quad(M.glassDark, A, B, at(1, vs), at(0, vs), out);
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
    const v0 = lerp(vs, 1, j / 2), v1 = lerp(vs, 1, (j + 1) / 2);
    pane(g, M.clear, [at(i / n, v0), at((i + 1) / n, v0), at((i + 1) / n, v1), at(i / n, v1)], out, i * 2 + j);
  }
  for (let i = 0; i <= n; i++) {
    g.bar(M.mullion, at(i / n, 0), at(i / n, 1), 0.08, 0.12, out);
    if (i % 2 === 0 && i < n && i > 0) g.bar(M.inSteel, madd(at(i / n, 0), out, -0.35), madd(at(i / n, 1), out, -0.35), 0.16, 0.22, out);
  }
  g.bar(M.mullion, at(0, vs), at(1, vs), 0.1, 0.14, out);
  g.bar(M.mullion, at(0, lerp(vs, 1, 0.5)), at(1, lerp(vs, 1, 0.5)), 0.06, 0.1, out);
  g.bar(M.mullion, D, C, 0.3, 0.22, out, true);
}

function roof(g: Geo, A: V3, B: V3, C: V3, D: V3, na: number, nc: number) {
  const P = (u: number, v: number, dy = 0) => add(lerp3(lerp3(A, B, u), lerp3(D, C, u), v), [0, dy, 0]);
  if (g.lod === 2) { g.quad(M.glassRoof, A, B, C, D, UP, [[0, 0], [na * 2.4, 0], [na * 2.4, nc * 2.4], [0, nc * 2.4]]); return; }
  for (let i = 0; i < na; i++) for (let j = 0; j < nc; j++) {
    const a = P(i / na, j / nc), b = P((i + 1) / na, j / nc), c = P((i + 1) / na, (j + 1) / nc), d = P(i / na, (j + 1) / nc);
    const flip = (i + j) % 2 === 0;
    if (g.near) {
      pane(g, M.clearRoof, flip ? [a, b, c] : [a, b, d], UP, i * 7 + j);
      pane(g, M.clearRoof, flip ? [a, c, d] : [b, c, d], UP, i * 7 + j + 0.5);
      g.bar(M.mullion, flip ? a : b, flip ? c : d, 0.06, 0.08);
      if (j) g.bar(M.mullion, a, b, 0.08, 0.1);
      if (i) g.bar(M.mullion, a, d, 0.08, 0.1);
    }
  }
  if (!g.near) pane(g, M.clearRoof, [A, B, C, D], UP, 1);
  // transverse trusses with track lights
  for (let i = 1; i <= na; i += 2) {
    const u = i / na;
    g.bar(M.inSteel, P(u, 0.02, -0.3), P(u, 0.98, -0.3), 0.16, 0.3);
    if (g.near) {
      const m = nc * 2;
      g.bar(M.inSteel, P(u, 0.1, -1.2), P(u, 0.9, -1.2), 0.1, 0.1);
      g.bar(M.inSteel, P(u, 0.02, -0.5), P(u, 0.1, -1.2), 0.1, 0.1); g.bar(M.inSteel, P(u, 0.98, -0.5), P(u, 0.9, -1.2), 0.1, 0.1);
      for (let j = 0; j < m; j++) {
        const v0 = lerp(0.1, 0.9, j / m), v1 = lerp(0.1, 0.9, (j + 1) / m);
        g.bar(M.inSteel, P(u, v0, j % 2 ? -1.2 : -0.5), P(u, v1, j % 2 ? -0.5 : -1.2), 0.06);
      }
    }
    for (let j = 0; j < nc; j++) {
      const p = P(u, (j + 0.5) / nc, -1.45);
      if (g.near) g.box(M.inDark, p[0] - 0.1, p[1] - 0.05, p[2] - 0.1, p[0] + 0.1, p[1] + 0.25, p[2] + 0.1, '');
      g.disc(M.inLamp, add(p, [0, -0.06, 0]), g.near ? 0.09 : 0.2, g.near ? 8 : 4, true);
    }
  }
  for (let j = 2; j < nc; j += 2) {
    g.bar(M.inSteel, P(0, j / nc, -0.25), P(1, j / nc, -0.25), 0.12, 0.22);
    for (let i = 0; i < na; i++) g.with({ glow: 0.6 }, () => g.bar(M.inLamp, P((i + 0.2) / na, j / nc, -0.38), P((i + 0.8) / na, j / nc, -0.38), 0.08, 0.03));
  }
}

/** Entrance front after commons-74201022 and commons-24776921: five bays, the middle three holding glass doors in the plane of the glazing. */
function front(g: Geo, A: V3, B: V3, C: V3, D: V3) {
  const out: V3 = [0, 0, -1], z = A[2];
  const x = (u: number, y: number) => lerp(lerp(A[0], B[0], u), lerp(D[0], C[0], u), (y - F) / (lerp(D[1], C[1], u) - F));
  const hy = (u: number) => lerp(D[1], C[1], u);
  const P = (u: number, y: number, dz = 0): V3 => [x(u, y), y, z + dz];
  const n = 5, head = F + DOOR_H, sill = F + 1.4;
  if (g.lod === 2) { g.quad(M.glass, A, B, C, D, out, [[0, 0], [12, 0], [12, 4.8], [0, 4.8]]); return; }
  const mid = (u: number) => lerp(head, hy(u), 0.5);
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n, door = i > 0 && i < n - 1;
    if (!door) {
      g.quad(M.glassDark, P(u0, F), P(u1, F), P(u1, sill), P(u0, sill), out);
      g.quad(M.inDark, P(u0, F, 0.08), P(u1, F, 0.08), P(u1, sill, 0.08), P(u0, sill, 0.08), [0, 0, 1]);
      pane(g, M.clear, [P(u0, sill), P(u1, sill), P(u1, head), P(u0, head)], out, i);
      g.bar(M.mullion, P(u0, sill), P(u1, sill), 0.06, 0.1, out);
    }
    pane(g, M.clear, [P(u0, head), P(u1, head), P(u1, mid(u1)), P(u0, mid(u0))], out, i + 10);
    pane(g, M.clear, [P(u0, mid(u0)), P(u1, mid(u1)), P(u1, hy(u1)), P(u0, hy(u0))], out, i + 20);
    if (g.near) for (const u of i ? [u0] : []) for (const y of [head, mid(u)]) g.box(M.rail, x(u, y) - 0.1, y - 0.03, z - 0.07, x(u, y) + 0.1, y + 0.03, z, '');
  }
  for (let i = 0; i <= n; i++) g.bar(M.mullion, P(i / n, i > 1 && i < n - 1 ? head : F), P(i / n, hy(i / n)), 0.06, 0.1, out);
  g.bar(M.mullion, P(0, head), P(1, head), 0.07, 0.12, out);
  g.bar(M.mullion, P(0, mid(0)), P(1, mid(1)), 0.04, 0.07, out);
  g.bar(M.mullion, add(D, [0, -0.05, 0]), add(C, [0, -0.05, 0]), 0.16, 0.24, UP, true);

  // three pairs of glass doors in slim steel frames
  const x0 = x(0.2, F), x1 = x(0.8, F), bw = (x1 - x0) / 3, zz = z + 0.12;
  for (let i = 0; i <= 3; i++) g.box(M.rail, x0 + i * bw - 0.035, F, zz - 0.06, x0 + i * bw + 0.035, head, zz + 0.06);
  g.box(M.rail, x0, head - 0.08, zz - 0.06, x1, head, zz + 0.06, '');
  for (let i = 0; i < 3; i++) {
    const a = x0 + i * bw + 0.035, b = a + bw - 0.07, c = (a + b) / 2, h = head - 0.08;
    pane(g, M.clear, [[a, F, zz], [b, F, zz], [b, h, zz], [a, h, zz]], out, 30 + i);
    g.box(M.rail, c - 0.03, F, zz - 0.03, c + 0.03, h, zz + 0.03);
    g.box(M.rail, a, F, zz - 0.03, b, F + 0.08, zz + 0.03);
    if (!g.near) continue;
    for (const xx of [a + 0.025, b - 0.025]) g.box(M.rail, xx - 0.025, F, zz - 0.03, xx + 0.025, h, zz + 0.03);
    g.box(M.rail, a, h - 0.05, zz - 0.03, b, h, zz + 0.03, '');
    for (const s of [-1, 1]) g.rod(M.rail, [c + s * 0.14, F + 0.85, zz - 0.1], [c + s * 0.14, F + 1.6, zz - 0.1], 0.018, 6);
    g.with({ col: 0xc8cccc }, () => g.quad(M.paint, [a, F + 1.4, zz - 0.01], [b, F + 1.4, zz - 0.01], [b, F + 1.44, zz - 0.01], [a, F + 1.44, zz - 0.01], out));
  }
  // entrance matting inside the doors
  g.quad(M.inDark, [x0, F + 0.01, z + 0.2], [x1, F + 0.01, z + 0.2], [x1, F + 0.01, z + 2.2], [x0, F + 0.01, z + 2.2], UP);

  // letters standing on a thin rail in front of the glass
  const cx = (x0 + x1) / 2;
  g.box(M.rail, x0, head + 0.01, z - 0.12, x1, head + 0.06, z - 0.04, '');
  g.letters(M.signLetter, M.letterSide, 'ARTSCIENCE MUSEUM', 0.3, x1 - x0 - 0.1, 0.06, (u) => ({ p: [cx - u, head + 0.06, z - 0.08], t: [-1, 0, 0] }));
  g.light({ type: 'strip', points: [[x0, head - 0.4, z - 0.3], [x1, head - 0.4, z - 0.3]], dir: [0, -0.8, -0.6], cone: 70, color: NEUTRAL, intensity: 1.8, reach: 3.5, range: 12, soften: 0.5 });

  // White frame behind the glass. Seen from outside, -x is on the right.
  const pz = z + 1.5, beam = Math.min(D[1], C[1]) - 0.75;
  g.bar(M.inSteel, [-3.2, beam, pz], [4.6, beam + 0.25, pz], 0.4, 0.6, UP, true);
  g.bar(M.inSteel, [-3.2, beam, pz], [-4.9, F, pz], 0.32, 0.4, [0, 0, 1]);
  g.bar(M.inSteel, [-2.6, beam, pz + 0.5], [-5.0, 1.6, pz + 0.5], 0.26, 0.34, [0, 0, 1]);
  g.bar(M.inSteel, [4.6, beam + 0.25, pz], [5.0, F, pz], 0.32, 0.4, [0, 0, 1]);
  for (const xx of [x0 + bw, x0 + 2 * bw]) g.rod(M.inSteel, [xx, F, pz - 0.5], [xx * 1.04, beam, pz - 0.5], 0.14, g.pick(12, 6));
  if (g.near) for (let i = 0; i < 9; i++) {
    const xx = -3.4 - i * 0.2;
    g.bar(M.inSteel, [xx, 1.8, pz + 1.4], [xx - 0.3, beam - 0.2, pz + 1.4], 0.05, 0.25, [0, 0, 1]);
  }
  // slatted ceiling over the entry with downlights
  const cy = beam + 0.35;
  for (let i = 0; i < (g.near ? 14 : 5); i++) {
    const zz = pz + 0.6 + i * (g.near ? 0.5 : 1.4);
    g.bar(M.inSteel, [-4.2, cy, zz], [4.4, cy, zz], 0.08, 0.22);
  }
  for (const xx of [-3, 0, 3]) g.bar(M.inSteel, [xx, cy - 0.05, pz], [xx, cy - 0.05, pz + 7.2], 0.2, 0.3);
  g.box(M.inWall, -4.2, cy + 0.1, pz + 0.3, 4.4, cy + 0.16, pz + 7.4, '');
  for (const xx of [-2.2, -0.75, 0.75, 2.2]) for (const d of [1.85, 3.85, 5.85]) g.disc(M.inWarm, [xx, cy - 0.15, pz + d], 0.1, 8, true);
  // directory board and an exhibition poster hung behind the transom
  screen(g, [1.3, head + 0.75, z + 6], [-1, 0, 0], 2.2, 1.4, 3, 0.9);
  screen(g, [-1.0, head + 0.75, z + 6], [-1, 0, 0], 1.4, 1.4, 0, 0.9);
  if (g.near) for (const xx of [2.2, 0.4, -0.5, -1.5]) g.bar(M.inDark, [xx, head + 1.45, z + 6.05], [xx, cy, z + 6.05], 0.015);
}

/** Framed graphic; `design` picks one of the four drawn pieces. */
function screen(g: Geo, c: V3, right: V3, w: number, h: number, design: number, glow = 1) {
  const n = norm(cross(right, UP)), r = mul(right, w / 2), u: V3 = [0, h / 2, 0], e = w / h / 2;
  g.obox(M.inDark, madd(c, n, -0.06), mul(right, w / 2 + 0.05), [0, h / 2 + 0.05, 0], mul(n, 0.05), '');
  const o = madd(c, n, 0.005);
  g.with({ phase: design, glow }, () => g.quad(M.art, sub(sub(o, r), u), sub(add(o, r), u), add(add(o, r), u), add(sub(o, r), u), n, [[-e, -0.5], [e, -0.5], [e, 0.5], [-e, 0.5]]));
}

/** Hanging cluster of folded, coloured panels, after the one seen in commons-24776068. */
function mobile(g: Geo, c: V3, h: number, s: number, top: number) {
  const R = rng(17), cols = [0xd8a030, 0xc8602c, 0xe0c060, 0xb84a34, 0xd88a2a], n = g.pick(34, 10);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, a = i * 2.4, w = s * (0.35 + 0.65 * Math.sin(t * Math.PI));
    const o = add(c, [Math.cos(a) * w * 0.6, t * h, Math.sin(a) * w * 0.6]);
    const d: V3 = [Math.cos(a + 1.2), 0, Math.sin(a + 1.2)], q: V3 = [Math.cos(a), 0, Math.sin(a)];
    const k = (g.near ? 0.42 : 0.7) * (0.8 + 0.4 * R());
    const L0 = add(madd(o, d, -k), [0, k * 0.4, 0]), R0 = add(madd(o, d, k), [0, k * 0.2, 0]), B0 = add(o, [0, -k * 1.3, 0]), M0 = madd(o, q, k * 0.5);
    g.with({ col: cols[Math.floor(R() * cols.length)] }, () => {
      for (const [p, r] of [[L0, R0], [R0, B0], [B0, L0]]) {
        const hint = sub(mul(add(add(p, r), M0), 1 / 3), o);
        g.poly(M.inPaint, [p, r, M0], hint); g.poly(M.inPaint, [p, r, M0], mul(hint, -1));
      }
    });
  }
  for (const [dx, dz] of g.near ? [[0.3, 0], [-0.2, 0.25], [-0.2, -0.25]] : [[0, 0]]) g.bar(M.inDark, add(c, [dx, h * 0.8, dz]), [c[0] + dx, top, c[2] + dz], 0.02);
}

/** One escalator running along the hall from (a0, y0) to (a1, y1). */
function escalator(g: Geo, c: number, a0: number, y0: number, a1: number, y1: number) {
  const w = 0.55;
  g.bar(M.inSteel, L(a0, c, y0 - 0.45), L(a1, c, y1 - 0.45), w * 2 + 0.4, 0.8, UP, true);
  g.bar(M.inDark, L(a0, c, y0 - 0.03), L(a1, c, y1 - 0.03), w * 2 - 0.2, 0.06);
  if (g.near) {
    const n = Math.round(Math.abs(y1 - y0) / 0.22);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, p = L(lerp(a0, a1, t), c, lerp(y0, y1, t) + 0.02);
      g.box(M.inDark, p[0] - w + 0.12, p[1] - 0.12, p[2] - 0.18, p[0] + w - 0.12, p[1] + 0.08, p[2] + 0.18);
    }
  }
  for (const s of [-1, 1]) {
    const cc = c + s * w;
    g.quad(M.balustrade, L(a0, cc, y0), L(a1, cc, y1), L(a1, cc, y1 + 1), L(a0, cc, y0 + 1), [s, 0, 0]);
    g.bar(M.inDark, L(a0, cc, y0 + 1), L(a1, cc, y1 + 1), 0.08, 0.05);
    g.bar(M.inLamp, L(a0, cc - s * 0.03, y0 + 0.12), L(a1, cc - s * 0.03, y1 + 0.12), 0.03);
  }
}

function guard(g: Geo, A: V3, B: V3, out: V3) {
  g.quad(M.balustrade, A, B, add(B, [0, 1.05, 0]), add(A, [0, 1.05, 0]), out);
  g.bar(M.inSteel, add(A, [0, 1.05, 0]), add(B, [0, 1.05, 0]), 0.05);
}

/** The hall is a circulation space: escalators lead down to the ticket hall and up toward the galleries. */
function interior(g: Geo) {
  // back wall beside the lift
  const back = 28.6, e = edges(back);
  g.box(M.inWall, e.l + 1.2, F, -back, e.r - 1.2, 7.6, -back + 0.4);
  for (const c of [0, 2.4]) {
    g.box(M.inSteel, c - 0.7, F, -back - 0.06, c + 0.7, F + 2.6, -back);
    g.box(M.inDark, c - 0.02, F, -back - 0.07, c + 0.02, F + 2.6, -back - 0.05);
    g.box(M.inLamp, c - 0.3, F + 2.8, -back - 0.06, c + 0.3, F + 2.88, -back);
  }
  screen(g, L(back + 0.1, 1.2, 5.2), [-1, 0, 0], 6.4, 2.4, 2, 0.8);

  // well with two slim escalators descending to the lower level
  const a0 = 42.5, a1 = 36.5, c0 = -3.6, c1 = -0.4;
  g.quad(M.inDark, L(a0, c0, F + 0.012), L(a0, c1, F + 0.012), L(a1, c1, F + 0.012), L(a1, c0, F + 0.012), UP);
  for (const c of [-2.8, -1.2]) {
    g.box(M.inSteel, c - 0.7, F, -a0 - 1.2, c + 0.7, F + 0.04, -a0 + 0.4);
    for (let i = 0; i < 6; i++) {
      const a = a0 - 0.4 - i * 0.9;
      g.with({ ao: 1 - i * 0.14, glow: 1 - i * 0.14 }, () => g.box(M.inSteel, c - 0.4, F, -a, c + 0.4, F + 0.03, -a + 0.12));
    }
    for (const s of [-1, 1]) {
      const cc = c + s * 0.55;
      g.box(M.inSteel, cc - 0.12, F, -a0 - 0.9, cc + 0.12, F + 0.15, -a0 + 0.3);
      g.poly(M.balustrade, [L(a0 + 0.8, cc, F), L(a0 + 0.8, cc, F + 0.9), L(a0, cc, F + 1), L(a0 - 1.8, cc, F)], [s, 0, 0]);
      g.bar(M.inDark, L(a0 + 0.8, cc, F + 0.95), L(a0, cc, F + 1), 0.08, 0.05);
      g.bar(M.inDark, L(a0, cc, F + 1), L(a0 - 1.8, cc, F + 0.02), 0.08, 0.05);
    }
  }
  guard(g, L(a0, c0, F), L(a1, c0, F), [-1, 0, 0]);
  guard(g, L(a0, c1, F), L(a1, c1, F), [1, 0, 0]);
  guard(g, L(a1, c0, F), L(a1, c1, F), [0, 0, 1]);

  // upper landing on the south side, reached by an escalator
  const my = F + 3.8;
  const deck: P2[] = [L2(29, 1.8), L2(33.5, 1.8), L2(33.5, 6.6), L2(29, 6.6)];
  g.walls(M.inWall, deck, my - 0.4, my); g.cap(M.inFloor, deck, my); g.cap(M.inWall, deck, my - 0.4, true);
  guard(g, L(29, 1.8, my), L(33.5, 1.8, my), [-1, 0, 0]);
  guard(g, L(33.5, 1.8, my), L(33.5, 3.6, my), [0, 0, -1]);
  g.bar(M.inLamp, L(29.2, 2.1, my - 0.42), L(33.3, 2.1, my - 0.42), 0.05);
  g.post(M.inSteel, 2.1, -33.2, F, my - 0.4, 0.14, g.pick(10, 5), false);
  escalator(g, 4.5, 40.2, F, 33.5, my);
  g.box(M.inSteel, 3.75, F, -41.4, 5.25, F + 0.04, -40);

  mobile(g, L(35, 0.6, 3.4), 2.8, 0.9, roofY(35, 0.6));

  // slatted service counter with a row of light boxes above it
  g.box(M.inWood, 4.7, F, -46.5, 5.2, F + 1.05, -42);
  for (let i = 0; i < 5; i++) g.with({ glow: 0.6 }, () => g.box(M.inLamp, 5.3, F + 2.9, -46.4 + i * 0.9, 5.35, F + 3.5, -45.6 + i * 0.9, ''));

  // one freestanding exhibition board
  g.at(1.6, 0, -44.6, 0.35, () => {
    g.box(M.inWall, -0.8, F, -0.1, 0.8, F + 2.3, 0.1);
    screen(g, [0, F + 1.35, -0.17], [-1, 0, 0], 1.2, 1.6, 1, 0.8);
  });
  if (!g.near) return;
  // floor grilles for displacement cooling along the glass
  for (let i = 0; i < 5; i++) {
    const a = 40 + i * 1.6, c = edges(a).l + 2.2;
    g.quad(M.inDark, L(a, c, F + 0.01), L(a, c - 0.3, F + 0.01), L(a + 1.1, c - 0.3, F + 0.01), L(a + 1.1, c, F + 0.01), UP);
  }
  // queue posts leading to the escalators
  for (let i = 0; i < 4; i++) {
    const a = 44 + i * 0.9;
    g.post(M.inSteel, -0.3, -a, F, F + 0.95, 0.03, 6);
    g.disc(M.inSteel, [-0.3, F + 0.03, -a], 0.16, 8);
    if (i) g.bar(M.inDark, L(a - 0.9, -0.3, F + 0.88), L(a, -0.3, F + 0.88), 0.01, 0.05);
  }
}

/** Counter and tables of the cafe in the wing. */
function cafe(g: Geo) {
  g.box(M.inWood, -17, F, -27.4, -11.5, F + 1, -26.7);
  g.box(M.inWall, -17.05, F + 1, -27.45, -11.45, F + 1.06, -26.65, '');
  g.box(M.inDark, -17, F, -26.2, -11.5, F + 2.6, -26);
  g.box(M.inLamp, -16.8, F + 2.2, -26.25, -11.7, F + 2.26, -26.2);
  if (g.near) {
    g.box(M.inSteel, -16, F + 1.06, -27.2, -15.2, F + 1.5, -26.8);
    g.box(M.inWall, -13.4, F + 1.06, -27.35, -12, F + 1.45, -26.8);
  }
  for (const [a, c] of [[29.8, -18], [30.2, -15], [30.4, -12], [32.6, -14.2], [33, -11.2], [35, -10.6]]) {
    g.post(M.inDark, c, -a, F, F + 0.72, 0.04, 6, false);
    g.post(M.inWall, c, -a, F + 0.72, F + 0.76, 0.4, g.pick(12, 6));
    if (!g.near) continue;
    for (const s of [-1, 1]) {
      const x = c + s * 0.65;
      g.box(M.inWood, x - 0.2, F + 0.42, -a - 0.2, x + 0.2, F + 0.46, -a + 0.2, '');
      g.box(M.inWood, x + s * 0.2, F + 0.46, -a - 0.2, x + s * 0.23, F + 0.85, -a + 0.2);
      g.post(M.inDark, x, -a, F, F + 0.42, 0.025, 4, false);
    }
  }
}

function wing(g: Geo) {
  const wh = (c: number) => lerp(4.2, 6.6, (c + 22) / 20);
  const top = WING_AC.map(([a, c]) => L(a, c, wh(c))), foot = WING_AC.map(([a, c]) => L(a, c, F));
  const mid = mul(foot.reduce(add), 0.25);
  for (const i of [0, 1, 3]) gridWall(g, foot[i], foot[(i + 1) % 4], top[(i + 1) % 4], top[i], mid);
  roof(g, top[3], top[2], top[1], top[0], 4, 6);
  if (g.lod === 2) return;
  g.cap(M.inFloor, WING_AC.map(([a, c]) => L2(a, c)), F);
  g.light({ type: 'strip', points: [L(33.5, -21, 3), L(38.5, -11, 3)], dir: [0.4, -0.6, -0.7], cone: 70, color: NEUTRAL, intensity: 0.9, reach: 3.5, range: 12, soften: 0.5 });
  cafe(g);
}

function lift(g: Geo, soffit: (x: number, z: number) => number) {
  const [a, c, hd, hw] = LIFT, y0 = 7.5;
  const top = Math.max(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => soffit(...pav(a + i * hd, c + j * hw)))) + 1;
  const x0 = c - hw, x1 = c + hw, z0 = -a - hd, z1 = -a + hd;
  const ring: P2[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  if (g.lod === 2) { g.walls(M.liftGlass, ring, y0, top); return; }
  const rows = Math.ceil((top - 8.6) / 2.8);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % 4], A: V3 = [p[0], 0, p[1]], B: V3 = [q[0], 0, q[1]], out = outOf(A, B, L(a, c, 0));
    const cols = i % 2 ? 1 : 2;
    const P = (u: number, y: number, o = 0): V3 => madd(add(lerp3(A, B, u), [0, y, 0]), out, o);
    g.bar(M.mullion, P(0, y0), P(0, top), 0.25, 0.25, out);
    for (let r = 0; r < rows; r++) {
      const ya = 8.6 + r * 2.8, yb = ya + 2.8;
      g.bar(M.mullion, P(0, ya), P(1, ya), 0.14, 0.16, out);
      for (let k = 0; k < cols; k++) {
        const u0 = k / cols, u1 = (k + 1) / cols;
        pane(g, M.clear, [P(u0, ya), P(u1, ya), P(u1, yb), P(u0, yb)], out, i * 20 + r * 2 + k);
        g.bar(M.white, P(u0, ya, -0.15), P(u1, yb, -0.15), 0.12, 0.12, out);
        g.bar(M.white, P(u1, ya, -0.15), P(u0, yb, -0.15), 0.12, 0.12, out);
        if (k) g.bar(M.mullion, P(u0, ya), P(u0, yb), 0.14, 0.16, out);
      }
    }
  });
  // spine, guide rails and one lit car
  g.with({ glow: 0.35 }, () => g.box(M.inDark, c - 0.25, F, z0 + 0.5, c + 0.25, top, z1 - 0.5));
  g.with({ glow: 0.3 }, () => g.box(M.inWall, x0 + 0.3, F, z1 - 0.5, x1 - 0.3, top, z1 - 0.3));
  const cy = 12.2, cx = c + hw / 2;
  g.box(M.inSteel, cx - 1, cy - 0.2, -a - 1, cx + 1, cy, -a + 0.8, '');
  g.box(M.inSteel, cx - 1, cy + 2.4, -a - 1, cx + 1, cy + 2.6, -a + 0.8, '');
  g.with({ glow: 0.5 }, () => g.box(M.inWarm, cx - 0.7, cy + 2.3, -a - 0.7, cx + 0.7, cy + 2.39, -a + 0.5, 't'));
  g.with({ glow: 0.6 }, () => g.box(M.inWood, cx - 0.95, cy, -a + 0.7, cx + 0.95, cy + 2.4, -a + 0.78));
  if (g.near) for (const s of [-1, 1]) g.bar(M.rail, [c - hw / 2 + s * 0.5, F, -a], [c - hw / 2 + s * 0.5, top, -a], 0.06);
}

export function buildLobby(g: Geo, soffit: (x: number, z: number) => number) {
  g.at(0, 0, 0, (-PAV_AXIS * Math.PI) / 180, () => {
    const top = HALL.map(([a, l, r, hl, hr]) => [L(a, l, hl), L(a, r, hr)]);
    // side walls lean outward as they rise
    const foot = HALL.map(([a, l, r], i) => [L(a, l + (i ? 1 : 0.3), F), L(a, r - 1, F)]);
    const inside = L(37, 0, 3);
    triWall(g, foot[0][1], foot[1][1], top[1][1], top[0][1], inside);
    triWall(g, foot[1][1], foot[2][1], top[2][1], top[1][1], inside);
    triWall(g, foot[1][0], foot[2][0], top[2][0], top[1][0], inside);
    gridWall(g, foot[0][0], foot[0][1], top[0][1], top[0][0], inside);
    // close the gap above the wing roof
    if (g.lod < 2) {
      const w0 = L(25, -2, 6.6), w1 = L(38, -9.9, lerp(4.2, 6.6, 12.1 / 20));
      pane(g, M.clear, [w0, w1, top[1][0], top[0][0]], [-1, 0, 0], 50);
      g.bar(M.mullion, top[0][0], top[1][0], 0.22, 0.3);
      g.bar(M.mullion, w0, w1, 0.2, 0.25);
    }
    front(g, foot[2][0], foot[2][1], top[2][1], top[2][0]);
    roof(g, top[0][0], top[1][0], top[1][1], top[0][1], 5, 6);
    roof(g, top[1][0], top[2][0], top[2][1], top[1][1], 4, 6);
    wing(g);
    lift(g, soffit);
    if (g.lod === 2) return;
    g.cap(M.inFloor, [...foot.map((f): P2 => [f[0][0], f[0][2]]), ...foot.slice().reverse().map((f): P2 => [f[1][0], f[1][2]])], F);
    interior(g);
  });
}
