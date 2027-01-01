import * as THREE from 'three';
import { extendMaterial, installSharedShaders, type MaterialExtension } from '../lighting/shared/shader';
import { env, QUALITY_TIERS, type QualityTier, type RenderContext, type RenderSystem } from '../lighting/shared/state';
import { BAKED } from './baked';
import { ALIASES, CATALOG, traitsOf, type MaterialDef } from './catalog';
import { offerPbr, pbrActive, pbrSettled, startPbr, stopPbr, updatePbr } from './pbr';
import { PBR_HOSTS } from './pbr/config';
import { libraryPbr } from './pbr/library';
import { setPbrQuality } from './pbr/store';
import { ensureRects, hasRects } from './rects';
import { EMISSIVE_KINDS, patchEmissive, patchGlass, patchHooks, patchSurface, usesRects, type UvMode } from './shaders';
import { disposeSets, loadedSets, setAnisotropy, textureSet } from './textures';
import { autoLibraryWear, setWearTier, startWear, stopWear, updateWear } from './wear';

export { glsl } from './glsl';
export * from './pbr';

export interface MaterialOpts {
  /** Desired average albedo (sRGB for hex values). Texture detail is kept around it. */
  color?: THREE.ColorRepresentation;
  /**
   * 'world' projects in world metres per face (default for architecture); 'object' projects in the object's own
   * frame, still in metres (default for paint, plastic, rubber, metals, carbon, fabric); 'mesh' reads geometry uv
   * in metres; 'triplanar' blends world axes.
   */
  uv?: UvMode;
  /** Multiplies the tile size. */
  scale?: number;
  /** Tile size in metres; takes precedence over the default. `scale` still multiplies it. */
  tileSize?: number;
  roughness?: number;
  metalness?: number;
  /** Strength of large-scale variation and weathering, 0..2. */
  macro?: number;
  vertexColors?: boolean;
  /** How much weather wetness reaches the surface, 0..1. Use 0 indoors. */
  wetness?: number;
  /** Engine alias for wetness. */
  wettable?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  /** Accepted for compatibility; every material works on InstancedMesh. */
  instanced?: boolean;
  /** Overrides the env night factor for lit interiors. Omitted: follow env.night. */
  night?: boolean | number;
  /** Absolute height of the ground at this wall's base, for damp grime and floor alignment. Default 4. */
  groundY?: number;
  /** Asphalt lane width in metres. Under uv 'mesh' this enables lane wear with u across and v along the road. */
  laneWidth?: number;
  /** Return an owned copy the caller may mutate. */
  unique?: boolean;
}

export interface MaterialInfo {
  id: string;
  description: string;
  /** Metres covered by one texture tile. */
  metresPerTile: number;
  /** Average albedo as sRGB hex 0xrrggbb. */
  averageAlbedo: number;
  /** Average albedo, linear RGB. */
  albedoLinear: [number, number, number];
  roughness: number;
  metalness: number;
  porosity: number;
  /** Same as metresPerTile. */
  tileSize: number;
}

export interface EmissiveOpts {
  intensity?: number;
  mode?: 'night' | 'always';
  kind?: 'window' | 'lamp' | 'neon' | 'sign' | 'signal';
}

export interface RenderHookOpts {
  wetness?: number;
  porosity?: number;
  nightEmissive?: boolean;
  macro?: number;
  /** True when rain never reaches this material. */
  shelter?: boolean;
  /** Host family, e.g. 'buildings'. */
  kind?: string;
}

const FALLBACK = 'concrete';

const byId = new Map(CATALOG.map((d) => [d.id, d]));
const cache = new Map<string, THREE.MeshStandardMaterial>();
const warned = new Set<string>();
const quality = { value: Math.max(0, QUALITY_TIERS.indexOf(env.quality)) };
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const lookup = (id: string) => byId.get(id) ?? byId.get(Object.prototype.hasOwnProperty.call(ALIASES, id) ? ALIASES[id]! : '');

function resolve(id: string): MaterialDef {
  let d = lookup(id);
  if (d) return d;
  // 'concrete-dark', 'wood.old', 'asphalt_worn': try shorter prefixes, longest first.
  const key = String(id).toLowerCase();
  const parts = key.split(/[.:/_-]/);
  for (let n = parts.length; n > 0 && !d; n--) d = lookup(parts.slice(0, n).join('-'));
  if (d) return d;
  if (!warned.has(id)) {
    warned.add(id);
    console.warn(`[materials] unknown id "${id}", using "${FALLBACK}"`);
  }
  return byId.get(FALLBACK)!;
}

