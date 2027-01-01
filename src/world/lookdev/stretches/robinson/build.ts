import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { addLights, env, type LocalLightDesc } from '../../../../render/lighting/shared';
import { rampHeight, type Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdsService } from '../../../crowds/api';
import type { SpectatorArea, Trackside } from '../../../trackside/types';
import { FLAG as EDGES, openOf } from '../../../trackside/it/mccallum-edges/flag';
import { mccallumEdges } from '../../../trackside/it/mccallum-edges/open';
import { fixStock, stock as stuntStock, stuntsDev, stuntsOwn } from '../../../trackside/it/stunts/flag';
import { addClearance, plant, plantLine } from '../../../vegetation/core/api';
import type { Stretch } from '../../stretch/build';
import { G, mergeBufs } from '../../stretch/dress/geo';
import { dressMaterial, shadeMaterial } from '../../stretch/dress/material';
import { Cutter, roadGeometry } from '../../stretch/dress/road';
import { LightField, Route, Site } from '../../stretch/dress/site';
import { dressRobinson, prepare } from '../../../roads/iterate/southbridge-bake/build';
import { loadStreetKit } from './kit';
import { ROAD_END, S0, S1, SYSTEM, WALKS } from './plan';
import { bakeLight, streetMaterial } from './road';
import { KERB, buildStreet, type Probe } from './street';

const OWNER = 'lookdev:robinson';

