/** Pause: the frozen frame, graded, with the race state painted on it and actions on the road. */
import { h } from '../../core/dom';
import { navHandlers } from '../../core/nav';
import type { Screen, ScreenHandle, Ui } from '../../core/types';
import { pauseScreen as basePause } from '../../system/pause';
import { MODE_HUE, two } from '../kit';
import { dress, punch, tint, treated } from './frame';

export function pauseScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Screen {
  const base = basePause(ui, p, hd), el = dress(ui, base.el, 'pause');
  const q = (s: string) => el.querySelector<HTMLElement>(s);
  const mode = ui.flow.series ? 'gp' : ui.view?.mode ?? 'race';
  el.dataset.mode = mode;
  tint(el, MODE_HUE[mode] ?? MODE_HUE.race);

  const col = q('.sy-pause-col')!, head = col.querySelector('header')!, acts = q('.sy-acts')!, quick = q('.sy-quick'), card = q('.sy-status')!;
  card.style.removeProperty('--c');
  const lead = h('div.sx-lead'), side = h('div.sx-side');
  const narrow = matchMedia('(max-width: 1100px), (max-aspect-ratio: 1/1)');

  // The headline figure: position in a race, the clock in a run.
  const stats = card.querySelector<HTMLElement>(':scope > .sy-stats');
  const hero = stats && mode !== 'freeroam' ? (mode === 'timetrial' ? stats.lastElementChild : stats.querySelector('.sy-place')?.closest('.sy-stat')) as HTMLElement | null : null;
  if (hero) { hero.classList.add('sx-hero'); if (!stats!.children.length || stats!.children.length === 1) stats!.remove(); }

  const top = card.querySelector<HTMLElement>(':scope > .sy-errand, :scope > .sy-status-head')!;
  lead.append(head, top);
  if (hero) {
    lead.append(hero);
    const place = hero.querySelector('.sy-place'), sup = place?.querySelector('sup'), of = hero.querySelector('.sy-of');
    if (place && sup && of) place.append(h('span.sx-tail', null, sup, of));
  }
  for (const c of [...card.children]) {
    if (c.matches('.sy-course, .sy-city, .sy-table, .sy-laps, .sy-driver') || (c.matches('.sy-eyebrow') && c.nextElementSibling?.matches('.sy-table'))) side.append(c);
    else if (c.matches('.sy-stats') && lead.lastElementChild?.matches('.sy-stats')) lead.lastElementChild.append(...c.children);
    else lead.append(c);
  }
  if (!ui.view) lead.replaceChildren(head);

  const actEls = [...acts.children] as HTMLElement[];
  actEls.forEach((a, i) => { a.prepend(h('small.sx-n', { 'aria-hidden': 'true' }, two(i + 1))); a.style.setProperty('--i', String(i)); punch(ui, a); });
  const rows = quick ? [...quick.querySelectorAll<HTMLElement>('.sy-row')] : [];
  if (quick) {
    const tiles = h('div.sx-tiles');
    quick.insertBefore(tiles, rows[0] ?? null);
    tiles.append(...rows);
    rows.forEach((r) => punch(ui, r));
  }
  const road = h('div.sx-road', null, acts);
  el.replaceChildren(treated(), h('i.im-skid'), h('div.sx-field', null, lead, side), ...(quick ? [quick] : []), road);
  el.prepend(h('i.sx-flash'));

  const go = (x: HTMLElement | undefined) => { if (x && x !== hd.focus.current) { hd.focus.focus(x); ui.sfx('move'); } return true; };
  const near = (from: HTMLElement, list: HTMLElement[]) => {
    const c = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
    return [...list].sort((a, b) => Math.abs(c(a) - c(from)) - Math.abs(c(b) - c(from)))[0];
  };
  return {
    ...base,
    onNav(e) {
      const a = e.action, cur = hd.focus.current;
      if (a === 'map' || !cur || !['left', 'right', 'up', 'down'].includes(a)) return base.onNav?.(e);
      const d = a === 'right' || a === 'down' ? 1 : -1, horiz = a === 'left' || a === 'right';
      if (narrow.matches) {
        if (horiz) return base.onNav?.(e);
        const all = hd.focus.items();
        return go(all[(all.indexOf(cur) + d + all.length) % all.length]);
      }
      const i = actEls.indexOf(cur), j = rows.indexOf(cur);
      if (i >= 0) {
        if (horiz) return go(actEls[(i + d + actEls.length) % actEls.length]);
        return go(near(cur, rows));
      }
      if (j >= 0) {
        if (!horiz) return go(near(cur, actEls));
        // A stepper keeps left and right; stepping past its ends moves on.
        if (cur.classList.contains('sy-step')) {
          const pips = [...cur.querySelectorAll('.sy-pips i')], at = pips.findIndex((x) => x.classList.contains('on'));
          if (at + d >= 0 && at + d < pips.length) { navHandlers(cur)?.onAdjust?.(d as 1 | -1); ui.sfx('toggle'); return true; }
        }
        return go(rows[(j + d + rows.length) % rows.length]);
      }
    },
  };
}
