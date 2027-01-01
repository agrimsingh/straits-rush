/** Test yard for the avatar, driven by the same walking controller the game uses. */
import * as THREE from 'three';
import { clamp, damp, forwardX, forwardZ, leftX, leftZ } from '../../core/math';
import type { CameraPose, ModuleInstance, WorldContext } from '../../core/world-types';
import type { ExploreService } from '../../explore/api';
import { blockSpace, Frame, type Block } from '../../explore/blocks';
import { buildCourse } from '../../explore/course';
import { FollowCam } from '../../explore/follow';
import { Walker } from '../../explore/walker';
import { makeGround, WalkWorld } from '../../explore/walkWorld';
import { env as renv } from '../../render/lighting/shared';
import type { LodName } from '../shared/format';
import { Avatar, PACE } from './avatar';
import { createBody } from './body';
import { newDrive } from './bridge';
import type { Facing } from './locomotion';

interface Ctl { f?: number; l?: number; speed?: number; run?: boolean; turn?: number; jump?: boolean; face?: Facing }
interface Demo { at: [number, number, number]; yaw: number; len: number; cam: string; t0?: number; ctl(t: number): Ctl }

const DEMOS: Record<string, Demo> = {
  show: { at: [0, 0, 6], yaw: 0, len: 20, cam: 'front', ctl: () => ({}) },
  walk: { at: [-16, 0, 14], yaw: 0, len: 9, cam: 'side', ctl: (t) => ({ f: t > 0.8 && t < 7 ? 1 : 0, speed: 1.4 }) },
  run: { at: [-16, 0, 16], yaw: 0, len: 9, cam: 'side', ctl: (t) => (t < 0.6 || t > 7.5 ? {} : t < 2.5 ? { f: 1, speed: 3 } : { f: 1, run: true }) },
  turn: { at: [-14, 0, 8], yaw: 0, len: 10, cam: 'high', ctl: (t) => (t < 2 ? { turn: t > 0.5 && t < 1.5 ? 2 : 0 } : t < 4 ? { f: 1, speed: 1.6 } : t < 6 ? { l: 1, speed: 2.4 } : t < 8.5 ? { f: -1, speed: 3 } : {}) },
  strafe: { at: [-14, 0, 8], yaw: 0, len: 9, cam: 'follow', ctl: (t) => ({ face: 'strafe', speed: 1.6, l: t < 2.5 ? 1 : t < 4.5 ? -1 : 0, f: t > 4.5 && t < 7 ? -1 : t > 7 ? 1 : 0 }) },
  stairs: { at: [14, 0, -5.3], yaw: 0, len: 16, cam: 'side', ctl: (t) => ({ f: t < 6.8 || t > 8.2 ? 1 : 0, turn: t > 7 && t < 8 ? Math.PI : 0, speed: 1.2 }) },
  jump: { at: [-16, 0, 12], yaw: 0, len: 6, cam: 'side', ctl: (t) => ({ f: t > 2 ? 1 : 0, speed: 3.5, jump: (t > 0.8 && t < 0.85) || (t > 3.5 && t < 3.55) }) },
  ride: { at: [4.2, 0.2, -18], yaw: 0, len: 6, cam: 'side', ctl: () => ({}) },
  tram: { at: [-8, 0.6, -56], yaw: -Math.PI / 2, len: 8, cam: 'follow', t0: 4, ctl: () => ({}) },
  room: { at: [0, 3.6, -26], yaw: 0, len: 10, cam: 'follow', ctl: (t) => ({ f: t < 3 ? 1 : t > 6 && t < 8 ? 1 : 0, speed: 1.8, turn: t > 3 && t < 6 ? 1.3 : 0 }) },
};

/** angle from the body's facing (0 = in front), distance, height, target height, fov */
const CAMS: Record<string, [number, number, number, number, number]> = {
  front: [0.5, 3.6, 1.3, 0.92, 36], back: [2.6, 3.6, 1.4, 0.92, 36], side: [1.45, 4.2, 1.2, 0.9, 36],
  face: [0.35, 0.75, 1.62, 1.6, 28], upper: [0.5, 1.5, 1.5, 1.35, 32], far: [0.6, 14, 2.2, 1, 40], high: [0.8, 6, 3.5, 0.8, 40],
  profile: [1.57, 0.8, 1.62, 1.6, 28],
};

