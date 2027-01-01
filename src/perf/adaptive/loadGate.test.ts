import { describe, expect, it } from 'vitest';
import { isLoading, LoadGate } from './loadGate';

describe('load gate', () => {
  it('recognises boot, race start and held frames', () => {
    expect(isLoading({ bootTrace: { on: true } })).toBe(true);
    expect(isLoading({ starting: true })).toBe(true);
    expect(isLoading({ held: true })).toBe(true);
    expect(isLoading({ bootTrace: { on: false }, starting: false })).toBe(false);
    expect(isLoading({})).toBe(false);
  });
  it('drops refreshes during loading and the first one after', () => {
    const g = new LoadGate();
    expect(g.step(40, true, true)).toBe(0);
    expect(g.step(900, true, false)).toBe(0);
    expect(g.step(16, true, false)).toBe(16);
  });
  it('folds skipped refreshes into the next frame', () => {
    const g = new LoadGate();
    expect(g.step(16, false, false)).toBe(0);
    expect(g.step(17, true, false)).toBe(33);
  });
});
