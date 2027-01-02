/** Reads surface values out of any patched MeshStandardMaterial by rendering its triangles flat. */
import * as THREE from 'three';
import { patchMaterial } from '../../../src/vehicles/core/renderBridge';

const mode = { value: 0 };
const grid = { value: new THREE.Vector4() };
const patched = new WeakSet<THREE.Material>();

const AO: [RegExp, string][] = [
  [/float kOcc/, 'kOcc'], [/float own = max\(saturate\((.+?)\), 0\.05\)/, '$1'], [/float hR = hT\.b/, 'hAO'], [/float crAO/, 'crAO'],
  [/float iAo/, 'iAo'], [/float sAO/, 'sAO'], [/float kAO/, 'kAO'], [/float ao = orm\.r/, 'ao'],
];

function aoOf(f: string): string {
  for (const [re, e] of AO) { const m = re.exec(f); if (m) return e.replace('$1', m[1] ?? ''); }
  return f.includes('#include <aomap_fragment>') ? 'capAo' : '1.0';
}

function patch(m: THREE.Material) {
  if (patched.has(m)) return;
  patched.add(m);
  // Before the physical grade, which caps albedo for the desktop exposure.
  patchMaterial(m, { id: 'cap-a', order: 40, uniforms: { capMode: mode, capGrid: grid }, apply(sh) {
    sh.vertexShader = 'uniform vec4 capGrid; varying vec3 capW; varying vec3 capN;\n#ifdef CAP_FREE\nattribute vec2 capPos;\n#endif\n' + sh.vertexShader;
    const end = sh.vertexShader.lastIndexOf('}');
    sh.vertexShader = sh.vertexShader.slice(0, end) + 'capW = (modelMatrix * vec4(transformed, 1.0)).xyz; capN = transpose(mat3(viewMatrix)) * transformedNormal; \n#ifdef CAP_FREE\ngl_Position = vec4(capPos, 0.0, 1.0);\n#else\n{ int t = gl_VertexID / 3, k = gl_VertexID - t * 3, per = int(capGrid.x); float N = capGrid.y; vec2 c = vec2(float(t % per), float(t / per)) * N + vec2(k == 1 ? N : 0.0, k == 2 ? N : 0.0); gl_Position = vec4(c / capGrid.zw * 2.0 - 1.0, 0.0, 1.0); }\n#endif\n}';
    sh.fragmentShader = 'uniform int capMode; varying vec3 capW; varying vec3 capN; vec3 capC; float capR; float capM;\n' + sh.fragmentShader.replace('#include <lights_physical_fragment>', 'capC = diffuseColor.rgb; capR = roughnessFactor; capM = metalnessFactor;\n#include <lights_physical_fragment>');
  } });
  patchMaterial(m, { id: 'cap-b', order: 900, apply(sh) {
    let f = sh.fragmentShader;
    const ao = aoOf(f);
    const coat = /float kCoat|kCoat = vKSrf/.test(f) ? 'kCoat' : /hCoat = vHSrf/.test(f) ? 'hCoat' : 'capCoat';
    let extra = 'vec4(0.0)';
    if (/vec3 vane = alb/.test(f)) extra = 'vec4(vane, float(kind))';
    else if (/int kCh|kCh = int/.test(f)) extra = 'vec4(float(kCh), float(kP), kG, 0.0)';
    else if (/int hKind/.test(f)) extra = 'vec4(float(hKind), hA.g, hA.a, 0.0)';
    else if (/int sMode/.test(f)) extra = 'vec4(float(sMode), 0.0, 0.0, 0.0)';
    else if (/int ip =/.test(f)) extra = 'vec4(float(ip), iGlass, iE, 0.0)';
    const out = `
{
  float capAo = 1.0;
  #ifdef USE_AOMAP
  capAo = texture2D(aoMap, vAoMapUv).r;
  #endif
  float capCoat = 0.0;
  #ifdef USE_CLEARCOAT
  capCoat = material.clearcoat;
  #endif
  vec4 o;
  if (capMode == 0) o = vec4(capC, 1.0);
  else if (capMode == 1) o = vec4(capR, capM, clamp(${ao}, 0.0, 1.0), ${coat});
  else if (capMode == 2) o = vec4(totalEmissiveRadiance, 1.0);
  else if (capMode == 3) o = vec4(capW, 1.0);
  else if (capMode == 4) o = vec4(capN, 1.0);
  else if (capMode == 5) o = ${extra};
  else if (capMode == 7) o = vec4(transpose(mat3(viewMatrix)) * normal, 1.0);
  else if (capMode == 8) o = vec4(transpose(mat3(viewMatrix)) * nonPerturbedNormal, 1.0);
  else o = vec4(diffuseColor.rgb, 1.0);
  gl_FragColor = o;
  return;
}
`;
    // Run after everything injected ahead of the light loop.
    const hook = f.indexOf('#include <lights_fragment_begin>');
    if (hook >= 0) f = f.replace('#include <lights_fragment_begin>', out + '#include <lights_fragment_begin>');
    else {
      const at = f.indexOf('vec3 pSunL = vec3(0.0, 1.0, 0.0)');
      const begin = f.indexOf('IncidentLight directLight');
      const i = at >= 0 ? at : begin >= 0 ? f.lastIndexOf('\n', begin) : -1;
      if (i < 0) throw new Error('no capture hook in ' + m.name);
      f = f.slice(0, i) + out + f.slice(i);
    }
    sh.fragmentShader = f;
  } });
}

export const PASS = { col: 0, srf: 1, em: 2, pos: 3, nrm: 4, extra: 5, graded: 6, bump: 7, flat: 8 } as const;

