// Foreground pieces a tenant sets out: on the walkway, across the shop line and just inside it.
import { matId } from '../../core/facade';
import { Rng, clamp, hexToRgb, mixHex, rgbToHex, shadeHex } from '../../core/geom';
import { scanCode } from '../../core/scans';
import type { Scan } from '../../core/scans';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Hex, Material, Vec3 } from '../../core/types';
import { BAY_PATTERN, bayState, litProfile } from '../../rooms/pin';
import { LIVE, lightFor, liveRooms, roomGain, roomWarm } from './backdrop';
import { roomLevel } from './tones';
import { ROUTE_REACH, nearestRoute } from './budget';
import { scanFor } from './draw';
import type { Pen } from './draw';
import { emit, lum } from './style';

const SHELL = F_FRONT | F_LEFT | F_RIGHT | F_TOP, SIDES = F_FRONT | F_LEFT | F_RIGHT, ALL = SHELL | F_BACK;
const GOODS: Hex[][] = [
  ['#8a4a3e', '#a88a58', '#4e6074', '#b8b0a0', '#5e6e54'], ['#9a6a48', '#b8ac94', '#6e3e38', '#56686a', '#a88a5a'],
  ['#56687e', '#b4b0a6', '#8a5e66', '#b09a60', '#6a7a6a'], ['#7a5a46', '#b0a48e', '#5a6658', '#96805a', '#464a54'],
];
const DISH: Hex[] = ['#b8743a', '#9a4a2a', '#c8a060', '#7a8a48', '#a85a30', '#c89a58'];
const MENU_HEAD: Record<string, string> = { cafe: 'COFFEE', bar: 'DRINKS', pub: 'BEER', drinks: 'DRINKS', dessert: 'DESSERT', bakery: 'FRESH', spa: 'MASSAGE', beauty: 'BEAUTY', hairdresser: 'SALON', fitness: 'CLASSES', travel: 'TOURS' };
export const MENU_WORDS = [...new Set(Object.values(MENU_HEAD)), 'MENU'];

/** Scale a colour in linear light. */
export function scaleHex(c: Hex, k: number | [number, number, number]): Hex {
  const v = hexToRgb(c), m = typeof k === 'number' ? [k, k, k] : k, f = (i: number) => 255 * Math.min(1, (v[i] / 255) ** 2.2 * m[i]) ** (1 / 2.2);
  return rgbToHex(f(0), f(1), f(2));
}
/** Lift saturation a little; dimming and the night glow both grey colours out. */
function richer(c: Hex): Hex {
  const v = hexToRgb(c), l = (v[0] + v[1] + v[2]) / 3, f = (i: number) => clamp(l + (v[i] - l) * 1.35, 0, 255);
  return rgbToHex(f(0), f(1), f(2));
}
/** Share of the colour kept in vertices of live bays, as in the furnished bays. */
const ROOMY = 0.6;

