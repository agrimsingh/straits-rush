/** One-shot effects. Each expects the brush to be begun with detail, floor and carrier. */
import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import type { ItemTier } from '../../../vehicles/core/items';
import { Shape } from '../lib';
import * as L from './brush';
import type { Brush, C } from './brush';
import * as K from './clearMoments';
import * as R from './richMoments';

const TAU = Math.PI * 2;
const t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
const at = (p: Vec3, y: number) => t1.set(p.x, p.y + y, p.z);

export const TINT: Record<string, C> = {
  kopi_boost: L.CARAMEL, takraw_ball: L.ORANGE, homing_kite: L.KITE, durian_trap: L.rgb(0.8, 0.75, 0.2), sky_toll: L.CRIMSON,
  showtime: L.BULB, chope_lane: L.SKY, guli_tin: L.TEAL, ice_kacang: L.ICE, tow_line: L.rgb(0.35, 0.5, 1),
};

// ---------- pickups ----------
export function guliCollect(b: Brush, p: Vec3, right: Vec3) {
  b.flash(p, L.GOLD, 1.1, 4.5, 0.16, false);
  const n = b.n(20), off = b.r(0, TAU);
  for (let i = 0; i < n; i++) {
    const a = off + ((i + b.j(0.4)) / n) * TAU, c = Math.cos(a), s = Math.sin(a), v = b.r(3, 5), col = L.PRISM[i % L.PRISM.length];
    const x = right.x * c, z = right.z * c, g = i % 3 !== 0;
    b.spawn(g ? Shape.Glint : Shape.Flake, p.x + x * 0.3, p.y + s * 0.3, p.z + z * 0.3, x * v, s * v + 0.6, z * v, 0.95, g ? 0.45 : 0.08, g ? 0.15 : 0.05, b.r(0.3, 0.55), col, 1,
      { lit: false, i: b.r(4, 7), drag: 3.5, g: 2, dec: 0.4, rot: b.j(0.6), cover: 0.45, noFloor: true });
  }
}
export function guliRespawn(b: Brush, p: Vec3) {
  b.spawn(Shape.Glint, p.x, p.y + 0.1, p.z, 0, 0, 0, 0, 0.6, 0.2, 0.4, L.TEAL, 0.8, { i: 3, noFloor: true, push: 1.5 });
  b.glints(p, 3, L.TEAL, 0.3, 0.6, { carry: 0, g: -0.5, size: 0.2, i: 3 });
}
/** Steam venting to both sides of the collector, so it shows past the bodywork. */
export function tingkatCollect(b: Brush, p: Vec3, s: number, right: Vec3) {
  b.spawn(Shape.Glow, p.x, p.y, p.z, 0, 0, 0, 0.9, 1.6 * s, 2.4 * s, 0.3, L.CREAM, 0.6, { i: 1.5, cover: 0.1, core: 0.3, push: 1, dec: 0.5 });
  for (let i = Math.max(4, b.n(22 * s)); i > 0; i--) {
    const sd = i % 2 ? 1 : -1, v = b.r(2, 6) * s, o = b.r(0.6, 1.0);
    b.smoke(p.x + right.x * sd * o + b.j(0.3), p.y + b.r(-0.3, 0.3), p.z + right.z * sd * o + b.j(0.3), right.x * sd * v, b.r(0.8, 3.4), right.z * sd * v, 0.97, 0.5 * s, b.r(1, 1.5) * s, b.r(0.5, 0.85), L.STEAM, 0.3 - b.night * 0.1,
      { g: -1.5, drag: 3.5, dec: 0.4, glow: L.CREAM, gi: 0.1 + b.night * 0.1, fin: 0.06, fout: 0.25, str: 0.12, maxS: 1.2, cstr: 0 });
  }
  b.glints(p, 6, L.CREAM, 0.8, 4, { carry: 0.95, g: -1 });
}
export function tingkatRespawn(b: Brush, p: Vec3, s: number) {
  b.puff(at(p, 0.2), 4, 0.4 * s, 1 * s, 0.7, L.STEAM, 0.16, { speed: 1, up: 1, g: -0.8 });
}
export function durianLand(b: Brush, p: Vec3, s: number) {
  b.roll(p, 10, 0.35, 2.6 * s, 0.4, 1.1, 0.8, L.DUST, 0.28, { up: 0.5 });
  b.chips(at(p, 0.2), 5, Shape.Flake, [L.HUSK, L.GRIT], 0.06, 2, { carry: 0, up: 2 });
  b.drops(at(p, 0.1), 8, L.GRIT, 2.5, { carry: 0, up: 1.5 });
}

