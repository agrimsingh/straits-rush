import { makeLoc, type CourseLoc, type Route } from '../../race/course';
import { wrapAngle } from '../../race/kart';
import { forkRng, type Rng } from '../../race/rng';
import type { Race, Racer } from '../../race/types';
import type { DriveView, Persona, SkillProfile, TacticalPlan } from '../types';
import { effectOf, lowerBound, ahead, type TacticsCtx } from './context';
import type { ItemBrain } from './items';
import type { LaneBrain } from './lanes';
import type { RouteBrain } from './routes';

/** Per-racer state shared by the lane, item and route parts. */
export class Brain {
  readonly race: Race;
  me: Racer;
  view!: DriveView;
  skill!: SkillProfile;
  readonly plan: TacticalPlan = { offset: 0, urgency: 0, maxSpeed: Infinity, route: 0, useItem: false, itemAim: 0 };
  readonly rng: { lane: Rng; item: Rng; route: Rng };
  /** Own location on view.route. */
  loc: CourseLoc;
  route: Route;
  private readonly tmp = makeLoc();
  private readonly tmp2 = makeLoc();
  invincible = false;
  guarded = false;
  lanes!: LaneBrain;
  items!: ItemBrain;
  routes!: RouteBrain;

  constructor(readonly ctx: TacticsCtx, me: Racer, readonly persona: Persona) {
    this.race = ctx.race;
    this.me = me;
    this.loc = me.loc;
    this.route = ctx.course.routes[me.loc.route];
    const f = (k: string) => forkRng(this.race.seed, 'tactics', k, me.id);
    this.rng = { lane: f('lane'), item: f('item'), route: f('route') };
  }

  sync(me: Racer, view: DriveView, skill: SkillProfile): void {
    this.me = me;
    this.view = view;
    this.skill = skill;
    const routes = this.ctx.course.routes;
    const ri = routes[view.route] ? view.route : me.loc.route;
    this.route = routes[ri];
    if (ri === me.loc.route) this.loc = me.loc;
    else {
      const p = me.kart.pos;
      const near = this.loc === this.tmp && this.tmp.route === ri ? this.tmp.s : this.ctx.course.routeS(ri, me.loc.p);
      this.loc = this.ctx.course.locateOn(ri, p.x, p.y, p.z, near, this.tmp);
    }
    const it = this.race.items.enabled ? this.race.items.racers[me.id] : undefined;
    this.invincible = me.kart.invulnTime > 0 || !!effectOf(it, 'invincible');
    this.guarded = !!effectOf(it, 'guard');
  }

  get headingErr(): number {
    return Math.abs(wrapAngle(this.me.kart.heading - this.loc.heading));
  }

  /** Locate another racer on my route; null when they are on a different road. */
  other(r: Racer): CourseLoc | null {
    const ri = this.route.index;
    if (r.loc.route === ri) return r.loc;
    const c = this.ctx.course;
    if (ri !== 0 && (r.loc.p < this.route.p0 || r.loc.p > this.route.p1)) return null;
    const p = r.kart.pos;
    const l = c.locateOn(ri, p.x, p.y, p.z, c.routeS(ri, r.loc.p), this.tmp2);
    return Math.abs(l.offset) <= l.halfWidth + 0.5 ? l : null;
  }

  /** Metres of travel to the next pickup row on my route, or Infinity. */
  nextRow(): number {
    if (!this.race.items.enabled || !this.race.items.pickups.length) return Infinity;
    const rows = this.ctx.rows[this.route.index];
    let best = Infinity;
    if (rows.length) {
      let i = lowerBound(rows, this.loc.s);
      if (i >= rows.length) i = 0;
      const d = ahead(this.route, this.loc.s, rows[i].s);
      if (d >= 0) best = d;
    }
    if (this.route.index !== 0 && best === Infinity) {
      const main = this.ctx.rows[0];
      const m = this.ctx.course.routes[0];
      if (main.length) {
        let i = lowerBound(main, this.route.p1);
        if (i >= main.length) i = 0;
        const d = ahead(m, this.route.p1, main[i].s);
        if (d >= 0) best = this.route.length - this.loc.s + d;
      }
    }
    return best;
  }
}
