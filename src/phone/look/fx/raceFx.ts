import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import type { RaceSession, WorldContext } from '../../../core/world-types';
import type { TimedSimEvent } from '../../../sim/events';
import type { KartState, SimEntity } from '../../../sim/types';
import { seeded } from '../noise';
import type { Look } from '../presets';
import { toneMap, type V3 } from '../tone';
import { BURST, FLAME, FLAT, FLAT_RING, FOAM, GLOW, PUFF, RING, SCREEN, SHARD, SPARK, SPRAY, SpriteBatch } from './batch';
import { Particles } from './particles';
import { KartShadows } from './shadows';

type P3 = readonly [number, number, number];
/** The part of a kart view effects read. Any kart renderer may provide it as the `vehicles` service. */
interface KartViewLike {
  root?: THREE.Object3D;
  anchors?: { exhausts?: readonly P3[]; wheels?: readonly P3[] };
  carry?: { active: boolean; lift: number };
  drive?: { lift?: number };
  toWorld?(p: P3, out: THREE.Vector3): THREE.Vector3;
}
interface CamFxLike { speedFx?: number; shot?: string; lookBack?: boolean; comfort?(): { blur?: number; reducedMotion?: boolean } }
interface ItemEvt { kind: string; racer: number; item: string | null; pos: Vec3; value: number; tier?: string; reason?: string }
export interface BurstOpts { scale?: number; color?: string | number; dir?: Vec3; kart?: number; item?: string }

const lin = (hex: number, k = 1): V3 => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };

/** Drift charge colours, matching the HUD. */
export const TIERS: V3[] = [lin(0xffffff), lin(0xffb020), lin(0xff3d7f), lin(0x19e3c1)];
const TIER_RATE = [0, 90, 120, 160];
const COIN = lin(0x35d0c0), BOX = lin(0x2bb58f), GOLD = lin(0xffc860), EMBER = lin(0xff8a2a), FIRE = lin(0xff6a1a), BLUEF = lin(0x4a7dff), PALE = lin(0x9ccfff), WHITE: V3 = [1, 1, 1];
const ITEM: [string, V3][] = ([
  ['kopi', 0xff9a40], ['takraw', 0xffb030], ['kite', 0xff4a9a], ['durian', 0xb8c040], ['sky_toll', 0xff3b3b], ['showtime', 0xffd27a],
  ['chope', 0x6ec3f0], ['guli', 0x35d0c0], ['ice_kacang', 0x3cc46a], ['tow', 0x5a78ff], ['tingkat', 0x2bb58f],
] as [string, number][]).map(([k, c]) => [k, lin(c)]);
const itemColor = (id: string | null | undefined): V3 => {
  if (id) for (let i = 0; i < ITEM.length; i++) if (id.includes(ITEM[i][0])) return ITEM[i][1];
  return GOLD;
};
const TIER_POWER: Record<string, number> = { nudge: 0.5, spin: 0.8, crash: 1.1, slam: 1.4, light: 0.5, bump: 0.5, medium: 0.8, spinout: 0.8, heavy: 1.1, tumble: 1.1, severe: 1.4, launch: 1.2 };

const WHEELS: P3[] = [[-0.6, 0, -0.62], [0.6, 0, -0.62], [-0.6, 0, 0.62], [0.6, 0, 0.62]];
const PIPES: P3[] = [[-0.2, 0.35, 1.0], [0.2, 0.35, 1.0]];
const RANGE = 70;
const GENTLE = new Set(['time', 'cap', 'void', 'targetGone', 'absorbed', 'arrived']);

interface Rig {
  m: THREE.Matrix4; view: KartViewLike | null; pos: THREE.Vector3; back: THREE.Vector3; right: THREE.Vector3;
  near: boolean; dist: number; spark: number; smoke: number; spray: number; flame: number; flash: number;
  coins: number; hitT: number; hitAt: number; pickAt: number; coinAt: number; lastWall: number;
}

const Y = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
const tmp = new THREE.Vector3(), nrm = new THREE.Vector3();
const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), col = new THREE.Color();
const LINES = 36;

export class RaceFx {
  readonly root = new THREE.Group();
  readonly batch: SpriteBatch;
  readonly parts: Particles;
  readonly shadows: KartShadows;
  private rigs: Rig[] = [];
  private rnd = seeded(4242);
  private time = 0;
  private off: () => void;
  private itemEvents = false;
  private ownShadows: boolean | null = null;
  /** Returns true while the glow pass reads marks from canvas alpha. */
  glowMask: () => boolean = () => false;
  private coinEnts: SimEntity[] = [];
  private coinOn: boolean[] = [];
  private seenEnts = -1;
  private dust: V3 = [0.5, 0.5, 0.5];
  private sprayC: V3 = [0.8, 0.85, 0.9];
  private glowK = 1;
  private cover = 0.3;
  private sunDir = new THREE.Vector3(0, 1, 0);
  private castK = 0;
  private contactK = 0.8;
  private lines = new Float32Array(LINES * 4);
  private speed = 0;
  private kick = 0;
  private density: number;
  private comfort = 1;
  private frame = 0;

