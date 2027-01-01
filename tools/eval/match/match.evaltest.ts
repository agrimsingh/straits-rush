import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { toX, toZ } from '../../../src/core/geo';
import { createImage } from '../lib/png';
import { parseArgs } from '../lib/args';
import { filterFromArgs } from './command';
import { blend, colourStats, edgeOverlay, edges, resize, similarityHints, split } from './imaging';
import { basis, fitSize, gameCamera, gameTime, gameWeather, hasPose, hFov, isPanorama, project, recordRoll, resolvePose, vFov, type Pose } from './pose';
import { credit, DEFAULT_REFS, filterRefs, loadRefs, refPath, resolveRoot, spread, type RefRecord } from './refs';
import { compose, contactSheet, PANELS } from './sheets';

const P = (o: Partial<Pose> = {}): Pose => ({ x: 0, y: 0, z: 0, bearingDeg: 0, pitchDeg: 0, rollDeg: 0, hfovDeg: 90, shiftX: 0, shiftY: 0, ...o });
const rec = (o: Partial<RefRecord> = {}): RefRecord => ({ id: 'r1', file: 'g/s/r1.jpg', subject: 's', district: 'd', x: 100, z: -200, eyeHeightM: 5, bearingDeg: 120, pitchDeg: 8, fovDeg: 60,
  kind: 'street', timeOfDay: 'day', poseConfidence: 'approx', source: 'src', author: 'someone', license: 'CC0', width: 1500, height: 1000, tags: [], ...o });

