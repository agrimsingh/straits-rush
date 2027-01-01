import type { WeatherPreset } from '../lighting/shared';

/** Everything `setWeather` accepts. Aliases cover the engine's weather names. */
export type WeatherInput = WeatherPreset | 'haze' | 'cloudy';

export interface WeatherTarget {
  rain: number;
  cloudCover: number;
  overcast: number;
  haze: number;
  wind: number;
  /** Lightning strikes per minute. */
  lightning: number;
}

export interface WeatherTuning {
  /** Seconds for a dry surface to soak through in full rain. */
  soak: number;
  /** Seconds for puddles to fill in full rain. */
  fill: number;
  /** Seconds for a soaked surface to dry in sun. Dimmer light stretches this. */
  dry: number;
  /** Seconds for full puddles to evaporate in sun. */
  evaporate: number;
  /** Default transition length in seconds. */
  transition: number;
}

export const DEFAULT_TUNING: WeatherTuning = { soak: 14, fill: 40, dry: 70, evaporate: 200, transition: 20 };

export const WEATHER_TARGETS: Record<WeatherPreset | 'haze', WeatherTarget> = {
  clear: { rain: 0, cloudCover: 0.1, overcast: 0, haze: 0.9, wind: 2.2, lightning: 0 },
  'partly-cloudy': { rain: 0, cloudCover: 0.4, overcast: 0.05, haze: 1, wind: Math.hypot(2.5, -1.5), lightning: 0 },
  overcast: { rain: 0, cloudCover: 0.95, overcast: 0.75, haze: 1.5, wind: 3.4, lightning: 0 },
  rain: { rain: 0.7, cloudCover: 1, overcast: 0.88, haze: 1.9, wind: 4.5, lightning: 0 },
  storm: { rain: 1, cloudCover: 1, overcast: 1, haze: 2.4, wind: 8, lightning: 7 },
  haze: { rain: 0, cloudCover: 0.5, overcast: 0.25, haze: 3.5, wind: 1.8, lightning: 0 },
};

export type TargetName = keyof typeof WEATHER_TARGETS;

export function resolvePreset(p: string): TargetName | null {
  if (p === 'cloudy') return 'partly-cloudy';
  return Object.prototype.hasOwnProperty.call(WEATHER_TARGETS, p) ? (p as TargetName) : null;
}

/** The kernel has no 'haze' preset; it is carried as partly cloudy with raised haze. */
export function kernelPreset(p: TargetName): WeatherPreset {
  return p === 'haze' ? 'partly-cloudy' : p;
}

const WIND_ANGLE = Math.atan2(-1.5, 2.5);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (a: number, b: number, t: number) => {
  const k = clamp01((t - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const wetCapOf = (rain: number) => (rain > 0.02 ? clamp01(0.35 + rain * 1.4) : 0);
const puddleCapOf = (rain: number) => (rain > 0.02 ? clamp01((rain - 0.1) * 1.3) : 0);

export interface WeatherState {
  rain: number; wetness: number; puddles: number; cloudCover: number; overcast: number; haze: number; windSpeed: number; strikes: number;
}

/** Pure weather simulation, independent of rendering. */
export class WeatherModel {
  readonly tuning: WeatherTuning = { ...DEFAULT_TUNING };
  name: TargetName = 'partly-cloudy';
  readonly s: WeatherState = { rain: 0, wetness: 0, puddles: 0, cloudCover: 0, overcast: 0, haze: 1, windSpeed: 0, strikes: 0 };
  private from: WeatherState = { ...this.s };
  private t = 1;
  private dur = 0;
  /** Extra drying speed, e.g. to fit drying into a short sequence. */
  dryScale = 1;

  constructor() { this.snap('partly-cloudy'); }

  get target(): WeatherTarget { return WEATHER_TARGETS[this.name]; }
  get transitioning(): boolean { return this.t < 1; }

  snap(name: TargetName): void {
    this.name = name;
    const g = this.target;
    Object.assign(this.s, { rain: g.rain, wetness: wetCapOf(g.rain), puddles: puddleCapOf(g.rain), cloudCover: g.cloudCover, overcast: g.overcast, haze: g.haze, windSpeed: g.wind, strikes: g.lightning });
    this.t = 1;
  }

  to(name: TargetName, seconds: number): void {
    if (seconds <= 0) { this.snap(name); return; }
    this.from = { ...this.s };
    this.name = name;
    this.dur = seconds;
    this.t = 0;
  }

  /** @param sun 0..1 evaporating power of the current light. */
  step(dt: number, sun: number): void {
    if (dt <= 0) return;
    const s = this.s, g = this.target, k = this.tuning;
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.dur);
      const f = this.from, t = this.t;
      const wetter = g.rain > f.rain;
      // Clouds gather before the rain starts, and linger after it stops.
      const sky = wetter ? ease(0, 0.65, t) : ease(0.25, 1, t);
      const fall = wetter ? ease(0.35, 1, t) : ease(0, 0.55, t);
      s.cloudCover = mix(f.cloudCover, g.cloudCover, sky);
      s.overcast = mix(f.overcast, g.overcast, sky);
      s.haze = mix(f.haze, g.haze, ease(0, 1, t));
      s.windSpeed = mix(f.windSpeed, g.wind, wetter ? ease(0.1, 0.8, t) : ease(0, 0.8, t));
      s.rain = mix(f.rain, g.rain, fall);
      s.strikes = mix(f.strikes, g.lightning, t);
    }

    const rate = mix(0.45, 1.15, clamp01(sun)) * this.dryScale;
    // Equilibrium amounts supported by the current rainfall.
    const wetCap = wetCapOf(s.rain), puddleCap = puddleCapOf(s.rain);
    if (s.wetness < wetCap) s.wetness = Math.min(wetCap, s.wetness + (dt * (0.25 + s.rain)) / k.soak);
    else if (s.wetness > wetCap) s.wetness = Math.max(wetCap, s.wetness - (dt * rate) / k.dry);
    if (s.puddles < puddleCap) {
      if (s.wetness > 0.5) s.puddles = Math.min(puddleCap, s.puddles + (dt * (0.2 + s.rain)) / k.fill);
    } else if (s.puddles > puddleCap) s.puddles = Math.max(puddleCap, s.puddles - (dt * rate) / k.evaporate);
  }

  /** Wind with slow deterministic gusts. */
  wind(time: number, out: [number, number]): [number, number] {
    const sp = this.s.windSpeed;
    const gustiness = mix(0.12, 0.35, clamp01(this.s.rain));
    const gust = 1 + gustiness * (0.6 * Math.sin(time * 0.37) + 0.4 * Math.sin(time * 0.91 + 1.3));
    const a = WIND_ANGLE + 0.18 * Math.sin(time * 0.05) + 0.06 * Math.sin(time * 0.23);
    out[0] = Math.cos(a) * sp * gust;
    out[1] = Math.sin(a) * sp * gust;
    return out;
  }
}
