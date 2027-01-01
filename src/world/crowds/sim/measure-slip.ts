// Headless measures of walking inputs, routes around a standing player and kart clearance.
// npm run headless -- src/world/crowds/sim/measure-slip.ts [out.json]
// To measure another build, copy this file into the same folder of that checkout.
import { writeFileSync } from 'node:fs';
import { loadWorld } from '../../../sim/world';
import { sharedGeoData } from '../../../world/data';
import { loadCitySource } from './sources';
import { City } from './city';
import { CrowdSim } from './crowd';
import { CityStream } from './stream';
import { HOTSPOTS } from './hotspots';
import { Edge } from './network';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

async function street(args: string[]) {
  const world: any = await loadWorld(); const geo: any = await sharedGeoData();
  const src = (await loadCitySource(geo, (n) => world.services.get(n)))!;
  const g = (x: number, z: number) => world.groundHeight(x, z);
  const secs = Number(args[1] ?? 20);
  const T: any = { n: 0, crab: 0, push: 0, idleN: 0, drift: 0, yj: 0, ledge: 0, maxDy: 0, steepWalk: 0, steepPause: 0, snap: 0, ov: 0, deep: 0, dist: 0, movers: 0, lag: 0, lagN: 0, samples: 0, ms: 0, starts: 0 };
  for (const id of (args[0] ?? 'merlion,raffles-place,esplanade,helix,artscience').split(',')) {
    const h = HOTSPOTS.find((q) => q.id === id)!;
    const city = new City(src, g); await new CityStream(city, 150).ensure(h.x, h.z);
    const s: any = new CrowdSim({ seed: 5, ground: g, tier: 2 });
    s.setCity(city); s.setEnv(15, 0, 1); s.setFocus(h.x, g(h.x, h.z), h.z); s.update(0);
    const N = s.cap, U = new Uint32Array(N), X = new Float64Array(N), Y = new Float64Array(N), Z = new Float64Array(N), H = new Float64Array(N), C = new Uint8Array(N);
    const dt = 1 / 30;
    for (let f = 0; f < secs * 30; f++) {
      for (let i = 0; i < s.hi; i++) { U[i] = s.mode[i] ? s.uid[i] : 0; X[i] = s.x[i]; Y[i] = s.y[i]; Z[i] = s.z[i]; H[i] = s.h[i]; C[i] = s.clip[i]; }
      const t0 = performance.now(); s.update(dt); T.ms += performance.now() - t0;
      for (let i = 0; i < s.hi; i++) {
        const m = s.mode[i]; if (!m || U[i] !== s.uid[i]) continue;
        const dx = s.x[i] - X[i], dz = s.z[i] - Z[i], d = Math.hypot(dx, dz), v = d / dt, dy = Math.abs(s.y[i] - Y[i]);
        if (d > 1) continue;
        const c = s.clip[i], loco = c >= 1 && c <= 4, sub = s.sub[i];
        if (Math.abs(wrap(s.h[i] - H[i])) / dt > 4) T.snap++;
        if (loco && !(C[i] >= 1 && C[i] <= 4)) T.starts++;
        if ((m === 2 || m === 3 || m === 5) && sub === 0) { T.movers++; T.dist += d; }
        if (m === 5 && f % 10 === 0) { T.lagN++; T.lag += Math.hypot(s.x[i] - s.x[s.lead[i]], s.z[i] - s.z[s.lead[i]]); }
        if (Math.abs(s.slope[i]) > 0.3) { if (c === 1 && s.bl[i] >= 1) T.steepWalk++; if (sub === 1) T.steepPause++; }
        if (loco) {
          T.n++;
          const pushed = Math.hypot(dx / dt - s.vx[i], dz / dt - s.vz[i]) > 0.25; if (pushed) T.push++;
          if (v > 0.3 && Math.abs(wrap(Math.atan2(-dx, -dz) - s.h[i])) > 0.5) { T.crab++; }
          if (dy > 0.04) T.yj++;
          if (dy > 0.15) T.ledge++;
          T.maxDy = Math.max(T.maxDy, dy);
        } else if (!(s.bl[i] < 1 && s.prev[i] !== c) && c !== 5 && c !== 26) {
          T.idleN++; if (v > 0.05) { T.drift++; }
        }
      }
      if (f % 150 === 149) { const c = s.census(); T.ov += c.overlaps; T.deep += c.deepOverlaps; T.samples++; }
    }
    s.clearAmbient();
  }
  const p = (a: number, b: number) => +(100 * a / Math.max(1, b)).toFixed(2);
  return { walkingFrames: T.n, sidewaysPct: p(T.crab, T.n), idleFrames: T.idleN, idleDriftPct: p(T.drift, T.idleN), heightStepOver4cmPct: p(T.yj, T.n), heightStepsOver15cm: T.ledge, maxHeightStepM: +T.maxDy.toFixed(3),
    walkClipOnSteepFrames: T.steepWalk, pausedOnSteepFrames: T.steepPause, avgSpeed: +(T.dist * 30 / T.movers).toFixed(3), avgCompanionGapM: +(T.lag / T.lagN).toFixed(2), avgOverlaps: +(T.ov / T.samples).toFixed(1), avgDeepOverlaps: +(T.deep / T.samples).toFixed(2), startsFromStanding: T.starts, cpuMsPerFrame: +(T.ms / (secs * 150)).toFixed(3) };
};

