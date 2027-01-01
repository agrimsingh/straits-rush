// Pieces of a corner set piece. Local frames: +z faces the drivers, y up, the front edge at z = 0 and depth toward -z.
import type { CrowdSpot } from '../../../crowds/api';
import { G, I, M, Rng, S, Xf, scaleHex, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import { ballast, ladder, rail, rod, scaffold, stair, truss } from '../causeway-b/kit';
import { BRANDS } from './atlas';

const STEEL = 0xa8abae, ALU = 0xbcbfc2, DARK = 0x3a3e44, CONC = 0x8e8b84;
const POSES = ['cheer', 'clap', 'watch', 'photo', 'cheer', 'lean', 'cheer', 'watch'];
const steel = (g: G, hex = STEEL) => g.flat(hex, 0.5);
const paint = (g: G, hex: number) => g.m(M.paint, hex);
const conc = (g: G, hex = CONC) => g.m(M['concrete-board'], hex);

/** Ground one piece takes, in its own frame. */
export interface Plot { f: Xf; x0: number; x1: number; z0: number; z1: number; tall: boolean }

export class Yard {
  g = new G();
  shade = new G();
  people: CrowdSpot[] = [];
  plots: Plot[] = [];
  rng: Rng;
  constructor(readonly rects: Record<string, Rect>, readonly hi: boolean, seed: number, readonly left: boolean, readonly k: number) {
    this.rng = new Rng(seed); this.g.q = hi ? 1 : 0.6;
  }
  img(k: string): Rect { return this.rects[k] ?? [0, 0, 0.01, 0.01]; }
  brand(i = 0) { return 'b' + ((this.k + i) % 8); }
  ink(i = 0) { return BRANDS[(this.k + i) % 8]!.ink; }
  chev(amber = false) { return (amber ? 'amber' : 'chev') + (this.left ? 'L' : 'R'); }
  plot(f: Xf, x0: number, x1: number, z0: number, z1: number, tall = true) { this.plots.push({ f, x0, x1, z0, z1, tall }); }
  person(f: Xf, x: number, y: number, z: number, yaw = 0, o: { pose?: string; seat?: number; staff?: boolean } = {}) {
    const p = f.p(x, y, z);
    this.people.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(yaw + this.rng.r(-0.3, 0.3)), pose: o.pose ?? this.rng.pick(POSES), seatHeight: o.seat, style: o.staff ? 'staff' : 'spectator', pinned: o.staff });
  }
  blob(f: Xf, x0: number, x1: number, z0: number, z1: number, a = 0.45, pad = 0.5) {
    const g = this.shade, y = 0.05; g.ao = a;
    g.quadW(f.p(x0 - pad, y, z1 + pad), f.p(x1 + pad, y, z1 + pad), f.p(x1 + pad, y, z0 - pad), f.p(x0 - pad, y, z0 - pad), 1, 1, [-1, -1, 1, -1, 1, 1, -1, 1]);
  }
}

/** Printed vinyl with a slight belly. */
export function skin(g: G, r: Rect, x0: number, y0: number, x1: number, y1: number, z: number, o: { sag?: number; hex?: number; ao?: number } = {}) {
  g.img(r, 0.1, S.atlas, o.hex ?? 0xd8d8d8);
  const sag = o.sag ?? 0.025;
  if (sag <= 0) { g.panel(x0, y0, x1, y1, z, o.ao ?? 1, 1); return; }
  const nu = Math.max(2, Math.min(10, Math.round((x1 - x0) / 1.2))), waves = Math.max(1, Math.round((x1 - x0) / 3));
  g.grid(nu, 2, (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z + sag * Math.sin(u * Math.PI * waves) * Math.sin(v * Math.PI)]);
}

/** Board in a raised metal frame. */
export function framed(g: G, r: Rect, x0: number, y0: number, x1: number, y1: number, z: number, o: { d?: number; t?: number; hex?: number } = {}) {
  const d = o.d ?? 0.12, t = o.t ?? 0.07;
  g.flat(0x3a3d42, 0.7).bx(x0, y0, z - d, x1, y1, z - 0.03, 16);
  skin(g, r, x0, y0, x1, y1, z - 0.03, { sag: 0, ao: 0.85 });
  steel(g, o.hex ?? 0x8a8e92);
  g.bx(x0 - t, y1, z - d, x1 + t, y1 + t, z + 0.02);
  g.bx(x0 - t, y0 - t, z - d, x1 + t, y0, z + 0.02);
  g.bx(x0 - t, y0, z - d, x0, y1, z + 0.02, 12);
  g.bx(x1, y0, z - d, x1 + t, y1, z + 0.02, 12);
}

