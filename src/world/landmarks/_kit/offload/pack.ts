// Packs a freshly built landmark level into transferable data and rebuilds it on the main thread.
// Anything that cannot cross threads throws Unsupported, and the caller builds on the main thread instead.
import * as THREE from 'three';
import { lightsOf } from '../bake/lights';
import type { BakeSpec } from '../bake/spec';
import { SignAtlas, waterFlowMaterial, type SignFit, type SignLine, type SignSpec } from '../extras';
import { askedLoad, hostName, hostUniform } from '../hostload';
import { applyMaterialHook, extendUber, findUber, kitMaterial, landmarkUniforms, patchStandard, surface, surfaceInput, uberRecipe, uberReuse, type SurfaceSpec, type UberExtension } from '../material';
import type { Lod } from '../pure';
import { setRangeSwitch } from '../rangeswitch';
import { evictDead, leanPack } from '../../../../perf/mem/loaders/lmpack';
import { isShedding } from '../texpack';

export class Unsupported extends Error {}
const no = (why: string): never => { throw new Unsupported(why); };

type Arr = THREE.TypedArray;
interface Attr { array: Arr; size: number; norm: boolean; usage: number; stride?: number; offset?: number; inst?: number }
interface Geo { attrs: Record<string, Attr>; index: Attr | null; sphere: number[] | null; box: number[] | null; range: [number, number]; groups: THREE.BufferGeometry['groups']; data: Record<string, unknown> }
type Val = { k: 'v'; v: unknown } | { k: 'm'; t: string; v: number[] } | { k: 'a'; v: Val[] } | { k: 't'; i: number } | { k: 's'; name: string } | { k: 'h'; name: string };
interface Tex { id: string; props: Record<string, unknown>; w: number; h: number; data?: Arr; image?: ImageBitmap; canvas: boolean; bitmap?: boolean }
type Placement = [number, number, number, number, number, number, SignFit?] | SignLine;
type Mat =
  | { k: 'kit'; pass: 'opaque' | 'double' | 'glass' }
  | { k: 'uber'; ext: UberExtension; uniforms?: Record<string, Val>; props: Record<string, unknown>; data: Record<string, unknown>; patched: boolean }
  | { k: 'sign'; signs: SignSpec[]; at: Placement[]; props?: Record<string, unknown> }
  | { k: 'flow'; id: string; o: Parameters<typeof waterFlowMaterial>[0]; props: Record<string, unknown>; data: Record<string, unknown> }
  | { k: 'std'; id: string; type: string; props: Record<string, unknown>; maps: Record<string, number>; data: Record<string, unknown>; patch?: { alwaysOn: boolean; wet: boolean }; frees: boolean };
interface Node {
  type: 'Group' | 'Object3D' | 'Mesh' | 'InstancedMesh'; name: string; tr: number[]; vis: boolean; cast: boolean; recv: boolean; order: number; cull: boolean; layers: number;
  data: Record<string, unknown>; kids: Node[]; geo?: number; mat?: number; nearOnly?: boolean;
  inst?: { count: number; m: Attr; c: Attr | null; sphere: number[] | null; box: number[] | null };
}
export interface Packed { root: Node; geos: Geo[]; mats: Mat[]; texs: Tex[]; rows: [number, SurfaceSpec, number][]; /** Host loaders to run before unpacking. */ loads?: string[] }

// ---------- signs ----------
const recorded = new WeakMap<THREE.Material, { signs: SignSpec[]; at: Placement[]; before: Record<string, unknown> }>();
/** Material settings a build may change on its signs. */
const SIGN_EDITS = ['roughness', 'metalness', 'alphaTest', '_alphaTest', 'emissiveIntensity', 'opacity'];

/** In the worker, signs are only recorded; the main thread paints and places them. */
export function recordSigns() {
  SignAtlas.create = (signs: SignSpec[]) => {
    const material = new THREE.MeshStandardMaterial();
    const rec = { signs, at: [] as Placement[], before: props(material).props };
    recorded.set(material, rec);
    const r = {
      material,
      place(i: number, x: number, y: number, z: number, heading: number, maxWidth = Infinity, fit?: SignFit) { rec.at.push([i, x, y, z, heading, maxWidth, fit && plain(fit, 'sign fit')]); return r; },
      line(l: SignLine) { rec.at.push(plain(l, 'sign line')); return r; },
      mesh() { const m = new THREE.Mesh(new THREE.BufferGeometry(), material); m.name = 'signs'; return m; },
    };
    return r as unknown as SignAtlas;
  };
}

