import { heroReplaces } from '../hero/region';
import { fixture, litFixtures, spread } from '../kit/fixture';
import { surfaceY } from '../kit/footway';
import { hash } from '../kit/geom';
import { setOccupied } from '../kit/occupied';
import type { LayerDef, PropDef, TileCtx } from '../kit/layer';
import { clearRadius, lampRadius, offAsphalt, spansOnAsphalt } from './asphalt';
import { BANNERS, serviceList } from './atlas-cells';
import { buildLine } from './barriers';
import { KitChunks } from './kit-chunks';
import { cityRail, drawCity, drawKit, drawKitLine, isKitLine, type Hedge, type Plant } from './kit-gen';
import { buildLamp, glint } from './lamps';
import { emitLamp } from './aim';
import { crowdOf, glowPools, lampClass, litSet } from './lights';
import { MODELS } from './models';
import { outsideCorridor, shelterBlocked } from './outside';
import { planOf, type Item, type Line } from './plan';
import { modelFor, routeDist, styleAt } from './districts';
import { circuitDist, inBay, shoreGlow } from './space';
import { isKit, isLamp, LAMPS, LINE_SIZE, sizeOf, SIZES, targetOf, toWorld, type LampKind } from './specs';
import { buildPole, buildShelter, lampBanner, poleFaces, taxiFaces, totemFaces } from './stops';

const settled = new WeakSet<Item>();
/** Exact ground height, resolved the first time a tile needs the item. */
function settle(ctx: TileCtx, it: Item) {
  if (it.fixed || settled.has(it)) return it.y;
  settled.add(it);
  if (it.k === 'shelter') {
    // rest on the highest sample under the floor so paving never sinks into the verge
    let y = surfaceY(ctx.city, it.x, it.z);
    for (const u of [-0.4, 0.4]) for (const v of [-0.5, 0.3]) {
      const [x, z] = toWorld(it.x, it.z, it.h, u * it.len!, v * it.depth!);
      const q = surfaceY(ctx.city, x, z);
      if (Math.abs(q - y) < 0.4) y = Math.max(y, q);
    }
    it.y = y;
  } else it.y = surfaceY(ctx.city, it.x, it.z);
  return it.y;
}

const props: PropDef[] = (Object.keys(LAMPS) as LampKind[]).map((k) => ({
  id: 'furn-' + k, radius: lampRadius(k), height: LAMPS[k].h, maxLod: 2,
  build: (m, lod) => buildLamp(m, k, lod),
}));
props.push({ id: 'furn-busPole', radius: SIZES.busPole[0], height: SIZES.busPole[2], build: buildPole }, ...MODELS);

const heightened = new WeakSet<Line>();
const heightOf = (ctx: TileCtx, l: Line) => {
  if (ctx.lod > 0) return (i: number) => l.pts[i + 1];
  if (!heightened.has(l)) { heightened.add(l); for (let i = 0; i < l.pts.length; i += 3) l.pts[i + 1] = surfaceY(ctx.city, l.pts[i], l.pts[i + 2]); }
  return (i: number) => l.pts[i + 1];
};

function hidden(ctx: TileCtx, it: { geo?: string; st?: number }) {
  if (ctx.clear.empty) return false;
  return (!!it.geo && ctx.clear.isReplaced(it.geo)) || (it.st !== undefined && ctx.clear.skipped(ctx.city.data.structures[it.st]));
}

function lengthIn(ctx: TileCtx, l: Line) {
  let m = 0;
  for (let i = 3; i < l.pts.length; i += 3) {
    const p = l.pts;
    if (ctx.owns((p[i] + p[i - 3]) / 2, (p[i + 2] + p[i - 1]) / 2)) m += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]);
  }
  return m;
}

const SHORE_COLS = [0xffb868, 0xffd8a8, 0xfff0e0, 0xcfe4ff, 0xff9a70];
/** Distant waterfront light, clustered and mixed in colour where the shore is lively. */
function shoreGlint(ctx: TileCtx, it: Item) {
  const g = shoreGlow(it.x, it.z), cluster = hash(Math.floor(it.x / 45) * 131 + Math.floor(it.z / 45), 5), v = hash(it.seed, 21);
  if (v > g * (0.7 + cluster)) return;
  const col = g > 0.8 ? SHORE_COLS[Math.floor(hash(it.seed, 22) * SHORE_COLS.length)] : SHORE_COLS[v < 0.3 ? 0 : 1];
  glint(ctx.mesh().reset(), it.x, it.y + 1.4 + hash(it.seed, 23) * 2.5 * g, it.z, 0.45 + 0.6 * g * (0.4 + 0.6 * hash(it.seed, 24)), col, 4 + 4 * g);
}

