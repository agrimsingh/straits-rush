// Browser side of the hero bake: renders G-buffers of each source spray.
import {
  BufferGeometry, Color, DoubleSide, FloatType, GLSL3, InterleavedBuffer, InterleavedBufferAttribute, BufferAttribute, LinearMipmapLinearFilter,
  Matrix4, Mesh, NearestFilter, OrthographicCamera, RawShaderMaterial, RGBAFormat, Scene, SRGBColorSpace, TextureLoader, UnsignedByteType,
  WebGLRenderTarget, WebGLRenderer, NoColorSpace, type Texture,
} from 'three';
import { ATLASES } from './atlases';
import { STRIDE, extent, type Source } from './sprays';

const vert = /* glsl */ `
precision highp float;
in vec3 position; in vec3 normal; in vec3 tang; in vec2 uv; in vec3 col; in float trans;
uniform mat4 projectionMatrix; uniform mat4 viewMatrix; uniform vec2 zfit;
out vec3 vN; out vec3 vT; out vec2 vUv; out vec3 vC; out float vTr; out float vZ;
void main(){
  mat3 R = mat3(viewMatrix);
  vN = R * normal; vT = R * tang; vUv = uv; vC = col; vTr = trans;
  vec4 p = viewMatrix * vec4(position, 1.0);
  vZ = (p.z - zfit.x) * zfit.y;
  gl_Position = projectionMatrix * p;
}`;
const frag = /* glsl */ `
precision highp float;
uniform sampler2D alb; uniform sampler2D nrm;
in vec3 vN; in vec3 vT; in vec2 vUv; in vec3 vC; in float vTr; in float vZ;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
vec3 enc(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-0.055, step(0.0031308, c)); }
void main(){
  vec3 N = normalize(vN), c = vC; float tr = vTr;
  if (vUv.x >= 0.0) {
    vec4 a = texture(alb, vUv);
    if (a.a < 0.45) discard;
    vec3 s = texture(nrm, vUv).rgb;
    vec3 T = normalize(vT - N * dot(vT, N)), B = cross(N, T);
    vec2 nx = s.rg * 2.0 - 1.0;
    c = vTr < 0.0 ? vC * (0.55 + 0.45 * clamp(dot(a.rgb, vec3(.3,.6,.1)) / 0.25, 0.0, 1.4)) : a.rgb / 0.25 * 0.06 * vC;
    if (N.z < 0.0) { N = -N; nx = -nx; c = mix(c, vec3(dot(c, vec3(.3,.6,.1))), 0.18) * 1.06; }
    N = normalize(N + (T * nx.x + B * nx.y) * 0.8);
    if (N.z < 0.0) N.z = -N.z * 0.5;
    tr = vTr < 0.0 ? 0.1 : tr * s.b * 1.5;
  } else {
    // uv.x = -2 marks untextured needles, tinted like leaves.
    if (vUv.x < -1.5) c = 0.06 * vC;
    if (N.z < 0.0) N.z = -N.z;
  }
  N = normalize(N);
  o0 = vec4(enc(clamp(c, 0.0, 1.0)), 1.0);
  o1 = vec4(N.xy * 0.5 + 0.5, clamp(tr, 0.0, 1.0), 1.0);
  o2 = vec4(vZ, 0.0, 0.0, 1.0);
}`;

const renderer = new WebGLRenderer({ antialias: false });
renderer.setClearColor(new Color(0, 0, 0), 0);
const mat = new RawShaderMaterial({ vertexShader: vert, fragmentShader: frag, glslVersion: GLSL3, side: DoubleSide, uniforms: { zfit: { value: [0, 1] }, alb: { value: null }, nrm: { value: null } } });
const scene = new Scene();
const CELL = 512, PAD = 8, IN = CELL - 2 * PAD, SS = 2;

const post = (name: string, a: ArrayBufferView) => fetch(`/__bake/${name}`, { method: 'POST', body: a as BodyInit });

function mesh(s: Source) {
  const g = new BufferGeometry(), ib = new InterleavedBuffer(s.v.subarray(0, s.n * STRIDE), STRIDE);
  ([['position', 3, 0], ['normal', 3, 3], ['tang', 3, 6], ['uv', 2, 9], ['col', 3, 11], ['trans', 1, 14]] as const).forEach(([n, k, o]) => g.setAttribute(n, new InterleavedBufferAttribute(ib, k, o)));
  g.setIndex(new BufferAttribute(s.i.subarray(0, s.ni), 1));
  const m = new Mesh(g, mat); m.frustumCulled = false;
  return m;
}

