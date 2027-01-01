/** The two "durian" shells: glazing, sunshades, eave ring, Y-columns and foyer. */
import { surface } from '../_kit/kit';
import { buildEspGeo, espGeoDetail, espGeoOn } from './esp-geo';
import { BAKE_ROLE } from './esp-bake';
import { buildGeoBase } from './esp-geo-base';
import { X } from './fit';
import { RECESS_B, RECESS_T, SILL, buildFoyer, columnsOf, foyerPlan } from './foyer';
import { type P2, type V3, TERRACE, add, at, clamp, cross, dot, hash, len, mix, mul, norm, smooth, sub } from './layout';
import { Mesh, normals2, off } from './mesh';
import type { Shape } from './shape';
import { domeSkin, lit, shells } from './skin';
import { type Zone, opening, zoneAt } from './zones';

export { shells };

const S = {
  rim: lit({ color: 0xcfc8bc, roughness: 0.72, variation: 0.2, grime: 0.35, scan: 'render', scanStrength: 0.7, scanMacro: 0.5 }, 0xffc080, 0.16, 0.55, BAKE_ROLE.rim),
  col: lit({ color: 0xd0cac0, roughness: 0.7, variation: 0.2, grime: 0.25, scan: 'render', scanStrength: 0.7, scanMacro: 0.4 }, 0xffc890, 0.35, 0.5, BAKE_ROLE.col),
  plinth: lit({ color: 0x8c7c74, pattern: 'panels', cell: [1.2, 0.6], relief: 0.3, variation: 0.25, roughness: 0.72, grime: 0.4, scan: 'granite' }, 0xffc080, 0.25, 0.3, BAKE_ROLE.plinth),
  gutter: surface({ color: 0x4a4c4c, roughness: 0.6, wet: 0 }),
  lamp: surface({ color: 0x403a34, glow: { color: 0xffd8b0, intensity: 3 } }),
};

type Q = { q: V3[]; uv: P2[] };
function clip(poly: Q, f: (p: V3) => number): Q {
  const out: Q = { q: [], uv: [] };
  const n = poly.q.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = poly.q[i], b = poly.q[j], fa = f(a), fb = f(b);
    if (fa >= 0) { out.q.push(a); out.uv.push(poly.uv[i]); }
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb);
      out.q.push(mix(a, b, t)); out.uv.push([poly.uv[i][0] + (poly.uv[j][0] - poly.uv[i][0]) * t, poly.uv[i][1] + (poly.uv[j][1] - poly.uv[i][1]) * t]);
    }
  }
  return out;
}

function centroid(q: V3[]): V3 { const c: V3 = [0, 0, 0]; for (const p of q) { c[0] += p[0] / q.length; c[1] += p[1] / q.length; c[2] += p[2] / q.length; } return c; }

/** Procedural skin on a structured lattice; the shader reads the baked zone map. */
function farSkin(m: Mesh, sh: Shape, n: number, rows: number) {
  m.use(domeSkin(sh.s.name, 2).far);
  const rim = sh.rim(n);
  const P = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: rows + 1 }, (_, j) => {
    const s = j / rows, p = sh.meridian(rim[i % n], s), nn = sh.n(p);
    return m.v(sh.world(add(p, nn, 0.35)), sh.dir(nn), 1, 1, [i / n, s]);
  }));
  const w0 = sh.world(rim[0]), flip = dot(cross(sub(sh.world(rim[1]), w0), [0, 1, 0]), sub([w0[0], 0, w0[2]], [sh.s.cx, 0, sh.s.cz])) < 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const a = P[i][j], b = P[i + 1][j], c = P[i + 1][j + 1], d = P[i][j + 1];
    if (flip) { m.idx(a, c, b); m.idx(a, d, c); } else { m.idx(a, b, c); m.idx(a, c, d); }
  }
}

/** Clear glazing left above the eave in each zone. */
function clearBand(sh: Shape, p: V3, z: Zone, L: number) {
  const u = p[0] / sh.s.A;
  if (sh.s.name === 'concert') return Math.max(L * 0.6, z.open > 0.6 ? 2.6 * smooth(0.9, 0.6, u) * smooth(0.1, 0.4, u) : 0);
  return Math.max(L * 0.6, z.open > 0.6 ? 1.4 + 0.6 * smooth(0.6, 1, u) : 0);
}

