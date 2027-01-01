// Checks the generated footways, layer colliders and the open-layout free-roam start on the real city.
// npm run headless -- src/world/roads/network/roam-check.ts [metrics.json]
import fs from 'node:fs';
import path from 'node:path';
import { createRace, fallbackRoam, tracks } from '../../../sim/registry';
import type { Pose, TrackDef } from '../../../sim/trackTypes';
import { loadWorld } from '../../../sim/world';
import { City } from '../kit/city';
import { footwayAt } from '../kit/footway';
import { createRoads, type Roads } from '../sim/api';
import { gunzip } from '../sim/codec';
import { FOOT_FILE, FootData } from '../sim/footdata';
import { DISTRICTS } from './districts';

const r = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

export default async function main(args: string[]) {
  const out = args.find((a) => !a.startsWith('--'));
  const now = () => performance.now();
  const ms = (f: () => unknown) => { const t = now(); f(); return r(now() - t, 1); };
  const m: Record<string, any> = {};

  // ---- free-roam start exactly as the app does it
  let w!: Awaited<ReturnType<typeof loadWorld>>;
  let t = now(); w = await loadWorld(); m.loadWorldMs = r(now() - t, 0);
  const R = w.services.get('roads') as Roads | undefined;
  if (!R) throw new Error('no road data: run npm run sync-assets');
  const mine = [...w.colliders].find((c) => c.id === 'roads')!;
  let def!: TrackDef;
  const pick = ms(() => (def = [...tracks.values()].find((q) => q.layout === 'open') ?? fallbackRoam()));
  let sim!: ReturnType<typeof createRace>;
  const create = ms(() => (sim = createRace({ track: def, config: { mode: 'freeroam', skipCountdown: true } })));
  const k = sim.karts[0], p0 = { ...k.pos };
  const near = R.nearestEdge(p0.x, p0.z);
  sim.forced.set(0, { throttle: 0.5 });
  for (let i = 0; i < 240; i++) sim.step(1);
  sim.forced.set(0, { respawn: true }); sim.step(2);
  sim.forced.set(0, {}); sim.step(480);
  m.freeRoam = {
    track: def.id, stub: !!def.stub, colliders: [...w.colliders].length, base: mine.base, spawnPickMs: pick, createRaceMs: create,
    spawn: { x: r(p0.x), y: r(p0.y), z: r(p0.z), road: near?.edge.name ?? null, onRoad: R.isOnRoad(p0.x, p0.z, p0.y) },
    respawnNear: !!sim.track.respawnNear, afterRespawn: { onRoad: R.isOnRoad(k.pos.x, k.pos.z, k.pos.y), moved: r(Math.hypot(k.pos.x - p0.x, k.pos.z - p0.z), 1) },
  };
  // a bare host that spawns at the origin
  const origin: Pose = { pos: { x: 0, y: 0, z: 0 }, heading: 0 };
  const bare = createRace({ track: { ...def, stub: true, spawn: [origin] }, hooks: [], config: { mode: 'freeroam', skipCountdown: true } });
  for (let i = 0; i < 120; i++) bare.step(1);
  const b = bare.karts[0].pos;
  m.originSpawn = { x: r(b.x), y: r(b.y), z: r(b.z), kind: R.surfaceKind(b.x, b.z), respawn: mine.respawnNear!(origin.pos)?.pos };

  // ---- cost on a cold city
  const fb = fs.readFileSync(path.join('public/__cursor/assets/roads', FOOT_FILE));
  const raw = await gunzip(fb.buffer.slice(fb.byteOffset, fb.byteOffset + fb.byteLength) as ArrayBuffer);
  let foot!: FootData;
  const C = new City(R.data);
  const decodeMs = ms(() => (foot = new FootData(raw)));
  const F = createRoads(C, { baked: foot });
  const G = DISTRICTS.map((d) => R.nearestEdge(d.x, d.z) ?? { x: d.x, y: 4, z: d.z });
  const cost: Record<string, unknown> = { footFileKB: Math.round(fb.length / 1024), decodeMs, fieldMs: ms(() => F.field), overlayMs: ms(() => F.footways) };
  const cols = foot.colliders;
  cost.collisionMs = ms(() => F.collision);
  const cold = G.map((g) => ms(() => F.groundHeight(g.x, g.z)));
  cost.firstGroundHeightMs = cold[0];
  cost.coldTileMs = r(cold.slice(1).reduce((a, v) => a + v, 0) / (cold.length - 1), 1);
  let worstCold = 0;
  for (let i = 0; i < R.data.edges.length; i += 20) { const e = R.data.edges[i]; worstCold = Math.max(worstCold, ms(() => F.collision.groundAt({ x: e.pts[0], y: e.pts[1], z: e.pts[2] }, 1))); }
  cost.worstColdGroundAtMs = worstCold;
  // query cost along a street
  const L = R.data.edges.filter((e) => e.grade === 'ground' && e.length > 150);
  let n = 0; t = now();
  for (const e of L.slice(0, 12)) for (let s = 0; s < 150; s += 0.25, n++) F.collision.groundAt(F.pointOnEdge(e.id, s, e.width / 2), 1);
  cost.groundAtAlongKerbUs = r(((now() - t) * 1000) / n, 1);
  let calls = 0; t = now();
  for (let i = 0; i < 5000; i++) { F.collision.groundAt({ x: G[4].x + (i % 50) * 0.05, y: G[4].y, z: G[4].z }, 1); calls++; }
  cost.groundAtHotUs = r(((now() - t) * 1000) / calls, 1);
  const c = R.data.coverage;
  cost.wholeCitySweepMs = ms(() => { for (let x = c.minX; x < c.maxX; x += 64) for (let z = c.minZ; z < c.maxZ; z += 64) F.groundHeight(x + 32, z + 32); });
  m.cost = cost;

  // ---- agreement with the generated layout
  let tried = 0, match = 0, maxDiff = 0, over = 0;
  const kinds: Record<string, number> = {};
  for (const g of G) for (let i = -40; i < 40; i += 1.3) for (let j = -40; j < 40; j += 1.3) {
    const x = g.x + i, z = g.z + j, h = footwayAt(R.city, x, z);
    if (!h) continue;
    tried++; kinds[h.kind] = (kinds[h.kind] ?? 0) + 1;
    const d = Math.abs(R.groundHeight(x, z) - h.y);
    if (d < 0.06) match++;
    maxDiff = Math.max(maxDiff, d);
    const q = R.collision.groundAt({ x, y: h.y - 0.05, z }, 0.02);
    if (q && q.y > h.y - 0.03) over++;
  }
  let profiles = 0, smooth = 0, worst = 0;
  for (const e of L.filter((_, i) => i % 4 === 0)) {
    if (!e.walkL) continue;
    let prev = NaN, mx = 0;
    for (let l = e.width / 2 - 1; l < e.width / 2 + e.walkL + 4; l += 0.1) {
      const q = R.pointOnEdge(e.id, e.length / 2, l), hit = R.collision.groundAt(q, 1.2);
      if (!hit) break;
      if (!Number.isNaN(prev)) mx = Math.max(mx, Math.abs(hit.y - prev));
      prev = hit.y;
    }
    profiles++; if (mx < 0.1) smooth++; worst = Math.max(worst, mx);
  }
  m.footways = { samples: tried, matchShare: r(match / tried, 3), maxStepViolations: over, kinds, kerbProfiles: profiles, kerbSmooth: smooth, kerbMaxStepPer10cm: r(worst, 3) };

  const strips: Record<string, number> = {};
  const stripMs = ms(() => { for (const g of G) for (const s of R.strips({ minX: g.x - 128, minZ: g.z - 128, maxX: g.x + 128, maxZ: g.z + 128 })) { let len = 0; for (let i = 3; i < s.pts.length; i += 3) len += Math.hypot(s.pts[i] - s.pts[i - 3], s.pts[i + 2] - s.pts[i - 1]); strips[s.kind] = Math.round((strips[s.kind] ?? 0) + len); } });
  m.strips = { metresInTenSites: strips, ms: stripMs };

  const per: Record<string, number> = {};
  for (const c of cols) per[c.layer!] = (per[c.layer!] ?? 0) + 1;
  const blocked: Record<string, number> = {};
  for (const l of R.laneGraph.lanes) {
    if (l.roadKind === 'service') continue;
    for (let s = 1; s < l.length; s += 4) {
      const h = R.collision.wallAt(R.laneGraph.sample(l.id, s), 0.5);
      if (h && h.kind !== 'boundary') { blocked[h.kind!] = (blocked[h.kind!] ?? 0) + 1; break; }
    }
  }
  m.layerColliders = { shapes: per, walls: R.collision.extraWalls, lanesTouchingAWall: blocked };
  const text = JSON.stringify(m, null, 1);
  if (out) fs.writeFileSync(out, text);
  console.log(text);
}
