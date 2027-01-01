import { hash } from '../kit/geom';
import type { Planting, TileCtx } from '../kit/layer';
import { clearRadius } from './asphalt';
import { BANNERS } from './atlas-cells';
import { LOOKS, modelFor, railFor, styleAt } from './districts';
import { cityMesh, POTS } from './kit-city';
import type { KitChunks } from './kit-chunks';
import { kitMesh } from './kit-models';
import { BED_FROM } from './density';
import { bedMesh, railMesh, railModule, type RailStyle } from './kit-rails';
import type { Pool } from './lights';
import { spanBlocked } from './outside';
import type { Item, Line } from './plan';
import { isKit, isKitLamp, isLamp, LAMPS, KIT_SIZES, LINE_SIZE, sizeOf, targetOf, toWorld } from './specs';
import { lampBanner } from './stops';

type Clearing = NonNullable<Planting['clearances']>[number];


export const isKitLine = (l: Line) => l.k === 'kRail' || l.k === 'kGuard';

function light(ctx: TileCtx, it: Item, y: number, lit: boolean, pool?: Pool, emit?: () => void) {
  if (!lit) return;
  if (isKitLamp(it.k) || (ctx.lod < 2 && it.k === 'kFoot')) emit?.();
  else if (ctx.lod === 0 && it.k === 'kGlow' && ctx.quality !== 'low' && pool) {
    ctx.light({ x: pool.x, y: y + 1.3 + (pool.radius - 6) * 0.15, z: pool.z, color: 0xffc48c, intensity: 1, radius: pool.radius, kind: 'arcade' });
  }
}

/** Draw one kit item. */
export function drawKit(ctx: TileCtx, kit: KitChunks, it: Item, y: number, clearings: Clearing[], race = false, lit = true, pool?: Pool, emit?: () => void) {
  const k = it.k;
  if (!isKit(k)) return;
  const lamp = isKitLamp(k);
  if (!ctx.clear.empty && ctx.clear.blocked(targetOf(k), it.x, it.z, clearRadius(it), y, y + sizeOf(k)[2])) return;
  if (ctx.lod > 0) {
    if (lamp) { ctx.prop({ prop: k === 'kLamp' ? 'furn-curved' : 'furn-curvedTwin', x: it.x, y, z: it.z, heading: it.h }, null); if (ctx.lod === 1) light(ctx, it, y, lit, undefined, emit); }
    else if (k === 'kFoot' && ctx.prop({ prop: 'furn-foot', x: it.x, y, z: it.z, heading: it.h }, null) && ctx.lod === 1) light(ctx, it, y, lit, undefined, emit);
    return;
  }
  if (ctx.quality === 'low' && (k === 'kGlow' || k === 'kBollard') && hash(it.seed, 3) < 0.5) return;
  const v = 0xf0 + Math.floor(hash(it.seed, 5) * 16), tint = (v << 16) | (v << 8) | v;
  kit.add(it.x, y, it.z, it.h, tint, () => kitMesh(k), kitMesh(k, true), sizeOf(k)[2] >= 1.2 || k === 'kBikes', lamp ? cityMesh(k === 'kLamp' ? 'curved' : 'curvedTwin', 2) : k === 'kFoot' ? cityMesh('foot', 2) : undefined, 1, 0, k);
  ctx.note?.({ target: targetOf(k), kind: k, x: it.x, y, z: it.z, heading: it.h, height: sizeOf(k)[2] });
  light(ctx, it, y, lit, pool, emit);
  const [r, half] = KIT_SIZES[k];
  if (lamp) {
    clearings.push({ corridor: [[it.x - 0.5, it.z], [it.x + 0.5, it.z]], halfWidth: 1.8, affects: 'trees' });
    clearings.push({ corridor: [[it.x - 0.2, it.z], [it.x + 0.2, it.z]], halfWidth: 0.6, affects: 'understory' });
    if (k === 'kLamp' && (hash(it.seed, 12) < 0.6 || race)) {
      const h = it.h + Math.PI / 2;
      lampBanner(ctx.mesh('solid:near').place(it.x, y - 1.2, it.z, h), ctx.mesh('furniture').place(it.x, y - 1.2, it.z, h), -1, Math.floor((it.x + it.z + 4000) / 220) % BANNERS);
    }
  } else if (r >= 0.25) {
    // keep shrubs out of the cabinet doors
    const e = Math.max(half, 0.2);
    clearings.push({ corridor: [toWorld(it.x, it.z, it.h, -e, -0.2), toWorld(it.x, it.z, it.h, e, -0.2)], halfWidth: r + 0.5, affects: 'understory' });
  }
}

