// Kerbs, beds, paving and walkway finishes laid over the fitted layout of Cross Street.
import { M, Rng, S, STRIDE, add, cross, dot, lerp, mixHex, norm, rgb, scaleHex, sub, up, type Buf, type G, type V, type Xf } from '../../../lookdev/stretch/dress/geo';
import type { Fit } from '../cross-fit/site';
import type { Bed, Strip, Walk } from '../cross-fit/structures';
import { T, surf } from './material';
import { Path, type Planting } from './planting';

const UP: V = [0, 1, 0];
const rng = new Rng(911);
const dist = (a: V, b: V) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Quad facing `want`, with its own texture coordinates and foot heights. */
function quad(g: G, p: V[], uv: number[][], want: V, ao: number[] = [1, 1, 1, 1], foot?: number[]) {
  let n = norm(cross(sub(p[1], p[0]), sub(p[3], p[0])));
  const back = dot(n, want) < 0;
  if (back) n = [-n[0], -n[1], -n[2]];
  const keep = g.par, i0 = g.b.n;
  for (let i = 0; i < 4; i++) { if (foot) g.par = foot[i]; g.vw(p[i], n, uv[i][0], uv[i][1], ao[i]); }
  g.par = keep;
  if (back) g.quadIdx(i0, i0 + 3, i0 + 2, i0 + 1); else g.quadIdx(i0, i0 + 1, i0 + 2, i0 + 3);
}

export interface Tone { kerb: number; lift: number; white: number; black: number; frame: number; soffit: number; light: number }

/** Height of the kerb top above the track along a strip: low, but clear of the footway under it. */
function topOf(f: Fit, P: Path, tone: Tone, extra = 0) {
  let hi = 0;
  for (let d = 0; d <= P.L; d += 1.5) for (const t of [0.05, 0.5, 0.95]) {
    const p = P.at(d, t); hi = Math.max(hi, Math.min(0.2, f.w.ground(p[0], p[2], p[1]) - p[1]));
  }
  return Math.max(tone.kerb, hi + tone.lift) + extra;
}

/** Painted kerb of short precast blocks with a chamfered arris. */
function kerb(g: G, P: Path, w: number, h: number, tone: Tone, both: boolean) {
  const n = Math.max(1, Math.round(P.L / 0.6)), L = P.L / n, c = 0.03, t = w / P.W, tc = c / P.W;
  const phase = rng.i(2);
  for (let i = 0; i < n; i++) {
    const dark = (i + phase) % 2 === 1, d0 = i * L, d1 = d0 + L, top = h + rng.r(-0.006, 0.006);
    const k = rng.r(0.9, 1.08);
    g.m(surf(dark ? T.kerbBlack : T.kerbWhite), scaleHex(dark ? tone.black : tone.white, k));
    const o = rng.r(0, 5), q = rng.r(0, 5);
    const A = (u: number, y: number) => P.at(d0, u, y), B = (u: number, y: number) => P.at(d1, u, y);
    const out = norm(sub(A(1, 0), A(0, 0))), inn: V = [-out[0], 0, -out[2]];
    const y0 = -0.25, y1 = top - c;
    const face = (u: number, want: V) => quad(g, [A(u, y0), B(u, y0), B(u, y1), A(u, y1)], [[o, q + y0], [o + L, q + y0], [o + L, q + y1], [o, q + y1]], want, [0.7, 0.7, 1, 1], [y0 - 0.08, y0 - 0.08, y1 - 0.08, y1 - 0.08]);
    face(0, inn);
    quad(g, [A(0, y1), B(0, y1), B(tc, top), A(tc, top)], [[o, q + y1], [o + L, q + y1], [o + L, q + top], [o, q + top]], add(inn, UP), undefined, [1, 1, 1, 1]);
    quad(g, [A(tc, top), B(tc, top), B(t, top), A(t, top)], [[o, q + top], [o + L, q + top], [o + L, q + top + w], [o, q + top + w]], UP, undefined, [1, 1, 1, 1]);
    if (both) face(t, out);
    if (i === 0 || i === n - 1) {
      const E = i === 0 ? A : B, dir = sub(P.at(i === 0 ? 0 : P.L, 0), P.at(i === 0 ? 0.5 : P.L - 0.5, 0));
      quad(g, [E(0, y0), E(t, y0), E(t, top), E(0, top)], [[0, 0], [w, 0], [w, top - y0], [0, top - y0]], dir, [0.7, 0.7, 1, 1], [0, 0, 0.3, 0.3]);
    }
  }
}

export function plinth(f: Fit, g: G, st: Strip, tone: Tone) {
  const P = new Path(st);
  kerb(g, P, 0.2, topOf(f, P, tone), tone, true);
}

