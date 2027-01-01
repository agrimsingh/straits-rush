// Massing articulation shared by all LODs: fascia caps, cornices, spines, ledges and signature features.
import { Rng, clamp, hexToRgb, mixHex, shadeHex } from '../../core/geom';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { FacadeSpec } from '../../core/facade';
import type { Hex, Material, Params, Vec2 } from '../../core/types';
import { GREEN, SHELL, SLAB, glowSurf } from './common';
import type { T } from './common';
import type { Mass } from './massing';
import type { Trackside } from './trackside';

export const CROWNS = ['plant', 'sail', 'gantry', 'comb', 'lantern', 'garden', 'mast', 'steps'] as const;
export type Crown = (typeof CROWNS)[number];

export interface Form {
  /** solid cap below a flat roof, metres */
  cap?: number; capMat?: Material; capCol?: Hex;
  /** cornice projection at the cap */
  lip?: number;
  /** vertical solid spine on faces near `face`: [position 0..1, width m, projection m] */
  spine?: [number, number, number][]; spineCol?: Hex; slots?: boolean;
  /** compass bearing of the show side */
  face?: number;
  /** signature crown */
  crown?: 'beacon' | 'drum' | 'attic' | 'colonnade' | 'blade' | 'portal';
  /** recess character */
  notch?: 'leaf' | 'slot' | 'low' | 'high' | 'corner';
  /** lit slab edges every n floors */
  lines?: number;
  /** deep floor ledges */
  ledge?: number;
  /** solid shaft below the cap on slanted tops */
  apron?: number;
  /** sign ink */
  ink?: Hex;
  /** word mark that differs from the building's name */
  mark?: string;
  plain?: boolean; // no guessed logo
  /** lightbox behind the sign */
  board?: Hex;
  /** share of lit windows, where photos show more or less than the generic mapping */
  lit?: number;
  /** bespoke params superseding fitted ones on hero towers */
  over?: Partial<Params> & { facade?: Partial<FacadeSpec> };
  /** dimmer floors as fractions of the shaft [from, to] */
  dim?: [number, number];
  /** faces within this many degrees of `run` carry the light lines */
  run?: [number, number];
  /** solid aproned slope with a square penthouse */
  square?: boolean;
  /** distinct params for some parts or faces */
  part?: (base: number, top: number, area: number) => Partial<Params> | undefined;
  /** alternate facade on faces: 'diag' diagonal faces, 'short' short ends */
  alt?: 'diag' | 'short'; altSpec?: Partial<FacadeSpec>;
  /** lit crown steps */
  steps?: boolean;
  /** crown sign: letter height, 0 left .. 1 right, drop or lift from the shaft top, face bearings, tangent board share */
  sign?: { h?: number; at?: number; drop?: number; lift?: number; faces?: number[]; span?: number; top?: boolean };
  /** faces whose bearing lies within [bearing, tolerance] take `altSpec` */
  end?: [number, number];
  /** one louvre band at this share of the height: [share, floors, colour] */
  belt?: [number, number, Hex];
  /** solid podium cladding up to this height */
  plinth?: [number, Partial<FacadeSpec>];
  /** colour of lit lines and their strength */
  lineCol?: Hex;
  /** brightness drifts along each lit line */
  vary?: boolean;
  /** keep the given tint out of the skyline contrast stretch */
  exact?: boolean;
  /** generated massing for towers without a bespoke form */
  mass?: Mass;
  /** floors of articulated base above the lobby */
  skirt?: number;
  /** generated top under a flat roof */
  top?: 'tiers' | 'offset' | 'wings' | 'halo' | 'pergola';
  /** generated crown variant */
  crest?: 'blades' | 'cage' | 'wedge' | 'split';
  gen?: boolean;
  /** bespoke feature taken from photographs */
  feature?: Trackside;
  /** short ends take `altSpec` */
  ends?: boolean;
}
const W = '#f2f2ee';
const F: Record<string, Form> = {
  // HSBC, 21 Collyer Quay
  w46595384: { cap: 6.5, capCol: '#5a6268', lip: 0.7, spine: [[1, 3, 0.6]], face: 107, ledge: 0.25, ink: W, lit: 0.6, over: { facade: { emit: 1.2 } }, dim: [0.45, 0.62], sign: { h: 4.5, faces: [107, 17] } },
  // Ocean Financial Centre
  w172915346: { ledge: 0.45, plain: true, lines: 3, lineCol: '#1f5cff', run: [90, 120], lit: 0.25, over: { glowMode: 'bands', glow: '#4f86ff', glass: '#46586c', wall: '#98a0a6', trim: '#a4acb2' } },
  // MYP Centre
  w171999283: { cap: 1.2, capCol: '#4a5560', lip: 0.35, ink: W, sign: { h: 3, drop: 1.5, faces: [22, 98] } },
  // Maybank Tower
  w106193386: { apron: 11, capCol: '#c4c6c6', lip: 0.5, ink: '#1e1a12', board: '#ffc21a', square: true, face: 62, exact: true,
    over: { glowMode: 'none', wall: '#c2c4c4', trim: '#c8caca', frame: '#8c9094', roof: '#b4b6b6' }, lit: 0.3, sign: { h: 5.2, span: 0.58, faces: [62], lift: 0, at: 0.5 } },
  // 20 Collyer Quay
  w46595385: { exact: true, ledge: 0.3, cap: 3, capCol: '#ecece8', over: { mat: 'concrete', pattern: 'ribbon', roofline: 'parapet', roofH: 0, wall: '#f0f0ec', trim: '#f0f0ec', frame: '#8a9290', glass: '#2c3e44', bay: 4.5, split: [3, 1], win: [0.98, 0.4], sill: 0.3, recess: 0.05, fins: [0, 0], x: { plant: 0, terrace: 0, frit: 0.1, canopy: 5, crest: 'auto', glassSide: 0 }, facade: { glassSpandrel: false, reflect: 0.7 } }, sign: { h: 3.5, drop: 4 } },
  // 16 Collyer Quay
  w407926393: { crown: 'beacon', lip: 0.5, cap: 1.5, ledge: 0.3, plain: true },
  // CapitaSpring
  w694047464: { notch: 'leaf', cap: 0, lip: 0, exact: true, over: { glass: '#2e363e', wall: '#262c32', facade: { reflect: 0.8 } } },
  // Six Battery Road
  w172916311: { cap: 5, capCol: '#7c6a58', lip: 0.4, spine: [[0, 2.5, 0.5], [1, 2.5, 0.5]], face: 96, plain: true },
  // Singapore Land Tower
  w46595418: { ink: W, cap: 7.5, capMat: 'paint', capCol: '#46536a', belt: [0.5, 2, '#b0b4b8'], over: { roofline: 'parapet', roofH: 0 }, sign: { h: 5, faces: [52, 322, 142], at: 0.5, drop: 1.2 } },
  // IOI Central Boulevard
  w1206694672: { cap: 3, capMat: 'louvre', lip: 0.4, notch: 'slot', ledge: 0.35 },
  // Bank of China
  w106193390: { cap: 7, capCol: '#d0d0cc', lip: 0.5, crown: 'attic', spine: [[0.5, 1.8, 0.5]], spineCol: '#4c6888', face: 63, exact: true, plinth: [32, { pattern: 'vertical', mat: 'stone', wall: '#eeeeea', trim: '#f0f0ec', frame: '#1e2226', glass: '#1c2026', bay: 4.2, floor: 11, win: [0.36, 0.94], split: [1, 2], recess: 0.1, reflect: 0.5, lit: 0.3, glassSpandrel: false, frit: 0 }] },
  // OUE Bayfront
  w679032154: { crown: 'colonnade', notch: 'low', face: 93, lines: 1, vary: true, run: [115, 105], ink: W, dim: [0.7, 1], capCol: '#7a7c7e', exact: true, sign: { h: 6.5, at: 0, faces: [93, 296], drop: 1.2 },
    over: { glass: '#2a2c30', wall: '#161719', trim: '#34363a', frame: '#34363a', win: [0.98, 0.62], sill: 0.19, roofH: 15, facade: { reflect: 0.45, glassSpandrel: false } } },
  // Chevron House
  w106193388: { crown: 'drum', spine: [[0.5, 6, 1.4]], slots: true, face: 95, ledge: 0.3 },
  // NTUC Centre
  w172915350: { spine: [[0, 4, 1]], spineCol: '#b49c66', face: 123, notch: 'slot', crown: 'portal' },
  // Raffles Link
  w46594821: { lines: 1, lip: 1.6, cap: 1.5, capCol: '#c8caca' },
  // Asia Square
  w407941850: { plain: true, cap: 0.8, lit: 0.28, over: { facade: { frit: 0.08, emit: 0.9 } } }, w407941851: { cap: 0.8, over: { facade: { frit: 0.08 } } },
  // South Beach Tower
  w427064886: { ledge: 0.9, cap: 3, lip: 1.2 },
  // Frasers Tower
  // a folded veil shaped like an arch on the south-west face
  w627103707: { feature: 'gateway', lit: 0.3, exact: true, over: { glass: '#3a5480', wall: '#2e4262', facade: { reflect: 0.8, glassSpandrel: true, blinds: 0.1 }, x: { plant: 0, terrace: 0, frit: 0.2, canopy: 5, crest: 'frame', glassSide: 0 } } },
  // SGX Centre
  w47345025: { crown: 'blade', ledge: 0.5, over: { facade: { split: [4, 2], frameW: 1.4 } } }, w47345024: { crown: 'blade', ledge: 0.5, over: { facade: { split: [4, 2], frameW: 1.4 } } },
  // 18 Robinson
  w424896147: { cap: 0, plain: true },
  // Prudential Tower
  w171999306: { ink: '#ff3b30', cap: 4, crown: 'attic', sign: { h: 4.5, drop: 4.5 } },
  // Manulife, Samsung Hub
  w171999340: { cap: 2.5, lip: 0.8, spine: [[0, 3, 0.6], [1, 3, 0.6]], face: 60 },
  w146335667: { cap: 0, lip: 0.6, ledge: 0.4 },
  // One George Street
  w47300930: { cap: 2, capCol: '#4a4440', ink: '#f4f2ee', lines: 0, exact: true, sign: { h: 7, at: 1, drop: 3, faces: [121, 301], top: true }, end: [30, 30],
    over: { glass: '#6e6258', wall: '#5a5048', frame: '#8c8076', trim: '#7a7068', win: [0.98, 0.62], x: { plant: 0, terrace: 0, frit: 0.1, canopy: 5, crest: 'colonnade', glassSide: 0 }, facade: { glassSpandrel: false, reflect: 0.8 } },
    altSpec: { pattern: 'mullion', glass: '#26282c', wall: '#1e2023', frame: '#3a3c40', bay: 3.1, win: [0.98, 0.8], reflect: 0.8 } },
  // stand-ins for landmarks not yet built
  w171999304: { alt: 'diag', altSpec: { pattern: 'mullion', mat: 'metal', glass: '#262c38', wall: '#20242c', frame: '#4a5260', win: [0.98, 0.8], bay: 3, split: [2, 1], glassSpandrel: true, reflect: 0.45 }, exact: true, over: { wall: '#5a5452', trim: '#625c5a', glass: '#262c38', facade: { reflect: 0.45 } }, steps: true, plain: true, cap: 0 },
  w116905040: { notch: 'high', plain: true },
  w116905042: { plain: true },
  w116905041: { spine: [[0, 1.5, 1], [1, 1.5, 1]], spineCol: '#b8c0c8', face: 60, sign: { h: 7, faces: [7, 98] } },
  w47345006: { spine: [[0.15, 1.5, 1.2], [0.85, 1.5, 1.2]], spineCol: '#2e3a40', face: 60, cap: 3, plain: true, part: (_b, top) => (top < 60 ? { mat: 'metal', pattern: 'grid', wall: '#c3c4c0', trim: '#c3c4c0', glass: '#333e45', bay: 6, win: [0.8, 0.6], ledge: 0 } : top < 200 ? { glass: '#3c5470', ledge: 0 } : undefined) },
  w463857949: { cap: 4, capMat: 'louvre', lip: 0.6, plain: true, part: (_b, _t, a) => (a < 250 ? { pattern: 'blank', mat: 'metal', wall: '#6c7478' } : undefined) },
  w47345009: { alt: 'short', altSpec: { pattern: 'punched', win: [0.5, 0.5], bay: 3, split: [1, 1] }, plain: true, // the upper floors read as even pale glazing from Anson Road
    part: (b) => (b > 185 ? { mat: 'glass', pattern: 'mullion', glass: '#48668a', wall: '#4e6684', frame: '#7e90a4', bay: 3, win: [0.98, 0.8], split: [2, 1] } : b > 160 ? { mat: 'glass', pattern: 'mullion', glass: '#48668a', wall: '#6a7e96', trim: '#7e90a4', frame: '#7e90a4', bay: 4.5, win: [0.98, 0.7], sill: 0.15, split: [3, 1], recess: 0.05 } : undefined) },
  w393100849: { cap: 3, plain: true },
};

