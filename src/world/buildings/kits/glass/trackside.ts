// Features of the towers most seen from the race tracks, after published photographs.
import type { FacadeSpec } from '../../core/facade';
import { Rng, clamp, offsetEdges, orient, pointInPoly, safeInset } from '../../core/geom';
import { groundRing, isSetBack, openingsOn, wallWithHoles } from '../../core/shapes';
import { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween, frameOf, subFrame } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Edge, Hex, Part, Vec2 } from '../../core/types';
import { GREEN, SHELL, SLAB, V, fwalls, innerPoint, scaleRing, shrub } from './common';
import type { T } from './common';
import { curtain, gridOf, gridsOf, level, upright } from './depth';
import { hash2, variant } from './finish';
import { bed, cluster } from './planting';
import { nearestRoute } from './tier';
import { boxPr, post, rail } from './relief';
import type { RFace } from './relief';

export type Trackside = 'pixels' | 'ribbons' | 'diagrid' | 'strata' | 'stoneframe' | 'gateway' | 'ledges' | 'banded';
export const featureOf = (t: T) => t.ch?.feature ?? t.form.feature;

const POST = F_ALL & ~F_TOP & ~F_BOTTOM;
const ALU = { mat: 'paint', rough: 0 } as const;
const off = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
const ring = (poly: Vec2[], y: number) => poly.map((q, i) => frameBetween(q, poly[(i + 1) % poly.length], y)).filter((f) => f.len > 0.5);
const P2 = (f: Frame, s: number, d: number): Vec2 => [f.x + f.tx * s + f.nx * d, f.z + f.tz * s + f.nz * d];
const along = (f: Frame, q: Vec2) => (q[0] - f.x) * f.tx + (q[1] - f.z) * f.tz;
const out = (f: Frame, q: Vec2) => (q[0] - f.x) * f.nx + (q[1] - f.z) * f.nz;
/** Frame height of the first floor line at or above `h`. */
const snapUp = (t: T, f: Frame, h: number) => t.v0 + Math.ceil((f.y + h - t.v0) / t.floor - 1e-3) * t.floor - f.y;

const clearGlass = (o: Partial<FacadeSpec> = {}): Partial<FacadeSpec> => ({
  pattern: 'mullion', mat: 'metal', bay: 3, split: [2, 1], group: 1, win: [0.98, 0.9], sill: 0.05, recess: 0.05, frame: '#5a6066', wall: '#3a4046', glass: '#5a6a74',
  reflect: 0.8, glassSpandrel: false, frit: 0, strips: 0, structure: 0, capDepth: 0.05, glowMode: 'none', lit: 1.1, emit: 1, warm: 0.6, blinds: 0, rooms: 'lobby', ...o,
});

/** A member of rectangular section between two points in a wall frame, its width measured along the wall. */
function limb(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, w0: number, w1: number, d0: number, d1: number, sides = true) {
  const a = at(f, s0 - w0, h0, d1), b = at(f, s0 + w0, h0, d1), c = at(f, s1 + w1, h1, d1), e = at(f, s1 - w1, h1, d1);
  g.quad(a, b, c, e);
  if (!sides) return;
  const A = at(f, s0 - w0, h0, d0), B = at(f, s0 + w0, h0, d0), C = at(f, s1 + w1, h1, d0), E = at(f, s1 - w1, h1, d0);
  g.quad(b, B, C, c, [0.9, 0.75, 0.75, 0.9]); g.quad(A, a, e, E, [0.75, 0.9, 0.9, 0.75]); g.quad(B, A, E, C, [0.7, 0.7, 0.7, 0.7]);
}

/** A run of band through [s, h] points, `th` thick, standing `d` off the wall. */
function ribbon(g: Sink, f: Frame, pts: Vec2[], th: number, d: number, solid: boolean) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [s0, h0] = pts[i], [s1, h1] = pts[i + 1]; if (s1 - s0 < 0.05) continue;
    const a = at(f, s0, h0, d), b = at(f, s1, h1, d), c = at(f, s1, h1 + th, d), e = at(f, s0, h0 + th, d);
    g.quad(a, b, c, e);
    if (!solid) continue;
    g.quad(at(f, s0, h0, 0), at(f, s1, h1, 0), b, a, [0.6, 0.6, 0.85, 0.85]);
    g.quad(e, c, at(f, s1, h1 + th, 0), at(f, s0, h0 + th, 0));
  }
}

/** Facade quad with its own leaning normal. */
function lean(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, u: number, v: number, tx: number, ty: number, k = 1) {
  const l = Math.hypot(1, tx, ty), nx = (f.nx + f.tx * tx) / l, ny = ty / l, nz = (f.nz + f.tz * tx) / l;
  const q = (s: number, h: number) => g.vtx(f.x + f.tx * s + f.nx * d, f.y + h, f.z + f.tz * s + f.nz * d, nx, ny, nz, u + s * k, v + h, 1);
  const i = q(s0, h0); q(s1, h0); q(s1, h1); q(s0, h1);
  g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
}

function tree(t: T, x: number, y: number, z: number, r: number, h: number) {
  if (t.lod) { t.g.surf('foliage', GREEN[1], 0.9); t.g.blob(x, y + h, z, r, r * 0.8, r, 4, 0.2, x); return; }
  shrub(t, x, y, z, r, clamp(h / r, 1.55, 2.6));
}

// ---------------------------------------------------------------- hooks

/** Parts built wholly here. */
export function ownPart(t: T): boolean {
  const k = featureOf(t), { part, ctx } = t;
  if (k === 'diagrid' && part.onGround && ctx.plan.height >= part.top - 0.1 && ctx.plan.recess > 1) { diagridBase(t); return true; }
  if ((k === 'diagrid' || k === 'strata') && !part.onGround && part.top - part.base < 10 && part.area < 400) {
    // the core crossing an open garden floor
    const g = t.g;
    if (k === 'strata') g.surf({ mat: 'paint', color: '#9a9ea2', glow: 0.2 });
    else g.surf({ mat: 'concrete', scan: 'concrete-board', color: '#9a968e', glow: 0.2 });
    g.walls(part.poly, part.y0, part.y1, 0, 0.9, 0.7);
    if (!t.lod) {
      g.facade(t.spec(clearGlass({ rooms: 'cafe', warm: 0.7 })));
      for (const e of part.edges) if (e.len > 8) g.rect(frameOf(e, part.y0), 1.5, 0, e.len - 1.5, 3.6, 0.05, [e.s0, 0]);
    }
    return true;
  }
  return false;
}

/** Height at which the glazing of a raised part begins, above an open floor. */
export function liftOf(t: T): number {
  return featureOf(t) === 'ribbons' && t.hero && t.part.base > 40 && t.part.top - t.part.base > 80 ? t.floor * 3 : 0;
}

