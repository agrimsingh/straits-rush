// Walkways, planted beds and railings of Cross Street, measured from photographs.
import { M, S, Xf, add, cross, lerp, norm, rgb, scaleHex, sub, up, type G, type V } from '../../../lookdev/stretch/dress/geo';
import { COOL, batten } from './models';
import { over, type Fit } from './site';

export interface Walk {
  L: number; W: number; H: number;
  bay?: number;
  frame: number; roof: number; under: number;
  /** Column rows as local z. */
  rows: number[];
  round?: number;
  post?: number;
  rise?: number;
  fascia?: number;
  /** Spacing of the rafters under the deck. */
  rafter?: number;
  /** Soffit of dark timber-look slats. */
  slats?: number;
  /** Bracing across each bay of the soffit. */
  brace?: boolean;
  light?: number;
  lit?: number;
  /** Paving laid under the roof. */
  floor?: { mat: number; hex: number; pitch?: number; ext?: number };
  /** Skip a column, e.g. where a lamp stands. */
  skip?: (p: V) => boolean;
}

/** Paved floor under a roof, subdivided so the lamp pools show. */
export function floor(g: G, x0: number, z0: number, x1: number, z1: number, y: number, mat: number, hex: number, pitch = 0) {
  const nu = Math.max(1, Math.round((x1 - x0) / 1.0)), nv = Math.max(1, Math.round((z1 - z0) / 0.9));
  g.m(pitch ? S.slabs : mat, hex, 0, pitch);
  g.grid(nu, nv, (u, v) => [x0 + (x1 - x0) * u, y, z1 - (z1 - z0) * v], x1 - x0, z1 - z0);
  g.m(M.concrete, 0x8a8884).bx(x0, y - 0.4, z0, x1, y, z1, 12, 0.7);
}

