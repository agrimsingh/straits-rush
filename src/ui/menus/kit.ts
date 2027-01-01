/** Shared building blocks for the menu screens. */
import './menus.css';
import type { WeatherKind } from '../../core/world-types';
import { classColor, crests, hasIcon, icon, iconSvg, trophy } from '../brand';
import { hasWater } from '../brand/scenes';
import type { TrackInfo } from '../core/catalog';
import { cap, fmtDist, fmtTime, h, ordinal, suffix, text, timeLabel } from '../core/dom';
import { navItem, type NavEvent } from '../core/nav';
import { GOAL_TIERS, goalTier, type ClockGoals, type GoalTier } from '../core/records';
import type { Series } from '../core/series';
import type { Selection, Ui } from '../core/types';
import { button, type BtnOpts } from '../core/widgets';

export function goBack(ui: Ui) {
  const depth = ui.root.querySelectorAll('.sr-screen').length;
  if (depth > 1 || (ui.race && !ui.flow.outcome)) ui.close(); else ui.reset('home');
}
export const backer = (ui: Ui) => (e: NavEvent) => {
  if (e.action !== 'back' || ui.root.querySelectorAll('.sr-screen').length > 1) return false;
  ui.sfx('back'); goBack(ui); return true;
};

export const btn = (label: string, ic: string, on: () => void, o: BtnOpts = {}) => button(label, on, { icon: iconSvg(ic), id: label, ...o, cls: `mn-btn ${o.cls ?? ''}` });

export function eyebrow(t: string, ic?: string) { return h('div.mn-eyebrow', null, ic && icon(ic), t); }

/** Page frame with heading, optional step trail and body. */
export function page(ui: Ui, kind: string, title: string, sub: string | Node, body: Node, aside?: Node | null) {
  return h(`div.mn-page.mn-${kind}`, null,
    h('header.mn-head', null,
      h('button.mn-backbtn', { type: 'button', tabindex: '-1', 'aria-label': 'Back', onclick: () => ui.input.emit('back') }, icon('back')),
      h('div.mn-titles', null, h('div.mn-eyebrow', null, sub), h('h1', null, title)),
      aside && h('div.mn-head-aside', null, aside)),
    h('div.mn-body', null, body));
}

export function steps(at: number) {
  return h('ol.mn-steps', null, ['Mode', 'Driver', 'Event'].map((s, i) => h('li', { class: i === at ? 'on' : i < at ? 'done' : '' }, h('b.sr-mono', null, i + 1), s)));
}

export interface Opt<T> { v: T; label: string; icon?: string }
/** Left/right selector. Clicks on the arrows adjust; clicking elsewhere advances. */
export function stepper<T>(ui: Ui, label: string, opts: () => Opt<T>[], get: () => T, set: (v: T) => void, note?: () => string) {
  const val = h('span.mn-step-val'), sub = h('span.mn-step-note');
  const idx = (o: Opt<T>[]) => Math.max(0, o.findIndex((x) => x.v === get()));
  const draw = () => { const o = opts(), c = o[idx(o)]; val.replaceChildren(...(c?.icon ? [icon(c.icon)] : []), c?.label ?? ''); text(sub, note?.() ?? ''); };
  const adj = (d: number) => { const o = opts(); if (!o.length) return; set(o[(idx(o) + d + o.length) % o.length].v); draw(); };
  const el = navItem(h('div.mn-step', { 'data-noclick': '', 'aria-label': label },
    h('span.mn-step-label', null, label, sub),
    h('span.mn-step-ctl', null, h('span.mn-arrow', { 'data-d': '-1' }, icon('left')), val, h('span.mn-arrow', { 'data-d': '1' }, icon('right')))),
    { onAdjust: adj, id: label });
  el.addEventListener('click', (e) => { const a = (e.target as Element).closest<HTMLElement>('[data-d]'); ui.sfx('toggle'); adj(a ? Number(a.dataset.d) : 1); });
  draw();
  return Object.assign(el, { redraw: draw });
}

export const TIMES: Opt<number | undefined>[] = [
  { v: undefined, label: 'Default', icon: 'clock' }, { v: 6.8, label: 'Dawn', icon: 'dusk' }, { v: 9.5, label: 'Morning', icon: 'sun' }, { v: 12.5, label: 'Midday', icon: 'sun' },
  { v: 15.5, label: 'Afternoon', icon: 'sun' }, { v: 18.3, label: 'Golden hour', icon: 'dusk' }, { v: 19.3, label: 'Dusk', icon: 'dusk' }, { v: 21.5, label: 'Night', icon: 'moon' },
];
export const WEATHERS: Opt<WeatherKind | undefined>[] = [
  { v: undefined, label: 'Default', icon: 'layers' }, { v: 'clear', label: 'Clear', icon: 'sun' }, { v: 'cloudy', label: 'Cloudy', icon: 'cloud' },
  { v: 'overcast', label: 'Overcast', icon: 'cloud' }, { v: 'haze', label: 'Haze', icon: 'haze' }, { v: 'rain', label: 'Rain', icon: 'rain' }, { v: 'storm', label: 'Storm', icon: 'storm' },
];
export const timeIcon = (t?: number) => (t === undefined ? 'clock' : t < 5.5 || t >= 20 ? 'moon' : t < 8 || t >= 17.5 ? 'dusk' : 'sun');
const raceHooks = Object.keys(import.meta.glob(['../../sim/race/**/*.hook.ts', '../../sim/ai/**/*.hook.ts']));
export const hasAiLevels = (ui: Ui) => raceHooks.length > 0 || ui.demo;
/** Echo racing exists once gameplay ships a clock-run module. */
export const hasEchoes = (ui: Ui) => raceHooks.some((k) => /clock|echo|ghost|trial/i.test(k)) || ui.demo;
export const trialClass = (c: string) => (c === 'expert' ? 'expert' : 'standard');
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const fact = (ic: string, t: string | Node) => h('span.mn-fact', null, icon(ic), t);
export const layoutLabel = (t: TrackInfo, laps?: number) => (t.layout === 'sprint' ? 'Point to point' : plural(laps ?? t.laps, 'lap'));

