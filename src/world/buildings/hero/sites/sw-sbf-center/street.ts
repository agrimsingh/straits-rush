// Shared street-wall kit for the frontages along Cecil Street and McCallum Street.
// Every site that uses it carries the same sheet of interior cells as the tile 'gk' in its own atlas.
// Heights passed to a Street are metres above its ground level.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at } from '../../api';
import type { HeroFrame, HeroMesh, HeroRect, HeroRoom, HeroSign, HeroSurface, HeroWindow } from '../../api';
import { CELLS, MEAN } from './sheet';

/** Atlas of a site that carries the shared sheet. */
export const atlasOf = (site: string) => `st-gcecil-c-r1/${site}/sculpt.json`;

export const WARM: Hex = '#ffdcb8', NEUTRAL: Hex = '#fff2e4', COOL: Hex = '#e2ecff';

const ROOM: Record<string, HeroRoom> = {
  lobby: 'lobby', hall: 'lobby', lobby2: 'lobby', passage: 'lobby', cafe: 'cafe', resto: 'restaurant', bistro: 'cafe', retail: 'shop',
  office: 'office', bar: 'restaurant', work: 'office-open', park: 'lobby', boutique: 'lobby', dine: 'restaurant', show: 'lobby',
};

export const rnd = (a: number, b = 0, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
const q3 = (v: number) => Math.round(v * 1000) / 1000;

export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.55, detail: 0.1, wear: 0.05, ...o });
export const lamp = (glow: number, glowColor: Hex = WARM): HeroSurface => ({ mat: 'emissive', tint: '#ece4d8', glow, glowColor });
export const FRAME: HeroSurface = { mat: 'steel-dark', tint: '#2c2f33', rough: 0.45, metal: 0.4, wear: 0.05 };
export const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#a8acae', rough: 0.35, metal: 0.6, wear: 0.05 };

/** Frame across `f` at s, running from depth d0 to d1 and facing +s (dir 1) or -s. */
export function across(f: HeroFrame, s: number, d0: number, d1: number, dir: 1 | -1): HeroFrame {
  const [a, b] = dir > 0 ? [d1, d0] : [d0, d1], p = at(f, s, 0, a), k = b > a ? 1 : -1;
  return { o: [p[0], p[2]], t: [f.n[0] * k, f.n[1] * k], n: [f.t[0] * dir, f.t[1] * dir], len: Math.abs(d1 - d0) };
}

/** A site's own atlas tile stored at the sheet's mean level. */
export const tileLit = (sculpt: string, level: number, glowColor: Hex = '#ffffff', o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'paint', tint: '#4a4642', sculpt, wear: 0, weather: 0, glow: q3(Math.max(0.001, level / MEAN / 1.6)), glowColor, ...o });

export interface Bay {
  /** Interior cell on the back wall. */
  cell: string;
  /** Mean emitted radiance of the interior: 0.02 dim, 0.06 moderate, 0.12 bright. */
  level: number;
  color?: Hex;
  /** Depth of the modelled room behind the glass. */
  depth?: number;
  /** Clear glass in front; null leaves the room open. */
  glass?: HeroSurface | null;
  side?: string;
  ceil?: string;
  /** Part of the back cell shown, [u0, u1]. */
  crop?: [number, number];
  flip?: boolean;
  /** Mullion pitch; 0 draws none. */
  pitch?: number;
  /** Height of a transom above the floor. */
  transom?: number;
  frame?: HeroSurface;
  /** Door centre along the frame. */
  door?: number;
  /** Furniture silhouettes inside. */
  props?: 'tables' | 'counter' | 'desk' | 'none';
  /** Leave out a side wall. */
  open?: 'l' | 'r' | 'lr';
  seed?: number;
}

export interface StreetOpts {
  /** For sites on a plain atlas with light boxes: the sheet's region in that atlas. */
  atlas?: HeroRect;
  /** Overall gain on emitted levels. */
  gain?: number;
  glass?: HeroSurface | null;
}

