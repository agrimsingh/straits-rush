// Night light of the Singapore Flyer over the remodelled wheel, after photographs of the real installation.
// Light on the truss falls off from the fixtures at each node and keeps its hue; outer chords stay grey
// steel up close; from afar the truss gathers into one lit band with a white-hot fixture under each capsule
// and capsules read as open C-shaped outlines; columns take one even flood; the terminal sits under a
// continuous row of warm downlights over a long, lettered printed frontage. Daylight is untouched.
import * as THREE from 'three';
import { bayLit, bayU } from '../_kit/baybaked';
import { COLUMN_Z } from './layout';
import { CAPSULE_COUNT, FRAME, HUB_Y, RIM_R } from './wheel';

type V4 = [number, number, number, number];

/** Reviewed settings, read in GLSL as uFx[i]. */
const LOOK: Record<string, V4> = {
  hue: [0.12, 0.22, 1.0, 1.5],     // 0 near truss colour, gain
  wash: [0.6, 1.4, 3.4, 0.2],      // 1 base wash, node boost, node falloff (m), grey steel
  core: [1.0, 0.55, 0.5, 0.7],     // 2 hot cores, white share of cores, far gain, far chord wash
  deep: [0.6, 0.8, 0.5, 0.2],      // 3 unused, spill on paving, downlight points, section variation
  cab: [1.6, 0.85, 0.16, 0.22],    // 4 LED gain, far outline width, shell, interior
  col: [0.27, 0.29, 0.35, 0.75],   // 5 column colour, far scale
  wire: [0.18, 0.6, 0.9, 2.2],     // 6 spokes, dampers, stays, sky backdrop
  term: [1.0, 0.95, 0.6, 0.9],     // 7 terminal mix, wash gain, lit share, interior gain
  tint: [1.0, 0.77, 0.36, 1.0],    // 8 terminal tint, mural gain
  misc: [1.25, 0.45, 0.7, 1.0],    // 9 dusk gain, headroom, shore compensation, mural spread
  near: [1.0, 1.45, 1.1, 0.0],     // 10 near end-on strips, near LED gain, soffit gain
  x3: [0.5, 0.3, 0.0, 0.0],        // 11 far headroom, outer chord wash
  band: [0.6, 0.45, 1.05, 1.4],    // 12 far band gain, fill, width, fixture gain
  fix: [1.05, 0.9, 0.3, 0.0],      // 13 fixture size, white, variation, near fixture gain
  far: [0.9, 1.0, 0.04, 0.35],     // 14 far capsule height, opening, interior, inset
  farHue: [0.26, 0.26, 1.0, 1.0],  // 15 far truss colour, far member gain
  obl: [0.0, 1.3, 1.0, 0.9],       // 16 oblique: node pool, cross bars, brace light, ribbon width
  obl2: [1.0, 0.0, 1.2, 1.0],      // 17 oblique: chord runs, fixtures kept, bar offset (m), member gain
  oblHue: [0.22, 0.12, 1.0, 0.03], // 18 oblique truss colour, capsule interior
  x1: [0.8, 0.0, 0.25, 0.35],      // 19 chord spots, unused, grey on far band, column edge tint
  front: [0.8, 0.35, 0.5, 0.6],    // 20 mullions, mural grid, top-floor glazing share, extra mural height (m)
  front2: [0.85, 0.65, 0.9, 0.07], // 21 mural saturation, top glazing gain, title gain
  x4: [0.72, 0.55, 0.0, 0.22],     // 22 spoke half width (px), scallop contrast, unused, end window light
  wrap: [0.7, 0.92, 0.6, 0.1],     // 23 wrap gain, wrap contrast, lit share of top glazing, unlit rooms
  web: [0.75, 0.85, 0.8, 0.5],     // 24 crossed spokes, damper gain, truss spill, rise toward the rim
};
const SLOTS = Object.keys(LOOK).length;
const fx = Object.values(LOOK).map((v) => new THREE.Vector4(...v));
/** x on, y unused, z dusk (1 outside the bay night grade), w solid cables. */
export const fxUniforms = { uFx: { value: fx }, uFxOn: { value: new THREE.Vector4(1, 0, 0, 0) } };

/** Strength of the bay night grade, which repaints every pixel without depth as sky. */
export const skyCover = () => bayU.uBay.value[9].w * bayU.uBay.value[6].w;
export function fxFrame() { fxUniforms.uFxOn.value.z = 1 - Math.min(1, bayU.uBay.value[10].w); }

const f = (v: number) => v.toFixed(5);
const STEP = (Math.PI * 2) / CAPSULE_COUNT;
const BAY = STEP * RIM_R;
const ORIGIN = `vec3(${FRAME.origin.map(f).join(', ')})`;

export const FX_COMMON = /* glsl */`
uniform vec4 uFx[${SLOTS}];
uniform vec4 uFxOn;
float fxHead = 1.0;
// Display-referred linear colour to scene radiance, with a little headroom for small bright sources.
vec3 fxScene(vec3 c) {
  vec3 y = max(c, 0.0), o = min(max(y - 1.0, 0.0), 2.0) * uFx[9].y * fxHead;
  y = mix(y, 0.7 + 0.27 * (1.0 - exp(-(y - 0.7) / 0.27)), step(0.7, y));
  vec3 x = pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08 + o;
  #ifdef SR_LIT
  if (srBound) return x / max(srExposure, 0.5);
  #endif
  return x * 0.6;
}
vec3 fxL(vec3 w) { const float c = ${f(Math.cos(FRAME.rotationY))}, s = ${f(Math.sin(FRAME.rotationY))}; return vec3(c * w.x - s * w.z, w.y, s * w.x + c * w.z); }
float fxH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float fxObl = 0.0;
float fxGain() { return mix(1.0, uFx[9].x, uFxOn.z); }
// Keep the hue when a channel clips, letting only the excess run toward white.
vec3 fxHold(vec3 c, float white) {
  float m = max(c.r, max(c.g, c.b));
  if (m <= 1.0) return c;
  return mix(c / m, vec3(1.0), clamp((m - 1.0) * white, 0.0, 0.8));
}
// Colour of the truss at node id; a few nodes lean toward cyan.
vec3 fxHue(float id, float far) {
  vec3 c = mix(uFx[0].rgb, mix(uFx[15].rgb, uFx[18].rgb, fxObl), far);
  c = mix(c, vec3(0.08, 0.5, 1.0), 0.3 * step(0.82, fxH(vec2(id, 17.0))) * far * (1.0 - 0.8 * fxObl));
  // The dusk air over the gardens leans green.
  return c * mix(vec3(1.0), vec3(1.1, 0.85, 1.0), uFxOn.z * far);
}
`;

