import { FD } from '../../../landmarks/flower-dome-cloud-forest/shape';
import { offsetRing } from '../../../landmarks/_kit/meta';
import { DOOR, doorO, doorT, F0, LIFT, OX, OZ, TOP, VOLUME } from './frame';
import { caliLift, beforeCafe, leafyAt, CENTRE, deckLift, isArrival, CENTRE_R, PATHS, PLAZAS, POND, TERRACES, Zone, ZONES } from './layout';
import { clamp, fbm2, mix, noise2, ringSD, smin, sstep, type P2 } from './util';

export const G = { x0: -142, z0: -92, s: 0.5, nx: 333, nz: 217 };
const N = G.nx * G.nz;

export const VOLUME_RING: P2[] = VOLUME ? VOLUME.ring.map(([x, z]) => [x - OX, z - OZ]) : offsetRing(FD.ring.filter((_, i) => i % 4 === 0), -4);

/** Rasterised glazing height, conservative (lowest nearby sample). */
function* roofGrid(out: Float32Array) {
  const S = 1, nx = 170, nz = 110, g = new Float32Array(nx * nz).fill(1e3);
  const rows: [number, number, number][][] = [];
  const [b0, b1] = FD.range, M = 44;
  const tAt = (j: number) => mix(j / M, 0.5 - 0.5 * Math.cos((Math.PI * j) / M), 0.6);
  const st: number[] = [];
  for (let i = 0; i <= 8; i++) st.push(mix(b0 + 0.06, 0, i / 8));
  for (let i = 1; i <= FD.bays * 5; i++) st.push(i / 5);
  for (let i = 1; i <= 8; i++) st.push(mix(FD.bays, b1 - 0.06, i / 8));
  for (const b of st) { const c = FD.makeChord(b); rows.push(Array.from({ length: M + 1 }, (_, j) => FD.on(c, tAt(j) * c.L, FD.yOn(c, tAt(j))))); }
  const tri = (A: number[], B: number[], C: number[]) => {
    const ax = (A[0] - G.x0) / S, az = (A[2] - G.z0) / S, bx = (B[0] - G.x0) / S, bz = (B[2] - G.z0) / S, cx = (C[0] - G.x0) / S, cz = (C[2] - G.z0) / S;
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(den) < 1e-9) return;
    const lo = Math.min(A[1], B[1], C[1]);
    for (let j = Math.max(0, Math.floor(Math.min(az, bz, cz))); j <= Math.min(nz - 1, Math.ceil(Math.max(az, bz, cz))); j++)
      for (let i = Math.max(0, Math.floor(Math.min(ax, bx, cx))); i <= Math.min(nx - 1, Math.ceil(Math.max(ax, bx, cx))); i++) {
        const u = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / den, v = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / den, w = 1 - u - v;
        const k = j * nx + i;
        if (u >= -0.02 && v >= -0.02 && w >= -0.02) g[k] = Math.min(g[k], u * A[1] + v * B[1] + w * C[1]);
        else if (g[k] > 900) g[k] = Math.min(g[k], 500 + lo);
      }
  };
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < M; j++) { tri(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1]); tri(rows[i][j], rows[i + 1][j + 1], rows[i][j + 1]); }
    if (i % 10 === 9) yield;
  }
  for (let k = 0; k < g.length; k++) g[k] = g[k] > 900 ? 0 : g[k] >= 500 ? g[k] - 500 : g[k];
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) {
    const fx = Math.min(nx - 1.001, i * 0.5), fz = Math.min(nz - 1.001, j * 0.5), a = fx | 0, b = fz | 0, k = b * nx + a, u = fx - a, v = fz - b;
    out[j * G.nx + i] = Math.min(TOP, mix(mix(g[k], g[k + 1], u), mix(g[k + nx], g[k + nx + 1], u), v) - LIFT);
  }
}

export function sample(a: Float32Array, x: number, z: number) {
  const fx = clamp((x - G.x0) / G.s, 0, G.nx - 1.001), fz = clamp((z - G.z0) / G.s, 0, G.nz - 1.001);
  const i = fx | 0, j = fz | 0, k = j * G.nx + i, u = fx - i, v = fz - j;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + G.nx] * (1 - u) + a[k + G.nx + 1] * u) * v;
}
export const cell = (x: number, z: number) => clamp(Math.round((z - G.z0) / G.s), 0, G.nz - 1) * G.nx + clamp(Math.round((x - G.x0) / G.s), 0, G.nx - 1);

function each(x0: number, z0: number, x1: number, z1: number, f: (k: number, x: number, z: number) => void) {
  const i0 = Math.max(0, Math.floor((x0 - G.x0) / G.s)), i1 = Math.min(G.nx - 1, Math.ceil((x1 - G.x0) / G.s));
  const j0 = Math.max(0, Math.floor((z0 - G.z0) / G.s)), j1 = Math.min(G.nz - 1, Math.ceil((z1 - G.z0) / G.s));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * G.nx + i, G.x0 + i * G.s, G.z0 + j * G.s);
}
const ellipse = (e: { x: number; z: number; rx: number; rz: number; a: number }, x: number, z: number) => {
  const c = Math.cos(e.a), s = Math.sin(e.a), dx = x - e.x, dz = z - e.z, u = (dx * c + dz * s) / e.rx, v = (-dx * s + dz * c) / e.rz;
  return (Math.hypot(u, v) - 1) * Math.min(e.rx, e.rz);
};

