// Lane chooser: interest minus danger across the corridor, with hysteresis.
import { makeLoc, type CourseSample, type EdgeKind } from '../../race/course';
import type { Brain } from './brain';
import { ahead, ds, effectOf, innerRadius, isInvincible, lowerBound } from './context';
import { TACTICS_TUNING, clamp } from './tuning';

const T = TACTICS_TUNING.lane;
const MAX = 32;

export type LaneMode = 'line' | 'pass' | 'follow' | 'draft' | 'defend' | 'avoid' | 'seek' | 'aim' | 'ram' | 'space' | 'busy';

/** Corridor limit on one side. */
function limit(s: CourseSample, side: 1 | -1, scale: number): number {
  const e: EdgeKind = side > 0 ? s.edgeL : s.edgeR;
  let inset = T.inset[e] ?? T.inset.wall;
  // Keep narrow roads usable.
  inset = Math.min(inset * scale, s.halfWidth * 0.6);
  return Math.max(0, s.halfWidth - inset);
}

export class LaneBrain {
  mode: LaneMode = 'line';
  /** Held choice. When `free`, the output just follows view.preferred. */
  private free = true;
  private target = 0;
  private since = -1e9;
  private lastDir = 0;
  private anchor = -1;
  lo = 0;
  hi = 0;
  private pref = 0;
  private routeIdx = -1;

  // interest spots
  private ni = 0;
  private iD = new Float64Array(MAX);
  private iW = new Float64Array(MAX);
  private iR = new Float64Array(MAX);
  private iK = new Int32Array(MAX);
  // danger spots
  private nd = 0;
  private dD = new Float64Array(MAX);
  private dW = new Float64Array(MAX);
  private dR = new Float64Array(MAX);
  private dS = new Float64Array(MAX);
  private dBlock = new Uint8Array(MAX);

  // traffic nearby
  private nk = 0;
  private kId = new Int32Array(MAX);
  private kDs = new Float64Array(MAX);
  private kOff = new Float64Array(MAX);
  private kV = new Float64Array(MAX);

  passId = -1;
  private passSide = 1;
  private passAt = 0;
  private passCool = -1e9;
  draftId = -1;
  private draftAt = 0;
  private draftCool = -1e9;
  private draftSeen = -1;
  private defendUntil = -1e9;
  private defendAt = 0;
  private defended = false;
  /** For spacing moves the choice rides along with the preferred line; for spots it stays absolute at `at`. */
  private rel = 0;
  private relative = false;
  private at = 0;
  private sinceBusy = -1;
  private iS = new Float64Array(MAX);
  private hazDist = Infinity;
  private nHaz = 0;
  private hazT = 0;
  private aimAt = NaN;
  private aimUntil = 0;
  private freedAt = -1e9;
  private band = Infinity;

  /** Set by the item brain: line up with this offset. */
  aim = NaN;
  private seen = new Map<number, boolean>();
  private tmp = makeLoc();
  private scale: number;
  private fast: boolean;
  switches = 0;
  passes = 0;

  constructor(private readonly b: Brain) {
    this.fast = b.race.speedClass.scale >= T.fastClass;
    this.scale = this.fast ? T.fastScale : 1;
  }

  /** Called every tick to refresh the output. */
  emit(): void {
    const { plan, view, loc, ctx, route } = this.b;
    if (view.busy || this.mode === 'busy' || this.paused) plan.offset = view.preferred;
    else if (this.free) {
      const s = ctx.course.sampleAt(route.index, loc.s);
      plan.offset = clamp(view.preferred, -limit(s, -1, 1), limit(s, 1, 1));
      plan.urgency = T.urgencyIdle;
    } else if (this.relative) plan.offset = clamp(view.preferred + this.rel, this.lo, this.hi);
    else {
      let o = this.target;
      if (ctx.offsetFrame === 'line') {
        // Express the spot so that a driver shifting its whole line sideways reaches it there.
        const ahead0 = ds(route, loc.s, this.at);
        if (ahead0 > 0) o -= (ctx.nav.lineOffset(route.index, loc.s + ahead0) - ctx.nav.lineOffset(route.index, loc.s)) * (0.5 + 0.5 * this.b.skill.lineBlend);
      }
      plan.offset = clamp(o, this.lo, this.hi);
    }
    if (view.busy) plan.urgency = T.urgencyIdle;
  }

  reset(): void {
    this.mode = 'busy';
    this.free = true;
    this.freedAt = -1e9;
    this.passId = this.draftId = -1;
    this.defendUntil = -1e9;
    this.anchor = -1;
    this.b.plan.urgency = 0;
    this.b.plan.maxSpeed = Infinity;
  }

