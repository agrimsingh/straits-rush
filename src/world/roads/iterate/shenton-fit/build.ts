// Installs the fitted streetscape beside the opening stretch of skyline-glide.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { bindSharedUniforms, env, fogGlsl } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { CrowdsService } from '../../../crowds/api';
import { dressMaterial, shadeMaterial } from '../../../lookdev/stretch/dress/material';
import type { V } from '../../../lookdev/stretch/dress/geo';
import { LightField as DressField, Route } from '../../../lookdev/stretch/dress/site';
import { finishDress, placeSpectators } from '../../../lookdev/stretch/realism';
import { attachLight, bakeSun } from '../../../lookdev/stretches/straitsview/build';
import { LightField, buildFoliage } from '../../../lookdev/stretches/straitsview/foliage';
import { ASSETS } from '../../../lookdev/stretches/straitsview/street';
import { citySite } from '../../../trackside/host';
import type { Trackside } from '../../../trackside/types';
import { addClearance, plant, trunksNear } from '../../../vegetation/core/api';
import type { Roads } from '../../sim/api';
import { loadFitKit } from './atlas';
import { S0, S1, layout } from './layout';
import type { Variant } from './plan';
import { Fit } from './site';
import { trimFoliage, type Spray } from './trim';

const OWNER = 'roads-it:shenton-fit';
export interface Live { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }
/** Warmer green for the clipped hedges of the business district. */
const LEAF = new THREE.Vector3(1.15, 1.25, 0.85);
const ss = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);

