/** Rich-tier versions of hits and blasts: scaled to the tier, lighter on smoke, carried by each item's own matter. */
import * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import { Shape } from '../lib';
import * as L from './brush';
import type { Brush, C } from './brush';

const TAU = Math.PI * 2;
const up = (p: Vec3, y: number) => new THREE.Vector3(p.x, p.y + y, p.z);
const SYRUP = [L.rgb(0.3, 0.7, 0.4), L.rgb(0.85, 0.35, 0.48), L.rgb(0.4, 0.2, 0.08)];
const GLINTS = [L.ICE, L.ICE, L.STEEL, L.rgb(0.65, 1, 0.75), L.rgb(1, 0.7, 0.75)];

/** lv 0 nudge, 1 spin, 2 crash, 3 slam. */
export function hit(b: Brush, lv: number, c: Vec3, base: Vec3, away: Vec3, tint: C, paint: C, near: boolean) {
  const side = new THREE.Vector3(away.x, 0.35, away.z).normalize();
  const col = lv === 0 ? tint : L.HOT;
  b.flash(c, col, [0.9, 1.3, 2, 2.8][lv] * (near ? 0.6 : 1), [3, 4.5, 6, 7][lv], [0.1, 0.12, 0.16, 0.2][lv]);
  b.sparks(c, [14, 26, 60, 90][lv], [6, 8, 11, 14][lv], { dir: side, bias: 0.45, up: 2.5, life: 0.3 + lv * 0.12, c: col, c1: lv === 0 ? tint : L.EMBER });
  if (lv === 0) return;
  b.light(c, col, [0, 3, 7, 12][lv], 0.15 + lv * 0.06, 5 + lv * 2);
  b.chips(c, [0, 6, 18, 28][lv], Shape.Flake, [paint, L.GRIT, L.CHARCOAL], 0.07 + lv * 0.015, 4 + lv * 1.5, { carry: 0.8, dir: side, bias: 0.35, up: 3, life: 1, dec: 1, bounce: 0.4 });
  if (lv === 1) return;
  // One short burst of dust that clears within half a second.
  b.puff(c, 5, 0.5, 1.5, 0.42, L.DUST, 0.3, { speed: 3, carry: 0.85, dir: side, push: 2, drag: 4 });
  if (lv === 3) {
    b.roll(base, 18, 1, 9, 0.8, 2, 0.7, L.DUST, 0.3, { carry: 0.8, dec: 1.5, asp: 2, up: 0.3 });
    b.drops(up(base, 0.2), 30, L.GRIT, 8, { carry: 0.7, up: 4, life: 0.8, size: 0.04 });
  }
}

export function shatter(b: Brush, item: string | null, p: Vec3, k: number, carry: number): boolean {
  switch (item) {
    case 'takraw_ball':
      b.chips(p, 24 * k, Shape.Blade, [L.RATTAN, L.RATTAN, L.TANGERINE], 0.4, 6, { carry, up: 2.5, life: 1.1, asp: 0.16, drag: 1.8, g: 8, bounce: 0.35 });
      b.chips(p, 10 * k, Shape.Clippings, [L.RATTAN], 0.5, 4, { carry, up: 2, life: 0.7, drag: 3, g: 4 });
      return true;
    case 'homing_kite':
      b.chips(p, 12 * k, Shape.Paper, [L.PINK, L.PINK, L.CHARCOAL], 0.18, 4.5, { carry, asp: 0.6, life: 1, turb: 3 });
      b.chips(p, 5 * k, Shape.Blade, [L.RATTAN], 0.3, 4, { carry, asp: 0.1 });
      b.puff(p, 3 * k, 0.5, 1.3, 0.35, L.AIR, 0.15, { speed: 3.5, carry, up: 0.3 });
      return true;
    case 'durian_trap':
      b.puff(up(p, 0.1), 5 * k, 0.5, 1.4, 0.5, L.ODOUR, 0.3, { speed: 2.4, up: 1, carry: carry * 0.6, g: -0.5, glow: L.ODOUR, gi: 0.03 + b.night * 0.08 });
      b.chips(p, 16 * k, Shape.Flake, [L.FLESH, L.HUSK, L.HUSK], 0.12, 4.5, { carry: carry * 0.7, up: 3, bounce: 0.2 });
      b.drops(p, 18 * k, L.FLESH, 4, { carry: carry * 0.7, up: 3, size: 0.05 });
      return true;
    case 'ice_kacang':
      b.chips(p, 18 * k, Shape.Flake, [L.FROST, L.FROST, L.PANDAN], 0.08, 4, { carry, glow: L.ICE, gi: 0.3 });
      b.glints(p, 14 * k, GLINTS, 0.5, 3, { carry });
      return true;
    default: return false;
  }
}

