import type { LocalLightDesc } from '../../../../render/lighting/shared';
import { STRIDE, rgb, type Buf, type V } from '../../stretch/dress/geo';

/** A fitting whose light is baked into our surfaces and mirrored by a live light for everything else. */
export interface Fitting {
  p: V;
  /** Point the fitting serves. */
  to: V;
  /** Irradiance at `to`. */
  lux: number;
  hex: number;
  range: number;
  /** Cone half-angle in radians. */
  cone: number;
  /** Also register a live light. */
  live?: boolean;
  /** Throws a kart shadow on the road. */
  key?: boolean;
}

interface Src { p: V; d: V; c: V; k: number; r2: number; c0: number; c1: number }

const soft = (r2: number) => 0.0081 * r2;
const win = (d2: number, r2: number) => { const q = d2 / r2, w = Math.max(0, 1 - q * q); return w * w; };

/** Sum of the fittings' irradiance, in the renderer's units. */
export class Field {
  private src: Src[] = [];
  constructor(readonly list: Fitting[], readonly amb: V) {
    for (const f of list) {
      const d: V = [f.to[0] - f.p[0], f.to[1] - f.p[1], f.to[2] - f.p[2]], d2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, l = Math.sqrt(d2), r2 = f.range * f.range;
      const k = (f.lux * (d2 + soft(r2))) / (win(d2, r2) * Math.max(0.4, -d[1] / l));
      this.src.push({ p: f.p, d: [d[0] / l, d[1] / l, d[2] / l], c: rgb(f.hex), k, r2, c0: Math.cos(Math.min(1.55, f.cone * 1.15)), c1: Math.cos(f.cone * 0.3) });
    }
  }

  eval(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: V, wrap = 0.15) {
    let r = this.amb[0], g = this.amb[1], b = this.amb[2];
    for (const s of this.src) {
      const dx = s.p[0] - x, dy = s.p[1] - y, dz = s.p[2] - z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= s.r2) continue;
      const il = 1 / Math.sqrt(d2 + 1e-4);
      const cs = -(dx * s.d[0] + dy * s.d[1] + dz * s.d[2]) * il;
      let t = Math.min(1, Math.max(0, (cs - s.c0) / (s.c1 - s.c0)));
      t = 0.04 + 0.96 * t * t * (3 - 2 * t);
      const nl = Math.max(0, ((dx * nx + dy * ny + dz * nz) * il + wrap) / (1 + wrap));
      const e = (s.k * win(d2, s.r2) * t * nl) / (d2 + soft(s.r2));
      r += s.c[0] * e; g += s.c[1] * e; b += s.c[2] * e;
    }
    const m = Math.max(r, g, b), k = m > 2 ? (2 + (m - 2) / (1 + (m - 2) / 2)) / m : 1;
    out[0] = r * k; out[1] = g * k; out[2] = b * k;
  }

  bake(b: Buf) {
    const a = b.a, o: V = [0, 0, 0];
    for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
      const k = a[i + 19]; if (k <= 0) continue;
      // Bounce off the lit ground reaches undersides and back faces.
      this.eval(a[i], a[i + 1], a[i + 2], a[i + 3], a[i + 4], a[i + 5], o, 0.45);
      a[i + 16] += o[0] * k; a[i + 17] += o[1] * k; a[i + 18] += o[2] * k;
    }
  }

  lights(gain = 1): LocalLightDesc[] {
    const out: LocalLightDesc[] = [];
    this.list.forEach((f, i) => {
      if (!f.live) return;
      const s = this.src[i];
      out.push({ position: { x: f.p[0], y: f.p[1], z: f.p[2] }, color: f.hex, intensity: s.k * gain, range: f.range, preset: 'window', mode: 'night', direction: { x: s.d[0], y: s.d[1], z: s.d[2] }, cone: Math.min(1.4, f.cone), ownerBaked: true });
    });
    return out;
  }
}
