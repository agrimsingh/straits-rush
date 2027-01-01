import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../../core/math';
import type { Destination, ExploreMode, ExploreService, Interaction, WalkOptions, WalkPose, WalkSpace } from '../../../../explore/api';
import { Interactions } from '../../../../explore/interactions';
import { Walker } from '../../../../explore/walker';
import { WalkWorld } from '../../../../explore/walkWorld';
import { loadDef } from '../../../landmarks/_kit/register';
import { LandmarkInstance, moverWorld } from '../../../landmarks/_kit/runtime';
import meta from '../../../landmarks/singapore-flyer/meta';
import { CAPSULE_COUNT, capsuleTransform, wheelAngle } from '../../../landmarks/singapore-flyer/wheel';
import { CABIN_ID, Cabin, contact } from './cabin';
import { WheelDrive } from './drive';
import { defaultLanding, entrance, findLanding, type GroundProbe } from './ground';
import { AXIS, BAG, BENCH, END, GROUPS, R, WALK_X } from './layout';
import { buildModel } from './model';
import { COOLDOWN_S, FlyerRide, passengersFor, type RideHost } from './ride';
import { ahead, capsuleAt, DECK, DWELL_S, heightOf, nextStop, prevStop, progressOf, RideClock, STOPS } from './route';

const wall = () => ({ nx: 0, nz: 0, depth: 0 });
const col = meta.collisions[0];

/** Just enough of the explore service, on the real walker. */
function rig(o: { mover?: RideHost['mover']; people?: boolean; drive?: boolean } = {}) {
  const world = new WalkWorld(), walker = new Walker(world), inter = new Interactions();
  world.city = { groundAt: (p, s) => (p.y + s >= 4 ? { y: 4 } : null), wallAt: (p, r) => { const h = col.wallAt!(p, r); return h ? { nx: h.normal.x, nz: h.normal.z, depth: h.depth } : null; } };
  const dests = new Map<string, Destination>(), loaders: ((p: Vec3, m: ExploreMode) => unknown)[] = [];
  const st = { t: 100, mode: 'kart' as ExploreMode, heading: 0, kart: { x: 1070, y: 4, z: -700 }, shown: false, fades: 0, hidden: new Set<number>(), during: 0, released: 0, aboard: [] as unknown[] };
  const mock: Partial<Record<keyof ExploreService, unknown>> = {
    get mode() { return st.mode; }, active: true,
    player: () => ({ pos: { ...(st.mode === 'foot' ? walker.pos : st.kart) }, heading: st.heading, carrier: st.mode === 'foot' ? walker.frameId : null }),
    async walk(at: WalkPose, opts: WalkOptions = {}) {
      if (opts.fade) st.fades++;
      await opts.before?.();
      for (const l of loaders) await l({ ...at.pos }, 'foot');
      st.t += st.during; ride.update();
      st.mode = 'foot'; walker.place(at.pos); st.heading = at.heading ?? 0;
    },
    async fade(mid: () => void) { st.fades++; mid(); walker.update(0.016, { x: 0, z: 0, run: false, jump: false }); },
    addSpace: (s: WalkSpace) => world.add(s), addInteraction: (i: Interaction) => inter.add(i),
    addLoader: (f: (typeof loaders)[0]) => { loaders.push(f); return () => void loaders.splice(loaders.indexOf(f), 1); },
    addDestination: (d: Destination) => { dests.set(d.id, d); return () => void dests.delete(d.id); },
    floorAt: (p: Vec3, s = 0.45) => { const g = world.groundAt(p, s, null, { y: 0, carrier: null, flowX: 0, flowZ: 0, surface: '', space: null }); return g && { y: g.y, carrier: g.carrier ?? undefined }; },
    notify() {},
  };
  const ex = mock as unknown as ExploreService;
  const probe: GroundProbe = { ground: () => 4, floorAt: (p, s) => ex.floorAt(p, s), blocked: (p, r) => !!world.wallAt(p, r, 1.7, null, wall()) };
  const ride = new FlyerRide(ex, {
    clock: () => st.t, mover: o.mover ?? (() => null), probe,
    hide: (i, on) => { if (on) st.hidden.add(i); else st.hidden.delete(i); },
    load: async () => {}, show: (on) => { st.shown = on; }, place() {}, people: (l) => { st.aboard = l ?? []; return !!l && !!o.people; },
    canDrive: () => !!o.drive, release: () => { st.released++; },
  });
  const prompt = () => inter.pick(ex.player().pos, st.heading, st.mode)?.id;
  const step = (s: number, x = 0, z = 0) => { for (let i = 0; i < s * 30; i++) { st.t += 1 / 30; ride.update(); walker.update(1 / 30, { x, z, run: false, jump: false }); } };
  const local = () => ride.cabin.frame.toLocal(walker.pos, { x: 0, y: 0, z: 0 });
  return { st, ex, ride, world, walker, inter, dests, prompt, step, local, probe };
}

