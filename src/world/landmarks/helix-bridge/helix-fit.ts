// Look of the Helix Bridge fitted to photographs. One atlas holds the surroundings the steel mirrors by night and by
// day, drawn from licensed photos and generated imagery, and the light and frit pattern of the canopy ribbons.
// Levels and colours follow measurements from night photos of 2019 to 2026, with the steel and canopy shading
// matched to the remodelled steelwork.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { LAMP_STEP, LED_PITCH, RIBBON_U } from './fixtures';
import { HALF } from './layout';

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;

const v4 = (a: number, b: number, c: number, d: number) => ({ value: new THREE.Vector4(a, b, c, d) });
export const fitUniforms = {
  uHfTex: { value: blank as THREE.Texture }, uFitOn: { value: 0 },
  // steel off the arc: body, key highlight, deck fill, env
  uHfA: v4(0.008, 1.5, 0.18, 1.0),
  // off the arc: below deck, violet spill, satin share, distance lift
  uHfB: v4(0.9, 0.03, 1.3, 0.25),
  // canopy level, deck level, deck edge off the arc
  uHfC: v4(1.0, 0.0, 0.2, 0.1),
  // glint gain, glint size, core, saturation
  uHfD: v4(3.2, 1.1, 1.0, 0.8),
  // day steel, day deck, day canopy, day contrast
  uHfE: v4(1.6, 1.15, 0.9, 1.4),
  // hue, keep scene
  uHfF: v4(0.25, 0.0, 0.15, 0.0),
};

let loading: Promise<void> | undefined;
/** Load the atlas once before the first build. Without it the earlier look stays. */
export function loadFit(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/helix-bridge/helix-fit.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
      // A canvas lets the kit block-compress the atlas.
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'helix-fit';
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 4; t.needsUpdate = true;
      fitUniforms.uHfTex.value = t; fitUniforms.uFitOn.value = 1;
    } catch (e) { console.warn('helix-fit atlas unavailable', e); }
  })());
}

/** Kinds of steel member, read as lmU1.x. */
export const KIND = { outer: 1, lower: 2, inner: 3, strut: 4, cable: 5, node: 6, pier: 7, trim: 8, fascia: 9 } as const;

const f = (v: number) => v.toFixed(4);