  constructor(private race: RaceSession, private ctx: WorldContext, noise: THREE.Texture, time: { value: number }) {
    this.density = Math.max(0.6, Math.min(1, ctx.quality.density.fx * 2));
    this.batch = new SpriteBatch(900, noise, time);
    this.parts = new Particles(640);
    this.shadows = new KartShadows(Math.max(1, race.sim.karts.length));
    this.root.name = 'phone-fx-root';
    this.root.add(this.shadows.mesh, this.batch.mesh);
    race.root.add(this.root);
    for (const k of race.sim.karts) this.rigs.push({
      m: new THREE.Matrix4(), view: null, pos: new THREE.Vector3(), back: new THREE.Vector3(), right: new THREE.Vector3(),
      near: false, dist: 0, spark: 0, smoke: 0, spray: 0, flame: 0, flash: 0, coins: k.coins, hitT: 0, hitAt: -9, pickAt: -9, coinAt: -9, lastWall: -9,
    });
    for (let i = 0; i < LINES; i++) this.seedLine(i, true);
    this.off = race.on((e) => this.event(e));
    this.place();
  }

  setLook(L: Look) {
    const light = (a: number): V3 => toneMap([0, 1, 2].map((i) => a * (L.sky[i] + L.sun[i] * 0.5 * (1 - 0.4 * L.night))), L.exposure);
    this.dust = light(0.55);
    this.sprayC = light(1.3);
    // By day a little coverage keeps coloured sparks readable against bright ground.
    this.glowK = 1.1;
    this.cover = 0.5 * (1 - L.night) + 0.15;
    this.sunDir.set(...L.lightDir);
    this.castK = 0.7 * (1 - L.night) * (1 - L.overcast);
    this.contactK = L.shadow + 0.15;
    const s = 0.25 + 0.15 * L.night;
    this.shadows.setShade(s, s * 1.03, s * 1.15);
  }

  private r(a = 0, b = 1) { return a + (b - a) * this.rnd(); }
  private n(count: number, i: number) { return Math.max(1, Math.round(count * this.density * (i === this.race.focus ? 1 : 0.5))); }

  private place() {
    const views = this.ctx.services.get<{ views?: readonly KartViewLike[] }>('vehicles')?.views;
    const cam = this.ctx.camera.position, karts = this.race.sim.karts;
    for (let i = 0; i < this.rigs.length; i++) {
      const g = this.rigs[i], k = karts[i], p = this.race.pose(i), v = views?.[i] ?? null;
      g.view = v && v.toWorld ? v : null;
      g.pos.copy(p.pos);
      if (g.view?.root) {
        if (g.view.root.matrixWorldAutoUpdate && !g.view.drive) g.view.root.updateMatrixWorld();
        g.m.copy(g.view.root.matrixWorld);
      } else g.m.compose(p.pos, q.copy(p.quat).multiply(q2.setFromAxisAngle(Y, k.drift.angle)), ONE);
      const e = g.m.elements;
      g.right.set(e[0], e[1], e[2]).normalize(); g.back.set(e[8], e[9], e[10]).normalize();
      g.dist = cam.distanceTo(p.pos);
      const hidden = !!k.ext.race?.out || k.kind === 'ghost' || (g.view?.root ? !g.view.root.visible : false);
      g.near = !hidden && (i === this.race.focus || g.dist < RANGE);
    }
  }

  private at(g: Rig, p: P3, out: THREE.Vector3) { return g.view ? g.view.toWorld!(p, out) : out.set(p[0], p[1], p[2]).applyMatrix4(g.m); }
  private wheel(g: Rig, i: number, out: THREE.Vector3) { return this.at(g, g.view?.anchors?.wheels?.[i] ?? WHEELS[i], out); }

  // ---------- emitters ----------
  private glow(x: number, y: number, z: number, c: V3, s0: number, s1: number, life: number, a = 1, k?: KartState | null, shape = GLOW) {
    const g = this.glowK;
    this.parts.add(shape, x, y, z, k ? k.vel.x : 0, k ? k.vel.y : 0, k ? k.vel.z : 0, life, s0, s1).color(c[0] * g, c[1] * g, c[2] * g, a, this.cover * 0.5);
  }