/** Hooks read by the terminal light in photo.ts. Declared before it. */
export const FX_TERM = FX_COMMON + /* glsl */`
float fxT() { return uFxOn.x * smoothstep(0.0, 0.7, uLmNight) * uFx[7].x; }
// Overlapping scallops of one continuous row of downlights.
float fxPool(float old, float u, float dep, float t, float px) {
  float k = fxT();
  if (k <= 0.0) return old;
  float id = floor(u / 4.5 + 0.5), d = u - id * 4.5;
  float sec = 1.0 + uFx[3].w * (fxH(vec2(floor(u / 18.0 + t * 0.37), t + 3.0)) - 0.5);
  float h = fxH(vec2(id, t + 11.0)), blur = smoothstep(0.8, 2.2, px);
  float w = 0.6 + dep * 0.42;
  float lobe = mix(exp(-d * d / (2.0 * w * w)) * (0.85 + 0.3 * h), 0.55, blur);
  float v = mix(0.8, 0.22 + 1.3 * lobe, uFx[22].y) * (0.25 + 1.0 * exp(-dep / 3.0));
  // Cones of light that open downward and overlap into a band.
  float cw = 0.55 + dep * 0.55;
  float cone = mix(exp(-d * d / (2.0 * cw * cw)) * (0.8 + 0.4 * h), 0.6, blur);
  v = mix(v, (0.42 + 0.95 * cone) * (0.2 + 1.25 * exp(-dep / 2.6)), 0.8);
  v *= sec * smoothstep(-0.1, 0.48, dep) * uFx[7].y;
  return mix(old, v, k);
}
vec3 fxTint(vec3 c) { return mix(c, uFx[8].rgb, fxT()); }
float fxLit(float s) { return mix(s, uFx[7].z, fxT()); }
float fxIn(float g) { return mix(g, g * uFx[7].w, fxT()); }
float fxDark(float g) { return mix(g, uFx[23].w, fxT()); }
// Long printed runs on the lower storeys facing the road.
float fxKind(float kind, float deg, float t) {
  if (fxT() > 0.5 && uFx[9].w > 0.5 && kind < 2.5 && deg > 19.0 && deg < 155.0 && t < 1.5) {
    if (t > 0.5 && deg < 29.0) return kind;
    return 2.0;
  }
  return kind;
}
`;