export async function buildShentonFit(ctx: WorldContext, race: RaceSession, t: Track, variant: Variant): Promise<Live | null> {
  const t0 = performance.now();
  const ts = ctx.services.get<Trackside>('trackside');
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  if (!ts || !pipe || !(await assetIO.has(ASSETS + 'kit.json').catch(() => false))) return null;
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium', top = tier === 'ultra' || tier === 'cinematic';
  const [kit, city, sprays] = await Promise.all([loadFitKit(ctx.renderer, ctx.quality.level), ts.site ?? citySite(ctx, t), assetIO.json<{ cards: Record<string, Spray[]> }>(ASSETS + 'kit.json')]);
  const undo: (() => void)[] = [() => kit.dispose()];
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const R = new Route(t, S0, S1), y0 = R.p(200, 0)[1];
  const root = new THREE.Group(); root.name = OWNER; root.userData.perfLayer = 'roads';
  const box = new THREE.Box3();
  for (let s = S0; s <= S1; s += 10) box.expandByPoint(new THREE.Vector3(...R.p(s, 0)));
  box.expandByScalar(20);

  // ---- Surroundings.
  const hit = (x: number, z: number) => { const h = roads?.surfaceAt(x, z, y0); return h && Math.abs(h.y - y0) < 1 ? h : null; };
  const ground = (x: number, z: number) => Math.max(y0, hit(x, z)?.y ?? ctx.world.groundHeight(x, z));
  const fixed: [number, number, number][] = [];
  const inBox = (x: number, z: number) => x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z;
  // The temporary race kit clears the older signs and flags past s 70; lamp posts stay.
  for (const p of ts.footprints ?? []) if (inBox(p.x, p.z) && p.kind === 'lamp') fixed.push([p.x, p.z, 0.4]);
  // Chevrons and distance boards of the race kit.
  for (const c of t.data.corners) if (c.path === 0 && c.turnDeg > 40 && c.s0 < S1 + 60) {
    const p = R.out(c.s0 - 50, -c.dir, 1.3); fixed.push([p[0], p[2], 0.6]);
    for (let s = c.s0 + 4; s < c.s1 - 3; s += 11) { const q = R.out(s, -c.dir, 2.2); fixed.push([q[0], q[2], 1.8]); }
  }
  // Flags and masts of the race kit, which onlookers keep clear of.
  for (let s = 78, i = 0; s < S1; s += 16, i++) { const p = R.out(s, i % 2 ? -1 : 1, 1.25); fixed.push([p[0], p[2], 0.35]); }
  for (let s = 85, i = 0; s < S1; s += 36, i++) { const p = R.out(s, i % 2 ? 1 : -1, 1.3); fixed.push([p[0], p[2], 0.6]); }
  // Legs of overhead gantries.
  const over: number[] = [];
  for (const o of ts.layers.solid ?? []) {
    const g = (o as THREE.Mesh).geometry, A = g?.attributes.position;
    if (!A || !g.boundingBox?.intersectsBox(box)) continue;
    for (let i = 0; i < A.count; i += 3) {
      const y = A.getY(i); if (y < y0 + 4.5 || y > y0 + 11 || !inBox(A.getX(i), A.getZ(i))) continue;
      const l = t.locateOn(0, A.getX(i), y, A.getZ(i));
      if (l.s < S1 && Math.abs(l.offset) < l.halfWidth - 5 && !over.some((q) => Math.abs(q - l.s) < 6)) over.push(l.s);
    }
  }
  for (const q of over) for (const side of [1, -1]) { const p = R.out(q, side, 1.5); fixed.push([p[0], p[2], 2.0]); }
  const c0 = box.getCenter(new THREE.Vector3()), trunks = trunksNear(c0.x, c0.z, 320).filter((q) => Math.abs(q.y - y0) < 3);
  const buildings = ctx.world.services.get('buildings') as { getBuilding?(id: string): { groundY: number } | undefined } | undefined;
  const vY = buildings?.getBuilding?.('w448084975')?.groundY ?? y0;

  const f = new Fit(R, kit.rects, hi, {
    ground,
    solid: (x, z, r = 0) => !!city?.inBuilding?.(x, z, r),
    taken: (x, z, r) => fixed.some(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 < (q + r) ** 2),
    trunk: (x, z, r) => trunks.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < (q.radius + r) ** 2),
  }, variant === 'bays');
  layout(f, vY);

  // ---- Foliage, lit like the hedges of the Straits View stretch.
  const K: V = bakeSun(t.data.timeOfDay), live = !!ctx.quality.shadows;
  const roofs = new Map<number, number>();
  const roof = (x: number, z: number) => {
    const i = Math.floor(x / 4), j = Math.floor(z / 4), k = (i + 4096) * 8192 + j + 4096; let v = roofs.get(k);
    if (v === undefined) roofs.set(k, (v = city?.roofAt?.(i * 4 + 2, j * 4 + 2) ?? 0));
    return v;
  };
  const opens = new Map<number, [number, number]>();
  const open = (x: number, y: number, z: number): [number, number] => {
    const i = Math.floor(x / 4), k = Math.floor(z / 4), id = (i + 2048) * 4096 + k + 2048;
    let v = opens.get(id);
    if (!v) {
      const px = i * 4 + 2, py = y - y0, pz = k * 4 + 2;
      let sun = 1, sky = 0;
      if (!live) for (let d = 4; d < 260; d += 4) if (roof(px + K[0] * d, pz + K[2] * d) > py + K[1] * d) { sun = 0; break; }
      for (let a = 0; a < 8; a++) {
        let hiA = 0;
        for (const d of [8, 20, 45]) hiA = Math.max(hiA, (roof(px + Math.cos(a * 0.785) * d, pz + Math.sin(a * 0.785) * d) - py) / d);
        sky += 1 / (1 + hiA * hiA * 0.5) / 8;
      }
      opens.set(id, (v = [sun, 0.6 + 0.4 * sky]));
    }
    return v;
  };
  const fog = fogGlsl();
  const foliage = await buildFoliage(ASSETS, {
    tier: top ? 'ultra' : hi ? 'high' : 'medium', trees: [], beds: f.beds, sunDir: K, live,
    glsl: fog + `\nvec3 bakedOut(vec3 c, vec3 p) { return srApplyFog(${fog.includes('srFogSurface') ? 'srFogSurface(c, p)' : 'c'}, p); }\n`, uniforms: bindSharedUniforms({}),
  }, new LightField([], K, open));
  for (const c of [...foliage.root.children]) if (c.castShadow) { if (!live) c.removeFromParent(); else c.userData.shadowCascades = hi ? 2 : 1; }
  const trimmed = trimFoliage(foliage.root, [...(sprays.cards.tree_face ?? []), ...(sprays.cards.tree2_face ?? [])], f.beds, y0 + 0.85);
  foliage.root.name = 'shenton-fit-foliage';
  root.add(foliage.root); undo.push(() => foliage.dispose());

  const band = { minY: y0 - 2, maxY: y0 + 5 };
  for (const ring of f.masks) ctx.exclusions.addMask(OWNER, { ring, appliesTo: ['furniture'], ...band });
  undo.push(() => ctx.exclusions.removeOwner(OWNER));
  for (const c of f.clear) { const h = addClearance({ polygon: c.ring, affects: c.trees ? 'all' : 'understory', clearGrass: false, margin: 0.2, yMin: y0 - 2, yMax: y0 + 3 }); undo.push(() => h.remove()); }
  if (f.veg.length) { const h = plant(f.veg); undo.push(() => h.remove()); }

  // ---- Meshes.
  const b = f.pen.b;
  new DressField(f.lamps, [0.05, 0.05, 0.055]).bake(b);
  const mat = finishDress(dressMaterial(kit, !hi, false), { floor: y0, wear: 0.7, fill: 1.0, sun: 1.0 });
  const g = b.geometry(), m = new THREE.Mesh(g, mat);
  m.name = 'shenton-fit'; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = live;
  m.userData.shadowCascades = hi ? 2 : 1; m.userData.noReflection = true;
  root.add(m); undo.push(() => { g.dispose(); mat.dispose(); });
  if (f.shade.b.tris) {
    const sm = shadeMaterial(), sg = f.shade.b.geometry(), s = new THREE.Mesh(sg, sm);
    s.name = 'shenton-fit-shade'; s.renderOrder = 2; s.matrixAutoUpdate = false; root.add(s); undo.push(() => { sg.dispose(); sm.dispose(); });
  }

  // ---- People.
  const crowds = ctx.services.get<CrowdsService>('crowds');
  if (crowds) {
    f.hush.forEach((ring, i) => undo.push(crowds.suppress(`${OWNER}:${i}`, { ring, ...band })));
    // This group clears derived onlookers within 4 m; the layout fills each such stretch at least as full.
    undo.push(placeSpectators(crowds, `${OWNER}:fans`, f.fans));
    if (f.waiting.length) {
      // Under the track's own name this small group leaves the derived onlookers around it.
      const h = crowds.place({ id: `${OWNER}:waiting`, owner: 'tracks', count: f.waiting.length, fixedCount: true, style: 'office', inRaces: true, radius: 200, spots: f.waiting });
      if (h) undo.push(() => h.release());
    }
  }
  race.root.add(root);

  const baked = new THREE.Vector3(...K).normalize();
  const light = attachLight(pipe, (l) => {
    foliage.u.fSh.value.w = ss(l.dir.dot(baked), 0.94, 0.985);
    foliage.u.fSunDir.value.copy(l.dir); foliage.u.fSun.value.copy(l.sun).multiply(LEAF); foliage.u.fSky.value.copy(l.sky).multiply(LEAF);
  });
  undo.push(() => light.dispose());

  const update = (cam: THREE.Camera) => {
    root.visible = box.distanceToPoint(cam.position) < 450;
    if (!root.visible) return;
    kit.env.value.set(ss(env.night, 0.05, 0.5), 1 / Math.max(0.2, env.baseExposure), env.time, 0.03);
    foliage.update(cam);
  };
  update(ctx.camera);
  return {
    stats: { over, variant, tier, tris: b.tris, beds: f.beds.length, fans: f.fans.length, waiting: f.waiting.length, vY, trunks: trunks.length, placed: f.placed, foliage: foliage.stats, trimmed, buildMs: Math.round(performance.now() - t0) },
    update,
    dispose() { root.removeFromParent(); for (const u of undo.splice(0).reverse()) u(); },
  };
}
