// Light reaching the streetscape from the circuit's floodlights and the avenue's own lamps.
import type { Fixture, Rig } from '../../../lookdev/trials/fixtures2/light';
import type { LightAt } from './pack';

type V = [number, number, number];
interface Src { p: V; c: V; k: number; r: number }

export class Spill {
  private cells = new Map<number, Src[]>();
  private E: V = [0, 0, 0];
  private D: V = [0, 0, 0];

  constructor(private rig: Rig | null, floods: readonly Fixture[], private fill: number) {
    for (const l of floods) {
      if (l.flood) {
        // Scatter around each bank, and bounce off the road it lights.
        this.add({ p: l.p, c: l.c, k: l.k * 0.1, r: 40 });
        if (l.dir) this.add({ p: [l.p[0] + l.dir[0] * 12, l.p[1] + l.dir[1] * 12 + 1.5, l.p[2] + l.dir[2] * 12], c: l.c, k: l.k * 0.07, r: 30 });
      } else if (l.k > 40) this.add({ p: l.p, c: l.c, k: l.k * 0.3, r: l.range });
    }
  }

  add(s: Src) {
    for (let i = Math.floor((s.p[0] - s.r) / 10); i <= Math.floor((s.p[0] + s.r) / 10); i++) for (let j = Math.floor((s.p[2] - s.r) / 10); j <= Math.floor((s.p[2] + s.r) / 10); j++) {
      const k = i * 4096 + j; let c = this.cells.get(k); if (!c) this.cells.set(k, (c = [])); c.push(s);
    }
  }

  readonly at: LightAt = (x, y, z, nx, ny, nz, leafy, out, dir) => {
    const E = this.E, D = this.D, wrap = leafy ? 0.6 : 0.15;
    E[0] = E[1] = E[2] = 0; D[0] = D[1] = D[2] = 0;
    this.rig?.eval(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, nx, ny, nz, E, D, wrap);
    for (const s of this.cells.get(Math.floor(x / 10) * 4096 + Math.floor(z / 10)) ?? []) {
      const dx = s.p[0] - x, dy = s.p[1] - y, dz = s.p[2] - z, d2 = dx * dx + dy * dy + dz * dz, q = d2 / (s.r * s.r);
      if (q >= 1) continue;
      const d = Math.sqrt(d2) + 1e-3, nd = Math.max(0, ((dx * nx + dy * ny + dz * nz) / d + 0.35 + wrap * 0.5) / (1.35 + wrap * 0.5));
      const e = ((s.k * (1 - q) * (1 - q)) / (d2 + 6)) * nd;
      E[0] += s.c[0] * e; E[1] += s.c[1] * e; E[2] += s.c[2] * e;
      D[0] += (dx / d) * e; D[1] += (dy / d) * e; D[2] += (dz / d) * e;
    }
    // Overhead fill from the avenue's lamps, in soft pools.
    const pool = 0.65 + 0.4 * Math.sin(x * 0.13 + z * 0.2);
    const f = this.fill * pool * (0.4 + 0.6 * Math.max(0, ny * 0.8 + 0.2 - nx * 0.25));
    E[0] += f; E[1] += f * 0.97; E[2] += f * 0.92;
    D[0] -= 0.3 * f; D[1] += f; D[2] += 0.15 * f;
    // Soft shoulder keeps pale surfaces beside a floodlight in range.
    const knee = leafy ? 2.4 : 1.6, m = Math.max(E[0], E[1], E[2]), k = m > knee ? (knee + (m - knee) / (1 + (m - knee) / 1.4)) / m : 1;
    out[0] = E[0] * k; out[1] = E[1] * k; out[2] = E[2] * k;
    const l = Math.hypot(D[0], D[1], D[2]) || 1;
    dir[0] = D[0] / l; dir[1] = D[1] / l; dir[2] = D[2] / l;
  };
}
