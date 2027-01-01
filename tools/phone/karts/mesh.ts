/** Intermediate meshes, simplification and packing. */
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { MAGIC, STRIDE, V, type MeshHead, type Meta, type PackHead } from '../../../src/phone/karts/format';

export interface Vert {
  p: number[]; n: number[]; c: number[]; uv: number[];
  ao: number; share: number; r: number; m: number; e: number; coat: number; code: number;
  b0: number; b1: number; w: number; x: number;
  /** Morph target. */
  q?: number[];
}
export const vert = (o: Partial<Vert> = {}): Vert => ({ p: [0, 0, 0], n: [0, 1, 0], c: [1, 1, 1], uv: [0, 0], ao: 1, share: 0, r: 0.5, m: 0, e: 0, coat: 0, code: 0, b0: 0, b1: 0, w: 0, x: 0, ...o });
export const clone = (v: Vert): Vert => ({ ...v, p: v.p.slice(), n: v.n.slice(), c: v.c.slice(), uv: v.uv.slice(), q: v.q?.slice() });

export class Mesh {
  v: Vert[] = [];
  i: number[] = [];
  /** Indices after this many are deployable parts. */
  stowed = -1;
  own = false;
  get tris() { return this.i.length / 3; }
  add(v: Vert) { this.v.push(v); return this.v.length - 1; }
  append(o: Mesh) {
    const b = this.v.length;
    for (const v of o.v) this.v.push(v);
    for (const i of o.i) this.i.push(i + b);
    return this;
  }
  /** Subset of triangles. */
  filter(f: (a: Vert, b: Vert, c: Vert, t: number) => boolean): Mesh {
    const o = new Mesh(), map = new Map<number, number>();
    for (let t = 0; t < this.i.length; t += 3) {
      const [a, b, c] = [this.i[t], this.i[t + 1], this.i[t + 2]];
      if (!f(this.v[a], this.v[b], this.v[c], t / 3)) continue;
      for (const k of [a, b, c]) { let j = map.get(k); if (j === undefined) map.set(k, (j = o.add(this.v[k]))); o.i.push(j); }
    }
    return o;
  }
}

export function attr(g: THREE.BufferGeometry, k: string): Float32Array {
  const a = g.attributes[k] as THREE.BufferAttribute, n = a.itemSize, out = new Float32Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[i * n + c] = a.getComponent(i, c);
  return out;
}
export const indices = (g: THREE.BufferGeometry): Uint32Array => (g.index ? Uint32Array.from(g.index.array as ArrayLike<number>) : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i));

const lerp3 = (a: number[], b: number[], t: number) => a.map((x, k) => x + (b[k] - x) * t);
export function mixVert(a: Vert, b: Vert, t: number): Vert {
  const o = clone(t < 0.5 ? a : b);
  o.p = lerp3(a.p, b.p, t); o.n = norm(lerp3(a.n, b.n, t)); o.c = lerp3(a.c, b.c, t); o.uv = lerp3(a.uv, b.uv, t);
  o.ao = a.ao + (b.ao - a.ao) * t; o.share = a.share + (b.share - a.share) * t;
  o.r = a.r + (b.r - a.r) * t; o.m = a.m + (b.m - a.m) * t; o.e = a.e + (b.e - a.e) * t; o.coat = a.coat + (b.coat - a.coat) * t;
  if (a.b0 === b.b0 && a.b1 === b.b1) o.w = a.w + (b.w - a.w) * t;
  if (a.q && b.q) o.q = lerp3(a.q, b.q, t);
  return o;
}
export function norm(n: number[]) { const l = Math.hypot(n[0], n[1], n[2]); return l > 1e-6 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 1, 0]; }