/** Direction from which race drivers mostly see the CBD and Marina Centre towers. */
export const showSide = (c: Vec2) => { const [x, z] = c[1] < -900 ? [560, -740] : [300, -350]; return (Math.atan2(x - c[0], c[1] - z) * 180) / Math.PI; };
export const inSlice = (c: Vec2) => c[0] > -1500 && c[0] < 1600 && c[1] < 1100 && c[1] > -1900;
const off = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

export const hasForm = (id: string) => id in F;
export function formOf(id: string, c: Vec2, h: number, style: string, solid: boolean, seed: number): Form {
  const f = F[id]; if (f) return f;
  if (h < 55) return h >= 45 ? { gen: true, skirt: seed % 3 ? 2 : 0 } : h >= 25 ? { gen: true } : {};
  const k = seed % 5, face = showSide(c) + ((seed >> 4) % 3 - 1) * 50, r = new Rng(seed ^ 0x2c1b3c6d);
  const skirt = r.chance(0.65) ? r.int(2, 3) : 0;
  const top = r.pick(['tiers', 'offset', 'wings', 'halo', 'pergola', 'offset', 'wings'] as const);
  const crest = r.pick(['blades', 'cage', 'wedge', 'split', undefined] as const);
  const gen: Form = { gen: true, skirt, top, crest: style === 'sky-garden' ? undefined : crest };
  if (solid || style === 'framed') return { ...gen, face, cap: 3 + (k % 3), lip: 0.6, crown: k < 2 ? 'attic' : undefined };
  if (style === 'flush') return { ...gen, face, cap: 1.2, lip: 0.3 };
  return { ...gen, face, cap: 2.5 + (k % 2), capMat: 'louvre', lip: 0.5, ledge: style === 'sunshade' ? undefined : k === 3 ? 0.35 : undefined };
}

