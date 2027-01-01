import * as THREE from 'three';
import type { RaceSession, RenderPose } from '../core/world-types';
import { lerpAngle } from '../core/math';
import type { RaceSim } from '../sim/sim';
import type { SimEntity } from '../sim/types';
import type { SimEventOf, SimEventType, TimedSimEvent } from '../sim/events';

const Y = new THREE.Vector3(0, 1, 0), tilt = new THREE.Quaternion();

export class Session implements RaceSession {
  readonly root = new THREE.Group();
  focus: number;
  private prev: { x: number; y: number; z: number; h: number }[];
  private poses: RenderPose[];
  private ePrev = new Map<number, [number, number, number]>();
  private ePos = new Map<number, THREE.Vector3>();
  private offs: (() => void)[] = [];
  private alpha = 1;
  constructor(readonly sim: RaceSim) {
    this.root.name = 'race';
    this.focus = Math.max(0, sim.karts.findIndex((k) => k.kind === 'player'));
    this.prev = sim.karts.map((k) => ({ ...k.pos, h: k.heading }));
    this.poses = sim.karts.map(() => ({ pos: new THREE.Vector3(), heading: 0, up: new THREE.Vector3(0, 1, 0), quat: new THREE.Quaternion() }));
    this.interpolate(1);
  }
  get api() { return this.sim; }
  get track() { return this.sim.track; }
  get config() { return this.sim.config; }
  step() {
    for (const k of this.sim.karts) { const p = this.prev[k.id]; p.x = k.pos.x; p.y = k.pos.y; p.z = k.pos.z; p.h = k.heading; }
    if (this.ePrev.size > this.sim.entities.length * 2 + 64) { this.ePrev.clear(); this.ePos.clear(); }
    for (const e of this.sim.entities) {
      const a = this.ePrev.get(e.id);
      if (a) { a[0] = e.pos.x; a[1] = e.pos.y; a[2] = e.pos.z; } else this.ePrev.set(e.id, [e.pos.x, e.pos.y, e.pos.z]);
    }
    this.sim.step();
  }
  snap() { for (const k of this.sim.karts) Object.assign(this.prev[k.id], k.pos, { h: k.heading }); this.ePrev.clear(); this.interpolate(1); }
  interpolate(a: number) {
    this.alpha = a;
    for (const k of this.sim.karts) {
      const p = this.prev[k.id], o = this.poses[k.id];
      const t = Math.abs(k.pos.x - p.x) + Math.abs(k.pos.z - p.z) + Math.abs(k.pos.y - p.y) > 10 ? 1 : a;
      o.pos.set(p.x + (k.pos.x - p.x) * t, p.y + (k.pos.y - p.y) * t, p.z + (k.pos.z - p.z) * t);
      o.heading = lerpAngle(p.h, k.heading, t);
      o.up.set(k.up.x, k.up.y, k.up.z).normalize();
      o.quat.setFromAxisAngle(Y, o.heading).premultiply(tilt.setFromUnitVectors(Y, o.up));
    }
  }
  pose(i: number) { return this.poses[i]; }
  entityPos(e: SimEntity) {
    let v = this.ePos.get(e.id); if (!v) this.ePos.set(e.id, (v = new THREE.Vector3()));
    const p = this.ePrev.get(e.id), a = this.alpha;
    return p ? v.set(p[0] + (e.pos.x - p[0]) * a, p[1] + (e.pos.y - p[1]) * a, p[2] + (e.pos.z - p[2]) * a) : v.set(e.pos.x, e.pos.y, e.pos.z);
  }
  on(fn: (e: TimedSimEvent) => void) { const off = this.sim.on(fn); this.offs.push(off); return off; }
  onType<T extends SimEventType>(t: T, fn: (e: SimEventOf<T>) => void) { const off = this.sim.onType(t, fn); this.offs.push(off); return off; }
  dispose() { this.offs.forEach((f) => f()); this.offs = []; }
}