/** A row of 4:1 boards filling a span. */
function row(Y: Yard, key: string | ((i: number) => string), x0: number, x1: number, y0: number, y1: number, z: number, frame = false) {
  const h = y1 - y0, n = Math.max(1, Math.round((x1 - x0) / (h * 4))), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const r = Y.img(typeof key === 'string' ? key : key(i)), a = x0 + i * w;
    if (frame) framed(Y.g, r, a + 0.08, y0, a + w - 0.08, y1, z); else skin(Y.g, r, a + 0.03, y0, a + w - 0.03, y1, z);
  }
}

// ---------------------------------------------------------------- impact barriers

/** One stack of tyres. `half` draws only the side seen from +z. */
function tyres(Y: Yard, x: number, z: number, n: number, top: number, band: number, half: boolean, y = 0) {
  const g = Y.g, r = 0.33, th = 0.25, seg = Y.hi ? 12 : 12, arc = half ? { a0: -0.2, a1: Math.PI + 0.2 } : {};
  const prof: [number, number][] = [[r * 0.88, 0]];
  const per = Y.hi ? 1 : 2;
  for (let i = 0; i < n; i += per) {
    const a = i * th, b = Math.min(n, i + per) * th;
    prof.push([r, a + 0.08], [r, b - 0.08], [r * 0.88, b]);
  }
  g.m(S.rubber, band || 0x3a3a3c).lathe(x, y, z, prof, half ? 7 : seg, { ...arc, ao: (t) => 0.7 + 0.3 * t });
  tyreTop(Y, x, y + n * th, z, top);
}
const tyreTop = (Y: Yard, x: number, y: number, z: number, top: number) =>
  Y.g.flat(top, 0.8).lathe(x, y, z, Y.hi ? [[0.29, 0], [0.26, 0.03], [0.18, 0.03], [0.16, -0.2]] : [[0.3, 0], [0.18, 0.02], [0.15, -0.15]], Y.hi ? 12 : 10);

/** Tyre wall `rows` deep along local x, its face at z = 0. */
export function tyreWall(Y: Yard, f: Xf, len: number, rows: number, i0: number, o: { belt?: string; n?: number; y?: number } = {}) {
  const g = Y.g, R = Y.rng; g.f = f;
  const n = o.n ?? 5, cnt = Math.max(1, Math.round(len / 0.66)), p = len / cnt, h = n * 0.25, y = o.y ?? 0;
  for (let k = 0; k < rows; k++) for (let i = 0; i < cnt; i++) {
    const x = -len / 2 + (i + 0.5) * p + (k % 2 ? 0.12 : 0), z = -0.36 - k * 0.62;
    const top = scaleHex(0x9a9892, R.r(0.85, 1.1)), m = n + k + ((i0 + i) % 7 === 3 ? 1 : 0);
    if (k === 0 && o.belt) { tyreTop(Y, x, y + h, z, top); continue; }
    const end = i === 0 || i === cnt - 1;
    if (k > 0 && !end) { tyres(Y, x, z, k + (m - n - k) + 1, top, k % 2 ? 0x8c8a84 : 0x7a3c34, true, y + h - 0.25); continue; }
    tyres(Y, x, z, m, top, k ? (k % 2 ? 0x8c8a84 : 0x7a3c34) : Math.floor((i0 + i) / 4) % 2 ? 0x8c8a84 : 0, !end, y);
  }
  g.flat(0x2e2e30, 0.9).bx(-len / 2 + 0.2, y, -rows * 0.62 + 0.1, len / 2 - 0.2, y + h - 0.2, -0.2, 8);
  if (rows > 1) g.flat(0x4a4a4a, 0.9).bx(-len / 2 + 0.2, y + h - 0.2, -rows * 0.62 + 0.1, len / 2 - 0.2, y + h + (rows - 1) * 0.25 - 0.15, -0.9, 8);
  if (o.belt) {
    skin(g, Y.img(o.belt), -len / 2, y + 0.04, len / 2, y + h - 0.04, 0.0, { sag: 0.02 });
    g.flat(0x222224, 0.9).bx(-len / 2, y + 0.02, -0.12, len / 2, y + h - 0.02, -0.02, 16 | 8);
  }
  if (!y) { Y.blob(f, -len / 2, len / 2, -rows * 0.62, 0, 0.5, 0.35); Y.plot(f, -len / 2, len / 2, -rows * 0.62 - 0.1, 0, false); }
  g.f = I;
}

/** Grooved energy-absorbing block, face at z. */
function block(g: G, x0: number, x1: number, y: number, z: number, h: number, d: number, hex: number, grooves = true) {
  g.flat(hex, 0.6);
  const a = x0 + 0.02, b = x1 - 0.02;
  if (grooves) {
    const prof: [number, number][] = [[-0.04, 0], [0, 0.06]];
    for (let i = 1; i <= 3; i++) { const q = (h * i) / 4; prof.push([0, q - 0.05], [-0.04, q - 0.02], [-0.04, q + 0.02], [0, q + 0.05]); }
    prof.push([0, h - 0.07], [-0.06, h], [-d, h]);
    g.mould(a, b, y, z, prof);
    g.back(a, y, b, y + h, z - d);
  } else g.bx(a, y, z - d, b, y + h, z, 8, 0.7);
  // Straps.
  g.flat(0x1e1f22, 0.8);
  for (const u of [0.25, 0.75]) { const x = a + (b - a) * u; g.bx(x - 0.03, y + 0.02, z - d - 0.005, x + 0.03, y + h + 0.008, z + 0.008, 8 | 32 | 3); }
}