/** Drawing helper in a local frame whose origin is on the floor. */
export class Kit {
  fr: Frame; r: Rng; fine: boolean; light: Hex;
  /** lit to match a real room */ live: boolean;
  private level = 1; private st: number[] = []; private warm = 0.5; private profile = 0; private rows = 0;
  constructor(public P: Pen, public inside = false, open = true) {
    const T = P.L.tenant;
    this.fr = { ...P.fr, y: P.fr.y + P.h0 }; this.r = new Rng(T.seed ^ (inside ? 0x51 : 0x77));
    this.fine = P.tier > 1; this.light = lightFor(T.warm);
    this.live = inside && liveRooms();
    if (this.live) {
      this.level = roomGain(P.L, open) * roomLevel(T.room); this.warm = roomWarm(P.L); this.profile = litProfile(T.room);
      const keep = P.g.save(); this.st = P.g.light('#ffffff', 1).save(); P.g.restore(keep);
    }
  }
  private bake(col: Hex, code: number, gain: number, scan = 127) {
    const c = hexToRgb(col), st = bayState(this.st, code, gain, this.warm, scan, this.profile);
    st[2] = Math.min(255, c[0]); st[3] = Math.min(255, c[1]); st[4] = Math.min(255, c[2]);
    this.g.restore(st);
  }
  private get power() { return (LIVE.hall * (0.35 + 0.65 * this.level)) / (0.72 * 0.72); }
  /** Goods or a board drawn by the bay shader over quad a, b, c, d. Live bays only. */
  goods(kind: keyof typeof BAY_PATTERN, col: Hex, q: [Vec3, Vec3, Vec3, Vec3], k = 1.15) {
    this.bake(shadeHex(col, ROOMY * k), BAY_PATTERN[kind], this.power);
    const w = Math.hypot(q[1][0] - q[0][0], q[1][2] - q[0][2]), row = (this.rows++ % 40) * 2, u = q[0][0] + q[0][2];
    this.g.quad(this.at(...q[0]), this.at(...q[1]), this.at(...q[2]), this.at(...q[3]), undefined, [u, row, u + w, row, u + w, row + 1, u, row + 1]);
    return this;
  }
  /** Colour a modelled surface takes to sit beside the same colour in the room image. */
  tone(col: Hex): Hex {
    if (!this.live) return shadeHex(mixHex(col, this.light, 0.12), 0.72);
    return shadeHex(richer(col), ROOMY);
  }
  get g() { return this.P.g; }
  /** Surface lit by the shop. */
  m(mat: Material, col: Hex, k = 1, scan?: Scan) {
    const L = this.P.L, on = L.on && L.spill > 0;
    if (this.live) {
      // shaded with the furnished bays, so these share their daylight and night levels
      const sc = scan ?? scanFor(mat, col);
      this.bake(shadeHex(richer(col), ROOMY * k), matId(mat), this.power, sc ? scanCode(sc) : 127);
    } else if (this.inside) this.g.surf({ mat, color: shadeHex(mixHex(col, this.light, 0.12), 0.72), scan: scan ?? scanFor(mat, col), ao: 0.6, indoor: true, glow: on ? 1.5 * k * L.tenant.gain : 0.4 });
    else this.g.surf({ mat, color: col, scan: scan ?? scanFor(mat, col), ao: this.P.ao, glow: on ? Math.min(0.3, emit(col, 0.03 * k * L.spill)) : 0 });
    return this;
  }
  /** Backlit panel. */
  lit(col: Hex, k = 0.3) {
    const L = this.P.L;
    if (this.live) {
      this.bake(col, BAY_PATTERN.lamp, clamp(0.25 + k * 1.6, 0.25, 0.8));
      return this;
    }
    this.g.surf({ mat: 'paint', color: col, scan: 'none', glow: L.on ? emit(col, k * Math.min(1.2, L.spill)) : 0 });
    return this;
  }
  at(x: number, y: number, z: number) { return at(this.fr, x, y, z); }
  box(a: number, b: number, z0: number, c: number, t: number, z1: number, faces = SHELL) { const v = this.g.vertexCount; this.g.box(this.fr, a, b, z0, c, t, z1, faces, 0.85); return this.form(v); }
  /** Bake top light into the tint of vertices since v0, so form survives the flat night glow. */
  private form(v0: number) {
    if (!this.live) return this;
    const g = this.g, { tint: C, nrm: N, pos: Q, kind: K } = g.raw(), f = this.P.fr;
    for (let v = v0; v < g.vertexCount; v++) {
      if (K[v * 4] !== 4 || (K[v * 4 + 1] & 63) >= 32) continue;
      const nx = N[v * 4] / 127, ny = N[v * 4 + 1] / 127, nz = N[v * 4 + 2] / 127;
      const face = nx * f.nx + nz * f.nz, side = nx * f.tx + nz * f.tz, y = Q[v * 3 + 1] - this.fr.y;
      const k = clamp(0.86 + 0.2 * ny + 0.08 * face + 0.08 * side, 0.6, 1.06) * (0.78 + 0.22 * clamp(y / 0.9, 0, 1));
      for (let i = 0; i < 3; i++) C[v * 4 + i] = Math.min(255, C[v * 4 + i] * k);
    }
    return this;
  }
  rect(a: number, b: number, c: number, t: number, z: number) { this.g.rect(this.fr, a, b, c, t, z); return this; }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3) { const v = this.g.vertexCount; this.g.quad(this.at(...a), this.at(...b), this.at(...c), this.at(...d)); return this.form(v); }
  /** Quad of the current surface whose corners take their own colour and shade. */
  graded(q: Vec3[], col: Hex[], k: number[]) {
    const g = this.g, v0 = g.vertexCount, st = g.save();
    g.quad(this.at(...q[0]), this.at(...q[1]), this.at(...q[2]), this.at(...q[3]), k.map((s) => 0.6 + 0.4 * s) as [number, number, number, number]);
    if (g.vertexCount - v0 === 4) {
      const C = g.raw().tint;
      for (let i = 0; i < 4; i++) { const c = hexToRgb(scaleHex(this.tone(col[i]), k[i])); C[(v0 + i) * 4] = c[0]; C[(v0 + i) * 4 + 1] = c[1]; C[(v0 + i) * 4 + 2] = c[2]; }
    }
    g.restore(st);
    return this;
  }
  /** Quad visible from both sides. */
  card(a: Vec3, b: Vec3, c: Vec3, d: Vec3) { this.quad(a, b, c, d); return this.quad(b, a, d, c); }
  post(x: number, y: number, z: number, r: number, h: number, r1 = r, seg = 6, cap = false) { const q = this.at(x, y, z), v = this.g.vertexCount; this.g.cyl(q[0], q[1], q[2], r, h, seg, r1, cap); return this.form(v); }
  rod(a: Vec3, b: Vec3, r = 0.018) { this.g.beam(this.at(...a), this.at(...b), r, 3); return this; }
  /** Thin upright, two crossed cards. */
  leg(x: number, b: number, t: number, z: number, w = 0.02) {
    if (this.fine) return this.rod([x, b, z], [x, t, z], w);
    this.rect(x - w, b, x + w, t, z); return this.quad([x, b, z + w], [x, b, z - w], [x, t, z - w], [x, t, z + w]);
  }
  /** Flat disc facing +z. */
  disc(x: number, y: number, z: number, rx: number, ry = rx, n = 8) {
    const f = this.fr, c = this.at(x, y, z), i0 = this.g.vtx(c[0], c[1], c[2], f.nx, 0, f.nz, x, y);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, u = x + Math.cos(a) * rx, v = y + Math.sin(a) * ry, q = this.at(u, v, z);
      this.g.vtx(q[0], q[1], q[2], f.nx, 0, f.nz, u, v);
      this.g.tri(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % n));
    }
    return this;
  }
  /** Run fn in a frame at (x, z) turned by `ang` radians toward +x. */
  in(x: number, z: number, ang: number, fn: () => void) {
    const keep = this.fr, o = this.at(x, 0, z), e = this.at(x + Math.cos(ang), 0, z - Math.sin(ang));
    this.fr = frameBetween([o[0], o[2]], [e[0], e[2]], keep.y);
    fn(); this.fr = keep;
  }
  text(t: string, a: number, b: number, c: number, d: number, z: number, fg: Hex, k = 0.4) {
    // fixed aspect, so every board shares one atlas entry
    const w = Math.min(c - a, (d - b) * 4), h = w / 4, x = (a + c) / 2, y = (b + d) / 2;
    this.g.sign(this.fr, x - w / 2, y - h / 2, x + w / 2, y + h / 2, z, { text: t, face: 'bold', fg, glow: this.P.L.on ? emit(fg, k) : 0, cutout: true });
  }
}

