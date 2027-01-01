/** Tells the day and night layers when to draw and who draws whom. */
import * as THREE from 'three';
import { BODY, isLocomotion, type CrowdBuffer, type CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import { areaAt } from '../nightwalk/areas';
import { inBay } from '../promenade/cast';
import { duskgap, hands, LATE, passed } from './clock';
import { Handover } from './handover';

const frustum = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.3);
const seen = (x: number, y: number, z: number) => { ball.center.set(x, y + 0.9, z); return frustum.intersectsSphere(ball); };

/** The gate of one night layer. */
export class Gate {
  readonly h = new Handover();
  /** People this layer will draw or is drawing while both crowds share the place. */
  readonly claimed = new Set<number>();
  live = false; on = false;
  constructor(readonly side: 'bay' | 'walk') {
    this.h.soft = (b, i) => b.body[i]! < BODY.child;
    duskgap.stats[side] = () => ({ turns: this.h.count, mixing: this.h.mixing.size });
  }
  /** Whether the layer draws this frame. Without the day bodies it keeps its own switch. */
  open(f: CrowdRenderFrame, night: number, on: boolean) {
    this.live = duskgap.day && hands(f.rain, f.race);
    this.h.mixing.clear(); this.claimed.clear(); this.on = on;
    if (!on) return false;
    if (!this.live) return night > 0.6;
    const share = passed(night), cam = f.camera;
    if (share >= 1 && this.h.done) { this.h.begin(1, cam.position.x, cam.position.z, f.dt, seen); return true; }
    cam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.h.begin(share, cam.position.x, cam.position.z, f.dt, seen);
    return !this.h.idle;
  }
  /** True while both crowds share the place. */
  get mixed() { return this.live && !this.h.done; }
  of(b: CrowdBuffer, i: number) {
    if (!this.mixed) return 1;
    this.claimed.add(b.uid[i]!);
    return this.h.of(b, i);
  }
  /** Weight of someone the layer added itself. */
  extra(key: number, x: number, y: number, z: number) { return this.mixed ? this.h.weight(key, 0, x, y, z, true, true) : 1; }
  end() { if (this.live) this.h.end(); }
}

export const gates = { bay: new Gate('bay'), walk: new Gate('walk') };

/** Weight of the night body over someone the day bodies are drawing, 0 for none. */
export const over = (uid: number) => (gates.bay.h.mixing.size || gates.walk.h.mixing.size ? gates.bay.h.mixing.get(uid) ?? gates.walk.h.mixing.get(uid) ?? 0 : 0);
const claimed = (uid: number) => gates.bay.claimed.has(uid) || gates.walk.claimed.has(uid);

/** Whether a night layer brings people of its own to (x, z). */
function covered(x: number, z: number) {
  if (gates.bay.on && inBay(x, z)) return true;
  const a = gates.walk.on ? areaAt(x, z) : null;
  return !!a && a.gather > 0 && Math.hypot(x - a.hub[0], z - a.hub[1]) <= a.reach;
}
const busy = (h: Handover) => !h.idle && !h.done;

/** The day bodies' side of the handover. */
export class DaySide {
  /** True while the handover is in charge. */
  on = false;
  /** True while some people have changed over and others have not. */
  mixed = false;
  private h = new Handover();
  private extras = new Handover();
  private early = new Handover();
  private all = [this.h, this.extras, this.early];
  private weights = new Map<number, number>();
  private where = new Map<number, number>();
  private buf: CrowdBuffer | null = null;
  private drawing = false;

  constructor() {
    this.h.most = 8;
    duskgap.stats.rest = () => ({ turns: this.all.reduce((n, h) => n + h.count, 0), mixed: this.mixed, back: this.back });
  }
  /** People handed back to the crowd's own figures this frame. */
  back = 0;

  /**
   * Whether the day bodies draw this frame. `was` is what the earlier switch says, and still holds once the handover is over.
   */
  begin(was: boolean, f: CrowdRenderFrame, b: CrowdBuffer, night: number, race: boolean, ready: boolean) {
    const on = ready && hands(f.rain, race);
    if (on !== this.on) {
      for (const h of this.all) h.reset();
      // Leaving the handover, the earlier switch starts afresh.
      if (!on && !duskgap.on && !race) was = night < 0.45;
    }
    this.on = duskgap.day = on;
    this.weights.clear(); this.back = 0; this.buf = b;
    if (!on) { this.mixed = this.drawing = false; return was; }
    const share = passed(night), e = f.camera.matrixWorld.elements, x = e[12]!, z = e[14]!;
    if (share > 0 && (share < 1 || this.drawing)) {
      f.camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(M4.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse));
    }
    const late = passed(night, LATE);
    this.h.begin(late, x, z, f.dt, seen); this.extras.begin(late, x, z, f.dt, seen); this.early.begin(share, x, z, f.dt, seen);
    if (share >= 1 && !this.drawing) for (const h of this.all) h.finish();
    this.mixed = this.all.some(busy);
    // Someone a night layer is still changing over keeps their day body underneath.
    this.drawing = share < 1 || this.mixed || gates.bay.h.mixing.size > 0 || gates.walk.h.mixing.size > 0;
    return was || this.drawing;
  }

  /** True while people are going back to the crowd's own figures. */
  get late() { return this.mixed && !this.h.idle; }

  /** How far someone no night layer takes has gone back to the crowd's own figure. */
  gone(uid: number) {
    if (!this.mixed || this.h.idle) return 0;
    const known = this.weights.get(uid);
    if (known !== undefined) return known;
    let w = 0;
    if (!claimed(uid)) {
      const b = this.buf!;
      let i = this.where.get(uid);
      if (i === undefined || b.uid[i] !== uid) { this.where.clear(); for (let k = 0; k < b.count; k++) this.where.set(b.uid[k]!, k); i = this.where.get(uid); }
      if (i !== undefined) w = this.h.done ? 1 : this.h.weight(uid, b.party[i]!, b.x[i]!, b.y[i]!, b.z[i]!, !isLocomotion(b.clip[i]!), true);
    }
    if (w >= 1) this.back++;
    this.weights.set(uid, w);
    return w;
  }

  /** How much is left of a party the day bodies added. */
  left(key: number, x: number, y: number, z: number, still: boolean) {
    if (!this.mixed) return 1;
    const h = covered(x, z) ? this.early : this.extras;
    return h.idle ? 1 : h.done ? 0 : 1 - h.weight(key, 0, x, y, z, still, true);
  }

  end() { if (this.on) for (const h of this.all) h.end(); }
  dispose() { duskgap.day = false; }
}