  /** Brief interruptions (crests, hops) keep passes and drafts alive. */
  pause(): void {
    const { race, me, plan, view } = this.b;
    if (this.sinceBusy < 0) this.sinceBusy = race.time;
    const m = me.kart.mode;
    if (view.busy && m !== 'knocked' && m !== 'recover' && m !== 'countdown' && race.time - this.sinceBusy < T.grace) {
      plan.urgency = 0; plan.maxSpeed = Infinity; this.paused = true;
      return;
    }
    this.reset();
  }
  private paused = false;

  private interest(d: number, w: number, r: number, key: number, dist = 0): void {
    if (this.ni >= MAX) return;
    const i = this.ni++;
    this.iS[i] = dist;
    this.iD[i] = clamp(d, this.lo, this.hi); this.iW[i] = w; this.iR[i] = r; this.iK[i] = key;
  }

  private danger(d: number, w: number, r: number, soft: number, near = false): void {
    if (this.nd >= MAX) return;
    const i = this.nd++;
    this.dD[i] = d; this.dW[i] = w; this.dR[i] = r; this.dS[i] = soft;
  }

  private dangerAt(d: number): number {
    let sum = 0;
    const me = this.b.loc.offset;
    for (let i = 0; i < this.nd; i++) {
      const x = Math.abs(d - this.dD[i]) - this.dR[i];
      if (x <= 0) sum += this.dW[i];
      else if (x < this.dS[i]) sum += this.dW[i] * 0.5 * (1 - x / this.dS[i]);
      // Never steer through an obstacle alongside.
      if (this.dBlock[i] && (this.dD[i] - me) * (this.dD[i] - d) < 0 && Math.abs(this.dD[i] - me) > 0.8) sum += T.kartDanger;
    }
    return sum;
  }

  private score(d: number, cur: number): number {
    const off = Math.abs(d - this.pref);
    let sc = T.prefWeight * Math.max(0, 1 - off / T.prefWidth);
    sc -= T.moveCost * Math.abs(d - cur);
    sc -= 0.04 * off;
    // Strongest spot plus a little from the rest, so a row of pickups doesn't smear.
    let top = 0, rest = 0;
    for (let i = 0; i < this.ni; i++) {
      const x = Math.abs(d - this.iD[i]);
      const r = this.iR[i];
      if (x >= r) continue;
      const v = this.iW[i] * (1 - (x / r) * (x / r));
      if (v > top) { rest += top * 0.3; top = v; } else rest += v * 0.3;
    }
    sc += top + Math.min(rest, 0.6);
    const near = Math.abs(d - cur);
    if (near < 1) sc += T.stability * (1 - near);
    return sc - this.dangerAt(d);
  }

  private notice(key: number, lift = 0): boolean {
    let v = this.seen.get(key);
    if (v === undefined) {
      if (this.seen.size > 96) this.seen.clear();
      const a = this.b.skill.awareness;
      v = this.b.rng.lane.chance(a > 0 ? a + (1 - a) * lift : 0);
      this.seen.set(key, v);
    }
    return v;
  }

  private hazard(key: number, dist: number, off: number, rad: number, horizon: number, solid: boolean, vs = 0, vd = 0, trap = false): void {
    const v = Math.max(this.b.me.kart.speed, 8);
    const close = v - vs;
    if (dist < -2.5 || (close < 0.5 && dist > 6)) return;
    const ttc = Math.max(0, dist) / Math.max(close, 4);
    if (ttc > horizon) return;
    const d = off + vd * ttc;
    let w = T.hazardDanger * (1.3 - 0.5 * (ttc / horizon));
    const seen = solid || this.notice(key, trap ? T.trapNotice : 0);
    if (trap) rad += T.trapInflate;
    if (!seen) w *= T.unseenScale;
    if (seen && dist < this.hazDist) { this.hazDist = Math.max(0, dist); this.hazT = ttc; }
    this.danger(d, w, rad + T.hazardInflate, T.hazardSoft, ttc < 0.3);
  }

