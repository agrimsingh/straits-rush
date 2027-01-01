import { cloneKart, tuning, wrapAngle, type KartState, type Vec3 } from '../../../sim/kart';

function copy3(o: Vec3, a: Vec3): void {
  o.x = a.x;
  o.y = a.y;
  o.z = a.z;
}
function lerp3(o: Vec3, a: Vec3, b: Vec3, t: number): void {
  o.x = a.x + (b.x - a.x) * t;
  o.y = a.y + (b.y - a.y) * t;
  o.z = a.z + (b.z - a.z) * t;
}

/** Keeps the previous tick of one kart and produces a blended render state. Never aliases sim vectors. */
export class KartInterp {
  readonly view: KartState;
  private src: KartState;
  private pos: Vec3 = { x: 0, y: 0, z: 0 };
  private up: Vec3 = { x: 0, y: 1, z: 0 };
  private outPos: Vec3 = { x: 0, y: 0, z: 0 };
  private outUp: Vec3 = { x: 0, y: 1, z: 0 };
  private outVel: Vec3 = { x: 0, y: 0, z: 0 };
  private heading = 0;
  private slip = 0;
  private lean = 0;
  private hop = 0;

  constructor(k: KartState) {
    this.src = k;
    this.view = cloneKart(k);
    this.snap(k);
  }

  /** Call just before each sim tick. */
  capture(): void {
    const k = this.src;
    copy3(this.pos, k.pos);
    copy3(this.up, k.up);
    this.heading = k.heading;
    this.slip = k.slipAngle;
    this.lean = k.lean;
    this.hop = k.hopHeight;
  }

  snap(k: KartState = this.src): void {
    this.src = k;
    this.capture();
    this.blend(1);
  }

  /** Returns true when the kart jumped further than one tick allows. */
  jumped(): boolean {
    const k = this.src.pos;
    const p = this.pos;
    const lim = tuning.stage.snapDistance;
    return Math.hypot(k.x - p.x, k.y - p.y, k.z - p.z) > lim;
  }

  blend(a: number): KartState {
    const k = this.src;
    const v = this.view;
    if (this.jumped()) this.capture();
    Object.assign(v, k);
    lerp3(this.outPos, this.pos, k.pos, a);
    lerp3(this.outUp, this.up, k.up, a);
    copy3(this.outVel, k.vel);
    v.pos = this.outPos;
    v.up = this.outUp;
    v.vel = this.outVel;
    v.heading = wrapAngle(this.heading + wrapAngle(k.heading - this.heading) * a);
    v.slipAngle = this.slip + (k.slipAngle - this.slip) * a;
    v.lean = this.lean + (k.lean - this.lean) * a;
    v.hopHeight = this.hop + (k.hopHeight - this.hop) * a;
    return v;
  }
}
