// Item use, driven only by ItemDef fields.
import type { ItemDef, ItemId, RacerItems, Threat } from '../../items/types';
import { headingOf, wrapAngle } from '../../race/kart';
import type { Racer } from '../../race/types';
import type { Brain } from './brain';
import { ROLE_DEFAULTS, bookAttack, canAttack, defDuration, defValue, ds, effectOf, isStunned, noteAttack, packBusy, racerAhead, systemTarget, finishIn, tightAhead, timeLeft, type UseReason } from './context';
import { TACTICS_TUNING, clamp, lerp } from './tuning';

const T = TACTICS_TUNING.items;
type Aim = -1 | 0 | 1;

const REAR = 2.0;
const offensive = (r: ItemDef['role'] | undefined) => r === 'straight_projectile' || r === 'homing_projectile' || r === 'trap' || r === 'area_blast' || r === 'tether';
/** On the surface, allowing for water and the hop into a drift. */
const rolling = (r: Racer) => { const m = r.kart.mode as string; return m === 'ground' || m === 'water' || (m === 'air' && (r.kart.hopping || r.kart.airTime < 0.1)); };

export class ItemBrain {
  private id: ItemId | null = null;
  private def: ItemDef | null = null;
  private charges = 0;
  private gotAt = 0;
  private coolUntil = -1e9;
  private pressedId: ItemId | null = null;
  private pressedCharges = 0;
  private pressAt = -1e9;
  /** Per-item disposition. */
  sensible = true;
  private accurate = true;
  private save = true;
  private dumpOk = true;
  private delay = 0;
  private hold = 10;
  firedFor = 0;
  private fired = 0;
  private threatKey = -1;
  private threatAt = 0;
  private threatOk = false;
  private threatDone = false;
  last: UseReason = 'none';
  uses = 0;

  constructor(private readonly b: Brain) {}

  /** Every tick: clears the previous press and handles time-critical uses. */
  tick(think: boolean): void {
    const b = this.b;
    const { plan, race, me } = b;
    plan.useItem = false;
    plan.itemAim = 0;
    const items = race.items;
    if (!items.enabled || race.phase === 'countdown' || me.finished || me.out) { b.lanes.aim = NaN; return; }
    const it = items.racers[me.id];
    if (!it) return;
    const f = it.slots[0];
    if (!f.id || f.roll > 0) {
      if (this.id) { this.id = null; this.def = null; b.lanes.aim = NaN; }
      return;
    }
    const t = race.time;
    if (f.id !== this.id || f.charges > this.charges) this.acquire(f.id);
    else if (f.charges < this.charges) { this.gotAt = t - this.hold * 0.4; this.reroll(); this.delay = Math.min(this.delay, this.hold * 0.4); this.rest = this.b.rng.item.range(T.salvoMin, T.salvoMax); }
    this.charges = f.charges;
    const def = this.def;
    if (!def || t < this.coolUntil) return;
    if (this.pressedId === f.id && this.pressedCharges === f.charges && t - this.pressAt < T.retry) return;
    this.pressedId = null;

    const critical = def.role === 'boost' || def.role === 'invincibility';
    const threats = it.threats.length > 0;
    if (!think && !threats && !critical) return;
    if (me.kart.mode === 'recover' || me.kart.mode === 'knocked' || isStunned(race, me) || !items.canUse(me.id)) return;

    if (threats && this.counter(it, def)) return;
    if (critical && this.forRoute(def)) return;
    if (think) this.think(it, def);
  }

  private acquire(id: ItemId): void {
    const { ctx, skill, persona, rng, race } = this.b;
    this.id = id;
    this.def = ctx.defOf(id) ?? null;
    this.gotAt = race.time;
    this.restUntil = 0;
    this.threatDone = false;
    this.sensible = rng.item.chance(skill.itemSense);
    this.dumpOk = rng.item.chance(skill.itemSense);
    this.reroll();
    // Higher skill and patience save boosts for shortcuts.
    const saveP = clamp(lerp(T.saveFloor, 1, skill.boostShortcut) + (persona.patience - 0.5) * 0.1, 0, 1);
    this.saveReach = T.saveWindow * lerp(T.saveReachLo, 1, skill.boostShortcut);
    this.save = rng.item.chance(saveP);
    this.hold = Math.max(2, skill.maxHold * (0.75 + 0.5 * persona.patience)) * rng.item.range(0.9, 1.1);
    switch (this.def?.role) {
      case 'leader_attack': this.delay = rng.item.range(T.leaderMin, T.leaderMax); break;
      case 'invincibility': this.delay = rng.item.range(T.invMin, T.invMax); break;
      case 'economy': this.delay = skill.reaction; break;
      default:
        this.delay = skill.reaction + rng.item.range(0.1, 0.9) * (1.3 - persona.aggression) + 0.4 * persona.patience;
        if (offensive(this.def?.role)) {
          // Spread the pack's attacks over the stretch after a row.
          const room = (this.b.nextRow() / race.topSpeed) * T.staggerShare;
          const span = Math.min(T.staggerMax, this.hold * 0.5, Math.max(1.5, room));
          this.delay = skill.reaction + T.staggerMin + span * rng.item.next() * (1.25 - 0.5 * persona.aggression);
        }
    }
    const r = this.def?.role;
    this.wary = rng.item.chance((r === 'homing_projectile' ? T.guardMidSeeker : T.guardMid) * (0.4 + 0.7 * skill.itemSense) * (1.3 - 0.6 * persona.aggression));
    this.rest = rng.item.range(T.salvoMin, T.salvoMax);
    this.pointBlank = rng.item.chance(T.trapClose);
  }
  private wary = false;
  private saveReach: number = T.saveWindow;
  private hasty = false;
  private rest = 1;
  private pointBlank = false;

