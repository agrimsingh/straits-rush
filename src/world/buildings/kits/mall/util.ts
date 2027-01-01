import { wallMaterial } from '../../core/facade';
import { Rng, clamp, hexToRgb, mixHex, obbPoint, pointInPoly, simplify } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Material, OBB, Params, Part, Vec2, Vec3 } from '../../core/types';
import type { Style } from './styles';

/** Triangle allowance for one build call. Core splits multi-part buildings into several calls. */
export class Budget {
  private start: number; cap: number;
  constructor(private g: Sink, total: number) { this.start = g.triCount; this.cap = total; }
  get used() { return this.g.triCount - this.start; }
  can(n: number, reserve = 0) { return this.used + n + reserve <= this.cap; }
}

export interface Look {
  style: Style; p: Params; mat: Material;
  /** facade slots: representative walls, solid cladding, glazing, lobby glazing, accent cladding, louvre */
  main: number; feat: string; solid: number; glass: number; lobby: number; alt: number; fins: number; mix: number; lit: number;
  mainBay: number; glassBay: number; altBay: number;
  altCol: Hex; soffit: Hex; soffitMat: Material;
}

export interface K { ctx: BuildCtx; g: Sink; near: boolean; bud: Budget; look: (p: Part) => Look; seed: number; media: number; labels: number; text: number; roofs: number; signN: Vec2[]; heavy: boolean; tenants: string[]; dress: boolean }

export const rngFor = (seed: number, ...k: number[]) => new Rng(k.reduce((a, v) => Math.imul(a ^ (v + 0x51ed), 0x85ebca6b), seed));
export const luma = (c: Hex) => { const [r, g, b] = hexToRgb(c); return 0.3 * r + 0.59 * g + 0.11 * b; };
export const wmat = (p: Params): Material => wallMaterial(p.mat);
export const V = (q: Vec2, y: number): Vec3 => [q[0], y, q[1]];
export const boxiness = (p: Part) => p.area / (4 * p.obb.hu * p.obb.hv || 1);
export const round1 = (v: number) => Math.round(v * 10) / 10;

/** A frame whose origin is the left end of one side of an OBB. side 0..3 */
export function obbFrame(o: OBB, side: number, y: number): Frame {
  const a = (side % 2 === 0);
  const n: Vec2 = side === 0 ? o.v : side === 1 ? o.u : side === 2 ? [-o.v[0], -o.v[1]] : [-o.u[0], -o.u[1]];
  const half = a ? o.hu : o.hv, out = a ? o.hv : o.hu;
  const tx = n[1], tz = -n[0];
  return { x: o.c[0] + n[0] * out - tx * half, y, z: o.c[1] + n[1] * out - tz * half, tx, tz, nx: n[0], nz: n[1], len: half * 2 };
}