function baseColor(d: MaterialDef): THREE.Color {
  const hex = d.color;
  if (hex !== undefined) return new THREE.Color(hex);
  return new THREE.Color().setRGB(...BAKED[d.set!]!.albedo, THREE.LinearSRGBColorSpace);
}
const metresOf = (d: MaterialDef) => d.metres ?? BAKED[d.set!]!.metres;
const roughOf = (d: MaterialDef) => d.roughness ?? BAKED[d.set!]!.roughness;

function colorKey(c: THREE.ColorRepresentation | undefined): string {
  return c === undefined ? '' : new THREE.Color(c).toArray().map((v) => v.toFixed(4)).join(',');
}


/** Library material whose clones keep their shader patches. */
class LibraryMaterial extends THREE.MeshStandardMaterial {
  override clone(): this {
    const c = super.clone() as this;
    delete c.userData.shared;
    c.onBeforeRender = this.onBeforeRender;
    if (rected.has(this)) rected.add(c);
    const st = patches.get(this);
    if (!st) return c;
    if (isForeign(this, st)) {
      // The caller rewrapped onBeforeCompile; inherit their whole chain.
      c.onBeforeCompile = this.onBeforeCompile;
      c.customProgramCacheKey = this.customProgramCacheKey;
      patches.set(c, { ...st, foreign: true });
      return c;
    }
    for (const e of st.exts) {
      const uniforms: Record<string, THREE.IUniform> = {};
      for (const [k, u] of Object.entries(e.uniforms ?? {})) uniforms[k] = u.value?.isVector3 || u.value?.isVector4 ? { value: u.value.clone() } : u;
      attach(c, { ...e, uniforms });
    }
    return c;
  }
}

interface PatchState { exts: MaterialExtension[]; compiled: THREE.Material['onBeforeCompile']; key: string; foreign: boolean }
const patches = new WeakMap<THREE.Material, PatchState>();
/** Another team rewrapped onBeforeCompile or added its own extension to the chain. */
const isForeign = (m: THREE.Material, st: PatchState) =>
  st.foreign || m.onBeforeCompile !== st.compiled || m.customProgramCacheKey() !== st.key;

function attach<M extends THREE.MeshStandardMaterial>(mat: M, ext: MaterialExtension): M {
  const prev = patches.get(mat);
  const foreign = !!prev && isForeign(mat, prev);
  extendMaterial(mat, ext);
  if (mat instanceof LibraryMaterial) {
    patches.set(mat, { exts: [...(prev?.exts ?? []).filter((e) => e.id !== ext.id), ext], compiled: mat.onBeforeCompile, key: mat.customProgramCacheKey(), foreign });
  }
  return mat;
}

const rected = new WeakSet<THREE.Material>();
const watched = new WeakSet<THREE.WebGLRenderer>();
const TRIS_PER_FRAME = 4000;

/** Notes geometries that need face extents while drawing, and builds them between frames. */
function watchDraws(r: THREE.WebGLRenderer | undefined) {
  if (!(r instanceof THREE.WebGLRenderer) || watched.has(r)) return;
  watched.add(r);
  const pending = new Map<THREE.BufferGeometry, THREE.Object3D>();
  const render = r.render, draw = r.renderBufferDirect;
  let depth = 0;
  r.render = (scene, camera) => {
    if (depth === 0) flush();
    depth++;
    try { render.call(r, scene, camera); } finally { depth--; }
  };
  const flush = () => {
    let budget = env.capture ? Infinity : TRIS_PER_FRAME;
    if (pending.size) for (const [g, o] of pending) {
      pending.delete(g);
      if ((budget -= ensureRects(g, o)) < 0) break;
    }
  };
  r.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
    if (rected.has(material) && !hasRects(geometry)) pending.set(geometry, object);
    draw.call(r, camera, scene, geometry, material, object, group);
  };
}

function modeOf(d: MaterialDef, uv: UvMode | undefined): UvMode {
  if (uv === 'mesh' || uv === 'triplanar' || uv === 'world') return uv;
  return (uv === 'object' || traitsOf(d.id).prop) && !d.glass ? 'object' : 'world';
}

