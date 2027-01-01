import type { GameSystem } from '../../core/world-types';
import { PHONE_ORDER } from '../core/services';
import { lookOf } from './service';

export default function phoneLookSystem(): GameSystem {
  return {
    id: 'phone-look',
    slot: 'lighting',
    order: PHONE_ORDER.look,
    inSandbox: true,
    replaces: ['sky', 'lighting', 'water', 'post', 'weather', 'materials'],
    enabled: (ctx) => !!lookOf(ctx),
    init(ctx) { lookOf(ctx)!.install(); },
    onRaceStart(race, ctx) { return lookOf(ctx)!.begin(race.track.def.id, race); },
    update(f, ctx) { lookOf(ctx)!.update(f.time); },
    onRaceEnd(_race, ctx) { lookOf(ctx)!.end(); },
  };
}
