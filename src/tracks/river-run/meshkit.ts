import * as THREE from 'three';

export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const UP: V = [0, 1, 0];

/** Local frame: x across, y up, z along. */
export interface Frame { o: V; x: V; z: V }
export const frame = (o: V, heading: number): Frame => ({ o, x: [Math.cos(heading), 0, -Math.sin(heading)], z: [Math.sin(heading), 0, Math.cos(heading)] });
export const at = (f: Frame, x: number, y: number, z: number): V => [f.o[0] + f.x[0] * x + f.z[0] * z, f.o[1] + y, f.o[2] + f.x[2] * x + f.z[2] * z];

const tmp = new THREE.Color();

/** Flat-shaded, vertex-coloured triangle soup. */
export class Soup {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  /** Per-vertex surface id, roughness, metalness and glow; only filled when `surf` is used. */
  mat: number[] = [];
  private m: [number, number, number, number] | null = null;
  private c: V = [1, 1, 1];
  /** Chamfer on box edges, in metres. */
  bevel = 0;
  surf(id: number, rough = 0.8, metal = 0, glow = 0) { this.m = [id, rough, metal, glow]; return this; }

  paint(hex: number, k = 1) { tmp.setHex(hex); this.c = [tmp.r * k, tmp.g * k, tmp.b * k]; return this; }
  get tris() { return this.pos.length / 9; }

  private vert(p: V, n: V, k: number) {
    if (this.m) this.mat.push(this.m[0], this.m[1], this.m[2], this.m[3]);
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.col.push(this.c[0] * k, this.c[1] * k, this.c[2] * k);
    if (Math.abs(n[1]) > 0.7) this.uv.push(p[0], p[2]);
    else this.uv.push(p[0] * n[2] - p[2] * n[0], p[1]);
  }

  /** Quad a-b-c-d; faces away from `inside` when given. k0 shades a,b and k1 shades c,d. */
  quad(a: V, b: V, c: V, d: V, inside?: V, k0 = 1, k1 = 1) {
    let n = cross(sub(b, a), sub(d, a));
    if (Math.hypot(...n) < 1e-9) n = cross(sub(c, a), sub(d, a));
    n = norm(n);
    let flip = false;
    if (inside) { const m = sub(mix(a, c, 0.5), inside); flip = m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0; }
    if (flip) { n = [-n[0], -n[1], -n[2]]; this.vert(a, n, k0); this.vert(c, n, k1); this.vert(b, n, k0); this.vert(a, n, k0); this.vert(d, n, k1); this.vert(c, n, k1); }
    else { this.vert(a, n, k0); this.vert(b, n, k0); this.vert(c, n, k1); this.vert(a, n, k0); this.vert(c, n, k1); this.vert(d, n, k1); }
  }

