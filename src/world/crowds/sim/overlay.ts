/** Debug-only context drawn from the walkability raster while real ground art is absent. */
import * as THREE from 'three';
import type { City, CityTile } from './city';
import { GREEN, mask, N } from './raster';

const COL: [number, number, number][] = [
  [150, 143, 132], // open
  [82, 108, 62],   // green
  [178, 170, 158], // paved
  [120, 116, 110], // cover
  [52, 88, 104],   // water
  [95, 95, 98],    // building
  [58, 58, 60],    // road
  [150, 143, 132], // deck
  [135, 130, 122], // void
];

export class Overlay {
  readonly root = new THREE.Group();
  private parts = new Map<number, THREE.Group>();
  private solid = new THREE.MeshStandardMaterial({ color: 0x8d9299, roughness: 0.8 });
  private deck = new THREE.MeshStandardMaterial({ color: 0x9a9894, roughness: 0.9, side: THREE.DoubleSide });
  private cross = new THREE.MeshStandardMaterial({ color: 0x8e8e8a, roughness: 0.9, side: THREE.DoubleSide });
  constructor(readonly city: City, readonly blocks = true) {
    this.root.userData.perfLayer = 'crowds-debug';
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.2, 8.6, 16), new THREE.MeshStandardMaterial({ color: 0xe4e0d6 }));
    m.position.set(167.3, city.ground(167.3, -418.3) + 4.3, -418.3); m.castShadow = true;
    this.root.add(m);
  }
  add(t: CityTile) {
    if (this.parts.has(t.key)) return;
    const g = new THREE.Group(), px = new Uint8Array(N * N * 4), c = t.r.c.slice();
    // Paint the corridors people use through parkland.
    const grass = mask(GREEN);
    for (const e of t.edges) if (!e.deck && !e.cross) for (let i = 0; i < e.n - 1; i++) {
      const w = (e.wl[i] - e.wr[i]) / 2, ox = e.tz[i] * w, oz = -e.tx[i] * w;
      t.r.stroke([[e.x[i] + ox, e.z[i] + oz], [e.x[i + 1] + ox, e.z[i + 1] + oz]], (e.wl[i] + e.wr[i]) / 2 + 0.5, 2, c, grass);
    }
    for (let i = 0; i < N * N; i++) {
      const x = i % N, z = (i / N) | 0, v = c[i];
      let col = COL[v];
      if (v === 4 && t.r.deck[i]) col = COL[7];
      const joint = (v === 0 || v === 2) && ((x & 3) === 0 || (z & 3) === 0) ? 0.93 : 1;
      const n = joint * (0.97 + (((x * 31 + z * 17) ^ (x >> 2)) & 7) * 0.008);
      px[i * 4] = col[0] * n; px[i * 4 + 1] = col[1] * n; px[i * 4 + 2] = col[2] * n; px[i * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(px, N, N); tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 8; tex.needsUpdate = true;
    const geo = new THREE.PlaneGeometry(256, 256, 16, 16).rotateX(-Math.PI / 2).translate(128, 0, 128);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) { uv.setXY(i, pos.getX(i) / 256, pos.getZ(i) / 256); pos.setY(i, this.city.ground(t.r.x0 + pos.getX(i), t.r.z0 + pos.getZ(i)) + 0.02); }
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }));
    mesh.position.set(t.r.x0, 0, t.r.z0); mesh.receiveShadow = true; g.add(mesh);

    // Low massing for buildings, sampled on a 4 m grid.
    const cells: number[] = [];
    if (this.blocks) for (let z = 0; z < 256; z += 4) for (let x = 0; x < 256; x += 4) if (c[t.r.idx(t.r.x0 + x + 2, t.r.z0 + z + 2)] === 5) cells.push(x + 2, z + 2);
    if (cells.length && this.blocks) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(4, 8, 4).translate(0, 4, 0), this.solid, cells.length / 2), m = new THREE.Matrix4();
      for (let i = 0; i < cells.length; i += 2) im.setMatrixAt(i / 2, m.makeTranslation(t.r.x0 + cells[i], this.city.ground(t.r.x0 + cells[i], t.r.z0 + cells[i + 1]), t.r.z0 + cells[i + 1]));
      g.add(im);
    }
    const seats: number[] = [];
    for (const h of t.haunts) for (const s of h.slots) for (const m of s.party) if (m.seat) seats.push(m.x, s.y, m.z, m.h, m.seat);
    if (seats.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 1, 0.45).translate(0, 0.5, 0.1), this.deck, seats.length / 5), m = new THREE.Matrix4(), sc = new THREE.Vector3();
      for (let i = 0; i < seats.length; i += 5) im.setMatrixAt(i / 5, m.makeRotationY(seats[i + 3]).scale(sc.set(1, seats[i + 4], 1)).setPosition(seats[i], seats[i + 1], seats[i + 2]));
      im.receiveShadow = true; g.add(im);
    }
    for (const cross of [false, true]) {
      const P: number[] = [];
      for (const e of t.edges) {
        if (cross ? !e.cross : !e.deck) continue;
        for (let i = 0; i < e.n - 1; i++) {
          if (cross && (e.s[i + 1] < e.cross!.s0 || e.s[i] > e.cross!.s1)) continue;
          const w = (cross ? 1.6 : e.wl[i] + 0.5), lx = e.tz[i] * w, lz = -e.tx[i] * w, y0 = e.y[i] + 0.04, y1 = e.y[i + 1] + 0.04;
          const A = [e.x[i] + lx, y0, e.z[i] + lz], B = [e.x[i] - lx, y0, e.z[i] - lz], C = [e.x[i + 1] + lx, y1, e.z[i + 1] + lz], D = [e.x[i + 1] - lx, y1, e.z[i + 1] - lz];
          P.push(...A, ...B, ...C, ...B, ...D, ...C);
        }
      }
      if (!P.length) continue;
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.computeVertexNormals();
      const mm = new THREE.Mesh(q, cross ? this.cross : this.deck); mm.receiveShadow = true; g.add(mm);
    }
    this.parts.set(t.key, g); this.root.add(g);
  }
  drop(t: CityTile) {
    const g = this.parts.get(t.key); if (!g) return;
    g.traverse((o: any) => { o.geometry?.dispose(); if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); } });
    g.removeFromParent(); this.parts.delete(t.key);
  }
}
