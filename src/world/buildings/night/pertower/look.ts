// Per-tower night looks for the skyline around Marina Bay. One output-stage patch serves kit walls,
// facade modules and hero towers; each fragment finds its tower from a table baked into the shader,
// so no sampler or varying is spent. `?bn-pertower=0` turns it off.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared/shader';
import { TOWERS } from './towers';

export type Accent = 'rim' | 'frame' | 'crown' | 'strips' | 'logo' | 'wash' | 'maybank';
const MODES: Record<Accent, number> = { rim: 1, frame: 2, crown: 3, strips: 4, logo: 5, wash: 6, maybank: 7 };

export interface TowerLook {
  name: string; id: string;
  /** Centre x, z, angle of the long axis, half extents. */
  box: [number, number, number, number, number];
  /** Lowest lit floor, roof line and top of the glazing. */
  base: number; top: number; cap: number;
  /** Share of lit windows, 0 cool .. 1 warm, brightness, 0 scattered .. 1 whole tenant floors. */
  lit: number; warm: number; gain: number; cluster: number;
  /** Bay width, storey height, glazed share of the storey. */
  cell: [number, number, number];
  /** Share of reflected light and of the original emission that remains. */
  body: number; keep: number;
  accent?: Accent; color?: string; accentGain?: number; depth?: number; pad?: number;
}

/** Window gain, accent gain, body scale, saturation. */
const VARIANTS: Record<string, [number, number, number, number]> = {
  '1': [1.0, 1.0, 1.0, 1.0],
  '2': [1.45, 1.35, 0.75, 1.2],
  '3': [0.7, 0.8, 1.3, 0.9],
};

const flag = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('bn-pertower') ?? '1' : '0';
const V = VARIANTS[flag] ?? VARIANTS['1']!;
const on = { value: new THREE.Vector4(0, V[0], V[1], V[2]) };
/** Most towers in any one bucket. */
const span = { value: 0 };

const f = (n: number) => n.toFixed(3);
const v4 = (a: number[]) => `vec4(${a.map(f).join(', ')})`;
const padOf = (t: TowerLook) => t.pad ?? 3;

function table(): string {
  const rows: string[] = [];
  for (const t of TOWERS) {
    const [x, z, a, hu, hv] = t.box, c = new THREE.Color(t.color ?? '#000000').multiplyScalar(t.accentGain ?? 1);
    rows.push(v4([x, z, Math.cos(a), Math.sin(a)]), v4([hu, hv, t.base, t.top]), v4([t.lit, t.warm, t.gain, t.cluster]),
      v4([...t.cell, t.cap]), v4([c.r, c.g, c.b, t.accent ? MODES[t.accent] : 0]), v4([t.body, t.keep, t.depth ?? 0, padOf(t)]));
  }
  // Coarse buckets keep the search to a few boxes per fragment.
  const S = 100, X0 = -800, Z0 = -400, NX = 12, NZ = 9;
  const cells: string[] = [], list: number[] = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const s = list.length;
    TOWERS.forEach((t, k) => {
      const [x, z, , hu, hv] = t.box, r = Math.hypot(hu, hv) + padOf(t) * 1.5;
      const x0 = X0 + i * S, z0 = Z0 + j * S;
      if (x + r > x0 && x - r < x0 + S && z + r > z0 && z - r < z0 + S) list.push(k);
    });
    span.value = Math.max(span.value, list.length - s);
    cells.push(`ivec2(${s}, ${list.length})`);
  }
  return `
const vec4 ptT[${rows.length}] = vec4[](${rows.join(',\n')});
const ivec2 ptC[${cells.length}] = ivec2[](${cells.join(', ')});
const int ptL[${list.length}] = int[](${list.join(', ')});
int ptFind(vec3 p) {
  ivec2 c = ivec2(floor((p.xz - vec2(${f(X0)}, ${f(Z0)})) / ${f(S)}));
  if (c.x < 0 || c.y < 0 || c.x >= ${NX} || c.y >= ${NZ}) return -1;
  ivec2 r = ptC[c.y * ${NX} + c.x];
  int best = -1; float bd = 1e9;
  // The trip count must be the same for the whole draw. A per-pixel count slows every building pixel, even by day;
  // a literal count would let the compiler unroll the search into each program.
  for (int j = 0; j < ptSpan; j++) {
    int i = r.x + j;
    if (i >= r.y) break;
    int k = ptL[i] * 6;
    vec4 A = ptT[k], B = ptT[k + 1];
    vec2 d = p.xz - A.xy, q = abs(vec2(dot(d, A.zw), dot(d, vec2(-A.w, A.z)))) - B.xy;
    float e = max(q.x, q.y);
    if (e < ptT[k + 5].w && e < bd && p.y > B.z - 6.0 && p.y < B.w + 30.0) { bd = e; best = k; }
  }
  return best;
}`;
}

