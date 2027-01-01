/** Toasts and the fast-travel fade. */
import './overlay.css';
import { emblem, hasIcon, icon } from '../brand';
import type { UiToast } from '../api';
import { fmtDist, h, text, toggle } from '../core/dom';
import type { Destination, FeatureDef, Ui } from '../core/types';

const MAX = 2, QUEUE = 6, FADE_LIMIT = 20;
const TONE_ICON: Record<string, string> = { info: 'info', good: 'check', bad: 'warn', accent: 'trophy' };

export function toastIcon(t: UiToast): string {
  if (t.icon && hasIcon(t.icon)) return t.icon;
  const s = `${t.text} ${t.sub ?? ''}`;
  if (/^errand found/i.test(t.text)) return 'errand';
  if (/^unlocked:/i.test(t.text)) return t.sub === 'Horn' ? 'volume' : 'unlock';
  if (/^errand complete/i.test(t.text)) return /gold/i.test(t.text) ? 'trophy' : 'medal';
  if (/postcards? \d/i.test(s)) return 'postcard';
  if (/errands \d+\/\d+/i.test(t.sub ?? '')) return 'trophy';
  if (/^(cruise throttle|steering assist)/i.test(t.text)) return /assist/i.test(t.text) ? 'route' : 'speed';
  if (/controller/i.test(t.text)) return 'gamepad';
  return TONE_ICON[t.tone ?? 'info'] ?? 'info';
}
/** Give terse gameplay messages a headline. */
export function dress(t: UiToast): UiToast {
  const duel = /^Duel with (.+?)( · .*)?$/.exec(t.sub ?? '');
  if (duel && /^(Errand complete|Errand failed|The courier got away)/.test(t.text)) {
    const won = t.text.startsWith('Errand complete'), gold = /gold/i.test(t.text);
    return { ...t, text: won ? `Duel won${gold ? ': Gold' : ''}` : 'Duel lost', sub: `${won ? 'You beat' : t.text.startsWith('The') ? 'Outrun by' : 'Lost to'} ${duel[1]}${duel[2] ?? ''}`, icon: won ? (gold ? 'trophy' : 'flag') : 'warn', duration: t.duration ?? 5 };
  }
  return t.sub && /^Postcards \d+\/\d+$/.test(t.sub) && t.text !== 'Postcard found' ? { ...t, text: 'Postcard found', sub: `${t.text} · ${t.sub.slice(10)}`, icon: 'postcard' } : t;
}
export const toastTime = (t: UiToast) => (Number.isFinite(t.duration) && t.duration! > 0 ? Math.min(Math.max(t.duration!, 0.8), 30) : Math.min(6, 2.6 + (t.text.length + (t.sub?.length ?? 0)) * 0.025));

/** The map overlay owns place announcements during free roam in the city. */
export function mapHandlesAnnounce(ui: Ui) {
  return ui.flow.roaming && !!ui.ext('cityMap') && (ui.race?.track.def.inCity ?? true) !== false;
}

interface Live { key: string; el: HTMLElement; born: number; left: number; out: boolean }