const SHARED = /* glsl */ `
uniform sampler2D uHfTex;
uniform float uFitOn;
uniform vec4 uHfA, uHfB, uHfC, uHfD, uHfE, uHfF;
vec3 hfC = vec3(0.0);
float hfK = 0.0;
vec3 hfDay = vec3(1.0);
vec3 hfAdd = vec3(0.0);
float hfL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Display-referred linear colour to scene radiance and back.
float hfEx() {
#ifdef SR_LIT
  return srBound ? 1.0 / max(srExposure, 0.5) : 0.6;
#else
  return 0.6;
#endif
}
vec3 hfScene(vec3 c) {
  vec3 y = max(c, 0.0); y = mix(y, 0.7 + 0.25 * (1.0 - exp(-(y - 0.7) / 0.25)), step(0.7, y));
  return pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08 * hfEx();
}
vec3 hfShow(vec3 c) { vec3 x = pow(max(c, 0.0) / (1.08 * hfEx()), vec3(1.45)); return x / (0.3334 + 0.9927 * x); }

// Measured LED and canopy hues: violet (about 280 degrees) to magenta (about 310).
vec3 hfHue(float t) {
  vec3 c = mix(vec3(0.42, 0.1, 1.0), vec3(1.0, 0.14, 0.72), clamp(t, 0.0, 1.0));
  return mix(vec3(hfL(c)), c, uHfD.w);
}
vec3 hfHueAt(float s) { return hfHue(uHfF.x + 0.25 * sin(s * 0.05 + 1.0)); }
const vec3 HF_WHITE = vec3(0.93, 0.97, 1.08);

// Surroundings mirrored by the steel. row 0 night, 1 day.
vec3 hfEnv(vec3 R, float row, float lod) {
  float u = atan(R.z, R.x) / 6.2831853 + 0.5;
  float v = 0.5 - 0.5 * clamp(R.y * 1.6, -1.0, 1.0);
  float m = 0.02 + 0.004 * exp2(lod);
  return textureLod(uHfTex, vec2(u, row * 0.25 + clamp(v, m, 1.0 - m) * 0.25), lod).rgb;
}
// Share of the span covered by canopy ribbons.
float hfCan(float s) {
  float a = smoothstep(-128.0, -112.0, s) * (1.0 - smoothstep(-100.0, -84.0, s)) * 0.6;
  float b = smoothstep(-70.0, -52.0, s) * (1.0 - smoothstep(-24.0, -6.0, s));
  float c = smoothstep(14.0, 32.0, s) * (1.0 - smoothstep(84.0, 102.0, s));
  return max(a, max(b, c));
}
vec3 hfTile(vec2 t, float col, float lod) { return textureLod(uHfTex, vec2(col * 0.5, 0.5) + clamp(t, 0.02, 0.98) * 0.5, lod).rgb; }

// Canopy ribbon. Returns night light; day holds the daylight colour.
vec3 hfCanopy(vec2 uv, float len, float px, float isMesh, out vec3 day, out float frame, out float frit) {
  // The ribbon's number rides in u.
  float id = floor((uv.x + 2.0) / ${f(RIBBON_U)});
  uv.x -= id * ${f(RIBBON_U)};
  vec2 t = vec2(uv.x / 10.832, uv.y / max(len, 1.0));
  float across = t.x;
  float r = lmH(vec2(id, 4.1));
  if (r > 0.5) t.x = 1.0 - t.x;
  float lod = clamp(log2(max(px * 47.0, 1.0)), 0.0, 5.0);
  vec3 n = hfTile(t, 0.0, lod);
  vec2 cell = vec2(2.708, 2.4);
  frame = max(hxLine(uv.x, cell.x, 0.035, px), hxLine(uv.y, cell.y, 0.03, px));
  frame = max(frame, 1.0 - smoothstep(0.05, 0.08 + px, min(min(uv.x, 10.83 - uv.x), min(uv.y, len - uv.y))));
  frame *= mix(0.6, 0.75, uLmNight);
  frit = n.b;
  float pane = 0.88 + 0.24 * lmH(floor(uv / cell) + id * 3.1);
  vec3 d = hfTile(t, 1.0, lod);
  day = d / vec3(0.465, 0.643, 0.801) * pane * vec3(0.76, 1.0, 1.24);
  // Each ribbon is lit from one end, alternating, and brightest on the side away from the road.
  float along = mod(id, 2.0) < 0.5 ? t.y : 1.0 - t.y;
  float beam = exp(-along * 1.8) * mix(1.75, 0.25, across);
  float I = (0.1 + beam * 1.7 + (n.r * 0.5 + n.g * 1.2) * 0.8) * 2.6;
  I = I / (1.0 + I / 2.2);
  vec3 hue = hfHue(uHfF.x + 0.17 + 0.3 * (r - 0.5) + 0.25 * (along - 0.5));
  // The hottest part of each beam pales.
  hue = mix(hue, vec3(0.9, 0.75, 1.0), clamp(beam * 0.08, 0.0, 0.4));
  return hue * I * pane * uHfC.x * (0.8 + 0.4 * r) * mix(1.0, 0.7, isMesh);
}
`;

export const FIT_PARS = SHARED + /* glsl */ `
// Response of steel to one light. x broad, y tight.
vec2 hfLobe(vec3 N, vec3 V, vec3 L, float polish) {
  float nl = dot(N, L);
  float nh = max(dot(N, normalize(L + V)), 0.0);
  return vec2(clamp(nl * 0.7 + 0.3, 0.0, 1.0), pow(nh, mix(6.0, 40.0, polish)) * mix(0.6, 2.2, polish) * smoothstep(-0.1, 0.2, nl));
}
`;

