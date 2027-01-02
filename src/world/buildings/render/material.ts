import { atlasLookup, grown, nextRows, resizeTexture, startRows } from '../../../perf/mem/buildings/grow';
import { shedTile, shedTileUv } from '../../../perf/mem/buildings/tile';
import { releaseAfterUpload } from '../../../core/releaseCopy';
import * as THREE from 'three';
import { PBR_HOSTS } from '../../../render/materials/pbr/config';
import { pbrUniforms } from '../../../render/materials/pbr/store';
import { extendMaterial, inject } from '../../../render/lighting/shared/shader';
import { FACADE_FLOATS, FACADE_TEXELS } from '../core/facade';
import { PatchBuilder } from '../core/patch';
import type { PatchData } from '../core/patch';
import type { Infill, MeshData } from '../core/sink';
import type { OpenMode } from '../core/index-impl';
import { bindAtlasMaterial, createTextAtlas } from '../text';
import type { TextAtlas } from '../text/types';
import { CloseTier } from './close';
import type { CloseHandle } from './close';
import { FRAG_AO, FRAG_MAIN, FRAG_PARS, FRAG_PHYS, VERT_MAIN, VERT_PARS } from './glsl';
import { loadScans, scanUniforms } from './scans';
import { makeSurfaceTextures, makeWindowLights } from './surfaces';

const ROW = 85; // facades per texture row (85 * 12 texels)

/** Global table of facade specs shared by all tiles. */
class FacadeTable {
  data: Float32Array; tex: THREE.DataTexture; free: [number, number][];
  constructor(public rows = 500) {
    this.have = startRows(rows, 64);
    this.data = new Float32Array(this.have * 1024 * 4);
    this.free = [[0, rows * ROW]];
    this.tex = new THREE.DataTexture(this.data, 1024, this.have, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    this.tex.onUpdate = () => { this.full = false; this.dirty.clear(); };
  }
  /** rows held in memory */
  private have: number;
  private full = true;
  private dirty = new Set<number>();
  private users = new Set<unknown>();
  /** Update ranges are consumed by one renderer, so a second one forces full uploads. */
  watch(m: THREE.Material) {
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      this.users.add(r);
      if (this.users.size > 1) this.full = true;
      prev.call(m, sh, r);
    };
  }
  /** Send only the rows written since the last upload; the whole table is 8 MB. */
  private touch(r0: number, r1: number) {
    this.tex.needsUpdate = true;
    if (this.users.size > 1) this.full = true;
    if (this.full) return;
    for (let r = r0; r <= r1; r++) if (!this.dirty.has(r)) { this.dirty.add(r); this.tex.addUpdateRange(r * 4096, 4096); }
    if (this.dirty.size > 64) { this.full = true; this.dirty.clear(); this.tex.clearUpdateRanges(); }
  }
  alloc(src: Float32Array): number {
    const n = src.length / FACADE_FLOATS; if (!n) return 0;
    const i = this.free.findIndex((f) => f[1] >= n);
    if (i < 0) return -1;
    const s = this.free[i][0]; this.free[i][0] += n; this.free[i][1] -= n; if (!this.free[i][1]) this.free.splice(i, 1);
    const need = Math.ceil((s + n) / ROW);
    if (need > this.have) { this.have = nextRows(this.have, need, this.rows, 64); this.data = grown(this.data, this.have * 4096); resizeTexture(this.tex, this.data, 1024, this.have); this.full = true; this.dirty.clear(); }
    for (let k = 0; k < n; k++) { const q = s + k; this.data.set(src.subarray(k * FACADE_FLOATS, (k + 1) * FACADE_FLOATS), (Math.floor(q / ROW) * 1024 + (q % ROW) * FACADE_TEXELS) * 4); } this.touch(Math.floor(s / ROW), Math.floor((s + n - 1) / ROW));
    return s;
  }
  release(s: number, n: number) {
    if (s < 0 || !n) return;
    this.free.push([s, n]); this.free.sort((a, b) => a[0] - b[0]);
    for (let i = this.free.length - 1; i > 0; i--) { const a = this.free[i - 1], b = this.free[i]; if (a[0] + a[1] === b[0]) { a[1] += b[1]; this.free.splice(i, 1); } }
  }
}