  update(): void {
    const b = this.b;
    const { ctx, me, view, race, loc, route, plan, persona, skill } = b;
    const c = ctx.course, k = me.kart, t = race.time, V = race.topSpeed;
    if (this.routeIdx !== route.index) { this.reset(); this.routeIdx = route.index; }
    const here = c.sampleAt(route.index, loc.s);
    if (me.wrongWay || (here.mode !== 'road' && here.mode !== 'water')) { this.reset(); return; }
    if (view.busy || k.mode === 'knocked' || k.mode === 'recover') { this.pause(); return; }
    this.sinceBusy = -1; this.paused = false;
    if (this.mode === 'busy') this.mode = 'line';

    const v = Math.max(k.speed, 0);
    const ve = Math.max(v, V * 0.5);
    const look = clamp(ve * T.lookTime, T.lookMin, T.lookMax);
    const mid = c.sampleAt(route.index, loc.s + look * 0.5), far = c.sampleAt(route.index, loc.s + look);
    const sc = k.onWater || here.mode === 'water' ? T.waterScale : 1;
    this.lo = -Math.min(this.lim(mid, -1, sc), this.lim(far, -1, sc), this.lim(here, -1, sc) + 1.5);
    this.hi = Math.min(this.lim(mid, 1, sc), this.lim(far, 1, sc), this.lim(here, 1, sc) + 1.5);
    const pref = (this.pref = clamp(view.preferred, this.lo, this.hi));
    if (race.phase === 'countdown') return;

    this.ni = this.nd = this.nk = 0;
    this.hazDist = Infinity;
    const horizon = (this.fast ? T.hazardTimeFast : T.hazardTime) + (k.onWater ? 0.4 : 0);
    const immune = b.invincible;

    // Authored hazards and gaps that leave room to pass. Zones spanning the road are the driver's job.
    const feats = ctx.features[route.index];
    let noPass = false;
    for (let i = 0; i < feats.length; i++) {
      const f = feats[i];
      if (f.kind !== 'noOvertake' && f.kind !== 'gap' && f.kind !== 'hazard') continue;
      const d0 = ds(route, loc.s, f.s0), d1 = d0 + (f.s1 - f.s0);
      if (d1 <= 0 || d0 > ve * horizon + 10) continue;
      if (f.kind === 'noOvertake') { if (d0 < look) noPass = true; continue; }
      const def = f.kind === 'hazard' && f.ref ? ctx.trackHazards.get(f.ref) : undefined;
      if (def === 'moving') continue;
      if (def === 'slow' && immune) continue;
      const hw = c.sampleAt(route.index, f.s0).halfWidth;
      if (Math.max(hw - (f.offset + f.halfWidth), f.offset - f.halfWidth + hw) < 3) continue;
      this.hazard(-1000 - i, Math.max(d0, 0), f.offset, f.halfWidth + 0.3, horizon, true);
    }
    if (ctx.hasMovers) this.movers(ve, horizon);
    const ext = ctx.hazardList;
    for (let i = 0; i < ext.length; i++) {
      const h = ext[i];
      if (h.route === route.index) this.hazard(-1e6 - h.id, ds(route, loc.s, h.s), h.offset, h.radius, horizon, !!h.solid, h.vs ?? 0, h.vd ?? 0);
    }

    // Item entities.
    const items = race.items;
    if (items.enabled && !immune) {
      const trapH = (this.fast ? T.trapTimeFast : T.trapTime) + (k.onWater ? 0.4 : 0);
      const reach = ve * Math.max(horizon, trapH) + 20;
      for (let i = 0; i < items.entities.length; i++) {
        const e = items.entities[i];
        if (e.phase === 'fade' || e.kind === 'tether') continue;
        if (e.owner === me.id && e.age < T.ownGrace) continue;
        if (Math.abs(c.delta(loc.p, e.p)) > reach) continue;
        const homing = e.kind === 'seeker' || e.kind === 'hunter';
        const landing = (e.phase === 'lob' || e.phase === 'windup') && e.landing;
        if (homing && !landing && e.phase !== 'windup' && e.phase !== 'strike') continue;
        if (homing && e.target === me.id) continue; // can't sidestep a locked-on seeker
        if (b.guarded && (e.kind === 'trap' || e.kind === 'shot')) continue;
        let es = e.s, eo = e.offset, vs = 0, vd = 0;
        if (e.kind === 'hunter' && e.target >= 0) {
          const victim = b.other(race.racers[e.target]);
          if (victim && e.phase === 'windup') { const d = ds(route, loc.s, victim.s); if (Math.abs(d) < 20) this.danger(victim.offset, T.hazardDanger, T.strikeRadius + 1, T.hazardSoft, Math.abs(d) < 4); }
          continue;
        }
        let smp = here;
        if (landing || e.route !== route.index) {
          if (route.index !== 0 && (e.p < route.p0 || e.p > route.p1)) continue;
          const p = landing ? e.landing! : e.pos;
          if (Math.abs(p.y - k.pos.y) > T.heightGap + 4) continue;
          const l = c.locateOn(route.index, p.x, p.y, p.z, c.routeS(route.index, e.p), this.tmp);
          es = l.s; eo = l.offset;
          smp = route.samples[l.index];
          if (Math.abs(eo) > l.halfWidth + e.radius) continue;
        } else if (e.kind === 'shot') {
          smp = c.sampleAt(route.index, es);
          if (Math.abs(e.pos.y - smp.pos.y) > T.heightGap + 4) continue;
          vs = e.vel.x * Math.sin(-smp.heading) - e.vel.z * Math.cos(smp.heading);
          vd = e.vel.x * smp.left.x + e.vel.z * smp.left.z;
        }
        let rad = e.radius;
        if (e.kind === 'blast') rad = Math.max(rad, (innerRadius(e) || T.blastRadius) * 1.1);
        const dist = ds(route, loc.s, es);
        const trap = e.kind === 'trap';
        this.hazard(e.id, dist, eo, rad, trap ? trapH : Math.min(horizon, e.kind === 'burst' && e.life > 0 ? Math.max(0.2, e.life - e.age) : horizon), false, vs, vd, trap);
      }
    }

    this.nHaz = this.nd;

    // Traffic.
    const scan = V * T.passTime + 10;
    if (race.mode !== 'clock_run') for (const o of race.racers) {
      if (o.id === me.id || o.out || o.kart.mode === 'recover' || o.kart.ghostTime > 0) continue;
      const dp = c.delta(loc.p, o.loc.p);
      if (dp < -V || dp > scan + 10) continue;
      if (Math.abs(o.kart.pos.y - k.pos.y) > T.heightGap + Math.abs(dp) * 0.3) continue;
      const ol = b.other(o);
      if (!ol || this.nk >= MAX) continue;
      const i = this.nk++;
      this.kId[i] = o.id; this.kDs[i] = ds(route, loc.s, ol.s); this.kOff[i] = ol.offset; this.kV[i] = o.kart.speed;
    }

    let mode: LaneMode = 'line';
    let urgency: number = T.urgencyIdle;
    plan.maxSpeed = Infinity;
    const bendFar = c.sampleAt(route.index, loc.s + ve * 1.5);
    const curv = Math.max(Math.abs(here.curvature), Math.abs(far.curvature), Math.abs(bendFar.curvature));
    const cornering = curv > T.bendCurv || k.driftDir !== 0;
    // Away from hazards, keep to a band around the line in corners so drifts survive.
    const shiftCap = cornering ? T.bendShift : T.wideShift;
    const boosting = view.boosting || (k.boostTime > 0 && k.boostSource !== 'coin');

    if (immune) {
      this.passId = this.draftId = -1;
      let bi = -1;
      for (let i = 0; i < this.nk && !cornering; i++) {
        const d = this.kDs[i];
        // Stick with the rival already chased.
        if (d > 0 && d < V * 1.5 && this.anchor === 3000 + this.kId[i]) { bi = i; break; }
        if (d > 4 && d < V * 1.5 && Math.abs(this.kOff[i] - loc.offset) < T.ramDetour && (bi < 0 || d < this.kDs[bi])) bi = i;
      }
      if (bi >= 0) { this.interest(this.kOff[bi], T.ramWeight * (0.6 + 0.8 * persona.aggression), 2, 3000 + this.kId[bi], this.kDs[bi]); mode = 'ram'; urgency = 0.6; }
    } else {
      // Nearest kart in the path.
      const cur = this.free ? pref : this.target;
      let lead = -1;
      for (let i = 0; i < this.nk; i++) {
        const d = this.kDs[i];
        if (d <= 1 || d > V * T.passTime) continue;
        if (Math.abs(this.kOff[i] - loc.offset) > T.kartClear + 0.3 && Math.abs(this.kOff[i] - cur) > T.kartClear) continue;
        if (lead < 0 || d < this.kDs[lead]) lead = i;
      }

      // Draft.
      let di = this.find(this.draftId);
      if (this.draftId >= 0) {
        const o = race.racers[this.draftId];
        const over = di < 0 || this.kDs[di] < 1.5 || this.kDs[di] > (T.draftSeek + 6) * race.speedClass.scale || t - this.draftAt > T.draftTime + (k.drafting ? 1 : 0);
        if (boosting && di >= 0 && !noPass) { this.endDraft(t); this.startPass(di, t); }
        else if (over || boosting || o.kart.speed < V * T.draftSpeed || noPass) this.endDraft(t);
        di = this.find(this.draftId);
      }
      let pi = this.find(this.passId);
      if (this.passId >= 0) {
        if (pi < 0 || this.kDs[pi] < -2.5) { if (pi >= 0) this.passes++; this.passId = -1; pi = -1; }
        else {
          const room = this.room(pi, this.passSide);
          if ((room < T.passKeep && this.kDs[pi] > 2) || (curv > T.bendCurv && this.kDs[pi] > 8 && !boosting) || t - this.passAt > T.passMax || this.kDs[pi] > V * T.passTime * 1.4) {
            this.passId = pi = -1; this.passCool = t + T.passCooldown;
          }
        }
      }
      const closeMin = V * (T.passClose - T.passAggr * persona.aggression);
      if (pi < 0 && di < 0 && !noPass) {
        if (lead >= 0) {
          const closing = v - this.kV[lead];
          const draftable = !boosting && t >= this.draftCool && closing < V * T.draftMaxClose && this.canDraft(lead) && this.kDs[lead] >= T.draftMin;
          if (draftable && this.rollDraft(lead)) { di = lead; this.startDraft(lead, t); }
          else if (((closing > closeMin && !cornering) || (boosting && closing > closeMin * 0.5 && curv < T.bendCurv)) && t >= this.passCool) {
            // Big closing speeds start early; small ones wait until near.
            if (this.kDs[lead] < Math.max(V * 0.5, closing * 6) || (boosting && this.kDs[lead] < V * 0.8)) { if (this.startPass(lead, t)) pi = lead; else this.passCool = t + 0.5; }
          }
        } else if (!boosting && !cornering && t >= this.draftCool) {
          for (let i = 0; i < this.nk; i++) {
            if (this.kDs[i] < T.draftMin || !this.canDraft(i) || Math.abs(v - this.kV[i]) > V * 0.05) continue;
            if (this.rollDraft(i)) { di = i; this.startDraft(i, t); break; }
            if (this.draftSeen === this.kId[i]) break;
          }
        }
      }

      for (let i = 0; i < this.nk; i++) {
        const d = this.kDs[i], o = this.kOff[i];
        const riskKart = isInvincible(race, race.racers[this.kId[i]]);
        if (riskKart && Math.abs(d) < V * 1.2) { this.danger(o, T.hazardDanger, T.kartClear + 0.8, T.kartSoft, Math.abs(d) < 5); continue; }
        const closing = v - this.kV[i];
        if (Math.abs(d) < 2.6) this.danger(o, T.kartDanger * (cornering ? 0.6 : 1), T.kartClear + (items.enabled && effectOf(items.racers[this.kId[i]], 'guard') ? 0.6 : 0), T.kartSoft, true);
        else if (i === di) continue;
        else if (d > 0) {
          const ttc = closing > 0.1 ? (d - 2.5) / closing : 99;
          if (i === pi) this.danger(o, T.kartDanger, T.kartClear, T.kartSoft * 0.5, d < 6);
          else if ((ttc < T.contactTime || (d < 7 && closing > -0.5)) && !(t < T.gridHold && d > 7) && !noPass && (!cornering || ttc < 0.6)) this.danger(o, T.kartDanger * clamp(1.2 - ttc / T.contactTime, 0.4, 1), T.kartClear, T.kartSoft, ttc < 0.4 || d < 5);
        }
      }

      if (pi >= 0) {
        const o = this.kOff[pi];
        let tgt = o + this.passSide * T.passOffset;
        // Use the preferred line when it already clears the rival on this side.
        if ((pref - o) * this.passSide > T.passOffset && (pref - o) * this.passSide < T.passOffset + 3) tgt = pref;
        this.interest(tgt, T.passWeight, 2.5, 1000 + this.passId, this.kDs[pi]);
        mode = 'pass'; urgency = T.urgencyPass;
        if (this.kDs[pi] > 0 && Math.abs(o - loc.offset) < 1.8 && this.kDs[pi] < Math.max(8, (v - this.kV[pi]) * 0.8)) plan.maxSpeed = Math.max(this.kV[pi], V * T.followMin) + Math.max(0, this.kDs[pi] - 4) * 0.3;
      } else {
        if (di >= 0) { this.interest(this.kOff[di], T.draftWeight, 1.5, 2000 + this.draftId, this.kDs[di]); mode = 'draft'; urgency = T.urgencySeek; }
        if (lead >= 0) {
          const d = this.kDs[lead];
          const gap = Math.max(4, V * T.followGap * (1.3 - 0.5 * persona.aggression));
          const blocked = d < gap && Math.abs(this.kOff[lead] - loc.offset) < 2;
          if (blocked && this.kV[lead] <= v + 0.5 && (lead !== di || d < 5)) {
            plan.maxSpeed = Math.max(V * T.followMin, this.kV[lead] - Math.max(0, 4 - d) * 0.5);
            if (lead !== di) mode = 'follow';
          }
        }
      }

      // One defensive move per straight.
      if (!noPass && this.passId < 0 && this.draftId < 0) {
        const straight = ctx.nav.straightAhead(route.index, loc.s);
        if (straight < V * 0.4) { this.defended = false; this.defendUntil = -1e9; }
        else if (!this.defended && straight > V * 2 && t > 6) for (let i = 0; i < this.nk; i++) {
          const d = -this.kDs[i];
          if (d < 6 || d > V * T.defendTime || this.kV[i] - v < V * 0.02) continue;
          this.defended = true;
          if (b.rng.lane.chance(persona.aggression * persona.aggression * T.defendChance * 1.4)) {
            this.defendUntil = t + T.defendHold;
            this.defendAt = clamp(this.kOff[i], pref - 4, pref + 4);
          }
          break;
        }
        if (t < this.defendUntil) { this.interest(this.defendAt, T.defendWeight, 2.5, 5000); mode = 'defend'; urgency = 0.5; }
      }
    }

    // Pickups, coins and pads.
    const seek = ve * T.seekTime;
    const n0 = this.ni;
    let seekDist = Infinity;
    const it = items.enabled ? items.racers[me.id] : undefined;
    if (it && items.pickups.length && !it.slots[1].id && race.totalDist - me.dist > V * 4) {
      const list = ctx.pickups[route.index];
      const base = (it.slots[0].id ? T.pickupSecond : T.pickupWeight) * (0.8 + 0.4 * persona.greed);
      for (let n = 0, i = lowerBound(list, loc.s); n < list.length; n++, i++) {
        if (i >= list.length) { if (!route.closed) break; i = 0; }
        const q = list[i], d = ahead(route, loc.s, q.s);
        if (d > seek || d < 0) break;
        if (!this.reachable(q.offset, d, ve)) continue;
        const st = items.pickups[q.id];
        if (!st || (!st.visible && st.respawn > (d / ve) * 0.8 - 0.1)) continue;
        const focus = 1.25 - 0.5 * (d / seek);
        this.interest(q.offset, base * focus + (q.double ? T.doubleBonus : 0), T.snap, 10000 + q.row, d);
        seekDist = Math.min(seekDist, d);
      }
    }
    const cap = race.session.t.coins.max;
    if (k.coins < cap && !me.finished) {
      const list = ctx.coins[route.index];
      const w = T.coinWeight * (0.4 + 1.2 * persona.greed);
      const detour = T.coinDetour * (0.5 + persona.greed);
      const mine: { available(r: number, c: number): boolean } | undefined = race.sim?.services?.gameplay?.coins;
      for (let n = 0, i = lowerBound(list, loc.s); n < list.length && n < 8; n++, i++) {
        if (i >= list.length) { if (!route.closed) break; i = 0; }
        const q = list[i], d = ahead(route, loc.s, q.s);
        if (d > seek * 0.8 || d < 0) break;
        if ((mine?.available ? !mine.available(me.id, q.i) : race.session.coins[q.i].respawn > 0) || Math.abs(q.offset - pref) > detour || !this.reachable(q.offset, d, ve)) continue;
        this.interest(q.offset, w * (1.3 - 0.6 * (d / seek)), T.snap, 9000, d);
        if (d < seekDist) seekDist = d;
        if (d > 2 && this.ni > n0 + 3) break;
      }
    }
    for (let i = 0; i < feats.length; i++) {
      const f = feats[i];
      if (f.kind !== 'boostPad') continue;
      const d = ahead(route, loc.s, f.s0);
      if (d < 0 || d > seek || !this.reachable(f.offset, d, ve)) continue;
      if (Math.abs(f.offset - pref) > T.padDetour * (0.6 + 0.5 * skill.lineBlend)) continue;
      const tgt = clamp(loc.offset, f.offset - f.halfWidth * 0.4, f.offset + f.halfWidth * 0.4);
      this.interest(tgt, T.padWeight * (0.6 + 0.5 * skill.lineBlend) * (1.3 - 0.6 * (d / seek)), Math.max(T.snap, f.halfWidth), 20000 + i, d);
      seekDist = Math.min(seekDist, d);
    }
    if (this.ni > n0 && (mode === 'line' || mode === 'defend')) { mode = 'seek'; urgency = T.urgencySeek; }
    if (Number.isFinite(this.aim)) { this.aimAt = this.aim; this.aimUntil = t + T.aimHold; }
    if (this.passId < 0 && t < this.aimUntil) {
      this.interest(this.aimAt, T.aimWeight, 1.5, 6000, look);
      if (mode === 'line') { mode = 'aim'; urgency = 0.6; }
    }

    if (this.nHaz === 0 && cornering && this.passId < 0) for (let i = 0; i < this.ni; i++) {
      const off = Math.abs(this.iD[i] - pref);
      if (off > shiftCap) this.iW[i] *= i >= n0 && mode === 'seek' ? T.bendSeek : 0.3;
    }
    this.tight = curv > TACTICS_TUNING.items.tightCurv;
    if (this.tight && this.nHaz > 0) {
      // Dodge narrowly in tight bends and stay off the walls.
      this.lo = Math.min(pref, this.lo + T.tightInset); this.hi = Math.max(pref, this.hi - T.tightInset);
    }
    this.band = this.nHaz === 0 ? shiftCap : this.tight ? T.tightDodge : Infinity;
    this.choose(pref, t, mode, urgency);
  }

