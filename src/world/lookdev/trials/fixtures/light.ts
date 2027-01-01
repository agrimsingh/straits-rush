// Every light on the circuit comes from a placed fixture. Fixtures are binned into a ground grid and
// evaluated per pixel with inverse-square falloff, a beam profile and, off the road, a GGX lobe.
import { ROAD_PARS, roadUniform } from '../nightfix-road/surface';
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import { norm, rgb, type V } from '../../stretch/dress/geo';
import { ROAD_LIGHT } from './roadlight';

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

/** Circuit floods throw more output at distant parts of the road and spread wider across it than along it. */
const THROW = 0.8, THROW_REF = 14, THROW_MAX = 3, SQUEEZE = 1.7;
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Irradiance one fixture puts on level ground at p, per unit of k. Mirrors gather() below. */
export function reach(l: Fixture, p: V): number {
  const dx = l.p[0] - p[0], dy = l.p[1] - p[1], dz = l.p[2] - p[2], d2 = dx * dx + dy * dy + dz * dz, r2 = l.range * l.range;
  if (d2 >= r2 || dy <= 0) return 0;
  const d = Math.sqrt(d2), c = l.cone ?? 1.2, leak = l.leak ?? 0.02, size = l.size ?? 0.15;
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
  return (beam * w * w * g * (dy / d)) / (d2 + size * size + 0.25);
}

