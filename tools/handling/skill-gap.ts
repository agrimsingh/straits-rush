// Solo, item-free laps by driver model, with time split by kind of track.
// npm run headless -- tools/handling/skill-gap.ts <class> <model[,model]> <runs> <out.json> [variant] ['{driver overrides}']
// variant: full | nostrips | clean (no strips, pads, ramps or rides)
import fs from 'node:fs';
import { wrapAngle } from '../../src/core/math';
import { createHandlingController, type HandlingService } from '../../src/sim/kart/core/controller';
import { defaultTuning } from '../../src/sim/kart/tuning';
import { createRace, discoverHooks } from '../../src/sim/registry';
import { trackOf } from '../../src/sim/track';
import { loadWorld } from '../../src/sim/world';
import { createDriver, DRIVERS, rng, type DriverModel } from './playtest/driver';

const REF = DRIVERS.reference;
const IDEAL = { ...REF, line: 1, lead: 0.3, minCurv: 1 / 95, hold: 0.5 };
export const MODELS: Record<string, DriverModel & { seek?: number; planned?: boolean }> = {
  ...Object.fromEntries(Object.entries(DRIVERS).map(([n, m]) => [n, { ...m, planned: true }])),
  ideal: { ...IDEAL, name: 'ideal', seek: 1, planned: true },
  nodrift: { ...IDEAL, name: 'nodrift', driftChance: 0, seek: 1, planned: true },
  'ideal-road': { ...IDEAL, name: 'ideal-road', seek: 0, planned: true },
  'nodrift-road': { ...IDEAL, name: 'nodrift-road', driftChance: 0, seek: 0, planned: true },
};
const SEEK: Record<string, number> = { skilled: 0.9, average: 0.5, novice: 0.15 };
const BIN = 10;

