/** Shared pieces of the results, standings, records and knocked-out screens. */
import '../impact.css';
import './results.css';
import { art, crests, icon, trophy } from '../../brand';
import { cap, fmtDelta, fmtTime, h, suffix } from '../../core/dom';
import { navItem, type NavAction, type NavEvent } from '../../core/nav';
import { GOAL_TIERS, goalTier, type ClockGoals, type GoalTier } from '../../core/records';
import type { Screen, ScreenHandle, Ui } from '../../core/types';
import { fig, headline, HUES, kit, MODE_HUE } from '../kit';
import { comboFrame, courseFrame, courseShot, frameOf, M, preload, type Frame, type Move } from '../plates';

export type Kid = Node | string | number | false | null | undefined | Kid[];
export const METALS = ['gold', 'silver', 'bronze'];
export const METAL_HUE = ['#F2B705', '#C9D1D8', '#D98A4E'];
export const medal = (t: string | null | undefined) => (t ? METALS.indexOf(t) + 1 : 0);
export const hueOf = (mode: string) => MODE_HUE[mode] ?? HUES[0];
export const still = (e: NavEvent) => e.action === 'back';

export interface Act { label: string; run: () => unknown; sub?: string; id?: string; danger?: boolean; key?: NavAction }
export type Acts = (Act | false | null | undefined | '' | 0)[];

type Cand = Frame | null | Promise<Frame | null> | (() => Frame | Promise<Frame | null> | null);
/** First candidate that resolves and loads. */
export async function firstFrame(...list: Cand[]): Promise<Frame | null> {
  for (const c of list) {
    try {
      for (let f = await (typeof c === 'function' ? c() : c); f; f = (await f.fallback?.()) ?? null) if (await preload(f.src)) return { ...f, fallback: undefined };
    } catch { /* next */ }
  }
  return null;
}
/** Action plate of a course. */
export const trackShot = (ui: Ui, id: string) => () => courseShot(ui, id);
/** Open view of a course, with room for a kart in front. */
export const trackView = (ui: Ui, id: string) => () => courseFrame(ui, id);

/** The driver in their kart as a free-standing cut-out, cheering when asked. */
export function driverCut(ui: Ui, r: string, k: string, cheer = false) {
  const el = h('div.rs-cut', { 'aria-hidden': 'true' });
  const drawn = () => el.replaceChildren(art(ui, 'kart', k, { size: 'hero', racerId: r, anyCombo: true }));
  const list = M.combos?.[r], f = M.cutout && list?.length ? comboFrame(r, list.includes(k) ? k : list[0], cheer) : null;
  if (!f?.patch) drawn();
  else void preload(f.patch).then((ok) => { if (ok) { el.replaceChildren(h('img', { src: f.patch, alt: '', draggable: 'false' })); el.classList.add('has-cut'); } else drawn(); });
  return el;
}

