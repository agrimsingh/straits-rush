// Options any run's road can take: the real street markings and soft kart shadows, both after fixtures2.
import * as THREE from 'three';
import type { Trackside } from '../../../trackside/types';
import type { V } from '../../stretch/dress/geo';
import { STREET_APPLY, STREET_PARS, streetOf, streetTexture } from '../fixtures2/street';
import type { Circuit } from './circuit';
import type { Markings } from './hooks';
import { reach, type Fixture } from './light';
import type { Run } from './plan';

/** The city's street layout for the whole lap, shared by every run. */
export const loadStreet = (ts: Trackside) => streetTexture(streetOf(ts), 0, Infinity);
export type Street = ReturnType<typeof loadStreet>;

/** Real markings where the layout has them; elsewhere `k.body`, or a single edge line. */
export function streetMarkings(st: Street, k: Markings = {}): Markings {
  return {
    pars: STREET_PARS + (k.pars ?? ''),
    body: `float street = 0.0;\n  if (ramp < 0.5) ${STREET_APPLY}\n  ${k.body ?? 'edge = ln(e - 0.5, 0.1, fx);'}\n  float offStreet = 1.0 - street; yellow *= offStreet; white *= offStreet; edge *= offStreet; gRed *= offStreet; gYel *= offStreet;`,
    after: k.after,
    uniforms: { ...st.u, ...k.uniforms },
  };
}

export const KARTS = 4;
const SHADE = /* glsl */ `
uniform vec4 fKarts[${KARTS}]; uniform vec4 fKey[${KARTS}]; uniform vec2 fKartF[${KARTS}];
float rbox(vec2 p, vec2 h) { vec2 b = abs(p) - h; return length(max(b, 0.0)) + min(max(b.x, b.y), 0.0); }
float kartShade(vec3 P, vec4 K, vec2 F, vec4 key) {
  vec2 k = P.xz - K.xz;
  if (K.w <= 0.0 || dot(k, k) > 25.0) return 1.0;
  vec2 R = vec2(-F.y, F.x), l = vec2(dot(k, R), dot(k, F)), sh = vec2(dot(key.xz, R), dot(key.xz, F));
  float contact = mix(0.22, 1.0, smoothstep(0.0, 0.8, rbox(l, vec2(0.35, 0.6)) - 0.25));
  float thrown = 0.0;
  for (int i = 0; i < 5; i++) {
    float h = 0.12 + float(i) * 0.11, pen = 0.06 + h * 0.22;
    thrown = max(thrown, (1.0 - smoothstep(-pen, pen, rbox(l + sh * h, vec2(0.36, 0.58) - h * 0.25) - 0.24)) * (1.0 - h * 0.4));
  }
  vec2 c = l - vec2(0.0, 0.15), dd = -sh * 0.95, t0 = c + sh * 0.45;
  float u = clamp(dot(t0, dd) / max(dot(dd, dd), 1e-4), 0.0, 1.0);
  thrown = max(thrown, (1.0 - smoothstep(0.1, 0.3, length(t0 - dd * u) + u * 0.06)) * (1.0 - 0.3 * u));
  return mix(1.0, min(contact, 1.0 - key.w * thrown), K.w);
}
`;

/** Soft shadows under the karts nearest the camera, shared by every run that asks for them. */
export class KartShade {
  readonly u = {
    fKarts: { value: Array.from({ length: KARTS }, () => new THREE.Vector4()) },
    fKey: { value: Array.from({ length: KARTS }, () => new THREE.Vector4()) },
    fKartF: { value: Array.from({ length: KARTS }, () => new THREE.Vector2(0, 1)) },
  };
  apply(m: THREE.ShaderMaterial) {
    let f = m.fragmentShader;
    const i = f.indexOf('void main()', f.indexOf('float ln('));
    const gather = 'vec3 dif, spe; gather(vW, N, V, 0.8, vec3(0.03), dif, spe);';
    if (i < 0 || !f.includes(gather)) throw new Error('fixtures: road shader layout changed; soft shadows cannot apply');
    f = f.slice(0, i) + SHADE + f.slice(i);
    m.fragmentShader = f.replace('* kartVis(P, L, dist)', '')
      .replace(gather, `${gather}\n  float ksh = 1.0; for (int i = 0; i < ${KARTS}; i++) ksh = min(ksh, kartShade(vW, fKarts[i], fKartF[i], fKey[i])); dif *= ksh;`)
      .replace('if (fKart.w > 0.0) {', 'if (false) {');
    Object.assign(m.uniforms, this.u);
    return m;
  }
  clear() { for (const k of this.u.fKarts.value) k.w = 0; }
  /** `lean` is the unit direction along the route at the kart. */
  set(i: number, x: number, y: number, z: number, w: number, fx: number, fz: number, floods: Fixture[], lean: [number, number], depth = 0.68) {
    this.u.fKarts.value[i].set(x, y, z, Math.min(1, w)); this.u.fKartF.value[i].set(fx, fz);
    let sx = 0, sz = 0, sum = 0;
    for (const l of floods) {
      const e = reach(l, [x, y, z]) * l.k; if (e <= 0) continue;
      const q = e * e, dy = Math.max(1, l.p[1] - y);
      sx += ((l.p[0] - x) / dy) * q; sz += ((l.p[2] - z) / dy) * q; sum += q;
    }
    if (sum <= 0) { this.u.fKey.value[i].set(0, 0, 0, 0); return; }
    sx = sx / sum + lean[0] * 0.45; sz = sz / sum + lean[1] * 0.45;
    const n = Math.hypot(sx, sz) || 1, k = Math.min(1.5, Math.max(1.1, n)) / n;
    this.u.fKey.value[i].set(sx * k, 0, sz * k, depth);
  }
}

