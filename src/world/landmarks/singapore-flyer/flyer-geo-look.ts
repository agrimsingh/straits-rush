// Shading of the remodelled wheel, spliced into the Flyer's shared extension so it adds no program.
// Every vertex carries its rest position in vLmUv (x, y); z never moves, so the merged far LOD shades the same way.
// lmU0.x = part, lmU0.y = scale of the capsule, lmU0.z = lod.
import { CAPSULE_COUNT, FRAME, HUB_Y, RIM_R } from './wheel';

export const FG_ROLE = 20;
export const PART = { chord: 0, brace: 1, cross: 2, cradle: 3, lamp: 4, hub: 5, ring: 6, cab: 7, rail: 9, ladder: 10, cap: 11 } as const;

const f = (v: number) => v.toFixed(5);
const STEP = (Math.PI * 2) / CAPSULE_COUNT;
const BAY = STEP * RIM_R;

/** Reviewed settings. */
const SET = {
  rim: 0.9, grey: 0.2, wash: 0.4, lamp: 1.0, hot: 0.6, node: 3.5, inner: 0.7, near: 1.0, far: 1.4, sat: 0.85,
  led: 1.8, ledW: 0.1, nearLed: 0.9, open: 0.9, gap: 0.9, inset: 0.3, flat: 0.85, fill: 0.07,
  col: 1.1, comp: 0.2, dayRim: 0.85, spec: 0.6,
};
const K = (n: keyof typeof SET) => SET[n].toFixed(3);

export const FG_PARS = /* glsl */`
float fgOn = 0.0;
float fgSpec = 1.0;
// Coverage of a stroke of half width h, never thinner than one pixel.
float fgStroke(float d, float h, float px) { float e = max(h, px * 0.5); return clamp(0.5 - (abs(d) - e) / px, 0.0, 1.0); }
// Blue-violet wash, a few nodes lighter, held back from full saturation.
vec3 fgHue(float id) {
  vec3 c = mix(vec3(0.13, 0.12, 1.0), vec3(0.08, 0.4, 1.0), step(0.86, lmH(vec2(id, 17.0))));
  return mix(vec3(0.42, 0.42, 0.5), c, ${K('sat')});
}
// Even uplight on the columns and spindle.
vec3 fgColumn(vec3 N, vec3 V, float y) {
  vec2 v = normalize(V.xz + vec2(1e-4, 0.0));
  vec2 k = normalize(v * 0.7 + vec2(-v.y, v.x));
  float key = smoothstep(-0.6, 1.0, dot(N.xz, k));
  float rise = 0.85 + 0.4 * exp(-max(y - 18.0, 0.0) / 30.0);
  return vec3(0.2, 0.205, 0.27) * (0.45 + 0.75 * key) * rise * ${K('col')};
}
`;

