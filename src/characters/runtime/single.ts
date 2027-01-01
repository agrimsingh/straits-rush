/**
 * One baked character outside the crowd, for the player avatar or cutscenes.
 *
 *   const c = await createCharacter(ctx, { set: 'cast', id: 'office-m' });
 *   if (c) { ctx.scene.add(c.object); c.play('walk'); }
 *   // each frame: c.setTransform(x, y, z, heading); c.locomote(speed); c.update(dt);
 */
import * as THREE from 'three';
import type { WorldContext } from '../../core/world-types';
import { budgetTier } from '../../perf/budgets';
import { env } from '../../render/lighting/shared';
import { BLEND_TIME, type LightZone } from '../../world/crowds/shared/contract';
import { advanceGait, clipRows, gaitRows, newTrack } from '../../world/crowds/people/anim';
import { bakeAnim, type AnimBank } from '../../world/crowds/people/clips';
import { GAITS, type GaitName } from '../../world/crowds/people/gait';
import { makeLook, type Look } from '../../world/crowds/people/looks';
import { BIND, Pose } from '../../world/crowds/people/rig';
import type { CharacterDef, LodName } from '../shared/format';
import { INST } from '../shared/seam';
import { newState, type Resident } from './batch';
import { DEFAULT_SET } from './config';
import { FootShadows } from './contact';
import { levelFor, Library, piecesOf, resident, type Figure } from './library';
import { loadSet, type LoadedSet } from './loader';
import { ownTints, tintInto, type Tints } from './match';
import { carryPoint, NBONES, POSE_SIZE, PoseSolver, type HelperDrive } from './pose';
import { GRIP, propOf, type PropKind } from './props';
import { Secondary } from './secondary';

let bankP: Promise<AnimBank> | null = null;
/** The shared animation bank, baked once in a worker. */
export function loadAnimBank(): Promise<AnimBank> {
  return (bankP ??= new Promise<AnimBank>((done, fail) => {
    const here = () => { try { done(bakeAnim()); } catch (e) { fail(e); } };
    let w: Worker;
    try { w = new Worker(new URL('./anim.worker.ts', import.meta.url), { type: 'module' }); } catch { here(); return; }
    w.onmessage = (e: MessageEvent<AnimBank>) => { w.terminate(); done(e.data); };
    w.onerror = () => { w.terminate(); here(); };
  }));
}

/** Characters available in a set, or [] when it is missing. */
export async function listCharacters(set: string): Promise<CharacterDef[]> { return (await loadSet(set))?.set.characters ?? []; }

export interface CharacterOptions {
  /** Set name or an already loaded set. Defaults to `?charset=` then the shipped default. */
  set?: string | LoadedSet;
  /** Character id or index. Defaults to the first. */
  id?: string | number;
  /** Levels to load, richest first. Default depends on the quality tier. */
  lods?: LodName[];
  /** Replace the character's part list, for modular kits. */
  parts?: string[];
  tints?: Tints;
  /** Stature in metres. Default 1.70. */
  height?: number;
  textureSize?: number;
  castShadow?: boolean;
  /** Soft shadows under the feet. Default true. */
  contactShadow?: boolean;
  /** Supply a bank, or false to skip animation loading when only setPose is used. */
  bank?: AnimBank | false;
}

/** Absolute model-space transforms for up to 36 bones, as used by custom locomotion. */
export interface RigPose { q: readonly (readonly number[])[]; p: readonly (readonly number[])[]; sway?: readonly number[] }

