// Night light carried by the cable mesh. Up close the spokes and stays are a full, fine grey web with pale
// dampers. From afar the truss gathers into one lit band and each node shows a white-hot fixture.
// The bay night grade repaints pixels without depth as sky, so under it these ribbons write depth
// and the web carries its own backdrop.
import * as THREE from 'three';
import { bayU } from '../_kit/baybaked';
import { landmarkUniforms, type Vec3 } from '../_kit/kit';
import { FX_COMMON, fxFrame, fxUniforms, skyCover } from './flyer-light';
import { COLUMN_R, COLUMN_Z } from './layout';
import { CAPSULE_COUNT, FRAME, HUB_Y, restAngle, RIM_R } from './wheel';

export const fxCableUniforms = { ...fxUniforms, uFxSky: bayU.uBay };

/** Call before the cables draw. */
export function fxCables(mesh: THREE.Mesh) {
  fxFrame();
  const solid = fxUniforms.uFxOn.value.x > 0 && landmarkUniforms.uLmNight.value > 0.7 && skyCover() > 0.5;
  fxUniforms.uFxOn.value.w = solid ? 1 : 0;
  (mesh.material as THREE.Material).depthWrite = solid;
}

const f = (v: number) => v.toFixed(5);
const STEP = (Math.PI * 2) / CAPSULE_COUNT;
const BAY = STEP * RIM_R;
const HUB = `vec2(0.0, ${HUB_Y.toFixed(1)})`;

/**
 * One extra ribbon. kind 2 band and 7 chord light (run = bays); 3 and 4 fixtures (run = -1..1);
 * 5 lit cross bar; 6 lit brace (run = bays).
 */
export interface FxRibbon { a: Vec3; b: Vec3; kind: number; w: number; run: [number, number] }

export function fxRibbons(): FxRibbon[] {
  const P = (s: number, r = RIM_R, z = 0): Vec3 => { const a = restAngle(0) + s * STEP; return [Math.cos(a) * r, HUB_Y + Math.sin(a) * r, z]; };
  const out: FxRibbon[] = [];
  const n = CAPSULE_COUNT * 4, nd = 1.8 / BAY;
  for (let i = 0; i < n; i++) out.push({ a: P(i / 4), b: P((i + 1) / 4), kind: 2, w: 0, run: [i / 4, (i + 1) / 4] });
  for (const e of [-1, 1]) for (let i = 0; i < n; i++) out.push({ a: P(i / 4, RIM_R, e * 2.6), b: P((i + 1) / 4, RIM_R, e * 2.6), kind: 7, w: e, run: [i / 4, (i + 1) / 4] });
  for (let i = 0; i < CAPSULE_COUNT; i++) out.push({ a: P(i + nd, RIM_R, -2.6), b: P(i + 1 - nd, RIM_R, 2.6), kind: 6, w: i, run: [i + nd, i + 1 - nd] });
  for (let i = 0; i < CAPSULE_COUNT; i++) for (const e of [-1, 1]) out.push({ a: P(i + e * nd, RIM_R, -2.3), b: P(i + e * nd, RIM_R, 2.3), kind: 5, w: i + (e > 0 ? 0.25 : 0), run: [-1, 1] });
  for (let i = 0; i < CAPSULE_COUNT; i++) {
    // Main fixture under the capsule and a smaller one further along the bay.
    out.push({ a: P(i, RIM_R - 0.3), b: P(i, RIM_R - 0.3), kind: 3, w: i, run: [-1, 1] });
    const k = (i * 0.618) % 1, q = P(i + 0.3 + 0.35 * k, RIM_R, k < 0.5 ? 1.2 : -1.2);
    out.push({ a: q, b: q, kind: 4, w: i, run: [-1, 1] });
  }
  return out;
}

export const FX_CABLE_VPARS = /* glsl */`
uniform vec4 uFx[${fxUniforms.uFx.value.length}];
uniform vec4 uFxOn;
uniform float uLmNight;
`;

