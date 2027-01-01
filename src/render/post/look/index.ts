import { hazeNeutral } from '../../lighting/step/haze';
import { Vector4 } from 'three';
import type { EnvState } from '../../lighting/shared';
import { photoSky } from '../../lighting/sun/dayfill';
import { fieldBlue, gradeField } from '../../lighting/step/night-field/api';
import { gradeDusk } from '../../lighting/step/dusk-live/api';

/**
 * Time-of-day exposure and grade for the existing post pipeline. All controls are uniforms, so
 * the look follows a moving clock without rebuilding the tone LUT.
 */
export interface Look {
  /** Metered level (log2, exposed) that adaptation aims for, its strength and range in EV. */
  aim: number; strength: number; lo: number; hi: number;
  /** EV taken off frames that need little brightening, which keeps sunlit ground in check. */
  trim: number;
  /** Extra metering weight on the lower half of the frame, where the road is. */
  ground: number;
  /** Pivot (log2, exposed) of the tone shaping. */
  pivot: number;
  /** Extra slope below and above the pivot; positive steepens. */
  toe: number; shoulder: number;
  /** EV taken off the brightest tones. */
  hold: number;
  /** EV added to the deepest shadows. */
  floor: number;
  /** EV added around the low midtones, where lit ground sits at night. */
  lift: number;
  /** How strongly shadows and highlights are fitted to the frame, and the levels they are fitted to. */
  fit: number; low: number; high: number;
  saturation: number;
  /** Saturation multiplier for strongly coloured light. */
  tame: number;
  /** White balance gains for red and blue. */
  warm: number; cool: number;
  /** Share of the white balance kept in the shadows. */
  shade: number;
}

export const LOOKS: Record<'day' | 'late' | 'photoLate' | 'night', Look> = {
  day: { aim: -2.45, strength: 0.9, lo: -0.5, hi: 2.4, trim: 0.15, ground: 0, pivot: -2.6, toe: 0.25, shoulder: 0.4, hold: 0.2, floor: 0, lift: 0, fit: 0, low: -6.3, high: -2.5, saturation: 0.92, tame: 1, warm: 1.0, cool: 1.0, shade: 1 },
  late: { aim: -2.7, strength: 0.85, lo: -0.6, hi: 2.2, trim: 0, ground: 0, pivot: -2.7, toe: 0.22, shoulder: 0.22, hold: 0, floor: 0, lift: 0, fit: 0, low: -6.3, high: -2.5, saturation: 1.06, tame: 1, warm: 1.1, cool: 0.86, shade: 0.5 },
  // The photographic sky already carries warm low sun, so the grade only steadies it.
  photoLate: { aim: -2.5, strength: 0.85, lo: -0.6, hi: 2.2, trim: 0, ground: 0, pivot: -2.7, toe: 0.3, shoulder: 0.3, hold: 0, floor: 0, lift: 0, fit: 0, low: -6.3, high: -2.5, saturation: 1.05, tame: 1, warm: 1.08, cool: 0.88, shade: 0.45 },
  night: { aim: -4.2, strength: 0.65, lo: -0.9, hi: 0.9, trim: 0, ground: 1, pivot: -3.8, toe: 0.15, shoulder: 0.15, hold: 0.5, floor: 0.45, lift: 0.1, fit: 1, low: -6.3, high: -2.5, saturation: 0.97, tame: 0.8, warm: 0.96, cool: 1.05, shade: 1 },
};

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const KEYS = Object.keys(LOOKS.day) as (keyof Look)[];

/** Blend the three looks by sun elevation. */
export function lookAt(sunY: number, out: Look = { ...LOOKS.day }, photo = 0): Look {
  const late = sm(0.7, 0.25, sunY), night = sm(0.0, -0.14, sunY);
  for (const k of KEYS) out[k] = mix(mix(LOOKS.day[k], mix(LOOKS.late[k], LOOKS.photoLate[k], photo), late), LOOKS.night[k], night);
  gradeField(out, night);
  return out;
}

function patch(src: string, pairs: [string, string][]): string {
  for (const [a, b] of pairs) {
    if (!src.includes(a)) throw new Error(`look: metering shader changed near "${a}"`);
    src = src.replace(a, b);
  }
  return src;
}

