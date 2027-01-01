/** Construction context for a station: geometry buckets, bake, walking model, moving parts. */
import { Baker } from './bake';
import { MeshBuf, P, type Surf, type V3 } from './mesh';
import { Atlas, fill, text, wheel, type UV } from './atlas';
import { WalkModel, type Frame, type Ramp, type Rect } from '../walk';
import { DOORS, consist } from './stock';
import { trackWall } from './tunnel';
import { board, dirSign, nameSign, routeHeader, smallHeader, type Platform, type Row } from './signs';

export const M = {
  floor: { c: 0xa9a7a2, p: P.terrazzo, r: 0.08 }, darkFloor: { c: 0x1e2023, p: P.striped, r: 0.14 }, whiteFloor: { c: 0xcfc8b8, p: P.striped, r: 0.14 },
  granite: { c: 0xaeaba5, p: P.granite, r: 0.3 }, wall: { c: 0xa8abac, p: P.panel, r: 0.28, m: 0.35 }, lightWall: { c: 0xc4c6c6, p: P.panel, r: 0.35, m: 0.1 },
  ceil: { c: 0xa8aaaa, p: P.metalCeil, r: 0.36, m: 0.65 }, soffit: { c: 0xb4b6b6, p: P.flat, r: 0.3, m: 0.3 },
  steel: { c: 0xc3c7ca, p: P.brushed, r: 0.3, m: 1 }, chrome: { c: 0xd8dadc, r: 0.12, m: 1 }, darkMetal: { c: 0x3a3d42, p: P.brushed, r: 0.38, m: 0.7 },
  black: { c: 0x17181a, r: 0.5 }, rubber: { c: 0x141414, r: 0.4 }, concrete: { c: 0x6d6a66, p: P.concrete, r: 0.9 }, skirt: { c: 0x2a2b2d, r: 0.4 },
  tactile: { c: 0x8f9090, p: P.tactile, r: 0.4, m: 0.4 }, tread: { c: 0x6c7074, p: P.tread, r: 0.4, m: 0.8 }, slats: { c: 0xa9b0b2, p: P.slats, r: 0.3, m: 0.5 },
  frit: { c: 0x7f8a8c, p: P.stripe, r: 0.3 }, frost: { c: 0xa9c4bd, r: 0.3, m: 0.1 }, red: { c: 0x9c2f26, r: 0.25 }, green: { c: 0x2c8a4a, r: 0.3 },
  lamp: { c: 0xfff3e2, p: P.glow, e: 5 }, strip: { c: 0xf4f6ff, p: P.glow, e: 3.2 }, cool: { c: 0xbfe0ff, p: P.glow, e: 2.2 }, greenLamp: { c: 0x30e080, p: P.glow, e: 2.5 }, redLamp: { c: 0xff3020, p: P.glow, e: 2.5 },
  glass: { c: 0x2a3a3c, r: 0.05, e: 0.16 * 8 }, glassTint: { c: 0x35504a, r: 0.05, e: 0.3 * 8 },
} satisfies Record<string, Surf>;
export const lit = (e = 0.75): Surf => ({ c: 0xffffff, p: P.sign, r: 0.35, e });
export const paper: Surf = { c: 0xffffff, p: P.sign, r: 0.45 };

/** Fare gate cabinet centred on the origin of the current frame, running along z. `go` lights each end ([-z, +z]) green or red. */
function gateCabinet(o: MeshBuf, go: [boolean, boolean], prio: boolean, A: Atlas) {
  const W = 0.13, L = 0.9, SH = 0.74, TOP = 1.08, RUN = 0.5;
  const body: Surf = { c: 0xc8cacc, r: 0.3, m: 0.8 }, seam: Surf = { c: 0x3a3c3e, r: 0.5 }, bezel: Surf = { c: 0x24272b, r: 0.3, m: 0.2 };
  // Height of the rounded shoulder at distance d from the end.
  const arc = (t: number): [number, number] => [L - RUN * (1 - Math.cos((t * Math.PI) / 2)), SH + (TOP - SH) * Math.sin((t * Math.PI) / 2)];
  const half: [number, number][] = [[L, 0.06], [L, SH]];
  for (let i = 1; i <= 8; i++) half.push(arc(i / 8));
  const prof: [number, number][] = [...half, ...[...half].reverse().map(([z, y]) => [-z, y] as [number, number])];
  // Chamfered side edges catch a line of light.
  const E = 0.018, inset = prof.map(([z, y]): [number, number] => [z * (1 - E / L), y - E * Math.min(1, y / SH)]);
  o.at(0, 0, 0, -Math.PI / 2, () => {
    o.extrude(body, prof, -W + E, W - E);
    o.extrude(body, inset, -W, W, { caps: true });
    for (let i = 0; i < prof.length - 1; i++) for (const s of [-1, 1]) {
      const [p, q, u, v] = [prof[i], prof[i + 1], inset[i], inset[i + 1]];
      const A: V3 = [p[0], p[1], s * (W - E)], Bq: V3 = [q[0], q[1], s * (W - E)], Cq: V3 = [v[0], v[1], s * W], D: V3 = [u[0], u[1], s * W];
      if (s > 0) o.quad(body, A, Bq, Cq, D); else o.quad(body, Bq, A, D, Cq);
    }
  });
  o.box(M.black, -W + 0.015, 0, -L + 0.01, W - 0.015, 0.07, L - 0.01, 'y');
  // Patch on the shoulder between arc parameters t0..t1, half width hw, lifted off the skin.
  const patch = (f: Surf, t0: number, t1: number, hw: number, lift: number, n = 3) => {
    for (let i = 0; i < n; i++) {
      const at = (t: number, x: number): V3 => { const [z, y] = arc(t), a = (t * Math.PI) / 2; return [x, y + Math.sin(a) * lift, z + Math.cos(a) * lift]; };
      const a = t0 + ((t1 - t0) * i) / n, b = t0 + ((t1 - t0) * (i + 1)) / n;
      o.quad(f, at(a, -hw), at(a, hw), at(b, hw), at(b, -hw));
    }
  };
  for (const s of [-1, 1]) o.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => {
    const ok = go[s > 0 ? 1 : 0], lamp: Surf = ok ? { c: 0x20ff70, p: P.glow, e: 5 } : { c: 0xff2010, p: P.glow, e: 5.5 };
    patch(bezel, 0.02, 0.92, 0.105, 0.006, 6);
    // indicator: a small chevron or bar low on the shoulder
    const on = (t: number, x: number, lift = 0.011): V3 => { const [z, y] = arc(t), a = (t * Math.PI) / 2; return [x, y + Math.sin(a) * lift, z + Math.cos(a) * lift]; };
    if (ok) {
      // Two smooth strokes meeting in a chevron that points up the shoulder.
      for (const e of [-1, 1]) {
        const q = [on(0.1, e * 0.05), on(0.1, e * 0.028), on(0.17, 0), on(0.205, 0)];
        if (e < 0) o.quad(lamp, q[0], q[1], q[2], q[3]); else o.quad(lamp, q[1], q[0], q[3], q[2]);
      }
    } else patch(lamp, 0.12, 0.16, 0.055, 0.011, 1);
    patch({ c: 0x9cc4e8, p: P.glow, e: 0.8 }, 0.44, 0.58, 0.055, 0.011, 2);
    patch({ c: 0x2a4c9a, r: 0.3 }, 0.7, 0.88, 0.075, 0.011, 2);
    patch({ c: 0xd8e8ff, p: P.glow, e: 0.7 }, 0.77, 0.81, 0.03, 0.014, 1);
    // access door on the end face
    o.panel(seam, 0, 0.4, L + 0.003, 0.19, 0.56, 0);
    o.panel(body, 0, 0.4, L + 0.006, 0.176, 0.546, 0);
    if (prio) o.panel(lit(0.25), 0, 0.41, L + 0.01, 0.17, 0.5, 0, A.add('gateprio', 48, 140, (g, w, h) => {
      fill(g, '#1d3f8c', 0, 0, w, h); text(g, 'Priority', w / 2, 14, 11, '#fff', { a: 'center', max: w - 6 }); text(g, 'Use', w / 2, 27, 11, '#fff', { a: 'center' });
      wheel(g, w / 2, 62, 34);
      g.fillStyle = '#e88aa8'; g.beginPath(); g.moveTo(24, 124); g.bezierCurveTo(2, 106, 10, 90, 24, 102); g.bezierCurveTo(38, 90, 46, 106, 24, 124); g.fill();
    }));
    else o.panel(seam, 0.06, 0.45, L + 0.009, 0.015, 0.03, 0);
  });
  for (const s of [-1, 1]) {
    const x = s * (W + 0.003), rot = (s * Math.PI) / 2;
    o.panel(M.black, x, 0.72, 0, 0.07, 0.62, rot);
    for (const e of [-1, 1]) {
      o.panel(seam, x, 0.42, e * 0.45, 0.56, 0.6, rot); o.panel(body, x + s * 0.003, 0.42, e * 0.45, 0.548, 0.588, rot);
      o.panel(M.black, x + s * 0.006, 0.2, e * 0.45, 0.3, 0.035, rot);
      for (const h of [0.3, 0.62]) o.panel(M.black, x + s * 0.006, h, e * 0.66, 0.04, 0.025, rot);
    }
  }
}

