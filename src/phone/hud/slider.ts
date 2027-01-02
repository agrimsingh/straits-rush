/** Keeps a vertical swipe over a slider scrolling the list. */

export type Intent = 'wait' | 'drag' | 'scroll';
const SLOP = 8;

export function intent(dx: number, dy: number): Intent {
  const x = Math.abs(dx), y = Math.abs(dy);
  if (Math.max(x, y) < SLOP) return 'wait';
  return x > y * 1.2 ? 'drag' : 'scroll';
}

/**
 * Holds back the press on a slider until the finger clearly moves sideways or lifts in place.
 * The slider's own handlers then receive a replayed press.
 */
export function guardSliders(root: HTMLElement, signal: AbortSignal) {
  let held: { el: HTMLElement; id: number; x: number; y: number } | null = null;
  const o = { capture: true, signal };
  const replay = (type: string, e: PointerEvent, el: HTMLElement) => {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, clientX: e.clientX, clientY: e.clientY, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
  };
  const mine = (e: PointerEvent) => (e.isTrusted && held && e.pointerId === held.id ? held : null);

  root.addEventListener('pointerdown', (e) => {
    if (!e.isTrusted || e.pointerType === 'mouse') return;
    const el = (e.target as Element).closest?.<HTMLElement>('.sy-hit');
    if (!el) return;
    e.stopPropagation();
    held = { id: e.pointerId, el, x: e.clientX, y: e.clientY };
  }, o);
  root.addEventListener('pointermove', (e) => {
    const g = mine(e); if (!g) return;
    const i = intent(e.clientX - g.x, e.clientY - g.y);
    if (i === 'wait') return;
    held = null;
    if (i === 'drag') { replay('pointerdown', e, g.el); replay('pointermove', e, g.el); }
  }, o);
  root.addEventListener('pointerup', (e) => {
    const g = mine(e); if (!g) return;
    held = null;
    replay('pointerdown', e, g.el); replay('pointerup', e, g.el);
  }, o);
  root.addEventListener('pointercancel', (e) => { if (mine(e)) held = null; }, o);
  // Moving capture from the child under the finger to the slider must not end the drag.
  root.addEventListener('lostpointercapture', (e) => {
    const t = e.target as Element;
    if (e.pointerType !== 'mouse' && !t.classList?.contains('sy-hit') && t.closest?.('.sy-hit')) e.stopPropagation();
  }, o);
}