/** Cut triangles along the zero line of `f`. `paint(v, side)` recolours each side's copies. */
export function cut(m: Mesh, f: (i: number) => number, active: (t: number) => boolean, paint: (v: Vert, neg: boolean, t: number) => void): { mesh: Mesh; f: number[] } {
  const o = new Mesh(), F: number[] = [];
  const side = [new Map<number, number>(), new Map<number, number>(), new Map<number, number>()];
  const edges = new Map<string, number>();
  const get = (i: number, s: number, t: number) => {
    let j = side[s].get(i);
    if (j === undefined) { const v = clone(m.v[i]); if (s < 2) paint(v, s === 0, t); side[s].set(i, (j = o.add(v))); F.push(f(i)); }
    return j;
  };
  const edge = (a: number, b: number, s: number, t: number) => {
    const [x, y] = a < b ? [a, b] : [b, a], k = `${x}_${y}_${s}`;
    let j = edges.get(k);
    if (j === undefined) {
      const u = Math.min(0.98, Math.max(0.02, f(x) / (f(x) - f(y))));
      const v = mixVert(m.v[x], m.v[y], u); paint(v, s === 0, t);
      edges.set(k, (j = o.add(v))); F.push(0);
    }
    return j;
  };
  for (let t = 0; t < m.i.length; t += 3) {
    const tri = [m.i[t], m.i[t + 1], m.i[t + 2]];
    if (!active(t / 3)) { for (const i of tri) o.i.push(get(i, 2, t / 3)); continue; }
    const s = tri.map((i) => (f(i) < 0 ? 0 : 1));
    if (s[0] === s[1] && s[1] === s[2]) { for (const i of tri) o.i.push(get(i, s[0], t / 3)); continue; }
    const k = s[0] !== s[1] && s[0] !== s[2] ? 0 : s[1] !== s[0] && s[1] !== s[2] ? 1 : 2;
    const a = tri[k], b = tri[(k + 1) % 3], c = tri[(k + 2) % 3], sa = s[k], sb = 1 - sa;
    o.i.push(get(a, sa, t / 3), edge(a, b, sa, t / 3), edge(a, c, sa, t / 3));
    const ab = edge(a, b, sb, t / 3), ac = edge(a, c, sb, t / 3), B = get(b, sb, t / 3), C = get(c, sb, t / 3);
    o.i.push(ab, B, C, ab, C, ac);
  }
  return { mesh: o, f: F };
}

export async function ready() { await MeshoptSimplifier.ready; }

/** Reduce to about `target` triangles, keeping colour and texture seams. */
export function simplify(m: Mesh, target: number, o: { uv?: number; col?: number; nrm?: number; prune?: boolean; permissive?: boolean; err?: number } = {}): Mesh {
  if (m.tris <= target) return m;
  const n = m.v.length, P = new Float32Array(n * 3), K = 11, A = new Float32Array(n * K);
  m.v.forEach((v, i) => {
    P.set(v.p, i * 3);
    A.set([v.n[0], v.n[1], v.n[2], Math.sqrt(v.c[0]), Math.sqrt(v.c[1]), Math.sqrt(v.c[2]), v.uv[0], v.uv[1], v.share, (v.code % 4) * 0.5 + (v.code >= 4 ? 2 : 0), v.b0 * 0.37 % 1], i * K);
  });
  const nw = o.nrm ?? 0.5, cw = o.col ?? 1.5, uw = o.uv ?? 4;
  const W = [nw, nw, nw, cw, cw, cw, uw, uw, 1, 2, 2];
  const idx = Uint32Array.from(m.i);
  const flags: ('Prune' | 'Permissive')[] = [];
  if (o.prune) flags.push('Prune');
  if (o.permissive) flags.push('Permissive');
  let [res] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, A, K, W, null, Math.floor(target) * 3, o.err ?? 0.05, flags);
  if (res.length > target * 3 * 1.25) [res] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, A, K, W, null, Math.floor(target) * 3, 0.2, ['Prune', 'Permissive']);
  const out = new Mesh(), map = new Int32Array(n).fill(-1);
  for (const i of res) { if (map[i] < 0) map[i] = out.add(m.v[i]); out.i.push(map[i]); }
  return out;
}

/** Merge vertices that quantise identically. */
export function weld(m: Mesh, key: (v: Vert) => string): Mesh {
  const o = new Mesh(), map = new Map<string, number>(), re = m.v.map((v) => {
    const k = key(v); let j = map.get(k);
    if (j === undefined) map.set(k, (j = o.add(v)));
    return j;
  });
  for (let t = 0; t < m.i.length; t += 3) {
    const a = re[m.i[t]], b = re[m.i[t + 1]], c = re[m.i[t + 2]];
    if (a !== b && b !== c && a !== c) o.i.push(a, b, c);
  }
  return o;
}
const q = (x: number, s: number) => Math.round(x * s);
export const vkey = (v: Vert) => `${q(v.p[0], 4000)},${q(v.p[1], 4000)},${q(v.p[2], 4000)},${q(v.n[0], 30)},${q(v.n[1], 30)},${q(v.n[2], 30)},${q(Math.sqrt(v.c[0]), 80)},${q(Math.sqrt(v.c[1]), 80)},${q(Math.sqrt(v.c[2]), 80)},${q(v.uv[0], 8000)},${q(v.uv[1], 8000)},${q(v.ao, 20)},${q(v.share, 10)},${q(v.r, 10)},${q(v.m, 10)},${q(v.e, 10)},${v.code},${v.b0},${v.b1},${q(v.w, 30)},${q(v.x, 30)}${v.q ? v.q.map((x) => q(x, 2000)) : ''}`;

