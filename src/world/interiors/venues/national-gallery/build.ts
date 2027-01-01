import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import type { Interaction } from '../../../../explore/api';
import { prewarm } from '../../../../perf/precompile';
import { env } from '../../../../render/lighting/shared';
import { textureSet } from '../../../../render/materials/textures';
import { yieldFrame } from '../../kit/atlas';
import type { Batch } from '../../kit/batch';
import type { VenueInstance } from '../../types';
import { loadSheet, SHEET, SHEET2 } from './art';
import { atrium } from './atrium';
import { bakeSteps, filigreeSteps, noiseSteps } from './bake';
import { Clearing } from './clearing';
import { makeSpace } from './collide';
import { crowds } from './crowd';
import { Ctx } from './ctx';
import { dress } from './dress';
import { east } from './east';
import { facades } from './facade';
import { heading, HEADING, LIVE, lx, lz, OX, OZ, VENUE_ID, world } from './frame';
import * as L from './layout';
import { FOLK, glassMaterial, makeUniforms, SCANS, skyMaterial, surfaceMaterial } from './material';
import { Reflections } from './reflect';
import { rooms } from './rooms';

export function* generate(hi: boolean, open = LIVE, sheet?: ImageBitmap | null) {
  const c = new Ctx(hi, open, sheet);
  yield* atrium(c); yield* facades(c); yield* rooms(c); yield* east(c); yield* dress(c);
  return c;
}