// ---------- breaking matter ----------
/** The material of an item coming apart. `k` scales the amount. */
export function shatter(b: Brush, item: string | null, p: Vec3, k = 1, carry = 0.6) {
  if (b.fx.rich && R.shatter(b, item, p, k, carry)) return;
  if (K.clearState.has(b)) return K.shatter(b, item, p, k, carry);
  switch (item) {
    case 'takraw_ball':
      b.chips(p, 16 * k, Shape.Blade, [L.RATTAN, L.RATTAN, L.TANGERINE], 0.42, 5.5, { carry, up: 2.5, life: 1.1, asp: 0.16, drag: 1.8, g: 8, bounce: 0.3 });
      b.chips(p, 10 * k, Shape.Flake, [L.RATTAN], 0.06, 5, { carry });
      b.puff(p, 5 * k, 0.5, 1.4, 0.6, L.DUST, 0.25, { speed: 2.5, carry });
      break;
    case 'homing_kite':
      b.puff(p, 8 * k, 0.6, 1.8, 0.55, L.AIR, 0.2, { speed: 3.5, carry, up: 0.3 });
      b.chips(p, 7 * k, Shape.Paper, [L.PINK, L.PINK, L.CHARCOAL], 0.16, 4, { carry, asp: 0.6, life: 1, turb: 3 });
      break;
    case 'durian_trap':
      b.puff(at(p, 0.1), 12 * k, 0.7, 2.2, 1.2, L.ODOUR, 0.26, { speed: 2.6, up: 1.1, carry: carry * 0.5, g: -0.5, glow: L.ODOUR, gi: 0.03 + b.night * 0.08 });
      b.chips(p, 10 * k, Shape.Flake, [L.FLESH, L.FLESH, L.HUSK], 0.11, 4, { carry: carry * 0.7, up: 3, bounce: 0.15 });
      b.drops(p, 12 * k, L.FLESH, 4, { carry: carry * 0.7, up: 3, size: 0.05 });
      break;
    case 'ice_kacang':
      b.chips(p, 14 * k, Shape.Flake, [L.FROST, L.FROST, L.PANDAN], 0.1, 4, { carry });
      b.puff(p, 6 * k, 0.6, 1.8, 0.8, L.MIST, 0.25, { speed: 2.5, carry });
      b.glints(p, 8 * k, L.ICE, 0.4, 3, { carry });
      break;
    case 'tow_line':
      spray(b, p, k, carry);
      b.chips(p, 5 * k, Shape.Blade, [L.COBALT], 0.14, 3, { carry, asp: 0.2 });
      break;
    case 'sky_toll':
      receipts(b, p, 10 * k, 5, carry);
      b.sparks(p, 14 * k, 7, { c: L.CRIMSON, c1: L.EMBER, carry });
      break;
    default:
      b.puff(p, 4 * k, 0.5, 1.3, 0.5, L.AIR, 0.2, { speed: 2.5, carry });
  }
}

export function spray(b: Brush, p: Vec3, k = 1, carry = 0.85) {
  b.drops(p, 30 * k, L.WATER, 3.5, { carry, up: 2.5, life: 0.55, size: 0.04 });
  b.puff(p, 4 * k, 0.4, 1.3, 0.5, L.MIST, 0.2, { speed: 2, carry });
}

export function receipts(b: Brush, p: Vec3, count: number, speed: number, carry: number, r = 0.5) {
  b.chips(p, count, Shape.Paper, [L.PAPER], 0.28, speed, { carry, up: 3, life: 2.2, asp: 0.45, param: 1, drag: 2.6, g: 3.2, turb: 4, dec: 1.6, wind: 0.6, r, fout: 0.8 });
}

