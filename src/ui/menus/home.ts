import { art, icon, livePreview, logo, MODE_COLORS } from '../brand';
import type { ModeInfo } from '../core/catalog';
import { fmtTime, h, text } from '../core/dom';
import { navItem } from '../core/nav';
import type { Screen, Selection, Ui } from '../core/types';
import { btn, cupDots, cupProgress, fact, plural, start, trialClass } from './kit';

export function titleScreen(ui: Ui): Screen {
  return {
    el: h('div.mn-title', null,
      h('div.mn-title-main', null, h('div.mn-title-logo', null, logo()), h('p.mn-title-sub', null, 'The harbour city’s own racing league')),
      h('div.mn-press', null, h('span', null, 'Press any button')),
      h('div.mn-title-foot', null, 'Singapore · 1.28° N, 103.85° E')),
    onAnyKey: () => { ui.sfx('select'); ui.reset('home'); },
  };
}

const MODE_ICON: Record<string, string> = { race: 'flag', gp: 'trophy', timetrial: 'clock', freeroam: 'compass', knockout: 'train' };

function modeFact(ui: Ui, m: ModeInfo): Node | null {
  const c = ui.catalog;
  switch (m.mode) {
    case 'race': return fact('route', plural(c.tracks.length, 'track'));
    case 'gp': {
      if (ui.flow.savedCup?.()) return fact('trophy', 'Cup in progress');
      const won = c.cups.filter((k) => c.speedClasses.some((s) => (ui.records.trophy(k.id, s.id)?.place ?? 99) <= 3)).length;
      return fact('trophy', won ? `${won} of ${c.cups.length} won` : plural(c.cups.length, 'cup'));
    }
    case 'timetrial': {
      const set = c.tracks.filter((t) => ui.records.best(t.id, trialClass(ui.flow.sel.speedClass), ui.settings.assisted)).length;
      return fact(c.tracks.length === 1 && set ? 'medal' : 'clock', c.tracks.length === 1 && set ? fmtTime(ui.records.best(c.tracks[0].id, trialClass(ui.flow.sel.speedClass), ui.settings.assisted)!.time) : `${set}/${c.tracks.length} times set`);
    }
    case 'freeroam': return fact('train', 'Kart, foot or MRT');
    case 'knockout': return fact('users', '12 start, one wins');
    default: return m.kind ? fact('flag', m.kind) : null;
  }
}

const IN_PROGRESS: Record<string, string> = { knockout: 'Last Train is still in the workshop. It will open in a later update.' };

