/** Builds the drawable city of one race from its baked file. */
import * as THREE from 'three';
import { VIEW_TRIS, decodeMesh, decodeTrees, type ChunkInfo, type CityData, type CityHeader } from './format';
import { cityMaterials, type CityTextures, type LookUniforms } from './materials';

const empties = new Map<unknown, THREE.TypedArray>();
function dropArray(this: THREE.BufferAttribute) {
  const C = this.array.constructor as Uint16ArrayConstructor;
  let e = empties.get(C);
  if (!e) empties.set(C, (e = new C(0)));
  this.array = e;
}
const noRaycast = () => {};

function attr<T extends THREE.BufferAttribute>(a: T, release: boolean): T {
  if (release) a.onUpload(dropArray);
  return a;
}

interface Template { card: Float32Array; off: Float32Array; idx: Uint16Array }
class Quads {
  card: number[] = []; off: number[] = []; idx: number[] = [];
  add(part: number, a: number[], b = a) {
    const i = this.card.length / 3;
    this.card.push(-0.5, 0, part, 0.5, 0, part, 0.5, 1, part, -0.5, 1, part);
    this.off.push(...a, ...b, ...b, ...a);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  done(): Template { return { card: new Float32Array(this.card), off: new Float32Array(this.off), idx: new Uint16Array(this.idx) }; }
}
/** Distant trees are one card facing the camera; shrubs add a crossed one. */
function flatTree(n: number): Template { const q = new Quads(); for (let c = 0; c < n; c++) q.add(c, [0, 0, 0, c]); return q.done(); }
/** Near trees: trunk, limbs and a crown of leaf masses. */
function fullTree(): Template {
  const q = new Quads(), P = (k: number) => [Math.cos((k * 2 * Math.PI) / 3), 0, Math.sin((k * 2 * Math.PI) / 3), k];
  for (let k = 0; k < 3; k++) q.add(0, P(k), P(k + 1));
  for (let k = 0; k < 2; k++) { const a = k * 2.6 + 0.5; q.add(1, [Math.cos(a), 0.3 * k, Math.sin(a), k]); }
  const N = 9;
  for (let k = 0; k < N; k++) {
    if (k === 0) { q.add(2, [0, 0.1, 0, 0]); continue; }
    const y = 1 - (1.7 * (k - 0.5)) / (N - 1), r = Math.sqrt(Math.max(0, 1 - y * y)), a = k * 2.4;
    q.add(2, [Math.cos(a) * r, y, Math.sin(a) * r, k]);
  }
  return q.done();
}

export interface CityStats { track: string; draws: number; tris: number; chunks: number; trees: number; bytes: number; baked: Record<string, number> }

interface Item { mesh: THREE.Mesh; x: number; y: number; z: number; r: number; far: number; from: number; tris: number; d: number }
/** Modelled detail and the flat stand-ins that replace it at range. */
interface Swap { near: Item[]; far: Item[]; cost: number; on: boolean }
const frus = new THREE.Frustum(), mat = new THREE.Matrix4(), sph = new THREE.Sphere();

export class CityScene {
  readonly root = new THREE.Group();
  readonly header: CityHeader;
  readonly mats: ReturnType<typeof cityMaterials>;
  readonly stats: CityStats;
  private items: Item[] = [];
  private tpl = { near: fullTree(), far: flatTree(1), bush: flatTree(2) };
  private swaps: Swap[] = [];
  private order: Swap[] = [];

  constructor(data: CityData, look: LookUniforms, tx: CityTextures, private release = true) {
    const h = (this.header = data.header);
    this.root.name = 'phone-city';
    this.root.userData.surface = true;
    this.root.matrixAutoUpdate = false;
    this.mats = cityMaterials(look, tx, h.ground, h.far, h.sun, h.track);
    this.stats = { track: h.track, draws: 0, tris: 0, chunks: h.chunks.length, trees: 0, bytes: h.stats.bytes ?? 0, baked: h.stats };
    if (data.body.length) for (const c of h.chunks) this.push(c, data.body);
  }

