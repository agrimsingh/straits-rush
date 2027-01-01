// Per-racer driving controller. Moves the kart only through ordinary input.
import { makeLoc, type CourseLoc, type TraversalMode } from '../race/course';
import { forkRng } from '../race/rng';
import type { Race, Racer } from '../race/types';
import { Drifter } from './drift';
import {
  DT, curveFor, nativeOf, airYaw, approach, modeOf, boosting, canTrick, clamp, clearInput, driftMultAt, gripYawAt, headingOf,
  launchLead, newInput, topSpeedOf, wrapAngle, type KartMode,
} from './handling';
import { dS, idxOf, pointOn, sampleAngle, sampleArr, type BakedNav, type NavEntry, type NavRoute } from './nav';
import { createRecovery, isRecovering, resetRecovery, stepRecovery } from './recovery';
import { capFor, habitLoss, paceDeficit, tailDeficit, pacedProfile, skillProfile } from './skill';
import { DEFAULT_HANDLERS, activeMode, controlsFor, enterSection, modeSpec, type Controls, type EntryState, type ModeHandlers, type TraversalCtx } from './traversal';
import { AI_TUNING } from './tuning';
import type { AiDriver, DriveView, Persona, TacticalPlan, Tactics, TacticsTeam } from './types';

const { steer: S, lane: L, speed: V, route: RT, drift: D, pace: PC, drop: DR } = AI_TUNING;

export interface DriverStats {
  drifts: number;
  driftBoosts: number;
  levels: number[];
  /** Corners with a baked drift level that this driver passed. */
  eligible: number;
  tricks: number;
  branchEntries: number;
  branchExits: number;
}

export interface Driver extends AiDriver {
  readonly stats: DriverStats;
  readonly view: DriveView;
  debug(): Record<string, unknown>;
}

const nearRamp = (r: NavRoute, i: number, range: number) => r.rampAt[i] < range;