const pars = () => /* glsl */ `
#ifdef SR_LIT
uniform vec4 ptOn;
uniform int ptSpan;
${table()}
float ptH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ptLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 ptTemp(float t) { return t < 0.5 ? mix(vec3(0.8, 0.93, 1.12), vec3(1.05, 0.95, 0.82), t * 2.0) : mix(vec3(1.05, 0.95, 0.82), vec3(1.25, 0.8, 0.4), t * 2.0 - 1.0); }
// Coverage of a band [a, b] inside a unit period, filtered over w.
float ptBand(float x, float a, float b, float w) {
  w = clamp(w, 1e-3, 1.0);
  float c = (a + b) * 0.5, h = (b - a) * 0.5, d = abs(fract(x - c + 0.5) - 0.5);
  return mix(clamp((min(d + w * 0.5, h) - max(d - w * 0.5, -h)) / w, 0.0, 1.0), b - a, smoothstep(0.5, 1.0, w));
}
float ptLine(float d, float h, float w) {
  float W = max(h, w * 0.6);
  return (1.0 - smoothstep(W - w * 0.5, W + w * 0.5, abs(d))) * mix(1.0, h / W, 0.6);
}
vec3 ptApply(vec3 col, vec3 emit, vec3 p, vec3 N, float glass, vec3 fw) {
  int k = ptFind(p);
  if (k < 0) return col;
  vec4 A = ptT[k], B = ptT[k + 1], C = ptT[k + 2], D = ptT[k + 3], E = ptT[k + 4], F = ptT[k + 5];
  float dist = length(p - cameraPosition);
  float w = ptOn.x * smoothstep(B.z - 6.0, B.z + 2.0, p.y) * smoothstep(60.0, 160.0, dist);
  if (w <= 0.0) return col;
  float ex = 1.0 / max(srExposure, 1.0);
  float seed = float(k) * 1.37;
  vec2 d = p.xz - A.xy, q = vec2(dot(d, A.zw), dot(d, vec2(-A.w, A.z)));
  float wall = 1.0 - smoothstep(0.55, 0.8, abs(N.y));
  vec2 n2 = normalize(N.xz + 1e-5);
  // Run along whichever box axis the face follows, so curved and chamfered faces stay continuous.
  vec2 nl = vec2(dot(n2, A.zw), dot(n2, vec2(-A.w, A.z)));
  bool alongU = abs(nl.y) > abs(nl.x);
  float s = alongU ? q.x : q.y, half_ = alongU ? B.x : B.y;
  float face = alongU ? (nl.y > 0.0 ? 0.0 : 1.0) : (nl.x > 0.0 ? 2.0 : 3.0);
  float px = max(length(fw.xz), 1e-3), py = max(fw.y, 1e-3);
  vec3 refl = max(col - emit, 0.0);

  // Windows.
  vec2 g = vec2(s / D.x, (p.y - B.z) / D.y), id = floor(g), fr = fract(g), gw = vec2(px, py) / D.xy;
  float fs = seed + face * 17.0;
  float tenant = ptH(vec2(floor((id.y + floor(ptH(vec2(seed, 3.0)) * 3.0)) / 2.0), seed + 5.0));
  float row = mix(ptH(vec2(id.y, fs)), tenant, 0.55);
  float zone = ptH(vec2(floor((id.x + floor(row * 5.0)) / 4.0) + fs, id.y + 11.0));
  float one = ptH(id + fs * 3.1);
  float score = mix(one, mix(row, zone, 0.45) * 0.8 + one * 0.2, C.w);
  // Blending hashes narrows the spread; stretch it back so the lit share holds.
  score = clamp((score - 0.5) * mix(1.0, 1.9, C.w) + 0.5, 0.0, 1.0);
  float lit = step(score, C.x);
  float b0 = ptH(vec2(floor(id.x / 3.0) + fs, id.y + 29.0));
  float bright = mix(0.3, 1.6, b0 * b0 * 0.6 + b0 * 0.4) * mix(0.6, 1.25, ptH(id + fs + 3.3));
  float y0 = 0.62 - D.z * 0.75, y1 = y0 + D.z;
  float blind = mix(1.0, 0.4, step(0.78, ptH(id + fs + 7.7))) * step(0.08, ptH(id + fs + 1.9));
  float cov = ptBand(g.y, y0, y1, gw.y) * ptBand(g.x * 2.0, 0.08, 0.92, gw.x * 2.0);
  float shade = mix(0.45, 1.35, clamp((fr.y - y0) / D.z, 0.0, 1.0));
  shade = mix(shade, 0.92, smoothstep(0.2, 0.6, gw.y));
  float L = lit * bright * blind * cov * shade;
  float avg = C.x * 0.65 * D.z * 0.84 * 0.9;
  L = mix(L, avg, smoothstep(0.7, 1.6, gw.y));
  L *= wall * step(p.y, D.w) * mix(0.55, 1.0, glass);
  vec3 tint = ptTemp(clamp(C.y + (tenant - 0.5) * 0.35, 0.0, 1.0));
  vec3 win = tint * L * C.z * ptOn.y * 2.1;

  // Architectural light.
  int mode = int(E.w + 0.5);
  float dy = B.w - p.y, acc = 0.0;
  if (mode == 1) acc = ptLine(dy - 1.5, 0.45, py) * 3.0;
  else if (mode == 2) acc = (ptLine(dy - 1.0, 0.4, py) + ptLine(dy - F.z, 0.4, py)) * 3.0;
  else if (mode == 3) {
    float in_ = step(-2.0, dy) * step(dy, F.z);
    acc = in_ * (0.12 + 0.88 * ptBand(p.y / 2.4, 0.3, 0.65, py / 2.4)) * 1.3 * (0.6 + 0.4 * clamp(1.0 - dy / F.z, 0.0, 1.0));
  } else if (mode == 4) {
    acc = ptBand(g.y, 0.88, 0.97, gw.y) * step(p.y, D.w + 1.0) * 3.0 + ptLine(dy - 0.6, 0.35, py) * 3.0;
  } else if (mode == 5) {
    float cx = (s - half_ * 0.35) / 6.0, cy = (dy - 4.0) / 2.2;
    float box = step(abs(cx), 1.0) * step(abs(cy), 1.0);
    acc = box * mix(0.35, 1.0, ptBand(s / 2.4, 0.1, 0.8, px / 2.4)) * 2.6;
  } else if (mode == 6) {
    acc = (0.05 + 0.25 * exp(-max(dy, 0.0) / 25.0) + 0.12 * exp(-max(p.y - B.z, 0.0) / 30.0)) * (0.5 + ptLum(refl) / ex * 4.0);
  } else if (mode == 7) {
    // Maybank's swept flanks: outline the crease and stripe every storey of the flanks.
    vec2 U = vec2(0.4365, 0.8997), Vv = vec2(0.8997, -0.4365), m = p.xz - vec2(-71.7, -335.2);
    float u = dot(m, U) - 18.7, v = dot(m, Vv), y = p.y - 4.0, t = clamp((y - 34.0) / 140.0, 0.0, 1.0);
    float hw = 5.6 + 13.1 * pow(t, 1.4), cutv = 11.55 + 10.6 * (1.0 - t);
    float front = step(10.0, v) * step(y, 174.5);
    float edge = ptLine(abs(u) - hw, 0.45, max(px, 0.3)) * step(cutv - 3.0, v);
    float flank = step(hw, abs(u)) * step(y, 150.0);
    float back = ptLine(abs(u) - 18.7, 0.4, max(px, 0.3)) * step(abs(v - 11.0), 1.5);
    acc = front * (edge * 3.4 + flank * ptBand((y - 34.0) / 4.48, 0.0, 0.14, py / 4.48) * 3.0) + back * 2.5 + ptLine(y - 173.4, 0.45, py) * 3.4;
  }
  vec3 accent = E.rgb * acc * ptOn.z * max(wall, mode == 7 ? 0.6 : 0.0);

  // Keep the towers' own coloured signs.
  float hi = max(emit.r, max(emit.g, emit.b)), lo = min(emit.r, min(emit.g, emit.b));
  float sign_ = smoothstep(0.55, 0.8, (hi - lo) / max(hi, 1e-4)) * smoothstep(0.3, 0.8, hi / ex);
  sign_ = max(sign_, step(D.w + 1.0, p.y) * smoothstep(0.4, 1.0, hi / ex));
  vec3 kept = emit * mix(F.y, 1.0, sign_);
  kept = mix(kept, ptLum(kept) * tint, 0.7 * (1.0 - sign_));

  vec3 add = win + accent;
  add = max(mix(vec3(ptLum(add)), add, ${f(V[3])}), 0.0);
  add *= ex * (1.0 - 0.3 * step(0.5, srSecondary));
  vec3 res = refl * min(F.x * ptOn.w, 1.0) + kept + add;
  return mix(col, res, w);
}
#endif
`;

