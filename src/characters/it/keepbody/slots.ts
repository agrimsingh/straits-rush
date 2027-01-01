/**
 * Draws fitted pedestrians beyond the reach of their detailed bodies. Each keeps a row of its own from frame to frame,
 * so most frames only move it, and the list of triangles is rewritten only when someone comes or goes.
 */
import * as THREE from 'three';
import type { Piece } from '../pedfit/batch';
import { ROW } from '../pedfit/shader';
import { Indices } from '../trim2/indices';

export const STRIDE = ROW * 4;

export class Slot<T = unknown> {
  who: T | null = null;
  uid = -1;
  /** Frame last drawn, and frame the pose is due again. */
  seen = -9; due = 0;
  /** Clip and umbrella the pose was made for. */
  key = -1;
  /** Offset from the crowd's position, and a fixed heading when `fixed`. */
  ox = 0; oy = 0; oz = 0; yaw = 0; fixed = false; seated = false;
  pieces: Piece[] = [];
  live = false;
  constructor(readonly row: number, readonly at: number) {}
}

export class Slots<T> {
  readonly mesh: THREE.Mesh;
  private byUid = new Map<number, Slot<T>>();
  private bySlot: (Slot<T> | undefined)[] = [];
  private free: Slot<T>[];
  private live: Slot<T>[] = [];
  private geo = new THREE.BufferGeometry();
  private idx: Indices;
  private dirty = false; private moved = false;
  private cur: Slot<T> | null = null; private n = 0;
  frame = 0; count = 0; tris = 0;

  constructor(readonly data: Float32Array, private tex: THREE.DataTexture, material: THREE.Material, first: number, readonly cap: number, maxTris: number) {
    this.free = Array.from({ length: cap }, (_, i) => new Slot<T>(first + cap - 1 - i, (first + cap - 1 - i) * STRIDE));
    this.idx = new Indices(this.geo, maxTris * 3, 12000 * 3); this.geo.setDrawRange(0, 0);
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = (this.mesh = new THREE.Mesh(this.geo, material));
    m.name = 'characters-keepbody'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.visible = false;
    m.userData.perfLayer = 'crowds'; m.userData.bake = { exclude: true };
  }

  begin() { this.frame++; this.count = 0; this.cur = null; }

  find(uid: number, i: number): Slot<T> | undefined {
    const s = this.bySlot[i];
    if (s && s.uid === uid && s.live) return s;
    const t = this.byUid.get(uid);
    if (t) this.bySlot[i] = t;
    return t;
  }

  /** The row of `uid`, opened for writing, or null when none is left. */
  open(uid: number, i: number, who: T): Slot<T> | null {
    let s = this.find(uid, i);
    if (!s) {
      if (!this.free.length) this.sweep();
      s = this.free.pop();
      if (!s) return null;
      s.uid = uid; s.live = true; s.seen = -9; s.pieces.length = 0; s.key = -1;
      this.byUid.set(uid, s); this.bySlot[i] = s; this.live.push(s); this.dirty = true;
    }
    s.who = who;
    if (s.seen !== this.frame) this.count++;
    s.seen = this.frame; this.cur = s; this.n = 0; this.moved = true;
    return s;
  }
  add(p: Piece) {
    const L = this.cur!.pieces;
    if (L[this.n] !== p) { L[this.n] = p; this.dirty = true; }
    this.n++;
  }
  close() {
    const L = this.cur!.pieces;
    if (L.length > this.n) { L.length = this.n; this.dirty = true; }
    this.cur = null;
  }

  /** Moves a kept figure on without touching its pose. */
  move(s: Slot<T>, x: number, y: number, z: number, yaw: number, fade: number) {
    s.seen = this.frame; this.count++;
    const D = this.data, o = s.at;
    x = Math.fround(x + s.ox); y = Math.fround(y + s.oy); z = Math.fround(z + s.oz);
    yaw = s.fixed ? s.yaw : Math.fround(yaw); fade = Math.fround(fade);
    if (D[o] === x && D[o + 2] === z && D[o + 3] === yaw && D[o + 5] === fade && D[o + 1] === y) return;
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = yaw; D[o + 5] = fade;
    this.moved = true;
  }

  private sweep() {
    let k = 0;
    for (let j = 0; j < this.live.length; j++) {
      const s = this.live[j]!;
      if (s.seen === this.frame) { this.live[k++] = s; continue; }
      this.byUid.delete(s.uid); s.live = false; s.who = null; s.uid = -1; this.free.push(s); this.dirty = true;
    }
    this.live.length = k;
  }
  each(f: (s: Slot<T>) => void) { for (const s of this.live) f(s); }
  clear() { this.frame++; this.count = 0; this.sweep(); }

  end() {
    if (this.live.length !== this.count) this.sweep();
    if (this.dirty) {
      this.dirty = false;
      let o = 0, need = 0;
      for (const s of this.live) for (const p of s.pieces) need += p.index.length;
      const I = this.idx.room(Math.min(need, this.idx.max));
      for (const s of this.live) {
        const base = s.row << 18;
        for (const p of s.pieces) {
          const X = p.index;
          if (o + X.length > I.length) break;
          for (let i = 0; i < X.length; i++) I[o + i] = base + X[i]!;
          o += X.length;
        }
      }
      this.tris = o / 3;
      this.idx.flush(o);
    }
    this.mesh.visible = this.tris > 0;
    if (this.moved && this.tris) this.tex.needsUpdate = true;
    this.moved = false;
    return this.tris ? 1 : 0;
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); }
}
