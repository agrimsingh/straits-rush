import * as THREE from 'three';
import type { ModuleInstance, WorldContext } from '../../core/world-types';
import { budgetTier, type BudgetTier } from '../../perf/budgets';
import { addLights, type LocalLightDesc } from '../../render/lighting/shared';
import type { Track } from '../../sim/track';
import { getBuildingIndex } from '../../world/buildings/api';
import { loadCatalogue } from '../../world/buildings/hero/catalogue';
import { landmarkIndex } from '../../world/landmarks/_kit/api';
import { smithCornerHouse } from '../../world/lookdev/mm/smith-corner-house/build';
import { houseMode } from '../../world/lookdev/mm/smith-corner-house/flag';
import { CHINATOWN, dressesChinatown } from '../../world/lookdev/stretch/plan';
import type { CrowdHandle, CrowdSpot, CrowdsService } from '../../world/crowds/api';
import { hostFor } from '../../world/trackside/host';
import type { Trackside } from '../../world/trackside/types';
import { plant, plantLine, trunksNear } from '../../world/vegetation/api';
import { eventDressing } from './event';
import { dressFacades } from './facade';
import { extras, lightUp, midAutumn } from './festive';
import { buildHall, type HallMeta } from './hall';
import { infill } from './infill';
import { kitMaterial, Mesh, P, piercePair, shadeMaterial } from './kit';
import { parkCut } from './parkcut';
import { borrow, lend } from '../../world/trackside/it/stunts-d2/flag';
import { glassMaterial, smithStreet } from './smith';
import { arcade, type Site } from './street';

interface BuildingsLike {
  buildingAt(x: number, z: number, y?: number): { id: string; excluded?: boolean } | undefined;
  setExclusions(source: string, list: { id: string; replaces?: string[] }[]): void;
}
const OWNER = 'track:chinatown-sprint';

const DETAIL: Record<BudgetTier, number> = { low: 0, medium: 1, high: 2, ultra: 2, cinematic: 2 };

