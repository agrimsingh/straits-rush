/** npm run headless -- src/world/crowds/sim/bench.ts [out.json] [hotspot,...|*] [geo] */
import { writeFileSync } from 'node:fs';
import { loadWorld } from '../../../sim/world';
import { sharedGeoData } from '../../data';
import { City } from './city';
import { CrowdSim } from './crowd';
import { HOTSPOTS } from './hotspots';
import { loadCitySource } from './sources';
import { CityStream } from './stream';

export default async (args: string[] = []) => {
  const [out, only, source] = args;
  const world = await loadWorld();
  const geo = await sharedGeoData();
  const t0 = performance.now();
  const src = await loadCitySource(geo, (n) => (source === 'geo' ? undefined : world.services.get(n)));
  if (!src || !geo) { console.log('no geo data'); return; }
  const ground = (x: number, z: number) => world.groundHeight(x, z);
  const res: any = { source: src.origin, loadMs: Math.round(performance.now() - t0), edges: src.graph.edges.length, hotspots: {} };
  for (const h of HOTSPOTS) {
    if (only && only !== '*' && !only.split(',').includes(h.id)) continue;
    const city = new City(src, ground), st = new CityStream(city, 200);
    let worst = 0, total = 0;
    for (const [tx, tz] of st.keys(h.x, h.z)) {
      const it = city.build(tx, tz, await src.loadTile(tx, tz));
      for (;;) { const a = performance.now(), r = it.next(), d = performance.now() - a; total += d; worst = Math.max(worst, d); if (r.done) break; }
    }
    const sim = new CrowdSim({ seed: 5, ground });
    sim.setCity(city); sim.setEnv(h.peak, 0, 1); sim.setFocus(h.x, ground(h.x, h.z), h.z);
    const w0 = performance.now(); sim.update(0); const warmMs = performance.now() - w0;
    for (let i = 0; i < 120; i++) sim.update(1 / 60);
    const times: number[] = [];
    let ov = 0, deep = 0, samples = 0;
    for (let i = 0; i < 600; i++) {
      const a = performance.now(); sim.update(1 / 60); times.push(performance.now() - a);
      if (i % 100 === 99) { const c = sim.census(); ov += c.overlaps; deep += c.deepOverlaps; samples++; }
    }
    const c = sim.census();
    times.sort((a, b) => a - b);
    const r = { hour: h.peak, ...c, avgOverlaps: +(ov / samples).toFixed(1), avgDeepOverlaps: +(deep / samples).toFixed(1), cpuAvgMs: +(times.reduce((s, v) => s + v, 0) / times.length).toFixed(3), cpuP95Ms: +times[Math.floor(times.length * 0.95)].toFixed(3), cpuMaxMs: +times[times.length - 1].toFixed(2), buildMs: +total.toFixed(0), worstSliceMs: +worst.toFixed(1), warmMs: +warmMs.toFixed(1) };
    res.hotspots[h.id] = r;
    console.log(h.id, JSON.stringify(r));
  }
  // Kart passes through the densest spots, and a sustained load near 800 people.
  const city = new City(src, ground);
  await new CityStream(city, 200).ensure(500, -150, 500);
  const mk = (x: number, z: number, h: number, scale: number) => { const s = new CrowdSim({ seed: 9, ground }); s.setCity(city); s.setEnv(h, 0, 1); s.setFocus(x, 4, z); s.ambientScale = scale; s.update(0); return s; };
  res.kartPasses = [];
  for (const [ax, az, bx, bz] of [[597, -74, 627, -125], [480, 60, 540, 0], [163, -350, 160, -400], [140, -405, 165, -432]]) for (const sp of [6, 12, 20]) {
    const s = mk((ax + bx) / 2, (az + bz) / 2, 18.5, 1), L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    s.setKart(0, ax, ground(ax, az), az, 0, 0, Math.atan2(-ux, -uz)); s.rewarm(); s.update(0);
    for (let d = 0; d < L; d += sp / 60) { s.setKart(0, ax + ux * d, ground(ax, az), az + uz * d, ux * sp, uz * sp, Math.atan2(-ux, -uz)); s.update(1 / 60); }
    s.clearAmbient();
    res.kartPasses.push({ from: [ax, az], speed: sp, dodges: s.dodges, lastResortSteps: s.nudges, minClearance: +s.minClear.toFixed(3) });
  }
  // Placement against the drawn city, turnover and jams over a minute.
  res.validation = {};
  const bld: any = world.services.get('buildings');
  for (const [x, z] of [[160, -415], [600, -125], [480, 45], [330, -660], [60, -170], [700, -400]]) {
    const s = mk(x, z, 18.5, 1);
    let road = 0, wall = 0, seen = 0, stuck = 0, movers = 0, turn = 0;
    const first = new Set(Array.from(s.buf.uid.subarray(0, s.buf.count)));
    const last = new Map<number, number[]>();
    for (let t = 0; t < 60 * 20; t++) {
      s.update(1 / 20);
      if (t % 10 === 0) for (let i = 0; i < s.buf.count; i++) { const a = s.out[i], o = last.get(s.uid[a]); if (o && (s.sub[a] !== 0 || s.dir[a] !== o[3])) last.delete(s.uid[a]); }
      if (t % 100 !== 99) continue;
      for (let i = 0; i < s.buf.count; i++) {
        const a = s.out[i], px = s.x[a], py = s.y[a], pz = s.z[a];
        seen++;
        if (!s.deck[a] && !s.edge[a]?.cross) {
          if (src.onRoad?.(px, py, pz)) road++;
          if (bld?.resolveCircle?.(px, py + 0.3, pz, 0.1)?.hit) wall++;
        }
        turn += Math.abs(s.turn[a]);
        if (s.mode[a] === 2 && s.sub[a] === 0) {
          const o = last.get(s.uid[a]);
          if (o && t - o[2] === 100) { movers++; if (Math.hypot(px - o[0], pz - o[1]) < 1) stuck++; }
          last.set(s.uid[a], [px, pz, t, s.dir[a]]);
        }
      }
    }
    let fresh = 0; for (let i = 0; i < s.buf.count; i++) if (!first.has(s.buf.uid[i])) fresh++;
    res.validation[`${x},${z}`] = { people: s.n, samples: seen, onRoad: road, inBuilding: wall, stuckShare: +(stuck / Math.max(1, movers)).toFixed(4), newAfter60s: fresh, meanTurn: +(turn / Math.max(1, seen)).toFixed(3) };
    s.clearAmbient();
  }
  console.log(JSON.stringify(res.validation));
  res.load = {};
  const time = (name: string, s: CrowdSim) => {
    for (let i = 0; i < 300; i++) s.update(1 / 60);
    const t: number[] = [];
    for (let i = 0; i < 900; i++) { const a = performance.now(); s.update(1 / 60); t.push(performance.now() - a); }
    t.sort((a, b) => a - b);
    res.load[name] = { people: s.n, walking: s.census().walking, cpuAvgMs: +(t.reduce((a, b) => a + b, 0) / t.length).toFixed(3), cpuP95Ms: +t[855].toFixed(3), cpuMaxMs: +t[899].toFixed(2) };
  };
  { const s = mk(590, -110, 20, 4); s.limit = 800; s.radius = 200; s.rewarm(); s.update(0); time('streetMix', s); s.clearAmbient(); }
  {
    const s = new CrowdSim({ seed: 2 }); s.setFocus(0, 0, 0);
    s.service.place({ id: 'w', owner: 'bench', count: 800, paths: Array.from({ length: 16 }, (_, i) => ({ points: [{ x: -60, y: 0, z: i * 8 - 60 }, { x: 60, y: 0, z: i * 8 - 60 }], width: 5, both: true })) });
    s.update(0); time('allWalking', s);
  }
  console.log(JSON.stringify({ kartPasses: res.kartPasses, load: res.load }));
  if (out && out !== '-') writeFileSync(out, JSON.stringify(res, null, 1));
};
