// Small structures around Marina Bay: open kiosks under thin canopies, pergolas and tensile shells.
import { clamp, distToRing, orient, pointInPoly, shadeHex, simplify } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { F_ALL, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_SHELL, F_TOP, at, frameBetween } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, OBB, Part, SrcBuilding, Vec2, Vec3 } from '../../core/types';
import { masts, num, rngAt } from './util';

export const EVENT_PLAZA = 'w1097416995';
const SIDES = F_FRONT | F_LEFT | F_RIGHT;

/** The bay shore from the Esplanade round the Promontory to Marina South. */
export function onWaterfront(s: SrcBuilding) {
  const [x, z] = s.c;
  return x > 60 && x < 1150 && z > -780 && z < 900;
}

const fill = (part: Part) => part.area / (4 * part.obb.hu * part.obb.hv);

/** Whether the waterfront kiosk builder can lay out this footprint. */
export function fitsKiosk(ctx: BuildCtx, part: Part) {
  if (!part.onGround || part.holes.length || ctx.b.parts.length > 1 || part.area > 400 || part.obb.hv < 1.2 || part.obb.hu > 20) return false;
  if (ctx.b.id === EVENT_PLAZA) return true;
  return onWaterfront(ctx.b.src) && fill(part) > 0.78 && !part.edges.some((e) => e.ctx.abut > 1);
}

/** Local layout frame: s runs along the long axis, d is across it (d = 0 on the back edge, front at d = depth). */
function layout(part: Part, y: number): { f: Frame; L: number; D: number } {
  const o = part.obb, front = part.edges.find((e) => e.front) ?? part.edges[0];
  const turn = o.hu < o.hv * 1.4 && Math.abs(front.n[0] * o.u[0] + front.n[1] * o.u[1]) > 0.7;
  const ax = turn ? o.u : o.v, hl = turn ? o.hv : o.hu, hd = turn ? o.hu : o.hv;
  const sg = front.n[0] * ax[0] + front.n[1] * ax[1] < 0 ? -1 : 1, nx = ax[0] * sg, nz = ax[1] * sg;
  const tx = nz, tz = -nx;
  return { f: { x: o.c[0] - tx * hl - nx * hd, y, z: o.c[1] - tz * hl - nz * hd, tx, tz, nx, nz, len: hl * 2 }, L: hl * 2, D: hd * 2 };
}
const P2 = (f: Frame, s: number, d: number): Vec2 => [f.x + f.tx * s + f.nx * d, f.z + f.tz * s + f.nz * d];
const rectRing = (f: Frame, s0: number, d0: number, s1: number, d1: number) => orient([P2(f, s0, d0), P2(f, s1, d0), P2(f, s1, d1), P2(f, s0, d1)]);
/** Outward frame of one side of a rectangle in layout space. */
function side(f: Frame, s0: number, d0: number, s1: number, d1: number, k: 'front' | 'back' | 'left' | 'right'): Frame {
  const [a, b] = k === 'front' ? [P2(f, s0, d1), P2(f, s1, d1)] : k === 'back' ? [P2(f, s1, d0), P2(f, s0, d0)] : k === 'left' ? [P2(f, s0, d0), P2(f, s0, d1)] : [P2(f, s1, d1), P2(f, s1, d0)];
  return frameBetween(a, b, f.y);
}

function slab(g: Sink, ring: Vec2[], y0: number, y1: number, edge: Hex, top: Hex, under: Hex, slot: number, mat: 'paint' | 'timber' = 'paint') {
  g.surf({ mat: 'paint', color: edge, glow: 0.12 }); g.walls(ring, y0, y1);
  g.surf('metal', top); g.cap(ring, y1);
  const keep = g.baseSlot; g.baseSlot = slot;
  g.surf({ mat, color: under, ao: 0.8 }); g.cap(ring, y0, [], true);
  g.baseSlot = keep;
}

