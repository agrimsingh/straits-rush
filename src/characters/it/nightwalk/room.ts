/** Keeps bodies out of one another. Node-safe. */

/** Centre distance kept between people standing, and around someone walking. */
export const APART = 0.72, PASS = 0.85;

export interface Spot { x: number; y: number; z: number }
export interface Mover extends Spot { dx: number; dz: number; turn: number; vx: number; vz: number; side: number }

const S = 2, B = 4096, MASK = B - 1;
const key = (i: number, j: number) => ((Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 7) & MASK;

/** Bodies bucketed on a 2 m grid, chained through flat arrays so refilling it allocates nothing. */
export class Grid<T extends Spot> {
  private head = new Int32Array(B).fill(-1);
  private next = new Int32Array(4096);
  private used = new Int32Array(4096);
  private items: (T | undefined)[] = [];
  n = 0;
  clear() {
    for (let q = 0; q < this.n; q++) { this.head[this.used[q]!] = -1; this.items[q] = undefined; }
    this.n = 0;
  }
  add(p: T) {
    const q = this.n;
    if (q >= 4096) return;
    const k = key(Math.floor(p.x / S), Math.floor(p.z / S));
    this.items[q] = p; this.used[q] = k; this.next[q] = this.head[k]!; this.head[k] = q; this.n++;
  }
  /** Calls `f` for each body within `r` (at most 2 m). */
  near(x: number, y: number, z: number, r: number, f: (p: T, dx: number, dz: number, d: number) => void) {
    const i0 = Math.floor((x - r) / S), i1 = Math.floor((x + r) / S), j0 = Math.floor((z - r) / S), j1 = Math.floor((z + r) / S), r2 = r * r;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      for (let q = this.head[key(i, j)]!; q >= 0; q = this.next[q]!) {
        const p = this.items[q]!, dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz;
        if (d2 < r2 && Math.abs(p.y - y) < 1.5 && Math.floor(p.x / S) === i && Math.floor(p.z / S) === j) f(p, dx, dz, Math.sqrt(d2));
      }
    }
  }
  free(x: number, y: number, z: number, r = APART) {
    const i0 = Math.floor((x - r) / S), i1 = Math.floor((x + r) / S), j0 = Math.floor((z - r) / S), j1 = Math.floor((z + r) / S), r2 = r * r;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      for (let q = this.head[key(i, j)]!; q >= 0; q = this.next[q]!) { const p = this.items[q]!, dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz < r2 && Math.abs(p.y - y) < 1.5) return false; }
    }
    return true;
  }
}

/**
 * Finds the nearest spot to (x, z) with room to stand. `ok` tests the ground. Returns false when there is none within `reach`.
 */
export function makeRoom(g: Grid<Spot>, out: Spot, ok: (x: number, z: number) => boolean, seed: number, reach = 3, apart = APART) {
  const { x, y, z } = out;
  if (g.free(x, y, z, apart) && ok(x, z)) return true;
  // Start away from whoever is closest.
  let a0 = seed * 6.283, best = APART;
  g.near(x, y, z, APART, (_, dx, dz, d) => { if (d < best && d > 0.01) { best = d; a0 = Math.atan2(-dz, -dx); } });
  for (let r = 0.2; r <= reach; r += r < 1 ? 0.2 : r < 3 ? 0.4 : 0.7) {
    const n = Math.min(24, Math.max(8, Math.round(r * 10)));
    for (let k = 0; k < n; k++) {
      const a = a0 + ((k & 1 ? 1 : -1) * Math.ceil(k / 2) * 6.283) / n, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (g.free(px, y, pz, apart) && ok(px, pz)) { out.x = px; out.z = pz; return true; }
    }
  }
  return false;
}

/**
 * Eases a walker's sideways offset (dx, dz) so they pass around people standing in `still` and other walkers in `moving`.
 * (x, z) is where the simulation has them; `h` their heading.
 */
