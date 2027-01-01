// Stamps the Blender-built models of model.py along the route, bakes lamp light into their vertices
// and draws them with one shader in the exposed units of garden-a.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import { scanIndex } from '../../../../render/materials/pbr/catalog';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../../../render/materials/pbr/store';
import type { NatureAssets } from '../../../lookdev/stretch/nature/assets';
import { lampGrid, lampLookup } from '../itperf/lamps';
import type { Pace } from '../itperf/pace';
import { finish, type Steps } from '../itperf/steps';
import { signSheet } from './signs';

export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const norm = (a: V): V => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lift = (a: V, h: number): V => [a[0], a[1] + h, a[2]];
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const UP: V = [0, 1, 0];

export class Rng {
  private s: number;
  constructor(seed: number) { this.s = (Math.imul(seed, 2654435761) >>> 0) || 1; }
  next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.next(); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length) % a.length]; }
}

export const KIT_FILE = 'tracks/it-garden-c2/kit.bin';
const BLADE = 10, PLAIN = 11, GLOW = 12, WATER = 13, SIGN = 14;
export const MAT = { conc: 20, setts: 21, pebble: 22, grass: 23, mulch: 27, granite: 40, cast: 41 };
const leafy = (m: number) => m <= BLADE;

export interface Model { n: number; p: Float32Array; nr: Float32Array; uv: Float32Array; c: Float32Array; mat: Uint8Array; ao: Float32Array; tint: Uint8Array; idx: Uint16Array; h: number }
export interface Kit { models: Record<string, Model>; scans: number[] }

export async function loadKit(file = KIT_FILE, pace?: Pace): Promise<Kit | null> {
  const buf = await assetIO.tryRead(file);
  if (!buf) return null;
  pace?.resume();
  const dv = new DataView(buf), jl = dv.getUint32(0, true), base = 4 + jl;
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jl))) as { scans: string[]; models: { n: string; o: number; v: number; i: number }[] };
  const models: Record<string, Model> = {};
  for (const q of head.models) {
    if (pace?.due()) await pace.rest();
    const n = q.v, m: Model = { n, p: new Float32Array(n * 3), nr: new Float32Array(n * 3), uv: new Float32Array(n * 2), c: new Float32Array(n * 3), mat: new Uint8Array(n), ao: new Float32Array(n), tint: new Uint8Array(n), idx: new Uint16Array(buf.slice(base + q.o + n * 24, base + q.o + n * 24 + q.i * 2)), h: 0 };
    for (let i = 0; i < n; i++) {
      const o = base + q.o + i * 24;
      for (let k = 0; k < 3; k++) { m.p[i * 3 + k] = dv.getInt16(o + k * 2, true) / 2000; m.nr[i * 3 + k] = dv.getInt8(o + 8 + k) / 127; }
      m.mat[i] = dv.getUint8(o + 6); m.ao[i] = dv.getUint8(o + 7) / 255;
      m.uv[i * 2] = dv.getFloat32(o + 12, true); m.uv[i * 2 + 1] = dv.getFloat32(o + 16, true);
      const k = (m.mat[i] === GLOW ? 8 : 2) / 255;
      for (let j = 0; j < 3; j++) m.c[i * 3 + j] = dv.getUint8(o + 20 + j) * k;
      m.tint[i] = dv.getUint8(o + 23);
      m.h = Math.max(m.h, m.p[i * 3 + 1]);
    }
    models[q.n] = m;
  }
  return { models, scans: head.scans.map((s) => Math.max(0, scanIndex(s))) };
}