function post(g: Sink, f: Frame, s: number, d: number, lo: number, h: number, r: number, near: boolean) {
  const q = P2(f, s, d);
  if (near) g.cyl(q[0], f.y + lo, q[1], r, h - lo, 8, r, false);
  else g.block(q[0], f.y + lo, q[1], r * 2.4, h - lo, r * 2.4, f.tx, f.tz, 1 | 2 | 4);
}

function downlight(g: Sink, f: Frame, s: number, d: number, h: number) {
  g.light('#ffd9a8', 2.2); g.quad(at(f, s - 0.12, h - 0.02, d - 0.12), at(f, s + 0.12, h - 0.02, d - 0.12), at(f, s + 0.12, h - 0.02, d + 0.12), at(f, s - 0.12, h - 0.02, d + 0.12));
}

/** A glazed opening set back into a solid wall, with reveals and a head. */
function opening(g: Sink, w: Frame, slot: number, s0: number, s1: number, h0: number, h1: number, H: number, lo: number, wall: () => void, near: boolean, seed: number) {
  const rec = near ? 0.35 : -0.03;
  wall();
  if (near) {
    g.rect(w, 0, lo, s0, H, 0, undefined, 0.8, 0.85); g.rect(w, s1, lo, w.len, H, 0, undefined, 0.8, 0.85);
    g.rect(w, s0, h1, s1, H, 0, undefined, 0.8, 0.8); g.rect(w, s0, lo, s1, h0, 0, undefined, 0.75, 0.9);
    g.quad(at(w, s0, h0, 0), at(w, s0, h0, -rec), at(w, s0, h1, -rec), at(w, s0, h1, 0), [0.8, 0.6, 0.6, 0.8]);
    g.quad(at(w, s1, h0, -rec), at(w, s1, h0, 0), at(w, s1, h1, 0), at(w, s1, h1, -rec), [0.6, 0.8, 0.8, 0.6]);
    g.quad(at(w, s0, h1, -rec), at(w, s1, h1, -rec), at(w, s1, h1, 0), at(w, s0, h1, 0), [0.5, 0.5, 0.7, 0.7]);
    if (h0 > 0.05) g.quad(at(w, s0, h0, 0), at(w, s1, h0, 0), at(w, s1, h0, -rec), at(w, s0, h0, -rec));
  } else g.rect(w, 0, lo, w.len, H, 0, undefined, 0.85, 0.85);
  g.pane(w, slot, s0, h0, s1, h1, -rec, { bars: true, seed });
}

function bench(g: Sink, f: Frame, s: number, d: number, len: number) {
  g.surf('timber', '#8a6c50'); g.box(f, s - len / 2, 0.4, d - 0.25, s + len / 2, 0.48, d + 0.25, F_ALL, 1);
  g.surf('metal', '#4a4c4e'); for (const k of [-0.38, 0.38]) g.box(f, s + k * len - 0.04, 0, d - 0.2, s + k * len + 0.04, 0.4, d + 0.2, 15, 1);
}