/** Covered walkway along local x, centred on the frame; +z faces the road. */
export function walkway(f: Fit, g: G, o: Walk) {
  const fin = over.on; if (fin) { over.on = null; fin.walkway(f, g, o, () => walkway(f, g, o)); over.on = fin; return; }
  const { L, W, H, frame } = o, hl = L / 2, hw = W / 2;
  const n = Math.max(1, Math.round(L / (o.bay ?? 5))), bay = L / n, rise = o.rise ?? 0.1, fa = o.fascia ?? 0.26;
  const Y = (z: number) => H + ((z + hw) / W) * rise;
  const pw = o.post ?? 0.14, beam = o.slats ? 0.3 : 0.16;
  if (o.floor) floor(g, -hl, -hw - (o.floor.ext ?? 0), hl, hw, 0.06, o.floor.mat, o.floor.hex, o.floor.pitch);
  for (let i = 0; i < n; i++) {
    const x0 = -hl + i * bay, x1 = x0 + bay, xm = (x0 + x1) / 2;
    g.m(M.panel, scaleHex(o.under, 0.95 + 0.05 * ((i * 7) % 3) / 2));
    g.grid(Math.max(2, Math.round(bay / 1.1)), 3, (u, v) => [x0 + bay * u, Y(-hw + W * v), -hw + W * v], bay, W);
    g.m(M.roof, o.roof).quad([x0, Y(hw) + 0.06, hw], [x1, Y(hw) + 0.06, hw], [x1, Y(-hw) + 0.06, -hw], [x0, Y(-hw) + 0.06, -hw]);
    // Fascia, its outer face divided so the light under it varies along the bay.
    g.m(M.paint, frame, 0, 0.45);
    for (const s of [-1, 1]) {
      const z = s * hw, y = Y(z), zo = z + s * 0.06, seg = 4;
      g.bx(x0, y - 0.1, Math.min(z, zo), x1, y + fa - 0.1, Math.max(z, zo), 3 | (s > 0 ? 16 : 32));
      g.grid(seg, 1, (u, v) => [s > 0 ? x0 + bay * u : x1 - bay * u, y - 0.1 + fa * v, zo], bay, fa);
    }
    // Rafters and purlins, or slats running along the walk.
    g.m(M.paint, frame, 0, 0.5);
    const k = Math.max(1, Math.round(bay / (o.rafter ?? 1.6)));
    if (o.slats) {
      g.m(M.timber, o.slats);
      for (let z = -hw + 0.15; z < hw - 0.1; z += f.hi ? 0.16 : 0.24) g.bx(x0, Y(z) - 0.14, z - 0.04, x1, Y(z), z + 0.04, 7);
    } else {
      for (let j = 1; j < k; j++) { const x = x0 + (bay * j) / k; g.bar([x, Y(-hw) - 0.05, -hw + 0.04], [x, Y(hw) - 0.05, hw - 0.04], 0.06, 0.1); }
      for (const z of [-hw * 0.45, hw * 0.45]) if (o.rows.every((r) => Math.abs(r - z) > 0.4)) g.bx(x0, Y(z) - 0.07, z - 0.03, x1, Y(z), z + 0.03, 7);
    }
    if (o.brace) {
      g.m(M.paint, scaleHex(frame, 0.9));
      g.rod([x0 + 0.1, Y(-hw + 0.3) - 0.14, -hw + 0.3], [x1 - 0.1, Y(hw - 0.3) - 0.14, hw - 0.3], 0.015, 4);
      g.rod([x0 + 0.1, Y(hw - 0.3) - 0.14, hw - 0.3], [x1 - 0.1, Y(-hw + 0.3) - 0.14, -hw + 0.3], 0.015, 4);
    }
    if (o.lit !== 0) {
      const lz = o.rows.some((r) => Math.abs(r) < 0.4) ? hw * 0.5 : 0.15, col = o.light ?? COOL;
      batten(g, xm + (bay / k / 2) * (k % 2 ? 0 : 1), Y(lz) - (o.slats ? 0.16 : 0.1), lz, 1.2, true, col, 2.5);
      f.light(g.f.p(xm, H - 0.6, lz), col, (o.lit ?? 6) * 0.5, 5);
    }
  }
  if (o.lit !== 0) f.roofs.push({ f: g.f, hl, hw, H: H + rise / 2, bay, n, c: rgb(o.light ?? COOL), k: (o.lit ?? 6) / 8 });
  g.m(M.paint, frame, 0, 0.45);
  for (const s of [-1, 1]) {
    const x = s * hl;
    g.bar([x, Y(-hw) + fa / 2 - 0.1, -hw - 0.05], [x, Y(hw) + fa / 2 - 0.1, hw + 0.05], 0.07, fa + 0.04);
  }
  // Main beams over the columns.
  g.m(M.paint, frame, 0, 0.5);
  for (const z of o.rows) {
    for (let i = 0; i < n * 3; i++) { const q = (L - 0.1) / (n * 3), x = -hl + 0.05 + i * q; g.bx(x, Y(z) - beam - 0.04, z - 0.06, x + q, Y(z) - 0.02, z + 0.06, 7); }
  }
  for (let i = 0; i <= n; i++) {
    const x = Math.max(-hl + 0.35, Math.min(hl - 0.35, -hl + i * bay));
    g.m(M.paint, frame, 0, 0.5).bar([x, Y(-hw) - beam / 2, -hw + 0.03], [x, Y(hw) - beam / 2, hw - 0.03], 0.1, beam);
    for (const z of o.rows) {
      if (o.skip?.(g.f.p(x, 0, z))) continue;
      const top = Y(z) - beam - 0.04;
      g.m(M.paint, frame, 0, 0.5);
      if (o.round) g.lathe(x, -0.1, z, [[o.round, 0], [o.round, 0.8], [o.round, 1.8], [o.round, top + 0.1]], 12, { ao: (t) => (t < 0.1 ? 0.7 : 1) });
      else { g.box(x, -0.1, z, pw, 0.7, pw, 12, 0.7); g.box(x, 0.6, z, pw, 1.2, pw, 12); g.box(x, 1.8, z, pw, top - 1.8, pw, 12); }
      // Base plate and collar.
      g.m(M.paint, scaleHex(frame, 0.7));
      if (o.round) g.cyl(x, 0, z, o.round + 0.03, 0.12, 10); else g.box(x, 0, z, pw + 0.08, 0.09, pw + 0.08);
      g.m(M.paint, frame, 0, 0.5);
      if (o.rows.length === 1 && !o.slats) for (const s of [-1, 1]) {
        const e = Math.max(-hw + 0.2, Math.min(hw - 0.2, z + s * 1.1));
        if (Math.abs(e - z) > 0.5) g.bar([x, top - 0.7, z], [x, Y(e) - 0.18, e], 0.07, 0.08);
      }
      if (i % 3 === 1 && z === o.rows[0]) g.m(M.paint, scaleHex(frame, 0.85)).cyl(x + pw / 2 + 0.07, 0, z, 0.045, top + 0.2, 6, 0.045, false);
      f.blob(g.f, x, z, 0.3, 0.3, 0.35);
    }
  }
  f.tally('walkwayM', Math.round(L));
}

