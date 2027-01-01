import { ClampToEdgeWrapping, Data3DTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';

export type Tonemapper = 'filmic' | 'agx' | 'aces' | 'none';

export interface GradeParams {
  tonemapper: Tonemapper;
  /** 1 = default contrast. */
  contrast: number;
  /** 1 = default saturation. */
  saturation: number;
  /** -1 cool .. +1 warm, in small steps. */
  temperature: number;
  /** Skip the default grading. */
  neutral?: boolean;
}

export const LUT_SIZE = 36;
/** Log2 shaper range, in exposed scene-linear units. */
export const LUT_MIN_EV = -12;
export const LUT_MAX_EV = 7;

type V3 = [number, number, number];
type M3 = readonly number[]; // row-major

const mul = (m: M3, v: V3): V3 => [
  m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2],
  m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2],
  m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2],
];
function inv(m: M3): number[] {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = 1 / (a * A + b * B + c * C);
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((x) => x * det);
}
const lum = (v: V3) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const map3 = (v: V3, f: (x: number) => number): V3 => [f(v[0]), f(v[1]), f(v[2])];
const srgb = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

const TO_2020 = [0.6274, 0.3293, 0.0433, 0.0691, 0.9195, 0.0114, 0.0164, 0.088, 0.8956];
const TO_709 = inv(TO_2020);
// AgX inset/outset (Filament / Blender), row-major.
const AGX_IN = [0.856627153315983, 0.0951212405381588, 0.0482516061458583, 0.137318972929847, 0.761241990602591, 0.101439036467562, 0.11189821299995, 0.0767994186031903, 0.811302368396859];
const AGX_OUT = inv(AGX_IN);
const ACES_IN = [0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777];
const ACES_OUT = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];

/** Blend a matrix toward identity, keeping rows normalised. */
const insetOf = (amount: number) => AGX_IN.map((x, i) => (i % 4 === 0 ? 1 : 0) * (1 - amount) + x * amount);

const MID = 0.18;
const DISPLAY_MID = 0.2;

/**
 * Filmic response. Mid grey 0.18 maps to sRGB ~124, a sunlit white wall (~1.3) to ~227,
 * with gradation kept several stops beyond.
 */
export function filmicCurve(contrast = 1): (x: number) => number {
  // Rational curve (after Lottes 2016), pinned at mid grey and at a far white point.
  const c = 1.45 * contrast, d = 0.975, white = 14;
  const m1 = MID ** c, m2 = MID ** (c * d), w1 = white ** c, w2 = white ** (c * d);
  const a = (w1 - m1 / DISPLAY_MID) / (w2 - m2);
  const b = m1 / DISPLAY_MID - m2 * a;
  return (x) => (x <= 0 ? 0 : x >= white ? 1 : Math.min(1, x ** c / (x ** (c * d) * a + b)));
}

function agx(v: V3, contrast: number): V3 {
  let c = mul(AGX_IN, mul(TO_2020, v));
  c = map3(c, (x) => {
    const t = sat((Math.log2(Math.max(x, 1e-10)) + 12.47393) / 16.5);
    const t2 = t * t, t4 = t2 * t2;
    const y = 15.5 * t4 * t2 - 40.14 * t4 * t + 31.96 * t4 - 6.868 * t2 * t + 0.4298 * t2 + 0.1191 * t - 0.00232;
    return Math.pow(Math.max(y, 0), 1.2 * contrast);
  });
  const l = lum(c);
  c = map3(c, (x) => l + 1.3 * (x - l));
  c = map3(mul(AGX_OUT, c), (x) => Math.pow(Math.max(x, 0), 2.2));
  return mul(TO_709, c);
}

function aces(v: V3, contrast: number): V3 {
  const c = mul(ACES_IN, map3(v, (x) => (x < 1e-9 ? 0 : MID * Math.pow(x / MID, contrast)) / 0.6));
  return mul(ACES_OUT, map3(c, (x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081)));
}

