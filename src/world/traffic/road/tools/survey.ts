// node tools/eval/lib/node.mjs src/world/traffic/road/tools/survey.ts [seconds]
// Checks traffic across the whole city and clearance around every registered track.
import { createRace, tracks } from '../../../../sim/registry';
import { clearanceMask, trackOf } from '../../../../sim/track';
import { loadWorld } from '../../../../sim/world';
import { clearancesFor } from '../../sim/clearance';
import { findOverlaps } from '../audit';
import { loadNet, loadParking, loadRoutes } from '../load';
import { Parking } from '../parking';
import { at, sample } from '../path';
import { DT, TrafficSim } from '../sim';

export default async ([secs = '40']: string[]) => {
  const w = await loadWorld(), N = Number(secs) / DT;
  const net = (await loadNet(w))!, routes = await loadRoutes(net), parking = new Parking(loadParking(net, routes));
  console.log(parking.bays.length, 'parking bays');
  const sim = new TrafficSim(net, 11); sim.routes = routes; sim.clock = 17.5 * 3600; sim.cap = 220; sim.radius = 380; sim.reach = 560;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const s of net.segs) { x0 = Math.min(x0, s.a.x); x1 = Math.max(x1, s.a.x); z0 = Math.min(z0, s.a.z); z1 = Math.max(z1, s.a.z); }
  const geo = w.services.get('geo');
  console.log(net.src.name, net.segs.length, 'segs', net.segs.filter((s) => s.fringe).length, 'fringe', routes.length, 'routes', [x0, z0, x1, z1].map(Math.round), 'geo', geo?.coverage);
  const run = (x: number, z: number, check?: (x: number, y: number, z: number) => boolean) => {
    sim.populate(x, z, 8);
    const seen = new Set<string>(); let sp = 0, n = 0, idle = 0, bad = 0; const r0 = sim.stats.redRuns, e0 = sim.stats.entered, c0 = sim.stats.cleared;
    let where = '';
    for (let i = 0; i < N; i++) {
      sim.step();
      if (i % 15) continue;
      for (const v of sim.cars) { sp += v.v; n++; idle = Math.max(idle, v.idle); if (check?.(v.x, v.y, v.z)) { bad++; where = `${v.x | 0},${v.y | 0},${v.z | 0}`; } }
      for (const [a, b] of findOverlaps(sim)) { const k = Math.min(a.id, b.id) + ':' + Math.max(a.id, b.id); if (!seen.has(k) && !where) where = `ov@${a.x | 0},${a.y | 0},${a.z | 0} ${a.link.id}/${b.link.id}`; seen.add(k); }
    }
    return { cars: sim.cars.length, buses: sim.cars.filter((v) => v.route).length, kmh: Math.round((sp / Math.max(1, n)) * 3.6), idle: Math.round(idle), ov: seen.size, red: sim.stats.redRuns - r0, ent: sim.stats.entered - e0, clr: sim.stats.cleared - c0, bad, where };
  };
  const tot = { ov: 0, red: 0, ent: 0, clr: 0 };
  for (let x = x0 + 350; x < x1; x += 700) for (let z = z0 + 350; z < z1; z += 700) {
    if (net.segsNear(x, z, 300).length < 5) continue;
    const r = run(x, z);
    tot.ov += r.ov; tot.red += r.red; tot.ent += r.ent; tot.clr += r.clr;
    console.log(x | 0, z | 0, JSON.stringify(r));
  }
  console.log('total', tot);

  sim.cap = 165; sim.radius = 300; sim.reach = 750;
  const q = sample();
  for (const def of tracks.values()) {
    if (!def.inCity || def.layout === 'open') continue;
    const race = createRace({ track: def.id, config: { seed: 1, skipCountdown: true } });
    const c = clearancesFor(race.track, race.config.mode, []).road;
    sim.setClearance(c);
    parking.reset(); parking.update(0, 0, 1e5, 1e5, sim.clock, c);
    console.log(def.id, 'parked in corridor', parking.live.filter((b) => c.has(b.x, b.y, b.z)).length);
    const T = trackOf(race.track), m = T ? clearanceMask(T) : null;
    const leaks: string[] = [];
    if (m) for (const s of net.segs) if (!s.closed) outer: for (const l of s.lanes) for (let i = 0; i <= l.len; i += 5) {
      at(l.path, i, q);
      if (m.contains(q.x, q.z, 0, q.y)) { leaks.push(`${s.src.name || s.edge}@${q.x | 0},${q.y | 0},${q.z | 0}`); break outer; }
    }
    console.log(def.id, def.layout, 'closed', net.segs.filter((s) => s.closed).length, 'leaks', leaks.length, leaks.slice(0, 6).join(' '));
    for (let k = 0; k < 4; k++) {
      const s = c.segs[Math.floor((k / 4) * c.segs.length)];
      console.log('  ', JSON.stringify(run(s.ax, s.az, (x, y, z) => c.has(x, y, z))));
    }
  }
};
