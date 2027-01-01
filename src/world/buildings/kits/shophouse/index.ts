// Conserved Singapore shophouses: five-foot ways, six URA period styles, riverside fronts and godowns.
import { farMass } from '../../core/baseline';
import { roofMaterial } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { clamp, mixHex } from '../../core/geom';
import { defineKit } from '../../core/kit';
import type { BuildCtx } from '../../core/kit';
import type { RoomSet } from '../../core/scans';
import { basicMass } from '../../core/shapes';
import type { Part, Vec2, Vec3 } from '../../core/types';
import { buildGeneral, buildLot } from './body';
import { closeScratch, face, face3, flush, slope } from './draw';
import type { Job } from './draw';
import { grid, timberStyle } from './front';
import { analyse, makePlan } from './layout';
import type { Lot } from './layout';
import { HOME_ROOM, KOPITIAM } from './mats';
import { setEconomy } from './ornament';
import { rearCol } from './rear';
import { KNOBS, STYLES, baseUnit, defaults, zoneOf } from './styles';
import type { Unit } from './styles';
import { houseOf } from './survey';

// [interior, warm, emit]. The shader's own curtains are flat, so the kit models its dressing.
const ROOMS = [['home', 0.95, 0.42], ['home', 0.55, 0.3], ['hotel', 0.8, 0.55], ['shop', 0.6, 0.75], ['food', 0.85, 0.75]] as const;
const roomSet = (k: number, zone: string, style: string): RoomSet | undefined =>
  k === 3 ? 'shop' : k === 4 ? (style === 'riverside' || zone === 'quay' || zone === 'circular' || zone === 'clarke' ? 'restaurant' : KOPITIAM) : k === 2 ? 'hotel' : HOME_ROOM;

function job(ctx: BuildCtx, part: Part, L: Lot): Job {
  const p = part.p, H = L.eave;
  // multi-part complexes share facade slots and split the detail allowance
  const n = ctx.b.parts.length, many = n > 3;
  const common: Partial<FacadeSpec> = { height: many ? ctx.b.h : Math.round(H), groundY: ctx.b.groundY, floor: many ? 3.8 : L.floor, recess: 0.25, grime: 1.0, glowK: 0.9, cluster: 0.8, tempMix: 0.7 };
  // plain surfaces borrow these slots for weathering and night wash, so keep their number low
  const rear = ctx.spec(p, { ...common, glowMode: 'none', pattern: 'punched', bay: 3, win: [0.42, 0.36], sill: 0.3, group: 1, split: [2, 1], wall: rearCol(p.wall), trim: rearCol(p.wall), frame: '#5e5850', lit: p.lit * 0.6, wear: Math.min(0.85, p.wear + 0.2), grime: 1.4, interior: 'home', emit: 0.45, blinds: 0.4 });
  const clean = ctx.spec(p, { ...common, glowMode: 'none', grime: 0.5, wear: p.wear * 0.4, interior: 'home' });
  const cache = new Map<number, [number, number]>(), span = new Map<number, number>();
  let wash = rear;
  const slot = (u: Unit, W: number) => {
    const c = cache.get(u.seed);
    if (c && (Math.abs(c[1] - W) < 1 || span.size > 6)) return c[0];
    if (!c && span.size > 7) return wash;
    W = Math.round(W * 4) / 4;
    const G = grid(u, W, L.floor), timber = timberStyle(u), near = ctx.lod === 0 && timber;
    const i = ctx.spec(p, {
      ...common, bay: G.bay, group: G.group, win: [G.fw, G.hh / L.floor], sill: G.sill / L.floor,
      pattern: ctx.lod > 0 && timber ? 'shutter' : u.pattern, split: near ? [2, 2] : u.split, wall: u.wall, trim: u.trim,
      frame: near ? mixHex(u.frame, '#8a7c6c', 0.25) : u.frame, seed: u.seed, frameW: 1.3, blinds: 0.5, lit: ctx.lod > 0 && timber ? Math.min(1, p.lit * 1.3) : p.lit,
    });
    if (!c) cache.set(u.seed, [i, W]);
    span.set(i, W);
    return i;
  };
  const lead0 = baseUnit(p, ctx.b.seed + (many ? 0 : part.index * 101), zoneOf(ctx.b.src)), seen = houseOf(ctx.b.src);
  if (seen && seen.style === lead0.style) lead0.house = seen;
  wash = slot(lead0, many ? 5 : L.q ? L.W / L.units : L.front.len / L.units);
  const rooms = new Map<number, number>();
  const room = (k: number) => {
    let i = rooms.get(k);
    if (i === undefined) {
      const [interior, warm, emit] = ROOMS[Math.max(0, k)], lead = ctx.parts[0].p;
      i = ctx.spec(lead, { interior: k < 3 && lead.interior !== 'home' ? lead.interior : interior, warm, emit, blinds: 0, lit: k < 0 ? -1 : 1, glowMode: 'none', split: [2, 3], frame: '#4a423a', frameW: 1.2, recess: 0.2, depth: k >= 3 ? 6 : 4, glass: k >= 3 ? '#4a4a46' : lead.glass, rooms: k < 3 && lead.interior !== 'home' ? undefined : roomSet(k, zoneOf(ctx.b.src), lead.style) });
      rooms.set(k, i);
    }
    return i;
  };
  const q = ctx.lod > 0 ? 0 : L.W * L.floors < 120 && p.style !== 'godown' ? 2 : 1;
  // full relief on high and ultra; medium keeps the pieces that read from the street
  const d = ctx.lod === 0 && ctx.close ? closeScratch() : null;
  const rich = (ctx.g.quality ?? 0.8) >= 1 ? 1 : 0;
  setEconomy(!rich);
  const size = clamp((L.W * Math.max(1, L.floors - 1)) / 10, 1, 3);
  const dcap = ctx.g.closeTris + (many ? (rich ? 14000 : 6000) / n : (rich ? 6000 : 2200) * size);
  return { ctx, g: ctx.g, part, L, r: ctx.rng.fork(part.index + 11), q, d, dcap, rich, dry: rear, wash, rear, clean, slot, room, span: (i) => span.get(i) ?? 5, gy: ctx.b.groundY, cap: ctx.g.triCount + (many ? 6000 / n : 5000) };
}

