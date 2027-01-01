import * as THREE from 'three';
import { makeMask } from '../../../core/masks';
import type { Vec3 } from '../../../core/math';
import type { CameraPose, FrameInfo, ModuleInstance, WorldContext } from '../../../core/world-types';
import type { BoatUserData } from '../api';
import { TimetableClock } from '../host/clock';
import { Clearance, NO_CLEARANCE } from '../sim/clearance';
import { qualityScale, type LifeFrame } from '../sim/shared';
import { CATAMARAN, type Boat } from './fleet';
import { createHelmsman } from './helmsman';
import { createBoat, createMarine } from './instance';
import { buildPreview, GROUND, WATER } from './preview';
import { boatRoutes, LINKED_ROUTE, newSample, poseAt } from './routes';

const V = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const pose = (pos: Vec3, target: Vec3, fov = 50): CameraPose => ({ pos, target, fov });

// The showcase boat lies in open water in the bay.
const HERO = { x: 300, z: -120, h: -2.2 };
const heroAt = (a: number, y: number, side: number): Vec3 => {
  const fx = -Math.sin(HERO.h), fz = -Math.cos(HERO.h);
  return V(HERO.x + fx * a - fz * side, WATER + y, HERO.z + fz * a + fx * side);
};
const around = (a: number, y: number, side: number, ta = 0, ty = 1.2, ts = 0, fov = 40) => pose(heroAt(a, y, side), heroAt(ta, ty, ts), fov);