const layer: LayerDef = {
  id: 'furniture',
  props,
  init(city) { const { space, items } = planOf(city); setOccupied(city, { hits: (x, z, r) => space.used.hits(x, z, r, city.ground(x, z)), posts: items.filter((it) => it.k === 'glowPost') }); },
  build(ctx) {
    const plan = planOf(ctx.city), { lod } = ctx;
    let items = plan.index.query(ctx.rect).filter((it) => ctx.owns(it.x, it.z));
    const moved = ctx.clear.empty ? null : outsideCorridor(ctx.clear, plan);
    const extra = moved ? moved.index.query(ctx.rect).filter((it) => ctx.owns(it.x, it.z)) : [];
    const fresh = new Set(extra);
    if (extra.length) items = items.concat(extra);
    const bay = inBay((ctx.rect.minX + ctx.rect.maxX) / 2, (ctx.rect.minZ + ctx.rect.maxZ) / 2);
    const low = ctx.quality === 'low' || (ctx.quality === 'medium' && items.length > 160);
    const clearings: { corridor: [number, number][]; halfWidth: number; affects: 'all' | 'trees' | 'understory' }[] = [];
    const plants: Plant[] = [], hedges: Hedge[] = [], lit = litSet(plan.items), litMoved = moved && litSet(moved.items);
    // lamps a race corridor removed do not crowd the ones left standing
    const crowd = lod > 1 ? null : moved ? crowdOf(moved, () => [...plan.items.filter((i) => lampClass(i.k) && !hidden(ctx, i) && !ctx.clear.blocked('lamps', i.x, i.z, clearRadius(i), i.y, i.y + sizeOf(i.k)[2])), ...moved.items]) : crowdOf(plan.items, () => plan.items);
    const pool = (src: Item) => glowPools(fresh.has(src) ? moved!.items : plan.items).get(src);
    const kit = new KitChunks(ctx.quality), race = !ctx.clear.empty && ctx.clear.zones.some((z) => z.source === 'track');
    for (const src of items) {
      if (hidden(ctx, src) || heroReplaces(src)) continue;
      const it = lod === 0 && !fresh.has(src) ? offAsphalt(plan, src) : src;
      if (!it) continue;
      const on = (fresh.has(src) ? litMoved! : lit).has(src);
      if (isKit(it.k)) {
        if (lod === 1 && it.shore && !ctx.clear.blocked(targetOf(it.k), it.x, it.z, 0.3, it.y, it.y + 5)) shoreGlint(ctx, it);
        drawKit(ctx, kit, it, lod === 0 ? settle(ctx, it) : it.y, clearings, race, on, on && it.k === 'kGlow' ? pool(src) : undefined, crowd && on && lampClass(it.k) ? () => emitLamp(ctx, plan.space, crowd, src, it, it.k, lod === 0 ? settle(ctx, it) : it.y) : undefined);
      } else if (isLamp(it.k)) {
        // distant lamps keep the approximate height; their bases are buried
        const L = LAMPS[it.k], y = lod === 0 ? settle(ctx, it) : it.y;
        if (lod === 0 ? !drawCity(ctx, kit, it, y, clearings, plants) : !ctx.prop({ prop: 'furn-' + it.k, x: it.x, y, z: it.z, heading: it.h }, 'lamps')) continue;
        const pedestrian = L.h < 5 || it.k === 'promenade';
        // keep tree trunks off the column
        if (lod === 0 && (bay || routeDist(it.x, it.z) < 40) && !pedestrian && !it.fixed) clearings.push({ corridor: [[it.x - 0.5, it.z], [it.x + 0.5, it.z]], halfWidth: 1.8, affects: 'trees' });
        // every lamp drawn near or in the middle distance lights the ground under it
        if (crowd && on) {
          emitLamp(ctx, plan.space, crowd, src, it, lod === 0 ? modelFor(it.k, styleAt(ctx.city, it.x, it.z), it.x, it.z) : it.k, y);
          if (it.shore && lod === 1 && !ctx.clear.blocked('lamps', it.x, it.z, 0.3, y, y + 5)) shoreGlint(ctx, it);
        }
        if (lod === 0 && !it.fixed && L.arms === 1 && !pedestrian && (fresh.has(it) || ((circuitDist(it.x, it.z) < 40 || routeDist(it.x, it.z) < 30) && hash(it.seed, 12) < 0.6))) {
          // square to the traffic, over the footway
          const r = it.h + Math.PI / 2;
          lampBanner(ctx.mesh('solid:near').place(it.x, y, it.z, r), ctx.mesh('furniture').place(it.x, y, it.z, r), -1, Math.floor((it.x + it.z + 4000) / 220) % BANNERS);
        }
      } else if (it.k === 'shelter') {
        const y = lod === 2 ? it.y : settle(ctx, it), len = it.len!, D = it.depth!;
        if (!ctx.clear.empty && shelterBlocked(ctx.clear, it, it.x, it.z, it.h, y)) continue;
        const m = ctx.mesh().place(it.x, y, it.z, it.h);
        const d = lod === 0 ? ctx.mesh('solid:near').place(it.x, y, it.z, it.h) : m;
        const t = lod === 0 ? ctx.mesh('furniture').place(it.x, y, it.z, it.h) : null;
        buildShelter(m, d, t, it, lod, low);
        ctx.note?.({ target: 'furniture', kind: 'shelter', x: it.x, y, z: it.z, heading: it.h, height: 3.4 });
        if (lod < 2 && litFixtures(ctx)) for (const t of spread(len, 9)) {
          const [x, z] = toWorld(it.x, it.z, it.h, (t - 0.5) * len, -0.6);
          fixture(ctx, x, y + 2.6, z, 0xfff0dc, 11, 1.2);
        }
        if (lod === 0) {
          const [x, z] = toWorld(it.x, it.z, it.h, 0, -0.6);
          if (!litFixtures(ctx)) ctx.light({ x, y: y + 2.6, z, color: 0xfff0dc, intensity: 1, radius: 10, kind: 'arcade' });
          clearings.push({ corridor: [toWorld(it.x, it.z, it.h, -len / 2, 0), toWorld(it.x, it.z, it.h, len / 2 + 1.5, 0)], halfWidth: D / 2 + 1.2, affects: 'all' });
        }
      } else if (lod === 1 && it.shore && !ctx.clear.blocked('furniture', it.x, it.z, 0.2, it.y, it.y + 1)) {
        shoreGlint(ctx, it);
      } else if (lod === 0 || (lod === 1 && (it.k === 'busPole' || it.k === 'taxi'))) {
        if (ctx.quality === 'low' && it.k === 'bollard' && (Math.round(it.x) & 1)) continue;
        const y = lod === 0 ? settle(ctx, it) : it.y;
        if (lod === 0 ? !drawCity(ctx, kit, it, y, clearings, plants) : !ctx.prop({ prop: 'furn-' + it.k, x: it.x, y, z: it.z, heading: it.h }, 'furniture')) continue;
        const q = lod === 0 && on && it.k === 'glowPost' && ctx.quality !== 'low' ? pool(src) : undefined;
        if (q) ctx.light({ x: q.x, y: y + 1.3 + (q.radius - 6) * 0.15, z: q.z, color: 0xffc48c, intensity: 1, radius: q.radius, kind: 'arcade' });
        if (lod === 0 && it.k === 'busPole') {
          const tiles = ctx.city.memo('furniture.svc', () => new Map(serviceList(plan.signs).map((v, i) => [v, i])));
          poleFaces(ctx.mesh('furniture').place(it.x, y, it.z, it.h), it, plan.signs[it.sign ?? -1]?.services ?? [], tiles);
        } else if (lod === 0 && it.k === 'totem') totemFaces(ctx.mesh('furniture').place(it.x, y, it.z, it.h), it);
        else if (lod === 0 && it.k === 'taxi') taxiFaces(ctx.mesh('furniture').place(it.x, y, it.z, it.h), it);
      }
    }
    let lines = plan.lineIndex.query(ctx.rect).filter((l) => !hidden(ctx, l));
    if (moved) lines = lines.concat(moved.lineIndex.query(ctx.rect));
    // keep railings inside a fixed share of the tile budget
    let metres = 0;
    if (lod === 0) for (const l of lines) if (LINE_SIZE[l.k].h < 2.2 && !isKitLine(l)) metres += lengthIn(ctx, l);
    const budget = ctx.quality === 'low' ? 5000 : ctx.quality === 'medium' ? 11000 : 15000 * (bay ? 1.4 : 1);
    const lean = Math.max(1, (metres * 20 - budget * 0.4) / (budget * 0.6));
    for (const l of lines) {
      const placed = !!moved?.lineSet.has(l), p = l.pts, skip = spansOnAsphalt(plan, l);
      // a pedestrian railing just outside the race barrier would double it
      const near = (l.k === 'rail' || l.k === 'railDark') && moved?.beside;
      const cut = near ? (i: number) => skip(i) || near((p[i] + p[i + 3]) / 2, p[i + 1], (p[i + 2] + p[i + 5]) / 2, 4) : skip;
      if (isKitLine(l)) drawKitLine(ctx, kit, l, heightOf(ctx, l), placed, skip, clearings, undefined, hedges);
      else {
        const style = cityRail(ctx, l);
        if (style) drawKitLine(ctx, kit, l, heightOf(ctx, l), placed, cut, clearings, style);
        else buildLine(ctx, l, heightOf(ctx, l), lean, placed, cut);
      }
    }
    if (clearings.length || plants.length) ctx.plant({ clearances: clearings, ...(plants.length ? { plants } : {}), ...(hedges.length ? { lines: hedges } : {}) });
    const chunks = kit.build();
    if (chunks) ctx.emit(chunks);
  },
};
export default layer;
