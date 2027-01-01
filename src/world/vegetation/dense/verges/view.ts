// Draws roadside clumps in chunks with the dense hedge material, building each chunk when the camera nears it.
import * as THREE from 'three';
import type { Lod } from '../hedges/geo';
import { kitMaterials, kitUniforms, type KitAssets, type KitMoved } from '../hedges/material';
import type { Packed } from '../work';
import { packVerge, piecesOf, topOf, type Piece, type VergeBed, type VergeKit } from './lay';
import { moveChunk, type TrimPlan } from './trim';

const CHUNK = 16;
/** Per quality level: end of each level of detail in metres, triangle budget, and how near chunks must be to cast shadows. */
const TIERS = [
  { range: [0, 25, 90], tris: 40000, shadow: 0 },
  { range: [40, 100, 220], tris: 140000, shadow: 25 },
  { range: [40, 110, 260], tris: 220000, shadow: 999 },
  { range: [50, 130, 300], tris: 320000, shadow: 999 },
];

/** A chunk's geometry, with the shift of each vertex onto a moved atlas cell. */
type Geo = Packed & { move?: Int8Array; parts?: Uint32Array[] };
/** The trimmed atlas of one track. */
export interface Trimmed { plan: TrimPlan; moved: KitMoved[] }

interface Chunk { secs: Piece[]; box: THREE.Box3; ball: THREE.Sphere; geo: (Geo | undefined)[]; lod: number; dist: number; seen: number }

/** One growable mesh holding every visible chunk, so the whole kit is a single draw. */
class Batch {
  mesh: THREE.Mesh;
  private cap = 0; private icap = 0;
  constructor(mat: THREE.Material | THREE.Material[], private moved = false) { this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.userData.noReflection = true; this.grow(4096, 12288); this.mesh.geometry.setDrawRange(0, 0); this.mesh.visible = false; }
  fill(list: Geo[]) {
    let n = 0, ni = 0;
    for (const p of list) { n += p.pos.length / 3; ni += p.idx.length; }
    if (n > this.cap || ni > this.icap) this.grow(n, ni);
    this.mesh.visible = ni > 0;
    if (!ni) return;
    this.write(list, ni);
  }
  private grow(n: number, ni: number) {
    this.cap = Math.ceil(Math.max(n, this.cap) * 1.5) + 1024; this.icap = Math.ceil(Math.max(ni, this.icap) * 1.5) + 3072;
    const g = new THREE.BufferGeometry(), A = (a: THREE.TypedArray, k: number, norm = false) => new THREE.BufferAttribute(a, k, norm).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', A(new Float32Array(this.cap * 3), 3)); g.setAttribute('normal', A(new Int8Array(this.cap * 4), 4, true));
    g.setAttribute('aVk', A(new Float32Array(this.cap * 3), 3)); g.setAttribute('aVkT', A(new Uint8Array(this.cap * 4), 4, true)); if (this.moved) g.setAttribute('aVkM', A(new Int8Array(this.cap * 4), 4)); else g.setAttribute('aVkU', A(new Int8Array(this.cap * 4), 4, true));
    g.setIndex(A(new Uint32Array(this.icap), 1));
    g.boundingSphere = this.mesh.geometry.boundingSphere; this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }
  private write(list: Geo[], ni: number) {
    const g = this.mesh.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.aVk, T = g.attributes.aVkT, F = g.attributes.aVkU ?? g.attributes.aVkM, I = g.index!;
    const idx = I.array as Uint32Array;
    let v = 0, o = 0;
    let second = ni;
    if (this.moved) for (const p of list) second -= p.parts![1].length;
    const split = second;
    for (const p of list) {
      P.array.set(p.pos, v * 3); N.array.set(p.nrm, v * 4); U.array.set(p.uv, v * 3); T.array.set(p.tint, v * 4);
      F.array.set(p.move ?? p.up, v * 4);
      const I0 = p.parts ? p.parts[0] : p.idx;
      for (let i = 0; i < I0.length; i++) idx[o + i] = I0[i] + v;
      o += I0.length;
      if (p.parts) { const I1 = p.parts[1]; for (let i = 0; i < I1.length; i++) idx[second + i] = I1[i] + v; second += I1.length; }
      v += p.pos.length / 3;
    }
    o = second;
    if (this.moved) { g.clearGroups(); if (split) g.addGroup(0, split, 0); if (ni > split) g.addGroup(split, ni - split, 1); }
    for (const a of [P, N, U, T, F, I] as THREE.BufferAttribute[]) { a.clearUpdateRanges(); a.addUpdateRange(0, (a === I ? o : v) * a.itemSize); a.needsUpdate = true; }
    g.setDrawRange(0, ni);
  }
}

