import * as THREE from 'three';
import { expect, it } from 'vitest';
import { parseParams } from '../../../core/params';
import { FIRST_DRAWS, FirstDraws, SERIAL_DRAWS } from './firstDraws';
import { wantsPaceGuard } from './paceGate';
import streaming from './streaming.system';
import { SERIAL_TAIL, TAIL, Tail, type ProbePace } from './tail';

const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function fake(n: number, costMs = 0, parallel = false) {
  const props = new Map<THREE.Material, any>(), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), geo = new THREE.BufferGeometry();
  const mats = Array.from({ length: n }, () => new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
  let id = 0, drawn = 0;
  const gl = { fenceSync: () => ({}), flush() {}, clientWaitSync: () => 1, deleteSync() {}, isContextLost: () => false, TIMEOUT_EXPIRED: 0 };
  const r: any = {
    isWebGLRenderer: true, renderLists: {}, shadowMap: { render() {} }, render() {}, extensions: { has: () => parallel },
    getContext: () => gl, getRenderTarget: () => null,
    properties: { get: (m: THREE.Material) => props.get(m) ?? (props.set(m, {}), props.get(m)) },
    renderBufferDirect: (_c: unknown, _s: unknown, _g: unknown, m: THREE.Material) => {
      drawn++;
      const p = r.properties.get(m);
      if (!p.currentProgram) { if (costMs) nap(costMs); p.currentProgram = { id: id++ }; }
      p.__version = m.version;
    },
  };
  const frame = (c: THREE.Camera = cam) => { drawn = 0; for (const o of mats) r.renderBufferDirect(c, scene, geo, o.material, o, null); return drawn; };
  return { r, gl, scene, cam, frame, mats };
}

function install(q: string, f = fake(1)) {
  const s = new Map<string, unknown>();
  const ctx: any = { streamer: {}, params: parseParams(q), renderer: f.r, scene: f.scene, camera: f.cam, views: [], services: { provide: (k: string, v: unknown) => s.set(k, v), get: (k: string) => s.get(k) } };
  streaming.init!(ctx);
  return [...s.keys()];
}

it('installs pacing without parallel compiles and keeps the opt-outs', () => {
  expect(install('')).toEqual(['firstDraws']);
  expect(install('ramp=0')).toEqual([]);
  expect(install('prewarm=0')).toEqual([]);
  expect(install('perf=bench')).toEqual([]);
  expect(install('', fake(1, 0, true))).toEqual(['firstDraws', 'compileBatch']);
  const f = fake(1);
  delete (f.gl as any).fenceSync;
  expect(install('', f)).toEqual([]);
  expect(FirstDraws.supported(undefined)).toBe(false);
});

it('stays off in automated and evaluation sessions', () => {
  expect(wantsPaceGuard(parseParams(''), true)).toBe(false);
  expect(wantsPaceGuard(parseParams('ramp=1'), true)).toBe(true);
  expect(wantsPaceGuard(parseParams('capture=1&ramp=1'), false)).toBe(false);
});

it('paces with no compile batch', async () => {
  const f = fake(8), d = new FirstDraws(f.r, f.scene, () => f.cam, SERIAL_DRAWS), counts: number[] = [];
  await d.ramp(() => counts.push(f.frame()));
  expect(counts[0]).toBe(1);
  expect(counts.at(-1)).toBe(8);
});

it('stops admitting programs once the frame has spent its time', async () => {
  const f = fake(4, 15), d = new FirstDraws(f.r, f.scene, () => f.cam, { ...SERIAL_DRAWS, group: 4, minGroup: 4, maxGroup: 4, sliceMs: 10 }), counts: number[] = [];
  await d.ramp(() => counts.push(f.frame()));
  expect(counts).toEqual([1, 2, 3, 4]);
});

it('leaves a finished load alone and carries pacing on after an unfinished one', async () => {
  const f = fake(6), d = new FirstDraws(f.r, f.scene, () => f.cam, { ...FIRST_DRAWS, tail: TAIL });
  await d.ramp(() => f.frame());
  d.release();
  expect(d.tailing).toBe(false);
  expect(d.extraMs).toBe(0);

  const g = fake(20), post = { sceneOnly: false }, e = new FirstDraws(g.r, g.scene, () => g.cam, { ...FIRST_DRAWS, tail: { ...TAIL, quietMs: 0 } }, () => ({ post }));
  e.trickle(() => g.frame());
  e.release();
  e.endLoading();
  expect(e.tailing).toBe(true);
  const counts: number[] = [];
  for (let i = 0; i < 40 && e.tailing; i++) e.drawTail(() => { expect(post.sceneOnly).toBe(false); counts.push(g.frame()); });
  expect(counts[0]).toBe(4 + TAIL.group);
  expect(counts.at(-1)).toBe(20);
  expect(e.tailing).toBe(false);
  expect(e.tailStats?.end).toBe('done');
});

it('ends carried pacing at its cap', () => {
  const t = new Tail(TAIL, 50, true, 0);
  expect(t.after(2, 48, 100, 1000, false)).toBe(true);
  expect(t.budget(TAIL.maxMs - 1)).toBeGreaterThan(t.budget(1000));
  expect(t.after(2, 46, 100, TAIL.maxMs, false)).toBe(false);
  expect(t.stats.end).toBe('cap');
});

it('spends extra time only while draws wait', async () => {
  const f = fake(5), d = new FirstDraws(f.r, f.scene, () => f.cam, { ...SERIAL_DRAWS, tail: SERIAL_TAIL });
  d.trickle(() => f.frame());
  let n = 0;
  expect(await d.rampRest(() => { n = f.frame(); })).toBeGreaterThan(0);
  expect(n).toBe(5);
  expect(await d.rampRest(() => f.frame())).toBe(0);
});

it('paces owed captures after release, one face a frame', () => {
  const f = fake(6), probe = new THREE.PerspectiveCamera(), probes: { pace: ProbePace | null } = { pace: null }, sys = { holdCaptures: false };
  const d = new FirstDraws(f.r, f.scene, () => f.cam, { ...SERIAL_DRAWS, tail: { ...SERIAL_TAIL, quietMs: 0, captureGapMs: 0 } }, () => ({ probes, systems: [sys] }));
  probes.pace = d;
  let done = false, faces = 0;
  d.loading = true;
  d.late = { ready: async () => {}, owes: () => !done };
  d.release();
  d.endLoading();
  expect(probes.pace!.loading).toBe(false);
  for (let i = 0; i < 30 && d.tailing; i++) d.drawTail(() => {
    const p = probes.pace!;
    expect(p.loading).toBe(true);
    if (!done && p.capturesFrom(f.cam)) {
      faces++;
      done = p.capture(probe, () => f.frame(probe));
      expect(p.room).toBe(false);
    }
  });
  expect(done).toBe(true);
  expect(faces).toBeGreaterThan(1);
  expect(d.unpaced).toEqual({});
  expect(probes.pace).toBe(d);
  expect(sys.holdCaptures).toBe(false);
});

it('retries a failed paced frame before handing over to limited drawing', () => {
  const f = fake(10), d = new FirstDraws(f.r, f.scene, () => f.cam, { ...FIRST_DRAWS, tail: TAIL });
  expect([d.failed(), d.failed(), d.failed()]).toEqual([true, true, false]);
  let n = 0;
  d.drawTail(() => { n = f.frame(); });
  expect(n).toBe(TAIL.group);
  expect(new FirstDraws(f.r, f.scene, () => f.cam).failed()).toBe(false);
});