let PARS = '';

/** Patch one opaque building material. */
export function perTower(m: THREE.Material): void {
  if (flag === '0' || m.transparent) return;
  PARS ||= pars();
  extendMaterial(m, {
    id: 'bn-pertower', order: 60, uniforms: { ptOn: on, ptSpan: span },
    apply: (s) => {
      let src = s.fragmentShader;
      if (!src.includes('#include <opaque_fragment>') || !src.includes('#include <clipping_planes_pars_fragment>')) return;
      const glass = src.includes('HO ho;') ? 'ho.glass' : src.includes('BOut bo;') ? 'max(bo.f0w, step(0.02, dot(totalEmissiveRadiance, vec3(0.33))))' : '0.6';
      src = inject(src, 'clipping_planes_pars_fragment', PARS);
      s.fragmentShader = inject(src, 'opaque_fragment', `#ifdef SR_LIT
{
  vec3 ptFw = fwidth(srWorld);
  if (ptOn.x > 0.0 && srWorld.y > 8.0) outgoingLight = ptApply(outgoingLight, totalEmissiveRadiance, srWorld, normalize(srWorldN), ${glass}, ptFw);
}
#endif`, 'before');
    },
  });
}

/** Off until 19:50, full from 20:00 through the small hours. */
export function perTowerClock(hour: number, night: number): void {
  const h = ((hour % 24) + 24) % 24;
  const t = h < 6 ? 1 : THREE.MathUtils.smoothstep(h, 19 + 50 / 60, 19.98);
  on.value.x = t * THREE.MathUtils.smoothstep(night, 0.5, 0.9);
}
