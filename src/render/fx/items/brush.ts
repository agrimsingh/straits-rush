import * as THREE from 'three';
import { clamp, type Vec3 } from '../../../core/math';
import { FxLight, Shape, type FxKit, type ParticleInit, type ShapeId } from '../lib';

export type C = THREE.Color;
/** Linear colour. */
export const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
export const hex = (h: number) => new THREE.Color(h);

// Albedos for lit matter.
export const DUST = rgb(0.4, 0.38, 0.35), AIR = rgb(0.55, 0.56, 0.57), SOOT = rgb(0.2, 0.19, 0.18), STEAM = rgb(0.72, 0.68, 0.62);
export const FROST = rgb(0.68, 0.72, 0.75), MIST = rgb(0.7, 0.73, 0.75), WATER = rgb(0.72, 0.75, 0.77), PAPER = rgb(0.72, 0.71, 0.68);
export const COFFEE = rgb(0.42, 0.25, 0.12), GRIT = rgb(0.12, 0.11, 0.1);
export const PANDAN = rgb(0.2, 0.42, 0.24), ROSE = rgb(0.55, 0.2, 0.25), GULA = rgb(0.24, 0.12, 0.05);
export const RATTAN = rgb(0.55, 0.36, 0.14), TANGERINE = rgb(0.7, 0.26, 0.07);
export const PINK = rgb(0.6, 0.17, 0.33), CHARCOAL = rgb(0.08, 0.08, 0.09);
export const ODOUR = rgb(0.5, 0.52, 0.2), HUSK = rgb(0.3, 0.3, 0.08), FLESH = rgb(0.75, 0.58, 0.16), COBALT = rgb(0.1, 0.16, 0.55);
// Emission.
export const HOT = rgb(1, 0.72, 0.36), EMBER = rgb(1, 0.28, 0.04), CARAMEL = rgb(1, 0.42, 0.1), CREAM = rgb(1, 0.7, 0.4);
export const TEAL = rgb(0.08, 0.8, 0.7), GOLD = rgb(1, 0.62, 0.2), BULB = rgb(1, 0.66, 0.3), CRIMSON = rgb(1, 0.07, 0.05);
export const ORANGE = rgb(1, 0.36, 0.05), KITE = rgb(1, 0.16, 0.5), ICE = rgb(0.7, 0.86, 1), SKY = rgb(0.3, 0.68, 1), STEEL = rgb(0.85, 0.9, 1);
export const PRISM = [GOLD, TEAL, GOLD, rgb(1, 0.45, 0.3), rgb(0.95, 0.4, 0.6), ICE], SHADE = rgb(0, 0, 0);

export interface O {
  c1?: C; i?: number; i1?: number; glow?: C; gi?: number; cover?: number; core?: number; param?: number;
  g?: number; drag?: number; turb?: number; wind?: number; str?: number; maxS?: number; cstr?: number; dec?: number;
  fin?: number; fout?: number; lift?: number; noFloor?: boolean; bounce?: number; asp?: number; push?: number;
  lit?: boolean; flat?: boolean; n?: Vec3; ax?: Vec3; rot?: number; seed?: number; lock?: boolean;
}

const KEYS = 'ax ay az nx ny nz'.split(' ') as (keyof ParticleInit)[];
const NONE: O = {};
const TAU = Math.PI * 2;

interface Flare { l: FxLight; p: THREE.Vector3; c: C; power: number; t: number; life: number; range: number; hold: boolean }

/**
 * Emission context for one effect at a time. Set `k` (detail), the carrier and `floor`, then emit.
 * Smoke spawned near the followed kart is thinned so it does not hide the kart.
 */
export class Brush {
  k = 1;
  floor = -1e5;
  frame = -1;
  /** Size multiplier for small debris and sparks seen from afar. */
  mag = 1;
  /** Fade this effect's particles before they reach the camera. */
  shy = false;
  private cv = new THREE.Vector3();
  private p: ParticleInit = { x: 0, y: 0, z: 0 };
  /** Followed kart, for thinning smoke around it. */
  readonly hero = new THREE.Vector3(0, -1e5, 0);
  private flares: Flare[];