  private reroll(): void {
    const { skill, rng } = this.b;
    // A sloppy racer sometimes fires wide or at nothing.
    this.accurate = skill.accuracy >= 1 || rng.item.chance(lerp(T.accuracyLo, T.accuracyHi, skill.accuracy * skill.accuracy));
    this.hasty = !this.sensible && rng.item.chance(T.sloppyBoost);
    this.sloppyAt = this.b.race.time + rng.item.range(1, 4);
    this.linedAt = -1;
    this.backward = skill.accuracy >= 1 || rng.item.chance(T.backShare);
  }
  private sloppyAt = 0;
  private linedAt = -1;
  private backward = true;

  private press(aim: Aim, reason: UseReason, target = -1, book = 0): true {
    const { plan, race, me, ctx } = this.b;
    const def = this.def!;
    plan.useItem = true;
    plan.itemAim = aim;
    this.coolUntil = race.time + (def.role === 'boost' ? T.boostChain + 0.15 : T.cooldown);
    if (offensive(def.role) && this.charges > 1 && !this.endgame && !this.freeing) this.restUntil = race.time + this.rest;
    this.pressedId = this.id;
    this.pressedCharges = this.charges;
    this.pressAt = race.time;
    if (target >= 0) { bookAttack(ctx, target, Math.max(book, T.budgetHold)); if (reason === 'attack') noteAttack(ctx, target); }
    this.last = reason;
    this.uses++;
    this.b.lanes.aim = NaN;
    ctx.log?.uses.push({ time: race.time, racer: me.id, item: def.id, role: def.role, aim, target, reason });
    return true;
  }

  private restUntil = 0;
  private freeing = false;

  private range(def: ItemDef): number {
    return (def.range > 0 ? def.range : ROLE_DEFAULTS[def.role][0]) * this.b.race.speedClass.scale;
  }

  private selfAim(def: ItemDef): Aim { return def.aim === -1 ? -1 : 1; }

  private allowed(r: Racer | null): r is Racer {
    return !!r && this.b.race.time > T.budgetEarly && canAttack(this.b.ctx, r, Math.max(T.minGrace, this.b.skill.grace * T.graceScale), this.endgame);
  }
  /** For choosing to attack: also leaves room after a neighbour's attack. */
  private clearShot(r: Racer | null, flight = 0.6): r is Racer {
    if (!this.allowed(r)) return false;
    if (this.endgame) return true;
    return !packBusy(this.b.ctx, r) && !this.landsTight(r, flight);
  }
  /** A kart knocked inside a tight bend slides into the wall, so hold fire there for a while. */
  private landsTight(r: Racer, flight: number): boolean {
    if (this.b.race.time - this.gotAt > this.hold * T.tightPatience) return false;
    const v = Math.max(8, r.kart.speed);
    return tightAhead(this.b.ctx.course, r.loc.route, r.loc.s, v * flight, v * (flight + 0.8));
  }
  private tight(seconds: number): boolean {
    const { ctx, loc, route, race, me } = this.b;
    return tightAhead(ctx.course, route.index, loc.s, 0, Math.max(race.topSpeed, me.kart.speed) * seconds);
  }
  private endgame = false;

  // ------------------------------------------------------------ defence

  private counter(it: RacerItems, def: ItemDef): boolean {
    const { race, me, skill, persona, rng } = this.b;
    if (this.b.invincible || (this.b.guarded && def.role === 'defense')) return false;
    let th: Threat | null = null;
    for (let i = 0; i < it.threats.length; i++) if (this.canCounter(def, it.threats[i], it)) { th = it.threats[i]; break; }
    if (!th) return false;
    const key = th.entity >= 0 ? th.entity : -10 - th.from;
    if (key !== this.threatKey) {
      this.threatKey = key;
      this.threatAt = race.time;
      this.threatDone = false;
      const base = skill.counter + (1 - skill.counter) * (skill.counter > 0 ? T.counterLift : 0);
      const p = base * (0.9 + 0.2 * persona.patience) * (def.role === 'boost' ? 0.9 : 1);
      this.threatOk = skill.counter >= 1 || rng.item.chance(p);
    }
    if (!this.threatOk || this.threatDone) return false;
    const since = race.time - this.threatAt;
    const reaction = Math.min(skill.reaction, 0.5);
    let window: number, aim = this.selfAim(def), reason: UseReason = 'counter';
    switch (def.role) {
      case 'boost': window = T.dodgeWindow; reason = 'dodge'; break;
      case 'defense': case 'invincibility':
        window = Math.min(th.kind === 'hunter' ? T.hunterCounter : T.counterWindow, Math.max(1, defDuration(def)) * 0.6);
        window += 0.3 * (1 - persona.patience);
        break;
      default: window = T.counterShot; aim = Math.abs(th.bearing) > REAR ? -1 : 1;
    }
    if (th.eta > window || (since < reaction && th.eta > 0.15)) return false;
    if (def.role === 'boost' && !rolling(me)) return false;
    this.threatDone = true;
    return this.press(aim, reason);
  }