const pitch = (lod: number) => (lod === 0 ? 1.4 : 2.4);

type Net = ReturnType<Shape['draped']>;
const nets = new Map<string, Net>();
function netOf(sh: Shape, lod: number): Net {
  const key = sh.s.name + lod, L = pitch(lod);
  let n = nets.get(key);
  if (!n) nets.set(key, (n = sh.s.name === 'theatre' ? sh.draped(L, lod === 0 ? 100 : 80) : sh.net(L, false, 2, lod === 0 ? 80 : 60)));
  return n;
}

/** One visor in world space, kept so the higher tiers can dress the same cells. */
interface Visor { K: V3; a: V3; b: V3; T: V3; n: V3; cell: V3[]; rnd: number }
const visors = new Map<string, Visor[]>();

export function buildDome(m: Mesh, sh: Shape, hidden: (x: number, z: number) => boolean) {
  const lod = m.lod, diag = sh.s.name === 'theatre';
  const L = pitch(lod), sk = domeSkin(sh.s.name, L);

  if (espGeoOn) buildEspGeo(m, sh);
  else if (lod < 2) {
    const net = netOf(sh, lod), near = lod === 0;
    const kept: Visor[] = [];
    if (near) visors.set(sh.s.name, kept);
    const above = (p: V3) => p[1] - sh.base(p[0]);
    const nodes = new Map<V3, V3>();
    const nrm = (p: V3) => { let o = nodes.get(p); if (!o) nodes.set(p, (o = sh.n([p[0], Math.max(p[1], sh.base(p[0]) + 0.3), p[2]]))); return o; };
    const cells = net.cells.map((r, ci) => {
      const [i, j] = net.ij[ci];
      const full: Q = { q: r, uv: [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] };
      const c = centroid(r);
      const area = len(cross(sub(r[2], r[0]), sub(r[3], r[1]))) / 2;
      return { poly: r.some((p) => above(p) < -1e-4) ? clip(full, above) : full, full, c, n: sh.n(c), h: above(c), area, key: i * 31 + j + 5000 };
    }).filter((c) => c.poly.q.length >= 3);

    for (const side of diag ? [1] : [1, -1]) {
      const F = (p: V3): V3 => [p[0], p[1], p[2] * side];
      const W = (p: V3): V3 => sh.world(F(p)), D = (p: V3): V3 => sh.dir(F(p));
      for (const c of cells) {
        const z = zoneAt(sh, F(c.c), F(c.n)), nw = D(c.n), rnd = hash(c.key, 3 + side);
        const { q, uv } = c.poly;
        if (z.led) {
          // shallow crown pyramid; the LED sits at the apex
          m.use(sk.crown).phase(rnd);
          const T = W(add(c.c, c.n, 0.22 * L / 1.6)), w = q.map(W);
          const tuv = q.map((p): P2 => [dot(sub(p, c.c), norm(sub(c.full.q[1], c.full.q[0]))), dot(sub(p, c.c), norm(sub(c.full.q[3], c.full.q[0])))]);
          for (let i = 0; i < w.length; i++) { const k = (i + 1) % w.length; m.triUV([w[i], w[k], T], [tuv[i], tuv[k], [0, 0]], nw, [0.8, 0.8, 1], [1, 1, 1]); }
          continue;
        }
        // glazing
        const occ = 1 - 0.35 * (1 - z.open);
        m.use(sk.pane);
        const w = q.map(W), ids = w.map((p, i) => m.v(p, D(nrm(q[i])), occ, 1, uv[i]));
        let wn: V3 = [0, 0, 0];
        for (let i = 1; i < w.length - 1; i++) wn = add(wn, cross(sub(w[i + 1], w[0]), sub(w[i], w[0])));
        const flip = dot(wn, nw) > 0;
        for (let i = 1; i < ids.length - 1; i++) if (flip) m.idx(ids[0], ids[i + 1], ids[i]); else m.idx(ids[0], ids[i], ids[i + 1]);

        if (c.h < clearBand(sh, c.c, z, L)) continue;
        const whole = c.poly === c.full;
        if (near && whole && z.open > 0.12) {
          // raised glazing frame along two edges of each cell
          m.use(sk.frame, 0.9);
          m.rib(w[0], w[1], nw, 0.09, 0.06);
          m.rib(w[0], w[3], nw, 0.09, 0.06);
        }
        // hood frame
        const n = c.n;
        const want = F(opening(z, F(n)));
        const r = c.full.q;
        let k = 0, best = -9;
        for (let i = 0; i < 4; i++) { const s = dot(norm(sub(r[i], c.c)), want); if (s > best) { best = s; k = i; } }
        // no two hoods sit quite alike on their brackets
        const gap = (near ? 0.13 + 0.03 * hash(c.key, 41) : 0.1) * L, C0 = add(c.c, n, gap);
        const base = (i: number) => add(mix(c.c, r[(k + i) % 4], 0.98), n, gap);

        if (z.open <= 0.12) {
          if (near) {
            // closed plating: a shallow pyramid on a folded skirt, with a shadow gap between panels
            const lo = [0, 1, 2, 3].map((i) => W(add(mix(c.c, r[i], 0.99), n, gap * 0.5)));
            const hi = [0, 1, 2, 3].map((i) => W(add(mix(c.c, r[i], 0.9), n, gap + 0.07 * L)));
            const cw = W(C0), T = W(add(mix(C0, base(2), 0.18), n, (0.2 + 0.04 * rnd) * L));
            m.use(sk.hood, 1, 0.6);
            for (let i = 0; i < 4; i++) {
              const j = (i + 1) % 4;
              m.phase(hash(c.key, 9 + i));
              m.tri(hi[i], hi[j], T, nw, [0.92, 0.92, 1], [0.3, 0.3, 0.2]);
              m.quad(lo[i], lo[j], hi[j], hi[i], add(sub(mix(lo[i], lo[j], 0.5), cw), nw, 0.6), 0.6, 0.9, 0.5, 0.5);
            }
            continue;
          }
          // closed plating: two facets folded along one diagonal
          const ring = [0, 1, 2, 3].map((i) => W(add(mix(c.c, r[i], 0.97), n, gap + (i % 2 ? 0 : 0.22 * L))));
          m.use(sk.hood, 1, 0.6).phase(rnd);
          m.tri(ring[0], ring[1], ring[2], nw, [1, 0.8, 1], [0.3, 0.5, 0.3]);
          m.phase(hash(c.key, 9));
          m.tri(ring[0], ring[2], ring[3], nw, [1, 1, 0.8], [0.3, 0.3, 0.5]);
          continue;
        }
        if (z.open < 0.4) {
          // lifted cap: tallest toward its opening
          const lift = (0.2 + 1.4 * z.open) * L * 0.6;
          const apex = add(mix(C0, base(0), z.open > 0.12 ? 0.55 : 0.2), n, lift);
          const ring = [0, 1, 2, 3].map((i) => W(base(i))), T = W(apex);
          m.use(sk.hood, 1, 0.6).phase(rnd);
          for (let i = 0; i < 4; i++) {
            if (i === 0 && z.open > 0.12) continue;
            const g = 0.3 + 2 * z.open;
            m.tri(ring[i], ring[(i + 1) % 4], T, nw, [0.72, 0.72, 1], [g, g, g * 0.3]);
          }
          if (lod === 0 && z.open > 0.12) { m.use(sk.under, 0.6, 0.5).phase(rnd); m.tri(ring[0], ring[2], T, sub(W(base(0)), W(C0))); }
          continue;
        }
        // Open visor: two folded plates over a triangular footprint, mouth toward `want`.
        // Theatre visors stay on their cell's diagonal and shrink with it.
        const fwdC = norm(sub(base(0), base(2)));
        const l1 = len(sub(base(0), base(2))), l2 = len(sub(base(1), base(3)));
        // The Concert Hall follows the zone heading everywhere, so visors never flip where the lattice shears.
        // Visors on the Theatre's east flank, the only ones with a northward yaw, turn freely too.
        const fix = diag && !(z.yaw !== undefined && z.yaw < 90) ? 0.12 : 1;
        const fwd0 = norm(add(mul(fwdC, 1 - fix), want, fix));
        const fwd = near ? norm(add(fwd0, cross(n, fwd0), (hash(c.key, 43) - 0.5) * 0.06)) : fwd0;
        const sd = norm(cross(n, fwd));
        const o = clamp((z.open - 0.45) / 0.55);
        // half-diagonal of a square cell is ~0.7 L
        const sc = Math.sqrt(clamp(c.area, L * L * (diag ? 0.25 : 0.6), L * L * (diag ? 9 : 1.3)) / Math.SQRT2);
        const hd = diag ? Math.min(sc, 0.72 * L) : sc;
        const hw = diag ? Math.min(hd, l2 * 0.5) : hd, hl = diag ? Math.min(hd, l1 * 0.5) : hd;
        const half = hw * (1.0 - 0.45 * o), back = hl * (1.0 - 0.45 * o), front = hl * (0.3 - 0.1 * o);
        const K = add(C0, fwd, -back);
        const s1 = add(add(C0, fwd, front), sd, half), s2 = add(add(C0, fwd, front), sd, -half);
        const apex = add(add(C0, fwd, front + hl * (0.45 + 0.1 * o)), n, hd * (0.95 - 0.05 * o) * (near ? 0.95 + 0.1 * rnd : 1));
        const wK = W(K), w1 = W(s1), w2 = W(s2), T = W(apex), mid = W(mix(K, mix(s1, s2, 0.5), 0.5));
        const o1 = sub(mix(wK, w1, 0.5), mid), o2 = sub(mix(wK, w2, 0.5), mid);
        if (!near) {
          m.use(sk.hood).phase(rnd);
          m.tri(wK, w1, T, add(o1, nw, 0.5), [0.7, 0.85, 1], [1, 1, 0.5]);
          m.tri(wK, w2, T, add(o2, nw, 0.5), [0.7, 0.85, 1], [1, 1, 0.5]);
          m.use(sk.under, 0.8, 1).phase(rnd);
          m.tri(wK, w1, T, sub(mul(o1, -1), mul(nw, 0.5)), [0.5, 0.75, 0.75], [1.2, 0.8, 0.7]);
          m.tri(wK, w2, T, sub(mul(o2, -1), mul(nw, 0.5)), [0.55, 0.8, 0.8], [1.2, 0.8, 0.7]);
          continue;
        }
        kept.push({ K: wK, a: w1, b: w2, T, n: nw, cell: w, rnd });
        // Thick folded hood: a creased outer skin, a returned lip around the mouth and a deeper inner skin.
        const mouth = norm(D(fwd)), core = mix(mix(wK, mix(w1, w2, 0.5), 0.6), T, 0.3);
        const inset = (p: V3, t: number) => add(mix(p, core, t), mouth, -0.05);
        const iK = inset(wK, 0.1), iT = inset(T, 0.1);
        for (const [s, oo, j] of [[w1, o1, 0], [w2, o2, 1]] as [V3, V3, number][]) {
          const face = add(oo, nw, 0.5);
          const fn = norm(cross(sub(s, wK), sub(T, wK))), fo = dot(fn, face) < 0 ? mul(fn, -1) : fn;
          // crease a little behind the mouth edge
          const c1 = add(mix(s, wK, 0.16), fo, 0.05), c2 = add(mix(T, wK, 0.16), fo, 0.05);
          m.use(sk.hood).phase(j ? hash(c.key, 21) : rnd);
          m.tri(wK, c1, c2, fo, [0.55, 0.85, 1], [1, 1, 0.5]);
          m.quad(c1, s, T, c2, add(fo, mouth, 0.4), 0.9, 1, 1, 0.6);
          const iS = inset(s, 0.1);
          m.quad(s, iS, iT, T, mouth, 0.8, 0.9, 1.6, 1.2);
          m.use(sk.under, 0.8, 1).phase(rnd);
          m.tri(iK, iS, iT, mul(fo, -1), [0.45, 0.75, 0.75], [1.3, 0.8, 0.7]);
        }
      }
    }
  } else farSkin(m, sh, 48, 12);

  if (espGeoOn) buildGeoBase(m, sh, hidden); else buildBase(m, sh, hidden);
}

