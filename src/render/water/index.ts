import { Box3, Color, Frustum, Matrix4, Mesh, MeshStandardMaterial, Path, Shape, ShapeGeometry, Sphere, Vector2, Vector3 } from 'three';
import type { Material, Object3D } from 'three';
import type { WorldContext } from '../../core/world-types';
import { addWaterBody, attachBackend, env, reflections } from '../lighting/shared';
import type { QualityTier, Release, RenderContext, RenderSystem, WaterBackend, WaterBodyDesc } from '../lighting/shared';
import { loadCityWater, params } from './city';
import type { CityWater } from './city';
import { cutsFromMasks, packCuts } from './cuts';
import type { Cut } from './cuts';
import { surfaceFromTris, WaterField } from './field';
import { ForeignWakes, HullSet } from './hulls';
import type { FieldSurface } from './field';
import { discover, forgetSeen, initTextures, normKind, resetUniforms, resolveFlow, setMaterialTier, U, waterMaterial, waterMaterials } from './material';
import { PROFILES, TIERS } from './profiles';
import type { WaterKind } from './profiles';
import { PlanarReflection } from './reflection';
import { StreakFilter } from './streaks';
import { WaterVisibility } from './visibility';
import { WakeField } from './wakes';
import type { Hull } from './wakes';
import type { TrafficService } from '../../world/traffic/api';

export { PROFILES as WATER_PROFILES, waterKindFromGeo } from './profiles';
export type { WaterKind, WaterProfile } from './profiles';

interface Saved { mesh: Mesh; material: Material | Material[]; receive: boolean; cast: boolean; order: number }
interface Body {
  root: Object3D; meshes: Mesh[]; level: number; fixedLevel: boolean; saved: Saved[]; material: Material;
  box: Box3; surface: FieldSurface; area: number; stamp: Matrix4;
  /** One huge plane under the whole city: shorelines and kinds come from map data. */
  sheet: boolean;
  kind: WaterKind; flow: [number, number];
}

export interface WaterStats { bodies: number; reflectionActive: boolean; reflectionLevel: number | null; reflectionSize: [number, number]; reflectionDraws: number; skippedObjects: number; wakesDrawn: number; mapped: boolean; occluded: boolean; cuts: number }
export interface WaterSystem extends RenderSystem {
  readonly backend: WaterBackend;
  readonly stats: WaterStats;
  /** Bypass the planar reflection (debug and profiling). */
  reflectionsEnabled: boolean;
  /** Minimum frames between reflection updates, set by adaptive quality. 0 follows the tier. */
  reflectionInterval?: number;
  /**
   * Asked each live frame while the city plane is the mirrored level. True skips drawing the reflection;
   * the shared `reflections.planar` stays published and the reflection returns at full strength.
   */
  reflectionRest?: ((level: number) => boolean) | null;
  /** Off-scene passes compiled during loading by src/perf/precompile. */
  readonly prewarmPasses?: WakeField['prewarmPass'][];
}

// Metres per tile (dominant wavelength is about 1/10 of it), angle off the wind, weight, drift m/s.
const LAYERS: Record<number, [number, number, number, number][]> = {
  2: [[19, 0.25, 0.75, 1.4], [4.3, -0.7, 0.7, 0.7]],
  3: [[31, 0.2, 0.7, 1.8], [9.7, -0.9, 0.68, 1.0], [3.1, 1.3, 0.45, 0.55]],
  4: [[47, 0.5, 0.5, 2.2], [15.3, -0.6, 0.68, 1.3], [5.3, 1.1, 0.6, 0.75], [2.1, -1.5, 0.36, 0.45]],
};

const _v = new Vector3();
const levelKey = (l: number) => Math.round(l * 10);

