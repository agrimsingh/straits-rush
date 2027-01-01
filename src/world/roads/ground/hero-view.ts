import * as THREE from 'three';
import { addClearance, plant, SPECIES, trunksNear, type VegHandle } from '../../vegetation/api';
import type { LayerHost } from '../kit/layer';
import { mergeMeshes, MeshBuilder, type MeshData } from '../kit/mesh';
import { treePit, type HeroChunk, type HeroTile } from './hero';
import { TREE_CLEARING, type Tree } from './hero-planting';
import { CHUNK } from './hero-kit';
import { HeroMaterial } from './hero-material';
import { heroOn } from './hero-plan';
import { PitFitter } from './pits';

/** Detail range and triangle allowance for built work. */
const RANGE = { low: 0, medium: 60, high: 100, ultra: 140 }, CITY_RANGE = { low: 0, medium: 45, high: 70, ultra: 100 }, POOL = { low: 0, medium: 45000, high: 110000, ultra: 160000 };

function geometry(d: MeshData) {
  const g = new THREE.BufferGeometry(), n = d.position.length / 3, col = new Uint8Array(n * 4), nor = new Int8Array(n * 4);
  for (let i = 0; i < n * 4; i++) col[i] = Math.round(Math.min(1, Math.max(0, d.color[i])) * 255);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) nor[i * 4 + k] = Math.round(d.normal[i * 3 + k] * 127);
  g.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true));
  g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('surf', new THREE.BufferAttribute(d.surf, 2));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  return g;
}

/** Copies of one tree pit placed in the world, so they draw with the same program as the rest of the built work. */
function pitGeometry(d: MeshData, list: readonly { x: number; y: number; z: number; radius: number }[]) {
  const n = d.position.length / 3, N = n * list.length, ni = d.index.length;
  const P = new Float32Array(N * 3), Nn = new Float32Array(N * 3), uv = new Float32Array(N * 2), surf = new Float32Array(N * 2), I = new Uint32Array(ni * list.length);
  const col = new Uint8Array(N * 4);
  for (let i = 0; i < n * 4; i++) col[i] = Math.round(Math.min(1, Math.max(0, d.color[i])) * 255);
  const q = (v: number) => Math.round(v * 127) / 127;
  list.forEach((t, i) => {
    const s = Math.max(0.8, Math.min(1.5, 0.7 + t.radius * 1.2)), c = Math.cos(i * 2.4), sn = Math.sin(i * 2.4), o = i * n;
    for (let v = 0; v < n; v++) {
      const a = v * 3, b = (o + v) * 3, x = d.position[a] * s, z = d.position[a + 2] * s;
      P[b] = t.x + c * x + sn * z; P[b + 1] = t.y + d.position[a + 1]; P[b + 2] = t.z - sn * x + c * z;
      const nx = q(d.normal[a]) / s, ny = q(d.normal[a + 1]), nz = q(d.normal[a + 2]) / s;
      Nn[b] = c * nx + sn * nz; Nn[b + 1] = ny; Nn[b + 2] = -sn * nx + c * nz;
    }
    uv.set(d.uv, o * 2); surf.set(d.surf, o * 2); col.copyWithin(o * 4, 0, n * 4);
    for (let k = 0; k < ni; k++) I[i * ni + k] = d.index[k] + o;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('surf', new THREE.BufferAttribute(surf, 2));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingSphere();
  return g;
}

interface Slot { x: number; z: number; half: number; city: boolean; near: Uint32Array; far: Uint32Array; on: boolean }
/** Index buffers are sized to what is drawn, in steps, so counters that read the buffer see the real cost. */
const STEP = 3 * 2048;
/** One draw per tile; each chunk contributes its near or far triangles. */
class TileChunks {
  readonly mesh: THREE.Mesh; readonly slots: Slot[] = [];
  dirty = true;
  constructor(chunks: HeroChunk[], mat: THREE.Material) {
    const all = chunks.flatMap((c) => [c.near, c.far]), g = geometry(mergeMeshes(all));
    const idx = g.index!.array as Uint32Array;
    let o = 0;
    for (const c of chunks) {
      const near = idx.slice(o, o + c.near.index.length); o += near.length;
      const far = idx.slice(o, o + c.far.index.length); o += far.length;
      this.slots.push({ x: c.x, z: c.z, half: c.half ?? CHUNK / 2, city: !!c.city, near, far, on: false });
    }
    g.computeBoundingSphere(); g.computeBoundingBox();
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(3), 1));
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'roads:ground:hero-chunks'; this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false;
    this.mesh.userData.noReflection = true;
  }
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    const g = this.mesh.geometry;
    let n = 0;
    for (const s of this.slots) n += (s.on ? s.near : s.far).length;
    const cap = Math.max(STEP, Math.ceil(n / STEP) * STEP);
    let a = g.index!;
    if (a.count !== cap) {
      // release the old buffers before swapping in a resized index list
      g.dispose();
      g.setIndex((a = new THREE.BufferAttribute(new Uint32Array(cap), 1).setUsage(THREE.DynamicDrawUsage)));
    }
    const out = a.array as Uint32Array;
    let o = 0;
    for (const s of this.slots) { const i = s.on ? s.near : s.far; out.set(i, o); o += i.length; }
    out.fill(0, o);
    g.setDrawRange(0, o);
    a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(o, 3)); a.needsUpdate = true;
    this.mesh.visible = o > 0;
  }
}

