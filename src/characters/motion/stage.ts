/** Scripted scenes for judging character motion. Uses only renderer APIs that predate this work, so it also runs on older builds. */
import * as THREE from 'three';
import type { CameraPose, ModuleInstance, WorldContext } from '../../core/world-types';
import { env as renv } from '../../render/lighting/shared';
import { clipFor, clipRows, gaitFor } from '../../world/crowds/people/anim';
import { bakeAnim, type AnimBank } from '../../world/crowds/people/clips';
import { GAITS } from '../../world/crowds/people/gait';
import { createCrowdRenderer } from '../../world/crowds/people/index';
import { hash32, makeLook, type Look } from '../../world/crowds/people/looks';
import { P } from '../../world/crowds/people/parts';
import type { PeopleRenderer } from '../../world/crowds/people/renderer';
import { B, BALL_F, BIND, HEEL_B } from '../../world/crowds/people/rig';
import { BODY, BODY_PACE, CLIP, CLIPS, CrowdBuffer, FLAG, type CrowdRenderFrame } from '../../world/crowds/shared/contract';

type Cam = [number, number, number, number, number, number, number];
interface Actor { i: number; x: number; z: number; h: number; v: number; L: Look; script?: (a: Actor, t: number, dt: number) => void; name?: string; wrap?: [number, number]; at?: number }
interface Opt { clip?: number; style?: number; body?: number; ok?: (l: Look) => boolean; skip?: number; v?: number; slot?: number; time?: number; flags?: number; seed?: number; name?: string; bare?: boolean; who?: string }

/** The runtime's preview hook, absent on builds without the character runtime. */
interface CastHook { set: string; lod?: string; pin: Map<number, string>; off: boolean; adjust?: (g: { look: Look; inst: Float32Array; at: number }) => void; layer?: { ready: Promise<void>; set: { set: { characters: { id: string; sex?: string; age?: string }[] } } | null } }
const runtime = import.meta.glob<{ stage: { hook: CastHook | null } }>('../runtime/config.ts');

const BAGS = (1 << P.pack) | (1 << P.bag) | (1 << P.tote);
const plain = (l: Look) => !(l.mask & BAGS) && !l.carry && l.skirtLen === 0;
const has = (l: Look, p: number) => (l.mask & (1 << p)) !== 0;
const FS = Math.PI;