/** Energy barrier: grooved front blocks with absorber rows stepping up behind. */
export function energyWall(Y: Yard, f: Xf, len: number, rows: number, i0: number, o: { board?: string; hex?: number } = {}) {
  const g = Y.g, R = Y.rng; g.f = f;
  const cnt = Math.max(1, Math.round(len / 1.5)), p = len / cnt, d = 0.6, red = o.hex ?? 0x7e3a32;
  for (let i = 0; i < cnt; i++) {
    const a = -len / 2 + i * p, j = R.r(-0.015, 0.015);
    block(g, a, a + p, 0, j, 1.2, d, scaleHex(0xa4a6a4, R.r(0.93, 1.04)), !o.board);
    for (let k = 1; k < rows; k++) block(g, a + (k % 2) * 0.05, a + p, 0, -k * (d + 0.04), 1.2 + k * 0.3, d, scaleHex((i0 + i + k) % 6 === 5 ? 0xa4a6a4 : red, R.r(0.9, 1.05)), false);
  }
  if (o.board) skin(g, Y.img(o.board), -len / 2 + 0.05, 0.1, len / 2 - 0.05, 1.12, 0.035, { sag: 0.01 });
  Y.blob(f, -len / 2, len / 2, -rows * 0.64, 0, 0.5, 0.35); Y.plot(f, -len / 2, len / 2, -rows * 0.64, 0, false);
  g.f = I;
}

/** Precast wall faced with a board, with catch-fence posts and cables above. */
export function backWall(Y: Yard, f: Xf, len: number, key: string | null, fence: number, last: boolean) {
  const g = Y.g; g.f = f;
  const a = -len / 2 + 0.015, b = len / 2 - 0.015;
  conc(g, 0xa8a69e).mould(a, b, 0, 0, [[0, 0], [0, 1.0], [-0.3, 1.0], [-0.6, 0.25], [-0.6, 0]]);
  if (key) skin(g, Y.img(key), a + 0.04, 0.12, b - 0.04, 0.94, 0.015, { sag: 0 });
  if (fence > 0) {
    steel(g, 0x8e9296);
    const H = fence;
    for (const x of last ? [-len / 2, len / 2] : [-len / 2]) g.tube([[x, 0.9, -0.25], [x, H, -0.25], [x, H + 0.5, 0.15]], 0.05, 6);
    // Cables only, so the crowd behind stays in view.
    for (let y = 1.4; y < H; y += Y.hi ? 0.3 : 0.45) g.panel(-len / 2, y, len / 2, y + 0.018, -0.2);
    rod(g, [-len / 2, H, -0.22], [len / 2, H, -0.22], 0.025);
    rod(g, [-len / 2, H + 0.5, 0.15], [len / 2, H + 0.5, 0.15], 0.025);
  }
  g.f = I;
}

// ---------------------------------------------------------------- spectator decks

export interface DeckOpts { w: number; rows: number; y0: number; rise?: number; fill?: number; key?: string; back?: string; stair?: number; header?: boolean; drop?: number; seats?: [number, number] }

export const deckDepth = (rows: number) => rows * 0.85 + 0.6;

