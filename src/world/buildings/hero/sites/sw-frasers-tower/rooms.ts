// Furnished interiors and shopfronts shared by the tower base and the podium.
import { Rng } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import { LOCAL, at } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { DOWN, FIN, LEDGE, M, bev, door, face, indoors, out, pot, rail, shell, table, tone, vary, xz } from './kit';
import { menu } from './props';
import type { K } from './kit';

export const surf = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const glow = (tint: Hex, g: number, c: Hex = tint): HeroSurface => ({ mat: 'emissive', tint, glow: g, glowColor: c });

export function downlight(k: K, p: Vec3, s: HeroSurface = M.lamp, r = 0.13) {
  face(k.m.use(s), [0, 1, 2, 3, 4, 5].map((i): Vec3 => [p[0] + Math.cos(i * 1.0472) * r, p[1] - 0.02, p[2] + Math.sin(i * 1.0472) * r]), DOWN);
}
export function light(k: K, f: HeroFrame, s: number, y: number, d: number, intensity = 1, range = 8, color: Hex = '#ffdcb0', spill = false) {
  // Street fixtures aim outward, so their light stays out of the rooms behind the glass.
  if (!k.lod) k.m.light({ pos: at(f, s, y, d), color, intensity, range, ...(spill ? { dir: [out(f)[0], -0.8, out(f)[2]], cone: 1.1 } : { spill: false }) });
}

export interface Glaze { bay?: number; rows?: number[]; room?: HeroRoom; lit?: number; kelvin?: number; frame?: HeroSurface; seed?: number; doorAt?: number[]; /** interior-mapped instead of a modelled room */ mapped?: boolean; reflect?: number; blind?: number; glass?: HeroSurface; group?: number; tint?: Hex; slim?: number; seeds?: number[]; photo?: string; art?: HeroSurface }

/** Glazing with mullions and transoms: clear glass over a modelled room, or interior-mapped panes. */
export function glazing(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, o: Glaze = {}) {
  const m = k.m, n = Math.max(1, Math.round((s1 - s0) / (o.bay ?? 1.8))), w = (s1 - s0) / n;
  const w0 = { room: o.room ?? 'lobby', lit: o.lit ?? 0.45, kelvin: o.kelvin ?? 3200, reflect: o.reflect ?? 0.3 };
  if (k.lod) {
    const st = k.lod === 2 ? n : 3;
    for (let i = 0; i < n; i += st) {
      const c = Math.min(st, n - i);
      m.pane(f, s0 + i * w, y0, s0 + (i + c) * w, y1, d, { ...w0, seed: (o.seed ?? 5) + i, bars: [c, (o.rows?.length ?? 0) + 1], frameColor: '#4a4e54' });
    }
    return;
  }
  if (o.mapped) {
    const r = new Rng((o.seed ?? 5) * 13), st = o.group ?? 3;
    for (let i = 0; i < n; i += st) {
      const c = Math.min(st, n - i), bl = o.blind && r.chance(0.6) ? Math.round(o.blind * r.range(0.5, 1.5) * 20) / 20 : 0;
      m.pane(f, s0 + i * w, y0, s0 + (i + c) * w, y1, d, { ...w0, tint: o.tint ?? '#4a5256', lit: Math.round(w0.lit * r.range(0.7, 1.15) * 20) / 20, kelvin: w0.kelvin + r.pick([-200, 0, 200]), blind: bl, depth: 6, ...(o.photo ? { photo: o.photo } : {}), seed: o.seeds ? o.seeds[(i / st) % o.seeds.length] : (o.seed ?? 5) * 7 + i });
    }
  } else m.use(o.glass ?? M.clear).rect(f, s0, y0, s1, y1, d);
  m.use(o.frame ?? M.dark);
  const t = o.slim ?? 0.045;
  for (let i = 0; i <= n; i++) m.box(f, s0 + i * w - t, y0, d - 0.08, s0 + i * w + t, y1, d + t, FIN);
  for (const y of o.rows ?? []) m.box(f, s0, y - t, d - 0.08, s1, y + t, d + t, LEDGE);
  m.box(f, s0, y0, d - 0.08, s1, y0 + 0.12, d + 0.06, 17);
  m.box(f, s0, y1 - 0.12, d - 0.08, s1, y1, d + 0.06, 33);
  for (const s of o.doorAt ?? []) door(k, f, s, y0, d + 0.08);
}

