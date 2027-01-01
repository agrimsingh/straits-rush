/** Keeps a map of cover around the camera from the drawn city. */
import * as THREE from 'three';
import { H } from '../../../world/roads/ground/hero-surf';
import type { PlantSource } from '../../../world/crowds/sim/planting';
import { CoverMap, SPAN } from './cover';

const AWAY = /^(crowds|traffic|water|farField|tiles|vegetation|veg-|transit-station|interior-shell|lookdev-skyline|sky$)|weather|^rain|-fx/i;
const SKIP = /water|glow|shadow|mirror|decal|spray|beam|fx|marking|wear|overlay|shade|leaves|foliage|plant|tree|grass|ivy|fade|proxy|signal/i;
const SOFT = new Set<number>([H.lawn, H.bed, H.water, H.foam]);

interface Src { g: THREE.BufferGeometry; m: number[] | null; n: number; ground: boolean; soft?: (v: number) => boolean }

export class CoverScene {
  map = new CoverMap();
  private spare = new CoverMap();
  private job: Generator<void> | null = null;
  private sig = -1; private cx = 1e9; private cz = 1e9; private wait = 0; private again = 0;
  private box = new THREE.Box3();
  version = 0; ms = 0; sources = 0;
  constructor(private root: THREE.Object3D) {}

  private list(x: number, y: number, z: number) {
    const out: Src[] = [], R = SPAN / 2 + 2, seen = new Set<THREE.BufferGeometry>();
    const visit = (o: THREE.Object3D) => {
      if (!o.visible) return;
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        const g = mesh.geometry, a = g?.attributes?.position as THREE.BufferAttribute | undefined, mat = mesh.material as THREE.Material;
        if ((mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.BatchedMesh).isBatchedMesh || !a || a.itemSize !== 3 || !(a.array instanceof Float32Array) || a.array.length !== a.count * 3) return;
        if (mesh.userData.lmProxy || SKIP.test(mesh.name) || /buildings-text/.test(mat?.name ?? '') || seen.has(g) || mat?.colorWrite === false || (mat?.transparent && !/glass|canopy|roof/i.test(mesh.name + mat.name))) return;
        if (!g.boundingBox) g.computeBoundingBox();
        const e = mesh.matrixWorld.elements, I = e[0] === 1 && e[5] === 1 && e[10] === 1 && !e[12] && !e[13] && !e[14];
        const b = I ? g.boundingBox! : this.box.copy(g.boundingBox!).applyMatrix4(mesh.matrixWorld);
        if (b.max.x < x - R || b.min.x > x + R || b.max.z < z - R || b.min.z > z + R || b.min.y > y + 60 || b.max.y < y - 1.5) return;
        const n = Math.min(g.drawRange.count, g.index ? g.index.count : a.count);
        if (!n) return;
        seen.add(g);
        const surf = g.attributes.surf?.array;
        out.push({ g, m: I ? null : e.slice(), n, ground: !/furniture|prop|clutter/i.test(mesh.name), soft: surf ? (v) => SOFT.has(Math.floor(surf[v * 2]! + 0.5) & 31) : undefined });
        return;
      }
      for (const c of o.children) visit(c);
    };
    for (const top of this.root.children) if (!AWAY.test(top.name)) visit(top);
    return out;
  }

  private *build(list: Src[], x: number, y: number, z: number, plants: PlantSource | undefined) {
    const M = this.spare;
    M.reset(x, y, z);
    for (const s of list) {
      const a = s.g.attributes.position!.array as Float32Array, idx = s.g.index ? (s.g.index.array as Uint32Array) : null;
      const n = Math.min(s.n, idx ? idx.length : a.length / 3);
      for (let t = 0; t < n; t += 9000) { M.add(a, idx, s.m, t, Math.min(n, t + 9000), s.ground, s.soft); yield; }
    }
    plants?.(M.x0 - 3, M.z0 - 3, M.x0 + SPAN + 3, M.z0 + SPAN + 3, (p) => { if (Math.abs(p.y - y) < 2.5) M.block(p.x, p.z, p.trunk ? Math.min(p.r, 1.2) : p.r + 0.1); });
    this.spare = this.map; this.map = M; this.version++; this.sources = list.length;
  }

  get busy() { return !!this.job; }
  reset() { this.cx = 1e9; this.job = null; }

  follow(x: number, y: number, z: number, now: boolean, plants: PlantSource | undefined) {
    const moved = Math.hypot(x - this.cx, z - this.cz);
    if (moved > 18 || now || (!this.job && this.wait-- <= 0)) {
      this.wait = 150;
      const list = this.list(x, y, z);
      let sig = 0;
      for (const s of list) sig = (sig * 31 + s.g.id * 7) % 1e9;
      if (moved > 18) this.again = 0;
      if (moved > 18 || (sig !== this.sig && this.again++ < 3)) { this.sig = sig; this.cx = x; this.cz = z; this.job = this.build(list, x, y, z, plants); }
    }
    if (!this.job) return;
    const t0 = performance.now(), budget = now || moved > 45 ? Infinity : 0.6;
    do { if (this.job.next().done) { this.job = null; break; } } while (performance.now() - t0 < budget);
    this.ms += performance.now() - t0;
  }
}
