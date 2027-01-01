import * as THREE from 'three';
import { prewarm } from '../../../../perf/precompile';
import { LANDMARK_ID } from './frame';
import * as L from './layout';

/**
 * The landmark keeps tree columns, link bridges, an inner drum, paving and full-width slabs inside its shell.
 * While this interior is loaded, the shell draws with copies of its materials that discard whatever lies in
 * the volumes built here. Clipping in the shader cuts slabs exactly and still works after the landmark has
 * freed its CPU vertex data. The original materials come back on release.
 */
type V = [number, number, number, number, number, number];
const vol = (b: L.Box2, y0: number, y1: number, m = 0.1): V => [b.x0 - m, y0, b.z0 - m, b.x1 + m, y1, b.z1 + m];
const { F0, F1, F2, LIB } = L;
const door = (x0: number, x1: number, y: number, d: { z: number; half: number; h: number }): V => [x0, y - 0.2, d.z - d.half - 0.05, x1, y + d.h + 0.05, d.z + d.half + 0.05];

/** Always open: the atrium between the shell's walls and the passages that lead out of it. */
const OPEN: V[] = [
  [-24.25, -0.5, L.ZB + 0.75, -8.25, L.ROOF + 0.15, L.ZF - 0.75], [-29.15, -0.5, -21.35, -24, L.ROOF + 0.15, 8.55],
  door(-29.6, -29, F1, L.D_CORR), door(-8.4, L.U3.x0 + 0.2, F1, L.D_U3), door(-8.4, L.U3.x0 + 0.2, F2, L.D_U4),
];
/** Open only while the camera is indoors, so the shell looks untouched from outside. */
const ROOMS: V[] = [
  vol(L.box(LIB.x - LIB.r, LIB.x + LIB.r, LIB.z - LIB.r, LIB.z + LIB.r), F1 - 0.3, F1 + LIB.spring + LIB.dome + 1, 0.3),
  vol(L.LSTH, F1 - 0.3, F1 + 7.4), vol({ ...L.CORR, x0: L.CORR.x0 - 1 }, F1 - 0.3, F1 + 6), vol(L.LINK, F1 - 0.3, F1 + 8), vol(L.LOBBY, F1 - 5, F1 + L.LOBBY_H + 0.4),
  vol(L.CT_OUT, F0 - 0.3, L.CT_ROOF + 0.2), vol(L.U3, F1 - 0.3, F2 + L.U_H + 0.2), vol(L.G1, F0 - 0.3, F0 + L.G1_H + 0.2), vol(L.G2, F0 - 0.3, F0 + L.G2_H + 0.2),
];
const v3 = (a: number[]) => `vec3(${a.slice(0, 3).map((v) => v.toFixed(2)).join(',')})`;
const test = (v: V) => `if (ngIn(q, ${v3(v)}, ${v3(v.slice(3))})) discard;`;
const PARS = `uniform mat4 uNgLocal; uniform float uNgRooms;
bool ngIn(vec3 q, vec3 a, vec3 b) { return all(greaterThan(q, a)) && all(lessThan(q, b)); }`;
const CUT = `{ vec3 q = (uNgLocal * vec4(vLmWorld, 1.0)).xyz;
if (ngIn(q, vec3(-80.0, -1.0, -31.0), vec3(40.0, 25.0, 28.0))) {
${OPEN.map(test).join('\n')}
if (uNgRooms > 0.5) {
${ROOMS.map(test).join('\n')}
} } }`;

export class Clearing {
  private lm: THREE.Object3D | undefined;
  private copies = new Map<THREE.Material, THREE.Material>();
  private swapped = new Map<THREE.Mesh, THREE.Material>();
  private pending = new Set<THREE.Mesh>();
  private gone = false;
  private u = { uNgLocal: { value: new THREE.Matrix4() }, uNgRooms: { value: 0 } };
  constructor(toLocal: THREE.Matrix4) { this.u.uNgLocal.value = toLocal; }

  set indoors(on: boolean) { this.u.uNgRooms.value = on ? 1 : 0; }

  private copy(m: THREE.Material) {
    let c = this.copies.get(m);
    if (c) return c;
    c = m.clone();
    c.defines = { ...(m as THREE.MeshStandardMaterial).defines };
    c.userData = { ...m.userData, owned: true, shared: false, srAdopted: true, pbr: 'own' };
    c.onBeforeCompile = (sh, r) => {
      m.onBeforeCompile.call(m, sh, r);
      if (!sh.fragmentShader.includes('varying vec3 vLmWorld;')) return;
      Object.assign(sh.uniforms, this.u);
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${PARS}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${CUT}`);
    };
    c.customProgramCacheKey = () => m.customProgramCacheKey() + '|gallery-cut';
    this.copies.set(m, c);
    return c;
  }

  /** Adopt any newly built shell meshes. Resolves once their shaders are ready. */
  async sync(scene: THREE.Object3D) {
    if (this.gone) return;
    if (!this.lm?.parent) this.lm = scene.getObjectByName('landmark:' + LANDMARK_ID);
    for (const [mesh, m] of this.swapped) if (!mesh.parent?.parent) { this.swapped.delete(mesh); this.drop(m); }
    if (!this.lm) return;
    const warm = new THREE.Group(), todo: [THREE.Mesh, THREE.Material, THREE.Material][] = [];
    for (const root of this.lm.children) {
      if (!/:lod[01]$/.test(root.name)) continue;
      for (const o of root.children) {
        const mesh = o as THREE.Mesh, m = mesh.material as THREE.Material;
        if (!mesh.isMesh || !o.name.startsWith('lm-') || o.userData.lmProxy || (o as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m) || !mesh.geometry.attributes.lmInfo) continue;
        const was = this.swapped.get(mesh);
        if (this.pending.has(mesh) || (was && this.copies.get(was) === m)) continue;
        const c = this.copy(m), s = new THREE.Mesh(mesh.geometry, c);
        s.receiveShadow = mesh.receiveShadow; s.castShadow = mesh.castShadow;
        warm.add(s); todo.push([mesh, m, c]); this.pending.add(mesh);
      }
    }
    if (!todo.length) return;
    await prewarm(warm, { timeoutMs: 3000, shadows: false }).catch(() => undefined);
    for (const [mesh, m, c] of todo) {
      this.pending.delete(mesh);
      if (this.gone || mesh.material !== m) continue;
      mesh.material = c; this.swapped.set(mesh, m);
    }
  }

  private drop(m: THREE.Material) {
    for (const o of this.swapped.values()) if (o === m) return;
    this.copies.get(m)?.dispose(); this.copies.delete(m);
    if (m.userData.owned) m.dispose();
  }

  restore() {
    this.gone = true;
    for (const [mesh, m] of this.swapped) if (mesh.material === this.copies.get(m)) mesh.material = m;
    this.swapped.clear();
    for (const c of this.copies.values()) c.dispose();
    this.copies.clear();
  }
}
