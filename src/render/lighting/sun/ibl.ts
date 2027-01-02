import { BufferAttribute, BufferGeometry, Camera, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, Mesh, NoBlending, PMREMGenerator, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import type { Texture, WebGLCubeRenderTarget, WebGLRenderer } from 'three';

const SAMPLES = 32;
interface CubeGen { render(target: WebGLCubeRenderTarget, lod: number, material: ShaderMaterial): void }
interface GenInternals {
  _ggxMaterial?: ShaderMaterial | null;
  _integrationMaterial?: ShaderMaterial | null;
  _cubeMapGenerator?: CubeGen;
}
type Job = () => void;

export interface DomeSource { texture: Texture; glsl: string; version: number; waiting?: boolean; hdri?: { weight: number; gain: number[]; desat: number; fill: number; gloss: number; ground: number[]; urban: number[] } }

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.,1.); }`;
const frag = (dome: string | null) => /* glsl */ `
varying vec2 vUv;
uniform sampler2D uDome;
uniform vec3 uSky, uHor, uGround, uGain, uUrban;
uniform vec2 uDusk; // x sky gain, y desaturation
${dome ?? ''}
void main() {
  float phi = (vUv.x - 0.5) * 6.2831853, th = (vUv.y - 0.5) * 3.14159265;
  vec3 d = vec3(cos(phi) * cos(th), sin(th), sin(phi) * cos(th));
  vec3 up = normalize(vec3(d.x, max(d.y, 0.02), d.z));
  ${dome ? 'vec3 sky = textureLod(uDome, srDomeUv(up), 0.0).rgb;' : 'vec3 sky = mix(uHor, uSky, sqrt(up.y));'}
  // soft shoulder keeps the solar aureole from doubling the direct light
  float l = dot(sky, vec3(0.2126, 0.7152, 0.0722));
  float ref = max(dot(uSky, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  if (l > ref * 3.0) sky *= (ref * 3.0 + (l - ref * 3.0) * 0.3) / l;
  if (uDusk.y > 0.0) {
    float sl = dot(sky, vec3(0.2126, 0.7152, 0.0722));
    sky = mix(sky, vec3(sl), uDusk.y) * uDusk.x;
  }
  // urban band around the horizon, then ground
  vec3 c = mix(sky, uUrban, (1.0 - smoothstep(0.0, 0.16, d.y)) * 0.6);
  c = mix(uGround, c, smoothstep(-0.12, 0.06, d.y));
  gl_FragColor = vec4(c * uGain, 1.0);
}`;

// Shapes diffuse fill inside the prefiltered mips, so materials pay nothing for it per pixel.
const SHAPE_OUT = 'gl_FragColor = vec4( prefilteredColor / totalWeight, 1.0 );';
const SHAPE = /* glsl */ `
uniform vec4 srShape; // x neutralise, y gain away from the sun, z loss toward it, w loss underneath
uniform vec4 srSun; // xz horizontal sun direction, w ground bounce added to walls
vec3 srShapeFill(vec3 c, vec3 n) {
  if (srShape == vec4(0.0) && srSun.w == 0.0) return c;
  float k = smoothstep(0.3, 0.9, roughness);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, l * vec3(1.0, 1.0, 1.01), srShape.x * k);
  float side = dot(n.xz, srSun.xz);
  float g = 1.0 + srShape.y * max(-side, 0.0) - srShape.z * max(side, 0.0) + srSun.w * (1.0 - abs(n.y));
  g *= 1.0 - srShape.w * smoothstep(0.2, 0.9, -n.y);
  return c * mix(1.0, g, k);
}
`;

export class SkyIbl {
  private gen: PMREMGenerator;
  private equi: WebGLRenderTarget;
  private front: WebGLCubeRenderTarget | null = null;
  private back: WebGLCubeRenderTarget | null = null;
  private mesh: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  private cam = new Camera();
  private src: DomeSource | null | undefined = undefined;
  private jobs: Job[] = [];
  private queueing = false;
  private canSlice = false;
  readonly u = {
    uDome: { value: null as Texture | null }, uSky: { value: new Vector3() }, uHor: { value: new Vector3() },
    uGround: { value: new Vector3() }, uGain: { value: new Vector3(1, 1, 1) }, uUrban: { value: new Vector3() },
    uDusk: { value: new Vector2(1, 0) },
  };
  /** Daylight shaping of the rough mips; see SHAPE. */
  readonly shape = { srShape: { value: new Vector4() }, srSun: { value: new Vector4() } };
  count = 0;

  constructor(private r: WebGLRenderer) {
    this.gen = new PMREMGenerator(r);
    this.equi = new WebGLRenderTarget(512, 256, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    this.equi.texture.mapping = EquirectangularReflectionMapping;
  }

  get texture(): Texture | null { return this.front?.texture ?? null; }
  get busy(): boolean { return this.jobs.length > 0; }

  private capture(src: DomeSource | null) {
    if (src !== this.src || !this.mesh) {
      this.disposeMesh();
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
      this.mesh = new Mesh(g, new ShaderMaterial({ vertexShader: VERT, fragmentShader: frag(src?.glsl ?? null), uniforms: this.u, depthTest: false, depthWrite: false, blending: NoBlending }));
      this.mesh.frustumCulled = false;
      this.src = src;
      this.u.uDome.value = src?.texture ?? null;
    }
    const prev = this.r.getRenderTarget(), face = this.r.getActiveCubeFace(), mip = this.r.getActiveMipmapLevel();
    this.r.setRenderTarget(this.equi);
    this.r.render(this.mesh, this.cam);
    this.r.setRenderTarget(prev, face, mip);
  }

  /** Build the whole PMREM now. Targets are reused, so nothing is reallocated or recompiled. */
  render(src: DomeSource | null): Texture {
    this.jobs = [];
    this.capture(src);
    const first = !this.front;
    if (first) this.economiseEarly();
    this.front = this.gen.fromEquirectangular(this.equi.texture, this.front);
    if (first && (this.canSlice || this.economise())) this.back = this.gen.fromEquirectangular(this.equi.texture, null);
    this.count++;
    return this.front.texture;
  }

  /** Start building into the back buffer; `step` finishes it over several frames. */
  begin(src: DomeSource | null): void {
    if (!this.canSlice || !this.back) { this.render(src); return; }
    this.capture(src);
    this.queueing = true;
    try { this.gen.fromEquirectangular(this.equi.texture, this.back); } finally { this.queueing = false; }
    this.count++;
  }

  /** Run one slice. Returns true when a new map is ready. */
  step(): boolean {
    // two slices of work per frame keeps the whole refresh under ~0.1 s
    for (let i = 0; i < 2; i++) this.jobs.shift()?.();
    if (this.jobs.length) return false;
    [this.front, this.back] = [this.back, this.front];
    return true;
  }

  /** Patch the filters before their first use, so the first map is shaped and no stock program is built. */
  private economiseEarly(): void {
    const g = this.gen as unknown as GenInternals, cg = g._cubeMapGenerator;
    if (!cg) return;
    const render = cg.render;
    cg.render = (target, lod, mat) => {
      if (mat !== g._ggxMaterial) { render.call(cg, target, lod, mat); return; }
      cg.render = render;
      this.economise();
      cg.render(target, lod, mat);
    };
  }

  /**
   * three filters with 256 GGX taps and integrates 768 texels for rough mips. A sky dome
   * without a sun disc is smooth, so far fewer taps from coarser mips look the same.
   */
  private economise(): boolean {
    const g = this.gen as unknown as GenInternals;
    const m = g._ggxMaterial, cg = g._cubeMapGenerator;
    const tag = '#define GGX_SAMPLES 256u';
    if (!m || !cg || !m.fragmentShader.includes(tag) || !m.uniforms.lodBias) return false;
    m.fragmentShader = m.fragmentShader.replace(tag, `#define GGX_SAMPLES ${SAMPLES}u`);
    m.needsUpdate = true;
    const integ = g._integrationMaterial;
    for (const mat of [m, integ]) {
      if (!mat?.fragmentShader.includes(SHAPE_OUT)) continue;
      Object.assign(mat.uniforms, this.shape);
      mat.fragmentShader = mat.fragmentShader.replace('void main()', SHAPE + 'void main()').replace(SHAPE_OUT, 'gl_FragColor = vec4( srShapeFill( prefilteredColor / totalWeight, N ), 1.0 );');
      mat.needsUpdate = true;
    }
    if (integ?.uniforms.sourceSize) integ.uniforms.sourceSize.value = 8;
    const extra = 0.5 * Math.log2(256 / SAMPLES);
    const render = cg.render.bind(cg);
    cg.render = (target, lod, mat) => {
      const vals = Object.entries(mat.uniforms).map(([k, v]) => [k, k in this.shape ? v.value.clone() : v.value] as const);
      const job = () => {
        for (const [k, v] of vals) mat.uniforms[k]!.value = v;
        if (mat === m && mat.uniforms.roughness!.value > 0) mat.uniforms.lodBias!.value += extra;
        if (mat === integ) mat.uniforms.sourceLod!.value += 1;
        render(target, lod, mat);
      };
      if (this.queueing) this.jobs.push(job); else job();
    };
    this.canSlice = true;
    return true;
  }

  private disposeMesh() { this.mesh?.geometry.dispose(); this.mesh?.material.dispose(); this.mesh = null; }
  dispose() { this.disposeMesh(); this.equi.dispose(); this.front?.dispose(); this.back?.dispose(); this.gen.dispose(); }
}
