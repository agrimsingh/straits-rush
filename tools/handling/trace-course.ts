// Race a course in the engine and record where trouble happens.
// npm run headless -- tools/handling/trace-course.ts <track> <class> <seed> <ai|mix|skilled|average|novice> <out.json> [laps]
import fs from 'node:fs';
import { wrapAngle } from '../../src/core/math';
import type { HandlingService } from '../../src/sim/kart/core/controller';
import { createRace } from '../../src/sim/registry';
import type { RacerSetup } from '../../src/sim/sim';
import type { KartState as CoreKart } from '../../src/sim/types';
import { loadWorld } from '../../src/sim/world';
import { pursue, Route } from './lib/route';
import { createDriver, DRIVERS, rng, type Driver } from './playtest/driver';

interface Rec { kind: string; tag: string; s: number; lat: number; x: number; z: number; route: string; who: string; v: number; t: number; k: number; sp: number }
interface Mem {
  x: number; y: number; z: number; h: number; sp: number; mode: string; inner: string; s: number;
  hitT: number; bumpT: number; wallT: number; cool: Record<string, number>;
  slow: number; landT: number; landSp: number; airFrom: string; ramp: string; rampT: number; launched: boolean;
  rail: string; railT: number; railed: boolean; done: string; rec: Rec | null;
}

