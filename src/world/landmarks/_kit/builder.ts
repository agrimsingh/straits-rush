import * as THREE from 'three';
import type { BakeSpec } from './bake/spec';
import { kitMaterial, applyMaterialHook, surface, type Surface, type SurfaceSpec } from './material';
import { ringCCW, rng, tierLevel, type DetailTier, type Lod, type QualityTier, type Ring, type Vec2, type Vec3 } from './meta';

class Grow<T extends Float32Array | Uint32Array> {
  a: T; n = 0;
  constructor(private make: (n: number) => T, cap = 4096) { this.a = make(cap); }
  need(k: number) {
    if (this.n + k <= this.a.length) return;
    const b = this.make(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a); this.a = b;
  }
  view() { return this.a.slice(0, this.n); }
}
const f32 = (n: number) => new Float32Array(n);
const u32 = (n: number) => new Uint32Array(n);

class Bucket {
  pos = new Grow(f32); nrm = new Grow(f32); uv = new Grow(f32); col = new Grow(f32); info = new Grow(f32); idx = new Grow(u32);
  constructor(public key: string, public custom?: THREE.Material, public uber?: THREE.Material) {}
  get count() { return this.pos.n / 3; }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.count;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.view(), 3));
    const nrm = new Int16Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) nrm[i * 4 + k] = Math.round(this.nrm.a[i * 3 + k] * 32767);
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nrm, 4), 3, 0, true));
    g.setAttribute(this.custom ? 'uv' : 'lmUv', new THREE.BufferAttribute(this.uv.view(), 2));
    const col = new Uint16Array(n * 4);
    for (let i = 0; i < n * 4; i++) col[i] = Math.round(Math.min(1, Math.max(0, this.col.a[i])) * 65535);
    g.setAttribute(this.custom ? 'color' : 'lmColor', new THREE.BufferAttribute(col, 4, true));
    if (!this.custom) g.setAttribute('lmInfo', new THREE.BufferAttribute(this.info.view(), 3));
    g.setIndex(new THREE.BufferAttribute(this.idx.view(), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

export type Surf = Surface | SurfaceSpec;
/** A value or a function of the vertex position in the current frame. */
export type Field = number | ((x: number, y: number, z: number) => number);
export interface Shade { ao?: Field; glow?: Field; phase?: Field; tint?: number | Field | readonly [number, number, number] }

export interface ExtrudeOpts {
  holes?: readonly Ring[];
  /** Emit top / bottom caps. Defaults: top true, bottom false. */
  top?: boolean | Surf;
  bottom?: boolean | Surf;
  sides?: boolean;
  /** Smooth normals across corners gentler than this many degrees. 0 = flat. Default 25. */
  smooth?: number;
  /** Scale u per facade run so a whole number of pattern cells fits. Default true for glazed patterns. */
  fit?: boolean;
  /** Vertical subdivisions, useful with per-vertex AO. Default 1. */
  rows?: number;
}
export interface LoftOpts {
  closed?: boolean;
  smooth?: number;
  /** Caps on the first and last ring. */
  capStart?: boolean | Surf;
  capEnd?: boolean | Surf;
  /** Smooth along the loft direction (default true). */
  smoothAlong?: boolean;
  flip?: boolean;
}
export interface GridOpts {
  closeU?: boolean;
  flip?: boolean;
  /** Metric size of the uv domain; default measured from the surface. */
  size?: readonly [number, number];
  /** Skip cells where this returns false (i, j are cell indices). */
  mask?: (i: number, j: number) => boolean;
  flat?: boolean;
}
export interface TubeOpts { radial?: number; caps?: boolean; closed?: boolean; twist?: number; up?: Vec3 }

const v3 = (p: Vec3) => new THREE.Vector3(p[0], p[1], p[2]);
const tmpN = new THREE.Vector3();
const tmpP = new THREE.Vector3();

function isSurface(s: Surf): s is Surface { return typeof (s as Surface).index === 'number' && 'key' in s; }
const fieldAt = (f: Field | undefined, d: number, x: number, y: number, z: number) => f === undefined ? d : typeof f === 'number' ? f : f(x, y, z);

interface Part { bake?: BakeSpec; name: string; pivot: Vec3; buckets: Map<string, Bucket>; children: THREE.Object3D[] }
export interface DetailOpts {
  /** 'inherit' (default) takes baked light from the nearest baked surface of the same part; 'none' uses the unbaked fallback. */
  light?: 'inherit' | 'none';
  /** Cast shadows directly in the nearest cascade. Default false. */
  shadow?: boolean;
}
interface Detail { b: MeshBuilder; part: string; opts: Required<DetailOpts>; early?: Set<THREE.Material> }

/**
 * Accumulates geometry in the landmark's local frame and merges it into one mesh per material.
 * UVs are in metres: u runs horizontally along walls, v is height (local y) for vertical faces.
 */
export class MeshBuilder {
  readonly rand: () => number;
  private parts = new Map<string, Part>();
  private part: Part;
  private m = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  private mirrored = false;
  private stack: { m: THREE.Matrix4; shade: Shade }[] = [];
  private sh: Shade = {};
  private tintRgb: [number, number, number] = [1, 1, 1];
  private cur!: Surface;
  /** Substitutes surfaces as they are used (bake overrides). */
  remap?: (s: Surface) => Surface;
  /** Installed by the runtime to prepare overrides for bakePart(). */
  onBakePart?: (name: string, spec: BakeSpec) => ((s: Surface) => Surface) | undefined;
  private b!: Bucket;

  /** Quality tier being built. Add geometry for higher tiers with detail(). */
  readonly tier: QualityTier;
  private details = new Map<string, Detail>();
  private isDetail = false;
  private skin?: { d: MeshBuilder; skins: ReadonlyMap<Surface, Surface>; lift: number; from: number; to: number; on: boolean };
  constructor(readonly lod: Lod, readonly seed: string | number = 1, tier: QualityTier = 'medium') {
    this.tier = tier;
    this.rand = rng(seed);
    this.part = this.getPart('');
  }
  /** Pick a value by LOD. */
  pick<T>(a: T, b: T, c?: T): T { return this.lod === 0 ? a : this.lod === 1 ? b : (c ?? b); }
  get near() { return this.lod === 0; }
  /** Whether this build is for `tier` or a higher one. */
  atLeast(tier: QualityTier): boolean { return tierLevel(this.tier) >= tierLevel(tier); }

  /**
   * Extra LOD0 geometry for `tier` and above. It is built in the current frame with its own random stream and
   * kept out of the bake fingerprint, so the medium bake stays valid. Await the result of an async callback.
   */
  detail(tier: DetailTier | 'medium', fn: (d: MeshBuilder) => unknown, o: DetailOpts = {}): void | Promise<void> {
    if (this.lod !== 0 || !this.atLeast(tier)) return;
    const run = (d: MeshBuilder) => { const r = fn(d); return r instanceof Promise ? r.then(() => undefined) : undefined; };
    if (this.isDetail) return run(this);
    const part = this.part.bake ? this.part.name.slice(5) : '';
    const opts = { light: o.light ?? 'inherit', shadow: o.shadow ?? false };
    const key = `${part}|${opts.light}|${opts.shadow}`;
    let d = this.details.get(key);
    if (!d) {
      d = { b: new MeshBuilder(0, `${this.seed}:detail:${part}`, this.tier), part, opts };
      d.b.isDetail = true;
      this.details.set(key, d);
    }
    const b = d.b;
    b.m = this.m.clone();
    if (this.part.name && !this.part.bake) { const p = this.part.pivot; b.m.premultiply(new THREE.Matrix4().makeTranslation(p[0], p[1], p[2])); }
    b.sh = this.sh; b.stack = []; b.remap = this.remap; b.sync();
    return run(b);
  }

  /**
   * Run fn and copy every face it draws with a surface in `skins` into a detail layer, moved `lift` metres
   * outward. The copy keeps the UVs and per-vertex glow; the base geometry and its bake stay as they are.
   * Copies with a material of their own draw first, so the faces they hide are not shaded.
   */
  overlay(tier: DetailTier | 'medium', skins: ReadonlyMap<Surface, Surface>, lift: number, fn: () => void, o: DetailOpts = { light: 'none' }) {
    let d: MeshBuilder | undefined;
    if (!this.isDetail) this.detail(tier, (x) => { d = x; }, o);
    if (!d) return fn();
    for (const e of this.details.values()) if (e.b === d) for (const k of skins.values()) if (k.uber) (e.early ??= new Set()).add(k.uber);
    this.skin = { d, skins, lift, from: 0, to: 0, on: false };
    try { fn(); } finally { this.skin = undefined; }
  }

  // ---------- state ----------
  private sync() {
    this.nm.getNormalMatrix(this.m);
    this.mirrored = this.m.determinant() < 0;
    this.setTint();
  }
  private setTint() {
    const t = this.sh.tint;
    if (Array.isArray(t)) this.tintRgb = [t[0], t[1], t[2]];
    else this.tintRgb = [1, 1, 1];
  }
  save(): this { this.stack.push({ m: this.m.clone(), shade: this.sh }); return this; }
  restore(): this { const s = this.stack.pop(); if (s) { this.m = s.m; this.sh = s.shade; this.sync(); } return this; }
  transform(mat: THREE.Matrix4): this { this.m.multiply(mat); this.sync(); return this; }
  translate(x: number, y: number, z: number): this { return this.transform(new THREE.Matrix4().makeTranslation(x, y, z)); }
  rotateY(a: number): this { return this.transform(new THREE.Matrix4().makeRotationY(a)); }
  rotateX(a: number): this { return this.transform(new THREE.Matrix4().makeRotationX(a)); }
  rotateZ(a: number): this { return this.transform(new THREE.Matrix4().makeRotationZ(a)); }
  scale(x: number, y = x, z = x): this { return this.transform(new THREE.Matrix4().makeScale(x, y, z)); }
  /** Run fn inside a translated and Y-rotated frame. */
  at(x: number, y: number, z: number, rotY: number, fn: () => void): this {
    this.save().translate(x, y, z); if (rotY) this.rotateY(rotY); fn(); return this.restore();
  }
  /** Run fn with overriding per-vertex shading (AO, glow multiplier, phase, tint). */
  shade(s: Shade, fn: () => void): this {
    const prev = this.sh; this.sh = { ...prev, ...s }; this.setTint(); fn(); this.sh = prev; this.setTint(); return this;
  }
  private getPart(name: string, pivot: Vec3 = [0, 0, 0]): Part {
    let p = this.parts.get(name);
    if (!p) { p = { name, pivot, buckets: new Map(), children: [] }; this.parts.set(name, p); }
    return p;
  }
  /**
   * Put geometry into a separately movable group (each part costs its own draw calls).
   * Geometry inside fn is still given in landmark-local coords; the resulting Object3D is positioned at `pivot`.
   */
  group(name: string, pivot: Vec3, fn: () => void): this {
    const prev = this.part, pm = this.m;
    this.part = this.getPart(name, pivot);
    this.m = new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]).multiply(pm);
    this.sync(); fn();
    this.part = prev; this.m = pm; this.sync(); return this;
  }
  /**
   * Build an independently baked part. Its geometry gets its own meshes and lightmap, stored under
   * landmarks/<id>/<name>/. Accepts an async callback; await the result.
   */
  bakePart(name: string, spec: BakeSpec, fn: () => void | Promise<void>): void | Promise<void> {
    if (this.isDetail) throw new Error('bakePart() cannot be used inside detail()');
    const prev = this.part, remap = this.remap;
    this.part = this.getPart('bake/' + name); this.part.bake = spec;
    this.remap = this.onBakePart?.(name, spec);
    const end = () => { this.part = prev; this.remap = remap; };
    let r: void | Promise<void>;
    try { r = fn(); } catch (e) { end(); throw e; }
    if (r) return r.finally(end);
    end();
  }
  /** Attach a custom object (custom shader mesh, sprites) in the current frame. */
  add(obj: THREE.Object3D): this {
    obj.updateMatrix(); obj.applyMatrix4(this.m); this.part.children.push(obj); return this;
  }

  // ---------- low level ----------
  begin(s: Surf): this {
    this.cur = isSurface(s) ? s : surface(s);
    if (this.remap) this.cur = this.remap(this.cur);
    let b = this.part.buckets.get(this.cur.key);
    if (!b) { b = new Bucket(this.cur.key, this.cur.material, this.cur.uber); this.part.buckets.set(this.cur.key, b); }
    this.b = b;
    const k = this.skin;
    if (k) {
      const r = k.skins.get(s as Surface);
      k.on = !!r;
      if (r) {
        k.d.m = this.m; k.d.nm = this.nm; k.d.mirrored = this.mirrored; k.d.sh = { glow: this.sh.glow };
        k.d.begin(r); k.from = b.count; k.to = k.d.b.count;
      }
    }
    return this;
  }
  /** Append one vertex after begin(). Returns its index. */
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    const b = this.b, s = this.cur, sh = this.sh;
    b.pos.need(3); b.nrm.need(3); b.uv.need(2); b.col.need(4); b.info.need(3);
    const i = b.pos.n / 3;
    tmpP.set(x, y, z).applyMatrix4(this.m);
    tmpN.set(nx, ny, nz).applyMatrix3(this.nm).normalize();
    const P = b.pos.a; P[b.pos.n++] = tmpP.x; P[b.pos.n++] = tmpP.y; P[b.pos.n++] = tmpP.z;
    const N = b.nrm.a; N[b.nrm.n++] = tmpN.x; N[b.nrm.n++] = tmpN.y; N[b.nrm.n++] = tmpN.z;
    b.uv.a[b.uv.n++] = u; b.uv.a[b.uv.n++] = v;
    const k = typeof sh.tint === 'number' || typeof sh.tint === 'function' ? fieldAt(sh.tint, 1, x, y, z) : 1;
    const C = b.col.a;
    C[b.col.n++] = s.rgb[0] * this.tintRgb[0] * k; C[b.col.n++] = s.rgb[1] * this.tintRgb[1] * k; C[b.col.n++] = s.rgb[2] * this.tintRgb[2] * k;
    C[b.col.n++] = fieldAt(sh.ao, 1, x, y, z);
    const I = b.info.a;
    I[b.info.n++] = s.index; I[b.info.n++] = fieldAt(sh.glow, 1, x, y, z); I[b.info.n++] = fieldAt(sh.phase, 0, x, y, z);
    const o = this.skin;
    if (o?.on) o.d.vert(x + nx * o.lift, y + ny * o.lift, z + nz * o.lift, nx, ny, nz, u, v);
    return i;
  }
  tri(a: number, b: number, c: number) {
    const I = this.b.idx; I.need(3);
    I.a[I.n++] = a;
    if (this.mirrored) { I.a[I.n++] = c; I.a[I.n++] = b; } else { I.a[I.n++] = b; I.a[I.n++] = c; }
    const o = this.skin;
    if (o?.on) { const n = o.to - o.from; o.d.tri(a + n, b + n, c + n); }
  }
  private face(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  // ---------- primitives ----------
  /** Flat quad, counter-clockwise when seen from the front. UVs default to metric. */
  quad(s: Surf, a: Vec3, b: Vec3, c: Vec3, d: Vec3, uv?: readonly [number, number, number, number]): this {
    this.begin(s);
    const A = v3(a), e1 = v3(b).sub(A), e2 = v3(d).sub(A);
    const n = new THREE.Vector3().crossVectors(e1, v3(c).sub(A)).normalize();
    const [u0, v0, u1, v1] = uv ?? [0, 0, e1.length(), e2.length()];
    this.face(
      this.vert(a[0], a[1], a[2], n.x, n.y, n.z, u0, v0), this.vert(b[0], b[1], b[2], n.x, n.y, n.z, u1, v0),
      this.vert(c[0], c[1], c[2], n.x, n.y, n.z, u1, v1), this.vert(d[0], d[1], d[2], n.x, n.y, n.z, u0, v1));
    return this;
  }
  /** Flat convex polygon or triangle fan, counter-clockwise from the front. */
  poly(s: Surf, pts: readonly Vec3[]): this {
    this.begin(s);
    const n = new THREE.Vector3();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      n.x += (p[1] - q[1]) * (p[2] + q[2]); n.y += (p[2] - q[2]) * (p[0] + q[0]); n.z += (p[0] - q[0]) * (p[1] + q[1]);
    }
    n.normalize();
    const t = Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize();
    const bt = new THREE.Vector3().crossVectors(n, t);
    const ids = pts.map((p) => { const P = v3(p); return this.vert(p[0], p[1], p[2], n.x, n.y, n.z, P.dot(t), P.dot(bt)); });
    for (let i = 1; i < ids.length - 1; i++) this.tri(ids[0], ids[i], ids[i + 1]);
    return this;
  }
  /** Horizontal polygon at height y. */
  cap(s: Surf, ring: Ring, y: number, down = false, holes: readonly Ring[] = []): this {
    this.begin(s);
    const outer = ringCCW(ring);
    const hs = holes.map((h) => ringCCW(h).reverse());
    const all = [...outer, ...hs.flat()];
    const tris = THREE.ShapeUtils.triangulateShape(outer.map((p) => new THREE.Vector2(p[0], p[1])), hs.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1]))));
    const ny = down ? -1 : 1;
    const base = this.b.count;
    for (const p of all) this.vert(p[0], y, p[1], 0, ny, 0, p[0], -p[1]);
    for (const [i, j, k] of tris) {
      const A = all[i], B = all[j], C = all[k];
      // signed y of (B-A)x(C-A)
      const cy = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
      if ((cy > 0) !== down) this.tri(base + i, base + j, base + k); else this.tri(base + i, base + k, base + j);
    }
    return this;
  }

  private walls(s: Surf, r: readonly Vec2[], closed: boolean, y0: number, y1: number, o: ExtrudeOpts) {
    this.begin(s);
    const n = r.length, segs = closed ? n : n - 1;
    const cosT = Math.cos(((o.smooth ?? 25) * Math.PI) / 180) - 1e-6;
    const dir: [number, number, number][] = [];
    for (let i = 0; i < segs; i++) {
      const p = r[i], q = r[(i + 1) % n];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1e-9;
      dir.push([(q[0] - p[0]) / l, (q[1] - p[1]) / l, l]);
    }
    const joined = (i: number) => { // is the corner at vertex i smooth
      if (!closed && (i === 0 || i === n - 1)) return false;
      if ((o.smooth ?? 25) <= 0) return false;
      const a = dir[(i - 1 + segs) % segs], b = dir[i % segs];
      return a[0] * b[0] + a[1] * b[1] > cosT;
    };
    const pat = this.cur.spec.pattern;
    const fit = o.fit ?? (pat === 'windows' || pat === 'curtain' || pat === 'fins');
    // group into runs
    let start = 0;
    if (closed) { for (let i = 0; i < n; i++) if (!joined(i)) { start = i; break; } }
    const cw = this.cur.cell[0];
    const rows = o.rows ?? 1;
    let i = 0;
    while (i < segs) {
      let j = i + 1;
      while (j < segs && joined((start + j) % n)) j++;
      let len = 0;
      for (let k = i; k < j; k++) len += dir[(start + k) % segs][2];
      const sc = fit ? (Math.max(1, Math.round(len / cw)) * cw) / len : 1;
      const uoff = fit ? 0 : (start + i) * 7.0;
      let u = uoff;
      for (let k = i; k < j; k++) {
        const e = (start + k) % segs, p = r[e], q = r[(e + 1) % n], d = dir[e];
        const nAt = (vi: number): [number, number] => {
          if (!joined(vi)) return [-d[1], d[0]];
          const a = dir[(vi - 1 + segs) % segs], b = dir[vi % segs];
          const x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z) || 1;
          return [-z / l, x / l];
        };
        const n0 = nAt(e), n1 = nAt(closed ? (e + 1) % n : e + 1), u1 = u + d[2] * sc;
        let a = this.vert(p[0], y0, p[1], n0[0], 0, n0[1], u, y0);
        let b = this.vert(q[0], y0, q[1], n1[0], 0, n1[1], u1, y0);
        for (let rw = 1; rw <= rows; rw++) {
          const y = y0 + ((y1 - y0) * rw) / rows;
          const c = this.vert(q[0], y, q[1], n1[0], 0, n1[1], u1, y);
          const dd = this.vert(p[0], y, p[1], n0[0], 0, n0[1], u, y);
          this.face(a, b, c, dd); a = dd; b = c;
        }
        u = u1;
      }
      i = j;
    }
  }
  /** Vertical wall along an open polyline. Front faces to the right of travel seen from above. */
  wall(s: Surf, pts: Ring, y0: number, y1: number, o: ExtrudeOpts = {}): this { this.walls(s, pts, false, y0, y1, o); return this; }

  /** Extrude a footprint between heights y0 and y1. */
  extrude(s: Surf, ring: Ring, y0: number, y1: number, o: ExtrudeOpts = {}): this {
    const r = ringCCW(ring);
    if (o.sides !== false) {
      this.walls(s, r, true, y0, y1, o);
      for (const h of o.holes ?? []) this.walls(s, ringCCW(h).reverse(), true, y0, y1, o);
    }
    const pickS = (c: boolean | Surf) => (c === true ? s : (c as Surf));
    if (o.top !== false) this.cap(pickS(o.top ?? true), r, y1, false, o.holes);
    if (o.bottom) this.cap(pickS(o.bottom), r, y0, true, o.holes);
    return this;
  }
  /** Axis-aligned box from min to max corner. */
  box(s: Surf, min: Vec3, max: Vec3, o: ExtrudeOpts = {}): this {
    return this.extrude(s, [[min[0], min[2]], [max[0], min[2]], [max[0], max[2]], [min[0], max[2]]], min[1], max[1], o);
  }
  /** Box standing on (x, y0, z) at the centre of its base, size w × h × d. */
  block(s: Surf, x: number, y0: number, z: number, w: number, h: number, d: number, o: ExtrudeOpts & { rotY?: number; bevel?: number } = {}): this {
    const ring: Vec2[] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
    return this.at(x, 0, z, o.rotY ?? 0, () => {
      const bv = this.lod === 0 ? Math.min(o.bevel ?? 0, w / 3, d / 3, h / 2) : 0;
      if (bv > 0) {
        this.extrude(s, ring, y0, y0 + h - bv, { ...o, top: false });
        const inner: Vec2[] = ring.map(([a, b]) => [a - Math.sign(a) * bv, b - Math.sign(b) * bv]);
        this.loft(s, [lift(ring, y0 + h - bv), lift(inner, y0 + h)], { smooth: 0, smoothAlong: false, capEnd: o.top ?? true });
      } else this.extrude(s, ring, y0, y0 + h, o);
    });
  }

  /**
   * Skin a list of 3D rings with equal vertex counts, ordered bottom to top.
   * Closed rings are re-wound automatically so normals face outward.
   */
  loft(s: Surf, sections: readonly (readonly Vec3[])[], o: LoftOpts = {}): this {
    const closed = o.closed ?? true;
    let secs = sections.map((r) => r.slice());
    const n = secs[0].length;
    if (closed) {
      let area = 0;
      for (const r of secs) for (let i = 0; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; area -= p[0] * q[2] - q[0] * p[2]; }
      if (area < 0) secs = secs.map((r) => r.reverse());
    }
    if (o.flip) secs = secs.map((r) => r.reverse());
    this.begin(s);
    const P = secs.map((r) => r.map(v3));
    const S = P.length, E = closed ? n : n - 1;
    const cosT = Math.cos(((o.smooth ?? 30) * Math.PI) / 180) - 1e-6;
    // face normals
    const fn: THREE.Vector3[][] = [];
    for (let k = 0; k < S - 1; k++) {
      const row: THREE.Vector3[] = [];
      for (let i = 0; i < E; i++) {
        const a = P[k][i], b = P[k][(i + 1) % n], c = P[k + 1][(i + 1) % n], d = P[k + 1][i];
        row.push(new THREE.Vector3().crossVectors(c.clone().sub(a), d.clone().sub(b)).normalize());
      }
      fn.push(row);
    }
    // uvs from the middle section
    const ref = P.reduce((best, r) => (perim(r) > perim(best) ? r : best), P[0]);
    const us = [0];
    for (let i = 0; i < E; i++) us.push(us[i] + ref[i].distanceTo(ref[(i + 1) % n]));
    const along = o.smoothAlong ?? true;
    const outward = new THREE.Vector3();
    const nrm = (k: number, i: number, ci: number, ck: number) => {
      const f = fn[k][i];
      outward.copy(f);
      const other = ci === i ? i - 1 : i + 1;
      const oi = closed ? (other + E) % E : other;
      const ok = (o.smooth ?? 30) > 0 && oi >= 0 && oi < E && fn[k][oi].dot(f) > cosT;
      if (ok) outward.add(fn[k][oi]);
      if (along) {
        const kk = ck === k ? k - 1 : k + 1;
        if (kk >= 0 && kk < S - 1 && fn[kk][i].dot(f) > 0.5) {
          outward.add(fn[kk][i]);
          if (ok && fn[kk][oi].dot(f) > cosT) outward.add(fn[kk][oi]);
        }
      }
      return outward.normalize();
    };
    for (let k = 0; k < S - 1; k++) for (let i = 0; i < E; i++) {
      const V = (ck: number, ci: number, u: number) => { const p = P[ck][ci % n], q = nrm(k, i, ci, ck); return this.vert(p.x, p.y, p.z, q.x, q.y, q.z, u, p.y); };
      this.face(V(k, i, us[i]), V(k, i + 1, us[i + 1]), V(k + 1, i + 1, us[i + 1]), V(k + 1, i, us[i]));
    }
    const capOf = (c: boolean | Surf | undefined, r: Vec3[], up: boolean) => {
      if (!c) return;
      const cs = c === true ? s : c;
      if (r.every((p) => Math.abs(p[1] - r[0][1]) < 1e-4)) this.cap(cs, r.map((p) => [p[0], p[2]] as Vec2), r[0][1], !up);
      else this.poly(cs, up ? r : r.slice().reverse());
    };
    capOf(o.capStart, secs[0], false); capOf(o.capEnd, secs[S - 1], true);
    return this;
  }

  /**
   * Parametric surface. f(u, v) with u, v in [0,1] returns a point. With u → right and v → up the front faces the viewer.
   */
  grid(s: Surf, nu: number, nv: number, f: (u: number, v: number) => Vec3, o: GridOpts = {}): this {
    this.begin(s);
    const P: THREE.Vector3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(v3(f(i / nu, j / nv)));
    const at = (i: number, j: number) => P[j * (nu + 1) + i];
    let W = 0, H = 0;
    if (o.size) [W, H] = o.size;
    else {
      for (let j = 0; j <= nv; j++) { let l = 0; for (let i = 0; i < nu; i++) l += at(i, j).distanceTo(at(i + 1, j)); W = Math.max(W, l); }
      for (let i = 0; i <= nu; i++) { let l = 0; for (let j = 0; j < nv; j++) l += at(i, j).distanceTo(at(i, j + 1)); H = Math.max(H, l); }
    }
    const sgn = o.flip ? -1 : 1;
    const du = new THREE.Vector3(), dv = new THREE.Vector3(), n = new THREE.Vector3();
    const ids: number[] = [];
    if (!o.flat) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const i0 = o.closeU ? (i - 1 + nu) % nu : Math.max(0, i - 1), i1 = o.closeU ? (i + 1) % nu : Math.min(nu, i + 1);
      // avoid degenerate tangents at poles
      const jj = at(i0, j).distanceToSquared(at(i1, j)) < 1e-10 ? (j === 0 ? 1 : j - 1) : j;
      du.subVectors(at(i1, jj), at(i0, jj));
      dv.subVectors(at(i, Math.min(nv, j + 1)), at(i, Math.max(0, j - 1)));
      n.crossVectors(du, dv).normalize().multiplyScalar(sgn);
      const p = at(i, j);
      ids.push(this.vert(p.x, p.y, p.z, n.x, n.y, n.z, (i / nu) * W, (j / nv) * H));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (o.mask && !o.mask(i, j)) continue;
      let q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      if (o.flip) q = q.reverse();
      let id: number[];
      if (o.flat) {
        const [a, b, c, d] = q.map(([x, y]) => at(x, y));
        n.crossVectors(du.subVectors(c, a), dv.subVectors(d, b)).normalize();
        id = q.map(([x, y]) => { const p = at(x, y); return this.vert(p.x, p.y, p.z, n.x, n.y, n.z, (x / nu) * W, (y / nv) * H); });
      } else id = q.map(([x, y]) => ids[y * (nu + 1) + x]);
      this.face(id[0], id[1], id[2], id[3]);
    }
    return this;
  }

  /** Revolve a profile of [radius, y] points (bottom to top) about the vertical axis through (x, y, z). */
  lathe(s: Surf, profile: readonly Vec2[], x = 0, y = 0, z = 0, seg = 16, o: { from?: number; to?: number; flat?: boolean; crease?: boolean } = {}): this {
    const a0 = o.from ?? 0, a1 = o.to ?? Math.PI * 2, closedRev = o.to === undefined;
    this.begin(s);
    // per-segment normals in (r, y)
    const sn = profile.slice(0, -1).map((p, i) => {
      const q = profile[i + 1], dr = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l];
    });
    let rmax = 0; for (const p of profile) rmax = Math.max(rmax, p[0]);
    let vacc = 0;
    const pn = (k: number, nb: number) => {
      const a = sn[k], b = sn[nb];
      if (!b || o.crease || a[0] * b[0] + a[1] * b[1] < 0.75) return a;
      const m = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(m[0], m[1]);
      return [m[0] / l, m[1] / l];
    };
    if (o.flat) {
      const secs = profile.map(([r, h]) => Array.from({ length: closedRev ? seg : seg + 1 }, (_, i): Vec3 => {
        const a = a0 + ((a1 - a0) * i) / seg; return [x + Math.cos(a) * r, y + h, z - Math.sin(a) * r];
      }));
      return this.loft(s, secs, { closed: closedRev, smooth: 0, smoothAlong: false });
    }
    for (let k = 0; k < sn.length; k++) {
      const p = profile[k], q = profile[k + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n0 = pn(k, k - 1), n1 = pn(k, k + 1);
      let prevA = -1, prevB = -1;
      for (let i = 0; i <= seg; i++) {
        const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), sN = -Math.sin(a), u = (a - a0) * rmax;
        const A = this.vert(x + c * p[0], y + p[1], z + sN * p[0], c * n0[0], n0[1], sN * n0[0], u, vacc);
        const B = this.vert(x + c * q[0], y + q[1], z + sN * q[0], c * n1[0], n1[1], sN * n1[0], u, vacc + l);
        if (i > 0) {
          if (q[0] > 1e-6 && p[0] > 1e-6) this.face(prevA, A, B, prevB);
          else if (p[0] > 1e-6) this.tri(prevA, A, B);
          else if (q[0] > 1e-6) this.tri(prevA, B, prevB);
        }
        prevA = A; prevB = B;
      }
      vacc += l;
    }
    return this;
  }
  /** Vertical cylinder or frustum standing on (x, y0, z). */
  cylinder(s: Surf, x: number, y0: number, z: number, r: number, h: number, seg = 16, o: { rTop?: number; top?: boolean; bottom?: boolean; flat?: boolean } = {}): this {
    const rt = o.rTop ?? r;
    const prof: Vec2[] = [];
    if (o.bottom) prof.push([0, 0]);
    prof.push([r, 0], [rt, h]);
    if (o.top !== false && rt > 0) prof.push([0, h]);
    return this.lathe(s, prof, x, y0, z, seg, { flat: o.flat, crease: true });
  }
  /** Ellipsoid centred at c. */
  ellipsoid(s: Surf, c: Vec3, r: Vec3 | number, nu = 12, nv = 8): this {
    const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
    return this.grid(s, nu, nv, (u, v) => {
      const a = u * Math.PI * 2, b = (v - 0.5) * Math.PI;
      return [c[0] + Math.cos(b) * Math.cos(a) * rx, c[1] + Math.sin(b) * ry, c[2] - Math.cos(b) * Math.sin(a) * rz];
    }, { closeU: true });
  }

  /** Round tube swept along a polyline. radius may vary with t in [0,1]. */
  tube(s: Surf, path: readonly Vec3[], radius: number | ((t: number) => number), o: TubeOpts = {}): this {
    const seg = o.radial ?? this.pick(8, 5, 3);
    const prof: Vec2[] = Array.from({ length: seg }, (_, i) => { const a = (i / seg) * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; });
    const rf = typeof radius === 'number' ? () => radius : radius;
    return this.sweep(s, path, prof, { ...o, scale: rf, round: true, caps: o.caps ?? (this.lod === 0 && !o.closed) });
  }
  /**
   * Sweep a 2D profile [right, up] along a path. Normals face outward whichever way the profile winds.
   */
  sweep(s: Surf, path: readonly Vec3[], profile: readonly Vec2[], o: TubeOpts & { scale?: (t: number) => number; round?: boolean; open?: boolean } = {}): this {
    this.begin(s);
    let prof = profile.slice();
    let area = 0;
    for (let i = 0; i < prof.length; i++) { const p = prof[i], q = prof[(i + 1) % prof.length]; area += p[0] * q[1] - q[0] * p[1]; }
    if (area < 0 && !o.open) prof = prof.reverse();
    const P = path.map(v3), n = P.length, M = prof.length;
    const len = [0];
    for (let i = 1; i < n; i++) len.push(len[i - 1] + P[i].distanceTo(P[i - 1]));
    const total = len[n - 1] || 1;
    const frames: { t: THREE.Vector3; r: THREE.Vector3; u: THREE.Vector3 }[] = [];
    let up = v3(o.up ?? [0, 1, 0]);
    for (let i = 0; i < n; i++) {
      const a = o.closed ? P[(i - 1 + n - 1) % (n - 1)] : P[Math.max(0, i - 1)];
      const b = o.closed ? P[(i + 1) % (n - 1)] : P[Math.min(n - 1, i + 1)];
      const t = b.clone().sub(a).normalize();
      if (i === 0 && !o.up && Math.abs(t.dot(up)) > 0.95) up = new THREE.Vector3(0, 0, 1);
      let r = new THREE.Vector3().crossVectors(t, up);
      if (r.lengthSq() < 1e-8) r = frames[i - 1]?.r.clone() ?? new THREE.Vector3(1, 0, 0);
      r.normalize();
      const u = new THREE.Vector3().crossVectors(r, t).normalize();
      if (o.round && !o.up) up = u;
      frames.push({ t, r, u });
    }
    const E = o.open ? M - 1 : M;
    const pv = [0];
    for (let i = 0; i < E; i++) { const p = prof[i], q = prof[(i + 1) % M]; pv.push(pv[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
    const sc = (i: number) => (o.scale ? o.scale(len[i] / total) : 1);
    const en = (e: number) => { const p = prof[e % M], q = prof[(e + 1) % M], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; };
    const pos = new THREE.Vector3(), nn = new THREE.Vector3();
    const place = (i: number, k: number, nx: number, ny: number, out: THREE.Vector3, nOut: THREE.Vector3) => {
      const f = frames[i], p = prof[k % M], kk = sc(i);
      let px = p[0] * kk, py = p[1] * kk;
      if (o.twist) {
        const a = (o.twist * len[i]) / total, c = Math.cos(a), d = Math.sin(a);
        [px, py, nx, ny] = [px * c - py * d, px * d + py * c, nx * c - ny * d, nx * d + ny * c];
      }
      out.copy(P[i]).addScaledVector(f.r, px).addScaledVector(f.u, py);
      nOut.set(0, 0, 0).addScaledVector(f.r, nx).addScaledVector(f.u, ny);
    };
    const s0 = sc(0);
    if (o.round) {
      let prev: number[] = [];
      for (let i = 0; i < n; i++) {
        const cur: number[] = [];
        for (let k = 0; k <= M; k++) {
          const p = prof[k % M], l = Math.hypot(p[0], p[1]) || 1;
          place(i, k, p[0] / l, p[1] / l, pos, nn);
          cur.push(this.vert(pos.x, pos.y, pos.z, nn.x, nn.y, nn.z, len[i], pv[k] * s0));
        }
        if (i > 0) for (let k = 0; k < M; k++) this.face(prev[k], cur[k], cur[k + 1], prev[k + 1]);
        prev = cur;
      }
    } else {
      for (let e = 0; e < E; e++) {
        const [nx, ny] = en(e);
        let A = -1, B = -1;
        for (let i = 0; i < n; i++) {
          place(i, e, nx, ny, pos, nn);
          const a = this.vert(pos.x, pos.y, pos.z, nn.x, nn.y, nn.z, len[i], pv[e] * s0);
          place(i, e + 1, nx, ny, pos, nn);
          const b = this.vert(pos.x, pos.y, pos.z, nn.x, nn.y, nn.z, len[i], pv[e + 1] * s0);
          if (i > 0) this.face(A, a, b, B);
          A = a; B = b;
        }
      }
    }
    if (o.caps) for (const i of [0, n - 1]) {
      const t = frames[i].t.clone().multiplyScalar(i === 0 ? -1 : 1);
      const ids = prof.map((p, k) => { place(i, k, 0, 0, pos, nn); return this.vert(pos.x, pos.y, pos.z, t.x, t.y, t.z, p[0] * s0, p[1] * s0); });
      for (let k = 1; k < M - 1; k++) (i === 0 ? this.tri(ids[0], ids[k], ids[k + 1]) : this.tri(ids[0], ids[k + 1], ids[k]));
    }
    return this;
  }
  /** Rectangular beam between two points. */
  beam(s: Surf, a: Vec3, b: Vec3, w: number, h = w, caps = false): this {
    return this.sweep(s, [a, b], [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], { caps });
  }
  /** Round strut between two points. */
  strut(s: Surf, a: Vec3, b: Vec3, r: number, radial?: number): this {
    return this.tube(s, [a, b], r, { radial: radial ?? this.pick(6, 4, 3), caps: false });
  }

  /** Merge any three.js geometry. Keeps its UVs scaled by uvScale when given; otherwise projects metric UVs. */
  geometry(s: Surf, g: THREE.BufferGeometry, matrix?: THREE.Matrix4, uvScale?: readonly [number, number]): this {
    if (matrix) this.save().transform(matrix);
    this.begin(s);
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    const base = this.b.count;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
      let u: number, v: number;
      if (uvScale && U) { u = U.getX(i) * uvScale[0]; v = U.getY(i) * uvScale[1]; }
      else if (Math.abs(ny) > 0.7) { u = x; v = -z; }
      else { const l = Math.hypot(nx, nz) || 1; u = (x * nz - z * nx) / l; v = y; }
      this.vert(x, y, z, nx, ny, nz, u, v);
    }
    if (g.index) for (let i = 0; i < g.index.count; i += 3) this.tri(base + g.index.getX(i), base + g.index.getX(i + 1), base + g.index.getX(i + 2));
    else for (let i = 0; i < P.count; i += 3) this.tri(base + i, base + i + 1, base + i + 2);
    if (matrix) this.restore();
    return this;
  }

  /**
   * GPU-instanced copies of geometry built by fn around the origin. One draw call per material used in fn.
   * Prefer plain repetition for small counts.
   */
  instances(matrices: readonly THREE.Matrix4[], fn: (ib: MeshBuilder) => void, name = 'instances', o: { animated?: boolean } = {}): this {
    if (!matrices.length) return this;
    const ib = new MeshBuilder(this.lod, this.rand() * 1e9, this.tier);
    ib.remap = this.remap;
    fn(ib);
    for (const b of ib.parts.get('')!.buckets.values()) {
      const im = new THREE.InstancedMesh(b.geometry(), matFor(b), matrices.length);
      matrices.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.computeBoundingSphere(); im.computeBoundingBox();
      im.name = name;
      if (o.animated) { im.userData.lmAnimated = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
      setupMesh(im, passOf(b), this.lod);
      this.add(im);
    }
    return this;
  }

  /** Finish and return the merged meshes. */
  finish(): THREE.Group {
    const root = new THREE.Group();
    for (const p of this.parts.values()) {
      const target = p.name && !p.bake ? new THREE.Group() : root;
      const tag = p.bake ? p.name.slice(5) : '';
      if (p.bake) (root.userData.lmParts ??= {})[tag] = p.bake;
      if (target !== root) { target.userData.lmGroup = true; target.name = p.name; target.position.set(p.pivot[0], p.pivot[1], p.pivot[2]); root.add(target); }
      for (const b of p.buckets.values()) {
        if (!b.idx.n) continue;
        const mesh = new THREE.Mesh(b.geometry(), matFor(b));
        const own = (b.uber ?? b.custom)?.name.replace(/^landmark-/, '');
        mesh.name = 'lm-' + (own || b.key);
        if (!b.custom && !b.uber?.userData.deformed) mesh.userData.lmStatic = true;
        if (tag) mesh.userData.lmPart = tag;
        setupMesh(mesh, passOf(b), this.lod);
        target.add(mesh);
      }
      for (const c of p.children) { if (tag) c.userData.lmPart = tag; target.add(c); }
    }
    for (const d of this.details.values()) for (const c of [...d.b.finish().children]) {
      c.userData.lmDetail = d.opts;
      if (d.part) c.userData.lmPart = d.part;
      if (!c.userData.lmGroup) c.name = 'detail-' + c.name;
      // After contact shadows at -1 and before the base at 0.
      if (d.early?.has((c as THREE.Mesh).material as THREE.Material)) c.renderOrder = -0.5;
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.userData.lmDetail = d.opts;
        m.castShadow = d.opts.shadow && m.castShadow;
        if (m.castShadow && !m.userData.sharedGeometry) nearCascadeOnly(m);
      });
      root.add(c);
    }
    return root;
  }
}