export interface Face { plat: Platform; route: string; side: number; x: number; y: number; level: string; doors: number[]; psdX: number; screen: ReturnType<Atlas['slot']>; dirZ: number; half: number; /** Route that terminates here, whose riders this turnback face receives. */ accepts?: string }
/** `axis` 'z': the row runs along z and passengers pass along x. */
export interface Gate { x: number; y: number; z: number; w: number; open: number; hold: number; into: number; axis?: 'x' | 'z' }
export interface Esc extends Ramp { width: number }
/** A lift or transfer. With `part`, `to` is in that part's frame. With `auto`, walking within that radius triggers it. */
export interface Mover { kind: 'lift' | 'link'; id: string; label: string; at: V3; to?: { p: V3; h: number }; out?: string; part?: string; auto?: number }
export interface Spot { p: V3; h: number; pose: string; seat?: number }
export interface Path { pts: V3[]; width: number; kind?: 'walk' | 'stairs' | 'escalator'; both?: boolean; speed?: number }
export interface Group { id: string; level: string; share: number; spots: Spot[]; paths: Path[]; areas: { r: Rect; y: number }[]; style?: string }

export class Build {
  readonly bakes = new Baker();
  readonly chunks = new Map<string, { o: MeshBuf; g: MeshBuf }>();
  o!: MeshBuf; g!: MeshBuf;
  readonly walk: WalkModel;
  faces: Face[] = []; gates: Gate[] = []; escs: Esc[] = []; movers: Mover[] = []; groups: Group[] = [];
  zone = -1;
  constructor(readonly f: Frame, readonly atlas: Atlas, readonly tess = 1.0) { this.walk = new WalkModel(f); this.bakes.source = this; }

  chunk(name: string) {
    let c = this.chunks.get(name);
    if (!c) { c = { o: new MeshBuf(), g: new MeshBuf() }; c.o.tess = this.tess; this.chunks.set(name, c); }
    this.o = c.o; this.g = c.g;
  }

  /** Horizontal slab with rectangular holes. */
  slab(f: Surf, x0: number, z0: number, x1: number, z1: number, y: number, holes: Rect[] = [], down = false, uvAt?: [number, number]) {
    const xs = new Set([x0, x1]), zs = new Set([z0, z1]);
    const hs = holes.filter((h) => h[0] < x1 && h[2] > x0 && h[1] < z1 && h[3] > z0);
    for (const h of hs) { xs.add(Math.max(x0, h[0])).add(Math.min(x1, h[2])); zs.add(Math.max(z0, h[1])).add(Math.min(z1, h[3])); }
    const X = [...xs].sort((a, b) => a - b), Z = [...zs].sort((a, b) => a - b);
    for (let j = 0; j < Z.length - 1; j++) {
      let start = -1;
      const cz = (Z[j] + Z[j + 1]) / 2;
      for (let i = 0; i <= X.length - 1; i++) {
        const cx = i < X.length - 1 ? (X[i] + X[i + 1]) / 2 : 0;
        const solid = i < X.length - 1 && !hs.some((h) => cx > h[0] && cx < h[2] && cz > h[1] && cz < h[3]);
        if (solid && start < 0) start = i;
        if (!solid && start >= 0) {
          const a = X[start], b = X[i], c = Z[j], d = Z[j + 1];
          if (uvAt) this.o.quad(f, [a, y, d], [b, y, d], [b, y, c], [a, y, c], [a - uvAt[0], d - uvAt[1], b - uvAt[0], c - uvAt[1]]);
          else this.o.floor(f, a, c, b, d, y, down);
          start = -1;
        }
      }
    }
  }