export class VergeView {
  root = new THREE.Group();
  uniforms: ReturnType<typeof kitUniforms>;
  private mats: ReturnType<typeof kitMaterials>[];
  private main: Batch; private shade: Batch;
  private chunks: Chunk[] = [];
  private last = new THREE.Vector3(1e9, 0, 0); private look = new THREE.Vector3();
  private pending = false; private shown = '';
  private tier: (typeof TIERS)[number];
  private metres = 0;
  private built = { tris: 0, draws: 0, perLod: [0, 0, 0] };
  private share = 1;
  sunny = true;

  constructor(private assets: KitAssets, private kit: VergeKit, beds: VergeBed[], level: number, private grow = 1, private trim: Trimmed | null = null) {
    this.root.name = 'dense-verges'; this.root.userData.perfLayer = 'vegetation'; this.root.userData.noReflection = true; this.root.userData.surface = true;
    this.uniforms = kitUniforms(assets);
    this.mats = trim ? trim.moved.map((m) => kitMaterials(this.uniforms, false, m)) : [kitMaterials(this.uniforms)];
    const mat = trim ? this.mats.map((m) => m.m) : this.mats[0].m;
    this.main = new Batch(mat, !!trim); this.shade = new Batch(mat, !!trim);
    this.main.mesh.receiveShadow = this.shade.mesh.receiveShadow = true;
    this.shade.mesh.castShadow = true; this.shade.mesh.customDepthMaterial = this.mats[0].d; this.shade.mesh.userData.shadowCascades = 1; this.shade.mesh.userData.casterOnly = true;
    this.root.add(this.main.mesh, this.shade.mesh);
    this.tier = TIERS[Math.max(0, Math.min(3, level))];
    this.lay(beds);
  }

  /** Replace every bed. */
  relay(beds: VergeBed[]) { this.metres = 0; this.lay(beds); this.shown = '-'; this.invalidate(); }

  private lay(beds: VergeBed[]) {
    const grow = this.grow, map = new Map<number, Chunk>(), p = new THREE.Vector3();
    for (const bed of beds) {
      const top = topOf(bed) * grow;
      for (const sec of piecesOf(bed)) {
        const st = sec.run.st, m = st[(sec.i0 + sec.i1) >> 1], key = Math.floor(m.x / CHUNK) * 65536 + Math.floor(m.z / CHUNK);
        this.metres += st[sec.i1].s - st[sec.i0].s;
        let c = map.get(key);
        if (!c) map.set(key, (c = { secs: [], box: new THREE.Box3(), ball: new THREE.Sphere(), geo: [], lod: -1, dist: 0, seen: 0 }));
        c.secs.push(sec);
        for (let i = sec.i0; i <= sec.i1; i++) {
          const q = st[i];
          c.box.expandByPoint(p.set(q.x, q.y, q.z)); c.box.expandByPoint(p.set(q.x + q.bx * q.w, q.y + q.rise + top, q.z + q.bz * q.w));
        }
      }
    }
    this.chunks = [...map.values()];
    for (const c of this.chunks) c.box.getBoundingSphere(c.ball);
  }

