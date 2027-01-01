/** Construction helpers in the style of the first-generation station. */
import { Rng } from '../../../../core/rng';
import type { UV } from '../../kit/atlas';
import { bevelBox } from '../../kit/bevel';
import { Build, type Group } from '../../kit/build';
import { MeshBuf, P, roundRect, type Surf, type V3 } from '../../kit/mesh';
import type { Ramp, Rect } from '../../walk';
import { F, Q, WARM, lit, paper } from './finish';
import { SLOPE } from './site';

export const PI = Math.PI, FE = PI / 2, FW = -PI / 2;
export const ESC_W = 1.6;
export const inR = (r: Rect, x: number, z: number, e = 0) => x > r[0] - e && x < r[2] + e && z > r[1] - e && z < r[3] + e;
export const norm = (x0: number, z0: number, x1: number, z1: number): Rect => [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)];

/** Quad with automatic winding toward `n`. */
export function face4(o: MeshBuf, f: Surf, a: V3, b: V3, c: V3, d: V3, n: V3, uv?: UV, tess?: number) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const k = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  if (k >= 0) o.quad(f, a, b, c, d, uv, tess); else o.quad(f, b, a, d, c, uv && [uv[2], uv[1], uv[0], uv[3]], tess);
}

/** Surface of revolution about a vertical axis; profile [r, y] listed bottom to top for outward faces. */
export function lathe(o: MeshBuf, f: Surf, x: number, y: number, z: number, prof: [number, number][], seg = 16) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
    const l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
    const base = o.count;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * PI * 2, c = Math.cos(a), s = Math.sin(a);
      o.vert(f, x + c * r0, y + y0, z + s * r0, c * nr, ny, s * nr, (k / seg) * 6.28 * r0, y0);
      o.vert(f, x + c * r1, y + y1, z + s * r1, c * nr, ny, s * nr, (k / seg) * 6.28 * r1, y1);
      if (k) { const q = base + k * 2; o.tri(q - 2, q - 1, q + 1); o.tri(q - 2, q + 1, q); }
    }
  }
}

export interface Lane { x: number; w: number; k: 'u' | 'd' | 's' }
export interface Flight { r: Rect; lanes: Lane[]; zLo: number; zHi: number; yLo: number; yHi: number; dir: 1 | -1; run: number; Z(s: number): number; Y(s: number): number }
export type LaneSpec = 'u' | 'd' | 's' | ['s', number];

export class Kit extends Build {
  rng = new Rng('raffles-place');
  /** Colour of the fixtures being placed. */
  tint: V3 = WARM;

  fine(fn: (o: MeshBuf) => void, t = 0) { const p = this.o.tess; this.o.tess = t; fn(this.o); this.o.tess = p; }
  light(x: number, y: number, z: number, power = 2.2, range = 7, focus = 0.75, c: V3 = this.tint) { this.bakes.light(this.zone, [x, y, z], null, power, c, range, focus); }
  strip(a: V3, b: V3, power = 1.5, range = 6, focus = 0.6, c: V3 = this.tint) { this.bakes.light(this.zone, a, b, power, c, range, focus); }
  solid(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, occ = true) {
    const r = norm(x0, z0, x1, z1); this.walk.solid(r[0], y0, r[1], r[2], y1, r[3]); if (occ) this.bakes.block(r[0], y0, r[1], r[2], y1, r[3]);
  }

