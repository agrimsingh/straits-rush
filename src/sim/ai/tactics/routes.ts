import type { Route, RouteKind } from '../../race/course';
import type { Brain } from './brain';
import { ahead, effectOf } from './context';
import { TACTICS_TUNING, clamp } from './tuning';

const T = TACTICS_TUNING.routes;

function chanceFor(b: Brain, kind: RouteKind, boosts: number): number {
  const k = b.skill, p = b.persona;
  const risky = 0.8 + 0.4 * p.risk, flashy = 0.7 + 0.6 * p.flair;
  let base: number, c: number;
  switch (kind) {
    case 'main': return 0;
    case 'alternate': return 1;
    case 'shortcut': base = boosts > 0 ? k.boostShortcut : k.shortcut; c = boosts > 0 ? base + (1 - base) * T.boostLift : base + (1 - base) * T.lift * risky; break;
    case 'rail': case 'wall': case 'glide': base = k.traversal; c = (base + (1 - base) * T.lift) * flashy; break;
    case 'hidden': return b.race.tier === 'standard' || b.race.tier === 'expert' ? clamp(k.shortcut * 0.5 * risky, 0, 1) : 0;
    default: { const never: never = kind; void never; return 0; }
  }
  return base >= 1 ? 1 : clamp(c, 0, 1);
}

function capOf(r: Route): number {
  const cap = r.info.capacity;
  if (cap !== undefined) return r.kind === 'shortcut' || r.kind === 'glide' ? Math.max(cap, r.kind === 'glide' ? T.glideCap : T.capFloor) : cap;
  switch (r.kind) {
    case 'main': return Infinity;
    case 'alternate': return T.altCap;
    case 'shortcut': case 'hidden': case 'wall': return T.defaultCap;
    case 'rail': return T.railCap;
    case 'glide': return T.glideCap;
    default: { const never: never = r.kind; void never; return T.defaultCap; }
  }
}

const precise = (k: RouteKind) => k === 'rail' || k === 'wall';

const minSuccess = (b: Brain, kind: RouteKind) => (kind === 'alternate' ? Math.min(b.skill.minSuccess, 0.8) : b.skill.minSuccess - T.successSlack);

/** Seconds of invincibility that satisfy a boost requirement. */
const INVINCIBLE_BOOSTS = 9;

export class RouteBrain {
  /** Chosen branch, 0 = main. */
  choice = 0;
  /** First branch index of the offer being handled, -1 = none. */
  private offer = -1;
  private offerDist = -1e9;
  private acked = false;
  private entered = false;
  private boostsNeeded = 0;
  private readonly group: Route[] = [];
  private readonly weights: number[] = [];

  constructor(private readonly b: Brain) {}

  get chosen(): Route | null { return this.choice ? this.b.ctx.course.routes[this.choice] : null; }
  get needsBoost(): number { return this.choice ? this.boostsNeeded : 0; }

  /** Boost charges in the front slot (and the reserve behind them). */
  boostsHeld(rolling = false): number {
    const { race, me, ctx } = this.b;
    const items = race.items;
    if (!items.enabled) return 0;
    const it = items.racers[me.id];
    if (this.b.invincible) return INVINCIBLE_BOOSTS;
    if (!it) return 0;
    const f = it.slots[0];
    if (!f.id || (f.roll > 0 && !rolling)) return 0;
    const role = ctx.defOf(f.id)?.role;
    if (role === 'invincibility') return INVINCIBLE_BOOSTS;
    if (role !== 'boost') return 0;
    let n = f.charges;
    const r = it.slots[1];
    if (r.id && (rolling || r.roll <= 0) && ctx.defOf(r.id)?.role === 'boost') n += r.charges;
    return n;
  }

  private leadSpeed(): number {
    return Math.max(this.b.me.kart.speed, this.b.race.topSpeed * T.leadFloor);
  }

  private available(r: Route, eta: number): number {
    const n = this.boostsHeld(this.rollReady(eta));
    if (n === INVINCIBLE_BOOSTS) {
      const left = Math.max(this.b.me.kart.invulnTime, effectOf(this.b.race.items.racers[this.b.me.id], 'invincible')?.time ?? 0);
      if (this.b.invincible && left < eta + Math.min(T.invincibleCover, r.length / this.leadSpeed())) return 0;
    }
    return n;
  }

  /** Boost charges waiting in the reserve slot. */
  reserveBoosts(): number {
    const { race, me, ctx } = this.b;
    const r = race.items.enabled ? race.items.racers[me.id]?.slots[1] : undefined;
    return r?.id && r.roll <= 0 && ctx.defOf(r.id)?.role === 'boost' ? r.charges : 0;
  }

