import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import type { Interaction } from '../../../../explore/api';
import { prewarm } from '../../../../perf/precompile';
import { env } from '../../../../render/lighting/shared';
import { textureSet } from '../../../../render/materials/textures';
import type { CrowdsService } from '../../../crowds/api';
import { yieldFrame } from '../../kit/atlas';
import type { VenueInstance } from '../../types';
import { altar } from './altar';
import { CROWD_PREFIX, crowds, occupancy, spots } from './crowd';
import { B } from './ctx';
import { ARRIVAL, DOORS, heading, HEADING, LIVE, lx, lz, OX, OZ, VENUE_ID, world } from './frame';
import { furnish } from './furnish';
import { instanced, type G } from './geo';
import { shell } from './hall';
import * as L from './layout';
import { hallMaterial, makeUniforms, noiseSteps, planTexture, SCANS } from './material';
import { paintAtlas } from './paint';
import { Reflections } from './reflect';
import { proxyIndex, sculptReady } from './sculpt';
import { makeSpace, streetSpot, type Bodies } from './walk';
import { walls } from './walls';

/** Generates all geometry and collision. Needs `sculptReady()`; safe without a DOM. */
export function* generate(detail: number) {
  const b = new B(detail);
  yield* shell(b); yield* walls(b); yield* furnish(b); yield* altar(b);
  return b;
}

/** Soft dark discs under people. */
function blobShadows(max: number) {
  const N = 32, px = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const r = Math.hypot(i - 15.5, j - 15.5) / 15.5;
    px[(j * N + i) * 4 + 3] = 255 * Math.max(0, 1 - r) ** 1.5;
  }
  const map = new THREE.DataTexture(px, N, N); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.75, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), mat, max);
  mesh.name = 'shadows'; mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 1;
  return { mesh, dispose() { mesh.geometry.dispose(); mesh.dispose(); mat.dispose(); map.dispose(); } };
}

