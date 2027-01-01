// Holds the rebuilt wall ride beside the earlier one and switches between them.
import * as THREE from 'three';
import type { Ramp, WallRide } from '../../contract';
import type { Ctx, PathInfo } from '../../ctx';
import { Geo } from '../../geo';
import { Batch, type Piece } from '../stunts/batch';
import { streetRamp, streetWall, type Built } from './build';
import { LOOKS, cuesDev, link, type Host, type Look } from './flag';

export type Job = (look: Look, o: Built) => void;
export const wallJob = (ctx: Ctx, pi: PathInfo, w: WallRide, s0: number, s1: number): Job => (look, o) => streetWall(ctx, pi, w, s0, s1, look, o);
export const rampJob = (ctx: Ctx, pi: PathInfo, r: Ramp): Job => (look, o) => streetRamp(ctx, pi, r, o, look);

type Kind = 'feature' | 'fence' | 'shade';
interface Set { g: THREE.Group; batches: { b: Batch; k: Kind; cast: boolean }[]; tris: number }

export function grow(jobs: Job[], look: Look): Built[] {
  return jobs.map((job) => {
    const o: Built = { near: new Geo(), far: new Geo(), decal: new Geo(), shade: new Geo(), fx: new Geo(), lamps: [], fill: 0 };
    job(look, o);
    return o;
  });
}

/** `earlier(on)` shows or hides the earlier fittings. */
export function mount(mode: Look | 'dev', jobs: Job[], root: THREE.Object3D, src: Record<Kind, THREE.Mesh | null>, reach: number, earlier: (on: boolean) => void, material: (k: Kind) => THREE.Material) {
  const sets = new Map<Look, Set>(), cam = new THREE.Vector3();
  let host: Host | null = null, cur: Look | null = mode === 'dev' ? LOOKS[0] : mode;
  const build = (look: Look): Set => {
    const parts = grow(jobs, look), g = new THREE.Group(), batches: Set['batches'] = [];
    g.name = `boulevard-wall-${look}`; g.visible = false; root.add(g);
    const tris = parts.reduce((t, p) => t + p.near.triangles + (p.glass?.triangles ?? 0), 0);
    const add = (k: Kind, list: Piece[], near: number, far: number, cast = false) => {
      const s = src[k];
      if (!s || !list.some((p) => p.near.idx.length)) return;
      const b = new Batch(list, material(k), near, far), m = b.mesh;
      m.name = `boulevard-wall-${k}`; m.matrixAutoUpdate = false; m.receiveShadow = s.receiveShadow; m.renderOrder = s.renderOrder;
      m.userData.shadowCascades = 1; m.userData.bake = { exclude: true }; m.userData.noReflection = true;
      g.add(m); batches.push({ b, k, cast });
    };
    add('feature', parts, reach, 700, true);
    add('fence', parts.filter((p) => p.glass).map((p) => ({ near: p.glass! })), 300, 300);
    add('shade', parts.map((p) => ({ near: p.shade })), 200, 200);
    const set = { g, batches, tris };
    sets.set(look, set);
    return set;
  };
  const update = (c?: THREE.Vector3) => {
    if (c) cam.copy(c);
    const s = cur && sets.get(cur);
    if (s) for (const { b, k, cast } of s.batches) { b.mesh.material = material(k); b.mesh.castShadow = cast && !!host?.shadows; b.update(cam); }
  };
  const apply = () => {
    if (cur && !sets.has(cur)) build(cur);
    for (const [k, s] of sets) s.g.visible = !!host && k === cur;
    earlier(!cur);
    host?.show(cur);
    update();
    return { look: cur, tris: cur ? sets.get(cur)!.tris : 0 };
  };
  const show = (v: string | boolean | null) => { cur = v === true ? LOOKS[0] : LOOKS.find((l) => l === v) ?? null; return apply(); };
  if (cur) build(cur);
  link.mode = mode;
  link.host = (h) => { host = h; apply(); };
  const win = window as unknown as Record<string, unknown>;
  if (mode === 'dev') win.__boulevardWall = { show, set: (on: boolean) => show(on) };
  if (mode === 'dev' && cuesDev()) win.__boulevardCues = { show, set: (on: boolean) => show(on ? LOOKS[0] : 'glass') };
  return {
    update,
    dispose() { for (const s of sets.values()) { for (const { b } of s.batches) b.mesh.geometry.dispose(); s.g.removeFromParent(); } link.mode = null; link.host = () => {}; delete win.__boulevardWall; delete win.__boulevardCues; },
  };
}