export function createDriver(race: Race, me: Racer, nav: BakedNav, team: TacticsTeam, persona: Persona, baseSkill: number, handlers: ModeHandlers = DEFAULT_HANDLERS, spread = 1, ctl: Controls = controlsFor(race), composed = true): Driver {
  const data = nav.data, R = data.routes, course = race.course;
  const rng = forkRng(race.seed, 'ai-drive', me.id);
  const sk = skillProfile(baseSkill);
  const deficit = paceDeficit(baseSkill, race.tier) + (me.entrant.proxyHuman || !composed ? 0 : tailDeficit(baseSkill, race.tier, me.entrant.role));
  const publish = me.entrant.controller === 'ai', mixed = publish && race.racers.length > 1 && deficit > 0;
  // Cancel most of a kart's speed advantage (stats and coins) over the field, keeping the field's own pace.
  const fieldTop = () => {
    let sum = 0;
    for (const o of race.racers) sum += topSpeedOf(o.kart, race.session.t);
    return sum / race.racers.length;
  };
  const kartNow = () => 1 + (clamp(topSpeedOf(me.kart, race.session.t) / fieldTop(), 0.9, 1.1) - 1) * PC.kartComp;
  let kartF = mixed ? kartNow() : 1;
  let capShare = data.pace.open * PC.openPrior, owed = 0;
  let refresh = 0;
  const setPace = (a: number) => {
    if (a === 0) skillProfile(baseSkill, sk); else pacedProfile(baseSkill, a, sk);
    // Scale how strongly this tier answers the pacing director.
    a *= a < 0 ? (PC.easeGain[race.tier] ?? 1) : (PC.pushGain[race.tier] ?? 1);
    owed = Math.max(0, deficit - a / 100 - habitLoss(sk, data.pace));
    capNow();
  };
  const capNow = () => { sk.pace = capFor(owed, capShare, kartF); };
  setPace(0);
  if (publish && me.body?.ext) me.body.ext.ai = { ...(me.body.ext.ai ?? {}), skill: baseSkill };
  const out = newInput();
  const view: DriveView = { route: 0, preferred: 0, busy: false, boosting: false, committed: 0 };
  const tac: Tactics = team.create(race, me, persona);
  const loc: CourseLoc = { ...me.loc };
  const alt: CourseLoc = makeLoc();
  const pt = { x: 0, y: 0, z: 0 }, here = { x: 0, y: 0, z: 0 };
  const drifter = new Drifter(data.handling, forkRng(race.seed, 'ai-drift', me.id), curveFor(me.kart, data.handling, nativeOf(race.sim)));
  const rc = createRecovery();
  const entry: EntryState = { held: 0, done: false };
  let ride: NavEntry | null = null, mount: NavEntry | null = null, seenMount: NavEntry | null = null;
  const stats: DriverStats = { drifts: 0, driftBoosts: 0, levels: [0, 0, 0], eligible: 0, tricks: 0, branchEntries: 0, branchExits: 0 };
  const lead = launchLead(race.session.t, rng.chance(sk.launch), (1 - sk.skill / 100) * rng.next() * 0.8);
  const startOff = me.loc.offset;
  const fromGrid = race.time <= 0;
  const ctx: TraversalCtx = { ctl, k: me.kart, sample: R[0].route.samples[0], mode: 'road', yaw: 0, angle: 0, target: 0, offset: 0, lookY: 0, lookDist: 10, pathY: 0, airYaw: 0.5, curv: 0, side: 0, time: 0, left: 0, wantsTrick: false, prevDrift: false, out };

  let r: NavRoute = R[me.loc.route] ?? R[0];
  let committed = r.index, refused = 0, launched = false, appFor = 0, appTime = 0, appHold = 0;
  let delta = 0, haveDelta = false, target = me.loc.offset;
  let crowd = 0, crowdGoal = 0, insetL = 0, insetR = 0;
  let state = 'grid';
  let adj = 0, top = 0, slide = 0;
  let sector = -1, jitter = 0;
  let noise = 0, noiseGoal = 0, noiseT = 0;
  let mistake = 0, mistakeShift = 0;
  let lost = 0, steerOut = 0;
  let lastMode: KartMode = modeOf(me.kart);
  let tMode: TraversalMode = 'road';
  let modeT = 0, wantsTrick = false, side = 0;
  let gainG = 1, gainD = 1, expectYaw = 0, expectKind = 0;
  let lastLevel = 0, lastDrift = 0, lastCorner = -1;
  let limit = Infinity, urgency = 0;
  let px = me.kart.pos.x, pz = me.kart.pos.z;
  resetRecovery(rc, me.kart, false);

  const line = (q: NavRoute, s: number) => {
    const f = sampleArr(q, q.fast, s);
    if (sk.lineBlend >= 1) return f;
    const a = sampleArr(q, q.safe, s);
    return a + (f - a) * sk.lineBlend;
  };
  const inside = (q: NavRoute, s: number, o: number) => clamp(o, sampleArr(q, q.lo, s), sampleArr(q, q.hi, s));

  function locate(m: Racer) {
    const l = m.loc, p = m.kart.pos;
    if (l.route !== r.index) {
      // Track locally: the race location may sit on an overlapping branch.
      course.locateOn(r.index, p.x, p.y, p.z, loc.route === r.index ? loc.s : course.routeS(r.index, l.p), loc);
      return;
    }
    loc.route = l.route; loc.s = l.s; loc.p = l.p; loc.offset = l.offset; loc.halfWidth = l.halfWidth; loc.heading = l.heading; loc.index = l.index;
  }

  function switchTo(route: number, m: Racer) {
    const p = m.kart.pos;
    pointOn(r, loc.s, target, here);
    r = R[route];
    course.locateOn(route, p.x, p.y, p.z, course.routeS(route, m.loc.p), loc);
    course.locateOn(route, here.x, here.y, here.z, loc.s, alt);
    target = inside(r, loc.s, alt.offset);
    if (route === 0 && m.kart.speed > 10) {
      // Leaving a branch at an angle: aim where the kart will have straightened, not behind it.
      const lean = wrapAngle(m.kart.heading - loc.heading);
      if (Math.abs(lean) > RT.mergeLean && Math.abs(lean) < 1.2) {
        const run = (m.kart.speed * (1 - Math.cos(lean)) * RT.mergeCarry) / data.handling.gripYaw;
        const aim = inside(r, loc.s, loc.offset + Math.sign(lean) * run);
        if ((aim - target) * lean > 0) target = aim;
      }
    }
    delta = target - line(r, loc.s);
    drifter.reset(false);
    drifter.cool = r.mouthDrift ? 0 : RT.settle;
    lost = 0;
  }

  const offBy = (l: CourseLoc) => Math.abs(l.offset) - l.halfWidth;

  function updateRoute(m: Racer, plan: TacticalPlan, v: number) {
    if (R.length < 2) return;
    const p = loc.p;
    if (r.index === 0) {
      const want = plan.route > 0 ? Math.floor(plan.route) : 0;
      
      let to = committed > 0 ? course.delta(p, R[committed].splitAt) : 0;
      if (want !== committed && !(committed > 0 && to < Math.max(3, v * RT.lockTime))) {
        committed = 0;
        if (want !== refused) refused = 0;
        if (want > 0 && want !== refused && nav.usable(want)) {
          to = course.delta(p, R[want].splitAt);
          if (to > -RT.lateEntry) committed = want;
        }
      }
      // Too far across with too little road left: stay on the main road.
      if (committed > 0 && to > 0 && to < v * RT.approachTime) {
        const nb = R[committed], sp = Math.max(5, v), kind = nb.route.kind;
        const miss = Math.abs(inside(r, nb.splitAt, nb.entrySafe + (nb.entryFast - nb.entrySafe) * sk.lineBlend) - loc.offset);
        let far = miss > RT.reachSlack + (to / sp) * RT.reachRate;
        if (far && kind !== 'rail' && kind !== 'wall') {
          // Any part of the mouth will do, and the stretch shared past the split is room too.
          const out = Math.max(0, nb.entryLo - loc.offset, loc.offset - nb.entryHi);
          far = out > RT.mouthSlack + ((to + nb.joined * RT.joinUse) / sp) * RT.mouthRate;
        }
        if (far) { refused = committed; committed = 0; }
      }
      if (committed > 0 && to <= 0) {
        const k = m.kart.pos;
        course.locateOn(committed, k.x, k.y, k.z, course.routeS(committed, p), alt);
        // Late and slow, as after a knock, there is no clean way across: stay on the main road.
        if (to < -RT.lateEntry || (to < -3 && v < top * RT.lateSpeed && offBy(alt) > -1)) committed = 0;
        else if (offBy(alt) < RT.loseDistance) { switchTo(committed, m); stats.branchEntries++; return; }
      }
      // Pushed onto, or handed over on, a branch we did not choose.
      if (m.loc.route !== 0 && m.loc.route !== committed && R[m.loc.route] && offBy(loc) > 5 && offBy(m.loc) < 0 && m.loc.s < R[m.loc.route].length - 30) {
        if ((lost += DT) > RT.loseTime) switchTo(m.loc.route, m);
      } else lost = 0;
      return;
    }
    if (loc.s > r.length - RT.exitEarly) {
      if (committed === r.index) stats.branchExits++;
      switchTo(0, m);
      committed = 0;
    } else if (offBy(loc) > RT.loseDistance && m.loc.route !== r.index && !modeSpec(r.route.samples[idxOf(r, loc.s)].mode).busy) {
      if ((lost += DT) > RT.loseTime) { switchTo(R[m.loc.route] ? m.loc.route : 0, m); committed = 0; }
    } else lost = 0;
  }

  /** Put the point `dist` ahead, across junctions, into `pt`. Returns the route it lies on. */
  function ahead(dist: number, d: number): NavRoute {
    let q = r, s = loc.s + dist, dd = d;
    if (r.index === 0 && committed > 0) {
      const to = course.delta(loc.p, R[committed].splitAt);
      if (to < dist && to > -RT.lateEntry) { q = R[committed]; s = dist - to; dd = 0; }
    } else if (r.index !== 0 && s > r.length) {
      s = r.mergeAt + (s - r.length); q = R[0]; dd = 0;
    }
    if (insetL > 0 || insetR > 0) {
      const a = sampleArr(q, q.lo, s), b = sampleArr(q, q.hi, s);
      pointOn(q, s, insetL + insetR < b - a ? clamp(line(q, s) + dd, a + insetR, b - insetL) : clamp(line(q, s) + dd, a, b), pt);
    } else if (q.joined > 0 && s < q.joined + 4) pointOn(q, s, inside(q, s, clamp(line(q, s) + dd, q.gateLo, q.gateHi)), pt);
    else pointOn(q, s, inside(q, s, line(q, s) + dd), pt);
    return q;
  }

  function resetAll(m: Racer) {
    r = R[m.loc.route] ?? R[0];
    committed = r.index;
    locate(m);
    drifter.reset();
    resetRecovery(rc, m.kart, true);
    haveDelta = false; entry.held = 0; entry.done = false; mount = seenMount = null; steerOut = 0; expectKind = 0; lost = 0; mistake = 0;
  }

  const debug: Record<string, unknown> = {};

  return {
    stats, view,
    drive(race, me) {
      const k = me.kart, t = race.session.t;
      const prevDrift = out.drift;
      clearInput(out);

      if ((race.tick + me.id) % 24 === 0) {
        const a = team.paceAdjust(me.id) || 0;
        const re = mixed && race.time > 0 && (refresh++ & 3) === 0;
        if (re) kartF = kartNow();
        if (a !== adj && (Math.abs(a - adj) > 0.02 || a === 0)) { adj = a; setPace(adj); }
        else if (re) capNow();
      }

      if (!me.finished) {
        if (k.driftDir !== 0 && lastDrift === 0) stats.drifts++;
        if (k.driftDir === 0 && lastDrift !== 0 && lastLevel > 0 && k.boostTime > 0) { stats.driftBoosts++; stats.levels[Math.min(3, lastLevel) - 1]++; }
      }
      lastDrift = k.driftDir; lastLevel = k.driftLevel;

      const mode = modeOf(k);
      const countdown = mode === 'countdown' || race.phase === 'countdown';
      const jx = k.pos.x - px, jz = k.pos.z - pz;
      if (mode !== 'recover' && (lastMode === 'recover' || jx * jx + jz * jz > 144)) resetAll(me);
      else if (lastMode === 'knocked' && mode !== 'knocked') { resetRecovery(rc, k, true); haveDelta = false; }
      lastMode = mode; px = k.pos.x; pz = k.pos.z;
      locate(me);

      view.route = r.index;
      view.boosting = boosting(k);
      view.committed = committed;
      if (countdown || mode === 'recover' || mode === 'knocked') {
        state = countdown ? 'grid' : mode === 'knocked' ? 'hit' : 'respawn';
        view.busy = true;
        view.preferred = target = loc.offset;
        drifter.reset(); entry.held = 0; expectKind = 0;
        tac.decide(race, me, view, sk);
        if (countdown) out.throttle = -race.time <= lead ? 1 : 0;
        return out;
      }

      if ((race.tick + me.id) % 12 === 0 || top <= 0) top = topSpeedOf(k, t);
      const v = Math.max(0, k.speed);
      const i0 = idxOf(r, loc.s);
      const samp = r.route.samples[i0];
      const am = activeMode(k, samp);
      if (am !== tMode) {
        tMode = am; modeT = 0;
        wantsTrick = rng.chance(am === 'air' || am === 'glide' ? sk.trick : sk.traversal);
        if (modeSpec(am).busy) { drifter.reset(); entry.held = 0; entry.done = true; }
        // Only the flight off a wall's own starter leads up to it.
        launched = am === 'air' && !!mount && dS(r, loc.s, mount.s0) < 8;
        if (am === 'rail') {
          ride = mount;
          if (!ride) for (const e of r.entries) if (e.mode === 'rail' && dS(r, e.s0, loc.s) > -15 && dS(r, e.s0, loc.s) < e.s1 - e.s0) ride = e;
        }
        if (am === 'wall') {
          ride = mount;
          if (!ride) for (const e of r.entries) if (e.mode === 'wall' && dS(r, e.s0, loc.s) > -15 && dS(r, e.s0, loc.s) < e.s1 - e.s0) ride = e;
          side = k.ext?.wallSide || ride?.side || (r.index ? Math.sign(course.locateOn(0, k.pos.x, k.pos.y, k.pos.z, loc.p, alt).offset) || 1 : Math.sign(loc.offset) || 1);
        }
      }
      modeT += DT;
      const spec = am === 'water' && !ctl.water ? modeSpec('road') : modeSpec(am);

      // Personal line.
      const sec = Math.floor(Math.max(0, me.dist) / L.sectorLen);
      if (sec !== sector) { sector = sec; jitter = rng.range(-L.sectorJitter, L.sectorJitter); }
      if ((noiseT -= DT) <= 0) { noiseT = rng.range(0.6, 1.4) * L.noiseTime; noiseGoal = rng.range(-1, 1); }
      noise = approach(noise, noiseGoal, 0.8 * DT);
      let lo = sampleArr(r, r.lo, loc.s), hi = sampleArr(r, r.hi, loc.s), base = line(r, loc.s);
      insetL = insetR = 0;
      if (r.hasDrops) {
        if ((race.tick + me.id) % 12 === 0) {
          crowdGoal = 0;
          for (let j = 0; j < race.racers.length; j++) {
            const o = race.racers[j];
            if (o === me || o.out) continue;
            const ox = o.kart.pos.x - k.pos.x, oz = o.kart.pos.z - k.pos.z;
            if (ox * ox + oz * oz < DR.crowdRange * DR.crowdRange) { crowdGoal = 1; break; }
          }
        }
        crowd = approach(crowd, crowdGoal, (crowdGoal > crowd ? 1.5 : 0.5) * DT);
        if (crowd > 0) {
          const e = Math.min(DR.crowd * crowd, (hi - lo) * 0.2);
          if (r.dropL[i0] < 1e5) insetL = e;
          if (r.dropR[i0] < 1e5) insetR = e;
          lo += insetR; hi -= insetL; base = clamp(base, lo, hi);
        }
      }
      const open = sampleArr(r, r.spread, loc.s + v * 0.25);
      const b = clamp(persona.bias + jitter, -1, 1) * spread;
      const share = L.biasCorner + (L.biasStraight - L.biasCorner) * open;
      const room = Math.max(0, b > 0 ? hi - base : base - lo);
      let pref = base + Math.sign(b) * Math.min(Math.abs(b) * room * share, L.maxBias) + noise * sk.noise * (0.4 + 0.6 * open);

      if (mistake > 0) mistake -= DT;
      else if (sk.mistakes > 0 && !r.danger[i0] && v > top * 0.7 && rc.state === 'none' && rng.next() < (sk.mistakes / 50) * DT) {
        mistake = L.mistakeTime;
        mistakeShift = (samp.curvature > 0 ? -1 : 1) * L.mistakeShift;
      }
      if (mistake > 0) pref += mistakeShift;

      if (fromGrid && race.time < L.startHold + L.startBlend) pref = startOff + (pref - startOff) * clamp((race.time - L.startHold) / L.startBlend, 0, 1);
      const toSplit = r.index === 0 && committed > 0 ? course.delta(loc.p, R[committed].splitAt) : Infinity;
      let appLen = Math.max(20, v * RT.approachTime);
      if (toSplit < v * RT.approachMax) {
        const nb = R[committed], at = nb.entrySafe + (nb.entryFast - nb.entrySafe) * sk.lineBlend + nb.entryCut;
        // Start crossing earlier the further the line runs from the entry.
        if (appFor !== committed) {
          appFor = committed;
          const p0 = nb.splitAt, goal = inside(r, p0, at);
          const far = Math.max(Math.abs(goal - loc.offset), Math.abs(goal - line(r, p0)), Math.abs(goal - line(r, p0 - v)));
          appTime = clamp(RT.approachSpare + far / RT.crossRate, RT.approachTime, RT.approachMax);
          // Already on the entry's side: stay there instead of swinging out and back.
          appHold = appTime > RT.approachTime ? clamp(1 - Math.abs(goal - loc.offset) / Math.max(1, far), 0, 1) : 0;
        }
        appLen = Math.max(20, v * appTime);
        if (toSplit < appLen) {
          pref += (at - pref) * clamp(appHold + 1.25 - (1.25 * toSplit) / appLen, 0, 1);
        }
      } else if (toSplit === Infinity) appFor = 0;
      let mountDist = mount ? dS(r, loc.s, mount.s0) : Infinity;
      if (mount && (am === mount.mode || mountDist < (mount.ramp ? -Math.max(30, v * 1.2) : -12) || !r.entries.includes(mount))) { mount = null; mountDist = Infinity; entry.held = 0; }
      if (!mount && ctl.moves.rail && r.entries.length && !spec.busy && v > top * 0.6 && (race.tick + me.id) % 6 === 0 && !me.finished) {
        for (const e of r.entries) {
          const d = dS(r, loc.s, e.s0);
          if (e === seenMount || d < 0 || d > v * (ctl.approach + 1) || !ctl.moves[e.mode]) continue;
          // Finish any corner in the way before lining up.
          // A starter just past a corner exit is taken from the corner's second half, below expert pace.
          const late = !!e.ramp && top < 33 && d < v * 1.6 && d > v * 0.6 && r.cornerAt[idxOf(r, e.s0)] < 0 && drifter.pastApex(loc.s, r);
          if (!late && e.optional && (drifter.phase !== 'idle' || r.cornerAt[i0] >= 0 || r.cornerAt[idxOf(r, loc.s + d * 0.5)] >= 0)) {
            if (d > v * (e.ramp ? 0.6 : 1.0)) continue;
            seenMount = e; continue;
          }
          seenMount = e;
          if (e.optional && (d < v * (late ? 0.6 : 0.95) || Math.abs(e.offset - loc.offset) > (d / v) * (late ? 8 : 6))) continue;
          // Skip rides that need a long crossing in little time.
          if (!e.optional || rng.chance(sk.traversal)) { mount = e; mountDist = d; entry.held = 0; entry.done = false; }
          break;
        }
      }
      if (mount) pref = mount.offset;
      let glideY = NaN;
      if (am === 'glide' && r.glides.length) {
        for (const g of r.glides) {
          if (loc.s < g.s0 - 20 || loc.s > g.land1 + 20) continue;
          glideY = g.y0 + g.slope * (loc.s - g.s0);
          for (let q = 0; q < g.ringS.length; q++) {
            const d = g.ringS[q] - loc.s;
            if (d > 0 && d < v * 2.5 && wantsTrick) { base = clamp(g.ringOff[q], lo, hi); glideY = g.ringY[q]; break; }
          }
          break;
        }
      }
      if (spec.busy) pref = mount && am === 'air' ? mount.offset : base;
      // Starter ramps and rails may sit just outside the usual corridor.
      let wide = mount && mountDist < v * 1.5 ? Math.max(0, samp.halfWidth - 1.2) : 0;
      if (wide) { lo = Math.min(lo, -wide); hi = Math.max(hi, wide); }
      // In ordinary jumps keep roughly the take-off lane.
      if (am === 'air' && samp.mode !== 'air' && !mount) pref = loc.offset + (base - loc.offset) * 0.5;
      pref = clamp(pref, lo, hi);
      view.preferred = pref;
      view.busy = isRecovering(rc) || (spec.busy && (am !== 'air' || modeT > 0.15)) || (!!mount && mountDist < v * ctl.approach) || toSplit < v * 0.8 || (fromGrid && race.time < 1);

      const plan = tac.decide(race, me, view, sk);
      out.useItem = !!plan.useItem;
      out.itemAim = plan.itemAim || 0;
      const cap = plan.maxSpeed < Infinity ? Math.max(0, plan.maxSpeed) : Infinity;

      updateRoute(me, plan, v);
      const same = view.route === r.index;
      if (!same) { lo = sampleArr(r, r.lo, loc.s); hi = sampleArr(r, r.hi, loc.s); base = line(r, loc.s); }
      const i = idxOf(r, loc.s);
      const smp = r.route.samples[i];

      if (!spec.busy && !modeSpec(smp.mode).busy) {
        if (stepRecovery(rc, k, r, loc.s, loc.offset, loc.heading, me.dist, top, cap < top * 0.3 || me.finished, out)) {
          state = rc.state;
          drifter.reset(); entry.held = 0; expectKind = 0; steerOut = out.steer;
          haveDelta = false;
          target = loc.offset;
          return out;
        }
      } else resetRecovery(rc, k, false);

      // Lateral target, moved as a rate-limited shift away from the baked line.
      urgency = same && Number.isFinite(plan.offset) ? clamp(plan.urgency || 0, 0, 1) : 0;
      let goal = same ? pref : base + delta;
      if (urgency > 0 && !spec.busy && !mount) {
        goal = pref + (plan.offset - pref) * Math.min(1, urgency / L.urgencyFull);
        if (toSplit < appLen) goal = pref + (goal - pref) * clamp((toSplit - appLen * 0.5) / (appLen * 0.5), 0, 1);
        // Turning in early for a pass over-rotates the drift that follows.
        const turnIn = drifter.approachDir();
        if (turnIn !== 0 && (goal - pref) * turnIn > 0 && urgency <= 0.85) goal = pref + (goal - pref) * D.approachPull;
      }
      // In a branch mouth, head for the part that leads through where the roads part.
      if (r.joined > 0 && loc.s < r.joined + 4 && !mount) goal = clamp(goal, r.gateLo, r.gateHi);
      // Keep the chosen line steady through a drift.
      if (drifter.phase !== 'idle' && urgency < D.holdUrgency && toSplit > appLen) goal = base + delta;
      if (!haveDelta) { delta = clamp(loc.offset, lo, hi) - base; haveDelta = true; slide = 0; }
      const lined = toSplit < appLen || !!mount;
      const push = drifter.phase !== 'idle' ? 0 : Math.max(urgency, lined ? 0.6 : 0);
      // Eased lateral motion: acceleration-limited, braking into the goal, gentler in corners.
      const calm = lined ? 1 : L.cornerCalm + (1 - L.cornerCalm) * open;
      const vmax = (L.rate + ((lined ? L.rateLine : L.rateUrgent) - L.rate) * push * calm) * clamp(v / 20, 0.5, 1.3);
      const acc = L.accel + (L.accelUrgent - L.accel) * push;
      const err = goal - base - delta;
      const sp = Math.min(vmax, Math.sqrt(2 * acc * Math.abs(err)) * 0.8, Math.abs(err) * 6);
      slide = approach(slide, err > 0 ? sp : -sp, acc * (lined ? 2 : 1) * DT);
      delta += slide * DT;
      // The shift itself may reach past this point's corridor to meet a spot further ahead.
      delta = clamp(delta, lo - base - L.overreach, hi - base + L.overreach);
      target = clamp(base + delta, lo, hi);

      // Path follower: pure pursuit blended with curvature feed-forward and heading correction.
      const curv = sampleArr(r, r.curv, loc.s + v * 0.2);
      let look = S.lookTime * Math.max(v, 8) * spec.look;
      look *= 1 - (1 - S.lookTight) * clamp(Math.abs(curv) * 30, 0, 1);
      look *= 1 - (1 - S.lookUrgent) * urgency;
      look = clamp(look, S.lookMin, S.lookMax * Math.max(1, spec.look) * Math.max(1, r.strip[i]));
      const aq = ahead(look, delta);
      if (wide && same && aq === r) pointOn(r, loc.s + look, clamp(base + delta, lo, hi), pt);
      let travel = k.heading;
      if (v > 6 && spec.velWeight > 0 && (k.vel.x !== 0 || k.vel.z !== 0)) travel += wrapAngle(headingOf(k.vel.x, k.vel.z) - k.heading) * spec.velWeight;
      const dx = pt.x - k.pos.x, dz = pt.z - k.pos.z;
      const dist = Math.max(2, Math.sqrt(dx * dx + dz * dz));
      const alpha = wrapAngle(headingOf(dx, dz) - travel);
      const vv = Math.max(v, 6);
      let yaw = (vv * 2 * Math.sin(clamp(alpha, -1.5, 1.5))) / dist;
      if (aq === r && S.feedForward > 0 && Math.abs(alpha) < 0.8) {
        const ls = loc.s + v * S.latency;
        const slip = drifter.cutsInside(target - loc.offset, loc.offset, lo, hi) ? D.flowCut : 1;
        const crossErr = (target - loc.offset) * slip;
        const want = sampleAngle(r, r.lineHeading, ls) + Math.atan2(crossErr, look * S.crossScale);
        yaw += (vv * sampleArr(r, r.curv, ls) + S.headGain * wrapAngle(want - travel) - yaw) * S.feedForward * (1 - push * (lined ? 1 : 0.5));
      }

      // Speed.
      const inStrip = r.hasStrips && (r.strip[i] > 1 || r.strip[idxOf(r, loc.s + v)] > 1);
      const keep = spec.keepSpeed || inStrip || r.modeNext[i] < v * 1.5 || nearRamp(r, i, v * 1.5);
      let lim = cap;
      if (!keep) {
        const plan0 = sampleArr(r, drifter.willDrift(r) ? r.vDrift : r.vGrip, loc.s + v * V.lookahead);
        const prof = plan0 < top ? plan0 * (V.lowSkillCorner + (1 - V.lowSkillCorner) * sk.lineBlend) : plan0;
        if (prof < top * 1.2 || (r.exposed[i] !== 0 && v > prof)) lim = Math.min(lim, Math.max(prof, top * V.floor));
      }
      limit = lim;
      // Follow how much of the race the cap can act in; boosts and jumps ignore it.
      // Boosts carry the cap too, except with a jump or a boost-fed branch ahead.
      const boostFree = keep || !!mount || r.modeNext[i] < v * PC.boostRunUp || nearRamp(r, i, v * PC.boostRunUp) || (r.index !== 0 && r.boosts > 0) || (committed > 0 && R[committed].boosts > 0 && toSplit < v * PC.boostRunUp);
      if (race.time > 2 && !me.finished) {
        capShare += ((keep ? 0 : k.boostTime > 0 ? (boostFree ? 0 : PC.boostShare) : 1) - capShare) * (DT / PC.openMemory);
        if ((race.tick + me.id) % 30 === 0) capNow();
      }
      out.paceCap = me.finished ? Math.min(sk.pace, V.finished) : keep ? 1 : clamp(sk.pace, 0.3, 1);
      out.boostCap = boostFree || me.finished ? 1 : 1 - (1 - out.paceCap) * PC.boostShare;
      if (v < lim) out.throttle = 1;
      else if (v > lim + V.brakeOver) {
        out.brake = clamp(0.5 + (v - lim) / 5, 0, 1);
      }

      // Traversal plug-ins.
      pointOn(r, loc.s, loc.offset, here);
      ctx.k = k; ctx.sample = smp; ctx.mode = am; ctx.yaw = yaw; ctx.angle = alpha;
      ctx.target = target; ctx.offset = loc.offset; ctx.lookY = pt.y; ctx.lookDist = dist; ctx.pathY = here.y;
      ctx.airYaw = airYaw(k, t); ctx.curv = smp.curvature; ctx.side = side; ctx.time = modeT;
      ctx.left = smp.mode === am ? r.modeLeft[i] : 1e3; ctx.wantsTrick = wantsTrick; ctx.prevDrift = prevDrift;
      ctx.corridor = glideY === glideY;
      if (ctx.corridor) ctx.pathY = glideY;
      if ((am === 'wall' || am === 'rail') && ride) ctx.left = Math.min(ctx.left, ride.s1 - ride.s0 - dS(r, ride.s0, loc.s));
      ctx.pull = mount && am === 'air' && mount.mode === 'wall' && mountDist < 4 && (!mount.ramp ? k.ext?.moveFlight === 1 : launched) ? mount.side : 0;
      const h = handlers[am];
      if (h && h(ctx)) {
        state = am;
        if (am === 'air' && wantsTrick && canTrick(k) && k.airTime > 0.03 && !prevDrift) { stats.tricks++; out.drift = true; }
        steerOut = out.steer; expectKind = 0;
        return out;
      }

      // Learn how the real controller answers steering.
      if (expectKind && !k.hopping && !(k.wallTime > 0) && !(k.bumpCooldown > 0) && Math.abs(expectYaw) > 0.2 && k.yawRate * expectYaw > 0) {
        const ratio = clamp(k.yawRate / expectYaw, 0.5, 2);
        if (expectKind === 1) gainG = clamp(gainG * (1 + (ratio - 1) * 0.01), 0.6, 1.8);
        else gainD = clamp(gainD * (1 + (ratio - 1) * 0.01), 0.6, 1.6);
      }
      expectKind = 0;

      const cn = r.cornerAt[i];
      if (cn !== lastCorner) { if (cn >= 0 && !me.finished) stats.eligible++; lastCorner = cn; }

      const outside = Math.max(lo - loc.offset, loc.offset - hi);
      // Slide toward a drop, judged on actual motion.
      let peril = 0, gapLeft = 1e6;
      if (r.hasDrops && v > 3 && !spec.busy && mode === 'ground') {
        const id = idxOf(r, loc.s + v * 0.4);
        const dl = Math.min(r.dropL[i], r.dropL[id]), drr = Math.min(r.dropR[i], r.dropR[id]);
        if (dl < 1e5 || drr < 1e5) {
          const heading = k.vel.x !== 0 || k.vel.z !== 0 ? headingOf(k.vel.x, k.vel.z) : k.heading;
          const across = Math.sin(wrapAngle(heading - sampleAngle(r, r.heading, loc.s + v * DR.horizon * 0.5))) * v * DR.horizon;
          const gl = dl - loc.offset - across, gr = drr + loc.offset + across;
          if (across > 0.5 && gl < DR.gap && dl - loc.offset < DR.near) { peril = -1; gapLeft = gl; }
          else if (across < -0.5 && gr < DR.gap && drr + loc.offset < DR.near) { peril = 1; gapLeft = gr; }
        }
      }
      const lat = Math.sin(wrapAngle(travel - loc.heading));
      const escape = loc.offset > hi - 1.5 ? lat : loc.offset < lo + 1.5 ? -lat : 0;
      const junction = toSplit < v * 1.6 || (r.index !== 0 && r.length - loc.s < v * 0.4);
      const exposed = r.exposed[i] !== 0 && v > top;
      const needed = drifter.needs(v);
      // Settling back after a knock need not hold up a drift the corner requires.
      const settling = rc.state === 'rejoin' && needed && Math.abs(lat) < 0.5;
      // No optional drift that carries the kart away from the entry it is crossing toward.
      const away = toSplit < appLen && same && !needed && !!drifter.corner && (inside(r, loc.s, R[committed].entryFast) - base) * drifter.corner.dir < -RT.awayDrift;
      const blocked = away || (peril !== 0 && drifter.dir !== peril) || (rc.state !== 'none' && !settling) || !!mount || (junction && (drifter.phase === 'idle' || k.driftLevel > 0 || toSplit < v * 0.8)) || (nearRamp(r, i, v) && !(drifter.mustDrift && (r.rampAt[i] < -2 || r.rampAt[i] > v * 0.4))) || (urgency > 0.85 && !exposed && !needed && Math.abs(plan.offset - loc.offset) > 4);
      const maxYaw = gripYawAt(k, data.handling) * spec.grip * gainG * (1 + (r.strip[i] - 1) * 0.6);
      const dgain = gainD * spec.driftGrip;
      if (spec.drift && drifter.step(k, t, r, loc.s, yaw, outside, escape, hi - loc.offset, loc.offset - lo, sk, persona.flair, blocked, dgain, prevDrift, out)) {
        state = 'drift';
        out.throttle = 1;
        if (drifter.braking) out.throttle = 0;
        else if (v > lim + V.brakeOver && lim < top * 0.97) {
          out.throttle = 0;
          out.brake = data.handling.canDriftBrake && drifter.phase === 'hold' && v > lim * (exposed ? 1.02 : 1.08) ? 1 : 0;
        } else out.brake = 0;
        if (drifter.phase === 'hold' && drifter.time > 0.4 && drifter.steady > 0.3 && out.brake === 0) {
          expectYaw = k.driftDir * drifter.curve.yaw(drifter.bias) * driftMultAt(k, data.handling) * dgain;
          expectKind = 2;
        }
        steerOut = clamp(yaw / maxYaw, -1, 1);
        return out;
      }
      // Hold off a wall that the kart is closing on quickly.
      if (escape > 0 && v > 10 && outside > -1.5) {
        const walled = (loc.offset > hi - 1.5 ? smp.edgeL : smp.edgeR) !== 'verge';
        if (walled && (1.5 + outside + escape * v * S.guard) > 2.3 && !junction) yaw -= (loc.offset > hi - 1.5 ? 1 : -1) * escape * S.guardGain;
      }
      if (peril !== 0) {
        steerOut = out.steer = peril;
        if (gapLeft < DR.brakeGap && !view.boosting) { out.throttle = 0; out.brake = v > 6 ? 1 : 0; }
        expectKind = 0;
        state = 'save';
        return out;
      }
      const raw = clamp(yaw / maxYaw, -1, 1);
      steerOut = approach(steerOut, raw, (urgency > 0 && !lined && Math.abs(raw) < 0.9 ? S.rateUrgent : S.rate) * DT);
      out.steer = steerOut;
      if (Math.abs(raw - steerOut) < 0.02 && v > 10 && k.driftDir === 0) { expectYaw = steerOut * maxYaw; expectKind = 1; }
      state = rc.state === 'rejoin' ? 'rejoin' : am === 'water' ? 'water' : toSplit < appLen ? 'approach' : out.brake > 0 ? 'brake' : 'drive';

      if (mount && mountDist > -10 && enterSection(entry, mount.mode, mountDist, mount.rise, mount.offset - loc.offset, wrapAngle(sampleAngle(r, r.heading, mount.s0) - k.heading), mount.side, ctx, DT, mount.ramp)) {
        state = 'mount';
        expectKind = 0;
      }
      return out;
    },
    debug() {
      debug.state = state;
      debug.targetOffset = target;
      debug.offset = loc.offset;
      debug.preferred = view.preferred;
      debug.skill = sk.skill;
      debug.baseSkill = baseSkill;
      debug.pace = sk.pace;
      debug.paceAdjust = adj;
      debug.route = r.index;
      debug.committed = committed;
      debug.urgency = urgency;
      debug.driftGoal = drifter.phase === 'idle' ? 0 : drifter.goal;
      debug.speedLimit = Number.isFinite(limit) ? limit : null;
      debug.stats = stats;
      if (tac.debug) debug.tactics = tac.debug();
      return debug;
    },
  };
}