  private sparks(x: number, y: number, z: number, c: V3, count: number, speed: number, k: KartState | null, carry = 0.85, life = 0.4, size = 0.035, floor = -1e9) {
    const g = this.glowK * 1.1;
    for (let i = 0; i < count; i++) {
      const a = this.r(0, 6.283), u = this.r(-0.2, 1), h = Math.sqrt(1 - Math.min(1, u * u)), s = speed * this.r(0.5, 1.1);
      this.parts.add(SPARK, x, y, z,
        Math.cos(a) * h * s + (k ? k.vel.x * carry : 0), u * s + (k ? k.vel.y * carry : 0), Math.sin(a) * h * s + (k ? k.vel.z * carry : 0),
        life * this.r(0.6, 1.2), size, size * 0.5).color(c[0] * g, c[1] * g, c[2] * g, 1, this.cover).phys(k ? 0.5 : 2.5, 9, 0.035, floor);
    }
  }

  private puffs(x: number, y: number, z: number, count: number, size: number, alpha: number, k: KartState | null, c: V3 = this.dust, spread = 2, life = 0.8) {
    for (let i = 0; i < count; i++) {
      const a = this.r(0, 6.283), s = spread * this.r(0.4, 1);
      this.parts.add(PUFF, x + Math.cos(a) * 0.4, y + 0.2, z + Math.sin(a) * 0.4,
        Math.cos(a) * s + (k ? k.vel.x * 0.4 : 0), this.r(0.4, 1.4), Math.sin(a) * s + (k ? k.vel.z * 0.4 : 0),
        life * this.r(0.7, 1.2), size * 0.5, size * 1.4).color(c[0], c[1], c[2], alpha, 1).phys(2.5, -0.3);
    }
  }

  private shards(x: number, y: number, z: number, c: V3, count: number, speed: number, k: KartState | null) {
    for (let i = 0; i < count; i++) {
      const a = this.r(0, 6.283), s = speed * this.r(0.5, 1);
      this.parts.add(SHARD, x, y, z, Math.cos(a) * s + (k ? k.vel.x * 0.9 : 0), this.r(1, 5), Math.sin(a) * s + (k ? k.vel.z * 0.9 : 0),
        this.r(0.3, 0.55), 0.11, 0.04).color(c[0] * 1.2, c[1] * 1.2, c[2] * 1.2, 1, 0.6).phys(0.5, 12);
    }
  }

  private hit(i: number, item: string | null, power: number, blocked: boolean) {
    const g = this.rigs[i], k = this.race.sim.karts[i];
    if (!g || !g.near || this.time - g.hitAt < 0.15) return;
    g.hitAt = this.time;
    const { x, y, z } = g.pos, c = blocked ? PALE : itemColor(item);
    if (blocked) {
      this.glow(x, y + 0.8, z, c, 1.2, 1.8, 0.3, 0.5, k);
      this.glow(x, y + 0.8, z, c, 1.0, 1.7, 0.25, 0.6, k, RING);
      this.sparks(x, y + 0.8, z, c, this.n(16, i), 6, k);
      return;
    }
    g.hitT = power > 0.6 ? 1.1 : 0.3;
    // Toward the camera so the flash reads over the bodywork.
    tmp.subVectors(this.ctx.camera.position, g.pos).normalize().multiplyScalar(0.9);
    const fx = x + tmp.x, fy = y + 0.8 + tmp.y, fz = z + tmp.z;
    this.glow(fx, fy, fz, c, 1.0 * power, 1.9 * power, 0.22, 0.85, k, BURST);
    this.glow(fx, fy, fz, c, 1.0, 2.4 * power, 0.35, 0.5, k);
    this.parts.add(FLAT_RING, x, k.groundY + 0.08, z, k.vel.x * 0.6, 0, k.vel.z * 0.6, 0.35, 0.8, 3.0 * power).color(c[0], c[1], c[2], 0.35, this.cover * 0.4);
    this.sparks(x, y + 0.8, z, c, this.n(26 * power, i), 8 * power, k, 0.85, 0.5, 0.04, k.groundY);
    this.sparks(x, y + 0.8, z, EMBER, this.n(10 * power, i), 6, k, 0.85, 0.45, 0.03, k.groundY);
    this.shards(x, y + 0.8, z, c, this.n(10 * power, i), 5, k);
    this.puffs(x, y, z, this.n(6 * power, i), 1.0, 0.4, k);
  }

  private pickup(i: number, scale = 1) {
    const g = this.rigs[i], k = this.race.sim.karts[i];
    if (!g || !g.near || this.time - g.pickAt < 0.2) return;
    g.pickAt = this.time;
    const x = g.pos.x - g.back.x * 0.8, y = g.pos.y + 0.9, z = g.pos.z - g.back.z * 0.8;
    this.glow(x, y, z, BOX, 0.8, 1.5 * scale, 0.22, 0.7, k, BURST);
    this.glow(x, y, z, BOX, 0.8, 1.8 * scale, 0.3, 0.45, k);
    this.shards(x, y, z, BOX, this.n(14 * scale, i), 5, k);
    this.sparks(x, y, z, GOLD, this.n(10, i), 5, k, 0.95, 0.35);
  }

