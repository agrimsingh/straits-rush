import * as THREE from 'three';
import { TILE_SIZE } from '../../../core/geo';
import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import type { ChannelMaterial, HostInfo, LayerDef, LayerHost, LayerView, LightEmitter, Planting, Lod, PropInstance, RoadEnv, SurfaceMaterials, TileBuild, RoadObject } from '../kit/layer';
import { mergeMeshes, type MeshData } from '../kit/mesh';
import { createMaterials } from '../materials';
import { CHUNK, DETAIL, DETAIL_BUDGET, KERB, REC, type ChunkedMesh, type DetailBudget } from './chunks';
import { Composer, type ChunkedBuild } from './compose';
import { LAYERS } from './layers';
import { VIEWS } from './views';
import { roadsPart } from '../../../perf/mem/roads/flags';
import { FixedTextures } from '../../../perf/mem/roads/fixed';
import { dropConverted, dropHandedOver, mergeSources, packSource, shareable, type Source } from '../../../perf/mem/roads/tiles';

export function toGeometry(m: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  const n = m.position.length / 3, nor = new Int8Array(n * 4), col = new Uint8Array(n * 4);
  // Padded to 4 bytes per vertex for ANGLE; shader-visible values are unchanged.
  let inRange = true;
  for (let i = 0; i < n; i++) {
    nor[i * 4] = Math.round(m.normal[i * 3] * 127); nor[i * 4 + 1] = Math.round(m.normal[i * 3 + 1] * 127); nor[i * 4 + 2] = Math.round(m.normal[i * 3 + 2] * 127);
  }
  for (let i = 0; i < n * 4; i++) {
    const c = m.color[i];
    if (c < 0 || c > 1) { inRange = false; break; }
    col[i] = Math.round(c * 255);
  }
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('color', inRange ? new THREE.BufferAttribute(col, 4, true) : new THREE.BufferAttribute(m.color, 4));
  g.setAttribute('surf', new THREE.BufferAttribute(m.surf, 2));
  g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(m.index) : m.index, 1));
  g.computeBoundingSphere();
  return g;
}

interface Cell { key: string; lod: Lod; group: THREE.Group; build: TileBuild; updates: ((e: RoadEnv) => void)[]; release?: () => void; superKey: string | null; near: ChunkView[]; shared?: Map<string, Source>; order?: string[] }
interface ChunkView { m: THREE.Mesh; c: ChunkedMesh; on: Uint8Array }
export interface RoadWorldOpts extends Partial<HostInfo> {
  radius?: [number, number, number];
  mats?: SurfaceMaterials;
  /** Registers a batch of night lights, returns a release function. */
  lights?: (l: LightEmitter[], lod: Lod) => () => void;
  plant?: (p: Planting[]) => () => void;
}

/** Owns the rendered road tiles. LOD1/LOD2 tiles merge into 2x2 / 4x4 super-tiles; props instance city-wide. */
export class RoadWorld {
  readonly group = new THREE.Group();
  composer: Composer;
  readonly mats: SurfaceMaterials;
  readonly ready: Promise<void>;
  radius: [number, number, number];
  private chans = new Map<string, ChannelMaterial>();
  private cells = new Map<string, Cell>();
  private supers = new Map<string, THREE.Group>();
  private inst = new THREE.Group();
  private dirty = new Set<string>();
  private instDirty = false;
  private views = new Map<string, LayerView>();
  private host: LayerHost;
  private focus = new THREE.Vector3();
  private focused = false;
  private detail: DetailBudget;
  private slim = roadsPart('sources');
  private fixed: FixedTextures | null = null;

  constructor(readonly city: City, clear: Clearance, readonly layers: LayerDef[] = Object.values(LAYERS), private opts: RoadWorldOpts = {}) {
    this.group.name = 'roads';
    this.group.userData.perfLayer = 'roads';
    const info: HostInfo = { quality: opts.quality ?? 'high', materials: opts.materials ?? null, renderer: opts.renderer ?? null };
    this.mats = opts.mats ?? createMaterials(info);
    if (this.mats.uniforms.rdWaterY) this.mats.uniforms.rdWaterY.value = city.data.waterY;
    this.radius = opts.radius ?? [300, 900, 2600];
    this.composer = new Composer(city, clear, layers, info.quality);
    this.composer.chunked = true;
    this.detail = DETAIL_BUDGET[info.quality] ?? DETAIL_BUDGET.high;
    this.group.add(this.inst);
    if (info.renderer && roadsPart('textures')) this.fixed = new FixedTextures(info.renderer, this.group);
    this.host = { ...info, city, clear, shared: this.mats, root: this.group };
    for (const l of layers) { const v = (VIEWS as Record<string, LayerView>)[l.id]; if (v) this.views.set(l.id, v); }
    this.ready = Promise.all([this.mats.ready, ...[...this.views.values()].map((v) => v.init?.(this.host))]).then(() => {});
  }

