/** Auto-discovery of presentation modules. Nothing here needs editing to add content. */
import { phoneModules, phoneView } from '../phone/core/boot';
import { isPhone } from '../phone/mode';
import { loadGuard, reportLoadFailure, retryImport } from './loadGuard';
import type { EntityVisual, GameSystem, LandmarkModule, SandboxModule, StandaloneModule, TrackView, WorldLayer } from './world-types';

type Mod<T> = { default?: T | T[] };
const systemMods = import.meta.glob<Mod<GameSystem | (() => GameSystem)>>(['../**/*.system.ts', '../**/*.module.ts']);
const layerMods = import.meta.glob<Mod<WorldLayer>>(['../**/*.layer.ts']);
const landmarkMods = import.meta.glob<Mod<LandmarkModule>>(['../world/landmarks/[!_]*/index.ts', '../world/landmarks/[!_]*/landmark.ts'], { eager: true });
const sandboxMods = import.meta.glob<Mod<SandboxModule>>(['../**/*.sandbox.ts', '../**/*.scene.ts']);
const entityMods = import.meta.glob<Mod<EntityVisual>>('../**/*.entity.ts');
const viewMods = import.meta.glob<Mod<TrackView>>('../tracks/*/view.ts');
const trackDefs = import.meta.glob<Mod<{ id: string }>>('../tracks/*/track.ts', { eager: true });

const flat = <T>(m: Mod<T>): T[] => (m.default === undefined ? [] : Array.isArray(m.default) ? m.default : [m.default]);
/** Modules worth retrying. The value says whether losing one stops the game; vehicles have a stand-in. */
const ESSENTIAL: Record<string, boolean> = {
  '../world/roads/runtime/roads.layer.ts': true,
  '../vehicles/vehicles.system.ts': false,
};
const loadOne = <T>(k: string, load: () => Promise<Mod<T>>) =>
  (loadGuard.on && k in ESSENTIAL ? retryImport(k.split('/').pop()!.replace(/\.ts$/, ''), load, (m) => m.default !== undefined) : load());
async function loadAll<T>(mods: Record<string, () => Promise<Mod<T>>>, onError: (k: string, e: unknown) => void): Promise<T[]> {
  const keys = Object.keys(mods).sort();
  const res = await Promise.all(keys.map((k) => loadOne(k, mods[k]).then(flat<T>, (e) => { onError(k, e); if (ESSENTIAL[k]) reportLoadFailure('roads', e); return [] as T[]; })));
  return res.flat();
}
const logErr = (k: string, e: unknown) => console.error(`[registry] ${k}`, e);

export const SLOT_ORDER: Record<string, number> = { materials: -100, weather: -50, sky: -40, lighting: -30, water: -20, vehicles: 10, entities: 20, fx: 40, camera: 80, audio: 90, post: 100, ui: 110 };

/** Drop stubs whose slot is claimed; within a slot keep the single best non-stub. */
export function resolveSlots<T extends { id: string; slot?: string; stub?: boolean; priority?: number }>(list: T[], exclusive = true): T[] {
  const gone = new Set(list.filter((m) => !m.stub).flatMap((m) => (m as { replaces?: string[] }).replaces ?? []));
  if (gone.size) list = list.filter((m) => !(m.stub && (gone.has(m.slot ?? '') || gone.has(m.id))));
  const best = new Map<string, T>();
  for (const m of list) {
    if (!m.slot) continue;
    const cur = best.get(m.slot);
    if (!cur || (cur.stub && !m.stub) || (!!cur.stub === !!m.stub && (m.priority ?? 0) > (cur.priority ?? 0))) best.set(m.slot, m);
  }
  return list.filter((m) => !m.slot || best.get(m.slot) === m || (!exclusive && !m.stub));
}

export const systemOrder = (s: GameSystem) => s.order ?? SLOT_ORDER[s.slot ?? s.id] ?? 0;
/** `keep` filters before slots resolve, so a disabled system does not take its fallbacks with it. */
export async function loadSystems(fallbacks: GameSystem[] = [], onError = logErr, keep: (s: GameSystem) => boolean = () => true): Promise<GameSystem[]> {
  const mods = await loadAll(phoneModules(systemMods, true), onError);
  const all: GameSystem[] = [];
  for (const m of mods) {
    try { const s = typeof m === 'function' ? m() : m; if (s && keep(s)) all.push(s); } catch (e) { onError('system factory', e); }
  }
  all.push(...fallbacks.filter(keep));
  return resolveSlots(all).sort((a, b) => systemOrder(a) - systemOrder(b));
}
export const loadLayers = async (onError = logErr, replaced: string[] = []) => resolveSlots((await loadAll(phoneModules(layerMods), onError)).filter((l) => !(l.stub && (replaced.includes(l.slot ?? '') || replaced.includes(l.id)))), false);
export function landmarks(includeStubs = false): LandmarkModule[] {
  // Tolerate index files that export something other than a LandmarkModule.
  const all = Object.keys(landmarkMods).sort().flatMap((k) => flat(landmarkMods[k])).filter((l) => l && typeof l.build === 'function' && l.id && l.origin);
  return includeStubs || all.every((l) => l.stub) ? all : all.filter((l) => !l.stub);
}
export const loadSandboxes = (onError = logErr) => loadAll(sandboxMods, onError);
export async function loadEntityVisuals(onError = logErr): Promise<Map<string, EntityVisual>> {
  const map = new Map<string, EntityVisual>();
  for (const v of await loadAll(phoneModules(entityMods), onError)) for (const t of v.types) if (!map.has(t) || !v.stub) map.set(t, v);
  return map;
}
export function loadTrackView(id: string): Promise<TrackView | null> {
  return isPhone() ? phoneView(id, () => desktopView(id)) : desktopView(id);
}
async function desktopView(id: string): Promise<TrackView | null> {
  for (const [k, load] of Object.entries(viewMods)) {
    const d = trackDefs[k.replace(/view\.ts$/, 'track.ts')]?.default as { id: string } | undefined;
    if ((d?.id ?? k.split('/')[2]) === id) return flat(await load())[0] ?? null;
  }
  return null;
}
const standaloneMods = import.meta.glob<Mod<StandaloneModule>>('../**/*.standalone.ts');
export const loadStandalone = async () => loadAll(standaloneMods, logErr);
/** Fetch and evaluate modules that boot will need shortly. Errors surface when they are loaded for real. */
export function prefetchModules(track?: string) {
  for (const f of [...Object.values(phoneModules(entityMods)), ...Object.values(phoneModules(layerMods))]) f().catch(() => {});
  if (track) loadTrackView(track).catch(() => {});
}
export const hasTrackView = (id: string) => Object.keys(viewMods).some((k) => ((trackDefs[k.replace(/view\.ts$/, 'track.ts')]?.default as { id: string } | undefined)?.id ?? k.split('/')[2]) === id);