/** Extends the stock meter with the darkest and brightest sample of each cell. */
export const lookMeter = (src: string) => patch(src, [
  ['float acc = 0.0;', 'float acc = 0.0; vec2 ext = vec2( 99.0, -99.0 );'],
  ['acc += clamp( log2( max( l, 1e-5 ) ), uMeter.y, uMeter.z );', 'float e = log2( max( l, 1e-5 ) ), x2 = clamp( e, uMeter.y - 4.0, uMeter.z + 4.0 ); ext = vec2( min( ext.x, x2 ), max( ext.y, x2 ) ); acc += clamp( e, uMeter.y, uMeter.z );'],
  ['gl_FragColor = vec4( acc / 16.0 * w, w, 0.0, 1.0 );', 'gl_FragColor = vec4( acc / 16.0 * w, w, ext );'],
]);

export const lookReduce = (src: string) => patch(src, [
  ['vec2 s = vec2( 0.0 );', 'vec4 s = vec4( 0.0 );'],
  ['s += texelFetch( tSrc, b + ivec2( x, y ), 0 ).rg;', 's += texelFetch( tSrc, b + ivec2( x, y ), 0 );'],
  ['gl_FragColor = vec4( s / 16.0, 0.0, 1.0 );', 'gl_FragColor = s / 16.0;'],
]);

/** Extends the stock adaptation pass: weights the road and fits the tonal range to the frame. */
export function lookAdapt(src: string): string {
  const sum = 'for ( int y = 0; y < 4; y++ ) for ( int x = 0; x < 8; x++ ) s += texelFetch( tSrc, ivec2( x, y ), 0 ).rg;';
  const tgt = 'float target = clamp( ( uA.x - m ) * uA.y, uA.z, uA.w );';
  const out = 'gl_FragColor = vec4( uC.x * exp2( ev + uC.y ), ev, m, 1.0 );';
  return 'uniform float uTrim;\nuniform vec4 uFit; // x road weight, y fit strength, z shadow target, w highlight target\n' + patch(src, [[sum, `
  vec2 q = vec2( 0.0 ), ext = vec2( 0.0 );
  for ( int y = 0; y < 4; y++ ) for ( int x = 0; x < 8; x++ ) {
    vec4 v = texelFetch( tSrc, ivec2( x, y ), 0 ); vec2 c = v.rg; ext += v.ba;
    float l = c.x / max( c.y, 1e-5 );
    q += vec2( l, l * l );
    s += c * ( y < 2 ? 1.0 + uFit.x : 1.0 );
  }
  q /= 32.0; ext /= 32.0;
  float spread = sqrt( max( q.y - q.x * q.x, 0.0 ) );`], [tgt, `
  // Evenly lit frames, such as a floodlit track, are exposed a little brighter.
  float even = ( 1.0 - smoothstep( 0.8, 1.1, spread ) ) * uFit.y;
  float want = ( uA.x + 0.5 * even - m ) * uA.y;
  float target = clamp( want - uTrim * ( 1.0 - smoothstep( 0.5, 1.6, want ) ), uA.z, uA.w );`], [out, `
  vec2 ends = ext + ev;
  float wide = smoothstep( 1.4, 2.0, spread );
  vec2 gain = vec2( clamp( ( uFit.z - ends.x ) * 0.4, 0.0, 0.4 ) + 1.2 * wide, clamp( ( uFit.w - ends.y ) * 0.9, -0.7, 0.6 ) * ( 1.0 - wide ) ) * uFit.y;
  vec2 was = texelFetch( tPrev, ivec2( 0 ), 0 ).ba;
  if ( uB.w < 0.5 && !bad( was.x ) && !bad( was.y ) ) gain = uC.z > 0.5 ? was : mix( was, gain, 1.0 - exp( -uB.x * 1.5 ) );
  gl_FragColor = vec4( uC.x * exp2( ev + uC.y ), ev, gain );`]]);
}