  setClearance(clear: Clearance, keepTiles = false) {
    if (!keepTiles) for (const k of [...this.cells.keys()]) this.remove(k);
    this.host.clear = clear;
    this.composer = new Composer(this.city, clear, this.layers, this.composer.quality);
    this.composer.chunked = true;
  }

  private material(ch: string): ChannelMaterial {
    let m = this.chans.get(ch);
    if (!m) {
      if (ch.endsWith(':near')) {
        m = { ...this.material(ch.slice(0, -5)), castShadow: false, update: undefined };
        this.chans.set(ch, m);
        return m;
      }
      const owner = this.views.get(ch.split(':')[0]);
      m = ch === 'solid' ? this.mats.solid : owner?.material?.(ch, this.host) ?? this.mats.variant?.(ch) ?? this.mats.solid;
      if (ch.endsWith(':flat')) m = { ...m, castShadow: false };
      this.chans.set(ch, m);
    }
    return m;
  }
  private chunked(c: ChunkedMesh): ChunkView {
    const m = this.mesh(c.channel, c.data, 0), g = m.geometry;
    if (!c.shadow) { m.castShadow = false; m.userData.noReflection = true; m.userData.casts = false; }
    if (g.index!.array === c.data.index) g.setIndex(new THREE.BufferAttribute(c.data.index.slice(), 1));
    if (this.slim) dropConverted(c.data);
    g.index!.setUsage(THREE.DynamicDrawUsage);
    const v = { m, c, on: new Uint8Array(c.table.length / REC).fill(2) };
    this.select(v);
    return v;
  }
  /** Rewrite the index list when chunks cross their detail distance. */
  private select(v: ChunkView) {
    const T = v.c.table, { x, z } = this.focus, h = CHUNK / 2;
    let changed = false;
    for (let i = 0, o = 0; i < v.on.length; i++, o += REC) {
      const r = T[o + 2] === DETAIL ? this.detail.detail : T[o + 2] === KERB ? this.detail.kerb : this.detail.swap;
      const d = Math.hypot(Math.max(Math.abs(T[o] - x) - h, 0), Math.max(Math.abs(T[o + 1] - z) - h, 0));
      const on = !this.focused || d < r + (v.on[i] === 1 ? 8 : 0) ? 1 : 0;
      if (on !== v.on[i]) { v.on[i] = on; changed = true; }
    }
    if (!changed) return;
    const g = v.m.geometry, idx = g.index!, dst = idx.array as Uint16Array | Uint32Array, src = v.c.data.index;
    let n = v.c.fixed;
    for (let i = 0, o = 0; i < v.on.length; i++, o += REC) {
      const k = o + (v.on[i] ? 3 : 5), cnt = T[k + 1];
      if (cnt) { dst.set(src.subarray(T[k], T[k] + cnt), n); n += cnt; }
    }
    idx.clearUpdateRanges();
    if (n > v.c.fixed) { idx.addUpdateRange(v.c.fixed, n - v.c.fixed); idx.needsUpdate = true; }
    g.setDrawRange(0, n);
    v.m.visible = n > 0;
  }
  private dark = false;
  private get lean() { const q = this.composer.quality; return q === 'low' || q === 'medium'; }
  private caster(m: THREE.Mesh, on: boolean) { m.userData.casts = on; m.castShadow = on && !this.dark; }
  private mesh(ch: string, d: MeshData | THREE.BufferGeometry, lod: Lod) {
    const cm = this.material(ch), mesh = new THREE.Mesh(d instanceof THREE.BufferGeometry ? d : toGeometry(d), cm.material);
    mesh.name = 'roads:' + ch;
    this.caster(mesh, lod === 0 && (cm.castShadow ?? true));
    mesh.receiveShadow = cm.receiveShadow ?? true;
    mesh.renderOrder = cm.renderOrder ?? 0;
    mesh.matrixAutoUpdate = false;
    // Ground, carriageway, paint and small clutter add nothing useful to water reflections.
    if (ch.endsWith(':flat') || ch.endsWith(':near') || ch === 'furniture' || (this.lean && ch !== 'structures')) mesh.userData.noReflection = true;
    return mesh;
  }