export function bounce(b: Brush, p: Vec3, away: Vec3) {
  b.puff(p, 6, 0.4, 1.2, 0.6, L.DUST, 0.3, { speed: 1.5, dir: away, push: 2.5, carry: 0.25, dec: 3 });
  b.chips(p, 9, Shape.Blade, [L.RATTAN, L.RATTAN, L.TANGERINE], 0.14, 4, { carry: 0.3, dir: away, bias: 0.5, asp: 0.2, life: 0.6, dec: 2 });
  b.flash(p, L.ORANGE, 0.7, 2.5, 0.08, false);
}

// ---------- hits ----------
export const TIER_LEVEL: Record<ItemTier, number> = { light: 0, medium: 1, heavy: 2, severe: 3 };

/** Impact on a kart. `c` is the contact point, `away` points from the attacker through the victim. */
export function hit(b: Brush, tier: ItemTier, c: Vec3, base: Vec3, away: Vec3, tint: C, paint: C, near = false) {
  const lv = TIER_LEVEL[tier] ?? 1;
  if (b.fx.rich) return R.hit(b, lv, c, base, away, tint, paint, near);
  const side = t2.set(away.x, 0.35, away.z).normalize();
  // Contact: a short, tight flash and a spray of fragments thrown on through the impact.
  b.flash(c, lv === 0 ? tint : L.HOT, [1.2, 1.7, 2.4, 3][lv] * (near ? 0.6 : 1), [3.5, 5, 6.5, 7][lv], [0.12, 0.15, 0.18, 0.22][lv]);
  b.sparks(c, [12, 22, 40, 50][lv], [6, 8, 11, 13][lv], { dir: side, bias: 0.4, up: 2.5, life: 0.35 + lv * 0.1, c: lv === 0 ? tint : L.HOT, c1: lv === 0 ? tint : L.EMBER });
  b.puff(c, [3, 5, 8, 10][lv], 0.45, 1.1 + lv * 0.35, 0.45 + lv * 0.15, L.AIR, 0.25 + lv * 0.03, { speed: 2 + lv, carry: 0.85, dir: side, push: 2 });
  if (lv >= 1) {
    b.roll(base, [0, 10, 16, 22][lv], 0.8, 3 + lv * 1.8, 0.6, 1.5 + lv * 0.35, 0.8 + lv * 0.2, L.DUST, 0.32, { carry: 0.8, dec: 1.5 });
    b.chips(c, [0, 6, 14, 20][lv], Shape.Flake, [paint, L.GRIT, L.CHARCOAL], 0.09 + lv * 0.02, 4 + lv * 1.5, { carry: 0.8, dir: side, bias: 0.35, up: 3, life: 1.1, dec: 1 });
  }
  if (lv >= 2) {
    b.spawn(Shape.Ripple, base.x, b.floor + 0.05, base.z, 0, 0, 0, 0.8, 1.5, lv === 3 ? 9 : 6, 0.45, L.AIR, 0.3, { flat: true, param: 0.16, dec: 1.5 });
    b.puff(at(base, 0.5), lv === 3 ? 8 : 5, 0.7, 2.2, 1.2, L.SOOT, 0.2, { speed: 1.5, up: 1.5, carry: 0.8, g: -0.8 });
    b.light(c, L.HOT, 6 + lv * 3, 0.25, 7);
  }
  if (lv === 3) b.drops(at(base, 0.2), 24, L.GRIT, 7, { carry: 0.7, up: 4, life: 0.8, size: 0.04 });
}

/** Guli knocked loose, scattering over the road. */
export function loseGuli(b: Brush, base: Vec3, count: number) {
  for (let i = 0; i < Math.min(3, count); i++) {
    const a = b.r(0, TAU), v = b.r(2.5, 4.5), vx = Math.cos(a) * v, vz = Math.sin(a) * v, vy = b.r(4, 5.5), y = base.y + 0.8;
    const o = { g: 14, drag: 0.3, bounce: 0.55, dec: 1.2, lift: 0.12, fout: 0.7, fin: 0 };
    b.spawn(Shape.Glow, base.x, y, base.z, vx, vy, vz, 0.85, 0.3, 0.3, 1.1, L.TEAL, 1, { ...o, i: 2.5, i1: 1.5, cover: 0.6, core: 0.6, param: 7 });
    b.spawn(Shape.Glint, base.x, y + 0.05, base.z, vx, vy, vz, 0.85, 0.4, 0.3, 1.1, L.GOLD, 0.9, { ...o, i: 4, i1: 2 });
  }
}