/** Lip of the bed above the adjacent path, per zone. */
export const LIP = [0.22, 0.8, 0.75, 0.7, 0.65, 0.7, 0.6, 0.55, 0.65, 0];

export interface Obstacle { x: number; z: number; r: number }

export class Field {
  /** Signed distance to the walkable area, negative inside. */
  readonly walk = new Float32Array(N).fill(20);
  readonly walkY = new Float32Array(N).fill(F0);
  readonly bedY = new Float32Array(N);
  readonly base = new Float32Array(N);
  readonly roof = new Float32Array(N);
  /** Signed distance to the volume outline. */
  readonly edge = new Float32Array(N);
  readonly zone = new Uint8Array(N);
  readonly terrace = new Int8Array(N).fill(-1);
  readonly obstacles: Obstacle[] = [];

  d(x: number, z: number) { return sample(this.walk, x, z); }
  y(x: number, z: number) { return sample(this.walkY, x, z); }
  bed(x: number, z: number) { return this.bedY[cell(x, z)]; }
  ground(x: number, z: number) { return this.d(x, z) < 0 ? this.y(x, z) : sample(this.bedY, x, z); }
  top(x: number, z: number) { return sample(this.roof, x, z); }
  inside(x: number, z: number) { return sample(this.edge, x, z); }
  zoneAt(x: number, z: number) { return this.zone[cell(x, z)] as Zone; }

