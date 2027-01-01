// The baked tower in the scene: one mesh, one material, three LODs over a shared atlas.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared/shader';
import { noiseTexture, decodePixels } from '../../../buildings/hero/textures';
import { leanImage } from '../../../buildings/render/texpack';
import type { TexKind } from '../../../buildings/render/texpack-core';
import { FRAG_AO, FRAG_MAIN, FRAG_OUT, FRAG_PARS, FRAG_PHYS, VERT_MAIN, VERT_PARS } from './glsl';
import { inflate, pickLod, readLods, readPack } from './pack';
import type { MapName, PackHead } from './pack';

export interface Look { f0: [number, number, number]; neighbours: number; albedo: number; emit: number; body: number; relief: number; tilt: number; sky: number; fill: number; roll: number; sat: number }
export const LOOK: Look = { f0: [0.24, 0.52, 0.5], neighbours: 0.3, albedo: 1.2, emit: 1.25, body: 0.55, relief: 1, tilt: 0.02, sky: 0.8, fill: 0.04, roll: 0.35, sat: 0.95 };

const KINDS: Record<MapName, TexKind> = { albedo: 'color', normal: 'normal', data: 'data', emit: 'color' };

async function loadMap(buf: ArrayBuffer, kind: TexKind, max: number, r: THREE.WebGLRenderer | null) {
  if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    try { return await leanImage(buf.slice(0), 'image/webp', kind, max, r); } catch (e) { console.warn('[ntuc-b] map left unpacked', e); }
  }
  const im = await decodePixels(buf, 'image/webp');
  const tex = new THREE.DataTexture(new Uint8Array(im.data.buffer), im.w, im.h);
  tex.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return { tex: tex as THREE.Texture, bytes: im.w * im.h * 5.3 };
}

export interface TowerHost {
  renderer: THREE.WebGLRenderer | null; level: number; shadows: boolean;
  env: THREE.IUniform<THREE.Vector4>; sun: THREE.IUniform<THREE.Vector3>;
  extend?: (m: THREE.MeshStandardMaterial) => void;
}

export class Tower {
  readonly root = new THREE.Group();
  readonly mesh: THREE.Mesh;
  lod = -1; force = -1;
  private u = { nbF0: { value: new THREE.Vector4() }, nbGain: { value: new THREE.Vector4() }, nbMisc: { value: new THREE.Vector4() }, nbNight: { value: new THREE.Vector4() } };
  private noise = noiseTexture(128);

  constructor(readonly head: PackHead, private geos: THREE.BufferGeometry[], private maps: Record<MapName, THREE.Texture>, readonly bytes: number, private host: TowerHost) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    m.name = 'ntuc-b'; m.userData.pbr = 'own'; m.shadowSide = THREE.FrontSide;
    extendMaterial(m, {
      id: 'sky-ntuc-b-1', order: -10,
      uniforms: { ...this.u, bEnv: host.env, bSun: host.sun, nbAlb: { value: maps.albedo }, nbNrm: { value: maps.normal }, nbDat: { value: maps.data }, nbEmit: { value: maps.emit }, nbNoise: { value: this.noise } },
      apply: (s) => {
        s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
        const f = inject(s.fragmentShader, 'clipping_planes_pars_fragment', FRAG_PARS, 'before');
        s.fragmentShader = inject(inject(inject(inject(f, 'emissivemap_fragment', FRAG_MAIN), 'lights_physical_fragment', FRAG_PHYS), 'aomap_fragment', FRAG_AO), 'opaque_fragment', FRAG_OUT, 'before');
      },
    });
    host.extend?.(m);
    this.setLook({});
    this.mesh = new THREE.Mesh(geos[1], m);
    this.mesh.name = 'ntuc-b'; this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false;
    this.root.name = 'lookdev:ntuc-b'; this.root.userData.surface = true; this.root.userData.perfLayer = 'buildings';
    this.root.position.fromArray(head.origin); this.root.updateMatrix(); this.root.matrixAutoUpdate = false;
    this.root.add(this.mesh);
  }

  setLook(l: Partial<Look>) {
    const L = { ...LOOK, ...l };
    this.u.nbF0.value.set(L.f0[0], L.f0[1], L.f0[2], L.neighbours);
    this.u.nbGain.value.set(L.albedo, L.emit * this.head.emax, L.body, L.relief);
    this.u.nbNight.value.set(L.fill, L.roll, L.sat, 0);
    this.u.nbMisc.value.set(this.head.origin[1], L.tilt, L.sky, this.u.nbMisc.value.w);
  }

  get tris() { return this.head.lods.map((l) => l.ni / 3); }

  update(eye: THREE.Vector3, scale: number, hour: number, night: number) {
    const [x, , z] = this.head.origin, d = Math.hypot(eye.x - x, eye.z - z);
    const l = this.force >= 0 ? this.force : pickLod(d, this.lod, scale, this.host.level < 1);
    if (l !== this.lod) { this.lod = l; this.mesh.geometry = this.geos[l]; this.mesh.castShadow = this.host.shadows && l === 0; }
    // same clock as the per-tower night look of the neighbours
    const h = ((hour % 24) + 24) % 24;
    this.u.nbMisc.value.w = (h < 6 ? 1 : THREE.MathUtils.smoothstep(h, 19 + 50 / 60, 19.98)) * THREE.MathUtils.smoothstep(night, 0.5, 0.9);
  }

  dispose() {
    this.root.removeFromParent();
    this.geos.forEach((g) => g.dispose()); Object.values(this.maps).forEach((t) => t.dispose());
    this.noise.dispose(); (this.mesh.material as THREE.Material).dispose();
  }
}

export async function loadTower(buf: ArrayBuffer, host: TowerHost): Promise<Tower> {
  const { head, blob } = readPack(buf);
  const max = host.level < 1 ? 1024 : 2048, aniso = Math.min(8, host.renderer?.capabilities.getMaxAnisotropy() ?? 4);
  let bytes = 0; const maps = {} as Record<MapName, THREE.Texture>;
  const [geo] = await Promise.all([inflate(blob('geo')), ...Object.entries(KINDS).map(async ([k, kind]) => {
    const r = await loadMap(blob(k as MapName), kind, max, host.renderer);
    r.tex.anisotropy = aniso; maps[k as MapName] = r.tex; bytes += r.bytes;
  })]);
  const geos = readLods(head, geo).map((d) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(d.nrm, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2, true));
    g.setAttribute('nbAux', new THREE.BufferAttribute(d.aux, 4, true));
    g.setIndex(new THREE.BufferAttribute(d.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    bytes += d.pos.byteLength + d.nrm.byteLength + d.uv.byteLength + d.aux.byteLength + d.idx.byteLength;
    return g;
  });
  return new Tower(head, geos, maps, bytes, host);
}