  /** Cream enamel wall over a red granite dado, facing the right of a→b. */
  clad(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, o: { dado?: number; f?: Surf; low?: Surf; solid?: boolean } = {}) {
    const l = Math.hypot(bx - ax, bz - az); if (l < 0.01) return;
    const nx = -(bz - az) / l, nz = (bx - ax) / l, d = o.dado ?? 0.7;
    if (d > 0) {
      this.o.wall(o.low ?? F.red, ax + nx * 0.02, az + nz * 0.02, bx + nx * 0.02, bz + nz * 0.02, y0, y0 + d);
      this.fine((m) => face4(m, o.low ?? F.red, [ax, y0 + d, az], [bx, y0 + d, bz], [bx + nx * 0.02, y0 + d, bz + nz * 0.02], [ax + nx * 0.02, y0 + d, az + nz * 0.02], [0, 1, 0]));
    }
    this.o.wall(o.f ?? F.enamel, ax, az, bx, bz, y0 + d, y1);
    if (o.solid !== false) {
      const r = norm(ax, az, bx - nx * 0.4, bz - nz * 0.4);
      this.walk.solid(r[0], y0, r[1], r[2], y0 + 2.6, r[3]); this.bakes.block(r[0], y0 - 0.2, r[1], r[2], y1 + 0.2, r[3]);
    }
  }
  /** Inward walls of a room less openings [from, to, top?]. */
  walls(r: Rect, y0: number, y1: number, open: Partial<Record<'n' | 's' | 'e' | 'w', [number, number, number?][]>> = {}, o: Parameters<Kit['clad']>[6] = {}) {
    const [x0, z0, x1, z1] = r;
    const seg = (k: string, p: number, q: number): [number, number, number, number] => (k === 'n' ? [p, z0, q, z0] : k === 's' ? [q, z1, p, z1] : k === 'w' ? [x0, q, x0, p] : [x1, p, x1, q]);
    for (const k of ['n', 's', 'e', 'w'] as const) {
      const ns = k === 'n' || k === 's'; let p = ns ? x0 : z0; const end = ns ? x1 : z1;
      for (const [s, e, top] of [...(open[k] ?? [])].sort((u, v) => u[0] - v[0])) {
        if (s > p + 0.01) this.clad(...seg(k, p, s), y0, y1, o);
        if (top !== undefined && y0 + top < y1) this.o.wall(o.f ?? F.enamel, ...seg(k, s, e), y0 + top, y1);
        p = e;
      }
      if (end > p + 0.01) this.clad(...seg(k, p, end), y0, y1, o);
    }
  }

  /** Rounded enamel column on a wide granite plinth. */
  pier(x: number, y: number, z: number, w: number, d: number, h: number, o: { grow?: number; plinth?: number; f?: Surf } = {}) {
    const g = o.grow ?? 0.18, ph = o.plinth ?? 0.62, m = this.o;
    bevelBox(m, F.red, x - w / 2 - g, y, z - d / 2 - g, x + w / 2 + g, y + ph, z + d / 2 + g, 0.02);
    m.prism(F.dark, roundRect(x, z, w + 0.03, d + 0.03, 0.1, 2), y + ph, y + ph + 0.04, false);
    const out = roundRect(x, z, w, d, 0.1, 3), n = 3;
    for (let i = 0; i < n; i++) m.prism(o.f ?? F.pier, out, y + ph + ((h - ph) * i) / n, y + ph + ((h - ph) * (i + 1)) / n, false, true);
    m.prism(F.dark, roundRect(x, z, w + 0.02, d + 0.02, 0.1, 2), y + h - 0.04, y + h, false);
    this.solid(x - w / 2 - g, y, z - d / 2 - g, x + w / 2 + g, y + h, z + d / 2 + g, false);
    // The occluder stays inside the shaft so it does not darken its own faces.
    this.bakes.block(x - w / 2 - g, y, z - d / 2 - g, x + w / 2 + g, y + ph - 0.05, z + d / 2 + g);
    this.bakes.block(x - w / 2 + 0.3, y, z - d / 2 + 0.3, x + w / 2 - 0.3, y + h, z + d / 2 - 0.3);
  }

