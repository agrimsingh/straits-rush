import { describe, expect, it } from 'vitest';
import { ownerOf } from '../../scripts/qa/lib/common.mjs';
import { checkFiles, checkPurity, gzipSize, sizeVerdict } from '../../scripts/qa/lib/hygiene.mjs';
import { frameStats, frameVerdict, leakVerdict, menuSystem, timingStats, timingVerdict } from '../../scripts/qa/lib/rules.mjs';

const MB = 1048576;

describe('hygiene', () => {
  it('grades repo size', async () => {
    expect([sizeVerdict(10 * MB), sizeVerdict(31 * MB), sizeVerdict(41 * MB)]).toEqual(['pass', 'warn', 'fail']);
    expect(await gzipSize([['a', Buffer.alloc(100000, 97)]])).toBeLessThan(2000);
  });
  it('flags files', () => {
    const r = checkFiles([['a/b.blend', Buffer.alloc(10)], ['a/c.bin', Buffer.alloc(3 * MB)], ['a/d.ts', Buffer.from('x')]]);
    expect(r.map((f) => f.rule)).toEqual(['forbidden-ext', 'large-binary']);
  });
  it('warns about impure sim code', () => {
    const r = (s: string, f = 'src/sim/race/x.ts') => checkPurity(f, s).map((x) => `${x.severity}:${x.rule}`);
    expect(r('const a = Math.random();')).toEqual(['warn:random-in-sim']);
    expect(r('document.title = "x";')).toEqual(['warn:dom-in-pure']);
    expect(r('// Math.random() document.x\nconst window = { a: 1 }; const o = { document: window.a }; o.document;')).toEqual([]);
    expect(r('const a = Math.random();', 'src/render/x.ts')).toEqual([]);
  });
  it('maps owners', () => {
    expect(ownerOf('src/sim/kart/a.ts')).toBe('handling');
    expect(ownerOf('src/world/roads/a.ts')).toBe('roads');
    expect(ownerOf('lighting')).toBe('render');
  });
});

describe('frame and perf rules', () => {
  const img = (f: (i: number) => number) => { const b = new Uint8Array(64 * 36 * 4); for (let i = 0; i < b.length / 4; i++) b.fill(f(i), i * 4, i * 4 + 3); return frameStats(b, 64, 36); };
  it('detects bad frames', () => {
    expect(frameVerdict(img(() => 0))[0][1]).toBe('blank-frame');
    expect(frameVerdict(img(() => 120))[0][1]).toBe('uniform-frame');
    expect(frameVerdict(img((i) => (i * 7) % 250))).toEqual([]);
  });
  it('detects slow frames', () => {
    expect(timingVerdict(timingStats(Array(60).fill(16.6)))).toEqual([]);
    expect(timingVerdict(timingStats(Array(20).fill(80)))[0][1]).toBe('slow-frames');
    expect(timingVerdict(timingStats([...Array(50).fill(16), 1500]))[0][1]).toBe('long-frames');
  });
  it('detects steady leaks only', () => {
    expect(leakVerdict([10, 30, 50].map((g) => ({ geometries: g })))[0][0]).toBe('fail');
    expect(leakVerdict([1, 2, 3].map((g) => ({ listeners: g })))[0][0]).toBe('fail');
    expect(leakVerdict([10, 60, 60].map((g) => ({ geometries: g })))).toEqual([]);
  });
});

it('finds the menu owner in the running game when the module scan missed it', () => {
  const unread = { kind: 'system', file: 'src/ui/ui.system.ts' };
  const live = [{ id: 'ui', slot: 'ui', stub: false }];
  expect(menuSystem([unread], live)?.file).toBe(unread.file);
  expect(menuSystem([], live)).toMatchObject({ id: 'ui' });
  expect(menuSystem([{ ...unread, id: 'ui', slot: 'ui' }])?.file).toBe(unread.file);
  expect(menuSystem([unread], [{ id: 'ui', slot: 'ui', stub: true }])).toBeNull();
  expect(menuSystem([unread])).toBeNull();
});
