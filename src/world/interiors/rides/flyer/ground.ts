// Boarding points around the terminal and validation of the spot players return to.
import { headingFrom, type Vec3 } from '../../../../core/math';
import { WALKER, type Floor, type WalkPose } from '../../../../explore/api';
import { landmarkIndex } from '../../../landmarks/_kit/api';
import { toWorld } from '../../../landmarks/_kit/meta';
import { TIERS } from '../../../landmarks/singapore-flyer/plan';
import { FRAME } from '../../../landmarks/singapore-flyer/wheel';

export const LANDMARK = 'singapore-flyer';

export interface GroundProbe {
  ground(x: number, z: number): number;
  floorAt(p: Vec3, step: number): Floor | null;
  /** Whether something solid touches a circle of radius r at p. */
  blocked(p: Vec3, r: number): boolean;
}

export const site = (x: number, z: number, ground: (x: number, z: number) => number): Vec3 => {
  const w = toWorld(FRAME, [x, 0, z]);
  return { x: w[0], y: ground(w[0], w[2]), z: w[2] };
};
export const HUB = { x: FRAME.origin[0], z: FRAME.origin[2] };

/** Forecourt outside the main entrance, in the landmark frame. */
const FORECOURT: [number, number][] = [[-71, -3], [-72, 4], [-70, 10], [-78, 4], [-84, 4]];
const OUTLINE = TIERS[0];

/** Points a few metres outside the terminal wall. */
export function aroundTerminal(gap: number, every = 1): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < OUTLINE.length; i += every) {
    const [x, z] = OUTLINE[i], l = Math.hypot(x - 8, z - 6) || 1;
    out.push([x + ((x - 8) / l) * gap, z + ((z - 6) / l) * gap]);
  }
  return out;
}

/** The main entrance on the ground. */
export function entrance(ground: (x: number, z: number) => number): Vec3 {
  const a = landmarkIndex.get(LANDMARK)?.anchors.find((k) => k.kind === 'entrance');
  return a ? { x: a.pos[0], y: ground(a.pos[0], a.pos[2]), z: a.pos[2] } : site(-64, 3.7, ground);
}

const DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);

/** Floor height at (x, z) when a walker can stand there with room around, else null. */
export function standable(g: GroundProbe, x: number, z: number, room = 1.2): number | null {
  const base = g.ground(x, z), p = { x, y: base + 0.5, z };
  const f = g.floorAt(p, 0.5);
  if (!f || f.carrier || f.flow || Math.abs(f.y - base) > 1 || f.surface === 'water') return null;
  p.y = f.y;
  if (g.blocked(p, WALKER.radius + 0.25)) return null;
  const y = p.y;
  for (const [dx, dz] of DIRS) {
    const q = { x: x + dx * room, y, z: z + dz * room };
    const h = g.floorAt(q, 0.4);
    if (!h || h.carrier || Math.abs(h.y - y) > 0.35 || g.blocked(q, 0.2)) return null;
  }
  return y;
}

function search(g: GroundProbe, c: Vec3, reach: number, room: number): Vec3 | null {
  for (let r = 0, k = 0; r <= reach; k++, r += 1.5) {
    const n = r === 0 ? 1 : 6 + k * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + k, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      const y = standable(g, x, z, room);
      if (y !== null) return { x, y, z };
    }
  }
  return null;
}

/** Face the wheel. */
const inward = (p: Vec3) => headingFrom(HUB.x - p.x, HUB.z - p.z);

/** A validated walkable spot on the ground outside the terminal. */
export function findLanding(g: GroundProbe, prefer?: Vec3 | null): WalkPose | null {
  const seeds = [...(prefer ? [prefer] : []), ...FORECOURT.map(([x, z]) => site(x, z, g.ground))];
  for (const s of seeds) { const p = search(g, s, 6, 1.2); if (p) return { pos: p, heading: inward(p) }; }
  const more = [...aroundTerminal(10, 2), ...aroundTerminal(22, 3)].map(([x, z]) => site(x, z, g.ground));
  for (const s of more) { const p = search(g, s, 4.5, 0.8); if (p) return { pos: p, heading: inward(p) }; }
  const p = search(g, seeds[0], 40, 0.5);
  return p ? { pos: p, heading: inward(p) } : null;
}

export const defaultLanding = (ground: (x: number, z: number) => number): WalkPose => {
  const pos = site(FORECOURT[0][0], FORECOURT[0][1], ground);
  return { pos, heading: inward(pos) };
};
