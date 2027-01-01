import { icon } from '../brand';
import { h } from '../core/dom';
import type { Screen, ScreenHandle, Ui } from '../core/types';
import { btn } from './kit';

export function confirmScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Screen {
  let res = false;
  const danger = !!p.danger && p.danger !== '0' && p.danger !== 'false';
  const pick = (v: boolean) => { res = v; hd.close(); };
  const cancel = btn(String(p.cancel || 'Cancel'), 'close', () => pick(false), { id: 'cancel', primary: danger, group: 'dialog' });
  cancel.dataset.sfx = 'back';
  const ok = btn(String(p.confirm || 'OK'), danger ? 'warn' : 'check', () => pick(true), { id: 'ok', primary: !danger, kind: danger ? 'danger' : 'primary', group: 'dialog' });
  const title = String(p.title || 'Are you sure?');
  const el = h(`div.sy-modal${danger ? '.is-danger' : ''}`, { onclick: (e: Event) => { if (e.target === el) { ui.sfx('back'); hd.close(); } } },
    h('div.sy-dialog', { role: 'alertdialog', 'aria-label': title },
      h('div.sy-dialog-top', null, h('span.sy-dialog-icon', null, icon(p.icon || (danger ? 'warn' : 'help'))), h('h2', null, title)),
      p.body ? h('p.sr-scroll', null, String(p.body)) : null,
      h('div.sy-actions', null, cancel, ok)));
  return {
    el,
    hints: () => [{ action: 'confirm', label: 'Select' }, { action: 'back', label: 'Cancel' }],
    onNav(e) {
      if (e.action === 'left' || e.action === 'up') { if (hd.focus.current !== cancel) { hd.focus.focus(cancel); ui.sfx('move'); } return true; }
      if (e.action === 'right' || e.action === 'down') { if (hd.focus.current !== ok) { hd.focus.focus(ok); ui.sfx('move'); } return true; }
      return e.action !== 'confirm' && e.action !== 'back' && e.action !== 'pause';
    },
    dispose: () => { if (typeof p.done === 'function') p.done(res); },
  };
}