  private tight = false;

  private hardDanger(d: number): boolean {
    for (let i = 0; i < this.nHaz; i++) if (Math.abs(d - this.dD[i]) < this.dR[i] + this.dS[i] * 0.5) return true;
    return false;
  }

  private release(mode: LaneMode): void {
    if (!this.free) this.freedAt = this.b.race.time;
    this.free = true; this.anchor = -1; this.b.plan.urgency = T.urgencyIdle;
    this.mode = mode === 'follow' ? 'follow' : 'line';
  }

  private choose(pref: number, t: number, mode: LaneMode, urgency: number): void {
    const { plan } = this.b;
    if (this.ni === 0 && this.nd === 0 && this.free) { this.release(mode); return; }
    let cur = clamp(this.free ? pref : this.relative ? pref + this.rel : this.target, this.lo, this.hi);
    let anchored = false;
    // Track a moving anchor without treating it as a switch.
    if (!this.free && this.anchor >= 0) {
      for (let i = 0; i < this.ni; i++) if (this.iK[i] === this.anchor) {
        anchored = true;
        if (this.anchor < 9000 && this.dangerAt(this.iD[i]) <= this.dangerAt(cur) + 0.01) cur = this.iD[i];
        break;
      }
    }
    const held = t - this.since;
    const dc = this.dangerAt(cur);
    const dp = this.dangerAt(pref);
    // Nothing left to hold on to: hand back to the line.
    if (!this.free && !anchored && this.ni === 0 && dp < 0.2 && dc < 0.5 && held >= T.hold) { this.release(mode); this.lastDir = Math.sign(pref - cur); this.since = t - T.hold; return; }

    let best = pref, bs = this.score(pref, cur);
    for (let i = 0; i < this.ni; i++) { const s = this.score(this.iD[i], cur); if (s > bs) { bs = s; best = this.iD[i]; } }
    const lo = Math.max(this.lo, pref - this.band), hi = Math.min(this.hi, pref + this.band);
    if (this.nd > 0) {
      const step = (hi - lo) / (T.bins - 1);
      for (let i = 0; i < T.bins; i++) { const d = lo + i * step; const s = this.score(d, cur); if (s > bs) { bs = s; best = d; } }
      for (let i = 0; i < this.nd; i++) for (let sg = -1; sg <= 1; sg += 2) {
        const d = this.dD[i] + sg * (this.dR[i] + this.dS[i] * 0.7);
        if (d < lo || d > hi) continue;
        const s = this.score(d, cur);
        if (s > bs) { bs = s; best = d; }
      }
    }
    const cs = this.score(cur, cur);
    const shift = best - cur;
    const dir = Math.sign(shift);
    const urgent = dc - this.dangerAt(best) > T.urgentDanger;
    const flip = !this.free && dir === -this.lastDir && held < T.reverseHold;
    const hold = this.free ? 0 : dir !== this.lastDir ? T.reverseHold : T.hold;
    const settled = !this.free || t - this.freedAt >= T.settle;
    // Loosen an unanchored hold so stability cannot pin it for good.
    const slack = !this.free && !anchored && held > 1.5 ? 0.45 : 0;
    let next = cur;
    const push = urgent && !(flip && dc - this.dangerAt(best) < T.urgentDanger + T.flipCost);
    if (Math.abs(shift) > T.minShift && (push || (settled && bs - cs + slack + (this.free || held > 1e6 ? T.enterEase : 0) > T.switchMargin && held >= hold))) {
      next = best;
      this.lastDir = dir;
      this.since = t;
      this.switches++;
    } else if (this.free) next = pref;

    let key = -1, kw = 0, ki = -1;
    for (let i = 0; i < this.ni; i++) if (Math.abs(this.iD[i] - next) < this.iR[i] * 0.6 && this.iW[i] > kw) { kw = this.iW[i]; key = this.iK[i]; ki = i; }
    if (Math.abs(next - pref) <= T.minShift && key < 0) { this.release(mode); return; }

    const moved = Math.abs(next - pref) > T.minShift;
    if (moved && mode !== 'pass') {
      if (this.hardDanger(pref) && dp > 0.3) { mode = 'avoid'; urgency = T.urgencyAvoid + (T.urgencyAvoidFar - T.urgencyAvoid) * clamp((this.hazT - 0.8) / 1.2, 0, 1); if (this.tight) urgency = Math.min(urgency, T.tightUrgency); }
      else if (key < 0) { if (mode !== 'follow') mode = 'space'; urgency = dp > 1.5 ? T.urgencySpace : 0.4; }
    }
    this.free = false;
    // Fixed spots stay put; spacing around traffic drifts with the line.
    this.relative = key < 0 && mode !== 'avoid' && this.nHaz === 0;
    this.at = this.b.loc.s + Math.max(0, ki >= 0 ? this.iS[ki] : mode === 'avoid' ? this.hazDist : 0);
    this.rel = next - pref;
    this.target = next;
    if (this.hazDist === Infinity && ki < 0) this.at = this.b.loc.s;
    this.anchor = key;
    this.mode = mode;
    plan.urgency = Math.max(urgency, 0.4);
  }