describe('projection', () => {
  it('converts horizontal fov to vertical', () => {
    expect(vFov(90, 2)).toBeCloseTo(53.1301, 3);
    expect(vFov(70, 1)).toBeCloseTo(70);
    expect(hFov(vFov(65, 1.5), 1.5)).toBeCloseTo(65);
  });
  it('uses compass bearings and absolute eye height', () => {
    const n = basis(0, 0), e = basis(90, 0).forward, up = basis(0, 30).forward;
    expect(n.forward.z).toBeCloseTo(-1); expect(n.right.x).toBeCloseTo(1); expect(n.up.y).toBeCloseTo(1);
    expect(e.x).toBeCloseTo(1); expect(e.z).toBeCloseTo(0);
    expect(up.y).toBeCloseTo(0.5);
    const { pose } = resolvePose(rec(), 1.5), c = gameCamera(pose, 1.5);
    expect(c.pos).toEqual({ x: 100, y: 5, z: -200 });
    expect(c.heading).toBeCloseTo((-120 * Math.PI) / 180);
    expect(c.fov).toBeCloseTo(42.101, 2);
  });
  it('projects points to the frame', () => {
    expect(project(P(), 1.5, { x: 10, y: 0, z: -10 })!.u).toBeCloseTo(1);
    expect(project(P(), 2, { x: 0, y: 5, z: -10 })!.v).toBeCloseTo(0);
    expect(project(P({ y: 10, pitchDeg: -45 }), 1, { x: 0, y: 0, z: -10 })!.v).toBeCloseTo(0.5);
    expect(project(P(), 1, { x: 0, y: 0, z: 10 })).toBeNull();
    // Clockwise camera roll turns the scene counter-clockwise: a point to the right rises.
    expect(project(P({ rollDeg: 10 }), 1, { x: 3, y: 0, z: -10 })!.v).toBeLessThan(0.5);
  });
  it('agrees with a three.js camera, including roll and lens shift', () => {
    for (const pose of [P({ x: 50, y: 12, z: -30, bearingDeg: 213, pitchDeg: 14, hfovDeg: 62 }), P({ y: 200, bearingDeg: 300, pitchDeg: -35, rollDeg: 7, hfovDeg: 40 }), P({ rollDeg: -5, shiftX: 0.1, shiftY: -0.2 }), P({ pitchDeg: -89.9, bearingDeg: 77 })]) {
      const aspect = 1.6, c = gameCamera(pose, aspect), cam = new THREE.PerspectiveCamera(c.fov, aspect, 0.4, 8000);
      cam.position.set(c.pos.x, c.pos.y, c.pos.z); cam.up.set(c.up.x, c.up.y, c.up.z); cam.lookAt(c.target.x, c.target.y, c.target.z);
      if (pose.shiftX || pose.shiftY) cam.setViewOffset(1600, 1000, pose.shiftX * 1600, -pose.shiftY * 1000, 1600, 1000);
      cam.updateMatrixWorld();
      const w = { x: c.target.x + 7, y: c.target.y + 4, z: c.target.z - 3 }, q = new THREE.Vector3(w.x, w.y, w.z).project(cam), m = project(pose, aspect, w)!;
      expect(m.u).toBeCloseTo((q.x + 1) / 2, 5); expect(m.v).toBeCloseTo((1 - q.y) / 2, 5);
    }
  });
  it('applies overrides and nudges', () => {
    const r = resolvePose(rec({ bearingDeg: 350 }), 1.5, { y: 20, dy: 2, dbearing: 15, pitch: 0, dfov: -10, forward: 10 }).pose;
    expect(r.y).toBe(22); expect(r.bearingDeg).toBeCloseTo(5); expect(r.pitchDeg).toBe(0); expect(r.hfovDeg).toBe(50);
    expect(r.z).toBeLessThan(-209); expect(r.x).toBeLessThan(100);
    expect(resolvePose(rec(), 1.5, { vfov: 40 }).pose.hfovDeg).toBeCloseTo(hFov(40, 1.5));
  });
  it('handles incomplete and unusual records', () => {
    const r = resolvePose(rec({ x: null, z: null, lat: 1.29, lon: 103.86, eyeHeightM: null, lensShift: 0.2 }), 1.5);
    expect([r.pose.x, r.pose.z]).toEqual([toX(103.86), toZ(1.29)]);
    expect(r.aboveGround).toBeGreaterThan(0);
    expect(r.warnings.join()).toMatch(/lensShift/);
    expect(() => resolvePose(rec({ bearingDeg: null }), 1.5)).toThrow(/--bearing/);
    expect(hasPose(rec({ poseConfidence: 'none' }))).toBe(false);
    expect(isPanorama(rec({ fovDeg: 360 }))).toBe(true);
    expect(isPanorama(rec({ cameraType: 'spherical', fovDeg: 90 }))).toBe(false);
    expect(recordRoll(rec({ rollDeg: 2, poseNotes: 'rollDeg positive = camera rolled clockwise.' }))).toBe(2);
    expect(recordRoll(rec({ rollDeg: 2, poseNotes: 'rollDeg positive = counter-clockwise' }))).toBe(-2);
  });
  it('keeps aspect and maps time and weather', () => {
    expect(fitSize(1600, 1200, 800)).toEqual({ width: 800, height: 600 });
    expect(fitSize(1000, 1500, { width: 1280, height: 720 })).toEqual({ width: 480, height: 720 });
    expect(fitSize(400, 300, 1280)).toEqual({ width: 400, height: 300 });
    expect(gameTime(rec({ timeOfDay: null, kind: 'night' })).hour).toBeGreaterThan(20);
    expect(gameTime(rec({ timeOfDay: 'dawn' })).hour).toBeLessThan(8);
    expect(gameTime(rec({ timeOfDay: 'night' }), '10:30')).toEqual({ hour: 10.5, from: 'flag' });
    expect(() => gameTime(rec(), 'teatime')).toThrow();
    expect(gameWeather(rec({ tags: ['overcast'] }))).toBe('overcast');
    expect(gameWeather(rec({ tags: ['overcast'] }), 'rain')).toBe('rain');
  });
});