export function homeScreen(ui: Ui): Screen {
  const f = ui.flow, c = ui.catalog;
  const returning = ui.records.flag('menus.played', false) || c.cups.some((k) => c.speedClasses.some((s) => ui.records.trophy(k.id, s.id)));
  const last: Selection | null = f.hasLast ? { ...f.sel } : null;
  const desc = h('p.mn-home-desc'), descTitle = h('div.mn-eyebrow');
  const say = (k: string, d: string, locked = false) => { text(descTitle, k); text(desc, d); desc.classList.toggle('is-locked', locked); };

  let cont: HTMLElement | null = null;
  const cup = f.savedCup?.() ?? null;
  if (cup) {
    const g = cupProgress(ui, cup);
    cont = navItem(h('button.mn-continue.mn-continue--cup', { type: 'button', style: `--c:${cup.cup.color}` },
      h('div.mn-continue-bg', null, art(ui, 'track', cup.trackId, { size: 'hero', bare: true })),
      h('div.mn-continue-crest', null, art(ui, 'cup', cup.cup.id, { size: 'hero', color: cup.cup.color })),
      h('div.mn-continue-text', null, h('span.mn-eyebrow', null, `Continue cup · ${g.cls}`), h('span.mn-continue-title.sr-display', null, cup.cup.name),
        h('span.mn-continue-sub', null, `${g.race} · ${g.track}`), h('span.mn-continue-rank', null, icon('trophy'), `You’re ${g.standing}`), cupDots(cup)),
      h('span.mn-continue-go', null, icon('play'))),
      { id: 'continue', primary: true, onConfirm: () => void f.resumeCup?.(), onFocus: () => say('', '') });
  } else if (last) {
    const m = c.mode(last.mode), t = last.mode === 'freeroam' ? undefined : c.track(last.trackId), r = c.racer(last.racerId);
    cont = navItem(h('button.mn-continue', { type: 'button', style: `--c:${r.color}` },
      h('div.mn-continue-bg', null, t ? art(ui, 'track', t.id, { size: 'hero', bare: true, timeOfDay: last.mode === 'race' ? last.timeOfDay : undefined, weather: last.mode === 'race' ? last.weather : undefined }) : art(ui, 'mode', m.mode)),
      h('div.mn-avatar', null, art(ui, 'racer', r.id)),
      h('div.mn-continue-text', null, h('span.mn-eyebrow', null, 'Continue'), h('span.mn-continue-title.sr-display', null, t?.name ?? m.name),
        h('span.mn-continue-sub', null, [m.name, last.mode !== 'freeroam' && c.speedClass(last.mode === 'timetrial' ? trialClass(last.speedClass) : last.speedClass).name, r.name].filter(Boolean).join(' · '))),
      h('span.mn-continue-go', null, icon('play'))),
      { id: 'continue', primary: true, onConfirm: () => void start(ui, last), onFocus: () => say('', '') });
  }

  const first = c.modes.find((m) => m.available && m.mode === f.sel.mode) ?? c.modes.find((m) => m.available);
  const explain = (m: ModeInfo) => IN_PROGRESS[m.mode] && /soon/i.test(m.unavailableReason ?? 'soon') && c.tracks.length ? IN_PROGRESS[m.mode] : `${m.name} isn’t available right now${m.unavailableReason ? `: ${m.unavailableReason.toLowerCase()}` : ''}.`;
  const cards = c.modes.map((m) => {
    const locked = !m.available;
    const el = navItem(h(`button.mn-mode${locked ? '.is-locked' : ''}`, { type: 'button', style: `--c:${MODE_COLORS[m.mode] ?? 'var(--sr-channel)'}`, 'data-sfx': locked ? 'error' : undefined, 'aria-label': locked ? `${m.name}, unavailable` : m.name },
      h('div.mn-mode-art', null, art(ui, 'mode', m.mode)),
      h('div.mn-mode-text', null,
        h('span.mn-eyebrow', null, icon(locked ? 'lock' : MODE_ICON[m.mode] ?? 'flag'), locked ? m.unavailableReason ?? 'Unavailable' : m.kind),
        h('span.mn-mode-name.sr-display', null, m.name),
        h('span.mn-mode-tag', null, m.tagline),
        locked ? h('span.mn-mode-why', null, explain(m)) : modeFact(ui, m))), {
      id: m.mode, primary: !cont && m === first,
      onFocus: () => (locked ? say(`${m.name} · ${m.kind || 'Unavailable'}`, explain(m), true) : say(m.name, m.description || m.tagline)),
      onConfirm: () => {
        if (locked) { ui.toast({ text: `${m.name}: ${m.unavailableReason ?? 'unavailable'}`, sub: explain(m), icon: 'lock' }); return; }
        live.suspend(); f.setSel({ mode: m.mode }); ui.open('driver');
      },
    });
    return el;
  });

  const live = livePreview(ui);
  const garage = navItem(h('button.mn-garage', { type: 'button' }, h('div.mn-garage-art', null, live.el), h('div.mn-garage-text')), { id: 'garage', onConfirm: () => { live.suspend(); ui.open('driver', { garage: true }); }, onFocus: () => say('Garage', 'Swap your driver or kart for whatever comes next.') });
  const fillGarage = () => {
    const r = c.racer(f.sel.racerId), k = c.kart(f.sel.kartId);
    garage.style.setProperty('--c', r.color); live.show(r.id, k.id);
    garage.lastElementChild!.replaceChildren(h('span.mn-eyebrow', null, 'Your driver'), h('span.mn-garage-name.sr-display', null, r.name), h('span.sr-muted', null, k.name));
  };
  fillGarage();

  const link = (id: string, label: string, ic: string, d: string) => ui.has(id) && (id !== 'map' || c.mode('freeroam').available) && btn(label, ic, () => ui.open(id, id === 'map' ? { from: 'home' } : {}), { kind: 'ghost', cls: 'mn-link', onFocus: () => say(label, d) });
  const links = h('nav.mn-links', null,
    link('records', 'Records', 'medal', 'Your best Clock Run times and cup trophies.'),
    link('map', 'City map', 'map', 'Find a spot in the city and travel straight there.'),
    link('settings', 'Settings', 'settings', 'Graphics, sound, controls and assists.'),
    link('credits', 'Credits', 'credits', 'The data and tools behind the game.'));

  const grid = h('div.mn-modes', { style: `--n:${cards.length}` }, cards);
  return {
    el: h('div.mn-home', null,
      h('header.mn-home-top', null, h('div.mn-home-logo', null, logo()), links),
      h('div.mn-home-mid', null, h('div.mn-home-left', null, cont ?? h('div.mn-welcome', null, h('div.mn-eyebrow', null, returning ? 'Welcome back' : 'Welcome to the grid'), h('h1', null, returning ? 'Where to next?' : 'Pick your first outing'))), garage),
      h('div.mn-home-about', null, descTitle, desc), grid),
    hints: () => (ui.input.device === 'touch' ? [] : [{ action: 'move', label: 'Move' }, { action: 'confirm', label: 'Select' }]),
    onNav: (e) => {
      if (e.action === 'back' && ui.has('title') && !ui.race) { ui.sfx('back'); ui.reset('title'); return true; }
      if (e.action === 'map' && ui.has('map') && c.mode('freeroam').available) { ui.sfx('select'); ui.open('map', { from: 'home' }); return true; }
    },
    update: (dt) => { if (ui.input.axes.rx) live.rotate(ui.input.axes.rx * dt * 3); },
    onResume: () => { if (cup && !f.savedCup?.()) ui.reset('home'); else fillGarage(); },
    dispose: () => live.dispose(),
  };
}
