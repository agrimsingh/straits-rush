// Street furniture that gantry legs and sign boards must keep clear of.
import { LAMP_H, LAMP_REACH } from '../furniture/kit-models';
import { outsideCorridor } from '../furniture/outside';
import { planOf, type Item } from '../furniture/plan';
import { isKitLamp, isLamp, LAMPS, sizeOf, toWorld, type LampSpec } from '../furniture/specs';
import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { Grid } from '../kit/geom';

interface Obstacles { shelters: Grid<Item>; items: Grid<Item>; lights: Grid<Light> }
/** A street light: its source and the foot of its column. */
interface Light { x: number; y: number; z: number; foot: number }
const lampSpec = (k: string): Pick<LampSpec, 'h' | 'reach' | 'arms'> | null => (isLamp(k) ? LAMPS[k] : isKitLamp(k) ? { h: LAMP_H, reach: LAMP_REACH, arms: k === 'kLamp' ? 1 : 2 } : null);
const isColumn = (k: string) => isLamp(k) || isKitLamp(k);

function obstacles(city: City): Obstacles {
  return city.memo('signals:obstacles', () => {
    const shelters = new Grid<Item>(32), items = new Grid<Item>(16), lights = new Grid<Light>(32);
    let list: Item[] = [];
    try { list = planOf(city).items; } catch { /* furniture unavailable: place without it */ }
    for (const it of list) {
      const shelter = it.k === 'shelter', r = shelter ? (it.len ?? 6) / 2 + 16 : 4;
      (shelter ? shelters : items).insert({ minX: it.x - r, maxX: it.x + r, minZ: it.z - r, maxZ: it.z + r }, it);
      const L = lampSpec(it.k);
      if (L && L.h > 7 && !it.shore) {
        // same source position the furniture layer registers
        const [x, z] = toWorld(it.x, it.z, it.h, 0, L.arms === 1 ? -L.reach : 0);
        lights.insert({ minX: x, maxX: x, minZ: z, maxZ: z }, { x, y: it.y + L.h - 0.3, z, foot: it.y });
      }
    }
    return { shelters, items, lights };
  });
}

/** True within `along` metres of a shelter's ends and `across` metres of its front or back. */
export function nearShelter(city: City, x: number, z: number, y: number, along: number, across: number): boolean {
  for (const it of obstacles(city).shelters.cell(x, z)) {
    if (Math.abs(it.y - y) > 4) continue;
    const dx = x - it.x, dz = z - it.z, c = Math.cos(it.h), s = Math.sin(it.h);
    if (Math.abs(dx * c - dz * s) < (it.len ?? 6) / 2 + along && Math.abs(dx * s + dz * c) < (it.depth ?? 2.4) / 2 + across) return true;
  }
  return false;
}

/** True when a post of radius r would stand in a lamp column or other street furniture. */
export function nearFurniture(city: City, x: number, z: number, y: number, r: number, lampsOnly = false): boolean {
  for (const it of obstacles(city).items.cell(x, z)) {
    if (Math.abs(it.y - y) > 4 || (lampsOnly && !isColumn(it.k))) continue;
    if (Math.hypot(it.x - x, it.z - z) < r + sizeOf(it.k)[0]) return true;
  }
  return false;
}

/**
 * Distance from the nearest street light to an overhead member running from a to b between heights
 * y0 and y1, capped at `max`. `ground` is the road height below it.
 */
export function lightGap(city: City, ax: number, az: number, bx: number, bz: number, ground: number, y0: number, y1: number, max = 16): number {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1;
  let gap = max;
  for (const l of obstacles(city).lights.query({ minX: Math.min(ax, bx) - max, maxX: Math.max(ax, bx) + max, minZ: Math.min(az, bz) - max, maxZ: Math.max(az, bz) + max })) {
    if (Math.abs(l.foot - ground) > 4) continue;
    const t = Math.max(0, Math.min(1, ((l.x - ax) * ex + (l.z - az) * ez) / l2));
    gap = Math.min(gap, Math.hypot(l.x - ax - ex * t, l.z - az - ez * t, Math.max(y0 - l.y, l.y - y1, 0)));
  }
  return gap;
}