/** After PHOTO_PARS: the terminal frontage under its row of downlights. */
export const FX_FRONT = /* glsl */`
float fxSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
// Distance to the strokes of "OVER THE CITY"; cap height 1, width 10.82.
float fxTitle(vec2 p) {
  float d = 9.0; vec2 q;
  if (p.x > -0.16 && p.x < 0.96) { q = p - vec2(0.00, 0.0); d = min(d, fxSeg(q, vec2(0.80, 0.50), vec2(0.76, 0.72))); d = min(d, fxSeg(q, vec2(0.76, 0.72), vec2(0.65, 0.89))); d = min(d, fxSeg(q, vec2(0.65, 0.89), vec2(0.49, 0.99))); d = min(d, fxSeg(q, vec2(0.49, 0.99), vec2(0.31, 0.99))); d = min(d, fxSeg(q, vec2(0.31, 0.99), vec2(0.15, 0.89))); d = min(d, fxSeg(q, vec2(0.15, 0.89), vec2(0.04, 0.72))); d = min(d, fxSeg(q, vec2(0.04, 0.72), vec2(0.00, 0.50))); d = min(d, fxSeg(q, vec2(0.00, 0.50), vec2(0.04, 0.28))); d = min(d, fxSeg(q, vec2(0.04, 0.28), vec2(0.15, 0.11))); d = min(d, fxSeg(q, vec2(0.15, 0.11), vec2(0.31, 0.01))); d = min(d, fxSeg(q, vec2(0.31, 0.01), vec2(0.49, 0.01))); d = min(d, fxSeg(q, vec2(0.49, 0.01), vec2(0.65, 0.11))); d = min(d, fxSeg(q, vec2(0.65, 0.11), vec2(0.76, 0.28))); d = min(d, fxSeg(q, vec2(0.76, 0.28), vec2(0.80, 0.50))); }
  if (p.x > 0.96 && p.x < 1.98) { q = p - vec2(1.12, 0.0); d = min(d, fxSeg(q, vec2(0.00, 1.00), vec2(0.35, 0.00))); d = min(d, fxSeg(q, vec2(0.35, 0.00), vec2(0.70, 1.00))); }
  if (p.x > 1.98 && p.x < 2.85) { q = p - vec2(2.14, 0.0); d = min(d, fxSeg(q, vec2(0.55, 1.00), vec2(0.00, 1.00))); d = min(d, fxSeg(q, vec2(0.00, 1.00), vec2(0.00, 0.00))); d = min(d, fxSeg(q, vec2(0.00, 0.00), vec2(0.55, 0.00))); d = min(d, fxSeg(q, vec2(0.00, 0.52), vec2(0.48, 0.52))); }
  if (p.x > 2.85 && p.x < 3.77) { q = p - vec2(3.01, 0.0); d = min(d, fxSeg(q, vec2(0.00, 0.00), vec2(0.00, 1.00))); d = min(d, fxSeg(q, vec2(0.00, 1.00), vec2(0.32, 1.00))); d = min(d, fxSeg(q, vec2(0.32, 1.00), vec2(0.47, 0.95))); d = min(d, fxSeg(q, vec2(0.47, 0.95), vec2(0.57, 0.82))); d = min(d, fxSeg(q, vec2(0.57, 0.82), vec2(0.57, 0.66))); d = min(d, fxSeg(q, vec2(0.57, 0.66), vec2(0.47, 0.53))); d = min(d, fxSeg(q, vec2(0.47, 0.53), vec2(0.32, 0.48))); d = min(d, fxSeg(q, vec2(0.32, 0.48), vec2(0.00, 0.48))); d = min(d, fxSeg(q, vec2(0.28, 0.48), vec2(0.60, 0.00))); }
  if (p.x > 4.39 && p.x < 5.33) { q = p - vec2(4.55, 0.0); d = min(d, fxSeg(q, vec2(0.00, 1.00), vec2(0.62, 1.00))); d = min(d, fxSeg(q, vec2(0.31, 1.00), vec2(0.31, 0.00))); }
  if (p.x > 5.33 && p.x < 6.27) { q = p - vec2(5.49, 0.0); d = min(d, fxSeg(q, vec2(0.00, 0.00), vec2(0.00, 1.00))); d = min(d, fxSeg(q, vec2(0.62, 0.00), vec2(0.62, 1.00))); d = min(d, fxSeg(q, vec2(0.00, 0.52), vec2(0.62, 0.52))); }
  if (p.x > 6.27 && p.x < 7.14) { q = p - vec2(6.43, 0.0); d = min(d, fxSeg(q, vec2(0.55, 1.00), vec2(0.00, 1.00))); d = min(d, fxSeg(q, vec2(0.00, 1.00), vec2(0.00, 0.00))); d = min(d, fxSeg(q, vec2(0.00, 0.00), vec2(0.55, 0.00))); d = min(d, fxSeg(q, vec2(0.00, 0.52), vec2(0.48, 0.52))); }
  if (p.x > 7.76 && p.x < 8.74) { q = p - vec2(7.92, 0.0); d = min(d, fxSeg(q, vec2(0.68, 0.85), vec2(0.52, 0.98))); d = min(d, fxSeg(q, vec2(0.52, 0.98), vec2(0.34, 0.99))); d = min(d, fxSeg(q, vec2(0.34, 0.99), vec2(0.16, 0.90))); d = min(d, fxSeg(q, vec2(0.16, 0.90), vec2(0.04, 0.73))); d = min(d, fxSeg(q, vec2(0.04, 0.73), vec2(0.00, 0.50))); d = min(d, fxSeg(q, vec2(0.00, 0.50), vec2(0.04, 0.27))); d = min(d, fxSeg(q, vec2(0.04, 0.27), vec2(0.16, 0.10))); d = min(d, fxSeg(q, vec2(0.16, 0.10), vec2(0.34, 0.01))); d = min(d, fxSeg(q, vec2(0.34, 0.01), vec2(0.52, 0.02))); d = min(d, fxSeg(q, vec2(0.52, 0.02), vec2(0.68, 0.15))); }
  if (p.x > 8.74 && p.x < 9.06) { q = p - vec2(8.90, 0.0); d = min(d, fxSeg(q, vec2(0.00, 0.00), vec2(0.00, 1.00))); }
  if (p.x > 9.06 && p.x < 10.00) { q = p - vec2(9.22, 0.0); d = min(d, fxSeg(q, vec2(0.00, 1.00), vec2(0.62, 1.00))); d = min(d, fxSeg(q, vec2(0.31, 1.00), vec2(0.31, 0.00))); }
  if (p.x > 10.00 && p.x < 10.98) { q = p - vec2(10.16, 0.0); d = min(d, fxSeg(q, vec2(0.00, 1.00), vec2(0.33, 0.48))); d = min(d, fxSeg(q, vec2(0.33, 0.48), vec2(0.66, 1.00))); d = min(d, fxSeg(q, vec2(0.33, 0.48), vec2(0.33, 0.00))); }
  return d;
}
// Centre (arc m) and cap height of the title nearest u on the ground storey.
vec2 fxTitleAt(float u) { return u < 65.0 ? vec2(47.3, 1.05) : u < 95.0 ? vec2(82.5, 0.95) : vec2(107.2, 1.05); }
// Printed wrap: two rows of deep violet panels with round pictures, its highlights held down.
vec3 fxWrap(float u, float y, float hh, bool g0, float t, vec3 light, vec2 gx, vec2 gy, float px, float py) {
  float rh = hh * 0.5, W = g0 ? 2.25 : 1.8;
  vec2 at = fxTitleAt(u);
  float cap = at.y;
  vec2 tq = vec2(u - at.x, y - rh) / cap + vec2(5.41, 0.5);
  vec2 bx = abs(tq - vec2(5.41, 0.5)) - vec2(5.71, 0.75);
  float clear = g0 ? 1.0 - smoothstep(0.0, 0.8, max(bx.x, bx.y)) : 0.0;
  float TW = g0 ? 9.0 : 6.0;
  vec2 ts = vec2(TW, hh);
  vec3 m = fpCell(mod(floor(u / TW) + t, 3.0), vec2(fract(u / TW), y / hh), gx / ts, gy / ts);
  float lum = dot(m, vec3(0.3, 0.5, 0.2));
  m *= pow(clamp(lum / 0.018, 0.3, 30.0), uFx[23].y) * 0.0212 / max(lum, 0.004) * uFx[23].x;
  m = mix(vec3(dot(m, vec3(0.3, 0.5, 0.2))), m, uFx[21].x);
  m *= uFx[8].w * (0.45 + 1.3 * light + vec3(0.2, 0.2, 0.28));
  m *= 1.0 - 0.5 * clear;
  float fr = max(fpGrid(u, W, 0.045, px), fpLine(y - rh, 0.045, py) * (1.0 - 0.8 * clear));
  fr = max(fr, fpLine(y - hh + 0.04, 0.05, py));
  m = mix(m, vec3(0.5, 0.47, 0.42) * (light + 0.2), min(fr * uFx[20].y * 1.4, 1.0));
  float ta = max(px, py) / cap;
  if (g0 && uFx[21].z > 0.0 && max(bx.x, bx.y) < ta) {
    float sw = max(0.09, ta * 0.5);
    float title = clamp(0.5 - (fxTitle(tq) - sw) / ta, 0.0, 1.0) * mix(1.0, 0.09 / sw, 0.5);
    m = mix(m, vec3(0.95, 0.88, 0.75) * (0.55 + 0.5 * light) * uFx[21].z, title);
  }
  return m;
}
// Glazing: a cooler, dimmer interior under a bright ceiling line, with the soffit mirrored in the head of each pane.
vec3 fxGlass(vec3 room, float u, float y, float hh, vec3 light, float py) {
  float v = clamp(y / hh, 0.0, 1.0);
  float pane = fxH(vec2(floor(u / 1.8), 5.0));
  vec3 g = mix(room, vec3(dot(room, vec3(0.3, 0.5, 0.2))), 0.35) * vec3(0.8, 1.05, 1.1);
  g *= (0.55 + 0.75 * smoothstep(0.1, 0.9, v)) * (0.85 + 0.3 * pane);
  g += vec3(0.75, 0.95, 1.0) * 0.35 * fpLine(y - hh + 0.45, 0.06, py) * step(0.25, fract(u / 3.6));
  g += light * 0.08 * smoothstep(0.6, 1.0, v);
  return mix(room, g, 0.8);
}
vec3 fpFront(float kind, float u, vec3 T, float h, vec3 ray, vec2 gx, vec2 gy) {
  float k = fxT();
  if (k <= 0.0) return fpFront0(kind, u, T, h, ray, gx, gy);
  float H = T.z - T.y, dep = max(H - h, 0.0), px = max(length(vec2(gx.x, gy.x)), 0.002), py = max(length(vec2(gx.y, gy.y)), 0.002);
  vec3 light = fpLight(u, dep, T.x, px);
  // Cladding panels with a fine vertical joint every 1.5 m.
  float joint = fpGrid(u, 1.5, 0.035, px) * uFx[20].x;
  float pan = 0.93 + 0.14 * fxH(vec2(floor(u / 1.5), floor(h / 1.4) + T.x * 9.0));
  vec3 tex = fpClad(vec2(u, h), gx, gy);
  vec3 clad = tex * light * 1.5 * mix(1.0, pan, 0.8) * (1.0 - 0.6 * joint);
  // Square metal panels, each catching the light a little differently.
  vec2 cp = vec2(u / 1.5, dep / 1.4), ci = floor(cp), cf = fract(cp);
  float cr = fxH(ci + T.x * 13.0);
  float jt = max(fpGrid(u, 1.5, 0.04, px), fpGrid(dep, 1.4, 0.04, py));
  float sheen = (0.86 + 0.28 * cr) * (1.08 - 0.16 * cf.y);
  vec3 c2 = mix(tex, vec3(0.72), 0.5) * light * 1.5 * sheen * (1.0 - 0.55 * jt);
  // Vents high on some panels.
  float vent = step(0.93, fxH(vec2(ci.x, T.x + 71.0))) * step(ci.y, 0.5) * step(abs(cf.x - 0.5), 0.25) * step(abs(cf.y - 0.55), 0.14);
  c2 *= 1.0 - 0.6 * vent * (1.0 - smoothstep(0.1, 0.3, px));
  clad = mix(clad, c2, 0.8);
  bool g0 = T.x < 0.5;
  float top = g0 ? 5.5 : 3.5, bot = g0 ? 0.3 : 0.45;
  vec3 c;
  if (kind < 0.5) {
    c = clad * (1.0 - 0.3 * fpGrid(u, 9.0, 0.2, px)) * (0.65 + 0.35 * smoothstep(0.0, 0.8, h));
    // Runs of glazing between the clad bays of the top storey.
    float bay = floor(u / 18.0), bu = u - bay * 18.0;
    if (T.x > 1.5 && fxH(vec2(bay, 41.0)) < uFx[20].z) {
      float win = smoothstep(3.0 - px, 3.0 + px, bu) * (1.0 - smoothstep(15.0 - px, 15.0 + px, bu)) * smoothstep(0.6 - py, 0.6 + py, h) * (1.0 - smoothstep(3.5 - py, 3.5 + py, h));
      if (win > 0.0) {
        vec2 s = vec2(6.0, 2.9), p = vec2(fract((bu - 3.0) / 6.0), clamp((h - 0.6) / 2.9, 0.0, 1.0));
        float r = fxH(vec2(bay, 43.0));
        vec2 e = ray.xy / max(ray.z, 0.15);
        vec2 q = fpBox(p, vec3(e / (1.0 + abs(e) * vec2(2.2, 3.0)), 1.0), vec3(s, 4.0));
        vec3 room = fpCell(5.0 + step(0.5, r), q, gx / s, gy / s) * 1.7 * uFx[21].y * mix(vec3(1.0), vec3(0.75, 1.0, 1.05), step(0.5, fract(r * 7.0)));
        room = fxGlass(room, bu, h - 0.6, 2.9, light, py);
        room *= mix(0.15, 1.0, step(fxH(vec2(bay * 2.0 + step(9.0, bu), 47.0)), uFx[23].z));
        room = mix(room + vec3(0.01, 0.013, 0.02), vec3(0.03) + light * 0.05, fpGrid(bu, 1.5, 0.05, px));
        c = mix(c, room, win);
      }
    }
  } else if (kind > 1.5) {
    top += uFx[20].w * (g0 ? 1.0 : 0.0);
    float inside = smoothstep(bot - py, bot + py, h) * (1.0 - smoothstep(top - py, top + py, h));
    c = mix(clad, fxWrap(u, clamp(h - bot, 0.0, top - bot), top - bot, g0, T.x, light, gx, gy, px, py), inside);
  } else {
    c = fpFront0(1.0, u, T, h, ray, gx, gy);
    c = mix(fxGlass(c, u, h - bot, top - bot, light, py) + vec3(0.008, 0.0104, 0.016), vec3(0.03) + light * 0.05, fpGrid(u, 1.8, 0.05, px) * 0.8);
    float inside = smoothstep(bot - py, bot + py, h) * (1.0 - smoothstep(top - py, top + py, h));
    c = mix(clad, c, inside);
  }
  return k >= 1.0 ? c : mix(fpFront0(kind, u, T, h, ray, gx, gy), c, k);
}
`;

