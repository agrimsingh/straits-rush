// Bakes every module view orthographically into albedo, normal, translucency and depth.
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, GLSL3, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter,
  NoColorSpace, RawShaderMaterial, RGBAFormat, SRGBColorSpace, Scene, Camera, UnsignedByteType, WebGLRenderTarget, WebGLRenderer,
} from 'three';
import { anyPerp, cross, dot, madd, norm, sub, type V3 } from '../../../../core/build';
import { FAR_MODULES, MODULES, buildModule, viewAxes, type Bough } from '../bough';

const PAD = 8, SS = 2, ST = 14;
const vert = `precision highp float;
in vec3 position; in vec3 normal; in vec3 tang; in vec2 uv; in vec3 col;
uniform vec4 box; uniform vec2 zr;
out vec3 vN; out vec3 vT; out vec2 vUv; out vec3 vC; out float vZ;
void main(){ vN=normal; vT=tang; vUv=uv; vC=col; vZ=(position.z-zr.x)/zr.y;
  gl_Position=vec4((position.xy-box.xy)/box.zw*2.0-1.0, 0.9-1.8*vZ, 1.0); }`;
const frag = `precision highp float;
in vec3 vN; in vec3 vT; in vec2 vUv; in vec3 vC; in float vZ;
uniform sampler2D ta; uniform sampler2D tn;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
vec3 enc(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-0.055, step(0.0031308, c)); }
void main(){
  vec3 N=normalize(vN), c=vC; float tr=0.0;
  if (vUv.x>=0.0){
    vec4 a=texture(ta,vUv); if(a.a<0.5) discard;
    vec3 rel=a.rgb*5.0; c*=rel; float mid=1.0-smoothstep(0.0,0.012,abs(fract(vUv.x*6.0)-0.5)/6.0); c*=1.0+0.25*mid; tr=clamp(0.6*rel.g,0.2,1.0);
    vec2 m=texture(tn,vUv).xy*2.0-1.0;
    vec3 T=normalize(vT-N*dot(vT,N)), B=cross(N,T);
    N=normalize(N+(T*m.x+B*m.y)*0.8);
    if(N.z<0.0){ N=-N; c=mix(c,vec3(dot(c,vec3(.3,.6,.1))),0.25)*1.12; }
  } else if(N.z<0.0) N.z=-N.z;
  o0=vec4(enc(clamp(c,0.0,1.0)),1.0);
  o1=vec4(N.xy*0.5+0.5, tr, 1.0);
  float z=clamp(vZ,0.0,1.0)*255.0; o2=vec4(floor(z)/255.0, fract(z), 0.0, 1.0);
}`;

async function tex(url: string, srgb: boolean) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext('2d')!;
  cx.drawImage(bmp, 0, 0);
  const d = cx.getImageData(0, 0, bmp.width, bmp.height).data;
  const t = new DataTexture(new Uint8Array(d.buffer), bmp.width, bmp.height, RGBAFormat);
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.needsUpdate = true;
  return t;
}

/** Tessellate a bough in module space. */
function tessellate(b: Bough, minR: number) {
  const v: number[] = [], idx: number[] = [];
  const put = (p: V3, n: V3, t: V3, u: number, w: number, c: V3) => { v.push(...p, ...n, ...t, u, w, ...c); return v.length / ST - 1; };
  for (const l of b.leaves) {
    const S = norm(cross(l.d, l.n)), N = cross(S, l.d), base = v.length / ST;
    const c: V3 = [0.04 * l.col[0], 0.06 * l.col[1], 0.035 * l.col[2]];
    const seg = l.obovate ? 5 : 3;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, mid = madd(madd(l.p, l.d, l.L * t), N, -l.curl * l.L * t * t);
      // Reshape the scan into an obovate blade: narrow base, broad shoulders.
      const w = l.obovate ? 0.5 + 0.7 * t : 1;
      for (const s of [-1, 0, 1]) {
        const p = madd(madd(mid, S, s * l.W * 0.53 * w), N, Math.abs(s) * l.W * 0.12);
        put(p, norm(madd(madd(N, l.d, 2 * l.curl * t), S, -s * 0.3)), S, (l.tex + 0.5 + s * 0.5) / 6, 1 - t, c);
      }
      if (i) for (let k = 0; k < 2; k++) { const a = base + (i - 1) * 3 + k; idx.push(a, a + 1, a + 4, a, a + 4, a + 3); }
    }
  }
  for (const t of b.twigs) {
    const c: V3 = t.green > 0.5 ? [0.07, 0.075, 0.04] : [0.06, 0.055, 0.048], base = v.length / ST, n = t.pts.length;
    for (let i = 0; i < n; i++) {
      const d = norm(sub(t.pts[Math.min(n - 1, i + 1)], t.pts[Math.max(0, i - 1)])), a = anyPerp(d), e = cross(d, a);
      const r = Math.max(minR, t.r0 + ((t.r1 - t.r0) * i) / (n - 1));
      for (let k = 0; k < 4; k++) { const q = madd(madd([0, 0, 0], a, Math.cos(k * 1.5708)), e, Math.sin(k * 1.5708)); put(madd(t.pts[i], q, r), q, a, -1, 0, c); }
      if (i) for (let k = 0; k < 4; k++) { const p = base + (i - 1) * 4, q = p + 4, k1 = (k + 1) % 4; idx.push(p + k, p + k1, q + k1, p + k, q + k1, q + k); }
    }
  }
  return { v: Float32Array.from(v), idx: Uint32Array.from(idx) };
}