export async function buildSandbox(ctx: WorldContext, args: URLSearchParams, group: THREE.Group): Promise<ModuleInstance> {
  const routes = boatRoutes(WATER, () => GROUND);
  const world = buildPreview(ctx, routes);
  const root = new THREE.Group(), heroHolder = new THREE.Group();
  group.add(world.group, root, heroHolder);
  const marine = await createMarine(ctx, root, { routes, waterY: WATER, seed: 21 });
  const hero = await createBoat(ctx, args.get('lod') === '1' ? 'low' : 'hero', args.has('passengers'), args.has('cat'), createHelmsman);
  const ud = hero.userData as BoatUserData;
  hero.position.set(HERO.x, WATER, HERO.z); hero.rotation.y = HERO.h; heroHolder.add(hero); heroHolder.visible = false;

  const clock = new TimetableClock();
  const life: LifeFrame = { time: 0, clock: 0, night: 0, scale: 1.4, racing: false, focus: new THREE.Vector3(), player: null };
  let offset = Number(args.get('at') ?? 120), now = 0;

  const fill = (t: number) => {
    now = t;
    life.time = t + offset; life.clock = clock.read(ctx.env.timeOfDay, 0, t); life.night = ctx.env.night;
    life.scale = Number(args.get('scale') ?? qualityScale(ctx.quality.level)); life.racing = args.has('racing');
  };
  /** Shift time so some boat reaches `s` on circuit `ci` in `lead` seconds. */
  const seek = (ci: number, s: number, lead: number): Boat => {
    fill(now);
    const c = marine.fleet.circuits[ci], b = marine.fleet.boats.find((q) => q.c === c && q.livery !== CATAMARAN)!;
    const T = c.t[Math.min(c.n - 1, Math.round((s % c.length) / c.ds))];
    offset = (((T - lead - b.phase) % c.period) + c.period) % c.period + c.period - now;
    return b;
  };
  const nearest = (x: number, z: number) => {
    let best = { ci: 0, s: 0, d: 1e9 };
    marine.fleet.circuits.forEach((c, ci) => { for (let i = 0; i < c.n; i++) { const d = Math.hypot(c.x[i] - x, c.z[i] - z); if (d < best.d) best = { ci, s: i * c.ds, d }; } });
    return best;
  };
  const fixed = (p: CameraPose, at: [number, number] | null, lead = 4) => () => { if (at) { const n = nearest(...at); seek(n.ci, n.s, lead); } return p; };

  type View = { make: () => CameraPose; hero?: boolean; follow?: boolean; track?: () => CameraPose };
  let subject: Boat | null = null, chase: [number, number, number, number] = [-22, 5, 9, 0];
  const follow = (at: [number, number], c: [number, number, number, number]): View => ({
    follow: true, make: () => { const n = nearest(...at); subject = seek(n.ci, n.s, 0); chase = c; marine.fleet.step(now + offset, life.clock, life.scale, life.racing, 0); return chasePose(); },
  });
  const smp = newSample();
  const chasePose = (): CameraPose => {
    const b = subject!, c = b.c;
    poseAt(c, b.s + chase[0] * 0.8, smp);
    const fx = -Math.sin(smp.h), fz = -Math.cos(smp.h), e = chase[0] * 0.2;
    const p = V(smp.x + fx * e - fz * chase[2], WATER + chase[1], smp.z + fz * e + fx * chase[2]);
    poseAt(c, b.s + chase[3], smp);
    return pose(p, V(smp.x, WATER + 1.4, smp.z), 45);
  };

  let eye = V(0, 0, 0);
  const trackPlane = () => { const p = marine.fleet.planes[0]; return pose(eye, V(p.x, p.y, p.z), 22); };

  const views: Record<string, View> = {
    river: { make: fixed(pose(V(-722, 7, -757), V(-790, 2.5, -742), 32), [-772, -752]) },
    wide: { make: fixed(pose(V(-150, 16, -352), V(-250, 0, -420), 40), [-222, -392]) },
    bay: { make: fixed(pose(V(372, 6, -470), V(330, 8, -415), 38), [330, -420], 2) },
    overhead: { make: () => pose(V(-250, 1500, -150), V(-250, 0, -420), 60) },
    chase: follow([-520, -720], [-22, 4, 5, 12]),
    pass: follow([-290, -520], [16, 2.6, 11, 0]),
    ships: { make: () => pose(V(1700, 60, 1500), V(3200, 0, 2900), 30) },
    planes: { make: () => {
      const p = marine.fleet.planes[0];
      offset = 30 - now; marine.fleet.step(30, 0, 1, false, 0);
      eye = V(p.x - 520, p.y - 220, p.z - 520);
      return trackPlane();
    }, track: () => trackPlane() },
    hero: { hero: true, make: () => around(15, 4.5, 11, -0.5, 1.1) },
    side: { hero: true, make: () => around(0, 2.6, 24, 0, 1.3, 0, 25) },
    stern: { hero: true, make: () => around(-19, 10, 6, -1, 1, 0, 38) },
    bow: { hero: true, make: () => around(13, 1.8, 8, 3, 1, 0, 40) },
    port: { hero: true, make: () => around(-8, 4, -17, 0, 1.2) },
    // Fixed cameras matched to reference photos.
    'ref-stern-high': { hero: true, make: () => around(-17, 9.5, -6.5, -0.5, 1.0, 0, 36) },
    'ref-bow-quarter': { hero: true, make: () => around(12, 3.6, 11, 0.5, 1.2, 0, 34) },
    'ref-bow-quarter-port': { hero: true, make: () => around(12, 3.4, -11, 0.5, 1.2, 0, 34) },
    'ref-side': { hero: true, make: () => around(1, 2.6, -26, 0, 1.3, 0, 22) },
    'ref-bow': { hero: true, make: () => around(18, 2.6, 1.5, 0, 1.3, 0, 20) },
    'ref-stern': { hero: true, make: () => around(-18, 3.2, 0.8, 0, 1.3, 0, 20) },
    'ref-top': { hero: true, make: () => around(-4, 26, -3, 0, 1, 0, 36) },
    'ref-aft-deck': { hero: true, make: () => around(-9.5, 4.2, -3.2, -4.2, 1.4, 0, 40) },
    'ref-helm-side': { hero: true, make: () => around(7.5, 2.6, 6.5, 4.3, 1.4, 1, 36) },
    'ref-cabin': { hero: true, make: () => around(-3.5, 1.85, 0, 4, 1.3, 0.2, 70) },
    'ref-front': { hero: true, make: () => around(3.03, 1.72, -0.62, 8, 1.6, -0.3, 64) },
    'ref-rear-in': { hero: true, make: () => around(1, 1.7, 0.2, -3.9, 1.4, 0, 70) },
    rider: { hero: true, make: () => {
      const s = ud.seats[0], e = hero.localToWorld(new THREE.Vector3(s.pos.x, s.pos.y + 1.2, s.pos.z)), t = hero.localToWorld(new THREE.Vector3(s.pos.x - 7, s.pos.y + 1.3, s.pos.z - 8));
      return pose(e, t, 70);
    } },
    cabin: { hero: true, make: () => {
      const e = hero.localToWorld(new THREE.Vector3(0, 1.9, 3.7)), t = hero.localToWorld(new THREE.Vector3(0.3, 1.2, -4));
      return pose(e, t, 75);
    } },
  };
  hero.updateMatrixWorld(true);
  for (const r of routes) for (const s of r.id === LINKED_ROUTE ? [] : r.stops) {
    views[s.id] = { make: () => {
      const ci = marine.fleet.circuits.findIndex((c) => c.route.def.id === r.id), st = marine.fleet.circuits[ci].stops.find((q) => q.id === s.id)!;
      seek(ci, st.s, Number(args.get('lead') ?? 6));
      const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), rx = -fz, rz = fx;
      return pose(V(s.pos.x + fx * 20 + rx * 14, WATER + 5, s.pos.z + fz * 20 + rz * 14), V(s.pos.x, WATER + 1.5, s.pos.z), 48);
    } };
  }

  let current = views.river, lastFrame: FrameInfo | null = null;
  const apply = (name: string) => {
    current = views[name] ?? views.river;
    heroHolder.visible = !!current.hero;
    root.visible = !current.hero || args.has('all');
    marine.setClearance(NO_CLEARANCE);
    return current.make();
  };
  const setCam = (p: CameraPose) => {
    const g = (window as any).__game;
    if (g) { g.app.camOverride = p; }
    const c = ctx.camera; c.position.set(p.pos.x, p.pos.y, p.pos.z); c.lookAt(p.target.x, p.target.y, p.target.z);
    if (p.fov && c.fov !== p.fov) { c.fov = p.fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  };
  const first = apply(args.get('bview') ?? (args.get('mark') ?? 'river'));
  let pending: CameraPose | null = ctx.params.cam ? null : first;

  const frameMs = (n: number) => {
    const g = (window as any).__game, gl = ctx.renderer.getContext(), px = new Uint8Array(4);
    g.app.renderNow(5); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now(); g.app.renderNow(n); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return (performance.now() - t0) / n;
  };
  (window as any).__traffic = {
    views: Object.keys(views), marine, routes,
    view(name: string, settle = 20) {
      setCam(apply(name)); pending = null;
      ctx.services.get<{ pipeline?: any }>('render')?.pipeline?.post?.resetHistory?.();
      (window as any).__game.app.renderNow(settle);
    },
    orbit(a: number, y: number, side: number, ta = 0, ty = 1.2, fov = 40) { apply('hero'); setCam(around(a, y, side, ta, ty, 0, fov)); (window as any).__game.app.renderNow(10); },
    exclude(on: boolean) { const o = 500; marine.setClearance(on ? new Clearance([], [makeMask('demo', { ring: [[-o, -900], [o, -900], [o, -450], [-o, -450]], appliesTo: ['traffic-water'] })]) : NO_CLEARANCE); },
    measure(n = 60) {
      const f = { ...lastFrame!, dt: 1 / 60 } as FrameInfo;
      const t0 = performance.now();
      for (let i = 0; i < 300; i++) { life.time += 1 / 60; marine.update(f, life); }
      const cpuMs = (performance.now() - t0) / 300;
      let bytes = 0; const mats = new Set(), geos = new Set<THREE.BufferAttribute>();
      root.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return; mats.add(m.material);
        for (const a of [...Object.values(m.geometry.attributes), m.geometry.index] as THREE.BufferAttribute[]) if (a && !geos.has(a)) { geos.add(a); bytes += a.array.byteLength; }
      });
      let on = 1e9, off = 1e9, allOn = 0, allOff = 0;
      for (let i = 0; i < 4; i++) {
        root.visible = true; on = Math.min(on, frameMs(n)); allOn = ctx.renderer.info.render.calls;
        root.visible = false; off = Math.min(off, frameMs(n)); allOff = ctx.renderer.info.render.calls;
      }
      root.visible = true; (window as any).__game.app.renderNow(1);
      return { ...marine.stats!(), cpuMs: +cpuMs.toFixed(4), frameMs: +(on - off).toFixed(2), totalCalls: allOn - allOff, programs: mats.size, gpuMB: +(bytes / 1048576 + 5.4).toFixed(2) };
    },
  };

  return {
    object: group,
    update(f) {
      lastFrame = f;
      if (pending) { setCam(pending); pending = null; }
      fill(f.time);
      world.update(f.time, ctx.env.night);
      if (current.follow && subject) {
        marine.fleet.step(life.time, life.clock, life.scale, life.racing, 0);
        setCam(chasePose());
      }
      if (current.track) { marine.fleet.step(life.time, life.clock, life.scale, life.racing, 0); setCam(current.track()); }
      f.focus.copy(ctx.camera.position);
      if (root.visible) marine.update(f, life);
      if (heroHolder.visible) ud.update!(f.time, Number(args.get('speed') ?? 0));
    },
    dispose() { marine.dispose(); ud.dispose!(); },
  };
}
