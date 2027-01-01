import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { addLights, env, type LocalLightDesc } from '../../../../render/lighting/shared';
import { clearanceMask, type Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import { loadCatalogue } from '../../../buildings/hero/catalogue';
import type { CrowdsService } from '../../../crowds/api';
import { landmarkIndex } from '../../../landmarks/_kit/api';
import { handMarket, keepStock } from '../../../trackside/it/chinatown-d/hand';
import { handBanda, keepBanda } from '../../../trackside/it/maxwell-rails/hand';
import type { Trackside } from '../../../trackside/types';
import { plant, trunksNear } from '../../../vegetation/core/api';
import { CIRCUIT, SYSTEM } from '../plan';
import { ROWS, SAGO_IDS, STRETCH, buildChinatown, type Probe } from './chinatown';
import { addCover } from '../sunshade';
import { COVER, roofCover } from './structures';
import { G, mergeBufs, type V } from './geo';
import { finishDress, localGrade, occlusionOf, placeSpectators } from '../realism';
import { pavedRoad } from './paving';
import { dressMaterial, glassMaterial, loadKit, roadMaterial, shadeMaterial } from './material';
import { Cutter, bakeRoad, roadGeometry } from './road';
import { LightField, Route, Site } from './site';
import { buildGeneric } from './generic';
import { pinnacle } from './skyline';
import { REPLACES, buildComplex, complexMode, type Complex, type Host } from '../../sky/maxwell-5/build';

const OWNER = `${SYSTEM}:dress`;

/** What the dressing hands to the planting on the same stretch. */
export interface Share { s0: number; s1: number; regrow: boolean }
export interface Dressed { share: Share; update(): void; dispose(): void; stats: Record<string, number> }

export function stretchFor(id: string, t: Track): { s0: number; s1: number; authored: boolean } | null {
  if (id === STRETCH.track) return { ...STRETCH, authored: true };
  const g = CIRCUIT[id]; if (!g) return null;
  const s = t.locateOn(0, g[0], 5, g[1]).s;
  return { s0: Math.max(0, s - 40), s1: Math.min(t.data.paths[0].length - 5, s + 260), authored: false };
}

export async function buildDressing(race: RaceSession, ctx: WorldContext, track: Track): Promise<Dressed | null> {
  const st = stretchFor(race.track.def.id, track); if (!st) return null;
  const t0 = performance.now();
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium', top = tier === 'ultra' || tier === 'cinematic';
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  if (st.authored && !ts?.cut) return null;
  const [kit, heroes] = await Promise.all([loadKit(ctx.renderer, ctx.quality.level), loadCatalogue()]);
  const R = new Route(track, st.s0, st.s1), site = new Site(R, kit.rects, hi);
  if (st.authored) kit.tune.value.set(1.35, 1.6, 1.1, 1);
  const root = new THREE.Group(); root.name = OWNER;
  const undo: (() => void)[] = [() => kit.dispose()];
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const mask = clearanceMask(track);
  const roads = ctx.world.services.get('roads') as { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null; isWater?(x: number, z: number): boolean } | undefined;
  const deck = (x: number, z: number) => { const l = R.loc(x, z), h = roads?.surfaceAt?.(x, z, l.y); return h && h.kind !== 'water' && Math.abs(h.y - l.y) < 1.5 ? h.y : null; };
  const ground = (x: number, z: number) => (st.authored ? ctx.world.groundHeight(x, z) : deck(x, z) ?? R.loc(x, z).y);

  // Region covered.
  const box = new THREE.Box3(); const line: [number, number][] = [];
  for (let s = st.s0; s <= st.s1; s += 5) { const p = R.p(s, 0); box.expandByPoint(new THREE.Vector3(...p)); line.push([p[0], p[2]]); }
  box.expandByScalar(45);
  const mid = (st.s0 + st.s1) / 2;
  const within = (x: number, z: number, reach: number, pad = 0) => { const l = R.loc(x, z); return l.s > st.s0 + pad && l.s < st.s1 - pad && l.outside < reach ? l : null; };

  // Retire the buildings our rows replace. Rows that authored buildings already cover stay as they are.
  const hidden = new Set<string>(), kept = new Set<number>();
  if (st.authored && blds) {
    const hero = new Set(heroes.flatMap((h) => h.replaces)), c = R.p(770, 0), rows = ROWS.map(() => [] as string[]);
    for (const b of blds.buildingsNear(c[0], c[2], 120)) {
      if (b.kit !== 'shophouse' || b.height > 20) continue;
      const l = R.loc(b.centroid[0], b.centroid[1]);
      const near = Math.min(...b.footprint.map((p) => R.loc(p[0], p[1]).outside));
      if (near >= 12) continue;
      const i = ROWS.findIndex((w) => Math.sign(l.offset) === w[2] && l.s > w[0] && l.s < w[1] + 2);
      if (i >= 0 && (b.footprint.length <= 5 || hero.has(b.id))) rows[i].push(b.id);
    }
    rows.forEach((ids, i) => { if (ids.some((id) => hero.has(id))) kept.add(i); else ids.forEach((id) => hidden.add(id)); });
    for (const id of SAGO_IDS) if (blds.getBuilding(id)) hidden.add(id);
    for (const id of hidden) blds.setBuildingOverride(id, { hideVisual: true });
    undo.push(() => { for (const id of hidden) blds.setBuildingOverride(id, null); });
  }
  const gone = new Set(track.data.clearance?.overrides?.flatMap((o) => (o.action === 'suppress' ? o.ids ?? [] : [])) ?? []);
  const standing = (x: number, z: number) => { const b = blds?.buildingAt(x, z); return !!b && !(st.authored && (gone.has(b.id) || hidden.has(b.id))); };
  const blocked = (x: number, z: number) => standing(x, z) || mask.distance(x, z, 3) < 0.3 || (!st.authored && deck(x, z) === null);
  const freeCache = new Map<number, number>();
  const c0 = R.p(mid, 0), reach = (st.s1 - st.s0) / 2 + 60;
  const trunks = st.authored ? [] : trunksNear(c0[0], c0[2], reach);
  const feet = st.authored ? [] : (ts?.footprints ?? []).filter((f) => Math.hypot(f.x - c0[0], f.z - c0[2]) < reach);
  const probe: Probe = {
    blocked, ground,
    kept: (i) => kept.has(i),
    hero: (id) => (blds ? heroes.find((h) => h.id === id || h.replaces.includes(id))?.ground : undefined),
    taken: st.authored ? undefined : (x, z, r) => trunks.some((q) => Math.hypot(q.x - x, q.z - z) < r + q.radius + 1) || feet.some((f) => Math.hypot(f.x - x, f.z - z) < r + f.r),
    free(s, side, max) {
      const k = Math.round(s) * 2 + (side > 0 ? 1 : 0); let v = freeCache.get(k);
      if (v === undefined) { v = 45; for (let e = 0.8; e < 45; e += 0.75) { const p = R.out(Math.round(s), side, e); if (blocked(p[0], p[2])) { v = e; break; } } freeCache.set(k, v); }
      return Math.min(v, max);
    },
  };

  // A rebuilt Chinatown Complex takes over the frontage but keeps its lamps and people.
  const mode = st.authored && blds?.getBuilding(REPLACES[0]) && probe.hero?.(REPLACES[0]) === undefined ? complexMode(ctx, race) : 'off';
  const former = mode === 'off' ? undefined : new Site(R, kit.rects, hi);
  probe.complex = former;
  let over: V[] = [];
  if (st.authored) over = buildChinatown(site, probe); else buildGeneric(site, probe);
  const formerBufs = former ? [...former.chunks.values()].map((c) => c.g.b) : [];

  // Clear what stood here before.
  const cutter = new Cutter(); undo.push(() => cutter.restore());
  if (ts?.cut && st.authored) {
    undo.push(ts.cut({ layers: ['solid', 'detail', 'sign', 'fence', 'shade'], box, hit: (x, _y, z) => { const l = within(x, z, 16, 1); return !!l && !(l.offset > 0 && l.s > 921); } }));
    undo.push(ts.cut({ layers: ['road', 'overlay', 'decal'], box, hit: (x, _y, z) => { const l = within(x, z, 8, 3); return !!l && l.s <= STRETCH.road - 3 && (l.outside < 0.5 || l.s >= 915); } }));
    ts.dropSpectators?.((a) => a.s0 > st.s0 && a.s1 < st.s1);
  }
  if (st.authored) {
    const y = R.p(mid, 0)[1];
    ctx.exclusions.addMask(OWNER, { corridor: { path: line, halfWidth: 22 }, appliesTo: ['props', 'vegetation'], minY: y - 3, maxY: y + 30 });
    // Press the city's raised footway below our paving.
    const ring: [number, number][] = [], at = (s: number, side: number) => { const p = R.p(s, side * (R.hw(s) + 0.1)); ring.push([p[0], p[2]]); };
    for (let s = st.s0 + 2; s <= STRETCH.road - 2; s += 3) at(s, 1);
    for (let s = st.s0 + 2 + 3 * Math.floor((STRETCH.road - st.s0 - 4) / 3); s >= st.s0 + 2; s -= 3) at(s, -1);
    ctx.exclusions.addMask(OWNER, { ring, appliesTo: ['cover'], minY: y - 2, maxY: y + 2 });
    undo.push(() => ctx.exclusions.removeOwner(OWNER));
  }

  // Bake and assemble.
  const field = new LightField(site.lamps, st.authored ? [0.02, 0.018, 0.016] : [0.04, 0.04, 0.05]);
  const mat = dressMaterial(kit, !hi, !st.authored); undo.push(() => mat.dispose());
  if (st.authored) {
    finishDress(mat, { floor: R.p(mid, 0)[1], fill: 0.78, sun: 1.2 });
    undo.push(localGrade(ctx, line, { dusk: { warmth: -1, saturation: 0.92, contrast: 1.08 }, night: { warmth: -0.4 }, day: { contrast: 1.18, warmth: -0.3 } }));
  }
  const parts: { m: THREE.Mesh; far: number }[] = [];
  let tris = 0;
  const glass = [...site.chunks.values()].filter((c) => c.layer === 'glass' && c.g.b.tris);
  if (glass.length) { const gm = glassMaterial(kit), m = new THREE.Mesh(mergeBufs(glass.map((c) => c.g.b)).geometry(), gm); m.name = 'dress-glass'; m.renderOrder = 3; root.add(m); undo.push(() => gm.dispose()); }
  const chunks = [...site.chunks.values()].filter((c) => c.g.b.tris && c.layer !== 'glass');
  const occ = st.authored ? occlusionOf([...chunks.filter((c) => c.layer !== 'ground' && c.layer !== 'overhead').map((c) => c.g.b), ...formerBufs], ground, { cell: hi ? 0.5 : 0.75 }) : null;
  const stock = st.authored ? handMarket(chunks, { site, kit, owner: OWNER, former: formerBufs, solid: standing, ground, hero: (id) => probe.hero?.(id) }) : [];
  const banda = st.authored ? handBanda(chunks, R, ctx.params.raw) : null;
  if (!hi && chunks.length > 1) {
    // One draw for the whole stretch on the cheaper tier.
    const all = new G(); all.b = mergeBufs(chunks.map((c) => c.g.b)); chunks.splice(0, chunks.length, { layer: 'facade', g: all });
  }
  for (const { layer, g } of chunks) {
    field.bake(g.b); tris += g.b.tris;
    occ?.apply([g.b], 0.75);
    const m = new THREE.Mesh(g.b.geometry(), mat); m.name = `dress-${layer}`; m.matrixAutoUpdate = false;
    m.castShadow = !!ctx.quality.shadows && (hi ? (top ? layer !== 'ground' && layer !== 'detail' && layer !== 'overhead' : layer === 'facade') : st.authored); m.receiveShadow = true;
    if (layer === 'facade' || layer === 'overhead') m.userData.shadowAlways = true; else m.userData.shadowCascades = 2;
    root.add(m); parts.push({ m, far: layer === 'detail' ? (hi ? 110 : 70) : layer === 'props' ? (hi ? 220 : 130) : 450 });
  }
  if (stock.length) { const b = mergeBufs(stock.map((c) => c.g.b)); field.bake(b); occ?.apply([b], 0.75); keepStock(root, b, mat); }
  if (banda) { field.bake(banda); occ?.apply([banda], 0.75); undo.push(keepBanda(root, banda, mat, !!ctx.quality.shadows && !hi)); }
  let complex: Complex | null = null;
  if (former && blds) {
    const host: Host = { ctx, blds, root, mat, rects: kit.rects, hi, field };
    if (mode === 'swap') { for (const b of formerBufs) field.bake(b); occ?.apply(formerBufs, 0.75); host.old = formerBufs; }
    try { complex = buildComplex(host); } catch (e) {
      console.warn('[sky-maxwell-5] disabled:', e);
      for (const b of formerBufs) { field.bake(b); const m = new THREE.Mesh(b.geometry(), mat); m.receiveShadow = true; root.add(m); }
    }
    if (complex) undo.push(() => complex?.dispose());
    // Lets a capture session swap variants in place.
    if (mode === 'swap') (window as unknown as Record<string, unknown>).__maxwell2 = { host, live: complex };
  }
  if (st.authored) {
    // Keep the kerbs from glowing: ease the spill off toward the edges.
    const maps = bakeRoad(site, field, STRETCH.road, COVER, (s, d) => 0.8 - 0.45 * THREE.MathUtils.smoothstep(Math.abs(d) / R.hw(s), 0.3, 1.1)), rm = pavedRoad(roadMaterial(kit, maps, !hi));
    const m = new THREE.Mesh(roadGeometry(new Route(track, st.s0, STRETCH.road)), rm); m.name = 'dress-road'; m.receiveShadow = true; m.matrixAutoUpdate = false;
    root.add(m); undo.push(() => { maps.light.dispose(); rm.dispose(); });
  }
  // The glass roof softens the sun on everything beneath it.
  const cover = st.authored ? addCover('smith-street-roof', roofCover(), R.p(750, 0)[1]) : null;
  if (cover) undo.push(cover.release);
  if (site.shade.b.tris) {
    const sm = shadeMaterial(), m = new THREE.Mesh(site.shade.b.geometry(), sm); m.name = 'dress-shade'; m.renderOrder = 2; root.add(m); undo.push(() => sm.dispose());
  }
  if (st.authored && blds && !landmarkIndex.get('pinnacle-duxton')) { const u = pinnacle(blds, root); if (u) undo.push(u); }

  // A thinned set of real lights for karts, people and neighbours.
  if (st.authored && hi) {
    const lights: LocalLightDesc[] = [], gap = 9; let last = -1e9;
    const sorted = site.lamps.filter((l) => l.k >= 7).map((l) => ({ l, s: R.loc(l.p[0], l.p[2]).s })).sort((a, b) => a.s - b.s);
    for (const { l, s } of sorted) {
      if (s - last < gap) continue; last = s;
      lights.push({ position: { x: l.p[0], y: Math.max(l.p[1], ground(l.p[0], l.p[2]) + 3.5), z: l.p[2] }, color: new THREE.Color(l.c[0], l.c[1], l.c[2]), preset: 'shop', intensity: 16, range: 16, ownerBaked: true });
    }
    if (lights.length) undo.push(addLights(lights));
  }

  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds) {
    const ring: [number, number][] = [];
    for (let s = st.s0; s <= st.s1; s += 10) { const p = R.p(s, 30); ring.push([p[0], p[2]]); }
    for (let s = st.s1; s >= st.s0; s -= 10) { const p = R.p(s, -30); ring.push([p[0], p[2]]); }
    undo.push(crowds.suppress(OWNER, { ring }));
    const n = Math.round(site.people.length * (top ? 0.85 : hi ? 0.7 : 0.5));
    if (n) { const h = crowds.place({ id: OWNER + ':street', owner: 'lookdev', count: n, style: st.authored ? 'tourist' : 'spectator', inRaces: true, radius: 160, spots: site.people }); if (h) undo.push(() => h.release()); }
    if (site.guests.length) { const h = crowds.place({ id: OWNER + ':guests', owner: 'lookdev', count: site.guests.length, fixedCount: true, style: 'tourist', inRaces: true, radius: 120, spots: site.guests }); if (h) undo.push(() => h.release()); }
    if (site.fans.length && st.authored) undo.push(placeSpectators(crowds, OWNER + ':fans', site.fans, { lights: over, color: 0xffe8d8, intensity: 18 }));
    else if (site.fans.length) { const h = crowds.place({ id: OWNER + ':fans', owner: 'lookdev', count: Math.round(site.fans.length * (hi ? 1 : 0.6)), style: 'spectator', inRaces: true, radius: 180, spots: site.fans }); if (h) undo.push(() => h.release()); }
    if (site.indoor.length && top) { const h = crowds.place({ id: OWNER + ':inside', owner: 'lookdev', count: Math.round(site.indoor.length * 0.6), style: 'hawker', indoor: true, inRaces: true, radius: 100, spots: site.indoor, lighting: { indoor: 0.9, skyVis: 0.3, irradiance: [1.6, 1.3, 1.0] } }); if (h) undo.push(() => h.release()); }
  }
  if (site.plants.length) { const h = plant(site.plants); undo.push(() => h.remove()); }
  const share: Share = { s0: st.s0, s1: st.s1, regrow: !st.authored };

  race.root.add(root);
  const stats = { tris, meshes: root.children.length, hidden: hidden.size, kept: kept.size, lamps: site.lamps.length, people: site.people.length + site.indoor.length + site.fans.length + site.guests.length, texMB: Math.round(kit.bytes / 1e6), buildMs: Math.round(performance.now() - t0) };
  if (complex) for (const [k, v] of Object.entries(complex.stats)) (stats as Record<string, number>)[`complex_${k}`] = v;
  // City paint and wear stream in with their tiles and are pulled toward the camera, so clear them as they arrive.
  const seen = new WeakSet<THREE.BufferGeometry>(); let tick = 0;
  const clearPaint = () => {
    const grp = ctx.cityRoot.getObjectByName('roads'); if (!grp) return;
    grp.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || seen.has(m.geometry) || !/^roads:(markings|wear)/.test(m.name)) return;
      seen.add(m.geometry);
      cutter.cut(m, box, (x, y, z) => { if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) return false; const l = within(x, z, 14, 3); return !!l && Math.abs(y - l.y) < 2; }, true);
    });
  };
  const paint = st.authored;
  if (paint) clearPaint();
  const update = () => {
    if (paint && tick++ % 20 === 0) clearPaint();
    const on = THREE.MathUtils.smoothstep(env.night, 0.05, 0.5);
    kit.env.value.set(on, 1 / Math.max(0.2, env.baseExposure), env.time, st.authored ? 0.06 : 0.4);
    cover?.update(env.lightDir, on < 0.5);
    const c = ctx.camera.position;
    complex?.update();
    for (const p of parts) { const b = p.m.geometry.boundingSphere!; p.m.visible = b.center.distanceTo(c) - b.radius < p.far; }
  };
  update();
  return {
    share, update, stats,
    dispose() {
      root.removeFromParent();
      root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      for (const u of undo.splice(0).reverse()) u();
    },
  };
}