  /** Moving track hazards, predicted by the engine runtime where the kart will be. */
  private movers(v: number, horizon: number): void {
    const { ctx, route, loc, race } = this.b;
    const tr = ctx.course.track;
    if (!tr?.hazardsAt) return;
    const now = race.sim?.time ?? race.time;
    for (let n = 1; n <= 2; n++) {
      const tt = (horizon * n) / 2.5;
      const at = loc.s + v * tt;
      const q = ctx.course.poseAt(route.index, at, 0, this.pose);
      const hits = tr.hazardsAt(q, loc.halfWidth + 8, now + tt);
      for (const h of hits) {
        if (ctx.trackHazards.get(h.hazard.id) !== 'moving' || Math.abs(h.pos.y - q.y) > T.heightGap + 4) continue;
        const l = ctx.course.locateOn(route.index, h.pos.x, h.pos.y, h.pos.z, at, this.tmp);
        const d = ds(route, loc.s, l.s);
        if (Math.abs(d - v * tt) > 12) continue;
        const box = h.hazard.shape.box;
        const rad = box ? Math.max(box.half.x, box.half.z) : 1.5;
        this.danger(l.offset, T.hazardDanger, rad + T.hazardInflate, T.hazardSoft, d < 8);
        if (d < this.hazDist) { this.hazDist = Math.max(0, d); this.hazT = tt; }
      }
    }
  }
  private pose = { x: 0, y: 0, z: 0, heading: 0 };