/** Event Plaza kiosk: a small white booth under a long, thin open canopy. */
function eventPlaza(ctx: BuildCtx, part: Part) {
  const { g, b } = ctx, p = part.p, near = ctx.lod === 0, o = part.obb;
  // the mapped outline also wraps the sculpture behind the canopy, so keep only the strip
  const front = part.edges.find((e) => e.front) ?? part.edges[0];
  const f: Frame = { x: front.a[0], y: b.groundY, z: front.a[1], tx: front.t[0], tz: front.t[1], nx: front.n[0], nz: front.n[1], len: front.len };
  const L = front.len, D = Math.min(3.1, o.hv * 2), lo = ctx.skirtY - b.groundY;
  const H = clamp(part.top - 0.4, 3, 4), th = 0.22;
  const soff = ctx.spec(p, { glowMode: 'soffit', glow: '#c8a888' });
  slab(g, rectRing(f, 0, -D, L, 0), b.groundY + H, b.groundY + H + th, p.trim, shadeHex(p.trim, 0.8), '#a8a49c', soff);
  const slot = ctx.spec(p, { interior: 'food', lit: 1, warm: 0.8, emit: 0.8, reflect: 0.9, depth: 2.5, split: [2, 1], glass: '#3e4446', blinds: 0 });
  const s0 = L * 0.4, s1 = s0 + 5.6, d0 = -D + 0.15, d1 = -0.25;
  const wall = () => g.surf({ mat: 'paint', color: p.wall, glow: 0.1 });
  const fw = side(f, s0, d0, s1, d1, 'front');
  opening(g, fw, slot, 1.2, 4.4, 0.15, H - 0.55, H, lo, wall, near, 2);
  wall();
  for (const k of ['back', 'left', 'right'] as const) { const w = side(f, s0, d0, s1, d1, k); g.rect(w, 0, lo, w.len, H, 0, undefined, 0.8, 0.85); }
  const rw = side(f, s0, d0, s1, d1, 'right');
  g.pane(rw, slot, 0.5, 0.9, rw.len - 0.5, H - 0.7, 0.03, { bars: true, seed: 5 });
  g.surf('metal', '#b4b6b6');
  for (const s of [0.35, L - 0.35]) for (const d of [-0.3, -D + 0.3]) post(g, f, s, d, lo, H, 0.09, near);
  // orange lettering standing on the canopy edge
  g.sign(f, 0.8, H + th, 3.8, H + th + 0.4, -0.1, { text: 'MARINA BAY', cutout: true, fg: '#b86a3c', face: 'bold', glow: 1, pad: 0.05 });
  g.sign(f, L - 4.2, H + th, L - 1, H + th + 0.4, -0.1, { text: 'EVENT PLAZA', cutout: true, fg: '#b86a3c', face: 'bold', glow: 1, pad: 0.05 });
  if (!near) return;
  g.surf('metal', p.frame);
  for (const s of [1.2, 2.8, 4.4]) g.box(fw, s - 0.04, 0.15, -0.35, s + 0.04, H - 0.55, -0.28, SIDES);
  g.surf('timber', '#a06a40'); g.box(fw, 1.3, 0.15, -0.35, 1.8, H - 0.6, -0.25, SIDES);
  g.surf('metal', '#9a9c9c'); g.box(fw, 1.9, 0.95, -0.35, 4.3, 1.02, -0.05, F_SHELL | F_BOTTOM);
  for (let s = 1.5; s < L - 1; s += 2.6) if (s < s0 || s > s1) downlight(g, f, s, -D / 2, H);
  bench(g, f, 3.2, -D + 0.8, 2.4);
}

/** Estimated heights on small footprints run tall. */
const kioskH = (ctx: BuildCtx, part: Part) => clamp(ctx.b.src.hSrc === 2 && !ctx.b.override?.h ? Math.min(part.top - 0.3, 3.2) : part.top - 0.3, 3, 4.2);