/** A copy of `src` with every corner of `idx` unshared. */
export function explode(src: THREE.BufferGeometry, idx: ArrayLike<number>): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const k in src.attributes) {
    const a = src.attributes[k] as THREE.BufferAttribute;
    if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) { g.setAttribute(k, a); continue; }
    const n = a.itemSize, C = a.array.constructor as new (n: number) => THREE.TypedArray;
    const out = new C(idx.length * n);
    for (let i = 0; i < idx.length; i++) for (let c = 0; c < n; c++) out[i * n + c] = a.array[idx[i] * n + c];
    g.setAttribute(k, new THREE.BufferAttribute(out, n, a.normalized));
  }
  return g;
}

export class Capturer {
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  private targets = new Map<string, THREE.WebGLRenderTarget>();
  constructor(readonly r: THREE.WebGLRenderer) {
    this.cam.position.set(0, 1.5, 6); this.cam.lookAt(0, 0.5, 0); this.cam.updateMatrixWorld();
  }
  private target(w: number, h: number) {
    const k = `${w}x${h}`;
    let t = this.targets.get(k);
    if (!t) this.targets.set(k, (t = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })));
    return t;
  }
  /** Draw `mesh` with `geo` placed by its capPos attribute. */
  draw(mesh: THREE.Mesh, geo: THREE.BufferGeometry, w: number, h: number, passes: number[], mat = mesh.material as THREE.Material): Float32Array[] {
    patch(mat);
    const sm = mat as THREE.MeshStandardMaterial, free = !!geo.attributes.capPos;
    sm.defines ??= {};
    if (free !== ('CAP_FREE' in sm.defines)) { if (free) sm.defines.CAP_FREE = ''; else delete sm.defines.CAP_FREE; mat.needsUpdate = true; }
    const g0 = mesh.geometry, m0 = mesh.material, p0 = mesh.parent, vis = mesh.visible, fc = mesh.frustumCulled;
    const side = mat.side, dt = mat.depthTest, bl = mat.blending, tr = mat.transparent;
    mat.side = THREE.DoubleSide; mat.depthTest = false; mat.blending = THREE.NoBlending; mat.transparent = false; mat.forceSinglePass = true;
    mesh.geometry = geo; mesh.material = mat; mesh.visible = true; mesh.frustumCulled = false;
    const kids = mesh.children; mesh.children = [];
    this.scene.add(mesh);
    const t = this.target(w, h), r = this.r;
    r.setRenderTarget(t); r.setClearColor(0, 0);
    const out = passes.map((p) => {
      mode.value = p; r.clear(); r.render(this.scene, this.cam);
      const a = new Float32Array(w * h * 4); r.readRenderTargetPixels(t, 0, 0, w, h, a); return a;
    });
    r.setRenderTarget(null);
    mesh.children = kids;
    this.scene.remove(mesh); if (p0) p0.add(mesh);
    mesh.geometry = g0; mesh.material = m0; mesh.visible = vis; mesh.frustumCulled = fc;
    mat.side = side; mat.depthTest = dt; mat.blending = bl; mat.transparent = tr;
    return out;
  }

  /**
   * Sample every triangle at N x N texels. Returns per pass an array of `tris * S * 4` floats where
   * S = samples inside the triangle, ordered as `samples`.
   */
  tris(mesh: THREE.Mesh, src: THREE.BufferGeometry, idx: ArrayLike<number>, passes: number[], N = 4, mat?: THREE.Material): Float32Array[] {
    const T = idx.length / 3, per = Math.floor(2048 / N), W = per * N, rows = Math.max(1, Math.ceil(T / per));
    const S = samples(N), out = passes.map(() => new Float32Array(T * S.length * 4));
    const batch = per * Math.min(rows, per);
    for (let s = 0; s < T; s += batch) {
      const n = Math.min(batch, T - s), H = Math.ceil(n / per) * N;
      const g = explode(src, Array.prototype.slice.call(idx, s * 3, (s + n) * 3));
      grid.value.set(per, N, W, H);
      const res = this.draw(mesh, g, W, H, passes, mat);
      res.forEach((a, p) => {
        const o = out[p];
        for (let i = 0; i < n; i++) {
          const x = (i % per) * N, y = Math.floor(i / per) * N;
          for (let k = 0; k < S.length; k++) {
            const q = ((y + S[k][1]) * W + x + S[k][0]) * 4, d = ((s + i) * S.length + k) * 4;
            o[d] = a[q]; o[d + 1] = a[q + 1]; o[d + 2] = a[q + 2]; o[d + 3] = a[q + 3];
          }
        }
      });
      g.dispose();
    }
    return out;
  }

  /** Render triangles into UV space. Row 0 is v = 0. */
  uv(mesh: THREE.Mesh, src: THREE.BufferGeometry, idx: ArrayLike<number>, uv: ArrayLike<number>, size: number, passes: number[], mat?: THREE.Material): Float32Array[] {
    const g = explode(src, idx), cp = new Float32Array(idx.length * 2);
    for (let i = 0; i < idx.length; i++) { cp[i * 2] = uv[idx[i] * 2] * 2 - 1; cp[i * 2 + 1] = uv[idx[i] * 2 + 1] * 2 - 1; }
    g.setAttribute('capPos', new THREE.BufferAttribute(cp, 2));
    const res = this.draw(mesh, g, size, size, passes, mat);
    g.dispose();
    return res;
  }
}

const cache = new Map<number, [number, number, number, number][]>();
/** Texels inside a right triangle of N texels: [x, y, b, c] barycentrics. */
export function samples(N: number) {
  let s = cache.get(N);
  if (!s) {
    s = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (x + y + 1 < N) s.push([x, y, (x + 0.5) / N, (y + 0.5) / N]);
    cache.set(N, s);
  }
  return s;
}