  private canCounter(def: ItemDef, th: Threat, it: RacerItems): boolean {
    switch (def.role) {
      // Distant traps are better steered around; close ones are worth a charge.
      case 'defense': return th.kind !== 'burst' && (th.kind !== 'trap' || th.eta < 0.9);
      case 'invincibility': return th.kind !== 'trap' && th.kind !== 'kart' && th.kind !== 'burst';
      case 'boost': return th.kind === 'hunter';
      case 'straight_projectile': case 'trap': {
        if (Math.abs(th.bearing) > REAR) {
          // A guard that already trails needs no action; otherwise drop or shoot into it.
          if (def.guards || it.held) return false;
          return th.kind === 'shot' || th.kind === 'seeker';
        }
        return def.role === 'straight_projectile' && Math.abs(th.bearing) < 0.5 && (th.kind === 'shot' || th.kind === 'seeker' || th.kind === 'trap');
      }
      default: return false;
    }
  }

  // ------------------------------------------------------------ boosts for routes

  private forRoute(def: ItemDef): boolean {
    const { me, ctx, routes } = this.b;
    const r = routes.chosen;
    if (!r) { this.firedFor = 0; this.fired = 0; return false; }
    if (this.firedFor !== r.index) { this.firedFor = 0; this.fired = 0; }
    const need = routes.needsBoost;
    if (!need) return false;
    if (this.fired >= need || !rolling(me)) return false;
    const c = ctx.course;
    // Route distance of the kart, negative before the split.
    const before = c.delta(me.loc.p, r.p0);
    const s = before > 0 && before < c.length / 4 ? -before : c.routeS(r.index, me.loc.p);
    const at = def.role === 'boost' ? ctx.boostAt[r.index] : (r.info.boostAt ?? 0);
    if (def.role === 'invincibility') {
      if (s < at - this.b.race.topSpeed * 0.5) return false;
    } else {
      if (s < at) return false;
      if (this.fired > 0 && me.kart.boostSource === 'item' && me.kart.boostTime > T.boostChain) return false;
    }
    if (s > r.length - 10) return false;
    this.firedFor = r.index;
    this.fired++;
    return this.press(this.selfAim(def), 'shortcut');
  }

  // ------------------------------------------------------------ normal use

  /** Nearest rival physically behind within `gap` seconds whose lane is near mine. */
  private behind(gap: number, align: number): Racer | null {
    const { race, me, ctx, loc, route } = this.b;
    const max = race.topSpeed * gap;
    let best: Racer | null = null, bd = max;
    for (const o of race.racers) {
      if (o.id === me.id || o.finished || o.out) continue;
      const dp = -ctx.course.delta(loc.p, o.loc.p);
      if (dp <= 1 || dp > bd) continue;
      const ol = this.b.other(o);
      if (!ol || Math.abs(ol.offset - loc.offset) > align) continue;
      const d = -ds(route, loc.s, ol.s);
      if (d > 1 && d <= bd) { bd = d; best = o; }
    }
    return best;
  }

  /** Whether a straight shot along the heading (dir ±1) should meet `o`. */
  private onLine(o: Racer, dir: Aim, tol: number): boolean {
    const m = this.missBy(o, dir);
    return m < tol + T.shotTolGrow * this.along;
  }
  private along = 0;
  private flight = 0;

  /** Sideways miss distance of a straight shot at `o`, Infinity when out of reach. */
  private missBy(o: Racer, dir: Aim): number {
    const { me, race } = this.b;
    const k = me.kart, q = o.kart;
    if (Math.abs(q.pos.y - k.pos.y) > 3) return Infinity;
    const fx = -Math.sin(k.heading) * dir, fz = -Math.cos(k.heading) * dir;
    const dx = q.pos.x - k.pos.x, dz = q.pos.z - k.pos.z;
    const along = dx * fx + dz * fz;
    this.along = along;
    if (along < 3) return Infinity;
    const vs = race.topSpeed * (dir > 0 ? T.shotSpeed : T.backShotSpeed) + (dir > 0 ? Math.max(0, k.speed - race.topSpeed) : 0);
    const rel = vs - (q.vel.x * fx + q.vel.z * fz);
    if (rel < 2) return Infinity;
    const tt = (this.flight = along / rel);
    const lat = Math.abs((dx + q.vel.x * tt) * -fz + (dz + q.vel.z * tt) * fx);
    const now = Math.abs(dx * -fz + dz * fx);
    return Math.min(lat, dir < 0 ? now : lat);
  }

