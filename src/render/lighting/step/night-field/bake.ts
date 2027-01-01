// Bakes the light of a route's fittings into square world-space tiles on demand.
import { beam, falloff, reachOf, sstep } from '../../city/layout';
import { PROFILE, cosCone } from '../../city/presets';
import type { ResolvedLight } from '../../city/presets';
import type { FieldFixture, FieldMesh, FieldRoute, FieldSample } from './api';

/** Metres per texel, texels per tile side. */
export const TEXEL = 0.75;
export const TILE = 32;
export const TILE_M = TEXEL * TILE;
/** Floats per texel: rgb at normal incidence, weight, direction xyz, ground height. */
export const CH = 8;
/** How far beyond the corridor edge the field reaches, and where it starts to fade. */
const REACH = 34, FADE = 22;
/** Fittings this far beyond the edge belong to the field. */
const OWN = 20;

export const LOOK = {
  /** Irradiance on the circuit at the lit wall and at the far wall. */
  bandNear: 3.7, bandFar: 1.15, beat: 0.12,
  /** Height of the circuit's light banks and their spacing. */
  bankH: 11, bankStep: 12,
  /** Share of the band that spills past the wall. */
  spill: 0.28,
  /** Street pools: gain and contrast. */
  street: 2.1, contrast: 1.0, knee: 3.8,
  /** Faint floor on streets so the route stays readable between pools. */
  floor: 0.32,
  /** Floor on streets, where every lane is lit. */
  streetFloor: 0.9, streetKnee: 1.5,
  /** Tint of garden pools. */
  warm: [1.2, 0.98, 0.69],
};

interface Src { l: ResolvedLight; r: number; band: boolean; fill: boolean; k: number }
interface Pt extends FieldSample { path: number; i: number; side: number; cover: number; lx: number; lz: number }

const key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

class Buckets<T> {
  m = new Map<number, T[]>();
  constructor(readonly c: number) {}
  add(x: number, z: number, r: number, v: T) {
    const c = this.c;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
      const k = key(i, j), l = this.m.get(k);
      if (l) l.push(v); else this.m.set(k, [v]);
    }
  }
  at(x: number, z: number): T[] { return this.m.get(key(Math.floor(x / this.c), Math.floor(z / this.c))) ?? NONE; }
}
const NONE: never[] = [];

function make(x: number, y: number, z: number, dx: number, dy: number, dz: number, I: number, range: number, cos: number, c: readonly number[]): ResolvedLight {
  return { x, y, z, r: c[0]!, g: c[1]!, b: c[2]!, intensity: I, range, reach: range * 0.35, always: false, outdoor: true, profile: PROFILE.spot, dx, dy, dz, cosOuter: cos, halo: 0, preset: 'flood', power: I * lum(c[0]!, c[1]!, c[2]!) };
}

/** A spot that puts `lux` on level ground at `to`. */
export function fixtureLight(f: FieldFixture): ResolvedLight {
  const dx = f.to[0] - f.p[0], dy = f.to[1] - f.p[1], dz = f.to[2] - f.p[2], d = Math.hypot(dx, dy, dz) || 1;
  const range = Math.min(96, Math.max(f.range, d * 1.3));
  const fo = Math.max(falloff(PROFILE.spot, range, d * d), 1e-5);
  return make(f.p[0], f.p[1], f.p[2], dx / d, dy / d, dz / d, f.lux / (fo * Math.max(0.4, -dy / d)), range, cosCone(f.cone), f.color);
}

