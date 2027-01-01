import { R } from './atlas';
import type { B } from './ctx';
import { bbox, face, G, M, P, panel, petal, S } from './geo';
import { bracket, column, CUT, GILT, strip } from './hall';
import * as L from './layout';
import { carve, emitPlain, smallSeated } from './sculpt';

/** One cabinet cell on a 6 × 7 grid of small gau alcoves; the Buddha niche takes the middle 4 × 5. */
export const CELL = { w: L.PITCH, h: 1.12, nx: 6, ny: 7, y0: 0.92 };
const CW = CELL.w / CELL.nx, CH = CELL.h / CELL.ny;
const FRONT = S(0xffffff, 0.45, P.atlas, 0.5);

/** Faces +Z, front at z = 0. */
function cell(g: G) {
  const w = CELL.w / 2, h = CELL.h, nw = 2 * CW, top = 5 * CH, dep = 0.3;
  g.use(FRONT).set(1, 1.2, 0.08);
  // one painted gau, kept in the lower half of the cell, repeated over the grid
  const gau = R('cell', 0.02, 0.02, 0.48, 0.48);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) if (i === 0 || i === 5 || j >= 5) panel(g, gau, -w + i * CW, j * CH, CW, CH);
  // spandrels of the lobed arch, mapped from the upper half
  const [u0, v0, u1, v1] = R('cell', 0, 0.5, 1, 1), map = (x: number, y: number): [number, number] => [u0 + (u1 - u0) * (x / (2 * nw) + 0.5), v0 + (v1 - v0) * ((y - 0.56) / (top - 0.56))];
  const arc = archLine();
  const ring: [number, number][] = [...arc, [nw, top], [-nw, top]];
  g.poly(ring, 0, map);
  g.use(S(0x8a2a1e, 0.5, P.lacquer)).set(0.9, 1.2, 0.3);
  const full: [number, number][] = [[-nw, 0], ...arc, [nw, 0]];
  for (let i = 0; i < full.length; i++) {
    const a = full[i], b = full[(i + 1) % full.length];
    face(g, [a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], -dep], [a[0], a[1], -dep], [-(a[0] + b[0]) / 2, 0.35 - (a[1] + b[1]) / 2, 0]);
  }
  g.use(S(0x7a241a, 0.6, P.plain)).set(0.9, 1.2, 0.35); g.poly(full, -dep);
  // shelves and dividers standing proud of the painted gaus
  g.use(S(0x8a2a1c, 0.45, P.lacquer)).set(1, 1.2, 0.1);
  const t = 0.008, o = 0.035;
  for (let j = 0; j < 7; j++) {
    const y = j * CH;
    if (j >= 5 || j === 0) g.box(-w, y, 0, w, y + t * 1.5, o, 'zxX');
    else { g.box(-w, y, 0, -nw, y + t * 1.5, o, 'zx'); g.box(nw, y, 0, w, y + t * 1.5, o, 'zX'); }
  }
  for (let i = 0; i < 6; i++) { const x = -w + i * CW; g.box(x - t, i > 1 && i < 5 ? top : 0, 0, x + t, h, o, 'zyY'); }
  g.use(M.gold).box(-nw, 0, -0.02, nw, 0.02, 0.04, 'zy');
}

/** Arch from left springing to right, in cell metres. */
export function archLine(): [number, number][] {
  const nw = 2 * CW, s = 0.56, rise = 0.2, out: [number, number][] = [];
  for (let i = 0; i <= 10; i++) {
    const t = Math.PI - (i / 10) * Math.PI, k = 1 + 0.06 * Math.cos(t * 10) * Math.sin(t);
    out.push([Math.cos(t) * nw, s + Math.sin(t) * rise * k]);
  }
  return out;
}

