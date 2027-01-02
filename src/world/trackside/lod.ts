// Streams near-detail cells around the camera. Far geometry of many cells shares one batch per
// chunk; cells showing their near level drop out of its colour pass but keep casting shadows.
import * as THREE from 'three';
import { buildOnce, emptyGeo } from '../../perf/mem/dressing/park';
import { Ctx, LAYERS, LOD_CELL, type LodCell } from './ctx';
import { cutTriangles } from './cut';
import { Geo, clamp } from './geo';
import type { TracksideCut } from './types';

interface Cell {
  i: number; src: LodCell; box: THREE.Box3; on: boolean; farTris: number;
  near: THREE.Mesh | null; uncut: Map<TracksideCut, () => void>; tris: number; work: Geo | null; next: number; seen: number;
}

class Batch {
  readonly mesh: THREE.Mesh;
  private full: THREE.BufferAttribute;
  private part: THREE.BufferAttribute;
  private ranges: { cell: Cell; a: number; n: number }[] = [];
  tris = 0;
  constructor(parts: [Cell, Geo][], m: THREE.Material, name: string, shadow: boolean) {
    const g = new Geo();
    for (const [cell, src] of parts) { const a = g.idx.length; src.split(() => true, g); this.ranges.push({ cell, a, n: g.idx.length - a }); }
    const geo = g.build();
    this.full = geo.index!;
    this.part = new THREE.BufferAttribute(this.full.array.slice() as Uint16Array | Uint32Array, 1).setUsage(THREE.DynamicDrawUsage);
    this.mesh = new THREE.Mesh(geo, m);
    this.mesh.name = name; this.mesh.matrixAutoUpdate = false; this.mesh.castShadow = shadow;
    // Shadows and outside readers of the geometry see every cell; only the colour pass is filtered.
    this.mesh.onBeforeRender = () => { geo.setIndex(this.part); geo.setDrawRange(0, this.tris * 3); };
    this.mesh.onAfterRender = () => { geo.setIndex(this.full); geo.setDrawRange(0, Infinity); };
    this.mesh.userData.depthHook = true; // these hooks only choose indices
    this.refresh();
  }
  refresh() {
    const dst = this.part.array as Uint16Array | Uint32Array, src = this.full.array as Uint16Array | Uint32Array;
    let n = 0;
    for (const r of this.ranges) if (!r.cell.on) { dst.set(src.subarray(r.a, r.a + r.n), n); n += r.n; }
    this.tris = n / 3;
    this.part.clearUpdateRanges(); this.part.addUpdateRange(0, Math.max(1, n)); this.part.needsUpdate = true;
  }
  dispose() {
    // three.js frees only the attached index, so release each in turn.
    const g = this.mesh.geometry;
    g.setIndex(this.part); g.dispose(); g.setIndex(this.full); g.dispose();
  }
}

export class LodStream {
  private cells: Cell[] = [];
  private batches: { b: Batch; layer: 'solid' | 'fence'; cells: Set<Cell> }[] = [];
  private last = new THREE.Vector3(Infinity, 0, 0);
  private tick = 0;
  material: THREE.Material;
  private cuts = new Set<TracksideCut>();
  meshes = 0; tris = 0;

  constructor(ctx: Ctx, private addTo: (l: string, o: THREE.Object3D) => void, private remove: (l: string, o: THREE.Object3D) => void, private light: (g: Geo) => void, solid: THREE.Material, fence: THREE.Material, shadows: boolean, private reach: number, private budget = Infinity) {
    this.material = solid;
    const groups = new Map<string, [Cell, Geo][]>();
    const v = new THREE.Vector3();
    for (const [i, src] of [...ctx.lods].sort((a, b) => a[0] - b[0])) {
      if (!src.jobs.length) continue;
      const box = new THREE.Box3();
      for (const g of [src.far, src.fence]) for (let k = 0; k < g.count; k++) box.expandByPoint(v.fromArray(g.pos.a, k * 3));
      const pi = ctx.paths[0]!, s0 = ctx.hero!.s0 + i * LOD_CELL;
      for (let s = 0; s <= LOD_CELL; s += 8) { const q = ctx.sample(pi, s0 + s); for (const sd of [1, -1]) box.expandByPoint(v.fromArray(Ctx.pt(q, sd * Ctx.edge(q, sd)))); }
      const cell: Cell = { i, src, box, on: false, farTris: src.far.triangles, near: null, uncut: new Map(), tris: 0, work: null, next: 0, seen: 0 };
      this.cells.push(cell);
      const ci = clamp(Math.floor(src.ms / ctx.chunkLen), 0, ctx.nChunks - 1);
      for (const [l, g] of [['solid', src.far], ['fence', src.fence]] as const) if (g.idx.length) {
        light(g);
        const key = `${l}:${ci}`, list = groups.get(key); if (list) list.push([cell, g]); else groups.set(key, [[cell, g]]);
      }
    }
    for (const [key, parts] of groups) {
      const [layer, ci] = key.split(':') as ['solid' | 'fence', string];
      const b = new Batch(parts, layer === 'solid' ? solid : fence, `trackside-hero-${layer === 'solid' ? 'far' : 'fence'}-${ci}`, shadows && layer === 'solid');
      b.mesh.receiveShadow = LAYERS[layer].recv; b.mesh.renderOrder = LAYERS[layer].order;
      addTo(layer, b.mesh);
      this.batches.push({ b, layer, cells: new Set(parts.map((p) => p[0])) });
    }
    // The batches hold their own copies now.
    for (const c of this.cells) { c.src.far = emptyGeo(new Geo()); c.src.fence = emptyGeo(new Geo()); }
  }