  /** Insert (or replace) a built tile. Returns a handle whose removal only affects this insertion. */
  add(tx: number, tz: number, lod: Lod, build: ChunkedBuild): () => void {
    const key = `${tx}_${tz}`;
    this.remove(key);
    const k = lod === 1 ? 2 : 4;
    const cell: Cell = { key, lod, group: new THREE.Group(), build, updates: [], superKey: lod ? `${lod}:${Math.floor(tx / k)}_${Math.floor(tz / k)}` : null, near: [] };
    if (cell.superKey) {
      this.dirty.add(cell.superKey);
      if (this.slim) {
        // Kept in channel order, so merged meshes are added in the same order as before.
        cell.shared = new Map();
        for (const [ch, d] of build.meshes) if (shareable(ch)) { cell.shared.set(ch, packSource(d)); }
        cell.order = [...build.meshes.keys()];
        for (const ch of cell.shared.keys()) build.meshes.delete(ch);
      }
    }
    else {
      for (const [ch, d] of build.meshes) {
        cell.group.add(this.mesh(ch, d, lod));
      }
      for (const c of build.chunks ?? []) { const v = this.chunked(c); cell.group.add(v.m); cell.near.push(v); }
      build.meshes = new Map();
      build.chunks = undefined;
    }
    for (const e of build.emitted) { const u = this.views.get(e.layer)?.onTile?.(e.data, { tx, tz, lod }, cell.group); if (u) cell.updates.push(u); }
    const rel: (() => void)[] = [];
    if (build.lights.length && this.opts.lights) rel.push(this.opts.lights(build.lights, lod));
    if (build.planting?.length && this.opts.plant) rel.push(this.opts.plant(build.planting));
    cell.release = () => rel.forEach((r) => r());
    if (this.slim) dropHandedOver(build);
    if (build.instances.length) this.instDirty = true;
    this.group.add(cell.group);
    this.cells.set(key, cell);
    return () => { if (this.cells.get(key) === cell) this.remove(key); };
  }
  remove(key: string) {
    const c = this.cells.get(key);
    if (!c) return;
    this.cells.delete(key);
    c.release?.();
    this.group.remove(c.group); dispose(c.group);
    if (c.superKey) this.dirty.add(c.superKey);
    if (c.build.instances.length) this.instDirty = true;
  }

  /** Synchronous streaming for previews. Returns the number of tiles still pending. */
  stream(x: number, z: number, budgetMs = 6): number {
    const cov = this.city.data.coverage, want: { tx: number; tz: number; d: number; lod: Lod }[] = [];
    const live = new Set<string>(), R = this.radius[2];
    for (let tx = Math.max(Math.floor(cov.minX / TILE_SIZE), Math.floor((x - R) / TILE_SIZE)); tx < Math.min(Math.ceil(cov.maxX / TILE_SIZE), Math.ceil((x + R) / TILE_SIZE)); tx++)
      for (let tz = Math.max(Math.floor(cov.minZ / TILE_SIZE), Math.floor((z - R) / TILE_SIZE)); tz < Math.min(Math.ceil(cov.maxZ / TILE_SIZE), Math.ceil((z + R) / TILE_SIZE)); tz++) {
        const d = Math.hypot(Math.max(Math.abs(x - (tx + 0.5) * TILE_SIZE) - 128, 0), Math.max(Math.abs(z - (tz + 0.5) * TILE_SIZE) - 128, 0));
        if (d > R) continue;
        const key = `${tx}_${tz}`, lod: Lod = d < this.radius[0] ? 0 : d < this.radius[1] ? 1 : 2;
        live.add(key);
        if (this.cells.get(key)?.lod !== lod) want.push({ tx, tz, d, lod });
      }
    for (const k of [...this.cells.keys()]) if (!live.has(k)) this.remove(k);
    want.sort((a, b) => a.d - b.d);
    const t0 = performance.now();
    let i = 0;
    for (; i < want.length && performance.now() - t0 < budgetMs; i++) this.add(want[i].tx, want[i].tz, want[i].lod, this.composer.build(want[i].tx, want[i].tz, want[i].lod));
    this.setFocus(x, z);
    this.flush(Infinity);
    return want.length - i;
  }
  setFocus(x: number, z: number) {
    this.focus.set(x, 0, z);
    this.focused = true;
    for (const c of this.cells.values()) for (const n of c.near) this.select(n);
  }