export async function buildSetPieces(track: Track, ctx: WorldContext, kit?: Trackside): Promise<ModuleInstance> {
  const [heroes, dressed] = await Promise.all([loadCatalogue(), dressesChinatown(ctx)]);
  const group = new THREE.Group(); group.name = 'chinatown-set-pieces';
  const tier = budgetTier(ctx.quality), detail = DETAIL[tier], rich = detail >= 2;
  const host = hostFor(ctx);
  // Below `high` the arcade carries its own light and skips the static city lights.
  const prelit = !rich && !!host.bakedLight;
  // Both variants share one program.
  const pair = prelit && ctx.params.raw.get('tsshare') !== '0';
  const { material, u } = kitMaterial(detail, undefined, pair);
  const inner = prelit ? kitMaterial(detail, u, pair) : null;
  if (pair) host.bakedLight!(material, true, false);
  if (inner) host.bakedLight!(inner.material, true, pair ? true : undefined);
  const blds = ctx.world.services.get('buildings') as unknown as BuildingsLike | undefined;
  const hidden = new Set(track.data.clearance?.overrides?.flatMap((o) => (o.action === 'suppress' ? o.ids ?? [] : [])) ?? []);
  const roads = ctx.world.services.get('roads') as unknown as { groundHeight?(x: number, z: number): number } | undefined;
  const trunks = [...(ctx.world.colliders ?? [])].find((c) => c.id === 'vegetation-trunks');
  const veg = !!(ctx.services.get('vegetation') ?? ctx.world.services.get('vegetation'));
  let filled = (_x: number, _z: number) => false;
  const people: CrowdSpot[] = [], cuts = kit?.site?.cuts ?? [];
  const site: Site = {
    rich,
    // The authored Smith and Banda Street stretch builds its own rows, stalls and ground here.
    skip: dressed ? [CHINATOWN.s0, CHINATOWN.s1] : undefined,
    tree: (x, z) => trunksNear(x, z, 1.6).length > 0 || !!trunks?.wallAt?.({ x, y: 5, z }, 1.4),
    occupied: (x, z) => { if (filled(x, z)) return true; const b = blds?.buildingAt(x, z); return !!b && !b.excluded && !hidden.has(b.id); },
    people,
    free: (x, y, z, r) => (kit?.isFree?.(x, y, z, r) ?? true) && !cuts.some((c) => { const dx = x - c.x, dz = z - c.z, along = dx * c.dx + dz * c.dz; return along > -4 && along < 20 && Math.abs(dx * c.dz - dz * c.dx) < c.width / 2 + r; }),
    ground: (x, z, y) => { const h = roads?.groundHeight?.(x, z); return h !== undefined && Math.abs(h - y) < 1.5 ? h : y; },
  };
  const lights: LocalLightDesc[] = [];
  const parts: { mesh: THREE.Mesh; range: number }[] = [];
  const emit = (g: Mesh, name: string, range: number, shadow: boolean, mat: THREE.Material = material) => {
    if (!g.tris) return;
    if (pair && mat === material && g.mat.some((v, i) => i % 4 === 0 && Math.floor(v) === P.filigree)) { piercePair(material); piercePair(inner!.material); }
    const mesh = new THREE.Mesh(g.geometry(), mat);
    mesh.name = name; mesh.castShadow = shadow && !!ctx.quality.shadows; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    mesh.userData.triangles = g.tris;
    group.add(mesh); parts.push({ mesh, range });
  };

  // The standalone hall yields once the landmark with a drivable passage has landed.
  const hall = track.data.meta.hall as HallMeta | undefined;
  let replaced = false;
  if (hall && !landmarkIndex.get(hall.landmark)) {
    if (blds?.setExclusions) { blds.setExclusions(OWNER, [{ id: hall.landmark, replaces: hall.replaces }]); replaced = true; }
    const g = new Mesh(); buildHall(g, track, hall, lights); emit(g, 'lau-pa-sat-hall', 900, true);
  }

  const plants: NonNullable<Mesh['plants']> = [];
  const shade = new Mesh(), part = () => { const m = new Mesh(); m.shade = shade; if (veg) m.plants = plants; return m; };
  const lots = part(), index = getBuildingIndex();
  const hm = houseMode(ctx.params.raw), corner = hm ? smithCornerHouse(hm, lots, rich, u.uSigns.value) : null;
  if (index) {
    filled = infill(lots, track, index, [...hidden], site, lights, corner?.house);
    const skip = new Set([...hidden, ...heroes.flatMap((h) => h.replaces ?? [])]);
    dressFacades(lots, index, skip, site, lights);
  }
  emit(lots, 'corner-infill', 500, rich);
  const unhook = corner?.attach(group.getObjectByName('corner-infill') as THREE.Mesh | undefined);

  const west = part(), yard = inner ? part() : west;
  lights.push(...arcade(west, track, site, yard));
  emit(west, 'arcade', 600, rich, inner?.material ?? material);
  if (inner) emit(yard, 'arcade-yard', 400, false);

  const more = extras();
  const festive = part();
  midAutumn(festive, track, site, more);
  emit(festive, 'festive-lanterns', 450, false);
  const smith = part(), glass = new Mesh();
  const smithFans = smithStreet(smith, track, index, new Set(heroes.flatMap((h) => h.replaces ?? [])), hidden, site, more, glass);
  emit(smith, 'smith-street', 450, false, inner?.material ?? material);
  const glassMat = glass.tris ? glassMaterial(u) : null;
  if (glassMat) { emit(glass, 'smith-glass', 450, false, glassMat); group.children[group.children.length - 1].userData.probe = false; }
  const bridge = part();
  lightUp(bridge, track, site, more);
  emit(bridge, 'light-up', 450, false);

  // Event dressing in three stretches, so each can be culled on its own.
  const cut = part(), start = part(), sweep = part();
  borrow(track.data.id, cut, () => parkCut(cut, track));
  const lines = kit?.spectators ?? [];
  const ev = eventDressing((s) => (s < 700 || s > 1900 ? start : s < 1200 ? sweep : cut), track, site, more, (s, side) => lines.some((a) => a.side === side && s > a.s0 - 4 && s < a.s1 + 4));
  lights.push(...more.lights);
  kit?.addFixtures?.(more.fixtures);
  // Below high these sit in the pre-lit material and carry their own fill.
  const evMat = inner?.material ?? material;
  emit(start, 'event-start', 350, false, evMat);
  emit(sweep, 'event-sweep', 350, false, evMat);
  emit(cut, 'park-cut', 600, false); lend(cut, 'park-cut');
  const shadeMat = shadeMaterial(), shadeMesh = new THREE.Mesh(shade.geometry(), shadeMat);
  shadeMesh.name = 'contact-shade'; shadeMesh.matrixAutoUpdate = false; shadeMesh.userData.triangles = shade.tris; shadeMesh.userData.probe = false;
  group.add(shadeMesh);
  const planted = plants.length ? plant(plants) : null;
  const hedges = veg ? ev.hedges.map((h, i) => plantLine(h.species, h.points, { flip: h.flip, seed: i + 1 })) : [];
  // The southbridge stretch reads `plants` and the `arcade` mesh to know this pass owns Tin Sing and the Nanyang corner.
  group.userData.plants = plants.length; group.userData.placed = more.count; group.userData.hedges = hedges.length;
  group.userData.fans = ev.crowds.flatMap((c) => c.spots);

  const groups = [...ev.crowds.map((c) => ({ ...c, style: 'spectator' })), { id: 'smith-fans', spots: smithFans, style: 'spectator' }, { id: 'street-life', spots: people, style: 'mixed' }].filter((c) => c.spots.length);
  let crowd: CrowdHandle[] | null = null, shown = true;
  const gather = () => {
    const svc = ctx.services.get<CrowdsService>('crowds');
    if (!svc?.place) return;
    crowd = groups.map((c) => svc.place({ id: `tracks:chinatown-${c.id}`, owner: 'tracks', count: c.spots.length, style: c.style, inRaces: true, radius: 160, spots: c.spots })).filter(Boolean);
  };
  gather(); group.userData.lights = lights.length; group.userData.tier = tier;

  const release = host.addLights && lights.length ? addLights(lights) : null;
  u.uInK.value = release && host.realLights ? 0.8 : 1.15;
  if (inner) inner.u.uInK.value = 1.4;
  const sync = () => {
    const e = host.env?.();
    if (!e) return;
    u.uNightK.value = e.night ?? 1; u.uInvK.value = 1 / Math.max(0.2, e.exposure ?? 1);
  };
  sync();
  return {
    object: group,
    update() {
      sync();
      if (!crowd) gather();
      const on = kit ? kit.isLayerVisible('crowd') && kit.group.visible : true;
      if (crowd && on !== shown) { shown = on; for (const h of crowd) h.setVisible?.(on); }
      const c = ctx.camera.position;
      for (const p of parts) { const b = p.mesh.geometry.boundingSphere!; p.mesh.visible = b.center.distanceTo(c) - b.radius < p.range; }
    },
    dispose() {
      unhook?.(); release?.(); planted?.remove(); for (const h of hedges) h.remove(); for (const h of crowd ?? []) h.release(); inner?.material.dispose();
      if (replaced) blds!.setExclusions(OWNER, []);
      for (const p of parts) p.mesh.geometry.dispose();
      shadeMesh.geometry.dispose(); shadeMat.dispose(); glassMat?.dispose();
      material.dispose(); u.uSigns.value.dispose();
    },
  };
}