export interface Character {
  /** Add to the scene. Move `object` itself, or leave it at the origin and call setTransform. */
  readonly object: THREE.Group;
  readonly def: CharacterDef;
  readonly bank: AnimBank | null;
  readonly triangles: number;
  setTransform(x: number, y: number, z: number, heading: number): void;
  /** Play a baked clip or gait by name. Returns false when unknown. */
  play(clip: string, o?: { fade?: number; restart?: boolean }): boolean;
  /** Choose stand, walk or run from ground speed and advance the stride by it. */
  locomote(speed: number, o?: { walk?: GaitName; runAt?: number; idle?: string }): void;
  /** Drive the skeleton directly. Pass null to return to clips. The pose is read on every update. */
  setPose(pose: Pose | null): void;
  /** Drive every bone, helpers included. `pivots` are the bind pivots the rig was built on. */
  setRig(rig: RigPose | null, pivots?: readonly (readonly number[])[]): void;
  /** Called after the clip pose is solved and before skinning; edit `pose` in place. */
  modify: ((pose: Pose, dt: number) => void) | null;
  /** Manual overrides for helper bones. */
  readonly drive: Partial<HelperDrive>;
  /** Head turn in radians: yaw positive left, pitch positive down. */
  look(yaw: number, pitch?: number): void;
  setProp(kind: PropKind | null): void;
  setTints(t: Tints): void;
  setLight(z: Partial<LightZone> | null): void;
  /** 0..1, or null to follow the weather. */
  setWetness(w: number | null): void;
  setFade(a: number): void;
  setLod(l: LodName): void;
  /** Draw only the shadow, for first person. */
  setShadowOnly(on: boolean): void;
  /** World position of a bind-space point carried by `bone`. */
  point(bone: number, p?: readonly [number, number, number], out?: THREE.Vector3): THREE.Vector3;
  update(dt: number): void;
  dispose(): void;
}

interface Track { clip: string; time: number }

export async function createCharacter(ctx: WorldContext, o: CharacterOptions = {}): Promise<Character | null> {
  try {
    const name = o.set ?? ctx.params?.raw?.get('charset') ?? DEFAULT_SET;
    if (!name) return null;
    const set = typeof name === 'string' ? await loadSet(name) : name;
    const found = set?.find(o.id);
    if (!set || !found) return null;
    const def: CharacterDef = o.parts ? { ...found, parts: o.parts } : found;
    const tier = ctx.quality ? budgetTier(ctx.quality) : 'medium';
    const rich = tier !== 'low' && tier !== 'medium';
    const lods = o.lods ?? (rich ? ['hero'] : ['near']);
    const size = o.textureSize ?? (rich ? 2048 : 1024);
    let tris = 0; const keys = new Set<string>();
    for (const l of new Set(lods.map((w) => levelFor(set, def, w)))) if (l) for (const p of piecesOf(set, def, l)) { tris += p.l.tris || 4000; keys.add(p.l.tex); }
    const bank = o.bank === false ? null : (o.bank ?? (await loadAnimBank()));
    const lib = new Library(set, { size, surfSize: rich ? size : size / 2, layers: Math.min(8, keys.size) + 1, scale: keys.size > 8 ? 0.5 : 1, items: 4, verts: Math.ceil(tris * 1.6) + 4000, indices: Math.ceil(tris * 6) + 12000, rich, castShadow: o.castShadow ?? true, aniso: 8, extraProps: true, propScale: 0.25 });
    await lib.loadProps();
    const fig = await lib.figure(def, lods);
    if (!fig) { lib.dispose(); return null; }
    return make(ctx, lib, fig, bank, lods[0]!, o);
  } catch { return null; }
}

