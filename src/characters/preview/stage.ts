import * as THREE from 'three';
import type { CameraPose, ModuleInstance, WorldContext } from '../../core/world-types';
import { addLight, env as renv, extendMaterial, inject } from '../../render/lighting/shared';
import { BODY, CLIP, CrowdBuffer, FLAG, isLocomotion, STYLES, type CrowdRenderFrame } from '../../world/crowds/shared/contract';
import { createCrowdRenderer } from '../../world/crowds/people';
import { hash32, makeLook, type Look } from '../../world/crowds/people/looks';
import { BIND } from '../../world/crowds/people/rig';
import { P } from '../../world/crowds/people/parts';
import type { PeopleRenderer } from '../../world/crowds/people/renderer';
import { benchCrowd } from './bench';
import { stage, type StageHook } from '../runtime/config';
import { loadSet } from '../runtime/loader';
import { lookAge, wearsScarf, type Tints } from '../runtime/match';
import { carryDir, carryPoint, POSE_SIZE, PoseSolver } from '../runtime/pose';
import type { AnimBank, ClipInfo } from '../../world/crowds/people/clips';
import type { CharacterDef, LodName } from '../shared/format';

type Cam = [number, number, number, number, number, number, number];
interface Game { app: { camOverride: CameraPose | null }; render(n: number): void; step(s: number): void }
const game = () => (window as unknown as { __game?: Game }).__game;

/** A crowd Look resembling the character, so the old renderer can stand in for comparisons. */
export function standIn(c: CharacterDef, idle = 0): { seed: number; style: number; body: number; look: Look } {
  const body = c.age === 'child' ? BODY.child : c.age === 'senior' ? BODY.senior : c.outfits?.[0] === 'kit' ? BODY.kit : BODY.adult;
  const scarf = wearsScarf(c), h = c.age === 'child' ? 0.75 : c.sex === 'f' ? 0.945 : 1.005;
  let best: ReturnType<typeof standIn> | null = null, top = -1e9;
  for (let k = 0; k < 6000; k++) {
    const style = [0, 1, 2, 5, 6, 8, 10, 11, 12, 13][k % 10]!, seed = hash32(k * 7919 + 101), L = makeLook(seed, style, body);
    if (L.female !== (c.sex === 'f') || lookAge(L) !== c.age) continue;
    let s = -Math.abs(L.scale - h) * 30 - Math.abs(L.girth - (c.build ?? 0)) - Math.abs(L.gaze) * 3;
    if (L.group === c.group) s += 3;
    if (c.outfits?.[0] === L.outfit) s += 6; else if (c.outfits?.includes(L.outfit)) s += 3;
    if (((L.mask & (1 << P.scarf)) !== 0) === scarf) s += 6;
    if (L.mask & ((1 << P.pack) | (1 << P.bag) | (1 << P.tote) | (1 << P.crown) | (1 << P.visor) | (1 << P.glasses))) s -= 5;
    if (L.idle === idle) s += 3;
    if (style === STYLES.indexOf('worship')) s -= 2;
    if (s > top) { top = s; best = { seed, style, body, look: L }; }
  }
  return best ?? { seed: 1, style: 0, body, look: makeLook(1, 0, body) };
}