/** Frame from a to b whose +z faces `toward`. */
export function run(a: V, b: V, toward: V): [Xf, number] {
  const d = sub(b, a), L = Math.hypot(d[0], d[2]) || 1, m = lerp(a, b, 0.5);
  let nx = -d[2] / L, nz = d[0] / L;
  if (nx * (toward[0] - m[0]) + nz * (toward[2] - m[2]) < 0) { nx = -nx; nz = -nz; }
  return [Xf.facing(m, nx, nz), L];
}

/** Stations along a strip: pairs of [near, far] ground points. */
export type Strip = [V, V][];

/** Strip beside the route between offsets e0 and e1. */
export function beside(f: Fit, s0: number, s1: number, side: number, e0: number | ((s: number) => number), e1: number | ((s: number) => number), step = 2, onEdge = true): Strip {
  const n = Math.max(1, Math.round((s1 - s0) / step)), out: Strip = [];
  const E = (e: typeof e0, s: number) => (typeof e === 'number' ? e : e(s));
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const a = onEdge ? f.edge(s, side, E(e0, s)) : f.at2(s, side, E(e0, s)), b = onEdge ? f.edge(s, side, E(e1, s)) : f.at2(s, side, E(e1, s));
    out.push([a, b]);
  }
  return out;
}

/** Quad whose winding follows the wanted normal. */
export function face(g: G, a: V, b: V, c: V, d: V, want: V, ao0 = 1, ao1 = 1) {
  const n = cross(sub(b, a), sub(d, a));
  if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] >= 0) g.quadW(a, b, c, d, ao0, ao1); else g.quadW(b, a, d, c, ao0, ao1);
}
const UP: V = [0, 1, 0];
const mix = (st: [V, V], t: number, h: number) => up(lerp(st[0], st[1], t), h);

/** Low wall swept along a strip. */
export function kerbWall(g: G, st: Strip, t0: number, t1: number, h: number, mat: number, hex: number) {
  g.m(mat, hex);
  for (let i = 0; i + 1 < st.length; i++) {
    const A = st[i], B = st[i + 1], o = norm(sub(A[1], A[0])), inn: V = [-o[0], 0, -o[2]];
    face(g, mix(A, t0, -0.3), mix(B, t0, -0.3), mix(B, t0, h), mix(A, t0, h), inn, 0.65, 1);
    face(g, mix(A, t0, h), mix(B, t0, h), mix(B, t1, h), mix(A, t1, h), UP);
    face(g, mix(A, t1, -0.3), mix(B, t1, -0.3), mix(B, t1, h), mix(A, t1, h), o, 0.65, 1);
  }
  for (const [A, B] of [[st[0], st[1]], [st[st.length - 1], st[st.length - 2]]]) face(g, mix(A, t0, -0.3), mix(A, t1, -0.3), mix(A, t1, h), mix(A, t0, h), sub(A[0], B[0]), 0.65, 1);
}