  get farMeshes() { return this.batches.filter((x) => x.layer === 'solid').map((x) => x.b.mesh); }
  get farTris() { return this.cells.reduce((a, c) => a + c.farTris, 0); }
  get count() { return this.batches.length; }
  /** Triangles of the near cells currently resident. */
  get resident() { return this.cells.reduce((a, c) => a + (c.near ? c.tris : 0), 0); }

  cut(c: TracksideCut) {
    this.cuts.add(c);
    const undo: (() => void)[] = [];
    const apply = (m: THREE.Mesh) => { const r = cutTriangles(m.geometry, c); if (r) undo.push(r.undo); return !!r; };
    const touched = this.batches.filter((x) => c.layers.includes(x.layer) && apply(x.b.mesh));
    if (c.layers.includes('solid')) for (const cell of this.cells) this.cutNear(cell, c);
    for (const x of touched) x.b.refresh();
    return () => {
      this.cuts.delete(c); undo.reverse().forEach((f) => f());
      for (const cell of this.cells) { cell.uncut.get(c)?.(); cell.uncut.delete(c); }
      for (const x of touched) x.b.refresh();
    };
  }

  /** Near cells come and go while a cut is live, so each keeps its own way back. */
  private cutNear(cell: Cell, c: TracksideCut) {
    const r = cell.near && cutTriangles(cell.near.geometry, c);
    if (r) cell.uncut.set(c, r.undo);
  }

  setMaterial(m: THREE.Material) {
    this.material = m;
    for (const f of this.farMeshes) f.material = m;
    for (const c of this.cells) if (c.near) c.near.material = m;
  }

  private work(c: Cell, until: number) {
    c.work ??= new Geo();
    const jobs = c.src.jobs;
    while (c.next < jobs.length) {
      jobs[c.next++]!(c.work);
      if (performance.now() > until) return;
    }
    this.light(c.work);
    const m = new THREE.Mesh(buildOnce(c.work), this.material);
    c.near = m;
    for (const k of this.cuts) if (k.layers.includes('solid')) this.cutNear(c, k);
    m.name = `trackside-hero-near-${c.i}`; m.matrixAutoUpdate = false; m.receiveShadow = true; m.visible = false;
    m.userData.bake = { exclude: true };
    this.addTo('solid', m);
    c.tris = c.work.triangles; c.work = null; c.next = 0;
  }

  private drop(c: Cell) {
    if (!c.near) return;
    this.remove('solid', c.near); c.near.geometry.dispose(); c.near = null; c.uncut.clear();
  }

  /** `now` builds everything in reach at once; otherwise a few milliseconds go to it each frame. */
  update(cam: THREE.Vector3, hidden: Set<string>, range: number, now: boolean, ahead?: THREE.Vector3, room = Infinity) {
    this.meshes = 0; this.tris = 0; this.tick++;
    const jump = now || this.last.distanceToSquared(cam) > 40 * 40;
    this.last.copy(cam);
    const dist = this.cells.map((c) => c.box.distanceToPoint(cam));
    if (this.reach > 0) {
      const until = performance.now() + 3;
      const todo = this.cells.map((c, k) => [c, dist[k]!] as const).filter(([c, d]) => !c.near && d < this.reach * (jump ? 1 : 1.6)).sort((a, b) => a[1] - b[1]);
      for (const [c, d] of todo) {
        if (jump || d < 15) this.work(c, Infinity);
        else if (performance.now() < until) this.work(c, until);
      }
    }
    const dirty = new Set<Cell>();
    const show = !hidden.has('solid');
    let kept = 0;
    // Nearest cells first, preferring those ahead, until the triangle budget is spent.
    const want = new Set<Cell>(), mid = new THREE.Vector3();
    let left = Math.min(this.budget, room);
    this.cells.map((c, k) => [c, dist[k]!] as const).filter(([c, d]) => c.near && d < this.reach * (c.on ? 1.1 : 1))
      .map(([c, d]) => [c, d - (c.on ? 6 : 0) + (ahead && d > 0 && mid.subVectors(c.box.getCenter(mid), cam).dot(ahead) < 0 ? 25 : 0)] as const)
      .sort((a, b) => a[1] - b[1])
      .forEach(([c]) => { const cost = c.tris - c.farTris; if (cost <= left || !want.size) { want.add(c); left -= cost; } });
    this.cells.forEach((c, k) => {
      const d = dist[k]!, on = want.has(c);
      if (on !== c.on) { c.on = on; dirty.add(c); }
      if (c.near) {
        c.near.visible = show && on;
        if (d < this.reach * 1.6) c.seen = this.tick; else kept++;
        if (show && on) { this.meshes++; this.tris += c.tris; }
      } else if (c.work && d > this.reach * 2) { c.work = null; c.next = 0; }
    });
    // Keep a few cells behind the camera for a quick return.
    if (kept > 4) for (const c of this.cells.filter((c, k) => c.near && dist[k]! >= this.reach * 1.6).sort((a, b) => a.seen - b.seen).slice(0, kept - 4)) this.drop(c);
    for (const { b, layer, cells } of this.batches) {
      if (dirty.size) for (const c of dirty) if (cells.has(c)) { b.refresh(); break; }
      b.mesh.visible = !hidden.has(layer) && b.mesh.geometry.boundingBox!.distanceToPoint(cam) < LAYERS[layer].far * range;
      if (b.mesh.visible && b.tris) { this.meshes++; this.tris += b.tris; }
    }
  }

  dispose() {
    for (const c of this.cells) this.drop(c);
    for (const { b } of this.batches) b.dispose();
  }
}
