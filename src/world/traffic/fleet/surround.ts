/**
 * What stands around the nearest vehicles, for their reflections. Buildings, landmarks and trees
 * near the camera are rasterised into a coarse height map; each nearby vehicle then gets a ring of
 * distances and heights seen from where it stands, plus the kerbs and neighbours beside it.
 */
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import type { VehicleView } from '../sim/shared';

import { RING, SLOTS, SLOT_ROWS } from './surroundConst';
const N = 128, CELL = 2.5, HALF = (N * CELL) / 2, REACH = 130;
const OPEN = 120;

type Ring = readonly (readonly [number, number])[];
interface Svc { get(k: string): any }

const rnd = (a: number, b: number) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

/** Facade family: 0 concrete, 1 glass, 2 shophouse and colonial, 3 housing. */
const family = (kit: string | undefined, h: number) =>
  kit === 'glass' ? 1 : kit === 'shophouse' || kit === 'colonial' ? 2 : kit === 'hdb' || kit === 'condo' ? 3 : kit === undefined && h > 70 ? 1 : 0;

interface Slot {
  id: number; used: number; x: number; y: number; z: number; fresh: boolean;
  /** Target ring, eased into the texture. */
  want: Float32Array;
  /** Kerb offsets in vehicle x (left, right), lane phase and width, and whether known. */
  kl: number; kr: number; lane: number; lw: number; road: number; roadAt: number;
}

export class Surround {
  readonly data = new Float32Array(RING * SLOTS * SLOT_ROWS * 4);
  readonly tex = new THREE.DataTexture(this.data, RING, SLOTS * SLOT_ROWS, THREE.RGBAFormat, THREE.FloatType);
  readonly bytes = this.data.byteLength;
  private top = new Float32Array(N * N);
  private kind = new Uint8Array(N * N);
  private crown = new Float32Array(N * N);
  private ox = 1e9; private oz = 1e9; private built = -1e9; private trees = 0; private live = false;
  private slots: Slot[] = Array.from({ length: SLOTS }, () => ({
    id: -1, used: -1, x: 0, y: 0, z: 0, fresh: true, want: new Float32Array(RING * 8),
    kl: -30, kr: 30, lane: 0, lw: 3.4, road: 0, roadAt: -1e9,
  }));
  private tmp = new Float32Array(RING * 8);
  private frame = 0; private budget = 0; private ease = 1;
  private views: readonly VehicleView[] = [];
  /** Per-frame list of vehicles close enough to show in a neighbour's doors. */
  private near: number[] = [];
  tone: (v: VehicleView) => readonly number[] = () => [0.3, 0.3, 0.3, 4.5, 1.45];
  /** Of the slot last returned: 1 has a neighbour, 2 is lit by a beam. */
  flags = 0;
  /** How strongly headlamps are on, 0..1. */
  lamps = 0;

  constructor(private ctx: WorldContext) {
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.tex.wrapS = THREE.RepeatWrapping;
    this.tex.needsUpdate = true;
  }

  private svc(k: string): any {
    const s = (this.ctx.world as { services?: Svc } | undefined)?.services;
    return this.ctx.inCity && s?.get ? s.get(k) : undefined;
  }

  /** Call once per frame before `slot`. `snap` skips easing, for captures. */
  begin(cx: number, cy: number, cz: number, views: readonly VehicleView[], count: number, snap: boolean, dt: number) {
    this.frame++; this.views = views;
    this.ease = snap ? 1 : 1 - Math.exp(-Math.max(dt, 0) * 5);
    this.budget = snap ? SLOTS : 2;
    const moved = Math.hypot(cx - this.ox - HALF, cz - this.oz - HALF);
    const stale = this.live && this.trees === 0 && this.frame - this.built > 90;
    if (moved > 40 || stale || (this.live !== !!this.svc('buildings'))) this.raster(cx, cz);
    this.near.length = 0;
    for (let i = 0; i < count; i++) {
      const v = views[i];
      if (v.fade > 0.5 && Math.abs(v.x - cx) < 70 && Math.abs(v.z - cz) < 70 && Math.abs(v.y - cy) < 60) this.near.push(i);
    }
  }
  end() { this.tex.needsUpdate = true; }

