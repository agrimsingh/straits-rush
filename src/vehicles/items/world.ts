/**
 * Batched presentation of pickups, live item entities and per-kart attachments.
 * Independent of the engine session so the preview exhibit drives the same code.
 */
import * as THREE from 'three';
import { clamp, damp, lerp, lerpAngle, wrapAngle, type Vec3 } from '../../core/math';
import type { FxBurst } from '../../render/fx/core/types';
import { GUARD_LANE, trailOffset } from '../../sim/items/geometry';
import type { ItemFamily } from '../../sim/items/types';
import { itemFamily } from '../core/catalog';
import type { ItemEff, ItemEnt, ItemEvt, ItemFeed, ItemPhase } from '../core/items';
import { hasRenderSky, liveEnv, makeLightInfo, movingLight, readLightInfo, type MovingLightHandle } from '../core/renderBridge';
import type { VehicleView } from '../core/types';
import { ItemBatch, instState } from './batch';
import { DECAL, Decals } from './decals';
import { footing, settle, type Footing } from './footing';
import { GroundShadows } from './grounding';
import { itemGeometry, itemModelInfo, modelKey, type ItemEnv } from './index';
import { sstep, type KitResult } from './kit';
import { syncItemLook } from './material';
import { pickupSun } from './pickupMaterial';

export interface ItemWorldOpts {
  env: ItemEnv;
  feed: ItemFeed;
  view(kart: number): VehicleView | undefined;
  /** Ground height under p, or null. */
  ground(p: Vec3): number | null;
  /** Whether the surface under p is water. */
  water?(p: Vec3): boolean;
  /** Road under a pickup: its normal, the heading of travel, and whether the route there is airborne. */
  site?(p: Vec3): PickupSite | null;
  burst?(name: string, pos: Vec3, o?: Parameters<FxBurst>[1]): void;
  /** Seconds between sim ticks for interpolation; 0 when the feed is already per frame. */
  tick?: number;
  focus?: number;
}

export interface PickupView { id: number; kind: 'guli' | 'tingkat'; pos: THREE.Vector3; groundY: number; active: boolean; double: boolean; /** Resting on solid ground. */ grounded?: boolean }
export interface ItemEntityView { id: number; item: string; phase: ItemPhase; pos: THREE.Vector3; heading: number; visible: boolean }

export interface PickupSite { normal: Vec3; heading: number; air: boolean }
interface Pickup extends PickupView {
  t: number; anim: number; by: number; seed: number; removed: boolean; rest: THREE.Vector3; wet: boolean;
  grounded: boolean; solid: boolean; up: THREE.Vector3; foot: THREE.Vector3; tilt: THREE.Quaternion; yaw: number; key: string;
}
// anim: 0 idle, 1 collected, 2 respawning

interface Live extends ItemEntityView {
  e: ItemEnt; vel: THREE.Vector3; err: THREE.Vector3; start: THREE.Vector3; rot: THREE.Quaternion; seen: number;
  phaseAge: number; squash: number; bank: number; open: number; bounces: number; dying: number; gentle: boolean; ground: number; seed: number; snapped: boolean; landed: boolean; out: THREE.Vector3; dock: THREE.Vector3; dockSet: boolean;
  /** Road normal under the item, and whether there is solid road there. */ up: THREE.Vector3; solid: boolean;
}
interface KartFx {
  held: string | null; n: number; pos: [THREE.Vector3, THREE.Vector3, THREE.Vector3]; yaw: number; born: number; roll: number;
  show: number; guard: number; flare: number; tintA: THREE.Color; tintB: THREE.Color; light: MovingLightHandle | null; hadShow: boolean; prev: THREE.Vector3; quat: THREE.Quaternion; lane: number;
}

export const HOVER = { guli: 0.85, tingkat: 1.1 };

/**
 * Resting centre for a pickup whether the source gave ground level or a raised centre. With `half`
 * (half the model's height) it stands on the ground; airborne pickups keep hovering.
 */
export function pickupHeight(kind: 'guli' | 'tingkat', y: number, ground: number | null, half?: number): { centre: number; ground: number; solid: boolean } {
  const h = HOVER[kind];
  if (ground === null || !Number.isFinite(ground) || y - ground > 2.2 || y - ground < -1) return { centre: y + h, ground: y, solid: false };
  return { centre: ground + (half ?? h), ground, solid: true };
}

const LANE = { half: GUARD_LANE.halfWidth, ahead: GUARD_LANE.ahead, behind: GUARD_LANE.behind };
const OFF = { forward: 0, left: 0, height: 0 };

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const P = new THREE.Vector3(), S = new THREE.Vector3(), T = new THREE.Vector3(), U = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, -1);
const frustum = new THREE.Frustum(), sphere = new THREE.Sphere();
const JADE = new THREE.Color(0.3, 0.85, 0.7), AMBER = new THREE.Color(1, 0.62, 0.22), WARM = new THREE.Color(1, 0.62, 0.25), SKY = new THREE.Color(0.32, 0.68, 1.0), CRIMSON = new THREE.Color(1.6, 0.04, 0.06), OCHRE = new THREE.Color(1.1, 0.72, 0.22);
const backOut = (t: number) => { t = clamp(t, 0, 1) - 1; return 1 + 2.70158 * t * t * t + 1.70158 * t * t; };
const seed01 = (i: number) => { const s = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return s - Math.floor(s); };

interface Pair { near: ItemBatch; far: ItemBatch }

export class ItemWorld {
  readonly root = new THREE.Group();
  readonly pickups: Pickup[] = [];
  focus: number;
  private byId = new Map<number, Pickup>();
  private batches = new Map<string, Pair>();
  private live = new Map<number, Live>();
  private karts: KartFx[] = [];
  private decals = new Decals(160);
  private ground: GroundShadows;
  private light = makeLightInfo();
  private rich: boolean;
  private st = instState();
  private cam = new THREE.Vector3();
  private frame = 0;
  private time = 0;
  private off: () => void;
  private scale: number;
  private near: number;
  private shadows: boolean;
  private castW = 1;