export type MaterialHook = (m: THREE.MeshStandardMaterial) => void;
export const materialHooks: MaterialHook[] = [];

export interface TileMesh {
  group: THREE.Group; tris: number; bytes: number;
  setOpen(id: string, mode: OpenMode): void;
  setRangeVisible(key: string, on: boolean): void;
  /** Show or hide one toggleable building in place. False when the tile holds no span for it. */
  setPartVisible(id: string, on: boolean): boolean;
  /** Lay a patch of close geometry over this tile. */
  addPatch(p: PatchData): CloseHandle | null;
  dispose(): void;
}

let shared: BuildingMaterials | null = null;
export function getBuildingMaterials(o: { level?: number; tier?: number; read: (p: string) => Promise<ArrayBuffer> }) { return (shared ??= new BuildingMaterials(o.level ?? 1, o.read, o.tier ?? o.level ?? 1)); }

export class BuildingMaterials {
  readonly table = new FacadeTable();
  readonly env = { value: new THREE.Vector4(0, 0, 0.8, 1) };
  readonly sun = { value: new THREE.Vector3(0.3, 0.8, 0.4).normalize() };
  readonly opaque: THREE.MeshStandardMaterial;
  /** Same look without near-field detail, for tiles that cast no shadow (distant blocks). */
  readonly far: THREE.MeshStandardMaterial;
  readonly fade: THREE.MeshStandardMaterial;
  readonly text: THREE.MeshStandardMaterial;
  readonly glass: THREE.MeshStandardMaterial;
  readonly atlas: TextAtlas;
  readonly ready: Promise<void>;
  readonly close = new CloseTier();
  readonly scans = scanUniforms();
  /** folder of the loaded scan library, '' while absent */
  scanSource = '';