describe('flyer route', () => {
  it('agrees with the landmark kinematics', () => {
    for (const t of [0, 333, 5000]) for (let i = 0; i < CAPSULE_COUNT; i += 5) expect(progressOf(i, t)).toBeCloseTo(capsuleTransform(i, t).progress, 9);
    expect(heightOf(0.5)).toBeCloseTo(165);
  });
  it('picks the nearest capsule and chains stops', () => {
    for (let t = 0; t < 1800; t += 137) for (const s of STOPS) {
      const i = capsuleAt(s.at, t);
      expect(Math.abs(ahead(s.at, progressOf(i, t)))).toBeLessThanOrEqual(0.5 / CAPSULE_COUNT + 1e-9);
      expect(capsuleAt(s.at, t, i)).not.toBe(i);
      expect(nextStop(progressOf(i, t)).id).not.toBe(s.id);
      expect(prevStop(progressOf(i, t) + 0.03).id).not.toBe(s.id);
    }
    expect(nextStop(0).id).toBe('liftoff');
    expect(nextStop(0.4).id).toBe('top');
    expect(nextStop(0.9).id).toBe('liftoff');
  });
  it('runs a full turn in about three minutes and waits at the deck', () => {
    const c = new RideClock();
    let now = 500;
    c.align(5, 0, now); c.begin(0);
    let t = 0, done = false, top = 0;
    while (!done && t < 400) { now += 0.05; t += 0.05; done = c.step(0.05, progressOf(5, c.time(now - 0.05))); top = Math.max(top, heightOf(progressOf(5, c.time(now)))); }
    expect(done).toBe(true);
    expect(t).toBeGreaterThan(170); expect(t).toBeLessThan(215);
    expect(top).toBeCloseTo(165, 0);
    expect(Math.abs(ahead(0, progressOf(5, c.time(now))))).toBeLessThan(1e-6);
    for (let i = 0; i < (DWELL_S + 5) * 20; i++) { now += 0.05; expect(c.step(0.05, progressOf(5, c.time(now - 0.05)))).toBe(false); }
    expect(progressOf(5, c.time(now))).toBeGreaterThan(0.001);
    c.fast = false;
    const o = c.offset; c.step(1, 0.3);
    expect(c.offset).toBe(o); expect(c.rate).toBe(1);
  });
});

