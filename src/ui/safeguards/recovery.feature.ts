/** Tells the player that quality was lowered after a failed load, and offers that after a failed launch. */
import '../redesign/impact.css';
import './recovery.css';
import { splash } from '../../app/splash';
import { clearRecovery, recoveryNotice, type RecoveryNotice } from '../../safeguards/recovery';
import { icon } from '../brand';
import { h, show } from '../core/dom';
import type { Feature, FeatureDef, Ui } from '../core/types';
import { bridgeErrorKeys } from './errorKeys';
import { NOTICE_S, NoticeClock, noticeCopy, watchLaunches } from './recovery';

function card(n: RecoveryNotice, close: () => void, undo: () => void) {
  const c = noticeCopy(n);
  // Pointer and touch only: the buttons never take focus from the menu underneath.
  const btn = (cls: string, label: string, on: () => void, ...kids: (Node | string)[]) =>
    h(`button.${cls}`, { type: 'button', tabindex: '-1', 'aria-label': label, onmousedown: (e: Event) => e.preventDefault(), onclick: (e: Event) => { e.stopPropagation(); on(); } }, kids);
  const life = h('i');
  const el = h('aside.rc', { 'data-layer': 'overlay', 'data-recovery-notice': n.reason, 'data-same': !c.drop, role: 'status', 'aria-live': 'polite' },
    h('div.rc-plate', null,
      h('div.rc-top', null, h('span.rc-kick', null, icon(n.reason === 'retry' ? 'restart' : 'warn'), c.kicker), btn('rc-x', 'Dismiss', close, icon('close'))),
      h('b.rc-title', null, c.title),
      c.drop && h('div.rc-drop', { 'aria-hidden': 'true' }, h('s', null, c.drop.from), h('i', null, '›'), h('em', null, c.drop.to)),
      h('p.rc-body', null, c.body),
      h('div.rc-foot', null, h('small', null, c.hint), c.drop && btn('rc-undo', `Undo and go back to ${c.drop.from}`, undo, 'Undo'))),
    h('div.rc-life', { 'aria-hidden': 'true' }, life));
  return { el, life };
}

export default { id: 'recovery', order: 90, create(ui: Ui): Feature {
  if (!ui.menus) return {};
  const unbridge = bridgeErrorKeys(ui.input);
  const n = recoveryNotice(), clock = new NoticeClock();
  let sync = () => {};
  const end = () => { clock.end(); sync(); };
  const unwatch = watchLaunches(ui, end);
  if (!n) return { dispose() { unbridge(); unwatch(); } };

  let out = false;
  const { el, life } = card(n, () => { ui.sfx('back'); end(); }, async () => {
    ui.sfx('select');
    const { from, to } = noticeCopy(n).drop!;
    const ok = await ui.confirm({ title: `Go back to ${from}?`, body: 'The game will reload with your earlier quality. If it struggles again, lower quality in Settings.', confirm: 'Restore and reload', cancel: `Keep ${to}`, danger: true });
    if (ok) { end(); clearRecovery(); location.reload(); }
  });
  // Only a moving mouse holds the notice; one resting where it appears does not.
  el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) clock.held = true; });
  el.addEventListener('pointerleave', () => { clock.held = false; });
  let seen = false, last = 0;
  sync = () => {
    if (out) return;
    if (clock.done) {
      out = true;
      if (!seen || ui.top === 'loading' || ui.race) { el.remove(); return; }
      el.classList.add('is-out');
      setTimeout(() => el.remove(), 220);
      return;
    }
    const on = clock.visible && !splash.shown;
    if (!on) clock.held = false;
    seen ||= on;
    show(el, on);
  };
  const screen = () => { clock.screen(ui.top); sync(); };
  screen();
  const offs = [ui.on('screen', screen), ui.on('settings', (k) => { if (k === 'quality') end(); })];
  return {
    el,
    update() {
      if (out) return;
      if (ui.race) clock.end();
      // Wall time, since the shell caps slow frames; long stalls and hidden tabs barely count.
      const now = performance.now(), dt = last ? Math.min(0.5, (now - last) / 1000) : 0;
      last = now;
      if (!splash.shown) clock.tick(dt);
      sync();
      life.style.transform = `scaleX(${(clock.left / NOTICE_S).toFixed(3)})`;
    },
    onRaceStart: end,
    dispose() { offs.forEach((f) => f()); unbridge(); unwatch(); },
  };
} } satisfies FeatureDef;