const brand = (P: Pen): Hex => (lum(P.L.bg) > 0.6 ? P.L.fg : P.L.bg);
const stock = (P: Pen) => GOODS[P.L.tenant.seed % GOODS.length];

/** Printed menu: a heading over pictured dishes and price lines. */
export function menuFace(K: Kit, a: number, b: number, c: number, t: number, z: number, head = true) {
  const P = K.P, dark = P.L.scheme === 'nightlife' || P.L.scheme === 'boutique' || (P.L.urban && P.L.tenant.seed % 2 === 0);
  const w = c - a, h = t - b, e = 0.006, bg = dark ? '#2a2a28' : '#e0d8c6', acc = brand(P);
  K.lit(bg, dark ? 0.02 : 0.16).rect(a, b, c, t, z);
  let top = t - 0.04;
  if (head) {
    const hh = Math.min(0.2, h * 0.2);
    K.lit(acc, 0.12).rect(a, t - hh, c, t, z + e);
    K.text(MENU_HEAD[P.L.cat] ?? 'MENU', a + 0.04, t - hh + 0.03, c - 0.04, t - 0.03, z + e * 2, '#f0e8d8');
    top = t - hh - 0.04;
  }
  if (K.live && P.L.food) {
    const n = clamp(Math.round((top - b) / 0.6), 1, 3), hh = (top - b) / n;
    for (let j = 0; j < n; j++) { const y = b + j * hh; K.goods('board', acc, [[a, y, z + e], [c, y, z + e], [c, y + hh, z + e], [a, y + hh, z + e]], 1.6); }
    return;
  }
  const food = P.L.food, cols = w > 0.75 ? 2 : 1, rows = clamp(Math.floor((top - b) / 0.3), 1, K.fine ? 4 : 2), cw = w / cols, ch = (top - b - 0.04) / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = a + cw * (i + (cols > 1 ? 0.5 : 0.3)), y = top - ch * (j + (cols > 1 ? 0.42 : 0.5)), rr = Math.min(cw * (cols > 1 ? 0.36 : 0.22), ch * 0.36, liveRooms() ? 0.1 : 1);
    if (food) {
      K.lit(dark ? '#cfc8b8' : '#f4f0e6', 0.2).disc(x, y, z + e, rr, rr * 0.85, K.fine ? 10 : 7);
      K.lit(DISH[(i + j * 2 + P.L.tenant.seed) % DISH.length], 0.16).disc(x, y, z + e * 2, rr * 0.68, rr * 0.56, K.fine ? 8 : 6);
    } else K.lit(mixHex(acc, '#d8c8b0', 0.5), 0.14).rect(x - rr, y - rr, x + rr, y + rr, z + e);
    K.lit(dark ? '#c8c0b0' : '#4a4440', dark ? 0.15 : 0.02);
    if (cols > 1) K.rect(x - rr, y - rr - 0.07, x + rr * 0.6, y - rr - 0.04, z + e);
    else for (let k = 0; k < 2; k++) K.rect(a + w * 0.56, y + 0.02 - k * 0.08, a + w * (k ? 0.8 : 0.92), y + 0.05 - k * 0.08, z + e);
  }
}