export type Plant = NonNullable<Planting['plants']>[number];
export type Hedge = NonNullable<Planting['lines']>[number];

/** Draw a planned item with the detailed model of its district. False when clearance removes it. */
export function drawCity(ctx: TileCtx, kit: KitChunks, it: Item, y: number, clearings: Clearing[], plants: Plant[]) {
  const h = sizeOf(it.k)[2];
  if (!ctx.clear.empty && ctx.clear.blocked(targetOf(it.k), it.x, it.z, clearRadius(it), y, y + h)) return false;
  const st = styleAt(ctx.city, it.x, it.z), k = modelFor(it.k, st, it.x, it.z, it.k === 'benchBay' && ctx.city.shoreDist(it.x, it.z, 20) < 20);
  const lamp = isLamp(it.k), v = 0xf0 + Math.floor(hash(it.seed, 5) * 16);
  kit.add(it.x, y, it.z, it.h, (v << 16) | (v << 8) | v, () => cityMesh(k), cityMesh(k, 1), isLamp(it.k) ? LAMPS[it.k].h > 7 : h >= 1.4 && it.k !== 'pots', lamp ? cityMesh(it.k, 2) : undefined, 1, 0, k);
  ctx.note?.({ target: targetOf(it.k), kind: it.k, x: it.x, y, z: it.z, heading: it.h, height: h });
  if (lamp && !it.fixed && (it.k === 'heritage' || it.k === 'lantern' || it.k === 'foot')) clearings.push({ corridor: [[it.x - 0.2, it.z], [it.x + 0.2, it.z]], halfWidth: 0.6, affects: 'understory' });
  const grow = (u: number, w: number, top: number, size: number, i: number) => {
    const [x, z] = toWorld(it.x, it.z, it.h, u, w), L = LOOKS[st].plants;
    plants.push({ species: L[Math.floor(hash(it.seed, 50 + (i >> 1)) * L.length)], position: [x, y + top, z], height: size * (0.85 + hash(it.seed, 60 + i) * 0.3) });
  };
  if (it.k === 'pots') POTS.forEach(([u, w, , t], i) => grow(u, w, t - 0.12, 0.72, i));
  else if (it.k === 'planter') for (let i = 0; i < 4; i++) grow((i - 1.5) * 0.55, (i & 1) * 0.1 - 0.05, 0.42, 0.68, i);
  else if (it.k === 'planterRound') grow(0, 0, 0.48, 0.95, 0);
  else if (it.k === 'cabinet' || it.k === 'cabinetSmall' || it.k === 'hydrant' || it.k === 'bench' || it.k === 'benchBay') {
    const [r, half] = sizeOf(it.k), e = Math.max(half, 0.2);
    clearings.push({ corridor: [toWorld(it.x, it.z, it.h, -e, -0.2), toWorld(it.x, it.z, it.h, e, -0.2)], halfWidth: r + 0.4, affects: 'understory' });
  }
  return true;
}

/** Railing style of a planned line drawn by the kit at LOD0. */
export const cityRail = (ctx: TileCtx, l: Line): RailStyle | null => (ctx.lod ? null : railFor(l.k, styleAt(ctx.city, l.pts[0], l.pts[2])));