describe('reference index', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'match-test-'));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const lib = path.join(tmp, 'lib'), hold = path.join(tmp, 'lib-holdout');
  for (const d of [lib, hold]) fs.mkdirSync(path.join(d, 'index'), { recursive: true });
  fs.writeFileSync(path.join(lib, 'index/a.jsonl'), [rec(), rec({ id: 'r2', subject: 'other', tags: ['also-s'], kind: 'night', poseConfidence: 'exact' }), rec({ id: 'r3', subject: 'far', x: 3000, poseConfidence: 'none' })].map((r) => JSON.stringify(r)).join('\n') + '\n{"id": "trunc');

  it('opens holdout libraries only through --refs', () => {
    expect(DEFAULT_REFS).not.toMatch(/holdout/);
    expect(resolveRoot(undefined, { EVAL_REFS: lib })).toBe(lib);
    expect(() => resolveRoot(undefined, { EVAL_REFS: hold })).toThrow(/--refs/);
    expect(resolveRoot(hold, {})).toBe(hold);
    expect(() => refPath(lib, rec({ file: '../lib-holdout/x.jpg' }))).toThrow(/outside/);
  });
  it('loads and filters', () => {
    const warned: string[] = [], all = loadRefs(lib, (m) => warned.push(m));
    expect(all).toHaveLength(3); expect(warned).toHaveLength(1);
    const ids = (...argv: string[]) => filterRefs(all, filterFromArgs(parseArgs(argv, { bools: ['posed'] }))).map((r) => r.id);
    expect(ids('--subject', 's')).toEqual(['r2', 'r1']);
    expect(ids('--kind', 'street,aerial', '--district', 'd')).toEqual(['r1', 'r3']);
    expect(ids('--confidence', 'exact')).toEqual(['r2']);
    expect(ids('--no-posed')).toEqual(['r3']);
    expect(ids('--near', '100,-200')).toHaveLength(2);
    expect(ids('--looking-at', '600,-500')).toEqual([]);
    expect(ids('--looking-at', '200,-142')).toHaveLength(2);
    expect(spread([rec(), rec({ id: 'b' }), rec({ id: 'c', subject: 'z' })], 2).map((r) => r.id)).toEqual(['r1', 'c']);
    expect(credit(rec())).toContain('someone, CC0');
  });
});

function scene(dx = 0, dy = 0) {
  const img = createImage(320, 200, [200, 210, 230, 255]);
  const box = (x0: number, y0: number, w: number, h: number, c: number) => {
    for (let y = Math.max(0, y0 + dy); y < Math.min(200, y0 + dy + h); y++) for (let x = Math.max(0, x0 + dx); x < Math.min(320, x0 + dx + w); x++) img.data.set([c, c, c, 255], (y * 320 + x) * 4);
  };
  box(30, 60, 40, 120, 40); box(110, 20, 30, 160, 90); box(190, 90, 80, 50, 60); box(250, 10, 20, 50, 20);
  return img;
}

describe('composition', () => {
  it('resizes, blends and splits', () => {
    const a = createImage(8, 8, [0, 0, 0, 255]), b = createImage(8, 8, [200, 100, 50, 255]);
    expect(blend(a, b).data[0]).toBe(100);
    const s = split(a, b); expect(s.data[0]).toBe(0); expect(s.data[7 * 4]).toBe(200);
    const r = resize(b, 3, 5); expect([...r.data.slice(0, 4)]).toEqual([200, 100, 50, 255]);
    expect(resize(b, 13, 11).data[40]).toBe(200);
    expect(colourStats(b).mean).toEqual([200, 100, 50]);
  });
  it('finds edges and measures alignment', () => {
    expect(edges(createImage(64, 64, [9, 9, 9, 255])).some(Boolean)).toBe(false);
    const a = scene(), same = similarityHints(a, a), moved = similarityHints(a, scene(8, -6));
    expect(same.edgeAlignment).toBe(1); expect(same.edgeGain).toBeGreaterThan(0.3); expect(same.layoutColourDiff).toBe(0);
    expect(moved.edgeAlignment).toBeLessThan(0.8);
    expect(moved.bestShift.x).toBeCloseTo(-8 / 320); expect(moved.bestShift.y).toBeCloseTo(6 / 320);
    expect(edgeOverlay(a, a).data.some((v, i) => v !== a.data[i])).toBe(true);
  });
  it('lays out sheets with caption and credit', () => {
    const cap = { id: 'ref-1', confidence: 'exact', credit: 'someone', detail: 'pose' };
    const c = compose(scene(), scene(), cap, { panels: [...PANELS], panelPx: 160, blend: 0.5, split: 0.5, hints: true }, true);
    const text = c.sheet.ops.map((o) => ('s' in o ? o.s : '')).join('|');
    for (const t of ['ref-1', 'pose exact', 'someone', 'HINTS']) expect(text).toContain(t);
    expect(Object.keys(c.parts)).toHaveLength(4);
    for (const o of c.sheet.ops) if (o.k === 'img') { expect(o.x + o.w).toBeLessThanOrEqual(c.sheet.width); expect(o.y + o.h).toBeLessThanOrEqual(c.sheet.height); }
    const sheet = contactSheet([1, 2, 3].map(() => ({ caption: cap, cells: [{ src: { img: scene() }, width: 320, height: 200 }] })));
    expect(sheet.sources).toHaveLength(3);
  });
});