/** Generic waterfront kiosk or amenity pavilion: compact body under a thin overhanging roof. */
export function waterfrontKiosk(ctx: BuildCtx, part: Part, amenity: boolean) {
  if (ctx.b.id === EVENT_PLAZA) return eventPlaza(ctx, part);
  const { g, b } = ctx, p = part.p, near = ctx.lod === 0, r = rngAt(b.seed, 7);
  const { f, L, D } = layout(part, b.groundY), lo = ctx.skirtY - b.groundY;
  const H = kioskH(ctx, part), th = 0.2;
  const soff = ctx.spec(p, { glowMode: 'soffit', glow: '#b89878' });
  const grow = fill(part) > 0.95 ? 0.3 : -0.25;
  const pad = Math.max(0, -grow);
  slab(g, rectRing(f, -grow, -grow, L + grow, D + grow), b.groundY + H, b.groundY + H + th, p.trim, p.roof, p.accent, soff, 'timber');
  const slot = ctx.spec(p, { interior: amenity ? 'civic' : 'food', lit: p.lit, warm: p.warm, emit: 0.75, reflect: 0.9, depth: 3, split: [2, 1], blinds: 0 });
  // long footprints keep an open, sheltered bay at one end
  const bay = L > 8 ? clamp(L * 0.35, 3, 6) : 0, flip = r.chance(0.5);
  const inset = Math.min(0.5, D * 0.12), over = Math.min(1, D * 0.22);
  const s0 = inset + pad + (flip ? bay : 0), s1 = L - inset - pad - (flip ? 0 : bay), d0 = inset * 0.6 + pad, d1 = D - over;
  const mat = p.mat === 'timber' ? 'timber' as const : p.mat === 'concrete' ? 'concrete' as const : 'paint' as const;
  const wall = () => g.surf({ mat, color: p.wall, glow: 0.06 });
  const fw = side(f, s0, d0, s1, d1, 'front'), pier = clamp(fw.len * 0.14, 0.35, 0.9);
  if (amenity) {
    wall(); g.walls(rectRing(f, s0, d0, s1, d1), ctx.skirtY, b.groundY + H - 0.5, 0, 0.8, 0.85);
    g.surf({ mat: 'louvre', color: p.frame, glow: 0.15 }); g.walls(rectRing(f, s0 + 0.1, d0 + 0.1, s1 - 0.1, d1 - 0.1), b.groundY + H - 0.5, b.groundY + H);
    g.surf('metal', p.frame);
    const n = fw.len > 6 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const c = (fw.len * (i + 0.5)) / n;
      g.surf('metal', p.frame); g.rect(fw, c - 0.55, 0, c + 0.55, 2.2, 0.03);
      if (near) { g.light('#ffdcb0', 1.6); g.rect(fw, c + 0.8, 2, c + 0.95, 2.3, 0.05); }
    }
    if (near) { g.surf('timber', p.accent); for (let s = 0.2; s < fw.len; s += 0.45) { let clear = true; for (let i = 0; i < n; i++) if (Math.abs(s - (fw.len * (i + 0.5)) / n) < 1.1) clear = false; if (clear) g.box(fw, s, 0.1, 0, s + 0.08, H - 0.5, 0.12, SIDES); } }
  } else {
    const tall = fw.len > 4.5;
    opening(g, fw, slot, pier, fw.len - pier, tall ? 0.12 : 1, H - 0.6, H, lo, wall, near, 1);
    for (const k of ['left', 'right'] as const) {
      const w = side(f, s0, d0, s1, d1, k), openSide = bay ? (k === 'left') === flip : k === 'right';
      if (openSide && w.len > 2.2) opening(g, w, slot, 0.45, w.len - 0.45, tall ? 0.12 : 1, H - 0.6, H, lo, wall, near, 4);
      else { wall(); g.rect(w, 0, lo, w.len, H, 0, undefined, 0.8, 0.85); }
    }
    const bw = side(f, s0, d0, s1, d1, 'back'); wall(); g.rect(bw, 0, lo, bw.len, H, 0, undefined, 0.8, 0.85);
    if (p.label) g.sign(fw, pier, H - 0.55, fw.len - pier, H - 0.08, 0.04, { text: p.label, cutout: true, fg: p.frame, face: 'sans', glow: 1.2 });
    if (near) {
      g.surf('metal', p.frame);
      const w = fw.len - pier * 2, n = Math.max(1, Math.round(w / 1.6));
      for (let i = 1; i < n; i++) { const s = pier + (w * i) / n; g.box(fw, s - 0.04, tall ? 0.12 : 1, -0.35, s + 0.04, H - 0.6, -0.28, SIDES); }
      if (!tall) { g.surf('timber', p.accent); g.box(fw, pier - 0.1, 0.94, -0.3, fw.len - pier + 0.1, 1.02, 0.3, F_SHELL | F_BOTTOM); }
      g.surf('louvre', '#6a6c6c'); g.rect(bw, bw.len * 0.3, 1.4, bw.len * 0.7, 2.3, 0.03);
    }
  }
  if (near) { g.surf('granite', '#6e6c68'); g.walls(rectRing(f, s0 - 0.03, d0 - 0.03, s1 + 0.03, d1 + 0.03), ctx.skirtY, b.groundY + 0.12); }
  if (bay) {
    const a = flip ? 0.4 : L - 0.4;
    g.surf('metal', p.frame); post(g, f, a, D - 0.4, lo, H, 0.08, near); post(g, f, a, 0.4, lo, H, 0.08, near);
    if (near) { const c = flip ? bay / 2 + 0.3 : L - bay / 2 - 0.3; bench(g, f, c, D * 0.35, Math.min(2.4, bay - 1.2)); downlight(g, f, c, D / 2, H); }
  } else if (near && over > 0.7) { g.surf('metal', p.frame); post(g, f, 0.3 + pad, D - 0.3 - pad, lo, H, 0.07, true); post(g, f, L - 0.3 - pad, D - 0.3 - pad, lo, H, 0.07, true); }
  if (near) for (let s = s0 + 1; s < s1 - 0.5; s += 2.2) downlight(g, f, s, d1 + over * 0.5, H);
}