// Runs after the original code with role, W, q, N, across, dist, px, V, col in scope.
export const FIT_CODE = /* glsl */ `
if (uFitOn > 0.5) {
  float here = onArc * inLen;
  float can = hfCan(q.x);
  float night = uLmNight;
  if (role == 1) {
    int kind = int(lmU1.x + 0.5);
    float polish = kind == 1 ? 1.0 : kind == 2 || kind == 7 ? 0.85 : kind == 6 ? 0.6 : kind == 3 ? 0.35 : kind == 9 ? 0.4 : 0.25;
    bool isTube = kind <= 3 || kind == 7;
    vec3 R = reflect(-V, N);
    float thin = smoothstep(0.03, 0.2, px);
    float under = smoothstep(0.0, -1.2, q.z) * onArc;
    if (night < 0.999) {
      vec3 e = hfEnv(R, 1.0, mix(4.5, 2.0, polish) + thin * 1.5);
      float el = hfL(e) / 0.21;
      el = mix(1.0, clamp(el, 0.3, 2.2), mix(0.6, 1.0, polish) * uHfE.w);
      float up = smoothstep(-0.2, 0.9, N.y);
      hfAdd = vec3(0.97, 1.0, 1.04) * (0.05 + 0.16 * up) * el * uHfE.x * (1.0 - 0.6 * under) * (isTube ? 0.9 : 0.5);
      hfDay = vec3(mix(1.0, 0.8 + 0.6 * up, min(uHfE.x, 1.0)));
    }
    if (night > 0.0) {
      float lod = mix(5.0, 2.5, polish) + thin * 1.5;
      vec3 e = hfEnv(R, 0.0, min(lod, 6.0));
      float el = hfL(e);
      vec3 env = mix(vec3(el), e, 0.5) * (0.4 + 6.0 * el) * uHfA.w;
      // Road lamps on Bayfront Bridge to the east.
      float ks = (floor(q.x / 30.0) + 0.5) * 30.0;
      vec3 L1 = hxDir(vec3(ks - q.x, -22.0 - q.y, 9.0 - q.z), across);
      // Light from the nearest downlight.
      vec3 d = hxLampD(q, floor(q.x / ${f(LAMP_STEP)}));
      float lamp = 1.0 / (1.0 + dot(d, d) / 14.0);
      vec3 toAxis = normalize(-across * q.y + vec3(0.0, 3.0 - q.z, 0.0) + 1e-3);
      float nv = clamp(dot(N, V), 0.0, 1.0);
      // Members on the far side of the lattice and high above the deck sit back.
      float dk = 1.0 - 0.5 * smoothstep(-0.3, 1.0, clamp(-q.y * dot(V, across) / 5.0, -1.0, 1.0)) * onArc;
      float hgt = mix(1.0, 0.45 + 0.9 * exp(-max(q.z - 0.5, 0.0) / 4.0), 0.6);
      float farK = smoothstep(55.0, 150.0, dist);
      vec3 o;
      if (isTube) {
        // Polished tubes: a dark body carrying one long highlight and a weaker one from below.
        vec3 Vh = normalize(vec3(V.x, 0.0, V.z)) * 0.7;
        float band = smoothstep(0.78, 1.0, max(dot(N, normalize(normalize(Vh + vec3(0.0, 1.0, 0.0)) + V)), 0.0));
        float b2 = smoothstep(0.78, 1.0, max(dot(N, normalize(normalize(Vh + vec3(0.0, -1.0, 0.0)) + V)), 0.0));
        float sv = lmN(vec2(q.x * 0.15 + vLmInfo.z * 3.0, q.z * 0.3 + q.y * 0.2));
        float hl = (band * band + 0.2 * b2 * b2) * mix(1.0, 0.2 + 1.6 * sv, 0.7);
        float body = 0.035 * (0.6 + 0.8 * nv) * (0.7 + 0.6 * lamp);
        float kk = kind == 3 ? 0.9 : kind == 7 || kind == 2 ? 0.8 : 1.0;
        o = (HF_WHITE * (body * hgt + 1.4 * hl * mix(1.0, hgt, 0.5)) * kk + env * 0.6) * mix(1.0, 1.5, farK);
        // Pier legs brighten toward the uplights at their feet.
        if (kind == 7) o *= 0.5 + 1.2 * exp(-max(q.z + 10.5, 0.0) / 4.0);
      } else {
        // Satin struts: soft, even light from the deck and the road.
        float form = clamp(dot(N, normalize(L1 + vec3(0.0, -0.3, 0.0))) * 0.6 + 0.5, 0.0, 1.0);
        float sv = lmN(vec2(q.x * 0.6 + vLmUv.x * 0.37, q.z * 0.7 + q.y));
        float lv = 0.23 * mix(1.0, 0.3 + 1.4 * form, 0.9) * mix(1.0, 0.4 + 1.2 * sv, 0.7) * (0.8 + 0.5 * lamp) * hgt;
        if (kind == 5) lv *= 0.6;
        o = (HF_WHITE * lv + env * 0.3) * mix(1.0, 0.85, farK);
      }
      o *= mix(1.0, 0.5, under) * dk;
      // Violet spill around the canopies and beside each LED.
      float sp2 = can * (kind == 1 ? 0.4 : 1.0) * smoothstep(0.5, 2.5, q.z) * exp(-max(q.z - 5.0, 0.0) / 1.8) * (0.5 + 0.5 * clamp(dot(N, toAxis) + 0.3, 0.0, 1.0));
      o += hfHueAt(q.x) * sp2 * 0.06 * dk * mix(1.0, 0.85, farK);
      if (kind == 1) {
        float cc = (fract(vLmUv.x / ${f(LED_PITCH)} + 0.5) - 0.5) * ${f(LED_PITCH)};
        o += hfHueAt(q.x) * exp(-abs(cc) / 0.3) * 0.1 * smoothstep(0.4, 1.0, q.z) * (1.0 - 0.6 * thin);
      }
      if (here < 1.0) {
        // Off the arc the steel of the ramps keeps the earlier, broader light.
        vec3 onA = o;
        float satin = 1.0 - polish;
        float vary = lmN(vec2(q.x * 0.35 + vLmInfo.z * 5.0, q.z * 0.5 + q.y * 0.4));
        vec3 L2 = hxDir(vec3(ks + 15.0 - q.x - 30.0 * step(ks, q.x), 30.0 - q.y, 6.0 - q.z), across);
        vec2 a = hfLobe(N, V, L1, polish), b = hfLobe(N, V, L2, polish);
        float key = (a.y + 0.6 * b.y) * uHfA.y * mix(0.45, 1.4, vary);
        float broad = (a.x * 0.7 + b.x * 0.4);
        vec3 toDeck = normalize(-across * q.y + vec3(0.0, -max(q.z, 0.5), 0.0));
        float fromDeck = clamp(dot(N, toDeck) * 0.6 + 0.5, 0.0, 1.0) * exp(-max(q.z, 0.0) / 7.0);
        vec2 c = hfLobe(N, V, hxDir(d, across), polish);
        float fill = uHfA.z * (0.35 + 1.3 * satin * uHfB.z) * (fromDeck * (0.6 + 0.8 * lamp) + broad * 0.45);
        fill *= mix(0.7, 1.3, vary);
        vec3 white = HF_WHITE * (uHfA.x + fill + key * 0.5 + c.y * lamp * uHfA.y * 0.6);
        // Below the deck only the surroundings and the pier uplights reach the steel.
        vec3 low = HF_WHITE * (uHfA.x + (key * 0.6 + uHfA.z * broad * 0.5 * mix(0.6, 1.3, vary)) * uHfB.x);
        float qs = (fract((q.x + 97.5) / 65.0 + 0.5) - 0.5) * 65.0;
        if (abs(qs) < 16.0 && abs(q.x) < 130.0 && q.z < 0.0) {
          vec3 p = vec3(-qs, sign(q.y) * 4.4 - q.y, -10.2 - q.z);
          vec2 l = hfLobe(N, V, hxDir(p, across), polish * 0.7);
          low += vec3(1.0, 0.85, 0.7) * (l.x * 0.05 + l.y * 0.3) * 20.0 / (dot(p, p) + 8.0);
        }
        o = mix(white, low, under) + env * mix(1.0, 0.8, under);
        // Violet spill around the canopies, strongest on the inner members.
        float innerK = kind == 1 ? 0.45 : 1.0;
        float spill = can * innerK * (0.4 + 0.6 * clamp(dot(N, toAxis) + 0.4, 0.0, 1.0)) * smoothstep(0.0, 2.0, q.z) * exp(-max(q.z - 5.5, 0.0) / 2.0);
        o += hfHueAt(q.x) * spill * uHfB.y * mix(0.6, 1.4, vary);
        if (kind == 1) {
          float cc = (fract(vLmUv.x / ${f(LED_PITCH)} + 0.5) - 0.5) * ${f(LED_PITCH)};
          float outward = 0.3 + 0.7 * smoothstep(-0.3, 0.8, -dot(N, toAxis));
          o += hfHueAt(q.x) * exp(-abs(cc) / 0.25) * outward * 0.12 * smoothstep(0.6, 1.2, q.z) * (1.0 - thin);
        }
        // The lit deck edge reads as one pale line from the road.
        float edge = (1.0 - smoothstep(0.4, 1.6, abs(q.z - 0.4))) * step(3.0, abs(q.y));
        if (kind == 9 || kind == 8 || kind == 2) {
          float lip = kind == 9 ? 0.15 + 0.85 * smoothstep(-0.15, 0.0, q.z) : 1.0;
          o += HF_WHITE * uHfC.w * edge * lip * (0.4 + 1.2 * lamp) * mix(0.5, 1.4, vary);
        }
        if (kind == 3) o *= 0.9;
        o = mix(o, onA, mix(0.5, 1.0, here));
      }
      float lampE = 0.75 + 0.5 * lamp, eFar = mix(1.0, 0.75, farK);
      if (kind == 8 && q.z < -0.2) o *= 0.35;
      if (kind == 4 || kind == 5) o *= mix(1.0, 0.8, under);
      if (kind == 2 && abs(abs(q.y) - 4.68) < 0.3 && abs(q.z + 0.375) < 0.3) o += HF_WHITE * 0.1 * lampE * (0.6 + 0.6 * nv) * mix(1.0, 0.7, farK);
      // The deck edge beam and the pod rims read as one pale line.
      if (kind == 9 && (vLmInfo.y > 1.5 || (q.y > 4.0 && q.z > -0.5 && q.z < 0.1))) {
        float t = clamp((0.06 - q.z) / 0.56, 0.0, 1.0);
        float seam = 1.0 - 0.3 * hxLine(q.x, 2.7083, 0.03, px);
        o = HF_WHITE * 1.1 * mix(1.3, 0.6, t) * lampE * seam * eFar;
      }
      // Handrail and posts.
      if ((kind == 8 || kind == 2) && q.z > 0.02 && q.z < 1.25 && abs(q.y) > 3.4 && abs(q.y) < 16.0 && (abs(q.y) < 3.9 || q.y > 4.9))
        o = HF_WHITE * 0.85 * lampE * eFar * (q.z > 1.0 ? 1.3 : 0.8);
      o *= mix(1.0, 0.6, smoothstep(250.0, 600.0, dist));
      hfC = o;
      hfK = night * mix(0.5, 1.0, here);
    }
  } else if (role == 2 || role == 3) {
    float rel = clamp(hfL(col) / 0.14, 0.5, 1.6);
    hfDay = vec3(1.04, 1.0, 0.97) * uHfE.y;
    hfDay *= role == 2 ? mix(1.28, 1.65, smoothstep(4.0, 5.5, q.y)) : 1.14;
    if (role == 2) {
      // Pale chevron bands across the deck, seen from the air.
      float ch = q.x + abs(q.y) * 1.25;
      float bnd = hxLine(ch, 10.833, 0.35, px) * (1.0 - smoothstep(3.4, 3.7, abs(q.y)));
      hfDay *= 1.0 + 0.5 * (bnd * 0.8 - 0.1 + 0.2 * (lmH(vec2(floor(ch / 10.833), 2.0)) - 0.5));
    }
    if (night > 0.0) {
      float u = role == 2 ? q.x : vLmUv.x, v = role == 2 ? q.y : vLmUv.y;
      float k = floor(u / ${f(LAMP_STEP)});
      float acc = 0.0;
      for (int i = -1; i <= 1; i++) {
        vec3 d = hxLampD(vec3(u, v, 0.0), k + float(i));
        acc += exp(-dot(d.xy, d.xy) / 30.0);
      }
      float edge = exp(-max(${f(HALF)} - abs(v), 0.0) / 0.6);
      vec3 o = vec3(1.0, 0.96, 1.02) * uHfC.z * (0.55 + 0.6 * acc) * (1.0 - 0.25 * edge);
      if (role == 2) o += hfHueAt(q.x) * can * uHfC.z * 0.35 * onArc;
      if (role == 3) {
        float c = (fract(u / 10.0) - 0.5) * 10.0, side = mod(floor(u / 10.0), 2.0) * 2.0 - 1.0;
        vec2 d = vec2(c, v - side * vLmInfo.z * 0.6);
        o = vec3(1.0, 0.96, 1.0) * uHfC.z * (0.25 + 0.7 * exp(-dot(d, d) / 14.0));
      }
      hfC = o * rel;
      // Keep the small DNA lenses and markers in the floor.
      float lens = max(emit.r, max(emit.g, emit.b));
      if (role == 2 && dist < 80.0) hfC += emit / max(lens, 1e-3) * smoothstep(0.8, 1.6, lens) * 0.9;
      hfK = night * (role == 3 ? 0.6 : 0.85);
    }
  } else if (role == 5) {
    hfDay = vec3(1.1);
    if (night > 0.0) {
      float qs = (fract((q.x + 97.5) / 65.0 + 0.5) - 0.5) * 65.0;
      float pool = exp(-abs(qs) / 5.0);
      hfC = vec3(1.0, 0.88, 0.74) * (0.06 + 0.1 * pool) * (0.7 + 0.5 * N.y) * clamp(hfL(col) / 0.5, 0.4, 1.3);
      hfK = night * 0.8;
    }
  } else if (role == 12) {
    if (night > 0.0) { hfC = HF_WHITE * 0.012 * clamp(hfL(col) / 0.14, 0.5, 1.5); hfK = night * 0.6; }
  } else if (role == 6) {
    vec3 g = t3.rgb / max(max(t3.r, t3.g), max(t3.b, 1e-3));
    bool tinted = g.g < 0.5;
    hfC = (tinted ? mix(hfHueAt(q.x), vec3(1.0), 0.3) : g) * 0.9 * min(vLmInfo.y, 1.0);
    hfK = night;
  } else if (role == 7) {
    hfC = HF_WHITE * 0.08;
    hfK = night;
  } else if (role == 8) {
    // The grind rail keeps its markers.
    hfC = mix(HF_WHITE, vec3(0.85, 0.75, 1.0), 0.5) * (0.08 + 0.22 * hxLine(vLmUv.x, 4.0, 0.5, px));
    hfK = night;
    hfDay = vec3(uHfE.y);
  } else if (role == 9) {
    vec3 day; float frame, frit;
    vec3 L = hfCanopy(vLmUv, vLmInfo.z, px, t5.y, day, frame, frit);
    hfC = mix(L * mix(1.0, 0.6, smoothstep(80.0, 220.0, dist)) * mix(1.0, 0.6, smoothstep(300.0, 500.0, dist)), HF_WHITE * 0.05, frame);
    hfK = night;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(day * (t5.y > 0.5 ? vec3(0.36, 0.38, 0.4) : vec3(0.16, 0.34, 0.5) * 1.15), vec3(0.5), frame), min(uHfE.z, 1.0));
  }
}
`;

