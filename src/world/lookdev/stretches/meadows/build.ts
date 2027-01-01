// Marina Meadows on skyline-glide: the circuit over the open field, assembled from the shared stretch modules.
import * as THREE from 'three';
import { addGardenLamps } from '../../../../render/lighting/step/night-field/api';
import { isExcluded } from '../../../../core/masks';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { addLights, env, type LocalLightDesc } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import { loadCatalogue } from '../../../buildings/hero/catalogue';
import type { CrowdPath, CrowdsService } from '../../../crowds/api';
import { landmarkIndex, pointInRing } from '../../../landmarks/_kit/api';
import type { Roads } from '../../../roads/sim/api';
import { citySite } from '../../../trackside/host';
import { handover } from '../../../trackside/it/street-b/plan';
import type { Trackside, TracksideCut } from '../../../trackside/types';
import { addClearance, type Clearance } from '../../../vegetation/core/api';
import type { Stretch } from '../../stretch/build';
import { G, Xf, mergeBufs, type V } from '../../stretch/dress/geo';
import { dressMaterial, loadKit, shadeMaterial } from '../../stretch/dress/material';
import { roadLight } from '../../stretch/dress/props';
import { Cutter, bakeRoad, roadGeometry } from '../../stretch/dress/road';
import { LightField as DressField, Route, Site } from '../../stretch/dress/site';
import { loadAssets } from '../../stretch/nature/assets';
import { LightField, type Lamp } from '../../stretch/nature/field';
import { tierFor } from '../../stretch/nature/garden';
import { Rng, type C3 } from '../../stretch/nature/mesh';
import { planTexture } from '../../stretch/nature/plan';
import { Scatter, type Inst } from '../../stretch/nature/scatter';
import { makeUniforms, plantMaterials, terrainMaterial } from '../../stretch/nature/shading';
import { Corridor, ss } from '../../stretch/nature/site';
import { attachGrade } from './grade';
import { chevronBoard, enclosure, flagPole, frontage, hump, marquee, marshal, openBarrier, rumble, walkway } from './kit';
import { meadowModels } from './plants';
import { dressStreets } from './streets';
import { balance, circuitMaterial, deepen, type Balance } from './surface';
import { AREA, ENCLOSURES, FRONTAGE, HUMPS, RANGE, TREES, WALKS, inExit, type XZ } from './survey';

const OWNER = 'lookdev-stretch-meadows';
const WARM: C3 = [1.0, 0.78, 0.55], NEUTRAL: C3 = [1.0, 0.9, 0.78];

