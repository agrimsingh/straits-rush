// Trade-specific fit-outs for the open shops the kit draws itself.
import { clamp, hexToRgb, mixHex, shadeHex } from '../../core/geom';
import { subFrame } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Material } from '../../core/types';
import { across, fq, fv, hash, quadI } from './draw';

export type Fit = 'kopi' | 'cafe' | 'dining' | 'bar' | 'bakery' | 'textile' | 'pottery' | 'provisions' | 'gallery' | 'salon' | 'jewel' | 'office' | 'herbs';

const BY_CAT: Record<string, Fit> = {
  bar: 'bar', pub: 'bar', nightclub: 'bar', bakery: 'bakery', dessert: 'bakery', kopitiam: 'kopi', 'food-court': 'kopi', 'fast-food': 'kopi', cafe: 'cafe', drinks: 'cafe',
  clothes: 'textile', tailor: 'textile', shoes: 'textile', home: 'pottery', gift: 'pottery', florist: 'pottery', antiques: 'pottery',
  gallery: 'gallery', jewelry: 'jewel', goldsmith: 'jewel', watches: 'jewel', pawnshop: 'jewel', furniture: 'pottery',
  bank: 'office', 'money-changer': 'office', travel: 'office', hotel: 'office', hostel: 'office', community: 'office', services: 'office', dentist: 'office', supermarket: 'provisions', 'department-store': 'provisions', hairdresser: 'salon', beauty: 'salon', spa: 'salon', optician: 'jewel', clinic: 'office', fitness: 'salon',
  convenience: 'provisions', books: 'provisions', pharmacy: 'provisions', tcm: 'herbs', electronics: 'provisions', 'food-shop': 'provisions', toys: 'provisions', variety: 'provisions', market: 'provisions',
};

export function fitOf(cat: string, name: string, food: boolean, seed: number, quay: boolean): Fit {
  const t = `${cat} ${name}`.toLowerCase();
  if (/ceramic|pottery/.test(t)) return 'pottery';
  if (/textile|fabric|batik/.test(t)) return 'textile';
  if (/jewel|goldsmith|\bgold\b|\bjade\b|pawn|金莊|金庄|金舖|當|珠宝|珠寶/.test(t)) return 'jewel';
  if (/bbq|barbecue|dakgalbi|galbi/.test(t)) return 'dining';
  if (BY_CAT[cat]) return BY_CAT[cat];
  if (/herbal|medical hall|藥行|药行|蔘|参茸/.test(t)) return 'herbs';
  if (/\bbar\b|\bpub\b|tavern|brewery|wine|cocktail|nightclub/.test(t)) return 'bar';
  if (/bakery|bake|cake|patisserie|dessert|pastry|kueh|kuih|餅/.test(t)) return 'bakery';
  if (/kopi|coffee shop|toast|kaya|hawker|noodle|茶室|咖啡/.test(t)) return 'kopi';
  if (/cafe|café|coffee|espresso|drinks|\btea\b/.test(t)) return 'cafe';
  if (food || /restaurant|kitchen|bistro|grill|ramen|dining|eatery/.test(t)) return quay ? (seed % 4 ? 'dining' : 'bar') : seed % 4 ? 'dining' : 'kopi';
  if (/cloth|tailor|boutique|fashion|silk|carpet|shoes|apparel/.test(t)) return 'textile';
  if (/antique|craft|home|gift|florist|flower/.test(t)) return 'pottery';
  if (/gallery|\bart\b|studio|museum|design/.test(t)) return 'gallery';
  if (/hair|beauty|salon|\bspa\b|barber|massage|optic/.test(t)) return 'salon';
  if (/convenien|provision|grocer|pharmacy|tcm|herbal|book|food-shop|variety|market|mart/.test(t)) return 'provisions';
  if (/association|temple|clinic|dental|bank|travel|hotel|hostel|office|agency|會館|会馆/.test(t)) return 'office';
  return (['pottery', 'textile', 'provisions', 'office'] as Fit[])[seed % 4];
}

export const isEatery = (k: Fit) => k === 'kopi' || k === 'cafe' || k === 'dining' || k === 'bar' || k === 'bakery';

interface Look { wall: Hex; floor: Hex; wood: Hex; light: Hex; level: number }
const LOOKS: Record<Fit, Look[]> = {
  kopi: [{ wall: '#d0c4a0', floor: '#8a7a6a', wood: '#7a4a30', light: '#fff4e0', level: 1.15 }, { wall: '#c8c0a8', floor: '#a89a84', wood: '#6a4a34', light: '#fff0d8', level: 1.15 }, { wall: '#a8b8a8', floor: '#9a6a54', wood: '#5a4030', light: '#f4f4ec', level: 1.1 }],
  cafe: [{ wall: '#c8b8a0', floor: '#8a7a68', wood: '#7a5a40', light: '#ffd8a8', level: 1 }, { wall: '#b8b4ac', floor: '#7a746c', wood: '#8a6a4a', light: '#ffe8c8', level: 1 }],
  dining: [{ wall: '#7e8a78', floor: '#6a5444', wood: '#5a4030', light: '#ffd8b0', level: 1 }, { wall: '#a87858', floor: '#6a4a38', wood: '#4e3426', light: '#ffc890', level: 0.95 }, { wall: '#b8a890', floor: '#7a6450', wood: '#5a4030', light: '#ffd0a0', level: 1 }],
  bar: [{ wall: '#7a6448', floor: '#4a4038', wood: '#3a2a20', light: '#ffc080', level: 0.85 }, { wall: '#6a4a40', floor: '#4a3a30', wood: '#3e2a22', light: '#ffa860', level: 0.8 }, { wall: '#4a5a58', floor: '#4a4038', wood: '#4a3428', light: '#ffb878', level: 0.8 }],
  bakery: [{ wall: '#c8d0c4', floor: '#a09a90', wood: '#7a5a40', light: '#fff4e4', level: 1.15 }, { wall: '#d8ccb4', floor: '#b0a898', wood: '#9a7a58', light: '#fff0d8', level: 1.15 }],
  textile: [{ wall: '#c8b8a0', floor: '#8a7058', wood: '#6a4a34', light: '#ffe8cc', level: 1.1 }, { wall: '#cfcac0', floor: '#a09888', wood: '#8a7058', light: '#f8f4ec', level: 1.1 }],
  pottery: [{ wall: '#b8a890', floor: '#8a7868', wood: '#6a4a34', light: '#ffe8cc', level: 1.05 }, { wall: '#cfc6b4', floor: '#9a8a78', wood: '#8a6c50', light: '#ffe4c0', level: 1.05 }],
  provisions: [{ wall: '#c8c4b8', floor: '#a8a49a', wood: '#6a5040', light: '#eef2ff', level: 1.15 }, { wall: '#b8a080', floor: '#8a6a54', wood: '#5a3a28', light: '#ffe0b0', level: 1.05 }],
  gallery: [{ wall: '#dcdad4', floor: '#9a9894', wood: '#5a5650', light: '#fff8f0', level: 1.15 }],
  jewel: [{ wall: '#8a2a24', floor: '#b8b0a4', wood: '#4a2a20', light: '#fff0d8', level: 1.15 }, { wall: '#d8ccb4', floor: '#a8a094', wood: '#6a3a28', light: '#fff4e4', level: 1.15 }, { wall: '#3e4a48', floor: '#a09c94', wood: '#3a3430', light: '#f4f4f0', level: 1.1 }],
  office: [{ wall: '#c8c0b0', floor: '#8a7c6c', wood: '#6a4a34', light: '#fff0dc', level: 1.05 }, { wall: '#b4bcbc', floor: '#8a8884', wood: '#4a4a4c', light: '#f0f4f8', level: 1.05 }],
  herbs: [{ wall: '#c8b898', floor: '#9a8a78', wood: '#5a3420', light: '#fff0dc', level: 1.1 }, { wall: '#d0c8b4', floor: '#a09a90', wood: '#6a3a24', light: '#eef2ff', level: 1.1 }],
  salon: [{ wall: '#b8c0b4', floor: '#8a8478', wood: '#7a6450', light: '#fff4ec', level: 1.1 }, { wall: '#c8b8b0', floor: '#8a8078', wood: '#6a5a50', light: '#fff0e8', level: 1.1 }],
};
const STOCK: Hex[][] = [['#a83a2c', '#d8a83a', '#2e6a4a', '#e0dcd0', '#2e4a7a', '#3a3a3c'], ['#2e5a9a', '#c8642e', '#e4e0d4', '#6a8a3a', '#8a2a3a', '#d8c060'], ['#b8402e', '#3a7a8a', '#e0b040', '#ece8e0', '#5a3a6a', '#4a6a3a']];
const CLOTH: Hex[][] = [['#2a2c30', '#2e4a7a', '#d8b030', '#b83a30', '#e0dcd4', '#3a6a4a', '#6a7a90'], ['#d8d0c0', '#8a3a4a', '#3a5a6a', '#c88a50', '#4a4a50', '#7a8a5a', '#a85a6a']];

