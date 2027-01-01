import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { addGardenLamps } from '../../../../render/lighting/step/night-field/api';
import { addLights, env, type LocalLightDesc } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import { findUber, landmarkUniforms, uberRecipe } from '../../../landmarks/_kit/material';
import { ORIGIN } from '../../../landmarks/supertrees/sites';
import type { Trackside, TracksideCut } from '../../../trackside/types';
import { addClearance, plant, type PlantSpec } from '../../../vegetation/core/api';
import type { Stretch } from '../../stretch/build';
import { shareAssets } from '../../stretch/nature/assets';
import { LightField, type Lamp } from '../../stretch/nature/field';
import { tierFor } from '../../stretch/nature/garden';
import { Mesh, Rng, v3, type C3, type V } from '../../stretch/nature/mesh';
import { makeUniforms } from '../../stretch/nature/shading';
import { edgeOf, fbm, pt, ss } from '../../stretch/nature/site';
import { roadFrom } from '../../stretch/nature/strip';
import * as ring from '../../sky/grove-1/build';
import { grove1On } from '../../sky/grove-1/plan';
import { localGrade, placeSpectators, type Grades } from '../../stretch/realism';
import { BOARDS, Prints, eventGround } from './event';
import { Raster, Route } from './grid';
import { HALL, HALL_ID, ISLANDS, colonnade, doorDist, footDist, SIZE, TRUNKS, X0, Z0, lawnDist, plazaDist, polyDist, smin, walkDist, type XZ } from './layout';
import { bedAt, plantGrove } from './plant';
import { Shades } from './shades';
import { makeGroveU, solidMaterial, terrainMaterial, trackMaterial } from './shading';
import { FOAM_FROM, SPAN, SYSTEM } from './span';
import { STEP, buildColonnade, buildKerbs, buildRings, type Works } from './works';

interface Roads { surfaceKind?(x: number, z: number, y?: number): string | null }

const REACH = 58;
const GRADE: Grades = { day: { ev: 0.15, contrast: 1.15 }, dusk: { ev: -0.2, contrast: 1.12, warmth: 0.3 }, night: { ev: -0.3, contrast: 1.25, warmth: 0.25 } };
/** Palette and scene order of the supertree light show (`landmarks/supertrees/look.ts`). */
const SHOW: C3[] = [[0.36, 0.16, 1], [0.14, 0.52, 1], [1, 0.16, 0.5], [0.14, 0.78, 0.56], [1, 0.42, 0.14], [0.18, 0.24, 1]];
const mixOf = (k: number, id: number) => (k % 4 > 1 ? id % 3 : 0);
const show = (k: number, id: number): C3 => {
  const a = SHOW[(k + mixOf(k, id)) % 6], b = SHOW[(k + (k % 2 ? 2 : 1) + mixOf(k, id) * 2) % 6];
  const m = id % 2 ? 0.8 : 0.3;
  return [0, 1, 2].map((j) => a[j] * m + b[j] * (1 - m)) as C3;
};
const groveShow = (v: number) => {
  const m = findUber('supertrees-3'), u = m && uberRecipe(m)?.[2]?.uniforms?.uStGrove;
  if (u) (u.value as THREE.Vector4).x = v;
};

