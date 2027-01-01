import { releaseAfterUpload } from '../../../../core/releaseCopy';
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { addLights, env, type LocalLightDesc, type RenderSystem } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { BuildingIndex } from '../../../buildings/api';
import type { CrowdsService } from '../../../crowds/api';
import type { Trackside } from '../../../trackside/types';
import { addClearance, registry, trunksNear } from '../../../vegetation/core/api';
import { FLYER_SPAN, handover, nightformBOn } from '../../../vegetation/nightform-b/gate';
import { G, type Buf, type Rect, type V } from '../../stretch/dress/geo';
import { Grade, type PostLike } from '../../trials/fixtures/grade';
import { Cutter } from '../../stretch/dress/road';
import { LightField } from '../../stretch/dress/site';
import { fenceMaterial, glowMesh } from '../causeway/fx';
import { carpark, type Part } from './carpark';
import { Circuit, FLOOD, WALK, type Trunk } from './circuit';
import { crowdMesh, type Cast } from './crowd';
import { bakeLeaves } from './growth';
import { TILE_LAYERS, buildRig, leafMaterial, roadMaterial, solidMaterial } from './light';
import { ASSETS, CARPARK, FADE, S0, S1, SYSTEM, VERGE_TREES, gradeAt } from './plan';
import { Run } from './run';
import { Seating } from './seat';

/** Exposure and grade for a floodlit circuit. */
export const TUNE = { ev: -0.9, gain: 1, sky: 1, bounce: 1, albedo: 0.105, road: 1, spec: 0.8, emit: 1, leaf: 1, crowd: 0.9, shadow: 1, pickup: 1.6, live: 0.55, contrast: 1.08, bloom: 0.8 };
/** Trees within this many metres of the barrier are regrown. */
const GROVE = 20;

async function pixels(name: string, o: ImageBitmapOptions = {}) {
  const b = await createImageBitmap(new Blob([await assetIO.read(ASSETS + name + '.webp')], { type: 'image/webp' }), { colorSpaceConversion: 'none', ...o });
  const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(b, 0, 0); b.close();
  return { w: c.width, h: c.height, d: new Uint8Array(x.getImageData(0, 0, c.width, c.height).data.buffer) };
}
async function rgba(name: string, alpha: string, o: ImageBitmapOptions = {}) {
  const [c, a] = await Promise.all([pixels(name, o), pixels(alpha, o)]);
  for (let i = 0; i < c.d.length; i += 4) c.d[i + 3] = a.d[i];
  return c;
}
function finish<M extends THREE.Texture>(t: M, aniso: number, srgb: boolean, wrap = false) {
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true; return t;
}

interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null }
/** A regrown tree and its [geometry, first index, end index] ranges. */
export interface Grown { p: V; parts: [THREE.BufferGeometry, number, number][] }
export interface Live { update(): void; dispose(): void }

