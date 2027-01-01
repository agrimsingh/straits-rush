import { dropPlacements, placementCount, tagPlacements, takePlacements } from '../modules/place';
import { hasTower } from '../sky/registry';
import { stageRooms } from '../rooms/stage';
import { AUTO_RELIEF, autoRelief, emitWear } from './autorelief';
import type { Wear } from './autorelief';
import { calibKit } from './calib-model';
import { deriveFar, derivesFar, farMass, midGroups } from './far';
import type { MidGroup } from './far';
import { facadeFrom } from './facade';
import type { FacadeSpec } from './facade';
import { Rng, clamp } from './geom';
import type { BuildCtx, RoofRegion, RooftopLayer, StorefrontLayer } from './kit';
import { OCCLUSION, bakeOcclusion } from './occlusion';
import { PatchBuilder, matchTris, spanSig } from './patch';
import type { PatchData } from './patch';
import { defaultPlan, planFrontages } from './resolve';
import type { Adjust, Kits } from './resolve';
import { basicMass } from './shapes';
import { nearTier, tierQuality } from './tiers';
import { skylineLook } from './skyline-look';
import { Sink } from './sink';
import type { Frame, MeshData } from './sink';
import type { Override, Building, Frontage, GroundPlan, KitId, Lod, Part, Vec2 } from './types';

export interface Registry { kits: Kits; roofs: RooftopLayer; fronts: StorefrontLayer }
export interface Layout { frontages: Frontage[]; plans: (GroundPlan | null)[] }

/** Per-building rendering modifications. */
export interface Mod {
  hide?: boolean;
  hideGround?: boolean;
  /** volume removed from visuals; axis-free polygon extruded between minY and maxY */
  cuts?: { ring: Vec2[]; minY: number; maxY: number }[];
  adj?: Adjust;
  /** Visual-only restyle applied where the mesh is built; collision and frontages keep the original. */
  look?: Override;
}

export const buildErrors: { id: string; kit: string; error: string }[] = [];

export function frontageFrame(f: Frontage): Frame {
  return { x: f.a[0] - f.normal[0] * f.recess, y: f.floorY, z: f.a[2] - f.normal[1] * f.recess, tx: f.t[0], tz: f.t[1], nx: f.normal[0], nz: f.normal[1], len: f.width };
}

export function makeLayout(b: Building, reg: Registry): Layout {
  try { return planFrontages(b, reg.kits); }
  catch (err) { report(b.id, b.p.kit, err); return { frontages: [], plans: b.parts.map(() => null) }; }
}
function report(id: string, kit: string, err: unknown) {
  if (buildErrors.length < 50) buildErrors.push({ id, kit, error: String((err as Error)?.stack ?? err) });
}

