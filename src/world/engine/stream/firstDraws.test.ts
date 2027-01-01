import * as THREE from 'three';
import { expect, it } from 'vitest';
import { FIRST_DRAWS, FirstDraws } from './firstDraws';

function fake(n: number) {
  const props = new Map<THREE.Material, any>(), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), geo = new THREE.BufferGeometry();
  const mats = Array.from({ length: n }, () => new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
  let id = 0, drawn = 0, fences = 0;
  const gl = { fenceSync: () => { fences++; return {}; }, flush() {}, clientWaitSync: () => 1, deleteSync() {}, isContextLost: () => false, TIMEOUT_EXPIRED: 0 };
  const r: any = {
    getContext: () => gl, getRenderTarget: () => null,
    properties: { get: (m: THREE.Material) => props.get(m) ?? (props.set(m, {}), props.get(m)) },
    renderBufferDirect: (_c: unknown, _s: unknown, _g: unknown, m: THREE.Material) => { drawn++; r.properties.get(m).currentProgram ??= { id: id++ }; },
  };
  const frame = (c: THREE.Camera = cam) => { drawn = 0; for (const o of mats) r.renderBufferDirect(c, scene, geo, o.material, o, null); return drawn; };
  return { r, scene, cam, frame, mats, fences: () => fences };
}

it('admits a few new programs per frame until all are drawn', async () => {
  const f = fake(10), d = new FirstDraws(f.r, f.scene, () => f.cam, { ...FIRST_DRAWS, minGroup: 4, maxGroup: 4 }), counts: number[] = [];
  expect(await d.ramp(() => counts.push(f.frame()))).toBe(3);
  expect(counts).toEqual([4, 8, 10]);
  expect(await d.ramp(() => counts.push(f.frame()))).toBe(1);
  expect(f.fences()).toBe(3);
});

it('never holds back other cameras or ordinary frames', async () => {
  const f = fake(10), d = new FirstDraws(f.r, f.scene, () => f.cam);
  let n = 0;
  await d.ramp(() => { n = f.frame(new THREE.PerspectiveCamera()); });
  expect(n).toBe(10);
  const g = fake(10); new FirstDraws(g.r, g.scene, () => g.cam);
  expect(g.frame()).toBe(10);
});

it('releases the limit when a frame throws', async () => {
  const f = fake(10), d = new FirstDraws(f.r, f.scene, () => f.cam);
  await expect(d.ramp(() => { f.frame(); throw new Error('x'); })).rejects.toThrow('x');
  expect(f.frame()).toBe(10);
});

it('grows the group while frames are cheap and respects the time cap', async () => {
  const f = fake(40), d = new FirstDraws(f.r, f.scene, () => f.cam), counts: number[] = [];
  expect(await d.ramp(() => counts.push(f.frame()), 0)).toBe(0);
  await d.ramp(() => counts.push(f.frame()));
  expect(counts).toEqual([4, 12, 28, 40]);
});

it('draws the scene alone and spaces out frames during loading', async () => {
  const f = fake(10), post = { sceneOnly: false };
  let resets = 0;
  const d = new FirstDraws(f.r, f.scene, () => f.cam, FIRST_DRAWS, () => ({ post, resetCulling: () => { resets++; } }));
  const counts: number[] = [], frame = () => { expect(post.sceneOnly).toBe(true); counts.push(f.frame()); };
  d.trickle(frame); d.trickle(frame);
  expect(counts).toEqual([4]);
  expect(post.sceneOnly).toBe(false);
  await d.ramp(frame);
  expect(counts.at(-1)).toBe(10);
  expect(resets).toBe(1);
});

it('paces the water reflection and marks it for a redraw', async () => {
  const f = fake(10), rt = new THREE.WebGLRenderTarget(4, 4);
  rt.texture.name = 'water-reflection'; f.r.getRenderTarget = () => rt;
  const d = new FirstDraws(f.r, f.scene, () => f.cam), other = new THREE.PerspectiveCamera();
  let n = 0;
  d.trickle(() => { n = f.frame(other); });
  expect(n).toBe(4);
  expect(rt.texture.userData.partial).toBe(true);
});

it('holds back a material that needs a new program after a change', () => {
  const f = fake(1), d = new FirstDraws(f.r, f.scene, () => f.cam), m = f.mats[0].material;
  f.frame();
  m.needsUpdate = true;
  let n = -1;
  d.trickle(() => { (d as any).budget = 0; n = f.frame(); });
  expect(n).toBe(0);
});

it('draws views further along an opening sweep and then releases the camera', async () => {
  const f = fake(6), d = new FirstDraws(f.r, f.scene, () => f.cam);
  expect(await d.rampAhead(() => { throw new Error('no sweep'); }, () => false)).toBe(0);
  const seen = new Set<number | null>();
  let at: number | null = null, n = 0;
  await d.rampAhead(() => { seen.add(at); n = f.frame(); }, (u) => { at = u; return true; });
  expect([...seen]).toEqual(FIRST_DRAWS.ahead);
  expect([n, at]).toEqual([6, null]);
  await expect(d.rampAhead(() => { throw new Error('x'); }, (u) => { at = u; return true; })).rejects.toThrow('x');
  expect(at).toBe(null);
});

