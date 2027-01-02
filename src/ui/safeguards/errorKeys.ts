/** Hands menu input to an error screen that offers a choice; the menus' key handler would otherwise take it first. */
import { watchLoadError, type LoadErrorKeys } from '../../app/loadError';
import type { NavInput } from '../core/nav';

const MOVE = new Set(['Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const PRESS = new Set(['Enter', 'NumpadEnter']);
const PAD_MOVE = [12, 13, 14, 15];

export function bridgeErrorKeys(input: Pick<NavInput, 'capture'>, win: EventTarget = window): () => void {
  const down = new Set<string>();
  let keys: LoadErrorKeys | null = null, prev: NavInput['capture'] = null;
  const up = (e: Event) => { down.delete((e as KeyboardEvent).code); };
  const clear = () => down.clear();
  const take: NonNullable<NavInput['capture']> = (e) => {
    if (!keys) return prev?.(e) ?? false;
    if (e.button !== undefined) {
      if (PAD_MOVE.includes(e.button)) keys.move(); else if (e.button === 0) keys.press();
      return true;
    }
    const c = e.code ?? '';
    // Other keys pass on, so browser shortcuts keep working.
    if (!MOVE.has(c) && !PRESS.has(c)) return c === 'Space';
    const again = down.has(c);
    down.add(c);
    if (!again) { if (MOVE.has(c)) keys.move(); else keys.press(); }
    return true;
  };
  const stop = watchLoadError((k) => {
    if (k && !keys) { prev = input.capture; input.capture = take; }
    if (!k && keys && input.capture === take) input.capture = prev;
    keys = k; down.clear();
  });
  win.addEventListener('keyup', up, true);
  win.addEventListener('blur', clear);
  return () => {
    stop();
    if (keys && input.capture === take) input.capture = prev;
    keys = null;
    win.removeEventListener('keyup', up, true);
    win.removeEventListener('blur', clear);
  };
}