  /** A boost shortcut near enough to save the held boost for. */
  saveTarget(window: number, edge: number, charges = this.boostsHeld()): Route | null {
    const ctx = this.b.ctx, V = this.b.race.topSpeed;
    const held = Math.min(charges, 3);
    if (held <= 0) return null;
    const left = this.b.race.totalDist - this.b.me.dist;
    for (const r of ctx.branches) {
      const need = r.info.boosts ?? 0;
      if (need <= 0 || need > held || r.info.aiWeight === 0 || (r.index === this.offer && this.b.me.dist < this.offerDist)) continue;
      const d = ahead(ctx.course.routes[0], this.b.me.loc.p, r.p0);
      // Keep saving right up to the moment of choosing.
      if (d < V * T.minLead || d > V * window || d > left) continue;
      const g = ctx.nav.routeGain(r.index, held);
      if (g > edge && ctx.nav.routeSuccess(r.index, this.b.skill.skill) >= minSuccess(this.b, r.kind)) return r;
    }
    return null;
  }

  /** Every tick while a choice is pending, so an abort is immediate. */
  check(): void {
    const { ctx, me, view } = this.b;
    if (!this.choice) {
      // Adopt a branch the driver is committed to on its own.
      const c = view.committed || view.route;
      if (c && ctx.course.routes[c]) {
        if (this.aborted === c) return;
        this.adopt(c);
        const cr = ctx.course.routes[c];
        this.offer = c;
        this.offerDist = me.dist + ctx.course.delta(me.loc.p, cr.p0);
        this.acked = !!view.committed;        
      } else if (!c) this.aborted = 0;
      return;
    }
    const r = this.chosen!;
    const toSplit = ctx.course.delta(me.loc.p, r.p0);
    const onIt = view.route === this.choice;
    if (view.committed === this.choice || onIt) this.acked = true;
    // A driver may switch its route frame before the split; that is still an approach.
    if (toSplit <= 0 && (onIt || (!view.route && toSplit < -T.exitGrace && me.loc.route === this.choice && !this.acked))) this.entered = true;

    if (this.entered) {
      if (view.route !== this.choice && (this.drove || (me.loc.route !== this.choice || (view.committed !== this.choice && this.acked)))) {
        if (!(view.committed === this.choice && toSplit > -T.exitGrace)) this.release();
      } else if (view.route === this.choice) this.drove = true;
      return;
    }
    if (this.acked && !onIt && view.committed !== this.choice && toSplit > 0) {
      // The driver gave up on the branch.
      this.drop(toSplit);
      return;
    }
    if (view.committed && view.committed !== this.choice && ctx.course.routes[view.committed]) { this.adopt(view.committed); this.acked = true; return; }
    if (toSplit < -T.exitGrace) { this.release(); return; }
    const v = Math.max(me.kart.speed, 5);
    if (toSplit > Math.max(6, v * T.commitLead)) {
      let abort = me.kart.mode === 'recover' || me.wrongWay;
      if (!abort && this.boostsNeeded > 0) {
        const fired = me.kart.boostTime > 0.4 && (me.kart.boostSource === 'item' || this.b.items.firedFor === this.choice);
        if (!fired && this.boostsHeld(true) < this.boostsNeeded) abort = true;
      }
      if (!abort && precise(r.kind) && toSplit < v * T.alignLimit && this.mountBusy(r, toSplit / v)) abort = true;
      if (!abort && r.info.minSpeed && toSplit < v && me.kart.speed < r.info.minSpeed * T.speedSlack && !this.boostsNeeded) abort = true;
      if (abort) this.drop(toSplit);
    }
  }

  private aborted = 0;
  private drove = false;

  private adopt(i: number): void {
    const ctx = this.b.ctx;
    this.choice = i;
    this.boostsNeeded = ctx.course.routes[i].info.boosts ?? 0;
    ctx.claims[this.b.me.id] = i;
    this.acked = this.entered = this.drove = false;
    this.b.plan.route = i;
  }

  private release(): void {
    this.choice = 0;
    this.boostsNeeded = 0;
    this.b.ctx.claims[this.b.me.id] = 0;
    this.acked = this.entered = this.drove = false;
    this.b.plan.route = 0;
  }

  private drop(toSplit: number): void {
    const ctx = this.b.ctx;
    ctx.log?.routes.push({ time: this.b.race.time, racer: this.b.me.id, split: this.offer, route: this.choice, lead: toSplit / this.leadSpeed(), abort: true });
    this.aborted = this.choice;
    ctx.taken[this.choice] = Math.max(0, ctx.taken[this.choice] - 1);
    ctx.offerChoice[this.b.me.id] = 0;
    this.release();
  }