  private keeping(def: ItemDef): boolean {
    const { me, race, skill, persona } = this.b;
    if (!def.guards || this.charges > 1 || skill.itemSense < 0.3) return false;
    const o = racerBehind(this.b);
    if (!o) return false;
    let limit: number = def.role === 'homing_projectile' ? T.guardPlaceSeeker : T.guardPlace;
    if (persona.aggression > 0.8) limit -= 1;
    if (this.sensible && me.place <= limit && race.racers.length > 1) return true;
    // Further back, some sit on their guard while a chaser is in range.
    return this.wary && me.dist - o.dist < race.topSpeed * T.guardReach && race.time - this.gotAt < this.hold * T.guardExtend;
  }

  private holdingForThreat(def: ItemDef, it: RacerItems): boolean {
    if (!def.guards) return false;
    if (!this.sensible && !this.wary) return false;
    for (const th of it.threats) if (th.kind === 'seeker' || th.kind === 'tether' || (th.kind === 'shot' && Math.abs(th.bearing) > REAR * 0.75)) return true;
    // A seeker still beyond warning range.
    const ents = this.b.race.items.entities;
    for (let i = 0; i < ents.length; i++) if (ents[i].kind === 'seeker' && ents[i].target === this.b.me.id && ents[i].phase !== 'fade') return true;
    return false;
  }

  /** Spend toward whichever side is emptier. */
  private harmless(def: ItemDef): Aim {
    const { race, me } = this.b;
    const back = this.behind(2, 4);
    const fwd = racerAhead(race, me);
    const fwdClose = fwd && fwd.dist - me.dist < this.range(def);
    switch (def.role) {
      case 'trap': return this.selfAim(def);
      case 'homing_projectile': return fwdClose || !fwd ? -1 : this.selfAim(def);
      case 'straight_projectile': case 'area_blast':
        if (fwdClose && !back) return -1;
        if (back && !fwdClose) return 1;
        return this.selfAim(def);
      default: return this.selfAim(def);
    }
  }

  private straight(need: number): boolean {
    const { ctx, loc, route } = this.b;
    return ctx.nav.straightAhead(route.index, loc.s) >= need;
  }

  /** Gently curving road that still takes a boost well. */
  private open(need: number): boolean {
    const { ctx, loc, route } = this.b;
    for (let d = 0; d <= need; d += 6) if (Math.abs(ctx.course.sampleAt(route.index, loc.s + d).curvature) > T.openCurv) return false;
    return this.straight(need * 0.4) || this.b.race.time - this.gotAt > this.hold * T.relaxAt;
  }

