import * as THREE from 'three';
import { tuning } from '../../../sim/kart/tuning';
import type { BoostSource, KartEvent, KartState, SurfaceKind } from '../../../sim/kart/types';
import { ParticlePool, RibbonPool, Shape, type Emit } from './particles';
import { RIG, Rng, TIER_COLORS, clamp, damp, ext, kartQuat, movePose } from './shared';

export interface KartFx {
  root: THREE.Group;
  onEvent(e: KartEvent): void;
  update(karts: readonly KartState[], dt: number, camera: THREE.Camera): void;
  clear(): void;
  dispose(): void;
}

const C = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const HDR = 1.0;
// Deepened copies survive additive overlap and tone mapping with their hue intact.
const vivid = (hex: number) => C(hex).multiply(C(hex)).lerp(C(hex), 0.5).multiplyScalar(HDR);
const TIER = TIER_COLORS.map(vivid);
/** Count and shape that identify each tier without colour: 1 disc, 2 diamonds, 3 chevrons. */
const TIER_MARK: readonly Shape[] = [Shape.Disc, Shape.Diamond, Shape.Chevron];
/** Per tier: sparks per second per wheel, streak radius, life, speed. */
const TIER_FX = [
  { rate: 80, size: 0.03, life: 0.22, speed: 7, glow: 0.2, ribbon: 0 },
  { rate: 100, size: 0.034, life: 0.27, speed: 8.5, glow: 0.26, ribbon: 0.075 },
  { rate: 120, size: 0.036, life: 0.3, speed: 9.5, glow: 0.3, ribbon: 0.1 },
];
const WHITE = C(0xfff0d8, 1.0);
const SPARK = vivid(0xffa030);
const SMOKE = C(0xb4b2ae);
const BOOST_GAIN = 0.6;
const SOOT = C(0x3a3a3c);
const MARK = C(0x080808);
const GULI = [C(0x35d0c0, 1.4), C(0xffc94a, 1.4), C(0xe8fbff, 1.3)];

const DUST: Record<SurfaceKind, THREE.Color> = {
  road: C(0xa8a29a), kerb: C(0xa8a29a), boostPad: C(0xa8a29a), glidePad: C(0xa8a29a),
  grass: C(0x7d7448), dirt: C(0x8f6a48), sand: C(0xd8c094), water: C(0xd8ecf4),
};
const GRASS = C(0x4f7a2c);
const FOAM = C(0xeef6f8);
const SIDES = [-1, 1], CENTRE_SIDE = [0];
const WIND = C(0xd6ecff, 1.2);

interface BoostLook { color: THREE.Color; dim: THREE.Color; scale: number; trail: number }
const look = (hex: number, scale: number, trail = 1): BoostLook => ({ color: vivid(hex), dim: vivid(hex).multiplyScalar(0.75), scale, trail });
const DRIFT_LOOKS = [look(TIER_COLORS[0], 0.75, 0.6), look(TIER_COLORS[1], 1.05, 0.85), look(TIER_COLORS[2], 1.4, 1.15)];
const LOOKS: Record<BoostSource, BoostLook> = {
  none: DRIFT_LOOKS[0], drift: DRIFT_LOOKS[0],
  launch: look(0xff8a2a, 1.1), trick: look(0xb8f25a, 1.0), coin: look(0xf0c060, 0.3, 0),
  pad: look(0x5ab8ff, 1.35, 1.2), item: look(0xff7a1a, 1.55, 1.3), draft: look(0xdfeaff, 0.85, 0.8),
  glide: look(0x8fe0ff, 0.9), rail: look(0xffc080, 0.9), wall: look(0xffc080, 0.9),
};
function boostLook(src: BoostSource, level: number): BoostLook {
  return src === 'drift' || ((src === 'rail' || src === 'wall' || src === 'trick') && level > 0) ? DRIFT_LOOKS[clamp(level, 1, 3) - 1] : LOOKS[src] ?? DRIFT_LOOKS[0];
}

class Trail {
  on = false;
  p = new THREE.Vector3();
  s = new THREE.Vector3();
  t = 0;
  a = 0;
  constructor(private pool: RibbonPool, private minStep: number, private facing: boolean, private width: number) {}
  push(p: THREE.Vector3, up: THREE.Vector3, c: THREE.Color, a: number, width = this.width, spread?: THREE.Vector3) {
    if (!this.on) {
      this.on = true; this.p.copy(p); this.t = this.pool.time; this.a = 0; this.s.set(0, 0, 0);
      return;
    }
    _d.subVectors(p, this.p);
    const len = _d.length();
    if (len > 6) { this.on = false; return; }
    if (len < this.minStep) return;
    _d.divideScalar(len);
    if (spread) _s.copy(spread);
    else if (this.facing) _s.copy(_d).multiplyScalar(width);
    else _s.crossVectors(up, _d).normalize().multiplyScalar(width);
    if (this.s.lengthSq() === 0) this.s.copy(_s);
    this.pool.seg(this.p, p, this.t, this.s, _s, c, this.a, a);
    this.p.copy(p); this.s.copy(_s); this.t = this.pool.time; this.a = a;
  }
}
const _d = new THREE.Vector3(), _s = new THREE.Vector3();