/** After the ribbon is placed. */
export const FX_CABLE_VERT = /* glsl */`
if (cPrm.z > 1.5) {
  float dist = length(cameraPosition - (modelMatrix * vec4(cabP, 1.0)).xyz);
  float lit = uFxOn.x * smoothstep(0.3, 0.7, uLmNight);
  float far = smoothstep(260.0, 420.0, dist) * lit;
  // How obliquely the wheel is seen.
  float obl = 1.0 - smoothstep(0.45, 0.7, abs(cabVL.z));
  vec2 rad = normalize(cabP.xy - ${HUB});
  vec3 T = vec3(-rad.y, rad.x, 0.0);
  vec3 S = cross(T, cabVL);
  S = dot(S, S) > 1e-6 ? normalize(S) : vec3(0.0, 0.0, 1.0);
  float hw = 2.6 * abs(S.z) + 0.9 * abs(dot(S.xy, rad));
  int kind = int(cPrm.z + 0.5);
  float on = far;
  if (kind == 2) on *= step(0.001, uFx[12].x);
  if (kind == 3) on = max(far, lit * step(0.001, uFx[13].w));
  if (kind == 5) on *= obl * step(0.001, uFx[16].y);
  if (kind == 6) on *= obl * step(0.001, uFx[16].z);
  if (kind == 7) on *= obl * step(0.001, uFx[17].x);
  vW = vec4(0.0, 1.0, cPrm.z, 0.0); vW2 = vec4(0.0, 0.0, cabPx, 0.0);
  transformed = cabP;
  if (on > 0.001) {
    if (kind == 2) {
      float w = max(hw, 1.3 * cabPx) * uFx[12].z * mix(0.3, 1.0, far);
      float pad = w + cabPx;
      // Sit just behind the members so they stay in front.
      transformed = cabP - cabVL * 1.5 + S * (cPrm.x * pad);
      vW = vec4(cPrm.x * pad, w, 2.0, obl);
      vW2 = vec4(cRun.x, far, cabPx, obl);
    } else if (kind <= 4) {
      float small = kind == 4 ? 0.65 : 1.0;
      float sz = uFx[13].x * small * mix(0.5, 1.0, far);
      vec3 A = T - cabVL * dot(T, cabVL);
      A = dot(A, A) > 1e-4 ? normalize(A) : normalize(cross(S, cabVL));
      float len = max(2.2 * sz, 1.6 * cabPx * small), wid = max(1.0 * sz, 1.0 * cabPx * small);
      transformed = cabP + cabVL * mix(1.2, 3.0, far) + A * (cRun.x * len * 1.6) + S * (cPrm.x * wid * 1.6);
      vW = vec4(cPrm.x * 1.6, cRun.x * 1.6, cPrm.z, cPrm.w);
      vW2 = vec4(0.0, far, cabPx, obl);
    } else {
      float w = (kind == 5 ? max(0.5, 0.7 * cabPx) : kind == 6 ? max(0.45, 0.6 * cabPx) : max(0.6, 0.75 * cabPx)) * uFx[16].w;
      float pad = w + cabPx;
      vec3 sh = vec3(0.0);
      if (kind == 5) {
        // Bars move clear of the capsule in front of the node.
        float e = fract(cPrm.w) > 0.1 ? 1.0 : -1.0;
        sh = T * e * uFx[17].z;
      }
      vec3 side = kind == 7 ? S : cabS;
      transformed = cabP + sh + cabVL * (kind == 5 ? 1.3 : 0.9) + side * (cPrm.x * pad);
      vW = vec4(cPrm.x * pad, w, cPrm.z, cPrm.w);
      // Keep the capsules behind the rim readable.
      float behind = smoothstep(0.1, -0.5, dot(rad, cabVL.xy));
      vW2 = vec4(cRun.x, on * (kind == 5 ? 1.0 - 0.8 * behind : 1.0), cabPx, obl);
    }
  }
}
`;