/** Whether this feature replaces the generic relief on the part. */
export function ownsSkin(t: T): boolean {
  const k = featureOf(t);
  return k === 'pixels' || k === 'ribbons' || k === 'diagrid' || k === 'strata' || k === 'stoneframe' || k === 'ledges' || k === 'banded';
}

export function trackSkin(t: T, fr: RFace[], y0: number, y1: number) {
  switch (featureOf(t)) {
    case 'pixels': return pixels(t, fr, y0, y1);
    case 'ribbons': return ribbons(t, fr, y0, y1);
    case 'diagrid': return dashes(t, fr, y0, y1);
    case 'strata': return strataSkin(t, fr, y0, y1);
    case 'stoneframe': return stoneframe(t, fr, y0, y1);
    case 'gateway': return gateway(t, fr, y0, y1);
    case 'ledges': return ledges(t, fr, y0, y1);
    case 'banded': return banded(t, fr, y0, y1);
  }
}

/** Open floor between `y` and the underside of the part. */
export function trackGap(t: T, y: number, top: number, below?: Part): boolean {
  const k = featureOf(t);
  if (k === 'pixels') colonnade(t, y, top, { col: '#c4c6c6', pitch: 10, w: 1.6, inset: 2.5, soffit: '#d09a58', glow: 1.8, core: true, slope: true });
  else if (k === 'strata') colonnade(t, y, top, { col: '#c4c6c8', pitch: 9, w: 0.8, inset: 1.5, soffit: '#a4a8ac', glow: 0.8, round: true, below });
  else if (k === 'ribbons') colonnade(t, y, top, { col: '#9a9ea2', pitch: 11, w: 1.5, inset: 1.6, soffit: '#8a8e92', glow: 0.15, core: true });
  else if (k === 'diagrid') diagrid(t, top);
  else return false;
  return true;
}

export function trackCrown(t: T, poly: Vec2[], y: number, rh: number): boolean {
  const k = featureOf(t);
  if (k === 'pixels' && rh > 5) { pixelCrown(t, poly, y, rh); return true; }
  if (k === 'gateway' && rh > 5 && t.hero) { gatewayCrown(t, poly, y, rh); return true; }
  return false;
}

/** Roof decks under an open floor. */
export function trackDeck(t: T, y: number): boolean {
  const k = featureOf(t), { g, part } = t;
  if (part.top > t.ctx.b.h * 0.8 || !(k === 'pixels' || k === 'strata' || k === 'ribbons')) return false;
  g.surf('paving', '#8e8a84'); g.cap(part.poly, y, part.holes);
  if (k === 'strata') {
    // dense planting on the podium roof
    const r = new Rng(t.seed + 61), o = part.obb, step = t.lod ? 12 : 8;
    g.surf('grass', '#4a6230'); g.cap(safeInset(part.poly, 1), y + 0.3);
    for (let a = -o.hu + 3; a < o.hu - 2; a += step) for (let b = -o.hv + 3; b < o.hv - 2; b += step) {
      const u = a + r.range(-1.5, 1.5), v = b + r.range(-1.5, 1.5), x = o.c[0] + o.u[0] * u + o.v[0] * v, z = o.c[1] + o.u[1] * u + o.v[1] * v;
      if (!pointInPoly(x, z, part.poly) || t.ctx.b.parts.some((q) => q !== part && q.base < part.top + 1 && q.top > part.top && pointInPoly(x, z, q.poly))) continue;
      tree(t, x, y + 0.3, z, r.range(1.8, 2.5), r.range(3.2, 4.4));
    }
  }
  return true;
}

// ---------------------------------------------------------------- shared colonnade

interface Colonnade { col: Hex; pitch: number; w: number; inset: number; soffit: Hex; glow: number; round?: boolean; core?: boolean; slope?: boolean; below?: Part }

function colonnade(t: T, y: number, top: number, o: Colonnade) {
  const { g, lod, part } = t, H = top - y, poly = part.poly, c = innerPoint(part), r = new Rng(t.seed + 311 + part.index);
  const core = o.core ? scaleRing(poly, c, o.slope ? 0.62 : 0.55) : null;
  g.surf({ mat: o.slope ? 'timber' : 'paint', color: o.soffit, glow: o.glow, ao: 0.8 });
  if (o.slope && core) {
    // ceiling panels falling toward the core
    const mid = safeInset(poly, 4), drop = H * 0.4;
    g.cap(poly, top, [orient(mid, true)], true);
    for (let i = 0; i < poly.length; i++) { const j = (i + 1) % poly.length; g.quad(V(core[i], top - drop), V(core[j], top - drop), V(mid[j], top), V(mid[i], top)); }
  } else g.cap(poly, top, part.holes, true);
  if (core) {
    g.surf({ mat: 'concrete', color: o.slope ? '#b08a60' : '#6e6e6c', glow: o.slope ? 0.5 : 0.05, ao: 0.8 }); g.walls(core, y, top);
    if (!lod) { g.facade(t.spec(clearGlass({ warm: 0.8, lit: 1.2 }))); g.walls(safeInset(core, -0.05), y, y + Math.min(4, H * 0.5), 3, 0.8, 0.8); }
  }
  g.surf({ mat: 'paint', color: o.col, glow: 0.08 });
  const faces = ring(poly, y).filter((f) => f.len > 6);
  for (const f of faces) {
    const n = Math.max(1, Math.round(f.len / o.pitch));
    for (let i = 0; i < n; i++) {
      const s = Math.max(o.inset, (i * f.len) / n), q = P2(f, s, -o.inset);
      if (o.below && !pointInPoly(q[0], q[1], o.below.poly)) continue;
      if (o.round) g.cyl(q[0], y, q[1], o.w / 2, H, lod ? 6 : 16, o.w / 2, false);
      else g.box(f, s - o.w / 2, 0, -o.inset - o.w / 2, s + o.w / 2, H, -o.inset + o.w / 2, lod ? SHELL : POST, 1);
    }
  }
  for (const f of faces) {
    if (f.len < 12) continue;
    const d = -o.inset - 1.6;
    if (lod) { g.surf('foliage', GREEN[1], 0.9); g.rect(f, 2, 0, f.len - 2, 1.8, -0.6); continue; }
    g.surf('paint', '#6a6c6e'); g.box(f, 0.2, 1.05, -0.2, f.len - 0.2, 1.12, -0.12, SLAB);
    bed(g, f, 2, f.len - 2, 0, d, r, 1.1, 4);
    for (let s = 6; s < f.len - 5; s += 13) { const q = P2(f, s + r.range(-2, 2), d - 1.5); tree(t, q[0], y, q[1], Math.min(2, H * 0.25), Math.min(3.6, H * 0.45)); }
  }
}

// ---------------------------------------------------------------- CapitaSky

