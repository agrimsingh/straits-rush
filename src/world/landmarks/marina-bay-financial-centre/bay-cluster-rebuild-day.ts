// Daylight on the glass of the Marina Bay Financial Centre, The Sail and One Raffles Quay seen across the bay,
// fitted together to photos of the cluster: one family of steel blue on the financial centre, clearer separation
// between the volumes of each tower, and steadier brightness while the exposure adapts. The fit fades out on the
// streets around the towers. Only daylight terms change, so night light stays as it is. The edits apply when a
// program compiles, which keeps shared programs shared. ?baycluster=0 turns them off.
import type { IUniform } from 'three';
import { frameTargets } from '../../../render/lighting/shared/hooks';

interface Part {
  /** Declaration the helpers go in front of. */
  at: string;
  pars: string;
  /** Source text and its replacement. */
  edits: [string, string][];
}

/** Measured exposure of the frame, auto exposure included. */
export const bayClusterDayU: Record<string, IUniform> = { uBcdEx: { get value() { return frameTargets.exposure; }, set value(_v: number) {} } };

const COMMON = /* glsl */ `uniform float uBcdEx;
float bcdL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 bcdNorm(vec3 c) { return c / max(bcdL(c), 1e-4); }
// Weight of the fit: full from across the bay, none from the streets around the towers.
float bcdW() {
  vec2 d = cameraPosition.xz - vec2(140.0, 380.0);
  float r = length(d);
  return smoothstep(0.2, 0.7, dot(d / max(r, 1.0), vec2(0.34, -0.94))) * smoothstep(150.0, 300.0, r);
}
float bcdK(float k) { return mix(1.0, k, bcdW()); }
// Holds drawn daylight steadier on screen while the exposure adapts.
float bcdHold() {
#ifdef SR_LIT
  if (srBound && uBcdEx > 0.05 && uBcdEx != 1.0) return bcdK(exp2(-clamp(log2(uBcdEx / 1.05), -0.8, 1.0) * 0.7));
#endif
  return 1.0;
}`;

