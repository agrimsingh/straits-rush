// Mesh writer in the pit building's frame: u runs south along the pit lane, v west into the paddock, y up.

export type RGB = [number, number, number];
export type P3 = [number, number, number];
export type P2 = [number, number];

/** North-east corner of the surveyed footprint. */
export const ORIGIN: P2 = [1209.3, -1085.2];
const L = Math.hypot(36.2, 296.3);
export const AXIS_U: P2 = [36.2 / L, 296.3 / L];
export const AXIS_V: P2 = [-AXIS_U[1], AXIS_U[0]];
export const toWorld = (u: number, v: number): P2 => [ORIGIN[0] + u * AXIS_U[0] + v * AXIS_V[0], ORIGIN[1] + u * AXIS_U[1] + v * AXIS_V[1]];

/** Surface kinds understood by the shader. */
export const K = { solid: 0, clad: 1, roof: 2, garage: 3, suite: 4, soffit: 5, ground: 6, tent: 7, lamp: 8, louvre: 9, band: 10, tentWall: 11, leaf: 12, rail: 13, sign: 14 } as const;
/** Shared hero scans used for surface grain. */
export const SCANS = ['concrete', 'panel', 'corrugated', 'fabric', 'paving', 'louvre', 'paint', 'roof'] as const;
export const S = { concrete: 0, panel: 1, corrugated: 2, fabric: 3, paving: 4, louvre: 5, paint: 6, roof: 7 } as const;

export interface Surf {
  k: number;
  col: RGB;
  /** Kind-specific parameters. */
  a?: number; b?: number; c?: number;
  /** Light from fixtures attached to this surface. */
  lit?: RGB;
  ao?: number;
  /** Share of the yard floodlight this surface receives. */
  open?: number;
}

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const wx = (u: number, v: number) => u * AXIS_U[0] + v * AXIS_V[0];
const wz = (u: number, v: number) => u * AXIS_U[1] + v * AXIS_V[1];

export interface QuadOpts { st?: P2[]; ao?: number[]; lit?: number[]; n?: P3[] }

export class Mesh {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; a: number[] = []; b: number[] = []; c: number[] = []; idx: number[] = [];
  /** Placement of the piece being written: origin in plan and rotation. */
  private o: P2 = [0, 0]; private cs = 1; private sn = 0;

  get tris() { return this.idx.length / 3; }

  /** Write `f` in a frame placed at (u, v) and turned by `ang` radians. */
  at(u: number, v: number, ang: number, f: () => void) {
    const keep = [this.o, this.cs, this.sn] as const;
    this.o = [u, v]; this.cs = Math.cos(ang); this.sn = Math.sin(ang);
    f();
    [this.o, this.cs, this.sn] = keep;
  }

  private vert(p: P3, n: P3, s: number, t: number, m: Surf, ao: number, g: number) {
    const u = this.o[0] + p[0] * this.cs - p[1] * this.sn, v = this.o[1] + p[0] * this.sn + p[1] * this.cs;
    const nu = n[0] * this.cs - n[1] * this.sn, nv = n[0] * this.sn + n[1] * this.cs;
    this.pos.push(wx(u, v), p[2], wz(u, v));
    this.nrm.push(wx(nu, nv), n[2], wz(nu, nv));
    this.uv.push(s, t);
    this.a.push(m.k, m.a ?? 0, m.b ?? 0, m.c ?? 0);
    this.b.push(m.col[0], m.col[1], m.col[2], ao * (m.ao ?? 1));
    const e = m.lit ?? [0, 0, 0];
    this.c.push(e[0] * g, e[1] * g, e[2] * g, m.open ?? 1);
  }