export function emitBuilding(g: Sink, b: Building, layout: Layout, lod: Lod, reg: Registry, detail = 1, mod?: Mod) {
  if (b.hidden || mod?.hide) return;
  const look = skylineLook(b, reg.kits); if (look) b = look.b;
  if (lod === 2 && b.src.area < 120 && b.h < 14 && b.p.kit === 'utility') return;
  if (b.p.kit === 'utility' && lod === 2 && b.p.style === 'site' && !reg.kits.utility.customFar && !hasTower(b.id)) return;
  g.groundY = b.groundY;
  let parts = b.parts;
  let noFronts = false;
  if (mod?.hideGround && lod < 2) {
    parts = parts.map((p) => {
      const plan = layout.plans[p.index]; if (!p.onGround) return p;
      const hh = plan?.height ?? p.p.gf; return p.top - hh < 1 ? null : { ...p, base: hh, y0: b.groundY + hh, onGround: false };
    }).filter((p): p is Part => !!p);
    noFronts = true;
  }
  if (mod?.cuts?.length) ({ parts, noFronts } = cutParts(b, parts, mod.cuts, noFronts));

  const leadOf = (qs: Part[]) => qs.find((p) => p.index === b.main && layout.plans[p.index]) ?? qs.find((p) => p.onGround && layout.plans[p.index]) ?? qs[0];
  const planOf = (l: Part): GroundPlan => layout.plans[l.index] ?? { ...defaultPlan(b, l), edges: 'none', recess: 0, walkable: false };
  const groups = new Map<string, [KitId, Part[]]>();
  for (const p of parts) {
    const own = lod < 2 && p.onGround && p.index !== b.main && parts.length > 1 && b.parts[b.main].p.kit === p.p.kit;
    const key = own ? `${p.p.kit}#${p.index}` : p.p.kit;
    const l = groups.get(key); if (l) l[1].push(p); else groups.set(key, [p.p.kit, [p]]);
  }

  const close = lod === 0 && g.closeOn, v0 = g.vertexCount, i0 = g.indexCount, c0 = g.closeTris;
  let auto = close && g.closeTris < AUTO_RELIEF.tileBudget;
  // spec cache per building
  const cache = new Map<string, number>();
  for (const [kitId, ps] of groups.values()) {
    const kit = calibKit(b, ps, reg.kits[kitId]);
    if (kit.autoRelief === false) auto = false;
    const lead = ps.find((p) => p.index === b.main && layout.plans[p.index]) ?? ps.find((p) => p.onGround && layout.plans[p.index]) ?? ps[0];
    const ids = new Set(ps.map((p) => p.index));
    const roofs: RoofRegion[] = [], owned = new Set<string>();
    const spec = (p: Part['p'], over: Partial<FacadeSpec> = {}) => {
      let s = facadeFrom(p, b.groundY, b.h, b.seed, over); if (look) s = look.spec(s);
      const key = JSON.stringify(s);
      let i = cache.get(key); if (i === undefined) { i = g.addFacade(s); cache.set(key, i); }
      return i;
    };
    const mark = g.mark(), pm = placementCount(g);
    const ctx: BuildCtx = {
      b, lod, g, rng: new Rng(b.seed + lead.index * 31), detail, parts: ps,
      plan: layout.plans[lead.index] ?? { ...defaultPlan(b, lead), edges: 'none', recess: 0, walkable: false },
      frontages: noFronts || lod === 2 ? [] : layout.frontages.filter((f) => ids.has(f.part)),
      spec, addRoof: (r) => { roofs.push(r); }, ownFrontage: (f) => { owned.add(f.id); }, skirtY: b.groundY - 3, hostFrom: mark[1], close,
    };
    try {
      g.baseSlot = spec(lead.p); g.surf('concrete', lead.p.wall);
      if (lod === 2 && derivesFar(kit, ps)) {
        const gs = midGroups(b, ps, parts).map((qs): MidGroup => { const l = leadOf(qs), ix = new Set(qs.map((q) => q.index)); return { parts: qs, lead: l, plan: planOf(l), frontages: noFronts ? [] : layout.frontages.filter((q) => ix.has(q.part)) }; });
        if (deriveFar(ctx, kit, gs, reg.roofs, look)) continue;
      }
      if (lod === 2 && !kit.customFar) { let s = -1, k0: Part | null = null; for (const p of ps) { if (p.area < (ps.length > 20 ? 200 : 40) && p.top < 40) continue; if (!k0 || (k0.p.wall !== p.p.wall && k0.p !== p.p && ps.indexOf(p) < 4)) { s = spec(p.p); k0 = p; } farMass(ctx, p, s); } }
      else kit.build(ctx);
      g.endInfill();
    } catch (err) {
      report(b.id, kitId, err); g.rollback(mark); dropPlacements(g, pm); roofs.length = 0; owned.clear(); cache.clear();
      ctx.rng = new Rng(b.seed); g.baseSlot = spec(lead.p);
      try { for (const p of ps) lod === 2 ? farMass(ctx, p) : basicMass(ctx, p); } catch (e2) { g.rollback(mark); cache.clear(); continue; }
    }
    if (lod === 2) continue;
    const byIndex = new Map(ps.map((p) => [p.index, p]));
    for (const r of roofs) {
      const m = g.mark(); ctx.rng = new Rng(b.seed + r.part.index * 7919);
      try { g.surf('concrete', '#8a8a88'); reg.roofs.build(ctx, r, roofs); } catch (err) { fail(m, 'rooftops', err); }
    }
    if (ctx.frontages.length || (reg.fronts.begin && !noFronts && (kit === reg.kits[kitId] || hasTower(b.id)))) {
      let m = g.mark();
      try { reg.fronts.begin?.(ctx); } catch (err) { fail(m, 'storefronts', err); }
      for (const f of ctx.frontages) {
        if (owned.has(f.id)) continue;
        if (lod === 1 && f.kind !== 'lobby' && !f.name && ctx.frontages.length > 12 && f.index % 2 && !reg.fronts.keepMid?.(ctx, byIndex.get(f.part)!)) continue;
        m = g.mark(); ctx.rng = new Rng(f.seed);
        try { g.surf('concrete', lead.p.wall); reg.fronts.build(ctx, f, frontageFrame(f), byIndex.get(f.part)!); g.endInfill(); } catch (err) { fail(m, 'storefronts', err); }
      }
    }
  }
  function fail(m: number[], kit: string, err: unknown) { report(b.id, kit, err); g.rollback(m); cache.clear(); }
  g.ao = 1;
  if (!close && lod === 0 && g.aoOn) {
    try { bakeOcclusion(g, v0, i0); } catch (err) { report(b.id, 'core', err); }
  }
  if (close) {
    const m = g.mark();
    try {
      const T = nearTier(g.level);
      let wear: Wear[] = [];
      if (auto) wear = autoRelief(g, i0, g.indexCount, AUTO_RELIEF.budget * T.relief * clamp(detail, 0.6, 1.2) * (b.h > 60 ? 1.5 : 1) - (g.closeTris - c0), T.reliefHeight, T.rich);
      bakeOcclusion(g, v0, i0, g.closeTris < AUTO_RELIEF.tileBudget * 1.2 ? OCCLUSION.splitBudget * T.relief * clamp(detail, 0.5, 1) : 0);
      if (wear.length) emitWear(g, wear);
      stageRooms(g, i0, g.indexCount, parts, T.rich);
    } catch (err) { report(b.id, 'core', err); g.rollback(m); }
  }
}

