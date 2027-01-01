// Every light on the circuit comes from a placed fixture. Fixtures are binned into a ground grid and
// evaluated per pixel with inverse-square falloff, a beam profile and, off the road, a GGX lobe.
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import { norm, rgb, type V } from '../../stretch/dress/geo';
import { ROAD_LIGHT } from '../../trials/fixtures/roadlight';
import { LANES, LANE_S0, LANE_STEP } from './lanes';
import { FADE, S0, S1 } from './plan';

export interface Fixture {
  p: V;
  /** Linear colour. */
  c: V;
  /** Irradiance at 1 m on the beam axis, in exposed units (radiance = albedo * irradiance). */
  k: number;
  range: number;
  /** Beam axis; omitted for a bare bulb. */
  dir?: V;
  /** Outer and inner half-angles in radians. */
  cone?: number; inner?: number;
  /** Radius of the emitting face in metres. */
  size?: number;
  /** Share of output that leaks outside the beam. */
  leak?: number;
  /** Floodlights are blocked by the concrete barrier and also reach the surrounding city. */
  flood?: boolean;
}

/** Mean irradiance the floodlights are levelled to on the road. */
export const ROAD_E = 2.4;
/** Circuit floods throw more output at distant parts of the road and spread wider across it than along it. */
const THROW = 0.75, THROW_REF = 14, THROW_MAX = 3, SQUEEZE = 1.55;
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Irradiance one fixture puts on a surface facing it at p, per unit of k. Mirrors gather() below. */
export function reach(l: Fixture, p: V): number {
  const dx = l.p[0] - p[0], dy = l.p[1] - p[1], dz = l.p[2] - p[2], d2 = dx * dx + dy * dy + dz * dz, r2 = l.range * l.range;
  if (d2 >= r2) return 0;
  const d = Math.sqrt(d2) || 1e-3, c = l.cone ?? 1.2, leak = l.leak ?? 0.02, size = l.size ?? 0.15;
  let beam = 1;
  if (l.dir) {
    let x = dx / d, y = dy / d, z = dz / d;
    if (l.flood) {
      const h = Math.hypot(l.dir[0], l.dir[2]) || 1, sx = -l.dir[2] / h, sz = l.dir[0] / h, u = (x * sx + z * sz) * (SQUEEZE - 1);
      x += sx * u; z += sz * u; const n = Math.hypot(x, y, z); x /= n; y /= n; z /= n;
    }
    beam = leak + (1 - leak) * sstep(Math.cos(c), Math.cos(l.inner ?? c * 0.5), -(x * l.dir[0] + y * l.dir[1] + z * l.dir[2]));
  }
  const w = 1 - (d2 / r2) ** 2, g = l.flood ? Math.min(THROW_MAX, (d2 / THROW_REF ** 2) ** THROW) : 1;
  return (beam * w * w * g) / (d2 + size * size + 0.25);
}
const onGround = (l: Fixture, p: V) => { const dy = l.p[1] - p[1]; return dy <= 0 ? 0 : (reach(l, p) * dy) / Math.hypot(l.p[0] - p[0], dy, l.p[2] - p[2]); };

/** Scale fixtures so that the ground around each receives `want` on average. */
export function level(list: Fixture[], samples: V[], want: number) {
  const M = samples.map((q) => list.map((l) => onGround(l, q)));
  for (let it = 0; it < 12; it++) {
    const num = list.map(() => 0), den = list.map(() => 0);
    M.forEach((row) => {
      let e = 0; row.forEach((r, j) => { e += r * list[j].k; });
      if (e <= 0) return;
      row.forEach((r, j) => { num[j] += r * want; den[j] += r * e; });
    });
    list.forEach((l, j) => { if (den[j] > 0) l.k *= Math.min(1.5, Math.max(0.67, num[j] / den[j])); });
  }
}