  *build() {
    yield* roofGrid(this.roof);
    // Coarse distance to the outline.
    const C = 4, cnx = Math.ceil(G.nx / C) + 1, cnz = Math.ceil(G.nz / C) + 1, ce = new Float32Array(cnx * cnz);
    for (let j = 0; j < cnz; j++) { for (let i = 0; i < cnx; i++) ce[j * cnx + i] = ringSD(G.x0 + i * C * G.s, G.z0 + j * C * G.s, VOLUME_RING); if (j % 4 === 3) yield; }
    for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) {
      const a = i >> 2, b = j >> 2, u = (i & 3) / 4, v = (j & 3) / 4, k = b * cnx + a;
      this.edge[j * G.nx + i] = mix(mix(ce[k], ce[k + 1], u), mix(ce[k + cnx], ce[k + cnx + 1], u), v);
    }
    yield;
    // Terraces and zones by scanline.
    const fill = (r: P2[], f: (k: number) => void) => {
      const xs: number[] = [];
      for (let j = 0; j < G.nz; j++) {
        const z = G.z0 + j * G.s; xs.length = 0;
        for (let i = 0, q = r.length - 1; i < r.length; q = i++) { const a = r[i], b = r[q]; if (a[1] > z !== b[1] > z) xs.push(a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1])); }
        xs.sort((p, q) => p - q);
        for (let m = 0; m + 1 < xs.length; m += 2) for (let i = Math.max(0, Math.ceil((xs[m] - G.x0) / G.s)); i < G.nx && G.x0 + i * G.s <= xs[m + 1]; i++) f(j * G.nx + i);
      }
    };
    TERRACES.forEach((t, n) => fill(t.ring, (k) => { const x = G.x0 + (k % G.nx) * G.s, z = G.z0 + ((k / G.nx) | 0) * G.s; this.terrace[k] = n; this.base[k] = t.y + (n ? caliLift(x, z) : deckLift(x)); }));
    for (let n = ZONES.length - 1; n >= 0; n--) fill(ZONES[n].ring, (k) => { if (this.terrace[k] >= 0) this.zone[k] = ZONES[n].zone; });
    yield;

    // Walkable union with height blending.
    const wsum = new Float32Array(N), ysum = new Float32Array(N), near = new Float32Array(N).fill(1e9), nearY = new Float32Array(N).fill(F0);
    const one = new Float32Array(N).fill(1e9), oneY = new Float32Array(N);
    const R = 8;
    for (const p of PATHS) {
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      const hw = p.w / 2;
      for (let s = 0; s < p.pts.length - 1; s++) {
        const a = p.pts[s], b = p.pts[s + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, m = hw + R;
        const ax = Math.min(a[0], b[0]) - m, az = Math.min(a[1], b[1]) - m, bx = Math.max(a[0], b[0]) + m, bz = Math.max(a[1], b[1]) + m;
        x0 = Math.min(x0, ax); z0 = Math.min(z0, az); x1 = Math.max(x1, bx); z1 = Math.max(z1, bz);
        each(ax, az, bx, bz, (k, x, z) => {
          const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2), d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) - hw;
          if (d < one[k]) { one[k] = d; oneY[k] = mix(a[2], b[2], t); }
        });
        if (s % 15 === 14) yield;
      }
      each(x0, z0, x1, z1, (k) => {
        const d = one[k]; if (d > 1e8) return;
        this.walk[k] = smin(this.walk[k], d, 1.2);
        const w = Math.exp(-Math.max(d + hw * 0.6, 0) * 2.2);
        wsum[k] += w; ysum[k] += w * oneY[k];
        if (d < near[k]) { near[k] = d; nearY[k] = oneY[k]; }
        one[k] = 1e9;
      });
      yield;
    }
    for (const p of PLAZAS) {
      const m = Math.max(p.rx, p.rz) + R;
      each(p.x - m, p.z - m, p.x + m, p.z + m, (k, x, z) => {
        const d = ellipse(p, x, z); if (d > R) return;
        this.walk[k] = smin(this.walk[k], d, 1.5);
        const w = Math.exp(-Math.max(d + 1, 0) * 2.2) * 2;
        wsum[k] += w; ysum[k] += w * p.y;
        if (d < near[k]) { near[k] = d; nearY[k] = p.y; }
      });
    }
    for (let j = 0; j < G.nz; j++) {
      if (j % 60 === 59) yield;
      for (let i = 0; i < G.nx; i++) {
        const k = j * G.nx + i, x = G.x0 + i * G.s, z = G.z0 + j * G.s;
        this.walkY[k] = wsum[k] > 1e-6 ? ysum[k] / wsum[k] : this.base[k] + F0;
        // Keep walkers inside the volume and under enough headroom, except through the doorway.
        const room = this.roof[k] - this.walkY[k];
        let lim = Math.max(this.edge[k] + 1.0, (2.6 - room) * 1.5);
        lim = Math.max(lim, CENTRE_R - Math.hypot(x - CENTRE[0], z - CENTRE[1]));
        let d = -smin(-this.walk[k], -lim, 0.8);
        const o = doorO(x, z), t = Math.abs(doorT(x, z));
        if (o > -9 && o < 8 && t < 8) {
          // The landmark's vestibule: 9.5 m clear inside, 6.2 m at the front doors.
          const inner = Math.max(t - 4.75, Math.abs(o + 3.1) - 3.9), front = Math.max(t - DOOR.half, o - 6, -8 - o);
          d = Math.max(Math.min(d, inner, front), Math.min(o + 7, t - 4.75));
        }
        this.walk[k] = d;
        if (ellipse(POND, x, z) < 0) this.zone[k] = Zone.Pond;
      }
    }
    yield;
    // Beds: terrace level plus a lip, eased toward nearby ramps.
    for (let j = 0; j < G.nz; j++) {
      if (j % 40 === 39) yield;
      for (let i = 0; i < G.nx; i++) {
        const k = j * G.nx + i, x = G.x0 + i * G.s, z = G.z0 + j * G.s, zn = this.zone[k];
        const d = Math.max(0, this.walk[k]), b = this.base[k] + F0, wy = this.walkY[k];
        const diff = wy - b;
        // Small mismatches are absorbed by the bed; large ones become retaining walls.
        const follow = near[k] < R ? (1 - sstep(1.5, 6, d)) * (1 - sstep(0.5, 1.2, Math.abs(diff))) : 0;
        let lvl = mix(b, wy, follow);
        // Beds along the north ramps slope with the path, so no canyon forms.
        const north = sstep(-62, -66, z) * sstep(-22, -28, x) * sstep(-104, -98, x);
        if (north > 0 && near[k] < R && (this.terrace[k] >= 0 ? diff < 0 : diff > 0)) lvl = mix(lvl, wy, north * (1 - sstep(1.2, 7.5, d)));
        // The succulent beds climb alongside their ramp.
        const ramp = sstep(-14, -4, x) * sstep(-56, -46, z);
        if (ramp > 0 && this.terrace[k] === 0) lvl = mix(lvl, Math.max(F0 + 0.3, Math.min(b, F0 + (Math.hypot(x - 6, z + 18) - 4) * 0.1)), ramp);
        const lip = zn === Zone.Field && isArrival(x, z) ? 0.4 : LIP[zn];
        const mound = zn === Zone.Field ? (isArrival(x, z) ? 0.4 : 0.75 - 0.5 * leafyAt(x, z)) * sstep(0.3, 4, d) : (0.3 + 0.8 * fbm2(x * 0.09, z * 0.09)) * sstep(0.5, 7, d);
        let y = lvl + lip + mound * (0.85 + 0.3 * noise2(x * 0.25, z * 0.25));
        if (zn === Zone.Pond) y = F0 + 0.02;
        else if (zn === Zone.Field && beforeCafe(x, z)) y = Math.min(y, F0 + 0.2);
        else if (zn === Zone.Field) y = mix(y, Math.min(y, F0 + 0.3), 1 - sstep(0, 1.5, ellipse(POND, x, z)));
        // Fall away under the low edge of the shell.
        const cap = this.roof[k] - 1.6;
        if (y > cap) y = Math.max(F0, cap);
        if (this.edge[k] > 0) y = mix(y, F0, sstep(0, 3, this.edge[k]));
        this.bedY[k] = Math.max(F0, y);
      }
    }
  }
}
