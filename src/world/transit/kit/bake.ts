/** Per-vertex light bake from authored fixtures and box occluders. */
import type { Build } from './build';
import { LIGHT_MAX, setLight, type MeshArrays, type V3 } from './mesh';
import { WearMap } from './wear';

/** Shared shaping of interior light, applied on top of each station's own settings. */
export const BAKE_LOOK = {
  /** Scale on ambient fill and on direct light from fixtures. */
  ambient: 0.6, direct: 1.0,
  /** Light returned from the floor onto walls and ceilings. */
  bounce: 0.16,
  /** Scale on the fill that ceilings receive. */
  ceiling: 0.85,
  /** Spread of output and colour temperature between fittings. */
  jitter: 0.1, warmth: 0.035,
  /** Target red/blue and green/(red+blue) ratios of the reflected light, and how far each station is pulled toward them. */
  balance: 1.18, green: 0.488, adapt: 0.6,
  /** Target mean reflected radiance (albedo x irradiance) and how far each station is pulled toward it. */
  key: 0.24, meter: 0.65,
  /** Overall exposure of baked interior light. */
  exposure: 1,
  /** How much direct light occluders block. */
  shadow: 0.55,
};
/** Whether the segment from p along d crosses the box, ignoring boxes that contain either end. */
function crosses(o: Occ, x: number, y: number, z: number, dx: number, dy: number, dz: number) {
  let t0 = 0, t1 = 1;
  for (let a = 0; a < 3; a++) {
    const p = a === 0 ? x : a === 1 ? y : z, d = a === 0 ? dx : a === 1 ? dy : dz;
    const lo = (a === 0 ? o.x0 : a === 1 ? o.y0 : o.z0) + 0.05, hi = (a === 0 ? o.x1 : a === 1 ? o.y1 : o.z1) - 0.05;
    if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) return false; continue; }
    let u = (lo - p) / d, v = (hi - p) / d;
    if (u > v) { const t = u; u = v; v = t; }
    if (u > t0) t0 = u; if (v < t1) t1 = v;
    if (t0 > t1) return false;
  }
  return t0 > 0 && t1 < 1;
}
const blank = (n: number): MeshArrays => ({ pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), uv: new Float32Array(n * 2), col: new Uint8Array(n * 4).fill(255), surf: new Uint8Array(n * 4), light: new Uint8Array(n * 4), idx: new Uint32Array(0) });
const hash = (x: number, y: number, z: number) => { const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return v - Math.floor(v); };

export interface Fixture { a: V3; b: V3; power: number; color: V3; range: number; /** downward focus 0..1 */ focus: number }
export interface Occ { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
/** A lit volume; fixtures and ambient apply only within their zone. */
export interface Zone extends Occ { amb: V3; ceil: number; /** share fixtures with another zone */ share?: number; corners?: boolean }

export class Baker {
  zones: Zone[] = [];
  fixtures: (Fixture & { zone: number })[] = [];
  occ: Occ[] = [];
  defaultAmb: V3 = [0.3, 0.3, 0.3];
  enclosure: (x: number, y: number, z: number) => number = () => 1;

