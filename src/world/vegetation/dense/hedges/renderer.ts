// Draws beds in chunks, building each chunk's geometry when the camera nears it.
import * as THREE from 'three';
import { offload, packBeds, type Packed } from '../work';
import { drape, joinRuns, runOf, sectionsOf, type Bed, type Lod, type Run, type Section } from './geo';
import { kitMaterials, kitUniforms, type KitAssets } from './material';
import { LampIndex } from './lamps';
import { clumpTop, clumpsCover, packClumps } from '../clumps/clumps';

const CHUNK = 24;
/** Per quality level: end of each level of detail in metres, triangle budget, and how near chunks must be to cast shadows. */
export const TIERS = [
  { range: [0, 25, 90], tris: 40000, shadow: 0 },
  { range: [40, 90, 200], tris: 140000, shadow: 20 },
  { range: [50, 110, 240], tris: 220000, shadow: 999 },
  { range: [60, 130, 280], tris: 320000, shadow: 999 },
];

/** Clumps carry their detail in the nearest ones, so full detail ends sooner. */
const CLUMP_TIERS = [
  { range: [0, 25, 90], tris: 40000, shadow: 0 },
  { range: [22, 70, 200], tris: 180000, shadow: 20 },
  { range: [30, 90, 240], tris: 260000, shadow: 999 },
  { range: [40, 110, 280], tris: 380000, shadow: 999 },
];

interface Chunk { secs: Section[]; box: THREE.Box3; ball: THREE.Sphere; geo: (Packed | undefined)[]; lod: number; dist: number; seen: number; asked?: boolean[] }

/** One growable mesh holding every visible chunk, so the whole kit is a single draw. */
class Batch {
  mesh: THREE.Mesh;
  private cap = 0; private icap = 0;
  constructor(mat: THREE.Material) { this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.userData.noReflection = true; this.grow(4096, 12288); this.mesh.geometry.setDrawRange(0, 0); this.mesh.visible = false; }
  fill(list: Packed[]) {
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
    g.setAttribute('aVk', A(new Float32Array(this.cap * 3), 3)); g.setAttribute('aVkT', A(new Uint8Array(this.cap * 4), 4, true)); g.setAttribute('aVkU', A(new Int8Array(this.cap * 4), 4, true));
    g.setIndex(A(new Uint32Array(this.icap), 1));
    g.boundingSphere = this.mesh.geometry.boundingSphere; this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }
  private write(list: Packed[], ni: number) {
    const g = this.mesh.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.aVk, T = g.attributes.aVkT, F = g.attributes.aVkU, I = g.index!;
    const idx = I.array as Uint32Array;
    let v = 0, o = 0;
    for (const p of list) {
      P.array.set(p.pos, v * 3); N.array.set(p.nrm, v * 4); U.array.set(p.uv, v * 3); T.array.set(p.tint, v * 4); F.array.set(p.up, v * 4);
      for (let i = 0; i < p.idx.length; i++) idx[o + i] = p.idx[i] + v;
      v += p.pos.length / 3; o += p.idx.length;
    }
    for (const a of [P, N, U, T, F, I] as THREE.BufferAttribute[]) { a.clearUpdateRanges(); a.addUpdateRange(0, (a === I ? o : v) * a.itemSize); a.needsUpdate = true; }
    g.setDrawRange(0, ni);
  }
}

export class VergeRenderer {
  root = new THREE.Group();
  uniforms: ReturnType<typeof kitUniforms>;
  private mat: ReturnType<typeof kitMaterials>;
  private main: Batch; private shade: Batch;
  private chunks: Chunk[] = [];
  private last = new THREE.Vector3(1e9, 0, 0); private look = new THREE.Vector3();
  private pending = false; private shown = '';
  private tier = TIERS[1];
  private metres = 0;
  private built = { tris: 0, draws: 0, perLod: [0, 0, 0] };
  scale = 1;
  forceLod = -1;
  private lamps = new LampIndex([]);
  private share = 1;
  /** Beds cast shadows only while the sun is up. */
  sunny = true;
  /** Build geometry in a worker ahead of need. Off, missing geometry is built on the spot. */
  offload = false;
  private flying = 0;
  private wanted: { c: Chunk; lod: Lod; d: number }[] = [];
  private missed = false;

  constructor(private assets: KitAssets) {
    this.root.name = 'dense-hedges'; this.root.userData.perfLayer = 'vegetation'; this.root.userData.noReflection = true; this.root.userData.surface = true;
    this.uniforms = kitUniforms(assets); this.mat = kitMaterials(this.uniforms, !!assets.clumps);
    this.main = new Batch(this.mat.m); this.shade = new Batch(this.mat.m);
    this.main.mesh.receiveShadow = this.shade.mesh.receiveShadow = true;
    this.shade.mesh.castShadow = true; this.shade.mesh.customDepthMaterial = this.mat.d; this.shade.mesh.userData.shadowCascades = 1; this.shade.mesh.userData.casterOnly = true;
    this.root.add(this.main.mesh, this.shade.mesh);
  }