function make(ctx: WorldContext, lib: Library, fig: Figure, bank: AnimBank | null, lod: LodName, o: CharacterOptions): Character {
  const object = new THREE.Group(); object.name = `character-${fig.def.id}`;
  object.add(lib.batch.mesh);
  object.userData.noReflection = true; lib.batch.mesh.userData.noReflection = true; lib.batch.mesh.userData.reflection = false;
  const feet = o.contactShadow === false ? null : new FootShadows(3);
  if (feet) object.add(feet.mesh);
  const solver = new PoseSolver(bank), P = new Float32Array(POSE_SIZE), S = newState(), A = new Float32Array(INST);
  const sec = new Secondary(0.37), tr = newTrack(), rest = new Pose(), work = new Pose();
  const L: Look = { ...makeLook(1, 0, 0), scale: (o.height ?? 1.7) / 1.7, phase: 0, tempo: 1, stride: 1, gait: 0 };
  S.scale = L.scale; S.sway = sec.sway; S.seed = 0.37;
  tintInto(S.tint, fig.base, { ...ownTints(fig.def), ...o.tints });
  let r: Resident = resident(fig, lod)!;
  let cur: Track = { clip: 'stand', time: 0 }, prev: Track = { clip: 'stand', time: 0 };
  let blend = 1, fadeT = BLEND_TIME, speed = 0, travel = 0, time = 0, fresh = true;
  let rig: RigPose | null = null, rigPiv: readonly (readonly number[])[] = [];
  const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), we = new THREE.Euler();
  let custom: Pose | null = null, prop: PropKind | null | undefined, wet: number | null = null, yaw = 0, pitch = 0, shadowOnly = false;
  const isGait = (c: string): c is GaitName => c in GAITS;
  const rows = (t: Track, i: number) => {
    if (isGait(t.clip)) { gaitRows(bank!, t.clip, tr.phase, tr.L / L.scale, A, i); return 0; }
    return clipRows(bank!.clips[t.clip] ?? bank!.clips.stand!, t.time, L, 0.45 / L.scale, A, i);
  };
  const toPose = (out: Pose) => {
    for (let b = 0; b < 19; b++) {
      const i = b * 8, v = [0, 0, 0]; carryPoint(P, b, BIND[b]![0], BIND[b]![1], BIND[b]![2], v);
      out.q[b] = [P[i]!, P[i + 1]!, P[i + 2]!, P[i + 3]!]; out.p[b] = [v[0]!, v[1]!, v[2]!];
    }
    out.tuck[0] = solver.hands[0]!; out.tuck[1] = solver.hands[1]!;
  };

  const self: Character = {
    object, def: fig.def, bank, get triangles() { return r.b.tris; }, modify: null, drive: {},
    setTransform(x, y, z, h) { S.x = x; S.y = y; S.z = z; S.heading = h; },
    play(clip, opt = {}) {
      if (!bank || !(isGait(clip) || bank.clips[clip])) return false;
      if (clip === cur.clip && !opt.restart) return true;
      prev = cur; cur = { clip, time: 0 }; fadeT = opt.fade ?? BLEND_TIME; blend = fadeT > 0 && !fresh ? 0 : 1;
      return true;
    },
    locomote(v, opt = {}) {
      speed = Math.abs(v);
      self.play(speed < 0.15 ? (opt.idle ?? 'stand') : speed >= (opt.runAt ?? 2.2) ? 'run' : (opt.walk ?? 'walk'));
    },
    setPose(p) { custom = p; },
    setRig(g, piv) { rig = g; rigPiv = piv ?? BIND; S.sway = g?.sway ?? sec.sway; },
    look(y, p = 0) { yaw = y; pitch = p; },
    setProp(k) { prop = k; },
    setTints(t) { tintInto(S.tint, fig.base, { ...ownTints(fig.def), ...t }); },
    setLight(z) { S.indoor = z?.indoor ?? 0; S.skyVis = z?.skyVis ?? 1; S.r = z?.r ?? 0; S.g = z?.g ?? 0; S.b = z?.b ?? 0; },
    setWetness(w) { wet = w; },
    setFade(a) { S.fade = a; },
    setLod(l) { r = resident(fig, l) ?? r; },
    setShadowOnly(on) { shadowOnly = on; lib.batch.material.colorWrite = !on; lib.batch.material.depthWrite = !on; },
    point(bone, p = BIND[bone] ?? [0, 0, 0], out = new THREE.Vector3()) {
      const v = [0, 0, 0]; carryPoint(P, bone, p[0], p[1], p[2], v);
      const c = Math.cos(S.heading), s = Math.sin(S.heading), x = v[0]! * S.scale, z = v[2]! * S.scale;
      return object.localToWorld(out.set(S.x + x * c + z * s, S.y + v[1]! * S.scale, S.z - x * s + z * c));
    },
    update(dt) {
      time += dt;
      let held: PropKind | null = prop ?? null;
      S.dy = 0; S.seat = 0;
      let given = 0;
      if (rig) given = solver.fromRig(rig.q, rig.p, rigPiv, P);
      else if (custom || !bank) solver.fromPose(custom ?? rest, P);
      else {
        cur.time += dt; prev.time += dt; travel += speed * dt;
        blend = Math.min(1, blend + dt / Math.max(fadeT, 1e-3));
        const g = isGait(cur.clip) ? cur.clip : blend < 1 && isGait(prev.clip) ? prev.clip : null;
        if (g) advanceGait(tr, travel, speed || (isGait(cur.clip) ? 1.3 : 0), g, L, dt, fresh, !isGait(cur.clip)); else { tr.travel = travel; tr.going = 0; }
        const e = blend * blend * (3 - 2 * blend);
        const d0 = rows(cur, 8), d1 = e < 1 ? rows(prev, 12) : ((A[14] = 1), 0);
        A[11] = e; S.dy = d0 * e + d1 * (1 - e);
        A[16] = yaw; A[22] = pitch; A[26] = 1; A[20] = prop === 'umbrella' ? -1 : 0; A[21] = prop === 'bag' ? 1 : 0;
        solver.solve(A, 0, P);
        const info = bank.clips[cur.clip];
        if (prop === undefined && info?.prop) held = propOf(info.prop);
        if (info?.seat) S.seat = 0.45 / L.scale;
      }
      if (self.modify && !rig) { toPose(work); self.modify(work, dt); solver.fromPose(work, P); }
      fresh = false;
      const open = S.indoor > 0.5 ? 0 : 1;
      S.wet = wet ?? Math.min(1, (ctx.env?.rain ?? 0) * 1.5) * open;
      if (given < NBONES) {
        object.updateWorldMatrix(true, false);
        wp.set(S.x, S.y, S.z).applyMatrix4(object.matrixWorld); we.setFromQuaternion(object.getWorldQuaternion(wq), 'YXZ');
        sec.update(P, wp.x, wp.y, wp.z, S.heading + we.y, S.scale, time, dt, env.wind[0] * open, env.wind[1] * open);
        const D = sec.drive;
        D.curlR = held ? GRIP[held] : 0; D.curlL = held === 'bag' ? 1 : 0;
        Object.assign(D, self.drive);
        S.sway = sec.sway;
        const own = given > 22 ? r.b.helpers & ~((1 << (given - 22)) - 1) : r.b.helpers;
        solver.helpers(P, own, D, r.b.pivots);
      }
      if (rig?.sway) S.sway = rig.sway;
      lib.batch.begin(); lib.batch.push(r, P, S);
      const pr = held && !rig && lib.propFor(fig, held);
      if (pr) lib.batch.push(pr.r, P, S);
      lib.batch.end();
      if (feet) { feet.begin(); if (!shadowOnly) feet.add(P, S.x, S.y, S.z, S.heading, S.scale, S.fade, true, S.indoor); feet.end(); }
    },
    dispose() { object.removeFromParent(); lib.dispose(); feet?.dispose(); },
  };
  self.update(0); fresh = true;
  return self;
}