/** Far stand-in that keeps the open look. */
export function waterfrontFar(ctx: BuildCtx, part: Part) {
  const { g, b } = ctx, p = part.p, { f, L, D } = layout(part, b.groundY);
  const ev = b.id === EVENT_PLAZA, H = ev ? 3.4 : kioskH(ctx, part), dd = ev ? Math.min(3.1, D) : D;
  g.surf({ mat: 'paint', color: p.wall, glow: 0.25 });
  g.box(f, L * (ev ? 0.4 : 0.15), -1, D - dd + 0.3, L * (ev ? 0.73 : 0.85), H, D - 0.3, 15, 1);
  g.surf('paint', p.trim); g.box(f, 0, H, D - dd, L, H + 0.25, D, F_ALL, 1);
}

export type CanopyKind = 'pergola' | 'link' | 'shell' | null;
export function canopyKind(ctx: BuildCtx, part: Part): CanopyKind {
  const p = part.p;
  if (p.roofline === 'dome' && p.roofH > 1 && part.onGround) return 'shell';
  if (!part.onGround || part.holes.length || !onWaterfront(ctx.b.src) || part.top > 6 || /skybridge|link/i.test(ctx.b.src.name ?? '')) return null;
  return fill(part) > 0.7 && part.obb.hv > 2.5 && part.obb.hu < 30 ? 'pergola' : part.area < 1200 ? 'link' : null;
}

export function waterfrontCanopy(ctx: BuildCtx, part: Part, kind: Exclude<CanopyKind, null>) {
  if (kind === 'shell') return shell(ctx, part);
  if (kind === 'link') return linkway(ctx, part);
  pergola(ctx, part);
}

