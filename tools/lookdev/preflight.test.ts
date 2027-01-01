import { describe, expect, it } from 'vitest';
import { countInFrame } from './lib';
import { advise, bandOf, problems, showcase, type View } from './preflight-lib';
import type { Target, Tone } from './tone';

const tone = { p5: 25, p50: 120, p95: 220, p99: 240, contrast: 60, local: 20, chroma: 8, chroma95: 25, warmth: 0, tint: 0 } as Tone;
const target: Target = { n: 1, label: '', bands: Object.fromEntries(Object.entries(tone).map(([k, v]) => [k, [v - 10, v, v + 10]])) as Target['bands'] };
const view = (id: string, near: number, o: Partial<View> = {}): View => ({ id, kind: 'chase', hour: 14, scene: 's', tone, crowd: { inFrame: near * 2, near }, ...o });

describe('stretch preflight', () => {
  it('counts people in front of the camera', () => {
    const cam = { pos: [0, 2, 0], dir: [0, 0, -1], fov: 60 };
    expect(countInFrame(cam, 16 / 9, [0, 0, -10, 5, 0, -60, 0, 0, 10, 50, 0, -10, 0, 0, -200])).toEqual({ inFrame: 2, near: 1 });
  });
  it('flags thin and shrinking crowds', () => {
    expect(problems(view('a', 40), view('a', 30), target)).toEqual([]);
    expect(problems(view('a', 3), undefined, target)).toHaveLength(1);
    expect(problems(view('a', 20), view('a', 40), target)[0]).toMatch(/fewer/);
  });
  it('asks for weather on matched views', () => {
    expect(problems(view('match-a', 0, { kind: 'view', refTone: tone }), undefined, target)[0]).toMatch(/weather/);
  });
  it('suggests a grade toward the target', () => {
    expect(bandOf(18)).toBe('late');
    expect(advise([view('a', 20)], { s: target })).toEqual({});
    const g = advise([view('a', 20, { tone: { ...tone, p50: 90, contrast: 48, warmth: 8 } })], { s: target }).day!;
    expect(g.ev).toBeGreaterThan(0); expect(g.contrast).toBeGreaterThan(1); expect(g.warmth).toBeLessThan(0);
  });
  it('picks the view that shows the added crowd', () => {
    const was = new Map([['a', view('a', 50)], ['b', view('b', 0)]]);
    expect(showcase([view('a', 50), view('b', 40)], was)?.id).toBe('b');
    expect(showcase([view('a', 2)], was)).toBeUndefined();
  });
});