  private coin(i: number, gained: boolean) {
    const g = this.rigs[i], k = this.race.sim.karts[i];
    if (!g || !g.near) return;
    const x = g.pos.x - g.back.x * 0.5, y = g.pos.y + 0.9, z = g.pos.z - g.back.z * 0.5;
    if (gained) {
      if (this.time - g.coinAt < 0.08) return;
      g.coinAt = this.time;
      this.glow(x, y, z, COIN, 0.5, 1.1, 0.25, 0.7, k);
      this.sparks(x, y, z, COIN, this.n(7, i), 3.5, k, 0.97, 0.3, 0.03);
    } else this.shards(x, y, z, COIN, this.n(6, i), 4, k);
  }

  burst(name: string, p: Vec3, o: BurstOpts = {}) {
    if (this.ctx.camera.position.distanceToSquared(tmp.set(p.x, p.y, p.z)) > RANGE * RANGE) return;
    const s = o.scale ?? 1, i = o.kart ?? -1;
    switch (name) {
      case 'guli_collect': this.coin(i, true); return;
      case 'tingkat_collect': this.pickup(i, s); return;
      case 'guli_respawn': this.glow(p.x, p.y, p.z, COIN, 0.2, 0.8, 0.3, 0.5); return;
      case 'tingkat_respawn': this.glow(p.x, p.y, p.z, BOX, 0.4, 1.4 * s, 0.4, 0.6, undefined, RING); return;
      case 'durian_land': this.puffs(p.x, p.y, p.z, 4, 0.7 * s, 0.35, null); return;
      case 'downwash': this.puffs(p.x, p.y, p.z, 1, 0.8 * s, 0.18, null, this.dust, 4, 0.6); return;
    }
    let c = o.item ? itemColor(o.item) : GOLD;
    if (o.color !== undefined) { col.set(o.color); c = [col.r, col.g, col.b]; }
    this.glow(p.x, p.y, p.z, c, 0.6 * s, 1.8 * s, 0.3, 0.8);
    this.sparks(p.x, p.y, p.z, c, Math.round(12 * s), 6 * s, null);
  }