/** Downward facing ceiling rectangle in a frame. */
export function ceiling(g: Sink, f: Frame, s0: number, d0: number, s1: number, d1: number, h: number, aoIn = 0.6, aoOut = 0.8) {
  g.quad(at(f, s0, h, d0), at(f, s1, h, d0), at(f, s1, h, d1), at(f, s0, h, d1), [aoIn, aoIn, aoOut, aoOut]);
}
export function deck(g: Sink, f: Frame, s0: number, d0: number, s1: number, d1: number, h: number) {
  g.quad(at(f, s0, h, d1), at(f, s1, h, d1), at(f, s1, h, d0), at(f, s0, h, d0));
}
const MEDIA = [['#18365f', '#3a78a8', '#c9dde6', '#d98f52'], ['#4a1a2c', '#b8503c', '#efc58e', '#24304e'], ['#103c3a', '#3f9080', '#d5dfc4', '#c8a050'], ['#2a2550', '#8060a8', '#f0b8a8', '#4a90b0'], ['#2c3034', '#7c6c5c', '#e0d2b8', '#a8483a'], ['#123c50', '#4a9ab8', '#e8e0c8', '#e07050']];
/** Abstract screen or billboard content: a smooth colour field with a soft disc and a few bars. */
export function mediaArt(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, r: Rng, glow: number, fine: boolean) {
  const src = r.pick(MEDIA), c = glow > 0.3 ? src : src.map((x) => mixHex(x, '#8a8680', 0.3));
  const w = s1 - s0, h = h1 - h0, ph = r.range(0, 6), tilt = r.range(-1.5, 1.5), cy = r.range(0.45, 0.7);
  const nx = fine ? 6 : 1, ny = fine ? 4 : 1, base = g.vertexCount;
  g.surf({ mat: 'paint', color: c[0], glow, rough: -0.4 });
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny, q = at(f, s0 + u * w, h0 + v * h, d);
    const t = clamp(v + (u - 0.5) * tilt * 0.4 + Math.sin(u * 5 + ph) * 0.18 * (fine ? 1 : 0.4), 0, 1);
    g.color(t < cy ? mixHex(c[0], c[1], t / cy) : mixHex(c[1], c[2], ((t - cy) / (1 - cy)) * 0.8));
    g.vtx(q[0], q[1], q[2], f.nx, 0, f.nz, 0, 0, 1);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, b = a + nx + 1; g.tri(a, a + 1, b + 1); g.tri(a, b + 1, b); }
  const dd = d + 0.03, left = r.chance(0.5), kind = r.int(0, 2);
  const cx = s0 + w * (left ? 0.32 : 0.68), yc = h0 + h * r.range(0.45, 0.6), rad = Math.min(w, h) * r.range(0.18, 0.3), n = fine ? 16 : 6;
  if (kind < 2) {
    g.surf({ mat: 'paint', color: c[2], glow: glow * 1.1, rough: -0.4 });
    const o = at(f, cx, yc, dd), k0 = g.vtx(o[0], o[1], o[2], f.nx, 0, f.nz, 0, 0);
    g.color(c[3]);
    for (let i = 0; i < n; i++) { const q = at(f, cx + Math.cos((i / n) * 6.2832) * rad, yc + Math.sin((i / n) * 6.2832) * rad, dd); g.vtx(q[0], q[1], q[2], f.nx, 0, f.nz, 0, 0); g.tri(k0, k0 + 1 + i, k0 + 1 + ((i + 1) % n)); }
  } else if (fine) for (let i = 0; i < 3; i++) {
    const x = s0 + w * (0.1 + i * 0.22), sk = w * 0.18;
    g.surf({ mat: 'paint', color: mixHex(c[3], c[2], i * 0.3), glow: glow, rough: -0.4 });
    g.quad(at(f, x, h0, dd), at(f, x + w * 0.08, h0, dd), at(f, x + w * 0.08 + sk, h1, dd), at(f, x + sk, h1, dd));
  }
  if (fine && kind < 2) {
    g.surf({ mat: 'paint', color: '#d8d6d0', glow: glow * 1.2 });
    const x = left ? s0 + w * 0.58 : s0 + w * 0.08;
    for (let i = 0; i < 3; i++) { const y = h0 + h * (0.6 - i * 0.1); g.rect(f, x, y, x + w * (i ? r.range(0.15, 0.28) : 0.32), y + h * (i ? 0.03 : 0.07), dd); }
  }
}

/** Building name sized to fit inside a box. */
export function nameSign(g: Sink, f: Frame, cx: number, cy: number, maxW: number, maxH: number, d: number, text: string, o: { fg?: Hex; bg?: Hex; face?: 'bold' | 'sans' | 'serif' | 'condensed'; glow?: number; sub?: string }) {
  if (!text || maxW < 1.5 || maxH < 0.3) return;
  const ratio = o.sub ? Math.max(text.length, o.sub.length) * 0.3 + 0.3 : text.length * (o.face === 'condensed' ? 0.5 : 0.6) + 0.4;
  const h = Math.min(maxH, maxW / ratio), w = h * ratio;
  g.sign(f, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, d, { text, sub: o.sub, fg: o.fg, bg: o.bg, face: o.face ?? 'bold', cutout: !o.bg, glow: o.glow ?? 2.2, pad: 0.1, boardGlow: o.bg ? 0.5 : 0 });
}

