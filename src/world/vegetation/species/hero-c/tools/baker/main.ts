// Renders dense source shoots, textured with scanned leaves, into orthographic G-buffers.
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, FloatType, GLSL3, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter,
  NoColorSpace, OrthographicCamera, RawShaderMaterial, RGBAFormat, SRGBColorSpace, Scene, TextureLoader, UnsignedByteType, WebGLRenderTarget, WebGLRenderer,
} from 'three';
import { add, cross, dot, madd, mul, norm, sub, type V3 } from '../../../../core/build';
import { CELLS as FIRST, grow as growFirst, type Leaf } from '../shoots';
import { CITY_CELLS, growCity } from '../city';
import { SHRUB_CELLS, growShrub } from '../shrubs';
const third = location.search.includes('shrubs'), city = third || location.search.includes('city');
const CELLS = third ? SHRUB_CELLS : city ? CITY_CELLS : FIRST, grow = third ? growShrub : city ? growCity : growFirst;
const extra = third ? 'sheet3' : 'sheet2';

const vert = /* glsl */ `
precision highp float;
in vec3 position; in vec3 normal; in vec3 tangent; in vec2 uv; in vec4 col;
uniform mat4 projectionMatrix; uniform mat4 modelViewMatrix; uniform vec2 zfit;
out vec3 vN; out vec3 vT; out vec2 vUv; out vec4 vC; out float vZ;
void main(){ vN=normal; vT=tangent; vUv=uv; vC=col; vZ=(position.z-zfit.x)*zfit.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const frag = /* glsl */ `
precision highp float;
uniform sampler2D alb, nrm; uniform float calm;
in vec3 vN; in vec3 vT; in vec2 vUv; in vec4 vC; in float vZ;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
vec3 enc(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-0.055, step(0.0031308, c)); }
void main(){
  vec4 a = texture(alb, vUv); if (a.a < 0.5) discard;
  vec3 det = a.rgb * 4.0;
  if (calm > 0.5) det = clamp(mix(vec3(1.0), det, 0.75), 0.6, 1.5);
  vec3 c = vC.rgb * det, N = normalize(vN), T = normalize(vT - N * dot(vT, N)), B = cross(N, T);
  vec2 m = texture(nrm, vUv).xy * 2.0 - 1.0;
  N = normalize(N + (T * m.x + B * m.y) * 1.3);
  if (N.z < 0.0) { N = -N; if (vC.a > 0.1) c = mix(c, vec3(dot(c, vec3(.3,.6,.1))), 0.12) * 1.05; }
  o0 = vec4(enc(clamp(c, 0.0, 1.0)), 1.0);
  o1 = vec4(N.xy * 0.5 + 0.5, clamp(vC.a * (0.6 + 0.4 * det.g), 0.0, 1.0), 1.0);
  o2 = vec4(vZ, 0.0, 0.0, 1.0);
}`;

type Sheet = Record<string, { uv: [number, number, number, number]; aspect: number }[]>;
const base = '/.cache/hero/';
const sheets: Sheet[] = [await (await fetch(base + 'sheet.json')).json()];
if (city) sheets.push(await (await fetch(base + extra + '.json')).json());
// Clean, unblemished blades for the small-leaved shrubs.
sheets[0].clean = sheets[0].oval.slice(0, 3);
let sheet = sheets[0];
const tex = async (f: string, srgb: boolean) => {
  const t = await new TextureLoader().loadAsync(base + f);
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4;
  return t;
};
const renderer = new WebGLRenderer({ antialias: false });
renderer.setClearColor(new Color(0, 0, 0), 0);
const mat = new RawShaderMaterial({ vertexShader: vert, fragmentShader: frag, glslVersion: GLSL3, side: DoubleSide,
  uniforms: { calm: { value: 0 }, zfit: { value: [0, 1] }, alb: { value: await tex('sheet.png', true) }, nrm: { value: await tex('sheetn.png', false) } } });

const tex2 = city ? [await tex(extra + '.png', true), await tex(extra + 'n.png', false)] : [];
const tex1 = [mat.uniforms.alb.value, mat.uniforms.nrm.value];
class M {
  p: number[] = []; n: number[] = []; t: number[] = []; uv: number[] = []; c: number[] = []; i: number[] = [];
  v(p: V3, n: V3, t: V3, u: number, v: number, c: V3, tr: number) { this.p.push(...p); this.n.push(...n); this.t.push(...t); this.uv.push(u, v); this.c.push(...c, tr); return this.p.length / 3 - 1; }
  grid(b: number, cols: number, rows: number) {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const q = b + j * (cols + 1) + i; this.i.push(q, q + 1, q + cols + 2, q, q + cols + 2, q + cols + 1); }
  }
  leaf(l: Leaf) {
    const g = sheet[l.kind], s = g[Math.floor(l.pick * g.length)], [u0, v0, u1, v1] = s.uv;
    const d = l.d; let n = norm(madd(l.n, d, -dot(l.n, d)));
    const side = norm(cross(d, n)); n = cross(side, d);
    const W = l.L * s.aspect * l.wide, cols = l.fine ? 8 : 2, rows = l.fine ? 12 : l.L > 0.04 ? 4 : 2, b = this.p.length / 3;
    let p = l.flower ? madd(l.at, d, -l.L / 2) : l.at;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, a = l.bend * t * 1.5;
      const dd = norm(madd(mul(d, Math.cos(a)), n, -Math.sin(a))), nn = cross(side, dd);
      for (let i = 0; i <= cols; i++) {
        const x = i / cols - 0.5;
        this.v(madd(madd(p, side, x * W), nn, Math.abs(x) * W * l.cup), norm(madd(nn, side, -Math.sign(x) * l.cup)), side, u0 + (u1 - u0) * (x + 0.5), v0 + (v1 - v0) * t, l.col, l.tr);
      }
      p = madd(p, dd, l.L / rows);
    }
    this.grid(b, cols, rows);
  }
  twig(pts: V3[], r0: number, r1: number, col: V3, minR: number) {
    const [u0, v0, u1, v1] = sheet.bark[0].uv, b = this.p.length / 3;
    pts.forEach((p, j) => {
      const t = j / (pts.length - 1), d = norm(sub(pts[Math.min(j + 1, pts.length - 1)], pts[Math.max(j - 1, 0)]));
      const side = norm(cross(d, [0, 0, 1])), r = Math.max(minR, r0 + (r1 - r0) * t);
      for (let i = 0; i <= 2; i++) { const x = i - 1; this.v(madd(p, side, x * r), norm(add(mul(side, x * 0.8), [0, 0, 1])), side, u0 + (u1 - u0) * (0.3 + i * 0.05), v0 + (v1 - v0) * t, col, 0.05); }
    });
    this.grid(b, 2, pts.length - 1);
  }
}

const PAD = 8, SS = 2;
async function run() {
  const out = [], scene = new Scene();
  for (const c of CELLS) {
    const two = (c.sheet ?? 1) > 1; sheet = sheets[two ? 1 : 0];
    [mat.uniforms.alb.value, mat.uniforms.nrm.value] = two ? tex2 : tex1;
    const iw = c.rect[2] - 2 * PAD, ih = c.rect[3] - 2 * PAD, m = new M();
    let box: [number, number, number, number], pivot = [0.5, 0.5];
    if (c.kind === 'stem') {
      const [u0, v0, u1, v1] = sheet.bark[0].uv;
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) m.v([x, y, 0], [0, 0, 1], [1, 0, 0], u0 + (u1 - u0) * (0.05 + x * 0.9), v0 + (v1 - v0) * (0.05 + y * 0.9), [0.3, 0.3, 0.3], 0.05);
      m.grid(0, 1, 1); box = [0, 0, 1, 1];
    } else {
      const S = grow(c.name);
      for (const l of S.leaves) m.leaf(l);
      for (const t of S.twigs) m.twig(t.pts, t.r0, t.r1, t.col, two ? 0.002 : 0.0009);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < m.p.length; i += 3) { x0 = Math.min(x0, m.p[i]); x1 = Math.max(x1, m.p[i]); y0 = Math.min(y0, m.p[i + 1]); y1 = Math.max(y1, m.p[i + 1]); }
      const centred = c.kind === 'lod' || c.kind === 'core' || !!c.box;
      const cx = centred ? 0 : (x0 + x1) / 2, cy = centred ? 0 : (y0 + y1) / 2;
      let hw = centred ? (c.box ?? (c.kind === "core" ? 0.28 : 0.5)) : (x1 - x0) / 2, hh = centred ? hw : (y1 - y0) / 2;
      const asp = iw / ih;
      if (hw / hh > asp) hh = hw / asp; else hw = hh * asp;
      box = [cx - hw, cy - hh, cx + hw, cy + hh];
      if (!centred) pivot = [-box[0] / (2 * hw), -box[1] / (2 * hh)];
    }
    let z0 = 1e9, z1 = -1e9;
    for (let i = 2; i < m.p.length; i += 3) { z0 = Math.min(z0, m.p[i]); z1 = Math.max(z1, m.p[i]); }
    const g = new BufferGeometry();
    const at = (k: string, a: number[], n: number) => g.setAttribute(k, new BufferAttribute(new Float32Array(a), n));
    at('position', m.p, 3); at('normal', m.n, 3); at('tangent', m.t, 3); at('uv', m.uv, 2); at('col', m.c, 4);
    g.setIndex(new BufferAttribute(Uint32Array.from(m.i), 1));
    const mesh = new Mesh(g, mat); mesh.frustumCulled = false; scene.add(mesh);
    mat.uniforms.calm.value = two || c.kind === 'stem' ? 0 : 1;
    mat.uniforms.zfit.value = [z0, 1 / Math.max(1e-4, z1 - z0)];
    const cam = new OrthographicCamera(box[0], box[2], box[3], box[1], 0.1, 100); cam.position.z = 50;
    const w = iw * SS, h = ih * SS;
    const rt = new WebGLRenderTarget(w, h, { count: 3, type: UnsignedByteType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
    rt.textures[2].type = FloatType;
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    const a = new Uint8Array(w * h * 4), b = new Uint8Array(w * h * 4), z = new Float32Array(w * h * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, a, undefined, 0);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, b, undefined, 1);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, z, undefined, 2);
    renderer.setRenderTarget(null); scene.remove(mesh); g.dispose(); rt.dispose();
    const depth = new Uint16Array(w * h);
    for (let i = 0; i < w * h; i++) depth[i] = a[i * 4 + 3] ? 1 + Math.round(z[i * 4] * 65000) : 0;
    for (const [ext, buf] of [['a', a], ['b', b], ['z', depth]] as const) await fetch(`/__bake/${c.name}.${ext}`, { method: 'POST', body: new Uint8Array(buf.buffer) });
    out.push({ ...c, iw, ih, ss: SS, depth: z1 - z0, pivot, size: [box[2] - box[0], box[3] - box[1]], leaves: c.kind === 'stem' ? 0 : grow(c.name).leaves.length });
  }
  return { pad: PAD, cells: out };
}
Object.assign(window, { runBake: run, ready: true });