/** Plain concrete edging. */
function edging(g: G, P: Path, t0: number, t1: number, h: number, hex: number) {
  g.m(surf(T.concrete), hex);
  for (let i = 0; i + 1 < P.st.length; i++) {
    const d0 = P.cum[i], d1 = P.cum[i + 1], A = (u: number, y: number) => up(lerp(P.st[i][0], P.st[i][1], u), y), B = (u: number, y: number) => up(lerp(P.st[i + 1][0], P.st[i + 1][1], u), y);
    const out = norm(sub(A(1, 0), A(0, 0))), w = (t1 - t0) * P.W;
    const uv = [[d0, 0], [d1, 0], [d1, 0.5], [d0, 0.5]], ft = [0, 0, 0.5, 0.5];
    quad(g, [A(t0, -0.25), B(t0, -0.25), B(t0, h), A(t0, h)], uv, [-out[0], 0, -out[2]], [0.7, 0.7, 1, 1], ft);
    quad(g, [A(t1, -0.25), B(t1, -0.25), B(t1, h), A(t1, h)], uv, out, [0.7, 0.7, 1, 1], ft);
    quad(g, [A(t0, h), B(t0, h), B(t1, h), A(t1, h)], [[d0, 0], [d1, 0], [d1, w], [d0, w]], UP, undefined, [2, 2, 2, 2]);
  }
}

const GROUND: Record<number, number> = { [T.mulch]: 0x5a4636, [T.grass]: 0x56603a, [T.cover]: 0x3e4c2a };

export function bed(f: Fit, g: G, st: Strip, o: Bed, tone: Tone, plants: Planting) {
  if (st.length < 2) return;
  const P = new Path(st), l0 = f.route.loc(st[0][0][0], st[0][0][2]), e = st[st.length - 1][0], l1 = f.route.loc(e[0], e[2], l0.s);
  const side = l0.offset > 0 ? 1 : -1;
  const front = o.edge ? 0.16 : 0.12, t0 = front / P.W, t1 = 1 - 0.1 / P.W;
  const h = o.edge ? topOf(f, P, tone, 0.02) : Math.min(o.h, 0.2);
  if (o.edge) kerb(g, P, front, h, tone, false); else edging(g, P, 0, t0, h, 0x8c8a84);
  edging(g, P, t1, 1, h, 0x8c8a84);
  g.m(surf(T.concrete), 0x8c8a84);
  for (const [d, k] of [[0, -1], [P.L, 1]]) {
    const dir = sub(P.at(d, 0), P.at(d - k, 0)), q = (u: number, y: number, m = 0) => P.at(d - k * m, u, y);
    quad(g, [q(0, -0.25), q(1, -0.25), q(1, h), q(0, h)], [[0, 0], [P.W, 0], [P.W, 0.5], [0, 0.5]], dir, [0.7, 0.7, 1, 1], [0, 0, 0.5, 0.5]);
    quad(g, [q(0, h), q(1, h), q(1, h, 0.1), q(0, h, 0.1)], [[0, 0], [P.W, 0], [P.W, 0.1], [0, 0.1]], UP, undefined, [2, 2, 2, 2]);
  }
  const y = h - 0.04;
  let cover: (d: number) => number = () => T.mulch;
  if (o.edge) cover = plants.bed(P, l0.s, l1.s, side, y, front);
  else plants.scatter(P, y, o.tall ?? [0.6, 0.9]);
  // Soil crowned slightly in the middle.
  const n = Math.max(1, Math.round(P.L / 1.5)), tm = (t0 + t1) / 2, w = (t1 - t0) * P.W;
  for (let i = 0; i < n; i++) {
    const d0 = (P.L * i) / n, d1 = (P.L * (i + 1)) / n, c = cover((d0 + d1) / 2);
    g.m(surf(c), GROUND[c]);
    for (const [a, b, ha, hb, va, vb] of [[t0, tm, y, y + 0.05, 0, w / 2], [tm, t1, y + 0.05, y, w / 2, w]]) {
      quad(g, [P.at(d0, a, ha), P.at(d1, a, ha), P.at(d1, b, hb), P.at(d0, b, hb)], [[d0, va], [d1, va], [d1, vb], [d0, vb]], UP, [0.85, 0.85, 0.85, 0.85]);
    }
  }
  for (let i = 0; i + 1 < st.length; i++) { const A = st[i], B = st[i + 1]; f.occupy(A[0], B[0], B[1], A[1]); }
  f.tally('bedM', Math.round(P.L));
}

