import type { GameParams } from '../../core/params';
import type { QualitySettings } from '../../core/quality';
import type { GameSystem, WorldContext } from '../../core/world-types';

/**
 * What one area of the phone version asks of the engine. Each area default-exports one from
 * `src/phone/<area>/part.ts`. Keep these files light: they load before the renderer exists.
 */
export interface PhonePart {
  /** Desktop modules to keep, as paths under src/, e.g. 'vehicles/vehicles.system.ts' or 'vehicles/items/live.entity.ts'. */
  keep?: string[];
  /** `*.world.ts` ids to skip. */
  skipWorld?: string[];
  /** URL flags set for kept desktop code unless the address already has them. */
  params?: Record<string, string>;
  /** Adjust the renderer settings before the renderer exists. */
  quality?(q: QualitySettings, p: GameParams): void;
  /** Before the renderer exists. */
  before?(): void | Promise<void>;
  /** After the context exists and before any system starts. */
  setup?(ctx: WorldContext): void | Promise<void>;
  /** Adjust a kept desktop system before it starts. Return false to drop it. */
  adapt?(s: GameSystem, ctx: WorldContext): boolean | void;
}