/** Main-thread side of the stretch: material, tree pits fitted to live trunks, and ground cover. */
export class HeroView {
  readonly mat: HeroMaterial;
  private pits: THREE.Mesh | null = null;
  private geo: MeshData | null = null;
  private sig = '';
  private wait = 0;
  private sited = false;
  private tiles = new Set<TileChunks>();
  private fitter: PitFitter;
  private focus = new THREE.Vector3(1e6, 0, 1e6);
  private last = new THREE.Vector3(1e6, 0, 1e6);
  private trees: Tree[] = [];
  private planted: VegHandle[] = [];
  private deferred = 'hero-street-tree' in SPECIES;
  private treeSig = '';

  constructor(private host: LayerHost) {
    this.mat = new HeroMaterial(host);
    this.fitter = new PitFitter(host.city);
  }

  onTile(d: HeroTile, group: THREE.Group, tx: number, tz: number) {
    this.fitter.addTile(tx, tz, d.hard, d.pits);
    if (!this.sited && d.site) {
      this.mat.setSite(d.site); this.sited = true;
      // city undergrowth and grass stay off paved ground
      if (this.host.materials) for (let i = 0; i < d.paved.length; i += 4) { const [a, b, c, e] = d.paved.subarray(i, i + 4); addClearance({ polygon: [[a, b], [c, b], [c, e], [a, e]], affects: 'understory', clearGrass: true, margin: 0 }); }
    }
    if (this.host.materials && d.trees) this.plantTrees(d.trees);
    if (d.chunks.length) { const t = new TileChunks(d.chunks, this.mat.channel.material); group.add(t.mesh); this.tiles.add(t); this.select(t); }
    this.wait = 0; this.fitPits();
  }

  /** Stand-in trees for the stretch, used until vegetation ships its own authored layout here. */
  private plantTrees(trees: Tree[]) {
    const sig = trees.map((t) => `${t.x.toFixed(1)},${t.z.toFixed(1)}`).join(';');
    if (this.deferred || sig === this.treeSig) return;
    this.unplant();
    this.treeSig = sig; this.trees = trees;
    if (!trees.length) return;
    this.planted.push(addClearance({ polygon: TREE_CLEARING, affects: 'trees', margin: 0 }));
    for (const t of trees) if (!t.pit) this.planted.push(addClearance({ corridor: [[t.x - 0.5, t.z], [t.x + 0.5, t.z]], halfWidth: 6, affects: 'trees' }));
    this.planted.push(plant(trees.map((t) => ({ species: t.species, position: [t.x, t.y, t.z], height: t.h, crown: t.crown }))));
  }
  unplant() {
    for (const h of this.planted) h.remove();
    this.planted = []; this.trees = []; this.treeSig = '';
  }
  private deferToAuthored() {
    if (this.deferred || !this.trees.length) return;
    if (!trunksNear(30, -240, 120).some((t) => (t.species as string).startsWith('hero-'))) return;
    this.deferred = true;
    this.unplant();
  }

  update(focus: THREE.Vector3) {
    this.focus.copy(focus);
    if (focus.distanceToSquared(this.last) > 4) this.select();
    this.fitPits();
  }

  private select(fresh?: TileChunks) {
    this.last.copy(this.focus);
    const q = this.host.quality, R = RANGE[q] ?? 60, RC = CITY_RANGE[q] ?? 45, pool = POOL[q] ?? 45000, cand: { t: TileChunks; s: Slot; d: number }[] = [];
    for (const t of this.tiles) {
      if (t !== fresh && !t.mesh.parent?.parent) { this.tiles.delete(t); continue; }
      for (const s of t.slots) cand.push({ t, s, d: Math.hypot(Math.max(0, Math.abs(s.x - this.focus.x) - s.half), Math.max(0, Math.abs(s.z - this.focus.z) - s.half)) });
    }
    cand.sort((a, b) => a.d - b.d);
    let used = 0;
    for (const { t, s, d } of cand) {
      const n = s.near.length / 3, r = s.city ? RC : R, on = r > 0 && d < r * (s.on ? 1.1 : 1) && used + n <= pool;
      if (on) used += n;
      if (on !== s.on) { s.on = on; t.dirty = true; }
    }
    for (const t of this.tiles) t.flush();
  }

  private fitPits() {
    if (this.wait-- > 0 || !heroOn(this.host.city)) return;
    this.wait = 90;
    if (this.focus.x > 1e5) return;
    const cx = Math.round(this.focus.x / 40) * 40, cz = Math.round(this.focus.z / 40) * 40;
    this.deferToAuthored();
    const R = this.host.quality === 'low' ? 40 : 70;
    const own = this.trees.filter((t) => t.pit && Math.hypot(t.x - cx, t.z - cz) < R).map((t) => ({ x: t.x, y: t.y, z: t.z, radius: 0.2 }));
    const trunks = trunksNear(cx, cz, R).filter((t) => !own.some((o) => Math.abs(o.x - t.x) < 0.5 && Math.abs(o.z - t.z) < 0.5));
    const list = [...own, ...this.fitter.fit(trunks, this.host.clear, this.deferred)];
    const sig = list.map((t) => `${t.x.toFixed(1)},${t.z.toFixed(1)}`).join(';');
    if (sig === this.sig) return;
    this.sig = sig;
    if (this.pits) { this.host.root.remove(this.pits); this.pits.geometry.dispose(); this.pits = null; }
    if (!list.length) return;
    if (!this.geo) {
      const b = new MeshBuilder(); treePit(b); this.geo = b.build();
    }
    const im = new THREE.Mesh(pitGeometry(this.geo, list), this.mat.channel.material);
    im.receiveShadow = true; im.userData.noReflection = true; im.name = 'roads:ground:pits';
    this.host.root.add(im); this.pits = im;
  }
}
