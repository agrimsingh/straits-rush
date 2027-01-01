import { DataUtils } from 'three';
import { photoLayer, type V3 } from '../core/api';
import { AT, F, field } from './field.dusk';

/** Columns of the stored ground light: 128 across the road, then 48 for each side. */
const COLS = 224;

/** Write the traced light of the stretch into the dusk stage. */
export default photoLayer({
  layer: 'light', name: 'china-light',
  async build(c) {
    const d = field.data;
    if (!d) return { dispose() {} };
    const raw = new Uint16Array(await c.bytes('light.bin'));
    const L = Float32Array.from(raw, (h) => DataUtils.fromHalfFloat(h));
    const put = (i: number, a: number, b = 0, e = 0, f = 0) => { const o = i * 4; d[o] = a; d[o + 1] = b; d[o + 2] = e; d[o + 3] = f; };
    const s0 = c.stretch.s0, step = F.LEN / F.GH;
    // Resample road and side ground onto an even grid across the corridor.
    for (let r = 0; r < F.GH; r++) {
      const hw = c.edge(s0 + (r + 0.5) * step, 1);
      for (let i = 0; i < F.GW; i++) {
        const x = ((i + 0.5) / F.GW * 2 - 1) * F.REACH, a = Math.abs(x);
        const col = a <= hw ? ((x / hw) * 0.5 + 0.5) * 128 - 0.5 : (x > 0 ? 128 : 176) + Math.min(47, Math.max(0, ((a - hw - 0.7) / 11.3) * 48 - 0.5));
        const lo = a <= hw ? 0 : x > 0 ? 128 : 176, hi = lo + (a <= hw ? 126 : 46), c0 = Math.min(hi, Math.max(lo, Math.floor(col))), u = Math.min(1, Math.max(0, col - c0));
        const o = (r * COLS + c0) * 3, v = (j: number) => L[o + j]! * (1 - u) + L[o + 3 + j]! * u;
        put(AT.GROUND + r * F.GW + i, v(0), v(1), v(2));
      }
    }
    for (let i = 0, o = F.GH * COLS * 3; i < F.ND * F.NS * 36; i++, o += 3) put(AT.PROBE + i, L[o]!, L[o + 1]!, L[o + 2]!);

    const pts: V3[] = [];
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (let i = 0; i < F.ROUTE; i++) {
      const p = c.point(s0 + i, 0, 0), l = c.point(s0 + i, 1, 0);
      let ax = l[0] - p[0], az = l[2] - p[2]; const e = Math.hypot(ax, az) || 1; ax /= e; az /= e;
      put(AT.ROUTE + i * 2, p[0], p[1], p[2]);
      put(AT.ROUTE + i * 2 + 1, ax, az, -az, ax);
      pts.push(p); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
    }
    const pad = F.REACH + 8;
    x0 -= pad; z0 -= pad;
    const cell = Math.max(x1 + pad - x0, z1 + pad - z0) / F.N, lim = (F.REACH + cell) ** 2;
    for (let j = 0; j < F.N; j++) for (let i = 0; i < F.N; i++) {
      const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
      let best = -1, bd = lim;
      for (let k = 0; k < F.ROUTE; k++) { const p = pts[k]!, e = (p[0] - x) ** 2 + (p[2] - z) ** 2; if (e < bd) { bd = e; best = k; } }
      put(AT.IDX + j * F.N + i, best);
    }
    put(0, x0, z0, 1 / cell);
    field.upload();
    field.show(1);
    return { setEnabled: (on) => field.show(on ? 1 : 0), dispose: () => field.show(0) };
  },
});