/** Keep the mass above and below each cut for parts the cut touches. */
function cutParts(b: Building, parts: Part[], cuts: NonNullable<Mod['cuts']>, noFronts: boolean) {
  let out = parts;
  for (const c of cuts) {
    const next: Part[] = [];
    for (const p of out) {
      if (c.maxY <= p.y0 || c.minY >= p.y1 || !touches(p.poly, c.ring)) { next.push(p); continue; }
      if (p.onGround) noFronts = true;
      if (c.minY - p.y0 > 1) next.push({ ...p, y1: c.minY, top: c.minY - b.groundY, p: { ...p.p, roofline: 'flat', roofH: 0, top: 'none' } });
      if (p.y1 - c.maxY > 1) next.push({ ...p, y0: c.maxY, base: c.maxY - b.groundY, onGround: false, edges: p.edges.map((e) => ({ ...e, ctx: { ...e.ctx, abut: 0 } })) });
    }
    out = next;
  }
  return { parts: out, noFronts };
}
export function touches(a: Vec2[], c: Vec2[]): boolean {
  const inside = (q: Vec2, r: Vec2[]) => { let i = false; for (let k = 0, j = r.length - 1; k < r.length; j = k++) if ((r[k][1] > q[1]) !== (r[j][1] > q[1]) && q[0] < ((r[j][0] - r[k][0]) * (q[1] - r[k][1])) / (r[j][1] - r[k][1]) + r[k][0]) i = !i; return i; };
  if (c.some((q) => inside(q, a)) || a.some((q) => inside(q, c))) return true;
  const X = (p: Vec2, q: Vec2, r: Vec2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < c.length; j++) {
    const p = a[i], q = a[(i + 1) % a.length], r = c[j], s = c[(j + 1) % c.length];
    if (X(p, q, r) * X(p, q, s) < 0 && X(r, s, p) * X(r, s, q) < 0) return true;
  }
  return false;
}

