import * as THREE from 'three';
import type { GameSystem, RaceSession, WorldContext } from '../../core/world-types';
import type { TimedSimEvent } from '../../sim/events';
import type { KartState } from '../../sim/types';
import { updateAwareness } from './awareness';
import { itemFamily, KARTS, RACERS, racerInfo } from './catalog';
import { ContactShadows } from './contactShadow';
import { DayShadows, dayShadowsOn, type ShadowPipeline } from './dayShadow';
import { HIT_KINDS, inputFromKart } from './drive';
import { makeEnvMap } from './envmap';
import { attachImpacts, shadowShift } from './impact';
import { inShadeTune } from './inShade';
import { ShadeProbe, type ProbeHook } from './shadeProbe';
import { RewardPaint } from './rewards';
import { hasRenderSky, isStubLighting, liveEnv, renderKernel, setRenderLive } from './renderBridge';
import type { Lod, VehicleEnv, VehicleService } from './types';
import { createVehicle, kartModels, lodForDistance, racerModels, standInKart, type Vehicle } from './vehicle';

export const envFromCtx = (ctx: WorldContext): VehicleEnv => ({ renderer: ctx.renderer, assets: ctx.assets, materials: ctx.materials, quality: ctx.quality, env: ctx.env, studio: false });

const HIT_TIME: Record<string, number> = { light: 0.8, medium: 1.3, heavy: 1.8, severe: 2.2 };
const HIT_LOOK: Record<string, string> = { light: 'bump', medium: 'spinout', heavy: 'tumble', severe: 'tumble' };

const THROWN = new Set(['takraw_ball', 'homing_kite', 'durian_trap', 'ice_kacang', 'sky_toll', 'tow_line']);

/** Fill in variety when the sim left the default grid untouched. */
function pickIds(k: KartState, explicit: boolean): { racerId: string; kartId: string } {
  if (explicit) return { racerId: k.racerId, kartId: k.kartId };
  const r = RACERS[k.id % RACERS.length];
  return { racerId: k.id >= 10 ? r.id : k.racerId, kartId: (racerInfo(k.id >= 10 ? r.id : k.racerId) ?? r).favoredKarts[0] ?? KARTS[0].id };
}

/** Per quality tier: rivals allowed at LOD 0, scale on rival LOD distances, rivals allowed above LOD 2, cascades rivals cast into. */
const RIVAL_BUDGET = [
  { lod0: 1, scale: 0.5, lod1: 3, cascades: 1 },
  { lod0: 2, scale: 0.55, lod1: 4, cascades: 2 },
  { lod0: 3, scale: 0.8, lod1: 6, cascades: 2 },
  { lod0: 4, scale: 1, lod1: 8, cascades: 2 },
];
const order: { i: number; d: number }[] = [], rank: number[] = [];

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), n = new THREE.Vector3(), qy = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
const frustum = new THREE.Frustum(), sphere = new THREE.Sphere();

