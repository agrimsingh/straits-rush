// Cladding, glazing, louvres and fittings.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Hole, Kit } from './kit';
import { lamp, M, PGLASS } from './look';
import { on, PH, PW } from './plan';

/** Frame perpendicular to f at s, covering depths d..d+len; faces +s when dir > 0. */
export function across(f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame {
  return dir > 0 ? frameOn(on(f, s, d + len), on(f, s, d)) : frameOn(on(f, s, d), on(f, s, d + len));
}
/** Frame turned by `a` radians about (s, d), with s = 0 at the pivot. */
export function turned(f: HeroFrame, s: number, d: number, a: number): HeroFrame {
  const o = on(f, s, d), c = Math.cos(a), n = Math.sin(a), t: Vec2 = [f.t[0] * c - f.n[0] * n, f.t[1] * c - f.n[1] * n];
  return frameOn(o, [o[0] + t[0], o[1] + t[1]]);
}

export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fseed = (f: HeroFrame) => Math.round(f.o[0] * 3 + f.o[1] * 7 + f.t[0] * 50);

export interface CladO {
  /** Model each panel separately. */ rich?: boolean; nx?: number; ny?: number; worn?: boolean; m?: HeroSurface;
  /** Shaded under cover. */ dim?: boolean;
  /** Deeper folds and more variation between cassettes. */ soft?: boolean;
  /** Sample one unique tile laid over [s0, h0, s1, h1]. */ map?: [number, number, number, number];
}

/** Aluminium cladding over a rectangle, divided into whole panels. Panels meet edge to edge and carry their joints
 * in the texture, which keeps the joints unbroken at chase distance. */
export function clad(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, o: CladO = {}) {
  const W = s1 - s0, H = h1 - h0;
  if (W < 0.02 || H < 0.02) return;
  if (!k.near || !o.rich || W < 0.3 || H < 0.3) { k.use(o.m ?? (o.dim ? M.cladD : M.clad)); k.rect(f, s0, h0, s1, h1, d); return; }
  const nx = o.nx ?? Math.max(1, Math.round(W / PW)), ny = o.ny ?? Math.max(1, Math.round(H / PH)), w = W / nx, h = H / ny;
  const sd = fseed(f) + Math.round(d * 10);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const a = s0 + i * w, b = s0 + (i + 1) * w, c = h0 + j * h, e = h0 + (j + 1) * h;
    const R = (q: number) => hash(sd + q, i + s0, j + h0);
    const r = R(0), worn = (o.worn && j === ny - 1 && r < 0.6) || r < 0.08;
    const tilt = o.soft ? 0.07 : 0.025, ta = (R(3) - 0.5) * tilt, tb = (R(4) - 0.5) * tilt;
    const N = (x: number, y: number): Vec3 => [f.n[0] + f.t[0] * (ta + x), tb + y, f.n[1] + f.t[1] * (ta + x)];
    let U: (s: number, y: number) => Vec2;
    if (o.map) {
      const [m0, n0, m1, n1] = o.map;
      U = (s, y) => [(s - m0) / (m1 - m0), (y - n0) / (n1 - n0)];
      k.use(M.cores[Math.floor(R(5) * M.cores.length)]);
    } else {
      const rows = worn ? 2 : 4, cu = Math.floor(R(1) * 8), cv = Math.floor(R(2) * rows);
      k.use(o.dim ? M.sheetD[Math.floor(R(5) * M.sheetD.length)] : worn ? M.sheetW : M.sheet[Math.floor(R(5) * M.sheet.length)]);
      U = (s, y) => [(cu + (s - a) / w) / 8, (cv + (y - c) / h) / rows];
    }
    const Q = (p: [number, number, number][], n: Vec3) => k.uvq(k.p(f, ...p[0]), k.p(f, ...p[1]), k.p(f, ...p[2]), k.p(f, ...p[3]), p.map(([s, y]) => U(s, y)), n);
    // Folded cassette: its rim sits in the groove and its face stands proud by its own amount.
    const bv = o.soft ? 0.04 : 0.035, z0 = d - (o.soft ? 0.035 : 0.02), z = d + R(6) * (o.soft ? 0.015 : 0.008);
    const O: [number, number, number][] = [[a, c, z0], [b, c, z0], [b, e, z0], [a, e, z0]];
    const I: [number, number, number][] = [[a + bv, c + bv, z], [b - bv, c + bv, z], [b - bv, e - bv, z], [a + bv, e - bv, z]];
    Q(I, N(0, 0));
    const lean = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (let q = 0; q < 4; q++) Q([O[q], O[(q + 1) % 4], I[(q + 1) % 4], I[q]], N(lean[q][0] * 0.25, lean[q][1] * 0.25));
  }
}

