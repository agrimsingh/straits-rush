import * as THREE from 'three';
import { expect, it } from 'vitest';
import { EventBus } from '../../../core/events';
import { DefaultMaterials } from '../../../core/materials';
import { parseParams } from '../../../core/params';
import { QUALITY_PRESETS } from '../../../core/quality';
import type { FrameInfo, LandmarkModule, WorldContext, WorldLayer } from '../../../core/world-types';
import { LandmarkManager } from '../landmarks';
import { TileStreamer } from '../streamer';
import { buildingsNear, PLAY_SETTLE, settleForPlay, wantsPlaySettle } from './playSettle';

function setup() {
  const svc = new Map<string, any>();
  const ctx = { camera: new THREE.PerspectiveCamera(), quality: structuredClone(QUALITY_PRESETS.high), materials: new DefaultMaterials(), events: new EventBus(), cityRoot: new THREE.Group(), inCity: true, race: {}, params: parseParams(''), services: { provide: (k: string, v: any) => svc.set(k, v), get: (k: string) => svc.get(k) } } as unknown as WorldContext;
  const frame = { dt: 0, time: 0, frame: 0, alpha: 1, focus: new THREE.Vector3(10, 0, 10) } as FrameInfo;
  return { ctx, frame };
}
const mark = (id: string, x: number, build: () => Promise<THREE.Object3D>) => ({ id, name: id, origin: { x, y: 0, z: 0 }, radius: 10, height: 20, footprint: [], build }) as unknown as LandmarkModule;

it('keeps the full wait for capture and benchmarks', () => {
  const on = (q: string) => wantsPlaySettle({ params: parseParams(q) } as WorldContext);
  expect(on('?playSettle=1')).toBe(true);
  for (const q of ['', '?playSettle=1&manual=1', '?playSettle=1&capture=1', '?playSettle=1&perf=bench', '?playSettle=0']) expect(on(q)).toBe(false);
});

it('returns once nearby tiles and landmarks are ready', async () => {
  const { ctx, frame } = setup();
  const streamer = new TileStreamer({ builders: {} }).attach(ctx);
  streamer.setActive(true);
  let open = () => {};
  const gate = new Promise<void>((r) => (open = r));
  await streamer.addLayer({ id: 'L', lodDistances: [900], build: async (_c, t) => { if (Math.abs(t.tx) > 2 || Math.abs(t.tz) > 2) await gate; return new THREE.Group(); } } as WorldLayer);
  const landmarks = new LandmarkManager([mark('near', 100, async () => new THREE.Group()), mark('far', 3000, async () => { await gate; return new THREE.Group(); })]);
  landmarks.ctx = ctx; landmarks.root.visible = true;
  const step = (dt: number) => { frame.dt = dt; frame.frame++; streamer.update(frame); landmarks.update(frame); };
  step(0);
  const t0 = Date.now();
  await settleForPlay({ ctx, frame, streamer, landmarks, tracked: new Set([gate]), step }, 8000, { ...PLAY_SETTLE, graceMs: 50 });
  expect(Date.now() - t0).toBeLessThan(4000);
  expect(landmarks.loaded).toEqual(['near']);
  expect(streamer.tiles().filter((t) => t.dist < 300).every((t) => t.lod === 0)).toBe(true);
  expect(streamer.stats().pending).toBeGreaterThan(0);
  open();
  await Promise.all([streamer.settle(5000), landmarks.settle(ctx.camera.position)]);
  expect(streamer.stats().pending).toBe(0);
  expect(landmarks.loaded).toContain('far');
  streamer.dispose();
});

it('waits for nearby building cells only', () => {
  const cell = (x: number, lod: number) => ({ x, z: 0, lod, want: 0, busy: false, stale: false });
  const rt = (c: ReturnType<typeof cell>) => ({ cells: new Map([['a', c]]), stats: { pending: 1 } });
  expect(buildingsNear(rt(cell(0, -1)), { x: 0, z: 0 }, 300)).toBe(false);
  expect(buildingsNear(rt(cell(1024, -1)), { x: 0, z: 0 }, 300)).toBe(true);
  expect(buildingsNear(rt(cell(0, 0)), { x: 0, z: 0 }, 300)).toBe(true);
});
