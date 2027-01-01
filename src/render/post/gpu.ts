import { BufferAttribute, BufferGeometry, Mesh, NoBlending, OrthographicCamera, ShaderMaterial, WebGLRenderTarget } from 'three';
import type { IUniform, RenderTargetOptions, WebGLRenderer } from 'three';
import { VERT } from './shaders';

export type Uniforms = Record<string, IUniform>;

export function uniforms<T extends Record<string, unknown>>(v: T): { [K in keyof T]: IUniform<T[K]> } {
  const out: Uniforms = {};
  for (const k in v) out[k] = { value: v[k] };
  return out as { [K in keyof T]: IUniform<T[K]> };
}

export function pass(name: string, fragmentShader: string, u: Uniforms, defines: Record<string, string | number> = {}, vertexShader = VERT): ShaderMaterial {
  return new ShaderMaterial({ name: `post.${name}`, vertexShader, fragmentShader, uniforms: u, defines, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false });
}

export function target(name: string, w: number, h: number, o: RenderTargetOptions): WebGLRenderTarget {
  const t = new WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { depthBuffer: false, generateMipmaps: false, ...o });
  t.texture.name = `post.${name}`;
  return t;
}

export class Fullscreen {
  private geo = new BufferGeometry();
  private mesh: Mesh;
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  calls = 0;

  constructor(private renderer: WebGLRenderer) {
    this.geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, 3, 0, -1, -1, 0, 3, -1, 0]), 3));
    this.geo.setAttribute('uv', new BufferAttribute(new Float32Array([0, 2, 0, 0, 2, 0]), 2));
    this.mesh = new Mesh(this.geo);
    this.mesh.frustumCulled = false;
  }

  draw(m: ShaderMaterial, to: WebGLRenderTarget | null, face = 0, mip = 0): void {
    this.mesh.material = m;
    this.renderer.setRenderTarget(to, face, mip);
    this.renderer.render(this.mesh, this.cam);
    this.calls++;
  }

  dispose(): void { this.geo.dispose(); }
}