export function pendant(k: K, f: HeroFrame, s: number, y: number, d: number, drop: number) {
  const mod = k.m.module(`pend${drop}`, (q) => {
    q.use(M.dark).cyl(0, 0, 0.012, -drop + 0.2, 0, 3, 0.012, false);
    q.use(surf('bronze', '#9a7a55')).cyl(0, 0, 0.24, -drop, -drop + 0.22, 12, 0.07);
    face(q.use(M.lamp), [0, 1, 2, 3, 4, 5].map((i): Vec3 => [Math.cos(i * 1.0472) * 0.2, -drop + 0.02, Math.sin(i * 1.0472) * 0.2]), DOWN);
  });
  k.m.place(mod, f, s, y, d);
}

export function sofa(k: K, f: HeroFrame, s: number, y: number, d: number, w: number, fab: HeroSurface) {
  const m = k.m, a = s - w / 2, b = s + w / 2, cush = { ...fab, tint: tone(fab.tint ?? '#777777', 1.08) };
  m.use(M.dark);
  for (const x of [a + 0.08, b - 0.08]) for (const z of [d - 0.38, d + 0.38]) m.box(f, x - 0.025, y, z - 0.025, x + 0.025, y + 0.14, z + 0.025, 9);
  bev(m.use(fab), f, a, y + 0.14, d - 0.45, b, y + 0.3, d + 0.43, 0.03, 63);
  bev(m, f, a, y + 0.3, d - 0.45, b, y + 0.82, d - 0.27, 0.05, 31);
  for (const x of [a, b - 0.16]) bev(m, f, x, y + 0.3, d - 0.27, x + 0.16, y + 0.6, d + 0.43, 0.04, 29);
  const n = Math.max(1, Math.round((w - 0.32) / 0.75)), cw = (w - 0.32) / n;
  for (let i = 0; i < n; i++) {
    const x = a + 0.16 + i * cw;
    bev(m.use(cush), f, x + 0.01, y + 0.3, d - 0.27, x + cw - 0.01, y + 0.45, d + 0.46, 0.05, 29);
    bev(m, f, x + 0.02, y + 0.45, d - 0.27, x + cw - 0.02, y + 0.86, d - 0.12, 0.05, 29);
  }
  if (n > 1) bev(m.use(surf('fabric', '#8a6a50')), f, a + 0.25, y + 0.45, d - 0.12, a + 0.65, y + 0.8, d, 0.05, 29);
}

/** Back bar of bottles and stacked crockery. */
export function shelves(k: K, f: HeroFrame, s0: number, s1: number, y: number, d: number, seed: number) {
  const m = k.m, r = new Rng(seed);
  const glass = ['#3e4a34', '#6a4a2c', '#8a8478', '#4a2e28'].map((c) => surf('paint', c, { rough: 0.3 }));
  const china = surf('paint', '#cfcac0', { rough: 0.4 });
  m.use(surf('timber', '#6e5440')).rect(f, s0, y + 1.1, s1, y + 2.85, d + 0.03);
  const n = Math.max(1, Math.round((s1 - s0) / 1.6));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; m.use(M.timberDark).box(f, s - 0.03, y + 1.1, d, s + 0.03, y + 2.85, d + 0.3, 13); }
  for (let j = 0; j < 4; j++) {
    const h = y + 1.3 + j * 0.5;
    m.use(M.timberDark).box(f, s0, h, d, s1, h + 0.05, d + 0.3, 49);
    if (j) m.use(glow('#c8b8a0', 0.35, '#ffcf90')).box(f, s0 + 0.1, h - 0.01, d + 0.18, s1 - 0.1, h, d + 0.24, 32);
    if (j === 3) break;
    for (let s = s0 + 0.2; s < s1 - 0.4; ) {
      if (r.chance(0.3)) {
        const [x, z] = xz(f, s + 0.1, d + 0.16); m.use(china).cyl(x, z, 0.12, h + 0.05, h + 0.05 + r.range(0.08, 0.2), 8); s += 0.4; continue;
      }
      const g = r.pick(glass), hh = r.range(0.2, 0.28), c = r.int(3, 6);
      m.use(g);
      for (let i = 0; i < c && s < s1 - 0.2; i++, s += 0.13) { const [x, z] = xz(f, s, d + 0.16); m.cyl(x, z, 0.045, h + 0.05, h + 0.05 + hh, 6, 0.045, false); m.cyl(x, z, 0.045, h + 0.05 + hh, h + 0.15 + hh, 6, 0.015, false); }
      s += r.range(0.15, 0.5);
    }
  }
}

export interface Shop { name: string; color?: Hex; wall?: HeroSurface; floor?: HeroSurface; accent?: HeroSurface; light?: Hex; fascia?: HeroSurface; room?: HeroRoom; font?: 'sans' | 'serif' | 'condensed'; seed: number; /** model the room */ real?: boolean; /** lettering low on the glass over a stone plinth */ low?: boolean; art?: HeroSurface; plinth?: number; signAt?: number; glass?: HeroSurface }

