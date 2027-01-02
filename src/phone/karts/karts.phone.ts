/** Karts, drivers, items and rescues for the phone version. */
import * as THREE from 'three';
import { clamp, wrapAngle, type Vec3 } from '../../core/math';
import type { GameSystem, RaceSession, WorldContext } from '../../core/world-types';
import type {} from '../../render/fx/core/types';
import type { TimedSimEvent } from '../../sim/events';
import { tuning } from '../../sim/kart/tuning';
import { SIM_DT, type KartState, type SimEntity } from '../../sim/types';
import { DEFAULT_KART, DEFAULT_RACER, DRIFT_TIERS, itemFamily, racerInfo } from '../../vehicles/core/catalog';
import { HIT_KINDS, inputFromKart } from '../../vehicles/core/drive';
import { attachImpacts, shadowShift } from '../../vehicles/core/impact';
import { itemFeed } from '../../vehicles/core/items';
import { RewardPaint } from '../../vehicles/core/rewards';
import type { CreateVehicleOpts, VehicleService } from '../../vehicles/core/types';
import type {} from '../../vehicles/items/items.system';
import { RescueDirector, type Carry } from '../../vehicles/recovery/director';
import { PHONE_ORDER } from '../core/services';
import type { DriverMeta, ItemMeta, KartMeta, SkipMeta } from './format';
import { FX, Fx } from './fx';
import { PhoneItems } from './items';
import { LightRig } from './light';
import { makeShared, useEnv } from './material';
import { Library, type Model } from './models';
import { KART_IDS, RACER_IDS, liveryOf, pickIds, resolveKart, resolveRacer, rivalEmphasis, rivalLod } from './roster';
import { PhoneSkip, skipGeometry } from './skip';
import { standInKart } from './standin';
import { PhoneVehicle } from './vehicle';

const HIT_TIME: Record<string, number> = { light: 0.8, medium: 1.3, heavy: 1.8, severe: 2.2 };
const HIT_LOOK: Record<string, string> = { light: 'bump', medium: 'spinout', heavy: 'tumble', severe: 'tumble' };
const THROWN = new Set(['takraw_ball', 'homing_kite', 'durian_trap', 'ice_kacang', 'sky_toll', 'tow_line']);
const PICKUPS = new Set(['coin', 'guli', 'itemBox', 'tingkat']);
const AIR = new Set(['air', 'glide', 'rail', 'wall', 'scripted']);
const TIERS = DRIFT_TIERS.map((t) => new THREE.Color(t.color));
const TAIL = new THREE.Color(1, 0.12, 0.06);
const BLACK = new THREE.Color(0), FIRE = new THREE.Color(1, 0.4, 0.08), DUST = new THREE.Color(0.6, 0.58, 0.55);

const m4 = new THREE.Matrix4(), frustum = new THREE.Frustum(), sphere = new THREE.Sphere(), P = new THREE.Vector3(), D = new THREE.Vector3(), U = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0), tilt = new THREE.Quaternion();

export function readCarry(k: KartState | undefined, o: Carry): Carry | null {
  if (!k || (k.mode !== 'respawn' && !(k.respawnTime > 0)) || k.ext.race?.out) return null;
  const h = k.ext.handling, cut = tuning.camera?.recoverCutFrac ?? 0.4;
  o.cut = cut;
  if (h?.recoverFrom && h.recoverTo && h.mode === 'recover') {
    o.t = h.recoverTime;
    o.duration = Math.max(0.6, h.recoverTime + k.respawnTime || tuning.recovery.duration);
    o.fromY = h.recoverFrom.y; o.toY = h.recoverTo.y;
    o.moved = h.recoverTime + SIM_DT * 0.01 >= o.duration * cut || h.pos.x !== h.recoverFrom.x || h.pos.z !== h.recoverFrom.z;
  } else {
    o.duration = Math.max(tuning.recovery.duration, k.respawnTime);
    o.t = o.duration - k.respawnTime;
    o.fromY = o.toY = undefined; o.moved = undefined;
  }
  return o;
}