  constructor(level: number, read: (p: string) => Promise<ArrayBuffer>, tier = level) {
    const surf = makeSurfaceTextures(level >= 2 ? 8 : 4);
    this.env.value.w = level;
    const off = typeof location !== 'undefined' ? (new URLSearchParams(location.search).get('pbroff') ?? '').split(',') : [];
    const noDecals = (off.includes('decals') || !PBR_HOSTS.decals ? '#define PBR_NO_DECALS\n' : '') + (off.includes('buildings') || !PBR_HOSTS.buildings ? '#define B_NO_SHARED\n' : '');
    const m = (this.opaque = new THREE.MeshStandardMaterial({ roughness: 0.8 }));
    m.name = 'buildings-uber'; m.userData.shared = true; m.userData.pbr = 'own'; m.shadowSide = THREE.FrontSide;
    extendMaterial(m, {
      id: 'buildings-uber-1', order: -10,
      uniforms: { bClock: this.close.clock, bTable: { value: this.table.tex }, bDetail: { value: releaseAfterUpload(surf.detail, 'building surfaces') }, bLights: { value: releaseAfterUpload(makeWindowLights(level >= 1 ? 8 : 4), 'building surfaces') }, bEnv: this.env, bSun: this.sun, ...this.scans, ...pbrUniforms },
      apply: (s) => {
        s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
        let f = s.fragmentShader;
        f = inject(f, 'clipping_planes_pars_fragment', FRAG_PARS, 'before');
        f = inject(f, 'emissivemap_fragment', FRAG_MAIN);
        f = inject(f, 'lights_physical_fragment', FRAG_PHYS);
        f = inject(f, 'aomap_fragment', FRAG_AO);
        s.fragmentShader = noDecals + (tier >= 4 ? '#define B_HIGH\n#define B_ULTRA\n#define B_CINE\n' : tier === 3 ? '#define B_HIGH\n#define B_ULTRA\n' : tier === 2 ? '#define B_HIGH\n' : '') + f;
      },
    });
    for (const h of materialHooks) h(m);
    // Compiles through the near material so hooks added to it later apply here too.
    const far = (this.far = new THREE.MeshStandardMaterial({ roughness: 0.8 }));
    far.name = 'buildings-uber-far'; far.userData.shared = true; far.shadowSide = THREE.FrontSide;
    far.onBeforeCompile = (s, r) => { m.onBeforeCompile(s, r); s.fragmentShader = '#define B_FAR\n' + s.fragmentShader; };
    far.customProgramCacheKey = () => m.customProgramCacheKey() + '|far';
    // discard stays out of the main program; only chunks in transition use this variant
    const fade = (this.fade = new THREE.MeshStandardMaterial({ roughness: 0.8 }));
    fade.name = 'buildings-uber-fade'; fade.userData.shared = true; fade.shadowSide = THREE.FrontSide;
    fade.onBeforeCompile = (s, r) => { m.onBeforeCompile(s, r); s.vertexShader = '#define B_FADE\n' + s.vertexShader; s.fragmentShader = '#define B_FADE\n' + s.fragmentShader; };
    fade.customProgramCacheKey = () => m.customProgramCacheKey() + '|fade';
    this.close.fadeMaterial = fade;

    this.atlas = createTextAtlas({ size: level >= 1 ? 4096 : 2048, read });
    const scans = loadScans(this.scans, level).then((s) => { this.scanSource = s; }, (e) => console.warn('[buildings] scans', e));
    this.ready = Promise.all([(this.atlas.ready?.() ?? Promise.resolve()).catch((e) => console.warn('[buildings] text atlas', e)), scans]).then(() => {});
    const t = (this.text = new THREE.MeshStandardMaterial({ roughness: 0.45, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    t.name = 'buildings-text'; t.userData.shared = true;
    t.defines = { ...t.defines, SR_SIMPLE_WET: '' };
    extendMaterial(t, {
      id: 'buildings-text-1' + (this.atlas.sdf ? 's' : ''), order: -10,
      uniforms: { bAtlas: { value: this.atlas.texture }, bEnv: this.env },
      apply: (s) => {
        s.vertexShader = inject(inject(s.vertexShader, 'common', 'attribute vec2 bUv; attribute vec4 bTint; attribute vec4 bKind; varying vec2 vTUv; varying vec4 vTCol;'), 'begin_vertex', 'vTUv = bUv; vTCol = vec4(pow(bTint.rgb, vec3(2.2)), bKind.z / 60.0);');
        let f = inject(s.fragmentShader, 'common', 'uniform sampler2D bAtlas; uniform vec4 bEnv; varying vec2 vTUv; varying vec4 vTCol;');
        f = inject(f, 'map_fragment', `float tc = ${atlasLookup('texture2D(bAtlas, vTUv).r')}; diffuseColor = vec4(vTCol.rgb, ${this.atlas.sdf ? 'clamp((tc - 0.5) / max(fwidth(tc), 0.01) + 0.5, 0.0, 1.0)' : 'tc'});`);
        f = inject(f, 'emissivemap_fragment', 'totalEmissiveRadiance = vTCol.rgb * vTCol.a * smoothstep(0.1, 0.5, bEnv.x) * bEnv.z;');
        s.fragmentShader = f;
      },
    });
    bindAtlasMaterial(this.atlas, m, t);
    this.table.watch(m);
    this.glass = new THREE.MeshStandardMaterial({ color: 0x9fb4b8, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.22, depthWrite: false });
    this.glass.name = 'buildings-open-glass'; this.glass.userData.shared = true;
  }

  private mode = '';
  setEnv(night: number, wet: number, sx: number, sy: number, sz: number) {
    this.env.value.x = night; this.env.value.y = wet; this.sun.value.set(sx, sy, sz);
    this.syncMode();
  }
  /** Full day and full night compile without the other half's work; twilight keeps both. */
  syncMode() {
    const n = this.env.value.x, mode = n <= 0.05 ? 'B_DAY' : n >= 0.98 ? 'B_NIGHT' : '';
    if (mode === this.mode) return;
    this.mode = mode;
    for (const m of [this.opaque, this.far, this.fade]) {
      const d = { ...(m.defines ?? {}) }; delete d.B_DAY; delete d.B_NIGHT;
      if (mode) d[mode] = '';
      m.defines = d; m.needsUpdate = true;
    }
  }

  private textJobs: { step: (until: number) => boolean }[] = [];
  /** Rasterise queued signs within a time budget. Returns true while work remains. */
  pumpText(ms: number): boolean {
    const until = performance.now() + ms;
    while (this.textJobs.length && performance.now() < until) if (this.textJobs[0].step(until)) this.textJobs.shift();
    this.atlas.flush();
    return this.textJobs.length > 0;
  }

  createTile(d: MeshData, shadows: boolean, mode: (id: string) => OpenMode = () => 'closed', deferText = false): TileMesh {
    const group = new THREE.Group(); group.position.set(d.ox, 0, d.oz); group.matrixAutoUpdate = false; group.updateMatrix();
    const nF = d.facades.length / FACADE_FLOATS;
    let inline: PatchData | null = null;
    if (d.close) { const pb = new PatchBuilder(d.ox, d.oz); pb.add(d, (i) => i); inline = pb.build(); }
    const base = this.table.alloc(d.facades);
    if (base < 0) console.warn('[buildings] facade table full');
    const off = Math.max(0, base);
    for (let i = 0; i < d.slot.length; i++) d.slot[i] = (base < 0 ? 0 : d.slot[i] + off) * 128 + (d.nrm[i * 4 + 3] & 127);

    const held: typeof d.texts = [];
    const attrs: [string, THREE.BufferAttribute][] = [
      ['position', new THREE.BufferAttribute(d.pos, 3)], ['normal', new THREE.BufferAttribute(d.nrm, 4, true)], ['bUv', new THREE.BufferAttribute(d.uv, 2)],
      ['bTint', new THREE.BufferAttribute(d.tint, 4, true)], ['bKind', new THREE.BufferAttribute(d.kind, 4, false)], ['bSlot', new THREE.BufferAttribute(d.slot, 1)],
    ];
    const mk = (idx: Uint32Array) => { const g = new THREE.BufferGeometry(); for (const [n, a] of attrs) g.setAttribute(n, a); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g; };
    const geo = mk(d.idx); geo.computeBoundingSphere(); geo.computeBoundingBox();
    const bytes = d.pos.byteLength + d.nrm.byteLength + d.uv.byteLength + d.tint.byteLength + d.kind.byteLength + d.slot.byteLength + d.idx.byteLength;
    shedTile(d, attrs, deferText);
    const mesh = new THREE.Mesh(geo, shadows ? this.opaque : this.far); mesh.castShadow = shadows; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.name = 'buildings';
    group.add(mesh);
    const patches = new Set<CloseHandle>(), openNow = new Map<string, OpenMode>();
    const addPatch = (p: PatchData): CloseHandle | null => {
      const n = p.facades.length / FACADE_FLOATS, at = this.table.alloc(p.facades);
      if (at < 0) return null;
      for (let i = 0; i < p.slot.length; i++) p.slot[i] = (p.slot[i] + at) * 128 + (p.nrm[i * 4 + 3] & 127);
      // chunks tied to a frontage that is open now must remember its closed geometry
      const held0 = [...openNow].filter(([, m]) => m !== 'closed').flatMap(([id]) => infill.get(id) ?? []), ia0 = geo.index!.array as Uint32Array;
      for (const f of held0) ia0.set(orig(f), f.istart);
      const h = this.close.attach(p, group, [
        ['position', new THREE.BufferAttribute(p.pos, 3)], ['normal', new THREE.BufferAttribute(p.nrm, 4, true)], ['bUv', new THREE.BufferAttribute(p.uv, 2)],
        ['bTint', new THREE.BufferAttribute(p.tint, 4, true)], ['bKind', new THREE.BufferAttribute(p.kind, 4, false)], ['bSlot', new THREE.BufferAttribute(p.slot, 1)],
      ], geo.index!, mesh.material, shadows);
      for (const f of held0) ia0.fill(orig(f)[0], f.istart, f.istart + f.icount);
      for (const id of offParts) { const q = d.parts![id]; h.setPart(q[0], q[0] + q[1], false); }
      for (const c of p.chunks) if (c.frontage && (openNow.get(c.frontage) ?? mode(c.frontage)) !== 'closed') h.setOpen(c.frontage, true);
      const H: CloseHandle = { ...h, dispose: () => { if (!patches.delete(H)) return; h.dispose(); this.table.release(at, n); } };
      patches.add(H);
      return H;
    };
    let tgeo: THREE.BufferGeometry | null = null, ti = 0, dead = false;
    const keep: number[] = [], offParts = new Set<string>();
    const partOff = (v: number) => { for (const id of offParts) { const p = d.parts![id]; if (v >= p[2] && v < p[3]) return true; } return false; };
    const textIdx = (idx: Uint32Array) => { for (let i = 0; i < keep.length; i += 6) { const v = keep[i], hide = offParts.size > 0 && partOff(v); for (let k = 0; k < 6; k++) idx[i + k] = hide ? v : keep[i + k]; } return idx; };
    const step = (until: number) => {
      if (dead) return true;
      for (; ti < d.texts.length; ti++) {
        if (performance.now() > until && ti % 4 === 3) return false;
        const t = d.texts[ti], s = this.atlas.acquire(t); if (!s) continue;
        held.push(t);
        for (let k = 0; k < 4; k++) { const i = (t.v + k) * 2; d.uv[i] = s.u0 + (s.u1 - s.u0) * d.uv[i]; d.uv[i + 1] = s.v0 + (s.v1 - s.v0) * d.uv[i + 1]; }
        keep.push(t.v, t.v + 1, t.v + 2, t.v, t.v + 2, t.v + 3);
      }
      if (keep.length) {
        attrs[2][1].needsUpdate = true;
        tgeo = mk(offParts.size ? textIdx(new Uint32Array(keep.length)) : Uint32Array.from(keep)); tgeo.boundingSphere = geo.boundingSphere; tgeo.boundingBox = geo.boundingBox;
        const tm = new THREE.Mesh(tgeo, this.text); tm.matrixAutoUpdate = false; tm.receiveShadow = true; tm.name = 'buildings-text'; group.add(tm);
      }
      shedTileUv(d, attrs[2][1], deferText);
      return true;
    };
    if (d.texts.length) { if (deferText) this.textJobs.push({ step }); else { step(Infinity); this.atlas.flush(); } }

    const infill = new Map<string, Infill[]>();
    for (const f of d.infill) { const l = infill.get(f.frontage); if (l) l.push(f); else infill.set(f.frontage, [f]); }
    const saved = new Map<Infill, Uint32Array>(), proxies = new Map<string, THREE.Mesh>();
    const orig = (f: Infill) => { let s = saved.get(f); if (!s) { s = d.idx.slice(f.istart, f.istart + f.icount); saved.set(f, s); } return s; };
    const hidden = new Map<string, Uint32Array>();
    // pristine indices of toggleable spans; while a span or its parent range is hidden, edits go to the saved copy
    const spans = new Map<string, Uint32Array>(), opened = new Map<string, OpenMode>();
    for (const id in d.parts ?? {}) { const [s, n] = d.parts![id]; spans.set(id, d.idx.slice(s, s + n)); }
    const write = (id: string) => {
      const [s, n, , , parent] = d.parts![id]; if (!n) return;
      const src = offParts.has(id) ? new Uint32Array(n) : spans.get(id)!, held = hidden.get(parent);
      if (held) { held.set(src, s - d.ranges![parent][0]); return; }
      (geo.index!.array as Uint32Array).set(src, s); geo.index!.addUpdateRange(s, n); geo.index!.needsUpdate = true;
    };
    const setOpen = (id: string, m: OpenMode) => {
      openNow.set(id, m); for (const h of patches) h.setOpen(id, m !== 'closed');
      const l = infill.get(id); if (!l) return;
      const owner = id.slice(0, id.lastIndexOf('#')), span = spans.get(owner);
      if (span) {
        const s = d.parts![owner][0]; opened.set(id, m);
        for (const f of l) { const o = orig(f); if (m === 'closed') span.set(o, f.istart - s); else span.fill(o[0], f.istart - s, f.istart - s + f.icount); }
        write(owner);
        if (offParts.has(owner)) return;
      }
      const ia = geo.index!; const idx = ia.array as Uint32Array;
      const p = proxies.get(id); if (p) { group.remove(p); p.geometry.dispose(); proxies.delete(id); }
      const gl: number[] = [];
      for (const f of l) {
        const o = orig(f);
        if (!span) { if (m === 'closed') idx.set(o, f.istart); else idx.fill(o[0], f.istart, f.istart + f.icount); ia.addUpdateRange(f.istart, f.icount); }
        if (m === 'door' && f.role === 'glass') for (const v of o) gl.push(d.pos[v * 3], d.pos[v * 3 + 1], d.pos[v * 3 + 2]);
      }
      ia.needsUpdate = true;
      if (gl.length) { const ggeo = new THREE.BufferGeometry(); ggeo.setAttribute('position', new THREE.Float32BufferAttribute(gl, 3)); ggeo.computeVertexNormals(); const pm = new THREE.Mesh(ggeo, this.glass); pm.matrixAutoUpdate = false; proxies.set(id, pm); group.add(pm); }
    };
    for (const id of infill.keys()) { const m = mode(id); if (m !== 'closed') setOpen(id, m); }
    const setRangeVisible = (key: string, on: boolean) => {
      const r = d.ranges?.[key]; if (!r || !r[1] || on === !hidden.has(key)) return;
      const ia = geo.index!, idx = ia.array as Uint32Array;
      if (on) { idx.set(hidden.get(key)!, r[0]); hidden.delete(key); } else { hidden.set(key, idx.slice(r[0], r[0] + r[1])); idx.fill(0, r[0], r[0] + r[1]); }
      ia.addUpdateRange(r[0], r[1]); ia.needsUpdate = true;
    };
    if (inline) addPatch(inline);
    return {
      group, tris: d.tris, setOpen, setRangeVisible, addPatch,
      setPartVisible: (id, on) => {
        if (!spans.has(id)) return false;
        if (on !== offParts.has(id)) return true;
        if (on) offParts.delete(id); else offParts.add(id);
        for (const h of patches) h.setPart(d.parts![id][0], d.parts![id][0] + d.parts![id][1], on);
        write(id);
        if (tgeo) { textIdx(tgeo.index!.array as Uint32Array); tgeo.index!.needsUpdate = true; }
        for (const [f, m] of opened) if (m !== 'closed' && f.startsWith(id + '#')) {
          if (on) setOpen(f, m); else { const p = proxies.get(f); if (p) { group.remove(p); p.geometry.dispose(); proxies.delete(f); } }
        }
        return true;
      },
      bytes,
      dispose: () => {
        dead = true; for (const h of [...patches]) h.dispose(); group.removeFromParent(); for (const p of proxies.values()) p.geometry.dispose();
        geo.dispose(); tgeo?.dispose(); this.table.release(base, nF); for (const t of held) this.atlas.release(t);
      },
    };
  }
}