/** Open slatted pergola on slim paired columns. */
function pergola(ctx: BuildCtx, part: Part) {
  const { g, b } = ctx, p = part.p, near = ctx.lod === 0, o = part.obb;
  const y = b.groundY + Math.max(3.4, part.top), H = y - b.groundY, lo = ctx.skirtY - b.groundY;
  const ring = part.poly;
  // perimeter beam
  g.surf({ mat: 'paint', color: p.trim, glow: 0.12 }); g.walls(ring, y - 0.35, y); g.walls(ring.slice().reverse(), y - 0.35, y);
  const { f, L, D } = layout(part, b.groundY);
  const inside = (s: number, d: number) => { const q = P2(f, s, d); return pointInPoly(q[0], q[1], part.poly); };
  const span = (s: number): [number, number] | null => {
    let a = -1, c = -1;
    for (let d = 0; d <= D; d += 0.25) if (inside(s, d)) { if (a < 0) a = d; c = d; }
    return a < 0 || c - a < 1 ? null : [a, c];
  };
  if (near) {
    g.surf({ mat: 'paint', color: shadeHex(p.roof, 0.95), glow: 0.1 });
    const pitch = Math.max(0.7, L / 44);
    for (let s = pitch / 2; s < L; s += pitch) { const sp = span(s); if (sp) g.box(f, s - 0.17, H - 0.25, sp[0], s + 0.17, H - 0.05, sp[1], 2 | 4 | 8 | 1 | F_TOP | F_BOTTOM, 1); }
  } else {
    // slats average out to a slightly darker deck at range
    g.surf({ mat: 'paint', color: shadeHex(p.roof, 0.82), glow: 0.1 }); g.cap(ring, y - 0.15); g.cap(ring, y - 0.2, [], true);
  }
  const step = num(p, 'posts', 7), n = Math.max(1, Math.round((L - 3) / step));
  const rows = [D * 0.25, D * 0.75];
  if (near) { g.surf({ mat: 'paint', color: p.frame, glow: 0.1 }); for (const d of rows) g.box(f, 1, H - 0.6, d - 0.12, L - 1, H - 0.25, d + 0.12, 15 | F_BOTTOM, 1); }
  for (let i = 0; i <= n; i++) {
    const s = 1.8 + ((L - 3.6) * i) / n;
    for (const d of rows) {
      g.surf({ mat: 'paint', color: p.frame, glow: 0.1 });
      if (near) { const q = at(f, s, 0, d); g.beam([q[0], y - H - 0.5, q[2]], at(f, s, H - 1.6, d), 0.11, 6); for (const k of [-1, 1]) g.beam(at(f, s, H - 1.6, d), at(f, s + k * 1.3, H - 0.5, d), 0.07, 4); }
      else post(g, f, s, d, lo, H - 0.2, 0.12, false);
    }
    if (near && i < n) {
      const c = s + (L - 3.6) / n / 2;
      g.light('#ffe2bc', 1.8); g.box(f, c - 0.6, H - 0.64, rows[0] - 0.06, c + 0.6, H - 0.6, rows[0] + 0.06, 1 | 2 | F_BOTTOM, 1);
      g.box(f, c - 0.6, H - 0.64, rows[1] - 0.06, c + 0.6, H - 0.6, rows[1] + 0.06, 1 | 2 | F_BOTTOM, 1);
      if (i % 2 === 0 && o.hv > 4) bench(g, f, c, D / 2, 2.6);
    }
  }
}

/** Thin covered walkway with a timber soffit and cross ribs. */
function linkway(ctx: BuildCtx, part: Part) {
  const { g, b } = ctx, p = part.p, near = ctx.lod === 0;
  const top = Math.max(part.y1, b.groundY + 3.4), y = top - 0.2;
  const ring = !near && part.poly.length > 24 ? simplify(part.poly, 1) : part.poly;
  slab(g, ring, y, top, p.trim, p.roof, p.mat === 'timber' ? p.accent : '#9a8068', ctx.spec(p, { glowMode: 'soffit', glow: '#b89878' }), 'timber');
  const pts = masts(part, near ? num(p, 'posts', 6) : 12, near ? 40 : 10, y - b.groundY);
  g.surf('metal', p.frame);
  for (const q of pts) g.cyl(q[0], ctx.skirtY, q[1], near ? 0.09 : 0.14, y - ctx.skirtY, near ? 6 : 3, near ? 0.09 : 0.14, false);
  if (!near) return;
  let n = 0;
  for (const e of part.edges) {
    if (e.len < 8) continue;
    const f = frameBetween(e.a, e.b, y);
    for (let s = 2; s < e.len - 1 && n < 60; s += 3) {
      let d = 0.5; while (d < 12) { const q = P2(f, s, -d - 0.5); if (!pointInPoly(q[0], q[1], part.poly)) break; d += 0.5; }
      // each cross rib once, from the edge facing one half of the compass
      if (e.bearing >= 180 || d < 1.5) continue;
      n++;
      g.surf('metal', p.frame); g.box(f, s - 0.05, -0.18, -d, s + 0.05, 0, -0.1, F_LEFT | F_RIGHT | F_BOTTOM, 1);
      if (n % 2) { g.light('#ffd9a8', 2); g.box(f, s + 1.3, -0.04, -d * 0.7, s + 1.45, 0, -d * 0.3, F_BOTTOM, 1); }
    }
  }
}