interface Extra { e: SimEntity; v: PhoneVehicle | null; dead: boolean; heading: number; trick: boolean; scratch: any }
interface Race {
  r: RaceSession; lib: Library; fx: Fx; items: PhoneItems | null; rescue: RescueDirector | null; skips: THREE.BufferGeometry[];
  views: PhoneVehicle[]; extras: Map<number, Extra>; rewards: RewardPaint | null; shared: boolean; dist: Float32Array; seen: number; frame: number;
}

export default function phoneKarts(): GameSystem {
  const rig = new LightRig();
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
  const sh = makeShared(rig.u, white);
  let race: Race | null = null, turn = 0, pending: Library | null = null;
  const NONE: PhoneVehicle[] = [];

  const build = async (lib: Library, o: CreateVehicleOpts, id: number, levels: number[], ghost = false): Promise<PhoneVehicle> => {
    const wantR = o.racerId === undefined ? DEFAULT_RACER : o.racerId;
    const wantK = o.kartId ?? racerInfo(wantR ?? '')?.favoredKarts[0] ?? DEFAULT_KART;
    const kid = resolveKart(wantK, id), rid = wantR === null ? '' : resolveRacer(wantR, id), hi = levels[0] === 0;
    const [km, d] = await Promise.all([lib.model<KartMeta>(`k-${kid}`, hi), rid ? lib.model<DriverMeta>(`d-${rid}`, hi) : null]);
    const k = km ?? standInKart(kid);
    const livery = { ...liveryOf(kid, o.stockPaint ? null : racerInfo(wantR ?? '')?.id ?? (rid || null)), ...o.livery };
    return new PhoneVehicle(id, rid, kid, livery, k, d, sh, levels, ghost);
  };

  const svc: VehicleService = {
    get views() { return race?.views ?? NONE; },
    get: (i) => race?.views[i],
    async create(o) {
      if (!race) throw new Error('no race');
      return build(race.lib, o, o.seed ?? 0, [1, 2]);
    },
    tick: (v, dt) => (v as PhoneVehicle).step(dt),
    available: () => ({ racers: RACER_IDS.slice(), karts: KART_IDS.slice() }),
    family: (id) => racerInfo(id)?.kind ?? id,
  };

  function onEvent(R: Race, e: TimedSimEvent) {
    const id = (e as { kart?: number }).kart, v = id === undefined ? undefined : R.views[id], r = R.r;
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
          v.drive.react(e.kind in HIT_LOOK ? HIT_LOOK[e.kind] : mild ? 'bump' : e.kind, dur);
        }
        break;
      case 'itemUse': if (THROWN.has(itemFamily(e.item))) v.trigger(e.backward ? 'throwBack' : 'throw'); break;
      case 'overtake': if (r.sim.status.clock > 5 && (v.state.focus ? e.place <= 6 : v.lod < 2)) v.trigger('cheer'); break;
      case 'finish': v.trigger(e.place <= 5 ? 'win' : 'lose'); break;
      default: break;
    }
  }

  function clear() {
    turn++;
    pending?.dispose(); pending = null;
    const R = race; race = null;
    if (!R) return;
    R.rescue?.dispose();
    for (const g of R.skips) g.dispose();
    R.items?.dispose();
    for (const x of R.extras.values()) { x.dead = true; x.v?.dispose(); }
    for (const v of R.views) v?.dispose();
    R.fx.dispose();
    R.lib.dispose();
    sh.uAtlas.value = white;
    useEnv(sh, null, 0);
  }

  function scan(R: Race) {
    const list = R.r.sim.entities;
    for (let i = list.length < R.seen ? 0 : R.seen; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      if (PICKUPS.has(e.type)) R.items?.track(e);
      else if ((e.type === 'echo' || e.type === 'errandTarget') && !R.extras.has(e.id)) {
        const x: Extra = { e, v: null, dead: false, heading: e.heading, trick: false, scratch: null };
        R.extras.set(e.id, x);
        void build(R.lib, { racerId: e.data.racerId, kartId: e.data.kartId }, 3, [1, 2], e.type === 'echo').then((v) => {
          if (x.dead) { v.dispose(); return; }
          x.v = v; v.state.focus = false; R.r.root.add(v.root);
        });
      }
    }
    R.seen = list.length;
  }

  async function start(r: RaceSession, ctx: WorldContext) {
    clear();
    const mine = turn, lib = (pending = new Library(ctx)), raw = ctx.params.raw, explicit = !!r.config.racers?.length;
    const atlas = lib.loadAtlas(), items = lib.load('items'), skip = lib.model<SkipMeta>('skip');
    const views = await Promise.all(r.sim.karts.map((k, i) => {
      const ids = pickIds(k, !!r.sim.services.race || (explicit && !!r.config.racers?.[i]?.racerId));
      if (i === r.focus) { ids.racerId = raw.get('racer') ?? ids.racerId; ids.kartId = raw.get('kart') ?? ids.kartId; }
      return build(lib, ids, i, i === r.focus ? [0] : [1, 2], k.kind === 'ghost');
    }));
    const [tex, im, sm] = await Promise.all([atlas, items, skip]);
    if (mine !== turn) { for (const v of views) v.dispose(); lib.dispose(); return; }
    pending = null;
    sh.uAtlas.value = tex ?? white;
    const fx = new Fx(rig.u);
    const R: Race = { r, lib, fx, items: null, rescue: null, skips: [], views, extras: new Map(), rewards: null, shared: false, dist: new Float32Array(views.length), seen: 0, frame: 0 };
    race = R;
    for (const v of views) { r.root.add(v.root); v.state.time = v.id * 1.7; }
    r.root.add(fx.mesh);
    const me = views[r.sim.karts.findIndex((k) => k.kind === 'player')];
    if (me) R.rewards = new RewardPaint({ ...me.livery }, r.sim.services.freeroam as any, (l) => { Object.assign(me.livery, l); me.setLivery(l); });
    const impacts = attachImpacts(r.sim, views, ctx);
    r.on((e) => { if (race === R && !impacts?.on(e)) onEvent(R, e); });
    const other = () => ctx.services.get('fx');
    if (im) {
      R.items = new PhoneItems({
        feed: itemFeed(r), views: R.views, focus: r.focus,
        ground: (p: Vec3) => r.track.groundAt(p),
        site: (p: Vec3) => { const at = r.track.project(p); return { heading: at.heading, air: AIR.has(at.traversal ?? '') || !!r.track.railNear?.(p, 1.5) }; },
        shared: () => R.shared,
        burst: (n, p, o) => other()?.burst(n, p, o),
      }, im as Model<ItemMeta>[], sh, fx);
      r.root.add(R.items.root);
    }
    if (sm) {
      const meta = sm.meta;
      R.skips.push(skipGeometry(sm), skipGeometry(sm));
      let made = 0;
      const d = (R.rescue = new RescueDirector({
        max: 2, range: 45,
        model: () => new PhoneSkip(meta, R.skips[made++ % 2], sh, fx),
        ground(p) { const g = r.track.groundAt(p, 1), w = r.track.waterAt?.(p); return w && w.y <= p.y + 1.5 && (!g || w.y > g.y) ? w.y : g ? g.y : null; },
        burst(p, s, kart) { if (R.shared) other()?.burst('downwash', p, { scale: s, kart }); else fx.puff(p.x, p.y + 0.2, p.z, 2, DUST, 1.2 * s, 4, 0.2, 0.6); },
      }));
      r.root.add(d.root);
      r.onType('respawn', (e) => {
        if (race !== R || r.sim.status.phase === 'countdown' || r.sim.karts[e.kart]?.ext.race?.out) return;
        d.respawned(R.views[e.kart], e.kart, e.kart === r.focus, ctx.camera.position, e.pos);
      });
    }
    scan(R);
    // Every mesh is built; a late extra fetches its model again.
    if (!R.extras.size) lib.trim();
    rig.rescan();
    rig.update(ctx, 0);
    place(R, ctx, 1 / 60);
  }

  function place(R: Race, ctx: WorldContext, dt: number) {
    const { r, views, dist } = R, cam = ctx.camera, night = rig.u.uRig.value.x;
    cam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (let i = 0; i < views.length; i++) dist[i] = cam.position.distanceTo(r.pose(i).pos);
    for (let i = 0; i < views.length; i++) {
      const v = views[i]; if (!v) continue;
      const k = r.sim.karts[i], pose = r.pose(i), focus = i === r.focus;
      const inp = inputFromKart(k, v.drive.input, r.sim.controller.topSpeed?.(k, r.sim) || 28);
      inp.night = night;
      inp.waiting = r.sim.status.phase === 'countdown' && !k.progress.finished;
      v.state.focus = focus; v.state.kart = k;
      v.basePos.copy(pose.pos); v.baseQuat.copy(pose.quat);
      if (v.fixedLod === null && !focus) {
        let rank = 0;
        for (let j = 0; j < views.length; j++) if (j !== i && j !== r.focus && dist[j] < dist[i]) rank++;
        v.applyLod(rivalLod(rank, dist[i], v.lod));
      } else if (focus && v.fixedLod === null) v.applyLod(0);
      v.root.visible = !k.ext.race?.out && dist[i] < 260;
      v.emphasis = focus ? 0 : rivalEmphasis(night, dist[i]);
      v.step(dt, v.root.visible && (focus || frustum.intersectsSphere(sphere.set(pose.pos, 4))));
    }
  }

  /** Shadows, drift sparks and boost flames when no effects system draws them. */
  function driveFx(R: Race, dt: number) {
    const { r, views, fx } = R;
    for (let i = 0; i < views.length; i++) {
      const v = views[i]; if (!v || !v.root.visible || R.dist[i] > 90) continue;
      const k = r.sim.karts[i], pose = r.pose(i), s = v.state, d = v.drive;
      if (k.mode !== 'water' && k.mode !== 'wall' && k.mode !== 'rail' && k.mode !== 'glide') {
        const h = Math.max(0, pose.pos.y - k.groundY), air = Math.max(0, h + d.lift + (v.carry.active ? v.carry.lift : 0));
        shadowShift(P.set(pose.pos.x, h < 0.05 ? Math.max(k.groundY, pose.pos.y) : k.groundY, pose.pos.z), d, pose.quat);
        fx.flat(FX.kart, P.x, P.y - 0.02, P.z, 2.5, 2.9, BLACK, 0.9 * (1 - clamp(air / 1.5, 0, 1)), pose.heading + d.yaw + d.spin, Math.min(1, air / 0.6));
      }
      if (R.dist[i] > 50) continue;
      D.set(0, 0, 1).applyQuaternion(v.root.quaternion);
      if (k.drift.active && k.drift.level > 0 && !k.airborne) {
        const c = TIERS[k.drift.level] ?? TIERS[1];
        for (let w = 2; w < 4; w++) {
          v.toWorld(v.anchors.wheels[w], P);
          fx.face(FX.glow, P.x + D.x * 0.2, P.y + 0.18, P.z + D.z * 0.2, 0.7 + 0.15 * k.drift.level, c, 0.9);
          if (dt > 0) fx.spawn(FX.spark, P.x, P.y + 0.1, P.z, k.vel.x * 0.9 + fx.jit(2.5), 2 + fx.rnd() * 2.5, k.vel.z * 0.9 + fx.jit(2.5), 0.25, 0.07, 0.03, c, 1, 12);
        }
      }
      if (s.boost > 0.05) {
        const lv = k.boost.level ?? 0, c = lv > 0 ? TIERS[lv] ?? FIRE : FIRE, len = 0.7 * s.boost;
        for (let j = 0; j < v.anchors.exhausts.length && j < 4; j++) {
          v.toWorld(v.anchors.exhausts[j], P);
          fx.axis(FX.flame, P.x, P.y, P.z, D.x * len, D.y * len + 0.03, D.z * len, 0.3, c, s.boost, j + i);
        }
      }
    }
  }

  /** A small glow on each rival's tail lamps after dark, so the pack reads from afar. */
  function tailGlow(R: Race, ctx: WorldContext) {
    const night = rig.u.uRig.value.x;
    if (night < 0.2) return;
    const cam = ctx.camera.position;
    for (let i = 0; i < R.views.length; i++) {
      const v = R.views[i], d = R.dist[i];
      if (i === R.r.focus || !v.root.visible || d > 200) continue;
      D.set(0, 0, 1).applyQuaternion(v.root.quaternion);
      U.subVectors(cam, v.root.position).normalize();
      const facing = clamp(D.dot(U) * 2, 0, 1);
      if (facing <= 0) continue;
      const lamps = v.anchors.taillights, size = 0.24 + Math.min(d, 120) * 0.008, a = facing * clamp((night - 0.2) * 1.6, 0, 1) * (0.6 + 0.2 * clamp(v.state.brake, 0, 1));
      // Pull the sprite toward the camera so the bodywork does not clip it.
      const pull = 0.15 + d * 0.004;
      if (lamps.length === 1) for (let s = -1; s <= 1; s += 2) {
        v.toWorld(P.set(lamps[0][0] + s * 0.3, lamps[0][1], lamps[0][2]), P).addScaledVector(U, pull);
        R.fx.face(FX.glow, P.x, P.y, P.z, size, TAIL, a, 0.15);
      } else for (let j = 0; j < lamps.length && j < 2; j++) {
        v.toWorld(lamps[j], P).addScaledVector(U, pull);
        R.fx.face(FX.glow, P.x, P.y, P.z, size, TAIL, a, 0.15);
      }
    }
  }

  function extras(R: Race, ctx: WorldContext, dt: number, alpha: number) {
    for (const x of R.extras.values()) {
      const e = x.e, v = x.v;
      if (!e.alive) { x.dead = true; v?.dispose(); R.extras.delete(e.id); continue; }
      if (!v) continue;
      v.root.visible = e.active;
      if (!e.active) continue;
      const d = e.data, sim: any = R.r.sim, i = v.drive.input;
      let heading = e.heading;
      v.basePos.copy(R.r.entityPos(e));
      if (e.type === 'echo') {
        const cr = sim.services.clockRun;
        if (cr && sim.services.race && sim.status.phase !== 'countdown') {
          const t = Math.max(0, sim.services.race.time - (1 - alpha) / 120);
          const p = cr.poseAt(t, (x.scratch ??= { ...cr.poseAt(t), pos: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } }));
          if (p) { v.basePos.set(p.pos.x, p.pos.y, p.pos.z); heading = p.heading; }
        }
        v.mat.uniforms.uInst.value.w = Math.max(0.01, d.opacity ?? 0.35);
        const u = d.up ?? Y;
        v.baseQuat.setFromAxisAngle(Y, heading).premultiply(tilt.setFromUnitVectors(Y, U.set(u.x, u.y, u.z).normalize()));
        i.steer = d.steer ?? 0; i.mode = d.mode ?? 'ground'; i.airborne = i.mode === 'air' || i.mode === 'glide';
        i.drifting = !!d.drift; i.driftDir = d.drift ?? 0; i.driftLevel = d.driftLevel ?? 0; i.slip = (d.drift ?? 0) * 0.35;
        i.boosting = !!d.boost; i.yawRate = i.steer * 0.6;
        if (d.trick && !x.trick) v.drive.trick(1);
        x.trick = !!d.trick;
      } else {
        v.baseQuat.setFromAxisAngle(Y, heading);
        if (dt > 0) i.yawRate = clamp(wrapAngle(heading - x.heading) / dt, -2, 2);
        i.steer = clamp(i.yawRate * 1.5, -1, 1); i.night = rig.u.uRig.value.x; i.boosting = !!d.burst;
      }
      x.heading = heading;
      i.speed = d.speed ?? 0; i.throttle = i.speed > 0.5 ? 1 : 0;
      const dist = ctx.camera.position.distanceTo(v.basePos);
      v.applyLod(dist < 25 ? 1 : 2);
      v.step(dt, dist < 250);
    }
  }

  const read = (i: number, o: Carry) => readCarry(race?.r.sim.karts[i], o);
  const stats = () => {
    const R = race; if (!R) return { draws: 0, triangles: 0 };
    let draws = 0, triangles = 0;
    for (const v of R.views) if (v?.root.visible && frustum.intersectsSphere(sphere.set(v.root.position, 2.4))) { draws++; triangles += v.triangles; }
    for (const x of R.extras.values()) if (x.v?.root.visible) { draws++; triangles += x.v.triangles; }
    const it = R.items?.stats();
    if (it) { draws += it.draws; triangles += it.triangles; }
    if (R.rescue?.live) { draws += R.rescue.live; triangles += R.rescue.live * 3500; }
    if (R.fx.count) { draws++; triangles += R.fx.count * 2; }
    return { draws, triangles, items: it, fx: R.fx.count, rescues: R.rescue?.live ?? 0 };
  };

  return {
    id: 'phone-karts', slot: 'vehicles', order: PHONE_ORDER.karts, inSandbox: false,
    init(ctx) {
      ctx.services.provide('vehicles', svc);
      ctx.services.provide('itemViews', {
        entity: (id: number) => race?.items?.entity(id),
        held: (k: number, i: number) => race?.items?.held(k, i),
        get pickups() { return race?.items?.pickups ?? []; },
        stats: () => race?.items?.stats() ?? { draws: 0, triangles: 0, instances: 0 },
      });
      ctx.services.provide('phoneKarts', { stats });
    },
    onRaceStart: start,
    update(f, ctx) {
      const R = race; if (!R) return;
      R.rewards?.update(f.dt);
      rig.update(ctx, f.time);
      // The look's map holds only part of the fill light.
      const look = ctx.services.get('phoneLook') as { envMap?: THREE.Texture | null } | undefined;
      useEnv(sh, ctx.scene.environment ?? look?.envMap ?? null, (ctx.scene.environmentIntensity ?? 1) * (look ? 1.5 : 1));
      place(R, ctx, f.dt);
    },
    lateUpdate(f, ctx) {
      const R = race; if (!R) return;
      if (R.frame++ % 30 === 0) R.shared = !!R.r.root.getObjectByName('phone-fx-root');
      if (R.r.sim.entities.length !== R.seen || R.frame % 60 === 0) { if (R.frame % 60 === 0) R.seen = 0; scan(R); }
      R.fx.begin();
      if (!R.shared) driveFx(R, f.dt);
      tailGlow(R, ctx);
      if (R.extras.size) extras(R, ctx, f.dt, f.alpha);
      R.rescue?.update(f.dt, ctx.camera.position, R.views, R.r.focus, read);
      R.items?.update(f.dt, f.time, ctx.camera, f.alpha, R.r.focus, rig.u.uRig.value.x);
      R.fx.step(f.dt);
      R.fx.flush();
    },
    onRaceEnd: clear,
    dispose() { clear(); white.dispose(); },
  };
}
