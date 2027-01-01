import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { addLights, env, type LocalLightDesc, type RenderSystem } from '../../../../render/lighting/shared';
import { budgetTier } from '../../../../perf/budgets';
import type { Track } from '../../../../sim/track';
import type { CrowdsService } from '../../../crowds/api';
import { crowdHotspots } from '../../../crowds/sim/crowdplan';
import { landmarkIndex } from '../../../landmarks/_kit/api';
import { crowdHandover } from '../../../trackside/host';
import type { SpectatorArea, Trackside } from '../../../trackside/types';
import { addClearance, trunksNear } from '../../../vegetation/core/api';
import { STRIDE, type Buf, type Rect, type V } from '../../stretch/dress/geo';
import { Cutter } from '../../stretch/dress/road';
import { LightField } from '../../stretch/dress/site';
import { glowMesh } from '../../stretches/causeway/fx';
import { weight } from '../fixtures/gate';
import { fitKitRoad, offRoad } from '../fixtures/kitroad';
import { SYSTEM as ID } from './gate';
import { Grade, type PostLike } from './grade';
import { TILE_LAYERS, makeUniforms, material, type Fixture } from './light';
import { Plan, bounds } from './plan';
import { Pickups } from './pickups';
import { Scene } from './scene';
import { shared } from './share';

const DIR = 'lookdev/trials/fixtures2/';

export const TUNE = {
  /** Fixed stops from the sky's base exposure. */
  ev: -0.9,
  gain: 0.56, sky: 1, sheen: 1, emit: 1.2, halo: 0.45,
  /** Engine lights for karts, people and trees, relative to the fixtures. */
  live: 0.45,
  /** Share of the pickups' own glow that is kept. */
  items: 0.5,
  /** Output of the game's road under this exposure. */
  road: 0.6,
  contrast: 1.1,
};

interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null }

const bitmap = (b: ArrayBuffer, o: ImageBitmapOptions) => createImageBitmap(new Blob([b], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...o });
function pixels(b: ImageBitmap) {
  const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(b, 0, 0); return new Uint8Array(x.getImageData(0, 0, b.width, b.height).data.buffer);
}
function engineLight(l: Fixture, k: number): LocalLightDesc {
  return {
    position: { x: l.p[0], y: l.p[1], z: l.p[2] }, color: l.hex, intensity: l.k * k, range: Math.min(l.range, 40), preset: 'window', mode: 'night', ownerBaked: true,
    ...(l.dir ? { direction: { x: l.dir[0], y: l.dir[1], z: l.dir[2] }, cone: Math.min(l.flood ? 1.0 : 1.3, (l.cone ?? 1) + 0.05) } : {}),
  };
}

/** `dispose(true)` gives the kit its spectators back for the rest of the race and returns their release. */
export interface Trial { stats: Record<string, unknown>; update(): void; dispose(restore?: boolean): () => void }

