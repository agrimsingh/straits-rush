import './event.css';
import { art, crests, hasIcon, icon, trophy } from '../brand';
import type { CoursePhoto } from '../brand/courseArt';
import { hasWater } from '../brand/scenes';
import { engineMode, type CupInfo, type TrackInfo } from '../core/catalog';
import { cap, fmtDist, fmtTime, h, ordinal, show, text, timeLabel, toggle } from '../core/dom';
import { cutsText, knockoutCuts, legWord } from '../core/knockout';
import { GOAL_TIERS, goalTier } from '../core/records';
import { ratingGaps } from '../core/series';
import type { Hint, Screen, Selection, Ui } from '../core/types';
import { cupProgress, goBack, hasAiLevels, hasEchoes, layoutLabel, plural, replace, start, startTrial, timeIcon, TIMES, trialClass, WEATHERS, type Kid, type Opt } from '../menus/kit';
import { aimAtKart, backdropFor, moodOf, routeMap, thumb } from './event-art';
import { Controls, replay, stepper, type Ctl, type Stepper, type Zone } from './event-controls';
import { headline, HUES, kit, MODE_HUE, mv, two } from './kit';
import type { Move } from './plates';

const VERB: Record<string, string> = { race: 'Start race', gp: 'Start cup', timetrial: 'Start run', freeroam: 'Head out', knockout: 'Start' };
const HEAT = ['#1FA36A', '#F2B705', '#F07A1A', '#E8432A'];
const onOff = (): Opt<boolean>[] => [{ v: false, label: 'Off' }, { v: true, label: 'On' }];
const fig = (v: string, l: string, ic?: string) => h('div.ev-fig', null, h('b', null, v), h('small', null, ic && icon(ic), l));
const tag = (t: string, ic?: string) => h('div.ev-tag', null, ic && icon(ic), t);