describe('flyer cabin', () => {
  it('follows the landmark mover exactly', async () => {
    const inst = new LandmarkInstance(await loadDef(meta));
    const c = new Cabin(() => defaultLanding(() => 4));
    for (const [i, t] of [[0, 0], [9, 412.5], [27, 1700]]) {
      const m = moverWorld(inst, 'capsule', t, i)!;
      c.frame.set(m.elements);
      const want = new THREE.Vector3(1.2, 0.7, -0.8).applyMatrix4(m);
      const got = c.frame.at(1.2, 0.7, -0.8);
      expect(Math.hypot(got.x - want.x, got.y - want.y, got.z - want.z)).toBeLessThan(1e-6);
      const back = c.frame.toLocal(got, got);
      expect(back.x).toBeCloseTo(1.2, 6); expect(back.z).toBeCloseTo(-0.8, 6);
    }
  });
  it('turns the visible wheel to the ride clock and hands it back', async () => {
    const inst = new LandmarkInstance(await loadDef(meta));
    await inst.ensure(1); inst.show(1);
    const rim = inst.levels[1]!.root.getObjectByName('rim')!;
    const d = new WheelDrive(() => inst);
    expect(d.available(10)).toBe(true);
    expect(rim.rotation.z).toBeCloseTo(wheelAngle(10), 9);
    d.drive(700, 0, 0);
    expect(rim.rotation.z).toBeCloseTo(wheelAngle(700), 9);
    d.release(20);
    expect(rim.rotation.z).toBeCloseTo(wheelAngle(20), 9);
    expect(new WheelDrive(() => ({ ...inst, current: 0, levels: [{ root: new THREE.Group() }], hidden: new Set(), def: { update() {} } })).available(0)).toBe(false);
    expect(new WheelDrive(() => null).available(0)).toBe(true);
  });
  it('keeps passengers clear of the rider', () => {
    for (const g of GROUPS) for (const p of g) if (p.seat) expect(Math.hypot(p.x - BAG.x, p.z - BAG.z)).toBeGreaterThan(0.6);
    for (const g of GROUPS) for (const p of g) for (let i = 0; i < 4; i++) {
      for (const q of passengersFor(i, p.x, p.z)) if (!q.seat) expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeGreaterThan(0.8);
    }
  });
  it('keeps walkers inside and off the benches', () => {
    expect(contact(0, 0, 0.28, [], wall())).toBeNull();
    expect(contact(2.4, 0.9, 0.28, [], wall())).toBeNull();
    expect(contact(0.8, 0.5, 0.28, [], wall())!.nz).toBe(-1);
    expect(contact(-0.8, -0.5, 0.28, [], wall())!.nz).toBe(1);
    expect(contact(BENCH.x1 + 0.1, 0.8, 0.28, [], wall())!.nx).toBe(1);
    expect(contact(WALK_X, 0, 0.28, [], wall())!.nx).toBe(-1);
    expect(contact(2.4, -1.4, 0.28, [], wall())!.nz).toBeCloseTo(1);
    for (const s of [DECK, ...STOPS]) expect(contact(s.stand[0], s.stand[1], 0.28, [], wall()), s.id).toBeNull();
  });
  it('leaves the centre aisle open past every group', () => {
    for (const g of GROUPS) {
      for (const p of g) if (p.seat) { expect(Math.abs(p.x)).toBeLessThan(BENCH.x1); expect(Math.abs(p.z)).toBeGreaterThan(BENCH.z0); }
      const b = g.filter((p) => !p.seat).map((p) => ({ x: p.x, z: p.z, r: 0.22 }));
      for (let x = -2.8; x <= 2.8; x += 0.1) expect(contact(x, 0, 0.28, b, wall()), `x=${x}`).toBeNull();
      for (const s of [DECK, ...STOPS]) expect(contact(s.stand[0], s.stand[1], 0.28, b, wall())).toBeNull();
    }
  });
  it('fits the budget and the landmark envelope', () => {
    const g = buildModel(1); let r = g.next(); while (!r.done) r = g.next();
    const m = r.value, tris = (m.solid.ni + m.glass.ni) / 3;
    expect(tris).toBeGreaterThan(15000); expect(tris).toBeLessThan(60000);
    const P = m.solid.pos.a;
    for (let i = 0; i < m.solid.count; i++) {
      const x = P[i * 3], rad = Math.hypot(P[i * 3 + 1] - AXIS, P[i * 3 + 2]);
      if (!(Math.abs(x) < END + 0.2 && rad < R + 0.2)) throw new Error(`vertex outside at ${x}, ${rad}`);
    }
    for (let i = 0; i < m.solid.nor.n; i++) if (!Number.isFinite(m.solid.nor.a[i])) throw new Error('bad normal');
  });
});

describe('flyer landing', () => {
  it('finds clear ground outside the terminal', () => {
    const { probe } = rig();
    const l = findLanding(probe)!;
    const e = entrance(() => 4);
    expect(Math.hypot(l.pos.x - e.x, l.pos.z - e.z)).toBeLessThan(25);
    expect(col.wallAt!(l.pos, 1)).toBeNull();
  });
  it('moves elsewhere when the forecourt is unusable', () => {
    const { probe } = rig(), d = defaultLanding(() => 4).pos;
    const l = findLanding({ ...probe, floorAt: (p, s) => (Math.hypot(p.x - d.x, p.z - d.z) < 40 ? null : probe.floorAt(p, s)) })!;
    expect(Math.hypot(l.pos.x - d.x, l.pos.z - d.z)).toBeGreaterThan(40);
    expect(findLanding({ ...probe, floorAt: () => null })).toBeNull();
  });
});

