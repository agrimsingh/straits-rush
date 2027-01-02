/** Pickups, live items, carried items and their effects. */
import * as THREE from 'three';
import { clamp, damp, lerp, lerpAngle, wrapAngle, type Vec3 } from '../../core/math';
import { GUARD_LANE, trailOffset } from '../../sim/items/geometry';
import type { ItemFamily } from '../../sim/items/types';
import { SIM_DT, type SimEntity } from '../../sim/types';
import { ITEMS, itemFamily } from '../../vehicles/core/catalog';
import type { ItemEff, ItemEnt, ItemEvt, ItemFeed, ItemPhase } from '../../vehicles/core/items';
import type { ItemMeta } from './format';
import { FX, type Fx } from './fx';
import { itemMaterial, type Shared } from './material';
import { itemGeometry, type Model } from './models';
import type { PhoneVehicle } from './vehicle';

const C = (h: number | string, k = 1) => new THREE.Color(h).multiplyScalar(k);
const BLACK = C(0), JADE = C(0x35d0c0), BOX = C(0x2bb58f), WARM = C(0xffb050), POOL = C(0xffcf9a), SKY = C(0x52aeff), RED = C(0xff2010, 1.6), OCHRE = C(0xffb838), ICE = C(0x8fdcff), FROST = C(0xd8f0ff), ODOUR = C(0xa8b040), DUST = C(0x9a9088), WHITE = C(0xffffff), CARAMEL = C(0xff9a40);
const TINT: Record<string, THREE.Color> = {};
for (const i of ITEMS) TINT[i.id] = C(i.iconColor ?? i.color ?? '#ffc860');
const tint = (id: string | null) => (id && TINT[id]) || WARM;
const GENTLE = new Set(['time', 'cap', 'void', 'targetGone', 'absorbed', 'arrived']);

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const P = new THREE.Vector3(), S = new THREE.Vector3(), T = new THREE.Vector3(), U = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0);
const frustum = new THREE.Frustum(), sphere = new THREE.Sphere(), OFF = { forward: 0, left: 0, height: 0 };
const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const seed01 = (i: number) => { const s = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return s - Math.floor(s); };