  constructor(readonly fx: FxKit, lights = 2) {
    this.flares = Array.from({ length: lights }, () => ({ l: new FxLight(fx.light, 8), p: new THREE.Vector3(), c: new THREE.Color(), power: 0, t: 0, life: 0, range: 8, hold: false }));
  }

  get night() { return clamp(this.fx.light.night || 0, 0, 1); }
  /** Begin an effect. `v` is the carrier velocity. */
  begin(k: number, floor: number, v?: Vec3 | null, frame = -1) {
    this.k = k; this.floor = floor; this.frame = frame; this.mag = 1; this.shy = false;
    if (v) this.cv.set(v.x, v.y, v.z); else this.cv.set(0, 0, 0);
    return this;
  }
  /** Enlarge fine detail with distance from the camera. */
  afar(p: Vec3) { this.mag = 1 + clamp((Math.hypot(p.x - this.fx.cam.x, p.z - this.fx.cam.z) - 10) / 25, 0, 1) * 0.9; return this; }
  r(a: number, b: number) { return this.fx.range(a, b); }
  j(a: number) { return this.fx.jit(a); }
  pick<T>(a: readonly T[]) { return a[(this.fx.random() * a.length) | 0]; }
  /** Count scaled by detail. */
  n(count: number) { return this.fx.count(count * this.k); }
  /** Sprites grow a little when fewer are spent, so distant effects keep their mass. */
  get bulk() { return 1 + (1 - clamp(this.k, 0.2, 1)) * 0.5; }

  private fill(s: ShapeId, x: number, y: number, z: number, vx: number, vy: number, vz: number, carry: number, s0: number, s1: number, life: number, c: C, a: number, o: O, age: number) {
    const p = this.p, v = this.cv;
    for (const key of KEYS) (p as unknown as Record<string, unknown>)[key] = undefined;
    p.shape = s; p.lit = o.lit;
    p.x = x - v.x * age; p.y = y - v.y * age; p.z = z - v.z * age; p.age = age;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.cx = v.x * carry; p.cy = v.y * carry; p.cz = v.z * carry;
    p.carryDecay = o.dec ?? 1.2; p.carryStretch = o.cstr ?? (s === Shape.Smoke || s === Shape.Wisp ? 0.15 : undefined);
    p.frame = o.lock && this.frame >= 0 ? this.frame : undefined;
    if (o.lock && this.frame < 0) { p.cx = v.x; p.cy = v.y; p.cz = v.z; p.carryDecay = 0; }
    p.size = s0; p.size1 = s1; p.life = life; p.color = c; p.color1 = o.c1; p.alpha = a;
    p.intensity = o.i; p.intensity1 = o.i1; p.glow = o.glow; p.glowI = o.gi === undefined ? undefined : o.gi * 0.7; p.cover = o.cover; p.core = o.core; p.param = o.param;
    p.gravity = o.g; p.drag = o.drag; p.turb = o.turb; p.wind = o.wind; p.stretch = o.str; p.maxStretch = o.maxS;
    p.fadeIn = o.fin; p.fadeOut = o.fout; p.aspect = o.asp; p.push = o.push; p.rot = o.rot; p.seed = o.seed; p.bounce = o.bounce;
    if (this.shy) p.push = -1;
    p.floor = o.noFloor || this.floor < -9e4 ? undefined : this.floor + (o.lift ?? 0);
    if (o.flat) { p.ny = 1; p.push = 0; }
    else if (o.n) { p.nx = o.n.x; p.ny = o.n.y; p.nz = o.n.z; p.push = 0; }
    else if (o.ax) { p.ax = o.ax.x; p.ay = o.ax.y; p.az = o.ax.z; }
    return p;
  }