  /**
   * Quad facing `out`. Without `st`, s runs to the viewer's right and t up the face,
   * matching the tangent frame the shader rebuilds from the normal.
   */
  quad(p: P3[], out: P3, m: Surf, q: QuadOpts = {}) {
    let n = cross(sub(p[1], p[0]), sub(p[3], p[0]));
    if (dot(n, n) < 1e-10) n = cross(sub(p[2], p[1]), sub(p[3], p[1]));
    if (dot(n, n) < 1e-10) return;
    n = unit(n);
    if (dot(n, out) < 0) n = [-n[0], -n[1], -n[2]];
    let st = q.st;
    if (!st) {
      // Tangent in world space is (N.z, 0, -N.x); express it back in the piece frame.
      const nu = n[0] * this.cs - n[1] * this.sn, nv = n[0] * this.sn + n[1] * this.cs;
      const Nx = wx(nu, nv), Nz = wz(nu, nv);
      let Tx = 1, Tz = 0;
      if (Math.abs(n[2]) <= 0.98) { const l = Math.hypot(Nx, Nz); Tx = Nz / l; Tz = -Nx / l; }
      const tu = Tx * AXIS_U[0] + Tz * AXIS_U[1], tv = Tx * AXIS_V[0] + Tz * AXIS_V[1];
      const T: P3 = [tu * this.cs + tv * this.sn, -tu * this.sn + tv * this.cs, 0];
      // (u, v, y) is left-handed, so the world cross product flips.
      const B = cross(T, n);
      const s0 = Math.min(...p.map((r) => dot(r, T))), t0 = Math.min(...p.map((r) => dot(r, B)));
      st = p.map((r) => [dot(r, T) - s0, dot(r, B) - t0] as P2);
    }
    const base = this.pos.length / 3;
    for (let i = 0; i < 4; i++) this.vert(p[i], q.n?.[i] ?? n, st[i][0], st[i][1], m, q.ao?.[i] ?? 1, q.lit?.[i] ?? 1);
    // Left-handed frame: a positive local cross product winds clockwise in the world.
    const flip = dot(cross(sub(p[1], p[0]), sub(p[2], p[0])), n) + dot(cross(sub(p[2], p[0]), sub(p[3], p[0])), n) > 0;
    if (flip) this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Wall between two plan points, facing `out`. `lean` pushes the top edge outward. */
  wall(a: P2, b: P2, y0: number, y1: number, out: P2, m: Surf, q: QuadOpts & { lean?: number } = {}) {
    const l = q.lean ?? 0;
    this.quad([[a[0], a[1], y0], [b[0], b[1], y0], [b[0] + out[0] * l, b[1] + out[1] * l, y1], [a[0] + out[0] * l, a[1] + out[1] * l, y1]], [out[0], out[1], 0], m, q);
  }

  /**
   * Facade panel whose s runs left to right as seen from outside, starting at `s0`, and t from 0 at the foot.
   * `lean` pushes the top edge outward.
   */
  face(a: P2, b: P2, y0: number, y1: number, out: P2, m: Surf, s0 = 0, q: QuadOpts & { lean?: number; t0?: number } = {}) {
    // In this left-handed frame the viewer's right is (out.v, -out.u).
    const right = (b[0] - a[0]) * out[1] - (b[1] - a[1]) * out[0];
    const [l, r] = right > 0 ? [a, b] : [b, a];
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]), lean = q.lean ?? 0, h = Math.hypot(y1 - y0, lean), t0 = q.t0 ?? 0;
    this.wall(l, r, y0, y1, out, m, { ...q, st: [[s0, t0], [s0 + w, t0], [s0 + w, t0 + h], [s0, t0 + h]] });
  }

  flat(u0: number, v0: number, u1: number, v1: number, y: number, m: Surf, down = false, q: QuadOpts = {}) {
    this.quad([[u0, v0, y], [u1, v0, y], [u1, v1, y], [u0, v1, y]], [0, 0, down ? -1 : 1], m, q);
  }

  /** Box. Faces: n (-u), s (+u), e (-v), w (+v), t, b. The bottom is left out unless asked for. */
  box(u0: number, v0: number, y0: number, u1: number, v1: number, y1: number, m: Surf, faces = 'nsewt', top: Surf = m) {
    if (faces.includes('n')) this.wall([u0, v0], [u0, v1], y0, y1, [-1, 0], m);
    if (faces.includes('s')) this.wall([u1, v0], [u1, v1], y0, y1, [1, 0], m);
    if (faces.includes('e')) this.wall([u0, v0], [u1, v0], y0, y1, [0, -1], m);
    if (faces.includes('w')) this.wall([u0, v1], [u1, v1], y0, y1, [0, 1], m);
    if (faces.includes('t')) this.flat(u0, v0, u1, v1, y1, top);
    if (faces.includes('b')) this.flat(u0, v0, u1, v1, y0, m, true);
  }

  /** Straight member between two points, square in section. */
  bar(a: P3, b: P3, r: number, m: Surf) {
    const d = unit(sub(b, a));
    const x = unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), y = cross(d, x);
    const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [(x[0] * i + y[0] * j) * r, (x[1] * i + y[1] * j) * r, (x[2] * i + y[2] * j) * r] as P3);
    const add = (p: P3, o: P3): P3 => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
    for (let i = 0; i < 4; i++) {
      const p = c[i], q = c[(i + 1) % 4];
      this.quad([add(a, p), add(a, q), add(b, q), add(b, p)], add(p, q), m);
    }
  }

  /**
   * Extrude a profile of [v, y] points along u. `out` is a point inside the section,
   * used to turn faces outward. Smooth normals when `smooth`.
   */
  sweep(u0: number, u1: number, prof: P2[], inside: P2, m: Surf, smooth = true, q: { t0?: number; s0?: number } = {}) {
    const seg: P2[] = [];
    for (let i = 0; i < prof.length - 1; i++) {
      const dv = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dv, dy) || 1;
      let n: P2 = [dy / l, -dv / l];
      const mv = (prof[i][0] + prof[i + 1][0]) / 2 - inside[0], my = (prof[i][1] + prof[i + 1][1]) / 2 - inside[1];
      if (n[0] * mv + n[1] * my < 0) n = [-n[0], -n[1]];
      seg.push(n);
    }
    const vn = (i: number): P3 => {
      const a = seg[Math.max(0, i - 1)], b = seg[Math.min(seg.length - 1, i)];
      return unit([0, a[0] + b[0], a[1] + b[1]]);
    };
    let t = q.t0 ?? 0; const s = q.s0 ?? u0;
    for (let i = 0; i < seg.length; i++) {
      const [v0, y0] = prof[i], [v1, y1] = prof[i + 1], l = Math.hypot(v1 - v0, y1 - y0);
      const n = smooth ? [vn(i), vn(i), vn(i + 1), vn(i + 1)] : undefined;
      this.quad([[u0, v0, y0], [u1, v0, y0], [u1, v1, y1], [u0, v1, y1]], [0, seg[i][0], seg[i][1]], m,
        { n, st: [[s, t], [s + u1 - u0, t], [s + u1 - u0, t + l], [s, t + l]] });
      t += l;
    }
  }

  /** Fill a convex [v, y] outline at u. */
  cap(u: number, prof: P2[], dir: number, m: Surf) {
    const c: P2 = [prof.reduce((s, p) => s + p[0], 0) / prof.length, prof.reduce((s, p) => s + p[1], 0) / prof.length];
    const P = (p: P2): P3 => [u, p[0], p[1]];
    for (let i = 0; i < prof.length; i += 2) {
      const a = prof[i], b = prof[(i + 1) % prof.length], d = i + 2 <= prof.length ? prof[(i + 2) % prof.length] : b;
      const ring = i + 1 === prof.length ? [c, a, b, b] : [c, a, b, d];
      this.quad(ring.map(P), [dir, 0, 0], m, { st: ring.map((p) => [p[0], p[1]] as P2) });
    }
  }

  /** Low clump of planting. */
  clump(u: number, v: number, y: number, r: number, h: number, m: Surf, seed: number) {
    const n = 6, ring = (k: number, z: number, i: number): P3 => {
      const a = ((i % n) / n) * 6.283 + seed, j = 0.8 + 0.35 * Math.abs(Math.sin(seed * 7.1 + (i % n) * 3.3 + z));
      return [u + Math.cos(a) * r * k * j, v + Math.sin(a) * r * k * j, y + z * h];
    };
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * 6.283 + seed, o: P3 = [Math.cos(a), Math.sin(a), 0.4];
      this.quad([ring(0.8, 0, i), ring(0.8, 0, i + 1), ring(1, 0.55, i + 1), ring(1, 0.55, i)], o, m, { ao: [0.6, 0.6, 1, 1] });
      this.quad([ring(1, 0.55, i), ring(1, 0.55, i + 1), ring(0.3, 1, i + 1), ring(0.3, 1, i)], [o[0] * 0.5, o[1] * 0.5, 1], m);
    }
  }
}