export async function buildPreview(ctx: WorldContext, args: URLSearchParams): Promise<ModuleInstance> {
  const name = args.get('set') ?? args.get('charset') ?? 'live';
  const set = await loadSet(name);
  const root = new THREE.Group();
  if (!set || !set.set.characters.length) {
    const msg = `No character set "${name}". Expected /__cursor/assets/characters/${name}/set.json`;
    const el = document.createElement('div'); el.textContent = msg; el.style.cssText = 'position:fixed;top:20px;left:20px;color:#fff;background:#000a;padding:12px;font:16px sans-serif';
    document.body.appendChild(el); console.warn('[characters]', msg);
    (window as unknown as Record<string, unknown>).__charPreview = { error: msg };
    return { object: root };
  }
  const G = ctx.world.groundHeight(0, 0) || 0;
  const sun = ctx.services.get('render') ? renv.sunDir : ctx.env.sunDir;
  const yaw = Math.atan2(sun.x, sun.z) + Number(args.get('sun') ?? 0.7), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const W = (x: number, y: number, z: number) => ({ x: x * cy + z * sy, y: y + G, z: -x * sy + z * cy });

  const tints: Tints = {};
  for (const kv of (args.get('tint') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k && v) (tints as Record<string, string>)[k] = v; }
  const hook: StageHook = { set: name, lod: (args.get('lod') as LodName) || undefined, pin: new Map(), tints, off: args.get('old') === '1' };
  // Neutral review stance: the idle frame where arms hang and head and chest face forward.
  let neutral: { c: ClipInfo; f: number } | null = null, anim = '';
  const findNeutral = (bank: AnimBank) => {
    const sv = new PoseSolver(bank), P = new Float32Array(POSE_SIZE), A = new Float32Array(36), d = [0, 0, 0], l = [0, 0, 0], r = [0, 0, 0];
    A[11] = 1; A[14] = 1; A[26] = 1;
    let best = 1e9, at = { c: bank.clips.stand!, f: 0 };
    for (const [k, c] of Object.entries(bank.clips)) {
      if (!/^stand/.test(k) || c.prop || c.seat || c.once) continue;
      A[9] = c.start; A[10] = c.levels;
      for (let f = 0; f < c.frames; f++) {
        A[8] = f; sv.solve(A, 0, P);
        carryDir(P, 4, 0, 0, -1, d); let e = Math.abs(d[0]!) + Math.abs(d[1]!);
        carryDir(P, 2, 0, 0, -1, d); e += Math.abs(d[0]!) + Math.abs(d[1]!);
        carryPoint(P, 7, BIND[7]![0], BIND[7]![1], BIND[7]![2], l); carryPoint(P, 10, BIND[10]![0], BIND[10]![1], BIND[10]![2], r);
        e += 4 * (Math.abs(l[1]! - 0.86) + Math.abs(r[1]! - 0.86) + Math.abs(l[2]! - r[2]!) + Math.abs(l[0]! + r[0]!)) + sv.hands[0]! + sv.hands[1]!;
        if (e < best) { best = e; at = { c, f }; }
      }
    }
    return at;
  };
  hook.adjust = (g, bank) => {
    const A = g.inst, a = g.at;
    A[a + 16] = 0; A[a + 23] = 0;
    if (g.look.gait !== 2) A[a + 19] = 0;
    if (!anim && g.clip === CLIP.stand) neutral ??= findNeutral(bank);
    const c = anim ? bank.clips[anim] : neutral?.c;
    if (!c || g.clip !== CLIP.stand && !anim) return;
    if (isLocomotion(g.clip)) return;
    if (!anim) { A[a + 8] = neutral!.f; A[a + 17] = 0; A[a + 19] = 0; A[a + 22] = 0; g.prop = 0; }
    else { const u = (Number(args.get('u') ?? 0.3) + t / c.dur) % 1; A[a + 8] = u * (c.once ? c.frames - 1 : c.frames); g.prop = c.prop; }
    A[a + 9] = c.start; A[a + 10] = c.levels; A[a + 11] = 1;
    if (c.seat) A[a + 9] = c.start + ((0.45 / g.look.scale - 0.3) / 0.48) * (c.levels - 1);
    for (let j = 30; j < 36; j++) A[a + j] = 0;
  };
  stage.hook = hook;
  const crowd = (await createCrowdRenderer(ctx, { capacity: 256 })) as PeopleRenderer;
  for (let i = 0; i < 2000 && !hook.layer; i++) await new Promise((r) => setTimeout(r, 10));
  await hook.layer?.ready; await new Promise((r) => setTimeout(r, 0));
  stage.hook = null;
  crowd.debug.forceLod = 0; crowd.debug.fixedIdle = true;
  root.add(crowd.object);

  const light = args.get('light') ?? (args.get('room') === '1' ? 'indoor' : 'day');
  const room = light === 'indoor';
  const st = new THREE.Group(); st.position.y = G; st.rotation.y = yaw; root.add(st);
  const props = new THREE.Group(); st.add(props);
  const lit = !!ctx.services.get('materials')?.list?.()?.includes('paving');
  const roomMat = (color: number) => extendMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.8 }), { id: 'char-room', apply(s) {
    s.fragmentShader = inject(s.fragmentShader, 'lights_fragment_begin', `#ifdef SR_LIT\nsrIndoorMix=1.0;srSkyVis=0.0;srWetMask=0.0;srLocalIrradiance=vec3(1.0,1.0,1.03)*(0.6+0.5*max(0.0,(transpose(mat3(viewMatrix))*normal).y));\n#else\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(0.45);\n#endif`, 'before');
  } });
  const M = (id: string, color: number) => (room ? roomMat(color) : lit ? ctx.materials.get(id, { color }) : new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
  const box = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, to: THREE.Object3D = st, ry = 0) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); o.rotation.y = ry; o.receiveShadow = true; o.castShadow = !room; to.add(o); return o;
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), room ? roomMat(0x77777a) : lit ? ctx.materials.get('granite') : M('granite', 0x8a857e));
  ground.receiveShadow = true; st.add(ground);
  if (room) {
    ctx.setEnv({ indoor: 1 });
    const wm = roomMat(0xa3a5a8);
    box(wm, 0, 0, -5, 60, 3.6, 0.2); box(wm, 0, 0, 22, 60, 3.6, 0.2); box(wm, -30, 0, 8, 0.2, 3.6, 28); box(wm, 30, 0, 8, 0.2, 3.6, 28); box(roomMat(0xb8b8b8), 0, 3.5, 8, 60, 0.2, 28);
    const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.8, 2.8) });
    for (let x = -12; x <= 12; x += 4) for (const z of [-2, 2.5, 8]) { box(lamp, x, 3.47, z, 1.2, 0.03, 0.4); if (Math.abs(x) <= 8 && z < 5) addLight({ position: W(x, 3.2, z), preset: 'interior', mode: 'always', gain: 0.15 }); }
  } else {
    if (args.get('wall') !== '0') box(M('plaster', 0xa9a398), 0, 0, -6, 120, 4.5, 0.3).castShadow = false;
    addLight({ position: W(-4, 6.5, 3.5), preset: 'street', gain: 0.6 }); addLight({ position: W(9, 6.5, 3.5), preset: 'street', gain: 0.6 });
  }

  const buf = new CrowdBuffer(256);
  buf.zones.push({ indoor: 1, skyVis: 0, r: 1.4, g: 1.4, b: 1.45 });
  const lx = new Float32Array(256), lz = new Float32Array(256), lh = new Float32Array(256);
  const frame: CrowdRenderFrame = { time: 0, dt: 0, camera: ctx.camera, budget: 1, rain: 0, indoor: room ? 1 : 0 };
  const cache = new Map<string, ReturnType<typeof standIn>>();
  const who = (c: CharacterDef) => { let w = cache.get(c.id); if (!w) cache.set(c.id, (w = standIn(c, Number(args.get('idle') ?? 0)))); return w; };

  let cur = set.find(args.get('char')) ?? set.set.characters[0]!;
  let view = args.get('view') ?? (args.has('char') ? 'body' : 'lineup');
  let clipName = args.get('clip') ?? '';
  let turn = args.has('turn') ? Number(args.get('turn')) : NaN;
  let uid = 1, t = 0, cam: Cam = [0, 1.2, 4, 0, 0.9, 0, 30], follow = false, custom: Cam | null = null;

  const add = (c: CharacterDef, x: number, z: number, h: number, clip: number) => {
    const w = who(c), i = buf.add(uid, w.seed);
    hook.pin.set(uid++, c.id);
    lx[i] = x; lz[i] = z; lh[i] = h; buf.y[i] = G; buf.style[i] = w.style; buf.body[i] = w.body;
    buf.setClip(i, clip, true);
    let u = Number(args.get('u') ?? 0.3) - ((w.look.phase * 7.13) % 1); u -= Math.floor(u);
    buf.clipTime[i] = (u * 8) / w.look.tempo;
    if (room) { buf.zone[i] = 1; buf.flags[i] |= FLAG.close | FLAG.sheltered; }
    if (args.get('umbrella') === '1') buf.flags[i] |= FLAG.umbrella;
    if (isLocomotion(clip)) { buf.speed[i] = Number(args.get('speed') ?? (clip === CLIP.run ? 2.8 : clip >= CLIP.stairsUp ? 0.6 : c.age === 'senior' ? 1.0 : 1.3)); buf.travel[i] = 0.4 + i * 0.37; }
    if ([CLIP.sit, CLIP.eat, CLIP.drink, CLIP.sitphone, CLIP.sitCheer].includes(clip)) box(M('timber', 0x7a5c44), x + Math.sin(h) * 0.05, 0, z + Math.cos(h) * 0.05, 0.6, 0.45, 0.42, props, h);
    return i;
  };

  const build = () => {
    buf.count = 0; hook.pin.clear(); t = 0; follow = false;
    for (const c of [...props.children]) { props.remove(c); (c as THREE.Mesh).geometry.dispose(); }
    hook.bind = clipName === 'bind';
    const known = (CLIP as Record<string, number>)[clipName];
    anim = clipName && known === undefined && !hook.bind ? clipName : '';
    hook.still = !clipName && view !== 'walk';
    const clip = known ?? (anim.startsWith('sit') ? CLIP.sit : anim.startsWith('eat') ? CLIP.eat : view === 'walk' ? CLIP.walk : CLIP.stand);
    const seated = [CLIP.sit, CLIP.eat, CLIP.drink, CLIP.sitphone, CLIP.sitCheer].includes(clip);
    const s = who(cur).look.scale, eye = (seated ? 1.2 : clip === CLIP.kneel ? 1.15 : 1.575) * s, F = Math.PI;
    const tn = (d: number) => (Number.isNaN(turn) ? d : turn);
    const all = set.set.characters;
    if (view === 'lineup') {
      const n = Math.min(all.length, Number(args.get('n') ?? 8)), list = all.slice(0, n);
      list.forEach((c, k) => add(c, (k - (n - 1) / 2) * 0.95, 0, F + tn(0), clip));
      const d = Math.max(4.2, (n * 0.95 + 0.6) / (2 * Math.tan((15 * Math.PI) / 180) * ctx.camera.aspect));
      cam = [0, 1.25, d, 0, 0.9, 0, 30];
    } else if (view === 'mid') {
      const list = args.has('char') && args.get('group') !== '1' ? [cur] : all.slice(0, 6);
      list.forEach((c, k) => add(c, (k - (list.length - 1) / 2) * 1.5 + (k % 2) * 0.3, -(k % 3) * 1.6, F + tn(((k * 0.37) % 1) - 0.5), clip));
      cam = [1.5, 1.65, 13, 0, 1.0, -1, 26];
    } else if (view === 'walk') {
      add(cur, -6, 0, -Math.PI / 2, clip);
      follow = true; cam = [1.6, 1.35, 4.6, 0, 0.88 * s, 0, 32];
    } else {
      const d: Record<string, [number, Cam]> = {
        face: [0.35, [0, eye + 0.02, 1.3, 0, eye - 0.015, 0, 16]],
        front: [0, [0, eye + 0.02, 1.3, 0, eye - 0.015, 0, 16]],
        profile: [1.5708, [0, eye + 0.02, 1.3, 0, eye - 0.015, 0, 16]],
        bust: [0.4, [0, eye - 0.12, 2.0, 0, eye - 0.24, 0, 26]],
        body: [0.35, [0, 1.15, 4.2, 0, 0.88 * s, 0, 30]],
        side: [1.5708, [0, 1.15, 4.2, 0, 0.88 * s, 0, 30]],
        back: [Math.PI - 0.35, [0, 1.15, 4.2, 0, 0.88 * s, 0, 30]],
      };
      const [a, c] = d[view] ?? d.body!;
      add(cur, 0, 0, F + tn(a), clip); cam = c;
    }
    if (custom) cam = custom;
  };

  let pose: CameraPose | undefined;
  const place = () => {
    const ox = follow ? lx[0]! : 0, p = W(cam[0] + ox, cam[1], cam[2]), q = W(cam[3] + ox, cam[4], cam[5]), c = ctx.camera;
    c.position.set(p.x, p.y, p.z); c.lookAt(q.x, q.y, q.z);
    if (c.fov !== cam[6]) { c.fov = cam[6]; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
    pose = { pos: p, target: q, fov: cam[6] };
    const g = game(); if (g && (locked || follow)) g.app.camOverride = pose;
  };
  let locked = !!ctx.params.manual || args.has('lock');
  const draw = (dt: number) => {
    for (let i = 0; i < buf.count; i++) { const w = W(lx[i]!, 0, lz[i]!); buf.x[i] = w.x; buf.z[i] = w.z; buf.heading[i] = lh[i]! + yaw; }
    if (locked || follow) place();
    frame.dt = dt; frame.time = t; frame.rain = ctx.env.rain;
    crowd.update(buf, frame);
  };
  const step = (dt: number) => {
    t += dt;
    for (let i = 0; i < buf.count; i++) {
      buf.advanceClips(i, dt);
      const d = buf.speed[i]! * dt; buf.travel[i] += d;
      if (follow) { lx[i] -= Math.sin(lh[i]!) * d; lz[i] -= Math.cos(lh[i]!) * d; }
    }
  };
  const settle = () => { build(); draw(0); for (let i = 0; i < 12; i++) { step(1 / 30); draw(1 / 30); } };
  build(); place(); draw(0);

  (window as unknown as Record<string, unknown>).__charPreview = {
    set: name, chars: set.set.characters.map((c) => c.id),
    stats: () => ({ ...crowd.stats(), perLod: [...crowd.stats().perLod], characters: hook.layer?.stats() ?? null }),
    show(o: { tint?: Tints | null; char?: string; view?: string; clip?: string; turn?: number | null; cam?: Cam | null; old?: boolean }) {
      if (o.tint !== undefined) hook.tints = o.tint ?? tints;
      if (o.char !== undefined) cur = set.find(o.char) ?? cur;
      if (o.view !== undefined) view = o.view;
      if (o.clip !== undefined) clipName = o.clip;
      turn = o.turn ?? NaN; custom = o.cam ?? null;
      if (o.old !== undefined) hook.off = o.old;
      locked = true; settle(); game()?.render(3);
    },
    old(on: boolean) { hook.off = on; draw(0); game()?.render(3); },
    bench: (n?: number, rounds?: number, match?: string) => benchCrowd(ctx, name, n, rounds, match),
    buffer: buf, crowd, hook, ctx,
  };
  return { object: root, view: pose, update(f) { const dt = Math.min(f.dt, 1); step(dt); draw(dt); }, dispose() { crowd.dispose(); } };
}