export const LOOK_GLSL = /* glsl */ `
uniform vec4 uLookA; // x pivot, y toe, z shoulder, w highlight hold
uniform vec4 uLookB; // rgb white balance, w saturation
uniform float uLookBlue;
uniform vec4 uLookC; // x shadow lift, y taming of strong colour, z white balance kept in shadow, w low-midtone lift
// ex.zw: fitted shadow and highlight gains in EV
vec3 applyLook( vec3 c, vec4 ex ) {
  float l = dot( c, W709 );
  float m = max( mix( l, max( c.r, max( c.g, c.b ) ), 0.2 ), 1e-5 );
  float t = log2( m ) - uLookA.x;
  c *= mix( vec3( 1.0 ), uLookB.rgb, mix( uLookC.z, 1.0, smoothstep( -1.5, 1.5, t ) ) );
  float k = t < 0.0 ? uLookA.y : uLookA.z;
  float dev = k * t / ( 1.0 + abs( t ) / 3.0 );
  float h = max( t - 2.5, 0.0 );
  dev -= uLookA.w * h / ( 1.0 + h / 3.0 );
  dev += ( uLookC.x + ex.z ) * smoothstep( -1.0, -3.8, t );
  dev += ex.w * smoothstep( 0.0, 3.5, t );
  dev += uLookC.w * ( 1.0 - smoothstep( -0.5, 2.0, t ) );
  c *= exp2( dev );
  float g = dot( c, W709 );
  float top = max( c.r, max( c.g, c.b ) ), purity = ( top - min( c.r, min( c.g, c.b ) ) ) / max( top, 1e-5 );
  float sat = uLookB.w * mix( 1.0, uLookC.y, smoothstep( 0.3, 0.8, purity ) );
  // Deepen the blue of a dusk sky.
  if ( uLookBlue > 0.0 ) { float bl = smoothstep( 0.15, 0.6, ( c.b - c.r ) / max( c.b, 1e-5 ) ) * uLookBlue; sat += 0.6 * bl; c *= 1.0 - 0.25 * bl; g *= 1.0 - 0.25 * bl; }
  return max( mix( vec3( g ), c, sat ), 0.0 );
}
`;

export function createLook() {
  const uniforms = { uLookBlue: { value: 0 }, uLookA: { value: new Vector4() }, uLookB: { value: new Vector4(1, 1, 1, 1) }, uLookC: { value: new Vector4(0, 1, 1, 0) } };
  const meter = { uFit: { value: new Vector4() }, uTrim: { value: 0 } };
  const look = { ...LOOKS.day };
  return {
    uniforms, meter,
    /** `a` is the adaptation uniform (key, strength, lo, hi), already holding the stock values. */
    update(env: EnvState, a: Vector4, grade: boolean, auto: boolean, range: readonly [number, number]): void {
      const y = env.sunDir?.y ?? 0.8;
      const L = lookAt(Number.isFinite(y) ? y : 0.8, look, photoSky.weight);
      const out = 1 - Math.min(1, Math.max(0, env.indoor || 0));
      const murk = Math.min(1, Math.max(env.overcast || 0, env.rain || 0));
      const w = grade ? out : 0;
      const clear = w * (1 - 0.6 * murk);
      if (w > 0) hazeNeutral(L, env);
      gradeDusk(L);
      const adapt = auto && w > 0;
      meter.uFit.value.set(adapt ? L.ground * w : 0, adapt ? L.fit * w : 0, L.low, L.high);
      uniforms.uLookBlue.value = fieldBlue() * w;
      meter.uTrim.value = adapt ? L.trim * clear : 0;
      if (adapt) {
        // A caller that narrows the range keeps its limits.
        const lo = range[0] === -1 ? L.lo : a.z, hi = range[1] === 1 ? L.hi : a.w;
        a.set(mix(a.x, L.aim, w), mix(a.y, L.strength, w), mix(a.z, lo, w), mix(a.w, hi, w));
      }
      uniforms.uLookA.value.set(L.pivot, L.toe * clear, L.shoulder * clear, L.hold * w);
      uniforms.uLookC.value.set(L.floor * w, mix(1, L.tame, w), L.shade, L.lift * w);
      const r = mix(1, L.warm, clear), b = mix(1, L.cool, clear), n = 1 / (0.2126 * r + 0.7152 + 0.0722 * b);
      uniforms.uLookB.value.set(r * n, n, b * n, mix(1, L.saturation, clear));
    },
  };
}