export async function buildMotionStage(ctx: WorldContext, args: URLSearchParams): Promise<ModuleInstance> {
  const G = ctx.world.groundHeight(0, 0) || 0;
  const sun = ctx.services.get('render') ? renv.sunDir : ctx.env.sunDir;
  const yaw = Math.atan2(sun.x, sun.z) + 0.6, cy = Math.cos(yaw), sy = Math.sin(yaw);
  const W = (x: number, y: number, z: number) => ({ x: x * cy + z * sy, y: y + G, z: -x * sy + z * cy });
  const load = (Object.values(runtime) as (() => Promise<{ stage: { hook: CastHook | null } }>)[] | undefined)?.[0], set = args.get('cast') ?? 'live';
  const cfg = load && set !== '0' ? (await load()).stage : null;
  const hook: CastHook | null = cfg ? { set, lod: args.get('lod') ?? 'hero', pin: new Map(), off: false, adjust: (g) => { g.inst[g.at + 23] = 0; } } : null;
  if (cfg) cfg.hook = hook;
  const crowd = (await createCrowdRenderer(ctx, { capacity: 512 })) as PeopleRenderer;
  if (cfg && hook) {
    for (let i = 0; i < 2000 && !hook.layer; i++) await new Promise((r) => setTimeout(r, 10));
    await hook.layer?.ready; await new Promise((r) => setTimeout(r, 0));
    cfg.hook = null;
  }
  const cast = hook?.layer?.set?.set.characters ?? [];
  /** Same character for the same figure on every build. */
  const castFor = (l: Look, n: number) => {
    const sex = l.female ? 'f' : 'm', old = l.gait === 2;
    let c = cast.filter((d) => d.sex === sex && (d.age === 'senior') === old);
    if (!c.length) c = cast.filter((d) => d.sex === sex);
    if (!c.length) c = cast;
    return c[n % c.length]!.id;
  };
  const root = new THREE.Group(); root.add(crowd.object);
  const stage = new THREE.Group(); stage.position.y = G; stage.rotation.y = yaw; root.add(stage);
  const props = new THREE.Group(); stage.add(props);

  // Tiled paving so foot contact reads clearly.
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g2 = cv.getContext('2d')!;
  g2.fillStyle = '#6d6862'; g2.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const v = 128 + ((r * 7 + c * 13) % 5) * 3; g2.fillStyle = `rgb(${v + 6},${v + 2},${v - 5})`; g2.fillRect(c * 64 + 1, r * 64 + 1, 62, 62); }
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(250, 250); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  ground.receiveShadow = true; stage.add(ground);
  const mats = new Map<number, THREE.Material>();
  const mat = (c: number) => { let m = mats.get(c); if (!m) mats.set(c, (m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }))); return m; };
  const put = (geo: THREE.BufferGeometry, c: number, x: number, y: number, z: number, ry = 0, shadow = true) => {
    const o = new THREE.Mesh(geo, mat(c)); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = shadow; o.receiveShadow = true; props.add(o); return o;
  };
  const box = (c: number, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, s = true) => put(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z, ry, s);
  const cyl = (c: number, x: number, y: number, z: number, r: number, h: number) => put(new THREE.CylinderGeometry(r, r, h, 24), c, x, y + h / 2, z);

  const buf = new CrowdBuffer(512);
  const frame: CrowdRenderFrame = { time: 0, dt: 0, camera: ctx.camera, budget: 1, rain: 0, indoor: 0 };
  let actors: Actor[] = [], t = 0, uid = 1, rs = 1, cam: Cam = [0, 1.4, 6, 0, 0.9, 0, 32], follow = -1, drift = 0, wall = true;
  const rnd = () => { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };

  const add = (x: number, z: number, h: number, o: Opt = {}): Actor => {
    const style = o.style ?? 0, body = o.body ?? 0;
    let s = o.seed ?? hash32(4242 + buf.count * 977), skip = o.skip ?? 0;
    if (o.ok) for (let k = 0; k < 40000; k++, s = hash32(s + 1)) if (o.ok(makeLook(s, style, body)) && skip-- <= 0) break;
    const i = buf.add(uid++, s);
    buf.y[i] = G; buf.style[i] = style; buf.body[i] = body; buf.flags[i] = o.flags ?? 0;
    buf.setClip(i, o.clip ?? (o.v ? CLIP.walk : CLIP.stand), true);
    buf.clipTime[i] = o.time ?? rnd() * 10;
    buf.speed[i] = o.v ?? 0; buf.travel[i] = o.v ? rnd() * 5 : 0;
    const a: Actor = { i, x, z, h, v: o.v ?? 0, L: makeLook(s, style, body), name: o.name };
    actors.push(a);
    if (hook && cast.length) hook.pin.set(buf.uid[i]!, o.who && cast.some((d) => d.id === o.who) ? o.who : castFor(a.L, i));
    if (o.slot !== undefined) slots.push([i, o.slot]);
    if (!o.bare) furnish(a);
    return a;
  };
  let slots: [number, number][] = [], bank: AnimBank | null = null;
  const furnish = (a: Actor) => {
    const c = buf.clip[a.i]!;
    const at = (f: number, r: number): [number, number] => [a.x - Math.sin(a.h) * f + Math.cos(a.h) * r, a.z - Math.cos(a.h) * f - Math.sin(a.h) * r];
    if (c === CLIP.sit || c === CLIP.eat || c === CLIP.sitphone || c === CLIP.drink || c === CLIP.sitCheer) {
      const [x, z] = at(-0.03, 0); cyl(0xc9a23a, x, 0.41, z, 0.17, 0.04); cyl(0x3a3a3a, x, 0, z, 0.05, 0.41);
    }
    if (c === CLIP.eat) {
      const [x, z] = at(0.8, 0); cyl(0x4f7a5a, x, 0.71, z, 0.48, 0.04); cyl(0x3a3a3a, x, 0, z, 0.06, 0.71);
      const [bx, bz] = at(0.5, 0); put(new THREE.CylinderGeometry(0.09, 0.05, 0.06, 20), 0xe8e4da, bx, 0.78, bz);
    }
    if (c === CLIP.work) { const [x, z] = at(0.68, 0); box(0x8d9094, x, 0, z, 1.2, 0.88, 0.6, a.h); }
    if (c === CLIP.hold) { const [x, z] = at(0.08 * a.L.scale, 0); box(0x9a9a9a, x, 1.93 * a.L.scale, z, 1.4, 0.03, 0.03, a.h); }
  };

  const man = (l: Look) => plain(l) && !l.female && l.gait === 0 && Math.abs(l.girth) < 0.4 && l.stoop < 0.03 && l.scale > 0.98 && (l.top >> 16) > 0x80;
  const woman = (l: Look) => plain(l) && l.female && l.gait === 1 && Math.abs(l.girth) < 0.4 && l.stoop < 0.03 && (l.bottom >> 16) > 0x38;
  // `fr` maps (right, forward) in the walkers' frame to the stage.
  let wh = 0;
  const fr = (r: number, f: number): [number, number] => [Math.cos(wh) * r - Math.sin(wh) * f, -Math.sin(wh) * r - Math.cos(wh) * f];
  const walkers = (h: number, r2: number, f2: number, back = -8) => {
    wh = h; wall = false;
    add(0, 0, h, { style: 2, ok: man, v: 1.3 });
    const [x, z] = fr(r2, f2); add(x, z, h, { style: 1, ok: woman, v: 1.3, who: 'casual_f' });
    box(0x9a968e, 40, 0, back, 240, 8, 0.3, 0, false);
    for (let k = -40; k < 140; k += 5) box(0x8c877e, k, 0, back + 0.4, 0.5, 8, 0.5);
    follow = 0;
  };
  const view = (r: number, y: number, f: number, tr: number, ty: number, tf: number, fov = 32) => { const [x, z] = fr(r, f), [a, b] = fr(tr, tf); cam = [x, y, z, a, ty, b, fov]; };

  const bench = (w: number) => { box(0x7a2e2a, 0, 0.3, -0.05, w, 0.14, 0.5); box(0x7a2e2a, 0, 0.44, -0.32, w, 0.5, 0.08); };
  /** Two diners facing each other across one table. */
  const duo = (sl: number[], who: string[], at: number[]) => {
    cyl(0x4f7a5a, 0, 0.71, 0, 0.48, 0.04); cyl(0x3a3a3a, 0, 0, 0, 0.06, 0.71);
    sl.forEach((slot, k) => {
      const x = k ? 0.8 : -0.8;
      cyl(0xc9a23a, x * 1.04, 0.41, 0, 0.17, 0.04); cyl(0x3a3a3a, x * 1.04, 0, 0, 0.05, 0.41);
      put(new THREE.CylinderGeometry(0.09, 0.05, 0.06, 20), 0xe8e4da, x * 0.375, 0.78, 0);
      add(x, 0, k ? Math.PI / 2 : -Math.PI / 2, { clip: CLIP.eat, style: 4, slot, bare: true, who: who[k]!, ok: plain }).at = at[k];
    });
  };
  const scenes: Record<string, () => void> = {
    run: () => { wh = -Math.PI / 2; wall = false; add(0, 0, wh, { clip: CLIP.run, style: 2, ok: man, v: 3 }); add(-2.2, -1.6, wh, { clip: CLIP.run, style: 1, ok: woman, v: 3, who: 'casual_f' }); box(0x9a968e, 40, 0, -8, 240, 8, 0.3, 0, false); follow = 0; view(4.6, 1.1, -1.0, -0.6, 0.9, -1.0); },
    'run-quarter': () => { walkers(-2.2, -1.6, -0.4); for (const a of actors) { a.v = 3; buf.speed[a.i] = 3; buf.setClip(a.i, CLIP.run, true); } view(3.2, 1.3, 3.2, -0.8, 0.9, -0.2); },
    'run-front': () => { walkers(FS - 0.3, 1.2, -0.8); for (const a of actors) { a.v = 3; buf.speed[a.i] = 3; buf.setClip(a.i, CLIP.run, true); } view(0.5, 1.2, 4.2, 0.6, 0.92, -0.4); },
    'walk-back': () => { walkers(0.5, 1.1, 0.8); view(-1.6, 1.4, -3.8, 0.55, 0.95, 0.4); },
    'walk-solo': () => { walkers(-Math.PI / 2, -1.5, -30); view(3.6, 1.0, 0, 0, 0.9, 0); },
    'run-solo': () => { walkers(-Math.PI / 2, -1.5, -30); actors[0]!.v = 3; buf.speed[0] = 3; buf.setClip(0, CLIP.run, true); view(3.8, 1.0, 0, 0, 0.9, 0); },
    senior: () => {
      wh = -2.5; wall = false;
      add(0, 0, wh, { style: 10, body: BODY.senior, who: 'senior_m', v: 1.0, ok: (l) => plain(l) && !l.female && gaitFor(CLIP.walk, l) === 'stiff' });
      box(0x9a968e, 40, 0, -8, 240, 8, 0.3, 0, false);
      follow = 0; view(1.3, 1.2, 3.6, 0, 0.9, 0);
    },
    passers: () => {
      // Four walkers crossing a fixed camera at mid distance.
      const who = ['office_m', 'casual_f', 'tudung_f', 'senior_m'];
      who.forEach((w, k) => {
        const dir = k % 2 ? 1 : -1, old = k === 3;
        add(dir * [-5.2, -3.4, -2.4, -6.2][k]!, -k * 1.2, -dir * Math.PI / 2, { who: w, style: 1, body: old ? BODY.senior : 0, ok: old ? (l) => plain(l) && !l.female : k ? woman : man, skip: k, v: old ? 1.0 : 1.3 });
      });
      cam = [0, 1.5, 7.5, 0, 0.9, -1.8, 32];
    },
    stairs: () => { wh = -Math.PI / 2; add(0, 0, wh, { clip: CLIP.stairsUp, style: 2, ok: man, v: 0.6 }); add(-1.6, -1.2, wh, { clip: CLIP.stairsDown, style: 1, ok: woman, v: 0.6 }); follow = 0; view(4.2, 1.1, -0.8, -0.5, 0.9, -0.8); },
    'walk-side': () => { walkers(-Math.PI / 2, -1.5, -1.1); view(4.0, 1.1, -0.5, -0.6, 0.9, -0.5); },
    'walk-front': () => { walkers(FS - 0.3, 1.1, -0.8); view(0.5, 1.2, 4.0, 0.55, 0.92, -0.4); },
    'walk-quarter': () => { walkers(-2.2, -1.4, 0.6); view(2.9, 1.35, 2.9, -0.7, 0.9, 0.3); },
    'walk-close': () => { walkers(-2.2, -1.6, -1.5); view(1.7, 1.45, 1.5, 0, 1.2, 0, 34); },
    gaits: () => {
      const list: Opt[] = [
        { style: 10, body: BODY.senior, ok: (l) => plain(l) && !l.female, v: 0.95 },
        { style: 0, ok: (l) => plain(l) && l.girth > 1.0 && !l.female, v: 1.15 },
        { style: 9, body: BODY.child, ok: plain, v: 1.1 },
        { style: 5, ok: (l) => l.carry && l.skirtLen === 0, v: 1.2 },
        { style: 1, ok: (l) => has(l, P.tote) && l.skirtLen === 0, v: 1.25 },
        { style: 1, ok: (l) => has(l, P.pack) && l.skirtLen === 0 && !l.female, v: 1.3 },
      ];
      list.forEach((o, k) => add(-2.75 + k * 1.1, -1.5 - (k % 2) * 0.7, FS - 0.2, o));
      cam = [-0.4, 1.4, 5.2, 0.1, 0.85, -1.8, 36]; follow = 2;
    },
    ...Object.fromEntries(['women', 'men', 'mixed'].flatMap((grp) => (['front', 'side', 'quarter'] as const).map((ang) => [`${grp}-${ang}`, () => {
      // Three walkers abreast, seen from the front, the side or three-quarter.
      wh = ang === 'front' ? FS - 0.3 : ang === 'side' ? -Math.PI / 2 : -2.2; wall = false;
      const adult = (l: Look) => !l.female && l.gait !== 2 && l.outfit !== 'child';
      const is = (g: string, f: (l: Look) => boolean) => (l: Look) => f(l) && gaitFor(CLIP.walk, l) === g;
      const list: Opt[] = grp === 'women' ? [0, 1, 2].map((skip) => ({ style: 1, ok: (l: Look) => woman(l) && !l.calm, skip }))
        : grp === 'men' ? [0, 1, 2].map((skip) => ({ style: 2, ok: (l: Look) => man(l) && !l.calm, skip }))
        : [{ style: 10, body: BODY.senior, ok: is('stiff', (l) => plain(l) && !l.female) }, { style: 0, ok: is('heavy', (l) => plain(l) && !l.female) }, { style: 2, ok: is('walk3', (l) => plain(l) && adult(l)) }];
      const v = grp === 'mixed' ? 1.15 : 1.3;
      list.forEach((o, k) => {
        const [r, f] = ang === 'front' ? [(k - 1) * 1.05, -(k % 2) * 0.7] : ang === 'side' ? [-k * 0.8, (1 - k) * 1.3] : [(k - 1) * 1.3, (1 - k) * 0.7];
        const [x, z] = fr(r, f); add(x, z, wh, { ...o, v });
      });
      box(0x9a968e, 40, 0, -8, 240, 8, 0.3, 0, false);
      for (let k = -40; k < 140; k += 5) box(0x8c877e, k, 0, -7.6, 0.5, 8, 0.5);
      follow = 1;
      if (ang === 'front') view(0, 1.2, 4.0, 0, 0.9, -0.3); else if (ang === 'side') view(4.8, 1.1, 0, -0.8, 0.9, 0); else view(3.3, 1.3, 3.3, 0, 0.9, 0);
    }]))),
    transitions: () => {
      // Start, walk, turn, stop, pause and set off again, with the acceleration the simulation uses.
      const route = (a: Actor, off: number, dir: number) => {
        a.script = (A, tt, dt) => {
          const u = (tt + off) % 8;
          const go = (u > 0.6 && u < 3.2) || (u > 4.6 && u < 6.8);
          const goal = go ? 1.15 : 0;
          A.v += Math.max(-2.6 * dt, Math.min(2.6 * dt, goal - A.v));
          // The head starts round before the body follows.
          const ahead = u > 1.5 && u < 3.1 ? dir : u > 4.3 && u < 6.3 ? dir : 0;
          buf.lookYaw[A.i] += (ahead * 0.5 - buf.lookYaw[A.i]!) * Math.min(1, dt * 5);
          const turn = u > 1.8 && u < 3.2 ? dir * 1.1 : u > 4.6 && u < 6.4 ? dir * 1.7 : 0;
          buf.turn[A.i] += (turn - buf.turn[A.i]!) * Math.min(1, dt * 3);
          A.h += buf.turn[A.i]! * dt;
          const loco = buf.clip[A.i] === CLIP.walk;
          if (A.v > (loco ? 0.18 : 0.3)) buf.setClip(A.i, CLIP.walk); else buf.setClip(A.i, CLIP.stand);
        };
      };
      route(add(-2.3, 1.0, -Math.PI / 2, { style: 2, ok: (l) => man(l) && l.idle === 0 }), 0, 1);
      route(add(2.3, -1.2, Math.PI / 2, { style: 1, ok: (l) => woman(l) && l.idle === 3 }), 2.0, 1);
      cam = [0, 1.7, 5.6, 0, 0.8, 0, 38];
    },
    idle: () => {
      const list: [number, number, number][] = [[CLIP.stand, 0, 0], [CLIP.phone, 1, 1], [CLIP.stand, 2, 2], [CLIP.wait, 0, 0], [CLIP.stand, 5, 5]];
      list.forEach(([clip, style, slot], k) => add((k - 2) * 0.95, (k % 2) * -0.4, FS + [0.6, -0.5, 0.45, -0.6, 0.5][k]!, { clip, style, slot, ok: (l) => plain(l) && l.female === (k % 2 === 1) && l.idle === slot }));
      cam = [0, 1.3, 5.6, 0, 0.9, 0, 34];
    },
    idles: () => {
      for (let k = 0; k < 10; k++) add((k - 4.5) * 0.95, 0, FS + 0.3, { style: k % 3, slot: k, ok: (l) => plain(l) && l.female === (k % 2 === 1) });
      cam = [0, 1.3, 10, 0, 0.9, 0, 32];
    },
    hip: () => {
      add(-0.6, 0, FS + 0.25, { style: 9, slot: 5, time: 0.6, ok: (l) => plain(l) && l.female && l.hairLen > 0.5 });
      add(0.6, 0, FS - 0.5, { style: 0, slot: 5, time: 0.6, ok: (l) => plain(l) && !l.female });
      cam = [0, 1.3, 3.6, 0, 1.0, 0, 36];
    },
    bust: () => { add(0, 0, FS + 0.4, { style: 2, slot: 2, ok: man }); cam = [0.2, 1.5, 2.2, 0, 1.3, 0, 32]; },
    group: () => {
      // Small clusters, each turned in toward its own middle.
      const clips = [CLIP.stand, CLIP.phone, CLIP.wait, CLIP.look, CLIP.stand, CLIP.photo, CLIP.stand, CLIP.queue];
      for (let c = 0; c < 4; c++) {
        const cx = (c - 1.5) * 2.5 + (rnd() - 0.5) * 0.5, cz = (c % 2) * -2.2 - rnd() * 0.5, a0 = rnd() * 3;
        for (let k = 0; k < 4; k++) {
          const n = c * 4 + k, a = a0 + k * 1.45 + (rnd() - 0.5) * 0.4, r = 0.75 + rnd() * 0.2;
          const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = Math.atan2(x - cx, z - cz) + (rnd() - 0.5) * 0.5;
          const clip = k < 2 && c % 2 === 0 ? CLIP.talk : clips[(n * 3 + c) % 8]!;
          add(x, z, clip === CLIP.photo ? FS + (rnd() - 0.5) : h, { clip, style: [0, 1, 3, 5, 2, 9][n % 6]!, body: n % 7 === 3 ? 1 : 0 });
        }
      }
      cam = [1, 2.0, 13, 0, 0.9, -1, 28];
    },
    street: () => {
      wall = false;
      for (let k = 0; k < 34; k++) {
        const r = rnd(), body = r < 0.15 ? 1 : r < 0.22 ? 2 : 0, [a, b] = BODY_PACE[body]!, dir = k % 2 ? 1 : -1;
        const A = add((dir > 0 ? -0.4 : 0.4) + dir * -rnd() * 4.5, -22 + rnd() * 26, dir > 0 ? FS : 0, { style: [0, 1, 3, 5, 2, 9, 13][k % 7]!, body, v: a + (b - a) * rnd(), flags: k % 11 === 5 ? FLAG.phoneWalk : 0 });
        A.wrap = [-22, 4];
      }
      cam = [1.0, 1.7, 8, -0.3, 0.9, -6, 36];
    },
    hawker: () => {
      add(-2.2, 0.2, FS + 1.0, { clip: CLIP.eat, style: 4, slot: 0, ok: (l) => !l.female && !has(l, P.pack) });
      add(0.6, 0.2, FS - 1.0, { clip: CLIP.eat, style: 4, slot: 1, ok: (l) => l.female && !has(l, P.pack) });
      add(2.3, -0.8, FS - 0.5, { clip: CLIP.work, style: 12, slot: 0 });
      add(1.0, 1.6, -0.5, { clip: CLIP.queue, style: 4, slot: 0, ok: plain });
      cam = [0.2, 1.8, 6.2, 0.2, 0.8, -0.2, 34];
    },
    table: () => {
      // Diners eating, seen from the side.
      duo([0, 4], ['office_m', 'casual_f'], [0.15, 0.05]);
      cam = [0, 1.45, 3.3, 0, 0.8, 0, 36];
    },
    chat: () => {
      // Diners talking between mouthfuls.
      duo([2, 3], ['senior_m', 'tudung_f'], [0.3, 0.35]);
      cam = [0.6, 1.6, 3.2, 0, 0.8, 0, 36];
    },
    group4: () => {
      // Four around the far side of one table.
      cyl(0xc98a55, 0, 0.705, 0, 0.55, 0.055); cyl(0x2a2a2a, 0, 0, 0, 0.06, 0.705);
      const who = ['casual_f', 'office_m', 'tudung_f', 'senior_m'];
      [1, 6, 5, 7].forEach((slot, k) => {
        const a = Math.PI - 0.35 + k * 1.28, sx = Math.cos(a) * 0.85, sz = Math.sin(a) * 0.85;
        cyl(0xd8b030, sx, 0.42, sz, 0.17, 0.04); cyl(0x2a2a2a, sx, 0, sz, 0.045, 0.42);
        put(new THREE.CylinderGeometry(0.09, 0.05, 0.06, 16), 0xe8e4da, sx - Math.cos(a) * 0.5, 0.79, sz - Math.sin(a) * 0.5);
        const A = add(sx, sz, Math.atan2(Math.cos(a), Math.sin(a)), { clip: CLIP.eat, style: 4, slot, bare: true, who: who[k]!, ok: plain });
        A.at = [0.4, 0.15, 0.1, 0.6][k];
      });
      cam = [0, 1.8, 3.3, 0, 0.8, -0.2, 40];
    },
    stall: () => {
      ['casual_f', 'office_m', 'tudung_f'].forEach((who, k) => { add((k - 1) * 1.7 + 0.2, -k * 0.3, FS - 1.25, { clip: CLIP.work, style: 12, slot: k, who, ok: (l) => !l.carry && !has(l, P.pack) }).at = [0.0, 0.7, 0.05][k]; });
      cam = [0, 1.6, 5.0, 0, 0.95, 0, 38];
    },
    cook: () => {
      add(0.3, 0, FS - 1.0, { clip: CLIP.work, style: 12, slot: 1, who: 'office_m', ok: (l) => !l.carry && !has(l, P.pack) }).at = 0.7;
      cam = [0, 1.6, 2.8, 0, 1.1, 0, 36];
    },
    riders: () => {
      bench(4.4);
      const who = ['office_m', 'casual_f', 'senior_m', 'tudung_f'];
      [[CLIP.sit, 0], [CLIP.sitphone, 1], [CLIP.sit, 3], [CLIP.sit, 4]].forEach(([clip, slot], k) => add((k - 1.5) * 0.95, 0, FS, { clip: clip!, style: 1, slot: slot!, who: who[k]!, bare: true, ok: plain }));
      cam = [2.6, 1.35, 3.6, 0, 0.75, 0, 40];
    },
    'riders-side': () => {
      bench(3.4);
      const who = ['casual_f', 'office_m', 'senior_m'];
      [[CLIP.sit, 2], [CLIP.sitphone, 0], [CLIP.sit, 1]].forEach(([clip, slot], k) => add((k - 1) * 0.95, 0, FS, { clip: clip!, style: 1, slot: slot!, who: who[k]!, bare: true, ok: plain }));
      cam = [3.4, 1.3, 2.2, 0, 0.75, 0.1, 38];
    },
    'sit-cheers': () => {
      box(0x3d5a80, 0, 0, -0.05, 4, 0.45, 0.4);
      const who = ['casual_f', 'office_m', 'tudung_f'];
      ['sitCheer', 'sitCheer2', 'sitCheer2M'].forEach((name, k) => { add((k - 1) * 1.1, 0, FS + 0.2, { clip: CLIP.sitCheer, style: 7, name, bare: true, who: who[k]!, ok: plain }).at = [0.0, 0.95, 0.9][k]; });
      cam = [0, 1.3, 4.6, 0, 0.95, 0, 36];
    },
    transit: () => {
      add(-1.6, 0, FS + 0.4, { clip: CLIP.hold, style: 1, slot: 0, ok: plain });
      add(-0.5, 0, FS - 0.3, { clip: CLIP.sit, style: 1, slot: 0, ok: plain });
      add(0.5, 0, FS - 0.5, { clip: CLIP.sitphone, style: 1, slot: 1, ok: plain });
      add(1.6, 0, FS - 0.6, { clip: CLIP.phone, style: 1, slot: 1, ok: plain });
      cam = [0, 1.4, 5.4, 0, 1.0, 0, 36];
    },
    fans: () => {
      // The keenest fans, to show how a cheer moves. `stand` shows how often it happens.
      [[CLIP.cheer, 5, 3064688668], [CLIP.clap, 0, 3549749632], [CLIP.cheer, 1, 3311568295], [CLIP.cheer, 2, 4091389065], [CLIP.sitCheer, 0, 3701778060]].forEach(([clip, slot, seed], k) => add((k - 2) * 1.05, 0, FS + 0.2, { clip: clip!, style: 7, slot: slot!, seed: seed! }));
      cam = [0, 1.4, 6.2, 0, 1.05, 0, 36];
    },
    diners: () => {
      // Hawker tables laid out as at Maxwell.
      for (let r = 0; r < 3; r++) for (const side of [-1, 1]) {
        const x = side * 2.1, z = -r * 2.8 - (side > 0 ? 0.6 : 0);
        cyl(0xc98a55, x, 0.705, z, 0.55, 0.055); cyl(0x2a2a2a, x, 0, z, 0.06, 0.705);
        for (let k = 0; k < 4; k++) {
          const a = Math.PI / 4 + (k * Math.PI) / 2, sx = x + Math.cos(a) * 0.85, sz = z + Math.sin(a) * 0.85;
          cyl(0xd8b030, sx, 0.42, sz, 0.17, 0.04); cyl(0x2a2a2a, sx, 0, sz, 0.045, 0.42);
          if (k === (r + side + 4) % 4) continue;
          put(new THREE.CylinderGeometry(0.09, 0.05, 0.06, 16), 0xe8e4da, sx - Math.cos(a) * 0.5, 0.79, sz - Math.sin(a) * 0.5);
          add(sx, sz, Math.atan2(Math.cos(a), Math.sin(a)), { clip: CLIP.eat, style: 4, bare: true, body: rnd() < 0.2 ? BODY.senior : 0 });
        }
      }
      cam = [0, 1.75, 3.6, 0, 0.8, -2.5, 50];
    },
    cafe: () => {
      // Street-side tables as dressed on Smith Street: eat, drink and phone poses mixed.
      const mix = [CLIP.eat, CLIP.eat, CLIP.drink, CLIP.sitphone];
      for (let n = 0; n < 5; n++) {
        const x = (n - 2) * 2.0, z = (n % 2) * -1.8, a0 = rnd() * 3;
        cyl(0xd8d2c4, x, 0.72, z, 0.42, 0.04); cyl(0x2a2a2a, x, 0, z, 0.04, 0.72);
        for (let k = 0; k < 3; k++) {
          const a = a0 + (k * Math.PI * 2) / 3, sx = x + Math.sin(a) * 0.68, sz = z + Math.cos(a) * 0.68;
          cyl(0xb02a20, sx, 0.41, sz, 0.16, 0.04); cyl(0x8a2018, sx, 0, sz, 0.1, 0.41);
          add(sx, sz, a, { clip: mix[(n * 3 + k) % 4]!, style: [0, 1, 4, 5][(n + k) % 4]!, bare: true });
        }
      }
      cam = [0.5, 1.9, 7.5, 0, 0.75, -0.8, 42];
    },
    platform: () => {
      // Commuters waiting along platform doors, and an older walker crossing in front.
      for (let k = 0; k < 8; k++) add((k - 3.5) * 1.05 + (rnd() - 0.5) * 0.3, -1.5 - (k % 2) * 0.5, FS + (k % 2 ? -1 : 1) * (0.25 + rnd() * 0.5), { clip: k % 3 === 1 ? CLIP.phone : CLIP.wait, style: 1, body: k === 5 ? BODY.senior : 0 });
      add(-4, 0.8, -Math.PI / 2, { style: 1, body: BODY.senior, v: 1.0, ok: (l) => l.female && has(l, P.scarf) && !l.carry && l.stoop > 0.12 });
      cam = [0, 1.5, 7.5, 0, 0.95, -1, 36];
    },
    stand: () => {
      // A grandstand as karts pass: the simulation asks most of these fans to cheer.
      for (let r = 0; r < 4; r++) {
        const y = r * 0.45, z = -r * 1.1;
        box(0x8a8f96, 0, 0, z, 12, y + 0.001, 1.1); box(0x3d5a80, 0, y, z - 0.05, 12, 0.45, 0.4);
        for (let k = 0; k < 14; k++) {
          const a = add((k - 6.5) * 0.72 + (rnd() - 0.5) * 0.1, z, FS, { clip: rnd() < 0.8 ? CLIP.sitCheer : CLIP.sit, style: 7, body: rnd() < 0.1 ? BODY.child : 0 });
          buf.y[a.i] = G + y;
        }
      }
      box(0x3d5a80, 0, 0, 2.2, 11, 0.45, 0.4);
      for (let k = 0; k < 12; k++) {
        const x = (k - 5.5) * 0.85 + (rnd() - 0.5) * 0.2, z = 2.2 + rnd() * 0.05;
        if (k === 3 || k === 9) add(x, z + 0.7, FS, { clip: k === 3 ? CLIP.cheer : CLIP.clap, style: 7 });
        else add(x, z, FS, { clip: k % 4 === 1 ? CLIP.sit : CLIP.sitCheer, style: 7, bare: true });
      }
      cam = [2.5, 2.6, 11.5, 0, 1.3, -0.5, 36];
    },
  };

  const step = (dt: number) => {
    t += dt;
    for (const a of actors) {
      buf.advanceClips(a.i, dt);
      a.script?.(a, t, dt);
      const d = a.v * dt;
      buf.speed[a.i] = a.v; buf.travel[a.i] += d;
      a.x -= Math.sin(a.h) * d; a.z -= Math.cos(a.h) * d;
      if (a.wrap) {
        const [lo, hi] = a.wrap;
        if (a.z > hi) a.z -= hi - lo; else if (a.z < lo) a.z += hi - lo;
        buf.fade[a.i] = Math.min(1, Math.min(hi - a.z, a.z - lo) / 1.5);
      }
    }
  };
  let origin = [0, 0];
  const draw = (dt: number) => {
    for (const a of actors) { buf.x[a.i] = a.x * cy + a.z * sy; buf.z[a.i] = -a.x * sy + a.z * cy; buf.heading[a.i] = a.h + yaw; }
    const f = actors[follow], ox = f ? f.x - origin[0]! : 0, oz = (f ? f.z - origin[1]! : 0) - t * drift;
    const p = W(cam[0] + ox, cam[1], cam[2] + oz), q = W(cam[3] + ox, cam[4], cam[5] + oz);
    const c = ctx.camera; c.position.set(p.x, p.y, p.z); c.lookAt(q.x, q.y, q.z);
    if (c.fov !== cam[6]) { c.fov = cam[6]; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
    const game = (window as unknown as { __game?: { app: { camOverride: CameraPose | null } } }).__game;
    if (game) game.app.camOverride = { pos: p, target: q, fov: cam[6] };
    frame.dt = dt; frame.time = t;
    crowd.update(buf, frame);
  };
  const hold = (a: Actor, u: number) => {
    bank ??= bakeAnim();
    const o = new Float32Array(3), tr = crowd.debug.trackOf(buf.uid[a.i]!) as unknown as { slot: number } | null;
    const c = (a.name && bank.clips[a.name]) || clipFor(bank, CLIPS[buf.clip[a.i]!]!, buf.clip[a.i]!, a.L, 1, 0, tr?.slot ?? a.L.idle);
    let best = 0, err = 9;
    for (let x = 0; x < (c.dur * 1.2) / a.L.tempo + 2; x += 0.02) { clipRows(c, x, a.L, 0.45, o, 0); const e = Math.abs(o[0]! / c.frames - u); if (e < err) { err = e; best = x; } }
    buf.clipTime[a.i] = best;
  };
  const setup = (name: string, lod = 0) => {
    for (const c of [...props.children]) { props.remove(c); (c as THREE.Mesh).geometry.dispose(); }
    buf.count = 0; actors = []; slots = []; t = 0; rs = 11; uid = hook ? uid + 1000 : 1000; hook?.pin.clear(); follow = -1; drift = 0; wall = true;
    crowd.debug.forceLod = lod; crowd.debug.fixedIdle = !['group', 'stand', 'diners', 'platform', 'cafe'].includes(name);
    (scenes[name] ?? scenes['walk-side']!)();
    if (wall) box(0xa9a59c, 30, 0, -6, 200, 8, 0.3, 0, false);
    const f = actors[follow]; origin = f ? [f.x, f.z] : [0, 0];
    draw(2); // forget earlier tracks
    for (const [i, s] of slots) { const tr = crowd.debug.trackOf(buf.uid[i]!) as unknown as { slot: number; cache: unknown[] } | null; if (tr) { tr.slot = s; tr.cache.length = 0; } }
    for (let k = 0; k < 4; k++) draw(1 / 30);
    for (const a of actors) if (a.name) {
      bank ??= bakeAnim();
      const tr = crowd.debug.trackOf(buf.uid[a.i]!) as unknown as { cache: unknown[] } | null;
      if (tr && bank.clips[a.name]) tr.cache[buf.clip[a.i]!] = bank.clips[a.name];
    }
    for (const a of actors) if (a.at !== undefined) hold(a, a.at);
    for (let k = 0; k < 10; k++) { step(1 / 30); draw(1 / 30); }
  };

  /** Drift of each sole contact point over one stance, read back from the GPU. */
  const slide = (seconds = 4, lock = true) => {
    crowd.debug.noLock = !lock;
    const out: { gait: string; speed: number; meanMm: number; maxMm: number }[] = [];
    const rec = actors.map(() => ({ e: [] as number[], last: [null, null] as (number[] | null)[], k: [0, 0] }));
    for (let s = 0; s < seconds * 60; s++) {
      step(1 / 60); draw(1 / 60);
      actors.forEach((a, n) => {
        if (buf.clip[a.i] !== CLIP.walk) return;
        const tr = crowd.debug.trackOf(buf.uid[a.i]!); if (!tr) return;
        const g = GAITS[gaitFor(CLIP.walk, a.L)], r = rec[n]!;
        for (let k = 0; k < 2; k++) {
          const ph = ((tr.phase + k * 0.5) % 1) / g.duty, bn = k ? B.footR : B.footL;
          if (ph < 0.02 || ph > 0.96) { r.last[k] = null; continue; }
          const kind = ph < g.flat0 ? 1 : 2;
          const d = crowd.debug.probe(buf.uid[a.i]!, bn, [BIND[bn]![0], 0, kind === 1 ? HEEL_B : -BALL_F]);
          if (!d) return;
          const l = r.last[k];
          if (l && r.k[k] === kind) r.e.push(Math.hypot(d[0]! - l[0]!, d[2]! - l[2]!) * 1000); else { r.last[k] = d; r.k[k] = kind; }
        }
      });
    }
    crowd.debug.noLock = false;
    actors.forEach((a, n) => { const e = rec[n]!.e; if (e.length) out.push({ gait: gaitFor(CLIP.walk, a.L), speed: a.v, meanMm: +(e.reduce((x, y) => x + y, 0) / e.length).toFixed(2), maxMm: +Math.max(...e).toFixed(2) }); });
    return out;
  };

  setup(args.get('view') ?? 'walk-side');
  (window as unknown as Record<string, unknown>).__motion = {
    scenes: Object.keys(scenes), setup, slide,
    advance(s: number) { const n = Math.max(1, Math.round(s * 30)); for (let k = 0; k < n; k++) { step(s / n); draw(s / n); } },
    camera(c: Cam) { cam = c; draw(0); },
    /** Custom line-up: one figure per entry. */
    custom(list: { clip: string; slot?: number; x?: number; z?: number; h?: number; style?: number; body?: number; v?: number; time?: number; name?: string; who?: string }[], c: Cam) {
      scenes.custom = () => { list.forEach((o, k) => add(o.x ?? (k - (list.length - 1) / 2), o.z ?? 0, FS + (o.h ?? 0.3), { ...o, clip: (CLIP as Record<string, number>)[o.clip] ?? 0, ok: (l) => !l.carry && !(l.mask & BAGS) })); cam = c; };
      setup('custom');
    },
    /** Hold every figure at phase `u` of the clip it is playing. */
    phase(u: number) { for (const a of actors) hold(a, u); draw(0); },
    /** Hold every walker at gait phase `u`. */
    stride(u: number) {
      for (const a of actors) { const tr = crowd.debug.trackOf(buf.uid[a.i]!); if (tr) tr.phase = u; }
      crowd.debug.noLock = true; draw(0); crowd.debug.noLock = false;
    },
    /** Gait and cadence of each walker on stage. */
    cadence: () => actors.flatMap((a) => { const tr = crowd.debug.trackOf(buf.uid[a.i]!); return tr && a.v ? [{ gait: gaitFor(buf.clip[a.i]!, a.L), speed: a.v, cycleM: +tr.L.toFixed(3), stepsPerMin: Math.round((120 * a.v) / tr.L) }] : []; }),
    stats: () => crowd.debug.detail(),
  };
  return { object: root, update(f) { step(Math.min(f.dt, 1)); draw(f.dt); } };
}