  constructor(private o: ItemWorldOpts) {
    this.root.name = 'items';
    this.root.userData.perfLayer = 'vehicles'; this.root.userData.noReflection = true;
    this.ground = new GroundShadows(96, o.env.materials);
    this.rich = (o.env.quality?.level ?? 1) >= 2;
    this.root.add(this.decals.mesh, this.ground.mesh);
    this.focus = o.focus ?? 0;
    this.scale = o.env.quality?.distanceScale ?? 1;
    this.near = 16 * Math.max(0.6, this.scale);
    this.shadows = o.env.quality?.shadows ?? true;
    this.off = o.feed.on((e) => this.onEvent(e));
    syncItemLook(0, o.env.env);
  }

  /** Build the geometry races need up front so nothing is generated mid-play. */
  prewarm(keys: string[]) { for (const k of keys) this.pair(k); }

  private pair(key: string): Pair {
    let b = this.batches.get(key);
    if (!b) {
      const cap = key === 'guli' ? 24 : key.startsWith('tingkat') ? 12 : key === 'sky_toll' ? 3 : 16;
      const small = key === '@rope' || key === '@festoons';
      b = { near: new ItemBatch(itemGeometry(key, 0, this.rich), cap, { svc: this.o.env.materials, shadow: this.shadows && !small, rich: this.rich }), far: new ItemBatch(itemGeometry(key, 1), key === 'guli' ? 160 : 48, { svc: this.o.env.materials }) };
      // Pickups take their cast shadow from the ground catcher.
      if (b.near.model.solid.userData.pickup || ON_ROAD.has(key)) { b.near.mesh.castShadow = false; b.far.mesh.receiveShadow = this.shadows; }
      b.near.mesh.name = b.far.mesh.name = key;
      this.root.add(b.near.mesh, b.far.mesh);
      this.batches.set(key, b);
    }
    return b;
  }

  private draw(key: string, p: THREE.Vector3, q: THREE.Quaternion, sx: number, sy = sx, sz = sx, reach = 1): boolean {
    if (sx <= 0.001) return false;
    const d = p.distanceTo(this.cam);
    const maxR = (key === 'sky_toll' ? 400 : 150) * Math.max(0.7, this.scale) * reach;
    if (d > maxR) return false;
    // Generous: this may run before the camera has moved for the frame.
    sphere.set(p, 5 * Math.max(sx, sy, sz) + (key === 'sky_toll' ? 4 : 0));
    if (!this.cullOff && !frustum.intersectsSphere(sphere)) return false;
    const b = this.pair(key), lim = key === 'sky_toll' ? this.near * 2.5 : key === 'guli' ? this.near * 0.7 : this.near;
    const fade = Math.min(1, (maxR - d) / (maxR * 0.1));
    (d < lim ? b.near : b.far).add(M.compose(p, q, S.set(sx * fade, sy * fade, sz * fade)), this.st);
    return true;
  }
  cullOff = false;

  private reset(seed = 0) {
    const s = this.st;
    s.open = 0; s.brk = 0; s.motion = 0.3; s.seed = seed; s.glow = 1; s.off = 0; s.chase = this.time; s.extra = 0; s.tintA = s.tintB = null;
    return s;
  }

  private decal(kind: number, x: number, y: number, z: number, w: number, d: number, c: THREE.Color, a: number, yaw = 0, p1 = 0, p2 = 0, p3 = 0) {
    M.compose(T.set(x, y + 0.04, z), Q2.setFromAxisAngle(Y, yaw), S.set(w, 1, d));
    this.decals.add(kind, M, c, a, p1, p2, p3);
  }

