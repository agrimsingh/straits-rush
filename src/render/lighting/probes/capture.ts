import {
  BufferAttribute, BufferGeometry, Camera, DepthTexture, DoubleSide, GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, CustomBlending, AddEquation, ConstantAlphaFactor, OneMinusConstantAlphaFactor, ZeroFactor, OneFactor, UnsignedByteType,
  Matrix3, Mesh, NoBlending, PerspectiveCamera, ShaderMaterial, UnsignedIntType, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import type { IUniform, Object3D, Scene, Texture, WebGLRenderer } from 'three';
import { setSecondaryPass } from '../shared';
import { COLS, FAR, OCT_GLSL, PAD, ROWS, TILE } from './glsl';

const FACE = 256;
const NEAR = 1.5, CLIP = 3000;
const MOVING = /^(vehicle|items|fx|traffic|crowd|pedestrian|contactshadow|recovery|weather|veg-grass)/;
const MOVING_LAYERS = new Set(['vehicles', 'fx', 'traffic', 'crowds']);

// Face bases: forward, up.
const FACES: [Vector3, Vector3][] = [
  [new Vector3(1, 0, 0), new Vector3(0, 1, 0)], [new Vector3(-1, 0, 0), new Vector3(0, 1, 0)],
  [new Vector3(0, 1, 0), new Vector3(0, 0, 1)], [new Vector3(0, -1, 0), new Vector3(0, 0, -1)],
  [new Vector3(0, 0, 1), new Vector3(0, 1, 0)], [new Vector3(0, 0, -1), new Vector3(0, 1, 0)],
];

const VERT = `out vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.,1.); }`;

const CONVERT = /* glsl */ `
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uCol, uDepth;
uniform mat3 uBasis[6];
uniform vec4 uDepthK; // projection e[10], e[14], ndc scale, ndc bias
uniform vec3 uLimit;  // x radiance scale, y 1 when depth is valid, z night
${OCT_GLSL}
vec2 wrapOct(vec2 uv) {
  vec2 p = uv * 2.0 - 1.0;
  if (abs(p.x) > 1.0) p = vec2(sign(p.x) * 2.0 - p.x, -p.y);
  if (abs(p.y) > 1.0) p = vec2(-p.x, sign(p.y) * 2.0 - p.y);
  return p * 0.5 + 0.5;
}
vec4 face(vec3 d) {
  vec3 a = abs(d);
  int i = a.x >= a.y && a.x >= a.z ? (d.x > 0.0 ? 0 : 1) : a.y >= a.z ? (d.y > 0.0 ? 2 : 3) : (d.z > 0.0 ? 4 : 5);
  vec3 v = uBasis[i] * d;
  float z = max(-v.z, 1e-4);
  vec2 uv = clamp(v.xy / z * 0.5 + 0.5, 0.5 / ${FACE}.0, 1.0 - 0.5 / ${FACE}.0);
  vec2 cell = vec2(float(i % 3), float(i / 3));
  vec2 st = (cell + uv) / vec2(3.0, 2.0);
  vec3 c = textureLod(uCol, st, 0.0).rgb;
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  float dist = ${FAR}.0;
  if (uLimit.y > 0.5) {
    float ndc = textureLod(uDepth, st, 0.0).r * uDepthK.z + uDepthK.w;
    float den = ndc + uDepthK.x;
    float vz = abs(den) > 1e-7 ? uDepthK.y / den : 1e6;
    if (vz > 0.0 && vz < ${(CLIP * 0.95).toFixed(1)}) dist = min(vz / z, ${FAR}.0);
  }
  c = max(c, 0.0) / uLimit.x;
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  if (dist < ${FAR}.0) {
    // Captured facades lack their own reflections; lift them so neighbours read in the glass.
    c *= mix(1.4, 1.2 + 1.3 * smoothstep(0.05, 0.8, y), uLimit.z);
  } else c = mix(mix(c, vec3(y), 0.2) * 0.92, c, uLimit.z);
  float l = max(c.r, max(c.g, c.b));
  float top = mix(6.0, 10.0, uLimit.z);
  if (l > top) c *= top / l;
  return vec4(srProbeEnc(c), srProbeEncD(dist));
}
void main() {
  vec2 uv = (vUv - ${PAD}) / ${1 - 2 * PAD};
  float h = 0.25 / ${(TILE * (1 - 2 * PAD)).toFixed(1)};
  vec4 s = face(srOctDec(wrapOct(uv + vec2(-h, -h)))) + face(srOctDec(wrapOct(uv + vec2(h, -h))))
         + face(srOctDec(wrapOct(uv + vec2(-h, h)))) + face(srOctDec(wrapOct(uv + vec2(h, h))));
  o = s * 0.25;
}`;

const COPY = /* glsl */ `
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uNew;
void main() { o = textureLod(uNew, vUv, 0.0); }`;

class Quad {
  readonly mat: ShaderMaterial;
  private mesh: Mesh;
  private cam = new Camera();
  constructor(frag: string, readonly u: Record<string, IUniform>) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mat = new ShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, fragmentShader: frag, uniforms: u, depthTest: false, depthWrite: false, blending: NoBlending, side: DoubleSide });
    this.mesh = new Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
  }
  draw(r: WebGLRenderer, t: WebGLRenderTarget) {
    const prev = r.getRenderTarget(), ac = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(t);
    r.render(this.mesh, this.cam);
    r.setRenderTarget(prev);
    r.autoClear = ac;
  }
}

const flat = (w: number, h: number) => new WebGLRenderTarget(w, h, { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false });

export function makeAtlas(): WebGLRenderTarget {
  const t = new WebGLRenderTarget(TILE * COLS, TILE * ROWS, { type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: true });
  t.texture.name = 'sr-probe-atlas';
  return t;
}

