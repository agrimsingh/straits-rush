import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findFfmpeg } from '../lib/ffmpeg';
import { compare, diffPixels } from './compose';
import { countFrames, encoderArgs, fitKbps, frameName, parseProbe, probe, startEncoder, tempDir } from './encode';
import { batchLoad, expandMatrix, fillDefaults, frameCount, gridLayout, inputAt, loadKey, parseCaptureArgs, parseInput, parseMatrix, parseShots, parseTeleport, planShots, sampleTimes, stackLayout, ticksAt } from './spec';

describe('shots and sweeps', () => {
  it('plans a shot list with defaults', () => {
    const p = planShots(parseShots({ defaults: { weather: 'haze', query: 'lod=1', warmup: 4 }, shots: [
      { name: 'bay view', cam: { pos: [0, 10, 0], target: [0, 0, -50] }, time: 18.5 },
      { name: 'bay view', track: 'x', query: { foo: 2 }, hud: '0', at: 3 },
      { follow: 2 },
    ] }), { query: 'seed=7' });
    expect(p.map((s) => s.name)).toEqual(['bay_view', 'bay_view-2', 'shot-003']);
    expect(p[0].cam).toMatchObject({ pos: { x: 0, y: 10, z: 0 }, target: { x: 0, y: 0, z: -50 } });
    expect(p[0]).toMatchObject({ time: '18.5', weather: 'haze', warmup: 4, at: 0, load: { seed: '7', lod: '1' } });
    expect(p[1]).toMatchObject({ hud: false, at: 3, load: { track: 'x', foo: '2', lod: '1' } });
    expect(loadKey(p[0].load)).toBe(loadKey(p[2].load));
    expect(() => parseShots([])).toThrow();
    expect(() => planShots([{ follow: -1 }])).toThrow(/kart index/);
  });

  it('expands matrix sweeps and repeated flags', () => {
    const { args, axes } = parseCaptureArgs(['still', '--time', 'dawn', '--time=night', '--matrix', 'weather=clear,rain', '--hud', '0', '--autoplay'], { known: ['time', 'matrix', 'hud', 'autoplay'], bools: [], sweep: true });
    expect(args).toMatchObject({ _: ['still'], hud: '0', autoplay: '1' });
    const shots = expandMatrix([{}], axes);
    expect(shots).toHaveLength(4);
    expect(shots[1]).toMatchObject({ time: 'dawn', weather: 'rain', label: 'time=dawn weather=rain' });
    expect(parseMatrix('at=0:20:10;cam=0,1,0,0,0,1|5,1,0,0,0,1')).toEqual([{ key: 'at', values: ['0', '10', '20'] }, { key: 'cam', values: ['0,1,0,0,0,1', '5,1,0,0,0,1'] }]);
    expect(() => parseMatrix('time')).toThrow();
    expect(() => parseCaptureArgs(['--fps', '30', '--fps', '60'], { known: ['fps'], bools: [] })).toThrow();
  });

  it('chooses sensible page defaults', () => {
    expect(fillDefaults({}, { moving: true, fixed: false })).toEqual({ autoplay: '1' });
    expect(fillDefaults({ autoplay: '0' }, { moving: true, fixed: false })).toEqual({ autoplay: '0' });
    expect(fillDefaults({}, { moving: true, fixed: false, scripted: true })).toEqual({});
    const [a, b, c] = planShots([{ view: 'v' }, { view: 'v', track: 't' }, { teleport: 100 }]);
    expect(batchLoad(a, { moving: false })).toEqual({ mode: 'spectate' });
    expect(batchLoad(b, { moving: false })).toEqual({ track: 't' });
    expect(batchLoad(c, { moving: true })).toEqual({ autoplay: '1' });
    expect(parseTeleport('250')).toBe(250);
    expect(parseTeleport('1,2')).toEqual({ x: 1, z: 2 });
    expect(parseTeleport('1,2,3,0.5')).toEqual({ x: 1, y: 2, z: 3, heading: 0.5 });
  });
});

