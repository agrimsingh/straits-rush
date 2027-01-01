import type { V3 } from '../../kit/batch';
import { leafW, R, type Cell } from './atlas';
import type { B } from './ctx';
import { attendant, maitreya } from './figure';
import { bbox, M, orb, P, panel, petal, pipe, S, surf, type G } from './geo';
import { bracket, column, CUT, GILT, strip } from './hall';
import * as L from './layout';
import { cloudRelief, coil, scroll } from './relief';
import { emit, sculpt } from './sculpt';
import { spline } from './sdf';

const GLOW = S(0xffc870, 0.5, P.plain, 0, 2.6);

/** Curved leaf-shaped aureole standing on y = 0. */
function aureole(g: G, c: Cell, w: number, h: number, cup = 0.15) {
  const [u0, v0, u1, v1] = R(c);
  const at = (s: number, t: number): V3 => { const x = (s * leafW(t) * w) / 2; return [x, t * h, cup * s * s * leafW(t)]; };
  g.use(c === 'halo' ? GILT : S(0xffffff, 0.5, P.atlas, 0.4));
  surf(g, 12, 20, (u, v) => at(u * 2 - 1, v), { uv: (u, v) => { const p = at(u * 2 - 1, v); return [u0 + (u1 - u0) * (p[0] / w + 0.5), v0 + (v1 - v0) * v]; } });
  const rim: number[][] = [];
  for (let i = 0; i <= 24; i++) rim.push([...at(1, i / 24), 0.035]);
  for (let i = 23; i >= 0; i--) rim.push([...at(-1, i / 24), 0.035]);
  pipe(g.use(M.gold), rim, 6);
  for (let i = 1; i < 22; i++) for (const s of [-1, 1]) {
    const p = at(s * 0.95, i / 24), r = w * 0.012;
    orb(g, p[0], p[1], p[2] + 0.01, r, r, r * 0.7, 6, 4);
  }
}

function lotus(g: G, r: number, h: number, n: number, cols: number[], rings = 2) {
  g.use(M.goldDull).lathe(0, 0, 0, [[r * 0.6, 0], [r * 0.85, h * 0.8], [r * 0.8, h], [0, h]], 16);
  for (let k = 0; k < rings; k++) for (let i = 0; i < n; i++) {
    g.use(S(cols[(i + k) % cols.length], 0.4, P.leaf, 0.35));
    const o = 1 - k * 0.15;
    petal(g, ((i + k * 0.5) / n) * Math.PI * 2, r * 0.55, h * 0.1 + k * h * 0.2, r * o, h * (0.85 + k * 0.3), (Math.PI * r * o) / n * 1.25, 0.35, 4, 4);
  }
}

/** Globe lamp on a painted stand. */
export function globeLamp(g: G, s = 1) {
  g.push(0, 0, 0, 0, 0, 0, s);
  g.use(M.blue).lathe(0, 0, 0, [[0.2, 0], [0.2, 0.08], [0.1, 0.16], [0.07, 0.4], [0.12, 0.5], [0.07, 0.6], [0.07, 0.8], [0.16, 0.9]], 10, true);
  g.use(M.gold).lathe(0, 0, 0, [[0.21, 0.06], [0.21, 0.1]], 10).lathe(0, 0, 0, [[0.13, 0.48], [0.13, 0.52]], 10);
  g.use(S(0x3a7a5a, 0.4, P.leaf));
  for (let i = 0; i < 8; i++) petal(g, (i / 8) * Math.PI * 2, 0.1, 0.85, 0.22, 1.0, 0.08, 0.3, 2, 2);
  orb(g.use(GLOW), 0, 1.15, 0, 0.17, 0.2, 0.17, 12, 8);
  g.use(M.gold);
  for (const y of [1.05, 1.15, 1.25]) { const r = 0.175 * Math.sqrt(1 - ((y - 1.15) / 0.2) ** 2); g.lathe(0, y, 0, [[r, -0.01], [r, 0.01]], 12); }
  g.lathe(0, 1.33, 0, [[0.08, 0], [0.02, 0.12], [0, 0.2]], 8);
  g.pop();
}

