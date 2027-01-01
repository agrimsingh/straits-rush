import { expect, it } from 'vitest';
import { Exclusions } from '../../../core/masks';
import { Clearance } from '../kit/clearance';
import { clearanceFromMasks } from './masks';

it('maps engine masks to road clearance', () => {
  const ex = new Exclusions();
  ex.addMask('track:t', { corridor: { path: [[0, 0], [100, 0]], halfWidth: 10 }, appliesTo: ['props', 'medians'], maxY: 10 });
  ex.addMask('helix-bridge', { replaces: ['w1'], appliesTo: ['props'] });
  ex.addMask('roads', { ring: [[200, 0], [210, 0], [210, 10]], appliesTo: ['props'] });
  const c = new Clearance(clearanceFromMasks(ex.all()));
  expect(c.blocked('props', 50, 5, 0.5, 4, 6)).toBe(true);
  expect(c.blocked('edges', 50, 5)).toBe(true);
  expect(c.blocked('props', 50, 5, 0.5, 11, 12)).toBe(false);
  expect(c.blocked('props', 50, 15)).toBe(false);
  expect(c.blocked('props', 208, 2)).toBe(false);
  expect(c.isReplaced('w1:3')).toBe(true);
  expect(c.hasLandmark('helix-bridge')).toBe(true);
});