function smallStatue(g: G, v: number, m: Parameters<typeof emitPlain>[1]) {
  g.push(0, 0.02, -0.11).set(1, 1.3, 0.5);
  g.use(S(0x3a5a48, 0.5, P.plain, 0.3)).lathe(0, 0, 0, [[0.17, 0], [0.17, 0.04], [0.13, 0.06], [0.13, 0.1], [0.16, 0.12], [0.11, 0.17], [0.15, 0.21], [0, 0.21]], 12);
  g.use(M.gold).lathe(0, 0, 0, [[0.172, 0.02], [0.172, 0.04]], 12).lathe(0, 0, 0, [[0.162, 0.105], [0.162, 0.12]], 12);
  g.use(S([0x6a9a88, 0x7a98a8, 0x9aa070][v], 0.45, P.leaf, 0.2));
  for (let i = 0; i < 9; i++) petal(g, (i / 9) * Math.PI * 2, 0.13, 0.17, 0.2, 0.26, 0.075, 0.35, 2, 2);
  // flame-rimmed aureole
  const [u0, v0, u1, v1] = R('aureole'), disc: [number, number][] = [];
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 0.2 : 0.23; disc.push([Math.cos(a) * r, 0.48 + Math.sin(a) * r]); }
  g.use(S([0xffffff, 0xe8f0ff, 0xfff0e0][v], 0.5, P.atlas, 0.3));
  g.poly(disc, -0.16, (x, y) => [u0 + (u1 - u0) * (x / 0.47 + 0.5), v0 + (v1 - v0) * ((y - 0.48) / 0.47 + 0.5)]);
  g.push(0, 0.22, 0, 0, 0, 0, 0.86);
  const body = S(0xe4b45c, 0.34, P.gold, 0.75), hair = S(0x28304a, 0.6, P.plain), robe = S([0x7a2a24, 0x8a4a2a, 0x6a3038][v], 0.45, P.grain, 0.3);
  emitPlain(g, m, (x, y) => (y > 0.435 ? hair : y < 0.11 || (y < 0.31 && Math.abs(x) > 0.075) || (x > 0.03 && y < 0.2 + x) ? robe : body));
  g.pop(); g.pop();
}

export function* walls(b: B): Generator<void> {
  const { a, d, c } = b;
  const m = yield* carve(smallSeated, [-0.2, -0.02, -0.12], [0.2, 0.52, 0.16], 0.012, 0.25, 0.007);
  const cells = b.group('niches', cell);
  const statues = [0, 1, 2].map((i) => b.group('statue' + i, (g) => smallStatue(g, i, m)));
  const br = b.group('brackets', (g) => bracket(g, 0.9));
  const top = CELL.y0 + 2 * CELL.h;
  for (const s of [-1, 1]) {
    const ry = s < 0 ? Math.PI / 2 : -Math.PI / 2;
    L.BAYS.forEach(([z0, z1], k) => {
      const n = L.COLS[k], len = z1 - z0, zc = (z0 + z1) / 2, X = s * L.CAB;
      b.solid(s * (L.CAB - 0.25), z0, s * L.WX, z1);
      for (let i = 0; i < n; i++) for (let r = 0; r < 2; r++) {
        const z = z0 + (i + 0.5) * CELL.w, y = CELL.y0 + r * CELL.h;
        cells(X, y, z, ry); statues[(i + r * 2 + k) % 3](X, y, z, ry);
      }
      b.at(X, 0, zc, ry, () => {
        const h = len / 2, dep = L.WX - L.CAB;
        a.use(M.red); bbox(a, -h, 0, -dep, h, CELL.y0, 0.25, 0.02);
        a.use(M.dark).box(-h, 0, 0.25, h, 0.12, 0.27, 'zy');
        a.use(GILT); strip(a, 'dais', -h + 0.1, h - 0.1, 0.2, 0.6, 2, 0.26);
        a.use(M.gold).box(-h, CELL.y0 - 0.05, 0.25, h, CELL.y0, 0.28, 'z');
        a.use(M.red).box(-h, top, -dep, h, L.SOFFIT, 0.04, 'zYxX');
        a.use(GILT); strip(a, 'crest', -h, h, top + 0.02, 0.16, 6, 0.05);
        // one keman over each column
        c.use(CUT);
        for (let i = 0; i < n; i++) panel(c, R('keman'), -h + (i + 0.5) * CELL.w - 0.2, top + 0.12, 0.4, 0.54, 0.09);
        d.use(M.gold).box(-h, CELL.y0 + CELL.h - 0.01, 0.03, h, CELL.y0 + CELL.h + 0.01, 0.05, 'z');
      });
    });
    yield;
    for (const z of L.POSTS) {
      const x = s * (L.CAB + 0.05);
      column(b, x, z, 0.36, 0, L.SOFFIT - 0.3, ry);
      b.post(x, z, 0.42);
      yield;
      a.use(M.redDeep).box(Math.min(x, s * L.WX), 0, z - 0.4, Math.max(x, s * L.WX), L.SOFFIT, z + 0.4, 'yY');
      b.solid(x, z - 0.4, s * L.WX, z + 0.4);
      a.use(M.red); bbox(a, x - 0.4, L.SOFFIT - 0.3, z - 0.4, x + 0.4, L.SOFFIT, z + 0.4, 0.03, 2);
      br(x - s * 0.3, L.SOFFIT - 0.62, z, ry);
    }
    // plain wall left between the last post and the front wall
    const e = L.POSTS[L.POSTS.length - 1] + 0.4;
    
    a.at(s * (L.WX - 0.02), 0, (e + L.ZV) / 2, ry, () => { a.use(GILT); panel(a, R('couplet'), -0.16, 1.0, 0.32, 2.2); });
  }
}