/** Raised raked deck on braced scaffold. */
export function deck(Y: Yard, f: Xf, o: DeckOpts) {
  const g = Y.g, R = Y.rng; g.f = f;
  const { w, rows, y0 } = o, h = w / 2, run = 0.85, rise = o.rise ?? 0.4, D = deckDepth(rows), top = y0 + (rows - 1) * rise, lo = -(o.drop ?? 0.3);
  const [c1, c2] = o.seats ?? [0x3e5678, 0x8a8e92], fillK = o.fill ?? 0.8, key = o.key ?? Y.brand();
  const n = Math.max(1, Math.round(w / 2.5)), st = w / n, X = (i: number) => -h + i * st;
  const aisles = w > 16 ? [-w / 4, w / 4] : w > 9 ? [0] : [];
  for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) {
    const a = X(i), b = X(i + 1), y = y0 + r * rise, z = -r * run, z1 = r === rows - 1 ? -D : z - run;
    g.flat(0x8a8e92, 0.6).top(a, z1, b, z, y, 0.75);
    g.flat(0x666a70, 0.7).panel(a, y - (r ? rise : 0.25), b, y, z, 0.65, 0.95);
    g.flat(0xa8abae, 0.5).panel(a, y - 0.05, b, y, z + 0.01);
  }
  const edges = [-h + 0.2, ...aisles.flatMap((x) => [x - 0.55, x + 0.55]), h - 0.2];
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * rise, z = -r * run;
    for (let k = 0; k < edges.length; k += 2) {
      const a = edges[k]!, b = edges[k + 1]!, cnt = Math.max(1, Math.floor((b - a) / 0.6)), sp = (b - a) / cnt;
      g.flat((k / 2 + (r >= rows / 2 ? 1 : 0)) % 2 ? c2 : c1, 0.5);
      g.bx(a + 0.03, y + 0.37, z - 0.74, b - 0.03, y + 0.43, z - 0.4, 8);
      if (Y.hi) for (let q = 0; q < cnt; q++) g.bx(a + q * sp + 0.06, y + 0.43, z - 0.8, a + (q + 1) * sp - 0.06, y + 0.76, z - 0.75, 8);
      else g.bx(a + 0.03, y + 0.43, z - 0.8, b - 0.03, y + 0.74, z - 0.75, 8 | 32);
      for (let q = 0; q < cnt; q++) {
        if (!R.p(fillK)) continue;
        const x = a + (q + 0.5) * sp + R.r(-0.05, 0.05);
        if (R.p(r === 0 ? 0.75 : 0.5)) Y.person(f, x, y, z - 0.26);
        else Y.person(f, x, y, z - 0.52, 0, { pose: R.p(0.4) ? 'sitCheer' : 'sit', seat: 0.43 });
      }
    }
    for (const x of aisles) if (r) {
      g.flat(0x80848a, 0.6).bx(x - 0.5, y - rise, z, x + 0.5, y - rise / 2, z + run / 2, 8 | 32);
      g.flat(0xc8a030, 0.6).panel(x - 0.5, y - rise / 2 - 0.04, x + 0.5, y - rise / 2, z + run / 2 + 0.01);
    }
  }
  for (const x of aisles) { steel(g); rod(g, [x, y0 + 0.95, -0.4], [x, top + 0.95, -D + 0.6], 0.03); for (let r = 0; r < rows; r += 2) rod(g, [x, y0 + r * rise, -r * run - 0.4], [x, y0 + r * rise + 0.95, -r * run - 0.4], 0.025); }

  // Scaffold beneath.
  const under = (k: number) => Math.min(top - 0.2, y0 - 0.25 + (k / run) * rise);
  const nk = Math.max(1, Math.round(D / 2.2)), K = (j: number) => 0.1 + ((D - 0.2) * j) / nk;
  steel(g);
  for (let i = 0; i <= n; i++) {
    const x = X(i), end = i === 0 || i === n;
    g.bar([x, under(0) + 0.05, 0], [x, under(D) + 0.05, -D + 0.3], 0.08, 0.18);
    for (let j = 0; j <= nk; j++) if (end || j === 0 || j === nk || Y.hi) g.tube([[x, lo, -K(j)], [x, under(K(j)), -K(j)]], 0.045, 6);
    for (let j = 0; j < nk; j++) {
      if (!end && i % 2) continue;
      for (let y = 0.25; y < under(K(j)); y += 1.6) rod(g, [x, y, -K(j)], [x, y, -K(j + 1)], 0.035);
      rod(g, [x, 0.25, -K(j)], [x, under(K(j + 1)) - 0.1, -K(j + 1)], 0.035);
      if (end) rod(g, [x, 0.25, -K(j + 1)], [x, under(K(j)) - 0.1, -K(j)], 0.035);
    }
    if (i === n) break;
    for (const j of [0, nk]) {
      const yt = under(K(j));
      for (let y = 0.25; y < yt; y += 1.6) rod(g, [x, y, -K(j)], [x + st, y, -K(j)], 0.035);
      if (i % 2 === 0) { rod(g, [x, 0.25, -K(j)], [x + st, yt - 0.1, -K(j)], 0.035); rod(g, [x + st, 0.25, -K(j)], [x, yt - 0.1, -K(j)], 0.035); }
    }
  }
  // Rails.
  steel(g, 0xa8acb0);
  rail(g, [-h, y0, 0.02], [h, y0, 0.02], 1.05, false);
  for (const x of [-h, h]) {
    rod(g, [x, y0 + 1.05, 0], [x, top + 1.05, -D + 0.6], 0.04); rod(g, [x, y0 + 0.55, 0], [x, top + 0.55, -D + 0.6], 0.03);
    for (let r = 0; r < rows; r += 2) rod(g, [x, y0 + r * rise, -r * run - 0.2], [x, y0 + r * rise + 1.1, -r * run - 0.2], 0.03);
  }
  // Front skirt.
  if (y0 > 0.8) {
    const bh = Math.min(1.3, y0 - 0.15);
    g.flat(DARK, 0.85).panel(-h, y0 - bh - 0.12, h, y0 - 0.02, 0.04);
    g.flat(0x34373c, 0.9).panel(-h, 0, h, y0, -Math.min(D - 0.2, 1.6));
    row(Y, key, -h, h, y0 - 0.08 - bh, y0 - 0.08, 0.07);
  }
  // Back boards.
  const back = o.back ?? key;
  g.flat(DARK, 0.8).bx(-h, top - 0.3, -D - 0.06, h, top + 1.2, -D, 8);
  row(Y, back, -h, h, top + 0.08, top + 1.15, -D + 0.02);
  if (o.header) {
    // Framed boards carried above the back row on short posts.
    const yb = top + 2.2;
    steel(g);
    for (let i = 0; i <= n; i += 1) g.bx(X(i) - 0.06, top - 0.3, -D - 0.18, X(i) + 0.06, yb + 1.4, -D - 0.06, 8);
    steel(g, ALU); truss(g, [-h, yb - 0.25, -D - 0.1], [h, yb - 0.25, -D - 0.1], 0.35, 0.35, { bay: 0.9, faces: 2 });
    row(Y, o.back ?? Y.brand(2), -h, h, yb, yb + 1.4, -D + 0.12, true);
  }
  let x0 = -h, x1 = h;
  if (o.stair && y0 > 0.8) {
    const s = o.stair, len = y0 * 1.3;
    steel(g); stair(g, s * (h + len), 0, s * h, y0, -0.7, 1.2);
    if (s > 0) x1 += len; else x0 -= len;
  }
  Y.blob(f, -h, h, -D, 0, 0.5, 0.6); Y.plot(f, x0, x1, -D - 0.3, 0.2);
  g.f = I;
}