/** Whether a face takes the alternate facade. */
export const altFace = (t: T, bearing: number, len: number) => (t.form.ends ? t.part.top > 40 && len > 6 && len < t.part.obb.hu * 1.3 && Math.abs(Math.sin(((bearing * Math.PI) / 180) - Math.atan2(t.part.obb.u[0], -t.part.obb.u[1]))) < 0.4 : t.form.end ? t.part.top > 60 && off(bearing, t.form.end[0]) < t.form.end[1] : t.form.alt === 'diag' ? t.part.area > 1000 && off(bearing % 90, 45) < 20 : t.form.alt === 'short' && t.p.mat !== 'glass' && len > 20 && off(bearing % 180, 122) < 20);

export const solidSurf = (t: T, col: Hex = t.p.wall, mat?: Material, k = 0) => {
  const m = mat ?? (t.cladding === 'metal' ? 'paint' : t.cladding);
  if (k && t.glow) glowSurf(t, m, col, k); else t.g.surf(m, col);
};

const dims = (c: Hex) => { const [r, g, b] = hexToRgb(c); return r + g + b; };

/** Faces chosen to carry signature features. */
export function showFaces(t: T, n = 2) {
  const face = t.form.face ?? showSide(t.part.obb.c);
  return t.part.edges.filter((e) => e.len >= 12 && e.ctx.abut < t.part.top - 30).sort((a, b) => off(a.bearing, face) - a.len * 0.6 - (off(b.bearing, face) - b.len * 0.6)).slice(0, n);
}