class Batch {
  readonly mesh: THREE.InstancedMesh;
  private inst: THREE.InstancedBufferAttribute;
  readonly tris: number;
  n = 0;
  fade = 0;
  constructor(m: Model<ItemMeta>, l: number, sh: Shared, readonly cap: number) {
    const lod = m.lods[l], g = itemGeometry({ pack: m.pack, lod });
    this.tris = lod.indices / 3;
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aInst', this.inst);
    this.mesh = new THREE.InstancedMesh(g, itemMaterial(sh, lod.origin, lod.scale, lod.morph !== undefined), cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false; this.mesh.name = `item-${m.meta.id}`;
  }
  add(m: THREE.Matrix4, morph: number, glow: number, seed: number, motion: number) {
    if (this.n >= this.cap) return;
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    this.inst.setXYZW(this.n++, morph, glow, (seed - Math.floor(seed)) + 2 * Math.round(clamp(this.fade, 0, 1) * 63), motion);
  }
  flush() {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (!this.n) return;
    const a = this.mesh.instanceMatrix;
    a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 16); a.needsUpdate = true;
    this.inst.clearUpdateRanges(); this.inst.addUpdateRange(0, this.n * 4); this.inst.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
interface Kind { meta: ItemMeta; near: Batch; far: Batch }

export interface Pickup { id: number; kind: 'guli' | 'tingkat'; pos: THREE.Vector3; groundY: number; active: boolean; double: boolean; grounded: boolean; e: SimEntity; rest: THREE.Vector3; solid: boolean; wet: boolean; yaw: number; seed: number; anim: number; t: number; by: number; key: string }
interface Live { id: number; item: string; phase: ItemPhase; pos: THREE.Vector3; out: THREE.Vector3; vel: THREE.Vector3; start: THREE.Vector3; rot: THREE.Quaternion; heading: number; visible: boolean; seen: number; age: number; squash: number; bank: number; open: number; bounces: number; dying: number; gentle: boolean; ground: number; solid: boolean; seed: number; landed: boolean; side: number; emit: number; burst: boolean }
interface Carried { held: string | null; n: number; pos: THREE.Vector3[]; yaw: number; born: number; roll: number; show: number; guard: number; flare: number; lane: number; kopi: number; frost: number; flash: number; prev: THREE.Vector3; emit: number }

export interface ItemHost {
  feed: ItemFeed;
  views: readonly (PhoneVehicle | undefined)[];
  focus: number;
  ground(p: Vec3): { y: number; surface?: string } | null;
  site(p: Vec3): { heading: number; air: boolean };
  /** Another system draws hit and pickup feedback. */
  shared: () => boolean;
  burst?(name: string, p: Vec3, o?: { scale?: number; kart?: number }): void;
}

const CAP: Record<string, [number, number]> = { guli: [96, 0], tingkat: [10, 40], tingkat3: [6, 24], sky_toll: [3, 0], '@festoons': [4, 0], '@rope': [4, 0], '@fender': [4, 0] };

export class PhoneItems {
  readonly root = new THREE.Group();
  readonly pickups: Pickup[] = [];
  private byId = new Map<number, Pickup>();
  private kinds = new Map<string, Kind>();
  private list: Batch[] = [];
  private live = new Map<number, Live>();
  private karts: Carried[] = [];
  private cam = new THREE.Vector3();
  private leadAx = new THREE.Vector3();
  private leadD = 0;
  private frame = 0; private time = 0; private night = 0;
  private off: () => void;
  private probe = { x: 0, y: 0, z: 0 };

  constructor(private h: ItemHost, models: Model<ItemMeta>[], sh: Shared, private fx: Fx) {
    this.root.name = 'items';
    for (const m of models) {
      const [a, b] = CAP[m.meta.id] ?? [20, 0];
      const near = new Batch(m, 0, sh, a), far = m.lods[1] && b ? new Batch(m, 1, sh, b) : near;
      this.kinds.set(m.meta.id, { meta: m.meta, near, far });
      this.list.push(near); this.root.add(near.mesh);
      if (far !== near) { this.list.push(far); this.root.add(far.mesh); }
    }
    for (let i = 0; i < h.feed.karts.length; i++) this.karts.push({ held: null, n: 0, pos: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], yaw: 0, born: 0, roll: 0, show: 0, guard: 0, flare: 0, lane: 0, kopi: 0, frost: 0, flash: 0, prev: new THREE.Vector3(), emit: 0 });
    this.off = h.feed.on((e) => this.event(e));
  }

  private ground(p: Vec3): number | null { this.probe.x = p.x; this.probe.y = p.y + 0.5; this.probe.z = p.z; return this.h.ground(this.probe)?.y ?? null; }
  private near(p: Vec3, r = 70) { const dx = p.x - this.cam.x, dy = p.y - this.cam.y, dz = p.z - this.cam.z; return dx * dx + dy * dy + dz * dz < r * r; }
  entity(id: number) { return this.live.get(id); }
  held(k: number, i: number) { const c = this.karts[k]; return c && i < c.n ? c.pos[i] : undefined; }

  private draw(key: string, p: THREE.Vector3, q: THREE.Quaternion, sx: number, sy = sx, sz = sx, morph = 0, glow = 1, seed = 0, motion = 0.3, fade = 0): boolean {
    if (sx <= 0.01) return false;
    const k = this.kinds.get(key);
    if (!k) return false;
    const d = p.distanceTo(this.cam), max = key === 'sky_toll' ? 300 : 140;
    if (d > max) return false;
    sphere.set(p, 4 * Math.max(sx, sy, sz));
    if (!frustum.intersectsSphere(sphere)) return false;
    const f = Math.min(1, (max - d) / (max * 0.1));
    const b = d < 22 ? k.near : k.far;
    b.fade = fade;
    b.add(M.compose(p, q, S.set(sx * f, sy * f, sz * f)), morph, glow, seed, motion);
    return true;
  }
  private shadow(x: number, y: number, z: number, r: number, a = 0.5) { this.fx.flat(FX.shadow, x, y, z, r * 2.6, r * 2.6, BLACK, a * (1 - 0.4 * this.night)); }

  // ---------- pickups ----------
  track(e: SimEntity) {
    if (this.byId.has(e.id)) return;
    const guli = e.type === 'coin' || e.type === 'guli', d = e.data ?? {};
    const dbl = !guli && !!(d.double ?? d.isDouble ?? (d.value === 2 || d.count === 2));
    const key = guli ? 'guli' : dbl ? 'tingkat3' : 'tingkat', half = this.kinds.get(key)?.meta.half ?? 0.5;
    this.probe.x = e.pos.x; this.probe.y = e.pos.y + 0.5; this.probe.z = e.pos.z;
    const g = this.h.ground(this.probe), site = this.h.site(e.pos);
    const solid = !!g && Number.isFinite(g.y) && e.pos.y - g.y <= 2.2 && e.pos.y - g.y >= -1, gy = solid ? g!.y : e.pos.y;
    const wet = solid && g!.surface === 'water', grounded = solid && !wet && !site.air, seed = seed01(e.id + 1);
    const hover = guli ? 0.85 : 1.1 + (dbl ? 0.12 : 0);
    const rest = new THREE.Vector3(e.pos.x, gy + (grounded ? half - 0.01 : hover), e.pos.z);
    const p: Pickup = { id: e.id, kind: guli ? 'guli' : 'tingkat', pos: rest.clone(), rest, groundY: gy, active: e.active, double: dbl, grounded, e, solid, wet, yaw: guli ? seed * 6.283 : site.heading + (seed - 0.5) * 2.2, seed, anim: 0, t: 0, by: -1, key };
    this.pickups.push(p); this.byId.set(e.id, p);
  }

  private collector(p: Vec3) {
    let best = -1, bd = 25;
    for (let i = 0; i < this.h.views.length; i++) { const v = this.h.views[i]; if (!v) continue; const d = v.root.position.distanceToSquared(T.set(p.x, p.y, p.z)); if (d < bd) { bd = d; best = i; } }
    return best;
  }

  private drawPickups(dt: number) {
    const fx = this.fx;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i], on = p.e.active && p.e.alive, guli = p.kind === 'guli';
      if (on !== p.active) {
        p.active = on;
        if (this.frame > 1 && this.near(p.rest, 90)) {
          p.anim = on ? 2 : 1; p.t = 0;
          if (!on) {
            p.by = this.collector(p.rest);
            if (!this.h.shared()) { fx.flash(p.rest.x, p.rest.y + 0.2, p.rest.z, guli ? JADE : BOX, guli ? 1.2 : 2.4, 0.25, 0.8); fx.burst(p.rest.x, p.rest.y + 0.2, p.rest.z, guli ? 5 : 12, guli ? JADE : BOX, guli ? 3 : 5, 0.08, 0.4); }
          } else this.h.burst?.(`${p.kind}_respawn`, p.rest);
        } else p.anim = 0;
      }
      if (!p.e.alive && !p.anim) { this.pickups.splice(i, 1); this.byId.delete(p.id); continue; }
      if (!p.anim && (!on || !this.near(p.rest, guli ? 110 : 140))) continue;
      const half = this.kinds.get(p.key)?.meta.half ?? 0.5, t = this.time + p.seed * 10;
      let sc = 1, yaw = p.yaw, lift = 0, open = 0, glow = 1;
      p.pos.copy(p.rest); p.t += dt;
      if (!p.grounded) { p.pos.y += Math.sin(t * 2.2) * 0.06; yaw += t; } else if (guli) yaw += t * 1.2;
      if (p.anim === 1) {
        const v = this.h.views[p.by];
        if (guli) {
          const u = p.t / 0.25; if (u >= 1) { p.anim = 0; continue; }
          if (v) p.pos.lerp(T.copy(v.root.position).setY(v.root.position.y + 0.9), u * u);
          p.pos.y += Math.sin(u * Math.PI) * 0.4; sc = 1 - u; glow = 2;
        } else {
          const u = p.t / 0.45; if (u >= 1) { p.anim = 0; continue; }
          open = ss(0, 0.4, u); glow = 2 - u; yaw += u * 1.5; lift = Math.sin(u * Math.PI) * 0.25;
          if (v) {
            U.set(1, 0, 0).applyQuaternion(v.root.quaternion);
            const side = T.subVectors(p.rest, v.root.position).dot(U) < 0 ? -1 : 1;
            T.copy(v.root.position).addScaledVector(U, side * 1.15); T.y = v.root.position.y + half * 0.8;
            p.pos.lerp(T, ss(0, 0.35, u));
          }
          sc = 1 - ss(0.55, 1, u);
        }
      } else if (p.anim === 2) {
        const u = p.t / 0.5;
        if (u >= 1) p.anim = 0; else { sc = ss(0, 0.35, u); lift = 0.5 * (1 - Math.min(1, u / 0.6) ** 2); glow = 2 - u; }
      }
      const d = p.pos.distanceTo(this.cam);
      // Distant marbles grow a little so they stay findable on a small screen.
      if (guli) sc *= 1 + 0.7 * ss(15, 70, d); else sc *= 1 + 0.35 * ss(20, 90, d);
      const vis = this.clear(p.pos, d, guli ? 0.6 : 1, p.anim === 1);
      if (sc < 0.03 || vis < 0.04) continue;
      if (p.grounded && p.anim !== 1) p.pos.y += half * (sc - 1);
      p.pos.y += lift;
      if (!this.draw(p.key, p.pos, Q.setFromAxisAngle(Y, yaw), sc, sc, sc, open, glow, p.seed, 0.3, 1 - vis)) continue;
      if (guli) {
        // The glass shell sits just in front of the vanes.
        U.subVectors(this.cam, p.pos).normalize();
        fx.face(FX.glass, p.pos.x + U.x * 0.25 * sc, p.pos.y + U.y * 0.25 * sc, p.pos.z + U.z * 0.25 * sc, 0.62 * sc, JADE, 0.9 * vis);
      }
      if (p.anim !== 1 && d < 110) {
        // A faint pool that only gathers with distance; up close the pickup speaks for itself.
        const far = ss(8, 40, d), cue = (far * 0.22 + this.night * (0.05 + 0.13 * far)) * (0.9 + 0.1 * Math.sin(t * 3)) * vis;
        if (p.solid) {
          if (!p.wet && d < 60) this.shadow(p.rest.x, p.groundY, p.rest.z, guli ? 0.3 : 0.55, 0.55 * vis);
          const w = (guli ? 1.4 : 2.3) * sc;
          fx.flat(FX.glow, p.rest.x, p.groundY + 0.02, p.rest.z, w, w, guli ? JADE : POOL, cue);
        } else fx.face(FX.glow, p.pos.x, p.pos.y, p.pos.z, (guli ? 1.3 : 2.4) * sc, guli ? JADE : BOX, cue * 1.2);
      }
    }
  }

  private clear(p: THREE.Vector3, d: number, k: number, taken: boolean) {
    if (this.leadD <= 0 || d > this.leadD + 3) return ss(1.2 * k, 3 * k, d);
    const along = U.subVectors(p, this.cam).dot(this.leadAx);
    return clearOfLead(d, along, Math.sqrt(Math.max(0, d * d - along * along)), this.leadD, k, taken);
  }

  // ---------- events ----------
  private event(e: ItemEvt) {
    const fx = this.fx, l = this.live.get(e.entity), k = this.karts[e.racer], v = this.h.views[e.racer], own = !this.h.shared();
    switch (e.type) {
      case 'expired': case 'destroyed':
        if (l) l.gentle = GENTLE.has(e.reason ?? '');
        if (own && e.type === 'destroyed' && !GENTLE.has(e.reason ?? '') && this.near(e.pos)) fx.burst(e.pos.x, e.pos.y + 0.3, e.pos.z, 12, tint(e.item), 6, 0.1, 0.5);
        break;
      case 'bounced': if (own && this.near(e.pos)) fx.burst(e.pos.x, e.pos.y, e.pos.z, 6, WARM, 4, 0.08, 0.3); break;
      case 'hit': case 'blocked': {
        if (!k || !v) break;
        if (e.type === 'blocked' && (e.by === 'chope_lane' || k.guard > 0)) k.flare = 1;
        if (e.item === 'ice_kacang' && e.type === 'hit') k.frost = 1;
        k.flash = 1; v.mat.uniforms.uFlash.value.copy(e.type === 'blocked' ? SKY : tint(e.item));
        const p = v.root.position;
        if (own && this.near(p)) { const c = e.type === 'blocked' ? SKY : tint(e.item); fx.flash(p.x, p.y + 0.8, p.z, c, 3, 0.3); fx.wave(p.x, p.y, p.z, c, 4, 0.4); fx.burst(p.x, p.y + 0.8, p.z, 18, c, 7, 0.1, 0.5); }
        break;
      }
      case 'used': {
        if (!v || !this.near(v.root.position, 50)) break;
        const p = v.root.position;
        if (e.item === 'showtime') { fx.wave(p.x, p.y, p.z, WARM, 7, 0.6); fx.flash(p.x, p.y + 1, p.z, WARM, 4, 0.35); }
        else if (e.item === 'chope_lane') fx.wave(p.x, p.y, p.z, SKY, 6, 0.4);
        else if (e.item === 'sky_toll') fx.flash(p.x, p.y + 2, p.z, RED, 4, 0.3);
        break;
      }
      case 'lost': if (k && v && this.near(v.root.position, 50)) for (let i = 0; i < Math.max(1, k.n); i++) { const p = k.n ? k.pos[i] : v.root.position; fx.burst(p.x, p.y + 0.3, p.z, 8, tint(e.item), 5, 0.1, 0.4); } break;
      case 'coins': if (own && v && this.near(v.root.position, 40)) { const p = v.root.position; fx.burst(p.x, p.y + 1, p.z, 10, JADE, 3, 0.1, 0.5); } break;
    }
  }

  // ---------- live ----------
  private explode(e: ItemEnt) {
    if (!this.near(e.pos, 160)) return;
    const fx = this.fx, { x, z } = e.pos;
    let y = this.ground(e.pos) ?? e.pos.y; if (Math.abs(y - e.pos.y) > 1.5) y = e.pos.y;
    if (e.item === 'ice_kacang') {
      const inner = e.inner || 4, reach = e.reach || 7;
      fx.wave(x, y, z, ICE, reach * 2.4, 0.6); fx.wave(x, y, z, FROST, inner * 2.4, 0.45);
      fx.flash(x, y + 1, z, ICE, inner * 2, 0.35, 0.9);
      fx.burst(x, y + 0.5, z, 30, FROST, 11, 0.16, 0.8);
      fx.burst(x, y + 0.5, z, 12, tint('ice_kacang'), 9, 0.16, 0.7);
      fx.puff(x, y + 0.5, z, 12, FROST, 2.6, reach * 1.6, 0.45, 1.1, 0.15);
    } else {
      const reach = e.reach || 4;
      fx.wave(x, y, z, RED, reach * 2.6, 0.6); fx.wave(x, y, z, WARM, reach * 1.6, 0.4);
      fx.flash(x, y + 1, z, WHITE, 5, 0.18); fx.flash(x, y + 1, z, RED, reach * 2.2, 0.5);
      fx.burst(x, y + 0.6, z, 36, RED, 13, 0.16, 0.8); fx.burst(x, y + 0.6, z, 14, WARM, 10, 0.14, 0.7);
      fx.puff(x, y + 0.6, z, 10, DUST, 2.4, reach * 1.5, 0.35, 1);
    }
  }

  private updateLive(dt: number, alpha: number) {
    const ents = this.h.feed.entities, back = SIM_DT * (1 - alpha);
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      let l = this.live.get(e.id);
      T.set(e.pos.x - e.vel.x * back, e.pos.y - e.vel.y * back, e.pos.z - e.vel.z * back);
      if (!l || l.dying >= 0) {
        const seed = seed01(e.id + 7);
        l = { id: e.id, item: itemFamily(e.item), phase: e.phase, pos: T.clone(), out: T.clone(), vel: new THREE.Vector3(), start: T.clone(), rot: new THREE.Quaternion().setFromEuler(E.set(seed * 6, seed * 3, 0, 'YXZ')), heading: e.heading, visible: false, seen: 0, age: 0, squash: 0, bank: 0, open: 0, bounces: e.bounces, dying: -1, gentle: false, ground: this.ground(e.pos) ?? e.pos.y - 0.45, solid: true, seed, landed: e.age > 1.5, side: 0, emit: 0, burst: e.kind === 'burst' };
        this.live.set(e.id, l);
        if (l.burst && e.age < 0.3) this.explode(e);
      }
      l.seen = this.frame;
      if (l.burst) continue;
      if (l.phase !== e.phase) {
        if (l.item === 'durian_trap' || l.item === 'ice_kacang') l.squash = 1;
        if (l.item === 'ice_kacang' && e.phase === 'windup' && this.near(T)) this.fx.puff(T.x, (e.landing?.y ?? l.ground) + 0.3, T.z, 6, FROST, 1.4, 3, 0.35, 0.7);
        if (l.item === 'sky_toll' && e.phase === 'windup' && this.near(T, 120)) this.fx.flash(T.x, T.y, T.z, RED, 5, 0.3);
        if (l.item === 'tow_line' && e.phase === 'chase' && this.near(T)) this.fx.flash(T.x, T.y, T.z, tint('tow_line'), 2.5, 0.2);
        l.phase = e.phase; l.age = 0;
      }
      l.age += dt;
      if (e.bounces > l.bounces) { l.squash = 1; l.bounces = e.bounces; }
      B.copy(l.pos); l.pos.copy(T); l.vel.set(e.vel.x, e.vel.y, e.vel.z);
      const turn = dt > 0 ? wrapAngle(e.heading - l.heading) / dt : 0;
      l.heading = l.item === 'takraw_ball' ? e.heading : lerpAngle(l.heading, e.heading, 1 - Math.exp(-12 * dt));
      l.bank = damp(l.bank, clamp(turn * 0.35, -0.8, 0.8), 6, dt);
      this.drawLive(l, e, dt);
    }
    for (const l of this.live.values()) {
      if (l.seen === this.frame) continue;
      l.dying = Math.max(0, l.dying) + dt;
      const D = !l.visible ? 0 : l.gentle ? 0.3 : l.item === 'durian_trap' ? 1.1 : l.item === 'homing_kite' ? 0.8 : 0;
      if (l.dying >= D) { this.live.delete(l.id); continue; }
      const u = l.dying / D;
      if (l.gentle) this.draw(l.item, l.out, l.rot, 1 - u);
      else if (l.item === 'durian_trap') { const s = 1 - ss(0.7, 1, u); this.draw(l.item, l.out, l.rot, s, s, s, ss(0, 0.25, u)); }
      else {
        l.vel.multiplyScalar(Math.exp(-5 * dt)); l.out.addScaledVector(l.vel, dt * 0.3);
        l.out.y = Math.max(l.ground + 0.1, l.out.y + (1.6 - u * 5) * dt);
        l.rot.multiply(Q2.setFromEuler(E.set(dt * 7, dt * 2, dt * 3, 'YXZ')));
        this.draw(l.item, l.out, l.rot, 1 - ss(0.6, 1, u));
      }
    }
  }

  private under(l: Live, lift: number) {
    if (l.phase === 'rest' && l.age > 0.2) return l.ground;
    const g = this.ground(l.pos);
    l.solid = g !== null && l.pos.y - g < lift + 1.2;
    return (l.ground = l.solid ? g! : l.pos.y - lift);
  }
  private trail(l: Live, p: THREE.Vector3, len: number, w: number, c: THREE.Color, a: number) {
    const sp = l.vel.length(); if (sp < 2) return;
    const k = -len / sp;
    this.fx.axis(FX.streak, p.x, p.y, p.z, l.vel.x * k, l.vel.y * k, l.vel.z * k, w, c, a);
  }

  private drawLive(l: Live, e: ItemEnt, dt: number) {
    const fx = this.fx, K = this.kinds.get(l.item === 'tow_line' ? '@fender' : l.item)?.meta;
    if (!K) return;
    let sc = 0.5 + 0.5 * ss(0, 0.12, e.age);
    l.squash = Math.max(0, l.squash - dt * 4);
    P.copy(l.pos);
    const d = P.distanceTo(this.cam), grow = 1 + clamp((d - 20) / 60, 0, 1) * 0.8, c = tint(l.item);
    switch (l.item) {
      case 'takraw_ball': {
        const g = this.under(l, 0.45);
        P.y = g + K.drop * sc + Math.sin(Math.PI * l.squash) * 0.12;
        U.subVectors(l.pos, B).setY(0);
        const m = U.length();
        if (m > 1e-4 && m < 10) l.rot.premultiply(Q2.setFromAxisAngle(T.crossVectors(Y, U.divideScalar(m)), Math.min(m / 0.4, dt * 28)));
        l.visible = this.draw(l.item, P, l.rot, sc);
        if (l.visible) { if (l.solid) this.shadow(P.x, g, P.z, K.radius * sc); this.trail(l, P, 7, 0.8 * grow, c, 0.85); fx.face(FX.glow, P.x, P.y, P.z, 1.6 * grow, c, 0.25 + 0.3 * this.night); }
        break;
      }
      case 'homing_kite': {
        l.open = damp(l.open, e.phase === 'chase' ? 1 : 0, 5, dt);
        P.y += Math.sin(this.time * 5 + l.seed * 9) * 0.08;
        l.rot.setFromEuler(E.set(-(lerp(0.8, 1.15, l.open)), l.heading, l.bank + Math.sin(this.time * 4 + l.seed) * 0.08, 'YZX'));
        l.visible = this.draw(l.item, P, l.rot, sc, sc, sc, 0, 1, l.seed, 1);
        if (l.visible) {
          const rx = Math.cos(l.heading) * 0.4, rz = -Math.sin(l.heading) * 0.4;
          for (let s = -1; s <= 1; s += 2) this.trail(l, A.set(P.x + rx * s, P.y - 0.1, P.z + rz * s), 8 + 3 * l.open, 0.4 * grow, c, 0.8);
          fx.face(FX.glow, P.x, P.y, P.z, 2 * grow, c, 0.15 + 0.25 * l.open + 0.2 * this.night);
          const g = this.ground(l.pos);
          if (g !== null) { l.ground = g; if (d < 60) this.shadow(P.x, g, P.z, 0.4, 0.35); }
        }
        break;
      }
      case 'durian_trap': {
        const rest = K.drop;
        if (e.phase === 'lob' && e.landing) {
          const L = e.landing, u = clamp(e.phaseT, 0, 1), dx = L.x - l.start.x, dz = L.z - l.start.z;
          l.ground = L.y; l.solid = true;
          if (dx * dx + dz * dz < 36) P.set(lerp(l.start.x, L.x, u), L.y + rest + Math.max(0, l.start.y - (L.y + rest)) * (1 - u * u), lerp(l.start.z, L.z, u));
          else { sc = ss(0.3, 0.45, u); P.set(L.x, L.y + rest + 1.6 * (1 - u * u), L.z); }
        } else {
          P.y = this.under(l, 0.45) + rest * sc;
          if (!l.landed) { l.landed = true; if (d < 60) { if (this.h.shared()) this.h.burst?.('durian_land', A.set(P.x, l.ground, P.z)); else fx.puff(P.x, l.ground + 0.2, P.z, 4, DUST, 0.8, 2, 0.3, 0.6); } }
        }
        l.rot.setFromEuler(E.set(Math.sin(l.squash * 6.28) * l.squash * l.squash * 0.12, l.seed * 6.28, 0, 'YXZ'));
        l.visible = this.draw(l.item, P, l.rot, sc);
        if (l.visible) {
          if (l.solid && d < 70) this.shadow(P.x, l.ground, P.z, K.radius * sc);
          if (e.phase === 'rest') {
            const w = clamp(e.radius, 0.6, 1.2) * 2.8 * (1 + 0.8 * ss(10, 70, d)), fade = ss(0, 0.3, l.age) * (1 - ss(100, 135, d));
            fx.flat(FX.hazard, P.x, l.ground, P.z, w, w, OCHRE, (lerp(0.35, 0.9, ss(7, 35, d)) + 0.3 * this.night) * fade, 0, l.seed);
            // Rising odour marks the trap from afar.
            if (d < 80 && (l.emit += dt * 4) >= 1) { l.emit = 0; fx.spawn(FX.puff, P.x + fx.jit(0.15), P.y + 0.4, P.z + fx.jit(0.15), fx.jit(0.3), 1.3 * grow, fx.jit(0.3), 1.4, 0.4 * grow, 1.2 * grow, ODOUR, 0.3, 0, 0.5, 0.05 + 0.2 * this.night); }
          }
        }
        break;
      }
      case 'ice_kacang': {
        if (e.phase === 'lob') {
          l.rot.setFromEuler(E.set(-0.5 * Math.sin(e.phaseT * Math.PI), e.heading + e.age * 3, 0, 'YXZ'));
          l.visible = this.draw(l.item, P, l.rot, sc * 1.1);
          if (l.visible) this.trail(l, P, 4, 0.6, ICE, 0.6);
          if (e.landing && d < 120) { const r = (e.inner || 4) * 2.4; fx.flat(FX.ring, e.landing.x, e.landing.y, e.landing.z, r, r, ICE, 0.4, 0, 0.06, 0.1); }
        } else {
          const g = this.under(l, 0.5), w = e.phase === 'windup' ? clamp(e.phaseT, 0, 1) : 0, k = 1.2;
          const wob = Math.sin(l.age * (8 + w * 14)) * (0.015 + 0.06 * w), pulse = 1 + Math.max(0, Math.sin(l.age * 12)) * 0.05 * w;
          P.y = g + K.drop * k;
          l.rot.setFromEuler(E.set(wob, l.seed * 6, wob * 0.7, 'YXZ'));
          l.visible = this.draw(l.item, P, l.rot, k * pulse, k / pulse, k * pulse, 0, 1 + w, l.seed);
          if (d < 150) {
            const spread = 0.2 + 0.8 * (1 - (1 - clamp(l.age / 0.7, 0, 1)) ** 3), inner = (e.inner || 4) * spread, reach = (e.reach || 7) * spread;
            const beat = 0.5 + 0.5 * Math.sin(l.age * (6 + w * 14));
            fx.flat(FX.disc, P.x, g, P.z, reach * 2, reach * 2, ICE, 0.2 + 0.15 * w);
            fx.flat(FX.ring, P.x, g + 0.01, P.z, inner * 2.56, inner * 2.56, ICE, 0.6 + 0.3 * beat, 0, 0.05, 0.12 + 0.2 * w);
            fx.face(FX.glow, P.x, P.y, P.z, 2 + 2 * w, ICE, 0.3 + 0.5 * w * beat);
            if (d < 80 && (l.emit += dt * (10 + 20 * w)) >= 1) for (; l.emit >= 1; l.emit--) { const a = fx.rnd() * 6.283; fx.spawn(FX.puff, P.x + Math.cos(a) * inner, g + 0.25, P.z + Math.sin(a) * inner, Math.cos(a), 0.3, Math.sin(a), 0.9, 0.6, 1.6, FROST, 0.3, 0, 1, 0.1); }
          }
        }
        break;
      }
      case 'sky_toll': {
        const ph = e.phase, want = ph === 'windup' || ph === 'strike' ? 1 : 0;
        l.open = clamp(l.open + Math.sign(want - l.open) * dt * (want ? 1.6 : 2.2), 0, 1);
        let pitch = ph === 'track' ? -0.18 : 0, glow = 1;
        if (ph === 'strike') { const k = Math.sin(clamp(e.phaseT, 0, 1) * Math.PI); P.y -= k * 0.8; pitch = k * 0.15; glow = 2; }
        if (ph === 'windup') { P.y += Math.sin(this.time * 3) * 0.12; glow = 1 + 0.5 * Math.sin(this.time * (8 + e.phaseT * 20)); }
        if (ph === 'fade') { pitch = 0.3 * e.phaseT; sc *= 1 - ss(0.6, 1, e.phaseT); }
        l.rot.setFromEuler(E.set(pitch, l.heading, l.bank * 0.7, 'YXZ'));
        l.visible = this.draw(l.item, P, l.rot, sc, sc, sc, ss(0, 1, l.open), glow, l.seed);
        if (l.visible && (ph === 'track' || ph === 'fade')) { const f = ph === 'fade' ? 1 - e.phaseT : 1; this.trail(l, P, 10, 0.9 * grow, RED, 0.8 * f); fx.face(FX.glow, P.x, P.y, P.z, 3 * grow, RED, 0.5 * f); }
        if (ph === 'windup' && e.landing && d < 200) {
          const u = clamp(e.phaseT, 0, 1), w = lerp(7, 3.4, ss(0, 1, u)), v = this.h.views[e.target];
          const at = v && u < 0.85 && v.root.position.distanceToSquared(T.set(e.landing.x, e.landing.y, e.landing.z)) < 9 ? v.root.position : e.landing;
          const on = ss(0, 0.12, u);
          fx.flat(FX.box, at.x, at.y, at.z, w, w * 1.15, RED, 0.8 * on, l.heading, u);
          fx.flat(FX.glow, at.x, at.y + 0.02, at.z, 7 - 3 * u, 7 - 3 * u, RED, on * (0.3 + 0.3 * u));
          fx.axis(FX.streak, P.x, P.y - 0.5, P.z, at.x - P.x, at.y - P.y + 0.5, at.z - P.z, 1.2 + u, RED, 0.5 * on);
          fx.face(FX.glow, P.x, P.y - 0.6, P.z, 2 + 2 * u, RED, 0.7 * on);
        }
        break;
      }
      case 'tow_line': {
        const own = this.h.views[e.owner], tgt = this.h.views[e.target];
        if (!own && !e.anchor) break;
        if (own) {
          if (!l.side) { U.copy(tgt ? tgt.root.position : P).sub(own.root.position).applyQuaternion(Q2.copy(own.root.quaternion).invert()); l.side = U.x >= 0 ? 1 : -1; }
          own.toWorld(U.set(l.side * 0.42, 0.4, -1), A);
        } else A.set(e.anchor!.x, e.anchor!.y, e.anchor!.z);
        const taut = e.phase === 'chase' || e.phase === 'track';
        if (tgt && (taut || (e.phase === 'fade' && l.open > 0))) { tgt.toWorld(U.set(0, 0.45, 1.34), P); l.open = 1; }
        else if (tgt && e.phase === 'fly') P.lerp(tgt.toWorld(U.set(0, 0.45, 1.34), T), ss(0.3, 1, e.phaseT));
        const fade = e.phase === 'fade' ? 1 - e.phaseT : 1;
        if (e.phase === 'fade') P.lerp(A, ss(0.15, 1, e.phaseT));
        const len = T.subVectors(P, A).length();
        if (len < 0.5) break;
        Q.setFromUnitVectors(Z, T.divideScalar(len));
        const thick = Math.max(0.05, Math.min(1, fade * 1.5));
        if (Math.min(A.distanceTo(this.cam), P.distanceTo(this.cam)) < 150) {
          this.kinds.get('@rope')?.near.add(M.compose(A, Q, S.set(thick, thick, Math.max(0.1, len - 0.32))), 0, 1, 0, 0);
          fx.axis(FX.streak, A.x, A.y, A.z, P.x - A.x, P.y - A.y, P.z - A.z, 0.35, c, 0.35 + 0.4 * this.night);
          if (taut && d < 60 && (l.emit += dt * 25) >= 1) for (; l.emit >= 1; l.emit--) { const u = fx.rnd(); fx.spawn(FX.spark, lerp(A.x, P.x, u), lerp(A.y, P.y, u), lerp(A.z, P.z, u), l.vel.x * 0.9 + fx.jit(1.5), 1.5, l.vel.z * 0.9 + fx.jit(1.5), 0.3, 0.08, 0.04, ICE, 0.9, 9); }
        }
        l.rot.copy(Q).multiply(Q2.setFromAxisAngle(X, -Math.PI / 2)).multiply(Q2.setFromAxisAngle(Y, this.time * (taut ? 1 : 12)));
        l.visible = this.draw('@fender', P, l.rot, sc * Math.min(1, fade * 2));
        break;
      }
      default: l.visible = this.draw(l.item, P, l.rot.setFromAxisAngle(Y, l.heading), sc);
    }
    l.out.copy(P);
  }

  // ---------- carried ----------
  private updateKarts(dt: number) {
    const ks = this.h.feed.karts, fx = this.fx;
    for (let i = 0; i < ks.length; i++) {
      const K = ks[i], v = this.h.views[i], k = this.karts[i];
      if (!v || !K || !k) continue;
      let show: ItemEff | undefined, guard: ItemEff | undefined, kopi = false;
      for (let j = 0; j < K.effects.length; j++) { const f = K.effects[j]; if (f.kind === 'invincible') show = f; else if (f.kind === 'guard') guard = f; else if (f.kind === 'boost' && f.item === 'kopi_boost') kopi = true; }
      const vp = v.root.position, dist = vp.distanceTo(this.cam), moved = dt > 0 ? vp.distanceTo(k.prev) : 0;
      k.prev.copy(vp);
      T.set(0, 0, -1).applyQuaternion(v.root.quaternion);
      const yaw = Math.atan2(-T.x, -T.z), far = dist > 120 || !v.root.visible;
      const held = K.held && K.heldCount > 0 ? itemFamily(K.held) : null, kind = held ? this.kinds.get(held) : undefined;
      if (held && kind) {
        const n = Math.min(3, K.heldCount), kite = held === 'homing_kite', meta = kind.meta;
        if (k.held !== held || moved > 8) { k.yaw = yaw; k.born = 0; }
        k.born += dt; k.held = held; k.n = n;
        k.yaw = lerpAngle(k.yaw, yaw, 1 - Math.exp(-14 * dt));
        k.roll += Math.min(moved / 0.4, dt * 24);
        const born = ss(0, 0.15, k.born), mine = i === this.h.focus && dist < 12, sn = Math.sin(k.yaw), cs = Math.cos(k.yaw);
        const sizeM = ITEMS_SIZE[held] ?? 0.8;
        for (let c = 0; c < n; c++) {
          const out = k.pos[c], o = trailOffset(held as ItemFamily, c, n, OFF), off = c - (n - 1) / 2;
          let size = kite ? 0.85 : 1;
          if (mine) size = heldLayout(kite, c, n, sizeM, o);
          const h = kite ? o.height + Math.sin(this.time * 4 + c) * 0.04 : meta.drop * size * born;
          out.set(vp.x - sn * o.forward - cs * o.left, vp.y + h, vp.z - cs * o.forward + sn * o.left);
          if (far) continue;
          let gy = vp.y;
          if (dist < 50 && !v.state.airborne) { const g = this.ground(U.set(out.x, vp.y + 0.5, out.z)); if (g !== null && Math.abs(g - vp.y) < 1.5) { gy = g; if (!kite) out.y = g + h; } }
          if (kite) Q.setFromEuler(E.set(-(mine ? 1.22 : 1.05), k.yaw - off * 0.35 - (mine && n === 1 ? 0.2 : 0), v.state.lean * 0.3 - off * 0.25, 'YZX'));
          else if (held === 'takraw_ball') Q.setFromEuler(E.set(-k.roll, k.yaw, c, 'YXZ'));
          else Q.setFromEuler(E.set(0, k.yaw + c * 2, 0, 'YXZ'));
          if (this.draw(held, out, Q, born * size, born * size, born * size, 0, 1, c * 0.3, 0.5) && !v.state.airborne && dist < 50) this.shadow(out.x, gy, out.z, meta.radius * size * born, 0.4);
        }
      } else { k.held = null; k.n = 0; }

      k.flash = Math.max(0, k.flash - dt * 3); k.frost = Math.max(0, k.frost - dt / 2.4);
      k.show = damp(k.show, show ? 1 : 0, show ? 4 : 8, dt);
      if (k.show < 0.02 && !show) k.show = 0;
      let glow = k.flash * 0.6;
      if (k.frost > 0 && k.flash <= 0) { v.mat.uniforms.uFlash.value.copy(ICE); glow = Math.max(glow, k.frost * 0.45); }
      if (k.show > 0 && !far) {
        const age = show ? show.total - show.time : 1, end = show && show.time < 1.5 ? 0.5 + 0.5 * Math.sin(this.time * 20) : 1;
        v.toWorld(U.set(0, 0, 0), P);
        const s = show ? 1 : k.show;
        this.draw('@festoons', P, v.root.quaternion, s, s, s, 0, end * ss(0, 0.5, age), i * 0.5, Math.min(1, v.state.speed01));
        fx.flat(FX.glow, vp.x, vp.y, vp.z, 6, 7, WARM, lerp(0.3, 0.6, this.night) * k.show * end, yaw);
        if (!this.h.shared()) {
          fx.face(FX.glow, vp.x, vp.y + 0.8, vp.z, 3.2, WARM, 0.35 * k.show * end);
          if ((k.emit += dt * 20) >= 1) { k.emit = 0; fx.spawn(FX.spark, vp.x + fx.jit(0.8), vp.y + 0.8 + fx.jit(0.4), vp.z + fx.jit(0.8), fx.jit(2), 2, fx.jit(2), 0.4, 0.1, 0.04, WARM, 1, 4); }
        }
        v.mat.uniforms.uFlash.value.setHSL(0.09 + 0.05 * Math.sin(this.time * 5), 0.9, 0.55);
        glow = Math.max(glow, (0.35 + 0.15 * Math.sin(this.time * 9)) * k.show * end);
      }
      v.glow = glow;

      k.kopi = damp(k.kopi, kopi ? 1 : 0, kopi ? 12 : 6, dt);
      if (k.kopi > 0.05 && !far && dist < 70) {
        const sp = Math.max(15, Math.abs(v.state.speed)), len = Math.min(4, sp * 0.12);
        for (let w = 2; w < 4; w++) {
          const a = v.anchors.wheels[w];
          v.toWorld(U.set(a[0] * 1.15, 0.22, a[2]), A);
          B.set(0, 0, len).applyQuaternion(v.baseQuat);
          fx.axis(FX.streak, A.x, A.y, A.z, B.x, B.y, B.z, 0.4, CARAMEL, 0.8 * k.kopi);
        }
      }

      k.guard = clamp(k.guard + (guard ? dt * 3.5 : -dt * 4), 0, 1);
      k.flare = Math.max(0, k.flare - dt * 3);
      if (k.guard > 0 && !far) {
        const age = guard ? guard.total - guard.time : 1, hd = v.state.kart?.heading ?? yaw, L = GUARD_LANE;
        k.lane = k.guard <= dt * 3.5 + 1e-6 || moved > 8 ? hd : lerpAngle(k.lane, hd, 1 - Math.exp(-20 * dt));
        const mid = (L.behind - L.ahead) / 2, sn = Math.sin(k.lane), cs = Math.cos(k.lane), kt = v.state.kart;
        const gy = kt && v.state.airborne && vp.y - kt.groundY < 3 ? kt.groundY : vp.y;
        const warn = guard && guard.time < 1 ? 0.72 + 0.28 * Math.cos((1 - guard.time) * Math.PI * 3) : 1;
        fx.flat(FX.lane, vp.x + sn * mid, gy, vp.z + cs * mid, L.halfWidth * 2, L.ahead + L.behind, SKY, (guard ? 0.45 + 0.1 * clamp(guard.count, 0, 3) : 0.45) * warn, k.lane, k.guard * 1.1 - 0.05, -mid, k.flare);
        const drop = clamp(age / 0.15, 0, 1), ahead = L.ahead - 1, side = L.halfWidth - 0.8, g = 1.2 * (guard ? 1 : k.guard);
        const half = this.kinds.get('chope_lane')?.meta.drop ?? 0.2;
        P.set(vp.x - sn * ahead + cs * side, gy + half * g + (1 - drop * drop) * 1.2, vp.z - cs * ahead - sn * side);
        this.draw('chope_lane', P, Q.setFromAxisAngle(Y, k.lane), g, g, g, 0, 1, i, 0.6);
      }
    }
  }

  update(dt: number, t: number, camera: THREE.Camera, alpha: number, focus: number, night: number) {
    this.frame++; this.time = t; this.night = night; this.h.focus = focus;
    camera.updateMatrixWorld();
    this.cam.setFromMatrixPosition(camera.matrixWorld);
    frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const lead = this.h.views[focus];
    this.leadD = 0;
    if (lead) { this.leadAx.subVectors(lead.root.position, this.cam).y += 0.6; const d = this.leadAx.length(); if (d < 12 && d > 0.5) { this.leadD = d; this.leadAx.divideScalar(d); } }
    for (let i = 0; i < this.list.length; i++) this.list[i].n = 0;
    this.updateKarts(dt);
    this.updateLive(dt, alpha);
    this.drawPickups(dt);
    for (let i = 0; i < this.list.length; i++) this.list[i].flush();
  }

  stats() {
    let draws = 0, triangles = 0, instances = 0;
    for (const b of this.list) if (b.n) { draws++; triangles += b.n * b.tris; instances += b.n; }
    return { draws, triangles, instances };
  }
  dispose() { this.off(); for (const b of this.list) b.dispose(); this.list = []; this.kinds.clear(); this.live.clear(); this.root.removeFromParent(); }
}

