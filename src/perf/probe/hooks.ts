/**
 * Instrumentation applied only by the benchmark's own build (tools/perf/bench wraps discovered modules).
 * Records which module created each object and how long each module's callbacks take.
 */
import * as THREE from 'three';
import { layerFromName, layerFromPath } from './layers';
import { LoadPace } from './pace';

export interface Owner { layer: string; id: string; path?: string; detail?: string }

export const owners = new WeakMap<THREE.Object3D, Owner>();
/** Objects constructed by a module before being attached (async builds). */
const created = new WeakMap<THREE.Object3D, Owner>();
export const cpuAcc = new Map<Owner, number>();
export const cpuFrame = { map: new Map<Owner, number>() };
export const knownOwners = new Map<string, Owner>();
export const installs = { wrapped: 0 };

let current: Owner | null = null;
let asyncOwner: Owner | null = null;
export let timing = false;
export const setTiming = (on: boolean) => { timing = on; };

export function owner(id: string, layer: string, path?: string, detail?: string): Owner {
  const key = `${layer}|${id}`;
  let o = knownOwners.get(key);
  if (!o) { o = { layer, id, path, detail }; knownOwners.set(key, o); }
  return o;
}

let installed = false;
export function installHooks() {
  if (installed) return;
  installed = true;
  const P = THREE.Object3D.prototype as any;
  const add = P.add;
  P.add = function (...objs: THREE.Object3D[]) {
    const who = current ?? asyncOwner;
    if (who) for (const o of objs) {
      if (!o?.isObject3D) continue;
      // Ownership sticks to the top of a subtree: tag whatever is attached to a container we did not create.
      const parentOwner = owners.get(this) ?? created.get(this);
      if (!parentOwner && (this.parent !== null || this.isScene)) { if (!owners.has(o)) owners.set(o, who); }
      else if (!created.has(o)) created.set(o, who);
    }
    return add.apply(this, objs);
  };
  const attach = P.attach;
  P.attach = function (o: THREE.Object3D) { const who = current ?? asyncOwner; if (who && o && !owners.has(o)) owners.set(o, who); return attach.call(this, o); };
}

export function lookupOwner(o: THREE.Object3D): Owner | undefined { return owners.get(o) ?? created.get(o); }

function timed<T>(who: Owner, fn: () => T): T {
  const prev = current; current = who;
  const t0 = timing ? performance.now() : 0;
  try { return fn(); } finally {
    if (timing) { const d = performance.now() - t0; cpuAcc.set(who, (cpuAcc.get(who) ?? 0) + d); if (!prev) cpuFrame.map.set(who, (cpuFrame.map.get(who) ?? 0) + d); }
    current = prev;
  }
}

export function wrapMethod(obj: any, key: string, who: Owner, measure = true) {
  const fn = obj?.[key];
  if (typeof fn !== 'function' || fn.__perf) return;
  const w = function (this: any, ...a: any[]) {
    if (measure) return timed(who, () => fn.apply(this, a));
    const prev = current; current = who;
    let r: any;
    try { r = fn.apply(this, a); } finally { current = prev; }
    if (r && typeof r.then === 'function') {
      const before = asyncOwner; asyncOwner = who;
      return r.finally(() => { if (asyncOwner === who) asyncOwner = before; });
    }
    return r;
  };
  (w as any).__perf = true;
  try { obj[key] = w; } catch { /* frozen */ }
}

export function wrapSystem(s: any, path?: string) {
  if (!s || s.__perf) return s;
  const layer = (path && !s.stub && layerFromPath(path)) || layerFromName(s.slot) || layerFromName(s.id) || 'other';
  const who = owner(s.id, layer, path);
  const init = s.init;
  if (typeof init === 'function' && !paceTried) try { s.init = function (this: any, c: any, ...a: any[]) { paceLoad(c?.renderer); return init.call(this, c, ...a); }; } catch { /* frozen */ }
  for (const k of ['init', 'onRaceStart', 'onCity', 'onRaceEnd', 'onQuality']) wrapMethod(s, k, who, false);
  for (const k of ['update', 'lateUpdate']) wrapMethod(s, k, who);
  return s;
}