/**
 * Light reaching a sign face from the street lamps in front of it. Returns the strength in 0..1
 * and the side it comes from: +1 toward local +X of the face, -1 toward -X.
 */
export function lampLight(city: City, x: number, y: number, z: number, face: number, max = 28): [number, number] {
  const c = Math.cos(face), s = Math.sin(face);
  let sum = 0, side = 0;
  for (const l of obstacles(city).lights.query({ minX: x - max, maxX: x + max, minZ: z - max, maxZ: z + max })) {
    const dx = l.x - x, dy = l.y - y, dz = l.z - z, d = Math.hypot(dx, dy, dz);
    if (d > max || d < 0.1 || Math.abs(dy) > 14) continue;
    const facing = (-s * dx - c * dz) / d;
    if (facing <= 0) continue;
    const k = (Math.sqrt(facing) * (1 - d / max)) / (1 + (d / 16) ** 2);
    sum += k; side += (k * (c * dx - s * dz)) / d;
  }
  return [Math.min(1, sum * 3), sum ? Math.max(-1, Math.min(1, (side / sum) * 1.5)) : 0];
}

const standing = new WeakMap<Clearance, Grid<Item>>();
/** Tall furniture as a race leaves it, including what stepped out of the corridor. */
function tallIn(city: City, clear: Clearance): Grid<Item> {
  let g = standing.get(clear);
  if (g) return g;
  standing.set(clear, (g = new Grid<Item>(32)));
  try {
    const plan = planOf(city);
    for (const it of [...plan.items, ...outsideCorridor(clear, plan).items]) {
      const h = sizeOf(it.k)[2];
      if (h < 2.5 || clear.blocked('props', it.x, it.z, 0.3, it.y, it.y + h)) continue;
      const r = it.k === 'shelter' ? (it.len ?? 6) / 2 : 0;
      g.insert({ minX: it.x - r, maxX: it.x + r, minZ: it.z - r, maxZ: it.z + r }, it);
    }
  } catch { /* furniture unavailable: place without it */ }
  return g;
}

/** True when a lamp column, shelter or other tall furniture hides part of the board spanning a-b from `eye`. */
export function hiddenFrom(city: City, clear: Clearance, eye: { x: number; z: number }, ax: number, az: number, bx: number, bz: number, y: number, posts: readonly { x: number; z: number }[] = []): boolean {
  const box = { minX: Math.min(eye.x, ax, bx) - 1, maxX: Math.max(eye.x, ax, bx) + 1, minZ: Math.min(eye.z, az, bz) - 1, maxZ: Math.max(eye.z, az, bz) + 1 };
  const hits = (x: number, z: number, r: number) => {
    for (let i = 0; i <= 6; i++) {
      const ex = ax + ((bx - ax) * i) / 6 - eye.x, ez = az + ((bz - az) * i) / 6 - eye.z, l2 = ex * ex + ez * ez || 1;
      const t = ((x - eye.x) * ex + (z - eye.z) * ez) / l2;
      if (t > 0 && t < 1 && Math.hypot(x - eye.x - ex * t, z - eye.z - ez * t) < r) return true;
    }
    return false;
  };
  for (const p of posts) if (p.x > box.minX && p.x < box.maxX && p.z > box.minZ && p.z < box.maxZ && hits(p.x, p.z, 0.7)) return true;
  for (const it of tallIn(city, clear).query(box)) {
    if (Math.abs(it.y - y) > 4) continue;
    if (it.k === 'shelter') {
      const L = (it.len ?? 6) / 2;
      for (let u = -L; u <= L + 0.01; u += 1.5) if (hits(...toWorld(it.x, it.z, it.h, u, 0), (it.depth ?? 2.4) / 2)) return true;
    } else if (hits(it.x, it.z, isColumn(it.k) ? 0.6 : 0.5)) return true;
  }
  return false;
}
