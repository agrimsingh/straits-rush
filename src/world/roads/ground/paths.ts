import { lean } from '../../../perf/mem/workers/lean';
import { SegGrid } from '../../../perf/mem/workers/segGrid';
import type { City } from '../kit/city';
import { asphaltAt } from '../kit/footway';
import { bbox, Grid, hashStr, inPoly, rectsOverlap, segDist } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import { isPaintedLane } from '../kit/streets';
import type { MeshBuilder } from '../kit/mesh';
import type { Flat2, Rect, RoadEdge, WalkEdge } from '../kit/types';
import { addPoly, addRing, decompose } from './clip';
import { heroOn } from './hero-plan';
import { inStretch, STRETCH_RING } from './hero-surf';
import { buildCourtFittings, floodlit } from './court-fittings';
import { apronRing, courtsOf, courtSurface } from './courts';
import { coverIndex, isGrassPitch, type CoverInfo } from './cover';
import { hasBay, pavingId, PRECINCTS, precinct, precinctAt, precinctUV, touchesCorridor } from './precincts';
import type { Layout } from './layout';
import { plazaPaving, walkPaving } from './routes';
import { CHANNEL, F_LIFT, F_LIFT2, F_LIFT4, face, M, mat, sty, walkCode } from './surf';
import { cap } from './shore';
import type { TileGround } from './terrain';
import { zoneAt, type Zone } from './zones';

interface RSeg { ax: number; az: number; bx: number; bz: number; hw: number; e: RoadEdge }
/** Footprint of at-grade carriageways and their footways. */
function roadIndex(city: City) {
  return city.memo<{ cell(x: number, z: number): readonly Omit<RSeg, 'e'>[] }>('ground.roads', () => {
    if (lean.on) {
      const g = new SegGrid(32);
      for (const e of city.data.edges) {
        if (e.grade === 'tunnel' || e.grade === 'elevated') continue;
        const hw = e.width / 2 + Math.min(Math.max(e.walkL, e.walkR), 3) * 0.8, p = e.pts;
        for (let i = 0; i + 5 < p.length; i += 3) g.add(p[i], p[i + 2], p[i + 3], p[i + 5], hw);
      }
      return g.seal();
    }
    const g = new Grid<RSeg>(32);
    for (const e of city.data.edges) {
      if (e.grade === 'tunnel' || e.grade === 'elevated') continue;
      const hw = e.width / 2 + Math.min(Math.max(e.walkL, e.walkR), 3) * 0.8, p = e.pts;
      for (let i = 0; i + 5 < p.length; i += 3) g.insert({ minX: Math.min(p[i], p[i + 3]) - hw, minZ: Math.min(p[i + 2], p[i + 5]) - hw, maxX: Math.max(p[i], p[i + 3]) + hw, maxZ: Math.max(p[i + 2], p[i + 5]) + hw }, { ax: p[i], az: p[i + 2], bx: p[i + 3], bz: p[i + 5], hw, e });
    }
    return g;
  });
}
export function onRoad(city: City, x: number, z: number) {
  for (const s of roadIndex(city).cell(x, z)) if (segDist(x, z, s.ax, s.az, s.bx, s.bz) < s.hw) return true;
  return false;
}
/** Junction fill reaches past the centreline corridors; ask the generated carriageway there. */
function junctionFill(city: City, r: Rect) {
  const js = city.junctionsIn(r, 40).filter((j) => j.kind !== 'merge' || j.arms.length > 2);
  return (x: number, z: number) => {
    for (const j of js) if (Math.abs(j.x - x) < 40 && Math.abs(j.z - z) < 40) return asphaltAt(city, x, z, city.ground(x, z)) !== null;
    return false;
  };
}

