import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Per-instance placement. `rotY` uses contract heading (positive = left). */
export interface Placement {
  x?: number; y?: number; z?: number;
  pos?: { x: number; y: number; z: number } | readonly number[];
  rotY?: number; heading?: number;
  quat?: { x: number; y: number; z: number; w: number } | readonly number[];
  scale?: number | readonly number[] | { x: number; y: number; z: number };
  color?: THREE.ColorRepresentation;
}
export type Placements = Float32Array | readonly (Placement | THREE.Matrix4)[];

export interface InstanceOptions {
  castShadow?: boolean; receiveShadow?: boolean;
  /** 3 floats per instance, linear RGB. */
  colors?: Float32Array;
  /** Split into square cells of this many metres so frustum culling skips far cells. */
  cellSize?: number;
  /** Mark matrices dynamic for later setMatrix(). */
  dynamic?: boolean;
  name?: string;
}

export interface InstanceGroup extends THREE.Group {
  readonly meshes: THREE.InstancedMesh[];
  readonly capacity: number;
  /** Show only the first n placements (ignored when split into cells). */
  setCount(n: number): void;
  setMatrix(i: number, m: THREE.Matrix4): void;
  /** Frees instance buffers only; geometry and materials stay with the asset cache. */
  dispose(): void;
}

interface Part { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; local: THREE.Matrix4; name: string }

/** One entry per mesh below `root`, with its transform relative to root. */
export function collectParts(root: THREE.Object3D): Part[] {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const parts: Part[] = [];
  root.traverse((o: any) => {
    if (!o.isMesh || !o.geometry) return;
    if (o.isSkinnedMesh || o.isInstancedMesh) { console.warn(`[assets] '${o.name}' cannot be instanced, skipped`); return; }
    parts.push({ geometry: o.geometry, material: o.material, local: inv.clone().multiply(o.matrixWorld), name: o.name });
  });
  return parts;
}

const _v = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
const vec = (out: THREE.Vector3, v: any) => (v.length !== undefined ? out.set(v[0], v[1], v[2]) : out.set(v.x, v.y, v.z));

export function toMatrices(p: Placements): { matrices: Float32Array; colors?: Float32Array } {
  if (p instanceof Float32Array) return { matrices: p };
  const matrices = new Float32Array(p.length * 16);
  let colors: Float32Array | undefined;
  p.forEach((it, i) => {
    if ((it as THREE.Matrix4).isMatrix4) { (it as THREE.Matrix4).toArray(matrices, i * 16); return; }
    const a = it as Placement, q: any = a.quat;
    if (a.pos) vec(_v, a.pos); else _v.set(a.x ?? 0, a.y ?? 0, a.z ?? 0);
    if (q) q.length !== undefined ? _q.set(q[0], q[1], q[2], q[3]) : _q.set(q.x, q.y, q.z, q.w);
    else _q.setFromAxisAngle(_up, a.rotY ?? a.heading ?? 0);
    if (a.scale === undefined || typeof a.scale === 'number') _s.setScalar(a.scale ?? 1); else vec(_s, a.scale);
    _m.compose(_v, _q, _s).toArray(matrices, i * 16);
    if (a.color !== undefined) { (colors ??= new Float32Array(p.length * 3).fill(1)); _c.set(a.color).toArray(colors, i * 3); }
  });
  return { matrices, colors };
}

const IDENT = new THREE.Matrix4();

/** Build one InstancedMesh per sub-mesh of a model, preserving each sub-mesh's local transform. */
export function instanceModel(root: THREE.Object3D, placements: Placements, o: InstanceOptions = {}): InstanceGroup {
  const conv = toMatrices(placements), mats = conv.matrices, cols = o.colors ?? conv.colors, n = mats.length >> 4;
  const parts = collectParts(root);
  const g = new THREE.Group() as InstanceGroup & { meshes: THREE.InstancedMesh[]; capacity: number };
  g.name = o.name ?? `${root.name || 'model'}-instances`;
  const cells = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = o.cellSize ? `${Math.floor(mats[i * 16 + 12] / o.cellSize)}_${Math.floor(mats[i * 16 + 14] / o.cellSize)}` : '';
    let c = cells.get(k);
    if (!c) cells.set(k, (c = []));
    c.push(i);
  }
  const slot = new Int32Array(n), owner: { meshes: InstMesh[] }[] = [], ownerOf = new Int32Array(n);
  const meshes: THREE.InstancedMesh[] = [];
  type InstMesh = { mesh: THREE.InstancedMesh; local: THREE.Matrix4 | null };
  const write = (m: InstMesh, i: number, src: THREE.Matrix4) => {
    m.mesh.setMatrixAt(i, m.local ? _tmp.multiplyMatrices(src, m.local) : src);
  };
  for (const idx of cells.values()) {
    const cell = { meshes: [] as InstMesh[] }, ci = owner.push(cell) - 1;
    idx.forEach((src, i) => { slot[src] = i; ownerOf[src] = ci; });
    for (const p of parts) {
      const mesh = new THREE.InstancedMesh(p.geometry, p.material, idx.length);
      mesh.name = p.name;
      mesh.castShadow = o.castShadow ?? true; mesh.receiveShadow = o.receiveShadow ?? true;
      if (o.dynamic) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const im = { mesh, local: p.local.equals(IDENT) ? null : p.local };
      if (!im.local && !o.cellSize) (mesh.instanceMatrix.array as Float32Array).set(mats.subarray(0, n * 16));
      else idx.forEach((src, i) => write(im, i, _m.fromArray(mats, src * 16)));
      if (cols) {
        const c = new Float32Array(idx.length * 3);
        idx.forEach((src, i) => c.set(cols.subarray(src * 3, src * 3 + 3), i * 3));
        mesh.instanceColor = new THREE.InstancedBufferAttribute(c, 3);
      }
      mesh.computeBoundingSphere();
      if (o.dynamic) mesh.frustumCulled = false;
      cell.meshes.push(im); meshes.push(mesh); g.add(mesh);
    }
  }
  g.meshes = meshes; g.capacity = n;
  g.setCount = (c) => { if (!o.cellSize) for (const m of meshes) m.count = Math.max(0, Math.min(n, c)); };
  g.setMatrix = (i, m) => { for (const im of owner[ownerOf[i]].meshes) { write(im, slot[i], m); im.mesh.instanceMatrix.needsUpdate = true; im.mesh.boundingSphere = null; } };
  g.dispose = () => { g.removeFromParent(); for (const m of meshes) m.dispose(); g.clear(); };
  return g;
}
const _tmp = new THREE.Matrix4();

