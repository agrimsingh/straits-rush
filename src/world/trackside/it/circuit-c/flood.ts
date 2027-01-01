// Light on the rebuilt edges, gathered from the floodlight heads found standing over each stretch.
import { norm, sub, type V } from './mesh';
import type { Course, Lamp } from './survey';

interface Src { x: number; y: number; z: number; dx: number; dy: number; dz: number; k: number; r2: number; co: number; ci: number; s: number }
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One probe every 2 m on each edge and down the middle. */
interface Probe { e: number; dx: number; dy: number; dz: number; share: number }

export class Flood {
  private src: Src[] = [];
  private probes: Probe[][] = [[], [], []];
  private n: number;
  constructor(private C: Course, lamps: Lamp[], private gain: number) {
    for (const l of lamps) {
      const h = C.loc(l.p[0], l.p[1], l.p[2], 20);
      const d = h ? h.d : 0, s = l.s;
      // Heads without a recorded aim throw across the road.
      const to = C.p(s, -d * 0.35);
      const dir = l.dir ?? norm(sub(to, l.p)), r = l.range ?? 34;
      this.src.push({ x: l.p[0], y: l.p[1], z: l.p[2], dx: dir[0], dy: dir[1], dz: dir[2], k: l.k, r2: r * r, co: l.cone ?? Math.cos(1.25), ci: l.inner ?? Math.cos(0.6), s });
    }
    this.src.sort((a, b) => a.s - b.s);
    this.n = Math.ceil((C.s1 - C.s0) / 2) + 1;
    for (let i = 0; i < this.n; i++) {
      const s = C.s0 + i * 2;
      for (let k = 0; k < 3; k++) {
        const side = k === 0 ? 1 : k === 1 ? -1 : 0;
        const p = side ? C.out(s, side, -0.1, 0.8) : C.p(s, 0, 0.4);
        this.probes[k]!.push(this.gather(s, p, side ? C.dir(s, -side) : null));
      }
    }
    // Level the result the way a lighting rig is trimmed, keeping some of the rhythm between banks.
    const mean = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) mean[i] = (this.probes[0]![i]!.e + this.probes[1]![i]!.e) / 2;
    const wide = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { let a = 0, c = 0; for (let j = Math.max(0, i - 20); j <= Math.min(this.n - 1, i + 20); j++) { a += mean[j]!; c++; } wide[i] = a / c; }
    let all = 0, cnt = 0;
    for (const m of mean) if (m > 0) { all += m; cnt++; }
    all = cnt ? all / cnt : 1;
    for (let i = 0; i < this.n; i++) {
      const ref = Math.max(wide[i]!, all * 0.25, 1e-6);
      for (let k = 0; k < 3; k++) {
        const q = this.probes[k]![i]!;
        q.share = wide[i]! > all * 0.1 ? 1 : 0;
        q.e = q.share ? Math.min(1.35, Math.max(0.72, Math.pow(q.e / ref, 0.45))) : 1;
      }
    }
    for (const P of this.probes) {
      const e = P.map((q) => q.e);
      P.forEach((q, i) => { q.e = (e[Math.max(0, i - 1)]! + 2 * e[i]! + e[Math.min(this.n - 1, i + 1)]!) / 4; });
    }
  }

  private gather(s: number, p: V, inward: V | null): Probe {
    let e = 0, dx = 0, dy = 0, dz = 0;
    for (const l of this.src) {
      if (l.s < s - 45) continue;
      if (l.s > s + 45) break;
      const x = l.x - p[0], y = l.y - p[1], z = l.z - p[2], d2 = x * x + y * y + z * z;
      if (d2 > l.r2 || y < 0.5) continue;
      const d = Math.sqrt(d2), ux = x / d, uy = y / d, uz = z / d;
      const beam = 0.08 + 0.92 * ss(l.co, l.ci, -(ux * l.dx + uy * l.dy + uz * l.dz));
      const w = 1 - (d2 / l.r2) ** 2, thr = Math.min(3, (d2 / 196) ** 0.75);
      let k = (l.k * beam * w * w * thr) / (d2 + 1);
      if (inward) k *= 0.15 + 0.85 * Math.max(0, ux * inward[0] + uz * inward[2]);
      else k *= uy;
      e += k; dx += ux * k; dy += uy * k; dz += uz * k;
    }
    if (e <= 0) return { e: 0, dx: inward?.[0] ?? 0, dy: 1, dz: inward?.[2] ?? 0, share: 0 };
    const l = Math.hypot(dx, dy, dz) || 1;
    return { e, dx: dx / l, dy: dy / l, dz: dz / l, share: 1 };
  }

  /** Light function for geometry built around s on one side (0 for the middle of the road). */
  at(s: number, side: number, k = 1) {
    const i = Math.max(0, Math.min(this.n - 1, Math.round((s - this.C.s0) / 2)));
    const q = this.probes[side > 0 ? 0 : side < 0 ? 1 : 2]![i]!;
    const o = side ? this.C.out(s, side, 0) : this.C.p(s, 0), d = this.C.dir(s, side || 1);
    // A rig of many heads: lean the dominant direction toward the road so faces turned along it still read.
    const L = side ? norm([q.dx - d[0] * 0.6, q.dy * 0.8 + 0.25, q.dz - d[2] * 0.6]) : norm([q.dx, q.dy + 0.5, q.dz]);
    const g = this.gain * k * q.e, y0 = o[1] + this.C.rise(s);
    return (p: V, n: V) => {
      const h = p[1] - y0, nl = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
      const up = Math.max(0, n[1]);
      // Direct light, light bounced off the lit road, and a little from the sky.
      const inward = side ? -(n[0] * d[0] + n[2] * d[2]) : 0.5;
      const bounce = 0.34 + 0.22 * Math.max(0, inward) - 0.12 * Math.max(0, -inward);
      let f = bounce + 0.62 * nl + 0.3 * up + (n[1] < 0 ? -0.12 * n[1] : 0);
      f *= 0.78 + 0.26 * Math.min(1, Math.max(0, h / 1.1));
      if (h > 2.6) f *= 1 - 0.2 * Math.min(1, (h - 2.6) / 2.5);
      if (side) { const e = (p[0] - o[0]) * d[0] + (p[2] - o[2]) * d[2]; if (e > 0.9) f *= Math.max(0.35, 1 - (e - 0.9) * 0.25); }
      return f * g;
    };
  }
}