export function walkStyle(w: WalkEdge, zone: Zone): { id: number; width: number; rank: number; tint: number | readonly number[] } {
  const s = w.surface ?? '', nm = w.name ?? '';
  let width = w.width || 2;
  if (w.kind === 'cycleway') {
    if (/Park Connector/i.test(nm)) return { id: M.asphalt, width: 3, rank: 2, tint: 1.25 };
    return { id: s === 'wood' ? M.timber : M.cycle, width: Math.max(2, Math.min(width, 3)), rank: 2, tint: 1 };
  }
  if (w.kind === 'pedestrian') width = clampW(nm && /Promenade|Quay|Street|Road/i.test(nm) ? width : Math.min(width, zone === 'open' ? 4 : 6));
  if (w.kind === 'steps') return { id: M.steps, width: Math.max(2, width), rank: 1, tint: 1 };
  let id: number;
  if (s === 'wood') id = M.timber;
  else if (/gravel|compacted|dirt|sand|ground|earth/.test(s)) id = M.gravel;
  else if (/cobble|sett/.test(s)) id = M.sett;
  else if (s === 'asphalt') id = M.asphalt;
  else if (s.startsWith('concrete')) id = M.concrete;
  else if (s === 'tartan') id = M.court;
  else if (s === 'grass' || s === 'grass_paver') id = M.gravel;
  else if (/^Boat Quay/.test(nm)) id = M.brick;
  else if (zone === 'core' || zone === 'bay' || /Promenade|Raffles|Esplanade/.test(nm)) id = M.granite;
  else if (zone === 'old' || zone === 'river' || zone === 'civic') id = M.sett;
  else id = s === 'paving_stones' ? M.sett : zone === 'open' ? M.asphalt : M.concrete;
  if (w.kind === 'path' && !s && zone === 'town') id = M.concrete;
  return { id, width, rank: 1, tint: id === M.asphalt && zone === 'open' ? OLIVE : id === M.asphalt ? 1.5 : id === M.court ? COURT_RED : 1 };
}
const COURT_BLUE = [0.55, 1.0, 1.45] as const, COURT_GREEN = [0.55, 0.95, 0.75] as const, COURT_RED = [1.3, 0.8, 0.68] as const;
const OLIVE = [1.55, 1.45, 1.25] as const;
const clampW = (w: number) => Math.max(2, Math.min(w, 8));

