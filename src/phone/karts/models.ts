/** Loads baked models and turns them into geometry. */
import * as THREE from 'three';
import { contextLoss } from '../../core/contextLoss';
import type { AssetLoader, WorldContext } from '../../core/world-types';
import { phoneTexture, releasePhoneTexture } from '../tex';
import { ASSET_DIR, ATLAS, DB, POSES, STRIDE, gunzip, parsePack, unlane, unlaneIndex, type DriverMeta, type MeshHead, type Meta, type Pack } from './format';
import { SPACE, type OwnMaps } from './material';

export interface Model<M extends Meta = Meta> { meta: M; pack: Pack; lods: MeshHead[]; hi?: { pack: Pack; lod: MeshHead; maps?: OwnMaps } }

export function models(pack: Pack): Model[] { return pack.head.models.map((m) => ({ meta: m.meta, pack, lods: m.lods })); }
export const readPack = async (buf: ArrayBuffer) => parsePack(await gunzip(buf));

const bytes = (p: Pack, o: number, n: number) => new Uint8Array(p.buf, p.base + o, n);
export function poses(m: Model<DriverMeta>): Float32Array {
  return new Float32Array(m.pack.buf.slice(m.pack.base + m.meta.poses, m.pack.base + m.meta.poses + POSES.length * DB.count * 28));
}

export interface Part { pack: Pack; lod: MeshHead }
/** Level 0 is the close-up mesh when loaded; 1 and 2 are the shared ones. */
export function level(m: Model, l: number): Part {
  if (l === 0 && m.hi) return m.hi;
  return { pack: m.pack, lod: m.lods[Math.min(m.lods.length - 1, Math.max(0, l - 1))] };
}

const drop = function (this: { array: unknown }) { this.array = null; };

/** Split interleaved vertices into one buffer per component type. */
function bind(g: THREE.BufferGeometry, data: Uint8Array, keep: boolean) {
  const n = data.byteLength / STRIDE, src16 = new Uint16Array(data.buffer, data.byteOffset, n * 14);
  const pos = new Int16Array(n * 4), uv = new Uint16Array(n * 2), nrm = new Int8Array(n * 4), rest = new Uint8Array(n * 12);
  const nrm8 = new Uint8Array(nrm.buffer);
  for (let i = 0; i < n; i++) {
    const s = i * 14, o = i * STRIDE;
    pos[i * 4] = src16[s]; pos[i * 4 + 1] = src16[s + 1]; pos[i * 4 + 2] = src16[s + 2]; pos[i * 4 + 3] = src16[s + 3];
    uv[i * 2] = src16[s + 8]; uv[i * 2 + 1] = src16[s + 9];
    for (let k = 0; k < 4; k++) { nrm8[i * 4 + k] = data[o + 8 + k]; rest[i * 12 + k] = data[o + 12 + k]; }
    for (let k = 0; k < 8; k++) rest[i * 12 + 4 + k] = data[o + 20 + k];
  }
  const ib = new THREE.InterleavedBuffer(rest, 12);
  const own = [new THREE.BufferAttribute(pos, 4), new THREE.BufferAttribute(uv, 2, true), new THREE.BufferAttribute(nrm, 4, true)];
  g.setAttribute('aPos', own[0]); g.setAttribute('aUv', own[1]); g.setAttribute('aNrm', own[2]);
  g.setAttribute('aCol', new THREE.InterleavedBufferAttribute(ib, 4, 0, true));
  g.setAttribute('aSrf', new THREE.InterleavedBufferAttribute(ib, 4, 4, true));
  g.setAttribute('aSkin', new THREE.InterleavedBufferAttribute(ib, 4, 8, true));
  // CPU copies go once uploaded.
  if (!keep) { for (const a of own) a.onUpload(drop as never); ib.onUpload(drop as never); }
}
function setIndex(g: THREE.BufferGeometry, idx: Uint16Array, keep: boolean) {
  const a = new THREE.BufferAttribute(idx, 1);
  if (!keep) a.onUpload(drop as never);
  g.setIndex(a);
}

