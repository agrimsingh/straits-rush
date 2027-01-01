import { describe, expect, it } from 'vitest';
import { createKart, placeKart, stepKart } from '../../../sim/kart/kart';
import { tuning } from '../../../sim/kart/tuning';
import { SIM_DT, SIM_HZ, makeGroundHit, makeWallHits, neutralInput, wrapAngle, type KartEvent, type Pose } from '../../../sim/kart/types';
import { buildGreybox, type RoadSample } from './index';

const { layout, world } = buildGreybox();
const S = layout.ribbons[0].samples;
const probeS = (p: { x: number; y: number; z: number }) => world.probe(p.x, p.y, p.z)!.s;

interface Takeoff { name: string; s: number; from: number; to: number; lead: number }

/** Every place the ground falls away abruptly. */
function takeoffs(): Takeoff[] {
  const out: Takeoff[] = [];
  S.forEach((c, i) => {
    const prev = S[(i - 1 + S.length) % S.length], next = S[(i + 1) % S.length];
    const open = (a: RoadSample, b: RoadSample) => !a.solid || Math.abs(b.pos.y - a.pos.y) > 0.5;
    if (open(c, next) && !open(prev, c)) {
      let j = i;
      while (open(S[j], S[j + 1])) j++;
      out.push({ name: `ledge@${c.s.toFixed(0)}`, s: c.s, from: S[j].s, to: S[j].s + 60, lead: 10 });
    }
  });
  for (const r of layout.ramps) {
    const s = probeS(r) + r.length;
    out.push({ name: r.id, s, from: s, to: s + 50, lead: r.length + 8 });
  }
  return out;
}

const throttle = { ...neutralInput(), throttle: 1 };

/** Largest single-tick displacement that the kart's own velocity does not explain. */
function maxShove(pose: Pose, speed: number, until: number, crawl = false) {
  const g = world.ground(pose.x, pose.y, pose.z, 3, makeGroundHit());
  if (g) pose = { ...pose, y: g.y };
  const k = createKart(0, pose);
  placeKart(k, pose, speed);
  const ev: KartEvent[] = [];
  let worst = 0, at = 0;
  for (let i = 0; i < 12 * SIM_HZ; i++) {
    const x = k.pos.x, z = k.pos.z, kx = k.knock.x, kz = k.knock.z;
    ev.length = 0;
    if (crawl) k.speed = speed;
    stepKart(k, throttle, world, ev);
    if (k.mode === 'recover') break;
    const moved = Math.hypot(k.pos.x - x, k.pos.z - z);
    const allowed = (Math.abs(k.speed) + Math.hypot(kx, kz)) * SIM_DT;
    if (moved - allowed > worst) { worst = moved - allowed; at = probeS(k.pos); }
    if (i % 10 === 0 && probeS(k.pos) > until) break;
  }
  return { worst, at };
}

