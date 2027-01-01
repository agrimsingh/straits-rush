import * as THREE from 'three';
import type { Vec3 } from '../../../sim/kart/types';

export type RGB = [number, number, number];

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** sRGB hex to linear. */
export function rgb(hex: number, k = 1): RGB {
  const c = new THREE.Color(hex);
  return [c.r * k, c.g * k, c.b * k];
}
export const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
export const up = (a: Vec3, d: number): Vec3 => ({ x: a.x, y: a.y + d, z: a.z });

/** Local frame: origin plus unit axes. */
export interface Frame {
  o: Vec3;
  x: Vec3;
  y: Vec3;
  z: Vec3;
}
export const IDENT: Frame = { o: v3(0, 0, 0), x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };
/** Frame with local -Z along heading, +X to the right (three.js convention). */
export function frame(o: Vec3, heading: number): Frame {
  const s = Math.sin(heading);
  const c = Math.cos(heading);
  return { o, x: v3(c, 0, -s), y: v3(0, 1, 0), z: v3(s, 0, c) };
}
export function fp(f: Frame, x: number, y: number, z: number): Vec3 {
  return {
    x: f.o.x + f.x.x * x + f.y.x * y + f.z.x * z,
    y: f.o.y + f.x.y * x + f.y.y * y + f.z.y * z,
    z: f.o.z + f.x.z * x + f.y.z * y + f.z.z * z,
  };
}

/** Accumulates flat or smooth triangles with vertex colour, uv and an extra vec4. */
export class Batch {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  extra: Record<string, number[]> = {};
  cur: Record<string, number[]> = {};

  constructor(public extraNames: string[] = []) {
    for (const n of extraNames) {
      this.extra[n] = [];
      this.cur[n] = [0, 0, 0, 0];
    }
  }
  get count(): number {
    return this.pos.length / 3;
  }
  vert(p: Vec3, n: Vec3, c: RGB, u = 0, v = 0): number {
    const i = this.count;
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(c[0], c[1], c[2]);
    this.uv.push(u, v);
    for (const k of this.extraNames) {
      const e = this.cur[k];
      this.extra[k].push(e[0], e[1], e[2], e[3]);
    }
    return i;
  }
  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }
  /** Quad a-b-c-d counter-clockwise when seen from the front. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: RGB, uv?: number[], col2: RGB = col): void {
    const n = faceNormal(a, b, d, c);
    if (!n) return;
    const t = uv ?? [0, 0, 1, 0, 1, 1, 0, 1];
    const i = this.vert(a, n, col, t[0], t[1]);
    this.vert(b, n, col, t[2], t[3]);
    this.vert(c, n, col2, t[4], t[5]);
    this.vert(d, n, col2, t[6], t[7]);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Quad whose normal faces `towards`. */
  quadFace(a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: RGB, towards: Vec3, col2: RGB = col): void {
    const n = faceNormal(a, b, d, c);
    if (!n) return;
    if (n.x * towards.x + n.y * towards.y + n.z * towards.z < 0) this.quad(b, a, d, c, col, undefined, col2);
    else this.quad(a, b, c, d, col, undefined, col2);
  }
  face3(a: Vec3, b: Vec3, c: Vec3, col: RGB, towards: Vec3): void {
    const n = faceNormal(a, b, c, c);
    if (!n) return;
    const flip = n.x * towards.x + n.y * towards.y + n.z * towards.z < 0;
    const m = flip ? v3(-n.x, -n.y, -n.z) : n;
    const i = this.vert(a, m, col);
    this.vert(b, m, col);
    this.vert(c, m, col);
    if (flip) this.tri(i, i + 2, i + 1);
    else this.tri(i, i + 1, i + 2);
  }
  /** Box from min to max in frame space. `ao` darkens the bottom. */
  box(f: Frame, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: RGB, ao = 1, open = false): void {
    const P = (x: number, y: number, z: number) => fp(f, x, y, z);
    const lo = ao === 1 ? col : mul(col, ao);
    this.quad(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), lo, undefined, col);
    this.quad(P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), lo, undefined, col);
    this.quad(P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), lo, undefined, col);
    this.quad(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), lo, undefined, col);
    if (open) return;
    this.quad(P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0), col);
    this.quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), mul(lo, 0.7));
  }
  /** Vertical tapered cylinder in world space. */
  cyl(base: Vec3, r0: number, r1: number, h: number, col: RGB, seg = 10, ao = 0.8, cap = true): void {
    this.tube(base, up(base, h), r0, r1, col, seg, ao, cap);
  }
  tube(a: Vec3, b: Vec3, r0: number, r1: number, col: RGB, seg = 8, ao = 1, cap = false): void {
    const ax = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
    if (ax.lengthSq() < 1e-8) return;
    ax.normalize();
    const t = new THREE.Vector3().crossVectors(ax, Math.abs(ax.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const s = new THREE.Vector3().crossVectors(ax, t);
    const i0 = this.count;
    const lo = mul(col, ao);
    const ring: Vec3[] = [];
    for (let i = 0; i <= seg; i++) {
      const an = (i / seg) * Math.PI * 2;
      const n = v3(t.x * Math.cos(an) + s.x * Math.sin(an), t.y * Math.cos(an) + s.y * Math.sin(an), t.z * Math.cos(an) + s.z * Math.sin(an));
      ring.push(add(b, n, r1));
      this.vert(add(a, n, r0), n, lo);
      this.vert(ring[i], n, col);
      if (i > 0) {
        const k = i0 + i * 2 - 2;
        this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1);
      }
    }
    if (cap) for (let i = 0; i < seg; i++) this.face3(b, ring[i], ring[i + 1], col, ax);
  }
  append(o: Batch): void {
    const base = this.count;
    const cat = (a: number[], b: number[]) => { for (let i = 0; i < b.length; i++) a.push(b[i]); };
    cat(this.pos, o.pos); cat(this.nor, o.nor); cat(this.col, o.col); cat(this.uv, o.uv);
    for (const k of this.extraNames) cat(this.extra[k], o.extra[k]);
    for (let i = 0; i < o.idx.length; i++) this.idx.push(o.idx[i] + base);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    for (const k of this.extraNames) g.setAttribute(k, new THREE.Float32BufferAttribute(this.extra[k], 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

function faceNormal(a: Vec3, b: Vec3, d: Vec3, c: Vec3): Vec3 | null {
  let ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  let vx = d.x - a.x, vy = d.y - a.y, vz = d.z - a.z;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  let l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) {
    ux = c.x - a.x; uy = c.y - a.y; uz = c.z - a.z;
    vx = d.x - b.x; vy = d.y - b.y; vz = d.z - b.z;
    nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
    l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return null;
  }
  return v3(nx / l, ny / l, nz / l);
}
