// Evaluates a desktop kit material at chosen points, so geometry carried over directly keeps the real lighting.
import * as THREE from 'three';
import { surfaceAt } from '../../../src/world/landmarks/_kit/material';

/** Plain float copies of a kit geometry. */
export function readKit(g) {
  const n = g.attributes.position.count, get = (name, k) => {
    const a = g.attributes[name], o = new Float32Array(n * k);
    for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) o[i * k + c] = a.getComponent(i, c);
    return o;
  };
  const idx = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
  const K = { n, pos: get('position', 3), nrm: get('normal', 3), uv: get('lmUv', 2), col: get('lmColor', 4), info: get('lmInfo', 3), idx };
  K.surf = (i) => surfaceAt(K.info[i * 3]);
  K.param = (i, k = 0) => K.surf(i)?.spec.params?.[k] ?? 0;
  K.p = (i) => [K.pos[i * 3], K.pos[i * 3 + 1], K.pos[i * 3 + 2]];
  K.N = (i) => [K.nrm[i * 3], K.nrm[i * 3 + 1], K.nrm[i * 3 + 2]];
  K.t = (i) => [K.uv[i * 2], K.uv[i * 2 + 1]];
  return K;
}

const cache = new Map();
/** Copy of a kit material that draws wherever `aPbAt` says and sees the world from `aPbEye`. */
function probeMaterial(src, o = {}) {
  const key = src.uuid + (o.key ?? '');
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false });
  m.fog = false;
  m.onBeforeCompile = (sh, r) => {
    src.onBeforeCompile(sh, r);
    let v = sh.vertexShader;
    v = 'attribute vec2 aPbAt;\nattribute vec3 aPbEye;\nvarying vec3 vPbEye;\n' + v.replace(/void\s+main\s*\(\s*\)\s*\{/, 'void pbMain() {') +
      '\nvoid main() { pbMain(); vPbEye = aPbEye; gl_Position = vec4(aPbAt, 0.0, 1.0); }\n';
    let f = sh.fragmentShader;
    if (o.keepDiscard !== true) f = f.replace(/\bdiscard\s*;/g, '{ pbGone = 1.0; }');
    if (o.edit) f = o.edit(f);
    f = 'varying vec3 vPbEye;\nfloat pbGone = 0.0;\n' + f.replace(/varying\s+vec3\s+vLmWorld\s*;/, (s) => `${s}\n#define cameraPosition vPbEye\n`);
    f = f.replace(/void\s+main\s*\(\s*\)\s*\{/, 'void pbMain() {') + '\nvoid main() { pbMain(); gl_FragColor = vec4(gl_FragColor.rgb, pbGone > 0.5 ? 0.5 : 1.0); }\n';
    sh.vertexShader = v; sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'pbprobe:' + key;
  cache.set(key, m);
  return m;
}

function kitGeometry(A, n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(A.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(A.nrm, 3));
  g.setAttribute('lmUv', new THREE.BufferAttribute(A.uv, 2));
  g.setAttribute('lmColor', new THREE.BufferAttribute(A.col, 4));
  g.setAttribute('lmInfo', new THREE.BufferAttribute(A.info, 3));
  g.setAttribute('aPbAt', new THREE.BufferAttribute(A.at, 2));
  g.setAttribute('aPbEye', new THREE.BufferAttribute(A.eye, 3));
  return g;
}
const alloc = (n) => ({ pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), uv: new Float32Array(n * 2), col: new Float32Array(n * 4), info: new Float32Array(n * 3), at: new Float32Array(n * 2), eye: new Float32Array(n * 3) });

function draw(host, g, mat, matrix, W, H, camAt) {
  const { renderer, scene } = host;
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.matrix.copy(matrix); mesh.matrixWorld.copy(matrix);
  const cam = new THREE.PerspectiveCamera(60, 1, 0.5, 5000);
  cam.position.set(...camAt[0]); cam.lookAt(...camAt[1]); cam.updateMatrixWorld();
  const hid = scene.children.filter((c) => c.visible && !c.isLight); hid.forEach((c) => (c.visible = false));
  scene.add(mesh);
  renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear();
  renderer.render(scene, cam);
  const out = new Float32Array(W * H * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, W, H, out);
  renderer.setRenderTarget(null);
  scene.remove(mesh); hid.forEach((c) => (c.visible = true));
  rt.dispose(); g.dispose();
  return out;
}

/**
 * Sample the material at points. samples: [{ i (vertex in K), p, n, uv, duv, eye, info?, col? }] in K's frame (eye in world).
 * `foot` is the footprint in metres. Returns Float32Array rgba per sample (a = 0.5 where the shader discards).
 */
export function probe(host, K, mat, matrix, samples, o = {}) {
  const W = 1024, per = W / 2, out = new Float32Array(samples.length * 4), foot = o.foot ?? 0.05;
  const m = probeMaterial(mat, o);
  for (let s0 = 0; s0 < samples.length; s0 += per * 512) {
    const cnt = Math.min(per * 512, samples.length - s0), H = Math.ceil(cnt / per) * 2, A = alloc(cnt * 6);
    for (let q = 0; q < cnt; q++) {
      const S = samples[s0 + q], i = S.i, p = S.p ?? K.p(i), n = S.n ?? K.N(i), uv = S.uv ?? K.t(i), f = S.foot ?? foot, du = S.duv ?? f;
      // Tangent frame.
      let t = Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [1, 0, 0]; const tl = Math.hypot(...t) || 1; t = t.map((v) => v / tl);
      const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
      const x0 = (q % per) * 2, y0 = Math.floor(q / per) * 2;
      [[0, 0], [2, 0], [2, 2], [0, 0], [2, 2], [0, 2]].forEach(([cx, cy], k) => {
        const w = q * 6 + k, a = (cx - 0.5) * f, c = (cy - 0.5) * f;
        for (let j = 0; j < 3; j++) { A.pos[w * 3 + j] = p[j] + t[j] * a + b[j] * c; A.nrm[w * 3 + j] = n[j]; A.eye[w * 3 + j] = S.eye[j]; A.info[w * 3 + j] = S.info ? S.info[j] : K.info[i * 3 + j]; }
        A.uv[w * 2] = uv[0] + (cx - 0.5) * du; A.uv[w * 2 + 1] = uv[1] + (cy - 0.5) * du;
        for (let j = 0; j < 4; j++) A.col[w * 4 + j] = S.col ? S.col[j] : K.col[i * 4 + j];
        A.at[w * 2] = ((x0 + cx) / W) * 2 - 1; A.at[w * 2 + 1] = ((y0 + cy) / H) * 2 - 1;
      });
    }
    const px = draw(host, kitGeometry(A), m, matrix, W, H, o.cam ?? [[0, 500, 0], [1, 0, 0]]);
    for (let q = 0; q < cnt; q++) { const r = (Math.floor(q / per) * 2 * W + (q % per) * 2) * 4; for (let j = 0; j < 4; j++) out[(s0 + q) * 4 + j] = Number.isFinite(px[r + j]) ? px[r + j] : 0; }
  }
  return out;
}

/** Draw triangles of K into their own uv space. tris: first index offsets. eye(i) gives the world eye per vertex. */
export function unwrap(host, K, mat, matrix, tris, W, H, eye, o = {}) {
  const A = alloc(tris.length * 3);
  tris.forEach((t, q) => {
    for (let k = 0; k < 3; k++) {
      const i = K.idx[t + k], w = q * 3 + k, e = eye(i);
      for (let j = 0; j < 3; j++) { A.pos[w * 3 + j] = K.pos[i * 3 + j]; A.nrm[w * 3 + j] = K.nrm[i * 3 + j]; A.info[w * 3 + j] = o.info ? o.info(i)[j] : K.info[i * 3 + j]; A.eye[w * 3 + j] = e[j]; }
      for (let j = 0; j < 4; j++) A.col[w * 4 + j] = K.col[i * 4 + j];
      A.uv[w * 2] = K.uv[i * 2]; A.uv[w * 2 + 1] = K.uv[i * 2 + 1];
      A.at[w * 2] = K.uv[i * 2] * 2 - 1; A.at[w * 2 + 1] = 1 - K.uv[i * 2 + 1] * 2;
    }
  });
  const px = draw(host, kitGeometry(A), probeMaterial(mat, o), matrix, W, H, o.cam ?? [[0, 500, 0], [1, 0, 0]]);
  const out = new Float32Array(px.length);
  for (let y = 0; y < H; y++) out.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  return out;
}
