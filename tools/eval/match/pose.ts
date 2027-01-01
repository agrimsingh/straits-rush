// Reference-photo pose conventions -> game camera.
// fovDeg is HORIZONTAL, eyeHeightM is absolute world Y, bearingDeg is a compass bearing (clockwise
// from north), pitchDeg is degrees above the horizon, rollDeg > 0 rolls the camera clockwise as seen
// through the viewfinder (its right side drops, so the scene turns counter-clockwise in the frame).
import type { Vec3 } from '../../../src/core/math';
import type { CameraPose, WeatherKind } from '../../../src/core/world-types';
import { bearingToHeading, toX, toZ } from '../../../src/core/geo';
import { parseTime, parseWeather } from '../../../src/core/params';
import type { RefRecord } from './refs';

const RAD = Math.PI / 180;
export const MAX_PINHOLE_FOV = 150;
export const DEFAULT_EYE_ABOVE_GROUND = 1.6;
export const DEFAULT_GROUND_Y = 3.4;

export const wrap360 = (d: number) => ((d % 360) + 360) % 360;
export const angleDiff = (a: number, b: number) => wrap360(a - b + 180) - 180;

/** Horizontal -> vertical field of view for an image of aspect = width / height. */
export const vFov = (hDeg: number, aspect: number) => (2 * Math.atan(Math.tan((hDeg * RAD) / 2) / aspect)) / RAD;
export const hFov = (vDeg: number, aspect: number) => (2 * Math.atan(Math.tan((vDeg * RAD) / 2) * aspect)) / RAD;

export interface Pose {
  x: number; y: number; z: number;
  bearingDeg: number; pitchDeg: number; rollDeg: number;
  /** Horizontal field of view in degrees. */
  hfovDeg: number;
  /** Lens shift as a fraction of image width/height; positive moves the frame right/up. */
  shiftX: number; shiftY: number;
}

export interface Basis { forward: Vec3; right: Vec3; up: Vec3 }

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3) => v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const comb = (a: Vec3, s: number, b: Vec3, t: number) => v(a.x * s + b.x * t, a.y * s + b.y * t, a.z * s + b.z * t);

export function basis(bearingDeg: number, pitchDeg: number, rollDeg = 0): Basis {
  const b = bearingDeg * RAD, p = pitchDeg * RAD, r = rollDeg * RAD;
  const forward = v(Math.sin(b) * Math.cos(p), Math.sin(p), -Math.cos(b) * Math.cos(p));
  const right = v(Math.cos(b), 0, Math.sin(b));
  const up = cross(right, forward);
  return { forward, right: comb(right, Math.cos(r), up, -Math.sin(r)), up: comb(up, Math.cos(r), right, Math.sin(r)) };
}

/** Game-side camera for a pose. `fov` is vertical, as three.js expects. */
export function gameCamera(p: Pose, aspect: number): Omit<CameraPose, 'fov'> & { fov: number; up: Vec3; heading: number } {
  const { forward: f, up } = basis(p.bearingDeg, p.pitchDeg, p.rollDeg);
  const pos = v(p.x, p.y, p.z);
  return { pos, target: comb(pos, 1, f, 100), fov: vFov(p.hfovDeg, aspect), up, heading: bearingToHeading(p.bearingDeg) };
}

/** Project a world point to normalised image coordinates (u right, v down, both 0..1 inside the frame). */
export function project(p: Pose, aspect: number, w: Vec3): { u: number; v: number; depth: number } | null {
  const { forward, right, up } = basis(p.bearingDeg, p.pitchDeg, p.rollDeg);
  const d = v(w.x - p.x, w.y - p.y, w.z - p.z), depth = dot(d, forward);
  if (depth <= 1e-6) return null;
  const t = Math.tan((p.hfovDeg * RAD) / 2);
  return { u: 0.5 + dot(d, right) / depth / t / 2 - p.shiftX, v: 0.5 - ((dot(d, up) / depth / t) * aspect) / 2 + p.shiftY, depth };
}

/** Render size for a photo: keeps its aspect ratio. `limit` is a long side in px or a bounding box. */
export function fitSize(w: number, h: number, limit: number | { width: number; height: number }, upscale = false) {
  const s0 = typeof limit === 'number' ? limit / Math.max(w, h) : Math.min(limit.width / w, limit.height / h);
  const s = upscale ? s0 : Math.min(1, s0);
  return { width: Math.max(16, Math.round(w * s)), height: Math.max(16, Math.round(h * s)) };
}

