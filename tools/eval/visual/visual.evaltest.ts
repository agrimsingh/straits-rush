import { describe, expect, it } from 'vitest';
import { AdditiveBlending, BoxGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, ShaderMaterial, type Material } from 'three';
import { roleOf, worldBox } from '../../../src/debug/replay/visual/classify';
import { createImage, type Image } from '../lib/png';
import { followPath } from '../lib/campath';
import { parseCam } from '../../../src/core/params';
import { camInfo } from '../../../src/debug/replay/visual/gbuffer';
import { blobs, project, rayDir, unproject } from '../../../src/debug/replay/visual/mask';
import { comparePop } from '../../../src/debug/replay/visual/pop';
import { CLS_BACK, CLS_FRONT, type CamInfo, type SurfaceInfo } from '../../../src/debug/replay/visual/types';
import { annotate, cropRegion } from './draw';
import { detectExposure, detectHoles, detectRoadGaps, detectZFight, type GFrame } from './heuristics';
import { camLink, camString, parseViews, selectViews, sweepPoses, uniqueNames } from './plan';
import { compareFrames, DEFAULT_LIMITS, regressions } from './regress';
import { exitCode, rankIssues, type Issue } from './report';

function image(f: (x: number, y: number) => number, w = 160, h = 90): Image {
  const img = createImage(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f(x, y), i = (y * w + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; }
  return img;
}
const scene = (x: number, y: number) => 60 + ((x * 7) % 40) + y + ((x >> 4) % 2) * 50;

function cam(z = 0, w = 160, h = 90): CamInfo {
  const c = new PerspectiveCamera(60, w / h, 0.4, 8000);
  c.position.set(0, 10, z); c.lookAt(0, 5, z - 20); c.updateMatrixWorld(true);
  return camInfo(c, w, h);
}
/** Ground plane at y=0 and one object filling `box`. */
function gframe(c = cam(), skip?: (x: number, y: number) => boolean, box?: [number, number, number, number], cls = CLS_FRONT, depth = 5): GFrame {
  const n = c.width * c.height, ids = new Uint32Array(n), d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i % c.width, y = Math.floor(i / c.width), r = rayDir(c, i);
    if (r[1] < 0 && !skip?.(x, y)) { d[i] = c.pos[1] / -r[1]; ids[i] = 1 | (CLS_FRONT << 24); }
    if (box && x >= box[0] && x < box[0] + box[2] && y >= box[1] && y < box[1] + box[3]) { d[i] = depth; ids[i] = 2 | (cls << 24); }
  }
  return { cam: c, ids, depth: d };
}
const S: SurfaceInfo[] = [{ id: 1, name: 'ground', material: 'a', look: 'a' }, { id: 2, name: 'pad', material: 'b', look: 'b' }];

describe('exposure', () => {
  const kinds = (img: Image, night = 0) => detectExposure(img, undefined, night).map((f) => f.kind);
  it('accepts ordinary and dim frames', () => {
    expect(kinds(image(scene))).toEqual([]);
    expect(kinds(image((x, y) => scene(x, y) / 5), 1)).toEqual([]);
  });
  it('flags black, blown and blank frames', () => {
    expect(kinds(image(() => 0))).toEqual(['black']);
    expect(kinds(image(() => 255))).toEqual(['blown']);
    expect(kinds(image(() => 120))).toEqual(['blank']);
  });
  it('flags large clipped areas but not small highlights', () => {
    expect(kinds(image((x, y) => (x < 8 && y < 8 ? 255 : scene(x, y))))).toEqual([]);
    const f = detectExposure(image((x, y) => (x < 64 && y < 45 ? 255 : scene(x, y))));
    expect(f[0].kind).toBe('blown');
    expect(f[0].box[2]).toBeCloseTo(0.4, 1);
  });
});

