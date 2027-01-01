// Light from placed fixtures, after the `fixtures` trial. Diffuse light is baked once into
// vertices.
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import { STRIDE, norm, rgb, type Buf, type V } from '../../stretch/dress/geo';
import type { Plan } from './plan';

export interface Fixture {
  p: V;
  c: V;
  /** Irradiance at 1 m on the beam axis, in exposed units. */
  k: number;
  range: number;
  dir?: V;
  cone?: number; inner?: number;
  size?: number;
  leak?: number;
  flood?: boolean;
  hex: number;
  /** Route position, for ordering. */
  s: number;
}
export const fixture = (s: number, p: V, hex: number, k: number, range: number, o: Partial<Fixture> = {}): Fixture => ({ s, p, c: rgb(hex), k, range, hex, ...o });
export const aim = (a: V, b: V): V => norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);

export const T = { asphalt: 0, concrete: 1, worn: 2, paint: 20, metal: 21, pic: 22, glow: 24 } as const;
/** Scan layers, then a noise layer, then the normal maps of the scans. */
const NOISE = 3;
export const TILE_LAYERS = 7;

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

interface Pre { l: Fixture; outer: number; inner: number; r2: number; soft: number; leak: number }

/** CPU evaluation of the same falloff, cone and barrier shadow the trial used per pixel. */
export class Rig {
  private cells = new Map<number, Pre[]>();
  readonly list: Pre[];
  constructor(lights: Fixture[], private plan: Plan) {
    this.list = lights.map((l) => {
      const cone = l.cone ?? 1.2;
      return { l, outer: l.dir ? Math.cos(cone) : -2, inner: l.dir ? Math.cos(l.inner ?? cone * 0.5) : -1, r2: l.range * l.range, soft: (l.size ?? 0.15) ** 2 + 0.25, leak: l.leak ?? 0.02 };
    });
    for (const f of this.list) {
      const { p, range: r } = f.l;
      for (let i = Math.floor((p[0] - r) / 8); i <= Math.floor((p[0] + r) / 8); i++) for (let j = Math.floor((p[2] - r) / 8); j <= Math.floor((p[2] + r) / 8); j++) {
        const k = i * 4096 + j; let c = this.cells.get(k); if (!c) this.cells.set(k, (c = [])); c.push(f);
      }
    }
  }
  /** Irradiance from one fixture before the cosine term. */
  one(f: Pre, x: number, y: number, z: number) {
    const l = f.l, dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= f.r2) return 0;
    const d = Math.sqrt(d2) + 1e-4;
    const beam = l.dir ? f.leak + (1 - f.leak) * ss(f.outer, f.inner, -(dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / d) : 1;
    let w = 1 - (d2 / f.r2) ** 2; w *= w;
    return (l.k * beam * w) / (d2 + f.soft);
  }
  /** Sum at a point. `dir` receives the weighted direction toward the light. */
  eval(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: V, dir?: V, wrap = 0) {
    out[0] = out[1] = out[2] = 0;
    if (dir) dir[0] = dir[1] = dir[2] = 0;
    const c = this.cells.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8));
    if (!c) return;
    const L = this.plan.loc(x, z), behind = L && L.out > 0.55 && L.out < 14 ? L : null;
    let ox = 0, oz = 0;
    if (behind) { const q = this.plan.st[behind.i], sg = behind.d > 0 ? 1 : -1; ox = q.l[0] * sg; oz = q.l[2] * sg; }
    for (const f of c) {
      const l = f.l, dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= f.r2) continue;
      const d = Math.sqrt(d2) + 1e-4, nd = ((dx * nx + dy * ny + dz * nz) / d + wrap) / (1 + wrap);
      if (nd <= 0) continue;
      let e = this.one(f, x, y, z) * nd;
      if (e <= 1e-5) continue;
      if (behind && l.flood) {
        const o = behind.out - 0.3, toL = -(dx * ox + dz * oz);
        if (toL > o) { const h = y + dy * (o / toL) - behind.y, pen = 0.04 + o * 0.06; e *= ss(1 - pen, 1 + pen, h); }
      }
      out[0] += l.c[0] * e; out[1] += l.c[1] * e; out[2] += l.c[2] * e;
      if (dir) { dir[0] += (dx / d) * e; dir[1] += (dy / d) * e; dir[2] += (dz / d) * e; }
    }
  }
  /** Bake direct light and bounce into a solid buffer. */
  bake(b: Buf, bounce: (x: number, y: number, z: number, nx: number, ny: number, nz: number, o: V) => void) {
    const a = b.a, o: V = [0, 0, 0], g: V = [0, 0, 0], cache = new Map<number, number>();
    for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
      if (a[i + 12] === T.glow) continue;
      // Vertices that coincide and face alike share one evaluation.
      const key = ((Math.round(a[i] * 6) * 73856093) ^ (Math.round(a[i + 1] * 6) * 19349663) ^ (Math.round(a[i + 2] * 6) * 83492791) ^ (Math.round(a[i + 3] * 3) * 31 + Math.round(a[i + 4] * 3) * 7 + Math.round(a[i + 5] * 3))) | 0;
      const hit = cache.get(key);
      if (hit !== undefined) { a[i + 16] = a[hit + 16]; a[i + 17] = a[hit + 17]; a[i + 18] = a[hit + 18]; a[i + 19] = 1; continue; }
      cache.set(key, i);
      const x = a[i], y = a[i + 1], z = a[i + 2], nx = a[i + 3], ny = a[i + 4], nz = a[i + 5];
      this.eval(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, nx, ny, nz, o, undefined, a[i + 12] === T.metal ? 0.5 : 0.1);
      bounce(x, y, z, nx, ny, nz, g);
      // Soft shoulder keeps surfaces right beside a lamp in range.
      const m = Math.max(o[0], o[1], o[2]), k = m > 5 ? (5 + (m - 5) / (1 + (m - 5) / 4)) / m : 1;
      a[i + 16] = o[0] * k + g[0]; a[i + 17] = o[1] * k + g[1]; a[i + 18] = o[2] * k + g[2];
      a[i + 19] = 1;
    }
  }
}