/** A ring band projecting `d` from the wall. */
export function band(t: T, poly: Vec2[], y0: number, y1: number, d: number) {
  if (t.lod > 1) t.g.sweep(poly, y0, [[d + 0.3, 0], [d + 0.3, y1 - y0]]);
  else { const h = y1 - y0, c = Math.min(0.1, h * 0.2, d * 0.3); t.g.sweep(poly, y0, t.lod ? [[d, 0], [d, y1 - y0], [0, y1 - y0]] : [[-0.05, 0], [d - c, 0], [d, c], [d, h - c], [d - c, h], [-0.05, h]]); }
}

/** Light lines without coloured strips showing by day. `w` widens with distance. */
export function led(t: T, col: Hex = t.p.glow, I = 2.2) { t.g.surf({ mat: 'paint', color: shadeHex(mixHex(col, '#808488', 0.5), 0.8), glow: I * 1.6 }); }

/** Height of the solid cap under the roof. */
export function capH(t: T, H: number, flat: boolean): number {
  const { form, part, p } = t;
  if (H < 8 || part.area < 150 || p.pattern === 'blank' || !t.rich) return 0;
  return Math.min(H * 0.15, flat ? (part.top > t.ctx.b.h * 0.8 ? form.cap ?? 0 : Math.min(1.5, form.cap ?? 0)) : form.apron ?? 0);
}