describe('geometry masks', () => {
  it('round-trips projection', () => {
    const c = cam();
    const p = unproject(c, 1234, 30), q = project(c, ...p);
    expect(q[0]).toBeCloseTo((1234 % 160) + 0.5, 3); expect(q[1]).toBeCloseTo(7.5, 3);
    expect(new Matrix4().fromArray(c.world).elements[13]).toBe(10);
  });
  it('merges nearby blobs', () => {
    const m = new Uint8Array(400); m[21] = 1; m[24] = 1; m[390] = 1;
    expect(blobs(m, 20, 20).list.length).toBe(3);
    expect(blobs(m, 20, 20, 1).list[0].count).toBe(2);
  });
  const o = { groundY: 0, groundRange: 200, expectGround: true, surfaces: S };
  it('finds ground holes', () => {
    expect(detectHoles(gframe(), o)).toEqual([]);
    const f = detectHoles(gframe(cam(), (x, y) => x > 60 && x < 80 && y > 65 && y < 80), o);
    expect(f.map((x) => x.kind)).toEqual(['hole']);
    expect(f[0].world![1]).toBeCloseTo(0, 3);
    expect(detectHoles(gframe(cam(), () => true), { ...o, expectGround: false })).toEqual([]);
  });
  it('finds gaps between collision and visible road', () => {
    const road: number[] = [];
    for (let j = 0; j < 20; j++) for (let i = 0; i < 5; i++) road.push(i - 2, 0, -15 - j);
    expect(detectRoadGaps(gframe(), road, 5)).toEqual([]);
    expect(detectRoadGaps(gframe(cam(), () => true), road, 5)[0].kind).toBe('hole');
  });
  it('finds exposed back faces', () => {
    expect(detectHoles(gframe(cam(), undefined, [50, 40, 30, 20], CLS_BACK), o)[0].objects).toEqual(['pad [b]']);
    expect(detectHoles(gframe(cam(), undefined, [50, 60, 100, 1], CLS_BACK), o)).toEqual([]);
  });
  it('finds z-fighting patches and ignores seams and identical looks', () => {
    const g = gframe();
    const patch = (w: number, h: number, id: number) => {
      const m = new Uint8Array(160 * 90), other = new Uint16Array(160 * 90);
      for (let y = 60; y < 60 + h; y++) for (let x = 40; x < 40 + w; x++) { m[y * 160 + x] = 1; other[y * 160 + x] = id; }
      return detectZFight(g, m, other, S);
    };
    expect(patch(20, 10, 2).map((f) => f.kind)).toEqual(['zfight']);
    expect(patch(100, 1, 2)).toEqual([]);
    expect(patch(20, 10, 1)).toEqual([]);
  });
  it('finds pops independent of motion', () => {
    const a = gframe(), next = cam(-2);
    expect(comparePop(a, gframe(), next)).toEqual([]);
    const r = comparePop(a, gframe(cam(), undefined, [70, 40, 20, 20]), next);
    expect(r[0].kind).toBe('appear'); expect(r[0].ids).toEqual([2]);
    // Same camera again, but the change happened where the next camera cannot see.
    const away = new PerspectiveCamera(60, 16 / 9, 0.4, 8000); away.position.set(0, 10, 0); away.lookAt(0, 10, 20); away.updateMatrixWorld(true);
    expect(comparePop(a, gframe(cam(), undefined, [70, 40, 20, 20]), camInfo(away, 160, 90))).toEqual([]);
  });
});

describe('regression', () => {
  it('passes identical frames and fails changed ones', () => {
    const a = image(scene);
    const same = compareFrames(a, image(scene));
    expect(same.ssim).toBeCloseTo(1); expect(regressions(same, DEFAULT_LIMITS)).toEqual([]);
    const d = compareFrames(a, image((x, y) => (x < 40 ? 250 : scene(x, y))));
    expect(d.changed).toBeCloseTo(0.25); expect(d.ssim).toBeLessThan(0.95);
    expect(regressions(d, DEFAULT_LIMITS).length).toBe(3);
  });
  it('maps exit codes', () => {
    expect(exitCode([{ severity: 'high' }], 'never', 0)).toBe(0);
    expect(exitCode([{ severity: 'medium' }], 'high', 0)).toBe(0);
    expect(exitCode([{ severity: 'high' }], 'medium', 0)).toBe(3);
    expect(exitCode([], 'never', 1)).toBe(4);
  });
});