function worldTris(meshes: Mesh[]): { tris: Float32Array; box: Box3; area: number } {
  const out: number[] = [];
  const box = new Box3();
  const t = [0, 0, 0, 0, 0, 0];
  let area = 0;
  for (const m of meshes) {
    const pos = m.geometry?.attributes.position;
    if (!pos) continue;
    const idx = m.geometry.index;
    const count = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < count; i += 3) {
      for (let k = 0; k < 3; k++) {
        _v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(m.matrixWorld);
        box.expandByPoint(_v);
        t[k * 2] = _v.x; t[k * 2 + 1] = _v.z;
      }
      const a = Math.abs((t[2]! - t[0]!) * (t[5]! - t[1]!) - (t[3]! - t[1]!) * (t[4]! - t[0]!)) / 2;
      if (a < 1e-6) continue;
      area += a;
      for (const v of t) out.push(v);
    }
  }
  return { tris: Float32Array.from(out), box, area };
}

function isShown(o: Object3D, scene: Object3D): boolean {
  let p: Object3D = o;
  for (;;) {
    if (!p.visible) return false;
    if (!p.parent) return p === scene;
    p = p.parent;
  }
}

const restore = (b: Body) => {
  for (const s of b.saved) {
    if (s.mesh.material === b.material) s.mesh.material = s.material;
    s.mesh.receiveShadow = s.receive; s.mesh.castShadow = s.cast; s.mesh.renderOrder = s.order;
  }
};