const ONE: V = [1, 1, 1];
/** Growable merged geometry. */
export class Geo {
  n = 0; cap = 4096;
  P = new Float32Array(this.cap * 3); N = new Float32Array(this.cap * 3); T = new Float32Array(this.cap * 2);
  C = new Float32Array(this.cap * 3); A = new Float32Array(this.cap); M = new Uint8Array(this.cap);
  I: number[] = [];
  constructor(private scans: number[]) {}
  private room(k: number) {
    if (this.n + k <= this.cap) return;
    while (this.n + k > this.cap) this.cap *= 2;
    const g = <T extends Float32Array | Uint8Array>(a: T, s: number) => { const b = new (a.constructor as new (n: number) => T)(this.cap * s); b.set(a); return b; };
    this.P = g(this.P, 3); this.N = g(this.N, 3); this.T = g(this.T, 2); this.C = g(this.C, 3); this.A = g(this.A, 1); this.M = g(this.M, 1);
  }
  private code(m: number) { return m >= 40 ? 40 + this.scans[m - 40] : m; }
  vert(p: V, n: V, u: number, v: number, mat: number, c: V, ao = 1) {
    this.room(1); const i = this.n++;
    this.P.set(p, i * 3); this.N.set(n, i * 3); this.C.set(c, i * 3); this.T[i * 2] = u; this.T[i * 2 + 1] = v; this.M[i] = this.code(mat); this.A[i] = ao;
    return i;
  }
  grid(i0: number, rows: number, cols: number) {
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = i0 + r * cols + c, b = a + cols; this.I.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  /** Place a model with its x axis along `ax` and its z axis along `az`. */
  put(m: Model, o: V, ax: V, az: V, s: V | number = 1, tint: V = ONE, wood: V = ONE, ay: V = UP) {
    const [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
    this.room(m.n); const i0 = this.n;
    for (let i = 0; i < m.n; i++) {
      const j = i * 3, k = (i0 + i) * 3, x = m.p[j] * sx, y = m.p[j + 1] * sy, z = m.p[j + 2] * sz;
      const nx = m.nr[j] / sx, ny = m.nr[j + 1] / sy, nz = m.nr[j + 2] / sz;
      const t = m.tint[i] === 1 ? tint : m.tint[i] === 2 ? wood : ONE;
      for (let a = 0; a < 3; a++) {
        this.P[k + a] = o[a] + ax[a] * x + ay[a] * y + az[a] * z;
        this.N[k + a] = ax[a] * nx + ay[a] * ny + az[a] * nz;
        this.C[k + a] = m.c[j + a] * t[a];
      }
      this.T[(i0 + i) * 2] = m.uv[i * 2]; this.T[(i0 + i) * 2 + 1] = m.uv[i * 2 + 1];
      this.M[i0 + i] = this.code(m.mat[i]); this.A[i0 + i] = m.ao[i];
    }
    for (let i = 0; i < m.idx.length; i++) this.I.push(i0 + m.idx[i]);
    this.n += m.n;
  }
}

/** `I` is irradiance at one metre. A spot has `dir` and the cosine of its cone. */
export interface Lamp { p: V; c: V; I: number; r: number; dir?: V; cone?: number; soft?: number; leaf?: number; hard?: number }

export function bake(g: Geo, lamps: Lamp[]): THREE.BufferGeometry { return finish(bakeSteps(g, lamps)); }

/** `bake` in steps of a few hundred vertices. */
export function* bakeSteps(g: Geo, lamps: Lamp[]): Steps<THREE.BufferGeometry> {
  const n = g.n, grid = lampGrid(lamps, 0.8), D = grid.data, near = lampLookup(grid);
  const nrm = new Int8Array(n * 4), col = new Float32Array(n * 4), lit = new Float32Array(n * 3), dir = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    if (i && !(i & 511)) yield;
    const o = i * 3, x = g.P[o], y = g.P[o + 1], z = g.P[o + 2], m = g.M[i];
    const nl = Math.hypot(g.N[o], g.N[o + 1], g.N[o + 2]) || 1, nx = g.N[o] / nl, ny = g.N[o + 1] / nl, nz = g.N[o + 2] / nl;
    nrm[i * 4] = nx * 127; nrm[i * 4 + 1] = ny * 127; nrm[i * 4 + 2] = nz * 127; nrm[i * 4 + 3] = clamp(g.A[i]) * 127;
    col[i * 4] = g.C[o]; col[i * 4 + 1] = g.C[o + 1]; col[i * 4 + 2] = g.C[o + 2]; col[i * 4 + 3] = m;
    if (m === GLOW || m === WATER || m === SIGN) continue;
    const L = near(x, y, z);
    if (!L) continue;
    const lf = leafy(m), grain = 0.7 + 0.6 * (((i * 2654435761) >>> 24) / 255);
    let dx = 0, dy = 0, dz = 0, sum = 0;
    for (let q = 0; q < L.length; q++) {
      const l = L[q];
      let vx = D[l] - x, vy = D[l + 1] - y, vz = D[l + 2] - z; const d2 = vx * vx + vy * vy + vz * vz, r2 = D[l + 3];
      if (d2 >= r2) continue;
      const d = Math.sqrt(d2) + 1e-4; vx /= d; vy /= d; vz /= d;
      let w = 1 - (d2 / r2) ** 2; w *= w;
      let e = ((D[l + 4] * w) / (d2 + D[l + 5])) * (lf ? D[l + 6] : D[l + 7]);
      if (D[l + 15]) { const k = D[l + 14]; e *= 0.03 + 0.97 * ss(k, k + (1 - k) * 0.7, -(vx * D[l + 11] + vy * D[l + 12] + vz * D[l + 13])); }
      if (e < 1e-3) continue;
      const nd = vx * nx + vy * ny + vz * nz;
      e *= lf ? (0.08 + 1.15 * clamp(nd * 0.8 + 0.25)) * grain : 0.05 + 0.95 * clamp(nd * 0.92 + 0.08);
      lit[o] += D[l + 8] * e; lit[o + 1] += D[l + 9] * e; lit[o + 2] += D[l + 10] * e;
      dx += vx * e; dy += vy * e; dz += vz * e; sum += e;
    }
    if (sum > 0) { dir[i * 4] = (dx / sum) * 127; dir[i * 4 + 1] = (dy / sum) * 127; dir[i * 4 + 2] = (dz / sum) * 127; }
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(g.P.slice(0, n * 3), 3));
  G.setAttribute('aN', new THREE.BufferAttribute(nrm, 4, true));
  G.setAttribute('aT', new THREE.BufferAttribute(g.T.slice(0, n * 2), 2));
  G.setAttribute('aC', new THREE.BufferAttribute(col, 4));
  G.setAttribute('aL', new THREE.BufferAttribute(lit, 3));
  G.setAttribute('aD', new THREE.BufferAttribute(dir, 4, true));
  G.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(g.I) : new Uint16Array(g.I), 1));
  G.computeBoundingSphere();
  return G;
}

