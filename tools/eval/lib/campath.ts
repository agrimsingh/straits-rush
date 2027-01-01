// Camera paths shared by capture, visual regression and perf.
import fs from 'node:fs';
import type { Vec3 } from '../../../src/core/math';
import type { CameraPose } from '../../../src/core/world-types';
import { readJson } from './args';

type V = Vec3 | [number, number, number];
export interface CamKey { t?: number; pos: V; target: V; fov?: number }
/** JSON form of a path. Missing `t` values spread keys evenly over `duration`. */
export interface CamPathSpec { duration?: number; fov?: number; ease?: 'linear' | 'in-out'; interp?: 'catmull' | 'linear'; keys: CamKey[] }
export interface CamPath { duration: number; at(t: number): CameraPose }

const v3 = (v: V): Vec3 => (Array.isArray(v) ? { x: v[0], y: v[1], z: v[2] } : { x: v.x, y: v.y, z: v.z });
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const mix = (a: Vec3, b: Vec3, u: number): Vec3 => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u) });
const cr = (a: number, b: number, c: number, d: number, u: number) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
const crv = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, u: number): Vec3 => ({ x: cr(a.x, b.x, c.x, d.x, u), y: cr(a.y, b.y, c.y, d.y, u), z: cr(a.z, b.z, c.z, d.z, u) });

export function makePath(spec: CamPathSpec, durationOverride?: number): CamPath {
  if (!spec.keys?.length) throw new Error('camera path has no keys');
  const last = spec.keys[spec.keys.length - 1].t;
  const span = last ?? spec.duration ?? 8;
  const n = spec.keys.length;
  const keys = spec.keys.map((k, i) => ({ t: k.t ?? (n > 1 ? (span * i) / (n - 1) : 0), pos: v3(k.pos), target: v3(k.target), fov: k.fov ?? spec.fov }));
  for (let i = 1; i < n; i++) if (keys[i].t <= keys[i - 1].t) throw new Error('camera path key times must increase');
  for (let i = n - 1; i >= 0; i--) keys[i].t -= keys[0].t;
  const end = keys[n - 1].t, duration = durationOverride ?? (end || spec.duration || 8);
  return {
    duration,
    at(time) {
      let u0 = Math.min(1, Math.max(0, time / duration));
      if (spec.ease === 'in-out') u0 = u0 * u0 * (3 - 2 * u0);
      const t = u0 * end;
      if (n === 1) return { pos: keys[0].pos, target: keys[0].target, fov: keys[0].fov };
      let i = 0; while (i < n - 2 && keys[i + 1].t < t) i++;
      const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(n - 1, i + 2)];
      const u = (t - b.t) / (c.t - b.t);
      const f = (k: 'pos' | 'target') => (spec.interp === 'linear' ? mix(b[k], c[k], u) : crv(a[k], b[k], c[k], d[k], u));
      return { pos: f('pos'), target: f('target'), fov: b.fov !== undefined && c.fov !== undefined ? lerp(b.fov, c.fov, u) : b.fov ?? c.fov };
    },
  };
}

export function orbitPath(c: Vec3, radius: number, height: number, duration = 8, turns = 1, fov = 50, startDeg = 0): CamPath {
  return { duration, at(t) { const a = (startDeg * Math.PI) / 180 + (t / duration) * turns * Math.PI * 2; return { pos: { x: c.x + Math.sin(a) * radius, y: c.y + height, z: c.z - Math.cos(a) * radius }, target: c, fov }; } };
}