/** Standing menu board on a weighted foot. */
function lectern(K: Kit, tall: boolean) {
  const w = tall ? 0.34 : 0.28, b = tall ? 0.25 : 0.75, t = tall ? 1.75 : 1.4;
  K.m('metal', '#2e2e30').box(-w - 0.03, b - 0.03, -0.06, w + 0.03, t + 0.03, 0, ALL);
  K.box(-0.25, 0, -0.22, 0.25, 0.06, 0.18);
  if (!tall) K.box(-0.03, 0.06, -0.06, 0.03, b, 0, SIDES | F_BACK);
  menuFace(K, -w, b, w, t, 0.006);
}

function aframe(K: Kit) {
  const w = 0.3, t = 1.0;
  K.m('timber', '#5a4030');
  K.quad([-w, 0, 0.22], [w, 0, 0.22], [w, t, 0], [-w, t, 0]); K.quad([w, 0, -0.22], [-w, 0, -0.22], [-w, t, 0], [w, t, 0]);
  const z = (y: number, e = 0.008) => 0.22 * (1 - y / t) + e, band = (a: number, b: number, c: number, d: number, e?: number) => K.quad([a, b, z(b, e)], [c, b, z(b, e)], [c, d, z(d, e)], [a, d, z(d, e)]);
  K.lit('#2c302e', 0.02); band(-w + 0.05, 0.22, w - 0.05, t - 0.06);
  K.lit(mixHex(brand(K.P), '#e0d0b0', 0.5), 0.15); band(-0.2, 0.76, 0.2, 0.88, 0.014);
  K.lit('#c8c4b8', 0.12);
  for (let i = 0; i < (K.fine ? 5 : 3); i++) { const y = 0.32 + i * (K.fine ? 0.08 : 0.13); band(-0.18, y, i % 2 ? 0.08 : 0.17, y + 0.03, 0.014); }
}