export function eventScreen(ui: Ui, p: Record<string, any>): Screen {
  const K = kit(ui, 'event'), f = ui.flow, c = ui.catalog, s = f.sel;
  if (typeof p.mode === 'string') s.mode = engineMode(p.mode);
  if (typeof p.track === 'string' && c.track(p.track)) s.trackId = c.track(p.track)!.id;
  if (typeof p.cup === 'string' && c.cup(p.cup)) s.cupId = p.cup;
  const mode = c.mode(s.mode), M = mode.mode, roam = M === 'freeroam', cup = M === 'gp', trial = M === 'timetrial', heat = M === 'race', elim = M === 'knockout';
  const env = heat || roam;
  const track = (): TrackInfo | undefined => c.track(s.trackId) ?? c.tracks[0];
  const theCup = (): CupInfo | undefined => c.cup(s.cupId) ?? c.cups[0];
  if (!roam && track() && !c.track(s.trackId)) s.trackId = track()!.id;
  if (cup && theCup()) s.cupId = theCup()!.id;
  let tcls = trialClass(s.speedClass);
  const cls = () => (trial ? tcls : s.speedClass);
  const setCls = (id: string) => { if (trial) tcls = id; else f.setSel({ speedClass: id }); };
  const best = (id: string) => ui.records.best(id, cls(), ui.settings.assisted);
  const open = c.allTracks.find((x) => x.layout === 'open');
  const empty = !roam && (!track() || (cup && !theCup()));
  const saved = cup ? f.savedCup?.() ?? null : null;
  const verb = saved ? 'Start another cup' : VERB[M] ?? 'Start';

  K.el.classList.add('ev');
  K.el.dataset.mode = M;
  K.el.style.setProperty('--c', MODE_HUE[M] ?? HUES[0]);
  toggle(K.el, 'has-saved', !!saved);

  const C = new Controls(ui, (x) => { K.el.dataset.zone = x.zone; if ((heat || trial) && x.zone !== 'opts') setOpen(false); });
  const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-aspect-ratio: 1/1)').matches;

  // ---------- launch
  let busy = false, gone = false;
  const settle = () => { busy = false; };
  const depart = (run: () => unknown) => {
    if (busy) return;
    busy = true;
    void Promise.resolve().then(run).finally(settle);
  };
  const launch = () => {
    if (busy || empty) return;
    const go = () => depart(() => (trial ? startTrial(ui, s.trackId, cls()) : start(ui)));
    const automated = navigator.webdriver && !ui.ctx.params.raw.has('assistPrompt');
    if (!ui.settings.value.assistOffered && !automated && ui.has('assist')) {
      ui.open('assist', { done: (v: boolean) => { ui.settings.set('steerAssist', v); ui.settings.set('assistOffered', true); go(); } });
    } else go();
  };
  const face = (r: string) => h('span.ev-face', null, art(ui, 'racer', r));
  const who = (r: string, k: string) => `${c.racer(r).name} · ${c.kart(k).name}`;
  const goLabel = h('span.ev-go-text');
  const goEl = h(`button.im-go.ev-go${saved ? '.ev-go--alt' : ''}`, { type: 'button' }, goLabel, !empty && K.key('alt2'), h('i.im-arr', null, '›'));
  let whoKey = '';
  const drawWho = () => {
    const k = s.racerId + '|' + s.kartId; if (k === whoKey) return; whoKey = k;
    goEl.querySelector('.ev-face')?.remove();
    goEl.prepend(face(s.racerId));
    goLabel.replaceChildren(h('b', null, verb), h('small', null, who(s.racerId, s.kartId)));
  };
  drawWho();

  let resume: Ctl | null = null, savedEl: HTMLElement | null = null;
  if (saved) {
    const g = cupProgress(ui, saved), me = saved.player;
    const el = h('button.im-go.ev-go', { type: 'button' }, me && face(me.racerId),
      h('span.ev-go-text', null, h('b', null, 'Continue cup'), me && h('small', null, who(me.racerId, me.kartId))), K.key('confirm'), h('i.im-arr', null, '›'));
    resume = C.add(el, 'resume', 'go', { press: () => { ui.sfx('select'); depart(() => f.resumeCup?.()); } });
    savedEl = h('section.ev-saved', { style: `--k:${saved.cup.color}` },
      h('span.ev-crest', null, art(ui, 'cup', saved.cup.id, { size: 'hero', color: saved.cup.color })),
      h('div', null, tag('Cup in progress'), h('b', null, saved.cup.name), h('span', null, [g.cls, g.standing].filter(Boolean).join(' · ')), h('span', null, `Next: ${[g.race, g.track].filter(Boolean).join(' · ')}`)));
  }
  const go = C.add(goEl, 'go', 'go', { off: empty, press: () => { ui.sfx('select'); launch(); } });
  const primary = () => resume ?? go;
  const launchEl = h('div.ev-launch', null, h('div.ev-gos', null, resume?.el, goEl));

  // ---------- picker
  const ids = roam || empty || (cup && c.cups.length < 2) ? [] : cup ? c.cups.map((k) => k.id) : c.tracks.map((t) => t.id);
  const curId = () => (cup ? theCup()?.id : track()?.id);
  const strip = h('div.ev-strip', { role: 'listbox', 'aria-label': cup ? 'Cups' : 'Tracks' });
  const count = h('div.ev-count');
  const trophyOf = (id: string, short = false) => {
    const r = ui.records.trophy(id, cls());
    if (!r) return null;
    const name = ['Gold', 'Silver', 'Bronze'][r.place - 1];
    return h('span.ev-trophy', null, r.place <= 3 && trophy(r.place, id), r.place === 1 ? [!short && h('span', null, name), crests(r.crests)] : h('span', null, `Best ${ordinal(r.place)}`));
  };
  const choose = (id: string, d: number) => {
    if (busy || id === curId()) return;
    f.setSel(cup ? { cupId: id } : { trackId: id });
    refresh(d); stage(mv(d)); reveal(true);
  };
  const picks = ids.map((id, i) => {
    const k = cup ? c.cup(id)! : null, t = c.track(k ? k.trackIds[0] ?? '' : id);
    const extra = h('small.ev-extra');
    const el = h('button.ev-pick', { type: 'button', role: 'option', style: `--i:${Math.min(i, 8)};--k:${k?.color ?? 'var(--c)'}` },
      h('span.ev-shot', null, thumb(ui, t), k && h('span.ev-crest', null, art(ui, 'cup', id, { size: 'hero' })), h('i.ev-no', null, two(i + 1)), saved?.cup.id === id && h('em.ev-live', null, 'In progress')),
      h('span.ev-name', null, h('b', null, k?.name ?? t!.name), extra));
    const ctl = C.add(el, 'pick:' + id, 'picks', {
      enter: () => choose(id, i - ids.indexOf(curId() ?? '')),
      press: (by) => {
        const same = id === curId();
        choose(id, i - ids.indexOf(curId() ?? ''));
        ui.sfx('select');
        if (by === 'key' || (same && ui.input.device !== 'touch')) C.focus(saved && id === saved.cup.id ? resume : go, true);
      },
    });
    strip.append(el);
    return { id, ctl, extra, k, t };
  });
  const pickCtl = () => picks.find((x) => x.id === curId())?.ctl ?? picks[0]?.ctl;
  const reveal = (smooth: boolean) => {
    const el = pickCtl()?.el; if (!el || !strip.isConnected) return;
    const left = el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2;
    strip.scrollTo({ left, behavior: smooth && !ui.settings.value.reducedMotion ? 'smooth' : 'auto' });
  };
  const pager = (d: number) => {
    const b = K.btn(`ev-page.ev-page--${d < 0 ? 'l' : 'r'}`, () => strip.scrollBy({ left: d * strip.clientWidth * 0.8, behavior: ui.settings.value.reducedMotion ? 'auto' : 'smooth' }), icon(d < 0 ? 'left' : 'right'));
    b.setAttribute('aria-label', d < 0 ? 'Scroll back' : 'Scroll on');
    return b;
  };
  const rail = h(`div.ev-rail${ids.length === 1 ? '.is-single' : ''}`, null, strip, pager(-1), pager(1));
  const edges = () => {
    toggle(rail, 'more-l', strip.scrollLeft > 4);
    toggle(rail, 'more-r', strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 4);
  };
  strip.addEventListener('scroll', edges, { passive: true });
  strip.addEventListener('wheel', (e) => {
    if (strip.scrollWidth <= strip.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY) || narrow()) return;
    e.preventDefault(); strip.scrollLeft += e.deltaY;
  }, { passive: false });

  // ---------- backdrop
  const mood = h('i.ev-mood');
  let shot: CoursePhoto | undefined, token = 0;
  const shown = (): TrackInfo | undefined => {
    if (roam) return undefined;
    if (!cup) return track();
    const k = theCup(); if (!k) return undefined;
    return c.track(saved?.cup.id === k.id ? saved.trackId : k.trackIds[0] ?? '') ?? c.track(k.trackIds[0] ?? '');
  };
  const tint = () => { const m = env ? moodOf(shot, s.timeOfDay, s.weather) : { sky: '', wet: '' }; mood.dataset.sky = m.sky; mood.dataset.wet = m.wet; };
  function stage(move: Move) {
    const my = ++token;
    const me = saved && saved.cup.id === theCup()?.id && saved.player ? saved.player : s;
    void backdropFor(ui, shown(), M, { racerId: me.racerId, kartId: me.kartId }).then((b) => {
      if (gone || my !== token || !b) return;
      shot = b.shot; tint();
      void K.st?.show(b.frame, move);
    });
  }

  // ---------- detail
  const info = h('div.ev-info'), map = h('div.ev-map'), rounds = h('div.ev-roundhost');
  let drawn = '', mapped = '';
  const facts = (t: TrackInfo) => {
    const sprint = t.layout === 'sprint', laps = (heat ? s.laps : undefined) ?? t.laps, legs = elim ? knockoutCuts(t).length + 1 : 0;
    const time = (env ? s.timeOfDay : undefined) ?? t.timeOfDay, w = (env ? s.weather : undefined) ?? t.weather;
    return h('div.ev-figs', null,
      elim ? [fig(String(legs), legs === 1 ? 'Leg' : 'Legs', 'train'), fig('12', 'Racers', 'users'), sprint && fig('A–B', 'Point to point', 'flag')]
        : sprint ? fig('A–B', 'Point to point', 'flag') : fig(String(laps), laps === 1 ? 'Lap' : 'Laps', 'lap'),
      t.length > 0 && fig(fmtDist(t.length), 'Distance', 'ruler'),
      time !== undefined && fig(timeLabel(time), 'Time of day', timeIcon(time)),
      w && w !== 'clear' && fig(cap(w), 'Weather', hasIcon(w) ? w : 'cloud'),
      hasWater(t) && h('div.ev-fig.ev-fig--water', { title: 'Blue stretches of the route are on water' }, h('i', { 'aria-hidden': 'true' }), h('small', null, 'Water')));
  };
  const kick = (t: string) => h('p.im-kick', null, ids.length > 0 && h('b', null, two(Math.max(0, ids.indexOf(curId() ?? '')) + 1)), t);

  function drawInfo(d: number) {
    const key = [s.trackId, s.cupId, s.laps, s.timeOfDay, s.weather, cls(), ui.settings.assisted].join('|');
    if (key === drawn) return; drawn = key;
    const t = track(), k = theCup();
    let kids: Kid[];
    if (roam) {
      kids = [kick(open?.area || 'Singapore'), headline('h1', 'The whole city'), mode.tagline && h('p.ev-lede', null, mode.tagline), mode.description && h('p.ev-copy', null, mode.description)];
    } else if (empty) {
      kids = [headline('h1', cup ? 'No cups open yet' : 'No tracks open yet'), h('p.ev-copy', null, 'Courses are still being marshalled. Come back soon.')];
    } else if (cup && k) {
      const n = k.trackIds.length, g = ratingGaps(n, k.ratingGaps), run = saved?.cup.id === k.id ? saved : null;
      if (rounds.dataset.cup !== k.id) {
        rounds.dataset.cup = k.id;
        rounds.replaceChildren(h(`ol.ev-rounds${n > 6 ? '.is-many' : ''}`, { 'aria-label': 'Rounds', style: `--k:${k.color}` }, k.trackIds.map((id, i) => {
          const x = c.track(id), fin = run && i < run.round ? run.player?.finishes[i] ?? run.results[i]?.player?.place : undefined;
          return x && h('li', { class: !run ? '' : i < run.round ? 'done' : i === run.round ? 'next' : '', style: `--i:${Math.min(i, 8)}` }, thumb(ui, x), h('b.ev-rn', null, i + 1),
            h('span.ev-rt', null, h('b', null, x.name), h('small', null, x.area), h('small', null, h('em', null, layoutLabel(x)))),
            fin ? h('em', { title: `Finished ${ordinal(fin)}` }, ordinal(fin)) : run?.round === i && h('em', null, 'Next'));
        })));
      }
      kids = [kick(`${plural(n, 'race')} · ${n * 15} points`), headline('h1', k.name),
        h('div.ev-won', null, trophyOf(k.id) ?? h('span', null, icon('trophy'), `No trophy yet in ${c.speedClass(cls()).name}`)),
        h('div.ev-crests', null, [3, 2, 1].map((m) => h('span', null, crests(m), h('b', null, n * 15 - g[3 - m]))), h('small', null, 'Points needed, with a cup win'))];
    } else if (t) {
      const line = t.tagline || t.description;
      kids = [kick(t.area || mode.name), headline('h1', t.name), line && h('p.ev-lede', null, line), facts(t)];
      if (elim) {
        const cuts = knockoutCuts(t), legs = cuts.length + 1;
        kids.push(h('div.ev-block', null,
          h('ol.ev-cuts', { 'aria-label': `${legWord(legs)} ${legs === 1 ? 'leg' : 'legs'}` }, cuts.map((m, i) => h('li', { style: `--f:${m / 12}` }, h('small', null, `Gate ${i + 1}`), h('b', null, `Top ${m}`))), h('li.is-final', null, h('small', null, 'Final'), h('b', null, 'Win'))),
          h('p.ev-copy', null, `${t.layout === 'sprint' && legs < 4 ? 'Shorter format on this one-way run. ' : ''}${cutsText(cuts)}`)));
      } else if (trial) {
        const b = best(t.id), goals = ui.records.goals(t.id, cls()), lapB = ui.records.bestLap(t.id, cls(), ui.settings.assisted);
        const won = goals ? goalTier(goals, b?.time) : null, at = won ? GOAL_TIERS.indexOf(won) : GOAL_TIERS.length;
        kids.push(h('div.ev-block', null,
          h('div.ev-pb', null, h('div', null, tag(ui.settings.assisted ? 'Assisted best' : 'Personal best'), h('b.ev-time', null, b ? fmtTime(b.time) : 'No times yet')),
            b ? [h('div', null, tag(t.layout === 'sprint' ? 'Best section' : 'Best lap'), h('b', null, fmtTime(lapB))), h('div', null, tag('Set with'), h('span', null, who(b.racerId, b.kartId)))] : h('p.ev-copy', null, 'Set the first one.')),
          goals && h('div.ev-goals', { role: 'list', 'aria-label': 'Target times' }, GOAL_TIERS.map((g, i) => h(`div.ev-goal${i >= at ? '.is-won' : ''}`, { role: 'listitem', 'data-tier': g },
            h('span', null, icon(i >= at ? 'check' : 'medal'), cap(g), i >= at && h('em', null, 'Beaten')), h('b', null, fmtTime(goals[g])))))));
      }
    } else kids = [];
    replace(info, ...kids);
    info.style.setProperty('--all', String(Math.max(10, (info.querySelector('.im-hl')?.textContent ?? '').length + 1)));
    if (d) { info.dataset.dir = d < 0 ? 'l' : 'r'; replay(info, 'ev-swap'); }
    const m = empty ? undefined : shown(), mk = m?.id ?? '';
    if (mk !== mapped) {
      mapped = mk;
      const r = routeMap(m);
      replace(map, r && h('div.ev-map-h', null, h('b', null, cup ? m!.name : 'Route'), h('span', null, 'N ↑')), r);
      if (d && r) replay(map, 'ev-drop');
    }
  }

  // ---------- pace
  const classes = roam || empty ? [] : trial ? c.speedClasses.filter((x) => x.id === 'standard' || x.id === 'expert') : c.speedClasses;
  const note = h('p.ev-note');
  const pickCls = (id: string) => { if (busy) return; if (id !== cls()) { setCls(id); ui.sfx('tab'); refresh(0); replay(note, 'ev-bump'); } };
  const paces = classes.map((k) => {
    const el = h('button.ev-cls', { type: 'button', role: 'radio', style: `--p:${HEAT[Math.max(0, Math.min(3, k.pips - 1))]}` }, h('span', null, k.name));
    return { id: k.id, ctl: C.add(el, 'cls:' + k.id, 'pace', { enter: () => pickCls(k.id), press: () => pickCls(k.id) }) };
  });
  const paceCtl = () => (paces.find((x) => x.id === cls()) ?? paces[0])?.ctl;
  const cycle = (d: number) => {
    if (classes.length < 2 || busy) return;
    const i = Math.max(0, classes.findIndex((k) => k.id === cls())), nx = paces[(i + d + classes.length) % classes.length];
    pickCls(nx.id);
    if (C.cur?.zone === 'pace') C.focus(nx.ctl);
  };
  const paceEl = classes.length ? h('div.ev-pace', null, h('div.ev-pace-h', null, tag('Speed class'), h('span.ev-keys', null, K.btn('ev-kb', () => cycle(-1), K.key('tabPrev')), K.btn('ev-kb', () => cycle(1), K.key('tabNext')))),
    h('div.ev-seg', { role: 'radiogroup', 'aria-label': 'Speed class' }, paces.map((x) => x.ctl.el)), note) : null;

  // ---------- options
  // The long race setup folds into a summary on the road strip so the photo stays clear.
  const summary = h('small');
  const setupEl = h('button.ev-setup', { type: 'button', 'aria-expanded': 'false' }, h('span.ev-setup-h', null, icon('settings'), h('b', null, heat ? 'Race setup' : 'Run setup'), K.key('alt')), summary);
  const setup = (heat || trial) && !empty ? C.add(setupEl, 'setup', 'go', { press: () => { ui.sfx('tab'); if (K.el.classList.contains('is-setup')) setOpen(false); else openSetup(); } }) : null;
  const lane = h('div.ev-lane', null, paceEl, setup && setupEl);
  function setOpen(v: boolean) { toggle(K.el, 'is-setup', v); setupEl.setAttribute('aria-expanded', String(v)); }
  function openSetup() { if (empty) return; if (setup) setOpen(true); C.focus(C.zone('opts')[0], true); }
  const rows: Stepper[] = [];
  const opt = <T,>(label: string, o: Opt<T>[], key: keyof Selection, n?: () => string) => {
    rows.push(stepper<T>(C, label, () => o, () => s[key] as T, (v) => { if (busy) return; f.setSel({ [key]: v }); refresh(0); }, n));
  };
  let lapsRow: Stepper | null = null;
  if (heat) {
    lapsRow = stepper<number | undefined>(C, 'Laps', () => { const d = track()?.laps ?? 3; return [...new Set([1, 2, 3, 4, 5, 6, 7, d, s.laps ?? d])].sort((a, b) => a - b).map((v) => ({ v: v === d ? undefined : v, label: String(v) })); },
      () => (s.laps === track()?.laps ? undefined : s.laps), (v) => { if (busy) return; f.setSel({ laps: v }); refresh(0); }, () => (s.laps && s.laps !== track()?.laps ? 'Custom' : 'Track default'));
    rows.push(lapsRow);
    opt('Racers', [...new Set([2, 4, 6, 8, 10, 12, s.racers])].sort((a, b) => a - b).map((v) => ({ v, label: String(v) })), 'racers', () => plural(s.racers - 1, 'rival'));
    opt('Items', onOff(), 'items');
    if (hasAiLevels(ui)) opt<string | undefined>('Rivals', [{ v: undefined, label: 'Match class' }, ...c.speedClasses.map((k) => ({ v: k.id, label: k.name }))], 'aiLevel');
  }
  if (env) {
    const base = () => (roam ? open : track());
    opt('Time of day', TIMES, 'timeOfDay', () => (s.timeOfDay === undefined ? timeLabel(base()?.timeOfDay) : ''));
    opt('Weather', WEATHERS, 'weather', () => (s.weather === undefined && base()?.weather ? cap(base()!.weather!) : ''));
  }
  const fixed: HTMLElement[] = [];
  if (trial) {
    if (hasEchoes(ui)) opt<Selection['echo']>('Echo', [{ v: 'mine', label: 'My best', icon: 'echo' }, { v: 'pacer', label: 'Pacer', icon: 'target' }, { v: 'off', label: 'Off', icon: 'eye-off' }], 'echo',
      () => (s.echo === 'off' ? 'Solo run' : s.echo === 'pacer' ? 'League pacer' : best(s.trackId) ? 'Races your best' : 'Pacer until you set one'));
    fixed.push(h('div.ev-opt.ev-fixed', null, h('span.ev-lab', null, h('span', null, 'Loadout'), h('small.ev-sub', null, 'Fixed')), h('span.ev-ctl', null, h('b.ev-val', null, icon('bolt'), '3 boosts'))));
  }
  rows.push(stepper(C, 'Steering assist', onOff, () => ui.settings.value.steerAssist, (v) => { if (busy) return; ui.settings.set('steerAssist', v); ui.settings.set('assistOffered', true); refresh(0); },
    () => (trial && ui.settings.assisted ? 'Separate records' : '')));
  const board = h(`aside.ev-board${rows.length > 4 ? '.is-long' : ''}`, { 'aria-label': 'Options' },
    h('div.ev-board-h', null, tag(saved ? 'For another cup' : heat ? 'Race setup' : roam ? 'Conditions' : trial ? 'Run setup' : 'Setup'), setup ? K.btn('ev-done', () => { ui.sfx('back'); C.focus(setup, true); }, K.key('back'), 'Done') : K.key('alt')),
    rows.slice(0, -1).map((r) => r.el), fixed, rows[rows.length - 1].el);

  // A lone option rides on the road strip beside the speed classes.
  const lone = !heat && rows.length === 1 && fixed.length === 0 && !!paceEl;
  if (lone) { board.classList.add('is-lone'); lane.append(board); }

  function refresh(d: number) {
    const id = curId();
    for (const x of picks) {
      toggle(x.ctl.el, 'is-on', x.id === id); x.ctl.el.setAttribute('aria-selected', String(x.id === id));
      if (x.k) x.extra.replaceChildren(trophyOf(x.id, true) ?? plural(x.k.trackIds.length, 'race'));
      else if (x.t) {
        const b = trial ? best(x.id) : null;
        text(x.extra, trial ? (b ? fmtTime(b.time) : 'No time') : elim ? plural(knockoutCuts(x.t).length + 1, 'leg') : [layoutLabel(x.t), x.t.length > 0 ? fmtDist(x.t.length) : ''].filter(Boolean).join(' · '));
      }
    }
    text(count, ids.length > 1 ? `${two(ids.indexOf(id ?? '') + 1)} / ${two(ids.length)} ${cup ? 'cups' : 'tracks'}` : '');
    for (const x of paces) { toggle(x.ctl.el, 'is-on', x.id === cls()); x.ctl.el.setAttribute('aria-checked', String(x.id === cls())); }
    text(note, c.speedClass(cls()).description);
    if (lapsRow) show(lapsRow.el, track()?.layout !== 'sprint');
    for (const r of rows) r.redraw();
    if (setup && trial) text(summary, [hasEchoes(ui) ? `Echo: ${s.echo === 'mine' ? 'My best' : s.echo === 'pacer' ? 'Pacer' : 'Off'}` : '', '3 boosts', ui.settings.value.steerAssist ? 'Assist on' : ''].filter(Boolean).join(' · '));
    else if (setup) {
      const t = track(), lab = <T,>(o: Opt<T>[], v: T) => (v === undefined ? '' : o.find((x) => x.v === v)?.label ?? '');
      text(summary, [t && t.layout !== 'sprint' ? plural(s.laps ?? t.laps, 'lap') : '', plural(s.racers, 'racer'), s.items ? 'Items on' : 'No items', s.aiLevel ? `${c.speedClass(s.aiLevel).name} rivals` : '', lab(TIMES, s.timeOfDay), lab(WEATHERS, s.weather), ui.settings.value.steerAssist ? 'Assist on' : ''].filter(Boolean).join(' · '));
    }
    drawWho(); drawInfo(d); tint();
  }
  refresh(0);

  // ---------- frame
  const back = K.btn('ev-back', () => { if (!busy) { ui.sfx('back'); goBack(ui); } }, icon('back'), h('span', null, 'Back'));
  back.setAttribute('aria-label', 'Back');
  const mast = h('header.ev-mast', null, back, h('span.ev-crumb', null, h('i'), mode.name, h('span', null, roam ? mode.kind || 'Free roam' : cup ? 'Choose a cup' : 'Choose a track')));
  const road = h('div.ev-road', null, lane.hasChildNodes() && lane, ids.length > 0 && rail, cup && !empty && rounds, roam && h('div.ev-about', null, tag('In the city you can'), h('ul.ev-acts', null, [['kart', 'Drive'], ['walk', 'Walk'], ['train', 'Ride the MRT'], ['ticket', 'Run errands']].map(([i, l]) => h('li', null, icon(i), l)))), h('div.ev-foot', null, count));
  K.el.prepend(mood);
  K.el.append(h('div.ev-scroll', null, mast, h('div.ev-main', null, h('div.ev-left', null, info, savedEl, roam && board, launchEl), h('div.ev-right', null, map, !empty && !lone && !roam && board)), road));
  if (K.st) aimAtKart(K.st.el);
  stage('in');

  const home = () => (saved || !pickCtl() ? primary() : pickCtl()!);
  const into = (z: Zone): Ctl | undefined => (z === 'picks' ? pickCtl() : z === 'pace' ? paceCtl() : z === 'go' ? primary() : C.zone('opts')[0]);
  const first = (...zs: Zone[]) => { for (const z of zs) { const x = into(z); if (x) return x; } };
  const lastOpt = () => { const o = C.zone('opts'); return o[o.length - 1]; };
  const move = (a: 'up' | 'down' | 'left' | 'right') => {
    const cur = C.cur; if (!cur) { C.focus(home(), true); return; }
    const list = C.zone(cur.zone), i = list.indexOf(cur), hz = a === 'left' ? -1 : a === 'right' ? 1 : 0, vt = a === 'up' ? -1 : a === 'down' ? 1 : 0;
    let to: Ctl | undefined;
    if (narrow()) {
      // Portrait stacks the zones top to bottom.
      const open = K.el.classList.contains('is-setup');
      const order = (['picks', 'pace', 'opts', 'go'] as Zone[]).filter((z) => into(z) && !(setup && z === 'opts' && !open)), j = order.indexOf(cur === setup ? 'pace' : cur.zone);
      if (cur.zone === 'opts' && hz) { ui.sfx('toggle'); cur.adjust?.(hz); return; }
      if (cur.zone === 'opts' && vt && list[i + vt]) to = list[i + vt];
      else if (hz) to = cur === setup ? (hz < 0 ? paceCtl() : undefined) : cur.zone === 'picks' ? (list.length > 1 ? list[(i + hz + list.length) % list.length] : undefined) : list.filter((x) => x !== setup)[i + hz] ?? (cur.zone === 'pace' && hz > 0 ? setup ?? undefined : undefined);
      else if (open && cur.zone === 'opts') to = vt < 0 ? setup ?? undefined : primary();
      else { const z = order[j + vt]; to = z === 'opts' && vt < 0 ? lastOpt() : z && into(z); }
      if (to && to !== cur) { ui.sfx('move'); C.focus(to, true); }
      return;
    }
    const side = lone ? undefined : into('opts');
    switch (cur.zone) {
      case 'picks':
        if (hz) to = list.length > 1 ? list[(i + hz + list.length) % list.length] : undefined;
        else to = vt < 0 ? first('pace', 'go') : undefined;
        break;
      case 'pace':
        if (hz) to = list[i + hz] ?? (hz > 0 ? setup ?? (lone ? into('opts') : undefined) : undefined);
        else to = vt < 0 ? primary() : first('picks');
        break;
      case 'go':
        if (cur === setup) { to = hz < 0 ? paceCtl() : hz ? undefined : vt < 0 ? primary() : first('picks'); break; }
        if (hz) to = list[i + hz] ?? (hz > 0 && !setup ? side : undefined);
        else if (roam) to = vt < 0 ? lastOpt() : undefined;
        else to = vt < 0 ? (setup ? undefined : side) : first('pace', 'picks');
        break;
      case 'opts':
        if (hz) { ui.sfx('toggle'); cur.adjust?.(hz); return; }
        to = list[i + vt] ?? (roam ? (vt > 0 ? primary() : undefined) : lone ? (vt > 0 ? first('picks') : paceCtl()) : vt > 0 ? first('pace', 'picks', 'go') : setup ?? primary());
        break;
    }
    if (to && to !== cur) { if (to.zone !== 'pace' || cur.zone !== 'pace') ui.sfx('move'); C.focus(to, true); }
  };

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(edges) : null;
  ro?.observe(strip);
  requestAnimationFrame(() => { if (gone) return; C.focus(home()); if (p.setup && ui.demo) openSetup(); reveal(false); edges(); });

  return {
    el: K.el,
    hints: () => {
      if (ui.input.device === 'touch') return [];
      const out: Hint[] = [{ action: 'move', label: 'Move' }, { action: 'confirm', label: 'Select' }];
      if (!empty) out.push({ action: 'alt', label: 'Setup' });
      if (classes.length > 1) out.push({ action: 'tabNext', label: 'Class' });
      if (!empty) out.push({ action: 'alt2', label: verb });
      return [...out, { action: 'back', label: 'Back' }];
    },
    onNav: (e) => {
      const a = e.action;
      if (busy) return true;
      if (a === 'up' || a === 'down' || a === 'left' || a === 'right') { move(a); return true; }
      if (a === 'confirm') { if (!C.cur) C.focus(home()); else C.activate(); return true; }
      if (a === 'alt2' || (a === 'pause' && e.device === 'gamepad')) { if (empty) ui.sfx('error'); else launch(); return true; }
      if (a === 'alt') { if (!empty) { ui.sfx('tab'); if (C.cur?.zone === 'opts') C.focus(home(), true); else openSetup(); } return true; }
      if (a === 'tabNext' || a === 'tabPrev') { cycle(a === 'tabNext' ? 1 : -1); return true; }
      if (a === 'back') { ui.sfx('back'); if (K.el.classList.contains('is-setup')) C.focus(setup, true); else goBack(ui); return true; }
    },
    onResume: () => { if (busy) return; K.st?.release(); refresh(0); stage('out'); C.cur?.el.focus({ preventScroll: true }); },
    dispose: () => { gone = true; ro?.disconnect(); K.dispose(); },
  };
}