/** Fascia, cornice, spines and ledges. Returns the height at which glazing stops. */
export function articulate(t: T, poly: Vec2[], y0: number, y1: number, flat: boolean, edges = t.part.edges): number {
  const { g, p, lod, form, part } = t, H = y1 - y0, gy = t.ctx.b.groundY;
  if (H < 8 || part.area < 150 || p.pattern === 'blank' || !t.rich) return y1;
  const col = form.capCol ?? (t.ch && form.capMat !== 'louvre' ? t.ch.clad : null) ?? (t.cladding === 'metal' && form.capMat === 'louvre' ? mixHex(p.glass, p.trim, 0.35) : flat && p.mat === 'glass' ? mixHex(p.glass, p.trim, 0.4) : p.wall);
  const tall = part.top > t.ctx.b.h * 0.8;
  const cap = capH(t, H, flat);
  const top = y1 - cap;
  const hidden = lod < 2 && edges.some((e) => e.ctx.abut > part.top - cap - 1);
  if (cap > 0 || form.lip) {
    if (cap > 0) {
      solidSurf(t, col, form.capMat, form.sign && form.capMat === 'paint' ? 0.2 : 1.2);
      if (hidden && lod < 2) for (const e of edges) { if (e.ctx.abut < part.top - 1) g.rect(frameOf(e, top), 0, 0, e.len, cap, 0); } else g.walls(poly, top, y1);
    }
    if (form.lip && !hidden && lod < 2) {
      solidSurf(t, mixHex(col, p.trim, 0.6), undefined, 1);
      band(t, poly, y1 - Math.min(1.1, Math.max(0.6, cap * 0.2)), y1, form.lip);
      if (cap > 3) band(t, poly, top - 0.3, top + 0.4, form.lip * 0.6);
    }
  }
  {
    if (form.spine && H > 40 && (t.hero || tall)) for (const e of showFaces(t, form.spine.length > 1 ? 2 : 1)) {
      const lo = Math.max(y0, gy + e.ctx.abut), f = frameOf(e, lo), h = top - lo; if (h < 10) continue;
      for (const [u, w0, d] of form.spine) {
        const w = Math.min(w0, e.len * 0.3), s = clamp(e.len * u - w / 2, 0, e.len - w), sc = form.spineCol ?? (dims(p.wall) === dims(p.trim) ? shadeHex(p.wall, 0.9) : mixHex(p.wall, p.trim, 0.5));
        solidSurf(t, p.mat === 'glass' && !form.spineCol ? p.trim : sc);
        g.box(f, s, 0, 0, s + w, h, d, lod > 1 ? F_FRONT | F_LEFT | F_RIGHT : SHELL | F_TOP | F_BOTTOM, 0.8);
        if (form.slots) { g.surf({ mat: 'paint', color: shadeHex(p.glass, 0.5), glow: 0.25 }); g.rect(f, s + w * 0.38, 2, s + w * 0.62, h - 2, d + (lod ? 0.25 : 0.05)); }
        if (p.glowMode === 'edges') { led(t, p.glow, 3); g.rect(f, s, 0, s + [0.35, 0.6, 1.1][lod], h, d + 0.15); }
      }
    }
  }
  return top;
}

