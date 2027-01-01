// Low edges and massed planting for the opened garden verges: kerbs, bollards, free-form beds,
// clipped mounds and drifts of strappy ground cover.
import { Leaf, type Cell } from '../../../lookdev/stretch/nature/assets';
import { forgiving } from '../../../lookdev/stretch/nature/species';
import { add, arc, BLADE, clamp, cross, dirOf, Geo, GLOW, len, lift, mix, mul, norm, outward, pbr, PLAIN, Rng, SCAN, sideOf, SIGN, sub, UP, type V } from '../garden/geo';
import { cell, frame, IRON, M, P, sweep, WARM, type St } from '../garden/kit';
import type { Plant } from '../garden/plants';

const HONED = pbr('granite-honed');
const jit = (R: Rng, a: number): V => [R.r(-a, a), R.r(-a, a), R.r(-a, a)];
export const GREY: V = [0.1, 0.103, 0.108];
export const CHARCOAL: V = [0.07, 0.072, 0.078];
export const BUFF: V = [0.25, 0.225, 0.2];

// ---------------------------------------------------------------- hard edges
/** Low kerb of separate precast units, its top `h` above the road. */
export function kerb(g: Geo, R: Rng, st: St[], o: number, w: number, h: number, tone: V, far: boolean, foot = -1.2) {
  const prof: [number, number, number?][] = [[o, foot, 0.5], [o, -0.02, 0.6], [o, h - 0.03, 0.95], [o + 0.03, h], [o + w - 0.03, h], [o + w, h - 0.03, 0.8], [o + w, -0.6, 0.5]];
  if (far) { g.use(M.kerb, tone, 0.08); sweep(g, st, prof); return; }
  g.use(PLAIN, mul(tone, 0.35), 0, 0.6); sweep(g, st, [[o + 0.04, foot], [o + 0.04, h - 0.03], [o + w - 0.04, h - 0.03]]);
  for (let i = 0; i < st.length - 1; i++) {
    const A = st[i], B = st[i + 1], L = len(sub(B.o, A.o)), n = Math.max(1, Math.round(L / 2.0));
    const at = (t: number): St => ({ ...A, s: A.s + (B.s - A.s) * t, o: mix(A.o, B.o, t), out: norm(mix(A.out, B.out, t)) });
    for (let j = 0; j < n; j++) {
      const e = 0.006 / L, dy = R.r(-0.003, 0.003);
      g.use(M.kerb, mul(tone, R.r(0.9, 1.08)), 0.08);
      sweep(g, [at(j / n + e), at((j + 1) / n - e)], prof.map(([a, b, c]) => [a, b + dy, c]));
    }
  }
}

/** Slotted drain grate let into a band. */
export function grate(g: Geo, q: St, o: number, h: number, L = 0.9, w = 0.3) {
  const c = P(q, o + w / 2, h + 0.004);
  g.use(PLAIN, [0.012, 0.012, 0.012], 0.2).beam(add(c, q.f, -L / 2), add(c, q.f, L / 2), w, 0.01, { ch: 0 });
  g.use(M.steel, [0.12, 0.12, 0.12], 0.5);
  for (let i = 0; i <= 12; i++) { const p = add(lift(c, 0.008), q.f, -L / 2 + (L * i) / 12); g.beam(add(p, q.out, -w / 2), add(p, q.out, w / 2), 0.025, 0.012, { ch: 0, caps: false }); }
}

