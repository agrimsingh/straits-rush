// Drawing helpers for the frontages modelled one building at a time.
import { bevelBox, closeSwap, louvres, revealBox, trimBox, windowFrame } from '../../../core/detail';
import type { FacadeSpec } from '../../../core/facade';
import { orient } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import type { RoomSet, Scan } from '../../../core/scans';
import type { Opening } from '../../../core/shapes';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween } from '../../../core/sink';
import type { FontFace, Frame, Sink, Surf } from '../../../core/sink';
import type { Hex, Interior, Material, Part, Vec2, Vec3 } from '../../../core/types';
import type { RoomId, RoomPin } from '../../../rooms/catalog';
import { roomSetOf } from '../../../rooms/catalog';
import { fitRoom, markGraded, roomsLive } from '../../../rooms/pin';
import { estimateAspect } from '../../../text/measure';

export const TV = F_FRONT | F_LEFT | F_RIGHT, TH = F_FRONT | F_TOP | F_BOTTOM, BOX = TV | F_TOP | F_BOTTOM, POST = TV | F_BACK, SOLID = POST | F_TOP;
export const plan2 = (f: Frame, s: number, d: number): Vec2 => { const p = at(f, s, 0, d); return [p[0], p[2]]; };
export const ringIn = (f: Frame, s0: number, d0: number, s1: number, d1: number): Vec2[] => orient([plan2(f, s0, d0), plan2(f, s1, d0), plan2(f, s1, d1), plan2(f, s0, d1)]);
export const noise = (a: number, b = 0, c = 0) => { const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return v - Math.floor(v); };
export const S = (mat: Material, color: Hex, scan?: Scan | 'none', o: Partial<Surf> = {}): Surf => ({ mat, color, scan, ...o });
export const O = (s0: number, h0: number, s1: number, h1: number): Opening => ({ s0, h0, s1, h1 });

const INSIDE: Partial<Record<RoomSet, Interior>> = { shop: 'shop', cafe: 'food', restaurant: 'food', kopitiam: 'food', lobby: 'lobby', office: 'office', 'office-open': 'office', meeting: 'office', dark: 'dark', plant: 'lobby' };

/** Light colour and brightness of a room fitted to one building's photos. */
export interface Grade { tint: Hex; day: number; night: number }

export class Pen {
  g: Sink; near: boolean; far: boolean; y: number;
  constructor(public ctx: BuildCtx, public part: Part, wear = 0.3) {
    this.g = ctx.g; this.near = ctx.lod === 0; this.far = ctx.lod === 2; this.y = ctx.b.groundY;
    this.g.baseSlot = this.spec({ pattern: 'blank', wear, grime: 0.8 });
  }
  spec(o: Partial<FacadeSpec>) { return this.ctx.spec(this.part.p, { glowMode: 'none', group: 1, structure: 0, mechEvery: 0, autoRelief: false, split: [1, 1], recess: 0.1, wear: 0.25, ...o }); }
  use(s: Surf) { this.g.surf(s); return this; }

  /** Frame between two points given in another frame. */
  sub(f: Frame, a: Vec2, b: Vec2) { return frameBetween(plan2(f, a[0], a[1]), plan2(f, b[0], b[1]), f.y); }
  rect(f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, lo = 1, hi = lo) { this.g.rect(f, s0, h0, s1, h1, d, undefined, lo, hi); }
  /** Box with softened front edges near the camera. */
  box(f: Frame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, faces = BOX, bevel = 0.04, ao = 0.7) {
    if (this.near) bevelBox(this.g, f, s0, h0, d0, s1, h1, d1, { bevel, faces, aoIn: ao });
    else this.g.box(f, s0, h0, d0, s1, h1, d1, faces, ao);
  }
  trim(f: Frame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, faces = TV, ao = 0.7) { trimBox(this.g, f, s0, h0, d0, s1, h1, d1, faces, ao); }
  quad(f: Frame, a: Vec3, b: Vec3, c: Vec3, d: Vec3, ao?: [number, number, number, number]) {
    const P = (q: Vec3) => at(f, q[0], q[1], q[2]); this.g.quad(P(a), P(b), P(c), P(d), ao);
  }
  floor(f: Frame, s0: number, d0: number, s1: number, d1: number, h: number, inner = 0.7, outer = 1) { this.quad(f, [s0, h, d1], [s1, h, d1], [s1, h, d0], [s0, h, d0], [outer, outer, inner, inner]); }
  ceil(f: Frame, s0: number, d0: number, s1: number, d1: number, h: number, inner = 0.55, outer = 0.8) { this.quad(f, [s0, h, d0], [s1, h, d0], [s1, h, d1], [s0, h, d1], [inner, inner, outer, outer]); }
  reveal(f: Frame, o: Opening, d: number, depth: number, ao = 0.55, sill = true) { revealBox(this.g, f, o, depth, { d, ao, sill }); }

