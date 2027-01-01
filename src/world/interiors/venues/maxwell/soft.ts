import * as THREE from 'three';
import { Batch, type V3 } from '../../kit/batch';
import type { Foot } from './lightmap';

/** Footprints recorded while props are built, for contact shading. */
export let feet: Foot[] = [];
export function resetFeet() { feet = []; }
let recording = true;
/** Stop recording footprints while a coarser copy is generated. */
export function recordFeet(on: boolean) { recording = on; }

/** Record a footprint given in the batch's current frame. */
export function foot(b: Batch, x: number, z: number, hx: number, hz: number, reach = 0.45, k = 0.6) {
  if (!recording) return;
  const e = b.M.elements;
  const ax = Math.abs(e[0]) * hx + Math.abs(e[8]) * hz, az = Math.abs(e[2]) * hx + Math.abs(e[10]) * hz;
  feet.push({ x: e[0] * x + e[8] * z + e[12], z: e[2] * x + e[10] * z + e[14], hx: ax, hz: az, reach, k });
}

/** Batch that eases the edges of sizeable boxes. */
export class SoftBatch extends Batch {
  bevel = true;
  /** Parts smaller than this are left out and round shapes lose segments. 0 keeps full detail. */
  constructor(readonly coarse = 0) { super(); if (coarse) this.bevel = false; }
  private scale() { const e = this.M.elements; return Math.hypot(e[0], e[1], e[2]); }
  override lathe(x: number, y: number, z: number, prof: [number, number][], seg = 12, smooth = false) {
    if (!this.coarse) return super.lathe(x, y, z, prof, seg, smooth);
    let R = 0, lo = Infinity, hi = -Infinity;
    for (const [r, h] of prof) { R = Math.max(R, r); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const e = this.M.elements, sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]);
    const size = Math.max(R * 2 * sx, (hi - lo) * sy);
    if (size < this.coarse || (R * sx < this.coarse * 0.12 && this.s.emit === 0)) return this;
    const n = Math.max(4, Math.min(seg, Math.round((R * sx) / this.coarse * 9)));
    // Keep the silhouette: drop inner walls and fine steps.
    let p = prof;
    if (prof.length > 3) {
      const out: [number, number][] = [prof[0]];
      let top = 0;
      prof.forEach((q, i) => { if (q[1] >= prof[top][1] && q[0] > 0) top = i; });
      const step = Math.max(R, hi - lo) * 0.3;
      for (let i = 1; i < prof.length - 1; i++) {
        const q = prof[i], l = out[out.length - 1];
        if (i > top && q[1] < prof[top][1] - step * 0.5) break;
        if (i === top || Math.hypot(q[0] - l[0], q[1] - l[1]) > step) out.push(q);
      }
      const last = prof[prof.length - 1];
      out.push(last[0] === 0 ? [0, Math.max(last[1], out[out.length - 1][1])] : last);
      p = out;
    }
    return super.lathe(x, y, z, p, n, smooth);
  }
  override beam(a: V3, b: V3, w: number, h = w, up: V3 = [0, 1, 0]) {
    if (this.coarse && Math.max(w, h) * this.scale() < this.coarse * 0.2) return this;
    return super.beam(a, b, w, h, up);
  }
  override box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = '', seg = 0) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0, lo = Math.min(w, h, d), hi = Math.max(w, h, d);
    if (this.coarse) {
      const k = this.scale(), mid = w + h + d - lo - hi;
      if (hi * k < this.coarse || (mid * k < this.coarse * 0.22 && this.s.emit === 0)) return this;
      return super.box(x0, y0, z0, x1, y1, z1, hi * k < 1 ? skip + 'y' : skip, 0);
    }
    if (!this.bevel || seg > 0 || lo < 0.03 || hi < 0.24 || hi > 3.2 || (skip !== '' && skip !== 'y') || this.s.emit > 0) return super.box(x0, y0, z0, x1, y1, z1, skip, seg);
    const c = Math.min(0.012, lo * 0.2), bot = skip === '';
    // Ring of eight points around the sides.
    const ring = (inset: number): [number, number][] => {
      const a = x0 + inset, b = x1 - inset, p = z0 + inset, q = z1 - inset, k = Math.max(c - inset, 0.0005);
      return [[a + k, q], [b - k, q], [b, q - k], [b, p + k], [b - k, p], [a + k, p], [a, p + k], [a, q - k]];
    };
    const N: [number, number][] = [[0, 1], [0, 1], [1, 0], [1, 0], [0, -1], [0, -1], [-1, 0], [-1, 0]];
    const outer = ring(0), inner = ring(c);
    const yb = bot ? y0 + c : y0, yt = y1 - c;
    const band = (A: [number, number][], ya: number, na: number, sa: number, Bq: [number, number][], yb2: number, nb: number, sb: number) => {
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8, len = Math.hypot(outer[j][0] - outer[i][0], outer[j][1] - outer[i][1]);
        const o = this.vert(A[i][0], ya, A[i][1], N[i][0] * sa, na, N[i][1] * sa, 0, ya - y0);
        this.vert(A[j][0], ya, A[j][1], N[j][0] * sa, na, N[j][1] * sa, len, ya - y0);
        this.vert(Bq[j][0], yb2, Bq[j][1], N[j][0] * sb, nb, N[j][1] * sb, len, yb2 - y0);
        this.vert(Bq[i][0], yb2, Bq[i][1], N[i][0] * sb, nb, N[i][1] * sb, 0, yb2 - y0);
        this.tri(o, o + 1, o + 2); this.tri(o, o + 2, o + 3);
      }
    };
    const cap = (y: number, s: number) => {
      const o = this.count;
      for (const [x, z] of inner) this.vert(x, y, z, 0, s, 0, x - x0, z1 - z);
      for (let i = 1; i < 7; i++) s > 0 ? this.tri(o, o + i, o + i + 1) : this.tri(o, o + i + 1, o + i);
    };
    band(outer, yb, 0, 1, outer, yt, 0, 1);
    band(outer, yt, 0.25, 1, inner, y1, 1, 0.25);
    cap(y1, 1);
    if (bot) { band(inner, y0, -1, 0.25, outer, yb, -0.25, 1); cap(y0, -1); }
    return this;
  }
}