async function run(set = 'leaves') {
  const renderer = new WebGLRenderer({ antialias: false });
  renderer.setClearColor(new Color(0, 0, 0), 0);
  const mat = new RawShaderMaterial({
    vertexShader: vert, fragmentShader: frag.replace('tr', 'tr'), glslVersion: GLSL3, side: DoubleSide,
    uniforms: { box: { value: [0, 0, 1, 1] }, zr: { value: [0, 1] }, ta: { value: await tex('/.cache/hero-b/leaf-a.png', true) }, tn: { value: await tex('/.cache/hero-b/leaf-n.png', false) } },
  });
  const cells: unknown[] = [];
  let used = 0;
  for (const m of set === 'far' ? FAR_MODULES : MODULES) {
    const b = buildModule(m), { v, idx } = tessellate(b, m.limb ? 0.0012 * m.limb[0] : 0.0013), n = v.length / ST;
    for (const [vi, ang] of m.views.entries()) {
      const { X, F } = viewAxes(ang);
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), T = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 3);
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < n; i++) {
        const o = i * ST;
        [P, N, T].forEach((A, k) => { const q: V3 = [v[o + k * 3], v[o + k * 3 + 1], v[o + k * 3 + 2]]; A[i * 3] = dot(q, X); A[i * 3 + 1] = q[1]; A[i * 3 + 2] = dot(q, F); });
        for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i * 3 + k]); hi[k] = Math.max(hi[k], P[i * 3 + k]); }
        U[i * 2] = v[o + 9]; U[i * 2 + 1] = v[o + 10];
        for (let k = 0; k < 3; k++) C[i * 3 + k] = v[o + 11 + k];
      }
      // Square frame around the projection.
      const S = Math.max(hi[0] - lo[0], hi[1] - lo[1]) * 1.01, x0 = (lo[0] + hi[0]) / 2 - S / 2, y0 = (lo[1] + hi[1]) / 2 - S / 2;
      // Mean depth of the foliage on a 3x3 lattice, so the game card follows the bough's shape.
      const sum = new Float64Array(9), wt = new Float64Array(9);
      for (const l of b.leaves) {
        const x = (dot(l.p, X) - x0) / S, y = (l.p[1] - y0) / S, z = dot(l.p, F);
        for (let j = 0; j < 9; j++) { const w = Math.exp(-(((x - (j % 3) / 2) ** 2 + (y - Math.floor(j / 3) / 2) ** 2) / 0.08)); sum[j] += w * z; wt[j] += w; }
      }
      const g = new BufferGeometry();
      for (const [k, A, s] of [['position', P, 3], ['normal', N, 3], ['tang', T, 3], ['uv', U, 2], ['col', C, 3]] as const) g.setAttribute(k, new BufferAttribute(A, s));
      g.setIndex(new BufferAttribute(idx, 1));
      const mesh = new Mesh(g, mat); mesh.frustumCulled = false;
      const scene = new Scene(); scene.add(mesh);
      const iw = m.px - 2 * PAD, W = iw * SS, range = hi[2] - lo[2];
      mat.uniforms.box.value = [x0, y0, S, S]; mat.uniforms.zr.value = [lo[2], range];
      const rt = new WebGLRenderTarget(W, W, { count: 3, type: UnsignedByteType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, new Camera());
      const name = `${m.name}_${vi}`;
      for (const [k, ext] of ['a', 'b', 'z'].entries()) {
        const buf = new Uint8Array(W * W * 4);
        renderer.readRenderTargetPixels(rt, 0, 0, W, W, buf, undefined, k);
        await fetch(`/__bake/${name}.${ext}`, { method: 'POST', body: buf });
      }
      renderer.setRenderTarget(null); g.dispose(); rt.dispose();
      // Shelf packing in 256 px units; larger cells come first.
      const u = m.px / 256, row = Math.floor(used / 8), col = used % 8;
      used += u === 2 && col === 6 ? 10 : u;
      cells.push({ name: `${m.name}_${vi}`, kind: m.kind, lod: !!m.limb, rect: [col * 256, row * 256, m.px, m.px], iw, ss: SS, S, x0, y0, depth: range, ang,
        lattice: Array.from(sum, (s, j) => +(s / (wt[j] || 1)).toFixed(3)), leaves: b.leaves.length, tris: idx.length / 3 });
    }
  }
  return { pad: PAD, cells };
}
Object.assign(window, { runBake: run, ready: true });