export const FIT_LIT = /* glsl */ `
if (uFitOn > 0.5) {
  vec3 old = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
  vec3 dayC = old * hfDay;
  if (hfAdd.r > 0.0) {
    // The added sky reflection follows the daylight reaching the scene.
    float lvl = 1.0;
#ifdef SR_LIT
    if (srBound) lvl = clamp(hfL(hfShow(srSkyColor * 1.5)) / 0.4, 0.15, 1.3);
#endif
    dayC += hfScene(hfAdd * lvl);
  }
  vec3 o = dayC;
  if (hfK > 0.0) o = mix(mix(dayC, old, uLmNight), hfScene(hfC + min(hfShow(old), vec3(0.2)) * uHfF.z) * uLmGlow, hfK);
  else if (uLmNight > 0.0) o = mix(dayC, old, uLmNight);
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  totalEmissiveRadiance = o;
}
`;

export const FIT_GLASS_PARS = SHARED;

export const FIT_GLASS = /* glsl */ `
if (uFitOn > 0.5) {
  vec3 q = hxSEH(W);
  float dist = length(vViewPosition);
  if (role == 9) {
    vec3 day; float frame, frit;
    vec3 L = hfCanopy(vLmUv, vLmInfo.z, px, t5.y, day, frame, frit);
    hfC = mix(L * mix(1.0, 0.96, smoothstep(80.0, 220.0, dist)), HF_WHITE * 0.06, frame);
    hfK = uLmNight;
    float isMesh = t5.y;
    vec3 tint = isMesh > 0.5 ? vec3(0.42, 0.44, 0.47) : vec3(0.16, 0.42, 0.7);
    float k = min(uHfE.z, 1.0);
    hfAdd = mix(tint * day * mix(0.8, 1.15, frit), vec3(0.6), frame) * 0.575 * uHfE.z;
    // By day the ends of each ribbon thin out.
    float t = vLmUv.y / max(vLmInfo.z, 1.0);
    float a = mix(mix(mix(0.6, 0.85, frit), 1.0, frame), 1.0, 0.55) * mix(1.0, 0.15 + 0.85 * smoothstep(0.05, 0.3, min(t, 1.0 - t)), 0.8);
    diffuseColor.a = mix(diffuseColor.a, mix(a, mix(0.8, 1.0, frame), uLmNight), max(k, uLmNight));
  } else if (uLmNight > 0.0) {
    // Balustrade glass catches the deck light along its foot.
    float k = 1.0 - smoothstep(14.0, 18.0, abs(q.y));
    float lp = 0.7 + 0.6 * exp(-abs(fract(q.x / 10.833) - 0.5) * 4.0);
    float pane = 0.8 + 0.4 * lmH(vec2(floor(vLmUv.x / 1.354), 7.0));
    hfC = HF_WHITE * 0.45 * (0.3 + 1.8 * exp(-vLmUv.y * 3.5)) * lp * pane * k;
    hfK = uLmNight * k;
    diffuseColor.a = mix(diffuseColor.a, max(diffuseColor.a, 0.3), hfK);
  }
}
`;