/** Front wall of an edge planter. Either the black and white painted kerb of Cross Street, or a stone wall under a pale coping. */
export function edgeWall(g: G, st: Strip, w: number, h: number, mat: number, hex: number, blocks: boolean) {
  const W = Math.hypot(st[0][1][0] - st[0][0][0], st[0][1][2] - st[0][0][2]) || 1, t = w / W, o = 0.04 / W, lip = 0.1;
  let k = 0;
  for (let i = 0; i + 1 < st.length; i++) {
    const A = st[i], B = st[i + 1], out = norm(sub(A[1], A[0])), inn: V = [-out[0], 0, -out[2]];
    if (blocks) {
      const L = Math.hypot(B[0][0] - A[0][0], B[0][2] - A[0][2]), n = Math.max(1, Math.round(L / 1.0));
      for (let j = 0; j < n; j++, k++) {
        const P: [V, V] = [lerp(A[0], B[0], j / n), lerp(A[1], B[1], j / n)], Q: [V, V] = [lerp(A[0], B[0], (j + 1) / n), lerp(A[1], B[1], (j + 1) / n)];
        g.m(M.concrete, k % 2 ? 0x343434 : 0xd6d4cc);
        face(g, mix(P, 0, -0.3), mix(Q, 0, -0.3), mix(Q, 0, h), mix(P, 0, h), inn, 0.75, 1);
        face(g, mix(P, 0, h), mix(Q, 0, h), mix(Q, t, h), mix(P, t, h), UP);
      }
      g.m(M.concrete, hex);
      face(g, mix(A, t, -0.3), mix(B, t, -0.3), mix(B, t, h), mix(A, t, h), out, 0.7, 1);
      continue;
    }
    g.m(mat, hex);
    face(g, mix(A, 0, -0.3), mix(B, 0, -0.3), mix(B, 0, h - lip), mix(A, 0, h - lip), inn, 0.7, 0.9);
    face(g, mix(A, t, -0.3), mix(B, t, -0.3), mix(B, t, h), mix(A, t, h), out, 0.7, 1);
    g.m(M.concrete, 0xd2cfc8);
    face(g, mix(A, -o, h - lip), mix(B, -o, h - lip), mix(B, -o, h), mix(A, -o, h), inn);
    face(g, mix(A, -o, h), mix(B, -o, h), mix(B, t, h), mix(A, t, h), UP);
    face(g, mix(A, -o, h - lip), mix(B, -o, h - lip), mix(B, 0, h - lip), mix(A, 0, h - lip), [0, -1, 0], 0.6, 0.6);
  }
  g.m(mat, hex);
  for (const [A, B] of [[st[0], st[1]], [st[st.length - 1], st[st.length - 2]]]) face(g, mix(A, 0, -0.3), mix(A, t, -0.3), mix(A, t, h), mix(A, 0, h), sub(A[0], B[0]), 0.7, 1);
}

/** Paved strip laid over the ground, with an optional painted line at `line`. */
export function pave(g: G, st: Strip, mat: number, hex: number, h = 0.05, line?: number) {
  if (over.on) return over.on.pave(g, st, mat, h, line);
  for (let i = 0; i + 1 < st.length; i++) {
    const A = st[i], B = st[i + 1], out = norm(sub(A[1], A[0]));
    g.m(mat, hex);
    face(g, mix(A, 0, h), mix(B, 0, h), mix(B, 1, h), mix(A, 1, h), UP);
    g.m(M.concrete, 0x8a8884);
    face(g, mix(A, 0, -0.3), mix(B, 0, -0.3), mix(B, 0, h), mix(A, 0, h), [-out[0], 0, -out[2]]);
    face(g, mix(A, 1, -0.3), mix(B, 1, -0.3), mix(B, 1, h), mix(A, 1, h), out);
    if (line !== undefined) { g.m(M.concrete, 0xc8a030); face(g, mix(A, line, h + 0.01), mix(B, line, h + 0.01), mix(B, line + 0.05, h + 0.01), mix(A, line + 0.05, h + 0.01), UP); }
  }
}