/** Eave ring, columns and foyer glazing. */
function buildBase(m: Mesh, sh: Shape, hidden: (x: number, z: number) => boolean) {
  const lod = m.lod, sk = domeSkin(sh.s.name, pitch(lod));
  const cols = columnsOf(sh);
  const n = [cols * 8, cols * 4, 32][lod];
  const rim = sh.rim(n).map((p) => sh.world(p));
  const plan: P2[] = rim.map((p) => [p[0], p[2]]);
  const N = normals2(plan, true, [sh.s.cx, sh.s.cz]);
  let per = 0;
  const U = [0];
  for (let i = 0; i < n; i++) U.push((per += Math.hypot(plan[(i + 1) % n][0] - plan[i][0], plan[(i + 1) % n][1] - plan[i][1])));
  const uk = (Math.round(per / 2.1) * 2.1) / per;

  // eave ring: light pools above each column head (even column-half indices)
  m.use(S.rim);
  const prof: P2[] = lod === 0 ? [[-4.4, -1.0], [0.2, -1.35], [0.9, -1.2], [1.25, -0.75], [1.3, -0.35], [1.15, -0.2], [-0.4, 0.1]] : [[-4, -1.1], [0.9, -1.1], [1.2, -0.15], [-0.3, 0.15]];
  const aos = lod === 0 ? [0.7, 0.85, 0.9, 1, 1, 1, 0.8] : [0.75, 0.9, 1, 0.85];
  const gls = lod === 0 ? [0.7, 1.2, 1.2, 0.7, 0.3, 0.15, 0.1] : [0.8, 1.1, 0.4, 0.1];
  const P = (i: number, k: number): V3 => [rim[i][0] + N[i][0] * prof[k][0], rim[i][1] + prof[k][1], rim[i][2] + N[i][1] * prof[k][0]];
  const g = (ii: number) => 0.35 + 0.9 * Math.pow(0.5 + 0.5 * Math.cos((ii / n) * cols * Math.PI * 2), 4);
  for (let k = 0; k < prof.length - 1; k++) {
    const dx = prof[k + 1][0] - prof[k][0], dy = prof[k + 1][1] - prof[k][1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const o: V3 = [N[i][0] * dy, -dx, N[i][1] * dy];
      const a = m.v(P(i, k), norm(o), aos[k], gls[k] * g(i), [U[i], 20 + k]), b = m.v(P(j, k), norm(o), aos[k], gls[k] * g(i + 1), [U[i + 1], 20 + k]);
      const c = m.v(P(j, k + 1), norm(o), aos[k + 1], gls[k + 1] * g(i + 1), [U[i + 1], 21 + k]), d = m.v(P(i, k + 1), norm(o), aos[k + 1], gls[k + 1] * g(i), [U[i], 21 + k]);
      if (dot(cross(sub(P(j, k), P(i, k)), sub(P(i, k + 1), P(i, k))), o) > 0) { m.idx(a, b, c); m.idx(a, c, d); } else { m.idx(a, c, b); m.idx(a, d, c); }
    }
  }
  if (lod < 2) { m.use(S.gutter, 0.5); m.sweep(rim, N, [[0.2, 0.05], [-0.6, 0.5]], true); }

  // recessed foyer curtain wall, tilted outward toward the top
  const recessB = RECESS_B, recessT = RECESS_T;
  const built = new Set<number>();
  if (lod === 0) {
    const F = foyerPlan(sh, hidden);
    buildFoyer(m, F);
    for (const r of F.runs) for (const i of r.slice(0, -1)) built.add(i % n);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, mid = mix(rim[i], rim[j], 0.5);
    const inner = hidden(mid[0], mid[2]);
    const y0 = inner ? TERRACE : SILL, t0 = rim[i][1] - 0.9, t1 = rim[j][1] - 0.9;
    if (t0 - y0 < 0.5 && t1 - y0 < 0.5) continue;
    const p0 = off(plan[i], N[i], -recessT), p1 = off(plan[j], N[j], -recessT);
    const b0 = off(plan[i], N[i], -recessB), b1 = off(plan[j], N[j], -recessB);
    const n0 = norm([N[i][0], -0.1, N[i][1]]), n1 = norm([N[j][0], -0.1, N[j][1]]);
    const u0 = U[i] * uk, u1 = U[i + 1] * uk, g = inner ? 0.6 : 1;
    if (!built.has(i)) {
      m.use(sk.foyer);
      m.quadUV([at(b0, y0), at(b1, y0), at(p1, t1), at(p0, t0)], [[u0, y0], [u1, y0], [u1, t1], [u0, t0]], n0, 0.85, 0.55, g, g, [n0, n1, n1, n0]);
    }
    if (!inner) {
      // low stone sill and paved apron between the column pedestals
      m.use(S.plinth, 1, 0.05);
      const o0 = off(plan[i], N[i], -1.0), o1 = off(plan[j], N[j], -1.0);
      m.wall(o0, o1, -3, SILL, N[i], 0.5, 0.95);
      m.quad(at(o0, SILL), at(o1, SILL), at(b1, SILL), at(b0, SILL), [0, 1, 0], 0.9, 0.7, 0.1, 0.5);
    }
  }

  // Y columns, each with its own uplight at the foot and one at the fork
  if (lod < 2) {
    const R = sh.rim(cols * 2).map((p) => sh.world(p));
    const RN = normals2(R.map((p) => [p[0], p[2]] as P2), true, [sh.s.cx, sh.s.cz]);
    const top = (i: number): V3 => { const k = i % R.length; return [R[k][0] + RN[k][0] * 0.1, R[k][1] - 1.0, R[k][2] + RN[k][1] * 0.1]; };
    for (let c = 0; c < cols; c++) {
      const i = c * 2 + 1, p = R[i], nn = RN[i];
      if (hidden(p[0], p[2])) continue;
      const k = 0.8 + 0.3 * hash(c, cols);
      const foot: V3 = [p[0] - nn[0] * 1.3, 0, p[2] - nn[1] * 1.3];
      const split = p[1] - 1 - Math.min(7.5, (p[1] - 1) * 0.55);
      const fork: V3 = [foot[0] + nn[0] * 0.3, split, foot[2] + nn[1] * 0.3];
      const plinthTop = Math.min(split - 0.6, 3.4 + (p[1] - 11) * 0.45);
      const side: V3 = [nn[0], 0, nn[1]], along: V3 = [-nn[1], 0, nn[0]];
      // rectangular arms meeting in a square knuckle
      m.use(S.col);
      for (const e of [i - 1, i + 1]) {
        const T = top(e), l = len(sub(T, fork)), parts = lod === 0 ? 4 : 1;
        const g = (t: number) => 0.08 + k * 1.0 * Math.exp((-t * l) / 3);
        for (let j = 0; j < parts; j++) {
          const t0 = j / parts, t1 = (j + 1) / parts, w = 0.95 - 0.2 * t0;
          m.beam(mix(fork, T, t0), mix(fork, T, t1), 1.0, w, { side, ao: [1 - 0.2 * t0, 1 - 0.2 * t1], glow: [g(t0), g(t1)] });
        }
      }
      m.beam([foot[0], plinthTop, foot[2]], add(fork, [0, 0.5, 0]), 1.05, 1.1, { side, ao: [0.9, 1], glow: [k, 0.6 * k] });
      // tall stone pedestal with chamfered shoulders
      const Q = (a: number, d: number, y: number) => add(add([foot[0], y, foot[2]], along, a), side, d);
      const sh0 = plinthTop - 0.7, hw = 1.05, hd = 0.95;
      const ringAt = (w: number, d: number, y: number) => [Q(-w, -d, y), Q(w, -d, y), Q(w, d, y), Q(-w, d, y)];
      const r0 = ringAt(hw, hd, -3), r1 = ringAt(hw, hd, 0.5), r2 = ringAt(hw, hd, sh0), r3 = ringAt(0.6, hd, plinthTop);
      m.use(S.plinth);
      for (let j = 0; j < 4; j++) {
        const jj = (j + 1) % 4, o = sub(mix(r1[j], r1[jj], 0.5), [foot[0], 0.5, foot[2]]);
        m.quad(r0[j], r0[jj], r1[jj], r1[j], o, 0.6, 0.8, 0.6 * k, 0.6 * k);
        m.quad(r1[j], r1[jj], r2[jj], r2[j], o, 0.8, 1, 0.6 * k, 0.15);
        m.quad(r2[j], r2[jj], r3[jj], r3[j], add(o, [0, 0.8, 0]), 1, 1, 0.15, 0.4 * k);
      }
      m.quad(r3[0], r3[1], r3[2], r3[3], [0, 1, 0]);
      if (lod === 0) {
        // uplight on a bracket across the face of the pedestal
        const y = sh0 - 0.9;
        m.use(S.gutter); m.beam(Q(-0.6, hd + 0.15, y), Q(0.6, hd + 0.15, y), 0.3, 0.18);
        m.use(S.lamp); m.quad(Q(-0.5, hd + 0.05, y + 0.1), Q(0.5, hd + 0.05, y + 0.1), Q(0.5, hd + 0.28, y + 0.1), Q(-0.5, hd + 0.28, y + 0.1), [0, 1, 0]);
        m.use(S.plinth); m.quad(Q(-hw, hd + 0.02, y + 0.1), Q(hw, hd + 0.02, y + 0.1), Q(hw, hd + 0.02, sh0), Q(-hw, hd + 0.02, sh0), side, 1, 1, 1.4 * k, 0.3);
      }
    }
  }
}