export async function buildStage(ctx: WorldContext, args: URLSearchParams): Promise<ModuleInstance> {
  const G = Math.max(ctx.world.groundHeight(0, 0) || 0, 0);
  const world = new WalkWorld(), walker = new Walker(world);
  const host = { addSpace: (s: Parameters<WalkWorld['add']>[0]) => world.add(s), addInteraction: () => () => {} } as unknown as ExploreService;
  const origin = { x: 0, y: G, z: 0 };
  const before = new Set(ctx.scene.children);
  const course = buildCourse(ctx, host, origin);
  const root = new THREE.Group();
  for (const c of ctx.scene.children) if (!before.has(c)) root.attach(c);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800).rotateX(-Math.PI / 2), ctx.materials.get('paving'));
  ground.position.y = G - 0.01; ground.receiveShadow = true; root.add(ground);
  world.city = { groundAt: () => ({ y: G }), wallAt: () => null };

  // Open staircase, so the feet stay in view from the side.
  const steps: Block[] = [{ x: 14, z: -8, hw: 1.5, hd: 2.1, y0: 0, y1: 0, rise: 2.38, treads: 14 }, { x: 14, z: -12.1, hw: 1.5, hd: 2, y0: 0, y1: 2.38 }];
  world.add(blockSpace({ id: 'steps', frame: new Frame('steps', origin), hw: 4, hd: 8, cx: 14, cz: -10, blocks: steps }));
  const stone = ctx.materials.get('concrete', { color: 0xb8b0a2 });
  const slab = (z: number, d: number, h: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(3, h, d), stone); m.position.set(14, G + h / 2, z); m.castShadow = m.receiveShadow = true; root.add(m); };
  for (let i = 0; i < 14; i++) slab(-6.05 - i * 0.3, 0.3, (i + 1) * 0.17);
  slab(-12.1, 4, 2.38);

  const lod = (args.get('detail') as LodName) || 'hero';
  const opts = { set: args.get('set') ?? 'avatar', look: args.get('look') ?? undefined, lod };
  const body = await createBody(ctx, opts);
  if (!body) throw new Error(`avatar set '${opts.set}' not found`);
  const gq = makeGround();
  const av = new Avatar(body, (p, up) => world.groundAt(p, up, walker.frameId, gq)?.y ?? null);
  const follow = new FollowCam(world);
  let lag = 0, snap = true;
  root.add(av.object);
  const d = newDrive();

  const sun = renv.sunDir;
  const sunYaw = Math.atan2(-sun.x, -sun.z);
  let demo: Demo | null = null, t = 0, clock = 0, yaw = 0, pitch = -0.04, camName = args.get('cam') ?? '', camYaw = 0;
  let held: Ctl | null = null;
  const keys = new Set<string>();

  const start = (name: string) => {
    demo = DEMOS[name] ?? null; t = 0; clock = demo?.t0 ?? 0; course.update(clock);
    const at = demo?.at ?? [0, 0, 8];
    yaw = name === 'show' ? sunYaw + 0.6 : demo?.yaw ?? 0; camYaw = yaw; pitch = -0.04;
    walker.place({ x: at[0], y: G + at[1], z: at[2] });
    av.reset(); av.loco.facing = 'travel'; lag = 0; snap = true;
    if (!args.get('cam')) camName = demo?.cam ?? 'follow';
    tick(0);
  };

  const tick = (dt: number) => {
    t += dt; clock += dt; course.update(clock);
    const c: Ctl = held ?? (demo ? demo.ctl(t) : {
      f: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), l: (keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0),
      run: keys.has('ShiftLeft'), jump: keys.has('Space'),
      turn: (keys.has('KeyQ') ? 1.8 : 0) - (keys.has('KeyE') ? 1.8 : 0),
    });
    if (c.face) av.loco.facing = c.face;
    yaw += (c.turn ?? 0) * dt;
    const f = c.f ?? 0, l = c.l ?? 0;
    const ix = forwardX(yaw) * f + leftX(yaw) * l, iz = forwardZ(yaw) * f + leftZ(yaw) * l;
    walker.pace = av.pace(c.speed ?? PACE); walker.open = true; walker.canSprint = true;
    walker.update(dt, { x: ix, z: iz, run: !!c.run, jump: !!c.jump });
    yaw += walker.turn;
    d.pos = walker.pos; d.vel = walker.vel; d.grounded = walker.grounded; d.carrier = walker.frame;
    d.flowX = walker.ground.flowX; d.flowZ = walker.ground.flowZ;
    lag = damp(clamp(lag - walker.stepped, -0.5, 0.5), 0, 10, dt);
    d.view = yaw; d.pitch = pitch; d.intentX = ix; d.intentZ = iz;
    d.indoor = world.indoorAt(walker.pos, walker.frameId, walker.ground.space);
    av.update(dt, d);
  };

  const pose: CameraPose = { pos: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, fov: 50 };
  const dir = new THREE.Vector3();
  const eul = new THREE.Euler(0, 0, 0, 'YXZ');
  const chase = (dt: number) => {
    follow.update(walker.pos, lag, yaw, pitch, d.indoor, walker.frameId, dt, snap); snap = false;
    const cam = ctx.camera;
    cam.position.set(follow.pos.x, follow.pos.y, follow.pos.z); cam.quaternion.setFromEuler(eul.set(follow.pitch, yaw, 0));
    cam.fov = 62; cam.updateProjectionMatrix(); av.setBoom(follow.dist);
  };
  const place = (dt: number) => {
    const cam = ctx.camera, C = CAMS[camName];
    if (C) {
      const p = av.body.object.position, a = camYaw + C[0];
      Object.assign(pose.pos, { x: p.x + forwardX(a) * C[1], y: p.y + C[2], z: p.z + forwardZ(a) * C[1] });
      Object.assign(pose.target, { x: p.x, y: p.y + C[3], z: p.z });
      pose.fov = C[4]; av.setBoom(9);
    } else {
      chase(dt);
      cam.getWorldDirection(dir);
      Object.assign(pose.pos, { x: cam.position.x, y: cam.position.y, z: cam.position.z });
      Object.assign(pose.target, { x: cam.position.x + dir.x * 5, y: cam.position.y + dir.y * 5, z: cam.position.z + dir.z * 5 });
      pose.fov = cam.fov;
    }
    const game = (window as unknown as { __game?: { app: { camOverride: CameraPose | null } } }).__game;
    if (game) game.app.camOverride = pose;
  };

  const down = (e: KeyboardEvent) => {
    keys.add(e.code);
    if (e.code === 'KeyF') av.loco.facing = av.loco.facing === 'travel' ? 'strafe' : 'travel';
    if (e.code === 'KeyC') camName = camName === 'follow' ? 'side' : 'follow';
  };
  const up = (e: KeyboardEvent) => keys.delete(e.code);
  const drag = (e: PointerEvent) => { if (e.buttons && !demo) { yaw -= e.movementX * 0.004; pitch = clamp(pitch - e.movementY * 0.004, -1.2, 1.2); } };
  addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('pointermove', drag);

  const advance = (sec: number) => { for (let s = 0; s < sec - 1e-6; s += 1 / 60) { tick(1 / 60); if (!CAMS[camName]) chase(1 / 60); } place(0); };
  start(args.get('demo') ?? '');
  if (args.get('t')) advance(Number(args.get('t')));

  (window as unknown as Record<string, unknown>).__avatar = {
    avatar: av, walker, start, advance, stats: () => av.stats(),
    cam: (n: string, a?: number) => { camName = n; if (a !== undefined) camYaw = a; place(0); },
    /** Custom orbit: angle from facing, distance, height, target height, fov. */
    orbit: (a: number, d: number, h: number, t: number, fov: number, base?: number) => { CAMS.custom = [a, d, h, t, fov]; if (base !== undefined) camYaw = base; camName = 'custom'; place(0); },
    indoor: (on: boolean) => Object.assign(av.light, on ? { indoor: 1, skyVis: 0, r: 1.4, g: 1.35, b: 1.3 } : { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 }),
    hold: (c: Ctl | null) => { held = c; },
    look: async (look: string, detail: LodName = lod) => { const b = await createBody(ctx, { ...opts, look, lod: detail }); if (b) { av.setBody(b); tick(0); } },
    /** Interleaved cost of drawing and animating the avatar at 1280x720. */
    bench(rounds = 9, frames = 40) {
      const R = ctx.renderer, prev = R.getRenderTarget(), bg = ctx.scene.background;
      const hidden = root.children.filter((c) => c !== av.object && c.visible);
      hidden.forEach((c) => (c.visible = false)); ctx.scene.background = null;
      const rt = new THREE.WebGLRenderTarget(1280, 720, { type: THREE.HalfFloatType }), px = new Uint16Array(4);
      const run = (on: boolean) => {
        av.object.visible = on; R.setRenderTarget(rt); R.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
        const s = performance.now();
        for (let i = 0; i < frames; i++) R.render(ctx.scene, ctx.camera);
        R.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
        return (performance.now() - s) / frames;
      };
      run(true); run(false);
      const g: number[] = [], c: number[] = [];
      held = { f: 1, speed: 3, turn: 0.8 };
      for (let i = 0; i < rounds; i++) {
        const off = run(false); g.push(run(true) - off);
        const s = performance.now();
        for (let k = 0; k < 120; k++) av.update(1 / 60, d);
        c.push((performance.now() - s) / 120);
      }
      held = null;
      R.setRenderTarget(prev); ctx.scene.background = bg; rt.dispose(); hidden.forEach((h) => (h.visible = true)); av.object.visible = true;
      const med = (a: number[]) => +a.sort((x, y) => x - y)[a.length >> 1]!.toFixed(3);
      return { gpuMs: med(g), cpuMs: med(c), triangles: av.body.triangles, draws: av.body.draws + 1 };
    },
  };

  return {
    object: root,
    update(f) {
      if (demo && !held && t > demo.len && !args.has('once')) start(Object.keys(DEMOS).find((k) => DEMOS[k] === demo)!);
      tick(f.dt); place(f.dt);
    },
    dispose() { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('pointermove', drag); av.dispose(); course.dispose(); },
  };
}
