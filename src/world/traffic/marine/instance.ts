import * as THREE from 'three';
import type { FrameInfo, WorldContext } from '../../../core/world-types';
import { addWake, reflections, type WakeEmitter } from '../../../render/lighting/shared';
import type { BoatUserData } from '../api';
import type { LifeFrame, MarineHost, MarineInstance } from '../sim/shared';
import { BOARDING, boatGeometry, boatGlass, DECK_RING, HELM, seats } from './boat';
import { catamaranGeometry } from './catamaran';
import { Glows, lightLook, updateLook, Wakes } from './effects';
import { BOAT, CATAMARAN, CRUISE, FERRY, MarineFleet, TRI_BUDGET, type Boat } from './fleet';
import type { Helmsman } from './helmsman';
import { Batch, makeUniforms, marineMaterial } from './material';
import { newSample, poseAt } from './routes';
import { CRUISE_MODEL_LEN, HARBOUR_RANGES, HARBOUR_SLOT, harbourGeometry, SHIP_LAMPS, SHIP_MODEL_LEN, shipGeometry, shipSlot } from './vessels';

let shipGeo: THREE.BufferGeometry | null = null, planeGeo: THREE.BufferGeometry | null = null;

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
function place(x: number, y: number, z: number, yaw: number, pitch: number, roll: number, scale = 1, o = M) {
  return o.compose(P.set(x, y, z), Q.setFromEuler(E.set(pitch, yaw, roll, 'YXZ')), S.setScalar(scale));
}
const bob = (t: number, seed: number, v: number, k: number) => {
  const a = seed * 40;
  bobOut.y = 0.07 * Math.sin(t * 1.3 + a) + 0.03 * Math.sin(t * 2.3 + a * 2);
  bobOut.pitch = 0.014 * Math.sin(t * 1.05 + a) + 0.003 * v;
  bobOut.roll = 0.032 * Math.sin(t * 1.2 + a * 3) + THREE.MathUtils.clamp(-k * v * 0.25, -0.04, 0.04);
  return bobOut;
};
const bobOut = { y: 0, pitch: 0, roll: 0 };

/** Reflections of the cabin and of the hull strip, which the same seeds select in the shader. */
function streaks(glows: Glows, x: number, y: number, z: number, fx: number, fz: number, seed: number, cat: boolean, k: number, st: number) {
  for (let i = -2; i <= 2; i++) { const v = st * (0.6 + 0.25 * ((i * 7 + 15) % 3)); glows.push(x + fx * i * 2.0, y + 0.08, z + fz * i * 2.0, 2.6, v, v * 0.7, v * 0.42, 2); }
  if (cat || (seed * 3.77) % 1 > 0.6) return;
  const g = (seed * 8.3) % 1 < 0.8, s = 0.018 * k;
  for (let i = -1; i <= 1; i++) glows.push(x + fx * (i * 3 - 1.5), y + 0.08, z + fz * (i * 3 - 1.5), 3, g ? s * 0.05 : s * 0.1, g ? s : s * 0.4, g ? s * 0.3 : s, 2);
}

export interface Marine extends MarineInstance { fleet: MarineFleet }