/** LOD2 stand-in that keeps eave height and ridge direction. */
function far(ctx: BuildCtx, part: Part) {
  const L = analyse(part, ctx.b.src, ctx.b.override), g = ctx.g, p = part.p;
  if (!L.q || !part.onGround) { farMass(ctx, part); return; }
  const u = baseUnit(p, ctx.b.seed), G = grid(u, L.W / L.units, L.floor);
  const slot = ctx.b.parts.length > 3 ? ctx.g.baseSlot : ctx.spec(p, { bay: G.bay, floor: L.floor, group: G.group, win: [G.fw, G.hh / L.floor], sill: G.sill / L.floor, height: L.eave });
  const [A, B, C, D] = L.q, y = ctx.b.groundY + L.eave;
  const V = (q: Vec2, h: number): Vec3 => [q[0], h, q[1]];
  const side = (i: number, a: Vec2, b: Vec2, facade: boolean) => {
    const lo = L.abut[i] >= 2 && !L.exposed[i] ? ctx.b.groundY + L.cover(L.abut[i]) - 1 : ctx.skirtY; if (lo >= y) return;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const f = { x: a[0], y: lo, z: a[1], tx: (b[0] - a[0]) / len, tz: (b[1] - a[1]) / len, nx: -(b[1] - a[1]) / len, nz: (b[0] - a[0]) / len, len };
    if (facade) g.facadeRect(f, slot, G.bay, 0, 0, len, y - lo, 0, ctx.b.groundY + L.gf - lo);
    else { g.surf('plaster', mixHex(p.wall, '#aaa69c', 0.35)); g.rect(f, 0, 0, len, y - lo); }
  };
  side(0, A, B, true); side(1, B, C, L.dressed.has((L.front.i + 1) % 4)); side(2, C, D, false); side(3, D, A, L.dressed.has((L.front.i + 3) % 4));
  g.surf(p.roofMat === 'glass' ? 'glass' : roofMaterial(p.roofMat), p.roof);
  if (L.rh <= 0) { face(g, V(A, y), V(B, y), V(C, y), V(D, y), 0, 1, 0); return; }
  const n = L.D > 16 ? 2 : 1, lerp2 = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const h = y + clamp(L.rh, 1, (L.D / n) * 0.31);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, tm = (i + 0.5) / n;
    const a0 = lerp2(A, D, t0), b0 = lerp2(B, C, t0), a1 = lerp2(A, D, t1), b1 = lerp2(B, C, t1), am = V(lerp2(A, D, tm), h), bm = V(lerp2(B, C, tm), h);
    g.surf(roofMaterial(p.roofMat), p.roof);
    slope(g, V(a0, y), V(b0, y), bm, am); slope(g, V(b1, y), V(a1, y), am, bm);
    g.surf('plaster', mixHex(p.wall, '#aaa69c', 0.35));
    const t = L.front.t;
    if (L.exposed[1] || ctx.b.groundY + L.cover(L.abut[1]) < h) face3(g, V(b0, y), V(b1, y), bm, t[0], 0, t[1]);
    if (L.exposed[3] || ctx.b.groundY + L.cover(L.abut[3]) < h) face3(g, V(a0, y), V(a1, y), am, -t[0], 0, -t[1]);
  }
}

export default defineKit({
  id: 'shophouse',
  styles: STYLES,
  knobs: KNOBS,
  defaults,
  plan: (b, part) => makePlan(part, b.src, b.override),
  customFar: true,
  autoRelief: false,
  build(ctx) {
    for (const part of ctx.parts) {
      if (ctx.lod === 2) { if (part.area >= 40 || part.index === ctx.b.main) far(ctx, part); continue; }
      if (part.obb.hv < 1 || part.top - part.base < 2.4) { basicMass(ctx, part); continue; }
      const L = analyse(part, ctx.b.src, ctx.b.override);
      if (part.onGround && part.top < L.gf) { basicMass(ctx, part); continue; }
      const j = job(ctx, part, L), keep = ctx.g.baseSlot;
      ctx.g.baseSlot = j.dry;
      if (L.q && part.onGround && (part.poly.length === 4 || ctx.frontages.every((f) => f.part !== part.index || f.edge === L.front.i))) buildLot(j); else buildGeneral(j);
      flush(j);
      ctx.g.baseSlot = keep;
    }
  },
});