/** Headless Chrome won't shrink a window below about 500 px, so small renders are scaled up. */
export const MIN_VIEWPORT = 500;
export function viewportFor(w: number, h: number, dpr = 1) {
  return w < MIN_VIEWPORT * dpr ? fitSize(w, h, Math.ceil((Math.max(w, h) * MIN_VIEWPORT * dpr) / w), true) : { width: w, height: h };
}

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function refXZ(r: RefRecord): [number, number] | null {
  if (isNum(r.x) && isNum(r.z)) return [r.x, r.z];
  if (isNum(r.lat) && isNum(r.lon)) return [toX(r.lon), toZ(r.lat)];
  return null;
}

const provenance = (r: RefRecord) => [...(r.tags ?? []), r.attribution ?? '', r.poseNotes ?? ''].join(' ');

/** cameraType often names the source camera of a pinhole crop, so a usable fovDeg wins. */
export const isPanorama = (r: RefRecord) =>
  isNum(r.fovDeg) ? r.fovDeg >= MAX_PINHOLE_FOV : /spher|equirect|pano/i.test(String(r.cameraType ?? r.projection ?? '')) || (r.tags ?? []).includes('panorama');

/** Record roll in our convention (positive = clockwise). Honours a poseNotes statement of the opposite sign. */
export function recordRoll(r: RefRecord): number {
  if (!isNum(r.rollDeg)) return 0;
  const ccw = /roll\w*\s*(\(|:|,)?\s*(\+|pos\w*)?\s*(=|is|:)?\s*(camera\s+)?(rolled\s+|rotat\w+\s+)?(counter|anti)[- ]?clock|roll\w*\s*[(:=]?\s*\+?\s*ccw/i.test(String(r.poseNotes ?? ''));
  return ccw ? -r.rollDeg : r.rollDeg;
}

/** A record can drive a matched render on its own. */
export const hasPose = (r: RefRecord) =>
  (r.poseConfidence === 'exact' || r.poseConfidence === 'approx') && !!refXZ(r) && isNum(r.bearingDeg) && isNum(r.fovDeg) && !isPanorama(r);

export interface PoseOverrides {
  x?: number; y?: number; z?: number; lat?: number; lon?: number;
  bearing?: number; pitch?: number; roll?: number; hfov?: number; vfov?: number; shiftX?: number; shiftY?: number;
  /** Deltas, applied after absolute overrides. */
  dx?: number; dy?: number; dz?: number; forward?: number; right?: number;
  flipRoll?: boolean; dbearing?: number; dpitch?: number; droll?: number; dfov?: number;
}

/** Fields of the record this tool understands or knowingly ignores. */
const KNOWN = new Set(['id', 'file', 'subject', 'district', 'lat', 'lon', 'x', 'z', 'bearingDeg', 'eyeHeightM', 'fovDeg', 'kind', 'timeOfDay', 'date',
  'poseConfidence', 'source', 'url', 'author', 'license', 'licenseUrl', 'attribution', 'title', 'pitchDeg', 'rollDeg', 'tags', 'poseNotes', 'width', 'height',
  'sequenceId', 'qualityScore', 'cameraType', 'cameraParams', 'projection', 'lensShiftX', 'lensShiftY', 'weather', 'batch']);
// Other teams annotate records freely, so only warn about fields that plainly describe a camera.
const POSE_LIKE = /^(lens)?shift|roll(deg)?$|^yaw|^tilt|pitch(deg)?$|fov|focal|distortion|principal|^alt(itude)?(m)?$|(bearing|heading)(deg)?$/i;

export interface ResolvedPose { pose: Pose; warnings: string[]; /** y should be lifted to ground + this once the world is loaded. */ aboveGround?: number }

export function resolvePose(r: RefRecord, aspect: number, o: PoseOverrides = {}): ResolvedPose {
  const warnings: string[] = [];
  if (isPanorama(r) && o.hfov === undefined && o.vfov === undefined)
    throw new Error(`${r.id}: ${r.fovDeg ?? '?'}° ${r.cameraType ?? 'panorama'} images can't be matched with a pinhole camera`);
  if (r.poseConfidence !== 'exact' && r.poseConfidence !== 'approx') warnings.push(`pose confidence '${r.poseConfidence ?? 'none'}': raw source metadata, expect a poor match`);
  if (/fisheye/i.test(String(r.cameraType ?? '')) && !/rectif|undistort|crop|pinhole/i.test(provenance(r))) warnings.push('fisheye source rendered with a pinhole camera');
  for (const k of Object.keys(r)) if (!KNOWN.has(k) && POSE_LIKE.test(k) && r[k] != null) warnings.push(`unrecognised pose field '${k}' ignored`);

  const xz = refXZ(r);
  let x = o.x ?? (o.lon !== undefined ? toX(o.lon) : xz?.[0]), z = o.z ?? (o.lat !== undefined ? toZ(o.lat) : xz?.[1]);
  if (x === undefined || z === undefined) throw new Error(`${r.id}: no position; pass --x and --z (or --lat and --lon)`);
  let bearing = o.bearing ?? (isNum(r.bearingDeg) ? r.bearingDeg : undefined);
  if (bearing === undefined) throw new Error(`${r.id}: no bearingDeg; pass --bearing DEG`);

  let aboveGround: number | undefined;
  let y = o.y ?? (isNum(r.eyeHeightM) ? r.eyeHeightM : undefined);
  if (y === undefined) {
    if (r.kind === 'aerial') throw new Error(`${r.id}: aerial view without eyeHeightM; pass --y METRES`);
    aboveGround = DEFAULT_EYE_ABOVE_GROUND;
    warnings.push(`no eyeHeightM; using ground + ${aboveGround} m`);
    y = DEFAULT_GROUND_Y + aboveGround;
    aboveGround += o.dy ?? 0;
  }
  let hfov = o.hfov ?? (o.vfov !== undefined ? hFov(o.vfov, aspect) : isNum(r.fovDeg) ? r.fovDeg : undefined);
  if (hfov === undefined) { hfov = 65; warnings.push('no fovDeg; using 65° horizontal'); }

  const fwd = o.forward ?? 0, side = o.right ?? 0, b = bearing * RAD;
  x += (o.dx ?? 0) + Math.sin(b) * fwd + Math.cos(b) * side;
  z += (o.dz ?? 0) - Math.cos(b) * fwd + Math.sin(b) * side;
  y += o.dy ?? 0;
  bearing = wrap360(bearing + (o.dbearing ?? 0));
  hfov += o.dfov ?? 0;
  if (!(hfov > 1 && hfov < 170)) throw new Error(`${r.id}: horizontal fov ${hfov} out of range`);
  const n = (a: unknown) => (isNum(a) ? a : 0);
  const pitch = Math.max(-89.9, Math.min(89.9, (o.pitch ?? n(r.pitchDeg)) + (o.dpitch ?? 0)));
  const roll = (o.roll ?? recordRoll(r) * (o.flipRoll ? -1 : 1)) + (o.droll ?? 0);
  return { pose: { x, y, z, bearingDeg: bearing, pitchDeg: pitch, rollDeg: roll, hfovDeg: hfov, shiftX: o.shiftX ?? n(r.lensShiftX), shiftY: o.shiftY ?? n(r.lensShiftY) }, warnings, aboveGround };
}

/** Game hour for each reference time-of-day class. */
export const TOD_HOURS: Record<string, number> = { dawn: 6.8, day: 14, dusk: 19.2, night: 21.5 };

export function parseHour(s: string | number): number {
  const k = String(s).trim().toLowerCase();
  const h = TOD_HOURS[k] ?? parseTime(k);
  if (h === undefined) throw new Error(`unknown time '${s}' (use e.g. day, dusk, golden, 18.5 or 18:30)`);
  return Math.round(h * 1e4) / 1e4;
}

export function gameTime(r: RefRecord, override?: string): { hour: number; from: string } {
  if (override !== undefined) return { hour: parseHour(override), from: 'flag' };
  const t = r.timeOfDay;
  if (t !== null && t !== undefined && t !== '') {
    const k = String(t).trim().toLowerCase();
    const h = TOD_HOURS[k] ?? parseTime(k);
    if (h !== undefined) return { hour: h, from: `timeOfDay=${t}` };
  }
  return r.kind === 'night' ? { hour: TOD_HOURS.night, from: 'kind=night' } : { hour: TOD_HOURS.day, from: 'default' };
}

export function gameWeather(r: RefRecord, override?: string): WeatherKind {
  if (override !== undefined) {
    const w = parseWeather(override);
    if (!w) throw new Error(`unknown weather '${override}'`);
    return w;
  }
  const own = typeof r.weather === 'string' ? parseWeather(r.weather) : undefined;
  if (own) return own;
  for (const t of r.tags ?? []) {
    if (['overcast', 'cloudy', 'haze', 'rain', 'storm', 'fog', 'thunderstorm'].includes(t)) return parseWeather(t)!;
  }
  return 'clear';
}