  // ---------- pickups ----------
  addPickup(id: number, kind: 'guli' | 'tingkat', pos: Vec3, active = true, dbl = false) {
    const old = this.byId.get(id);
    if (old) return old;
    const key = kind === 'guli' ? 'guli' : dbl ? 'tingkat3' : 'tingkat', half = halfOf(itemGeometry(key, 1));
    const site = this.o.site?.(pos) ?? null, wet = !!this.o.water?.(pos);
    const g = pickupHeight(kind, pos.y, this.o.ground(pos), wet || site?.air ? undefined : half);
    const grounded = g.solid && !wet && !site?.air, seed = seed01(id + 1);
    const up = new THREE.Vector3(0, 1, 0), foot = new THREE.Vector3(pos.x, g.ground, pos.z);
    if (site && g.solid && site.normal.y > 0.7) up.set(site.normal.x, site.normal.y, site.normal.z).normalize();
    const tilt = new THREE.Quaternion().setFromUnitVectors(Y, up);
    // Sink a hair so the foot never shows daylight over uneven tarmac.
    const rest = grounded ? foot.clone().addScaledVector(up, half - 0.012) : new THREE.Vector3(pos.x, g.centre + (dbl ? 0.12 : 0), pos.z);
    // Carriers show their painted face to oncoming racers, each set down a little differently.
    const yaw = kind === 'guli' ? seed * 6.283 : (site?.heading ?? 0) + (seed - 0.5) * 2.2;
    const p: Pickup = { id, kind, pos: rest.clone(), rest, groundY: g.ground, active, double: dbl, t: 0, anim: 0, by: -1, seed, removed: false, wet, grounded, solid: g.solid, up, foot, tilt, yaw, key };
    this.pickups.push(p); this.byId.set(id, p);
    return p;
  }
  hasPickup(id: number) { return this.byId.has(id); }
  setPickup(id: number, active: boolean, by = -1) {
    const p = this.byId.get(id);
    if (!p || p.active === active) return;
    p.active = active;
    if (!this.near80(p.rest)) { p.anim = 0; return; }
    if (!active) {
      p.anim = 1; p.t = 0; p.by = by >= 0 ? by : this.nearestKart(p.rest);
      const v = this.o.view(p.by);
      if (p.kind === 'guli') {
        const dir = v ? U.subVectors(v.root.position, p.rest).normalize() : U.set(0, 1, 0);
        this.o.burst?.('guli_collect', p.rest.clone(), { kart: p.by, color: '#35D0C0', dir: dir.clone() });
      } else this.o.burst?.('tingkat_collect', p.rest.clone(), { kart: p.by, scale: p.double ? 1.3 : 1, color: '#2BB58F' });
    } else {
      if (p.kind === 'tingkat' && p.anim === 1) { p.anim = 3; p.t = 0; } else { p.anim = 2; p.t = 0; }
      this.o.burst?.(`${p.kind}_respawn`, p.rest.clone(), { scale: p.double ? 1.3 : 1 });
    }
  }
  removePickup(id: number, by = -1) {
    const p = this.byId.get(id);
    if (!p) return;
    if (p.active) this.setPickup(id, false, by);
    p.removed = true;
    this.byId.delete(id);
  }
  private near80(p: THREE.Vector3) { return this.frame > 0 && p.distanceToSquared(this.cam) < 100 * 100; }
  private nearestKart(p: THREE.Vector3) {
    let best = -1, bd = 16;
    for (let i = 0; i < Math.max(12, this.o.feed.karts.length); i++) {
      const v = this.o.view(i); if (!v) continue;
      const d = v.root.position.distanceToSquared(p);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  private drawPickups(dt: number) {
    const far = 160 * 160, night = this.light.night;
    const overcast = hasRenderSky() ? liveEnv()?.overcast ?? 0 : 0;
    const castW = (1 - 0.7 * night) * (1 - 0.6 * overcast);
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.removed && !p.anim) { this.pickups.splice(i, 1); continue; }
      if (!p.anim && (!p.active || p.rest.distanceToSquared(this.cam) > far)) continue;
      p.t += dt;
      const s = this.reset(p.seed), t = this.time + p.seed * 10, guli = p.kind === 'guli';
      const model = itemGeometry(p.key, 1), half = halfOf(model);
      let sc = 1, yaw = p.yaw, ring = 1, lift = 0, rock = 0;
      p.pos.copy(p.rest);
      if (!p.grounded) { p.pos.y += Math.sin(t * 2.2) * (guli ? 0.05 : 0.08); yaw += t * (guli ? 1.3 : 0.9); }
      if (p.anim === 1) {
        const v = this.o.view(p.by);
        if (guli) {
          const u = p.t / 0.32;
          if (u >= 1) { p.anim = 0; continue; }
          if (v) p.pos.lerp(T.copy(v.root.position).setY(v.root.position.y + 0.9), u * u);
          p.pos.y += Math.sin(u * Math.PI) * 0.4;
          sc = u < 0.25 ? 1 + u * 1.2 : 1.3 * (1 - (u - 0.25) / 0.75); s.glow = 1 + u * 3; yaw += u * 6; ring = 1 - u;
        } else {
          // The tiers spring apart beside the kart and drop away.
          const u = p.t / 0.45;
          if (u >= 1) { p.anim = 0; continue; }
          s.open = 1.8 * backOut(u * 3); s.glow = 1 + 1.2 * (1 - u); yaw += u * 1.5; rock = 0.25 * u;
          lift = Math.sin(Math.min(1, u * 1.4) * Math.PI) * 0.25;
          if (v) {
            U.set(1, 0, 0).applyQuaternion(v.root.quaternion);
            const side = T.subVectors(p.rest, v.root.position).dot(U) < 0 ? -1 : 1;
            T.copy(v.root.position).addScaledVector(U, side * 1.15); T.y = v.root.position.y + half * 0.8;
            p.pos.lerp(T, sstep(0, 0.35, u));
          }
          sc = (1 - 0.2 * sstep(0, 0.3, u)) * (1 - sstep(0.55, 1, u)); ring = 1 - sstep(0, 0.3, u);
        }
      } else if (p.anim === 2) {
        // Set down from just above the road with one small bounce.
        const D = guli ? 0.45 : 0.55, u = p.t / D;
        if (u >= 1) p.anim = 0;
        else {
          sc = sstep(0, 0.35, u); s.glow = 1 + (1 - u) * 1.5;
          lift = u < 0.6 ? 0.5 * (1 - (u / 0.6) ** 2) : Math.sin(((u - 0.6) / 0.4) * Math.PI) * (guli ? 0.08 : 0.04);
          if (!guli) s.open = 0.5 * (1 - sstep(0.4, 0.75, u));
        }
      } else if (p.anim === 3) {
        // Quick reuse: the lid settles shut in place.
        const u = p.t / 0.4;
        if (u >= 1) p.anim = 0;
        else { s.open = 1 - sstep(0.1, 0.7, u); s.glow = 1 + (1 - u); }
      }
      sc *= this.nearCam(p.pos, guli ? 0.6 : 1);
      if (sc < 0.03) continue;
      if (guli && model.film) Q.setFromAxisAngle(Y, yaw);
      else if (guli) Q.setFromEuler(E.set(0.25 + p.seed * 0.3, yaw, 0.2));
      else {
        Q.copy(p.tilt).multiply(Q2.setFromEuler(E.set(rock, yaw, 0)));
        // Scale about the foot so a shrinking carrier stays on the road.
        if (p.grounded && p.anim !== 1) p.pos.addScaledVector(p.up, half * (sc - 1));
      }
      p.pos.y += lift;
      if (p.grounded) s.extra = half;
      if (!this.draw(p.key, p.pos, Q, sc)) continue;
      const d2 = p.pos.distanceToSquared(this.cam);
      if (d2 > 120 * 120 || !p.solid) continue;
      if (p.wet && guli) continue;
      if (p.wet) { const w = (p.double ? 2.3 : 2) * 1.4; this.decal(DECAL.ring, p.rest.x, p.groundY, p.rest.z, w, w, JADE, 0.26 * ring, 0, 1, p.seed); continue; }
      const [R, H] = model.solid.userData.body as [number, number];
      const gap = Math.max(0, T.subVectors(p.pos, p.foot).dot(p.up) - half * sc);
      const fade = ring * (1 - sstep(100 * 100, 120 * 120, d2));
      // A faint pool of light marks pickups as collectible from afar and after dark.
      const cue = (guli ? 0.05 : 0.07) * sstep(12 * 12, 45 * 45, d2) + night * (guli ? 0.06 : 0.14);
      this.ground.add(p.foot, p.up, this.light.sunDir, R * sc, H * sc, gap, guli, fade, castW, cue * (0.85 + 0.15 * Math.sin(t * 2.5)), guli ? (model.film ? JADE : AMBER) : WARM, guli ? 1 : 0);
    }
  }