export async function buildGrove(ctx: WorldContext, race: RaceSession, t: Track): Promise<Stretch | null> {
  const kit = ctx.services.get<Trackside>('trackside');
  if (!kit?.cut) return null;
  const t0 = performance.now(), tier = tierFor(ctx), [s0, s1] = SPAN, main = t.data.paths[0];
  const inS = (s: number) => s >= s0 && s <= s1;
  const samples = main.samples.filter((q) => inS(q.s));
  const undo: (() => void)[] = [];

  // Outline of the ground this stretch owns.
  const outline = (reach: number, a = s0, b = s1): XZ[] => {
    const L: XZ[] = [], Rr: XZ[] = [];
    for (let s = a; s <= b + 0.1; s += (b - a) / 20) for (const side of [1, -1]) {
      const q = t.sampleAt(0, s), p = pt(q, side * (edgeOf(q, side) + reach));
      (side > 0 ? L : Rr).push([p.x, p.z]);
    }
    return [...L, ...Rr.reverse()];
  };
  const crowds = ctx.services.get<CrowdsService>('crowds');
  if (crowds) undo.push(crowds.suppress(SYSTEM, { ring: outline(REACH, s0, FOAM_FROM - 6), maxY: 15 }));

  const assets = await shareAssets(ctx, tier.leaf, tier.scan).catch((e) => { undo.forEach((f) => f()); throw e; });
  const disposables: { dispose(): void }[] = [assets];
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const site = kit.site, roads = ctx.world.services.get('roads') as Roads | undefined;
  const ground = (x: number, z: number) => ctx.world.groundHeight(x, z);
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';

  const route = new Route(t, X0, Z0, SIZE, 1, REACH + 20);
  const base = ground(samples[0].pos.x, samples[0].pos.z);
  const owned = (s: number) => ss(s0 - 12, s0 + 8, s) * (1 - ss(s1 - 10, s1 + 12, s));
  const region = (x: number, z: number) => {
    const k = route.k(x, z), s = route.s[k];
    return s > s0 - 6 && s < s1 + 6 && route.dist[k] < REACH && x > X0 + 4 && z > Z0 + 4 && x < X0 + SIZE - 4 && z < Z0 + SIZE - 4;
  };
  const nearTrunk = (x: number, z: number, r: number) => TRUNKS.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < (o.seat + r) ** 2);
  const nearIsland = (x: number, z: number, r: number) => ISLANDS.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2);

  // ---- blocked ground: buildings, city roads and water
  const block = new Raster(X0, Z0, SIZE, 144).each((x, z) => {
    if (route.dist[route.k(x, z)] > REACH + 25) return 1;
    if (nearTrunk(x, z, 6)) return 0;
    const kind = roads?.surfaceKind?.(x, z, base);
    return site?.waterAt?.(x, z) != null || site?.inBuilding?.(x, z, 1.5) || kind === 'road' || kind === 'junction' || kind === 'water' ? 1 : 0;
  });
  const soft = new Raster(X0, Z0, SIZE, 144); soft.d.set(block.d); soft.blur(4, 2);
  const blocked = (x: number, z: number) => block.at(x, z) > 0.01;

  // ---- paving
  const pavedAt = (x: number, z: number) => {
    const k = route.k(x, z), d = route.at(x, z), s = route.s[k];
    let p = plazaDist(x, z);
    // An apron of asphalt joins the track to the plaza through the grove.
    const apron = 2.5 * ss(615, 640, s) * (1 - ss(735, 750, s));
    if (apron > 0.5) p = smin(p, d - apron, 4);
    const w = Math.max(walkDist(x, z), -lawnDist(x, z));
    p = Math.min(p, w);
    // The food hall's forecourt.
    if (x > 1225 && x < 1295 && z > 145 && z < 225) p = Math.min(p, polyDist(x, z, HALL) - 10);
    // No slivers of grass between the track and the walk around the lawn.
    if (s > 735 && s < 800 && d < 6 && lawnDist(x, z) > -1) p = Math.min(p, d - 5);
    for (const o of ISLANDS) { const e = o.r - Math.hypot(x - o.x, z - o.z); if (e > p) p = e; }
    return p;
  };
  const plan = new Raster(X0, Z0, SIZE, tier.lite ? 288 : 576, 30);
  const coarse = new Raster(X0, Z0, SIZE, 144, 30).each((x, z) => (route.dist[route.k(x, z)] > REACH + 10 ? 30 : Math.max(-20, Math.min(30, pavedAt(x, z)))));
  plan.each((x, z) => { const c = coarse.at(x, z); return Math.abs(c) > 5 ? c : Math.max(-20, Math.min(30, pavedAt(x, z))); });
  const half = new Uint16Array(plan.d.length);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(plan.d[i]);
  const planTex = new THREE.DataTexture(half, plan.n, plan.n, THREE.RedFormat, THREE.HalfFloatType);
  planTex.minFilter = planTex.magFilter = THREE.LinearFilter; planTex.needsUpdate = true;
  disposables.push(planTex);
  const edge = (x: number, z: number) => Math.min(route.at(x, z), plan.at(x, z));

  // ---- relief: the deck rides above the park, so the ground is raised a step above its edge
  const deck = new Raster(X0, Z0, SIZE, 144).each((x, z) => { const k = route.k(x, z); return route.s[k] < 0 ? base : route.y[k]; }).blur(3, 2);
  const floor = ORIGIN[1] + 0.12;
  const relief = (x: number, z: number) => {
    const k = route.k(x, z), d = route.at(x, z), g = base;
    const top = route.y[k] + (deck.at(x, z) - route.y[k]) * ss(2, 14, d);
    let w = (1 - ss(16, REACH - 4, d)) * Math.max(owned(route.s[k]), (1 - ss(3, 12, d)) * ss(s0 - 14, s0 - 4, route.s[k]) * (1 - ss(s1 + 4, s1 + 14, route.s[k]))) * (1 - ss(0.05, 0.45, soft.at(x, z)) * ss(2, 8, d));
    // Stay below the low end of the skyway ramp.
    const o = route.other[k];
    if (route.otherY[k] < g + 8) w *= ss(1, 10, o);
    // Come down gently to the landmark's floor only at its entrances.
    w *= ss(0, 8, doorDist(x, z));
    const e = Math.min(d, plan.at(x, z));
    const bump = 0.5 * fbm(x * 0.06 + 3, z * 0.06) * ss(2.5, 10, e) * ss(0, 6, lawnDist(x, z)) * w;
    return Math.max(g + 0.05, floor - 0.07 * (1 - w)) + Math.max(0, top + STEP - g) * w + bump;
  };
  const H = new Raster(X0, Z0, SIZE, 288).each((x, z) => (route.s[route.k(x, z)] < 0 ? base : relief(x, z)));
  const Y = (x: number, z: number) => H.at(x, z);
  // The colonnade is laid over the finished plan, so everything else keeps its place.
  const col = grove1On(ctx.params.raw) ? new ring.Ground() : null;
  const H1 = col ? new Raster(X0, Z0, SIZE, 288) : H;
  const Y1 = (x: number, z: number) => H1.at(x, z);
  if (col) {
    H1.each((x, z, k) => col.level(x, z, H.d[k], route.at(x, z)));
    const drawn = (x: number, z: number) => {
      const k = route.k(x, z), s = route.s[k], g = Math.max(ground(x, z), kit.madeGround?.(x, z) ?? -Infinity);
      return x > X0 && s > s0 - 6 && s < s1 + 6 && route.at(x, z) < REACH && (!blocked(x, z) || polyDist(x, z, HALL) < 6) ? Math.max(g, Y1(x, z)) : g;
    };
    col.seat(drawn, t);
  }

  const field = new LightField(X0, Z0, SIZE, tier.lite ? 256 : 384, base);
  disposables.push(field.tex);

  // ---- planting and fittings
  const R = new Rng(520), plants: PlantSpec[] = [], lamps: Lamp[] = [], real: LocalLightDesc[] = [], solid = new Mesh(), shades = new Shades();
  const beside = (s: number, side: number, out: number): V => { const q = t.sampleAt(0, s), p = pt(q, side * (edgeOf(q, side) + out)); return v3(p.x, p.y, p.z); };
  const foam = (x: number, z: number) => { const k = route.k(x, z); return route.side[k] > 0 && route.s[k] > FOAM_FROM - 4 && route.dist[k] < 8; };
  const free = (x: number, z: number, gap: number, r = 1) => {
    const k = route.k(x, z);
    if (eventGround(route.s[k], route.side[k], route.dist[k] - r * 0.5)) return false;
    return route.at(x, z) >= gap && !blocked(x, z) && (r < 1 || !blocked(x + r, z) && !blocked(x - r, z) && !blocked(x, z + r) && !blocked(x, z - r))
      && !(route.other[k] < 1.5 + r && route.otherY[k] < base + 10) && !nearTrunk(x, z, r) && !nearIsland(x, z, r) && footDist(x, z) > 0 && !foam(x, z);
  };
  const headroom = (x: number, z: number) => { const k = route.k(x, z); return route.other[k] < 5 ? route.otherY[k] - Y(x, z) - 2 : 99; };
  const gather: { x: number; z: number; heading: number }[] = [];
  const prints = new Prints();
  const open = (x: number, z: number, r: number) => { const k = route.k(x, z); return route.at(x, z) > 0.5 && !blocked(x, z) && !(route.other[k] < 1 + r && route.otherY[k] < base + 10) && !nearTrunk(x, z, r) && !nearIsland(x, z, r) && footDist(x, z) > r; };
  const works: Works = {
    m: solid, R: new Rng(9), lite: tier.lite, lamps, y: Y, track: (x, z) => route.at(x, z),
    plant: (species, x, y, z, scale) => plants.push({ species, position: [x, y, z], scale }),
    drape: (x, y, z, heading) => plants.push({ species: 'bougainvillea-drape', position: [x, y, z], heading, scale: 0.8 }),
    shade: (x, z, r) => shades.add(v3(x, hallY + 0.18, z), v3(1, 0, 0), r, r),
    // Raised planters fill the gaps between crowds where there is room behind the edge.
    planterAt: (s, side) => {
      if (s < s0 + 4 || s > s1 - 6 || (s > 690 && s < 740 && side > 0)) return false;
      for (const d of [-3, 0, 3]) if (eventGround(s + d, side, 1) || BOARDS.some(([b, k]) => k === side && Math.abs(s - b) < 5)) return false;
      const p = beside(s, side, 3);
      return open(p.x, p.z, 1.5) && Math.floor(s / 14 + (side > 0 ? 0.5 : 0)) % 2 === 0;
    },
  };
  const hc = colonnade(0.5, -4), hallY = Y(hc.x, hc.z);
  const { spots: spectators, lights: crowdLights, trees } = plantGrove({ prints, open, spots: gather, R, density: tier.density, lite: tier.lite, s0, s1, reach: REACH, solid, lamps, real, plants, y: Y, track: (x, z) => route.at(x, z), edge, region, free, headroom, beside, occlude: (x, z, r, k) => field.occlude(x, z, r, k), shade: (p, a, l, w) => shades.add(p, a, l, w) });
  buildKerbs(works, samples, main.spacing);
  buildRings(works, (x, z) => { const k = route.k(x, z); return route.dist[k] < 50 && route.s[k] > s0 && route.s[k] < s1; });
  const shared: Lamp[] = [];
  if (blds?.getBuilding(HALL_ID)) {
    blds.setBuildingOverride(HALL_ID, { hideVisual: true });
    undo.push(() => blds.setBuildingOverride(HALL_ID, null));
    // With the colonnade, only the old hall's share of the route light remains, so lamps elsewhere keep their places.
    buildColonnade(col ? { ...works, m: new Mesh(), lamps: shared, plant: () => {}, drape: () => {}, shade: () => {} } : works, hallY);
  }
  const colonnadeKit = col && ring.prepare(col, assets, lamps);
  if (col && colonnadeKit) {
    const kept = plants.filter((p) => !col.clears(p.position[0], p.position[2], p.species));
    plants.splice(0, plants.length, ...kept.map((p): PlantSpec => ({ ...p, position: [p.position[0], p.position[1] + Y1(p.position[0], p.position[2]) - Y(p.position[0], p.position[2]), p.position[2]] })));
    col.trim(solid);
    block.each((x, z, k) => (polyDist(x, z, HALL) < 6 ? 0 : block.d[k]));
    plan.each((x, z, k) => Math.max(-20, Math.min(plan.d[k], col.paved(x, z))));
    for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(plan.d[i]);
  }

  // ---- bake
  for (let j = 0; j < field.n; j++) for (let i = 0; i < field.n; i++) {
    const x = X0 + (i + 0.5) * field.cell, z = Z0 + (j + 0.5) * field.cell, k = route.k(x, z);
    field.high[(j * field.n + i) * 4 + 3] = (route.dist[k] < 0 ? route.y[k] : Y1(x, z)) - base;
  }
  for (const l of lamps) field.lamp(l);
  if (colonnadeKit) for (const l of colonnadeKit.spill) field.lamp(l);
  field.upload();

  const u = makeUniforms(assets, field, planTex), G = makeGroveU();
  u.nTune2.value.x = 1.25; u.nTune3.value.z = 0.25;
  const addMesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast = false) => {
    const me = new THREE.Mesh(g, m); me.name = name; me.receiveShadow = true; me.castShadow = cast; me.matrixAutoUpdate = false; me.userData.noReflection = true;
    root.add(me); disposables.push(g, m); return me;
  };

  // ---- take over the kit's surface
  const box = new THREE.Box3();
  for (const q of samples) box.expandByPoint(v3(q.pos.x, q.pos.y, q.pos.z));
  box.expandByScalar(25);
  const trim = (layers: string[], hit: TracksideCut['hit'], taken?: TracksideCut['taken']) => undo.push(kit.cut!({ layers, box, hit, taken }));
  const onMain = (x: number, z: number, pad: number) => { const k = route.k(x, z); return route.dist[k] < pad && inS(route.s[k]); };
  const roadMat = trackMaterial(u, G);
  trim(['road'], (x, y, z, v, g) => {
    const M = g.attributes.aMat, id = M.getY(v);
    return (id === 0 || id === 1 || id === 5 || id === 9 || id === 11 || id === 12) && M.getX(v) >= 6 && inS(g.attributes.aUv.getY(v)) && route.dist[route.k(x, z)] < 2 && Math.abs(y - route.y[route.k(x, z)]) < 1;
  }, (g, gone) => addMesh(roadFrom(g, gone), roadMat, 'grove-track'));
  // Foot shading and contact blobs of removed dressing go; ramp hatching stays.
  trim(['decal'], (x, _y, z, v, g) => { const id = g.attributes.aMat?.getX(v); return (id === 4 || id === 5) && onMain(x, z, 4) && !foam(x, z); });
  trim(['fx'], (x, y, z) => onMain(x, z, 4) && y < route.y[route.k(x, z)] + 10 && !foam(x, z));
  // The kit's pergola across the approach.
  trim(['solid', 'detail'], (x, y, z, _v, g) => {
    if (!g.attributes.aMat) return false;
    const k = route.k(x, z), s = route.s[k];
    return s > 540 && s < 560 && route.dist[k] < 5 && y > route.y[k] + 0.05;
  });

  // ---- terrain
  {
    const cell = tier.lite ? 2 : 1.5, N = Math.floor(SIZE / cell) + 1;
    const pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), mixA = new Float32Array(N * N * 4), ok = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = X0 + i * cell, z = Z0 + j * cell, k = j * N + i, r = route.k(x, z), d = route.at(x, z), s = route.s[r];
      let y = base - 0.4;
      if (s > s0 - 14 && s < s1 + 14 && d < REACH + 2 && !blocked(x, z) && !(route.other[r] < 0.5 && route.otherY[r] < base + 3)) {
        ok[k] = 1;
        const g = Y1(x, z);
        // Tuck under the deck, meeting its edge flush.
        y = d < 0.2 ? Math.min(g, route.y[r] - 0.04) : g;
        y -= 0.5 * (1 - owned(s)) * ss(8, 16, d) + 0.5 * (1 - ss(s0 - 14, s0 - 6, s) * (1 - ss(s1 + 6, s1 + 14, s)));
        const e = Math.min(d, plan.at(x, z));
        const fi = (Math.min(field.n - 1, Math.floor((z - Z0) / field.cell)) * field.n + Math.min(field.n - 1, Math.floor((x - X0) / field.cell))) * 4;
        const bed = bedAt(x, z, e);
        mixA[k * 4] = d < 7 && eventGround(s, route.side[r], d) ? 1 : 0; mixA[k * 4 + 1] = bed; mixA[k * 4 + 2] = (0.6 + 0.4 * field.low[fi + 3]) * (1 - 0.3 * bed);
      }
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      const nx = ok[k] && d > 1 ? Y1(x - 1.5, z) - Y1(x + 1.5, z) : 0, nz = ok[k] && d > 1 ? Y1(x, z - 1.5) - Y1(x, z + 1.5) : 0, l = Math.hypot(nx, 3, nz);
      nor[k * 3] = nx / l; nor[k * 3 + 1] = 3 / l; nor[k * 3 + 2] = nz / l;
    }
    const idx: number[] = [];
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
      if (!(ok[a] || ok[b] || ok[c] || ok[d])) continue;
      if (route.at(pos[a * 3] + cell / 2, pos[a * 3 + 2] + cell / 2) < -2) continue;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aMix', new THREE.BufferAttribute(mixA, 4));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(idx); g.computeBoundingSphere();
    addMesh(g, terrainMaterial(u, G), 'grove-terrain');
  }
  addMesh(solid.build(), solidMaterial(u), 'grove-solid', true);
  const ringLive = col && colonnadeKit ? ring.install(ctx, col, colonnadeKit, u, kit, crowds) : null;
  if (ringLive) { race.root.add(ringLive.root); disposables.push(ringLive); }
  const printed = prints.build(u); root.add(printed.mesh); disposables.push(printed);

  const sh = shades.build(); root.add(sh.mesh); disposables.push(sh);
  const veg = plant(plants); undo.push(() => veg.remove());
  const line: XZ[] = samples.filter((_, i) => i % 5 === 0).map((q) => [q.pos.x, q.pos.z]);
  undo.push(localGrade(ctx, line, GRADE, 50, 60));
  ctx.exclusions.addMask(SYSTEM, { ring: outline(REACH, s0, s1), appliesTo: ['furniture', 'lamps'], maxY: 14 });
  undo.push(() => ctx.exclusions.removeOwner(SYSTEM));

  const clear = addClearance({ polygon: outline(REACH, s0 - 4, s1 + 4), affects: 'all', clearGrass: true, yMax: 20 });
  undo.push(() => clear.remove());
  if (real.length) undo.push(addLights(real));
  undo.push(addGardenLamps(shared.length ? [...lamps, ...shared] : lamps, Y));
  undo.push(() => groveShow(0));

  // Visitors on the plaza and the lawn, standing on the raised ground.
  if (crowds) {
    const spots: CrowdSpot[] = [], C = TRUNKS[0];
    for (const g of gather) for (let j = 0; j < 4; j++) { const x = g.x + R.r(-1, 1), z = g.z + R.r(-1, 1); spots.push({ pos: { x, y: Y(x, z), z }, heading: g.heading, pose: 'queue' }); }
    for (let i = 0; i < 900 && spots.length < 110; i++) {
      const c = beside(R.r(625, 790), R.next() < 0.5 ? 1 : -1, R.r(8, 26));
      const lawn = lawnDist(c.x, c.z) < -2;
      if ((!lawn && plan.at(c.x, c.z) > -2) || !free(c.x, c.z, 7, 1.5)) continue;
      const n = 1 + Math.floor(R.r(0, 3));
      for (let j = 0; j < n; j++) {
        const x = c.x + R.r(-1, 1), z = c.z + R.r(-1, 1);
        spots.push({ pos: { x, y: Y1(x, z), z }, heading: Math.atan2(-(C.x - x), -(C.z - z)) + R.r(-0.5, 0.5), pose: R.pick(lawn ? ['sit', 'watch', 'photo', 'look'] : ['watch', 'photo', 'look', 'talk', 'selfie']) });
      }
    }
    undo.push(placeSpectators(crowds, `${SYSTEM}:spectators`, spectators, { lights: tier.lite ? crowdLights.filter((_, i) => i % 2 === 0) : crowdLights }));
    const h = crowds.place({ id: `${SYSTEM}:visitors`, owner: 'lookdev', count: spots.length, style: 'visitor', spots, radius: 160, inRaces: true, seed: 7 });
    undo.push(() => h.release());
  }

  race.root.add(root);
  const tune = { fill: 0.006, daySky: 0.95, nightSky: 0.6, sun: 1.4 };
  const stats: Record<string, unknown> = { tier: tier.name, buildMs: Math.round(performance.now() - t0), compressed: assets.compressed, texMB: Math.round((field.n * field.n * 24 + half.byteLength) / 1e6), plants: plants.length, solidTris: solid.tris, trees, lamps: lamps.length, lights: real.length, spectators: spectators.length, ...(ringLive ? { colonnade: ringLive.stats } : {}) };
  const mid = t.sampleAt(0, (s0 + s1) / 2).pos;
  return {
    stats,
    update(cam) {
      const far = Math.hypot(cam.position.x - mid.x, cam.position.z - mid.z);
      root.visible = far < 700;
      groveShow(1 - ss(250, 450, far));
      if (!root.visible && !ringLive) return;
      const lamp = ss(0.12, -0.04, env.sunDir.y), f = tune.fill * lamp;
      u.nFill.value.set(f * 0.7, f * 0.8, f * 1.05, lamp);
      ringLive?.update(cam);
      if (!root.visible) return;
      u.nTune.value.y = tune.daySky + (tune.nightSky - tune.daySky) * lamp;
      u.nTune3.value.x = tune.sun + (1 - tune.sun) * lamp;
      if (lamp > 0) {
        const T = landmarkUniforms.uLmTime.value, k = Math.floor(T / 14), w = ss(0.78, 1, (T / 14) % 1);
        TRUNKS.forEach((o, i) => {
          const a = show(k, o.i), b = show(k + 1, o.i), p = 0.8 + 0.2 * Math.sin(T * 1.3 + o.i * 0.7), X = landmarkUniforms.uLmShow.value, ext = [X.x, X.y, X.z];
          const c = [0, 1, 2].map((j) => { const v = a[j] + (b[j] - a[j]) * w; return (v + (ext[j] - v) * X.w) * p; });
          G.gShow.value[i].set(c[0], c[1], c[2], 0);
        });
      }
    },
    dispose() { root.removeFromParent(); undo.reverse().forEach((f) => f()); disposables.forEach((d) => d.dispose()); },
  };
}