/** One frontage builder bound to a mesh. */
export class Street {
  m: HeroMesh; lod: number; g: number;
  private region?: HeroRect; private gain: number; private glass: HeroSurface | null;
  constructor(m: HeroMesh, lod: number, g: number, o: StreetOpts = {}) {
    this.m = m; this.lod = lod; this.g = g; this.region = o.atlas; this.gain = o.gain ?? 1;
    this.glass = o.glass === undefined ? { mat: 'glass-clear', rough: 0.05 } : o.glass;
  }
  get near() { return this.lod === 0; }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  use(s: HeroSurface) { this.m.use(s); return this; }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); return this; }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides); return this;
  }
  flat(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
    const a = this.p(f, s0, h, d1), b = this.p(f, s1, h, d1), c = this.p(f, s1, h, d0), e = this.p(f, s0, h, d0);
    if (down) this.m.quad(e, c, b, a); else this.m.quad(a, b, c, e); return this;
  }
  /** Wall across the frame at s, facing +s (dir 1) or -s. */
  jamb(f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, dir: number) {
    const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
    this.m.quad(this.p(f, s, h0, a), this.p(f, s, h0, b), this.p(f, s, h1, b), this.p(f, s, h1, a)); return this;
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, o: Omit<HeroSign, 'quad'>) {
    if (this.lod < 2) this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, o);
  }
  light(f: HeroFrame, s: number, h: number, d: number, color: Hex, intensity: number, range: number, live = false) {
    if (this.near) this.m.light({ pos: this.p(f, s, h, d), color, intensity, range, ...(live ? { live } : { spill: false }) });
  }
  post(f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 10) {
    const [x, , z] = this.p(f, s, 0, d); this.m.cyl(x, z, r, this.g + h0, this.g + h1, this.near ? seg : 6, r, false);
  }

  /** Surface for sheet cells emitting a mean radiance of `level`. */
  lit(level: number, color: Hex = '#ffffff', o: Partial<HeroSurface> = {}): HeroSurface {
    const k = (level * this.gain) / MEAN;
    return this.region
      ? { mat: 'paint', atlas: true, wear: 0, rough: 0.7, glow: q3(Math.max(0.001, k)), glowColor: color, ...o }
      : { mat: 'paint', tint: '#4a4642', sculpt: 'gk', wear: 0, weather: 0, glow: q3(Math.max(0.001, k / 1.6)), glowColor: color, ...o };
  }
  /** Quad showing part of a cell. Corners run bottom-left, bottom-right, top-right, top-left. */
  cellQ(cell: string, pts: Vec3[], c: HeroRect = [0, 0, 1, 1]) {
    const r = CELLS[cell]; if (!r) throw new Error(`no cell ${cell}`);
    const R = this.region ?? [0, 0, 1, 1];
    const U = (u: number) => R[0] + (R[2] - R[0]) * (r[0] + (r[2] - r[0]) * u), V = (v: number) => R[1] + (R[3] - R[1]) * (r[1] + (r[3] - r[1]) * v);
    const uv: Vec2[] = [[U(c[0]), V(c[1])], [U(c[2]), V(c[1])], [U(c[2]), V(c[3])], [U(c[0]), V(c[3])]];
    const [a, b, , d] = pts, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: Vec3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n);
    if (l < 1e-8) return;
    const N: Vec3 = [n[0] / l, n[1] / l, n[2] / l];
    // A reordered diagonal keeps the baker from stretching the whole sheet over the quad.
    this.m.raw(pts, [N, N, N, N], uv, [1, 2, 3, 1, 3, 0]);
  }
  cell(cell: string, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, c?: HeroRect) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    this.cellQ(cell, [this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d)], c);
  }
  /** Horizontal cell; the top of the image lies at d0. */
  cellH(cell: string, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false, c?: HeroRect) {
    const a = this.p(f, s0, h, d1), b = this.p(f, s1, h, d1), e = this.p(f, s1, h, d0), q = this.p(f, s0, h, d0);
    this.cellQ(cell, down ? [b, a, q, e] : [a, b, e, q], c);
  }
  cellJ(cell: string, f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, dir: number, c?: HeroRect) {
    const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
    this.cellQ(cell, [this.p(f, s, h0, a), this.p(f, s, h0, b), this.p(f, s, h1, b), this.p(f, s, h1, a)], c);
  }
  /** Crop of a room cell that keeps its proportions over w x h. */
  fit(w: number, h: number, seed = 0): [number, number] {
    const span = Math.min(1, Math.max(0.3, w / h / 1.62)), u = (1 - span) * rnd(seed, 3.1);
    return [u, u + span];
  }

  /** Glazed bay with a modelled room behind it. */
  bay(f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, o: Bay) {
    const w = s1 - s0, h = h1 - h0, col = o.color ?? WARM, L = o.level, seed = o.seed ?? Math.round(s0 * 7 + h0);
    if (this.lod === 2) {
      this.pane(f, s0, h0, s1, h1, d, { room: ROOM[o.cell] ?? 'lobby', tint: '#3a3c3e', lit: q3(Math.min(1, L * 7)), kelvin: col === COOL ? 5000 : 3400, depth: 6, seed, reflect: 0.4 });
      return;
    }
    let [u0, u1] = o.crop ?? this.fit(w, h, seed);
    if (o.flip) [u0, u1] = [u1, u0];
    const ind = { indoor: 0.35 };
    if (this.lod === 1) { this.use(this.lit(L * 0.85, col)); this.cell(o.cell, f, s0, h0, s1, h1, d, [u0, 0, u1, 1]); return; }
    const back = d - (o.depth ?? 2.4);
    this.use(this.lit(L, col, ind)); this.cell(o.cell, f, s0, h0, s1, h1, back, [u0, 0, u1, 1]);
    // By default the returns continue the same interior, which keeps its detail at grazing angles.
    const side = o.side ?? o.cell, q = o.side ? 1 : Math.min(0.6, (d - back) / h / 1.62);
    this.use(this.lit(L * (o.side ? 0.6 : 0.75), col, ind));
    if (!o.open?.includes('l')) this.cellJ(side, f, s0, h0, h1, back, d, 1, [q, 0, 0, 1]);
    if (!o.open?.includes('r')) this.cellJ(side, f, s1, h0, h1, back, d, -1, [1, 0, 1 - q, 1]);
    const n = Math.max(1, Math.round(w / 3));
    this.use(this.lit(L * 0.45, col, ind));
    for (let i = 0; i < n; i++) this.cellH('floor', f, s0 + (w * i) / n, s0 + (w * (i + 1)) / n, back, d, h0 + 0.01);
    this.use(this.lit(L * 0.7, col, ind));
    for (let i = 0; i < n; i++) this.cellH(o.ceil ?? 'ceil', f, s0 + (w * i) / n, s0 + (w * (i + 1)) / n, back, d, h1 - 0.01, true);
    this.props(f, s0, s1, h0, h1, d, back, o, col, seed);
    const glass = o.glass === undefined ? this.glass : o.glass;
    if (glass) this.use(glass).rect(f, s0, h0, s1, h1, d);
    this.mullions(f, s0, s1, h0, h1, d, o);
  }

  mullions(f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, o: Pick<Bay, 'pitch' | 'transom' | 'frame' | 'door'>) {
    const pitch = o.pitch ?? 1.6;
    if (!pitch || !this.near) return;
    const n = Math.max(1, Math.round((s1 - s0) / pitch));
    this.use(o.frame ?? FRAME);
    for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; this.box(f, x - 0.035, h0, d - 0.04, x + 0.035, h1, d + 0.05, 13); }
    if (o.transom) this.box(f, s0, h0 + o.transom - 0.04, d - 0.04, s1, h0 + o.transom + 0.04, d + 0.05, 49);
    this.rect(f, s0, h0, s1, h0 + 0.08, d + 0.04);
    if (o.door !== undefined) {
      this.use(STEEL);
      for (const q of [-0.12, 0.12]) this.box(f, o.door + q - 0.02, h0 + 0.8, d + 0.06, o.door + q + 0.02, h0 + 1.8, d + 0.1, 13);
    }
  }

  private props(f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, back: number, o: Bay, col: Hex, seed: number) {
    const kind = o.props ?? 'none', w = s1 - s0, mid = (d + back) / 2, L = o.level;
    if (kind === 'none') return;
    const body: HeroSurface = { mat: 'timber', tint: '#4a3a2e', rough: 0.6, indoor: 0.4, glow: q3(L * 1.2), glowColor: col, wear: 0 };
    if (kind === 'tables') {
      const n = Math.max(1, Math.floor(w / 2.2));
      for (let i = 0; i < n; i++) {
        const x = s0 + (w * (i + 0.5)) / n + (rnd(seed, i) - 0.5) * 0.5, z = d - 0.8 - rnd(seed, i, 2) * 0.6;
        this.use(body).box(f, x - 0.4, h0 + 0.72, z - 0.35, x + 0.4, h0 + 0.77, z + 0.35, 17);
        this.box(f, x - 0.04, h0, z - 0.04, x + 0.04, h0 + 0.72, z + 0.04, 13);
        for (const q of [-0.65, 0.65]) this.box(f, x + q - 0.04, h0, z - 0.2, x + q + 0.04, h0 + 0.85, z + 0.2, 13);
        this.use(lamp(0.5 + L * 6, col)).box(f, x - 0.1, h0 + 2.1, z - 0.1, x + 0.1, h0 + 2.25, z + 0.1, 45);
        this.use(FRAME).rect(f, x - 0.01, h0 + 2.25, x + 0.01, h1, z);
      }
    } else {
      const cw = Math.min(w - 1, kind === 'desk' ? 3 : 4.5), x = s0 + w / 2 + (rnd(seed, 9) - 0.5) * (w - cw) * 0.6;
      this.use(this.lit(L * 0.5, col, { indoor: 0.35 }));
      this.cell(kind === 'desk' ? 'wall' : 'wood', f, x - cw / 2, h0, x + cw / 2, h0 + 1.05, mid + 0.3);
      this.use(body).box(f, x - cw / 2, h0, mid - 0.3, x + cw / 2, h0 + 1.05, mid + 0.3, 28);
      this.use(this.lit(L * 2.5, col, { indoor: 0.35 })); this.cell('flat', f, x - cw / 2, h0 + 0.05, x + cw / 2, h0 + 0.1, mid + 0.31);
    }
  }

  /** Quad showing a sub-rectangle of the current tile. */
  uvq(pts: Vec3[], [u0, v0, u1, v1]: HeroRect) {
    const [a, b, , d] = pts, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n: Vec3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n);
    if (l < 1e-8) return;
    const N: Vec3 = [n[0] / l, n[1] / l, n[2] / l];
    this.m.raw(pts, [N, N, N, N], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [1, 2, 3, 1, 3, 0]);
  }
  /** Rectangle of the current tile; `run` repeats it in metres along s. */
  tile(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, run = false) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    this.uvq([this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d)], run ? [s0, 0, s1, 1] : [0, 0, 1, 1]);
  }

  /**
   * Recessed porch cut back from the face to depth `back`: returns, a soffit with downlights and a paved floor
   * that runs out to `apron`. The caller fills the back wall.
   */
  porch(f: HeroFrame, s0: number, s1: number, h0: number, h1: number, back: number, o: { wall: HeroSurface; floor: HeroSurface; soffit?: HeroSurface; level?: number; color?: Hex; apron?: number; front?: number; sides?: 'l' | 'r' | 'lr' | '' }) {
    const front = o.front ?? 0, sides = o.sides ?? 'lr', col = o.color ?? NEUTRAL, L = o.level ?? 0.03;
    this.use(o.wall);
    if (sides.includes('l')) this.jamb(f, s0, h0 - 0.5, h1, back, front, 1);
    if (sides.includes('r')) this.jamb(f, s1, h0 - 0.5, h1, back, front, -1);
    this.use(o.floor).flat(f, s0, s1, back, o.apron ?? front, h0);
    if (o.apron !== undefined && o.apron > front) this.rect(f, s0, h0 - 0.6, s1, h0, o.apron);
    if (o.soffit || this.lod === 2) { this.use(o.soffit ?? o.wall).flat(f, s0, s1, back, front, h1, true); return; }
    const n = Math.max(1, Math.round((s1 - s0) / 3));
    this.use(this.lit(L, col));
    for (let i = 0; i < n; i++) this.cellH('ceil', f, s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n, back, front, h1, true);
  }

  /** Steel handrail on posts. */
  railing(f: HeroFrame, s0: number, s1: number, h: number, d: number, s: HeroSurface = STEEL, ht = 1.0) {
    if (this.lod === 2) return;
    this.use(s).box(f, s0, h + ht - 0.05, d - 0.025, s1, h + ht, d + 0.025, 49);
    if (!this.near) return;
    this.rect(f, s0, h + ht * 0.5, s1, h + ht * 0.5 + 0.03, d);
    const n = Math.max(1, Math.round((s1 - s0) / 1.5));
    for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; this.box(f, x - 0.025, h, d - 0.025, x + 0.025, h + ht - 0.05, d + 0.025, 13); }
  }

  /** Run of bays sharing one frontage line. */
  run(f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, bays: Bay[]) {
    const w = (s1 - s0) / bays.length;
    bays.forEach((b, i) => this.bay(f, s0 + i * w, s0 + (i + 1) * w, h0, h1, d, b));
  }

  /** Light board carrying engine lettering. */
  board(f: HeroFrame, c: number, h: number, w: number, ht: number, d: number, text: string, o: { bg?: Hex; fg?: Hex; glow?: number; font?: HeroSign['font']; weight?: number; depth?: number } = {}) {
    if (this.lod === 2) return;
    this.use(paint(o.bg ?? '#1e2024')).box(f, c - w / 2, h - ht / 2, d - (o.depth ?? 0.12), c + w / 2, h + ht / 2, d, 61);
    this.sign(f, c - w / 2 + ht * 0.15, h - ht * 0.36, c + w / 2 - ht * 0.15, h + ht * 0.36, d + 0.02, { text, color: o.fg ?? '#fff4e6', glow: o.glow ?? 0.8, font: o.font, weight: o.weight ?? 700 });
  }

  /** Cantilevered canopy with downlights. */
  canopy(f: HeroFrame, s0: number, s1: number, h: number, d0: number, d1: number, o: { t?: number; edge?: HeroSurface; level?: number; color?: Hex } = {}) {
    const t = o.t ?? 0.3, col = o.color ?? WARM;
    this.use(o.edge ?? paint('#3a3d42')).box(f, s0, h, d0, s1, h + t, d1, 29);
    if (this.lod === 2) { this.flat(f, s0, s1, d0, d1, h, true); return; }
    const n = Math.max(1, Math.round((s1 - s0) / 3));
    this.use(this.lit(o.level ?? 0.03, col));
    for (let i = 0; i < n; i++) this.cellH('ceil', f, s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n, d0, d1, h, true);
  }

  /** Row of downlights in a soffit. */
  downlights(f: HeroFrame, s0: number, s1: number, d: number, h: number, pitch = 2.4, glow = 1.2, col: Hex = WARM) {
    if (!this.near) return;
    this.use(lamp(glow, col));
    const n = Math.max(1, Math.round((s1 - s0) / pitch));
    for (let i = 0; i < n; i++) { const x = s0 + ((s1 - s0) * (i + 0.5)) / n; this.flat(f, x - 0.1, x + 0.1, d - 0.1, d + 0.1, h - 0.02, true); }
  }

  /** Light spilled from a bay onto the paving in front of it. */
  spill(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, level: number, col: Hex = WARM) {
    if (!this.near) return;
    this.use(this.lit(level, col)); this.cellH('spill', f, s0, s1, d0, d1, h + 0.015);
  }

  /** Steps rising from d1 at h0 back to d0 at h1. */
  steps(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h0: number, h1: number, s: HeroSurface, n = Math.max(1, Math.round((h1 - h0) / 0.16))) {
    this.use(s);
    if (!this.near) { this.box(f, s0, h0 - 0.3, d0, s1, (h0 + h1) / 2, d1, 29); return; }
    for (let i = 0; i < n; i++) this.box(f, s0, h0 - 0.3, d0, s1, h0 + ((h1 - h0) * (i + 1)) / n, d1 - ((d1 - d0) * i) / n, 29);
  }

  /** Planter with a clipped hedge. */
  planter(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, o: { wall?: HeroSurface; ht?: number; hedge?: number; level?: number } = {}) {
    if (this.lod === 2) return;
    const ht = o.ht ?? 0.5, hh = o.hedge ?? 0.7;
    this.use(o.wall ?? { mat: 'granite', tint: '#7c7c7a', rough: 0.7, wear: 0.3 }).box(f, s0, h - 0.3, d0, s1, h + ht, d1, 29);
    const y = h + ht, a = d0 + 0.1, b = d1 - 0.1;
    this.use({ mat: 'foliage', tint: '#3c5428', wear: 0 });
    if (!this.near) { this.box(f, s0 + 0.1, y, a, s1 - 0.1, y + hh, b, 29); return; }
    // Rounded hedge section with a gently uneven top.
    const n = Math.max(1, Math.round((s1 - s0) / 1.2)), prof: [number, number][] = [[0, 0], [-0.06, 0.55], [0.12, 0.92], [0.5, 1.04], [0.88, 0.92], [1.06, 0.55], [1, 0]];
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], K = prof.length;
    for (let i = 0; i <= n; i++) {
      const x = s0 + 0.1 + ((s1 - s0 - 0.2) * i) / n, j = 0.9 + 0.2 * rnd(x, d0);
      prof.forEach(([t, v], k) => {
        pos.push(this.p(f, x, y + v * hh * j, a + (b - a) * t));
        const o2 = (t - 0.5) * 2, up = v > 0.8 ? 1 : 0.3, l = Math.hypot(o2, up);
        nrm.push([(f.n[0] * o2) / l, up / l, (f.n[1] * o2) / l]); uv.push([x, k * 0.3]);
        if (i < n && k < K - 1) { const q = i * K + k; idx.push(q, q + 1, q + K + 1, q, q + K + 1, q + K); }
      });
    }
    this.m.raw(pos, nrm, uv, idx);
    for (const [x, dir] of [[s0 + 0.1, -1], [s1 - 0.1, 1]] as const) this.jamb(f, x, y, y + hh * 0.85, a, b, dir);
  }

  /** Free-standing menu or poster stand. */
  stand(f: HeroFrame, s: number, d: number, h: number, cell = 'menu', level = 0.08) {
    if (!this.near) return;
    this.use(FRAME).box(f, s - 0.32, h, d - 0.15, s + 0.32, h + 1.5, d, 60);
    this.use(this.lit(level, NEUTRAL)); this.cell(cell, f, s - 0.3, h + 0.3, s + 0.3, h + 1.48, d + 0.01);
    this.use(FRAME).rect(f, s - 0.32, h, s + 0.32, h + 0.3, d);
  }
}
