import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import { duskLive } from '../../../../render/lighting/step/dusk-live/api';
import { clearanceMask, type Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdsService } from '../../../crowds/api';
import { Xf, type V } from '../../../lookdev/stretch/dress/geo';
import { dressMaterial, shadeMaterial } from '../../../lookdev/stretch/dress/material';
import { LightField, Route } from '../../../lookdev/stretch/dress/site';
import { FX, FZ, across } from '../../../lookdev/stretches/southbridge/frame';
import type { Trackside } from '../../../trackside/types';
import { addClearance, plant, plantLine, registry, trunksNear } from '../../../vegetation/core/api';
import { photoOn } from '../cross-photo/plan';
import { crossEdges } from '../edges-fix/cross';
import { FLAG as EDGES, variantOf as edgesOf } from '../edges-fix/plan';
import { loadFitKit } from './atlas';
import { layout } from './layout';
import { bakeRoofs, fitLight } from './light';
import { SPAN, SYSTEM, fitVariant, heroCut } from './plan';
import { Fit, over, type Finish, type World } from './site';

export interface Live { stats: Record<string, unknown>; update(): void; dispose(): void }

interface RoadsLike { groundHeight(x: number, z: number): number; surfaceKind(x: number, z: number, y?: number): string | null }
/** No. 199 South Bridge Road, whose walkway the South Bridge stretch models. */
const GABLE = 'w172768812';
export async function build(ctx: WorldContext, race: RaceSession, track: Track, finish: boolean | number = photoOn): Promise<Live> {
  const t0 = performance.now();
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium', bold = fitVariant === 2;
  // Loaded on demand, like this module; the fitted look stands in when it fails.
  const loading: Promise<Finish | null> = finish ? import('../cross-photo/finish').then((m) => m.finish(typeof finish === 'number' ? finish : undefined)).catch((e) => { console.warn('[roads-cross-photo] disabled:', e); return null; }) : Promise.resolve(null);
  const kit = await loadFitKit(ctx.renderer, ctx.quality.level);
  kit.tune.value.set(1.2, 1, 1, 0);
  const undo: (() => void)[] = [() => kit.dispose()];
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const roads = ctx.world.services.get('roads') as unknown as RoadsLike | undefined;
  const mask = clearanceMask(track), R = new Route(track, SPAN[0], SPAN[1]);
  const gone = new Set(track.data.clearance?.overrides?.flatMap((o) => (o.action === 'suppress' ? o.ids ?? [] : [])) ?? []);

  const near = (x: number, z: number) => x > -800 && x < -370 && z > -90 && z < 190;
  const feet = (ts?.footprints ?? []).filter((p) => p.kind && near(p.x, p.z));
  const posts = (ts?.edgeCover?.posts ?? []).filter((p) => near(p.x, p.z));
  const clear = (x: number, z: number) => mask.distance(x, z, 20);

  let gable: World['gable'] = null;
  const b199 = blds?.resolved(GABLE), e199 = b199?.parts[0]?.edges.find((e) => e.len > 15 && e.n[0] * FX + e.n[1] * FZ < -0.8);
  if (b199 && e199 && !gone.has(GABLE)) {
    const f = Xf.facing([e199.a[0] + e199.n[0] * 0.35, b199.groundY, e199.a[1] + e199.n[1] * 0.35], e199.n[0], e199.n[1]);
    gable = { a: f.p(-4, 0, 0.2), b: f.p(-4, 0, 2.8) };
  }

  const w: World = {
    ground(x, z, y) {
      // The South Bridge stretch lays its own paving over the last stretch.
      if (x < -700 && across(x, z) > -56) return 4.15;
      const h = roads?.groundHeight(x, z); return h !== undefined && Math.abs(h - y) < 1.5 ? h : y;
    },
    solid: (x, z) => { const b = blds?.buildingAt(x, z); return !!b && !gone.has(b.id); },
    clear,
    road: (x, z) => { const k = roads?.surfaceKind(x, z, 4); return k === 'road' || k === 'junction'; },
    taken: (x, z, r) => feet.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r) || posts.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r),
    board: (x, z, r) => posts.some((p) => p.sign && Math.hypot(p.x - x, p.z - z) < r) || feet.some((p) => p.kind === 'sign' && Math.hypot(p.x - x, p.z - z) < r),
    trunk: (x, z, r) => trunksNear(x, z, r + 0.4).length > 0,
    gable,
  };
  const f = new Fit(R, kit.rects, hi, w, bold);
  const fin = await loading;
  over.on = fin; try { layout(f); } finally { over.on = null; }
  const edges = edgesOf(ctx.params.raw.get(EDGES));
  if (edges) crossEdges(f, ts, edges, !!fin);
  if (fin) { fin.laid(f); undo.push(fin.dispose); }

  for (const m of f.masks) ctx.exclusions.addMask(SYSTEM, { ring: m.ring, appliesTo: m.what, minY: m.y0, maxY: m.y1 });
  undo.push(() => ctx.exclusions.removeOwner(SYSTEM));
  undo.push(heroCut.hold());
  for (const b of f.beds) { const h = addClearance({ polygon: b.ring, affects: b.all ? 'all' : 'understory', margin: 0.3 }); undo.push(() => h.remove()); }

  // Lamps light only these surfaces; the street's own lighting stays as it is.
  const field = new LightField(f.lamps, [0, 0, 0]);
  if (duskLive.lamps.delete(f.lamps)) duskLive.version++;
  
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';
  const mat = fitLight(dressMaterial(kit, !hi, false), bold ? 1.3 : 1.0, 1.8, 0.08); fin?.material(mat); undo.push(() => mat.dispose());
  const parts: THREE.Mesh[] = [];
  let tris = 0;
  for (const b of f.bufs()) {
    field.bake(b);
    bakeRoofs(b, f.roofs);
    fin?.lit(b, f);
    tris += b.tris;
    const m = new THREE.Mesh(b.geometry(), mat); m.name = 'cross-fit'; m.matrixAutoUpdate = false; m.receiveShadow = true;
    m.castShadow = hi && !!ctx.quality.shadows; m.userData.shadowCascades = 1;
    root.add(m); parts.push(m);
  }
  if (f.shade.b.tris) {
    const sm = shadeMaterial(), m = new THREE.Mesh(f.shade.b.geometry(), sm); m.name = 'cross-fit-shade'; m.renderOrder = 2; m.matrixAutoUpdate = false;
    root.add(m); parts.push(m); undo.push(() => sm.dispose());
  }
  race.root.add(root);

  // Onlookers derived from the route step around the beds.
  type Verges = { root?: THREE.Object3D; owner?: string };
  const had = ctx.services.get<Verges>('lookdevVerges');
  if (f.block.length && (!had || had.owner === SYSTEM)) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(f.block, 3)); geo.computeBoundingBox();
    const proxy = new THREE.Group(); proxy.add(new THREE.Mesh(geo));
    const svc: Verges = { root: proxy, owner: SYSTEM };
    ctx.services.provide('lookdevVerges', svc);
    undo.push(() => { svc.root = undefined; geo.dispose(); });
  }

  if (fin?.plants.length) { registry.plants.add(fin.plants); registry.version++; undo.push(() => { if (registry.plants.delete(fin.plants)) registry.version++; }); }
  if (f.veg.length) { const h = plant(f.veg); undo.push(() => h.remove()); }
  f.lines.forEach((l, i) => { const k = l.scale ?? 1, h = plantLine(l.species, l.pts, { flip: l.flip, seed: i + 11, scale: [k, k], indoor: l.lit }); undo.push(() => h.remove()); });

  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds?.place && f.people.length) {
    const h = crowds.place({ id: SYSTEM + ':people', owner: 'roads', count: f.people.length, style: 'commuter', inRaces: true, radius: 160, spots: f.people });
    if (h) undo.push(() => h.release());
  }

  const update = () => {
    kit.env.value.set(THREE.MathUtils.smoothstep(env.night, 0.05, 0.5), 1 / Math.max(0.2, env.baseExposure), env.time, 0.05);
    const c = ctx.camera.position;
    for (const p of parts) { const b = p.geometry.boundingSphere!; p.visible = b.center.distanceTo(c) - b.radius < 300; }
  };
  update();
  root.userData.tune = kit.tune.value;
  const g: V | undefined = gable?.a;
  return {
    stats: { variant: fitVariant, photo: fin?.plants.length ?? 0, tris, meshes: parts.length, lamps: f.lamps.length, night: env.night, plants: f.veg.length, lines: f.lines.length, people: f.people.length, masks: f.masks.length, gable: g, ...f.placed, buildMs: Math.round(performance.now() - t0) },
    update,
    dispose() { root.removeFromParent(); for (const p of parts) p.geometry.dispose(); for (const u of undo.splice(0).reverse()) u(); },
  };
}
