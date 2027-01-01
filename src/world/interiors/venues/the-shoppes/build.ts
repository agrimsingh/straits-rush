import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import type { Interaction } from '../../../../explore/api';
import { env } from '../../../../render/lighting/shared';
import { textureSet } from '../../../../render/materials/textures';
import { yieldFrame } from '../../kit/atlas';
import { Batch } from '../../kit/batch';
import type { VenueInstance } from '../../types';
import { Colliders, makeSpace } from './collide';
import { crowds } from './crowd';
import { dress, MRT, type Seat } from './dress';
import { HEADING, lx, lz, OX, OZ, VENUE_ID, world } from './frame';
import * as hall from './hall';
import { screens } from './screens';
import { bake, Kit, sized } from './geo';
import * as L from './layout';
import { deckSteps, glassMaterial, makeUniforms, noiseSteps, planSteps, SCANS, skyMaterial, surfaceMaterial } from './material';
import { Reflections } from './reflect';
import { shopSteps } from './shop';
import { Signs } from './signs';
import { Steps } from './steps';
import { TENANTS } from './tenants';
import { indoorLook } from './look';
import { upper } from './upper';

interface TransitLike { visit?(id: string): Promise<void>; stations?(): { id: string; interior?: boolean }[] }

/** Generates every mesh and collider. Safe without a DOM. */
export function* generate(detail: number) {
  const col = new Colliders(); yield; const signs = new Signs(); yield;
  const sign = new Batch(), shell = new Kit(sized(90000), sized(90000), new Batch(), sign); yield;
  // The first use of each font is slow; pay for it one label at a time.
  for (const f of ['serif', 'sans', 'grotesk'] as const) { signs.text('A', f, 600); yield; }
  const mask = new Batch(), leaves = sized(50000);
  hall.floors(shell); yield; yield* hall.balconies(shell); yield;
  const top = yield* upper(signs, shell, leaves); yield;
  hall.infillWalls(shell); yield; hall.endWalls(shell, mask); yield; yield* hall.escalators(shell); yield; yield* screens(shell, signs); yield;
  const { blobs, seats } = yield* dress(shell, signs, col, top.k); yield;
  const mk = (i: number) => ({ z: 28 + i * 18, near: i < 2, k: new Kit(new Batch(), new Batch(), new Batch(), sign), cells: [-1, 1].map((s) => ({ x: s * 12, z: 28 + i * 18, d: sized(40000), f: new Batch() })) });
  const chunks: ReturnType<typeof mk>[] = [];
  for (let i = 0; i < 6; i++) { chunks.push(mk(i)); yield; }
  const seen: Record<string, number> = {};
  const decor: Seat[] = [...seats];
  for (const s of L.SLOTS) {
    const key = (s.side < 0 ? 'c' : 'v') + s.level, i = (seen[key] = (seen[key] ?? -1) + 1), t = TENANTS[key][i % TENANTS[key].length];
    const mz = (s.z0 + s.z1) / 2, rot = s.side < 0 ? Math.PI / 2 : -Math.PI / 2;
    const ch = chunks[Math.max(0, Math.min(5, Math.floor((mz - 19) / 18)))];
    const cell = ch.cells[s.side > 0 ? 1 : 0], kit = new Kit(ch.k.a, cell.d, ch.k.g, sign, cell.f);
    yield* kit.steps(s.x, s.y, mz, rot, (function* () {
      const res = yield* shopSteps(kit, signs, { ...t, width: s.z1 - s.z0, height: s.level && s.side > 0 ? s.h - 0.05 : s.h, depth: s.depth, walkIn: s.open ? s.gap : undefined, pier: L.PIER - 0.05, inset: L.INSET, detail: s.open ? detail : detail * (s.level ? 0.6 : 1) });
      const c = Math.cos(rot), sn = Math.sin(rot);
      const X = (x: number, z: number) => s.x + x * c + z * sn, Z = (x: number, z: number) => mz - x * sn + z * c;
      for (const o of res.obstacles) { if (s.open) col.rect(X(o.x, o.z), Z(o.x, o.z), o.hw, o.hd, rot, s.y); blobs.push({ x: X(o.x, o.z), z: Z(o.x, o.z), r: o.hd, rz: o.hw, level: s.level }); }
      for (const p of res.spots) decor.push({ x: X(p.x, p.z), y: s.y, z: Z(p.x, p.z), dx: X(p.fx, p.fz) - X(p.x, p.z), dz: Z(p.fx, p.fz) - Z(p.x, p.z), pose: p.pose });
    })());
    yield;
  }
  return { col, signs, sign, shell, top, mask, leaves, chunks, blobs, seats: decor };
}

