// What already stands beside a stretch: the race kit's modules, fixtures, trunks and spectators.
import * as THREE from 'three';
import type { Track } from '../../../../sim/track';
import type { Item, Module } from '../street-b/kit';
import { edgeAt } from '../street-b/layout';
import { EDGE_MODULES } from '../streetfix/plan';

export interface Loc { s: number; side: number; e: number; h: number }

/** Fast lookup from a world point to the nearest station of one stretch. */
export class Locator {
  private cells = new Map<number, number>();
  readonly box = new THREE.Box3();
  private loc;
  constructor(readonly t: Track, readonly a: number, readonly b: number, readonly reach: number) {
    this.loc = t.locateOn(0, 0, 0, 0, a);
    const best = new Map<number, number>(), R = Math.ceil((reach + 14) / 8);
    for (let s = a; s <= b + 0.01; s += 4) {
      const p = t.pointAt(0, s, 0, 0); this.box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z));
      const ci = Math.floor(p.x / 8), cj = Math.floor(p.z / 8);
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
        const k = (ci + i) * 4096 + cj + j, d = Math.hypot((ci + i + 0.5) * 8 - p.x, (cj + j + 0.5) * 8 - p.z);
        if (d < (best.get(k) ?? Infinity)) { best.set(k, d); this.cells.set(k, s); }
      }
    }
    this.box.expandByVector(new THREE.Vector3(reach + 16, 14, reach + 16));
  }
  /** Station and distance outside the edge, or null. */
  at(x: number, y: number, z: number): Loc | null {
    const hint = this.cells.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8));
    if (hint === undefined) return null;
    const l = this.t.locateOn(0, x, y, z, hint, this.loc);
    let s = l.s; const L = this.t.data.length;
    if (s < this.a - L / 2) s += L; else if (s > this.b + L / 2) s -= L;
    if (s < this.a || s > this.b) return null;
    const side = l.offset > 0 ? 1 : -1;
    return { s, side, e: Math.abs(l.offset) - edgeAt(this.t, l.s, side), h: y - l.y };
  }
}

/** Occupied ground on a half-metre grid. */
export class Raster {
  private cells = new Set<number>();
  private key(i: number, j: number) { return (i + 20000) * 40000 + j + 20000; }
  mark(x: number, z: number) { this.cells.add(this.key(Math.floor(x * 2), Math.floor(z * 2))); }
  disc(x: number, z: number, r: number) {
    for (let i = Math.floor((x - r) * 2); i <= Math.floor((x + r) * 2); i++) for (let j = Math.floor((z - r) * 2); j <= Math.floor((z + r) * 2); j++)
      if (Math.hypot(i / 2 + 0.25 - x, j / 2 + 0.25 - z) < r + 0.25) this.cells.add(this.key(i, j));
  }
  has(x: number, z: number) { return this.cells.has(this.key(Math.floor(x * 2), Math.floor(z * 2))); }
  /** Mark every triangle of a mesh between heights y0 and y1 inside the box. */
  mesh(m: THREE.Mesh, box: THREE.Box3, y0: number, y1: number) {
    const g = m.geometry, P = g?.attributes.position;
    if (!P || (m as THREE.InstancedMesh).isInstancedMesh) return;
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingBox!.intersectsBox(box)) return;
    const I = g.index?.array, n = I ? I.length : P.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const a = I ? I[t]! : t, b = I ? I[t + 1]! : t + 1, c = I ? I[t + 2]! : t + 2;
      if (a === b) continue;
      const ax = P.getX(a), az = P.getZ(a);
      if (ax < box.min.x || ax > box.max.x || az < box.min.z || az > box.max.z) continue;
      const ay = P.getY(a), by = P.getY(b), cy = P.getY(c);
      if (Math.max(ay, by, cy) < y0 || Math.min(ay, by, cy) > y1) continue;
      const bx = P.getX(b) - ax, bz = P.getZ(b) - az, cx = P.getX(c) - ax, cz = P.getZ(c) - az;
      const k = Math.min(60, Math.max(1, Math.ceil(Math.max(Math.hypot(bx, bz), Math.hypot(cx, cz), Math.hypot(bx - cx, bz - cz)) / 0.4)));
      for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
        const u = i / k, v = j / k, y = ay + (by - ay) * u + (cy - ay) * v;
        if (y >= y0 && y <= y1) this.mark(ax + bx * u + cx * v, az + bz * u + cz * v);
      }
    }
  }
}