// ---------- values ----------
const MATH = ['Vector2', 'Vector3', 'Vector4', 'Color', 'Matrix3', 'Matrix4', 'Euler', 'Quaternion'] as const;
const mathType = (v: any): string | undefined => (v && typeof v === 'object' ? MATH.find((t) => v['is' + t]) : undefined);
const shared = new Map<unknown, string>(Object.entries(landmarkUniforms).map(([k, v]) => [v, k]));

/** Plain data only. */
function plain(v: any, what: string): any {
  if (v === null || v === undefined || ['number', 'string', 'boolean'].includes(typeof v)) return v;
  if (ArrayBuffer.isView(v)) return v;
  if (Array.isArray(v)) return v.map((x) => plain(x, what));
  if (typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)) {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v)) o[k] = plain(v[k], what + '.' + k);
    return o;
  }
  return no(`${what} is ${typeof v === 'function' ? 'a function' : 'an object'}`);
}

const sphereOf = (s: THREE.Sphere | null) => (s ? [s.center.x, s.center.y, s.center.z, s.radius] : null);
const boxOf = (b: THREE.Box3 | null) => (b ? [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z] : null);
const toSphere = (a: number[] | null) => (a ? new THREE.Sphere(new THREE.Vector3(a[0], a[1], a[2]), a[3]) : null);
const toBox = (a: number[] | null) => (a ? new THREE.Box3(new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(a[3], a[4], a[5])) : null);

const SKIP = new Set(['id', 'uuid', 'version', 'userData', '_listeners', 'onBeforeCompile', 'customProgramCacheKey', 'onBeforeRender', 'uniforms', 'isMaterial']);
const TEX_KEYS = ['name', 'mapping', 'channel', 'wrapS', 'wrapT', 'magFilter', 'minFilter', 'anisotropy', 'format', 'internalFormat', 'type', 'generateMipmaps', 'premultiplyAlpha', 'flipY', 'unpackAlignment', 'colorSpace', 'rotation', 'repeat', 'offset', 'center', 'matrixAutoUpdate'];

function props(m: any, ref?: any): { props: Record<string, unknown>; maps: Record<string, THREE.Texture> } {
  const out: Record<string, unknown> = {}, maps: Record<string, THREE.Texture> = {};
  for (const k of Object.keys(m)) {
    if (SKIP.has(k) || k.startsWith('is')) continue;
    const v = m[k];
    if (v === null || v === undefined || ['number', 'string', 'boolean'].includes(typeof v)) { if (!ref || ref[k] !== v) out[k] = v; continue; }
    if (v.isTexture) { maps[k] = v; continue; }
    const t = mathType(v);
    if (t) { const a = v.toArray(); if (!ref || String(ref[k]?.toArray()) !== String(a)) out[k] = { m: a }; continue; }
    if (k === 'defines') { out[k] = plain(v, 'defines'); continue; }
    if (Array.isArray(v) && !v.length) continue;
    no(`material property ${k}`);
  }
  return { props: out, maps };
}
function setProps(o: any, p: Record<string, unknown>) {
  for (const k in p) {
    const v = p[k] as any;
    if (v && typeof v === 'object' && Array.isArray(v.m) && o[k]?.fromArray) o[k].fromArray(v.m);
    else o[k] = v;
  }
}

let refCompile: string | undefined;
const compileRef = () => (refCompile ??= String(kitMaterial('opaque').onBeforeCompile));

/** Bake settings the runtime reads after a build. */
function runtimeSpec(s: BakeSpec, lod: Lod): BakeSpec {
  const { surfaces: _s, autoScan: _a, regions: _r, lights: _l, tiers, ...rest } = s;
  const out: BakeSpec = { ...rest };
  // At runtime only shared lights matter, and `only` is a bake-time filter.
  if (s.lights) out.lights = lightsOf(s, lod).filter((l) => l.share).map(({ only: _o, ...l }) => l);
  if (tiers) out.tiers = Object.fromEntries(Object.entries(tiers).map(([k, { surfaces: _t, ...t }]) => [k, t]));
  return plain(out, 'bake');
}