const u8 = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
const u6 = (x: number) => Math.max(0, Math.min(255, Math.round(x * 63) * 4 + (x > 0.99 ? 3 : 0)));
const s8 = (x: number) => Math.max(-126, Math.min(126, Math.round(x * 63) * 2));

export class Packer {
  head: PackHead = { models: [] };
  private blobs: Uint8Array[] = [];
  private off = 0;
  blob(a: ArrayBufferView) {
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o = this.off;
    this.blobs.push(b); this.off += (b.byteLength + 3) & ~3;
    return o;
  }
  mesh(m: Mesh): MeshHead {
    if (m.v.length > 65535) throw new Error('too many vertices');
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    const morph = m.v.some((v) => v.q);
    for (const v of m.v) for (const p of v.q ? [v.p, v.q] : [v.p]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    const origin = lo.map((l, k) => (l + hi[k]) / 2) as [number, number, number];
    const scale = Math.max(1e-3, ...hi.map((h, k) => (h - lo[k]) / 2)) * 1.001;
    const n = m.v.length, buf = new ArrayBuffer(n * STRIDE), d = new DataView(buf), b = new Uint8Array(buf);
    const qp = (x: number, k: number) => Math.round(((x - origin[k]) / scale) * 4095) * 8;
    const mb = morph ? new Int16Array(n * 4) : null;
    m.v.forEach((v, i) => {
      const o = i * STRIDE;
      for (let k = 0; k < 3; k++) { d.setInt16(o + V.pos + k * 2, qp(v.p[k], k), true); d.setInt8(o + V.nrm + k, s8(v.n[k])); b[o + V.col + k] = u8(Math.sqrt(Math.max(0, v.c[k]))); }
      d.setInt16(o + V.pos + 6, v.code, true);
      d.setInt8(o + V.nrm + 3, Math.min(127, Math.round(Math.max(0, v.ao) * 32) * 4));
      b[o + V.col + 3] = u6(v.share);
      d.setUint16(o + V.uv, Math.round(Math.min(1, Math.max(0, v.uv[0])) * 65535), true);
      d.setUint16(o + V.uv + 2, Math.round(Math.min(1, Math.max(0, v.uv[1])) * 65535), true);
      b[o + V.srf] = u6(v.r); b[o + V.srf + 1] = u6(v.m); b[o + V.srf + 2] = u8(v.e / 4); b[o + V.srf + 3] = u6(v.coat);
      b[o + V.skin] = v.b0; b[o + V.skin + 1] = v.b1; b[o + V.skin + 2] = u6(v.w); b[o + V.skin + 3] = u8(v.x);
      if (mb) { const p = v.q ?? v.p; for (let k = 0; k < 3; k++) mb[i * 4 + k] = qp(p[k], k); }
    });
    const h: MeshHead = { verts: n, indices: m.i.length, stowed: m.stowed < 0 ? m.i.length : m.stowed, origin, scale, v: this.blob(lane(b, n, STRIDE)), i: this.blob(laneIndex(m.i)) };
    if (m.own) h.own = true;
    if (mb) h.morph = this.blob(lane(new Uint8Array(mb.buffer), n, 8));
    return h;
  }
  model(meta: Meta, lods: Mesh[]) { this.head.models.push({ meta, lods: lods.map((l) => this.mesh(l)) }); }
  async bytes(): Promise<Uint8Array> {
    const js = new TextEncoder().encode(JSON.stringify(this.head, (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(6) : v)));
    const hl = (js.length + 3) & ~3, out = new Uint8Array(8 + hl + this.off).fill(32, 8, 8 + hl), dv = new DataView(out.buffer);
    dv.setUint32(0, MAGIC, true); dv.setUint32(4, hl, true); out.set(js, 8);
    let o = 8 + hl;
    for (const b of this.blobs) { out.set(b, o); o += (b.byteLength + 3) & ~3; }
    const s = new Blob([out]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
}

function lane(b: Uint8Array, n: number, stride: number) {
  const o = new Uint8Array(n * stride);
  for (let l = 0; l < stride; l++) { let prev = 0; for (let i = 0; i < n; i++) { const x = b[i * stride + l]; o[l * n + i] = (x - prev) & 255; prev = x; } }
  return o;
}
function laneIndex(ix: number[]) {
  const n = ix.length, o = new Uint8Array(n * 2); let prev = 0;
  ix.forEach((x, i) => { const d = (x - prev) & 0xffff; o[i] = d & 255; o[n + i] = d >> 8; prev = x; });
  return o;
}