const VERT = /* glsl */ `
attribute vec2 dUv; attribute vec4 dCol; attribute vec4 dSurf; attribute vec4 dLight;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vCol; flat varying vec4 vS; varying vec4 vR;
void main() {
  vW = position; vN = normal; vUv = dUv; vCol = dCol; vS = dSurf; vR = dLight;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const COMMON = /* glsl */ `
uniform vec4 fK; uniform vec4 fM;
uniform highp sampler2DArray fTiles; uniform sampler2D fAtlas;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vCol; flat varying vec4 vS; varying vec4 vR;
vec3 skyRad(float y) { return mix(vec3(0.022, 0.023, 0.030), vec3(0.010, 0.012, 0.018), clamp(y, 0.0, 1.0)) * fK.z; }
`;

const SOLID = /* glsl */ `
float fScale(int i) { return i == 0 ? 3.2 : i == 2 ? 3.0 : 2.0; }
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  int id = int(vS.x + 0.5);
  vec3 alb = vCol.rgb, emit = vec3(0.0);
  if (id == ${T.glow}) { gl_FragColor = vec4(srApplyFog(min(alb * vS.y * fM.w, vec3(60.0)) * fK.x, vW), 1.0); return; }
  float ao = vCol.a, rough = vS.z > 0.0 ? vS.z : 0.6, metal = 0.0;
  vec3 dx = dFdx(vW), dy = dFdy(vW); vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  if (id < 8) {
    float sc = 1.0 / fScale(id);
    vec3 c = pow(textureGrad(fTiles, vec3(vUv * sc, float(id)), ux * sc, uy * sc).rgb, vec3(2.2));
    // Half the scan's contrast: clean precast concrete.
    alb = min(alb * mix(vec3(1.0), c / 0.325, 0.6), vec3(0.9));
    #ifdef RELIEF
    vec3 q = textureGrad(fTiles, vec3(vUv * sc, float(id + ${NOISE + 1})), ux * sc, uy * sc).rgb;
    vec3 p2 = cross(dy, N), p1 = cross(N, dx), Tg = p2 * ux.x + p1 * uy.x, Bt = p2 * ux.y + p1 * uy.y;
    float im = inversesqrt(max(max(dot(Tg, Tg), dot(Bt, Bt)), 1e-20));
    vec2 bn = (q.xy * 2.0 - 1.0) * 0.5;
    N = normalize(N + (Tg * bn.x + Bt * bn.y) * im);
    #endif
  } else if (id == ${T.metal}) metal = 0.6;
  else if (id == ${T.pic}) { alb *= textureGrad(fAtlas, vUv, ux, uy).rgb; emit = alb * vS.y; }
  vec3 L = vR.rgb * fK.y;
  // Relief catches the overhead floodlights.
  float bump = clamp(1.0 + (N.y - normalize(vN).y) * 1.5, 0.7, 1.3);
  vec3 amb = mix(vec3(0.012), skyRad(N.y) * 1.4, N.y * 0.5 + 0.5) * ao;
  float NoV = max(dot(N, V), 1e-3), fr = pow(clamp(1.0 - NoV, 0.0, 1.0), 5.0);
  vec3 sheen = (L * 0.5 + amb) * (0.03 + 0.25 * fr) * (1.0 - rough) * fM.z;
  vec3 col = alb * (L * bump * mix(1.0, ao, 0.6) + amb);
  if (metal > 0.0) col = alb * (L * 0.55 + amb * 2.0) * ao;
  col += sheen * ao + emit * fM.w;
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 60.0) * fK.x, vW), 1.0);
}`;

const FENCE = /* glsl */ `
float wire(float x, float pitch, float w) {
  float q = x / pitch, fw = max(fwidth(q), 1e-4), duty = w / pitch;
  float l = clamp((duty * 0.5 - abs(fract(q) - 0.5)) / fw + 0.5, 0.0, 1.0) * min(1.0, duty / fw);
  return mix(l, duty, smoothstep(0.25, 0.7, fw));
}
void main() {
  float a = wire(vUv.x, 0.1, 0.005), b = wire(vUv.y, 0.15, 0.005);
  float cov = 1.0 - (1.0 - a) * (1.0 - b);
  vec3 col = vec3(0.2) * (min(vR.rgb, vec3(3.0)) * fK.y + 0.03);
  gl_FragColor = vec4(srApplyFog(col * fK.x, vW), cov * mix(1.0, 0.6, smoothstep(20.0, 120.0, distance(cameraPosition, vW))));
}`;

export type Uniforms = Record<string, THREE.IUniform>;
export function makeUniforms(tiles: THREE.Texture, atlas: THREE.Texture): Uniforms {
  return {
    // x output scale, y fixture gain, z sky gain
    fK: { value: new THREE.Vector4(0.3, 1, 1, 1) },
    // z sheen, w emission
    fM: { value: new THREE.Vector4(1, 1, 1, 1) },
    fTiles: { value: tiles }, fAtlas: { value: atlas },
  };
}
export function material(u: Uniforms, kind: 'solid' | 'fence', relief = true) {
  const m = new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ ...u }), vertexShader: VERT,
    fragmentShader: fogGlsl() + COMMON + (kind === 'solid' ? SOLID : FENCE),
    defines: relief ? { RELIEF: 1 } : {},
    ...(kind === 'fence' ? { transparent: true, depthWrite: false, side: THREE.DoubleSide } : {}),
  });
  m.name = 'fixtures2-' + kind;
  return m;
}