export function page(ui: Ui, name: string, hue: string, staged = true) {
  const K = kit(ui, 'rs', { stage: staged });
  K.el.classList.add(`rs-${name}`);
  K.el.style.setProperty('--c', hue);
  if (staged) K.el.classList.add('is-staged');
  const back = h('div.rs-back', { 'aria-hidden': 'true' });
  K.el.prepend(back);
  let token = 0, dead = false;

  /** Show a backdrop on the shared stage, or in this screen when it has none. */
  async function show(f: Frame | null | Promise<Frame | null>, move: Move = 'in') {
    const my = ++token, fr = await f;
    if (dead || my !== token) return false;
    if (staged && K.st) { if (!fr) { K.st.clear(); return false; } return K.st.show(fr, move); }
    if (!fr) return false;
    back.replaceChildren(h('img', { src: fr.src, alt: '' }));
    return true;
  }

  const hero = h('section.rs-hero.rs-in'), board = h('section.rs-board'), body = h('div.rs-body', null, hero, board);
  const road = h('nav.rs-road', { 'aria-label': 'Actions' });
  const top = (left: Kid, right?: Kid) => { const m = K.mast(h('span.im-crumb', null, left), right ? h('div.rs-mast-r', null, right) : null); K.el.append(m); return m; };

  /** One action on the asphalt strip. */
  function act(a: Act, primary = false) {
    const b = h(`button.rs-act${primary ? '.is-main' : ''}${a.danger ? '.is-danger' : ''}`, { type: 'button' },
      h('span.rs-act-t', null, h('span.rs-act-l', null, a.label), a.sub && h('small', null, a.sub)),
      h('span.rs-act-k', null, a.key ? K.key(a.key) : K.key('confirm')));
    if (a.key) b.classList.add('has-key');
    return navItem(b, { id: a.id ?? a.label, primary, group: 'acts', onConfirm: () => {
      if (staged) K.st?.bump();
      if (!ui.settings.value.reducedMotion) b.animate([{ transform: 'scale(.94)' }, { transform: 'scale(1.05)', offset: 0.5 }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
      void a.run();
    } });
  }
  function actions(list: Acts) {
    const ok = list.filter(Boolean) as Act[];
    road.append(...ok.map((a, i) => act(a, i === 0)));
    road.style.setProperty('--n', String(ok.length));
    return road;
  }
  const mount = (...extra: (Node | false | null | undefined)[]) => { K.el.append(...extra.filter((x): x is Node => !!x), body, road); return K.el; };
  return { ...K, ui, back, show, hero, board, body, road, top, act, actions, mount, dispose: () => { dead = true; K.dispose(); } };
}
export type Page = ReturnType<typeof page>;

export function emptyScreen(ui: Ui): Screen {
  const P = page(ui, 'empty', HUES[0]);
  void P.show(firstFrame(frameOf('title')));
  P.top('Results');
  P.hero.append(headline('h1', 'No result to show'), h('p.im-copy', null, 'Finish a race and the times land here.'));
  P.actions([{ label: 'Home', run: () => ui.flow.quit() }]);
  return { el: P.mount(), onNav: still, dispose: P.dispose };
}

/** Giant finishing position. */
export function bigPlace(n: number, of?: number) {
  return h(`div.rs-place${n > 9 ? '.is-wide' : ''}`, { 'data-place': n, role: 'img', 'aria-label': `${n}${suffix(n)}${of ? ` of ${of}` : ''}` },
    h('span.rs-place-n', null, n), h('span.rs-place-s', null, h('b', null, suffix(n)), of ? h('small', null, `of ${of}`) : null));
}

export const kick = (b: Kid, t: Kid) => h('p.im-kick', null, b ? h('b', null, b) : null, h('span', null, t));
export const figs = (...f: Kid[]) => h('div.im-figs', null, f);
export { fig, HUES };
export const stamp = (t: string, tone = '') => h(`span.rs-stamp${tone ? '.' + tone : ''}`, null, t);

export function classMark(ui: Ui, id: string) {
  const c = ui.catalog.speedClass(id), max = Math.max(4, ui.catalog.speedClasses.length, c.pips);
  return h('span.rs-class', { 'data-pips': Math.min(4, c.pips), 'aria-label': `Class ${c.name}` }, h('span.rs-pips', { 'aria-hidden': 'true' }, Array.from({ length: max }, (_, i) => h('i', { class: i < c.pips ? 'on' : '' }))), c.name);
}

export function who(ui: Ui, x: { name?: string; racerId: string; kartId: string; isPlayer?: boolean }, note = '', tag = 'You') {
  return h('span.rs-who', null, h('span.im-face', null, art(ui, 'racer', x.racerId)),
    h('span.rs-name', null, h('b', null, h('span', null, x.name || ui.catalog.racer(x.racerId).name), x.isPlayer && h('em.rs-you', null, tag)), h('small', { class: note ? 'is-note' : '' }, note || ui.catalog.kart(x.kartId).name)));
}

export const pos = (n: number) => h('b.rs-pos', { 'data-place': n }, n);
export const num = (v: Kid, cls = '') => h(`span.rs-num${cls ? '.' + cls : ''}`, null, v);
export const lane = (i: number, cls: string, color: string, ...kids: Kid[]) => h('div.rs-lane', { role: 'row', class: cls, style: `--i:${Math.min(i, 12)};--rc:${color || '#888'}` }, kids);
export const laneHead = (...cols: Kid[]) => h('div.rs-lane.rs-th', { role: 'row' }, cols.map((c) => (c instanceof Node ? c : h('span', null, c))));
export const boardHead = (t: string, right?: Kid) => h('header.rs-bh', null, h('h2', null, t), right);

export function delta(d: number | null, digits = 3) {
  if (d === null) return num('–', 'rs-delta');
  return num([h('i', { 'aria-hidden': 'true' }, d < 0 ? '▲' : d > 0 ? '▼' : '='), fmtDelta(d, digits)], `rs-delta${d < 0 ? '.is-gain' : d > 0 ? '.is-loss' : ''}`);
}
export const fast = () => h('span.rs-fast', { title: 'Fastest', 'aria-label': 'Fastest' }, icon('bolt'));

/** Gold, silver and bronze targets; beaten ones are ticked. */
export function targets(g: ClockGoals, time?: number, earned: GoalTier | null = goalTier(g, time)) {
  const at = earned ? GOAL_TIERS.indexOf(earned) : GOAL_TIERS.length;
  return h('div.rs-targets', { role: 'list', 'aria-label': 'Target times' }, GOAL_TIERS.map((k, i) => h(`div.rs-target${i >= at ? '.is-won' : ''}`, { role: 'listitem', 'data-tier': k },
    h('small', null, cap(k), i >= at && h('span', { 'aria-label': 'Beaten' }, icon('check'))), h('b', null, fmtTime(g[k])))));
}

export function award(place: number, title: string, n: number | null, note: string, cupId?: string) {
  return h('div.rs-award', { 'data-tier': METALS[place - 1] ?? '' }, h('span.rs-cup', null, trophy(place, cupId)),
    h('div', null, h('div.rs-award-t', null, h('b', null, title), n !== null && crests(n)), note && h('small', null, note)));
}

/** Right stick scrolls; the player's row is brought into view once. */
export function scroller(ui: Ui, el: HTMLElement, outer?: HTMLElement) {
  let seen = false;
  const target = () => (el.scrollHeight > el.clientHeight + 2 || !outer ? el : outer);
  return (dt: number) => {
    if (!seen && el.isConnected) {
      seen = true;
      const me = el.querySelector<HTMLElement>('.is-me');
      if (me) { const y = me.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop; if (y + me.offsetHeight > el.clientHeight) el.scrollTop = y - el.clientHeight / 2; }
    }
    const y = ui.input.axes.ry; if (y) target().scrollTop += y * dt * 900;
  };
}
/** With the actions in one row, up and down step through them too. */
export function rowNav(ui: Ui, hd: ScreenHandle, road: HTMLElement, e: NavEvent) {
  if (e.action !== 'up' && e.action !== 'down') return false;
  const list = [...road.querySelectorAll<HTMLElement>('[data-nav]')];
  if (list.length < 2 || Math.abs(list[0].offsetTop - list[list.length - 1].offsetTop) > 4) return false;
  const n = list[list.indexOf(hd.focus.current!) + (e.action === 'up' ? -1 : 1)];
  if (n) { ui.sfx('move'); hd.focus.focus(n); }
  return true;
}
