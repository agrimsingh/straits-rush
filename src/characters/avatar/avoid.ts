/** Steers the drawn body around nearby people. Node-safe. */
import { clamp, type Vec3 } from '../../core/math';
import { STRIDE_ROOM } from '../../world/crowds/people/focus';

export interface Bystander { pos: Vec3; heading: number; speed: number; pose?: string }
export type NearFn = (x: number, y: number, z: number, r: number, max: number) => readonly Bystander[];

/** Centre-to-centre distance that keeps two bodies apart. */
export const CLEAR = 0.7;
const HALF = 10, LANE = 0.1, N = HALF * 2 + 1, ROWS = 20, EVERY = 0.08, OPEN = 0.25;

interface Body { x: number; z: number; vx: number; vz: number; r: number }

export class Avoidance {
  /** Offset from the controller and its rate of change. */
  x = 0; z = 0; vx = 0; vz = 0;
  /** 1 when the way is clear, lower when no gap is open ahead. */
  throttle = 1;
  private jam = 0;
  /** 0..1 while someone is about to cross the path. */
  private crossing = 0;
  near: NearFn | null = null;
  /** True when pedestrians step aside as well. */
  shared = false;
  /** True where the body cannot step aside to. */
  blocked: ((x: number, y: number, z: number) => boolean) | null = null;
  private list: Body[] = [];
  private wait = 0;
  private tx = 0; private tz = 0;
  private dx = 0; private dz = -1;
  private cost = new Float32Array(N); private next = new Float32Array(N);
  private from = new Int8Array(N * ROWS);
  private shut = new Uint8Array(N);

  reset() { this.x = this.z = this.vx = this.vz = this.tx = this.tz = this.wait = this.jam = this.crossing = 0; this.throttle = 1; this.list.length = 0; }

  /** `lagX`, `lagZ`: how far the drawn body already sits from the controller for other reasons. */
  update(dt: number, p: Vec3, v: Vec3, lagX = 0, lagZ = 0, stopping = false) {
    if (dt <= 0) return;
    const sp = Math.hypot(v.x, v.z);
    if (!this.near) this.tx = this.tz = 0;
    else {
      const going = sp > 0.4 && !stopping;
      if (going) { this.dx = v.x / sp; this.dz = v.z / sp; }
      for (const b of this.list) { b.x += b.vx * dt; b.z += b.vz * dt; }
      if ((this.wait -= dt) <= 0) {
        this.wait = EVERY;
        this.list.length = 0;
        const ahead = going ? Math.min(sp, 9) * 0.9 : 0;
        this.jam = this.crossing = 0;
        for (const q of this.near(p.x + this.dx * ahead, p.y, p.z + this.dz * ahead, 3 + ahead, 32)) {
          if (Math.abs(q.pos.y - p.y) > 1.5) continue;
          const seated = !!q.pose && /sit|eat|kneel|ride/.test(q.pose), still = !!q.pose && /lean|work|pray|hold/.test(q.pose);
          // Most people give way themselves, so the player only leans off the line a little.
          this.list.push({ x: q.pos.x, z: q.pos.z, vx: -Math.sin(q.heading) * q.speed, vz: -Math.cos(q.heading) * q.speed, r: seated ? 0.5 : still || !this.shared ? CLEAR : CLEAR * 0.6 + (q.speed > 0.5 ? STRIDE_ROOM : 0) });
        }
        const x = p.x + lagX, z = p.z + lagZ;
        if (!this.list.length) this.tx = this.tz = 0;
        else if (going) this.weave(x, p.y, z, sp);
        else this.stand(x, p.y, z);
        if (this.blocked && (this.x || this.z || this.tx || this.tz)) this.keepIn(p.x, p.y, p.z, lagX, lagZ);
      }
    }
    const goal = 1 - (this.near ? Math.max(0.6 * this.jam, 0.3 * this.crossing) : 0);
    this.throttle += (goal - this.throttle) * (1 - Math.exp(-(goal < this.throttle ? 8 : 2) * dt));
    // Critically damped spring with limited acceleration. Drifting back to the line is lazier than stepping out.
    const ease = !this.jam && Math.hypot(this.tx, this.tz) < Math.hypot(this.x, this.z) ? 0.7 : 1;
    const w = (2.5 + Math.min(sp, 8) * 0.4) * ease, top = this.rate(sp) * ease, lim = 3 + 0.8 * Math.min(sp, 9);
    const n = Math.ceil(dt / 0.017), h = dt / n;
    for (let i = 0; i < n; i++) {
      let ax = (this.tx - this.x) * w * w - 2 * w * this.vx, az = (this.tz - this.z) * w * w - 2 * w * this.vz;
      const al = Math.hypot(ax, az);
      if (al > lim) { ax *= lim / al; az *= lim / al; }
      this.vx += ax * h; this.vz += az * h;
      const s = Math.hypot(this.vx, this.vz);
      if (s > top) { this.vx *= top / s; this.vz *= top / s; }
      this.x += this.vx * h; this.z += this.vz * h;
    }
    if (Math.abs(this.x) + Math.abs(this.z) + Math.abs(this.tx) + Math.abs(this.tz) < 0.004) this.x = this.z = this.vx = this.vz = 0;
  }

