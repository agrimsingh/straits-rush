import { createRace, tracks, type CreateRaceOpts } from '../../sim/registry';
import type { RaceConfig, RaceSim } from '../../sim/sim';
import { checksum } from './core/codec';
import type { RaceFactory } from './core/resim';

/*
 * Optional gameplay integration, found by glob so this folder builds without it.
 * Only the registered-content factory touches it.
 */
interface Store { get(k: string): string | null; set(k: string, v: string): void; remove(k: string): void; keys(p?: string): string[] }
interface StoreModule { getModeStore?: () => Store; setModeStore?: (s: Store | null) => void }
const storeMod = Object.values(import.meta.glob<StoreModule>('../../sim/race/modes/storage.ts', { eager: true }))[0];
const rosterMod = Object.values(import.meta.glob<{ default?: { modes?: { id?: string }[] } }>('../../sim/race/roster.json', { eager: true }))[0];

/** Copy-on-write view: reads see the player's save, writes stay in this scratch layer. */
function scratch(base: Store): Store {
  const over = new Map<string, string | null>();
  return {
    get: (k) => (over.has(k) ? over.get(k)! : base.get(k)),
    set: (k, v) => void over.set(k, v),
    remove: (k) => void over.set(k, null),
    keys: (p = '') => [...new Set([...base.keys(p), ...[...over.keys()].filter((k) => k.startsWith(p))])].filter((k) => !over.has(k) || over.get(k) !== null).sort(),
  };
}

/** Run `fn` with the game's persistent mode store swapped for a scratch copy. */
export function isolated<T>(fn: () => T): T {
  if (typeof storeMod?.getModeStore !== 'function' || typeof storeMod.setModeStore !== 'function') return fn();
  const real = storeMod.getModeStore();
  storeMod.setModeStore(scratch(real));
  try { return fn(); } finally { storeMod.setModeStore(real); }
}
/** Same, for asynchronous callers such as starting a race in the app. */
export async function isolatedAsync<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof storeMod?.getModeStore !== 'function' || typeof storeMod.setModeStore !== 'function') return fn();
  const real = storeMod.getModeStore(), mine = scratch(real);
  storeMod.setModeStore(mine);
  try { return await fn(); } finally { if (storeMod.getModeStore() === mine) storeMod.setModeStore(real); }
}

/** For re-simulation: skip background pacer generation, which does not affect physics. */
export const sandboxConfig = (c: RaceConfig): RaceConfig => {
  const { roamStore: _s, ...options } = c.options ?? {};
  return { ...c, options: { ...options, pacerBuild: 'never' } };
};
/** For pose playback: keep gameplay mode sessions out entirely. */
export const playbackConfig = (c: RaceConfig): RaceConfig => ({ ...c, options: { ...c.options, autoplay: !!c.options?.autoplay, modes: false } });

export const sandboxRace = (o: CreateRaceOpts & { config: RaceConfig }): RaceSim => isolated(() => createRace({ ...o, config: sandboxConfig(o.config) }));

/** Builds races from registered content. Refuses the registry's silent fallback to another track. */
export const raceFactory: RaceFactory = (track, config) => {
  if (!tracks.has(track)) throw new Error(`track '${track}' is not registered (have: ${[...tracks.keys()].join(', ')})`);
  return sandboxRace({ track, config });
};

export const knownModes = (): string[] => [...new Set(['race', 'gp', 'timetrial', 'freeroam', 'versus', 'battle', 'knockout', ...(rosterMod?.default?.modes ?? []).flatMap((m) => (m.id ? [m.id] : []))])];

const f = new Float64Array(1), b = new Uint8Array(8);
/** Identifies the JS engine's math results, which can differ in the last bit between runtimes. */
export function engineId(): string {
  const nav = (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent ?? '';
  let h = 0;
  for (let i = 1; i < 200; i++) {
    f[0] = Math.atan2(i * 0.37 - 30, i * 0.11) + Math.sin(i * 1.3) * Math.cos(i) + Math.exp(i / 90) + Math.pow(i, 0.37);
    b.set(new Uint8Array(f.buffer)); h = (h * 31 + checksum(b)) >>> 0;
  }
  const name = typeof document === 'undefined' ? `node-${(globalThis as any).process?.versions?.v8 ?? ''}` : (/(Firefox|Chrome|Version)\/[\d.]+/.exec(nav)?.[0] ?? 'browser');
  return `${name}:${h.toString(16)}`;
}