export function buildPaths(ctx: TileCtx, L: Layout, G: TileGround) {
  if (ctx.lod === 2) return;
  const m = ctx.mesh(CHANNEL), city = ctx.city, r = ctx.rect;
  const clearWalks = !ctx.clear.empty && ctx.clear.zonesIn(r).some((z) => z.kinds.includes('walks') || z.kinds.includes('cut'));
  const holes = G.holes.length > 0, bay = hasBay(city), hero = heroOn(city);
  const fill = ctx.lod === 0 && bay && touchesCorridor(r) ? junctionFill(city, r) : () => false;
  const paved = (x: number, z: number) => { if (!bay) return false; const i = precinctAt(x, z); return i > 0 && precinct(i).ground === 'paved'; };

  for (const w of city.walksIn(r, 6)) {
    if (w.owner !== 'ground' || (w.grade !== 'ground' && w.grade !== 'ramp')) continue;
    if (ctx.clear.isReplaced(w.geo) || isPaintedLane(w)) continue;
    const p = w.pts, n = p.length / 3;
    if (n < 2) continue;
    const zone = zoneAt(p[0], p[2]), st = walkStyle(w, zone);
    if (ctx.lod === 1 && w.kind !== 'cycleway' && st.width < 3 && (ctx.quality === 'low' || zone === 'core' || zone === 'old' || city.walkCum[w.id][n - 1] < 8)) continue;
    const hw = st.width / 2;
    const pr = bay ? precinctAt(p[(n >> 1) * 3], p[(n >> 1) * 3 + 2]) : 0;
    if (pr && (st.id === M.granite || st.id === M.sett || st.id === M.concrete)) {
      // park paths in the corridor share a calm, slightly darker course
      const s = precinct(pr).style;
      st.id = M.paving + sty(st.id === M.sett ? pavingId('setts') : s === pavingId('concreteWalk') ? s : pavingId('plain'));
      st.tint = 0.9;
    }
    if (bay && (st.id === M.granite || st.id === M.sett || st.id === M.concrete || st.id === M.brick)) {
      const s = st.id === M.brick ? pavingId('boatquay') : st.id === M.concrete ? pavingId('concreteWalk') : /cobble|sett/.test(w.surface ?? '') ? pavingId('setts') : walkPaving(zone, hw > 1.6);
      st.id = walkCode(s, hw);
    }
    if (bay && st.id % 32 === M.paving) st.id = walkCode(Math.floor(st.id / 2048), hw);
    if (pr && st.id === M.timber) st.id = M.timber + sty(1);
    const id = st.id + (st.rank === 2 ? F_LIFT4 : F_LIFT + F_LIFT2);
    mat(m, id, st.tint, 1, zone === 'bay' || zone === 'core' ? 0.08 : 0);
    const dy = st.rank === 2 ? 0.016 : 0.012;

    // per-vertex mitre
    const mx: number[] = [], mz: number[] = [], cum = city.walkCum[w.id] ?? [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, c = i * 3;
      let d0x = p[c] - p[a], d0z = p[c + 2] - p[a + 2], d1x = p[b] - p[c], d1z = p[b + 2] - p[c + 2];
      const l0 = Math.hypot(d0x, d0z), l1 = Math.hypot(d1x, d1z);
      if (l0 > 1e-6) { d0x /= l0; d0z /= l0; } else { d0x = d1x / (l1 || 1); d0z = d1z / (l1 || 1); }
      if (l1 > 1e-6) { d1x /= l1; d1z /= l1; } else { d1x = d0x; d1z = d0z; }
      let tx = d0x + d1x, tz = d0z + d1z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const k = hw / Math.max(0.6, tx * d0x + tz * d0z);
      mx.push(tz * k); mz.push(-tx * k);
    }
    const plain = st.rank === 1 && st.id !== M.steps;
    const stop = (x: number, z: number) => (hero && inStretch(x, z)) || onRoad(city, x, z) || fill(x, z) || (plain && (paved(x, z) || inPlaza(city, x, z))) || (clearWalks && ctx.clear.blocked('walks', x, z, hw * 0.5, G.y(x, z) - 0.5, G.y(x, z) + 1)) || inSolid(city, x, z);
    const skip = (x: number, z: number) => !L.land(x, z) || (holes && G.inHole(x, z)) || stop(x, z);
    const uvMode = st.id === M.cycle || st.id === M.steps;
    const V = (x: number, z: number, lat: number, s: number) => m.v(x, G.y(x, z) + dy, z, 0, 1, 0, uvMode ? lat : s, uvMode ? s : lat);
    let prev = -1;
    // The promenade's own surfacing stands in for walks that mostly run along it.
    let along = false;
    if (plain) {
      let hit = 0, tot = 0;
      for (let i = 0; i + 1 < n; i++) {
        const ex = p[i * 3 + 3] - p[i * 3], ez = p[i * 3 + 5] - p[i * 3 + 2], l = Math.hypot(ex, ez) || 1e-6;
        tot += l; if (L.pavedAlong(p[i * 3] + ex / 2, p[i * 3 + 2] + ez / 2, ex / l, ez / l)) hit += l;
      }
      along = hit > tot * 0.6;
    }
    for (let i = 0; i + 1 < n; i++) {
      const ax = p[i * 3], az = p[i * 3 + 2], bx = p[i * 3 + 3], bz = p[i * 3 + 5];
      if (!ctx.owns((ax + bx) / 2, (az + bz) / 2)) { prev = -1; continue; }
      const len = Math.hypot(bx - ax, bz - az); if (len < 0.01) continue;
      const s0 = cum[i] ?? 0;
      const ka = skip(ax, az), kb = skip(bx, bz), km = skip((ax + bx) / 2, (az + bz) / 2);
      const nearCut = holes && G.nearHole({ minX: Math.min(ax, bx) - hw, minZ: Math.min(az, bz) - hw, maxX: Math.max(ax, bx) + hw, maxZ: Math.max(az, bz) + hw });
      const coast = !L.land(ax + mx[i], az + mz[i]) || !L.land(ax - mx[i], az - mz[i]) || !L.land(bx + mx[i + 1], bz + mz[i + 1]) || !L.land(bx - mx[i + 1], bz - mz[i + 1]);
      if (along && L.pavedAlong((ax + bx) / 2, (az + bz) / 2, (bx - ax) / len, (bz - az) / len, 3)) { prev = -1; continue; }
      const other = stop(ax, az) || stop(bx, bz);
      if ((nearCut || coast) && !other && ctx.lod === 0) {
        // exact clip against cuts and the shoreline
        const ring = [ax - mx[i], az - mz[i], bx - mx[i + 1], bz - mz[i + 1], bx + mx[i + 1], bz + mz[i + 1], ax + mx[i], az + mz[i]];
        const ed = G.mask.slice();
        addRing(ed, ring);
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        const bb = bbox(ring);
        // allow this segment to run slightly past the tile edge
        G.fill(m, overlay(G, ed, bb), (x, z, o) => { const s = s0 + (x - ax) * dx + (z - az) * dz, l = (x - ax) * dz - (z - az) * dx; o[0] = uvMode ? l : s; o[1] = uvMode ? s : l; }, false, dy);
        prev = -1; continue;
      }
      if (ka && kb && km) { prev = -1; continue; }
      const parts = ka !== kb || km !== ka || km ? Math.max(2, Math.ceil(len / 1.5)) : G.level === null && G.k === 1 && ctx.lod === 0 ? Math.ceil(len / 4) : 1;
      const at = (t: number) => {
        const x = ax + (bx - ax) * t, z = az + (bz - az) * t, ox = mx[i] + (mx[i + 1] - mx[i]) * t, oz = mz[i] + (mz[i + 1] - mz[i]) * t;
        const v = V(x - ox, z - oz, -hw, s0 + len * t); V(x + ox, z + oz, hw, s0 + len * t);
        return v;
      };
      for (let k = 0; k < parts; k++) {
        const t0 = k / parts, t1 = (k + 1) / parts, tm = (t0 + t1) / 2;
      if (parts > 1 && (ka || kb || km) && skip(ax + (bx - ax) * tm, az + (bz - az) * tm)) { prev = -1; continue; }
        const A = prev >= 0 ? prev : at(t0), B = at(t1);
        // A: right, A+1: left. Forward then left is counter-clockwise from above.
        m.tri(A, B, B + 1); m.tri(A, B + 1, A + 1);
        prev = B;
      }
    }
  }
}
/** Paved plazas and courts swallow ordinary footpaths crossing them. */
export function inPlaza(city: City, x: number, z: number) {
  const idx = coverIndex(city);
  for (const c of city.coverAt(x, z)) {
    if (c.kind !== 'plaza' && c.kind !== 'pitch') continue;
    const ci = idx.get(c)!;
    if (ci.area < 40000 && (c.kind === 'plaza' ? c.surface !== 'asphalt' : !isGrassPitch(c, ci.area))) return true;
  }
  return false;
}
function inSolid(city: City, x: number, z: number) {
  // footways clipped by an oversized footprint still show at its rim
  const b = city.buildingAt(x, z);
  return !!b && b.height > 3 && !!city.buildingAt(x + 4, z) && !!city.buildingAt(x - 4, z) && !!city.buildingAt(x, z + 4) && !!city.buildingAt(x, z - 4);
}
function overlay(G: TileGround, ed: TileGround['edges'], bb: Rect) {
  // segments are owned by midpoint, so on level ground finish the part past the tile edge
  if (G.level === null || (bb.minX >= G.r.minX && bb.maxX <= G.r.maxX && bb.minZ >= G.r.minZ && bb.maxZ <= G.r.maxZ)) return G.region(ed, bb, true);
  const all = G.model.land.map((e) => ({ ...e, g: 2 }));
  for (const h of G.model.holesIn(bb)) addRing(all, h.ring, 1, 1);
  for (const h of G.holes) if (h.kind === 'cut') addRing(all, h.ring, 1, 1);
  for (const e of ed) if (e.g === 0) all.push(e);
  return decompose(all, bb, [], true);
}

