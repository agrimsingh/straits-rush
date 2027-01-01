/** Lifecycle of a race launched from the menus, for guards that watch loads. */
import type { GameOptions, WorldContext } from '../core/world-types';

export interface LaunchHooks {
  /** Before the loading screen's work begins. Resolve false to abandon the launch. */
  before?(ctx: WorldContext, opts: GameOptions, quick: boolean): void | Promise<boolean>;
  /** The loading screen has lifted and the player has the race. */
  started?(ctx: WorldContext, opts: GameOptions): void;
  /** The launch threw and the player is back on the home screen. */
  failed?(ctx: WorldContext, opts: GameOptions, err: unknown): void;
}

export const launchHooks: LaunchHooks[] = [];

const each = (fn: (h: LaunchHooks) => void) => { for (const h of launchHooks) try { fn(h); } catch (err) { console.warn('[launch] hook failed', err); } };

export async function beforeLaunch(ctx: WorldContext, opts: GameOptions, quick: boolean): Promise<boolean> {
  for (const h of launchHooks) {
    try { if ((await h.before?.(ctx, opts, quick)) === false) return false; } catch (err) { console.warn('[launch] hook failed', err); }
  }
  return true;
}
export const launchStarted = (ctx: WorldContext, opts: GameOptions) => each((h) => h.started?.(ctx, opts));
export const launchFailed = (ctx: WorldContext, opts: GameOptions, err: unknown) => each((h) => h.failed?.(ctx, opts, err));
