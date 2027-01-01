import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { prewarm } from '../../../../perf/precompile';
import { addIndoorFixtures, addIndoorSpace } from '../../../../render/lighting/indoor';
import { env } from '../../../../render/lighting/shared';
import { FD } from '../../../landmarks/flower-dome-cloud-forest/shape';
import { Atlas, fitText, yieldFrame } from '../../kit/atlas';
import type { VenueInstance } from '../../types';
import { Aperture } from './aperture';
import { loadAtlas } from './bake';
import { makeSpace } from './collide';
import { crowds } from './crowd';
import { Field } from './field';
import { Flora } from './flora';
import { doorO, doorT, OX, OZ, TOP, VENUE_ID } from './frame';
import { Geo } from './geo';
import { buildGround } from './ground';
import { bakeLight, SunShadow } from './light';
import { plant } from './planting';
import { makeSpecies } from './plants';
import { furnish } from './props';
import { packScans, scansReady } from './scans';
import type { World } from './scene';
import { depthMaterial, makeUniforms, plantMaterial, surfMaterial } from './shaders';
import { clamp, inRing, mix, ringSD, sstep, type P2 } from './util';

/** Generates all geometry and placement. Safe without a DOM. */
export function* generate(density: number) {
  const f = new Field(); yield* f.build();
  const W: World = { ground: new Geo(), hard: new Geo(), detail: new Geo(), inst: [], lamps: [], spots: [], signs: [] };
  const species = yield* makeSpecies();
  const edges = yield* buildGround(f, W, 2);
  yield* plant(f, W, species, edges, density);
  yield* furnish(f, W, edges);
  return { f, W, species, edges };
}

function paintSigns(W: World, aniso: number) {
  const A = new Atlas(1024, 2048);
  for (const s of W.signs) {
    const [u0, v0, u1, v1] = A.draw(500, 140, (g, w, h) => {
      g.fillStyle = s.bg; g.fillRect(0, 0, w, h); g.fillStyle = s.fg;
      fitText(g, s.text, w / 2, h * 0.4, w - 40, 58, '"Helvetica Neue",Arial,sans-serif', 600);
      if (s.sub) { g.globalAlpha = 0.75; fitText(g, s.sub, w / 2, h * 0.78, w - 60, 26, '"Helvetica Neue",Arial,sans-serif', 400); }
    });
    for (const [g, q] of s.quads) for (let i = 0; i < 4; i++) { const o = (q + i) * 2; g.uv.a[o] = mix(u0, u1, g.uv.a[o]); g.uv.a[o + 1] = mix(v0, v1, g.uv.a[o + 1]); }
  }
  return A.texture(aniso);
}