export async function build(ctx: WorldContext, base: number, signal: AbortSignal): Promise<VenueInstance> {
  const t0 = performance.now();
  const q = ctx.quality;
  let slice = performance.now(), worst = 0;
  const pause = async () => { await yieldFrame(); if (signal.aborted) throw new Error('aborted'); slice = performance.now(); };
  async function drive<T>(g: Generator<void, T>): Promise<T> {
    for (;;) {
      const t = performance.now(), r = g.next(), now = performance.now();
      worst = Math.max(worst, now - t);
      if (r.done) return r.value;
      if (now - slice > 5) await pause();
    }
  }
  const scans = Object.values(SCANS).map((n) => textureSet(n).ready);
  const G = await drive(generate(q.level ? 0.4 + 0.6 * Math.min(1, q.density.props) : 0.4));
  const noise = await drive(noiseSteps()), plan = await drive(planSteps(G.blobs));
  await Promise.race([Promise.all(scans), new Promise((r) => setTimeout(r, 1500))]);
  await pause();
  const root = new THREE.Group();
  root.name = 'interior:' + VENUE_ID;
  root.position.set(OX, base, OZ); root.rotation.y = HEADING;
  root.updateMatrixWorld(true);
  root.userData.perfLayer = 'interiors'; root.userData.reflection = false;

  const deck = q.level > 1 ? null : await drive(deckSteps());
  if (deck) noise.anisotropy = q.anisotropy;
  const u = makeUniforms(noise, plan, deck); await pause();
  u.uToLocal.value.copy(root.matrixWorld).invert();
  const atlas = G.signs.texture(q.anisotropy); await pause();
  u.tAtlas.value = atlas;
  const main = surfaceMaterial(u, 'main'), cheap = surfaceMaterial(u, 'cheap'), signM = surfaceMaterial(u, 'sign'), glass = glassMaterial(u), skyM = skyMaterial(u);

  const geos: THREE.BufferGeometry[] = [], lit: THREE.Mesh[] = [], hide: THREE.Object3D[] = [];
  const add = async (b: Batch, m: THREE.Material, name: string) => {
    if (!b.count) return null;
    const g = await drive(bake(b));
    geos.push(g);
    const mesh = new THREE.Mesh(g, m); mesh.name = name; mesh.matrixAutoUpdate = false;
    root.add(mesh);
    if (m === main) lit.push(mesh); else if (m === glass) hide.push(mesh);
    return mesh;
  };
  await add(G.shell.a, main, 'shell'); await yieldFrame(); await add(G.top.sky, skyM, 'sky');
  const ends = (await add(G.top.ends, skyM, 'ends'))!;
  const tops: THREE.Mesh[] = [];
  for (const [b, m, n] of [[G.top.k.a, main, 'upper'], [G.top.k.d, main, 'louvres'], [G.top.k.g, glass, 'upper-glass'], [G.top.k.t, signM, 'upper-signs']] as const) {
    const o = (await add(b, m, n))!; o.frustumCulled = false; tops.push(o); if (m === signM) hide.push(o); await yieldFrame();
  } await add(G.shell.g, glass, 'glass'); const extras = [await add(G.shell.d, main, 'shell-detail'), await add(G.leaves, main, 'planting')];
  for (const m of extras) if (m) hide.push(m);
  await yieldFrame();
  const groups: { near: boolean; main: (THREE.Mesh | null)[] }[] = [];
  const cells: { x: number; z: number; near: boolean; d: THREE.Mesh; f: THREE.Mesh | null }[] = [];
  for (const c of G.chunks) {
    groups.push({ near: c.near, main: [await add(c.k.a, main, 'shops'), await add(c.k.g, glass, 'shop-glass')] }); await yieldFrame();
    for (const e of c.cells) {
      const d = await add(e.d, main, 'shop-detail'); if (!d) continue;
      hide.push(d); await yieldFrame();
      const f = await add(e.f, main, 'shop-far'); if (f) hide.push(f);
      cells.push({ x: e.x, z: e.z, near: c.near, d, f });
    }
  }
  const signs = await add(G.sign, signM, 'signs');
  if (signs) hide.push(signs);
  const mask = (await add(G.mask, skyM, 'infill'))!; mask.visible = false;
  const steps = new Steps(u); root.add(steps.mesh); hide.push(steps.mesh);

  type Pre = { name: string; init(): void; update(): void; preRender(): void };
  const pipe = ctx.services.get<{ pipeline?: { systems: Pre[] } }>('render' as string)?.pipeline;
  const refl = pipe && q.level > 0 ? new Reflections(ctx.renderer, root, u, lit, cheap, main, hide, mask, q.level > 1 ? 0.6 : 0.45) : null;
  const probeAt = new THREE.Vector3(0, 3.2, 57);
  const sunDir = new THREE.Vector3(), lastProbe = { v: -1 };
  let gain = 1;
  const lightUp = () => {
    const day = 1 - env.night, sky = env.skyColor, lum = sky.r * 0.3 + sky.g * 0.5 + sky.b * 0.2;
    // Keep daylight within a usable range for a fixed indoor exposure.
    const k = day * THREE.MathUtils.clamp(lum / 0.5, 0.35, 1.2);
    sunDir.copy(env.sunDir).transformDirection(u.uToLocal.value);
    // Steer the sun through the vault so its grid reaches the lower floor through the day.
    sunDir.set(0.5 + 0.06 * sunDir.x, 1, 0.25 * THREE.MathUtils.clamp(sunDir.z * 2 + 0.4, -1, 1)).normalize();
    u.uSunL.value.copy(sunDir);
    const sunI = THREE.MathUtils.clamp(env.lightIntensity / 4, 0, 1.1) * day * (1 - env.overcast * 0.85) * THREE.MathUtils.smoothstep(env.sunDir.y, 0.05, 0.3);
    const lc = env.lightColor;
    u.uSun.value.set(lc.r * 3.0 * sunI, lc.g * 3.0 * sunI, lc.b * 3.0 * sunI, sunI > 0.02 ? 1 : 0);
    const inv = 1 / Math.max(lum, 1e-3), mixc = (c: number) => 1 + (THREE.MathUtils.clamp(c * inv, 0.5, 1.6) - 1) * 0.4;
    u.uSky.value.set(mixc(sky.r) * 0.97, mixc(sky.g) * 1.01, mixc(sky.b)).multiplyScalar(1.5 * k);
    u.uSkyLow.value.set(1.0, 0.9, 0.78).multiplyScalar((0.5 + 0.6 * sunI) * k);
    u.uGain.value.set(1.05 + 0.6 * env.night, gain, 1.1 + 0.7 * env.night, env.night);
    return k + sunI;
  };
  const scene = () => {
    const p = ctx.camera.position, x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base;
    const inHall = x > L.XW - 1 && x < L.XE + 1 && z > L.frontZ(x) - 1.5 && z < L.backZ(x) + 1.5 && y > -2 && y < 14;
    const dist = Math.min(...L.DOORS.map((d) => Math.hypot(d.x - x, d.z - z)));
    return { inHall, dist, x, y, z };
  };
  const cull = (s: ReturnType<typeof scene>) => {
    const close = s.inHall || s.dist < 14;
    for (const g of groups) for (const m of g.main) if (m) m.visible = close || g.near;
    const reach = q.level > 1 ? 30 : q.level ? 20 : 14;
    for (const c of cells) {
      const dist = Math.hypot(c.x - s.x, Math.max(0, Math.abs(c.z - s.z) - 6));
      c.d.visible = close && dist < reach;
      if (c.f) c.f.visible = !c.d.visible && (close ? dist < reach * 2.6 : c.near);
    }
    steps.mesh.visible = close;
    for (const m of tops) m.visible = close || s.dist < 40;
    for (const m of extras) if (m) m.visible = close;
    if (signs) signs.visible = close || s.dist < 30;
  };

  const look = indoorLook(base);
  lightUp();
  root.updateMatrixWorld(true);
  if (refl) {
    await yieldFrame();
    lastProbe.v = lightUp();
    refl.request(probeAt);
    for (let i = 0; i < 6; i++) { refl.stepProbe(1); await yieldFrame(); }
  }
  let cost = 0, seek = 0;
  const frame = () => {
    const t = performance.now();
    const s = scene();
    // Outside at night the camera exposes for the street; hold interior brightness back a little.
    const e = Math.max(1, env.baseExposure);
    gain = THREE.MathUtils.lerp(Math.min(1, Math.pow(6 / e, 0.5)), 1, THREE.MathUtils.clamp(env.indoor, 0, 1));
    const sig = lightUp();
    u.uClock.value = env.time;
    cull(s);
    look.update(env.night);
    u.uFold.value = s.inHall ? 1 : 0; ends.visible = s.inHall;
    if (steps.mesh.visible) steps.update(env.time);
    if (refl) {
      if (!refl.busy && Math.abs(sig - lastProbe.v) > 0.25) { lastProbe.v = sig; refl.request(probeAt); if (env.capture) refl.stepProbe(6); }
      if (refl.busy) refl.stepProbe(1);
      if (!refl.people && (seek++ & 63) === 0) refl.people = ctx.cityRoot.getObjectByName('crowd-people') ?? null;
      if (s.inHall || s.dist < 6) refl.planar(ctx.camera, s.y > L.F1 + 0.5 ? L.F1 : L.F0, base);
      else u.uRefl.value.y = 0;
    }
    cost += (performance.now() - t - cost) * 0.05;
  };

  // Reflections are drawn just before the main pass, once the camera for this frame is final.
  const pre: Pre = { name: 'the-shoppes', init() {}, update() {}, preRender: frame };
  pipe?.systems.push(pre);
  frame();
  let tris = 0; for (const g of geos) tris += g.index!.count / 3;
  const buildMs = performance.now() - t0;
  root.userData.stats = () => ({ tris, meshes: root.children.length, buildMs, worstSlice: worst, cpuMs: cost });

  const transit = () => ctx.services.get<TransitLike>('transit' as string);
  const ground = (x: number, z: number) => ctx.world.groundHeight(x, z);
  return {
    object: root,
    spaces: [makeSpace(G.col, base, ground)],
    crowds: crowds(base, G.seats),
    interactions: (ex) => {
      const out: Interaction[] = [{
        id: 'the-shoppes:mrt', pos: world(MRT.x + 0.8, L.F0, MRT.z, base), radius: 2.4, label: 'Go to Bayfront MRT',
        enabled: () => { const t = transit(); return !!t?.visit && !!t.stations?.().some((s) => s.id === 'bayfront'); },
        activate: () => { const t = transit(); if (t?.visit) t.visit('bayfront').catch(() => ex.notify('Bayfront MRT is unavailable', 3)); },
      }];
      return out;
    },
    contains: (p) => p.y > base - 1.5 && p.y < base + 13.5 && L.insidePlan(lx(p.x, p.z), lz(p.x, p.z)),
    update: (f) => { if (!pipe) frame(); },
    dispose() {
      const i = pipe?.systems.indexOf(pre) ?? -1; if (i >= 0) pipe!.systems.splice(i, 1);
      look.release(); refl?.dispose(); steps.dispose(); u.tSpill.value.dispose();
      for (const g of geos) g.dispose();
      for (const m of [main, cheap, signM, glass, skyM]) m.dispose();
      noise.dispose(); plan.dispose(); deck?.dispose(); atlas?.dispose();
      root.clear();
    },
  };
}
