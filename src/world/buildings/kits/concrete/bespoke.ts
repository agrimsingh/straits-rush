// Hand-composed massing and facades for a few hero buildings on the Marina Bay track.
// Colours, lighting, window rhythm and names come from the resolved params, so fits still apply.
// Fitted fields set aside, each backed by photographs:
// - Ritz-Carlton and Mandarin Oriental: narrow lit stair columns despite glowMode none, and the Ritz's side strips.
// - Ritz-Carlton: rooms light one by one after dark in a warm tone, and the concrete takes a faint lift.
// - Esplanade powerhouse: punched windows drawn as louvre panels.
// - Fullerton Bay Hotel: `balcony` pattern drawn as a regular glass grid behind real balcony slabs.
import { wallMaterial } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { clamp, mixHex, obbCorners, obbPoint, orient, shadeHex, simplify } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { groundStorey, openingsOn, reveal } from '../../core/shapes';
import { at, frameBetween, frameOf } from '../../core/sink';
import type { FontFace, Frame, Sink } from '../../core/sink';
import type { Building, Edge, GroundPlan, Hex, Material, Override, Params, Part, Vec2, Vec3 } from '../../core/types';
import { heroOf } from './heroes';
import { downlight, member } from './prims';
import { SIGN_COLORS } from './tower';

const GREEN = ['#4a6332', '#56703a', '#3f5a2e'];
const WARM = '#ffd7a2';
const faces = (poly: Vec2[], y: number) => poly.map((q, i) => frameBetween(q, poly[(i + 1) % poly.length], y));
const xz = (v: Vec3): Vec2 => [v[0], v[2]];
const dirOf = (b: number): Vec2 => [Math.sin((b * Math.PI) / 180), -Math.cos((b * Math.PI) / 180)];
const facing = (f: Frame, b: number) => { const d = dirOf(b); return f.nx * d[0] + f.nz * d[1]; };

const knob = (p: Params, k: string, d: number, min = 0) => { const v = p.x[k]; return typeof v === 'number' && v >= min ? v : d; };

class Pen {
  g: Sink; lod: number; gy: number; p: Params; mat: Material; 
  constructor(public ctx: BuildCtx) { this.g = ctx.g; this.lod = ctx.lod; this.gy = ctx.b.groundY; this.p = ctx.b.p; this.mat = wallMaterial(this.p.mat);
    // Accent light is drawn explicitly; keep the shader's glow modes off plain surfaces.
    if (this.p.glowMode !== 'none') this.g.baseSlot = ctx.spec(this.p, { glowMode: 'none' }); }
  get off() { return this.p.glowMode === 'none'; }
  part(id: string) { return this.ctx.b.parts.find((q) => q.id === id)!; }
  mine(id: string) { return this.ctx.parts.find((q) => q.id === id); }
  /** Whether a field was fitted on this building or part. */
  fitted(k: keyof Override, part?: Part) { const o = this.ctx.b.override; return o?.[k] !== undefined || (!!part && o?.parts?.[part.id]?.[k] !== undefined); }
  s(col: Hex, mat: Material = this.mat, glow = 0, ao = 1) { this.g.surf({ mat, color: glow ? mixHex(col, this.p.glow, Math.min(0.25, glow)) : col, glow, ao }); }
  /** Floodlit stone: washed warmer and softly emissive at night. */
  wash(col: Hex, k = 0.35, mat: Material = this.mat) { this.s(col, mat, this.off ? 0 : k); }
  spec(o: Partial<FacadeSpec>, p = this.p) { return this.ctx.spec(p, { glowMode: 'none', reflect: 1.1, wobble: 0.35, panelVar: 0.3, ...o }); }
  /** Main window spec; fitted rhythm wins over the bespoke variation. */
  win(o: Partial<FacadeSpec>, part?: Part) {
    const q: Record<string, unknown> = { zone: 1, floorRun: 1, blinds: 0.5, recess: 0.45, ...o };
    for (const k of ['pattern', 'win', 'sill', 'split', 'group'] as const) if (this.fitted(k, part)) delete q[k];
    return this.spec(q as Partial<FacadeSpec>, part?.p ?? this.p);
  }
  lobby(H: number, bay: number, o: Partial<FacadeSpec> = {}) { return this.spec({ pattern: 'grid', floor: H, bay, win: [0.82, 0.72], sill: 0.05, split: [3, 1], group: 1, interior: 'lobby', lit: 0.9, warm: 0.85, blinds: 0, recess: 0.3, reflect: 0.9, ...o }); }
  /** Projecting box; flat at LOD2. faces as in member(). */
  m(f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, fc = 15, d0 = 0) {
    if (this.lod === 2) { this.g.rect(f, s0, h0, s1, h1, Math.min(d, d0 + 0.4)); return; }
    member(this.g, f, s0, h0, s1, h1, d, fc, 0.6, d0);
  }
  /** Facade panel of whole cells, offset so neighbours differ. */
  w(f: Frame, slot: number, bay: number, s0: number, h0: number, s1: number, h1: number, d = 0, v = h0, ao = 1, n = 0) {
    const c = n || Math.max(1, Math.round((s1 - s0) / bay)), k = (c * bay) / (s1 - s0);
    this.g.facade(slot); this.g.rect(f, s0, h0, s1, h1, d, [-s0 * k + Math.round(s0 / bay) * bay, -v, k], ao, ao);
    return c;
  }
  /** Recessed facade bay framed by four reveals. */
  recess(f: Frame, slot: number, bay: number, s0: number, h0: number, s1: number, h1: number, d: number, col: Hex, v = h0, mat = this.mat) {
    this.w(f, slot, bay, s0, h0, s1, h1, 0, v, 0.85);
    if (this.lod === 2) return;
    this.s(col, mat);
    member(this.g, f, s0 - 0.01, h0, s0, h1, d, 2, 0.55); member(this.g, f, s1, h0, s1 + 0.01, h1, d, 2, 0.55);
    if (this.lod === 0 || d > 0.8) { member(this.g, f, s0, h1, s1, h1, d, 8, 0.5); member(this.g, f, s0, h0, s1, h0, d, 4, 0.7); }
  }
  sign(f: Frame, c: number, h: number, size: number, maxW: number, d: number, text: string, fg: Hex, face: FontFace = 'serif', glow = 1.2) {
    if (!text) return;
    const len = Math.min(maxW, text.length * size * 0.66), hh = len / (text.length * 0.66);
    this.g.sign(f, c - len / 2, h - hh / 2, c + len / 2, h + hh / 2, d, { text, fg, cutout: true, glow, face });
  }
  band(poly: Vec2[], y: number, h: number, d: number) {
    if (this.lod) this.g.sweep(poly, y, [[Math.max(d, 0.1), -h], [Math.max(d, 0.1), 0]]);
    else this.g.sweep(poly, y, [[0, -h], [d, -h], [d, 0], [0, 0]]);
  }
  roof(poly: Vec2[], y: number, col = this.p.roof, holes: Vec2[][] = []) { this.g.surf('membrane', col); this.g.cap(poly, y, holes); }
  /** Planter with a hedge along a wall between s0 and s1. */
  hedge(f: Frame, s0: number, s1: number, h: number, d0: number, d1: number, tall = 1) {
    if (this.lod === 2 || s1 - s0 < 1) return;
    this.s('#77726a', 'stone'); member(this.g, f, s0, h - 0.5, s1, h + 0.6, d1, 13, 0.7, d0);
    this.s(GREEN[(s0 | 0) % 3], 'foliage'); member(this.g, f, s0 + 0.15, h + 0.6, s1 - 0.15, h + 0.6 + tall, d1 - 0.15, this.lod ? 5 : 7, 0.7, d0 + 0.15, 0.7);
  }
  /** Ground storey whose free stretches are drawn per edge by `draw`, in a frame at ground level. */
  ground(part: Part, slot: number, draw?: (e: Edge, f: Frame, s0: number, s1: number, H: number) => void, wall = this.p.wall) {
    const ctx = this.ctx, H = ctx.plan.height;
    if (this.lod === 2) { this.g.facade(slot); this.g.walls(part.poly, ctx.skirtY, this.gy + H, 0, 1, 1, this.gy); return this.gy + H; }
    const top = groundStorey(ctx, part, { slot, surf: { mat: this.mat, color: wall }, columns: false });
    if (draw) for (const e of part.edges) {
      if (e.ctx.abut >= H || e.len < 3) continue;
      const f = frameOf(e, this.gy), fs = ctx.frontages.filter((q) => q.part === part.index && q.edge === e.i).sort((a, b) => a.s - b.s);
      let s = 0;
      for (const q of fs) { if (q.s - s > 3) draw(e, f, s, q.s, H); s = q.s + q.width; }
      if (e.len - s > 3) draw(e, f, s, e.len, H);
    }
    return top;
  }
}

/** Canopy slab with a lit soffit. */
function canopy(P: Pen, f: Frame, s0: number, s1: number, h: number, d: number, th: number, col: Hex, mat: Material = 'metal') {
  if (P.lod === 2) return;
  P.s(col, mat); member(P.g, f, s0, h, s1, h + th, d, 7, 0.7);
  P.g.surf({ mat: 'timber', color: '#c9a878', glow: 0.7 }); member(P.g, f, s0, h, s1, h + th, d, 8, 0.85);
  if (!P.lod) { P.g.light(WARM, 2.5); const n = Math.max(1, Math.round((s1 - s0) / 3)); for (let i = 0; i < n; i++) downlight(P.g, f, s0 + ((i + 0.5) / n) * (s1 - s0), h - 0.03, d * 0.55, 0.25, 0.25); }
}

