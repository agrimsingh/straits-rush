// Draws every placed module in two calls: one for solids, one for fence mesh and contact shade.
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import type { V3 } from '../../geo';
import { STRIDE, type Model, type Pack } from './pack';

export interface Inst {
  model: string;
  /** Origin and the vector the model's length spans. */
  a: V3; d: V3;
  sy?: number; sz?: number;
  tint: V3; tint2: V3;
  /** Cell of the printed atlas; 16 and up pick a quarter of cell 14. */
  board?: number;
  /** Light on a face turned to the road, in exposed units. */
  light: number;
  /** A two-sided divider, lit from above. */
  both?: boolean;
  /** Strength of the glow, mesh or contact shade. */
  k?: number;
}

const BOARD = 3, CUE = 6, MESH = 7, SHADE = 8, SKIN = 9;
/** pos3 nrm3 uv2 col3 role light ao k */
const VS = 15;

const VERT = /* glsl */ `
attribute vec2 aUv; attribute vec3 aCol; attribute vec4 aDat;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vT; varying vec4 vD;
void main() {
  vW = position; vN = normal; vUv = aUv; vT = aCol; vD = aDat;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;
const PARS = /* glsl */ `
uniform highp sampler2DArray cbTex;
// cbK: gain, board gain, metal gain, glow. cbK2: saturation, occlusion, mesh gain, mesh opacity.
uniform vec4 cbK; uniform vec4 cbK2;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vT; varying vec4 vD;
`;

const FRAG = /* glsl */ `
void main() {
  int r = int(vD.x + 0.5);
  float ex = 1.0 / max(srExposure, 1e-3);
  vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
  vec3 N = normalize(vN);
  vec2 gx = dFdx(vUv), gy = dFdy(vUv);
  vec3 px = dFdx(vW), py = dFdy(vW);
  vec3 alb, em = vec3(0.0); float rough = 0.8, occ = vD.z, metal = 0.0, L = vD.y * cbK.x, sheen = 0.0;
  if (r == ${BOARD} || r == ${CUE}) {
    float lim = max(1.0, max(length(gx), length(gy)) / 0.01);
    vec3 t = textureGrad(cbTex, vec3(vUv, 2.0), gx / lim, gy / lim).rgb; t *= t;
    if (r == ${BOARD}) { alb = mix(vec3(dot(t, vec3(0.2126, 0.7152, 0.0722))), t, cbK2.x); L *= cbK.y; }
    else { alb = t; L *= 1.3; em = t * 0.12; }
    rough = 0.65;
  } else {
    float lim = max(1.0, max(length(gx), length(gy)) / 0.006);
    vec4 A = textureGrad(cbTex, vec3(vUv, 0.0), gx / lim, gy / lim), S = textureGrad(cbTex, vec3(vUv, 1.0), gx / lim, gy / lim);
    vec3 t = A.rgb * A.rgb;
    if (r == 5 && A.a > 0.5) { gl_FragColor = vec4(srApplyFog(vT * vD.w * cbK.w * mix(1.0, 0.6, smoothstep(40.0, 160.0, dist)) * ex, vW), 1.0); return; }
    rough = S.b; occ *= mix(1.0, S.a, cbK2.y);
    alb = r == 1 || r == 2 || r >= ${SKIN} ? min(mix(t, t * 2.0 * vT, A.a), vec3(0.95)) : t;
    if (r == 4) { metal = 0.6; alb *= cbK.z; rough = min(rough, 0.5); }
    // Relief from the baked normal, in a frame taken from the screen derivatives.
    vec3 q1 = cross(py, N), q0 = cross(N, px);
    vec3 T = q1 * gx.x + q0 * gy.x, B = q1 * gx.y + q0 * gy.y;
    float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
    vec2 bn = S.rg * 2.0 - 1.0;
    vec3 off = (T * bn.x + B * bn.y) * inv;
    // Floodlight falls from above, so relief facing up brightens.
    L *= clamp(1.0 + off.y * 1.1, 0.6, 1.4);
    if (r >= ${SKIN}) {
      // Moulded plastic and rubber: crisper relief and a broad sheen from the floodlights overhead.
      vec3 M = normalize(N + off * 1.3);
      L *= clamp(1.0 + off.y * 0.8, 0.7, 1.3);
      vec3 H = normalize(V + normalize(vec3(N.x * 0.6, 1.0, N.z * 0.6)));
      sheen = pow(max(dot(M, H), 0.0), mix(40.0, 8.0, rough)) * (1.0 - rough) * 0.35;
    }
    N = normalize(N + off);
  }
  vec3 amb = mix(vec3(0.02), vec3(0.035, 0.037, 0.045), N.y * 0.5 + 0.5);
  vec3 light = vec3(1.0, 0.985, 0.96) * L;
  vec3 col = alb * (light * (1.0 - 0.45 * metal) + amb) * occ;
  float fr = pow(1.0 - max(dot(N, V), 0.0), 5.0);
  col += light * (0.025 + 0.3 * fr) * (1.0 - rough) * occ;
  col += light * sheen * occ;
  if (metal > 0.0) col += alb * light * 0.35 * (0.6 + 0.4 * fr) * occ;
  gl_FragColor = vec4(srApplyFog(min(col + em, vec3(20.0)) * ex, vW), 1.0);
}`;

const VEIL = /* glsl */ `
float wire(float x, float pitch, float w) {
  float q = x / pitch, fw = max(fwidth(q), 1e-4), duty = w / pitch;
  float l = clamp((duty * 0.5 - abs(fract(q) - 0.5)) / fw + 0.5, 0.0, 1.0) * min(1.0, duty / fw);
  return mix(l, duty, smoothstep(0.25, 0.7, fw));
}
void main() {
  if (vD.x > ${SHADE - 0.5}) { float k = 1.0 - vUv.y; gl_FragColor = vec4(0.0, 0.0, 0.0, vD.w * k * k); return; }
  // Welded catch mesh, wider than tall, with a heavier cable every 0.3 m.
  float a = wire(vUv.x, 0.16, 0.006), b = wire(vUv.y, 0.08, 0.006), c = wire(vUv.y, 0.32, 0.012);
  float cov = 1.0 - (1.0 - a) * (1.0 - b) * (1.0 - c);
  float d = distance(cameraPosition, vW);
  vec3 col = vec3(0.26, 0.27, 0.28) * (vD.y * cbK.x * cbK2.z + 0.1) / max(srExposure, 1e-3);
  gl_FragColor = vec4(srApplyFog(col, vW), clamp(cov * cbK2.w * vD.w, 0.0, 1.0) * mix(1.0, 0.65, smoothstep(30.0, 140.0, d)));
}`;

interface Piece { c: V3; near: number; nNear: number; far: number; nFar: number }
interface Batch { mesh: THREE.Mesh; geo: THREE.BufferGeometry; all: Uint32Array; idx: THREE.BufferAttribute; pieces: Piece[] }

const ramp = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

export class Modules {
  readonly group = new THREE.Group();
  readonly u = { cbTex: { value: null as THREE.Texture | null }, cbK: { value: new THREE.Vector4(1, 1, 1, 1) }, cbK2: { value: new THREE.Vector4(1, 1, 1, 1) } };
  private solid: THREE.ShaderMaterial; private veil: THREE.ShaderMaterial;
  private batches: Batch[] = [];
  private last = new THREE.Vector3(1e9, 0, 0); private lastDir = new THREE.Vector3();
  near = 50; far = 280;
  stats = { instances: 0, drawn: 0, tris: 0, calls: 0 };

  constructor(private pack: Pack) {
    this.u.cbTex.value = pack.tex;
    this.group.name = 'circuit-b'; this.group.userData.noReflection = true;
    this.solid = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({ ...this.u }), vertexShader: VERT, fragmentShader: fogGlsl() + PARS + FRAG });
    this.solid.name = 'circuit-b-solid';
    this.veil = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({ ...this.u }), vertexShader: VERT, fragmentShader: fogGlsl() + PARS + VEIL, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.veil.name = 'circuit-b-veil';
  }

  private model(n: string): Model { const m = this.pack.models[n]; if (!m) throw new Error(`circuit-b: no model ${n}`); return m; }

  set(all: Inst[]) {
    this.clear();
    const soft = (i: Inst) => { const r = this.pack.verts[this.model(i.model).v * STRIDE + 8]!; return r === MESH || r === SHADE; };
    this.build(all.filter((i) => !soft(i)), this.solid, 0);
    this.build(all.filter(soft), this.veil, 3);
    this.stats.instances = all.length;
    this.last.set(1e9, 0, 0);
  }

  private build(list: Inst[], mat: THREE.Material, order: number) {
    if (!list.length) return;
    let nv = 0, ni = 0, cap = 0;
    const pairs = list.map((i) => {
      const a = this.model(i.model), b = this.pack.models[i.model + '_far'];
      nv += a.nv + (b?.nv ?? 0); ni += a.ni + (b?.ni ?? 0); cap += Math.max(a.ni, b?.ni ?? 0);
      return [i, a, b] as const;
    });
    const V = new Float32Array(nv * VS), I = new Uint32Array(ni), src = this.pack.verts, pieces: Piece[] = [];
    let v = 0, n = 0;
    const emit = (i: Inst, m: Model) => {
      const inv = 1 / m.size[0], fl = Math.hypot(i.d[0], i.d[2]) || 1, fx = i.d[0] / fl, fz = i.d[2] / fl, zx = -fz, zz = fx;
      const sy = i.sy ?? 1, sz = i.sz ?? 1, k = i.k ?? 1, id = i.board ?? 0;
      const cell = id >= 16 ? 14 : id, cu = cell % 2, cv = Math.floor(cell / 2), su = id >= 16 ? (id - 16) / 4 : 0, sw = id >= 16 ? 0.25 : 1;
      const phase = (i.a[0] * fx + i.a[2] * fz) % 64;
      const v0 = v, i0 = n;
      for (let j = 0; j < m.nv; j++) {
        const s = (m.v + j) * STRIDE, o = v++ * VS;
        const x = src[s]! * inv, y = src[s + 1]!, z = src[s + 2]! * sz;
        V[o] = i.a[0] + i.d[0] * x + zx * z; V[o + 1] = i.a[1] + i.d[1] * x + y * sy; V[o + 2] = i.a[2] + i.d[2] * x + zz * z;
        const nx = src[s + 3]!, ny = src[s + 4]!, nz = src[s + 5]!;
        V[o + 3] = fx * nx + zx * nz; V[o + 4] = ny; V[o + 5] = fz * nx + zz * nz;
        let u = src[s + 6]!, w = src[s + 7]!;
        const r = Math.round(src[s + 8]!);
        if (r === BOARD || r === CUE) { u = (cu + su + Math.min(0.996, Math.max(0.004, u)) * sw) / 2; w = (cv + Math.min(0.99, Math.max(0.01, w))) / 8; }
        else if (r === MESH) u += phase;
        V[o + 6] = u; V[o + 7] = w;
        const t = r === 1 || r === SKIN ? i.tint : i.tint2;
        V[o + 8] = t[0]; V[o + 9] = t[1]; V[o + 10] = t[2];
        const h = y * sy;
        let f: number;
        if (i.both) f = (0.62 + 0.5 * Math.max(ny, 0)) * (r === 1 || r === 0 ? 0.75 + 0.3 * ramp(0, 0.4, h) : 1);
        else if (r === MESH) f = 0.9;
        else {
          const flat = Math.sqrt(Math.max(0, 1 - ny * ny));
          f = Math.max(ny, 0) * 1.25 + flat * (nz > 0 ? 0.62 + 0.38 * nz : 0.62 + 0.5 * nz) + Math.max(-ny, 0) * 0.2;
          f *= (0.72 + 0.33 * ramp(0, 1.2, h)) * (1 - 0.25 * ramp(2.5, 5.5, h));
        }
        V[o + 11] = r; V[o + 12] = f * i.light; V[o + 13] = src[s + 9]!; V[o + 14] = k;
      }
      for (let j = 0; j < m.ni; j++) I[n++] = v0 + this.pack.index[m.i + j]!;
      return i0;
    };
    for (const [i, a, b] of pairs) {
      const near = emit(i, a), far = b ? emit(i, b) : near;
      pieces.push({ c: [i.a[0] + i.d[0] / 2, i.a[1], i.a[2] + i.d[2] / 2], near, nNear: a.ni, far, nFar: (b ?? a).ni });
    }
    const geo = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(V, VS);
    const at = (name: string, c: number, o: number) => geo.setAttribute(name, new THREE.InterleavedBufferAttribute(ib, c, o));
    at('position', 3, 0); at('normal', 3, 3); at('aUv', 2, 6); at('aCol', 3, 8); at('aDat', 4, 11);
    const idx = new THREE.BufferAttribute(new Uint32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setIndex(idx); geo.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = mat.name; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.renderOrder = order;
    mesh.userData.noReflection = true; mesh.userData.bake = { exclude: true };
    this.group.add(mesh);
    this.batches.push({ mesh, geo, all: I, idx, pieces });
  }

  private clear() {
    for (const b of this.batches) { b.mesh.removeFromParent(); b.geo.dispose(); }
    this.batches = [];
  }

  update(cam: THREE.Camera) {
    const p = cam.position, dir = cam.getWorldDirection(new THREE.Vector3());
    if (p.distanceToSquared(this.last) < 16 && dir.dot(this.lastDir) > 0.97) return;
    this.last.copy(p); this.lastDir.copy(dir);
    let drawn = 0, tris = 0, calls = 0;
    for (const b of this.batches) {
      const out = b.idx.array as Uint32Array;
      let n = 0;
      for (const i of b.pieces) {
        const x = i.c[0] - p.x, y = i.c[1] - p.y, z = i.c[2] - p.z, d = Math.sqrt(x * x + y * y + z * z);
        if (d > this.far || (d > 25 && (x * dir.x + z * dir.z) < 0.1 * d)) continue;
        const near = d < this.near, o = near ? i.near : i.far, c = near ? i.nNear : i.nFar;
        out.set(b.all.subarray(o, o + c), n); n += c; drawn++;
      }
      b.geo.setDrawRange(0, n); b.mesh.visible = n > 0;
      if (!n) continue;
      b.idx.clearUpdateRanges(); b.idx.addUpdateRange(0, n); b.idx.needsUpdate = true;
      tris += n / 3; calls++;
    }
    Object.assign(this.stats, { drawn, tris, calls });
  }

  dispose() { this.clear(); this.solid.dispose(); this.veil.dispose(); this.group.removeFromParent(); }
}
