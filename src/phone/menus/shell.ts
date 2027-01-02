/** Teardown hooks called by the UI shell and flow on phones. */
import type { Feature, FeatureDef, Ui } from '../../ui/core/types';
import { freeTree, releaseMenus } from './release';

/** The city map serves free roam, which phones leave out. Its tiles and city data are costly. */
const LEFT_OUT = 'map';

/** Every way into the city map asks whether its screen exists. */
export function phoneScreens<T>(defs: Map<string, T>): Map<string, T> {
  defs.delete(LEFT_OUT);
  return defs;
}

export function createPhoneFeature(d: FeatureDef, ui: Ui): Feature {
  return d.id === LEFT_OUT ? {} : d.create(ui);
}

/** A screen has closed for good. */
export function dropScreen(wrap: HTMLElement) {
  freeTree(wrap);
  for (const a of wrap.getAnimations?.({ subtree: true }) ?? []) a.cancel();
  wrap.replaceChildren();
}

/** The screen stack changed. With nothing open over a race, no menu art is needed. */
export function screensChanged(ui: Ui, depth: number) {
  if (depth === 0 && ui.race) releaseMenus('closed');
}

/** A race is about to load: free what the menus held. The loading screen keeps its own picture. */
export function beforeRaceLoad() { releaseMenus('loading'); }
