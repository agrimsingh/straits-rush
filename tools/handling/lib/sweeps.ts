// Targeted solo drives over each feature of a course in one speed class.
import { wrapAngle } from '../../../src/core/math';
import type { HandlingService } from '../../../src/sim/kart/core/controller';
import { defaultTuning } from '../../../src/sim/kart/tuning';
import type { KartState } from '../../../src/sim/kart/types';
import { createRace, discoverHooks } from '../../../src/sim/registry';
import { glideRouteAt, trackOf } from '../../../src/sim/track';
import { surfaceFactor } from '../../../src/sim/track/layout';
import type { Glide, GlideRing } from '../../../src/sim/track/types';
import { legsOf, rideGains } from '../ride-gain';
import { pursue, Route } from './route';

export interface Case { kind: string; id: string; cls: string; name: string; ok: boolean; soft?: boolean; note: string; data?: Record<string, number> }
interface Ctl { steer?: number; pitch?: number }
interface Ctx { s: number; st: KartState }
interface Run { done: boolean; fell: boolean; time: number; walls: number; wallAt: number; modes: Set<string>; rebounds: number; minV: number; minAt: number; shed: number; jump: number; wet: boolean; dry: boolean; land: number; glideT: number; route: Set<string>; rings: Set<string>; carried: number }

/** Chains of rings a pilot can take in one flight. Rings tagged with a route, or named like `low-1`, `low-2`, form alternatives. */
function ringRoutes(g: Glide): { id: string; rings: GlideRing[]; fork?: number }[] {
  const rings = [...g.rings].sort((a, b) => a.s - b.s);
  if (!rings.length) return [];
  const stem = (r: GlideRing) => r.route ?? (g.fork ? '' : /^(.*?)[-_]?\d+$/.exec(r.id)?.[1] ?? '');
  const groups = new Map<string, GlideRing[]>();
  for (const r of rings) { const n = stem(r); if (n) groups.set(n, [...(groups.get(n) ?? []), r]); }
  const alts = [...groups].filter(([, L]) => g.fork || L.length > 1);
  if (alts.length < 2) return [{ id: 'rings', rings }];
  const shared = rings.filter((r) => !alts.some(([n]) => n === stem(r)));
  return alts.map(([id, L]) => {
    const i = g.fork?.routes.findIndex((r) => r.id === id) ?? -1;
    return { id, rings: [...shared, ...L].sort((a, b) => a.s - b.s), fork: i >= 0 ? i : undefined };
  });
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, a = -1, b = 1) => Math.max(a, Math.min(b, v));