/** Lumpy soft body (bags, sacks, cloth) standing on y. `sq` squares it off; `pinch` narrows the top. */
export function blob(b: Batch, x: number, y: number, z: number, rx: number, h: number, rz: number, seed: number, sq = 2.5, pinch = 0.3, seg = 8, rows = 5) {
  const base = b.count;
  if (b instanceof SoftBatch && b.coarse) {
    if (Math.max(rx * 2, h) < b.coarse) return;
    seg = 5; rows = 2;
  }
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const rad = j === rows ? 0 : Math.max(0.05, (t < 0.3 ? 0.8 + t * 0.66 : 1 - (t - 0.3) * pinch * 1.3) * (j === rows - 1 ? 0.75 : 1));
    for (let i = 0; i <= seg; i++) {
      const a = ((i % seg) / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
      const e = 1 / (Math.abs(c) ** sq + Math.abs(s) ** sq) ** (1 / sq);
      const lump = 1 + 0.1 * Math.sin(a * 3 + seed * 7 + t * 4) + 0.06 * Math.sin(a * 5 - seed * 3 + t * 7);
      const r = rad * e * lump, ny = t < 0.3 ? -0.3 : (t - 0.3) * 1.6;
      b.vert(x + c * r * rx, y + h * (j === rows ? 1 : t * 1.05), z + s * r * rz, j === rows ? 0 : c, j === rows ? 1 : ny, j === rows ? 0 : s, a * rx, t * h);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const k = base + j * (seg + 1) + i; b.tri(k, k + 1, k + seg + 2); b.tri(k, k + seg + 2, k + seg + 1); }
}

/** Sagging cable between two points. */
export function cable(b: Batch, a: V3, c: V3, sag: number, r = 0.006, n = 6) {
  if (b instanceof SoftBatch && b.coarse) return;
  let p = a;
  for (let i = 1; i <= n; i++) {
    const t = i / n, q: V3 = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (c[2] - a[2]) * t];
    b.tube(p, q, r, 3); p = q;
  }
}

/** Rewrite the uvs of vertices from `from` as offsets from a centre, in radii. */
export function radialUv(b: Batch, from: number, x: number, z: number, r: number) {
  for (let i = from; i < b.count; i++) { b.uv.a[i * 2] = (b.pos.a[i * 3] - x) / r; b.uv.a[i * 2 + 1] = (b.pos.a[i * 3 + 2] - z) / r; }
}

/** Split built geometry by a per-triangle test on its first vertex. The parts share vertex buffers. */
export function split(g: THREE.BufferGeometry, test: (i: number) => boolean): [THREE.BufferGeometry | null, THREE.BufferGeometry | null] {
  const I = g.index!.array, P = g.attributes.position.array;
  const a: number[] = [], c: number[] = [];
  for (let i = 0; i < I.length; i += 3) (test(I[i]) ? a : c).push(I[i], I[i + 1], I[i + 2]);
  const part = (idx: number[]) => {
    if (!idx.length) return null;
    if (idx.length === I.length) return g;
    const o = new THREE.BufferGeometry();
    for (const k in g.attributes) o.setAttribute(k, g.attributes[k]);
    o.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (const i of idx) box.expandByPoint(v.fromArray(P, i * 3));
    o.boundingBox = box; o.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return o;
  };
  return [part(a), part(c)];
}