  /** Wall face with openings, in rows so that openings may stack. */
  wall(f: Frame, s0: number, h0: number, s1: number, h1: number, holes: Opening[], d = 0, emit?: (a: number, b: number, c: number, e: number) => void) {
    const R = emit ?? ((a, b, c, e) => this.rect(f, a, b, c, e, d));
    const cuts = [...new Set([h0, h1, ...holes.flatMap((o) => [o.h0, o.h1]).filter((h) => h > h0 && h < h1)])].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1]; let x = s0;
      for (const o of holes.filter((q) => q.h0 <= a + 1e-6 && q.h1 >= b - 1e-6).sort((p, q) => p.s0 - q.s0)) { if (o.s0 > x) R(x, a, o.s0, b); x = Math.max(x, o.s1); }
      if (s1 > x) R(x, a, s1, b);
    }
  }

  /** Louvre panel recessed behind the face at d. */
  louvre(f: Frame, o: Opening, d: number, depth: number, col: Hex, pitch = 0.14) {
    const g = this.g, i = d - depth;
    if (!this.near) { g.surf({ mat: 'louvre', color: col }); g.rect(f, o.s0, o.h0, o.s1, o.h1, i, undefined, 0.9, 0.8); return; }
    closeSwap(this.ctx, () => { g.surf({ mat: 'louvre', color: col }); g.rect(f, o.s0, o.h0, o.s1, o.h1, i, undefined, 0.95, 0.8); }, () => {
      g.surf({ mat: 'paint', color: '#2a2c2e' }); g.rect(f, o.s0, o.h0, o.s1, o.h1, i - 0.08, undefined, 0.6, 0.5);
      g.surf({ mat: 'paint', color: col, rough: 0.3 }); louvres(g, f, o, i + 0.03, pitch, 0.1, false, true);
    }, { shadow: 'keep' });
  }

  /** Glazing onto one interior. */
  room(f: Frame, pin: RoomId, s0: number, h0: number, s1: number, h1: number, d: number, seed: number, o: RoomPin & { emit?: number; glass?: Hex; reflect?: number; grade?: Grade } = {}) {
    const { emit = 0.8, glass = '#3e4448', reflect = 0.8, grade, ...rest } = o, set = roomSetOf(pin), inside = INSIDE[set] ?? 'shop';
    const dim = !roomsLive() && (inside === 'shop' || inside === 'food' || inside === 'lobby');
    if (grade && roomsLive()) {
      const g = this.g, v0 = g.vertexCount;
      const graded = this.spec({ interior: inside, rooms: set, lit: 1, emit: grade.night, zone: grade.day, glow: grade.tint, warm: rest.warm ?? 0.8, blinds: 0, glass, reflect, depth: 8, frame: '#2e3032', floorRun: 8 });
      g.pane(f, graded, s0, h0, s1, h1, d, { room: fitRoom(pin, s0, h0, s1, h1), ...rest, pin, seed: seed % 256 });
      markGraded(g.raw().nrm, v0, g.vertexCount);
      return;
    }
    const slot = this.spec({ interior: dim ? 'civic' : inside, rooms: set, lit: 1, emit, warm: rest.warm ?? 0.6, blinds: 0, glass, reflect, depth: 8, frame: '#2e3032' });
    const w = s1 - s0, h = h1 - h0;
    if (roomsLive()) { this.g.pane(f, slot, s0, h0, s1, h1, d, { room: fitRoom(pin, s0, h0, s1, h1), ...rest, pin, seed: seed % 256 }); return; }
    const n = Math.max(1, Math.round(w / (h * 1.7)));
    for (let i = 0; i < n; i++) this.g.pane(f, slot, s0 + (i * w) / n, h0, s0 + ((i + 1) * w) / n, h1, d, { seed: (seed + i * 37) % 256 });
  }
  frame(f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, col: Hex, every = 1.6, rows = 1, w = 0.06) {
    if (!this.near) return;
    this.g.surf({ mat: 'metal', color: col, rough: -0.2 });
    windowFrame(this.g, f, s0, h0, s1, h1, d, w, 0.08, Math.max(1, Math.round((s1 - s0) / every)), rows);
  }

  text(f: Frame, c: number, h: number, maxW: number, maxH: number, d: number, text: string, fg: Hex, o: { face?: FontFace; glow?: number; bg?: Hex; sub?: string; boardGlow?: number } = {}) {
    if (this.far) return;
    const han = /[\u3400-\u9fff]/.test(text), ratio = (o.sub ? Math.max(text.length, o.sub.length * 0.8) * 0.36 : text.length * (han ? 1.05 : o.face === 'condensed' ? 0.48 : 0.62)) + 0.4;
    const hh = Math.min(maxH, maxW / ratio), w = hh * ratio;
    this.g.sign(f, c - w / 2, h - hh / 2, c + w / 2, h + hh / 2, d, { text, sub: o.sub, fg, bg: o.bg, face: o.face ?? 'bold', cutout: !o.bg, glow: o.glow ?? 1.4, boardGlow: o.boardGlow, far: !this.near });
  }
  disc(f: Frame, s: number, h: number, r: number, d: number, n = 16) { this.g.shape(f, Array.from({ length: n }, (_, i) => [s + r * Math.cos((i / n) * 6.2832), h + r * Math.sin((i / n) * 6.2832)] as Vec2), d); }
  /** Cut-out lettering filling a w × h box, measured from the glyphs. */
  letters(f: Frame, c: number, h: number, w: number, maxH: number, d: number, text: string, fg: Hex, face: FontFace = 'bold', glow = 1.2, stretch = 1) {
    if (this.far) return;
    const k = estimateAspect(text, undefined, face) * stretch, hh = Math.min(maxH, w / k), ww = hh * k;
    this.g.sign(f, c - ww / 2, h - hh / 2, c + ww / 2, h + hh / 2, d, { text, fg, face, cutout: true, glow, far: !this.near });
  }
  /** Flat triangle in a wall frame, counter-clockwise seen from its front. */
  tri(f: Frame, a: Vec3, b: Vec3, c: Vec3) { this.g.face3(at(f, a[0], a[1], a[2]), at(f, b[0], b[1], b[2]), at(f, c[0], c[1], c[2])); }
  /** Upright walls along a plan outline of [s, d] points running left to right as seen from outside. */
  fold(f: Frame, pts: Vec2[], h0: number, h1: number, lo = 1, hi = lo) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [s0, d0] = pts[i], [s1, d1] = pts[i + 1];
      this.quad(f, [s0, h0, d0], [s1, h0, d1], [s1, h1, d1], [s0, h1, d0], [lo, lo, hi, hi]);
    }
  }
  /** Row of downlights in a soffit. */
  lamps(f: Frame, s0: number, s1: number, d: number, h: number, every = 2.5, col: Hex = '#ffe2bc', k = 2.2) {
    if (this.far) return;
    this.g.light(col, k);
    if (!this.near) { this.ceil(f, s0, d - 0.1, s1, d + 0.1, h - 0.03, 1, 1); return; }
    const n = Math.max(1, Math.round((s1 - s0) / every));
    for (let i = 0; i < n; i++) { const s = s0 + ((i + 0.5) * (s1 - s0)) / n; this.ceil(f, s - 0.16, d - 0.16, s + 0.16, d + 0.16, h - 0.03, 1, 1); }
  }
  spill(f: Frame, s: number, h: number, d: number, color: Hex = '#ffdcb0', intensity = 16, range = 13) {
    if (this.near) this.g.spill.push({ pos: at(f, s, h, d), dir: [f.nx * 0.4, -1, f.nz * 0.4], color, intensity, range });
  }
  /** Wall lamp with a pool of light falling down the wall beneath it. */
  wash(f: Frame, s: number, h: number, d: number, w: number, len: number, k = 0.5) {
    const g = this.g, V = (u: number, v: number, e: number) => { g.glow(e); const p = at(f, u, v, d); return g.vtx(p[0], p[1], p[2], f.nx, 0, f.nz, u, v); };
    const c = V(s, h - len * 0.2, k), n = 8, r: number[] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, sn = Math.sin(a); r.push(V(s + Math.cos(a) * w, h - len * 0.2 + sn * len * (sn > 0 ? 0.25 : 0.8), 0)); }
    for (let i = 0; i < n; i++) g.tri(c, r[i], r[(i + 1) % n]);
    g.glow(0);
  }
}