/** Cylindrical path bollard with a domed cap and a lit aperture on one side. */
export function pathBollard(g: Geo, o: V, face: V, body: V, far: boolean, H = 0.95, r = 0.12) {
  const a = Math.atan2(face[2], face[0]), n = far ? 6 : 14;
  g.use(M.paint, body, 0.3);
  g.lathe(o, [[r * 1.2, -0.4], [r * 1.2, 0.05], [r, 0.09], [r, H - 0.34]], n);
  g.lathe(o, [[r, H - 0.34], [r, H - 0.12]], far ? 4 : 8, a + 1.5, a + 6.283 - 1.5);
  g.lathe(o, [[r * 0.5, H - 0.13], [r * 1.1, H - 0.12], [r * 1.1, H - 0.08], [r * 0.9, H - 0.03], [r * 0.5, H], [0.01, H + 0.01]], n);
  if (!far) for (let i = 0; i < 2; i++) g.lathe(o, [[r, H - 0.27 + i * 0.075], [r, H - 0.255 + i * 0.075]], 6, a - 1.5, a + 1.5);
  g.use(GLOW, mul(WARM, 2.0)).lathe(o, [[r * 0.82, H - 0.34], [r * 0.82, H - 0.12]], far ? 3 : 6, a - 1.6, a + 1.6);
}

/** Short dark stake light standing in the lawn. */
export function stake(g: Geo, o: V, aim: V) {
  const a = lift(o, 0.32), b = add(a, aim, 0.18);
  g.use(PLAIN, IRON, 0.4).tube([lift(o, -0.2), a], 0.018, 4);
  g.tube([a, b], (i) => (i ? 0.07 : 0.05), 6);
  g.use(GLOW, mul(WARM, 2.6)).tube([b, add(b, aim, 0.01)], (i) => (i ? 0.005 : 0.055), 6);
}

/** Slim open steel rail on round posts, with a soft line of light under the handrail. */
export function openRail(g: Geo, st: St[], o: number, base: (q: St) => number, far: boolean, H = 0.95) {
  const tone: V = [0.13, 0.135, 0.14];
  g.use(M.paint, tone, 0.5).tube(st.map((q) => P(q, o, base(q) + H)), 0.04, far ? 4 : 8);
  g.use(GLOW, mul(WARM, 0.8)).tube(st.map((q) => P(q, o - 0.01, base(q) + H - 0.05)), 0.012, 3);
  g.use(M.brushed, [0.3, 0.31, 0.32], 0.7);
  for (const k of far ? [0.5] : [0.3, 0.55, 0.78]) g.tube(st.map((q) => P(q, o, base(q) + H * k)), far ? 0.018 : 0.012, 3);
  g.use(M.paint, tone, 0.5);
  for (const q of st) {
    g.tube([P(q, o, base(q) - 0.3), P(q, o, base(q) + H)], 0.035, far ? 4 : 8, (i) => (i ? 1 : 0.6));
    if (!far) g.lathe(P(q, o, base(q)), [[0.1, -0.1], [0.1, 0.02], [0.04, 0.04]], 8);
  }
}

/** Low lectern sign carrying a garden name. */
export function lectern(g: Geo, o: V, dir: V, name: number, way: number) {
  const Q = frame(o, dir);
  g.use(HONED, [0.2, 0.2, 0.2], 0.2).beam(Q.at(-0.95, -0.1, 0), Q.at(0.95, -0.1, 0), 0.5, 0.5, { ch: 0.03 });
  g.use(M.paint, [0.06, 0.06, 0.07], 0.4).beam(Q.at(-0.85, 0.68, 0), Q.at(0.85, 0.68, 0), 0.16, 1.1, { ch: 0.02, seg: 2, skip: 0 });
  g.use(SIGN, [1.1, 1.1, 1.1]).panel(Q.at(-0.78, 0.8, 0.09), Q.at(0.78, 0.8, 0.09), Q.at(0.78, 1.19, 0.09), Q.at(-0.78, 1.19, 0.09), cell('name' + name));
  g.use(SIGN, [0.8, 0.8, 0.8]).panel(Q.at(-0.6, 0.3, 0.09), Q.at(0.6, 0.3, 0.09), Q.at(0.6, 0.72, 0.09), Q.at(-0.6, 0.72, 0.09), cell('way' + (way % 8)));
}