export function buildAreas(ctx: TileCtx, L: Layout, G: TileGround) {
  if (ctx.lod === 2) return;
  const m = ctx.mesh(CHANNEL), idx = coverIndex(ctx.city), courts = courtsOf(ctx.city, obb), road = (x: number, z: number) => onRoad(ctx.city, x, z), lit = floodlit(ctx, L, G, road);
  for (const c of ctx.city.coverIn(ctx.rect, 3)) {
    const ci = idx.get(c)!;
    const court = courts.get(ci);
    if ((!court && !rectsOverlap(ci.bb, ctx.rect)) || ctx.clear.isReplaced(c.geo)) continue;
    const b = ci.bb, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    const style = areaStyle(ci, cx, cz);
    if (!style && !court) continue;
    if (ctx.city.buildingAt(cx, cz) && inPoly(c, cx, cz)) continue;
    if (court) {
      const ed = G.mask.slice();
      if (court.apron) addRing(ed, apronRing(court)); else addPoly(ed, c);
      const F = court.f, e = court.apron + 1;
      courtSurface(m, court, F_LIFT, lit(court));
      G.fill(m, G.region(ed, { minX: b.minX - e, minZ: b.minZ - e, maxX: b.maxX + e, maxZ: b.maxZ + e }, true), (x, z, o) => { const u = x - F.cx, v = z - F.cz; o[0] = u * F.dx + v * F.dz; o[1] = -u * F.dz + v * F.dx; }, false, 0.008);
      continue;
    }
    if (!style) continue;
    const ed = G.mask.slice(); addPoly(ed, c);
    if (heroOn(ctx.city)) addRing(ed, STRETCH_RING, 1, 1);
    const f = obb(c.ring);
    const pr = hasBay(ctx.city) && c.kind === 'plaza' ? precinctAt(cx, cz) : 0;
    if (pr) {
      // plazas take the precinct's grid; paved precincts already draw it
      if (ci.area > 20000) continue;
      const P = precinct(pr);
      if (style.id !== M.timber) {
        if (P.ground === 'paved') continue;
        for (const q of PRECINCTS) if (q.ground === 'paved' && rectsOverlap(q.bb, b)) addRing(ed, q.ring, 1, 1);
        mat(m, M.paving + sty(P.style) + F_LIFT);
      } else mat(m, M.timber + sty(1) + F_LIFT);
      G.fill(m, G.region(ed, b, true), (x, z, o) => precinctUV(P, x, z, o), false, 0.008);
      continue;
    }
    const traps = G.region(ed, b, true);
    const zn = zoneAt(cx, cz);
    if (hasBay(ctx.city) && c.kind === 'plaza' && (style.id === M.granite || style.id === M.sett || style.id === M.brick)) mat(m, M.paving + sty(/cobble/.test(c.surface ?? '') ? pavingId('setts') : plazaPaving(zn, cx, cz)) + F_LIFT);
    else mat(m, style.id + F_LIFT, style.tint);
    G.fill(m, traps, (x, z, o) => { const u = x - f.cx, v = z - f.cz; o[0] = u * f.dx + v * f.dz; o[1] = -u * f.dz + v * f.dx; }, false, 0.008);
  }
  buildCourtFittings(ctx, L, G, courts, road);
  for (const p of L.ponds) {
    if (!ctx.owns(p.x, p.z)) continue;
    if (!ctx.clear.empty && ctx.clear.blocked('cut', p.x, p.z, 0)) continue;
    const y = p.built ? p.y : p.y + 0.03;
    mat(m, M.water + (p.built ? 0 : F_LIFT2));
    cap(m, p.ring.ring, p.ring.holes, y);
    if (ctx.lod === 0 && !p.built) {
      const r = p.ring.ring;
      for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length, dx = r[j] - r[i], dz = r[j + 1] - r[i + 1], l = Math.hypot(dx, dz) || 1, ox = (-dz / l) * 0.35, oz = (dx / l) * 0.35;
        if (!L.land(r[i], r[i + 1])) continue;
        mat(m, M.stone + F_LIFT2 + F_LIFT, 0.9);
        face(m, [r[i] - ox, y + 0.02, r[i + 1] - oz], [r[j] - ox, y + 0.02, r[j + 1] - oz], [r[j] + ox, y + 0.02, r[j + 1] + oz], [r[i] + ox, y + 0.02, r[i + 1] + oz], 0, 1, 0);
      }
    }
  }
}