export default async function main([track = 'marina-night', cls = 'standard', seedS = '1', who = 'ai', out = '/tmp/trace.json', lapsS]: string[]) {
  await loadWorld();
  const seed = Number(seedS), human = who !== 'ai';
  const MIX = ['skilled', 'average', 'novice'];
  const modelOf = (id: number) => (who === 'mix' ? MIX[(id + seed) % 3] : who);
  // Noisy drivers replace half the field so they still meet traffic and items.
  const racers: RacerSetup[] = Array.from({ length: 12 }, (_, i) => ({ kind: human && i % 2 === 1 ? 'player' : 'ai' }));
  const sim = createRace({ track, config: { mode: 'race', seed, speedClass: cls, items: true, laps: lapsS ? Number(lapsS) : undefined, racers } });
  const svc = sim.services.handling as HandlingService, tr = sim.track, course = (tr as any).track, d = course?.data ?? { rails: [], ramps: [], wallRides: [], gaps: [], glides: [] };
  const pid = (k: CoreKart): number => (course ? course.pathIndex(k.route) : 0);
  const ps = (k: CoreKart): number => (course ? course.toPath(pid(k), k.s) : k.s);
  const feats = [...d.rails.map((r: any) => ({ path: r.path, s0: r.s0, off: r.offset, len: 0, side: 0 })), ...d.wallRides.map((r: any) => ({ path: r.path, s0: r.s0, off: d.ramps.find((q: any) => q.path === r.path && Math.abs(q.s - r.s0) < 30)?.offset ?? r.side * (course.sampleAt(r.path, r.s0).halfWidth - 2), len: r.s1 - r.s0, side: r.side }))];
  const recs: Rec[] = [], counts: Record<string, number> = {}, tries: Record<string, [number, number]> = {};
  const tally = (key: string, ok: boolean) => { const a = (tries[key] ??= [0, 0]); a[1]++; if (ok) a[0]++; };
  const mem: Mem[] = sim.karts.map((k) => ({ x: k.pos.x, y: k.pos.y, z: k.pos.z, h: k.heading, sp: k.speed, mode: k.mode, inner: 'ground', s: k.s, hitT: -99, bumpT: -99, wallT: -99, cool: {}, slow: 0, landT: -99, landSp: 0, airFrom: '', ramp: '', rampT: -99, launched: false, rail: '', railT: -99, railed: false, done: '', rec: null }));
  const name = (k: CoreKart) => (k.kind === 'player' ? modelOf(k.id) : 'ai');
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const rec = (k: CoreKart, kind: string, tag = '', v = 0, gap = 0): Rec | null => {
    const m = mem[k.id];
    if (k.progress.finished) return null;
    if (gap && sim.time - (m.cool[kind + tag] ?? -99) < gap) return null;
    m.cool[kind + tag] = sim.time;
    const hit = sim.time - m.hitT < 2.5 ? '*' : '';
    const r: Rec = { kind, tag: tag + hit, s: Math.round(m.s), lat: r1(k.lateral), x: r1(m.x), z: r1(m.z), route: k.route, who: name(k), v: r1(v), t: r1(sim.status.clock), k: k.id, sp: r1(m.sp) };
    recs.push(r);
    return r;
  };

  sim.on((e: any) => {
    const k: CoreKart | undefined = sim.karts[e.kart];
    const key = (k ? name(k) + ':' : '') + e.type;
    counts[key] = (counts[key] ?? 0) + 1;
    if (!k) return;
    const m = mem[k.id], t = sim.time;
    switch (e.type) {
      case 'hit': if (!e.blocked) m.hitT = t; break;
      case 'bump': m.bumpT = t; break;
      case 'wallHit':
        m.wallT = t;
        rec(k, 'wall', e.impact > 12 ? 'hard' : 'soft', e.impact, 0.5);
        if (t - m.landT < 0.8) rec(k, 'landing', 'wall-after', e.impact, 1);
        break;
      case 'stuck': if (m.rec) { m.rec.kind = 'wedge'; m.rec.tag = 'stuck'; } else m.rec = rec(k, 'wedge', 'stuck'); break;
      case 'fall': if (m.rec) m.rec.tag = m.inner; else m.rec = rec(k, 'fall', m.inner); break;
      case 'takeoff': {
        if (m.airFrom.endsWith('End')) break;
        // Ramps also throw karts off their bevelled sides.
        const q = m.ramp && t - m.rampT < 0.3 ? null : d.ramps.find((r: any) => r.path === pid(k) && Math.abs(ps(k) - r.s) < 6 && Math.abs(k.lateral - r.offset) < r.width / 2 + Math.max(r.bevelL ?? 0, r.bevelR ?? 0) + 1.5);
        if (q) { m.airFrom = q.id; break; }
        m.airFrom = m.ramp && t - m.rampT < 0.3 ? m.ramp : svc.state(k.id)?.ext.waterRebound === 1 ? 'rebound' : svc.state(k.id)?.ext.moveFlight ? 'move' : 'none'; if (m.airFrom === m.ramp) m.launched = true; break;
      }
      case 'railStart': case 'wallRideStart':
        // Riders caught before the rail's start still count as an attempt.
        if (e.type === 'railStart' && m.rail !== e.rail && m.done !== e.rail) { m.rail = e.rail; m.railT = t; }
        m.railed = true; m.airFrom = e.rail ?? e.zone; tally(`${name(k)}:${m.airFrom}`, true); break;
      case 'glideStart': m.airFrom = 'glide'; tally(`${name(k)}:glide:${String(e.zone).replace(/-pad$/, '')}`, true); break;
      case 'shortcut': tally(`${name(k)}:branch:${e.shortcut}`, true); break;
      case 'railEnd': case 'wallRideEnd': {
        const f = d.rails.find((r: any) => r.name === e.rail) ?? d.wallRides.find((r: any) => r.id === e.zone);
        m.airFrom = e.type;
        if (f && e.type === 'railEnd' && f.s1 - ps(k) > 15) rec(k, 'entry', 'rail-early-exit:' + e.rail, f.s1 - ps(k));
        break;
      }
      case 'land': {
        const yaw = Math.abs(wrapAngle(k.heading - tr.sampleAt(k.s, k.route).heading)) * 57.3;
        const src = m.airFrom || 'none';
        tally(`${name(k)}:land:${src}`, true);
        m.landT = t; m.landSp = m.sp;
        if (src === 'none' && e.airTime > 0.4) rec(k, 'landing', 'unauthored-air', e.airTime, 0.5);
        if (e.impact >= 20) rec(k, 'landing', 'hard:' + src, e.impact);
        if (yaw > 30 && e.airTime > 0.25 && src !== 'move') rec(k, 'landing', 'crooked:' + src, yaw);
        const hw = tr.sampleAt(k.s, k.route).halfWidth;
        if (Math.abs(k.lateral) > hw && e.airTime > 0.25) rec(k, 'landing', 'off-road:' + src, k.lateral);
        // A rebound's takeoff can be reported ahead of the landing that caused it.
        m.airFrom = svc.state(k.id)?.ext.waterRebound === 1 && svc.state(k.id)?.mode === 'air' ? 'rebound' : '';
        break;
      }
    }
  });
  svc.onEvent((e) => {
    if (e.type !== 'recoverStart') return;
    const k = sim.karts[e.kart], m = mem[e.kart];
    if (!m.rec) m.rec = rec(k, m.inner === 'ground' ? 'wedge' : 'fall', m.inner);
  });

  const drivers = new Map<number, { d: Driver; item: number; E: ReturnType<typeof rng>; seek: boolean; leg: number }>();
  for (const k of sim.karts) if (k.kind === 'player') drivers.set(k.id, { d: createDriver(DRIVERS[modelOf(k.id)], seed * 100 + k.id, svc.world(k.id)!, svc.tuning, course ? (s: number) => { const q = pid(k); return course.lineOffset(q, course.toPath(q, s)); } : undefined), item: 0, E: rng(seed * 31 + k.id), seek: false, leg: -1 });

  const limit = 120 * 420;
  for (let tick = 0; tick < limit && sim.status.phase !== 'finished'; tick++) {
    for (const k of sim.karts) {
      const D = drivers.get(k.id);
      if (!D) continue;
      const st = svc.state(k.id)!;
      const i = D.d.drive(st);
      let { steer } = i;
      // Half of the feature passes are attempted on purpose.
      const u = ps(k), here = pid(k);
      const f = feats.find((q) => q.path === here && u > q.s0 - 30 && u < q.s0 + 12 + q.len);
      if (f) {
        if (D.leg !== f.s0) { D.leg = f.s0; D.seek = D.E.next() < 0.6; }
        if (D.seek && st.mode !== 'recover') {
          if (u < f.s0 + 8 || f.side) {
            if (st.mode === 'ground' && u < f.s0 + 8) {
              // Ease over from the racing line so the approach does not cut across a corner.
              const w = Math.min(1, Math.max(0, (u - f.s0 + 30) / 18)), line = course.lineOffset(here, u + 12);
              steer = Math.max(-1, Math.min(1, pursue(new Route(course, here), k, u, line + (f.off - line) * w) + steer * 0.1)); i.drift = false;
            }
            else if (f.side && st.mode === 'air') steer = f.side * 0.7;
            else if (st.mode === 'wall') steer = 0;
          }
          if (st.mode === 'rail') { steer *= 0.3; i.drift = false; }
        }
      }
      if (st.mode === 'glide') { steer *= 0.5; i.drift = false; }
      D.item -= 1 / 120;
      const use = !!k.items[0] && D.item <= 0;
      if (use) D.item = 1 + D.E.next() * 3;
      if (!k.items[0] && D.item < 1) D.item = 1 + D.E.next() * 2;
      sim.forced.set(k.id, { throttle: i.throttle, brake: i.brake, steer, pitch: i.pitch, drift: i.drift, item: use, respawn: false });
    }
    sim.step();
    if (sim.status.phase === 'countdown' || sim.status.clock <= 0) { for (const k of sim.karts) Object.assign(mem[k.id], { x: k.pos.x, y: k.pos.y, z: k.pos.z, h: k.heading, s: k.s }); continue; }
    for (const k of sim.karts) {
      const m = mem[k.id], st = svc.state(k.id)!, t = sim.time;
      if (k.mode !== 'respawn' && m.mode !== 'respawn' && k.mods.gravity > 0) {
        const dx = k.pos.x - m.x, dz = k.pos.z - m.z, dy = k.pos.y - m.y, dh = Math.abs(wrapAngle(k.heading - m.h)) * 57.3;
        const moved = Math.hypot(dx, dz), expect = (Math.abs(m.sp) + Math.hypot(st.knock.x, st.knock.z)) / 120;
        const mv = m.mode === k.mode ? k.mode : `${m.mode}>${k.mode}`;
        const touched = t - m.bumpT < 0.1 ? '+bump' : t - m.wallT < 0.1 ? '+wall' : '';
        if (Math.abs(dy - st.vel.y / 120) > 0.2 && Math.abs(dy) > 0.2 && !st.hopping && !m.mode.startsWith('glide')) rec(k, 'jolt', 'y:' + mv, dy, 0.5);
        // A shove of over 1.5 m is a fault even against a wall.
        if (moved - expect > 0.35 && moved > 0.4) rec(k, 'jolt', 'xz:' + mv + (moved - expect > 1.5 ? '' : touched), moved, 0.5);
        if (dh > 6 && st.mode !== 'knocked' && m.inner !== 'knocked') rec(k, 'jolt', 'yaw:' + mv + touched, dh, 0.5);
        if (m.sp - k.speed > 10 && t - m.hitT > 0.2) rec(k, 'jolt', 'speed:' + mv + touched, m.sp - k.speed, 0.5);
        if (m.landT > 0 && sim.inputs[k.id].brake > 0.2) m.landT = -99;
        if (m.landT > 0 && t - m.landT > 0.5) { if (m.landSp - k.speed > 8) rec(k, 'landing', 'speed-loss', m.landSp - k.speed); m.landT = -99; }
        // Sustained crawl while driving.
        m.slow = sim.inputs[k.id].throttle > 0.5 && Math.abs(k.speed) < 4 && st.mode === 'ground' && sim.status.clock > 3 && k.mods.canDrive ? m.slow + 1 / 120 : 0;
        if (m.slow > 1.2) rec(k, 'wedge', 'crawl', m.slow, 5);
        // Ramp attempts.
        const u = ps(k), here = pid(k);
        for (const r of d.ramps) if (r.path === here && u >= r.s - 4 && u <= r.s && Math.abs(k.lateral - r.offset) < r.width / 2 - 0.3 && st.mode === 'ground' && (m.ramp !== r.id || t - m.rampT > 5 || !m.launched)) {
          if (m.ramp !== r.id || t - m.rampT > 5) { m.ramp = r.id; m.launched = false; }
          m.rampT = t;
        }
        if (m.ramp && t - m.rampT > 0.4) { tally(`${name(k)}:${m.ramp}`, m.launched); if (!m.launched) rec(k, 'entry', 'no-launch:' + m.ramp); m.ramp = ''; }
        for (const r of d.rails) if (r.path === here && u >= r.s0 && u - tr.deltaS(m.s, k.s) < r.s0 && Math.abs(k.lateral - r.offset) < 1.5) { m.rail = r.name; m.railT = t; m.railed = k.mode === 'rail'; }
        for (const r of d.wallRides) { const ramp = d.ramps.find((q: any) => q.path === r.path && Math.abs(q.s - r.s0) < 30 && q.auto); if (m.launched && m.ramp === ramp?.id && m.rail !== r.id && m.done !== r.id && m.airFrom === m.ramp) { m.rail = r.id; m.railT = t; m.railed = k.mode === 'wall'; } }
        if (m.done && t - m.railT > 8) m.done = '';
        if (m.rail && t - m.railT > 1.5) { tally(`${name(k)}:try:${m.rail}`, m.railed); if (!m.railed) rec(k, 'entry', 'missed:' + m.rail, k.lateral); m.done = m.rail; m.rail = ''; }
      } else { m.ramp = ''; m.rail = ''; m.landT = -99; m.slow = 0; }
      if (k.mode !== 'respawn' && m.mode === 'respawn') m.rec = null;
      m.x = k.pos.x; m.y = k.pos.y; m.z = k.pos.z; m.h = k.heading; m.sp = k.speed; m.mode = k.mode; m.inner = st.mode; m.s = k.s;
    }
    if (tick % 240 === 0 && sim.karts.every((k) => k.progress.finished)) break;
    if (tick % 240 === 0) sim.drainEvents();
  }
  fs.writeFileSync(out, JSON.stringify({ cls, seed, who, phase: sim.status.phase, clock: r1(sim.status.clock), counts, tries, recs,
    finish: sim.karts.map((k) => ({ who: name(k), time: k.progress.finishTime, place: k.progress.place, laps: k.progress.lapTimes.map(r1), dist: Math.round(k.progress.distance) })) }));
}