/** Tensile or lattice shell spanning the outline, anchored at its tips. */
function shell(ctx: BuildCtx, part: Part) {
  const { g, b } = ctx, p = part.p, lod = ctx.lod, o: OBB = part.obb;
  const c: Vec2 = pointInPoly(o.c[0], o.c[1], part.poly) ? o.c : part.poly.reduce<Vec2>((a, q) => [a[0] + q[0] / part.poly.length, a[1] + q[1] / part.poly.length], [0, 0]);
  let ring = part.poly.length > 40 || lod ? simplify(part.poly, lod === 2 ? 9 : lod ? 3 : 1) : part.poly;
  if (ring.length < 3) ring = part.poly;
  const rad = (q: Vec2) => Math.hypot(q[0] - c[0], q[1] - c[1]);
  const R = Math.max(...ring.map(rad)), Rmin = Math.min(...ring.map(rad));
  const crown = b.groundY + part.top + p.roofH * 0.5, eave = b.groundY + Math.max(3, part.top - p.roofH * 0.5);
  const edgeY = (q: Vec2) => { const t = clamp((rad(q) - Rmin) / Math.max(1, R - Rmin), 0, 1); return eave + (1 - t) * 3.5 - t * 2.5; };
  const K = lod === 0 ? 5 : lod === 1 ? 2 : 1;
  const pt = (q: Vec2, k: number): Vec3 => { const t = k / K, e = edgeY(q); return [c[0] + (q[0] - c[0]) * t, crown + (e - crown) * t * t, c[1] + (q[1] - c[1]) * t]; };
  const C: Vec3 = [c[0], crown, c[1]];
  const soff = ctx.spec(p, { glowMode: 'soffit', glow: '#a898b8' });
  for (const down of lod === 2 ? [false] : [false, true]) {
    const keep = g.baseSlot; if (down) g.baseSlot = soff;
    g.surf(down ? { mat: 'fabric', color: shadeHex(p.wall, 0.85), ao: 0.85 } : { mat: 'fabric', color: p.roof, glow: 0.12 });
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], d = ring[(i + 1) % ring.length];
      if (down) g.face3(C, pt(d, 1), pt(a, 1)); else g.face3(C, pt(a, 1), pt(d, 1));
      for (let k = 1; k < K; k++) down ? g.quad(pt(d, k + 1), pt(a, k + 1), pt(a, k), pt(d, k)) : g.quad(pt(a, k + 1), pt(d, k + 1), pt(d, k), pt(a, k));
    }
    g.baseSlot = keep;
  }
  if (lod === 2) return;
  // tips of the star carry the shell
  const tips = ring.filter((q, i) => { const r = rad(q); return r > R * 0.8 && r >= rad(ring[(i + ring.length - 1) % ring.length]) && r >= rad(ring[(i + 1) % ring.length]); });
  g.surf({ mat: 'paint', color: p.trim, glow: 0.12 });
  for (const q of tips) {
    const t = pt(q, K), foot: Vec3 = [q[0] + (c[0] - q[0]) * 0.03, b.groundY - 1, q[1] + (c[1] - q[1]) * 0.03];
    g.beam(foot, t, lod ? 0.6 : 0.45, lod ? 3 : 6);
    if (!lod) for (let k = 0; k < K; k++) { const a = pt(q, k), d = pt(q, k + 1); g.beam([a[0], a[1] - 0.3, a[2]], [d[0], d[1] - 0.3, d[2]], 0.25, 4); }
  }
  if (!lod) {
    g.surf('paint', shadeHex(p.trim, 0.8));
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], d = ring[(i + 1) % ring.length];
      g.beam(pt(a, K), pt(d, K), 0.2, 3);
      if (distToRing(c[0], c[1], part.poly) > 4) for (const k of [2, 4]) { const u = pt(a, k), v = pt(d, k); g.beam([u[0], u[1] - 0.2, u[2]], [v[0], v[1] - 0.2, v[2]], 0.12, 3); }
    }
    g.light('#e8e0ff', 1.6);
    for (const q of tips) { const u = pt(q, 2); g.block(u[0], u[1] - 0.7, u[2], 0.8, 0.15, 0.8, 1, 0, F_ALL); }
  }
}