export function sweep(track: string, cls: string, part = 'all'): Case[] {
  const out: Case[] = [];
  const add = (kind: string, id: string, name: string, ok: boolean, note: string, data?: Record<string, number>, soft = false) => out.push({ kind, id, cls, name, ok, soft, note, data });
  if (part === 'all' || part === 'gain') for (const g of rideGains(track, cls, defaultTuning())) {
    const f = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : 'fail');
    const note = `gain ${f(g.gain)} s, tier ${g.tier}, ${g.wall ? 'early exit' : `one hop ${f(g.once)} s, mashing`} ${f(g.sloppy)} s, shed ${g.shed.toFixed(1)} m/s`;
    const data = { gain: g.gain, once: g.once, sloppy: g.sloppy, shed: g.shed, tier: g.tier };
    if (!Number.isFinite(g.gain) || g.rode <= 0) add('payoff', g.id, 'ride', false, `${note} (${g.rode <= 0 && Number.isFinite(g.gain) ? 'never entered' : 'a run did not finish'})`, data);
    else add('payoff', g.id, 'ride', g.gain > 0.15 && g.shed < 8 && Number.isFinite(g.sloppy) && (g.wall || Number.isFinite(g.once)) && g.sloppy < g.gain + 0.1, note, data, Number.isFinite(g.sloppy));
  }
  if (part === 'gain') return out;

  const sim = createRace({ track, hooks: discoverHooks(track).filter((h) => h.slot === 'track'), config: { mode: 'race', kartCount: 1, skipCountdown: true, speedClass: cls, items: false } });
  sim.status.phase = 'racing';
  sim.data.trackHazards = false; // moving hazards depend on timing; races cover them
  const t = trackOf(sim.track);
  if (!t) throw new Error(`${track} is not a compiled course`);
  const d = t.data, k = sim.karts[0], svc = sim.services.handling as HandlingService;
  const top = sim.controller.topSpeed!(k, sim);
  let walls = 0, wallAt = 0, cur = 0;
  let rings = new Set<string>(), carried = 0;
  sim.on((e) => {
    if (e.type === 'wallHit') { if (!walls) wallAt = cur; walls++; }
    else if (e.type === 'track:ring') rings.add(e.ring);
    else if (e.type === 'track:transferEnd') carried++;
  });

  const run = (path: number, from: number, to: number, o: { off?: number | ((s: number) => number); speed?: number; lock?: boolean; ctl?: (c: Ctx) => Ctl | void; aloft?: boolean } = {}): Run => {
    const R = new Route(t, path), open = !R.closed && !path;
    if (open) { from = Math.max(0, from); to = Math.min(R.length - 2, to); }
    // Never start or stop inside a transfer.
    for (const x of d.transfers) if (x.path === path) {
      if (from > x.s0 - 5 && from < x.s1) from = x.s0 - 20;
      if (to > x.s0 - 5 && to < x.s1) to = x.s1 + 20;
    }
    const lane = (s: number) => (typeof o.off === 'function' ? o.off(s) : o.off ?? R.line(s));
    const p = R.pose(from, lane(from));
    sim.teleport(0, { pos: { x: p.x, y: p.y, z: p.z }, heading: p.heading });
    k.speed = top * (o.speed ?? 1);
    walls = 0; wallAt = 0; rings = new Set(); carried = 0;
    const r: Run = { done: false, fell: false, time: 0, walls: 0, wallAt: 0, modes: new Set(), rebounds: 0, minV: 1e9, minAt: 0, shed: 0, jump: 0, wet: false, dry: false, land: NaN, glideT: 0, route: new Set(), rings, carried: 0 };
    let s = from, glide = 0, rb = false, y = k.pos.y, landed = -1, v0 = 0, prev = 'ground', flew = false;
    const limit = 120 * ((to - from) / (top * 0.4) + 10);
    for (let i = 1; i < limit; i++) {
      const st = svc.state(0)!;
      if (st.mode === 'recover') { r.fell = true; break; }
      const here = R.locate(k.pos, s);
      s = cur = here.s;
      r.modes.add(st.mode); r.route.add(k.route);
      if (st.mode === 'glide') { glide += 1 / 120; flew = true; }
      if (flew && st.mode === 'ground' && Number.isNaN(r.land)) r.land = s;
      if (prev === 'air' && st.mode === 'ground') { landed = i; v0 = k.speed; }
      if (landed >= 0 && i === landed + 60) r.shed = Math.max(r.shed, v0 - k.speed);
      if (i > 5 && prev === 'ground' && st.mode === 'ground' && !st.hopping) r.jump = Math.max(r.jump, Math.abs(k.pos.y - y) - Math.abs(k.speed) / 120 * 0.5);
      y = k.pos.y; prev = st.mode;
      const now = st.ext.waterRebound === 1;
      if (now && !rb) r.rebounds++;
      rb = now;
      if (st.onWater) r.wet = true; else if (r.wet && st.mode === 'ground') r.dry = true;
      if (i > 120 && st.mode === 'ground' && k.speed < r.minV) { r.minV = k.speed; r.minAt = s; }
      const c = o.ctl?.({ s, st }) ?? {};
      const steer = c.steer ?? pursue(R, k, s, lane(s + 8));
      if (o.lock !== false && st.mode === 'ground') st.ext.tvLockT = 0.05;
      k.coins = 0;
      sim.forced.set(0, { throttle: 1, brake: 0, steer, pitch: c.pitch ?? 0, drift: false, item: false, respawn: false });
      sim.step(); sim.drainEvents();
      if (s >= to && (st.mode === 'ground' || (o.aloft && st.mode === 'glide'))) { r.done = true; r.time = i / 120; break; }
    }
    r.walls = walls; r.wallAt = wallAt; r.carried = carried; r.glideT = glide;
    return r;
  };
  const why = (r: Run) => (r.fell ? 'fell' : !r.done ? 'did not finish' : r.walls ? `wall at s ${Math.round(r.wallAt)}` : 'ok');
  const edge = (path: number, s: number, f: number) => {
    const a = new Route(t, path).at(s);
    if (a.path !== path) return 0;
    s = a.s;
    const lim = Math.max(0, t.sampleAt(path, s).halfWidth - 2);
    let o = f * lim;
    for (const h of d.hazards) if (!h.motion && h.path === path && s > h.s - 25 && s < h.s + 8) {
      const keep = h.radius + 2.5;
      if (Math.abs(o - h.offset) < keep) {
        const left = (o >= h.offset && h.offset + keep <= lim) || h.offset - keep < -lim;
        o = clamp(h.offset + (left ? keep : -keep), -lim, lim);
      }
    }
    return o;
  };
  run(0, 50, 80); // settle

  for (const g of d.glides) {
    const lead = d.transfers.find((x) => x.path === g.path && Math.abs(x.s1 - g.s0) < 150);
    const from = (lead ? lead.s0 : g.s0) - 50, to = g.landing1 + 30, mid = g.s0 + Math.min(60, (g.s1 - g.s0) * 0.25);
    const cases: [string, (c: Ctx) => Ctl][] = [['neutral', () => ({})], ['dive', () => ({ pitch: 1 })], ['climb', () => ({ pitch: -1 })], ['left', () => ({ steer: 1 })], ['right', () => ({ steer: -1 })], ['hit', () => ({})]];
    for (const [name, f] of cases) {
      let hit = false;
      const r = run(g.path, from, to, { off: 0, ctl: (c) => {
        if (name === 'hit' && !hit && c.st.mode === 'glide' && c.s > mid) hit = sim.controller.applyHit(k, { kind: 'spinout', source: 'check', duration: 0.5 }, sim);
        return c.st.mode === 'glide' ? f(c) : {};
      } });
      add('glide', g.id, name, r.done && r.glideT > 0 && (name !== 'hit' || hit), r.glideT > 0 ? `${why(r)}, glided ${r1(r.glideT)} s, landed s ${Math.round(r.land)}${name === 'hit' && !hit ? ', hit refused' : ''}` : `never glided (${why(r)})`, { glide: r.glideT, land: r.land });
    }
    // Approach: a plain centre follower, without drifting, from further back. It ends once airborne.
    const a = run(g.path, (lead ? lead.s0 : g.s0) - 160, g.s0 + 40, { off: 0, aloft: true, ctl: (c) => (c.st.mode === 'glide' ? { steer: 0 } : {}) });
    add('approach', g.id, 'centre', a.done && !a.walls, why(a), undefined, a.done);

    // Ring routes: steer for each ring in turn and pitch toward its height.
    for (const q of ringRoutes(g)) {
      const r = run(g.path, from, to, { off: 0, ctl: (c) => {
        if (c.st.mode !== 'glide') return {};
        const ring = q.rings.find((x) => x.s > c.s - 1);
        if (!ring) return {};
        const dist = Math.max(5, ring.s - c.s);
        let aim = ring.pos;
        if (q.fork !== undefined && g.fork && dist > 60 && c.s > g.fork.s0 - 60 && c.s < g.fork.s1) aim = t.pointAt(g.path, c.s + 40, glideRouteAt(g.fork, g.fork.routes[q.fork], c.s + 40).offset);
        else if (dist > 80) aim = t.pointAt(g.path, c.s + 60, k.lateral + (ring.offset - k.lateral) * Math.min(1, 90 / dist));
        const steer = clamp(wrapAngle(Math.atan2(-(aim.x - k.pos.x), -(aim.z - k.pos.z)) - k.heading) * 3);
        const err = ring.pos.y - (k.pos.y + g.flightSlope * dist);
        return { steer, pitch: q.fork !== undefined || Math.abs(err) < 1 ? 0 : clamp(-err / 4) };
      } });
      const missed = q.rings.filter((x) => !r.rings.has(x.id)).map((x) => x.id);
      add('rings', `${g.id}/${q.id}`, 'route', r.done && !missed.length, r.done ? (missed.length ? `missed ${missed.join(', ')}` : `all ${q.rings.length} rings`) : why(r), { hit: q.rings.length - missed.length, n: q.rings.length, time: r.time }, r.done);
    }
  }

  for (const x of d.transfers) {
    for (const [name, f, v] of [['centre', 0, 1], ['left', 0.7, 1], ['right', -0.7, 1], ['slow', 0, 0.4]] as [string, number, number][]) {
      const r = run(x.path, x.s0 - 40, x.s1 + 40, { speed: v, aloft: x.exit === 'air', off: f * Math.max(0, Math.min(x.halfWidth, t.sampleAt(x.path, Math.max(0, x.s0 - 40)).halfWidth - 2)) });
      add('transfer', x.id, name, r.done && r.carried > 0, r.carried ? why(r) : `never carried (${why(r)})`);
    }
  }

  // Water that runs on into another section, or from a branch onto its parent, has no exit of its own.
  const wetAt = (R: Route, s: number) => { const a = R.at(s); return t.sampleAt(a.path, a.s).surface === 'water'; };
  for (const w of d.water) {
    const R = new Route(t, w.path);
    const exits = !wetAt(R, w.s1 + 15) && !wetAt(R, w.s1 + 30);
    for (const [name, f] of [['centre', 0], ['left', 0.7], ['right', -0.7]] as [string, number][]) {
      const r = run(w.path, w.s0 - 50, w.s1 + 40, { off: (s) => edge(w.path, s, f) });
      const through = r.done && r.wet && (r.dry || !exits);
      add('water', w.id, name, through && r.minV > top * 0.5, `${why(r)}${r.wet ? '' : ', never wet'}${r.dry || !exits ? '' : ', never left water'}, ${r.rebounds} rebounds, slowest ${r1(r.minV)} m/s at s ${Math.round(r.minAt)}, step ${r1(r.jump)} m`, { rebounds: r.rebounds, minV: r.minV, step: r.jump }, through);
    }
    if (exits) {
      const r = run(w.path, w.s1 - 30, w.s1 + 30, { off: 0, speed: 0.2 });
      add('water', w.id, 'slow exit', r.done && r.dry, r.done && !r.dry ? 'never left water' : why(r));
    }
    // Swerve across the section.
    const m = (w.s0 + w.s1) / 2, half = Math.min(60, (w.s1 - w.s0) / 2);
    const z = run(w.path, m - half, m + half, { off: (s) => edge(w.path, s, 0.6 * Math.sin(s / 15)) });
    add('water', w.id, 'swerve', z.done && !z.walls, why(z), undefined, z.done);
  }

  for (const g of d.gaps) {
    for (const [name, f, v] of [['centre', 0, 1], ['left', 0.7, 1], ['right', -0.7, 1], ['slow', 0, 0.6]] as [string, number, number][]) {
      const r = run(g.path, g.s0 - 45, g.s1 + 50, { speed: v, off: (s) => edge(g.path, s, f) });
      add('gap', g.id, name, r.done, why(r), undefined, name === 'slow');
    }
  }

  for (const m of d.ramps) {
    if (m.auto) continue;
    const r = run(m.path, m.s - 40, m.s + 70, { off: m.offset });
    add('ramp', m.id, 'centre', r.done && r.modes.has('air') && !r.walls, r.modes.has('air') ? why(r) : `no launch (${why(r)})`, undefined, r.done && r.modes.has('air'));
  }

  for (const p of d.paths) {
    const b = p.branch;
    if (!b) continue;
    const span = (t.deltaS(b.mainSplitS, b.mainMergeS) + d.length) % d.length || b.mainMergeS - b.mainSplitS;
    // The authored point is only the earliest. Like a player, fire where the boost covers the slow ground best.
    const dur = 1.5 * b.needsBoost;
    const first = b.boostAt ? (b.boostAt.path === p.index ? b.boostAt.s : t.deltaS(b.splitS, b.boostAt.s)) : -8;
    const slow = p.samples.filter((q) => q.mode === 'road' && surfaceFactor(q.surface) < 0.9);
    const tries = [first];
    if (slow.length) {
      const s0 = slow[0].s, slack = Math.max(0, slow[slow.length - 1].s - s0 - (b.classBalance ? svc.tuning.speed.topSpeed : top) * 1.2 * dur);
      for (const f of slack > 4 ? [s0 - 4, s0 + slack / 2, s0 + slack] : [s0 - 4]) if (f > first + 4) tries.push(f);
    }
    for (const boost of b.needsBoost ? [true, false] : [false]) {
      const go = (path: number, a: number, z: number, split: number, fire: number) => {
        let used = !boost;
        // A branch built around a ride is measured with the ride.
        const rides = !!path && legsOf(t).some((l) => l.path === path);
        return run(path, a - 60, z + 40, { lock: !rides, ctl: (c) => {
          if (!used && c.s > split + fire) { used = true; sim.controller.applyBoost(k, { source: 'item', duration: dur }, sim); }
          if (c.st.mode === 'rail') return { steer: 0 };
        } });
      };
      let fire = first, r = go(p.index, 0, p.length, 0, first);
      if (boost) for (const f of tries.slice(1)) { const q = go(p.index, 0, p.length, 0, f); if (q.done && (!r.done || q.time < r.time)) { r = q; fire = f; } }
      const base = go(0, b.mainSplitS, b.mainSplitS + span, b.mainSplitS, fire);
      const took = r.route.has(p.id), gain = base.time - r.time, fail = !boost && !!b.needsBoost;
      // Warn when the intended way through pays under half the authored gain.
      const thin = !fail && b.timeGain > 0.3 && gain < b.timeGain / 2;
      add('branch', p.id, boost ? 'boosted' : 'plain', r.done && took && !thin, r.done && took ? `${r.walls ? why(r) + ', ' : ''}gain ${gain.toFixed(2)} s (authored ${b.timeGain})` : `${why(r)}${took ? '' : ', never entered'}`, { gain, authored: b.timeGain }, fail || (r.done && took));
    }
  }

  for (const l of legsOf(t)) {
    let n = 0, ok = 0;
    const miss: string[] = [];
    for (const dv of l.side ? [-1.5, 0, 1.5] : [-0.8, 0, 0.8]) for (const v of [0.8, 1]) {
      let on = false;
      const r = run(l.path, l.s0 - 40, l.s1 + 40, { off: l.off + dv, speed: v, lock: false, ctl: (c) => {
        if (c.st.mode === 'rail' || c.st.mode === 'wall') { on = true; return { steer: 0 }; }
        if (l.side && !on && c.st.mode === 'air' && c.s > l.s0 - 10) return { steer: l.side * 0.7 };
      } });
      n++;
      if (on && r.done) ok++; else miss.push(`${dv}/${v}${on ? ' ' + why(r) : ''}`);
    }
    add(l.side ? 'wall' : 'rail', l.id, 'entry', ok >= n - 1, `${ok}/${n}${miss.length ? ' missed ' + miss.join(', ') : ''}`, { ok, n });
  }
  return out;
}