export interface TileItem { b: Building; layout: Layout; mod?: Mod; /** remember this building's span so it can be hidden in place */ toggle?: boolean }
export function buildTile(items: TileItem[], lod: Lod, ox: number, oz: number, reg: Registry, quality = 1, close = false): MeshData {
  const g = new Sink(ox, oz); g.closeOn = close; g.quality = quality;
  const detail = clamp(60 / Math.max(1, items.length), 0.45, 1) * quality;
  for (const it of items) emitBuilding(g, it.b, it.layout, lod, reg, detail, it.mod);
  return g.build();
}

/** Detail level shared by every building of a tile holding `count` buildings. */
export const tileDetail = (count: number, quality = 1) => clamp(60 / Math.max(1, count), 0.45, 1) * quality;

/** Several tiles in one mesh, remembering each tile's index range. `close = 'split'` bakes occlusion and records spans, leaving close geometry to buildPatch. */
export function buildBlock(groups: { key: string; items: TileItem[] }[], lod: Lod, ox: number, oz: number, reg: Registry, quality = 1, close: boolean | 'split' = false): MeshData {
  const g = new Sink(ox, oz), ranges: Record<string, [number, number]> = {}; let parts: MeshData['parts'];
  g.closeOn = close === true; g.quality = quality;
  const split = close === 'split' && lod === 0; g.aoOn = split;
  const total = groups.reduce((a, q) => a + q.items.length, 0);
  const detail = tileDetail(total, quality), spans = split ? new Int32Array(total * 3) : null;
  let n = 0;
  for (const q of groups) {
    const s = g.indexCount;
    for (const it of q.items) {
      const i0 = g.indexCount;
      if (!it.toggle) emitBuilding(g, it.b, it.layout, lod, reg, detail, it.mod);
      else {
        const m = g.mark(); emitBuilding(g, it.b, it.layout, lod, reg, detail, it.mod);
        (parts ??= {})[it.b.id] = [m[1], g.indexCount - m[1], m[0], g.mark()[0], q.key];
        for (let i = m[6]; i < g.spill.length; i++) g.spill[i].owner = it.b.id;
      }
      if (spans) { const R = g.raw(); spans[n++] = i0; spans[n++] = g.indexCount - i0; spans[n++] = spanSig(R.pos, R.idx, i0, g.indexCount); }
    }
    if (placementCount(g)) for (const it of q.items) tagPlacements(g, it.b.id, q.key);
    ranges[q.key] = [s, g.indexCount - s];
  }
  const d = g.build(); d.ranges = ranges; if (parts) d.parts = parts; if (spans) d.spans = spans; const mods = takePlacements(g); if (mods) d.modules = mods; return d;
}

/** Close geometry for some buildings of a tile built with `close = 'split'`. `spans` holds their entries of MeshData.spans. */
export function buildPatch(items: TileItem[], spans: ArrayLike<number>, ox: number, oz: number, reg: Registry, detail: number, level = 1, quality = tierQuality(level)): PatchData | null {
  const pb = new PatchBuilder(ox, oz);
  items.forEach((it, k) => {
    const at = spans[k * 3], len = spans[k * 3 + 1], sig = spans[k * 3 + 2];
    if (!len) return;
    const g = new Sink(ox, oz); g.closeOn = true; g.level = level; g.quality = quality;
    emitBuilding(g, it.b, it.layout, 0, reg, detail, it.mod);
    if (!g.closeTris) return;
    const d = g.build();
    if (d.idx.length === len && spanSig(d.pos, d.idx, 0, len) === sig) { pb.add(d, (i) => at + i, at); return; }
    // the kit orders its base geometry differently with the close tier on
    const o = new Sink(ox, oz); o.quality = quality;
    emitBuilding(o, it.b, it.layout, 0, reg, detail, it.mod);
    const off = o.build();
    if (off.idx.length !== len || spanSig(off.pos, off.idx, 0, len) !== sig) return;
    const m = matchTris(d, off);
    pb.add(d, (i) => (m[i / 3] < 0 ? -1 : at + m[i / 3]), at);
  });
  return pb.build();
}