/** A restaurant unit: glazed front at depth d with an interior-mapped room, or a furnished one when `real`. */
export function shop(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, dep: number, o: Shop) {
  const m = k.m, r = new Rng(o.seed), top = y1 - r.range(0.6, 0.85), mid = (s0 + s1) / 2, pl = o.plinth ?? 0;
  const fas = o.fascia ?? surf('paint', '#34363a', { rough: 0.6, wear: 0.3 });
  if (k.lod) m.use(fas).rect(f, s0, top, s1, y1, d + 0.1); else rail(m.use(fas), f, s0, top, d - 0.1, s1, y1, d + 0.12, 0.03, 61);
  const doorS = s0 + (o.seed % 2 ? Math.min(2.0, (s1 - s0) / 2) : s1 - s0 - Math.min(2.0, (s1 - s0) / 2));
  const sw = Math.min(s1 - s0 - 1.2, o.name.length * 0.26 + 0.6), sc = o.signAt ?? mid + (o.seed % 2 ? 0.4 : -0.4) * Math.max(0, Math.min(1.5, (s1 - s0 - sw) / 2 - 0.3));
  const sign = { text: o.name, color: o.color ?? '#e0d6c6', glow: 0.4, font: o.font ?? 'sans', weight: 700 };
  if (o.art && k.lod < 2) m.use(o.art).rect(f, sc - 1.6, y0 + pl + 1.2, sc + 1.6, y0 + pl + 1.84, d + 0.12);
  else if (o.low) m.sign(f, sc - 1.9, y0 + pl + 0.1, sc + 1.9, y0 + pl + 1.0, d + 0.12, { ...sign, glow: 0.6 });
  else m.sign(f, sc - sw / 2, top + 0.14, sc + sw / 2, y1 - 0.14, d + 0.15, sign);
  if (pl) {
    if (k.lod) m.use(M.graniteDark).rect(f, s0, y0, s1, y0 + pl, d);
    else rail(m.use(surf('granite', '#5d6566', { wear: 0.6, rough: 0.6 })), f, s0, y0, d - 0.1, s1, y0 + pl, d + 0.1, 0.03, 17);
  } else if (!k.lod) m.use(M.graniteFoot).box(f, s0, y0 - 0.1, d - 0.1, s1, y0 + 0.02, d + 0.25, 17);
  glazing(k, f, s0, s1, y0 + pl, top, d, { bay: 1.7, room: o.room ?? 'restaurant', lit: 0.35, kelvin: 2900, seed: o.seed, doorAt: pl ? [] : [doorS], rows: [y0 + 2.9], mapped: !o.real, reflect: 0.55, tint: '#2c3236', blind: o.seed % 3 === 0 ? 0.2 : 0, glass: o.glass });
  if (k.lod) return;
  if (!pl && o.real) menu(k, f, doorS + (o.seed % 2 ? 1.7 : -1.7), y0, d + 0.7, o.seed);
  if (!o.real) { light(k, f, mid, y1 - 0.8, d + 1.2, 0.8, 7, o.light ?? '#ffcf98'); return; }

  const b = d - dep, acc = o.accent ?? M.timberDark;
  indoors(k, () => {
    shell(m, f, s0, s1, y0, y1, b, d, o.floor ?? M.timber, o.wall ?? M.plaster, surf('plaster', '#6a625a'));
    // Sushi counter with stools and a back bar.
    const c0 = s0 + (s1 - s0) * 0.32, c1 = s1 - 0.8;
    bev(m.use(acc), f, c0, y0, b + 1.2, c1, y0 + 0.95, b + 1.9, 0.03, 13);
    bev(m.use(M.timber), f, c0 - 0.05, y0 + 0.95, b + 1.15, c1 + 0.05, y0 + 1.02, b + 2.15, 0.02, 61);
    m.use(glow('#d8c8b0', 0.3, '#ffcf90')).rect(f, c0, y0 + 0.05, c1, y0 + 0.1, b + 1.91);
    m.use(M.clear).box(f, c0 + 1, y0 + 1.02, b + 1.2, c1 - 0.4, y0 + 1.3, b + 1.5, 29);
    for (let s = c0 + 0.5; s < c1; s += 0.8) {
      const [x, z] = xz(f, s, b + 2.55 + r.range(-0.05, 0.1));
      m.use(M.dark).cyl(x, z, 0.03, y0, y0 + 0.68, 5, 0.03, false); m.cyl(x, z, 0.18, y0, y0 + 0.02, 8);
      m.use(surf('fabric', '#6a4a3a')).cyl(x, z, 0.19, y0 + 0.68, y0 + 0.75, 10);
    }
    shelves(k, f, c0, c1, y0, b, o.seed);
    // Timber menu slats over the bar.
    for (let s = c0 + 0.4; s < c1 - 0.3; s += 0.32) {
      const h = r.range(0.45, 0.6);
      m.use(vary(surf('timber', '#a88a68'), Math.round(s * 3))).rect(f, s, y0 + 3.55 - h, s + 0.2, y0 + 3.55, b + 0.05);
      m.use(M.dark).rect(f, s + 0.08, y0 + 3.62 - h, s + 0.12, y0 + 3.45, b + 0.055);
    }
    bev(m.use(M.dark), f, c0 + 0.3, y0 + 1.02, b + 1.5, c0 + 0.7, y0 + 1.3, b + 1.6, 0.02, 31);
    // Wainscot and shoji screens on the side walls.
    m.use(acc).box(f, s1 - 0.04, y0, b, s1, y0 + 1.0, d - 0.2, 4);
    m.rect(f, s0, y0, s1, y0 + 1.1, b + 0.02);
    m.use({ ...glow('#b8ae9a', 0.12, '#ffd8a8') }).box(f, s1 - 0.03, y0 + 1.2, b + 3, s1, y0 + 2.8, d - 1.2, 4);
    m.use(M.timberDark);
    for (let dd = d - 1.2; dd > b + 3; dd -= 0.45) m.box(f, s1 - 0.07, y0 + 1.2, dd, s1, y0 + 2.8, dd + 0.04, 7);
    for (const h of [1.2, 1.75, 2.3, 2.8]) m.box(f, s1 - 0.08, y0 + h, b + 3, s1, y0 + h + 0.04, d - 1.2, 52);
    // Booths along the left wall.
    const fab = surf('fabric', '#5c4a40');
    for (let dd = d - 2.2; dd > b + 3.2; dd -= 2.3) {
      for (const o2 of [0, -1.7]) { bev(m.use(fab), f, s0, y0, dd + o2 - 0.5, s0 + 1.5, y0 + 0.45, dd + o2, 0.04, 31); m.box(f, s0, y0 + 0.45, dd + o2 - (o2 ? 0.5 : 0.14), s0 + 1.5, y0 + 1.15, dd + o2 - (o2 ? 0.36 : 0), 31); }
      bev(m.use(M.timber), f, s0 + 0.1, y0 + 0.72, dd - 1.15, s0 + 1.4, y0 + 0.77, dd - 0.55, 0.015, 61);
      m.use(M.dark).box(f, s0 + 0.7, y0, dd - 0.9, s0 + 0.8, y0 + 0.72, dd - 0.8, 13);
      pendant(k, f, s0 + 0.8, y1, dd - 0.85, 1.5);
    }
    m.use(M.timberDark).box(f, s0, y0 + 1.3, b + 1, s0 + 0.04, y0 + 1.36, d - 1, 56);
    for (let s = s0 + 3.4; s < s1 - 1.2; s += 2.5) for (let dd = d - 1.8; dd > b + 3.6; dd -= 2.3) {
      const [x, z] = xz(f, s + r.range(-0.2, 0.2), dd + r.range(-0.15, 0.15));
      table(k, x, y0, z, r.chance(0.5) ? 2 : 3);
      pendant(k, f, s, y1, dd, 1.5);
    }
    const [x, z] = xz(f, s1 - 0.6, d - 0.7); pot(k, x, y0, z, 0.9);
    for (let s = s0 + 0.5; s < s1; s += 1.2) m.use(M.timberDark).box(f, s, y1 - 0.2, b + 0.3, s + 0.1, y1, d - 0.3, 44);
    // Noren inside the door.
    for (let i = 0; i < 4; i++) m.use(surf('fabric', '#3c4658')).box(f, doorS - 1.1 + i * 0.56, y0 + 2.15, d - 0.3, doorS - 0.58 + i * 0.56, y0 + 2.85, d - 0.28, 3);
  }, 0.4);
  for (let s = s0 + 2.5; s < s1; s += 5) light(k, f, s, y1 - 0.8, d - dep / 2, 1.0, 8, o.light ?? '#ffcf98');
}

/** Speed gate, instanced. */
export function gate(k: K, f: HeroFrame, s: number, y: number, d: number) {
  const mod = k.m.module('gate', (q) => {
    bev(q.use({ ...M.steel, indoor: 0.3 }), LOCAL, -0.12, 0, -0.8, 0.12, 1.0, 0.8, 0.03, 31, { ...M.dark, indoor: 0.3 });
    q.use(M.clear).rect(LOCAL, 0.12, 0.45, 0.75, 1.25, 0);
    q.use({ ...glow('#5a8a66', 0.5), indoor: 0.6 }).rect(LOCAL, -0.06, 0.8, 0.06, 0.88, 0.81);
  });
  k.m.place(mod, f, s, y, d);
}