/** Merge parts into one skinned geometry in shared kart space. Deployable triangles go last. */
export function mergeGeometry(parts: Part[], keep = !contextLoss.canRelease): THREE.BufferGeometry {
  let nv = 0, ni = 0, ns = 0;
  for (const p of parts) { nv += p.lod.verts; ni += p.lod.indices; ns += p.lod.stowed; }
  const data = new Uint8Array(nv * STRIDE), q = new Int16Array(data.buffer), idx = new Uint16Array(ni);
  let v = 0, a = 0, b = ns;
  for (const { pack, lod } of parts) {
    unlane(bytes(pack, lod.v, lod.verts * STRIDE), lod.verts, STRIDE, data, v * STRIDE);
    const k = (lod.scale / SPACE), o = lod.origin.map((x) => (x / SPACE) * 32767);
    for (let i = v * 14, e = (v + lod.verts) * 14; i < e; i += 14) { q[i] = q[i] * k + o[0]; q[i + 1] = q[i + 1] * k + o[1]; q[i + 2] = q[i + 2] * k + o[2]; }
    const I = unlaneIndex(bytes(pack, lod.i, lod.indices * 2), lod.indices, new Uint16Array(lod.indices), 0, v);
    idx.set(I.subarray(0, lod.stowed), a); a += lod.stowed;
    idx.set(I.subarray(lod.stowed), b); b += lod.indices - lod.stowed;
    v += lod.verts;
  }
  const g = new THREE.BufferGeometry();
  bind(g, data, keep); setIndex(g, idx, keep);
  g.userData.stowed = ns; g.userData.total = ni;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0.2), 2.4);
  return g;
}

export function itemGeometry(p: Part): THREE.BufferGeometry {
  const { pack, lod } = p, g = new THREE.BufferGeometry();
  const keep = !contextLoss.canRelease;
  bind(g, unlane(bytes(pack, lod.v, lod.verts * STRIDE), lod.verts, STRIDE), keep);
  setIndex(g, unlaneIndex(bytes(pack, lod.i, lod.indices * 2), lod.indices), keep);
  if (lod.morph !== undefined) {
    const m = new THREE.BufferAttribute(new Int16Array(unlane(bytes(pack, lod.morph, lod.verts * 8), lod.verts, 8).buffer), 4, false);
    if (!keep) m.onUpload(drop as never);
    g.setAttribute('aMorph', m);
  }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), lod.scale * 1.8);
  return g;
}

/** Models and atlas held for one race. */
export class Library {
  private cache = new Map<string, Promise<Model[] | null>>();
  atlas: THREE.Texture | null = null;
  private held: string[] = [];
  constructor(private ctx: Pick<WorldContext, 'assets' | 'renderer'>) {}

  load(name: string): Promise<Model[] | null> {
    let p = this.cache.get(name);
    if (!p) {
      const path = `${ASSET_DIR}${name}.bin`, A: AssetLoader = this.ctx.assets;
      p = A.binary(path).then(readPack).then(models).catch((e) => { console.warn(`[karts] ${name}: ${e?.message ?? e}`); return null; }).finally(() => A.release(path));
      this.cache.set(name, p);
    }
    return p;
  }
  private async tex(path: string, srgb: boolean) {
    const t = await phoneTexture(this.ctx, path, { srgb, maxSize: 1024 });
    this.held.push(path);
    return t;
  }
  private async maps(name: string): Promise<OwnMaps | null> {
    try { const [col, srf] = await Promise.all([this.tex(`${ASSET_DIR}own/${name}-col.ktx2`, true), this.tex(`${ASSET_DIR}own/${name}-srf.ktx2`, false)]); return { col, srf }; }
    catch (e) { console.warn(`[karts] ${name} maps`, e); return null; }
  }
  async model<M extends Meta>(name: string, hi = false): Promise<Model<M> | null> {
    const [lo, top] = await Promise.all([this.load(name), hi ? this.load(`${name}-hi`) : null]);
    const m = lo?.[0];
    if (!m) return null;
    const t = top?.[0];
    if (!t) return m as Model<M>;
    if (!t.lods[0].own) return { ...m, hi: { pack: t.pack, lod: t.lods[0] } } as Model<M>;
    const maps = await this.maps(name);
    // Without its maps the close-up mesh cannot be drawn.
    return (maps ? { ...m, hi: { pack: t.pack, lod: t.lods[0], maps } } : m) as Model<M>;
  }
  async loadAtlas(): Promise<THREE.Texture | null> {
    try { this.atlas = await phoneTexture(this.ctx, ATLAS, { srgb: true, maxSize: 2048 }); } catch (e) { console.warn('[karts] atlas', e); }
    return this.atlas;
  }
  /** Drop decoded sources once geometry is built. */
  trim() { this.cache.clear(); }
  dispose() {
    this.cache.clear();
    if (this.atlas) releasePhoneTexture(this.ctx, ATLAS);
    for (const p of this.held) releasePhoneTexture(this.ctx, p);
    this.held = [];
    this.atlas = null;
  }
}
