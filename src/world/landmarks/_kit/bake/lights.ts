// Shared interpretation of authored fixtures, used by the baker and when handing fixtures to render.
import type { Lod, Vec3 } from '../pure';
import type { BakeLight, BakeSpec } from './spec';

export const lightsOf = (s: BakeSpec, lod: Lod): readonly BakeLight[] => (typeof s.lights === 'function' ? s.lights(lod) : s.lights ?? []);
export const norm = (v: Vec3): Vec3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

export function lightShape(l: BakeLight) {
  const range = l.range ?? (l.type === 'strip' ? 8 : l.type === 'area' ? 12 : l.type === 'point' ? 12 : 20);
  const reach = l.reach ?? range / 4;
  const pos: Vec3 = l.type === 'strip' ? l.points[Math.floor(l.points.length / 2)] : l.pos;
  let dir: Vec3 | null = null;
  if (l.type === 'area') {
    const { u, v } = l;
    dir = norm(l.dir ?? [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
  } else if (l.type !== 'point') {
    if (l.target) dir = norm([l.target[0] - pos[0], l.target[1] - pos[1], l.target[2] - pos[2]]);
    else if (l.dir) dir = norm(l.dir);
    else if (l.type === 'uplight') dir = [0, 1, 0];
    else if (l.type === 'spot') dir = [0, -1, 0];
  }
  const cone = l.type === 'spot' || l.type === 'uplight' ? l.cone ?? (l.type === 'uplight' ? 30 : 35) : l.type === 'strip' ? l.cone : undefined;
  return { pos, dir, range, reach, cone, intensity: l.intensity ?? 1, color: l.color ?? 0xffc890 };
}
