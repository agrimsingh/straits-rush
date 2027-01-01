/** Selection and de-duplication of shader variants. No GPU access. */
import type { BufferGeometry, Light, Material, Object3D } from 'three';
import type { PrewarmPass } from './index';

export interface Drawable extends Object3D {
  geometry: BufferGeometry;
  material: Material | Material[];
  isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean;
  isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean;
  instanceColor?: unknown; morphTexture?: unknown; _colorsTexture?: unknown;
  customDepthMaterial?: Material; customDistanceMaterial?: Material;
}

export type ShadowKind = 'depth' | 'distance';
export interface Variant { object: Drawable; material: Material; shadow: ShadowKind | null; key: string; auto?: boolean; pass?: PrewarmPass }

export const isDrawable = (o: Object3D): o is Drawable => {
  const d = o as Drawable;
  return !!(d.isMesh || d.isPoints || d.isLine || d.isSprite) && !!d.geometry && !!d.material;
};

/** The object-side flags that make three pick another program for the same material. */
export function objectFlags(o: Drawable, m: Material): number {
  const g = o.geometry, a = g.attributes, ma = g.morphAttributes, mm = m as Material & { normalMap?: unknown; anisotropy?: number };
  let f = 0;
  if (o.isInstancedMesh) f |= 1 | (o.instanceColor != null ? 2 : 0) | (o.morphTexture != null ? 4 : 0);
  if (o.isSkinnedMesh) f |= 8;
  if (o.isBatchedMesh) f |= 16 | (o._colorsTexture != null ? 32 : 0);
  if (m.vertexColors && a.color?.itemSize === 4) f |= 64;
  if (a.tangent && (mm.normalMap || (mm.anisotropy ?? 0) > 0)) f |= 128;
  if (ma.position) f |= 256 | (ma.position.length << 12);
  if (ma.normal) f |= 512;
  if (ma.color) f |= 1024;
  return f;
}

/** Same flags, read back from three's per-material properties. */
export function propsFlags(p: any): number {
  return (p.instancing ? 1 : 0) | (p.instancingColor ? 2 : 0) | (p.instancingMorph ? 4 : 0) | (p.skinning ? 8 : 0) |
    (p.batching ? 16 : 0) | (p.batchingColor ? 32 : 0) | (p.vertexAlphas ? 64 : 0) | (p.vertexTangents ? 128 : 0) |
    (p.morphTargets ? 256 : 0) | ((p.morphTargets && p.morphTargetsCount) ? p.morphTargetsCount << 12 : 0) | (p.morphNormals ? 512 : 0) | (p.morphColors ? 1024 : 0);
}

/** Identity of the depth variant three's shadow pass would use. */
export function shadowKey(o: Drawable, m: Material, kind: ShadowKind, localClipping: boolean): string {
  const x = m as any, custom = kind === 'distance' ? o.customDistanceMaterial : o.customDepthMaterial;
  const alpha = (x.alphaToCoverage ? 0.5 : x.alphaTest) > 0;
  const maps = (x.map ? 'm' + x.map.channel : '') + (x.alphaMap ? 'a' + x.alphaMap.channel : '') + (x.displacementMap ? 'd' + x.displacementMap.channel : '');
  const clip = localClipping && x.clipShadows && x.clippingPlanes?.length ? `c${x.clippingPlanes.length}${x.clipIntersection ? 'i' : ''}` : '';
  const side = x.shadowSide ?? (x.side === 2 ? 2 : 1 - x.side);
  return `${kind}:${custom ? custom.id + '.' + custom.version : 0}:${objectFlags(o, PLAIN)}:${maps}:${alpha ? 1 : 0}:${clip}:${side}:${o.geometry.attributes.position ? '' : 'n'}`;
}
const PLAIN = { vertexColors: false } as unknown as Material;

