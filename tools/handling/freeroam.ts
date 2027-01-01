// Drive the handling controller through the real city colliders, set up the way the app starts free roam.
// npm run headless -- tools/handling/freeroam.ts [--speed=18] [--routes=8] [--fallback]
import { PLAY_AREA as A } from '../../src/core/geo';
import { wrapAngle } from '../../src/core/math';
import { createFallbackController } from '../../src/sim/fallback/controller';
import { createRace, tracks } from '../../src/sim/registry';
import type { Pose, TrackDef } from '../../src/sim/trackTypes';
import { loadWorld } from '../../src/sim/world';
import { rng } from '../../src/world/roads/kit/geom';
import { DISTRICTS } from '../../src/world/roads/network/districts';
import type { Lane, Roads } from '../../src/world/roads/sim/api';
import { RANK } from '../../src/world/roads/sim/movements';

const OPEN_FALLBACK: TrackDef = { id: 'freeroam', name: 'Free Roam', layout: 'open', laps: 1, inCity: true, stub: true, killY: -200,
  main: { id: 'main', points: [{ x: -200, y: 4, z: 200, width: 20 }, { x: -200, y: 4, z: -200, width: 20 }] },
  spawn: [{ pos: { x: -200, y: 4, z: 100 }, heading: 0 }] };

const r2 = (v: number) => Math.round(v * 100) / 100;
const at = (p: { x: number; y: number; z: number }) => `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`;