/** Cladding around rectangular holes, keeping one continuous panel grid. */
export function cladH(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Hole[], o: CladO = {}) {
  if (!k.near || !o.rich) { k.use(o.m ?? M.clad); k.wall(f, s0, h0, s1, h1, d, holes); return; }
  const hs = holes.filter((q) => q[3] > h0 && q[1] < h1 && q[2] > s0 && q[0] < s1);
  const nx = o.nx ?? Math.max(1, Math.round((s1 - s0) / PW)), ny = o.ny ?? Math.max(1, Math.round((h1 - h0) / PH));
  const cuts = (a: number, b: number, n: number, extra: number[]) => {
    const ex = extra.filter((v) => v > a + 0.05 && v < b - 0.05), out = [a, b, ...ex];
    for (let i = 1; i < n; i++) { const v = a + ((b - a) * i) / n; if (!ex.some((q) => Math.abs(q - v) < 0.4)) out.push(v); }
    return [...new Set(out)].sort((p, q) => p - q);
  };
  const xs = cuts(s0, s1, nx, hs.flatMap((q) => [q[0], q[2]])), ys = cuts(h0, h1, ny, hs.flatMap((q) => [q[1], q[3]]));
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
    const mx = (xs[i] + xs[i + 1]) / 2, my = (ys[j] + ys[j + 1]) / 2;
    if (hs.some((q) => mx > q[0] && mx < q[2] && my > q[1] && my < q[3])) continue;
    clad(k, f, xs[i], ys[j], xs[i + 1], ys[j + 1], d, { ...o, nx: 1, ny: 1 });
  }
}

/** Horizontal panelling laid out along the frame, one tile every `T` metres. */
export function decking(k: Kit, f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, m: HeroSurface, flat: HeroSurface, T: number, down = false) {
  if (s1 - s0 < 0.01 || d1 - d0 < 0.01) return;
  if (k.far || (!k.near && !down)) { k.use(flat); k.floor(f, s0, d0, s1, d1, h, down); return; }
  k.use(m);
  for (let i = Math.floor(s0 / T + 1e-6); i * T < s1 - 1e-6; i++) for (let j = Math.floor(d0 / T + 1e-6); j * T < d1 - 1e-6; j++) {
    const a = Math.max(s0, i * T), b = Math.min(s1, (i + 1) * T), c = Math.max(d0, j * T), e = Math.min(d1, (j + 1) * T);
    if (b - a < 0.01 || e - c < 0.01) continue;
    const U = (s: number, d: number): Vec2 => [s / T - i, 1 - (d / T - j)];
    const A = k.p(f, a, h, e), B = k.p(f, b, h, e), C = k.p(f, b, h, c), Dd = k.p(f, a, h, c);
    if (down) k.uvq(Dd, C, B, A, [U(a, c), U(b, c), U(b, e), U(a, e)], [0, -1, 0]);
    else k.uvq(A, B, C, Dd, [U(a, e), U(b, e), U(b, c), U(a, c)], [0, 1, 0]);
  }
}
export const soffit = (k: Kit, f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number) => decking(k, f, s0, d0, s1, d1, h, M.soffit, M.soffitF, 5.74, true);