// ------------------------------------------------------------------ Ritz-Carlton podium language

/** Stone podium wall: louvred and glazed bays between pilasters, cornice and parapet planting. */
function ritzWall(P: Pen, f: Frame, h0: number, h1: number, up: number, seed: number) {
  const p = P.p, L = f.len, H = h1 - h0, g = P.g;
  if (L < 5 || H < 3) { P.s(p.wall); g.rect(f, 0, h0, L, h1); return; }
  const n = Math.max(1, Math.round(L / p.bay)), bw = L / n, pw = Math.min(0.9, bw * 0.14), top = h1 - Math.min(1.8, H * 0.25), lo = h0 + 0.6;
  const fl = top - lo;
  if (P.lod) {
    P.w(f, up, p.bay, 0, lo, L, top); P.s(p.wall); g.rect(f, 0, top, L, h1); g.rect(f, 0, h0, L, lo);
    if (P.lod === 1) { for (let i = 0; i < n; i++) g.rect(f, i * bw, lo, i * bw + pw * 2, top, 0.4); P.s(p.trim); member(g, f, 0, h1 - 0.7, L, h1 + 0.5, 1, 9); }
    return;
  }
  P.s(p.wall);
  g.rect(f, 0, h0, L, lo, 0.5); g.rect(f, 0, top, L, h1, 0.5);
  member(g, f, 0, lo, L, lo, 0.5, 4); member(g, f, 0, top, L, top, 0.5, 8, 0.5);
  for (let i = 0; i < n; i++) {
    const a = i * bw, c = a + bw, kind = (i + seed) % 5;
    P.s(p.wall); member(g, f, a, lo, a + pw, top, 0.5, 3); member(g, f, c - pw, lo, c, top, 0.5, 3);
    if (kind === 3) {
      // screened plant bay
      g.surf({ mat: 'louvre', color: '#8a877f', ao: 0.85 }); g.rect(f, a + pw, lo, c - pw, top);
      if (!P.lod) { P.s(p.accent, 'metal'); member(g, f, a + pw, lo + fl * 0.5, c - pw, lo + fl * 0.5 + 0.2, 0.25, 13); }
    } else P.w(f, up, p.bay, a + pw - bw * 0.1, lo, c - pw + bw * 0.1, top, 0, lo, 0.9, 1);
    if (!P.lod && kind !== 3) { P.g.light(WARM, 1.6); g.rect(f, a - 0.15 + (i ? 0 : 0.4), lo + 0.4, a + 0.15 + (i ? 0 : 0.4), lo + 1.2, 0.53); }
  }
  P.s(p.wall); member(g, f, 0, h0, L, h1, 0.5, 2, 0.8);
  P.s(p.trim); member(g, f, -0.3, h1 - 0.7, L + 0.3, h1 + 0.5, 1.1, P.lod ? 9 : 13, 0.6);
  if (!P.off) { g.light(WARM, 1.4); g.rect(f, 0.3, top - 0.25, L - 0.3, top - 0.05, 0.52); }
  if (L > 12) P.hedge(f, 0.5, L - 0.5, h1, -1.6, -0.2, 1.1);
}
function ritzGround(P: Pen, seed: number) {
  return (e: Edge, f: Frame, s0: number, s1: number, H: number) => {
    const p = P.p, n = Math.max(1, Math.round((s1 - s0) / p.bay)), bw = (s1 - s0) / n;
    P.s(p.trim, P.mat); member(P.g, f, s0, H - 0.5, s1, H + 0.3, 0.8, P.lod ? 1 : 13);
    if (P.lod) return;
    for (let i = 0; i <= n; i++) {
      const s = clamp(s0 + i * bw, s0 + 0.6, s1 - 0.6);
      P.s(p.wall); member(P.g, f, s - 0.6, -1, s + 0.6, H - 0.5, 0.6, 3);
      if (!P.lod) {
        P.s('#5e5850', 'granite'); member(P.g, f, s - 0.7, -1, s + 0.7, 0.8, 0.7, 7);
        P.g.light(WARM, 2.2); member(P.g, f, s - 0.15, 2.6, s + 0.15, 3.4, 0.72, 3, 1, 0.6);
      }
      if (i < n && (i + e.i + seed) % 3 === 1 && bw > 5) P.hedge(f, s0 + i * bw + 1, s0 + (i + 1) * bw - 1, 0, 0, 1.3, 0.8);
    }
  };
}
const ritzUpper = (P: Pen, fl: number, q: Part) => {
  const own = P.ctx.b.id === 'r9964358' || !!P.ctx.b.override?.parts?.[q.id]?.pattern, p = q.p;
  return P.spec({ floor: Math.round(fl * 20) / 20, bay: own ? p.bay : 7.5, split: [3, 2], group: 1, interior: 'lobby', blinds: 0.3, recess: 0.5,
    ...(own ? { pattern: p.pattern, win: p.win, sill: p.sill, lit: p.lit, warm: p.warm, glowMode: p.glowMode === 'wash' ? 'wash' : 'none' } : { pattern: 'grid', win: [0.74, 0.7], sill: 0.12, lit: 0.65, warm: 0.85, frame: '#5d554a', glass: '#4a5256' }) }, p);
};

function ritzPodium(P: Pen) {
  const part = P.mine('r9964358'); if (!part) return;
  const H = P.ctx.plan.height, g = P.g, p = P.p, y = P.ground(part, P.lobby(H, p.bay, { win: [0.6, 0.6], lit: Math.max(p.lit, 0.6) }), ritzGround(P, 0));
  // Edges inside the notches occupied by the Ritz tower complex.
  const inner = (e: Edge) => part.edges.length === 53 && ((e.i >= 10 && e.i <= 15) || (e.i >= 27 && e.i <= 29));
  const up = ritzUpper(P, part.top - H - 2.4, part);
  if (P.lod === 2) { g.facade(up); const poly = simplify(part.poly, 4); g.walls(poly, y, part.y1, 0, 1, 1, y); P.roof(poly, part.y1); return; }
  for (const e of part.edges) {
    if (inner(e)) continue;
    const lo = Math.max(H, e.ctx.abut);
    if (lo < part.top - 0.2) ritzWall(P, frameOf(e, P.gy), lo, part.top, up, e.i);
  }
  P.s(p.wall); for (const h of part.holes) g.walls(h, y, part.y1);
  P.roof(part.poly, part.y1, p.roof, part.holes);
  P.ctx.addRoof({ poly: part.poly, holes: part.holes, y: part.y1, parapet: 1, part, blocked: [], kind: p.top === 'auto' ? 'garden' : p.top });
  const front = part.edges.find((e) => e.front);
  if (P.p.label && front && front.len > 16 && front.ctx.abut < 1) {
    // Name on a dark granite board beneath the cornice of the entrance wall.
    const f = frameOf(front, P.gy), hw = Math.min(9, f.len / 2 - 2);
    P.s('#3f3a34', 'granite'); member(g, f, f.len / 2 - hw, H - 0.4, f.len / 2 + hw, H + 1.2, 0.95, 15);
    P.sign(f, f.len / 2, H + 0.4, 1.1, hw * 2 - 1, 1, P.p.label.toUpperCase(), heroOf(P.ctx.b.id)?.sign ?? '#d9bd7c');
  }
}

// ------------------------------------------------------------------ Ritz-Carlton tower

/** Single column of lit stair windows. */
const stairCol = (P: Pen, p: Params, fl: number) => P.spec({ floor: fl, bay: 3, pattern: 'grid', win: [0.62, 0.78], sill: 0.12, split: [1, 1], group: 1, zone: 1, floorRun: 60, lit: 1, warm: 0.9, blinds: 0, interior: 'lobby', emit: 0.8, recess: 0.2 }, p);