/** Small framed race board on two slim posts. */
export function raceBoard(g: Geo, o: V, dir: V, k: number) {
  const Q = frame(o, dir), w = 0.8, y0 = 0.42, h = 0.8;
  g.use(M.steel, IRON, 0.5);
  for (const x of [-w + 0.15, w - 0.15]) g.tube([Q.at(x, -0.4, -0.05), Q.at(x, y0 + h, -0.05)], 0.028, 6);
  g.beam(Q.at(-w - 0.03, y0 + h / 2, -0.01), Q.at(w + 0.03, y0 + h / 2, -0.01), 0.05, h + 0.06, { ch: 0, skip: 0 });
  g.use(SIGN, [0.32, 0.32, 0.32]).panel(Q.at(-w, y0, 0.025), Q.at(w, y0, 0.025), Q.at(w, y0 + h, 0.025), Q.at(-w, y0 + h, 0.025), cell('race' + (k % 2)));
}

/** Mulched circle around a trunk. */
export function mulchRing(g: Geo, c: V, r: number, ground: (x: number, z: number) => number, far: boolean, ph = 0) {
  const n = far ? 8 : 16, i0 = g.count;
  g.use(SCAN.mulch, [1.25, 1.1, 1.0]);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 6.2832, w = r * (1 + 0.08 * Math.sin(a * 3 + ph) + 0.05 * Math.sin(a * 5 + ph * 2));
    for (const [k, h, ao] of [[0, 0.1, 0.5], [0.75, 0.08, 0.9], [1.05, -0.06, 0.8]]) {
      const x = c[0] + Math.cos(a) * w * k, z = c[2] + Math.sin(a) * w * k;
      g.vert([x, ground(x, z) + h, z], norm([Math.cos(a) * 0.2 * k, 1, Math.sin(a) * 0.2 * k]), x * 0.6, z * 0.6, ao);
    }
  }
  g.grid(i0, n + 1, 3);
}

// ---------------------------------------------------------------- free-form beds
/** A bed laid along the route. `at(u, v)` maps u along (0..1) and v across (0 front, 1 back) to the ground. */
export interface Bed { L: number; at(u: number, v: number): V; depth(u: number): number; outline(): St[] }
export function bed(L: number, map: (d: number, o: number) => V, front: (u: number) => number, depth: (u: number) => number, round = 1.6): Bed {
  const r = Math.min(L * 0.45, round);
  const D = (u: number) => {
    const e = Math.min(u, 1 - u) * L, k = e < r ? Math.sqrt(Math.max(0, 1 - (1 - e / r) ** 2)) : 1;
    return Math.max(0.02, depth(u) * k);
  };
  const at = (u: number, v: number) => { const d0 = depth(u), d = D(u), c = front(u) + d0 * 0.4; return map(u * L, c - d * 0.4 + d * v); };
  return {
    L, at, depth: D,
    outline() {
      const us: number[] = [], n = Math.max(6, Math.round(L / 0.8));
      for (let i = 0; i <= 5; i++) us.push(((1 - Math.cos((i / 5) * 1.5708)) * r) / L);
      for (let i = 1; i < n; i++) { const u = i / n; if (u * L > r + 0.2 && (1 - u) * L > r + 0.2) us.push(u); }
      for (let i = 5; i >= 0; i--) us.push(1 - ((1 - Math.cos((i / 5) * 1.5708)) * r) / L);
      const pts = us.map((u) => at(u, 0));
      for (let i = us.length - 2; i > 0; i--) pts.push(at(us[i], 1));
      let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[2] - b[0] * a[2]; }
      const sg = area > 0 ? 1 : -1, N = pts.length, out: St[] = [];
      let s = 0;
      for (let i = 0; i <= N; i++) {
        const p = pts[i % N], a = pts[(i + N - 1) % N], b = pts[(i + 1) % N];
        if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[2] - pts[i - 1][2]);
        const f = norm([b[0] - a[0], 0, b[2] - a[2]]);
        out.push({ s, o: p, f, out: [-f[2] * sg, 0, f[0] * sg], g: () => 0 });
      }
      return out;
    },
  };
}

