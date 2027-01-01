import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { WorldContext } from '../../../core/world-types';
import { BODY, CLIP, CrowdBuffer, FLAG, styleIndex, type CrowdRenderer, type CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import { withTrialFans } from '../index';
import { wrapTrial2, type Trial2Assets } from './crowd';
import { floodZone, HOST_FAN_UID, isRace, isSpectator, validManifest, type Manifest, type ViewInfo } from './select';

const view = (yaw: number): ViewInfo => ({ yaw, r: [0, 0, 8, 16], o: [4, 16], sh: [0, 1.3], h: 1.7, arms: [[-0.2, 0.8, 0], [0.2, 0.8, 0]], hand: [0, 1] });
const man: Manifest = {
  version: 2, size: [64, 64], ppm: 10, depth: [-0.5, 0.5],
  people: [{ id: 'a', kind: 'stand', senior: false, sex: 'f', calm: 'watch', hot: 'cheer', n: 2, v: 0 }, { id: 'b', kind: 'sit', senior: false, sex: 'm', calm: 'watch', hot: 'cheer', n: 2, v: 4 }],
  views: [0, 45, 0, 45, 0, 45, 0, 45].map(view),
};
const atlas = () => ({ tex: new THREE.DataTexture(new Uint8Array(32 * 32 * 4), 32, 32), bytes: 10, format: 'rgba8' });
const assets = (): Promise<Trial2Assets> => Promise.resolve({ man, roster: 0, A_: atlas(), R_: atlas(), bytes: 10 });

const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500);
camera.position.set(0, 2, 0); camera.updateMatrixWorld();
const frame = (o: Partial<CrowdRenderFrame> = {}): CrowdRenderFrame => ({ time: 1, dt: 0.016, camera, budget: 1, rain: 0, indoor: 0, race: true, ...o });

function crowd() {
  const b = new CrowdBuffer(6);
  b.zones = [{ indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 }, { indoor: 0, skyVis: 0.7, r: 0.2, g: 0.2, b: 0.2 }, { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 }];
  const add = (uid: number, style: string, zone: number) => { const i = b.add(uid, 7 + uid); b.style[i] = styleIndex(style); b.zone[i] = zone; b.z[i] = -10; b.clip[i] = CLIP.watch; return i; };
  add(HOST_FAN_UID, 'tourist', 2); // host spectator
  add(5, 'spectator', 0);          // small authored group
  add(6, 'tourist', 0);            // passer-by
  add(7, 'tourist', 1);            // lit outdoor group
  add(HOST_FAN_UID + 1, 'staff', 2);
  b.body[add(HOST_FAN_UID + 2, 'family', 2)] = BODY.child;
  return b;
}
function stock() {
  const seen: number[][] = [];
  const r: CrowdRenderer & { debug: { forceLod: number; detail: () => { cpuMs: number } } } = {
    object: new THREE.Group(), debug: { forceLod: -1, detail: () => ({ cpuMs: 0 }) },
    update: (b) => { seen.push(Array.from(b.fade.subarray(0, b.count))); },
    setQuality: () => {}, stats: () => ({ visible: 0, draws: 0, triangles: 0, perLod: [0, 0, 0, 0] }), dispose: () => {},
  };
  return { r, seen };
}
const ctx = { quality: { level: 1, shadows: true }, race: {} } as unknown as WorldContext;
const who = (b: CrowdBuffer) => Array.from({ length: b.count }, (_, i) => isSpectator(b, i, floodZone(b)));

describe('shipping relief spectators', () => {
  it('keys race mode off frame.race when present', () => {
    expect(isRace(frame({ race: true, budget: 1 }))).toBe(true);
    expect(isRace(frame({ race: false, budget: 0.9 }))).toBe(false);
    expect(isRace(frame({ race: undefined, budget: 0.9 }))).toBe(true);
    expect(isRace(frame({ race: undefined, budget: 1 }))).toBe(false);
  });

  it('finds spectators with or without a light zone', () => {
    const b = crowd();
    expect(who(b)).toEqual([true, true, false, false, false, true]);
    b.zone[0] = 0;
    expect(who(b)[0]).toBe(true);
    b.zones.splice(2, 0, { indoor: 0.01, skyVis: 1, r: 0, g: 0, b: 0 });
    b.zone[0] = 2; // guest at a prop
    expect(who(b)[0]).toBe(false);
    b.flags[2] = FLAG.frontRow;
    expect(who(b)[2]).toBe(true);
  });

  it('rejects broken manifests', () => {
    expect(validManifest(man)).toBe(true);
    expect(validManifest({ ...man, views: man.views.slice(1) })).toBe(false);
    expect(validManifest({ ...man, views: [{ ...view(0), arms: [] }, ...man.views] })).toBe(false);
    expect(validManifest({} as Manifest)).toBe(false);
  });

  it('replaces spectators only during a race and restores fades', async () => {
    const { r, seen } = stock(), b = crowd();
    const w = (await wrapTrial2(ctx, r, 6, assets()))!;
    w.update(b, frame({ race: false }));
    expect(seen[0]).toEqual([1, 1, 1, 1, 1, 1]);
    w.update(b, frame());
    expect(seen[1]).toEqual([0, 0, 1, 1, 1, 0]); // the child slot is drawn as a stand-in
    expect(b.fade[0]).toBe(1);
    expect(w.stats().visible).toBe(3);
    (w as typeof r).debug.forceLod = 2;
    expect(r.debug.forceLod).toBe(2);
    expect((w as typeof r).debug.detail()).toMatchObject({ trialFigures: 3, trialKids: 1 });
    w.dispose();
  });

  it('draws every distant spectator of a full buffer', async () => {
    const b = new CrowdBuffer(6);
    for (let k = 0; k < 6; k++) { const i = b.add(k + 1, k); b.style[i] = styleIndex('spectator'); b.z[i] = -100; b.x[i] = k; }
    const w = (await wrapTrial2(ctx, stock().r, 6, assets()))!;
    w.update(b, frame());
    expect(w.stats().visible).toBe(6);
    w.dispose();
  });

  it('falls back to the stock crowd', async () => {
    const { r, seen } = stock(), b = crowd();
    expect(await wrapTrial2(ctx, r, 6, Promise.resolve(null))).toBe(null);
    expect(await withTrialFans(ctx, r, 6)).toBe(r);
    const w = (await wrapTrial2(ctx, r, 6, assets()))!;
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    w.update(b, frame({ camera: null as unknown as THREE.PerspectiveCamera }));
    w.update(b, frame());
    spy.mockRestore();
    expect(seen).toEqual([[1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1]]);
    w.dispose();
  });
});
