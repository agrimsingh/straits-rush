/** Keeps a height field of the drawn ground, furniture, terraces and planting around the camera. */
import * as THREE from 'three';
import { H } from '../../../world/roads/ground/hero-surf';
import type { PlantSource } from '../../../world/crowds/sim/planting';
import { BUILT, FITTING, HeightField, SOIL, SOLID, SPAN } from './floor';

const SKIP = /water|glass|glow|shadow|decal|spray|beam|fx|marking|wear|overlay|shade|sign|detail|skyway/i;
const ROADS = new Set(['roads:solid', 'roads:solid:flat', 'roads:solid:near', 'roads:ground:flat', 'roads:ground:hero:flat', 'roads:ground:hero-chunks', 'roads:structures']);
const KIND = new Uint8Array(32);
for (const m of [H.lawn, H.bed, H.water, H.foam]) KIND[m] = SOIL;
for (const m of [H.steel, H.iron, H.led, H.rubber, H.paint]) KIND[m] = FITTING;
const surfKind = (surf: ArrayLike<number>) => (v: number) => KIND[Math.floor(surf[v * 2]! + 0.5) & 31]!;
const fitting = () => FITTING, built = () => BUILT;

/** `loose` sources reshuffle their contents as the camera moves, so they never call for a rebuild. */
interface Src { g: THREE.BufferGeometry; m: number[] | null; kind?: (v: number) => number; n: number; loose: boolean }

export class Scene {
  field = new HeightField();
  private spare = new HeightField();
  private job: Generator<void> | null = null;
  private sig = -1; private cx = 1e9; private cz = 1e9; private wait = 0; private again = 0;
  private box = new THREE.Box3();
  /** Counts finished fields. */
  version = 0;
  ms = 0;
  constructor(private root: THREE.Object3D) {}
  /** Replaces both fields. Call before `follow`. */
  use(make: () => HeightField) { this.field = make(); this.spare = make(); }

  private sources(x: number, y: number, z: number, terraces: boolean) {
    const out: Src[] = [], R = SPAN / 2 + 4;
    const feed = (o: THREE.Object3D, kind?: (v: number) => number, loose = false) => {
      const mesh = o as THREE.Mesh, g = mesh.geometry, a = g?.attributes?.position as THREE.BufferAttribute | undefined;
      if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || !a || a.itemSize !== 3 || !(a.array instanceof Float32Array) || a.array.length !== a.count * 3) return;
      if (mesh.userData.lmProxy || SKIP.test(mesh.name) || (mesh.material as THREE.Material)?.transparent) return;
      if (!g.boundingBox) g.computeBoundingBox();
      const M = mesh.matrixWorld, e = M.elements, I = e[0] === 1 && e[5] === 1 && e[10] === 1 && !e[12] && !e[13] && !e[14];
      const b = I ? g.boundingBox! : this.box.copy(g.boundingBox!).applyMatrix4(M);
      if (b.max.x < x - R || b.min.x > x + R || b.max.z < z - R || b.min.z > z + R || b.min.y > y + 4 || b.max.y < y - 4) return;
      const n = Math.min(g.drawRange.count, g.index ? g.index.count : a.count);
      if (!n) return;
      const surf = mesh.name === 'roads:ground:hero-chunks' ? g.attributes.surf?.array : null;
      out.push({ g, m: I ? null : e.slice(), n, loose, kind: surf ? surfKind(surf) : kind });
    };
    for (const top of this.root.children) {
      if (top.name === 'landmarks') for (const l of top.children) {
        const r = l.children.find((c) => /:lod0$/.test(c.name));
        if (r) for (const c of r.children) feed(c);
      } else if (top.name === 'roads') for (const cell of top.children) for (const c of cell.children) {
        if (ROADS.has(c.name)) feed(c);
        else if (c.name === 'roads:furniture') feed(c, fitting);
        else if (c.name.startsWith('roads:furniture:kit') && c.visible) feed(c, fitting, true);
      } else if (terraces && top.name === 'buildings-root') for (const site of top.children) {
        if (site.name === 'hero-buildings') { for (const s of site.children) if (/^hero:.*:0$/.test(s.name)) for (const c of s.children) if (c.name === 'hero') feed(c, built); }
        else if (/^buildings:-?\d+_-?\d+:0$/.test(site.name)) for (const c of site.children) if (c.name === 'buildings') feed(c, built);
      }
    }
    return out;
  }

  private *build(list: Src[], x: number, y: number, z: number, plants: PlantSource | undefined) {
    const F = this.spare;
    F.reset(x, y, z);
    for (const s of list) {
      const a = s.g.attributes.position!.array as Float32Array, idx = s.g.index ? (s.g.index.array as Uint32Array) : null;
      const n = Math.min(s.n, idx ? idx.length : a.length / 3);
      for (let t = 0; t < n; t += 6000) { F.add(a, idx, s.m, t, Math.min(n, t + 6000), s.kind); yield; }
    }
    plants?.(F.x0 - 3, F.z0 - 3, F.x0 + SPAN + 3, F.z0 + SPAN + 3, (p) => {
      if (Math.abs(p.y - y) < 2.5) F.plant(p.x, p.z, p.trunk ? Math.min(p.r, 1.5) : p.r * (p.tall ? 1.1 : 0.9) + 0.15);
    });
    yield;
    F.finish();
    this.spare = this.field; this.field = F; this.version++;
  }

  /** `y` is the mapped floor near the camera. `now` finishes the work in this call. */
  follow(x: number, y: number, z: number, now: boolean, terraces: boolean, plants: PlantSource | undefined) {
    const moved = Math.hypot(x - this.cx, z - this.cz);
    if (moved > 20 || now || (!this.job && this.wait-- <= 0)) {
      this.wait = 180;
      const list = this.sources(x, y, z, terraces);
      let sig = 0;
      // Draw ranges follow the camera; only geometry arriving or leaving calls for a rebuild.
      for (const s of list) if (!s.loose) sig = (sig * 31 + s.g.id * 7) % 1e9;
      // While the camera stands still, late geometry is taken in a few times at most.
      if (moved > 20) this.again = 0;
      if (moved > 20 || (sig !== this.sig && this.again++ < 3)) {
        this.sig = sig; this.cx = x; this.cz = z;
        this.job = this.build(list, x, y, z, plants);
      }
    }
    if (!this.job) return;
    // After a cut the ground is needed at once.
    const t0 = performance.now(), budget = now || moved > 45 || !this.version ? Infinity : 0.4;
    do { if (this.job.next().done) { this.job = null; break; } } while (performance.now() - t0 < budget);
    this.ms += performance.now() - t0;
  }
}