  private fill(ring: Ring, h: number, k: number) {
    let z0 = 1e9, z1 = -1e9;
    for (const p of ring) { if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
    const j0 = Math.max(0, Math.floor((z0 - this.oz) / CELL)), j1 = Math.min(N - 1, Math.floor((z1 - this.oz) / CELL));
    const xs: number[] = [];
    for (let j = j0; j <= j1; j++) {
      const z = this.oz + (j + 0.5) * CELL;
      xs.length = 0;
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const p = ring[a], q = ring[b];
        if ((p[1] > z) !== (q[1] > z)) xs.push(p[0] + ((z - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
      }
      xs.sort((a, b) => a - b);
      for (let s = 0; s + 1 < xs.length; s += 2) {
        const i0 = Math.max(0, Math.floor((xs[s] - this.ox) / CELL)), i1 = Math.min(N - 1, Math.floor((xs[s + 1] - this.ox) / CELL));
        for (let i = i0; i <= i1; i++) { const o = j * N + i; if (h > this.top[o]) { this.top[o] = h; this.kind[o] = k; } }
      }
    }
  }

  private raster(cx: number, cz: number) {
    this.ox = Math.round(cx / CELL) * CELL - HALF; this.oz = Math.round(cz / CELL) * CELL - HALF;
    this.built = this.frame; this.trees = 0;
    this.top.fill(-1e9); this.crown.fill(-1e9);
    const B = this.svc('buildings');
    this.live = !!B?.buildingsNear;
    for (const s of this.slots) s.roadAt = -1e9;
    if (!this.live) return;
    try {
      for (const b of B.buildingsNear(cx, cz, HALF * 1.2)) {
        if (b.excluded) continue;
        const k = family(b.kit, b.height) * 16 + Math.floor(rnd(b.centroid?.[0] ?? 0, b.centroid?.[1] ?? 0) * 16);
        for (const p of b.parts ?? []) if (p.footprint?.length > 2 && p.maxY - (b.groundY ?? 0) > 3 && p.minY - (b.groundY ?? 0) < 25) this.fill(p.footprint, p.maxY, k);
      }
      for (const l of this.svc('landmarks')?.near?.(cx, cz, HALF * 1.2) ?? []) {
        const gy = l.origin?.[1] ?? 0, k = family(undefined, (l.topY ?? 0) - gy) * 16 + Math.floor(rnd(l.origin?.[0] ?? 0, 3) * 16);
        for (const c of l.colliders ?? []) {
          if ((c.kind && c.kind !== 'solid') || c.y1 - gy < 5) continue;
          if (c.shape === 'prism' && c.ring?.length > 2) this.fill(c.ring, c.y1, k);
          else if (c.shape === 'box' && c.w * c.d > 30) {
            const co = Math.cos(c.rotY ?? 0), si = Math.sin(c.rotY ?? 0), w = c.w / 2, d = c.d / 2;
            this.fill([[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => [c.x + co * x + si * z, c.z - si * x + co * z] as [number, number]), c.y1, k);
          } else if (c.shape === 'cylinder' && c.r > 4) this.disc(c.x, c.z, c.r, c.y1, this.top, k);
        }
      }
      for (const t of this.svc('vegetation')?.trunksNear?.(cx, cz, HALF) ?? []) {
        if (t.height < 4) continue;
        this.trees++;
        const palm = String(t.species).includes('palm');
        this.disc(t.x, t.z, Math.min(9, Math.max(2.5, t.height * (palm ? 0.25 : 0.5))), t.y + t.height, this.crown, -1);
      }
    } catch { /* surroundings are optional; whatever was gathered stays */ }
  }
  private disc(x: number, z: number, r: number, h: number, into: Float32Array, k: number) {
    const i0 = Math.max(0, Math.floor((x - r - this.ox) / CELL)), i1 = Math.min(N - 1, Math.floor((x + r - this.ox) / CELL));
    const j0 = Math.max(0, Math.floor((z - r - this.oz) / CELL)), j1 = Math.min(N - 1, Math.floor((z + r - this.oz) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(this.ox + (i + 0.5) * CELL - x, this.oz + (j + 0.5) * CELL - z) / r;
      if (d > 1) continue;
      const o = j * N + i, v = k < 0 ? h - d * d * 3 : h;
      if (v > into[o]) { into[o] = v; if (k >= 0) this.kind[o] = k; }
    }
  }

  /** Ring seen from (x, y, z). Rows: [d1, h1, d2, h2] and [tree d, tree h, family, tone]. */
  private scan(s: Slot, x: number, y: number, z: number, heading: number) {
    const w = s.want;
    for (let i = 0; i < RING; i++) {
      const a = ((i + 0.5) / RING) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      let d1 = OPEN, h1 = 0, d2 = OPEN, h2 = 0, dt = OPEN, ht = 0, k = 0;
      if (this.live) {
        let best = 0;
        for (let t = 3; t < REACH; t += t < 40 ? 1.8 : 3.5) {
          const ci = Math.floor((x + dx * t - this.ox) / CELL), cj = Math.floor((z + dz * t - this.oz) / CELL);
          if (ci < 0 || cj < 0 || ci >= N || cj >= N) break;
          const o = cj * N + ci, h = this.top[o] - y;
          if (ht === 0 && t < 70 && this.crown[o] - y > 3) { dt = t + 1; ht = this.crown[o] - y; }
          if (h > 3) {
            if (h1 === 0) { d1 = t; h1 = h; best = h / t; k = this.kind[o]; }
            else if (t - d1 < 6 && h2 === 0) { h1 = Math.max(h1, h); best = h1 / d1; }
            else if (h / t > best * 1.15) { d2 = t; h2 = h; best = h / t; }
          }
        }
      } else {
        // no city: a plain street along the vehicle's heading
        const c = Math.cos(heading), sn = Math.sin(heading), side = dx * c - dz * sn, fwd = -dx * sn - dz * c;
        const wall = side > 0 ? 20 : 26, t = Math.min(wall / Math.max(Math.abs(side), 0.05), 70 / Math.max(Math.abs(fwd), 0.05));
        const along = fwd * t + (side > 0 ? 0 : 200), blk = Math.floor(along / 30), r = rnd(blk, 1.7);
        d1 = t; h1 = r < 0.2 ? 9 : 14 + r * r * 50; k = (r > 0.6 ? 16 : 0) + Math.floor(rnd(blk, 4.1) * 16);
        const t2 = 11 / Math.max(Math.abs(side), 0.05), g = Math.floor((fwd * t2 + (side > 0 ? 0 : 90)) / 14);
        if (t2 < 60 && rnd(g, 8.3) > 0.45) { dt = t2; ht = 9 + rnd(g, 2.2) * 5; }
      }
      const o = i * 4, p = RING * 4 + o;
      w[o] = d1; w[o + 1] = h1; w[o + 2] = h2 > 0 ? d2 : d1; w[o + 3] = h2;
      w[p] = dt; w[p + 1] = ht; w[p + 2] = k >> 4; w[p + 3] = (k & 15) / 15;
    }
    // empty bins take the nearest filled neighbour's values, so filtering between bins stays smooth
    const src = this.tmp;
    for (const [d, h, extra] of [[0, 1, RING * 4 + 2], [2, 3, -1], [RING * 4, RING * 4 + 1, -1]]) {
      src.set(w);
      for (let i = 0; i < RING; i++) {
        if (src[i * 4 + h] > 0) continue;
        for (let k = 1; k < RING / 2; k++) {
          const l = ((i - k + RING) % RING) * 4, r = ((i + k) % RING) * 4, j = src[l + h] > 0 ? l : src[r + h] > 0 ? r : -1;
          if (j < 0) continue;
          w[i * 4 + d] = src[j + d];
          if (extra >= 0) { w[i * 4 + extra] = src[j + extra]; w[i * 4 + extra + 1] = src[j + extra + 1]; }
          break;
        }
      }
      // distances vary gently around the ring
      for (let pass = 0; pass < 2; pass++) {
        src.set(w);
        for (let i = 0; i < RING; i++) w[i * 4 + d] = (src[((i + RING - 1) % RING) * 4 + d] + 2 * src[i * 4 + d] + src[((i + 1) % RING) * 4 + d]) / 4;
      }
    }
    s.x = x; s.y = y; s.z = z;
  }

  private kerbs(s: Slot, v: VehicleView) {
    s.road = 0; s.kl = -40; s.kr = 40; s.lane = 0; s.lw = 3.4;
    const R = this.svc('roads');
    if (!R?.nearestEdge) return;
    try {
      const e = R.nearestEdge(v.x, v.z, { maxDist: 20, y: v.y });
      if (!e?.edge) return;
      const E = e.edge, c = Math.cos(v.heading), sn = Math.sin(v.heading);
      // edge lateral axis points left of a->b
      const lx = -Math.cos(e.heading), lz = Math.sin(e.heading), dot = lx * c - lz * sn;
      if (Math.abs(dot) < 0.8) return;
      const sg = dot > 0 ? 1 : -1, hw = E.width / 2;
      const a = (-hw - e.lat) * sg, b = (hw - e.lat) * sg;
      s.kl = Math.min(a, b); s.kr = Math.max(a, b);
      // carry on across a junction mouth or a second carriageway
      const open = (d: number) => R.isOnRoad?.(v.x + c * d, v.z - sn * d, v.y) === true;
      if (open(s.kl - 1.5)) s.kl = -40;
      if (open(s.kr + 1.5)) s.kr = 40;
      s.lw = E.laneWidth || 3.4;
      s.lane = ((E.split ?? -hw) - e.lat) * sg;
      s.road = e.s > (E.trimA ?? 0) && e.s < E.length - (E.trimB ?? 0) ? 1 : 0.5;
    } catch { s.road = 0; }
  }

  /** Index + 1 of the ring for this vehicle, or 0 when none is free. */
  slot(v: VehicleView): number {
    let k = -1, free = -1;
    for (let i = 0; i < SLOTS; i++) {
      const s = this.slots[i];
      if (s.id === v.id) { k = i; break; }
      if (free < 0 && s.used < this.frame - 1) free = i;
    }
    if (k < 0) {
      if (free < 0) for (let i = 0; i < SLOTS; i++) if (this.slots[i].used < this.frame) { free = i; break; }
      if (free < 0 || this.budget < -3) return 0;
      k = free; const s = this.slots[k];
      s.id = v.id; s.fresh = true; s.roadAt = -1e9;
    }
    const s = this.slots[k];
    s.used = this.frame;
    const moved = Math.hypot(v.x - s.x, v.z - s.z);
    if (s.fresh || moved > 25 || s.roadAt < -1e8 || (moved > 2.5 && this.budget > 0)) {
      if (moved > 25) s.fresh = true;
      this.budget--;
      this.scan(s, v.x, v.y, v.z, v.heading);
      this.kerbs(s, v); s.roadAt = this.frame;
    }
    const D = this.data, base = k * SLOT_ROWS * RING * 4, e = s.fresh ? 1 : this.ease;
    for (let i = 0; i < RING * 8; i++) D[base + i] += (s.want[i] - D[base + i]) * e;
    s.fresh = false;
    // kerb offsets follow the vehicle between scans
    const c = Math.cos(v.heading), sn = Math.sin(v.heading), shift = (v.x - s.x) * c - (v.z - s.z) * sn;
    const m = base + RING * 8;
    D[m] = s.x; D[m + 1] = s.y; D[m + 2] = s.z; D[m + 3] = s.road;
    D[m + 4] = s.kl - shift; D[m + 5] = s.kr - shift; D[m + 6] = s.lane - shift; D[m + 7] = s.lw;
    // nearest neighbour on either side
    this.flags = 0;
    for (let side = 0; side < 2; side++) {
      let best = 1e9, bi = -1, bx = 0, bz = 0;
      for (let n = 0; n < this.near.length; n++) {
        const q = this.views[this.near[n]];
        if (q === v || q.id === v.id || Math.abs(q.y - v.y) > 2) continue;
        const dx = q.x - v.x, dz = q.z - v.z;
        if (dx * dx + dz * dz > 400) continue;
        const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
        if ((side ? lx : -lx) < 2 || Math.abs(lx) > 11 || Math.abs(lz) > 12) continue;
        const sc = Math.abs(lx) + Math.abs(lz) * 0.5;
        if (sc < best) { best = sc; bi = this.near[n]; bx = lx; bz = lz; }
      }
      const o = m + 8 + side * 8;
      if (bi < 0) { D[o + 3] = 0; continue; }
      const t = this.tone(this.views[bi]);
      D[o] = bx; D[o + 1] = bz; D[o + 2] = t[3] * 0.5; D[o + 3] = t[3] < 3 ? 0 : t[4];
      if (t[3] >= 3) this.flags = 1;
      D[o + 4] = t[0]; D[o + 5] = t[1]; D[o + 6] = t[2]; D[o + 7] = 0;
    }
    this.beamOn(v, m + 24, c, sn);
    if (D[m + 27] > 0) this.flags |= 2;
    return k + 1;
  }

  /** The strongest pair of headlamps shining on this vehicle, in its own frame. */
  private beamOn(v: VehicleView, o: number, c: number, sn: number) {
    const D = this.data;
    D[o + 3] = 0;
    if (this.lamps < 0.05) return;
    let best = 0;
    for (let n = 0; n < this.near.length; n++) {
      const q = this.views[this.near[n]];
      if (q.id === v.id || q.parked || Math.abs(q.y - v.y) > 2.5) continue;
      const dx = q.x - v.x, dz = q.z - v.z;
      if (dx * dx + dz * dz > 1600) continue;
      const qc = Math.cos(q.heading), qs = Math.sin(q.heading);
      // this vehicle as the other sees it
      const ahead = dx * qs + dz * qc, off = -dx * qc + dz * qs;
      if (ahead < 1) continue;
      const L = this.tone(q)[3], d = Math.max(0, ahead - L / 2 - 2);
      if (d > 30) continue;
      const x = off / (1.6 + d * 0.2), t = Math.min(1, Math.max(0, (30 - d) / 14));
      const k = Math.exp(-x * x * 1.4) * t * t * (3 - 2 * t) / (1 + d * 0.04) * Math.min(1, q.fade) * (L < 3 ? 0.5 : 1);
      if (k <= best) continue;
      best = k;
      const fx = dx - qs * L / 2, fz = dz - qc * L / 2;
      D[o] = fx * c - fz * sn; D[o + 1] = q.y - v.y + (L > 8 ? 0.9 : 0.7); D[o + 2] = fx * sn + fz * c; D[o + 3] = k * this.lamps;
      D[o + 4] = -qs * c + qc * sn; D[o + 5] = -qs * sn - qc * c; D[o + 6] = L < 3 ? 0 : 0.65; D[o + 7] = 0;
    }
  }

  dispose() { this.tex.dispose(); }
}