describe('scripted input', () => {
  it('holds cumulative keyframes', () => {
    const s = parseInput([{ t: 0, throttle: 1 }, { t: 1, steer: 0.5, drift: true }, { t: 2, release: true }]);
    expect(inputAt(s, 119)).toMatchObject({ throttle: 1, steer: 0 });
    expect(inputAt(s, 120)).toMatchObject({ throttle: 1, steer: 0.5, drift: true });
    expect(inputAt(s, 300)).toBeNull();
  });
  it('reads segments and multi-kart replays', () => {
    const s = parseInput({ karts: [[{ ticks: 6, input: { throttle: 1, drift: true } }, { ticks: 6, input: { throttle: 1, useItem: true } }], [{ hold: 1, brake: 1 }]] });
    expect(inputAt(s, 5, 0)).toMatchObject({ drift: true });
    expect(inputAt(s, 6, 0)).toMatchObject({ drift: false, item: true });
    expect(inputAt(s, 12, 0)).toMatchObject({ throttle: 0 });
    expect(inputAt(s, 100, 1)).toMatchObject({ brake: 1 });
    expect(s.ticks).toBe(120);
  });
  it('rejects bad scripts', () => {
    expect(() => parseInput([{ t: 0, gas: 1 }])).toThrow(/unknown input/);
    expect(() => parseInput([{ t: 2 }, { t: 1 }])).toThrow(/back in time/);
    expect(() => parseInput([{ throttle: 1 }])).toThrow();
    expect(() => parseInput({})).toThrow();
  });
});

describe('timing and layout', () => {
  it('counts frames and ticks exactly', () => {
    expect(frameCount(6, 60)).toBe(360);
    expect(frameCount(2.5, 30)).toBe(75);
    expect(() => frameCount(5, 0)).toThrow();
    for (const fps of [24, 30, 50, 60]) expect(ticksAt(fps * 10, fps)).toBe(1200);
    expect(sampleTimes(3, 10)).toEqual([0, 5, 10]);
    expect(sampleTimes(4, 8, true)).toEqual([0, 2, 4, 6]);
  });
  it('lays out grids and stacks', () => {
    const g = gridLayout(7, 480, 270, { cols: 3, gap: 10, labelH: 20 });
    expect(g).toMatchObject({ cols: 3, rows: 3, width: 1480, height: 910 });
    expect(g.cells[4]).toEqual({ x: 500, y: 310 });
    expect(gridLayout(9, 16, 9).cols).toBe(3);
    const s = stackLayout({ width: 1920, height: 1080 }, { width: 1280, height: 720 }, 'h');
    expect(s).toMatchObject({ width: 2560, height: 720 });
    const v = stackLayout({ width: 1920, height: 1080 }, { width: 1000, height: 1001 }, 'v');
    expect(v.width % 2 + v.height % 2).toBe(0);
    expect(v.a.width).toBe(v.b.width);
  });
  it('measures pixel differences', () => {
    const a = new Uint8Array(16), b = new Uint8Array(16);
    expect(diffPixels(a, b).identical).toBe(true);
    b[4] = 30;
    expect(diffPixels(a, b)).toEqual({ identical: false, mean: 2.5, max: 30, changed: 0.25 });
  });
});

describe('encoding', () => {
  it('builds BT.709 h264 args', () => {
    const args = encoderArgs({ out: 'x.mp4', width: 640, height: 360, fps: 60, input: 'rgba', flip: true }, 't.mp4').join(' ');
    for (const k of ['vflip', 'bt709', 'yuv420p', '+faststart', '-r 60']) expect(args).toContain(k);
    expect((fitKbps(9, 10) * 10) / 8000).toBeLessThan(9);
    expect(parseProbe('Duration: 00:00:04.50, start\n  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1280x720 [SAR 1:1], 60 fps, 60 tbr')).toEqual({ width: 1280, height: 720, fps: 60, seconds: 4.5 });
  });

  it.skipIf(!findFfmpeg())('writes exact frame counts and stacks clips', async () => {
    const d = tempDir();
    try {
      const w = 64, h = 36;
      const clip = async (name: string, n: number, fps: number, framesDir?: string) => {
        const out = path.join(d, name), e = startEncoder({ out, width: w, height: h, fps, input: 'rgba', flip: true, preset: 'ultrafast', framesDir });
        for (let i = 0; i < n; i++) await e.write(new Uint8Array(w * h * 4).fill(i * 10));
        expect((await e.end()).frames).toBe(n);
        return out;
      };
      const a = await clip('a.mp4', 12, 30, path.join(d, 'f')), b = await clip('b.mp4', 30, 60);
      expect(countFrames(a)).toBe(12);
      expect(probe(a)).toMatchObject({ width: w, height: h, fps: 30 });
      expect(fs.readdirSync(path.join(d, 'f'))).toHaveLength(12);
      expect(fs.existsSync(path.join(d, 'f', frameName(0)))).toBe(true);
      const c = await compare(a, b, { out: path.join(d, 'c.mp4'), labels: ['', ''] });
      expect(countFrames(c)).toBe(30);
      expect(probe(c)).toMatchObject({ width: w * 2, height: h, fps: 60 });
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  });
});
