import * as THREE from 'three';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

/** Ineligible meshes stay untouched in the hierarchy. */
export function canBatch(o: THREE.Object3D, o2: { transparent?: boolean } = {}): o is THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  const m = o as any;
  if (!m.isMesh || m.isSkinnedMesh || m.isInstancedMesh || m.isBatchedMesh || Array.isArray(m.material) || !m.material || m.userData.noMerge) return false;
  const g: THREE.BufferGeometry = m.geometry;
  if (!g?.attributes.position || Object.keys(g.morphAttributes).length || g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return false;
  if (m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender || m.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow) return false;
  if (m.customDepthMaterial || m.customDistanceMaterial) return false;
  if (!o2.transparent && (m.material.transparent || m.material.blending !== THREE.NormalBlending)) return false;
  for (const k in g.attributes) if ((g.attributes[k] as any).isInstancedBufferAttribute) return false;
  return true;
}

const sig = (g: THREE.BufferGeometry) => Object.keys(g.attributes).sort().map((k) => {
  const a = g.attributes[k] as Attr & { gpuType?: number };
  return `${k}${a.itemSize}${STANDARD.has(k) ? '' : `:${a.array.constructor.name}${a.normalized ? 'n' : ''}`}`;
}).join(',');
const STANDARD = new Set(['position', 'normal', 'tangent', 'uv', 'uv1', 'color']);
const I = new THREE.Matrix4();

interface Piece { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>; m: THREE.Matrix4 }