function chair(K: Kit, x: number, dir: number, col: Hex) {
  K.m('paint', col);
  K.box(x - 0.2, 0.42, -0.2, x + 0.2, 0.46, 0.2, ALL);
  const bx = x + dir * 0.2;
  K.card([bx, 0.46, -0.19], [bx, 0.46, 0.19], [bx + dir * 0.06, 0.86, 0.19], [bx + dir * 0.06, 0.86, -0.19]);
  K.m('metal', '#3a3836');
  for (const [u, v] of K.fine ? [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]] : [[-0.17, 0.17], [0.17, 0.17], [0, -0.17]]) K.leg(x + u, 0, 0.42, v, 0.016);
}

/** Café table with two chairs. */
function tableSet(K: Kit, x: number, z: number) {
  const T = K.P.L.tenant, casual = /kopi|zichar|noodle|indian/.test(T.room), top = casual ? '#cfc8b8' : T.seed % 2 ? '#7a5a40' : '#c8c2b6';
  const seg = K.fine ? 14 : 10;
  K.m(casual ? 'stone' : 'timber', top, 1.1).post(x, 0.71, z, 0.36, 0.04, 0.36, seg, true);
  K.m('metal', '#34322f').post(x, 0, z, 0.035, 0.71, 0.035, 5).post(x, 0, z, 0.22, 0.05, 0.06, 8);
  if (casual && !K.P.L.urban) {
    K.m('paint', T.accent);
    for (const d of [-0.62, 0.62]) K.post(x + d, 0, z, 0.17, 0.45, 0.13, K.fine ? 10 : 7, true);
  } else for (const d of [-1, 1]) chair(K, x + d * 0.62, d, T.accent);
  if (K.fine || K.P.route) {
    K.m('paint', '#e4e0d6').post(x - 0.14, 0.75, z + 0.05, 0.1, 0.015, 0.12, 8, true).post(x + 0.15, 0.75, z - 0.06, 0.035, 0.1, 0.04, 6, true);
  }
}
export function tableAt(K: Kit, x: number, z: number) { K.in(x, z, 0, () => tableSet(K, 0, 0)); }

