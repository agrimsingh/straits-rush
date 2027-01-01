// Two merged clusters, each one draw, with three levels of detail built on demand.
import * as THREE from 'three';
import { concourse, skylineCondos } from './concourse';
import { Mesh, Styles } from './mesh';
import type { Vec2 } from './mesh';
import { plaza } from './plaza';
import { rhu, stadium } from './rhu';
import { farMaterial } from './shader';
import type { Tune } from './shader';

type Lod = 0 | 1 | 2;
export interface Cluster { name: string; at: Vec2; ids: string[]; build: (m: Mesh) => void; /** Distances where LOD1 and LOD2 take over. */ range: [number, number] }

export const CLUSTERS: Cluster[] = [
  { name: 'beach-road', at: [930, -1900], range: [300, 700],
    ids: ['w1077992828', 'w427139378', 'w1077992846', 'w190945737', 'w190945744', 'w47134210'],
    build: (m) => { concourse(m); skylineCondos(m); plaza(m); } },
  { name: 'tanjong-rhu', at: [1950, -1500], range: [300, 700],
    ids: ['w393593655', 'w393593619', 'w393593644', 'w393593658', 'w393593602', 'w393593624'],
    build: (m) => { rhu(m); stadium(m); } },
];

export function buildLod(c: Cluster, styles: Styles, lod: Lod, ground = 4) {
  const m = new Mesh(styles, lod); m.base = ground; c.build(m); return m;
}

export class FarsideScene {
  readonly root = new THREE.Group();
  readonly stats = { draws: 0, tris: 0, lods: {} as Record<string, number>, built: {} as Record<string, number> };
  private styles = new Styles();
  private tex: THREE.DataTexture;
  readonly material: THREE.ShaderMaterial;
  private live: { c: Cluster; mesh: THREE.Mesh; geo: (THREE.BufferGeometry | undefined)[]; lod: number }[] = [];

  constructor(private ground = 4, tune?: Tune, private force = -1, private minLod: Lod = 0) {
    this.root.name = 'lookdev-sky-farside-a';
    this.root.userData.perfLayer = 'lookdev'; this.root.userData.stats = this.stats; this.root.userData.bake = { exclude: true };
    const first = CLUSTERS.map((c) => buildLod(c, this.styles, 2, ground));
    this.tex = this.styles.texture();
    this.material = farMaterial(this.tex, tune);
    CLUSTERS.forEach((c, i) => {
      const g = first[i].geometry();
      this.stats.built[`${c.name}/2`] = first[i].tris;
      const mesh = new THREE.Mesh(g, this.material);
      mesh.name = `lookdev-sky-farside-a:${c.name}`; mesh.matrixAutoUpdate = false;
      mesh.castShadow = mesh.receiveShadow = false; mesh.userData.reflection = false;
      this.root.add(mesh);
      this.live.push({ c, mesh, geo: [undefined, undefined, g], lod: 2 });
    });
    this.stats.draws = this.live.length;
  }

  private geometry(l: (typeof this.live)[number], lod: Lod) {
    let g = l.geo[lod];
    if (!g) {
      const before = this.styles.data.length, m = buildLod(l.c, this.styles, lod, this.ground);
      if (this.styles.data.length !== before) { this.tex.dispose(); this.tex = this.styles.texture(); this.material.uniforms.uStyles.value = this.tex; }
      g = l.geo[lod] = m.geometry(); this.stats.built[`${l.c.name}/${lod}`] = m.tris;
    }
    return g;
  }

  update(eye: THREE.Vector3, far: number, scale = 1) {
    this.material.uniforms.uSkFar.value = far;
    let tris = 0;
    for (const l of this.live) {
      const d = Math.hypot(eye.x - l.c.at[0], eye.y - this.ground, eye.z - l.c.at[1]) / scale;
      const k = (i: number) => l.c.range[i] * (l.lod > i ? 0.92 : 1);
      const lod = (this.force >= 0 ? this.force : Math.max(this.minLod, d < k(0) ? 0 : d < k(1) ? 1 : 2)) as Lod;
      if (lod !== l.lod) { l.mesh.geometry = this.geometry(l, lod); l.lod = lod; }
      this.stats.lods[l.c.name] = lod; tris += l.mesh.geometry.index!.count / 3;
    }
    this.stats.tris = tris;
  }

  dispose() {
    this.root.removeFromParent();
    for (const l of this.live) for (const g of l.geo) g?.dispose();
    this.material.dispose(); this.tex.dispose();
  }
}
