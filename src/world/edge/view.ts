// Draws a layout: every prop and detail level shares one batched draw, refilled as the camera moves.
import * as THREE from 'three';
import { shadowReceiveOn } from '../../render/lighting/sun/receive';
import type { LocalLightDesc } from '../../render/lighting/shared';
import { lin } from '../trackside/geo';
import { getNoise } from '../trackside/textures';
import { drawAtlas } from './atlas';
import type { Shot } from './cameras';
import type { Item, Layout } from './layout';
import { glareMaterial, layerMaterial, surfaceMaterial, type EdgeUniforms } from './material';
import { Model } from './mesh';
import { MODELS } from './models';
import { EDGE_VIS } from './tuning';

export interface ViewOptions {
  /** Quality level 0..3. */
  level?: number;
  shadows?: boolean;
  anisotropy?: number;
  extend?: (m: THREE.Material) => THREE.Material;
  addLights?: (l: LocalLightDesc[]) => () => void;
  env?: () => { night: number; exposure: number };
}

interface Lod { id: number; tris: number }
interface Kit { geos: THREE.BufferGeometry[]; lods: Map<string, { g: number; tris: number }[]>; verts: number; idx: number }
let kit: Kit | null = null;

/** Model geometry at three levels, built once. */
export function modelKit(): Kit {
  if (kit) return kit;
  kit = { geos: [], lods: new Map(), verts: 0, idx: 0 };
  for (const [name, def] of Object.entries(MODELS)) {
    const list: { g: number; tris: number }[] = [];
    for (let l = 0; l < 3; l++) {
      if (l === 2 && def.small) break;
      const m = new Model(l); def.build(m);
      const g = m.build();
      kit.verts += g.attributes.position.count; kit.idx += g.index!.count;
      list.push({ g: kit.geos.push(g) - 1, tris: m.g.triangles });
    }
    kit.lods.set(name, list);
  }
  return kit;
}

export function matrixOf(i: Item, m: THREE.Matrix4) {
  // x axis (fz, 0, -fx) sheared to follow the slope, so posts stay upright.
  const k = i.sx;
  return m.set(i.fz * k, 0, i.fx, i.x, i.slope * k, 1, 0, i.y, -i.fx * k, 0, i.fz, i.z, 0, 0, 0, 1);
}

interface Placed { i: Item; lods: Lod[]; far: number; m: Float32Array; c: THREE.Vector4; shadow: boolean; r: number; cur: number }
interface Bucket { x: number; z: number; list: Placed[] }

export interface EdgeStats { instances: number; drawn: number; triangles: number; draws: number; byLod: number[]; lights: number }

export class EdgeView {
  readonly group = new THREE.Group();
  /** Review cameras for this layout. */
  shots: Shot[] = [];
  readonly stats: EdgeStats;
  /** Render-only opacity for road vehicles near free-roam closures. */
  veil: ((x: number, y: number, z: number, length: number) => number) | null = null;
  /** Ground taken by race closures, which onlookers keep out of. */
  occupies: ((x: number, y: number, z: number) => boolean) | undefined;
  private u: EdgeUniforms;
  private mats: THREE.Material[] = [];
  private noise = getNoise();
  private batch: THREE.BatchedMesh;
  private caster: THREE.BatchedMesh | null = null;
  private buckets: Bucket[] = [];
  private last = new THREE.Vector3(Infinity, 0, 0);
  private used = 0; private usedC = 0;
  private dist: number[];
  private release: () => void = () => {};
  private lights: LocalLightDesc[] = [];
  private cap = EDGE_VIS.capacity;

  constructor(readonly layout: Layout, private o: ViewOptions = {}) {
    const level = Math.max(0, Math.min(3, o.level ?? 1)), sc = EDGE_VIS.lodScale[level];
    this.dist = EDGE_VIS.lod.map((d, i) => (level === 0 && i === 0 ? 0 : d * sc));
    this.u = { uTime: { value: 0 }, uNight: { value: 0 }, uInv: { value: 1 }, uAtlas: { value: drawAtlas(level === 0 ? 0.5 : 1, o.anisotropy ?? 4) }, uMacro: { value: this.noise.macro }, uGrain: { value: this.noise.grain } };
    this.group.name = 'edge';
    this.group.userData.noReflection = true;
    const K = modelKit();
    this.cap = Math.max(1, Math.min(this.cap, layout.items.length));
    let surf: THREE.Material = surfaceMaterial(this.u);
    if (o.extend) surf = o.extend(surf);
    this.mats.push(surf);
    const make = (cap: number, mat: THREE.Material) => {
      const b = new THREE.BatchedMesh(cap, K.verts, K.idx, mat);
      for (const g of K.geos) b.addGeometry(g);
      for (let i = 0; i < cap; i++) { b.addInstance(0); b.setColorAt(i, new THREE.Vector4(1, 1, 1, 0)); b.setVisibleAt(i, false); }
      b.sortObjects = false; b.perObjectFrustumCulled = true; b.frustumCulled = false; b.matrixAutoUpdate = false;
      b.userData.reflection = false;
      this.group.add(b);
      return b;
    };
    this.batch = make(this.cap, surf); this.batch.name = 'edge:props'; this.batch.receiveShadow = true;
    if (o.shadows) {
      // Shadows come from the middle level of nearby props only.
      const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); hidden.name = 'edge-shadow'; this.mats.push(hidden);
      this.caster = make(Math.min(this.cap, 256), hidden); this.caster.name = 'edge:shadow'; this.caster.castShadow = true;
      this.caster.userData.shadowCascades = 2; this.caster.userData.shadowAlways = true;
      this.caster.userData.bake = { exclude: true };
    }

