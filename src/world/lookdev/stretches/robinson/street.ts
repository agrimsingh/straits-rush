import type { CrowdPath, CrowdSpot } from '../../../crowds/api';
import { G, M, S, Xf, mixHex, scaleHex, type V } from '../../stretch/dress/geo';
import type { Site } from '../../stretch/dress/site';
import { sweep } from '../../stretch/dress/trackside';
import { LAMPS, ROAD_END, S0, S1, WALKS } from './plan';

export interface Probe {
  /** Free metres outside the barrier line. */
  free(s: number, side: number): number;
  /** A frontage on the building at (s, side): frame on its outer face, +z toward the road, and its width. */
  front(s: number, side: number): { f: Xf; w: number } | null;
  /** Standing room outside the barrier line, arcades included. */
  room(s: number, side: number): number;
  /** First and last s of the wall ride, its height, and the ramp feeding it. */
  wall: { s0: number; s1: number; h: number } | null;
  /** Pen for the wall ride and its ramp when another layer may replace them. */
  stunt?: G;
  /** True when southbridge-bake supplies the shelter and furniture on Robinson Road. */
  baked?: boolean;
  /** How the barrier meets that furniture. */
  edge?: (s: number, side: number) => 'open' | 'bare' | null;
  /** Pen for the barriers and chevron boards when another layer replaces some of them. */
  event?: (s: number, g: G, base: (s: number, side: number) => number) => G;
  ramp: { s0: number; s1: number; d: number; hw: number; bl: number; br: number; at(u: number, x: number): number } | null;
}

export const KERB = 0.2;
const LED = 0xfff3e6, WARM = 0xffdcb0;

export interface Dressed { heads: V[]; trunks: V[]; paths: CrowdPath[]; lines: { species: string; pts: V[] }[]; fans: CrowdSpot[] }

/** Quad between four world points, wound to face `up` or the given side. */
function face(g: G, a: V, b: V, c: V, d: V, toward: V, ao0 = 1, ao1 = 1, uv?: number[]) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const n = (uy * vz - uz * vy) * toward[0] + (uz * vx - ux * vz) * toward[1] + (ux * vy - uy * vx) * toward[2];
  if (n >= 0) g.quadW(a, b, c, d, ao0, ao1, uv);
  else g.quadW(b, a, d, c, ao0, ao1, uv && [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]);
}
const UP: V = [0, 1, 0];