export interface CollectOptions {
  hidden: boolean;
  shadows: ShadowKind[];
  vsm?: boolean;
  localClipping?: boolean;
  /** Return false to skip an object (e.g. already in view). */
  accept?: (o: Drawable, shown: boolean) => boolean;
  /** Skip the subtree rooted here. */
  skip?: (o: Object3D) => boolean;
}

export function collectVariants(root: Object3D, opt: CollectOptions, out: Variant[] = [], seen = new Set<string>()): Variant[] {
  const stack: Object3D[] = [root], vis: boolean[] = [true];
  while (stack.length) {
    const o = stack.pop()!, shown = vis.pop()! && o.visible;
    if (o.userData?.noPrewarm || (!shown && !opt.hidden) || opt.skip?.(o)) continue;
    if (isDrawable(o) && (!opt.accept || opt.accept(o, shown))) {
      let mats = Array.isArray(o.material) ? o.material : [o.material];
      const alt = o.userData?.prewarmMaterials as Material[] | undefined;
      if (Array.isArray(alt) && alt.length) mats = [...mats, ...alt.filter((m) => m?.isMaterial)];
      for (const m of mats) {
        if (!m || m.visible === false || (m as any).isNodeMaterial) continue;
        const key = `${m.id}.${m.version}/${objectFlags(o, m)}`;
        if (!seen.has(key)) { seen.add(key); out.push({ object: o, material: m, shadow: null, key }); }
        if (opt.shadows.length && (o.castShadow || (opt.vsm && o.receiveShadow)) && !o.isSprite) {
          for (const k of opt.shadows) {
            const sk = shadowKey(o, m, k, !!opt.localClipping);
            if (!seen.has(sk)) { seen.add(sk); out.push({ object: o, material: m, shadow: k, key: sk }); }
          }
        }
      }
    }
    const ch = o.children;
    for (let i = ch.length - 1; i >= 0; i--) { stack.push(ch[i]); vis.push(shown); }
  }
  return out;
}

export function shadowKinds(lights: Light[]): ShadowKind[] {
  const k = new Set<ShadowKind>();
  for (const l of lights) if (l.castShadow) k.add((l as any).isPointLight ? 'distance' : 'depth');
  return [...k];
}

function materialSig(o: Drawable): number {
  const m = o.material as any;
  if (!Array.isArray(m)) return m.id * 4099 + m.version;
  let s = 0;
  for (let i = 0; i < m.length; i++) if (m[i]) s = (s * 31 + m[i].id * 4099 + m[i].version) % 1e12;
  return s;
}

/** Incremental depth-first walk that reports subtrees not seen before. */
export class SceneScanner {
  private seen = new WeakSet<Object3D>();
  private sigs = new WeakMap<Object3D, number>();
  private stack: Object3D[] = [];
  constructor(private root: Object3D) {}

  mark(o: Object3D) {
    const st = [o];
    while (st.length) { const n = st.pop()!; this.seen.add(n); if (isDrawable(n)) this.sigs.set(n, materialSig(n)); for (const c of n.children) st.push(c); }
  }

  claim(o: Object3D): boolean {
    if (this.seen.has(o) || o.userData?.noPrewarm) return false;
    this.mark(o); return true;
  }

  /** Visit up to `budget` known nodes. New subtrees are reported once and marked. */
  step(budget: number, found: (o: Object3D) => void) {
    if (!this.stack.length) { this.seen.add(this.root); for (const c of this.root.children) this.stack.push(c); }
    while (budget-- > 0 && this.stack.length) {
      const o = this.stack.pop()!;
      if (!o.parent || o.userData?.noPrewarm) continue;
      if (this.claim(o)) { found(o); continue; }
      if (isDrawable(o)) {
        // Materials swapped in or revised later (streamed textures, LOD swaps).
        const sig = materialSig(o);
        if (sig !== this.sigs.get(o)) { this.sigs.set(o, sig); found(o); }
      }
      const ch = o.children;
      for (let i = 0; i < ch.length; i++) this.stack.push(ch[i]);
    }
  }
}