// Marina Bay Financial Centre: the daylight skin in mbfc-rebuild-skin.ts.
const MBFC: Part = {
  at: `vec2 rbEnv(vec3 p, vec3 r, int tw, float px, float dist)`,
  pars: `// Deeper coating for the glass, with less cyan and a softer shoulder.
vec3 bcdCoat(vec3 c) {
  float w = bcdW();
  if (w <= 0.0) return c;
  float o = max(bcdL(c), 1e-4);
  float k = o * 0.72;
  float kn = 0.2;
  if (k > kn) k = kn + (k - kn) / (1.0 + (k - kn) * 4.0);
  k *= bcdHold();
  vec3 h = mix(vec3(0.495, 0.99, 2.25), vec3(0.6325, 1.03, 1.8), smoothstep(0.04, 0.22, k));
  return mix(c, max(bcdNorm(mix(bcdNorm(c), bcdNorm(h), 0.75)), 0.0) * k, w);
}`,
  edits: [
    [`vec3 rbCoat(float l, float cy, float ch) {`, `vec3 bcdCoat0(float l, float cy, float ch) {`],
    [`float rbRoll(float l) {`, `vec3 rbCoat(float l, float cy, float ch) { return bcdCoat(bcdCoat0(l, cy, ch)); }
float rbRoll(float l) {`],
    [`float light = max(mix(0.85, turn, 1.5), 0.2);`, `float light = max(mix(0.85, turn, 1.5), 0.2);
  {
    // Each volume of a tower mirrors its own share of sky.
    float vol = tw == 0 ? (st > 1.5 ? 0.66 : 0.5) : tw == 1 ? (st < 3.5 ? 0.78 : 1.05) : (st > 5.75 ? 0.65 : 0.95);
    // The lower shaft of Tower 3 mirrors the darker city.
    if (tw == 2) vol *= mix(0.78, 1.088, smoothstep(70.0, 130.0, y));
    light = mix(light, 0.8 * pow(light / 0.8, 1.15) * vol, bcdW());
  }`],
    [`vec4 c = textureLod(uMlEnv, vec2(u, clamp(v, 0.002, 0.998)), lod);
  float e = rbLum(`, `vec4 c = textureLod(uMlEnv, vec2(u, clamp(v, 0.002, 0.998)), min(lod + 0.8 * bcdW(), 6.0));
  float e = rbLum(`],
    [`mix(0.6, 0.8, smoothstep(0.5, 1.0, turn))), 0.12);
  e = mix(e, 0.85, over * 0.6);`, `mix(0.6, 0.8, smoothstep(0.5, 1.0, turn))), 0.12);
  if (e < 1.0) e = mix(1.0, e, bcdK(0.8));
  e = mix(e, 0.85, over * 0.6);`],
    [`float dk = mix(1.0, 0.68, smoothstep(420.0, 650.0, dist));`, `float dk = mix(1.0, mix(0.68, 0.8, bcdW()), smoothstep(420.0, 650.0, dist));`],
    [`float m = 0.297 * turn * 0.85 * 0.55 * mix(1.0, 0.68, smoothstep(420.0, 650.0, dist));`, `float m = 0.297 * turn * 0.85 * 0.55 * mix(1.0, mix(0.68, 0.8, bcdW()), smoothstep(420.0, 650.0, dist)) * bcdK(0.796);`],
    [`float bc = mix(1.2, 1.35, bv), lc = mix(1.2, 1.25, bv), lpc = mix(0.9, 1.0, bv);`, `float bc = mix(1.2, 1.35, bv), lc = mix(1.2, 1.25, bv), lpc = mix(0.9, 1.0, bv);
    if (tw == 0) { bc *= bcdK(1.4); lc *= bcdK(1.4); }`],
    [`rbDay = A1.rgb * A1.w * up * turn * mix(0.8, 1.0, bv);`, `rbDay = A1.rgb * A1.w * up * turn * mix(0.8, 1.0, bv) * bcdK(0.832) * bcdHold();`],
    [`rbDay = vec3(0.92, 1.0, 1.06) * l * mix(0.7, 1.0, bv);`, `rbDay = vec3(0.92, 1.0, 1.06) * l * mix(0.7, 1.0, bv) * bcdK(0.728) * bcdHold();`],
  ],
};

// The Sail: the daylight layers in the-sail/sail-mat.ts.
const SAIL: Part = {
  at: `float slL(vec3 c)`,
  pars: `vec3 bcdSail(vec3 c, float k) {
  vec3 t = mix(bcdNorm(c), bcdNorm(vec3(0.72, 1.02, 1.5)), 0.5);
  return mix(c, max(bcdNorm(t), 0.0) * bcdL(c) * k, bcdW());
}`,
  edits: [
    [`vec3 trimC = vec3(0.29, 0.335, 0.355) * uSm0E.w;`, `vec3 trimC = vec3(0.29, 0.335, 0.355) * uSm0E.w * bcdK(0.92);`],
    [`smGain = max(smGain, 0.3);`, `smGain = max(smGain * max(1.0 + 0.2 * bcdW() * smTurn, 0.5), 0.3);`],
    [`G *= cp ? (bay == 0 ? uSmCpt.x : uSmCpt.y) : west ? uSmZone.y : uSmZone.x;
      if (face == 5 || face == 6) G = midC * 0.85;`, `G *= cp ? (bay == 0 ? uSmCpt.x : uSmCpt.y) : west ? uSmZone.y : uSmZone.x;
      if (face == 5 || face == 6) G = midC * 0.85;
      G = bcdSail(G, cp ? 0.85 : west ? 0.92 : 1.08);`],
    [`float rh = uSm0A.w *`, `pv *= bcdK(0.8);
      float rh = uSm0A.w *`],
    [`solidC, 0.7) * uSmZone.z *`, `solidC, 0.7) * uSmZone.z * bcdK(0.9) *`],
    [`c *= 1.0 - 0.25 * slCov(fx, -0.03, 0.03, wfx);
      } else if (bay == 3) {`, `c *= 1.0 - 0.25 * slCov(fx, -0.03, 0.03, wfx);
        {
          // Small dark openings between the fins.
          float op = slCov(fx, 0.78, 1.0, wfx) + slCov(fx, 0.0, 0.22, wfx);
          float orow = slCov(fl, 0.5, 0.88, wy);
          float ov = mix(0.7, 0.4 + 0.6 * lmH(vec2(floor(fx + 0.5) + b.x, row) + seed + 91.0), aa);
          c *= 1.0 - 0.45 * bcdW() * min(op, 1.0) * orow * ov;
        }
      } else if (bay == 3) {`],
    [`slCol = slCap(slCol, uSm0E.y);`, `slCol = slCap(slCol, uSm0E.y) * bcdHold() * bcdK(mix(1.0, 0.75, smoothstep(560.0, 720.0, dist)));`],
  ],
};