export function drawKitLine(ctx: TileCtx, kit: KitChunks, l: Line, y: (i: number) => number, placed: boolean, skip: (i: number) => boolean, clearings: Clearing[], style?: RailStyle, hedges: Hedge[] = []) {
  const k = style ?? (l.k === 'kRail' || l.k === 'kGuard' ? l.k : null);
  if (ctx.lod > 0 || !k) return;
  const paint = style && k === 'kRail' && l.k === 'railDark' ? 0x34383a : undefined;
  const p = l.pts, h = LINE_SIZE[l.k].h, n = p.length / 3 - 1;
  const len = (i: number) => Math.hypot(p[i * 3 + 3] - p[i * 3], p[i * 3 + 5] - p[i * 3 + 2]);
  const live = (i: number) => i >= 0 && i < n && !skip(i * 3) && (placed || ctx.clear.empty || !spanBlocked(ctx.clear, p, i * 3, h));
  /** Length of unbroken run beyond span i, capped where terminals end. */
  const reach = (i: number, d: number) => { let s = 0; for (let j = i + d; s < 4 && live(j); j += d) s += len(j); return s; };
  for (let i = 0; i < n; i++) {
    const a = i * 3, mx = (p[a] + p[a + 3]) / 2, mz = (p[a + 2] + p[a + 5]) / 2, L = len(i);
    if (L < 0.05 || !ctx.owns(mx, mz) || !live(i)) continue;
    const before = reach(i, -1), after = reach(i, 1), y0 = y(a);
    ctx.note?.({ target: 'furniture', kind: l.k, x: p[a], y: y0, z: p[a + 2], heading: Math.atan2(-(p[a + 5] - p[a + 2]), p[a + 3] - p[a]), height: h, to: [p[a + 3], p[a + 5]] });
    const y1 = y(a + 3), n = style ? Math.max(1, Math.ceil(L / 12)) : 1, hd = Math.atan2(-(p[a + 5] - p[a + 2]), p[a + 3] - p[a]), len1 = L / n;
    for (let j = 0; j < n; j++) {
      const t = j / n, span = { L: len1, rise: (y1 - y0) / n, first: !before && !j, last: !after && j === n - 1, before: before + j * len1, after: after + (n - 1 - j) * len1, seed: l.seed + i + j, fine: !style, paint, lean: true };
      const mod = style ? railModule(k, len1, span.first, span.last, paint) : null;
      kit.add(p[a] + (p[a + 3] - p[a]) * t, y0 + (y1 - y0) * t, p[a + 2] + (p[a + 5] - p[a + 2]) * t, hd, 0xffffff, () => mod?.g ?? railMesh(k, span), railMesh(k, { ...span, coarse: true }), false, undefined, mod ? len1 / mod.L : 1, mod ? span.rise / len1 : 0, mod?.key);
    }
    if (l.bed && mz < BED_FROM) {
      const first = !before || (p[a - 1] + p[a + 2]) / 2 >= BED_FROM, last = !after;
      kit.add(p[a], y0, p[a + 2], hd, 0xffffff, () => bedMesh(L, y1 - y0, first, last), bedMesh(L, y1 - y0, first, last, true), false);
      const t0 = first ? Math.min(0.4, 0.6 / L) : 0, t1 = last ? 1 - Math.min(0.4, 0.6 / L) : 1;
      const at = (t: number): [number, number, number] => { const [x, z] = toWorld(p[a], p[a + 2], hd, L * t, 0.92); return [x, y0 + (y1 - y0) * t + 0.16, z]; };
      hedges.push({ species: 'hedge-low', points: [at(t0), at(t1)], opts: { seed: (l.seed + i) & 0xffff } });
    }
    if (style) { clearings.push({ corridor: [[p[a], p[a + 2]], [p[a + 3], p[a + 5]]], halfWidth: 0.3, affects: 'understory' }); continue; }
    // the median here is mown grass around the palisade, turning to planting toward Collyer Quay
    clearings.push({ corridor: [[p[a], p[a + 2]], [p[a + 3], p[a + 5]]], halfWidth: l.k === 'kRail' && mz < -230 ? 1.6 : 0.4, affects: 'understory' });
  }
}