export function iceBlast(b: Brush, g: Vec3, inner: number, outer: number) {
  const c = up(g, 0.7), gi = 0.1 + b.night * 0.1;
  b.shy = true;
  b.flash(c, L.ICE, 4, 7, 0.16, false);
  b.light(up(g, 1.5), L.ICE, 16, 0.5, 14);
  b.spawn(Shape.Rime, g.x, g.y + 0.05, g.z, 0, 0, 0, 0, inner * 1.2, (inner / 0.375), 1.4, L.FROST, 0.7, { flat: true, core: 0.9, glow: L.ICE, gi });
  // A quick hollow dome of glittering grains.
  b.spawn(Shape.Dome, g.x, g.y, g.z, 0, 0, 0, 0, 1.5, inner * 2.4, 0.6, L.ICE, 1, { i: 1.8, i1: 0.8, cover: 0.6, rot: 0, noFloor: true });
  const n = b.n(220);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, h = ((i * 0.618) % 1) * 0.95 + 0.03, ce = Math.sqrt(1 - h * h), v = inner * 4.2 * b.r(0.9, 1.05);
    const dx = Math.cos(a) * ce, dz = Math.sin(a) * ce, life = b.r(0.45, 0.75);
    if (i % 3 === 0) b.spawn(Shape.Flake, g.x + dx * 0.4, g.y + 0.3 + h * 0.4, g.z + dz * 0.4, dx * v, h * v, dz * v, 0, 0.11 * b.mag, 0.06, life, i % 2 ? L.FROST : SYRUP[(i / 3) % 3 | 0], 1, { drag: 4.5, g: 5, glow: L.ICE, gi: gi * 2 });
    else b.spawn(Shape.Glint, g.x + dx * 0.4, g.y + 0.3 + h * 0.4, g.z + dz * 0.4, dx * v, h * v, dz * v, 0, b.r(0.3, 0.55) * b.mag, 0.15, life, b.pick(GLINTS), 1, { drag: 4.5, g: 5, i: 4, noFloor: true, rot: b.j(0.5) });
  }
  // Mist sinks and creeps outward below wheel height.
  for (let i = b.n(22); i > 0; i--) {
    const a = (i / 22) * TAU + b.j(0.2), dx = Math.cos(a), dz = Math.sin(a), v = inner * b.r(1.0, 2.6);
    b.spawn(Shape.Volume, g.x + dx * 0.6, g.y + 0.3, g.z + dz * 0.6, dx * v, 0, dz * v, 0, 1.2, b.r(2.6, 3.4), b.r(0.75, 1.0), L.MIST, 0.6 * b.thin(g.x + dx * 2, g.y, g.z + dz * 2, 2), { drag: 3, g: 0, asp: 2.6, param: 0.6, core: 0.8, fin: 0.15, fout: 0.4, glow: L.ICE, gi });
  }
  b.chips(c, 30, Shape.Flake, [L.FROST, L.FROST, L.PANDAN, L.ROSE, L.GULA], 0.13, 10, { carry: 0, up: 4, life: 1.1, drag: 1, r: 0.4, glow: L.ICE, gi, bounce: 0.35 });
}

export function tollStrike(b: Brush, g: Vec3, top: Vec3, r: number) {
  const c = up(g, 0.8), mine = Math.hypot(g.x - b.hero.x, g.z - b.hero.z) < 3, soft = mine ? 0.5 : 1;
  b.shy = true;
  b.flash(c, L.CRIMSON, 4.5 * soft, 7, 0.18, false);
  b.light(up(g, 1.5), L.CRIMSON, 18 * soft, 0.35, 12);
  // Downwash: a fast, low ring of dust and spray rolling outward.
  const n = b.n(26);
  for (let i = 0; i < n; i++) {
    const a = ((i + b.fx.random()) / n) * TAU, dx = Math.cos(a), dz = Math.sin(a), v = b.r(10, 17) * (1 + 0.2 * Math.sin(a * 3));
    b.spawn(Shape.Volume, g.x + dx * 1.3, g.y + 0.35, g.z + dz * 1.3, dx * v, 0.4, dz * v, 0.85, 1, b.r(2.2, 3), b.r(0.5, 0.7), i % 3 ? L.DUST : L.AIR, 0.38 * soft, { drag: 4, g: 0, asp: 2.6, param: 1, core: 0.9, str: 0.08, maxS: 1.5, dec: 1.5, fin: 0.08, fout: 0.3 });
    b.spawn(Shape.Droplets, g.x + dx, g.y + 0.3, g.z + dz, dx * v * 0.9, b.r(1, 2.5), dz * v * 0.9, 0.85, 0.8 * b.mag, 1.8 * b.mag, b.r(0.4, 0.6), L.WATER, 0.9, { drag: 3, g: 5, dec: 1.5, str: 0.06, maxS: 1, cstr: 0 });
  }
  b.sparks(c, 20 * soft, 14, { carry: 0.85, flatv: 0.3, life: 0.4, size: 0.045 });
  const o = { carry: 0.85, up: 3, life: 1.8, asp: 0.45, param: 1, drag: 2.6, g: 3.2, turb: 4, dec: 1.6, wind: 0.6, fout: 0.8 };
  b.chips(up(top, -0.6), 80, Shape.Paper, [L.PAPER], 0.18, 10, { ...o, r: 1.8 });
  b.chips(up(g, 0.8), 70, Shape.Paper, [L.PAPER], 0.18, 13, { ...o, r: 1.2 });
}
