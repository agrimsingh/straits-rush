/**
 * Fingerprints collision geometry and driving on every race track with some world data left out.
 *   node scripts/headless.mjs tools/phone/load/sim-proof.ts <out.json> [skip,ids] [seconds]
 * tools/phone/load/sim-proof.sh runs it with and without the phone skips and compares.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { phoneSkippedWorld } from '../../../src/phone/mode';
import { createRace, createTrackRuntime, tracks } from '../../../src/sim/registry';
import type { RaceSim } from '../../../src/sim/sim';
import { loadWorld, world } from '../../../src/sim/world';

const hasher = () => {
  const h = createHash('sha1');
  return { add: (v: unknown) => { h.update(JSON.stringify(v ?? null)); h.update(';'); }, done: () => h.digest('hex').slice(0, 16) };
};

function drive(sim: RaceSim, seconds: number, each?: (i: number) => void) {
  const h = hasher(), counts: Record<string, number> = {};
  sim.on((e) => { const k = (e as any).kind && /:event$/.test(e.type) ? `${e.type}:${(e as any).kind}` : e.type; counts[k] = (counts[k] ?? 0) + 1; });
  let walls = 0;
  sim.services.handling?.onEvent?.((e: any) => { if (e?.type === 'wall') walls++; });
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    each?.(i);
    sim.step();
    if (i % 10 === 0) for (const k of sim.karts) h.add([k.pos.x, k.pos.y, k.pos.z, k.heading, k.speed, k.surface]);
  }
  const lead = sim.karts[sim.status.order[0]];
  const c = hasher(); c.add(Object.entries(counts).sort());
  return { hash: h.done(), lead: +lead.progress.distance.toFixed(3), walls: walls + (counts.wallHit ?? 0), bumps: counts.bump ?? 0, events: Object.values(counts).reduce((a, b) => a + b, 0), ev: c.done() };
}

export default async function main([out, skip = '', seconds = '60']: string[]) {
  for (const id of skip.split(',').filter(Boolean)) phoneSkippedWorld.add(id);
  const t0 = performance.now();
  await loadWorld();
  const loadMs = Math.round(performance.now() - t0);
  (globalThis as any).gc?.();
  const mem = process.memoryUsage();
  const res: any = { skip, loadMs, heapMB: Math.round(mem.heapUsed / 1048576), bufMB: Math.round(mem.arrayBuffers / 1048576), services: [...world.services.keys()], colliders: world.colliders.size, tracks: {} };
  const secs = Number(seconds);
  for (const def of tracks.values()) {
    if (def.stub) continue;
    const rt = createTrackRuntime(def, [...world.colliders]);
    const geo = hasher();
    let probes = 0, hits = 0;
    for (let s = 0; s < rt.length; s += 4) {
      const q = rt.sampleAt(s);
      geo.add([q.center, q.tangent, q.up, q.halfWidth, q.left, q.right, q.surface, q.traversal]);
      for (const f of [-2.5, -1.4, -1.05, -0.95, -0.5, 0, 0.5, 0.95, 1.05, 1.4, 2.5]) {
        const p = rt.pointAt(s, f * q.halfWidth);
        const g = rt.groundAt(p, 3), w = rt.wallAt(p, 1.2);
        probes++; if (w) hits++;
        geo.add([g && [g.y, g.normal, g.surface, g.offroad], w && [w.depth, w.normal, w.kind], rt.waterAt?.(p)?.y, rt.boostPadAt?.(p)?.id]);
      }
    }
    geo.add([rt.length, rt.checkpoints, rt.racingLines, def.spawn, def.pickups, def.shortcuts]);
    const ai = (n: number) => Array.from({ length: n }, () => ({ kind: 'ai' as const }));
    const race = drive(createRace({ track: def.id, config: { seed: 7, racers: ai(8), skipCountdown: true } }), secs);
    // A reckless driver dropped along the whole course, steering into both edges.
    const wild = createRace({ track: def.id, config: { seed: 3, racers: [{ kind: 'player' }], skipCountdown: true, items: false } });
    const legs = 16, per = 180;
    const crash = drive(wild, (legs * per) / 60, (i) => {
      const leg = Math.floor(i / per), t = i % per;
      const side = leg % 2 ? 1 : -1;
      if (t === 0) { const q = wild.track.respawnPose((leg / legs) * wild.track.length); wild.teleport(0, { pos: q.pos, heading: q.heading + side * 0.5 }); }
      wild.forced.set(0, { throttle: 1, brake: 0, steer: t < 110 ? side * 0.25 : -side * 0.8, drift: t > 120 && t < 170 });
    });
    const trial = drive(createRace({ track: def.id, config: { mode: 'timetrial', seed: 5, racers: ai(1), skipCountdown: true } }), 15);
    res.tracks[def.id] = { geo: geo.done(), probes, hits, race, crash, trial };
    console.log(def.id, JSON.stringify(res.tracks[def.id]));
  }
  writeFileSync(out, JSON.stringify(res, null, 1));
}
