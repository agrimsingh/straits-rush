import type { SimApi } from '../../sim';
import type { BoostSource as CoreSource, DriftLevel, KartState as CoreKart } from '../../types';
import { boostMultFor } from '../kart';
import type { Tuning } from '../tuning';
import type { BoostSource, KartEvent, KartState, Vec3 } from '../types';

export function toCoreSource(s: BoostSource): CoreSource {
  switch (s) {
    case 'drift': case 'pad': case 'item': case 'trick': return s;
    case 'launch': return 'start';
    case 'coin': return 'coins';
    case 'draft': return 'slipstream';
    case 'none': case 'glide': case 'rail': case 'wall': return 'other';
    default: { const never: never = s; return never; }
  }
}

export function fromCoreSource(s: CoreSource): BoostSource {
  switch (s) {
    case 'drift': case 'pad': case 'item': case 'trick': return s;
    case 'start': return 'launch';
    case 'coins': return 'coin';
    case 'slipstream': return 'draft';
    default: return 'glide';
  }
}

export const multForPower = (s: BoostSource, power: number, t: Tuning) => 1 + (boostMultFor(s, t) - 1) * power;
export function powerOf(k: KartState, t: Tuning): number {
  if (k.boostSource === 'none') return 1;
  const excess = (boostMultFor(k.boostSource, t) - 1) * k.cls.boostGain;
  return excess > 1e-6 ? (k.boostMult - 1) / excess : 1;
}

export interface EventInfo {
  airTime: number;
  wallN: Vec3;
  attachment: string;
}

/** 'coin', 'surface', 'recoverStart', 'knocked' and 'draftStart' are handled by the controller. */
export function translate(e: KartEvent, c: CoreKart, k: KartState, sim: SimApi, t: Tuning, i: EventInfo): void {
  const kart = c.id;
  switch (e.type) {
    case 'go': case 'coin': case 'surface': case 'recoverStart': case 'knocked': case 'draftStart': return;
    case 'launch': return sim.emit('rocketStart', { kart, quality: e.value >= 0.7 ? 'perfect' : 'good' });
    case 'stall': return sim.emit('rocketStart', { kart, quality: 'burnout' });
    case 'hop': return sim.emit('hop', { kart });
    case 'driftStart': return sim.emit('driftStart', { kart, dir: k.driftDir === -1 ? -1 : 1 });
    case 'chargeLevel': return sim.emit('driftLevel', { kart, level: e.level as DriftLevel });
    case 'driftEnd': return sim.emit('driftEnd', { kart, level: e.level as DriftLevel });
    case 'boostStart': {
      const b = { kart, source: toCoreSource(e.source), duration: e.value, power: powerOf(k, t) };
      return sim.emit('boost', e.level ? { ...b, level: e.level as DriftLevel } : b);
    }
    case 'boostEnd': return sim.emit('boostEnd', { kart });
    case 'takeoff': return sim.emit('takeoff', { kart });
    case 'land': return sim.emit('land', { kart, impact: e.value, surface: c.surface, airTime: i.airTime });
    case 'trick': return sim.emit('trick', { kart });
    case 'wall': return sim.emit('wallHit', { kart, impact: e.value, normal: { ...i.wallN } });
    case 'bump': return sim.emit('bump', { kart, other: e.level, impact: e.value });
    case 'respawn': return sim.emit('respawn', { kart, pos: { ...e.pos } });
    case 'glideStart': return sim.emit('glideStart', i.attachment ? { kart, zone: i.attachment } : { kart });
    case 'glideEnd': return sim.emit('glideEnd', { kart });
    case 'railStart': return sim.emit('railStart', { kart, rail: i.attachment });
    case 'railEnd': return sim.emit('railEnd', { kart, rail: i.attachment });
    case 'wallRideStart': return sim.emit('wallRideStart', { kart, zone: i.attachment });
    case 'wallRideEnd': return sim.emit('wallRideEnd', { kart, zone: i.attachment });
    default:
      // Emitted by move modules that may land later.
      if ((e.type as string) === 'splash') sim.emit('splash', { kart, impact: e.value });
  }
}
