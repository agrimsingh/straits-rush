import { tuning, type Pose } from '../../../sim/kart';
import { DEG, type Course, type Driver } from './course';
import type { LogEvent, Observation, Plan } from './rehearse';

export interface Check {
  name: string;
  /** Returns the time the requirement was met, or null. */
  find(o: Observation): number | null;
}

export interface Scenario {
  id: string;
  about: string;
  /** Candidate plans, best first. Plans are rebuilt per rehearsal. */
  plans(c: Course): Generator<Plan> | Plan[];
  checks: Check[];
  /** Nice to have: preferred among passing plans. */
  prefer?: Check[];
  /** Index of the check whose time anchors the still, and an offset in seconds. */
  still: [number, number];
}

export const ev = (name: string, pred: (e: LogEvent) => boolean, nth = 0): Check => ({ name, find: (o) => o.events.filter(pred)[nth]?.t ?? null });
export const after = (name: string, first: Check, pred: (e: LogEvent) => boolean, gap = 0): Check => ({
  name,
  find(o) {
    const t = first.find(o);
    return t === null ? null : (o.events.find((e) => e.t >= t + gap && pred(e))?.t ?? null);
  },
});
export const is = (type: string, source?: string) => (e: LogEvent) => e.type === type && (!source || e.source === source);
export const clean: Check[] = [{ name: 'no recovery', find: (o) => (o.events.some(is('recoverStart')) ? null : 0) }];
export const cleanish: Check[] = [...clean, { name: 'no wall hits', find: (o) => (o.events.some(is('wall')) ? null : 0) }];
export const top = () => tuning.speed.topSpeed;
export const solo = (where: string, duration: number, pose: Pose, speed: number, drive: Driver): Plan => ({ where, duration, karts: [{ pose, speed, drive }] });

/** A straight, solid stretch long enough for two-kart work. */
export function straights(c: Course, len = 180): { id: string; s: number }[] {
  const ok = (s: number) => {
    for (let d = 0; d <= len; d += 10) {
      const q = c.sample(s + d);
      if (!q.solid || q.halfWidth < 6 || q.ramp || q.surface === 'water') return false;
    }
    return Math.abs(c.turn(s, len)) < 10 * DEG && !c.track.layout.ramps.some((r) => {
      const d = c.delta(s, c.probe(r).s);
      return d > -20 && d < len + 20;
    });
  };
  const out = c.features('start').map((f) => ({ id: f.id, s: f.s0 + 10 })).filter((x) => ok(x.s));
  for (let s = 0; s < c.length && out.length < 3; s += 60) if (ok(s)) out.push({ id: `s=${s}`, s });
  return out;
}