  zone(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, amb: V3, ceil = y1) { this.zones.push({ x0, y0, z0, x1, y1, z1, amb, ceil }); return this.zones.length - 1; }
  light(zone: number, a: V3, b: V3 | null, power: number, color: V3 = [1, 0.96, 0.9], range = 9, focus = 0.7) { this.fixtures.push({ a, b: b ?? a, power, color, range, focus, zone }); }
  block(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { this.occ.push({ x0, y0, z0, x1, y1, z1 }); }

  private prepared?: ReturnType<Baker['makeBuckets']>;
  gain = 1;
  /** 0 keeps the soft default look; 1 deepens contact shading and tightens pools of light. */
  contrast = 0;
  /** Per-station trim of the shared look. */
  look: Partial<typeof BAKE_LOOK> = {};
  /** The layout this baker lights; enables floor fields for wear and contact shading. */
  source?: Build;
  /** Texels per side of the floor fields; 0 skips them. */
  fieldSize = 0;
  private wear?: WearMap | null;
  private metered = false;

  /** Sets exposure and white balance for the whole station from a sparse sample, as a camera would. */
  private meter(alb: V3) {
    const { K, on, wb } = this.prepare();
    if (!on || !this.source) return;
    const bufs = [...this.source.chunks.values()].map((c) => c.o), total = bufs.reduce((t, b) => t + b.count, 0);
    const step = Math.max(1, Math.floor(total / 1500)), n = Math.ceil(total / step) + bufs.length;
    const m = blank(n); let k = 0;
    for (const b of bufs) for (let i = 0; i < b.count; i += step, k++) for (let c = 0; c < 3; c++) { m.pos[k * 3 + c] = b.pos.data[i * 3 + c]; m.nrm[k * 3 + c] = b.nrm.data[i * 3 + c]; }
    this.metering = true;
    const g = this.bake(m, 1e9); while (!g.next().done);
    this.metering = false;
    const L = [0, 0, 0];
    for (let i = 0; i < k; i++) for (let c = 0; c < 3; c++) L[c] += ((m.light[i * 4 + c] / 255) * LIGHT_MAX) / k;
    const R = L.map((v, c) => v * alb[c]);
    if (R.some((v) => v <= 1e-4)) return;
    const lum = (v: number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    const t = Math.sqrt(Math.pow(K.balance / (R[0] / R[2]), K.adapt));
    const w = [t, 1, 1 / t];
    w[1] = Math.pow((K.green * (R[0] * w[0] + R[2] * w[2])) / R[1], K.adapt);
    const gain = Math.min(1.5, Math.max(0.25, Math.pow(K.key / lum(R), K.meter))) * K.exposure * (lum(R) / lum(R.map((v, c) => v * w[c])));
    for (let c = 0; c < 3; c++) wb[c] = w[c] * gain;
    this.reading = { light: L as V3, albedo: alb, gain: [...wb] as V3 };
  }
  private metering = false;
  /** What the meter saw and the correction it chose. */
  reading?: { light: V3; albedo: V3; gain: V3 };
  private prepare() { return (this.prepared ??= this.makeBuckets()); }
  private makeBuckets() {
    const per: Fixture[][] = this.zones.map(() => []);
    const K = { ...BAKE_LOOK, ...this.look }, on = this.fixtures.length > 0;
    const wb: V3 = [1, 1, 1];
    for (const f of this.fixtures) if (f.zone >= 0) {
      const [x, y, z] = f.a, j = 1 + (hash(x, y, z) - 0.5) * 2 * K.jitter, t = (hash(z, x, y + 1.7) - 0.5) * 2 * K.warmth;
      per[this.zones[f.zone].share ?? f.zone].push({ ...f, power: f.power * j, color: [f.color[0] * (1 + t), f.color[1], f.color[2] * (1 - t)] });
    }
    const cells = new Map<number, Occ[]>();
    const key = (i: number, j: number) => (i + 512) * 1024 + j + 512;
    for (const o of this.occ) for (let i = Math.floor((o.x0 - 2) / 8); i <= Math.floor((o.x1 + 2) / 8); i++) for (let j = Math.floor((o.z0 - 2) / 8); j <= Math.floor((o.z1 + 2) / 8); j++) {
      const k = key(i, j); let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(o);
    }
    // Shadow casters near each fixture.
    const casters = new Map<Fixture, Occ[]>();
    if (on && K.shadow > 0) for (const list of per) for (const f of list) {
      const R = Math.min(f.range, 7), set = new Set<Occ>();
      const fx0 = Math.min(f.a[0], f.b[0]), fx1 = Math.max(f.a[0], f.b[0]), fz0 = Math.min(f.a[2], f.b[2]), fz1 = Math.max(f.a[2], f.b[2]);
      for (let i = Math.floor((fx0 - R) / 8); i <= Math.floor((fx1 + R) / 8); i++) for (let j = Math.floor((fz0 - R) / 8); j <= Math.floor((fz1 + R) / 8); j++)
        for (const o of cells.get(key(i, j)) ?? []) {
          if (o.y1 - o.y0 < 0.8 || Math.max(o.x1 - o.x0, o.z1 - o.z0) < 0.5 || o.y0 > f.a[1] || o.y1 < f.a[1] - 6) continue;
          if (o.x1 < fx0 - R || o.x0 > fx1 + R || o.z1 < fz0 - R || o.z0 > fz1 + R) continue;
          set.add(o);
        }
      if (set.size) casters.set(f, [...set]);
    }
    // bucket fixtures too
    const fb = per.map((list) => {
      const m = new Map<number, Fixture[]>();
      for (const f of list) for (let i = Math.floor((Math.min(f.a[0], f.b[0]) - f.range) / 8); i <= Math.floor((Math.max(f.a[0], f.b[0]) + f.range) / 8); i++)
        for (let j = Math.floor((Math.min(f.a[2], f.b[2]) - f.range) / 8); j <= Math.floor((Math.max(f.a[2], f.b[2]) + f.range) / 8); j++) {
          const k = key(i, j); let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(f);
        }
      return m;
    });
    return { cells, fb, key, K, on, wb, casters };
  }

  /** Generator so callers can slice the work. */
  *bake(m: MeshArrays, slice = 6000): Generator<void> {
    const { cells, fb, key, K, on, wb, casters } = this.prepare();
    if (this.wear === undefined) this.wear = this.source && this.fieldSize ? yield* WearMap.make(this.source, this.fieldSize) : null;
    if (this.wear) {
      if (!this.metered) { this.metered = true; this.meter(this.wear.field.albedo); }
      if (!this.metering) yield* this.wear.attach(m);
    }
    const n = m.pos.length / 3, Z = this.zones, C = on ? Math.max(this.contrast, 0.6) : this.contrast;
    const ambK = on ? K.ambient : 1, dirK = on ? K.direct : 1;
    const T = this.wear?.field.tint ?? [0.4, 0.4, 0.4], tl = Math.max(0.05, (T[0] + T[1] + T[2]) / 3);
    const tint = T.map((v) => 0.5 + 0.5 * (v / tl));
    const inside = (q: Zone, x: number, y: number, z: number) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1 && z >= q.z0 && z <= q.z1;
    for (let i = 0; i < n; i++) {
      if (i && i % slice === 0) yield;
      const nx = m.nrm[i * 3], ny = m.nrm[i * 3 + 1], nz = m.nrm[i * 3 + 2];
      const x = m.pos[i * 3] + nx * 0.06, y = m.pos[i * 3 + 1] + ny * 0.06, z = m.pos[i * 3 + 2] + nz * 0.06;
      let zi = -1;
      // later zones take precedence
      for (let k = Z.length - 1; k >= 0; k--) if (inside(Z[k], x, y, z)) { zi = k; break; }
      const k = key(Math.floor(x / 8), Math.floor(z / 8));
      let occ = 1;
      const near = cells.get(k);
      if (near) for (const o of near) {
        const dx = Math.max(o.x0 - x, 0, x - o.x1), dy = Math.max(o.y0 - y, 0, y - o.y1), dz = Math.max(o.z0 - z, 0, z - o.z1);
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 3.2) continue;
        const d = Math.sqrt(d2);
        if (d < 1e-4) { occ *= 0.55 - 0.2 * C; continue; }
        const fx = (x < o.x0 ? dx : -dx), fy = (y < o.y0 ? dy : -dy), fz = (z < o.z0 ? dz : -dz);
        const facing = (fx * nx + fy * ny + fz * nz) / d;
        if (facing < -0.05) continue;
        occ *= 1 - ((0.5 + 0.2 * C) * (0.45 + 0.55 * Math.max(0, facing))) * Math.exp(-d * (2.4 - 0.5 * C));
      }
      let ao = (m.col[i * 4 + 3] / 255) * Math.max(0.25, occ);
      let r: number, g: number, b: number;
      if (zi >= 0) {
        const q = Z[zi];
        const edge = Math.min(x - q.x0, q.x1 - x, z - q.z0, q.z1 - z), vert = Math.min(y - q.y0, q.y1 - y);
        // corners darken where two boundaries meet
        const corner = q.corners === false ? 1 : 1 - 0.3 * Math.exp(-Math.max(edge, vert) * 1.6);
        ao *= corner;
        const up = 0.82 + 0.18 * ny + (ny < -0.5 ? 0.28 + 0.5 * C : 0) * (on ? K.ceiling : 1);
        r = q.amb[0] * up * ambK; g = q.amb[1] * up * ambK; b = q.amb[2] * up * ambK;
        let br = 0, bg = 0, bb = 0;
        const sky = this.wear && ny > -0.5 ? 1 - (1 - this.wear.sky(x, y, z)) * K.shadow : 1;
        const list = fb[q.share ?? zi].get(k);
        if (list) for (const f of list) {
          let px = f.a[0], py = f.a[1], pz = f.a[2];
          const ex = f.b[0] - px, ey = f.b[1] - py, ez = f.b[2] - pz, l2 = ex * ex + ey * ey + ez * ez;
          if (l2 > 0) { const t = Math.max(0, Math.min(1, ((x - px) * ex + (y - py) * ey + (z - pz) * ez) / l2)); px += ex * t; py += ey * t; pz += ez * t; }
          const lx = px - x, ly = py - y, lz = pz - z, d2 = lx * lx + ly * ly + lz * lz;
          if (d2 > f.range * f.range) continue;
          const d = Math.sqrt(d2) || 1e-3;
          const lam = (lx * nx + ly * ny + lz * nz) / d;
          const w = 0.12 - 0.06 * C + (0.88 + 0.06 * C) * Math.max(0, lam * 0.85 + 0.15);
          const dn = Math.max(0, ly / d), down = 1 - f.focus + f.focus * (C ? dn + (dn * dn * dn * 1.6 - dn) * C : dn);
          const fall = (1 - d2 / (f.range * f.range));
          const src = f.power * this.gain;
          let e = (src * dirK * w * Math.max(down, 0.05) * fall * fall) / (1 + d2 * 0.35);
          if (on) {
            if (ly > 0.3) e *= sky;
            const cs = e > 0.03 && lam > -0.1 ? casters.get(f) : undefined;
            if (cs) for (const o of cs) if (crosses(o, x, y, z, lx, ly, lz)) { e *= 1 - K.shadow; break; }
          }
          r += e * f.color[0]; g += e * f.color[1]; b += e * f.color[2];
          if (on) {
            // Bounce off the lit floor beneath the fixture.
            const h2 = lx * lx + lz * lz, u = (src * fall) / (4 + h2 + d2 * 0.5);
            br += u * f.color[0]; bg += u * f.color[1]; bb += u * f.color[2];
          }
        }
        if (on) {
          const k = K.bounce * (0.5 - 0.5 * ny) * (0.6 + tl) * (ny < -0.5 ? K.ceiling * 1.3 : 1);
          r = (r + br * k * tint[0]) * wb[0]; g = (g + bg * k * tint[1]) * wb[1]; b = (b + bb * k * tint[2]) * wb[2];
        }
      } else { r = this.defaultAmb[0]; g = this.defaultAmb[1]; b = this.defaultAmb[2]; }
      // soft shoulder keeps pools of light from clipping
      const peak = Math.max(r, g, b);
      if (peak > 3.5) { const s = (3.5 + (peak - 3.5) * 0.3) / peak; r *= s; g *= s; b *= s; }
      setLight(m, i, r * ao, g * ao, b * ao, this.enclosure(x, y, z));
      m.col[i * 4 + 3] = Math.round(ao * 255);
    }
  }

  /** Average baked irradiance around a set of standing points. */
  sample(pts: V3[]): V3 | null {
    if (!pts.length || !this.fixtures.length) return null;
    const n = Math.min(pts.length, 24), m = blank(n);
    for (let i = 0; i < n; i++) {
      const p = pts[Math.floor((i * pts.length) / n)];
      m.pos.set([p[0], p[1] + 1.2, p[2]], i * 3);
      m.nrm.set(i % 2 ? [0.7, 0.7, 0] : [0, 0.7, -0.7], i * 3);
    }
    const g = this.bake(m, 1e9); while (!g.next().done);
    const o: V3 = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[c] += ((m.light[i * 4 + c] / 255) * LIGHT_MAX) / n;
    return o;
  }
}