export function createWaterSystem(): WaterSystem {
  let tier: QualityTier = TIERS[env.quality] ? env.quality : 'medium';
  const bodies = new Set<Body>();
  const waterObjs = new Set<Object3D>();
  const field = new WaterField();
  let fieldKey = NaN, fieldDirty = true, fieldAge = 0;
  let city: CityWater | null = null, cityAsked = false, game: WorldContext | undefined;
  const refl = new PlanarReflection();
  let offUnload: (() => void) | undefined;
  const streaks = new StreakFilter();
  const wakes = new WakeField();
  const foreign = new ForeignWakes(), hulls = new HullSet(), hullList: Hull[] = [];
  const vis = new WaterVisibility();
  let cuts: Cut[] = [], cutVersion = -1, cutCity: CityWater | null = null, cutX = Infinity, cutZ = Infinity;
  let dtAcc = 0, reflFade = 1, blend = false;
  let atlasSeen: typeof streaks.target = null;
  const seenCam = new Vector3();
  const epoch = { clock: 0 };
  let frame = 0, lastRefl = -10, first = true, disposed = false, wakeLevel = 1;
  let windAngle = Math.atan2(env.wind[1], env.wind[0]);
  const scroll = [0, 0, 0, 0], off = new Array<number>(8).fill(0), gust = [0, 0];

  const stats: WaterStats = { bodies: 0, reflectionActive: false, reflectionLevel: null, reflectionSize: [0, 0], reflectionDraws: 0, skippedObjects: 0, wakesDrawn: 0, mapped: false, occluded: false, cuts: 0 };
  const frustum = new Frustum(), vp = new Matrix4(), camPos = new Vector3(), camDir = new Vector3(), size = new Vector2();
  const probe = new Box3(), ball = new Sphere();
  const score = new Map<number, number>();

  const measure = (b: Body) => {
    b.root.updateWorldMatrix(true, true);
    b.stamp.copy(b.root.matrixWorld);
    const g = worldTris(b.meshes);
    b.box = g.box; b.area = g.area;
    b.surface = surfaceFromTris(g.tris, b.surface);
    if (!b.fixedLevel && !g.box.isEmpty()) b.level = g.box.max.y;
    b.sheet = !!game && g.area > 1e8;
    if (b.sheet && b.saved.length) {
      const m = waterMaterial(b.kind, b.flow, undefined, true);
      if (m !== b.material) { for (const o of b.meshes) if (o.material === b.material) o.material = m; b.material = m; }
    }
    fieldDirty = true;
    if (b.sheet && !cityAsked) {
      cityAsked = true;
      const p = loadCityWater().then((c) => { if (!disposed && c) { city = c; stats.mapped = true; fieldDirty = true; } });
      game?.track?.(p);
    }
  };

  const add = (root: Object3D, meshes: Mesh[], kind: WaterKind, flow: [number, number], level: number | undefined, loose: boolean): Body => {
    const material = loose ? (meshes[0]!.material as Material) : waterMaterial(kind, flow);
    const saved: Saved[] = loose ? [] : meshes.map((mesh) => {
      const s = { mesh, material: mesh.material, receive: mesh.receiveShadow, cast: mesh.castShadow, order: mesh.renderOrder };
      mesh.material = material;
      mesh.castShadow = false;
      // After other opaques so early depth rejects hidden water.
      mesh.renderOrder = Math.max(mesh.renderOrder, 5);
      return s;
    });
    for (const m of meshes) { m.receiveShadow = TIERS[tier].shadows; waterObjs.add(m); vis.watch(m); }
    waterObjs.add(root);
    const b: Body = { root, meshes, level: level ?? 1, fixedLevel: level !== undefined, saved, material, box: new Box3(), area: 0, stamp: new Matrix4(), sheet: false, kind, flow, surface: surfaceFromTris(new Float32Array(0), params(kind, flow)) };
    measure(b);
    bodies.add(b);
    stats.bodies = bodies.size;
    return b;
  };

  const remove = (b: Body) => {
    if (!bodies.delete(b)) return;
    restore(b);
    for (const m of b.meshes) { waterObjs.delete(m); vis.unwatch(m); }
    waterObjs.delete(b.root);
    fieldDirty = true;
    stats.bodies = bodies.size;
  };

  const backend: WaterBackend = {
    addBody(d: WaterBodyDesc): Release {
      if (disposed) return () => {};
      const meshes: Mesh[] = [];
      d.mesh.traverse((o) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
      if (!meshes.length) return () => {};
      for (const o of bodies) if (o.root === d.mesh) remove(o);
      const kind = normKind(d.kind);
      const b = add(d.mesh, meshes, kind, resolveFlow(kind, d.flow), d.level, false);
      return () => remove(b);
    },
    addWake: (p, w) => wakes.add(p, w),
    splash(p, s) { const b = bodyAt(p.x, p.y, p.z, 6); if (b) wakeLevel = b.level; wakes.pulse(p, s, true); },
    ripple(p, s) { const b = bodyAt(p.x, p.y, p.z, 6); if (b) wakeLevel = b.level; wakes.pulse(p, s, false); },
  };

  function bodyAt(x: number, y: number, z: number, tol = 2.5): Body | null {
    let best: Body | null = null;
    for (const b of bodies) {
      if (x < b.box.min.x - 2 || x > b.box.max.x + 2 || z < b.box.min.z - 2 || z > b.box.max.z + 2) continue;
      const dy = Math.abs(y - b.level);
      if (dy <= tol && (!best || dy < Math.abs(y - best.level))) best = b;
    }
    return best;
  }

  const dropReflection = () => {
    U.uWReflInfo.value.x = 0;
    refl.valid = false;
    if (reflections.planar?.matrix === refl.matrix) reflections.planar = null;
  };

  const applyTier = (t: QualityTier) => {
    tier = TIERS[t] ? t : 'medium';
    const c = TIERS[tier];
    setMaterialTier(tier);
    wakes.configure(c.wakeRes, c.wakeSpan, c.maxWakes);
    U.uWWake.value = wakes.target?.texture ?? U.uWWaves.value;
    initTextures(tier === 'low' ? 1 : 4);
    for (const b of bodies) for (const m of b.meshes) m.receiveShadow = c.shadows;
    dropReflection();
    if (!c.reflectionScale) { refl.dispose(); streaks.release(); U.uWRefl.value = U.uWWaves.value; }
    else if (!streaks.target) streaks.ensure(64, 64); // lets the prewarmer compile the pass
  };

  /** Approximate screen importance of mapped water cells in view. */
  const cityScore = (c: CityWater): number => {
    const cv = c.coverage;
    if (camPos.x < cv.minX + 200 || camPos.x > cv.maxX - 200 || camPos.z < cv.minZ + 200 || camPos.z > cv.maxZ - 200) return 10;
    let s = 0;
    ball.radius = c.cell * 0.75;
    for (const p of c.cells) {
      ball.center.set(p.x, c.level, p.z);
      if (!frustum.intersectsSphere(ball)) continue;
      const d = Math.max(ball.center.distanceTo(camPos), 30);
      s += (c.cell * c.cell) / (d * d);
      if (s > 50) break;
    }
    return s;
  };

  const surfacesAt = (k: number): { list: FieldSurface[]; mapped: boolean } => {
    const list: FieldSurface[] = [];
    let mapped = false;
    for (const b of bodies) {
      if (levelKey(b.level) !== k || b.box.isEmpty()) continue;
      if (b.sheet && city && Math.abs(city.level - b.level) < 0.5) {
        if (!mapped) list.unshift(...city.surfaces);
        mapped = true;
      } else list.push({ ...b.surface });
    }
    return { list, mapped };
  };

  /** Keep the city plane out of ground openings such as station entrances. */
  const syncCuts = () => {
    const masks = game?.world?.masks;
    if (!masks) return;
    let sheet: Body | undefined;
    for (const b of bodies) if (b.sheet) { sheet = b; break; }
    if (!sheet) { U.uWLevels.value.w = 0; cutVersion = -1; return; }
    if (masks.version !== cutVersion || city !== cutCity) {
      cutVersion = masks.version; cutCity = city; cutX = Infinity;
      cuts = cutsFromMasks(masks.all(), sheet.level, city?.surfaces);
      stats.cuts = cuts.length;
    }
    if (Math.hypot(camPos.x - cutX, camPos.z - cutZ) > 20) {
      cutX = camPos.x; cutZ = camPos.z;
      U.uWLevels.value.w = packCuts(cuts, cutX, cutZ, U.uWCutA.value, U.uWCutB.value);
    }
  };

  let pendingKey = NaN;
  const sys: WaterSystem = {
    name: 'water',
    backend, stats, reflectionsEnabled: true, reflectionInterval: 0, prewarmPasses: [wakes.prewarmPass, streaks.prewarmPass],
    init(c) {
      game = (c as RenderContext & { game?: WorldContext }).game;
      offUnload?.();
      offUnload = game?.events?.on('race:unloaded', () => refl.forget());
      initTextures(4);
      vis.attach((c.renderer.getContext?.() as WebGL2RenderingContext | undefined) ?? null);
      resetUniforms();
      U.uWReflMat.value = refl.matrix;
      applyTier(env.quality);
      forgetSeen();
      discover.fn = (mesh, kind, level) => { if (!waterObjs.has(mesh)) add(mesh, [mesh], kind, [0, 0], level, true); };
      attachBackend.water(backend);
    },
    setQuality(t) { if (t !== tier) applyTier(t); },
    update(dt) {
      dtAcc += dt;
      if (env.quality !== tier) applyTier(env.quality);
      const wind = Math.hypot(env.wind[0], env.wind[1]);
      if (wind > 0.05) {
        const target = Math.atan2(env.wind[1], env.wind[0]);
        const da = Math.atan2(Math.sin(target - windAngle), Math.cos(target - windAngle));
        // Turning world-anchored layers sweeps them about the origin, so turn very slowly.
        const lim = first || env.capture ? Infinity : 0.004 * dt;
        windAngle += Math.max(-lim, Math.min(lim, da));
      }
      // Cox-Munk growth of rms slope with wind, damped for short urban fetch.
      const rms = 0.065 + 0.027 * Math.min(wind, 14);
      const speedK = 0.6 + Math.min(wind, 12) * 0.18;
      const snapT = first || env.capture;
      epoch.clock = snapT ? env.time : epoch.clock + dt;
      LAYERS[TIERS[tier].layers]!.forEach(([scale, ang, w, sp], i) => {
        const a = -(windAngle + ang), rate = (sp * speedK) / scale;
        U.uWLayer.value[i]!.set(Math.cos(a), Math.sin(a), 1 / scale, w);
        scroll[i] = (snapT ? env.time * rate : scroll[i]! + dt * rate) % 1;
        off[i * 2] = scroll[i]!;
        off[i * 2 + 1] = (i * 0.37) % 1;
      });
      U.uWScroll.value[0]!.fromArray(off, 0); U.uWScroll.value[1]!.fromArray(off, 4);
      gust[0] = snapT ? (env.time * env.wind[0] * 0.8) / 230 : gust[0]! + (dt * env.wind[0] * 0.8) / 230;
      gust[1] = snapT ? (env.time * env.wind[1] * 0.8) / 230 : gust[1]! + (dt * env.wind[1] * 0.8) / 230;
      U.uWGust.value.set(gust[0]!, gust[1]!, rms, epoch.clock % 7200);
      // The first updates can run before the host has filled in env.
      if (frame > 2) first = false;

      wakes.update(dt, (x, y, z) => {
        const b = bodyAt(x, y, z);
        if (b && Math.hypot(x - camPos.x, z - camPos.z) < wakes.span) wakeLevel = b.level;
        return !!b;
      });
    },
    preRender(c) {
      frame++;
      const cam = c.camera, T = TIERS[tier];
      cam.updateMatrixWorld();
      camPos.setFromMatrixPosition(cam.matrixWorld);
      cam.getWorldDirection(camDir);
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);

      if (frame % 45 === 0) for (const b of bodies) {
        if (!b.saved.length && (!b.root.parent || b.meshes[0]!.material !== b.material)) { remove(b); forgetSeen(); continue; }
        if (!b.stamp.equals(b.root.matrixWorld)) measure(b);
      }

      const bg = c.scene.background as Color | null;
      if (bg?.isColor && !c.scene.environment) { U.uWSkyA.value.set(bg.r, bg.g, bg.b, 0); U.uWSkyB.value.set(bg.r, bg.g, bg.b, 0); }
      else { U.uWSkyA.value.set(env.skyColor.r, env.skyColor.g, env.skyColor.b, 0); U.uWSkyB.value.set(env.horizonColor.r, env.horizonColor.g, env.horizonColor.b, 0); }

      score.clear();
      for (const b of bodies) {
        if (b.box.isEmpty() || camPos.y < b.level + 0.05) continue;
        probe.copy(b.box).expandByScalar(0.5);
        if (!frustum.intersectsBox(probe) || !isShown(b.root, c.scene) || !b.material.visible || !(b.meshes[0]!.layers.mask & cam.layers.mask)) continue;
        const d = Math.max(b.box.distanceToPoint(camPos), 15);
        const s = b.sheet && city ? cityScore(city) : Math.min(b.area, 4e5) / (d * d);
        if (s <= 0) continue;
        const k = levelKey(b.level);
        score.set(k, (score.get(k) ?? 0) + s);
      }
      let dom: number | null = null, best = 0;
      for (const [k, s] of score) {
        const sc = k === levelKey(refl.level) ? s * 1.3 : s;
        if (sc > best) { best = sc; dom = k; }
      }

      // Shared shore/kind field for the dominant level, rebuilt a slice per frame.
      fieldAge++;
      const now = env.capture || !field.built;
      if (dom !== null && (now || !field.busy)) {
        const changed = dom !== fieldKey && (fieldAge > 30 || now || Number.isNaN(fieldKey));
        const stale = dom === fieldKey && ((fieldDirty && (fieldAge > 30 || now)) || !field.covers(camPos.x, camPos.z));
        if (changed || stale) {
          const { list, mapped } = surfacesAt(dom);
          // Centre ahead of the camera where more of the view lies.
          const ahead = 120 / Math.max(Math.hypot(camDir.x, camDir.z), 0.5);
          field.start(list, camPos.x + camDir.x * ahead , camPos.z + camDir.z * ahead , mapped ? city!.coverage : undefined);
          fieldKey = dom; fieldDirty = false; fieldAge = 0; pendingKey = dom;
        }
      }
      if (field.busy) {
        field.step(now ? Infinity : 1.5);
        if (!field.busy && field.built) {
          U.uWField.value = field.texture;
          U.uWFieldRect.value.set(field.rect.x, field.rect.y, field.rect.z, field.hasFlow ? 2 : 1);
          U.uWLevels.value.x = pendingKey / 10;
        }
      }

      syncCuts();
      if (game?.cityRoot) foreign.damp(game.cityRoot, frame % 30 === 1 || (env.capture && frame % 5 === 0));
      const step = dtAcc; dtAcc = 0;
      if (dom !== null) {
        const ahead = (wakes.span * 0.3) / Math.max(Math.hypot(camDir.x, camDir.z), 0.3);
        wakes.render(c.renderer, camPos.x + camDir.x * ahead, camPos.z + camDir.z * ahead);
        U.uWWakeRect.value.copy(wakes.rect);
        if (!wakes.active) U.uWWakeRect.value.w = 0;
        hullList.length = 0;
        wakes.hulls(hullList);
        if (!wakes.active) wakeLevel = dom / 10;
        U.uWLevels.value.y = wakeLevel;
        U.uWLevels.value.z = hulls.update(env.capture ? 1 : step, camPos.x, camPos.z, wakeLevel, game?.services?.get<TrafficService>('traffic'), hullList, U.uWHullA.value, U.uWHullB.value);
      } else U.uWLevels.value.z = 0;

      // Stop mirroring once the GPU has seen no water for a while; resume with a short fade.
      vis.camera = cam;
      if (camPos.distanceTo(seenCam) > 25) vis.reset();
      seenCam.copy(camPos);
      vis.poll();
      const occluded = !env.capture && vis.misses > (stats.occluded ? 0 : 40);
      if (occluded) reflFade = 0;
      else if (stats.occluded) reflFade = 0.05;
      stats.occluded = occluded;
      reflFade = env.capture ? 1 : Math.min(1, reflFade + step * 3);

      const on = sys.reflectionsEnabled && T.reflectionScale > 0 && dom !== null && !occluded && env.indoor < 0.95 && best > 0.01;
      let rest = false;
      if (on && !env.capture && sys.reflectionRest && refl.target && reflections.planar?.matrix === refl.matrix && levelKey(refl.level) === dom) {
        for (const b of bodies) if (b.sheet && levelKey(b.level) === dom) { rest = sys.reflectionRest(dom! / 10); break; }
      }
      if (rest) {
        U.uWReflInfo.value.x = 0; refl.valid = false;
        stats.reflectionDraws = 0;
      } else if (on) {
        c.renderer.getDrawingBufferSize(size);
        const target = refl.ensureTarget(size.x * T.reflectionScale, size.y * T.reflectionScale, T.msaa);
        const every = Math.max(T.reflectionInterval, sys.reflectionInterval || 0), hist = every > 1;
        const atlas = streaks.ensure(target.width, target.height, hist);
        if (atlas !== atlasSeen) refl.valid = false;
        U.uWRefl.value = atlas.texture;
        stats.reflectionSize = [target.width, target.height];
        const level = dom! / 10;
        // In play, lookups are reprojected and crossfaded, so chase-camera motion keeps the steady cadence.
        const cut = env.capture
          ? camPos.distanceTo(refl.lastCam) > 1.5 || camDir.dot(refl.lastFwd) < 0.9995
          : camPos.distanceTo(refl.lastCam) > 5 || camDir.dot(refl.lastFwd) < 0.998;
        if (!refl.valid || refl.level !== level || cut || frame - lastRefl >= every) {
          const moved = camPos.distanceToSquared(refl.lastCam) > 1e-6 || camDir.dot(refl.lastFwd) < 0.999999;
          blend = hist && !env.capture && refl.valid && refl.level === level && !cut && moved;
          if (blend) U.uWPrevMat.value.copy(refl.matrix);
          const before = c.renderer.info.render.calls;
          refl.render(c.renderer, c.scene, cam, level, T.cullSize, waterObjs, waterMaterials, (o) => waterObjs.has(o), tier !== 'ultra');
          stats.reflectionDraws = Math.max(0, c.renderer.info.render.calls - before);
          const night = Math.min(1, Math.max(0, (env.night - 0.05) / 0.75));
          const projY = 0.5 * refl.camera.projectionMatrix.elements[5]!;
          atlasSeen = streaks.run(c.renderer, target.texture, Math.min(0.28, (0.055 + 0.185 * night) * projY), 0.8 * night, 0.4 / Math.max(env.baseExposure, 0.5), blend)!;
          U.uWRefl.value = atlasSeen.texture;
          lastRefl = frame;
        }
        if (reflections.planar?.texture !== target.texture) reflections.planar = { texture: target.texture, matrix: refl.matrix, level };
        reflections.planar!.level = level;
        const pe = refl.camera.projectionMatrix.elements;
        // Spread each half-rate update over the frames until the next one.
        U.uWHist.value.set(blend ? 1 - (frame - lastRefl + 1) / every : 0, hist ? 1 : 0, 0, 0);
        // The mirrored camera's image x axis points opposite the viewer's right.
        U.uWReflInfo.value.set(reflFade, -0.5 * pe[0]!, 0.5 * pe[5]!, level);
      } else {
        dropReflection();
        stats.reflectionDraws = 0;
      }
      stats.reflectionActive = on && !rest;
      stats.reflectionLevel = on && !rest ? refl.level : null;
      stats.skippedObjects = on && !rest ? refl.hiddenCount : 0;
      stats.wakesDrawn = wakes.drawn;
    },
    dispose() {
      disposed = true;
      offUnload?.(); offUnload = undefined;
      discover.fn = null;
      for (const b of [...bodies]) remove(b);
      dropReflection();
      resetUniforms();
      foreign.restore(); vis.dispose(); refl.dispose(); streaks.dispose(); wakes.dispose(); field.dispose();
    },
  };
  return sys;
}