export const GREENS = ['#425a30', '#4f6836', '#3a522c', '#5d7238', '#47614a'];

/** Find rectangles that fit inside a roof. */
export function roofSpots(o: OBB, poly: Vec2[], holes: Vec2[][], blocked: Vec2[][], hu: number, hv: number, n: number, r: Rng, margin = 3): OBB[] {
  const out: OBB[] = [];
  const fits = (c: OBB) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const q = obbPoint(c, a * (hu + margin), b * (hv + margin));
      if (!pointInPoly(q[0], q[1], poly, holes)) return false;
      for (const bl of blocked) if (pointInPoly(q[0], q[1], bl)) return false;
    }
    return !blocked.some((bl) => bl.some((q) => { const dx = q[0] - c.c[0], dz = q[1] - c.c[1]; return Math.abs(dx * c.u[0] + dz * c.u[1]) < hu + margin && Math.abs(dx * c.v[0] + dz * c.v[1]) < hv + margin; }));
  };
  const lim = o.hu - hu <= 0.01 && o.hv - hv <= 0.01 ? 1 : 24;
  for (let i = 0; i < lim && out.length < n; i++) {
    const su = Math.max(0, o.hu - hu - margin), sv = Math.max(0, o.hv - hv - margin);
    const c: OBB = { c: i === 0 ? o.c : obbPoint(o, r.range(-su, su), r.range(-sv, sv)), u: o.u, v: o.v, hu, hv };
    if (out.some((q) => { const dx = q.c[0] - c.c[0], dz = q.c[1] - c.c[1]; return Math.abs(dx * o.u[0] + dz * o.u[1]) < 2 * hu + 6 && Math.abs(dx * o.v[0] + dz * o.v[1]) < 2 * hv + 6; })) continue;
    if (fits(c)) out.push(c);
  }
  return out;
}

/** Smoothly mottled colour field, used for green walls. */
export function mottle(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, cols: number, rows: number, r: Rng, pal: Hex[], mat: Material) {
  g.surf({ mat, color: pal[0] });
  const base = g.vertexCount;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const inner = i > 0 && i < cols && j > 0 && j < rows;
    const s = s0 + ((s1 - s0) * (i + (inner ? r.range(-0.3, 0.3) : 0))) / cols, h = h0 + ((h1 - h0) * (j + (inner ? r.range(-0.3, 0.3) : 0))) / rows;
    const q = at(f, s, h, d);
    g.color(r.pick(pal)); g.vtx(q[0], q[1], q[2], f.nx, 0, f.nz, s, h, 0.85 + 0.15 * (j / rows));
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = base + j * (cols + 1) + i, c = a + cols + 1; g.tri(a, a + 1, c + 1); g.tri(a, c + 1, c); }
}

/** Ring reduced to roughly `max` vertices. */
export function coarse(p: Vec2[], max: number, scale: number): Vec2[] {
  let r = p, tol = Math.max(1, scale * 0.04);
  for (let i = 0; i < 6 && r.length > max; i++, tol *= 1.7) r = simplify(p, tol);
  return r;
}

/** Tenant names worth lettering on an upper facade. */
export function tenantNames(ctx: BuildCtx): string[] {
  const used = new Set(ctx.frontages.map((f) => f.name)), own = ctx.b.src.name ?? '', out: string[] = [];
  for (const q of ctx.b.src.places ?? []) {
    const n = q.name;
    if (used.has(n) || n === own || n.length < 3 || n.length > 20 || /bank|atm|clinic|dental|office|parking|car park|toilet|lobby|tuition|law|holdings|pte|capital|consult|massage|spa\b/i.test(n + ' ' + (q.cat ?? ''))) continue;
    used.add(n); out.push(n);
    if (out.length >= 40) break;
  }
  return out;
}
