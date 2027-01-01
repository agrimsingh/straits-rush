// Racecraft and item-use brain for AI racers.
import { SIM_HZ } from '../../race/kart';
import type { Race } from '../../race/types';
import type { AiNav, TacticsTeam } from '../types';
import { Brain } from './brain';
import { createCtx, updateCtx, type TacticsLog, type TacticsOptions } from './context';
import { ItemBrain } from './items';
import { LaneBrain } from './lanes';
import { Director } from './pacing';
import { RouteBrain } from './routes';
import { TACTICS_TUNING as T } from './tuning';

export { personaFor, archetypeOf } from './persona';
export { TACTICS_TUNING } from './tuning';
export type { TacticsOptions, TacticsLog, UseReason, UseRecord, RouteRecord } from './context';
export type { HazardSource, TacticsHazard } from './hazards';

export interface RecordableTacticsTeam extends TacticsTeam {
  /** Start recording item uses and route choices. */
  record(): TacticsLog;
}

export function createTactics(race: Race, nav: AiNav, opts: TacticsOptions = {}): RecordableTacticsTeam {
  const ctx = createCtx(race, nav, opts);
  const director = new Director(ctx);
  let seen = -1;
  const update = () => {
    if (race.tick === seen) return;
    seen = race.tick;
    if (race.phase === 'countdown') return;
    updateCtx(ctx);
    if (race.tick % T.directorPeriod === 0) director.update();
  };
  const period = Math.max(1, Math.round(T.period * (SIM_HZ / 120)));
  return {
    update,
    paceAdjust: (id) => director.get(id),
    record: () => (ctx.log ??= { uses: [], routes: [] }),
    create(_race, racer, persona) {
      const b = new Brain(ctx, racer, persona);
      b.lanes = new LaneBrain(b);
      b.items = new ItemBrain(b);
      b.routes = new RouteBrain(b);
      let first = true, lastRoute = -1, wasBusy = false;
      return {
        decide(race, me, view, skill) {
          update();
          ctx.seenTick[me.id] = race.tick;
          ctx.busy[me.id] = view.busy ? 1 : 0;
          const slot = (race.tick + me.id) % period;
          const changed = first || view.route !== lastRoute || view.busy !== wasBusy;
          if (changed || slot === 0 || slot === period >> 1) b.sync(me, view, skill);
          else {
            b.me = me; b.view = view; b.skill = skill;
            if (view.route === me.loc.route) b.loc = me.loc;
          }
          b.routes.check();
          if (changed || slot === 0) b.lanes.update();
          if (first || slot === period >> 1) b.routes.update();
          b.items.tick(changed || slot === period >> 1);
          b.lanes.emit();
          first = false;
          lastRoute = view.route;
          wasBusy = view.busy;
          return b.plan;
        },
        debug() {
          return {
            mode: b.lanes.mode, offset: +b.plan.offset.toFixed(2), urgency: b.plan.urgency,
            maxSpeed: Number.isFinite(b.plan.maxSpeed) ? +b.plan.maxSpeed.toFixed(1) : null,
            pass: b.lanes.passId, draft: b.lanes.draftId, route: b.plan.route,
            lastUse: b.items.last, uses: b.items.uses, pace: +director.get(b.me.id).toFixed(2),
          };
        },
      };
    },
  };
}
