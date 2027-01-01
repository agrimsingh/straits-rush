// Loads the Blender-built fleet and draws every placed copy in one call, choosing each copy's detail by distance.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { Item, Line, Size } from './layout';
import { ASSET } from './plan';
import { BASE, K } from './shader';

export interface Lod { v: number; pos: Float32Array; nrm: Int8Array; uv: Float32Array; col: Uint8Array; mat: Uint8Array; par: Uint8Array; idx: Uint16Array }
export interface Module extends Size { lods: Lod[] }
export type Fleet = Record<string, Module>;
type Offs = { v: number; i: number; pos: number; nrm: number; uv: number; col: number; mat: number; par: number; idx: number };

export async function loadFleet(): Promise<{ fleet: Fleet; bytes: number } | null> {
  const buf = await assetIO.tryRead(ASSET);
  if (!buf) return null;
  const b = new Uint8Array(buf);
  if (String.fromCharCode(...b.subarray(0, 4)) !== 'RFLT') throw new Error('not a fleet file');
  const n = new DataView(buf).getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))) as { modules: Record<string, Omit<Module, 'lods'> & { lods: Offs[] }> };
  const raw = await new Response(new Blob([b.subarray(8 + n)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const fleet: Fleet = {};
  for (const [k, m] of Object.entries(head.modules)) fleet[k] = { ...m, lods: m.lods.map((l) => ({
    v: l.v, pos: new Float32Array(raw, l.pos, l.v * 3), nrm: new Int8Array(raw, l.nrm, l.v * 4), uv: new Float32Array(raw, l.uv, l.v * 2),
    col: new Uint8Array(raw, l.col, l.v * 4), mat: new Uint8Array(raw, l.mat, l.v * 4), par: new Uint8Array(raw, l.par, l.v), idx: new Uint16Array(raw, l.idx, l.i),
  })) };
  return { fleet, bytes: buf.byteLength };
}

const tint = (h: number) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

export interface Reach { near: number; mid: number; far: number; maxNear: number; maxMid: number }
type Range = [number, number];
interface Part { it: Item | null; mod: Module | null; x: number; z: number; r: number; r0: Range[]; d: number; lod: number; small: boolean; slot: Slot | null }
interface Slot { v: number; i: number; owner: Part | null; used: number }

const ROPE_N = 6;

export class Batch {
  readonly mesh: THREE.Mesh;
  readonly bytes: number;
  tris = 0;
  private full: Uint32Array;
  private live: THREE.BufferAttribute;
  private parts: Part[] = [];
  private order: Part[] = [];
  private slots: Slot[] = [];
  private tick = 0;
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private main = 0;
  private aux = 0;
  private write: (it: Item, g: Lod, v0: number, i0: number) => void;
  private attrs: { a: THREE.BufferAttribute; n: number }[];
  /** Leaves the fleet drawn as a single triangle, for measuring. */
  hollow = false;

  constructor(fleet: Fleet, items: Item[], lines: Line[], water: number, mat: THREE.Material, private reach: Reach, private eye: THREE.Camera) {
    const use = items.filter((i) => fleet[i.m]);
    // Small fittings keep their detail resident; craft borrow one of a few slots when the eye comes near.
    const small = (m: Module) => m.hl < 1.5 || m.lods[0]!.v < 1500;
    let sv = 0, si = 0;
    for (const i of use) { const m = fleet[i.m]!; if (!small(m)) { sv = Math.max(sv, m.lods[0]!.v); si = Math.max(si, m.lods[0]!.idx.length); } }
    const ns = sv ? reach.maxNear + 2 : 0;
    let nv = lines.length * (ROPE_N + 1) * 3 + sv * ns, ni = lines.length * ROPE_N * 18 + si * ns, nmax = lines.length * ROPE_N * 18 + si * ns, naux = 0;
    for (const i of use) {
      const m = fleet[i.m]!, b = small(m) ? 0 : 1;
      for (let l = b; l < 3; l++) { nv += m.lods[l]!.v; ni += m.lods[l]!.idx.length; }
      nmax += m.lods[b]!.idx.length; naux += m.lods[2]!.idx.length;
    }
    const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), U = new Float32Array(nv * 2), C = new Uint8Array(nv * 4);
    const M = new Float32Array(nv * 4), E = new Float32Array(nv * 4), A = new Uint8Array(nv * 2);
    const full = (this.full = new Uint32Array(ni));
    this.write = (it, g, v0, i0) => {
      const c = Math.cos(it.h), s = Math.sin(it.h), sy = it.sy ?? 1, sz = it.sz ?? 1;
      const T = [[1, 1, 1], ...it.t.map((h) => tint(h || 0xffffff))].map((t) => t.map((x) => x * it.k));
      const lift = it.y - water, ou = (it.seed * 3.7) % 4, fill = Math.round(255 * 0.25 * it.lit);
      for (let i = 0; i < g.v; i++) {
        const o = v0 + i, o2 = o * 2, o3 = o * 3, o4 = o * 4, i3 = i * 3, i4 = i * 4;
        const px = g.pos[i3]!, py = g.pos[i3 + 1]! * sy, pz = g.pos[i3 + 2]! * sz;
        P[o3] = it.x + c * px + s * pz; P[o3 + 1] = it.y + py; P[o3 + 2] = it.z - s * px + c * pz;
        const nx = g.nrm[i4]!, nz = g.nrm[i4 + 2]!;
        N[o4] = Math.round(c * nx + s * nz); N[o4 + 1] = g.nrm[i4 + 1]!; N[o4 + 2] = Math.round(-s * nx + c * nz);
        const kind = g.mat[i4]!, t = T[g.mat[i4 + 3]!]!;
        U[o2] = g.uv[i * 2]! * sz + (kind === K.hull ? 0 : ou); U[o2 + 1] = g.uv[i * 2 + 1]!;
        C[o4] = Math.min(255, g.col[i4]! * t[0]!); C[o4 + 1] = Math.min(255, g.col[i4 + 1]! * t[1]!); C[o4 + 2] = Math.min(255, g.col[i4 + 2]! * t[2]!);
        M[o4] = g.mat[i4 + 1]! / 255; M[o4 + 1] = g.mat[i4 + 2]! / 255; M[o4 + 2] = BASE + kind; M[o4 + 3] = g.par[i]! / 20;
        const ao = g.col[i4 + 3]!;
        E[o4] = py + lift; E[o4 + 1] = it.wear; E[o4 + 2] = it.seed;
        E[o4 + 3] = kind === K.glass ? it.lit : py > 0.6 ? it.lit * (1 - ao / 255) * 1.6 : 0;
        A[o2] = fill; A[o2 + 1] = ao;
      }
      for (let i = 0; i < g.idx.length; i++) full[i0 + i] = g.idx[i]! + v0;
    };
    let v0 = 0, i0 = 0;
    for (let k = 0; k < ns; k++) { this.slots.push({ v: v0, i: i0, owner: null, used: 0 }); v0 += sv; i0 += si; }
    const box = new THREE.Box3();
    for (const it of use) {
      const mod = fleet[it.m]!, sm = small(mod), part: Part = { it, mod, x: it.x, z: it.z, r: Math.max(mod.hl, 2), r0: [[0, 0], [0, 0], [0, 0]], d: 0, lod: -1, small: sm, slot: null };
      box.expandByPoint(new THREE.Vector3(it.x, it.y, it.z));
      for (let l = sm ? 0 : 1; l < 3; l++) {
        const g = mod.lods[l]!;
        this.write(it, g, v0, i0);
        part.r0[l] = [i0, g.idx.length];
        v0 += g.v; i0 += g.idx.length;
      }
      this.parts.push(part);
    }
    // Mooring lines.
    for (const ln of lines) {
      const dx = ln.b[0] - ln.a[0], dz = ln.b[2] - ln.a[2], L = Math.hypot(dx, dz) || 1, ux = -dz / L, uz = dx / L, r = 0.022;
      for (let i = 0; i <= ROPE_N; i++) {
        const t = i / ROPE_N, x = ln.a[0] + dx * t, y = ln.a[1] + (ln.b[1] - ln.a[1]) * t - ln.sag * 4 * t * (1 - t), z = ln.a[2] + dz * t;
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2, nx = ux * Math.cos(a), ny = Math.sin(a), nz = uz * Math.cos(a), o = v0 + i * 3 + k;
          P.set([x + nx * r, y + ny * r, z + nz * r], o * 3); N.set([nx * 127, ny * 127, nz * 127], o * 4);
          U[o * 2] = t * L; U[o * 2 + 1] = k * 0.05; C.set([140, 128, 104], o * 4); M.set([0.9, 0, BASE + K.rope, 0], o * 4); E[o * 4] = y - water; A[o * 2 + 1] = 230;
        }
      }
      const start = i0;
      // (ux, 0, uz) x up runs along the line, so this winding faces out.
      for (let i = 0; i < ROPE_N; i++) for (let k = 0; k < 3; k++) {
        const a = v0 + i * 3 + k, b = v0 + i * 3 + ((k + 1) % 3);
        full.set([a, b, b + 3, a, b + 3, a + 3], i0); i0 += 6;
      }
      const rg: Range = [start, i0 - start];
      this.parts.push({ it: null, mod: null, x: ln.a[0], z: ln.a[2], r: L, r0: [rg, rg, [0, 0]], d: 0, lod: -1, small: true, slot: null });
      v0 += (ROPE_N + 1) * 3;
    }
    const g = new THREE.BufferGeometry();
    this.attrs = [];
    const attr = (name: string, arr: THREE.TypedArray, n: number, norm = false) => { const a = new THREE.BufferAttribute(arr, n, norm).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); this.attrs.push({ a, n }); };
    attr('position', P, 3); attr('normal', N, 4, true); attr('aUv', U, 2); attr('aMat', M, 4); attr('aExt', E, 4); attr('aLit', A, 2, true);
    const cb = new THREE.InterleavedBuffer(C, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('color', new THREE.InterleavedBufferAttribute(cb, 3, 0, true));
    this.attrs.push({ a: cb as unknown as THREE.BufferAttribute, n: 4 });
    this.bytes = P.byteLength + N.byteLength + U.byteLength + C.byteLength + M.byteLength + E.byteLength + A.byteLength + (nmax + naux) * 4;
    this.live = new THREE.BufferAttribute(new Uint32Array(nmax + naux), 1).setUsage(THREE.DynamicDrawUsage);
    g.setIndex(this.live); g.setDrawRange(0, 0);
    box.expandByScalar(15); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = (this.mesh = new THREE.Mesh(g, mat));
    m.frustumCulled = false; m.matrixAutoUpdate = false;
    // Mirror and shadow passes draw the plainest level, kept after the main range.
    const aux = () => g.setDrawRange(this.main, this.aux), back = () => g.setDrawRange(0, this.main);
    m.onBeforeRender = (r) => { if (r.getRenderTarget()?.texture.name === 'water-reflection') aux(); else back(); };
    m.onAfterRender = back; m.onBeforeShadow = aux; m.onAfterShadow = back;
    this.order = [...this.parts];
  }

  /** Gives a craft a detailed slot, evicting the one unused longest. */
  private borrow(p: Part) {
    let s = p.slot;
    if (!s) {
      for (const q of this.slots) if (q.used < this.tick && (!s || q.used < s.used)) s = q;
      if (!s) return false;
      if (s.owner) s.owner.slot = null;
      const g = p.mod!.lods[0]!;
      this.write(p.it!, g, s.v, s.i);
      for (const { a, n } of this.attrs) { a.addUpdateRange(s.v * n, g.v * n); a.needsUpdate = true; }
      s.owner = p; p.slot = s; p.r0[0] = [s.i, g.idx.length];
    }
    s.used = this.tick;
    return true;
  }

  update(force = false) {
    const cam = this.eye.position, dir = this.eye.getWorldDirection(this.dir);
    if (!force && cam.distanceToSquared(this.last) < 9 && dir.dot(this.lastDir) > 0.995) return;
    this.last.copy(cam); this.lastDir.copy(dir);
    const R = this.reach, fl = Math.hypot(dir.x, dir.z) || 1, fx = dir.x / fl, fz = dir.z / fl;
    for (const p of this.parts) {
      const dx = p.x - cam.x, dz = p.z - cam.z, d = Math.hypot(dx, dz);
      // Anything well behind the eye is skipped.
      const behind = d > 30 && (dx * fx + dz * fz) / d < -0.3;
      p.d = behind ? 1e9 : Math.max(0, d - p.r * 0.5);
    }
    this.order.sort((a, b) => a.d - b.d);
    const dst = this.live.array as Uint32Array;
    let n = 0, near = 0, mid = 0;
    this.tick++;
    const copy = ([a, len]: Range) => { dst.set(this.full.subarray(a, a + len), n); n += len; };
    const chosen: Part[] = [];
    for (const p of this.order) {
      if (near >= R.maxNear || p.d >= R.near) break;
      if (!p.small) { chosen.push(p); near++; if (p.slot) p.slot.used = this.tick; }
    }
    for (const p of chosen) this.borrow(p);
    for (const p of this.order) {
      if (p.d > (p.small ? R.far * 0.5 : R.far)) { p.lod = -1; continue; }
      let l = 2;
      if (p.small ? p.d < R.near : p.slot?.used === this.tick) l = 0;
      else if (p.d < R.mid && (p.small || mid < R.maxMid)) { l = 1; if (!p.small) mid++; }
      p.lod = l; copy(p.r0[l]!);
    }
    this.main = this.hollow ? Math.min(3, n) : n; this.tris = n / 3;
    n = this.main;
    if (!this.hollow) for (const p of this.order) if (p.lod >= 0 && !p.small && p.d < R.mid * 1.3) copy(p.r0[2]!);
    this.aux = n - this.main;
    this.live.clearUpdateRanges(); this.live.addUpdateRange(0, Math.max(1, n)); this.live.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, this.main);
    this.mesh.visible = this.main > 0;
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}