/** Ledges spaced to a triangle allowance, kept at every spacing that fits. */
export function ribs(t: T, faces: { f: Frame; len: number; lo: number; e: number }[], y0: number, y1: number, d: number, allow: number, cut?: (e: number, y: number) => [number, number][], clear = 0.15) {
  const { g, p, lod, form } = t, fl = t.floor;
  const lines = p.glowMode === 'bands' && t.glow ? form.lines ?? 2 : form.lines && t.glow ? form.lines : 0;
  if ((!d && !lines) || !faces.length || allow < 8) return;
  const run = form.run, on = (q: { f: Frame }) => !run || off((Math.atan2(q.f.nx, -q.f.nz) * 180) / Math.PI, run[0]) < run[1];
  if (form.vary && lines && faces.length) {
    const lit = faces.filter(on), i0 = Math.ceil((y0 - t.v0) / fl + 0.3), i1 = Math.floor((y1 - 1 - t.v0) / fl), segs = (l: number) => (lod > 1 ? 1 : Math.max(1, Math.round(l / (lod ? 18 : 10))));
    const cost = lit.reduce((s, q) => s + segs(q.len) * 2, 0) * Math.max(1, i1 - i0 + 1), step = Math.max(lines, Math.ceil(cost / Math.max(8, allow)));
    const col = mixHex(shadeHex(p.trim, 1.2), shadeHex(p.glow, 0.8), 0.45), th = [0.3, 0.55, 0.8][lod];
    for (let i = i0; i <= i1; i += step) for (const q of lit) {
      const y = t.v0 + i * fl + 0.3; if (y < q.lo + 0.5) continue;
      const n = segs(q.len), h = y - q.f.y, row = 0.85 + 0.15 * Math.sin(i * 1.7);
      for (let k = 0; k < n; k++) {
        const I = row * (0.5 + 0.5 * (0.5 + 0.5 * Math.sin(i * 2.3 + k * 1.9 + q.e)));
        g.surf({ mat: 'paint', color: col, glow: 4 * I });
        g.rect(q.f, (q.len * k) / n, h - th / 2, (q.len * (k + 1)) / n + (k === n - 1 ? 0.3 : 0), h + th / 2, [1.05, 0.6, 1.1][lod]);
      }
    }
    return;
  }
  const first = Math.ceil((y0 - t.v0) / fl + 0.3), n = Math.floor((y1 - 1 - (t.v0 + first * fl)) / fl) + 1;
  if (n < 1) return;
  const cost = lod ? 2 : 6, every = Math.max(1, Math.ceil((n * faces.length * cost) / allow)), everyL = lod > 1 || (lod && !form.lines) ? Math.max(lines, Math.ceil((n * faces.length * 2) / allow)) : lines;
  const th = lod > 1 ? 1.4 : lod ? clamp(0.45 * every, 0.5, 1) : 0.35;
  const yy = (i: number) => t.v0 + (first + i) * fl + (p.pattern === 'ribbon' || p.pattern === 'bands' || p.pattern === 'grid' ? p.sill * fl * 0.5 : 0.2);
  const col = p.mat === 'glass' ? p.trim : mixHex(p.wall, p.trim, 0.6);
  for (let pass = 0; pass < 2; pass++) {
    if (pass ? !lines : !d || (lod && every > 3)) continue;
    if (pass && form.lineCol) g.light(form.lineCol, [1.8, 1.8, 1.8][lod]); else if (pass) g.surf({ mat: 'paint', color: mixHex(shadeHex(col, 0.75), shadeHex(p.glow, 0.6), 0.5), glow: [3, 2.8, 3.2][lod] }); else solidSurf(t, col);
    for (const q of faces) if (!pass || on(q)) for (let i = 0; i < n; i += pass ? everyL : every) {
      const y = yy(i); if (y < q.lo + 0.5) continue;
      const h = y - q.f.y, o = d ? (lod ? 0.35 : pass ? Math.max(d, clear) : d) : clear;
      for (const [a, b] of (!pass && cut?.(q.e, y)) || [[0, q.len]]) {
        if (b - a < 0.5) continue;
        if (pass) g.rect(q.f, a === 0 ? -o * 0.5 : a, h - (lod > 1 ? 0.6 : lod ? 0.25 : 0.16) * (form.lineCol ? 1.6 : 1), b + o * 0.5, h + 0.08, o + (lod > 1 ? 0.8 : lod ? 0.15 : 0.04));
        else if (lod) g.rect(q.f, a, h - th / 2, b, h + th / 2, o); else g.box(q.f, a, h - th / 2, 0, b, h + th / 2, o, SLAB);
      }
    }
  }
}