/** Hanging palace lantern; origin at the hook. */
export function lantern(g: G, c: G, drop = 0.4) {
  g.use(M.gold).tube([0, 0, 0], [0, -drop, 0], 0.015, 4);
  const y = -drop;
  g.lathe(0, y - 0.2, 0, [[0.42, 0], [0.3, 0.08], [0.1, 0.2], [0, 0.22]], 6);
  g.use(S(0xffffff, 0.5, P.atlas, 0.2, 1.8));
  const hex = (r: number, y0: number, y1: number) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, b = ((i + 1) / 6) * Math.PI * 2;
      g.quad([Math.cos(a) * r, y0, -Math.sin(a) * r], [Math.cos(b) * r, y0, -Math.sin(b) * r], [Math.cos(b) * r, y1, -Math.sin(b) * r], [Math.cos(a) * r, y1, -Math.sin(a) * r], R('lamp'));
    }
  };
  hex(0.26, y - 1.1, y - 0.2); hex(0.15, y - 1.75, y - 1.15);
  g.use(M.gold);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, x = Math.cos(a), z = -Math.sin(a);
    g.tube([x * 0.27, y - 1.12, z * 0.27], [x * 0.27, y - 0.2, z * 0.27], 0.02, 4);
    c.push(x * 0.42, y - 1.5, z * 0.42, a + Math.PI / 2).use(CUT); panel(c, R('tassel'), -0.14, 0, 0.28, 1.3); c.pop();
  }
  g.lathe(0, y - 1.16, 0, [[0.15, 0], [0.3, 0.04], [0.3, 0.08]], 6).lathe(0, y - 1.95, 0, [[0, 0], [0.05, 0.1], [0.17, 0.2]], 6);
}

function throne(g: G) {
  // seat top near y = 1.32 in figure space
  const jade = S(0x3a5440, 0.4, P.lacquer), lapis = S(0x3a4058, 0.4, P.lacquer);
  g.use(M.redDeep); bbox(g, -1.05, 0, -0.8, 1.05, 0.22, 0.6, 0.03);
  g.use(jade); bbox(g, -0.92, 0.22, -0.75, 0.92, 1.12, 0.5, 0.02, 0);
  g.use(M.red); bbox(g, -1.05, 1.12, -0.8, 1.05, 1.32, 0.6, 0.03, 3);
  g.use(M.gold);
  for (const y of [0.2, 1.1, 1.3]) bbox(g, -1.07, y, -0.8, 1.07, y + 0.04, 0.62, 0.01, 3);
  const face3 = (w: number) => {
    const n = Math.round(w / 0.42), cw = w / n;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (i + 0.5) * cw;
      g.use(i % 2 ? lapis : M.redDeep).box(x - cw * 0.38, 0.34, 0, x + cw * 0.38, 1.0, 0.02, 'z');
      g.use(M.gold); scroll(g, x, 0.78, 0.1, 1, 0, 0.02); scroll(g, x, 0.55, 0.1, -1, 3, 0.02);
      g.box(x + cw / 2 - 0.02, 0.24, 0, x + cw / 2 + 0.02, 1.1, 0.04, 'zyY');
    }
    for (let x = -w / 2; x < w / 2 - 0.1; x += 0.15) orb(g, x + 0.07, 1.22, 0.12, 0.05, 0.05, 0.03, 6, 3);
  };
  g.at(0, 0, 0.5, 0, () => face3(1.8));
  for (const s of [-1, 1]) {
    g.at(s * 0.92, 0, -0.12, (s * Math.PI) / 2, () => face3(1.2));
    // scrolled armrest
    const x = s * 0.95;
    g.use(M.gold);
    pipe(g, spline([[x, 1.3, 0.3, 0.05], [x, 1.55, 0.32, 0.045], [x, 1.72, 0.42, 0.05], [x, 1.82, 0.3, 0.055], [x, 1.8, -0.2, 0.05], [x, 1.85, -0.6, 0.06]], 20), 8);
    orb(g, x, 1.7, 0.45, 0.07, 0.07, 0.07, 10, 6);
    for (const z of [-0.05, -0.4]) pipe(g, [[x, 1.32, z, 0.035], [x, 1.8, z, 0.03]], 6);
    g.use(jade); bbox(g, x - 0.02, 1.36, -0.6, x + 0.02, 1.76, 0.28, 0.005, 0);
  }
  g.push(0, -0.22, 0.85, 0, 0, 0, [1.3, 1, 0.8]); lotus(g, 0.6, 0.22, 16, [0x4a7a60, 0xc89a48]); g.pop();
}