/** Low display table of goods, grouped by kind. */
export function goodsStand(K: Kit, w: number, tiers = 3) {
  const kwa = K.P.L.tenant.room === 'bak-kwa', cols = kwa ? ['#8a2a1c', '#b08040', '#a03a24', '#c8a878', '#7a2a20'] : stock(K.P), books = K.P.L.cat === 'books', h = w / 2, top = 0.7;
  K.m(kwa ? 'paint' : 'timber', kwa ? '#8a2a22' : '#5a4638').box(-h, 0.12, -0.28, h, top, 0.28, ALL);
  if (kwa) K.m('metal', '#b89048').rect(-h, top - 0.12, h, top - 0.06, 0.286);
  K.m('timber', '#3a2e26').box(-h + 0.06, 0, -0.22, h - 0.06, 0.12, 0.22, SIDES);
  const rows = Math.min(tiers, 2), d = 0.52 / rows;
  for (let j = 0; j < rows; j++) {
    const y = top + j * 0.16, z = 0.26 - j * d;
    if (j) K.m('timber', '#4e3c30').box(-h + 0.03, top, -0.26, h - 0.03, y, z);
    if (K.live) {
      const u = -h + 0.03, v = h - 0.03, col = cols[(j * 2) % cols.length];
      if (books) K.goods('books', col, [[u, y, z - 0.05], [v, y, z - 0.05], [v, y + 0.22, z - 0.05], [u, y + 0.22, z - 0.05]]);
      else K.goods(K.P.L.tenant.room === 'optician' ? 'eyewear' : 'trays', col, [[u, y + 0.01, z], [v, y + 0.01, z], [v, y + 0.15, z - d + 0.02], [u, y + 0.15, z - d + 0.02]], 1.35);
      continue;
    }
    if (liveRooms() && !books) {
      // shallow trays heaped with small pieces
      const m = clamp(Math.round(w / 0.4), 2, K.fine ? 5 : 3), tw = (w - 0.06) / m;
      K.m('timber', '#8a6a4a').box(-h + 0.02, y, z - d + 0.02, h - 0.02, y + 0.05, z - 0.01);
      for (let i = 0; i < m; i++) {
        const u = -h + 0.03 + i * tw + 0.02, v = u + tw - 0.04, col = cols[(i + j * 2) % cols.length], zf = z - 0.03, zb = z - d + 0.04, yb = y + 0.05;
        K.m('paint', shadeHex(col, 0.8)).quad([u, yb, zf], [v, yb, zf], [v, yb + 0.1, zb], [u, yb + 0.1, zb]);
        // small pieces lying on the heap
        K.m('paint', shadeHex(col, 1.2));
        const q = K.fine ? 4 : 3;
        for (let e = 0; e < q * 2; e++) {
          const cw = (v - u) / q, x = u + cw * (e % q) + 0.01, t0 = (e < q ? 0.08 : 0.54) + ((e + i) % 2) * 0.06, t1 = t0 + 0.3;
          const Y = (t: number) => yb + 0.1 * t + 0.012, Z = (t: number) => zf + (zb - zf) * t;
          K.quad([x, Y(t0), Z(t0)], [x + cw - 0.025, Y(t0), Z(t0)], [x + cw - 0.025, Y(t1), Z(t1)], [x, Y(t1), Z(t1)]);
        }
      }
      continue;
    }
    const n = clamp(Math.round(w / (books ? 0.06 : 0.13)), 4, K.fine ? (books ? 18 : 12) : books ? 10 : 7), s = (w - 0.06) / n;
    for (let i = 0; i < n; i++) {
      const u = -h + 0.03 + i * s, grp = Math.floor(i / 3), hh = (books ? 0.18 : 0.1) + ((grp * 7 + j) % 3) * 0.03 + K.r.range(0, 0.03);
      const col = shadeHex(cols[((books ? i : grp) + j * 2) % cols.length], 0.9 + (i % 2) * 0.12);
      K.m('paint', col).box(u + 0.008, y, z - d + 0.04, u + s - 0.008, y + hh, z - 0.02, K.fine || i % 3 === 0 || i % 3 === 2 ? SHELL : F_FRONT | F_TOP);
    }
  }
}

/** Rail of hanging clothes. */
export function clothesRail(K: Kit, w: number) {
  const h = w / 2, cols = K.P.L.scheme === 'podium' || K.P.L.scheme === 'boutique' ? GOODS[3] : stock(K.P);
  K.m('metal', '#8a8c8e');
  for (const x of [-h, h]) { K.leg(x, 0, 1.6, 0, 0.02); K.box(x - 0.02, 0, -0.25, x + 0.02, 0.04, 0.25); }
  K.box(-h, 1.58, -0.02, h, 1.62, 0.02, ALL | F_BOTTOM);
  const n = clamp(Math.round(w / 0.13), 4, K.fine ? 12 : 7);
  for (let i = 0; i < n; i++) {
    const x = -h + 0.1 + ((w - 0.2) * i) / (n - 1), low = 0.65 + ((i * 7) % 3) * 0.12, col = cols[Math.floor(i / 2) % cols.length];
    K.m('fabric', shadeHex(col, 0.9 + (i % 2) * 0.12));
    K.card([x, low, 0.2], [x, low, -0.2], [x, 1.52, -0.24], [x, 1.52, 0.24]);
    K.rect(x - 0.05, low, x + 0.05, 1.5, 0.21);
  }
}

