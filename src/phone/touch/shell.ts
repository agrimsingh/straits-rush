/** Access to the menu shell, which the public UI service does not expose. */
import type { GameOptions, WorldContext } from '../../core/world-types';
import { launchHooks } from '../../safeguards/launch';
import type { Catalog } from '../../ui/core/catalog';
import type { SettingsStore } from '../../ui/core/settings';
import { isTrial, scopeAssist } from './defaults';

type Device = 'keyboard' | 'gamepad' | 'mouse' | 'touch';
interface FlowLike {
  sel: { mode: string };
  fromMenu?: boolean;
  watching?: number;
  options?(trackId?: string): GameOptions;
}
export interface ShellLike {
  root: HTMLElement;
  catalog?: Catalog;
  hudRoot: HTMLElement;
  settings: SettingsStore;
  flow: FlowLike;
  menus?: boolean;
  demo?: boolean;
  input: { device: Device; setDevice(d: Device): void };
  play(e: { action: 'pause'; device: Device; repeat: boolean }): void;
  open(id: string, params?: Record<string, any>): void;
  reset(id?: string, params?: Record<string, any>): void;
}

export function findShell(): ShellLike | null {
  const s = (globalThis as { __ui?: ShellLike }).__ui;
  return s && typeof s.play === 'function' && s.settings && s.flow ? s : null;
}

/** Screens that belong to one chosen mode. Elsewhere the everyday assist choice applies. */
const MODE_SCREENS = new Set(['driver', 'kart', 'event', 'assist']);

/** Keep the Clock Run assist choice in step with where the player is, and keep auto-throttle out of the record class. */
export function bindShell(s: ShellLike): () => void {
  const scope = (mode: string | undefined) => scopeAssist(s.settings, isTrial(mode));
  const enter = (id: string | undefined, p?: Record<string, any>) => {
    if (!id) return;
    if (MODE_SCREENS.has(id)) scope(typeof p?.mode === 'string' ? p.mode : s.flow.sel.mode);
    else if (id === 'home' || id === 'title') scope(undefined);
  };
  const open = s.open, reset = s.reset, options = s.flow.options;
  s.open = function (id, p) { enter(id, p); return open.call(s, id, p); };
  s.reset = function (id, p) { enter(id, p); return reset.call(s, id, p); };
  if (options) s.flow.options = function (trackId) { scope(s.flow.sel.mode); return options.call(s.flow, trackId); };
  const hook = {
    before(_ctx: WorldContext, o: GameOptions) {
      if (!isTrial(o.mode) || !o.options) return;
      o.options.cruiseThrottle = false;
      if (o.options.assists) o.options.assists = { ...o.options.assists, cruise: false };
    },
  };
  launchHooks.push(hook);
  return () => {
    s.open = open; s.reset = reset; if (options) s.flow.options = options;
    const i = launchHooks.indexOf(hook); if (i >= 0) launchHooks.splice(i, 1);
  };
}

/** Pause the way the Escape key does. */
export function requestPause(ctx: WorldContext, s: ShellLike | null) {
  if (s) { s.play({ action: 'pause', device: 'touch', repeat: false }); return; }
  const ui = ctx.services.get<{ screen?: string | null }>('ui');
  if (ui) {
    for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true }));
    return;
  }
  ctx.game.pause(!ctx.game.paused);
}