const lin = (c: Hex) => { const [r, g, b] = hexToRgb(c); return Math.max(0.05, 0.3 * (r / 255) ** 2.2 + 0.59 * (g / 255) ** 2.2 + 0.11 * (b / 255) ** 2.2); };

/** Draws interior pieces with fill light, so trading rooms read by day as well as by night. */
class Room {
  g: Sink; col: Hex = '#ffffff'; I = 0; mat: Material = 'paint';
  constructor(public f: Frame, g: Sink, public a: number, public b: number, public D: number, public top: number, public L: Look, public on: boolean, public seed: number, public full: boolean, public dim = 1) { this.g = g; }
  get c() { return (this.a + this.b) / 2; }
  get W() { return this.b - this.a; }
  h(i: number, k = 0) { return hash(this.seed, i, k); }
  /** Choose a surface. `k` scales the light falling on it. */
  ink(col: Hex, k = 1, mat: Material = 'paint') {
    this.mat = mat;
    this.col = this.on ? shadeHex(mixHex(col, this.L.light, 0.16), 0.85) : shadeHex(col, 0.75);
    // partial normalisation keeps dark timber darker than pale walls
    this.I = this.on ? Math.min(1.8, k * 0.42 * Math.sqrt(0.4 / lin(col))) * this.L.level * this.dim : 0.12;
    this.lit(1);
  }
  lit(s: number) { this.g.surf({ mat: this.mat, color: this.col, glow: this.I * s, indoor: true }); }
  /** Emission is constant over a triangle, so gradients inside one face go through its colour. */
  ramp(k: readonly number[]) {
    const top = Math.max(...k); this.lit(top);
    return (i: number) => this.g.color(shadeHex(this.col, 0.55 + (0.45 * k[i]) / top));
  }
  /** Box showing only the faces turned toward the street and the room's axis. */
  box(s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, g = this.g) {
    const f = this.f;
    this.lit(1); g.box(f, s0, h0, d0, s1, h1, d1, 1);
    const side = (s1 < this.b - 0.05 ? 8 : 0) | (s0 > this.a + 0.05 ? 4 : 0);
    if (side) { this.lit(0.7); g.box(f, s0, h0, d0, s1, h1, d1, side); }
    if (h1 < 1.9) { this.lit(1.45); g.box(f, s0, h0, d0, s1, h1, d1, 16); } else if (h0 > 1.9) { this.lit(0.45); g.box(f, s0, h0, d0, s1, h1, d1, 32); }
    this.lit(1);
  }
  /** Quad in frame fr with per-corner brightness. */
  q(fr: Frame, p: [number, number, number][], n: [number, number, number], k: number[]) {
    const g = this.g, v = g.vertexCount, tone = this.ramp(k);
    for (let i = 0; i < 4; i++) { tone(i); fv(g, fr, p[i][0], p[i][1], p[i][2], n[0], n[1], n[2]); }
    quadI(g, v, v + 1, v + 2, v + 3);
    this.lit(1);
  }
  card(fr: Frame, s0: number, h0: number, s1: number, h1: number, d: number, lo = 0.7, hi = 1.1) { this.q(fr, [[s0, h0, d], [s1, h0, d], [s1, h1, d], [s0, h1, d]], [0, 0, 1], [lo, lo, hi, hi]); }
  /** Rounded item standing at (s, h) on frame fr: a shaded silhouette. */
  pot(fr: Frame, s: number, h: number, d: number, r: number, H: number, neck = 0.45) {
    const g = this.g, v = g.vertexCount, mid = h + H * 0.45;
    this.lit(1.2);
    const V = (x: number, y: number, k: number) => { g.color(shadeHex(this.col, 0.45 + (0.55 * k) / 1.4)); fv(g, fr, s + x, y, d, (x / r) * 0.6, 0, 0.8); };
    V(-r * 0.6, h, 0.5); V(0, h, 0.8); V(r * 0.6, h, 0.45);
    V(-r, mid, 0.7); V(-r * 0.2, mid, 1.4); V(r, mid, 0.55);
    V(-r * neck, h + H, 0.8); V(0, h + H, 1.1); V(r * neck, h + H, 0.7);
    for (const i of [0, 1, 3, 4]) quadI(g, v + i, v + i + 1, v + i + 4, v + i + 3);
    this.lit(1);
  }
  /** Flat quad without a gradient. */
  flat(fr: Frame, s0: number, h0: number, s1: number, h1: number, d: number) { this.g.rect(fr, s0, h0, s1, h1, d); }
  /** Row of stock along a shelf: runs of one product, each with a label band. */
  stock(fr: Frame, s0: number, s1: number, h: number, d: number, H: number, pal: Hex[], kind: 'box' | 'pot' | 'bottle' | 'book', k: number) {
    const step = (kind === 'book' ? 0.13 : kind === 'bottle' ? 0.17 : kind === 'pot' ? 0.3 : 0.2) * (this.full ? 0.8 : 1.15);
    let i = 0, run = 0, col = pal[0], hh = H;
    for (let x = s0 + step * 0.5; x < s1 - step * 0.4; x += step, i++) {
      const r = this.h(k * 31 + i, 3);
      if (run-- <= 0) {
        col = pal[Math.floor(this.h(k * 17 + i, 4) * pal.length)]; hh = H * (0.6 + 0.4 * r);
        run = kind === 'book' || kind === 'pot' ? 0 : 1 + Math.floor(r * 3);
      }
      this.ink(col, 0.9);
      if (kind === 'pot') this.pot(fr, x, h, d, step * 0.42, hh, r < 0.5 ? 0.4 : 0.8);
      else if (kind === 'bottle') {
        const g = this.g, v = g.vertexCount, w = step * 0.3;
        this.lit(1.1);
        fv(g, fr, x - w, h, d, 0, 0, 1); fv(g, fr, x + w, h, d, 0, 0, 1); fv(g, fr, x + w, h + hh * 0.6, d, 0, 0, 1); fv(g, fr, x - w, h + hh * 0.6, d, 0, 0, 1); fv(g, fr, x, h + hh, d, 0, 0, 1);
        quadI(g, v, v + 1, v + 2, v + 3); g.tri(v + 3, v + 2, v + 4);
      } else {
        const w = step * 0.45;
        this.card(fr, x - w, h, x + w, h + hh, d, 0.7, 1.15);
        if (kind === 'box' && (this.full || i % 2 === 0)) { this.g.color(shadeHex(mixHex(col, '#f0ece0', 0.65), 0.9)); this.flat(fr, x - w * 0.8, h + hh * 0.4, x + w * 0.8, h + hh * 0.7, d + 0.006); }
      }
    }
  }
  /** Hanging garment seen face on. */
  shirt(fr: Frame, x: number, y: number, d: number, col: Hex, L = 0.65) {
    const g = this.g, w = 0.2;
    this.ink(col, 1, 'fabric');
    const v = fv(g, fr, x - w, y - L, d, 0, 0, 1); fv(g, fr, x + w, y - L, d, 0, 0, 1); fv(g, fr, x + w, y, d, 0, 0, 1); fv(g, fr, x - w, y, d, 0, 0, 1);
    quadI(g, v, v + 1, v + 2, v + 3);
    g.color(shadeHex(this.col, 0.8));
    for (const sg of [-1, 1]) {
      const a = fv(g, fr, x + sg * w, y, d, 0, 0, 1), b = fv(g, fr, x + sg * (w + 0.1), y - 0.22, d, 0, 0, 1), c = fv(g, fr, x + sg * w, y - 0.26, d, 0, 0, 1);
      if (sg > 0) g.tri(a, c, b); else g.tri(a, b, c);
    }
  }
  /** Rail of garments hanging edge on. */
  rail(fr: Frame, s0: number, s1: number, y: number, d: number, pal: Hex[], k: number) {
    const step = this.full ? 0.14 : 0.2;
    this.ink('#2a2a2a', 0.7); this.flat(fr, s0, y - 1.1, s1, y, d - 0.04);
    this.ink('#9a9a98', 1); this.flat(fr, s0, y, s1, y + 0.04, d);
    let i = 0;
    for (let x = s0; x < s1 - step * 0.8; x += step, i++) {
      this.ink(pal[Math.floor(this.h(k * 11 + (i >> 1), 41) * pal.length)], 1, 'fabric');
      const lo = y - 0.6 - 0.5 * this.h(k * 5 + (i >> 2), 42);
      this.q(fr, [[x, lo, d], [x + step * 0.9, lo + 0.03, d - 0.02], [x + step * 0.9, y, d - 0.02], [x, y - 0.04, d]], [0, 0, 1], [0.9, 0.5, 0.7, 1.2]);
    }
  }
  /** Lit glass display case with small pieces on a velvet tray. */
  vitrine(s0: number, s1: number, z: number, velvet: Hex, k: number) {
    this.ink(this.L.wood, 0.9, 'timber'); this.box(s0, 0, z - 0.55, s1, 0.85, z);
    this.ink(velvet, 1.5, 'fabric');
    this.q(this.f, [[s0 + 0.03, 0.88, z - 0.03], [s1 - 0.03, 0.88, z - 0.03], [s1 - 0.03, 1.02, z - 0.5], [s0 + 0.03, 1.02, z - 0.5]], [0, 0.9, 0.4], [1.1, 1.1, 1, 1]);
    this.ink('#e8c060', 1.8); this.lit(1.3);
    let i = 0;
    for (let x = s0 + 0.15; x < s1 - 0.1; x += this.full ? 0.16 : 0.22, i++) {
      const t = 0.3 + 0.4 * this.h(k * 9 + i, 51), y = 0.9 + 0.14 * t, zz = z - 0.03 - 0.47 * t;
      this.flat(this.f, x - 0.05, y, x + 0.05, y + 0.07, zz + 0.03);
    }
    this.ink('#c8a860', 1.2); this.box(s0, 1.12, z - 0.55, s1, 1.15, z);
    this.flat(this.f, s0, 0.85, s0 + 0.03, 1.12, z); this.flat(this.f, s1 - 0.03, 0.85, s1, 1.12, z);
  }
  /** Framed picture on a wall. */
  art(fr: Frame, x: number, y: number, hw: number, hh: number, pal: Hex[], k: number) {
    this.ink('#2e2c2a', 1); this.flat(fr, x - hw, y - hh, x + hw, y + hh, 0.03);
    this.ink(pal[k % pal.length], 1.1); this.card(fr, x - hw + 0.05, y - hh + 0.05, x + hw - 0.05, y + hh - 0.05, 0.04, 0.8, 1.2);
    this.ink(pal[(k + 2) % pal.length], 1.1); this.flat(fr, x - hw * 0.5, y - hh * 0.6, x + hw * 0.3, y + hh * (0.1 + 0.5 * this.h(k, 61)), 0.05);
  }
  /** Wall-mounted shelving on frame fr. */
  shelves(fr: Frame, s0: number, s1: number, rows: number, pal: Hex[], kind: 'box' | 'pot' | 'bottle' | 'book', y0 = 0.35, gap = 0.48) {
    const hi = y0 + rows * gap;
    this.ink(shadeHex(this.L.wood, 0.75), 0.7, 'timber'); this.card(fr, s0, y0 - 0.05, s1, hi, 0.02);
    // ends and top give the unit depth
    this.q(fr, [[s0, y0 - 0.05, 0], [s0, y0 - 0.05, 0.3], [s0, hi, 0.3], [s0, hi, 0]], [-1, 0, 0], [0.8, 1, 1, 0.8]);
    this.q(fr, [[s1, y0 - 0.05, 0.3], [s1, y0 - 0.05, 0], [s1, hi, 0], [s1, hi, 0.3]], [1, 0, 0], [1, 0.8, 0.8, 1]);
    for (let i = 0; i <= rows; i++) {
      const y = y0 + i * gap;
      this.ink(this.L.wood, 1, 'timber'); this.card(fr, s0, y - 0.04, s1, y, 0.3);
      if (y < 1.6) this.q(fr, [[s0, y, 0.3], [s1, y, 0.3], [s1, y, 0], [s0, y, 0]], [0, 1, 0], [1.3, 1.3, 0.8, 0.8]);
      else this.q(fr, [[s0, y - 0.04, 0], [s1, y - 0.04, 0], [s1, y - 0.04, 0.3], [s0, y - 0.04, 0.3]], [0, -1, 0], [0.5, 0.5, 0.7, 0.7]);
      if (i === rows) break;
      this.stock(fr, s0 + 0.05, s1 - 0.05, y, 0.22, gap * 0.8, pal, kind, i + Math.round(s0 * 10) + Math.round(y0 * 7));
    }
    this.ink(this.L.wood, 0.9);
    for (const x of [s0, s1 - 0.05]) this.card(fr, x, y0 - 0.05, x + 0.05, y0 + rows * gap, 0.31);
  }
  table(x: number, z: number, r: number, top: Hex, round = false) {
    this.ink(top, 1);
    if (round) {
      const g = this.g; this.lit(1.4); const c = fv(g, this.f, x, 0.76, z, 0, 1, 0);
      for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2; fv(g, this.f, x + Math.cos(t) * r, 0.76, z - Math.sin(t) * r, 0, 1, 0); }
      for (let i = 0; i < 8; i++) g.tri(c, c + 1 + i, c + 1 + ((i + 1) % 8));
      this.card(this.f, x - r * 0.9, 0.71, x + r * 0.9, 0.76, z + r * 0.5, 0.8, 0.8);
    } else this.box(x - r, 0.72, z - r, x + r, 0.76, z + r);
    this.ink('#3a3430', 0.7); this.leg(x, z, 0.72, 0.04);
  }
  /** Post seen from any side. */
  leg(x: number, z: number, h: number, r = 0.03) { this.g.box(this.f, x - r, 0, z - r, x + r, h, z + r, 13); }
  seat(x: number, z: number, col: Hex, dir: number, back = true) {
    this.ink(col, 0.9);
    this.box(x - 0.18, 0.42, z - 0.18, x + 0.18, 0.46, z + 0.18);
    this.lit(0.6); this.leg(x, z, 0.42); this.lit(0.8);
    if (back) { const s = x + dir * 0.18; this.g.box(this.f, s - 0.02, 0.46, z - 0.18, s + 0.02, 0.88, z + 0.18, 13); }
    this.lit(1);
  }
  pendant(x: number, z: number, y: number, shade: Hex, r = 0.18) {
    const f = this.f, X = f.x + f.tx * x + f.nx * z, Z = f.z + f.tz * x + f.nz * z;
    this.ink(shade, 1.2); this.g.cyl(X, f.y + y, Z, r, 0.18, 6, r * 0.35, false);
    this.ink('#2a2624', 0.6); this.g.box(f, x - 0.012, y + 0.18, z - 0.012, x + 0.012, this.top, z + 0.012, 5);
    if (this.on) { this.g.light(this.L.light, 1.4, true); this.g.box(f, x - r * 0.6, y - 0.05, z - r * 0.6, x + r * 0.6, y + 0.02, z + r * 0.6, 15 | 32); }
  }
  counter(s0: number, s1: number, z: number, front: Hex, top: Hex, H = 1.05) {
    this.ink(front, 0.9, 'timber'); this.box(s0, 0, z - 0.55, s1, H, z);
    this.ink(shadeHex(front, 0.7), 0.8);
    for (let x = s0 + 0.3; x < s1 - 0.1; x += this.full ? 0.35 : 0.6) this.card(this.f, x, 0.1, x + 0.04, H - 0.1, z + 0.01);
    this.ink(top, 1); this.box(s0 - 0.04, H, z - 0.55, s1 + 0.04, H + 0.05, z + 0.05);
  }
  /** Cheap flat dressing for a side wall: a ledge with stock and a lit sign or board above. */
  ledge(fr: Frame, s0: number, s1: number, y: number, pal: Hex[], k: number) {
    this.ink(shadeHex(this.L.wood, 0.7), 0.7, 'timber'); this.card(fr, s0, y - 0.04, s1, y + 0.42, 0.02);
    this.ink(this.L.wood, 1.1); this.card(fr, s0, y - 0.05, s1, y, 0.16);
    this.stock(fr, s0, s1, y, 0.1, 0.36, pal, 'box', 70 + k);
  }
  /** Menu board or poster on a side wall. */
  board(fr: Frame, s0: number, s1: number, y0: number, y1: number, bg: Hex, fg: Hex, k: number) {
    this.ink(bg, 0.9); this.card(fr, s0, y0, s1, y1, 0.03, 1, 1.1);
    this.ink(fg, 1.2);
    for (let l = 0; l < 3; l++) { const y = y0 + (y1 - y0) * (0.22 + l * 0.24); this.card(fr, s0 + 0.1, y, s0 + (s1 - s0) * (0.5 + 0.4 * this.h(k, l + 30)), y + 0.05, 0.04, 1, 1); }
  }
  menu(s0: number, s1: number, y: number, z: number) {
    const n = Math.max(1, Math.round((s1 - s0) / 0.8)), w = (s1 - s0) / n;
    for (let i = 0; i < n; i++) {
      const x = s0 + i * w;
      this.ink('#2e302e', 0.8); this.card(this.f, x + 0.05, y, x + w - 0.05, y + 0.5, z, 1, 1);
      this.ink('#e0d8c8', 1.2);
      for (let l = 0; l < 4; l++) this.card(this.f, x + 0.14, y + 0.1 + l * 0.09, x + w * (0.5 + 0.35 * this.h(i, l)), y + 0.13 + l * 0.09, z + 0.01, 1, 1);
    }
  }
}