describe('views and reports', () => {
  it('parses view lists', () => {
    const v = parseViews([{ name: 'a', pos: [0, 1, 2], target: [0, 0, 0] }, '1,2,3,4,5,6', { view: 'x:y', time: 'dusk' }]);
    expect(v[0].pose!.pos.z).toBe(2); expect(v[1].cam).toBe('1,2,3,4,5,6'); expect(v[2]).toEqual({ name: 'x:y', view: 'x:y', time: 'dusk' });
    expect(() => parseViews([{ name: 'a' }])).toThrow();
    expect(uniqueNames([{ name: 'a b' }, { name: 'a/b' }]).map((x) => x.name)).toEqual(['a_b', 'a_b_2']);
  });
  it('selects landmark views', () => {
    const pose = { pos: { x: 0, y: 1, z: 0 }, target: { x: 0, y: 0, z: -1 } };
    const info = { pose, track: null, loop: false, inCity: true, sandbox: false, presets: null, landmarks: [{ id: 'l', views: [{ name: 'u', pose }, { name: 'v', pose }] }] };
    expect(selectViews('landmarks', info).length).toBe(1);
    expect(selectViews('landmarks:all', info).length).toBe(2);
    expect(selectViews('l:v', info)[0].name).toBe('l.v');
    expect(() => selectViews('nope', info)).toThrow();
  });
  it('writes links the engine understands', () => {
    const pose = { pos: { x: 10, y: 5, z: -3 }, target: { x: 0, y: 0, z: 0 }, fov: 50 };
    expect(camLink({ vprobe: '1', hud: '0', seed: '1' }, pose, { time: 20 })).toBe('?cam=10,5,-3,0,0,0,50&seed=1&time=20');
    expect(parseCam(camString({ ...pose, pos: { x: 1.3, y: 103.8, z: 0 } }))!.target.x).toBe(0);
  });
  it('samples sweeps and folds duplicates', () => {
    const p = followPath([{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -230 }]);
    expect(sweepPoses(p, 4).length).toBe(51);
    const mk = (view: string, score: number): Issue => ({ kind: 'hole', score, summary: '', box: [0, 0, 1, 1], world: [0, 0, 0], metrics: {}, rank: 0, severity: 'high', view, pose: p.at(0), link: '', alsoIn: [] });
    const r = rankIssues([mk('a', 50), mk('b', 80)]);
    expect(r.length).toBe(1); expect(r[0].alsoIn).toEqual(['a']);
  });
  it('draws crops inside the frame', () => {
    expect(cropRegion(160, 90, [0.99, 0.99, 0.01, 0.01]).every((v) => v >= 0)).toBe(true);
    const img = image(scene);
    expect(annotate(img, { kind: 'hole', score: 1, summary: '', box: [0.4, 0.4, 0.1, 0.1], metrics: {} }, img).width).toBeGreaterThan(1000);
  });
});

describe('classification', () => {
  it('sorts meshes by role', () => {
    const role = (name: string, mat: Material, size = 10) => { const m = new Mesh(new BoxGeometry(size, name === 'sea' ? 0.1 : size, size), mat); m.name = name; return roleOf(m, mat, worldBox(m)); };
    expect(role('tower', new MeshStandardMaterial())).toBe('solid');
    expect(role('sea', new MeshStandardMaterial(), 500)).toBe('water');
    expect(role('sr-sky-dome', new ShaderMaterial())).toBe('skip');
    expect(role('sparks', new MeshBasicMaterial({ blending: AdditiveBlending }))).toBe('skip');
    expect(role('window', new MeshStandardMaterial({ transparent: true, opacity: 0.5 }))).toBe('soft');
    expect(role('x', Object.assign(new MeshStandardMaterial(), { userData: { vprobe: 'ignore' } }))).toBe('skip');
  });
});