  get vel(): Vec3 { return this.cv; }
  thin(x: number, y: number, z: number, size: number) { return this.clear(x, y, z, size); }
  /** Fade vapour that sits on the followed kart or between it and the camera. */
  private clear(x: number, y: number, z: number, size: number) {
    const h = this.hero, dx = x - h.x, dz = z - h.z;
    if (dx * dx + dz * dz > 36 || Math.abs(y - h.y) > 5) return 1;
    let cx = this.fx.cam.x - h.x, cz = this.fx.cam.z - h.z;
    const l = Math.hypot(cx, cz) || 1; cx /= l; cz /= l;
    const along = dx * cx + dz * cz, side = Math.abs(dx * cz - dz * cx);
    if (along < -1) return 1;
    const cover = clamp(1.3 - (side - size * 0.25) / 1.3, 0, 1);
    return 1 - 0.6 * cover;
  }

  spawn(s: ShapeId, x: number, y: number, z: number, vx: number, vy: number, vz: number, carry: number, s0: number, s1: number, life: number, c: C, a: number, o: O = NONE, age = 0) {
    if (a <= 0.004) return;
    this.fx.spawn(this.fill(s, x, y, z, vx, vy, vz, carry, s0, s1, life, c, a, o, age));
  }
  /** One-frame sprite. */
  draw(s: ShapeId, x: number, y: number, z: number, size: number, c: C, a: number, o: O = NONE, t = 0) {
    if (a <= 0.004) return;
    this.fx.draw(this.fill(s, x, y, z, 0, 0, 0, 0, size, size, 1, c, a, o, 0), t);
  }