/** Renders the six faces around a point and stores them in one tile of the atlas. */
export class ProbeCapture {
  readonly camera = new PerspectiveCamera(90, 1, NEAR, CLIP);
  private faces: WebGLRenderTarget;
  private fresh = flat(TILE, TILE);
  private convert: Quad;
  private copy: Quad;
  private hidden: Object3D[] = [];
  private at = new Vector3();
  draws = 0;

  constructor(private atlas: WebGLRenderTarget) {
    this.camera.name = 'sr-probe-camera';
    this.faces = new WebGLRenderTarget(FACE * 3, FACE * 2, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true, generateMipmaps: false });
    this.faces.depthTexture = new DepthTexture(FACE * 3, FACE * 2, UnsignedIntType);
    const basis = FACES.map(([fw, up]) => {
      this.aim(fw, up);
      return new Matrix3().setFromMatrix4(this.camera.matrixWorldInverse);
    });
    this.convert = new Quad(CONVERT, {
      uCol: { value: this.faces.texture }, uDepth: { value: this.faces.depthTexture },
      uBasis: { value: basis }, uDepthK: { value: new Vector4() }, uLimit: { value: new Vector3(1, 1, 0) },
    });
    this.copy = new Quad(COPY, { uNew: { value: this.fresh.texture as Texture } });
    Object.assign(this.copy.mat, {
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: ConstantAlphaFactor, blendDst: OneMinusConstantAlphaFactor,
      blendEquationAlpha: AddEquation, blendSrcAlpha: OneFactor, blendDstAlpha: ZeroFactor, transparent: true,
    });
  }

  private aim(fw: Vector3, up: Vector3) {
    const c = this.camera;
    c.up.copy(up);
    c.lookAt(c.position.x + fw.x, c.position.y + fw.y, c.position.z + fw.z);
    c.updateMatrixWorld();
  }

  /** Collect moving content to leave out. */
  scan(scene: Scene) {
    this.hidden = [];
    const visit = (o: Object3D, depth: number) => {
      if (!o.visible) return;
      const u = o.userData;
      const m = o as Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
      if (u.probe === false || u.bake?.exclude || MOVING.test(o.name) || MOVING_LAYERS.has(u.perfLayer) || m.isPoints || m.isLine || m.isSprite) {
        if (u.probe !== true) { this.hidden.push(o); return; }
      }
      if (depth < 3) for (const c of o.children) visit(c, depth + 1);
    };
    for (const c of scene.children) visit(c, 0);
  }

  begin(x: number, y: number, z: number) { this.at.set(x, y, z); }

  aimAt(main: Camera, i: number) {
    const c = this.camera, [fw, up] = FACES[i]!;
    c.position.copy(this.at);
    c.layers.mask = main.layers.mask;
    this.aim(fw, up);
    return c;
  }

  face(r: WebGLRenderer, scene: Scene, main: Camera, i: number) {
    const c = this.aimAt(main, i);
    const x = (i % 3) * FACE, y = Math.floor(i / 3) * FACE;
    this.faces.viewport.set(x, y, FACE, FACE);
    this.faces.scissor.set(x, y, FACE, FACE);
    this.faces.scissorTest = true;
    const prev = r.getRenderTarget(), sh = r.shadowMap.autoUpdate, need = r.shadowMap.needsUpdate, ac = r.autoClear;
    const shown = this.hidden.filter((o) => o.visible);
    for (const o of shown) o.visible = false;
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false; r.autoClear = true;
    setSecondaryPass(true);
    const before = r.info.render.calls;
    const auto = scene.matrixWorldAutoUpdate;
    try {
      // The scene does not move between faces of one step.
      if (i % 2 === 1) scene.matrixWorldAutoUpdate = false;
      r.setRenderTarget(this.faces);
      r.render(scene, c);
      this.draws = r.info.render.calls - before;
    } finally {
      scene.matrixWorldAutoUpdate = auto;
      setSecondaryPass(false);
      for (const o of shown) o.visible = true;
      r.shadowMap.autoUpdate = sh; r.shadowMap.needsUpdate = need; r.autoClear = ac;
      r.setRenderTarget(prev);
    }
  }

  /** Store the captured faces in tile `i`. */
  finish(r: WebGLRenderer, i: number, scale: number, night: number, share = 1) {
    const e = this.camera.projectionMatrix.elements;
    const zeroToOne = !!(this.camera as Camera & { reversedDepth?: boolean }).reversedDepth || (r.coordinateSystem as number) === 2001;
    (this.convert.u.uDepthK!.value as Vector4).set(e[10]!, e[14]!, zeroToOne ? 1 : 2, zeroToOne ? 0 : -1);
    (this.convert.u.uLimit!.value as Vector3).set(scale, 1, night);
    this.convert.draw(r, this.fresh);
    this.blend(r, i, share);
  }
  /** Mix `share` of the last capture into tile `i`. */
  blend(r: WebGLRenderer, i: number, share: number) {
    this.tile(this.atlas, i % COLS, Math.floor(i / COLS));
    this.copy.mat.blendAlpha = share;
    this.copy.draw(r, this.atlas);
  }

  private tile(t: WebGLRenderTarget, cx: number, cy: number) {
    t.viewport.set(cx * TILE, cy * TILE, TILE, TILE);
    t.scissor.set(cx * TILE, cy * TILE, TILE, TILE);
    t.scissorTest = true;
  }

  dispose() {
    this.faces.depthTexture?.dispose();
    for (const t of [this.faces, this.fresh]) t.dispose();
    for (const q of [this.convert, this.copy]) q.mat.dispose();
  }
}