  private event(e: TimedSimEvent) {
    if ((e.type as string) === 'item:event') {
      const v = e as unknown as ItemEvt;
      this.itemEvents = true;
      switch (v.kind) {
        case 'pickup': this.pickup(v.racer, v.value > 1 ? 1.3 : 1); break;
        case 'hit': this.hit(v.racer, v.item, TIER_POWER[v.tier ?? ''] ?? 0.9, false); break;
        case 'blocked': this.hit(v.racer, v.item, 1, true); break;
        case 'destroyed': case 'bounced': {
          if (!v.pos || !v.item || GENTLE.has(v.reason ?? '') || v.item === 'sky_toll' || v.item === 'tow_line') break;
          if (this.ctx.camera.position.distanceToSquared(tmp.set(v.pos.x, v.pos.y, v.pos.z)) > RANGE * RANGE) break;
          const c = itemColor(v.item), big = v.kind === 'destroyed';
          this.sparks(v.pos.x, v.pos.y + 0.4, v.pos.z, c, big ? 14 : 6, big ? 7 : 4, null);
          if (big) { this.glow(v.pos.x, v.pos.y + 0.4, v.pos.z, c, 0.6, 2, 0.25); this.shards(v.pos.x, v.pos.y + 0.4, v.pos.z, c, 6, 4, null); }
          break;
        }
      }
      return;
    }
    const i = (e as { kart?: number }).kart;
    if (i === undefined) return;
    const g = this.rigs[i], k = this.race.sim.karts[i];
    if (!g || !k || !g.near) return;
    const { x, y, z } = g.pos, mine = i === this.race.focus;
    switch (e.type) {
      case 'driftLevel': {
        const c = TIERS[e.level] ?? TIERS[1];
        g.flash = 1;
        for (let w = 2; w < 4; w++) {
          this.wheel(g, w, tmp);
          this.glow(tmp.x, tmp.y + 0.2, tmp.z, c, 0.4, 1.0, 0.25, 1, k);
          this.sparks(tmp.x, tmp.y + 0.15, tmp.z, c, this.n(8, i), 5, k, 0.95, 0.3);
        }
        break;
      }
      case 'boost': {
        if (e.source === 'coins') break;
        const c = this.flameColor(e.source, e.level ?? 0);
        this.glow(x + g.back.x * 1.2, y + 0.45, z + g.back.z * 1.2, c, 0.5, 1.5, 0.25, 0.7, k, BURST);
        this.sparks(x + g.back.x, y + 0.4, z + g.back.z, c, this.n(10, i), 4, k, 0.8, 0.35);
        if (mine) this.kick = 1;
        break;
      }
      case 'trick':
        this.glow(x, y + 0.9, z, GOLD, 0.8, 2.0, 0.3, 0.8, k, BURST);
        this.sparks(x, y + 0.8, z, GOLD, this.n(14, i), 5, k, 0.97, 0.4);
        break;
      case 'land':
        if (e.surface !== 'water' && (e.impact > 4 || e.airTime > 0.5)) this.puffs(x, y, z, this.n(4 + Math.min(6, e.impact * 0.4), i), 0.7, 0.3, k, this.dust, 3.5, 0.6);
        break;
      case 'splash': {
        const s = 0.5 + Math.min(1, e.impact);
        for (let j = this.n(14 * s, i); j > 0; j--) {
          const a = this.r(0, 6.283), v = this.r(2, 5) * s;
          this.parts.add(SPRAY, x, y + 0.2, z, Math.cos(a) * v + k.vel.x * 0.7, this.r(3, 7) * s, Math.sin(a) * v + k.vel.z * 0.7, this.r(0.4, 0.7), 0.25, 0.8)
            .color(this.sprayC[0], this.sprayC[1], this.sprayC[2], 0.75, 1).phys(1, 12);
        }
        this.parts.add(FOAM, x, y + 0.06, z, 0, 0, 0, 1.0, 1.2, 4 * s).color(this.sprayC[0], this.sprayC[1], this.sprayC[2], 0.8, 0.9);
        break;
      }
      case 'wallHit': {
        if (this.time - g.lastWall < 0.12 || e.impact < 2) break;
        g.lastWall = this.time;
        const nx = e.normal?.x ?? 0, nz = e.normal?.z ?? 0;
        this.sparks(x - nx * 0.8, y + 0.4, z - nz * 0.8, EMBER, this.n(6 + Math.min(14, e.impact), i), 5, k, 0.7, 0.4);
        break;
      }
      case 'bump': {
        const o = this.rigs[e.other];
        if (!o || e.impact < 3 || (e.other < i && o.near)) break;
        this.sparks((x + o.pos.x) / 2, y + 0.45, (z + o.pos.z) / 2, EMBER, this.n(8, i), 4, k, 0.8, 0.3);
        break;
      }
      case 'hit': if (!this.itemEvents || this.time - g.hitAt > 0.3) this.hit(i, e.source, TIER_POWER[e.kind] ?? 0.8, !!e.blocked); break;
      case 'itemBox': if (!this.itemEvents) this.pickup(i); break;
      case 'itemGet': if (mine) this.glow(x, y + 1.6, z, itemColor(e.item), 0.3, 0.8, 0.3, 0.6, k, BURST); break;
      case 'itemUse': {
        const d = e.backward ? 1.2 : -1.2;
        this.glow(x + g.back.x * d, y + 0.7, z + g.back.z * d, itemColor(e.item), 0.4, 1.2, 0.2, 0.7, k);
        break;
      }
      case 'respawn': this.glow(e.pos.x, e.pos.y + 0.1, e.pos.z, PALE, 0.5, 2.5, 0.5, 0.7, null, FLAT_RING); break;
      case 'rocketStart': if (e.quality === 'burnout') this.puffs(x, y, z, 8, 0.9, 0.45, null); break;
      case 'finish':
        if (mine && e.place <= 3) for (let j = 0; j < 3; j++) this.shards(x, y + 2.5, z, TIERS[j + 1], 14, 6, k);
        break;
    }
  }

  private flameColor(src: string, level: number): V3 {
    if (src === 'drift') return TIERS[level] && level > 0 ? TIERS[level] : FIRE;
    return src === 'pad' ? BLUEF : src === 'slipstream' ? PALE : src === 'trick' || src === 'start' ? GOLD : FIRE;
  }

  // ---------- frame ----------
  update(dt: number) {
    this.time += dt;
    this.frame++;
    this.place();
    const B = this.batch, karts = this.race.sim.karts, focus = this.race.focus;
    B.count = 0;
    this.shadows.n = 0;
    if (this.ownShadows === null || (this.ownShadows && this.frame % 30 === 0)) this.ownShadows = !this.race.root.getObjectByName('contactshadow');

    const fk = karts[focus];
    this.parts.step(dt, B, fk ? fk.vel.x : 0, fk ? fk.vel.y : 0, fk ? fk.vel.z : 0);

    B.setMask(this.glowMask());
    this.watchCoins();
    for (let i = 0; i < this.rigs.length; i++) {
      const g = this.rigs[i], k = karts[i];
      if (k.coins !== g.coins) { if (g.near && (i === focus || g.dist < 30)) this.coin(i, k.coins > g.coins); g.coins = k.coins; }
      this.shadow(g, k);
      if (!g.near) { g.flame = 0; continue; }
      const share = this.density * (i === focus ? 1 : g.dist < 35 ? 0.5 : 0.2);
      if (dt > 0) this.emit(g, k, dt, share);
      this.draw(g, k, dt, i);
    }
    if (fk) this.speedLines(fk, dt);
    B.flush();
    this.shadows.flush();
  }

