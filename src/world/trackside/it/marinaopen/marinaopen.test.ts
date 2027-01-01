import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/marina-night/track';
import { corridors } from '../causeway-c/corridor';
import { layout } from '../causeway-c/layout';
import { fate, fixOf, opened } from '../causewayfix/plan';
import { opening, runs, treatmentOf } from './plan';

const t = trackOf(def)!;
const placed = (fix: 'open' | 'lower' | 'drop') => corridors(t, 'gallery', false, undefined, fix).flatMap((c) => c.placed);

describe('marina stands before real frontage', () => {
  it('reads its switch and leaves the earlier sightline fix alone', () => {
    expect(treatmentOf('0')).toBeNull();
    expect(treatmentOf(null)).toBe('lower');
    expect(fixOf(treatmentOf('0'))).toBe('open');
    expect(fate('drop', 1350, -1)).toBe('lower');
    expect(opened('drop', 1350, -1)).toBe(false);
    expect(fate('lower', 2620, 1)).toBe('lower');
    expect(opening('lower', 2540, -1)).toBe('keep');
  });
  it('fits the terraces between the trunks', () => {
    expect(runs(2600, 2640, 1).at).toEqual([[2611, 2640]]);
    expect(runs(2700, 2732, 1).at).toEqual([[2700, 2714], [2718, 2726], [2730, 2737]]);
  });
  it('lowers or removes the chosen stands and keeps the rest', () => {
    const before = placed('open'), low = placed('lower'), gone = placed('drop');
    expect(before.some((p) => p.startsWith('grand@2600'))).toBe(true);
    expect(low.some((p) => p.startsWith('low@2611'))).toBe(true);
    expect(gone.some((p) => /@26[0-3]\d/.test(p))).toBe(false);
    for (const list of [low, gone]) expect(list.some((p) => p.startsWith('grand@2524'))).toBe(true);
    const home = layout(t, 'gallery', false, undefined, 'lower').find((g) => g.id === 'home')!;
    expect(home.clear!.length).toBeGreaterThan(2);
    expect(home.clear!.every((c) => c.tight)).toBe(true);
  });
});