export async function buildRobinson(ctx: WorldContext, race: RaceSession, track: Track): Promise<Stretch | null> {
  const t0 = performance.now();
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  if (!ts?.cut) return null;
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium', top = tier === 'ultra' || tier === 'cinematic';
  const kit = await loadStreetKit(ctx.renderer, ctx.quality.level);
  const undo: (() => void)[] = [() => kit.dispose()];
  const R = new Route(track, S0, S1), site = new Site(R, kit.rects, hi);
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;

  const box = new THREE.Box3(), line: [number, number][] = [];
  for (let s = S0; s <= S1; s += 5) { const p = R.p(s, 0); box.expandByPoint(new THREE.Vector3(...p)); line.push([p[0], p[2]]); }
  box.expandByScalar(30);
  const y0 = R.p(S0, 0)[1];
  // Coarse nearest-sample grid, so per-triangle lookups stay local.
  const grid = new Map<number, number>(), key = (x: number, z: number) => (Math.floor(x / 8) + 2048) * 4096 + Math.floor(z / 8) + 2048;
  for (let x = box.min.x; x <= box.max.x + 8; x += 8) for (let z = box.min.z; z <= box.max.z + 8; z += 8) {
    let best = 1e9, at = -1;
    line.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < best) { best = d; at = S0 + i * 5; } });
    if (best < 40) grid.set(key(x, z), at);
  }
  const within = (x: number, z: number, reach: number, a = S0, b = S1) => { const n = grid.get(key(x, z)); if (n === undefined) return null; const l = R.loc(x, z, n); return l.s >= a && l.s <= b && l.outside < reach ? l : null; };

  const cache = new Map<number, number>();
  const free = (s: number, side: number) => {
    const q = Math.round(s), k = q * 2 + (side > 0 ? 1 : 0); let v = cache.get(k);
    if (v === undefined) {
      v = 14;
      for (let e = 0.25; e < 14; e += 0.25) { const p = R.out(q, side, e); const b = blds?.buildingAt(p[0], p[2], y0 + 1); if (b && !b.excluded) { v = e; break; } }
      cache.set(k, v);
    }
    return v;
  };
  const wall = track.data.wallRides.find((w) => w.path === 0 && w.s0 > S0 && w.s1 < S1);
  const ramp = wall && track.data.ramps.find((m) => m.path === 0 && Math.abs(m.s - wall.s0) < 2);
  const main = track.data.paths[0].id;
  const ours = (a: SpectatorArea) => a.path === main && a.s0 >= S0 - 5 && a.s1 <= S1 + 5;
  // Arcades behind the building line give spectators more room.
  const deep = new Map<number, number>();
  const room = (s: number, side: number) => {
    const d = free(s, side), q = Math.round(s), k = q * 2 + (side > 0 ? 1 : 0); let v = deep.get(k);
    if (v === undefined) {
      v = d;
      if (blds && d < 6) {
        const p = R.out(q, side, d + 0.3), b = blds.buildingAt(p[0], p[2], y0 + 1);
        const f = b && blds.frontages(b.id).find((f) => f.recess > 1 && Math.hypot(f.center[0] - p[0], f.center[2] - p[2]) < f.width / 2 + 0.5);
        if (f) v = d + f.recess - 0.3;
      }
      deep.set(k, v);
    }
    return v;
  };

  const probe: Probe = {
    free, room,
    front(s, side) {
      const d = free(s, side); if (d >= 14) return null;
      return { f: R.face(s, side, d + 0.1, KERB), w: 8 };
    },
    wall: wall ? { s0: wall.s0, s1: wall.s1, h: wall.height } : null,
    ramp: ramp ? { s0: ramp.s - ramp.length, s1: ramp.s, d: ramp.offset, hw: ramp.width / 2, bl: ramp.bevelL ?? 0, br: ramp.bevelR ?? 0, at: (u, x) => rampHeight(ramp, u, x) } : null,
  };
  const fix = fixStock(track.data.id);
  if ((stuntsOwn(track.data.id) && fix !== 'keep') || stuntsDev(track.data.id)) { probe.stunt = new G(); probe.stunt.q = hi ? 1 : 0.55; }
  const bake = await prepare(ctx); probe.baked = !!bake; probe.edge = bake?.edge;
  const mode = openOf(ctx.params.raw.get(EDGES)), edges = mode ? mccallumEdges(site, mode) : null;
  probe.event = edges?.pen;
  const D = buildStreet(site, probe);
  edges?.merge();
  const baked = bake && dressRobinson(bake, ctx, site, root, D, room);
  if (baked) undo.push(baked.dispose);

  const cuts: Parameters<NonNullable<Trackside['cut']>>[0][] = [], cut = (c: (typeof cuts)[number]) => { cuts.push(c); };
  // Clear the kit's dressing. Working on layers keeps this valid for any restyling of the kit.
  cut(({ layers: ['solid', 'detail', 'sign', 'fence', 'shade'], box, hit: (x, _y, z) => !!within(x, z, 14) }));
  cut(({ layers: ['road', 'overlay', 'wear', 'decal'], box, hit: (x, _y, z) => !!within(x, z, 3, S0 + 1, ROAD_END - 1) }));
  cut(({ layers: ['fx'], box, hit: (x, _y, z) => { const l = within(x, z, 14); return !!l && !(l.s > 1876 && l.s < 1894 && l.offset > -2); } }));
  if (wall) cut(({ layers: ['feature'], box, hit: (x, _y, z) => { const l = within(x, z, 6, wall.s0 - (ramp?.length ?? 0) - 1, wall.s1 + 1); return !!l && l.offset < 0.5; } }));
  let uncut = cuts.map((c) => ts.cut!(c)); undo.push(() => uncut.forEach((u) => u()));
  ts.dropSpectators?.(ours);
  for (const [a, b, side] of WALKS) {
    const ring: [number, number][] = [];
    for (let s = a; s <= b; s += 3) { const p = R.out(s, side, -0.5); ring.push([p[0], p[2]]); }
    for (let s = b; s >= a; s -= 3) { const p = R.out(s, side, Math.min(12, free(s, side))); ring.push([p[0], p[2]]); }
    ctx.exclusions.addMask(OWNER, { ring, appliesTo: ['props'], minY: y0 - 2, maxY: y0 + 12 });
    const c = addClearance({ polygon: ring, yMin: y0 - 2, yMax: y0 + 12 }); undo.push(() => c.remove());
  }
  ctx.exclusions.addMask(OWNER, { corridor: { path: line, halfWidth: 11 }, appliesTo: ['props'], minY: y0 - 2, maxY: y0 + 12 });
  undo.push(() => ctx.exclusions.removeOwner(OWNER));

  // Bake and assemble.
  const field = new LightField(site.lamps, [0.05, 0.05, 0.055]);
  const mat = dressMaterial(kit, !hi, false); undo.push(() => mat.dispose());
  const parts: { m: THREE.Mesh; far: number }[] = [];
  let tris = 0;
  const chunks = [...site.chunks.values()].filter((c) => c.g.b.tris);
  if (!hi && chunks.length > 1) { const all = new G(); all.b = mergeBufs(chunks.map((c) => c.g.b)); chunks.splice(0, chunks.length, { layer: 'facade', g: all }); }
  for (const { layer, g } of chunks) {
    field.bake(g.b); tris += g.b.tris;
    const m = new THREE.Mesh(g.b.geometry(), mat); m.name = `robinson-${layer}`; m.matrixAutoUpdate = false;
    m.castShadow = hi && !!ctx.quality.shadows && (top ? layer !== 'ground' && layer !== 'detail' : layer === 'facade' || layer === 'overhead');
    m.receiveShadow = true; m.userData.shadowCascades = 2;
    root.add(m); parts.push({ m, far: layer === 'detail' ? 100 : layer === 'props' ? 200 : 400 });
  }
  if (edges) undo.push(edges.bind(root, mat, field));
  if (probe.stunt && (stuntsDev(track.data.id) || fix === 'apart')) { field.bake(probe.stunt.b); const m = new THREE.Mesh(probe.stunt.b.geometry(), mat); m.receiveShadow = true; root.add(m); stuntStock.push(m); }
  const road = new Route(track, S0, ROAD_END), light = bakeLight(road, field, D.trunks, D.heads);
  const rm = streetMaterial(kit.noise, kit.grain, kit.env, light);
  const rmesh = new THREE.Mesh(roadGeometry(road), rm); rmesh.name = 'robinson-road'; rmesh.receiveShadow = true; rmesh.matrixAutoUpdate = false;
  root.add(rmesh); parts.push({ m: rmesh, far: 400 }); undo.push(() => { light.tex.dispose(); rm.dispose(); });
  if (site.shade.b.tris && hi) { const sm = shadeMaterial(), m = new THREE.Mesh(site.shade.b.geometry(), sm); m.name = 'robinson-shade'; m.renderOrder = 2; root.add(m); parts.push({ m, far: 150 }); undo.push(() => sm.dispose()); }

  // Real lights under the same heads for karts, people and trees.
  const lights: LocalLightDesc[] = site.lamps.filter((l) => l.k >= 40).map((l) => ({ position: { x: l.p[0], y: l.p[1] + 1.5, z: l.p[2] }, color: new THREE.Color(l.c[0], l.c[1], l.c[2]), preset: 'street', intensity: 50, range: 22, ownerBaked: true }));
  if (hi) for (const l of site.lamps) if (l.k >= 9 && l.k < 40) lights.push({ position: { x: l.p[0], y: l.p[1], z: l.p[2] }, color: new THREE.Color(l.c[0], l.c[1], l.c[2]), preset: 'shop', intensity: 14, range: 12, ownerBaked: true });
  undo.push(addLights(lights));

  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds) {
    const ring: [number, number][] = [];
    for (let s = S0; s <= S1; s += 10) { const p = R.p(s, 22); ring.push([p[0], p[2]]); }
    for (let s = S1; s >= S0; s -= 10) { const p = R.p(s, -22); ring.push([p[0], p[2]]); }
    undo.push(crowds.suppress(OWNER, { ring }));
    const put = (g: Parameters<CrowdsService['place']>[0]) => { const h = crowds.place(g); if (h) undo.push(() => h.release()); };
    put({ id: `${OWNER}:fans`, owner: 'lookdev', count: D.fans.length, style: 'spectator', inRaces: true, radius: 180, spots: D.fans });
    put({ id: `${OWNER}:street`, owner: 'lookdev', count: site.people.length + D.paths.length * 3, style: 'office', inRaces: true, radius: 140, spots: site.people, paths: D.paths });
  }
  if (site.plants.length) { const h = plant(site.plants); undo.push(() => h.remove()); }
  for (const l of D.lines) { const h = plantLine(l.species, l.pts); undo.push(() => h.remove()); }

  race.root.add(root);
  const stats = { tris, meshes: root.children.length, lamps: site.lamps.length, fans: D.fans.length, people: site.people.length, trees: site.plants.length, texMB: Math.round(kit.bytes / 1e6), buildMs: Math.round(performance.now() - t0) };

  // City paint streams in with its tiles.
  const cutter = new Cutter(); undo.push(() => cutter.restore());
  const seen = new WeakSet<THREE.BufferGeometry>(); let tick = 0;
  const clearPaint = () => ctx.cityRoot.getObjectByName('roads')?.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || seen.has(m.geometry) || !/^roads:(markings|wear)/.test(m.name)) return;
    seen.add(m.geometry);
    cutter.cut(m, box, (x, y, z) => {
      if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z || Math.abs(y - y0) > 2) return false;
      const l = within(x, z, 12, S0 + 2, ROAD_END - 2); if (!l) return false;
      return l.outside < 0.5 || WALKS.some((w) => w[2] === Math.sign(l.offset) && l.s > w[0] && l.s < w[1]);
    }, true);
  });
  clearPaint();
  const update = () => {
    if (tick++ % 20 === 0) clearPaint();
    baked?.update();
    const on = THREE.MathUtils.smoothstep(env.night, 0.05, 0.5);
    kit.env.value.set(on, 1 / Math.max(0.2, env.baseExposure), env.time, 0.08);
    const c = ctx.camera.position;
    for (const p of parts) { const b = p.m.geometry.boundingSphere!; p.m.visible = b.center.distanceTo(c) - b.radius < p.far; }
  };
  update();
  return {
    // `swap` lets tools/lookdev/robinson/cost.ts time both versions in one session.
    stats: { ...stats, swap: (on: boolean) => { root.visible = on; uncut.forEach((u) => u()); uncut = on ? cuts.map((c) => ts.cut!(c)) : []; } }, update,
    dispose() { root.removeFromParent(); root.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); for (const u of undo.splice(0).reverse()) u(); },
  };
}