  private think(it: RacerItems, def: ItemDef): void {
    const b = this.b;
    const { race, me, ctx, skill, persona, loc, view } = b;
    const t = race.time, V = race.topSpeed, k = me.kart;
    const held = t - this.gotAt;
    const left = timeLeft(race, me);
    const end = (this.endgame = left < T.endSpend + (this.charges - 1) * 0.8 + (it.slots[1].id ? 1 : 0));
    const aim0 = this.selfAim(def);
    const ground = rolling(me);
    // Use attacks up in the stretch before the closing truce.
    const closing = offensive(def.role) && def.role !== 'trap' && finishIn(race, me) < T.lateHold + T.lastCall;
    const relaxed = held > this.hold * T.relaxAt || end || closing;
    const eager = 0.8 + 0.4 * persona.aggression;
    b.lanes.aim = NaN;

    this.freeing = false;
    if (this.holdingForThreat(def, it)) return;
    const full = !!it.slots[1].id;
    const reserve = full ? ctx.defOf(it.slots[1].id!) : undefined;
    if (reserve?.role === 'boost' && this.save && def.role !== 'boost' && def.role !== 'invincibility' && def.role !== 'leader_attack' && def.role !== 'economy' && !end) {
      const spare = b.routes.reserveBoosts();
      if (b.routes.saveTarget(T.freeLead, T.saveEdge, spare)) {
        this.freeing = true;
        const a = def.role === 'tether' || def.role === 'defense' ? aim0 : this.dispose(def);
        if (a !== 0) { this.press(a, 'dump'); return; }
        this.freeing = false;
      }
    }
    if (held < this.delay && !end && def.role !== 'boost') return;
    if (t < this.restUntil && !end) return;
    const keep = this.keeping(def) && !end;
    const rowT = b.nextRow() / Math.max(k.speed, V * 0.6);
    const value = defValue(def, this.charges);

    switch (def.role) {
      case 'boost': {
        if (k.mode === 'glide' && !b.invincible && b.routes.needsBoost <= this.fired) {
          // A long glide is open road: spend boosts there once settled.
          if (held < this.delay || k.boostTime > T.boostChain || (this.save && this.savesBoost(def))) return;
          if (ctx.course.sampleAt(b.route.index, loc.s + k.speed * 2).mode === 'glide') this.press(aim0, 'straight');
          return;
        }
        if (!ground || b.invincible) return;
        if (b.routes.needsBoost > this.fired) return;
        if (b.headingErr > 0.4 || me.wrongWay || view.busy) return;
        const fx = effectOf(it, 'boost');
        const strong = (!!fx && fx.time > T.boostChain) || (k.boostTime > T.boostChain && (k.boostSource === 'item' || k.boostSource === 'pad'));
        if (this.awaitingStrike(it)) return;
        // A leader keeps one boost in hand to escape a strike.
        if (me.place === 1 && this.sensible && this.charges === 1 && left > T.endBoost && held < this.hold * T.guardExtend) return;
        if (strong && !(left < 1 + this.charges * 0.4)) return;
        const bend = this.tight(T.tightLook);
        if (left < T.endBoost + (this.charges - 1)) { if (!bend || left < 2 + this.charges) this.press(aim0, 'end'); return; }
        if (held < skill.reaction) return;
        if (this.save && this.savesBoost(def)) return;
        if (!this.hasty && t - ctx.lastHit[me.id] < T.recoverWindow && k.speed < V * T.recoverBoost && !this.tight(T.tightLook * 0.4)) { this.press(aim0, 'recover'); return; }
        if (held < this.delay) return;
        if (bend) break;
        if (this.hasty) { this.press(aim0, 'timed'); return; }
        const ease = relaxed ? 1 : clamp(held / (this.hold * T.relaxAt), 0, 1);
        const need = V * Math.min(3, defDuration(def)) * (T.straightFrac + (T.straightLenient - T.straightFrac) * ease);
        if (this.straight(need) || (ease > 0.5 && k.driftDir === 0 && this.open(need))) { this.press(aim0, 'straight'); return; }
        break;
      }
      case 'straight_projectile': {
        const range = this.range(def);
        const tol = T.shotTol * (this.accurate ? 1 : T.missTol) * (relaxed ? 1.5 : 1);
        const dir: Aim = aim0;
        if (!keep && !this.accurate && t - this.gotAt < this.hold + T.missWait) {
          // A hasty shot: off to one side of a rival, or straight anyway if no such chance comes.
          const o = this.anyoneAhead(range);
          if (o) {
            if (this.linedAt < 0) this.linedAt = t;
            if (this.clearShot(o) && this.wideShot(dir, range)) { this.press(dir, 'wide', o.id); return; }
            if (t - this.linedAt > T.missWait) this.accurate = true;
          }
        } else if (!keep) {
          let near: Racer | null = null, nd = range;
          for (const o of race.racers) {
            if (o.id === me.id) continue;
            const d = ctx.course.delta(loc.p, o.loc.p) * dir;
            if (d < 3 || d > range) continue;
            if (this.clearShot(o)) {
              if (this.onLine(o, dir, tol) && (end || this.flight >= T.shotMinTime)) { this.press(dir, 'attack', o.id); return; }
              if (d < nd) { nd = d; near = o; }
            }
          }
          const o2 = dir > 0 && (this.backward || end) ? this.behind(T.backGap * eager, 3) : null;
          if (o2 && this.clearShot(o2, 0.3) && this.onLine(o2, -1, tol) && (end || this.flight >= T.shotMinTime * 1.1)) { this.press(-1, 'attack', o2.id); return; }
          if (near && nd < range * 0.7 && this.straight(nd)) {
            const ol = b.other(near);
            if (ol && Math.abs(ol.offset - b.view.preferred) < 5) b.lanes.aim = ol.offset;
          }
        } else if (dir > 0) {
          // Keepers only answer a rival right on their tail.
          const o2 = this.behind(T.backGap * eager, 1.5);
          if (o2 && me.place > 1 && this.onLine(o2, -1, T.shotTol) && this.flight >= T.shotMinTime * 1.1 && this.clearShot(o2, 0.6)) { this.press(-1, 'attack', o2.id); return; }
        }
        if (!this.sensible && t > this.sloppyAt && this.dispose(def) === aim0 && this.wideShot(aim0, range)) { this.press(aim0, 'timed'); return; }
        break;
      }
      case 'homing_projectile': {
        if (aim0 < 0) {
          const o = this.behind(1, 3);
          if (o && !keep && this.clearShot(o)) { this.press(-1, 'attack', o.id); return; }
          break;
        }
        if (keep) break;
        const o = this.prey(1);
        if (o && this.clearShot(o, Math.max(0.6, (o.dist - me.dist) / (V * 0.8)))) {
          const d = o.dist - me.dist, g = d / V;
          const max = Math.min(this.range(def) / V, (relaxed ? T.seekerMax * 1.6 : T.seekerMax * eager));
          const oi = race.items.racers[o.id];
          const shielded = !!oi.held || !!effectOf(oi, 'guard');
          if (g >= T.seekerMin && g <= max && finishIn(race, o) > T.lateHold + g && (!shielded || relaxed || !this.sensible || held > this.hold * T.seekerShielded)) { this.press(1, 'attack', o.id, 2.5); return; }
        }
        if (!o && me.place === 1 && relaxed && !this.sensible) {
          const bk = this.behind(T.backTime, 2.5);
          if (bk && this.clearShot(bk)) { this.press(-1, 'attack', bk.id); return; }
        }
        break;
      }
      case 'trap': {
        if (keep || !ground) break;
        // Steering is sluggish on water, so traps dropped there are hard to avoid.
        if (k.onWater && !end) break;
        if (aim0 > 0) {
          const o = this.lobTarget(this.range(def), 3);
          if (o) { this.press(1, 'attack', o.id, 3); return; }
          break;
        }
        const chaser = this.behind(T.trapChaser * eager, T.trapAlign);
        if (chaser && !this.pointBlank && !end && me.dist - chaser.dist < V * T.trapMin) break;
        if (end || (chaser && !this.clearShot(chaser))) break;
        if (this.crowded()) break;
        if (chaser) { this.press(-1, 'attack', chaser.id, 2.5); return; }
        const chaser2: Racer | null = racerBehind(b);
        if (chaser2 && me.dist - chaser2.dist < V * 2 && !this.allowed(chaser2)) break;
        if (chaser2 && chaser2.dist > me.dist - V * 6 && this.inZone()) { this.press(-1, 'zone'); return; }
        break;
      }
      case 'leader_attack': {
        const tid = systemTarget(race.items, me.id, 1);
        const lead = tid !== undefined ? race.racers[tid] : race.racers[race.order.find((i) => !race.racers[i].finished && !race.racers[i].out) ?? 0];
        if (!lead || lead.id === me.id || lead.finished || lead.out) return;
        // Don't stack on another attack.
        if (t - ctx.lastLeader < T.leaderGap) return;
        if (finishIn(race, lead) < T.lateHold + 4) return;
        const busy = t - ctx.lastHit[lead.id] < T.minGrace * 0.7 || !!ctx.stunned[lead.id] || !!effectOf(race.items.racers[lead.id], 'invincible') || lead.kart.invulnTime > 0;
        if (busy && held < this.delay + 4 && !end) return;
        ctx.lastLeader = t;
        this.press(aim0, 'timed', lead.id, 4);
        return;
      }
      case 'invincibility': {
        if (b.invincible || b.routes.needsBoost > 0) return;
        if (end) { this.press(aim0, 'end'); return; }
        const lead = racerAhead(race, me);
        if (lead && !this.hasty && lead.dist - me.dist < V * Math.min(T.invTraffic, Math.max(4, defDuration(def)) * 0.5)) { this.press(aim0, 'crowd'); return; }
        if (!this.sensible || t - this.gotAt > T.invWait * (0.75 + 0.4 * persona.patience)) {
          if (this.save && t - this.gotAt < T.invWait + 2 && b.routes.saveTarget(T.invWait + 3, 0.5)) return;
          this.press(aim0, 'timed');
        }
        return;
      }
      case 'defense': {
        if (b.guarded) return;
        const rad = Math.min(def.range || ROLE_DEFAULTS.defense[0], T.defenseMax);
        if (end) { this.press(aim0, 'end'); return; }
        const front = me.place <= T.guardPlaceSeeker + 2 && this.sensible;
        const lead = front || ((this.wary || this.sensible) && held < this.hold * T.guardExtend);
        const o = this.rivalWithin(rad);
        if (o) {
          if (def.hitTier !== null) { if (this.clearShot(o)) { this.press(aim0, 'attack', o.id); return; } }
          else if (!lead && (this.rivalWithin(rad, true) || (loc.halfWidth < T.narrowHalf + 2 && persona.aggression > 0.4) || relaxed || !this.sensible)) { this.press(aim0, 'crowd'); return; }
        }
        if (lead && !(full && rowT < T.dumpLead && this.dumpOk && held > this.hold)) return;
        break;
      }
      case 'economy': {
        if (k.coins < race.session.t.coins.max) { this.press(aim0, 'coins'); return; }
        if (rowT < T.dumpLead + 0.6 || full) { this.press(aim0, 'dump'); return; }
        break;
      }
      case 'area_blast': {
        const rad = T.blastRadius;
        const o = this.lobTarget(this.range(def), rad);
        if (o) { this.press(1, 'attack', o.id, 3); return; }
        const bk = this.behind(T.backTime * 1.5 * eager * (relaxed ? 1.3 : 1), rad);
        if (bk && me.dist - bk.dist > Math.max(T.blastSafe, V * T.blastMin) && this.clearShot(bk)) { this.press(-1, 'attack', bk.id, 3); return; }
        break;
      }
      case 'tether': {
        if (!ground || effectOf(it, 'pulling') || view.busy) return;
        if (!end && this.tight(T.tightLook * 0.6)) break;
        const range = this.range(def);
        const o = this.tetherPrey(def);
        if (o && this.clearShot(o)) {
          const oi = race.items.racers[o.id];
          const d = Math.hypot(o.kart.pos.x - k.pos.x, o.kart.pos.z - k.pos.z);
          const cone = Math.abs(wrapAngle(headingOf(o.kart.pos.x - k.pos.x, o.kart.pos.z - k.pos.z) - k.heading));
          const split = b.routes.choice !== 0 || o.loc.route !== me.loc.route || this.forkWithin(d);
          if (d > T.tetherMin && d <= range && cone < T.tetherCone && !split && !effectOf(oi, 'guard') && (!oi.held || relaxed)) { this.press(aim0, 'attack', o.id, Math.min(3, defDuration(def))); return; }
        }
        // Without a target it is a plain boost.
        if ((relaxed || !this.sensible) && !o && k.boostTime <= 0.1 && this.straight(V) && b.headingErr < 0.3) { this.press(aim0, 'straight'); return; }
        break;
      }
      default: { const never: never = def.role; void never; return; }
    }

    if (end) {
      // Wait a moment for a real target, then spend regardless.
      const a = this.dispose(def);
      if (a !== 0 && left < (T.endSpend + (this.charges - 1) * 0.8) * 0.7) this.press(a, 'end');
      return;
    }
    if (def.role === 'boost' && this.save && this.savesBoost(def)) return;
    if (this.maybeDump(def, rowT, value, reserve)) return;
    if (held > this.hold && !keep) {
      const a = this.dispose(def);
      if (a === 0) return;
      this.press(a, 'timeout');
    }
  }