function tagResult(r: any, who: Owner) {
  const o: THREE.Object3D | undefined = r?.isObject3D ? r : r?.object;
  if (o?.isObject3D) owners.set(o, who);
  if (r && !r.isObject3D) wrapMethod(r, 'update', who);
  return r;
}
function wrapBuild(obj: any, key: string, who: Owner) {
  const fn = obj?.[key];
  if (typeof fn !== 'function' || fn.__perf) return;
  const w = function (this: any, ...a: any[]) {
    const prev = current; current = who;
    let r: any;
    try { r = fn.apply(this, a); } finally { current = prev; }
    return r && typeof r.then === 'function' ? r.then((v: any) => tagResult(v, who)) : tagResult(r, who);
  };
  (w as any).__perf = true;
  try { obj[key] = w; } catch { /* frozen */ }
}

/** Called by the benchmark build around every discovered module's default export. */
export function wrapModule(path: string, mod: any): any {
  if (mod == null) return mod;
  installHooks(); installs.wrapped++;
  if (Array.isArray(mod)) return mod.map((m) => wrapModule(path, m));
  const layer = layerFromPath(path) ?? 'other';
  if (/\.(system|module)\.ts$/.test(path)) {
    if (typeof mod === 'function') return (...a: any[]) => wrapSystem(mod(...a), path);
    return wrapSystem(mod, path);
  }
  if (/\.layer\.ts$/.test(path)) {
    const who = owner(mod.id, layer === 'engine' ? layerFromName(mod.slot ?? mod.id) ?? layer : layer, path);
    wrapBuild(mod, 'build', who); wrapMethod(mod, 'init', who, false);
  } else if (/\.entity\.ts$/.test(path)) {
    const who = owner(`entity:${mod.types?.[0] ?? '?'}`, layer, path);
    wrapBuild(mod, 'create', who); wrapMethod(mod, 'update', who);
  } else if (/\/view\.ts$/.test(path)) {
    wrapBuild(mod, 'build', owner(`track:${path.split('/').at(-2)}`, 'tracks', path));
  } else if (/\/landmarks\//.test(path)) {
    wrapBuild(mod, 'build', owner(`landmark:${mod.id}`, 'landmarks', path));
  } else if (/\.hook\.ts$/.test(path)) {
    const who = owner(`sim:${mod.id}`, layer === 'other' ? 'gameplay' : layer, path);
    for (const k of ['input', 'preStep', 'postStep', 'lateStep', 'onEvent']) wrapMethod(mod, k, who);
  } else if (/controller\.ts$/.test(path) && typeof mod === 'function') {
    return (...a: any[]) => {
      const c = mod(...a); const who = owner('sim:controller', 'handling', path);
      for (const k of ['step', 'postStepAll']) wrapMethod(c, k, who);
      return c;
    };
  }
  return mod;
}

/** Wraps engine placeholders returned by the registry. */
export async function wrapAll(list: Promise<any[]>) { installHooks(); return (await list).map((s) => (s?.stub ? wrapSystem(s) : s)); }

/** The benchmark boots without ?manual so systems keep their normal amortised paths, but steps frames itself. */
/** Pacing of first draws while the benchmark loads. */
export let loadPace: LoadPace | null = null;
let paceTried = false;
export function paceLoad(r: THREE.WebGLRenderer | undefined) {
  if (paceTried || !r || typeof location === 'undefined') return;
  paceTried = true;
  loadPace = LoadPace.attach(r, new URLSearchParams(location.search));
}

export function holdLoop(app: { manual: boolean }) { if (new URLSearchParams(location.search).get('perf') === 'bench') app.manual = true; }