function ritz(P: Pen) {
  const p = P.p, g = P.g, shaft = P.mine('w326926564');
  // podium pieces of the tower complex
  for (const q of P.ctx.parts) if (q.onGround) {
    if (P.lod === 2 && q.id !== 'w591619207') { g.facade(ritzUpper(P, q.p.floor, q)); const poly = simplify(q.poly, 3); g.walls(poly, P.ctx.skirtY, q.y1, 0, 1, 1, P.gy); P.roof(poly, q.y1); continue; }
    const H = P.ctx.plan.height, own = !!P.ctx.b.override?.parts?.[q.id];
    const keep = g.baseSlot; g.baseSlot = P.ctx.spec(q.p);
    if (q.id === 'w591619207') {
      const lob = own ? P.lobby(H, q.p.bay, { pattern: q.p.pattern, win: q.p.win, sill: q.p.sill, lit: q.p.lit, emit: 1.2 }) : P.lobby(H, 5);
      const y = P.ground(q, lob);
      P.s('#a9aaab', 'stone', 0.1); g.walls(q.poly, y, q.y1, 0, 0.8, 0.7); g.cap(q.poly, q.y1);
      if (P.lod < 2) for (const e of q.edges) if (e.len > 15 && e.ctx.abut < 1) colonnade(P, frameOf(e, P.gy), e.len, H, openingsOn(P.ctx, q, e, P.gy).map((o) => [o.s0, o.s1]));
      g.baseSlot = keep; continue;
    }
    P.p = q.p; P.mat = wallMaterial(q.p.mat);
    const y = P.ground(q, P.lobby(H, q.p.bay, { mat: P.mat }));
    const up = ritzUpper(P, own ? q.p.floor : q.top - H - 2.4, q);
    if (own) {
      // A fitter described this piece: keep its own material and rhythm.
      for (const e of q.edges) {
        const f = frameOf(e, P.gy), lo = P.lod === 2 ? H : Math.max(H, e.ctx.abut);
        if (q.top - lo < 2) { P.s(q.p.wall); g.rect(f, 0, Math.min(lo, q.top), e.len, q.top); }
        else P.w(f, up, q.p.bay, 0, lo, e.len, q.top, 0, y - P.gy);
        if (P.lod < 2 && e.len > 8) { P.s(q.p.trim); member(g, f, 0, q.top - 0.4, e.len, q.top + 0.3, 0.4, 13); P.hedge(f, 0.5, e.len - 0.5, q.top, -1.5, -0.2, 0.9); }
      }
    } else for (const e of q.edges) { const lo = Math.max(H, e.ctx.abut); if (lo < q.top - 0.2) ritzWall(P, frameOf(e, P.gy), P.lod === 2 ? H : lo, q.top, up, e.i + 2); }
    P.roof(q.poly, q.y1, q.p.mat === 'timber' ? '#5d7040' : q.p.roof);
    if (P.lod < 2 && q.p.top !== 'none') P.ctx.addRoof({ poly: q.poly, holes: [], y: q.y1, parapet: 1, part: q, blocked: [] });
    P.p = p; P.mat = wallMaterial(p.mat); g.baseSlot = keep;
  }
  if (!shaft) return;
  const es = shaft.edges, main = es.reduce((a, e) => (e.len > a.len ? e : a));
  const F0 = frameOf(main, P.gy), L = F0.len;
  const depth = Math.max(...shaft.poly.map((q) => -((q[0] - F0.x) * F0.nx + (q[1] - F0.z) * F0.nz)));
  // Work in a clean slab frame: R[0] faces the bay, R[2] the rear.
  const corners = (a: number, c: number, i = 0) => [xz(at(F0, a, 0, -i)), xz(at(F0, c, 0, -i)), xz(at(F0, c, 0, i - depth)), xz(at(F0, a, 0, i - depth))];
  const ring = corners(0, L), R = faces(ring, P.gy), sp = shaft.p;
  const y0 = shaft.base, y1 = shaft.top;
  const crown = knob(sp, 'crown', 8, 2), b0 = y0 + 1.5, nF = Math.max(1, Math.round((y1 - crown - b0) / sp.floor));
  const fl = +((y1 - crown - b0) / nF).toFixed(3), b1 = b0 + nF * fl;
  const d = P.lod === 2 ? 0 : clamp(knob(sp, 'relief', 0.6, 0.1) * 1.6, 0.4, 1.4);
  // Hotel rooms switch on one by one. Beyond the near tier the shader's baked hotel map would merge
  // them into runs, so at mid distance the lit rooms are drawn one at a time over dark glazing.
  // Core's reduction for the distant tier builds without `close`; there a sparse per-cell layout stands in.
  const far = P.lod > 0, distant = far && (P.lod === 2 || P.ctx.close === undefined), mid = far && !distant;
  const lift: Partial<FacadeSpec> = { glowMode: 'crown', glow: '#3a322c', glowK: distant ? 0.3 : 0.45, height: 10, wear: 0.05 };
  const share = Math.min(sp.lit, 0.9) * (distant ? 0.3 : 0.4);
  const win: [number, number] = distant ? [0.62, 0.5] : [Math.max(sp.win[0], 0.74), Math.max(sp.win[1], 0.64)], sill = distant ? 0.25 : 0.18;
  const dark: Partial<FacadeSpec> = { interior: 'dark', lit: 0, blinds: 0, reflect: 0.3, recess: 0, relief: 0.3, frame: '#3a3836', split: [1, 1], frameW: 0.4, group: 1 };
  const lamp: Partial<FacadeSpec> = { ...dark, interior: 'lobby', zone: 1, floorRun: 1, cluster: 0, lit: distant ? share : 1, warm: 0.95, emit: distant ? 0.4 : 0.5, reflect: 0.05, glass: '#4a3a2c', glowMode: 'none' };
  const rooms: Partial<FacadeSpec> = !far
    ? { interior: 'hotel', zone: 1, floorRun: 1, lit: 0.9, warm: 0.85, emit: 1.1, blinds: 0.4, reflect: 0.8, recess: 0.3 }
    : { ...(mid ? dark : lamp), win, sill };
  const wide = P.spec({ floor: fl, ...lift, ...rooms }, sp);
  // Lit rooms differ in brightness and warmth, as drawn curtains and lamps do.
  const lamps = mid ? ([[0.26, 1], [0.42, 0.95], [0.62, 0.85]] as const).map(([emit, warm]) => P.spec({ floor: fl, ...lamp, win, sill, emit, warm }, sp)) : [];
  const swin: [number, number] = distant ? [0.5, 0.45] : [0.5, 0.58];
  const small = P.spec({ floor: fl, bay: 3.2, pattern: 'punched', split: [1, 1], group: 1, ...lift, ...rooms, win: swin, sill: 0.25 }, sp);
  const smallLamp = mid ? P.spec({ floor: fl, bay: 3.2, pattern: 'punched', ...lamp, win: swin, sill: 0.25, emit: 0.4 }, sp) : 0;
  const stair = P.spec({ floor: fl, bay: 3, pattern: 'punched', win: distant ? [0.4, 0.3] : [0.4, 0.45], sill: 0.28, split: [1, 1], group: 1, zone: 1, floorRun: 1, lit: distant ? 0.6 : 1, warm: 0.95, blinds: 0, interior: 'lobby', emit: distant ? 0.4 : 0.45, recess: 0, frameW: 0.4, glass: '#4a3a2c', reflect: 0.05, ...lift }, sp);
  /** A window field; at mid distance each lit room is its own pane over the dark field. */
  const field = (fr: Frame, slot: number, bw0: number, s0: number, h0: number, s1: number, h1: number, dd: number, ao: number, n: number, w: [number, number], sl: number, on: number[], p0: number) => {
    const c = P.w(fr, slot, bw0, s0, h0, s1, h1, dd, b0, ao, n);
    if (!on.length) return;
    const bw = (s1 - s0) / c, k = (c * bw0) / (s1 - s0), uv: [number, number, number] = [-s0 * k + Math.round(s0 / bw0) * bw0, -b0, k];
    const salt = Math.round(s0 * 7 + fr.nx * 100 + fr.nz * 37);
    const rnd = (i: number, q: number) => { let h = Math.imul((q * 131 + i * 7919 + salt) ^ 0x5bd1e995, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
    for (let q = Math.round((h0 - b0) / fl); q < Math.round((h1 - b0) / fl); q++) for (let i = 0; i < c; i++) {
      // occupancy drifts gently between groups of rooms
      const drift = 0.6 + 0.8 * rnd(100 + (i >> 1), q >> 1);
      if (rnd(i, q) >= p0 * drift) continue;
      const u = s0 + (i + 0.5 - w[0] / 2) * bw, v = b0 + (q + sl) * fl;
      g.facade(on[Math.floor(rnd(i + 300, q) * on.length)]);
      g.rect(fr, u, v, u + w[0] * bw, v + w[1] * fl, dd + 0.12, uv, ao, ao);
    }
  };
  g.baseSlot = wide;
  const stone = () => g.surf({ mat: P.mat, color: p.wall });

  // Four supporting legs with the open portal storeys between.
  const legs = P.ctx.b.parts.filter((q) => !q.onGround && q.id !== shaft.id);
  const along = (v: Vec2) => (v[0] - F0.x) * F0.tx + (v[1] - F0.z) * F0.tz;
  const spans = legs.map((q): [number, number] => { const s = q.poly.map(along); return [clamp(Math.min(...s), 0, L), clamp(Math.max(...s), 0, L)]; }).sort((a, b) => a[0] - b[0]);
  const pb = legs.length ? Math.min(...legs.map((q) => q.base)) : y0;
  stone();
  for (const [a, c] of spans) g.walls(corners(a, c), P.gy + pb, P.gy + y0);
  g.surf({ mat: 'concrete', color: '#b8b8b6', glow: 0.15, ao: 0.7 }); g.cap(ring, P.gy + y0, [], true);
  for (let i = 0; i + 1 < spans.length; i++) {
    const a = spans[i][1], c = spans[i + 1][0]; if (c - a < 4) continue;
    for (const k of [0, 2]) {
      const f = R[k], s0 = k ? L - c : a, s1 = k ? L - a : c, mid = depth / 2, fh = Math.round(((y0 - pb - 3) / 6) * 100) / 100;
      // fine grid of small openings on a pale wall
      P.w(f, P.lobby(fh, 2.4, { pattern: 'punched', split: [1, 1], win: [0.55, 0.5], sill: 0.25, lit: 0.5, emit: 0.35, wall: '#c4c6c6', trim: '#c4c6c6', ...lift }), 2.4, s0, pb, s1, pb + 6 * fh, -mid * 0.6, pb, 0.9);
      stone(); g.rect(f, s0, pb + 6 * fh, s1, y0, -mid * 0.6);
    }
  }

  // Bay face: three recessed window fields split by piers, each field edged with narrow windows.
  const bay = sp.bay, f = R[0], m = 5, pier = 5, W = L - 2 * m - 2 * pier;
  const fields: [number, number][] = [];
  for (let i = 0, s = m; i < 3; i++) { const w = W * (i === 1 ? 0.28 : 0.36); fields.push([s, s + w]); s += w + pier; }
  const surround = (fr: Frame, cuts: [number, number][]) => {
    stone(); g.rect(fr, 0, y0, fr.len, b0); g.rect(fr, 0, b1, fr.len, y1);
    if (d) { member(g, fr, 0, b1, fr.len, b1, 0, 8, 0.5, -d); member(g, fr, 0, b0, fr.len, b0, 0, 4, 0.7, -d); }
    let s = 0;
    for (const [a, c] of [...cuts, [fr.len, fr.len]]) { g.rect(fr, s, b0, a, b1); if (d) member(g, fr, s, b0, a, b1, 0, 2, 0.55, -d); s = c; }
  };
  surround(f, fields);
  const edge = 3.2;
  for (const [a, c] of fields) {
    field(f, wide, bay, a + edge, b0, c - edge, b1, -d, d ? 0.92 : 1, 0, win, sill, lamps, share);
    for (const u of [a, c - edge]) field(f, small, 3.2, u, b0, u + edge, b1, -d, 0.92, 1, swin, 0.25, mid ? [smallLamp] : [], share * 1.2);
  }
  // A column of small separate lights runs up each inner pier.
  for (let i = 0; i < 2; i++) { const u = fields[i][1] + pier / 2; P.w(f, stair, 3, u - 1.5, b0 + fl, u + 1.5, b1 - fl, P.lod === 2 ? 0.4 : 0.06, b0, 1, 1); }
  if (P.lod === 0) octagons(P, f, fields.flatMap(([a, c]) => [a + edge / 2, c - edge / 2]), edge, b0, fl, nF, -d);
  // Rear face: one uniform grid inside a plain frame.
  surround(R[2], [[m, L - m]]);
  field(R[2], wide, bay, m, b0, L - m, b1, -d, 1, 0, win, sill, lamps, share * 0.8);
  // Short ends: solid, with a twin column of small octagonal windows.
  for (const k of [1, 3]) {
    const e = R[k], c = e.len / 2, hw = Math.min(3.4, c - 1);
    stone(); g.rect(e, 0, y0, c - hw, y1); g.rect(e, c + hw, y0, e.len, y1); g.rect(e, c - hw, y0, c + hw, b0 + fl); g.rect(e, c - hw, b1 - fl, c + hw, y1);
    field(e, small, 3.2, c - hw, b0 + fl, c + hw, b1 - fl, 0, 1, 2, swin, 0.25, mid ? [smallLamp] : [], share);
    if (P.lod === 0) octagons(P, e, [c - hw / 2, c + hw / 2], hw, b0 + fl, fl, nF - 2, 0);
  }
  P.s(p.trim); P.band(ring, P.gy + y1, 0.8, 0.35);
  if (sp.glowMode === 'crown' && P.fitted('glowMode')) { g.light(WARM, 1.8); P.band(ring, P.gy + b1 + 0.8, 0.4, 0.1); }
  if (p.label) P.sign(f, L / 2, b1 + crown / 2, 3, L * 0.6, 0.1, p.label.toUpperCase(), '#a88a50');
  P.roof(ring, P.gy + y1);
  // low plant screen
  const ph = corners(L * 0.36, L * 0.6, 4);
  g.surf('louvre', '#8a867e'); g.walls(ph, P.gy + y1, P.gy + y1 + 2.6); P.roof(ph, P.gy + y1 + 2.6);
}

/** Chamfer the corners of single windows to give the Ritz's octagonal openings. */
function octagons(P: Pen, f: Frame, cols: number[], bw: number, b0: number, fl: number, nF: number, d: number) {
  const g = P.g, hw = bw * 0.25 + 0.03, ch = hw * 0.55; P.s(shadeHex(P.p.wall, 0.92));
  for (const cx of cols) for (let k = 0; k < nF; k++) {
    const y0 = b0 + (k + 0.25) * fl - 0.03, y1 = b0 + (k + 0.8) * fl + 0.03, V = (x: number, y: number) => at(f, cx + x, y, d + 0.04);
    g.face3(V(-hw, y0), V(-hw + ch, y0), V(-hw, y0 + ch)); g.face3(V(hw - ch, y0), V(hw, y0), V(hw, y0 + ch));
    g.face3(V(hw, y1 - ch), V(hw, y1), V(hw - ch, y1)); g.face3(V(-hw, y1 - ch), V(-hw + ch, y1), V(-hw, y1));
  }
}

// ------------------------------------------------------------------ Mandarin Oriental

function mandarin(P: Pen) {
  const p = P.p, g = P.g, ctx = P.ctx, slab = P.part('w741934166'), pod = P.part('w743776032');
  const podTop = 21.6, topY = slab.top, cr = knob(slab.p, 'crown', 7, 3), nF = Math.max(4, Math.round((topY - cr - podTop) / slab.p.floor)), fl = +((topY - cr - podTop) / nF).toFixed(3), crest = podTop + nF * fl;
  const sp = slab.p;
  const rooms = ctx.spec(sp, { floor: fl, glowMode: 'none', reflect: 1.1, wobble: 0.35, panelVar: 0.3, zone: 1, floorRun: 1, blinds: 0.3, recess: P.lod ? 0.6 : 0.2, emit: 1.15 });
  const bw = sp.bay, stair = stairCol(P, sp, fl), slotGlass = P.spec({ floor: fl, bay: 3, pattern: 'vertical', win: [0.9, 0.96], split: [1, 1], group: 1, glass: '#2e3338', lit: 0.3, emit: 0.6 }, sp);
  const core = P.part('w393090402');
  const terr = P.spec({ floor: 3.6, bay: 4.2, pattern: 'balcony', balustrade: 'solid', win: core.p.win, sill: 0.12, split: [2, 1], zone: 1, floorRun: 1, trim: p.trim }, core.p);
  const green = slab.p.accent;
  for (const q of ctx.parts) {
    if (q.id === pod.id) {
      const H = ctx.plan.height, y = P.ground(q, P.lobby(H, 7)), up = P.win({ floor: +((podTop - H) / 3).toFixed(3), pattern: 'ribbon', lit: 0.7 }, q);
      g.facade(up); g.walls(q.poly, y, P.gy + 21.6, q.p.bay, 1, 1, P.gy);
      P.roof(q.poly, P.gy + 21.6);
    } else if (q.id === slab.id) {
      const H = ctx.plan.height;
      // The L-shaped slab: two long public faces outside, hidden faces inside.
      const outer = q.edges.filter((e) => e.len > 40 && e.ctx.abut < 18 && facing(frameOf(e, 0), 165) > 0.3).sort((a, b) => a.i - b.i);
      const free = (e: Edge) => outer.includes(e);
      const lob = P.lobby(H, 8, { mat: P.mat, wall: p.wall, win: [0.85, 0.78], split: [4, 1] });
      const y = P.lod === 2 ? P.gy + H : groundStorey(ctx, q, { slot: lob, columns: false });
      if (P.lod === 2) { g.facade(lob); g.walls(q.poly, ctx.skirtY, y, 0, 1, 1, P.gy); }
      const low = P.spec({ floor: +((podTop - H) / 4).toFixed(3), lit: Math.min(1, p.lit + 0.15) }, pod.p);
      const toCorner = (e: Edge) => { // which end of e meets the other outer face
        const o = outer.find((z) => z !== e); if (!o) return false;
        return Math.hypot(e.a[0] - o.b[0], e.a[1] - o.b[1]) < 1;
      };
      for (const e of q.edges) {
        const f = frameOf(e, P.gy), L = e.len;
        if (!free(e)) {
          if (L < 20 && L > 5) {
            // The green wraps part of the way round each end; the rest is white (commons-183284940).
            const lb = P.lod === 2 ? H : Math.max(H, e.ctx.abut), yb = Math.max(lb, podTop);
            const front0 = outer.some((o) => Math.hypot(o.b[0] - e.a[0], o.b[1] - e.a[1]) < 1), cut = L * 0.6;
            const [a0, a1, z0, z1] = front0 ? [0, cut, cut, L] : [L - cut, L, 0, L - cut];
            P.s(p.wall); g.rect(f, 0, lb, L, podTop); g.rect(f, z0, yb, z1, topY);
            P.s(green, 'concrete', 0.05); g.rect(f, a0, yb, a1, P.lod < 2 ? topY : topY + 3, 0);
          } else if (P.lod === 2 || e.ctx.abut < topY) { P.s(p.wall); g.rect(f, 0, H, L, topY); }
          continue;
        }
        const lo = P.lod === 2 ? H : Math.max(H, e.ctx.abut), atStart = toCorner(e), d = 1 + knob(sp, 'relief', 1) * 0.3;
        // Layout from the outer end inward: solid green wing, dark slot, lit stair, window grid, corner slot.
        const wing = 11, gap = 2, cor = 2.5;
        const X = (u: number, v: number): [number, number] => (atStart ? [L - v, L - u] : [u, v]);
        const [w0, w1] = X(0, wing), [g0, g1] = X(wing, wing + gap), [s0, s1] = X(wing + gap, L - cor), [c0, c1] = X(L - cor, L);
        const nb = Math.round((s1 - s0) / bw), cell = (s1 - s0) / nb, crestTop = topY + 1, wingTop = topY + 3;
        // podium: white ribbon floors wrapping both faces
        if (lo < podTop) {
          P.w(f, low, pod.p.bay, s0, lo, s1, podTop, 0, H);
          P.s(p.wall); g.rect(f, c0, lo, c1, podTop); g.rect(f, g0, lo, g1, podTop);
          if (P.lod < 2) {
            P.s(p.trim); const step = (podTop - H) / 4;
            for (let k = P.lod ? 4 : 1; k <= 4; k++) { const h = H + k * step; if (h > lo + 0.5) member(g, f, s0, h - 0.6, s1, h + 0.4, 1.1, 13); }
          }
        }
        if (lo <= H + 0.1 && P.lod < 2) {
          // ground colonnade and a broad entrance canopy
          const holes = openingsOn(ctx, q, e, P.gy);
          colonnade(P, f, L, H, holes.map((o) => [o.s0, o.s1]));
          if (e.front) canopy(P, f, s0 + 4, s1 - 4, H - 1.2, 6, 0.9, p.trim, 'concrete');
        }
        // green wing, rising above the crown and carrying the fan emblem
        P.s(green, 'concrete', 0.05); g.rect(f, atStart ? w0 : -d, lo, atStart ? w1 + d : w1, wingTop, d);
        if (P.lod < 2) {
          // a full-depth block, so the end return and the raised head are solid
          const back = Math.min(6, Math.min(...q.edges.filter((z) => z.len > 5).map((z) => z.len)) * 0.6);
          member(g, f, w0, lo, w1, q.top, d, 2, 0.7); member(g, f, w0, q.top, w1, wingTop, d, 6, 0.7, -back);
          g.rect(frameBetween(xz(at(f, w1, 0, -back)), xz(at(f, w0, 0, -back)), P.gy), 0, q.top, wing, wingTop);
        }
        fan(P, f, (w0 + w1) / 2, crest + 2.6, d + 0.15, 4, '#e6dcc0', 1.6);
        P.w(f, slotGlass, 3, g0, podTop, g1, topY, 0, podTop, 1, 1);
        P.w(f, slotGlass, 3, c0, podTop, c1, crestTop, 0, podTop, 1, 1);
        // shaft
        P.recess(f, rooms, bw, s0, podTop, s1, crest, d, p.wall, podTop);
        // One lit stair column beside the green wing (commons-204006954).
        const [t0, t1] = X(wing + gap, wing + gap + 3); P.w(f, stair, 3, t0, podTop + fl, t1, crest, P.lod === 2 ? 0.5 : 0.65, podTop, 1, 1);
        // At mid distance the shader carries the bands, so the reduced far view stays even.
        if (P.lod === 0) {
          P.s(p.trim);
          // Strong horizontal bands stand proud of slim vertical mullions.
          for (let k = 1; k < nF; k++) member(g, f, s0, podTop + k * fl - fl * (1 - sp.sill - sp.win[1]), s1, podTop + k * fl + fl * sp.sill, 1, 13, 0.6);
          for (let i = 1; i < nb; i++) { const u = s0 + i * cell; member(g, f, u - 0.12, podTop, u + 0.12, crest, 0.6, 3); }
        }
        // green crown fascia with the name filling it
        P.s(green, 'concrete', 0.05); g.rect(f, s0, crest, s1, crestTop, d);
        if (P.lod < 2) member(g, f, s0, crest, s1, crestTop, d, 14, 0.6);
        const text = p.label.toUpperCase(), len = s1 - s0 - 3, hh = Math.min(crestTop - crest - 1.6, len / (text.length * 0.62)), mid = (s0 + s1) / 2, my = (crest + crestTop) / 2;
        if (text) g.sign(f, mid - len / 2, my - hh / 2, mid + len / 2, my + hh / 2, d + 0.15, { text, fg: SIGN_COLORS[p.x.signColor as string] ?? heroOf(ctx.b.id)?.sign, cutout: true, glow: 1.8, face: 'serif' });
      }
      P.s(P.fitted('roof', q) ? q.p.roof : '#6d887a', 'metal'); g.cap(q.poly, q.y1);
    } else {
      // Terraced rear: every slice shares one continuous facade anchored to ground.
      const H = q.top - q.base;
      if (q.base >= 75) {
        // White rooftop box carrying the fan emblem.
        const yT = Math.max(q.y1, P.gy + topY + 3);
        P.s(q.p.wall); g.walls(q.poly, q.y0, yT);
        P.s('#8d968f', 'metal'); g.cap(q.poly, yT);
        const back = faces(q.poly, yT).reduce((a, f2) => (facing(f2, 345) > facing(a, 345) ? f2 : a));
        if (P.lod < 2) fan(P, back, back.len / 2, -5, 0.1, 4.2, '#7d8084', 1.5);
        continue;
      }
      if (P.lod === 2 && q.area < 150) continue;
      const poly = P.lod === 2 ? simplify(q.poly, 9) : P.lod === 1 && q.poly.length > 20 ? simplify(q.poly, 2.5) : q.poly;
      const lo = q.y0;
      g.facade(terr); g.walls(poly, lo, q.y1, 0, 1, 1, P.gy);
      P.s(q.top < 30 ? '#5d6e45' : q.id === core.id && P.fitted('roof', q) ? q.p.roof : '#9d9a92', q.top < 30 ? 'grass' : 'concrete'); g.cap(poly, q.y1);
      if (P.lod === 0 || (P.lod === 1 && H > 5)) { P.s(p.trim); P.band(poly, q.y1 + 0.4, 1.1, 0.5); }
    }
  }
}

function fan(P: Pen, f: Frame, cx: number, cy: number, d: number, r: number, col: Hex, glow: number) {
  P.g.surf({ mat: 'metal', color: col, glow });
  for (let i = 0; i < 7; i++) { const a0 = 0.15 + (i / 7) * 2.84, a1 = a0 + 0.33; P.g.face3(at(f, cx, cy, d), at(f, cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, d), at(f, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, d)); }
}

/** Piers and downstand along a flush ground storey, skipping door openings. */
function colonnade(P: Pen, f: Frame, L: number, H: number, skip: number[][]) {
  P.s(P.p.trim); member(P.g, f, 0, H - 0.6, L, H, 0.8, 13);
  const n = Math.round(L / 8);
  for (let i = 0; i <= n; i++) {
    const u = clamp((i / n) * L, 0.5, L - 0.5);
    if (skip.some(([a, b]) => u > a - 0.6 && u < b + 0.6)) continue;
    P.s(P.p.wall); member(P.g, f, u - 0.5, -1, u + 0.5, H - 0.6, 0.7, 3);
    if (!P.lod) { P.g.light(WARM, 2); P.g.rect(f, u - 0.15, 2.5, u + 0.15, 3.3, 0.73); }
  }
}

// ------------------------------------------------------------------ Esplanade powerhouse

function esplanade(P: Pen) {
  const q = P.ctx.parts[0], p = q.p, g = P.g, T = q.top, tier = T / 2;
  P.s(p.wall); g.walls(q.poly, P.ctx.skirtY, q.y1);
  for (const e of q.edges) {
    const f = frameOf(e, P.gy), L = e.len, n = Math.max(2, Math.round(L / Math.max(p.bay, 5))), bw = L / n;
    const pw = Math.max(0.7, (bw * (1 - p.win[0])) / 2), h0 = tier * p.sill, h1 = Math.min(h0 + tier * p.win[1], tier - 1.6);
    for (let t = 0; t < 2; t++) for (let i = 0; i < n; i++) {
      const a = i * bw + pw, c = (i + 1) * bw - pw, lo = t * tier + h0, hi = t * tier + h1;
      if (P.lod === 2) { g.surf('louvre', p.glass); g.rect(f, a, lo, c, hi, 0.2); continue; }
      g.surf({ mat: 'louvre', color: p.glass, ao: 0.85 }); g.rect(f, a, lo, c, hi, 0.04);
      P.s(p.wall, P.mat, 0, 0.9);
      if (!P.lod) { member(g, f, a - 0.6, lo - 0.4, a, hi + 0.4, 0.6, 3); member(g, f, c, lo - 0.4, c + 0.6, hi + 0.4, 0.6, 3); }
      member(g, f, a, hi, c, hi + 0.4, 0.6, 9); member(g, f, a - 0.6, lo - 0.4, c + 0.6, lo, 0.8, 5);
      if (!P.lod) { P.s('#5c5d5c', 'metal'); for (let k = 1; k < p.split[0]; k++) { const u = a + ((c - a) * k) / p.split[0]; member(g, f, u - 0.08, lo, u + 0.08, hi, 0.15, 3); } }
    }
  }
  P.s(p.trim); P.band(q.poly, P.gy + tier, 0.6, 0.4); P.band(q.poly, q.y1 + 0.4, 1, 0.5);
  P.roof(q.poly, q.y1);
  // slatted roof screen
  const o = q.obb;
  P.s('#7d7f80', 'louvre'); const ring = obbCorners({ ...o, hu: o.hu - 3, hv: o.hv - 3 }); g.walls(ring, q.y1, q.y1 + 2.2);
  if (P.lod === 0) { P.s('#9a9c9c', 'metal'); for (let u = -o.hu + 4; u < o.hu - 3; u += 2.5) { const v = obbPoint(o, u, 0); g.block(v[0], q.y1 + 2.1, v[1], 0.4, 0.25, 2 * o.hv - 6, o.u[0], o.u[1]); } }
  else { P.s('#8a8c8c', 'metal'); g.cap(ring, q.y1 + 2.2); }
}

// ------------------------------------------------------------------ Fullerton Bay Hotel

function fullerton(P: Pen) {
  const g = P.g, near = P.lod === 0, mid = P.lod < 2;
  for (const q of P.ctx.parts) {
    const p = q.p, H = P.ctx.plan.height;
    const gl = P.lobby(H, 6, { mat: 'metal', wall: '#8c9092', trim: '#a9acac', frame: '#55595c', win: [0.9, 0.78], split: [3, 1] });
    if (q.id !== 'w406900561') {
      const y = P.ground(q, gl, undefined, p.wall);
      P.s(p.wall, 'metal'); for (const e of q.edges) member(g, frameOf(e, P.gy), 0, H - 0.5, e.len, H + 0.4, 0.5, P.lod ? 1 : 13);
      P.roof(q.poly, y + 0.01); continue;
    }
    P.ground(q, gl, (_e, f, a, c, hh) => piers(P, f, a, c, hh), '#8c9092');
    const crown = 3.6, nF = 4, fl = +((q.top - H - crown) / nF).toFixed(3), b1 = H + nF * fl, d = clamp(knob(p, 'relief', 1.4, 0.3), 0.6, 1.8);
    const wood = mixHex(p.wall, '#9a5a3a', 0.45), pale = '#dcd9d2';
    // A regular glass grid behind balconies reads better at night than the balcony shader's scattered cells.
    const rooms = P.spec({ floor: fl, pattern: 'mullion', win: [0.95, 0.85], split: [2, 1], recess: 0.3, zone: 3, floorRun: 1, blinds: 0.3, lit: Math.max(p.lit, 0.7), emit: 0.8, interior: 'office', mat: wallMaterial(p.mat) }, p);
    const skin = P.spec({ mat: 'metal', pattern: 'mullion', floor: fl, bay: 3, win: [0.98, 0.86], split: [2, 1], wall: '#6d7478', frame: '#8a9094', glass: '#66767e', blinds: 0.15, zone: 3, floorRun: 2, lit: Math.max(p.lit, 0.6), warm: 0.7, reflect: 1.3, emit: 0.8 }, p);
    // The glazed roof band stays dim so the lettering reads against it.
    const band = P.spec({ mat: 'metal', pattern: 'mullion', floor: crown, bay: 3, win: [0.98, 0.86], split: [2, 1], wall: '#5f6a70', frame: '#7d878c', glass: '#5c6c74', blinds: 0, interior: 'office', lit: 0.15, warm: 0.7, reflect: 1.2, emit: 0.5 }, p);
    const recH = 2 * fl;
    const hall = P.spec({ mat: 'metal', pattern: 'mullion', floor: recH, bay: 6, win: [0.97, 0.92], split: [4, 2], group: 1, wall: '#4a4c4c', frame: '#6a645c', glass: '#4e5658', interior: 'lobby', lit: 1, warm: 0.9, blinds: 0, recess: 0.2, depth: 12, emit: 0.7 }, p);
    for (const e of q.edges) {
      const f = frameOf(e, P.gy), L = e.len, c = 7, s0 = c, s1 = L - c;
      const nb = Math.max(2, Math.round((s1 - s0) / p.bay)), bb = (s1 - s0) / nb, k = p.bay / bb, u0 = Math.round(s0 / p.bay) * p.bay - s0 * k;
      const grid = (a: number, lo: number, b: number, hi: number) => { g.facade(rooms); g.rect(f, a, lo, b, hi, 0, [u0, -H, k], 0.85, 0.85); };
      // fully glazed corners and roof band
      P.w(f, skin, 3, 0, H, c, b1, 0, H); P.w(f, skin, 3, s1, H, L, b1, 0, H);
      P.w(f, band, 3, 0, b1, L, q.top, 0, b1);
      // Entrance recess on the north face, toward the bay end (commons-140771597).
      const portal = facing(f, 0) > 0.6 && nb >= 8, i0 = portal ? 1 : 0, i1 = portal ? 1 + Math.round(nb * 0.42) : 0;
      const a = s0 + i0 * bb, b = s0 + i1 * bb, hi = H + recH;
      if (portal) { grid(s0, H, a, hi); grid(b, H, s1, hi); grid(s0, hi, s1, b1); } else grid(s0, H, s1, b1);
      if (portal) {
        const dep = mid ? 4 : 0;
        P.w(f, hall, 6, a, H, b, hi, -dep, H, 0.9);
        if (mid) {
          g.surf({ mat: 'plaster', color: '#cfc8bb', glow: 0.12 }); reveal(P.ctx, f, { s0: a, s1: b, h0: H, h1: hi - 1.2 }, dep, 0, true);
          g.surf({ mat: 'plaster', color: '#e0d2b8', glow: 0.3 }); member(g, f, a, hi - 1.2, b, hi, 0, 8, 0.8, -dep);
          if (near) { g.light(WARM, 2.5); for (let u = a + 2; u < b - 1; u += 3) for (const z of [-1.4, -3]) downlight(g, f, u, hi - 1.23, z, 0.18, 0.18); }
          // three round columns
          g.surf({ mat: 'plaster', color: '#d8d2c6', glow: 0.16 });
          for (let i = 0; i < 3; i++) { const v = at(f, a + ((b - a) * (i + 0.5)) / 3, 0, -0.3); g.cyl(v[0], P.gy + H, v[2], 0.8, recH - 1.2, near ? 14 : 8, 0.8, false); }
        }
        // deep pale canopy over the recess
        g.surf({ mat: 'plaster', color: pale, glow: 0.12 });
        if (mid) member(g, f, a - 0.3, hi - 1.9, b + 0.3, hi + 0.5, d + 0.5, 15, 0.7, -0.2);
        else g.rect(f, a, hi - 1.9, b, hi + 0.5, 0.4);
      }
      // Balcony bands: slab edge, balustrade and handrail on every storey.
      for (let m = 0; m <= nF; m++) {
        const h = H + m * fl, runs: [number, number][] = portal && m === 1 ? [[s0, a], [b, s1]] : [[s0, s1]];
        for (const [r0, r1] of runs) {
          if (portal && m === 2) { slab(P, f, s0, a, h, d); slab(P, f, b, s1, h, d); }
          else slab(P, f, r0, r1, h, d);
          if (m === nF) continue;
          const t = portal && m === 0 ? [[s0, a], [b, s1]] : [[r0, r1]];
          for (const [x0, x1] of t) {
            if (!mid) continue;
            // frosted lower rail and a slim handrail
            g.surf({ mat: 'metal', color: '#8e989c', glow: 0.03 }); g.rect(f, x0, h + 0.3, x1, h + 0.6, d - 0.08);
            g.surf({ mat: 'metal', color: '#c4c8c8', glow: 0.04 }); member(g, f, x0, h + 1.3, x1, h + 1.42, d - 0.05, near ? 5 : 1, 0.8, d - 0.15);
            if (near) for (let u = x0 + bb / 2; u < x1; u += bb) g.rect(f, u - 0.04, h + 0.75, u + 0.04, h + 1.3, d - 0.08);
          }
        }
      }
      // Warm brown dividers between rooms.
      g.surf({ mat: 'plaster', color: wood, glow: 0.07 });
      for (let i = 0; i <= nb; i++) {
        if (!mid && i % 2) continue;
        const u = clamp(s0 + i * bb, s0 + 0.3, s1 - 0.3), lo = portal && i > i0 && i < i1 ? hi : H;
        if (mid) member(g, f, u - 0.45, lo, u + 0.45, b1, d - 0.25, 3, 0.7);
        else g.rect(f, u - 0.5, lo, u + 0.5, b1, 0.2);
      }
      P.s(p.trim, 'metal'); member(g, f, 0, q.top - 0.3, L, q.top + 0.3, 0.4, P.lod ? 1 : 13);
      if (p.label && (e.front || portal || facing(f, 180) > 0.6)) {
        const text = p.label.toUpperCase(), len = Math.min(24, L * 0.58, text.length * 1.05), hh = len / (text.length * 0.8), y = b1 + crown / 2;
        g.sign(f, (L - len) / 2, y - hh / 2, (L + len) / 2, y + hh / 2, 0.12, { text, fg: '#e0a850', cutout: true, glow: 1.4, face: 'serif' });
      }
    }
    P.roof(q.poly, q.y1);
    if (mid) P.ctx.addRoof({ poly: q.poly, holes: [], y: q.y1, parapet: 0.3, part: q, blocked: [], kind: p.top === 'auto' ? 'pool' : p.top });
  }
}
function slab(P: Pen, f: Frame, a: number, b: number, h: number, d: number) {
  P.g.surf({ mat: 'plaster', color: '#c9c8c2', glow: 0.06 });
  P.m(f, a, h - 0.3, b, h + 0.3, d, P.lod ? 13 : 15);
}
function piers(P: Pen, f: Frame, a: number, c: number, H: number) {
  const n = Math.max(1, Math.round((c - a) / 6)); P.s('#a3a6a6', 'metal');
  for (let i = 0; i <= n; i++) { const u = clamp(a + ((c - a) * i) / n, a + 0.4, c - 0.4); member(P.g, f, u - 0.4, -1, u + 0.4, H, 0.6, 3); }
  member(P.g, f, a, H - 0.7, c, H - 0.3, 0.8, 9);
}

// ------------------------------------------------------------------ OUE Tower saucer and stem

function ringOf(c: Vec2, r: number, n: number): Vec2[] {
  return orient(Array.from({ length: n }, (_, i): Vec2 => [c[0] + Math.cos((i / n) * 6.2832) * r, c[1] + Math.sin((i / n) * 6.2832) * r]));
}

function oue(P: Pen) {
  const q = P.ctx.parts[0], p = q.p, g = P.g, n = [40, 20, 10][P.lod];
  const c = q.obb.c, R = Math.sqrt(q.area / Math.PI), ring = (k: number) => ringOf(c, R * k, n), y0 = q.y0, H = q.y1 - q.y0;
  const w0 = y0 + H * p.sill, w1 = w0 + H * Math.min(p.win[1], 0.6);
  // An inner core reaches the ground inside the mapped stem, so the disc never floats when the stem is short.
  P.s(shadeHex(p.wall, 0.95), 'plaster'); g.cyl(c[0], P.ctx.skirtY, c[1], 3.6, y0 - 2.5 - P.ctx.skirtY, n / 2, 3.6, false);
  // Saucer underside: a warm wash that peaks mid-span and fades toward the stem and the rim.
  const wash = mixHex(p.wall, p.glow, 0.5), steps = [12, 8, 4][P.lod];
  const prof = (t: number): [number, number] => [0.22 + 0.75 * t, -5 + 5.3 * (1 - (1 - t) ** 1.5)];
  for (let i = 0; i < steps; i++) {
    const [ra, ha] = prof(i / steps), [rb, hb] = prof((i + 1) / steps), t = (i + 0.5) / steps;
    const glow = P.off ? 0 : 0.06 + 0.36 * Math.exp(-(((t - 0.55) / 0.3) ** 2));
    g.surf({ mat: 'plaster', color: P.off ? p.wall : wash, glow, ao: 0.9 }); g.loft(ring(ra), y0 + ha, ring(rb), y0 + hb);
  }
  P.s(p.wall, 'plaster'); g.loft(ring(0.97), y0 + 0.3, ring(1.02), w0); g.loft(ring(1.02), w0, ring(0.88), w0);
  const gl = P.spec({ pattern: p.pattern, win: [p.win[0], 0.95], sill: 0, floor: w1 - w0, bay: 3, split: [2, 1], interior: 'food', continuous: true }, p);
  g.facade(gl); g.walls(ring(0.89), w0, w1, 0, 0.8, 0.7, w0);
  P.g.surf({ mat: 'plaster', color: '#d8c4a4', glow: P.off ? 0 : 0.3, ao: 0.7 }); g.loft(ring(0.89), w1, ring(1.02), w1 - 0.3);
  P.s(p.trim, 'plaster'); g.loft(ring(1.02), w1 - 0.3, ring(1), q.y1); g.loft(ring(1), q.y1, ring(0.85), q.y1 + 1);
  P.roof(ring(0.85), q.y1 + 1);
  P.s(p.wall, 'plaster'); g.cyl(c[0], q.y1 + 1, c[1], R * 0.4, 2.5, n / 2, R * 0.38);
  if (!P.lod) { P.s(p.trim, 'plaster'); for (let i = 0; i < n; i++) { const a = ring(0.96)[i]; if (i % 2 === 0) g.cyl(a[0], w0, a[1], 0.2, w1 - w0, 4, 0.2, false); } }
}

function stem(P: Pen) {
  const q = P.ctx.parts[0], p = q.p, g = P.g;
  const c = q.obb.c, r = Math.min(4.2, Math.sqrt(q.area / Math.PI) * 0.7), top = q.y1;
  P.g.surf({ mat: 'plaster', color: p.wall, glow: 0.1 }); g.cyl(c[0], P.ctx.skirtY, c[1], r, top - P.ctx.skirtY, [16, 10, 6][P.lod]);
  if (P.lod === 2) return;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.2832, nx = Math.cos(a), nz = Math.sin(a), f: Frame = { x: c[0] + nx * r, y: P.gy, z: c[1] + nz * r, tx: nz, tz: -nx, nx, nz, len: 1 };
    if (i % 2) { P.s(p.trim, 'plaster', 0.1); member(g, f, -0.5, 0, 0.5, q.top - 2.5, 1.3, 3, 0.7, -0.3); }
    else { g.surf({ mat: 'glass', color: '#5c666c', glow: 0.25 }); g.rect(f, -0.6, 5, 0.6, q.top - 4, 0.08); }
  }
  // low entrance drum
  const lob = P.lobby(4, 3), ring = ringOf(c, r + 2.5, 16);
  g.facade(lob); g.walls(ring, P.ctx.skirtY, P.gy + 4, 0, 1, 1, P.gy);
  P.s(p.trim, 'plaster'); g.cyl(c[0], P.gy + 4, c[1], r + 3.2, 0.6, 16);
}

// ------------------------------------------------------------------ Parkroyal Collection Marina Bay

/** John Portman's terraced ziggurat: raked coffered flanks either side of a solid prow. */
function parkroyal(P: Pen) {
  const g = P.g, p = P.p, fl = 3.6, v0 = P.gy + 10.8, d = clamp(knob(p, 'relief', 1, 0.3), 0.5, 1.5);
  // Freshly painted concrete: smooth finish without weathering blotches.
  P.mat = 'plaster'; g.baseSlot = P.ctx.spec(p, { glowMode: 'none', wear: 0 });
  const rooms = P.win({ floor: fl, continuous: true, recess: P.lod ? 0.6 : 0.2, mat: 'plaster', wear: 0 });
  const low = P.spec({ floor: 7.2, bay: 6, pattern: 'ribbon', win: [0.97, 0.5], sill: 0.25, split: [3, 1], interior: 'lobby', lit: 0.7, continuous: true, mat: 'plaster', wear: 0 });
  const slit = P.spec({ floor: fl, bay: 3, pattern: 'vertical', win: [0.96, 0.98], split: [1, 1], group: 1, glass: '#2c2f33', wall: '#3a3c40', frame: '#2c2f33', lit: 0.5, floorRun: 30, zone: 1, emit: 0.5, reflect: 0.6 });
  const spine = P.part('w742205656'), foot = P.part('w742205661');
  const tiers = P.ctx.b.parts.filter((q) => q.base > 25 && q.top < 76);
  const h0 = foot.top, h1 = tiers.length ? Math.max(...tiers.map((q) => q.top)) : h0;
  const front = spine.edges.reduce((a, e) => (e.len > a.len ? e : a)), F = frameOf(front, P.gy);
  const S = (v: Vec2) => (v[0] - F.x) * F.tx + (v[1] - F.z) * F.tz, D = (v: Vec2) => (v[0] - F.x) * F.nx + (v[1] - F.z) * F.nz;
  const prowE = foot.edges.reduce((a, e) => (facing(frameOf(e, 0), 210) > facing(frameOf(a, 0), 210) ? e : a));
  const cs = (S(prowE.a) + S(prowE.b)) / 2, hw = prowE.len / 2, reach = (D(prowE.a) + D(prowE.b)) / 2;
  const span = Math.max(...foot.poly.map((v) => Math.abs(S(v) - cs)));
  const raked = tiers.length > 0 && h1 - h0 > 20 && reach > 20;
  const W = (s: number, h: number, o: number) => at(F, cs + s, h, o);

  for (const q of P.ctx.parts) {
    const cap = q.base > 75;
    if (raked && tiers.includes(q)) continue;
    // Close the gap under the rooftop pavilion.
    const y0 = q.id === 'w742205647' ? P.gy + 75.6 : q.y0, y1 = q.y1;
    if (cap) {
      g.facade(P.spec({ floor: +(y1 - y0).toFixed(2), bay: 3, pattern: 'mullion', win: [0.96, 0.85], interior: 'lobby', lit: 0.8, emit: 0.7, continuous: true }));
      g.walls(q.poly, y0, y1, 0, 1, 1, y0); P.s(p.trim); P.band(q.poly, y1 + 0.3, 0.8, 0.5); P.roof(q.poly, y1); continue;
    }
    if (q !== spine && !tiers.includes(q)) {
      g.facade(low); g.walls(q.poly, y0, y1, 0, 1, 1, v0);
      P.s('#5d7040', 'grass'); g.cap(q.poly, y1);
      if (P.lod < 2) { P.s(p.trim); P.band(q.poly, y1 + 0.5, 1.2, 0.4); if (q.area > 3000 && q.top < 22) P.ctx.addRoof({ poly: q.poly, holes: [], y: y1, parapet: 0.5, part: q, blocked: q.covered, kind: 'pool' }); }
      continue;
    }
    for (const e of q.edges) {
      const f = frameOf(e, y0), L = e.len, H = y1 - y0, uv: [number, number] = [e.s0, y0 - v0];
      if (e.ctx.abut >= q.top - 0.5) continue;
      const lo = clamp(e.ctx.abut - q.base, 0, H);
      // The face behind the wedge and the short ends are plain.
      if (L < 12 || (raked && e === front)) { P.s(p.wall); g.rect(f, 0, raked && e === front ? Math.min(lo, h0 - q.base) : lo, L, H); continue; }
      const m = L > 30 ? 7 : 0, top = H - 6;
      g.facade(rooms); g.rect(f, m, lo, L - m, top, 0, uv, 0.9, 0.9);
      P.s(p.wall);
      g.rect(f, 0, lo, m, H); g.rect(f, L - m, lo, L, H); g.rect(f, m, top, L - m, H);
      if (m) P.sign(f, L / 2, H - 3, 3.6, L * 0.5, 0.1, p.label.toUpperCase(), heroOf(P.ctx.b.id)?.sign ?? '#7a5a3a', 'sans', 2);
      if (P.lod === 2 || L < 8) continue;
      P.s(p.trim);
      const k0 = Math.ceil((lo + uv[1]) / fl - 0.1);
      for (let k = k0; k * fl - uv[1] <= top + 0.1; k += P.lod ? 2 : 1) { const h = Math.min(top, k * fl - uv[1]); member(g, f, m, h - 0.3, L - m, h + 0.5, d, P.lod ? 9 : 13, 0.55); }
      const n = Math.round((L - 2 * m) / p.bay), bw = (L - 2 * m) / Math.max(1, n);
      P.s(p.wall);
      for (let i = 0; i <= n; i += P.lod ? 2 : 1) { const u = m + i * bw; member(g, f, u - 0.3, lo, u + 0.3, top, d, 3, 0.55); }
    }
    P.roof(q.poly, y1);
  }
  if (!raked || !tiers.some((q) => P.mine(q.id))) return;

  // Half-widths at the foot and the head of the wedge. The flanks rake back about 0.4 m per metre.
  const neck = reach - 3, flare = 4, back = span + 1, head = hw + 1;
  const nF = Math.round((h1 - h0) / fl), fh = (h1 - h0) / nF;
  const roomsR = P.win({ floor: +fh.toFixed(3), continuous: true, recess: P.lod ? 0.7 : 0.3, mat: 'plaster', wear: 0 });
  // Plan outline at t in 0..1, ordered like a wall ring (left to right seen from outside).
  const ringAt = (t: number): [number, number][] => {
    const a = hw + flare * (1 - t), b = back + (head - back) * t;
    return [[-b, 0], [-a, neck], [-hw, neck], [-hw, reach], [hw, reach], [hw, neck], [a, neck], [b, 0]];
  };
  const lo = ringAt(0), hi = ringAt(1);
  const lerp = (i: number, t: number, out = 0, n: Vec2 = [0, 0]): Vec3 => W(lo[i][0] + (hi[i][0] - lo[i][0]) * t + n[0] * out, h0 + (h1 - h0) * t, lo[i][1] + n[1] * out);

  // Solid prow and the cheeks that close the flare behind it.
  P.s(p.wall);
  for (const i of [1, 2, 3, 4, 5]) g.quad(lerp(i, 0), lerp(i + 1, 0), lerp(i + 1, 1), lerp(i, 1));
  const pf = frameBetween(xz(W(-hw, 0, reach)), xz(W(hw, 0, reach)), P.gy), pc = pf.len / 2;
  // One wide dark slot, set slightly left of centre so the emblem sits on the broader pier.
  const sc = pc - 1.2;
  P.w(pf, slit, 3, sc - 1.5, h0, sc + 1.5, h1 - 0.01, 0.08, h0, 1, 1);
  if (!P.lod) { P.s(p.wall); member(g, pf, sc - 2.1, h0, sc - 1.5, h1, 0.5, 3); member(g, pf, sc + 1.5, h0, sc + 2.1, h1, 0.5, 3); }
  emblem(P, pf, (sc + 1.5 + pf.len) / 2, h1 - 4.2, 0.15, 2.1);

  for (const i of [0, 6]) {
    const j = i + 1, A = lo[i], B = lo[j];
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    // Outward normal in (s, o) and a facade u measured from the prow end, so bays stay plumb.
    const n: Vec2 = [-(B[1] - A[1]) / len, (B[0] - A[0]) / len];
    const anchor = i === 0 ? 1 : 0, off = i ? 40 * p.bay : 0;
    const U = (k: number, t: number) => {
      const s = lo[k][0] + (hi[k][0] - lo[k][0]) * t, o = lo[k][1];
      return off + (s - (anchor ? hw * -1 : hw)) * ((B[0] - A[0]) / len) + (o - neck) * ((B[1] - A[1]) / len);
    };
    g.facade(roomsR);
    g.quad(lerp(i, 0), lerp(j, 0), lerp(j, 1), lerp(i, 1), [0.85, 0.85, 0.85, 0.85], [U(i, 0), 0, U(j, 0), 0, U(j, 1), h1 - h0, U(i, 1), h1 - h0]);
    if (P.lod === 2) continue;
    // Terrace edge on every storey.
    P.s(p.trim);
    for (let k = 0; k <= nF; k++) {
      const t = k / nF, a = lerp(i, t), b = lerp(j, t), a2 = lerp(i, t, d, n), b2 = lerp(j, t, d, n);
      const Y = (v: Vec3, y: number): Vec3 => [v[0], v[1] + y, v[2]];
      g.quad(Y(a2, -0.35), Y(b2, -0.35), Y(b2, 0.75), Y(a2, 0.75));
      g.quad(Y(a2, 0.75), Y(b2, 0.75), Y(b, 0.75), Y(a, 0.75), [1, 1, 0.7, 0.7]);
      if (k) g.quad(Y(a, -0.35), Y(b, -0.35), Y(b2, -0.35), Y(a2, -0.35), [0.5, 0.5, 0.8, 0.8]);
      if (!P.lod && k < nF) {
        // planting along stretches of the terrace
        const seg = 6;
        for (let s = (k + i) % 2; s < seg; s += 2) {
          const M = (u: number, o: number, y: number): Vec3 => { const m0: Vec3 = [a[0] + (b[0] - a[0]) * u, a[1] + y, a[2] + (b[2] - a[2]) * u], m1: Vec3 = [a2[0] + (b2[0] - a2[0]) * u, a[1] + y, a2[2] + (b2[2] - a2[2]) * u]; return [m0[0] + (m1[0] - m0[0]) * o, m0[1], m0[2] + (m1[2] - m0[2]) * o]; };
          const u0 = s / seg + 0.01, u1 = (s + 1) / seg - 0.01;
          P.s(GREEN[(k + s) % 3], 'foliage');
          g.quad(M(u0, 0.95, 0.75), M(u1, 0.95, 0.75), M(u1, 0.95, 1.35), M(u0, 0.95, 1.35));
          g.quad(M(u0, 0.95, 1.35), M(u1, 0.95, 1.35), M(u1, 0.3, 1.35), M(u0, 0.3, 1.35));
        }
        P.s(p.trim);
      }
    }
    // Raking fins on the bay lines.
    P.s(p.wall);
    const ua = U(i, 0), ub = U(j, 0), ta = U(i, 1), tb = U(j, 1);
    for (let u = Math.ceil(ua / p.bay) * p.bay; u < ub; u += p.bay) {
      // height at which the bay line leaves the tapering face
      const tEnd = u < ta ? (u - ua) / (ta - ua) : u > tb ? (ub - u) / (ub - tb) : 1;
      if (tEnd < 0.1) continue;
      const pos = (t: number, du: number, o: number): Vec3 => {
        const x0 = U(i, t), x1 = U(j, t), w = (u + du - x0) / (x1 - x0), a = lerp(i, t, o, n), b = lerp(j, t, o, n);
        return [a[0] + (b[0] - a[0]) * w, a[1], a[2] + (b[2] - a[2]) * w];
      };
      const w = P.lod ? 0.45 : 0.35;
      g.quad(pos(0, -w, d * 0.8), pos(0, w, d * 0.8), pos(tEnd, w, d * 0.8), pos(tEnd, -w, d * 0.8));
      if (!P.lod) {
        g.quad(pos(0, -w, 0), pos(0, -w, d * 0.8), pos(tEnd, -w, d * 0.8), pos(tEnd, -w, 0), [0.6, 1, 1, 0.6]);
        g.quad(pos(0, w, d * 0.8), pos(0, w, 0), pos(tEnd, w, 0), pos(tEnd, w, d * 0.8), [1, 0.6, 0.6, 1]);
      }
    }
  }
  P.roof(orient(hi.map(([s, o]) => xz(W(s, 0, o)))), P.gy + h1);
}

/** Round hotel emblem: a dark disc with a pale inner ring. */
function emblem(P: Pen, f: Frame, cx: number, cy: number, d: number, r: number) {
  const n = P.lod ? 10 : 18, disc = (k: number): Vec2[] => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * 6.2832) * r * k, cy + Math.sin((i / n) * 6.2832) * r * k]);
  P.g.surf({ mat: 'metal', color: '#4a4036', glow: 0.8 }); P.g.shape(f, disc(1), d);
  P.g.surf({ mat: 'plaster', color: P.p.wall }); P.g.shape(f, disc(0.62), d + 0.06);
  P.g.surf({ mat: 'metal', color: '#4a4036', glow: 0.8 }); P.g.shape(f, disc(0.36), d + 0.12);
}