const GATHER = 'vec3 dif, spe; gather(vW, N, V, 0.8, vec3(0.03), dif, spe);';
/** Metres over which a joined end eases onto the shared road level. */
export const SEAM = 40;

const meanAt = (R: Pick<Run, 'hw' | 'p'>, lights: Fixture[], s: number) => {
  let e = 0;
  for (const f of [-0.7, -0.35, 0, 0.35, 0.7]) { const p = R.p(s, f * R.hw(s)); for (const l of lights) if (l.flood) e += reach(l, p) * l.k; }
  return e / 5;
};

/** Add a flood bank beside a joined end that the regular spacing left dark. */
export function fillSeams(sc: Circuit, joined: [boolean, boolean], want: number) {
  const R = sc.R, side = R.trussSide();
  for (const end of [0, 1]) {
    if (!joined[end]) continue;
    const edge = end ? R.s1 : R.s0, u = end ? R.s1 - 5 : R.s0 + 5;
    if (meanAt(R, sc.lights, edge) > want * 0.8 || R.ride(u, side) || !R.walled(u, side)) continue;
    const n = sc.lights.length;
    sc.bank(sc.at(u), u, side, -0.3);
    const l = sc.lights[n]; if (!l) continue;
    const have = meanAt(R, sc.lights.filter((x) => x !== l), edge), one = meanAt(R, [{ ...l, k: 1 }], edge);
    if (one > 0) l.k = Math.min(1500, Math.max(50, (want - have) / one));
  }
}

/** Gain along the run that brings the mean road light at each joined end to `want`. */
export function seamGain(R: { s0: number; s1: number; hw(s: number): number; p(s: number, d: number): V }, lights: Fixture[], joined: [boolean, boolean], want: number) {
  const n = Math.ceil(R.s1 - R.s0) + 1, out = new Float32Array(n).fill(1);
  const floods = lights.filter((l) => l.flood), mean = (s: number) => meanAt(R, floods, s);
  for (const end of [0, 1]) {
    if (!joined[end]) continue;
    const at = (k: number) => (end ? R.s1 - k : R.s0 + k);
    const raw = Array.from({ length: SEAM + 8 }, (_, k) => mean(at(k)));
    for (let k = 0; k < Math.min(SEAM, n); k++) {
      let e = 0, c = 0; for (let j = Math.max(0, k - 3); j <= k + 3; j++) { e += raw[j]; c++; }
      e /= c; if (e < 0.05) continue;
      const t = k / SEAM, w = 1 - t * t * (3 - 2 * t), g = Math.min(3, Math.max(0.6, want / e));
      out[end ? n - 1 - k : k] *= 1 + (g - 1) * w;
    }
  }
  return out;
}

export function applySeam(m: THREE.ShaderMaterial, s0: number, gain: Float32Array) {
  const tex = new THREE.DataTexture(gain, gain.length, 1, THREE.RedFormat, THREE.FloatType); tex.needsUpdate = true;
  const f = m.fragmentShader, i = f.indexOf('void main()', f.indexOf('float ln('));
  m.fragmentShader = (f.slice(0, i) + 'uniform highp sampler2D fSeam; uniform vec2 fSeamAt;\n' + f.slice(i)).replace(GATHER, `${GATHER}
  { float q = clamp(s - fSeamAt.x, 0.0, fSeamAt.y - 1.0); int i0 = int(q); dif *= mix(texelFetch(fSeam, ivec2(i0, 0), 0).r, texelFetch(fSeam, ivec2(min(i0 + 1, int(fSeamAt.y) - 1), 0), 0).r, fract(q)); dif = evenLight(dif / max(fK.y, 1e-3), 2.4) * fK.y; }`);
  m.uniforms.fSeam = { value: tex }; m.uniforms.fSeamAt = { value: new THREE.Vector2(s0, gain.length) };
  return () => tex.dispose();
}

/** Metres of the span covered by the street layout. */
export function streetRows(st: Street, s0: number, s1: number) {
  const { data, width, height } = st.tex.image as { data: Float32Array; width: number; height: number };
  let n = 0; for (let i = Math.max(0, Math.floor(s0)); i < Math.min(height, s1); i++) if (data[i * width * 4 + 3] > 0) n++;
  return n;
}
