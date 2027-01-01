/**
 * Synthetic race with shortcuts, items, falls, stalls and wall hits. It runs through the real RaceSim
 * but uses none of the game's content, so tests and demos stay stable. Select with `--track @fixture`.
 *
 * config.options.fixture tunes it: scale, take, fall, stuck, mud, retire, overtakeEvents, stuckEvents, eventLaps, sideItems,
 * and the failure injections crash, exit, hang, nan.
 */
import { headingFrom, type Vec3 } from '../../../src/core/math';
import { RaceSim, type KartController, type RaceConfig, type SimApi, type StepHooks } from '../../../src/sim/sim';
import type { RoutePoint, RouteSample, ShortcutDef, TrackDef, TrackRuntime } from '../../../src/sim/trackTypes';
import type { KartState } from '../../../src/sim/types';

export const FIXTURE_ID = '@fixture';

// Vertices of a loop that folds inward, leaving a neck that a shortcut crosses.
const SHAPE = [[0, 0], [0, -160], [40, -210], [120, -200], [150, -110], [200, -90], [250, -120], [270, -220], [340, -250], [420, -200], [430, -60], [360, 30], [220, 20], [120, 70], [30, 60]];

interface Path { id: string; pts: RoutePoint[]; cum: number[]; len: number; s0: number; span: number; closed: boolean; last?: number }

function makePath(id: string, pts: RoutePoint[], closed: boolean, s0 = 0, span = 0): Path {
  const p = closed ? [...pts, pts[0]] : pts, cum = [0];
  for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
  const len = cum[cum.length - 1];
  return { id, pts: p, cum, len, s0, span: span || len, closed };
}

function at(p: Path, rs: number) {
  rs = p.closed ? ((rs % p.len) + p.len) % p.len : Math.max(0, Math.min(p.len, rs));
  let i = p.last ?? 0;
  if (p.cum[i] > rs) i = 0;
  while (i < p.cum.length - 2 && p.cum[i + 1] < rs) i++;
  p.last = i;
  const a = p.pts[i], b = p.pts[i + 1], l = p.cum[i + 1] - p.cum[i], f = (rs - p.cum[i]) / l;
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, half: a.width / 2, seg: i };
}