  private occupancy(i: number): number {
    let n = 0;
    const c = this.b.ctx.claims;
    for (let k = 0; k < c.length; k++) if (c[k] === i && k !== this.b.me.id) n++;
    return n;
  }

  private mountBusy(r: Route, eta: number): boolean {
    const { ctx, me, race } = this.b;
    for (const o of race.racers) {
      if (o.id === me.id || ctx.claims[o.id] !== r.index) continue;
      const d = ctx.course.delta(o.loc.p, r.p0) / Math.max(o.kart.speed, 5);
      if (Math.abs(d - eta) < T.mountGap) return true;
    }
    return false;
  }

  /** Throttled: look for the next split and decide once. */
  update(): void {
    const { ctx, me, view, race } = this.b;
    const V = this.leadSpeed();
    if (this.offer >= 0 && !this.choice && (me.dist - this.offerDist > V * 2 + 60 || (me.dist > this.offerDist && this.nextSplit(V)))) { this.offer = -1; ctx.offerOf[me.id] = -1; }
    if (this.choice || this.offer >= 0 || view.route !== 0 || !ctx.branches.length || me.finished || race.time < 0) return;
    const m = ctx.course.routes[0];
    let first: Route | null = null, fd = Infinity;
    for (const r of ctx.branches) {
      const d = ahead(m, me.loc.p, r.p0);
      if (d >= 0 && d < fd) { fd = d; first = r; }
    }
    if (!first || fd > V * T.lead) return;
    if (me.dist + fd > race.totalDist) return;
    const lead = fd / V;
    // Wait out a spin while there is still time to choose.
    if (me.kart.mode === 'knocked' && lead > T.minLead + 0.2) return;
    // A roll that ends in time counts already. Otherwise wait a little for one about to start.
    const latest = T.minLead - T.rollGrace;
    if (lead > latest + 0.15 && this.awaitsRoll(first, m, fd - V * (latest + 0.15))) { this.waited = true; return; }
    const floor = this.waited ? latest - 0.1 : T.minLead;
    this.waited = false;
    this.offer = first.index;
    this.offerDist = me.dist + fd;
    this.group.length = 0;
    for (const r of ctx.branches) {
      if (this.together(first, r, V)) this.group.push(r);
    }
    let pick = 0;
    if (lead >= floor && me.kart.mode !== 'recover' && me.kart.mode !== 'knocked' && !me.wrongWay) pick = this.decide(V);
    if (pick) this.adopt(pick);
    ctx.taken[pick]++;
    for (const r of this.group) ctx.passed[r.index]++;
    ctx.offerOf[me.id] = this.offer;
    ctx.offerChoice[me.id] = pick;
    ctx.log?.routes.push({ time: race.time, racer: me.id, split: this.offer, route: pick, lead: fd / Math.max(me.kart.speed, 1), abort: false });
  }

  /** Whether `r` splits off close enough behind `first` to be decided with it. */
  private waited = false;

  /** Whether a running roll ends in time for a split `eta` seconds away. */
  private rollReady(eta: number): boolean {
    const f = this.b.race.items.enabled ? this.b.race.items.racers[this.b.me.id]?.slots[0] : undefined;
    return !!f && f.roll > 0 && f.roll < eta - T.commitLead;
  }

  private together(first: Route, r: Route, V: number): boolean {
    const d = this.b.ctx.course.delta(first.p0, r.p0);
    return d >= 0 && d <= V * T.groupSpan;
  }

  /** Whether a later split has come into range after the one just passed. */
  private nextSplit(V: number): boolean {
    const { ctx, me } = this.b, last = ctx.course.routes[this.offer];
    return ctx.branches.some((r) => {
      const d = ctx.course.delta(me.loc.p, r.p0);
      return r !== last && !this.together(last, r, V) && d > 0 && d <= V * T.lead;
    });
  }

  private awaitsRoll(first: Route, m: Route, room: number): boolean {
    const { ctx, me, race } = this.b;
    const it = race.items.enabled ? race.items.racers[me.id] : undefined;
    if (!it) return false;
    const rolling = it.slots[0].roll > 0 || it.slots[1].roll > 0;
    // An item row just ahead is about to start one.
    if (!rolling && (it.slots[0].id || !ctx.rows[0].some((q) => { const d = ahead(m, me.loc.p, q.p); return d > 0 && d < room; }))) return false;
    const held = this.boostsHeld(this.rollReady(ctx.course.delta(me.loc.p, first.p0) / this.leadSpeed()));
    for (const r of ctx.branches) {
      if (this.together(first, r, this.leadSpeed()) && (r.info.boosts ?? 0) > held) return true;
    }
    return false;
  }