  /** Scale that clears anything passing between the followed kart and the camera, or close to the lens. */
  private nearCam(p: THREE.Vector3, k = 1): number {
    const d = p.distanceTo(this.cam);
    let s = sstep(1.5 * k, 3.4 * k, d);
    if (this.leadD > 1.5 && d < this.leadD + 0.5 && !this.cullOff) {
      U.subVectors(p, this.cam);
      const along = U.dot(this.leadAx);
      if (along < this.leadD) {
        const off = Math.sqrt(Math.max(0, d * d - along * along)) / Math.max(0.5, along) * this.leadD;
        s = Math.min(s, lerp(sstep(1.3 * k, 2.3 * k, off), 1, sstep(this.leadD * 0.5, this.leadD * 0.85, along)));
      }
    }
    return s;
  }
  private leadD = 0;
  private leadAx = new THREE.Vector3();

  // ---------- live entities ----------
  entity(id: number): ItemEntityView | undefined { const l = this.live.get(id); return l ? (l.item === 'durian_trap' || l.item === 'tow_line' ? { id: l.id, item: l.item, phase: l.phase, pos: l.out, heading: l.heading, visible: l.visible } : l) : undefined; }
  held(kart: number, i: number): THREE.Vector3 | undefined { const k = this.karts[kart]; return k && i < k.n ? k.pos[i] : undefined; }

  private onEvent(e: ItemEvt) {
    const l = this.live.get(e.entity);
    if ((e.type === 'expired' || e.type === 'destroyed') && l) l.gentle = e.reason === 'time' || e.reason === 'cap' || e.reason === 'void' || e.reason === 'targetGone' || e.reason === 'absorbed';
    if (e.type === 'blocked') {
      const k = this.karts[e.racer];
      if (k && (e.by === 'chope_lane' || k.guard > 0)) k.flare = 1;
    }
  }