export default async function main(args: string[]) {
  const opt = (k: string, d: number) => Number(args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d);
  const speed = opt('speed', 18), routes = opt('routes', 8), fallback = args.includes('--fallback');
  const w = await loadWorld();
  const roads = w.services.get('roads') as Roads | undefined;
  console.log('services:', [...w.services.keys()].join(' '));
  console.log('colliders:', [...w.colliders].map((c) => c.id).join(' '));
  const base = [...tracks.values()].find((t) => t.layout === 'open') ?? OPEN_FALLBACK;
  console.log('track:', base.id, fallback ? '(fallback controller)' : '(handling controller)');

  const make = (spawn?: Pose) => {
    const sim = createRace({ track: spawn ? { ...base, spawn: [spawn] } : base, controller: fallback ? createFallbackController() : undefined, config: { mode: 'freeroam', skipCountdown: true } });
    const ev: Record<string, number> = {};
    sim.on((e) => { ev[e.type] = (ev[e.type] ?? 0) + 1; });
    return { sim, ev };
  };
  const count = (ev: Record<string, number>) => Object.entries(ev).map(([k, v]) => `${k}=${v}`).join(' ');

  // Default spawn, holding throttle forward.
  {
    const { sim, ev } = make(), k = sim.karts[0];
    const start = at(k.pos);
    sim.forced.set(0, { throttle: 1 });
    let top = 0;
    for (let i = 0; i < 1200; i++) { sim.step(1); top = Math.max(top, k.speed); }
    console.log(`spawn ${start} -> ${at(k.pos)} mode=${k.mode} surface=${k.surface} top=${r2(top)} ${count(ev)}`);
  }
  if (!roads) { console.log('no road data: run node scripts/sync-assets.mjs'); return; }
  const G = roads.laneGraph;
  const ok = (l: Lane) => l.kind === 'lane' && !l.restricted && RANK[l.roadKind] >= 2 && l.length > 30;

  const follow = (name: string, lanes: number[]) => {
    const p: number[] = [];
    for (const id of lanes) for (let s = 0; s < G.lane(id).length; s += 3) {
      const q = G.sample(id, s);
      if (p.length && Math.hypot(q.x - p[p.length - 3], q.z - p[p.length - 1]) < 1) continue;
      p.push(q.x, q.y, q.z);
    }
    const n = p.length / 3;
    const head = (x: number, z: number) => Math.atan2(-x, -z);
    const { sim, ev } = make({ pos: { x: p[0], y: p[1], z: p[2] }, heading: head(p[3] - p[0], p[5] - p[2]) });
    const k = sim.karts[0];
    const d = (j: number) => Math.hypot(p[j * 3] - k.pos.x, p[j * 3 + 2] - k.pos.z);
    let i = 0, moved = 0, dev = 0, yErr = 0, jump = 0, top = 0, air = 0, py = k.pos.y, why = 'timeout';
    const t0 = performance.now();
    let ticks = 0;
    for (let f = 0; f < (n * 3) / 5 * 60 + 900; f++) {
      const i0 = i;
      for (let j = i0 + 1; j < Math.min(n, i0 + 15); j++) if (d(j) <= d(i) && Math.abs(p[j * 3 + 1] - k.pos.y) < 4) i = j;
      if (i !== i0) moved = f;
      if (d(n - 1) < 6 && i > n - 15) { why = 'ok'; break; }
      dev = Math.max(dev, d(i)); yErr = Math.max(yErr, Math.abs(p[i * 3 + 1] - k.pos.y));
      if (k.mode === 'respawn' || ev.fall) { why = 'recovered'; break; }
      if (yErr > 3) { why = 'left level'; break; }
      if (d(i) > 25) { why = 'off route'; break; }
      if (f - moved > 300) { why = 'stuck'; break; }
      let j = i, far: number;
      const look = 6 + k.speed * 0.6;
      while (j < n - 1 && d(j) < look) j++;
      for (far = j; far < n - 1 && d(far) < look + 20;) far++;
      const err = wrapAngle(head(p[j * 3] - k.pos.x, p[j * 3 + 2] - k.pos.z) - k.heading);
      const bend = Math.abs(wrapAngle(head(p[far * 3] - k.pos.x, p[far * 3 + 2] - k.pos.z) - k.heading));
      const target = Math.max(6, speed * (1 - Math.min(0.75, (Math.abs(err) + bend) * 0.9)));
      sim.forced.set(0, { throttle: k.speed < target ? 1 : 0, brake: k.speed > target + 3 ? 0.6 : 0, steer: Math.max(-1, Math.min(1, err * 3)) });
      sim.step(2); ticks += 2;
      if (k.airborne) air += 1 / 60; else jump = Math.max(jump, Math.abs(k.pos.y - py));
      py = k.pos.y; top = Math.max(top, k.speed);
    }
    const us = ((performance.now() - t0) * 1000) / Math.max(1, ticks);
    console.log(`${why.padEnd(10)} ${name}: ${Math.round((100 * i) / n)}% dev=${r2(dev)} yErr=${r2(yErr)} jump=${r2(jump)} air=${r2(air)}s top=${r2(top)} ${Math.round(us)}us/tick${why === 'ok' ? '' : ` at ${at(k.pos)}`} ${count(ev)}`);
    return why === 'ok';
  };

  const rand = rng(11), pool = G.lanes.filter(ok);
  const pick = (f: (l: Lane) => boolean) => { const c = pool.filter(f); return c[Math.floor(rand() * c.length)]; };
  let done = 0, total = 0, tries = 0;
  while (total < routes && tries++ < routes * 200) {
    const grade = (['ground', 'elevated', 'tunnel', 'ground'] as string[])[total % 4];
    const a = pick((l) => l.grade === 'ground' || (grade === 'ground' && l.grade !== 'tunnel')), m = pick((l) => l.grade === grade);
    if (!a || !m) { total++; continue; }
    const inside = (id: number) => { for (const s of [0, G.lane(id).length]) { const q = G.sample(id, s); if (q.x < A.minX + 50 || q.x > A.maxX - 50 || q.z < A.minZ + 50 || q.z > A.maxZ - 50) return false; } return true; };
    if (!inside(a.id) || !inside(m.id)) continue;
    const r1 = G.route(a.id, m.id);
    if (!r1 || r1.length < 200 || r1.length > 1500 || !r1.lanes.every(inside)) continue;
    // Carry on past the middle lane so the exit of a structure is driven too.
    const lanes = [...r1.lanes];
    let tail = 0;
    for (let l = G.lane(lanes[lanes.length - 1]); tail < 250 && l.next.length;) { l = G.lane(l.next.find((q) => G.lane(q).turn === 'through') ?? l.next[0]); if (!inside(l.id)) break; lanes.push(l.id); tail += l.length; }
    total++;
    if (follow(`${grade} ${roads.edge(m.edge).name ?? roads.edge(m.edge).cls}`, lanes)) done++;
  }
  console.log(`reached ${done}/${total}`);

  // Free driving: full throttle with a slow weave from each district, then a manual respawn.
  const free = (name: string, { sim, ev }: ReturnType<typeof make>) => {
    const k = sim.karts[0];
    const falls: string[] = [];
    let last = at(k.pos), bad = 0, top = 0, dist = 0, floor = 0, px = k.pos.x, pz = k.pos.z;
    for (let f = 0; f < 1200; f++) {
      sim.forced.set(0, { throttle: 1, steer: Math.sin(f / 90) * 0.5, drift: f % 300 > 200 && f % 300 < 260 });
      const n0 = (ev.fall ?? 0) + (ev.stuck ?? 0) + (ev.respawn ?? 0);
      sim.step(2);
      const again = fallback && (ev.fall ?? 0) + (ev.stuck ?? 0) + (ev.respawn ?? 0) > n0;
      if (again || (last && !fallback && k.mode === 'respawn')) { falls.push(`recovered@${last}`); last = ''; }
      if (k.mode !== 'respawn') last = at(k.pos);
      if (![k.pos.x, k.pos.y, k.pos.z, k.speed].every(Number.isFinite)) { bad++; break; }
      const s = Math.hypot(k.pos.x - px, k.pos.z - pz);
      if (s < 3) dist += s;
      px = k.pos.x; pz = k.pos.z; top = Math.max(top, k.speed);
      floor = Math.min(floor, k.pos.y - w.groundHeight(k.pos.x, k.pos.z));
    }
    const seen = count(ev);
    sim.forced.set(0, { respawn: true }); sim.step(2);
    sim.forced.set(0, {}); sim.step(480);
    console.log(`free ${name}: ${Math.round(dist)}m top=${r2(top)} belowTerrain=${r2(-floor)} end=${k.mode}/${k.surface}${bad ? ' NaN' : ''} ${[...falls, seen].join(' ')}`);
  };
  for (const dist of DISTRICTS) {
    const pose = G.nearest(dist.x, dist.z, {});
    if (!pose) continue;
    free(dist.id, make({ pos: { x: pose.x, y: pose.y, z: pose.z }, heading: pose.heading }));
  }
}