  /** Solid partition with an inward-facing panel wall, skirting and occluder. Faces toward (ax→bx left side normal). */
  wallRun(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, f: Surf = M.wall, solid = true) {
    this.o.wall(f, ax, az, bx, bz, y0, y1);
    const l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l;
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    if (x1 - x0 < 0.01 || z1 - z0 < 0.01) {
      const t = this.o.tess; this.o.tess = 4;
      this.o.box(M.skirt, x0, y0, z0, x1 + nx * 0.015, y0 + 0.12, z1 + nz * 0.015); this.o.tess = t;
      const e: [number, number, number, number] = [Math.min(x0, x1 - nx * 0.5), Math.min(z0, z1 - nz * 0.5), Math.max(x1, x0 - nx * 0.5), Math.max(z1, z0 - nz * 0.5)];
      if (solid) { this.walk.solid(e[0], y0, e[1], e[2], y0 + 2.5, e[3]); if (this.bakes.contrast) this.bakes.block(e[0], y0 - 0.2, e[1], e[2], y1 + 0.2, e[3]); }
    }
  }
  /** Four inward walls of a room, less openings given as [from,to] per side. */
  room(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, open: Partial<Record<'n' | 's' | 'e' | 'w', [number, number, number?][]>> = {}, f: Surf = M.wall) {
    const side = (k: 'n' | 's' | 'e' | 'w', a: number, b: number, run: (p: number, q: number, lo: number, hi: number, solid: boolean) => void) => {
      let p = a;
      for (const [s, e, top] of [...(open[k] ?? [])].sort((u, v) => u[0] - v[0])) {
        if (s > p + 0.01) run(p, s, y0, y1, true);
        if (top !== undefined && y0 + top < y1) run(s, e, y0 + top, y1, false);
        p = e;
      }
      if (b > p + 0.01) run(p, b, y0, y1, true);
    };
    side('n', x0, x1, (p, q, lo, hi, s) => (s ? this.wallRun(p, z0, q, z0, lo, hi, f) : this.o.wall(f, p, z0, q, z0, lo, hi)));
    side('s', x0, x1, (p, q, lo, hi, s) => (s ? this.wallRun(q, z1, p, z1, lo, hi, f) : this.o.wall(f, q, z1, p, z1, lo, hi)));
    side('w', z0, z1, (p, q, lo, hi, s) => (s ? this.wallRun(x0, q, x0, p, lo, hi, f) : this.o.wall(f, x0, q, x0, p, lo, hi)));
    side('e', z0, z1, (p, q, lo, hi, s) => (s ? this.wallRun(x1, p, x1, q, lo, hi, f) : this.o.wall(f, x1, p, x1, q, lo, hi)));
  }

  column(x: number, y: number, z: number, w: number, d: number, h: number, f: Surf = M.granite) {
    this.o.cbox(f, x, y + 0.15, z, w, h - 0.15, d, 'yY'); this.o.cbox(M.skirt, x, y, z, w + 0.02, 0.15, d + 0.02);
    this.walk.solid(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2); this.bakes.block(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2);
  }
  block(f: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    this.o.box(f, x0, y0, z0, x1, y1, z1, 'y'); this.walk.solid(x0, y0, z0, x1, y1, z1); this.bakes.block(x0, y0, z0, x1, y1, z1);
  }

