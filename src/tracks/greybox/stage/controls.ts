import type { InputSource, MetaAction } from '../../../input/types';

export type UiAction = MetaAction | 'up' | 'down' | 'left' | 'right';

const KEYS: Record<string, UiAction> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };

/**
 * Polls the input source's meta actions and adds menu up/down navigation,
 * which the source does not provide. Also reports user gestures for audio unlock.
 */
export function createUiControls(input: InputSource, onGesture: () => void) {
  let pending: UiAction[] = [];
  let prevPad = 0;

  const onKey = (e: KeyboardEvent) => {
    onGesture();
    const tgt = e.target as HTMLElement | null;
    if (tgt && /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName)) return;
    const a = KEYS[e.code];
    if (a && !e.repeat && !e.metaKey && !e.ctrlKey) pending.push(a);
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', onGesture);

  function pollPad(): void {
    const p = Array.from(navigator.getGamepads?.() ?? []).find((g) => g?.connected);
    let bits = 0;
    if (p) {
      const y = p.axes[1] ?? 0;
      if (p.buttons[12]?.pressed || y < -0.6) bits |= 1;
      if (p.buttons[13]?.pressed || y > 0.6) bits |= 2;
      const x = p.axes[0] ?? 0;
      if (Math.abs(y) < 0.6 && (p.buttons[14]?.pressed || x < -0.6)) bits |= 4;
      if (Math.abs(y) < 0.6 && (p.buttons[15]?.pressed || x > 0.6)) bits |= 8;
    }
    const edge = bits & ~prevPad;
    prevPad = bits;
    if (edge & 1) pending.push('up');
    if (edge & 2) pending.push('down');
    if (edge & 4) pending.push('left');
    if (edge & 8) pending.push('right');
  }

  return {
    poll(): UiAction[] {
      pollPad();
      const src = input.pollActions();
      const out: UiAction[] = [...pending, ...src];
      pending = [];
      return out;
    },
    dispose() {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onGesture);
    },
  };
}