export const FG_CODE = /* glsl */`
if (role == ${FG_ROLE}) {
  vec3 L = flL(vLmWorld - vec3(${FRAME.origin.map(f).join(', ')}));
  vec3 N = flL(lmWorldN);
  vec3 V = flL(normalize(cameraPosition - vLmWorld));
  float px = clamp(length(vViewPosition) * 0.0017, 0.002, 4.0);
  int part = int(lmU0.x + 0.5);
  vec3 p = vec3(vLmUv, vFlP.z);
  float far = smoothstep(0.25, 0.9, px);
  float night = smoothstep(0.0, 0.7, uLmNight);
  vec3 alb = vLmColor.rgb, c = vec3(0.0);
  float facing = clamp(dot(N, V), 0.0, 1.0);
  float form = 0.6 + 0.4 * facing + 0.15 * N.y;
  vec3 grey = vec3(0.8, 0.82, 1.15) * ${K('grey')} * form;

  if (part <= 4 || part == 9 || part == 10) {
    float r = length(p.xy);
    vec2 rad = p.xy / max(r, 1e-3);
    float s = (atan(p.y, p.x) + 1.5707963) / ${f(STEP)};
    float id = mod(floor(s + 0.5), 28.0);
    float t = (s - floor(s + 0.5)) * ${f(BAY)};
    float d = abs(t);
    vec3 hue = fgHue(id);
    float node = exp(-max(d - 1.8, 0.0) / ${K('node')});
    float h = 0.8 + 0.4 * lmH(vec2(id, 3.0));
    vec3 hot = mix(hue, vec3(0.8, 0.85, 1.0), ${K('hot')});
    float gain = ${K('rim')} * mix(${K('near')}, ${K('far')}, far);
    if (part == 0) {
      float inner = clamp(0.35 - 1.1 * N.z * sign(p.z) - 0.2 * dot(N.xy, rad), 0.0, 1.0);
      inner = mix(inner, ${K('inner')}, far);
      // Flood spots on the inner face of each chord.
      float sw = max(0.8, px * 1.2), sp = (d - 3.4) / sw;
      float spot = exp(-sp * sp) * mix(1.0, 0.8 / sw, 0.5);
      c = grey + (hue * (${K('wash')} + 1.0 * node * h) * mix(0.3, 1.0, inner) + hot * spot * mix(inner, 1.0, far) * ${K('lamp')}) * gain;
    } else if (part == 1) {
      c = grey * 0.8 + hue * (${K('wash')} * 1.3 + 0.9 * node * h) * form * gain;
    } else if (part == 2) {
      float mid = 1.0 - smoothstep(1.2, 2.6, abs(p.z));
      c = grey + (hue * 1.2 * form + hot * mid * 0.9 * ${K('lamp')}) * h * gain;
    } else if (part == 3) {
      c = grey * 0.8 + hue * (0.6 + 0.6 * node) * form * gain;
    } else if (part == 4) {
      c = hot * 2.2 * ${K('lamp')} * h * mix(1.0, 1.4, far);
    } else if (part == 9) {
      c = grey * 0.35 + hue * 0.05 * gain;
    } else {
      c = grey * 0.7 + hue * (${K('wash')} + 0.5 * node) * gain;
    }
    alb *= ${K('dayRim')};
  } else if (part == 5) {
    c = fgColumn(N, V, L.y) * (0.85 + 0.25 * N.y);
  } else if (part == 6) {
    c = grey * 0.6 + vec3(0.1, 0.12, 0.8) * 0.12;
  } else {
    // Capsule.
    float sc = lmU0.y, qpx = px / sc;
    vec3 q = p / sc;
    float az = abs(q.z);
    float th = atan(q.y, abs(q.x));
    float endc = part == 11 ? 1.0 : 0.0;
    float ring = (1.0 - smoothstep(0.2, 0.2 + qpx, abs(az - 1.35))) * (1.0 - endc);
    float glass;
    if (endc > 0.5) glass = 1.0 - smoothstep(1.5, 1.5 + qpx, length(q.xy));
    else glass = clamp(min(min((th + 0.7) * 1.9, (0.95 - th) * 1.9), 3.15 - az) / qpx + 0.5, 0.0, 1.0);
    float band = endc > 0.5 ? 0.0 : flLine((th - 0.05) * 1.9, 0.12, qpx);
    glass *= (1.0 - band) * (1.0 - ring);
    float res = 1.0 - smoothstep(0.08, 0.3, qpx);
    vec4 inside = vec4(0.3, 0.34, 0.38, 0.0);
    if (glass > 0.01 && res > 0.0) {
      vec4 tr = flCabin(vec3(q.xy * 0.9, clamp(q.z, -3.25, 3.25)), -V, fract(vLmInfo.z));
      inside = vec4(mix(inside.rgb, tr.rgb, res), tr.w * res);
    }
    // Daylight: slate barrel, blue-grey glazing, darker end collars and pale turning rings.
    vec3 body = mix(vLmColor.rgb, vec3(0.03, 0.05, 0.09), max(endc, smoothstep(3.15, 3.25, az)));
    body = mix(body, vec3(0.03, 0.1, 0.15), band);
    body = mix(body, vec3(0.3, 0.31, 0.32), ring);
    alb = mix(body, t2.rgb * (0.6 + 1.2 * inside.rgb), glass);
    roughnessFactor = mix(0.5, 0.25, glass);
    metalnessFactor = mix(0.15, 0.3, glass);
    fgSpec = ${K('spec')};

    vec2 hub = normalize(L.xy - p.xy - vec2(0.0, ${f(HUB_Y)}));
    float led;
    if (lmU0.z < 0.5) {
      // Fixed outline around each flank window.
      vec2 bq = vec2(az - 3.05, abs(q.y - 0.1) - 1.2);
      float sd = length(max(bq, 0.0)) + min(max(bq.x, bq.y), 0.0);
      led = fgStroke(sd, 0.1, qpx) * (1.0 - endc) * step(0.5, abs(q.x)) * (1.0 - ring);
      led *= ${K('nearLed')};
    } else {
      // Level outline around the projected silhouette, which is how the strips read from afar.
      vec3 Vc = V;
      vec3 X = normalize(vec3(Vc.z, 0.0, -Vc.x) + vec3(1e-4, 0.0, 0.0));
      vec3 Y = cross(Vc, X);
      vec2 e = vec2(3.4 * abs(X.z) + 1.8 * abs(X.x), 3.4 * abs(Y.z) * 0.6 + 1.85 * abs(Y.y) * ${K('flat')}) - ${K('inset')};
      vec2 o = vec2(dot(q, X), dot(q, Y));
      vec2 rr = abs(o) - e + 0.45;
      float so = length(max(rr, 0.0)) + min(max(rr.x, rr.y), 0.0) - 0.45;
      led = fgStroke(so, ${K('ledW')}, qpx);
      // The side facing the hub sits behind the cradle.
      vec2 out2 = normalize(vec2(dot(hub, X.xy), dot(hub, Y.xy)) + 1e-4);
      float toward = dot(o / e, out2);
      led *= mix(1.0, smoothstep(-0.9, -0.6, toward), ${K('open')} * smoothstep(0.5, 0.75, abs(Vc.z)));
      led *= 1.0 - ${K('gap')} * ring * (1.0 - smoothstep(0.45, 0.75, abs(Vc.z)));
    }
    float under = clamp(dot(N.xy, -hub) * 0.8 + 0.2, 0.0, 1.0);
    float nearC = lmU0.z < 0.5 ? 1.0 : 0.0;
    vec3 dark = vec3(0.025, 0.028, 0.05) * form * (1.0 + 1.5 * nearC) + vec3(0.16, 0.16, 1.0) * (under + 0.25 * nearC) * 0.25 * form;
    dark += grey * 0.5 * ring * nearC;
    dark += vec3(0.5, 0.6, 1.0) * ${K('fill')} * glass * (0.6 + inside.rgb);
    c = dark + vec3(0.7, 0.8, 1.0) * led * ${K('led')};
  }
  #if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metalnessFactor *= 0.35; roughnessFactor = max(roughnessFactor, 0.3);
  #endif
  diffuseColor.rgb = alb;
  totalEmissiveRadiance -= lmEmit;
  fpC = c; fpK = night; fpSpec = 0.0;
  fgOn = night;
  role = 0;
}
`;