export function areaStyle(ci: CoverInfo, x: number, z: number): { id: number; tint: number | readonly number[] } | null {
  const c = ci.c, s = c.surface ?? '', h = (hashStr(c.geo) % 1000) / 1000;
  if (c.kind === 'pitch') {
    if (isGrassPitch(c, ci.area)) return null;
    if (/skate/i.test(c.name ?? '')) return { id: M.concrete, tint: 1.1 };
    return { id: M.court, tint: h < 0.4 ? COURT_BLUE : h < 0.8 ? COURT_GREEN : COURT_RED };
  }
  if (c.kind === 'playground') return { id: M.court, tint: h < 0.5 ? [1.6, 1.25, 0.75] : [0.6, 1.1, 1.4] };
  if (c.kind === 'plaza') {
    if (ci.area > 40000) return null;
    if (s === 'wood') return { id: M.timber, tint: [0.9, 1.05, 1.3] };
    if (s === 'asphalt' || s.startsWith('concrete')) return null;
    if (/cobble/.test(s)) return { id: M.sett, tint: 0.95 };
    const zn = zoneAt(x, z);
    return { id: zn === 'core' || zn === 'bay' || zn === 'civic' ? M.granite : zn === 'old' ? M.brick : M.sett, tint: 1 };
  }
  if (c.kind === 'parking' && ci.area < 15000) return { id: M.asphalt, tint: 1.15 };
  if (c.kind === 'cycleway') return { id: M.court, tint: [2, 0.6, 0.47] };
  return null;
}

export interface OBB { cx: number; cz: number; dx: number; dz: number; hl: number; hw: number }
export function obb(r: Flat2): OBB {
  let best = 0, dx = 1, dz = 0;
  for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, ex = r[j] - r[i], ez = r[j + 1] - r[i + 1], l = Math.hypot(ex, ez); if (l > best) { best = l; dx = ex / l; dz = ez / l; } }
  const ext = (ax: number, az: number) => {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (let i = 0; i < r.length; i += 2) { const u = r[i] * ax + r[i + 1] * az, v = -r[i] * az + r[i + 1] * ax; a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); d = Math.max(d, v); }
    return [a, b, c, d];
  };
  let e = ext(dx, dz);
  if (e[3] - e[2] > e[1] - e[0]) { [dx, dz] = [-dz, dx]; e = ext(dx, dz); }
  const u = (e[0] + e[1]) / 2, v = (e[2] + e[3]) / 2;
  return { cx: u * dx - v * dz, cz: u * dz + v * dx, dx, dz, hl: (e[1] - e[0]) / 2, hw: (e[3] - e[2]) / 2 };
}