function flowers(K: Kit, w: number) {
  const bloom = ['#b84a50', '#d8b040', '#e0dcd0', '#c87a90', '#d07a40'], n = clamp(Math.round(w / 0.36), 2, K.fine ? 6 : 4);
  K.m('timber', '#6a5040').box(-w / 2, 0, -0.3, w / 2, 0.35, 0);
  for (let i = 0; i < n; i++) {
    const back = i % 2, x = -w / 2 + (w * (i + 0.5)) / n, y = back ? 0.35 : 0, z = back ? -0.15 : 0.16;
    K.m('metal', '#7a8084').post(x, y, z, 0.11, 0.3, 0.15, 7);
    const q = K.at(x, y + 0.42, z);
    K.m('foliage', '#4a6a34'); K.g.blob(q[0], q[1], q[2], 0.19, 0.14, 0.19, 6, 0.2, i);
    K.m('paint', bloom[(i + K.P.L.tenant.seed) % 5], 1.3); K.g.blob(q[0], q[1] + 0.08, q[2], 0.16, 0.1, 0.16, 6, 0.3, i + 3);
  }
}

function pot(K: Kit, x: number, z: number, k = 1) {
  const P = K.P, col = ['#7a746a', '#9a5e44', '#4e4c4a'][P.L.tenant.seed % 3];
  K.m('clay', col).post(x, 0, z, 0.17 * k, 0.48 * k, 0.24 * k, K.fine ? 12 : 8);
  K.m('concrete', '#3a3028').post(x, 0.44 * k, z, 0.22 * k, 0.01, 0.22 * k, 8, true);
  P.leaves(x, P.h0 + 0.44 * k, z, 0.4 * k, 0.8 * k, K.fine ? 22 : 11, '#4a6a32', 0.08 * P.L.spill);
}

/** Pendant lamp hanging from `top`. */
export function pendant(K: Kit, x: number, y: number, z: number, top: number) {
  const seg = K.fine ? 12 : 8, col = K.P.L.tenant.seed % 2 ? '#3a4a40' : '#a88a50';
  K.m('metal', '#2a2a2a').leg(x, y + 0.16, top, z, 0.01);
  K.m('metal', col).post(x, y, z, 0.2, 0.17, 0.05, seg);
  if (K.P.L.on) { K.g.light(K.light, K.live ? 0.9 : 1.6, true); K.post(x, y - 0.03, z, 0.17, 0.04, 0.19, seg); }
}

/** Round paper lantern. */
export function lantern(K: Kit, x: number, y: number, z: number, top: number, col: Hex) {
  const q = K.at(x, y, z), on = K.P.L.on;
  K.g.surf({ mat: 'fabric', color: col, glow: on ? emit(col, 0.3) : 0 });
  K.g.blob(q[0], q[1], q[2], 0.22, 0.2, 0.22, K.fine ? 12 : 8);
  K.m('metal', '#a08040').post(x, y - 0.36, z, 0.025, 0.18, 0.02, 4).leg(x, y + 0.18, top, z, 0.012);
}

/** Direction along the front (+1 or -1) that faces oncoming drivers, or 0 away from the routes. */
export function oncoming(P: Pen) {
  if (!P.route) return 0;
  const f = P.f, [d, ux, uz] = nearestRoute(f.center[0], f.center[2], ROUTE_REACH * 1.5), along = ux * f.t[0] + uz * f.t[1];
  return d < ROUTE_REACH * 1.5 && Math.abs(along) > 0.4 ? (along > 0 ? -1 : 1) : 0;
}

