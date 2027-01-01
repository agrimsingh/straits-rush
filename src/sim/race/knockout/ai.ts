// Knockout sense layered over the ordinary AI: fight for a seat, play safe once comfortable.
import { makeAiFactory } from '../../ai';
import { ITEM_BY_ID } from '../../items/catalog';
import { createTactics } from '../../ai/tactics';
import { clamp } from '../../ai/tactics/tuning';
import type { AiFactory, Persona, SkillProfile } from '../../ai/types';
import { SIM_DT } from '../kart';
import type { Race, Racer } from '../types';
import T from './tuning.json';

const A = T.ai;

/** What the AI needs to know about its own situation. */
export interface SeatView {
  /** Seconds until this racer reaches the next gate, Infinity once through or on the final leg. */
  eta: number;
  /** Seconds of cushion over the first racer outside the seats; negative when outside. */
  margin: number;
}

export interface KnockoutSense { seat(id: number): SeatView; locked(id: number): boolean }

/** 0..1 urgency to gain places and 0..1 comfort. */
export function stance(v: SeatView): { fight: number; calm: number } {
  if (!(v.eta < A.window)) return { fight: 0, calm: 0 };
  const near = clamp((A.window - v.eta) / (A.window - A.full), 0, 1);
  return { fight: near * clamp(1 - v.margin / A.danger, 0, 1), calm: near * clamp((v.margin - A.danger) / (A.comfort - A.danger), 0, 1) };
}

export function knockoutAi(sense: KnockoutSense): AiFactory {
  return makeAiFactory({
    tactics(race, nav) {
      const base = createTactics(race, nav), n = race.racers.length;
      const extra = new Float64Array(n), fight = new Float64Array(n), calm = new Float64Array(n);
      const moods: { p: Persona; b: Persona }[] = [];
      race.deadline = (r: Racer) => {
        const v = sense.seat(r.id);
        return v.margin < A.spend ? v.eta : Infinity;
      };
      let seen = -1;
      return {
        update(r: Race) {
          base.update(r);
          if (r.tick === seen || r.phase === 'countdown') return;
          seen = r.tick;
          for (let i = 0; i < n; i++) {
            const s = stance(sense.seat(i));
            fight[i] = s.fight; calm[i] = s.calm;
            const goal = r.config.pacing === false ? 0 : A.push * s.fight - A.ease * s.calm;
            extra[i] += clamp(goal - extra[i], -A.slew * SIM_DT, A.slew * SIM_DT);
            const m = moods[i];
            if (m) {
              m.p.risk = clamp(m.b.risk + A.riskUp * s.fight - A.riskDown * s.calm, 0, 1);
              m.p.aggression = clamp(m.b.aggression + A.riskUp * s.fight, 0, 1);
              m.p.patience = clamp(m.b.patience - A.riskUp * s.fight + A.riskDown * s.calm, 0, 1);
            }
          }
        },
        paceAdjust: (id) => base.paceAdjust(id) + extra[id],
        create(r, me, persona) {
          const p = { ...persona };
          moods[me.id] = { p, b: persona };
          const t = base.create(r, me, p), sk = {} as SkillProfile;
          return {
            decide(rr, m, view, skill) {
              const f = fight[m.id], c = calm[m.id];
              let use = skill;
              if (f > 0 || c > 0) {
                use = Object.assign(sk, skill);
                use.shortcut = clamp(skill.shortcut + A.riskUp * f - A.riskDown * c, 0, 1);
                use.minSuccess = clamp(skill.minSuccess - 0.1 * f + 0.1 * c, 0.6, 0.99);
                use.maxHold = skill.maxHold * (1 - 0.5 * f);
              }
              const plan = t.decide(rr, m, view, use);
              if (plan.useItem && sense.locked(m.id)) {
                const id = rr.items.racers[m.id].slots[0].id;
                if (id && ITEM_BY_ID[id]?.role === 'leader_attack') plan.useItem = false;
              }
              return plan;
            },
            debug: () => ({ ...t.debug?.(), fight: +fight[me.id].toFixed(2), calm: +calm[me.id].toFixed(2) }),
          };
        },
      };
    },
  });
}
