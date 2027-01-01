import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared/shader';
import type { Mesh3 } from './mesh';
import { CENTRE, buildCluster } from './model';
import { FRAG_AO, FRAG_MAIN, FRAG_PARS, FRAG_PHYS, VERT_MAIN, VERT_PARS } from './shader';

type V4 = [number, number, number, number];
export interface Look { day: V4; night: V4; misc: V4 }
/** day: glass, wall, contrast, haze kept. night: windows, accents, body, strength of the photo fit. misc: saturation, night haze kept, distant rhythm kept, peak limit. */
export const LOOKS: Record<string, Look> = {
  '1': { day: [1, 1, 1.1, 0.85], night: [0.7, 1, 1, 1], misc: [0.95, 0.8, 0.9, 2.2] },
};
/** Distances from the cluster centre at which LOD1 and LOD2 take over. */
export const RANGES = [450, 800];

export function geometry(m: Mesh3) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.nrm, 3));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(m.f, 4));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(m.s, 4));
  g.setAttribute('aC', new THREE.Float32BufferAttribute(m.c, 4));
  g.setIndex(m.idx);
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

let rev = 0;
export class Cluster {
  readonly mesh: THREE.Mesh;
  readonly u = { kDay: { value: new THREE.Vector4() }, kNight: { value: new THREE.Vector4() }, kMisc: { value: new THREE.Vector4() } };
  readonly stats = { lod: -1, tris: [0, 0, 0], draws: 1 };
  fixed = -1;
  private geos: (THREE.BufferGeometry | undefined)[] = [];
  private mat: THREE.MeshStandardMaterial;

  constructor(private only: (id: string) => boolean, look: Look, tag = '') {
    this.setLook(look);
    this.mat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
    this.mat.name = 'sky-beachrd-c'; this.mat.userData.pbr = 'own';
    this.mat.defines = { ...this.mat.defines, SR_SIMPLE_WET: '' };
    extendMaterial(this.mat, {
      id: 'sky-beachrd-c' + (tag ? `-${++rev}` : ''), order: -10, uniforms: this.u,
      apply: (s) => {
        s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
        let f = inject(s.fragmentShader, 'clipping_planes_pars_fragment', FRAG_PARS, 'before');
        f = inject(f, 'emissivemap_fragment', FRAG_MAIN);
        f = inject(f, 'lights_physical_fragment', FRAG_PHYS);
        f = inject(f, 'aomap_fragment', FRAG_AO);
        // Thin the haze over these towers only.
        f = inject(f, 'fog_fragment', 'vec3 kPre = gl_FragColor.rgb;', 'before');
        f = inject(f, 'fog_fragment', 'gl_FragColor.rgb = mix(kPre, gl_FragColor.rgb, mix(kDay.w, kMisc.y, kNightK));');
        s.fragmentShader = f;
      },
    });
    this.mesh = new THREE.Mesh(this.geo(2), this.mat);
    this.mesh.name = 'sky-beachrd-c'; this.mesh.matrixAutoUpdate = false;
    this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.userData.perfLayer = 'lookdev'; this.mesh.userData.stats = this.stats; this.mesh.userData.cluster = this;
    this.set(2);
  }
  setLook(l: Look) { this.u.kDay.value.fromArray(l.day); this.u.kNight.value.fromArray(l.night); this.u.kMisc.value.fromArray(l.misc); }
  private geo(i: number) {
    let g = this.geos[i];
    if (!g) { const m = buildCluster(i, this.only); this.stats.tris[i] = m.tris; g = this.geos[i] = geometry(m); }
    return g;
  }
  private set(i: number) { this.mesh.geometry = this.geo(i); this.stats.lod = i; this.mesh.castShadow = i === 0; }
  update(x: number, z: number, scale = 1, low = false) {
    const d = Math.hypot(x - CENTRE[0], z - CENTRE[1]) / scale;
    const cur = this.stats.lod, h = 30;
    let i = d < RANGES[0] + (cur === 0 ? h : 0) ? 0 : d < RANGES[1] + (cur <= 1 ? h : 0) ? 1 : 2;
    if (low) i = Math.max(i, 1);
    if (this.fixed >= 0) i = this.fixed;
    if (i !== cur) this.set(i);
  }
  dispose() { this.mesh.removeFromParent(); for (const g of this.geos) g?.dispose(); this.mat.dispose(); }
}