export default async function main([cls = 'standard', models = 'average', runsS = '4', out = '/tmp/gap.json', variant = 'full', over = '{}', seed0 = '1']: string[]) {
  await loadWorld();
  const tuning = defaultTuning();
  const clean = variant === 'clean';
  if (clean) tuning.traversal.enabled = 0;
  const hooks = discoverHooks('marina-night').filter((h) => h.id === 'track');
  const sim = createRace({ track: 'marina-night', hooks, controller: createHandlingController({}, { tuning }), config: { mode: 'race', kartCount: 1, skipCountdown: true, speedClass: cls, items: false, racers: [{ kind: 'player' }] } });
  const t = trackOf(sim.track)!, d = t.data, tr = sim.track, k = sim.karts[0], svc = sim.services.handling as HandlingService;
  const strips = d.boostStrips.filter((b) => b.path === 0).map((b) => [b.s0, b.s1]);
  const corners = d.corners.filter((c) => c.path === 0);
  const ramps = d.ramps.filter((r) => r.path === 0 && !r.auto);
  const feats = [...d.rails.map((r) => ({ s0: r.s0, s1: r.s1, off: r.offset, side: 0 })), ...d.wallRides.map((w) => ({ s0: w.s0, s1: w.s1, off: d.ramps.find((r) => r.auto && Math.abs(r.s - w.s0) < 30)?.offset ?? w.side * 7, side: w.side as number }))];
  const nb = Math.ceil(tr.length / BIN);
  const kinds = Array.from({ length: nb }, (_, i) => {
    const s = i * BIN + BIN / 2, within = (a: number, b: number) => s >= a && s < b;
    if (corners.some((c) => within(c.s0 - 20, c.s1 + 30))) return 'corner';
    if (feats.some((f) => within(f.s0 - 20, f.s1 + 20))) return 'ride';
    if (ramps.some((r) => within(r.s - 15, r.s + 50))) return 'ramp';
    if (strips.some(([a, b]) => within(a, b))) return 'strip';
    return 'straight';
  });
  if (variant !== 'full') { d.boostStrips.length = 0; for (const l of (t as any).stripsBy) l.length = 0; }
  if (clean) for (const key of ['rampsBy', 'padsBy']) for (const l of (t as any)[key]) l.length = 0;
  sim.status.phase = 'racing';

  let walls: number[] = [], falls = 0, tiers = [0, 0, 0, 0], rides = 0, tricks = 0;
  sim.on((e) => {
    if (e.type === 'wallHit') walls.push(Math.round(k.s));
    if (e.type === 'driftEnd') tiers[e.level]++;
    if (e.type === 'railStart' || e.type === 'wallRideStart') rides++;
    if (e.type === 'trick') tricks++;
  });
  svc.onEvent((e) => { if (e.type === 'recoverStart') falls++; });

  const res: object[] = [];
  const overs = [JSON.parse(over)].flat();
  for (const name of models.split(',')) for (const o of overs) {
    const m = { ...MODELS[name], ...o };
    for (let r = 0; r < Number(runsS); r++) {
      const seed = Number(seed0) + r;
      const p = t.poseAt(0, tr.length - 120, 0);
      sim.teleport(0, { pos: { x: p.x, y: p.y, z: p.z }, heading: p.heading });
      k.speed = sim.controller.topSpeed!(k, sim);
      const drv = createDriver(m, seed, svc.world(0)!, tuning, m.planned ? (s) => t.lineOffset(0, s) : undefined), E = rng(seed * 977);
      const take = feats.map(() => !clean && E.next() < (m.seek ?? SEEK[name] ?? 0));
      const bins = new Array(nb).fill(0), speed = new Array(nb).fill(0), entry: Record<string, number> = {};
      let on = false, time = 0, drift = 0, brake = 0, boost = 0, prev = k.s, done = false;
      for (let i = 0; i < 120 * 240 && !done; i++) {
        const st = svc.state(0)!, inp = drv.drive(st);
        let steer = inp.steer;
        const fi = feats.findIndex((f) => k.s > f.s0 - 70 && k.s < (f.side ? f.s1 : f.s0 + 12));
        if (fi >= 0 && take[fi]) {
          const f = feats[fi];
          if (st.mode === 'ground' && k.s < f.s0 + 8) {
            const q = tr.pointAt(k.s + 14, f.off);
            steer = Math.max(-1, Math.min(1, wrapAngle(Math.atan2(-(q.x - k.pos.x), -(q.z - k.pos.z)) - k.heading) * 3));
            inp.drift = false;
          } else if (f.side && st.mode === 'air' && k.s < f.s0 + 50) steer = f.side * 0.7;
        }
        if (st.mode === 'rail' || st.mode === 'wall') { steer = 0; inp.drift = false; }
        k.coins = 0;
        sim.forced.set(0, { throttle: inp.throttle, brake: inp.brake, steer, pitch: 0, drift: inp.drift, item: false, respawn: false });
        sim.step();
        sim.drainEvents();
        const wrapped = prev - k.s > tr.length / 2;
        if (on) {
          const b = Math.min(nb - 1, Math.floor(prev / BIN));
          bins[b] += 1 / 120; speed[b] += k.speed / 120; time += 1 / 120;
          if (st.driftDir) drift += 1 / 120;
          if (inp.brake > 0 || inp.throttle < 1) brake += 1 / 120;
          if (st.boostTime > 0) boost += 1 / 120;
          for (const c of corners) if (prev < c.s0 && k.s >= c.s0) entry[Math.round(c.s0)] = Math.round(k.speed * 10) / 10;
          done = wrapped;
        } else if (wrapped) { on = true; walls = []; falls = rides = tricks = 0; tiers = [0, 0, 0, 0]; }
        prev = k.s;
      }
      res.push({ cls, model: name, over: o, variant, seed, done, time, drift, brake, boost, walls, falls, tiers, rides, tricks, entry, bins: bins.map((v) => +v.toFixed(3)), speed: speed.map((v, i) => (bins[i] ? +(v / bins[i]).toFixed(1) : 0)) });
    }
  }
  fs.writeFileSync(out, JSON.stringify({ kinds, corners: corners.map((c) => ({ name: Math.round(c.s0), s0: c.s0, s1: c.s1, r: c.radius, turn: c.turnDeg, lvl: c.driftLevel, ok: c.driftAllowed })), res }));
}