export const FX_PARS = /* glsl */`
float fxOn = 0.0;
float fxStroke(float d, float h, float px) { float e = max(h, px * 0.5); return clamp(0.5 - (abs(d) - e) / px, 0.0, 1.0); }
float fxCov(float d, float px) { return clamp(0.5 + d / px, 0.0, 1.0); }

// Truss light. p, n in the turning frame. part: 0 chord, 1 brace, 2 cross, 3 cradle, 4 lamp, 9 rail, 10 ladder.
vec3 fxRim(int part, vec3 p, vec3 n, vec3 N, float px, float far) {
  float r = length(p.xy); vec2 rad = p.xy / max(r, 1e-3);
  float s = (atan(p.y, p.x) + 1.5707963) / ${f(STEP)};
  float id = mod(floor(s + 0.5), 28.0);
  float t = (s - floor(s + 0.5)) * ${f(BAY)}, d = abs(t);
  float sz = p.z < 0.0 ? -1.0 : 1.0;
  vec3 hue = fxHue(id, far);
  float h = 0.8 + 0.4 * fxH(vec2(id, 3.0));
  // Fixtures sit on the cross members either side of each node and throw light along the bay.
  float node = exp(-max(d - 2.0, 0.0) / (uFx[1].z * (1.0 + 0.3 * far)));
  float I = uFx[1].x + uFx[1].y * node * h;
  vec2 tan2 = vec2(-rad.y, rad.x);
  float toward = clamp(0.75 - 0.4 * dot(n.xy, tan2) * sign(t), 0.4, 1.15);
  float form = 0.8 + 0.25 * abs(n.z);
  vec3 grey = vec3(0.95, 0.97, 1.05) * uFx[1].w * (0.7 + 0.4 * clamp(0.5 - 0.6 * N.y, 0.0, 1.0) + 0.15 * dot(N.xz, vec2(0.6, 0.8)));
  grey *= 1.0 - 0.8 * far;
  vec3 hot = mix(hue, vec3(0.9, 0.92, 1.0), uFx[2].y);
  float gain = uFx[0].w * (1.0 + uFx[2].z * far) * mix(1.0, mix(uFx[15].w, uFx[17].w, fxObl), far) * fxGain();
  vec3 c = vec3(0.0), core = vec3(0.0);
  if (part == 0) {
    float inner = clamp(0.35 - 1.2 * n.z * sz - 0.15 * dot(n.xy, rad), 0.0, 1.0);
    inner = mix(inner, uFx[2].w, far);
    float sw = max(0.8, px), sp = (d - 3.4) / sw;
    float spot = exp(-sp * sp) * mix(1.0, 0.8 / sw, 0.4);
    c = hue * I * mix(uFx[11].y, 1.0, inner);
    core = hot * spot * mix(inner, 0.6, far) * 0.9;
    grey *= 1.0 - 0.5 * inner;
  } else if (part == 1) {
    c = hue * I * 1.3 * mix(toward, 1.0, far) * form; grey *= 0.6;
  } else if (part == 2) {
    float mid = 1.0 - smoothstep(1.0, 2.6, abs(p.z));
    c = hue * 1.3 * form * h;
    core = hot * mid * 1.1 * h;
    grey *= 0.5;
  } else if (part == 3) {
    c = hue * (0.6 + 0.8 * node * h) * form * (1.2 - 0.5 * smoothstep(69.0, 71.0, r)); grey *= 0.6;
  } else if (part == 4) {
    return mix(mix(hot, vec3(1.0), 0.4) * 1.8, mix(hue, vec3(0.8, 0.85, 1.0), 0.45) * 1.6, 1.0 - far) * uFx[2].x * h * fxGain();
  } else if (part == 9) {
    return grey * 0.6 + hue * 0.04;
  } else {
    c = hue * I * 0.6; grey *= 0.6;
  }
  // Faces turned into the truss take the wash; the outside stays steel.
  float into = clamp(0.5 - 0.9 * n.z * sz, 0.0, 1.0) * smoothstep(0.6, 2.2, abs(p.z)) + (1.0 - smoothstep(0.6, 2.2, abs(p.z))) * 0.9;
  float kk = 1.0 - far;
  if (part == 1 || part == 3) c *= mix(1.0, 0.6 + 0.9 * into, kk);
  if (part == 0) grey *= 1.0 + 0.6 * kk;
  // Hold the node fixtures in the blue of the wash.
  core = mix(core, mix(hue, vec3(0.8, 0.85, 1.0), 0.3) * dot(core, vec3(0.33)) * 0.9, kk);
  return grey + fxHold(c * gain, 0.3) + core * uFx[2].x * fxGain();
}

// Columns and spindle under one broad, even flood.
vec3 fxColumn(vec3 L, vec3 N, vec3 V, float px) {
  vec2 v = normalize(V.xz + vec2(1e-4, 0.0));
  vec2 k = normalize(v + vec2(-v.y, v.x) * 0.8);
  float key = clamp(dot(N.xz, k) * 0.55 + 0.6, 0.0, 1.0);
  float rise = 0.9 + 0.25 * exp(-max(L.y - 18.0, 0.0) / 40.0);
  float head = smoothstep(84.0, 88.0, L.y);
  float under = mix(1.0, 0.85 + 0.25 * clamp(-N.y + 0.3, 0.0, 1.0), head);
  float seam = fxStroke((fract((L.y - 1.0) / 12.0 + 0.5) - 0.5) * 12.0, 0.05, px) * (1.0 - smoothstep(0.1, 0.4, px));
  float far = smoothstep(0.4, 0.8, px);
  float shade = mix(0.5 + 0.65 * key, 0.28 + 1.1 * key * key, 0.6);
  vec3 c = uFx[5].rgb * shade * rise * under * mix(1.0, uFx[5].w, far) * (1.0 - 0.2 * seam);
  // The flank turned from the key picks up the truss light.
  c += uFx[0].rgb * uFx[19].w * 0.25 * (1.0 - key) * (1.0 - head);
  return c;
}

// Capsule from afar: the strips gather into an outline of the projected cabin, open toward the rim.
vec3 fxCabFar(vec3 q, vec3 N, vec3 V, vec2 outw, float px, bool endc) {
  vec3 X = normalize(vec3(V.z, 0.0, -V.x) + vec3(1e-4, 0.0, 0.0)), Y = cross(V, X);
  vec2 o = vec2(dot(q, X), dot(q, Y));
  float side = 1.0 - smoothstep(0.45, 0.75, abs(V.z));
  vec2 e = vec2(3.4 * abs(X.z) + 1.8 * abs(X.x), 3.4 * abs(Y.z) * 0.6 + 1.85 * abs(Y.y) * 0.85) - uFx[14].w;
  e.y = max(e.y * mix(uFx[14].x, 1.0, side), min(e.y, px * 1.7));
  float rc = 0.45;
  vec2 rr = abs(o) - e + rc;
  float so = length(max(rr, 0.0)) + min(max(rr.x, rr.y), 0.0) - rc;
  float w = uFx[4].y;
  float led = fxStroke(so, 0.1 * w, px * w);
  // Which way the rim lies on screen.
  vec2 o2 = vec2(dot(outw, X.xy), dot(outw, Y.xy));
  o2 /= max(length(o2), 1e-4);
  vec2 u = o / e;
  // The end facing the rim is hidden; the stroke nearer the rim stops short of it.
  float alongX = u.x * sign(o2.x + 1e-5);
  float horiz = smoothstep(0.3, 0.7, abs(o2.x));
  float cutX = mix(-0.8, -0.45, step(u.y * o2.y, 0.0) * smoothstep(0.4, 0.8, abs(o2.y)));
  float openC = smoothstep(cutX - 0.15, cutX + 0.1, alongX);
  float openD = mix(0.45, 1.0, smoothstep(-0.95, -0.6, dot(u, o2)));
  led *= mix(1.0, mix(openD, openC, horiz), uFx[14].y * (1.0 - side));
  // Seen side-on the turning rings split the strips.
  float az = abs(q.z);
  float ring = endc ? 0.0 : 1.0 - smoothstep(0.2, 0.2 + px, abs(az - 1.35));
  led *= 1.0 - 0.85 * ring * side;
  float inside = fxCov(-so, px);
  float under = clamp(dot(N.xy, -outw) * 0.8 + 0.2, 0.0, 1.0);
  float seed = fxH(floor(outw * 6.0 + 0.5));
  vec3 body = mix(vec3(0.02, 0.022, 0.04), vec3(0.03, 0.06, 0.12), uFxOn.z) + uFx[15].rgb * under * 0.2;
  body += vec3(0.75, 0.8, 1.0) * mix(uFx[14].z, uFx[18].w, side) * inside * (0.6 + 0.8 * seed) * (0.7 + 0.5 * smoothstep(-1.0, 1.0, u.y));
  vec3 white = vec3(0.82, 0.87, 1.0);
  return body + white * led * uFx[4].x * mix(1.0, 1.1, uFxOn.z);
}

// Near cabin: satin shell, glazing with a faint interior, a dark framed window on each end.
vec3 fxCabNear(vec3 q, vec3 N, vec3 V, vec2 outw, float px, bool endc) {
  float az = abs(q.z);
  float seed = fxH(floor(outw * 6.0 + 0.5));
  float under = clamp(dot(N.xy, -outw) * 0.8 + 0.2, 0.0, 1.0);
  vec3 white = vec3(0.8, 0.87, 1.0);
  float form = 0.55 + 0.6 * clamp(0.5 + 0.5 * dot(N, normalize(vec3(0.4, 0.5, -0.75))), 0.0, 1.0);
  float facing = clamp(dot(N, V), 0.0, 1.0);
  vec3 shell = vec3(0.92, 0.95, 1.05) * uFx[4].z * form * (0.75 + 0.4 * facing) + uFx[0].rgb * (0.28 * under + 0.06) * form;
  float lit = 0.7 + 0.6 * seed;
  vec3 tone = mix(vec3(0.85, 0.88, 0.95), vec3(0.5, 0.7, 1.0), 0.5 + 0.5 * fract(seed * 3.3));
  float glass, frame = 0.0, led = 0.0, gain = uFx[4].w;
  if (endc) {
    float rr = length(q.xy);
    glass = fxCov(1.45 - rr, px);
    frame = max(max(fxStroke(abs(q.x) - 0.6, 0.05, px), fxStroke(q.y - 0.95, 0.05, px)), fxStroke(q.y + 1.05, 0.06, px));
    shell = shell * 0.5 + vec3(0.02, 0.025, 0.04);
    gain += uFx[22].w;
  } else {
    float y = q.y - 0.1;
    vec2 bq = vec2(az - 3.05, abs(y) - 1.2);
    float sd = length(max(bq, 0.0)) + min(max(bq.x, bq.y), 0.0);
    glass = fxCov(-sd, px);
    frame = fxStroke(y, 0.07, px) * 0.6;
    // Strips frame the flank window, broken by the turning rings.
    float ring = fxCov(0.22 - abs(az - 1.35), px);
    led = fxStroke(sd, 0.11, px) * step(0.5, abs(q.x)) * (1.0 - ring);
    // Seen end-on the strips still trace the top and bottom of the flank.
    float edgeOn = smoothstep(0.6, 0.9, abs(V.z)) * uFx[10].x;
    if (edgeOn > 0.0) {
      vec3 X = normalize(vec3(V.z, 0.0, -V.x) + vec3(1e-4, 0.0, 0.0)), Y = cross(V, X);
      vec2 o = vec2(dot(q, X), dot(q, Y));
      vec2 e = vec2(3.4 * abs(X.z) + 1.8 * abs(X.x), 3.4 * abs(Y.z) * 0.6 + 1.85 * abs(Y.y) * 0.85) - 0.3;
      vec2 rr = abs(o) - e + 0.45;
      float so = length(max(rr, 0.0)) + min(max(rr.x, rr.y), 0.0) - 0.45;
      led = max(led, fxStroke(so, 0.11, px) * smoothstep(0.3, 0.7, abs(o.y) / e.y) * edgeOn);
    }
  }
  vec3 inside = vec3(0.012, 0.016, 0.03) + uFx[0].rgb * 0.05 * (0.4 + under);
  if (glass > 0.01) {
    vec4 ins = flCabin(vec3(q.xy * 0.9, clamp(q.z, -3.25, 3.25)), -V, seed);
    float thru = clamp(-ins.w, 0.0, 1.0);
    float grad = 0.6 + 0.6 * smoothstep(-1.2, 1.2, q.y);
    inside += tone * gain * lit * (ins.rgb * 2.0 * (1.0 - thru) + max(ins.w, 0.0) * 0.6 + 0.45 * grad * (1.0 - 0.4 * thru));
  }
  inside *= vec3(0.85, 0.9, 1.0) * 0.75;
  shell = shell * (0.8 + 0.5 * form) + uFx[0].rgb * 0.25 * under;
  vec3 body = mix(shell, inside, glass * (1.0 - frame * 0.85));
  return body + white * led * uFx[4].x * uFx[10].y;
}

vec3 fxWheel(vec3 U, vec3 L, vec3 N, vec3 V, float px) {
  int part = int(U.x + 0.5);
  vec3 p = vec3(vLmUv, vFlP.z);
  fxObl = 1.0 - smoothstep(0.45, 0.7, abs(V.z));
  fxHead = mix(1.0, uFx[11].x, smoothstep(0.35, 0.7, px));
  if (part <= 4 || part == 9 || part == 10) return fxRim(part, p, normalize(vFlN), N, px, smoothstep(0.35, 0.7, px));
  if (part == 5) return fxColumn(L, N, V, px);
  if (part == 6) return vec3(0.9, 0.94, 1.08) * uFx[4].z * 1.4 + uFx[0].rgb * 0.08;
  vec2 outw = normalize(L.xy - p.xy - vec2(0.0, ${f(HUB_Y)}));
  vec3 q = p / U.y; float qp = px / U.y;
  return U.z < 0.5 ? fxCabNear(q, N, V, outw, qp, part == 11) : fxCabFar(q, N, V, outw, qp, part == 11);
}
`;