export async function buildFlyer(ctx: WorldContext, race: RaceSession, t: Track): Promise<Live | null> {
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  if (!ts?.cut || !pipe) return null;
  const t0 = performance.now(), hi = budgetTier(ctx.quality) !== 'medium', px = hi ? 1024 : 512, lx = hi ? 512 : 256;
  const size = (w: number, h: number): ImageBitmapOptions => ({ resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
  const cast = await assetIO.json<Cast>(ASSETS + 'crowd.json');
  const half = (w: number, h: number) => (hi ? {} : size(w >> 1, h >> 1));
  const [rects, A, B, C, L, P, Q] = await Promise.all([
    assetIO.json<Record<string, Rect[]>>(ASSETS + 'atlas.json'), pixels('tiles', size(px, px * TILE_LAYERS)), pixels('tiles-n', size(px, px * TILE_LAYERS)),
    assetIO.read(ASSETS + 'atlas.webp').then((b) => createImageBitmap(new Blob([b], { type: 'image/webp' }), { imageOrientation: 'flipY', colorSpaceConversion: 'none' })),
    rgba('leaves', 'leaves-a', hi ? {} : size(lx, lx * 17)),
    rgba('crowd', 'crowd-a', half(cast.size[0], cast.size[1])), rgba('crowd-n', 'crowd-m'),
  ]);
  const all = new Uint8Array(A.d.length + B.d.length); all.set(A.d); all.set(B.d, A.d.length);
  const tiles = finish(new THREE.DataArrayTexture(all, px, px, TILE_LAYERS * 2), hi ? 8 : 4, false, true);
  const leaves = finish(new THREE.DataArrayTexture(L.d, lx, lx, L.h / lx), 2, true);
  const atlas = finish(new THREE.Texture(C), 4, true); atlas.flipY = false;
  const people = finish(new THREE.DataTexture(P.d, P.w, P.h), 4, true), relief = finish(new THREE.DataTexture(Q.d, Q.w, Q.h), 1, false);
  for (const x of [tiles, leaves, people, relief]) releaseAfterUpload(x, 'street dressing');
  const undo: (() => void)[] = [() => { for (const x of [tiles, leaves, atlas, people, relief]) x.dispose(); }];

  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const blds = ctx.world.services.get('buildings') as BuildingIndex | undefined;
  const R = new Run(t, S0, S1, {
    surface: (x, z, y) => {
      const made = ts.madeGround?.(x, z) ?? -Infinity;
      if (made > -Infinity) return { y: made, kind: 'paved' };
      return roads?.surfaceAt ? roads.surfaceAt(x, z, y) : { y: ctx.world.groundHeight(x, z), kind: 'paved' };
    },
    building: (x, z, r) => !!ts.site?.inBuilding?.(x, z, r),
  });
  let hint = (S0 + S1) / 2;
  const loc = (x: number, y: number, z: number) => { const l = t.locateOn(0, x, y, z, hint); hint = l.s; return l; };

  // Regrow the trees nearest the road where they stand.
  const mid = R.p(hint, -60), trees: Trunk[] = [];
  for (const q of trunksNear(mid[0], mid[2], 230)) {
    const l = loc(q.x, 4, q.z), o = Math.abs(l.offset) - l.halfWidth, side = l.offset > 0 ? 1 : -1;
    if (l.s < S0 + 4 || l.s > S1 - 4 || o > GROVE || o < 0 || q.height < 5) continue;
    const e = Math.max(o, WALK + 2.2);
    if (R.free(l.s, side) < e + 0.5 && e < 12) continue;
    const p = R.out(l.s, side, e); p[1] = Math.max(q.y, R.footY(l.s, side) - 0.12);
    trees.push({ p, s: l.s, h: q.height, palm: /palm/.test(q.species) });
  }
  for (const [s, e] of VERGE_TREES) if (R.free(s, -1) > e + 0.5) trees.push({ p: R.out(s, -1, e), s, h: 9.5, palm: false });
  // Another layer replants part of the run; its trees stay cleared here.
  const handed = nightformBOn(ctx);
  const sc = new Circuit(R, rects, hi, handed ? trees.filter((q) => q.s < FLYER_SPAN[0] || q.s > FLYER_SPAN[1]) : trees);
  if (handed) {
    const given = (handover.flyer = { lamps: sc.lights.filter((l) => l.flood), free: (s, side) => R.free(s, side), footY: (s, side) => R.footY(s, side), headroom: (a, b, pad) => R.headroom(a, b, pad) });
    undo.push(() => { if (handover.flyer === given) handover.flyer = null; });
  }
  const hall = blds?.getBuilding(CARPARK), park = new G();
  if (blds && hall && !hall.excluded) {
    carpark(park, hall.parts as Part[], rects.deck[0], sc.lights, hi, (x, z) => loc(x, 4, z).outside);
    blds.setBuildingOverride(CARPARK, { hideVisual: true });
    undo.push(() => blds.setBuildingOverride(CARPARK, null));
  }

  // Clear the kit's dressing, keeping rails and pads.
  const box = new THREE.Box3();
  for (let s = S0; s <= S1; s += 10) box.expandByPoint(new THREE.Vector3(...R.p(s, 0)));
  box.expandByScalar(30);
  const inside = (x: number, y: number, z: number, pad = 0.3) => { const l = loc(x, y, z); return l.s > S0 + pad && l.s < S1 - pad ? { s: l.s, d: l.offset, o: Math.abs(l.offset) - l.halfWidth, h: y - l.y } : null; };
  undo.push(ts.cut({ layers: ['solid', 'detail', 'fence', 'sign', 'feature', 'fx'], box, hit: (x, y, z) => { const l = inside(x, y, z); return !!l && l.h < 20 && l.h > -0.5 && !R.kept(l.s, l.d, 0.5) && l.o < 8; } }));
  undo.push(ts.cut({ layers: ['overlay', 'decal', 'wear', 'shade'], box, hit: (x, y, z) => { const l = inside(x, y, z, FADE / 2); return !!l && l.o < 1.5 && Math.abs(l.h) < 2; } }));
  undo.push(ts.cut({ layers: ['road'], box, hit: (x, y, z) => { const l = inside(x, y, z, FADE + 6); return !!l && l.o < 0.5 && Math.abs(l.h) < 0.6 && !R.pads.some((p) => l.s > p.s0 - 4 && l.s < p.s1 + 4 && l.d > p.d0 - 4 && l.d < p.d1 + 4); } }));
  ts.dropSpectators?.((a) => a.s0 > S0 && a.s1 < S1);
  const ring = (a: number, b: number, w: number): [number, number][] => {
    const Lf: [number, number][] = [], Rt: [number, number][] = [];
    for (let s = a; ; s = Math.min(b, s + 8)) { const p = R.out(s, 1, w), q = R.out(s, -1, w); Lf.push([p[0], p[2]]); Rt.unshift([q[0], q[2]]); if (s >= b) break; }
    return [...Lf, ...Rt];
  };
  const y0 = R.p(S0, 0)[1];
  ctx.exclusions.addMask(SYSTEM, { ring: ring(S0, S1, WALK + 1.5), appliesTo: ['clearProps'], minY: y0 - 4, maxY: y0 + 5 });
  undo.push(() => ctx.exclusions.removeOwner(SYSTEM));
  const cl = [addClearance({ polygon: ring(S0, S1, WALK + 1.5), affects: 'understory', clearGrass: true })];
  if (trees.length) cl.push(addClearance({ polygon: ring(S0 + 4, S1 - 4, GROVE), affects: 'trees', margin: 0 }));
  undo.push(() => cl.forEach((c) => c.remove()));
  const cutter = new Cutter(); undo.push(() => cutter.restore());

  // Bounce: a share of each fixture's output, spread from where its beam lands.
  const field = new LightField(sc.lights.map((l) => {
    const k = l.flood ? 12 : 2, d = l.dir ?? [0, 0, 0];
    return { p: [l.p[0] + d[0] * k, l.p[1] + d[1] * k + 1.5, l.p[2] + d[2] * k] as V, c: l.c, k: l.k * 0.12, r: l.flood ? 28 : 10 };
  }), [0, 0, 0]);
  const chunks = [...sc.chunks.values()].map((g) => g.b);
  for (const b of chunks) field.bake(b);
  field.bake(park.b);
  // Spill from the lit circuit onto the planting beside it, cached per metre.
  const cache = new Map<number, V>();
  bakeLeaves(sc.grow.g.b, sc.lights, (x, y, z) => {
    const key = Math.round(x) * 4096 + Math.round(z) + 2048;
    let c = cache.get(key);
    if (!c) { const l = loc(x, 4, z), q = R.p(l.s, 0), d = Math.hypot(q[0] - x, q[2] - z) || 1; c = [(q[0] - x) / d, l.outside, (q[2] - z) / d]; cache.set(key, c); }
    const h = y - y0;
    return [c[0], 0.8 * Math.exp(-c[1] / 11) * (1 - 0.5 * Math.min(1, Math.max(0, (h - 9) / 6))), c[2]];
  });

  const rig = buildRig(sc.lights, (x, z) => {
    const l = loc(x, 5, z), q = t.sampleAt(0, l.s), sg = l.offset > 0 ? 1 : -1;
    return [R.walled(l.s, sg) ? Math.abs(l.offset) - l.halfWidth : 99, q.left.x * sg, q.left.z * sg, l.y];
  }, hi ? 12 : 8);
  undo.push(() => rig.dispose());
  const U = rig.uniforms, maps = { tiles, atlas, leaves };
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';
  const mesh = (b: Buf, m: THREE.Material, name: string) => { const o = new THREE.Mesh(b.geometry(), m); o.name = 'flyer-' + name; o.matrixAutoUpdate = false; o.userData.noReflection = true; root.add(o); return o; };
  const rm = roadMaterial(rig, maps), rf = roadMaterial(rig, maps, true), sm = solidMaterial(rig, maps), lm = leafMaterial(rig, maps);
  mesh(sc.road.b, rm, 'road'); mesh(sc.fade.b, rf, 'road-fade');
  const solids = new Map(chunks.map((b) => [b, mesh(b, sm, 'solid').geometry]));
  if (park.b.n) mesh(park.b, sm, 'carpark');
  const leafGeo = sc.grow.g.b.n ? mesh(sc.grow.g.b, lm, 'leaves').geometry : null;
  root.userData.grove = sc.grown.map((q): Grown => ({ p: q.p, parts: [[solids.get(q.wood)!, ...q.w], [leafGeo!, ...q.l]] }));
  const fans = crowdMesh(sc.fans, cast, sc.lights, rig, people, relief, hi); root.add(fans.mesh);
  const cEnv = { value: new THREE.Vector4(1, 0.3, 1, 1) }, fm = fenceMaterial(cEnv);
  mesh(sc.fence.b, fm, 'fence').renderOrder = 3;
  const glow = glowMesh(sc.halos, cEnv); glow.name = 'flyer-glow'; glow.userData.noReflection = true; root.add(glow);
  undo.push(() => { for (const m of [rm, rf, sm, lm, fm, glow.material as THREE.Material]) m.dispose(); fans.dispose(); });
  race.root.add(root);

  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds) undo.push(crowds.suppress(SYSTEM, { ring: ring(S0, S1, 10) }));

  const floods = sc.lights.filter((l) => l.flood);
  // Engine lights carry the same floods to karts, trees, city ground and buildings.
  let off: (() => void) | null = null, liveK = -1;
  const share = () => {
    if (liveK === TUNE.live) return; liveK = TUNE.live; off?.();
    const step = hi ? 1 : 2;
    const live: LocalLightDesc[] = floods.filter((_, i) => i % step === 0).map((l) => ({
      position: { x: l.p[0], y: l.p[1], z: l.p[2] }, color: FLOOD, intensity: l.k * liveK * step, range: 40, preset: 'window', mode: 'night',
      direction: { x: l.dir![0], y: l.dir![1], z: l.dir![2] }, cone: 1.5,
    }));
    off = liveK > 0 ? addLights(live) : null;
  };
  share(); undo.push(() => off?.());
  const seat = new Seating(race.root, floods, (x, y, z) => { const l = loc(x, y, z); return l.s > S0 && l.s < S1; });
  undo.push(() => seat.dispose());

  // The shared circuit grade holds the fixed exposure under the night field.
  const held = new Grade(pipe.post as unknown as PostLike | null), grade = (w: number) => held.apply(w, TUNE);
  let edge: THREE.Object3D | undefined;
  const sys: RenderSystem = {
    name: SYSTEM, init() {}, update() {},
    preRender(c) {
      const cam = c.camera.position, l = t.locateOn(0, cam.x, cam.y, cam.z, hint);
      const w = gradeAt(l.s, l.outside) * THREE.MathUtils.smoothstep(env.night, 0.3, 0.8);
      if (w > 0) hint = l.s;
      grade(w); root.visible = l.outside < 450;
      edge ??= race.root.getObjectByName('edge'); if (edge) edge.visible = !(w > 0.5 && l.s > S0 && l.s < S1);
      share();
      const expo = env.baseExposure * 2 ** TUNE.ev;
      U.fK.value.set(1 / expo, TUNE.gain, TUNE.sky, TUNE.bounce); U.fM.value.set(TUNE.albedo, TUNE.road, TUNE.spec, TUNE.emit);
      U.fN.value.set(TUNE.leaf, TUNE.crowd, TUNE.shadow, (performance.now() / 1000) % 1000);
      cEnv.value.set(1, 0.5 / expo, 1, 1);
      seat.update(cam, rig, w > 0.5 ? (TUNE.pickup * TUNE.gain) / expo : 0);
    },
  };
  const first: RenderSystem = { name: SYSTEM + ':yield', init() {}, update() {}, preRender() { held.yield(); } };
  pipe.systems.unshift(first); pipe.systems.push(sys);
  undo.push(() => { held.release(); for (const x of [first, sys]) { const i = pipe.systems.indexOf(x); if (i >= 0) pipe.systems.splice(i, 1); } if (edge) edge.visible = true; });

  const seen = new WeakSet<THREE.BufferGeometry>(); let tick = 0;
  // Plant lists never change once registered, so each is searched once.
  const weeded = new WeakSet<object>(), reach = box.clone().expandByScalar(GROVE + 60);
  const weed = () => {
    if (!trees.length) return;
    const gone = (q: { x: number; y: number; z: number }) => {
      if (q.x < reach.min.x || q.x > reach.max.x || q.z < reach.min.z || q.z > reach.max.z) return false;
      const l = inside(q.x, q.y, q.z, 4); return !!l && l.o < GROVE && l.o > -1;
    };
    for (const list of [...registry.plants]) {
      if (weeded.has(list)) continue;
      weeded.add(list);
      if (!list.some(gone)) continue;
      registry.plants.delete(list); const keep = list.filter((q) => !gone(q)); weeded.add(keep); registry.plants.add(keep); registry.version++;
      undo.push(() => { registry.plants.delete(keep); registry.plants.add(list); registry.version++; });
    }
  };
  // With `any` the cutter asks about every vertex of a mesh, and locating one far away scans the whole route.
  let wide = 0;
  for (let s = S0; s <= S1; s += 2) wide = Math.max(wide, t.sampleAt(0, s).halfWidth);
  const deck = box.clone().expandByScalar(wide);
  const onDeck = (x: number, y: number, z: number) => {
    if (x < deck.min.x || x > deck.max.x || z < deck.min.z || z > deck.max.z) return false;
    const l = inside(x, y, z, FADE); return !!l && l.o < 0 && Math.abs(l.h) < 2;
  };
  const update = () => {
    if (tick++ % 40) return;
    seat.scan(); weed();
    ctx.cityRoot.getObjectByName('roads')?.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || seen.has(m.geometry) || !/^roads:(markings|wear)/.test(m.name)) return;
      seen.add(m.geometry); cutter.cut(m, box, onDeck, true);
    });
  };
  update();
  const stats = {
    tris: chunks.reduce((n, b) => n + b.tris, sc.road.b.tris + sc.fence.b.tris + park.b.tris + sc.grow.g.b.tris), meshes: root.children.length, fixtures: rig.count, dropped: rig.dropped,
    fans: sc.fans.length, trees: trees.length,
    texMB: Math.round(((all.length + L.d.length + P.d.length + Q.d.length + C.width * C.height * 4) * 1.33) / 1e6), buildMs: Math.round(performance.now() - t0),
  };
  const base = { ...TUNE }, win = window as unknown as Record<string, unknown>;
  win.__generated = { stats, root, people: sc.fans.flatMap((f) => f.p), tune(o: Partial<typeof TUNE>) { Object.assign(TUNE, base, o); } };
  undo.push(() => { delete win.__generated; });
  return { update, dispose() { root.removeFromParent(); root.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); for (const f of undo.splice(0).reverse()) f(); } };
}
