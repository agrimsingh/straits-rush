// Subtle pacing director. Output is a requested change of pace in percent.
import { SIM_DT } from '../../race/kart';
import type { Racer } from '../../race/types';
import type { TacticsCtx } from './context';
import { TACTICS_TUNING, clamp } from './tuning';

const T = TACTICS_TUNING.pacing;

const isAnchor = (r: Racer) => r.entrant.controller === 'human' || !!r.entrant.proxyHuman;
const ramp = (x: number, a: number, b: number) => clamp((x - a) / (b - a), 0, 1);

export class Director {
  readonly out: Float64Array;
  private goal: Float64Array;
  private tier: (typeof T.tiers)[string];
  private anchored: boolean;
  private last = 0;

  constructor(private readonly ctx: TacticsCtx) {
    this.out = new Float64Array(ctx.race.racers.length);
    this.goal = new Float64Array(ctx.race.racers.length);
    this.tier = T.tiers[ctx.race.tier] ?? T.tiers.standard;
    this.anchored = ctx.race.racers.some(isAnchor);
  }

  get(id: number): number {
    return this.ctx.race.config.pacing === false ? 0 : (this.out[id] ?? 0);
  }

  update(): void {
    const race = this.ctx.race;
    const dt = clamp(race.time - this.last, 0, 1);
    this.last = race.time;
    this.goal.fill(0);
    if (race.config.pacing === false || race.mode === 'clock_run') { this.out.fill(0); return; }
    if (race.time >= T.startAfter && !race.result) this.plan();
    const step = this.tier.slew * (dt || TACTICS_TUNING.directorPeriod * SIM_DT);
    for (let i = 0; i < this.out.length; i++) {
      const m = race.racers[i].kart.mode as string;
      // Hold still through jumps, glides and rails rather than changing pace mid-move.
      const special = m !== 'recover' && m !== 'knocked' && (this.ctx.busy[i] === 1 || m === 'air' || m === 'glide');
      if (special && race.time >= T.startAfter && !this.ended(i) && !(this.out[i] > 0 && race.racers[i].dist > race.totalDist * T.pushTaper[1])) continue;
      const d = this.goal[i] - this.out[i];
      this.out[i] += clamp(d, -step, step);
      if (Math.abs(this.out[i]) < 1e-6) this.out[i] = 0;
    }
  }

  private ended(i: number): boolean {
    const r = this.ctx.race.racers[i];
    return r.finished || r.out;
  }

  private eligible(r: Racer): boolean {
    const { race } = this.ctx;
    const m = r.kart.mode as string;
    return !isAnchor(r) && !r.finished && !r.out && m !== 'recover' && m !== 'knocked' && r.kart.speed > race.topSpeed * T.minSpeed;
  }

  private plan(): void {
    const { race } = this.ctx;
    const V = race.topSpeed, k = this.tier;
    let front = -Infinity, back = Infinity;
    for (const r of race.racers) if (isAnchor(r) && !r.finished && !r.out) { front = Math.max(front, r.dist); back = Math.min(back, r.dist); }
    if (front === -Infinity) {
      // All anchors done, or none to begin with.
      if (!this.anchored) this.police();
      return;
    }

    // Rivals just ahead of the leading anchor ease as a group so they keep their spacing.
    let sum = 0, n = 0;
    for (const r of race.racers) {
      const g = (r.dist - front) / V;
      if (this.eligible(r) && g > k.dead && g < T.runaway + k.full + T.packAhead) { sum += g; n++; }
    }
    const mean = n ? sum / n : 0;

    let pushed = 0;
    for (const id of race.order) {
      const r = race.racers[id];
      if (isAnchor(r) || r.finished || r.out) continue;
      const frac = clamp(r.dist / race.totalDist, 0, 1);
      const ga = (r.dist - front) / V, gb = (back - r.dist) / V;
      if (gb > k.dead) {
        const share = pushed++ < T.fullPush ? 1 : 0.5;
        if (!this.eligible(r)) continue;
        this.goal[id] = k.push * share * ramp(gb, k.dead, k.full) * (1 - ramp(frac, T.pushTaper[0], T.pushTaper[1]));
      } else if (ga > k.dead && this.eligible(r)) {
        const inPack = ga < T.runaway + k.full + T.packAhead;
        const g = inPack ? Math.max(k.dead, ga + (mean - ga) * T.packBlend) : ga;
        const late = 1 - (1 - k.lateEase) * ramp(frac, T.easeTaper[0], T.easeTaper[1]);
        this.goal[id] = -k.ease * ramp(g, k.dead, k.full) * late;
      }
    }
  }

  /** With no human in the field, only rein in a runaway leader. */
  private police(): void {
    const { race } = this.ctx;
    const a = race.racers[race.order[0]], b = race.racers[race.order[1]];
    if (!a || !b || b.out || !this.eligible(a)) return;
    const late = 1 - (1 - this.tier.lateEase) * ramp(a.dist / race.totalDist, T.easeTaper[0], T.easeTaper[1]);
    this.goal[a.id] = -this.tier.ease * T.runawayShare * ramp((a.dist - b.dist) / race.topSpeed, T.runaway, T.runawayFull) * late;
  }
}