/** Set the tenant's pieces out on the walkway. */
export function apron(P: Pen) {
  const { f, L } = P, T = L.tenant, H = P.host;
  // near the player most bare fronts get one piece out front
  const extra = T.apron === 'plain' && P.deep && !L.hotel && (T.seed >>> 6) % 4 !== 0;
  const set = extra ? (L.food ? 'menu' : 'planters') : T.apron;
  if (set === 'plain' || !L.on || P.q < 2 || (H && H.shell)) return;
  if (P.tier === 0) return;
  const arcade = f.recess > 1.2, e = P.part.edges[f.edge];
  // depth of walkway available
  let depth = arcade ? Math.min(f.recess - 0.5, (H?.back ?? f.recess) + 0.3) : e && e.ctx.roadClass >= 3 ? Math.min(1.0, e.ctx.road - 1.5) : 1.0;
  if (!arcade && P.p.kit === 'glass') depth = 0;
  if (depth < 0.8) return;
  const spans: [number, number][] = [];
  P.sides((a, c) => { if (c - a > 0.9) spans.push([a + 0.1, c - 0.1]); });
  spans.sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
  if (!spans.length) return;
  const face = oncoming(P) || T.side, turn = face * 0.9;
  const K = new Kit(P), max = !extra && (P.tier > 1 || P.route) ? 2 : 1;
  const free = (x: number, hw: number, z: number, hd: number) => !H?.blocked(x - hw, 0.85, z - hd, x + hw, 1.7, z + hd);

  const draw = () => {
    let n = 0;
    for (const [a, c] of spans) {
      if (n >= max + (set === 'tables' ? 1 : 0)) break;
      const w = c - a, outer = a < P.da ? a + 0.45 : c - 0.45, inner = a < P.da ? c - 0.4 : a + 0.4, mid = (a + c) / 2;
      const kind = n && set === 'menu' ? 'planters' : set;
      switch (kind) {
        case 'menu':
          // beside a furnished bay a low A-frame stands at the edge of the opening, where it reads from every side
          if (liveRooms()) { if (free(outer, 0.35, 0.5, 0.3)) K.in(outer, 0.5, turn * 0.6, () => aframe(K)); break; }
          if (free(inner, 0.35, 0.55, 0.3)) K.in(inner, 0.55, turn, () => (T.seed % 3 && depth > 0.9 ? lectern(K, T.seed % 3 === 1) : aframe(K))); break;
        case 'tables':
          if (w >= 1.8 && depth >= 1.1) {
            const k = clamp(Math.floor(w / 2.1), 1, K.fine ? 3 : 2);
            for (let i = 0; i < k; i++) { const x = a + (w * (i + 0.5)) / k; if (free(x, 0.8, 0.65, 0.4)) tableAt(K, x, 0.65); }
          } else if (free(inner, 0.3, 0.5, 0.3)) K.in(inner, 0.5, turn, () => aframe(K));
          break;
        case 'goods': { const s = Math.min(w, 1.8); if (free(mid, s / 2, 0.5, 0.3)) K.in(mid, 0.5, 0, () => goodsStand(K, s, K.fine ? 3 : 2)); break; }
        case 'racks': { const s = Math.min(w, 1.6); if (free(mid, s / 2, 0.5, 0.28)) K.in(mid, 0.5, 0, () => clothesRail(K, s)); break; }
        case 'flowers': { const s = Math.min(w, 1.8); if (free(mid, s / 2, 0.5, 0.3)) K.in(mid, 0.5, 0, () => flowers(K, s)); break; }
        case 'planters': if (free(outer, 0.3, 0.45, 0.3)) pot(K, outer, 0.45, 1.15); break;
        default: break;
      }
      n++;
    }
    if (K.fine && (T.apron === 'tables' || T.apron === 'goods')) {
      const [a, c] = spans[0], x = a < P.da ? Math.max(0.4, a - 0.1) : Math.min(f.width - 0.4, c + 0.1);
      if (depth > 1.8 && free(x, 0.3, depth - 0.4, 0.3)) K.in(x, depth - 0.4, turn, () => aframe(K));
    }
  };
  P.infill('door', draw);
}