export async function build(ctx: WorldContext, base: number, signal: AbortSignal): Promise<VenueInstance> {
  const t0 = performance.now(), q = ctx.quality;
  let slice = performance.now(), worst = 0;
  const pause = async () => { await yieldFrame(); if (signal.aborted) throw new Error('aborted'); slice = performance.now(); };
  async function drive<T>(g: Generator<void, T>): Promise<T> {
    for (;;) {
      const t = performance.now(), r = g.next(), now = performance.now();
      worst = Math.max(worst, now - t);
      if (r.done) return r.value;
      if (now - slice > 4) await pause();
    }
  }
  const scans = Object.values(SCANS).map((n) => textureSet(n).ready);
  await sculptReady();
  const b = await drive(generate(q.level > 1 ? 1.5 : q.level ? 1 : 0.5));
  const noise = await drive(noiseSteps());
  const atlas = await drive(paintAtlas(q.anisotropy, q.level ? 1 : 0.5));
  await Promise.race([Promise.all(scans), new Promise((r) => setTimeout(r, 1500))]);
  if (signal.aborted) { noise.dispose(); atlas.dispose(); throw new Error('aborted'); }
  const plan = await drive(planTexture(b.occ));

  const root = new THREE.Group();
  root.name = 'interior:' + VENUE_ID;
  root.position.set(OX, base, OZ); root.rotation.y = HEADING; root.updateMatrixWorld(true);
  root.userData.perfLayer = 'interiors'; root.userData.reflection = false; root.userData.bake = { exclude: true };

  const u = makeUniforms(noise, plan, atlas);
  u.uToLocal.value.copy(root.matrixWorld).invert();
  const main = hallMaterial(u, 'main'), cheap = hallMaterial(u, 'cheap'), cut = hallMaterial(u, 'cut');
  const lit: THREE.Mesh[] = [], near: THREE.Object3D[] = [], all: THREE.Mesh[] = [];
  let tris = 0;
  const add = (g: G, m: THREE.Material, name: string) => {
    const mesh = new THREE.Mesh(g.geo(), m); mesh.name = name; mesh.matrixAutoUpdate = false;
    tris += g.ni / 3; root.add(mesh); all.push(mesh); if (m === main) lit.push(mesh);
    return mesh;
  };
  add(b.a, main, 'shell'); await yieldFrame();
  near.push(add(b.d, main, 'detail')); await yieldFrame();
  const fig = add(b.fig, main, 'figures'); near.push(fig, add(b.c, cut, 'ornament'));
  await yieldFrame();
  const pg = new THREE.BufferGeometry();
  for (const k in fig.geometry.attributes) pg.setAttribute(k, fig.geometry.attributes[k]);
  pg.setIndex(new THREE.BufferAttribute(proxyIndex(b.fig, 6000), 1));
  pg.boundingSphere = fig.geometry.boundingSphere; pg.boundingBox = fig.geometry.boundingBox;
  const proxy = new THREE.Mesh(pg, main); proxy.name = 'figures-far'; proxy.matrixAutoUpdate = false; proxy.visible = false;
  root.add(proxy); all.push(proxy); lit.push(proxy);
  await yieldFrame();
  for (const i of b.inst) {
    if (!i.at.length) continue;
    const m = instanced(i.g.geo(), main, i.at, i.name);
    tris += (i.g.ni / 3) * i.at.length; root.add(m); all.push(m); lit.push(m);
    if (!i.far) near.push(m);
  }
  await prewarm(root, { timeoutMs: 1500, shadows: false });
  root.updateMatrixWorld(true);

  type Pre = { name: string; init(): void; update(): void; preRender(): void };
  const pipe = ctx.services.get<{ pipeline?: { systems: Pre[] } }>('render' as string)?.pipeline;
  const refl = pipe && q.level > 0 ? new Reflections(ctx.renderer, root, u, lit, cheap, main, near.filter((m) => /cushions|statue|brackets|dentils|books|frieze|piles|bags|orchids|tablets/.test(m.name)), q.level > 1 ? 0.6 : 0.45, new THREE.Vector3(0, 3, -6)) : null;
  if (refl) {
    refl.swap.push([fig, proxy]);
    for (const m of lit) m.material = cheap;
    await prewarm(root, { timeoutMs: 1000, shadows: false });
    for (const m of lit) m.material = main;
    for (let i = 0; i < 6; i++) { refl.stepProbe(); await yieldFrame(); }
  }
  const MAXP = 96, blobs = blobShadows(MAXP), bodies: Bodies = { xz: new Float32Array(MAXP * 2), n: 0 }, bm = new THREE.Matrix4();
  root.add(blobs.mesh); near.push(blobs.mesh);
  const centre = world(0, 0, -2, base), fixed = spots().filter((s) => s.pinned);
  let poll = 0;
  const people = () => {
    const cr = ctx.services.get<CrowdsService>('crowds');
    let n = 0, k = 0;
    const put = (x: number, y: number, z: number, still: boolean) => {
      if (k >= MAXP) return;
      if (still) { bodies.xz[n * 2] = x; bodies.xz[n * 2 + 1] = z; n++; }
      blobs.mesh.setMatrixAt(k++, bm.makeTranslation(x, y + 0.01, z));
    };
    if (cr?.near) { for (const p of cr.near(centre.x, centre.y, centre.z, 30, MAXP)) if (p.group?.startsWith(CROWD_PREFIX)) put(lx(p.pos.x, p.pos.z), p.pos.y - base, lz(p.pos.x, p.pos.z), p.group === CROWD_PREFIX + 'prayer'); }
    else if (cr && occupancy(ctx.env.timeOfDay) > 0) for (const s of fixed) put(s.x, s.y, s.z, true);
    bodies.n = n; blobs.mesh.count = k; blobs.mesh.instanceMatrix.needsUpdate = true;
  };

  let cost = 0, hid = false;
  // Without the landmark the hall is sealed inside a procedural building, whose walls would cut through it.
  const enclose = (on: boolean) => {
    if (on === hid) return;
    if (on && !ctx.surfaceVisible) return;
    hid = on; ctx.setSurfaceVisible(!on);
  };
  const frame = () => {
    const t = performance.now(), p = ctx.camera.position, x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base;
    const inHall = Math.abs(x) < 10 && z > L.rearEnd - 0.5 && z < L.frontEnd + 0.5 && y > -1 && y < 9;
    let dist = Infinity;
    if (LIVE) for (const d of DOORS) dist = Math.min(dist, Math.hypot(d.x - x, d.z - z));
    if (!LIVE) enclose(inHall);
    root.visible = inHall || dist < 70;
    if (!root.visible) return;
    const close = inHall || dist < 4;
    for (const m of near) m.visible = close;
    proxy.visible = !close;
    // Seen from the street at night the eye is adapted to the dark; hold the hall back a little.
    const e = Math.max(1, env.baseExposure);
    u.uGain.value.x = THREE.MathUtils.lerp(Math.min(1, Math.pow(4 / e, 0.6)), 1, THREE.MathUtils.clamp(env.indoor, 0, 1));
    u.uGain.value.z = 1 - env.night;
    if (refl) { if (inHall || dist < 5) refl.planar(ctx.camera, base); else u.uRefl.value.x = 0; }
    cost += (performance.now() - t - cost) * 0.05;
  };
  const pre: Pre = { name: VENUE_ID, init() {}, update() {}, preRender: frame };
  pipe?.systems.push(pre);
  frame();
  const buildMs = performance.now() - t0;
  root.userData.stats = () => ({ tris, meshes: all.length, buildMs, worstSlice: worst, cpuMs: cost });

  const ground = (x: number, z: number) => ctx.world.groundHeight(x, z);
  return {
    object: root,
    spaces: [makeSpace(b.grid, base, ground, bodies)],
    crowds: crowds(base),
    interactions: (ex) => {
      if (LIVE) return [];
      const inV = () => L.inside(lx(ex.player().pos.x, ex.player().pos.z), lz(ex.player().pos.x, ex.player().pos.z));
      const pair = (front: boolean): Interaction[] => {
        const id = front ? 'front' : 'rear', out = streetSpot(front, base, ground);
        const into = front ? { pos: world(ARRIVAL.x, 0, ARRIVAL.z, base), heading: HEADING } : { pos: world(3, 0, -18.5, base), heading: heading(1, 0) };
        return [
          { id: `${VENUE_ID}:enter-${id}`, pos: out.pos, radius: 5, label: 'Enter the Hundred Dragons Hall', enabled: () => !inV(), activate: () => void ex.walk(into, { fade: true }) },
          { id: `${VENUE_ID}:leave-${id}`, pos: world(0, 0, front ? L.ZF - 0.6 : L.ZB + 0.5, base), radius: front ? 2.6 : 1.8, label: 'Leave the temple', enabled: inV, activate: () => void ex.walk(streetSpot(front, base, ground, 1), { fade: true }) },
        ];
      };
      return [...pair(true), ...pair(false)];
    },
    contains: (p) => p.y > base - 1.5 && p.y < base + 9 && L.inside(lx(p.x, p.z), lz(p.x, p.z)),
    update: (f) => { if ((poll -= f.dt) <= 0) { poll = 0.25; people(); } if (!pipe) frame(); },
    dispose() {
      enclose(false);
      const i = pipe?.systems.indexOf(pre) ?? -1; if (i >= 0) pipe!.systems.splice(i, 1);
      refl?.dispose(); blobs.dispose();
      for (const m of all) { m.geometry.dispose(); if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); }
      for (const m of [main, cheap, cut]) m.dispose();
      noise.dispose(); plan.dispose(); atlas.dispose();
      root.clear();
    },
  };
}
