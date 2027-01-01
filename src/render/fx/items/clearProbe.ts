/** Measures what the item effects spend on each hit and blast. Used by tests and tools. */
import * as THREE from 'three';
import { createEnv } from '../../../core/env';
import { QUALITY_PRESETS, type QualityTier } from '../../../core/quality';
import { Assets } from '../../../world/engine/assets';
import { BasicItemFeed, ITEM_KIND, type ItemEnt, type ItemTier } from '../../../vehicles/core/items';
import { createVehicle } from '../../../vehicles/core/vehicle';
import { FxHost } from '../core/host';
import { releaseFx, useFx, type FxKit } from '../lib';
import { forceClearFx } from './clearFx';

export interface Cost { peak: number; particles: number; fill: number; segments: number; ms: number; draws: number }

const ent = (id: number, item: string, o: Partial<ItemEnt> = {}): ItemEnt => ({
  id, item, kind: ITEM_KIND[item], phase: 'fly', owner: 0, target: 1, pos: { x: 0, y: 0.5, z: -11 }, vel: { x: 0, y: 0, z: -40 }, heading: 0,
  radius: 1, age: 0, life: 5, phaseT: 0.5, landing: null, anchor: null, bounces: 0, ...o,
});

/** Area of every drawn quad in square metres, a stand-in for fill cost. */
function area(kit: FxKit) {
  let sum = 0;
  for (const b of [kit.lit, kit.glow]) {
    const g = (b as unknown as { gpu: Float32Array }).gpu;
    for (let i = 0; i < b.drawn; i++) {
      const q = i * 24, s = g[q + 3], mode = g[q + 7] & 3, len = mode === 1 || mode === 2 ? Math.hypot(g[q + 4], g[q + 5], g[q + 6]) : 0;
      sum += s * g[q + 15] * (s + len);
    }
  }
  const r = [kit.trails, kit.decals];
  for (const b of r) {
    const d = (b as unknown as { data: Float32Array }).data;
    for (let i = 0; i < b.drawn; i++) {
      const q = i * 76, w = d[q + 6] || Math.hypot(d[q + 3], d[q + 4], d[q + 5]);
      sum += 2 * w * Math.hypot(d[q + 38] - d[q], d[q + 39] - d[q + 1], d[q + 40] - d[q + 2]);
    }
  }
  return sum;
}

export async function rig(tier: QualityTier, clear: boolean, race: unknown = null) {
  const quality = QUALITY_PRESETS[tier], env = createEnv();
  const vehicles = await Promise.all([0, 1].map((i) => createVehicle({ renderer: null, assets: new Assets(), quality, env, studio: false }, { racerId: null, kartId: 'proxy', seed: i })));
  vehicles[1].root.position.set(0, 0, -12); vehicles[1].root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 2, 5); camera.lookAt(0, 0.5, 0); camera.updateMatrixWorld();
  const feed = new BasicItemFeed(2);
  forceClearFx(clear);
  const host = new FxHost({ root: new THREE.Group(), camera, renderer: null as never, env, quality, density: quality.density.fx, vehicles, focus: 0, race: race as never, items: feed, groundAt: () => 0 }, ['items']);
  forceClearFx(null);
  const kit = useFx(host.world);
  let t = 0;
  const step = () => { t += 1 / 60; host.update(1 / 60, t); host.lateUpdate(1 / 60, t); };
  const run = (sec: number) => { for (let i = 0; i < Math.ceil(sec * 60); i++) step(); };
  run(0.1);
  return { feed, kit, host, vehicles, step, run, done: () => { releaseFx(kit); host.dispose(); } };
}
export type Rig = Awaited<ReturnType<typeof rig>>;
export { ent as probeEnt };

const AT = { x: 0, y: 0, z: -12 };
const hitCase = (item: string, tier: ItemTier, racer = 1) => (r: Rig) => {
  const pos = racer ? AT : { x: 0, y: 0, z: 0 };
  r.feed.emit({ type: 'hit', racer, target: 1 - racer, item, pos, tier, value: 2 });
  return () => {};
};

export const CASES: Record<string, (r: Rig) => (t: number) => void> = {
  nudge: hitCase('tow_line', 'light'),
  spin: hitCase('durian_trap', 'medium'),
  crash: hitCase('takraw_ball', 'heavy'),
  kite: hitCase('homing_kite', 'heavy'),
  player: hitCase('homing_kite', 'heavy', 0),
  fuse: (r) => {
    const e = ent(1, 'ice_kacang', { phase: 'lob', pos: { x: 0, y: 0.5, z: -14 }, vel: { x: 0, y: 0, z: 0 }, inner: 3.5, reach: 6, landing: { x: 0, y: 0, z: -14 } });
    r.feed.entities.push(e); r.step(); e.phase = 'windup';
    return (t) => { e.phaseT = Math.min(1, t / 2); if (t > 2) r.feed.entities.length = 0; };
  },
  ice: (r) => {
    r.feed.entities.push(ent(2, 'ice_kacang', { kind: 'burst', phase: 'strike', pos: { x: 1, y: 0, z: -13 }, radius: 6, inner: 3.5 }));
    hitCase('ice_kacang', 'medium')(r);
    return (t) => { if (t > 0.6) r.feed.entities.length = 0; };
  },
  windup: (r) => {
    const e = ent(3, 'sky_toll', { phase: 'track', pos: { x: 0, y: 6, z: -12 }, landing: { ...AT }, radius: 3 });
    r.feed.entities.push(e); r.step(); e.phase = 'windup';
    return (t) => { e.phaseT = Math.min(1, t / 2); if (t > 2) r.feed.entities.length = 0; };
  },
  slam: (r) => {
    r.feed.entities.push(ent(4, 'sky_toll', { kind: 'burst', phase: 'strike', pos: { ...AT }, radius: 4, inner: 0 }));
    hitCase('sky_toll', 'severe')(r);
    return (t) => { if (t > 0.6) r.feed.entities.length = 0; };
  },
};

/** Totals over `sec` seconds: particle-seconds and square-metre-seconds of fill. */
export function measure(r: Rig, name: string, sec = 3.5): Cost {
  const tick = CASES[name](r), c: Cost = { peak: 0, particles: 0, fill: 0, segments: 0, ms: 0, draws: 0 };
  for (let i = 0; i < sec * 60; i++) {
    tick(i / 60);
    const t0 = performance.now(); r.step(); c.ms += performance.now() - t0;
    const s = r.kit.stats(), n = s.glow + s.lit;
    c.peak = Math.max(c.peak, n); c.particles += n / 60; c.fill += area(r.kit) / 60; c.segments += s.ribbonSegments / 60; c.draws = Math.max(c.draws, s.draws);
  }
  r.feed.entities.length = 0; r.run(2);
  return c;
}