  private lim(s: CourseSample, side: 1 | -1, sc: number): number {
    return limit(s, side, (side > 0 ? s.edgeL : s.edgeR) === 'drop' ? sc * this.scale : sc);
  }

  private find(id: number): number {
    if (id < 0) return -1;
    for (let i = 0; i < this.nk; i++) if (this.kId[i] === id) return i;
    return -1;
  }

  private reachable(d: number, dist: number, v: number): boolean {
    return Math.abs(d - this.b.loc.offset) <= 1 + (dist / v) * T.seekRate;
  }

  private room(i: number, side: number): number {
    return side > 0 ? this.hi - this.kOff[i] : this.kOff[i] - this.lo;
  }

  /** True when another rival occupies the passing lane. */
  private laneBusy(i: number, d: number): boolean {
    for (let j = 0; j < this.nk; j++) {
      if (j === i || Math.abs(this.kOff[j] - d) > T.kartClear) continue;
      if (this.kDs[j] > -3 && this.kDs[j] < this.kDs[i] + 15) return true;
    }
    return this.dangerAt(d) > 1;
  }

  private startPass(i: number, t: number): boolean {
    const { ctx, route, loc, race, persona } = this.b;
    const apex = ctx.nav.nextApex(route.index, loc.s, race.topSpeed * 4);
    let side = 0, bs = -Infinity;
    for (let sg = -1; sg <= 1; sg += 2) {
      const room = this.room(i, sg);
      if (room < T.passGap) continue;
      const d = clamp(this.kOff[i] + sg * T.passOffset, this.lo, this.hi);
      if (this.laneBusy(i, d)) continue;
      let v = -Math.abs(d - loc.offset) * 0.6 - Math.abs(d - this.pref) * 0.3 + Math.min(room, 6) * 0.2 + sg * persona.bias * 0.2;
      if (apex && apex.dir === sg) v += T.apexBias * 2;
      if (v > bs) { bs = v; side = sg; }
    }
    if (!side) return false;
    this.passId = this.kId[i];
    this.passSide = side;
    this.passAt = t;
    this.since = -1e9;
    return true;
  }

