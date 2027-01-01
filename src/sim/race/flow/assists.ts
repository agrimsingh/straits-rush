// Optional player assists owned by race flow: automatic item use and a wider launch window.
import { ITEM_BY_ID } from '../../items/catalog';
import { SIM_DT, type Tuning } from '../kart';
import type { Race, RaceAssists, Racer, RacerInput } from '../types';
import FLOW from './tuning.json';

const A = FLOW.assists;

type Launch = Tuning['launch'] & { perfectFrom?: number };

/** Map a throttle lead from the widened window onto the normal one, without stalls. */
export function wideLead(lead: number, l: Launch): number {
  if (lead < 0) return lead;
  const extra = ((l.earliest - l.latest) * (A.wideScale - 1)) / 2;
  if (lead < l.latest - extra) return -1;
  if (l.perfectFrom !== undefined) {
    // Hold-based launch: more hold is always better until the stall limit.
    const span = l.ideal - l.latest, hold = l.latest + ((lead - (l.latest - extra)) * span) / (span + 2 * extra);
    return Math.min(l.ideal, hold);
  }
  if (lead > l.earliest + extra) return -1;
  // Stay just inside so the ends of the wide window still score.
  return l.ideal + ((lead - l.ideal) * 0.98) / A.wideScale;
}

interface Auto { held: number; idle: number; manual: number; pressed: boolean }

export class Assists {
  private auto: (Auto | null)[];
  private wide: boolean[];
  constructor(private race: Race) {
    this.auto = race.racers.map(() => null);
    this.wide = race.racers.map(() => false);
    for (const r of race.racers) {
      const base = r.entrant.controller === 'human' ? race.config.assists : undefined, own = r.entrant.assists;
      if (base || own) this.set(r.id, { ...base, ...own });
    }
  }

  get(id: number): RaceAssists { return { autoItems: !!this.auto[id], wideStart: this.wide[id] }; }

  set(id: number, a: RaceAssists) {
    // Clock-run records do not mark these assists yet.
    if (id < 0 || id >= this.wide.length || this.race.mode === 'clock_run') return;
    if (a.autoItems !== undefined) this.auto[id] = a.autoItems ? this.auto[id] ?? { held: 0, idle: 0, manual: 0, pressed: false } : null;
    if (a.wideStart !== undefined) this.wide[id] = !!a.wideStart;
  }

  isWide(id: number) { return this.wide[id]; }

  /** Add an automatic press to `inp` when the held item has a sensible use. */
  items(r: Racer, inp: RacerInput) {
    const a = this.auto[r.id];
    if (!a) return;
    if (inp.useItem) { a.manual = A.manualYield; a.held = 0; a.pressed = false; return; }
    if (a.manual > 0) { a.manual -= SIM_DT; return; }
    const it = this.race.items.racers[r.id], slot = it?.slots[0];
    if (a.pressed) { a.pressed = false; a.held = A.delay - A.repeat; a.idle = 0; return; }
    if (!slot?.id || slot.roll > 0 || r.finished || r.out) { a.held = a.idle = 0; return; }
    a.held += SIM_DT; a.idle += SIM_DT;
    if (a.held < A.delay) return;
    const k = r.kart;
    if (k.mode !== 'ground') return;
    const d = ITEM_BY_ID[slot.id];
    if (!d) return;
    const stale = a.idle > (it.slots[1].id ? A.staleFull : A.stale);
    const race = this.race;
    /** Gap in metres to the racer one place ahead (+) or behind (-). */
    const gap = (dir: 1 | -1) => {
      const o = race.racers[race.order[r.place - 1 - dir]];
      return o && !o.out && !o.finished ? Math.abs(o.dist - r.dist) : Infinity;
    };
    const threat = it.threats.length > 0 && it.threats[0].eta < A.threat;
    // Keep a guarding item behind the kart while danger closes from the rear.
    if (d.guards && threat && Math.abs(it.threats[0].bearing) > Math.PI / 2) return;
    let fire: boolean;
    switch (d.role) {
      case 'boost': fire = k.boostTime <= 0 && Math.abs(k.steer) < A.steer && (stale || this.straight(r) || race.totalDist - r.dist < A.closing); break;
      case 'economy': case 'invincibility': case 'leader_attack': fire = true; break;
      case 'homing_projectile': case 'area_blast': case 'tether':
        if (gap(1) < d.range * A.reach) fire = true;
        else if (d.role === 'homing_projectile' && r.place === 1 && gap(-1) < A.trail) { fire = true; inp.itemAim = -1; }
        else fire = stale;
        break;
      case 'straight_projectile':
        if (gap(1) < d.range * A.reach && this.straight(r)) fire = true;
        else if (gap(-1) < A.trail) { fire = true; inp.itemAim = -1; }
        else fire = stale;
        break;
      case 'trap': fire = gap(-1) < d.range || stale; break;
      case 'defense': fire = threat || (stale && Math.min(gap(1), gap(-1)) < d.range * 2); break;
      default: { const never: never = d.role; void never; fire = stale; }
    }
    if (!fire) return;
    inp.useItem = true;
    a.pressed = true;
  }

  private straight(r: Racer): boolean {
    const { course } = this.race;
    for (let d = 0; d <= A.look; d += 10) if (Math.abs(course.sampleAt(r.loc.route, r.loc.s + d).curvature) > A.bend) return false;
    return true;
  }
}