const FRAME = '#6e7276';
/** Lower zone of the tower, below the first office floors. */
const pixelFoot = (t: T) => (t.part.base < 20 ? t.ctx.b.groundY + 7.2 + t.floor * 4 : -1e9);

function pixels(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, fl = t.floor, H = y1 - y0, foot = clamp(pixelFoot(t) - y0, 0, H), r = new Rng(t.seed + 501 + t.part.index);
  const bright = variant(g, t.p, t.main, { f0: 1.75, blinds: 0, wall: 1, emit: 1, hue: [0.94, 1, 1.08] }), dim = variant(g, t.p, t.main, { f0: 0.6, blinds: 0, wall: 1, emit: 1 });
  const area = fr.reduce((s, q) => s + q.e.len * H, 0), share = clamp((lod ? 350 : t.high ? 5000 : 2600) / Math.max(1, area / (fl * 3)), 0.1, 0.7);
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len; if (L < 8) continue;
    // panes follow the grid of the glazing beneath
    const nb = Math.max(1, Math.round(L / fc.bay)), n = lod ? Math.max(1, Math.round(nb / 2)) : nb, w = L / n, sc = fc.fits ? (nb * fc.bay) / L : 1, u = fc.fits ? Math.ceil(fc.off / fc.bay) * fc.bay : fc.off, v = y0 - t.v0;
    const start = snapUp(t, f, Math.max(foot, fc.lo - y0));
    for (let h = start, j = 0; h + fl <= H + 0.1; h += fl, j++) {
      const up = (y0 + h - t.ctx.b.groundY) / t.ctx.b.h;
      for (let i = 0; i < n; i++) {
        const s = i * w, k = hash2(i + fc.e.i * 97, j, t.seed + t.part.index);
        if (k < share) {
          // panes tilted off the wall plane catch a different part of the sky
          const hi = hash2(i, j, 77 + fc.e.i), half = w / 2, s0 = s + (hi < 0.5 ? half : 0), lit = (hi * 4) % 1 < 0.6;
          g.facade(lit ? bright : dim);
          lean(g, f, s0, h, s0 + half, h + fl, lod ? 0.12 : 0.04, u, v, (hash2(j, i, 5) - 0.5) * 0.2, lit ? 0.2 : -0.12, sc);
        }
        // scattered uplights on the window frames, thicker toward the top
        if (r.next() < (0.12 + 0.3 * up * up) * (lod ? 1.8 : 1)) {
          g.light('#f2f4ff', 6);
          const th = lod ? 0.8 : 0.45, a = s + (r.chance(0.5) ? 0 : w * 0.25), b = Math.min(L, a + w * r.range(0.7, 1.4));
          g.rect(f, a, h + 0.1, b, h + 0.1 + th, lod ? 0.3 : 0.5);
          if (!lod && r.chance(0.4)) g.rect(f, a, h + 0.1, a + th, h + fl * r.range(0.4, 0.9), 0.5);
        }
      }
    }
    if (foot > 4) {
      // darker lower zone with tall fins and upright light lines
      g.facade(t.spec(clearGlass({ glass: '#2e3640', wall: '#24282c', frame: '#4a4e52', lit: 0.7, emit: 0.7, warm: 0.7, rooms: 'restaurant' })));
      g.rect(f, 0, 0, L, foot, 0.05, [u, v]);
      g.surf('paint', '#7a7e82');
      for (let s = 2; s < L - 1; s += 6) if (lod) g.rect(f, s - 0.35, 0, s + 0.35, foot, 0.6); else post(g, f, 0, foot, boxPr(s - 0.35, s + 0.35, 0.9));
      g.box(f, 0, foot - 0.8, 0, L, foot + 0.4, 1.05, lod ? F_FRONT : SLAB);
      g.light('#f4f0e8', 2.5);
      for (let s = 3; s < L - 2; s += lod ? 6 : 3) if (r.chance(0.55)) { const a = r.range(1, 4); g.rect(f, s + 0.8, a, s + (lod ? 1.2 : 0.95), Math.min(foot - 1, a + r.range(7, 12)), 0.3); }
    }
  }
  if (lod) return;
  // a grid of mullions and slab edges, with groups of deeper fins over the lower offices
  const G = fr.filter((q) => q.e.len >= 8).map((q) => gridOf(t, q, y1, q.slot, { lo: foot > 4 ? foot + 0.4 : 0 }));
  curtain(t, G, {
    allow: 5000,
    up: [{ col: FRAME, d: 0.35, w: 0.06, every: 2 }],
    across: [{ col: '#62686e', d: 0.25, th: 0.06, rough: 0.25 }],
    fineUp: [{ col: FRAME, surf: ALU, d: 0.25, w: 0.045 }],
  });
  if (foot > 4) for (const q of G) {
    const a = q.lo, b = Math.min(q.hi, a + fl * 8);
    for (let s = 2; s < q.len - 1; s += 6) upright(t.g, q.f, s, a, b - (Math.round(s / 6) % 3) * fl, 0.14, 0.75, { col: '#8a8e92' }, 0.03);
  }
}

/** Open grid carrying the facade pattern on above the roof garden. */
function pixelCrown(t: T, poly: Vec2[], y: number, rh: number) {
  const { g, lod } = t, c = innerPoint(t.part, poly), r = new Rng(t.seed + 77);
  g.surf('paving', '#8e8a84'); g.cap(poly, y);
  const inner = scaleRing(poly, c, 0.6);
  g.surf('louvre', '#6a6e72'); g.prism(inner, y, y + rh * 0.45);
  for (const f of ring(poly, y)) {
    const n = Math.max(1, Math.round(f.len / (lod > 1 ? 12 : lod ? 4.5 : 1.5))), w = lod ? 0.3 : 0.12;
    g.surf('paint', FRAME);
    for (let i = 0; i < n; i++) { const s = (i * f.len) / n; g.box(f, s, 0, -0.4, s + w * 2, rh, 0, lod ? F_FRONT | F_BACK : SHELL | F_BACK, 1); }
    for (let h = t.floor; h < rh + 0.5; h += t.floor) { const a = Math.min(h, rh); g.box(f, 0, a - w * 2.4, -0.4, f.len, a, 0, lod ? F_FRONT | F_BACK : SLAB | F_BACK, 1); }
    if (lod > 1) continue;
    g.light('#f2f4ff', 2);
    for (let i = 0; i < f.len / (lod ? 5 : 3); i++) { const s = r.range(0, f.len - 3), h = Math.floor(r.range(0, rh / t.floor)) * t.floor + 0.5; g.rect(f, s, h, s + r.range(1.5, 3), h + (lod ? 0.5 : 0.25), 0.1); }
  }
}

// ---------------------------------------------------------------- SBF Center

const SILVER = '#b4b8bc';