  /** Rebuild merged super-tiles and instance buffers touched since the last flush. */
  flush(budgetMs = 3) {
    const t0 = performance.now();
    for (const sk of this.dirty) {
      this.dirty.delete(sk);
      const old = this.supers.get(sk);
      if (old) { this.group.remove(old); dispose(old); this.supers.delete(sk); }
      const by = new Map<string, MeshData[]>();
      let lod: Lod = 1;
      const src = new Map<string, Source[]>();
      for (const c of this.cells.values()) if (c.superKey === sk) {
        lod = c.lod;
        if (c.order) for (const ch of c.order) {
          const s = c.shared!.get(ch);
          if (!by.has(ch)) by.set(ch, []);
          if (!s) by.get(ch)!.push(c.build.meshes.get(ch)!);
          else { const l = src.get(ch); if (l) l.push(s); else src.set(ch, [s]); }
        }
        else for (const [ch, d] of c.build.meshes) { const l = by.get(ch); if (l) l.push(d); else by.set(ch, [d]); }
      }
      if (by.size) {
        const g = new THREE.Group();
        for (const [ch, l] of by) { const s = src.get(ch); g.add(this.mesh(ch, s ? mergeSources(s) : mergeMeshes(l), lod)); }
        this.supers.set(sk, g); this.group.add(g);
      }
      if (performance.now() - t0 > budgetMs) break;
    }
    if (!this.instDirty) return;
    this.instDirty = false;
    for (const c of [...this.inst.children]) { this.inst.remove(c); dispose(c); (c as THREE.InstancedMesh).dispose(); }
    const groups = new Map<string, { id: string; lod: Lod; list: PropInstance[] }>();
    for (const c of this.cells.values()) for (const p of c.build.instances) {
      const k = p.prop + '|' + c.lod; let g = groups.get(k); if (!g) groups.set(k, (g = { id: p.prop, lod: c.lod, list: [] })); g.list.push(p);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    for (const g of groups.values()) {
      const geo = this.composer.propMesh(g.id, g.lod), def = this.composer.props.get(g.id);
      if (!geo || !def) continue;
      const bg = toGeometry(geo), inst = new Float32Array(g.list.length * 4);
      const im = new THREE.InstancedMesh(bg, this.material(def.channel ?? 'solid').material, g.list.length);
      g.list.forEach((p, i) => {
        im.setMatrixAt(i, m4.compose(v.set(p.x, p.y, p.z), q.setFromAxisAngle(up, p.heading), s.set(...(p.scale ?? [1, 1, 1]))));
        im.setColorAt(i, col.set(p.tint ?? 0xffffff));
        if (p.data) inst.set(p.data, i * 4);
      });
      bg.setAttribute('inst', new THREE.InstancedBufferAttribute(inst, 4));
      this.caster(im, def.castShadow ?? (g.lod === 0 && def.height >= this.detail.shadowMin)); im.receiveShadow = true; im.computeBoundingSphere();
      im.name = 'roads:prop:' + g.id; if (this.lean) im.userData.noReflection = true;
      this.inst.add(im);
    }
  }

  update(env: RoadEnv) {
    this.flush();
    this.fixed?.tick();
    // Moonlight shadows from street detail are invisible and costly.
    const dark = env.night > 0.7 && env.quality !== 'high' && env.quality !== 'ultra';
    if (dark !== this.dark) { this.dark = dark; this.group.traverse((o) => { if (o.userData.casts) o.castShadow = !dark; }); }
    this.mats.solid.update?.(env);
    for (const m of this.chans.values()) if (m !== this.mats.solid) m.update?.(env);
    for (const v of this.views.values()) v.update?.(env, this.focus);
    for (const c of this.cells.values()) for (const u of c.updates) u(env);
  }
  /** Objects drawn on the loaded near tiles. */
  *objects(): Iterable<readonly RoadObject[]> { for (const c of this.cells.values()) if (c.build.objects) yield c.build.objects; }
  /** True when the near tile at (x, z) is loaded, so object queries there are complete. */
  hasObjects(x: number, z: number) { return this.cells.get(`${Math.floor(x / TILE_SIZE)}_${Math.floor(z / TILE_SIZE)}`)?.lod === 0; }
  get tileCount() { return this.cells.size; }
  /** Number of draw calls submitted when nothing is culled (excluding shadow passes). */
  drawCalls() { let n = 0; this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; }); return n; }
  dispose() { for (const k of [...this.cells.keys()]) this.remove(k); this.flush(Infinity); }
}

function dispose(o: THREE.Object3D) { o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); }
