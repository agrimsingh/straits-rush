import * as THREE from 'three';
import type { CameraPose, ModuleInstance, WorldContext } from '../../../core/world-types';
import { addLight, env as renv, extendMaterial, inject } from '../../../render/lighting/shared';
import { BODY, BODY_PACE, CLIP, CLIPS, CrowdBuffer, FLAG, isLocomotion, STYLES, styleIndex, type CrowdRenderFrame } from '../shared/contract';
import { gaitFor } from './anim';
import { GAITS } from './gait';
import { createCrowdRenderer } from './index';
import { HAIR, hash32, makeLook } from './looks';
import { P } from './parts';
import type { PeopleRenderer } from './renderer';
import { B, BIND, BALL_F, HEEL_B } from './rig';

type Cam = [number, number, number, number, number, number, number];
interface Actor { i: number; cx: number; cz: number; r: number; ang: number; dir: number; pace: number; mode: number; stopT: number; walkT: number; target: number; tx: number; tz: number; lane: number; rest: number; vx: number }

export async function buildStage(ctx: WorldContext, args: URLSearchParams): Promise<ModuleInstance> {
  const G = ctx.world.groundHeight(0, 0) || 0;
  // Stage faces the sun so figures are front lit.
  const sun = ctx.services.get('render') ? renv.sunDir : ctx.env.sunDir;
  // Stage +Z (toward the default camera) points 40 degrees off the sun.
  const yaw = Math.atan2(sun.x, sun.z) + 0.7;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const W = (x: number, y: number, z: number) => ({ x: x * cy + z * sy, y: y + G, z: -x * sy + z * cy });

  const crowd = (await createCrowdRenderer(ctx, { capacity: 2048 })) as PeopleRenderer;
  const root = new THREE.Group();
  root.add(crowd.object);
  const stage = new THREE.Group(); stage.position.y = G; stage.rotation.y = yaw; root.add(stage);
  const props = new THREE.Group(); stage.add(props);

  const buf = new CrowdBuffer(2048);
  // Local positions are kept here and mapped into world each frame.
  const lx = new Float32Array(2048), lz = new Float32Array(2048), lh = new Float32Array(2048);
  let actors: Actor[] = [];
  let name = args.get('layout') ?? 'street';
  let view = args.get('cam') && !/^-?\d/.test(args.get('cam')!) ? args.get('cam')! : '';
  let t = 0, uidN = 1, seed = Number(args.get('seed') ?? 7) >>> 0;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const fixedStyle = args.has('style') ? styleIndex(args.get('style')!) : -1;
  const fixedClip = args.has('clip') ? ((CLIP as Record<string, number>)[args.get('clip')!] ?? 0) : -1;
  const nArg = args.has('n') ? Math.max(1, Math.min(2000, Number(args.get('n')))) : 0;
  const seed0 = Number(args.get('seed') ?? 7) * 1000;
  const speedArg = Number(args.get('speed') ?? 0);
  crowd.debug.forceLod = args.has('forcelod') ? Number(args.get('forcelod')) : -1;
  if (args.has('t')) t = Number(args.get('t'));
  buf.zones.push({ indoor: 1, skyVis: 0, r: 1.35, g: 1.22, b: 1.05 });
  // Same floodlight fill the race host gives spectators.
  const fl = Math.min(1, Math.max(ctx.env.night, (0.2 - ctx.env.sunDir.y) / 0.2)) * 0.5;
  buf.zones.push({ indoor: 0, skyVis: 1, r: fl, g: fl * 0.96, b: fl * 0.9 });
  const rains = () => (args.has('umbrella') ? args.get('umbrella') === '1' : ctx.env.rain > 0.1);

  // ---- simple ground
  const lit = !!ctx.services.get('materials')?.list?.()?.includes('paving');
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const g2 = cv.getContext('2d')!;
  g2.fillStyle = '#77716a'; g2.fillRect(0, 0, 512, 512);
  let gs = 3; const gr = () => ((gs = (gs * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) { const v = 128 + gr() * 22; g2.fillStyle = `rgb(${v + 8},${v + 3},${v - 4})`; g2.fillRect(c * 128 + (r % 2) * 64 + 1.5, r * 64 + 1.5, 125, 61); }
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(600 / 2.4, 600 / 2.4); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), lit ? ctx.materials.get('granite') : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
  ground.receiveShadow = true; stage.add(ground);
  const LIB: Record<string, string> = { marking: 'road-paint', bark: 'timber', plastic: 'concrete', metal: 'painted-metal' };
  const M = (n: string, color: number, o: object = {}) => n === 'foliage' ? new THREE.MeshStandardMaterial({ color, roughness: 0.9 }) : lit ? ctx.materials.get(LIB[n] ?? n, n === 'concrete' || n === 'plaster' || n === 'marking' ? { color } : {}) : ctx.materials.get(n, { color, ...o });
  const roomMat = (color: number, k = 1) => extendMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.8 }), { id: `stage-room-${k}`, apply(s) {
    s.fragmentShader = inject(s.fragmentShader, 'lights_fragment_begin', `#ifdef SR_LIT\nsrIndoorMix=1.0;srSkyVis=0.0;srWetMask=0.0;srLocalIrradiance=vec3(1.6,1.45,1.25)*${k.toFixed(2)}*(0.8+0.25*max(0.0,(transpose(mat3(viewMatrix))*normal).y));\n#else\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(0.5,0.46,0.4);\n#endif`, 'before');
  } });
  let inRoom = false;
  const box = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); o.rotation.y = ry; o.castShadow = !inRoom; o.receiveShadow = true; props.add(o); return o;
  };

  const bag_ = (l: ReturnType<typeof makeLook>) => !!(l.mask & ((1 << P.pack) | (1 << P.bag) | (1 << P.tote)));
  const add = (x: number, z: number, h: number, o: { clip?: number; style?: number; body?: number; seed?: number; flags?: number } = {}) => {
    const k = buf.count;
    const i = buf.add(uidN++, o.seed ?? hash32(seed0 + k * 977 + 13));
    lx[i] = x; lz[i] = z; lh[i] = h; buf.y[i] = G;
    buf.style[i] = fixedStyle >= 0 ? fixedStyle : (o.style ?? 0);
    buf.body[i] = o.body ?? 0; buf.flags[i] = o.flags ?? 0;
    buf.setClip(i, fixedClip >= 0 && name !== 'poses' ? fixedClip : (o.clip ?? 0), true);
    buf.clipTime[i] = rnd() * 10;
    if (name === 'stand') buf.zone[i] = 2;
    if (inRoom) { buf.zone[i] = 1; buf.flags[i] |= FLAG.close | FLAG.sheltered; }
    return i;
  };
  const randBody = () => { const r = rnd(); return r < 0.12 ? BODY.senior : r < 0.2 ? BODY.child : r < 0.25 ? BODY.kit : BODY.adult; };
  const actor = (i: number, o: Partial<Actor>): Actor => {
    const [a, b] = BODY_PACE[buf.body[i]!]!;
    const A: Actor = { i, cx: lx[i]!, cz: lz[i]!, r: 0, ang: 0, dir: 1, pace: a + (b - a) * rnd(), mode: 0, stopT: 0, walkT: rnd() * 12, target: 0, tx: 0, tz: 0, lane: 0, rest: 0, vx: 0, ...o };
    actors.push(A); return A;
  };
  const wood = () => (inRoom ? roomMat(0x7a5c44) : M('wood', 0x8a6a4c));
  const furnish = (i: number) => {
    const c = buf.clip[i]!, h = lh[i]!;
    // forward and right in stage space
    const at = (f: number, r: number): [number, number] => [lx[i]! - Math.sin(h) * f + Math.cos(h) * r, lz[i]! - Math.cos(h) * f - Math.sin(h) * r];
    const put = (m: THREE.Material, f: number, r: number, y: number, w: number, hh: number, d: number) => { const [x, z] = at(f, r); box(m, x, y, z, w, hh, d, h); };
    if (c === CLIP.sit || c === CLIP.sitCheer || c === CLIP.eat || c === CLIP.drink || c === CLIP.sitphone) put(wood(), -0.05, 0, 0, 0.7, buf.seat[i]!, 0.42);
    if (c === CLIP.eat) { put(wood(), 0.72, 0, 0.71, 0.9, 0.04, 0.72); put(wood(), 0.72, 0, 0, 0.1, 0.71, 0.1); put(M('plastic', 0xdddddd), 0.52, 0, 0.75, 0.22, 0.02, 0.22); }
    if (c === CLIP.lean) put(M('plaster', 0xa8a092), -0.37, 0, 0, 1.4, 2.3, 0.2);
    if (c === CLIP.work) put(M('metal', 0x8a8c8e, { metalness: 0.3, roughness: 0.5 }), 0.7, 0, 0, 1.1, 0.88, 0.6);
    if (c === CLIP.browse) put(wood(), 0.85, 0, 0, 1.2, 1.8, 0.3);
    if (c === CLIP.hold) { const L = makeLook(buf.seed[i]!, buf.style[i]!, buf.body[i]!); put(M('metal', 0x999999, { metalness: 0.4 }), 0.08 * L.scale, 0, 1.93 * L.scale, 1.6, 0.03, 0.03); }
  };
  const ramp = (i: number) => { buf.y[i] = G + 0.3; const rp = box(M('concrete', 0x99948a), lx[i]!, 0, lz[i]!, 0.9, 0.05, 1.3, lh[i]); rp.position.y = 0.275; rp.rotation.order = 'YXZ'; rp.rotation.x = Math.atan(buf.slope[i]!); };
  // Pick a seed whose look satisfies a predicate (lineups only).
  const find = (style: number, body: number, ok: (l: ReturnType<typeof makeLook>) => boolean, skip = 0) => {
    let s = hash32(seed0 + skip * 131 + style);
    for (let k = 0; k < 20000; k++, s = hash32(s + 1)) { const l = makeLook(s, style, body); if (ok(l) && skip-- <= 0) return s; }
    return s;
  };

  const FS = Math.PI; // face the default camera (+Z)
  let follow = -1;
  let cams: Record<string, Cam> = {};
  let lamps: (() => void)[] = [];

  const build = () => {
    frame.budget = 1; buf.count = 0; actors = []; follow = -1; seed = Number(args.get('seed') ?? 7) >>> 0 || 1;
    for (const c of [...props.children]) { props.remove(c); (c as THREE.Mesh).geometry.dispose(); }
    lamps.forEach((f) => f()); lamps = [];
    inRoom = name === 'room';
    ctx.setEnv({ indoor: inRoom ? 1 : 0 });
    ground.visible = !inRoom;
    const um = rains();
    if (name === 'lineup') {
      const n = nArg || 10;
      type Lk = ReturnType<typeof makeLook>;
      const bag = (l: Lk) => !!(l.mask & ((1 << P.pack) | (1 << P.bag) | (1 << P.tote)));
      const want: [number, number, (l: Lk) => boolean, number][] = [
        [2, 0, (l) => !l.female && l.outfit === 'office' && !bag(l) && l.idle === 7 && Math.abs(l.girth) < 0.4, 0.35],
        [4, 1, (l) => l.female && l.outfit === 'senior' && !bag(l) && l.idle === 3, -0.3],
        [1, 0, (l) => l.female && l.outfit === 'modest' && !bag(l) && l.idle % 5 === 1, 0.15],
        [9, 0, (l) => l.female && l.outfit === 'tee' && !bag(l) && l.idle === 0 && l.hairLen > 0.6 && !(l.mask & (1 << P.crown)), 0.5],
        [9, 2, (l) => !bag(l) && l.outfit === 'child' && l.idle === 0, -0.4],
        [10, 1, (l) => !l.female && !bag(l) && l.hairVol > 0.4 && l.idle === 1, -0.2],
        [5, 0, (l) => l.outfit === 'dress' && !!(l.mask & (1 << P.tote)) && l.idle % 2 === 1, -0.35],
        [0, 0, (l) => l.group === 'in' && !l.female && !bag(l) && l.skirtLen === 0 && l.idle === 2 && l.girth > 0.7, 0.2],
        [3, 0, (l) => !l.female && l.legs < 0.5 && !!(l.mask & (1 << P.pack)) && l.idle % 2 === 0, -0.5],
        [11, 3, (l) => l.female && l.idle === 6, -0.25],
      ];
      for (let k = 0; k < n; k++) {
        const w = want[k % want.length]!, x = (k - (n - 1) / 2) * 0.9 - (k === 4 && fixedStyle < 0 ? 0.2 : 0);
        const rand = fixedStyle < 0 && args.has('rand');
        // Uncurated seeds drawn across the city's styles and ages.
        const MIXED: [number, number][] = [[0, 0], [3, 0], [9, 0], [9, 2], [1, 0], [10, 1], [0, 0], [12, 0], [5, 0], [4, 1], [11, 3], [0, 0]];
        const mx = MIXED[k % MIXED.length]!;
        const st = fixedStyle >= 0 ? fixedStyle : rand ? mx[0] : w[0];
        const s = fixedStyle >= 0 || rand ? undefined : find(st, w[1], w[2]);
        const i = add(x, (rnd() - 0.5) * 0.5, FS + (fixedStyle >= 0 || rand ? (rnd() - 0.5) * 0.6 : w[3]), { style: st, body: fixedStyle >= 0 ? (k % 6 === 5 ? 1 : 0) : rand ? mx[1] : w[1], seed: s, flags: um && k % 3 === 0 ? FLAG.umbrella : rand && k % 6 === 4 ? FLAG.phoneWalk : 0 });
        furnish(i);
      }
      const span = n * 0.9;
      box(M('plaster', 0xb7b0a3), 0, 0, -3, 60, 5, 0.3);
      cams = { front: [0, 1.3, span + 0.4, 0, 0.95, 0, 32], quarter: [span * 0.45, 1.5, span * 0.8, 0, 0.9, 0, 34], close: [-1.9, 1.4, 3.6, -1.9, 1.05, 0, 40], face: [0.47, 1.6, 1.0, 0.47, 1.55, 0, 30] };
    } else if (name === 'single') {
      const i = add(0, 0, FS + Number(args.get('rot') ?? 0), { body: Number(args.get('body') ?? 0), seed: hash32(seed0), flags: um ? FLAG.umbrella : 0 });
      if (isLocomotion(buf.clip[i]!)) { actor(i, { mode: 3, pace: speedArg || 1.3 }); buf.speed[i] = speedArg || 1.3; if (args.has('phase')) buf.travel[i] = Number(args.get('phase')); }
      furnish(i);
      cams = { front: [0, 1.1, 4.5, 0, 0.9, 0, 30], face: [0, 1.6, 1.1, 0, 1.56, 0, 30], bust: [0.5, 1.5, 1.6, 0, 1.35, 0, 35] };
    } else if (name === 'styles') {
      STYLES.forEach((_s, r) => { for (let k = 0; k < 6; k++) { add((r % 7) * 5.2 - 15.6 + k * 0.75, -Math.floor(r / 7) * 5, FS, { style: r, body: r === 11 ? 3 : r === 10 ? 1 : r === 9 && k % 2 ? 2 : 0 }); } });
      cams = { front: [0, 9, 17, 0, 0, -3, 62], left: [-8, 3, 10, -8, 0.8, -2.5, 55], right: [8, 3, 10, 8, 0.8, -2.5, 55] };
    } else if (name === 'motion') {
      // Two walkers side by side at different speeds; camera tracks along.
      const v1 = speedArg || 1.0, v2 = v1 * 1.4;
      const clip = fixedClip >= 0 ? fixedClip : CLIP.walk;
      for (let k = 0; k < (nArg || 2); k++) {
        const i = add(k ? -1.9 : 0.4, -k * 2.2, -Math.PI / 2, { clip, style: 1, body: k === 1 && clip === CLIP.run ? 3 : 0, seed: find(1, 0, (l) => l.skirtLen === 0 && !l.carry && !(l.mask & ((1 << P.pack) | (1 << P.tote))) && l.gait === k % 2 && l.stoop < 0.02 && (k ? l.female && (l.bottom >> 16) > 0x50 : !l.female)) });
        const v = k ? v2 : v1; actor(i, { mode: 1, pace: v }); buf.speed[i] = v;
      }
      // Distance ticks every 0.5 m make sliding obvious.
      const tick = M('marking', 0xe0dccf, { roughness: 0.8 });
      for (let x = -60; x < 200; x += 0.5) box(tick, x, 0, 0.7, 0.03, 0.004, x % 2 === 0 ? 0.5 : 0.25).castShadow = false;
      for (let x = -60; x < 200; x += 6) box(M('concrete', 0xa09a90), x, 0, -6, 0.5, 3, 0.5);
      box(M('plaster', 0x8f968f), 60, 0, -7, 400, 4, 0.3);
      follow = 0;
      cams = { side: [0, 1.5, 6.0, 0, 0.85, -1.1, 32], low: [0, 0.4, 3.5, 0, 0.35, 0, 30], quarter: [3.5, 1.5, 4.5, 0, 0.9, 0, 36], ahead: [6, 1.3, 0.5, 0, 0.9, -0.8, 34], mid: [9, 1.8, 12, 0, 0.9, -1, 50] };
    } else if (name === 'stand') {
      // A grandstand seen from track level at 12-60 m.
      const n = nArg || 500, st = fixedStyle >= 0 ? fixedStyle : styleIndex('spectator'), per = 80;
      const rows = Math.ceil(n / per), stone = M('concrete', 0x8c8f94);
      for (let r = 0; r < rows; r++) box(stone, 0, -0.1, -r * 0.85, per * 0.62 + 2, 0.1 + r * 0.4 + 0.01, 0.85);
      for (let k = 0; k < n; k++) {
        const r = Math.floor(k / per), c = k % per, up = rnd() < 0.22;
        const i = add((c - per / 2) * 0.62 + (rnd() - 0.5) * 0.12, -r * 0.85 + 0.1 + (up ? 0.25 : 0), FS + (rnd() - 0.5) * 0.2, { style: st, clip: up ? (rnd() < 0.7 ? CLIP.cheer : CLIP.clap) : CLIP.sit, body: rnd() < 0.1 ? 2 : rnd() < 0.1 ? 1 : 0, flags: FLAG.noShadow });
        buf.y[i] = G + r * 0.4; buf.seat[i] = 0.42;
      }
      for (let k = 0; k < Math.min(30, n / 10); k++) add(4 - k * 0.9 - rnd(), 3 + (k % 2) * 0.8, FS + (rnd() - 0.5) * 0.3, { style: st, clip: k % 3 ? CLIP.cheer : CLIP.clap });
      box(M('concrete', 0xb9b9b6), -8, 0, 4.6, 34, 0.8, 0.3);
      box(stone, 0, 0, -rows * 0.85 - 0.5, per * 0.62 + 2, rows * 0.4 + 4, 0.5);
      cams = { front: [-14, 3.4, 20, -4, 1.6, -2, 34], near: [-4, 2.2, 13, -4, 1.5, 0, 42], far: [-30, 2.4, 50, 5, 1.5, 0, 50], pass: [-36, 2.8, 18, -22, 1.6, -2, 45] };
      frame.budget = Number(args.get('budget') ?? 0.9);
    } else if (name === 'idle') {
      // Standing groups for judging idle motion.
      const list = [CLIP.stand, CLIP.look, CLIP.talk, CLIP.talk, CLIP.wait, CLIP.stand, CLIP.look, CLIP.stand];
      list.forEach((c, k) => {
        const x = (k - 3.5) * 1.05, turn = k === 2 ? 1.1 : k === 3 ? -1.1 : (rnd() - 0.5) * 0.8;
        const st = [0, 3, 1, 0, 5, 0, 3, 2][k]!, body = k === 5 ? 1 : 0;
        add(x, k % 2 ? -0.5 : 0, FS + turn, { clip: c, style: st, body, seed: find(st, body, (l) => !l.carry, k) });
      });
      box(M('plaster', 0xb7b0a3), 0, 0, -4, 40, 5, 0.3);
      cams = { front: [0, 1.4, 8.5, 0, 0.95, 0, 34], mid: [0, 1.8, 15, 0, 0.95, 0, 50] };
    } else if (name === 'poses1') {
      cams = { front: [0, 1.35, 4.9, 0, 1.0, 0, 30] };
      box(M('plaster', 0xa9a59c), 0, 0, -4, 30, 6, 0.3);
    } else if (name === 'poses') {
      const list = fixedClip >= 0 ? [fixedClip] : CLIPS.map((_c, k) => k);
      const cols = Math.min(9, list.length);
      list.forEach((c, k) => {
        const col = k % cols, row = Math.floor(k / cols);
        const st = c === CLIP.pray || c === CLIP.kneel ? 6 : c === CLIP.cheer || c === CLIP.clap ? 7 : c === CLIP.work ? 12 : c === CLIP.photo || c === CLIP.selfie ? 3 : 0;
        const body = c === CLIP.run ? 3 : 0;
        const i = add((col - (cols - 1) / 2) * 1.6 + (row % 2) * 0.8, -row * 4.5, FS + 0.55, { clip: c, style: st, body, seed: find(st, body, (l) => !l.carry && l.idle === 0) });
        if (isLocomotion(c)) { const v = c === CLIP.run ? 2.8 : c >= 3 ? 0.6 : 1.3; actor(i, { mode: 3, pace: v }); buf.speed[i] = v; if (c >= CLIP.stairsUp) { buf.slope[i] = c === CLIP.stairsUp ? 0.5 : -0.5; ramp(i); } }
        if (c === CLIP.sidestep) actor(i, { mode: 4 });
        furnish(i);
      });
      cams = { front: [0, 7.5, 10.5, 0, 0.3, -4.5, 42], row0: [0, 1.6, 11, 0, 0.9, 0, 40], row1: [0, 4.5, 7, 0, 0.9, -4.5, 40], close: [0.6, 1.3, 3.5, 0, 0.85, 0, 34] };
    } else if (name === 'room') {
      const wm = roomMat(0xcfc6b8), fm = roomMat(0x8a8074);
      box(fm, 0, -0.2, 0, 14, 0.2, 12); box(wm, 0, 0, -4, 14, 3.4, 0.2); box(wm, -6, 0, 0, 0.2, 3.4, 12); box(wm, 6, 0, 0, 0.2, 3.4, 12); box(wm, 0, 0, 6, 14, 3.4, 0.2); box(roomMat(0xd8d4cc), 0, 3.2, 1, 14, 0.2, 12);
      const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.4) });
      for (let x = -3; x <= 3; x += 3) for (const z of [-2, 1.5]) { box(lamp, x, 3.17, z, 1.2, 0.03, 0.4); lamps.push(addLight({ position: W(x, 2.9, z), preset: 'interior', mode: 'always' })); }
      furnish(add(-1.9, -1.6, FS + 1.3, { clip: CLIP.eat, style: 4 }));
      furnish(add(-0.45, -1.8, FS - 1.75, { clip: CLIP.eat, style: 4, body: 1 }));
      add(1.0, -0.6, FS - 0.9, { clip: CLIP.talk, style: 1, seed: find(1, 0, (l) => l.female && !l.carry) });
      add(0.25, -0.1, FS + 2.2, { clip: CLIP.talk, style: 2, seed: find(2, 0, (l) => !l.female && !l.carry) });
      add(2.6, -2.5, FS - 0.3, { clip: CLIP.phone, style: 5 });
      furnish(add(3.6, -3.62, FS, { clip: CLIP.lean, style: 0 }));
      add(-0.6, -3.2, FS + 0.3, { clip: CLIP.look, style: 2, seed: find(2, 0, (l) => l.outfit === 'modestOffice' && !bag_(l)) });
      cams = { front: [1.2, 1.6, 1.9, 0.55, 1.3, -0.5, 45], wide: [4.5, 1.7, 4.5, 0, 1.0, -1.5, 60] };
    } else {
      // street / stress: a promenade running along Z with a plaza in the middle.
      const stress = name === 'stress';
      const n = nArg || (stress ? 600 : 150);
      const half = stress ? 14 : 6, len = stress ? 70 : 45;
      box(M('grass', 0x56703a), half + 7, 0, -10, 12, 0.12, 200);
      box(M('concrete', 0xb0aaa0), half + 1, 0, -10, 0.3, 0.16, 200);
      box(M('asphalt', 0x55565a), -half - 6, 0.005, -10, 9, 0.01, 200).castShadow = false;
      box(M('concrete', 0xb5b0a6), -half - 1.4, 0, -10, 0.3, 0.1, 200);
      for (let z = 40; z > -110; z -= 6) box(M('marking', 0xdedad0), -half - 6, 0.016, z, 0.12, 0.005, 3).castShadow = false;
      const lampM = ctx.materials.get('emissive', { color: 0xffd9a0, emissive: 0xffd9a0, emissiveIntensity: ctx.env.night > 0.5 ? 3 : 0, mode: 'night' });
      if (!stress) {
        for (let z = 30; z > -100; z -= 12) {
          box(M('plaster', rnd() < 0.5 ? 0xc9b9a0 : 0xb9b6ae), half + 18, 0, z, 8, 8 + rnd() * 10, 11.5);
          const tr = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), M('foliage', 0x45663a)); tr.position.set(half + 5, 5.5, z + 4); tr.scale.y = 0.7; tr.castShadow = true; props.add(tr);
          box(M('bark', 0x5a4a3a), half + 5, 0, z + 4, 0.35, 5, 0.35);
          box(M('metal', 0x555555, { metalness: 0.2 }), half + 0.6, 0, z, 0.12, 5, 0.12);
          box(lampM,  half + 0.2, 5, z, 0.8, 0.12, 0.3);
          lamps.push(addLight({ position: W(half, 4.8, z), preset: 'street' })); box(M('metal', 0x555555, { metalness: 0.2 }), -half - 1.0, 0, z - 6, 0.12, 5, 0.12); box(lampM, -half - 0.6, 5, z - 6, 0.8, 0.12, 0.3);
          lamps.push(addLight({ position: W(-half - 0.4, 4.8, z - 6), preset: 'street' }));
        }
        for (let z = 16; z > -60; z -= 14) box(wood(), half + 0.2, 0, z - 4, 0.45, 0.45, 1.8);
      }
      let k = 0, benches = 0;
      // Standing groups keep to the plaza edge so through-walkers pass them.
      const spots: [number, number][] = [];
      const spot = (): [number, number] => { const j = spots.length, s: [number, number] = [half - 1.4 - (j % 2) * 0.4 + (rnd() - 0.5) * 0.3, 9 - j * 3.6 - rnd()]; spots.push(s); return s; };
      const wk = half - 0.5;
      const styles = [0, 0, 1, 3, 5, 9, 2, 13];
      while (k < n) {
        const r = rnd(), st = styles[Math.floor(rnd() * styles.length)]!;
        const fl = um && rnd() < 0.8 ? FLAG.umbrella : rnd() < 0.1 ? FLAG.phoneWalk : 0;
        const bench = !stress && r < 0.07 && benches < 10;
        if (bench) {
          const z = 11.5 - 14 * (benches >> 1) + (benches & 1) * 0.9; benches++;
          add(half + 0.2, z, Math.PI / 2, { clip: rnd() < 0.5 ? CLIP.sitphone : CLIP.sit, body: rnd() < 0.4 ? 1 : 0, style: st }); k++;
        } else if (!stress && r < 0.22 && k + 2 <= n && spots.length < 14) {
          const [cx, cz] = spot();
          for (let j = 0; j < 2; j++) add(cx + (j ? 0.45 : -0.45), cz + (rnd() - 0.5) * 0.3, FS + (j ? -1.5 : 1.5), { clip: CLIP.talk, style: st, flags: um ? fl : 0 });
          k += 2;
        } else if (!stress && r < 0.36) {
          const z = 4 - rnd() * 36, x = (rnd() * 2 - 1) * (half - 1.5);
          actor(add(x, z, rnd() * 6.28 - 3.14, { clip: CLIP.walk, style: st, body: randBody() === 2 ? 0 : randBody(), flags: fl }), { mode: 2, lane: half - 0.8 });
          k++;
        } else {
          const dir = rnd() < 0.5 ? 1 : -1, body = st === 9 ? 0 : randBody();
          const x = stress ? (rnd() * 2 - 1) * wk : -6.2 + rnd() * 8.6, z = (stress ? 20 : 24) - rnd() * (len + 20);
          const group = rnd() < 0.3 ? 2 : 1;
          const run = body === BODY.kit && rnd() < 0.7;
          const A = actor(add(x, z, dir > 0 ? FS : 0, { clip: run ? CLIP.run : CLIP.walk, style: st, body: body === 2 ? 0 : body, flags: fl }), { mode: 5, dir, r: len });
          if (run) A.pace = 2.5 + rnd() * 0.8;
          buf.speed[A.i] = A.pace; buf.travel[A.i] = rnd() * 20; k++;
          if (group === 2 && k < n && !run) {
            const C = actor(add(x + 0.65, z + 0.1, dir > 0 ? FS : 0, { clip: CLIP.walk, style: st, body: st === 9 ? 2 : body === 1 ? 1 : 0, flags: um && rnd() < 0.5 ? FLAG.umbrella : 0 }), { mode: 5, dir, r: len, pace: A.pace });
            buf.speed[C.i] = C.pace; buf.lookYaw[C.i] = 0; buf.travel[C.i] = rnd() * 20; k++;
          }
        }
      }
      cams = stress
        ? { front: [0, 3.2, 24, 0, 1, -10, 60], eye: [2, 1.7, 18, 0, 1.2, -20, 60], high: [20, 25, 30, 0, 0, -25, 60] }
        : { front: [-1.8, 3.0, 19, 0.5, 0.6, 0, 55], high: [-8, 7, 20, 1, 0.5, -8, 55], back: [3, 1.7, -30, -1, 1.1, 0, 55], side: [-11, 2.2, 0, 2, 1, -4, 55] };
    }
  };

  const step = (dt: number) => {
    t += dt;
    for (let i = 0; i < buf.count; i++) buf.advanceClips(i, dt);
    for (const A of actors) {
      const i = A.i;
      if (A.mode === 4) { if (buf.clipTime[i]! > 1.4) buf.setClip(i, CLIP.sidestep, true); continue; }
      let v = buf.speed[i]!;
      if (A.mode === 2) {
        if (A.stopT > 0) {
          A.stopT -= dt;
          if (A.stopT <= 0) { A.tx = (rnd() * 2 - 1) * A.lane; A.tz = Math.max(-35, Math.min(6, A.cz + (rnd() - 0.5) * 16)); A.walkT = 1; buf.setClip(i, CLIP.walk); }
        } else {
          if (A.walkT !== 1) { A.tx = (rnd() * 2 - 1) * A.lane; A.tz = Math.max(-35, Math.min(6, A.cz + (rnd() - 0.5) * 16)); A.walkT = 1; }
          if (A.walkT === 1 && A.rest === 0) { lh[i] = Math.atan2(lx[i]! - A.tx, lz[i]! - A.tz); A.rest = 1; }
          const dx = A.tx - lx[i]!, dz = A.tz - lz[i]!, d = Math.hypot(dx, dz);
          let dh = Math.atan2(-dx, -dz) - lh[i]!; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          const turn = Math.max(-2.5, Math.min(2.5, dh * 3));
          lh[i] += turn * dt; buf.turn[i] = turn;
          const tv = d < 1.2 ? A.pace * Math.max(0.3, d / 1.2) : A.pace * (Math.abs(dh) > 1.0 ? 0.25 : 1);
          v += Math.max(-2.5 * dt, Math.min(2.0 * dt, tv - v));
          if (d < 0.35) { v = 0; A.stopT = 2 + rnd() * 5; buf.turn[i] = 0; buf.setClip(i, [CLIP.stand, CLIP.phone, CLIP.look, CLIP.wait, CLIP.photo][Math.floor(rnd() * 5)]!); }
        }
        buf.speed[i] = v;
      }
      const dd = v * dt;
      buf.travel[i] += dd;
      if (A.mode !== 3) { lx[i] -= Math.sin(lh[i]!) * dd; lz[i] -= Math.cos(lh[i]!) * dd; }
      if (A.mode === 5) {
        const end = name === 'stress' ? 21 : 25;
        const span = end + A.r;
        if (lz[i]! > end) lz[i] -= span; else if (lz[i]! < -A.r) lz[i] += span;
        buf.fade[i] = Math.min(1, Math.max(0, Math.min(end - lz[i]!, lz[i]! + A.r) / 2));
      }
    }
  };

  const frame: CrowdRenderFrame = { time: 0, dt: 0, camera: ctx.camera, budget: 1, rain: 0, indoor: 0 };
  let drift = args.get('drift') === '1';
  const pan = Number(args.get('pan') ?? 0);
  const applyCam = () => {
    if (args.get('cam') && /^-?\d/.test(args.get('cam')!) && !forced) return;
    const c = cams[view] ?? cams.front ?? Object.values(cams)[0]!;
    let ox = 0, oz = 0;
    if (follow >= 0) ox = actors.length > 1 ? (lx[0]! + lx[1]!) / 2 : lx[0]!;
    if (drift) oz = -t * 0.8;
    ox += t * pan;
    const p = W(c[0] + ox, c[1], c[2] + oz), q = W(c[3] + ox, c[4], c[5] + oz);
    const cam = ctx.camera;
    if (forced || follow >= 0 || drift || pan || !placed) {
      const pose: CameraPose = { pos: p, target: q, fov: c[6] };
      const game = (window as unknown as { __game?: { app: { camOverride: CameraPose | null } } }).__game;
      cam.position.set(p.x, p.y, p.z); cam.lookAt(q.x, q.y, q.z);
      if (cam.fov !== c[6]) { cam.fov = c[6]; cam.updateProjectionMatrix(); }
      if (game && (forced || follow >= 0 || drift || pan || args.has('lock'))) game.app.camOverride = pose;
      else if (game) setTimeout(() => { const ctl = (game.app as unknown as { controls?: { target: THREE.Vector3; update(): void } }).controls; if (ctl) { ctl.target.set(q.x, q.y, q.z); ctl.update(); } }, 0);
      placed = true;
    }
  };
  let forced = false, placed = false;
  const draw = (dt: number) => {
    for (let i = 0; i < buf.count; i++) { const x = lx[i]!, z = lz[i]!; buf.x[i] = x * cy + z * sy; buf.z[i] = -x * sy + z * cy; buf.heading[i] = lh[i]! + yaw; }
    applyCam();
    frame.dt = dt; frame.time = t; frame.rain = ctx.env.rain; frame.indoor = inRoom ? 1 : 0;
    crowd.update(buf, frame);
  };
  const setup = (n: string) => { name = n; crowd.debug.fixedIdle = n === 'poses1' || n === 'poses'; t = Number(args.get('t') ?? 0); build(); const pre = name === 'street' ? 6 : 0; for (let k = 0; k < pre * 20; k++) step(0.05); t = 0; };

  /** Measures stance drift of the sole contact points as solved on the GPU. */
  const measureSlide = (seconds = 4) => {
    const res: { speed: number; meanMm: number; maxMm: number; samples: number }[] = [];
    const out = new Map<number, { errs: number[]; last: (THREE.Vector3 | null)[]; lk: number[] }>();
    const v = new THREE.Vector3();
    draw(0); const dts = 1 / 60;
    for (let s = 0; s < seconds * 60; s++) {
      step(dts); draw(dts);
      for (const A of actors) {
        if (A.mode !== 1) continue;
        const uid = buf.uid[A.i]!, tr = crowd.debug.trackOf(uid);
        if (!tr) continue;
        const L = makeLook(buf.seed[A.i]!, buf.style[A.i]!, buf.body[A.i]!), g = GAITS[gaitFor(buf.clip[A.i]!, L)];
        let o = out.get(uid); if (!o) out.set(uid, (o = { errs: [], last: [null, null], lk: [0, 0] }));
        for (let f = 0; f < 2; f++) {
          const ph = ((tr.phase + f * 0.5) % 1) / g.duty;
          const bn = f ? B.footR : B.footL;
          if (ph < 0.02 || ph > 0.96) { o.last[f] = null; continue; }
          const bnd = BIND[bn]!;
          const kind = ph < g.flat0 ? 1 : 2;
          const d = crowd.debug.probe(uid, bn, [bnd[0], 0, kind === 1 ? HEEL_B : -BALL_F]);
          if (!d) break;
          v.set(d[0]!, d[1]!, d[2]!);
          const last = o.last[f];
          if (last && o.lk[f] === kind) { o.errs.push(Math.hypot(v.x - last.x, v.z - last.z) * 1000); }
          else { o.last[f] = v.clone(); o.lk[f] = kind; }
        }
      }
    }
    for (const A of actors) { const o = out.get(buf.uid[A.i]!); if (o?.errs.length) res.push({ speed: A.pace, meanMm: +(o.errs.reduce((a, b) => a + b, 0) / o.errs.length).toFixed(2), maxMm: +Math.max(...o.errs).toFixed(2), samples: o.errs.length }); }
    return res;
  };

  /** CPU cost of update() and GPU cost of drawing the crowd alone, shadows off, into a 1280x720 half-float target. */
  const bench = (frames = 40, rounds = 7) => {
    const R = ctx.renderer;
    for (let k = 0; k < 60; k++) { step(1 / 60); draw(1 / 60); }
    const c0 = performance.now();
    for (let k = 0; k < 300; k++) { frame.dt = 1 / 60; frame.time += 1 / 60; crowd.update(buf, frame); }
    const cpu = (performance.now() - c0) / 300;
    const rt = new THREE.WebGLRenderTarget(1280, 720, { type: THREE.HalfFloatType });
    const hp = new Uint16Array(4);
    const wasVis = stage.visible; stage.visible = false;
    const sh = crowd.object.getObjectByName('people-shadow')!; const wasCast = sh.castShadow; sh.castShadow = false;
    const bg = ctx.scene.background; ctx.scene.background = null;
    const run = (on: boolean) => {
      crowd.object.visible = on; R.setRenderTarget(rt); R.readRenderTargetPixels(rt, 0, 0, 1, 1, hp);
      const s = performance.now();
      for (let k = 0; k < frames; k++) R.render(ctx.scene, ctx.camera);
      R.readRenderTargetPixels(rt, 0, 0, 1, 1, hp); R.setRenderTarget(null);
      return (performance.now() - s) / frames;
    };
    for (let k = 0; k < 3; k++) { run(true); run(false); }
    const on: number[] = [], off: number[] = [];
    for (let r = 0; r < rounds; r++) { off.push(run(false)); on.push(run(true)); }
    ctx.scene.background = bg; crowd.object.visible = true; sh.castShadow = wasCast; stage.visible = wasVis; rt.dispose();
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
    const st = crowd.stats();
    return { ...st, perLod: [...st.perLod], cpuMs: +cpu.toFixed(3), gpuMs: +(med(on) - med(off)).toFixed(3), gpuOnMs: +med(on).toFixed(3), gpuOffMs: +med(off).toFixed(3), gpuMB: +crowd.debug.detail().gpuMB!.toFixed(1) };
  };

  setup(name);
  (window as unknown as Record<string, unknown>).__crowdPeople = {
    stats: () => ({ ...crowd.stats(), ...crowd.debug.detail(), layout: name, count: buf.count, lodTris: (crowd.object.children as THREE.Mesh[]).slice(0, 4).map((m) => m.geometry.index!.count / 3) }),
    view(v: string | Cam) { forced = true; if (Array.isArray(v)) { cams.custom = v; view = 'custom'; } else view = v; draw(0); (window as any).__game?.render(2); },
    layout(n: string, opts: Record<string, string> = {}) { for (const [k, v] of Object.entries(opts)) args.set(k, v); drift = opts.drift === '1'; setup(n); view = ''; forced = true; draw(0); (window as any).__game?.render(2); },
    advance(s: number) { const n = Math.ceil(s * 30); for (let k = 0; k < n; k++) step(s / n); draw(1 / 30); },
    forceLod(l: number) { crowd.debug.forceLod = l; },
    /** One figure in a given clip with its furniture, for contact sheets. */
    pose(cl: string) {
      const c = (CLIP as Record<string, number>)[cl] ?? 0;
      setup('poses1');
      const st = c === CLIP.pray || c === CLIP.kneel ? 6 : c === CLIP.cheer || c === CLIP.clap || c >= CLIP.sitCheer ? 7 : c === CLIP.work ? 12 : c === CLIP.photo || c === CLIP.selfie ? 3 : c % 3 === 0 ? 1 : 0;
      const body = c === CLIP.run ? 3 : 0;
      const i = add(0, 0, FS + (c === CLIP.browse || c === CLIP.work || c === CLIP.eat ? 1.7 : isLocomotion(c) || c === CLIP.lean ? 1.05 : 0.6), { clip: c, style: st, body, seed: find(st, body, (l) => !l.carry && l.gait === 0 && Math.abs(l.scale - 0.97) < 0.06 && !(l.mask & (1 << P.tote)) && (cl !== 'talk' || l.idle === 0) && (cl !== 'wait' || l.idle === 0) && (cl !== 'look' || l.idle === 0) && (cl !== 'queue' || l.idle !== 3) && (c < CLIP.sitCheer || l.idle === 0), c % 4) });
      buf.setClip(i, c, true);
      const L = makeLook(buf.seed[i]!, buf.style[i]!, buf.body[i]!);
      const peak: Record<string, [number, number]> = { eat: [5, 0.4], drink: [8, 0.48], drinkStand: [8, 0.48], talk: [7, 0.35], talk2: [8, 0.5], browse: [10, 0.55], pray: [10, 0.5], kneel: [12, 0.2], phone: [8, 0.3], wait: [8, 0.3], sitCheer: [5, 0.5] };
      const pk = peak[cl];
      if (pk) { let u = pk[1] - ((L.phase * 7.13) % 1); u -= Math.floor(u); buf.clipTime[i] = (u * pk[0]) / L.tempo; }
      if (c === CLIP.sidestep) buf.clipTime[i] = 0.35;
      if (isLocomotion(c)) {
        buf.speed[i] = c === CLIP.run ? 2.8 : c >= 3 ? 0.6 : 1.3;
        if (c >= CLIP.stairsUp) { buf.slope[i] = c === CLIP.stairsUp ? 0.5 : -0.5; ramp(i); }
        actor(i, { mode: 3 });
        draw(0);
        for (let k = 0; k < 6; k++) { const tr = crowd.debug.trackOf(buf.uid[i]!)!; buf.travel[i] += (((0.12 - tr.phase) % 1 + 1) % 1) * tr.L; draw(1 / 60); }
      }
      furnish(i); forced = true; view = ''; draw(0);
    },
    /** One figure matching `ok`, held at phase `u` of a clip lasting `dur` seconds. */
    show(ok: (l: ReturnType<typeof makeLook>) => boolean, o: { style?: number; body?: number; clip?: string; turn?: number; flags?: number; slot?: number; u?: number; dur?: number; skip?: number; cam?: Cam } = {}) {
      setup('poses1'); forced = true; view = '';
      const st = o.style ?? 0, body = o.body ?? 0, c = (CLIP as Record<string, number>)[o.clip ?? 'stand'] ?? 0, sd = find(st, body, ok, o.skip ?? 0);
      const i = add(0, 0, FS + (o.turn ?? 0.4), { clip: c, style: st, body, seed: sd, flags: o.flags ?? 0 });
      const L = makeLook(sd, st, body);
      let u = (o.u ?? 0.3) - ((L.phase * 7.13) % 1); u -= Math.floor(u); buf.clipTime[i] = (u * (o.dur ?? 8)) / L.tempo;
      if (isLocomotion(c)) { buf.speed[i] = 1.3; buf.travel[i] = o.u ?? 0.3; }
      draw(0); (crowd.debug.trackOf(buf.uid[i]!) as unknown as { slot: number }).slot = o.slot ?? 0;
      cams.custom = o.cam ?? [0, 1.2, 4.2, 0, 0.95, 0, 30]; view = 'custom'; draw(0);
      return L;
    },
    /** Head-and-shoulders portrait of one curated figure. */
    face(k: number, turn = 0.35) {
      setup('poses1'); forced = true; view = '';
      type Lk = ReturnType<typeof makeLook>;
      const W_: [number, number, (l: Lk) => boolean][] = [
        [0, 0, (l) => l.hairStyle === HAIR.crop && !(l.mask & (1 << P.glasses)) && l.group === 'cn'], [0, 0, (l) => l.hairStyle === HAIR.part && !l.female], [3, 0, (l) => l.hairStyle === HAIR.shag && !l.female && !(l.mask & (1 << P.crown))], [5, 0, (l) => l.hairStyle === HAIR.bob && !l.carry && !(l.mask & (1 << P.scarf))],
        [0, 0, (l) => l.hairStyle === HAIR.long && !(l.mask & (1 << P.scarf))], [0, 0, (l) => l.hairStyle === HAIR.wavy && !(l.mask & (1 << P.scarf))], [5, 0, (l) => l.hairStyle === HAIR.pony && !(l.mask & (1 << P.scarf)) && !(l.mask & (1 << P.glasses))], [12, 0, (l) => l.hairStyle === HAIR.bun && !(l.mask & (1 << P.scarf))],
        [10, 1, (l) => l.female && l.hairStyle === HAIR.bob], [10, 1, (l) => !l.female && l.hairStyle === HAIR.part], [1, 0, (l) => !!(l.mask & (1 << P.scarf)) && l.scarf === 0xd0c8ba && !(l.mask & (1 << P.glasses))], [1, 0, (l) => !!(l.mask & (1 << P.scarf)) && l.scarf === 0x8d7b8c],
      ];
      const w = W_[k % W_.length]!, sd = find(w[0], w[1], (l) => w[2](l) && Math.abs(l.gaze) < 0.25 && !l.carry && !(l.mask & ((1 << P.pack) | (1 << P.tote))) && (k === 11 || !(l.mask & (1 << P.glasses))), k >> 4);
      const tn = k === 6 || k === 7 ? 1.35 : k === 4 || k === 5 ? turn * 1.6 : turn;
      const fi = add(0, 0, FS + tn, { clip: CLIP.stand, style: w[0], body: w[1], seed: sd });
      { const L = makeLook(sd, w[0], w[1]); let u = 0.1 - ((L.phase * 7.13) % 1); u -= Math.floor(u); buf.clipTime[fi] = (u * 6) / L.tempo; draw(0); (crowd.debug.trackOf(buf.uid[fi]!) as unknown as { slot: number }).slot = 5; }
      const y = 1.58 * makeLook(sd, w[0], w[1]).scale - 0.02;
      cams.custom = [0, y + 0.03, 1.5, 0, y - 0.04, 0, 20]; view = 'custom'; draw(0);
    },
    /** Mean grounded drift per 60 Hz frame (mm) of planted feet while one figure walks, turns, stops and restarts. */
    measureTransitions(lock = true) {
      setup('poses1'); forced = true; view = '';
      const i = add(0, 0, 0, { clip: CLIP.walk, style: 1, seed: find(1, 0, (l) => !l.carry && l.gait === 0 && l.idle === 0) });
      crowd.debug.noLock = !lock; crowd.debug.forceLod = 0;
      const dt = 1 / 60, res: Record<string, number[]> = { turn: [], stop: [], start: [] };
      const last: (number[] | null)[] = [null, null];
      let v = 1.3;
      for (let f = 0; f < 300; f++) {
        const ph = f < 60 ? '' : f < 120 ? 'turn' : f < 150 ? '' : f < 210 ? 'stop' : f < 270 ? 'start' : '';
        if (f === 150) { buf.setClip(i, CLIP.stand); v = 0; }
        if (f === 210) buf.setClip(i, CLIP.walk);
        if (f >= 210) v = Math.min(1.3, v + 3 * dt);
        const turn = ph === 'turn' ? 1.6 : 0;
        lh[i] += turn * dt; buf.turn[i] = turn; buf.speed[i] = v; buf.travel[i] += v * dt;
        lx[i] -= Math.sin(lh[i]!) * v * dt; lz[i] -= Math.cos(lh[i]!) * v * dt;
        buf.advanceClips(i, dt); draw(dt);
        const tr = crowd.debug.trackOf(buf.uid[i]!)!;
        for (let k = 0; k < 2; k++) {
          const bn = k ? B.footR : B.footL, g = GAITS.walk, s = ((tr.phase + k * 0.5) % 1) / g.duty;
          const planted = f >= 150 && f < 210 ? true : s > g.flat0 && s < g.flat1;
          const p = planted ? crowd.debug.probe(buf.uid[i]!, bn, [BIND[bn]![0], 0, -BALL_F]) : null;
          const q = last[k];
          if (p && q && ph && p[1]! - G < 0.012 && q[1]! - G < 0.012) res[ph]!.push(Math.hypot(p[0]! - q[0]!, p[2]! - q[2]!) * 1000);
          last[k] = p;
        }
      }
      crowd.debug.noLock = false; crowd.debug.forceLod = -1;
      return Object.fromEntries(Object.entries(res).map(([k, a]) => [k, +(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(2)]));
    },
    measureSlide, bench, buffer: buf, crowd, frame,
  };
  return { object: root, update(f) { step(Math.min(f.dt, 6)); draw(f.dt); } };
}