describe('ledges, gaps and ramps', () => {
  const spots = takeoffs();

  it('finds every takeoff', () => expect(spots.length).toBeGreaterThanOrEqual(3));

  it.each(takeoffs().map((t) => [t.name, t] as const))('%s never shoves a kart forward', (_n, t) => {
    const bad: string[] = [];
    for (const speed of [0, 2, 4, 6, 8, 10, 14, 18, 22, 26, 30, 35, 40]) {
      for (let off = -8; off <= 8; off += 2) {
        const { worst, at } = maxShove(world.poseAt(t.s - t.lead, off), speed, t.to);
        if (worst > 0.3) bad.push(`v=${speed} off=${off}: ${worst.toFixed(2)} m at s=${at.toFixed(1)}`);
      }
    }
    expect(bad).toEqual([]);
  }, 30000);

  it.each(takeoffs().map((t) => [t.name, t] as const))('%s eases crawling and angled karts off the edge', (_n, t) => {
    const bad: string[] = [];
    for (const speed of [0.5, 1, 3, 6, 12, 20]) {
      for (let off = -8.5; off <= 8.5; off += 0.75) {
        for (const yaw of [-0.5, 0, 0.5]) {
          if (speed < 3 && yaw !== 0) continue;
          const p = world.poseAt(t.s - (yaw === 0 ? 1 : 4), off);
          const { worst, at } = maxShove({ ...p, heading: wrapAngle(p.heading + yaw) }, speed, t.from + 8, true);
          if (worst > 0.3) bad.push(`v=${speed} off=${off} yaw=${yaw}: ${worst.toFixed(2)} m at s=${at.toFixed(1)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  }, 30000);

  it('the ground just before each lip is free of walls', () => {
    const out = makeWallHits(12), g = makeGroundHit();
    for (const t of spots) {
      for (let d = 0.2; d < 6; d += 0.25)
        for (let off = -8; off <= 8; off += 2) {
          const p = world.poseAt(t.s - d, off);
          const y = world.ground(p.x, p.y, p.z, 3, g)!.y;
          // Beside a wedge, contact with its skirt is expected.
          if (!t.name.startsWith('ledge') && Math.abs(y - p.y) < 0.5) continue;
          expect(world.walls(p.x, y, p.z, tuning.wall.radius, out)).toBe(0);
        }
    }
  });

  it('backing into a ledge face from below is blocked', () => {
    const faces = spots.filter((t) => t.from - t.s < 1 && t.name.startsWith('ledge'));
    expect(faces.length).toBeGreaterThan(0);
    for (const t of faces) {
      for (const off of [-8, -3, 0, 5, 8]) {
        for (const speed of [5, 20, 40]) {
          const p = world.poseAt(t.from + 6, off);
          const pose = { ...p, heading: wrapAngle(p.heading + Math.PI) };
          const k = createKart(0, pose);
          placeKart(k, pose, speed);
          const ev: KartEvent[] = [];
          let nearest = Infinity;
          for (let i = 0; i < 2.5 * SIM_HZ; i++) {
            stepKart(k, { ...throttle, throttle: 0.6 }, world, ev);
            nearest = Math.min(nearest, probeS(k.pos));
          }
          expect(nearest).toBeGreaterThan(t.from + 0.3);
        }
      }
    }
  });

  it('driving into the tall side of a wedge is blocked', () => {
    for (const r of layout.ramps) {
      const fx = -Math.sin(r.heading), fz = -Math.cos(r.heading);
      for (const side of [1, -1]) for (const speed of [6, 30]) {
        const along = r.length * 0.85, lat = side * (r.width / 2 + 3);
        const pose = { x: r.x + fx * along + fz * lat, y: r.y, z: r.z + fz * along - fx * lat, heading: wrapAngle(r.heading - side * Math.PI / 2) };
        const k = createKart(0, pose);
        placeKart(k, pose, speed);
        for (let i = 0; i < SIM_HZ; i++) {
          stepKart(k, { ...throttle, throttle: 0.5 }, world, []);
          const dx = k.pos.x - r.x, dz = k.pos.z - r.z, f = dx * fx + dz * fz;
          if ((dx * fz - dz * fx) * side < r.width / 2 && f > 0.6 * r.length && f < r.length) expect(k.pos.y).toBeGreaterThan(r.y + 0.5);
        }
      }
    }
  });

  it('driving into a wedge back is blocked', () => {
    for (const r of layout.ramps) {
      const fx = -Math.sin(r.heading), fz = -Math.cos(r.heading);
      const pose = { x: r.x + fx * (r.length + 5), y: r.y, z: r.z + fz * (r.length + 5), heading: wrapAngle(r.heading + Math.PI) };
      for (const speed of [5, 40]) {
        const k = createKart(0, pose);
        placeKart(k, pose, speed);
        for (let i = 0; i < 2 * SIM_HZ; i++) {
          stepKart(k, { ...throttle, throttle: 0.6 }, world, []);
          const dx = k.pos.x - r.x, dz = k.pos.z - r.z;
          // A kart may glance off and steer around the side.
          if (Math.abs(dx * fz - dz * fx) > r.width / 2) break;
          expect(dx * fx + dz * fz).toBeGreaterThan(r.length + 0.3);
        }
      }
    }
  });
});
