/** Tone curve shared by the renderer, the offline sky baker and CPU colour matching. */
export type V3 = [number, number, number];

const C = 1.4, D = 1, WHITE = 7, MID = 0.18, OUT_MID = 0.2;
const m1 = MID ** C, m2 = MID ** (C * D), w1 = WHITE ** C, w2 = WHITE ** (C * D);
const A = (w1 - m1 / OUT_MID) / (w2 - m2), B = m1 / OUT_MID - m2 * A;
const INSET = 0.1, SAT = 1.1;

export const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function curve(x: number): number {
  if (x <= 0) return 0;
  const v = Math.min(x, WHITE);
  return Math.min(1, v ** C / (v ** (C * D) * A + B));
}

/** Scene-linear to display-linear. Mirrors `TONE_GLSL`. */
export function toneMap(c: ArrayLike<number>, exposure = 1): V3 {
  let r = Math.max(0, c[0] * exposure), g = Math.max(0, c[1] * exposure), b = Math.max(0, c[2] * exposure);
  let l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  r += (l - r) * INSET; g += (l - g) * INSET; b += (l - b) * INSET;
  const peak = Math.max(r, g, b), lo = Math.min(r, g, b);
  const purity = peak > 1e-5 ? 1 - lo / peak : 0;
  const norm = l + (peak - l) * 0.6;
  const gain = norm > 1e-5 ? curve(norm) / norm : 0;
  const sm = (a: number, z: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (z - a))); return t * t * (3 - 2 * t); };
  const keep = 0.5 * sm(0.4, 0.85, purity) * (1 - sm(2.5, 7, peak));
  r = curve(r); g = curve(g); b = curve(b);
  const R = Math.max(0, c[0] * exposure), G = Math.max(0, c[1] * exposure), Bc = Math.max(0, c[2] * exposure);
  r += ((R + (l - R) * INSET) * gain - r) * keep;
  g += ((G + (l - G) * INSET) * gain - g) * keep;
  b += ((Bc + (l - Bc) * INSET) * gain - b) * keep;
  l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const s = SAT / (1 - INSET) * 0.97;
  r = Math.max(0, l + (r - l) * s); g = Math.max(0, l + (g - l) * s); b = Math.max(0, l + (b - l) * s);
  const hi = Math.max(r, g, b);
  if (hi > 1) {
    if (l >= 1) return [1, 1, 1];
    const k = (1 - l) / (hi - l);
    r = l + (r - l) * k; g = l + (g - l) * k; b = l + (b - l) * k;
  }
  return [r, g, b];
}

const f = (x: number) => x.toFixed(6);
const W = 'vec3(0.2126, 0.7152, 0.0722)';

/** `phoneTone(exposed)`: exposed scene light to display-linear. */
export const CURVE_GLSL = /* glsl */ `
vec3 phoneCurve(vec3 x) {
  vec3 p = pow(clamp(x, vec3(1e-5), vec3(${f(WHITE)})), vec3(${f(C)}));
  return min(p / (p * ${f(A)} + ${f(B)}), vec3(1.0));
}
vec3 phoneTone(vec3 color) {
  vec3 c = max(color, vec3(0.0));
  float l = dot(c, ${W});
  c = mix(c, vec3(l), ${f(INSET)});
  float peak = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
  float purity = peak > 1e-5 ? 1.0 - lo / peak : 0.0;
  float norm = mix(l, peak, 0.6);
  vec3 t = phoneCurve(c);
  float gain = norm > 1e-5 ? phoneCurve(vec3(norm)).x / norm : 0.0;
  float keep = 0.5 * smoothstep(0.4, 0.85, purity) * (1.0 - smoothstep(2.5, 7.0, peak));
  t = mix(t, c * gain, keep);
  l = dot(t, ${W});
  t = max(mix(vec3(l), t, ${f((SAT / (1 - INSET)) * 0.97)}), vec3(0.0));
  float hi = max(t.r, max(t.g, t.b));
  if (hi > 1.0) t = l >= 1.0 ? vec3(1.0) : mix(vec3(l), t, (1.0 - l) / (hi - l));
  return t;
}`;

/** Replaces three's `CustomToneMapping`. */
export const TONE_GLSL = CURVE_GLSL + `
vec3 CustomToneMapping(vec3 color) {
  vec3 c = phoneTone(color * toneMappingExposure * vec3(1.02, 1.0, 0.98));
  // A gentle S curve in display space.
  vec3 g = sqrt(c);
  g = mix(g, g * g * (3.0 - 2.0 * g), 0.14);
  return g * g;
}
`;

export const toSrgb = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
export const fromSrgb = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);

/** Scene-linear value that the curve turns into display-linear `y`. */
export function uncurve(y: number): number {
  if (y <= 0) return 0;
  let lo = 0, hi = WHITE;
  const t = Math.min(y, 0.97);
  for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if (curve(m) < t) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** Scene-linear colour that shows on screen close to the sRGB hex `hex` at exposure 1. */
export function shown(hex: number): V3 {
  return [uncurve(fromSrgb(((hex >> 16) & 255) / 255)), uncurve(fromSrgb(((hex >> 8) & 255) / 255)), uncurve(fromSrgb((hex & 255) / 255))];
}

/** GLSL inverse of the curve, for reusing captured display-linear colour in scene light. */
export const UNTONE_GLSL = /* glsl */ `
vec3 phoneUntone(vec3 y) {
  y = clamp(y, vec3(1e-4), vec3(0.97));
  return pow(y * ${f(B)} / max(1.0 - y * ${f(A)}, 0.02), vec3(${f(1 / C)}));
}`;
