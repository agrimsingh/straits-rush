// Connects the feel layer to the engine's race session.
import { tuning } from '../../sim/kart/tuning';
import type { TimedSimEvent } from '../../sim/events';
import type { KartState as SimKart } from '../../sim/types';
import type { ChaseCamera, ChaseCameraOptions } from '../types';
import { FeelCamera, type FeelSettings } from './index';

/** Wraps `base` and feeds it directional impacts straight from the sim. */
export function hostFeel(base: ChaseCamera, opts: ChaseCameraOptions): FeelCamera {
  const cam = new FeelCamera(base, opts);
  cam.hostImpacts = true;
  return cam;
}

export function feelEvent(cam: FeelCamera, e: TimedSimEvent, focus: number, karts: readonly SimKart[]): void {
  if (e.type === 'rocketStart') {
    if (e.kart === focus && e.quality !== 'burnout') cam.launch(e.quality === 'perfect' ? 1 : 0.5);
    return;
  }
  if (e.type !== 'wallHit' && e.type !== 'bump' && e.type !== 'hit') return;
  const me = karts[focus];
  if (!me) return;
  const away = (other: number | undefined) => {
    const o = other === undefined ? undefined : karts[other];
    return o && o !== me ? [me.pos.x - o.pos.x, me.pos.z - o.pos.z] : [0, 0];
  };
  if (e.type === 'bump') {
    if (e.kart !== focus && e.other !== focus) return;
    const [x, z] = away(e.kart === focus ? e.other : e.kart);
    cam.impact('bump', e.impact, x, z);
    return;
  }
  if (e.kart !== focus) return;
  if (e.type === 'wallHit') {
    cam.impact('wall', e.impact, e.normal?.x ?? 0, e.normal?.z ?? 0);
    return;
  }
  if (e.blocked) return;
  const [x, z] = away(e.by);
  if (e.kind === 'bump') cam.impact('bump', tuning.camera.shakeBumpRef, x, z);
  else cam.impact('hit', 1, x, z, e.kind !== 'spinout');
}

export function feelFrame(cam: FeelCamera, k: SimKart | undefined, settings: FeelSettings | undefined): void {
  cam.surface = k?.surface ?? '';
  cam.carried = !!k && ((k.ext?.track?.tr ?? -1) >= 0 || k.mods?.gravity === 0);
  cam.settings = settings;
}
