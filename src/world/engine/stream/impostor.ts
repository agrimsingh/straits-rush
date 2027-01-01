import * as THREE from 'three';
import type { FarProxyOpts, MaterialService } from '../../../core/world-types';
import { FADE_GLSL, FADE_PARS, fadeRange } from './fade';
import { borrow } from './borrow';
import { chainPatch, isBuiltinLit, patchedClone } from './materialPatch';

export interface FarProxy {
  object: THREE.Mesh;
  /** World-space bounds of the source. */
  sphere: THREE.Sphere;
  bytes: number;
  /** 0 hidden .. 1 fully shown, as a complementary dither. */
  setFade(t: number): void;
  setEmissive?(k: number): void;
  dispose(): void;
}


export function layoutFor(o: FarProxyOpts) {
  const views = Math.max(1, Math.min(32, Math.round(o.views ?? 8)));
  const rows = Math.max(1, Math.min(4, Math.round(o.rows ?? 2)));
  return { views, rows, el0: 0.03, el1: rows > 1 ? 0.03 + Math.min(1.0, 0.22 * (rows - 1)) : 0.03 };
}
const viewDir = (L: ReturnType<typeof layoutFor>, v: number, r: number) => { const az = (v / L.views) * Math.PI * 2, el = elevation(L, r); return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); };
const elevation = (L: ReturnType<typeof layoutFor>, r: number) => (L.rows > 1 ? L.el0 + ((L.el1 - L.el0) * r) / (L.rows - 1) : L.el0);