  /** True when a shot now would pass beside every rival in reach. */
  private wideShot(dir: Aim, range: number): boolean {
    const { race, me, ctx, loc } = this.b;
    for (const o of race.racers) {
      if (o.id === me.id || o.out) continue;
      const d = ctx.course.delta(loc.p, o.loc.p) * dir;
      if (d > -3 && d < range && (d < 6 || this.missBy(o, dir) < Math.max(T.missMin, this.along * T.missSlope))) return false;
    }
    return true;
  }

  /** Whether the next charge is owed to a shortcut ahead. Spare charges may be spent. */
  private savesBoost(def: ItemDef): boolean {
    const r = this.b.routes.saveTarget(this.saveReach, Math.min(defValue(def), 0.5) + T.saveEdge);
    return !!r && this.b.routes.boostsHeld() <= (r.info.boosts ?? 0);
  }

  /** Safe direction to get rid of an item, 0 to wait. */
  private dispose(def: ItemDef): Aim {
    const b = this.b, { race, me } = b;
    switch (def.role) {
      case 'homing_projectile': {
        const o = def.aim < 0 ? null : this.prey(1);
        const back: Aim = this.behind(T.clearBack, 14) ? 0 : -1;
        if (o && (o.dist - me.dist < this.range(def) * 2.5 || finishIn(race, o) < T.lateHold + 8)) {
          const g = (o.dist - me.dist) / race.topSpeed;
          return this.allowed(o) && g >= T.seekerMin && finishIn(race, o) > T.lateHold + g ? 1 : back;
        }
        return o && def.aim > 0 ? 1 : back;
      }
      case 'tether': {
        const o = this.tetherPrey(def);
        return o && !this.allowed(o) ? 0 : this.selfAim(def);
      }
      case 'straight_projectile': case 'area_blast': {
        const a = this.harmless(def);
        if (this.endgame && (a < 0 ? this.behind(T.clearBack, 8) : this.anyoneAhead(this.range(def)))) return 0;
        if (a < 0 && this.protectedBehind(this.range(def))) { const o = this.anyoneAhead(this.range(def)); return o && !this.allowed(o) ? 0 : 1; }
        if (a > 0) { const o = this.anyoneAhead(this.range(def)); if (o && !this.allowed(o)) return this.protectedBehind(30) ? 0 : -1; }
        return a;
      }
      case 'trap': {
        const o = this.behind(1.5, 4);
        if (this.endgame && race.racers.some((q) => q.id !== me.id && !q.finished && !q.out && q.dist < me.dist)) return 0;
        if (!this.freeing && this.behind(T.trapMin, 6)) return 0;
        return o && !this.allowed(o) ? 0 : this.selfAim(def);
      }
      case 'boost': {
        return this.tight(T.tightLook) && finishIn(race, me) > 3 ? 0 : this.selfAim(def);
      }
      default: return this.selfAim(def);
    }
  }

