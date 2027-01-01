import { describe, expect, it } from 'vitest';
import { followPath, makePath } from './campath';
import { parseArgs, parseSize } from './args';
import { createImage, decodePng, encodePng } from './png';

describe('eval lib', () => {
  it('parses flags', () => {
    const a = parseArgs(['still', '--cam', '-5,2,3', '--no-hud', '--fps=30', '-o', 'x.png'], { bools: ['hud'] });
    expect(a).toEqual({ _: ['still'], cam: '-5,2,3', hud: false, fps: '30', out: 'x.png' });
    expect(() => parseArgs(['--nope', '1'], { known: [] })).toThrow();
    expect(parseSize('640x360')).toEqual({ width: 640, height: 360 });
  });
  it('round-trips PNG', () => {
    const img = createImage(7, 5);
    img.data.forEach((_, i) => { img.data[i] = (i * 37) & 255; });
    expect(Array.from(decodePng(encodePng(img)).data)).toEqual(Array.from(img.data));
  });
});

describe('camera paths', () => {
  it('interpolates keys and follows lines', () => {
    const p = makePath({ duration: 4, keys: [{ pos: [0, 0, 0], target: [0, 0, -1] }, { pos: [10, 0, 0], target: [10, 0, -1] }, { pos: [20, 0, 0], target: [20, 0, -1] }] });
    expect(p.at(2).pos.x).toBeCloseTo(10);
    const f = followPath([{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -500 }], { speed: 10, height: 5 });
    expect(f.at(0).target.z).toBeLessThan(f.at(0).pos.z);
    expect(f.at(f.duration).target.z).toBeLessThan(f.at(f.duration).pos.z);
  });
});