/** Two-storey viewing deck: a standing terrace below and a balcony above, on scaffold. */
export function gallery(Y: Yard, f: Xf, w: number, o: { y0?: number; d?: number; roof?: boolean; key?: string; fill?: number } = {}) {
  const g = Y.g, R = Y.rng; g.f = f;
  const h = w / 2, d = o.d ?? 3.2, y0 = o.y0 ?? 1.2, y1 = y0 + 3.1, key = o.key ?? Y.brand(1), fillK = o.fill ?? 0.8;
  const n = Math.max(1, Math.round(w / 3)), st = w / n;
  steel(g); scaffold(g, -h, h, -d, 0, -0.2, y0, 3, 2, 0.045);
  for (let i = 0; i <= n; i++) {
    const x = -h + i * st;
    steel(g, ALU); truss(g, [x, y0, -0.2], [x, y1, -0.2], 0.3, 0.3, { bay: 0.6, faces: 2 });
    g.bx(x - 0.08, y0, -d, x + 0.08, y1 + (o.roof ? 2.6 : 1.1), -d + 0.16, 8);
    if (i < n) { rod(g, [x, y0, -d + 0.1], [x + st, y1, -d + 0.1], 0.035); rod(g, [x + st, y0, -d + 0.1], [x, y1, -d + 0.1], 0.035); }
  }
  for (const y of [y0, y1]) {
    g.flat(0x7c8084, 0.6).bx(-h, y - 0.08, -d, h, y, 0.05, 8);
    paint(g, 0x40454c).bx(-h, y - 0.3, -d, h, y - 0.08, 0.05, 4);
    steel(g, 0xa8acb0);
    rail(g, [-h, y, 0], [h, y, 0], 1.05, false); rail(g, [-h, y, 0], [-h, y, -d], 1.05, false); rail(g, [h, y, 0], [h, y, -d], 1.05, false);
    for (let x = -h + 0.4; x < h - 0.3; x += R.r(0.6, 0.85)) {
      if (R.p(fillK + 0.1)) Y.person(f, x, y, -R.r(0.4, 0.6));
      if (R.p(fillK * 0.8)) Y.person(f, x + 0.3, y, -R.r(1.2, 1.6));
      if (d > 2.8 && R.p(fillK * 0.5)) Y.person(f, x, y, -R.r(2.0, 2.4));
    }
  }
  row(Y, key, -h, h, y1 - 0.95, y1 - 0.02, 0.12, true);
  if (y0 > 0.8) { g.flat(DARK, 0.85).panel(-h, 0.05, h, y0 - 0.05, 0.06); row(Y, 'scrim0', -h, h, 0.1, y0 - 0.08, 0.09); }
  g.flat(DARK, 0.85).bx(-h, y0, -d - 0.08, h, y1 + 1.1, -d - 0.02, 8);
  row(Y, Y.brand(3), -h, h, y0 + 1.0, y0 + 2.1, -d + 0.18);
  row(Y, key, -h, h, y1 + 0.05, y1 + 1.08, -d + 0.18);
  if (o.roof) {
    g.m(S.cloth, 0xc8c6be).grid(n * 3, 2, (u, v) => [-h - 0.2 + u * (w + 0.4), y1 + 2.9 - v * 0.3 + 0.12 * Math.sin(u * Math.PI * n), 0.4 - v * (d + 0.6)], w, d, true);
    g.m(S.cloth, Y.ink(1)).quad2([-h - 0.2, y1 + 2.55, 0.4], [h + 0.2, y1 + 2.55, 0.4], [h + 0.2, y1 + 2.9, 0.4], [-h - 0.2, y1 + 2.9, 0.4]);
    steel(g); for (let i = 0; i <= n; i++) { const x = -h + i * st; rod(g, [x, y1, -0.1], [x, y1 + 2.85, -0.1], 0.04); }
  }
  Y.blob(f, -h, h, -d, 0, 0.5, 0.6); Y.plot(f, -h, h, -d - 0.2, 0.3);
  g.f = I;
}

