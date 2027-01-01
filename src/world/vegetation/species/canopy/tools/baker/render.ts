// Orthographic G-buffer renderer for one spray.
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, FloatType, GLSL3, Mesh, NearestFilter, OrthographicCamera,
  RawShaderMaterial, RGBAFormat, Scene, UnsignedByteType, Vector3, WebGLRenderTarget, WebGLRenderer,
} from 'three';
import { STRIDE, type Mesh3 } from './leaves';

const vert = /* glsl */ `
precision highp float;
in vec3 position; in vec3 normal; in vec2 uv; in vec3 col; in vec4 misc; in float leafW;
uniform mat4 projectionMatrix; uniform mat4 modelViewMatrix;
uniform vec2 zfit;
out vec3 vN; out vec2 vUv; out vec3 vC; out vec4 vM; out float vW; out float vZ;
void main(){
  vN = normal; vUv = uv; vC = col; vM = misc; vW = leafW; vZ = (position.z - zfit.x) * zfit.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const frag = /* glsl */ `
precision highp float;
in vec3 vN; in vec2 vUv; in vec3 vC; in vec4 vM; in float vW; in float vZ;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
vec3 enc(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-0.055, step(0.0031308, c)); }
void main(){
  vec3 N = normalize(vN); vec3 c = vC; float tr = vM.x;
  // Build a tangent frame from derivatives so vein relief follows the blade.
  if (vM.y > 0.5) {
    bool under = N.z < 0.0;
    if (under) { N = -N; c = mix(c, vec3(dot(c, vec3(.3,.6,.1))), 0.25) * 1.18; }
    float s = abs(vUv.x), t = vUv.y, seed = vM.w * 91.0;
    float n1 = vn(vec2(vUv.x * 2.5 + seed, t * 5.0)), n2 = vn(vec2(vUv.x * 9.0 + seed, t * 18.0));
    c *= 0.86 + 0.2 * n1 + 0.1 * n2;
    c *= mix(vec3(0.92, 0.95, 1.0), vec3(1.1, 1.05, 0.95), t * 0.7 + s * 0.3);
    if (vM.z > 0.0) {
      float ribW = mix(0.09, 0.025, t) * clamp(0.4 / max(vW, 0.05), 0.7, 3.0);
      float rib = 1.0 - smoothstep(ribW * 0.5, ribW + fwidth(vUv.x), s);
      float k = (t - s * 0.55 * vW - s * s * 0.25 * vW) * vM.z;
      float f = fract(k), wd = fwidth(k);
      float vein = (1.0 - smoothstep(0.03, 0.1 + wd * 0.5, min(f, 1.0 - f))) * (1.0 - s * 0.6) * clamp(1.0 - wd * 2.0, 0.0, 1.0);
      rib *= clamp(1.5 - fwidth(vUv.x) * 4.0, 0.0, 1.0);
      c = mix(c, c * vec3(1.7, 1.45, 1.1) + 0.004, rib * 0.6);
      c = mix(c, c * vec3(1.3, 1.2, 1.0), vein * 0.5);
      float bump = (sin(k * 6.2832) * 0.16) * clamp(1.0 - wd * 2.5, 0.0, 1.0);
      vec3 g = vec3(dFdx(vUv.y), dFdy(vUv.y), 0.0);
      vec3 gs = vec3(dFdx(vUv.x), dFdy(vUv.x), 0.0);
      if (dot(g, g) > 1e-12) N = normalize(N + normalize(g) * bump + normalize(gs + 1e-9) * (n2 - 0.5) * 0.12);
      tr *= 1.0 - rib * 0.6 - vein * 0.3;
      // sparse blemishes
      float bl = step(0.9, vM.w) * smoothstep(0.72, 0.85, vn(vec2(vUv.x * 5.0, t * 9.0) + seed));
      c = mix(c, vec3(0.09, 0.06, 0.02), bl * 0.6);
    }
    tr *= 0.85 + 0.3 * n1;
  } else if (N.z < 0.0) N.z = -N.z;
  o0 = vec4(enc(clamp(c, 0.0, 1.0)), 1.0);
  o1 = vec4(N.xy * 0.5 + 0.5, clamp(tr, 0.0, 1.0), 1.0);
  o2 = vec4(vZ, 0.0, 0.0, 1.0);
}`;

export function createBaker() {
  const renderer = new WebGLRenderer({ antialias: false });
  renderer.setClearColor(new Color(0, 0, 0), 0);
  const mat = new RawShaderMaterial({ vertexShader: vert, fragmentShader: frag, glslVersion: GLSL3, side: DoubleSide, uniforms: { zfit: { value: [0, 1] } } });
  const scene = new Scene();
  return (m: Mesh3, w: number, h: number, box: [number, number, number, number]) => {
    const n = m.n, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 3), M = new Float32Array(n * 4), Wd = new Float32Array(n);
    let z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE, v = m.v;
      P.set(v.slice(o, o + 3), i * 3); N.set(v.slice(o + 3, o + 6), i * 3); U.set(v.slice(o + 6, o + 8), i * 2);
      C.set(v.slice(o + 8, o + 11), i * 3); M.set(v.slice(o + 11, o + 15), i * 4); Wd[i] = v[o + 15];
      z0 = Math.min(z0, v[o + 2]); z1 = Math.max(z1, v[o + 2]);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(N, 3));
    g.setAttribute('uv', new BufferAttribute(U, 2)); g.setAttribute('col', new BufferAttribute(C, 3));
    g.setAttribute('misc', new BufferAttribute(M, 4)); g.setAttribute('leafW', new BufferAttribute(Wd, 1));
    g.setIndex(new BufferAttribute(Uint32Array.from(m.i), 1));
    const mesh = new Mesh(g, mat); mesh.frustumCulled = false; scene.add(mesh);
    mat.uniforms.zfit.value = [z0, 1 / Math.max(1e-4, z1 - z0)];
    const cam = new OrthographicCamera(box[0], box[2], box[3], box[1], 0.1, 100);
    cam.position.copy(new Vector3(0, 0, 50));
    const rt = new WebGLRenderTarget(w, h, { count: 3, type: UnsignedByteType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
    rt.textures[2].type = FloatType;
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    const a = new Uint8Array(w * h * 4), b = new Uint8Array(w * h * 4), z = new Float32Array(w * h * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, a, undefined, 0);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, b, undefined, 1);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, z, undefined, 2);
    renderer.setRenderTarget(null);
    scene.remove(mesh); g.dispose(); rt.dispose();
    const depth = new Uint16Array(w * h);
    for (let i = 0; i < w * h; i++) depth[i] = a[i * 4 + 3] ? 1 + Math.round(z[i * 4] * 65000) : 0;
    return { a, b, depth, range: z1 - z0 };
  };
}
