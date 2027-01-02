import { FLAT, FLAT_RING, FOAM, SPARK, SPRAY, STREAK, type SpriteBatch } from './batch';

// x y z | vx vy vz | age life | s0 s1 | r g b | alpha cover | drag grav | shape stretch seed | floor
const N = 21;

/** Fixed pool of simulated particles, stored flat. */
export class Particles {
  readonly d: Float32Array;
  n = 0;
  private i = 0;

  constructor(readonly max: number) { this.d = new Float32Array(max * N); }

  /** Starts a particle and returns the pool for chaining setters. A full pool drops new particles. */
  add(shape: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number): this {
    if (this.n >= this.max) { this.i = -1; return this; }
    const d = this.d, i = (this.i = this.n++ * N);
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = vx; d[i + 4] = vy; d[i + 5] = vz;
    d[i + 6] = 0; d[i + 7] = life; d[i + 8] = s0; d[i + 9] = s1;
    d[i + 10] = d[i + 11] = d[i + 12] = d[i + 13] = 1; d[i + 14] = 0;
    d[i + 15] = 0; d[i + 16] = 0; d[i + 17] = shape; d[i + 18] = 0; d[i + 19] = (this.n * 0.618) % 1; d[i + 20] = -1e9;
    return this;
  }
  color(r: number, g: number, b: number, alpha = 1, cover = 0): this {
    const i = this.i; if (i < 0) return this;
    const d = this.d; d[i + 10] = r; d[i + 11] = g; d[i + 12] = b; d[i + 13] = alpha; d[i + 14] = cover; return this;
  }
  phys(drag: number, grav: number, stretch = 0, floor = -1e9): this {
    const i = this.i; if (i < 0) return this;
    const d = this.d; d[i + 15] = drag; d[i + 16] = grav; d[i + 18] = stretch; d[i + 20] = floor; return this;
  }
  clear() { this.n = 0; }

  /** `cv` is the velocity of the followed kart: streaks stretch along motion relative to it. */
  step(dt: number, out: SpriteBatch, cvx: number, cvy: number, cvz: number) {
    const d = this.d;
    let k = 0;
    while (k < this.n) {
      const i = k * N;
      const age = (d[i + 6] += dt), life = d[i + 7];
      if (age >= life) { this.n--; if (k < this.n) d.copyWithin(i, this.n * N, this.n * N + N); continue; }
      k++;
      const drag = d[i + 15];
      if (drag > 0) {
        const f = Math.max(0, 1 - drag * dt);
        d[i + 3] *= f; d[i + 4] *= f; d[i + 5] *= f;
      }
      d[i + 4] -= d[i + 16] * dt;
      d[i] += d[i + 3] * dt; d[i + 1] += d[i + 4] * dt; d[i + 2] += d[i + 5] * dt;
      if (d[i + 1] < d[i + 20]) { d[i + 1] = d[i + 20]; d[i + 4] *= -0.35; }
      const t = age / life, s = d[i + 8] + (d[i + 9] - d[i + 8]) * t, shape = d[i + 17];
      const cover = d[i + 14];
      const fade = cover > 0.7 ? Math.min(1, t * 6) * (1 - t) : 1 - t * t;
      const a = d[i + 13] * fade;
      let ax = 0, ay = 0, az = 0;
      if (shape === FLAT || shape === FLAT_RING || shape === FOAM) az = s;
      else if (shape === SPARK || shape === STREAK || (shape === SPRAY && d[i + 18] > 0)) {
        const st = d[i + 18];
        ax = (d[i + 3] - cvx) * st; ay = (d[i + 4] - cvy) * st; az = (d[i + 5] - cvz) * st;
      }
      out.push(d[i], d[i + 1], d[i + 2], ax, ay, az, s, d[i + 10], d[i + 11], d[i + 12], cover, shape, a, d[i + 19]);
    }
  }
}
