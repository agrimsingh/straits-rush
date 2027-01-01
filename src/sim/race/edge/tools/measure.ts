// Measures the edge on every shipped course and in the city.
// npm run headless -- src/sim/race/edge/tools/measure.ts [out.json] [seconds]
import { writeFileSync } from 'node:fs';
import { createRace, discoverHooks, fallbackRoam, tracks } from '../../../registry';
import type { RaceSim, StepHooks } from '../../../sim';
import { trackOf } from '../../../track/adapter';
import { driverHook } from '../../../track/driver';
import { world, loadWorld } from '../../../world';
import hook from '../edge.hook';
import { courseShape, worldSite } from '../shape';
import type { EdgeService } from '../types';

const edge = (s: RaceSim) => s.services.edge as EdgeService;
const r1 = (v: number) => Math.round(v * 10) / 10;

function census(s: RaceSim) {
  const t0 = performance.now(), sh = edge(s).shape, ms = performance.now() - t0;
  let total = 0, bare = 0, crossings = 0; const kinds: Record<string, number> = {};
  for (const q of sh.spans) {
    let L = 0; for (let i = 1; i < q.points.length; i++) L += Math.hypot(q.points[i].x - q.points[i - 1].x, q.points[i].z - q.points[i - 1].z);
    total += L; if (!q.dressed) bare += L; if (q.crossing) crossings++;
    kinds[q.kind] = Math.round((kinds[q.kind] ?? 0) + L);
  }
  return { spans: sh.spans.length, metres: Math.round(total), undressed: Math.round(bare), crossings, kinds, rings: sh.rings.length, buildMs: Math.round(ms) };
}