function ribbons(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, fl = t.floor, H = y1 - y0, r = new Rng(t.seed + 601 + t.part.index);
  const every = t.part.top < 70 ? 3 : 4, th = lod ? 1.2 : 0.9, d = lod ? 0.6 : 0.8;
  const levels: number[] = [];
  for (let h = snapUp(t, fr[0]?.f ?? frameOf(t.part.edges[0], y0), 0) + (t.hero ? 0 : fl); h < H - fl; h += fl * every) levels.push(h);
  if (levels.length && H - levels[levels.length - 1] > fl * 1.5) levels.push(H - th);
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len, lo = fc.lo - y0; if (L < 6) continue;
    levels.forEach((h, i) => {
      if (h < lo - 0.1) return;
      let pts: Vec2[] = [[0, h], [L, h]];
      const room = i > 0 && i < levels.length - 1 && L > 30;
      if (room && r.chance(0.75)) {
        // the band climbs one or two floors and runs on
        const rise = fl * (r.chance(0.6) ? 1 : 2) * (r.chance(0.5) ? 1 : -1), run = Math.abs(rise) * 1.1, a = r.range(0.15, 0.6) * L;
        if (Math.min(h, h + rise) > lo + 1 && Math.max(h, h + rise) < H - fl) pts = r.chance(0.5) ? [[0, h], [a, h], [a + run, h + rise], [L, h + rise]] : [[0, h + rise], [a, h + rise], [a + run, h], [L, h]];
      }
      g.surf({ mat: 'paint', color: SILVER, glow: lod ? 0.15 : 0.06 }); ribbon(g, f, pts, th, d, !lod);
      if (!lod) { g.light('#eef2ff', 0.9); ribbon(g, f, pts.map(([s, q]) => [s, q - 0.15] as Vec2), 0.15, d + 0.02, false); }
    });
    if (lod) continue;
    g.surf('paint', '#7c8288');
    for (let h = snapUp(t, f, lo) + fl; h < H - 1; h += fl) { rail(g, f, 0, L, boxPr(h - 0.12, h + 0.12, 0.5), 0.5); for (const o of [1.4, 2.8]) rail(g, f, 0, L, [[h + o, 0], [h + o, 0.32], [h + o + 0.1, 0.32], [h + o + 0.1, 0]], 0.5); }
  }
  if (!lod) curtain(t, gridsOf(t, fr, y1, undefined, 6), { allow: 2500, up: [{ col: '#6c7278', d: 0.2, w: 0.05, every: 2 }], fineUp: [{ col: '#6c7278', surf: ALU, d: 0.16, w: 0.04 }] });
}

// ---------------------------------------------------------------- Afro Asia i-Mark

const WHITE = '#b0b4b8';
/** Feet of the diamond truss along one edge. */
function truss(L: number) { const n = Math.max(1, Math.round(L / 9)); return { n, w: L / n }; }
const exposed = (e: Edge) => !e.hole && e.ctx.abut < 2 && e.len >= 12;
export const trussEdge = exposed;
/** Colliders for the truss feet. */
export function trussPosts(part: Part) {
  const out: { ring: Vec2[]; top: number }[] = [];
  for (const e of part.edges) if (exposed(e)) {
    const f = frameOf(e, 0), { n, w } = truss(e.len);
    for (let i = 0; i < n; i++) { const s = (i + 0.5) * w; out.push({ ring: orient([P2(f, s - 0.9, -1.8), P2(f, s + 0.9, -1.8), P2(f, s + 0.9, -0.8), P2(f, s - 0.9, -0.8)]), top: 6 }); }
  }
  return out;
}

/** The raised tower over a diagrid base. */
const over = (t: T) => t.ctx.b.parts.filter((q) => q.base > t.part.top && q.area > 600).sort((a, b) => a.base - b.base)[0];

function diagrid(t: T, top: number) {
  const { g, lod, part, ctx } = t, gy = ctx.b.groundY, H = top - gy, base = ctx.b.parts.find((q) => q.onGround && q.area > 600);
  if (!base) return;
  const mid = H * 0.5;
  for (const e of base.edges) {
    if (!exposed(e)) continue;
    const f = subFrame(frameOf(e, gy), 0, 0, -0.8), { n, w } = truss(e.len), hw = 0.55;
    // the head of each member meets the edge of the tower above
    const twin = part.edges.filter((q) => off(q.bearing, e.bearing) < 20 && q.len > 10).sort((a, b) => b.len - a.len)[0];
    const reach = twin ? clamp(out(f, twin.a), 0, 4.8) : 0;
    g.surf({ mat: 'paint', color: WHITE, glow: 0.02 });
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * w;
      for (const k of [-1, 1]) {
        const m = clamp(s + (k * w) / 2, hw, e.len - hw);
        limb(g, f, s + k * 0.3, -0.5, m, mid, hw, hw * 0.9, -1, 0, !lod);
        if (reach > 0.5 && !lod) {
          // upper members lean out to the overhang
          const P = (x: number, h: number, d: number) => at(f, x, h, d), x1 = s + k * 0.3, a = hw * 0.9;
          g.quad(P(m - a, mid, 0), P(m + a, mid, 0), P(x1 + hw, H, reach), P(x1 - hw, H, reach));
          g.quad(P(m + a, mid, 0), P(m + a, mid, -1), P(x1 + hw, H, reach - 1), P(x1 + hw, H, reach), [0.9, 0.75, 0.75, 0.9]);
          g.quad(P(m - a, mid, -1), P(m - a, mid, 0), P(x1 - hw, H, reach), P(x1 - hw, H, reach - 1), [0.75, 0.9, 0.9, 0.75]);
          g.quad(P(m + a, mid, -1), P(m - a, mid, -1), P(x1 - hw, H, reach - 1), P(x1 + hw, H, reach - 1), [0.7, 0.7, 0.7, 0.7]);
        } else limb(g, f, m, mid, s + k * 0.3, H, hw * 0.9, hw, -1, 0, !lod);
      }
    }
    // uplights in the crotches of the truss
    g.light('#fff0d8', 2);
    for (let i = 1; i < n; i++) { const m = i * w; g.face3(at(f, m, mid + 0.8, 0.06), at(f, m + 0.2, mid + 1.8, 0.06 + reach * 0.12), at(f, m - 0.2, mid + 1.8, 0.06 + reach * 0.12)); }
    if (!lod) {
      g.surf('paint', '#8e9294');
      for (let i = 0; i < n; i++) for (const k of [-1, 1]) for (let u = 0.15; u < 1; u += 0.2) {
        const s = (i + 0.5) * w, m = clamp(s + (k * w) / 2, hw, e.len - hw), x = s + k * 0.3 + (m - s - k * 0.3) * u, h = -0.5 + (mid + 0.5) * u;
        g.rect(f, x - hw, h, x + hw, h + 0.05, 0.02);
      }
      // planting in the open garden floor
      const r = new Rng(t.seed + e.i);
      bed(g, f, 3, e.len - 3, base.top + 0.2, -ctx.plan.recess - 1, r, 1.1, 4);
      for (let s = 8; s < e.len - 6; s += 12) { const q = P2(f, s, -ctx.plan.recess - 3.5); tree(t, q[0], base.y1, q[1], 1.6, 3); }
    }
  }
  // mosaic soffit
  g.surf({ mat: 'paint', color: '#8a867e', glow: 0.04, ao: 0.8 }); g.cap(part.poly, top, part.holes, true);
  if (lod) return;
  const o = part.obb, r = new Rng(t.seed + 9), c = t.high ? 0.8 : 1.1, tones = ['#b0aca4', '#8a867e', '#a89c88', '#7a7874'];
  for (let a = -o.hu; a < o.hu; a += c) for (let b = -o.hv; b < o.hv; b += c) {
    if (r.chance(0.55)) continue;
    const x = o.c[0] + o.u[0] * a + o.v[0] * b, z = o.c[1] + o.u[1] * a + o.v[1] * b;
    if (!pointInPoly(x, z, part.poly) || !pointInPoly(x + 1.5, z + 1.5, part.poly) || !pointInPoly(x - 1.5, z - 1.5, part.poly)) continue;
    const lamp = r.chance(0.03), z1 = lamp ? 0.25 : c * 0.95;
    if (lamp) g.light('#ffe8c8', 3); else g.surf({ mat: 'paint', color: tones[r.int(0, 3)], glow: 0.04, ao: 0.8 });
    g.block(x, top - 0.04, z, z1, 0.02, z1, o.u[0], o.u[1], F_BOTTOM);
  }
}