export async function buildTrial(ctx: WorldContext, race: RaceSession, t: Track): Promise<Trial | null> {
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  const span = bounds(t);
  if (!ts?.cut || !pipe || !span) return null;
  const [S0, S1] = span, hi = budgetTier(ctx.quality) !== 'medium', px = hi ? 1024 : 512;
  const t0 = performance.now();
  const [rects, ra, rc] = await Promise.all([assetIO.tryJson<Record<string, Rect[]>>(DIR + 'atlas.json'), assetIO.tryRead(DIR + 'tiles.webp'), assetIO.tryRead(DIR + 'atlas.webp')]);
  if (!rects || !ra || !rc) return null;
  const [A, C] = await Promise.all([bitmap(ra, { resizeWidth: px, resizeHeight: px * TILE_LAYERS, resizeQuality: 'high' }), bitmap(rc, { imageOrientation: 'flipY' })]);
  const tiles = new THREE.DataArrayTexture(pixels(A), px, px, TILE_LAYERS);
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.generateMipmaps = true; tiles.minFilter = THREE.LinearMipmapLinearFilter; tiles.magFilter = THREE.LinearFilter; tiles.anisotropy = hi ? 8 : 4; tiles.needsUpdate = true;
  const atlas = new THREE.Texture(C); atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = hi ? 8 : 4; atlas.needsUpdate = true;
  const undo: (() => void)[] = [() => { tiles.dispose(); atlas.dispose(); }];

  // Read the surroundings.
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const mid = t.pointAt(0, (S0 + S1) / 2, 0, 0), reach = (S1 - S0) / 2 + 60;
  const trunks = new Map<string, ReturnType<typeof trunksNear>[number]>();
  for (let s = S0; s <= S1 + 40; s += 60) { const q = t.pointAt(0, Math.min(s, S1), 0, 0); for (const k of trunksNear(q.x, q.z, 60)) trunks.set(`${k.x.toFixed(1)},${k.z.toFixed(1)}`, k); }
  const t1 = performance.now();
  const P = new Plan(t, S0, S1, {
    ground(x, z, ref) { const h = roads?.surfaceAt?.(x, z, ref); return h && h.kind !== 'water' ? { y: h.y, kind: h.kind } : { y: ctx.world.groundHeight(x, z), kind: 'ground' }; },
    landmarks: landmarkIndex.near(mid.x, mid.z, reach), trunks: [...trunks.values()], gathers: crowdHotspots(race.track).filter((g) => g.s > S0 - 60 && g.s < S1 + 60),
  });
  const sc = new Scene(t, P, rects, hi), t2 = performance.now();

  // Clear what this replaces.
  const box = new THREE.Box3();
  for (const q of P.st) box.expandByPoint(new THREE.Vector3(...q.p));
  box.expandByScalar(30);
  const inside = (x: number, y: number, z: number, r: number, pad = 0.5, below = -1.5) => { const l = P.loc(x, z); return !!l && l.s > S0 + pad && l.s < S1 - pad && l.out < r && y - l.y > below && y - l.y < 20; };
  let cut = 0; const taken = (_g: THREE.BufferGeometry, gone: number[]) => { cut += gone.length / 3; };
  // Structure under a raised deck stays, and so do the kit's road, paint and ramps.
  const onRamp = (x: number, y: number, z: number) => { const l = P.loc(x, z)!; return l.out < -0.5 && y - l.y < 4 && P.ramps.some((r) => l.s > r.s - r.length - 1.5 && l.s < r.s + 1); };
  undo.push(ts.cut({ layers: ['solid', 'detail', 'fence', 'sign', 'feature', 'fx'], box, taken, hit: (x, y, z) => inside(x, y, z, 14, 0.5, -0.25) && !onRamp(x, y, z) }));
  // The kit cannot take its spectators back, so they return through a handover of our own.
  const mine = (a: SpectatorArea) => a.s0 > S0 && a.s1 < S1;
  ts.dropSpectators?.(mine);
  const ring = (e: number, a = S0, b = S1): [number, number][] => {
    const L: [number, number][] = [], R: [number, number][] = [];
    for (let s = a; ; s = Math.min(b, s + 6)) { const p = P.out(s, 1, e), q = P.out(s, -1, e); L.push([p[0], p[2]]); R.push([q[0], q[2]]); if (s >= b) break; }
    return [...L, ...R.reverse()];
  };
  const ys = P.st.map((q) => q.p[1]), band = { minY: Math.min(...ys) - 2, maxY: Math.max(...ys) + 16 };
  ctx.exclusions.addMask(ID, { ring: ring(4), appliesTo: ['furniture', 'signs', 'lamps'], ...band });
  undo.push(() => ctx.exclusions.removeOwner(ID));
  const clear = addClearance({ polygon: ring(3), affects: 'understory' }); undo.push(() => clear.remove());
  const cutter = new Cutter(); undo.push(() => cutter.restore());

  // Bounce: a share of each fixture's output, spread from where its beam lands.
  const field = new LightField(sc.lights.map((l) => {
    const r = l.flood ? 12 : 3, p: V = l.dir ? [l.p[0] + l.dir[0] * r, l.p[1] + l.dir[1] * r, l.p[2] + l.dir[2] * r] : l.p;
    return { p: [p[0], Math.max(p[1], P.at(l.s).p[1] + 1.5), p[2]] as V, c: l.c, k: l.k * 0.07, r: l.flood ? 26 : 12 };
  }), [0, 0, 0]);
  const bounce = (x: number, y: number, z: number, nx: number, ny: number, nz: number, o: V) => field.eval(x, y, z, nx, ny, nz, o);

  const U = makeUniforms(tiles, atlas);
  const root = new THREE.Group(); root.name = ID; root.userData.perfLayer = 'lookdev';
  const mesh = (b: Buf, m: THREE.Material, name: string) => { const o = new THREE.Mesh(b.geometry(), m); o.name = 'fixtures2-' + name; o.matrixAutoUpdate = false; o.userData.noReflection = true; root.add(o); return o; };
  const mats = [material(U, 'solid', hi), material(U, 'fence')];
  undo.push(() => mats.forEach((m) => m.dispose()));
  let tris = 0;
  const parts: THREE.Mesh[] = [];
  for (const g of sc.chunks.values()) { sc.rig.bake(g.b, bounce); tris += g.b.tris; parts.push(mesh(g.b, mats[0], 'solid')); }
  {
    const a = sc.fence.b.a, o: V = [0, 0, 0];
    for (let i = 0; i < sc.fence.b.n * STRIDE; i += STRIDE) { sc.rig.eval(a[i], a[i + 1], a[i + 2], 0, 1, 0, o, undefined, 1); a[i + 16] = o[0]; a[i + 17] = o[1]; a[i + 18] = o[2]; }
  }
  mesh(sc.fence.b, mats[1], 'fence').renderOrder = 3;
  const cEnv = { value: new THREE.Vector4(1, 0.2, 1, 1) };
  const glow = glowMesh(sc.halos, cEnv); glow.name = 'fixtures2-glow'; glow.userData.noReflection = true; root.add(glow); undo.push(() => (glow.material as THREE.Material).dispose());
  race.root.add(root);
  const t3 = performance.now();

  let release: (() => void) | null = null, liveK = -1;
  const relight = () => {
    const k = TUNE.live; if (liveK === k) return;
    liveK = k; release?.(); release = k > 0 ? addLights(sc.live.map((l) => offRoad(engineLight(l, (Math.PI / 3.1) * k)))) : null;
  };
  relight(); undo.push(() => release?.());

  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds) {
    // Authored groups take over the ground around them; the crowd system's own gatherings stay.
    const h = crowds.place({ id: `${ID}:fans`, owner: 'lookdev', count: sc.fans.length, style: 'spectator', fixedCount: true, inRaces: true, radius: 220, spots: sc.fans });
    if (h) undo.push(() => h.release());
  }

  const grade = new Grade(pipe.post as unknown as PostLike | null), run = { s0: S0, s1: S1 };
  const road = fitKitRoad(ts.group, ctx.cityRoot, TUNE.road); undo.push(road.release);
  let hint = (S0 + S1) / 2;
  const picks = new Pickups(race.root); undo.push(() => picks.dispose());
  // Closure props of the edge layer give way along the stretch only.
  const cleared = new WeakMap<THREE.Object3D, number>(), M4 = new THREE.Matrix4(), at = new THREE.Vector3(), hidden = new Map<THREE.BatchedMesh, Map<number, THREE.Matrix4>>();
  const clearEdge = () => {
    race.root.getObjectByName('edge')?.children.forEach((o) => {
      const b = o as THREE.BatchedMesh;
      if (!b.isBatchedMesh) { if (!cleared.has(o)) { cleared.set(o, 0); if ((o as THREE.Mesh).isMesh) cutter.cut(o as THREE.Mesh, box, (x, y, z) => inside(x, y, z, 12)); } return; }
      const tex = (b as unknown as { _matricesTexture?: THREE.Texture })._matricesTexture;
      if (tex && cleared.get(b) === tex.version) return;
      let h = hidden.get(b); if (!h) hidden.set(b, (h = new Map()));
      for (let i = 0; i < b.maxInstanceCount; i++) {
        if (!b.getVisibleAt(i)) continue;
        b.getMatrixAt(i, M4);
        const e = M4.elements;
        if (!box.containsPoint(at.set(e[12], e[13], e[14]))) { h.delete(i); continue; }
        if (inside(e[12], e[13], e[14], 12)) { h.set(i, M4.clone()); b.setMatrixAt(i, M4.makeScale(0, 0, 0).setPosition(at)); }
        else if (e[0] !== 0 || e[2] !== 0) h.delete(i);
      }
      if (tex) cleared.set(b, tex.version);
    });
  };
  undo.push(() => { for (const [b, h] of hidden) for (const [i, m] of h) { b.getMatrixAt(i, M4); if (M4.elements[0] === 0 && M4.elements[2] === 0) b.setMatrixAt(i, m); } });
  const first: RenderSystem = { name: ID + ':yield', init() {}, update() {}, preRender() { grade.yield(); } };
  const sys: RenderSystem = {
    name: ID, init() {}, update() {},
    preRender(c) {
      const cam = c.camera.position, dist = box.distanceToPoint(cam);
      let w = 0;
      if (dist < 120) { const l = t.locateOn(0, cam.x, cam.y, cam.z, hint); w = weight(run, l.s, l.outside); if (w > 0) hint = l.s; }
      grade.apply(w, TUNE.ev, TUNE.contrast); road.apply(w); picks.k.value.set(w, TUNE.items, 1); root.visible = dist < 400;
      if (!root.visible) return;
      clearEdge();
      for (const m of parts) { const b = m.geometry.boundingSphere!; m.visible = b.center.distanceTo(cam) - b.radius < 320; }
      const expo = env.baseExposure * 2 ** TUNE.ev;
      U.fK.value.set(1 / expo, TUNE.gain, TUNE.sky, 1); U.fM.value.set(1, 1, TUNE.sheen, TUNE.emit);
      cEnv.value.set(1, (0.45 * TUNE.halo) / expo, 1, 1);
      relight();
    },
  };
  pipe.systems.unshift(first); pipe.systems.push(sys);
  undo.push(() => { grade.release(); for (const x of [first, sys]) { const i = pipe.systems.indexOf(x); if (i >= 0) pipe.systems.splice(i, 1); } });

  let tick = 0;
  const update = () => {
    if (tick++ % 30) return;
    picks.find();
    // Stay behind stretches that grade after this one started.
    if (picks.k.value.x > 0 && pipe.systems[pipe.systems.length - 1] !== sys) { pipe.systems.splice(pipe.systems.indexOf(sys), 1); pipe.systems.push(sys); }
  };
  update();
  const stats = { span, tris, draws: root.children.length, fixtures: sc.lights.length, floods: sc.lights.filter((l) => l.flood).length, live: sc.live.length, spans: P.spans.length, gantries: P.gantries.map(Math.round), fronts: P.fronts.length, trees: P.trees.length, fans: sc.fans.length, cut, buildMs: Math.round(performance.now() - t0), sceneMs: Math.round(t2 - t1), bakeMs: Math.round(t3 - t2) };
  (window as unknown as Record<string, unknown>).__fixtures2 = { TUNE, stats, root };
  shared.live = { plan: P, scene: sc, root, bounce, gain: TUNE.gain, ev: TUNE.ev }; undo.push(() => { shared.live = null; });
  return { stats, update, dispose(restore) {
    root.removeFromParent(); root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const f of undo.splice(0).reverse()) f();
    const back = restore ? crowdHandover(ctx, (ts.spectators ?? []).filter(mine)) : null;
    return () => back?.release();
  } };
}