export function trackFacts(t: TrackInfo, o: { laps?: number; time?: number; weather?: string } = {}) {
  const time = o.time ?? t.timeOfDay, w = o.weather ?? t.weather;
  return h('div.mn-facts', null, fact(t.layout === 'sprint' ? 'flag' : 'lap', layoutLabel(t, o.laps)), t.length > 0 && fact('ruler', fmtDist(t.length)),
    time !== undefined && fact(timeIcon(time), timeLabel(time)), w && w !== 'clear' && fact(hasIcon(w) ? w : 'cloud', cap(w)), hasWater(t) && waterKey());
}

export const waterKey = () => h('span.mn-fact.mn-waterkey', { title: 'Blue stretches of the track are on water' }, h('i', { 'aria-hidden': 'true' }), 'Water');

/** Gold, silver and bronze targets; those beaten by `time` are ticked. */
export function goalRow(g: ClockGoals, time?: number, earned: GoalTier | null = goalTier(g, time)) {
  const at = earned ? GOAL_TIERS.indexOf(earned) : GOAL_TIERS.length;
  return h('div.mn-targets', { role: 'list', 'aria-label': 'Target times' }, GOAL_TIERS.map((k, i) => h(`div.mn-target${i < at ? '' : '.is-won'}`, { role: 'listitem', 'data-tier': k },
    h('span.mn-target-name', null, icon('medal'), cap(k), i >= at && h('span.mn-target-tick', { 'aria-label': 'Beaten' }, icon('check'))), h('span.sr-mono', null, fmtTime(g[k])))));
}

export function place(n: number, cls = '') { return h(`div.mn-place${cls ? '.' + cls : ''}`, { 'data-place': n }, h('span.mn-place-n', null, n), h('span.mn-place-s', null, suffix(n))); }

export function classChip(ui: Ui, id: string) {
  const c = ui.catalog.speedClass(id);
  return h('span.mn-fact.mn-chip', { style: `--c:${classColor(c.pips)}` }, pips(c.pips, Math.max(4, ui.catalog.speedClasses.length)), c.name);
}
export const pips = (n: number, max = 4) => h('span.mn-pips', { 'aria-hidden': 'true' }, Array.from({ length: max }, (_, i) => h('i', { class: i < n ? 'on' : '' })));

export function trophyLine(ui: Ui, cupId: string, cls: string) {
  const r = ui.records.trophy(cupId, cls);
  if (!r) return null;
  return h('span.mn-trophyline', null, r.place <= 3 && trophy(r.place, cupId), r.place === 1 ? crests(r.crests) : h('span', null, `Best: ${r.place}${suffix(r.place)}`));
}

/** Wording for a cup in progress. */
export function cupProgress(ui: Ui, s: Series) {
  const me = s.player, t = ui.catalog.track(s.trackId);
  return { cls: ui.catalog.speedClass(s.speedClass).name, race: `Race ${s.round + 1} of ${s.rounds}`, track: t?.name ?? '', standing: me ? `${ordinal(me.rank)} · ${me.points} ${me.points === 1 ? 'pt' : 'pts'}` : '' };
}

export const cupDots = (s: Series) => h('span.mn-dots', { 'aria-label': `${s.round} of ${s.rounds} races done` }, s.cup.trackIds.map((_, i) => h('i', { class: i < s.round ? 'on' : '' })));

/** Launch from the menus, returning to the city afterwards when opened from free roam. */
export async function start(ui: Ui, p?: Partial<Selection>) {
  const s = p ? (p = { aiLevel: undefined, laps: undefined, timeOfDay: undefined, weather: undefined, ...p }) as Selection : ui.flow.sel;
  if (s.laps && ui.catalog.track(s.trackId)?.layout === 'sprint') { if (p) p.laps = undefined; else ui.flow.setSel({ laps: undefined }); }
  if (!ui.records.flag('menus.played', false)) ui.records.setFlag('menus.played', true);
  if (ui.flow.roaming && (p?.mode ?? ui.flow.sel.mode) !== 'freeroam') return ui.flow.launchFromRoam(p ?? {});
  return ui.flow.launch(p);
}

/** Leave a finished race for another menu, keeping a way back. */
export function leaveTo(ui: Ui, id: string, stack: string[] = []) {
  ui.flow.quit('home');
  for (const s of [...stack, id]) if (ui.has(s)) ui.open(s);
}

export type Kid = Node | string | false | null | undefined;
export function replace(el: HTMLElement, ...kids: Kid[]) { el.replaceChildren(...kids.filter((k): k is Node | string => !!k)); }

/** Clock Runs use their own class; leave an unrelated racing class untouched. */
export function startTrial(ui: Ui, trackId: string, cls: string) {
  const p: Partial<Selection> = { mode: 'timetrial', trackId };
  if (trialClass(ui.flow.sel.speedClass) !== cls) p.speedClass = cls;
  const { laps, aiLevel, timeOfDay, weather } = ui.flow.sel;
  return start(ui, { laps, aiLevel, timeOfDay, weather, ...p });
}