/** Triple-height lobby behind a glass box that leans outward as it rises. */
function diagridBase(t: T) {
  const { g, lod, part, ctx } = t, gy = ctx.b.groundY, H = part.top, R = ctx.plan.recess, inner = groundRing(ctx, part), n = part.poly.length;
  const split = Math.min(8.5, H * 0.6), flare = Math.max(0, R - 1.8);
  const outer = offsetEdges(part.poly, part.edges.map((e) => (isSetBack(ctx, e) ? R - flare : 0)));
  const box = t.spec(clearGlass({ glass: '#4e5c66', frame: '#8a9094', wall: '#3e464c', win: [0.98, 0.94], floor: 3, reflect: 1.1, warm: 0.5, rooms: 'cafe' }));
  const hall = t.spec(clearGlass({ glass: '#6a6c68', floor: split + 0.5, win: [0.98, 0.98], warm: 0.1, lit: 1.3, emit: 1.2, reflect: 0.6 }));
  g.surf('paving', '#9a968e'); g.cap(part.poly, gy + 0.06); g.cap(outer, gy + H);
  for (const e of part.edges) {
    const a = inner[e.i], b = inner[(e.i + 1) % n], A = outer[e.i], B = outer[(e.i + 1) % n];
    if (e.ctx.abut >= H) { g.surf('concrete', '#8a8884'); g.quad(V(a, ctx.skirtY), V(b, ctx.skirtY), V(b, gy + H), V(a, gy + H)); continue; }
    const f = frameOf(e, gy), d = isSetBack(ctx, e) ? -R : 0, s0 = along(f, a), s1 = along(f, b);
    const holes = lod ? [] : openingsOn(ctx, part, e, gy);
    g.facade(hall);
    wallWithHoles(ctx, f, Math.min(s0, holes[0]?.s0 ?? s0), ctx.skirtY - gy, Math.max(s1, holes[holes.length - 1]?.s1 ?? s1), split, holes, d, (x0, h0, x1, h1) => { g.facade(hall); g.rect(f, x0, h0, x1, h1, d, [e.s0, 0.2]); });
    g.facade(box);
    const l = Math.hypot(B[0] - A[0], B[1] - A[1]);
    g.quad(V(a, gy + split), V(b, gy + split), V(B, gy + H), V(A, gy + H), undefined, [e.s0, 0, e.s0 + l, 0, e.s0 + l, H - split, e.s0, H - split]);
    if (lod) continue;
    g.surf('paint', '#5a5e62');
    const k = Math.max(1, Math.round((s1 - s0) / 3));
    for (let i = 0; i <= k; i++) {
      const u = i / k, p: Vec2 = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], q: Vec2 = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u];
      g.beam(V(p, gy + split), V(q, gy + H), 0.07, 3);
      const s = along(f, p); if (!holes.some((o) => s > o.s0 - 0.1 && s < o.s1 + 0.1)) g.box(f, s - 0.05, 0, d, s + 0.05, split, d + 0.2, SHELL);
    }
    g.box(f, s0, split - 0.25, d - 0.2, s1, split + 0.1, d + 0.25, SLAB);
  }
  if (!over(t)) { g.surf('membrane', t.p.roof); g.cap(part.poly, gy + H + 0.05); }
}

/** Alternating dark upright strips over the curtain wall. */
function dashes(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, fl = t.floor, H = y1 - y0;
  g.surf('paint', '#34465e');
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len; if (L < 10) continue;
    const n = Math.round(L / (lod ? 6 : 1.5)), w = L / n;
    for (let i = 0; i < n; i++) for (let h = (i % 3) * fl * 0.7; h < H - 1; h += fl * (lod ? 4 : 2.1)) {
      const s = (i + 0.5) * w, h1 = Math.min(H, h + fl * (lod ? 2.6 : 1.1));
      if (lod) g.rect(f, s - 0.2, h, s + 0.2, h1, 0.2); else post(g, f, h, h1, boxPr(s - 0.08, s + 0.08, 0.4), 0.5);
    }
  }
  if (!lod) curtain(t, gridsOf(t, fr, y1, undefined, 10), { fineAcross: [{ col: '#4a5868', surf: ALU, d: 0.15, th: 0.05 }] });
}

// ---------------------------------------------------------------- One Upper Pickering

function strataSkin(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t;
  g.surf('paint', '#3a4654');
  for (const fc of fr) {
    if (fc.e.len < 6) continue;
    g.box(fc.f, 0, 0, -0.2, fc.e.len, 0.5, 0.15, lod ? F_FRONT : SLAB);
  }
  if (!lod) curtain(t, gridsOf(t, fr, y1, undefined, 6), {
    allow: 2500,
    across: [{ col: '#3a4654', d: 0.35, th: 0.1 }],
    up: [{ col: '#3a4654', d: 0.3, w: 0.06, every: 4 }],
    fineUp: [{ col: '#3a4654', surf: ALU, d: 0.18, w: 0.04 }],
  });
}

const STRATA: Hex[] = ['#98a6be', '#a4b2ca', '#8a98b0', '#9eacc4', '#808ea6', '#acbad4'];
const IVY: Hex[] = ['#243e26', '#32522e', '#3e6234', '#4a6e3a', '#587a42'];

