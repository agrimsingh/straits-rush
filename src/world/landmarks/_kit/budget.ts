// Cross-landmark triangle cap and cheaper shadow casting.
import * as THREE from 'three';
import { FIDELITY_BUDGETS } from './pure';

/** lod0Tris: triangles landmarks may hold at LOD0 together (medium tier). proxyNear: cascades with a larger half extent (m) use proxies. */
export const budget = { lod0Tris: 600_000, proxyNear: 35, proxyMinTris: 30_000 };
/** Shadow caster triangles for fidelity landmarks. The Fullerton group counts as one hero caster. */
export const casterCap = (m: { id: string; tier: 'hero' | 'major' | 'standard' }) => (m.id in FIDELITY_BUDGETS ? 30_000 : { hero: 30_000, major: 15_000, standard: 8_000 }[m.tier]);

export interface Candidate { dist: number; weight: number; tris0: number; held: boolean }

/** Decide which candidates may use LOD0. Returns indices allowed. */
export function admit(c: Candidate[], cap: number): Set<number> {
  const rank = (x: Candidate) => (x.dist / x.weight) * (x.held ? 0.85 : 1);
  const order = c.map((_, i) => i).sort((a, b) => rank(c[a]) - rank(c[b]));
  const ok = new Set<number>();
  let used = 0;
  for (const i of order) {
    // The nearest landmark is always admitted.
    if (ok.size && used + c[i].tris0 > cap) continue;
    ok.add(i); used += c[i].tris0;
  }
  return ok;
}

const IDENTITY = new THREE.Matrix4();
const hiddenMats = new Map<number, THREE.MeshBasicMaterial>();
/** Invisible in colour passes; casts with the same sidedness as the source material. */
function hiddenMat(side: THREE.Side, shadowSide: THREE.Side | null) {
  const key = side * 10 + (shadowSide ?? 9);
  let m = hiddenMats.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side });
    m.shadowSide = shadowSide;
    m.userData.shared = true;
    m.name = 'landmark-shadow-proxy';
    hiddenMats.set(key, m);
  }
  return m;
}
const matOf = (m: THREE.Mesh) => { const x = m.material as THREE.Material; return hiddenMat(x.side, x.shadowSide); };

const isStaticCaster = (o: THREE.Object3D): o is THREE.Mesh => {
  const m = o as THREE.Mesh;
  if (!m.isMesh || !m.userData.lmStatic || m.userData.lmDetail || !m.castShadow || !m.visible || m.customDepthMaterial || !m.geometry.index) return false;
  m.updateMatrix();
  return (m.geometry.attributes.position.array instanceof Float32Array) && m.matrix.equals(IDENTITY);
};

/** One merged, position-only geometry per shadow sidedness. */
function casterGeometries(meshes: THREE.Mesh[]): { g: THREE.BufferGeometry; mat: THREE.Material }[] {
  const sets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const m of meshes) { const k = matOf(m); sets.set(k, [...(sets.get(k) ?? []), m.geometry]); }
  return [...sets].map(([mat, src]) => {
    let nv = 0, ni = 0;
    for (const g of src) { nv += g.attributes.position.count; ni += g.index!.count; }
    const P = new Float32Array(nv * 3), I = new Uint32Array(ni);
    let ov = 0, oi = 0;
    for (const g of src) {
      const p = g.attributes.position.array as Float32Array, ix = g.index!.array;
      P.set(p, ov * 3);
      for (let i = 0; i < ix.length; i++) I[oi + i] = ix[i] + ov;
      ov += p.length / 3; oi += ix.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.computeBoundingSphere();
    return { g, mat };
  });
}

const extent = (cam: THREE.Camera) => {
  const o = cam as THREE.OrthographicCamera;
  return o.isOrthographicCamera ? (o.right - o.left) / 2 : 0;
};
// The closest sun cascade's half extent is about 15–25 m; the second is above 45 m.
const useProxy = (cam: THREE.Camera) => extent(cam) > budget.proxyNear;
const staticTris = (root: THREE.Object3D) => root.children.filter(isStaticCaster).reduce((n, m) => n + m.geometry.index!.count / 3, 0);

/** Whether building a proxy for this LOD0 root is worthwhile. */
export const wantsProxy = (near: THREE.Object3D) => staticTris(near) > budget.proxyMinTris;

/**
 * Make `near` cast its shadows from `far`'s cheaper geometry in the distant cascades.
 * `near` keeps its own casters in the closest cascade. Returns a disposer.
 */
export function installShadowProxy(near: THREE.Object3D, far: THREE.Object3D): (() => void) | null {
  const casters = near.children.filter(isStaticCaster);
  const sources = far.children.filter(isStaticCaster);
  if (!casters.length || !sources.length) return null;
  const proxies = casterGeometries(sources).map(({ g, mat }) => {
    const full = g.index!.count;
    g.setDrawRange(0, 0);
    const proxy = new THREE.Mesh(g, mat);
    proxy.name = 'lm-shadow-proxy';
    proxy.castShadow = true;
    proxy.userData.lmProxy = true;
    // Only the shadow pass should ever see triangles here.
    proxy.onBeforeShadow = (_r, _o, _c, sc) => { g.setDrawRange(0, useProxy(sc) ? full : 0); };
    proxy.onAfterShadow = () => { g.setDrawRange(0, 0); };
    // Proxies only replace casters in sun cascades; elsewhere they would cost an empty draw and a shader compile.
    proxy.intersectsFrustum = (f) => (f as { shadowCascade?: boolean }).shadowCascade === true && f.intersectsObject(proxy);
    near.add(proxy);
    return proxy;
  });
  for (const m of casters) {
    const dr = m.geometry.drawRange, start = dr.start, count = dr.count;
    m.onBeforeShadow = (_r, _o, _c, sc) => { if (useProxy(sc)) m.geometry.setDrawRange(0, 0); };
    m.onAfterShadow = () => { m.geometry.setDrawRange(start, count); };
  }
  return () => {
    for (const p of proxies) { near.remove(p); p.geometry.dispose(); }
    for (const m of casters) { m.onBeforeShadow = THREE.Object3D.prototype.onBeforeShadow; m.onAfterShadow = THREE.Object3D.prototype.onAfterShadow; }
  };
}