/** One side of a stretch in metre-long cells. */
export class Lane {
  /** Outer face of the kit's continuous line, and the height of its barriers. */
  readonly back: Float32Array;
  readonly top: Float32Array;
  /** Spectators known to stand here, per metre outward. */
  readonly fans: Uint8Array;
  /** Outermost edge built on so far. */
  readonly used: Float32Array;
  constructor(readonly a: number, b: number) {
    const n = Math.ceil(b - a) + 2;
    this.back = new Float32Array(n).fill(0.9); this.top = new Float32Array(n).fill(1);
    this.fans = new Uint8Array(n * 16); this.used = new Float32Array(n);
  }
  i(s: number) { return Math.max(0, Math.min(this.back.length - 1, Math.floor(s - this.a))); }
  each(s0: number, s1: number, f: (i: number) => void) { for (let i = this.i(s0), j = this.i(s1); i <= j; i++) f(i); }
  max(arr: Float32Array | Uint8Array, s0: number, s1: number) { let m = 0; this.each(s0, s1, (i) => { if (arr[i]! > m) m = arr[i]!; }); return m; }
  fan(s: number, e: number, n = 1) { if (e < 0 || e >= 16) return; const k = this.i(s) * 16 + Math.floor(e); this.fans[k] = Math.min(255, this.fans[k]! + n); }
  count(s0: number, s1: number, e0 = 0, e1 = 16) {
    let m = 0; this.each(s0, s1, (i) => { for (let e = Math.max(0, Math.floor(e0)); e < Math.min(16, e1); e++) m += this.fans[i * 16 + e]!; }); return m;
  }
  /** Distance outside the edge that holds `share` of the spectators here. */
  depth(s0: number, s1: number, share = 0.8) {
    const all = this.count(s0, s1); let m = 0;
    for (let e = 0; e < 16; e++) { m += this.count(s0, s1, e, e + 1); if (m >= all * share) return e + 1; }
    return 0;
  }
}

const LINE = new Set(['water', 'waterlow', 'block', 'blockad', 'blockend', 'tyres', 'belt', 'board', 'crowdban', ...EDGE_MODULES]);

/** Record the kit's modules: continuous runs on the lanes, single fixtures and bleachers in `posts`. */
export function readKit(items: readonly (Item & { at: number })[], mods: Record<string, Module>, L: Locator, lanes: Record<number, Lane>, posts: Raster, tall: [number, number, number][] = []) {
  for (const it of items) {
    const m = mods[it.m];
    if (!m || it.at < L.a - 6 || it.at > L.b + 6 || it.m === 'trussspan' || it.m === 'gantryboard' || it.m === 'sandbag') continue;
    const l = L.t.locateOn(0, it.x, it.y, it.z, it.at), side = l.offset > 0 ? 1 : -1, e = Math.abs(l.offset) - edgeAt(L.t, l.s, side), lane = lanes[side]!;
    const fl = Math.hypot(it.fx, it.fz) || 1, fx = it.fx / fl, fz = it.fz / fl, sx = it.sx ?? 1;
    const x0 = m.min[0]! * sx, x1 = m.max[0]! * sx, z0 = m.min[2]!, z1 = m.max[2]!, half = (x1 - x0) / 2;
    const push = (to: number) => lane.each(it.at - half, it.at + half, (i) => { lane.back[i] = Math.max(lane.back[i]!, to); });
    if (LINE.has(it.m) || (it.m === 'crowd' && e < 0.8)) {
      push(e - z0 + 0.25);
      lane.each(it.at - half, it.at + half, (i) => { lane.top[i] = Math.max(lane.top[i]!, m.max[1]!); });
    } else if (it.m === 'crowd') push(e + 0.4);
    else if (it.m === 'fence') push(e + 0.4);
    else if (it.m === 'boardhi') { push(e - z0 + 0.3); lane.each(it.at - half, it.at + half, (i) => { lane.top[i] = m.max[1]!; }); }
    else {
      if (it.m === 'flag' || it.m === 'mast') { posts.disc(it.x, it.z, 0.4); tall.push([it.x, it.z, 0.6]); continue; }
      for (let x = x0; x <= x1 + 0.01; x += 0.4) for (let z = z0; z <= z1 + 0.01; z += 0.3) posts.mark(it.x + fz * x + fx * z, it.z - fx * x + fz * z);
    }
  }
}