/** Layout and finish of a room. Neighbouring lots along a street fall in consecutive slots, so they differ. */
export const slotOf = (f: Frame) => Math.floor((f.x * f.tx + f.z * f.tz) / 5.2 + 0.5) + 3000;
const TEMPS: Hex[] = ['#ffc890', '#ffe2c0', '#fff4e8', '#dce8ff'];
const looks = new Map<string, Look>();
/** Finish of a room, with its own colour temperature. */
export function lookOf(fit: Fit, f: Frame): Look {
  const n = slotOf(f), i = n % LOOKS[fit].length, t = Math.floor(hash(n, 77) * (fit === 'bar' || fit === 'dining' || fit === 'cafe' ? 3 : 4)), key = `${fit}${i}${t}`;
  let L = looks.get(key);
  if (!L) { const b = LOOKS[fit][i]; looks.set(key, (L = { ...b, light: mixHex(b.light, TEMPS[t], 0.6) })); }
  return L;
}

/** Walls, floor and ceiling. These stay when the front is opened. */
export function shell(g: Sink, f: Frame, a: number, b: number, D: number, top: number, fit: Fit, on: boolean, seed: number, slot: number, full: boolean, dim = 1) {
  const L = lookOf(fit, f), R = new Room(f, g, a, b, D, top, L, on, seed, false, dim);
  const Lf = across(f, a, -D, D, 1), Rf = across(f, b, -D, D, -1);
  const brick = (fit === 'dining' || fit === 'cafe' || fit === 'bar') && slotOf(f) % 2 === 0;
  const wc = brick ? mixHex(L.wall, '#b88a70', 0.5) : L.wall, wm: Material = brick ? 'brick' : 'plaster';
  R.ink(wc, 1, wm);
  R.card(Lf, 0, 0, D, top, 0, 0.6, 1); R.card(Rf, 0, 0, D, top, 0, 0.6, 1);
  R.ink(shadeHex(L.wall, 0.9), 1, 'plaster');
  R.q(f, [[a, top, -D], [b, top, -D], [b, top, 0], [a, top, 0]], [0, -1, 0], [0.7, 0.7, 1, 1]);
  const boards = fit === 'dining' || fit === 'bar' || fit === 'textile' || fit === 'cafe';
  R.ink(shadeHex(L.floor, 0.75), 0.6, boards ? 'timber' : 'tile');
  R.q(f, [[a, 0.005, 0], [b, 0.005, 0], [b, 0.005, -D], [a, 0.005, -D]], [0, 1, 0], [1, 1, 0.7, 0.7]);
  // ceiling joists
  R.ink(L.wood, 0.7, 'timber');
  if (full) for (let z = -0.9; z > -D + 0.3; z -= 1.2) g.box(f, a, top - 0.12, z, b, top, z + 0.12, 1 | 32);
  if (fit === 'bar' || fit === 'bakery' || fit === 'textile' || fit === 'pottery' || fit === 'jewel' || fit === 'provisions' || fit === 'gallery' || fit === 'herbs') {
    R.ink(wc, 1, wm); R.card(f, a, 0, b, top, -D, 0.6, 1);
  } else {
    // the room carries on in parallax beyond the modelled part
    const v = (seed >>> 5) % 4;
    g.pane(f, slot, a, 0, b, top, -D, { seed: seed % 250, room: [a - 0.5 - v * 0.5, 0, b + 2 - v * 0.4, Math.max(top + 0.3, 3.4) + v * 0.3] });
  }
}