describe('flyer ride', () => {
  it('boards from the kart, walks, skips and leaves', async () => {
    const r = rig({ people: true });
    expect(r.prompt()).toBe('flyer-ride:board-kart');
    r.st.during = 20;
    await r.ride.board();
    expect(r.walker.frameId).toBe(CABIN_ID);
    const first = r.ride.index;
    expect([...r.st.hidden]).toEqual([first]);
    const a = r.local();
    r.step(5);
    expect(r.local().x).toBeCloseTo(a.x, 4); expect(r.local().y).toBeCloseTo(0, 4);
    const f = r.ride.cabin.frame, to = f.at(-1, 0, 0);
    r.step(1, to.x - f.x, to.z - f.z);
    r.step(1);
    expect(r.local().x).toBeLessThan(a.x - 0.5);
    expect(r.prompt()).toBeUndefined();
    const b = r.local();
    await r.ride.skip(STOPS.find((s) => s.id === 'top'));
    expect(r.ride.index).not.toBe(first);
    expect([...r.st.hidden]).toEqual([r.ride.index]);
    expect(Math.abs(ahead(0.5, r.ride.progress))).toBeLessThan(0.03);
    expect(r.walker.frameId).toBe(CABIN_ID);
    expect(r.local().x).toBeCloseTo(b.x, 4);
    await r.ride.leave();
    expect(r.ride.riding).toBe(false); expect(r.st.shown).toBe(false); expect(r.st.hidden.size).toBe(0);
    expect(r.walker.frameId).toBeNull(); expect(r.walker.pos.y).toBe(4);
    expect(r.world.ids()).toEqual([]);
    expect(r.prompt()).toBeUndefined();
    for (let i = 0; i < COOLDOWN_S * 10 + 5; i++) { r.st.t += 0.1; r.ride.update(); }
    expect(r.prompt()).toBe('flyer-ride:board');
  });
  it('rides from the deck and back at the faster pace', async () => {
    const r = rig({ drive: true });
    await r.ride.board();
    expect(r.ride.pace.fast).toBe(true);
    expect(Math.abs(ahead(0, r.ride.progress))).toBeLessThan(1e-6);
    const a = r.local();
    r.step(20);
    expect(r.ride.progress).toBeGreaterThan(0.05);
    expect(r.local().x).toBeCloseTo(a.x, 3);
    expect(r.prompt()).toBeUndefined();
    r.ride.togglePace();
    const p = r.ride.progress; r.step(10);
    expect(r.ride.progress - p).toBeCloseTo(10 / 1800, 4);
    r.ride.togglePace();
    await r.ride.skip(STOPS[STOPS.length - 1]);
    expect(r.ride.progress).toBeCloseTo(STOPS[STOPS.length - 1].at, 5);
    r.step(35);
    expect(r.ride.docked).toBe(true);
    expect(r.prompt()).toBe('flyer-ride:step-out');
    await r.ride.leave();
    expect(r.st.released).toBe(1);
    expect(r.ride.time).toBe(r.st.t);
  });
  it('offers the exit at the door and cleans up when the player is taken away', async () => {
    const r = rig();
    await r.dests.get('singapore-flyer')!.go!();
    expect(Math.abs(ahead(0.5, r.ride.progress))).toBeLessThan(0.03);
    const f = r.ride.cabin.frame;
    r.walker.place(f.at(2.8, 0, 0.2));
    r.st.heading = f.heading - Math.PI / 2;
    expect(r.prompt()).toBe('flyer-ride:leave');
    r.st.heading = f.heading + Math.PI / 2;
    expect(r.prompt()).toBeUndefined();
    r.st.mode = 'kart'; r.ride.update();
    expect(r.ride.riding).toBe(false); expect(r.st.hidden.size).toBe(0);
    await r.ride.board();
    r.ride.dispose();
    expect(r.st.hidden.size).toBe(0); expect(r.dests.size).toBe(0); expect(r.world.ids()).toEqual([]);
  });
});
