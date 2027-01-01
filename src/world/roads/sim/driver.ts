// Headless test driver: steers the engine's placeholder kart over a collision provider.
import { wrapAngle, type Vec3 } from '../../../core/math';
import { createFallbackController } from '../../../sim/fallback/controller';
import { createFallbackTrack } from '../../../sim/fallback/track';
import { RaceSim } from '../../../sim/sim';
import type { CollisionProvider, Pose, TrackDef } from '../../../sim/trackTypes';

export function makeRoamSim(col: CollisionProvider, spawn: Pose) {
  const def: TrackDef = { id: 'roads-test', name: 'Roads test', layout: 'open', laps: 1, killY: -80, stub: true,
    main: { id: 'main', points: [{ x: 0, y: -70, z: 0, width: 10, gap: true }, { x: 0, y: -70, z: -100, width: 10 }] }, spawn: [spawn] };
  const base = createFallbackTrack(def, [col]);
  const rt = { ...base, respawnPose: (s: number) => col.respawnNear?.(sim.karts[0]?.pos ?? spawn.pos) ?? base.respawnPose(s) };
  const sim: RaceSim = new RaceSim(rt, createFallbackController(), [], { mode: 'freeroam', skipCountdown: true, items: false });
  return sim;
}

export interface DriveResult { reached: boolean; distance: number; maxDev: number; maxJump: number; stuckAt: Vec3 | null; falls: number; wallHits: number; seconds: number }

/** Follow a polyline of [x, y, z, ...] at up to `speed` m/s. */
export function drive(col: CollisionProvider, path: ArrayLike<number>, speed = 14): DriveResult {
  const h0 = Math.atan2(-(path[3] - path[0]), -(path[5] - path[2]));
  const sim = makeRoamSim(col, { pos: { x: path[0], y: path[1], z: path[2] }, heading: h0 });
  const k = sim.karts[0], n = path.length / 3;
  let falls = 0, wallHits = 0;
  sim.on((e) => { if (e.type === 'fall') falls++; if (e.type === 'wallHit') wallHits++; });
  let i = 0, dist = 0, maxDev = 0, maxJump = 0, slow = 0, total = 0;
  for (let j = 1; j < n; j++) total += Math.hypot(path[j * 3] - path[j * 3 - 3], path[j * 3 + 2] - path[j * 3 - 1]);
  const dt = 1 / 60, limit = (total / 5 + 15) * 60;
  let moved = 0, px = k.pos.x, py = k.pos.y, pz = k.pos.z;
  const res = (reached: boolean): DriveResult => ({ reached, distance: dist, maxDev, maxJump, stuckAt: reached ? null : { ...k.pos }, falls, wallHits, seconds: sim.time });
  for (let f = 0; f < limit; f++) {
    const d = (j: number) => Math.hypot(path[j * 3] - k.pos.x, path[j * 3 + 2] - k.pos.z);
    const i0 = i;
    for (let j = i0 + 1; j < Math.min(n, i0 + 15); j++) if (d(j) <= d(i) && Math.abs(path[j * 3 + 1] - k.pos.y) < 4) i = j;
    if (d(n - 1) < 5 && i > n - 15) return res(true);
    maxDev = Math.max(maxDev, d(i));
    const dev = Math.abs(k.pos.y - path[i * 3 + 1]);
    if (dev > 3 || d(i) > 25 || falls || f - moved > 600) return res(false);
    if (i !== i0) moved = f;
    let j = i;
    const look = 6 + k.speed * 0.6;
    while (j < n - 1 && d(j) < look) j++;
    const err = wrapAngle(Math.atan2(-(path[j * 3] - k.pos.x), -(path[j * 3 + 2] - k.pos.z)) - k.heading);
    let far = j;
    while (far < n - 1 && d(far) < look + 20) far++;
    const bend = Math.abs(wrapAngle(Math.atan2(-(path[far * 3] - k.pos.x), -(path[far * 3 + 2] - k.pos.z)) - k.heading));
    const target = Math.max(5, speed * (1 - Math.min(0.75, (Math.abs(err) + bend) * 0.9)));
    sim.forced.set(0, { throttle: k.speed < target ? 1 : 0, brake: k.speed > target + 3 ? 0.6 : 0, steer: Math.max(-1, Math.min(1, err * 3)) });
    sim.step(2);
    dist += Math.hypot(k.pos.x - px, k.pos.z - pz);
    if (!k.airborne) maxJump = Math.max(maxJump, Math.abs(k.pos.y - py));
    px = k.pos.x; py = k.pos.y; pz = k.pos.z;
    slow = f > 120 && k.speed < 1.5 ? slow + dt : 0;
    if (slow > 3) return res(false);
  }
  return res(false);
}