export const fixture = (p: V, hex: number, k: number, range: number, o: Partial<Fixture> = {}): Fixture => ({ p, c: rgb(hex), k, range, ...o });
export const aim = (from: V, to: V): V => norm([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);

/** Surface ids understood by the shader. */
export const T = { asphalt: 0, concrete: 1, grass: 2, pave: 3, bark: 4, hedge: 5, formwork: 6, paint: 20, metal: 21, pic: 22, glow: 24, room: 25, leaf: 100 } as const;
const LAYERS = 8, NOISE = 7;
const SCALE = [3.2, 2.0, 2.0, 1.8, 1.6, 1.8, 4.0];
export const KARTS = 4;

const CELL = 8;
/** Ground field: signed metres outside the barrier line, outward x and z, road height. */
export type Field = (x: number, z: number) => [number, number, number, number];

export interface Rig { per: number; uniforms: Record<string, THREE.IUniform>; count: number; dropped: number; dispose(): void }

/** `per` caps the fixtures evaluated in one cell; a multiple of 4. */
export function buildRig(list: Fixture[], field: Field, per = 12): Rig {
  const PER = per;
  const n = list.length, data = new Float32Array(n * 16);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  list.forEach((l, i) => {
    const d = l.dir ?? [0, -1, 0], outer = l.dir ? Math.cos(l.cone ?? 1.2) : -2, inner = l.dir ? Math.cos(l.inner ?? (l.cone ?? 1.2) * 0.5) : -1;
    data.set([...l.p, l.range, l.c[0] * l.k, l.c[1] * l.k, l.c[2] * l.k, l.size ?? 0.15, ...d, outer, inner, l.leak ?? 0.02, l.flood ? 1 : 0, 0], i * 16);
    x0 = Math.min(x0, l.p[0] - l.range); z0 = Math.min(z0, l.p[2] - l.range); x1 = Math.max(x1, l.p[0] + l.range); z1 = Math.max(z1, l.p[2] + l.range);
  });
  const W = Math.ceil((x1 - x0) / CELL), H = Math.ceil((z1 - z0) / CELL);
  const grid = new Float32Array(W * H * PER).fill(-1);
  let dropped = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const cx = x0 + (i + 0.5) * CELL, cz = z0 + (j + 0.5) * CELL, hits: [number, number][] = [];
    list.forEach((l, q) => {
      const dx = Math.max(0, Math.abs(l.p[0] - cx) - CELL / 2), dz = Math.max(0, Math.abs(l.p[2] - cz) - CELL / 2), d2 = dx * dx + dz * dz;
      if (d2 < l.range * l.range) hits.push([l.k / (d2 + 100), q]);
    });
    hits.sort((a, b) => b[0] - a[0]);
    dropped = Math.max(dropped, hits.length - PER);
    hits.slice(0, PER).forEach((h, q) => { grid[(j * W + i) * PER + q] = h[1]; });
  }
  const tex = (a: Float32Array, w: number, h: number) => { const t = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  const lights = tex(data, 4, n), cells = tex(grid, W * (PER / 4), H);
  const FW = W * 4, FH = H * 4, fd = new Float32Array(FW * FH * 4);
  for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) fd.set(field(x0 + (i + 0.5) * 2, z0 + (j + 0.5) * 2), (j * FW + i) * 4);
  const fld = tex(fd, FW, FH);
  const lanes = tex(Float32Array.from([...LANES.flatMap((r) => r.slice(0, 4)), ...LANES.flatMap((r) => [...r.slice(4), 0])]), LANES.length, 2);
  const v4 = () => Array.from({ length: KARTS }, () => new THREE.Vector4());
  return {
    per, count: n, dropped,
    uniforms: {
      fLights: { value: lights }, fField: { value: fld }, fCells: { value: cells }, fLanes: { value: lanes }, fGrid: { value: new THREE.Vector4(x0, z0, W, H) },
      // x output scale, y fixture gain, z sky gain, w bounce gain
      fK: { value: new THREE.Vector4(0.17, 1, 1, 1) },
      // x road albedo, y road gain, z specular gain, w emission gain
      fM: { value: new THREE.Vector4(0.1, 1, 1, 1) },
      // x leaf gain, y crowd gain, z kart shadow, w time
      fN: { value: new THREE.Vector4(1, 1, 1, 0) },
      // Per kart: x, z, forward x, forward z; then the ground shift per metre of height of its two key floods.
      fKart: { value: v4() }, fCast: { value: v4() }, fCastK: { value: v4() },
    },
    dispose() { lights.dispose(); cells.dispose(); fld.dispose(); lanes.dispose(); },
  };
}