/**
 * A continuous strip along a curved edge: `P(i, k)` gives [s, h, d] and `N(i, k)` the normal in [s, h, d].
 * Smooth normals keep the strata reading as curves.
 */
function strip(g: Sink, f: Frame, n: number, P: (i: number, k: number) => [number, number, number], N: (i: number, k: number) => [number, number, number], ao: [number, number]) {
  const base = g.vertexCount;
  for (let i = 0; i <= n; i++) for (let k = 0; k < 2; k++) {
    const [s, h, d] = P(i, k), [ns, ny, nd] = N(i, k), l = Math.hypot(ns, ny, nd) || 1, q = at(f, s, h, d);
    g.vtx(q[0], q[1], q[2], (f.tx * ns + f.nx * nd) / l, ny / l, (f.tz * ns + f.nz * nd) / l, s, h + d, ao[k]);
  }
  for (let i = 0; i < n; i++) { const a = base + i * 2; g.tri(a, a + 2, a + 3); g.tri(a, a + 3, a + 1); }
}

/** Many fine concrete strata that swell and recede like contour lines, under overflowing planting. */
function strata(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, H = y1 - y0, r = new Rng(t.seed + 701), tiers = Math.max(2, Math.round(H / 4.2)), th = H / tiers;
  const per = fr.reduce((a, q) => a + q.e.len, 0), layers = lod ? 1 : t.high ? 12 : 9;
  const seg = lod ? 10 : Math.max(t.high ? 1.5 : 2, (per * tiers * (layers * 4 + 4)) / (t.high ? 22000 : 11000));
  const seen = (fc: RFace) => { const e = fc.e, x = (e.a[0] + e.b[0]) / 2, z = (e.a[1] + e.b[1]) / 2, q = nearestRoute(x, z, 200); return q.d < 200 && ((q.x - x) * e.n[0] + (q.z - z) * e.n[1]) / (q.d || 1) > -0.1; };
  const weight = fr.reduce((a, q) => a + q.e.len * (seen(q) ? 18 : 3), 0) * tiers;
  const leafStep = Math.max(t.high ? 0.55 : 0.7, weight / (t.high ? 26000 : 13000));
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len, lo = fc.lo - y0; if (L < 1 || H - lo < 2) continue;
    const n = Math.max(1, Math.round(L / seg)), w = L / n, near = seen(fc);
    g.surf({ mat: 'paint', color: '#c4c6c8', glow: 0.12 });
    const nc = Math.round(L / 9);
    for (let i = 0; i < nc; i++) { const q = P2(f, ((i + 0.5) * L) / nc, 0.5); g.cyl(q[0], y0 + lo, q[1], 0.4, H - lo, lod ? 5 : t.high ? 20 : 14, 0.4, false); }
    for (let j = 0; j < tiers; j++) {
      const h0 = j * th - (j ? 0 : 0.6), h1 = j * th + th * 0.55; if (h1 < lo + 1) continue;
      const ph = j * 1.9 + fc.e.s0 * 0.1;
      const D = (s: number) => { const u = fc.e.s0 + s; return 0.9 + 1.3 * (0.5 + 0.5 * Math.sin(u * 0.2 + ph)) + 0.3 * Math.sin(u * 0.47 + ph * 2); };
      const T1 = (s: number) => h1 + 0.45 * Math.sin((fc.e.s0 + s) * 0.13 + ph * 1.3);
      const Y = (s: number, k: number) => h0 + ((T1(s) - h0) * k) / layers;
      // each course steps out a little further than the one below
      const O = (k: number) => (lod ? 0 : k * 0.04 + (k % 2) * 0.08);
      const slope = (s: number) => -(D(s + 0.5) - D(s - 0.5));
      for (let k = 0; k < layers; k++) {
        g.surf({ mat: 'paint', color: STRATA[(k + j * 2) % STRATA.length], ao: 1 });
        const o = O(k);
        strip(g, f, n, (i, e) => [i * w, Y(i * w, k + e), D(i * w) + o], (i) => [slope(i * w), 0, 1], lod ? [0.75, 1] : [0.55, 1]);
        // the shadowed lip under each course
        if (!lod) { const o0 = k ? Math.min(o, O(k - 1)) : o; if (o > o0) strip(g, f, n, (i, e) => [i * w, Y(i * w, k), D(i * w) + (e ? o : o0)], () => [0, -1, 0.2], [0.5, 0.6]); }
      }
      const o = O(layers - 1);
      g.surf({ mat: 'paint', color: '#9eacc2', glow: 0.4, ao: 0.8 });
      strip(g, f, n, (i, e) => [i * w, h0, e ? D(i * w) : -0.1], () => [0, -1, 0], [0.6, 0.9]);
      g.surf('foliage', IVY[j % 4], 0.9);
      strip(g, f, n, (i, e) => [i * w, T1(i * w), e ? -0.1 : D(i * w) + o], () => [0, 1, 0], [1, 0.8]);
      g.surf('paint', STRATA[1]);
      g.quad(at(f, 0, h0, -0.1), at(f, 0, h0, D(0) + o), at(f, 0, T1(0), D(0) + o), at(f, 0, T1(0), -0.1));
      g.quad(at(f, L, h0, D(L) + o), at(f, L, h0, -0.1), at(f, L, T1(L), -0.1), at(f, L, T1(L), D(L) + o));
      // planting sits on each terrace and only just spills over the lip, leaving the courses in view
      const drop = (s: number) => { const u = fc.e.s0 + s; return 0.15 + 0.35 * Math.max(0, Math.sin(u * 0.55 + ph * 3) * 0.6 + Math.sin(u * 1.7 + ph) * 0.4 + 0.3); };
      g.surf({ mat: 'foliage', color: lod ? IVY[(j + 1) % 4] : IVY[0], ao: 0.9 });
      strip(g, f, n, (i, e) => { const s = i * w; return [s, e ? T1(s) + 0.1 : T1(s) - drop(s) * (lod ? 1 : 0.8), D(s) + o + (e ? 0.05 : 0.08)]; }, (i) => [slope(i * w), 0.2, 1], [0.7, 1]);
      strip(g, f, n, (i, e) => { const s = i * w; return [s, e ? T1(s) + 0.8 : T1(s) + 0.1, D(s) + o + (e ? -0.5 : 0.05)]; }, (i, e) => [slope(i * w), e ? 1 : 0.3, 1], [0.85, 1]);
      if (lod) continue;
      g.surf({ mat: 'foliage', color: IVY[1], ao: 0.95 });
      const st = leafStep * (near ? 1 : 2.2);
      for (let s = st / 2; s < L - 0.2; s += st * r.range(0.8, 1.2)) {
        const y = T1(s), d = D(s) + o + 0.3, l = drop(s), k = near ? 1 : 1.7;
        g.color(IVY[r.int(2, 4)]); cluster(g, f, s, y + r.range(0.5, 0.9), d - 0.6, 0.75 * k, 0.5 * k, r);
        g.color(IVY[r.int(1, 3)]); cluster(g, f, s + st * 0.4, y + 0.35 - l * 0.5, d - 0.3, 0.75 * k, 0.35 * k, r);
      }
    }
  }
}