/** Soil of a bed, domed in the middle and tucked into the ground at its rim. */
export function soil(g: Geo, b: Bed, h: number, dome: number, far: boolean, code = SCAN.mulch, tone: V = [1.3, 1.15, 1.0]) {
  g.use(code, tone);
  const n = Math.max(4, Math.round(b.L / (far ? 2 : 0.8))), cols = far ? 4 : 7, i0 = g.count;
  for (let i = 0; i <= n; i++) {
    const u = i / n, d = b.depth(u), end = Math.min(1, Math.min(u, 1 - u) * b.L / 1.2);
    const a = b.at(u, 0), c = b.at(u, 1), across = norm([c[0] - a[0], 0, c[2] - a[2]]);
    for (let j = 0; j < cols; j++) {
      const t = j / (cols - 1), k = Math.sin(t * Math.PI), rim = j === 0 || j === cols - 1 || i === 0 || i === n;
      const p = lift(b.at(u, -0.06 + 1.12 * t), rim ? -0.08 : h + dome * k * end);
      g.vert(p, norm(add(UP, across, (-Math.cos(t * Math.PI) * (dome + 0.1) * 2.5) / Math.max(0.6, d))), p[0] * 0.6, p[2] * 0.6, 0.65 + 0.25 * k);
    }
  }
  g.grid(i0, n + 1, cols);
}

/** Low stone edging around a bed. */
export function edging(g: Geo, R: Rng, st: St[], H: number, tone: V, far: boolean, w = 0.22) {
  const prof: [number, number, number?][] = [[0, -0.5, 0.5], [0, 0, 0.6], [0, H - 0.03, 0.95], [0.03, H], [w - 0.03, H], [w, H - 0.03, 0.8], [w, H - 0.2, 0.5]];
  if (far) { g.use(M.cast, tone, 0.12); sweep(g, st, prof); return; }
  for (let i = 0; i < st.length - 1;) {
    let j = i + 1; while (j < st.length - 1 && st[j].s - st[i].s < 1.0) j++;
    const part = st.slice(i, j + 1).map((q) => ({ ...q }));
    part[0].o = add(part[0].o, part[0].f, 0.008); part[part.length - 1].o = add(part[part.length - 1].o, part[part.length - 1].f, -0.008);
    g.use(M.cast, mul(tone, R.r(0.86, 1.1)), 0.15); sweep(g, part, prof);
    i = j;
  }
}

// ---------------------------------------------------------------- planting
type Kind = { cells: Cell[]; far: Cell; tone: V; core: V };

