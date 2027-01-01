import { describe, expect, it } from 'vitest';
import { sample } from '../pedfit/acts';
import { ACTS, bake, CARRY, carry, hold, turnHead, type CarryName, type RainActName } from './acts';
import { CoverMap, nooks } from './cover';
import { gear } from './gear';
import { alone, fanActs, outfit } from './outfit';

const quad = (x0: number, z0: number, x1: number, z1: number, y: number) => [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1];

describe('people in the rain', () => {
  it('builds sound gear', () => {
    for (const [name, m] of gear()) {
      expect(m.index.length, name).toBeGreaterThan(0);
      expect(m.pos.every(Number.isFinite) && m.nrm.every(Number.isFinite), name).toBe(true);
      expect(Math.max(...m.index)).toBeLessThan(m.ao.length);
    }
  });

  it('bakes every act', () => {
    const P = new Float32Array(288), t = [0, 0];
    for (const a of Object.keys(ACTS) as RainActName[]) {
      const L = bake(a, true);
      sample(L, 1.3, P, t);
      turnHead(P, 0.5);
      for (const c of Object.keys(CARRY) as CarryName[]) carry(c, P, 0.5);
      hold(P, L.rain!.right, L.rain!.left);
      expect(P.every(Number.isFinite), a).toBe(true);
    }
  });

  it('mixes umbrellas and rainwear', () => {
    const n = { umb: 0, coat: 0, bare: 0 };
    for (let i = 0; i < 400; i++) {
      const o = outfit(i * 7919, 'sight', true, { coat: 0.2, bare: 0.05, bright: 0.4 });
      n[o.kind]++;
      expect(alone(i, o, false)).toBeTruthy();
      expect(fanActs(i, o, false)[1] in ACTS).toBe(true);
    }
    expect(n.umb).toBeGreaterThan(200); expect(n.coat).toBeGreaterThan(50); expect(n.bare).toBeGreaterThan(5);
    expect(outfit(3, 'race', false, { coat: 1, bare: 0, bright: 0 }).kind).toBe('umb');
  });

  it('finds dry places just inside cover', () => {
    const M = new CoverMap();
    M.reset(0, 0, 0);
    M.add(quad(-40, -40, 40, 40, 0), null, null, 0, 6, true);
    M.add(quad(0, -10, 10, 10, 3.5), null, null, 0, 6, true);
    expect(M.covered(5, 0, 0)).toBe(true);
    expect(M.covered(-5, 0, 0)).toBe(false);
    const N = nooks(M, () => true);
    expect(N.length).toBeGreaterThan(10);
    for (const n of N) { expect(M.covered(n.x, n.y, n.z)).toBe(true); expect(M.covered(n.x + n.ox * 3, n.y, n.z + n.oz * 3)).toBe(false); }
  });
});
