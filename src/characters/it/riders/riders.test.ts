import { expect, it } from 'vitest';
import { boatGeometry } from '../../../world/traffic/marine/boat';
import { catamaranGeometry } from '../../../world/traffic/marine/catamaran';
import type { Aboard } from '../../../world/traffic/marine/mesh';
import { sample } from '../pedfit/acts';
import type { Kind, Person } from '../pedfit/format';
import { bakeRide, ride, RIDES, type RideName } from './acts';
import { castOf, planBoat, type Hull } from './plan';

const person = (i: number): Person => ({
  id: `p${i}`, sex: i % 2 ? 'f' : 'm', kind: (['casual', 'casual', 'office', 'senior'] as Kind[])[i % 4]!, extras: i % 7 === 1 ? ['skirt'] : [], group: i % 3 ? 'cn' : 'visit',
  h: 1.7, height: 1.73, shoulder: 0, hem: i % 7 === 1 ? 0.5 : 0, v: [0, 3], lods: [[0, 3]],
  top: 0xc0c0c0, bottom: 0x202020, skin: 0xb08870, hair: 0x201810, shoe: 0x202020, bag: 0x404040, topLin: [0.5, 0.5, 0.5], sleeve: 0.3, legs: 1, plain: 1,
});
const people = Array.from({ length: 40 }, (_, i) => person(i)), cast = castOf(people);
const mix = { fill: 0.7, deck: 4, lively: 1, lift: 0.07, colour: 0.6 };

it('bakes every act', () => {
  const P = new Float32Array(22 * 8), tuck = [0, 0];
  for (const n of Object.keys(RIDES) as RideName[]) for (const flip of [false, true]) {
    sample(bakeRide(n, flip), 3.3, P, tuck);
    expect(P.every(Number.isFinite), n).toBe(true);
  }
});

it('seats at least as many people as the stock hull, inside it and apart', () => {
  for (const [hull, g] of [['bumboat', boatGeometry(0)], ['catamaran', catamaranGeometry(0)]] as [Hull, ReturnType<typeof boatGeometry>][]) {
    const stock = g.userData.aboard as Aboard[];
    expect(stock.filter((s) => s.crew)).toHaveLength(1);
    for (let k = 0; k < 20; k++) {
      const seed = (k * 0.618 + 0.05) % 1, load = 0.6 + 0.4 * ((k * 0.37) % 1);
      const L = planBoat(hull, seed, load, stock, people, cast, mix);
      expect(L).toEqual(planBoat(hull, seed, load, stock, people, cast, mix));
      expect(L.length).toBeGreaterThanOrEqual(stock.filter((s) => s.crew || s.occ <= load).length);
      L.forEach((r, i) => {
        expect(Math.abs(r.x)).toBeLessThan(1.8); expect(Math.abs(r.z)).toBeLessThan(6.6);
        expect(!!ride(r.act).seat).toBe(r.seat > 0);
        for (const o of L.slice(i + 1)) expect(Math.hypot(o.x - r.x, o.z - r.z), `${r.act} ${o.act}`).toBeGreaterThan(0.4);
      });
    }
  }
});
