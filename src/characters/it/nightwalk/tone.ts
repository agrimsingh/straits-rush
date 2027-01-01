// Undoes the post stack's exposure, grade and tone curve, so a photograph shown in the scene
// reaches the screen with the values it was authored with.
import * as THREE from 'three';
import { env, frameTargets } from '../../../render/lighting/shared';
import { createLook } from '../../../render/post/look';
import { filmicCurve } from '../../../render/post/tonemap';

export interface PostOpts { autoExposure: boolean; grading?: boolean; enabled?: boolean; exposureRange?: [number, number]; exposureBias?: number; contrast?: number; saturation?: number; tonemapper?: string }
export interface PostLike { getOptions?(): PostOpts }

const N = 32; // entries of the inverse curve, four per vec4
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const TO_2020 = [0.6274, 0.3293, 0.0433, 0.0691, 0.9195, 0.0114, 0.0164, 0.088, 0.8956];
const AGX_IN = [0.856627153315983, 0.0951212405381588, 0.0482516061458583, 0.137318972929847, 0.761241990602591, 0.101439036467562, 0.11189821299995, 0.0767994186031903, 0.811302368396859];
const mul = (a: number[], b: number[]) => a.map((_, i) => { const r = (i / 3) | 0, c = i % 3; return a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; });
function inv([a, b, c, d, e, f, g, h, i]: number[]) {
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, k = 1 / (a * A + b * B + c * C);
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((x) => x * k);
}
const INTO = mul(AGX_IN.map((x, i) => (i % 4 === 0 ? 0.7 : 0) + x * 0.3), TO_2020);
const glslMat = (m: number[]) => `mat3(${[0, 3, 6, 1, 4, 7, 2, 5, 8].map((i) => m[i].toFixed(5)).join(',')})`;

/** Log2 of the exposed value that the filmic curve shows as each display level, spaced by sqrt. */
export function inverseCurve(contrast: number): number[] {
  const f = filmicCurve(contrast);
  return Array.from({ length: N }, (_, i) => {
    const y = Math.max(0.0004, Math.min(0.97, (i / (N - 1)) ** 2));
    let lo = -14, hi = 3.8;
    for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (f(2 ** m) < y) lo = m; else hi = m; }
    return (lo + hi) / 2;
  });
}

export const TONE_GLSL = /* glsl */ `
uniform vec4 psToneA, psToneB, psToneC, psToneD;
uniform vec4 psCurve[${N / 4}];
const vec3 PS_W = vec3(0.2126, 0.7152, 0.0722);
float psCurveAt(float y) {
  float t = sqrt(clamp(y, 0.0, 1.0)) * ${N - 1}.0;
  int i = min(int(t), ${N - 2});
  float a = psCurve[i >> 2][i & 3], b = psCurve[(i + 1) >> 2][(i + 1) & 3];
  return exp2(mix(a, b, t - float(i)));
}
// Stops the grade adds at t stops from its pivot.
float psDev(float t) {
  float k = t < 0.0 ? psToneA.y : psToneA.z, h = max(t - 2.5, 0.0);
  return k * t / (1.0 + abs(t) / 3.0) - psToneA.w * h / (1.0 + h / 3.0) + psToneC.x * smoothstep(-1.0, -3.8, t) + psToneC.w * (1.0 - smoothstep(-0.5, 2.0, t));
}
// Display-linear colour to exposed scene-linear colour.
vec3 psUntone(vec3 c) {
  c = max(c, 0.0);
  float l = dot(c, PS_W);
  c = max(mix(vec3(l), c, psToneD.x), 0.0);
  c = max(${glslMat(INTO)} * c, 0.0);
  c = vec3(psCurveAt(c.r), psCurveAt(c.g), psCurveAt(c.b));
  c = max(${glslMat(inv(INTO))} * c, 0.0);
  float g = dot(c, PS_W), top = max(c.r, max(c.g, c.b)), purity = (top - min(c.r, min(c.g, c.b))) / max(top, 1e-5);
  c = max(mix(vec3(g), c, 1.0 / max(psToneB.w * mix(1.0, psToneC.y, smoothstep(0.3, 0.8, purity)), 0.3)), 0.0);
  float m = max(mix(dot(c, PS_W), max(c.r, max(c.g, c.b)), 0.2), 1e-5);
  float want = log2(m) - psToneA.x, t = want;
  for (int i = 0; i < 3; i++) t = want - psDev(t);
  c *= exp2(t - want);
  return c / mix(vec3(1.0), psToneB.rgb, mix(psToneC.z, 1.0, smoothstep(-1.5, 1.5, t)));
}
`;

/** Follows the post stack. `psToneD.y` converts exposed units to scene units. */
export class Tone {
  readonly uniforms = {
    psToneA: { value: new THREE.Vector4() }, psToneB: { value: new THREE.Vector4(1, 1, 1, 1) },
    psToneC: { value: new THREE.Vector4(0, 1, 1, 0) }, psToneD: { value: new THREE.Vector4(1, 1, 0, 0) },
    psCurve: { value: Array.from({ length: N / 4 }, () => new THREE.Vector4()) },
  };
  exposure = 1;
  private look = createLook();
  private a = new THREE.Vector4();
  private contrast = -1;
  constructor(private post: PostLike | null | undefined) { this.setContrast(1); }

  private setContrast(c: number) {
    if (Math.abs(c - this.contrast) < 0.005) return;
    this.contrast = c;
    const t = inverseCurve(c);
    this.uniforms.psCurve.value.forEach((v, i) => v.fromArray(t, i * 4));
  }

  update() {
    const o = this.post?.getOptions?.(), U = this.uniforms;
    const grade = !!o && o.enabled !== false && o.grading !== false, auto = !!o?.autoExposure;
    const range = o?.exposureRange ?? [-1, 1];
    this.a.set(-2, auto ? 0.55 : 0, auto ? Math.min(0, range[0]) : 0, auto ? Math.max(0, range[1]) : 0);
    this.look.update(env, this.a, grade, auto, range);
    const L = this.look.uniforms;
    U.psToneA.value.copy(L.uLookA.value); U.psToneB.value.copy(L.uLookB.value); U.psToneC.value.copy(L.uLookC.value);
    this.setContrast(grade ? clamp(o!.contrast ?? 1, 0.5, 1.6) : 1);
    const base = clamp(env.baseExposure || 1, 1e-3, 1e3), bias = o?.exposureBias ?? 0;
    // A closed adaptation window is known exactly; otherwise follow the measured exposure inside the window.
    const ev = auto ? clamp(Math.log2(Math.max(frameTargets.exposure, 1e-4) / base) - bias, this.a.z, this.a.w) : 0;
    this.exposure = base * 2 ** (ev + bias);
    U.psToneD.value.set(1 / Math.max(0.3, grade ? 1.06 * (o!.saturation ?? 1) : 1), 1 / this.exposure, 0, 0);
  }
}
