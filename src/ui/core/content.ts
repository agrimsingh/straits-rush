import { isPhone } from '../../phone/mode';
import { phoneHud } from '../../phone/hud/hooks';
import type { UiContent } from '../api';
import type { TrackDef } from '../../sim/trackTypes';
import samples from './sampleTracks.json';
import type { FeatureDef, ScreenDef } from './types';

type G<T> = Record<string, { default?: T | T[] }>;
const all = <T,>(g: G<T>): T[] => Object.keys(g).sort().flatMap((k) => [g[k].default ?? []].flat()) as T[];

// Fixes the cascade order of the UI's stylesheets. The bundler places glob imports ahead of plain ones,
// so this has to be a glob, and the first one, to come before every screen and feature.
import.meta.glob('./styles.ts', { eager: true });
const content = import.meta.glob<{ default?: UiContent | UiContent[] }>('../../**/*.ui.ts', { eager: true });
const screens = import.meta.glob<{ default?: ScreenDef | ScreenDef[] }>('../**/*.screen.ts', { eager: true });
const features = import.meta.glob<{ default?: FeatureDef | FeatureDef[] }>('../**/*.feature.ts', { eager: true });
const hooks = Object.keys(import.meta.glob(['../../sim/kart/controller.ts', '../../sim/race/**/*.hook.ts', '../../sim/race/**/*knockout*', '../../sim/race/**/*eliminat*', '../../sim/race/**/*last*train*']));

export const hasHookSupport = hooks.length > 0;
export const hasKnockout = hooks.some((h) => /knockout|eliminat|last.?train/i.test(h));
// Optional gameplay modules, present once the race systems are installed.
const gpMods = import.meta.glob<any>(['../../sim/race/cup/index.ts', '../../sim/race/classes/index.ts'], { eager: true });
export const gpCup: any = gpMods['../../sim/race/cup/index.ts']?.startCup ? gpMods['../../sim/race/cup/index.ts'] : null;
const gpClasses: any[] | undefined = gpMods['../../sim/race/classes/index.ts']?.CLASSES;
export const uiContent = (): UiContent[] => [...(gpClasses ? [{ speedClasses: gpClasses.map((c) => ({ id: c.id, name: c.name, pips: c.pips, scale: c.scale })) }] : []), ...all(content)];
export const screenDefs = () => new Map(all(screens).filter((s) => !isPhone() || (phoneHud.screen?.(s.id) ?? true)).map((s) => [s.id, s]));
export const featureDefs = () => all(features).filter((f) => !isPhone() || (phoneHud.feature?.(f.id) ?? true)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

/** Stand-in courses for reviewing menus with `?extras=1` before real tracks exist. */
export const sampleTracks = (): TrackDef[] => samples.map((s) => ({
  id: s.id, name: s.name, layout: s.closed ? 'circuit' : 'sprint', laps: s.laps, inCity: true, env: { timeOfDay: s.tod }, params: { area: s.area, sample: true },
  main: { id: 'main', points: Array.from({ length: s.pts.length / 2 }, (_, i) => ({ x: s.pts[i * 2], y: 4, z: s.pts[i * 2 + 1], width: 18 })) },
}));