/** Merged copy of each static mesh with its transform baked in. GPU-compressed attributes are expanded to floats. */
function bake(g: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k];
    if (!a) continue;
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
    out.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
  }
  const count = g.attributes.position.count;
  const idx = g.index ? Uint32Array.from({ length: g.index.count }, (_, i) => g.index!.getX(i)) : Uint32Array.from({ length: count }, (_, i) => i);
  if (m.determinant() < 0) for (let i = 0; i + 2 < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out.applyMatrix4(m);
}

/**
 * Collapse a static model into one mesh per material (new geometry, shared materials).
 * Reduces draw calls before instancing. Skinned and multi-material meshes are copied unchanged.
 */
export function mergeByMaterial(root: THREE.Object3D): THREE.Group {
  root.updateWorldMatrix(true, true);
  const out = new THREE.Group(), groups = new Map<string, { mat: THREE.Material; gs: THREE.BufferGeometry[] }>();
  out.name = root.name;
  const inv = root.matrixWorld.clone().invert();
  root.traverse((o: any) => {
    if (!o.isMesh) return;
    const local = inv.clone().multiply(o.matrixWorld);
    if (o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || !o.geometry.attributes.position) {
      const c = o.clone(false); local.decompose(c.position, c.quaternion, c.scale); out.add(c); return;
    }
    const k = o.material.uuid + '|' + Object.keys(o.geometry.attributes).sort().map((a) => a + o.geometry.attributes[a].itemSize).join();
    let e = groups.get(k);
    if (!e) groups.set(k, (e = { mat: o.material, gs: [] }));
    e.gs.push(bake(o.geometry, local));
  });
  for (const { mat, gs } of groups.values()) {
    const geo = gs.length === 1 ? gs[0] : mergeGeometries(gs, false);
    if (!geo) { for (const x of gs) out.add(new THREE.Mesh(x, mat)); continue; }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = mat.name;
    out.add(mesh);
  }
  return out;
}

/** A THREE.BatchedMesh holding several models that share `material` (defaults to the first found). */
export function batchModels(items: { root: THREE.Object3D; placements: Placements }[], material?: THREE.Material): THREE.BatchedMesh {
  const prep = items.map((it) => ({ parts: collectParts(it.root).map((p) => ({ ...p, geo: bake(p.geometry, p.local) })), conv: toMatrices(it.placements) }));
  const all = prep.flatMap((p) => p.parts);
  const mat = material ?? ([all[0]?.material].flat()[0] as THREE.Material) ?? new THREE.MeshStandardMaterial();
  const verts = all.reduce((s, p) => s + p.geo.attributes.position.count, 0), ind = all.reduce((s, p) => s + p.geo.index!.count, 0);
  const inst = prep.reduce((s, p) => s + p.parts.length * (p.conv.matrices.length >> 4), 0);
  // Every geometry in a batch needs identical attributes: keep the shared ones.
  const sig = new Map<string, number>();
  for (const k of Object.keys(all[0]?.geo.attributes ?? {})) if (all.every((p) => p.geo.attributes[k]?.itemSize === all[0].geo.attributes[k].itemSize)) sig.set(k, all[0].geo.attributes[k].itemSize);
  for (const p of all) for (const k of Object.keys(p.geo.attributes)) if (!sig.has(k)) p.geo.deleteAttribute(k);
  const b = new THREE.BatchedMesh(Math.max(1, inst), Math.max(3, verts), Math.max(3, ind), mat);
  for (const { parts, conv } of prep) for (const p of parts) {
    const id = b.addGeometry(p.geo);
    for (let i = 0; i < conv.matrices.length >> 4; i++) {
      const k = b.addInstance(id);
      b.setMatrixAt(k, _m.fromArray(conv.matrices, i * 16));
      if (conv.colors) b.setColorAt(k, _c.fromArray(conv.colors, i * 3));
    }
  }
  return b;
}