  private updateLive(dt: number, alpha: number) {
    const ents = this.o.feed.entities, tick = this.o.tick ?? 0;
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      if (e.kind === 'burst') continue;
      const key = modelKey(e.item);
      if (!key) continue;
      let l = this.live.get(e.id);
      const back = tick * (1 - alpha);
      T.set(e.pos.x - e.vel.x * back, e.pos.y - e.vel.y * back, e.pos.z - e.vel.z * back);
      if (!l || l.dying >= 0) {
        l = { id: e.id, item: key, phase: e.phase, pos: T.clone(), heading: e.heading, visible: false, e, vel: new THREE.Vector3(), err: new THREE.Vector3(), start: T.clone(), rot: new THREE.Quaternion(), seen: 0, phaseAge: 0, squash: 0, bank: 0, open: 0, bounces: e.bounces, dying: -1, gentle: false, ground: this.o.ground(e.pos) ?? e.pos.y - 0.45, seed: seed01(e.id + 7), snapped: false, landed: e.age > 1.5, out: T.clone(), dock: new THREE.Vector3(), dockSet: false, up: new THREE.Vector3(0, 1, 0), solid: true };
        this.seat(l, e.landing ?? e.pos);
        l.rot.setFromEuler(E.set(l.seed * 6, l.seed * 3, 0));
        this.live.set(e.id, l);
      }
      l.seen = this.frame; l.e = e;
      if (l.phase !== e.phase) {
        if (l.item === 'durian_trap' || l.item === 'ice_kacang') { l.squash = 1; l.ground = this.o.ground(e.landing ?? e.pos) ?? l.ground; }
        l.phase = e.phase; l.phaseAge = 0;
      } else if (e.phase === 'rest' && l.phaseAge === 0 && e.age < 0.1 && l.item === 'durian_trap') l.squash = 1;
      l.phaseAge += dt;
      if (e.bounces > l.bounces) { l.squash = 1; l.bounces = e.bounces; }
      // Riders track courses with occasional snaps; ease those out.
      if (dt > 0 && (e.kind === 'hunter' || e.kind === 'seeker')) {
        U.subVectors(l.pos, l.err).addScaledVector(l.vel, dt).sub(T);
        const jump = U.length();
        if (jump > 1 + Math.max(l.vel.length(), Math.hypot(e.vel.x, e.vel.z)) * dt * 0.5 && jump < 15) l.err.add(U);
        l.err.multiplyScalar(Math.exp(-8 * dt));
      }
      P0.copy(l.pos);
      l.pos.copy(T).add(l.err);
      l.vel.set(e.vel.x, e.vel.y, e.vel.z);
      const turn = dt > 0 ? wrapAngle(e.heading - l.heading) / dt : 0;
      l.heading = l.item === 'takraw_ball' ? e.heading : lerpAngle(l.heading, e.heading, 1 - Math.exp(-12 * dt));
      l.bank = damp(l.bank, clamp(turn * 0.35, -0.8, 0.8), 6, dt);
      this.drawLive(l, dt, P0);
    }
    for (const l of this.live.values()) {
      if (l.seen === this.frame) continue;
      l.dying = Math.max(0, l.dying) + dt;
      const D = !l.visible ? 0 : l.gentle ? 0.3 : l.item === 'durian_trap' ? 1.3 : l.item === 'homing_kite' ? 1.1 : 0;
      if (l.dying >= D) { this.live.delete(l.id); continue; }
      this.drawDying(l, l.dying / D, dt);
    }
  }

  private groundUnder(l: Live, lift: number) {
    if (l.e.phase === 'rest' && l.snapped) return l.ground;
    const g = this.o.ground(l.pos);
    l.solid = g !== null && l.pos.y - g < lift + 1.2;
    l.ground = l.solid ? g! : l.pos.y - lift;
    l.snapped = l.e.phase === 'rest';
    if (l.solid && (l.snapped || (this.frame + l.id) % 8 === 0)) this.seat(l, l.pos);
    return l.ground;
  }

  private seat(l: Live, p: Vec3) {
    const n = this.o.site?.(p)?.normal;
    if (n && n.y > 0.7) l.up.set(n.x, n.y, n.z).normalize(); else l.up.copy(Y);
  }

  private foot(key: string): Footing { return footing(key, this.pair(key).near.model); }

  /** Contact and cast shadow of a live item whose centre is `p`, over road at height `g`. */
  private shadow(f: Footing, p: THREE.Vector3, g: number, sc: number, up = Y) {
    const d2 = p.distanceToSquared(this.cam);
    if (d2 > 80 * 80 || sc < 0.05) return;
    const gap = Math.max(0, p.y - g - f.drop * sc);
    this.ground.add(FOOT.set(p.x, g, p.z), up, this.light.sunDir, f.R * sc, f.H * sc, gap, f.ball, f.weight * (1 - sstep(60 * 60, 80 * 80, d2)), this.castW, 0, OCHRE, 0);
  }

  private drawLive(l: Live, dt: number, prev: THREE.Vector3) {
    const e = l.e, s = this.reset(l.seed);
    let sc = 0.5 + 0.5 * sstep(0, 0.12, e.age);
    l.squash = Math.max(0, l.squash - dt * 4);
    P.copy(l.pos);
    switch (l.item) {
      case 'takraw_ball': {
        const g = this.groundUnder(l, 0.45), f = this.foot(l.item);
        // Rattan is stiff: a bounce off a wall lifts it only briefly.
        P.y = g + f.drop * sc + Math.sin(Math.PI * l.squash) * 0.12;
        U.subVectors(l.pos, prev).setY(0);
        const d = U.length();
        if (d > 1e-4 && d < 10) l.rot.premultiply(Q2.setFromAxisAngle(T.crossVectors(Y, U.divideScalar(d)), Math.min(d / 0.4, dt * 28)));
        if (l.solid) s.off = P.y - g;
        l.visible = this.draw(l.item, P, l.rot, sc);
        if (l.visible && l.solid) this.shadow(f, P, g, sc, l.up);
        break;
      }
      case 'homing_kite': {
        const dive = e.phase === 'chase' ? 1 : 0;
        l.open = damp(l.open, dive, 5, dt);
        P.y += Math.sin(this.time * 5 + l.seed * 9) * 0.08;
        s.motion = 1; s.extra = -l.bank * 0.6;
        kiteQuat(Q, l.heading, lerp(0.8, 1.15, l.open) + Math.sin(this.time * 3.1) * 0.05, l.bank + Math.sin(this.time * 4 + l.seed) * 0.08);
        l.rot.copy(Q);
        l.visible = this.draw(l.item, P, Q, sc);
        const g = this.o.ground(l.pos);
        if (g !== null) {
          l.ground = g;
          // Nearby the shadow map draws the kite's own outline.
          if (l.visible && (!this.shadows || P.distanceTo(this.cam) >= this.near)) this.shadow(KITE_FOOT, P, g, sc);
        }
        break;
      }
      case 'durian_trap': {
        const f = this.foot(l.item), rest = f.drop;
        if (e.phase === 'lob' && e.landing) {
          // Durians never fly: fall from low above the landing spot instead of arcing through the air.
          const L = e.landing, u = clamp(e.phaseT, 0, 1), g = L.y;
          const dx = L.x - l.start.x, dz = L.z - l.start.z, short = dx * dx + dz * dz < 36;
          l.ground = g; l.solid = true;
          if (short) {
            P.set(lerp(l.start.x, L.x, u), g + rest + Math.max(0, l.start.y - (g + rest)) * (1 - u * u), lerp(l.start.z, L.z, u));
          } else {
            sc = sstep(0.3, 0.45, u);
            P.set(L.x, g + rest + 1.6 * (1 - u * u), L.z);
          }
          l.vel.set(0, 0, 0);
        } else {
          P.y = this.groundUnder(l, 0.45) + rest * sc;
        }
        if (e.phase !== 'lob' && !l.landed) { l.landed = true; if (P.distanceToSquared(this.cam) < 3600) this.o.burst?.('durian_land', new THREE.Vector3(P.x, l.ground, P.z), { scale: 1, item: 'durian_trap' }); }
        l.out.copy(P);
        // A heavy fruit rocks once on its thorns and stops.
        Q.setFromUnitVectors(Y, l.up).multiply(Q2.setFromEuler(E.set(settle(l.squash) * 0.12, l.seed * 6.28, 0)));
        l.rot.copy(Q);
        if (l.solid) s.off = P.y - l.ground;
        l.visible = this.draw(l.item, P, Q, sc);
        if (l.visible && l.solid) this.shadow(f, P, l.ground, sc, l.up);
        if (l.visible && e.phase === 'rest') {
          const d = P.distanceTo(this.cam), fade = sstep(0, 0.15, l.phaseAge) * (1 - sstep(90, 130, d));
          // Absent up close by day, where the fruit itself reads; stronger and wider far off and after dark.
          const farK = sstep(7, 35, d), w = clamp(e.radius, 0.6, 1.2) * 2.8 * (1 + 0.8 * sstep(10, 70, d));
          const a = lerp(0.0, 0.8, farK) + 0.35 * this.light.night;
          if (a * fade > 0.01) this.decal(DECAL.hazard, P.x, l.ground, P.z, w, w, OCHRE, a * fade, 0, l.seed);
        }
        break;
      }
      case 'ice_kacang': {
        const f = this.foot(l.item);
        if (e.phase === 'lob') {
          Q.setFromEuler(E.set(-0.5 * Math.sin(e.phaseT * Math.PI), e.heading + e.age * 3, 0));
          l.visible = this.draw(l.item, P, Q, sc * 1.1);
          const g = l.visible ? this.o.ground(P) : null;
          if (g !== null && P.y - g < 6) this.shadow(f, P, g, sc * 1.1);
        } else {
          const g = this.groundUnder(l, 0.5), w = e.phase === 'windup' ? e.phaseT : 0, k = 1.2;
          const wob = Math.sin(l.phaseAge * (8 + w * 14)) * (0.015 + 0.06 * w) + settle(l.squash) * 0.08;
          const pulse = 1 + Math.max(0, Math.sin(l.phaseAge * 12)) * 0.04 * w, sy = (k / pulse) * (1 - 0.06 * l.squash);
          P.y = g + f.drop * sy;
          // Rock about the foot of the bowl.
          Q.setFromUnitVectors(Y, l.up).multiply(Q2.setFromEuler(E.set(wob, l.seed * 6, wob * 0.7)));
          P.addScaledVector(U.set(0, 1, 0).applyQuaternion(Q), f.drop * sy).addScaledVector(l.up, -f.drop * sy);
          l.visible = this.draw(l.item, P, Q, k * pulse, sy, k * pulse);
          if (l.visible && l.solid) this.shadow(f, P, g, k, l.up);
        }
        break;
      }
      case 'sky_toll': {
        const ph = e.phase, want = ph === 'windup' || ph === 'strike' ? 1 : 0;
        l.open = clamp(l.open + Math.sign(want - l.open) * dt * (want ? 1.6 : 2.2), 0, 1);
        s.open = l.open;
        let pitch = ph === 'track' ? -0.18 : 0;
        if (ph === 'strike') { const k = Math.sin(clamp(e.phaseT, 0, 1) * Math.PI); P.y -= k * 0.8; pitch = k * 0.15; s.glow = 2; }
        if (ph === 'windup') { P.y += Math.sin(this.time * 3) * 0.12; s.glow = 1 + 0.5 * Math.sin(this.time * (8 + e.phaseT * 20)); }
        if (ph === 'fade') { pitch = 0.3 * e.phaseT; sc *= 1 - sstep(0.6, 1, e.phaseT); }
        Q.setFromEuler(E.set(pitch, l.heading, l.bank * 0.7));
        l.visible = this.draw(l.item, P, Q, sc);
        if (ph === 'windup' && e.landing) {
          const w = lerp(7, 3.4, sstep(0, 1, e.phaseT));
          const v = this.o.view(e.target);
          const at = v && e.phaseT < 0.85 && v.root.position.distanceToSquared(T2.copy(e.landing)) < 9 ? v.root.position : e.landing;
          this.decal(DECAL.box, at.x, at.y, at.z, w, w * 1.15, CRIMSON, 0.7 * sstep(0, 0.1, e.phaseT), l.heading, e.phaseT);
        }
        break;
      }
      case 'tow_line': {
        const own = e.owner >= 0 ? this.o.view(e.owner) : undefined, tgt = e.target >= 0 ? this.o.view(e.target) : undefined;
        if (!own && !e.anchor) break;
        if (own && !l.dockSet) {
          // Tow eye on the nose, on the corner facing the target so the line clears the driver.
          const hl = own.anchors.headlights, z = hl.length ? Math.min(...hl.map((h) => h[2])) : -0.95;
          U.copy(tgt ? tgt.root.position : P).sub(own.root.position).applyQuaternion(Q2.copy(own.root.quaternion).invert());
          l.dock.set((U.x >= 0 ? 1 : -1) * 0.42, 0.4, Math.min(-0.8, z) - 0.04);
          l.dockSet = true;
        }
        const A = own ? own.toWorld(l.dock, A0) : A0.copy(e.anchor!);
        const taut = e.phase === 'chase' || e.phase === 'track';
        if (tgt && (taut || (e.phase === 'fade' && l.open > 0))) {
          const tz = tgt.anchors.taillights[0]?.[2] ?? 1;
          tgt.toWorld(TAILP.set(0, 0.45, tz + 0.34), P);
          l.open = 1;
        } else if (tgt && e.phase === 'fly') P.lerp(tgt.toWorld(TAILP.set(0, 0.45, (tgt.anchors.taillights[0]?.[2] ?? 1) + 0.34), T2), sstep(0.3, 1, e.phaseT));
        const fadeK = e.phase === 'fade' ? 1 - e.phaseT : 1;
        if (e.phase === 'fade') P.lerp(A, sstep(0.15, 1, e.phaseT));
        T2.subVectors(P, A);
        const len = T2.length();
        if (len < 0.5) break;
        F.setFromUnitVectors(ZAX, T2.divideScalar(len));
        // Stop the line at the fender's eye.
        const rope = Math.max(0.1, len - 0.32 * Math.min(1, len / 2));
        s.extra = rope; s.motion = taut ? 1 : 0; s.open = e.phase === 'fade' ? 0.5 * sstep(0, 0.3, e.phaseT) : 0;
        const rb = this.pair('@rope'), thick = Math.max(0.05, Math.min(1, fadeK * 1.5));
        const near = Math.min(A.distanceToSquared(this.cam), P.distanceToSquared(this.cam));
        if (near < 200 * 200) (near < 625 ? rb.near : rb.far).add(M.compose(A, F, S.set(thick, thick, rope)), s);
        s.open = 0; s.motion = 0; s.extra = 0;
        Q.copy(F).multiply(Q2.setFromAxisAngle(XAX, -Math.PI / 2)).multiply(Q2.setFromAxisAngle(Y, this.time * (taut ? 1 : 12)));
        l.out.copy(P);
        l.visible = this.draw('@fender', P, Q, sc * Math.min(1, fadeK * 2));
        break;
      }
      default: {
        Q.setFromAxisAngle(Y, l.heading);
        l.visible = this.draw(l.item, P, Q, sc);
      }
    }
  }

  private drawDying(l: Live, u: number, dt: number) {
    const s = this.reset(l.seed);
    if (l.item === 'durian_trap') {
      P.copy(l.out);
      const f = this.foot(l.item);
      if (l.gentle) {
        P.y = l.ground + f.drop * (1 - u);
        if (this.draw(l.item, P, l.rot, 1 - u) && l.solid) this.shadow(f, P, l.ground, 1 - u, l.up);
        return;
      }
      s.brk = backOut(u * 4);
      const sc = 1 - sstep(0.7, 1, u);
      P.y = l.ground + f.drop - sstep(0.6, 1, u) * 0.3;
      if (this.draw(l.item, P, l.rot, Math.max(sc, 0.01)) && l.solid) this.shadow(f, P, l.ground, sc, l.up);
      return;
    }
    if (l.gentle) { this.draw(l.item, l.pos, l.rot, 1 - u); return; }
    // Kite snaps its wings shut and tumbles away.
    l.vel.multiplyScalar(Math.exp(-5 * dt));
    l.pos.addScaledVector(l.vel, dt * 0.3);
    l.pos.y = Math.max(l.ground + 0.1, l.pos.y + (1.6 - u * 5) * dt);
    if (u > 0.2) l.rot.multiply(Q2.setFromEuler(E.set(dt * 7, dt * 2, dt * 3)));
    s.brk = sstep(0, 0.25, u); s.motion = 0.3;
    this.draw(l.item, l.pos, l.rot, 1 - sstep(0.75, 1, u));
  }

  // ---------- per kart ----------
  private updateKarts(dt: number) {
    const ks = this.o.feed.karts;
    for (let i = 0; i < ks.length; i++) {
      const K = ks[i], v = this.o.view(i);
      if (!v || !K) continue;
      let show: ItemEff | undefined, guard: ItemEff | undefined;
      for (let j = 0; j < K.effects.length; j++) { const f = K.effects[j]; if (f.kind === 'invincible') show = f; else if (f.kind === 'guard') guard = f; }
      const held = K.held && K.heldCount > 0 ? modelKey(itemFamily(K.held)) : null;
      let k = this.karts[i];
      if (!k) {
        if (!held && !show && !guard) continue;
        const col = v.livery;
        k = this.karts[i] = { held: null, n: 0, pos: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], yaw: 0, born: 0, roll: 0, show: 0, guard: 0, flare: 0, tintA: new THREE.Color(col.primary), tintB: new THREE.Color(col.secondary === col.primary ? col.trim : col.secondary), light: null, hadShow: false, prev: v.root.position.clone(), quat: new THREE.Quaternion(), lane: 0 };
      }
      const vp = v.root.position, dist = vp.distanceTo(this.cam);
      const moved = dt > 0 ? vp.distanceTo(k.prev) : 0;
      k.prev.copy(vp);
      T.copy(FWD).applyQuaternion(v.root.quaternion);
      const yaw = Math.atan2(-T.x, -T.z);
      const far = dist > 130 || !v.root.visible;
      // Trailing items.
      if (held) {
        const n = Math.min(3, K.heldCount), fresh = k.held !== held || moved > 8;
        if (fresh) { k.yaw = yaw; k.born = 0; }
        k.born += dt; k.held = held; k.n = n;
        k.yaw = lerpAngle(k.yaw, yaw, 1 - Math.exp(-14 * dt));
        k.roll += Math.min(moved / 0.4, dt * 24);
        const info = itemModelInfo(held)!, born = sstep(0, 0.15, k.born), kite = held === 'homing_kite';
        const f = kite ? KITE_FOOT : this.foot(held);
        // Only the followed kart adapts the simulation layout, to stay visible inside the frame.
        const mine = i === this.focus && dist < 12;
        const sn = Math.sin(k.yaw), cs = Math.cos(k.yaw);
        for (let c = 0; c < n; c++) {
          const out = k.pos[c], o = trailOffset(held as ItemFamily, c, n, OFF);
          let size = kite ? 0.85 : 1;
          if (mine) size = heldLayout(kite, c, n, info.sizeM, o);
          let h = kite ? o.height + Math.sin(this.time * 4 + c) * 0.04 : f.drop * size * born;
          out.set(vp.x - sn * o.forward - cs * o.left, vp.y + h, vp.z - cs * o.forward + sn * o.left);
          let road = false;
          if (dist < 60 && !v.state.airborne) {
            const g = this.o.ground(U.set(out.x, vp.y + 1, out.z));
            if (g !== null && Math.abs(g - vp.y) < 1.5) { road = true; if (kite) h = out.y - g; else out.y = g + h; }
          }
          if (far) continue;
          const s = this.reset(i * 0.37 + c), off = c - (n - 1) / 2;
          if (kite) {
            s.motion = 0.4 + 0.6 * Math.min(1, v.state.speed01);             s.extra = Math.sin(this.time * 2.3 + c) * 0.2;
            kiteQuat(Q, k.yaw - off * 0.35 - (mine && n === 1 ? 0.2 : 0), mine ? 1.22 : 1.05, v.state.lean * 0.3 + off * -0.25);
          }
          else if (held === 'takraw_ball') Q.setFromEuler(E.set(-k.roll, k.yaw, c));
          else Q.setFromEuler(E.set(0, k.yaw + c * 2, Math.sin(this.time * 13 + c) * 0.025 * Math.min(1, v.state.speed01)));
          if (road && !kite) s.off = Math.max(h, 0.01);
          if (this.draw(held, out, Q, born * size) && road && (!kite || !this.shadows)) this.shadow(f, out, out.y - h, born * size, U.set(0, 1, 0).applyQuaternion(v.root.quaternion));
        }
      } else { k.held = null; k.n = 0; }

      // Showtime.
      k.show = damp(k.show, show ? 1 : 0, show ? 4 : 8, dt);
      if (k.show < 0.02 && !show) k.show = 0;
      if (k.show > 0) {
        if (!far) {
          const s = this.reset(i * 0.5), rem = show ? show.time : 0;
          s.open = show ? sstep(0, 0.7, Math.max(0, show.total - show.time)) : 1;
          s.off = show ? (rem < 1.5 ? clamp(1 - rem / 1.5, 0.001, 1) : 0) : 1;
          s.chase = this.time * 1.2; s.motion = Math.min(1, v.state.speed01); s.tintA = k.tintA; s.tintB = k.tintB;
          v.toWorld(ZERO, P);
          k.quat.slerp(v.root.quaternion, k.hadShow ? 1 - Math.exp(-14 * dt) : 1);
          this.draw('@festoons', P, k.quat, show ? 1 : k.show);
          const lvl = k.show * (1 - s.off * 0.7);
          // Bulb light on the road shows mainly after dark.
          this.decal(DECAL.pool, vp.x, vp.y, vp.z, 6, 7, WARM, lerp(0.15, 0.45, this.light.night) * lvl, yaw);
        }
        if (i === this.focus || dist < 40) {
          k.light ??= movingLight(vp, { color: 0xffb860, intensity: 8, range: 8 });
          if (k.light) { k.light.position.x = vp.x; k.light.position.y = vp.y + 1.8; k.light.position.z = vp.z; k.light.intensity = 8 * k.show; }
        }
      } else if (k.light) { k.light.release(); k.light = null; }
      k.hadShow = k.show > 0;

      // Chope lane.
      k.guard = clamp(k.guard + (guard ? dt * 3.5 : -dt * 4), 0, 1);
      k.flare = Math.max(0, k.flare - dt * 3);
      if (k.guard > 0 && !far) {
        const s = this.reset(i), age = guard ? guard.total - guard.time : 1;
        // The lane follows the simulation heading, without visual drift yaw.
        const hd = v.state.kart?.heading ?? yaw;
        k.lane = k.guard <= dt * 3.5 + 1e-6 || moved > 8 ? hd : lerpAngle(k.lane, hd, 1 - Math.exp(-20 * dt));
        const mid = (LANE.behind - LANE.ahead) / 2, sn = Math.sin(k.lane), cs = Math.cos(k.lane);
        const gy = v.state.kart?.groundY !== undefined && v.state.airborne && vp.y - v.state.kart.groundY < 3 ? v.state.kart.groundY : vp.y;
        T.set(vp.x + sn * mid, gy, vp.z + cs * mid);
        U.set(0, 1, 0).applyQuaternion(v.root.quaternion);
        Q.setFromUnitVectors(Y, U).multiply(Q2.setFromAxisAngle(Y, k.lane));
        M.compose(T.setY(gy + 0.05), Q, S.set(LANE.half * 2, 1, LANE.ahead + LANE.behind));
        const warn = guard && guard.time < 1 ? 0.72 + 0.28 * Math.cos((1 - guard.time) * Math.PI * 3) : 1;
        const strength = guard ? 0.55 + 0.15 * clamp(guard.count, 0, 3) : 0.6;
        this.decals.add(DECAL.lane, M, SKY, strength * 0.8 * warn, k.guard * 1.1 - 0.05, -mid, k.flare);
        const drop = clamp(age / 0.15, 0, 1), bounce = age > 0.15 ? Math.exp(-(age - 0.15) * 14) * Math.abs(Math.sin((age - 0.15) * 20)) * 0.05 : 0;
        // Parked off-centre so it stays clear of the driver's view.
        const ahead = LANE.ahead - 1.0, side = LANE.half - 0.8, f = this.foot('chope_lane');
        P.set(vp.x - sn * ahead + cs * side, gy, vp.z - cs * ahead - sn * side);
        const road = v.state.airborne ? null : this.o.ground(P), y0 = road !== null && Math.abs(road - gy) < 1 ? road : gy;
        s.motion = 0.3 + 0.5 * Math.min(1, v.state.speed01);
        const sq = age > 0.15 && age < 0.27 ? 0.12 * Math.sin(((age - 0.15) / 0.12) * Math.PI) : 0, g = 1.2 * (guard ? 1 : k.guard);
        P.y = y0 + f.drop * g * (1 - sq) + (1 - drop * drop) * 1.2 + bounce;
        if (this.draw('chope_lane', P, Q, g * (1 + sq * 0.2), g * (1 - sq), g * (1 + sq * 0.2)) && road !== null) this.shadow(f, P, y0, g, U.set(0, 1, 0).applyQuaternion(v.root.quaternion));
      }
    }
  }

  update(dt: number, t: number, camera: THREE.Camera, alpha = 1) {
    this.frame++; this.time = t;
    syncItemLook(t, this.o.env.env);
    camera.updateMatrixWorld();
    this.cam.setFromMatrixPosition(camera.matrixWorld);
    frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const lead = this.focus >= 0 ? this.o.view(this.focus) : undefined;
    this.leadD = 0;
    if (lead) { this.leadAx.subVectors(lead.root.position, this.cam).y += 0.6; const d = this.leadAx.length(); if (d < 12 && d > 0.5) { this.leadD = d; this.leadAx.divideScalar(d); } }
    for (const b of this.batches.values()) b.near.count = b.far.count = 0;
    this.decals.count = 0; this.ground.count = 0;
    readLightInfo(this.o.env.env ?? DEFAULT_ENV, this.light);
    pickupSun.value.copy(this.light.sunDir);
    this.castW = (1 - 0.7 * this.light.night) * (1 - 0.6 * (hasRenderSky() ? liveEnv()?.overcast ?? 0 : 0));
    this.updateKarts(dt);
    this.updateLive(dt, alpha);
    this.drawPickups(dt);
    for (const b of this.batches.values()) { b.near.flush(); b.far.flush(); }
    this.decals.flush(); this.ground.flush();
  }

  stats() {
    let draws = 0, tris = 0, inst = 0;
    for (const b of this.batches.values()) for (const x of [b.near, b.far]) if (x.count) { draws += x.film ? 2 : 1; tris += x.count * x.model.tris; inst += x.count; }
    if (this.decals.count) { draws++; tris += this.decals.count * 2; }
    if (this.ground.count) { draws++; tris += this.ground.count * 2; }
    return { draws, triangles: tris, instances: inst };
  }

  dispose() {
    this.off();
    for (const k of this.karts) k?.light?.release();
    for (const b of this.batches.values()) { b.near.dispose(); b.far.dispose(); }
    this.batches.clear(); this.decals.dispose(); this.ground.dispose(); this.root.removeFromParent();
  }
}

