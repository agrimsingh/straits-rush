import { afterEach, describe, expect, it } from 'vitest';
import { sharedSlotData, slotIndex } from '../../shared';
import { HAZE, HAZE_NEUTRAL, clearHaze, hazeNeutral, deckUniforms, hazeWeights, writeHaze } from './index';

const overcast = { overcast: 0.75, rain: 0, haze: 1.5 };
const sky = { sun: { y: 0.8 }, cloudTop: [1, 1, 1], cloudBottom: [1, 1, 1], cloudSun: [0, 0, 0] };
const slots = () => Array.from(sharedSlotData().slice(slotIndex('sky', 4) * 4, slotIndex('sky', 4) * 4 + 8));

afterEach(() => { HAZE.on = true; HAZE_NEUTRAL.on = true; clearHaze(); });

describe('haze step', () => {
  it('applies in dry daylight only', () => {
    expect(hazeWeights(overcast, 0.8).deck).toBe(1);
    expect(hazeWeights({ overcast: 0, rain: 0, haze: 0.9 }, 0.8).fair).toBe(1);
    expect(hazeWeights(overcast, -0.2).day).toBe(0);
    expect(hazeWeights({ overcast: 0.88, rain: 0.7, haze: 1.9 }, 0.8).day).toBe(0);
    expect(hazeWeights({ overcast: 0.25, rain: 0, haze: 3.5 }, 0.8).day).toBe(0);
  });

  it('thins fair-weather air lightly and pales the sky', () => {
    writeHaze(sky, { overcast: 0, rain: 0, haze: 0.9 } as never);
    expect(slots()[0]).toBeCloseTo(HAZE.thinFair);
    expect(slots().filter((_, i) => i > 2 && i !== 6)).toEqual(new Array(4).fill(0));
    expect(deckUniforms.uClear.value.x).toBeCloseTo(HAZE.clear);
  });

  it('leaves everything untouched when switched off', () => {
    HAZE.on = false;
    writeHaze(sky, overcast as never);
    expect(slots().filter((_, i) => i !== 6)).toEqual(new Array(7).fill(0));
    expect(deckUniforms.uDeck.value.x).toBe(1);
    expect(deckUniforms.uClear.value.y).toBe(0);
  });

  it('neutralises the late overcast balance behind its own switch', () => {
    const e = { ...overcast, sunDir: { y: 0.3 } } as never;
    const L = { warm: 1.1, cool: 0.86 };
    hazeNeutral(L, e);
    expect(L).toEqual({ warm: 1, cool: 1 });
    HAZE_NEUTRAL.on = false;
    const M = { warm: 1.1, cool: 0.86 };
    hazeNeutral(M, e);
    expect(M).toEqual({ warm: 1.1, cool: 0.86 });
  });
});
