/** Confirmation as a band of road thrown across the screen. */
import { h } from '../../core/dom';
import type { Screen, ScreenHandle, Ui } from '../../core/types';
import { confirmScreen as baseConfirm } from '../../system/confirm';
import { dress, punch } from './frame';

export function confirmScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Screen {
  const base = baseConfirm(ui, p, hd), el = dress(ui, base.el, 'confirm');
  const box = el.querySelector<HTMLElement>('.sy-dialog')!, acts = box.querySelector<HTMLElement>('.sy-actions')!;
  const copy = h('div.sx-ask');
  copy.append(...[...box.children].filter((c) => c !== acts));
  box.append(copy, acts);
  acts.querySelectorAll<HTMLElement>('[data-nav]').forEach((b) => punch(ui, b));
  return {
    ...base,
    onNav(e) {
      // Stacked on narrow screens with confirm on top.
      if ((e.action === 'up' || e.action === 'down') && matchMedia('(max-width: 520px)').matches) return base.onNav?.({ ...e, action: e.action === 'up' ? 'right' : 'left' });
      return base.onNav?.(e);
    },
  };
}