  /** Coins taken at the cap change no count, so watch the pickups themselves. */
  private watchCoins() {
    const ents = this.race.sim.entities;
    if (ents.length !== this.seenEnts && (this.seenEnts < 0 || this.frame % 120 === 0)) {
      this.seenEnts = ents.length; this.coinEnts.length = this.coinOn.length = 0;
      for (const e of ents) if (e.type === 'coin') { this.coinEnts.push(e); this.coinOn.push(e.active); }
      return;
    }
    const g = this.rigs[this.race.focus];
    if (!g) return;
    for (let i = 0; i < this.coinEnts.length; i++) {
      const e = this.coinEnts[i];
      if (e.active === this.coinOn[i]) continue;
      this.coinOn[i] = e.active;
      if (!e.active && Math.abs(e.pos.x - g.pos.x) < 5 && Math.abs(e.pos.z - g.pos.z) < 5) this.coin(this.race.focus, true);
    }
  }

  private shadow(g: Rig, k: KartState) {
    if (g.dist > 90 || k.ext.race?.out || k.kind === 'ghost') return;
    if (k.mode === 'water' || k.mode === 'wall' || k.mode === 'rail' || k.mode === 'glide' || k.surface === 'void') return;
    if (g.view?.root && !g.view.root.visible) return;
    // Kept desktop karts bring their own contact shadows.
    if (!this.ownShadows) return;
    const contact = this.contactK;
    const lift = (g.view?.carry?.active ? g.view.carry.lift : 0) + (g.view?.drive?.lift ?? 0);
    const air = Math.max(0, g.pos.y - k.groundY) + lift;
    const fadeC = 1 - Math.min(1, air / 2.5), fadeS = 1 - Math.min(1, Math.max(0, air - 2) / 10);
    if (fadeC <= 0 && fadeS <= 0) return;
    nrm.set(k.groundNormal.x, k.groundNormal.y, k.groundNormal.z);
    if (nrm.lengthSq() < 0.5) nrm.set(0, 1, 0); else nrm.normalize();
    const yaw = Math.atan2(g.back.x, g.back.z);
    q.setFromUnitVectors(Y, nrm).multiply(q2.setFromAxisAngle(Y, yaw));
    const at = g.view?.root ? g.view.root.position : g.pos;
    m4.compose(tmp.set(at.x, (air < 0.05 ? Math.max(k.groundY, g.pos.y) : k.groundY) + 0.03, at.z), q, ONE);
    // Offset of a point 0.7 m up, in the quad's frame.
    const reach = Math.min(1.7, 1.1 / Math.max(0.3, this.sunDir.y));
    const wx = -this.sunDir.x * reach, wz = -this.sunDir.z * reach, c = Math.cos(yaw), s = Math.sin(yaw);
    this.shadows.add(m4, contact * fadeC, this.castK * fadeS, wx * c - wz * s, wx * s + wz * c);
  }