export function makeFlora(atlases: Record<string, Cell>[]) {
  const C = atlases.map(forgiving), U = C[Leaf.Under], H = C[Leaf.Hedge];
  const K: Record<string, Kind> = {
    green: { cells: [H.murraya0, H.murraya1, U.deep0], far: U['lod-cluster.deep0'], tone: [1.05, 1.15, 0.95], core: [0.03, 0.055, 0.02] },
    deep: { cells: [U.deep0, U.broad0, H.murraya0], far: U['lod-cluster.deep0'], tone: [1.0, 1.1, 0.95], core: [0.025, 0.045, 0.02] },
    gold: { cells: [H.duranta0, H.duranta1, U.gold0], far: U['lod-cluster.gold0'], tone: [1.1, 1.15, 0.85], core: [0.06, 0.07, 0.02] },
    lime: { cells: [U.lime, U.gold0, H.duranta1], far: U['lod-cluster.lime'], tone: [1.05, 1.1, 0.9], core: [0.05, 0.07, 0.02] },
    wine: { cells: [H.phyl0, H.phyl1, U.purple0], far: U['lod-cluster.purple0'], tone: [1.15, 1.0, 1.05], core: [0.05, 0.02, 0.025] },
    white: { cells: [U.murrayaW0, H.murraya0, U.murrayaW0], far: U['lod-cluster.murrayaW0'], tone: [1.05, 1.1, 1.0], core: [0.03, 0.055, 0.02] },
    ixora: { cells: [H.ixora0, H.ixora1, U.deep0], far: U['lod-cluster.ixR0'], tone: [1.05, 1.05, 1.0], core: [0.03, 0.05, 0.02] },
  };

  /** Rounded mound of foliage: a dark core clothed in sprigs. `rx`, `rz` and `h` in metres, turned by `yaw`. */
  const mound = (g: Geo, R: Rng, o: V, rx: number, rz: number, h: number, kind: string, far: boolean, yaw = 0, rough = 0.12) => {
    const S = K[kind] ?? K.green, cs = Math.cos(yaw), sn = Math.sin(yaw), ph = R.r(0, 6);
    const at = (a: number, el: number, k: number): V => {
      const w = k * (1 + rough * Math.sin(a * 3 + ph) + rough * 0.6 * Math.sin(a * 5 + el * 3 + ph * 1.7));
      const x = Math.cos(a) * Math.cos(el) * rx * w, z = Math.sin(a) * Math.cos(el) * rz * w;
      return [o[0] + x * cs - z * sn, o[1] + Math.sin(el) * h * w, o[2] + x * sn + z * cs];
    };
    const c = lift(o, -h * 0.3), nrm = outward(c, 0.5);
    const nu = far ? 5 : 8, nv = far ? 2 : 3, i0 = g.count;
    g.use(M.leaf, S.core, 0);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const el = -0.25 + (j / nv) * 1.8, p = at((i / nu) * 6.2832, el, 0.82);
      g.vert(p, nrm(p), i * 0.5, j * 0.5, 0.35 + 0.6 * (j / nv));
    }
    g.grid(i0, nv + 1, nu + 1);
    const area = Math.PI * (rx + rz) * (h + (rx + rz) * 0.3);
    const N = Math.ceil(far ? 4 + area * 1.0 : 6 + area * 4.2);
    for (let i = 0; i < N; i++) {
      const t = (i + R.next()) / N, el = Math.asin(clamp(1 - t * 1.05, -0.05, 1)), a = i * 2.4 + ph;
      const p = at(a, el, R.r(0.88, 1.02)), u = norm(sub(p, lift(o, -h * 0.2)));
      const cl = far ? S.far : R.pick(S.cells), s = far ? Math.min(1.3, Math.max(0.6, (rx + rz) * 0.6)) : R.r(0.46, 0.66);
      const fc = norm(add(add(u, jit(R, 0.55)), UP, 0.25)), d = norm(cross(fc, jit(R, 1)));
      const ao = 0.4 + 0.6 * clamp((p[1] - o[1]) / h);
      g.c = mul(S.tone, R.r(0.8, 1.2));
      g.card(cl, add(p, d, -s * (0.5 - cl.pivot[1])), d, fc, s, nrm, ao * 0.85, ao);
    }
  };

  /** Massed planting along a bed in drifts of the given kinds. */
  const mass = (g: Geo, R: Rng, b: Bed, base: number, h: number, kinds: string[], far: boolean, v0 = 0.1, v1 = 0.9, scale?: (u: number) => number) => {
    let d = 0.5, k = Math.floor(R.next() * kinds.length), left = 0;
    while (d < b.L - 0.4) {
      const u = d / b.L, dep = b.depth(u) * (v1 - v0);
      if (dep > 0.3) {
        if (left-- <= 0) { k += 1 + Math.floor(R.next() * (kinds.length - 1)); left = 1 + Math.floor(R.next() * 3); }
        const rows = Math.max(1, Math.round(dep / 1.3)), a = b.at(u, 0), c = b.at(u, 1), yaw = Math.atan2(c[2] - a[2], c[0] - a[0]) - 1.5708;
        for (let r = 0; r < rows; r++) {
          const v = v0 + ((v1 - v0) * (r + 0.5)) / rows, hh = h * R.r(0.8, 1.15) * (0.75 + 0.35 * (rows > 1 ? r / (rows - 1) : 0.5)) * (scale ? scale(u) : 1);
          const rr = Math.min(1.2, (dep / rows) * 0.72);
          mound(g, R, lift(b.at(clamp(u + R.r(-0.2, 0.2) / b.L), v), base), Math.max(0.75, rr * 1.2), rr, Math.max(0.2, hh), kinds[(k + r) % kinds.length], far, yaw);
        }
      }
      d += R.r(0.85, 1.1);
    }
  };

  /** Fountain of narrow strappy leaves. */
  const tuft = (n: number, L: number, w: number, c0: V, c1: V, droop: number, farC: Cell, farTone: V, spread = 0.12): Plant => (g, R, o, k, far) => {
    const nrm = outward(lift(o, -0.4 * k), 1.0);
    g.use(BLADE, c1);
    const N = far ? 3 : Math.round(n * 0.65);
    for (let i = 0; i < N; i++) {
      const az = i * 2.4 + R.r(-0.3, 0.3), t = i / N, v = R.r(0.8, 1.2), sd = norm(add(sideOf(az), UP, R.r(-0.6, 0.6)));
      const sp = arc(add(o, dirOf(az * 1.7, 0), spread * k * R.next()), dirOf(az, 1.4 - t * 0.8), L * k * R.r(0.7, 1.2), droop * (0.5 + t), far ? 2 : 3);
      g.ribbon(sp, sd, (q) => w * k * (far ? 2.6 : 1) * (0.8 + 0.5 * Math.sin(q * 2.6)) * (1 - q ** 3) + 0.003, null, nrm, { ao0: 0.3, ao1: 1, c0: mul(c0, v), c1: mul(c1, v) });
    }
    for (let i = 0; i < (far ? 2 : 1); i++) { g.c = mul(farTone, R.r(0.75, 0.95)); g.card(farC, lift(o, -0.05), UP, dirOf(R.r(0, 6.28), 0.3), L * k * (far ? 1.1 : 0.85), nrm, 0.35, 0.9); }
  };
  const ball = (kind: string, r: number, h: number, rough = 0.1): Plant => (g, R, o, k, far) => mound(g, R, o, r * k * R.r(0.9, 1.2), r * k, h * k, kind, far, R.r(0, 6.28), rough);

  const plants: Record<string, Plant> = {
    dianella: tuft(16, 0.6, 0.026, [0.07, 0.1, 0.07], [0.26, 0.31, 0.25], 1.5, U.turf1, [1.3, 1.5, 1.45]),
    liriope: tuft(16, 0.5, 0.022, [0.025, 0.05, 0.02], [0.08, 0.14, 0.04], 1.7, U.turf0, [1.0, 1.15, 0.95], 0.2),
    sedge: tuft(18, 0.75, 0.02, [0.05, 0.07, 0.02], [0.2, 0.22, 0.08], 1.9, U.turf1, [1.3, 1.3, 0.9]),
    crinum: tuft(12, 0.95, 0.05, [0.03, 0.065, 0.02], [0.11, 0.19, 0.05], 1.5, U['lod-cluster.strap'], [1.05, 1.15, 0.95]),
    flax: tuft(14, 0.9, 0.035, [0.06, 0.03, 0.03], [0.16, 0.08, 0.07], 0.8, U['lod-cluster.ti'], [0.9, 0.8, 0.85]),
    ballG: ball('green', 0.7, 0.75),
    ballY: ball('gold', 0.65, 0.65),
    ballL: ball('lime', 0.7, 0.6),
    ballW: ball('wine', 0.6, 0.5),
    ballF: ball('white', 0.7, 0.75, 0.16),
    ballI: ball('ixora', 0.65, 0.7),
    ballD: ball('deep', 0.9, 1.0, 0.16),
  };
  return { plants, mound, mass };
}
export type Flora = ReturnType<typeof makeFlora>;