// ---------- defence ----------
export function absorb(b: Brush, p: Vec3, normal: Vec3) {
  b.flash(p, L.SKY, 2, 5, 0.18);
  // A soft pressure ripple standing on the lane's edge, and a second one across the road.
  b.spawn(Shape.Ripple, p.x, p.y, p.z, 0, 0, 0, 1, 0.8, 3.4, 0.4, L.SKY, 0.5, { lit: false, n: normal, param: 0.28, i: 1.8, i1: 0.8, cover: 0.5, lock: true, fin: 0 });
  b.spawn(Shape.Ripple, p.x, b.floor + 0.06, p.z, 0, 0, 0, 1, 1, 5, 0.5, L.SKY, 0.45, { lit: false, flat: true, param: 0.24, i: 2, i1: 0.5, cover: 0.4, lock: true, fin: 0 });
  b.puff(p, 5, 0.5, 1.3, 0.45, L.AIR, 0.14, { speed: 3, carry: 0.9, glow: L.SKY, gi: 0.15, dir: normal, push: 2 });
  b.glints(p, 8, L.SKY, 0.4, 4, { carry: 0.95, g: 0.5 });
}
export function deflect(b: Brush, p: Vec3, c: C, k = 1) {
  b.flash(p, c, 1 * k, 3.5 * k, 0.12);
  b.sparks(p, 14 * k, 6, { c, c1: c, life: 0.3, g: 5 });
}
export function tissues(b: Brush, base: Vec3, right: Vec3, fwd: Vec3) {
  for (let i = Math.max(3, b.n(9)); i > 0; i--) {
    const s = i % 2 ? 1 : -1, x = s * b.r(1.3, 2.3), f = b.r(-2.5, 3.5), sz = b.r(0.2, 0.28);
    b.spawn(Shape.Paper, base.x + right.x * x + fwd.x * f, base.y + b.r(0.3, 0.9), base.z + right.z * x + fwd.z * f,
      right.x * s * b.r(0.5, 2), b.r(1, 2.5), right.z * s * b.r(0.5, 2), b.r(0.85, 0.95), sz, sz, b.r(1, 1.5), L.PAPER, 0.95, { asp: 0.9, drag: 3, g: 2, turb: 5, dec: 1.2, wind: 0.5 });
  }
}

// ---------- self items ----------
export function kopiStart(b: Brush, p: Vec3, out: Vec3, back: Vec3) {
  for (let i = Math.max(2, b.n(12)); i > 0; i--) {
    const v = b.r(1, 5.5), w = b.r(0, 4), z = b.r(-0.6, 0.4);
    b.smoke(p.x + out.x * 0.2 + back.x * z, p.y + b.j(0.1), p.z + out.z * 0.2 + back.z * z, out.x * v + back.x * w, b.r(0, 2.2), out.z * v + back.z * w, 0.99, 0.4, b.r(1, 1.6), b.r(0.4, 0.8), L.COFFEE, 0.26, { lock: true, drag: 3, str: 0.12, maxS: 1, cstr: 0, glow: L.CARAMEL, gi: 0.06 });
  }
  for (let i = b.n(7); i > 0; i--) {
    const v = b.r(2, 4.5), w = b.r(0, 1.5), vx = out.x * v + back.x * w, vy = b.r(1.5, 3.5), vz = out.z * v + back.z * w, life = b.r(0.35, 0.6);
    b.spawn(Shape.Flake, p.x, p.y, p.z, vx, vy, vz, 0.99, 0.07, 0.06, life, L.FROST, 1, { lock: true, glow: L.ICE, gi: 0.2 });
    b.spawn(Shape.Glint, p.x, p.y, p.z, vx, vy, vz, 0.99, 0.32, 0.12, life, L.ICE, 1, { lock: true, g: 9.8, drag: 0.8, i: 4 });
  }
}
export function launch(b: Brush, p: Vec3, dir: Vec3, c: C) {
  b.flash(p, c, 0.9, 3, 0.1);
  b.sparks(p, 6, 5, { c, c1: c, dir, bias: 0.5, life: 0.2, g: 3, carry: 0.95 });
}
export function showStart(b: Brush, base: Vec3) {
  b.sparks(at(base, 0.7), 24, 6, { c: L.BULB, c1: L.CARAMEL, up: 2.5, r: 1, life: 0.5, g: 5 });
  b.glints(at(base, 1), 10, L.BULB, 1.2, 2, { lock: true, size: 0.35, life: 0.5, g: -1 });
}