export function passBy(w: Mover, x: number, y: number, z: number, h: number, speed: number, still: Grid<Spot>, moving: Grid<Mover>, dt: number, snap: boolean) {
  const fx = -Math.sin(h), fz = -Math.cos(h), lx = -fz, lz = fx, was = Math.hypot(w.dx, w.dz);
  const look = 0.6 + Math.min(1.6, speed * 1.2);
  let want = 0, abreast = 0, hit = false;
  const dodge = (dx: number, dz: number, share: number) => {
    const along = dx * fx + dz * fz, lat = dx * lx + dz * lz;
    if (along < -0.3 || along > look) return;
    const need = PASS * share;
    if (Math.abs(lat) > need + 0.05) return;
    hit = true;
    if (!w.side) w.side = Math.abs(lat) > 0.05 ? -Math.sign(lat) : 1;
    const t = lat + w.side * need, k = along < 0.5 ? 1 : 1 - (along - 0.5) / (look - 0.4);
    if (Math.abs(t * k) > Math.abs(want)) want = t * k;
  };
  still.near(x + fx * 0.6, y, z + fz * 0.6, 2, (_, dx, dz) => dodge(dx + fx * 0.6, dz + fz * 0.6, 1.05));
  moving.near(x, y, z, 2, (o, dx, dz) => {
    if (o === w) return;
    // Companions walking the same way keep their places unless they touch.
    const same = (o.vx * fx + o.vz * fz) > 0.5 * Math.hypot(o.vx, o.vz);
    if (!same) { dodge(dx, dz, 0.6); return; }
    // Companions keep a shoulder's width between them, measured where the simulation has them.
    const rx = o.x - o.dx - x, rz = o.z - o.dz - z, along = rx * fx + rz * fz, lat = rx * lx + rz * lz;
    if (Math.abs(along) < 1.1 && Math.abs(lat) < 0.85) abreast -= (Math.abs(lat) > 0.01 ? Math.sign(lat) : along > 0 ? 1 : -1) * (0.85 - Math.abs(lat)) * 0.6;
  });
  if (abreast) { want += abreast; hit = true; }
  want = Math.max(-1.3, Math.min(1.3, want));
  const tx = lx * want, tz = lz * want;
  if (snap) { w.dx = tx; w.dz = tz; }
  else if (dt > 0) {
    const ex = tx - w.dx, ez = tz - w.dz, e = Math.hypot(ex, ez), rate = hit ? 1.6 : was > 1 ? 0.9 : 0.5, m = Math.min(e * Math.min(1, dt * 6), rate * dt);
    if (e > 1e-4) { w.dx += (ex / e) * m; w.dz += (ez / e) * m; }
    const lat = (ex * lx + ez * lz);
    w.turn += (Math.max(-0.4, Math.min(0.4, -lat * 0.8)) - w.turn) * Math.min(1, dt * 5);
  }
  if (!hit && Math.abs(w.dx) + Math.abs(w.dz) < 0.05) w.side = 0;
  // Never inside another body.
  const hard = (dx: number, dz: number, d: number, r: number, share: number) => {
    if (d >= r) return;
    const m = (r - d) * share * (snap ? 1 : Math.min(1, dt * 12));
    if (d < 1e-3) { w.dx += lx * m; w.dz += lz * m; } else { w.dx -= (dx / d) * m; w.dz -= (dz / d) * m; }
  };
  still.near(x + w.dx, y, z + w.dz, 0.68, (_, dx, dz, d) => hard(dx, dz, d, 0.68, 1));
  moving.near(x + w.dx, y, z + w.dz, 0.7, (o, dx, dz, d) => { if (o !== w) hard(dx, dz, d, 0.7, 0.6); });
  const l = Math.hypot(w.dx, w.dz), most = Math.max(1.6, was);
  if (l > most) { w.dx *= most / l; w.dz *= most / l; }
  w.x = x + w.dx; w.y = y; w.z = z + w.dz; w.vx = fx * speed; w.vz = fz * speed;
}

/**
 * When a walker first comes into view close to the eye, steps them across the line of sight so they don't hide the
 * person just behind or in front.
 */
export function unstack(w: Mover, ex: number, ez: number, others: Grid<Spot>[]) {
  const d0 = Math.hypot(w.x - ex, w.z - ez) || 1, vx = (w.x - ex) / d0, vz = (w.z - ez) / d0;
  let shift = 0;
  for (const g of others) g.near(w.x, w.y, w.z, 2, (o, dx, dz) => {
    if (o === w) return;
    const across = dx * -vz + dz * vx, deep = dx * vx + dz * vz;
    if (Math.abs(deep) > 1.8 || Math.abs(across) > 0.5) return;
    const s = -(Math.abs(across) > 0.02 ? Math.sign(across) : deep > 0 ? 1 : -1) * (0.5 - Math.abs(across));
    if (Math.abs(s) > Math.abs(shift)) shift = s;
  });
  w.dx += -vz * shift; w.dz += vx * shift; w.x += -vz * shift; w.z += vx * shift;
}

/**
 * Where a path runs through a planter or a wall, finds how far to the side the walker must go to pass it.
 * Returns the sideways offset, or NaN when the way ahead is open.
 */
export function around(w: Mover, x: number, y: number, z: number, h: number, open: (x: number, y: number, z: number) => boolean) {
  const fx = -Math.sin(h), fz = -Math.cos(h), lx = -fz, lz = fx;
  let ahead = -1;
  for (let a = 0; a <= 2; a += 0.5) if (!open(x + fx * a, y, z + fz * a)) { ahead = a; break; }
  if (ahead < 0) return NaN;
  const cur = w.dx * lx + w.dz * lz, first = cur < -0.05 ? -1 : 1;
  for (let r = 0.25; r <= 3; r += 0.25) for (let q = 0; q < 2; q++) {
    const s = q ? -first : first;
    // Keep to the side already taken unless the other is much nearer.
    if (Math.abs(cur) > 0.3 && s !== first && r < 2.5) continue;
    const o = s * r, px = x + lx * o, pz = z + lz * o;
    if (open(px, y, pz) && open(px + fx * ahead, y, pz + fz * ahead) && open(px + fx * (ahead + 0.5), y, pz + fz * (ahead + 0.5))) return o;
  }
  return NaN;
}
