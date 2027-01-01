import * as THREE from 'three';
import type { TileHandle } from '../../../core/world-types';
import { patchedClone } from './materialPatch';

/**
 * Complementary screen-door dither. The entering object keeps pixels with noise < t and
 * the leaving one keeps the rest, so every pixel covered by both stays covered.
 */
export const FADE_PARS = '\nuniform vec2 stFade;\n';
export const FADE_GLSL = `
{ float stN = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  if (stN < stFade.x || stN >= stFade.y) discard; }
`;

export function fadeRange(v: THREE.Vector2, t: number, entering: boolean) {
  return entering ? v.set(0, t) : v.set(t, 1.0001);
}

interface FadeMat { mat: THREE.Material; u: { value: THREE.Vector2 } }

/** Pools dithered variants of materials. Pooled variants also keep their programs alive. */
export class FadeMaterials {
  private free = new Map<THREE.Material, FadeMat[]>();
  constructor(private renderer?: THREE.WebGLRenderer) {}
  static supports(m: THREE.Material) {
    const a = m as any;
    if (a.isRawShaderMaterial || a.isNodeMaterial || m.transparent || m.userData?.noFade) return false;
    return !a.isShaderMaterial || /void\s+main\s*\(\s*(void)?\s*\)\s*\{/.test(a.fragmentShader);
  }
  take(src: THREE.Material): FadeMat {
    const got = this.free.get(src)?.pop();
    if (got) { sync(got.mat, src); return got; }
    const u = { value: new THREE.Vector2(0, 1) };
    const mat = patchedClone(src, 'stfade1', (s) => {
      s.uniforms.stFade = u;
      if (s.fragmentShader.includes('#include <clipping_planes_fragment>')) {
        s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>' + FADE_PARS)
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + FADE_GLSL);
      } else s.fragmentShader = FADE_PARS + s.fragmentShader.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, (x) => x + FADE_GLSL);
    }, this.renderer);
    (mat as any).dithering = (src as any).dithering;
    return { mat, u };
  }
  give(src: THREE.Material, f: FadeMat) {
    let l = this.free.get(src);
    if (!l) {
      this.free.set(src, (l = []));
      src.addEventListener('dispose', () => { for (const x of this.free.get(src) ?? []) x.mat.dispose(); this.free.delete(src); });
    }
    if (l.length >= 16) { f.mat.dispose(); return; }
    l.push(f);
  }
  /** Stand-ins for uncompiled fade variants under root, so the first crossfade doesn't compile. */
  variants(root: THREE.Object3D) {
    const g = new THREE.Group(), held: [THREE.Material, FadeMat][] = [];
    root.traverse((o: any) => {
      if (!o.isMesh || o.isSkinnedMesh || o.isBatchedMesh) return;
      for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as THREE.Material[]) {
        if (this.warmed.has(m) || !FadeMaterials.supports(m)) continue;
        this.warmed.add(m);
        const f = this.take(m); held.push([m, f]);
        const x: any = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, f.mat, 1) : new THREE.Mesh(o.geometry, f.mat);
        if (o.instanceColor) x.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
        x.receiveShadow = o.receiveShadow;
        g.add(x);
      }
    });
    return { group: held.length ? g : null, release: () => { for (const [m, f] of held) this.give(m, f); } };
  }
  private warmed = new WeakSet<THREE.Material>();
  get pooled() { let n = 0; for (const l of this.free.values()) n += l.length; return n; }
  dispose() { for (const l of this.free.values()) for (const f of l) f.mat.dispose(); this.free.clear(); }
}
function sync(dst: any, src: any) {
  if (src.color) dst.color.copy(src.color);
  if (src.emissive) { dst.emissive.copy(src.emissive); dst.emissiveIntensity = src.emissiveIntensity; }
  dst.opacity = src.opacity;
}

export interface Fader { set(t: number): void; end(): void }

/**
 * Temporarily swap in dithered materials. Meshes that can't fade keep the old object fully
 * visible and hide the new one until the swap ends.
 */
export function createFader(h: TileHandle, entering: boolean, pool: FadeMaterials): Fader {
  if (h.setFade) { h.setFade(entering ? 0 : 1, entering); return { set: (t) => h.setFade!(entering ? t : 1 - t, entering), end: () => h.setFade!(1, true) }; }
  const taken = new Map<THREE.Material, FadeMat>();
  const swapped: [THREE.Mesh, THREE.Material | THREE.Material[], boolean][] = [];
  const hidden: THREE.Object3D[] = [];
  const get = (m: THREE.Material) => { let f = taken.get(m); if (!f) taken.set(m, (f = pool.take(m))); return f.mat; };
  h.object.traverse((o: any) => {
    if (!o.material) return;
    const list: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
    if (list.every(FadeMaterials.supports)) {
      swapped.push([o, o.material, o.castShadow]);
      o.material = Array.isArray(o.material) ? o.material.map(get) : get(o.material);
      if (entering) o.castShadow = false;
    } else if (entering && o.visible) { o.visible = false; hidden.push(o); }
  });
  const f: Fader = {
    set(t) { for (const x of taken.values()) fadeRange(x.u.value, t, entering); },
    end() {
      for (const [o, m, c] of swapped) { o.material = m; o.castShadow = c; }
      for (const o of hidden) o.visible = true;
      for (const [src, x] of taken) pool.give(src, x);
      taken.clear(); swapped.length = hidden.length = 0;
    },
  };
  f.set(0);
  return f;
}