  /** Adds one chunk decoded from `body`. */
  push(c: ChunkInfo, body: Uint8Array) {
    const { tpl, release } = this;
    let g: THREE.BufferGeometry, m: THREE.Material, tris: number;
    if (c.kind === 'trees') {
      const t = decodeTrees(body, c), ig = new THREE.InstancedBufferGeometry();
      const k = tpl[c.lod ?? 'far'], a = new THREE.BufferAttribute(k.card, 3);
      ig.setAttribute('position', a); ig.setAttribute('aCard', a);
      ig.setAttribute('aOff', new THREE.BufferAttribute(k.off, 4));
      ig.setIndex(new THREE.BufferAttribute(k.idx, 1));
      ig.setAttribute('iPos', attr(new THREE.InstancedBufferAttribute(t.pos, 4), release));
      ig.setAttribute('iInfo', attr(new THREE.InstancedBufferAttribute(t.info, 4, true), release));
      ig.instanceCount = c.n;
      g = ig; m = c.lod === 'near' ? this.mats.near : c.lod === 'bush' ? this.mats.bushes : this.mats.trees; tris = (c.n * k.idx.length) / 3;
      if (c.lod !== 'near') this.stats.trees += c.n;
    } else {
      const d = decodeMesh(body, c, c.kind === 'ground');
      g = new THREE.BufferGeometry();
      const pos = attr(new THREE.BufferAttribute(d.pos, 4), release);
      g.setAttribute('position', pos); g.setAttribute('aPos', pos);
      g.setAttribute('aNrm', attr(new THREE.BufferAttribute(d.nrm, 4, true), release));
      if (c.kind === 'solid') {
        g.setAttribute('aUv', attr(new THREE.BufferAttribute(d.uv, 2), release));
        g.setAttribute('aCol', attr(new THREE.BufferAttribute(d.col, 4, true), release));
      }
      g.setIndex(attr(new THREE.BufferAttribute(d.index, 1), release));
      m = c.kind === 'solid' ? this.mats.solid : this.mats.ground; tris = c.i / 3;
    }
    this.add(c, g, m, tris);
  }

  private add(c: ChunkInfo, g: THREE.BufferGeometry, m: THREE.Material, tris: number) {
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((c.s[0] - c.o[0]) / c.q, (c.s[1] - c.o[1]) / c.q, (c.s[2] - c.o[2]) / c.q), c.s[3] / c.q);
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `city-${c.kind}`;
    mesh.position.set(c.o[0], c.o[1], c.o[2]); mesh.scale.setScalar(c.q);
    mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
    mesh.raycast = noRaycast;
    mesh.renderOrder = c.kind === 'solid' ? 1 : c.kind === 'ground' ? 2 : 3;
    this.root.add(mesh);
    const it: Item = { mesh, x: c.s[0], y: c.s[1], z: c.s[2], r: c.s[3], far: c.far ?? Infinity, from: c.from ?? -Infinity, tris, d: 0 };
    this.items.push(it);
    if (c.kind !== 'solid' || (c.far === undefined && c.from === undefined)) return;
    let sw = this.swaps[this.swaps.length - 1];
    const head = sw?.near[0];
    if (!head || head.x !== it.x || head.y !== it.y || head.z !== it.z || head.r !== it.r) {
      if (c.far === undefined) return;
      this.swaps.push((sw = { near: [], far: [], cost: 0, on: false }));
      this.order.push(sw);
    }
    if (c.far !== undefined) { sw.near.push(it); sw.cost += tris; } else sw.far.push(it);
  }

  /** Hides chunks of small detail beyond their range and, given a view, keeps what it shows within budget. */
  update(cam: THREE.Vector3, view?: THREE.Camera, budget = VIEW_TRIS) {
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.far === Infinity && it.from === -Infinity) continue;
      const dx = it.x - cam.x, dy = it.y - cam.y, dz = it.z - cam.z;
      const d = (it.d = Math.sqrt(dx * dx + dy * dy + dz * dz) - it.r);
      it.mesh.visible = d < it.far && d >= it.from;
    }
    if (!view || !this.swaps.length) return;
    view.updateMatrixWorld();
    frus.setFromProjectionMatrix(mat.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
    let total = 0;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it.mesh.visible) continue;
      sph.center.set(it.x, it.y, it.z); sph.radius = it.r;
      if (frus.intersectsSphere(sph)) total += it.tris;
    }
    if (total > budget) {
      // farthest detail first; groups already swapped stay swapped a little longer so they do not flicker
      this.order.sort((a, b) => b.near[0].d + (b.on ? 0 : 15) - (a.near[0].d + (a.on ? 0 : 15)));
      for (const sw of this.order) {
        if (total <= budget) break;
        const it = sw.near[0];
        if (!it.mesh.visible) continue;
        sph.center.set(it.x, it.y, it.z); sph.radius = it.r;
        if (!frus.intersectsSphere(sph)) continue;
        for (const n of sw.near) n.mesh.visible = false;
        for (const f of sw.far) f.mesh.visible = true;
        total -= sw.cost - sw.far.reduce((n, f) => n + f.tris, 0);
      }
    }
    for (const sw of this.swaps) sw.on = sw.near[0].mesh.visible;
  }

  /** Draw calls and triangles inside a camera's view. */
  measure(cam: THREE.Camera) {
    const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const s = new THREE.Sphere();
    let draws = 0, tris = 0;
    for (const it of this.items) {
      s.center.set(it.x, it.y, it.z); s.radius = it.r;
      if (it.mesh.visible && f.intersectsSphere(s)) { draws++; tris += it.tris; }
    }
    this.stats.draws = draws; this.stats.tris = tris;
    return this.stats;
  }

  dispose() {
    this.root.removeFromParent();
    for (const it of this.items) it.mesh.geometry.dispose();
    this.items = []; this.swaps = []; this.order = [];
    this.root.clear();
    for (const m of [this.mats.solid, this.mats.ground, this.mats.near, this.mats.trees, this.mats.bushes]) m.dispose();
  }
}