/** Materials differing only in colour can share one draw once the colour is baked into vertices. */
function colorKey(m: any): string | null {
  if (!m.color || m.vertexColors || m.map || m.transparent || m.alphaMap || m.normalMap || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;
  if (!['MeshStandardMaterial', 'MeshLambertMaterial', 'MeshBasicMaterial', 'MeshPhongMaterial'].includes(m.type)) return null;
  return [m.type, m.roughness, m.metalness, m.emissive?.getHexString(), m.emissiveIntensity, m.side, m.flatShading, m.fog, m.envMapIntensity, m.envMap?.uuid, m.toneMapped, m.shadowSide, m.polygonOffset, m.depthWrite, m.dithering].join('|');
}

export interface MergeOptions {
  /** Split output into square cells (metres, in root space) so frustum culling stays effective. */
  chunkSize?: number;
  /** Bake differing solid colours of otherwise identical untextured materials into vertex colours. */
  bakeColors?: boolean;
  /** Also merge transparent meshes (loses per-object sorting). */
  transparent?: boolean;
  /** Custom grouping: return a key and the material to draw with, or null to skip. */
  group?: (m: THREE.Mesh, material: THREE.Material) => { key: string; material: THREE.Material } | null;
  /** Leave these objects and their descendants alone. */
  keep?: (o: THREE.Object3D) => boolean;
  /** Dispose the source geometries once replaced. Only when nothing else uses them. */
  disposeSources?: boolean;
  minCount?: number;
  /** instanceRepeated: ignore lighter geometry. */
  instanceMinTris?: number;
}

export interface BatchStats { before: number; after: number; merged: THREE.Mesh[]; restore(): void }

function collect(root: THREE.Object3D, o: MergeOptions, fn: (p: Piece) => void, all: { n: number }) {
  const walk = (obj: THREE.Object3D, parent: THREE.Matrix4) => {
    for (const c of obj.children) {
      if (!c.visible || c.userData.noMerge || (c as any).isLOD || o.keep?.(c)) continue;
      if (c.matrixAutoUpdate) c.updateMatrix();
      const m = new THREE.Matrix4().multiplyMatrices(parent, c.matrix);
      if ((c as THREE.Mesh).isMesh) { all.n++; if (canBatch(c, o)) fn({ mesh: c, m }); }
      walk(c, m);
    }
  };
  walk(root, I);
}

function detach(p: Piece) {
  const parent = p.mesh.parent!;
  // Keep children (attachments) in place by leaving an empty transform behind.
  let holder: THREE.Object3D | null = null;
  if (p.mesh.children.length) {
    holder = new THREE.Object3D(); holder.name = p.mesh.name; holder.matrixAutoUpdate = false; holder.matrix.copy(p.mesh.matrix);
    holder.position.copy(p.mesh.position); holder.quaternion.copy(p.mesh.quaternion); holder.scale.copy(p.mesh.scale);
    for (const c of [...p.mesh.children]) holder.add(c);
    parent.add(holder);
  }
  parent.remove(p.mesh);
  return () => { if (holder) { for (const c of [...holder.children]) p.mesh.add(c); parent.remove(holder); } parent.add(p.mesh); };
}

const read = (a: Attr, out: Float32Array, at: number) => {
  const n = a.itemSize;
  if (!(a as any).isInterleavedBufferAttribute && !a.normalized && a.array instanceof Float32Array) { out.set(a.array.subarray(0, a.count * n), at); return; }
  for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[at + i * n + c] = a.getComponent(i, c);
};

function mergePieces(ps: Piece[], bake: boolean): THREE.BufferGeometry {
  const names = Object.keys(ps[0].mesh.geometry.attributes);
  let nv = 0, ni = 0;
  for (const { mesh: { geometry: g } } of ps) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  const bufs: Record<string, { arr: any; n: number }> = {};
  for (const k of names) {
    const a = ps[0].mesh.geometry.attributes[k] as any, n = a.itemSize;
    const plain = STANDARD.has(k) || a.isInterleavedBufferAttribute;
    const arr = plain ? new Float32Array(nv * n) : new a.array.constructor(nv * n);
    const attr = new THREE.BufferAttribute(arr, n, plain ? false : a.normalized);
    if (!plain && a.gpuType !== undefined) attr.gpuType = a.gpuType;
    out.setAttribute(k, attr); bufs[k] = { arr, n };
  }
  const col = bake ? new Float32Array(nv * 3) : null;
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let vo = 0, io = 0;
  for (const { mesh, m } of ps) {
    const g = mesh.geometry, count = g.attributes.position.count, flip = m.determinant() < 0;
    nm.getNormalMatrix(m);
    for (const k of names) {
      const a = g.attributes[k] as Attr, { arr, n } = bufs[k], at = vo * n;
      if (arr instanceof Float32Array) read(a, arr, at); else arr.set((a as THREE.BufferAttribute).array.subarray(0, count * n), at);
      if (k === 'position') for (let i = at; i < at + count * 3; i += 3) v.fromArray(arr, i).applyMatrix4(m).toArray(arr, i);
      else if (k === 'normal') for (let i = at; i < at + count * 3; i += 3) v.fromArray(arr, i).applyMatrix3(nm).normalize().toArray(arr, i);
      else if (k === 'tangent') for (let i = at; i < at + count * 4; i += 4) { v.fromArray(arr, i).transformDirection(m).toArray(arr, i); if (flip) arr[i + 3] *= -1; }
    }
    if (col) { const c = (mesh.material as THREE.MeshStandardMaterial).color; for (let i = 0; i < count; i++) c.toArray(col, (vo + i) * 3); }
    const ic = g.index ? g.index.count : count;
    for (let i = 0; i < ic; i += 3) {
      const A = g.index ? g.index.getX(i) : i, B = g.index ? g.index.getX(i + 1) : i + 1, C = g.index ? g.index.getX(i + 2) : i + 2;
      idx[io++] = A + vo; idx[io++] = (flip ? C : B) + vo; idx[io++] = (flip ? B : C) + vo;
    }
    vo += count;
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

function copyFlags(dst: THREE.Mesh, src: THREE.Mesh) {
  dst.castShadow = src.castShadow; dst.receiveShadow = src.receiveShadow; dst.renderOrder = src.renderOrder; dst.layers.mask = src.layers.mask;
  dst.matrixAutoUpdate = false; dst.updateMatrix();
  dst.name = `merged:${src.name || (src.material as THREE.Material).name || 'mesh'}`;
  dst.userData = { ...src.userData };
}
const flags = (m: THREE.Mesh) => `${+m.castShadow}${+m.receiveShadow}|${m.renderOrder}|${m.layers.mask}`;
const cellOf = (p: Piece, size?: number) => {
  if (!size) return '';
  const g = p.mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
  const c = g.boundingSphere!.center.clone().applyMatrix4(p.m);
  return `|${Math.floor(c.x / size)},${Math.floor(c.z / size)}`;
};

/**
 * Replace static meshes under `root` with one merged mesh per material, attached directly to `root`.
 * Custom vertex attributes are preserved. Mark animated nodes with `userData.noMerge = true`.
 * Shaders that depend on object-space positions will look different after merging.
 */
export function mergeStatic(root: THREE.Object3D, o: MergeOptions = {}): BatchStats {
  const groups = new Map<string, { mat: THREE.Material; ps: Piece[]; bake: boolean }>();
  const all = { n: 0 };
  collect(root, o, (p) => {
    let mat = p.mesh.material, key = mat.uuid, bake = false;
    if (o.group) { const g = o.group(p.mesh, mat); if (!g) return; key = g.key; mat = g.material; }
    else if (o.bakeColors && !p.mesh.geometry.attributes.color) { const k = colorKey(mat); if (k) { key = k; bake = true; } }
    key += `|${sig(p.mesh.geometry)}|${flags(p.mesh)}${cellOf(p, o.chunkSize)}`;
    let g = groups.get(key); if (!g) groups.set(key, (g = { mat, ps: [], bake }));
    g.ps.push(p);
  }, all);
  return finish(all.n, groups, o.minCount ?? 2, (g, undo) => {
    let mat = g.mat; const bake = g.bake && g.ps.some((p) => p.mesh.material !== mat);
    if (bake) { const c = mat.clone() as THREE.MeshStandardMaterial; c.color.set(1, 1, 1); c.vertexColors = true; delete c.userData.shared; mat = c; undo.push(() => c.dispose()); }
    const mesh = new THREE.Mesh(mergePieces(g.ps, bake), mat);
    copyFlags(mesh, g.ps[0].mesh);
    for (const p of g.ps) { undo.push(detach(p)); if (o.disposeSources) p.mesh.geometry.dispose(); }
    undo.push(() => mesh.geometry.dispose());
    root.add(mesh); return mesh;
  });
}

function finish<G extends { ps: Piece[] }>(before: number, groups: Map<string, G>, min: number, make: (g: G, undo: (() => void)[]) => THREE.Mesh): BatchStats {
  const undo: (() => void)[] = [], merged: THREE.Mesh[] = []; let after = before;
  for (const g of groups.values()) {
    if (g.ps.length < Math.max(2, min)) continue;
    merged.push(make(g, undo)); after -= g.ps.length - 1;
  }
  return { before, after, merged, restore() { for (const m of merged) m.removeFromParent(); while (undo.length) undo.pop()!(); } };
}

/** Replace meshes that share geometry and material with InstancedMeshes under `root`. */
export function instanceRepeated(root: THREE.Object3D, o: MergeOptions = {}): BatchStats {
  const groups = new Map<string, { mat: THREE.Material; ps: Piece[]; bake: boolean }>();
  const all = { n: 0 };
  collect(root, o, (p) => {
    if (p.m.determinant() < 0 || triCount(p.mesh.geometry) < (o.instanceMinTris ?? 0)) return; // one winding per draw
    const mat = p.mesh.material; let key = mat.uuid, bake = false;
    if (o.bakeColors && !p.mesh.geometry.attributes.color) { const k = colorKey(mat); if (k) { key = k; bake = true; } }
    key = `${p.mesh.geometry.uuid}|${key}|${flags(p.mesh)}${cellOf(p, o.chunkSize)}`;
    let g = groups.get(key); if (!g) groups.set(key, (g = { mat, ps: [], bake }));
    g.ps.push(p);
  }, all);
  return finish(all.n, groups, o.minCount ?? 4, (g, undo) => {
    let mat = g.mat; const bake = g.bake && g.ps.some((p) => p.mesh.material !== mat);
    if (bake) { const c = mat.clone() as THREE.MeshStandardMaterial; c.color.set(1, 1, 1); delete c.userData.shared; mat = c; undo.push(() => c.dispose()); }
    const im = new THREE.InstancedMesh(g.ps[0].mesh.geometry, mat, g.ps.length);
    g.ps.forEach((p, i) => { im.setMatrixAt(i, p.m); if (bake) im.setColorAt(i, (p.mesh.material as THREE.MeshStandardMaterial).color); undo.push(detach(p)); });
    copyFlags(im, g.ps[0].mesh); im.computeBoundingSphere();
    undo.push(() => im.dispose());
    root.add(im); return im;
  });
}

/** Instance heavy repeats, then merge what is left. */
export function optimizeStatic(root: THREE.Object3D, o: MergeOptions & { instanceAbove?: number } = {}): BatchStats {
  const a = instanceRepeated(root, { ...o, minCount: o.instanceAbove ?? 12, instanceMinTris: 50 });
  const b = mergeStatic(root, o);
  const after = b.after;
  return { before: a.before, after, merged: [...a.merged, ...b.merged], restore() { b.restore(); a.restore(); } };
}

export const triCount = (g: THREE.BufferGeometry) => Math.floor((g.index?.count ?? g.attributes.position?.count ?? 0) / 3);

/** Stop recomputing local matrices every frame for static content. */
export function freeze(root: THREE.Object3D) { root.traverse((o) => { if (o.userData.dynamic) return; if (o.matrixAutoUpdate) { o.updateMatrix(); o.matrixAutoUpdate = false; } }); root.updateMatrixWorld(true); }