const HOOKS = ['onBeforeRender', 'onAfterRender', 'onBeforeShadow', 'onAfterShadow', 'intersectsFrustum', 'raycast', 'updateMatrixWorld', 'updateMatrix'] as const;
const O = THREE.Object3D.prototype as any;

export function pack(root: THREE.Object3D, lod: Lod): { packed: Packed; transfer: Transferable[] } {
  const P: Packed = { root: null!, geos: [], mats: [], texs: [], rows: [] };
  const transfer = new Set<Transferable>();
  const geos = new Map<THREE.BufferGeometry, number>(), mats = new Map<THREE.Material, number>(), texs = new Map<THREE.Texture, number>(), rows = new Set<number>();

  const tex = (t: any): number => {
    const hit = texs.get(t);
    if (hit !== undefined) return hit;
    const img = t.image, canvas = !!t.isCanvasTexture;
    const bitmap = !canvas && typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap;
    if (!(canvas || bitmap || (t.isDataTexture && !t.isDataArrayTexture && !t.isData3DTexture)) || !img) no('texture type');
    const p: Record<string, unknown> = {};
    for (const k of TEX_KEYS) p[k] = mathType(t[k]) ? { m: t[k].toArray() } : t[k];
    const e: Tex = { id: t.uuid, props: p, w: img.width, h: img.height, canvas };
    if (canvas) {
      if (typeof img.transferToImageBitmap !== 'function') no('canvas');
      // Keep the canvas intact for later builds.
      const c = new OffscreenCanvas(img.width, img.height);
      c.getContext('2d')!.drawImage(img, 0, 0);
      e.image = c.transferToImageBitmap();
      transfer.add(e.image);
    } else if (bitmap) {
      // Structured clone copies the bitmap and leaves the worker's own intact.
      e.image = img; e.bitmap = true;
    } else e.data = img.data;
    texs.set(t, P.texs.length);
    return P.texs.push(e) - 1;
  };
  const val = (v: any): Val => {
    if (v === null || ['number', 'string', 'boolean'].includes(typeof v) || ArrayBuffer.isView(v)) return { k: 'v', v };
    if (v?.isTexture) return { k: 't', i: tex(v) };
    const t = mathType(v);
    if (t) return { k: 'm', t, v: v.toArray() };
    if (Array.isArray(v)) return { k: 'a', v: v.map(val) };
    return no('uniform type');
  };

  const mat = (m: any): number => {
    const hit = mats.get(m);
    if (hit !== undefined) return hit;
    if (Array.isArray(m)) no('material array');
    let e: Mat;
    const rec = recorded.get(m), r = uberRecipe(m);
    const listeners = (m._listeners ?? {}) as Record<string, unknown[]>;
    const listens = Object.keys(listeners).filter((k) => listeners[k]?.length);
    if (rec) {
      const now = props(m), edits: Record<string, unknown> = {};
      if (Object.keys(now.maps).length || Object.keys(m.userData).length) no('edited sign material');
      for (const k of new Set([...Object.keys(now.props), ...Object.keys(rec.before)])) {
        if (JSON.stringify(now.props[k]) === JSON.stringify(rec.before[k])) continue;
        if (!SIGN_EDITS.includes(k)) no(`edited sign material ${k}`);
        edits[k] = now.props[k];
      }
      e = { k: 'sign', signs: plain(rec.signs, 'signs'), at: rec.at, props: edits };
    } else if (r && !r[2]) e = { k: 'kit', pass: r[0] };
    else if (r) {
      const { uniforms, ...ext } = r[2]!;
      const ref = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
      ref.name = 'landmark-' + r[1];
      if (r[0] !== 'opaque') ref.side = THREE.DoubleSide;
      if (r[0] === 'glass') { ref.transparent = true; ref.depthWrite = false; }
      const { props: p, maps } = props(m, ref);
      if (Object.keys(maps).length) no('map on kit material');
      const u: Record<string, Val> = {};
      for (const [k, x] of Object.entries(uniforms ?? {})) {
        const s = shared.get(x), h = hostName(x);
        u[k] = s ? { k: 's', name: s } : h ? { k: 'h', name: h } : val(x.value);
        const l = h && askedLoad(h);
        if (l && !(P.loads ??= []).includes(l)) P.loads.push(l);
      }
      const patched = String(m.onBeforeCompile) !== compileRef() || !m.customProgramCacheKey().startsWith('landmark-uber-1:') || m.onBeforeRender !== THREE.Material.prototype.onBeforeRender;
      e = { k: 'uber', ext: plain(ext, 'extension'), uniforms: uniforms && u, props: p, data: plain(m.userData, 'material data'), patched };
    } else {
      if (m.onBeforeRender !== THREE.Material.prototype.onBeforeRender) no('material hook');
      const key = m.customProgramCacheKey(), { props: p, maps } = props(m), data = plain(m.userData, 'material data');
      const compiled = m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile;
      if (key === 'landmark-flow-1' && m.isMeshLambertMaterial) {
        const sh = { uniforms: {} as any, vertexShader: '', fragmentShader: '' };
        m.onBeforeCompile(sh, null);
        const f = sh.uniforms.uFlow.value as THREE.Vector3;
        e = { k: 'flow', id: m.uuid, o: { color: m.color.getHex(), opacity: m.opacity, speed: f.x, stretch: f.y, glow: f.z }, props: p, data };
      } else {
        if (!['MeshStandardMaterial', 'MeshBasicMaterial', 'MeshLambertMaterial'].includes(m.type)) no(`material ${m.type}`);
        if (listens.some((k) => k !== 'dispose')) no('material listener');
        let patch: { alwaysOn: boolean; wet: boolean } | undefined;
        if (compiled) {
          const g = /^landmark-std-1:(.*):(true|false)$/.exec(key);
          if (!g) no(`custom shader ${m.name || m.type}`);
          patch = { alwaysOn: !g![1].startsWith('uLmNight'), wet: g![2] === 'true' };
        }
        e = { k: 'std', id: m.uuid, type: m.type, props: p, maps: Object.fromEntries(Object.entries(maps).map(([k, t]) => [k, tex(t)])), data, patch, frees: listens.length > 0 };
      }
    }
    mats.set(m, P.mats.length);
    return P.mats.push(e) - 1;
  };

  const attr = (a: any, move: boolean): Attr => {
    const il = !!a.isInterleavedBufferAttribute, src = il ? a.data : a;
    if (src.isInterleavedBuffer && il && a.data.isInstancedInterleavedBuffer) no('instanced interleaved');
    if (src.onUploadCallback !== THREE.BufferAttribute.prototype.onUploadCallback && src.onUploadCallback !== THREE.InterleavedBuffer.prototype.onUploadCallback) no('upload callback');
    let array: Arr = src.array;
    if (move) {
      if (array.byteLength !== array.buffer.byteLength) array = array.slice();
      transfer.add(array.buffer as ArrayBuffer);
    }
    return { array, size: a.itemSize, norm: a.normalized, usage: src.usage, ...(il ? { stride: src.stride, offset: a.offset } : {}), ...(a.isInstancedBufferAttribute ? { inst: a.meshPerAttribute } : {}) };
  };
  const geo = (g: any, move: boolean): number => {
    const hit = geos.get(g);
    if (hit !== undefined) return hit;
    if (g.isInstancedBufferGeometry || Object.keys(g.morphAttributes).length) no('geometry type');
    const attrs: Record<string, Attr> = {};
    for (const k in g.attributes) attrs[k] = attr(g.attributes[k], move);
    const info = g.attributes.lmInfo;
    if (info) {
      if (info.isInterleavedBufferAttribute || info.itemSize !== 3) no('lmInfo layout');
      const a = info.array;
      let last = -1;
      for (let i = 0; i < a.length; i += 3) if (a[i] !== last) {
        last = a[i];
        if (rows.has(last)) continue;
        rows.add(last);
        const input = surfaceInput(last) ?? no('unknown surface');
        const { uber, ...spec } = input;
        P.rows.push([last, plain(spec, 'surface'), uber ? mat(uber) : -1]);
      }
    }
    geos.set(g, P.geos.length);
    return P.geos.push({ attrs, index: g.index ? attr(g.index, move) : null, sphere: sphereOf(g.boundingSphere), box: boxOf(g.boundingBox), range: [g.drawRange.start, g.drawRange.count], groups: g.groups.map((x: any) => ({ ...x })), data: plain(g.userData, 'geometry data') }) - 1;
  };

  const node = (o: any, top: boolean): Node => {
    const type = o.isInstancedMesh ? 'InstancedMesh' : o.isMesh ? 'Mesh' : o.isGroup ? 'Group' : o.type === 'Object3D' ? 'Object3D' : no(`object ${o.type}`);
    if (o.isSkinnedMesh || o.isBatchedMesh || o.customDepthMaterial || o.customDistanceMaterial || !o.matrixAutoUpdate || o.morphTexture) no(`object ${o.name}`);
    const nearOnly = !!o.userData.lmDetail?.shadow && o.onBeforeShadow !== O.onBeforeShadow;
    for (const h of HOOKS) {
      if (nearOnly && (h === 'onBeforeShadow' || h === 'onAfterShadow')) continue;
      if (o.userData.lmRange && o.isMesh && (h === 'onBeforeRender' || (h === 'onBeforeShadow' && o.userData.lmRange.far))) continue;
      if (Object.prototype.hasOwnProperty.call(o, h) && o[h] !== O[h]) no(`${h} on ${o.name}`);
    }
    const { lmRemap: _r, lmParts, ...rest } = o.userData;
    const data = plain(top ? rest : o.userData, 'userData');
    if (top && lmParts) data.lmParts = Object.fromEntries(Object.entries(lmParts as Record<string, BakeSpec>).map(([k, s]) => [k, runtimeSpec(s, lod)]));
    const n: Node = {
      type: type as Node['type'], name: o.name, tr: [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()],
      vis: o.visible, cast: o.castShadow, recv: o.receiveShadow, order: o.renderOrder, cull: o.frustumCulled, layers: o.layers.mask, data, kids: [],
    };
    if (nearOnly) n.nearOnly = true;
    if (o.isMesh) {
      n.mat = mat(o.material);
      if (P.mats[n.mat].k !== 'sign') n.geo = geo(o.geometry, !!o.geometry.attributes.lmInfo);
      if (o.isInstancedMesh) n.inst = { count: o.count, m: attr(o.instanceMatrix, false), c: o.instanceColor ? attr(o.instanceColor, false) : null, sphere: sphereOf(o.boundingSphere), box: boxOf(o.boundingBox) };
    }
    n.kids = o.children.map((c: any) => node(c, false));
    return n;
  };
  P.root = node(root, true);
  return { packed: P, transfer: [...transfer] };
}

