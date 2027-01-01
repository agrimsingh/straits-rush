import { createFallbackController } from '../../fallback/controller';
import type { KartController, RaceConfig, StepHooks } from '../../sim';

export type ControllerFactory = (config: RaceConfig) => KartController;

let custom: ControllerFactory | null = null;
let found: ControllerFactory | null | undefined;

function discovered(): ControllerFactory | null {
  if (found !== undefined) return found;
  try {
    const mods = import.meta.glob<{ default?: ControllerFactory }>('../../kart/controller.ts', { eager: true });
    found = Object.values(mods)[0]?.default ?? null;
  } catch {
    found = null; // plain Node without glob support
  }
  return found;
}
/** Override the controller used by standalone races. */
export const setControllerFactory = (f: ControllerFactory | null) => void (custom = f);
export const controllerFactory = (): ControllerFactory => custom ?? discovered() ?? (createFallbackController as ControllerFactory);

/** Hooks owned by the track runtime (transfers, updrafts, hazards), for standalone races. */
export function trackHooks(): StepHooks[] {
  try {
    const mods = import.meta.glob<{ default?: StepHooks | StepHooks[] }>('../../track/**/*.hook.ts', { eager: true });
    return Object.keys(mods).sort().flatMap((k) => mods[k].default ?? []);
  } catch {
    return [];
  }
}