// ---------------------------------------------------------------- towers

function camera(g: G, f: Xf) {
  g.in(f, () => {
    g.flat(0x1c1d1f, 0.5);
    for (let k = 0; k < 3; k++) rod(g, [Math.cos(k * 2.1) * 0.4, 0, Math.sin(k * 2.1) * 0.4], [0, 1.2, 0], 0.03);
    g.flat(0x9a9da0, 0.5).bx(-0.16, 1.2, -0.4, 0.16, 1.55, 0.3);
    g.flat(0x202124, 0.4).bx(-0.2, 1.2, 0.3, 0.2, 1.58, 1.05);
    g.gloss(0x0a0c10).panel(-0.16, 1.24, 0.16, 1.54, 1.06);
    g.flat(0x202124).bx(-0.15, 1.58, -0.3, 0.15, 1.8, -0.05);
  });
}

/** Scaffold tower with a railed deck at H, wrapped in scrim below. Frame at the centre of its front. */
export function tower(Y: Yard, f0: Xf, H: number, o: { a?: number; roof?: boolean; crew?: 'tv' | 'marshal' | 'fans'; plate?: string; key?: string; flag?: number } = {}) {
  const g = Y.g, R = Y.rng, a = o.a ?? 1.4, f = f0.at(0, 0, -a - 0.3); g.f = f;
  for (const x of [-a, a]) for (const z of [-a, a]) ballast(g, x, -0.2, z, 0.8, 0.7, 0.8);
  steel(g); scaffold(g, -a, a, -a, a, 0.5, H, a * 2, 2, 0.065);
  for (const x of [-a, a]) for (const z of [-a, a]) g.bx(x - 0.07, 0.5, z - 0.07, x + 0.07, H, z + 0.07, 12);
  if (H > 4) g.flat(0x7c8084, 0.6).bx(-a, H / 2, -a, a, H / 2 + 0.06, a);
  steel(g); ladder(g, a * 0.4, 0.5, H, a + 0.1);
  const e = a + 0.3, y = H + 0.1;
  g.flat(0x7c8084, 0.6).bx(-e, H, -e, e, y, e, 8);
  paint(g, 0x3c4248).bx(-e, H - 0.2, -e, e, H, e, 4);
  steel(g, 0xa8acb0);
  rail(g, [-e, y, e], [e, y, e]); rail(g, [e, y, e], [e, y, -e]); rail(g, [-e, y, -e], [-e, y, e]); rail(g, [-e, y, -e], [e, y, -e]);
  const key = o.key ?? Y.brand(), fl = 'f' + ((o.flag ?? Y.k) % 6);
  for (let k = 0; k < 4; k++) g.in(f.at(0, 0, 0, (k * Math.PI) / 2), () => {
    skin(g, Y.img(key), -e, H - 0.2 - e / 2, e, H - 0.2, e + 0.02, { sag: 0.01 });
    const t = H - 0.4 - e / 2, b = Math.max(0.8, t - 3.6);
    if (t - b > 1.4 && k !== 2) {
      const ww = Math.min(a * 1.9, (t - b) / 2.2);
      if (k === 0 && o.plate) { framed(g, Y.img(o.plate), -0.9, t - 1.45, 0.9, t - 0.1, a + 0.2, { t: 0.05 }); if (t - 1.7 - b > 1.2) skin(g, Y.img(fl), -ww / 2, b, ww / 2, t - 1.7, a + 0.08); }
      else skin(g, Y.img(fl), -ww / 2, b, ww / 2, t, a + 0.08);
    }
  });
  if (o.roof) {
    steel(g, 0x8c9094);
    for (const x of [-e, e]) for (const z of [-e, e]) rod(g, [x, y, z], [x, y + 2.4, z], 0.04);
    g.m(S.cloth, 0xc4c2ba).grid(4, 4, (u, v) => [-e - 0.2 + u * (2 * e + 0.4), y + 2.4 + 0.6 * (1 - Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2), e + 0.2 - v * (2 * e + 0.4)], 4, 4, true);
    g.m(S.cloth, Y.ink());
    for (let k = 0; k < 4; k++) g.in(f.at(0, 0, 0, (k * Math.PI) / 2), () => g.quad2([-e - 0.2, y + 2.1, e + 0.2], [e + 0.2, y + 2.1, e + 0.2], [e + 0.2, y + 2.4, e + 0.2], [-e - 0.2, y + 2.4, e + 0.2]));
  }
  const crew = o.crew ?? 'tv';
  if (crew === 'tv') {
    const cf = f.at(0.2, y, 0.4, R.r(-0.4, 0.4)); camera(g, cf); Y.person(cf, 0, 0, -0.85, 0, { pose: 'work', staff: true });
    Y.person(f, -a * 0.6, y, 0.6, 0.2, { pose: 'watch', staff: true });
    g.flat(0x222428).bx(-a, y, -a, -a + 0.8, y + 0.6, -a + 0.6, 8);
  } else if (crew === 'marshal') {
    Y.person(f, -0.5, y, 0.8, 0, { pose: 'cheer', staff: true }); Y.person(f, 0.6, y, 0.5, 0, { pose: 'watch', staff: true });
    steel(g).rod([-0.2, y + 1.2, 1.0], [0.1, y + 2.6, 1.3], 0.02);
    g.m(S.cloth, 0xb8a040).grid(4, 2, (u, v) => [0.1 + u * 0.8, y + 2.0 + v * 0.6 - u * 0.1, 1.3 + 0.08 * Math.sin(u * 7)], 1, 1, true);
  } else for (let i = 0; i < Math.floor(a * 6); i++) Y.person(f, R.r(-a, a), y, R.r(-a * 0.6, a));
  Y.blob(f, -a, a, -a, a, 0.4, 0.6); Y.plot(f, -e, e, -e, e);
  g.f = I;
}