// ---------- main thread ----------
const texCache = new Map<string, THREE.Texture>();
const matCache = new Map<string, THREE.Material>();
evictDead(texCache, matCache);
/** Extensions created here from worker recipes. */
const adopted = new Map<string, UberExtension>();
// If a landmark later has to build here, its own uniforms take over the material made from a worker recipe.
uberReuse.hook = (ext) => {
  const mine = adopted.get(ext.id);
  if (!mine || mine === ext) return;
  adopted.delete(ext.id);
  for (const [k, u] of Object.entries(ext.uniforms ?? {})) if (mine.uniforms?.[k] && !shared.has(u) && !hostName(u)) mine.uniforms[k].value = u.value;
};

function unpackTex(t: Tex): THREE.Texture {
  const hit = texCache.get(t.id);
  if (hit) { t.image?.close(); return hit; }
  let out: THREE.Texture;
  if (t.bitmap) out = new THREE.Texture(t.image!);
  else if (t.canvas) {
    // A real canvas keeps three's usual upload path, including the vertical flip.
    const c = document.createElement('canvas');
    c.width = t.w; c.height = t.h;
    c.getContext('2d')!.drawImage(t.image!, 0, 0);
    t.image!.close();
    out = new THREE.CanvasTexture(c);
  } else out = new THREE.DataTexture(t.data as any, t.w, t.h);
  setProps(out, t.props);
  out.needsUpdate = true;
  out.addEventListener('dispose', () => { if (!isShedding()) texCache.delete(t.id); });
  texCache.set(t.id, out);
  return out;
}