  /** Lateral speed that keeps the path a gentle curve. */
  private rate(sp: number) { return sp < 0.4 ? 0.8 : Math.min(1.2, 0.4 + sp * 0.16); }

  /** Fraction of the way from the controller to an offset that is clear of walls. */
  private reach(x: number, y: number, z: number, ox: number, oz: number) {
    const n = Math.ceil(Math.hypot(ox, oz) / 0.3);
    for (let k = 1; k <= n; k++) if (this.blocked!(x + (ox * k) / n, y, z + (oz * k) / n)) return (k - 1) / n;
    return 1;
  }

  /** Never let the sidestep carry the body through a rail. */
  private keepIn(x: number, y: number, z: number, lagX: number, lagZ: number) {
    if (this.reach(x, y, z, lagX, lagZ) < 1) return;
    const k = this.reach(x + lagX, y, z + lagZ, this.tx, this.tz);
    if (k < 1) { this.tx *= k; this.tz *= k; }
    const c = this.reach(x + lagX, y, z + lagZ, this.x, this.z);
    if (c < 1) { const s = Math.max(c, 0.6); this.x *= s; this.z *= s; this.vx *= c; this.vz *= c; this.tx = this.x * c; this.tz = this.z * c; }
  }

  /** Cheapest path through lateral lanes over the next two seconds or so. */
  private weave(x: number, y: number, z: number, sp: number) {
    const fx = this.dx, fz = this.dz, lx = fz, lz = -fx;
    const rate = this.rate(sp) * 0.85;
    const T = clamp(LANE / rate, 0.1, 0.16), hop = Math.max(1, Math.round((rate * T) / LANE));
    const cur = (this.x * lx + this.z * lz) / LANE + HALF, prev = (this.tx * lx + this.tz * lz) / LANE + HALF;
    this.shut.fill(0);
    if (this.blocked) {
      // Look for walls beside the body and further along, where a slanting rail may cut in.
      const far = Math.max(0.5, sp * 0.5);
      for (const f of this.blocked(x + fx * far, y, z + fz * far) ? [0.3] : [0.3, far]) for (const s of [1, -1]) for (let k = 2; k <= HALF; k += 2) {
        const o = s * k * LANE;
        if (this.blocked(x + lx * o + fx * f, y, z + lz * o + fz * f)) { for (let j = k - 1; j <= HALF; j++) this.shut[HALF + s * j] = 1; break; }
      }
    }
    for (let i = 0; i < N; i++) this.cost[i] = Math.abs(i - cur) * 3;
    const P = this.list.map((b) => {
      const rx = b.x - x, rz = b.z - z;
      return { a: rx * fx + rz * fz, l: rx * lx + rz * lz, va: b.vx * fx + b.vz * fz - sp, vl: b.vx * lx + b.vz * lz, r: b.r + OPEN };
    }).filter((b) => b.a > -1.5 && Math.abs(b.l) < 4.5);
    const span = sp * T * 0.5 + sp * 0.1;
    const hit = (i: number, t: number) => {
      const o = (i - HALF) * LANE; let c = 0;
      for (const b of P) {
        const da = Math.max(0, Math.abs(b.a + b.va * t) - span);
        if (da > b.r) continue;
        const d = Math.hypot(da, b.l + b.vl * t - o);
        // Narrow gaps cost steeply, so the path prefers a wider way round.
        if (d < b.r) { const e = b.r - d, deep = Math.max(0, e - OPEN); c += e * 8 + deep * deep * 200; }
      }
      return c;
    };
    const stick = P.some((b) => b.a > -b.r && Math.abs(b.l) < 2.4) ? 0.03 : 0;
    for (let r = 0; r < ROWS; r++) {
      const t = (r + 1) * T, fade = 1 - (0.5 * r) / ROWS;
      for (let i = 0; i < N; i++) {
        let best = 1e9, src = i;
        for (let j = Math.max(0, i - hop); j <= Math.min(N - 1, i + hop); j++) {
          const c = this.cost[j]! + Math.abs(i - j) * (0.04 + 0.012 * r);
          if (c < best) { best = c; src = j; }
        }
        const o = (i - HALF) * LANE;
        const c = Math.abs(o) * 0.1 + this.shut[i]! * 20 + (r < 6 ? Math.abs(i - prev) * stick : 0) + hit(i, t) * fade;
        this.next[i] = best + c; this.from[r * N + i] = src;
      }
      this.cost.set(this.next);
    }
    let i = 0;
    for (let j = 1; j < N; j++) if (this.cost[j]! < this.cost[i]!) i = j;
    // Aim at the lane the path holds while passing the nearest person in the way.
    let when = 0.8, soon = 1e9;
    const here = (cur - HALF) * LANE;
    for (const b of P) {
      if (b.a < -b.r) continue;
      const t = Math.max(0, b.a / Math.max(0.5, -b.va));
      if (Math.abs(b.l + b.vl * t - here) > 1.5) continue;
      if (t < soon && t < 1.8) { soon = t; when = Math.max(0.2, t); }
    }
    const look = clamp(Math.round(when / T) - 1, 1, ROWS - 1);
    let jam = 0, lane = i;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (r === look) lane = i;
      if ((r + 1) * T < 1.2) jam = Math.max(jam, hit(i, (r + 1) * T));
      i = this.from[r * N + i]!;
    }
    // Ease off briefly when someone is about to cross the path.
    for (const b of P) {
      if (Math.abs(b.vl) < 0.6 || b.a < 0) continue;
      const t = b.a / Math.max(0.5, -b.va), miss = Math.abs(b.l + b.vl * t - here);
      if (t < 1.6 && miss < 1.3) this.crossing = Math.max(this.crossing, clamp((1.3 - miss) / 0.6, 0, 1) * clamp((1.6 - t) / 0.5, 0, 1));
    }
    // No clear gap on the best path: ease off.
    this.jam = clamp((jam - 3) / 8, 0, 1);
    const o = (lane - HALF) * LANE;
    this.tx = lx * o; this.tz = lz * o;
  }

  private stand(x: number, y: number, z: number) {
    const cost = (ox: number, oz: number) => {
      let c = Math.hypot(ox, oz) * 0.5 + Math.hypot(ox - this.tx, oz - this.tz) * 0.5;
      for (const b of this.list) for (const t of [0, 0.4, 0.8]) {
        const d = Math.hypot(b.x + b.vx * t - x - ox, b.z + b.vz * t - z - oz);
        if (d < b.r + OPEN) c += (b.r + OPEN - d) * 6;
      }
      return c;
    };
    let best = cost(0, 0), bx = 0, bz = 0;
    if (best > Math.hypot(this.tx, this.tz) * 0.5 + 1e-6) for (let i = 1; i <= 5; i++) for (let a = 0; a < 12; a++) {
      const o = i * 0.16, t = (a / 12) * Math.PI * 2, ox = Math.cos(t) * o, oz = Math.sin(t) * o, c = cost(ox, oz);
      if (c < best && !this.blocked?.(x + ox, y, z + oz)) { best = c; bx = ox; bz = oz; }
    }
    this.tx = bx; this.tz = bz;
  }
}