const VERT = /* glsl */ `
attribute vec2 dUv; attribute vec4 dCol; attribute vec4 dSurf; attribute vec4 dLight;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vCol; flat varying vec4 vS; varying vec4 vR;
void main() {
  vW = position; vN = normal; vUv = dUv; vCol = dCol; vS = dSurf; vR = dLight;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const COMMON = (PER: number) => /* glsl */ `
uniform highp sampler2D fField; uniform highp sampler2D fLights; uniform highp sampler2D fCells; uniform vec4 fGrid; uniform vec4 fK; uniform vec4 fM; uniform vec4 fN;
uniform highp sampler2DArray fTiles; uniform sampler2D fAtlas;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vCol; flat varying vec4 vS; varying vec4 vR;
float fScale(int i) { float a[7] = float[7](${SCALE.map((s) => s.toFixed(2)).join(', ')}); return a[i]; }
#define FPI 3.14159265
float fLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// Night sky glow over the city, in exposed units.
vec3 skyRad(vec3 d) { return mix(vec3(0.022, 0.023, 0.030), vec3(0.010, 0.012, 0.018), clamp(d.y, 0.0, 1.0)) * fK.z; }

vec4 fieldAt(vec2 p) {
  ivec2 sz = textureSize(fField, 0); vec2 q = (p - fGrid.xy) * 0.5 - 0.5; ivec2 i = clamp(ivec2(floor(q)), ivec2(0), sz - 2); vec2 f = clamp(q - vec2(i), 0.0, 1.0);
  vec4 a = texelFetch(fField, i, 0), b = texelFetch(fField, i + ivec2(1, 0), 0), c = texelFetch(fField, i + ivec2(0, 1), 0), d = texelFetch(fField, i + ivec2(1, 1), 0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// Visibility past the 1 m barrier when the light and the point lie on opposite sides.
float wallVis(vec4 F, vec3 P, vec3 Lp) {
  if (F.x < 0.55 || F.x > 14.0) return 1.0;
  float out_ = F.x - 0.3, toL = -dot(Lp.xz - P.xz, F.yz);
  if (toL <= out_) return 1.0;
  float t = out_ / toL, h = mix(P.y, Lp.y, t) - F.w, pen = 0.04 + out_ * 0.06;
  return smoothstep(1.0 - pen, 1.0 + pen, h);
}

// Sum of fixture light.
void gather(vec3 P, vec3 N, vec3 V, float rough, vec3 F0, out vec3 dif, out vec3 spe) {
  dif = vec3(0.0); spe = vec3(0.0);
#ifdef F_ROAD
  vec4 FLD = vec4(0.0);
#else
  vec4 FLD = fieldAt(P.xz);
#endif
  ivec2 cell = ivec2(floor((P.xz - fGrid.xy) / ${CELL}.0));
  if (cell.x < 0 || cell.y < 0 || cell.x >= int(fGrid.z) || cell.y >= int(fGrid.w)) return;
  float a = max(rough * rough, 0.004), NoV = clamp(dot(N, V), 1e-3, 1.0);
  for (int g = 0; g < ${PER / 4}; g++) {
    vec4 ids = texelFetch(fCells, ivec2(cell.x * ${PER / 4} + g, cell.y), 0);
    for (int j = 0; j < 4; j++) {
      if (ids[j] < 0.0) { g = 99; break; }
      int id = int(ids[j]);
      vec4 A = texelFetch(fLights, ivec2(0, id), 0);
      vec3 D = A.xyz - P; float d2 = dot(D, D), r2 = A.w * A.w;
      if (d2 >= r2) continue;
      float dist = sqrt(d2); vec3 L = D / dist;
      float nl = dot(N, L), nd = max(nl, 0.0);
      if (nd <= 0.0) continue;
      vec4 B = texelFetch(fLights, ivec2(1, id), 0), C = texelFetch(fLights, ivec2(2, id), 0), E = texelFetch(fLights, ivec2(3, id), 0);
      vec3 Lb = L;
      if (E.z > 0.5) { vec2 sd = normalize(vec2(-C.z, C.x) + 1e-5); Lb.xz += sd * dot(L.xz, sd) * ${(SQUEEZE - 1).toFixed(2)}; Lb = normalize(Lb); }
      float beam = mix(E.y, 1.0, smoothstep(C.w, E.x, dot(-Lb, C.xyz)));
      float w = 1.0 - (d2 / r2) * (d2 / r2); w *= w;
      float thr = E.z > 0.5 ? min(pow(d2 / ${(THROW_REF ** 2).toFixed(1)}, ${THROW}), ${THROW_MAX.toFixed(1)}) * wallVis(FLD, P, A.xyz) : 1.0;
      vec3 irr = B.rgb * (beam * w * thr / (d2 + B.w * B.w + 0.25));
      dif += irr * nd;
#ifndef F_ROAD
      {
        vec3 H = normalize(L + V);
        float NoH = max(dot(N, H), 0.0), VoH = max(dot(V, H), 0.0);
        float aa = clamp(a + B.w / (2.0 * dist), 0.004, 1.0), a2 = aa * aa;
        float dn = NoH * NoH * (a2 - 1.0) + 1.0;
        float D_ = a2 / (FPI * dn * dn);
        float kk = aa * 0.5, vis = 0.25 / ((nl * (1.0 - kk) + kk) * (NoV * (1.0 - kk) + kk));
        vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - VoH, 0.0, 1.0), 5.0);
        spe += irr * (FPI * D_ * vis * nl) * F;
      }
#endif
    }
  }
  dif *= fK.y; spe *= fK.y * fM.z;
}