  setLevel(level: number, tris?: number) { const i = Math.max(0, Math.min(3, level)), t = (this.assets.clumps ? CLUMP_TIERS : TIERS)[i]; this.tier = { ...t, tris: tris ? tris * (this.assets.clumps ? 1.3 : 0.9) : t.tris }; this.clear(); }
  invalidate() { this.last.x = 1e9; }
  /** Nearby lamps whose spill reaches the beds. Geometry built so far takes it on. */
  setLamps(l: LampIndex) {
    if (!l.count && !this.lamps.count) return;
    this.lamps = l;
    for (const c of this.chunks) { if (this.assets.clumps) { c.geo = []; c.asked = undefined; } else for (const g of c.geo) if (g) g.up = l.write(g.pos); }
    this.clear();
  }
  setBudget(k: number) { if (k !== this.share) { this.share = k; this.invalidate(); } }

  set(beds: Iterable<Bed>, made?: (x: number, z: number) => number) {
    this.clear();
    this.main.fill([]); this.shade.fill([]);
    const runs: Run[] = [];
    for (const b of beds) { const r = runOf(b); if (r) runs.push(made ? drape(r, made) : r); }
    this.lay(runs);
  }

  /** As `set`, spread over frames. */
  async setSliced(beds: Iterable<Bed>, made: ((x: number, z: number) => number) | undefined, rest: () => Promise<void>) {
    const runs: Run[] = [];
    let n = 0;
    for (const b of beds) {
      const r = runOf(b); if (r) runs.push(made ? drape(r, made) : r);
      if (++n % 16 === 0) await rest();
    }
    this.clear();
    this.main.fill([]); this.shade.fill([]);
    this.lay(runs);
  }

  private lay(runs: Run[]) {
    const map = new Map<number, Chunk>(), p = new THREE.Vector3();
    this.metres = 0;
    const chunk = this.assets.clumps ? 12 : CHUNK;
    for (const run of joinRuns(runs)) {
      if (this.assets.clumps && !clumpsCover(run)) continue;
      this.metres += run.st[run.st.length - 1].s - run.st[0].s;
      for (const sec of sectionsOf(run, this.assets.clumps ? 8 : 12)) {
        const m = run.st[(sec.i0 + sec.i1) >> 1], key = Math.floor(m.x / chunk) * 65536 + Math.floor(m.z / chunk);
        let c = map.get(key);
        if (!c) map.set(key, (c = { secs: [], box: new THREE.Box3(), ball: new THREE.Sphere(), geo: [], lod: -1, dist: 0, seen: 0 }));
        c.secs.push(sec);
        for (let i = sec.i0; i <= sec.i1; i++) {
          const q = run.st[i];
          c.box.expandByPoint(p.set(q.x, q.y, q.z)); c.box.expandByPoint(p.set(q.x + q.bx * q.w, q.y + q.rise + (this.assets.clumps ? clumpTop(run) : run.height) + (q.lift ? Math.max(...q.lift) : 0), q.z + q.bz * q.w));
        }
      }
    }
    this.chunks = [...map.values()];
    for (const c of this.chunks) c.box.getBoundingSphere(c.ball);
  }

  private geo(c: Chunk, lod: Lod) {
    const k = this.assets.clumps;
    return (c.geo[lod] ??= k ? packClumps(k, c.secs, lod, this.lamps) : packBeds(this.assets.man.cells, c.secs, lod, this.lamps));
  }

  private fetch(c: Chunk, lod: Lod) {
    const asked = (c.asked ??= []);
    if (asked[lod] || c.geo[lod]) return Promise.resolve();
    asked[lod] = true; this.flying++;
    const lamps = this.lamps;
    const k = this.assets.clumps, job = { secs: c.secs, lod, lamps: lamps.list, lit: lamps.id };
    return offload(k ? { type: 'clumps' as const, kit: k, ...job } : { type: 'beds' as const, cells: this.assets.man.cells, ...job }).then((g) => {
      if (c.geo[lod]) return;
      if (lamps !== this.lamps) { if (k) { this.pending = true; return; } g.up = this.lamps.write(g.pos); }
      c.geo[lod] = g;
      if (this.missed) this.pending = true;
    }, () => { this.offload = false; this.pending = true; }).finally(() => { asked[lod] = false; this.flying--; this.pump(); });
  }
  private pump() {
    while (this.offload && this.flying < 3 && this.wanted.length) {
      const w = this.wanted.pop()!;
      if (!w.c.geo[w.lod] && !w.c.asked?.[w.lod]) void this.fetch(w.c, w.lod);
    }
  }
  private lodAt(c: Chunk, d: number, ahead = 0) {
    const R = this.tier.range;
    return this.forceLod >= 0 ? this.forceLod : d < R[0] + ahead + (c.lod === 0 ? 3 : 0) ? 0 : d < R[1] + ahead + (c.lod === 1 ? 4 : 0) ? 1 : 2;
  }