/** Soft gamut fit: desaturate below black, compress over-range channels partly toward the peak. */
function fitGamut(v: V3): V3 {
  const l = Math.max(lum(v), 0);
  if (l <= 0) return [0, 0, 0];
  let c = v;
  const lo = Math.min(...c);
  if (lo < 0) c = map3(c, (x) => pos(l + ((x - l) * l) / (l - lo)));
  const hi = Math.max(...c);
  if (hi > 1) {
    // Half rescale (holds hue), half desaturate (holds brightness).
    const k = 1 / (1 + (hi - 1) * 0.55);
    c = map3(c, (x) => x * k);
    const m = lum(c), h2 = Math.max(...c);
    if (m >= 1) return [1, 1, 1];
    if (h2 > 1) c = map3(c, (x) => m + ((x - m) * (1 - m)) / (h2 - m));
  }
  return map3(c, sat);
}
const pos = (x: number) => Math.max(x, 0);

export function makeToneFunction(g: GradeParams): (v: V3) => V3 {
  const curve = filmicCurve(g.contrast);
  const inset = insetOf(0.3);
  const out = inv(inset);
  const wb: V3 = [1 + 0.08 * g.temperature, 1, 1 - 0.08 * g.temperature];
  const wl = lum(wb);

  return (input) => {
    if (g.tonemapper === 'none') return map3(input, sat);
    let v: V3 = [(input[0] * wb[0]) / wl, (input[1] * wb[1]) / wl, (input[2] * wb[2]) / wl];
    let o: V3;
    switch (g.tonemapper) {
      case 'filmic': {
        const w = mul(inset, mul(TO_2020, v));
        // Per-channel response opens the path to white. A hue-preserving response driven by a
        // mix of luminance and peak keeps saturated light coloured further up the shoulder.
        const per = map3(w, curve);
        const peak = Math.max(...w), lo = Math.min(...w);
        const purity = peak > 1e-6 ? 1 - lo / peak : 0;
        const n = 0.2627 * w[0] + 0.678 * w[1] + 0.0593 * w[2];
        const norm = n + (peak - n) * 0.6;
        const gain = norm > 1e-9 ? curve(norm) / norm : 0;
        const keep = 0.55 * smooth(0.4, 0.85, purity) * (1 - smooth(2, 7.5, Math.log2(Math.max(peak, 1e-6))));
        o = mul(TO_709, mul(out, [per[0], per[1], per[2]].map((x, i) => x + (w[i]! * gain - x) * keep) as V3));
        break;
      }
      case 'agx': o = agx(v, g.contrast); break;
      case 'aces': o = aces(v, g.contrast); break;
      default: { const never: never = g.tonemapper; throw new Error(`unknown tonemapper ${String(never)}`); }
    }
    const l = lum(o);
    const base = g.tonemapper === 'filmic' && !g.neutral ? 1.06 : 1;
    const s = base * g.saturation;
    return fitGamut(map3(o, (x) => l + (x - l) * s));
  };
}

/** 3D LUT from log-shaped exposed linear RGB to sRGB-encoded display RGB. */
export class ToneLut {
  readonly texture: Data3DTexture;
  private data = new Uint16Array(LUT_SIZE ** 3 * 4);
  private key = '';

  constructor() {
    this.texture = new Data3DTexture(this.data, LUT_SIZE, LUT_SIZE, LUT_SIZE);
    this.texture.format = RGBAFormat;
    this.texture.type = HalfFloatType;
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.wrapS = this.texture.wrapT = this.texture.wrapR = ClampToEdgeWrapping;
    this.texture.generateMipmaps = false;
    this.texture.unpackAlignment = 1;
    this.texture.name = 'post.toneLut';
  }

  update(g: GradeParams): void {
    const key = `${g.tonemapper}|${g.contrast}|${g.saturation}|${g.temperature}|${g.neutral}`;
    if (key === this.key) return;
    this.key = key;
    const f = makeToneFunction(g);
    const axis = Array.from({ length: LUT_SIZE }, (_, i) => (i === 0 ? 0 : Math.pow(2, LUT_MIN_EV + ((LUT_MAX_EV - LUT_MIN_EV) * i) / (LUT_SIZE - 1))));
    let o = 0;
    const one = DataUtils.toHalfFloat(1);
    const toH = DataUtils.toHalfFloat;
    for (let b = 0; b < LUT_SIZE; b++) for (let gg = 0; gg < LUT_SIZE; gg++) for (let r = 0; r < LUT_SIZE; r++) {
      const c = f([axis[r]!, axis[gg]!, axis[b]!]);
      this.data[o++] = toH(srgb(c[0]));
      this.data[o++] = toH(srgb(c[1]));
      this.data[o++] = toH(srgb(c[2]));
      this.data[o++] = one;
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void { this.texture.dispose(); }
}
