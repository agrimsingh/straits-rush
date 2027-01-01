import type { Track } from '../../../../sim/track';
import type { CrowdSpot } from '../../../crowds/api';
import type { Trackside } from '../../../trackside/types';
import type { Watcher } from './plan';

/** Spectators known when the streetscape is built: the track's loose groups, the kit's lines and `more`. */
export function watchers(t: Track, ts: Trackside | undefined, a: number, b: number, more: readonly CrowdSpot[] = []): Watcher[] {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let s = a; s <= b + 10; s += 10) { const p = t.pointAt(0, Math.min(s, b)); x0 = Math.min(x0, p.x - 25); x1 = Math.max(x1, p.x + 25); z0 = Math.min(z0, p.z - 25); z1 = Math.max(z1, p.z + 25); }
  const out: Watcher[] = [];
  const add = (p: { x: number; z: number }) => {
    if (p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1) return;
    const l = t.locateOn(0, p.x, 4, p.z);
    if (l.s < a - 5 || l.s > b + 5) return;
    const f = t.frameAt(0, l.s), side = l.offset > 0 ? 1 : -1;
    out.push({ s: l.s, side, e: Math.abs(l.offset) - (side > 0 ? f.L : f.R) });
  };
  for (const q of (ts?.group.getObjectByName('chinatown-set-pieces')?.userData.fans ?? []) as CrowdSpot[]) add(q.pos);
  for (const area of ts?.spectators ?? []) for (const row of area.rows) for (const p of row.points) add(p);
  for (const q of more) add(q.pos);
  return out;
}