const rect = (a: number, b: number, c: number, d: number): [number, number][] => [[a, b], [c, b], [c, d], [a, d]];

function around(seeds: number) {
  const R: any = {};
  for (const kind of ['roam', 'roamCo', 'pathCo', 'wide']) {
    const T = { min: 99, close: 0, blocked: 0, frames: 0, near: 0, slow: 0, dodge: 0, rev: 0, gap: 0, gapN: 0, gapMax: 0, split: 0, apart: 0, crab: 0, walk: 0, dist: 0, all: 0, ov: 0, deep: 0, samples: 0 };
    for (let seed = 1; seed <= seeds; seed++) {
      const s: any = new CrowdSim({ seed, tier: 2 }); s.setFocus(0, 0, 0); s.spaces = () => [{ id: 'room', ring: rect(-100, -100, 100, 100), minY: -1, maxY: 5, groundAt: () => ({ y: 0 }), wallAt: () => null }]; s.update(0);
      Object.assign(s.walker, { x: 0, y: 0, z: 0 }); s.hasWalker = true;
      Object.assign(s.berth.cam, { x: 0, y: 2, z: 3 }); s.berth.follow = true;
      const base = { owner: 'capture', indoor: true, style: 'visitor', seed: seed * 7 };
      if (kind === 'roam') {
        s.service.place({ ...base, fixedCount: true, id: 'b', count: 3, spots: [[0.15, 1], [-0.2, 1.9], [1, -5]].map(([x, z]) => ({ pos: { x, y: 0, z }, heading: 1.2, pose: 'stand' })) });
        s.service.place({ ...base, fixedCount: true, id: 'r', count: 8, areas: [{ ring: rect(-2.2, -4, 2.2, 6), y: 0, roam: 1 }] });
      } else if (kind === 'roamCo') s.service.place({ ...base, style: 'tourist', id: 'r', count: 12, areas: [{ ring: rect(-3, -8, 3, 8), y: 0, roam: 1 }] });
      else if (kind === 'wide') s.service.place({ ...base, style: 'tourist', id: 'r', count: 16, areas: [{ ring: rect(-7, -7, 7, 7), y: 0, roam: 1 }] });
      else s.service.place({ ...base, style: 'tourist', id: 'p', count: 14, paths: [{ points: [{ x: 0, y: 0, z: -14 }, { x: 0, y: 0, z: 14 }], width: 4, both: true }] });
      s.update(0);
      const last = new Map<number, number[]>();
      for (let f = 0; f < 20 * 30; f++) {
        const pre: number[][] = [];
        for (let k = 0; k < s.buf.count; k++) { const i = s.out[k]; pre[i] = [s.x[i], s.z[i], s.uid[i]]; }
        s.update(1 / 30); T.frames++;
        if (f > 60 && f % 30 === 0) { const c = s.census(); T.ov += c.overlaps; T.deep += c.deepOverlaps; T.samples++; }
        let hit = false;
        for (let k = 0; k < s.buf.count; k++) {
          const i = s.out[k], x = s.x[i], z = s.z[i], d = Math.hypot(x, z), m = s.mode[i], sub = s.sub[i];
          if (f > 60) { T.min = Math.min(T.min, d); if (d < 0.8) T.close++; if (z > 0 && z < 3.3 && Math.abs(x) < 0.6) hit = true; }
          const p = pre[i]; if (!p || p[2] !== s.uid[i] || m === 1) continue;
          const dx = x - p[0], dz = z - p[1], dd = Math.hypot(dx, dz);
          T.all++; T.dist += dd;
          if (dd * 30 > 0.3) { T.walk++; if (Math.abs(wrap(Math.atan2(-dx, -dz) - s.h[i])) > 0.5) T.crab++; }
          if (d < 4.5) {
            if (sub === 3) T.dodge++;
            if (sub === 0 || sub === 3) {
              T.near++; if (s.spd[i] < 0.4) T.slow++;
              if (f % 15 === 0) {
                const o = last.get(s.uid[i]);
                if (o && f - o[2] === 15) {
                  const ax = x - o[0], az = z - o[1], l = Math.hypot(ax, az);
                  if (l > 0.1) { if (o[3] !== undefined && (ax * o[3] + az * o[4]) / l < -0.3) T.rev++; last.set(s.uid[i], [x, z, f, ax / l, az / l]); }
                  else last.set(s.uid[i], [x, z, f, o[3], o[4]]);
                } else last.set(s.uid[i], [x, z, f]);
              }
            }
            if (m === 5) {
              const L = s.lead[i], gx = s.x[L] - x, gz = s.z[L] - z, g = Math.hypot(gx, gz);
              T.gap += g; T.gapN++; T.gapMax = Math.max(T.gapMax, g); if (g > 2.2) T.apart++;
              const t = Math.max(0, Math.min(1, -(x * gx + z * gz) / (g * g || 1)));
              if (Math.hypot(x + gx * t, z + gz * t) < 0.4) T.split++;
            }
          }
        }
        if (hit) T.blocked++;
      }
    }
    const p = (a: number, b: number) => +(100 * a / Math.max(1, b)).toFixed(1);
    R[kind] = { nearestM: +T.min.toFixed(2), secondsWithin0_8m: +(T.close / 30).toFixed(1), viewBlockedPct: p(T.blocked, T.frames), slowPct: p(T.slow, T.near), dodgePct: p(T.dodge, T.near), reversalsPerMin: +(T.rev / (T.near / 1800)).toFixed(1), avgSpeed: +(T.dist * 30 / T.all).toFixed(2), sidewaysPct: p(T.crab, T.walk), avgOverlaps: +(T.ov / T.samples).toFixed(2), avgDeepOverlaps: +(T.deep / T.samples).toFixed(2),
      ...(T.gapN ? { avgCompanionGapM: +(T.gap / T.gapN).toFixed(2), maxCompanionGapM: +T.gapMax.toFixed(1), apartOver2_2mPct: p(T.apart, T.gapN) } : {}) };
  }
  return R;
}

/** A kart driven through parties on a straight way. */
function karts() {
  let min = Infinity, dodges = 0, nudges = 0;
  for (const sp of [6, 12, 20]) {
    const s: any = new CrowdSim({ seed: 3, tier: 2 }); s.setFocus(0, 0, 0); s.update(0);
    const e = new Edge([0, 0, 60, 0, 0, -60], 3);
    for (let k = 0; k < 12; k++) s.spawnParty(e, true, 1e9, 20 + k * 6, k % 2 ? 1 : -1, 1 + (k % 3), 3);
    for (let z = 70; z > -70; z -= sp / 60) { s.setKart(0, 0.5, 0, z, 0, -sp, 0); s.update(1 / 60); }
    min = Math.min(min, s.minClear); dodges += s.dodges; nudges += s.nudges;
  }
  return { minClearanceM: +min.toFixed(3), dodges, lastResortSteps: nudges };
}

export default async (args: string[] = []) => {
  const R = { street: await street([]), aroundStandingPlayer: around(12), kartPasses: karts() };
  console.log(JSON.stringify(R, null, 1));
  if (args[0]) writeFileSync(args[0], JSON.stringify(R, null, 1));
};
