/** Engine hooks for the phone version. Every export is a no-op or passes through on desktop. */
import type { GameParams } from '../../core/params';
import { QUALITY_PRESETS, type QualitySettings } from '../../core/quality';
import type { GameSystem, TrackView, WorldContext } from '../../core/world-types';
import { PHONE_BUDGET, PHONE_PIXEL_RATIO } from '../budget';
import { FULL_BUILD_KEY, PHONE_BUILD } from '../load/deferred';
import { isPhone, phoneSkippedWorld as skip } from '../mode';
import { publishLayout } from './layout';
import type { PhonePart } from './part';

type Sys = GameSystem | (() => GameSystem);
const partMods = import.meta.glob<PhonePart>('../*/part.ts', { import: 'default' });
const sysMods = import.meta.glob<{ default?: Sys | Sys[] }>('../**/*.phone.ts');
const viewMods = import.meta.glob<{ default?: (id: string, desktop: () => Promise<TrackView | null>) => Promise<TrackView | null> }>('../track/view.ts');

const CORE = ['input/input.system.ts', 'camera/chase.system.ts', 'ui/ui.system.ts', 'sim/race/modes/modes.system.ts', 'sim/race/cup/cup.system.ts'];
let parts: PhonePart[] = [];
let keep = new Set(CORE);

/** Loads the areas' settings. Runs once, before the App is built. */
export async function preparePhone(p: GameParams): Promise<void> {
  if (!isPhone()) return;
  parts = (await Promise.all(Object.keys(partMods).sort().map((k) => partMods[k]()))).filter(Boolean);
  keep = new Set([...CORE, ...parts.flatMap((x) => x.keep ?? [])]);
  skip.clear();
  for (const x of parts) for (const id of x.skipWorld ?? []) skip.add(id);
  if (PHONE_BUILD.kept) {
    const have = new Set(PHONE_BUILD.kept);
    if ([...keep].some((k) => !have.has(k) && /\.(system|module|layer|entity)\.ts$/.test(k))) {
      // The lean build left out a module some area keeps: use the full one for this session.
      try { sessionStorage.setItem(FULL_BUILD_KEY, '1'); location.reload(); await new Promise(() => {}); } catch { /* carry on without it */ }
    }
  }
  for (const f of [...PHONE_BUILD.early, ...Object.values(sysMods)]) f().catch(() => {});
  for (const x of parts) for (const [k, v] of Object.entries(x.params ?? {})) if (!p.raw.has(k)) p.raw.set(k, v);
  p.quality = 'low';
  document.documentElement.classList.add('phone');
  publishLayout();
  for (const x of parts) await x.before?.();
}

export function phoneQuality(p: GameParams): QualitySettings {
  const q = structuredClone(QUALITY_PRESETS.low);
  Object.assign(q, { pixelRatio: PHONE_PIXEL_RATIO, distanceScale: 0.5, streamRadius: 300, farRadius: 2000, maxTextureSize: PHONE_BUDGET.texture.max, memoryBudgetMB: 256 });
  q.custom.phone = true;
  for (const x of parts) x.quality?.(q, p);
  return q;
}

export async function setupPhone(ctx: WorldContext): Promise<void> {
  if (!isPhone()) return;
  const unskipped = Object.keys(PHONE_BUILD.world).filter((id) => !skip.has(id));
  if (unskipped.length) await (await import('../load/world')).loadSkippedWorld(unskipped);
  (await import('../load/loader')).attachLoader(ctx);
  for (const x of parts) await x.setup?.(ctx);
}

/** Filters a registry table keyed '../<path>'. On the phone, `*.phone.ts` systems join the kept desktop ones. */
export function phoneModules<M>(mods: Record<string, M>, systems = false): Record<string, M> {
  if (!isPhone()) return mods;
  const out: Record<string, M> = {};
  for (const k of Object.keys(mods)) if (keep.has(k.replace(/^\.\.\//, ''))) out[k] = mods[k];
  if (systems) Object.assign(out, sysMods);
  return out;
}

export function phoneAdmits(s: GameSystem, ctx: WorldContext): boolean {
  if (!isPhone()) return true;
  return parts.every((x) => x.adapt?.(s, ctx) !== false);
}

export async function phoneView(id: string, desktop: () => Promise<TrackView | null>): Promise<TrackView | null> {
  const load = viewMods['../track/view.ts'];
  const make = load && (await load()).default;
  return make ? make(id, desktop) : desktop();
}
