import { BufferAttribute, BufferGeometry, Camera, DoubleSide, GLSL3, HalfFloatType, LinearFilter, Mesh, NoBlending, RepeatWrapping, RGBAFormat, ShaderMaterial, ClampToEdgeWrapping, WebGLRenderTarget } from 'three';
import type { IUniform, WebGLRenderer } from 'three';

let tri: BufferGeometry | null = null;
const cam = new Camera();

export function fullscreenGeometry(): BufferGeometry {
  if (!tri) {
    tri = new BufferGeometry();
    tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  }
  return tri;
}

export const PASS_VERT = /* glsl */ `
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** A full-screen GLSL3 pass. */
export class Pass<U extends Record<string, IUniform>> {
  readonly material: ShaderMaterial;
  readonly uniforms: U;
  private mesh: Mesh;
  constructor(fragmentShader: string, uniforms: U) {
    this.uniforms = uniforms;
    this.material = new ShaderMaterial({
      glslVersion: GLSL3, vertexShader: PASS_VERT, fragmentShader, uniforms,
      depthTest: false, depthWrite: false, blending: NoBlending, side: DoubleSide,
    });
    this.mesh = new Mesh(fullscreenGeometry(), this.material);
    this.mesh.frustumCulled = false;
  }
  render(r: WebGLRenderer, target: WebGLRenderTarget, layer = 0): void {
    const prev = r.getRenderTarget();
    const face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    const ac = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(target, layer);
    r.render(this.mesh, cam);
    r.setRenderTarget(prev, face, mip);
    r.autoClear = ac;
  }
  dispose(): void { this.material.dispose(); }
}

export function domeTarget(w: number, h: number, count = 1): WebGLRenderTarget {
  const t = new WebGLRenderTarget(w, h, {
    type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter,
    depthBuffer: false, generateMipmaps: false, wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping, count,
  });
  for (const tex of t.textures) { tex.wrapS = RepeatWrapping; tex.wrapT = ClampToEdgeWrapping; }
  return t;
}

/** Upper-hemisphere dome mapping with extra resolution near the horizon. */
export const DOME_GLSL = /* glsl */ `
vec2 srDomeUv(vec3 d) {
  float u = atan(d.x, -d.z) * 0.15915494 + 0.5;
  float e = asin(clamp(d.y, 0.0, 1.0)) * 0.63661977;
  return vec2(u, pow(e, 0.75));
}
vec3 srDomeDir(vec2 uv) {
  float a = (uv.x - 0.5) * 6.2831853;
  float e = pow(uv.y, 1.3333333) * 1.5707963;
  return vec3(sin(a) * cos(e), sin(e), -cos(a) * cos(e));
}`;