export async function buildMeadows(ctx: WorldContext, race: RaceSession, t: Track): Promise<Stretch | null> {
  const t0 = performance.now();
  const tier = tierFor(ctx), lite = tier.lite, hi = !lite, top = tier.name === 'ultra' || tier.name === 'cinematic';
  const ts = ctx.services.get<Trackside>('trackside');
  if (!ts?.cut) return null;
  const { s0, s1 } = RANGE, { x0, z0, size } = AREA;
  const off = new Set((ctx.params.raw.get('frameoff') ?? '').split(','));
  const on = (k: string) => !off.has(k);
  const [assets, kit, city, heroes] = await Promise.all([
    loadAssets(ctx, lite ? 1024 : tier.leaf, 512), loadKit(ctx.renderer, ctx.quality.level), ts.site ?? citySite(ctx, t), loadCatalogue(),
  ]);
  const tLoad = performance.now();
  const undo: (() => void)[] = [() => assets.dispose(), () => kit.dispose()];
  const root = new THREE.Group(); root.name = OWNER; root.userData.perfLayer = 'lookdev';
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const R = new Route(t, s0, s1), rng = new Rng(4242);
  const terrain = (x: number, z: number) => ctx.world.groundHeight(x, z);
  const cor = new Corridor(t, x0, z0, size, 1, 90, terrain);
  const base = t.sampleAt(0, (s0 + s1) / 2).pos.y;
  const cx = x0 + size / 2, cz = z0 + size / 2;

  // ---- ground and occupancy
  const masks = ctx.exclusions.all().filter((m) => ctx.world.meta.has(m.owner) && (m.appliesTo.includes('vegetation') || m.appliesTo.includes('props')));
  const rings = [
    ...landmarkIndex.near(cx, cz, size * 0.7).flatMap((l) => l.exclusion.map((e) => e.ring)),
    ...heroes.filter((h) => h.max[0] > x0 && h.min[0] < x0 + size && h.max[2] > z0 && h.min[2] < z0 + size).flatMap((h) => [
      ...(h.collision?.solids.filter((q) => q.minY < base + 8).map((q) => q.ring) ?? []),
      ...h.replaces.flatMap((id) => { const b = blds?.getBuilding(id); return b ? [b.footprint] : []; }),
    ]),
  ];
  const reserved = (x: number, z: number, r = 0) => inExit(x, z, r) || isExcluded(masks, x, z) || rings.some((q) => pointInRing(x, z, q)) || !!city?.inBuilding?.(x, z, r);
  const inside = (x: number, z: number) => x > x0 + 3 && z > z0 + 3 && x < x0 + size - 3 && z < z0 + size - 3;
  const N = cor.n, kinds = new Uint8Array(N * N), heights = new Float32Array(N * N);
  const SOFT = 1, HARD = 2, ROAD = 3, NONE = 4;
  const cellOf = (x: number, z: number) => {
    const i = Math.round(x - x0), j = Math.round(z - z0);
    if (i < 0 || j < 0 || i >= N || j >= N) return -1;
    const k = j * N + i;
    if (!kinds[k]) {
      const px = x0 + i, pz = z0 + j, g = terrain(px, pz);
      const hit = roads?.surfaceAt(px, pz, base), kind = hit?.kind ?? null;
      heights[k] = hit && Math.abs(hit.y - base) < 2 ? hit.y : g;
      kinds[k] = kind === 'water' || kind === 'footbridge' || reserved(px, pz, 0.3) ? NONE
        : kind === 'grass' || kind === 'median' || kind === 'dirt' ? SOFT : kind === 'road' || kind === 'junction' ? ROAD : HARD;
    }
    return k;
  };
  const kindAt = (x: number, z: number) => { const k = cellOf(x, z); return k < 0 ? NONE : kinds[k]; };
  const ground = (x: number, z: number) => { const k = cellOf(x, z); return k < 0 ? terrain(x, z) : heights[k]; };

  const taken: [number, number, number][] = [];
  const claim = (x: number, z: number, r: number) => taken.push([x, z, r]);
  const claimed = (x: number, z: number, r = 0) => taken.some(([a, b, c]) => (a - x) ** 2 + (b - z) ** 2 < (c + r) ** 2);
  const clear = (c: Clearance) => { const h = addClearance({ clearGrass: false, ...c }); undo.push(() => h.remove()); };
  const field = new LightField(x0, z0, size, lite ? 192 : 320, base);
  const plan = planTexture(x0, z0, size, 1, false);
  undo.push(() => { field.tex.dispose(); plan.dispose(); });
  const u = makeUniforms(assets, field, plan);
  const placed = new Map<string, Inst[]>();
  const add = (k: string, x: number, y: number, z: number, s: number, tint?: C3, rot = rng.r(0, 6.283), sy = 1) => {
    let l = placed.get(k); if (!l) placed.set(k, (l = []));
    l.push({ x, y, z, rot, s, sy, tint, seed: rng.next() });
  };
  const lamps: Lamp[] = [], lit = on('light');

  // The track's own stand and lighting trusses stay.
  const stands = ts.spectators.filter((a) => a.kind === 'stand' && a.s1 > s0 && a.s0 < s1);
  const trusses = (hi ? [55, 120] : [55]).map((o) => (t.data.paths[0].anchors['hair-b'] ?? 1136) + o);
  for (const a of stands) for (let s = a.s0 - 2; s <= a.s1 + 2; s += 4) for (const e of [5, 9]) { const p = R.out(s, a.side, e); claim(p[0], p[2], 4); }
  for (const s of trusses) for (const sd of [1, -1]) for (const e of [2.6, 5, 7.6]) { const p = R.out(s, sd, e); claim(p[0], p[2], 1.8); }

  // ---- trees, only where the survey and the photos put them
  const models = meadowModels(assets.cells, lite ? 0.5 : Math.min(tier.detail, 1));
  for (const m of Object.values(models)) undo.push(() => m.lods.forEach((g) => g.dispose()));
  let trees = 0;
  if (on('trees')) {
    for (const [x, z, kind, h, crown] of TREES) {
      const d = cor.at(x, z);
      if (d < (kind === 'rain' ? 4 : 2.5) || !inside(x, z) || claimed(x, z, 1) || reserved(x, z, 0.5) || roads?.isOnRoad(x, z)) continue;
      const m = models[kind];
      const s = THREE.MathUtils.clamp((crown / 2 / m.radius + h / m.height) / 2, 0.4, 1.3), v = rng.r(0.9, 1.08);
      const y = ground(x, z) - 0.1;
      add(kind, x, y, z, s, [v, v, v], undefined, THREE.MathUtils.clamp(h / (m.height * s), 0.85, 1.2));
      claim(x, z, kind === 'rain' ? 3 : 1.2);
      field.occlude(x, z, crown * 0.6, 0.35);
      trees++;
      if (lit && d < 35 && (kind === 'rain' || trees % 3 === 0)) {
        const big = kind === 'rain';
        lamps.push({ x: x + 1.5, y: y + 0.3, z, c: WARM, power: big ? 320 : 180, range: big ? 20 : 15, kind: 2 });
        lamps.push({ x: x + 1.5, y: y + 0.8, z, c: WARM, power: 8, range: 6, kind: 0 });
      }
    }
    clear({ polygon: [[x0 + 3, z0 + 3], [x0 + size - 3, z0 + 3], [x0 + size - 3, z0 + size - 3], [x0 + 3, z0 + size - 3]], affects: 'trees', yMax: base + 10 });
  }

  const site = new Site(R, kit.rects, hi);
  const usable = (x: number, z: number, gap: number) => cor.at(x, z) >= gap && kindAt(x, z) === SOFT;
  const bends = t.data.corners.filter((c) => c.path === 0 && c.turnDeg > 45 && c.s1 > s0 && c.s0 < s1 + 20);
  const hairpin = bends.reduce((a, b) => (b.turnDeg > a.turnDeg ? b : a), bends[0]);
  const next = bends.find((c) => c.s0 > hairpin.s1);
  const atStand = (s: number, side: number, pad = 0) => stands.some((a) => a.side === side && s > a.s0 - pad && s < a.s1 + pad);

  // ---- covered walkways and enclosures
  const paths: CrowdPath[] = [];
  for (const w of WALKS) {
    let run: { x: number; y: number; z: number }[] = [];
    const flush = () => {
      if (run.length > 2) {
        const a = run[0], b = run[run.length - 1];
        site.at(cor.sAt(a.x, a.z)); walkway(site, site.g('overhead'), [a.x, a.y, a.z], [b.x, b.y, b.z]);
        for (const p of run) claim(p.x, p.z, 2.2);
        if (run.length > 8) paths.push({ points: run, both: true, width: 1.4, kind: 'walk' });
      }
      run = [];
    };
    for (let i = 0; i + 1 < w.pts.length; i++) {
      const [a, b] = [w.pts[i], w.pts[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3);
      for (let k = 0; k <= n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n;
        if (inside(x, z) && cor.at(x, z) > 3.5 && !reserved(x, z, 1.5) && !roads?.isOnRoad(x, z, undefined, 1.5)) run.push({ x, y: ground(x, z), z }); else flush();
      }
      flush();
    }
  }
  ctx.exclusions.addMask(OWNER, { replaces: WALKS.flatMap((w) => (w.geo ? [w.geo] : [])), appliesTo: ['walks'] });
  undo.push(() => ctx.exclusions.removeOwner(OWNER));
  for (const [x, z, w, d] of ENCLOSURES) {
    if (cor.at(x, z) < 3) continue;
    site.at(cor.sAt(x, z)); enclosure(site, site.g('props'), new Xf([1, 0, 0], [0, 1, 0], [0, 0, 1], [x, ground(x, z), z]), w, d);
    claim(x, z, 3.5);
  }

  // ---- event dressing and spectators
  const place = (s: number, side: number, e: number) => { const f = R.face(s, side, e); f.o[1] = ground(f.o[0], f.o[2]); return f; };
  const gatherings = stands.map((a) => ({ s: (a.s0 + a.s1) / 2, side: a.side as number, half: (a.s1 - a.s0) / 2 }));
  [[1012, -1], [1060, 1], [1100, 1], [1150, 1], [1228, 1], [1268, 1]].forEach(([s, side], i) => {
    for (const d of [0, 8, -8, 16]) {
      const f = place(s + d, side, 5), c = f.p(0, 0, -2);
      if (!usable(c[0], c[2], 4) || claimed(c[0], c[2], 4)) continue;
      site.at(s); const g = site.g('props');
      for (const o of [-2.2, 2.2]) { g.f = f.at(o, 0, -2); marquee(site, g, i + (o > 0 ? 1 : 0)); }
      claim(c[0], c[2], 4.5); gatherings.push({ s: s + d, side, half: 6 });
      break;
    }
  });
  const watch = (s: number, side: number, e: number) => {
    const f = place(s, side, e + rng.r(-0.2, 0.3));
    if (cor.at(f.o[0], f.o[2]) > 0.8 && kindAt(f.o[0], f.o[2]) !== NONE && !claimed(f.o[0], f.o[2])) site.person(f, 0, 0, rng.r(-0.5, 0.5), rng.pick(['watch', 'watch', 'lean', 'photo', 'talk', 'clap', 'cheer', 'cheer']));
  };
  // Loose groups along both sides on top of the route's own onlookers.
  for (const side of [1, -1]) for (let s = s0 + rng.r(4, 12); s < s1 - 8;) {
    const bend = s > hairpin.s0 && s < hairpin.s1, len = rng.r(4, bend ? 10 : 8), rows = 2;
    if (!atStand(s, side, 12)) for (let u = 0; u < len; u += rng.r(0.7, 1.1)) for (let r = 0; r < rows; r++) {
      if (rng.next() < 0.85 - r * 0.25 - Math.abs(u / len - 0.5) * 0.6) watch(s + u + r * 0.4, side, 1.7 + r * 0.9);
    }
    s += len + rng.r(14, 26);
  }

  // ---- barriers and lights
  const own = !handover.on;
  if (on('barriers')) {
    if (own) for (const side of [1, -1]) openBarrier(site, s0, s1, side,
      (s) => side === -hairpin.dir && s > hairpin.s0 + 10 && s < hairpin.s1 - 5,
      (s) => gatherings.some((g) => g.side === side && Math.abs(g.s - s) < g.half));
    rumble(site, hairpin.s0 - 15, hairpin.s1 - 10, hairpin.dir);
    rumble(site, hairpin.s1 - 45, hairpin.s1 + 5, -hairpin.dir);
    // Lower boards where the station canopy stands behind the bend.
    if (own) for (let s = hairpin.s0 + 18; s < hairpin.s1 - 8; s += 16) { const p = R.out(s, -hairpin.dir, 1.2); chevronBoard(site, s, -hairpin.dir, hairpin.dir > 0, 1.2, inExit(p[0], p[2], 30) ? -0.2 : 0); }
    if (next && own) for (let s = Math.max(next.s0 - 10, s1 - 30); s < s1 - 2; s += 14) chevronBoard(site, s, -next.dir, next.dir > 0);
    for (const s of [hairpin.s0 + 40, hairpin.s1 - 30]) {
      const f = place(s, hairpin.dir, 5.5);
      if (!usable(f.o[0], f.o[2], 4) || claimed(f.o[0], f.o[2], 1.5)) continue;
      site.at(s); const g = site.g('props'); g.f = f; marshal(site, g);
      if (!own) handover.taken.push([f.o[0], f.o[2], 2.5]);
    }
    if (own) for (let s = s0 + 28, i = 0; s < s1 - 5; s += 24, i++) {
      const side = i % 2 ? -1 : 1;
      if (trusses.some((q) => Math.abs(q - s) < 8) || atStand(s, side, 4) || (side === -hairpin.dir && s > hairpin.s0 && s < hairpin.s1)) continue;
      site.at(s); const g = site.g('barrier'); g.f = place(s, side, 1.1); flagPole(site, g, i);
    }
  }
  const real: LocalLightDesc[] = [];
  if (on('barriers')) for (let s = s0 + 12, i = 0; s < s1; s += 32, i++) {
    const side = i % 2 ? 1 : -1;
    if (trusses.some((q) => Math.abs(q - s) < 14) || atStand(s, side, 3)) continue;
    site.at(s); const g = site.g('barrier'); g.f = place(s, side, 1.2);
    roadLight(site, g, 8.5);
    const l = site.lamps[site.lamps.length - 1]; l.k = 80; l.r = 20;
    const p = R.out(s, side, -4, 7.5);
    real.push({ position: { x: p[0], y: p[1], z: p[2] }, preset: 'street', intensity: 110, range: 22, ownerBaked: true });
  }
  for (const s of trusses) for (const d of [-5, 5]) site.lamp(R.p(s, d, 6), 0xfff0d8, 80, 24);
  if (!own) {
    handover.fans.push(...site.people); handover.taken.push(...taken);
    for (let s = s0 + 12, i = 0; s < s1; s += 32, i++) { const p = R.out(s, i % 2 ? 1 : -1, 1.2); handover.taken.push([p[0], p[2], 0.4]); }
  }

  // ---- the bordering streets
  if (roads && on('planting')) {
    dressStreets({
      roads, rect: { minX: x0, minZ: z0, maxX: x0 + size, maxZ: z0 + size }, density: Math.max(0.6, tier.density), hi, y: base,
      free: (x, z, gap) => inside(x, z) && cor.at(x, z) > gap && cor.at(x, z) < 80,
      plant: (k, x, y, z, s, tint, rot, sy) => { if (!reserved(x, z) && cor.at(x, z) > 2) add(k, x, y, z, s, tint, rot, sy); },
      geo: (x, z) => { site.at(cor.sAt(x, z)); return site.g('ground'); },
      bed: (pts, half) => clear({ corridor: pts, halfWidth: half, affects: 'understory', clearGrass: true }),
    });
    for (const [a, b] of FRONTAGE) {
      const at = ([x, z]: XZ): V => [x, terrain(x, z), z];
      site.at(s0); frontage(site, site.g('overhead'), at(a), at(b), 6.5);
    }
    for (const [a, b] of HUMPS) {
      const at = ([x, z]: XZ): V => [x, roads.surfaceAt(x, z, base)?.y ?? base, z];
      site.at(cor.sAt(a[0], a[1])); hump(site.g('ground'), at(a), at(b));
    }
  }

  // ---- one lamp list for every surface
  if (lit) for (const l of site.lamps) lamps.push({ x: l.p[0], y: l.p[1], z: l.p[2], c: l.k > 40 ? NEUTRAL : l.c, power: l.k * (l.k > 40 ? 2.6 : 1.2), range: l.r, kind: l.k > 40 ? 1 : 0 });
  undo.push(addGardenLamps(lamps, ground));
  const df = new DressField(lit ? site.lamps : [], [0.04, 0.04, 0.05]);

  // ---- retire what this replaces
  const box = new THREE.Box3(new THREE.Vector3(x0, base - 5, z0), new THREE.Vector3(x0 + size, base + 20, z0 + size));
  const trim = (layers: string[], hit: TracksideCut['hit']) => undo.push(ts.cut!({ layers, box, hit }));
  const near = (x: number, y: number, z: number, reach: number) => {
    if (cor.at(x, z) > reach + 1) return null;
    const l = t.locateOn(0, x, y, z, Math.max(0, cor.sAt(x, z)));
    return l.s > s0 && l.s < s1 && l.outside < reach && Math.abs(y - l.y) < 14 ? l : null;
  };
  const cutter = new Cutter(), seen = new WeakSet<THREE.BufferGeometry>();
  undo.push(() => cutter.restore());
  if (on('barriers')) {
    trim(['solid', 'detail', 'sign', 'fence', 'fx', 'shade'], (x, y, z) => {
      const l = near(x, y, z, 8);
      return !!l && !(atStand(l.s, Math.sign(l.offset), 3) && l.outside > 1.6);
    });
    // The track's camp dressing inside the stretch.
    ts.group.getObjectByName('skyline-verges')?.traverse((o) => { if ((o as THREE.Mesh).isMesh) cutter.cut(o as THREE.Mesh, box, (x, y, z) => !!near(x, y, z, 16)); });
  }
  trim(['decal'], (x, y, z) => !!near(x, y, z, on('barriers') ? 6 : 0.5));
  trim(['road', 'overlay'], (x, y, z) => !!near(x, y, z, 0.5));
  const clearPaint = () => ctx.cityRoot.getObjectByName('roads')?.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || seen.has(m.geometry) || !/^roads:(markings|wear)/.test(m.name)) return;
    seen.add(m.geometry);
    cutter.cut(m, box, (x, y, z) => x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z && !!near(x, y, z, 0.5), true);
  });

  // ---- assemble dressing and road
  const bal: Balance = { value: new THREE.Vector4(1, 1, 0, 0) };
  const parts: { m: THREE.Mesh; far: number }[] = [];
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast = false) => {
    const me = new THREE.Mesh(g, m); me.name = name; me.receiveShadow = true; me.castShadow = cast && !!ctx.quality.shadows; me.matrixAutoUpdate = false; me.userData.noReflection = true;
    root.add(me); undo.push(() => g.dispose()); return me;
  };
  const dm = balance(dressMaterial(kit, lite, false), bal, '0.5'); undo.push(() => dm.dispose());
  const chunks = [...site.chunks.values()].filter((c) => c.g.b.tris);
  if (lite && chunks.length > 1) {
    // Two draws on the cheaper tier: one that casts shadows and one that does not.
    const all = (keep: (l: string) => boolean) => new G(mergeBufs(chunks.filter((c) => keep(c.layer)).map((c) => c.g.b)));
    const cast = all((l) => l === 'barrier' || l === 'overhead'), rest = all((l) => l !== 'barrier' && l !== 'overhead');
    chunks.splice(0, chunks.length, { layer: 'barrier', g: cast }, { layer: 'props', g: rest });
  }
  let dressTris = 0;
  for (const { layer, g } of chunks) {
    if (!g.b.tris) continue;
    df.bake(g.b); dressTris += g.b.tris;
    const m = mesh(g.b.geometry(), dm, `meadows-${layer}`, lite ? layer === 'barrier' : layer !== 'ground');
    m.userData.shadowCascades = lite ? 1 : 2;
    parts.push({ m, far: layer === 'ground' ? 180 : layer === 'props' ? 260 : 400 });
  }
  if (site.shade.b.tris && hi) { const sm = shadeMaterial(); undo.push(() => sm.dispose()); mesh(site.shade.b.geometry(), sm, 'meadows-shade').renderOrder = 2; }
  const maps = bakeRoad(site, df, s1, [-100, -100]);
  const road = circuitMaterial(kit, maps, new THREE.Vector4(hairpin.s0, hairpin.s1, next?.s0 ?? 1e5, hairpin.dir), on('markings'), lite);
  const roadBal: Balance = { value: new THREE.Vector4(1, 1, 0, 0) };
  balance(road.material, roadBal);
  mesh(roadGeometry(R, 0.03), road.material, 'meadows-road');
  undo.push(() => { maps.light.dispose(); road.material.dispose(); });
  if (lit && real.length && hi) undo.push(addLights(real));

  const crowds = ctx.services.get<CrowdsService>('crowds');
  const people = Math.round(site.people.length * (top ? 1 : 0.7));
  if (crowds) {
    // Groups under 40 leave the route's own onlookers in place.
    for (let i = 0; people && i < site.people.length; i += 30) {
      const spots = site.people.slice(i, i + 30);
      const h = crowds.place({ id: `${OWNER}:people${i}`, owner: 'lookdev', count: Math.ceil((spots.length * people) / site.people.length), style: 'spectator', inRaces: true, radius: 140, spots });
      if (h) undo.push(() => h.release());
    }
    if (paths.length) { const h = crowds.place({ id: OWNER + ':walkers', owner: 'lookdev', count: paths.length * 2, style: 'visitor', inRaces: true, radius: 140, paths }); if (h) undo.push(() => h.release()); }
  }

  for (let j = 0; j < field.n; j++) for (let i = 0; i < field.n; i++) {
    const x = x0 + (i + 0.5) * field.cell, z = z0 + (j + 0.5) * field.cell;
    field.high[(j * field.n + i) * 4 + 3] = (cor.at(x, z) < 0 ? cor.roadY(x, z) : terrain(x, z)) - base;
  }
  for (const l of lamps) field.lamp(l);
  field.upload();

  // ---- open lawn beside the circuit
  if (on('planting')) {
    const cell = lite ? 3 : 2, M_ = Math.floor(size / cell) + 1, REACH = 24;
    const pos = new Float32Array(M_ * M_ * 3), mixA = new Float32Array(M_ * M_ * 4), ok = new Uint8Array(M_ * M_);
    for (let j = 0; j < M_; j++) for (let i = 0; i < M_; i++) {
      const x = x0 + i * cell, z = z0 + j * cell, k = j * M_ + i, d = cor.at(x, z), s = cor.sAt(x, z);
      let y = base - 0.5;
      if (d > -5 && d < REACH && s > s0 - 6 && s < s1 + 10 && (d < 1.5 || kindAt(x, z) === SOFT)) {
        ok[k] = 1;
        y = d < 0.2 ? cor.roadY(x, z) - 0.2 : ground(x, z) + 0.04 - 0.1 * ss(REACH - 6, REACH, d);
        const fi = (Math.min(field.n - 1, Math.floor((z - z0) / field.cell)) * field.n + Math.min(field.n - 1, Math.floor((x - x0) / field.cell))) * 4;
        mixA.set([0, 0, (0.65 + 0.35 * field.low[fi + 3]) * (d < 1.5 ? 0.8 : 1), 0], k * 4);
      }
      pos.set([x, y, z], k * 3);
    }
    const idx: number[] = [];
    for (let j = 0; j < M_ - 1; j++) for (let i = 0; i < M_ - 1; i++) { const a = j * M_ + i, b = a + 1, c = a + M_, d = c + 1; if (ok[a] && ok[b] && ok[c] && ok[d]) idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aMix', new THREE.BufferAttribute(mixA, 4));
    g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = balance(terrainMaterial(u, true), bal); undo.push(() => m.dispose());
    mesh(g, m, 'meadows-lawn');
  }

  // ---- plants keep the full crown shading on every tier
  u.nTune2.value.y = 0.2; u.nTune.value.z = 0.4; u.nTune.value.w = 1.0; u.nTune.value.x = 1.0; u.nTune2.value.x = 1.0; u.nTune3.value.y = 0.95;
  const { m: pm, d: pd } = plantMaterials(u, true, false);
  deepen(pm); balance(pm, bal);
  undo.push(() => { pm.dispose(); pd.dispose(); });
  const scatter = new Scatter(models, placed, pm, pd, lite ? { tall: [0, 45, 240], low: [0, 90], shadow: 70 } : { ...tier, low: [tier.low[0], 120] });
  root.add(scatter.root);
  race.root.add(root);

  const weight = () => { const c = ctx.camera.position, l = t.locateOn(0, c.x, 5, c.z); return 1 - ss(0, 60, Math.max(s0 - l.s, l.s - s1, l.outside - 80)); };
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  if (pipe && on('grade')) undo.push(attachGrade(pipe, weight));

  const stats: Record<string, unknown> = {
    tier: tier.name, buildMs: Math.round(performance.now() - t0), loadMs: Math.round(tLoad - t0),
    texMB: Math.round((assets.bytes + kit.bytes + field.n * field.n * 24) / 1e6),
    trees, plants: [...placed.values()].reduce((a, l) => a + l.length, 0) - trees, lamps: lamps.length, people, walks: paths.length, dressTris, meshes: root.children.length,
  };
  let tick = 0;
  const update = (cam: THREE.Camera) => {
    const c = cam.position;
    root.visible = Math.hypot(c.x - cx, c.z - cz) < 600;
    if (!root.visible) return;
    const y = env.sunDir.y, lamp = ss(0.12, -0.04, y);
    const late = on('grade') ? ss(0, 0.08, y) * (1 - ss(0.2, 0.45, y)) * (1 - ss(0.15, 0.75, Math.max(env.overcast, env.rain))) * weight() : 0;
    bal.value.set(1, 1, 0.25 * late, 0);
    roadBal.value.set(0.95, 1 + 0.35 * late, 0.25 * late, 0);
    u.nFill.value.set(0.035 * lamp, 0.04 * lamp, 0.06 * lamp, lamp);
    u.nTune.value.y = 1.3 - 0.1 * lamp; u.nTune3.value.x = 0.85 - 0.4 * late + 0.15 * lamp;
    kit.env.value.set(lamp, 1 / Math.max(0.2, env.baseExposure), env.time, 0.1);
    for (const p of parts) { const b = p.m.geometry.boundingSphere!; p.m.visible = b.center.distanceTo(c) - b.radius < p.far; }
    road.karts.forEach((K, i) => {
      const id = i === 0 ? race.focus : i <= race.focus ? i - 1 : i, k = race.sim.karts[id];
      if (!k) { K.w = 0; return; }
      const p = race.pose(id);
      K.set(p.pos.x, p.pos.z, p.heading, k.mode === 'ground' || k.airborne ? 1 - ss(0.05, 1.2, p.pos.y - k.groundY) : 0);
    });
    if (tick++ % 30 === 0) clearPaint();
    cam.updateMatrixWorld();
    scatter.update(cam);
    stats.plantTris = scatter.tris;
  };
  update(ctx.camera);
  return { stats, update, dispose() { scatter.dispose(); root.removeFromParent(); for (const f of undo.splice(0).reverse()) f(); } };
}
