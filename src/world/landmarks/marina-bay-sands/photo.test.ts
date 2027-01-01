import { expect, it } from 'vitest';
import { PODIUM_PHOTO_PARS } from './photo';

it('bounds the bay search by the fullest bin for every pixel', () => {
  const bins = PODIUM_PHOTO_PARS.match(/const ivec2 phBins\[\d+\] = ivec2\[\d+\]\((.*)\);/)![1];
  const span = Math.max(...[...bins.matchAll(/ivec2\((\d+), (\d+)\)/g)].map((b) => +b[2] - +b[1]));
  expect(span).toBeGreaterThan(0);
  const find = PODIUM_PHOTO_PARS.match(/int phFind\([\s\S]*?\n\}/)![0];
  expect(find.match(/for \(.*\)/g)).toEqual([`for (int j = 0; j < ${span}; j++)`]);
  expect(find).toContain('if (i >= r.y) break;');
});