// ---------------------------------------------------------------- Robinson 112

function stoneframe(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, H = y1 - y0, top = Math.min(H, 11), ground = t.ctx.b.groundY - y0 - 0.5;
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len; if (L < 12 || fc.lo - y0 > 1) continue;
    const n = Math.max(1, Math.round(L / 9.5)), w = L / n, pw = 1.8, d = 0.9, m = lod ? F_FRONT : SHELL;
    g.surf({ mat: 'granite', color: '#6e6a66' });
    for (let i = 0; i <= n; i++) { const s = clamp(i * w - pw / 2, 0, L - pw); g.box(f, s, ground, 0, s + pw, top, d, m, 0.8); }
    g.box(f, 0, top - 1.6, 0, L, top, d + 0.03, lod ? F_FRONT : SLAB, 0.8);
    g.box(f, 0, -0.6, 0, L, 1.2, d - 0.03, lod ? F_FRONT : SLAB, 0.8);
    if (lod) continue;
    g.surf('paint', '#4a4c4e');
    for (let i = 0; i < n; i++) {
      for (const u of [0.36, 0.64]) post(g, f, 1.2, top - 1.6, boxPr((i + u) * w - 0.08, (i + u) * w + 0.08, 0.3));
      for (let h = 3.4; h < top - 2; h += 2.2) rail(g, f, i * w + pw / 2, (i + 1) * w - pw / 2, boxPr(h - 0.06, h + 0.06, 0.25));
    }
    g.surf('paint', '#5a5652');
    for (let i = 0; i <= n; i++) { const s = clamp(i * w - pw / 2, 0, L - pw); for (let h = 0.5; h < top - 0.5; h += 1.5) g.rect(f, s, h, s + pw, h + 0.04, d + 0.05); }
  }
  // upright mullions over the curtain wall
  if (!lod) curtain(t, fr.filter((q) => q.e.len >= 12 && q.lo - y0 <= 1).map((q) => gridOf(t, q, y1, q.slot, { lo: top })), {
    allow: 4000,
    up: [{ col: '#8a949e', d: 0.4, w: 0.07, every: 2 }, { col: '#8a949e', d: 0.25, w: 0.05 }],
    fineAcross: [{ col: '#7a848e', surf: ALU, d: 0.16, th: 0.05 }],
  });
}

// ---------------------------------------------------------------- Frasers Tower

/** Half width of the folded veil at height `h` above its foot. */
function veilHalf(h: number, W: number, H: number) {
  const neck = H * 0.45, u = clamp(h / neck, 0, 1);
  return 2.6 + (W - 2.6) * Math.pow(1 - u, 1.2) * (0.72 + 0.28 * Math.sqrt(clamp(h / 18, 0, 1)));
}

function gateway(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, fl = t.floor, H = y1 - y0;
  if (!t.hero || H < 100) return;
  const host = fr.filter((q) => q.e.len > 30).sort((a, b) => off(a.e.bearing, 211) - off(b.e.bearing, 211))[0];
  if (host) {
    const f = host.f, c = f.len / 2, W = f.len * 0.4, neck = H * 0.45;
    // the veil peels away from the wall over the lowest floors
    const D = (h: number) => 0.8 + 7 * Math.pow(clamp(1 - h / 26, 0, 1), 2);
    const slot = t.spec(clearGlass({ glass: '#4a5c6e', wall: '#3a4048', frame: '#a8b0b6', frameW: 1.1, win: [0.98, 0.72], sill: 0.14, reflect: 1.1, interior: 'office', floorRun: 9, zone: 6, cluster: 0.9, lit: 0.75, emit: 0.4, warm: 0.75, tempMix: 0.3, rooms: 'office-open', split: [2, 1], autoRelief: false }));
    const hs: number[] = [];
    for (let h = 0; h < neck; h += fl * (lod ? 3 : 1)) hs.push(h);
    hs.push(neck, H);
    const v = y0 - t.v0;
    for (let i = 0; i + 1 < hs.length; i++) {
      const a = hs[i], b = hs[i + 1], wa = veilHalf(a, W, H), wb = veilHalf(b, W, H), da = D(a), db = D(b);
      g.facade(slot);
      g.quad(at(f, c - wa, a, da), at(f, c + wa, a, da), at(f, c + wb, b, db), at(f, c - wb, b, db), undefined, [-wa, v + a, wa, v + a, wb, v + b, -wb, v + b]);
      g.surf({ mat: 'paint', color: '#c8cccc', glow: 0.35 });
      const e = lod ? 1.1 : 0.7;
      for (const k of [-1, 1]) {
        const p = (h: number, w: number, o: number, d: number) => at(f, c + k * (w + o), h, d);
        const q = k > 0 ? [p(a, wa, 0, da + 0.05), p(a, wa, e, da + 0.05), p(b, wb, e, db + 0.05), p(b, wb, 0, db + 0.05)] : [p(a, wa, e, da + 0.05), p(a, wa, 0, da + 0.05), p(b, wb, 0, db + 0.05), p(b, wb, e, db + 0.05)];
        g.quad(q[0], q[1], q[2], q[3]);
        if (k > 0) g.quad(p(a, wa, e, da), p(a, wa, e, 0), p(b, wb, e, 0), p(b, wb, e, db)); else g.quad(p(a, wa, e, 0), p(a, wa, e, da), p(b, wb, e, db), p(b, wb, e, 0));
      }
      if (!lod && b <= neck + 0.1) {
        g.surf({ mat: 'paint', color: '#8a9096', glow: 0.1 });
        g.box(f, c - wa, a, da - 0.1, c + wa, a + 0.3, da + 0.5, SLAB);
      }
    }
    // canopy underside
    const w0 = veilHalf(0, W, H);
    g.surf({ mat: 'paint', color: '#c8bca8', glow: 0.4 }); g.box(f, c - w0, -0.4, 0, c + w0, 0, D(0), F_BOTTOM | F_FRONT | F_LEFT | F_RIGHT, 1);
  }
  // raked louvre screen over the street side
  for (const fc of fr) {
    if (fc === host || fc.e.len < 30 || off(fc.e.bearing, 121) > 30) continue;
    const f = fc.f, L = f.len, top = fl * 3;
    g.surf('louvre', '#3a3e42'); g.rect(f, 0, 0, L, top, 0.1);
    g.surf({ mat: 'paint', color: '#b8bcc0', glow: 0.3 });
    for (let h = 0.6; h < top; h += lod ? 2.4 : 0.9) { const d = 2.6 - (h / top) * 2; g.box(f, 0.5, h, d - 0.5, L - 0.5, h + (lod ? 0.6 : 0.25), d, lod ? F_FRONT : SLAB); }
    if (!lod) for (let s = 1; s < L; s += 6) g.beam(at(f, s, 0, 2.8), at(f, s, top, 0.6), 0.15, 4);
  }
}