  private crowd(i: number): number {
    const { ctx, me, race } = this.b;
    const w = race.topSpeed * T.crowdWindow;
    let n = 0;
    for (const o of race.racers) if (o.id !== me.id && ctx.offerOf[o.id] === this.offer && ctx.offerChoice[o.id] === i && Math.abs(o.dist - me.dist) < w) n++;
    return n;
  }

  /** Expected value in seconds, or -Infinity when this racer may not take it. */
  private score(r: Route, eta: number): number {
    const { ctx, me, skill, persona } = this.b;
    const need = r.info.boosts ?? 0;
    if (r.info.aiWeight !== undefined && r.info.aiWeight <= 0) return -Infinity;
    const held = this.available(r, eta);
    if (held < need) return -Infinity;
    const gain = Math.min(T.gainCap, ctx.nav.routeGain(r.index, held));
    if (!(gain > -Infinity)) return -Infinity;
    const p = clamp(ctx.nav.routeSuccess(r.index, skill.skill), 0, 1);
    if (!(p >= minSuccess(this.b, r.kind))) return -Infinity;
    if (this.occupancy(r.index) >= capOf(r)) return -Infinity;
    if (r.info.minSpeed && me.kart.speed < r.info.minSpeed * T.speedSlack && !(held > 0 && need > 0)) return -Infinity;
    if (precise(r.kind) && this.mountBusy(r, eta)) return -Infinity;
    const riskW = 1.5 - persona.risk;
    let bias = 0;
    if (precise(r.kind) || r.kind === 'glide') bias += (persona.flair - 0.3) * T.flairBias;
    else if (r.kind !== 'alternate') bias += (persona.risk - 0.5) * T.riskBias;
    return p * gain - (1 - p) * T.failCost * riskW - this.crowd(r.index) * (r.kind === 'alternate' ? T.altCrowd : T.crowd) + bias;
  }

  private decide(V: number): number {
    const { ctx, me } = this.b;
    const rng = this.b.rng.route;
    const m = ctx.course.routes[0];
    // Skill routes first: take the best one that passes its roll.
    let best = 0, bs = 0;
    this.weights.length = 0;
    let alts = 0;
    for (const r of this.group) {
      const eta = ahead(m, me.loc.p, r.p0) / V;
      const sc = this.score(r, eta);
      if (r.kind === 'alternate') {
        this.weights.push(sc);
        if (sc > -Infinity) alts++;
        continue;
      }
      this.weights.push(-Infinity);
      if (sc === -Infinity) continue;
      const total = sc + rng.range(-T.noise, T.noise);
      const roll = rng.next();
      if (total > bs && roll < chanceFor(this.b, r.kind, r.info.boosts ?? 0) * Math.max(T.weightFloor, Math.min(1, (r.info.aiWeight ?? 1) * T.weightGain))) { bs = total; best = r.index; }
    }
    if (best || !alts) return best;

    // Alternates: a weighted draw that keeps every side in use.
    let decided = 0;
    for (let i = 0; i < this.group.length; i++) if (this.weights[i] > -Infinity) decided = Math.max(decided, ctx.passed[this.group[i].index]);
    let chosenAlt = 0;
    for (let i = 0; i < this.group.length; i++) if (this.weights[i] > -Infinity) chosenAlt += ctx.taken[this.group[i].index];
    const share = 1 / (alts + 1);
    const balance = (n: number) => (decided >= 3 ? (share - n / decided) * T.altBalance * 2 : 0);
    const wMain = Math.exp(clamp((-this.crowd(0) * T.altCrowd + balance(Math.max(0, decided - chosenAlt)) + rng.range(-T.altNoise, T.altNoise)) / T.altTemp, -20, 20));
    let sum = wMain;
    for (let i = 0; i < this.group.length; i++) {
      if (this.weights[i] === -Infinity) { this.weights[i] = 0; continue; }
      const v = this.weights[i] + balance(ctx.taken[this.group[i].index]) + rng.range(-T.altNoise, T.altNoise);
      this.weights[i] = Math.exp(clamp(v / T.altTemp, -20, 20)) * Math.min(1.5, (this.group[i].info.aiWeight ?? 0.5) * 2);
      sum += this.weights[i];
    }
    let x = rng.next() * sum;
    for (let i = 0; i < this.group.length; i++) {
      if ((x -= this.weights[i]) < 0 && this.weights[i] > 0) return this.group[i].index;
    }
    return 0;
  }
}
