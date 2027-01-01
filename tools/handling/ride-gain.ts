// Time gained by a clean ride on each rail and wall of a course, against the same stretch on the road,
// with one mid-rail hop, nonstop hopping and an early wall exit for comparison.
// npm run headless -- tools/handling/ride-gain.ts [track] [class] ['{...tuning}'] [nostrips]
// The window opens far enough back to arrive off any leading boost strip and closes well inside the next.
// Windows may cross the start line, and rides on branches are entered and left through the parent path.
import { createHandlingController, type HandlingService } from '../../src/sim/kart/core/controller';
import { applyTuning, defaultTuning, type Tuning } from '../../src/sim/kart/tuning';
import { createRace, discoverHooks } from '../../src/sim/registry';
import { trackOf, type Track } from '../../src/sim/track';
import { loadWorld } from '../../src/sim/world';
import { pursue, Route } from './lib/route';

const LEAD = 70, RUNOUT = 160;

interface Leg { id: string; path: number; s0: number; s1: number; off: number; road: number; side: number }

export function legsOf(t: Track): Leg[] {
  const d = t.data;
  // A lane beside the feature that crosses no pad or ramp of its own.
  const clear = (path: number, s0: number, s1: number, off: number, side: number) => {
    const one = (p: { path: number }) => p.path === path;
    const room = t.sampleAt(path, s0).halfWidth - 2;
    let first = NaN;
    for (let i = 1; i < 10; i++) {
      const o = off - side * i * 2;
      if (Math.abs(o) > room) break;
      if (i > 1 && Number.isNaN(first)) first = o;
      const near = (f: { s: number; offset: number; width: number }) => f.s > s0 - LEAD - 10 && f.s < s1 + RUNOUT && Math.abs(f.offset - o) < f.width / 2 + 1.5;
      if (!d.pads.some((p) => one(p) && near(p)) && !d.ramps.some((r) => one(r) && near(r)) && !d.rails.some((r) => one(r) && r.s1 > s0 - LEAD && r.s0 < s1 + RUNOUT && Math.abs(r.offset - o) < 2.5)) return o;
    }
    return Number.isNaN(first) ? off - side * 4 : first;
  };
  // For rails the road run follows the same lane underneath, with the rail switched off.
  const legs: Leg[] = d.rails.map((r) => ({ id: r.name, path: r.path, s0: r.s0, s1: r.s1, off: r.offset, road: r.offset, side: 0 }));
  for (const w of d.wallRides) {
    const kick = d.ramps.find((r) => r.path === w.path && Math.abs(r.s - w.s0) < 30);
    const off = kick?.offset ?? w.side * (t.sampleAt(w.path, w.s0).halfWidth - 3);
    legs.push({ id: w.id, path: w.path, s0: w.s0, s1: w.s1, off, road: clear(w.path, w.s0, w.s1, off, w.side), side: w.side });
  }
  return legs;
}

/** `clean` rides to the end; `once` adds one mid-rail hop; `mash` hops nonstop; `early` leaves a wall at once. */
type Style = 'road' | 'clean' | 'once' | 'mash' | 'early';