/** A notched top continuing the glass, in place of stepped tiers. */
function gatewayCrown(t: T, poly: Vec2[], y: number, rh: number) {
  const g = t.g;
  fwalls(t, t.dark, poly, y, y + rh);
  g.surf('membrane', t.p.roof); g.cap(poly, y + rh);
  g.surf('paint', '#c8ccd0'); g.sweep(poly, y + rh - 0.8, [[0.3, 0], [0.3, 1], [0, 1]]);
  for (const f of ring(poly, y)) if (off((Math.atan2(f.nx, -f.nz) * 180) / Math.PI, 211) < 30) { g.surf({ mat: 'paint', color: '#c8cccc', glow: 0.35 }); for (const k of [-3, 3]) g.rect(f, f.len / 2 + k - 0.35, 0, f.len / 2 + k + 0.35, rh, 0.8); }
}

// ---------------------------------------------------------------- Mapletree Anson and Twenty Anson

/** Thin, nearly continuous sloping sunshades over blue glass. */
function ledges(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, fl = t.floor, H = y1 - y0, r = new Rng(t.seed + 801);
  g.surf('paint', lod ? '#8496aa' : '#a8b8cc');
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len; if (L < 6) continue;
    for (let h = snapUp(t, f, fc.lo - y0 + 0.5) + fl * 0.72; h < H - 1.5; h += fl) {
      if (lod) { g.rect(f, 0, h - 0.1, L, h + 0.12, 0.4); continue; }
      for (let s = 0; s < L - 2;) {
        const e = L - s < 45 ? L : s + r.range(24, 40);
        // a sloping blade, thin in section so the contrast stays low
        rail(g, f, s, e, [[h, 0], [h - 0.06, 0.4], [h, 0.4], [h + 0.08, 0]], 1);
        s = e + 1.2;
      }
    }
  }
  if (!lod) curtain(t, gridsOf(t, fr, y1, undefined, 6), { fineUp: [{ col: '#8a9aac', surf: ALU, d: 0.12, w: 0.03, every: 2 }] });
}

/** Dark spandrel bands at every floor. */
function banded(t: T, fr: RFace[], y0: number, y1: number) {
  const { g, lod } = t, fl = t.floor, H = y1 - y0;
  g.surf('paint', '#4a586a');
  for (const fc of fr) {
    if (fc.e.len < 3) continue;
    if (lod) for (let h = snapUp(t, fc.f, fc.lo - y0 + 0.6); h < H - 0.6; h += fl) g.rect(fc.f, 0, h - 0.14, fc.e.len, h + 0.14, 0.2);
  }
  if (!lod) curtain(t, gridsOf(t, fr, y1, undefined, 3), {
    allow: 3000,
    across: [{ col: '#4a586a', d: 0.25, th: 0.13, flank: 0.95 }],
    fineUp: [{ col: '#5a6470', surf: ALU, d: 0.15, w: 0.035 }],
  });
}

// ---------------------------------------------------------------- podiums

export function trackPodiumSpec(t: T): Partial<FacadeSpec> | null {
  switch (featureOf(t)) {
    case 'ribbons': return clearGlass({ glass: '#3e4a56', frame: '#a8aeb4', wall: '#8a9096', win: [0.98, 0.86], lit: 0.06, emit: 0.15, warm: 0.4, rooms: 'office', floorRun: 8, zone: 1, cluster: 0.3 });
    case 'strata': return clearGlass({ glass: '#3a444c', frame: '#3a3c3e', wall: '#3a3c3e', reflect: 1.4, lit: 0.6, emit: 0.6, warm: 0.8, rooms: 'dark' });
    default: return null;
  }
}

export function trackPodium(t: T, fr: RFace[], y0: number, y1: number): boolean {
  const k = featureOf(t), { g, lod } = t, H = y1 - y0;
  if (k === 'strata') { strata(t, fr, y0, y1); return true; }
  if (k !== 'ribbons') return false;
  for (const fc of fr) {
    const f = fc.f, L = fc.e.len, lo = fc.lo - y0; if (L < 4 || H - lo < 3) continue;
    g.surf({ mat: 'paint', color: SILVER, glow: 0.06 });
    ribbon(g, f, [[0, H - 1], [L, H - 1]], 1, 0.7, !lod);
    if (L > 30 && H - lo > 12) ribbon(g, f, [[0, lo + 2], [L * 0.35, lo + 2], [L * 0.35 + t.floor * 2, lo + 2 + t.floor * 2], [L, lo + 2 + t.floor * 2]], 1.1, 0.7, !lod);
    g.surf('paint', '#8a9096');
    for (let h = snapUp(t, f, lo + 0.5); h < H - 1.5; h += t.floor) if (lod) g.box(f, 0, h - 0.12, 0, L, h + 0.12, 0.3, F_FRONT); else level(g, f, 0, L, h - 0.14, h + 0.14, 0.5, { col: '#8a9096' });
  }
  if (!lod) curtain(t, gridsOf(t, fr, y1, t.spec(trackPodiumSpec(t)!), 4), { allow: 2500, up: [{ col: '#a8aeb4', d: 0.3, w: 0.05, every: 2 }], fineUp: [{ col: '#a8aeb4', surf: ALU, d: 0.2, w: 0.04 }] });
  return true;
}

/** Dressing on the ground storey of a low podium. */
export function trackBase(t: T) {
  if (featureOf(t) !== 'pixels') return;
  const { g, lod, part } = t, H = t.ctx.plan.height;
  for (const e of part.edges) {
    if (e.len < 20 || e.ctx.abut > 1) continue;
    const f = frameOf(e, t.ctx.b.groundY), door = t.ctx.frontages.filter((q) => q.part === part.index && q.edge === e.i).map((q) => q.s + q.doors[0].along);
    g.surf('paint', '#3e4246');
    g.box(f, 0, H - 1.2, 0, e.len, H + 0.6, 0.8, lod ? F_FRONT : SLAB);
    for (let s = 0.5; s < e.len - 0.5; s += lod ? 9 : 4.5) if (!door.some((m) => Math.abs(m - s) < 4)) g.box(f, s - 0.3, -0.5, 0, s + 0.3, H - 1.2, 0.7, lod ? F_FRONT : SHELL);
    if (e.front || off(e.bearing, 211) < 20) g.sign(f, e.len * 0.5 - 4, H - 1, e.len * 0.5 + 4, H + 0.3, 0.85, { text: '79 Robinson Road', cutout: true, fg: '#f0f0ec', glow: 1.6, face: 'sans' });
  }
}
