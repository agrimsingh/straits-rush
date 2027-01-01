// Capped shadow caster for fidelity landmarks: kit, instanced and glb meshes all cast from one reduced proxy.
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

export const casterReady = () => MeshoptSimplifier.ready;

interface Caster { mesh: THREE.Mesh; part: string; tris: number }

const matOf = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;

/** Whether a LOD root uses the capped caster: baked parts or glbs loaded with options. */
export function usesCappedCaster(root: THREE.Object3D): boolean {
  if (root.userData.lmParts || root.userData.lmHasBake) return true;
  let found = false;
  root.traverse((o) => { if (o.userData.lmFidelity) found = true; });
  return found;
}

/** Animated instances cannot live in a static proxy. Mark one with userData.lmAnimated or DynamicDrawUsage. */
const animated = (m: THREE.InstancedMesh) => !!m.isInstancedMesh && (!!m.userData.lmAnimated || m.instanceMatrix.usage === THREE.DynamicDrawUsage);

function casters(root: THREE.Object3D): Caster[] {
  const out: Caster[] = [];
  for (const top of root.children) {
    // Named groups may move or hide.
    if (top.userData.lmGroup || top.userData.lmProxy || top.userData.lmDetail) continue;
    top.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isMesh || !m.visible || m.customDepthMaterial || animated(m) || (m as any).isSkinnedMesh || m.userData.lmNoShadow) return;
      const mat = matOf(m), g = m.geometry;
      if (!mat || mat.transparent || !g.attributes.position) return;
      const kit = !!g.attributes.lmInfo && (!mat.userData.deformed || mat.userData.lmFixed);
      if (!kit && !mat.userData.lmAsset) return;
      if (!m.castShadow && !m.userData.lmCasts) return;
      const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
      out.push({ mesh: m, part: top.userData.lmPart ?? '', tris: n * (m.isInstancedMesh ? m.count : 1) });
    });
  }
  return out;
}

/** Merge into one welded, position-only triangle soup in root space. */
function soup(root: THREE.Object3D, list: Caster[]) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const total = list.reduce((n, c) => n + c.tris, 0) * 3;
  const pos: number[] = [], idx = new Uint32Array(total), weld = new Map<string, number>();
  const v = new THREE.Vector3(), mw = new THREE.Matrix4(), im = new THREE.Matrix4();
  let k = 0;
  for (const { mesh } of list) {
    const g = mesh.geometry, P = g.attributes.position, I = g.index, n = I ? I.count : P.count, inst = mesh as THREE.InstancedMesh;
    const local = new Int32Array(P.count);
    for (let c = 0; c < (inst.isInstancedMesh ? inst.count : 1); c++) {
      mw.multiplyMatrices(inv, mesh.matrixWorld);
      if (inst.isInstancedMesh) { inst.getMatrixAt(c, im); mw.multiply(im); }
      local.fill(-1);
      for (let i = 0; i < n; i++) {
        const s = I ? I.getX(i) : i;
        if (local[s] < 0) {
          v.fromBufferAttribute(P, s).applyMatrix4(mw);
          const key = `${Math.round(v.x * 100)},${Math.round(v.y * 100)},${Math.round(v.z * 100)}`;
          let w = weld.get(key);
          if (w === undefined) { w = pos.length / 3; weld.set(key, w); pos.push(v.x, v.y, v.z); }
          local[s] = w;
        }
        idx[k++] = local[s];
      }
    }
  }
  return { pos: Float32Array.from(pos), idx };
}

