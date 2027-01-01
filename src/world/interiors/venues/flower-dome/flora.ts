import * as THREE from 'three';
import type { Geo } from './geo';
import type { Species } from './plants';
import type { Inst } from './scene';
import { hash2, mix } from './util';

interface Bucket { mesh: THREE.Mesh; buf: THREE.InstancedInterleavedBuffer; n: number; tris: number }
interface Group { sp: Species; data: Float32Array; lod: Float32Array; count: number; b: Bucket[]; cast?: THREE.Mesh }

function instanced(src: THREE.BufferGeometry, buf: THREE.InstancedInterleavedBuffer) {
  const g = new THREE.InstancedBufferGeometry();
  for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
  g.setIndex(src.index);
  ['iA', 'iB', 'iC'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  g.instanceCount = 0;
  return g;
}

/** Selection shared with the merged far mesh. `lod` = [d1, reach, h, r]; reach < 0 never culls. */
export const LOD_GLSL = /* glsl */ `
uniform vec4 uEye; uniform vec2 uLod;
float fdLod(vec4 a, vec4 l, float seed) {
  float j = 0.8 + 0.4 * seed, dist = max(0.0, length((a.xyz + vec3(0.0, l.z * 0.5, 0.0) - uEye.xyz) * vec3(1.0, 0.7, 1.0)) - l.w * 0.5);
  float reach = l.y * uLod.y * j * clamp((uLod.y - seed * 0.7) * 3.4, 0.0, 1.0), grow = l.y < 0.0 ? 1.0 : clamp((reach - dist) / max(reach * 0.25, 0.01), 0.0, 1.0);
  return dist < l.x * uLod.x * j ? 0.0 : grow;
}`;

/**
 * Near plants are instanced per species; the cheapest level of every plant is merged into two draws.
 * `away` (0 inside .. 1 far outside) shortens the ranges continuously, staggered per plant.
 */
export class Flora {
  readonly root = new THREE.Group();
  readonly casters = new THREE.Scene();
  readonly table: THREE.DataTexture;
  private groups: Group[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private far: { mesh: THREE.Mesh; tris: number }[] = [];
  /** Index count of the fill set up to each seed step. */ private steps: number[] = [];
  private fr = new THREE.Frustum(); private m = new THREE.Matrix4(); private sph = new THREE.Sphere();
  private last = new THREE.Vector3(1e9, 0, 0); private lastQ = new THREE.Quaternion(); private lastAway = -1;
  tris = 0; draws = 0;

  constructor(species: Species[], inst: Inst[], mat: THREE.Material, farMat: THREE.Material, depth: THREE.Material, private u: { uEye: { value: THREE.Vector4 }; uLod: { value: THREE.Vector2 }; tInst: { value: THREE.Texture | null } }, private scale: number, private minLod: number) {
    const by = new Map<string, Inst[]>();
    for (const i of inst) { let a = by.get(i.sp); if (!a) by.set(i.sp, (a = [])); a.push(i); }
    const rows = Math.ceil((inst.length * 4) / 1024), T = new Float32Array(rows * 4096);
    const sets: [Geo, number, number][][] = [[], []];
    let id = 0, coreTris = 0;
    // Trees first, so the persistent set spends its budget on silhouettes.
    const order = species.filter((s) => by.has(s.id)).sort((a, b) => Number(!!b.cast) - Number(!!a.cast) || b.h - a.h);
    for (const sp of order) {
      const list = by.get(sp.id)!, data = new Float32Array(list.length * 12), lod = new Float32Array(list.length * 4);
      const share = sp.cast ? 1 : sp.h > 1.2 ? 0.5 : sp.d[2] >= 100 ? 0.3 : 0.12;
      list.forEach((i, k) => {
        const seed = hash2(k, list.length), core = sp.cast || (hash2(k + 977, sp.id.length * 31 + list.length) < share && coreTris < 34000);
        if (core) coreTris += sp.lods[2].tris;
        data.set([i.x, i.y, i.z, i.s, i.rot, i.w, i.tone ?? 1, i.lit ?? 0, i.tint[0], i.tint[1], i.tint[2], seed], k * 12);
        lod.set([sp.d[1] * scale, core ? -1 : sp.d[2] * scale, sp.h * i.s, sp.r * i.s], k * 4);
        T.set(data.subarray(k * 12, k * 12 + 12), id * 16); T.set(lod.subarray(k * 4, k * 4 + 4), id * 16 + 12);
        sets[core ? 0 : 1].push([sp.lods[2], id++, seed]);
      });
      const grp: Group = { sp, data, lod, count: list.length, b: [] };
      for (let n = 0; n < 2; n++) {
        const src = sp.lods[n].build(); this.geos.push(src);
        const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(list.length * 12), 12); buf.setUsage(THREE.DynamicDrawUsage);
        const mesh = new THREE.Mesh(instanced(src, buf), mat);
        mesh.name = `fd-${sp.id}-${n}`; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
        this.root.add(mesh); grp.b.push({ mesh, buf, n: 0, tris: sp.lods[n].tris });
        if ((sp.cast || (sp.h > 1.1 && list.length < 700)) && n === 1) {
          const cg = instanced(src, new THREE.InstancedInterleavedBuffer(data, 12)); cg.instanceCount = list.length;
          grp.cast = new THREE.Mesh(cg, depth); grp.cast.frustumCulled = false; this.casters.add(grp.cast);
        }
      }
      this.groups.push(grp);
    }
    this.table = new THREE.DataTexture(T, 1024, rows, THREE.RGBAFormat, THREE.FloatType); this.table.needsUpdate = true;
    u.tInst.value = this.table;
    // Fill is ordered by seed, so only the share that has started to appear is drawn.
    sets[1].sort((a, b) => a[2] - b[2]);
    for (let k = 0, i = 0, n = 0; k <= 16; k++) { while (i < sets[1].length && sets[1][i][2] <= k / 16) n += sets[1][i++][0].ix.n; this.steps.push(n); }
    for (const s of sets) {
      if (!s.length) continue;
      const g = merge(s); this.geos.push(g);
      const mesh = new THREE.Mesh(g, farMat); mesh.name = 'fd-far-plants'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
      this.root.add(mesh); this.far.push({ mesh, tris: g.index!.count / 3 });
    }
  }

  update(cam: THREE.Camera, origin: THREE.Vector3, away: number) {
    if (Math.abs(away - this.lastAway) < 0.002 && cam.position.distanceToSquared(this.last) < 0.04 && Math.abs(cam.quaternion.dot(this.lastQ)) > 0.9995) return;
    this.last.copy(cam.position); this.lastQ.copy(cam.quaternion); this.lastAway = away;
    cam.updateMatrixWorld();
    this.fr.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const cx = cam.position.x - origin.x, cy = cam.position.y - origin.y, cz = cam.position.z - origin.z;
    const lk = mix(1, 0, Math.min(1, away * 1.6)), rk = 1 - away;
    this.u.uEye.value.set(cx, cy, cz, away); this.u.uLod.value.set(lk, rk);
    this.tris = this.draws = 0;
    this.far.forEach((f, i) => {
      f.mesh.visible = i === 0 || rk > 0;
      if (!f.mesh.visible) return;
      let n = f.tris;
      if (i) { const c = this.steps[Math.min(16, Math.ceil((rk / 0.7) * 16))]; f.mesh.geometry.setDrawRange(0, c); n = c / 3; }
      this.tris += n; this.draws++;
    });
    for (const g of this.groups) {
      const { sp, data, lod: L } = g;
      for (const b of g.b) b.n = 0;
      if (lk > 0) for (let k = 0, q4 = 0; k < g.count * 12; k += 12, q4 += 4) {
        const x = data[k], y = data[k + 1], z = data[k + 2], h = L[q4 + 2], j = 0.8 + 0.4 * data[k + 11];
        const dist = Math.max(0, Math.hypot(x - cx, (y + h * 0.5 - cy) * 0.7, z - cz) - L[q4 + 3] * 0.5);
        if (dist >= L[q4] * lk * j) continue;
        const reach = L[q4 + 1] * rk * j * Math.min(1, Math.max(0, (rk - data[k + 11] * 0.7) * 3.4)), grow = L[q4 + 1] < 0 ? 1 : Math.min(1, (reach - dist) / Math.max(reach * 0.25, 0.01));
        if (grow <= 0) continue;
        this.sph.center.set(x + origin.x, y + h * 0.5 + origin.y, z + origin.z); this.sph.radius = Math.max(L[q4 + 3] * data[k + 5], h * 0.5, 1.5) + 1.5 + dist * 0.08;
        if (!this.fr.intersectsSphere(this.sph)) continue;
        const b = g.b[dist < sp.d[0] * this.scale * lk * j ? this.minLod : 1], o = b.buf.array as Float32Array, q = b.n++ * 12;
        for (let i = 0; i < 12; i++) o[q + i] = data[k + i];
        o[q + 3] *= grow;
      }
      for (const b of g.b) {
        b.mesh.visible = b.n > 0;
        (b.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = b.n;
        if (b.n) { b.buf.clearUpdateRanges(); b.buf.addUpdateRange(0, b.n * 12); b.buf.needsUpdate = true; this.tris += b.n * b.tris; this.draws++; }
      }
    }
  }

  dispose() {
    for (const g of this.groups) { for (const b of g.b) b.mesh.geometry.dispose(); g.cast?.geometry.dispose(); }
    for (const g of this.geos) g.dispose();
    this.table.dispose(); this.root.clear();
  }
}

function merge(list: [Geo, number, number][]) {
  let nv = 0, ni = 0;
  for (const [g] of list) { nv += g.count; ni += g.ix.n; }
  const P = new Float32Array(nv * 3), N = new Int8Array(nv * 3), U = new Float32Array(nv * 2), C = new Uint8Array(nv * 4), E = new Uint8Array(nv * 4), I = new Float32Array(nv), X = new Uint32Array(ni);
  let v = 0, x = 0;
  for (const [g, id] of list) {
    const n = g.count;
    P.set(g.p.a.subarray(0, n * 3), v * 3); C.set(g.c.a.subarray(0, n * 4), v * 4); E.set(g.e.a.subarray(0, n * 4), v * 4);
    for (let i = 0; i < n * 3; i++) N[v * 3 + i] = Math.round(g.nr.a[i] * 127);
    U.set(g.uv.a.subarray(0, n * 2), v * 2);
    I.fill(id, v, v + n);
    for (let i = 0; i < g.ix.n; i++) X[x + i] = g.ix.a[i] + v;
    v += n; x += g.ix.n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3, true));
  out.setAttribute('uv', new THREE.BufferAttribute(U, 2)); out.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true));
  out.setAttribute('aExt', new THREE.BufferAttribute(E, 4, false)); out.setAttribute('aId', new THREE.BufferAttribute(I, 1));
  out.setIndex(new THREE.BufferAttribute(X, 1));
  return out;
}