/** Top of occluding geometry per metre cell, kept in 32 m pages. */
class Heights {
  pages = new Map<number, Float32Array>();
  private lk = -1; private lp: Float32Array | undefined;
  private page(k: number) { if (k !== this.lk) { this.lk = k; this.lp = this.pages.get(k); } return this.lp; }
  at(x: number, z: number) {
    const i = Math.floor(x), j = Math.floor(z), p = this.page(key(i >> 5, j >> 5));
    return p ? p[(j & 31) * 32 + (i & 31)]! : -1e4;
  }
  put(x: number, y: number, z: number) {
    const i = Math.floor(x), j = Math.floor(z), k = key(i >> 5, j >> 5);
    let p = this.page(k);
    if (!p) { p = new Float32Array(1024).fill(-1e4); this.pages.set(k, p); this.lp = p; }
    const o = (j & 31) * 32 + (i & 31);
    if (y > p[o]!) p[o] = y;
  }
  mesh({ pos: P, idx: I }: FieldMesh) {
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3;
      const ax = P[a]!, ay = P[a + 1]!, az = P[a + 2]!;
      const ux = P[b]! - ax, uy = P[b + 1]! - ay, uz = P[b + 2]! - az, vx = P[c]! - ax, vy = P[c + 1]! - ay, vz = P[c + 2]! - az;
      const L = Math.sqrt(Math.max(ux * ux + uz * uz, vx * vx + vz * vz, (ux - vx) ** 2 + (uz - vz) ** 2));
      // Small parts would only speckle a metre grid.
      if (L < 0.6 && Math.max(Math.abs(uy), Math.abs(vy)) < 1.2) continue;
      const n = Math.min(80, Math.ceil(L / 0.8));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const s = i / n, r = j / n;
        this.put(ax + ux * s + vx * r, ay + uy * s + vy * r, az + uz * s + vz * r);
      }
    }
  }
}

export class RouteField {
  readonly pts: Pt[][] = [];
  private near = new Buckets<Pt>(16);
  private srcs = new Buckets<Src>(TILE_M);
  private occ = new Heights();
  readonly tiles = new Map<number, Float32Array | null>();
  readonly box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
  count = 0;
  bakeMs = 0;