export default async function ([out, secs]: string[]) {
  await loadWorld();
  const T = Number(secs) || 60;
  const courses: any[] = [];
  for (const [id, def] of tracks) {
    const ai = (on: boolean) => {
      const sim = createRace({ track: def, hooks: discoverHooks(id).filter((h) => on || h.id !== 'edge'), config: { seed: 7, racers: Array.from({ length: 6 }, () => ({ kind: 'ai' as const })), skipCountdown: true } });
      if (on) void edge(sim).shape;
      sim.stepSeconds(Math.min(T, 30));
      return JSON.stringify(sim.snapshot());
    };
    const identical = ai(true) === ai(false);
    const row: any = { id, ...census(createRace({ track: def, config: { kartCount: 1 } })), aiIdentical: identical };
    const t = trackOf(def);
    if (t) { const t0 = performance.now(); courseShape(t, !!def.inCity, worldSite()); row.buildMs = Math.round(performance.now() - t0); }
    if (trackOf(def)) {
      // A scripted driver in the player's seat shows whether ordinary racing is disturbed.
      const drive = (on: boolean) => {
        const d = driverHook(() => ({}));
        const seat: StepHooks = { ...d, init: (s) => { d.init!(s); (s.services as any).seat = s.services.trackDrivers; delete s.services.trackDrivers; }, input: (s, dt) => { s.services.trackDrivers = s.services.seat; d.input!(s, dt); delete s.services.trackDrivers; } };
        const sim = createRace({ track: def, hooks: [...discoverHooks(id).filter((h) => h.id !== 'edge' && h.slot !== 'ai' && h.id !== 'ai'), seat, ...(on ? [hook] : [])], config: { seed: 7, racers: [{ kind: 'player' }], items: false, skipCountdown: true } });
        let warned = 0, turned = 0; const where = new Set<string>();
        for (let i = 0; i < T * 120; i++) {
          sim.step();
          const w = on ? edge(sim).warning(0) : null;
          if (w) { warned++; if (w.turning) turned++; const k = sim.karts[0]; where.add(`${k.route}@${Math.round(k.s / 50) * 50}:${w.context}${w.turning ? '!' : ''}`); }
        }
        return { warned: r1(warned / 120), turned: r1(turned / 120), where: [...where], s: sim.karts[0].s, snap: JSON.stringify(sim.snapshot()) };
      };
      const a = drive(true), b = drive(false);
      Object.assign(row, { warnedSeconds: a.warned, turnedSeconds: a.turned, where: a.where, sameRun: a.snap === b.snap, reached: Math.round(a.s) });
    }
    console.log(JSON.stringify(row));
    courses.push(row);
  }

  // Drive at every road crossing of the city edge.
  const sim = createRace({ track: fallbackRoam(), config: { mode: 'freeroam', kartCount: 1, skipCountdown: true, options: { modes: false } } });
  const city = census(sim), roads = world.services.get('roads');
  let tried = 0, held = 0, warnedN = 0, worst = Infinity;
  for (const q of edge(sim).shape.spans) {
    if (!q.crossing) continue;
    const m = { x: (q.points[0].x + q.points[1].x) / 2, y: q.points[0].y, z: (q.points[0].z + q.points[1].z) / 2 }, n = q.inward[0];
    const at = roads?.nearestEdge(m.x + n.x * 70, m.z + n.z * 70, { maxDist: 30, y: m.y });
    if (!at) continue;
    tried++;
    sim.teleport(0, { pos: { x: at.x, y: at.y + 0.2, z: at.z }, heading: Math.atan2(-(m.x - at.x), -(m.z - at.z)) });
    sim.karts[0].speed = 25; sim.setInput(0, { throttle: 1, steer: 0, brake: 0 });
    let low = Infinity, w = false;
    for (let i = 0; i < 600; i++) { sim.step(); const p = sim.karts[0].pos; low = Math.min(low, edge(sim).distance(p.x, p.y, p.z)); w ||= !!edge(sim).warning(0); }
    if (low > 1.5) held++; if (w) warnedN++; worst = Math.min(worst, low);
  }
  // Drive along each crossing road in both lanes and see whether the kart is still on the road afterwards.
  let lanes = 0, kept = 0;
  const R2: any = roads, onRoad = () => { const p = sim.karts[0].pos; return !!R2.isOnRoad(p.x, p.z, p.y); };
  if (typeof R2?.isOnRoad === 'function') for (const q of edge(sim).shape.spans) {
    if (!q.crossing) continue;
    const n = q.inward[0], c = R2.nearestEdge((q.points[0].x + q.points[1].x) / 2 + n.x * 5, (q.points[0].z + q.points[1].z) / 2 + n.z * 5, { maxDist: 15, y: q.points[0].y });
    if (!c) continue;
    const sg = -Math.sin(c.heading) * n.x - Math.cos(c.heading) * n.z > 0 ? 1 : -1, s = Math.max(0, Math.min(c.edge.length, c.s + sg * 60));
    if (Math.abs(s - c.s) < 40) continue;
    for (const lane of [0.25, -0.25]) {
      const at = R2.pointOnEdge(c.id, s, lane * c.edge.width);
      sim.teleport(0, { pos: { x: at.x, y: at.y + 0.2, z: at.z }, heading: at.heading + (sg > 0 ? Math.PI : 0) });
      const k = sim.karts[0]; k.speed = 25; sim.setInput(0, { throttle: 1, steer: 0, brake: 0 });
      let i = 0;
      for (; i < 600 && !(k.ext.edge?.w > 0); i++) sim.step();
      if (i === 600 || !onRoad()) continue;
      lanes++; for (let j = 0; j < 720 && k.ext.edge?.w > 0; j++) sim.step(); sim.stepSeconds(1); if (onRoad()) kept++;
    }
  }
  const roam = { ...city, approaches: tried, warned: warnedN, heldOffWall: held, closest: r1(worst), laneApproaches: lanes, onRoadAfter: kept };
  console.log(JSON.stringify(roam));
  if (out) writeFileSync(out, JSON.stringify({ seconds: T, roam, courses }, null, 1));
}