export interface Bed {
  /** Stands on the track edge: a heavier front wall with a coping. */
  edge?: boolean;
  /** Height of the edging. */
  h: number;
  wall?: number; mat?: number;
  /** Low foliage of leaf clumps: height above the soil and kind of leaf. */
  mass?: number; leaf?: number;
  /** Vegetation segments laid along the middle. */
  line?: string; scale?: number; rows?: number[];
  /** Loose shrubs scattered over the bed. */
  shrubs?: string[]; every?: number; tall?: [number, number]; back?: boolean;
  soil?: number;
  lit?: number;
}

/** Planted bed with a stone edging. */
export function bed(f: Fit, g: G, st: Strip, o: Bed) {
  if (over.on) return over.on.bed(f, g, st, o);
  if (st.length < 2) return;
  const w = Math.hypot(st[0][1][0] - st[0][0][0], st[0][1][2] - st[0][0][2]) || 1, t = Math.min(0.3, (o.edge ? 0.2 : o.h > 0.35 ? 0.16 : 0.12) / w);
  const wall = o.wall ?? 0xa09d98, mat = o.mat ?? M.concrete;
  if (o.edge) edgeWall(g, st, t * w, o.h, mat, wall, !f.bold);
  else kerbWall(g, st, 0, t, o.h, mat, wall);
  kerbWall(g, st, 1 - t, 1, o.h, mat, wall);
  for (const [A, B] of [[st[0], st[1]], [st[st.length - 1], st[st.length - 2]]]) {
    const d = norm(sub(B[0], A[0]));
    g.m(mat, wall);
    const q = (k: number, u: number, h: number) => add(mix(A, u, h), d, k);
    face(g, q(0, 0, -0.3), q(0, 1, -0.3), q(0, 1, o.h), q(0, 0, o.h), [-d[0], 0, -d[2]], 0.65, 1);
    face(g, q(0, 0, o.h), q(0, 1, o.h), q(0.12, 1, o.h), q(0.12, 0, o.h), UP);
  }
  const y = o.h - (o.edge && f.bold ? 0.1 : 0.06);
  g.m(M.soil, o.soil ?? 0x4a3626);
  for (let i = 0; i + 1 < st.length; i++) {
    const A = st[i], B = st[i + 1];
    face(g, mix(A, t, y), mix(B, t, y), mix(B, 1 - t, y), mix(A, 1 - t, y), UP, 0.8, 0.8);
    f.occupy(A[0], B[0], B[1], A[1]);
  }
  if (o.mass) mass(f, g, st, t, 1 - t, y, o.mass, o.leaf ?? 0);
  if (o.line) for (const r of o.rows ?? [0.5]) {
    // Segments face left of travel; turn them toward the near side.
    const pts = st.map((s) => mix(s, r, y - 0.04)), d = sub(pts[pts.length - 1], pts[0]), to = sub(st[0][0], st[0][1]);
    const left: V = [d[2], 0, -d[0]];
    f.lines.push({ species: o.line, pts, flip: left[0] * to[0] + left[2] * to[2] < 0, scale: o.scale, lit: o.lit });
  }
  if (o.shrubs) {
    let acc = 0; const every = o.every ?? 1.2, [a, b] = o.tall ?? [0.5, 0.8];
    for (let i = 0; i + 1 < st.length; i++) {
      const A = st[i], B = st[i + 1], L = Math.hypot(B[0][0] - A[0][0], B[0][2] - A[0][2]);
      for (; acc < L; acc += every * f.rng.r(0.8, 1.2)) {
        const u = acc / L, r = o.back ? f.rng.r(0.6, 0.8) : f.rng.r(0.3, 0.7), p = up(lerp(lerp(A[0], A[1], r), lerp(B[0], B[1], r), u), y - 0.05), hgt = f.rng.r(a, b);
        f.grow(f.rng.pick(o.shrubs), p, hgt, Math.min(w * 1.05, hgt * 1.5), o.lit ?? 0);
      }
      acc -= L;
    }
  }
  let L = 0; for (let i = 1; i < st.length; i++) L += Math.hypot(st[i][0][0] - st[i - 1][0][0], st[i][0][2] - st[i - 1][0][2]);
  f.tally('bedM', Math.round(L));
}