/** Paved strip with continuous courses. */
export function pave(g: G, st: Strip, mat: number, h: number, line?: number) {
  const P = new Path(st), red = mat === M['terracotta-floor'];
  for (let i = 0; i + 1 < st.length; i++) {
    const A = st[i], B = st[i + 1], d0 = P.cum[i], d1 = P.cum[i + 1], w = dist(A[0], A[1]), out = norm(sub(A[1], A[0]));
    const q = (S2: [V, V], t: number, y: number) => up(lerp(S2[0], S2[1], t), y);
    g.m(surf(red ? T.tiles : T.pavers), red ? 0x7c4a3c : 0x6a6a68);
    quad(g, [q(A, 0, h), q(B, 0, h), q(B, 1, h), q(A, 1, h)], [[d0, 0], [d1, 0], [d1, w], [d0, w]], UP);
    g.m(surf(T.concrete), 0x7a7874);
    for (const [t, n] of [[0, [-out[0], 0, -out[2]]], [1, out]] as [number, V][]) quad(g, [q(A, t, -0.3), q(B, t, -0.3), q(B, t, h), q(A, t, h)], [[d0, 0], [d1, 0], [d1, 0.35], [d0, 0.35]], n, undefined, [0, 0, 0.35, 0.35]);
    if (line !== undefined) {
      g.m(surf(T.kerbWhite), 0xb08c34);
      quad(g, [q(A, line, h + 0.01), q(B, line, h + 0.01), q(B, line + 0.05, h + 0.01), q(A, line + 0.05, h + 0.01)], [[d0, 0], [d1, 0], [d1, 0.1], [d0, 0.1]], UP, undefined, [1, 1, 1, 1]);
    }
  }
}

const setCol = (a: Float32Array, i: number, c: V, k = 1) => { a[i + 8] = c[0] * k; a[i + 9] = c[1] * k; a[i + 10] = c[2] * k; };

/** Refinishes the walkway just drawn into `g` from vertex `from`, and adds the fixings photographs show. */
export function walkway(f: Fit, g: G, o: Walk, from: number, tone: Tone) {
  const fr: Xf = g.f, b = g.b, a = b.a;
  const { L, W, H } = o, hl = L / 2, hw = W / 2, n = Math.max(1, Math.round(L / (o.bay ?? 5))), bay = L / n, rise = o.rise ?? 0.1, fa = o.fascia ?? 0.26;
  const Y = (z: number) => H + ((z + hw) / W) * rise, dark = !!o.slats, pw = o.post ?? 0.14, beam = dark ? 0.3 : 0.16;
  const frame = dark ? 0x44474a : mixHex(o.frame, 0x55595c, tone.frame), under = dark ? 0x3a322c : mixHex(o.under, 0x6c6e6e, tone.soffit);
  const base = rgb(o.frame)[1];
  for (let i = from * STRIDE; i < b.n * STRIDE; i += STRIDE) {
    const id = a[i + 12], dx = a[i] - fr.o[0], dz = a[i + 2] - fr.o[2];
    const x = dx * fr.x[0] + dz * fr.x[2], y = a[i + 1] - fr.o[1], z = dx * fr.z[0] + dz * fr.z[2];
    const nx = a[i + 3] * fr.x[0] + a[i + 5] * fr.x[2], ny = a[i + 4];
    const flat = Math.abs(ny) > 0.7;
    let u = flat || Math.abs(nx) < 0.7 ? x : z, v = flat ? z : y;
    const j = Math.min(n - 1, Math.max(0, Math.floor((x + hl) / bay)));
    if (id === M.panel) {
      a[i + 12] = surf(dark ? T.dark : T.soffit); setCol(a, i, rgb(under), 0.92 + 0.12 * (((j * 5) % 4) / 3));
      // Shade gathers along the edges of the soffit.
      a[i + 11] *= 0.72 + 0.28 * Math.min(1, (hw - Math.abs(z)) / 1.2);
    } else if (id === M.roof) { a[i + 12] = surf(T.roof); setCol(a, i, rgb(dark ? 0x55585a : 0x7c7e7e)); }
    else if (id === M.timber) { a[i + 12] = surf(T.slats); setCol(a, i, rgb(0x7a4c34)); [u, v] = [v, u]; }
    else if (id === S.slabs || id === M.paving) { a[i + 12] = surf(T.slabs); setCol(a, i, rgb(dark ? 0x8e8c88 : 0x5e6062)); }
    else if (id === M.concrete) { a[i + 12] = surf(T.concrete); setCol(a, i, rgb(0x74726e)); }
    else if (id === M.paint) {
      const k = Math.min(1.1, a[i + 9] / base);
      const fascia = Math.abs(z) > hw - 0.01 && y > H - 0.3;
      a[i + 12] = surf(dark ? T.dark : T.coated);
      setCol(a, i, rgb(frame), k * (fascia ? 1.12 : y > H - 0.6 ? 0.85 : 1));
    } else continue;
    a[i + 6] = u; a[i + 7] = v; a[i + 14] = y;
  }

  const mark = b.n, metal = surf(dark ? T.dark : T.coated);
  for (const s of [-1, 1]) {
    const z = s * (hw + 0.06), y = Y(s * hw);
    // Capping over the fascia and a drip below it.
    g.m(metal, scaleHex(frame, 1.25)).bx(-hl, y + fa - 0.13, Math.min(z - s * 0.1, z + s * 0.025), hl, y + fa - 0.09, Math.max(z - s * 0.1, z + s * 0.025));
    g.m(metal, scaleHex(frame, 0.6)).bx(-hl, y - 0.13, Math.min(z - s * 0.05, z + s * 0.012), hl, y - 0.1, Math.max(z - s * 0.05, z + s * 0.012), 4);
    // Joint covers at every bay.
    g.m(metal, scaleHex(frame, 0.65));
    for (let i = 1; i < n; i++) { const x = -hl + i * bay; g.bx(x - 0.02, y - 0.1, Math.min(z, z + s * 0.01), x + 0.02, y + fa - 0.13, Math.max(z, z + s * 0.01), 12); }
  }
  if (!dark) {
    // Closer purlins under the deck.
    g.m(metal, scaleHex(frame, 0.8));
    for (const z of [-hw * 0.75, 0, hw * 0.75]) if (o.rows.every((r) => Math.abs(r - z) > 0.3)) g.bx(-hl + 0.05, Y(z) - 0.06, z - 0.025, hl - 0.05, Y(z), z + 0.025, 7);
  }
  for (let i = 0; i <= n; i++) {
    const x = Math.max(-hl + 0.35, Math.min(hl - 0.35, -hl + i * bay));
    for (const z of o.rows) {
      if (o.skip?.(fr.p(x, 0, z))) continue;
      const top = Y(z) - beam - 0.04, r = o.round ?? pw / 2;
      // Head plate under the beam.
      g.m(metal, scaleHex(frame, 0.75));
      g.box(x, top - 0.05, z, r * 2 + 0.1, 0.05, r * 2 + 0.06);
      // Collar above the base.
      g.m(metal, scaleHex(frame, 0.7));
      if (o.round) g.cyl(x, 0.1, z, r + 0.012, 0.22, 10, r + 0.012, false); else g.box(x, 0.09, z, pw + 0.025, 0.2, pw + 0.025, 8);
    }
  }
  const c = b.a;
  for (let i = mark * STRIDE; i < b.n * STRIDE; i += STRIDE) c[i + 14] = c[i + 1] - fr.o[1];
}