export async function build(ctx: WorldContext, base: number, signal: AbortSignal): Promise<VenueInstance> {
  const t0 = performance.now(), q = ctx.quality, r = ctx.renderer;
  let slice = t0, worst = 0;
  const pause = async () => { await yieldFrame(); if (signal.aborted) throw new Error('aborted'); slice = performance.now(); };
  const maybe = async () => { const now = performance.now(); worst = Math.max(worst, now - slice); if (now - slice > 4) await pause(); };
  async function drive<T>(g: Generator<void, T>): Promise<T> {
    for (;;) {
      const t = performance.now(), s = g.next(), now = performance.now();
      worst = Math.max(worst, now - t);
      if (s.done) return s.value;
      if (now - slice > 4) await pause();
    }
  }
  const ready = scansReady(), loading = loadAtlas((p) => ctx.assets.url(p), q.level);
  const { f, W, species, edges } = await drive(generate([0.5, 0.85, 1, 1.15][q.level]));
  const far = new Geo(); await drive(buildGround(f, W, 6, far, edges));
  const light = await drive(bakeLight(f, W, species));
  await Promise.race([ready, new Promise((res) => setTimeout(res, 3000))]);
  await pause();
  const atlas = await loading; await maybe();
  const scans = packScans(r, q.level > 1 ? 1024 : 512);
  const signs = paintSigns(W, q.anisotropy);
  const u = makeUniforms();
  u.tLeaf.value = atlas.albedo; u.tLeafD.value = atlas.data; u.tScan.value = scans.a; u.tBark.value = atlas.bark ?? atlas.data;
  u.tOcc.value = light.occ; u.tLamp.value = light.lamp; u.tSign.value = signs; u.uOrigin.value.set(OX, base, OZ);

  const root = new THREE.Group(); root.name = 'interior:' + VENUE_ID;
  root.position.set(OX, base, OZ); root.userData.perfLayer = 'interiors'; root.userData.reflection = false; root.userData.noReflection = true; root.userData.bake = { exclude: true };
  const pm = plantMaterial(u), fm = plantMaterial(u, true), sm = surfMaterial(u), di = depthMaterial(u, true), ds = depthMaterial(u, false);
  const fadeIn = { value: 1 }, fadeOut = { value: -1 }, smIn = surfMaterial(u, fadeIn), smOut = surfMaterial(u, fadeOut);
  const flora = new Flora(species, W.inst, pm, fm, di, u, [0.8, 1.3, 1.7, 2.1][q.level], q.level ? 0 : 1);
  const meshes = ([['ground', W.ground], ['hard', W.hard], ['detail', W.detail], ['far', far]] as const).map(([n, g]) => { const m = new THREE.Mesh(g.build(), sm); m.name = 'fd-' + n; m.matrixAutoUpdate = false; root.add(m); return m; });
  root.add(flora.root); root.updateMatrixWorld(true);
  const shadow = new SunShadow(u, flora.casters, [meshes[0].geometry, meshes[1].geometry], ds, q.level ? 2048 : 1024);

  const inside = (x: number, y: number, z: number) => y > -1.5 && y < TOP + 2 && (inRing(x, z, FD.ring) || (Math.abs(doorT(x, z)) < 5 && doorO(x, z) < 1 && doorO(x, z) > -8));
  const L = u.uSunL.value;
  const look = addIndoorSpace({ kind: 'conservatory', contains: (p) => inside(p.x - OX, p.y - base, p.z - OZ), priority: 1, look: { key: 0.14, sky: 1.2, saturation: 1.05, tame: 0.15 } });
  const offFix = addIndoorFixtures(W.lamps.filter((l) => l.up > 0.5).map((l) => ({ position: { x: OX + l.x, y: base + l.y + 2, z: OZ + l.z }, color: new THREE.Color(l.c[0], l.c[1], l.c[2]).getHex(), strength: 0.6, range: 6, focus: 0.2 })));
  const lightUp = () => {
    const day = 1 - env.night, sky = env.skyColor, lum = Math.max(1e-4, sky.r * 0.3 + sky.g * 0.5 + sky.b * 0.2);
    L.copy(env.sunDir); if (L.y < 0.25) { L.y = 0.25; L.normalize(); }
    const sunI = clamp(env.lightIntensity / 4, 0, 1.1) * day * (1 - env.overcast * 0.85) * sstep(0.03, 0.25, env.sunDir.y);
    if (sunI > 0.01) shadow.update(r, L);
    const lc = env.lightColor, k = 2.7 * sunI;
    u.uSun.value.set(lc.r * k, lc.g * k, lc.b * k, 1);
    // Daylight through the glazing, slightly neutralised.
    const amb = (3.0 + env.overcast * 0.4) * clamp(lum / 0.5, 0.3, 1.3) * day;
    const tint = (c: number) => (1 + (clamp(c / lum, 0.5, 1.6) - 1) * 0.4) * amb;
    const moon = 0.02 * env.night;
    u.uSky.value.set(tint(sky.r) * 1.0 + moon * 0.75, tint(sky.g) * 0.98 + moon * 0.9, tint(sky.b) * 1.06 + moon * 1.25);
    u.uBounce.value.set(0.8, 0.78, 0.72).multiplyScalar((0.9 + 0.7 * sunI) * day).addScalar(moon * 0.4);
    const lamps = sstep(0.05, 0.7, env.night);
    u.uGain.value.set(lamps * 0.14, 1, mix(0.25, 0.25, env.night), env.night);
    const n = env.night;
    look.look.key = mix(0.132, 0.055, n); look.look.sky = mix(1.4, -1.5, n); look.look.saturation = mix(0.97, 1.05, n); look.look.tame = mix(0.1, 0.1, n); look.look.clarity = 0.2; look.look.lift = mix(1.9, 1.0, n); look.look.shadows = n > 0.5 ? [0.8, 1] : [1.05, 1.35]; look.look.white = n > 0.5 ? [0, -3] : [-0.3, 2.5];
  };
  const aperture = new Aperture(base);
  let cost = 0, away = 1;
  const shell = FD.ring.filter((_, i) => i % 4 === 0) as P2[];
  const frame = () => {
    const t = performance.now(), p = ctx.camera.position, x = p.x - OX, z = p.z - OZ;
    // Detail thins gradually with distance from the glazing.
    const out = Math.max(ringSD(x, z, shell), p.y - base - TOP);
    away = sstep(-8, 12, out);
    const full = 1 - sstep(0.4, 0.7, away), fading = full > 0 && full < 1;
    lightUp(); u.uClock.value = env.time;
    aperture.dim.value = 1 - 0.8 * sstep(0.2, 0.8, env.night) * full;
    fadeIn.value = full; fadeOut.value = -Math.max(full, 1e-3);
    for (let i = 0; i < 3; i++) { meshes[i].visible = full > 0; meshes[i].material = fading ? smIn : sm; }
    meshes[3].visible = full < 1; meshes[3].material = fading ? smOut : sm;
    flora.update(ctx.camera, root.position, away);
    cost += (performance.now() - t - cost) * 0.05;
  };
  frame();
  const warm = [smIn, smOut].map((m) => { const o = new THREE.Mesh(meshes[3].geometry, m); root.add(o); return o; });
  await prewarm(root, { timeoutMs: 1500, shadows: false });
  root.remove(...warm);
  await aperture.sync(ctx.scene);
  type Pre = { name: string; init(): void; update(): void; preRender(): void };
  const pipe = ctx.services.get<{ pipeline?: { systems: Pre[] } }>('render' as string)?.pipeline;
  const pre: Pre = { name: VENUE_ID, init() {}, update() {}, preRender: frame };
  // Ahead of the water pass, so culling is current.
  pipe?.systems.unshift(pre);
  const fixed = W.ground.tris + W.hard.tris + W.detail.tris, buildMs = performance.now() - t0;
  root.userData.stats = () => ({ tris: (meshes[3].visible ? far.tris : 0) + (meshes[0].visible ? fixed : 0) + flora.tris, fixed, away, draws: flora.draws + meshes.filter((m) => m.visible).length, plants: W.inst.length, buildMs, worstSlice: worst, cpuMs: cost });
  root.userData.uniforms = u;

  return {
    object: root,
    spaces: [makeSpace(f, base, (x, z) => ctx.world.groundHeight(x, z))],
    crowds: crowds(f, base, W.spots),
    contains: (p) => inside(p.x - OX, p.y - base, p.z - OZ),
    update: (fi) => { if (fi.frame % 20 === 0) void aperture.sync(ctx.scene); if (!pipe) frame(); },
    dispose() {
      aperture.restore(); offFix(); look.release();
      const i = pipe?.systems.indexOf(pre) ?? -1; if (i >= 0) pipe!.systems.splice(i, 1);
      shadow.dispose(); flora.dispose();
      for (const m of meshes) m.geometry.dispose();
      for (const m of [pm, fm, sm, smIn, smOut, di, ds]) m.dispose();
      atlas.dispose(); scans.dispose(); signs.dispose(); light.occ.dispose(); light.lamp.dispose();
      root.clear();
    },
  };
}