/** Extra shell structure for high (1: diagonal frame members and standoffs) and ultra (2: nodes and stiffeners). */
export function domeDetail(m: Mesh, sh: Shape, level: number) {
  if (espGeoOn) { espGeoDetail(m, sh, level); return; }
  if (!visors.has(sh.s.name)) return;
  const sk = domeSkin(sh.s.name, pitch(0));
  const rim = sh.rim(columnsOf(sh) * 8).map((p) => sh.world(p)), N = normals2(rim.map((p): P2 => [p[0], p[2]]), true, [sh.s.cx, sh.s.cz]);
  const E = (i: number, d: number, y: number): V3 => { const k = i % rim.length; return [rim[k][0] + N[k][0] * d, rim[k][1] + y, rim[k][2] + N[k][1] * d]; };
  for (let i = 0; i < rim.length; i++) {
    const o: V3 = [N[i][0], 0, N[i][1]];
    if (level === 1) {
      // downlight in the eave soffit
      if (i % 4 === 1) { m.use(X.lens, 1, 0.5); const c = E(i, -1.2, -1.26); m.beam(c, add(c, [0, -0.04, 0]), 0.3, 0.3, { sides: 6, cap: true }); }
    } else if (i % 4 === 0) {
      // faint construction joints across the eave ring
      m.use(S.rim, 0.75, 0.1); m.rib(E(i, 1.29, -0.72), E(i, 1.29, -0.35), o, 0.04, 0.02);
    }
  }
  for (const v of visors.get(sh.s.name)!) {
    if (v.cell.length !== 4) continue;
    const mouth = norm(sub(mix(v.a, v.b, 0.5), v.K));
    if (level === 1) {
      m.use(sk.frame, 0.85);
      m.rib(v.cell[0], v.cell[2], v.n, 0.1, 0.07);
      for (const p of [v.a, v.b]) m.rib(add(p, v.n, -0.25), p, mouth, 0.08, 0.06);
    } else {
      m.use(sk.frame, 0.9);
      const c = v.cell[0];
      const s = norm(cross(v.n, mouth)), t = cross(v.n, s), tip = add(c, v.n, 0.16);
      const q = [add(c, s, 0.16), add(c, t, 0.16), add(c, s, -0.16), add(c, t, -0.16)];
      for (let i = 0; i < 4; i++) m.tri(q[i], q[(i + 1) % 4], tip, v.n);
      // stiffening fold inside the mouth
      m.use(sk.under, 0.6, 0.9).phase(v.rnd);
      const core = mix(mix(v.K, mix(v.a, v.b, 0.5), 0.6), v.T, 0.3);
      const A = mix(v.a, core, 0.16), B = mix(v.b, core, 0.16);
      m.quad(A, B, add(B, v.n, 0.07), add(A, v.n, 0.07), mouth);
    }
  }
}