function drive(sim: ReturnType<typeof createRace>, t: Track, leg: Leg, style: Style) {
  const ride = style !== 'road';
  const k = sim.karts[0], svc = sim.services.handling as HandlingService;
  const lane = ride ? leg.off : leg.road, R = new Route(t, leg.path);
  const open = !R.closed && !leg.path;
  const start = open ? Math.max(0, leg.s0 - LEAD) : leg.s0 - LEAD;
  // Both runs share a lane through the lead-in, so a bend there favours neither.
  const p = R.pose(start, leg.road);
  sim.teleport(0, { pos: { x: p.x, y: p.y, z: p.z }, heading: p.heading });
  k.speed = sim.controller.topSpeed!(k, sim);
  let rode = 0, entered = false, exit = 0, from = 0, tier = 0, hopped = false, shed = 0, landed = -1, v0 = 0, s = start;
  const stop = open ? Math.min(R.length - 1, leg.s1 + RUNOUT) : leg.s1 + RUNOUT;
  for (let i = 1; i < 120 * 30; i++) {
    const st = svc.state(0);
    if (st?.mode === 'recover') return null;
    const on = st?.mode === 'rail' || st?.mode === 'wall';
    if (on) { rode += 1 / 120; entered = true; }
    const left = entered && !on;
    const here = R.locate(k.pos, s);
    s = here.s;
    if (left && !from) { from = s || 1e-3; exit = leg.path && s > R.length ? lane : here.off; }
    // After a wall, rejoin the comparison lane.
    const end = leg.side ? leg.road : lane, mix = (a: number, at: number) => a + (end - a) * Math.min(1, Math.max(0, (s - at) / 60));
    const lead = leg.road + (lane - leg.road) * Math.min(1, Math.max(0, (s - (leg.s0 - 45)) / 25));
    let steer = pursue(R, k, s, left ? mix(exit, from) : ride ? lead : mix(lane, leg.s1 - 20));
    let tap = false;
    if (ride && leg.side && !entered && st?.mode === 'air' && s > leg.s0 - 30) steer = leg.side;
    if (on && st) {
      steer = 0;
      const time = st.ext.tvRideT ?? 0;
      const ending = leg.s1 - s < Math.max(4, k.speed * 0.25);
      tier = Math.max(tier, st.ext.moveLevel ?? 0);
      // Ride it out and press once to leave.
      tap = st.mode === 'wall' ? ending || time > 1.8 || (style === 'early' && time > 0.3) : ending && time > 0.05;
      if (style === 'mash' && i % 12 === 0) tap = true;
      if (style === 'once' && !hopped && s > (leg.s0 + leg.s1) / 2) tap = hopped = true;
    }
    // Speed lost in the half second after touching down.
    if (left && landed < 0 && st?.mode === 'ground') { landed = i; v0 = k.speed; }
    if (landed >= 0 && i === landed + 60) shed = Math.max(0, v0 - k.speed);
    // Keep other rails in the window out of the measurement.
    if (st && (!ride || s < leg.s0 - 15 || (left && s > leg.s1 + 10))) st.ext.tvLockT = 0.05;
    k.coins = 0;
    const before = s;
    sim.forced.set(0, { throttle: 1, brake: 0, steer, pitch: 0, drift: tap, item: false, respawn: false });
    sim.step();
    sim.drainEvents();
    const now = R.locate(k.pos, s).s;
    if (before < stop && now >= stop && i > 60) return { time: (i - (now - stop) / Math.max(1e-6, now - before)) / 120, rode, tier, shed };
  }
  return null;
}

export function rideGains(track: string, cls: string, tuning: Tuning, strips = true) {
  // Track hooks only: the race flow would finish a one-lap race as soon as a window crosses the line.
  const sim = createRace({ track, hooks: discoverHooks(track).filter((h) => h.slot === 'track'), controller: createHandlingController({}, { tuning }), config: { mode: 'race', kartCount: 1, skipCountdown: true, speedClass: cls, items: false } });
  sim.status.phase = 'racing';
  sim.data.trackHazards = false;
  const t = trackOf(sim.track);
  if (!t) throw new Error(`${track} is not a compiled course`);
  const kept = strips ? [] : t.data.boostStrips.splice(0);
  try {
    const legs = legsOf(t);
    if (legs.length) drive(sim, t, legs[0], 'road'); // settle state left over from the start
    return legs.map((leg) => {
      const road = drive(sim, t, leg, 'road'), ride = drive(sim, t, leg, 'clean');
      const gain = (r: typeof ride) => (road && r ? road.time - r.time : NaN);
      const alt = (style: Style) => gain(drive(sim, t, leg, style));
      return {
        id: leg.id, wall: !!leg.side, length: Math.round(leg.s1 - leg.s0), road: road?.time ?? NaN, rode: ride?.rode ?? 0,
        tier: ride?.tier ?? 0, shed: ride?.shed ?? 0, gain: gain(ride),
        once: leg.side ? NaN : alt('once'), sloppy: alt(leg.side ? 'early' : 'mash'),
      };
    });
  } finally {
    t.data.boostStrips.push(...kept);
  }
}

export default async function main([track = 'marina-night', cls = 'standard', over = '{}', strips]: string[]) {
  await loadWorld();
  const tuning = defaultTuning();
  applyTuning(JSON.parse(over), tuning);
  for (const g of rideGains(track, cls, tuning, strips !== 'nostrips'))
    console.log(`${g.id.padEnd(16)} ${String(g.length).padStart(4)} m  road ${g.road.toFixed(2)} s  rode ${g.rode.toFixed(2)} s  gain ${g.gain.toFixed(2)} s  tier ${g.tier}  shed ${g.shed.toFixed(1)} m/s  ${g.wall ? 'early exit' : `one hop ${g.once.toFixed(2)} s  mashing`} ${g.sloppy.toFixed(2)} s`);
}