export const FX_CABLE_PARS = FX_COMMON + /* glsl */`
uniform vec4 uFxSky[16];
vec3 fxWire = vec3(0.0);
float fxWireK = 0.0;

// Far truss band. u across in -1..1, s in bays.
vec4 fxBand(float u, float s, float obl, float pxu) {
  float id = mod(floor(s + 0.5), 28.0);
  float t = (s - floor(s + 0.5)) * ${f(BAY)}, d = abs(t);
  float h = 0.75 + 0.5 * fxH(vec2(id, 3.0));
  float node = exp(-max(d - 1.5, 0.0) / 3.0);
  float bt = fract(s);
  // A brace and the node boxes, so the band keeps the rhythm of the truss.
  float brace = 1.0 - smoothstep(0.1, 0.3 + pxu, abs(u - mix(0.85, -0.85, bt)));
  float box = 1.0 - smoothstep(1.6, 2.6, d);
  float edge = smoothstep(0.5, 0.85, abs(u));
  float k = max(uFx[12].y, max(brace * 0.9, max(box * 0.9, edge * 0.8)));
  // Seen obliquely only the light pooled around each node remains.
  k = mix(k, uFx[16].x * exp(-max(d - 1.5, 0.0) / 2.5) * (1.0 - u * u * 0.6), obl);
  vec3 hue = fxHue(id, 1.0);
  vec3 c = fxHold(hue * uFx[12].x * (0.65 + 1.1 * node * h) * mix(0.8, 1.15, max(edge, brace)) * fxGain(), 0.3);
  // Grey steel shows on the chords between nodes.
  c = mix(c, vec3(0.3, 0.31, 0.4) * fxGain(), uFx[19].z * edge * (1.0 - node) * (1.0 - obl));
  return vec4(c, k);
}
`;