export interface BodyOptions { set?: string; look?: string; lod?: LodName; tints?: Tints }

/**
 * Factory in the shape of the avatar's body interface:
 * `setBodyFactory(bodyFactory(PIVOT))`, where PIVOT is the avatar skeleton's bind table.
 */
export function bodyFactory(pivots: readonly (readonly number[])[]) {
  return async (ctx: WorldContext, o: BodyOptions) => {
    const set = await loadSet(o.set ?? 'avatar');
    if (!set?.set.characters.length) return null;
    const list = set.set.characters;
    const def = list.find((c) => c.id === o.look || c.id === `avatar-${o.look}`) ?? list[Number(o.look) || 0] ?? list[0]!;
    const c = await createCharacter(ctx, { set, id: def.id, lods: o.lod ? [o.lod] : undefined, tints: o.tints, bank: false, contactShadow: false });
    if (!c) return null;
    c.object.name = 'avatar';
    return {
      object: c.object as THREE.Object3D, triangles: c.triangles, draws: 1, character: c,
      apply(rig: RigPose) { c.setRig(rig, pivots); c.update(0); },
      setLight(l: LightZone & { wet?: number }) { c.setLight(l); c.setWetness(l.wet ?? 0); },
      setFade(a: number) { c.setFade(a); c.object.visible = a > 0.02; },
      dispose() { c.dispose(); },
    };
  };
}