function bakeSource(src: THREE.Material, pass: { value: number }, r: THREE.WebGLRenderer): THREE.Material | null {
  if (!isBuiltinLit(src)) return null;
  const a = src as any, std = !!a.isMeshStandardMaterial, lit = !a.isMeshBasicMaterial && !a.isLineBasicMaterial && !a.isPointsMaterial;
  if (!lit) return null;
  const m = patchedClone(src, `stbake3${std ? 's' : 'l'}`, (s) => {
    s.uniforms.stPass = pass;
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float stPass;\nvoid main() {');
    const out = `
vec3 stW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
vec3 stA = diffuseColor.rgb;
${std ? `// Resolve custom specular (tinted glass) back into albedo + metalness.
vec3 stD = material.diffuseContribution, stS = material.specularColorBlended;
float stLd = dot(stD, vec3(0.3333)), stLs = max(0.0, dot(stS, vec3(0.3333)) - 0.04);
float stMt = stLs / (stLd + stLs + 1e-4);
stA = stMt < 0.02 ? stD : min(vec3(1.0), stD + stS * stMt);
vec2 stRM = vec2(material.roughness, stMt);` : 'vec2 stRM = vec2(0.8, 0.0);'}
gl_FragColor = stPass < 0.5 ? vec4(sqrt(clamp(stA, 0.0, 1.0)), clamp(diffuseColor.a, 0.05, 1.0))
  : stPass < 1.5 ? vec4(stW * 0.5 + 0.5, stRM.x)
  : vec4(sqrt(clamp(totalEmissiveRadiance / 8.0, 0.0, 1.0)), stRM.y);
return;`;
    const at = s.fragmentShader.lastIndexOf(std ? '#include <lights_fragment_begin>' : '#include <aomap_fragment>');
    if (at >= 0 && s.fragmentShader.includes('#include <emissivemap_fragment>')) s.fragmentShader = s.fragmentShader.slice(0, at) + out + '\n' + s.fragmentShader.slice(at);
  }, r);
  (m as any).fog = false;
  m.toneMapped = false;
  return m;
}

function visibleMeshes(root: THREE.Object3D, out: any[] = [], top = true) {
  if (!root.visible && !top) return out;
  const o = root as any;
  if (o.isMesh && o.geometry?.attributes.position && o.material) out.push(o);
  for (const c of root.children) visibleMeshes(c, out, false);
  return out;
}

export function worldBox(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(), b = new THREE.Box3();
  for (const o of visibleMeshes(root)) {
    const s = o.isInstancedMesh || o.isBatchedMesh ? o : o.geometry;
    if (!s.boundingBox) s.computeBoundingBox?.();
    if (s.boundingBox && !s.boundingBox.isEmpty()) box.union(b.copy(s.boundingBox).applyMatrix4(o.matrixWorld));
  }
  return box;
}

/** Dilation so bilinear filtering doesn't pull black into silhouettes. */
function dilate(r: THREE.WebGLRenderer, srcTex: THREE.WebGLRenderTarget, mask: THREE.WebGLRenderTarget | null, keepAlpha: boolean) {
  const dst = new THREE.WebGLRenderTarget(srcTex.width, srcTex.height, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
  const mat = new THREE.RawShaderMaterial({
    uniforms: { t: { value: srcTex.texture }, m: { value: (mask ?? srcTex).texture }, px: { value: new THREE.Vector2(1 / srcTex.width, 1 / srcTex.height) }, keep: { value: keepAlpha ? 1 : 0 } },
    vertexShader: 'precision highp float; attribute vec3 position; varying vec2 v; void main(){ v = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.,1.); }',
    fragmentShader: `precision highp float; uniform sampler2D t; uniform sampler2D m; uniform vec2 px; uniform float keep; varying vec2 v;
      void main(){ float a = texture2D(m, v).a; vec4 c = texture2D(t, v);
        if (a < 0.01) { vec4 s = vec4(0.); float w = 0.;
          for (int i = 0; i < 8; i++) { float g = float(i) * 0.785398; vec2 d = vec2(cos(g), sin(g)) * px;
            for (int k = 1; k <= 3; k++) { vec2 q = v + d * float(k) * 1.5; float n = texture2D(m, q).a > 0.01 ? 1.0 / float(k) : 0.; s += texture2D(t, q) * n; w += n; } }
          c = w > 0. ? s / w : vec4(0.); }
        gl_FragColor = vec4(c.rgb, keep > 0.5 ? a : c.a); }`,
    depthTest: false, depthWrite: false,
  });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const q = new THREE.Mesh(g, mat); q.frustumCulled = false;
  r.setRenderTarget(dst);
  r.render(q, new THREE.Camera());
  g.dispose(); mat.dispose();
  return dst;
}

export interface BakeEnv { renderer: THREE.WebGLRenderer; scene?: THREE.Scene; materials?: MaterialService }

/**
 * Bake a multi-view impostor of `source` in world space. Steps yield between views so a
 * scheduler can spread the cost. The source is not modified.
 */
export function* bakeImpostorSteps(env: BakeEnv, source: THREE.Object3D, o: FarProxyOpts = {}): Generator<unknown, FarProxy | null> {
  const r = env.renderer;
  const box = worldBox(source);
  if (box.isEmpty()) return null;
  const L = layoutFor(o), capture = o.shading === 'capture';
  const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  // The smallest frame that contains the box from every baked direction.
  let hw = 0.1, hh = 0.1;
  for (let i = 0; i < L.rows; i++) for (let v = 0; v < L.views; v++) {
    const d = viewDir(L, v, i), rt = new THREE.Vector3(0, 1, 0).cross(d).normalize(), up = new THREE.Vector3().crossVectors(d, rt);
    const h = (a: THREE.Vector3) => (Math.abs(a.x) * size.x + Math.abs(a.y) * size.y + Math.abs(a.z) * size.z) * 0.51;
    hw = Math.max(hw, h(rt)); hh = Math.max(hh, h(up));
  }
  const pad = 4;
  const res = o.resolution ?? 160;
  const scalePx = res / (2 * Math.max(hw, hh));
  const maxTex = Math.min(4096, r.capabilities.maxTextureSize);
  let cw = Math.ceil(hw * 2 * scalePx) + pad, ch = Math.ceil(hh * 2 * scalePx) + pad;
  const cols = Math.min(L.views * L.rows, Math.max(1, Math.round(Math.sqrt((L.views * L.rows * ch) / cw))));
  const rowsA = Math.ceil((L.views * L.rows) / cols);
  // At most about 1 megatexel per atlas.
  const fit = Math.min(1, maxTex / (cols * cw), maxTex / (rowsA * ch), Math.sqrt(1e6 / (cols * cw * rowsA * ch)));
  cw = Math.floor(cw * fit); ch = Math.floor(ch * fit);
  const W = cols * cw, H = rowsA * ch;
  const cellX = (hw * cw) / Math.max(1, cw - pad), cellY = (hh * ch) / Math.max(1, ch - pad);

  const pass = { value: 0 };
  const clones = new Map<THREE.Material, THREE.Material | null>();
  const stage = new THREE.Scene();
  stage.matrixWorldAutoUpdate = false;
  const depth = size.length() / 2 + 2;
  const items: [any, THREE.Material | THREE.Material[]][] = [];
  const undo: (() => void)[] = [];
  const lend = () => { for (const [m, mat] of items) { if (m.isLOD) continue; borrow(m, { material: mat, parent: null, matrixWorldAutoUpdate: false }, stage.children, undo); } };
  const giveBack = () => { while (undo.length) undo.pop()!(); stage.children.length = 0; };
  for (const m of visibleMeshes(source)) {
    const conv = (s: THREE.Material): THREE.Material | null => {
      if (capture) return s;
      if (!clones.has(s)) {
        const c = bakeSource(s, pass, r);
        if (c) { if (s.transparent && !s.alphaTest && s.opacity < 0.2) { c.dispose(); clones.set(s, null); return null; } c.transparent = false; c.premultipliedAlpha = false; c.depthWrite = true; c.blending = THREE.NoBlending; }
        clones.set(s, c);
      }
      return clones.get(s)!;
    };
    let mat: THREE.Material | THREE.Material[] | null;
    if (Array.isArray(m.material)) { const l = m.material.map(conv); mat = l.some(Boolean) ? l.map((x: any) => x ?? HIDDEN()) : null; }
    else mat = conv(m.material);
    if (mat) items.push([m, mat]);
  }
  if (!items.length) { for (const c of clones.values()) c?.dispose(); return null; }

  let host: THREE.Scene = stage, restoreHost = giveBack, isolate = lend;
  if (capture && env.scene) {
    // Capture is lit by the real scene: isolate the source for the duration of each draw.
    const main = env.scene, hidden: THREE.Object3D[] = [];
    const fog = main.fog, bg = main.background;
    host = main;
    restoreHost = () => { for (const h of hidden) h.visible = true; hidden.length = 0; main.fog = fog; main.background = bg; main.children.pop(); giveBack(); };
    isolate = () => {
      main.traverseVisible((x: any) => { if (x !== main && (x.isMesh || x.isPoints || x.isLine || x.isSprite)) hidden.push(x); });
      for (const h of hidden) h.visible = false;
      main.fog = null; main.background = null;
      lend();
      main.children.push(stage);
    };
  }

  const nPass = capture ? 1 : 3;
  // The render team's shared environment block, when installed: slot 0.y is the night factor.
  const shared = o.nightEmissive && !capture ? ((THREE.ShaderLib.standard.uniforms as any).srEnv?.value as ArrayLike<number> & { [i: number]: number } | undefined) : undefined;
  const raw = Array.from({ length: nPass }, () => new THREE.WebGLRenderTarget(W, H, { type: capture ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: true }));
  const cam = new THREE.OrthographicCamera(-cellX, cellX, cellY, -cellY, 0.5, depth * 2 + 1);
  const done: THREE.WebGLRenderTarget[] = [];
  let finished = false;
  const guarded = (fn: () => void) => {
    const prev = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), auto = r.autoClear;
    const sh = r.shadowMap.autoUpdate, tm = r.toneMapping, xr = r.xr.enabled, info = { ...r.info.render };
    r.autoClear = false; r.shadowMap.autoUpdate = false; r.xr.enabled = false;
    if (!capture) r.toneMapping = THREE.NoToneMapping;
    r.setClearColor(0x000000, 0);
    try { fn(); } finally {
      r.setRenderTarget(prev); r.setClearColor(cc, ca); r.autoClear = auto; r.shadowMap.autoUpdate = sh; r.toneMapping = tm; r.xr.enabled = xr;
      Object.assign(r.info.render, info, { frame: r.info.render.frame });
    }
  };
  try {
    guarded(() => { for (const t of raw) { r.setRenderTarget(t); r.clear(); } });
    if (!capture) guarded(() => { lend(); try { r.setRenderTarget(raw[0]); r.compile(stage, cam); } finally { giveBack(); } });
    yield 2;
    for (let row = 0; row < L.rows; row++) for (let v = 0; v < L.views; v++) {
      const i = row * L.views + v;
      cam.position.copy(viewDir(L, v, row)).multiplyScalar(depth).add(center);
      cam.lookAt(center); cam.updateMatrixWorld();
      guarded(() => {
        isolate();
        try {
          for (let p = 0; p < nPass; p++) {
            const t = raw[p]; pass.value = p;
            const day = shared?.[1];
            if (shared) shared[1] = 1;
            t.viewport.set((i % cols) * cw, Math.floor(i / cols) * ch, cw, ch); t.scissor.copy(t.viewport); t.scissorTest = true;
            try { r.setRenderTarget(t); r.render(host, cam); } finally { if (shared) shared[1] = day!; }
          }
        } finally { restoreHost(); }
      });
      yield 0.4;
    }
    guarded(() => {
      for (let p = 0; p < nPass; p++) { raw[p].scissorTest = false; raw[p].viewport.set(0, 0, W, H); }
      for (let p = 0; p < nPass; p++) done.push(dilate(r, raw[p], p ? raw[0] : null, p === 0));
    });
    yield 0.5;
    const proxy = impostorProxy(env, done, { center, sphere: box.getBoundingSphere(new THREE.Sphere()), cellX, cellY, L, cols, rowsA, capture, emissive: o.emissive ?? 1, night: !!shared });
    proxy.bytes = Math.round(W * H * (capture ? 8 : 12) * 1.34);
    finished = true;
    return proxy;
  } finally {
    stage.children.length = 0;
    for (const t of raw) t.dispose();
    for (const c of clones.values()) c?.dispose();
    if (!finished) for (const t of done) t.dispose();
  }
}
let hiddenMat: THREE.Material | undefined;
const HIDDEN = () => (hiddenMat ??= new THREE.MeshBasicMaterial({ visible: false }));

interface Atlas { center: THREE.Vector3; sphere: THREE.Sphere; cellX: number; cellY: number; L: ReturnType<typeof layoutFor>; cols: number; rowsA: number; capture: boolean; emissive: number; night: boolean }

const COMMON = `
uniform vec3 stCenter; uniform vec2 stExt; uniform vec4 stGrid; uniform vec2 stAtlas;
vec3 stDir(float v, float row) { float az = v / stGrid.x * 6.2831853; float el = stGrid.y > 1.5 ? mix(stGrid.z, stGrid.w, row / (stGrid.y - 1.0)) : stGrid.z; return vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el)); }
`;
const FRAG = `${COMMON}
uniform sampler2D stAlb; uniform sampler2D stNrm; uniform sampler2D stEmi; uniform float stEmissive;
varying vec3 stW;
vec2 stUv(vec3 rel, float v, float row) {
  vec3 d = stDir(v, row), rt = normalize(cross(vec3(0., 1., 0.), d)), up = cross(d, rt);
  vec2 q = clamp(vec2(dot(rel, rt), dot(rel, up)) / stExt, -1.0, 1.0) * 0.5 + 0.5;
  v = mod(v, stGrid.x);
  float i = row * stGrid.x + v;
  return (vec2(mod(i, stAtlas.x), floor(i / stAtlas.x + 0.001)) + q) / stAtlas;
}
`;

function impostorProxy(env: BakeEnv, t: THREE.WebGLRenderTarget[], A: Atlas): FarProxy {
  const fade = { value: new THREE.Vector2(0, 1.0001) }, emi = { value: A.emissive };
  const U = {
    stFade: fade, stEmissive: emi, stCenter: { value: A.center }, stExt: { value: new THREE.Vector2(A.cellX, A.cellY) },
    stGrid: { value: new THREE.Vector4(A.L.views, A.L.rows, A.L.el0, A.L.el1) }, stAtlas: { value: new THREE.Vector2(A.cols, A.rowsA) },
    stAlb: { value: t[0].texture }, stNrm: { value: (t[1] ?? t[0]).texture }, stEmi: { value: (t[2] ?? t[0]).texture },
  };
  const sample = `{
  vec3 rel = stW - stCenter, e = normalize(cameraPosition - stCenter);
  float fv = fract(atan(e.x, e.z) / 6.2831853 + 1.0) * stGrid.x, v0 = floor(fv), wv = smoothstep(0.35, 0.65, fv - v0);
  float fr = stGrid.y > 1.5 ? clamp((asin(clamp(e.y, -1.0, 1.0)) - stGrid.z) / (stGrid.w - stGrid.z), 0.0, 1.0) * (stGrid.y - 1.0) : 0.0;
  float row = floor(fr + 0.5);
  stU0 = stUv(rel, v0, row); stU1 = stUv(rel, v0 + 1.0, row); stMix = wv;
  vec4 a0 = texture2D(stAlb, stU0), a1 = texture2D(stAlb, stU1);
  float w0 = a0.a * (1.0 - wv) + 1e-4, w1 = a1.a * wv + 1e-4;
  // Keeps silhouettes solid through the blend.
  float cov = mix(a0.a, a1.a, wv);
  cov = max(cov, min(max(a0.a, a1.a), cov * 1.6));
  stMix = w1 / (w0 + w1);
  stCol = mix(a0.rgb, a1.rgb, stMix);
  diffuseColor = vec4(${A.capture ? 'stCol' : 'stCol * stCol'}, smoothstep(0.25, 0.6, cov));
}`;
  const pre = 'vec2 stU0 = vec2(0.), stU1 = vec2(0.); float stMix = 0.; vec3 stCol = vec3(0.);\n';
  const patch = (s: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = COMMON + 'varying vec3 stW;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 d = normalize(cameraPosition - stCenter); vec3 rt = normalize(cross(vec3(0., 1., 0.), d) + vec3(1e-5, 0., 0.)); vec3 up = cross(d, rt);
        stW = stCenter + rt * position.x * stExt.x + up * position.y * stExt.y; transformed = stW; }`);
    let f = FRAG + FADE_PARS + s.fragmentShader;
    f = f.replace('#include <clipping_planes_fragment>', pre + '#include <clipping_planes_fragment>' + FADE_GLSL + sample);
    if (!A.capture) {
      f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nvec4 stN = mix(texture2D(stNrm, stU0), texture2D(stNrm, stU1), stMix); vec4 stE = mix(texture2D(stEmi, stU0), texture2D(stEmi, stU1), stMix);\nroughnessFactor = clamp(stN.a, 0.08, 1.0);');
      f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = stE.a;');
      f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(normalize(stN.xyz * 2.0 - 1.0 + 1e-4), 0.0)).xyz);\nnonPerturbedNormal = normal;\n');
      f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += stE.rgb * stE.rgb * 8.0 * stEmissive' + (A.night ? ' * smoothstep(0.1, 0.7, srNight)' : '') + ';\n');
    }
    s.fragmentShader = f;
  };
  const opts = { alphaTest: 0.5, alphaToCoverage: !!env.renderer.getContextAttributes?.().antialias, side: THREE.FrontSide };
  const base = A.capture ? new THREE.MeshBasicMaterial(opts) : new THREE.MeshStandardMaterial({ ...opts, roughness: 0.8 });
  const mat = env.materials?.extend?.(base, { wettable: 0 }) ?? base;
  chainPatch(mat, `stimp4${A.capture ? 'c' : A.night ? 'n' : 'l'}`, patch);
  mat.name = 'impostor';
  const g = new THREE.PlaneGeometry(2, 2);
  g.boundingSphere = A.sphere.clone();
  g.boundingBox = A.sphere.getBoundingBox(new THREE.Box3());
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'impostor'; mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
  return {
    object: mesh, sphere: A.sphere, bytes: 0,
    setFade: (k) => fadeRange(fade.value, k >= 1 ? 1.0001 : k, true),
    setEmissive: (k) => { emi.value = k; },
    dispose: () => { mesh.removeFromParent(); g.dispose(); mat.dispose(); for (const x of t) x.dispose(); },
  };
}

/** Synchronous convenience wrapper. */
export function bakeImpostor(env: BakeEnv, source: THREE.Object3D, o: FarProxyOpts = {}): FarProxy | null {
  const it = bakeImpostorSteps(env, source, o);
  for (;;) { const s = it.next(); if (s.done) return s.value; }
}