/** After the coverage is set. */
export const FX_CABLE_COVER = /* glsl */`
if (vW.z > 1.5) {
  bool solid = uFxOn.w > 0.5;
  int kind = int(vW.z + 0.5);
  vec3 c; float a;
  fxObl = vW2.w;
  fxHead = uFx[11].x;
  if (kind == 2) {
    float pxu = vW2.z / vW.y, u = vW.x / vW.y;
    vec4 b = fxBand(clamp(u, -1.0, 1.0), vW2.x, vW.w, pxu);
    float cov = clamp((vW.y - abs(vW.x)) / vW2.z + 0.5, 0.0, 1.0);
    c = b.rgb; a = cov * b.a * vW2.y;
    if (solid) {
      if (cov < 0.5 || b.a < 0.3 || vW2.y < 0.5) discard;
      c *= mix(0.5, 1.0, b.a);
    }
  } else if (kind >= 5) {
    float cov = clamp((vW.y - abs(vW.x)) / vW2.z + 0.5, 0.0, 1.0);
    float r = vW2.x;
    if (kind == 5) {
      float id = floor(vW.w + 0.1), h = 0.75 + 0.5 * fxH(vec2(id, 5.0));
      vec3 hue = fxHue(id, 1.0);
      float m = 1.0 - smoothstep(0.45, 1.0, abs(r));
      c = mix(hue, vec3(0.95, 0.95, 1.0), uFx[13].y * m) * uFx[16].y * h * (0.5 + 0.7 * m);
    } else {
      float id = mod(floor(r + 0.5), 28.0), d = abs(r - floor(r + 0.5)) * ${f(BAY)};
      float h = 0.8 + 0.4 * fxH(vec2(id, 3.0));
      float node = exp(-max(d - 2.0, 0.0) / 3.0);
      vec3 hue = fxHue(id, 1.0);
      float g = kind == 6 ? uFx[16].z : uFx[17].x;
      c = fxHold(hue * g * (0.75 + 0.9 * node * h), 0.35);
      // Small hot spot where the flood head sits on the chord.
      float sp = (d - 3.6) / max(0.7, vW2.z);
      if (kind == 7) c += mix(hue, vec3(1.0), 0.7) * exp(-sp * sp) * uFx[19].x * h;
    }
    c *= fxGain();
    a = cov * vW2.y;
    if (solid) { if (cov < 0.5 || vW2.y < 0.4) discard; }
  } else {
    float id = floor(vW.w + 0.5), small = kind == 4 ? 1.0 : 0.0;
    float h = fxH(vec2(id, 5.0 + small * 7.0));
    float g = mix(1.0, 0.3 + 1.3 * h, uFx[13].z) * mix(1.0, 0.6 * step(0.7, h), small);
    g *= mix(uFx[13].w, uFx[12].w * mix(1.0, uFx[17].y, vW2.w), vW2.y);
    float r = length(vW.xy);
    vec3 hue = fxHue(id, vW2.y);
    float core = 1.0 - smoothstep(0.55, 1.1, r);
    float halo = 1.0 - smoothstep(0.6, 1.3, r);
    c = mix(hue * 0.8, vec3(1.0, 0.98, 1.0) * (1.0 + g), uFx[13].y * core) * min(g, 1.5) * fxGain();
    a = clamp(halo * min(g * 1.3, 1.0), 0.0, 1.0);
    if (solid) {
      if (r > 1.1 * clamp(0.5 + g * 0.6, 0.0, 1.1) || g < 0.15) discard;
    }
  }
  fxWire = c; fxWireK = 1.0;
  diffuseColor.a = solid ? 1.0 : a * night;
} else if (uFxOn.w > 0.5) {
  float nk = 1.0 - smoothstep(300.0, 400.0, dist);
  float dm = spoke * step(abs(along - 0.86), 0.011) * uFx[6].y;
  float a = mix(uFx[6].z, mix(0.25, 1.0, smoothstep(4.0, 40.0, vW2.w)), spoke) * nk;
  if (abs(vW.x) > max(vW.y * 0.5, uFx[22].x) + dm * 0.15 || a < 0.03) discard;
  vec3 dir = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
  // Leave the columns behind the web unbroken.
  vec3 P = fxL(cameraPosition + dir * dist - vec3(${FRAME.origin.map((v) => v.toFixed(3)).join(', ')})), D = fxL(dir);
  float hl = max(length(D.xz), 1e-4);
  vec2 dh = D.xz / hl;
  for (int i = 0; i < 2; i++) {
    vec2 o = vec2(0.0, i == 0 ? ${COLUMN_Z.toFixed(1)} : ${(-COLUMN_Z).toFixed(1)}) - P.xz;
    float t = dot(o, dh);
    if (t > 0.0 && abs(o.x * dh.y - o.y * dh.x) < ${(COLUMN_R + 0.3).toFixed(2)} && P.y + (D.y / hl) * t < ${HUB_Y.toFixed(1)}) discard;
  }
  vec3 sky = pow(mix(uFxSky[13].rgb, uFxSky[12].rgb, 1.0 - exp(-clamp(dir.y, 0.0, 1.0) * 3.5)), vec3(2.2)) * uFx[6].w;
  // Cables that cross the wheel plane sit further back in the web.
  float crossed = spoke * step(vW.w, 0.9);
  a *= mix(1.0, uFx[24].x, crossed);
  // Brighter near the rim, where the truss light reaches.
  a *= mix(1.0, 0.6 + 0.7 * smoothstep(25.0, 68.0, vW2.w), uFx[24].w * spoke);
  vec3 c = mix(vec3(0.85, 0.9, 1.0) * uFx[6].x * a, vec3(0.88, 0.92, 1.0) * 0.45 * nk * uFx[24].y, dm * mix(1.0, 0.6, crossed));
  c += uFx[0].rgb * 0.3 * uFx[24].z * exp(-max(69.0 - vW2.w, 0.0) / 4.0) * spoke * nk;
  fxWire = sky + c; fxWireK = 1.0;
  diffuseColor.a = 1.0;
}
`;

export const FX_CABLE_OUT = /* glsl */`
if (fxWireK > 0.0) gl_FragColor.rgb = fxScene(fxWire);
`;