it('counts programs drawn and programs held back', async () => {
  const f = fake(10), d = new FirstDraws(f.r, f.scene, () => f.cam, { ...FIRST_DRAWS, minGroup: 4, maxGroup: 4 }), seen: unknown[] = [];
  await d.ramp(() => { f.frame(); f.frame(); seen.push(d.counts); });
  expect(seen.slice(0, 2)).toEqual([{ done: 4, waiting: 6 }, { done: 8, waiting: 2 }]);
  expect(d.counts).toEqual({ done: 10, waiting: 0 });
});

it('stops at the deadline even when its own limit is longer', async () => {
  const f = fake(10), d = new FirstDraws(f.r, f.scene, () => f.cam);
  d.deadline = performance.now() - 1;
  expect(await d.ramp(() => f.frame())).toBe(0);
  d.deadline = Infinity;
  expect(await d.ramp(() => f.frame())).toBeGreaterThan(0);
});

it('links ahead of the draw budget during ramps only', async () => {
  const f = fake(10), batch = { limit: Infinity }, seen: number[] = [];
  const d = new FirstDraws(f.r, f.scene, () => f.cam, FIRST_DRAWS, () => ({ batch }));
  d.trickle(() => { seen.push(batch.limit); f.frame(); });
  await d.ramp(() => { seen.push(batch.limit); f.frame(); });
  expect(seen.slice(0, 2)).toEqual([FIRST_DRAWS.group, FIRST_DRAWS.linkAhead]);
  expect(batch.limit).toBe(Infinity);
});

it('warms late content and repeats captures that were cut short', async () => {
  const f = fake(10), d = new FirstDraws(f.r, f.scene, () => f.cam), probe = new THREE.PerspectiveCamera();
  let done = false, tries = 0;
  expect(d.lateMs).toBe(0);
  d.loading = true;
  d.late = { ready: async () => {}, owes: () => !done };
  expect(d.lateMs).toBe(FIRST_DRAWS.lateMs + FIRST_DRAWS.chaseMs);
  await d.rampLate(() => {
    expect(d.capturesFrom(probe)).toBe(false);
    if (d.capturesFrom(f.cam)) { tries++; done = d.capture(probe, () => f.frame(probe)); }
  });
  expect(done).toBe(true);
  expect(tries).toBeGreaterThan(1);
  expect(d.lateStats.owed).toBe(false);
  expect(d.unpaced).toEqual({});
  d.endLoading();
  expect(d.lateMs).toBe(0);
});

it('bounds the late warm-up and gives up on captures that never draw', async () => {
  const f = fake(10), d = new FirstDraws(f.r, f.scene, () => f.cam, { ...FIRST_DRAWS, lateWaitMs: 10 });
  d.loading = true;
  d.late = { ready: () => new Promise(() => {}), owes: () => true };
  const views: (number | null)[] = [];
  await d.rampLate(() => f.frame(), (u) => { views.push(u); return true; });
  expect(views.slice(0, 3)).toEqual([null, 1, null]);
  expect(views.at(-1)).toBe(null);
  expect(d.lateStats.owed).toBe(true);
  d.deadline = performance.now() - 1;
  expect(await d.rampLate(() => f.frame())).toBe(0);
  expect(new FirstDraws(f.r, f.scene, () => f.cam, { ...FIRST_DRAWS, lateMs: 0 }).lateEnabled).toBe(false);
});

it('gives only the chase view extra time, and only until it is finished', async () => {
  const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const run = async (chaseMs: number, sweep = true) => {
    const f = fake(4), g = fake(4), d = new FirstDraws(f.r, f.scene, () => f.cam, { ...FIRST_DRAWS, lateMs: 1, chaseMs, minGroup: 1, maxGroup: 1, group: 1 });
    d.loading = true;
    d.late = { ready: async () => {}, owes: () => false };
    let view: number | null = null, chase = 0, other = 0;
    await d.rampLate(() => {
      nap(5);
      if (view === 1 || !sweep) chase = f.frame();
      else { other++; for (const o of g.mats) f.r.renderBufferDirect(f.cam, f.scene, o.geometry, o.material, o, null); }
    }, (u) => { view = u; return sweep; });
    return { chase, other, left: d.lateStats.left, cap: d.lateMs };
  };
  expect(await run(5000)).toEqual({ chase: 4, other: 0, left: 0, cap: 5001 });
  expect((await run(5000, false)).chase).toBe(4);
  expect((await run(0)).chase).toBeLessThan(4);
  expect((await run(12)).chase).toBeLessThan(4);
});