export const ringFaces = (poly: Vec2[], y: number) => poly.map((q, i) => { const f = frameBetween(q, poly[(i + 1) % poly.length], y); return { f, len: f.len, lo: y, e: -1 }; }).filter((q) => q.len > 3);

/** Podium treatment: storey bands, piers, a lit edge and planting along the parapet. */
export function podiumFace(t: T, edges: T['part']['edges'], y0: number, y1: number, allow: number) {
  const { g, p, lod, ctx } = t, gy = ctx.b.groundY;
  if (lod > 1) return;
  const faces = edges.filter((e) => e.len > 4 && gy + e.ctx.abut < y1 - 3).map((e) => { const lo = Math.max(y0, gy + e.ctx.abut); return { f: frameOf(e, lo), len: e.len, lo, e: e.i }; });
  if (!faces.length) return;
  const per = faces.reduce((s, q) => s + q.len, 0), step = Math.max(lod ? 12 : 6, (per * (lod ? 2 : 6)) / Math.max(10, allow * 0.45));
  solidSurf(t, t.cladding === 'metal' ? mixHex(p.trim, p.wall, 0.3) : p.trim);
  let acc = 0;
  for (const q of faces) {
    const h = y1 - q.lo, w = lod ? 1 : 0.8;
    for (; acc < q.len; acc += step) g.box(q.f, acc, 0, 0, Math.min(q.len, acc + w), h, lod ? 0.4 : 0.5, lod ? F_FRONT : SHELL, 0.8);
    acc -= q.len;
    g.box(q.f, 0, h - 0.8, 0, q.len, h, lod ? 0.5 : 0.8, lod ? F_FRONT : SLAB);
  }
  led(t, '#ffd8a0', 1.2);
  for (const q of faces) g.rect(q.f, 0, 0.1, q.len, 0.1 + (lod ? 0.45 : 0.2), lod ? 0.6 : 0.6);
  if (t.seed % 3 !== 0 || p.top === 'garden') {
    g.surf('foliage', GREEN[1], 0.9);
    for (const q of faces) g.box(q.f, 0.5, y1 - q.lo - 1.1, 0, q.len - 0.5, y1 - q.lo - 0.8 + (lod ? 0.9 : 0.8), lod ? 0.55 : 1, lod ? F_FRONT : SHELL | F_TOP, 0.9);
  }
  ribs({ ...t, form: {}, glow: false, p: { ...p, glowMode: 'none' } }, faces, y0, y1 - 1, 0.4, allow * 0.4);
}

/** Continuous LED strip from a to b on a face. */
export function stroke(t: T, f: Frame, a: Vec2, b: Vec2, d: number) {
  const w = [0.18, 0.3, 0.6][t.lod], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w, ny = (dx / l) * w;
  t.g.quad(at(f, a[0] - nx, a[1] - ny, d), at(f, b[0] - nx, b[1] - ny, d), at(f, b[0] + nx, b[1] + ny, d), at(f, a[0] + nx, a[1] + ny, d));
}

/** Share of lit office windows -> the facade shader's `lit`, which scales by 0.62 and stretches contrast. */
export const shaderLit = (share: number) => (share <= 0.07 ? share : clamp(0.15 + (share - 0.1) * 1.75, 0.08, 1.3));