// ---------- showpieces ----------
const SYRUP = L.rgb(0.36, 0.66, 0.46), SYRUP2 = L.rgb(0.72, 0.5, 0.56);
export function iceBlast(b: Brush, g: Vec3, inner: number, outer: number) {
  if (b.fx.rich) return R.iceBlast(b, g, inner, outer);
  const c = new THREE.Vector3(g.x, g.y + 0.7, g.z), gi = 0.08 + b.night * 0.04;
  b.shy = true;
  b.flash(c, L.ICE, 4.5, 7, 0.18, false);
  b.spill(g, L.ICE, outer * 1.8, 0.6, 0.6);
  b.light(at(g, 1.5), L.ICE, 16, 0.6, 14);
  // Frost spreading over the road and melting back.
  b.spawn(Shape.Frost, g.x, g.y + 0.05, g.z, 0, 0, 0, 0, inner * 1.6, outer * 2.3, 3.6, L.FROST, 0.8, { flat: true, fin: 0.03, fout: 0.55, core: 0.7, glow: L.ICE, gi: gi * 0.6, param: inner / (outer * 1.15) });
  // Dome of shaved ice: many overlapping puffs on one expanding shell, stalled by drag.
  const shells = b.n(64);
  for (let i = 0; i < shells; i++) {
    const a = i * 2.39996, h = ((i * 0.618) % 1) * 0.9 + 0.05, ce = Math.sqrt(1 - h * h), v = b.r(8, 15);
    const dx = Math.cos(a) * ce, dy = h * 0.7, dz = Math.sin(a) * ce;
    const tint = i % 6 === 0 ? SYRUP : i % 13 === 1 ? SYRUP2 : L.MIST;
    b.smoke(c.x + dx * 0.5, c.y + dy * 0.4, c.z + dz * 0.5, dx * v, dy * v, dz * v, 0, 1.3, b.r(3, 4), b.r(0.9, 1.5), tint, tint === L.MIST ? 0.22 : 0.3,
      { drag: 3.4, g: 1, str: 0.08, maxS: 1.8, fin: 0.03, fout: 0.15, core: 0.4, glow: L.ICE, gi });
  }
  // Jets of powder bursting through the shell.
  for (let j = 0; j < 9; j++) {
    const a = (j / 9) * TAU + b.j(0.3), el = b.r(0.3, 1.1), dx = Math.cos(a) * Math.cos(el), dy = Math.sin(el), dz = Math.sin(a) * Math.cos(el);
    for (let i = b.n(4); i > 0; i--) {
      const v = 8 + i * 4.5;
      b.smoke(c.x, c.y, c.z, dx * v + b.j(1), dy * v, dz * v + b.j(1), 0, 0.6, 1.8, b.r(0.5, 0.8), L.FROST, 0.4, { drag: 3, g: 3, str: 0.1, maxS: 2, fin: 0.02, glow: L.ICE, gi });
    }
  }
  // Cold mist racing out to the edge of the blast.
  b.roll(g, 44, 0.8, outer * 2.6, 1.4, 3.6, 1.8, L.MIST, 0.22, { drag: 2.6, g: 0.3, up: 0.4, glow: L.ICE, gi: gi * 0.7 });
  // Shards, syrup and glitter.
  b.chips(c, 46, Shape.Flake, [L.FROST, L.FROST, L.PANDAN, L.ROSE, L.GULA], 0.17, 13, { carry: 0, up: 4, life: 1.3, drag: 0.9, r: 0.4, glow: L.ICE, gi });
  b.sparks(c, 40, 16, { c: L.ICE, c1: L.rgb(0.3, 0.6, 1), carry: 0, up: 3, life: 0.5, size: 0.05, i: 5 });
  b.glints(c, 70, [L.ICE, L.ICE, L.STEEL, L.rgb(0.5, 1, 0.7)], 0.8, 16, { carry: 0, size: 0.55, life: 1.1, g: 4, i: 7 });
}