/** Clad box in frame coordinates. `skip` lists faces left out: f front, b back, l left, r right. */
export function block(k: Kit, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, o: CladO & { skip?: string; top?: boolean; bottom?: boolean } = {}) {
  const sk = o.skip ?? '';
  if (!sk.includes('f')) clad(k, f, s0, h0, s1, h1, d1, o);
  if (!sk.includes('b')) clad(k, turned(f, s1, d0, Math.PI), 0, h0, s1 - s0, h1, 0, o);
  if (!sk.includes('l')) clad(k, across(f, s0, d0, d1 - d0, -1), 0, h0, d1 - d0, h1, 0, o);
  if (!sk.includes('r')) clad(k, across(f, s1, d0, d1 - d0, 1), 0, h0, d1 - d0, h1, 0, o);
  if (o.top) { k.use(M.deck); k.floor(f, s0, d0, s1, d1, h1); }
  if (o.bottom) soffit(k, f, s0, d0, s1, d1, h0);
}

export interface GlazeO { n?: number; rec?: number; seed: number; lit?: number; kelvin?: number; tint?: Hex; gain?: number; reflect?: number; room?: HeroWindow['room']; blind?: number; frame?: HeroSurface; ends?: boolean; transom?: number; cheap?: boolean }

/** Run of ribbon glazing set back `rec` behind the cladding, with mullions and a low transom. */
export function glaze(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, o: GlazeO) {
  const W = s1 - s0; if (W < 0.1) return;
  const n = o.n ?? Math.max(1, Math.round(W / PW)), w = W / n, rec = o.rec ?? 0.2, r = new Rng(o.seed * 977 + 13);
  const tint = o.tint ?? PGLASS, reflect = o.reflect ?? 0.45, gain = o.gain ?? 0.8, room = o.room ?? 'office-open', kelvin = o.kelvin ?? 4200;
  const lit = o.lit ?? 0.15;
  if (!k.near) {
    k.pane(f, s0, h0, s1, h1, d, { room, tint, lit: 0.6, litShare: Math.max(0.02, lit), kelvin, cell: [Math.max(w, Math.min(W, w * 3)), h1 - h0], bars: [Math.max(1, Math.min(n, 3)), 2], frameColor: '#2e3238', reflect, seed: o.seed, grade: { gain, steady: 0.6, bar: 0.1 } });
    return;
  }
  const g = d - rec;
  if (rec > 0.01) {
    k.use(M.sill); k.floor(f, s0, g, s1, d, h0);
    k.use({ ...M.edge, ao: 0.7 }); k.floor(f, s0, g, s1, d, h1, true);
    if (o.ends) { k.side(f, s0, g, d, h0, h1, 1); k.side(f, s1, g, d, h0, h1, -1); }
  }
  // Rooms of about four bays, lit or dark as a whole.
  const per = n > 6 ? 4 : n, rooms = Math.ceil(n / per);
  for (let q = 0, i = 0; i < n; q++) {
    const cnt = Math.round(((q + 1) * n) / rooms) - i, on = r.chance(lit), lv = on ? +r.range(0.45, 0.8).toFixed(2) : 0;
    const kv = r.chance(0.3) ? r.pick([3200, 3600, 5000]) : kelvin, seed = o.seed * 31 + q, bl = r.chance(o.blind ?? 0.08) ? r.range(0.2, 0.7) : 0;
    const rm = r.chance(0.2) ? 'meeting' : room;
    for (let j = 0; j < cnt; j += 2) {
      const c = Math.min(2, cnt - j), a = s0 + (i + j) * w;
      k.pane(f, a, h0, a + c * w, h1, g, { room: rm, tint, lit: lv, kelvin: kv, seed, depth: 7, reflect: +(reflect + r.range(-0.03, 0.03)).toFixed(2), blind: bl ? +(bl + r.range(-0.08, 0.08)).toFixed(2) : 0, grade: { gain, chroma: 0.3, steady: 0.3, recess: [0, Math.max(0.1, rec)] } });
    }
    i += cnt;
  }
  k.use(o.frame ?? M.mull);
  const mw = 0.032, md = 0.08;
  for (let i = 0; i <= n; i++) {
    const c = Math.min(s1 - mw, Math.max(s0 + mw, s0 + i * w));
    if (o.cheap) k.rect(f, c - mw * 1.3, h0, c + mw * 1.3, h1, g + 0.04); else k.box(f, c - mw, h0, g, c + mw, h1, g + md, 13);
  }
  const tr = h0 + (h1 - h0) * (o.transom ?? 0.32);
  if (o.cheap) { k.rect(f, s0, tr - 0.045, s1, tr + 0.045, g + 0.05); return; }
  k.box(f, s0, tr - 0.028, g, s1, tr + 0.028, g + md * 0.8, 49);
  k.box(f, s0, h0, g, s1, h0 + 0.06, g + md, 17); k.box(f, s0, h1 - 0.06, g, s1, h1, g + md, 33);
}