/** Rewrites a trailed offset for the followed kart; returns the scale. The chase camera sits about 5 m back. */
export function heldLayout(kite: boolean, c: number, n: number, sizeM: number, o: { forward: number; left: number; height: number }): number {
  const off = c - (n - 1) / 2;
  if (kite) {
    o.height = 0.55;
    if (n === 1) { o.left = -1.0; o.forward = -1.35; return 0.7; }
    o.left = off * (n === 2 ? 2.3 : 1.35); o.forward = Math.abs(off) > 0.1 ? -1.25 : -1.9;
    return 0.65;
  }
  const sc = (n === 1 ? 0.56 : 0.48) / sizeM;
  o.height = (sizeM * sc) / 2;
  if (n === 1) { o.forward = -1.3; o.left = -0.95; }
  else { o.left = [0, -0.95, 0.95][c]; if (n === 2) o.left = off * 1.9; o.forward = c || n === 2 ? -1.3 : -1.65; }
  return sc;
}

/** Kite in flight: `tilt` leans the nose forward so the tails stream behind. */
function kiteQuat(q: THREE.Quaternion, heading: number, tilt: number, bank: number) {
  q.setFromEuler(E.set(-tilt, heading, bank, 'YZX'));
  E.order = 'YXZ';
  return q;
}

/** Live items that roll or rest on the road and take their shadow from the ground catcher. */
const ON_ROAD = new Set(['takraw_ball', 'durian_trap', 'ice_kacang', 'chope_lane']);
const KITE_FOOT: Footing = { drop: 0.1, R: 0.35, H: 0.1, ball: false, weight: 0.8 };
const FOOT = new THREE.Vector3();
const halfOf = (g: KitResult): number => g.solid.userData.half ?? g.size.y / 2;
const DEFAULT_ENV = { night: 0, sunDir: { x: 0.55, y: 0.75, z: -0.45 } };
const P0 = new THREE.Vector3(), T2 = new THREE.Vector3(), A0 = new THREE.Vector3(), F = new THREE.Quaternion();
const ZAX = new THREE.Vector3(0, 0, 1), XAX = new THREE.Vector3(1, 0, 0), ZERO = new THREE.Vector3();
const TAILP = new THREE.Vector3(0, 0.6, 1.15);