  private emit(g: Rig, k: KartState, dt: number, share: number) {
    const P = this.parts, sp = Math.abs(k.speed), ground = k.mode === 'ground' && !k.airborne;
    if (k.drift.active && ground) {
      const lv = k.drift.level;
      if (lv > 0) {
        g.spark += TIER_RATE[lv] * share * dt;
        const c = TIERS[lv], b = this.glowK * 1.15;
        for (; g.spark >= 1; g.spark--) {
          const w = this.rnd() < 0.5 ? 2 : 3, side = w === 2 ? -1 : 1;
          this.wheel(g, w, tmp);
          const out = this.r(0.8, 3.6) * side + k.drift.dir * 0.6, bk = this.r(0.5, 3.5);
          P.add(SPARK, tmp.x + g.right.x * side * 0.15 + g.back.x * 0.15, tmp.y + 0.1, tmp.z + g.right.z * side * 0.15 + g.back.z * 0.15,
            k.vel.x + g.right.x * out + g.back.x * bk, this.r(1.5, 4.5) + k.vel.y, k.vel.z + g.right.z * out + g.back.z * bk,
            this.r(0.2, 0.34 + lv * 0.06), 0.035 + lv * 0.008, 0.015).color(c[0] * b, c[1] * b, c[2] * b, 1, this.cover).phys(0, 13, 0.045, k.groundY);
        }
      }
      g.smoke += 14 * share * dt;
    }
    if (g.hitT > 0) { g.hitT -= dt; if (ground) g.smoke += 18 * share * dt; }
    if (ground && k.offroad > 0.3 && sp > 8) g.smoke += 12 * share * dt;
    const grassy = k.surface === 'grass';
    for (; g.smoke >= 1; g.smoke--) {
      this.wheel(g, this.rnd() < 0.5 ? 2 : 3, tmp);
      const d = this.dust, off = k.offroad > 0.3;
      P.add(PUFF, tmp.x, tmp.y + 0.2, tmp.z, k.vel.x * 0.55 + this.r(-0.8, 0.8), this.r(0.5, 1.3), k.vel.z * 0.55 + this.r(-0.8, 0.8), this.r(0.45, 0.7), 0.25, 0.85)
        .color(d[0] * (off ? (grassy ? 0.75 : 0.95) : 1), d[1] * (off ? 0.8 : 1), d[2] * (off ? 0.55 : 1), off ? 0.3 : 0.2, 1).phys(2, 0);
    }
    if (k.mode === 'water' && sp > 6) {
      g.spray += (30 + sp * 1.5) * share * dt;
      const c = this.sprayC, f = Math.min(1.3, sp / 25);
      for (; g.spray >= 1; g.spray--) {
        const side = this.rnd() < 0.5 ? -1 : 1, o = this.r(2, 4.5) * f, along = this.r(-0.6, 0.6);
        P.add(SPRAY, g.pos.x + g.right.x * side * 0.75 + g.back.x * along, g.pos.y + 0.1, g.pos.z + g.right.z * side * 0.75 + g.back.z * along,
          k.vel.x * 0.75 + g.right.x * side * o, this.r(1.2, 3.4) * f, k.vel.z * 0.75 + g.right.z * side * o, this.r(0.3, 0.5), 0.12, 0.45)
          .color(c[0], c[1], c[2], 0.6, 1).phys(0.8, 11);
        if (this.rnd() < 0.25) P.add(FOAM, g.pos.x + g.back.x * 1.2 + g.right.x * side * 0.4, g.pos.y + 0.05, g.pos.z + g.back.z * 1.2 + g.right.z * side * 0.4,
          g.right.x * side * 1.2, 0, g.right.z * side * 1.2, 1.4, 0.7, 2.2).color(c[0], c[1], c[2], 0.6, 0.9);
      }
    }
    if (k.mode === 'rail' && sp > 8) {
      g.spark += 50 * share * dt;
      for (; g.spark >= 1; g.spark--) P.add(SPARK, g.pos.x, g.pos.y + 0.05, g.pos.z, k.vel.x * 0.85 + this.r(-2.5, 2.5), this.r(0.5, 3), k.vel.z * 0.85 + this.r(-2.5, 2.5),
        this.r(0.2, 0.4), 0.03, 0.01).color(EMBER[0] * 1.6, EMBER[1] * 1.6, EMBER[2] * 1.6, 1, this.cover).phys(0, 12, 0.04);
    }
  }

  private draw(g: Rig, k: KartState, dt: number, i: number) {
    const B = this.batch, b = this.glowK;
    g.flash = Math.max(0, g.flash - dt * 4);
    if (k.drift.active && k.drift.level > 0 && !k.airborne) {
      const c = TIERS[k.drift.level], s = 0.32 + k.drift.level * 0.08 + g.flash * 0.3 + 0.05 * Math.sin(this.time * 40 + i);
      for (let w = 2; w < 4; w++) {
        this.wheel(g, w, tmp);
        const side = w === 2 ? -0.15 : 0.15, x = tmp.x + g.back.x * 0.25 + g.right.x * side, z = tmp.z + g.back.z * 0.25 + g.right.z * side;
        B.push(x, tmp.y + 0.2, z, 0, 0, 0, s * 1.2, c[0] * b, c[1] * b, c[2] * b, this.cover, GLOW, 0.9);
        B.push(x, tmp.y + 0.2, z, 0, 0, 0, s * 0.95, c[0] * b, c[1] * b, c[2] * b, this.cover, BURST, 0.75, (Math.floor(this.time * 20) * 0.37 + w * 0.5) % 1);
      }
      B.push(g.pos.x + g.back.x * 0.6, k.groundY + 0.05, g.pos.z + g.back.z * 0.6, 0, 0, 1.6, 1.6, c[0], c[1], c[2], 0, FLAT, 0.35);
    }
    const on = k.boost.time > 0 && k.boost.source !== 'coins';
    g.flame += ((on ? 1 : 0) - g.flame) * Math.min(1, dt * (on ? 14 : 7));
    if (g.flame > 0.03) {
      const lv = k.boost.level ?? 0, c = this.flameColor(k.boost.source, lv);
      const pipes = g.view?.anchors?.exhausts?.length ? g.view.anchors.exhausts : PIPES;
      const len = (0.7 + 0.12 * lv + (k.boost.source === 'item' ? 0.2 : 0)) * g.flame * (0.88 + 0.12 * Math.sin(this.time * 50 + i * 3));
      const w = pipes.length > 2 ? 0.15 : 0.2;
      for (let j = 0; j < pipes.length && j < 4; j++) {
        this.at(g, pipes[j], tmp);
        B.push(tmp.x, tmp.y, tmp.z, g.back.x * len, g.back.y * len + 0.08 * len, g.back.z * len, w * (0.6 + 0.4 * g.flame), c[0] * b, c[1] * b, c[2] * b, this.cover * 0.6, FLAME, g.flame, j * 0.37 + i * 0.11);
        B.push(tmp.x + g.back.x * 0.2, tmp.y, tmp.z + g.back.z * 0.2, 0, 0, 0, 0.6, c[0], c[1], c[2], 0, GLOW, 0.55 * g.flame);
      }
      if (!k.airborne) B.push(g.pos.x + g.back.x * 1.4, k.groundY + 0.05, g.pos.z + g.back.z * 1.4, 0, 0, 1.8, 1.5, c[0], c[1], c[2], 0, FLAT, 0.3 * g.flame);
    }
    for (let j = 0; j < k.effects.length; j++) {
      const e = k.effects[j].kind;
      if (e === 'invincible') {
        const c = TIERS[1 + (Math.floor(this.time * 8) % 3)];
        B.push(g.pos.x, g.pos.y + 0.7, g.pos.z, 0, 0, 0, 1.7, c[0], c[1], c[2], 0, GLOW, 0.35);
        if (dt > 0 && this.rnd() < 0.6) this.sparks(g.pos.x, g.pos.y + 0.7, g.pos.z, c, 1, 3, k, 0.9, 0.35);
      }
    }
    if (g.hitT > 0.2) {
      // Dazed glints circling over the driver.
      for (let j = 0; j < 3; j++) {
        const a = this.time * 9 + j * 2.094;
        B.push(g.pos.x + Math.cos(a) * 0.5, g.pos.y + 1.65, g.pos.z + Math.sin(a) * 0.5, 0, 0, 0, 0.16, GOLD[0] * b, GOLD[1] * b, GOLD[2] * b, this.cover, GLOW, Math.min(1, g.hitT * 2));
      }
    }
  }