const BUILDERS: Record<string, (P: Pen) => void> = {
  w46594815: ritz, r9964358: ritzPodium, w46594816: mandarin, w172373823: esplanade, w184297025: fullerton, w986973996: oue, w407926380: stem, w742205653: parkroyal,
};

export function hasBespoke(b: Building) {
  const h = heroOf(b.id);
  return !!BUILDERS[b.id] && !!h?.needs && !b.override?.mass && h.needs.every((id) => b.parts.some((q) => q.id === id && q.p.kit === 'concrete'));
}
/** Build a hero. Returns false when the building should go through the shared generator. */
export function buildBespoke(ctx: BuildCtx) {
  if (!hasBespoke(ctx.b)) return false;
  // Runtime cuts and hidden ground floors go through the shared generator.
  if (ctx.parts.some((q) => q !== ctx.b.parts[q.index])) return false;
  BUILDERS[ctx.b.id](new Pen(ctx));
  return true;
}

/** Ground plans matching the bespoke builders. */
export function bespokePlan(b: Building, part: Part): Partial<GroundPlan> | null {
  if (!hasBespoke(b)) return null;
  const o = b.override ?? {};
  if (/^(w172373823|w407926380)$/.test(b.id)) return { edges: 'none', recess: 0 };
  if (o.base !== undefined) return null;
  switch (b.id) {
    case 'w46594816': return part.id === 'w741934166' ? { recess: 0, kind: 'lobby', unit: 0, edges: 'front' } : { recess: 0, edges: 'none' };
    case 'w46594815': case 'r9964358': case 'w184297025':
      return { recess: 0, ...(part.index === b.main && b.id !== 'w46594815' ? { kind: 'lobby', unit: 0, edges: 'front' } : b.id === 'w46594815' && part.id === 'w591619207' ? { kind: 'lobby', unit: 0, edges: 'none' } : { edges: 'none' }) };
  }
  return null;
}