/** Furniture and stock for one trade. */
export function furnish(g: Sink, f: Frame, a: number, b: number, D: number, top: number, fit: Fit, on: boolean, seed: number, full: boolean, dim = 1) {
  const L = lookOf(fit, f), R = new Room(f, g, a, b, D, top, L, on, seed, full, dim), n0 = slotOf(f);
  const c = R.c, W = R.W, pal = STOCK[n0 % 3], lay = n0 % 3, flipS = n0 % 2 === 0;
  // S: the dressed side wall, O: the opposite one. Along S, s runs from the back (left wall) or the front (right wall).
  const Lf = across(f, a, -D, D, 1), Rf = across(f, b, -D, D, -1), S = flipS ? Rf : Lf, O = flipS ? Lf : Rf;
  const back = -D + 0.02, B = subFrame(f, 0, 0, -D), z0 = 0.7, z1 = D - 0.7, span = z1 - z0;
  const rows = full ? 4 : 3, gap = Math.min(0.5, (top - 0.5) / rows);
  /** x measured from the S wall */
  const X = (o: number) => (flipS ? b - o : a + o), span2 = (o0: number, o1: number): [number, number] => (flipS ? [b - o1, b - o0] : [a + o0, a + o1]);
  const deep = D > 5.5;
  const tables = (n: number, top2: Hex, seat: Hex, round: boolean, chairs = true) => {
    const spots: [number, number][] = lay === 1 ? [[X(W * 0.7), -1.3], [X(W * 0.3), -2.1], [X(W * 0.7), -3]] : lay === 2 ? [[c, -1.5], [c, -2.8]] : [[X(W * 0.27), -1.4], [X(W * 0.73), -1.6], [X(W * 0.7), -2.9]];
    const list = spots.slice(0, n);
    if (deep) list.push([X(W * 0.3), -4.0], [X(W * 0.72), -4.2]);
    for (const [x, z] of list) {
      if (-z > D - 1.2) break;
      R.table(x, z, lay === 2 ? 0.45 : 0.36, top2, round || lay === 2);
      R.seat(x - 0.6, z, seat, -1, chairs); R.seat(x + 0.6, z, seat, 1, chairs);
      R.ink('#e8e4dc', 1.2); R.flat(f, x - 0.2, 0.76, x - 0.08, 0.84, z); R.flat(f, x + 0.08, 0.76, x + 0.2, 0.84, z + 0.1);
      R.ink(pal[0], 1); R.flat(f, x - 0.03, 0.76, x + 0.03, 0.94, z - 0.05);
    }
  };
  const tubes = () => { if (on) for (const x of [a + W * 0.3, a + W * 0.7]) { g.light(L.light, 1.3 * dim, true); fq(g, f, [[x - 0.07, top - 0.03, -D + 0.8], [x + 0.07, top - 0.03, -D + 0.8], [x + 0.07, top - 0.03, -1], [x - 0.07, top - 0.03, -1]], [0, -1, 0]); } };
  const lamps = (z: number, drop: number, col: Hex, rad: number) => { for (const x of lay === 2 ? [c] : [a + W * 0.3, a + W * 0.7]) R.pendant(x, z, top - drop, col, lay === 2 ? rad * 1.5 : rad); if (lay === 2) R.pendant(c, Math.max(-D + 0.6, z - 1.3), top - drop, col, rad * 1.5); };
  const bottles: Hex[] = ['#b8803a', '#4a6a40', '#8a3a28', '#c8bca0', '#5a7080'];
  switch (fit) {
    case 'kopi': {
      R.ink(['#5e7a70', '#a8a090', '#6a7a8a'][lay], 0.9, 'tile'); R.card(Lf, 0, 0, D, 1.2, 0.01); R.card(Rf, 0, 0, D, 1.2, 0.01);
      R.counter(a + 0.3, b - 0.3, -D + 0.9, ['#b8b0a0', '#8a4a34', '#4a6a60'][lay], '#a8aaa8');
      // drinks urns, a toast case and stacks of cups on the counter
      R.ink('#b0b2b0', 1.1); R.box(X(0.9) - 0.4, 1.1, -D + 0.5, X(0.9) + 0.4, 1.45, -D + 0.85);
      R.ink('#d8a860', 1.3); R.flat(f, X(0.9) - 0.32, 1.16, X(0.9) + 0.32, 1.38, -D + 0.86);
      R.ink('#c8c8c4', 1.1); for (const o of [1.7, 2.05]) R.pot(f, X(o), 1.1, -D + 0.7, 0.14, 0.5, 0.9);
      R.stock(f, Math.min(X(2.3), X(W - 0.5)), Math.max(X(2.3), X(W - 0.5)), 1.1, -D + 0.75, 0.22, ['#e8e4dc', '#4a7a50', '#b04030'], 'box', 4);
      // back wall behind the stall
      R.ink('#c8c4b8', 1, 'tile'); R.card(B, a, 1, b, top, 0.01, 0.9, 1);
      R.stock(B, a + 0.4, b - 0.4, 1.3, 0.05, 0.35, ['#b04030', '#d8a040', '#4a7a50', '#e0dcd0', '#3a5a8a'], 'bottle', 6);
      R.menu(a + 0.4, b - 0.4, Math.min(1.8, top - 0.55), back);
      const my = Math.min(1.45, top - 0.75);
      for (let k = 0; k < 3; k++) { const x = z0 + 0.1 + k * 0.95; if (x + 0.85 > z1 + 0.2) break; R.board(S, x, x + 0.85, my, my + 0.6, (k + lay) % 2 ? '#9a3a2c' : '#e0d6b8', (k + lay) % 2 ? '#f0e0c0' : '#7a2e24', k); }
      // drinks chiller against the other wall
      const [q0, q1] = span2(W - 0.6, W), qz = -D + 1.7;
      R.ink('#8a2a24', 1); R.box(q0, 0, qz - 0.5, q1, 1.9, qz);
      R.ink('#d8e4e8', 1.4); R.flat(f, q0 + 0.06, 0.3, q1 - 0.06, 1.8, qz + 0.01);
      for (let k = 0; k < 3; k++) R.stock(f, q0 + 0.08, q1 - 0.08, 0.4 + k * 0.45, qz + 0.02, 0.3, pal, 'bottle', 10 + k);
      R.ledge(O, z0 + 0.2, z1 - 0.2, 1.35, ['#b04030', '#d8a040', '#4a7a50', '#e0dcd0', '#3a5a8a'], 3);
      R.board(O, z0 + 0.4, z0 + 1.4, my + 0.45, Math.min(top - 0.1, my + 0.85), '#2e4a40', '#e8e0c8', 5);
      tables(3, '#c4c0b4', ['#8e4034', '#3a5a8a', '#4a6a4a'][lay], lay !== 1, lay === 1);
      R.ink('#6a5040', 0.8); R.q(f, [[c - 0.6, top - 0.35, -1.86], [c + 0.6, top - 0.35, -1.86], [c + 0.6, top - 0.35, -1.74], [c - 0.6, top - 0.35, -1.74]], [0, -1, 0], [1, 1, 1, 1]);
      tubes();
      break;
    }
    case 'cafe': {
      const [x0, x1] = span2(0.3, W * 0.55);
      R.counter(x0, x1, -D + 1.1, L.wood, '#cfc8bc');
      R.ink('#9a9c9c', 1.1); R.box(x0 + 0.3, 1.1, -D + 0.7, x0 + 0.9, 1.5, -D + 1.0);
      R.stock(f, x0 + 1.05, x1 - 0.1, 1.1, -D + 1.0, 0.2, ['#c8904a', '#e0c8a0', '#6a4030'], 'pot', 3);
      R.menu(x0, x1, Math.min(1.8, top - 0.55), back + 0.05);
      if (lay === 1) R.shelves(S, z0 + 0.2, z1 - 0.4, 3, ['#e0d8c8', '#8a5a3a', '#6a7a5a', '#c8a070'], 'book', 1.15, 0.4);
      else R.ledge(S, z0 + 0.2, z1 - 0.6, 1.5, ['#e0d8c8', '#8a5a3a', '#6a7a5a', '#c8a070'], 1);
      R.board(O, z0 + 0.3, z0 + 1.3, 1.35, 2.05, '#2e302e', '#e0d8c8', 2);
      if (span > 2.2) { if (lay === 0) R.art(O, z0 + 1.9, 1.6, 0.35, 0.4, pal, 1); else R.ledge(O, z0 + 1.5, z1, 1.4, ['#c8b8a0', '#7a5a40', '#a86a48'], 4); }
      R.ink(L.wood, 0.9); R.card(S, z0, 0.9, z1, 0.96, 0.35); R.q(S, [[z0, 0.96, 0.35], [z1, 0.96, 0.35], [z1, 0.96, 0], [z0, 0.96, 0]], [0, 1, 0], [1.3, 1.3, 1, 1]);
      const sx = X(0.6);
      for (let z = -1.1; z > -D + 1.6; z -= 0.8) { R.ink('#3a3430', 0.9); R.box(sx - 0.15, 0.62, z - 0.15, sx + 0.15, 0.67, z + 0.15); R.leg(sx, z, 0.62); }
      const tx = X(W * 0.72);
      for (const z of [-1.3, -2.5]) if (-z < D - 0.9) { R.table(tx, z, 0.34, '#c8b8a0', lay !== 2); R.seat(tx - 0.55, z, L.wood, -1); R.seat(tx + 0.55, z, L.wood, 1); }
      const gx = X(W - 0.45);
      R.ink('#8a5a40', 0.9); R.box(gx - 0.18, 0, -D + 0.3, gx + 0.18, 0.4, -D + 0.66);
      R.ink('#4a6a3a', 1); R.pot(f, gx, 0.4, -D + 0.5, 0.32, 1.0, 0.7);
      lamps(-1.6, 0.75, '#c8a060', 0.14);
      break;
    }
    case 'dining': {
      const cloth = ['#b8a890', '#d8d0c0', '#8a5a40'][lay];
      if (lay !== 1) {
        // banquette along one wall
        const [bx, bx1] = span2(0, 0.5);
        R.ink(mixHex(pal[0], L.wood, 0.6), 0.8, 'fabric'); R.box(bx, 0, -D + 0.4, bx1, 0.45, -0.8); R.card(S, 0.6, 0.45, D - 0.6, 1.1, 0.12, 0.6, 1);
      }
      R.ink(L.wood, 0.8, 'timber'); R.card(O, 0, 0, D, 1, 0.01);
      if (lay === 0) { R.shelves(S, z0 + 0.3, z1 - 0.3, 1, pal, 'pot', 1.6, 0.45); R.shelves(O, z0, z1, 2, bottles, 'bottle', 1.3, 0.42); }
      else if (lay === 1) {
        R.ink(L.wood, 0.8, 'timber'); R.card(S, 0, 0, D, 1, 0.01);
        for (let k = 0; k < 3; k++) { const x = z0 + (span * (k + 0.5)) / 3; R.art(S, x, 1.7, 0.3, 0.4, pal, k); R.board(O, x - 0.3, x + 0.3, 1.4, 2.0, '#e0d6b8', '#5a2a20', k); }
      } else {
        R.ink(mixHex(L.wood, '#c8a070', 0.4), 0.9, 'timber');
        for (let x = z0; x < z1; x += full ? 0.2 : 0.3) R.flat(O, x, 1, x + 0.08, top - 0.2, 0.03);
        R.art(S, D / 2, 1.75, Math.min(0.9, span / 2 - 0.2), 0.4, ['#c8b890', '#6a5a48', '#5a7a6a'], 0);
        R.counter(a + 0.8, b - 0.8, -D + 0.7, L.wood, '#b8a890', 0.95);
      }
      tables(3, cloth, L.wood, false);
      lamps(-1.5, 0.8, ['#d8a060', '#a83a2a', '#e0d8c0'][lay], 0.22);
      break;
    }
    case 'bar': {
      if (lay === 1) {
        // counter along the side wall
        const [x0, x1] = span2(0.9, 1.4);
        R.ink(L.wood, 1, 'timber'); R.box(x0, 0, -D + 0.3, x1, 1.1, -1.2);
        R.ink('#8a6a48', 1.1); R.box(x0 - 0.05, 1.1, -D + 0.3, x1 + 0.05, 1.15, -1.15);
        R.shelves(S, z0 + 0.2, z1, 3, bottles, 'bottle', 1.2, Math.min(0.4, (top - 1.25) / 3));
        for (let z = -1.5; z > -D + 0.5; z -= 0.8) { const x = X(1.75); R.ink('#5a2a24', 1); R.box(x - 0.16, 0.72, z - 0.16, x + 0.16, 0.78, z + 0.16); R.ink('#2a2a2a'); R.leg(x, z, 0.72); }
        R.table(X(W - 0.8), -1.6, 0.3, L.wood, true); R.seat(X(W - 0.8) - 0.5, -1.6, '#5a2a24', -1);
        R.pendant(X(1.15), -1.8, top - 0.7, '#8a6a40', 0.1); R.pendant(X(1.15), -D + 1, top - 0.7, '#8a6a40', 0.1);
        R.art(B, X(W * 0.7), 1.6, 0.5, 0.4, pal, 2);
      } else {
        R.counter(a + 0.4, b - 0.4, -D + 1.2, L.wood, '#8a6a48', 1.1);
        if (lay === 0) R.shelves(B, a + 0.5, b - 0.5, 3, bottles, 'bottle', 1.2, Math.min(0.4, (top - 1.25) / 3));
        else {
          // beer taps under a chalkboard
          R.menu(a + 0.6, b - 0.6, Math.min(1.9, top - 0.55), back);
          R.ink('#b8b8b4', 1.3); for (let x = c - 0.8; x <= c + 0.8; x += 0.25) R.flat(f, x - 0.03, 1.15, x + 0.03, 1.6, -D + 1.0);
          R.shelves(B, a + 0.5, b - 0.5, 1, bottles, 'bottle', 1.3, 0.45);
        }
        for (let x = a + 0.8; x < b - 0.6; x += 0.7) { R.ink('#5a2a24', 1); R.box(x - 0.16, 0.72, -D + 1.4, x + 0.16, 0.78, -D + 1.72); R.ink('#2a2a2a'); R.leg(x, -D + 1.56, 0.72); }
        for (const x of [a + W * 0.25, c, a + W * 0.75]) R.pendant(x, -D + 1.3, top - 0.7, '#8a6a40', 0.1);
        R.table(X(W - 0.8), -1.2, 0.3, L.wood, true);
        R.ink(L.wood, 0.9, 'timber'); R.card(S, 0, 0, D, 1.1, 0.01);
        if (lay === 0) R.ledge(S, z0 + 0.2, z1 - 0.2, 1.4, bottles, 2); else R.art(S, D / 2, 1.7, 0.6, 0.4, pal, 1);
      }
      R.ink(L.wood, 0.9, 'timber'); R.card(O, 0, 0, D, 1.1, 0.01);
      if (on) { g.light(['#ff6a50', '#60c0d0', '#ffb040'][lay], 1.1, true); g.rect(O, D / 2 - 0.5, 1.7, D / 2 + 0.5, 1.76, 0.03); g.rect(O, D / 2 - 0.3, 1.9, D / 2 + 0.3, 1.96, 0.03); }
      break;
    }
    case 'bakery': {
      const zc = lay === 1 ? -D + 1.2 : -2.2;
      R.counter(a + 0.4, b - 0.4, zc, '#d8d0c0', '#a8a49c', 0.9);
      const bread: Hex[] = ['#c8904a', '#a8683a', '#e0c8a0', '#d89a90', '#6a4030'];
      for (let i = 0; i < 2; i++) { R.ink('#b8b4ac', 1.1); R.card(f, a + 0.5, 0.95 + i * 0.3, b - 0.5, 0.98 + i * 0.3, zc - 0.05); R.stock(f, a + 0.55, b - 0.55, 0.98 + i * 0.3, zc - 0.2, 0.18, bread, 'pot', i); }
      R.shelves(B, a + 0.5, b - 0.5, 2, bread, 'pot', 1.3, 0.45);
      if (top > 2.8) R.menu(c - 0.8, c + 0.8, 2.25, back);
      if (lay === 1) { R.ink(L.wood, 0.9); R.box(c - 0.6, 0, -1.9, c + 0.6, 0.8, -1.2); R.stock(f, c - 0.55, c + 0.55, 0.8, -1.4, 0.2, bread, 'pot', 5); }
      R.shelves(S, z0, z1 - 0.6, 2, bread, 'box', 0.8, 0.5);
      R.ledge(O, z0 + 0.2, z1 - 0.2, 1.0, bread, 1); R.ledge(O, z0 + 0.2, z1 - 0.2, 1.55, bread, 2);
      lamps(-2, 0.6, '#e0d8c8', 0.16);
      break;
    }
    case 'textile': {
      const cl = CLOTH[(n0 >> 1) % 2], hi = Math.min(2.5, top - 0.2);
      if (lay === 2) {
        // bolts of cloth stacked on the walls
        R.shelves(S, z0, z1, rows, cl, 'book', 0.3, gap);
        R.shelves(B, a + 0.4, b - 0.4, rows, cl, 'book', 0.4, gap);
      } else {
        R.rail(S, z0, z1, 1.8, 0.35, cl, 1);
        R.rail(B, a + 0.5, b - 0.5, 1.5, 0.3, cl, 2);
        if (hi > 2.3) for (let x = a + 0.8, i = 0; x < b - 0.6; x += 0.7, i++) R.shirt(B, x, hi, 0.1, cl[(i * 2 + 1) % cl.length], 0.6);
      }
      R.rail(O, z0, z1 - 0.3, 1.8, 0.35, cl, 3);
      // table of folded stacks
      R.ink(L.wood, 0.9); R.box(c - 0.7, 0, -2.4, c + 0.7, 0.8, -1.6);
      for (let k = 0; k < 4; k++) for (let l = 0; l < 3; l++) {
        R.ink(shadeHex(cl[(k * 2 + (lay === 1 ? l : 0)) % cl.length], l % 2 ? 0.85 : 1), 1, 'fabric');
        const x = c - 0.66 + k * 0.34; R.box(x, 0.8 + l * 0.08, -2.2, x + 0.3, 0.88 + l * 0.08, -1.75);
      }
      // garments hung across the head of the shop
      if (lay !== 2) for (let x = a + 0.6, i = 0; x < b - 0.5; x += full ? 0.65 : 0.9, i++) R.shirt(f, x, top - 0.5, -0.9, cl[(i * 3) % cl.length], 0.5);
      // mannequin
      const mx = X(W - 0.75);
      R.ink('#3a3a3a', 0.9); R.leg(mx, -1.1, 0.9); R.shirt(f, mx, 1.55, -1.1, cl[3], 0.7);
      R.ink('#d8c8b0', 1); R.pot(f, mx, 1.55, -1.1, 0.1, 0.24, 0.7);
      tubes();
      break;
    }
    case 'pottery': {
      const glaze: Hex[] = [['#3a5a90', '#d8d4c8', '#6a9a88', '#a85a3a', '#c8a048'], ['#a85a3a', '#c8a878', '#5a4a40', '#d8ccb0', '#7a8a5a'], ['#c83a30', '#e0b040', '#3a8a5a', '#e8e0d0', '#d87090']][lay];
      R.shelves(S, z0, z1, rows, glaze, 'pot', 0.4, gap);
      R.shelves(B, a + 0.4, b - 0.4, rows, glaze, 'pot', 0.5, gap);
      R.shelves(O, z0 + 0.9, z1, 2, glaze, lay === 2 ? 'box' : 'pot', 0.9, 0.5);
      const tx = lay === 1 ? X(W * 0.6) : c;
      R.ink(L.wood, 0.9); R.box(tx - 0.6, 0.75, -2.3, tx + 0.6, 0.8, -1.5);
      for (const x of [tx - 0.55, tx + 0.5]) R.leg(x, -1.6, 0.75);
      for (let k = 0; k < 4; k++) { R.ink(glaze[k], 1); R.pot(f, tx - 0.42 + k * 0.28, 0.8, -1.8 - (k % 2) * 0.3, 0.12, 0.25 + R.h(k, 5) * 0.25); }
      const px = X(W - 0.5);
      R.ink('#d8d4c8', 1); R.box(px - 0.2, 0, -1.4, px + 0.2, 0.8, -1); R.ink(glaze[0], 1); R.pot(f, px, 0.8, -1.2, 0.2, 0.6);
      lamps(-1.9, 0.5, '#3a3a3a', 0.12);
      break;
    }
    case 'provisions': {
      const kind = lay === 2 ? 'book' : 'box', goods = lay === 2 ? ['#8a2a24', '#2e4a6a', '#c8b080', '#3a5a40', '#d8d0c0', '#a86a30'] : pal;
      R.shelves(S, z0, z1, rows, goods, kind, 0.3, gap); R.shelves(O, z0, z1 - 0.8, rows, goods, lay === 1 ? 'bottle' : kind, 0.3, gap);
      R.shelves(B, a + 0.5, b - 0.5, 2, goods, kind, 1.2, Math.min(0.5, (top - 1.3) / 2));
      const gx = lay === 1 ? X(W * 0.62) : c;
      R.ink('#6a645a', 0.9); R.box(gx - 0.4, 0, -D + 1.0, gx + 0.4, 1.4, -1.6);
      for (let k = 0; k < 3; k++) R.stock(f, gx - 0.38, gx + 0.38, 0.15 + k * 0.42, -1.59, 0.34, goods, kind, 1 + k);
      const [x0, x1] = span2(0.5, W * 0.5);
      R.counter(x0, x1, -D + 0.7, L.wood, '#b8b0a0', 1);
      tubes();
      break;
    }
    case 'herbs': {
      // wall of small medicine drawers behind a long counter of jars
      const y1 = Math.min(2.5, top - 0.15), cols = Math.round((W - 0.8) / (full ? 0.25 : 0.4)), nr = full ? 6 : 4, w = (W - 0.8) / cols, h = (y1 - 1.0) / nr;
      R.ink(L.wood, 1, 'timber'); R.card(B, a + 0.4, 1.0, b - 0.4, y1, 0.03, 0.8, 1.1);
      R.ink(shadeHex(L.wood, 0.55), 1);
      for (let i = 1; i < nr; i++) R.flat(B, a + 0.4, 1.0 + i * h, b - 0.4, 1.02 + i * h, 0.04);
      for (let i = 1; i < cols; i++) R.flat(B, a + 0.4 + i * w, 1.0, a + 0.42 + i * w, y1, 0.04);
      R.ink('#d8c8a0', 1.2);
      for (let i = 0; i < cols; i++) for (let k = 0; k < nr; k++) if (full || (i + k) % 2 === 0) R.flat(B, a + 0.4 + (i + 0.35) * w, 1.0 + (k + 0.4) * h, a + 0.4 + (i + 0.65) * w, 1.0 + (k + 0.65) * h, 0.05);
      R.counter(a + 0.5, b - 0.5, -D + 1.4, L.wood, '#8a6a48', 1);
      const jars: Hex[] = ['#c8a060', '#a83a28', '#d8c8a0', '#7a5a3a'];
      R.stock(f, a + 0.7, b - 0.7, 1.05, -D + 1.2, 0.32, jars, 'pot', 3);
      R.shelves(S, z0, z1 - 0.6, rows, jars, 'pot', 0.4, gap); R.shelves(O, z0, z1 - 0.6, rows, ['#b83a28', '#d8a840', '#e0d8c0', '#3a6a4a'], 'box', 0.4, gap);
      tubes();
      break;
    }
    case 'jewel': {
      const velvet = ['#7a1a1a', '#1e2a4a', '#2a2a2a'][lay];
      R.vitrine(a + 0.5, b - 0.5, -D + 1.3, velvet, 1);
      if (lay !== 1) { const [x0, x1] = span2(0.5, W * 0.5); R.vitrine(x0, x1, -1.3, velvet, 2); }
      else { R.vitrine(c - 0.5, c + 0.5, -1.4, velvet, 3); }
      // lit wall cabinets holding busts
      const cab = (fr: Frame, s0: number, s1: number) => {
        const n = Math.max(1, Math.floor((s1 - s0) / 0.9)), w = (s1 - s0) / n, y1 = Math.min(2.2, top - 0.15);
        for (let i = 0; i < n; i++) {
          const x = s0 + i * w;
          R.ink('#b89850', 1.1); R.flat(fr, x + 0.05, 1.15, x + w - 0.05, y1, 0.03);
          R.ink('#e8dcc8', 1.5); R.card(fr, x + 0.1, 1.2, x + w - 0.1, y1 - 0.05, 0.04, 0.9, 1.2);
          for (const o of [0.33, 0.67]) { R.ink(velvet, 1); R.pot(fr, x + w * o, 1.3, 0.06, 0.11, 0.4, 0.4); R.ink('#e8c060', 1.8); R.flat(fr, x + w * o - 0.06, 1.5, x + w * o + 0.06, 1.54, 0.07); }
        }
      };
      cab(B, a + 0.5, b - 0.5); cab(S, z0 + 0.2, z1 - 0.2); cab(O, z0 + 0.4, z1 - 0.2);
      tubes();
      break;
    }
    case 'office': {
      const [x0, x1] = span2(0.4, W * 0.65);
      R.counter(x0, x1, -D + 1.2, L.wood, '#c8c0b4');
      R.ink('#2a2c30', 1); R.box(x0 + 0.4, 1.1, -D + 0.95, x0 + 0.9, 1.45, -D + 1.0);
      R.board(B, x0 + 0.2, x1 - 0.2, 1.6, Math.min(2.3, top - 0.1), lay ? '#2e4a6a' : '#7a2a24', '#e8d8a8', 3);
      R.shelves(O, z0 + 0.3, z1 - 0.3, 2, ['#c8c0b0', '#4a6a8a', '#8a4a3a', '#5a7a5a'], 'book', 1.0, 0.45);
      R.art(S, D / 2, 1.7, 0.5, 0.35, pal, 2);
      // waiting seats
      const [s0, s1] = span2(0.15, 0.65);
      R.ink(mixHex(pal[4], '#4a4440', 0.5), 0.9, 'fabric'); R.box(s0, 0, -2.6, s1, 0.45, -1.0);
      R.card(S, 1, 0.45, 2.6, 0.9, 0.2);
      R.table(X(1.4), -1.8, 0.28, L.wood, true);
      const gx = X(W - 0.5);
      R.ink('#6a6a68', 0.9); R.box(gx - 0.18, 0, -1.3, gx + 0.18, 0.4, -0.95);
      R.ink('#4a6a3a', 1); R.pot(f, gx, 0.4, -1.1, 0.3, 0.9, 0.7);
      lamps(-1.8, 0.6, '#d8d0c0', 0.18);
      break;
    }
    case 'gallery': {
      for (const [w, n] of [[S, 0], [O, 1]] as [Frame, number][]) for (let k = 0; k < 3; k++) {
        const x = z0 + (span * (k + 0.5)) / 3;
        R.art(w, x, 1.55, Math.min(span / 6 - 0.08, 0.3 + R.h(k, n) * 0.2), 0.35 + R.h(n, k + 3) * 0.25, pal, k + n * 2);
      }
      R.art(B, c, 1.6, Math.min(1.1, W * 0.25), 0.6, pal, 4);
      R.ink('#e0ded8', 1); R.box(c - 0.25, 0, -2.5, c + 0.25, 1, -2.0); R.ink('#8a6a40', 1); R.pot(f, c, 1, -2.25, 0.18, 0.55, 0.3);
      R.ink(L.wood, 1); R.box(c - 0.7, 0.4, -1.4, c + 0.7, 0.46, -1.05); R.leg(c - 0.55, -1.22, 0.4); R.leg(c + 0.55, -1.22, 0.4);
      if (on) for (const x of [a + 0.8, b - 0.8]) for (const z of [-1.3, -2.8]) { g.light(L.light, 1.3, true); g.rect(f, x - 0.05, top - 0.15, x + 0.05, top - 0.05, z); }
      break;
    }
    case 'salon': {
      for (let k = 0; k < 2; k++) {
        const x = z0 + 0.5 + k * 1.3, sx = X(0.8), z = flipS ? -D + x : -x;
        R.ink('#3a3430', 0.9); R.card(S, x - 0.41, 0.96, x + 0.41, 2.06, 0.02);
        R.ink('#9aa8b0', 1.3); R.card(S, x - 0.35, 1.02, x + 0.35, 2, 0.03, 0.8, 1.3);
        R.ink(['#2e2c2c', '#7a3a34', '#c8b8a8'][lay], 1); R.box(sx - 0.25, 0.45, z - 0.25, sx + 0.25, 0.6, z + 0.25); R.box(sx - 0.25, 0.6, z - 0.3, sx + 0.25, 1.1, z - 0.22); R.leg(sx, z, 0.45, 0.04);
      }
      R.ledge(S, z0 + 0.1, z1 - 0.1, 0.5, ['#d8c8c0', '#8aa0a8', '#c8a0a0', '#5a6a70'], 3);
      R.shelves(O, z0 + 0.2, z1 - 0.2, 3, ['#d8c8c0', '#8aa0a8', '#c8a0a0', '#e8e4dc', '#6a4a5a'], lay === 1 ? 'box' : 'bottle', 0.9, 0.45);
      R.counter(c - 0.6, c + 0.6, -D + 0.9, '#d8d0c8', L.wood);
      lamps(-1.8, 0.6, '#e8e0d8', 0.18);
      break;
    }
  }
}
/** Modelled depth of a room; deeper on high quality. */
export const fitDepth = (max: number, deep = false) => clamp(max - 0.3, 3, deep ? 6.5 : 4.6);
