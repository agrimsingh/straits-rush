import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { FarProxyOpts, MaterialService } from '../../../core/world-types';
import { FADE_GLSL, FADE_PARS, fadeRange } from './fade';
import type { FarProxy } from './impostor';
import { chainPatch } from './materialPatch';

export interface ProxyGeometry { positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array }

/** Flatten every visible mesh under root into one world-space, vertex-colored soup. */
export function flatten(root: THREE.Object3D, origin = new THREE.Vector3(), minSize = 0): ProxyGeometry {
  root.updateMatrixWorld(true);
  const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [];
  const v = new THREE.Vector3(), n = new THREE.Vector3(), M = new THREE.Matrix4(), NM = new THREE.Matrix3(), inst = new THREE.Matrix4();
  const walk = (x: THREE.Object3D) => {
    const o = x as THREE.Mesh;
    if (o.isMesh && o.geometry.attributes.position && !(o as any).isBatchedMesh) emit(o);
    for (const c of x.children) if (c.visible) walk(c);
  };
  const emit = (o: any) => {
    const g = o.geometry as THREE.BufferGeometry, pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color;
    if (!(pos.array ?? (pos as any).data?.array)) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const count = o.isInstancedMesh ? o.count : 1;
    const groups = Array.isArray(o.material) ? g.groups : [{ start: 0, count: g.index ? g.index.count : pos.count, materialIndex: 0 }];
    for (let k = 0; k < count; k++) {
      if (o.isInstancedMesh) { o.getMatrixAt(k, inst); M.multiplyMatrices(o.matrixWorld, inst); } else M.copy(o.matrixWorld);
      if (g.boundingSphere!.radius * M.getMaxScaleOnAxis() < minSize) continue;
      NM.getNormalMatrix(M);
      const ic = new THREE.Color(1, 1, 1);
      if (o.instanceColor) o.getColorAt(k, ic);
      for (const grp of groups) {
        const m: any = Array.isArray(o.material) ? o.material[grp.materialIndex!] : o.material;
        if (!m || !m.visible || (m.transparent && m.opacity < 0.5)) continue;
        const base = new THREE.Color(m.color ?? 0x808080).multiply(ic);
        if (m.metalness > 0.5) base.multiplyScalar(0.95);
        if (m.emissive) base.add(new THREE.Color(m.emissive).multiplyScalar((m.emissiveIntensity ?? 1) * 0.8));
        const remap = new Map<number, number>();
        const end = Math.min(grp.start + grp.count, g.index ? g.index.count : pos.count);
        for (let i = grp.start; i < end; i++) {
          const src = g.index ? g.index.getX(i) : i;
          let d = remap.get(src);
          if (d === undefined) {
            d = P.length / 3; remap.set(src, d);
            v.fromBufferAttribute(pos, src).applyMatrix4(M).sub(origin);
            if (nor) n.fromBufferAttribute(nor, src).applyMatrix3(NM).normalize(); else n.set(0, 1, 0);
            P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z);
            if (col && m.vertexColors) C.push(base.r * col.getX(src), base.g * col.getY(src), base.b * col.getZ(src)); else C.push(base.r, base.g, base.b);
          }
          I.push(d);
        }
      }
    }
  };
  walk(root);
  return { positions: new Float32Array(P), normals: new Float32Array(N), colors: new Float32Array(C), indices: new Uint32Array(I) };
}

/** Reduce triangle count, preserving color seams as far as the budget allows. */
export async function simplifyProxy(g: ProxyGeometry, ratio: number, error = 0.01): Promise<ProxyGeometry> {
  await MeshoptSimplifier.ready;
  const target = Math.max(3, Math.floor((g.indices.length * ratio) / 3) * 3);
  if (target >= g.indices.length) return g;
  const attr = new Float32Array(g.colors.length * 2);
  for (let i = 0, j = 0; i < g.colors.length; i += 3, j += 6) { attr.set(g.normals.subarray(i, i + 3), j); attr.set(g.colors.subarray(i, i + 3), j + 3); }
  let [idx] = MeshoptSimplifier.simplifyWithAttributes(g.indices, g.positions, 3, attr, 6, [0.3, 0.3, 0.3, 0.6, 0.6, 0.6], null, target, error, ['Permissive', 'Prune']);
  if (idx.length > target * 2) {
    const [s] = MeshoptSimplifier.simplifySloppy(g.indices, g.positions, 3, null, target, error * 2);
    if (s.length >= 3) idx = s;
  }
  if (idx.length < 3) idx = g.indices.slice();
  idx = idx.slice();
  const [remap, n] = MeshoptSimplifier.compactMesh(idx);
  const out: ProxyGeometry = { positions: new Float32Array(n * 3), normals: new Float32Array(n * 3), colors: new Float32Array(n * 3), indices: idx };
  for (let i = 0; i < remap.length; i++) {
    const d = remap[i];
    if (d === 0xffffffff) continue;
    for (let k = 0; k < 3; k++) { out.positions[d * 3 + k] = g.positions[i * 3 + k]; out.normals[d * 3 + k] = g.normals[i * 3 + k]; out.colors[d * 3 + k] = g.colors[i * 3 + k]; }
  }
  return out;
}

export async function bakeProxyMesh(source: THREE.Object3D, o: FarProxyOpts = {}, materials?: MaterialService, minSize = 1): Promise<FarProxy | null> {
  const sphere = new THREE.Box3().setFromObject(source).getBoundingSphere(new THREE.Sphere());
  const origin = sphere.center.clone();
  const flat = flatten(source, origin, minSize);
  if (!flat.indices.length) return null;
  const p = await simplifyProxy(flat, o.ratio ?? 0.1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(p.normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(p.colors, 3));
  g.setIndex(new THREE.BufferAttribute(p.indices, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  const base = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 });
  const mat = materials?.extend?.(base) ?? base;
  const fade = { value: new THREE.Vector2(0, 1.0001) };
  chainPatch(mat, 'stproxy1', (s) => { s.uniforms.stFade = fade; s.fragmentShader = FADE_PARS + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + FADE_GLSL); });
  const mesh = new THREE.Mesh(g, mat);
  mesh.position.copy(origin); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.name = 'proxy';
  return {
    object: mesh, sphere, bytes: p.positions.byteLength * 3 + p.indices.byteLength,
    setFade: (k) => fadeRange(fade.value, k >= 1 ? 1.0001 : k, true),
    dispose: () => { mesh.removeFromParent(); g.dispose(); mat.dispose(); },
  };
}