function unval(v: Val, T: THREE.Texture[]): any {
  switch (v.k) {
    case 'v': return v.v;
    case 'm': { const o = new (THREE as any)[v.t](); o.fromArray(v.v); return o; }
    case 'a': return v.v.map((x) => unval(x, T));
    case 't': return T[v.i];
    default: return undefined;
  }
}
/** Copy newer values into live uniforms, keeping the objects materials hold. */
function sync(u: THREE.IUniform, v: Val, T: THREE.Texture[]) {
  if (v.k === 's' || v.k === 'h' || v.k === 't') return;
  const cur = u.value;
  if (v.k === 'm' && cur?.fromArray) cur.fromArray(v.v);
  else if (v.k === 'a' && Array.isArray(cur) && cur.length === v.v.length) v.v.forEach((x, i) => { const h = { value: cur[i] }; sync(h, x, T); cur[i] = h.value; });
  else if (ArrayBuffer.isView(cur) && v.k === 'v' && ArrayBuffer.isView(v.v) && (cur as any).length === (v.v as any).length) (cur as any).set(v.v);
  else u.value = unval(v, T);
}
function same(cur: any, v: Val): boolean {
  switch (v.k) {
    case 's': case 'h': case 't': return true;
    case 'm': return !!cur?.toArray && String(cur.toArray()) === String(v.v);
    case 'a': return Array.isArray(cur) && cur.length === v.v.length && v.v.every((x, i) => same(cur[i], x));
    default: return ArrayBuffer.isView(v.v) ? String(cur) === String(v.v) : cur === v.v || (cur !== cur && v.v !== v.v);
  }
}