/** Reduce to at most `cap` triangles: drop the smallest loose pieces, then simplify. */
export function reduceCaster(pos: Float32Array, idx: Uint32Array, cap: number): Uint32Array {
  if (idx.length / 3 <= cap) return idx;
  const nv = pos.length / 3, par = new Int32Array(nv);
  for (let i = 0; i < nv; i++) par[i] = i;
  const find = (a: number) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]); par[find(idx[i + 1])] = a; par[find(idx[i + 2])] = a; }
  const comps = new Map<number, { n: number; b: number[] }>();
  for (let i = 0; i < idx.length; i += 3) {
    const r = find(idx[i]);
    let c = comps.get(r);
    if (!c) comps.set(r, (c = { n: 0, b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }));
    c.n++;
    for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) { const x = pos[idx[i + j] * 3 + a]; if (x < c.b[a]) c.b[a] = x; if (x > c.b[a + 3]) c.b[a + 3] = x; }
  }
  // Keep pieces whose middle extent is largest; thin rails and mullions go first.
  const size = (b: number[]) => [b[3] - b[0], b[4] - b[1], b[5] - b[2]].sort((p, q) => q - p)[1];
  const ranked = [...comps].map(([r, c]) => ({ r, n: c.n, s: size(c.b) })).sort((p, q) => q.s - p.s);
  const keep = new Set<number>();
  let kept = 0;
  const room = MeshoptSimplifier.supported ? cap * 2 : cap;
  for (const c of ranked) { if (kept && kept + c.n > room) continue; keep.add(c.r); kept += c.n; }
  const sub = new Uint32Array(kept * 3);
  let o = 0;
  for (let i = 0; i < idx.length; i += 3) if (keep.has(find(idx[i]))) { sub[o++] = idx[i]; sub[o++] = idx[i + 1]; sub[o++] = idx[i + 2]; }
  const target = cap * 3;
  if (sub.length <= target) return sub;
  if (!MeshoptSimplifier.supported) return sub.slice(0, target);
  let [out] = MeshoptSimplifier.simplify(sub, pos, 3, target, 0.01, ['Prune']);
  if (out.length > target) [out] = MeshoptSimplifier.simplifySloppy(sub, pos, 3, null, target, 0.05);
  return out.length > target ? out.slice(0, target) : out;
}

let hidden: THREE.MeshBasicMaterial | null = null;

/** Make every static caster of `near` cast through one proxy of at most `cap` triangles, in all cascades. */
export function installCappedCaster(near: THREE.Object3D, far: THREE.Object3D | null, cap: number): (() => void) | null {
  const own = casters(near);
  if (!own.length) return null;
  const coarse = far ? casters(far) : [];
  const covered = new Set(coarse.map((c) => c.part));
  const missing = own.filter((c) => !covered.has(c.part));
  let { pos, idx } = coarse.length ? soup(far!, coarse) : soup(near, own);
  if (coarse.length && missing.length) {
    const extra = soup(near, missing), off = pos.length / 3;
    const p2 = new Float32Array(pos.length + extra.pos.length), i2 = new Uint32Array(idx.length + extra.idx.length);
    p2.set(pos); p2.set(extra.pos, pos.length); i2.set(idx);
    for (let i = 0; i < extra.idx.length; i++) i2[idx.length + i] = extra.idx[i] + off;
    pos = p2; idx = i2;
  }
  const red = reduceCaster(pos, idx, cap);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(red, 1));
  g.computeBoundingSphere();
  g.setDrawRange(0, 0);
  if (!hidden) {
    hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    hidden.shadowSide = THREE.DoubleSide; hidden.userData.shared = true; hidden.name = 'landmark-shadow-proxy';
  }
  const proxy = new THREE.Mesh(g, hidden);
  proxy.name = 'lm-shadow-proxy'; proxy.castShadow = true; proxy.userData.lmProxy = true;
  proxy.userData.bake = { exclude: true };
  proxy.onBeforeShadow = () => g.setDrawRange(0, red.length);
  proxy.onAfterShadow = () => g.setDrawRange(0, 0);
  near.add(proxy);
  for (const c of own) { c.mesh.castShadow = false; c.mesh.userData.lmCasts = true; }
  // Instances that start moving later take their shadows back.
  const watched = own.map((c) => c.mesh as THREE.InstancedMesh).filter((m) => m.isInstancedMesh).map((m) => ({ m, v: m.instanceMatrix.version }));
  if (watched.length) near.userData.lmWatchCasters = () => {
    for (let i = watched.length - 1; i >= 0; i--) {
      const { m, v } = watched[i];
      if (m.instanceMatrix.version === v) continue;
      m.castShadow = true; delete m.userData.lmCasts; watched.splice(i, 1);
    }
  };
  return () => {
    delete near.userData.lmWatchCasters;
    near.remove(proxy); g.dispose();
    for (const c of own) { c.mesh.castShadow = true; delete c.mesh.userData.lmCasts; }
  };
}
