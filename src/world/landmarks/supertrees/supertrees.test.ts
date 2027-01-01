import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildLod, type LandmarkDef } from '../_kit/kit';
import build from './build';
import { BEDS } from './beds';
import meta from './meta';
import { APPROACH, EXIT, GRIND, onRampEnd, roadGap } from './ride';
import { RAIL_H, SKYWAY_Y } from './shape';
import { LANES } from './route';

type V = readonly number[];
const turn = (a: V, b: V, c: V) => {
  const u = Math.atan2(b[2] - a[2], b[0] - a[0]), v = Math.atan2(c[2] - b[2], c[0] - b[0]);
  return Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))) * (180 / Math.PI);
};
const at = (p: V) => GRIND.findIndex((g) => Math.hypot(g[0] - p[0], g[2] - p[2]) < 0.01);

describe('supertrees', () => {
  it('spaces rail points 3 to 4 m apart', () => {
    for (let i = 1; i < GRIND.length; i++) {
      const d = Math.hypot(GRIND[i][0] - GRIND[i - 1][0], GRIND[i][2] - GRIND[i - 1][2]);
      expect(d).toBeGreaterThan(3); expect(d).toBeLessThan(4);
    }
  });

  it('joins the ramps to the rail tangentially', () => {
    const i = at(APPROACH[APPROACH.length - 1]), j = at(EXIT[0]);
    expect(turn(APPROACH[APPROACH.length - 2], GRIND[i], GRIND[i + 1])).toBeLessThan(20);
    expect(turn(GRIND[j - 1], GRIND[j], EXIT[1])).toBeLessThan(20);
  });

  it('leaves the handrails open over the ramp ends', async () => {
    const { root } = await buildLod({ ...meta, ...build } as LandmarkDef, 0);
    const P = (root.getObjectByName('lm-supertrees-skyway') as THREE.Mesh).geometry.attributes.position;
    let rails = 0, hits = 0;
    for (let i = 0; i < P.count; i++) {
      const h = P.getY(i) - SKYWAY_Y;
      if (h < 0.2 || h > RAIL_H + 0.1) continue;
      rails++;
      if (onRampEnd(P.getX(i), P.getZ(i), 0)) hits++;
    }
    expect(rails).toBeGreaterThan(500);
    expect(hits).toBe(0);
  });

  it('keeps lanes clear of trunks and beds off the road', () => {
    for (const c of meta.colliders ?? []) {
      if (c.shape !== 'cylinder' || c.tag !== 'trunk') continue;
      for (const l of Object.values(LANES)) for (let i = 1; i < l.pts.length; i++) for (let f = 0; f <= 1; f += 0.1) {
        const a = l.pts[i - 1], b = l.pts[i];
        expect(Math.hypot(a[0] + (b[0] - a[0]) * f - c.x, a[2] + (b[2] - a[2]) * f - c.z) - c.r - l.width / 2).toBeGreaterThan(1);
      }
    }
    for (const [x, z, r] of BEDS) expect(roadGap(x, z)).toBeGreaterThan(r);
    for (const a of meta.anchors ?? []) if (a.kind === 'crowd' && a.pos[1] === 0) expect(roadGap(a.pos[0], a.pos[2])).toBeGreaterThan(a.radius ?? 0);
  });
});