function nearCascadeOnly(m: THREE.Mesh) {
  const g = m.geometry, { start, count } = g.drawRange;
  m.onBeforeShadow = (_r, _o, _c, cam) => {
    const o = cam as THREE.OrthographicCamera;
    if (o.isOrthographicCamera && (o.right - o.left) / 2 > 35) g.setDrawRange(0, 0);
  };
  m.onAfterShadow = () => g.setDrawRange(start, count);
}
function matFor(b: Bucket): THREE.Material {
  if (b.uber) return b.uber;
  if (b.custom) return b.custom.userData.landmarkKind ? b.custom : applyMaterialHook(b.custom, { kind: 'custom' });
  return kitMaterial(b.key as 'opaque');
}
const passOf = (b: Bucket) => (b.uber?.transparent ? 'glass' : b.key);
function setupMesh(m: THREE.Mesh, key: string, lod: Lod) {
  m.castShadow = key !== 'glass' && lod < 2;
  m.receiveShadow = key !== 'glass';
  if (key === 'glass') m.renderOrder = 2;
}
function perim(r: THREE.Vector3[]) { let l = 0; for (let i = 0; i < r.length; i++) l += r[i].distanceTo(r[(i + 1) % r.length]); return l; }

/** Lift a 2D ring to height y. */
export const lift = (r: Ring, y: number): Vec3[] => r.map((p) => [p[0], y, p[1]]);
/** Sample a smooth Catmull-Rom curve through points. */
export function spline(pts: readonly Vec3[], n = 32, closed = false): Vec3[] {
  const c = new THREE.CatmullRomCurve3(pts.map(v3), closed, 'centripetal');
  return c.getSpacedPoints(n).map((p) => [p.x, p.y, p.z] as Vec3);
}
/** Resample a ring to exactly n evenly spaced points, starting at its first vertex (CCW). */
export function resampleRing(r: Ring, n: number): [number, number][] {
  const R = ringCCW(r), L = [0];
  for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; L.push(L[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const out: [number, number][] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = (L[R.length] * i) / n;
    while (k < R.length - 1 && L[k + 1] < t) k++;
    const f = (t - L[k]) / (L[k + 1] - L[k] || 1), p = R[k], q = R[(k + 1) % R.length];
    out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]);
  }
  return out;
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export interface Edge { a: Vec2; b: Vec2; mid: Vec2; len: number; /** outward normal */ n: Vec2; /** rotationY so that local +X runs left→right seen from outside and local +Z points outward. */ rotY: number; /** heading facing outward (for anchors and signs) */ heading: number }
/** Edges of a ring, in CCW order. `b.at(e.mid[0], 0, e.mid[1], e.rotY, ...)` works in a facade frame (x along the wall, +z outward). */
export function ringEdges(r: Ring): Edge[] {
  const R = ringCCW(r);
  return R.map((a, i) => {
    const b = R[(i + 1) % R.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    return { a, b, len, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Vec2, n: [-dz, dx] as Vec2, rotY: Math.atan2(-dz, dx), heading: Math.atan2(dz, -dx) };
  });
}
/** Ellipse ring, CCW. */
export const ellipseRing = (cx: number, cz: number, rx: number, rz: number, n = 32, rotY = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2, x = Math.cos(t) * rx, z = -Math.sin(t) * rz, c = Math.cos(rotY), s = Math.sin(rotY);
    return [cx + x * c + z * s, cz - x * s + z * c];
  });