function build(scale: number) {
  // Chaikin smoothing keeps corners drivable-looking.
  let v = SHAPE.map(([x, z]) => [x * scale, z * scale]);
  for (let it = 0; it < 2; it++) v = v.flatMap((a, i) => { const b = v[(i + 1) % v.length]; return [0.2, 0.8].map((f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); });
  const main = makePath('main', v.map(([x, z]) => ({ x, y: 0, z, width: 20 })), true);
  const near = (x: number, z: number) => {
    let best = 0, bd = Infinity;
    main.pts.forEach((p, i) => { const d = Math.hypot(p.x - x * scale, p.z - z * scale); if (d < bd) { bd = d; best = i; } });
    return main.cum[best];
  };
  const cut = (id: string, ax: number, az: number, bx: number, bz: number, extra: Partial<ShortcutDef>) => {
    const s0 = near(ax, az), s1 = near(bx, bz), a = at(main, s0), b = at(main, s1);
    return { id, sStart: s0, sEnd: s1, points: [{ x: a.x, y: 0, z: a.z, width: 10 }, { x: b.x, y: 0, z: b.z, width: 10 }], ...extra } as ShortcutDef;
  };
  const cuts = [
    cut('neck-jump', 135, -165, 265, -180, { requires: 'skill', gain: 4, kind: 'jump' }),
    cut('mud-cut', 429, -100, 290, 24, { requires: 'boost', gain: 0.5 }),
  ];
  const paths = [main, ...cuts.map((c) => makePath(c.id, c.points, false, c.sStart, c.sEnd - c.sStart))];
  return { main, paths, cuts, near };
}

const geometry = new Map<number, ReturnType<typeof build>>();

interface Kit { g: number; lat: number; lane: number; vmax: number; path: number; tried: number; hold: number; holdKind: string; zone: number; inv: number; dead: boolean }

function runtime(scale: number): { rt: TrackRuntime; geo: ReturnType<typeof build> } {
  let geo = geometry.get(scale);
  if (!geo) geometry.set(scale, (geo = build(scale)));
  const { main, paths, cuts } = geo, L = main.len;
  const wrap = (s: number) => ((s % L) + L) % L;
  const path = (id?: string) => paths.find((p) => p.id === id) ?? main;
  const smp = (p: Path, s: number): RouteSample => {
    const rs = p === main ? wrap(s) : ((s - p.s0) / p.span) * p.len, a = at(p, rs);
    return { route: p.id, s: wrap(p === main ? rs : s), routeS: rs, lateral: 0, center: { x: a.x, y: 0, z: a.z }, tangent: { x: a.dx, y: 0, z: a.dz }, up: { x: 0, y: 1, z: 0 }, heading: headingFrom(a.dx, a.dz), halfWidth: a.half, surface: 'asphalt', curvature: 0 };
  };
  const def: TrackDef = {
    id: 'fixture', name: 'Synthetic Fixture', layout: 'circuit', laps: 3, stub: true, main: { id: 'main', points: main.pts.slice(0, -1) }, shortcuts: cuts,
    hazards: [{ id: 'pillar', kind: 'pillar', shape: {}, effect: 'spinout' }],
  };
  const byPos = new Map<Vec3, RouteSample>();
  const rt: TrackRuntime & { bind: Map<Vec3, RouteSample>; geoSmp: typeof smp } = {
    def, length: L, loop: true, checkpoints: [], racingLines: [], bind: byPos, geoSmp: smp,
    groundAt: (pos) => ({ y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'asphalt', offroad: 0, route: byPos.get(pos)?.route ?? 'main' }),
    wallAt: () => null,
    project: (pos) => byPos.get(pos) ?? smp(main, 0),
    sampleAt: (s, r) => smp(path(r), s),
    pointAt: (s, lat = 0, r) => { const m = smp(path(r), s); return { x: m.center.x + m.tangent.z * lat, y: 0, z: m.center.z - m.tangent.x * lat }; },
    deltaS: (a, b) => { let d = wrap(b - a); if (d > L / 2) d -= L; return d; },
    spawnPose: (i) => { const s = -4 - i * 3; return { pos: { ...smp(main, s).center }, heading: smp(main, s).heading }; },
    respawnPose: (s) => ({ pos: smp(main, s).center, heading: smp(main, s).heading }),
  };
  return { rt, geo };
}

const ZONES = 24;

export function createFixtureRace(config: RaceConfig = {}): RaceSim {
  const f = config.options?.fixture ?? {};
  const scale: number = f.scale ?? 1;
  const { rt, geo } = runtime(scale);
  const { main, paths } = geo, L = main.len;
  const bind = (rt as any).bind as Map<Vec3, RouteSample>;
  const slowAt = geo.near(110, 70), fallAt = geo.near(340, -250), wallAt = geo.near(120, -200), stuckAt = geo.near(250, -120);
  const boxAt = [geo.near(0, -80), geo.near(428, -170), geo.near(200, 30)];
  const kits: Kit[] = [];
  let pending: { at: number; victim: number; by: number; item: string }[] = [];
  const emit = (sim: SimApi, type: string, e: any) => sim.emit(type as any, e);
  const backAt = geo.near(400, -220);
  const side = { events: [] as any[], racers: [] as any[] };
  const itemEmit = (sim: SimApi, kind: 'get' | 'use', kart: number, item: string, backwards = false) => {
    if (f.sideItems) side.events.push({ type: kind === 'get' ? 'granted' : 'used', racer: kart, target: -1, item, value: kind === 'use' ? (backwards ? -1 : 1) : 0, pos: { ...sim.karts[kart].pos } });
    else emit(sim, kind === 'get' ? 'itemGet' : 'itemUse', { kart, item, slot: 0, backward: backwards });
  };

  const place = (k: KartState) => {
    const q = kits[k.id], p = paths[q.path], s = ((q.g % L) + L) % L;
    const m = (rt as any).geoSmp(p, s) as RouteSample;
    const lat = q.path ? q.lat * 0.4 : q.lat;
    k.pos.x = m.center.x + m.tangent.z * lat; k.pos.z = m.center.z - m.tangent.x * lat;
    k.heading = m.heading; m.lateral = lat;
    bind.set(k.pos, m);
    k.vel.x = k.speed * m.tangent.x; k.vel.z = k.speed * m.tangent.z;
  };
  const crossed = (g0: number, g1: number, s: number) => g1 > g0 && Math.floor((g0 - s) / L) < Math.floor((g1 - s) / L);

  const ctl: KartController = {
    init(k, sim) {
      const r = sim.rngFor('fx');
      const lane = r.range(-5, 5);
      kits[k.id] = { g: -4 - k.id * 3, lat: ((k.id % 2) * 2 - 1) * 4, lane, vmax: 30 * r.range(0.97, 1.03), path: 0, tried: -1, hold: 0, holdKind: '', zone: -1, inv: 1.5, dead: false };
      place(k);
    },
    topSpeed: (k) => kits[k.id].vmax,
    teleport() {},
    applyBoost(k, o, sim) { k.boost = { time: o.duration, duration: o.duration, power: 1, source: o.source }; emit(sim, 'boost', { kart: k.id, source: o.source, duration: o.duration, power: 1 }); },
    applyHit(k, o, sim) {
      const q = kits[k.id], blocked = q.hold > 0;
      if (f.sideItems && o.by !== undefined) side.events.push({ type: blocked ? 'blocked' : 'hit', racer: k.id, target: o.by, item: o.source, value: 2 });
      else emit(sim, 'hit', { kart: k.id, kind: o.kind, source: o.source, by: o.by, blocked });
      if (!blocked) { q.hold = 1.2; q.holdKind = 'spin'; k.boost.time = 0; }
      return !blocked;
    },
    respawn(k, sim) {
      const q = kits[k.id];
      q.path = 0; q.hold = 0; q.lat = 0; k.speed = 5; k.pos.y = 0; k.airborne = false; k.mode = 'ground';
      place(k);
      emit(sim, 'respawn', { kart: k.id, pos: { ...k.pos } });
    },
    step(k, _i, dt, sim) {
      const q = kits[k.id], r = sim.rngFor('fx');
      if (!k.mods.canDrive || q.dead) return;
      if (q.hold > 0) {
        q.hold -= dt;
        if (q.holdKind === 'fall') { k.pos.y -= 10 * dt; if (q.hold <= 0) { emit(sim, 'fall', { kart: k.id }); ctl.respawn(k, sim); } else place(k); return; }
        if (q.holdKind === 'stuck') { if (q.hold <= 0) ctl.respawn(k, sim); return; }
        if (k.speed > 0) k.speed *= Math.exp(-3 * dt);
      } else {
        const s = ((q.g % L) + L) % L;
        let v = q.vmax * k.mods.topSpeed * (1 + 0.015 * Math.sin(sim.time * 0.25 + k.id * 2));
        if (Math.abs(s - slowAt) < 35 * scale) v *= 0.45;
        if (q.path === 2 && k.boost.time <= 0) v *= f.mud ?? 0.55;
        if (k.boost.time > 0) { v *= 1.35; k.boost.time = Math.max(0, k.boost.time - dt); }
        k.speed += Math.max(-25 * dt, Math.min(14 * dt, v - k.speed));
      }
      const p = paths[q.path], g0 = q.g;
      q.g += k.speed * dt * (p.span / p.len);
      const s = ((q.g % L) + L) % L;
      const zone = Math.floor((s / L) * ZONES);
      if (zone !== q.zone) { q.zone = zone; q.lane = r.range(-6, 6); }
      q.lat += (q.lane + 3 * Math.sin(s / 60) - q.lat) * Math.min(1, dt * 1.2);
      if (q.path && (s >= paths[q.path].s0 + paths[q.path].span || s < paths[q.path].s0 - 1)) q.path = 0;
      else if (!q.path && q.hold <= 0) {
        for (let i = 1; i < paths.length; i++) {
          const c = paths[i];
          if (crossed(g0, q.g, c.s0 + 2) && r.chance(f.take ?? (i === 1 ? 0.4 : 0.3))) q.path = i;
        }
      }
      if (q.hold <= 0 && !k.progress.finished) {
        const fallP = q.path === 1 ? (crossed(g0, q.g, paths[1].s0 + paths[1].span / 2) ? f.fall ?? 0.12 : 0) : crossed(g0, q.g, fallAt) ? f.fall ?? 0.04 : 0;
        if (fallP && r.chance(fallP)) { q.hold = 1; q.holdKind = 'fall'; k.airborne = true; k.mode = 'air'; }
        else if (!q.path && crossed(g0, q.g, stuckAt + (k.id % 4) * 2 - 3) && r.chance(f.stuck ?? 0.05)) {
          q.hold = 4.5; q.holdKind = 'stuck'; k.speed = 0;
          if (f.stuckEvents !== false) emit(sim, 'stuck', { kart: k.id, pos: { ...k.pos } });
        } else if (!q.path && crossed(g0, q.g, wallAt) && r.chance(0.2)) {
          k.speed *= 0.5; emit(sim, 'wallHit', { kart: k.id, impact: 10, normal: { x: 1, y: 0, z: 0 } });
        } else if (crossed(g0, q.g, backAt + (k.id % 3)) && r.chance(0.06)) {
          q.hold = 2.2; q.holdKind = 'spin'; k.speed = -8;
        }
        if (f.retire && k.id === sim.karts.length - 1 && sim.time > 8) { q.dead = true; k.speed = 0; }
      }
      place(k);
    },
  };

  const race: StepHooks = {
    id: 'fixture-race', slot: 'race', order: 0,
    init(sim) {
      sim.status.phase = sim.config.skipCountdown ? 'racing' : 'countdown';
      sim.status.countdown = sim.config.skipCountdown ? 0 : 1;
      sim.data.lap = sim.karts.map(() => 0);
      for (const k of sim.karts) k.progress.distance = kits[k.id].g;
    },
    preStep(sim, dt) {
      side.events.length = 0;
      if (sim.status.phase === 'countdown') {
        for (const k of sim.karts) k.mods.canDrive = false;
        if ((sim.status.countdown -= dt) <= 0) { sim.status.phase = 'racing'; sim.emit('raceStart', {}); }
      }
      if (sim.tick === 30) {
        if (f.crash) throw new Error('fixture crash');
        if (f.exit) process.exit(7);
        if (f.hang) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
        if (f.nan) kits[0].g = NaN;
      }
    },
    postStep(sim) {
      for (const k of sim.karts) {
        const p = k.progress;
        p.distance = kits[k.id].g;
        if (!p.finished && p.distance >= (p.lap + 1) * L) {
          const lt = sim.status.clock - sim.data.lap[k.id];
          sim.data.lap[k.id] = sim.status.clock; p.lap++;
          if (!f.eventLaps) p.lapTimes.push(lt);
          sim.emit('lap', { kart: k.id, lap: p.lap, time: lt, final: p.lap === sim.status.laps - 1 });
          if (p.lap >= sim.status.laps) { p.finished = true; p.finishTime = sim.status.clock; sim.emit('finish', { kart: k.id, place: p.place, time: p.finishTime }); }
        }
      }
      const ord = [...sim.karts].sort((a, b) => (a.progress.finishTime ?? 1e9) - (b.progress.finishTime ?? 1e9) || b.progress.distance - a.progress.distance);
      ord.forEach((k, i) => {
        if (f.overtakeEvents && i + 1 < k.progress.place && sim.time > 2) sim.emit('overtake', { kart: k.id, place: i + 1 });
        k.progress.place = i + 1; sim.status.order[i] = k.id;
      });
      if (sim.karts.every((k) => k.progress.finished) && sim.status.phase === 'racing') { sim.status.phase = 'finished'; sim.emit('raceEnd', { order: [...sim.status.order] }); }
    },
  };

  const TABLE = [['trap', 'shot', 'trap'], ['shot', 'boost', 'seeker'], ['boost', 'boost_x3', 'seeker']];
  const items: StepHooks = {
    id: 'fixture-items', slot: 'items', order: 20,
    enabled: (c) => c.items,
    init(sim) { pending = []; if (f.sideItems) sim.services.items = side; },
    postStep(sim, dt) {
      const r = sim.rngFor('fx-items');
      for (const k of sim.karts) {
        if (k.progress.finished) continue;
        const q = kits[k.id], s = ((q.g % L) + L) % L;
        const box = boxAt.findIndex((b) => s >= b && s < b + 5 * Math.max(scale, 0.5));
        if (box >= 0 && box !== q.tried && !k.items[0]) {
          q.tried = box;
          const tier = k.progress.place === 1 ? 0 : k.progress.place <= sim.karts.length / 2 ? 1 : 2;
          const id = r.pick(TABLE[tier]);
          k.items[0] = { id, count: id.endsWith('x3') ? 3 : 1, rolling: 0 };
          q.inv = r.range(0.5, 3);
          itemEmit(sim, 'get', k.id, id);
        }
        if (!k.items[0] || q.hold > 0 || (q.inv -= dt) > 0) continue;
        const slot = k.items[0], ord = sim.status.order, i = k.progress.place - 1;
        itemEmit(sim, 'use', k.id, slot.id, slot.id === 'trap');
        if (slot.id.startsWith('boost')) ctl.applyBoost(k, { duration: 1.5, source: 'item' }, sim);
        else {
          const victim = slot.id === 'trap' ? ord[i + 1] : ord[i - 1];
          const odds = slot.id === 'seeker' ? 0.85 : slot.id === 'shot' ? 0.5 : 0.35;
          if (victim !== undefined && r.chance(odds)) pending.push({ at: sim.time + 1, victim, by: k.id, item: slot.id });
        }
        q.inv = 1.8;
        if (--slot.count <= 0) k.items[0] = null;
      }
      if (pending.length && pending[0].at <= sim.time) {
        const h = pending.shift()!, v = sim.karts[h.victim];
        if (!v.progress.finished) ctl.applyHit(v, { kind: 'spinout', source: h.item, by: h.by }, sim);
      }
    },
  };
  return new RaceSim(rt, ctl, [race, items], config);
}