  /** Have the worker build what the view from `cam` needs. */
  async prepare(cam: THREE.Vector3) {
    if (!this.offload) return;
    const far = this.tier.range[2] * this.scale;
    const list = this.chunks.map((c) => ({ c, d: c.box.distanceToPoint(cam) })).sort((a, b) => a.d - b.d);
    // Coarse levels everywhere, so a jump never opens a hole. Distant ones follow in the background.
    const jobs = list.filter((x) => x.d < far).map(({ c, d }) => this.fetch(c, this.lodAt(c, d / this.scale) as Lod));
    for (const { c, d } of list) { const j = this.fetch(c, 2); if (d < far * 1.5) jobs.push(j); }
    await Promise.all(jobs);
  }

  /** Queue the levels chunks around `cam` will want soon. */
  private foresee() {
    const far = this.tier.range[2] * this.scale + 30, w: typeof this.wanted = (this.wanted = []);
    for (const c of this.chunks) {
      if (c.dist >= far) continue;
      const lod = this.lodAt(c, c.dist / this.scale, 25) as Lod;
      if (!c.geo[lod] && !c.asked?.[lod]) w.push({ c, lod, d: c.dist });
    }
    w.sort((a, b) => b.d - a.d);
    this.pump();
  }

  /** `budgetMs` limits building per call; pass Infinity to finish at once. */
  update(cam: THREE.Vector3, budgetMs = 3, dir?: THREE.Vector3) {
    if (!this.pending && cam.distanceToSquared(this.last) < 4 && (!dir || dir.dot(this.look) > 0.99)) return;
    this.last.copy(cam); this.pending = false;
    if (dir) this.look.copy(dir);
    const fl = Math.hypot(this.look.x, this.look.z), cull = !!dir && fl > 0.5, fx = this.look.x / (fl || 1), fz = this.look.z / (fl || 1);
    const R = this.tier.range, far = R[2] * this.scale, cap = this.tier.tris * this.share, now = performance.now();
    const near: number[] = [];
    this.chunks.forEach((c, i) => {
      c.dist = c.box.distanceToPoint(cam);
      if (c.dist >= far) return;
      // Keep a wide wedge ahead of the camera, and everything close by.
      if (cull && c.dist > 12) {
        const dx = c.ball.center.x - cam.x, dz = c.ball.center.z - cam.z, r = c.ball.radius + 6, f = dx * fx + dz * fz;
        if (Math.abs(dx * fz - dz * fx) * 0.5 - f * 0.87 > r) return;
      }
      near.push(i);
    });
    near.sort((a, b) => this.chunks[a].dist - this.chunks[b].dist);
    const st = (this.built = { tris: 0, draws: 0, perLod: [0, 0, 0] as number[] }), A: Packed[] = [], B: Packed[] = [];
    let sig = '';
    const later = this.offload && budgetMs !== Infinity;
    this.missed = false;
    for (const i of near) {
      const c = this.chunks[i], d = c.dist / this.scale, auto = this.forceLod < 0;
      // A little hysteresis keeps chunks from flickering on a boundary.
      let lod = !auto ? this.forceLod : d < R[0] + (c.lod === 0 ? 3 : 0) ? 0 : d < R[1] + (c.lod === 1 ? 4 : 0) ? 1 : 2;
      if (auto && st.tris > cap * 0.7) lod = Math.min(2, lod + 1);
      if (!c.geo[lod] && (later || performance.now() - now > budgetMs)) {
        if (later) { this.missed = true; void this.fetch(c, lod as Lod); } else this.pending = true;
        // Fall back to the cheap coarse level, so no hole opens.
        lod = c.lod >= 0 && c.geo[c.lod] ? c.lod : later && lod === 0 && c.geo[1] ? 1 : 2;
      }
      let g = this.geo(c, lod as Lod);
      while (auto && lod < 2 && st.tris + g.idx.length / 3 > cap) {
        lod++;
        if (later && !c.geo[lod] && c.geo[2]) { this.missed = true; void this.fetch(c, lod as Lod); lod = 2; }
        g = this.geo(c, lod as Lod);
      }
      const tris = g.idx.length / 3;
      const cast = lod === 0 && this.sunny && d < this.tier.shadow;
      c.lod = lod; c.seen = now; sig += i + ':' + lod + (cast ? 's,' : ',');
      st.tris += tris; st.perLod[lod] += tris;
      (cast ? B : A).push(g);
    }
    st.draws = (A.length ? 1 : 0) + (B.length ? 1 : 0);
    if (sig !== this.shown) { this.shown = sig; this.main.fill(A); this.shade.fill(B); }
    if (later) this.foresee();
    // Release fine geometry left well behind.
    for (const c of this.chunks) if (c.dist > far * 1.5 && now - c.seen > 10000 && (c.geo[0] || c.geo[1])) { c.geo[0] = c.geo[1] = undefined; c.lod = -1; }
  }

  private clear() { for (const c of this.chunks) c.lod = -1; this.shown = '-'; this.invalidate(); }

  stats() { return { ...this.built, chunks: this.chunks.length, metres: Math.round(this.metres), lamps: this.lamps.count, texMB: Math.round(this.assets.bytes / 1e6) }; }
  dispose() { this.offload = false; this.wanted = []; this.root.removeFromParent(); this.main.mesh.geometry.dispose(); this.shade.mesh.geometry.dispose(); this.mat.m.dispose(); this.mat.d.dispose(); }
}
