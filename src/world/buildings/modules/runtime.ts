// Loads the baked module library and draws each near tile's placements as one mesh.
import * as THREE from 'three';
import { KTX2Loader } from '../../../perf/mem/loaders/ktx2';
import { assetIO } from '../../../core/assets-io';
import { extendMaterial, inject } from '../../../render/lighting/shared/shader';
import type { MeshData } from '../core/sink';
import { decodePixels } from '../hero/textures';
import type { BuildingMaterials, TileMesh } from '../render/material';
import { shedAttributes, shedTexture } from '../../../perf/mem/buildings/shed';
import { inflate, mergePlacements, unpackLibrary } from './merge';
import type { Library, Span } from './merge';
import { setModulesEnabled } from './place';
import { FRAG_MAIN, GLASS_OUT, FRAG_PARS, FRAG_POST, VERT_MAIN, VERT_PARS } from './glsl';

export const MODULES_DIR = 'buildings/modules/';
interface Manifest { version: number; maps: Record<'albedo' | 'surface' | 'ambient' | 'light', string>; mesh: string; lightMax: number; neutral: number; bytes: number }

export interface ModuleOptions {
  renderer?: THREE.WebGLRenderer | null; level?: number;
  extend?: (m: THREE.MeshStandardMaterial) => void;
}

/** Distance in metres beyond which a building's modules use their coarse mesh. */
const NEAR = 70;

interface Tile { mesh: THREE.Mesh; glass: THREE.Mesh | null; full: Uint32Array; spans: Span[]; state: Int8Array; off: Set<string>; hidden: Set<string>; ox: number; oz: number; tris: number }

export class ModuleRuntime {
  /** Resolves once it is known whether modules are available. Near tiles wait for it. */
  readonly ready: Promise<void>;
  on = false;
  stats = { tiles: 0, tris: 0, bytes: 0 };
  /** x night gain, y day gain, z sky floor, w albedo gain. */
  readonly gain = { value: new THREE.Vector4(0.7, 1, 0.4, 1) };
  private lib: Library | null = null;
  private mat: THREE.MeshStandardMaterial | null = null;
  private glass: THREE.MeshStandardMaterial | null = null;
  private near: number;
  private tex: THREE.Texture[] = [];
  private tiles = new Set<Tile>();
  private focus = new THREE.Vector3(1e9, 0, 1e9);
  private dead = false;

  constructor(private mats: BuildingMaterials, private o: ModuleOptions, private enable: (on: boolean) => void) {
    this.near = NEAR * (1 + 0.4 * Math.max(0, (o.level ?? 1) - 1));
    this.ready = this.load().catch((err) => { console.warn('[buildings] module library unavailable', err); });
  }