export async function createMarine(ctx: WorldContext, root: THREE.Group, host: MarineHost): Promise<Marine> {
  const fleet = new MarineFleet(host.waterY, host.seed, host.routes?.length ? new Set(host.routes.map((r) => r.id)) : undefined);
  const u = makeUniforms(), mat = marineMaterial(u), look = lightLook(ctx);
  const lods = [new Batch(boatGeometry(0), mat, 2, 'boats-near'), new Batch(boatGeometry(1), mat, 6, 'boats-mid'), new Batch(boatGeometry(2), mat, 64, 'boats-far')];
  const cats = [new Batch(catamaranGeometry(0), mat, 1, 'cats-near'), new Batch(catamaranGeometry(1), mat, 4, 'cats-mid'), new Batch(catamaranGeometry(2), mat, 32, 'cats-far')];
  lods[0].mesh.castShadow = cats[0].mesh.castShadow = true;
  lods[0].mesh.userData.shadowCascades = cats[0].mesh.userData.shadowCascades = 1;
  for (const l of [...lods, ...cats]) l.mesh.receiveShadow = true;
  const ships = new Batch((shipGeo ??= shipGeometry()), mat, 90, 'ships');
  const planes = new Batch((planeGeo ??= harbourGeometry()), mat, 12, 'harbour');
  const wakes = new Wakes(12, u), glows = new Glows(720, u);
  if (look.water) wakes.uniforms.uStrength.value = 0.7;
  const batches = [...lods, ...cats, ships, planes];
  for (const b of batches) { b.own = 1; root.add(b.mesh); }
  root.add(wakes.mesh, glows.mesh);
  for (const b of batches) b.push(place(0, -500, 0, 0, 0, 0), 0, 0, 1, 0, 0);
  for (const b of batches) b.flush();
  wakes.set(0, 0, -500, 0, 0, 0); wakes.count++; wakes.flush();
  glows.push(0, -500, 0, 0, 0, 0, 0); glows.flush(720);
  // Compile while all batches are visible.
  const w = ctx.services?.get<any>('perfPrewarm');
  // The shared warmer compiles for the pipeline's own target and does not hold up loading.
  if (w?.stats?.().enabled && !ctx.params?.manual && !ctx.sandbox) void w.prewarm(root, { timeoutMs: 4000 }).catch(() => {});
  else try { await ctx.renderer.compileAsync?.(root, ctx.camera, ctx.scene); } catch { /* compiled on first draw instead */ }
  for (const b of batches) b.flush();
  wakes.flush(); glows.flush(720);
  const emitters: WakeEmitter[] = [];
  if (look.water) for (let i = 0; i < 3; i++) { const w = addWake({ x: 0, y: host.waterY, z: 0 }, 3.5); w.enabled = false; emitters.push(w); }

  const frustum = new THREE.Frustum(), sphere = new THREE.Sphere(), VP = new THREE.Matrix4(), size = new THREE.Vector2();
  const cam = new THREE.Vector3(), smp = newSample();
  const vis: Boat[] = [], dist: number[] = [];
  const order: number[] = [];
  const byDist = (a: number, b: number) => dist[a] - dist[b];
  const emitOf = [-1, -1, -1], used = [false, false, false];
  const stats = { boats: 0, ships: 0, planes: 0, circuits: 0, draws: 0, triangles: 0, drawn: 0 };

  /** Lay a wake ribbon: rigid along the hull, then easing onto the path behind it. */
  const trail = (b: Boat, lead: number, stretch: number, wide: number, k: number, y: number) => {
    const fx = -Math.sin(b.h), fz = -Math.cos(b.h);
    for (let i = 0; i <= Wakes.SEG; i++) {
      const L = Wakes.along(i), a = lead - L * stretch, m = THREE.MathUtils.smoothstep(L, 13, 30);
      let x = b.x + fx * a, z = b.z + fz * a, h = b.h;
      if (m > 0) {
        poseAt(b.c, b.s + a, smp);
        x += (smp.x - x) * m; z += (smp.z - z) * m;
        const dh = smp.h - h; h += Math.atan2(Math.sin(dh), Math.cos(dh)) * m;
      }
      wakes.set(i, x, y + 0.06, z, h, k, wide);
    }
    wakes.count++;
  };

  return {
    fleet,
    setClearance(c) { fleet.setClearance(c); },
    update(f: FrameInfo, life: LifeFrame) {
      const t = life.time, y = host.waterY;
      fleet.step(t, life.clock, life.scale, life.racing, f.dt);
      updateLook(look, u, wakes, life.night, t);
      const handed = wakes.follow(ctx);
      const camera = ctx.camera;
      camera.updateMatrixWorld();
      cam.setFromMatrixPosition(camera.matrixWorld);
      frustum.setFromProjectionMatrix(VP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const ds = (ctx.quality?.distanceScale ?? 1) * (life.racing ? 0.8 : 1);
      const lamps = u.uLamps.value;
      const near = 70 * Math.min(1.2, ds), mid = 260 * ds;
      let h0 = 3, h1 = 0;
      let live = 0; vis.length = 0; dist.length = 0; order.length = 0;
      for (const b of fleet.boats) {
        if (b.on) live++;
        if (b.fade <= 0) continue;
        const d = Math.hypot(b.x - cam.x, y - cam.y, b.z - cam.z);
        if (d > 2200) continue;
        sphere.center.set(b.x, y + 1, b.z); sphere.radius = d < 150 ? 40 : 12;
        if (!frustum.intersectsSphere(sphere)) continue;
        order.push(vis.length); vis.push(b); dist.push(d);
      }
      order.sort(byDist);
      const maxNear = life.racing ? 1 : 2, maxMid = life.racing ? 4 : 6, maxCat = life.racing ? 2 : 4;
      const mirrored = look.water && !!reflections.planar;
      used[0] = used[1] = used[2] = false;
      // Reserve room for ships, planes and effects, and for the far hull of every boat in view.
      let spare = TRI_BUDGET * (life.racing ? 0.8 : 1) - 2500 - ships.mesh.count * ships.tris - planes.mesh.count * planes.tris - order.length * lods[2].tris;
      for (let q = 0; q < order.length; q++) {
        const b = vis[order[q]], d = dist[order[q]], cat = b.livery === CATAMARAN, set = cat ? cats : lods;
        if (b.livery === FERRY) {
          if (planes.full) continue;
          const o = bob(t, b.seed, 3, b.k), sl = HARBOUR_SLOT.ferry; h0 = 1; h1 = 2;
          planes.push(place(b.x, y + o.y, b.z, b.h, o.pitch * 0.6, o.roll * 0.6), b.seed, 0, b.fade, 1, sl + 0.1, 0, sl - 0.1);
          if (d < 500 && !wakes.full) {
            trail(b, 13, 1.8, 1.75, 2 + Math.min(1, b.v / 6) * b.fade, y);
          }
          if (lamps > 0.02) glows.push(b.x, y + 0.1, b.z, 6, 0.2 * lamps, 0.12 * lamps, 0.05 * lamps, 1);
          continue;
        }
        const L = d < near && set[0].n < (cat ? 1 : maxNear) && spare > set[0].tris ? set[0] : d < mid && set[1].n < (cat ? maxCat : maxMid) && spare > set[1].tris ? set[1] : set[2];
        if (L.full) continue;
        if (L !== set[2]) spare -= L.tris;
        const o = bob(t, b.seed, b.v, b.k);
        const hour = life.clock / 3600, occ = life.racing ? 0.75 + 0.25 * ((b.seed * 5.3) % 1) : 0.6 + 0.4 * ((b.seed * 5.3) % 1) * (hour > 16 && hour < 21 ? 1.1 : 0.8);
        L.push(place(b.x, y + o.y, b.z, b.h, o.pitch, o.roll), b.seed, b.livery, b.fade, 1, occ, L === set[0] ? 1 : 0);
        const strength = Math.min(1, b.v / 3.5) * b.fade;
        if (d < 300 * ds && !wakes.full && b.fade > 0.5) trail(b, 7.3, 1, 1, strength, y);
        if (emitters.length && !handed && d < 110) {
          // Keep each emitter on the same boat so trails don't jump.
          let e = emitOf.indexOf(b.id);
          if (e < 0) e = emitOf.indexOf(-1);
          if (e >= 0 && e < emitters.length) {
            const w = emitters[e]; emitOf[e] = b.id; used[e] = true;
            w.enabled = true; w.position.x = b.x + Math.sin(b.h) * 6; w.position.z = b.z + Math.cos(b.h) * 6; w.strength = 0.5 * strength;
          }
        }
        if (lamps > 0.02) {
          const k = lamps * b.fade, fx = -Math.sin(b.h), fz = -Math.cos(b.h);
          // One faint, wide halo far away keeps sub-pixel hulls from vanishing.
          const far = THREE.MathUtils.smoothstep(d, 350, 700) * k;
          if (far > 0.01) glows.push(b.x, y + 1.6, b.z, 3, 0.25 * far, 0.13 * far, 0.05 * far);
          streaks(glows, b.x, y, b.z, fx, fz, b.seed, cat, k, (mirrored ? 0.04 + 0.2 * THREE.MathUtils.smoothstep(d, 30, 150) : 0.12) * k);
        }
      }
      for (let e = 0; e < emitters.length; e++) if (!used[e]) { emitters[e].enabled = false; emitOf[e] = -1; }

      let ns = 0;
      for (const s of fleet.ships) {
        if (!s.on) continue;
        if (s.kind === CRUISE) {
          sphere.center.set(s.x, y + 25, s.z); sphere.radius = s.length * 0.6;
          if (!planes.full && frustum.intersectsSphere(sphere)) { h0 = Math.min(h0, 2); h1 = 3; const sl = HARBOUR_SLOT.cruise; planes.push(place(s.x, y, s.z, s.h, 0, 0, s.length / CRUISE_MODEL_LEN), s.seed, 0, 1, 1, sl + 0.1, 0, sl - 0.1); ns++; }
          continue;
        }
        if (ships.full) continue;
        sphere.center.set(s.x, y + 15, s.z); sphere.radius = s.length * 0.6;
        if (!frustum.intersectsSphere(sphere)) continue;
        const sc = s.length / SHIP_MODEL_LEN, slot = shipSlot(s.kind);
        ships.push(place(s.x, y, s.z, s.h, 0, 0, sc), s.seed, s.kind, 1, 1, slot + 0.1, 0, slot - 0.1);
        ns++;
        if (lamps > 0.02) {
          const fx = -Math.sin(s.h), fz = -Math.cos(s.h), k = lamps * 0.8;
          for (let i = 0; i < SHIP_LAMPS.length; i++) {
            const l = SHIP_LAMPS[i], a = -l[2] * sc;
            glows.push(s.x + fx * a, y + l[1] * sc, s.z + fz * a, 2.2, 1.3 * k, 0.98 * k, 0.62 * k);
          }
          if (!mirrored) glows.push(s.x, y + 0.3, s.z, 30, 0.12 * k, 0.09 * k, 0.06 * k, 1);
        }
      }
      let np = 0;
      for (const p of fleet.planes) {
        if (!p.on) continue;
        sphere.center.set(p.x, p.y, p.z); sphere.radius = 60;
        if (!frustum.intersectsSphere(sphere)) continue;
        // Slightly enlarged so the silhouette reads at range.
        if (!planes.full) { h0 = 0; h1 = Math.max(h1, 1); }
        if (!planes.full) planes.push(place(p.x, p.y, p.z, p.h, p.pitch, 0, 1.25), p.seed, 0, 1, 1, HARBOUR_SLOT.plane + 0.1, 0, HARBOUR_SLOT.plane - 0.1);
        np++;
        if (lamps > 0.02) {
          const blink = (t * 0.8 + p.seed) % 1, fx = -Math.sin(p.h), fz = -Math.cos(p.h);
          glows.push(p.x + fx * 10, p.y - 2, p.z + fz * 10, 5, 1.5 * lamps, 1.35 * lamps, 1.1 * lamps);
          if (blink < 0.12) glows.push(p.x, p.y + 4, p.z, 9, 3, 3, 3);
          else if (blink > 0.5 && blink < 0.7) glows.push(p.x, p.y - 5, p.z, 7, 3, 0.2, 0.1);
        }
      }
      // Draw only the span of harbour models in view.
      if (planes.n) { const a = HARBOUR_RANGES[h0], n = HARBOUR_RANGES[h1] - a; planes.mesh.geometry.setDrawRange(a, n); planes.tris = n / 3; }
      let draws = 0, tris = 0;
      stats.drawn = 0; for (let i = 0; i < 6; i++) stats.drawn += batches[i].n;
      for (const b of batches) { if (b.n) { draws++; tris += b.n * b.tris; } b.flush(); }
      const ng = glows.n;
      wakes.flush(); glows.flush(ctx.renderer.getDrawingBufferSize(size).y);
      stats.boats = live; stats.ships = ns; stats.planes = np; stats.circuits = fleet.circuits.length;
      stats.draws = draws + (wakes.tris ? 1 : 0) + (ng ? 1 : 0); stats.triangles = tris + wakes.tris + ng * 2;
    },
    near: (x, z, r) => fleet.near(x, z, r),
    stats: () => ({ ...stats }),
    dispose() {
      for (const w of emitters) w.release();
      for (const b of batches) b.dispose();
      wakes.dispose(); glows.dispose(); mat.dispose();
    },
  };
}

export type CrewLoader = (ctx: WorldContext, parent: THREE.Object3D, x: number, y: number, z: number) => Promise<Helmsman | null>;

export async function createBoat(ctx: WorldContext, detail: 'hero' | 'low', passengers = false, cat = false, crew?: CrewLoader): Promise<THREE.Object3D> {
  const u = makeUniforms(), mat = marineMaterial(u), look = lightLook(ctx);
  const group = new THREE.Group(); group.name = 'bumboat';
  const batch = new Batch(cat ? catamaranGeometry(0) : detail === 'low' ? boatGeometry(1, passengers) : boatGeometry(0, passengers, !passengers), mat, 1, 'bumboat-hull');
  const hero = !cat && !passengers && detail === 'hero';
  batch.own = 1; batch.push(M.identity(), 0.3, 0, 1, 1, passengers || hero ? 1 : 0, 1); batch.flush();
  batch.mesh.castShadow = batch.mesh.receiveShadow = true;
  batch.mesh.computeBoundingSphere(); batch.mesh.frustumCulled = true; batch.mesh.userData.reflection = true;
  let glass: THREE.MeshStandardMaterial | null = null;
  let man: Helmsman | null = null;
  if (hero) {
    glass = new THREE.MeshStandardMaterial({ color: 0x6a7c84, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    glass.name = 'marine-glass';
    const g = new THREE.Mesh(boatGlass(), glass); g.name = 'bumboat-glass'; g.userData.noReflection = true;
    batch.mesh.add(g);
  }
  const wakes = new Wakes(1, u); wakes.uniforms.uStrength.value = 0.5;
  const glows = new Glows(8, u);
  group.add(batch.mesh, wakes.mesh, glows.mesh);
  wakes.mesh.matrixAutoUpdate = false;
  let gone = false, emitter: WakeEmitter | null = null;
  const at = new THREE.Vector3(), f = new THREE.Vector3();
  const data: BoatUserData = {
    seats: seats(), deckY: BOAT.deckY, length: BOAT.length, width: BOAT.width, height: BOAT.height, draught: BOAT.draught,
    boarding: { ...BOARDING }, deck: DECK_RING,
    update(t, speed) {
      if (gone) return;
      updateLook(look, u, wakes, ctx.env.night, t);
      const handed = wakes.follow(ctx);
      if (man) man.update(t, u.uLamps.value, ctx.camera.position.distanceTo(at.setFromMatrixPosition(group.matrixWorld)));
      const o = bob(t, 0.3, speed, 0);
      batch.mesh.position.y = o.y; batch.mesh.rotation.set(o.pitch, 0, o.roll);
      const k = Math.min(1, Math.abs(speed) / 3);
      group.updateWorldMatrix(true, false);
      at.setFromMatrixPosition(group.matrixWorld); f.set(0, 0, -1).transformDirection(group.matrixWorld);
      const h = Math.atan2(-f.x, -f.z);
      for (let i = 0; i <= Wakes.SEG; i++) { const d = 7.5 - Wakes.along(i); wakes.set(i, at.x + f.x * d, at.y + 0.06, at.z + f.z * d, h, k); }
      wakes.count++;
      wakes.mesh.matrix.copy(group.matrixWorld).invert();
      wakes.mesh.matrixWorldNeedsUpdate = true;
      wakes.flush();
      const lit = u.uLamps.value;
      if (lit > 0.02) streaks(glows, at.x, at.y, at.z, f.x, f.z, 0.3, cat, lit, 0.04 * lit);
      glows.flush(720);
      // Ridden boats are absent from near(), so this emitter is how the water system finds them.
      if (look.water || handed) {
        emitter ??= addWake(at, 3.5); emitter.position.x = at.x; emitter.position.y = at.y; emitter.position.z = at.z;
        emitter.width = handed ? BOAT.width : 3.5; emitter.strength = (handed ? 1 : 0.5) * k;
      }
    },
    dispose() {
      if (gone) return; gone = true;
      emitter?.release(); man?.dispose(); batch.dispose(); wakes.dispose(); glows.dispose(); mat.dispose(); glass?.dispose();
    },
  };
  group.userData = data;
  data.update!(0, 0);
  if (hero && crew) {
    // The stand-in figure holds the seat until the character arrives.
    const p = crew(ctx, batch.mesh, HELM[0], BOAT.deckY, HELM[1]).then((m) => {
      if (!m) return;
      if (gone) { m.dispose(); return; }
      man = m; batch.b.setW(0, 0); batch.b.needsUpdate = true; m.update(0, u.uLamps.value, 0);
    }).catch(() => {});
    if (ctx.params?.manual || ctx.sandbox) await p; else void ctx.track?.(p);
  }
  return group;
}
