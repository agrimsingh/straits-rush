import type { EnvState, WeatherKind } from './world-types';
import { clamp } from './math';

export const WEATHER_PRESETS: Record<WeatherKind, Pick<EnvState, 'cloud' | 'rain' | 'wetness' | 'fog'>> = {
  clear: { cloud: 0.2, rain: 0, wetness: 0, fog: 0.15 },
  cloudy: { cloud: 0.6, rain: 0, wetness: 0, fog: 0.25 },
  overcast: { cloud: 0.95, rain: 0, wetness: 0.1, fog: 0.35 },
  haze: { cloud: 0.5, rain: 0, wetness: 0, fog: 0.8 },
  rain: { cloud: 1, rain: 0.6, wetness: 1, fog: 0.5 },
  storm: { cloud: 1, rain: 1, wetness: 1, fog: 0.7 },
};

/** Approximate equatorial sun path; sunrise ~7:00, sunset ~19:10. */
export function updateSun(env: EnvState) {
  const a = ((env.timeOfDay - 7.05) / 12.1) * Math.PI;
  const x = Math.cos(a), y = Math.sin(a), z = -0.25, l = Math.hypot(x, y, z);
  env.sunDir.x = x / l; env.sunDir.y = y / l; env.sunDir.z = z / l;
  env.night = clamp(1 - (env.sunDir.y + 0.12) / 0.25, 0, 1);
}

export function createEnv(timeOfDay = 16.5, weather: WeatherKind = 'clear'): EnvState {
  const env: EnvState = { timeOfDay, timeScale: 0, weather, ...WEATHER_PRESETS[weather], night: 0, sunDir: { x: 0, y: 1, z: 0 }, wind: { x: 1.5, y: 0, z: 0.5 }, indoor: 0 };
  updateSun(env);
  return env;
}