// View bases in module space: image right, image up, toward camera.
const VIEWS: Record<string, number[][]> = {
  top: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
};

async function shoot(name: string, s: Source, m: Mesh, view: string, slot: number) {
  const [X, Y, Z] = VIEWS[view], { lo, hi } = extent(s);
  const proj = (A: number[]) => { let a = 0, b = 0; for (let i = 0; i < 3; i++) { const p = A[i] * lo[i], q = A[i] * hi[i]; a += Math.min(p, q); b += Math.max(p, q); } return [a, b]; };
  const [x0, x1] = proj(X), [y0, y1] = proj(Y), [z0, z1] = proj(Z);
  // Allow up to 25% anisotropy so elongated views use more texels.
  const w = x1 - x0, h = y1 - y0, W = Math.max(w, h * 0.75), H = Math.max(h, w * 0.75);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const cam = new OrthographicCamera(cx - W / 2, cx + W / 2, cy + H / 2, cy - H / 2, -50, 50);
  cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false;
  cam.matrixWorld.makeBasis({ x: X[0], y: X[1], z: X[2] } as any, { x: Y[0], y: Y[1], z: Y[2] } as any, { x: Z[0], y: Z[1], z: Z[2] } as any);
  cam.matrixWorldInverse = new Matrix4().copy(cam.matrixWorld).invert();
  mat.uniforms.zfit.value = [z0, 1 / (z1 - z0)];
  const R = IN * SS;
  const rt = new WebGLRenderTarget(R, R, { count: 3, type: UnsignedByteType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
  rt.textures[2].type = FloatType;
  scene.add(m); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
  const a = new Uint8Array(R * R * 4), b = new Uint8Array(R * R * 4), z = new Float32Array(R * R * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, R, R, a, undefined, 0);
  renderer.readRenderTargetPixels(rt, 0, 0, R, R, b, undefined, 1);
  renderer.readRenderTargetPixels(rt, 0, 0, R, R, z, undefined, 2);
  renderer.setRenderTarget(null); scene.remove(m); rt.dispose();
  const d = new Uint16Array(R * R);
  for (let i = 0; i < R * R; i++) d[i] = Math.round(z[i * 4] * 65000);
  await Promise.all([post(name + '.a', a), post(name + '.b', b), post(name + '.z', d)]);
  const fullW = (W * CELL) / IN, fullH = (H * CELL) / IN;
  return { name, view, X, Y, Z, slot, size: [fullW, fullH], pivot: [0.5 - cx / fullW, 0.5 - cy / fullH], depth: z1 - z0 };
}

/** Subsampled leaf cloud for the occlusion bake. */
function cloud(s: Source) {
  const n = s.leaves.length / 4, step = Math.max(1, Math.floor(n / 60)), pts: number[] = [];
  let area = 0;
  for (let i = 0; i < n; i++) { area += s.leaves[i * 4 + 3]; if (i % step === 0) pts.push(...s.leaves.slice(i * 4, i * 4 + 3).map((x) => +x.toFixed(2))); }
  return { leaves: n, area, pts };
}

async function tex(u: string, srgb: boolean): Promise<Texture> {
  const t = await new TextureLoader().loadAsync(u);
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 4;
  return t;
}

(window as any).runBake = async (id: string) => {
  const base = `/.cache/hero/leaves/${ATLASES[id].scan}`;
  const aspect: number[] = await (await fetch(base + '.json')).json();
  mat.uniforms.alb.value = await tex(base + '.png', true);
  mat.uniforms.nrm.value = await tex(base + '.n.png', false);
  const mods: any[] = [];
  for (const [k, { make, ...c }] of ATLASES[id].cells.entries()) {
    const s = make(aspect), m = mesh(s);
    mods.push({ ...c, ...cloud(s), view: await shoot(c.id, s, m, 'top', k) });
    m.geometry.dispose();
  }
  return { id, cell: CELL, pad: PAD, ss: SS, mods };
};
(window as any).ready = true;