const WHEEL = /* glsl */`
  vec3 fxC = fxWheel(lmU0.xyz, fxL(vLmWorld - ${ORIGIN}), fxL(lmWorldN), fxL(normalize(cameraPosition - vLmWorld)), clamp(length(vViewPosition) * 0.0017, 0.002, 4.0));`;

/** Before FG_CODE: at full night this layer replaces the wheel's shading outright. */
export const FX_PRE = /* glsl */`
int fxRole = role;
if (role == 20 && uFxOn.x > 0.0 && uLmNight >= 0.7) {${WHEEL}
  fpC = fxC; fpK = 1.0; fpSpec = 0.0; fxOn = 1.0; role = 0; fxRole = -1;
}
`;
/** After FG_CODE, which clears `role`. */
export const FX_CODE = /* glsl */`
if (fxRole == 20 && uFxOn.x > 0.0 && uLmNight > 0.0) {${WHEEL}
  fpC = fxC; fxOn = fgOn; fgOn = 0.0;
}
// Ladder rungs and other plain fittings on the columns.
if (fxRole == 0 && uFxOn.x > 0.0 && uLmNight > 0.0 && vLmWorld.y > 26.0) {
  vec3 L = fxL(vLmWorld - ${ORIGIN});
  vec3 N = fxL(lmWorldN), V = fxL(normalize(cameraPosition - vLmWorld));
  fpC = fxColumn(L, N, V, 0.3) * 0.8; fpK = smoothstep(0.0, 0.7, uLmNight); fpSpec = 0.0; fxOn = fpK;
}
`;

