/** Per-figure secondary motion: a damped spring for loose cloth and hair, gaze and blinking. Node-safe. */
import { carryPoint, newDrive } from './pose';

const h1 = (x: number) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export class Secondary {
  readonly drive = newDrive();
  /** Offset in model space for fully weighted vertices. */
  readonly sway = new Float32Array(3);
  private v = new Float32Array(3); private last = new Float64Array(3); private vel = new Float64Array(3); private p = new Float64Array(3);
  private live = false;
  constructor(public seed = 0) {}
  reset() { this.live = false; this.sway.fill(0); this.v.fill(0); this.vel.fill(0); }

  update(P: Float32Array, x: number, y: number, z: number, heading: number, scale: number, time: number, dt: number, windX = 0, windZ = 0, talk = false) {
    const c = Math.cos(heading), s = Math.sin(heading), D = this.drive;
    carryPoint(P, 4, 0, 1.55, 0.06, this.p);
    const px = this.p[0]! * scale, pz = this.p[2]! * scale;
    const wx = x + px * c + pz * s, wy = y + this.p[1]! * scale, wz = z - px * s + pz * c;
    if (dt > 0) {
      const jump = Math.hypot(wx - this.last[0]!, wy - this.last[1]!, wz - this.last[2]!);
      if (!this.live || dt > 0.25 || jump > 1) { this.reset(); this.live = true; }
      else {
        const k = 1 - Math.exp(-dt * 12);
        const nx = (wx - this.last[0]!) / dt, ny = (wy - this.last[1]!) / dt, nz = (wz - this.last[2]!) / dt;
        const ax = (nx - this.vel[0]!) * k, ay = (ny - this.vel[1]!) * k, az = (nz - this.vel[2]!) * k;
        this.vel[0] += ax; this.vel[1] += ay; this.vel[2] += az;
        // World to model.
        const lx = (a: number, b: number) => a * c - b * s, lz = (a: number, b: number) => a * s + b * c;
        const gust = 0.6 + 0.4 * Math.sin(time * 1.7 + this.seed * 9) * Math.sin(time * 0.63 + this.seed * 4);
        const rx = (windX * gust - this.vel[0]! * 0.8) * 0.006, rz = (windZ * gust - this.vel[2]! * 0.8) * 0.006;
        const tx = lx(rx, rz), tz = lz(rx, rz);
        this.v[0] -= lx(ax, az) * 0.5; this.v[1] -= ay * 0.5; this.v[2] -= lz(ax, az) * 0.5;
        const steps = Math.ceil(dt / 0.017), h = dt / steps;
        for (let i = 0; i < steps; i++) for (let a = 0; a < 3; a++) {
          const t = a === 0 ? tx : a === 1 ? 0 : tz;
          this.v[a] += ((t - this.sway[a]!) * 90 - this.v[a]! * 9) * h;
          this.sway[a] = Math.max(-0.04, Math.min(0.04, this.sway[a]! + this.v[a]! * h));
        }
      }
      this.last[0] = wx; this.last[1] = wy; this.last[2] = wz;
    }
    D.hairX = -this.sway[2]! * 5; D.hairZ = this.sway[0]! * 5;
    // Blinks every few seconds, small saccades in between.
    const period = 3.2 + h1(this.seed) * 2.5, bt = (time + this.seed * 17) % period;
    D.blink = bt < 0.16 ? Math.sin((bt / 0.16) * Math.PI) : 0;
    const g = Math.floor((time + this.seed * 5) / 1.3);
    D.eyeYaw = (h1(g + this.seed * 31) - 0.5) * 0.3; D.eyePitch = (h1(g * 1.7 + this.seed * 13) - 0.5) * 0.12;
    D.jaw = talk ? Math.max(0, Math.sin(time * 11 + this.seed * 20) * Math.sin(time * 2.3 + this.seed * 7)) * 0.45 : 0;
  }
}