  /** Louvred troffer; uv in metres so the shader draws the egg-crate. */
  troffer(x: number, y: number, z: number, w: number, d: number, f: Surf = F.troffer) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2;
    this.o.quad(f, [a, y - 0.012, c], [b, y - 0.012, c], [b, y - 0.012, e], [a, y - 0.012, e], [0, 0, w, d], 0);
  }
  /** The signature 2×2 cluster of troffers. */
  cluster(x: number, y: number, z: number, power = 2.6, range = 7.5, s = 0.95) {
    // Hung just below the ceiling ribs so they do not cross the lamps.
    const e = s + 0.12;
    this.fine((o) => o.box(F.rib, x - e, y - 0.03, z - e, x + e, y, z + e, 'Y'));
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.troffer(x + i * (s / 2 + 0.08), y - 0.024, z + j * (s / 2 + 0.08), s, s);
    this.light(x, y - 0.35, z, power, range, 0.85);
  }
  /** Continuous louvred light along z. */
  run(x: number, y: number, z0: number, z1: number, power = 1.5, w = 0.3) {
    this.troffer(x, y - 0.02, (z0 + z1) / 2, w, z1 - z0);
    if (power) this.strip([x, y - 0.4, z0], [x, y - 0.4, z1], power, 6, 0.65);
  }
  runX(z: number, y: number, x0: number, x1: number, power = 1.5, w = 0.3) {
    this.troffer((x0 + x1) / 2, y - 0.02, z, x1 - x0, w);
    if (power) this.strip([x0, y - 0.4, z], [x1, y - 0.4, z], power, 6, 0.65);
  }
  /** Shallow grid ribs under a ceiling. */
  ribs(r: Rect, y: number, px: number, pz: number, holes: Rect[] = [], ox = 0, oz = 0) {
    const cut = (a: number, b: number, cs: [number, number][], fn: (p: number, q: number) => void) => {
      let p = a; for (const [s, e] of cs.sort((u, v) => u[0] - v[0])) { if (s > p + 0.2) fn(p, s); p = Math.max(p, e); } if (b > p + 0.2) fn(p, b);
    };
    this.fine((o) => {
      for (let z = oz + Math.ceil((r[1] + 0.3 - oz) / pz) * pz; z < r[3] - 0.3; z += pz)
        cut(r[0], r[2], holes.filter((h) => z > h[1] - 0.1 && z < h[3] + 0.1).map((h) => [h[0], h[2]]), (p, q) => o.box(F.rib, p, y - 0.025, z - 0.07, q, y, z + 0.07, 'YxX'));
      for (let x = ox + Math.ceil((r[0] + 0.3 - ox) / px) * px; x < r[2] - 0.3; x += px)
        cut(r[1], r[3], holes.filter((h) => x > h[0] - 0.1 && x < h[2] + 0.1).map((h) => [h[1], h[3]]), (p, q) => o.box(F.rib, x - 0.07, y - 0.02, p, x + 0.07, y, q, 'YzZ'));
    }, 4);
  }
  ventAt(x: number, y: number, z: number, s = 0.6) { this.o.quad(F.vent, [x - s / 2, y - 0.01, z - s / 2], [x + s / 2, y - 0.01, z - s / 2], [x + s / 2, y - 0.01, z + s / 2], [x - s / 2, y - 0.01, z + s / 2], [-1, -1, 1, 1], 0); }
  /** Conical saucer pendant of the upper platform. */
  saucer(x: number, y: number, z: number, power = 2.2) {
    const o = this.o, b = y - 0.62;
    o.cyl(F.white, x, y - 0.06, z, 0.09, 0.06, 10); o.disc(F.white, x, y - 0.06, z, 0.09, 10, true);
    o.cyl(F.white, x, b + 0.28, z, 0.015, 0.3, 5);
    lathe(o, { c: 0xcfcac0, r: 0.35, m: 0.3 }, x, b, z, [[0.52, 0.06], [0.3, 0.17], [0.08, 0.3], [0.02, 0.31]], 20);
    lathe(o, F.dark, x, b, z, [[0.5, 0], [0.525, 0.02], [0.52, 0.06]], 20);
    o.disc({ c: 0xe8e4dc, r: 0.4, e: 0.35 }, x, b, z, 0.5, 20, true, 0.26);
    lathe(o, F.dark, x, b, z, [[0.12, 0.0], [0.26, 0.0], [0.26, 0.01]], 16);
    o.disc({ c: 0x30343a, r: 0.3, m: 0.6 }, x, b - 0.002, z, 0.26, 16, true, 0.11);
    o.disc({ c: 0xf4f8ff, p: P.glow, e: 5 }, x, b - 0.004, z, 0.11, 12, true);
    this.light(x, b - 0.1, z, power, 6, 0.95, [1, 0.97, 0.92]);
  }
  cctv(x: number, y: number, z: number, rot: number) {
    this.sub(x, y, z, rot, (o) => { o.box(F.white, -0.02, -0.2, -0.02, 0.02, 0, 0.02); bevelBox(o, F.white, -0.07, -0.34, -0.2, 0.07, -0.2, 0.2, 0.02, ''); o.box(F.black, -0.05, -0.32, 0.2, 0.05, -0.22, 0.21); });
  }

  /** Parapet of red granite with a broad handrail and steel bars. */
  parapet(ax: number, az: number, bx: number, bz: number, y: number, o: { t?: number; h?: number; plants?: boolean; off?: number; /** how far the rail runs past each end */ ext?: [number, number] } = {}) {
    const l = Math.hypot(bx - ax, bz - az); if (l < 0.05) return;
    const ux = (bx - ax) / l, uz = (bz - az) / l, t = (o.t ?? 0.3) / 2, h = o.h ?? 0.6;
    const r = norm(ax - Math.abs(uz) * t, az - Math.abs(ux) * t, bx + Math.abs(uz) * t, bz + Math.abs(ux) * t);
    const R = (k: number): Rect => [r[0] + Math.abs(uz) * k, r[1] + Math.abs(ux) * k, r[2] - Math.abs(uz) * k, r[3] - Math.abs(ux) * k];
    this.fine((m) => {
      bevelBox(m, F.red, r[0], y, r[1], r[2], y + h, r[3], 0.015);
      if (o.plants) { const q = R(0.1); m.floor(F.soil, q[0], q[1], q[2], q[3], y + h + 0.006); }
    }, 2);
    const off = o.off ?? 0, [e0, e1] = o.ext ?? [0, 0], cx = ax - uz * off - ux * e0, cz = az + ux * off - uz * e0, dx = bx - uz * off + ux * e1, dz = bz + ux * off + uz * e1;
    this.fine((m) => {
      const e = 0.11;
      bevelBox(m, F.handrail, Math.min(cx, dx) - Math.abs(uz) * e, y + 1.04, Math.min(cz, dz) - Math.abs(ux) * e, Math.max(cx, dx) + Math.abs(uz) * e, y + 1.14, Math.max(cz, dz) + Math.abs(ux) * e, 0.025, '');
      for (const k of [0.76, 0.92]) m.tube(F.rail, [cx, y + k, cz], [dx, y + k, dz], 0.022, 5);
      const n = Math.max(1, Math.round(l / 1.5));
      for (let i = 0; i <= n; i++) { const s = 0.05 + ((l + e0 + e1 - 0.1) * i) / n; m.cbox(F.rail, cx + ux * s, y + h, cz + uz * s, Math.abs(ux) * 0.1 + 0.03, 1.04 - h, Math.abs(uz) * 0.1 + 0.03, 'yY'); }
    });
    if (o.plants) for (let s = 0.25; s < l - 0.2; s += 0.3) this.plant(ax + ux * s - uz * this.rng.range(-0.08, 0.08), y + h, az + uz * s + ux * this.rng.range(-0.08, 0.08), this.rng.range(0.42, 0.58), 13);
    this.walk.solid(r[0], y - 0.6, r[1], r[2], y + 1.6, r[3]);
    this.bakes.block(r[0], y, r[1], r[2], y + h, r[3]);
  }

  /** Leafy indoor plant with smooth, cupped blades on short stems. */
  plant(x: number, y: number, z: number, h: number, n = 9) {
    const r = this.rng, kind = r.int(0, 3), c = [0x4a7a30, 0x78983a, 0x56883e][kind], o = this.o;
    const f: Surf = { c, p: Q.leaf, r: 0.42, e: kind * 0.1 };
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + r.range(-0.3, 0.3), ca = Math.cos(a), sa = Math.sin(a), up = r.next();
      const L = h * r.range(0.55, 0.8), stem = h * (0.3 + 0.5 * up), out = h * (0.1 + 0.2 * (1 - up));
      const bx = x + ca * out, by = y + stem, bz = z + sa * out;
      o.tube({ c: 0x4a6a30, r: 0.6 }, [x, y, z], [bx, by, bz], 0.008, 3);
      const w = L * (kind === 1 ? 0.32 : 0.26), pitch = 0.3 + up * 0.7, roll = r.range(-0.4, 0.4);
      const pt = (u: number, t: number): V3 => {
        const s = u * 2 - 1, ww = w * Math.max(0.03, Math.sin(PI * Math.pow(t, 0.75)) ** 0.8) * s;
        const d = L * t * Math.cos(pitch), lift = L * (t * Math.sin(pitch) - 0.45 * t * t) + Math.abs(s) * w * 0.25 * Math.sin(PI * t) + ww * roll;
        return [bx + ca * d - sa * ww, by + lift, bz + sa * d + ca * ww];
      };
      o.grid(f, 2, 3, pt); o.grid(f, 2, 3, pt, [1, 1], true);
    }
  }

  /** Granite bench with steel ends. Seat faces `rot`. */
  seat(x: number, y: number, z: number, rot: number, len = 1.8, g?: Group) {
    this.sub(x, y, z, rot, (o) => {
      bevelBox(o, F.red, -len / 2 + 0.08, 0.37, -0.24, len / 2 - 0.08, 0.45, 0.24, 0.012, '');
      for (const s of [-1, 1]) bevelBox(o, F.steel, s * len / 2, 0, -0.25, s * (len / 2 - 0.08), 0.46, 0.25, 0.012);
      o.box(F.dark, -len / 2 + 0.08, 0.3, -0.2, len / 2 - 0.08, 0.37, -0.14, 'Y');
    });
    const sw = Math.abs(Math.sin(rot)) > 0.5, hx = sw ? 0.25 : len / 2, hz = sw ? len / 2 : 0.25;
    this.solid(x - hx, y - 0.2, z - hz, x + hx, y + 0.9, z + hz, false); this.bakes.block(x - hx, y, z - hz, x + hx, y + 0.45, z + hz);
    // Hips sit toward the front edge so the shins clear the slab.
    const fx = Math.sin(rot) * 0.1, fz = Math.cos(rot) * 0.1;
    if (g) for (const i of [-1, 1]) g.spots.push({ p: [x + Math.cos(rot) * i * len * 0.27 + fx, y, z - Math.sin(rot) * i * len * 0.27 + fz], h: rot + PI, pose: i > 0 ? 'sitphone' : 'sit', seat: 0.47 });
  }
  /** Low stainless barrier. */
  barrier(ax: number, az: number, bx: number, bz: number, y: number, h = 0.45) {
    const r = norm(ax, az, bx, bz);
    this.fine((o) => { o.box(F.satin, r[0] - 0.03, y, r[1] - 0.03, r[2] + 0.03, y + h, r[3] + 0.03, 'y'); o.tube(F.rail, [ax, y + h + 0.03, az], [bx, y + h + 0.03, bz], 0.03, 6); });
    this.walk.solid(r[0] - 0.05, y - 0.3, r[1] - 0.05, r[2] + 0.05, y + 1.2, r[3] + 0.05);
  }

  /** Hanging sign in a black case with steel end posts. */
  board(uv: UV, x: number, y: number, z: number, w: number, h: number, rot: number, ceil: number, back: UV | null = null) {
    this.sub(x, y, z, rot, (o) => {
      bevelBox(o, F.black, -w / 2, -h / 2 - 0.03, -0.05, w / 2, h / 2 + 0.03, 0.05, 0.012, '');
      o.panel(lit(0.75), 0, 0, 0.054, w, h, 0, uv); if (back) o.panel(lit(0.75), 0, 0, -0.054, w, h, PI, back);
      for (const s of [-1, 1]) o.cyl(F.rail, s * (w / 2 + 0.03), -h / 2 - 0.04, 0, 0.035, Math.max(h + 0.08, ceil - y + h / 2 + 0.04), 6);
    });
  }
  mount(uv: UV, x: number, y: number, z: number, w: number, h: number, rot: number, f: Surf = paper, depth = 0.03, frame: Surf = F.satin) {
    this.sub(x, y, z, rot, (o) => { if (depth) bevelBox(o, frame, -w / 2 - 0.03, -h / 2 - 0.03, 0, w / 2 + 0.03, h / 2 + 0.03, depth, 0.008, 'z'); o.panel(f, 0, 0, depth + 0.006, w, h, 0, uv); });
  }
  /** Artwork panel drawn from the art texture; uv in that texture. */
  art(uv: UV, x: number, y: number, z: number, w: number, h: number, rot: number, e = 0.12) {
    const cx = Math.cos(rot) * w / 2, cz = -Math.sin(rot) * w / 2;
    this.o.quad({ c: 0xffffff, p: Q.art, r: 0.28, e }, [x - cx, y - h / 2, z - cz], [x + cx, y - h / 2, z + cz], [x + cx, y + h / 2, z + cz], [x - cx, y + h / 2, z - cz], uv, 1.5);
  }

  // ---------- vertical circulation ----------
  /**
   * Flight along z. Escalators have solid stainless balustrades unless `glazed`.
   * `under`: lowest floor the space beneath blocks down to.
   */
  flight(cx: number, zLo: number, yLo: number, yHi: number, dir: 1 | -1, spec: LaneSpec[], o: { g?: Group; glazed?: boolean; open?: boolean; cheeks?: boolean; buried?: boolean } = {}): Flight {
    const rise = yHi - yLo, run = rise / SLOPE, flat = 1.3, m = this.o, st = o.buried ? F.clad : F.steel, side = o.buried ? F.clad : F.truss;
    const ws = spec.map((s) => (Array.isArray(s) ? s[1] : s === 's' ? 2.4 : ESC_W)), total = ws.reduce((a, b) => a + b, 0);
    const Z = (s: number) => zLo + dir * s, Y = (s: number) => yLo + rise * Math.max(0, Math.min(1, s / run));
    const lo = dir > 0 ? PI : 0, hi = dir > 0 ? 0 : PI;
    let x = cx - total / 2; const lanes: Lane[] = [];
    spec.forEach((sp, i) => {
      const k = Array.isArray(sp) ? 's' : sp, w = ws[i], lx = x + w / 2; x += w; lanes.push({ x: lx, w, k });
      const esc = k !== 's', inner = esc ? 1.0 : w - 0.16, edge = (w - inner) / 2;
      const ramp: Ramp = { r: norm(lx - inner / 2, Z(-flat), lx + inner / 2, Z(run + flat)), axis: 'z', p0: zLo, y0: yLo, p1: Z(run), y1: yHi, dir: k === 'u' ? 1 : k === 'd' ? -1 : 0, speed: esc ? 0.75 : 0, kind: esc ? 'escalator' : 'stairs', flat };
      this.walk.ramp(ramp);
      const ext = esc ? flat - 0.25 : 0;
      for (let s = -ext; s < run + ext - 0.01; s += 1) {
        const e = Math.min(s + 1, run + ext), a = Y(s), b = Y(e);
        for (const sg of [-1, 1]) this.walk.solid(lx + sg * w / 2, a - 0.6, Z(s), lx + sg * inner / 2, b + 1.1, Z(e));
        if (a - yLo > 0.2) this.walk.solid(lx - w / 2, o.open ? a - 1.2 : yLo, Z(s), lx + w / 2, a - 0.5, Z(e));
      }
      this.fine(() => {
        if (esc) {
          this.escs.push({ ...ramp, width: inner });
          const e0 = -flat + 0.2, e1 = run + flat - 0.2, dep = 1.05;
          const prof = [-flat - 0.7, 0, run, run + flat + 0.7];
          for (let q = 0; q < 3; q++) {
            const a = prof[q], b = prof[q + 1];
            this.slope(F.black, lx - 0.5, lx + 0.5, Z(a), Y(a) - 0.04, Z(b), Y(b) - 0.04);
            if (q !== 1) this.slope(F.tread, lx - w / 2, lx + w / 2, Z(q ? b - 0.7 : a), Y(a) + 0.012, Z(q ? b : a + 0.7), Y(a) + 0.012);
            for (const sg of [-1, 1]) {
              const xi = lx + sg * 0.5, xo = lx + sg * (w / 2), xm = lx + sg * 0.64;
              this.vquad(F.dark, xi, Z(a), Y(a) - 0.05, Y(a) + 0.22, Z(b), Y(b) - 0.05, Y(b) + 0.22, -sg);
              this.slope(st, xi, xm, Z(a), Y(a) + 0.22, Z(b), Y(b) + 0.3);
              this.slope(st, xm, xo, Z(a), Y(a) + 0.3, Z(b), Y(b) + 0.3);
              if (q !== 1) this.vquad(st, xo, Z(a), Y(a) - (q ? dep : 0), Y(a) + 0.3, Z(b), Y(b) - (q ? dep : 0), Y(b) + 0.3, sg);
            }
          }
          // truss
          m.tess = 2.5;
          const s0 = (dep - 0.3) / SLOPE;
          for (const sg of [-1, 1]) {
            const xo = lx + sg * (w / 2);
            this.vquad(side, xo, Z(0), yLo, yLo + 0.3, Z(s0), yLo, Y(s0) + 0.3, sg);
            this.vquad(side, xo, Z(s0), o.buried ? yLo : Y(s0) - dep, Y(s0) + 0.3, Z(run), o.buried ? yLo : yHi - dep, yHi + 0.3, sg);
          }
          this.slope(F.soffit, lx - w / 2, lx + w / 2, Z(s0 + 0.4), Y(s0 + 0.4) - dep, Z(run), yHi - dep, true);
          m.tess = 0;
          for (const sg of [-1, 1]) {
            const xm = lx + sg * 0.64, th = o.glazed ? 0.01 : 0.07;
            const segs: [number, number][] = [[e0, 0], [0, run], [run, e1]];
            for (const [a, b] of segs) {
              if (o.glazed) this.g.quad(F.glass, [xm, Y(a) + 0.3, Z(a)], [xm, Y(b) + 0.3, Z(b)], [xm, Y(b) + 0.95, Z(b)], [xm, Y(a) + 0.95, Z(a)]);
              else {
                m.tess = 3;
                this.vquad(side, xm + sg * th, Z(a), Y(a) + 0.3, Y(a) + 0.95, Z(b), Y(b) + 0.3, Y(b) + 0.95, sg);
                this.vquad({ ...(o.buried ? F.clad : F.satin), c: 0x8c8e90 }, xm - sg * th, Z(a), Y(a) + 0.3, Y(a) + 0.95, Z(b), Y(b) + 0.3, Y(b) + 0.95, -sg);
                m.tess = 0;
                this.slope(st, xm - th, xm + th, Z(a), Y(a) + 0.95, Z(b), Y(b) + 0.95);
              }
            }
            // rounded newel ends
            const R = 0.33, cy = 0.65;
            const nose = (s: number, y: number, sg2: number) => {
              const pts: V3[] = [];
              for (let j = 0; j <= 8; j++) { const an = -PI / 2 + (j / 8) * PI; pts.push([xm, y + cy + Math.sin(an) * R, Z(s + sg2 * Math.cos(an) * R)]); }
              for (let j = 0; j < 8; j++) for (const f2 of [-1, 1]) {
                const xx = xm + f2 * th, c: V3 = [xx, y + cy, Z(s)], p: V3 = [xx, pts[j][1], pts[j][2]], q: V3 = [xx, pts[j + 1][1], pts[j + 1][2]];
                face4(m, st, c, p, q, q, [f2, 0, 0]);
              }
              return pts;
            };
            const n0 = nose(e0, yLo, -1), n1 = nose(e1, yHi, 1).reverse();
            m.pipe(F.rubber, [...n0.slice(2), [xm, yLo + 0.98, Z(-0.1)], [xm, yHi + 0.98, Z(run + 0.1)], ...n1.slice(0, 7)], 0.05, 6);
            m.panel(k === 'u' ? F.green : F.redLamp, xm, yLo + 0.5, Z(e0 - R - 0.01), 0.07, 0.07, lo);
            m.panel(k === 'd' ? F.green : F.redLamp, xm, yHi + 0.5, Z(e1 + R + 0.01), 0.07, 0.07, hi);
            m.panel(st, lx + sg * (0.5 + edge / 2), yLo + 0.15, Z(-flat - 0.7), edge, 0.3, lo);
            m.panel(st, lx + sg * (0.5 + edge / 2), yHi + 0.15, Z(run + flat + 0.7), edge, 0.3, hi);
          }
        } else {
          const n = Math.round(rise / 0.165), ds = run / n, dy = rise / n;
          for (let j = 0; j < n; j++) {
            const za = Z(j * ds), zb = Z((j + 1) * ds), y = yLo + (j + 1) * dy;
            m.floor(F.step, lx - w / 2, Math.min(za, zb), lx + w / 2, Math.max(za, zb), y);
            const zn = Z(j * ds + 0.05);
            m.floor(j % 12 === 0 || j === n - 1 ? { c: 0xc8a020, r: 0.5 } : F.dark, lx - w / 2 + 0.1, Math.min(za, zn), lx + w / 2 - 0.1, Math.max(za, zn), y + 0.005);
            m.panel(F.riser, lx, y - dy / 2, za, w, dy, lo);
          }
          m.tess = 2.5;
          for (const sg of [-1, 1]) {
            const xo = lx + sg * w / 2, xi = xo - sg * 0.1, cheek = o.cheeks ? F.enamel : F.red;
            this.vquad(cheek, xo, Z(0), yLo, yLo + 0.75, Z(run), o.buried ? yLo : yHi - 0.45, yHi + 0.75, sg);
            this.vquad(F.red, xi, Z(0), yLo, yLo + 0.75, Z(run), yHi, yHi + 0.75, -sg);
            this.slope(F.red, xi, xo, Z(0), yLo + 0.75, Z(run), yHi + 0.75);
            m.panel(F.red, (xi + xo) / 2, yLo + 0.375, Z(0), 0.1, 0.75, lo); m.panel(F.red, (xi + xo) / 2, yHi + 0.375, Z(run), 0.1, 0.75, hi);
            const xr = xo - sg * 0.05;
            m.tube(F.rail, [xr, yLo + 1.0, Z(0)], [xr, yHi + 1.0, Z(run)], 0.03, 6);
            for (let j = 0; j <= 6; j++) { const s = 0.1 + ((run - 0.2) * j) / 6; m.cyl(F.rail, xr, Y(s) + 0.75, Z(s), 0.02, 0.25, 4); }
          }
          if (w > 2.2) {
            m.tube(F.rail, [lx, yLo + 0.95, Z(0)], [lx, yHi + 0.95, Z(run)], 0.03, 6);
            for (let j = 0; j <= 5; j++) m.cyl(F.rail, lx, Y((run * j) / 5), Z((run * j) / 5), 0.025, 0.95, 5);
          }
          if (!o.buried) this.slope(F.enamel, lx - w / 2, lx + w / 2, Z(0.8), Y(0.8) - 0.45, Z(run), yHi - 0.45, true);
        }
      });
      if (!o.open && !esc) this.bakes.block(lx - w / 2, yLo, Math.min(Z(2), Z(5)), lx + w / 2, yLo + 1, Math.max(Z(2), Z(5)));
      if (o.g) {
        const ox = esc ? (k === 'u' ? -0.2 : 0.2) * dir : 0;
        const pts: V3[] = [[lx + ox, yLo, Z(-flat)], [lx + ox, yLo, Z(0)], [lx + ox, yHi, Z(run)], [lx + ox, yHi, Z(run + flat)]];
        o.g.paths.push({ pts: k === 'd' ? pts.reverse() : pts, width: esc ? 0.2 : w - 0.8, kind: esc ? 'escalator' : 'stairs', both: !esc, speed: esc ? 0.75 : 0.7 });
      }
    });
    return { r: norm(cx - total / 2, zLo, cx + total / 2, Z(run)), lanes, zLo, zHi: Z(run), yLo, yHi, dir, run, Z, Y };
  }

  /** Walls lining an opening between a ceiling and the floor above. */
  lining(h: Rect, a: number, b: number, sides = 'xXzZ', f: Surf = F.enamel) {
    const [x0, z0, x1, z1] = h;
    if (sides.includes('x')) this.o.wall(f, x0, z1, x0, z0, a, b);
    if (sides.includes('X')) this.o.wall(f, x1, z0, x1, z1, a, b);
    if (sides.includes('z')) this.o.wall(f, x0, z0, x1, z0, a, b);
    if (sides.includes('Z')) this.o.wall(f, x1, z1, x0, z1, a, b);
  }
}

/** Part of a flight's footprint between run distances a and b. */
export const span = (f: Flight, a: number, b: number, grow = 0): Rect => norm(f.r[0] - grow, f.Z(a), f.r[2] + grow, f.Z(b));