  private canDraft(i: number): boolean {
    const { race, me, loc } = this.b;
    const o = race.racers[this.kId[i]];
    const min = race.topSpeed * T.draftSpeed;
    return this.kDs[i] <= T.draftSeek * race.speedClass.scale && me.kart.speed > min && this.kV[i] > min
      && Math.abs(this.kOff[i] - loc.offset) < T.draftDetour && o.kart.mode !== 'knocked' && !((me.kart.ext.draftCooldown ?? 0) > 0);
  }

  private rollDraft(i: number): boolean {
    const id = this.kId[i];
    if (this.b.me.kart.drafting && this.kDs[i] < T.draftMax * this.b.race.speedClass.scale && Math.abs(this.kOff[i] - this.b.loc.offset) < 1.5 && this.draftSeen !== id) { this.draftSeen = id; return true; }
    if (this.draftSeen === id) {
      if (this.b.race.time - this.draftSeenAt < 8) return false;
    }
    this.draftSeen = id;
    this.draftSeenAt = this.b.race.time;
    return this.b.rng.lane.chance(this.b.skill.slipstream);
  }

  private draftSeenAt = 0;

  private startDraft(i: number, t: number): void { this.draftId = this.kId[i]; this.draftAt = t; this.since = -1e9; }
  private endDraft(t: number): void { this.draftId = -1; this.draftCool = t + T.draftCooldown; }
}
