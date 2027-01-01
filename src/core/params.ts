/** URL parameters for testing and evaluation. See docs/ARCHITECTURE.md. */
import { bearingToHeading, toX, toZ } from './geo';
import { forwardX, forwardZ } from './math';
import { QUALITY_TIERS, type QualityTier } from './quality';
import type { CameraPose, WeatherKind } from './world-types';

export interface GameParams {
  track?: string; mode?: string; autoplay: boolean; time?: number; weather?: WeatherKind;
  quality?: QualityTier; cam?: CameraPose; fov?: number; view?: string; sandbox?: string;
  seed: number | string; karts?: number; debug: Set<string>;
  /** Simulation stays frozen; advance with __game.step. */
  manual: boolean;
  hud: boolean; menu: boolean; speedClass?: string;
  /** Restrict systems: only=/without= comma lists of ids or slots. */
  only?: Set<string>; without: Set<string>; with: Set<string>;
  raw: URLSearchParams;
}

const TIMES: Record<string, number> = { dawn: 6.8, morning: 9, noon: 12.5, afternoon: 15.5, golden: 18.3, dusk: 19.2, sunset: 19, night: 22, midnight: 0 };
const WEATHERS: Record<string, WeatherKind> = { clear: 'clear', sunny: 'clear', cloudy: 'cloudy', overcast: 'overcast', haze: 'haze', fog: 'haze', rain: 'rain', wet: 'rain', storm: 'storm', thunderstorm: 'storm' };

export function parseTime(v: string | null): number | undefined {
  if (!v) return undefined;
  if (v in TIMES) return TIMES[v];
  const [h, m] = v.split(':').map(Number);
  return Number.isFinite(h) ? (((h + (m || 0) / 60) % 24) + 24) % 24 : undefined;
}
export const parseWeather = (v: string | null) => (v ? WEATHERS[v.toLowerCase()] : undefined);
const nums = (v: string) => v.split(',').map(Number);
const list = (v: string | null) => new Set((v ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const flag = (v: string | null, d = false) => (v === null ? d : !['0', 'false', 'off', 'no'].includes(v));

export function geoCamera(lat: number, lon: number, alt = 2, bearingDeg = 0, pitchDeg = 0): CameraPose {
  const pos = { x: toX(lon), y: alt, z: toZ(lat) };
  const h = bearingToHeading(bearingDeg), p = (pitchDeg * Math.PI) / 180, c = Math.cos(p) * 100;
  return { pos, target: { x: pos.x + forwardX(h) * c, y: alt + Math.sin(p) * 100, z: pos.z + forwardZ(h) * c } };
}

/**
 * Accepts:
 *  x,y,z,tx,ty,tz
 *  geo:lat,lon,alt,bearingDeg[,pitchDeg]
 *  look:x,y,z,bearingDeg[,pitchDeg]
 *  lat,lon,bearingDeg[,alt[,pitchDeg]]   (detected when lat ~1.3 and lon ~103.8)
 */
export function parseCam(v: string | null): CameraPose | undefined {
  if (!v) return undefined;
  try {
    if (v.startsWith('geo:') || v.startsWith('geo,')) { const [a, b, c, d, e] = nums(v.slice(4)); return geoCamera(a, b, c, d, e || 0); }
    if (v.startsWith('look:')) {
      const [x, y, z, b, p = 0] = nums(v.slice(5));
      const h = bearingToHeading(b), r = (p * Math.PI) / 180, c = Math.cos(r) * 100;
      return { pos: { x, y, z }, target: { x: x + forwardX(h) * c, y: y + Math.sin(r) * 100, z: z + forwardZ(h) * c } };
    }
    const n = nums(v);
    if (n.some((q) => !Number.isFinite(q))) return undefined;
    if (Math.abs(n[0] - 1.3) < 0.3 && Math.abs(n[1] - 103.8) < 0.4) return geoCamera(n[0], n[1], n[3] ?? 2, n[2] ?? 0, n[4] ?? 0);
    if (n.length >= 6) return { pos: { x: n[0], y: n[1], z: n[2] }, target: { x: n[3], y: n[4], z: n[5] }, fov: n[6] };
  } catch { /* ignore malformed */ }
  return undefined;
}

export function parseParams(search: string, pathname = '/'): GameParams {
  const q = new URLSearchParams(search);
  const num = (k: string) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : undefined);
  let cam = parseCam(q.get('cam'));
  const lat = num('lat'), lon = num('lon');
  if (!cam && lat !== undefined && lon !== undefined) cam = geoCamera(lat, lon, num('alt') ?? 2, num('bearing') ?? 0, num('pitch') ?? 0);
  const fov = num('fov');
  if (cam && fov) cam.fov = fov;
  const tier = q.get('quality') as QualityTier | null;
  const mode = q.get('mode') ?? undefined;
  let sandbox = q.get('sandbox') ?? q.get('scene') ?? undefined;
  const m = pathname.match(/\/sandbox\/([^/]+)/);
  if (!sandbox && m) sandbox = decodeURIComponent(m[1]);
  if (!sandbox && mode === 'sandbox') sandbox = q.get('view') ?? q.get('id') ?? '';
  const autoplay = flag(q.get('autoplay'));
  const direct = autoplay || ['track', 'mode', 'cam', 'view', 'sandbox', 'scene', 'lat', 'manual', 'capture'].some((k) => q.has(k));
  const dbg = q.get('debug');
  return {
    track: q.get('track') ?? undefined, mode, autoplay, time: parseTime(q.get('time')), weather: parseWeather(q.get('weather')),
    quality: (tier as string) === 'cinematic' ? 'ultra' : tier && QUALITY_TIERS.includes(tier) ? tier : undefined,
    cam, fov, view: q.get('view') ?? undefined, sandbox,
    seed: q.get('seed') ?? 1, karts: num('karts'),
    debug: dbg === '1' || dbg === '' ? new Set(['stats']) : list(dbg),
    manual: flag(q.get('manual') ?? q.get('capture')), hud: flag(q.get('hud'), !(cam || (q.get('view') && !autoplay))),
    menu: flag(q.get('menu'), !direct && sandbox === undefined), speedClass: q.get('class') ?? undefined,
    only: q.has('only') ? list(q.get('only')) : undefined, without: list(q.get('without')), with: list(q.get('with')),
    raw: q,
  };
}