/** Raised marshal post with a sheet roof. */
export function marshal(Y: Yard, f: Xf, y0 = 1.6, s = 1) {
  const g = Y.g; g.f = f;
  const w = 1.3, d = 2.0;
  steel(g); scaffold(g, -w, w, -d, 0, -0.2, y0, 2.6, 2, 0.045);
  paint(g, 0x50565c).bx(-w - 0.1, y0 - 0.12, -d - 0.1, w + 0.1, y0, 0.1);
  paint(g, 0xc4c2bc).bx(-w, y0, -0.06, w, y0 + 1.05, 0.02, 8, 0.8);
  paint(g, 0x9a5c34).bx(-w, y0 + 0.72, 0.02, w, y0 + 0.95, 0.05);
  paint(g, 0xc4c2bc).bx(-w, y0, -d - 0.04, w, y0 + 2.3, -d + 0.04, 8, 0.7);
  for (const q of [-1, 1]) g.bx(q * w - 0.04, y0, -d, q * w + 0.04, y0 + 1.05, 0, 8, 0.8);
  steel(g, 0x70757a);
  for (const x of [-w, w]) for (const z of [0, -d]) g.bx(x - 0.05, y0, z - 0.05, x + 0.05, y0 + 2.4, z + 0.05, 12);
  g.m(M.corrugated, 0x9aa0a6).quad2([-w - 0.3, y0 + 2.55, 0.4], [w + 0.3, y0 + 2.55, 0.4], [w + 0.3, y0 + 2.3, -d - 0.3], [-w - 0.3, y0 + 2.3, -d - 0.3]);
  paint(g, 0x9a5c34).bx(-w - 0.32, y0 + 2.4, 0.38, w + 0.32, y0 + 2.62, 0.44);
  skin(g, Y.img('mp'), -1.1, y0 + 0.1, -0.35, y0 + 0.66, 0.04, { sag: 0 });
  [0xd8b81c, 0x2a8a48, 0xb3261e, 0x2a5aa8].forEach((c, i) => g.m(S.cloth, c).bx(-1.1 + i * 0.3, y0 + 1.3, -d + 0.06, -0.88 + i * 0.3, y0 + 2.0, -d + 0.1));
  steel(g); stair(g, s * (w + 0.1 + y0 * 1.2), 0, s * (w + 0.1), y0, -1.2, 0.9);
  for (let k = 0; k < 3; k++) { g.gloss(0xa82018).cyl(-1.0 + k * 0.35, 0, 0.3, 0.12, 0.7, 10); g.flat(0x151515).cyl(-1.0 + k * 0.35, 0.7, 0.3, 0.04, 0.12, 8); }
  Y.person(f, -0.4, y0, -0.6, 0, { pose: 'cheer', staff: true }); Y.person(f, 0.6, y0, -0.8, 0, { pose: 'watch', staff: true });
  steel(g).rod([-0.1, y0 + 1.2, -0.3], [0.2, y0 + 2.2, 0.6], 0.02);
  g.m(S.cloth, 0xb8a040).grid(3, 2, (u, v) => [0.2 + u * 0.7, y0 + 1.7 + v * 0.5 - u * 0.15, 0.6 + 0.07 * Math.sin(u * 7)], 1, 1, true);
  Y.blob(f, -w, w, -d, 0, 0.45);
  Y.plot(f, s < 0 ? -w - y0 * 1.2 : -w, s > 0 ? w + y0 * 1.2 : w, -d, 0.4);
  g.f = I;
}