/**
 * Shared water material for meshes that are not registered through `addWaterBody`
 * (engine materials `water`, `water-<kind>`). Meshes using it are picked up when first drawn.
 * Without `level` the mesh height is used.
 */
export function getWaterMaterial(kind: WaterKind = 'bay', level?: number): Material {
  if (!U.uWWaves.value) setMaterialTier(env.quality);
  return waterMaterial(normKind(kind), [0, 0], { level });
}

type Pt = readonly number[] | { x: number; y?: number; z?: number };
export type WaterOutline = Shape | readonly Pt[] | { footprint: readonly Pt[]; holes?: readonly (readonly Pt[])[] };
export type WaterMesh = Mesh & { release: Release };

const xz = (p: Pt): Vector2 => {
  const a = p as readonly number[];
  if (Array.isArray(p)) return new Vector2(a[0], a[1]);
  const o = p as { x: number; y?: number; z?: number };
  return new Vector2(o.x, o.z ?? o.y ?? 0);
};

/**
 * Build a flat water surface and register it. Outlines are in world x/z: a THREE.Shape whose
 * x, y map to x, z, a list of [x, z] points, or a geo item `{ footprint, holes }`.
 * Add the mesh to the scene; `release()` unregisters and frees it.
 */
export function createWaterMesh(kind: WaterKind, outline: WaterOutline, level = 1, flow?: [number, number]): WaterMesh {
  let contour: Vector2[], holes: Vector2[][];
  if (outline instanceof Shape) {
    const s = outline.extractPoints(16);
    contour = s.shape; holes = s.holes;
  } else if ('footprint' in outline) {
    contour = outline.footprint.map(xz); holes = (outline.holes ?? []).map((h) => h.map(xz));
  } else {
    contour = outline.map(xz); holes = [];
  }
  const shape = new Shape(contour);
  for (const h of holes) shape.holes.push(new Path(h));
  // Shape y becomes world z; swapping the winding keeps front faces up.
  const geo = new ShapeGeometry(shape).rotateX(Math.PI / 2);
  const ix = geo.index!;
  for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); }
  geo.computeVertexNormals();
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  const k = normKind(kind), c = PROFILES[k].scatter;
  const placeholder = new MeshStandardMaterial({ roughness: 0.1 });
  placeholder.color.setRGB(c[0], c[1], c[2]);
  const mesh = new Mesh<ShapeGeometry, Material>(geo, placeholder) as unknown as WaterMesh;
  mesh.name = `water:${k}`;
  mesh.position.y = level;
  mesh.updateMatrixWorld(true);
  const off = addWaterBody({ kind: k, mesh, level, ...(flow ? { flow } : {}) });
  mesh.release = () => { off(); mesh.removeFromParent(); geo.dispose(); placeholder.dispose(); };
  return mesh;
}