/** Tighter pools under each batten and less even wash, so roofs and frames keep their form. */
export function relight(b: Buf, roofs: Fit['roofs'], tone: Tone) {
  const a = b.a;
  for (const r of roofs) {
    const { f, hl, hw, H, bay, n } = r, reach = Math.hypot(hl, hw) + 3;
    for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
      if (a[i + 12] < 80) continue;
      const dx = a[i] - f.o[0], dz = a[i + 2] - f.o[2];
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      const x = dx * f.x[0] + dz * f.x[2], z = dx * f.z[0] + dz * f.z[2], y = a[i + 1] - f.o[1];
      if (Math.abs(x) > hl + 0.3 || Math.abs(z) > hw + 0.3 || y > H + 0.8 || y < -0.6) continue;
      const j = Math.min(n - 1, Math.max(0, Math.floor((x + hl) / bay))), lx = -hl + (j + 0.5) * bay - x;
      const pool = Math.exp(-(lx * lx) / (bay * bay * 0.08));
      const ny = a[i + 4];
      const k = ny > 0.6 ? 0.7 + 0.6 * pool : ny < -0.6 ? (0.5 + 1.1 * pool) * tone.light : (0.6 + 0.7 * pool) * tone.light;
      // Fittings of slightly different age along the run.
      const warm = ((j * 7) % 3) * 0.04;
      a[i + 16] *= k * (1.04 + warm); a[i + 17] *= k; a[i + 18] *= k * (0.96 - warm);
    }
  }
}

/** Photographic finish on the remaining furniture. */
export function furniture(b: Buf) {
  const a = b.a;
  for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
    const id = a[i + 12];
    if (a[i + 13] > 0) continue;
    const l = a[i + 9];
    if (id === M.paint) { a[i + 12] = surf(l > 0.4 ? T.steel : l < 0.08 ? T.dark : T.coated); a[i + 8] *= 0.85; a[i + 9] *= 0.85; a[i + 10] *= 0.85; }
    else if (id === M.concrete || id === M.granite) a[i + 12] = surf(T.concrete);
    else if (id === M.timber) a[i + 12] = surf(T.slats);
    else continue;
    a[i + 14] = 5;
  }
}
