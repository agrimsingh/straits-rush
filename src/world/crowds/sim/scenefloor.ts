/** Collects drawn trackside, landmark and road geometry around spectator spots. */
import * as THREE from 'three';
import { DrawnFloor } from './drawnfloor';

const SKIP = /water|glass|glow|shadow|decal|spray|beam|fx|marking|wear|overlay|shade/i;
interface Src { g: THREE.BufferGeometry; m: number[] | null; box: THREE.Box3 }

function source(o: THREE.Object3D): Src | null {
  const mesh = o as THREE.Mesh, g = mesh.geometry, a = g?.attributes?.position as THREE.BufferAttribute | undefined;
  if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || !a || a.itemSize !== 3 || !(a.array instanceof Float32Array) || a.array.length !== a.count * 3) return null;
  if (mesh.userData.lmProxy || SKIP.test(mesh.name) || (mesh.material as THREE.Material)?.transparent) return null;
  if (!g.boundingBox) g.computeBoundingBox();
  const M = mesh.matrixWorld, I = M.elements[0] === 1 && M.elements[5] === 1 && M.elements[10] === 1 && !M.elements[12] && !M.elements[13] && !M.elements[14];
  return { g, m: I ? null : M.elements.slice(), box: I ? g.boundingBox! : g.boundingBox!.clone().applyMatrix4(M) };
}

const ROADS = new Set(['roads:solid', 'roads:solid:flat', 'roads:solid:near', 'roads:ground:flat', 'roads:ground:hero:flat', 'roads:structures', 'roads:furniture']);
type P = { x: number; y: number; z: number };

export class SceneFloor {
  private fixed: Src[] = [];
  private known = new WeakMap<THREE.Object3D, Src | null>();
  stats = { calls: 0, tris: 0, ms: 0 };
  constructor(private root: THREE.Object3D, kit: THREE.Object3D[]) {
    for (const o of kit) { o.updateMatrixWorld(true); o.traverse((c) => { const s = source(c); if (s) this.fixed.push(s); }); }
  }
  private of(o: THREE.Object3D) {
    let s = this.known.get(o);
    if (s === undefined || (s && s.g !== (o as THREE.Mesh).geometry)) this.known.set(o, (s = source(o)));
    return s;
  }
  measure(spots: P[], pad = 0.5, buildings = true): DrawnFloor | null {
    const g = this.over(spots, pad, buildings);
    for (;;) { const r = g.next(); if (r.done) return r.value; }
  }
  /** The same measurement in slices. */
  *over(spots: P[], pad = 0.5, buildings = true): Generator<void, DrawnFloor | null> {
    if (!spots.length) return null;
    let t0 = performance.now();
    const D = new DrawnFloor();
    for (const p of spots) D.want(p.x, p.y, p.z, pad);
    const [x0, z0, x1, z1] = D.bounds, list: Src[] = [];
    const feed = (s: Src | null) => { if (s && s.box.max.x > x0 && s.box.min.x < x1 && s.box.max.z > z0 && s.box.min.z < z1) list.push(s); };
    for (const s of this.fixed) feed(s);
    for (const top of this.root.children) {
      if (top.name === 'landmarks') for (const l of top.children) {
        const r = l.children.find((c) => /:lod0$/.test(c.name)) ?? l.children.find((c) => /:lod1$/.test(c.name));
        if (r) for (const c of r.children) if ((c as THREE.Mesh).isMesh) feed(this.of(c));
      } else if (top.name === 'roads') for (const cell of top.children) for (const c of cell.children) { if (ROADS.has(c.name)) feed(this.of(c)); }
      else if (buildings && top.name === 'buildings-root') top.traverse((c) => { if (c.name === 'buildings') feed(this.of(c)); });
    }
    for (const s of list) {
      const a = s.g.attributes.position.array, idx = s.g.index ? s.g.index.array : null, n = idx ? idx.length : a.length / 3;
      for (let t = 0; t < n; t += 12000) {
        D.add(a, idx, s.m ?? undefined, t, Math.min(n, t + 12000));
        if (performance.now() - t0 > 0.3) { this.stats.ms += performance.now() - t0; yield; t0 = performance.now(); }
      }
    }
    this.stats.calls++; this.stats.tris += D.tris; this.stats.ms += performance.now() - t0;
    return D;
  }
}
