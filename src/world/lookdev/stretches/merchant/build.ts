import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { env } from '../../../../render/lighting/shared';
import { loadPbr, pbrSettled } from '../../../../render/materials/pbr/store';
import { clearanceMask, type Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import { loadCatalogue } from '../../../buildings/hero/catalogue';
import type { CrowdsService } from '../../../crowds/api';
import { held, inBed, modeOf } from '../../../trackside/it/eutongsen-edges/flag';
import { buildPaintMask, type CoverQuad } from '../../../trackside/paintmask';
import type { Trackside } from '../../../trackside/types';
import { stageVehicles } from '../../../traffic/road/staged';
import { addClearance, plant, trunksNear } from '../../../vegetation/core/api';
import type { Stretch } from '../../stretch/build';
import { buildEdges, edgeMaterial } from './edges';
import { HIDDEN, restyle } from './fronts';
import { Run, bakePaint, bakeWear, type Survey } from './layout';
import { TUNE, attachLight } from './light';
import { signAtlas, structureMaterial } from './material';
import { maskPacker } from './pack';
import { paintGeometry, paintMaterial } from './paint';
import { Patches } from './patch';
import { SURVEY, SYSTEM, lightGate } from './plan';
import { STANDS, buildRace, inZone } from './race';
import { LIFT, roadGeometry, roadMaterial } from './road';
import { buildStructures } from './structures';
import { worldVisitor } from './world';

const OWNER = `track:${SYSTEM}:surface`;
type XZ = [number, number];

export async function buildMerchant(ctx: WorldContext, race: RaceSession, track: Track): Promise<Stretch> {
  const t0 = performance.now();
  const tier = budgetTier(ctx.quality), rich = tier !== 'medium';
  const [survey] = await Promise.all([assetIO.json<Survey>(SURVEY), loadPbr(ctx.renderer).then(() => pbrSettled())]);
  const run = new Run(track, survey);
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';
  const undo: (() => void)[] = [];
  const parts: { m: THREE.Mesh; far: number }[] = [];
  let tris = 0;
  const add = (name: string, g: THREE.BufferGeometry, mat: THREE.Material, far: number, cast = false) => {
    const m = new THREE.Mesh(g, mat); m.name = `merchant-${name}`; m.matrixAutoUpdate = false;
    m.receiveShadow = true; m.castShadow = cast && !!ctx.quality.shadows;
    tris += (g.index?.count ?? 0) / 3; root.add(m); parts.push({ m, far });
    return m;
  };

  // Surroundings.
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  const mask = clearanceMask(track);
  const line: XZ[] = [];
  for (let s = run.s0; s <= run.s1; s += 10) { const p = run.p(s, 0); line.push([p[0], p[2]]); }
  const mid = run.p((run.s0 + run.s1) / 2, 0), trunks = trunksNear(mid[0], mid[2], run.len / 2 + 40);
  const clear = (x: number, z: number) => mask.distance(x, z, 20);
  const blocked = (x: number, y: number, z: number) => {
    const b = blds?.buildingAt(x, z, y);
    return (!!b && !b.excluded && !HIDDEN.includes(b.id)) || (ts?.site?.waterAt?.(x, z) ?? null) !== null || clear(x, z) < 0;
  };

  if (blds) undo.push(restyle(blds));

  // Traffic waiting on the carriageways beside the corridor.
  const roads = ctx.world.services.get('roads') as { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null } | undefined;
  const cars = (survey.cars ?? []).flatMap(([x, z, h, cls], i) => {
    const g = roads?.surfaceAt?.(x!, z!, mid[1]);
    return g && (g.kind === 'road' || g.kind === 'junction') && clear(x!, z!) > 3 ? [{ cls: cls!, seed: (i + 7) * 2654435761 >>> 0, x: x!, y: g.y, z: z!, h: h!, waiting: true }] : [];
  });
  if (cars.length) undo.push(stageVehicles(cars));

  // Road.
  const paint = bakePaint(run, rich ? 24 : 16, maskPacker(ctx.renderer), rich ? 8 : 4), wear = bakeWear(run, rich ? 8 : 6);
  const road = roadMaterial(paint, wear, rich);
  const span = rich ? 150 : run.len;
  for (let a = run.s0; a < run.s1; a += span) add('road', roadGeometry(run, a, Math.min(run.s1, a + span), rich ? 1.25 : 2, rich ? 8 : 4), road.material, 400);
  const pm = paintMaterial(wear, run.len, rich);
  add('paint', paintGeometry(run), pm, 400).renderOrder = -1;
  undo.push(() => { pm.dispose(); road.material.dispose(); paint.tex.dispose(); wear.tex.dispose(); });

  // Clear the city road and the kit's paint beneath.
  const quads: CoverQuad[] = [];
  for (let s = run.s0 + 0.5; s < run.s1 - 0.5; s += 2.5) {
    const u = Math.min(run.s1 - 0.5, s + 2.5);
    quads.push([run.out(s, 1, -0.3, LIFT), run.out(s, -1, -0.3, LIFT), run.out(u, -1, -0.3, LIFT), run.out(u, 1, -0.3, LIFT)]);
  }
  const strip = (a: number, b: number, l: number, r: number): XZ[] => {
    const L: XZ[] = [], R: XZ[] = [];
    for (let s = a; ; s = Math.min(b, s + 5)) {
      const p = run.out(s, 1, l), q = run.out(s, -1, r);
      L.push([p[0], p[2]]); R.push([q[0], q[2]]);
      if (s >= b) break;
    }
    return [...L, ...R.reverse()];
  };
  for (let a = run.s0; a < run.s1; a += 50) {
    const b = Math.min(run.s1, a + 51), y = run.at(a).y;
    ctx.exclusions.addMask(OWNER, { ring: strip(a, b, -0.6, -0.6), minY: y - 2.5, maxY: y + 1.5, appliesTo: ['cutGround'] });
    // City kerbs would show through the verges.
    ctx.exclusions.addMask(OWNER, { ring: strip(a, b, 2.5, 2.5), minY: y - 2.5, maxY: y + 1.5, appliesTo: ['flatten'] });
  }
  undo.push(() => ctx.exclusions.removeOwner(OWNER));
  const patches = new Patches(), cover = buildPaintMask(quads);
  const visit = cover ? worldVisitor(patches, cover) : () => {};
  undo.push(() => { patches.restore(); cover?.tex.dispose(); });
  visit(ctx.cityRoot); visit(race.root);

  // Kerbs and verges.
  const edges = buildEdges(run, { blocked, taken: (x, _y, z, r) => trunks.some((q) => Math.hypot(q.x - x, q.z - z) < r + q.radius), crowded: inZone, seated: (s, side) => STANDS.some(([a, b, sd]) => sd === side && s > a + 1 && s < b - 1) },
    { step: rich ? 1.5 : 2.5, chunk: rich ? 150 : 400, detail: rich });
  const em = edgeMaterial(rich); undo.push(() => em.dispose());
  const verges = edges.parts.map((p) => add('edges', p.g, em, p.detail ? 90 : 300));

  // Bridges, frontages and furniture.
  const atlas = signAtlas(), sm = structureMaterial(atlas.tex, rich);
  undo.push(() => { atlas.tex.dispose(); sm.material.dispose(); });
  const authored = new Set((await loadCatalogue()).flatMap((h) => h.replaces ?? []));
  const built = buildStructures(run, atlas.rects, rich, clear, authored);
  const structures = add('structures', built.g.b.geometry(), sm.material, 500, true);
  structures.userData.shadowCascades = 2;
  for (const c of built.clear) { const h = addClearance({ corridor: c.path, halfWidth: c.half, affects: 'trees' }); undo.push(() => h.remove()); }

  // Replace the kit's spectators with at least as many behind our own barriers.
  const here = (a: { s0: number; s1: number }) => a.s1 > run.s0 && a.s0 < run.s1;
  const before = (ts?.spectators ?? []).filter(here).reduce((n, a) => n + a.rows.reduce((m, r) => m + r.count, 0), 0);
  for (const [a, b, side, e] of STANDS) {
    const p = run.out(a, side, e + 1.2), q = run.out(b, side, e + 1.2);
    const h = addClearance({ corridor: [[p[0], p[2]], [q[0], q[2]]], halfWidth: 2.5 }); undo.push(() => h.remove());
  }
  const event = buildRace(run, atlas.rects, rich, Math.max(160, Math.round(before * 1.4)), (p) => !blocked(p[0], p[1] + 0.6, p[2]));
  if (event.g.b.tris) add('race', event.g.b.geometry(), sm.material, 300, rich).userData.shadowCascades = 1;
  if (event.fans.length >= before) ts?.dropSpectators?.(here);

  const plants = [...edges.plants, ...built.plants.filter((p) => !blocked(p.position[0], p.position[1] + 0.6, p.position[2])), ...built.island];
  const fitted = !!built.span && !!modeOf(track.data.id, ctx.params.raw), apart = fitted ? plants.filter((p) => inBed(run, p)) : [];
  if (plants.length) { const h = plant(apart.length ? plants.filter((p) => !apart.includes(p)) : plants); undo.push(() => h.remove()); }
  if (fitted && built.span) {
    let h = apart.length ? plant(apart) : null;
    const hedges = (on: boolean) => { if (on && !h && apart.length) h = plant(apart); else if (!on && h) { h.remove(); h = null; } };
    held.street = { run, span: built.span, rich, mesh: structures, edges: verges, hedges };
    undo.push(() => { hedges(false); held.street = null; });
  }
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds) {
    const h = crowds.place({ id: `${SYSTEM}:street`, owner: 'lookdev', count: rich ? 40 : 20, style: 'tourist', inRaces: true, radius: 160, spots: built.spots, paths: built.paths });
    if (h) undo.push(() => h.release());
    const fans = crowds.place({ id: `${SYSTEM}:fans`, owner: 'lookdev', count: event.fans.length, style: 'spectator', inRaces: true, radius: 180, spots: event.fans });
    const crew = crowds.place({ id: `${SYSTEM}:marshals`, owner: 'lookdev', count: event.marshals.length, style: 'staff', fixedCount: true, inRaces: true, radius: 180, spots: event.marshals });
    undo.push(() => { fans?.release(); crew?.release(); });
  }

  // Light fades in over the last 80 m before the stretch.
  const render = ctx.services.get<{ pipeline: Pipeline }>('render');
  const weight = (x: number, z: number) => {
    let d = Infinity;
    for (const p of line) d = Math.min(d, Math.hypot(p[0] - x, p[1] - z));
    return (1 - THREE.MathUtils.smoothstep(d, 40, 120)) * lightGate.at(x, z);
  };
  if (render?.pipeline) undo.push(attachLight(render.pipeline, weight, (a, sheen, shade) => { road.uniforms.stTune.value.x = a; road.uniforms.stSheen.value.set(sheen, shade); }));

  root.userData.signs = atlas.tex;
  race.root.add(root);
  const stats = { tris, meshes: root.children.length, plants: plants.length, cars: cars.length, kitFans: before, fans: event.fans.length, texMB: +((paint.bytes + wear.bytes) / 1e6).toFixed(1), buildMs: Math.round(performance.now() - t0) };
  const w = window as unknown as Record<string, unknown>;
  w.__merchant = { stats, root, road: road.uniforms, glow: sm.glow, tune: TUNE };
  undo.push(() => { delete w.__merchant; });

  let tick = 0;
  const update = (cam: THREE.Camera) => {
    if (tick++ % (ctx.params.manual ? 4 : 30) === 0) { visit(ctx.cityRoot); visit(race.root); }
    sm.glow.value = 1 / Math.max(0.2, env.baseExposure);
    for (const p of parts) { const b = p.m.geometry.boundingSphere!; p.m.visible = b.center.distanceTo(cam.position) - b.radius < p.far; }
  };
  update(ctx.camera);
  return {
    stats, update,
    dispose() {
      root.removeFromParent();
      for (const p of parts) p.m.geometry.dispose();
      for (const u of undo.splice(0).reverse()) u();
    },
  };
}