/** After FG_POST. */
export const FX_POST = /* glsl */`
  if (uFxOn.x > 0.0 && uLmNight > 0.0) {
    if (role == 2 || (role == 13 && L.y > 80.0 && abs(L.x) < 6.0)) {
      float fpx = clamp(length(vViewPosition) * 0.0017, 0.002, 4.0);
      // Shade the shaft from its true axis so collars and facets stay smooth.
      vec3 Nc = N;
      vec2 ax = L.xz - vec2(0.0, sign(L.z) * ${f(COLUMN_Z)});
      if (role == 2 && length(ax) > 0.5) Nc = normalize(vec3(ax.x, 0.0, ax.y));
      fpC = fxColumn(L, Nc, V, fpx);
      if (role == 2) fpC += uFx[0].rgb * 0.12 * exp(-abs(L.y - 24.0) / 10.0) * clamp(-Nc.z * sign(L.z), 0.0, 1.0);
      fxOn = fgOn; fgOn = 0.0;
    } else if (fpK > 0.0 && fxT() > 0.0) {
      float k = fxT();
      if (role == 7) {
        vec2 g = (uv - t1.zw) / t1.xy;
        float dd = length((g - floor(g + 0.5)) * t1.xy);
        float pt = (1.0 - smoothstep(0.1, 0.25 + px, dd)) + 0.25 * exp(-dd / 0.8);
        fpC = mix(fpC, fpC * (1.0 + uFx[10].z) + uFx[8].rgb * (0.06 * uFx[10].z + pt * uFx[3].z), k);
        // Bounce gathers toward the wall; each downlight keeps a tight halo.
        fpC *= (0.7 + 0.5 * smoothstep(0.0, 4.0, uv.y)) * (0.85 + 0.6 * exp(-dd / 1.2));
      }
      else if (role == 10) fpC = mix(fpC, fpC * (1.0 + uFx[3].y), k);
      else if (role == 8) {
        // Cool blue-grey fascia with panel joints and a lit lower lip.
        vec3 T = fpTier(L.y - 0.06);
        float deg; vec4 R = fpRing(L.xz, T.x, deg);
        float e = clamp((L.y - T.z) / 1.3, 0.0, 1.0);
        float pu = max(length(vec2(length(dLx.xz), length(dLy.xz))), 0.002);
        vec3 tex = fpClad(vec2(R.z, L.y), vec2(pu, 0.0), vec2(0.0, pu));
        float jt = fpGrid(R.z, 2.4, 0.03, pu);
        vec3 sl = vec3(0.55, 0.68, 1.0) * (0.06 + 0.03 * e) * (0.6 + 0.6 * tex) * (1.0 - 0.5 * jt);
        sl += uFx[8].rgb * 0.05 * (1.0 - smoothstep(0.1, 0.5, e));
        fpC = mix(fpC, sl, k);
      }
      else if (role == 13 && L.y < 20.0) {
        vec3 T = fpTier(L.y);
        float deg; vec4 R = fpRing(L.xz, T.x, deg);
        vec2 cc = L.xz - vec2(8.0, 6.0), rad = normalize(cc), tg = vec2(rad.y, -rad.x);
        float out_ = length(cc) - R.y, kind = fxKind(R.w, deg, T.x);
        fpC = mix(fpC, fpC * 1.25 + uFx[8].rgb * vLmColor.rgb * 0.06, k);
        if (L.y > T.z - 0.3 ? out_ > R.x - R.y - 0.4 : (T.x > 0.5 && L.y - T.y < 1.4 && out_ > R.x - R.y)) {
          // Mouldings and the raking screen over the fascia share its cool tone.
          float up = clamp(N.y, -1.0, 1.0);
          vec3 sl = vec3(0.55, 0.68, 1.0) * (0.06 + 0.06 * max(up, 0.0)) + uFx[8].rgb * 0.12 * max(-up, 0.0);
          fpC = mix(fpC, sl, k);
        }
        if (out_ >= 1.0 && out_ < R.x - R.y && L.y < T.z - 0.3) {
          // Colonnade piers: lit from the frontage and the soffit, shaded on the street side.
          float side = clamp(0.5 - 0.6 * dot(N.xz, rad) + 0.35 * dot(N.xz, tg), 0.0, 1.0);
          float dep = max(T.z - L.y, 0.0);
          vec3 back = kind > 0.5 && kind < 1.5 ? vec3(1.0, 0.75, 0.5) * 0.35 : uFx[8].rgb * 0.16;
          vec3 pc = vLmColor.rgb * (uFx[8].rgb * (0.1 + 1.1 * exp(-dep / 2.4)) * (0.2 + 1.3 * side * side) + back * side * side * 1.2 + vec3(0.6, 0.7, 1.0) * 0.035);
          fpC = mix(fpC, pc, k);
        }
        // Fittings on the frontage sit under the same print and light.
        if (out_ > -0.5 && out_ < 0.5 && L.y < T.z - 0.3 && L.y > T.y + 0.45 && ((kind > 1.5 && kind < 2.5) || (kind < 0.5 && T.x > 1.5))) {
          vec3 ray = vec3(-dot(V.xz, tg), -V.y, dot(V.xz, rad));
          fpC = mix(fpC, fpFront(kind, R.z, T, L.y - T.y, ray, vec2(dot(dLx.xz, tg), dLx.y), vec2(dot(dLy.xz, tg), dLy.y)) * 0.9, k);
        }
      }
    }
  }
`;

// The shared shore wash follows and pulls pale light toward gold. Feed it a colour that lands on ours.
const SHORE = bayLit('singapore-flyer-look', 'opaque') ? /* glsl */`
  float sk = uBay[0].w * uBay[6].x;
  if (sk > 0.0 && uFx[9].z > 0.0) {
    vec3 want = sqrt(max(fxc, 0.0)), x = want;
    for (int i = 0; i < 2; i++) {
      vec3 got = mix(x, sqrt(bbWarm(min(x * x, 0.95) * uBay[3].x, uBay[3].y, uBay[3].w)), sk);
      x = max(x + (want - got), 0.0);
    }
    fxc = mix(fxc, x * x, uFx[9].z);
  }` : '';

export const FX_LIT = /* glsl */`
if (fxOn > 0.0) {
  vec3 fxc = fpC;${SHORE}
  totalEmissiveRadiance = mix(totalEmissiveRadiance, fxScene(fxc), fxOn);
}
`;