/** Scale fixtures so that the ground around each receives `want` on average. */
export function level(list: Fixture[], samples: V[], want: number) {
  const M = samples.map((q) => list.map((l) => reach(l, q)));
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
export const T = { asphalt: 0, concrete: 1, grass: 2, worn: 3, paint: 20, metal: 21, pic: 22, glow: 24 } as const;
const LAYERS = 5, NOISE = 4;
const SCALE = [3.2, 2.0, 2.0, 3.0];

const CELL = 8;
/** Ground field: signed metres outside the barrier line, outward x and z, road height. */
export type Field = (x: number, z: number) => [number, number, number, number];

export interface Rig { per: number; uniforms: Record<string, THREE.IUniform>; count: number; dropped: number; dispose(): void }

/** `per` caps the fixtures evaluated in one cell; a multiple of 4. */
export function buildRig(list: Fixture[], field: Field, per = 16): Rig {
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
  return {
    per, count: n, dropped,
    uniforms: {
      fLights: { value: lights }, fField: { value: fld }, fCells: { value: cells }, fGrid: { value: new THREE.Vector4(x0, z0, W, H) },
      // x output scale, y fixture gain, z sky gain, w bounce gain
      fK: { value: new THREE.Vector4(0.17, 1, 1, 1) },
      // x road albedo, y road gain, z specular gain, w emission gain
      fM: { value: new THREE.Vector4(0.12, 1, 1, 1) },
      fKart: { value: new THREE.Vector4(0, -999, 0, 0) }, fKartD: { value: new THREE.Vector2(0, 1) }, fKartC: { value: 1 },
    },
    dispose() { lights.dispose(); cells.dispose(); fld.dispose(); },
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
uniform highp sampler2D fField; uniform highp sampler2D fLights; uniform highp sampler2D fCells; uniform vec4 fGrid; uniform vec4 fK; uniform vec4 fM;
uniform vec4 fKart; uniform vec2 fKartD; uniform float fKartC;
uniform highp sampler2DArray fTiles; uniform sampler2D fAtlas;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vCol; flat varying vec4 vS; varying vec4 vR;
float fScale(int i) { float a[4] = float[4](${SCALE.map((s) => s.toFixed(2)).join(', ')}); return a[i]; }
#define FPI 3.14159265


// Night sky glow over the city, in exposed units.
vec3 skyRad(vec3 d) { return mix(vec3(0.022, 0.023, 0.030), vec3(0.010, 0.012, 0.018), clamp(d.y, 0.0, 1.0)) * fK.z; }

// Soft visibility of a light past the kart's body.
float kartVis(vec3 P, vec3 toL, float dist) {
  if (fKart.w <= 0.0) return 1.0;
  vec3 c = fKart.xyz - P; c.y += 0.5;
  if (dot(c.xz, c.xz) > 36.0) return 1.0;
  float t = dot(c, toL);
  if (t < -0.6 || t > dist) return 1.0;
  vec3 q = toL * max(t, 0.0) - c;
  vec3 l = vec3(dot(q.xz, vec2(-fKartD.y, fKartD.x)), q.y, dot(q.xz, fKartD));
  vec3 e = abs(l) - vec3(0.45, 0.22, 0.75);
  float sd = length(max(e, 0.0)) + min(max(e.x, max(e.y, e.z)), 0.0);
  float pen = 0.06 + max(t, 0.0) * 0.07;
  return mix(1.0, smoothstep(-pen, pen, sd), fKart.w * 0.85);
}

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

#ifdef F_ROAD
${ROAD_LIGHT}#endif
// Sum of fixture light.
void gather(vec3 P, vec3 N, vec3 V, float rough, vec3 F0, out vec3 dif, out vec3 spe) {
  dif = vec3(0.0); spe = vec3(0.0);
#ifdef F_ROAD
  vec4 FLD = vec4(0.0);
#else
  vec4 FLD = fieldAt(P.xz);
#endif
  ivec2 cell = ivec2(floor((P.xz - fGrid.xy) / ${CELL}.0));
  if (cell.x < 0 || cell.y < 0 || cell.x >= int(fGrid.z) || cell.y >= int(fGrid.w)) {
#ifdef F_ROAD
    dif = evenLight(dif, 2.4) * fK.y;
#endif
    return;
  }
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
      vec3 irr = B.rgb * (beam * w * thr / (d2 + B.w * B.w + 0.25)) * kartVis(P, L, dist);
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
#ifdef F_ROAD
  dif = evenLight(dif, 2.4);
#endif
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
  vec3 alb = vCol.rgb, F0 = vec3(0.04);
  float ao = vCol.a, rough = vS.z > 0.0 ? vS.z : 0.6;
  vec3 dx = dFdx(vW), dy = dFdy(vW); vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  if (id == ${T.glow}) { gl_FragColor = vec4(srApplyFog(alb * vS.y * fM.w * fK.x, vW), 1.0); return; }
  if (id < ${NOISE}) {
    float sc = 1.0 / fScale(id);
    vec3 c = pow(textureGrad(fTiles, vec3(vUv * sc, float(id)), ux * sc, uy * sc).rgb, vec3(2.2));
    vec3 q = textureGrad(fTiles, vec3(vUv * sc, float(id + ${LAYERS})), ux * sc, uy * sc).rgb;
    alb = min(alb * c / 0.325, vec3(0.9));
    rough = clamp(rough + (q.b - 0.5) * 0.3, 0.15, 1.0);
    vec3 p2 = cross(dy, N), p1 = cross(N, dx);
    vec3 Tg = p2 * ux.x + p1 * uy.x, Bt = p2 * ux.y + p1 * uy.y;
    float im = inversesqrt(max(max(dot(Tg, Tg), dot(Bt, Bt)), 1e-20));
    vec2 bn = (q.xy * 2.0 - 1.0) * 0.6;
    N = normalize(N + (Tg * bn.x + Bt * bn.y) * im);
  } else if (id == ${T.metal}) {
    F0 = mix(F0, alb, 0.7); alb *= 0.3;
  } else if (id == ${T.pic}) {
    alb *= textureGrad(fAtlas, vUv, ux, uy).rgb;
  }
  vec3 dif, spe; gather(vW, N, V, rough, F0, dif, spe);
  dif *= vR.w * mix(1.0, ao, 0.5); spe *= vR.w;
  vec3 amb = mix(vec3(0.012), skyRad(N) * 1.4, N.y * 0.5 + 0.5) * ao + vR.xyz * fK.w * ao;
  float NoV = clamp(dot(N, V), 1e-3, 1.0);
  vec3 R = reflect(-V, N);
  vec3 envc = mix(vR.xyz * 0.5 + vec3(0.01), skyRad(R) * 2.0 + vR.xyz * 0.25, smoothstep(-0.2, 0.3, R.y));
  vec3 col = alb * (dif + amb) + spe + envBRDF(F0, rough, NoV) * envc * ao;
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 60.0) * fK.x, vW), 1.0);
}`;

const ROAD = ROAD_PARS + /* glsl */ `
float ln(float d, float w, float fw) { return clamp((w - abs(d)) / fw + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / fw); }
float band(float x, float a, float b, float fw) { return clamp((x - a) / fw + 0.5, 0.0, 1.0) * clamp((b - x) / fw + 0.5, 0.0, 1.0); }
void main() {
  vec3 G = normalize(vN), V = normalize(cameraPosition - vW);
  vec2 uv = vUv; float d = uv.x, s = uv.y, hw = vR.x, line = vR.y, ramp = vR.z;
  vec2 dx = dFdx(uv), dy = dFdy(uv); float fx = max(fwidth(d), 1e-4), fy = max(fwidth(s), 1e-4), fw = max(fx, fy);

  // Shared asphalt and paint.
  vec3 alb = nrAsphalt(uv, dx, dy, line, fM.x);
  float grain = nrGrain(), rubber = nrRub; vec2 q = vec2(0.0);

  // Street paint kept under the circuit: double yellow on the left, lane dashes, and a guide line beside the bus lane.
  float e = hw - abs(d), lanes = step(6.5, hw);
  float yellow = max(ln(d - (hw - 1.25), 0.07, fx), ln(d - (hw - 1.0), 0.07, fx));
  float dash = band(mod(s, 9.0), 0.0, 3.0, fy);
  { float u = (d - 2.2) / 3.4, k = floor(u); if (ramp < 0.5 && e > 0.8) alb *= nrLane((u - k - 0.5) * 3.4, k + 4.0, 3.4, smoothstep(0.8, 1.6, e)); }
  float white = max(ln(d + 1.6, 0.065, fx), ln(d + 5.0, 0.065, fx) * lanes) * dash;
  float edge = ln(d + hw - 0.5, 0.09, fx);
  float gd = d - 2.2, gseg = max(band(mod(s, 6.0), 0.0, 3.0, fy), step(0.5, vR.w));
  float gRed = band(gd, 0.04, 0.24, fx) * gseg, gYel = band(gd, -0.2, -0.04, fx) * gseg;
  float chev = 0.0;
  if (ramp > 0.5) { float cv = fract((s + abs(d) * 0.6) / 3.0); chev = band(cv, 0.0, 0.3, fy / 3.0) * band(abs(d), 0.0, hw - 1.8, fx); gRed = 0.0; gYel = 0.0; white = 0.0; }
  float keep = nrKeep();
  #define PAINT(mask, colr) alb = mix(alb, nrPaint((colr) * 8.6), (mask) * keep);
  PAINT(yellow, NR_YELLOW / 8.6)
  PAINT(white, NR_WHITE / 8.6)
  PAINT(edge, NR_WHITE / 8.6)
  PAINT(gRed, NR_RED / 8.6)
  PAINT(gYel, NR_YELLOW / 8.6)
  PAINT(chev, vec3(0.50, 0.34, 0.07))

  vec3 Lx = normalize(cross(G, vec3(0.0, 0.0, 1.0))), Lz = cross(Lx, G);
  vec2 bn = q * 0.4 * (1.0 - smoothstep(0.1, 0.6, fw) * 0.7);
  vec3 N = normalize(G + Lx * bn.x + Lz * bn.y);
  vec3 dif, spe; gather(vW, N, V, 0.8, vec3(0.03), dif, spe);

  dif *= roadShape(vW, e, hw);
  float ao = mix(0.65, 1.0, smoothstep(0.0, 0.7, e)), contact = 1.0;
  if (fKart.w > 0.0) {
    vec2 k = vW.xz - fKart.xz; vec2 l = vec2(dot(k, vec2(-fKartD.y, fKartD.x)), dot(k, fKartD));
    vec2 b = abs(l) - vec2(0.5, 0.8); float sd = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0);
    contact = mix(1.0, mix(0.3, 1.0, smoothstep(-0.15, 0.5, sd)), fKart.w * fKartC);
  }
  vec3 col = alb * (dif * fM.y + skyRad(vec3(0.0, 1.0, 0.0)) * 1.5) * contact * ao;
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 60.0) * fK.x, vW), 1.0);
}`;

function material(rig: Rig, tiles: THREE.Texture, atlas: THREE.Texture, frag: string, name: string) {
  const m = new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ ...rig.uniforms, ...(frag === ROAD ? roadUniform() : {}), fTiles: { value: tiles }, fAtlas: { value: atlas } }),
    vertexShader: VERT, fragmentShader: (frag === ROAD ? '#define F_ROAD\n' : '') + fogGlsl() + COMMON(rig.per) + frag,
  });
  m.name = name;
  return m;
}
export const solidMaterial = (rig: Rig, tiles: THREE.Texture, atlas: THREE.Texture) => material(rig, tiles, atlas, SOLID, 'fixtures-solid');
export const roadMaterial = (rig: Rig, tiles: THREE.Texture, atlas: THREE.Texture) => material(rig, tiles, atlas, ROAD, 'fixtures-road');
export const TILE_LAYERS = LAYERS;