  private async load() {
    const man = await assetIO.tryJson<Manifest>(MODULES_DIR + 'modules.json');
    if (!man || man.version !== 1) return;
    let k: KTX2Loader | null = null; const tex: Record<string, THREE.Texture> = {};
    const aniso = Math.min(8, this.o.renderer?.capabilities.getMaxAnisotropy() ?? 4);
    const libP = assetIO.read(MODULES_DIR + man.mesh).then(inflate).then(unpackLibrary);
    try {
      await Promise.all(Object.entries(man.maps).map(async ([key, f]) => {
        const buf = await assetIO.read(MODULES_DIR + f); let t: THREE.Texture;
        if (f.endsWith('.ktx2')) {
          if (!k) { k = new KTX2Loader(); if (this.o.renderer) k.detectSupport(this.o.renderer); else (k as any).workerConfig = { astcSupported: false, astcHDRSupported: false, etc1Supported: false, etc2Supported: false, dxtSupported: false, bptcSupported: false, pvrtcSupported: false }; }
          const c = await new Promise<THREE.CompressedTexture>((ok, no) => k!.parse(buf, (x) => ok(x as THREE.CompressedTexture), no));
          this.stats.bytes += (c.mipmaps as { data: Uint8Array }[]).reduce((s, m) => s + m.data.byteLength, 0); t = c;
        } else {
          const im = await decodePixels(buf);
          t = new THREE.DataTexture(new Uint8Array(im.data.buffer), im.w, im.h);
          t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; this.stats.bytes += im.w * im.h * 5.3;
        }
        t.colorSpace = key === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; t.needsUpdate = true;
        tex[key] = t; this.tex.push(shedTexture(t, 'module maps'));
      }));
    } finally { (k as KTX2Loader | null)?.dispose(); }
    this.lib = await libP;
    if (this.dead) return;
    const m = (this.mat = new THREE.MeshStandardMaterial({ map: tex.albedo, normalMap: tex.surface }));
    m.name = 'buildings-modules'; m.userData.pbr = 'own'; m.shadowSide = THREE.FrontSide;
    extendMaterial(m, {
      id: 'buildings-modules-3', order: -10,
      uniforms: { mdLight: { value: tex.light }, mdAmb: { value: tex.ambient }, mdEnv: this.mats.env, mdSun: this.mats.sun, mdGain: this.gain, mdScale: { value: new THREE.Vector2(man.lightMax, 1 / man.neutral) } },
      apply: (s) => {
        s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
        // V runs down the image, so the baked +Y points along -B
        let f = s.fragmentShader.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
          'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0; mapN.y = -mapN.y; mapN.z = sqrt(max(1.0 - dot(mapN.xy, mapN.xy), 0.05));'));
        f = inject(f, 'clipping_planes_pars_fragment', FRAG_PARS, 'before');
        s.fragmentShader = inject(inject(f, 'emissivemap_fragment', FRAG_MAIN), 'aomap_fragment', FRAG_POST);
      },
    });
    this.o.extend?.(m);
    // clear screens and balustrades: mostly reflection, more of it at grazing angles
    const gl = (this.glass = new THREE.MeshStandardMaterial({ color: 0x0c1214, roughness: 0.08, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
    gl.name = 'buildings-modules-glass'; gl.userData.pbr = 'own';
    extendMaterial(gl, { id: 'buildings-modules-glass', order: 50, apply: (s) => {
      s.fragmentShader = inject(s.fragmentShader, 'opaque_fragment', GLASS_OUT, 'before');
    } });
    this.o.extend?.(gl);
    this.on = true; setModulesEnabled(true); this.enable(true);
  }

  /** Add a tile's modules to its group and follow its visibility. */
  attach(t: TileMesh, d: MeshData, shadows: boolean) {
    if (!d.modules || !this.lib || !this.mat) return;
    const M = mergePlacements(this.lib, d.modules); if (!M.spans.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(M.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(M.nrm, 4, true));
    g.setAttribute('mdH', new THREE.BufferAttribute(M.hag, 1)); g.setAttribute('mdF', new THREE.BufferAttribute(M.turn, 1, true)); g.setAttribute('uv', new THREE.BufferAttribute(M.uv, 2, true)); g.setAttribute('mdTint', new THREE.BufferAttribute(M.tint, 4, true));
    g.setAttribute('mdAux', new THREE.BufferAttribute(M.aux, 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(M.spans.reduce((s, p) => s + Math.max(p.near, p.far), 0)), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    shedAttributes(g, ['mdH', 'mdF', 'mdTint', 'mdAux'], 'module vertices');
    const mesh = new THREE.Mesh(g, this.mat); mesh.name = 'buildings-modules'; mesh.matrixAutoUpdate = false; mesh.castShadow = shadows; mesh.receiveShadow = true;
    t.group.add(mesh);
    let glass: THREE.Mesh | null = null;
    const nc = M.spans.reduce((s, p) => s + p.clear, 0);
    if (nc && this.glass) {
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', g.getAttribute('position')); cg.setAttribute('normal', g.getAttribute('normal'));
      cg.setIndex(new THREE.BufferAttribute(new Uint32Array(nc), 1)); cg.boundingSphere = g.boundingSphere; cg.boundingBox = g.boundingBox;
      glass = new THREE.Mesh(cg, this.glass); glass.name = 'buildings-modules-glass'; glass.matrixAutoUpdate = false; t.group.add(glass);
    }
    const T: Tile = { mesh, glass, full: M.idx, spans: M.spans, state: new Int8Array(M.spans.length).fill(-2), off: new Set(), hidden: new Set(), ox: d.ox, oz: d.oz, tris: M.spans.reduce((s, p) => s + p.near, 0) / 3 };
    this.tiles.add(T); this.stats.tiles++; this.stats.tris += T.tris; this.refresh(T);
    const bytes = M.pos.byteLength + M.hag.byteLength + M.turn.byteLength + M.nrm.byteLength + M.uv.byteLength + M.tint.byteLength * 2 + M.idx.byteLength;
    t.tris += T.tris; t.bytes += bytes;
    const { setRangeVisible, setPartVisible, dispose } = t;
    t.setRangeVisible = (key, on) => { setRangeVisible(key, on); if (on === T.hidden.has(key)) { if (on) T.hidden.delete(key); else T.hidden.add(key); this.refresh(T); } };
    t.setPartVisible = (id, on) => { const r = setPartVisible(id, on); if (r && on === T.off.has(id)) { if (on) T.off.delete(id); else T.off.add(id); this.refresh(T); } return r; };
    t.dispose = () => { if (this.tiles.delete(T)) { this.stats.tiles--; this.stats.tris -= T.tris; g.dispose(); T.glass?.geometry.dispose(); } dispose(); };
  }

  private refresh(T: Tile) {
    const f = this.focus; let changed = false;
    const next = T.spans.map((s, i) => {
      if (T.off.has(s.id) || T.hidden.has(s.key)) return -1;
      const b = s.box, x = f.x - T.ox, z = f.z - T.oz;
      const dist = Math.hypot(Math.max(b[0] - x, 0, x - b[3]), Math.max(b[1] - f.y, 0, f.y - b[4]), Math.max(b[2] - z, 0, z - b[5]));
      return dist < this.near + (T.state[i] === 0 ? 10 : 0) ? 0 : 1;
    });
    next.forEach((n, i) => { if (n !== T.state[i]) { T.state[i] = n; changed = true; } });
    if (!changed) return;
    const g = T.mesh.geometry, ia = g.index!, out = ia.array as Uint32Array; let w = 0;
    T.spans.forEach((s, i) => {
      const n = T.state[i]; if (n < 0) return;
      const a = n ? s.start + s.near : s.start, c = n ? s.far : s.near;
      out.set(T.full.subarray(a, a + c), w); w += c;
    });
    g.setDrawRange(0, w); T.mesh.visible = w > 0;
    ia.clearUpdateRanges(); ia.addUpdateRange(0, w); ia.needsUpdate = true;
    if (T.glass) {
      const cg = T.glass.geometry, ci = cg.index!, co = ci.array as Uint32Array; let c = 0;
      T.spans.forEach((s, i) => { if (T.state[i] < 0 || !s.clear) return; const a = s.start + s.near + s.far; co.set(T.full.subarray(a, a + s.clear), c); c += s.clear; });
      cg.setDrawRange(0, c); T.glass.visible = c > 0; ci.needsUpdate = true;
    }
  }

  update(x: number, y: number, z: number) {
    if (Math.hypot(x - this.focus.x, y - this.focus.y, z - this.focus.z) < 8) return;
    this.focus.set(x, y, z); for (const T of this.tiles) this.refresh(T);
  }

  dispose() {
    this.dead = true; this.on = false; setModulesEnabled(false);
    this.tex.forEach((t) => t.dispose()); this.mat?.dispose(); this.glass?.dispose();
  }
}