  private seedLine(i: number, any: boolean) {
    const L = this.lines, o = i * 4;
    // Keep to the sides of the frame, clear of the road ahead.
    const side = this.rnd() < 0.5 ? 0 : Math.PI;
    L[o] = side + this.r(-1.1, 1.1); L[o + 1] = any ? this.r(0.6, 1.4) : this.r(0.55, 0.8); L[o + 2] = this.r(0.12, 0.3); L[o + 3] = this.r(0.5, 1);
  }

  private speedLines(k: KartState, dt: number) {
    const fx = this.ctx.services.get<CamFxLike>('cameraFx');
    if (this.frame % 60 === 1) {
      const c = fx?.comfort?.(), s = this.ctx.services.get<{ reducedMotion?: boolean }>('uiSettings');
      this.comfort = c?.reducedMotion || s?.reducedMotion ? 0 : c?.blur ?? 1;
    }
    const boosting = k.boost.time > 0 && k.boost.source !== 'coins';
    // Cruising stays clear; only boosts and slipstreams streak the frame.
    let want = Math.max(0, ((fx?.speedFx ?? 0) - 0.4) / 0.6) * 0.8;
    if (boosting) want = Math.max(want, 0.8);
    if (k.slipstream > 0.3) want = Math.max(want, k.slipstream * 0.5);
    this.kick = Math.max(0, this.kick - dt * 2);
    want = Math.min(1, want + this.kick * 0.3) * this.comfort;
    if ((fx?.shot && fx.shot !== 'none') || fx?.lookBack || this.ctx.game.traversal || Math.abs(k.speed) < 10) want = 0;
    this.speed += (want - this.speed) * Math.min(1, dt * 6);
    if (this.speed < 0.03) return;
    const asp = this.ctx.camera.aspect || 2;
    const L = this.lines, v = 1.2 + Math.abs(k.speed) * 0.04, n = Math.round(LINES * (0.35 + 0.65 * this.speed));
    const c = boosting ? this.flameColor(k.boost.source, k.boost.level ?? 0) : WHITE;
    const r = 0.7 + c[0] * 0.3, gg = 0.7 + c[1] * 0.3, b = 0.7 + c[2] * 0.3;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      L[o + 1] += v * L[o + 3] * dt;
      if (L[o + 1] > 1.5) this.seedLine(i, false);
      const d = L[o + 1], ca = Math.cos(L[o]), sa = Math.sin(L[o]), len = L[o + 2] * (0.6 + d * 0.6);
      const a = this.speed * 0.28 * L[o + 3] * Math.min(1, (d - 0.55) / 0.3);
      this.batch.push(ca * d, sa * d * 1.1 + 0.1, 0, ca * len / asp * 1.6, sa * len * 1.1, asp, 0.005 + 0.005 * L[o + 3], r, gg, b, 0.2, SCREEN, a);
    }
  }

  dispose() {
    this.off();
    this.batch.dispose(); this.shadows.dispose();
    this.root.removeFromParent();
    this.rigs = [];
  }
}