interface Track {
  q: THREE.Quaternion;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  marks: Trail[];
  trails: Trail[];
  ribbons: Trail[];
  acc: number[];
  flame: number;
  look: BoostLook;
  flash: number;
  seen: number;
  raw: THREE.Vector3;
  wallN: THREE.Vector3;
  glintAt: number;
  puffs: number;
  shift: number;
  wake: Trail[];
}

const MAX_DIST = 90;
/** Largest radius, in metres, of a camera-facing glow or ring. */
const MAX_SPRITE = 0.5;
const chargeOf = (k: KartState) => clamp(Math.round(Math.max(k.driftDir !== 0 ? k.driftLevel : 0, ext(k, 'moveLevel'))), 0, 3);

export function createKartFx(): KartFx {
  const root = new THREE.Group();
  root.name = 'kartfx';
  let rng = new Rng(1337);
  const sparks = new ParticlePool(4000, 5, false);
  const smoke = new ParticlePool(1400, 3);
  const marks = new RibbonPool(3000, 7, false, 2);
  const trails = new RibbonPool(2500, 0.26, true, 4);
  const wake = new RibbonPool(1500, 1.6, false, 2, true);
  root.add(wake.mesh, marks.mesh, smoke.mesh, trails.mesh, sparks.mesh);

  const tracks = new Map<number, Track>();
  const byId = new Map<number, KartState>();
  const queue: KartEvent[] = [];
  let frame = 0, time = 0;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3(), cam = new THREE.Vector3();
  const dir = new THREE.Vector3(), rel = new THREE.Vector3(), bias = new THREE.Vector3(), fwd = new THREE.Vector3(), side = new THREE.Vector3(), spread = new THREE.Vector3(), mq = new THREE.Quaternion();

  const trackOf = (id: number): Track => {
    let t = tracks.get(id);
    if (!t) {
      const mk = (pool: RibbonPool, step: number, f: boolean, wd: number) => [new Trail(pool, step, f, wd), new Trail(pool, step, f, wd)];
      t = { q: new THREE.Quaternion(), pos: new THREE.Vector3(), vel: new THREE.Vector3(), marks: mk(marks, 0.5, false, 0.13), trails: mk(trails, 0.4, true, 0.06), ribbons: mk(trails, 0.4, true, 0.07), acc: [0, 0, 0, 0, 0, 0, 0], flame: 0, look: DRIFT_LOOKS[0], flash: 0, seen: 0, raw: new THREE.Vector3(), wallN: new THREE.Vector3(), glintAt: -1, puffs: 0, shift: 0, wake: [new Trail(wake, 0.7, false, 0.3), new Trail(wake, 0.7, false, 0.22), new Trail(wake, 0.7, false, 0.22)] };
      tracks.set(id, t);
    }
    return t;
  };
  const R = RIG.rearWheel, E = RIG.exhaust;
  const at = (t: Track, x: number, y: number, z: number, o = v) => o.set(x, y, z).applyQuaternion(t.q).add(t.pos);
  const local = (t: Track, x: number, y: number, z: number) => dir.set(x, y, z).applyQuaternion(t.q);
  const carry = (e: Emit, t: Track, f: number) => { e.cx = t.vel.x * f; e.cy = t.vel.y * f; e.cz = t.vel.z * f; return e; };
  const vel = (e: Emit, d: THREE.Vector3) => { e.vx = d.x; e.vy = d.y; e.vz = d.z; return e; };

  function puff(t: Track, p: THREE.Vector3, c: THREE.Color, a: number, size: number, life: number, d: THREE.Vector3, carryF = 0.35) {
    const e = vel(carry(smoke.begin(p.x, p.y, p.z, c, size, life * rng.range(0.75, 1.25), Shape.Smoke), t, carryF), d);
    e.a = a; e.grow = 1.8; e.drag = 3; e.stretch = rng.range(0, 6.28);
    smoke.push();
  }
  function spark(pool: ParticlePool, t: Track, p: THREE.Vector3, c: THREE.Color, size: number, life: number, d: THREE.Vector3, carryF: number, grav = 12) {
    const e = vel(carry(pool.begin(p.x, p.y, p.z, c, size, life * rng.range(0.6, 1.3), Shape.Streak), t, carryF), d);
    e.grav = grav; e.grow = -0.6; e.stretch = 0.03; e.floor = t.shift ? -1e9 : t.pos.y + 0.02;
    pool.push();
  }
  /** Water droplet. */
  function drop(t: Track, p: THREE.Vector3, d: THREE.Vector3, life: number) {
    const e = vel(carry(smoke.begin(p.x, p.y, p.z, FOAM, rng.range(0.025, 0.045), life * rng.range(0.7, 1.2), Shape.Streak), t, 0.82), d);
    e.grav = 14; e.stretch = 0.025; e.a = 0.85; e.grow = 0.3;
    smoke.push();
  }
  function flash(t: Track, p: THREE.Vector3, c: THREE.Color, size: number, life: number, shape: Shape = Shape.Glow, grow = 0.5, a = 1) {
    // Camera-facing sprites stay small enough to leave the driver visible.
    if (shape !== Shape.Ground) size = Math.min(size, MAX_SPRITE / (1 + grow));
    const e = carry(sparks.begin(p.x, p.y, p.z, c, size, life, shape), t, 1);
    e.grow = grow; e.a = a;
    sparks.push();
  }
  function burst(t: Track, p: THREE.Vector3, c: THREE.Color, n: number, speed: number, size: number, life: number, carryF: number, bias?: THREE.Vector3) {
    for (let i = 0; i < n; i++) {
      rel.set(rng.signed(), rng.range(-0.2, 1), rng.signed()).normalize();
      if (bias) rel.addScaledVector(bias, 1.3).normalize();
      rel.multiplyScalar(speed * rng.range(0.4, 1.1));
      spark(sparks, t, p, i % 7 === 0 ? WHITE : c, size * rng.range(0.7, 1.2), life, rel, carryF);
    }
  }
  function ring(t: Track, c: THREE.Color, n: number, speed: number, size: number, a: number) {
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2 + rng.signed(0.2);
      w.set(t.pos.x + Math.cos(th) * 0.7, t.pos.y + 0.2, t.pos.z + Math.sin(th) * 0.95);
      rel.set(Math.cos(th) * speed, rng.range(0.3, 1), Math.sin(th) * speed);
      puff(t, w, c, a, size, 0.7, rel, 0.7);
    }
  }

  function handle(e: KartEvent) {
    const k = byId.get(e.kart);
    if (!k || dist2(k) > MAX_DIST * MAX_DIST) return;
    const t = trackOf(k.id);
    switch (e.type) {
      case 'chargeLevel': {
        const i = clamp(e.level, 1, 3) - 1;
        const c = TIER[i];
        for (const s of [-1, 1]) {
          at(t, s * (R.x + 0.1), 0.2, R.z + 0.2, w);
          flash(t, w, c, 0.35 + i * 0.1, 0.25, Shape.Glow, 0.5, 0.8);
          flash(t, w, c, 0.15 + i * 0.03, 0.25, Shape.Ring, 1.2, 0.7);
          rel.set(s * 0.6, 0.6, 0.5).applyQuaternion(t.q);
          if (k.mode === 'wall') rel.copy(local(t, 0, 1, 0.3));
          burst(t, w, c, 14 + i * 10, 5 + i * 1.5, 0.026 + i * 0.006, 0.4, 0.97, bias.copy(rel));
        }
        if (k.mode === 'ground') {
          for (let j = 0; j <= i; j++) flash(t, at(t, 0, 0.08, 0.3, w), c, 0.8 + j * 0.45, 0.35, Shape.Ground, 0.9, 0.6);
        }
        t.flash = 1;
        break;
      }
      case 'boostStart': {
        const l = boostLook(e.source, e.level);
        if (e.source === 'coin') break;
        for (const s of [-1, 1]) {
          at(t, s * E.x, E.y, E.z + 0.1, w);
          flash(t, w, l.color, 0.4 * l.scale, 0.25, Shape.Glow, 0.5, BOOST_GAIN);
          flash(t, w, l.color, 0.1 * l.scale, 0.22, Shape.Ring, 1.5, 0.7 * BOOST_GAIN);
          burst(t, w, l.color, Math.round(10 * l.scale), 7, 0.025, 0.3, 0.95, local(t, 0, 0.2, 1));
        }
        break;
      }
      case 'boostEnd':
        for (const s of [-1, 1]) puff(t, at(t, s * E.x, E.y, E.z + 0.1), SMOKE, 0.25, 0.12, 0.5, local(t, 0, 0.5, 3), 0.8);
        break;
      case 'stall':
        for (let i = 0; i < 12; i++) puff(t, at(t, (i % 2 ? 1 : -1) * E.x, E.y, E.z), SOOT, 0.5, 0.2, 1.1, local(t, rng.signed(2), rng.range(0.5, 3), rng.range(1, 4)), 0);
        burst(t, at(t, 0, E.y, E.z, w), SPARK, 10, 4, 0.02, 0.3, 1);
        break;
      case 'hop':
      case 'driftStart':
        for (const s of [-1, 1]) for (let i = 0; i < 2; i++) if (e.source === 'rail' || e.source === 'wall') burst(t, at(t, 0, 0.05, 0.4, w), SPARK, 6, 5, 0.025, 0.3, 0.95);
        else puff(t, at(t, s * R.x, 0.12, R.z), DUST[k.surface] ?? SMOKE, 0.3, 0.16, 0.45, local(t, s * 2, 0.5, 1), 0.75);
        break;
      case 'land': {
        const f = clamp(e.value / Math.max(1, tuning.air.landImpactRef), 0.15, 1.2);
        ring(t, DUST[k.surface] ?? SMOKE, Math.round(8 + f * 14), 3 + f * 5, 0.2 + f * 0.12, 0.3 + f * 0.15);
        break;
      }
      case 'wall': {
        const n = t.wallN.set(k.knock.x, 0, k.knock.z);
        if (n.lengthSq() < 0.01) n.set(-Math.sin(k.heading), 0, -Math.cos(k.heading)).negate();
        n.normalize();
        w.copy(t.pos).addScaledVector(n, -tuning.wall.radius * 0.9); w.y += 0.4;
        const f = clamp(e.value / 15, 0.3, 1.4);
        burst(t, w, SPARK, Math.round(18 + f * 30), 6 + f * 6, 0.03, 0.5, 0.8, n);
        flash(t, w, SPARK, 0.5 * f + 0.2, 0.2);
        puff(t, w, SMOKE, 0.35, 0.3, 0.6, rel.copy(n).multiplyScalar(2), 0.6);
        break;
      }
      case 'bump': {
        const o = tracks.get(e.level);
        if (o && e.level < e.kart) break; // both karts emit; draw once
        rel.set(k.knock.x, 0, k.knock.z);
        if (o && byId.has(e.level)) { w.lerpVectors(t.pos, o.pos, 0.5); }
        else w.copy(t.pos).addScaledVector(rel.normalize(), -0.8);
        w.y += 0.4;
        const f = clamp(e.value / 12, 0.3, 1.3);
        burst(t, w, SPARK, Math.round(12 + f * 18), 5 + f * 4, 0.028, 0.4, 0.95);
        flash(t, w, WHITE, 0.4 + f * 0.3, 0.18);
        break;
      }
      case 'coin': {
        // Brief glints low beside the nose, quieter for a kart close to the camera (the player)
        // and throttled so a row of pickups doesn't pile up.
        const near = dist2(k) < 100;
        if (time - t.glintAt < 0.1) break;
        t.glintAt = time;
        for (const s of [-1, 1]) {
          at(t, s * 0.8, near ? 0.32 : 0.45, -0.55, w);
          flash(t, w, GULI[(Math.round(e.value) + (s > 0 ? 1 : 0)) % 2], near ? 0.13 : 0.18, 0.16, Shape.Glint, 0.2, near ? 0.7 : 0.9);
          for (let i = 0; i < (near ? 1 : 2); i++) {
            const p = carry(sparks.begin(w.x, w.y, w.z, GULI[1 - i], 0.025, 0.14, Shape.Fleck), t, 1);
            vel(p, local(t, s * rng.range(0.8, 1.6), rng.range(0.2, 0.8), rng.range(-0.5, 0.5)));
            p.a = 0.8; p.stretch = rng.range(0, 3);
            sparks.push();
          }
        }
        break;
      }
      case 'trick':
        // Flat under the wheels so it never covers the driver.
        at(t, 0, -0.05, 0, w);
        flash(t, w, LOOKS.trick.color, 0.7, 0.3, Shape.Ground, 0.8, 0.6);
        break;
      case 'knocked':
        ring(t, DUST.road, 12, 4, 0.3, 0.45);
        burst(t, at(t, 0, 0.6, 0, w), SPARK, 24, 8, 0.03, 0.5, 0.9);
        break;
      case 'respawn':
      case 'recoverStart':
        ring(t, DUST.road, 10, 5, 0.3, 0.3);
        break;
      case 'surface':
        if (k.onOffroad && Math.abs(k.speed) > 5) ring(t, DUST[k.surface] ?? SMOKE, 6, 3, 0.25, 0.35);
        break;
      case 'splash': {
        const f = clamp(e.value, 0.15, 1);
        for (let i = 0; i < 8 + f * 30; i++) {
          const s = i % 2 ? 1 : -1;
          drop(t, at(t, s * 0.7, 0.15, rng.range(-0.8, 0.7), w), local(t, s * rng.range(2, 4 + f * 4), rng.range(2.5, 4 + f * 5), rng.range(-1, 3)), 0.5);
        }
        ring(t, DUST.water, Math.round(5 + f * 10), 3 + f * 4, 0.25, 0.4);
        flash(t, w.set(t.pos.x, t.pos.y + 0.06, t.pos.z), FOAM, 0.9, 0.4, Shape.Ground, 1.5, 0.5);
        break;
      }
      case 'railStart':
      case 'wallRideStart':
        burst(t, at(t, 0, 0.05, 0.5, w), SPARK, 16, 6, 0.028, 0.35, 0.93);
        break;
      default:
        break;
    }
  }

  /** Where a grinding kart meets the rail or wall. */
  function contact(t: Track, k: KartState, s: number, o: THREE.Vector3) {
    return k.mode === 'rail' ? at(t, s * 0.1, 0.03, rng.range(0.9, 1.15), o) : at(t, s * R.x, 0.06, R.z + 0.1, o);
  }
  /** A row of `lvl` marks low behind the bumper, squared to the direction of travel. */
  function tierMarks(t: Track, lvl: number, a: number, riding: boolean) {
    fwd.set(t.vel.x, 0, t.vel.z);
    if (fwd.lengthSq() < 4) fwd.set(0, 0, -1).applyQuaternion(t.q).setY(0);
    fwd.normalize();
    side.set(-fwd.z, 0, fwd.x);
    const pop = 1 + t.flash * 0.5;
    for (let j = 0; j < lvl; j++) {
      v.copy(t.pos).addScaledVector(fwd, riding ? -1.25 : -1.5).addScaledVector(side, (j - (lvl - 1) / 2) * 0.4);
      v.y += riding ? 0.45 : 0.25;
      sparks.sprite(v.x, v.y, v.z, TIER[lvl - 1], a, 0.2 * pop, TIER_MARK[lvl - 1]);
    }
  }

  function dist2(k: KartState) {
    return (k.pos.x - cam.x) ** 2 + (k.pos.y - cam.y) ** 2 + (k.pos.z - cam.z) ** 2;
  }
  /** Number of emissions this frame for `rate` per second. */
  function emitN(t: Track, slot: number, rate: number, dt: number) {
    t.acc[slot] += rate * dt;
    const n = Math.floor(t.acc[slot]);
    t.acc[slot] -= n;
    return Math.min(n, 20);
  }
  const stopAll = (t: Track) => { for (const l of [t.marks, t.trails, t.ribbons, t.wake]) for (const x of l) x.on = false; };

  function update(karts: readonly KartState[], dt: number, camera: THREE.Camera) {
    dt = clamp(dt || 0, 0, 0.1);
    time += dt;
    frame++;
    camera.getWorldPosition(cam);
    marks.advance(dt);
    trails.advance(dt);
    wake.advance(dt);
    byId.clear();
    for (const k of karts) {
      byId.set(k.id, k);
      const t = trackOf(k.id);
      v.set(k.pos.x, k.pos.y, k.pos.z);
      if (t.seen === 0 || v.distanceToSquared(t.raw) > 400) { stopAll(t); t.vel.set(k.vel.x, k.vel.y, k.vel.z); }
      else if (dt > 0) {
        // Measured motion, so carried particles stay locked to what is drawn.
        w.subVectors(v, t.raw).divideScalar(dt);
        if (w.lengthSq() > 1e-4 || Math.abs(k.speed) < 1) t.vel.copy(w);
      }
      t.pos.copy(v); t.raw.copy(v);
      kartQuat(t.q, k);
      const shift = (t.shift = movePose(mq, k, t.shift, dt));
      if (shift) t.pos.addScaledVector(v.set(1, 0, 0).applyQuaternion(t.q), shift);
      t.q.multiply(mq);
      t.seen = frame;
    }
    for (const e of queue) handle(e);
    queue.length = 0;

    const load = sparks.free < 800 ? 0.5 : 1;
    for (const k of karts) {
      const t = tracks.get(k.id)!;
      const d2 = dist2(k);
      if (d2 > MAX_DIST * MAX_DIST || k.mode === 'recover') { stopAll(t); t.flame = 0; continue; }
      const lod = (d2 > 1600 ? 0.4 : 1) * load;
      const speed = Math.abs(k.speed);
      up.set(k.up.x, k.up.y, k.up.z);
      const grounded = (k.mode === 'ground' && !k.hopping) || (k.mode === 'knocked' && k.groundDist < 0.1);
      const drifting = k.driftDir !== 0 && grounded;
      const sliding = drifting || (k.mode === 'knocked' && grounded && t.vel.lengthSq() > 9);
      const tier = chargeOf(k) - 1;
      const riding = k.mode === 'wall' || k.mode === 'rail' || (k.mode === 'ground' && tier >= 0);
      const water = k.onWater || k.surface === 'water';
      const loose = k.onOffroad || water;
      const rail = k.mode === 'rail', wall = k.mode === 'wall';
      const dust = DUST[k.surface] ?? DUST.dirt;
      t.flash = damp(t.flash, 0, 8, dt);

      // Tyre marks.
      for (let i = 0; i < 2; i++) {
        const m = t.marks[i];
        if (sliding && !loose) m.push(at(t, (i ? 1 : -1) * R.x, 0.025, R.z), up, MARK, 0.45);
        else if (grounded && k.onOffroad && k.surface !== 'water' && speed > 3) m.push(at(t, (i ? 1 : -1) * R.x, 0.025, R.z), up, _c.copy(dust).multiplyScalar(0.3), 0.3, 0.11);
        else m.on = false;
      }

      // Drift smoke.
      if (sliding && !loose) {
        const n = emitN(t, 0, 18 * lod, dt);
        for (let i = 0; i < n; i++) {
          const s = (t.puffs++ & 1) ? -1 : 1;
          at(t, s * R.x, 0.4, R.z + 0.3 + rng.range(0, 0.6));
          puff(t, v, SMOKE, 0.2, rng.range(0.4, 0.55), 1.0, local(t, k.driftDir * rng.range(0.5, 2.5), rng.range(0.3, 0.9), rng.range(0, 3)), rng.range(0.68, 0.8));
        }
      }

      // Grinding sparks on rails and walls before any charge builds.
      if ((rail || wall) && tier < 0) {
        const n = emitN(t, 6, 60 * lod, dt);
        for (let i = 0; i < n; i++) {
          const s = i % 2 ? 1 : -1;
          contact(t, k, s, v);
          spark(sparks, t, v, SPARK, 0.022, 0.22, local(t, s * rng.range(0.2, 0.7), rng.range(0.2, 0.6), 1).normalize().multiplyScalar(rng.range(4, 8)), 0.93);
        }
      }

      // Charge sparks and ribbons.
      if (tier >= 0) {
        const f = TIER_FX[tier], c = TIER[tier];
        const n = emitN(t, 1, f.rate * 2 * lod * (rail ? 2 : grounded || riding ? 1 : 0.4), dt);
        for (let i = 0; i < n; i++) {
          const s = (i + frame) % 2 ? -1 : 1;
          if (rail || wall) contact(t, k, s, v);
          else at(t, s * (R.x + rng.range(-0.05, 0.16)), 0.08, R.z + 0.15);
          local(t, s * rng.range(rail ? 0.6 : 0.1, rail ? 1.6 : wall ? 0.8 : 0.5) + k.driftDir * 0.45, rng.range(rail ? 0.4 : 0.15, rail ? 1.1 : 0.75), rng.range(0.6, 1.2)).normalize().multiplyScalar(f.speed * rng.range(0.6, 1.3));
          // Tier 1 throws round embers only; one in eight of the higher tiers carries the tier's shape.
          const mote = tier === 0 ? !rail || rng.next() < 0.5 : rng.next() < 0.12;
          const shape = !mote ? Shape.Streak : tier === 0 ? Shape.Glow : TIER_MARK[tier];
          const size = !mote ? f.size * rng.range(0.8, 1.25) : tier === 0 ? 0.1 : 0.1;
          const e = vel(carry(sparks.begin(v.x, v.y, v.z, c, size, f.life * rng.range(0.6, 1.3) * (mote ? 1.5 : 1), shape), t, 0.95), dir);
          e.grav = 14; e.grow = -0.5; e.stretch = mote ? 0 : 0.03 + tier * 0.008; e.floor = k.mode === 'wall' ? -1e9 : t.pos.y + 0.02;
          // Spread emissions across the frame.
          const back = rng.next() * dt;
          e.x += e.vx * back; e.y += e.vy * back; e.z += e.vz * back;
          sparks.push();
        }
      }
      for (let i = 0; i < 2; i++) {
        const r = t.ribbons[i];
        if (tier >= 1) {
          const s = i ? 1 : -1;
          const wob = Math.sin(time * 24 + i * 2) * 0.04;
          r.push(rail ? at(t, s * 0.12, 0.06 + wob, 1.0) : at(t, s * (R.x + 0.08), 0.16 + wob, R.z + 0.2), up, TIER[tier], 1, TIER_FX[tier].ribbon);
        } else r.on = false;
      }

      // Surface dust.
      // Water: a V wake, a churned centre wash, and spray off the bow and stern.
      const wet = water && grounded && speed > 3;
      const wash = wet ? clamp(k.ext?.waterWake ?? speed / 28, 0.2, 1) : 0;
      if (wet) {
        fwd.set(t.vel.x, 0, t.vel.z);
        if (fwd.lengthSq() < 1) fwd.set(-Math.sin(k.heading), 0, -Math.cos(k.heading));
        fwd.normalize();
        side.crossVectors(fwd, up).normalize();
        v.copy(t.pos).addScaledVector(fwd, -0.6); v.y += 0.05;
        t.wake[0].push(v, up, FOAM, 0.75 * wash, 0, spread.copy(side).multiplyScalar(55));
        for (let i = 1; i < 3; i++) {
          const s = i === 1 ? 1 : -1;
          v.copy(t.pos).addScaledVector(fwd, 0.7).addScaledVector(side, s * 0.75); v.y += 0.06;
          t.wake[i].push(v, up, FOAM, 0.8 * wash, 0, spread.copy(side).multiplyScalar(s * (10 + 10 * wash)));
        }
        const spray = ext(k, 'waterSlipSpeed') * 0.2;
        const n = emitN(t, 2, (40 + 70 * wash) * lod, dt);
        for (let i = 0; i < n; i++) {
          const s = (t.puffs++ & 1) ? 1 : -1;
          if (i % 3 === 0) drop(t, at(t, s * 0.65, 0.1, -0.5), local(t, s * rng.range(2.5, 5) - spray, rng.range(2, 4.5), rng.range(0.5, 3)), 0.5);
          else if (i % 3 === 1) drop(t, at(t, s * rng.range(0.1, 0.6), 0.1, 0.95), local(t, s * rng.range(0.3, 2.5) - spray, rng.range(2.5, 5.5), rng.range(2, 6)), 0.55);
          else if (rng.next() < 0.5) puff(t, at(t, s * 0.75, 0.25, rng.range(0.2, 1.1)), FOAM, 0.4, 0.28, 0.55, local(t, s * rng.range(2, 4), rng.range(1.2, 2.8), rng.range(1, 4)), 0.8);
        }
      } else for (const x of t.wake) x.on = false;

      if (loose && !water && grounded && speed > 3) {
        const n = emitN(t, 2, (12 + speed * 1.6) * lod, dt);
        for (let i = 0; i < n; i++) {
          const s = rng.next() < 0.5 ? -1 : 1;
          at(t, s * R.x, 0.15, R.z + 0.2);
          puff(t, v, dust, k.surface === 'sand' ? 0.42 : 0.34, k.surface === 'sand' ? 0.3 : 0.24, k.surface === 'sand' ? 1.1 : 0.8, local(t, s * rng.range(0, 2), rng.range(1, 3), rng.range(2, 5)), 0.65);
          if (rng.next() < 0.6) {
            const e = vel(carry(smoke.begin(v.x, v.y, v.z, k.surface === 'grass' ? GRASS : _c.copy(dust).multiplyScalar(0.5), 0.05, 0.6, Shape.Fleck), t, 0.7), local(t, s * rng.range(0, 3), rng.range(2, 5), rng.range(2, 6)));
            e.grav = 16; e.stretch = rng.range(0, 3);
            smoke.push();
          }
        }
      }

      // Stall soot.
      if (k.stallTime > 0) {
        const n = emitN(t, 3, 28 * lod, dt);
        for (let i = 0; i < n; i++) puff(t, at(t, (rng.next() < 0.5 ? -1 : 1) * E.x, E.y, E.z), SOOT, 0.4, 0.15, 1.0, local(t, rng.signed(1.2), rng.range(1.5, 3.5), rng.range(1, 3)), 0.2);
      }

      // Boost flames and light trail.
      const on = k.boostTime > 0 && k.boostSource !== 'none';
      if (on) t.look = boostLook(k.boostSource, k.boostLevel);
      t.flame = damp(t.flame, on ? 1 : 0, on ? 18 : 8, dt);
      const L = t.look;
      if (t.flame > 0.02) {
        const fadeEnd = (on ? clamp(k.boostTime / 0.15, 0.4, 1) : 1) * (L.trail > 0 ? 1 : 0.45);
        for (let i = 0; i < 2; i++) {
          const s = i ? 1 : -1;
          const g = t.flame * fadeEnd;
          if (on && L.trail > 0) t.trails[i].push(at(t, s * (E.x + 0.3), E.y + 0.05, E.z + 0.9), up, L.color, 0.8 * g * BOOST_GAIN, 0.05 * L.trail);
          else t.trails[i].on = false;
        }
        if (on && d2 < 1600 && L.trail > 0) {
          const n = emitN(t, 4, 30 * L.scale * load * BOOST_GAIN, dt);
          for (let i = 0; i < n; i++) spark(sparks, t, at(t, (i % 2 ? 1 : -1) * E.x, E.y, E.z + 0.2), L.color, 0.03, 0.25, local(t, rng.signed(1.5), rng.signed(1.5), rng.range(6, 12)), 0.9, 0);
        }
      } else for (const r of t.trails) r.on = false;

      // Draft streaks.
      if (k.drafting && d2 < 900) {
        // Streamlines run from the leader's tail back past both flanks, thickening as charge builds.
        const ch = clamp(k.draftCharge, 0, 1);
        const lead = k.ext?.draftLead !== undefined ? tracks.get(k.ext.draftLead) : undefined;
        const gap = lead ? clamp(lead.pos.distanceTo(t.pos) - 1, 2, 10) : 6;
        const n = emitN(t, 5, 22 + 40 * ch, dt);
        for (let i = 0; i < n; i++) {
          const s = (i + frame) % 2 ? -1 : 1;
          at(t, s * rng.range(0.5, 0.9), rng.range(0.3, 1.3), -gap + rng.range(0, 1));
          const sp = 20;
          const e = vel(carry(sparks.begin(v.x, v.y, v.z, WIND, 0.022 + 0.012 * ch, (gap + 2) / sp, Shape.Streak), t, 1), local(t, (s * 0.6 * sp) / gap, rng.signed(0.5), sp));
          e.a = 0.45 + 0.45 * ch; e.stretch = 0.08;
          sparks.push();
        }
      }
    }

    sparks.update(dt);
    smoke.update(dt);

    // Per-frame glows attached to the wheels.
    for (const k of karts) {
      const t = tracks.get(k.id)!;
      if (dist2(k) > 2500) continue;
      const lvl = chargeOf(k);
      if (lvl > 0) {
        const i = lvl - 1, f = TIER_FX[i], c = TIER[i];
        const pulse = 1 + 0.2 * Math.sin(time * 40 + k.id) + t.flash * 0.6;
        const rail = k.mode === 'rail';
        for (const s of rail ? CENTRE_SIDE : SIDES) {
          if (rail) at(t, 0, 0.02, 1.25);
          else at(t, s * (R.x + 0.12), 0.18, R.z + 0.28);
          // Lift toward the camera so the tyre doesn't swallow it.
          sparks.sprite(v.x, v.y + 0.05 * i, v.z, c, 0.85, Math.min(MAX_SPRITE, f.glow * pulse * 1.6));
          at(t, s * (R.x + 0.12), 0.04, R.z + 0.28, w);
          if (k.mode === 'ground') sparks.sprite(w.x, w.y, w.z, c, 0.45 + i * 0.1, 0.4 + i * 0.2, Shape.Pool);
        }
        tierMarks(t, lvl, 1, rail || k.mode === 'wall');
        if (i === 2 && !rail) {
          // Crackle arc joining the rear wheels under the bumper.
          const N = 10, beat = 0.7 + 0.3 * Math.sin(time * 18);
          for (let pass = 0; pass < 2; pass++) {
            at(t, -R.x, 0.12, R.z + 0.25, w);
            for (let j = 1; j <= N; j++) {
              const u = j / N, mid = Math.sin(u * Math.PI);
              at(t, (u * 2 - 1) * R.x, 0.12 + mid * 0.12 + (j < N ? rng.signed(0.045) : 0), R.z + 0.28 + Math.min(1, mid * 2) * 0.22);
              sparks.line(w, v, pass ? WHITE : c, beat * (pass ? 0.35 : 1), pass ? 0.02 : 0.08);
              w.copy(v);
            }
          }
        }
      }
      else if (k.boostTime > 0 && k.boostLevel > 0 && dist2(k) < 400) tierMarks(t, k.boostLevel, clamp(k.boostTime / 0.2, 0, 1) * 0.85, false);
      if (t.flame > 0.05) {
        const L = t.look, minor = L.trail > 0 ? 1 : 0.5;
        const glowA = t.flame * BOOST_GAIN * (L.trail > 0 ? 1 : 0.4);
        for (const s of [-1, 1]) {
          const len = (0.5 + 0.9 * L.scale) * t.flame * minor * (0.85 + 0.15 * Math.sin(time * 47 + s));
          const wid = (0.13 + 0.13 * L.scale) * minor;
          for (let j = 9; j >= 0; j--) {
            const u = j / 9;
            // Splay outward a little so the jets read from straight behind.
            at(t, s * (E.x + 0.03 + u * len * 0.32) + rng.signed(0.03 * u), E.y + u * len * 0.06 + rng.signed(0.03 * u), E.z + 0.15 + u * len);
            const prof = Math.sin(Math.min(1, 0.35 + u * 1.1) * Math.PI) * (0.85 + rng.next() * 0.3);
            sparks.sprite(v.x, v.y, v.z, L.dim, glowA * (0.75 - u * 0.6), Math.min(MAX_SPRITE, wid * (0.5 + prof)));
          }
        }
        at(t, 0, 0.04, E.z + 0.6);
        sparks.sprite(v.x, v.y, v.z, t.look.color, 0.28 * glowA * minor, 1.1 * t.look.scale, Shape.Pool);
      }
    }
    if (tracks.size > karts.length) for (const [id, t] of tracks) if (t.seen !== frame) tracks.delete(id);
  }
  const _c = new THREE.Color();
  
  return {
    root,
    onEvent(e) { if (queue.length < 64) queue.push(e); },
    update,
    clear() {
      queue.length = 0;
      tracks.clear();
      sparks.clear(); smoke.clear(); marks.clear(); trails.clear(); wake.clear();
      rng = new Rng(1337);
      frame = 0; time = 0;
    },
    dispose() {
      root.removeFromParent(); root.clear();
      sparks.dispose(); smoke.dispose(); marks.dispose(); trails.dispose(); wake.dispose();
      tracks.clear(); byId.clear(); queue.length = 0;
    },
  };
}