export function buildStreet(site: Site, P: Probe): Dressed {
  const R = site.route, out: Dressed = { heads: [], trunks: [], paths: [], lines: [], fans: [] };
  site.seed(1740);
  const r = site.rng;
  const pen = (s: number, layer: Parameters<Site['g']>[0], f?: Xf) => { site.at(s); const g = site.g(layer); if (f) g.f = f; return g; };
  const inward = (s: number, side: number): V => { const a = R.out(s, side, 0), b = R.out(s, side, -1); return [b[0] - a[0], 0, b[2] - a[2]]; };
  /** Frame facing drivers coming up the route. */
  const toDriver = (s: number, side: number, e: number, h = KERB) => { const p = R.out(s, side, e, h), q = R.out(s - 1, side, e, h); return Xf.facing(p, q[0] - p[0], q[2] - p[2]); };
  const depth = (s: number, side: number) => Math.max(0.5, Math.min(12, P.free(s, side) + 0.4));
  const vergeAt = (s: number, side: number) => { const w = WALKS.find((w) => w[2] === side && s >= w[0] && s < w[1]); return w ? Math.min(w[3], Math.max(0, depth(s, side) - 2.2)) : -1; };
  const nearLamp = (s: number, side: number, d = 2.5) => LAMPS.some(([l, sd]) => sd === side && Math.abs(l - s) < d);

  // ---- Kerbs, verges and footways.
  for (const [s0, s1, side, verge] of WALKS) {
    for (let s = s0; s < s1 - 0.01; s += 1) {
      const e = Math.min(s1, s + 1), g = pen(s, 'barrier');
      const white = Math.round(s) % 2 === 0;
      g.m(M.paint, scaleHex(white ? 0xb4b2ab : 0x303032, r.r(0.88, 1.02)));
      sweep(site, g, s, e, side, [[0, -0.15], [0, KERB - 0.03], [0.03, KERB], [0.2, KERB]], 1, [0.55, 0.95, 1, 1]);
    }
    const step = site.hi ? 1.5 : 2.5, n = Math.ceil((s1 - s0) / step);
    const at = (s: number, o: number, h = KERB - 0.01) => R.out(s, side, o, h);
    const V0 = (s: number) => 0.2 + Math.min(verge, Math.max(0, depth(s, side) - 2.2));
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, g = pen(a, 'ground');
      const va = V0(a), vb = V0(b), da = Math.max(va, depth(a, side)), db = Math.max(vb, depth(b, side));
      if (verge > 0) {
        g.m(M.soil, 0x4a4030);
        face(g, at(a, 0.2, KERB - 0.03), at(b, 0.2, KERB - 0.03), at(b, vb, KERB - 0.03), at(a, va, KERB - 0.03), UP, 0.9, 0.8, [a, 0, b, 0, b, vb, a, va]);
        g.m(M.concrete, 0x77756f);
        face(g, at(a, va, KERB - 0.05), at(b, vb, KERB - 0.05), at(b, vb), at(a, va), inward(a, side));
      }
      const k = Math.max(1, Math.ceil(Math.max(da - va, db - vb) / 2.5));
      g.m(S.slabs, side > 0 && a > 1905 ? 0x8a8882 : 0x7c7b78, 0, 3.6);
      for (let j = 0; j < k; j++) {
        const oa0 = va + ((da - va) * j) / k, oa1 = va + ((da - va) * (j + 1)) / k, ob0 = vb + ((db - vb) * j) / k, ob1 = vb + ((db - vb) * (j + 1)) / k;
        face(g, at(a, oa0), at(b, ob0), at(b, ob1), at(a, oa1), UP, 1, j === k - 1 ? 0.7 : 1, [a, oa0, b, ob0, b, ob1, a, oa1]);
      }
    }
    // Close the ends.
    for (const [s, dir] of [[s0, -1], [s1, 1]] as const) {
      if (WALKS.some((w) => w[2] === side && (dir < 0 ? w[1] === s : w[0] === s))) continue;
      const g = pen(s, 'ground'), p = at(s, 0), q = at(s + dir, 0);
      g.m(M.concrete, 0x6e6c68);
      face(g, at(s, 0, -0.2), at(s, depth(s, side), -0.2), at(s, depth(s, side)), at(s, 0), [q[0] - p[0], 0, q[2] - p[2]]);
    }
    // People walking the footway.
    const pts: { x: number; y: number; z: number }[] = [];
    for (let s = s0 + 2; s <= s1 - 2; s += 4) {
      const v = 0.2 + vergeAt(s, side), d = depth(s, side);
      if (d - v < 4) break;
      const p = at(s, d - 1.3); pts.push({ x: p[0], y: p[1], z: p[2] });
    }
    if (pts.length > 4) out.paths.push({ points: pts, width: 0.8, both: true });
  }

  // ---- Event barriers: galvanised crowd barriers on the straights, concrete blocks with banners through the bends.
  const CORNERS: [number, number][] = [[S0, 1772], [1818, 1852], [2008, S1]];
  const corner = (s: number) => CORNERS.some(([a, b]) => s >= a && s < b);
  const base = (s: number, side: number) => (vergeAt(s, side) >= 0 ? KERB : 0);
  const event = (s: number, g: G) => (P.event ? P.event(s, g, base) : g);
  let bi = 0;
  const barrier = (s0: number, s1: number, side: number) => {
    const n = Math.max(1, Math.round((s1 - s0) / 3)), L = (s1 - s0) / n;
    for (let i = 0; i < n; i++, bi++) {
      const a = s0 + i * L, b = a + L, m = a + L / 2, h0 = base(m, side), g = event(a, pen(a, 'barrier'));
      const A = (h: number, o = 0.35) => R.out(a, side, o, h0 + h), B = (h: number, o = 0.35) => R.out(b, side, o, h0 + h);
      const inn = inward(m, side), board = Math.floor(bi / 2) % 4, meet = P.edge?.(m, side);
      if (meet === 'open') continue;
      // Boards read left to right from the road.
      const banner = (y0: number, y1: number, o: number) => {
        g.img(site.img('race', board), 0.06, S.atlas, 0xb4b4b4);
        if (side > 0) g.quadW(A(y0, o), B(y0, o), B(y1, o), A(y1, o)); else g.quadW(B(y0, o), A(y0, o), A(y1, o), B(y1, o));
      };
      if (corner(m)) {
        g.m(M.concrete, 0x9a9892);
        sweep(site, g, a + 0.02, b - 0.02, side, [[0.05, h0 - 0.2], [0.05, h0 + 0.95], [0.1, h0 + 1.0], [0.55, h0 + 1.0], [0.6, h0 + 0.95], [0.6, h0 - 0.2]], 3, [0.6, 1, 1, 1, 1, 0.6]);
        banner(0.2, 0.9, 0.04);
        g.m(M.paint, i % 2 ? 0xb3261e : 0xd8d6d0);
        sweep(site, g, a + 0.02, b - 0.02, side, [[0.09, h0 + 1.005], [0.56, h0 + 1.005]], 3);
      } else {
        g.metal(0xa8acae, 0.45);
        g.barW(A(0), A(1.05), 0.05);
        g.barW(A(1.03), B(1.03), 0.05); g.barW(A(0.2), B(0.2), 0.04);
        g.barW(A(0.03, 0.1), A(0.03, 0.7), 0.05);
        if (Math.floor(bi / 3) % 2 === 1 && !meet) {
          banner(0.25, 0.98, 0.32);
          g.m(S.cloth, 0x3a3c40); face(g, A(0.25, 0.36), B(0.25, 0.36), B(0.98, 0.36), A(0.98, 0.36), [-inn[0], 0, -inn[2]]);
        } else {
          const k = site.hi ? 14 : 7;
          g.flat(0x9a9ea0, 0.5);
          for (let j = 1; j < k; j++) {
            const q = a + (L * j) / k, w = 0.014;
            const p0 = R.out(q - w, side, 0.35, h0 + 0.2), p1 = R.out(q + w, side, 0.35, h0 + 0.2), p2 = R.out(q + w, side, 0.35, h0 + 1.03), p3 = R.out(q - w, side, 0.35, h0 + 1.03);
            face(g, p0, p1, p2, p3, inn); face(g, p0, p1, p2, p3, [-inn[0], 0, -inn[2]]);
          }
        }
      }
      if (i % 2 === 0) { g.glow(0xffa030, 3); g.barW(A(1.02, 0.3), A(1.12, 0.3), 0.09); }
    }
  };
  barrier(S0, S1, 1);
  if (P.wall) { barrier(S0, P.wall.s0, -1); barrier(P.wall.s1, S1, -1); } else barrier(S0, S1, -1);

  // ---- Lamp columns.
  for (const [s, side] of LAMPS) {
    const e = Math.min(1.0, Math.max(0.8, depth(s, side) - 0.6)), f = R.face(s, side, e, vergeAt(s, side) >= 0 ? KERB : 0);
    const g = pen(s, 'overhead', f), H = 10;
    g.metal(0x9a9da0, 0.5).cyl(0, -0.2, 0, 0.13, H + 0.2, 10, 0.07);
    g.cyl(0, 0, 0, 0.17, 0.5, 10);
    g.tube([[0, H - 0.6, 0], [0, H - 0.1, 0.5], [0, H + 0.1, 1.4], [0, H + 0.15, 2.6]], 0.05, 6);
    g.flat(0x8c9094, 0.5).box(0, H + 0.1, 3.0, 0.36, 0.12, 1.0, 0);
    g.glow(LED, 22).bx(-0.2, H - 0.04, 2.5, 0.2, H + 0.1, 3.5, 4);
    for (const y of [1.0, 1.9]) g.in(f.at(0, 0, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2), () => g.img(site.img('band', 0), 0.08).panel(-0.13, y, 0.13, y + 0.35, 0.13));
    // Event banner hung from the column.
    g.in(f.at(0, 0, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2), () => {
      const k = side > 0 ? 1 : -1, x0 = Math.min(k * 0.2, k * 1.1), x1 = Math.max(k * 0.2, k * 1.1);
      g.metal(0x8a8c8e, 0.5); g.bar([0, 7.05, 0], [k * 1.15, 7.05, 0], 0.04); g.bar([0, 4.35, 0], [k * 1.15, 4.35, 0], 0.04);
      g.img(site.img('flag', Math.round(s)), 0.12, S.atlas, 0xd0d0d0).panel(x0, 4.4, x1, 7.0, 0.01); g.back(x0, 4.4, x1, 7.0, -0.01);
    });
    out.heads.push(f.p(0, H, 3));
    // The pool under the head, and the spill it throws on the footway.
    site.lamp(f.p(0, 6.5, 5.5), LED, 120, 19);
    site.lamp(f.p(0, 4, 0.5), LED, 14, 10);
  }

  // ---- Planting along the left verge.
  const bed = (s0: number, s1: number, side: number, species: string) => {
    const pts: V[] = [];
    for (let s = s0; s <= s1 + 0.01; s += 3) pts.push(R.out(s, side, 0.2 + Math.max(0.4, vergeAt(Math.min(s, s1 - 0.1), side) / 2), KERB - 0.04));
    if (pts.length > 1 && vergeAt(s0 + 1, side) > 0.5) out.lines.push({ species, pts });
  };
  const tree = (s: number, side: number, species: string, h: number, crown: number, e?: number) => {
    const o = e ?? (vergeAt(s, side) > 0.5 ? 0.2 + vergeAt(s, side) * 0.7 : Math.max(1.0, depth(s, side) - 0.9)), p = R.out(s, side, o, KERB - 0.05);
    site.plants.push({ species, position: p, height: h, crown }); out.trunks.push(p);
    site.blob(R.face(s, side, o, KERB), 0, 0, 0.8, 0.8, 0.4);
  };
  bed(1769, 1788, 1, 'hedge-low');
  for (const s of [1772, 1780, 1787]) tree(s, 1, 'alexandra-palm', r.r(10, 12), 4.5);

  bed(1847, 1906, 1, 'bed-layered');

  bed(1985, 2013, 1, 'hedge-low');
  for (let s = 1852, i = 0; s < 1905; s += 8.5, i++) {
    const q = nearLamp(s, 1) ? s + 3 : s;
    if (i % 3 === 1) tree(q, 1, 'young-street-tree', r.r(6.5, 8), 4); else tree(q, 1, i % 2 ? 'royal-palm' : 'alexandra-palm', r.r(12, 15), 5.5);
  }
  for (let s = 1915, i = 0; s < 1961; s += 9, i++) {
    if (nearLamp(s, 1, 2) || (s > 1938 && s < 1942)) continue;
    if (i % 3 === 0) tree(s, 1, 'alexandra-palm', r.r(12, 14), 5); else tree(s, 1, 'young-street-tree', r.r(6, 7.5), 3.4);
  }
  for (const s of [1988, 1997, 2009]) tree(s, 1, 'young-street-tree', r.r(7, 9), 4.5);

  // ---- Street furniture.
  const hydrant = (s: number, side: number, e: number) => {
    const g = pen(s, 'props', R.face(s, side, e, KERB));
    g.gloss(0xb02018).lathe(0, 0, 0, [[0.14, 0], [0.1, 0.08], [0.1, 0.62], [0.13, 0.64], [0.1, 0.72], [0.03, 0.8]], 10);
    g.rod([-0.2, 0.55, 0], [0.2, 0.55, 0], 0.05, 6); g.rod([0, 0.5, 0], [0, 0.5, 0.2], 0.06, 6);
  };
  const roundBin = (s: number, side: number, e: number, hex: number) => {
    const f = R.face(s, side, e, KERB), g = pen(s, 'props', f);
    g.gloss(hex).lathe(0, 0, 0, [[0.24, 0], [0.28, 0.7], [0.28, 0.72]], 12, { ao: (t) => 0.6 + 0.4 * t });
    g.flat(0x151515, 0.8).cyl(0, 0.7, 0, 0.22, 0.18, 10, 0.22, false);
    g.gloss(hex).lathe(0, 0.86, 0, [[0.29, 0], [0.27, 0.06], [0.1, 0.12], [0, 0.12]], 12);
    site.blob(f, 0, 0, 0.6, 0.6);
  };
  const sign = (s: number, side: number, e: number, img: string, w: number, h: number, y: number, i = 0, em = 0.12) => {
    const g = pen(s, 'props', toDriver(s, side, e));
    g.metal(0x8e9294, 0.5).cyl(0, 0, -0.05, 0.04, y + h, 6);
    g.flat(0x77797a).bx(-w / 2, y, -0.03, w / 2, y + h, 0);
    g.board(site.img(img, i), em, 0xd8d8d8).panel(-w / 2, y, w / 2, y + h, 0.005);
  };
  if (!P.baked) {
    hydrant(1868, 1, 1.2);
    sign(1890, 1, 1.0, 'buslane', 0.75, 1.9, 2.6);
    sign(2001, 1, 1.0, 'buslane', 0.6, 1.5, 2.6);
    sign(1981, 1, 0.9, 'stop', 0.6, 1.5, 1.6, 0, 0.3);
    sign(1990, 1, 1.0, 'dist', 0.7, 0.85, 1.5, 1, 0.2);
    roundBin(1940.2, 1, 2.0, 0x1f4f9a); roundBin(1940.9, 1, 2.05, 0x1f7a6a);
    roundBin(1899, -1, 2.0, 0x2a7a4a); roundBin(1983, 1, 1.2, 0x1f7a6a);
  }
  sign(1850, 1, 1.0, 'street', 1.5, 0.32, 2.8, 0);
  sign(1776, 1, 1.0, 'street', 1.5, 0.32, 2.8, 1);

  // Chevron boards on the outside of each bend.
  const chev = (s: number, side: number, left: boolean) => {
    const p = R.out(s, side, 1.1), c = R.p(s - 30, 0), g = event(s, pen(s, 'overhead', Xf.facing(p, c[0] - p[0], c[2] - p[2])));
    g.metal(0x8e9294, 0.5); for (const x of [-1.1, 1.1]) g.cyl(x, 0, -0.06, 0.05, 2.6, 6);
    g.flat(0x55585a).bx(-1.55, 1.7, -0.04, 1.55, 2.7, 0);
    g.board(site.img(left ? 'chevL' : 'chevR', 0), 0.45, 0xe0e0e0).panel(-1.5, 1.73, 1.5, 2.67, 0.005);
    for (const x of [-1.3, 1.3]) g.glow(0xffa020, 6).box(x, 2.7, -0.02, 0.16, 0.16, 0.12, 8);
  };
  for (const s of [1756, 1765, 1774]) chev(s, 1, false);
  for (const s of [1828, 1837, 1846]) chev(s, -1, true);
  for (const s of [2022, 2034]) chev(s, 1, false);

  // Truss gantry over Robinson Road.
  {
    const s = 1926, f = R.across(s), g = pen(s, 'overhead', f), X = R.hw(s) + 0.9, H = 7.2;
    g.metal(0xa0a4a8, 0.45);
    for (const sx of [-1, 1]) {
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.bar([sx * X + i * 0.2, 0, j * 0.2], [sx * X + i * 0.2, H + 1.4, j * 0.2], 0.05);
      for (let y = 0.5; y < H; y += 0.8) g.bar([sx * X - 0.2, y, 0.2], [sx * X + 0.2, y + 0.8, 0.2], 0.03);
    }
    for (const y of [H, H + 1.4]) for (const z of [-0.2, 0.2]) g.bar([-X, y, z], [X, y, z], 0.05);
    for (let x = -X; x < X - 0.5; x += 0.9) g.bar([x, H, -0.2], [x + 0.9, H + 1.4, -0.2], 0.03);
    g.flat(0x1a1c20).bx(-6, H - 0.05, 0.22, 6, H + 1.45, 0.28);
    g.board(site.img('gantry', 0), 0.5, 0xd8d8d8).panel(-6, H - 0.05, 6, H + 1.45, 0.29);
    g.glow(LED, 8).bx(-5, H - 0.15, -0.1, 5, H - 0.05, 0.1, 4);
    site.lamp(f.p(0, 5.5, 1), LED, 45, 14);
  }

  // ---- Bus shelter 03071.
  {
    const s = 1969, D = 2.0, f = R.face(s, 1, 2.4 + D, KERB), g = P.baked ? new G() : pen(s, 'overhead', f), W = 6, H = 2.9;
    g.metal(0x9a9ea2, 0.45);
    for (let x = -W; x <= W; x += 4) { g.box(x, 0, 0, 0.12, H, 0.12); g.bar([x, H - 0.1, -0.2], [x, H + 0.1, D + 0.3], 0.08, 0.12); }
    g.m(M.aluminium, 0xb4b8ba).bx(-W - 0.5, H + 0.05, -0.4, W + 0.5, H + 0.2, D + 0.4);
    g.flat(0x6a6e72, 0.6).under(-W - 0.4, -0.3, W + 0.4, D + 0.3, H + 0.04);
    g.glow(0xf4f6ff, 6).bx(-W + 0.5, H - 0.02, D * 0.5, W - 0.5, H + 0.04, D * 0.5 + 0.12, 4);
    g.metal(0xa8acae, 0.35);
    for (const x of [-4, 0, 4]) { g.box(x, 0.42, 0.45, 3, 0.05, 0.42, 0); for (const k of [-1.2, 1.2]) g.box(x + k, 0, 0.45, 0.05, 0.42, 0.3); }
    g.flat(0x3a3e42).bx(-5.6, 0.9, -0.06, -4.4, 2.5, 0.02);
    g.img(site.img('info', 0), 0.9, S.screen).panel(-5.55, 0.95, -4.45, 2.45, 0.03);
    g.f = f;
    if (!P.baked) for (const x of [-3.5, 0, 3.5]) site.lamp(f.p(x, 2.4, D * 0.7), 0xf0f4ff, 9, 8);
    if (!P.baked) site.blob(f, 0, D / 2, 2 * W, D, 0.3);
    for (const x of [-4.6, -3.4, 0.5, 3.6]) site.person(f, x, 0.45, r.r(-0.2, 0.2), r.pick(['sitphone', 'sit', 'sitphone']), { seat: 0.47, style: 'commuter' });
    for (const x of [-1.8, 1.9, 5.4, 7]) site.person(f, x, D * 0.8, r.r(-0.8, 0.8), r.pick(['wait', 'phone', 'wait']), { style: r.pick(['commuter', 'office']) });
  }

  // ---- The wall ride dressed as the hoarding and sheeting in front of Robinson Point.
  if (P.wall) {
    const { s0, s1, h } = P.wall, side = -1, n = Math.round((s1 - s0) / 2.4), L = (s1 - s0) / n;
    const Q = (s: number, y: number, o = -0.02) => R.out(s, side, o, y);
    const panel = (g: G, a: number, b: number, y0: number, y1: number, o = -0.02) => face(g, Q(a, y0, o), Q(b, y0, o), Q(b, y1, o), Q(a, y1, o), inward(a, side));
    for (let i = 0; i < n; i++) {
      const a = s0 + i * L, b = a + L, g = P.stunt ?? pen(a, 'facade');
      g.m(M.paint, i % 2 ? 0xc9c7c0 : 0x2a2a2c); panel(g, a, b, -0.1, 0.22, -0.04);
      g.img(site.img('hoard', i % 7 === 3 ? 1 : 0)); panel(g, a, b, 0.2, 2.5);
      g.m(M.paint, 0x8e9294); panel(g, a, b, 2.5, 2.62, -0.05);
      g.img(site.img('sheet', i % 2), 0, S.atlas, 0xb0b0b0); panel(g, a, b, 2.6, h);
      // Painted chevrons keep the rideable face legible.
      if (i % 2 === 1) {
        g.m(M.paint, 0xc8b8f0, 0.35);
        const m = a + L / 2;
        for (const k of [1, -1]) face(g, Q(m - 0.7, 4.6 + k * 0.8, -0.05), Q(m - 0.3, 4.6 + k * 0.8, -0.05), Q(m + 0.7, 4.6, -0.05), Q(m + 0.3, 4.6, -0.05), inward(a, side));
      }
      g.m(M['steel-dark'], 0x3a3c3e);
      sweep(site, g, a, b, side, [[-0.06, h - 0.12], [-0.06, h + 0.08], [0.6, h + 0.08], [0.6, 0]], 3);
      g.glow(0xc8b8f0, 1.5); panel(g, a, b, h - 0.24, h - 0.16, -0.06);
      if (i % 4 === 2) {
        g.glow(LED, 8); g.barW(Q(a, h - 0.5, -0.3), Q(a + 0.6, h - 0.5, -0.3), 0.12);
        site.lamp(Q(a, h - 1.5, -2.5), LED, 12, 12);
      }
    }
    const g = P.stunt ?? pen(s0, 'facade'), p = Q(s0, 0), q = Q(s0 - 1, 0);
    for (const [s, k] of [[s0, 1], [s1, -1]] as const) {
      const n: V = [(q[0] - p[0]) * k, 0, (q[2] - p[2]) * k], D = Math.max(1, P.free(s + k * 2, side) + 0.3);
      g.img(site.img('hoard', 0), 0, S.atlas, 0x909090); face(g, Q(s, 0, 0.6), Q(s, 0, D), Q(s, 2.5, D), Q(s, 2.5, 0.6), n);
      g.img(site.img('sheet', 0), 0, S.atlas, 0x808080); face(g, Q(s, 2.5, 0.6), Q(s, 2.5, D), Q(s, h, D), Q(s, h, 0.6), n);
      g.m(M['steel-dark'], 0x3a3c3e); face(g, Q(s, 0, -0.06), Q(s, 0, 0.6), Q(s, h + 0.08, 0.6), Q(s, h + 0.08, -0.06), n);
    }
  }
  if (P.ramp) {
    const m = P.ramp, g = P.stunt ?? pen(m.s0, 'barrier'), N = 8;
    const xs = [-m.hw - m.br, -m.hw - m.br / 2, -m.hw, 0, m.hw, m.hw + m.bl / 2, m.hw + m.bl];
    const pt = (u: number, x: number, lift = 0.04) => R.p(m.s0 + (m.s1 - m.s0) * u, m.d + x, m.at(u, x) + lift);
    g.m(S.asphalt, 0x5c5c5c);
    for (let i = 0; i < N; i++) for (let j = 0; j < xs.length - 1; j++) face(g, pt(i / N, xs[j]), pt(i / N, xs[j + 1]), pt((i + 1) / N, xs[j + 1]), pt((i + 1) / N, xs[j]), UP);
    const a = pt(1, 0), b = pt(0, 0), fwd: V = [a[0] - b[0], 0, a[2] - b[2]];
    g.m(M.concrete, 0x555555);
    for (let j = 0; j < xs.length - 1; j++) face(g, R.p(m.s1, m.d + xs[j], 0), R.p(m.s1, m.d + xs[j + 1], 0), pt(1, xs[j + 1]), pt(1, xs[j]), fwd);
    g.m(M.paint, 0xc8b8f0, 0.35);
    for (const k of [0.2, 0.45, 0.7]) for (const sg of [-1, 1]) {
      const x = sg * m.hw * 0.7;
      face(g, pt(k, x, 0.06), pt(k + 0.05, x, 0.06), pt(k + 0.2, 0, 0.06), pt(k + 0.15, 0, 0.06), UP);
    }
    g.glow(0xc8b8f0, 1.0);
    for (const sg of [-1, 1]) for (let i = 0; i < N; i++) face(g, pt(i / N, sg * (m.hw - 0.12), 0.06), pt(i / N, sg * m.hw, 0.06), pt((i + 1) / N, sg * m.hw, 0.06), pt((i + 1) / N, sg * (m.hw - 0.12), 0.06), UP);
  }

  // Lettering on the frontages that carry it in the photos.
  for (const [s, i] of [[1879, 0], [1945, 1]] as const) {
    const fr = P.front(s, 1); if (!fr) continue;
    const g = pen(s, 'facade', fr.f);
    g.flat(0x2c3034).bx(-3.3, 4.3, 0, 3.3, 5.3, 0.35);
    g.img(site.img('name', i), 0.6, S.screen).panel(-3.2, 4.32, 3.2, 5.28, 0.36);
  }

  // ---- Spill from the lit ground floors onto the footway.
  for (const [s0, s1, side] of WALKS) for (let s = s0 + 4; s < s1 - 2; s += 9) {
    const d = P.free(s, side); if (d > 11) continue;
    const warm = side < 0 && s > 1965 ? 0xffc890 : mixHex(WARM, 0xe8eeff, r.r(0, 0.6));
    site.lamp(R.out(s, side, Math.max(0.6, d - 0.8), 2.8), warm, r.r(7, 12), 9);
  }

  // ---- Spectators packed behind the barriers in loose runs.
  const POSES = ['cheer', 'cheer', 'clap', 'watch', 'photo', 'cheer', 'clap'];
  for (const side of [1, -1]) for (let s = S0 + 1 + (side > 0 ? 0 : 4); s < S1 - 1;) {
    const end = Math.min(S1 - 1, s + r.r(10, 24));
    for (; s < end; s += r.r(0.62, 0.95)) {
      if (P.wall && side < 0 && s > P.wall.s0 - 0.5 && s < P.wall.s1 + 0.5) continue;
      const v = vergeAt(s, side), room = v >= 0 ? P.room(s, side) : 6;
      const e0 = v > 0.5 ? 0.55 + v : 0.95;
      for (let row = 0; row < 4; row++) {
        const e = e0 + row * 0.75 + r.r(0, 0.2);
        if (e > room - 0.35 || (row > 0 && r.p(0.15 + row * 0.15))) continue;
        if (row === 0 && nearLamp(s, side, 0.5)) continue;
        const f = R.face(s + row * 0.3, side, e, base(s, side)), p = f.o;
        out.fans.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading((side > 0 ? -0.3 : 0.3) + r.r(-0.3, 0.3)), pose: r.pick(POSES) });
      }
    }
    s = end + r.r(3, 8);
  }
  for (const [s, side] of [[1775, 1], [1856, 1], [1996, -1]] as const) {
    const f = R.face(s, side, 1.0, KERB), p = f.o;
    out.fans.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(), pose: 'watch', style: 'staff', pinned: true });
  }
  return out;
}