const VERT = /* glsl */ `
attribute vec4 aN; attribute vec2 aT; attribute vec4 aC; attribute vec3 aL; attribute vec4 aD;
varying vec3 vW; varying vec4 vN; varying vec2 vT; varying vec4 vC; varying vec3 vL; varying vec3 vD;
void main() { vW = position; vN = aN; vT = aT; vC = aC; vL = aL; vD = aD.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

const FRAG = /* glsl */ `
uniform vec4 gaT; uniform sampler2D kSign;
uniform highp sampler2DArray kLeaf; uniform highp sampler2DArray kScan; uniform highp sampler2DArray kScanD;
uniform vec4 kK;   // lamp gain, ambient gain, leaf saturation, leaf gain
uniform vec4 kK2;  // glow gain, leaf lamp gain, rock contrast, sheen
uniform vec3 kAmb;
varying vec3 vW; varying vec4 vN; varying vec2 vT; varying vec4 vC; varying vec3 vL; varying vec3 vD;
const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
vec3 cap(vec3 E, float top) { float l = dot(E, LW) / top; return l > 0.7 ? E * ((0.7 + 0.6 * (1.0 - exp(-(l - 0.7) / 0.6))) / l) : E; }
void main() {
  float m = floor(vC.w + 0.5);
  vec2 uv = vT, dx = dFdx(uv), dy = dFdy(uv);
  vec3 wx = dFdx(vW), wy = dFdy(vW);
  vec3 N = normalize(vN.xyz), E2 = normalize(cameraPosition - vW);
  float ao = vN.w, ll = length(vD);
  vec3 L = ll > 0.01 ? vD / ll : vec3(0.0, 1.0, 0.0);
  vec3 col;
  if (m < 10.5) {
    vec3 alb = vC.rgb;
    if (m < 9.5) {
      bool silver = m > 8.5;
      vec4 t = textureGrad(kLeaf, vec3(uv, silver ? 3.0 : m), dx, dy);
      if (t.a < 0.4) discard;
      // Silver Bismarck fronds keep the fan's structure in a blue-grey tone.
      alb *= silver ? mix(t.rgb, vec3(0.92, 1.08, 1.2) * dot(t.rgb, LW), 0.6) * 0.9 : t.rgb;
    } else {
      float rib = 1.0 - smoothstep(0.0, 0.2, abs(uv.x - 0.5));
      alb *= (0.85 + 0.3 * uv.y) * (1.0 + 0.4 * rib);
    }
    alb = mix(vec3(dot(alb, LW)), alb, kK.z) * kK.w;
    vec3 E = cap(vL * kK2.y, 1.25);
    // Light through a leaf comes out warmer and greener.
    float thru = clamp(0.7 - dot(N, L), 0.0, 1.0);
    vec3 lit = E * alb * (1.0 + vec3(0.3, 0.26, 0.04) * thru) * mix(0.2, 1.25, ao * ao);
    vec3 amb = kAmb * kK.y * 0.85 * (0.6 + 0.4 * N.y) * mix(0.25, 1.0, ao);
    float sp = pow(clamp(dot(N, normalize(L + E2)), 0.0, 1.0), 14.0) * 0.012 * ao;
    col = lit + alb * amb + E * sp * kK2.w;
  } else if (m > 11.5 && m < 12.5) {
    col = vC.rgb * kK2.x;
  } else if (m > 13.5 && m < 14.5) {
    col = textureGrad(kSign, uv, dx, dy).rgb * vC.rgb * kK2.x * 1.3;
  } else if (m > 12.5 && m < 13.5) {
    // Still water of a basin mirrors the dusk sky.
    vec2 w = vW.xz * 3.0; vec3 Nw = normalize(vec3(sin(w.x + sin(w.y * 1.3)) * 0.03, 1.0, cos(w.y * 1.1 + w.x * 0.7) * 0.03));
    float fr = 0.04 + 0.96 * pow(1.0 - clamp(dot(Nw, E2), 0.0, 1.0), 5.0);
    col = vec3(0.006, 0.01, 0.012) + kAmb * vec3(0.5, 0.7, 1.3) * (0.3 + 2.2 * fr);
  } else {
    vec3 alb = vC.rgb; vec2 nx = vec2(0.0); float cav = 1.0, gloss = 0.08;
    if (m > 39.5) {
      float fp = sqrt(length(dx) * length(dy));
      PbrSample s = pbrSampleLod(int(m - 40.0), uv, dx, dy, 1.0 - smoothstep(0.1, 0.35, fp));
      alb *= max(1.0 + (s.rel - 1.0) * 1.3, vec3(0.05));
      nx = s.normal * 1.2; cav = s.ao * mix(0.85, 1.1, s.height); gloss = clamp(0.6 - s.rough, 0.0, 0.6);
      vec4 q = pbrMacro(uv * 0.13 + 0.21, dx * 0.13, dy * 0.13);
      alb *= mix(0.78, 1.12, q.r);
    } else if (m > 19.5) {
      vec3 c = vec3(uv, m - 20.0);
      vec3 t = textureGrad(kScan, c, dx, dy).rgb, d = textureGrad(kScanD, c, dx, dy).rgb;
      if (m > 25.5 && m < 26.5) {
        // Split rock: keep the scan's structure around the chosen tone.
        vec3 mean = textureLod(kScan, vec3(0.5, 0.5, 6.0), 9.0).rgb;
        alb *= max(1.0 + (t / max(mean, vec3(0.02)) - 1.0) * kK2.z, vec3(0.1));
        nx = (d.rg * 2.0 - 1.0) * 1.6;
      } else { alb *= t; nx = (d.rg * 2.0 - 1.0) * 1.2; }
      cav = mix(0.65, 1.15, d.b);
    }
    vec3 Nb = pbrPerturb(N, wx, wy, dx, dy, nx);
    float rel = clamp(1.0 + 1.5 * (dot(Nb, L) - dot(N, L)), 0.45, 1.6);
    vec3 E = cap(vL * kK.x, m > 25.5 && m < 26.5 ? 1.6 : 2.2);
    vec3 amb = kAmb * kK.y * (0.62 + 0.38 * Nb.y + 0.12 * Nb.x);
    col = alb * (E * rel * mix(0.6, 1.0, ao) * cav + amb * ao * cav);
    col += E * pow(clamp(dot(Nb, normalize(L + E2)), 0.0, 1.0), 24.0) * gloss * 0.3 * kK2.w;
  }
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 40.0) * gaT.x, vW), 1.0);
}`;

export function kitMaterial(a: NatureAssets, gaT: THREE.IUniform) {
  const u = { kK: { value: new THREE.Vector4(1.15, 1.05, 0.82, 1.2) }, kK2: { value: new THREE.Vector4(1, 1.2, 0.9, 0.7) }, kAmb: { value: new THREE.Vector3(0.1, 0.115, 0.15) } };
  const sheet = signSheet();
  const m = new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ ...u, ...pbrUniforms, gaT, kSign: { value: sheet }, kLeaf: { value: a.leafA }, kScan: { value: a.scanA }, kScanD: { value: a.scanD } }),
    vertexShader: VERT, fragmentShader: fogGlsl() + pbrGlsl + FRAG, side: THREE.DoubleSide,
  });
  m.name = 'it-garden-c';
  m.addEventListener('dispose', () => sheet.dispose());
  return { m, u };
}
