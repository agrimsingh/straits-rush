/** One model and renderer per UI shell. */
import type { Ui } from '../core/types';
import { BaseMap } from './base';
import { MapModel } from './model';
import { paletteOf, type Palette } from './palette';

export interface MapKit { model: MapModel; base: BaseMap; pal: Palette; subs: Set<(p: Palette) => void>; stage: Stage | null }
/** Fixture dressing for the roam overlay. */
export interface Stage { freeze?: boolean; quiet?: boolean; mode?: string; station?: { name: string; codes: string[]; level?: string; next?: { line: string; to: string; eta: number }[] } }

const kits = new WeakMap<Ui, MapKit>();
export function kit(ui: Ui): MapKit {
  let k = kits.get(ui);
  if (k) return k;
  const model = new MapModel(ui), pal = paletteOf(ui.root);
  const made: MapKit = { model, base: new BaseMap(model.city, pal), pal, subs: new Set(), stage: null };
  model.colors = pal.tracks; model.fixedColors = pal.safe || pal.contrast;
  ui.on('settings', (key: string) => {
    if (key && !/colorSafe|highContrast|\*/.test(key)) return;
    made.pal = paletteOf(ui.root); made.base.setPalette(made.pal); model.colors = made.pal.tracks; model.fixedColors = made.pal.safe || made.pal.contrast; model.bump();
    for (const f of made.subs) f(made.pal);
  });
  kits.set(ui, (k = made));
  return made;
}