/** Fly along a polyline (e.g. a track centreline) at constant speed. */
export function followPath(points: Vec3[], o: { duration?: number; speed?: number; height?: number; lookAhead?: number; fov?: number; from?: number; to?: number } = {}): CamPath {
  if (points.length < 2) throw new Error('follow path needs at least two points');
  const acc = [0];
  for (let i = 1; i < points.length; i++) acc.push(acc[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y, points[i].z - points[i - 1].z));
  const total = acc[acc.length - 1], p0 = points[0], pN = points[points.length - 1];
  const closed = Math.hypot(p0.x - pN.x, p0.z - pN.z) < 1 && total > 0;
  const pos = (s: number): Vec3 => {
    s = closed ? ((s % total) + total) % total : Math.min(total, Math.max(0, s));
    let lo = 0, hi = acc.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] <= s) lo = m; else hi = m; }
    return mix(points[lo], points[hi], (s - acc[lo]) / Math.max(1e-9, acc[hi] - acc[lo]));
  };
  const ahead = o.lookAhead ?? 30, h = o.height ?? 6;
  const from = o.from ?? 0, to = o.to ?? (closed ? total : Math.max(from + 1, total - ahead));
  const duration = o.duration ?? Math.max(1, (to - from) / (o.speed ?? 25));
  // Average neighbours so kinks in the centreline don't jerk the view.
  const smooth = (s: number): Vec3 => {
    if (!closed && s > total) { const e = pos(total), q = pos(total - 5), d = Math.hypot(e.x - q.x, e.z - q.z) || 1; return { x: e.x + ((e.x - q.x) / d) * (s - total), y: e.y, z: e.z + ((e.z - q.z) / d) * (s - total) }; }
    const acc3 = { x: 0, y: 0, z: 0 };
    for (const k of [-8, -4, 0, 4, 8]) { const p = pos(s + k); acc3.x += p.x / 5; acc3.y += p.y / 5; acc3.z += p.z / 5; }
    return acc3;
  };
  return { duration, at(t) {
    const s = lerp(from, to, Math.min(1, Math.max(0, t / duration)));
    const p = smooth(s), q = smooth(s + ahead);
    return { pos: { x: p.x, y: p.y + h, z: p.z }, target: { x: q.x, y: q.y + Math.min(h, 1.5) + Math.max(0, h - 6) * 0.3, z: q.z }, fov: o.fov ?? 60 };
  } };
}

export const PATH_USAGE = `--path FILE.json | track[:height[:from[:to]]] | orbit:x,y,z,radius,height[,turns]
    FILE.json: {"duration":8,"fov":55,"ease":"in-out","keys":[{"t":0,"pos":[x,y,z],"target":[x,y,z]}, ...]}
    track: fly along the loaded track's centreline (also pass --track <id>)`;

/** Resolve a --path argument. `outline` supplies the centreline for `track` paths. */
export async function resolvePath(arg: string, o: { duration?: number; speed?: number; fov?: number; outline?: () => Promise<Vec3[] | null> } = {}): Promise<CamPath> {
  if (arg === 'track' || arg.startsWith('track:')) {
    const [height, from, to] = arg.split(':').slice(1).map((x) => (x === '' ? undefined : Number(x)));
    if ([height, from, to].some((v) => v !== undefined && !Number.isFinite(v))) throw new Error('expected track[:height[:from[:to]]]');
    const pts = await o.outline?.();
    if (!pts) throw new Error('--path track needs a loaded track (add --track <id>)');
    return followPath(pts, { duration: o.duration, speed: o.speed, fov: o.fov, height, from, to });
  }
  if (arg.startsWith('orbit:')) {
    const [x, y, z, r, h, turns] = arg.slice(6).split(',').map(Number);
    if ([x, y, z, r, h].some((v) => !Number.isFinite(v))) throw new Error('expected orbit:x,y,z,radius,height[,turns]');
    return orbitPath({ x, y, z }, r, h, o.duration ?? 8, turns ?? 1, o.fov ?? 50);
  }
  if (!fs.existsSync(arg)) throw new Error(`camera path '${arg}' not found`);
  const j = readJson<CamPathSpec | CamKey[] | { keys: CamKey[]; fov?: number }>(arg);
  const spec: CamPathSpec = Array.isArray(j) ? { keys: j } : { ...j };
  if (o.fov) { spec.fov = o.fov; spec.keys = spec.keys.map((k) => ({ ...k, fov: o.fov })); }
  return makePath(spec, o.duration);
}