/** Recessed louvre with modelled blades. */
export function louvre(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, m: HeroSurface = M.slat, rec = 0.12, pitch = 0.14, cheap = false) {
  if (!k.near || cheap) { k.use({ ...M.louvre, tint: m.tint }); k.rect(f, s0, h0, s1, h1, k.near ? d - rec : d); if (k.near) { k.use(M.edge); k.reveal(f, s0, h0, s1, h1, d - rec, d); } return; }
  k.use({ ...M.edge, ao: 0.75 }); k.reveal(f, s0, h0, s1, h1, d - rec, d);
  k.use(M.void); k.rect(f, s0, h0, s1, h1, d - rec);
  k.use(m);
  const n = Math.max(2, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n, a = d - rec, b = d - 0.03;
  for (let i = 0; i < n; i++) {
    const y = h0 + i * p;
    k.quad(k.p(f, s0, y + p * 0.1, b), k.p(f, s1, y + p * 0.1, b), k.p(f, s1, y + p * 0.95, a), k.p(f, s0, y + p * 0.95, a));
    k.quad(k.p(f, s0, y + p * 0.8, a), k.p(f, s1, y + p * 0.8, a), k.p(f, s1, y + p * 0.1, b), k.p(f, s0, y + p * 0.1, b));
  }
  const cols = Math.max(1, Math.round((s1 - s0) / PW));
  for (let i = 1; i < cols; i++) { const c = s0 + ((s1 - s0) * i) / cols; k.box(f, c - 0.03, h0, a, c + 0.03, h1, d - 0.02, 13); }
}

/** Thin metal coping along a parapet top. */
export function coping(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, t = 0.3) {
  if (!k.near) return;
  k.use(M.coping); k.box(f, s0 - 0.02, h - 0.04, d - t, s1 + 0.02, h + 0.05, d + 0.03, 61);
}

export function downlight(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, p = 0, col: Hex = '#ffd6a8', range = 8) {
  if (!k.near) return;
  k.use(lamp(col, 1.3, '#b8b6b0')); k.lathe2(f, s, d, [[0.001, ceil - 0.03], [0.13, ceil - 0.02], [0.14, ceil]], 8);
  if (p) k.light(k.p(f, s, ceil - 0.8, d), col, p, range, [0, -1, 0], 1.15);
}

export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  k.use({ mat: 'paint', tint: '#d8d8d4', rough: 0.5 }); k.box(f, s - 0.02, h - 0.02, d, s + 0.02, h + 0.02, d + 0.15, 60);
  const g = turned(f, s, d + 0.2, 0.5); k.soft(g, -0.05, h - 0.05, -0.12, 0.05, h + 0.05, 0.12, 0.02, 63);
  k.use(M.void); k.rect(g, -0.03, h - 0.03, 0.03, h + 0.03, 0.125);
}