  invalidate() { this.last.x = 1e9; }
  setBudget(k: number) { if (k !== this.share) { this.share = k; this.invalidate(); } }
  private geo(c: Chunk, lod: number): Geo {
    let g = c.geo[lod];
    if (!g) {
      g = c.geo[lod] = packVerge(this.kit, c.secs, lod as Lod, this.grow);
      if (this.trim) {
        Object.assign(g, moveChunk(this.trim.plan, g.uv, g.idx));
        for (let i = 0; i < g.up.length; i += 4) g.move![i + 3] = g.up[i];
      }
    }
    return g;
  }

  /** Build the coarse level everywhere, so a jump never opens a hole. */
  async prepare(rest: () => Promise<void>) { for (const c of this.chunks) { this.geo(c, 2); await rest(); } }

  /** `budgetMs` limits building per call; pass Infinity to finish at once. */
  update(cam: THREE.Vector3, budgetMs = 3, dir?: THREE.Vector3) {
    if (!this.pending && cam.distanceToSquared(this.last) < 4 && (!dir || dir.dot(this.look) > 0.99)) return;
    this.last.copy(cam); this.pending = false;
    if (dir) this.look.copy(dir);
    const fl = Math.hypot(this.look.x, this.look.z), cull = !!dir && fl > 0.5, fx = this.look.x / (fl || 1), fz = this.look.z / (fl || 1);
    const R = this.tier.range, far = R[2], cap = this.tier.tris * this.share, now = performance.now();
    const near: number[] = [];
    this.chunks.forEach((c, i) => {
      c.dist = c.box.distanceToPoint(cam);
      if (c.dist >= far) return;
      if (cull && c.dist > 12) {
        const dx = c.ball.center.x - cam.x, dz = c.ball.center.z - cam.z, r = c.ball.radius + 6, f = dx * fx + dz * fz;
        if (Math.abs(dx * fz - dz * fx) * 0.5 - f * 0.87 > r) return;
      }
      near.push(i);
    });
    near.sort((a, b) => this.chunks[a].dist - this.chunks[b].dist);
    const st = (this.built = { tris: 0, draws: 0, perLod: [0, 0, 0] as number[] }), A: Geo[] = [], B: Geo[] = [];
    let sig = '';
    for (const i of near) {
      const c = this.chunks[i], d = c.dist;
      let lod = d < R[0] + (c.lod === 0 ? 3 : 0) ? 0 : d < R[1] + (c.lod === 1 ? 4 : 0) ? 1 : 2;
      if (st.tris > cap * 0.7) lod = Math.min(2, lod + 1);
      if (!c.geo[lod] && performance.now() - now > budgetMs) { this.pending = true; lod = c.lod >= 0 && c.geo[c.lod] ? c.lod : 2; }
      let g = this.geo(c, lod);
      while (lod < 2 && st.tris + g.idx.length / 3 > cap) g = this.geo(c, ++lod);
      const tris = g.idx.length / 3, cast = lod === 0 && this.sunny && d < this.tier.shadow;
      c.lod = lod; c.seen = now; sig += i + ':' + lod + (cast ? 's,' : ',');
      st.tris += tris; st.perLod[lod] += tris;
      (cast ? B : A).push(g);
    }
    const draws = (l: Geo[]) => (this.trim ? [0, 1].filter((k) => l.some((g) => g.parts![k].length)).length : l.length ? 1 : 0);
    st.draws = draws(A) + draws(B);
    if (sig !== this.shown) { this.shown = sig; this.main.fill(A); this.shade.fill(B); }
    for (const c of this.chunks) if (c.dist > far * 1.5 && now - c.seen > 10000 && (c.geo[0] || c.geo[1])) { c.geo[0] = c.geo[1] = undefined; c.lod = -1; }
  }

  stats() { return { ...this.built, chunks: this.chunks.length, metres: Math.round(this.metres), texMB: Math.round(this.assets.bytes / 1e6) }; }
  dispose() { this.root.removeFromParent(); this.main.mesh.geometry.dispose(); this.shade.mesh.geometry.dispose(); for (const m of this.mats) { m.m.dispose(); m.d.dispose(); } }
}