export default { id: 'toasts', order: 100, create(ui) {
  // The shell starts on keyboard; touch-first devices should get the touch layout before the first tap.
  const q = ui.ctx.params.raw.get('device');
  if (q === 'touch' || (!q && typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches)) ui.input.setDevice('touch');
  const stack = h('div.sy-toasts', { role: 'status', 'aria-live': 'polite' });
  const name = h('div.sy-fade-name.sr-display'), sub = h('div.sy-fade-sub'), kicker = h('div.sy-fade-kicker', null, icon('travel'), 'Travelling to');
  const fade = h('div.sy-fade', { 'aria-hidden': 'true' }, h('div.sy-fade-body', null, h('div.sy-fade-mark', null, emblem()), kicker, name, sub, h('div.sy-fade-bar', null, h('i'))));
  const el = h('div.sy-layer', { 'data-layer': 'overlay' }, stack, fade);
  const live: Live[] = [];
  let held: UiToast[] = [];
  let fadeLeft = 0;

  const retire = (l: Live) => {
    if (l.out) return;
    l.out = true; live.splice(live.indexOf(l), 1);
    l.el.classList.add('is-out');
    setTimeout(() => l.el.remove(), ui.settings.value.reducedMotion ? 0 : 220);
  };
  const add = (raw: UiToast, hold = false) => {
    if (!raw || raw.text === undefined || raw.text === null || raw.text === '') return;
    const t = dress({ ...raw, text: String(raw.text), sub: raw.sub ? String(raw.sub) : undefined });
    if (fadeLeft > 0) { held.push(t); if (held.length > QUEUE) held.shift(); return; }
    const key = `${t.text}\n${t.sub ?? ''}`;
    const same = live.find((l) => l.key === key);
    if (same) { same.left = toastTime(t); same.el.classList.remove('is-bump'); void same.el.offsetWidth; same.el.classList.add('is-bump'); return; }
    // "Cruise throttle on/off" replaces its opposite.
    const stem = /^(.*) (on|off)$/i.exec(t.text)?.[1];
    if (stem) for (const l of [...live]) if (l.key.startsWith(stem + ' o')) retire(l);
    const tone = t.tone && TONE_ICON[t.tone] ? t.tone : 'info', time = toastTime(t);
    const life = h('i.sy-toast-life', { style: `animation-duration:${time}s` });
    const n = h(`div.sy-toast${hold ? '.is-held' : ''}`, { 'data-tone': tone }, h('span.sy-toast-icon', null, icon(toastIcon(t))), h('span.sy-toast-text', null, h('b', null, t.text), t.sub && h('small', null, t.sub)), life);
    stack.prepend(n);
    live.unshift({ key, el: n, born: performance.now(), left: hold ? Infinity : time, out: false });
    while (live.length > MAX) retire(live[live.length - 1]);
  };
  const cover = (to?: Partial<Destination>) => {
    const label = to?.label || (to && Number.isFinite(to.x) ? ui.ext('cityMap')?.districtAt?.(to.x, to.z) : '') || '';
    let dist = '', area = '';
    try {
      const k = ui.race?.sim.karts[ui.race.focus];
      if (k && to && Number.isFinite(to.x) && Number.isFinite(to.z)) { const d = Math.hypot(k.pos.x - to.x!, k.pos.z - to.z!); if (d > 50) dist = fmtDist(d); area = ui.ext('cityMap')?.districtAt?.(to.x, to.z) ?? ''; }
    } catch { /* optional detail */ }
    text(name, label); text(sub, [area !== label && area, dist].filter(Boolean).join(' · '));
    kicker.lastChild!.textContent = label ? 'Travelling to' : 'On the way';
    for (const l of [...live]) retire(l);
    fadeLeft = FADE_LIMIT; toggle(fade, 'is-on', true);
  };
  const uncover = () => {
    fadeLeft = 0; toggle(fade, 'is-on', false);
    const q = held; held = []; q.forEach((t) => add(t));
  };
  ui.provide('systemToasts', { hold: (t: UiToast) => add(t, true), cover: (to: Partial<Destination>) => { cover(to); fadeLeft = Infinity; } });
  const offs = [
    ui.on('toast', (t) => add(t)),
    ui.on('announce', (a) => { if (a?.title && !mapHandlesAnnounce(ui)) add({ text: a.title, sub: a.sub, icon: 'pin' }); }),
    // Notifications from play give way to the pause menu; ones raised alongside it stay.
    ui.on('screen', (s) => { if (s?.screen === 'pause' && !s.previous) for (const l of [...live]) if (performance.now() - l.born > 150 && l.left !== Infinity) retire(l); }),
    ui.on('travel', cover),
    ui.on('travelled', uncover),
  ];
  return {
    el,
    update(dt) {
      if (fadeLeft > 0 && (fadeLeft -= dt) <= 0) uncover();
      for (let i = live.length - 1; i >= 0; i--) if ((live[i].left -= dt) <= 0) retire(live[i]);
    },
    onRaceEnd() { if (fadeLeft > 0) { held = []; uncover(); } },
    dispose() { offs.forEach((f) => f()); },
  };
} } satisfies FeatureDef;