  private protectedBehind(m: number): boolean {
    const o = this.behind(m / this.b.race.topSpeed, 6);
    return !!o && !this.allowed(o);
  }

  private maybeDump(def: ItemDef, rowT: number, value: number, reserve: ItemDef | undefined): boolean {
    if (!reserve || !this.dumpOk || this.charges > 2) return false;
    if (rowT > T.dumpLead + 0.4 * (this.charges - 1) || rowT < 0.05) return false;
    const cheap = value <= T.dumpValue || def.role === 'boost' || (def.role === 'defense' && reserve.role === 'defense') || (this.b.race.time - this.gotAt > this.hold * T.relaxAt && defValue(reserve, reserve.charges) >= value);
    if (!cheap) return false;
    const a: Aim = this.dispose(def);
    if (a === 0) return false;
    return this.press(a, 'dump');
  }

  private anyoneAhead(m: number): Racer | null {
    const { race, me, ctx } = this.b;
    let best: Racer | null = null, bd = m;
    for (const o of race.racers) {
      if (o.id === me.id || o.out || o.finished) continue;
      const d = ctx.course.delta(me.loc.p, o.loc.p);
      if (d > 1 && d < bd) { bd = d; best = o; }
    }
    return best;
  }

  private prey(aim: 1 | -1): Racer | null {
    const { race, me } = this.b;
    const id = systemTarget(race.items, me.id, aim);
    return id === undefined ? racerAhead(race, me) : (race.racers[id] ?? null);
  }