  /** Quad with per-corner normals and shades, wound counter-clockwise seen from the front. */
  smooth(p: V[], n: V[], k: number[], uv?: [number, number][]) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.vert(p[i], n[i], k[i]);
      if (uv) { this.uv[this.uv.length - 2] = uv[i][0]; this.uv[this.uv.length - 1] = uv[i][1]; }
    }
    return this;
  }

  /** Smooth-shaded surface of revolution around a vertical axis. */
  round(o: V, prof: [number, number][], n = 12, k0 = 1, k1 = 1) {
    const N = prof.length;
    const nr = prof.map((_, j) => {
      const a = prof[Math.max(0, j - 1)], b = prof[Math.min(N - 1, j + 1)], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l];
    });
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < n; i++) {
      const c = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(([ii, jj]) => {
        const t = (ii / n) * Math.PI * 2, cx = Math.cos(t), cz = Math.sin(t), [r, y] = prof[jj];
        return { p: [o[0] + cx * r, o[1] + y, o[2] + cz * r] as V, n: [cx * nr[jj][0], nr[jj][1], cz * nr[jj][0]] as V, k: k0 + ((k1 - k0) * jj) / (N - 1), uv: [o[0] + t * Math.max(0.1, prof[0][0]), o[1] + y - r] as [number, number] };
      });
      this.smooth(c.map((q) => q.p), c.map((q) => q.n), c.map((q) => q.k), c.map((q) => q.uv));
    }
    return this;
  }

  /** Tube between two points with smooth sides. */
  tube(a: V, b: V, r0: number, r1 = r0, n = 6, caps = false) {
    const d = norm(sub(b, a)), s = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : UP)), u = cross(d, s);
    const len = Math.hypot(...sub(b, a)), arc = (Math.PI * 2 * Math.max(r0, r1, 0.05)) / n, o = a[0] + a[2];
    const dir = (i: number): V => { const t = (i / n) * Math.PI * 2; return add(add([0, 0, 0], s, Math.cos(t)), u, Math.sin(t)); };
    for (let i = 0; i < n; i++) {
      const n0 = dir(i), n1 = dir(i + 1);
      this.smooth([add(a, n0, r0), add(a, n1, r0), add(b, n1, r1), add(b, n0, r1)], [n0, n1, n1, n0], [1, 1, 1, 1], [[o, i * arc], [o, (i + 1) * arc], [o + len, (i + 1) * arc], [o + len, i * arc]]);
      if (caps) { const c = add(b, n0, r1), e = add(b, n1, r1); this.quad(b, c, e, e, a); }
    }
    return this;
  }

  /** Hexahedron from 4 bottom and 4 top corners. */
  solid(b: V[], t: V[], k0 = 1, k1 = 1, caps = true) {
    const mid = mix(mix(b[0], b[2], 0.5), mix(t[0], t[2], 0.5), 0.5);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(b[i], b[j], t[j], t[i], mid, k0, k1); }
    if (caps) { this.quad(t[0], t[1], t[2], t[3], mid, k1, k1); this.quad(b[0], b[1], b[2], b[3], mid, k0 * 0.8, k0 * 0.8); }
  }

  box(f: Frame, x: number, y: number, z: number, w: number, h: number, l: number, k0 = 1, k1 = 1) {
    const r = (yy: number, e = 0): V[] => [at(f, x - w / 2 + e, yy, z - l / 2 + e), at(f, x + w / 2 - e, yy, z - l / 2 + e), at(f, x + w / 2 - e, yy, z + l / 2 - e), at(f, x - w / 2 + e, yy, z + l / 2 - e)];
    const b = Math.min(this.bevel, Math.min(w, h, l) * 0.2);
    if (b < 0.015) { this.solid(r(y - h / 2), r(y + h / 2), k0, k1); return; }
    const lo = r(y - h / 2 + b), hi = r(y + h / 2 - b), bot = r(y - h / 2, b), top = r(y + h / 2, b), mid = at(f, x, y, z);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(bot[i], bot[j], lo[j], lo[i], mid, k0, k0); this.quad(lo[i], lo[j], hi[j], hi[i], mid, k0, k1); this.quad(hi[i], hi[j], top[j], top[i], mid, k1 * 1.06, k1 * 1.06);
    }
    this.quad(top[0], top[1], top[2], top[3], mid, k1, k1); this.quad(bot[0], bot[1], bot[2], bot[3], mid, k0 * 0.8, k0 * 0.8);
  }

  /** Rectangular beam between two points. */
  beam(a: V, b: V, w: number, h = w, caps = false) {
    const d = norm(sub(b, a));
    const s = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : UP)), u = cross(s, d);
    const r = (p: V): V[] => [add(add(p, s, -w / 2), u, -h / 2), add(add(p, s, w / 2), u, -h / 2), add(add(p, s, w / 2), u, h / 2), add(add(p, s, -w / 2), u, h / 2)];
    this.solid(r(a), r(b), 1, 1, caps);
  }

  /** Tapered prism / lathe around a vertical axis: profile of [radius, y]. */
  lathe(o: V, prof: [number, number][], n = 8, k0 = 1) {
    for (let q = 0; q < prof.length - 1; q++) {
      const [r0, y0] = prof[q], [r1, y1] = prof[q + 1];
      const mid: V = [o[0], o[1] + (y0 + y1) / 2 + (r0 === r1 ? 0 : r1 < r0 ? -0.01 - Math.abs(r0 - r1) : 0.01), o[2]];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
        const P = (r: number, y: number, t: number): V => [o[0] + Math.cos(t) * r, o[1] + y, o[2] + Math.sin(t) * r];
        const ka = q === 0 ? k0 : 1;
        this.quad(P(Math.max(r0, 1e-3), y0, a), P(Math.max(r0, 1e-3), y0, b), P(Math.max(r1, 1e-3), y1, b), P(Math.max(r1, 1e-3), y1, a), Math.abs(y1 - y0) < 1e-6 ? [o[0], o[1] + y0 - 1, o[2]] : mid, ka, 1);
      }
    }
  }

  /** Quad facing `out`, with optional per-corner uvs and shades. Winding follows `out`. */
  face(p: V[], out: V, k: number | number[] = 1, uv?: [number, number][], n?: V[]) {
    const f = cross(sub(p[2], p[0]), sub(p[3], p[1]));
    const flip = f[0] * out[0] + f[1] * out[1] + f[2] * out[2] < 0;
    const flat: V = flip ? norm([-f[0], -f[1], -f[2]]) : norm(f);
    for (const i of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
      this.vert(p[i], n ? n[i] : flat, typeof k === 'number' ? k : k[i]);
      if (uv) { this.uv[this.uv.length - 2] = uv[i][0]; this.uv[this.uv.length - 1] = uv[i][1]; }
    }
    return this;
  }

  /** Triangle facing `out`. */
  tri(a: V, b: V, c: V, out: V, k = 1) {
    let n = norm(cross(sub(b, a), sub(c, a)));
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) { n = [-n[0], -n[1], -n[2]]; [b, c] = [c, b]; }
    this.vert(a, n, k); this.vert(b, n, k); this.vert(c, n, k);
    return this;
  }

  /** Torus around `axis`. */
  torus(c: V, axis: V, R: number, r: number, n = 12, m = 5) {
    const a = norm(axis), s = norm(cross(a, Math.abs(a[1]) > 0.95 ? [1, 0, 0] : UP)), u = cross(a, s);
    const dir = (i: number, j: number): [V, V] => {
      const t = (i / n) * Math.PI * 2, q = (j / m) * Math.PI * 2, rad = add(add([0, 0, 0], s, Math.cos(t)), u, Math.sin(t));
      const nn = add(add([0, 0, 0], rad, Math.cos(q)), a, Math.sin(q));
      return [add(add(c, rad, R), nn, r), nn];
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const q = [dir(i, j), dir(i + 1, j), dir(i + 1, j + 1), dir(i, j + 1)];
      this.face(q.map((e) => e[0]), q[0][1], 1, undefined, q.map((e) => e[1]));
    }
    return this;
  }

  /** Chain of tubes through points. */
  path(pts: V[], r: number, n = 5) { for (let i = 0; i < pts.length - 1; i++) this.tube(pts[i], pts[i + 1], r, r, n); return this; }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.mat.length) g.setAttribute('aM', new THREE.Float32BufferAttribute(this.mat, 4));
    g.computeBoundingSphere();
    return g;
  }
}