/** One leafy clump: crossed cut-out cards with normals bent outward, so it shades as a volume. */
export function clump(f: Fit, g: G, c: V, r: number, H: number, kind: number, tint = 0xffffff) {
  const rc = f.img('leaf', kind), a0 = f.rng.r(0, 3.14), n = f.hi ? 4 : 3;
  g.img(rc, 0, S.leaf, tint);
  const card = (dx: number, dz: number, ox: number, oz: number, hw: number, y0: number, y1: number, lean: number) => {
    for (const side of [1, -1]) {
      const i0 = g.b.n;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const k = (u - 0.5) * 2 * hw, l = v * lean, p: V = [c[0] + ox + dx * k + ox * l, c[1] + y0 + (y1 - y0) * v, c[2] + oz + dz * k + oz * l];
        const nn = norm([(p[0] - c[0]) / r * 0.8 - dz * side * 0.3, 0.35 + v * 0.9, (p[2] - c[2]) / r * 0.8 + dx * side * 0.3]);
        g.vw(p, nn, rc[0] + (rc[2] - rc[0]) * u, rc[1] + (rc[3] - rc[1]) * v, 0.6 + 0.4 * v);
      }
      if (side > 0) g.quadIdx(i0, i0 + 1, i0 + 2, i0 + 3); else g.quadIdx(i0, i0 + 3, i0 + 2, i0 + 1);
    }
  };
  for (let i = 0; i < n; i++) {
    const a = a0 + (i * Math.PI) / n, dx = Math.cos(a), dz = Math.sin(a), o = (i % 2 ? 1 : -1) * r * 0.3;
    card(dx, dz, -dz * o, dx * o, r, -0.05, H * f.rng.r(0.9, 1.1), 0.8);
  }
  // A tilted cap closes the top.
  const dx = Math.cos(a0), dz = Math.sin(a0), i0 = g.b.n, y = c[1] + H * 0.72;
  for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const k = (u - 0.5) * 1.7 * r, m = (v - 0.5) * 1.7 * r;
    g.vw([c[0] + dx * k - dz * m, y + m * 0.25, c[2] + dz * k + dx * m], [0, 1, 0], rc[0] + (rc[2] - rc[0]) * u, rc[1] + (rc[3] - rc[1]) * (0.15 + v * 0.6), 1);
  }
  g.quadIdx(i0, i0 + 1, i0 + 2, i0 + 3);
}

/** Dense low foliage filling a strip. */
export function mass(f: Fit, g: G, st: Strip, t0: number, t1: number, y: number, H: number, kind: number) {
  if (over.on) return over.on.mass(st, H);
  const gap = f.hi ? 0.5 : 0.65;
  let acc = 0.2;
  for (let i = 0; i + 1 < st.length; i++) {
    const A = st[i], B = st[i + 1], L = Math.hypot(B[0][0] - A[0][0], B[0][2] - A[0][2]);
    for (; acc < L; acc += gap) {
      const u = acc / L, p = lerp(A[0], B[0], u), q = lerp(A[1], B[1], u), w = Math.hypot(q[0] - p[0], q[2] - p[2]) * (t1 - t0);
      const rows = Math.max(1, Math.round(w / 0.8)), r = Math.min(0.6, (w / rows) * 0.62 + 0.08);
      for (let j = 0; j < rows; j++) clump(f, g, up(lerp(p, q, t0 + ((t1 - t0) * (j + 0.5 + f.rng.r(-0.15, 0.15))) / rows), y), r, H * f.rng.r(0.8, 1.2), kind);
    }
    acc -= L;
  }
}