/**
 * How visible a pickup stays near the followed kart. `d` is its distance from the camera, `along` its
 * depth on the line from camera to kart, `off` its distance from that line, `lead` the kart's depth.
 */
export function clearOfLead(d: number, along: number, off: number, lead: number, k = 1, taken = false): number {
  const lens = ss(1.2 * k, 3 * k, d);
  if (along > lead + 2.5) return lens;
  // Offset as seen at the kart's depth.
  const seen = (off / Math.max(0.5, along)) * lead;
  const beside = ss(0.7 * k + 0.2, 1.5 * k + 0.4, seen);
  // Fully clear once it is well ahead of the kart.
  const ahead = ss(lead + 0.6, lead + 2.5, along);
  const v = lerp(beside, 1, ahead);
  // A collected pickup still shows faintly as it bursts.
  return Math.min(lens, taken ? Math.max(v, 0.3) : Math.max(v, 0.1 * ss(lead - 1.5, lead - 0.3, along)));
}

const ITEMS_SIZE: Record<string, number> = Object.fromEntries(ITEMS.map((i) => [i.id, i.sizeM]));

/** Keeps the followed kart's trailing items inside the chase frame. Returns the scale. */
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
  else { o.left = n === 2 ? off * 1.9 : c === 0 ? 0 : c === 1 ? -0.95 : 0.95; o.forward = c || n === 2 ? -1.3 : -1.65; }
  return sc;
}