    const map = new Map<number, Bucket>(), M = new THREE.Matrix4();
    for (const i of layout.items) {
      const def = MODELS[i.model], ls = K.lods.get(i.model);
      if (!def || !ls) continue;
      const c = lin(i.tint);
      const p: Placed = { i, lods: ls.map((l) => ({ id: l.g, tris: l.tris })), far: def.small ? this.dist[1] : (def.far ?? EDGE_VIS.lod[2]) * sc, m: new Float32Array(matrixOf(i, M).elements), c: new THREE.Vector4(c[0], c[1], c[2], i.seed), shadow: !!def.shadow, r: def.len / 2, cur: -1 };
      const cx = Math.floor(i.x / EDGE_VIS.cell), cz = Math.floor(i.z / EDGE_VIS.cell), k = (cx + 4096) * 8192 + cz + 4096;
      let b = map.get(k);
      if (!b) map.set(k, (b = { x: (cx + 0.5) * EDGE_VIS.cell, z: (cz + 0.5) * EDGE_VIS.cell, list: [] }));
      b.list.push(p);
    }
    this.buckets = [...map.values()];
    this.buildLayer(); this.buildGlare();

    // Each light is a spot aimed from its fitting, so the pool stays close around it.
    const lights: LocalLightDesc[] = layout.lamps.map((l) => {
      const work = l.kind === 'work', aim = work ? 1.25 : -0.1;
      return { position: { x: l.x, y: l.y, z: l.z }, preset: 'flood', color: work ? 0xffe2c0 : 0xfff0dc, intensity: work ? 18 : 6, range: work ? 12 : 8, direction: { x: (l.dx ?? 0) * aim, y: -1, z: (l.dz ?? 0) * aim }, cone: work ? 0.8 : 1.0 };
    });
    this.lights = lights; this.setLights(true);
    this.stats = { instances: layout.items.length, drawn: 0, triangles: 0, draws: 0, byLod: [0, 0, 0], lights: o.addLights ? lights.length : 0 };
  }

  private buildLayer() {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], k: number[] = [], idx: number[] = [];
    const quad = (p: number[][], n: number[], t: number[][], a: number[]) => {
      const b = pos.length / 3;
      for (let j = 0; j < 4; j++) { pos.push(...p[j]); nrm.push(...n); uv.push(...t[j]); k.push(...a); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const Q = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
    for (const i of this.layout.items) {
      const def = MODELS[i.model]; if (!def) continue;
      const W = (x: number, y: number, z: number) => [i.x + i.fz * x * i.sx + i.fx * z, i.y + y + i.slope * x * i.sx, i.z - i.fx * x * i.sx + i.fz * z];
      const [hx, hz] = def.shade;
      if (hx > 0) quad(Q.map(([a, b]) => W(a * hx, 0.04, b * hz)), [0, 1, 0], Q, [0, hx * i.sx, hz, 0.45]);
      if (i.model === 'fence') quad([W(-1.5, 0.1, 0), W(1.5, 0.1, 0), W(1.5, 2.05, 0), W(-1.5, 2.05, 0)], [i.fx, 0, i.fz], [[0, 0], [3, 0], [3, 1.95], [0, 1.95]], [1, 0, 0, 0]);
      if (i.model === 'markBuoy' || i.model === 'buoy' || i.model === 'floatSign') { const r = def.r * 2; quad(Q.map(([a, b]) => W(a * r, 0.06, b * r)), [0, 1, 0], Q, [2, i.seed, 0, 0]); }
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 4)); g.setIndex(idx);
    const m = layerMaterial(this.u); this.mats.push(m);
    const mesh = new THREE.Mesh(g, m); mesh.name = 'edge:layer'; mesh.receiveShadow = shadowReceiveOn; mesh.renderOrder = 1; mesh.matrixAutoUpdate = false; mesh.userData.reflection = false;
    this.group.add(mesh);
  }

  private buildGlare() {
    const pos: number[] = [], a: number[] = [], idx: number[] = [];
    for (const i of this.layout.items) for (const [x, y, z, mode] of MODELS[i.model]?.glow ?? []) {
      const b = pos.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(i.x + i.fz * x + i.fx * z, i.y + y, i.z - i.fx * x + i.fz * z); a.push(u, v, i.seed, mode); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aG', new THREE.Float32BufferAttribute(a, 4)); g.setIndex(idx);
    const m = glareMaterial(this.u); this.mats.push(m);
    const mesh = new THREE.Mesh(g, m); mesh.name = 'edge:glare'; mesh.renderOrder = 5; mesh.matrixAutoUpdate = false; mesh.userData.reflection = false;
    this.group.add(mesh);
  }

  private refill(c: THREE.Vector3Like) {
    const reach = 700 * (this.dist[2] / EDGE_VIS.lod[2]), half = EDGE_VIS.cell * 0.71;
    const near: { p: Placed; d: number; l: number }[] = [];
    for (const b of this.buckets) {
      if (Math.hypot(b.x - c.x, b.z - c.z) - half > reach) continue;
      for (const p of b.list) {
        const d = Math.max(0, Math.hypot(p.i.x - c.x, p.i.y - c.y, p.i.z - c.z) - p.r);
        if (d > p.far) { p.cur = -1; continue; }
        // A margin around each switch stops flicker.
        const lim = (l: number) => this.dist[l] * (p.cur >= 0 && p.cur <= l ? 1.1 : 1);
        const l = d < lim(0) ? 0 : d < lim(1) ? 1 : 2;
        if (l >= p.lods.length) { p.cur = -1; continue; }
        p.cur = l; near.push({ p, d, l });
      }
    }
    if (near.length > this.cap) { near.sort((a, b) => a.d - b.d); near.length = this.cap; }
    // Equal geometry side by side lets the batch merge draws.
    near.sort((a, b) => a.p.lods[a.l].id - b.p.lods[b.l].id);
    const M = new THREE.Matrix4(), S = this.stats;
    S.triangles = 0; S.byLod = [0, 0, 0];
    let nc = 0;
    near.forEach(({ p, d, l }, k) => {
      const g = p.lods[l];
      M.fromArray(p.m);
      this.batch.setGeometryIdAt(k, g.id); this.batch.setMatrixAt(k, M); this.batch.setColorAt(k, p.c); this.batch.setVisibleAt(k, true);
      S.triangles += g.tris; S.byLod[l]++;
      if (this.caster && p.shadow && d < EDGE_VIS.shadow && nc < this.caster.maxInstanceCount) {
        this.caster.setGeometryIdAt(nc, p.lods[1].id); this.caster.setMatrixAt(nc, M); this.caster.setVisibleAt(nc++, true);
      }
    });
    for (let k = near.length; k < this.used; k++) this.batch.setVisibleAt(k, false);
    for (let k = nc; k < this.usedC; k++) this.caster!.setVisibleAt(k, false);
    this.used = near.length; this.usedC = nc;
    this.batch.visible = near.length > 0;
    if (this.caster) this.caster.visible = nc > 0;
    S.drawn = near.length;
    S.draws = this.group.children.filter((o) => o.visible && o !== this.caster).length;
  }

  /** Switch the local lights, for before and after captures. */
  setLights(on: boolean) {
    this.release(); this.release = () => {};
    if (on && this.o.addLights && this.lights.length) this.release = this.o.addLights(this.lights);
  }

  update(cam: THREE.Vector3Like, time: number) {
    this.u.uTime.value = time % 3600;
    const e = this.o.env?.();
    if (e) { this.u.uNight.value = e.night; this.u.uInv.value = 1 / Math.max(0.1, e.exposure || 1); }
    if (Math.hypot(cam.x - this.last.x, cam.y - this.last.y, cam.z - this.last.z) > EDGE_VIS.refresh) { this.last.set(cam.x, cam.y, cam.z); this.refill(cam); }
  }

  dispose() {
    this.release(); this.release = () => {};
    this.group.removeFromParent();
    for (const o of this.group.children) { if ((o as THREE.BatchedMesh).isBatchedMesh) (o as THREE.BatchedMesh).dispose(); else (o as THREE.Mesh).geometry.dispose(); }
    for (const m of this.mats) m.dispose();
    this.u.uAtlas.value.dispose(); this.noise.dispose();
  }
}