  /** Lit vapour. */
  smoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, carry: number, s0: number, s1: number, life: number, c: C, a: number, o: O = NONE, age = 0, s: ShapeId = Shape.Smoke) {
    const b = this.bulk;
    a *= this.clear(x, y, z, s1);
    // Volumes are fuller than sprites, and any that near the camera thin out.
    if (this.fx.rich) a *= 0.8 * clamp((Math.hypot(x - this.fx.cam.x, y - this.fx.cam.y, z - this.fx.cam.z) - 3) / 5, 0.2, 1);
    this.spawn(s, x, Math.max(y, this.floor + 0.12), z, vx, vy, vz, carry, s0 * b, s1 * b, life, c, a * Math.min(1.4, 0.4 + b * 0.6), { fin: 0.08, fout: 0.25, drag: 2.5, wind: 0.4, push: 0.3, ...o }, age);
  }
  /** Cluster of overlapping puffs. */
  puff(at: Vec3, count: number, radius: number, grow: number, life: number, c: C, a: number, o: { speed?: number; up?: number; carry?: number; dir?: Vec3; push?: number; s?: ShapeId } & O = {}) {
    const sp = o.speed ?? 1.5, n = Math.max(this.k > 0 ? 1 : 0, this.n(this.fx.rich ? count * 0.7 : count));
    for (let i = 0; i < n; i++) {
      const ang = this.r(0, TAU), dx = Math.cos(ang), dz = Math.sin(ang), v = sp * this.r(0.4, 1.1), d = o.dir, q = (o.push ?? 0) * this.r(0.5, 1.2);
      const { speed: _s, up, carry, dir: _d, push: _p, s, ...rest } = o;
      this.smoke(at.x + dx * radius * 0.4, at.y + this.j(radius * 0.4), at.z + dz * radius * 0.4,
        dx * v + (d ? d.x * q : 0), this.r(0, 1) * sp * 0.5 + (up ?? 0.4) + (d ? d.y * q : 0), dz * v + (d ? d.z * q : 0),
        carry ?? 0, radius * this.r(0.8, 1.2), grow * this.r(0.8, 1.25), life * this.r(0.75, 1.2), c, a, rest, 0, s);
    }
  }
  /** Low dust or mist rolling outward over the ground. */
  roll(at: Vec3, count: number, r0: number, speed: number, size: number, grow: number, life: number, c: C, a: number, o: O & { carry?: number; up?: number; rough?: number } = {}) {
    const { carry = 0, up = 0.5, rough = 0, ...rest } = o, n = this.n(this.fx.rich ? count * 0.7 : count), off = this.r(0, TAU);
    if (this.fx.rich) rest.asp ??= 1.8;
    for (let i = 0; i < n; i++) {
      const ang = off + ((i + this.fx.random()) / n) * TAU, dx = Math.cos(ang), dz = Math.sin(ang), v = speed * this.r(0.7, 1.15) * (1 + rough * (Math.sin(ang * 3 + off) * 0.6 + this.j(0.6))), rr = r0 * this.r(0.8, 1.2);
      this.smoke(at.x + dx * rr, at.y + 0.2 + size * 0.3, at.z + dz * rr, dx * v, up * this.r(0.3, 1.5), dz * v, carry, size * this.r(0.8, 1.2), grow * this.r(0.8, 1.2),
        life * this.r(0.75, 1.2), c, a * this.r(0.7, 1.2), { g: -0.2, drag: 3, str: 0.1, maxS: 2.2, fin: 0.05, ...rest });
    }
  }

  /** Fine sparks of varied length and speed. */
  sparks(at: Vec3, count: number, speed: number, o: { c?: C; c1?: C; up?: number; carry?: number; life?: number; dir?: Vec3; bias?: number; size?: number; i?: number; g?: number; flatv?: number; r?: number } = {}) {
    const n = this.n(count), d = o.dir, b = o.bias ?? 0.7;
    for (let i = 0; i < n; i++) {
      let x = this.j(1), y = this.r(-0.2, 1) * (o.flatv ?? 1), z = this.j(1);
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      if (d) { x = x * (1 - b) + d.x * b * 1.4; y = y * (1 - b) + d.y * b * 1.4; z = z * (1 - b) + d.z * b * 1.4; }
      const heavy = this.fx.random() < 0.15, v = speed * Math.pow(this.r(0.25, 1), 0.8) * 1.3, r = (o.r ?? 0.05);
      const sz = (o.size ?? 0.04) * this.mag * (heavy ? 1.7 : this.r(0.6, 1.2));
      this.spawn(Shape.Spark, at.x + x * r, at.y + y * r, at.z + z * r, x * v, y * v + (o.up ?? 1.5), z * v, o.carry ?? 0.9, sz, sz * 0.5, (o.life ?? 0.4) * this.r(0.5, 1.4),
        o.c ?? HOT, 1, { c1: o.c1 ?? EMBER, i: (o.i ?? 6) * this.r(0.6, 1.2), g: o.g ?? 9.8, str: this.r(0.02, 0.045), maxS: 0.9 * this.mag, cstr: 0.1, dec: 0.8, cover: 0.5, core: 0.85 });
    }
  }
  /** Solid fragments. */
  chips(at: Vec3, count: number, s: ShapeId, cols: readonly C[], size: number, speed: number, o: O & { up?: number; carry?: number; life?: number; dir?: Vec3; bias?: number; r?: number } = {}) {
    const { up = 2.5, carry = 0.6, life = 0.9, dir, bias = 0.5, r = 0.2, ...rest } = o;
    for (let i = this.n(count); i > 0; i--) {
      let x = this.j(1), y = this.r(-0.1, 1), z = this.j(1);
      if (dir) { x = x * (1 - bias) + dir.x * bias * 1.5; y = y * (1 - bias) + dir.y * bias * 1.5; z = z * (1 - bias) + dir.z * bias * 1.5; }
      const v = speed * this.r(0.4, 1.1), sz = size * this.mag * this.r(0.55, 1.35);
      this.spawn(s, at.x + this.j(r), at.y + this.j(r), at.z + this.j(r), x * v, y * v + up * this.r(0.5, 1.3), z * v, carry * this.r(0.85, 1.1), sz, sz, life * this.r(0.7, 1.3), this.pick(cols), 1, rest);
    }
  }
  /** Droplets or grit. */
  drops(at: Vec3, count: number, c: C, speed: number, o: { up?: number; carry?: number; life?: number; a?: number; size?: number } = {}) {
    for (let i = this.n(count); i > 0; i--) {
      const v = speed * this.r(0.4, 1), ang = this.r(0, TAU), sz = (o.size ?? 0.03) * this.mag * this.r(0.7, 1.4);
      this.spawn(Shape.Streak, at.x, at.y, at.z, Math.cos(ang) * v, (o.up ?? 2) * this.r(0.5, 1.4), Math.sin(ang) * v, o.carry ?? 0.8, sz, sz, (o.life ?? 0.5) * this.r(0.7, 1.2), c, o.a ?? 0.8,
        { lit: true, g: 9.8, drag: 1, str: 0.04, maxS: 0.3, cstr: 0.05, fin: 0, fout: 0.7, bounce: -1, wind: 0 });
    }
  }
  glints(at: Vec3, count: number, c: C | readonly C[], r: number, speed: number, o: { carry?: number; size?: number; life?: number; i?: number; g?: number; lock?: boolean } = {}) {
    for (let i = this.n(count); i > 0; i--) {
      const sz = (o.size ?? 0.3) * this.r(0.6, 1.3) * this.mag, col = Array.isArray(c) ? this.pick(c as readonly C[]) : (c as C);
      this.spawn(Shape.Glint, at.x + this.j(r), at.y + this.j(r), at.z + this.j(r), this.j(speed), this.j(speed), this.j(speed), o.carry ?? 0.9, sz, sz * 0.4, (o.life ?? 0.4) * this.r(0.6, 1.4), col, 1,
        { i: (o.i ?? 5) * this.r(0.6, 1.3), g: o.g ?? 1.5, drag: 2.5, rot: this.j(0.5), dec: 0.6, lock: o.lock, param: this.r(0.4, 1), noFloor: true });
    }
  }
  /** Tight hot core. */
  flash(at: Vec3, c: C, size: number, i = 5, life = 0.14, lock = true) {
    size *= this.mag * 0.8;
    this.spawn(Shape.Flash, at.x, at.y, at.z, 0, 0, 0, 0, size, size * 1.3, life, c, 1, { i: i * 0.8, cover: 0.3, core: 0.9, lock, push: 0.8 });
  }
  /** Light spilling on the road. */
  spill(at: Vec3, c: C, size: number, i: number, life: number, carry = 0) {
    if (this.fx.rich?.lit) i *= 0.4;
    this.spawn(Shape.Glow, at.x, this.floor + 0.06, at.z, 0, 0, 0, carry, size * 0.8, size, life, c, 1, { flat: true, i: i * (0.4 + this.night * 0.7), i1: 0.05, cover: 0, core: 0.1, param: 3, fin: 0 });
  }

  /** Brief real light for an impact or a held source. */
  light(at: Vec3, c: C, power: number, life: number, range = 10, hold = false) {
    if (!this.flares.length || Math.hypot(at.x - this.fx.cam.x, at.z - this.fx.cam.z) > 60) return;
    let f = this.flares[0], low = Infinity;
    for (const g of this.flares) {
      const cur = g.t < g.life ? g.power * (1 - g.t / g.life) : 0;
      if (hold && g.hold && g.c.equals(c)) { f = g; break; }
      if (cur < low) { low = cur; f = g; }
    }
    if (hold && !(f.hold && f.c.equals(c)) && low > power) return;
    f.p.set(at.x, at.y, at.z); f.c.copy(c); f.power = power; f.t = 0; f.life = life; f.range = range; f.hold = hold;
  }
  tick(dt: number) {
    for (const f of this.flares) {
      if (f.life <= 0) continue;
      const u = f.t / f.life;
      f.t += dt;
      if (u >= 1) { f.l.off(); f.life = 0; f.hold = false; continue; }
      f.l.set(f.p, f.c, f.power * (f.hold ? 1 : (1 - u) * (1 - u)), f.range);
    }
  }
  dispose() { for (const f of this.flares) f.l.dispose(); }
}