function build(d: MaterialDef, o: MaterialOpts): THREE.MeshStandardMaterial {
  installSharedShaders();
  const traits = traitsOf(d.id);
  const mode = modeOf(d, o.uv);
  const metres = Math.max(1e-3, (o.tileSize ?? metresOf(d)) * (o.scale ?? 1));
  const color = o.color !== undefined ? new THREE.Color(o.color) : baseColor(d);
  const glass = d.glass;
  const mat = new LibraryMaterial({
    name: d.id, color, roughness: o.roughness ?? roughOf(d),
    // Glass sets its own reflectance; callers often pass the old metallic approximation.
    metalness: glass ? 0 : o.metalness ?? d.metalness,
    vertexColors: !!o.vertexColors,
  });
  if (o.emissive !== undefined) mat.emissive.set(o.emissive);
  if (o.emissiveIntensity !== undefined) mat.emissiveIntensity = o.emissiveIntensity;
  if (o.side !== undefined) mat.side = o.side;
  if (glass === 'clear') { mat.transparent = true; mat.opacity = 0.12; mat.premultipliedAlpha = true; mat.depthWrite = false; }
  if (o.opacity !== undefined) mat.opacity = o.opacity;
  if (o.transparent !== undefined || (o.opacity !== undefined && o.opacity < 1)) mat.transparent = o.transparent ?? true;
  mat.userData.materialId = d.id;
  if (!o.unique) mat.userData.shared = true;
  const wet = clamp01(Number(o.wetness ?? o.wettable ?? 1));
  const night = o.night === undefined ? -1 : clamp01(Number(o.night));
  const recolor = !glass && (o.color !== undefined || d.color !== undefined);
  const groundY = o.groundY ?? 4;
  const srmD = { value: new THREE.Vector4(night, recolor ? 0.6 : 0, groundY, traits.param ?? 0) };
  const srmL = { value: traits.lattice ? new THREE.Vector4(...traits.lattice) : new THREE.Vector4(o.laneWidth ?? 0, 0, 0, 0) };
  if (usesRects(glass ?? traits.family, mode)) rected.add(mat);
  const worn = mode === 'world' && !o.unique ? autoLibraryWear(mat, d.id, groundY) : null;
  if (worn) attach(mat, worn);
  if (glass) {
    return attach(mat, {
      id: `srm-glass-${glass}-${mode}`, order: -10,
      uniforms: {
        srmA: { value: new THREE.Vector4(metresOf(d) / metres, 1, 0, 0) },
        srmB: { value: new THREE.Vector4(1, 0, wet, d.porosity) },
        srmC: { value: new THREE.Vector4(1, 1, 1, 0) }, srmD, srmQ: quality,
      },
      apply: (sh, r) => { watchDraws(r); patchGlass(sh, mode, glass); },
    });
  }
  if (d.id === 'foliage') mat.defines = { ...mat.defines, SR_SIMPLE_WET: '' };
  const b = BAKED[d.set!]!;
  const set = textureSet(d.set!);
  attach(mat, {
    id: `srm-${traits.family}-${mode}${d.wet ? '-wet' : ''}`, order: -10,
    uniforms: {
      ...set.uniforms,
      srmA: { value: new THREE.Vector4(1 / metres, d.normal, d.macro * Math.min(2, Math.max(0, o.macro ?? 1)), d.streaks) },
      srmB: { value: new THREE.Vector4(b.roughness, d.stochastic ? (traits.noRotate ? 2 : 1) : 0, wet, d.porosity) },
      srmC: { value: new THREE.Vector4(1 / b.albedo[0], 1 / b.albedo[1], 1 / b.albedo[2], d.puddle) },
      srmD, srmL, srmQ: quality,
    },
    apply: (sh, r) => { watchDraws(r); patchSurface(sh, mode, d.wet, traits.family); },
  });
  const shared = pbrActive() && PBR_HOSTS.library ? libraryPbr(d.id, metres) : null;
  return shared ? attach(mat, shared) : mat;
}

/** Shared material for an id. Treat the result as read-only unless `unique` is set. */
export function getMaterial(id: string, opts: MaterialOpts = {}): THREE.MeshStandardMaterial {
  const d = resolve(id);
  if (opts.unique) return build(d, opts);
  const key = [d.id, colorKey(opts.color), modeOf(d, opts.uv), opts.groundY, opts.laneWidth, opts.scale ?? 1, opts.tileSize, opts.roughness, opts.metalness,
    opts.macro ?? 1, !!opts.vertexColors, opts.wetness ?? opts.wettable ?? 1, opts.night === undefined ? '' : Number(opts.night),
    colorKey(opts.emissive), opts.emissiveIntensity, opts.side, opts.transparent, opts.opacity].join('|');
  let m = cache.get(key);
  if (!m) cache.set(key, (m = build(d, opts)));
  return m;
}