export function tollStrike(b: Brush, g: Vec3, top: Vec3, r: number) {
  if (b.fx.rich) return R.tollStrike(b, g, top, r);
  const c = new THREE.Vector3(g.x, g.y + 0.8, g.z);
  b.shy = true;
  // The discharge falls from the gantry in one short column.
  const h = Math.max(2, top.y - g.y - 0.6), mine = Math.hypot(g.x - b.hero.x, g.z - b.hero.z) < 3, soft = mine ? 0.45 : 1;
  const h2 = mine ? h - 1.8 : h, down = new THREE.Vector3(0, -h2, 0);
  b.spawn(Shape.Glow, top.x, g.y + h + 0.3, top.z, 0, 0, 0, 0.9, 3.2, 1, 0.22, L.CRIMSON, soft, { ax: down, i: 3, cover: 0.6, core: 0.6, param: 2.5 });
  b.spawn(Shape.Glow, top.x, g.y + h + 0.3, top.z, 0, 0, 0, 0.9, 0.9, 0.3, 0.14, L.CREAM, soft, { ax: down, i: 8, cover: 0.3, core: 1, param: 4 });
  if (!mine) for (let i = 0; i < 2; i++) b.spawn(Shape.Arc, top.x + (i - 0.5) * 1.2, g.y + h + 0.3, top.z, 0, 0, 0, 0.9, 1.2, 1.2, 0.1, L.CRIMSON, 0.7, { ax: down, i: 5, param: 0.6, cover: 0.4 });
  b.flash(c, L.CRIMSON, 5 * soft, 7, 0.2, false);
  b.spill(g, L.CRIMSON, r * 2.6, 0.6 * soft, 0.45, 0.8);
  b.light(at(g, 1.5), L.CRIMSON, 14, 0.4, 12);
  // Concussive air: a fast low front of condensation and dust, then a slower heavier roll.
  b.spawn(Shape.Ripple, g.x, g.y + 0.06, g.z, 0, 0, 0, 0.85, 2, r * 3.6, 0.45, L.AIR, 0.4, { flat: true, param: 0.18, dec: 1.5, fin: 0 });
  b.roll(g, 44, 1.2, 22, 1.2, 3.2, 0.9, L.AIR, 0.26, { rough: 0.35, carry: 0.85, dec: 1.5, drag: 4, up: 0.4, str: 0.12, maxS: 3.5 });
  b.roll(g, 26, 1.4, 10, 1.3, 3.4, 1.6, L.DUST, 0.3, { rough: 0.5, carry: 0.8, dec: 1.5, drag: 2.8, up: 1.8, glow: L.CRIMSON, gi: 0.08 });
  for (let i = b.n(30); i > 0; i--) {
    const a = b.r(0, TAU), x = Math.cos(a), z = Math.sin(a), v = b.r(16, 28);
    b.spawn(Shape.Streak, g.x + x, g.y + b.r(0.1, 1), g.z + z, x * v, 0.5, z * v, 0.85, 0.07 * b.mag, 0.04, b.r(0.2, 0.35), L.AIR, 0.6, { lit: true, str: 0.05, maxS: 1.4, cstr: 0, drag: 3, dec: 1.5, noFloor: true });
  }
  b.sparks(c, 44 * soft, 14, { c: L.rgb(1, 0.3, 0.15), c1: L.CRIMSON, carry: 0.85, flatv: 0.5, life: 0.55, size: 0.05 });
  // Receipts shaken out of the gantry and blown up from the road.
  receipts(b, at(top, -0.6), 50, 10, 0.85, 1.8);
  receipts(b, at(g, 1), 40, 12, 0.85, 1.2);
}
