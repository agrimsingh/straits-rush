import * as THREE from 'three';

/** Marks a target so materials draw into it with the same programs as onto the canvas. */
export function likeCanvas<T extends THREE.WebGLRenderTarget>(t: T): T {
  (t as T & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  t.texture.colorSpace = THREE.SRGBColorSpace;
  if (t.texture.format === THREE.RGBAFormat) t.texture.internalFormat = 'RGBA8';
  return t;
}

/** A depth-only style target: 16-bit depth beside the smallest colour attachment. */
export function depthTarget(size: number, compare: boolean): THREE.WebGLRenderTarget {
  const d = new THREE.DepthTexture(size, size, THREE.UnsignedShortType);
  if (compare) { d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; }
  else d.minFilter = d.magFilter = THREE.NearestFilter;
  return likeCanvas(new THREE.WebGLRenderTarget(size, size, { depthTexture: d, depthBuffer: true, format: THREE.RedFormat, generateMipmaps: false }));
}

export function dropTarget(t: THREE.WebGLRenderTarget) { t.depthTexture?.dispose(); t.dispose(); }

export const screenMaterial = (name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, o: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({
    name, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', ...o,
  });

/** Draws full-screen passes. */
export class ScreenPass {
  private quad: THREE.Mesh;
  private cam = new THREE.Camera();
  constructor(private r: THREE.WebGLRenderer) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g);
    this.quad.frustumCulled = false;
  }
  draw(m: THREE.Material, t: THREE.WebGLRenderTarget | null) {
    const auto = this.r.autoClear;
    this.r.autoClear = false;
    this.quad.material = m;
    this.r.setRenderTarget(t);
    this.r.render(this.quad, this.cam);
    this.r.autoClear = auto;
  }
  dispose() { this.quad.geometry.dispose(); }
}

export interface Caster { o: THREE.Object3D; c: THREE.Vector3; r: number; cost: number; mat: string }

/** Static opaque meshes below `roots`. */
export function collectCasters(roots: THREE.Object3D[], skip: (o: THREE.Object3D) => boolean): Caster[] {
  const out: Caster[] = [], sph = new THREE.Sphere();
  const visit = (o: THREE.Object3D) => {
    if (skip(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
      if (mat && !(mat.transparent && !mat.depthWrite) && mat.depthWrite !== false) {
        const g = m.geometry;
        if (!g.boundingSphere) { try { g.computeBoundingSphere(); } catch { /* no cpu copy */ } }
        if (g.boundingSphere && Number.isFinite(g.boundingSphere.radius)) {
          m.updateWorldMatrix(true, false);
          sph.copy(g.boundingSphere).applyMatrix4(m.matrixWorld);
          const ig = g as THREE.InstancedBufferGeometry;
          const n = (g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3;
          out.push({ o: m, c: sph.center.clone(), r: sph.radius, mat: mat.name || o.name, cost: n * (ig.isInstancedBufferGeometry ? Math.min(ig.instanceCount, 1e5) : 1) + 2000 });
        }
      }
    }
    for (const c of o.children) visit(c);
  };
  for (const r of roots) visit(r);
  return out;
}

/** Draws only the given objects of a scene into a target. */
export class OnlyDraw {
  private keep = new Set<THREE.Object3D>();
  private shown: THREE.Object3D[] = [];
  private was: boolean[] = [];

  draw(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, t: THREE.WebGLRenderTarget, objs: readonly THREE.Object3D[], clear: boolean) {
    const keep = this.keep;
    for (let i = 0; i < objs.length; i++) for (let o: THREE.Object3D | null = objs[i]; o && o !== scene && !keep.has(o); o = o.parent) keep.add(o);
    this.mask(scene);
    const prev = r.getRenderTarget(), auto = r.autoClear, bg = scene.background, mu = scene.matrixWorldAutoUpdate;
    try {
      scene.background = null; scene.matrixWorldAutoUpdate = false;
      r.setRenderTarget(t);
      r.autoClear = false;
      if (clear) r.clear(false, true, false);
      if (objs.length) r.render(scene, cam);
    } finally {
      r.setRenderTarget(prev); r.autoClear = auto; scene.background = bg; scene.matrixWorldAutoUpdate = mu;
      for (let i = 0; i < this.shown.length; i++) this.shown[i].visible = this.was[i];
      this.shown.length = this.was.length = 0; keep.clear();
    }
  }

  private mask(o: THREE.Object3D) {
    for (const c of o.children) {
      if ((c as THREE.Light).isLight) continue;
      const on = this.keep.has(c);
      if (c.visible !== on) { this.shown.push(c); this.was.push(c.visible); c.visible = on; }
      if (on && c.children.length) this.mask(c);
    }
  }
}