  constructor(readonly route: FieldRoute) {
    route.paths.forEach((p, path) => {
      const list: Pt[] = [];
      const step = Math.max(1, Math.round(2 / p.spacing));
      for (let i = 0; i < p.samples.length; i += step) {
        const q = p.samples[i]!;
        const pt: Pt = { ...q, path, i: list.length, side: 0, cover: 0, lx: -Math.cos(q.heading), lz: Math.sin(q.heading) };
        list.push(pt);
        this.near.add(q.x, q.z, Math.max(q.left, q.right) + REACH, pt);
        const b = this.box, m = Math.max(q.left, q.right) + REACH;
        b[0] = Math.min(b[0], q.x - m); b[1] = Math.min(b[1], q.z - m); b[2] = Math.max(b[2], q.x + m); b[3] = Math.max(b[3], q.z + m);
      }
      this.pts.push(list);
    });
    for (const m of route.meshes ?? []) this.occ.mesh(m);
    for (const line of route.barriers) for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!, b = line[i]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.7));
      for (let k = 0; k <= n; k++) { const t = k / n; this.occ.put(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 1, a[2] + (b[2] - a[2]) * t); }
    }
    for (const p of route.posts ?? []) { const q = this.locate(p.x, p.z); if (q && this.out > -1) this.occ.put(p.x, q.y + 3, p.z); }
    if (!route.meshes?.length) for (const b of route.blocks) {
      if (b.r < 1.5) continue;
      const q = this.locate(b.x, b.z);
      if (!q) continue;
      const r = Math.min(b.r, 6) * 0.7;
      for (let x = -r; x <= r; x += 0.8) for (let z = -r; z <= r; z += 0.8) if (x * x + z * z <= r * r) this.occ.put(b.x + x, q.y + Math.min(6, 1 + b.r * 0.6), b.z + z);
    }
  }

  /** Distance outside the nearest corridor (negative inside). */
  private out = 0; private lat = 0;
  locate(x: number, z: number, y = NaN): Pt | null {
    let best: Pt | null = null, bo = 1e9, bl = 0;
    const list = this.near.at(x, z);
    for (let n = 0; n < list.length; n++) {
      const q = list[n]!, dx = x - q.x, dz = z - q.z;
      const d = dx * q.lx + dz * q.lz, a = dx * q.lz - dz * q.lx;
      const e = (d > 0 ? d - q.left : -d - q.right);
      const over = Math.max(0, Math.abs(a) - 1.5);
      if (over >= bo || e >= bo) continue;
      let o = over > 0 ? (e > 0 ? Math.hypot(e, over) : over) : e;
      if (y === y) o += Math.max(0, Math.abs(q.y - y) - 3) * 4;
      if (o < bo) { bo = o; best = q; bl = d; }
    }
    this.out = bo; this.lat = bl;
    return best;
  }

  /** Whether the field takes over this fitting. */
  owns(l: ResolvedLight): boolean {
    let o = this.owned.get(l);
    if (o === undefined) this.owned.set(l, (o = this.takes(l)));
    return o;
  }
  private owned = new WeakMap<ResolvedLight, boolean>();
  private takes(l: ResolvedLight): boolean {
    if (!l.outdoor || l.profile === PROFILE.beam) return false;
    // Upward facade washes stay live.
    if (l.profile === PROFILE.spot && l.dy > -0.15) return false;
    const q = this.locate(l.x, l.z);
    if (!q || this.out > OWN) return false;
    const h = l.y - q.y;
    return h > 0.8 && h < (l.preset === 'flood' ? 45 : 22);
  }

  private add(l: ResolvedLight, band = false, fill = false, k = 1) {
    const r = fill ? l.range : Math.min(l.range, reachOf(l, l.range));
    this.srcs.add(l.x, l.z, r, { l, r, band, fill, k });
    this.count++;
  }

  /** Replace the set of fittings and drop baked tiles. */
  setLights(live: ResolvedLight[], extra: FieldFixture[]) {
    this.srcs = new Buckets<Src>(TILE_M); this.tiles.clear(); this.count = 0;
    const R = this.route;
    const taken = new Buckets<ResolvedLight>(8);
    const dup = (l: ResolvedLight) => taken.at(l.x, l.z).some((o) => Math.abs(o.x - l.x) < 2.5 && Math.abs(o.z - l.z) < 2.5 && Math.abs(o.y - l.y) < 3);
    const all: ResolvedLight[] = [];
    const take = (l: ResolvedLight, force = false) => {
      if (!force && dup(l)) return;
      taken.add(l.x, l.z, 3, l); all.push(l);
    };
    for (const f of extra) take(fixtureLight(f), true);
    for (const f of R.fixtures) take(fixtureLight(f));
    for (const l of live) if (this.owns(l)) take(l, l.profile === PROFILE.spot && !extra.length);

    const c = R.color, cl = lum(c[0], c[1], c[2]) || 1;
    // Near-neutral white for the circuit.
    const white = [0, 1, 2].map((i) => 0.7 + 0.3 * (c[i]! / cl));

    this.pts.forEach((list, pi) => {
      const closed = R.paths[pi]!.closed, n = list.length;
      if (!n) return;
      const side = new Float32Array(n), cov = new Float32Array(n);
      for (const l of all) {
        const q = this.locate(l.x, l.z, l.y - 8);
        if (!q || q.path !== pi) continue;
        const w = Math.min(4, l.power / 200) * (l.preset === 'flood' ? 3 : 1);
        if (Math.abs(this.lat) > 1) side[q.i] = side[q.i]! + Math.sign(this.lat) * w;
        const reach = Math.round((l.range * 0.5) / 2);
        for (let k = -reach; k <= reach; k++) { const j = closed ? (q.i + k + n) % n : q.i + k; if (j >= 0 && j < n) cov[j] = 1; }
      }
      const blur = (a: Float32Array, r: number) => {
        const o = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          let s = 0, m = 0;
          for (let k = -r; k <= r; k++) { let j = i + k; if (closed) j = ((j % n) + n) % n; else if (j < 0 || j >= n) continue; s += a[j]!; m++; }
          o[i] = s / m;
        }
        return o;
      };
      // The banks follow the side the real fittings stand on, held steady over long runs.
      const wide = blur(side, 40), narrow = blur(blur(cov, 6), 6);
      let last = 1;
      for (let i = 0; i < n; i++) if (Math.abs(wide[i]!) > 1e-3) { last = Math.sign(wide[i]!); break; }
      const sgn = new Float32Array(n);
      for (let i = 0; i < n; i++) { if (Math.abs(wide[i]!) > 0.01) last = Math.sign(wide[i]!); sgn[i] = last; }
      const sm = blur(sgn, 10);
      list.forEach((q, i) => { q.side = sm[i]!; q.cover = narrow[i]!; });

      if (R.circuit) {
        const every = Math.max(1, Math.round(LOOK.bankStep / Math.max(0.5, (list[1]?.s ?? 2) - list[0]!.s)));
        for (let i = 0; i < n; i += every) {
          const q = list[i]!, s = q.side >= 0 ? 1 : -1;
          const d = s * ((s > 0 ? q.left : q.right) + 2), t = -s * q.half * 0.25;
          const x = q.x + q.lx * d, z = q.z + q.lz * d, y = q.y + LOOK.bankH;
          // Branches beside the main route share its banks.
          if (pi > 0 && this.near.at(q.x, q.z).some((o) => o.path < pi && Math.abs(o.y - q.y) < 3 && Math.hypot(o.x - q.x, o.z - q.z) < o.half + q.half)) continue;
          this.add(fixtureLight({ p: [x, y, z], to: [q.x + q.lx * t, q.y, q.z + q.lz * t], lux: 0.75, range: 34 + q.half, cone: 1.05, color: [white[0]!, white[1]!, white[2]!] }), true);
        }
      }
    });

    for (const l of all) {
      if (R.circuit) {
        // Real fittings add rhythm to the band without breaking it.
        const hi = Math.max(l.r, l.g, l.b), sat = 1 - Math.min(l.r, l.g, l.b) / (hi || 1);
        if (sat < 0.5) this.add(l, true, false, 0.35);
        continue;
      }
      const hi = Math.max(l.r, l.g, l.b), sat = 1 - Math.min(l.r, l.g, l.b) / (hi || 1);
      // Hold saturated signs back so the ground keeps its colour.
      const calm = sat > 0.6 ? 0.35 : 0.7, m = (l.r + l.g + l.b) / 3;
      const area = l.profile === PROFILE.area;
      this.add({ ...l, r: l.r + (m - l.r) * calm, g: l.g + (m - l.g) * calm, b: l.b + (m - l.b) * calm }, false, false, area ? 0.7 : 1);
    }
    if (!R.circuit) for (const f of R.fill) this.add(make(f.p[0], f.p[1], f.p[2], 0, -1, 0, f.k * 0.5, f.r, 0, c), false, true);
  }

  has(ti: number, tj: number) { return this.tiles.has(key(ti, tj)); }

  /** False where `tile` is certain to be empty. */
  touches(ti: number, tj: number) {
    const x0 = ti * TILE_M, z0 = tj * TILE_M;
    for (let a = 0; a <= TILE_M; a += 8) for (let b = 0; b <= TILE_M; b += 8) if (this.near.at(x0 + a, z0 + b).length) return true;
    return false;
  }

  /** Texels of a tile at which `bake` reads `groundAt`. */
  groundTexels(ti: number, tj: number): Uint16Array {
    const out: number[] = [], x0 = ti * TILE_M, z0 = tj * TILE_M;
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      if (this.locate(x0 + (i + 0.5) * TEXEL, z0 + (j + 0.5) * TEXEL) && this.out > 2 && this.out <= REACH) out.push(j * TILE + i);
    }
    return Uint16Array.from(out);
  }

  /** Fingerprint of everything `setLights` decided for one tile. */
  signature(ti: number, tj: number) {
    const x0 = ti * TILE_M, z0 = tj * TILE_M;
    let h = 0;
    const mix = (v: unknown) => {
      if (typeof v === 'number') h = (Math.imul(h, 31) + Math.round(v * 4096)) | 0;
      else if (typeof v === 'boolean') h = (Math.imul(h, 31) + (v ? 1 : 2)) | 0;
      else if (typeof v === 'string') for (let i = 0; i < v.length; i++) h = (Math.imul(h, 31) + v.charCodeAt(i)) | 0;
      else if (v && typeof v === 'object') for (const k in v) mix((v as Record<string, unknown>)[k]);
    };
    mix(LOOK);
    for (const s of this.srcs.at(x0 + 1, z0 + 1)) mix(s);
    for (let a = 4; a < TILE_M; a += 16) for (let b = 4; b < TILE_M; b += 16) for (const q of this.near.at(x0 + a, z0 + b)) { mix(q.side); mix(q.cover); }
    return h;
  }

  tile(ti: number, tj: number): Float32Array | null {
    const k = key(ti, tj);
    let t = this.tiles.get(k);
    if (t === undefined) { const t0 = performance.now(); t = this.bake(ti, tj); this.tiles.set(k, t); this.bakeMs += performance.now() - t0; }
    return t;
  }

  private bake(ti: number, tj: number): Float32Array | null {
    const x0 = ti * TILE_M, z0 = tj * TILE_M, N = TILE * TILE;
    let any = false;
    for (let a = 0; a <= TILE_M && !any; a += 8) for (let b = 0; b <= TILE_M; b += 8) if (this.near.at(x0 + a, z0 + b).length) { any = true; break; }
    if (!any) return null;
    const R = this.route;
    const G = new Float32Array(N), W = new Float32Array(N), O = new Float32Array(N), A = new Float32Array(N), C = new Float32Array(N);
    const SX = new Float32Array(N), SZ = new Float32Array(N), AL = new Float32Array(N), WL = new Float32Array(N);
    const acc = new Float32Array(N * 7);
    let hit = false;
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const o = j * TILE + i, x = x0 + (i + 0.5) * TEXEL, z = z0 + (j + 0.5) * TEXEL;
      const q = this.locate(x, z);
      if (!q || this.out > REACH) { O[o] = 1e3; G[o] = NaN; continue; }
      hit = true;
      const out = this.out, d = this.lat;
      O[o] = out; C[o] = q.cover;
      W[o] = 1 - sstep(FADE, REACH, out);
      const dc = Math.max(-q.right, Math.min(q.left, d));
      let g = q.y + q.slope * dc;
      if (out > 2 && R.groundAt) { const gg = R.groundAt(x, z); if (Math.abs(gg - g) < 4) g += (gg - g) * sstep(2, 8, out); }
      G[o] = g;
      // 0 at the lit wall, 1 at the far wall.
      const s = q.side >= 0 ? 1 : -1, w = q.left + q.right;
      A[o] = Math.min(1, Math.max(0, ((s > 0 ? q.left : q.right) - d * s) / w));
      AL[o] = q.s + ((x - q.x) * q.lz - (z - q.z) * q.lx);
      // Distance from the wall on the lit side, when there is one.
      WL[o] = (s > 0 ? q.wallL : q.wallR) ? (s > 0 ? q.left : q.right) - d * s : 99;
      const tilt = 0.78 * q.side;
      SX[o] = q.lx * tilt; SZ[o] = q.lz * tilt;
    }
    if (!hit) return null;
    // Fill heights outside the corridor so filtering stays sane.
    let fillG = 0;
    for (let o = 0; o < N; o++) if (G[o] === G[o]) { fillG = G[o]!; break; }
    for (let o = 0; o < N; o++) if (G[o] !== G[o]) G[o] = fillG;

    const occ = this.occ;
    for (const src of this.srcs.at(x0 + 1, z0 + 1)) {
      const l = src.l, r = src.r, r2 = r * r;
      const i0 = Math.max(0, Math.floor((l.x - r - x0) / TEXEL)), i1 = Math.min(TILE - 1, Math.floor((l.x + r - x0) / TEXEL));
      const j0 = Math.max(0, Math.floor((l.z - r - z0) / TEXEL)), j1 = Math.min(TILE - 1, Math.floor((l.z + r - z0) / TEXEL));
      const lr2 = l.range * l.range;
      for (let j = j0; j <= j1; j++) {
        const z = z0 + (j + 0.5) * TEXEL, vz = l.z - z;
        for (let i = i0; i <= i1; i++) {
          const o = j * TILE + i;
          if (W[o]! <= 0) continue;
          const x = x0 + (i + 0.5) * TEXEL, vx = l.x - x;
          if (vx * vx + vz * vz >= r2) continue;
          const y = G[o]! + 0.3, vy = l.y - y, d2 = vx * vx + vy * vy + vz * vz;
          if (d2 >= lr2 || vy < 0.2) continue;
          const dist = Math.sqrt(d2), ux = vx / dist, uy = vy / dist, uz = vz / dist;
          let e: number;
          if (src.fill) {
            if (C[o]! > 0.99) continue;
            e = (1 - C[o]!) * l.intensity * Math.exp((-6 * d2) / lr2) * (1 - d2 / lr2) / Math.max(uy, 0.5);
          } else {
            const b = beam(l, ux, uy, uz);
            if (b <= 0) continue;
            e = l.intensity * falloff(l.profile, l.range, d2) * b * src.k;
            if (e < 0.01) continue;
            e = Math.min(e, 6);
            // Visibility toward the fitting through barriers and stands.
            let vis = 1;
            const end = Math.min(dist - 3, 26);
            const inside = O[o]! < -1.2;
            for (let t = inside ? 2 : 1.2; t < end; t += t < 6 ? 0.8 : 1.6) {
              const top = occ.at(x + ux * t, z + uz * t);
              if (top < y - 0.2) continue;
              // Overhead gantries and trusses don't shadow the road beneath them.
              if (inside && top > y + 4) continue;
              const over = top - (y + uy * t);
              if (over > -0.25) { vis = Math.min(vis, Math.max(0, 0.5 - over / (0.3 + t * 0.1))); if (vis <= 0) break; }
            }
            e *= 0.08 + 0.92 * vis;
          }
          const a = o * 7, w = e * (0.3 + 0.7 * lum(l.r, l.g, l.b));
          acc[a] = acc[a]! + e * l.r; acc[a + 1] = acc[a + 1]! + e * l.g; acc[a + 2] = acc[a + 2]! + e * l.b;
          acc[a + 3] = acc[a + 3]! + ux * w; acc[a + 4] = acc[a + 4]! + uy * w; acc[a + 5] = acc[a + 5]! + uz * w; acc[a + 6] = acc[a + 6]! + w;
        }
      }
    }

    const out = new Float32Array(N * CH);
    for (let o = 0; o < N; o++) {
      const a = o * 7, p = o * CH, w = acc[a + 6]!;
      let r = acc[a]!, g = acc[a + 1]!, b = acc[a + 2]!;
      let dx = w > 0 ? acc[a + 3]! / w : 0, dy = w > 0 ? acc[a + 4]! / w : 1, dz = w > 0 ? acc[a + 5]! / w : 0;
      const len = Math.hypot(dx, dy, dz) || 1;
      // Ground irradiance of the gathered light.
      const cosg = Math.max(0.45, dy / len);
      let E = lum(r, g, b) * cosg;
      const outside = O[o]!;
      if (R.circuit && W[o]! > 0) {
        const target = LOOK.bandFar + (LOOK.bandNear - LOOK.bandFar) * Math.pow(1 - A[o]!, 1.6);
        // Keep a little of the fittings' rhythm and the shadows they throw.
        const rhythm = Math.min(1.05, Math.max(0.75, 0.55 + 0.3 * E));
        // Faces of barriers and the first rows behind them keep the light; it dies away quickly beyond.
        const past = outside > 0 ? 1 + (LOOK.spill - 1) * sstep(1.5, 5, outside) : 1;
        const far = outside > 0 ? 1 - 0.6 * sstep(6, 20, outside) : 1;
        // A soft swell under each bank keeps the band alive without breaking it.
        const ph = ((AL[o]! - A[o]! * 5) / (LOOK.bankStep * 1.5)) * Math.PI * 2;
        const beat = 1 + LOOK.beat * (1 - 0.5 * A[o]!) * Math.cos(ph);
        let want = (outside > 0 && A[o]! < 0.5 ? LOOK.bandNear * 0.6 : target) * rhythm * beat * past * far;
        // Direction leans toward the bank side so every receiver agrees along the route.
        const k = w > 0 ? 0.4 : 0;
        // Lean along the route toward the nearest bank.
        const sw = 0.22 * Math.sin(ph);
        let ex = SX[o]! * (1 - k) + (dx / len) * k + SZ[o]! * sw, ez = SZ[o]! * (1 - k) + (dz / len) * k - SX[o]! * sw;
        const h = Math.hypot(ex, ez);
        if (h > 0.86) { ex *= 0.86 / h; ez *= 0.86 / h; }
        const ey = Math.sqrt(1 - ex * ex - ez * ez);
        dx = ex * 0.95; dy = ey * 0.95; dz = ez * 0.95;
        // Crisp shadows of barriers, posts and stands along that direction.
        const x = x0 + ((o % TILE) + 0.5) * TEXEL, z = z0 + (((o / TILE) | 0) + 0.5) * TEXEL, y = G[o]! + 0.1;
        let vis = 1;
        const wl = WL[o]!;
        if (wl > 0.2) vis = 1 - 0.4 * (1 - sstep(0.4, 1.6, wl));
        for (let t = 1.0; t < 16 && vis > 0.2; t += 0.7) {
          const top = occ.at(x + ex * t, z + ez * t) - y;
          if (top < 0.5 || (outside < 0 && top > 4.5)) continue;
          const over = top - ey * t;
          if (over > -0.1) vis = Math.min(vis, Math.max(0.5, 0.6 - over / (0.6 + t * 0.12)));
        }
        want *= vis;
        const s = want / ey;
        r = s * 1.04; g = s * 0.995; b = s * 0.93;
      } else if (W[o]! > 0) {
        const knee = R.garden ? LOOK.knee : LOOK.streetKnee, floor = R.garden ? LOOK.floor : LOOK.streetFloor;
        let want = LOOK.street * Math.pow(E, R.garden ? LOOK.contrast : 0.85);
        if (want > knee) want = knee + (want - knee) * (R.garden ? 0.3 : 0.15);
        const s = E > 1e-5 ? want / E : 0;
        r *= s; g *= s; b *= s; E = want;
        const fl = floor * (1 - sstep(0, 6, outside)) * (1 - sstep(floor * 0.5, floor * 3, E));
        if (fl > 0) {
          r += fl; g += fl * 0.97; b += fl * 0.95;
          const m = E / (E + fl);
          dx *= m; dz *= m; dy = dy * m + (1 - m) * 0.6;
        }
        if (R.garden) { r *= LOOK.warm[0]!; g *= LOOK.warm[1]!; b *= LOOK.warm[2]!; }
      }
      out[p] = r; out[p + 1] = g; out[p + 2] = b; out[p + 3] = W[o]!;
      out[p + 4] = dx; out[p + 5] = dy; out[p + 6] = dz; out[p + 7] = G[o]!;
    }
    return out;
  }
}