/** Geometry with default light [full sky, no occlusion, no extra lamp], built in slices. */
function* geometry(b: Batch): Generator<void, THREE.BufferGeometry> {
  const g = new THREE.BufferGeometry(), n = b.count, S = b.surf.a, S8 = new Uint8Array(n * 4), A = new Uint8Array(n * 4), N = b.nor.out();
  g.setAttribute('position', new THREE.BufferAttribute(b.pos.out(), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(b.uv.out(), 2));
  g.setAttribute('color', new THREE.BufferAttribute(b.colr.out(), 3));
  for (let i = 0; i < n; i++) {
    if (i % 40000 === 39999) yield;
    const o = i * 4, m = i * 3;
    S8[o] = S[o] * 255; S8[o + 1] = S[o + 1] * 255; S8[o + 2] = Math.min(255, S[o + 2] * 32); S8[o + 3] = S[o + 3] * 8;
    A[o] = A[o + 1] = 255;
    if (N[m] === 0 && N[m + 1] === 0 && N[m + 2] === 0) N[m + 1] = 1;
  }
  const over = b.lit;
  for (let i = 0; i < over.length; i += 5) for (let k = 0; k < 4; k++) A[over[i] * 4 + k] = Math.max(0, Math.min(255, over[i + 1 + k] * (k === 2 ? 100 : 255)));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('aSurf', new THREE.BufferAttribute(S8, 4, true));
  g.setAttribute('aLight', new THREE.BufferAttribute(A, 4, true));
  g.setIndex(new THREE.BufferAttribute(b.idx.slice(0, b.ni), 1));
  yield;
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export async function build(ctx: WorldContext, base: number, signal: AbortSignal): Promise<VenueInstance> {
  const t0 = performance.now(), q = ctx.quality;
  let slice = t0, worst = 0;
  const pause = async () => { await yieldFrame(); if (signal.aborted) throw new Error('aborted'); slice = performance.now(); };
  async function drive<T>(g: Generator<void, T>): Promise<T> {
    for (;;) {
      const t = performance.now(), r = g.next(), now = performance.now();
      worst = Math.max(worst, now - t);
      if (r.done) return r.value;
      if (now - slice > 3.5) await pause();
    }
  }
  const scans = Object.values(SCANS).map((n) => textureSet(n).ready);
  const C = await drive(generate(q.level > 0, LIVE, await loadSheet(ctx.assets.url(SHEET), ctx.assets.url(SHEET2))));
  await drive(C.art.steps());
  const noise = await drive(noiseSteps()), bake = await drive(bakeSteps(C.col, C.pools)), fil = await drive(filigreeSteps());
  await Promise.race([Promise.all(scans), new Promise((r) => setTimeout(r, 1500))]);
  await pause();

  const root = new THREE.Group(), inner = new THREE.Group();
  root.name = 'interior:' + VENUE_ID; inner.name = 'gallery-inner';
  root.position.set(OX, base, OZ); root.rotation.y = HEADING; root.add(inner); root.updateMatrixWorld(true);
  root.userData.perfLayer = 'interiors'; root.userData.reflection = false; root.userData.bake = { exclude: true };
  const u = makeUniforms(noise, bake, fil);
  u.uToLocal.value.copy(root.matrixWorld).invert();
  const atlas = C.art.texture(q.anisotropy); u.tAtlas.value = atlas;
  for (const t of [atlas, noise, fil]) if (t) { ctx.renderer.initTexture(t); await yieldFrame(); }
  const works = C.art.sheetTexture(q.anisotropy); u.tWorks.value = works;
  const main = surfaceMaterial(u, 'main'), cheap = surfaceMaterial(u, 'cheap'), move = surfaceMaterial(u, 'move'), signM = surfaceMaterial(u, 'sign'), glass = glassMaterial(u), skyM = skyMaterial(u);
  const geos: THREE.BufferGeometry[] = [], litM: THREE.Mesh[] = [], hide: THREE.Object3D[] = [];
  const add = async (b: Batch, m: THREE.Material, name: string) => {
    if (!b.count) return null;
    await yieldFrame();
    const g = await drive(geometry(b)); geos.push(g);
    const mesh = new THREE.Mesh(g, m); mesh.name = name; mesh.matrixAutoUpdate = false; inner.add(mesh);
    if (m === main) litM.push(mesh); else if (m !== skyM) hide.push(mesh);
    return mesh;
  };
  const group = async (k: Ctx['k'], n: string) => ({ a: await add(k.a, main, n), d: await add(k.d, main, n + '-detail'), g: await add(k.g, glass, n + '-glass') });
  const A = await group(C.k, 'atrium'), W = await group(C.rooms, 'court-wing'), E = await group(C.east, 'city-hall-wing');
  const treads = await add(C.treads, move, 'escalators');
  await add(C.sky, skyM, 'sky');
  const signs = await add(C.sign, signM, 'signs');
  const mask = (await add(C.mask, skyM, 'infill')) ?? new THREE.Group(); mask.visible = false;

  type Pre = { name: string; init(): void; update(): void; preRender(): void };
  const pipe = ctx.services.get<{ pipeline?: { systems: Pre[] } }>('render' as string)?.pipeline;
  const refl = pipe && q.level > 0 ? new Reflections(ctx.renderer, inner, u, litM, cheap, main, hide, mask, q.level > 1 ? 0.6 : 0.5) : null;
  const probeAt = new THREE.Vector3(-16, 3, 2), sun = new THREE.Vector3();
  let gain = 1, last = -1;
  const lightUp = () => {
    const day = 1 - env.night, sky = env.skyColor, lum = sky.r * 0.3 + sky.g * 0.5 + sky.b * 0.2;
    const k = day * THREE.MathUtils.clamp(lum / 0.5, 0.4, 1.2);
    sun.copy(env.sunDir).transformDirection(u.uToLocal.value);
    // Keep the sun high enough to reach the floor through the narrow roof.
    const hz = Math.hypot(sun.x, sun.z) || 1, tilt = THREE.MathUtils.clamp(hz, 0.25, 0.42);
    sun.set((sun.x / hz) * tilt, 1, (sun.z / hz) * tilt).normalize();
    u.uSunL.value.copy(sun);
    const s = THREE.MathUtils.clamp(env.lightIntensity / 4, 0, 1.1) * day * (1 - env.overcast * 0.85) * THREE.MathUtils.smoothstep(env.sunDir.y, 0.05, 0.3);
    const lc = env.lightColor;
    u.uSun.value.set(lc.r * 4.4 * s, lc.g * 4.2 * s, lc.b * 3.8 * s, s > 0.02 ? 1 : 0);
    const inv = 1 / Math.max(lum, 1e-3), mc = (v: number) => 1 + (THREE.MathUtils.clamp(v * inv, 0.5, 1.6) - 1) * 0.35;
    u.uSky.value.set(mc(sky.r), mc(sky.g), mc(sky.b)).multiplyScalar(1.15 * k);
    u.uSkyLow.value.set(1.0, 0.88, 0.76).multiplyScalar((0.4 + 0.6 * s) * k);
    u.uGain.value.set(0.8 + 0.4 * env.night, gain, 1 + 0.5 * env.night, env.night);
    return k + s;
  };

  let hidden = false, forced = false;
  const enclose = (on: boolean) => {
    if (!LIVE && on !== hidden) { hidden = on; ctx.setSurfaceVisible(!on); }
    if (on !== forced) {
      forced = on; const m = (ctx.env.indoorBy ??= {}); if (on) m.gallery = 1; else delete m.gallery; ctx.env.indoor = Math.max(0, ...(Object.values(m) as number[]));
    }
  };
  const show = (g: typeof A, on: boolean, det: boolean) => { if (g.a) g.a.visible = on; if (g.g) g.g.visible = on; if (g.d) g.d.visible = on && det; };

  lightUp(); root.updateMatrixWorld(true);
  if (refl) { last = lightUp(); refl.request(probeAt); for (let i = 0; i < 6; i++) { refl.stepProbe(1); await yieldFrame(); } }
  let cost = 0, tick = 0;
  const crowd = ctx.services.get<{ near?(x: number, y: number, z: number, r: number, max?: number): { pos: { x: number; y: number; z: number }; pose: string }[] }>('crowds' as string);
  const clearing = LIVE ? new Clearing(u.uToLocal.value) : null;
  const frame = () => {
    const t = performance.now(), p = ctx.camera.position, x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base;
    const zone = L.zoneAt(x, y, z);
    const west = zone === 'corr' || zone === 'lib' || zone === 'lobby', deep = zone === 'court' || zone === 'g1' || zone === 'g2';
    enclose(!!zone && (zone !== 'atrium' || L.inAtrium(x, z)));
    if (clearing) clearing.indoors = !!zone;
    inner.visible = LIVE || !!zone;
    if (!inner.visible) return;
    const dist = Math.min(...L.DOORS.map((d) => Math.hypot(d.x - x, d.z - z)));
    const e = Math.max(1, env.baseExposure);
    gain = zone ? 1 : THREE.MathUtils.lerp(Math.min(1, Math.pow(6 / e, 0.5)), 1, THREE.MathUtils.clamp(env.indoor, 0, 1));
    const sig = lightUp(); u.uClock.value = env.time;
    const close = !!zone || dist < 15, east = deep || zone === 'spine' || zone === 'upper';
    // The atrium stays drawn wherever a sight line reaches it.
    show(A, !deep && zone !== 'lobby', close);
    show(W, west || (zone === 'atrium' && y > 6), west || x < -20);
    show(E, east || (zone === 'atrium' && (y > 6 || y < 4)), east || y < 0);
    if (treads) treads.visible = close && !west;
    if (signs) signs.visible = close;
    const level = y > L.F2 + 0.3 && x > L.XI - 1 ? L.F2 : y > L.F1 + 0.3 ? L.F1 : y > L.F0 + 0.2 ? L.F0 : L.FB;
    if (zone && (tick++ % 6 === 0 || env.capture)) {
      const near = crowd?.near?.(p.x, base + level, p.z, 18, FOLK * 2).filter((q) => Math.abs(q.pos.y - base - level) < 0.3) ?? [];
      u.uFolk.value.forEach((v, i) => { const q = near[i]; if (q) v.set(lx(q.pos.x, q.pos.z), level, lz(q.pos.x, q.pos.z), q.pose.startsWith('sit') ? 1.2 : 1.65); else v.y = -99; });
    }
    if (refl) {
      if (!refl.busy && Math.abs(sig - last) > 0.25) { last = sig; refl.request(probeAt); if (env.capture) refl.stepProbe(6); }
      if (refl.busy) { const v = A.a!.visible; A.a!.visible = true; refl.stepProbe(1); A.a!.visible = v; }
      if (zone) refl.planar(ctx.camera, level, base);
      else u.uRefl.value.y = 0;
    }
    cost += (performance.now() - t - cost) * 0.05;
  };
  const pre: Pre = { name: VENUE_ID, init() {}, update() {}, preRender: frame };
  
  await prewarm(root, { timeoutMs: 3000, shadows: false });
  if (signal.aborted) { dispose(); throw new Error('aborted'); }
  pipe?.systems.push(pre);
  await clearing?.sync(ctx.scene);
  frame();
  let tris = 0; for (const g of geos) tris += g.index!.count / 3;
  const buildMs = performance.now() - t0;
  root.userData.stats = () => ({ tris, meshes: geos.length, buildMs, worstSlice: worst, cpuMs: cost });

  function dispose() {
    enclose(false); clearing?.restore();
    const i = pipe?.systems.indexOf(pre) ?? -1; if (i >= 0) pipe!.systems.splice(i, 1);
    refl?.dispose();
    for (const g of geos) g.dispose();
    for (const m of [main, cheap, move, signM, glass, skyM]) m.dispose();
    noise.dispose(); bake.dispose(); fil.dispose(); atlas?.dispose(); works?.dispose(); C.art.sheet?.close();
    root.clear();
  }
  const ground = (x: number, z: number) => ctx.world.groundHeight(x, z);
  return {
    object: root,
    spaces: [makeSpace(C.col, base, ground)],
    crowds: crowds(base, C.spots),
    interactions: (ex) => L.LIFTS.flatMap((s, i) => L.LIFTS.filter((o) => o !== s).map((o, j): Interaction => ({
      id: `${VENUE_ID}:lift-${i}-${j}`, pos: world(s.x + (j ? 1.6 : -1.6), s.y, s.z + s.dz * 0.8, base), radius: 1.6, priority: 1, label: `Take lift to ${o.name}`,
      activate: () => void ex.walk({ pos: world(o.x, o.y, o.z + o.dz * 2.6, base), heading: heading(0, o.dz) }, { fade: true }),
    }))),
    contains: (p) => !!L.zoneAt(lx(p.x, p.z), p.y - base, lz(p.x, p.z)),
    update: (f) => { if (clearing && f.frame % 20 === 0) void clearing.sync(ctx.scene); if (!pipe) frame(); },
    dispose,
  };
}
