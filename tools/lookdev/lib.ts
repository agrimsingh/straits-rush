// Pure helpers for the lookdev hero-shot runner.
import type { Vec3 } from '../../src/core/math';
import type { Op } from '../eval/match/canvas';
import { wrap360, type Pose, type PoseOverrides } from '../eval/match/pose';

export type ShotTime = number | 'default';

export interface HeroShot {
  id: string;
  title: string;
  kind: 'photo' | 'chase' | 'view' | 'indoor';
  /** Fixed camera for `view` shots: eye and target in world space, horizontal fov in degrees. */
  eye?: [number, number, number];
  at?: [number, number, number];
  hfov?: number;
  /** Reference id. Required for photo shots; other shots show it beside the render as a photo of the same place. */
  ref?: string;
  /** Correction to the reference's recorded pose. */
  fix?: PoseOverrides;
  /** Track for a chase shot, overriding the set's. Until that track exists the shot renders as a fixed view from `eye`/`at`. */
  track?: string;
  /** Indoor shots: the `?walk=` destination of a station or venue. */
  place?: string;
  /** Indoor shots in a station: a named station view, used when `eye`/`at` are absent. */
  stationView?: string;
  /** Indoor shots: vertical fov in degrees. */
  fov?: number;
  /** Scene class in targets.json. Outdoor shots derive it from the hour. */
  scene?: string;
  /** Grouping label, such as a district. */
  area?: string;
  time: ShotTime;
  weather?: string;
  /** Chase shots snap to the point on the live route nearest this world [x, z]. */
  near?: [number, number];
  /** Metres to shift along the route after snapping. */
  offset?: number;
  /** Seconds of driving before the grab. */
  drive?: number;
  judge?: string;
}

export interface ShotSet { track: string; defaultTime: number; /** Systems left out of photo and view shots. */ without?: string; shots: HeroShot[] }

export const hourOf = (set: ShotSet, s: HeroShot, live?: number) => (s.time === 'default' ? live ?? set.defaultTime : s.time);

export function viewPose(s: HeroShot): Pose {
  const [x, y, z] = s.eye!, [tx, ty, tz] = s.at!, deg = 180 / Math.PI;
  return { x, y, z, bearingDeg: wrap360(Math.atan2(tx - x, z - tz) * deg), pitchDeg: Math.atan2(ty - y, Math.hypot(tx - x, tz - z)) * deg, rollDeg: 0, hfovDeg: s.hfov ?? 70, shiftX: 0, shiftY: 0 };
}

export function clock(h: number) {
  const m = Math.round(h * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Pose on the route nearest the anchor [x, z], moved `offset` metres along it. Heading 0 faces -Z, positive turns left. */
export function snapToRoute(line: { center: Vec3[]; s: number[] }, [x, z]: [number, number], offset = 0) {
  const c = line.center;
  if (c.length < 2) throw new Error('empty route');
  let best = 0, d = Infinity;
  c.forEach((p, i) => { const e = Math.hypot(p.x - x, p.z - z); if (e < d) { d = e; best = i; } });
  // Measured along the points: a closed route may report s = 0 at its last sample.
  const m = [0];
  for (let k = 1; k < c.length; k++) m.push(m[k - 1] + Math.hypot(c[k].x - c[k - 1].x, c[k].y - c[k - 1].y, c[k].z - c[k - 1].z));
  const len = m[c.length - 1], want = (((m[best] + offset) % len) + len) % len;
  let i = offset ? m.findIndex((v) => v >= want) : best;
  if (i < 0 || i >= c.length - 1) i = c.length - 2;
  const p = c[i], q = c[i + 1];
  return { s: line.s[i], dist: d, pose: { x: p.x, y: p.y + 0.3, z: p.z, heading: Math.atan2(p.x - q.x, p.z - q.z) } };
}

export interface Cell { title: string; sub: string; left?: { src: number; aspect: number; tag: string }; right: { src: number; aspect: number; tag: string } }

/** Grid of cells; each cell holds one or two images fitted inside a fixed box. */
export function layout(cells: Cell[], title: string, width = 2000, cols = 2) {
  const gap = 12, head = title ? 56 : 12, cap = 48;
  const cw = Math.floor((width - gap * (cols + 1)) / cols), ih = Math.round((cw / 2) * 0.66);
  const ch = ih + cap, rows = Math.ceil(cells.length / cols);
  const ops: Op[] = title ? [{ k: 'text', s: title, x: gap, y: 38, size: 26, bold: true, maxW: width - 2 * gap }] : [];
  const fit = (im: NonNullable<Cell['left']>, x: number, y: number, w: number, h: number) => {
    const iw = Math.min(w, h * im.aspect), jh = iw / im.aspect, ix = x + (w - iw) / 2, iy = y + (h - jh) / 2;
    ops.push({ k: 'img', src: im.src, x: ix, y: iy, w: iw, h: jh }, { k: 'tag', s: im.tag, x: ix + 6, y: iy + 6, size: 14 });
  };
  cells.forEach((c, i) => {
    const x = gap + (i % cols) * (cw + gap), y = head + Math.floor(i / cols) * (ch + gap);
    ops.push({ k: 'rect', x, y, w: cw, h: ch, fill: '#1d2026', r: 4 });
    if (c.left) { fit(c.left, x, y, cw / 2 - 2, ih); fit(c.right, x + cw / 2 + 2, y, cw / 2 - 2, ih); }
    else fit(c.right, x, y, cw, ih);
    const size = Math.round(18);
    ops.push({ k: 'text', s: c.title, x: x + 8, y: y + ih + size + 6, size, bold: true, maxW: cw - 16 });
    ops.push({ k: 'text', s: c.sub, x: x + 8, y: y + ih + 40, size: 13, fill: '#aab0ba', maxW: cw - 16 });
  });
  return { width, height: head + rows * (ch + gap), bg: '#111317', ops };
}

/** People inside a chase frame. `near` counts those within 40 m, large enough to read as spectators. */
export interface CrowdCount { inFrame: number; near: number }

/** Count people in a camera's view up to `far` metres. Occlusion is ignored. `fov` is vertical, in degrees. */
export function countInFrame(cam: { pos: number[]; dir: number[]; fov: number }, aspect: number, people: ArrayLike<number>, far = 100): CrowdCount {
  const [px, py, pz] = cam.pos, l = Math.hypot(cam.dir[0], cam.dir[1], cam.dir[2]) || 1;
  const fx = cam.dir[0] / l, fy = cam.dir[1] / l, fz = cam.dir[2] / l, h = Math.hypot(fx, fz) || 1;
  const rx = -fz / h, rz = fx / h, ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  const t = Math.tan((cam.fov * Math.PI) / 360), out = { inFrame: 0, near: 0 };
  for (let i = 0; i + 2 < people.length; i += 3) {
    const x = people[i] - px, y = people[i + 1] + 1 - py, z = people[i + 2] - pz, d = x * fx + y * fy + z * fz;
    if (d <= 0.5 || d > far || Math.abs(x * rx + z * rz) > d * t * aspect || Math.abs(x * ux + y * uy + z * uz) > d * t) continue;
    out.inFrame++;
    if (d < 40) out.near++;
  }
  return out;
}