vec3 envBRDF(vec3 F0, float rough, float NoV) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022), c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = rough * c0 + c1; float a004 = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  vec2 AB = vec2(-1.04, 1.04) * a004 + r.zw;
  return F0 * AB.x + AB.y;
}
`;

const SOLID = /* glsl */ `
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  int id = int(vS.x + 0.5);
  vec3 alb = vCol.rgb, F0 = vec3(0.04), emit = vec3(0.0);
  float ao = vCol.a, rough = vS.z > 0.0 ? vS.z : 0.6;
  vec3 dx = dFdx(vW), dy = dFdy(vW); vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  if (id == ${T.glow}) { gl_FragColor = vec4(srApplyFog(alb * vS.y * fM.w * fK.x, vW), 1.0); return; }
  if (id < ${NOISE}) {
    float sc = 1.0 / fScale(id);
    vec3 c = pow(textureGrad(fTiles, vec3(vUv * sc, float(id)), ux * sc, uy * sc).rgb, vec3(2.2));
    vec3 q = textureGrad(fTiles, vec3(vUv * sc, float(id + ${LAYERS})), ux * sc, uy * sc).rgb;
    alb = min(alb * c / 0.325, vec3(0.9));
    rough = clamp(rough + (q.b - 0.5) * 0.3, 0.3, 1.0);
    vec3 p2 = cross(dy, N), p1 = cross(N, dx);
    vec3 Tg = p2 * ux.x + p1 * uy.x, Bt = p2 * ux.y + p1 * uy.y;
    float im = inversesqrt(max(max(dot(Tg, Tg), dot(Bt, Bt)), 1e-20));
    vec2 bn = (q.xy * 2.0 - 1.0) * 0.6;
    N = normalize(N + (Tg * bn.x + Bt * bn.y) * im);
  } else if (id == ${T.metal}) {
    F0 = mix(F0, alb, 0.7); alb *= 0.3;
  } else if (id == ${T.pic}) {
    vec3 c = textureGrad(fAtlas, vUv, ux, uy).rgb;
    // Printed vinyl, slightly faded.
    alb *= mix(vec3(fLum(c)), c, 0.88);
    emit = c * vS.y * fM.w;
  } else if (id == ${T.room}) {
    // Interiors carry the light of their own fittings.
    vec3 c = textureGrad(fAtlas, vUv, ux, uy).rgb * vCol.rgb;
    gl_FragColor = vec4(srApplyFog((c + c * c * 2.0) * vS.y * ao * fM.w * fK.x, vW), 1.0); return;
  } else {
    vec2 m = vec2(vW.x + vW.z, vW.y) * 0.3;
    alb *= 1.0 + (textureLod(fTiles, vec3(m, ${NOISE}.0), 2.0).r - 0.5) * 0.25;
  }
  vec3 dif, spe; gather(vW, N, V, rough, F0, dif, spe);
  dif *= vR.w * mix(1.0, ao, 0.5); spe *= vR.w;
  vec3 amb = mix(vec3(0.012), skyRad(N) * 1.4, N.y * 0.5 + 0.5) * ao + vR.xyz * fK.w * ao;
  float NoV = clamp(dot(N, V), 1e-3, 1.0);
  vec3 R = reflect(-V, N);
  vec3 envc = mix(vR.xyz * 0.5 + vec3(0.01), skyRad(R) * 2.0 + vR.xyz * 0.25, smoothstep(-0.2, 0.3, R.y));
  vec3 col = alb * (dif + amb) + spe + envBRDF(F0, rough, NoV) * envc * ao + emit;
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 60.0) * fK.x, vW), 1.0);
}`;

// Foliage carries its fixture light per vertex, so overlapping cards stay cheap.
const LEAF = /* glsl */ `
uniform vec4 fK; uniform vec4 fN; uniform highp sampler2DArray fLeaves;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vCol; flat varying vec4 vS; varying vec4 vR;
void main() {
  vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  vec4 c = textureGrad(fLeaves, vec3(vUv, floor(vS.x - ${T.leaf}.0 + 0.5)), ux, uy);
  float lod = clamp(log2(max(max(length(ux), length(uy)) * 512.0, 1.0)), 0.0, 6.0);
  if (c.a < 0.45 - lod * 0.05) discard;
  vec3 alb = min(c.rgb * vCol.rgb, vec3(0.6));
  alb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, 0.75);
  vec3 col = alb * (vR.rgb * fK.y * fN.x + vec3(0.02, 0.022, 0.03) * fK.z * vCol.a);
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 60.0) * fK.x, vW), 1.0);
}`;

const ROAD = /* glsl */ `
uniform highp sampler2D fLanes; uniform vec4 fKart[${KARTS}]; uniform vec4 fCast[${KARTS}]; uniform vec4 fCastK[${KARTS}];
float ln(float d, float w, float fw) { return clamp((w - abs(d)) / fw + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / fw); }
float band(float x, float a, float b, float fw) { return clamp((x - a) / fw + 0.5, 0.0, 1.0) * clamp((b - x) / fw + 0.5, 0.0, 1.0); }
float seg(vec2 p, vec2 a, vec2 b, float r) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r; }
float head(vec2 p, vec2 t, vec2 dir, float l, float w) {
  vec2 q = p - t; float y = -dot(q, dir), x = abs(dot(q, vec2(dir.y, -dir.x)));
  return max(max(-y, y - l), (x - y * w) / sqrt(1.0 + w * w));
}
// Lane arrow; x to the driver's right, y forward. Bits: 1 through, 2 left, 4 right.
float arrow(vec2 p, int k) {
  float d = 9.0; bool thru = (k & 1) != 0;
  if (thru) d = min(seg(p, vec2(0.0, -3.0), vec2(0.0, 1.2), 0.09), head(p, vec2(0.0, 3.0), vec2(0.0, 1.0), 2.0, 0.2));
  for (int i = 0; i < 2; i++) {
    if ((k & (2 << i)) == 0) continue;
    vec2 q = vec2(i == 0 ? -p.x : p.x, p.y);
    if (thru) {
      vec2 a = vec2(0.0, -1.8), b = vec2(0.4, -0.7), dir = normalize(b - a);
      d = min(d, min(seg(q, a, b, 0.08), head(q, b + dir * 1.1, dir, 1.3, 0.24)));
    } else {
      vec2 a = vec2(-0.3, -3.0), b = vec2(-0.3, 0.2), c = vec2(0.05, 1.3), dir = normalize(c - b);
      d = min(d, min(min(seg(q, a, b, 0.09), seg(q, b, c, 0.09)), head(q, c + dir * 1.6, dir, 1.8, 0.24)));
    }
  }
  return d;
}
float rbox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
// Shadow of a kart body and driver thrown along 'sh' (ground shift per metre of height).
float thrown(vec2 l, vec2 sh) {
  float o = 0.0;
  for (int i = 0; i < 6; i++) {
    float h = 0.12 + float(i) * 0.08; vec2 q = l - sh * h; float pen = 0.025 + h * length(sh) * 0.07;
    float body = min(rbox(q, vec2(0.45, 0.9), 0.25), rbox(abs(q) - vec2(0.6, 0.65), vec2(0.14, 0.26), 0.08));
    o = max(o, 1.0 - smoothstep(-pen, pen, body));
  }
  vec2 a = l - sh * 0.5 - vec2(0.0, -0.15), b = sh * 0.6;
  float t = clamp(dot(a, b) / max(dot(b, b), 1e-4), 0.0, 1.0), r = length(a - b * t) - mix(0.26, 0.16, t);
  return max(o, 1.0 - smoothstep(-0.04, 0.06, r));
}
${ROAD_LIGHT}void main() {
  vec3 G = normalize(vN), V = normalize(cameraPosition - vW);
  vec2 uv = vUv; float d = uv.x, s = uv.y, hw = vR.x, line = vR.y, arrowAt = vR.z;
  vec2 dx = dFdx(uv), dy = dFdy(uv); float fx = max(fwidth(d), 1e-4), fy = max(fwidth(s), 1e-4), fw = max(fx, fy);

  // The real street layout under this point.
  float li = clamp((s - ${LANE_S0}.0) / ${LANE_STEP}.0, 0.0, ${(LANES.length - 1.001).toFixed(3)});
  int i0 = int(li); float lf = li - float(i0);
  vec4 A0 = texelFetch(fLanes, ivec2(i0, 0), 0), A1 = texelFetch(fLanes, ivec2(i0 + 1, 0), 0);
  int pick = lf < 0.5 ? i0 : i0 + 1;
  vec4 A = A0.z == A1.z ? vec4(mix(A0.xy, A1.xy, lf), (lf < 0.5 ? A0 : A1).zw) : (lf < 0.5 ? A0 : A1);
  vec4 B = texelFetch(fLanes, ivec2(pick, 1), 0);
  float x = A.x - d, W = A.y, n = A.z, R = W * n;
  float lane = floor(x / W), lx = x - (lane + 0.5) * W, inL = step(0.0, x) * step(x, R);

  // Dry circuit asphalt: fine grain at several scales, a trace of broad tone, rubber and tyre wear.
  const float F1 = 1.0 / 2.0, F2 = 1.0 / 2.3, F3 = 1.0 / 4.7;
  float c1 = textureGrad(fTiles, vec3(uv * F1, 0.0), dx * F1, dy * F1).g - 0.6;
  float c2 = textureGrad(fTiles, vec3(uv.yx * F2 + 0.37, ${NOISE}.0), dx.yx * F2, dy.yx * F2).g - 0.5;
  float c3 = textureGrad(fTiles, vec3(uv * F3 + 0.61, 0.0), dx * F3, dy * F3).g - 0.6;
  vec2 q = textureGrad(fTiles, vec3(uv * F1, ${LAYERS}.0), dx * F1, dy * F1).xy * 2.0 - 1.0;
  vec2 M1 = vec2(1.0 / 24.0, 1.0 / 60.0), M2 = vec2(1.0 / 9.0, 1.0 / 30.0);
  vec3 m = textureGrad(fTiles, vec3(uv * M1, ${NOISE}.0), dx * M1, dy * M1).rgb - 0.5;
  vec3 m2 = textureGrad(fTiles, vec3(uv * M2, ${LAYERS + NOISE}.0), dx * M2, dy * M2).rgb - 0.5;
  float grain = c1 * 1.5 + c2 * 0.35 + c3 * 0.9;
  float rq = (d - line) / 1.8, rubber = exp(-rq * rq) * clamp(0.8 + m.b + m2.g * 1.2, 0.0, 1.4);
  float wq = (abs(lx) - 0.85) / 0.4, wheel = inL * exp(-wq * wq);
  // Seams where the surfacing was laid in strips.
  float seam = ln(x - W * floor(x / W + 0.5) - 0.4, 0.02, fx) * inL;
  vec3 alb = vec3(fM.x) * (1.0 + grain + m.r * 0.16 + m.b * 0.08 + m2.r * 0.08) * (1.0 - 0.2 * rubber - 0.07 * wheel - 0.08 * seam);

  float edgeI = floor(x / W + 0.5), ed = x - edgeI * W;
  float inner = step(0.5, edgeI) * step(edgeI, n - 0.5);
  int bus = int(A.w + 0.5); float isBus = bus > 0 && edgeI < 1.5 ? 1.0 : 0.0;
  float dash = band(mod(s, 9.0), 0.0, 3.0, fy);
  float white = ln(ed, 0.07, fx) * inner * (1.0 - isBus) * dash;
  float yellow = 0.0, red = 0.0;
  if (isBus > 0.5 && inner > 0.5) {
    float bk = bus > 4 ? band(mod(s, 2.0), 0.0, 1.0, fy) : 1.0; int kind = bus & 3;
    if (kind != 3) yellow = ln(ed, 0.14, fx) * bk;
    if (kind != 2) red = ln(ed + (kind == 1 ? 0.28 : 0.0), kind == 1 ? 0.08 : 0.14, fx) * bk;
  }
  float kl = -x, kr = x - R;
  if (B.x > 1.5) yellow = max(yellow, max(ln(kl - 0.05, 0.06, fx), ln(kl - 0.28, 0.06, fx))); else if (B.x > 0.5) white = max(white, ln(kl, 0.08, fx));
  if (B.y > 1.5) yellow = max(yellow, max(ln(kr - 0.05, 0.06, fx), ln(kr - 0.28, 0.06, fx))); else if (B.y > 0.5) white = max(white, ln(kr, 0.08, fx));
  float e = hw - abs(d);
  if (inL > 0.5 && abs(s - arrowAt) < 3.6 && !(bus > 0 && lane < 0.5)) {
    int k = (int(B.z + 0.5) >> (int(lane) * 3)) & 7;
    float am = max(fx, min(fy, fx * 3.0)) * 0.7;
    white = max(white, 1.0 - smoothstep(-am, am, arrow(vec2(lx, s - arrowAt), k)));
  }
  float keep = mix(clamp(0.76 + (c1 + c3) * 2.0 + c2 * 0.6 + m2.b * 0.7 - rubber * 0.2, 0.35, 1.0), 0.8, smoothstep(0.05, 0.4, fw));
  #define PAINT(mask, colr) alb = mix(alb, (colr) * (fM.x / 0.12), (mask) * keep);
  PAINT(yellow, vec3(0.56, 0.34, 0.03))
  PAINT(white, vec3(0.50))
  PAINT(red, vec3(0.42, 0.06, 0.04))

  vec3 Lx = normalize(cross(G, vec3(0.0, 0.0, 1.0))), Lz = cross(Lx, G);
  vec2 bn = q * 0.5 * (1.0 - smoothstep(0.1, 0.6, fw) * 0.7);
  vec3 N = normalize(G + Lx * bn.x + Lz * bn.y);
  vec3 dif, spe; gather(vW, N, V, 0.8, vec3(0.03), dif, spe);
  dif = evenLight(dif / max(fK.y, 1e-3), ${ROAD_E.toFixed(2)}) * fK.y * roadShape(vW, e, hw);

  float ao = mix(0.6, 1.0, smoothstep(0.0, 0.8, e)), shade = 1.0;
  for (int i = 0; i < ${KARTS}; i++) {
    vec4 K = fKart[i], S = fCastK[i];
    if (S.z <= 0.0) break;
    vec2 k = vW.xz - K.xy;
    if (dot(k, k) > 16.0) continue;
    vec2 rt = vec2(-K.w, K.z), l = vec2(dot(k, rt), dot(k, K.zw));
    vec4 C = fCast[i];
    float t1 = thrown(l, vec2(dot(C.xy, rt), dot(C.xy, K.zw))), t2 = thrown(l, vec2(dot(C.zw, rt), dot(C.zw, K.zw)));
    float core = 1.0 - smoothstep(-0.1, 0.35, rbox(l, vec2(0.55, 0.9), 0.25));
    shade *= (1.0 - clamp(t1 * S.x * fN.z, 0.0, 0.9)) * (1.0 - clamp(t2 * S.y * fN.z, 0.0, 0.9)) * (1.0 - 0.45 * core * S.z);
  }
  vec3 col = alb * (dif * fM.y + skyRad(vec3(0.0, 1.0, 0.0)) * 1.5) * shade * ao;
  float alpha = 1.0;
#ifdef F_FADE
  alpha = smoothstep(0.0, ${FADE}.0, min(s - ${S0}.0, ${S1}.0 - s));
#endif
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 60.0) * fK.x, vW), alpha);
}`;

export interface Maps { tiles: THREE.Texture; atlas: THREE.Texture; leaves: THREE.Texture }

function material(rig: Rig, m: Maps, frag: string, name: string, defs = '') {
  const o = new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ ...rig.uniforms, fTiles: { value: m.tiles }, fAtlas: { value: m.atlas }, fLeaves: { value: m.leaves } }),
    vertexShader: VERT, fragmentShader: defs + fogGlsl() + frag,
  });
  o.name = name;
  return o;
}
export const solidMaterial = (rig: Rig, m: Maps) => material(rig, m, COMMON(rig.per) + SOLID, 'flyer-solid');
export function leafMaterial(rig: Rig, m: Maps) { const o = material(rig, m, LEAF, 'flyer-leaf'); o.side = THREE.DoubleSide; return o; }
export function roadMaterial(rig: Rig, m: Maps, fade = false) {
  const o = material(rig, m, COMMON(rig.per) + ROAD, fade ? 'flyer-road-fade' : 'flyer-road', fade ? '#define F_ROAD\n#define F_FADE\n' : '#define F_ROAD\n');
  if (fade) { o.transparent = true; o.depthWrite = false; }
  o.polygonOffset = true; o.polygonOffsetFactor = -1; o.polygonOffsetUnits = -2;
  return o;
}
export const TILE_LAYERS = LAYERS;