// One Raffles Quay: the daylight term in one-raffles-quay/orq-mat.ts.
const ORQ: Part = {
  at: `float omLum(vec3 c)`,
  pars: ``,
  edits: [
    [`if (night < 1.0) dayC = max(mix(vec3(omLum(D)), D, 1.1), 0.0) * (1.0 + 0.25 * fres + 0.3 * sun);`, `if (night < 1.0) dayC = max(mix(vec3(omLum(D)), D, 1.1), 0.0) * (1.0 + 0.25 * fres + 0.3 * sun);
    if (night < 1.0 && bcdW() > 0.0) {
      float ol = max(bcdL(dayC), 1e-4);
      // The broad level of the face is drawn toward one range; its detail keeps its contrast.
      float om = max(bcdL(omTex(OM_DAY[fi], t, vec2(0.25, 0.0), vec2(0.0, 0.25))), 1e-3) * (1.0 + 0.25 * fres + 0.3 * sun);
      float ok = 0.14 * pow(om / 0.14, 0.45) / om * 0.8 * (1.0 + 0.35 * (side == 0 ? 0.5 : -0.5)) * mix(0.85, 1.1, smoothstep(20.0, 220.0, y));
      vec3 oc = bcdNorm(mix(bcdNorm(dayC), bcdNorm(vec3(0.62, 1.05, 1.6)), 0.5)) * ol * ok * bcdHold();
      dayC = mix(dayC, oc, bcdW());
    }`],
  ],
};

const PARTS: Record<string, Part> = { 'mbfc-facade-3': MBFC, 'the-sail-night': SAIL, 'one-raffles-quay-facade': ORQ };
const off = typeof location !== 'undefined' && new URLSearchParams(location.search).get('baycluster') === '0';

/** Rewrites the compiled fragment source of one material, or of the members of a shared program. */
export function bayClusterDay(id: string, group?: string[], rename?: ((code: string) => string)[]): ((src: string) => string) | null {
  if (off) return null;
  const hits = (group ?? [id]).flatMap((i, at) => (PARTS[i] ? [{ p: PARTS[i], rn: rename?.[at] ?? ((c: string) => c) }] : []));
  if (!hits.length) return null;
  return (src) => {
    let f = src, any = false;
    for (const { p, rn } of hits) {
      const edits = p.edits.map(([a, b]) => [rn(a), rn(b)] as const), at = rn(p.at);
      // A material whose daylight source has moved on keeps its own look.
      if (!f.includes(at) || !edits.every(([a]) => f.includes(a))) continue;
      f = edits.reduce((s, [a, b]) => s.replace(a, () => b), f).replace(at, () => `${rn(p.pars)}\n${at}`);
      any = true;
    }
    return any ? f.replace('#include <lights_pars_begin>', () => `#include <lights_pars_begin>\n${COMMON}\n`) : f;
  };
}