/** After the existing code: columns and bearing housings. */
export const FG_POST = /* glsl */`
  if ((role == 2 || (role == 13 && L.y > 80.0 && abs(L.x) < 6.0))) {
    float nk = smoothstep(0.0, 0.7, uLmNight);
    vec3 cc = fgColumn(N, V, L.y);
    if (role == 2) cc += vec3(0.02, 0.03, 0.25) * exp(-abs(L.y - 22.0) / 8.0) * clamp(-N.z * sign(L.z), 0.0, 1.0);
    fpC = cc;
    fpK = max(fpK, nk);
    fgOn = nk;
  }
`;

export const FG_LIT = /* glsl */`
reflectedLight.indirectSpecular *= fgSpec; reflectedLight.directSpecular *= fgSpec;
if (fgOn > 0.0 && uBay[0].w > 0.0) {
  // Hold the wheel's own colour through the shared shore wash that follows.
  float k = uBay[0].w * uBay[6].x;
  if (lmWorldN.y >= 0.6) k *= smoothstep(15.0, 60.0, distance(vLmWorld, cameraPosition));
  vec3 want = bbShow(totalEmissiveRadiance);
  vec3 x = want;
  for (int i = 0; i < 3; i++) {
    vec3 got = mix(x, bbWarm(x * uBay[3].x, uBay[3].y, uBay[3].w), k);
    x = max(x + (want - got) * 1.3, 0.0);
  }
  totalEmissiveRadiance = mix(totalEmissiveRadiance, bbScene(min(x, want * 2.5 + 0.05)), fgOn * ${K('comp')});
}
`;