  private tetherPrey(def: ItemDef): Racer | null {
    const { race, me } = this.b;
    const id = systemTarget(race.items, me.id, def.aim);
    return id === undefined ? this.anyoneAhead(this.range(def)) : (race.racers[id] ?? null);
  }

  /** Hold a boost a moment longer to escape an incoming strike. */
  private awaitingStrike(it: RacerItems): boolean {
    if (!this.threatOk || this.threatDone) return false;
    for (const th of it.threats) if (th.kind === 'hunter' && th.entity === this.threatKey && th.eta < 3) return true;
    return false;
  }

  private forkWithin(d: number): boolean {
    if (this.b.me.loc.route !== 0) return false;
    for (const r of this.b.ctx.branches) {
      const x = this.b.ctx.course.delta(this.b.me.loc.p, r.p0);
      if (x > 0 && x < d * 0.6) return true;
    }
    return false;
  }

  private rivalWithin(rad: number, pair = false): Racer | null {
    const { race, me } = this.b;
    let found: Racer | null = null, n = 0;
    for (const o of race.racers) {
      if (o.id === me.id || o.out || o.finished) continue;
      if (Math.hypot(o.kart.pos.x - me.kart.pos.x, o.kart.pos.z - me.kart.pos.z) < rad) { found ??= o; n++; }
    }
    return pair && n < 2 ? null : found;
  }

  /** Rival who will reach a lob's landing point between the moment it lands and the moment I do. */
  private lobTarget(range: number, rad: number): Racer | null {
    const { race, me, ctx, loc } = this.b;
    let best: Racer | null = null, bd = -Infinity;
    for (const o of race.racers) {
      if (o.id === me.id) continue;
      const d = ctx.course.delta(loc.p, o.loc.p);
      if (d < T.blastSafe || d > range) continue;
      const arrive = d + o.kart.speed * T.blastLead;
      if (arrive > range || arrive < range - o.kart.speed * 0.6 - rad) continue;
      const ol = this.b.other(o);
      if (!ol || Math.abs(ol.offset - loc.offset) > T.blastAlign) continue;
      if (d > bd && this.allowed(o)) { bd = d; best = o; }
    }
    return best;
  }

  private crowded(): boolean {
    const { race, ctx, loc } = this.b;
    let zone = 0, all = 0;
    for (const e of race.items.entities) {
      if (e.kind !== 'trap') continue;
      all++;
      if (Math.abs(ctx.course.delta(e.p, loc.p)) < T.trapZoneLen) zone++;
    }
    return zone >= T.trapZoneCap || all >= T.trapPerRoute;
  }

  private inZone(): boolean {
    const { ctx, route, loc, me } = this.b;
    if (Math.abs(loc.offset) > loc.halfWidth - 0.5) return false;
    for (const f of ctx.features[route.index]) {
      const d = ds(route, loc.s, f.s0);
      const inside = d <= 1 && d + (f.s1 - f.s0) >= -3;
      if (f.kind === 'trapZone' && inside) return true;
      if (f.kind === 'boostPad' && inside && Math.abs(f.offset - loc.offset) <= f.halfWidth + 0.5) return true;
    }
    if (me.kart.landImpact > 0.2) return true;
    if (loc.halfWidth < T.narrowHalf && route.index === 0 && this.b.rng.item.chance(0.15)) return true;
    const a = ctx.nav.nextApex(route.index, loc.s - 6, 12);
    // Mid-drift in a tight bend nobody can steer round it.
    return !!a && Math.abs(ds(route, a.s, loc.s)) < 6 && loc.offset * a.dir > 0 && !tightAhead(ctx.course, route.index, loc.s, -10, 10);
  }
}

function racerBehind(b: Brain): Racer | null {
  const id = b.race.order[b.me.place];
  if (id === undefined) return null;
  const r = b.race.racers[id];
  return r.finished || r.out ? null : r;
}