  downlight(x: number, y: number, z: number, power = 2.2, range = 8, color: V3 = [1, 0.95, 0.88]) {
    this.o.disc(M.steel, x, y - 0.006, z, 0.15, 10, true, 0.1); this.o.disc(M.lamp, x, y - 0.01, z, 0.1, 10, true);
    this.bakes.light(this.zone, [x, y - 0.3, z], null, power, color, range);
  }
  diffuser(x: number, y: number, z: number) {
    this.o.disc(M.black, x, y - 0.005, z, 0.3, 12, true); for (const r of [0.32, 0.22, 0.13]) this.o.disc(M.soffit, x, y - 0.012, z, r, 12, true, r - 0.05);
  }
  lights(x0: number, z0: number, x1: number, z1: number, y: number, sx = 4, sz = 4, power = 2.0) {
    const nx = Math.max(1, Math.round((x1 - x0) / sx)), nz = Math.max(1, Math.round((z1 - z0) / sz));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = x0 + ((i + 0.5) * (x1 - x0)) / nx, z = z0 + ((j + 0.5) * (z1 - z0)) / nz;
      this.downlight(x, y, z, power);
      if ((i + j) % 3 === 1 && sx > 3) this.diffuser(x + (x1 - x0) / nx / 2 - 0.4 > x1 - 0.5 ? x - 1 : x + 1.1, y, z + 0.6);
    }
  }
  // ---------- signage ----------
  /** Hanging double-sided sign. rot 0: front faces +Z. */
  hang(uv: UV, x: number, y: number, z: number, w: number, h: number, rot: number, ceil: number, back: UV | null = uv) {
    this.o.at(x, y, z, rot, () => {
      const t = this.o.tess; this.o.tess = 0;
      this.o.box(M.black, -w / 2 - 0.02, -h / 2 - 0.02, -0.03, w / 2 + 0.02, h / 2 + 0.02, 0.03);
      this.o.panel(lit(), 0, 0, 0.035, w, h, 0, uv); if (back) this.o.panel(lit(), 0, 0, -0.035, w, h, Math.PI, back);
      for (const s of [-0.35, 0.35]) if (ceil > y + h / 2) this.o.box(M.black, s * w - 0.012, h / 2, -0.012, s * w + 0.012, ceil - y, 0.012, 'yY');
      this.o.tess = t;
    });
  }
  sign(rows: Row[], x: number, y: number, z: number, rot: number, ceil: number, back?: Row[], w = 1.9) {
    const h = (w * (rows.length * 34 + 12)) / 384;
    this.hang(dirSign(this.atlas, rows), x, y + h / 2, z, w, h, rot, ceil, back && back.length === rows.length ? dirSign(this.atlas, back) : back ? dirSign(this.atlas, back) : null);
  }
  onWall(uv: UV, x: number, y: number, z: number, w: number, h: number, rot: number, f: Surf = paper, depth = 0.03) {
    this.o.at(x, y, z, rot, () => { const t = this.o.tess; this.o.tess = 0; if (depth) this.o.box(M.darkMetal, -w / 2 - 0.03, -h / 2 - 0.03, 0, w / 2 + 0.03, h / 2 + 0.03, depth, 'z'); this.o.panel(f, 0, 0, depth + 0.004, w, h, 0, uv); this.o.tess = t; });
  }
  /** Free-standing triple information board. */
  stand(x: number, y: number, z: number, rot: number, header = true) {
    const A = this.atlas;
    this.o.at(x, y, z, rot, () => {
      const t = this.o.tess; this.o.tess = 0;
      const P3: [number, number, UV][] = [[-1.05, 0.7, board(A, 'info')], [0, 1.25, board(A, 'map')], [1.05, 0.7, board(A, 'ad1')]];
      for (const [c, w, uv] of P3) {
        this.o.box(M.darkMetal, c - w / 2 - 0.05, 0.75, -0.06, c + w / 2 + 0.05, 2.15, 0.06);
        this.o.panel(lit(0.6), c, 1.45, 0.065, w, 1.3, 0, uv); this.o.box(M.darkMetal, c - 0.03, 0, -0.03, c + 0.03, 0.75, 0.03);
      }
      if (header) { this.o.box(M.black, -0.75, 2.2, -0.04, 0.75, 2.55, 0.04); this.o.panel(lit(), 0, 2.375, 0.045, 1.5, 0.3, 0, board(A, 'wayout')); }
      this.o.tess = t;
    });
    const sw = Math.abs(Math.sin(rot)) > 0.5, hx = sw ? 0.1 : 1.45, hz = sw ? 1.45 : 0.1;
    this.walk.solid(x - hx, y, z - hz, x + hx, y + 2, z + hz);
  }
  bench(x: number, y: number, z: number, rot: number, grp?: Group) {
    this.o.at(x, y, z, rot, () => {
      const t = this.o.tess; this.o.tess = 0;
      this.o.box(M.darkMetal, -0.9, 0.3, -0.04, 0.9, 0.36, 0.04);
      for (const s of [-0.7, 0.7]) this.o.box(M.darkMetal, s - 0.03, 0, -0.2, s + 0.03, 0.32, 0.2);
      for (let i = -1; i <= 1; i++) { this.o.box(M.steel, i * 0.6 - 0.26, 0.4, -0.22, i * 0.6 + 0.26, 0.44, 0.24); this.o.quad(M.steel, [i * 0.6 - 0.26, 0.44, -0.2], [i * 0.6 + 0.26, 0.44, -0.2], [i * 0.6 + 0.26, 0.88, -0.3], [i * 0.6 - 0.26, 0.88, -0.3]); this.o.quad(M.steel, [i * 0.6 + 0.26, 0.44, -0.23], [i * 0.6 - 0.26, 0.44, -0.23], [i * 0.6 - 0.26, 0.88, -0.33], [i * 0.6 + 0.26, 0.88, -0.33]); }
      this.o.tess = t;
    });
    const sw = Math.abs(Math.sin(rot)) > 0.5, hx = sw ? 0.28 : 0.85, hz = sw ? 0.85 : 0.28;
    this.walk.solid(x - hx, y - 0.2, z - hz, x + hx, y + 0.9, z + hz);
    if (grp) for (const i of [-1, 1]) grp.spots.push({ p: [x + Math.cos(rot) * i * 0.6, y, z - Math.sin(rot) * i * 0.6], h: rot + Math.PI, pose: 'sit', seat: 0.44 });
  }
  /** Recessed stainless hose reel cabinet with a small red marker. */
  hoseReel(x: number, y: number, z: number, rot: number) {
    this.sub(x, y, z, rot, (o) => {
      o.box(M.darkMetal, -0.42, 0.55, 0, 0.42, 1.65, 0.02, 'z'); o.box(M.steel, -0.4, 0.57, 0.02, 0.4, 1.63, 0.035, 'z');
      o.box(M.chrome, 0.28, 1.0, 0.035, 0.31, 1.2, 0.06);
      o.panel(paper, 0, 1.42, 0.04, 0.5, 0.16, 0, board(this.atlas, 'hydrant'));
    });
  }
  /** Flat strip decal slightly proud of the floor. */
  decal(f: Surf, x0: number, z0: number, x1: number, z1: number, y: number, lift = 0.005) {
    if (x0 > x1) [x0, x1] = [x1, x0]; if (z0 > z1) [z0, z1] = [z1, z0];
    this.o.floor(f, x0, z0, x1, z1, y + lift);
  }
  /** Frame-aligned panel helper: run fn in a sub-frame with tessellation off. */
  sub(x: number, y: number, z: number, rot: number, fn: (o: MeshBuf) => void) { const t = this.o.tess; this.o.tess = 0; this.o.at(x, y, z, rot, () => fn(this.o)); this.o.tess = t; }

  /** Glass balustrade along an axis-aligned segment. */
  rail(ax: number, az: number, bx: number, bz: number, y: number, kind: 'glass' | 'frost' | 'steel' = 'glass') {
    const l = Math.hypot(bx - ax, bz - az), t = this.o.tess; this.o.tess = 3;
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    this.o.box(M.steel, x0 - 0.04, y, z0 - 0.04, x1 + 0.04, y + 0.12, z1 + 0.04);
    this.o.tess = 0;
    this.o.tube(M.chrome, [ax, y + 1.1, az], [bx, y + 1.1, bz], 0.03, 6);
    if (kind === 'glass') this.g.wall(M.glass, ax, az, bx, bz, y + 0.12, y + 1.07);
    else if (kind === 'frost') { this.o.box(M.frost, x0 - 0.01, y + 0.12, z0 - 0.01, x1 + 0.01, y + 1.05, z1 + 0.01); }
    const n = Math.max(1, Math.round(l / 1.8));
    for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; this.o.box(M.steel, x - 0.025, y, z - 0.025, x + 0.025, y + 1.08, z + 0.025, 'yY'); }
    this.o.tess = t;
    this.walk.solid(x0 - 0.05, y - 0.5, z0 - 0.05, x1 + 0.05, y + 1.5, z1 + 0.05);
  }

  // ---------- vertical circulation ----------
  /**
   * A bank running along z from the lower landing `zLo` to the upper landing `zHi`.
   * lanes: 'u' up escalator, 'd' down escalator, 's' stairs. Returns the occupied rect.
   */
  bank(cx: number, zLo: number, yLo: number, yHi: number, dir: 1 | -1, lanes: ('u' | 'd' | 's')[], grp?: Group): Rect {
    const rise = yHi - yLo, run = rise / 0.6, flat = 1.3, LW = 1.7;
    const widths = lanes.map((k) => (k === 's' ? 2.6 : LW)), total = widths.reduce((a, b) => a + b, 0);
    let x = cx - total / 2;
    const zHi = zLo + dir * run, t0 = this.o.tess;
    // profile: s along run from lower end
    const Z = (s: number) => zLo + dir * s;
    const Y = (s: number) => yLo + rise * Math.max(0, Math.min(1, s / run));
    lanes.forEach((k, i) => {
      const w = widths[i], lx = x + w / 2; x += w;
      const esc = k !== 's', inner = esc ? 1.0 : w - 0.2;
      const r: Rect = [lx - inner / 2, Math.min(Z(-flat), Z(run + flat)), lx + inner / 2, Math.max(Z(-flat), Z(run + flat))];
      const ramp: Ramp = { r, axis: 'z', p0: zLo, y0: yLo, p1: zHi, y1: yHi, dir: k === 'u' ? 1 : k === 'd' ? -1 : 0, speed: esc ? 0.75 : 0, kind: esc ? 'escalator' : 'stairs', flat };
      this.walk.ramp(ramp);
      this.o.tess = 0;
      // side enclosures, stepped so that they only block beside the ramp
      const edge = (w - inner) / 2;
      for (let s = -flat + (esc ? 0.2 : 1.3); s < run + (esc ? flat - 0.2 : 0); s += 1.2) {
        const e = Math.min(s + 1.2, run + (esc ? flat - 0.2 : 0)), lo = Math.min(Y(s), Y(e)), hi = Math.max(Y(s), Y(e));
        this.walk.solid(lx - w / 2, lo - 0.6, Z(s), lx - w / 2 + edge, hi + 1.1, Z(e));
        this.walk.solid(lx + w / 2 - edge, lo - 0.6, Z(s), lx + w / 2, hi + 1.1, Z(e));
        if (lo - yLo > 0.3) this.walk.solid(lx - w / 2, yLo, Z(s), lx + w / 2, lo - 0.5, Z(e));
      }
      if (esc) {
        this.escs.push({ ...ramp, width: inner });
        // truss and decking
        const prof = [-flat - 0.6, 0, run, run + flat + 0.6];
        for (let q = 0; q < 3; q++) {
          const a = prof[q], b = prof[q + 1];
          for (const sgn of [-1, 1]) {
            const xi = lx + sgn * (inner / 2), xo = lx + sgn * (w / 2), xm = lx + sgn * (w / 2 - 0.2);
            this.slope(M.steel, lx + sgn * inner / 2, xm, Z(a), Y(a) + 0.25, Z(b), Y(b) + 0.25);
            this.slope(M.steel, xm, xo, Z(a), Y(a) + 0.25, Z(b), Y(b) + 0.25);
            this.vquad(M.steel, xi, Z(a), Y(a) - 0.05, Y(a) + 0.25, Z(b), Y(b) - 0.05, Y(b) + 0.25, -sgn);
            const da = Math.max(yLo - 0.8, Y(a) - 1.1), db = Math.max(yLo - 0.8, Y(b) - 1.1);
            this.o.tess = 2; this.vquad(M.steel, xo, Z(a), da, Y(a) + 0.25, Z(b), db, Y(b) + 0.25, sgn); this.o.tess = 0;
            if (q === 1) this.g.quad(M.glass, [xm, Y(a) + 0.25, Z(a)], [xm, Y(b) + 0.25, Z(b)], [xm, Y(b) + 0.98, Z(b)], [xm, Y(a) + 0.98, Z(a)]);
          }
          this.slope(M.black, lx - inner / 2, lx + inner / 2, Z(a), Y(a) - 0.04, Z(b), Y(b) - 0.04);
          if (q !== 1) this.slope(M.tread, lx - inner / 2, lx + inner / 2, Z(q === 0 ? a : b - 0.6), Y(a) + 0.012, Z(q === 0 ? a + 0.6 : b), Y(a) + 0.012);
          if (q === 1) this.slope(M.soffit, lx - w / 2, lx + w / 2, Z(1.9), Y(1.9) - 1.1, Z(b), Y(b) - 1.1, true);
        }
        for (const sgn of [-1, 1]) {
          const xm = lx + sgn * (w / 2 - 0.2), e0 = -flat + 0.15, e1 = run + flat - 0.15;
          this.g.wall(M.glass, xm, Z(e0), xm, Z(0), yLo + 0.25, yLo + 0.98); this.g.wall(M.glass, xm, Z(run), xm, Z(e1), yHi + 0.25, yHi + 0.98);
          const pts: V3[] = [];
          const arc = (s: number, y: number, sg: number, rev: boolean) => { const out: V3[] = []; for (let j = 0; j <= 5; j++) { const an = (j / 5) * Math.PI; out.push([xm, y + 0.68 - Math.cos(an) * 0.3, Z(s + sg * Math.sin(an) * 0.32)]); } return rev ? out.reverse() : out; };
          pts.push(...arc(e0, yLo, -1, false), [xm, yLo + 0.98, Z(-0.1)], [xm, yHi + 0.98, Z(run + 0.1)], ...arc(e1, yHi, 1, true));
          this.o.pipe(M.rubber, pts, 0.045, 5);
          for (const [s, y] of [[-flat - 0.6, yLo], [run + flat + 0.6, yHi]]) this.o.panel(M.steel, lx + sgn * (w - edge) / 2, y + 0.125, Z(s), edge, 0.25, (s < 0) === (dir > 0) ? Math.PI : 0);
          this.o.panel(k === 'u' ? M.greenLamp : M.redLamp, xm, yLo + 0.15, Z(-flat - 0.61), 0.12, 0.08, dir > 0 ? Math.PI : 0);
          this.o.panel(k === 'd' ? M.greenLamp : M.redLamp, xm, yHi + 0.15, Z(run + flat + 0.61), 0.12, 0.08, dir > 0 ? 0 : Math.PI);
        }
      } else {
        const n = Math.round(rise / 0.16), ds = run / n, dy = rise / n;
        for (let j = 0; j < n; j++) {
          const za = Z(j * ds), zb = Z((j + 1) * ds), y = yLo + (j + 1) * dy;
          this.o.floor({ c: 0x8f8e8a, p: P.granite, r: 0.45 }, lx - w / 2, Math.min(za, zb), lx + w / 2, Math.max(za, zb), y);
          this.o.floor(M.skirt, lx - w / 2 + 0.1, Math.min(za, Z(j * ds + 0.05)), lx + w / 2 - 0.1, Math.max(za, Z(j * ds + 0.05)), y + 0.004);
          this.o.panel({ c: 0x6f6e6b, r: 0.6 }, lx, y - dy / 2, za, w, dy, dir > 0 ? Math.PI : 0);
        }
        this.o.tess = 2;
        for (const sgn of [-1, 1]) {
          const xo = lx + sgn * w / 2;
          this.vquad(M.frost, xo - sgn * 0.05, Z(0), yLo, yLo + 1.05, Z(run), yHi, yHi + 1.05, sgn);
          this.vquad(M.frost, xo - sgn * 0.08, Z(0), yLo, yLo + 1.05, Z(run), yHi, yHi + 1.05, -sgn);
          this.vquad(M.soffit, xo, Z(0), yLo, yLo + 0.1, Z(run), yHi - 0.4, yHi + 0.1, sgn);
          this.o.tube(M.chrome, [xo - sgn * 0.12, yLo + 1.05, Z(0)], [xo - sgn * 0.12, yHi + 1.05, Z(run)], 0.03, 6);
        }
        this.o.tube(M.chrome, [lx, yLo + 0.95, Z(0)], [lx, yHi + 0.95, Z(run)], 0.03, 6);
        for (let j = 0; j <= 4; j++) this.o.cyl(M.chrome, lx, Y((run * j) / 4), Z((run * j) / 4), 0.025, 0.95, 5);
        this.slope(M.soffit, lx - w / 2, lx + w / 2, Z(0.7), yLo, Z(run), yHi - 0.4, true);
      }
      this.o.tess = t0;
      this.bakes.block(lx - w / 2, yLo, Math.min(Z(run * 0.2), Z(run * 0.4)), lx + w / 2, yLo + 0.8, Math.max(Z(run * 0.2), Z(run * 0.4)));
      this.decal({ c: 0x8a8c8e, p: P.tactile, r: 0.4, m: 0.4 }, lx - 0.5, Z(-flat - 1.2), lx + 0.5, Z(-flat - 0.7), yLo, 0.014);
      this.decal({ c: 0x8a8c8e, p: P.tactile, r: 0.4, m: 0.4 }, lx - 0.5, Z(run + flat + 0.7), lx + 0.5, Z(run + flat + 1.2), yHi, 0.014);
      if (grp) {
        const ox = esc ? (k === 'u' ? -0.22 : 0.22) * dir : 0;
        const pts: V3[] = esc ? [[lx + ox, yLo, Z(-flat)], [lx + ox, yLo, Z(0)], [lx + ox, yHi, Z(run)], [lx + ox, yHi, Z(run + flat)]] : [[lx, yLo, Z(-2)], [lx, yLo, Z(0)], [lx, yHi, Z(run)], [lx, yHi, Z(run + 2)]];
        grp.paths.push({ pts: k === 'd' ? pts.reverse() : pts, width: esc ? 0.2 : 1.8, kind: esc ? 'escalator' : 'stairs', both: !esc, speed: esc ? 0.75 : 0.7 });
      }
    });
    return [cx - total / 2, Math.min(Z(0), zHi), cx + total / 2, Math.max(Z(0), zHi)];
  }
  /** Quad strip between x0..x1 sloped along z. */
  slope(f: Surf, xa: number, xb: number, za: number, ya: number, zb: number, yb: number, down = false) {
    if (xa > xb) [xa, xb] = [xb, xa]; if (za > zb) { [za, zb] = [zb, za]; [ya, yb] = [yb, ya]; }
    if (down) this.o.quad(f, [xa, ya, za], [xb, ya, za], [xb, yb, zb], [xa, yb, zb]);
    else this.o.quad(f, [xa, yb, zb], [xb, yb, zb], [xb, ya, za], [xa, ya, za]);
  }
  vquad(f: Surf, x: number, za: number, a0: number, a1: number, zb: number, b0: number, b1: number, face: number) {
    const swap = face > 0 ? za < zb : za > zb;
    if (swap) this.o.wall(f, x, zb, x, za, b0, b1, undefined, a0, a1); else this.o.wall(f, x, za, x, zb, a0, a1, undefined, b0, b1);
  }
  /** Guard the floor opening above a bank that rises in `dir`. */
  guard(r: Rect, y: number, dir: 1 | -1, thick = 1.0) {
    this.rail(r[0], r[1], r[0], r[3], y); this.rail(r[2], r[1], r[2], r[3], y);
    const zb = dir > 0 ? r[1] : r[3]; this.rail(r[0], zb, r[2], zb, y);
    this.vquad(M.soffit, r[0], r[1], y - thick, y, r[3], y - thick, y, 1); this.vquad(M.soffit, r[2], r[1], y - thick, y, r[3], y - thick, y, -1);
    this.o.panel(M.soffit, (r[0] + r[2]) / 2, y - thick / 2, zb, r[2] - r[0], thick, dir > 0 ? 0 : Math.PI);
  }

  lift(cx: number, cz: number, levels: { y: number; name: string; id: string }[], top: number, face: 1 | -1) {
    const w = 1.6, y0 = levels[0].y;
    this.block(M.darkMetal, cx - w, y0, cz - w, cx + w, top, cz + w);
    levels.forEach((L, i) => {
      const z = cz + face * (w + 0.01), rot = face > 0 ? 0 : Math.PI;
      this.sub(cx, L.y, z, rot, (o) => {
        o.box(M.steel, -0.85, 0, 0, 0.85, 2.4, 0.04); o.box(M.chrome, -0.62, 0, 0.04, -0.01, 2.2, 0.06); o.box(M.chrome, 0.01, 0, 0.04, 0.62, 2.2, 0.06);
        o.box(M.black, 0.95, 1.0, 0, 1.15, 1.4, 0.04); o.box(M.greenLamp, 1.02, 1.15, 0.04, 1.08, 1.22, 0.05);
        o.panel(lit(), 0, 2.65, 0.02, 1.6, 0.3, 0, dirSign(this.atlas, [{ i: 'lift', t: `Lift  ·  ${L.name}` }]));
      });
      const N = levels[(i + 1) % levels.length], at: V3 = [cx, L.y, z + face * 0.8];
      this.movers.push({ kind: 'lift', id: L.id, label: `Take lift to ${N.name}`, at, to: { p: [cx, N.y, z + face * 1.4], h: face > 0 ? Math.PI : 0 } });
    });
  }

  /** Row of fare gates along x centred at cx. into: +1 or -1 direction in z toward the paid side.
   *  With axis 'z' the row runs along z centred at `cx` on the line x = `z`. */
  gateRow(cx: number, y: number, z: number, n: number, into: 1 | -1, axis: 'x' | 'z' = 'x') {
    const sw = axis === 'z';
    const pitch = 1.15, total = n * pitch + 0.3, x0 = cx - total / 2;
    let x = x0;
    // The reader serves the lane on the passenger's right, so one end cabinet of each row shows red.
    const cab = (cxp: number, i: number) => {
      const gx = sw ? z : cxp, gz = sw ? cxp : z, flip = (i + 1) % 4 === 0 && i < n - 1 ? (i % 8 === 3 ? 1 : 2) : 0;
      this.sub(gx, y, gz, sw ? Math.PI / 2 : 0, (o) => gateCabinet(o, [i > 0 && flip !== 1, i < n && flip !== 2], i === n, this.atlas));
      const ex = sw ? 0.9 : 0.12, ez = sw ? 0.12 : 0.9;
      this.walk.solid(gx - ex, y, gz - ez, gx + ex, y + 1.2, gz + ez);
      this.bakes.block(gx - ex, y, gz - ez, gx + ex, y + 1, gz + ez);
    };
    cab(x, 0);
    for (let i = 0; i < n; i++) {
      const p = i === n - 1 ? pitch + 0.3 : pitch;
      const g: Gate = { x: sw ? z : x + p / 2, y, z: sw ? x + p / 2 : z, w: p - 0.24, open: 0, hold: 0, into, axis };
      this.gates.push(g);
      const ex = sw ? 0.04 : g.w / 2, ez = sw ? g.w / 2 : 0.04;
      this.walk.solid(g.x - ex, y, g.z - ez, g.x + ex, y + 1.2, g.z + ez, () => g.open < 0.6);
      x += p; cab(x, i + 1);
    }
    return [x0, x] as [number, number];
  }

  // ---------- platform ----------
  /** Platform screen doors for a face. side -1: track lies toward -x. */
  psd(face: Omit<Face, 'doors' | 'screen' | 'psdX' | 'half'>, cars: number, doorState: () => number, half = cars > 4 ? 72 : 38) {
    const { side, x, y, plat } = face, px = x - side * 1.82, A = this.atlas;
    const doors = consist(cars).flatMap((c) => DOORS.map((d) => c.z + d));
    const F: Face = { ...face, doors, half, psdX: px, screen: A.slot(224, 104) };
    this.faces.push(F);
    const rot = side > 0 ? -Math.PI / 2 : Math.PI / 2; // faces into the platform
    const hw = 1.0, H = 2.25, top = 2.85;
    const inward = (d: number) => px - side * d;
    const name = nameSign(A, plat), head = routeHeader(A, plat, 0);
    const fixed = (a: number, b: number, i: number) => {
      // fixed panels between doors
      const L = b - a; if (L < 0.05) return;
      this.walk.solid(px - 0.1, y - 0.5, a, px + 0.1, y + 3, b);
      const mid = (a + b) / 2, t = this.o.tess; this.o.tess = 0;
      if (L > 2.5) {
        const pier = 1.3;
        for (const [p, q] of [[a, mid - pier / 2], [mid + pier / 2, b]]) this.screenPanel(px, y, p, q, H);
        this.o.box(M.granite, px - 0.25, y + 0.15, mid - pier / 2, px + 0.25, y + top, mid + pier / 2, 'yY');
        this.o.box(M.skirt, px - 0.26, y, mid - pier / 2 - 0.01, px + 0.26, y + 0.15, mid + pier / 2 + 0.01);
        { const wide = i % 2 === 1, sw = pier - 0.1; this.o.panel(lit(0.8), inward(0.255), y + H + 0.3, mid, sw, sw / (wide ? 5.3 : 6.25), rot, wide ? board(A, 'wayout') : name); }
        if (i % 3 === 0) this.onWall(board(A, (['ad0', 'ad1', 'ad2'] as const)[(i / 3) % 3]), inward(0.25), y + 1.4, mid, 0.85, 1.25, rot, lit(0.35), 0.02);
        else if (i % 2) this.hoseReel(inward(0.25), y, mid, rot); else this.onWall(board(A, 'info'), inward(0.25), y + 1.3, mid, 0.6, 0.9, rot, paper, 0.03);
        this.header(px, side, y, top, H, a, mid - pier / 2, head, rot); this.header(px, side, y, top, H, mid + pier / 2, b, head, rot);
      } else {
        this.screenPanel(px, y, a, b, H);
        this.header(px, side, y, top, H, a, b, head, rot);
      }
      this.o.tess = t;
    };
    let p = -half;
    doors.forEach((d, i) => {
      fixed(p, d - hw, i); p = d + hw;
      this.walk.solid(px - 0.1, y - 0.5, d - hw, px + 0.1, y + 3, d + hw, () => doorState() < 0.7);
      this.walk.flat(Math.min(px, x - side * 1.0) - 0.05, d - hw + 0.1, Math.max(px, x - side * 1.0) + 0.05, d + hw - 0.1, y, y + 2.2, 'metal');
      this.header(px, side, y, top, H, d - hw, d + hw, name, rot);
      this.o.panel(lit(0.4), inward(0.145), y + H + 0.06, d, hw * 2, 0.12, rot, smallHeader(A, i % 3 === 1 ? 'prio' : 'queue'));
      // threshold and floor markings
      this.decal(M.steel, px - 0.15, d - hw, px + 0.15, d + hw, y, 0.008);
      this.decal(M.darkFloor, inward(0.25), d - 0.62, inward(1.75), d + 0.62, y, 0.006);
      const ax = inward(1.0), e = y + 0.011;
      this.o.floor(M.green, Math.min(ax, ax - side * 0.4) , d - 0.09, Math.max(ax, ax - side * 0.4), d + 0.09, e);
      this.o.quad(M.green, ...tri3([ax - side * 0.7, e, d], [ax - side * 0.4, e, d + side * 0.25], [ax - side * 0.4, e, d - side * 0.25]));
      for (const s of [-1, 1]) {
        this.decal(M.red, inward(0.75), d + s * 1.05 - 0.04, inward(1.75), d + s * 1.05 + 0.04, y, 0.007);
        const q: [V3, V3] = [[inward(0.75), y + 0.007, d + s * 1.05], [inward(0.4), y + 0.007, d + s * 0.8]];
        this.o.quad(M.red, [q[0][0], q[0][1], q[0][2] - 0.045], [q[0][0], q[0][1], q[0][2] + 0.045], [q[1][0], q[1][1], q[1][2] + 0.045], [q[1][0], q[1][1], q[1][2] - 0.045]);
        this.o.quad(M.red, [q[1][0], q[1][1], q[1][2] - 0.045], [q[1][0], q[1][1], q[1][2] + 0.045], [q[0][0], q[0][1], q[0][2] + 0.045], [q[0][0], q[0][1], q[0][2] - 0.045]);
      }
      if (i % 4 === 1) { this.decal({ c: 0x2a62b0, r: 0.25 }, inward(1.0), d + 1.3, inward(1.75), d + 2.9, y, 0.007); }
    });
    fixed(p, half, doors.length);
    // structural edge, ribbed sloped fascia and light strip
    this.o.box(M.concrete, Math.min(px, inward(0.6)), y - 1.3, -half, Math.max(px + side * 0.12, inward(0.6)), y - 0.001, half, 'Y');
    this.o.tess = 2;
    this.o.box(M.soffit, Math.min(inward(1.4), inward(1.1)), y + 3.15, -half, Math.max(inward(1.4), inward(1.1)), y + 3.6, half);
    this.o.tess = this.tess;
    const a = [inward(0.12), y + top], c = [inward(1.1), y + 3.35];
    const rib: Surf = { c: 0xaeb1b2, p: P.slats, r: 0.5 };
    const q: V3[] = [[a[0], a[1], -half], [a[0], a[1], half], [c[0], c[1], half], [c[0], c[1], -half]];
    const uv: UV = [0, 0, half * 2, 1];
    if (side > 0) this.o.quad(rib, q[0], q[1], q[2], q[3], uv, 0); else this.o.quad(rib, q[1], q[0], q[3], q[2], uv, 0);
    this.sub(inward(1.05), y + 3.12, 0, 0, (o) => o.box(M.strip, -0.05, 0, -half, 0.05, 0.04, half));
    this.bakes.light(this.zone, [inward(1.1), y + 2.9, -half], [inward(1.1), y + 2.9, half], 1.3, [0.95, 0.97, 1], 6, 0.5);
    // tactile line
    const along = inward(2.15);
    this.o.quad(M.tactile, [along - 0.17, y + 0.008, half], [along + 0.17, y + 0.008, half], [along + 0.17, y + 0.008, -half], [along - 0.17, y + 0.008, -half], [0, 0, 0.34, half * 2]);
    // arrival screens
    for (const z of half > 50 ? [-50, -22, 6, 34, 58] : [-17, 6, 26]) this.hang(F.screen.uv, inward(2.2), y + 2.65, z, 0.95, 0.46, 0, y + 3.6);
    return F;
  }
  private screenPanel(px: number, y: number, a: number, b: number, H: number) {
    this.g.wall(M.glass, px, a, px, b, y + 0.1, y + H);
    this.o.box(M.darkMetal, px - 0.05, y, a, px + 0.05, y + 0.12, b);
    this.o.box(M.darkMetal, px - 0.06, y, a - 0.03, px + 0.06, y + H, a + 0.04); this.o.box(M.darkMetal, px - 0.06, y, b - 0.04, px + 0.06, y + H, b + 0.03);
    if (b - a > 1.2) this.o.box(M.darkMetal, px - 0.05, y, (a + b) / 2 - 0.03, px + 0.05, y + H, (a + b) / 2 + 0.03);
    for (const s of [-1, 1]) this.o.panel({ c: 0xc8ccd0, r: 0.5 }, px + s * 0.012, y + 1.15, (a + b) / 2, b - a, 0.04, s * Math.PI / 2);
  }
  private header(px: number, side: number, y: number, top: number, H: number, a: number, b: number, uv: UV, rot: number) {
    const t = this.o.tess; this.o.tess = 0;
    this.o.box({ c: 0x2a2e36, r: 0.4, m: 0.3 }, px - 0.14, y + H, a, px + 0.14, y + top, b);
    const hh = top - H - 0.14, ww = Math.min(b - a - 0.04, hh * 6.25), n = Math.max(1, Math.floor((b - a) / 4));
    for (let i = 0; i < n; i++) this.o.panel(lit(0.9), px - side * 0.144, y + (H + top) / 2 + 0.06, a + ((i + 0.5) * (b - a)) / n, ww, ww / 6.25 > hh * 0.9 ? ww / 6.25 : hh * 0.9, rot, uv);
    this.o.tess = t;
  }

  /** Track bed and tunnel bores for one face. `half` is the length of the box section. `shared` omits the far wall between side platforms. */
  track(x: number, side: number, y: number, len: number, half = 40, open = half, shared = false) {
    const o = this.o, bed = y - 1.15, t = o.tess;
    o.tess = 6;
    const bx0 = x - side * 1.7, bx1 = x + side * 2.3, x0 = Math.min(bx0, bx1), x1 = Math.max(bx0, bx1);
    o.floor(M.concrete, x0, -half, x1, half, bed - 0.05);
    o.tess = 4;
    trackWall(this, o, x, side, y, len, half, shared);
    if (open < half) for (const e of [-1, 1]) {
      const a = Math.min(e * open, e * half), b = Math.max(e * open, e * half);
      this.vquad(M.concrete, bx0, a, bed, y + 3.6, b, bed, y + 3.6, side);
    }
    this.vquad(M.concrete, bx0, -open, y + 2.8, y + 3.6, open, y + 2.8, y + 3.6, side);
    o.floor(M.concrete, x0, -half, x1, half, bed);
    // headwalls at the bore mouths
    for (const e of [-1, 1]) for (const [a, b, lo, hi] of [[bx1, x + side * 2.0, bed, y + 3.7], [x - side * 2.0, bx0, bed, y + 3.7], [x - 2.8, x + 2.8, y + 3.0, y + 3.8]] as number[][]) {
      const w = Math.abs(b - a); o.panel(M.concrete, (a + b) / 2, (lo + hi) / 2, e * half, w, hi - lo, e > 0 ? Math.PI : 0);
    }
    o.tess = 0;
    for (const s of [-0.72, 0.72]) o.box({ c: 0x8a8580, r: 0.35, m: 0.9 }, x + s - 0.035, bed - 0.05, -half, x + s + 0.035, bed + 0.06, half);
    this.bakes.light(this.zone, [x, y + 3.2, -half], [x, y + 3.2, half], 1.6, [1, 0.9, 0.78], 6, 0.3);
    o.tess = t;
  }
}
function tri3(a: V3, b: V3, c: V3): [V3, V3, V3, V3] {
  const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  return up > 0 ? [a, b, c, c] : [a, c, b, b];
}