export function* altar(b: B): Generator<void> {
  const { a, d, c } = b, { ZA, SHRINE, BACK, BACK_Y0, BACK_Y1, DAIS, SEAT, ATT, PILLAR, CANOPY, CEIL } = L;
  // shrine block
  a.use(M.redDeep).box(-SHRINE, 0, ZA - 0.3, SHRINE, CEIL, ZA, 'yYz');
  a.use(S(0xffffff, 0.75, P.atlas, 0.1)); panel(a, R('backdrop'), -BACK, BACK_Y0, BACK * 2, BACK_Y1 - BACK_Y0, ZA + 0.03);
  a.use(M.gold).box(-BACK - 0.1, BACK_Y1, ZA, BACK + 0.1, BACK_Y1 + 0.12, ZA + 0.1, 'z');
  for (const s of [-1, 1]) {
    a.use(M.red); bbox(a, s * 6.0 - 0.3, 0, ZA, s * 6.0 + 0.3, CEIL, ZA + 0.5, 0.03, 0);
    a.use(GILT); panel(a, R('couplet'), s * 6.0 - 0.14, 3.0, 0.28, 2.2, ZA + 0.51);
    column(b, s * PILLAR.x, PILLAR.z, PILLAR.r, DAIS.y, 6.9, -s * 0.3);
    d.at(s * PILLAR.x, 6.9, PILLAR.z, 0, () => bracket(d, 1.5));
    // cloud bracket beside the capital
    d.push(s * (PILLAR.x - 0.45), 6.55, PILLAR.z + 0.1, 0, 0, 0, 1);
    d.use(M.red);
    coil(d, spline([[0, 0, 0.16], [-s * 0.5, 0.15, 0.13], [-s * 0.9, 0.45, 0.1], [-s * 1.1, 0.75, 0.06]], 12), 0, 0.8, 6);
    d.use(S(0xd8ccb4, 0.5, P.grain)); cloudRelief(d, -s * 0.75, 0.4, 0.2, -s, 0.1);
    d.use(M.gold); cloudRelief(d, -s * 0.35, 0.05, 0.13, -s, 0.12);
    d.pop();
    yield;
  }
  a.use(M.red).box(-SHRINE, 7.6, ZA, SHRINE, CEIL, ZA + 0.9, 'zY');
  a.use(S(0xc8b090, 0.5, P.atlas, 0.4)); strip(a, 'scroll', -BACK, BACK, BACK_Y1 + 0.14, 0.42, 2, ZA + 0.02);
  yield;

  // stage
  const { fx, y: dy, z: dz, step } = DAIS;
  b.solid(-DAIS.x - 0.1, ZA, DAIS.x + 0.1, dz + 0.35);
  a.use(M.red); bbox(a, -DAIS.x, 0, ZA, DAIS.x, dy, step, 0.03); bbox(a, -fx, 0, step - 0.1, fx, dy, dz, 0.03);
  a.use(M.redDeep); bbox(a, -fx - 0.1, 0, step, fx + 0.1, 0.16, dz + 0.28, 0.02);
  a.use(M.red); bbox(a, -fx - 0.06, dy - 0.1, step, fx + 0.06, dy + 0.02, dz + 0.06, 0.02, 3);
  a.use(GILT); strip(a, 'dais', -fx + 0.15, fx - 0.15, 0.24, 0.74, 2, dz + 0.01);
  for (let i = 0; i <= 6; i++) { const x = -fx + 0.15 + (i * (2 * fx - 0.3)) / 6; d.use(M.redDeep); bbox(d, x - 0.07, 0.16, dz, x + 0.07, dy - 0.1, dz + 0.05, 0.01, 0); d.use(M.gold).box(x - 0.08, 0.3, dz, x + 0.08, 0.38, dz + 0.06, 'z').box(x - 0.08, 0.86, dz, x + 0.08, 0.94, dz + 0.06, 'z'); }
  a.use(M.gold).box(-fx, dy - 0.14, dz, fx, dy - 0.1, dz + 0.03, 'z').box(-fx - 0.1, 0.1, dz + 0.28, fx + 0.1, 0.13, dz + 0.29, 'z');
  // balustrade
  const rail = (x0: number, x1: number) => {
    const H = 0.62;
    a.use(M.red); bbox(a, x0, dy + H - 0.08, -0.05, x1, dy + H, 0.05, 0.015, 3);
    a.box(x0, dy + 0.1, -0.035, x1, dy + 0.16, 0.035).box(x0, dy + H - 0.22, -0.03, x1, dy + H - 0.18, 0.03);
    const n = Math.max(1, Math.round((x1 - x0) / 1.2)), w = (x1 - x0) / n;
    for (let i = 0; i <= n; i++) {
      const x = x0 + w * i;
      a.use(M.red); bbox(a, x - 0.06, dy, -0.06, x + 0.06, dy + H + 0.08, 0.06, 0.012);
      orb(d.use(M.gold), x, dy + H + 0.14, 0, 0.07, 0.08, 0.07, 8, 4);
      if (i === n) break;
      d.use(M.red);
      for (const k of [0.25, 0.5, 0.75]) d.cube(x + w * k, dy + 0.16, 0, 0.05, H - 0.38, 0.05, 'yY').cube(x + w * k, dy + H - 0.18, 0, 0.04, 0.1, 0.04, 'yY');
      d.use(M.gold).cube(x + w / 2, dy + 0.24, 0, 0.16, 0.12, 0.07);
    }
  };
  b.at(0, 0, dz - 0.1, 0, () => rail(-fx + 0.1, fx - 0.1));
  for (const s of [-1, 1]) {
    b.at(s * (fx - 0.1), 0, dz - 0.1, Math.PI / 2, () => rail(0, dz - step - 1.0));
    // side stair rising toward the back
    const x0 = Math.min(s * fx, s * (DAIS.x + 0.05)), x1 = Math.max(s * fx, s * (DAIS.x + 0.05)), n = 6, run = (dz - step) / n;
    for (let i = 0; i < n; i++) { a.use(M.red); bbox(a, x0, 0, step, x1, (dy * (i + 1)) / (n + 1), dz - i * run, 0.015); }
    const xo = s * (DAIS.x - 0.02);
    a.use(M.red).beam([xo, 0.75, dz - 0.1], [xo, dy + 0.6, step], 0.07, 0.07).beam([xo, 0.45, dz - 0.1], [xo, dy + 0.3, step], 0.05, 0.05);
    for (let i = 0; i <= 3; i++) { const t = i / 3, z = dz - 0.1 + (step - dz + 0.1) * t; a.use(M.red).cube(xo, 0, z, 0.09, 0.85 + (dy - 0.15) * t, 0.09, 'y'); orb(d.use(M.gold), xo, 0.9 + (dy - 0.15) * t, z, 0.07, 0.08, 0.07, 8, 4); }
  }
  // tablets on the stage and in banks before the side cabinets
  const tab = b.group('tablets', (g) => {
    g.use(M.goldDull).cube(0, 0, 0, 0.2, 0.06, 0.1, 'y');
    g.cube(0, 0.06, 0, 0.17, 0.34, 0.04, 'yZ');
    g.use(S(0xffffff, 0.5, P.atlas, 0.3, 0.15)); panel(g, R('tablet'), -0.085, 0.06, 0.17, 0.34, 0.02);
    g.use(M.gold).lathe(0, 0.4, 0, [[0.09, 0], [0, 0.08]], 4);
  });
  for (let r = 0; r < 2; r++) {
    const z = dz - 0.5 - r * 0.3, y = dy + 0.02 + r * 0.2;
    for (const s of [-1, 1]) {
      if (r) a.use(M.redDeep).box(Math.min(s * 2.3, s * 4.6), dy, z - 0.15, Math.max(s * 2.3, s * 4.6), y, z + 0.15, 'y');
      for (let i = 0; i < 9; i++) tab(s * (2.45 + i * 0.25), y, z + ((i * 7 + r) % 3) * 0.01, ((i * 5) % 3 - 1) * 0.05, 0.95 + ((i * 3 + r) % 4) * 0.04);
    }
  }
  for (const s of [-1, 1]) {
    const z0 = -14.6, z1 = -10.4;
    b.solid(s * 7.75, z0, s * L.CAB, z1);
    for (let r = 0; r < 3; r++) {
      const x = s * (7.85 + r * 0.17), y = 0.95 + r * 0.22;
      a.use(M.redDeep).box(Math.min(x - s * 0.1, s * L.CAB), 0, z0, Math.max(x - s * 0.1, s * L.CAB), y, z1, 'y');
      for (let z = z0 + 0.15; z < z1 - 0.1; z += 0.24) tab(x, y, z, -s * Math.PI / 2, 0.9 + (((z * 37) | 0) & 3) * 0.04);
    }
  }
  yield;

  // plinths
  a.use(M.red); bbox(a, -1.3, DAIS.y, ZA, 1.3, SEAT.y - 0.2, SEAT.z + 1.4, 0.03);
  a.use(GILT); strip(a, 'band', -1.25, 1.25, SEAT.y - 0.5, 0.26, 10.6, SEAT.z + 1.41);
  a.push(0, SEAT.y, SEAT.z, 0, 0, 0, SEAT.s); throne(a); a.pop();
  yield;
  a.push(0, SEAT.y + 0.62, SEAT.z - 0.85); aureole(a, 'mandorla', 3.1, 4.3, 0.25); a.pop();
  for (const s of [-1, 1]) {
    const x = s * ATT.x;
    a.use(M.goldDull).lathe(x, DAIS.y, ATT.z, [[0.75, 0], [0.75, 0.1], [0.6, 0.15], [0.6, 0.28], [0.7, 0.35], [0, 0.35]], 8);
    a.push(x, DAIS.y + 0.33, ATT.z); lotus(a, 0.75, ATT.y - DAIS.y - 0.33, 14, [0xc8705a, 0x5a8a70, 0xd8b468]); a.pop();
    a.push(x, ATT.y + 3.05 * ATT.s - 0.85, ATT.z - 0.4); aureole(a, 'halo', 1.6, 2.15, 0.12); a.pop();
    d.at(s * 1.95, DAIS.y, -14.4, 0, () => globeLamp(d, 1.05));
  }
  yield;

  // deep canopy: a gilded valance over two tiers of fringe
  const { x: cx, z0, z1, y } = CANOPY;
  a.use(S(0xffffff, 0.45, P.atlas, 0.5, 0.25)).quad([-cx, y, z0], [cx, y, z0], [cx, y, z1], [-cx, y, z1], R('canopy'));
  const val = 0.42, FR = S(0xffffff, 0.45, P.cut, 0.5, 0.3), VG = S(0xd8aa58, 0.4, P.carve, 0.7, 0.08);
  const side = (len: number, h: number, deep: boolean) => {
    if (deep) {
      a.use(VG).box(-len / 2, -val, -0.06, len / 2, CEIL - y, 0.06);
      a.use(S(0xffffff, 0.45, P.atlas, 0.5, 0.3)); strip(a, 'crest', -len / 2, len / 2, -val + 0.06, val - 0.1, 6, 0.07);
      a.use(M.gold).box(-len / 2 - 0.05, -val - 0.04, -0.1, len / 2 + 0.05, -val + 0.04, 0.12).box(-len / 2 - 0.05, 0.0, -0.1, len / 2 + 0.05, 0.08, 0.14);
    }
    c.use(FR); strip(c, 'fringe', -len / 2, len / 2, (deep ? -val : 0) - h, h, 2);
  };
  b.at(0, y, z1, 0, () => side(cx * 2, 0.8, true));
  for (const s of [-1, 1]) b.at(s * cx, y, (z0 + z1) / 2, s * Math.PI / 2, () => side(z1 - z0, 0.8, true));
  b.at(0, y - 0.3, z1 - 1.1, 0, () => side(cx * 1.6, 0.75, false));
  for (const s of [-1, 1]) b.at(s * cx * 0.8, y - 0.3, (z0 + z1 - 1.1) / 2, s * Math.PI / 2, () => side(z1 - z0 - 1.1, 0.75, false));
  a.use(VG).box(-cx * 0.8, y - 0.32, z1 - 1.16, cx * 0.8, y, z1 - 1.04, 'Y');
  for (const s of [-1, 1]) a.box(s * cx * 0.8 - 0.06, y - 0.32, z0, s * cx * 0.8 + 0.06, y, z1 - 1.1, 'Y');
  for (const s of [-1, 1]) a.use(S(0xfff0dc, 0.5, P.plain, 0, 7.9)).lathe(s * 1.6, y - 0.02, z1 - 0.6, [[0, 0], [0.1, 0]], 10);
  for (const s of [-1, 1]) {
    b.at(s * 5.3, 7.9, -12.3, 0, () => lantern(d, c, 0.3));
    for (const k of [0, 1]) { c.push(s * (cx - 0.1), y - 2.3, k ? z1 : z0 + 1.5, k * 0.7).use(CUT); panel(c, R('tassel'), -0.2, 0, 0.4, 1.9); c.pop(); }
  }
  yield;

  const q = b.detail < 0.6 ? 1.6 : b.detail > 1 ? 0.95 : 1.1;
  const main = maitreya(q), mp = yield* sculpt(main, 1);
  b.fig.push(0, SEAT.y, SEAT.z, 0, 0, 0, SEAT.s); emit(b.fig, main, mp); b.fig.pop();
  yield;
  const att = attendant(q * 1.1), ap = yield* sculpt(att, b.detail > 1 ? 1 : 0.8);
  for (const s of [-1, 1]) { b.fig.push(s * ATT.x, ATT.y, ATT.z, -s * 0.12, 0, 0, ATT.s); emit(b.fig, att, ap); b.fig.pop(); yield; }
}