export const FIT_GLASS_LIT = /* glsl */ `
if (uFitOn > 0.5) {
  vec3 old = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
  vec3 o = old;
  if (hfAdd.b > 0.0) {
    float lvl = 1.0;
#ifdef SR_LIT
    if (srBound) lvl = clamp(hfL(hfShow(srSkyColor * 1.5)) / 0.4, 0.15, 1.3);
#endif
    o = mix(old, hfScene(hfAdd * lvl) + old * 0.35, 0.85 * min(uHfE.z, 1.0) * (1.0 - uLmNight));
  }
  if (hfK > 0.0) o = mix(o, hfScene(hfC) * uLmGlow, hfK);
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  totalEmissiveRadiance = o;
}
`;

/** Fitted glints: a tight white core inside a small violet halo, of even strength. */
export const FIT_GLARE_PARS = /* glsl */ `uniform float uFitOn; uniform vec4 uHfD, uHfF;\n`;
export const FIT_GLARE_VERT = /* glsl */ `
if (uFitOn > 0.5) {
  float pw = gPrm.w;
  bool tinted = gCol.g < 0.5 * max(gCol.r, gCol.b);
  bool wide = gPrm.z > 0.45;
  // Across the bay the points merge, so they shrink and dim.
  float away = smoothstep(300.0, 500.0, gD);
  float mn = gD * uGPx * uGMin * 1.25 * uHfD.y * mix(1.0, 0.8, away);
  gS = max(gPrm.z * 0.8 * uHfD.y * mix(0.6, 1.0, gNear), mn) * step(0.01, uLmNight);
  float h = fract(sin(dot(position, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  vec3 hue = mix(vec3(0.42, 0.1, 1.0), vec3(1.0, 0.14, 0.72), clamp(uHfF.x + 0.3 * (h - 0.5), 0.0, 1.0));
  hue = mix(vec3(dot(hue, vec3(0.2126, 0.7152, 0.0722))), hue, uHfD.w);
  float even = gPrm.z < 0.31 ? pw * 0.6 : mix(pw, max(pw, 1.0), 0.6);
  vGCol = (tinted ? hue : vec3(0.95, 0.97, 1.0)) * even * uHfD.x * (wide ? 0.25 : tinted ? 1.0 : 0.8)
    * mix(0.8, 1.0, gNear) * mix(1.0, 0.22, smoothstep(50.0, 180.0, gD)) * mix(1.0, 0.4 + 0.3 * smoothstep(800.0, 1200.0, gD), away) * (1.0 - smoothstep(1500.0, 2600.0, gD));
}
{
  // Further off the points shrink and a few drop out.
  float fk = smoothstep(50.0, 140.0, gD);
  float keep = step(0.15 * fk, fract(sin(dot(position, vec3(39.346, 11.135, 83.155))) * 24634.6345));
  vGCol *= keep;
  gS *= mix(1.0, 0.9, fk) * keep;
}
`;
export const FIT_GLARE_FRAG = /* glsl */ `
if (uFitOn > 0.5) {
  float core = exp(-gR * gR * 12.0);
  float halo = exp(-gR * gR * 5.0) * (1.0 - smoothstep(0.7, 1.0, gR));
  float pk = max(vGCol.r, max(vGCol.g, vGCol.b));
  vec3 c = vGCol * (halo * 0.4125 + core * 1.2) + vec3(pk) * exp(-gR * gR * 22.0) * uHfD.z;
  gl_FragColor = vec4(c * uLmNight * uLmGlow * gK, 1.0);
}
`;
