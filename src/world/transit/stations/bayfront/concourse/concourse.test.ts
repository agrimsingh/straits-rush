import { describe, expect, it } from 'vitest';
import type { Atlas, UV } from '../../../kit/atlas';
import { gateFlap } from '../../../kit/moving';
import { Network } from '../../../network';
import { Frame, WalkModel } from '../../../walk';
import { buildBayfront } from '../../bayfront';
import { B1 } from '../../bayfront-site';
import { Q } from '../common';
import { C } from './finish';
import { COLUMNS, COLUMN_R, EXIT_C, EXIT_D } from './rotunda';
import { encodeBC1 } from './texture';
import { GFX } from './sheet';

const atlas = { add: () => [0, 0, 1, 1], slot: () => ({ uv: [0, 0, 1, 1], paint() {} }) } as unknown as Atlas;

describe('bayfront concourse', () => {
  const it0 = buildBayfront(atlas, new Network(), 4, () => 1);
  let r = it0.next(); while (!r.done) r = it0.next();
  const B = r.value.build, L = Object.assign(Object.create(WalkModel.prototype), B.walk, { f: new Frame(0, 0, 0, 0) }) as WalkModel;
  const blocked = (x: number, z: number) => !!L.wallAt({ x, y: B1, z }, 0.28, 1.75);

  it('keeps its pattern ids and graphics apart', () => {
    const used = new Set<number>(Object.values(Q));
    for (const id of Object.values(C)) expect(used.has(id)).toBe(false);
    for (const uv of Object.values(GFX).flatMap((v): UV[] => (typeof v[0] === 'number' ? [v as UV] : (v as UV[])))) { expect(uv[2]).toBeGreaterThan(uv[0]); expect(uv[1]).toBeGreaterThanOrEqual(0); }
  });
  it('leaves the walkway open and closes the new openings', () => {
    for (let z = -20; z < 20; z += 0.5) expect(blocked(-7.4, z)).toBe(false);
    expect(blocked(EXIT_D[0], -107)).toBe(true);
    expect(blocked(-18, EXIT_C[0])).toBe(true);
  });
  it('keeps columns off the bullseye and out of crowd areas', () => {
    const g = B.groups.find((q) => q.id === 'concourse')!;
    for (const [x, z] of COLUMNS) {
      expect(Math.hypot(x + 1, z + 82)).toBeGreaterThan(8.9 + COLUMN_R);
      for (const { r } of g.areas) expect(x > r[0] - COLUMN_R && x < r[2] + COLUMN_R && z > r[1] - COLUMN_R && z < r[3] + COLUMN_R).toBe(false);
    }
  });
  it('keeps the scenery behind the exits out of the hall', () => {
    const stray = B.bakes.occ.filter((o) => o.y0 > B1 - 1 && o.y1 < B1 + 4 && o.x0 > -16 && o.x1 < 8 && o.z0 > -105 && o.z1 < -100);
    expect(stray).toEqual([]);
  });
  it('encodes flat colour blocks', () => {
    const px = new Uint8Array(64).fill(255), out = encodeBC1(px, 4, 4);
    expect([...out.slice(0, 4)]).toEqual([255, 255, 255, 255]);
  });
  it('keeps crowd spots near the gates clear of fittings', () => {
    const g = B.groups.find((q) => q.id === 'concourse')!;
    for (const s of g.spots) if (Math.abs(s.p[2]) > 40 && Math.abs(s.p[2]) < 60 && s.p[0] > -10) expect(blocked(s.p[0], s.p[2])).toBe(false);
  });
  it('fits the gate flap in its envelope', () => {
    const m = gateFlap();
    for (let i = 0; i < m.pos.length; i += 3) { expect(m.pos[i]).toBeLessThanOrEqual(0.461); expect(m.pos[i + 1]).toBeLessThan(1.08); }
  });
});
