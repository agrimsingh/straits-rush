import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { addLights, env } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdsService } from '../../../crowds/api';
import type { Trackside } from '../../../trackside/types';
import { addClearance, registry, trunksNear } from '../../../vegetation/core/api';
import type { Stretch } from '../../stretch/build';
import { G, mergeBufs } from '../../stretch/dress/geo';
import { dressMaterial, shadeMaterial } from '../../stretch/dress/material';
import { Route, Site } from '../../stretch/dress/site';
import { hosts, type Host } from '../../../trackside/it/circuit-b/record';
import { makeKit } from './atlas';
import { DRIVE0, Layout } from './layout';
import { Field } from './light';
import { SPAN, SYSTEM } from './plan';
import { loadScans, roadGeometry, roadMaterial } from './road';
import { GRADE, Seating, attachGrade } from './seat';

const OWNER = 'lookdev:esplanade';
interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null }

export async function buildEsplanade(ctx: WorldContext, race: RaceSession, t: Track): Promise<Stretch> {
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium', top = tier === 'ultra' || tier === 'cinematic';
  const [kit, scans] = await Promise.all([makeKit(ctx.renderer, ctx.quality.level), loadScans(hi)]);
  const t0 = performance.now();
  const undo: (() => void)[] = [() => { kit.dispose(); scans.dispose(); }];
  const R = new Route(t, SPAN.s0, SPAN.s1), site = new Site(R, kit.rects, hi);
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';

  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  const mid = R.p((SPAN.s0 + SPAN.s1) / 2, 0), trunks = trunksNear(mid[0], mid[2], 200);
  const hit = (x: number, z: number, y: number) => { const h = roads?.surfaceAt?.(x, z, y); return h && h.kind !== 'water' && Math.abs(h.y - y) < 1.5 ? h : null; };
  const L = new Layout(site, {
    y: (x, z, ref) => hit(x, z, ref)?.y ?? ref,
    road: (x, z, ref) => { const k = hit(x, z, ref)?.kind; return k === 'road' || k === 'junction'; },
    blocked: (x, z, r) => !!blds?.buildingAt(x, z) || trunks.some((q) => Math.hypot(q.x - x, q.z - z) < r + q.radius),
  });
  L.build();

  // Clear what stood here.
  const ring = (a: number, b: number, left: number, right: number): [number, number][] => {
    const A: [number, number][] = [], B: [number, number][] = [];
    for (let s = a; ; s = Math.min(b, s + 6)) { const p = R.out(s, 1, left), q = R.out(s, -1, right); A.push([p[0], p[2]]); B.push([q[0], q[2]]); if (s >= b) break; }
    return [...A, ...B.reverse()];
  };
  const box = new THREE.Box3();
  for (let s = SPAN.s0; s <= SPAN.s1; s += 5) box.expandByPoint(new THREE.Vector3(...R.p(s, 0)));
  box.expandByScalar(20);
  const y0 = R.p(SPAN.s0, 0)[1], y1 = R.p(SPAN.s1, 0)[1], band = { minY: y0 - 3, maxY: y1 + 16 };
  ctx.exclusions.addMask(OWNER, { ring: ring(SPAN.s0, SPAN.s1, 0.2, 0.2), appliesTo: ['paint'], minY: y0 - 2, maxY: y1 + 2 });
  ctx.exclusions.addMask(OWNER, { ring: ring(SPAN.s0, DRIVE0, 5, 4), appliesTo: ['furniture', 'signs', 'lamps'], ...band });
  ctx.exclusions.addMask(OWNER, { ring: ring(DRIVE0, SPAN.bridge, 12, 3), appliesTo: ['furniture', 'signs', 'lamps', 'paint', 'traffic'], ...band });
  ctx.exclusions.addMask(OWNER, { ring: ring(SPAN.bridge, SPAN.s1, 2.5, 2), appliesTo: ['furniture', 'signs', 'lamps'], ...band });
  undo.push(() => ctx.exclusions.removeOwner(OWNER));
  const clear = addClearance({ polygon: ring(SPAN.s0, SPAN.s1, 3.2, 3.2), affects: 'understory' });
  undo.push(() => clear.remove());
  if (ts?.cut) undo.push(ts.cut({ layers: ['road', 'overlay', 'decal'], box, hit: (x, _y, z) => { const l = R.loc(x, z, 630); return l.s > SPAN.s0 + 3 && l.s < SPAN.s1 - 3 && l.outside <= 0; } }));

  // Assemble.
  const field = new Field(L.fittings, [0.05, 0.05, 0.055]);
  kit.tune.value.set(1, 1, 1, 1);
  const mat = dressMaterial(kit, !hi, false); undo.push(() => mat.dispose());
  const parts: { m: THREE.Mesh; far: number }[] = [];
  let chunks = [...site.chunks.values()].filter((c) => c.g.b.tris), tris = 0;
  const host: Host | null = L.swap ? { ranges: new Map(), cues: L.cues, out: (s, side, e) => R.out(s, side, e) } : null;
  const merged = L.swap && !hi ? L.swap.merged(chunks.map((c) => c.g.b)) : null;
  if (host) { hosts.add(host); undo.push(() => hosts.delete(host)); }
  if (!hi) { const all = new G(); all.b = mergeBufs(chunks.map((c) => c.g.b)); chunks = [{ layer: 'barrier', g: all }]; }
  for (const { layer, g } of chunks) {
    field.bake(g.b); tris += g.b.tris;
    const m = new THREE.Mesh(g.b.geometry(), mat);
    const swap = merged ?? L.swap?.of.get(g.b); if (swap) host!.ranges.set(m.geometry, swap); m.name = `esplanade-${layer}`; m.matrixAutoUpdate = false; m.receiveShadow = true;
    m.castShadow = hi && !!ctx.quality.shadows && layer !== 'ground' && (top || layer === 'overhead' || layer === 'facade');
    m.userData.shadowCascades = 2;
    root.add(m); parts.push({ m, far: layer === 'props' ? 200 : 420 });
  }
  const road = roadMaterial(t, scans, kit.noise, field, hi);
  const rm = new THREE.Mesh(roadGeometry(t, hi ? 1.25 : 2), road.material); rm.name = 'esplanade-road'; rm.receiveShadow = true; rm.matrixAutoUpdate = false;
  root.add(rm); parts.push({ m: rm, far: 420 }); undo.push(() => road.dispose());
  if (site.shade.b.tris) { const sm = shadeMaterial(), m = new THREE.Mesh(site.shade.b.geometry(), sm); m.name = 'esplanade-shade'; m.renderOrder = 2; root.add(m); parts.push({ m, far: 150 }); undo.push(() => sm.dispose()); }

  const lights = field.lights();
  undo.push(addLights(lights));
  registry.plants.add(L.plants); registry.version++;
  undo.push(() => { if (registry.plants.delete(L.plants)) registry.version++; });

  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds) {
    const h = crowds.place({ id: OWNER + ':crowd', owner: 'lookdev', count: site.people.length, style: 'spectator', inRaces: true, radius: 180, spots: site.people });
    if (h) undo.push(() => h.release());
  }
  race.root.add(root);

  const seat = new Seating(race.root, L.fittings.filter((f) => f.key));
  seat.find(); undo.push(() => seat.dispose());
  const E = road.u.eEnv.value as THREE.Vector4;
  let near = 0, on = 0, tick = 0;
  const update = (cam: THREE.Camera) => {
    const c = cam.position;
    if (tick++ % 30 === 0) seat.find();
    on = THREE.MathUtils.smoothstep(env.night, 0.05, 0.5);
    const inv = 1 / Math.max(0.2, env.baseExposure);
    // Baked light is in absolute units; emission follows exposure as the shared material expects.
    kit.env.value.set(on, inv, env.time, 0);
    kit.tune.value.x = 1 / inv;
    E.set(on, inv, env.time, ctx.quality.shadows ? 0 : 0.6);
    const close = box.distanceToPoint(c) < 450;
    for (const p of parts) { const b = p.m.geometry.boundingSphere!; p.m.visible = close && b.center.distanceTo(c) - b.radius < p.far; }
    if (close) { const l = R.loc(c.x, c.z); near = (1 - THREE.MathUtils.smoothstep(Math.max(SPAN.s0 - l.s, l.s - SPAN.s1), 0, 60)) * (1 - THREE.MathUtils.smoothstep(l.outside, 40, 90)); }
    else near = 0;
  };
  const pipe = (ctx.services.get('render') as { pipeline?: Pipeline } | undefined)?.pipeline;
  const seatNow = () => { if (rm.visible) seat.update(ctx.camera.position, on, road.u.eKart.value, road.u.eKartL.value); };
  if (pipe) undo.push(attachGrade(pipe, () => near, seatNow));
  update(ctx.camera);

  return {
    stats: { tris, meshes: root.children.length, lights: lights.length, plants: L.plants.length, people: site.people.length, buildMs: Math.round(performance.now() - t0) },
    update(cam) { update(cam); if (!pipe) seatNow(); },
    dispose() {
      root.removeFromParent();
      root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      for (const u of undo.splice(0).reverse()) u();
    },
  };
}