export function listMaterials(): MaterialInfo[] {
  return CATALOG.map((d) => {
    const c = baseColor(d);
    return {
      id: d.id, description: d.description, metresPerTile: metresOf(d), tileSize: metresOf(d), averageAlbedo: c.getHex(),
      albedoLinear: [c.r, c.g, c.b], roughness: roughOf(d), metalness: d.metalness, porosity: d.porosity,
    };
  });
}

const EMISSIVE: Record<NonNullable<EmissiveOpts['kind']>, { intensity: number; mode: 'night' | 'always'; day: number; body: number }> = {
  window: { intensity: 0.8, mode: 'night', day: 0, body: 0.05 },
  lamp: { intensity: 5, mode: 'night', day: 0, body: 0.5 },
  neon: { intensity: 4, mode: 'night', day: 0.5, body: 0.4 },
  sign: { intensity: 1.5, mode: 'night', day: 0.3, body: 0.6 },
  signal: { intensity: 6, mode: 'always', day: 0, body: 0.1 },
};

/** HDR emissive surface. Cached per colour and options; instance and vertex colours multiply the emission. */
export function getEmissive(color: THREE.ColorRepresentation, opts: EmissiveOpts = {}): THREE.MeshStandardMaterial {
  installSharedShaders();
  const kind = opts.kind && EMISSIVE[opts.kind] ? opts.kind : 'lamp';
  const k = EMISSIVE[kind];
  const mode = opts.mode ?? k.mode;
  const intensity = opts.intensity ?? k.intensity;
  const key = `emissive|${colorKey(color)}|${kind}|${mode}|${intensity}`;
  let m = cache.get(key);
  if (m) return m;
  const c = new THREE.Color(color);
  m = new LibraryMaterial({
    name: `emissive-${kind}`, color: c.clone().multiplyScalar(k.body), emissive: c, emissiveIntensity: intensity, roughness: 0.4,
  });
  attach(m, {
    id: 'srm-emissive', order: -10,
    uniforms: { srmE: { value: new THREE.Vector3(EMISSIVE_KINDS.indexOf(kind), mode === 'night' ? 1 : 0, k.day) } },
    apply: patchEmissive,
  });
  m.userData.shared = true;
  cache.set(key, m);
  return m;
}

/**
 * Route another team's material through the shared weather and night controls.
 * Omitted options leave existing values alone. Returns the same material.
 */
export function applyRenderHooks<M extends THREE.MeshStandardMaterial>(material: M, opts: RenderHookOpts = {}): M {
  installSharedShaders();
  const h = new THREE.Vector4(opts.shelter ? 0 : clamp01(opts.wetness ?? 1), opts.porosity === undefined ? -1 : clamp01(opts.porosity),
    Math.min(2, Math.max(0, opts.macro ?? 0)), opts.nightEmissive ? 1 : 0);
  attach(material, { id: 'srm-hooks', order: 50, uniforms: { srmH: { value: h } }, apply: patchHooks });
  offerPbr(material, opts.kind);
  return material;
}

/** Resolves once the textures for these ids (default: all) are loaded or generated. */
export async function preloadMaterials(ids?: readonly string[]): Promise<void> {
  const defs = ids ? ids.map(resolve) : CATALOG;
  await Promise.all(defs.map((d) => (d.set ? textureSet(d.set).ready : null)));
}

/** Resolves when every texture load started so far has finished. */
export async function whenSettled(): Promise<void> {
  await Promise.all([...loadedSets().map((s) => s.ready), pbrSettled()]);
}

const ANISO: Record<QualityTier, number> = { low: 2, medium: 4, high: 8, ultra: 16 };

function setTier(t: QualityTier, ctx: RenderContext) {
  quality.value = QUALITY_TIERS.indexOf(t);
  setPbrQuality(t);
  setWearTier(t);
  setAnisotropy(Math.min(ANISO[t], ctx.renderer.capabilities.getMaxAnisotropy()));
}

export function createMaterialsSystem(): RenderSystem {
  let tier = env.quality;
  return {
    name: 'materials',
    init(ctx) {
      installSharedShaders();
      watchDraws(ctx.renderer);
      tier = ctx.env.quality;
      setTier(tier, ctx);
      startPbr(ctx);
      startWear(ctx);
    },
    update(dt, ctx) {
      updatePbr(dt);
      updateWear(ctx);
      if (ctx.env.quality !== tier) setTier((tier = ctx.env.quality), ctx);
    },
    setQuality(t, ctx) { setTier((tier = t), ctx); },
    // Materials handed out stay valid; GPU copies are released and re-upload on next use.
    dispose() { stopWear(); stopPbr(); disposeSets(); },
  };
}