// ---------------------------------------------------------------- framed boards

/** Large hoarding held in a box-truss frame on ballasted legs. */
export function hoarding(Y: Yard, f: Xf, w: number, h: number, y0: number, keys: string[], o: { aspect?: number; legs?: boolean } = {}) {
  const g = Y.g; g.f = f;
  const hw = w / 2, t = 0.4;
  steel(g, ALU);
  for (const x of [-hw - t / 2, hw + t / 2]) {
    truss(g, [x, 0.5, -0.3], [x, y0 + h + t, -0.3], t, t, { bay: 0.7 });
    ballast(g, x, -0.2, -0.5, 1.0, 0.7, 1.4);
    g.flat(ALU, 0.5).bar([x, y0 + h * 0.6, -0.5], [x, 0.4, -2.0], 0.08);
    conc(g).box(x, -0.2, -2.0, 0.8, 0.7, 0.8, 8, 0.7);
  }
  steel(g, ALU);
  truss(g, [-hw, y0 + h + t / 2, -0.3], [hw, y0 + h + t / 2, -0.3], t, t, { bay: 0.8 });
  truss(g, [-hw, y0 - t / 2, -0.3], [hw, y0 - t / 2, -0.3], t, t, { bay: 0.8, faces: 2 });
  const asp = o.aspect ?? 2, n = Math.max(1, Math.round(w / (h * asp))), bw = w / n;
  for (let i = 0; i < n; i++) framed(g, Y.img(keys[i % keys.length]!), -hw + i * bw + 0.08, y0 + 0.08, -hw + (i + 1) * bw - 0.08, y0 + h - 0.08, -0.05);
  // Rear bracing.
  steel(g, 0x70757a);
  for (let i = 0; i <= n * 2; i++) { const x = -hw + (i * bw) / 2; g.bx(x - 0.04, y0, -0.3, x + 0.04, y0 + h, -0.18, 12); }
  Y.blob(f, -hw, hw, -2.2, 0.2, 0.3);
  Y.plot(f, -hw - 0.6, hw + 0.6, -2.4, 0.3);
  g.f = I;
}

/** Low run of framed boards on raking props. */
export function boardRun(Y: Yard, f: Xf, len: number, key: string, y0 = 0.3, h = 1.1) {
  const g = Y.g; g.f = f;
  framed(g, Y.img(key), -len / 2 + 0.08, y0, len / 2 - 0.08, y0 + h, 0);
  steel(g, 0x70757a);
  for (const x of [-len / 2 + 0.5, len / 2 - 0.5]) { g.bar([x, y0 + h * 0.8, -0.12], [x, 0, -1.0], 0.06); g.bar([x, 0, -0.1], [x, y0, -0.1], 0.06); conc(g).box(x, 0, -1.0, 0.5, 0.25, 0.4); steel(g, 0x70757a); }
  Y.blob(f, -len / 2, len / 2, -1, 0, 0.35, 0.3); Y.plot(f, -len / 2, len / 2, -1.2, 0.1, false);
  g.f = I;
}

/** Truss bridge between two towers carrying a long banner. */
export function span(Y: Yard, f: Xf, w: number, y: number, key: string, h = 1.5) {
  const g = Y.g; g.f = f;
  steel(g, ALU);
  truss(g, [-w / 2, y + h + 0.2, -0.3], [w / 2, y + h + 0.2, -0.3], 0.4, 0.4, { bay: 0.8 });
  truss(g, [-w / 2, y - 0.2, -0.3], [w / 2, y - 0.2, -0.3], 0.4, 0.4, { bay: 0.8, faces: 2 });
  const n = Math.max(1, Math.round(w / (h * 8))), bw = w / n;
  for (let i = 0; i < n; i++) framed(g, Y.img(key), -w / 2 + i * bw + 0.06, y + 0.05, -w / 2 + (i + 1) * bw - 0.06, y + h - 0.05, 0);
  g.f = I;
}

/** Feather flag on a weighted foot. */
export function feather(Y: Yard, f: Xf, k: number, h = 4.2) {
  const g = Y.g; g.f = f;
  steel(g, 0x303236).rod([0, 0, 0], [0, h, 0], 0.025, 6);
  g.flat(0x26282b).box(0, 0, 0, 0.5, 0.12, 0.5);
  g.img(Y.img('f' + (k % 6)), 0.1, S.atlas, 0xd8d8d8);
  const P = (u: number, v: number): V => [u * 0.8 * (v > 0.8 ? Math.sqrt(Math.max(0.05, 1 - ((v - 0.8) / 0.2) ** 2)) : 1), h - 3 + v * 3, 0.06 * Math.sin(v * 6 + u * 2)];
  g.grid(2, 6, P); g.grid(2, 6, (u, v) => P(1 - u, v));
  g.f = I;
}