export function vehicleSystem(): GameSystem {
  let env: VehicleEnv;
  let views: Vehicle[] = [];
  let blobs: ContactShadows | null = null;
  let day: DayShadows | null = null, sunny = false;
  const own = (on: boolean) => { sunny = on; if (renderKernel?.kartOcclusion) renderKernel.kartOcclusion.owned = on; };
  let probe: ShadeProbe | null = null;
  let rewards: RewardPaint | null = null;
  let fallbackEnv: THREE.Texture | null = null;

  const svc: VehicleService = {
    get views() { return views; },
    get: (i) => views[i],
    create: (o) => createVehicle(env, o),
    tick: (v, dt) => (v as Vehicle).step(dt),
    available: () => ({ racers: [...racerModels.keys()], karts: [...kartModels.keys()] }),
    family: (id) => racerInfo(id)?.kind ?? id,
    sample: (o) => createVehicle(env, o, true),
  };

  function onEvent(r: RaceSession, e: TimedSimEvent) {
    const id = (e as { kart?: number }).kart;
    const v = id === undefined ? undefined : views[id];
    if (!v) return;
    switch (e.type) {
      case 'hop': v.drive.hop(); break;
      case 'land': v.drive.land(e.impact); break;
      case 'bump': v.drive.jolt(Math.min(1.5, e.impact * 0.15)); break;
      case 'wallHit': v.drive.jolt(-Math.min(2, e.impact * 0.15)); break;
      case 'boost': if (e.source === 'coins') break; v.drive.kick(); if (e.source !== 'drift' && e.source !== 'slipstream') v.trigger('boost'); break;
      case 'trick': { const k = r.sim.karts[v.id]; v.drive.trick(k.ext.handling?.trickDir || Math.sign(k.steer) || 1); break; }
      case 'hit':
        if (!e.blocked) {
          const eff = r.sim.karts[v.id].effects.find((x) => HIT_KINDS.has(x.kind));
          const dur = eff?.time ?? (e.kind in HIT_TIME ? HIT_TIME[e.kind] : 1.1);
          const tier = (r.sim.services.items as any)?.racers?.[v.id]?.effects.find((x: any) => x.kind === 'stunned')?.tier;
          const mild = tier ? tier === 'nudge' : e.kind === 'spinout' && dur < 1;
          const kind = e.kind in HIT_LOOK ? HIT_LOOK[e.kind] : mild ? 'bump' : e.kind;
          v.drive.react(kind, dur);
        }
        break;
      case 'itemUse': if (THROWN.has(itemFamily(e.item))) v.trigger(e.backward ? 'throwBack' : 'throw'); break;
      case 'overtake': if (r.sim.status.clock > 5 && (v.state.focus ? e.place <= 6 : v.lod === 0 || (v.racerId === 'kilo' && v.lod < 2))) v.trigger('cheer'); break;
      case 'finish': v.trigger(e.place <= 5 ? 'win' : 'lose'); break;
      default: break;
    }
  }

  function clear() {
    views.forEach((v) => v.dispose());
    views = [];
    rewards = null;
    if (day) { day.dispose(); day = null; }
    probe?.dispose(); probe = null;
    own(false);
    if (blobs) { blobs.dispose(); blobs = null; }
  }

  function place(r: RaceSession, ctx: WorldContext, dt: number) {
    const cam = ctx.camera;
    cam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const ex = ctx.services.get<{ active: boolean; mode: string }>('explore');
    const onFoot = !!ex?.active && (ex.mode === 'foot' || ex.mode === 'ride');
    const budget = RIVAL_BUDGET[ctx.quality.level] ?? RIVAL_BUDGET[1];
    const e = liveEnv(), lit = !!blobs && !!e && dayShadowsOn({ night: e.night, sunDir: e.sunDir });
    if (lit !== sunny) {
      own(lit);
      if (lit) {
        blobs!.hide();
        if (!day) { day = new DayShadows(Math.max(1, views.length), { level: ctx.quality.level, scene: ctx.scene, pipe: ctx.services.get<{ pipeline?: ShadowPipeline }>('render')?.pipeline }); blobs!.mesh.add(day.mesh); }
      }
      day!.mesh.visible = lit;
      views.forEach((v, i) => v.setDayCasting(!lit ? 0 : i === r.focus ? 2 : budget.cascades, i === r.focus || ctx.quality.level > 0));
    }
    if (sunny) day!.frame();
    order.length = 0;
    for (let i = 0; i < views.length; i++) if (i !== r.focus) order.push({ i, d: cam.position.distanceTo(r.pose(i).pos) - (views[i].lod < 2 ? 2 : 0) });
    order.sort((a, b) => a.d - b.d);
    order.forEach((o, n) => { rank[o.i] = n; });
    views.forEach((v, i) => {
      const k = r.sim.karts[i], pose = r.pose(i);
      const inp = inputFromKart(k, v.drive.input, r.sim.controller.topSpeed?.(k, r.sim) || 28);
      inp.night = ctx.env.night;
      inp.waiting = r.sim.status.phase === 'countdown' && !k.progress.finished;
      v.state.focus = i === r.focus;
      if (v.racer) v.racer.object.visible = !(onFoot && k.kind === 'player');
      v.state.kart = k;
      v.basePos.copy(pose.pos);
      v.baseQuat.copy(pose.quat);
      const dist = cam.position.distanceTo(pose.pos);
      if (v.fixedLod === null) {
        const l: Lod = i === r.focus ? 0 : rank[i] >= budget.lod1 ? 2 : lodForDistance(dist, v.lod, budget.scale, v.minLod);
        if (l !== v.lod) v.applyLod(l);
      }
      // A rival just out of view may still throw its shadow into it.
      sphere.set(pose.pos, sunny && v.lod < 2 ? 6 : 3);
      const out = !!k.ext.race?.out;
      v.root.visible = !out && dist < 600 * ctx.quality.distanceScale;
      v.step(dt, v.root.visible && (ctx.views.length > 1 || i === r.focus || frustum.intersectsSphere(sphere)));
      if (blobs) {
        const h = Math.max(0, pose.pos.y - k.groundY);
        const air = Math.max(0, h + v.drive.lift + (v.carry.active ? v.carry.lift : 0));
        const off = !v.root.visible || k.mode === 'water' || k.mode === 'wall' || k.mode === 'rail' || k.mode === 'glide';
        n.set(k.groundNormal.x, k.groundNormal.y, k.groundNormal.z).normalize();
        q.setFromUnitVectors(Y, n).multiply(qy.setFromAxisAngle(Y, pose.heading + v.drive.yaw + v.drive.spin));
        m4.compose(shadowShift(p.set(pose.pos.x, Math.max(k.groundY, h < 0.05 ? pose.pos.y : -1e9) + 0.02, pose.pos.z), v.drive, pose.quat), q, sc.set(1, 1, 1));
        if (sunny) day!.set(i, m4, air, !off, v, dist); else blobs.set(i, m4, air, !off);
      }
    });
    if (sunny) day!.flush(); else blobs?.flush();
    if (sunny && !probe && ctx.quality.level > 0) {
      const sys = ctx.services.get<{ pipeline?: { systems?: ProbeHook[] } }>('render')?.pipeline?.systems;
      if (sys) probe = new ShadeProbe(ctx.scene, sys, () => inShadeTune.value.w > 0);
    }
    probe?.update(dt, sunny ? views.length : 0, (i) => views[i].basePos);
  }

  return {
    id: 'vehicles', slot: 'vehicles', inSandbox: true,
    enabled: () => kartModels.size > 0,
    init(ctx) {
      env = envFromCtx(ctx);
      ctx.services.provide('vehicles', svc);
      setRenderLive(!!ctx.services.get('render'));
      if (!hasRenderSky() && !ctx.scene.environment && (isStubLighting(ctx.materials) || !ctx.services.get('render'))) ctx.scene.environment = fallbackEnv = makeEnvMap(ctx.renderer, ctx.env.night);
    },
    onRaceStart(r, ctx) {
      clear();
      const explicit = !!r.config.racers?.length;
      const raw = ctx.params.raw;
      const budget = RIVAL_BUDGET[ctx.quality.level] ?? RIVAL_BUDGET[1], maxLod0 = budget.lod0;
      return Promise.all(r.sim.karts.map((k, i) => {
        const ids = pickIds(k, !!r.sim.services.race || (explicit && !!r.config.racers?.[i]?.racerId));
        if (i === r.focus) { ids.racerId = raw.get('racer') ?? ids.racerId; ids.kartId = raw.get('kart') ?? ids.kartId; }
        ids.kartId = standInKart(ids.kartId, i);
        return createVehicle(env, { ...ids, seed: i, rival: i !== r.focus && ctx.quality.level <= 1, hero: i === r.focus, minLod: i === r.focus || Math.abs(i - r.focus) < maxLod0 ? 0 : 1 });
      })).then((list) => {
        // The engine may have moved on to another race after waiting too long.
        if (ctx.race !== r && ctx.race !== undefined) { list.forEach((v) => v.dispose()); return; }
        views = list;
        for (const v of views) { v.root.userData.noReflection = v.id !== r.focus; if (v.id !== r.focus) { v.shadowCascades = budget.cascades; v.applyLod(v.lod); } r.root.add(v.root); v.state.time = v.id * 1.7; }
        const mine = views[r.sim.karts.findIndex((k) => k.kind === 'player')];
        if (mine?.kart.setLivery) rewards = new RewardPaint({ ...mine.livery }, r.sim.services.freeroam as any, (l) => { Object.assign(mine.livery, l); mine.kart.setLivery!(l); });
        blobs = new ContactShadows(Math.max(1, views.length));
        views.forEach((v, i) => blobs!.useFootprint(i, v.kart.object.userData.contact, v.root));
        r.root.add(blobs.mesh);
        const impacts = attachImpacts(r.sim, views, ctx);
        r.on((e) => { if (!impacts?.on(e)) onEvent(r, e); });
        place(r, ctx, 1 / 60);
      });
    },
    update(f, ctx) { if (ctx.race && views.length) { rewards?.update(f.dt); updateAwareness(ctx.race, ctx, views, f.dt); place(ctx.race, ctx, f.dt); } },
    onRaceEnd: clear,
    dispose(ctx) { clear(); if (fallbackEnv) { if (ctx.scene.environment === fallbackEnv) ctx.scene.environment = null; fallbackEnv.dispose(); } },
  };
}