/** Reject before creating anything. */
function check(P: Packed) {
  for (const m of P.mats) {
    if (m.k !== 'uber' || adopted.has(m.ext.id)) continue;
    const have = findUber(m.ext.id);
    for (const v of Object.values(m.uniforms ?? {})) if (v.k === 'h' && !hostUniform(v.name)) no(`unknown uniforms ${v.name}`);
    if (!have) { if (m.patched) no(`patched shader ${m.ext.id}`); continue; }
    const u = uberRecipe(have)?.[2]?.uniforms ?? {};
    for (const [k, v] of Object.entries(m.uniforms ?? {})) if (!u[k] || !same(u[k].value, v)) no(`uniform ${k} of ${m.ext.id} depends on the build`);
  }
}

function unpackMat(m: Mat, T: THREE.Texture[]): THREE.Material | null {
  switch (m.k) {
    case 'kit': return kitMaterial(m.pass);
    case 'sign': return null;
    case 'uber': {
      const id = m.ext.id, mine = adopted.get(id);
      if (mine) { for (const [k, v] of Object.entries(m.uniforms ?? {})) if (mine.uniforms?.[k]) sync(mine.uniforms[k], v, T); return findUber(id)!; }
      const have = findUber(id);
      if (have) return have;
      const ext: UberExtension = { ...m.ext };
      if (m.uniforms) ext.uniforms = Object.fromEntries(Object.entries(m.uniforms).map(([k, v]) => [k, v.k === 's' ? (landmarkUniforms as any)[v.name] : v.k === 'h' ? hostUniform(v.name)! : { value: unval(v, T) }]));
      const out = extendUber(ext);
      adopted.set(id, ext);
      setProps(out, m.props);
      Object.assign(out.userData, m.data);
      return out;
    }
    case 'flow': case 'std': {
      const hit = matCache.get(m.id);
      if (hit) return hit;
      let out: any;
      if (m.k === 'flow') out = waterFlowMaterial(m.o);
      else {
        out = new (THREE as any)[m.type]();
        for (const [k, i] of Object.entries(m.maps)) out[k] = T[i];
        if (m.patch) patchStandard(out, m.patch);
        if (m.frees) { const own = Object.values(m.maps).map((i) => T[i]); out.addEventListener('dispose', () => own.forEach((t) => t.dispose())); }
      }
      setProps(out, m.props);
      out.userData = { ...m.data };
      if (out.userData.landmarkKind) out = applyMaterialHook(out, { kind: out.userData.landmarkKind });
      out.addEventListener('dispose', () => matCache.delete(m.id));
      matCache.set(m.id, out);
      return out;
    }
  }
}

