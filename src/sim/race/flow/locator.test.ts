import { expect, it } from 'vitest';
import { bakeRoute, Locator, makeFix } from './locator';

it('follows a kart flying past the end of an air stretch', () => {
  const route = bakeRoute('main', false, 0, 400, 400, (s) => ({ x: 0, y: 0, z: -s, heading: 0, halfWidth: 8, extL: 10, extR: 10, loose: s > 90 && s < 120, safe: true, free: false }));
  const loc = new Locator([route], []);
  const fix = makeFix();
  fix.s = 80;
  for (let s = 80; s <= 200; s += 0.3) {
    loc.near({ x: 2, y: 8, z: -s }, fix, 0, fix);
    expect(Math.abs(fix.s - s)).toBeLessThan(1);
  }
});
