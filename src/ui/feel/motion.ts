/** Small deterministic motion helpers, stepped on game time. */
export class Spring {
  x = 0; v = 0; target = 0;
  constructor(x = 0) { this.x = this.target = x; }
  kick(v: number) { this.v += v; }
  snap(x = this.target) { this.x = this.target = x; this.v = 0; }
  step(dt: number, hz: number, damp: number) {
    if (dt <= 0) return this.x;
    const w = hz * Math.PI * 2, n = Math.min(12, Math.ceil(dt / (1 / 120))), h = Math.min(dt, 0.1) / n;
    for (let i = 0; i < n; i++) { this.v += ((this.target - this.x) * w * w - 2 * damp * w * this.v) * h; this.x += this.v * h; }
    if (Math.abs(this.x - this.target) < 1e-3 && Math.abs(this.v) < 1e-2) { this.x = this.target; this.v = 0; }
    return this.x;
  }
}

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const outCubic = (k: number) => 1 - (1 - k) ** 3;
export const outBack = (k: number, s: number) => { const m = k - 1; return 1 + (s + 1) * m * m * m + s * m * m; };
/** Repeatable noise in -1..1. */
export const noise = (t: number, seed: number) => Math.sin(t * 61 + seed * 1.7) * 0.6 + Math.sin(t * 97.3 + seed * 4.1) * 0.4;
/** Damped wobble from 1 toward 0 over k in 0..1. */
export const wobble = (k: number, turns = 1.5) => (k >= 1 ? 0 : Math.cos(k * turns * Math.PI * 2) * (1 - k) ** 2);

/** Whether the countdown sweep still has the screen to itself. */
export const sweepHolds = (shot: string | undefined, progress: number | undefined, revealAt: number) => shot === 'intro' && (progress ?? 0) < revealAt;