function unattr(a: Attr): any {
  const r: any = a.stride ? new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a.array, a.stride).setUsage(a.usage as any), a.size, a.offset!, a.norm)
    : a.inst !== undefined ? new THREE.InstancedBufferAttribute(a.array, a.size, a.norm, a.inst) : new THREE.BufferAttribute(a.array, a.size, a.norm);
  if (!a.stride) r.setUsage(a.usage);
  return r;
}

export function unpack(P: Packed): THREE.Object3D {
  try { check(P); } catch (e) { for (const t of P.texs) t.image?.close(); throw e; }
  const T = P.texs.map(unpackTex), M = P.mats.map((m) => unpackMat(m, T));
  const map = new Map<number, number>();
  for (const [i, spec, u] of P.rows) map.set(i, surface(u >= 0 ? { ...spec, uber: M[u]! } : spec).index);
  const G = P.geos.map((g) => {
    const out = new THREE.BufferGeometry();
    for (const k in g.attrs) out.setAttribute(k, unattr(g.attrs[k]));
    const info = g.attrs.lmInfo?.array;
    if (info) { let last = -1, to = 0; for (let i = 0; i < info.length; i += 3) { if (info[i] !== last) { last = info[i]; to = map.get(last)!; } info[i] = to; } }
    if (g.index) out.setIndex(unattr(g.index));
    out.boundingSphere = toSphere(g.sphere); out.boundingBox = toBox(g.box);
    out.setDrawRange(g.range[0], g.range[1]);
    out.groups = g.groups; out.userData = g.data;
    return out;
  });
  const node = (n: Node): THREE.Object3D => {
    let o: THREE.Object3D;
    const src = n.mat !== undefined ? P.mats[n.mat] : null;
    if (src?.k === 'sign') {
      const a = SignAtlas.create(src.signs) ?? no('no canvas for signs');
      for (const p of src.at) if (Array.isArray(p)) a.place(...p); else a.line(p);
      if (src.props) Object.assign(a.material, src.props);
      o = a.mesh();
    } else if (n.inst) {
      const im = new THREE.InstancedMesh(G[n.geo!], M[n.mat!]!, n.inst.count);
      im.instanceMatrix = unattr(n.inst.m);
      if (n.inst.c) im.instanceColor = unattr(n.inst.c);
      im.boundingSphere = toSphere(n.inst.sphere); im.boundingBox = toBox(n.inst.box);
      o = im;
    } else if (n.geo !== undefined) o = new THREE.Mesh(G[n.geo], M[n.mat!]!);
    else o = n.type === 'Group' ? new THREE.Group() : new THREE.Object3D();
    o.name = n.name;
    o.position.fromArray(n.tr, 0); o.quaternion.fromArray(n.tr, 3); o.scale.fromArray(n.tr, 7);
    o.visible = n.vis; o.castShadow = n.cast; o.receiveShadow = n.recv; o.renderOrder = n.order; o.frustumCulled = n.cull; o.layers.mask = n.layers;
    o.userData = n.data;
    if (o.userData.lmRange) setRangeSwitch(o as THREE.Mesh, o.userData.lmRange);
    if (n.nearOnly) {
      // Mirrors nearCascadeOnly in builder.ts.
      const g = (o as THREE.Mesh).geometry, { start, count } = g.drawRange;
      o.onBeforeShadow = (_r, _o, _c, cam) => { const c = cam as THREE.OrthographicCamera; if (c.isOrthographicCamera && (c.right - c.left) / 2 > 35) g.setDrawRange(0, 0); };
      o.onAfterShadow = () => g.setDrawRange(start, count);
    }
    for (const c of n.kids) o.add(node(c));
    return o;
  };
  // The cache listeners share a scope with these records.
  if (leanPack()) for (const t of P.texs) t.data = undefined;
  return node(P.root);
}
